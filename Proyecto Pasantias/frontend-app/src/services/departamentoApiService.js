import { API_BASE_URL, fetchWithShortTimeout, fetchWithTimeout } from '../config/api';
import { getDatabase } from '../database/database';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Servicio de API para Departamentos.
 * Maneja la sincronización del catálogo de departamentos entre el servidor remoto (MongoDB)
 * y la caché local (SQLite). Proporciona métodos CRUD para administradores y filtros para búsquedas.
 */

const TOKEN_KEY = 'ACRUX_JWT_TOKEN';

/** Obtiene el JWT guardado */
const getToken = async () => AsyncStorage.getItem(TOKEN_KEY);

/** Headers con Authorization */
const authHeaders = async () => {
    const token = await getToken();
    return {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
};

/**
 * Guarda el catálogo de departamentos en SQLite para acceso offline.
 */
export const saveDepartamentosLocal = (departamentos) => {
    try {
        const db = getDatabase();
        db.withTransactionSync(() => {
            db.runSync('DELETE FROM catalogo_departamentos');
            departamentos.forEach(d => {
                db.runSync(
                    'INSERT INTO catalogo_departamentos (id, nombre, siglas) VALUES (?, ?, ?)',
                    [d._id || null, d.nombre || 'Sin nombre', JSON.stringify(d.siglas || [])]
                );
            });
        });
    } catch (error) {
        console.error('[DB] Error saving departamentos local:', error.message);
    }
};

/**
 * Obtiene los departamentos desde la caché local SQLite.
 */
export const getDepartamentosLocal = () => {
    try {
        const db = getDatabase();
        const rows = db.getAllSync('SELECT * FROM catalogo_departamentos ORDER BY nombre ASC');
        return rows.map(r => ({
            _id: r.id,
            nombre: r.nombre,
            siglas: JSON.parse(r.siglas)
        }));
    } catch (error) {
        console.error('[DB] Error getting departamentos local:', error.message);
        return [];
    }
};

/**
 * Obtiene la lista completa de departamentos desde la base de datos.
 * Cada depto tiene: { nombre, siglas }
 */
export const getDepartamentosOnline = async () => {
    try {
        const res = await fetchWithShortTimeout(`${API_BASE_URL}/departamentos`);
        const data = await res.json();

        if (!data.ok || !data.departamentos) {
            const local = getDepartamentosLocal();
            if (local.length > 0) return { ok: true, departamentos: local, fromCache: true };
            return { ok: false, error: data.mensaje || 'Error al obtener departamentos.' };
        }

        saveDepartamentosLocal(data.departamentos);

        return { ok: true, departamentos: data.departamentos };
    } catch (error) {
        console.log('[API] getDepartamentosOnline error, usando cache local');
        const local = getDepartamentosLocal();
        if (local.length > 0) return { ok: true, departamentos: local, fromCache: true };
        return { ok: false, error: 'Error de conexión con el servidor.' };
    }
};

/**
 * Helper para obtener solo la lista de nombres (para selectores).
 */
export const getNombreDepartamentosOnline = async () => {
    const res = await getDepartamentosOnline();
    if (!res.ok) return [];
    return res.departamentos.map(d => d.nombre);
};

/**
 * Helper para obtener las etiquetas de filtros "SIGLA - Nombre".
 */
export const getFiltrosConSiglasOnline = async () => {
    const res = await getDepartamentosOnline();
    if (!res.ok) return ['Todos', 'Otros'];
    
    const lista = res.departamentos.map(d => `${d.siglas[0]} - ${d.nombre}`);
    return ['Todos', ...lista, 'Otros (No en glosario)'];
};

// ──────────────────────────────────────────────────────────────────────────────
// CRUD de Departamentos (solo Admin)
// ──────────────────────────────────────────────────────────────────────────────

/**
 * POST /api/departamentos — Crea un nuevo departamento.
 */
export const createDepartamentoOnline = async (nombre, siglas) => {
    try {
        const headers = await authHeaders();
        const res = await fetchWithTimeout(`${API_BASE_URL}/departamentos`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ nombre, siglas }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) return { ok: false, error: data.mensaje || 'Error al crear el departamento.' };
        return { ok: true, departamento: data.departamento };
    } catch (error) {
        return { ok: false, error: 'Sin conexión al servidor.' };
    }
};

/**
 * PUT /api/departamentos/:id — Actualiza un departamento.
 */
export const updateDepartamentoOnline = async (id, nombre, siglas) => {
    try {
        const headers = await authHeaders();
        const res = await fetchWithTimeout(`${API_BASE_URL}/departamentos/${id}`, {
            method: 'PUT',
            headers,
            body: JSON.stringify({ nombre, siglas }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) return { ok: false, error: data.mensaje || 'Error al actualizar el departamento.' };
        return { ok: true, departamento: data.departamento };
    } catch (error) {
        return { ok: false, error: 'Sin conexión al servidor.' };
    }
};

/**
 * DELETE /api/departamentos/:id — Elimina un departamento.
 */
export const deleteDepartamentoOnline = async (id) => {
    try {
        const headers = await authHeaders();
        const res = await fetchWithTimeout(`${API_BASE_URL}/departamentos/${id}`, {
            method: 'DELETE',
            headers,
        });
        const data = await res.json();
        if (!res.ok || !data.ok) return { ok: false, error: data.mensaje || 'Error al eliminar el departamento.' };
        return { ok: true, mensaje: data.mensaje };
    } catch (error) {
        return { ok: false, error: 'Sin conexión al servidor.' };
    }
};
