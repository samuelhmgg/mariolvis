require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { dbConnection } = require('./src/config/mongo');
const errorMiddleware = require('./src/middlewares/errorMiddleware');
const path = require('path');

/**
 * Punto de entrada principal para el servidor Backend del sistema ACRUX.
 * Configura el middleware global, establece la conexión con MongoDB y define los prefijos de rutas.
 */

const app = express();

// ── Middlewares de Seguridad y Utilidad ──────────────────────────────────────────────
app.use(helmet({
    crossOriginResourcePolicy: false, 
}));
app.use(cors());
/** Middleware para el parseo de cuerpos JSON con límite extendido para carga de imágenes en Base64. */
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));
/** Servido de archivos estáticos para la gestión de las fotografías de perfil. */
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

/**
 * Logger de peticiones entrantes.
 * Permite monitorear en consola el tráfico de red, métodos HTTP y direcciones IP de origen.
 */
app.use((req, res, next) => {
    console.log(`[${new Date().toLocaleTimeString()}] ${req.method} ${req.url} - IP: ${req.ip}`);
    next();
});

// Inicialización de la persistencia (MongoDB)
dbConnection();

// ── Definición de Puntos de Acceso (Routes) ──────────────────────────────────────────────
/** Ruta de verificación de disponibilidad (Health Check). */
app.get('/api/health', (req, res) => res.json({ ok: true, status: 'alive' }));

/** Gestión del inventario de equipos tecnológicos. */
app.use('/api/equipos', require('./src/routes/equipoRoutes'));
/** Integración con Active Directory y OCS Inventory. */
app.use('/api/ad',      require('./src/routes/adRoutes'));
/** Autenticación, registro inicial y procesos de migración rápida. */
app.use('/api/auth',   require('./src/routes/authRoutes'));  
/** Administración y gestión de usuarios (C.R.U.D.). */
app.use('/api/users',  require('./src/routes/userRoutes'));  
/** Mantenimiento del catálogo de departamentos y siglas. */
app.use('/api/departamentos', require('./src/routes/departamentoRoutes'));
/** Servicios específicos para el dominio CADAFE (Importación desde archivos). */
app.use('/api/cadafe', require('./src/routes/cadafeRoutes')); 

// Middleware centralizado de gestión de errores (HTTP 500)
app.use(errorMiddleware);

const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(` Servidor corriendo en:`);
    console.log(`   - Local:    http://localhost:${PORT}`);
    console.log(`   - Red:      http://192.168.102.113:${PORT}`);
    console.log(` TAMOS ACTIVOS EN MONGODB COMPASS`);
});

/**
 * Gestión de cierre ordenado (Graceful Shutdown).
 * Asegura que las conexiones a MongoDB se cierren correctamente antes de que el proceso termine.
 */
process.on('SIGINT', async () => {
    console.log('\n Cerrando servidor y conexiones...');
    if (require('mongoose').connection.readyState === 1) {
        await require('mongoose').connection.close();
        console.log(' MongoDB desconectado.');
    }
    server.close(() => {
        console.log(' Servidor HTTP cerrado. ¡Adiós!');
        process.exit(0);
    });
});