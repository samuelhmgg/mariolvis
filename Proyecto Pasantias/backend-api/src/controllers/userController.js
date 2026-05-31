const bcrypt = require('bcrypt');
const Usuario = require('../models/Usuario');
const Equipo = require('../models/Equipo');
const path = require('path');
const fs = require('fs');

/** Elimina el archivo físico de una foto de perfil si existe en el disco */
const deletePhotoFile = (filename) => {
    if (!filename || !filename.startsWith('profile_')) return;
    try {
        const filePath = path.join(__dirname, '..', '..', 'uploads', 'profiles', filename);
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
            console.log(`[PHOTO] Archivo eliminado del disco: ${filename}`);
        }
    } catch (err) {
        console.warn(`[PHOTO] No se pudo eliminar el archivo ${filename}:`, err.message);
    }
};

// ──────────────────────────────────────────────────────────────────────────────
// POST /api/users  [Requiere JWT + admin]
// Body: { usuario, contraseña, nombre, apellido, cedula, cargo, telefono, rol, debeCambiarPass }
// Crea un nuevo usuario en MongoDB
// ──────────────────────────────────────────────────────────────────────────────
const createUser = async (req, res) => {
    try {
        const { usuario, contraseña, nombre, apellido, cedula, cargo, telefono, rol, debeCambiarPass } = req.body;

        if (!usuario || !contraseña || !nombre || !apellido || !cedula || !cargo) {
            return res.status(400).json({ ok: false, mensaje: 'Faltan campos requeridos: usuario, contraseña, nombre, apellido, cedula, cargo.' });
        }

        // Verificar duplicados
        const existeCedula = await Usuario.findOne({ cedula });
        if (existeCedula) {
            return res.status(409).json({ ok: false, mensaje: 'Ya existe un usuario con esa cédula.' });
        }
        const existeUsuario = await Usuario.findOne({ usuario: usuario.toUpperCase() });
        if (existeUsuario) {
            return res.status(409).json({ ok: false, mensaje: 'El nombre de usuario corporativo ya está en uso.' });
        }

        const nuevoUsuario = new Usuario({
            usuario,
            contraseña, // El pre('save') lo hashea automáticamente
            nombre,
            apellido,
            cedula,
            cargo,
            telefono: telefono || null,
            rol: rol || 'estandar',
            activo: true,
            debeCambiarPass: debeCambiarPass !== undefined ? debeCambiarPass : true,
        });

        const guardado = await nuevoUsuario.save();
        return res.status(201).json({ ok: true, mensaje: 'Usuario creado exitosamente.', usuario: guardado });

    } catch (error) {
        console.error('[USERS] Error en createUser:', error);
        return res.status(500).json({ ok: false, mensaje: 'Error al crear el usuario.' });
    }
};

// ──────────────────────────────────────────────────────────────────────────────
// PUT /api/users/:cedula  [Requiere JWT + admin o propio usuario]
// Body: { nombre, apellido, cargo, telefono, rol, foto }
// Actualiza los datos de perfil de un usuario
// ──────────────────────────────────────────────────────────────────────────────
const updateUser = async (req, res) => {
    try {
        const { cedula } = req.params;
        const { nombre, apellido, cargo, telefono, rol, foto } = req.body;

        // SEGURIDAD: Solo el Administrador puede editar a otros.
        // Un usuario estándar SOLO puede editarse a sí mismo.
        if (req.user.rol !== 'admin' && req.user.cedula !== cedula) {
            return res.status(403).json({ ok: false, mensaje: 'No tiene permiso para editar este perfil.' });
        }

        // Búsqueda ultra-flexible: Ignora puntos y guiones en la búsqueda
        const cleanCedula = cedula.replace(/[.\-]/g, '');
        const regexPattern = cleanCedula.split('').join('[\\.\\-]*');
        const usuario = await Usuario.findOne({
            cedula: { $regex: new RegExp(regexPattern, 'i') }
        });

        if (!usuario) {
            return res.status(404).json({ ok: false, mensaje: 'Usuario no encontrado.' });
        }

        if (nombre)    usuario.nombre   = nombre;
        if (apellido)  usuario.apellido = apellido;
        if (cargo)     usuario.cargo    = cargo;
        if (telefono !== undefined) usuario.telefono = telefono;
        if (rol)       usuario.rol      = rol;
        // foto puede ser null (para eliminarla) o un string (nombre de archivo)
        if (foto !== undefined) {
            // Si se está eliminando la foto (foto === null), borrar el archivo físico
            if (foto === null && usuario.foto) {
                deletePhotoFile(usuario.foto);
            }
            usuario.foto = foto;
        }

        const actualizado = await usuario.save();
        return res.status(200).json({ ok: true, mensaje: 'Usuario actualizado.', usuario: actualizado });

    } catch (error) {
        console.error('[USERS] Error en updateUser:', error);
        return res.status(500).json({ ok: false, mensaje: 'Error al actualizar el usuario.' });
    }
};

