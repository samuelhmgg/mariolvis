/*
 *  SERVICIO DESHABILITADO POR REQUERIMIENTO
 *  CADAFE solo se maneja mediante importación manual de archivos.
 *
const { Client } = require('ldapts');
... [resto del código] ...
*/

module.exports = { 
    testConexion: async () => ({ ok: false, mensaje: 'Servicio deshabilitado' }), 
    getEquiposAD: async () => ([]) 
};
