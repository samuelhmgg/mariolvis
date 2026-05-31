const Equipo = require('../models/Equipo');
const { identificarDepartamento } = require('../utils/deptUtils');
const Departamento = require('../models/Departamento');

/**
 * Parsea el contenido de un archivo .txt de CADAFE (formato TSV).
 * Cada línea tiene: nomenclatura \t tipo \t (vacío) \t (vacío)
 * @param {string} contenido
 * @returns {string[]} Lista de nomenclaturas crudas
 */
const parseTxtContent = (contenido) => {
    return contenido
        .split(/\r?\n/)
        .map(linea => linea.split('\t')[0].trim())
        .filter(nom => nom.length > 0);
};

/**
 * Parsea el contenido de un archivo .csv de CADAFE.
 * Soporta CSV simple (primera columna = nomenclatura) o con coma/punto y coma.
 * @param {string} contenido
 * @returns {string[]} Lista de nomenclaturas crudas
 */
const parseCsvContent = (contenido) => {
    return contenido
        .split(/\r?\n/)
        .map(linea => {
            // Divide por coma o punto y coma, toma la primera columna
            const partes = linea.split(/[,;]/);
            return partes[0].replace(/"/g, '').trim();
        })
        .filter(nom => nom.length > 0 && !/^nomenclatura$/i.test(nom)); // Salta header si existe
};

/**
 * Detecta si una nomenclatura CADAFE es "legacy" (no cumple el estándar).
 * Estándar: CENCAR + 3 letras + 4 dígitos = 13 caracteres exactos
 * @param {string} nom
 * @returns {boolean}
 */
const esLegacyCadafe = (nom) => {
    // Estándar flexible: CENCAR + entre 2 y 6 letras + exactamente 4 dígitos
    return !/^CENCAR[A-Z]{3}\d{4}$/.test(nom);
};

/**
 * Limpia y normaliza una lista de nomenclaturas CADAFE.
 * - Convierte a mayúsculas
 * - Elimina espacios
 * - Detecta legacy
 * - Elimina duplicados internos
 * @param {string[]} nomenclaturas
 * @returns {{ equipos: Array, stats: Object }}
 */
const limpiarNomenclaturas = (nomenclaturas, dominio = 'CADAFE', glosario = []) => {
    const seen = new Set();
    const duplicadosInternos = [];
    const equipos = [];

    nomenclaturas.forEach(nom => {
        const limpia = nom.toUpperCase().trim();
        if (!limpia) return;

        // FILTRO ESTRICTO: Solo lo que comience con CENCAR
        if (!limpia.startsWith('CENCAR')) return;

        if (seen.has(limpia)) {
            duplicadosInternos.push(limpia);
            return;
        }
        seen.add(limpia);

        const legacy = esLegacyCadafe(limpia);
        const deptoIdentificado = identificarDepartamento(limpia, glosario);

        equipos.push({
            nomenclatura: limpia,
            esLegacy: legacy,
            dominio: dominio,
            fuente_importacion: 'archivo',
            departamento: deptoIdentificado,
            usuario: 'Importado de archivo',
            ubicacion: 'CADAFE / Por definir',
            sistema_operativo: 'Desconocido',
            estado_operativo: 'Operativo',
        });
    });

    return {
        equipos,
        stats: {
            total: nomenclaturas.length,
            validos: equipos.length,
            legacy: equipos.filter(e => e.esLegacy).length,
            estandar: equipos.filter(e => !e.esLegacy).length,
            duplicadosInternos: duplicadosInternos.length,
        }
    };
};

/**
 * Importa equipos CADAFE a MongoDB usando upsert masivo.
 * No borra equipos existentes — solo inserta o actualiza.
 * @param {Array} equipos - Array de objetos equipo limpios
 * @returns {Object} Resumen de la operación
 */
const importarCadafeEnMongo = async (equipos, dominioDefault = 'CADAFE') => {
    if (!equipos || equipos.length === 0) {
        return { insertados: 0, actualizados: 0, total: 0 };
    }

    const ahora = new Date();
    const nomenclaturasEnArchivo = equipos.map(e => e.nomenclatura.toUpperCase().trim());

    // 1. ELIMINACIÓN DE LOS QUE YA NO ESTÁN EN EL ARCHIVO (Sincronización Total)
    const deleteResult = await Equipo.deleteMany({
        dominio: dominioDefault,
        nomenclatura: { $nin: nomenclaturasEnArchivo },
        fuente_importacion: 'archivo' // Solo borramos los que vinieron de archivo
    });

    const bulkOps = equipos.map(equipo => ({
        updateOne: {
            // Filtro compuesto para permitir duplicados entre dominios
            filter: { nomenclatura: equipo.nomenclatura, dominio: equipo.dominio || dominioDefault },
            update: {
                $set: {
                    esLegacy: equipo.esLegacy,
                    fuente_importacion: 'archivo',
                    fecha_importacion: ahora,
                    ultima_sincronizacion: ahora,
                    departamento: equipo.departamento,
                    usuario: equipo.usuario,
                    ubicacion: equipo.ubicacion,
                    sistema_operativo: equipo.sistema_operativo,
                    estado_operativo: equipo.estado_operativo,
                },
                $setOnInsert: {
                    fecha_registro: ahora,
                    dominio: equipo.dominio || dominioDefault
                }
            },
            upsert: true
        }
    }));

    const result = await Equipo.bulkWrite(bulkOps);

    return {
        insertados: result.upsertedCount || 0,
        actualizados: result.modifiedCount || 0,
        eliminados: deleteResult.deletedCount || 0,
        total: equipos.length,
        saltados: 0,
    };
};

/**
 * Detecta equipos cuyo nombre base existe en ambos dominios (CADAFE y ELEVAL).
 * @returns {Array} Lista de objetos { nomenclatura, eleval, cadafe }
 */
const getDuplicadosInterdominio = async () => {
    // Usamos agregación de MongoDB para encontrar nomenclaturas que existan
    // en más de un dominio simultáneamente. Es mucho más rápido que hacerlo en JS.
    const duplicados = await Equipo.aggregate([
        {
            $group: {
                _id: "$nomenclatura",
                dominios: { $addToSet: "$dominio" }
            }
        },
        {
            // Solo nos interesan los que tengan más de un dominio (duplicado interdominio)
            $match: {
                "dominios.1": { $exists: true } 
            }
        },
        {
            $project: {
                nomenclatura: "$_id",
                en_cadafe: { $in: ["CADAFE", "$dominios"] },
                en_eleval: { $in: ["ELEVAL", "$dominios"] },
                _id: 0
            }
        }
    ]);

    return duplicados;
};

/**
 * Sincroniza los equipos de CADAFE obtenidos desde el Active Directory con la base de datos.
 * Funciona de manera similar a importar Cadafe en mongo, pero es para AD.
 * No se borran equipos existentes, solo se actualizan o se añaden.
 * @param {Array} equiposDesdeAD - Equipos mapeados del AD
 * @returns {Object} Resumen de sincronización
 */
const sincronizarCadafeDesdeAD = async (equiposDesdeAD) => {
    if (!equiposDesdeAD || equiposDesdeAD.length === 0) {
        return { creados: 0, actualizados: 0, eliminados: 0 };
    }

    const bulkOps = equiposDesdeAD
        .filter(e => e.nomenclatura && e.nomenclatura !== "SIN NOMBRE")
        .map(equipo => {
            return {
                updateOne: {
                    filter: { nomenclatura: equipo.nomenclatura, dominio: 'CADAFE' },
                    update: {
                        $set: {
                            esLegacy: equipo.esLegacy,
                            usuario: equipo.usuario,
                            departamento: equipo.departamento || "PENDIENTE_CLASIFICACION",
                            sistema_operativo: equipo.sistema_operativo,
                            fecha_creacion_ad: equipo.fecha_creacion_ad,
                            fecha_modificacion_ad: equipo.fecha_modificacion_ad,
                            ultima_sincronizacion: Date.now(),
                            fuente_importacion: 'AD',
                            estado_operativo: 'Operativo'
                        },
                        $setOnInsert: {
                            ubicacion: "CADAFE / Por definir",
                            fecha_registro: Date.now(),
                            dominio: 'CADAFE'
                        }
                    },
                    upsert: true
                }
            };
        });

    const result = await Equipo.bulkWrite(bulkOps);

    const summary = {
        creados: result.upsertedCount || 0,
        actualizados: result.modifiedCount || 0,
        eliminados: 0, // No borramos en CADAFE
        total_evaluados: equiposDesdeAD.length
    };
    
    console.log(`[CADAFE AD SYNC] Resumen:`, summary);
    return summary;
};

/**
 * Elimina todos los equipos de un dominio específico.
 * @param {string} dominio 
 */
const clearDominio = async (dominio) => {
    return await Equipo.deleteMany({ dominio });
};

module.exports = {
    parseTxtContent,
    parseCsvContent,
    limpiarNomenclaturas,
    importarCadafeEnMongo,
    getDuplicadosInterdominio,
    sincronizarCadafeDesdeAD,
    clearDominio,
};
