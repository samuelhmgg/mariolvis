const express = require('express');
const router = express.Router();
const { login, syncUsuarios, migrateUsuarios, bootstrap, systemStatus } = require('../controllers/authController');
const { protect, soloAdmin } = require('../middlewares/authMiddleware');

// GET /api/auth/status — Pública: verifica si ya hay usuarios
router.get('/status', systemStatus);

// POST /api/auth/login  — Pública: autentica y retorna JWT
router.post('/login', login);

// POST /api/auth/bootstrap — Pública: crea el primer admin (solo si la DB está vacía)
router.post('/bootstrap', bootstrap);


// GET /api/auth/sync-usuarios  — Protegida: descarga lista de usuarios para caché local
router.get('/sync-usuarios', protect, syncUsuarios);

// POST /api/auth/migrate  — Solo admin: migración única de usuarios desde SQLite local
router.post('/migrate', protect, soloAdmin, migrateUsuarios);

module.exports = router;
