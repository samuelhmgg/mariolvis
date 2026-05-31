import * as SQLite from 'expo-sqlite';

/**
 * Gestor de Base de Datos Local (SQLite).
 * Define la creación, migración y manipulación del esquema de persistencia en el dispositivo móvil.
 * Almacena de manera offline los usuarios, equipos y registros históricos (logs).
 */

let db = null;

// Obtiene (o crea) la instancia singleton de la BD
export const getDatabase = () => {
    if (!db) {
        try {
            db = SQLite.openDatabaseSync('acrux_corpoelec.db');
        } catch (e) {
            console.error('Error abriendo base de datos:', e);
        }
    }
    return db;
};

let isInitializing = false;

// Inicializa las tablas y asegura que el esquema sea el correcto
export const initDatabase = () => {
    if (isInitializing) return;
    isInitializing = true;

    console.log('>>> [DB] INICIANDO BASE DE DATOS...');
    try {
        const database = getDatabase();
        if (!database) {
            console.error('No se pudo obtener la instancia de la base de datos');
            return;
        }

        // 1. Crear tablas base con el esquema actualizado
        database.execSync(`
            CREATE TABLE IF NOT EXISTS usuarios (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                usuario TEXT UNIQUE NOT NULL,
                contraseña TEXT NOT NULL,
                nombre TEXT NOT NULL,
                apellido TEXT NOT NULL,
                cedula TEXT UNIQUE NOT NULL,
                cargo TEXT NOT NULL,
                rol TEXT NOT NULL DEFAULT 'estandar',
                activo INTEGER NOT NULL DEFAULT 1,
                foto TEXT DEFAULT NULL,
                telefono TEXT DEFAULT NULL,
                debeCambiarPass INTEGER NOT NULL DEFAULT 1,
                mongo_id TEXT DEFAULT NULL,
                fechaCreado TEXT NOT NULL,
                fechaActualizado TEXT NOT NULL
            );
            
            CREATE TABLE IF NOT EXISTS equipos (
                nomenclatura TEXT NOT NULL,
                dominio TEXT NOT NULL,
                departamento TEXT,
                usuario TEXT,
                ubicacion TEXT,
                esLegacy INTEGER,
                estado_operativo TEXT,
                sistema_operativo TEXT,
                fecha_registro TEXT,
                fecha_creacion_ad TEXT,
                fecha_modificacion_ad TEXT,
                ad_raw_changed TEXT,
                ultima_sincronizacion TEXT,
                fecha_ultimo_contacto_ocs TEXT,
                fuente_importacion TEXT DEFAULT 'AD',
                fecha_importacion TEXT DEFAULT NULL,
                PRIMARY KEY (nomenclatura, dominio)
            );

            CREATE TABLE IF NOT EXISTS catalogo_departamentos (
                id TEXT PRIMARY KEY NOT NULL,
                nombre TEXT NOT NULL,
                siglas TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS historial_operaciones (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                tipo TEXT NOT NULL,
                titulo TEXT NOT NULL,
                descripcion TEXT NOT NULL,
                fecha TEXT NOT NULL,
                color TEXT DEFAULT '#0055A0',
                icon TEXT DEFAULT 'sync'
            );

            -- Tabla para registrar conflictos de nomenclatura entre CADAFE y ELEVAL
            CREATE TABLE IF NOT EXISTS duplicados_interdominio (
                nomenclatura TEXT PRIMARY KEY NOT NULL,
                fecha_detectado TEXT NOT NULL,
                en_eleval INTEGER DEFAULT 1,
                en_cadafe INTEGER DEFAULT 1
            );
        `);

        // 2. Parchear columnas faltantes por si acaso (Migraciones individuales)
        const patchColumn = (table, col, type) => {
            try {
                const info = database.getAllSync(`PRAGMA table_info(${table})`);
                const exists = info.some(c => c.name === col);
                if (!exists) {
                    database.execSync(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
                    console.log(`[DB] Columna añadida: ${table}.${col}`);
                }
            } catch (e) {
                // Silencioso
            }
        };

        patchColumn('usuarios', 'mongo_id', 'TEXT DEFAULT NULL');
        patchColumn('equipos', 'ad_raw_changed', 'TEXT DEFAULT NULL');
        patchColumn('equipos', 'fecha_creacion_ad', 'TEXT DEFAULT NULL');
        patchColumn('equipos', 'fecha_modificacion_ad', 'TEXT DEFAULT NULL');
        patchColumn('equipos', 'fecha_ultimo_contacto_ocs', 'TEXT DEFAULT NULL');
        patchColumn('equipos', 'fuente_importacion', 'TEXT DEFAULT "AD"');
        patchColumn('equipos', 'fecha_importacion', 'TEXT DEFAULT NULL');

        // IMPORTANTE: Como cambiamos la PRIMARY KEY, necesitamos asegurar que el cambio se aplique
        // En SQLite es difícil alterar una PK, así que si detectamos que no es compuesta,
        // avisamos o intentamos migrar de forma segura si es posible.
        try {
            const tableInfo = database.getAllSync(`PRAGMA table_info(equipos)`);
            const pkCount = tableInfo.filter(c => c.pk > 0).length;
            if (pkCount === 1) {
                console.log('>>> [DB] Migrando equipos a PK compuesta...');
                // Migración segura: Renombrar, crear nueva, copiar, borrar vieja
                database.execSync(`
                    ALTER TABLE equipos RENAME TO equipos_old;
                    CREATE TABLE equipos (
                        nomenclatura TEXT NOT NULL,
                        dominio TEXT NOT NULL,
                        departamento TEXT,
                        usuario TEXT,
                        ubicacion TEXT,
                        esLegacy INTEGER,
                        estado_operativo TEXT,
                        sistema_operativo TEXT,
                        fecha_registro TEXT,
                        fecha_creacion_ad TEXT,
                        fecha_modificacion_ad TEXT,
                        ad_raw_changed TEXT,
                        ultima_sincronizacion TEXT,
                        fecha_ultimo_contacto_ocs TEXT,
                        fuente_importacion TEXT DEFAULT 'AD',
                        fecha_importacion TEXT DEFAULT NULL,
                        PRIMARY KEY (nomenclatura, dominio)
                    );
                    INSERT OR IGNORE INTO equipos SELECT 
                        nomenclatura, dominio, departamento, usuario, ubicacion,
                        esLegacy, estado_operativo, sistema_operativo,
                        fecha_registro, fecha_creacion_ad, fecha_modificacion_ad,
                        ad_raw_changed, ultima_sincronizacion, fecha_ultimo_contacto_ocs,
                        fuente_importacion, fecha_importacion
                    FROM equipos_old;
                    DROP TABLE equipos_old;
                `);
            }
        } catch (e) {
            console.error('Error en migración de PK:', e);
        }

        console.log('>>> [DB] Estructura verificada.');
    } catch (error) {
        console.error('>>> [DB] ERROR EN INICIALIZACIÓN:', error);
    } finally {
        isInitializing = false;
        console.log('>>> [DB] Inicialización finalizada.');
    }
};