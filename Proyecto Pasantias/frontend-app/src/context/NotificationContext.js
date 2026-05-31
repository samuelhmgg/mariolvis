import React, { createContext, useState, useContext, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { navigate } from '../navigation/navigationService';

/**
 * Contexto para la gestión centralizada del sistema de notificaciones internas del App.
 * Permite capturar eventos de redadores de equipos y almacenarlos para su consulta en el centro de alertas.
 */

const NotificationContext = createContext();

/**
 * Proveedor de notificaciones que encapsula la lógica de almacenamiento persistente y conteo de no leídos.
 * @param {Object} props - Hijos de React a envolver.
 */
export const NotificationProvider = ({ children }) => {
    const [notifications, setNotifications] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);

    // Cargar notificaciones al iniciar
    useEffect(() => {
        loadNotifications();
    }, []);

    /**
     * Recupera el historial de notificaciones guardado en el almacenamiento local del dispositivo.
     */
    const loadNotifications = async () => {
        try {
            const saved = await AsyncStorage.getItem('APP_NOTIFICATIONS');
            const unread = await AsyncStorage.getItem('APP_NOTIFICATIONS_UNREAD');
            if (saved) {
                setNotifications(JSON.parse(saved));
            }
            if (unread) {
                setUnreadCount(parseInt(unread, 10));
            }
        } catch (error) {
            console.error('Error cargando notificaciones:', error);
        }
    };

    /**
     * Persiste la lista actual de notificaciones en almacenamiento local.
     * 
     * @param {Array<Object>} list - Lista de notificaciones actualizada.
     */
    const saveNotifications = async (list) => {
        try {
            await AsyncStorage.setItem('APP_NOTIFICATIONS', JSON.stringify(list));
        } catch (error) {
            console.error('Error guardando notificaciones:', error);
        }
    };

    /**
     * Crea y registra una nueva notificación en el sistema.
     * Incrementa automáticamente el contador de elementos no leídos.
     * 
     * @param {Object} data - Datos de la notificación (title, mensaje, depto, nomenclatura, dominio).
     */
    const addNotification = async ({ title, mensaje, depto, nomenclatura, dominio }) => {
        const newNotif = {
            id: Date.now().toString(),
            date: new Date().toISOString(),
            title: title || 'Nuevo Equipo',
            mensaje,
            depto: depto || 'Sin clasificar',
            nomenclatura,
            dominio
        };

        const updatedList = [newNotif, ...notifications];
        setNotifications(updatedList);
        const newUnread = unreadCount + 1;
        setUnreadCount(newUnread);
        
        await saveNotifications(updatedList);
        await AsyncStorage.setItem('APP_NOTIFICATIONS_UNREAD', newUnread.toString());
    };

    /**
     * Limpia el indicador visual de notificaciones pendientes (Setea a 0).
     */
    const clearUnread = async () => {
        setUnreadCount(0);
        await AsyncStorage.setItem('APP_NOTIFICATIONS_UNREAD', '0');
    };

    /**
     * Elimina permanentemente todo el historial de notificaciones.
     */
    const clearAll = async () => {
        setNotifications([]);
        setUnreadCount(0);
        await AsyncStorage.removeItem('APP_NOTIFICATIONS');
        await AsyncStorage.setItem('APP_NOTIFICATIONS_UNREAD', '0');
    };

    /**
     * Agrupa las notificaciones cronológicamente para facilitar su renderizado por secciones (Hoy, Ayer, Fecha).
     * 
     * @returns {Object} Diccionario con etiquetas temporales como llaves y arreglos de notificaciones como valores.
     */
    const getGroupedNotifications = () => {
        const groups = {};
        const today = new Date().toDateString();
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayStr = yesterday.toDateString();

        notifications.forEach(notif => {
            const notifDate = new Date(notif.date);
            const dateStr = notifDate.toDateString();
            
            let label = '';
            if (dateStr === today) {
                label = 'Hoy';
            } else if (dateStr === yesterdayStr) {
                label = 'Ayer';
            } else {
                label = notifDate.toLocaleDateString('es-VE', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric'
                });
            }

            if (!groups[label]) {
                groups[label] = [];
            }
            groups[label].push(notif);
        });

        return groups;
    };

    return (
        <NotificationContext.Provider value={{ 
            notifications, 
            unreadCount, 
            addNotification, 
            clearUnread, 
            clearAll,
            getGroupedNotifications 
        }}>
            {children}
        </NotificationContext.Provider>
    );
};

/**
 * Hook personalizado para consumir el sistema de notificaciones desde cualquier componente.
 * 
 * @returns {Object} La interfaz de gestión de notificaciones.
 */
export const useNotifications = () => {
    const context = useContext(NotificationContext);
    if (!context) {
        throw new Error('useNotifications debe usarse dentro de un NotificationProvider');
    }
    return context;
};
