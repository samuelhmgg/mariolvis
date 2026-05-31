const mongoose = require('mongoose');

/**
 * Modelo de datos para almacenar variables de estado global y metadata del sistema.
 * Útil para rastrear eventos únicos como fechas de última sincronización o versiones de catálogo.
 */

const systemStatusSchema = new mongoose.Schema({
    /**
     * Identificador único del parámetro de estado (ej: 'last_ad_sync').
     */
    key: { 
        type: String, 
        required: true, 
        unique: true 
    },
    /**
     * Valor del parámetro de estado. Puede ser fecha, número, cadena o booleano.
     */
    value: { 
        type: mongoose.Schema.Types.Mixed 
    },
    /**
     * Marca de tiempo de la última actualización del valor.
     */
    updatedAt: { 
        type: Date, 
        default: Date.now 
    }
});

module.exports = mongoose.model('SystemStatus', systemStatusSchema);
