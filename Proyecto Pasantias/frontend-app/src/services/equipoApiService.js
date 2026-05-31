import { API_BASE_URL, fetchWithTimeout, fetchWithShortTimeout, TIMEOUT_DEFAULT, TIMEOUT_LONG } from '../config/api';
import { authHeaders } from './userApiService';
import { registrarSyncEnHistorial } from './historialService';
import { getAllEquiposLocal, saveEquiposLocal } from './equipoLocalService';

/**
 * Servicio para la comunicación entre la aplicación móvil y los endpoints de equipos en el backend.
 * Gestiona la descarga de inventario, la activación de sincronizaciones remotas y la obtención de estadísticas.
 */

/**
 * Obtiene la lista de equipos del backend aplicando filtros de dominio o departamento.
 * 
 * @param {Object} filtros - Criterios de búsqueda (dominio, departamento).
 * @returns {Promise<Object>} Objeto con la lista de equipos y el total.
 * @throws {Error} Si la respuesta del servidor no es exitosa.
 */
export const getEquipos = async (filtros = {}) => {
    const params = new URLSearchParams();
    if (filtros.dominio && filtros.dominio !== 'Todos') {
        params.append('dominio', filtros.dominio);
    }
    if (filtros.departamento && filtros.departamento !== 'Todos') {
        params.append('departamento', filtros.departamento);
    }
    if (filtros.nomenclatura) {
        params.append('nomenclatura', filtros.nomenclatura);
    }
    const url = `${API_BASE_URL}/equipos?${params.toString()}`;
    const res = await fetchWithTimeout(url, {}, 20000); // 20s para descargar lista completa
    if (!res.ok) throw new Error(`Error del servidor: ${res.status}`);
    return res.json(); // { ok, total, equipos }
};

/**
 * Ejecuta el flujo completo de sincronización profunda:
 * 1. Dispara el proceso en el backend (AD -> MongoDB).
 * 2. Descarga la nueva lista unificada.
 * 3. Actualiza el SQLite local y registra los cambios en el historial.
 * 
 * @returns {Promise<Object>} Resultado detallado de la sincronización.
 * @throws {Error} Si falla la comunicación con el servidor AD.
 */
export const syncEquiposWithAD = async () => {
    // 0. Snapshot de los equipos que ya tenemos en SQLite (para comparar después)
    const equiposAnteriores = getAllEquiposLocal();

    // 1. Iniciar sincronización remota ELEVAL (AD -> Mongo)
    console.log('[SYNC] Iniciando sincronización remota ELEVAL...');
    let syncElevalOk = false;
    try {
        const resEleval = await fetchWithTimeout(`${API_BASE_URL}/ad/sincronizar`, { method: 'POST' }, TIMEOUT_LONG);
        syncElevalOk = resEleval.ok;
    } catch (e) {
        console.warn('Fallo sync AD ELEVAL:', e.message);
    }
    
    // 2. Sincronización CADAFE bloqueada/comentada (Solo importación manual)
    const syncCadafeOk = true;

    if (!syncElevalOk) {
        throw new Error('No se pudo sincronizar con el Directorio Activo de ELEVAL.');
    }

    // 3. Traer la lista unificada actualizada desde MongoDB
    const data = await getEquipos();
    
    // 4. Guardar en SQLite local para uso offline
    let syncResult = { creadosDetalle: [], creadosCount: 0 };
    if (data.equipos) {
        saveEquiposLocal(data.equipos);

        // 5. Registrar cambios en el historial (compara antes vs después)
        syncResult = registrarSyncEnHistorial(data.equipos, equiposAnteriores);
    }

    return {
        ...data,
        ...syncResult,
        syncEleval: syncElevalOk,
        syncCadafe: syncCadafeOk
    };
};

/**
 * Consulta en el backend el siguiente correlativo basado en las siglas del departamento.
 * 
 * @param {string} sigla - Siglas del departamento seleccionado.
 * @returns {Promise<Object>} Respuesta con la nomenclatura generada.
 */
export const getSiguienteNomenclatura = async (sigla) => {
    const url = `${API_BASE_URL}/equipos/siguiente?departamento=${encodeURIComponent(sigla)}`;
    const res = await fetchWithShortTimeout(url);
    if (!res.ok) throw new Error(`Error del servidor: ${res.status}`);
    return res.json();
};

/**
 * Calcula estadísticas globales (totales, por dominio, por depto) desde el servidor.
 * Sincroniza automáticamente la caché local durante el proceso.
 * 
 * @returns {Promise<Object>} Objeto con métricas e indicadores de inventario.
 */
