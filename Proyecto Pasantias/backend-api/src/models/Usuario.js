const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

/**
 * Modelo de datos para gestionar los usuarios del sistema ACRUX.
 * Incluye lógica de hash de contraseñas y validaciones de identidad.
 */

const usuarioSchema = new mongoose.Schema({
    /**
     * Nombre de usuario único para inicio de sesión (ej: JPEREZ).
     */
    usuario: {
        type: String,
        required: true,
        unique: true,
        uppercase: true,
        trim: true,
    },
    /**
     * Hash de la contraseña almacenado de forma segura mediante Bcrypt.
     */
    contraseña: {
        type: String,
        required: true,
    },
    /**
     * Nombre(s) del usuario. Solo permite caracteres alfabéticos.
     */
    nombre: {
        type: String,
        required: true,
        trim: true,
        validate: {
            validator: function(v) {
                return /^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/.test(v);
            },
            message: props => `${props.value} no es un nombre válido. Solo se permiten letras.`
        }
    },
    /**
     * Apellido(s) del usuario. Solo permite caracteres alfabéticos.
     */
    apellido: {
        type: String,
        required: true,
        trim: true,
        validate: {
            validator: function(v) {
                return /^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/.test(v);
            },
            message: props => `${props.value} no es un apellido válido. Solo se permiten letras.`
        }
    },
    /**
     * Cédula de identidad única del usuario.
     */
    cedula: {
        type: String,
        required: true,
        unique: true,
        trim: true,
    },
    /**
     * Cargo o posición jerárquica del usuario en la organización.
     */
    cargo: {
        type: String,
        required: true,
        trim: true,
    },
    /**
     * Número telefónico de contacto.
     */
    telefono: {
        type: String,
        default: null,
    },
    /**
     * String en formato Base64 o URL de la fotografía de perfil.
     */
    foto: {
        type: String,
        default: null,
    },
    /**
     * Nivel de privilegios dentro de la aplicación.
     */
    rol: {
        type: String,
        enum: ['admin', 'estandar'],
        default: 'estandar',
    },
    /**
     * Estado logico del usuario en el sistema.
     */
    activo: {
        type: Boolean,
        default: true,
    },
    /**
     * Bandera para forzar el cambio de contraseña en el próximo inicio de sesión.
     */
    debeCambiarPass: {
        type: Boolean,
        default: true,
    },
}, {
    timestamps: { createdAt: 'fechaCreado', updatedAt: 'fechaActualizado' },
    toJSON: {
        versionKey: false,
        transform: function (doc, ret) {
            // NUNCA exponer el hash de la contraseña en la respuesta JSON
            delete ret.contraseña;
            return ret;
        }
    }
});

/**
 * Middleware pre-save que hashea la contraseña antes de persistirla en la base de datos.
 * Solo actúa si el campo de contraseña ha sido modificado.
 */
usuarioSchema.pre('save', async function () {
    if (!this.isModified('contraseña')) return;
    
    try {
        const salt = await bcrypt.genSalt(10);
        this.contraseña = await bcrypt.hash(this.contraseña, salt);
    } catch (err) {
        throw err;
    }
});

/**
 * Compara una contraseña proporcionada en texto plano con el hash almacenado en el documento.
 * 
 * @param {string} contraseñaPlana - La contraseña ingresada por el usuario.
 * @returns {Promise<boolean>} Verdadero si las contraseñas coinciden.
 */
usuarioSchema.methods.verificarContraseña = async function (contraseñaPlana) {
    return bcrypt.compare(contraseñaPlana, this.contraseña);
};

module.exports = mongoose.model('Usuario', usuarioSchema);
