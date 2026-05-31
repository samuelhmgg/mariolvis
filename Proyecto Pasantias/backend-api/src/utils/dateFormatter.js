
/**
 * Utilidad para el formateo estandarizado de fechas dentro de la API.
 * Asegura que las fechas enviadas al cliente (frontend/Postman) sean consistentes.
 */

/**
 * Convierte un objeto de fecha o cadena en una representación ISO 8601.
 * Si el valor es nulo o inválido, devuelve un marcador de posición adecuado.
 * 
 * @param {Date|string} date - El objeto de fecha o cadena ISO a procesar.
 * @returns {string} Cadena de fecha ISO o un mensaje descriptivo si no es válida.
 */
const formatDate = (date) => {
    if (!date) return 'N/A';
    
    const d = new Date(date);
    if (isNaN(d.getTime())) return 'Fecha inválida';

    // Devolver ISO string para que el frontend pueda parsearlo y mostrar hora
    return d.toISOString();
};

module.exports = { formatDate };