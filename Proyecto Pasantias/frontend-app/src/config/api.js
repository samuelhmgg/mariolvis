/**
 * Configuración global de la API y utilidades de red.
 * Define la dirección IP central del servidor, las rutas de subida, y gestiona
 * la tolerancia a fallos de red (Timeouts) para asegurar que la app detecte 
 * debidamente si se encuentra "offline" y proceda a usar el modo local.
 */

export const API_BASE_URL = 'http://192.168.102.113:8080/api';
export const API_UPLOADS_URL = 'http://192.168.102.113:8080/uploads/profiles';

// Configuración de Timeouts
export const TIMEOUT_SHORT = 3000;
export const TIMEOUT_DEFAULT = 10000; // Aumentado a 10s base
export const TIMEOUT_LONG = 30000;    // Reducido a 30s para que el error no tarde tanto


// Estado de red compartido para toda la app
export const networkStatus = {
    isOnline: null, // null = verificando, true = online, false = offline
    lastError: null
};

/** Fetch con timeout reforzado usando Promise.race para garantizar el retorno.*/
export const fetchWithTimeout = async (url, options = {}, timeout = TIMEOUT_DEFAULT) => {
    const controller = new AbortController();
    
    const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => {
            controller.abort();
            reject(new Error('TIMEOUT_EXCEEDED'));
        }, timeout)
    );

    const fetchPromise = fetch(url, { ...options, signal: controller.signal });

    return Promise.race([fetchPromise, timeoutPromise]);
};

// Fetch con timeout corto (3s) — para llamadas con fallback offline inmediato 
export const fetchWithShortTimeout = (url, options = {}) => fetchWithTimeout(url, options, TIMEOUT_SHORT);

// Verifica la conectividad con el servidor backend pingueando el endpoint de salud.
export const checkServerConnectivity = async () => {
    const baseUrl = API_BASE_URL.endsWith('/') ? API_BASE_URL.slice(0, -1) : API_BASE_URL;
    const healthUrl = `${baseUrl}/health`;
    
    try {
        const response = await fetchWithTimeout(healthUrl, {
            method: 'GET',
            headers: { 'Cache-Control': 'no-cache' }
        }, 1000); 

        if (!response.ok) {
            networkStatus.lastError = `Status: ${response.status}`;
            networkStatus.isOnline = false;
            return false;
        }

        const data = await response.json();
        const status = !!data?.ok;
        
        if (status && networkStatus.isOnline !== true) {
            console.log('[NET] Servidor conectado✓');
        }
        
        networkStatus.isOnline = status;
        networkStatus.lastError = null;
        return status;
    } catch (error) {
        // Log de error solo si antes estaba conectado para no saturar
        if (networkStatus.isOnline !== false) {
            console.log(`[NET] Desconectado (${error.message === 'TIMEOUT_EXCEEDED' ? 'Tiempo agotado' : error.message})`);
        }
        networkStatus.isOnline = false;
        networkStatus.lastError = error.message;
        return false;
    }
};
