const { Router } = require('express');
const { testConexion, sincronizarEquipos, previewEquipos, ocsPreview, getStatus } = require('../controllers/adController');

/**
 * Definición de rutas para la integración con Active Directory y OCS Inventory.
 * Prefijo de ruta: /api/ad
 */

const router = Router();

/**
 * GET /api/ad/test
 * Punto de entrada para validar la comunicación LDAP con el servidor corporativo.
 */
router.get('/test', testConexion);

/**
 * GET /api/ad/status
 * Consulta la metadata del sistema para saber cuándo ocurrió la última sincronización masiva.
 */
router.get('/status', getStatus);

/**
 * GET /api/ad/preview
 * Permite visualizar el mapeo de equipos del AD en tiempo real sin alterar la base de datos.
 */
router.get('/preview', previewEquipos);

/**
 * GET /api/ad/ocs-preview
 * Expone el mapa de contacto de OCS Inventory para fines de depuración y monitoreo de red.
 */
router.get('/ocs-preview', ocsPreview);

/**
 * POST /api/ad/sincronizar
 * Accionador del proceso de actualización profunda (AD + OCS -> MongoDB).
 * Actualiza registros existentes y limpia equipos que ya no figuran en el inventario de red.
 */
router.post('/sincronizar', sincronizarEquipos);

module.exports = router;
