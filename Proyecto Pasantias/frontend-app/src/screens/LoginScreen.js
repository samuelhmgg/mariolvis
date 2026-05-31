import React, { useState, useEffect, useRef } from 'react';
import {
    StyleSheet, Text, View, TextInput, TouchableOpacity,
    KeyboardAvoidingView, Platform, Dimensions, ScrollView,
    Image, Animated, ActivityIndicator
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Alert } from 'react-native';
import {
    getUserByCredentials,
    getUserCount,
    getUserForOfflineLogin,
    getUserByCedula,
    clearAllUsers
} from '../services/userService';
import { loginOnline, syncUsuariosFromServer, getSystemStatus } from '../services/userApiService';
import { checkServerConnectivity } from '../config/api';
import ConfirmModal from '../components/ConfirmModal';
import { useTheme } from '../context/ThemeContext';

/**
 * Pantalla de Autenticación (Login).
 * Maneja el inicio de sesión offline/online, autenticación biométrica (Huella/FaceID),
 * sincronización inicial de usuarios y verificación de conectividad con el servidor central.
 */
const { width } = Dimensions.get('window');

// Estrella individual con parpadeo animado
const Star = ({ delay, size, top, left, color }) => {
    const opacity = useRef(new Animated.Value(Math.random() * 0.4)).current;

    useEffect(() => {
        Animated.loop(
            Animated.sequence([
                Animated.timing(opacity, {
                    toValue: 1,
                    duration: 1500 + Math.random() * 1000,
                    useNativeDriver: true,
                    delay,
                }),
                Animated.timing(opacity, {
                    toValue: 0.1,
                    duration: 1500 + Math.random() * 1000,
                    useNativeDriver: true,
                }),
            ])
        ).start();
    }, []);

    return (
        <Animated.View
            style={[
                styles.star,
                {
                    top,
                    left,
                    width: size,
                    height: size,
                    borderRadius: size / 2,
                    opacity,
                    backgroundColor: color,
                    shadowColor: color,
                    shadowRadius: size * 2,
                    shadowOpacity: 0.8,
                },
            ]}
        />
    );
};

