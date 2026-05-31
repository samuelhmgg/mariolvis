/**
 * errorMiddleware.js
 * Atrapa todos los errores lanzados en los controladores y envía
 * una respuesta JSON estandarizada al cliente.
 */
const errorHandler = (err, req, res, next) => {
    console.error(`[SERVER-ERROR] ${req.method} ${req.url} ->`, err);

    // Error de validación de Mongoose
    if (err.name === 'ValidationError') {
        const mensajes = Object.values(err.errors).map(e => e.message);
        return res.status(400).json({
            ok: false,
            mensaje: mensajes[0] || 'Error de validación en los datos.'
        });
    }

    // Error de duplicado en MongoDB (MongoError code 11000)
    if (err.code === 11000) {
        return res.status(400).json({
            ok: false,
            mensaje: 'El registro ya existe (Nomenclatura o Cédula duplicada).'
        });
    }

    // Error por defecto
    const statusCode = res.statusCode === 200 ? 500 : res.statusCode;
    res.status(statusCode).json({
        ok: false,
        mensaje: err.message || 'Ocurrió un error interno en el servidor.',
        stack: process.env.NODE_ENV === 'production' ? null : err.stack
    });
};

module.exports = errorHandler;
