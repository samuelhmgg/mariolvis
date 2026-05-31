const express = require('express');
const router = express.Router();
const { createUser, updateUser, toggleActive, changePassword, changeRole, uploadPhoto, getUsers, getMe } = require('../controllers/userController');
const { protect, soloAdmin } = require('../middlewares/authMiddleware');
const multer = require('multer');
const path = require('path');

// Configuración de almacenamiento para fotos
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/profiles/');
    },
    filename: (req, file, cb) => {
        const { cedula } = req.params;
        const cleanCedula = cedula.replace(/[.\-]/g, '');
        cb(null, `profile_${cleanCedula}_${Date.now()}${path.extname(file.originalname)}`);
    }
});
const upload = multer({ storage });


// Todas las rutas de /api/users requieren JWT
router.use(protect);

// GET  /api/users/me — El propio usuario obtiene sus datos con estadísticas de equipos
router.get('/me', getMe);

// GET  /api/users — Solo admin: obtiene todos los usuarios con conteo de equipos verificados
router.get('/', soloAdmin, getUsers);

// POST /api/users — Solo admin: crear usuario en MongoDB
router.post('/', soloAdmin, createUser);

// PUT  /api/users/:cedula  — El propio usuario o admin puede actualizar perfil
router.put('/:cedula', updateUser);

// PUT  /api/users/:cedula/toggle — Solo admin: habilitar/deshabilitar (baja inmediata)
router.put('/:cedula/toggle', soloAdmin, toggleActive);

// PUT  /api/users/:cedula/role  — Solo admin: cambiar rol
router.put('/:cedula/role', soloAdmin, changeRole);

// PUT  /api/users/:cedula/password — El propio usuario o admin puede cambiar contraseña
router.put('/:cedula/password', changePassword);

// POST /api/users/:cedula/photo — Subir foto de perfil
router.post('/:cedula/photo', upload.single('foto'), uploadPhoto);

module.exports = router;
