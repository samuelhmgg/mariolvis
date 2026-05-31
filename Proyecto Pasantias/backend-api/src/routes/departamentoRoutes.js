const express = require('express');
const router = express.Router();
const {
    getDepartamentos,
    seedDepartamentos,
    createDepartamento,
    updateDepartamento,
    deleteDepartamento
} = require('../controllers/departamentoController');
const { protect, soloAdmin } = require('../middlewares/authMiddleware');

// Ruta pública: cualquier usuario autenticado puede consultar
router.get('/', getDepartamentos);

// Rutas protegidas solo Admin: crear, editar, eliminar
router.post('/', protect, soloAdmin, createDepartamento);
router.put('/:id', protect, soloAdmin, updateDepartamento);
router.delete('/:id', protect, soloAdmin, deleteDepartamento);

// Seed (mantenimiento)
router.post('/seed', protect, soloAdmin, seedDepartamentos);

module.exports = router;
