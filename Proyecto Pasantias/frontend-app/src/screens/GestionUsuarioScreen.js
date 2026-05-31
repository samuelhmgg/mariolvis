import React, { useState, useCallback, useEffect } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, Platform, Alert, Image, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from '@react-navigation/native';
import { getAllUsers, updateUserRole, toggleUserActive, getUserById, deleteUser, getUserByCedula } from '../services/userService';
import { getUsersWithStats, getMeWithStats } from '../services/userApiService';
import { syncUsuariosFromServer, toggleUserOnServer, changeRoleOnServer, migrateLocalUsersToServer } from '../services/userApiService';
import { checkServerConnectivity } from '../config/api';
import EditUserModal from '../components/EditUserModal';
import ConfirmModal from '../components/ConfirmModal';
import GlobalHeader from '../components/GlobalHeader';
import SuccessOverlay from '../components/SuccessOverlay';
import { resolveLocalUri, formatCedula, formatTelefono, formatDate } from '../utils/passwordUtils';
import EventBus, { EVENTS } from '../utils/eventBus';
import { useTheme } from '../context/ThemeContext';

/**
 * Pantalla de Gestión de Usuarios y Perfil Móvil.
 * Expone la interfaz jerárquica: los usuarios estándar solo visualizan/cargan datos,
 * mientras que los administradores acceden al panel completo de CRUD (Cambio de roles, baja de usuarios).
 */

