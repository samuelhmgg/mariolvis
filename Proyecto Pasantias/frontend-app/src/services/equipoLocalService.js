import { getDatabase } from '../database/database';

/**
 * Servicio para la gestión de persistencia local de equipos tecnológicos.
 * Utiliza SQLite (expo-sqlite) para almacenamiento offline y cálculos de estadísticas de alto rendimiento.
 */

/**
 * Persiste una lista de equipos en la base de datos SQLite local.
 * Utiliza transacciones síncronas y operaciones 'UPSERT' para optimizar la escritura.
 * Realiza una limpieza automática de registros huérfanos que no estén en el lote actual.
 * 
 * @param {Array<Object>} equipos - Lista de equipos provenientes del servidor.
 */
export const saveEquiposLocal = (equipos) => {    const db = getDatabase();
    const batchId = new Date().toISOString(); // Identificador único para este lote
    
    db.withTransactionSync(() => {
        // 1. ACTUALIZACIÓN / INSERCIÓN DE TODOS LOS EQUIPOS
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
                    departamento = excluded.departamento,
                    usuario = excluded.usuario,
                    ubicacion = excluded.ubicacion,
                    esLegacy = excluded.esLegacy,
                    estado_operativo = excluded.estado_operativo,
                    sistema_operativo = excluded.sistema_operativo,
                    fecha_creacion_ad = COALESCE(excluded.fecha_creacion_ad, equipos.fecha_creacion_ad),
                    fecha_modificacion_ad = COALESCE(excluded.fecha_modificacion_ad, equipos.fecha_modificacion_ad),
                    ad_raw_changed = COALESCE(excluded.ad_raw_changed, equipos.ad_raw_changed),
                    ultima_sincronizacion = ?, 
                    fecha_ultimo_contacto_ocs = COALESCE(excluded.fecha_ultimo_contacto_ocs, equipos.fecha_ultimo_contacto_ocs),
                    fuente_importacion = COALESCE(excluded.fuente_importacion, equipos.fuente_importacion),
                    fecha_importacion = COALESCE(excluded.fecha_importacion, equipos.fecha_importacion)`,
                [
                    eq.nomenclatura, eq.dominio, eq.departamento || null, eq.usuario || null, eq.ubicacion || null,
                    eq.esLegacy ? 1 : 0, eq.estado_operativo || null, eq.sistema_operativo || null,
                    eq.fecha_registro || null, eq.fecha_creacion_ad || null, eq.fecha_modificacion_ad || null,
                    eq.ad_raw_changed || null,
                    batchId, // Marcamos este registro como "visto" en esta sync
                    eq.fecha_ultimo_contacto_ocs || null,
                    eq.fuente_importacion || 'AD',
                    eq.fecha_importacion || null,
                    batchId // Valor para el UPDATE de la ultima_sincronizacion
                ]
            );
        });

        // 2. LIMPIEZA DE EQUIPOS HUÉRFANOS (que no vinieron en este paquete)
        if (equipos.length > 0) {
            const dominiosRecibidos = [...new Set(equipos.map(e => (e.dominio || 'ELEVAL')))];
            const dominiosClause = dominiosRecibidos.map(d => `'${d}'`).join(',');

            // Borramos los equipos de los dominios procesados que NO fueron actualizados en este batch
            const resDelete = db.runSync(`
                DELETE FROM equipos 
                WHERE (dominio IN (${dominiosClause}) OR dominio IS NULL)
                  AND (ultima_sincronizacion != ? OR ultima_sincronizacion IS NULL)
            `, [batchId]);

            console.log(`[SYNC-OPTIMIZED] Limpieza terminada: ${resDelete.changes} registros obsoletos eliminados.`);
        }
    });
};

/**
 * Recupera la totalidad de equipos almacenados en la base de datos local.
 * 
 * @returns {Array<Object>} Lista de todos los equipos ordenados por fecha de sincronización.
 */
export const getAllEquiposLocal = () => {
    const db = getDatabase();
    return db.getAllSync('SELECT * FROM equipos ORDER BY ultima_sincronizacion DESC');
};

/**
 * Calcula el siguiente correlativo numérico de nomenclatura almacenado localmente.
 * Utilizado principalmente como fallback cuando la aplicación no tiene conexión al servidor.
 * 
 * @param {string} sigla - Siglas del departamento (ej: 'ATI').
 * @returns {string} Nomenclatura sugerida (ej: 'CENCARATI0220').
 */
export const getNextNomenclaturaLocal = (sigla) => {
    const db = getDatabase();
    const prefijo = `CENCAR${sigla.toUpperCase().trim()}`;

    // Optimizamos usando SQL puro para obtener el máximo correlativo (4 últimos dígitos)
    const result = db.getFirstSync(
        `SELECT MAX(CAST(SUBSTR(nomenclatura, -4) AS INTEGER)) as maxCorrelativo 
         FROM equipos 
         WHERE nomenclatura LIKE ?`,
        [`${prefijo}%`]
    );

    const siguiente = (result?.maxCorrelativo || 0) + 1;
    return `${prefijo}${siguiente.toString().padStart(4, '0')}`;
};

/**
 * Realiza cálculos estadísticos masivos directamente en el motor SQLite.
 * Procesa totales, conteos por dominio, detección de duplicados inter-dominio 
 * y distribución por departamento.
 * 
 * @returns {Object} Reporte estadístico completo para el Dashboard.
 */
export const getEstadisticasLocal = () => {
    const db = getDatabase();
    
    // 1. Totales base y dominios (Todo en una sola pasada de SQL)
    const statsRes = db.getAllSync(`
        SELECT 
            COUNT(*) as total,
            SUM(CASE WHEN UPPER(dominio) = 'ELEVAL' THEN 1 ELSE 0 END) as totalEleval,
            SUM(CASE WHEN UPPER(dominio) = 'CADAFE' THEN 1 ELSE 0 END) as totalCadafe,
            SUM(CASE WHEN esLegacy = 1 THEN 1 ELSE 0 END) as legacy,
            SUM(CASE WHEN ultima_sincronizacion IS NOT NULL THEN 1 ELSE 0 END) as sincronizados,
            SUM(CASE WHEN fecha_ultimo_contacto_ocs IS NOT NULL AND UPPER(dominio) = 'ELEVAL' THEN 1 ELSE 0 END) as activosOCS
        FROM equipos
    `);

    const s = statsRes[0] || {};
    if (s.total === 0) {
        return {
            total: 0, totalEleval: 0, totalCadafe: 0, activosOCS: 0,
            añadidosHoy: 0, legacy: 0, sincronizados: 0,
            dominioMap: {}, departamentos: [],
        };
    }

    // 2. Conteo por dominio
    const dominioRes = db.getAllSync('SELECT dominio, COUNT(*) as count FROM equipos GROUP BY dominio');
    const dominioMap = {};
    dominioRes.forEach(r => dominioMap[r.dominio || 'OTROS'] = r.count);

    // 3. Conteo de añadidos hoy (por historial_operaciones - INSERT)
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const insRes = db.getFirstSync(
        "SELECT COUNT(*) as count FROM historial_operaciones WHERE tipo = 'INSERT' AND fecha LIKE ?",
        [`${todayStr}%`]
    );
    const añadidosHoy = insRes?.count || 0;

    // 3b. Conteo de modificados hoy (por historial_operaciones)
    const modRes = db.getFirstSync(
        "SELECT COUNT(*) as count FROM historial_operaciones WHERE tipo = 'UPDATE' AND fecha LIKE ?",
        [`${todayStr}%`]
    );
    const modificadosHoy = modRes?.count || 0;

    // 3c. Conteo de eliminados hoy (por historial_operaciones)
    const elimRes = db.getFirstSync(
        "SELECT COUNT(*) as count FROM historial_operaciones WHERE tipo = 'DELETE' AND fecha LIKE ?",
        [`${todayStr}%`]
    );
    const eliminadosHoy = elimRes?.count || 0;

    // 4. Departamentos (Consolidado por catálogo)
    const equiposDepto = db.getAllSync(`
        SELECT departamento, nomenclatura 
        FROM equipos 
        WHERE (departamento IS NOT NULL AND departamento != '') 
           OR nomenclatura LIKE 'CENCAR%'
    `);

    const deptoMap = {};
    const glosarioLocal = db.getAllSync('SELECT nombre, siglas FROM catalogo_departamentos');
    const glosarioParsed = glosarioLocal.map(g => ({
        nombre: g.nombre,
        siglas: JSON.parse(g.siglas)
    }));

    const sortedSiglas = [];
    glosarioParsed.forEach(g => {
        (g.siglas || []).forEach(s => sortedSiglas.push({ sigla: s.toUpperCase(), nombre: g.nombre }));
    });
    sortedSiglas.sort((a, b) => b.sigla.length - a.sigla.length);

    equiposDepto.forEach(e => {
        let d = e.departamento ? e.departamento.toUpperCase().trim() : '';
        const nomUpper = (e.nomenclatura || '').toUpperCase().trim();
        let identifiedDepto = null;

        if (d && d !== 'PENDIENTE' && d !== 'PENDIENTE_CLASIFICACION' && d !== 'PENDIENTE POR VERIFICAR') {
            const entry = glosarioParsed.find(g => 
                g.nombre.toUpperCase() === d || 
                (g.siglas || []).some(s => s.toUpperCase() === d)
            );
            if (entry) {
                identifiedDepto = entry.nombre;
            } else {
                identifiedDepto = e.departamento.trim();
                identifiedDepto = identifiedDepto.charAt(0).toUpperCase() + identifiedDepto.slice(1).toLowerCase();
            }
        }

        if (!identifiedDepto && nomUpper) {
            for (const item of sortedSiglas) {
                if (nomUpper.includes(item.sigla)) {
                    identifiedDepto = item.nombre;
                    break;
                }
            }
        }

        if (identifiedDepto) {
            deptoMap[identifiedDepto] = (deptoMap[identifiedDepto] || 0) + 1;
        } else if (nomUpper.startsWith('CENCAR')) {
             deptoMap['OTROS'] = (deptoMap['OTROS'] || 0) + 1;
        }
    });

    const departamentos = Object.entries(deptoMap)
        .map(([nombre, value]) => ({ nombre, value }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 15);

    // ── Duplicados Interdominio (Misma nomenclatura en ambos dominios) ────
    const dupRes = db.getFirstSync(`
        SELECT COUNT(*) as count FROM (
            SELECT nomenclatura 
            FROM equipos 
            GROUP BY nomenclatura 
            HAVING COUNT(DISTINCT dominio) > 1
        )
    `);
    const duplicadosInterdominio = dupRes?.count || 0;

    return {
        total: s.total,
        totalEleval: s.totalEleval,
        totalCadafe: s.totalCadafe,
        activosOCS: s.activosOCS,
        duplicadosInterdominio,
        legacy: s.legacy,
        sincronizados: s.sincronizados,
        dominioMap,
        departamentos,
        añadidosHoy,
        modificadosHoy,
        eliminadosHoy,
        realNotifications: [] 
    };
};
