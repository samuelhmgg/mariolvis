const { Client } = require('ldapts');
const { identificarSigla, identificarDepartamento } = require('../utils/deptUtils');
const Departamento = require('../models/Departamento');

/**
 * Servicio para la comunicación y extracción de datos del Active Directory (AD).
 * Gestiona la conexión LDAP, el mapeo de equipos y la calibración de tiempo.
 */

//Crea e inicializa un cliente LDAPTS con la configuración del entorno.   @returns {Client} Instancia del cliente LDAP configurado.

const getClient = () => {
    return new Client({
        url: process.env.AD_URL,          
        timeout: 15000,                   
        connectTimeout: 15000,
    });
};

/**
 * Verifica la disponibilidad del servidor de Active Directory.
 * Realiza un bind (autenticación) básico para comprobar credenciales.
 * 
 * @returns {Promise<Object>} Resultado de la prueba con mensaje de éxito o error.
 */
const testConexion = async () => {
    const client = getClient();
    try {
        await client.bind(process.env.AD_BIND_DN, process.env.AD_BIND_PASSWORD);
        return {
            ok: true,
            mensaje: 'Conexión al Active Directory exitosa',
            servidor: process.env.AD_URL,
            dominio: process.env.AD_BASE_DN,
        };
    } catch (error) {
        return {
            ok: false,
            mensaje: 'Error al conectar con Active Directory',
            detalle: error.message,
            codigo: error.code || 'DESCONOCIDO',
        };
    } finally {
        try { await client.unbind(); } catch (_) { }
    }
};

/**
 * Convierte una cadena de fecha en formato AD (GeneralizedTime) a un objeto Date de JavaScript.
 * @param {string|string[]} value - Valor de fecha crudo proveniente del AD.
 * @returns {Date|null} Objeto Date convertido o null si el formato es inválido.
 */
const parseDateAD = (value) => {
    if (!value) return null;
    const adDateString = Array.isArray(value) ? value[0] : value;
    if (typeof adDateString !== 'string') return null;
    
    try {
        const year = adDateString.substring(0, 4);
        const month = adDateString.substring(4, 6) - 1; 
        const day = adDateString.substring(6, 8);
        const hour = adDateString.substring(8, 10);
        const minute = adDateString.substring(10, 12);
        const second = adDateString.substring(12, 14);
        return new Date(Date.UTC(year, month, day, hour, minute, second));
    } catch (error) {
        return null;
    }
};

/**
 * Extrae el nombre común (CN) de un Distinguished Name (DN) de usuario.
 * @param {string|string[]} dn - DN completo del usuario (ej: CN=Nombre,OU=Usuarios...).
 * @returns {string} Nombre extraído o "Sin asignar" si no se encuentra.
 */

const buildUsuarioName = (dn) => {
    if (!dn) return "Sin asignar";
    if (Array.isArray(dn)) dn = dn[0];
    if (typeof dn !== 'string') return "Sin asignar"; 
    const match = dn.match(/CN=([^,]+)/);
    return match ? match[1] : "Sin asignar";
};

/**
 * Realiza una búsqueda exhaustiva de equipos (computadoras) en el Active Directory.
 * Filtra servidores, mapea nomenclaturas y aplica corrección de desfase horario.
 * @returns {Promise<Array<Object>>} Lista de equipos procesados con su metadata.
 */
const getEquiposAD = async () => {
    const client = getClient();
    try {
        // Obtenemos los departamentos de la DB para la identificación dinámica
        const glosarioDB = await Departamento.find();
        
        await client.bind(process.env.AD_BIND_DN, process.env.AD_BIND_PASSWORD);

        // --- CALIBRACIÓN DE TIEMPO (RootDSE) ---
        // Consultamos la hora actual del servidor AD para detectar desfases (drift)
        let driftMs = 0;
        try {
            const rootDSE = await client.search('', {
                scope: 'base',
                attributes: ['currentTime']
            });
            const adTimeStr = rootDSE.searchEntries[0]?.currentTime;
            if (adTimeStr) {
                const adNow = parseDateAD(adTimeStr);
                const localNow = new Date();
                driftMs = adNow.getTime() - localNow.getTime();
                console.log(`[AD] Desfase detectado: ${Math.round(driftMs/1000/60)} min (${driftMs} ms). Se aplicará corrección.`);
            }
        } catch (e) {
            console.warn('[AD] No se pudo obtener la hora del RootDSE para calibración:', e.message);
        }

        const searchOptions = {
            scope: 'sub',
            filter: '(&(objectClass=computer)(!(operatingSystem=*Server*)))',
            attributes: ['cn', 'name', 'managedBy', 'whenCreated', 'whenChanged', 'operatingSystem']
        };

        const searchResult = await client.search(process.env.AD_BASE_DN, searchOptions);
        const entries = searchResult.searchEntries || searchResult.entries || [];
        console.log(`[AD] Entradas encontradas en AD: ${entries.length}`);

        const equiposMapeados = entries.filter(e => e.cn || e.name).map((equipo) => {
            const nomenclatura = (equipo.cn || equipo.name).toUpperCase().trim();
            const esLegacy = !/^CENCAR[A-Z]{3}\d{4}$/.test(nomenclatura);
            const departamento = identificarSigla(nomenclatura, glosarioDB);

            /**
             * Aplica la corrección de desfase temporal a un objeto Date.
             * @param {Date} date - Fecha original.
             * @returns {Date|null} Fecha corregida.
             */
            const aplicarCorreccion = (date) => {
                if (!date) return null;
                return new Date(date.getTime() - driftMs);
            };

            return {
                nomenclatura,
                esLegacy,
                usuario: buildUsuarioName(equipo.managedBy),
                sistema_operativo: Array.isArray(equipo.operatingSystem) ? equipo.operatingSystem[0] : (equipo.operatingSystem || "Desconocido"),
                fecha_creacion_ad: aplicarCorreccion(parseDateAD(equipo.whenCreated)),
                fecha_modificacion_ad: aplicarCorreccion(parseDateAD(equipo.whenChanged)),
                ad_raw_changed: equipo.whenChanged, // Valor original para comparaciones estables
                dominio: 'ELEVAL', 
                departamento
            };
        });

        return equiposMapeados;
    } catch (error) {
        console.error("Error al obtener equipos del AD:", error);
        throw error;
    } finally {
        try { await client.unbind(); } catch (_) { }
    }
};

module.exports = { testConexion, getEquiposAD };