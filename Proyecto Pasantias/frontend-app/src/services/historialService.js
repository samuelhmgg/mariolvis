import { getDatabase } from '../database/database';
import { toISODate } from '../utils/dateUtils';

/**
 * Servicio para la gestión del "Historial de Operaciones".
 * Permite registrar logs detallados, comparar resultados de sincronización y realizar consultas filtradas.
 */

/**
 * Guarda un registro individual en la tabla de historial de operaciones.
 * 
 * @param {string} tipo - Categoría de la operación ('CREATE', 'UPDATE', 'DELETE', 'SYNC').
 * @param {string} titulo - Título descriptivo (en equipos suele ser la nomenclatura).
 * @param {string} descripcion - Detalle extendido de lo ocurrido.
 * @param {string} icon - Nombre del icono de Ionicons (default: 'sync').
 * @param {string} color - Color hexadecimal para la UI (default: '#0055A0').
 * @param {string|Date} fechaCustom - Opcional. Fecha manual (útil para fechas del AD).
 * @returns {boolean} Verdadero si se guardó con éxito.
 */
export const saveLog = (tipo, titulo, descripcion, icon = 'sync', color = '#0055A0', fechaCustom = null) => {
    try {
        const db = getDatabase();
        const fechaISO = toISODate(fechaCustom);

        db.runSync(
            `INSERT INTO historial_operaciones (tipo, titulo, descripcion, fecha, color, icon) 
             VALUES (?, ?, ?, ?, ?, ?)`,
            [tipo, titulo, descripcion, fechaISO, color, icon]
        );
        return true;
    } catch (error) {
        console.error('Error al guardar log:', error);
        return false;
    }
};

/**
 * Analiza el resultado de una sincronización masiva y genera logs históricos detallados.
 * Compara el estado anterior (SQLite) con el nuevo (Servidor) para detectar cambios técnicos.
 * 
 * @param {Array<Object>} equiposNuevos - Lista descargada del servidor.
 * @param {Array<Object>} equiposAnteriores - Snapshot previo de la base local.
 * @returns {Object} Resumen con el conteo de creados, modificados y eliminados.
 */
