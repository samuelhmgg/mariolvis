const { body, param, validationResult } = require('express-validator');
const Equipo = require('../models/Equipo');

// Middleware para procesar los resultados de la validación
const validarCampos = (req, res, next) => {
    const errores = validationResult(req);
    if (!errores.isEmpty()) {
        return res.status(400).json({
            ok: false,
            errores: errores.array().map(err => err.msg)
        });
    }
    next();
};

// Validaciones para obtener, actualizar o eliminar por ID
const validarId = [
    param('id', 'El identificador de equipo no es válido').isMongoId(),
    validarCampos
];

// Validaciones para la sincronización de equipos (POST /sincronizar)
const validarSincronizacion = [
    body('nomenclatura')
        .trim()
        .notEmpty().withMessage('La nomenclatura es obligatoria')
        .matches(/^CENCAR[A-Z]{3}\d{4}$/)
        .withMessage('La nomenclatura debe empezar por CENCAR seguido de 3 letras de departamento y 4 números (ej: CENCARATI0001)')
        .custom(async (value) => {
            const existe = await Equipo.findOne({ nomenclatura: value.toUpperCase().trim() });//Q no se repitan en el mismo dominio
            if (existe) {
                throw new Error(`La nomenclatura '${value}' ya existe en el dominio '${existe.dominio}'`);
            }
            return true;
        }),
    body('dominio')
        .notEmpty().withMessage('El dominio es obligatorio')
        .isIn(['ELEVAL']).withMessage('El dominio debe ser ELEVAL (CADAFE ya no se utiliza)'),
    validarCampos
];

// Validaciones para actualización parcial (PUT /:id)
const validarActualizacion = [
    param('id', 'El identificador de equipo no es válido').isMongoId(),
    body('usuario').optional().not().isEmpty().withMessage('El nombre de usuario no puede estar vacío'),
    body('departamento').optional().not().isEmpty().withMessage('El departamento no puede estar vacío'),
    body('ubicacion').optional().not().isEmpty().withMessage('La ubicación no puede estar vacía'),
    body('dominio').optional().isIn(['ELEVAL']).withMessage('Dominio no permitido'),
    validarCampos
];

module.exports = { validarId, validarSincronizacion, validarActualizacion };
