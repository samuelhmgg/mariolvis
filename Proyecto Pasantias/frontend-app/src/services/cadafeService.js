import { API_BASE_URL, fetchWithTimeout } from '../config/api';
import { getDatabase } from '../database/database';
import { saveLog } from './historialService';

// ─── Parsers locales (sin red) ─────────────────────────────────────────────

/**
 * Parsea contenido de archivo .txt tipo TSV de CADAFE.
 * Formato: "NOMENCLATURA\tEquipo\t\t"
 */
export const parseTxtCadafe = (contenido) => {
    return contenido
        .split(/\r?\n/)
        .map(linea => linea.split('\t')[0].trim().toUpperCase())
        .filter(nom => nom.length > 0);
};

/**
 * Parsea contenido de archivo .csv de CADAFE.
 * Soporta coma o punto y coma como separador.
 */
export const parseCsvCadafe = (contenido) => {
    return contenido
        .split(/\r?\n/)
        .map(linea => {
            const partes = linea.split(/[,;]/);
            return partes[0].replace(/"/g, '').trim().toUpperCase();
        })
        .filter(nom => nom.length > 0 && !/^nomenclatura$/i.test(nom));
};

/**
 * Determina si una nomenclatura CADAFE es "legacy".
 * Estándar: CENCAR + 2-5 letras + 4 dígitos exactos
 */
export const esLegacyCadafe = (nom) => {
    return !/^CENCAR[A-Z]{3}\d{4}$/.test(nom);
};

/**
 * Identifica el departamento oficial desde SQLite basado en siglas.
 */
const identificarDepartamentoLocal = (nomenclatura, glosario) => {
    if (!nomenclatura || !glosario.length) return 'PENDIENTE_CLASIFICACION';
    const nomUpper = nomenclatura.toUpperCase();

    // Ordenar siglas por longitud descendente para evitar falsos positivos
    // (ej. 'DIR' vs 'DIRGEN')
    const sortedMap = [];
    glosario.forEach(item => {
        const siglas = JSON.parse(item.siglas || '[]');
        siglas.forEach(s => sortedMap.push({ sigla: s.toUpperCase(), nombre: item.nombre }));
    });
    sortedMap.sort((a, b) => b.sigla.length - a.sigla.length);

    for (const item of sortedMap) {
        if (nomUpper.includes(item.sigla)) {
            return item.nombre;
        }
    }
    return 'PENDIENTE_CLASIFICACION';
};

/**
 * Limpia y normaliza la lista de nomenclaturas CADAFE.
 */
export const limpiarNomenclaturasCadafe = (nomenclaturas, dominio = 'CADAFE') => {
    const db = getDatabase();
    const glosarioLocal = db.getAllSync('SELECT nombre, siglas FROM catalogo_departamentos');

    const totalLineas = nomenclaturas.length; // Total de entradas en el archivo
    const seen = new Set();
    const duplicadosInternos = [];
    const equipos = [];

    nomenclaturas.forEach(nom => {
        const limpia = nom.toUpperCase().trim();
        if (!limpia) return;

        // FILTRO ESTRICTO: Solo lo que comience con CENCAR
        if (!limpia.startsWith('CENCAR')) return;

        if (seen.has(limpia)) {
            duplicadosInternos.push(limpia);
            return;
        }
        seen.add(limpia);

        const depto = identificarDepartamentoLocal(limpia, glosarioLocal);

        equipos.push({
            nomenclatura: limpia,
            dominio: dominio,
            esLegacy: esLegacyCadafe(limpia) ? 1 : 0,
            fuente_importacion: 'archivo',
            departamento: depto,
            usuario: 'Importado de archivo',
            ubicacion: `${dominio} / Por definir`,
            sistema_operativo: 'Desconocido',
            estado_operativo: 'Operativo',
            fecha_registro: new Date().toISOString(),
            fecha_importacion: new Date().toISOString(),
            ultima_sincronizacion: null,
            fecha_creacion_ad: null,
            fecha_modificacion_ad: null,
            ad_raw_changed: null,
            fecha_ultimo_contacto_ocs: null,
        });
    });

    return {
        equipos,
        stats: {
            total: totalLineas,
            validos: equipos.length,
            noValidos: totalLineas - equipos.length - duplicadosInternos.length, // Desechados por no ser CENCAR
            estandar: equipos.filter(e => e.esLegacy === 0).length,
            legacy: equipos.filter(e => e.esLegacy === 1).length,
            duplicadosInternos: duplicadosInternos.length,
        }
    };
};

// ─── Guardado Local (SQLite) ───────────────────────────────────────────────

/**
 * Guarda equipos CADAFE en SQLite local.
 * Al tener PK compuesta (nomenclatura, dominio), permite duplicados inter-dominio.
 * @returns {{ guardados: number, duplicadosInterdominio: number }}
 */
export const saveEquiposCadafeLocal = (equipos) => {
    const db = getDatabase();

    db.withTransactionSync(() => {
        equipos.forEach(eq => {
            db.runSync(
                `INSERT INTO equipos (
                    nomenclatura, dominio, departamento, usuario, ubicacion,
                    esLegacy, estado_operativo, sistema_operativo,
                    fecha_registro, fecha_creacion_ad, fecha_modificacion_ad,
                    ad_raw_changed, ultima_sincronizacion, fecha_ultimo_contacto_ocs,
                    fuente_importacion, fecha_importacion
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(nomenclatura, dominio) DO UPDATE SET
                    esLegacy = excluded.esLegacy,
                    fecha_importacion = excluded.fecha_importacion,
                    departamento = COALESCE(equipos.departamento, excluded.departamento),
                    usuario = COALESCE(equipos.usuario, excluded.usuario),
                    ubicacion = COALESCE(equipos.ubicacion, excluded.ubicacion),
                    fecha_ultimo_contacto_ocs = equipos.fecha_ultimo_contacto_ocs,
                    fuente_importacion = 'archivo'`,
                [
                    eq.nomenclatura,
                    'CADAFE',
                    eq.departamento || null,
                    eq.usuario || null,
                    eq.ubicacion || null,
                    eq.esLegacy || 0,
                    eq.estado_operativo || 'Operativo',
                    eq.sistema_operativo || null,
                    eq.fecha_registro || new Date().toISOString(),
                    null, null, null, null, null,
                    'archivo',
                    eq.fecha_importacion || new Date().toISOString(),
                ]
            );
        });
    });

    const duplicados = getDuplicadosLocalInterdominio();
    return { guardados: equipos.length, duplicadosInterdominio: duplicados.length };
};

/**
 * Obtiene equipos CADAFE del SQLite local para comparar antes de reimportar.
 */
export const getEquiposCadafeLocal = (dominio = 'CADAFE') => {
    const db = getDatabase();
    return db.getAllSync(
        `SELECT nomenclatura, dominio, esLegacy, fecha_importacion 
         FROM equipos WHERE dominio = ? ORDER BY nomenclatura ASC`,
        [dominio]
    );
};

/**
 * Detecta duplicados inter-dominio comparando nomenclaturas compartidas.
 */
export const getDuplicadosLocalInterdominio = () => {
    const db = getDatabase();
    try {
        // Buscamos nomenclaturas que existan en ambos dominios simultáneamente
        return db.getAllSync(
            `SELECT nomenclatura, 
                    MAX(CASE WHEN dominio = 'ELEVAL' THEN departamento END) as dept_eleval,
                    MAX(CASE WHEN dominio = 'ELEVAL' THEN usuario END) as user_eleval,
                    MAX(CASE WHEN dominio = 'ELEVAL' THEN fecha_ultimo_contacto_ocs END) as active_ocs
             FROM equipos 
             GROUP BY nomenclatura 
             HAVING COUNT(DISTINCT dominio) > 1
             ORDER BY nomenclatura ASC`
        ).map(row => ({
            nomenclatura: row.nomenclatura,
            en_cadafe: true,
            en_eleval: true,
            departamento: row.dept_eleval,
            usuario: row.user_eleval,
            activo_ocs: !!row.active_ocs,
        }));
    } catch (e) {
        console.error('Error al obtener duplicados interdominio:', e);
        return [];
    }
};

// ─── API al Servidor ───────────────────────────────────────────────────────

/**
 * Importa equipos CADAFE al servidor (MongoDB) enviando el contenido del archivo.
 */
export const importarCadafeAlServidor = async (contenido, tipo, nombreArchivo, dominio = 'CADAFE') => {
    try {
        const res = await fetchWithTimeout(`${API_BASE_URL}/cadafe/importar`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contenido, tipo, nombreArchivo, dominio }),
        }, 30000); // 30s para archivos grandes

        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.mensaje || `Error del servidor: ${res.status}`);
        }
        return res.json();
    } catch (error) {
        throw error;
    }
};

