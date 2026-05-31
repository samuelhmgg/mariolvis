import React, { useState, useRef, useCallback, useEffect } from 'react';
import { StyleSheet, Text, View, ScrollView, Platform, Dimensions, Animated, ActivityIndicator, TouchableOpacity, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from '@react-navigation/native';
import { getUserById, getAllUsers, getUserByCedula } from '../services/userService';
import { syncUsuariosFromServer } from '../services/userApiService';
import { getEstadisticas, syncEquiposWithAD, getSyncStatus, syncEquiposLocal } from '../services/equipoApiService';
import EventBus, { EVENTS } from '../utils/eventBus';
import { useTheme } from '../context/ThemeContext';
import { useNotifications } from '../context/NotificationContext';
import { getEstadisticasLocal } from '../services/equipoLocalService';
import GlobalHeader from '../components/GlobalHeader';
import ConfirmModal from '../components/ConfirmModal';
import SuccessOverlay from '../components/SuccessOverlay';
import HelpModal from '../components/HelpModal';
import { API_BASE_URL, networkStatus, checkServerConnectivity } from '../config/api';

/**
 * Pantalla principal (Dashboard) del ecosistema ACRUX.
 * Proporciona un resumen ejecutivo del inventario corporativo mediante widgets dinámicos,
 * gráficos de distribución departamental y herramientas de sincronización en tiempo real.
 */

const { width: SCREEN_W } = Dimensions.get('window');
const isWeb = Platform.OS === 'web';

/** Paleta de colores para la diferenciación visual de departamentos en los gráficos. */
const DEPT_COLORS = [
    '#0055A0', '#2B6CB0', '#38B2AC', '#805AD5',
    '#DD6B20', '#E53E3E', '#38A169', '#D69E2E', '#3182CE'
];

/** Estado inicial vacío para las estadísticas del inventario. */
const EMPTY_STATS = {
    total: 0,
    totalEleval: 0,
    totalCadafe: 0,
    activosOCS: 0,
    añadidosHoy: 0,
    legacy: 0,
    sincronizados: 0,
    dominioMap: {},
    departamentos: [],
};

/**
 * Componente StatCard: Representa un indicador numérico con icono y animación.
 */
const StatCard = ({ icon, color, label, count, anim, onPress, colors, isDark }) => (
    <TouchableOpacity activeOpacity={0.7} onPress={onPress} style={{ flex: 1 }}>
        <Animated.View style={[
            styles.statCard,
            {
                backgroundColor: colors.statCardBg,
                borderColor: colors.border,
                borderTopColor: color,
                transform: [{ scale: anim || 1 }],
                opacity: anim || 1
            }
        ]}>
            <View style={[styles.statIconBox, { backgroundColor: colors.surfaceSecondary }]}>
                <Ionicons name={icon} size={22} color={isDark ? "#FFFFFF" : color} />
            </View>
            <Text style={[styles.statNumber, { color }]}>{count}</Text>
            <Text style={[styles.statLabel, { color: colors.statLabel }]}>{label}</Text>
        </Animated.View>
    </TouchableOpacity>
);

/**
 * Componente DeptoBar: Representa una barra de progreso horizontal para un departamento.
 */
const DeptoBar = ({ nombre, value, maxValue, color, anim, colors }) => {
    const BAR_TRACK_W = Math.min(SCREEN_W - 160, 500);
    const barWidth = anim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, Math.max(8, (value / maxValue) * BAR_TRACK_W)],
    });
    return (
        <View style={styles.barRow}>
            <Text style={[styles.barLabel, { color: colors.barLabel }]} numberOfLines={1}>{nombre}</Text>
            <View style={[styles.barTrack, { backgroundColor: colors.barTrack }]}>
                <Animated.View style={[styles.barFill, { width: barWidth, backgroundColor: color }]} />
            </View>
            <Text style={[styles.barValue, { color: colors.barValue }]}>{value}</Text>
        </View>
    );
};

/**
 * PantallaHomeScreen: Punto de entrada principal tras el login.
 * Gestiona el ciclo de vida de las estadísticas, la conectividad y las animaciones de entrada.
 */
