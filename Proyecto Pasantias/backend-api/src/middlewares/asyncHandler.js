
/**
 * Middleware de alto nivel para la gestión de promesas en controladores asíncronos.
 * Permite capturar errores automáticamente y pasarlos al siguiente middleware de manejo de errores (next).
 */

/**
 * Envuelve una función asíncrona (controlador) para gestionar sus rechazos de promesa.
 * 
 * @param {Function} fn - El controlador de Express o función asíncrona a envolver.
 * @returns {Function} Una función middleware estándar de Express que captura errores.
 */
const asyncHandler = (fn) => (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
};

module.exports = asyncHandler;
