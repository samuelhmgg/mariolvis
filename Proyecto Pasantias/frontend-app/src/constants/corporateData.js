/**
 * Catálogos estáticos de uso general en la aplicación.
 * Define constantes inmutables para la inicialización y validación de formularios,
 * como los cargos permitidos según el tabulador, prefijos telefónicos y tipos de identificación.
 */

export const CARGOS_PERMITIDOS = [
    'Auxiliar I',
    'Auxiliar II',
    'Asistente I',
    'Asistente II',
    'Asistente Administrativo',
    'Asistente Administrativo III',
    'Técnico I',
    'Técnico II',
    'Profesional I',
    'Profesional II',
    'Coordinador',
    'Jefe de División',
    'Gerente Regional',
    'Gerente Nacional',
];

export const PREFIJOS_TELEFONO = ['0412', '0414', '0424', '0422', '0416', '0426'];

export const TIPOS_CEDULA = [
    { value: 'V', label: 'Venezolano' },
    { value: 'E', label: 'Extranjero' },
    { value: 'J', label: 'Jurídico' },
];