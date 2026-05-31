/**
 * userApiService.js
 * Toda la comunicación con los endpoints de usuarios del servidor.
 * Gestiona el JWT automáticamente desde/hacia AsyncStorage.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system/legacy';
// FileSystemUploadType.MULTIPART === 1 (evitamos doble import del mismo módulo)

import { API_BASE_URL, API_UPLOADS_URL, fetchWithTimeout, fetchWithShortTimeout } from '../config/api';

import { upsertUserLocal, getAllUsersLocal, getAllUsersForMigration } from './userService';

// GET /api/auth/status
// Verifica si el servidor ya tiene usuarios registrados.
export const getSystemStatus = async () => {
    try {
        const res = await fetchWithShortTimeout(`${API_BASE_URL}/auth/status`);
        const data = await res.json();
        return { ok: true, hasUsers: data.hasUsers };
    } catch (error) {
        console.log('[API] getSystemStatus error:', error.message);
        return { ok: false, hasUsers: true }; // Por seguridad, si falla asumimos que tiene usuarios
    }
};

const TOKEN_KEY = 'ACRUX_JWT_TOKEN';

// ──────────────────────────────────────────────────────────────────────────────
// Helpers de token
// ──────────────────────────────────────────────────────────────────────────────

/** Guarda el JWT en SecureStore (Cifrado) */
export const saveToken = async (token) => {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
};

/** Obtiene el JWT guardado desde SecureStore */
export const getToken = async () => {
    return await SecureStore.getItemAsync(TOKEN_KEY);
};

/** Elimina el JWT (logout) de SecureStore */
export const removeToken = async () => {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
};

