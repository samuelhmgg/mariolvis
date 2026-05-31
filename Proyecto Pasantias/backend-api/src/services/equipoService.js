const Equipo = require('../models/Equipo');

/**
 * Servicio para la gestión lógica de los equipos tecnológicos del sistema.
 * Incluye la generación de nomenclaturas y la sincronización masiva entre fuentes (AD/OCS) y MongoDB.
 */

/**
 * Calcula y genera el siguiente correlativo de nomenclatura disponible para un departamento.
 * Busca el número más alto actual con el prefijo CENCAR + siglas.
 * 
 * @param {string} departamento - Siglas del departamento (ej: 'ATIT', 'FIN').
 * @returns {Promise<string>} La siguiente nomenclatura generada (ej: 'CENCARATIT0045').
 */
const getNextNomenclature = async (departamento) => {
    const prefijo = `CENCAR${departamento.toUpperCase().trim()}`;

    // Optimizamos usando findOne y orden descendente para obtener solo el más alto
    const ultimoEquipo = await Equipo.findOne({
        nomenclatura: { $regex: `^${prefijo}\\d{4}$` }
    }).sort({ nomenclatura: -1 }).select('nomenclatura').lean();

    if (!ultimoEquipo) {
        return `${prefijo}0001`;
    }

    const ultimoCorrelativo = parseInt(ultimoEquipo.nomenclatura.slice(-4), 10);
    const siguiente = ultimoCorrelativo + 1;
    const correlativoCompleto = siguiente.toString().padStart(4, '0');

    return `${prefijo}${correlativoCompleto}`;
};


/**
 * Procesa la sincronización masiva de equipos desde el Active Directory y OCS hacia la base de datos central.
 * Utiliza Bulk Operations para maximizar el rendimiento.
 * 
 * @param {Array<Object>} equiposDesdeAD - Lista de equipos extraídos del AD.
 * @param {Object} mapaOCS - Diccionario con fechas de último contacto de OCS indexado por nomenclatura.
 * @returns {Promise<Object>} Resumen de la operación (creados, actualizados, eliminados).
 */
const sincronizarDesdeAD = async (equiposDesdeAD, mapaOCS = {}) => {
    if (!equiposDesdeAD || equiposDesdeAD.length === 0) {
        return { creados: 0, actualizados: 0, eliminados: 0 };
    }

    const nomenclaturasAD = equiposDesdeAD
        .filter(e => e.nomenclatura && e.nomenclatura !== "SIN NOMBRE")
        .map(e => e.nomenclatura);

    const bulkOps = equiposDesdeAD
        .filter(e => e.nomenclatura && e.nomenclatura !== "SIN NOMBRE") // DOBLE FILTRO DE SEGURIDAD
        .map(equipo => {
            // Si el equipo está en el mapa de OCS tiene fecha de contacto → está activo en la red
            const fechaOCS = mapaOCS[equipo.nomenclatura] || null;

            const setOp = {
                esLegacy: equipo.esLegacy,
                usuario: equipo.usuario,
                departamento: equipo.departamento || "PENDIENTE_CLASIFICACION",
                sistema_operativo: equipo.sistema_operativo,
                fecha_creacion_ad: equipo.fecha_creacion_ad,
                fecha_modificacion_ad: equipo.fecha_modificacion_ad,
                ultima_sincronizacion: Date.now(),
            };

            // Solo actualizamos OCS si tenemos dato fresco
            if (fechaOCS) {
                setOp.fecha_ultimo_contacto_ocs = fechaOCS;
            }

            return {
                updateOne: {
                    // CRÍTICO: El filtro ahora incluye dominio ELEVAL para no pisar registros CADAFE
                    filter: { nomenclatura: equipo.nomenclatura, dominio: 'ELEVAL' },
                    update: {
                        $set: {
                            ...setOp,
                            dominio: 'ELEVAL' // Asegurar que sea ELEVAL
                        },
                        $setOnInsert: {
                            ubicacion: "Sede Central / Por definir",
                            fecha_registro: Date.now()
                        }
                    },
                    upsert: true
                }
            };
        });

    // Ejecuta todas las operaciones en un solo viaje a la base de datos
    const result = await Equipo.bulkWrite(bulkOps);

    // Eliminar de MongoDB los equipos ELEVAL que YA NO están en el AD
    // Los equipos CADAFE (importados manualmente) NO se tocan en este proceso
    const deleteResult = await Equipo.deleteMany({
        nomenclatura: { $nin: nomenclaturasAD },
        dominio: 'ELEVAL',           // Solo borramos equipos del dominio ELEVAL
        fuente_importacion: 'AD'      // Solo borramos los que vinieron originalmente de AD
    });

    const ocsEnriquecidos = Object.keys(mapaOCS).length > 0
        ? bulkOps.filter(op => mapaOCS[op.updateOne.filter.nomenclatura]).length
        : 0;

    const summary = {
        creados: result.upsertedCount || 0,
        actualizados: result.modifiedCount || 0,
        eliminados: deleteResult.deletedCount || 0,
        total_evaluados: equiposDesdeAD.length,
        enriquecidos_ocs: ocsEnriquecidos,
    };
    console.log(`[SYNC] Resumen de cambios:`, summary);
    return summary;
};


module.exports = { getNextNomenclature, sincronizarDesdeAD };