export default function HomeScreen({ navigation, route }) {
    const insets = useSafeAreaInsets();
    const initialUser = route.params?.user || {};
    const [user, setUser] = useState(initialUser);
    const [stats, setStats] = useState(EMPTY_STATS);
    const { colors, isDark } = useTheme();

    /** Redirige a la pantalla de consulta aplicando filtros preestablecidos. */
    const handleNavigateToFilter = (filter) => {
        navigation.navigate('Consultar', {
            filter: {
                ...filter,
                showDuplicados: filter.estandar === 'Duplicados'
            }
        });
    };

    const [lastSync, setLastSync] = useState(null);       
    const [lastLocalSync, setLastLocalSync] = useState(null); 
    const [isSyncing, setIsSyncing] = useState(false);
    const [hasLocalData, setHasLocalData] = useState(false);
    const [isOnline, setIsOnline] = useState(null); 
    const { addNotification } = useNotifications();

    const [confirmModal, setConfirmModal] = useState({ visible: false, title: '', message: '', onConfirm: () => { } });
    const [successMsg, setSuccessMsg] = useState('');
    const [showSuccess, setShowSuccess] = useState(false);
    const [showHelp, setShowHelp] = useState(false);

    const fadeAnim = useRef(new Animated.Value(0)).current;
    const slideAnim = useRef(new Animated.Value(30)).current; 
    const cardAnims = useRef(Array.from({ length: 12 }, () => new Animated.Value(0))).current;
    const barAnims = useRef(Array.from({ length: 100 }, () => new Animated.Value(0))).current;
    const domainAnims = useRef([new Animated.Value(0), new Animated.Value(0)]).current;

    /** Verifica periódicamente la latencia y disponibilidad del backend. */
    const checkOnlineStatus = useCallback(async (showVerificando = false) => {
        if (showVerificando) setIsOnline(null);
        const status = await checkServerConnectivity();
        setIsOnline(status);
    }, []);

    useEffect(() => {
        checkOnlineStatus(true);
        const interval = setInterval(() => checkOnlineStatus(false), 2000);
        return () => clearInterval(interval);
    }, [checkOnlineStatus]);

    /** Escucha el EventBus para actualizar la información del perfil si cambia en otras pantallas. */
    useEffect(() => {
        const listener = EventBus.addListener(EVENTS.USER_UPDATED, (updatedUser) => {
            if (updatedUser && updatedUser.cedula && updatedUser.cedula === user?.cedula) {
                setUser({ ...updatedUser });
            }
        });
        return () => listener.remove();
    }, [user?.cedula]);

    /** Dispara la secuencia de micro-animaciones (Staggered Entry) para los widgets del dashboard. */
    const runAnimations = useCallback((s) => {
        fadeAnim.setValue(0);
        slideAnim.setValue(30);
        cardAnims.forEach(a => a.setValue(0));
        barAnims.forEach(a => a.setValue(0));
        domainAnims.forEach(a => a.setValue(0));

        Animated.parallel([
            Animated.timing(fadeAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
            Animated.timing(slideAnim, { toValue: 0, duration: 600, useNativeDriver: true })
        ]).start();

        if (!s) return;

        Animated.stagger(150,
            cardAnims.map(a =>
                Animated.spring(a, { toValue: 1, friction: 7, tension: 40, useNativeDriver: true })
            )
        ).start();

        if (s.departamentos && s.departamentos.length > 0) {
            const deptCount = s.departamentos.length;
            setTimeout(() => {
                Animated.stagger(80,
                    barAnims.slice(0, deptCount).map(a =>
                        Animated.timing(a, { toValue: 1, duration: 800, useNativeDriver: false })
                    )
                ).start();
            }, 300);
        }

        Animated.stagger(150,
            domainAnims.map(a =>
                Animated.timing(a, { toValue: 1, duration: 700, useNativeDriver: false })
            )
        ).start();
    }, []);

    const statsCache = useRef({ data: null, version: null });

    /** Carga las estadísticas desde la base de datos SQLite local para operación offline inmediata. */
    const loadLocalData = useCallback(async () => {
        try {
            const db = require('../database/database').getDatabase();
            const versionRes = db.getFirstSync('SELECT (SELECT COUNT(*) FROM equipos) + (SELECT COUNT(*) FROM historial_operaciones) as v');
            const currentVersion = versionRes?.v || 0;

            if (statsCache.current.version === currentVersion && statsCache.current.data) {
                setStats(statsCache.current.data);
                setHasLocalData(statsCache.current.data.total > 0);
                return;
            }

            const local = getEstadisticasLocal();
            if (local) {
                statsCache.current = { data: local, version: currentVersion };
                setStats(local);
                setHasLocalData(local.total > 0);
                runAnimations(local);
            }
        } catch (e) {
            console.error("Error cargando estadísticas locales", e);
        }

        try {
            const savedGlobal = await AsyncStorage.getItem('LAST_AD_SYNC');
            if (savedGlobal) {
                const d = new Date(savedGlobal);
                if (!isNaN(d.getTime())) setLastSync(d);
            }
            const savedLocal = await AsyncStorage.getItem('LAST_LOCAL_SYNC');
            if (savedLocal) {
                const d = new Date(savedLocal);
                if (!isNaN(d.getTime())) setLastLocalSync(d);
            }
        } catch (e) { console.error("Error cargando sync dates locales", e); }

        try {
            const serverSync = await getSyncStatus();
            if (serverSync) {
                const date = new Date(serverSync);
                if (!isNaN(date.getTime())) {
                    setLastSync(date);
                    await AsyncStorage.setItem('LAST_AD_SYNC', date.toISOString());
                }
            }
        } catch (e) {
            console.log("Servidor no disponible para actualizar fecha sync global", e);
        }
    }, [runAnimations]);

    /** Inicia el proceso de sincronización masiva entre el Servidor y el AD (Deep Sync). */
    const handleSync = async (full = false) => {
        if (isSyncing) return;
        if (!full) return handleRefresh();

        setIsSyncing(true);
        await checkOnlineStatus(true); 

        if (!networkStatus.isOnline) {
            setIsSyncing(false);
            setConfirmModal({
                visible: true,
                title: 'Sin Conexión',
                message: 'Para actualizar desde el Directorio Activo (AD) hacia el Servidor central, debes estar conectado a la red corporativa.',
                onConfirm: () => setConfirmModal({ ...confirmModal, visible: false })
            });
            return;
        }
        try {
            const res = await syncEquiposWithAD();
            if (res && res.ok !== false) {
                const now = new Date();
                setLastSync(now);
                setLastLocalSync(now);
                await AsyncStorage.setItem('LAST_AD_SYNC', now.toISOString());
                await AsyncStorage.setItem('LAST_LOCAL_SYNC', now.toISOString());

                // Notificar equipos NUEVOS
                if (res.creadosDetalle && res.creadosDetalle.length > 0) {
                    res.creadosDetalle.forEach(eq => {
                        addNotification({
                            title: 'Nuevo Equipo',
                            mensaje: `Nuevo equipo: ${eq.nomenclatura} en ${eq.departamento || 'Sin clasificar'}`,
                            depto: eq.departamento,
                            nomenclatura: eq.nomenclatura,
                            dominio: eq.dominio
                        });
                    });
                }

                // Notificar equipos MODIFICADOS
                if (res.modificadosDetalle && res.modificadosDetalle.length > 0) {
                    res.modificadosDetalle.forEach(({ eq, cambios }) => {
                        addNotification({
                            title: 'Equipo Modificado',
                            mensaje: `${eq.nomenclatura}: ${cambios.join(', ')}`,
                            depto: eq.departamento,
                            nomenclatura: eq.nomenclatura,
                            dominio: eq.dominio
                        });
                    });
                }

                // Resumen detallado para el modal posterior
                const nuevos = res.creadosCount || 0;
                const modificados = res.modificadosCount || 0;
                let resumenLineas = [];
                if (nuevos > 0) resumenLineas.push(`• ${nuevos} equipo(s) nuevo(s)`);
                if (modificados > 0) resumenLineas.push(`• ${modificados} equipo(s) modificado(s)`);
                const hayNovedad = nuevos > 0 || modificados > 0;

                let syncMsg = hayNovedad
                    ? `Sincronización exitosa\n${resumenLineas.join('\n')}`
                    : 'Inventario al día (Sin cambios detectados)';
                await loadLocalData();

                // Mostrar modal de resultado con detalle
                setTimeout(() => {
                    if (hayNovedad) {
                        setConfirmModal({
                            visible: true,
                            title: '✅ Sincronización Completa',
                            message: `Se encontraron cambios en el inventario:\n\n${resumenLineas.join('\n')}\n\nLas modificaciones han sido registradas en el historial y en las notificaciones.`,
                            confirmText: 'Entendido',
                            singleButton: true,
                            icon: 'checkmark-circle-outline',
                            type: 'success',
                            onConfirm: () => setConfirmModal(prev => ({ ...prev, visible: false }))
                        });
                    } else {
                        setSuccessMsg(syncMsg);
                        setShowSuccess(true);
                    }
                }, 150);
            }
        } catch (error) {
            console.error('Error en sincronización profunda:', error);
        } finally {
            setIsSyncing(false);
        }
    };

    /** Realiza un refresco rápido de datos (Mongo -> SQLite) para mantener la paridad con otros dispositivos. */
    const handleRefresh = async () => {
        setIsSyncing(true);
        if (isOnline === false) {
            await loadLocalData();
            setSuccessMsg('Modo Offline: Vista local al día');
            setShowSuccess(true);
            setIsSyncing(false);
            return;
        }
        try {
            await checkOnlineStatus(true);
            if (networkStatus.isOnline) {
                const res = await syncEquiposLocal();
                setLastLocalSync(new Date());
                await loadLocalData();

                // Notificar equipos NUEVOS
                if (res && res.creadosDetalle && res.creadosDetalle.length > 0) {
                    res.creadosDetalle.forEach(eq => {
                        addNotification({
                            title: 'Nuevo Equipo',
                            mensaje: `Nuevo equipo: ${eq.nomenclatura} en ${eq.departamento || 'Sin clasificar'}`,
                            depto: eq.departamento,
                            nomenclatura: eq.nomenclatura,
                            dominio: eq.dominio
                        });
                    });
                }

                // Notificar equipos MODIFICADOS
                if (res && res.modificadosDetalle && res.modificadosDetalle.length > 0) {
                    res.modificadosDetalle.forEach(({ eq, cambios }) => {
                        addNotification({
                            title: 'Equipo Modificado',
                            mensaje: `${eq.nomenclatura}: ${cambios.join(', ')}`,
                            depto: eq.departamento,
                            nomenclatura: eq.nomenclatura,
                            dominio: eq.dominio
                        });
                    });
                }

                const nuevos = res?.creadosCount || 0;
                const mods = res?.modificadosCount || 0;
                const hayNovedad = nuevos > 0 || mods > 0;
                let partes = [];
                if (nuevos > 0) partes.push(`+${nuevos} nuevos`);
                if (mods > 0) partes.push(`~${mods} modificados`);

                setTimeout(() => {
                    setSuccessMsg(hayNovedad ? `Inventario actualizado (${partes.join(', ')})` : 'Inventario al día');
                    setShowSuccess(true);
                }, 150);
            } else {
                await loadLocalData();
                setTimeout(() => {
                    setSuccessMsg('Modo Offline: Vista local al día');
                    setShowSuccess(true);
                }, 150);
            }
        } catch (error) {
            console.log('Refresco de red silencioso falló');
        } finally {
            setIsSyncing(false);
        }
    };

    useFocusEffect(
        useCallback(() => {
            checkOnlineStatus(false); 
            loadLocalData();
            if (user?.cedula) {
                const refreshed = getUserByCedula(user.cedula);
                if (refreshed) setUser({ ...refreshed });
            }
        }, [loadLocalData, user?.cedula])
    );

    const { departamentos, maxDepto } = React.useMemo(() => {
        const filtered = (stats?.departamentos || []).filter(d => {
            const n = (d.nombre || '').toUpperCase().trim();
            return n !== 'OTROS' && n !== 'OTRO' && n !== 'PENDIENTE' && n !== 'OTROS ';
        });
        const max = filtered.length > 0 ? Math.max(...filtered.map(d => d.value)) : 100;
        return { departamentos: filtered, maxDepto: max };
    }, [stats?.departamentos]);

    return (
        <LinearGradient colors={colors.gradientColors} style={styles.container}>
            <StatusBar style={colors.statusBarStyle} />
            <SafeAreaView style={styles.safeArea}>
                <>
                    <GlobalHeader user={user} />
                    <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: 120 + insets.bottom }]}>
                        <Animated.View style={[
                            styles.inner,
                            { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }
                        ]}>

                            <LinearGradient colors={['#0055A0', '#0072CE']} style={styles.banner}>
                                <Text style={styles.bannerTitle}>ACRUX</Text>
                                <Text style={styles.bannerSub}>Inventario Tecnológico Corporativo</Text>
                                <View style={styles.statusRow}>
                                    <View style={[
                                        styles.statusDotLarge,
                                        { backgroundColor: isOnline === null ? '#94A3B8' : isOnline ? '#4ADE80' : '#F87171' }
                                    ]} />
                                    <Text style={styles.statusText}>
                                        {isOnline === null ? 'Verificando red...' : isOnline ? 'Red Corporativa Conectada' : 'Sin Conexión'}
                                    </Text>
                                </View>
                                <Ionicons name="sparkles-outline" size={80} color="rgba(255,255,255,0.15)" style={styles.watermark} />
                            </LinearGradient>

                            <View style={styles.actionBox}>
                                <TouchableOpacity
                                    style={[styles.syncBtn, { backgroundColor: colors.syncBtnBg, borderLeftColor: colors.primary, borderColor: colors.border }, isSyncing && { opacity: 0.7 }]}
                                    activeOpacity={0.6}
                                    delayLongPress={700}
                                    onPress={() => { if (!isSyncing) handleSync(false); }}
                                    onLongPress={() => {
                                        if (isSyncing) return;
                                        setConfirmModal({
                                            visible: true,
                                            title: 'Sincronización Profunda',
                                            message: '¿Deseas escanear el Servidor de ELEVAL para actualizar el inventario central?\n\nEsto comparará el estado actual del AD con tu caché local y registrará equipos nuevos y modificaciones.',
                                            confirmText: 'Sincronizar',
                                            onConfirm: () => {
                                                setConfirmModal(prev => ({ ...prev, visible: false }));
                                                handleSync(true);
                                            },
                                            icon: 'sync-circle-outline'
                                        });
                                    }}
                                    disabled={isSyncing}
                                >
                                    <View style={[styles.iconCircle, { backgroundColor: colors.iconCircleBg }]}>
                                        {isSyncing ? <ActivityIndicator size={18} color={isDark ? "#FFFFFF" : colors.primary} /> : <Ionicons name="sync-circle" size={24} color={isDark ? "#FFFFFF" : colors.primary} />}
                                    </View>
                                    <View>
                                        <Text style={[styles.btnTxt, { color: colors.syncBtnText }]}>Sincronizar Datos</Text>
                                        <Text style={[styles.btnSub, { color: colors.syncBtnSub }]}>Toque rápido: Sync Local · Largo: Sync AD</Text>
                                    </View>
                                </TouchableOpacity>

                                <View style={[styles.syncContainer, { backgroundColor: colors.syncContainerBg, borderColor: colors.syncContainerBorder }]}>
                                    <View style={styles.syncInfoRow}>
                                        <View style={[styles.syncInfoDot, { backgroundColor: lastSync ? '#48BB78' : '#cbd5e0' }]} />
                                        <Ionicons name="globe-outline" size={16} color={isDark ? "#FFFFFF" : colors.syncInfoLabel} />
                                        <Text style={[styles.syncInfoLabel, { color: isDark ? "#FFFFFF" : colors.syncInfoLabel }]}>
                                            AD Global: {lastSync ? lastSync.toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' }) : '--:--'}
                                        </Text>
                                    </View>
                                    <View style={styles.syncInfoRow}>
                                        <View style={[styles.syncInfoDot, { backgroundColor: lastLocalSync ? colors.primary : '#cbd5e0' }]} />
                                        <Ionicons name="phone-portrait-outline" size={16} color={isDark ? "#FFFFFF" : colors.syncInfoLabel} />
                                        <Text style={[styles.syncInfoLabel, { color: isDark ? "#FFFFFF" : colors.syncInfoLabel }]}>
                                            Caché Local: {lastLocalSync ? lastLocalSync.toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' }) : '--:--'}
                                        </Text>
                                    </View>
                                </View>
                            </View>

                            <View style={styles.statsRow}>
                                <StatCard icon="business" color="#0055A0" label="Equipos ELEVAL" count={stats?.totalEleval || 0} anim={cardAnims[0]} onPress={() => handleNavigateToFilter({ dominio: 'ELEVAL' })} colors={colors} isDark={isDark} />
                                <StatCard icon="business" color="#d48b31ff" label="Equipos CADAFE" count={stats?.totalCadafe || 0} anim={cardAnims[1]} onPress={() => handleNavigateToFilter({ dominio: 'CADAFE' })} colors={colors} isDark={isDark} />
                                <StatCard icon="desktop" color={isDark ? "#a2ce88ff" : "#0e99e9ff"} label="Total Equipos" count={stats?.total || 0} anim={cardAnims[2]} onPress={() => handleNavigateToFilter({ dominio: 'Todos' })} colors={colors} isDark={isDark} />
                            </View>

                            <View style={[styles.statsRow, { marginTop: 0 }]}>
                                <StatCard icon="stats-chart" color={isDark ? "#818CF8" : "#364fd8ff"} label="Activos ELEVAL" count={stats?.activosOCS || 0} anim={cardAnims[3]} onPress={() => handleNavigateToFilter({ estandar: 'Activos en OCS' })} colors={colors} isDark={isDark} />
                                <StatCard icon="warning-outline" color={isDark ? "#F87171" : "#e44615ff"} label="No Estándar" count={stats?.legacy || 0} anim={cardAnims[4]} onPress={() => handleNavigateToFilter({ estandar: 'No estandarizado' })} colors={colors} isDark={isDark} />
                                <StatCard icon="copy-outline" color={isDark ? "#A78BFA" : "#805AD5"} label="Duplicados" count={stats?.duplicadosInterdominio || 0} anim={cardAnims[5]} onPress={() => handleNavigateToFilter({ estandar: 'Duplicados' })} colors={colors} isDark={isDark} />
                            </View>

                            <View style={[styles.statsRow, { marginTop: 0 }]}>
                                <StatCard icon="add-circle-outline" color={isDark ? "#48BB78" : "#38A169"} label="Registrados Hoy" count={stats?.añadidosHoy || 0} anim={cardAnims[6]} onPress={() => handleNavigateToFilter({ estandar: 'Cargados Hoy' })} colors={colors} isDark={isDark} />
                                <StatCard icon="create-outline" color={isDark ? "#F6AD55" : "#DD6B20"} label="Modificados Hoy" count={stats?.modificadosHoy || 0} anim={cardAnims[7]} onPress={() => handleNavigateToFilter({ estandar: 'Modificados Hoy' })} colors={colors} isDark={isDark} />
                                <StatCard icon="trash-outline" color={isDark ? "#F87171" : "#E53E3E"} label="Eliminados Hoy" count={stats?.eliminadosHoy || 0} anim={cardAnims[8]} onPress={() => handleNavigateToFilter({ estandar: 'Eliminados Hoy' })} colors={colors} isDark={isDark} />
                            </View>

                            {departamentos.length > 0 && (
                                <View style={[styles.chartCard, { backgroundColor: colors.chartCardBg, borderColor: colors.border }]}>
                                    <Text style={[styles.chartTitle, { color: colors.chartTitle }]}>Equipos por Departamento</Text>
                                    {departamentos.map((d, i) => (
                                        <DeptoBar key={d.nombre} nombre={d.nombre} value={d.value} maxValue={maxDepto} color={DEPT_COLORS[i % DEPT_COLORS.length]} anim={barAnims[i]} colors={colors} />
                                    ))}
                                </View>
                            )}
                        </Animated.View>
                    </ScrollView>

                    <ConfirmModal visible={confirmModal.visible} {...confirmModal} onClose={() => setConfirmModal({ ...confirmModal, visible: false })} />
                    <SuccessOverlay visible={showSuccess} message={successMsg} onClose={() => setShowSuccess(false)} />
                    <HelpModal visible={showHelp} onClose={() => setShowHelp(false)} />

                    <View style={[styles.fabContainer, { bottom: 75 + insets.bottom }]}>
                        <TouchableOpacity style={[styles.fabBtn, { backgroundColor: colors.primary }]} onPress={() => setShowHelp(true)} activeOpacity={0.8}>
                            <Text style={styles.fabHelpText}>?</Text>
                        </TouchableOpacity>
                    </View>
                </>
            </SafeAreaView>
        </LinearGradient>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    safeArea: { flex: 1 },
    scrollContent: { paddingBottom: 120, paddingTop: 10 },
    inner: { padding: 20 },
    banner: { borderRadius: 25, padding: 25, marginBottom: 20, overflow: 'hidden' },
    bannerTitle: { fontSize: 36, fontWeight: '900', color: 'white', letterSpacing: 5 },
    bannerSub: { color: 'rgba(255,255,255,0.8)', fontSize: 12, marginTop: 5 },
    statusRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 8 },
    statusDotLarge: { width: 10, height: 10, borderRadius: 5, borderWidth: 0.5, borderColor: 'rgba(255,255,255,0.2)' },
    statusText: { color: 'white', fontSize: 11, fontWeight: '600' },
    watermark: { position: 'absolute', right: -10, bottom: -10 },
    actionBox: { marginBottom: 20 },
    syncBtn: { flexDirection: 'row', alignItems: 'center', borderRadius: 20, padding: 15, elevation: 4, borderLeftWidth: 5, borderWidth: 0.5 },
    iconCircle: { width: 44, height: 44, borderRadius: 15, justifyContent: 'center', alignItems: 'center', marginRight: 15 },
    btnTxt: { fontSize: 16, fontWeight: 'bold' },
    btnSub: { fontSize: 11, marginTop: 2 },
    syncContainer: { marginTop: 10, borderRadius: 16, padding: 5, borderWidth: 0.5 },
    syncInfoRow: { flexDirection: 'row', alignItems: 'center', padding: 8, gap: 10 },
    syncInfoDot: { width: 8, height: 8, borderRadius: 4 },
    syncInfoLabel: { fontSize: 12, fontWeight: '500' },
    statsRow: { flexDirection: 'row', gap: 10, marginBottom: 20 },
    statCard: { flex: 1, borderRadius: 18, padding: 15, alignItems: 'center', borderTopWidth: 4, elevation: 3, borderWidth: 0.5 },
    statIconBox: { width: 38, height: 38, borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginBottom: 8 },
    statNumber: { fontSize: 24, fontWeight: '900' },
    statLabel: { fontSize: 9, fontWeight: 'bold', textAlign: 'center' },
    chartCard: { borderRadius: 25, padding: 20, elevation: 3, borderWidth: 0.5 },
    chartTitle: { fontSize: 16, fontWeight: 'bold', marginBottom: 20 },
    barRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
    barLabel: { width: 110, fontSize: 11, fontWeight: 'bold' },
    barTrack: { flex: 1, height: 10, borderRadius: 5, overflow: 'hidden' },
    barFill: { height: '100%', borderRadius: 5 },
    barValue: { width: 35, textAlign: 'right', fontSize: 12, fontWeight: 'bold' },
    fabContainer: { position: 'absolute', right: 20, bottom: 95, alignItems: 'center' },
    fabBtn: { width: 50, height: 50, borderRadius: 25, justifyContent: 'center', alignItems: 'center', elevation: 8, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } },
    fabHelpText: { fontSize: 24, fontWeight: 'bold', color: 'white' },
});
