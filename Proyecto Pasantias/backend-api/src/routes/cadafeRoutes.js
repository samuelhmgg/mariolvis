const express = require('express');
const router = express.Router();
const { 
    importarCadafe, 
    previewCadafe, 
    getDuplicados,
    testConexionCadafeAD,
    getStatusCadafeAD,
    previewCadafeAD,
    sincronizarCadafeAD,
    clearCadafe
} = require('../controllers/cadafeController');

const { protect, soloAdmin } = require('../middlewares/authMiddleware');

// [POST] - Importar archivo CADAFE y guardar en MongoDB (solo admin)
router.post('/importar', protect, soloAdmin, importarCadafe);

// [POST] - Preview del archivo sin guardar (solo admin)
router.post('/preview', protect, soloAdmin, previewCadafe);

// [GET] - Obtener equipos duplicados (requiere login)
router.get('/duplicados', protect, getDuplicados);

// [DELETE] - Borrar todos los equipos del dominio CADAFE (PROTEGIDO - Solo Admin)
router.delete('/clear', protect, soloAdmin, clearCadafe);

module.exports = router;
