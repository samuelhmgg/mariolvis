const asyncHandler = require('../middlewares/asyncHandler');
const adService = require('../services/adService');
const equipoService = require('../services/equipoService');
const ocsService = require('../services/ocsService');
const SystemStatus = require('../models/SystemStatus');

/**
 * Controlador para la gestión de integraciones externas (Active Directory y OCS).
 * Centraliza las peticiones de sincronización masiva y pruebas de conectividad.
 */

/**
 * Endpoint de prueba para verificar la comunicación con el AD.
 * GET /api/ad/test
 * 
 * @param {Object} req - Objeto de petición Express.
 * @param {Object} res - Objeto de respuesta Express. 
 */
const testConexion = asyncHandler(async (req, res) => {
    const resultado = await adService.testConexion();

    const status = resultado.ok ? 200 : 500;
    res.status(status).json(resultado);
});

/**
 * Orquestador de la sincronización profunda de inventario.
 * Descarga datos de AD y OCS en paralelo y actualiza MongoDB mediante Bulk Operations.
 * POST /api/ad/sincronizar
 * 
 * @param {Object} req - Objeto de petición Express.
 * @param {Object} res - Objeto de respuesta Express.
 */
const sincronizarEquipos = asyncHandler(async (req, res) => {
    console.log(`[SYNC] Iniciando sincronización profunda...`);
    const startGlobal = Date.now();

    // 1 & 2. AD y OCS en paralelo (Optimización de velocidad)
    const [equiposAD, mapaOCS] = await Promise.all([
        adService.getEquiposAD(),
        ocsService.getMapaOCS()
    ]);
    
    console.log(`[SYNC] Datos obtenidos -> AD: ${equiposAD.length} | OCS: ${Object.keys(mapaOCS).length}`);

    // 3. Mongo
    console.time('[SYNC] Tiempo MongoDB Bulk');
    const resultado = await equipoService.sincronizarDesdeAD(equiposAD, mapaOCS);
    console.timeEnd('[SYNC] Tiempo MongoDB Bulk');

    // 4. Update status
    await SystemStatus.findOneAndUpdate(
        { key: 'last_ad_sync' },
        { value: new Date() },
        { upsert: true, new: true }
    );

    const totalTime = ((Date.now() - startGlobal) / 1000).toFixed(2);
    console.log(`[SYNC] Sincronización terminada exitosamente en ${totalTime}s`);

    res.status(200).json({
        ok: true,
        mensaje: "Sincronización completada exitosamente",
        resultado,
        tiempo: `${totalTime}s`
    });
});

/**
 * Obtiene la fecha de la última sincronización masiva exitosa.
 * GET /api/ad/status
 * 
 * @param {Object} req - Objeto de petición Express.
 * @param {Object} res - Objeto de respuesta Express.
 */
const getStatus = asyncHandler(async (req, res) => {
    const status = await SystemStatus.findOne({ key: 'last_ad_sync' });
    res.status(200).json({
        ok: true,
        lastSync: status ? status.value : null
    });
});

/**
 * Recupera los datos directamente desde el AD sin persistirlos en la base de datos local.
 * Útil para diagnósticos y validaciones rápidas.
 * GET /api/ad/preview
 * 
 * @param {Object} req - Objeto de petición Express.
 * @param {Object} res - Objeto de respuesta Express.
 */
const previewEquipos = asyncHandler(async (req, res) => {
    const equiposAD = await adService.getEquiposAD();
    res.status(200).json({
        ok: true,
        total: equiposAD.length,
        mensaje: "Esta es una vista previa.",
        equipos: equiposAD
    });
});

/**
 * Genera una previsualización de los datos obtenidos desde OCS Inventory.
 * GET /api/ad/ocs-preview
 * 
 * @param {Object} req - Objeto de petición Express.
 * @param {Object} res - Objeto de respuesta Express.
 */
const ocsPreview = asyncHandler(async (req, res) => {
    const mapaOCS = await ocsService.getMapaOCS();
    const total = Object.keys(mapaOCS).length;
    // Muestra los primeros 20 para no saturar la respuesta
    const muestra = Object.entries(mapaOCS)
        .slice(0, 20)
        .reduce((acc, [nombre, fecha]) => {
            acc[nombre] = fecha;
            return acc;
        }, {});
    res.status(200).json({
        ok: true,
        total_equipos_ocs: total,
        mensaje: total === 0
            ? 'OCS no devolvió equipos. Verifica OCS_URL y conectividad.'
            : `OCS respondió con ${total} equipos. Mostrando los primeros 20.`,
        muestra
    });
});

module.exports = { testConexion, sincronizarEquipos, previewEquipos, ocsPreview, getStatus };