/** Headers autorizados con Bearer token */
const authHeaders = async () => {
    const token = await getToken();
    return {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
};

// Exportar authHeaders para reutilizar en otros servicios
export { authHeaders };

/** Sincroniza todas las fotos de una lista de usuarios localmente (tarea en segundo plano) */
export const syncAllPhotosLocal = async (usuarios) => {
    if (!usuarios || usuarios.length === 0) return;
    const downloadTasks = usuarios
        .filter(u => u.foto)
        .map(u => downloadProfilePhoto(u.foto).catch(() => null));
    await Promise.all(downloadTasks);
};



// ──────────────────────────────────────────────────────────────────────────────
// POST /api/auth/login
// Autentica contra el servidor. Si es exitoso guarda el JWT y el perfil en SQLite.
// Retorna: { ok, usuario, token, error? }
// ──────────────────────────────────────────────────────────────────────────────
export const loginOnline = async (usuario, contraseña) => {
    try {
        const res = await fetchWithTimeout(`${API_BASE_URL}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ usuario: usuario.toUpperCase(), contraseña }),
        });

        const data = await res.json();

        if (!res.ok || !data.ok) {
            return { ok: false, error: data.mensaje || 'Credenciales incorrectas.' };
        }

        // Guardar el JWT para futuras peticiones protegidas
        await saveToken(data.token);

        // Guardar/actualizar el perfil en el SQLite local (sin contraseña)
        upsertUserLocal(data.usuario);

        return { ok: true, usuario: data.usuario, token: data.token };

    } catch (error) {
        console.log('[API] loginOnline error:', error.message);
        return { ok: false, error: 'No se pudo conectar al servidor.' };
    }
};

// ──────────────────────────────────────────────────────────────────────────────
// POST /api/auth/bootstrap
// Crea al primer administrador cuando el servidor está vacío.
// ──────────────────────────────────────────────────────────────────────────────
export const bootstrapAdmin = async (userData) => {
    try {
        const res = await fetchWithTimeout(`${API_BASE_URL}/auth/bootstrap`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(userData),
        });

        const data = await res.json();

        if (!res.ok || !data.ok) {
            return { ok: false, error: data.mensaje || 'Error en bootstrap.' };
        }

        // Guardar el JWT
        await saveToken(data.token);

        // Guardar en SQLite local
        if (data.usuario) {
            upsertUserLocal(data.usuario);
        }

        return { ok: true, usuario: data.usuario };

    } catch (error) {
        console.error('[API] bootstrapAdmin error:', error.message);
        return { ok: false, error: 'Error de conexión durante bootstrap.' };
    }
};


// ──────────────────────────────────────────────────────────────────────────────
// GET /api/auth/sync-usuarios  [JWT requerido]
// Descarga todos los usuarios del servidor y los guarda en SQLite local (caché).
// Retorna: { ok, total, sincronizados }
// ──────────────────────────────────────────────────────────────────────────────
export const syncUsuariosFromServer = async () => {
    try {
        const headers = await authHeaders();
        const res = await fetchWithTimeout(`${API_BASE_URL}/auth/sync-usuarios`, { headers });

        if (!res.ok) {
            if (res.status === 401) throw new Error('Sesión expirada. Inicia sesión nuevamente.');
            throw new Error(`Error del servidor: ${res.status}`);
        }

        const data = await res.json();

        if (!data.ok || !data.usuarios) {
            throw new Error(data.mensaje || 'Error al obtener usuarios del servidor.');
        }

        // Guardar cada usuario en el SQLite local usando una TRANSACCIÓN
        // Esto reduce drásticamente el tiempo de escritura a disco.
        const { getDatabase } = require('../database/database');
        const db = getDatabase();
        let sincronizados = 0;
        
        db.withTransactionSync(() => {
            for (const u of data.usuarios) {
                upsertUserLocal(u);
                sincronizados++;
            }
        });

        // Iniciar descarga de fotos en segundo plano para soporte offline total
        if (data.usuarios.length > 0) {
            syncAllPhotosLocal(data.usuarios).catch(e => console.log("[SYNC-PHOTOS] Error background sync:", e.message));
        }

        return { ok: true, total: data.total, sincronizados };
    } catch (error) {
        console.error('[API] syncUsuariosFromServer error:', error.message);
        throw error;
    }
};

// ──────────────────────────────────────────────────────────────────────────────
// POST /api/auth/migrate  [JWT + admin requerido]
// Lee todos los usuarios del SQLite local y los sube al servidor.
// Se ejecuta solo UNA vez por dispositivo para la migración inicial.
// Retorna: { ok, migrados, omitidos, errores }
// ──────────────────────────────────────────────────────────────────────────────
export const migrateLocalUsersToServer = async () => {
    try {
        const headers = await authHeaders();

        // Leer todos los usuarios del SQLite local incluyendo contraseñas (para migración)
        const usuariosLocales = getAllUsersForMigration();

        if (!usuariosLocales || usuariosLocales.length === 0) {
            return { ok: true, mensaje: 'No hay usuarios locales para migrar.', migrados: 0, omitidos: 0 };
        }

        const res = await fetchWithTimeout(`${API_BASE_URL}/auth/migrate`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ usuarios: usuariosLocales }),
        });

        const data = await res.json();

        if (!res.ok || !data.ok) {
            throw new Error(data.mensaje || 'Error en la migración.');
        }

        return data;

    } catch (error) {
        console.error('[API] migrateLocalUsersToServer error:', error.message);
        throw error;
    }
};

// POST /api/users  [JWT + admin requerido]
// Crea un nuevo usuario en el servidor y lo guarda también en el SQLite local.
export const createUserOnServer = async (userData) => {
    try {
        const headers = await authHeaders();
        const res = await fetchWithTimeout(`${API_BASE_URL}/users`, {
            method: 'POST',
            headers,
            body: JSON.stringify(userData),
        });

        const data = await res.json();

        if (!res.ok || !data.ok) {
            return { ok: false, error: data.mensaje || 'Error al crear usuario en el servidor.' };
        }

        // También guardar en SQLite local
        if (data.usuario) {
            upsertUserLocal(data.usuario);
        }

        return { ok: true, usuario: data.usuario };

    } catch (error) {
        console.error('[API] createUserOnServer error:', error.message);
        return { ok: false, error: 'No se pudo conectar al servidor. Verifica tu conexión.' };
    }
};

// ──────────────────────────────────────────────────────────────────────────────
// PUT /api/users/:cedula  [JWT requerido]
// Actualiza el perfil de un usuario en el servidor.
// ──────────────────────────────────────────────────────────────────────────────
export const updateUserOnServer = async (cedula, profileData) => {
    try {
        const headers = await authHeaders();
        const res = await fetchWithTimeout(`${API_BASE_URL}/users/${encodeURIComponent(cedula)}`, {
            method: 'PUT',
            headers,
            body: JSON.stringify(profileData),
        });

        const data = await res.json();
        if (!res.ok || !data.ok) {
            return { ok: false, error: data.mensaje || 'Error al actualizar el perfil en el servidor.' };
        }

        // Actualizar datos locales con la respuesta final del servidor
        if (data.usuario) {
            upsertUserLocal(data.usuario);
        }

        return { ok: true, usuario: data.usuario };

    } catch (error) {
        console.error('[API] updateUserOnServer error:', error.message);
        return { ok: false, error: 'Sin conexión al servidor.' };
    }
};

// ──────────────────────────────────────────────────────────────────────────────
// PUT /api/users/:cedula/toggle  [JWT + admin requerido]

// Habilita o deshabilita un usuario en el servidor (baja inmediata global).
// ──────────────────────────────────────────────────────────────────────────────
export const toggleUserOnServer = async (cedula, activo) => {
    try {
        const headers = await authHeaders();
        const res = await fetchWithTimeout(`${API_BASE_URL}/users/${cedula}/toggle`, {
            method: 'PUT',
            headers,
            body: JSON.stringify({ activo }),
        });

        const data = await res.json();
        if (!res.ok || !data.ok) {
            return { ok: false, error: data.mensaje || 'Error al cambiar estado del usuario.' };
        }
        return { ok: true };

    } catch (error) {
        console.error('[API] toggleUserOnServer error:', error.message);
        return { ok: false, error: 'Sin conexión al servidor.' };
    }
};

// ──────────────────────────────────────────────────────────────────────────────
// PUT /api/users/:cedula/role  [JWT + admin requerido]
// Cambia el rol de un usuario en el servidor.
// ──────────────────────────────────────────────────────────────────────────────
export const changeRoleOnServer = async (cedula, rol) => {
    try {
        const headers = await authHeaders();
        const res = await fetchWithTimeout(`${API_BASE_URL}/users/${cedula}/role`, {
            method: 'PUT',
            headers,
            body: JSON.stringify({ rol }),
        });

        const data = await res.json();
        if (!res.ok || !data.ok) {
            return { ok: false, error: data.mensaje || 'Error al cambiar el rol.' };
        }
        return { ok: true };

    } catch (error) {
        console.error('[API] changeRoleOnServer error:', error.message);
        return { ok: false, error: 'Sin conexión al servidor.' };
    }
};

// ──────────────────────────────────────────────────────────────────────────────
// PUT /api/users/:cedula/password  [JWT requerido]
// Actualiza la contraseña en el servidor (primer login / cambio voluntario).
// ──────────────────────────────────────────────────────────────────────────────
export const changePasswordOnServer = async (cedula, nuevaContraseña) => {
    try {
        const headers = await authHeaders();
        const res = await fetchWithTimeout(`${API_BASE_URL}/users/${encodeURIComponent(cedula)}/password`, {
            method: 'PUT',
            headers,
            body: JSON.stringify({ nuevaContraseña }),
        });

        const data = await res.json();
        if (!res.ok || !data.ok) {
            return { ok: false, error: data.mensaje || 'Error al cambiar la contraseña.' };
        }
        return { ok: true };

    } catch (error) {
        console.error('[API] changePasswordOnServer error:', error.message);
        return { ok: false, error: 'Sin conexión al servidor.' };
    }
};

// ──────────────────────────────────────────────────────────────────────────────
// POST /api/users/:cedula/photo  [JWT requerido]
// Sube un archivo de imagen al servidor.
// ──────────────────────────────────────────────────────────────────────────────
/**
 * POST /api/users/:cedula/photo  [JWT requerido]
 * Sube un archivo de imagen al servidor usando FileSystem (más robusto para archivos).
 */
export const uploadPhotoToServer = async (cedula, uri) => {
    try {
        const token = await getToken();
        
        // FileSystem.uploadAsync es mucho más estable que fetch para subir imágenes en React Native
        const response = await FileSystem.uploadAsync(
            `${API_BASE_URL}/users/${encodeURIComponent(cedula)}/photo`,
            uri,
            {
                httpMethod: 'POST',
                uploadType: FileSystem.FileSystemUploadType?.MULTIPART ?? 1, // MULTIPART = 1
                fieldName: 'foto',
                headers: {
                    'Authorization': `Bearer ${token}`,
                },
            }
        );


        const data = JSON.parse(response.body);
        
        if (response.status !== 200 || !data.ok) {
            return { ok: false, error: data.mensaje || 'Error en respuesta de servidor.' };
        }

        // Actualizar datos locales
        if (data.usuario) {
            upsertUserLocal(data.usuario);
        }

        return { ok: true, filename: data.filename };

    } catch (error) {
        console.log('[API] uploadPhotoToServer error detail:', error);
        return { ok: false, error: 'Error de red al subir la imagen.' };
    }
};



// ──────────────────────────────────────────────────────────────────────────────
// SOPORTE OFFLINE: Descarga de fotos al almacenamiento local
// ──────────────────────────────────────────────────────────────────────────────

/** Asegura que el directorio de perfiles existe localmente */
export const ensureProfilesDirectory = async () => {
    const dir = `${FileSystem.documentDirectory}profiles/`;
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) {
        await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    }
    return dir;
};

/** Descarga una foto específica del servidor al dispositivo */
export const downloadProfilePhoto = async (filename) => {
    try {
        if (!filename || !filename.startsWith('profile_')) return null;
        
        const localDir = await ensureProfilesDirectory();
        const localUri = `${localDir}${filename}`;
        
        // Si ya existe localmente, no lo descargamos de nuevo
        const info = await FileSystem.getInfoAsync(localUri);
        if (info.exists) return localUri;

        const remoteUri = `${API_UPLOADS_URL}/${filename}`;
        console.log(`[SYNC-PHOTO] Descargando foto: ${filename}`);
        
        const download = await FileSystem.downloadAsync(remoteUri, localUri);
        return download.uri;
    } catch (error) {
        console.log(`[SYNC-PHOTO] Error descargando ${filename}:`, error.message);
        return null;
    }
};



// ──────────────────────────────────────────────────────────────────────────────
// GET /api/users con conteo de equipos creados  [JWT + admin]
// Retorna la lista de usuarios con el campo `equiposCreados`.
// ──────────────────────────────────────────────────────────────────────────────
export const getUsersWithStats = async () => {
    try {
        const headers = await authHeaders();
        const res = await fetchWithTimeout(`${API_BASE_URL}/users`, { headers });
        if (!res.ok) {
            const data = await res.json();
            throw new Error(data.mensaje || `Error al obtener usuarios: ${res.status}`);
        }
        const data = await res.json();
        return data; // { ok, total, usuarios: [{..., equiposCreados}] }
    } catch (error) {
        console.error('[API] getUsersWithStats error:', error.message);
        throw error;
    }
};

/**
 * GET /api/users/me  [JWT requerido]
 * Obtiene el perfil del usuario actual con sus estadísticas de equipos.
 */
export const getMeWithStats = async () => {
    try {
        const headers = await authHeaders();
        const res = await fetchWithTimeout(`${API_BASE_URL}/users/me`, { headers });
        if (!res.ok) {
            const data = await res.json();
            throw new Error(data.mensaje || `Error al obtener perfil: ${res.status}`);
        }
        const data = await res.json();
        
        // Actualizamos caché local con los datos frescos del servidor
        if (data.usuario) {
            upsertUserLocal(data.usuario);
        }
        
        return data; // { ok, usuario: {..., equiposCreados, nomenclaturas} }
    } catch (error) {
        console.error('[API] getMeWithStats error:', error.message);
        throw error;
    }
};