export default function LoginScreen({ navigation }) {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [numUsers, setNumUsers] = useState(0);
    const [isLoading, setIsLoading] = useState(false);
    const { colors, isDark, loadUserTheme } = useTheme();

    // null = chequeando, true = online, false = offline
    const [isOnline, setIsOnline] = useState(null);
    const [serverHasUsers, setServerHasUsers] = useState(true); // Para ocultar registro si ya hay gente

    // Estados para biometría
    const [isBiometricSupported, setIsBiometricSupported] = useState(false);
    const [isBiometricEnrolled, setIsBiometricEnrolled] = useState(false);
    const [savedUserData, setSavedUserData] = useState(null); // { username }
    const [showBioModal, setShowBioModal] = useState(false);
    const [pendingUser, setPendingUser] = useState(null); // Para guardar temporalmente los datos antes de navegar

    // Función auxiliar para navegar tras procesar biometría o si no aplica
    const navigateToMain = async (userToData) => {
        setIsLoading(false);
        // CARGAR TEMA ESPECÍFICO DEL USUARIO (Cédula como identificador único)
        if (userToData && userToData.cedula) {
            await loadUserTheme(userToData.cedula);
        }

        navigation.reset({
            index: 0,
            routes: [{ name: 'Main', params: { user: userToData } }]
        });
    }

    // 70 estrellas — 
    const [stars] = useState(() => {
        const colors = ['#FFF', '#ADC9FF', '#FFEAB7', '#A3EFFF', '#FFD700'];
        return Array.from({ length: 70 }).map((_, i) => ({
            id: i,
            delay: Math.random() * 4000,
            size: Math.random() * 3 + 1,
            top: `${Math.random() * 100}%`,
            left: `${Math.random() * 100}%`,
            color: colors[Math.floor(Math.random() * colors.length)],
        }));
    });

    const fadeAnim = useRef(new Animated.Value(0)).current;
    const slideAnim = useRef(new Animated.Value(30)).current;
    const buttonScale = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        Animated.parallel([
            Animated.timing(fadeAnim, { toValue: 1, duration: 1000, useNativeDriver: true }),
            Animated.timing(slideAnim, { toValue: 0, duration: 1000, useNativeDriver: true }),
        ]).start();

        // Verificar si existen usuarios en SQLite caché
        const count = getUserCount();
        setNumUsers(count);

        // Verificar conectividad con el servidor
        checkServerConnectivity().then(online => {
            setIsOnline(online);
            if (online) {
                // Si hay internet, verificar si el servidor está vacío (para mostrar registro)
                getSystemStatus().then(res => {
                    if (res.ok) setServerHasUsers(res.hasUsers);
                });
            }
        });

        const interval = setInterval(() => {
            checkServerConnectivity().then(online => setIsOnline(online));
        }, 3000);

        // Verificar biometría
        const checkBiometrics = async () => {
            try {
                const hasHardware = await LocalAuthentication.hasHardwareAsync();
                const isEnrolled = await LocalAuthentication.isEnrolledAsync();
                setIsBiometricSupported(hasHardware);
                setIsBiometricEnrolled(isEnrolled);

                const savedCreds = await SecureStore.getItemAsync('user_credentials');
                if (savedCreds) {
                    const data = JSON.parse(savedCreds);
                    setSavedUserData(data);
                    setUsername(data.username);
                }
            } catch (e) {
                console.log("Error biometría init:", e);
            }
        };
        checkBiometrics();

        return () => clearInterval(interval);
    }, []);

    // Refrescar el estado cada vez que la pantalla gana foco (ej: al volver del registro)
    useFocusEffect(
        React.useCallback(() => {
            // Verificar usuarios locales
            const count = getUserCount();
            setNumUsers(count);

            // Verificar usuarios en el servidor
            checkServerConnectivity().then(online => {
                setIsOnline(online);
                if (online) {
                    getSystemStatus().then(res => {
                        console.log(`[DEBUG] Login Status - Local: ${count}, Server: ${res.hasUsers}, Online: ${online}`);
                        if (res.ok) setServerHasUsers(res.hasUsers);
                    });
                } else {
                    console.log(`[DEBUG] Login Status - Local: ${count}, Server: Desconocido (Offline)`);
                }
            });
            return () => { };
        }, [])
    );

    const handlePressIn = () => Animated.spring(buttonScale, { toValue: 0.95, useNativeDriver: true }).start();
    const handlePressOut = () => Animated.spring(buttonScale, { toValue: 1, friction: 3, useNativeDriver: true }).start();

    const handleBiometricLogin = async () => {
        try {
            const hasHardware = await LocalAuthentication.hasHardwareAsync();
            if (!hasHardware) return;

            const result = await LocalAuthentication.authenticateAsync({
                promptMessage: 'Inicie sesión con su huella',
                fallbackLabel: 'Usar contraseña',
                cancelLabel: 'Cancelar',
                disableDeviceFallback: false,
            });

            if (result.success) {
                const savedCreds = await SecureStore.getItemAsync('user_credentials');
                if (savedCreds) {
                    const { username: savedUser, password: savedPass } = JSON.parse(savedCreds);
                    // Solo actualizamos el usuario interno, no la contraseña visible para el login
                    setUsername(savedUser);
                    // Ejecutar login con los datos recuperados directamente
                    handleLogin(savedUser, savedPass);
                }
            }
        } catch (e) {
            console.error('[BIOMETRIC] Error:', e);
            // Si el error es una cancelación del usuario, no mostrar error visual fuerte
        }
    };

    const handleSwitchUser = async () => {
        try {
            await SecureStore.deleteItemAsync('user_credentials');
            setSavedUserData(null);
            setUsername('');
            setPassword('');
        } catch (e) {
            console.log("Error al borrar credenciales:", e);
        }
    };

    const handleLogin = async (manualUser = null, manualPass = null) => {
        const u = typeof manualUser === 'string' ? manualUser : username;
        const p = typeof manualPass === 'string' ? manualPass : password;

        if (!u.trim() || !p.trim()) {
            setError('Ingrese usuario y contraseña');
            return;
        }
        setError('');
        setIsLoading(true);

        try {
            // ── RUTA 1: ONLINE ─────────────────────────────────────────
            if (isOnline) {
                const result = await loginOnline(u.trim(), p);

                if (!result.ok) {
                    setError(result.error || 'Usuario o contraseña incorrectos.');
                    setIsLoading(false);
                    return;
                }

                const user = result.usuario;
                if (user.debeCambiarPass) {
                    setIsLoading(false);
                    navigation.navigate('ForceChangePassword', { user });
                    return;
                }

                // Sincronizar usuarios al entrar de fondo
                syncUsuariosFromServer().catch(e => console.log("Error sync inicial:", e.message));

                // DETERMINAR SI MOSTRAR EL MODAL DE HUELLA
                // Solo si el hardware está listo y hubo un cambio de usuario o clave
                const needsUpdate = !savedUserData || savedUserData.username !== u.trim() || savedUserData.password !== p;

                if (isBiometricEnrolled && needsUpdate) {
                    setPendingUser(user); // Guardamos la info del usuario para la navegación posterior
                    setShowBioModal(true);
                } else {
                    // Obtener el usuario de SQLite (tiene `id` integer correcto para toda la app)
                    const sqliteUser = getUserByCedula(user.cedula) || user;
                    navigateToMain(sqliteUser);
                }
                return;
            }

            // ── RUTA 2: OFFLINE (caché SQLite) ─────────────────────────
            const cachedUser = getUserForOfflineLogin(u.trim());

            if (!cachedUser) {
                setError('Sin conexión y sin datos locales.\nConéctate a la red e intenta de nuevo.');
                setIsLoading(false);
                return;
            }
            if (cachedUser.activo === 0) {
                setError('Su cuenta está deshabilitada. Contacte al administrador.');
                setIsLoading(false);
                return;
            }

            // Login offline exitoso — en offline usualmente no pedimos activar huella por primera vez
            // pero si ya estaba activada y logramos entrar, navegamos directo
            navigateToMain(cachedUser);

        } catch (e) {
            console.error('[LOGIN] Error inesperado:', e);
            setError('Error inesperado. Intente de nuevo.');
            setIsLoading(false);
        }
    };

    // Gradiente dinámico
    const loginGradient = isDark
        ? ['#000B18', '#001A33', '#002B52', '#001A33', '#000B18']
        : ['#001529', '#003366', '#0055A0', '#003366', '#001529'];

    return (
        // Gradiente espacial profundo 
        <LinearGradient
            colors={loginGradient}
            locations={[0, 0.2, 0.5, 0.8, 1]}
            style={styles.container}
        >
            {/* Capa de estrellas: invisible al tacto */}
            <View style={styles.backgroundLayer} pointerEvents="none">
                {stars.map(star => (
                    <Star key={star.id} {...star} />
                ))}
            </View>

            <StatusBar style="light" />

            <SafeAreaView style={styles.safeArea}>
                <KeyboardAvoidingView
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    style={styles.flex1}
                >
                    <ScrollView
                        contentContainerStyle={styles.scrollContainer}
                        showsVerticalScrollIndicator={false}
                        keyboardShouldPersistTaps="handled"
                    >
                        <Animated.View
                            style={[
                                styles.card,
                                {
                                    backgroundColor: colors.menuCard,
                                    opacity: fadeAnim,
                                    transform: [{ translateY: slideAnim }],
                                    // Borde blanco en modo oscuro como solicita el usuario
                                    borderWidth: isDark ? 1 : 0,
                                    borderColor: isDark ? '#FFFFFF' : 'transparent'
                                },
                            ]}
                        >


                            {/* Header Centrado y Limpio */}
                            <View style={styles.header}>
                                <View style={styles.titleWrapper}>
                                    <Text style={[styles.titleMain, { color: colors.text }]}>
                                        ACR<Text style={[styles.titleAccent, { color: colors.primary }]}>UX</Text>
                                    </Text>
                                    <View style={[styles.neonUnderline, { backgroundColor: colors.primary }]} />
                                </View>

                                {savedUserData && (
                                    <View style={styles.welcomeContainer}>
                                        <Text style={[styles.welcomeText, { color: colors.primary }]}>¡Hola, {savedUserData.nombre || savedUserData.username}!</Text>
                                    </View>
                                )}

                                {/* Indicador de red */}
                                <View style={styles.networkStatusContainer}>
                                    <View style={[
                                        styles.networkDot,
                                        { backgroundColor: isOnline === null ? '#94A3B8' : isOnline ? '#4ADE80' : '#F87171' }
                                    ]} />
                                    <Text style={[styles.networkText, { color: colors.textSecondary }]}>
                                        {isOnline === null ? 'Verificando red...' : isOnline ? 'Servidor Conectado' : 'Sin Conexión'}
                                    </Text>
                                </View>
                            </View>

                            {/* Formulario */}
                            <View style={styles.form}>

                                {!savedUserData && (
                                    <>
                                        <Text style={[styles.label, { color: colors.textTertiary }]}>USUARIO</Text>
                                        <View style={[styles.inputContainer, { backgroundColor: colors.searchBg, borderColor: colors.border }]}>
                                            <Ionicons name="person" size={20} color={colors.textTertiary} style={styles.inputIcon} />
                                            <TextInput
                                                style={[styles.input, { color: colors.text }]}
                                                placeholder="Ej: B1234567"
                                                placeholderTextColor={colors.searchPlaceholder}
                                                value={username}
                                                onChangeText={(text) => {
                                                    let cleaned = text.toUpperCase().replace(/[^JABCH0-9]/g, '');

                                                    if (cleaned.length > 0) {
                                                        const firstChar = cleaned[0];
                                                        const numbersPart = cleaned.substring(1).replace(/[^0-9]/g, '');

                                                        if (/[JABCH]/.test(firstChar)) {
                                                            // Siempre 7 números después de la letra para un total de 8 caracteres
                                                            cleaned = firstChar + numbersPart.substring(0, 7);
                                                        } else {
                                                            cleaned = cleaned.substring(0, 8);
                                                        }
                                                    }
                                                    setUsername(cleaned);
                                                }}
                                                autoCapitalize="characters"
                                                autoCorrect={false}
                                            />
                                        </View>
                                    </>
                                )}

                                <View style={styles.labelRow}>
                                    <Text style={[styles.label, { color: colors.textTertiary }]}>CONTRASEÑA</Text>
                                </View>
                                <View style={[styles.inputContainer, { backgroundColor: colors.searchBg, borderColor: colors.border }]}>
                                    <Ionicons name="lock-closed" size={20} color={colors.textTertiary} style={styles.inputIcon} />
                                    <TextInput
                                        style={[styles.input, { color: colors.text }]}
                                        placeholder="••••••••••••"
                                        placeholderTextColor={colors.searchPlaceholder}
                                        secureTextEntry={!showPassword}
                                        value={password}
                                        onChangeText={setPassword}
                                    />
                                    <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={styles.eyeIcon}>
                                        <Ionicons
                                            name={showPassword ? 'eye-off' : 'eye'}
                                            size={22}
                                            color={colors.textTertiary}
                                        />
                                    </TouchableOpacity>
                                </View>

                                {/* Botón para huella digital*/}
                                {savedUserData && isBiometricSupported && isBiometricEnrolled && (
                                    <TouchableOpacity
                                        style={styles.biometricRow}
                                        onPress={handleBiometricLogin}
                                        activeOpacity={0.7}
                                    >
                                        <Text style={[styles.biometricLabel, { color: colors.textSecondary }]}>Identificación biométrica</Text>
                                        <Ionicons name="finger-print" size={32} color={colors.primary} />
                                    </TouchableOpacity>
                                )}

                                {error ? <Text style={styles.errorText}>{error}</Text> : null}

                                <TouchableOpacity
                                    activeOpacity={0.8}
                                    onPressIn={handlePressIn}
                                    onPressOut={handlePressOut}
                                    onPress={() => handleLogin()}
                                    disabled={isLoading}
                                >
                                    <Animated.View
                                        style={[styles.loginButton, { backgroundColor: colors.primary, shadowColor: colors.primary, transform: [{ scale: buttonScale }], opacity: isLoading ? 0.7 : 1 }]}
                                    >
                                        {isLoading ? (
                                            <ActivityIndicator color="white" size={20} />
                                        ) : (
                                            <>
                                                <Text style={styles.loginButtonText}>Ingresar</Text>
                                                <Ionicons name="arrow-forward" size={20} color="white" />
                                            </>
                                        )}
                                    </Animated.View>
                                </TouchableOpacity>

                                {savedUserData && (
                                    <TouchableOpacity
                                        onPress={handleSwitchUser}
                                        style={styles.switchUserButton}
                                    >
                                        <Text style={[styles.switchUserText, { color: colors.textTertiary }]}>
                                            <Text style={[styles.switchUserBold, { color: colors.primary }]}>Cambiar cuenta</Text>
                                        </Text>
                                    </TouchableOpacity>
                                )}
                            </View>

                            {/* Solo mostrar registro si el servidor está realmente vacío y no hay caché local */}
                            {(!serverHasUsers) && isOnline && (
                                <TouchableOpacity
                                    style={styles.registerLink}
                                    onPress={() => navigation.navigate('Register')}
                                >
                                    <Text style={[styles.registerLinkText, { color: colors.textTertiary }]}>¿No tiene cuenta? <Text style={[styles.registerLinkBold, { color: colors.primary }]}>Regístrese aquí</Text></Text>
                                </TouchableOpacity>
                            )}
                            <View style={styles.brandFooter}>
                                <Image
                                    source={require('../../assets/letras_corpoelec.webp')}
                                    style={[styles.brandImage, { opacity: isDark ? 0.6 : 0.8, tintColor: isDark ? 'white' : undefined }]}
                                    resizeMode="contain"
                                />
                            </View>
                        </Animated.View>
                    </ScrollView>

                    <ConfirmModal
                        visible={showBioModal}
                        title="Acceso Biométrico ☝️"
                        message={`¿Deseas activar el inicio de sesión con huella para tu cuenta ${username}? Es más rápido y seguro.`}
                        icon="finger-print"
                        confirmText="Sí, activar"
                        cancelText="Ahora no"
                        type="primary"
                        onConfirm={async () => {
                            try {
                                const data = {
                                    username: username.trim(),
                                    password: password,
                                    nombre: pendingUser?.nombre || username.trim()
                                };
                                await SecureStore.setItemAsync('user_credentials', JSON.stringify(data));
                                setSavedUserData(data);
                            } catch (e) {
                                console.log("Error guardando biometría:", e);
                            } finally {
                                setShowBioModal(false);
                                // Obtener el usuario de SQLite con id integer correcto
                                const sqliteUser = pendingUser?.cedula ? (getUserByCedula(pendingUser.cedula) || pendingUser) : pendingUser;
                                navigateToMain(sqliteUser);
                            }
                        }}
                        onClose={() => {
                            if (showBioModal) {
                                setShowBioModal(false);
                                const sqliteUser = pendingUser?.cedula ? (getUserByCedula(pendingUser.cedula) || pendingUser) : pendingUser;
                                navigateToMain(sqliteUser);
                            }
                        }}
                    />
                </KeyboardAvoidingView>
            </SafeAreaView>
        </LinearGradient>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    backgroundLayer: {
        ...StyleSheet.absoluteFillObject,
        zIndex: 1,
    },
    // Estructura general y SafeArea
    safeArea: {
        flex: 1,
        zIndex: 10,
    },
    flex1: {
        flex: 1,
    },
    scrollContainer: {
        flexGrow: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingVertical: 20,
    },
    // Tarjeta central de inicio de sesión
    card: {
        width: width - 40,
        maxWidth: 450,
        paddingHorizontal: 30,
        paddingTop: 15,
        paddingBottom: 25,
        borderRadius: 45,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.1,
        shadowRadius: 20,
        elevation: 10,
        alignItems: 'center',
    },
    header: {
        alignItems: 'center',
        marginBottom: 20,
        width: '100%',
        paddingTop: 10,
    },
    titleWrapper: {
        alignItems: 'center',
        position: 'relative',
    },
    titleMain: {
        fontSize: 36,
        fontWeight: '900',
        letterSpacing: 6,
    },
    titleAccent: {
    },
    neonUnderline: {
        position: 'absolute',
        bottom: -2,
        left: '5%',
        right: '5%',
        height: 4,
        borderRadius: 2,
    },
    brandFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 5,
        gap: 20,
    },
    brandImage: {
        width: 90,
        height: 25,
    },
    // Formulario y validaciones
    form: {
        width: '100%',
        gap: 12,
    },
    label: {
        fontSize: 12,
        fontWeight: 'bold',
        marginTop: 5,
    },
    labelRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    inputContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 14,
        paddingHorizontal: 15,
        height: 58,
        borderWidth: 0.5,
    },
    inputIcon: {
        marginRight: 10,
    },
    input: {
        flex: 1,
        fontSize: 16,
    },
    eyeIcon: {
        padding: 5,
    },
    errorText: {
        color: '#E53E3E',
        fontSize: 13,
        textAlign: 'center',
        marginTop: 5,
        fontWeight: '600',
    },
    // Botón de acceso con sombra azul
    loginButton: {
        height: 58,
        borderRadius: 14,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 15,
        shadowOffset: { width: 0, height: 5 },
        shadowOpacity: 0.3,
        shadowRadius: 10,
        elevation: 5,
        gap: 8,
    },
    loginButtonText: {
        color: 'white',
        fontSize: 17,
        fontWeight: 'bold',
    },
    star: {
        position: 'absolute',
    },
    registerLink: {
        marginTop: 25,
        padding: 10,
    },
    registerLinkText: {
        fontSize: 14,
    },
    registerLinkBold: {
        fontWeight: 'bold',
        textDecorationLine: 'underline',
    },
    // Nuevos estilos
    welcomeContainer: {
        width: '100%',
        alignItems: 'center',
        paddingVertical: 10,
    },
    welcomeText: {
        fontSize: 18,
        fontWeight: '900',
        textAlign: 'center',
    },
    biometricRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'flex-end',
        marginTop: 15,
        gap: 12,
    },
    biometricLabel: {
        fontSize: 16,
        fontWeight: '500',
    },
    switchUserButton: {
        marginTop: 20,
        alignSelf: 'center',
        padding: 5,
    },
    switchUserText: {
        fontSize: 14,
    },
    switchUserBold: {
        fontWeight: 'bold',
        textDecorationLine: 'underline',
    },
    networkStatusContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        marginTop: 5,
        backgroundColor: 'rgba(0,0,0,0.03)',
        paddingVertical: 4,
        paddingHorizontal: 12,
        borderRadius: 10,
    },
    networkDot: {
        width: 7,
        height: 7,
        borderRadius: 4,
    },
    networkText: {
        fontSize: 10,
        fontWeight: '700',
        letterSpacing: 0.5,
        textTransform: 'uppercase',
    },
});
