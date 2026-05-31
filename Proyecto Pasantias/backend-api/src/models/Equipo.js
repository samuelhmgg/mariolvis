const mongoose = require('mongoose');
const { formatDate } = require('../utils/dateFormatter');

/**
 * Modelo de datos para los equipos tecnológicos del inventario central (MongoDB).
 * Este esquema unifica datos provenientes de Active Directory, OCS Inventory e importaciones manuales.
 */

const equipoSchema = new mongoose.Schema({
    nomenclatura: {
        type: String,
        required: true,
        uppercase: true,
        trim: true,

        validate: {
            /**
             * Valida que la nomenclatura cumpla con el estándar corporativo CENCAR[XXX][0000].
             * Si el equipo es marcado como 'legacy', la validación de formato se omite.
             * 
             * @param {string} v - Valor de la nomenclatura a validar.
             * @returns {boolean} Verdadero si cumple el formato o es legacy.
             */
            validator: function (v) {
                // Solo validamos estrictamente si NO es un equipo legacy
                if (this.esLegacy) return true;
                // Estándar flexible: CENCAR + 2-6 letras + 4 números (Sin guiones ni espacios)
                return /^CENCAR[A-Z]{3}\d{4}$/.test(v);
            },
            message: props => `${props.value} no cumple el estándar CENCARXXX0000. Si es una nomenclatura antigua, márquela como Legacy.`
        }
    },
    esLegacy: { type: Boolean, default: false }, // Se marca true si la nomenclatura extraída de AD no cumple el formato CENCAR
    usuario: { type: String, default: "Sin asignar" },
    departamento: { type: String, default: "Pendiente por verificar" },
    ubicacion: { type: String, default: "Sede Central / Por definir" },
    dominio: { type: String, required: true, enum: ['ELEVAL', 'CADAFE'], default: 'ELEVAL' },
    fuente_importacion: { type: String, enum: ['AD', 'archivo'], default: 'AD' }, // Origen del dato
    fecha_registro: { type: Date, default: Date.now },
    fecha_importacion: { type: Date, default: null }, // Solo para equipos CADAFE importados desde archivo
    ultima_sincronizacion: { type: Date, default: Date.now },
    
    // Datos provenientes de Active Directory
    fecha_creacion_ad: { type: Date },
    fecha_modificacion_ad: { type: Date },
    ad_raw_changed: { type: String }, // Referencia original de tiempo en AD
    sistema_operativo: { type: String, default: "Desconocido" },
    
    // Estado físico del equipo
    estado_operativo: { 
        type: String, 
        default: "Operativo", 
        enum: ["Operativo", "No Operativo", "En Mantenimiento"] 
    },

    // Datos provenientes de OCS Inventory
    fecha_ultimo_contacto_ocs: { type: Date, default: null },

    // Auditoría: usuario que verificó la existencia del equipo en el AD desde la app
    creadoPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null }
}, {
    // Transformación para limpiar la salida JSON de la API
    toJSON: {
        virtuals: true,
        versionKey: false,
        /**
         * Transforma el documento Mongoose a un objeto plano JSON.
         * Formatea las fechas para que sean legibles en la aplicación y remueve metadatos internos.
         */
        transform: function (doc, ret) {
            delete ret._id;
            if (ret.fecha_registro) ret.fecha_registro = formatDate(ret.fecha_registro);
            if (ret.ultima_sincronizacion) ret.ultima_sincronizacion = formatDate(ret.ultima_sincronizacion);
            if (ret.fecha_creacion_ad) ret.fecha_creacion_ad = formatDate(ret.fecha_creacion_ad);
            if (ret.fecha_modificacion_ad) ret.fecha_modificacion_ad = formatDate(ret.fecha_modificacion_ad);
            if (ret.fecha_ultimo_contacto_ocs) ret.fecha_ultimo_contacto_ocs = formatDate(ret.fecha_ultimo_contacto_ocs);
            return ret;
        }
    }
});

// Índice compuesto para permitir la misma nomenclatura en dominios distintos (ELEVAL vs CADAFE)
equipoSchema.index({ nomenclatura: 1, dominio: 1 }, { unique: true });
// Índice para la agregación de conteo de equipos por usuario
equipoSchema.index({ creadoPor: 1 });

module.exports = mongoose.model('Equipo', equipoSchema);