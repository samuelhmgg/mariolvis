import { DeviceEventEmitter } from 'react-native';

/**
 * Bus de eventos centralizado para la comunicación asíncrona entre componentes desvinculados.
 * Utiliza DeviceEventEmitter de React Native para emitir y escuchar cambios globales.
 */

/**
 * Catálogo de eventos disponibles en la aplicación.
 */
export const EVENTS = {
    /** Se dispara cuando la metadata de un usuario (nombre, foto, etc.) ha cambiado. */
    USER_UPDATED: 'USER_UPDATED',
    /** Se dispara tras una sincronización exitosa de equipos. */
    EQUIPO_SYNCED: 'EQUIPO_SYNCED',
};

const EventBus = {
    /**
     * Emite un evento con datos asociados para todos los suscriptores.
     * 
     * @param {string} event - Nombre del evento (usar constante de EVENTS).
     * @param {any} data - Datos a transmitir a los oyentes.
     */
    emit: (event, data) => {
        DeviceEventEmitter.emit(event, data);
    },
    
    /**
     * Registra un nuevo oyente para un evento específico.
     * 
     * @param {string} event - Nombre del evento a escuchar.
     * @param {Function} callback - Función que se ejecutará al recibirse el evento.
     * @returns {Object} Referencia de la suscripción para su posterior liberación.
     */
    addListener: (event, callback) => {
        return DeviceEventEmitter.addListener(event, callback);
    },

    /**
     * Remueve todas las suscripciones a un evento particular.
     * 
     * @param {string} event - Nombre del evento.
     */
    removeListener: (event) => {
        DeviceEventEmitter.removeAllListeners(event);
    }
};

export default EventBus;