/**
 * Guarda un equipo CADAFE individual en el servidor.
 */
export const guardarEquipoCadafeSingle = async (equipo) => {
    try {
        const res = await fetchWithTimeout(`${API_BASE_URL}/cadafe/importar`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                equipos: [equipo],
                isSingle: true,
                dominio: equipo.dominio || 'CADAFE'
            }),
        });

        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.mensaje || 'Error al guardar equipo');
        }
        return res.json();
    } catch (error) {
        throw error;
    }
};

/**
 * Obtiene duplicados inter-dominio desde el servidor.
 */
export const getDuplicadosServidor = async () => {
    try {
        const res = await fetchWithTimeout(`${API_BASE_URL}/cadafe/duplicados`);
        if (!res.ok) throw new Error('Error al consultar duplicados');
        return res.json();
    } catch {
        // Fallback a local
        const duplicados = getDuplicadosLocalInterdominio();
        return { ok: true, total: duplicados.length, duplicados, fuente: 'local' };
    }
};

// ─── Registro de Historial ────────────────────────────────────────────────

/**
 * Registra en el historial los resultados de una importación CADAFE.
 * Compara lista anterior vs nueva para detectar cambios y eliminaciones.
 */
export const registrarImportacionCadafe = (equiposNuevos, equiposAnteriores, nombreArchivo) => {
    try {
        const ahora = new Date();

        const mapAnterior = {};
        equiposAnteriores.forEach(eq => { mapAnterior[eq.nomenclatura] = eq; });

        const mapNuevo = {};
        equiposNuevos.forEach(eq => { mapNuevo[eq.nomenclatura] = eq; });

        // Nuevos equipos
        const creados = equiposNuevos.filter(eq => !mapAnterior[eq.nomenclatura]);
        // Equipos que ya no están en el archivo nuevo (posiblemente eliminados del archivo)
        const removidos = equiposAnteriores.filter(eq => !mapNuevo[eq.nomenclatura]);

        // Log resumen de importación
        let resumen = `Archivo: ${nombreArchivo}\n`;
        resumen += `Total importados: ${equiposNuevos.length} equipos`;
        if (creados.length > 0) {
            resumen += `\n+ ${creados.length} nuevos: ${creados.slice(0, 3).map(e => e.nomenclatura).join(', ')}${creados.length > 3 ? '...' : ''}`;
        }
        if (removidos.length > 0) {
            resumen += `\n⚠️ ${removidos.length} ya no están en el archivo: ${removidos.slice(0, 3).map(e => e.nomenclatura).join(', ')}${removidos.length > 3 ? '...' : ''}`;
        }

        saveLog('SYNC', '📂 Importación CADAFE', resumen, 'cloud-upload', '#D48B31', ahora);

        // Log individual por cada equipo NUEVO
        creados.forEach(eq => {
            saveLog(
                'CREATE',
                eq.nomenclatura,
                `Nuevo equipo CADAFE importado desde archivo.\n${eq.esLegacy ? '⚠️ No estándar' : '✓ Nomenclatura estándar'}`,
                'add-circle',
                '#D48B31',
                ahora
            );
        });

        // Log por equipos que desaparecieron del archivo
        removidos.forEach(eq => {
            saveLog(
                'DELETE',
                eq.nomenclatura,
                `Equipo CADAFE ya no aparece en el último archivo importado.\nDominio: CADAFE`,
                'trash',
                '#E53E3E',
                ahora
            );
        });

        return { creados: creados.length, removidos: removidos.length };
    } catch (error) {
        console.error('Error registrando importación CADAFE en historial:', error);
        return { creados: 0, removidos: 0 };
    }
};

