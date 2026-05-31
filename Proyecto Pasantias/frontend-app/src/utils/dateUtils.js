
/**
 * Conjunto de utilidades gráficas y lógicas para el manejo de marcas de tiempo.
 * Proporciona métodos para visualización amigable y normalización de fechas para persistencia.
 */

/**
 * Formatea una entrada de fecha para su visualización amigable en la interfaz de usuario.
 * Produce cadenas tipo: "14 MAY. 2026 01:41 P. M."
 * 
 * @param {string|Date} dateInput - La fecha a formatear.
 * @returns {string} Cadena de fecha formateada o 'Fecha desconocida'.
 */
export const formatDisplayDate = (dateInput) => {
    if (!dateInput) return 'Fecha desconocida';
    try {
        const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
        if (isNaN(d.getTime())) return dateInput; 

        const dia = d.getDate().toString().padStart(2, '0');
        const meses = ['ene.', 'feb.', 'mar.', 'abr.', 'may.', 'jun.', 'jul.', 'ago.', 'sep.', 'oct.', 'nov.', 'dic.'];
        const mes = meses[d.getMonth()];
        const anio = d.getFullYear();
        
        let hora = d.getHours();
        const ampm = hora >= 12 ? 'P. M.' : 'A. M.';
        hora = hora % 12;
        hora = hora ? hora : 12;
        const minutos = d.getMinutes().toString().padStart(2, '0');

        return `${dia} ${mes.toUpperCase()} ${anio} ${hora}:${minutos} ${ampm}`;
    } catch (e) {
        return dateInput;
    }
};

/**
 * Normaliza cualquier entrada de fecha al formato estándar ISO 8601.
 * Utilizado principalmente para asegurar la consistencia al guardar en SQLite.
 * 
 * @param {string|Date} dateInput - La fecha original.
 * @returns {string} Fecha en formato ISO string.
 */
export const toISODate = (dateInput) => {
    try {
        const d = dateInput ? (typeof dateInput === 'string' ? new Date(dateInput) : dateInput) : new Date();
        if (isNaN(d.getTime())) return new Date().toISOString(); 
        
        return d.toISOString();
    } catch (e) {
        return new Date().toISOString();
    }
};

/**
 * Genera una marca de tiempo que representa el inicio exacto del día (00:00:00).
 * 
 * @param {string|Date} date - La fecha a normalizar.
 * @returns {string} Fecha ISO al inicio del día.
 */
export const startOfDay = (date) => {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d.toISOString();
};

/**
 * Calcula una fecha relativa al presente restando un número determinado de días.
 * 
 * @param {number} days - Cantidad de días a retroceder.
 * @returns {string} Fecha ISO resultante.
 */
export const getPastDate = (days) => {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return d.toISOString();
};

/**
 * Genera una marca de tiempo que representa el final exacto del día (23:59:59).
 * 
 * @param {string|Date} date - La fecha a normalizar.
 * @returns {string} Fecha ISO al final del día.
 */
export const endOfDay = (date) => {
    const d = new Date(date);
    d.setHours(23, 59, 59, 999);
    return d.toISOString();
};