// PUT /api/users/:cedula/toggle  [Requiere JWT + admin]
// Body: { activo: true/false }
// Habilita o deshabilita un usuario — BAJA INMEDIATA GLOBAL

const toggleActive = async (req, res) => {
    try {
        const { cedula } = req.params;
        const { activo } = req.body;

        if (activo === undefined) {
            return res.status(400).json({ ok: false, mensaje: 'Se requiere el campo "activo".' });
        }

        // Búsqueda ultra-flexible
        const cleanCedula = cedula.replace(/[.\-]/g, '');
        const regexPattern = cleanCedula.split('').join('[\\.\\-]*');
        const usuario = await Usuario.findOne({
            cedula: { $regex: new RegExp(regexPattern, 'i') }
        });

        if (!usuario) {
            return res.status(404).json({ ok: false, mensaje: 'Usuario no encontrado.' });
        }

        // Prevenir que el admin se deshabilite a sí mismo
        if (usuario._id.toString() === req.user._id.toString() && !activo) {
            return res.status(400).json({ ok: false, mensaje: 'No puedes deshabilitarte a ti mismo.' });
        }

        usuario.activo = activo;
        await usuario.save();

        const accion = activo ? 'habilitado' : 'deshabilitado';
        return res.status(200).json({ ok: true, mensaje: `Usuario ${accion} correctamente.`, usuario });

    } catch (error) {
        console.error('[USERS] Error en toggleActive:', error);
        return res.status(500).json({ ok: false, mensaje: 'Error al cambiar el estado del usuario.' });
    }
};


// PUT /api/users/:cedula/password  [Requiere JWT — el propio usuario o admin]
// Body: { nuevaContraseña }
// Cambia la contraseña y marca debeCambiarPass = false

const changePassword = async (req, res) => {
    try {
        const { cedula } = req.params;
        const { nuevaContraseña } = req.body;

        if (!nuevaContraseña) {
            return res.status(400).json({ ok: false, mensaje: 'Se requiere la nueva contraseña.' });
        }

        // Búsqueda ultra-flexible
        const cleanCedula = cedula.replace(/[.\-]/g, '');
        const regexPattern = cleanCedula.split('').join('[\\.\\-]*');
        const usuario = await Usuario.findOne({
            cedula: { $regex: new RegExp(regexPattern, 'i') }
        });

        if (!usuario) {
            return res.status(404).json({ ok: false, mensaje: 'Usuario no encontrado.' });
        }

        usuario.contraseña = nuevaContraseña; // El pre('save') lo hashea
        usuario.debeCambiarPass = false;
        await usuario.save();

        return res.status(200).json({ ok: true, mensaje: 'Contraseña actualizada correctamente.' });

    } catch (error) {
        console.error('[USERS] Error en changePassword:', error);
        return res.status(500).json({ ok: false, mensaje: 'Error al cambiar la contraseña.' });
    }
};

// PUT /api/users/:cedula/role  [Requiere JWT + admin]
// Body: { rol: 'admin' | 'estandar' }
// 
const changeRole = async (req, res) => {
    try {
        const { cedula } = req.params;
        const { rol } = req.body;

        if (!['admin', 'estandar'].includes(rol)) {
            return res.status(400).json({ ok: false, mensaje: 'Rol inválido. Debe ser "admin" o "estandar".' });
        }

        // Búsqueda ultra-flexible
        const cleanCedula = cedula.replace(/[.\-]/g, '');
        const regexPattern = cleanCedula.split('').join('[\\.\\-]*');
        const usuario = await Usuario.findOne({
            cedula: { $regex: new RegExp(regexPattern, 'i') }
        });

        if (!usuario) {
            return res.status(404).json({ ok: false, mensaje: 'Usuario no encontrado.' });
        }

        if (usuario._id.toString() === req.user._id.toString()) {
            return res.status(400).json({ ok: false, mensaje: 'No puedes cambiar tu propio rol.' });
        }

        usuario.rol = rol;
        await usuario.save();

        return res.status(200).json({ ok: true, mensaje: `Rol cambiado a "${rol}".`, usuario });

    } catch (error) {
        console.error('[USERS] Error en changeRole:', error);
        return res.status(500).json({ ok: false, mensaje: 'Error al cambiar el rol.' });
    }
};