// ─── Sincronización Active Directory CADAFE ──────────────────────────────

/**
 * Prueba la conexión con el AD de CADAFE.
 */
export const testConexionCadafeAD = async () => {
    try {
        const res = await fetchWithTimeout(`${API_BASE_URL}/cadafe/ad/test`);
        return await res.json();
    } catch (error) {
        return { ok: false, mensaje: 'Error al contactar con el servidor (API).' };
    }
};

/**
 * Obtiene el estatus de la última sincronización AD CADAFE.
 */
export const getStatusCadafeAD = async () => {
    try {
        const res = await fetchWithTimeout(`${API_BASE_URL}/cadafe/ad/status`);
        return await res.json();
    } catch (error) {
        return { ok: false };
    }
};

/**
 * Previsualiza los equipos en el AD de CADAFE.
 */
export const previewCadafeAD = async () => {
    try {
        const res = await fetchWithTimeout(`${API_BASE_URL}/cadafe/ad/preview`);
        if (!res.ok) throw new Error('Error al obtener previsualización AD');
        return await res.json();
    } catch (error) {
        throw error;
    }
};

/**
 * Ejecuta la sincronización profunda desde el AD de CADAFE.
 */
export const sincronizarCadafeDesdeAD = async () => {
    try {
        const res = await fetchWithTimeout(`${API_BASE_URL}/cadafe/ad/sincronizar`, {
            method: 'POST',
        }, 60000); // 60s
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.mensaje || 'Error en la sincronización AD');
        }
        return await res.json();
    } catch (error) {
        throw error;
    }
};