export default function GestionUsuarioScreen({ route, navigation }) {
    const insets = useSafeAreaInsets();
    const initialUser = route.params?.user || {};
    const [currentUser, setCurrentUser] = useState(initialUser);
    const { colors, isDark } = useTheme();
    const isAdmin = currentUser.rol === 'admin';
    const [users, setUsers] = useState([]);
    const [editModalVisible, setEditModalVisible] = useState(false);
    const [editingUser, setEditingUser] = useState(null);
    const [editingSelf, setEditingSelf] = useState(false);
    const [imgError, setImgError] = useState(false);
    const [imgErrors, setImgErrors] = useState({});
    const [showSuccess, setShowSuccess] = useState(false);
    const [successMsg, setSuccessMsg] = useState('');
    const [isSyncing, setIsSyncing] = useState(false);
    const [isOnline, setIsOnline] = useState(false);
    const [activeUserList, setActiveUserList] = useState(null); // Cedula del usuario desplegado


    // Estados para modales de confirmación
    const [confirmVisible, setConfirmVisible] = useState(false);
    const [confirmConfig, setConfirmConfig] = useState({
        title: '',
        message: '',
        icon: '',
        type: 'primary',
        singleButton: false,
        action: () => { }
    });

    // Recargar datos cada vez que la pantalla tiene foco
    const loadUsers = async () => {
        const online = await checkServerConnectivity();
        setIsOnline(online);

        if (isAdmin) {
            if (online) {
                // Admin: cargar lista de usuarios Y los propios stats en paralelo
                const [usersResult, meResult] = await Promise.allSettled([
                    getUsersWithStats(),
                    getMeWithStats()
                ]);

                // Lista de otros usuarios
                if (usersResult.status === 'fulfilled') {
                    const usuarios = usersResult.value.usuarios || [];
                    setUsers(usuarios.filter(u => u.cedula !== currentUser.cedula));
                } else {
                    console.warn('[GestionUsuario] Error al obtener usuarios con stats:', usersResult.reason?.message);
                    const allUsers = getAllUsers();
                    setUsers(allUsers.filter(u => u.cedula !== currentUser.cedula));
                }

                // Stats propios del admin (equiposCreados, nomenclaturas)
                if (meResult.status === 'fulfilled' && meResult.value?.ok && meResult.value?.usuario) {
                    setCurrentUser(meResult.value.usuario);
                    setImgError(false);
                    setImgErrors({});
                    return;
                } else {
                    console.warn('[GestionUsuario] No se pudieron obtener stats del admin:', meResult.reason?.message);
                }
            } else {
                // Modo offline: cargar directamente del almacenamiento local sin esperar el timeout
                const allUsers = getAllUsers();
                setUsers(allUsers.filter(u => u.cedula !== currentUser.cedula));
            }
        } else if (online) {
            try {
                const data = await getMeWithStats();
                if (data.ok && data.usuario) {
                    setCurrentUser(data.usuario);
                    setImgError(false);
                    setImgErrors({});
                    return;
                }
            } catch (e) {
                console.warn('[GestionUsuario] Error al obtener me stats:', e.message);
            }
        }

        // Fallback or Local Refresh
        const refreshed = currentUser.cedula
            ? getUserByCedula(currentUser.cedula)
            : currentUser.id ? getUserById(currentUser.id) : null;
        if (refreshed) {
            setCurrentUser(refreshed);
            setImgError(false);
        }
        setImgErrors({});
    };


    useFocusEffect(
        useCallback(() => {
            loadUsers();
        }, [isAdmin])
    );

    // Escuchar actualizaciones de perfil en tiempo real
    useEffect(() => {
        const listener = EventBus.addListener(EVENTS.USER_UPDATED, (updatedUser) => {
            // Usar cedula como clave de matching (disponible en MongoDB y SQLite)
            if (updatedUser && updatedUser.cedula && updatedUser.cedula === currentUser.cedula) {
                console.log('[GestionUsuario] USER_UPDATED recibido, foto:', updatedUser.foto);
                setCurrentUser({ ...updatedUser });
                setImgError(false);
            }
        });
        return () => listener.remove();
    }, [currentUser.cedula]);

    // Abrir modal para editar perfil propio
    const handleEditSelf = () => {
        setEditingUser(currentUser);
        setEditingSelf(true);
        setEditModalVisible(true);
    };

    // Abrir modal para editar otro usuario (admin)
    const handleEditOther = (user) => {
        setEditingUser(user);
        setEditingSelf(false);
        setEditModalVisible(true);
    };

    // Cambiar rol — sincroniza con el servidor si hay conexión
    const handleToggleRole = (user) => {
        if (user.id === currentUser.id) {
            setConfirmConfig({
                title: 'Aviso',
                message: 'No puedes cambiar tu propio rol.',
                icon: 'warning-outline',
                type: 'warning',
                singleButton: true,
                action: () => { }
            });
            setConfirmVisible(true);
            return;
        }
        const nuevoRol = user.rol === 'admin' ? 'estandar' : 'admin';
        setConfirmConfig({
            title: 'Cambiar Rol',
            message: `¿Deseas cambiar el rol de ${user.nombre} ${user.apellido} a "${nuevoRol === 'admin' ? 'Administrador' : 'Estandar'}"?${isOnline ? '' : '\n\n⚠️ Sin conexión: el cambio será solo local.'
                }`,
            icon: 'shield-outline',
            type: 'primary',
            action: async () => {
                setConfirmVisible(false);
                // Intentar en el servidor si hay conexión
                if (isOnline && user.cedula) {
                    await changeRoleOnServer(user.cedula, nuevoRol);
                }
                // Actualizar SQLite local
                updateUserRole(user.id, nuevoRol);
                setSuccessMsg(`Rol actualizado a ${nuevoRol === 'admin' ? 'Admin' : 'Estándar'}`);
                setShowSuccess(true);
                loadUsers();
            }
        });
        setConfirmVisible(true);
    };

    // Habilitar/deshabilitar — Baja Inmediata Global si hay conexión
    const handleToggleActive = (user) => {
        if (user.id === currentUser.id) {
            setConfirmConfig({
                title: 'Aviso',
                message: 'No puedes deshabilitarte a ti mismo.',
                icon: 'warning-outline',
                type: 'warning',
                singleButton: true,
                action: () => { }
            });
            setConfirmVisible(true);
            return;
        }
        const nuevoEstado = !user.activo;
        setConfirmConfig({
            title: nuevoEstado ? 'Habilitar Usuario' : 'Deshabilitar Usuario',
            message: `¿Estás seguro que deseas ${nuevoEstado ? 'habilitar' : 'deshabilitar'} el acceso a ${user.nombre} ${user.apellido}?${isOnline && !nuevoEstado ? '\n\n🛡️ La baja será efectiva en todos los dispositivos.' : ''
                }`,
            icon: nuevoEstado ? 'checkmark-circle-outline' : 'close-circle-outline',
            type: nuevoEstado ? 'primary' : 'danger',
            action: async () => {
                setConfirmVisible(false);
                // Baja inmediata en el servidor si hay conexión
                if (isOnline && user.cedula) {
                    await toggleUserOnServer(user.cedula, nuevoEstado);
                }
                // Actualizar SQLite local
                toggleUserActive(user.id, nuevoEstado);
                setSuccessMsg(nuevoEstado ? 'Usuario habilitado' : 'Usuario inhabilitado');
                setShowSuccess(true);
                loadUsers();
            }
        });
        setConfirmVisible(true);
    };

    // Eliminar usuario
    const handleDeleteUser = (user) => {
        if (user.id === currentUser.id) {
            setConfirmConfig({
                title: 'Aviso',
                message: 'No puedes eliminar tu propia cuenta.',
                icon: 'warning-outline',
                type: 'warning',
                singleButton: true,
                action: () => { }
            });
            setConfirmVisible(true);
            return;
        }
        setConfirmConfig({
            title: 'Eliminar Usuario',
            message: `¿Estás seguro de que deseas eliminar a ${user.nombre} ${user.apellido}? Esta acción no se puede deshacer y borrará permanentemente sus datos corporativos.`,
            icon: 'trash-outline',
            type: 'danger',
            action: () => {
                setConfirmVisible(false);
                try {
                    deleteUser(user.id);
                    setSuccessMsg('Usuario eliminado correctamente');
                    setShowSuccess(true);
                    loadUsers();
                } catch (e) {
                    setConfirmConfig({
                        title: 'Error',
                        message: 'No se pudo eliminar el usuario de la base de datos local.',
                        icon: 'alert-circle-outline',
                        type: 'danger',
                        singleButton: true,
                        action: () => { setConfirmVisible(false); }
                    });
                    setConfirmVisible(true);
                }
            }
        });
        setConfirmVisible(true);
    };

    // Sincronizar usuarios desde el servidor al SQLite local
    const handleSyncUsuarios = async () => {
        if (!isOnline) {
            setConfirmConfig({ title: 'Sin Conexión', message: 'Necesitas estar conectado al servidor para sincronizar.', icon: 'wifi-outline', type: 'warning', singleButton: true, action: () => { setConfirmVisible(false); } });
            setConfirmVisible(true);
            return;
        }
        setIsSyncing(true);
        try {
            const result = await syncUsuariosFromServer();
            loadUsers();
            setSuccessMsg(`${result.sincronizados} usuarios sincronizados`);
            setShowSuccess(true);
        } catch (e) {
            setConfirmConfig({ title: 'Error de Sincronización', message: e.message, icon: 'alert-circle-outline', type: 'danger', singleButton: true, action: () => { setConfirmVisible(false); } });
            setConfirmVisible(true);
        } finally {
            setIsSyncing(false);
        }
    };

    // Migración única: exportar usuarios locales al servidor
    const handleMigrateUsers = () => {
        setConfirmConfig({
            title: 'Migrar Usuarios',
            message: 'Esto subirá los usuarios locales de este dispositivo al servidor central.\n\nLos usuarios que ya existan en el servidor serán omitidos.\n¿Continuar?',
            icon: 'cloud-upload-outline',
            type: 'primary',
            action: async () => {
                setConfirmVisible(false);
                setIsSyncing(true);
                try {
                    const result = await migrateLocalUsersToServer();
                    setSuccessMsg(`✅ ${result.migrados} migrados, ${result.omitidos} ya existían`);
                    setShowSuccess(true);
                } catch (e) {
                    setConfirmConfig({ title: 'Error', message: e.message, icon: 'alert-circle-outline', type: 'danger', singleButton: true, action: () => { setConfirmVisible(false); } });
                    setConfirmVisible(true);
                } finally {
                    setIsSyncing(false);
                }
            }
        });
        setConfirmVisible(true);
    };


    // Lista de otros usuarios (sin incluirte a ti que estás arriba)
    const otherUsers = users;

    //---------------------------------------------------------------------------------------------------
    // Contenido del perfil (Diseño centrado para usuario estándar)
    const renderMyProfileCard = () => (
        <View style={[styles.myProfileSection, { backgroundColor: colors.equipoCardBg, shadowColor: isDark ? '#000' : '#0055A0', borderColor: colors.border }]}>
            <View style={styles.profileHeader}>
                <View style={[styles.photoContainer, { borderColor: isDark ? colors.surfaceTertiary : '#EEF2FF' }]}>
                    <Image
                        key={`${currentUser.id}-${currentUser.foto}-${currentUser.fechaActualizado}`}
                        source={currentUser.foto && !imgError
                            ? { uri: resolveLocalUri(currentUser.foto, currentUser.fechaActualizado) }
                            : require('../../assets/user.png')}
                        style={styles.profilePhoto}

                        onError={() => setImgError(true)}
                    />
                </View>

                <View style={styles.profileMainInfo}>
                    <Text style={[styles.profileName, { color: colors.text }]}>{currentUser.nombre} {currentUser.apellido}</Text>
                    <View style={styles.roleBadgeContainer}>
                        <View style={[styles.roleBadge, { backgroundColor: currentUser.rol === 'admin' ? (isDark ? 'rgba(34, 84, 61, 0.2)' : '#C6F6D5') : (isDark ? 'rgba(43, 108, 176, 0.2)' : '#EBF8FF') }]}>
                            <Ionicons
                                name={currentUser.rol === 'admin' ? "shield-checkmark" : "person"}
                                size={12}
                                color={currentUser.rol === 'admin' ? (isDark ? '#48BB78' : '#22543D') : (isDark ? '#63B3ED' : '#2B6CB0')}
                            />
                            <Text style={[styles.roleBadgeText, { color: currentUser.rol === 'admin' ? (isDark ? '#48BB78' : '#22543D') : (isDark ? '#63B3ED' : '#2B6CB0') }]}>
                                {currentUser.rol === 'admin' ? 'Administrador' : 'Personal'}
                            </Text>
                        </View>
                    </View>
                </View>
            </View>

            {/* Inputs de Visualización (Diseño del mockup) */}
            <View style={[styles.profileDetailsGrid, { backgroundColor: isDark ? colors.surfaceSecondary : '#F7FAFC' }]}>
                {isAdmin ? (
                    <>
                        <View style={styles.detailItem}>
                            <Text style={[styles.detailLabel, { color: colors.textTertiary }]}>Usuario</Text>
                            <Text style={[styles.detailValue, { color: colors.primary }]}>@{currentUser.usuario}</Text>
                        </View>
                        <View style={styles.detailItem}>
                            <Text style={[styles.detailLabel, { color: colors.textTertiary }]}>Cédula</Text>
                            <Text style={[styles.detailValue, { color: colors.textSecondary }]}>{formatCedula(currentUser.cedula)}</Text>
                        </View>
                        <View style={styles.detailItem}>
                            <Text style={[styles.detailLabel, { color: colors.textTertiary }]}>Cargo</Text>
                            <Text style={[styles.detailValue, { color: colors.textSecondary }]}>{currentUser.cargo || 'No asignado'}</Text>
                        </View>
                        <View style={styles.detailItem}>
                            <Text style={[styles.detailLabel, { color: colors.textTertiary }]}>Teléfono</Text>
                            <Text style={[styles.detailValue, { color: colors.textSecondary }]}>{formatTelefono(currentUser.telefono) || 'No registrado'}</Text>
                        </View>
                        <View style={[styles.detailItem, { width: '100%' }]}>
                            <Text style={[styles.detailLabel, { color: colors.textTertiary }]}>Equipos Verificados</Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                <Text style={[styles.detailValue, { color: colors.textSecondary, fontWeight: 'bold' }]}>
                                    {currentUser.equiposCreados || 0} Verificados
                                </Text>
                            </View>
                        </View>
                    </>
                ) : (
                    <>
                        <View style={styles.detailItem}>
                            <Text style={[styles.detailLabel, { color: colors.textTertiary }]}>Usuario</Text>
                            <Text style={[styles.detailValue, { color: colors.primary }]}>@{currentUser.usuario}</Text>
                        </View>
                        <View style={styles.detailItem}>
                            <Text style={[styles.detailLabel, { color: colors.textTertiary }]}>Cédula</Text>
                            <Text style={[styles.detailValue, { color: colors.textSecondary }]}>{formatCedula(currentUser.cedula)}</Text>
                        </View>
                        <View style={styles.detailItem}>
                            <Text style={[styles.detailLabel, { color: colors.textTertiary }]}>Cargo Oficial</Text>
                            <Text style={[styles.detailValue, { color: colors.textSecondary }]}>{currentUser.cargo || 'No asignado'}</Text>
                        </View>
                        <View style={styles.detailItem}>
                            <Text style={[styles.detailLabel, { color: colors.textTertiary }]}>Registro</Text>
                            <Text style={[styles.detailValue, { color: colors.textTertiary }]}>{formatDate(currentUser.fechaCreado)}</Text>
                        </View>
                        <View style={styles.detailItem}>
                            <Text style={[styles.detailLabel, { color: colors.textTertiary }]}>Teléfono</Text>
                            <Text style={[styles.detailValue, { color: colors.textSecondary }]}>{formatTelefono(currentUser.telefono) || 'No registrado'}</Text>
                        </View>
                        <View style={styles.detailItem}>
                            <Text style={[styles.detailLabel, { color: colors.textTertiary }]}>Registro</Text>
                            <Text style={[styles.detailValue, { color: colors.textTertiary }]}>{formatDate(currentUser.fechaCreado)}</Text>
                        </View>
                        <View style={[styles.detailItem, { width: '100%', borderTopWidth: 0.3, borderTopColor: colors.border, marginTop: 5, paddingTop: 8 }]}>
                            <Text style={[styles.detailLabel, { color: colors.textTertiary }]}>Equipos Verificados</Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                <Text style={[styles.detailValue, { color: colors.textSecondary, fontWeight: 'bold' }]}>
                                    {currentUser.equiposCreados || 0} Verificados
                                </Text>
                            </View>
                        </View>
                    </>
                )}
            </View>
            


            <TouchableOpacity
                style={[isAdmin ? styles.editProfileActionBtn : styles.standardEditBtn, { backgroundColor: colors.primary }]}
                onPress={handleEditSelf}
            >
                <Text style={isAdmin ? styles.editProfileActionText : styles.standardEditBtnText}>
                    {isAdmin ? 'Editar' : 'Editar'}
                </Text>
                <Ionicons
                    name={isAdmin ? "create-outline" : "arrow-forward"}
                    size={isAdmin ? 18 : 20}
                    color="white"
                />
            </TouchableOpacity>
        </View>
    );

    // Tarjeta de otro usuario (admin)
    const renderUserCard = ({ item }) => (
        <TouchableOpacity
            style={[styles.userCard, { backgroundColor: colors.equipoCardBg, borderColor: colors.border }, !item.activo && styles.userCardDisabled]}
            onPress={() => handleEditOther(item)}
            activeOpacity={0.7}
        >
            <View style={styles.userCardHeader}>
                <View style={[styles.userAvatar, { backgroundColor: isDark ? colors.surfaceSecondary : '#EEF2FF' }]}>
                    <Image
                        key={item.foto || 'default'}
                        source={item.foto && !imgErrors[item.id]
                            ? { uri: resolveLocalUri(item.foto, item.fechaActualizado) }
                            : require('../../assets/user.png')}

                        style={styles.userAvatarPhoto}
                        onError={() => setImgErrors(prev => ({ ...prev, [item.id]: true }))}
                    />
                </View>
                <View style={styles.userInfo}>
                    <Text style={[styles.userNameText, { color: colors.text }]} numberOfLines={1}>{item.nombre} {item.apellido}</Text>
                    <Text style={[styles.userUsuario, { color: colors.textSecondary }]}>Usuario: @{item.usuario}</Text>
                    <Text style={[styles.userCargo, { color: colors.textTertiary }]}>Cargo: {item.cargo}</Text>
                    {item.telefono && (
                        <Text style={[styles.userCargo, { color: colors.textTertiary }]}>Tel: {formatTelefono(item.telefono)}</Text>
                    )}
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.textTertiary} />
            </View>

            {/* Badges */}
            <View style={styles.badgeRow}>
                <View style={[styles.badge, { backgroundColor: item.rol === 'admin' ? (isDark ? 'rgba(34, 84, 61, 0.2)' : '#C6F6D5') : (isDark ? colors.surfaceSecondary : '#EDF2F7') }]}>
                    <Ionicons name={item.rol === 'admin' ? 'shield-checkmark' : 'person'} size={13} color={item.rol === 'admin' ? (isDark ? '#48BB78' : '#22543D') : (isDark ? colors.textSecondary : '#4A5568')} />
                    <Text style={[styles.badgeText, { color: item.rol === 'admin' ? (isDark ? '#48BB78' : '#22543D') : (isDark ? colors.textSecondary : '#4A5568') }]}>
                        {item.rol === 'admin' ? 'Admin' : 'Estandar'}
                    </Text>
                </View>

                <View 
                    style={[styles.badge, { backgroundColor: isDark ? 'rgba(66, 153, 225, 0.2)' : '#EBF8FF' }]}
                >
                    <Ionicons name="hardware-chip-outline" size={13} color={isDark ? '#4299E1' : '#2B6CB0'} />
                    <Text style={[styles.badgeText, { color: isDark ? '#4299E1' : '#2B6CB0', fontWeight: 'bold' }]}> 
                        {item.equiposCreados || 0} {item.equiposCreados === 1 ? 'equipo' : 'equipos'}
                    </Text>
                </View>
                <View style={[styles.badge, { backgroundColor: !!item.activo ? (isDark ? 'rgba(49, 130, 206, 0.2)' : '#BEE3F8') : (isDark ? 'rgba(229, 62, 62, 0.2)' : '#FED7D7') }]}>
                    {!!item.activo && item.debeCambiarPass === 1 && (
                        <Ionicons name="warning" size={12} color={isDark ? '#ECC94B' : '#856404'} style={{ marginRight: 2 }} />
                    )}
                    <View style={[styles.statusDot, { backgroundColor: !!item.activo ? (item.debeCambiarPass === 1 ? (isDark ? '#ECC94B' : '#CD7F32') : (isDark ? '#3182CE' : '#3182CE')) : '#E53E3E' }]} />
                    <Text style={[styles.badgeText, { color: !!item.activo ? (item.debeCambiarPass === 1 ? (isDark ? '#ECC94B' : '#856404') : (isDark ? '#63B3ED' : '#2A4365')) : (isDark ? '#FEB2B2' : '#742A2A') }]}>
                        {!!item.activo ? (item.debeCambiarPass === 1 ? 'Sin Activar' : 'Activo') : 'Inhabilitado'}
                    </Text>
                </View>
            </View>



            {/* Acciones rápidas */}
            <View style={styles.actionRow}>
                <TouchableOpacity style={[styles.actionBtn, styles.actionRoleBtn, { backgroundColor: isDark ? colors.surfaceSecondary : '#EEF2FF' }]} onPress={() => handleToggleRole(item)}>
                    <Ionicons name="swap-horizontal" size={15} color={isDark ? colors.primary : '#0055A0'} />
                    <Text style={[styles.actionRoleBtnText, { color: isDark ? "#FFFFFF" : '#0055A0' }]}>Rol</Text>
                </TouchableOpacity>
                <TouchableOpacity
                    style={[styles.actionBtn, item.activo ? (isDark ? { backgroundColor: 'rgba(229, 62, 62, 0.1)' } : styles.actionDisableBtn) : (isDark ? { backgroundColor: 'rgba(56, 161, 105, 0.1)' } : styles.actionEnableBtn)]}
                    onPress={() => handleToggleActive(item)}
                >
                    <Ionicons
                        name={item.activo ? 'close-circle-outline' : 'checkmark-circle-outline'}
                        size={15}
                        color={item.activo ? '#E53E3E' : '#38A169'}
                    />
                    <Text style={[styles.actionBtnText, { color: item.activo ? '#E53E3E' : '#38A169' }]}>
                        {item.activo ? 'Deshab.' : 'Hab.'}
                    </Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.actionBtn, styles.actionDeleteBtn, { backgroundColor: isDark ? 'rgba(229, 62, 62, 0.1)' : '#FFF5F5', borderLeftColor: colors.border }]} onPress={() => handleDeleteUser(item)}>
                    <Ionicons name="trash-outline" size={15} color="#E53E3E" />
                    <Text style={[styles.actionBtnText, { color: '#E53E3E' }]}>Borrar</Text>
                </TouchableOpacity>
            </View>
        </TouchableOpacity>
    );

    return (
        <LinearGradient colors={colors.gradientColors3} style={styles.container}>
            <StatusBar style={colors.statusBarStyle} />
            <SafeAreaView style={styles.safeArea}>
                <>
                    <GlobalHeader user={currentUser} />

                    {/* Perfil del usuario */}
                    <View style={styles.mainContainer}>
                        {isAdmin ? (
                            <ScrollView
                                showsVerticalScrollIndicator={false}
                                contentContainerStyle={{ 
                                    flexGrow: 1, 
                                    paddingBottom: 100 + (insets.bottom > 20 ? insets.bottom : 20) 
                                }}
                                nestedScrollEnabled={true}
                            >
                                {renderMyProfileCard()}

                                {/* === SECCIÓN INFERIOR: Gestión de Otros Usuarios (solo admin) === */}
                                <View style={styles.usersHeader}>
                                    <View>
                                        <Text style={[styles.usersHeaderTitle, { color: colors.text }]}>Gestión de Usuarios</Text>
                                        <Text style={[styles.usersHeaderSub, { color: colors.textSecondary }]}>{otherUsers.length} registrados</Text>
                                    </View>
                                    <View style={styles.headerActions}>
                                        {/* Botón Nuevo Usuario */}
                                        <TouchableOpacity style={[styles.addButton, { backgroundColor: colors.primary }]} onPress={() => navigation.navigate('Register')}>
                                            <Ionicons name="person-add" size={20} color="white" />
                                            <Text style={styles.addButtonText}>Nuevo</Text>
                                        </TouchableOpacity>
                                    </View>

                                </View>

                                <View style={styles.listContent}>
                                    {otherUsers.length > 0 ? (
                                        otherUsers.map(item => (
                                            <View key={(item._id || item.id || Math.random()).toString()}>
                                                {renderUserCard({ item })}
                                            </View>
                                        ))
                                    ) : (
                                        <View style={styles.emptyContainer}>
                                            <Ionicons name="people-outline" size={40} color={colors.textTertiary} />
                                            <Text style={[styles.emptyText, { color: colors.textTertiary }]}>No hay otros usuarios registrados</Text>
                                        </View>
                                    )}
                                </View>
                            </ScrollView>
                        ) : (
                            <View style={[styles.centeredContent, { justifyContent: 'flex-start', paddingTop: 0 }]}>
                                <ScrollView
                                    showsVerticalScrollIndicator={false}
                                    contentContainerStyle={{ paddingBottom: 40 + insets.bottom }}
                                >
                                    {renderMyProfileCard()}
                                </ScrollView>
                            </View>
                        )}
                    </View>

                    {/* Modales */}
                    <EditUserModal
                        visible={editModalVisible}
                        onClose={() => { setEditModalVisible(false); setEditingUser(null); }}
                        user={editingUser}
                        onUserUpdated={loadUsers}
                        isSelf={editingSelf}
                        canEditCargo={isAdmin}
                        navigation={navigation}
                    />
                    <ConfirmModal
                        visible={confirmVisible}
                        onClose={() => setConfirmVisible(false)}
                        title={confirmConfig.title}
                        message={confirmConfig.message}
                        icon={confirmConfig.icon}
                        singleButton={confirmConfig.singleButton}
                        onConfirm={confirmConfig.action}
                    />
                    <SuccessOverlay
                        visible={showSuccess}
                        message={successMsg}
                        onClose={() => setShowSuccess(false)}
                    />
                </>
            </SafeAreaView>
        </LinearGradient>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1
    },
    safeArea: {
        flex: 1
    },
    mainContainer: {
        flex: 1,
        paddingTop: 10,
    },
    centeredContent: {
        flex: 1,
        justifyContent: 'center',
        paddingBottom: 20,
    },

    // (Cajón)
    myProfileSection: {
        marginHorizontal: 20,
        marginVertical: 10,
        borderRadius: 24,
        padding: 20,
        elevation: 5,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.1,
        shadowRadius: 10,
        borderWidth: 0.5,
    },
    profileHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 20,
        gap: 15,
    },
    photoContainer: {
        width: 80,
        height: 80,
        borderRadius: 40,
        borderWidth: 3,
    },
    profilePhoto: {
        width: '100%',
        height: '100%',
        borderRadius: 40,
    },

    profileMainInfo: {
        flex: 1,
        gap: 5,
    },
    profileName: {
        fontSize: 18,
        fontWeight: 'bold',
    },
    roleBadgeContainer: {
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
    },
    roleBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 8,
        gap: 4,
    },
    roleBadgeText: {
        fontSize: 11,
        fontWeight: 'bold',
    },

    profileDetailsGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        borderRadius: 10,
        padding: 5,
        marginBottom: 13,
        gap: 2,
    },
    detailItem: {
        width: '48%',
        padding: 5,
    },
    detailLabel: {
        fontSize: 10,
        fontWeight: 'bold',
        marginBottom: 4,
    },
    detailValue: {
        fontSize: 13,
        fontWeight: '600',
    },
    editProfileActionBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 10,
        borderRadius: 13,
        gap: 8,
    },
    editProfileActionText: {
        color: 'white',
        fontWeight: 'bold',
        fontSize: 13,
    },

    // Standard fields
    standardFieldsContainer: { gap: 12, marginBottom: 20 },
    previewGroup: { gap: 6 },
    previewLabel: { fontSize: 12, fontWeight: 'bold' },
    standardInputPreview: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        height: 48,
        borderRadius: 12,
        borderWidth: 0.5,
        gap: 10,
    },
    previewText: { fontSize: 14, fontWeight: '600' },
    standardEditBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 14,
        borderRadius: 14,
        gap: 10,
        elevation: 3,
    },
    standardEditBtnText: { color: 'white', fontWeight: 'bold', fontSize: 15 },

    // Cabecera de la lista de usuarios (Panel Admin)
    usersHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingVertical: 15,
    },
    usersHeaderTitle: {
        fontSize: 17,
        fontWeight: 'bold',
    },
    usersHeaderSub: {
        fontSize: 13,
        marginTop: 2,
    },
    headerActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    syncButton: {
        width: 38,
        height: 38,
        borderRadius: 11,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 0.5,
    },
    addButton: {
        flexDirection: 'row',
        paddingHorizontal: 15,
        height: 40,
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
        elevation: 4,
        gap: 8,
    },
    addButtonText: {
        color: 'white',
        fontWeight: 'bold',
        fontSize: 14,
    },
    listContent: {
        paddingHorizontal: 20,
        paddingBottom: 120,
    },

    // Tarjeta de usuario en la lista
    userCard: {
        borderRadius: 18,
        padding: 16,
        marginBottom: 10,
        elevation: 2,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        borderWidth: 0.5,
    },
    userCardDisabled: { opacity: 0.55 },
    userCardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 10,
    },
    userAvatar: {
        width: 42,
        height: 42,
        borderRadius: 14,
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12,
        overflow: 'hidden',
    },
    userAvatarPhoto: {
        width: 42,
        height: 42,
        borderRadius: 14,
    },

    userInfo: { flex: 1 },
    userNameText: {
        fontSize: 14,
        fontWeight: 'bold',
    },
    userUsuario: {
        fontSize: 12,
    },
    userCargo: {
        fontSize: 11,
        marginTop: 1,
    },

    // Badges de Rol y Estado
    badgeRow: {
        flexDirection: 'row',
        gap: 8,
        marginBottom: 10,
    },
    badge: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 10,
        gap: 5,
    },
    badgeText: { fontSize: 11, fontWeight: '600' },
    statusDot: { width: 6, height: 6, borderRadius: 3 },

    // Botones de Acción (Admin)
    actionRow: { flexDirection: 'row', gap: 8 },
    actionBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 9,
        borderRadius: 11,
        gap: 5,
    },
    actionRoleBtn: {},
    actionRoleBtnText: { fontSize: 12, fontWeight: '600' },
    actionDisableBtn: { backgroundColor: '#FFF5F5' },
    actionEnableBtn: { backgroundColor: '#F0FFF4' },
    actionDeleteBtn: { backgroundColor: '#FFF5F5', borderLeftWidth: 0.3, borderBottomLeftRadius: 10, borderTopLeftRadius: 10 },
    actionBtnText: { fontSize: 11, fontWeight: '600' },

    emptyContainer: { alignItems: 'center', marginTop: 40 },
    emptyText: { marginTop: 10, fontSize: 14, fontWeight: '600' },

    // Lista de nomenclaturas
    nomenclatureList: {
        marginTop: 5,
        marginBottom: 10,
        padding: 12,
        borderRadius: 14,
        borderWidth: 0.5,
        borderColor: 'rgba(0,0,0,0.05)',
    },
    nomenclatureListTitle: {
        fontSize: 11,
        fontWeight: 'bold',
        marginBottom: 8,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
    },
    nomenclatureGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
    },
    nomenclatureTag: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: 8,
        borderWidth: 0.5,
        gap: 5,
    },
    nomenclatureTagText: {
        fontSize: 12,
        fontWeight: '600',
    },
});
