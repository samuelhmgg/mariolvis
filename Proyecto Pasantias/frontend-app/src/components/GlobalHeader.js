import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, Image, Platform, Modal, Animated, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, CommonActions } from '@react-navigation/native';
import ConfirmModal from './ConfirmModal';
import { resolveLocalUri } from '../utils/passwordUtils';
import EventBus, { EVENTS } from '../utils/eventBus';
import { useTheme } from '../context/ThemeContext';
import { useNotifications } from '../context/NotificationContext';

/**
 * Componente Reutilizable: Cabecera Global.
 * Proporciona el menú principal de navegación superior, centro de notificaciones,
 * botón de cambio de tema (Claro/Oscuro) y acceso directo al perfil o cierre de sesión.
 * @param {Object} props.user - Objeto del usuario autenticado actual.
 * @returns {JSX.Element} React Component
 */
export default function GlobalHeader({ user }) {
    const { unreadCount, clearUnread, clearAll, getGroupedNotifications } = useNotifications();
    const navigation = useNavigation();
    const { isDark, colors, toggleTheme } = useTheme();
    const [menuVisible, setMenuVisible] = useState(false);
    const [notificationsVisible, setNotificationsVisible] = useState(false);
    const [logoutConfirmVisible, setLogoutConfirmVisible] = useState(false);

    // Animación del toggle
    const toggleAnim = useRef(new Animated.Value(isDark ? 1 : 0)).current;

    useEffect(() => {
        Animated.spring(toggleAnim, {
            toValue: isDark ? 1 : 0,
            friction: 6,
            tension: 80,
            useNativeDriver: false,
        }).start();
    }, [isDark]);

    const handleNotificationPress = (noti) => {
        setNotificationsVisible(false);
        if (noti.nomenclatura) {
            navigation.navigate('Consultar', {
                search: noti.nomenclatura,
                filter: { 
                    dominio: noti.dominio,
                    exactMatch: true 
                }
            });
        } else if (noti.depto) {
            navigation.navigate('Consultar', {
                filter: { depto: noti.depto === 'Todos' ? undefined : noti.depto }
            });
        }
    };
    const [imgError, setImgError] = useState(false);
    const [localUser, setLocalUser] = useState(user);

    useEffect(() => {
        setLocalUser(user);
    }, [user]);

    useEffect(() => {
        const listener = EventBus.addListener(EVENTS.USER_UPDATED, (updatedUser) => {
            if (updatedUser && updatedUser.cedula && updatedUser.cedula === user?.cedula) {
                console.log('[GlobalHeader] USER_UPDATED → foto:', updatedUser.foto);
                setLocalUser({ ...updatedUser });
                setImgError(false);
            }
        });
        return () => listener.remove();
    }, [user?.cedula]);

    useEffect(() => {
        setImgError(false);
    }, [localUser?.foto, localUser?.fechaActualizado]);

    const handleLogout = () => {
        setLogoutConfirmVisible(false);
        navigation.dispatch(
            CommonActions.reset({
                index: 0,
                routes: [{ name: 'Login' }],
            })
        );
    };

    const primerNombre = localUser?.nombre ? localUser.nombre : 'Usuario';

    // Toggle slider position
    const toggleTranslateX = toggleAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [2, 24],
    });

    const toggleTrackBg = toggleAnim.interpolate({
        inputRange: [0, 1],
        outputRange: ['#E2E8F0', '#3B82F6'],
    });

    return (
        <View style={styles.outerContainer}>
            <View style={styles.headerContainer}>
                {/* Logo Corpoelec */}
                <TouchableOpacity
                    style={styles.logoContainer}
                    onPress={() => navigation.navigate('Home')}
                    activeOpacity={0.7}
                >
                    <Image
                        source={require('../../assets/letras_corpoelec.webp')}
                        style={[
                            styles.logo,
                            isDark && { shadowColor: '#FFF', shadowOpacity: 0.6, shadowRadius: 10 }
                        ]}
                        resizeMode="contain"
                    />
                </TouchableOpacity>

                <View style={styles.rightSection}>

                    {/* Botón de Notificaciones */}
                    <TouchableOpacity
                        style={[styles.navButton, { backgroundColor: colors.navButton, borderColor: colors.navButtonBorder }]}
                        onPress={() => {
                            setNotificationsVisible(true);
                            clearUnread();
                        }}
                    >
                        <View style={styles.iconContainer}>
                            <Ionicons name="notifications-outline" size={24} color={colors.primary} />
                            {unreadCount > 0 && (
                                <View style={styles.badge}>
                                    <Text style={styles.badgeText}>{unreadCount}</Text>
                                </View>
                            )}
                        </View>
                    </TouchableOpacity>

                    {/* Usuario y Menú */}
                    <TouchableOpacity
                        style={[styles.userButton, { backgroundColor: colors.userButton, borderColor: colors.userButtonBorder }]}
                        onPress={() => setMenuVisible(true)}
                    >
                        <View style={styles.userInfo}>
                            <Text style={[styles.userName, { color: colors.text }]} numberOfLines={1}>{primerNombre}</Text>
                            <Text style={[styles.userRole, { color: colors.textSecondary }]}>{localUser?.rol === 'admin' ? 'Administrador' : 'Personal'}</Text>
                        </View>
                        <View style={[styles.avatarContainer, { borderColor: colors.avatarBorder }]}>
                            <Image
                                key={`${localUser?.id}-${localUser?.foto}-${localUser?.fechaActualizado}`}
                                source={localUser?.foto && !imgError
                                    ? { uri: resolveLocalUri(localUser.foto, localUser.fechaActualizado) }
                                    : require('../../assets/user.png')}
                                style={styles.avatar}
                                onError={() => setImgError(true)}
                            />
                        </View>
                    </TouchableOpacity>
                </View>
            </View>

            {/* Modal de menú rápido */}
            <Modal
                visible={menuVisible}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setMenuVisible(false)}
            >
                <TouchableOpacity
                    style={styles.modalOverlay}
                    activeOpacity={1}
                    onPress={() => setMenuVisible(false)}
                >
                    <View style={[styles.menuCard, { backgroundColor: colors.menuCard }]}>
                        {/* Puntita / Flecha */}
                        <View style={[styles.menuArrow, { backgroundColor: colors.menuArrow }]} />

                        <View style={styles.menuHeader}>
                            <Text style={[styles.menuTitle, { color: colors.text }]}>{localUser?.nombre} {localUser?.apellido}</Text>
                            <Text style={[styles.menuSubtitle, { color: colors.textSecondary }]}>@{localUser?.usuario}</Text>
                        </View>
                        <View style={[styles.divider, { backgroundColor: colors.divider }]} />

                        {/* ── Toggle Modo Oscuro ── */}
                        <TouchableOpacity
                            style={styles.menuOption}
                            onPress={toggleTheme}
                            activeOpacity={0.7}
                        >
                            <Ionicons
                                name={isDark ? 'moon' : 'sunny-outline'}
                                size={20}
                                color={isDark ? '#FBBF24' : '#F59E0B'}
                            />
                            <Text style={[styles.menuOptionText, { color: colors.text, flex: 1 }]}>
                                {isDark ? 'Modo Oscuro' : 'Modo Claro'}
                            </Text>
                            {/* Toggle Switch */}
                            <Animated.View style={[styles.toggleTrack, { backgroundColor: toggleTrackBg }]}>
                                <Animated.View style={[styles.toggleThumb, { transform: [{ translateX: toggleTranslateX }] }]}>
                                    <Ionicons
                                        name={isDark ? 'moon' : 'sunny'}
                                        size={12}
                                        color={isDark ? '#1E293B' : '#F59E0B'}
                                    />
                                </Animated.View>
                            </Animated.View>
                        </TouchableOpacity>

                        <View style={[styles.divider, { backgroundColor: colors.divider }]} />

                        <TouchableOpacity style={styles.menuOption} onPress={() => { setMenuVisible(false); navigation.navigate('GestionUsuario', { user: localUser }); }}>
                            <Ionicons name="person-outline" size={20} color={colors.primary} />
                            <Text style={[styles.menuOptionText, { color: colors.primary }]}>Gestionar Mi Perfil</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.menuOption} onPress={() => { setMenuVisible(false); setLogoutConfirmVisible(true); }}>
                            <Ionicons name="log-out-outline" size={20} color="#E53E3E" />
                            <Text style={[styles.menuOptionText, { color: '#E53E3E' }]}>Cerrar Sesión</Text>
                        </TouchableOpacity>
                    </View>
                </TouchableOpacity>
            </Modal>

            {/* Modal de Notificaciones */}
            <Modal
                visible={notificationsVisible}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setNotificationsVisible(false)}
            >
                <TouchableOpacity
                    style={styles.modalOverlayNotis}
                    activeOpacity={1}
                    onPress={() => setNotificationsVisible(false)}
                >
                    <View style={[styles.notisCard, { backgroundColor: colors.notisCard }]}>
                        <View style={[styles.notisArrow, { backgroundColor: colors.notisArrow }]} />

                        <View style={styles.notisHeader}>
                            <View>
                                <Text style={[styles.menuTitle, { color: colors.text }]}>Notificaciones</Text>
                                <Text style={[styles.menuSubtitle, { color: colors.textSecondary }]}>Actividad reciente</Text>
                            </View>
                            <TouchableOpacity 
                                onPress={clearAll}
                                style={styles.trashCircle}
                            >
                                <Ionicons name="trash-outline" size={18} color="#E53E3E" />
                            </TouchableOpacity>
                        </View>
                        <View style={[styles.divider, { backgroundColor: colors.divider }]} />

                        <ScrollView style={{ maxHeight: 400 }}>
                            {Object.entries(getGroupedNotifications()).map(([dateLabel, items]) => (
                                <View key={dateLabel}>
                                    <Text style={[styles.dateLabel, { color: colors.textTertiary }]}>{dateLabel}</Text>
                                    {items.map((noti) => (
                                        <TouchableOpacity
                                            key={noti.id}
                                            style={[styles.notiItem, { borderBottomColor: colors.notiItemBorder }]}
                                            onPress={() => handleNotificationPress(noti)}
                                        >
                                            <View style={[styles.notiIcon, { backgroundColor: colors.notiIconBg }]}>
                                                <Ionicons name="add-circle" size={20} color="#38A169" />
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                <Text style={[styles.notiText, { color: colors.text }]}>{noti.mensaje}</Text>
                                                <Text style={[styles.notiTime, { color: colors.textTertiary }]}>
                                                    {new Date(noti.date).toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' })}
                                                </Text>
                                            </View>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            ))}
                            {Object.keys(getGroupedNotifications()).length === 0 && (
                                <Text style={[styles.noNotisText, { color: colors.textTertiary }]}>No hay novedades</Text>
                            )}
                        </ScrollView>
                    </View>
                </TouchableOpacity>
            </Modal>

            <ConfirmModal
                visible={logoutConfirmVisible}
                onClose={() => setLogoutConfirmVisible(false)}
                onConfirm={handleLogout}
                title="Cerrar Sesión"
                message="¿Seguro que deseas salir?"
                type="danger"
                icon="log-out-outline"
                confirmText="Salir"
            />
        </View>
    );
}

const styles = StyleSheet.create({
    outerContainer: {
        zIndex: 100,
        backgroundColor: 'transparent',
    },
    headerContainer: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingLeft: 12,
        paddingRight: 5,
        paddingTop: Platform.OS === 'ios' ? 10 : 15,
        paddingBottom: 4,
    },
    logoContainer: {
        width: 120,
        height: 35,
        justifyContent: 'center',
    },
    logo: {
        width: '100%',
        height: '100%',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.9,
        shadowRadius: 6,
    },
    rightSection: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    navButton: {
        width: 40,
        height: 40,
        borderRadius: 20,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 0.5,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
        elevation: 3,
    },
    iconContainer: {
        width: 24,
        height: 24,
        justifyContent: 'center',
        alignItems: 'center',
    },
    badge: {
        position: 'absolute',
        top: -4,
        right: -4,
        backgroundColor: '#E53E3E',
        borderRadius: 9,
        minWidth: 18,
        height: 18,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 2,
        borderColor: '#FFFFFF',
    },
    badgeText: {
        color: 'white',
        fontSize: 10,
        fontWeight: 'bold',
        textAlign: 'center',
    },
    userButton: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 2,
        paddingHorizontal: 10,
        borderRadius: 25,
        borderWidth: 0.5,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
        elevation: 3,
    },
    userInfo: {
        alignItems: 'flex-end',
    },
    userName: {
        fontSize: 14,
        fontWeight: 'bold',
    },
    userRole: {
        fontSize: 9,
    },
    avatarContainer: {
        width: 34,
        height: 34,
        borderRadius: 17,
        overflow: 'hidden',
        borderWidth: 0.5,
    },
    avatar: {
        width: '100%',
        height: '100%',
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.3)',
        justifyContent: 'flex-start',
        alignItems: 'flex-end',
        paddingTop: Platform.OS === 'ios' ? 55 : 70,
        paddingRight: 20,
    },
    modalOverlayNotis: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.4)',
        justifyContent: 'flex-start',
        alignItems: 'flex-end',
        paddingTop: Platform.OS === 'ios' ? 70 : 65,
        paddingRight: 20,
    },
    menuCard: {
        borderRadius: 20,
        padding: 15,
        width: 240,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.1,
        shadowRadius: 10,
        elevation: 10,
        position: 'relative',
    },
    menuArrow: {
        position: 'absolute',
        top: -6,
        right: 28,
        width: 14,
        height: 14,
        transform: [{ rotate: '45deg' }],
        zIndex: -1,
    },
    notisCard: {
        borderRadius: 20,
        padding: 12,
        width: 280,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.1,
        shadowRadius: 10,
        elevation: 10,
        position: 'relative',
    },
    notisHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 4,
    },
    trashCircle: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: 'rgba(229, 62, 62, 0.1)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    dateLabel: {
        fontSize: 10,
        fontWeight: 'bold',
        textTransform: 'uppercase',
        marginTop: 10,
        marginBottom: 5,
        marginLeft: 5,
    },
    notiTime: {
        fontSize: 10,
        marginTop: 2,
    },
    notisArrow: {
        position: 'absolute',
        top: -6,
        right: 150,
        width: 14,
        height: 14,
        transform: [{ rotate: '45deg' }],
        zIndex: -1,
    },
    notiItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 8,
        borderBottomWidth: 0.3,
    },
    notiIcon: {
        width: 32,
        height: 32,
        borderRadius: 16,
        justifyContent: 'center',
        alignItems: 'center',
    },
    notiText: {
        flex: 1,
        fontSize: 13,
        fontWeight: '500',
    },
    noNotisText: {
        textAlign: 'center',
        fontSize: 14,
        marginVertical: 10,
    },
    menuHeader: {
        marginBottom: 4,
    },
    menuTitle: {
        fontSize: 14,
        fontWeight: 'bold',
    },
    menuSubtitle: {
        fontSize: 12,
    },
    divider: {
        height: 1,
        marginVertical: 6,
    },
    menuOption: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 8,
    },
    menuOptionText: {
        fontSize: 14,
        fontWeight: '600',
    },
    // ── Toggle Switch ──
    toggleTrack: {
        width: 46,
        height: 24,
        borderRadius: 12,
        justifyContent: 'center',
    },
    toggleThumb: {
        width: 20,
        height: 20,
        borderRadius: 10,
        backgroundColor: '#FFFFFF',
        justifyContent: 'center',
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.2,
        shadowRadius: 2,
        elevation: 2,
    },
});
