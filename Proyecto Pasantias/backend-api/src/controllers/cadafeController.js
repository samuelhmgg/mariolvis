const asyncHandler = require('../middlewares/asyncHandler');
const cadafeImportService = require('../services/cadafeImportService');
const cadafeAdService = require('../services/cadafeAdService');
const SystemStatus = require('../models/SystemStatus');
const Departamento = require('../models/Departamento');

/**
 * POST /api/cadafe/importar
 * Body: { contenido: string, tipo: 'txt'|'csv', nombreArchivo: string }
 * Solo para administradores.
 */
const importarCadafe = asyncHandler(async (req, res) => {
    const { contenido, equipos: equiposDirectos, tipo, nombreArchivo, isSingle, dominio } = req.body;
    const dom = dominio || 'CADAFE';

    let equiposAImportar = [];
    let statsImport = {};

    if (equiposDirectos && Array.isArray(equiposDirectos)) {
        // Importación directa (manual single o lista ya procesada)
        equiposAImportar = equiposDirectos;
        statsImport = { total: equiposDirectos.length, validos: equiposDirectos.length };
    } else if (contenido && typeof contenido === 'string') {
        // Importación por archivo
        const tipoLimpio = (tipo || 'txt').toLowerCase();
        let nomenclaturasCrudas = tipoLimpio === 'csv'
            ? cadafeImportService.parseCsvContent(contenido)
            : cadafeImportService.parseTxtContent(contenido);

        if (nomenclaturasCrudas.length === 0) {
            return res.status(400).json({ ok: false, mensaje: 'El archivo no contiene nomenclaturas válidas.' });
        }

        const glosario = await Departamento.find();
        const clean = cadafeImportService.limpiarNomenclaturas(nomenclaturasCrudas, dom, glosario);
        equiposAImportar = clean.equipos;
        statsImport = clean.stats;
    } else {
        return res.status(400).json({ ok: false, mensaje: 'Se requiere contenido o lista de equipos.' });
    }

    // 3. Importar a MongoDB
    const resultado = await cadafeImportService.importarCadafeEnMongo(equiposAImportar, dom);

    res.status(200).json({
        ok: true,
        mensaje: `Importación completada: ${resultado.insertados} nuevos, ${resultado.actualizados} actualizados.`,
        archivo: nombreArchivo || 'desconocido',
        stats: {
            ...statsImport,
            insertados: resultado.insertados,
            actualizados: resultado.actualizados,
        },
        equipos: equiposAImportar.slice(0, 20), // Preview de los primeros 20
    });
});

/**
 * POST /api/cadafe/preview
 * Body: { contenido: string, tipo: 'txt'|'csv' }
 * Parsea sin guardar — retorna estadísticas y preview.
 */
const previewCadafe = asyncHandler(async (req, res) => {
    const { contenido, tipo } = req.body;

    if (!contenido || typeof contenido !== 'string') {
        return res.status(400).json({ ok: false, mensaje: 'Se requiere el contenido del archivo.' });
    }

    const tipoLimpio = (tipo || 'txt').toLowerCase();
    const nomenclaturasCrudas = tipoLimpio === 'csv'
        ? cadafeImportService.parseCsvContent(contenido)
        : cadafeImportService.parseTxtContent(contenido);

    const glosario = await Departamento.find();
    const { equipos, stats } = cadafeImportService.limpiarNomenclaturas(nomenclaturasCrudas, 'CADAFE', glosario);

    res.status(200).json({
        ok: true,
        stats,
        preview: equipos.slice(0, 30),
    });
});

/**
 * GET /api/cadafe/duplicados
 * Detecta equipos con el mismo nombre en ambos dominios (CADAFE y ELEVAL).
 */
const getDuplicados = asyncHandler(async (req, res) => {
    const duplicados = await cadafeImportService.getDuplicadosInterdominio();

    res.status(200).json({
        ok: true,
        total: duplicados.length,
        duplicados,
    });
});

/**
 * GET /api/cadafe/ad/test
 * Prueba la conexión con el AD de CADAFE.
 */
const testConexionCadafeAD = asyncHandler(async (req, res) => {
    const resultado = await cadafeAdService.testConexion();
    const status = resultado.ok ? 200 : 500;
    res.status(status).json(resultado);
});

/**
 * GET /api/cadafe/ad/status
 * Obtiene la última fecha de sincronización del AD de CADAFE.
 */
const getStatusCadafeAD = asyncHandler(async (req, res) => {
    const status = await SystemStatus.findOne({ key: 'last_cadafe_ad_sync' });
    res.status(200).json({
        ok: true,
        lastSync: status ? status.value : null
    });
});

/**
 * GET /api/cadafe/ad/preview
 * Previsualiza los equipos disponibles en el AD de CADAFE.
 */
const previewCadafeAD = asyncHandler(async (req, res) => {
    const equiposAD = await cadafeAdService.getEquiposAD();
    res.status(200).json({
        ok: true,
        total: equiposAD.length,
        mensaje: "Previsualización de equipos AD CADAFE",
        equipos: equiposAD
    });
});

/**
 * POST /api/cadafe/ad/sincronizar
 * Sincroniza equipos desde el AD de CADAFE hacia MongoDB.
 */
const sincronizarCadafeAD = asyncHandler(async (req, res) => {
    /*   Bloqueado por requerimiento: CADAFE solo se maneja por importación manual de archivos.
    console.log(`[CADAFE AD SYNC] Iniciando sincronización...`);
    const start = Date.now();

    const equiposAD = await cadafeAdService.getEquiposAD();
    const resultado = await cadafeImportService.sincronizarCadafeDesdeAD(equiposAD);

    await SystemStatus.findOneAndUpdate(
        { key: 'last_cadafe_ad_sync' },
        { value: new Date() },
        { upsert: true }
    );

    const totalTime = ((Date.now() - start) / 1000).toFixed(2);
    */
    res.status(200).json({
        ok: true,
        mensaje: "Sincronización AD CADAFE desactivada (Solo importación manual)",
        resultado: { creados: 0, actualizados: 0 },
        tiempo: "0s"
    });
});



/**
 * DELETE /api/cadafe/clear
 * Elimina todos los equipos importados bajo el dominio CADAFE.
 */
const clearCadafe = asyncHandler(async (req, res) => {
    const eliminados = await cadafeImportService.clearDominio('CADAFE');
    res.status(200).json({
        ok: true,
        mensaje: 'Todos los equipos de CADAFE eliminados correctamente.',
        eliminados: eliminados.deletedCount || 0
    });
});

module.exports = { 
    importarCadafe, 
    previewCadafe, 
    getDuplicados, 
    testConexionCadafeAD, 
    getStatusCadafeAD, 
    previewCadafeAD, 
    sincronizarCadafeAD,
    clearCadafe,
};
