import { getDatabase } from '../database/database';

// ──────────────────────────────────────────────────────────────────────────────
// NUEVO: Inserta o actualiza un usuario en el SQLite local a partir de datos
// recibidos del servidor. NO almacena la contraseña (solo perfil + estado).
// Usa la cédula como clave única (UPSERT).
// ──────────────────────────────────────────────────────────────────────────────
export const upsertUserLocal = (u) => {
    const db = getDatabase();
    const ahora = new Date().toISOString();
    // Normalizar: el campo _id de MongoDB va al mongo_id local
    const mongoId = u._id?.toString() || u.mongo_id || null;
    const fechaCreado = u.fechaCreado || u.createdAt || ahora;
    const fechaActualizado = u.fechaActualizado || u.updatedAt || ahora;

    // Verificar si ya existe por cédula
    const existe = db.getFirstSync('SELECT id FROM usuarios WHERE cedula = ?', [u.cedula]);

    if (existe) {
        // Actualizar todos los campos menos la contraseña (foto incluida si viene del servidor)
        db.runSync(
            `UPDATE usuarios SET
                usuario = ?, nombre = ?, apellido = ?, cargo = ?,
                telefono = ?, rol = ?, activo = ?, debeCambiarPass = ?,
                foto = ?,
                mongo_id = ?, fechaActualizado = ?
             WHERE cedula = ?`,
            [
                u.usuario?.toUpperCase(),
                u.nombre,
                u.apellido,
                u.cargo,
                u.telefono || null,
                u.rol || 'estandar',
                u.activo !== undefined ? (u.activo ? 1 : 0) : 1,
                u.debeCambiarPass !== undefined ? (u.debeCambiarPass ? 1 : 0) : 1,
                u.foto || null,
                mongoId,
                fechaActualizado,
                u.cedula,
            ]
        );
    } else {
        // Insertar nuevo — sin contraseña (el login offline no verifica hash)
        db.runSync(
            `INSERT INTO usuarios
                (usuario, contraseña, nombre, apellido, cedula, cargo, telefono, rol, activo, debeCambiarPass, mongo_id, fechaCreado, fechaActualizado)
             VALUES (?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                u.usuario?.toUpperCase(),
                u.nombre,
                u.apellido,
                u.cedula,
                u.cargo,
                u.telefono || null,
                u.rol || 'estandar',
                u.activo !== undefined ? (u.activo ? 1 : 0) : 1,
                u.debeCambiarPass !== undefined ? (u.debeCambiarPass ? 1 : 0) : 1,
                mongoId,
                fechaCreado,
                fechaActualizado,
            ]
        );
    }
};

// ──────────────────────────────────────────────────────────────────────────────
// NUEVO: Login offline — retorna el usuario del caché si está activo.
// No verifica contraseña (la validación ya ocurrió en el último login online).
// Solo usable cuando el servidor no es alcanzable.
// ──────────────────────────────────────────────────────────────────────────────
export const getUserForOfflineLogin = (usuario) => {
    const db = getDatabase();
    return db.getFirstSync(
        'SELECT * FROM usuarios WHERE UPPER(usuario) = UPPER(?)',
        [usuario]
    );
};

// ──────────────────────────────────────────────────────────────────────────────
// NUEVO: Retorna todos los usuarios del SQLite local INCLUYENDO la contraseña
// para el proceso de migración única hacia el servidor MongoDB.
// ──────────────────────────────────────────────────────────────────────────────
export const getAllUsersForMigration = () => {
    const db = getDatabase();
    return db.getAllSync(
        'SELECT usuario, contraseña, nombre, apellido, cedula, cargo, telefono, rol, activo, debeCambiarPass FROM usuarios'
    );
};


// Crea un nuevo usuario con todos los campos del esquema
export const createUser = (usuario, contraseña, nombre, apellido, cedula, cargo, telefono = null, rol = 'estandar', debeCambiarPass = 1) => {
    const db = getDatabase();
    const ahora = new Date().toISOString();
    const result = db.runSync(
        `INSERT OR IGNORE INTO usuarios (usuario, contraseña, nombre, apellido, cedula, cargo, telefono, rol, activo, debeCambiarPass, fechaCreado, fechaActualizado)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        [usuario.toUpperCase(), contraseña, nombre, apellido, cedula, cargo, telefono, rol, debeCambiarPass, ahora, ahora]
    );
    return result;
};


// Busca usuario por cédula
export const getUserByCedula = (cedula) => {
    const db = getDatabase();
    return db.getFirstSync('SELECT * FROM usuarios WHERE cedula = ?', [cedula]);
};

// Busca usuario por usuario corporativo
export const getUserByUsername = (usuario) => {
    const db = getDatabase();
    return db.getFirstSync('SELECT * FROM usuarios WHERE UPPER(usuario) = UPPER(?)', [usuario]);
};

// Valida credenciales y maneja estados de cuenta
export const getUserByCredentials = (usuario, contraseña) => {
    const db = getDatabase();
    // Primero buscamos al usuario sin filtrar por activo para saber si existe y su estado
    const user = db.getFirstSync(
        'SELECT * FROM usuarios WHERE UPPER(usuario) = UPPER(?) AND contraseña = ?',
        [usuario, contraseña]
    );

    if (!user) return null; // No existe o clave mala

    return user;
};

// Obtiene todos los usuarios (para panel admin)
export const getAllUsers = () => {
    const db = getDatabase();
    return db.getAllSync(
        'SELECT id, usuario, nombre, apellido, cedula, cargo, telefono, rol, activo, foto, debeCambiarPass, fechaCreado, fechaActualizado FROM usuarios ORDER BY fechaCreado DESC'
    );
};

// Elimina un usuario permanentemente
export const deleteUser = (id) => {
    const db = getDatabase();
    return db.runSync('DELETE FROM usuarios WHERE id = ?', [id]);
};

// Obtiene un usuario por ID
export const getUserById = (id) => {
    const db = getDatabase();
    return db.getFirstSync('SELECT * FROM usuarios WHERE id = ?', [id]);
};

// Cambia el rol de un usuario (admin <-> normal)
export const updateUserRole = (id, nuevoRol) => {
    const db = getDatabase();
    const ahora = new Date().toISOString();
    return db.runSync(
        'UPDATE usuarios SET rol = ?, fechaActualizado = ? WHERE id = ?',
        [nuevoRol, ahora, id]
    );
};

// Habilita o deshabilita un usuario
export const toggleUserActive = (id, activo) => {
    const db = getDatabase();
    const ahora = new Date().toISOString();
    return db.runSync(
        'UPDATE usuarios SET activo = ?, fechaActualizado = ? WHERE id = ?',
        [activo ? 1 : 0, ahora, id]
    );
};

// Actualiza datos del perfil de un usuario (nombre, cargo, y opcionalmente contraseña)
export const updateUserProfile = (id, nombre, apellido, cargo, telefono, contraseña = null) => {
    const db = getDatabase();
    const ahora = new Date().toISOString();
    if (contraseña) {
        return db.runSync(
            'UPDATE usuarios SET nombre = ?, apellido = ?, cargo = ?, telefono = ?, contraseña = ?, fechaActualizado = ? WHERE id = ?',
            [nombre, apellido, cargo, telefono, contraseña, ahora, id]
        );
    } else {
        return db.runSync(
            'UPDATE usuarios SET nombre = ?, apellido = ?, cargo = ?, telefono = ?, fechaActualizado = ? WHERE id = ?',
            [nombre, apellido, cargo, telefono, ahora, id]
        );
    }
};

// Actualiza la foto de perfil de un usuario
export const updateUserPhoto = (id, fotoUri) => {
    const db = getDatabase();
    const ahora = new Date().toISOString();
    return db.runSync(
        'UPDATE usuarios SET foto = ?, fechaActualizado = ? WHERE id = ?',
        [fotoUri, ahora, id]
    );
};
// Obtiene la cantidad total de usuarios registrados
export const getUserCount = () => {
    const db = getDatabase();
    const result = db.getFirstSync('SELECT COUNT(*) as count FROM usuarios');
    return result ? result.count : 0;
};

// Completa el primer inicio de sesión cambiando contraseña y desactivando el marcador obligatorio
export const finishFirstLogin = (id, nombre, apellido, nuevaContraseña) => {
    const db = getDatabase();
    const ahora = new Date().toISOString();
    return db.runSync(
        'UPDATE usuarios SET nombre = ?, apellido = ?, contraseña = ?, debeCambiarPass = 0, fechaActualizado = ? WHERE id = ?',
        [nombre, apellido, nuevaContraseña, ahora, id]
    );
};

// Limpia todos los usuarios de SQLite (Uso de desarrollo)
export const clearAllUsers = () => {
    const db = getDatabase();
    return db.runSync('DELETE FROM usuarios');
};
