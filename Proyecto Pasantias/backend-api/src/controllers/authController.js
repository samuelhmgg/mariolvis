const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const Usuario = require('../models/Usuario');

// ──────────────────────────────────────────────────────────────────────────────
// Helper: Generar JWT firmado con el ID del usuario
// ──────────────────────────────────────────────────────────────────────────────
const generarToken = (id) => {
    return jwt.sign({ id }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || '30d',
    });
};

// ──────────────────────────────────────────────────────────────────────────────
// POST /api/auth/login
// Body: { usuario, contraseña }
// Responde con el perfil del usuario + JWT si las credenciales son válidas
// ──────────────────────────────────────────────────────────────────────────────
const login = async (req, res) => {
    try {
        const { usuario, contraseña } = req.body;

        if (!usuario || !contraseña) {
            return res.status(400).json({ ok: false, mensaje: 'Usuario y contraseña son requeridos.' });
        }

        // Buscar por usuario corporativo (case-insensitive), incluyendo la contraseña para comparar
        const user = await Usuario.findOne({ usuario: usuario.toUpperCase() }).select('+contraseña');
        if (!user) {
            return res.status(401).json({ ok: false, mensaje: 'Usuario o contraseña incorrectos.' });
        }

        // Verificar contraseña con bcrypt
        const esValida = await user.verificarContraseña(contraseña);
        if (!esValida) {
            return res.status(401).json({ ok: false, mensaje: 'Usuario o contraseña incorrectos.' });
        }

        // Verificar que la cuenta esté activa
        if (!user.activo) {
            return res.status(403).json({ ok: false, mensaje: 'Su cuenta ha sido deshabilitada. Contacte al administrador.' });
        }

        const token = generarToken(user._id);

        // Construir el perfil sin contraseña para retornar al APK
        const perfil = {
            _id: user._id,
            usuario: user.usuario,
            nombre: user.nombre,
            apellido: user.apellido,
            cedula: user.cedula,
            cargo: user.cargo,
            telefono: user.telefono,
            foto: user.foto || null,
            rol: user.rol,
            activo: user.activo,
            debeCambiarPass: user.debeCambiarPass,
            fechaCreado: user.fechaCreado,
            fechaActualizado: user.fechaActualizado,
        };

        return res.status(200).json({ ok: true, token, usuario: perfil });

    } catch (error) {
        console.error('[AUTH] Error en login:', error);
        return res.status(500).json({ ok: false, mensaje: 'Error interno del servidor.' });
    }
};

// ──────────────────────────────────────────────────────────────────────────────
// GET /api/auth/sync-usuarios  [Requiere JWT]
// Retorna la lista de todos los usuarios (sin contraseñas) para cachear en SQLite
// ──────────────────────────────────────────────────────────────────────────────
const syncUsuarios = async (req, res) => {
    try {
        const usuarios = await Usuario.find({}).select('-contraseña').sort({ fechaCreado: -1 });
        return res.status(200).json({ ok: true, total: usuarios.length, usuarios });
    } catch (error) {
        console.error('[AUTH] Error en sync-usuarios:', error);
        return res.status(500).json({ ok: false, mensaje: 'Error al obtener la lista de usuarios.' });
    }
};

