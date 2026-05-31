const express = require('express');
const equipoController = require('../controllers/equipoController');
const reporteController = require('../controllers/reporteController');
const { validarId, validarSincronizacion, validarActualizacion } = require('../validators/equipoValidator');
const { protect } = require('../middlewares/authMiddleware');

/**
 * Rutas para la gestión integral de equipos (C.R.U.D.) y generación de reportes operativos.
 * Prefijo de ruta: /api/equipos
 */

const router = express.Router();

/**
 * GET /api/equipos/siguiente
 * Obtiene la siguiente nomenclatura sugerida para un departamento.
 */
router.get('/siguiente', equipoController.getNextNomenclature);

/**
 * POST /api/equipos/sincronizar
 * Registra o actualiza un equipo individual con validación de esquema previa.
 */
router.post('/sincronizar', validarSincronizacion, equipoController.createEquipo);

/**
 * GET /api/equipos
 * Recupera la lista de equipos con soporte para filtrado dinámico por dominio y departamento.
 */
router.get('/', equipoController.getEquipos);

/**
 * GET /api/equipos/:id
 * Recupera el registro técnico completo de un equipo específico mediante su ID.
 */
router.get('/:id', validarId, equipoController.getEquipoById);

/**
 * PUT /api/equipos/:id
 * Actualiza la información operativa de un equipo (usuario, estado, ubicación, etc.).
 */
router.put('/:id', validarActualizacion, equipoController.updateEquipo);

/**
 * DELETE /api/equipos/:id
 * Elimina permanentemente el registro de un equipo de la base de datos central.
 */
router.delete('/:id', validarId, equipoController.deleteEquipo);

/**
 * POST /api/equipos/reporte-excel
 * Genera y sirve un archivo binario Excel (.xlsx) con los datos filtrados del inventario.
 */
router.post('/reporte-excel', reporteController.generateEquipmentExcel);

/**
 * POST /api/equipos/verificar  [JWT requerido]
 * Registra qué usuario verificó la existencia de un equipo en el AD.
 * Solo escribe si el campo `creadoPor` está vacío.
 */
router.post('/verificar', protect, equipoController.verificarEquipo);

module.exports = router;