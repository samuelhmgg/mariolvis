const mongoose = require('mongoose');

/**
 * Modelo de datos para gestionar el catálogo dinámico de departamentos.
 * Se utiliza para mapear nomenclaturas complejas a nombres oficiales de la organización.
 */

const departamentoSchema = new mongoose.Schema({
    //Nombre oficial y visible del departamento

    nombre: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    //Lista de variantes o siglas técnicas asociadas (ej: ['ATI', 'TIC']).
    //La primera sigla del arreglo suele considerarse la principal para generación.
    siglas: {
        type: [String],
        required: true,
        default: []
    }
}, {
    timestamps: true,
    collection: 'departamentos'
});

module.exports = mongoose.model('Departamento', departamentoSchema);
