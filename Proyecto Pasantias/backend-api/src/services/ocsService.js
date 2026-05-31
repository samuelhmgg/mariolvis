
/**
 * Servicio para consumir la API REST de OCS Inventory.
 * Se encarga de extraer fechas de último contacto de los equipos para enriquecer el inventario.
 */

const BATCH_SIZE = 100; // Peticiones simultáneas (Optimizado para carga rápida)

/**
 * Obtiene la lista completa de identificadores únicos (IDs) de equipos registrados en OCS.
 * 
 * @returns {Promise<Array<string>>} Lista de IDs numéricos o alfanuméricos.
 * @throws {Error} Si la respuesta del servidor OCS no es exitosa.
 */
const getIdsDesdeOCS = async () => {
    const url = `${process.env.OCS_URL}/computers/listID`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`OCS listID respondió con status ${res.status}`);
    const data = await res.json();

    // OCS V1 devuelve [{"ID": 101}, {"ID": 102}, ...]
    if (Array.isArray(data)) {
        return data.map(item => item.ID || item);
    }
    return Object.keys(data); // Por si acaso devuelve un objeto
};

/**
 * Obtiene el detalle técnico de un equipo específico desde OCS por su ID.
 * Extrae únicamente el nombre de red y la última fecha de reporte.
 * 
 * @param {string|number} id - Identificador único del equipo en OCS.
 * @returns {Promise<Object|null>} Objeto con nombre y fecha, o null si falla.
 */
const getDetalleEquipo = async (id) => {
    try {
        const url = `${process.env.OCS_URL}/computer/${id}`;
        const res = await fetch(url);
        if (!res.ok) return null;

        const data = await res.json();

        // Estructura observada: { "101": { "hardware": { "NAME": "...", "LASTCOME": "..." } } }
        const equipoData = data[id] || data;
        const hardware = equipoData.hardware || equipoData.HARDWARE || equipoData;

        // NAME y LASTCOME vienen en mayúsculas en 'hardware'
        const nombre = hardware.NAME || hardware.name || null;
        const lastComeRaw = hardware.LASTCOME || hardware.lastcome || null;

        if (!nombre) return null;

        return {
            nombre: nombre.toUpperCase().trim(),
            fechaContacto: lastComeRaw ? new Date(lastComeRaw) : null,
        };
    } catch {
        return null; // Fallo individual: no detiene el proceso
    }
};


/**
 * Construye un mapa optimizado de todo el inventario OCS para búsqueda rápida.
 * El mapa resultante tiene el formato { 'NOMENCLATURA': Date }.
 * Implementa procesamiento por lotes (BATCH_SIZE) para evitar saturar el servidor OCS.
 * 
 * @returns {Promise<Object>} Diccionario de equipos OCS indexado por nombre.
 */
const getMapaOCS = async () => {
    const mapa = {};

    try {
        console.log('[OCS] Iniciando descarga de inventario...');
        const ids = await getIdsDesdeOCS();
        console.log(`[OCS] Total de equipos en OCS: ${ids.length}`);

        // Procesar en lotes para no saturar el servidor de OCS
        for (let i = 0; i < ids.length; i += BATCH_SIZE) {
            const lote = ids.slice(i, i + BATCH_SIZE);
            const resultados = await Promise.allSettled(
                lote.map(id => getDetalleEquipo(id))
            );

            resultados.forEach(r => {
                if (r.status === 'fulfilled' && r.value?.nombre) {
                    mapa[r.value.nombre] = r.value.fechaContacto;
                }
            });

            console.log(`[OCS] Procesados ${Math.min(i + BATCH_SIZE, ids.length)} / ${ids.length}`);
        }

        console.log(`[OCS] Mapa construido con ${Object.keys(mapa).length} equipos.`);
        return mapa;

    } catch (error) {
        console.warn('[OCS] ⚠️  No se pudo conectar con OCS. La sync AD continuará sin datos OCS.');
        console.warn('[OCS] Error:', error.message);
        return {}; // Mapa vacío: la sync AD no se bloquea
    }
};

module.exports = { getMapaOCS };