export const getEstadisticas = async () => {
    // En el futuro esto podría llamar a un endpoint específico /estadisticas para mayor rapidez
    const res = await fetchWithTimeout(`${API_BASE_URL}/equipos`);
    if (!res.ok) throw new Error(`Error del servidor: ${res.status}`);
    const { equipos } = await res.json();

    // Actualizar cache local mientras pedimos las de la API
    saveEquiposLocal(equipos);

    const total = equipos.length;
    const legacy = equipos.filter(e => e.esLegacy).length;

    // ── Por dominio ──────────────────────────────────────────────────
    const totalEleval = equipos.filter(e => (e.dominio || '').toUpperCase() === 'ELEVAL').length;
    const totalCadafe = equipos.filter(e => (e.dominio || '').toUpperCase() === 'CADAFE').length;

    // ── Activos según OCS ────────────────────────────────────────────
    const activosOCS = equipos.filter(e => e.fecha_ultimo_contacto_ocs != null).length;

    // ── Añadidos hoy ─────────────────────────────────────────────────
    const todayStr = new Date().toISOString().split('T')[0];
    const añadidosHoy = equipos.filter(e =>
        e.fecha_registro && e.fecha_registro.startsWith(todayStr)
    ).length;

    // Conteo por dominio (mapa completo)
    const dominioMap = {};
    equipos.forEach(e => {
        dominioMap[e.dominio] = (dominioMap[e.dominio] || 0) + 1;
    });

    // Conteo por departamento (top 15)
    const deptoMap = {};
    equipos.forEach(e => {
        if (e.departamento && e.departamento !== 'Pendiente por verificar') {
            deptoMap[e.departamento] = (deptoMap[e.departamento] || 0) + 1;
        }
    });
    const departamentos = Object.entries(deptoMap)
        .map(([nombre, value]) => ({ nombre, value }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 15);

    return { total, totalEleval, totalCadafe, activosOCS, añadidosHoy, legacy, dominioMap, departamentos, duplicadosInterdominio: 0 };
};

/**
 * Obtiene la última fecha de sincronización AD registrada en el servidor central.
 * 
 * @returns {Promise<string|null>} Fecha en formato ISO o null si falla.
 */
export const getSyncStatus = async () => {
    try {
        const res = await fetchWithTimeout(`${API_BASE_URL}/ad/status`);
        if (!res.ok) return null;
        const data = await res.json();
        return data.ok ? data.lastSync : null;
    } catch (e) {
        return null;
    }
};

/**
 * Sincronización rápida (Toque Corto): Actualiza la base de datos SQLite local
 * descargando los datos de MongoDB, sin activar el escaneo de Active Directory.
 * 
 * @returns {Promise<Object>} Resultado de la sincronización local.
 */
/**
 * Registra la verificación de una nomenclatura por el usuario actual.
 * POST /api/equipos/verificar  (requiere JWT)
 *
 * @param {string} nomenclatura - La nomenclatura que se verificó en AD.
 * @param {string} dominio - Dominio del equipo (por defecto 'ELEVAL').
 * @returns {Promise<Object>} Resultado del endpoint.
 */
export const registrarVerificacion = async (nomenclatura, dominio = 'ELEVAL') => {
    try {
        const headers = await authHeaders();
        const res = await fetchWithTimeout(`${API_BASE_URL}/equipos/verificar`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ nomenclatura, dominio })
        });
        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.mensaje || `Error al registrar verificación: ${res.status}`);
        }
        return data;
    } catch (error) {
        console.error('[API] registrarVerificacion error:', error.message);
        throw error;
    }
};


export const syncEquiposLocal = async () => {
    const equiposAnteriores = getAllEquiposLocal();
    const res = await fetchWithTimeout(`${API_BASE_URL}/equipos`, {}, 20000); // 20s para refresco local
    if (!res.ok) throw new Error('Error al conectar con el servidor central.');
    const data = await res.json();

    if (data.equipos) {
        saveEquiposLocal(data.equipos);
        // Registrar cambios en el historial y capturar resultado para notificaciones
        const syncResult = registrarSyncEnHistorial(data.equipos, equiposAnteriores);
        // Guardamos la marca de tiempo para el Home
        const { default: AsyncStorage } = require('@react-native-async-storage/async-storage');
        await AsyncStorage.setItem('LAST_LOCAL_SYNC', new Date().toISOString());
        return { ok: true, ...syncResult };
    }
    return { ok: false, creadosCount: 0 };
};