// ──────────────────────────────────────────────────────────────────────────────
// POST /api/auth/migrate  [Requiere JWT + rol admin]
// Body: { usuarios: [...] }  — Array de usuarios del SQLite local
// Migra los usuarios existentes en el teléfono al servidor MongoDB.
// Si el usuario (por cédula) ya existe en Mongo, se omite (no sobreescribe).
// ──────────────────────────────────────────────────────────────────────────────
const migrateUsuarios = async (req, res) => {
    try {
        const { usuarios } = req.body;

        if (!Array.isArray(usuarios) || usuarios.length === 0) {
            return res.status(400).json({ ok: false, mensaje: 'Se requiere un array de usuarios para migrar.' });
        }

        let migrados = 0;
        let omitidos = 0;
        const errores = [];

        for (const u of usuarios) {
            try {
                // Verificar si ya existe por cédula o por usuario corporativo
                const existe = await Usuario.findOne({
                    $or: [{ cedula: u.cedula }, { usuario: u.usuario?.toUpperCase() }]
                });

                if (existe) {
                    omitidos++;
                    continue;
                }

                // La contraseña viene del SQLite 
                // Crea el usuario con la contraseña indicada; el pre('save') la hasheará automáticamente
                const nuevoUsuario = new Usuario({
                    usuario: u.usuario?.toUpperCase(),
                    contraseña: u.contraseña || u.cedula, // fallback: cédula como contraseña inicial
                    nombre: u.nombre || 'Sin nombre',
                    apellido: u.apellido || '',
                    cedula: u.cedula,
                    cargo: u.cargo || 'Sin asignar',
                    telefono: u.telefono || null,
                    rol: u.rol || 'estandar',
                    foto: u.foto || null,
                    activo: u.activo !== undefined ? Boolean(u.activo) : true,
                    debeCambiarPass: u.debeCambiarPass !== undefined ? Boolean(u.debeCambiarPass) : true,
                });

                await nuevoUsuario.save();
                migrados++;

            } catch (err) {
                errores.push({ usuario: u.usuario, error: err.message });
            }
        }

        return res.status(200).json({
            ok: true,
            mensaje: `Migración completada: ${migrados} migrados, ${omitidos} omitidos (ya existían).`,
            migrados,
            omitidos,
            errores,
        });

    } catch (error) {
        console.error('[AUTH] Error en migrate:', error);
        return res.status(500).json({ ok: false, mensaje: 'Error durante la migración.' });
    }
};


// POST /api/auth/bootstrap — PÚBLICA pero solo funciona si NO hay usuarios.
// Crea el primer administrador del sistema.

const bootstrap = async (req, res) => {
    try {
        const count = await Usuario.countDocuments();
        if (count > 0) {
            return res.status(403).json({ 
                ok: false, 
                mensaje: 'El sistema ya tiene usuarios. Bootstrap no disponible.' 
            });
        }

        const { usuario, contraseña, nombre, apellido, cedula, cargo, telefono } = req.body;

        if (!usuario || !contraseña || !nombre || !apellido || !cedula || !cargo) {
            return res.status(400).json({ ok: false, mensaje: 'Faltan campos requeridos.' });
        }

        const primerAdmin = new Usuario({
            usuario: usuario.toUpperCase(),
            contraseña,
            nombre,
            apellido,
            cedula,
            cargo,
            telefono: telefono || null,
            foto: null, // Bootstrap inicial sin foto
            rol: 'admin',
            activo: true,
            debeCambiarPass: false,
        });

        await primerAdmin.save();
        const token = generarToken(primerAdmin._id);

        return res.status(201).json({
            ok: true,
            mensaje: '✅ Primer administrador creado exitosamente.',
            token,
            usuario: {
                _id: primerAdmin._id,
                usuario: primerAdmin.usuario,
                nombre: primerAdmin.nombre,
                apellido: primerAdmin.apellido,
                cedula: primerAdmin.cedula,
                cargo: primerAdmin.cargo,
                rol: primerAdmin.rol,
                activo: primerAdmin.activo,
                debeCambiarPass: false
            },
        });
    } catch (error) {
        console.error('[AUTH] ERROR EN BOOTSTRAP:', error);
        return res.status(500).json({ 
            ok: false, 
            mensaje: 'Error interno en bootstrap: ' + error.message,
            detalle: error.stack
        });
    }
};

const systemStatus = async (req, res) => {
    try {
        const count = await Usuario.countDocuments();
        return res.status(200).json({ 
            ok: true, 
            hasUsers: count > 0 
        });
    } catch (error) {
        console.error('[AUTH] Error en systemStatus:', error);
        return res.status(500).json({ ok: false, mensaje: 'Error al obtener estado.' });
    }
};

module.exports = { login, syncUsuarios, migrateUsuarios, bootstrap, systemStatus };