// ──────────────────────────────────────────────────────────────────────────────
// POST /api/users/:cedula/photo  [Requiere JWT]
// Recibe un archivo "foto" (multipart) y actualiza la ruta en MongoDB
// ──────────────────────────────────────────────────────────────────────────────
const uploadPhoto = async (req, res) => {
    try {
        const { cedula } = req.params;
        console.log(`[PHOTO] Iniciando subida para cédula: ${cedula}`);

        if (!req.file) {
            console.log('[PHOTO] Error: No se recibió ningún archivo en req.file');
            return res.status(400).json({ ok: false, mensaje: 'No se recibió ninguna imagen.' });
        }

        console.log(`[PHOTO] Archivo recibido: ${req.file.filename}, Tamaño: ${req.file.size}`);

        // Búsqueda ultra-flexible
        const cleanCedula = cedula.replace(/[.\-]/g, '');
        const regexPattern = cleanCedula.split('').join('[\\.\\-]*');
        const usuario = await Usuario.findOne({
            cedula: { $regex: new RegExp(regexPattern, 'i') }
        });

        if (!usuario) {
            console.log(`[PHOTO] Error: Usuario con cédula ${cedula} no encontrado.`);
            return res.status(404).json({ ok: false, mensaje: 'Usuario no encontrado.' });
        }

        // Si el usuario ya tenía una foto, eliminar el archivo físico anterior
        if (usuario.foto && usuario.foto !== req.file.filename) {
            deletePhotoFile(usuario.foto);
        }

        // Guardamos el nombre del archivo (no la ruta completa, para ser flexibles)
        usuario.foto = req.file.filename;
        
        // Forzar actualización de updatedAt
        usuario.markModified('foto');
        
        const guardado = await usuario.save();
        console.log(`[PHOTO] Éxito: MongoDB actualizado para ${usuario.usuario}. Foto: ${guardado.foto}`);

        return res.status(200).json({
            ok: true,
            mensaje: 'Foto subida y actualizada.',
            filename: req.file.filename,
            usuario: guardado
        });

    } catch (error) {
        console.error('[PHOTO] Error crítico en uploadPhoto:', error);
        return res.status(500).json({ ok: false, mensaje: 'Error al procesar la subida de foto.' });
    }
};

// ──────────────────────────────────────────────────────────────────────────────
// GET /api/users  [Requiere JWT + admin]
// Retorna todos los usuarios con el conteo de equipos que han verificado.
// Usa agregación MongoDB para calcular el número directamente en la BD.
// ──────────────────────────────────────────────────────────────────────────────
const getUsers = async (req, res) => {
    try {
        // Obtenemos todos los usuarios (sin pass) y todos los equipos asociados a usuarios
        const [usuarios, todosLosEquipos] = await Promise.all([
            Usuario.find({}).select('-contraseña').sort({ usuario: 1 }).lean(),
            Equipo.find({ creadoPor: { $ne: null } }).select('nomenclatura creadoPor fecha_registro').lean()
        ]);

        // Mapeamos los equipos por el ID del usuario para acceso rápido O(1)
        const equiposPorUsuario = todosLosEquipos.reduce((acc, eq) => {
            const userId = eq.creadoPor.toString();
            if (!acc[userId]) acc[userId] = [];
            acc[userId].push({
                nomenclatura: eq.nomenclatura,
                fecha: eq.fecha_registro
            });
            return acc;
        }, {});

        // Enriquecemos la lista de usuarios con sus estadísticas
        const usuariosConStats = usuarios.map(u => {
            const items = equiposPorUsuario[u._id.toString()] || [];
            return {
                ...u,
                equiposCreados: items.length,
                nomenclaturas: items
            };
        });

        return res.status(200).json({
            ok: true,
            total: usuariosConStats.length,
            usuarios: usuariosConStats
        });
    } catch (error) {
        console.error('[USERS] Error en getUsers:', error);
        return res.status(500).json({ ok: false, mensaje: 'Error al obtener usuarios.' });
    }
};


// ──────────────────────────────────────────────────────────────────────────────
// GET /api/users/me  [Requiere JWT]
// Retorna el perfil del usuario actual enriquecido con sus estadísticas.
// ──────────────────────────────────────────────────────────────────────────────
const getMe = async (req, res) => {
    try {
        const userId = req.user._id;

        // Buscamos los equipos y el conteo en paralelo para máxima eficiencia
        const [equipos, usuarioData] = await Promise.all([
            Equipo.find({ creadoPor: userId }).select('nomenclatura fecha_registro').lean(),
            Usuario.findById(userId).select('-contraseña').lean()
        ]);

        if (!usuarioData) {
            return res.status(404).json({ ok: false, mensaje: 'Usuario no encontrado.' });
        }

        // Combinamos la data del usuario con sus estadísticas
        const usuarioConStats = {
            ...usuarioData,
            equiposCreados: equipos.length,
            nomenclaturas: equipos.map(e => ({
                nomenclatura: e.nomenclatura,
                fecha: e.fecha_registro
            }))
        };

        return res.status(200).json({
            ok: true,
            usuario: usuarioConStats
        });
    } catch (error) {
        console.error('[USERS] Error en getMe:', error);
        return res.status(500).json({ ok: false, mensaje: 'Error al obtener datos del perfil.' });
    }
};

module.exports = { createUser, updateUser, toggleActive, changePassword, changeRole, uploadPhoto, getUsers, getMe };