export const registrarSyncEnHistorial = (equiposNuevos, equiposAnteriores) => {
    try {
        const ahora = new Date();
        const mapAnterior = new Map();
        
        // 1. Crear mapa de búsqueda rápida (O(N)) - FORZANDO MAYÚSCULAS
        for (const eq of equiposAnteriores) {
            const safeKey = `${eq.nomenclatura}-${eq.dominio}`.toUpperCase().trim();
            mapAnterior.set(safeKey, eq);
        }

        const creados = [];
        const modificados = [];
        const mapNuevo = new Set(); // Para detectar eliminados después

        // Prefijo del día actual para filtrar solo equipos creados HOY
        const todayStr = ahora.toISOString().split('T')[0];

        // 2. Detectar Creados y Modificados (O(N))
        for (const eq of equiposNuevos) {
            const key = `${eq.nomenclatura}-${eq.dominio}`.toUpperCase().trim();
            mapNuevo.add(key);
            
            const anterior = mapAnterior.get(key);
            
            if (!anterior) {
                const fechaCreacion = eq.fecha_creacion_ad || eq.fecha_importacion || '';
                if (fechaCreacion.startsWith(todayStr)) {
                    creados.push(eq);
                }
            } else {
                const cambios = [];
                
                /**
                 * Compara dos valores normalizados para detectar cambios reales.
                 * @param {any} val1 - Primer valor (Nuevo).
                 * @param {any} val2 - Segundo valor (Anterior).
                 * @returns {boolean} Verdadero si son técnicamente distintos.
                 */
                const isDifferent = (val1, val2) => {
                    const normalize = (v) => {
                        const s = String(v || '').trim().toUpperCase();
                        // Considerar N/A o SIN ASIGNAR como equivalente a vacío
                        if (s === 'N/A' || s === 'SIN ASIGNAR' || s === 'SIN_ASIGNAR' || s === 'PENDIENTE POR VERIFICAR') return '';
                        return s;
                    };
                    return normalize(val1) !== normalize(val2);
                };

                if (isDifferent(eq.sistema_operativo, anterior.sistema_operativo)) {
                    cambios.push(`SO: ${anterior.sistema_operativo || 'N/A'} -> ${eq.sistema_operativo || 'N/A'}`);
                }
                if (isDifferent(eq.departamento, anterior.departamento)) {
                    cambios.push(`Depto: ${anterior.departamento || 'Sin asignar'} -> ${eq.departamento || 'Sin asignar'}`);
                }
                if (isDifferent(eq.usuario, anterior.usuario)) {
                    cambios.push(`Usuario: ${anterior.usuario || 'N/A'} -> ${eq.usuario || 'N/A'}`);
                }
                if (isDifferent(eq.ubicacion, anterior.ubicacion)) {
                    cambios.push(`Ubicación: ${anterior.ubicacion || 'N/A'} -> ${eq.ubicacion || 'N/A'}`);
                }
                if (isDifferent(eq.estado_operativo, anterior.estado_operativo)) {
                    cambios.push(`Estado: ${anterior.estado_operativo || 'N/A'} -> ${eq.estado_operativo || 'N/A'}`);
                }

                if (cambios.length > 0) {
                    // Debug para los 3 equipos que siempre cambian
                    if (eq.nomenclatura.includes('CENCARATIT000')) {
                        console.log(`[DEBUG-SYNC] Cambios en ${eq.nomenclatura}:`, cambios);
                    }
                    modificados.push({ eq, cambios });
                }
            }
        }

        // 3. Detectar eliminados (O(N))
        const eliminados = equiposAnteriores.filter(eq => !mapNuevo.has(`${eq.nomenclatura}-${eq.dominio}`.toUpperCase().trim()));

        // 4. Ejecutar logs en una sola transacción
        const db = getDatabase();
        db.withTransactionSync(() => {
            creados.forEach(eq => {
                saveLog('CREATE', eq.nomenclatura, `Nuevo equipo detectado en ${eq.dominio}. Depto: ${eq.departamento || 'Sin clasificar'}`, 'add-circle', '#38A169', eq.fecha_creacion_ad || ahora);
            });

            modificados.forEach(({ eq, cambios }) => {
                saveLog('UPDATE', eq.nomenclatura, `Cambios detectados en AD:\n• ${cambios.join('\n• ')}`, 'create', '#DD6B20', eq.fecha_modificacion_ad || ahora);
            });

            eliminados.forEach(eq => {
                saveLog('DELETE', eq.nomenclatura, `El equipo ya no existe en el Directorio Activo (${eq.dominio}).`, 'trash', '#E53E3E', ahora);
            });
        });

        // Log resumen global
        let resumen = `${equiposNuevos.length} equipos evaluados.`;
        if (creados.length > 0) resumen += `\n+ ${creados.length} nuevos.`;
        if (modificados.length > 0) resumen += `\n~ ${modificados.length} cambios.`;
        if (eliminados.length > 0) resumen += `\n- ${eliminados.length} eliminados.`;
        
        if (creados.length === 0 && modificados.length === 0 && eliminados.length === 0) {
            resumen += ' Sin cambios detectados.';
        }

        saveLog('SYNC', 'Sincronización AD', resumen, 'sync', '#0055A0', ahora);

        return { 
            creadosDetalle: creados, 
            creadosCount: creados.length, 
            modificadosDetalle: modificados,
            modificadosCount: modificados.length, 
            eliminadosCount: eliminados.length 
        };
    } catch (error) {
        console.error('Error al registrar sync:', error);
        return { creadosDetalle: [], creadosCount: 0, modificadosCount: 0, eliminadosCount: 0 };
    }
};

/**
 * Recupera los registros del historial aplicando filtros de búsqueda y paginación.
 * 
 * @param {Object} filtros - Criterios de filtrado (tipo, search, rango de fechas, límite).
 * @returns {Array<Object>} Lista de logs coincidentes ordenados cronológicamente.
 */
export const getLogs = (filtros = {}) => {
    try {
        const { tipo, search, startDate, endDate, limite = 200 } = filtros;
        const db = getDatabase();
        
        let query = 'SELECT * FROM historial_operaciones WHERE 1=1';
        const params = [];

        if (tipo && tipo !== 'ALL') {
            query += ' AND tipo = ?';
            params.push(tipo);
        }

        if (search) {
            query += ' AND (titulo LIKE ? OR descripcion LIKE ?)';
            params.push(`%${search}%`, `%${search}%`);
        }

        if (startDate) {
            query += ' AND fecha >= ?';
            params.push(startDate);
        }

        if (endDate) {
            query += ' AND fecha <= ?';
            params.push(endDate);
        }

        query += ' ORDER BY fecha DESC, id DESC LIMIT ?';
        params.push(limite);

        return db.getAllSync(query, params);
    } catch (error) {
        console.error('Error al obtener historial:', error);
        return [];
    }
};

