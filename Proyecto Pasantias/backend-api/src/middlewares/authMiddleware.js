const jwt = require('jsonwebtoken');
const Usuario = require('../models/Usuario');

/**
 * Middleware que verifica el token JWT en el header Authorization.
 * Si es válido, adjunta el usuario a req.user y llama a next().
 * Si no, responde con 401.
 */
const protect = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ ok: false, mensaje: 'No autorizado. Token requerido.' });
        }

        const token = authHeader.split(' ')[1];
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        // Verificar que el usuario todavía existe y está activo
        const usuario = await Usuario.findById(decoded.id).select('-contraseña');
        if (!usuario) {
            return res.status(401).json({ ok: false, mensaje: 'Usuario no encontrado.' });
        }
        if (!usuario.activo) {
            return res.status(403).json({ ok: false, mensaje: 'Cuenta deshabilitada. Contacte al administrador.' });
        }

        req.user = usuario;
        next();
    } catch (error) {
        return res.status(401).json({ ok: false, mensaje: 'Token inválido o expirado.' });
    }
};

/**
 * Middleware que restringe el acceso solo a usuarios con rol 'admin'.
 * Debe usarse DESPUÉS del middleware protect.
 */
const soloAdmin = (req, res, next) => {
    if (!req.user || req.user.rol !== 'admin') {
        return res.status(403).json({ ok: false, mensaje: 'Acceso denegado. Se requiere rol de Administrador.' });
    }
    next();
};

module.exports = { protect, soloAdmin };