/**
 * Guarda en SQLite los equipos devueltos por el AD.
 */
export const saveEquiposAdLocal = (equipos) => {
    const db = getDatabase();
    db.withTransactionSync(() => {
        equipos.forEach(eq => {
            db.runSync(
                `INSERT INTO equipos (
                    nomenclatura, dominio, departamento, usuario, ubicacion,
                    esLegacy, estado_operativo, sistema_operativo,
                    fecha_registro, fecha_creacion_ad, fecha_modificacion_ad,
                    ad_raw_changed, ultima_sincronizacion, fuente_importacion, fecha_importacion
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(nomenclatura, dominio) DO UPDATE SET
                    esLegacy = excluded.esLegacy,
                    usuario = excluded.usuario,
                    departamento = excluded.departamento,
                    sistema_operativo = excluded.sistema_operativo,
                    fecha_creacion_ad = excluded.fecha_creacion_ad,
                    fecha_modificacion_ad = excluded.fecha_modificacion_ad,
                    ad_raw_changed = excluded.ad_raw_changed,
                    ultima_sincronizacion = excluded.ultima_sincronizacion,
                    fuente_importacion = 'ad'`,
                [
                    eq.nomenclatura,
                    'CADAFE',
                    eq.departamento || 'PENDIENTE_CLASIFICACION',
                    eq.usuario || 'Sin asignar',
                    eq.ubicacion || 'CADAFE / Por definir',
                    eq.esLegacy ? 1 : 0,
                    'Operativo',
                    eq.sistema_operativo || 'Desconocido',
                    new Date().toISOString(),
                    eq.fecha_creacion_ad,
                    eq.fecha_modificacion_ad,
                    eq.ad_raw_changed,
                    new Date().toISOString(),
                    'ad',
                    new Date().toISOString()
                ]
            );
        });
    });
    return { guardados: equipos.length };
};

/**
 * Borra todos los equipos del dominio CADAFE del servidor.
 */
export const clearCadafeServidor = async () => {
    try {
        const res = await fetchWithTimeout(`${API_BASE_URL}/cadafe/clear`, {
            method: 'DELETE',
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.mensaje || 'Error al limpiar base de datos');
        }
        return await res.json();
    } catch (error) {
        throw error;
    }
};