/**
 * Obtiene el conteo total de registros agrupados por su tipo de operación.
 * 
 * @param {Object} filtros - Criterios para filtrar la base de los conteos.
 * @returns {Object} Diccionario con los totales por categoría.
 */
export const getCountsByType = (filtros = {}) => {
    try {
        const { search, startDate, endDate } = filtros;
        const db = getDatabase();
        
        // Obtenemos el total de cada tipo con una sola pasada si es posible, 
        // pero para filtros dinámicos (search/date) es más simple una por una o un GROUP BY.
        let baseQuery = 'SELECT tipo, COUNT(*) as count FROM historial_operaciones WHERE 1=1';
        const params = [];

        if (search) {
            baseQuery += ' AND (titulo LIKE ? OR descripcion LIKE ?)';
            params.push(`%${search}%`, `%${search}%`);
        }
        if (startDate) {
            baseQuery += ' AND fecha >= ?';
            params.push(startDate);
        }
        if (endDate) {
            baseQuery += ' AND fecha <= ?';
            params.push(endDate);
        }

        baseQuery += ' GROUP BY tipo';
        const results = db.getAllSync(baseQuery, params);
        
        const counts = { ALL: 0, CREATE: 0, SYNC: 0, UPDATE: 0, DELETE: 0 };
        results.forEach(r => {
            counts[r.tipo] = r.count;
            counts.ALL += r.count;
        });

        return counts;
    } catch (error) {
        console.error('Error al obtener conteos:', error);
        return { ALL: 0, CREATE: 0, SYNC: 0, UPDATE: 0, DELETE: 0 };
    }
};

/**
 * Elimina selectivamente registros del historial basados en criterios específicos.
 * 
 * @param {Object} filtros - Criterios de borrado (startDate, endDate, tipo).
 * @returns {number} Cantidad de registros eliminados.
 */
export const deleteLogsByFilter = (filtros = {}) => {
    try {
        const { startDate, endDate, tipo } = filtros;
        const db = getDatabase();
        if (!startDate && !endDate && !tipo) return 0;

        let query = 'DELETE FROM historial_operaciones WHERE 1=1';
        const params = [];

        if (tipo && tipo !== 'ALL') {
            query += ' AND tipo = ?';
            params.push(tipo);
        }
        if (startDate) {
            query += ' AND fecha >= ?';
            params.push(startDate);
        }
        if (endDate) {
            query += ' AND fecha <= ?';
            params.push(endDate);
        }

        let changes = 0;
        db.withTransactionSync(() => {
            const res = db.runSync(query, params);
            changes = res.changes || 0;
        });
        
        console.log(`[DB] Borrado filtrado: ${changes} filas eliminadas.`);
        return changes;
    } catch (error) {
        console.error('Error al borrar logs filtrados:', error);
        return -1;
    }
};

/**
 * Elimina registros específicos del historial por sus identificadores únicos.
 * 
 * @param {Array<number>} ids - Arreglo de IDs a eliminar.
 * @returns {number} Cantidad de registros eliminados.
 */
export const deleteLogsByIds = (ids = []) => {
    try {
        if (!ids || ids.length === 0) return 0;
        const db = getDatabase();
        const placeholders = ids.map(() => '?').join(',');
        const query = `DELETE FROM historial_operaciones WHERE id IN (${placeholders})`;
        let changes = 0;
        
        db.withTransactionSync(() => {
            const res = db.runSync(query, ids);
            changes = res.changes || 0;
        });
        
        console.log(`[DB] Borrado por IDs: ${changes} filas eliminadas.`);
        return changes;
    } catch (error) {
        console.error('Error al borrar logs por IDs:', error);
        return -1;
    }
};

/**
 * Vacia completamente la tabla de historial y reinicia los contadores de ID.
 * 
 * @returns {number} Cantidad de registros eliminados o -1 si hubo error.
 */
export const clearLogs = () => {
    try {
        const db = getDatabase();
        let changes = 0;
        db.withTransactionSync(() => {
            const res = db.runSync('DELETE FROM historial_operaciones');
            changes = res.changes || 0;
            db.execSync("DELETE FROM sqlite_sequence WHERE name='historial_operaciones'");
        });
        console.log(`[DB] Historial completo vaciado: ${changes} registros.`);
        return changes;
    } catch (error) {
        console.error('Error al limpiar historial:', error);
        return -1;
    }
};
