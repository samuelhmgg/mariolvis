import React, { useState } from 'react';
import { StyleSheet, Text, View, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, ScrollView, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { validatePassword, checkPasswordLength, checkPasswordUpper, checkPasswordLower, checkPasswordNumber, checkPasswordSpecial } from '../utils/passwordUtils';
import { finishFirstLogin } from '../services/userService';
import { changePasswordOnServer } from '../services/userApiService';
import { checkServerConnectivity } from '../config/api';
import ConfirmModal from '../components/ConfirmModal';
import { useTheme } from '../context/ThemeContext';

/**
 * Pantalla de Cambio Forzado de Contraseña.
 * Se presenta a los usuarios que inician sesión por primera vez o cuya contraseña ha sido reseteada.
 * Obliga a cumplir con las políticas de seguridad corporativas y confirmar datos de identidad.
 */

export default function ForceChangePasswordScreen({ route, navigation }) {
    const { colors, isDark } = useTheme();
    const { user } = route.params;
    const [nombre, setNombre] = useState(user.nombre || '');
    const [apellido, setApellido] = useState(user.apellido || '');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [errors, setErrors] = useState({});
    const [confirmModal, setConfirmModal] = useState({ visible: false, title: '', message: '', onConfirm: () => { }, singleButton: false, type: 'primary', icon: 'help-circle' });

    /**
     * Valida y procesa el cambio de credenciales.
     * Actualiza la base de datos local (SQLite) y sincroniza con el servidor central si hay conexión.
     */
    const handleSave = () => {
        const newErrors = {};
        const nameRegex = /^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/;
        if (!nombre.trim() || !nameRegex.test(nombre)) newErrors.nombre = 'Nombre inválido (solo letras)';
        if (!apellido.trim() || !nameRegex.test(apellido)) newErrors.apellido = 'Apellido inválido (solo letras)';

        const passError = validatePassword(password);
        if (passError) newErrors.password = passError;

        if (password !== confirmPassword) newErrors.confirm = 'Las contraseñas no coinciden';

        if (Object.keys(newErrors).length > 0) {
            setErrors(newErrors);
            return;
        }

        try {
            // 1. Guardar en SQLite local
            finishFirstLogin(user.id, nombre.trim(), apellido.trim(), password);

            // 2. Intentar sincronizar con el servidor en segundo plano
            checkServerConnectivity().then(isOnline => {
                if (isOnline && user.cedula) {
                    changePasswordOnServer(user.cedula, password)
                        .then(r => console.log('[ForceChange] Sync servidor:', r.ok ? 'OK' : r.error))
                        .catch(e => console.log('[ForceChange] Error sync:', e.message));
                }
            });

            setConfirmModal({
                visible: true,
                title: '¡Excelente!',
                message: 'Tu cuenta ha sido activada correctamente. Ya puedes comenzar a usar ACRUX.',
                confirmText: 'Comenzar',
                type: 'success',
                icon: 'checkmark-circle-outline',
                singleButton: true,
                onConfirm: () => navigation.navigate('Main', {
                    user: { ...user, nombre: nombre.trim(), apellido: apellido.trim(), debeCambiarPass: 0 }
                })
            });
        } catch (e) {
            setConfirmModal({
                visible: true,
                title: 'Error de Activación',
                message: 'No se pudo actualizar la cuenta: ' + e.message,
                confirmText: 'Reintentar',
                type: 'danger',
                icon: 'alert-circle-outline',
                singleButton: true,
                onConfirm: () => { }
            });
        }
    };

    /** Renderiza elementos estéticos (estrellas) para el tema oscuro. */
    const renderDecorativeStars = () => {
        if (!isDark) return null;
        return (
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
                <View style={[styles.star, { top: '10%', left: '15%' }]} />
                <View style={[styles.star, { top: '30%', left: '85%' }]} />
                <View style={[styles.star, { top: '70%', left: '10%' }]} />
                <View style={[styles.star, { top: '85%', left: '75%' }]} />
            </View>
        );
    };

    return (
        <LinearGradient colors={isDark ? ['#000B18', '#001A33'] : ['#0055A0', '#003366']} style={styles.container}>
            <StatusBar style="light" />
            {renderDecorativeStars()}
            <SafeAreaView style={styles.safeArea}>
                <KeyboardAvoidingView
                    behavior="position"
                    style={{ flex: 1 }}
                    keyboardVerticalOffset={Platform.OS === 'ios' ? -100 : -150}
                >
                    <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                        <View style={[styles.card, { backgroundColor: colors.menuCard }]}>
                            <View style={[styles.iconCircle, { backgroundColor: isDark ? colors.surfaceSecondary : '#EEF2FF' }]}>
                                <Ionicons name="shield-checkmark" size={50} color={colors.primary} />
                            </View>

                            <Text style={[styles.title, { color: colors.text }]}>Seguridad Requerida</Text>
                            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                                Hola {user.nombre}, por seguridad debes actualizar tu contraseña temporal y confirmar tus datos antes de continuar.
                            </Text>

                            <View style={styles.form}>
                                <View style={{ flexDirection: 'row', gap: 10 }}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.label, { color: colors.textTertiary }]}>NOMBRE</Text>
                                        <View style={[styles.inputContainer, { backgroundColor: colors.searchBg, borderColor: colors.border, borderWidth: 0.5 }, errors.nombre && styles.inputError]}>
                                            <TextInput
                                                style={[styles.input, { color: colors.text }]}
                                                value={nombre}
                                                onChangeText={(v) => setNombre(v.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ\s]/g, ''))}
                                                placeholder="Nombre"
                                                placeholderTextColor={colors.searchPlaceholder}
                                            />
                                        </View>
                                        {errors.nombre && <Text style={styles.errorText}>{errors.nombre}</Text>}
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.label, { color: colors.textTertiary }]}>APELLIDO</Text>
                                        <View style={[styles.inputContainer, { backgroundColor: colors.searchBg, borderColor: colors.border, borderWidth: 0.5 }, errors.apellido && styles.inputError]}>
                                            <TextInput
                                                style={[styles.input, { color: colors.text }]}
                                                value={apellido}
                                                onChangeText={(v) => setApellido(v.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ\s]/g, ''))}
                                                placeholder="Apellido"
                                                placeholderTextColor={colors.searchPlaceholder}
                                            />
                                        </View>
                                        {errors.apellido && <Text style={styles.errorText}>{errors.apellido}</Text>}
                                    </View>
                                </View>

                                <Text style={[styles.label, { color: colors.textTertiary }]}>NUEVA CONTRASEÑA</Text>
                                <View style={[styles.inputContainer, { backgroundColor: colors.searchBg, borderColor: colors.border, borderWidth: 0.5 }, errors.password && styles.inputError]}>
                                    <Ionicons name="lock-closed-outline" size={20} color={colors.textTertiary} />
                                    <TextInput
                                        style={[styles.input, { color: colors.text }]}
                                        secureTextEntry={!showPassword}
                                        value={password}
                                        onChangeText={setPassword}
                                        placeholder="Min. 8 caracteres"
                                        placeholderTextColor={colors.searchPlaceholder}
                                    />
                                    <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
                                        <Ionicons name={showPassword ? "eye-off" : "eye"} size={22} color={colors.textTertiary} />
                                    </TouchableOpacity>
                                </View>
                                {errors.password && <Text style={styles.errorText}>{errors.password}</Text>}

                                <Text style={[styles.label, { color: colors.textTertiary }]}>CONFIRMAR CONTRASEÑA</Text>
                                <View style={[styles.inputContainer, { backgroundColor: colors.searchBg, borderColor: colors.border, borderWidth: 0.5 }, errors.confirm && styles.inputError]}>
                                    <Ionicons name="checkmark-done" size={20} color={colors.textTertiary} />
                                    <TextInput
                                        style={[styles.input, { color: colors.text }]}
                                        secureTextEntry={!showPassword}
                                        value={confirmPassword}
                                        onChangeText={setConfirmPassword}
                                        placeholder="Repite la contraseña"
                                        placeholderTextColor={colors.searchPlaceholder}
                                    />
                                </View>
                                {errors.confirm && <Text style={styles.errorText}>{errors.confirm}</Text>}

                                <View style={[styles.rules, { backgroundColor: isDark ? colors.surfaceSecondary : '#F7FAFC', borderLeftColor: colors.primary }]}>
                                    <Text style={[styles.rulesTitle, { color: colors.text }]}>Reglas de seguridad:</Text>
                                    <View style={styles.rulesGrid}>
                                        <RuleItem label="Mínimo 8 caracteres" fulfilled={checkPasswordLength(password)} colors={colors} />
                                        <RuleItem label="1 Mayúscula" fulfilled={checkPasswordUpper(password)} colors={colors} />
                                        <RuleItem label="1 Minúscula" fulfilled={checkPasswordLower(password)} colors={colors} />
                                        <RuleItem label="1 Número" fulfilled={checkPasswordNumber(password)} colors={colors} />
                                        <RuleItem label="1 Caracter especial (*,@,#,etc)" fulfilled={checkPasswordSpecial(password)} colors={colors} />
                                    </View>
                                </View>

                                <TouchableOpacity style={[styles.button, { backgroundColor: colors.primary, shadowColor: colors.primary }]} onPress={handleSave}>
                                    <Text style={styles.buttonText}>Actualizar y Entrar</Text>
                                    <Ionicons name="arrow-forward" size={20} color="white" />
                                </TouchableOpacity>
                            </View>
                        </View>
                    </ScrollView>
                </KeyboardAvoidingView>
                <ConfirmModal
                    {...confirmModal}
                    onClose={() => setConfirmModal({ ...confirmModal, visible: false })}
                />
            </SafeAreaView>
        </LinearGradient>
    );
}

const RuleItem = ({ label, fulfilled, colors }) => (
    <View style={styles.ruleRow}>
        <Ionicons
            name={fulfilled ? "checkmark-circle" : "ellipse-outline"}
            size={14}
            color={fulfilled ? "#38A169" : colors.textTertiary}
        />
        <Text style={[styles.ruleText, { color: colors.textSecondary }, fulfilled && styles.ruleFulfilled]}>{label}</Text>
    </View>
);

const styles = StyleSheet.create({
    container: { flex: 1 },
    safeArea: { flex: 1 },
    scrollContent: { padding: 15, flexGrow: 1, justifyContent: 'center' },
    card: {
        borderRadius: 35,
        padding: 20,
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.2,
        shadowRadius: 15,
        elevation: 10
    },
    iconCircle: {
        width: 60,
        height: 60,
        borderRadius: 30,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 10
    },
    title: {
        fontSize: 20,
        fontWeight: 'bold',
        marginBottom: 5
    },
    subtitle: {
        fontSize: 14,
        textAlign: 'center',
        lineHeight: 20,
        marginBottom: 20
    },
    form: {
        width: '100%',
        gap: 10
    },
    label: {
        fontSize: 10,
        fontWeight: 'bold',
        letterSpacing: 0.5,
        marginBottom: 6
    },
    inputContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 12,
        paddingHorizontal: 12,
        height: 48,
        gap: 10
    },
    inputError: { borderColor: '#E53E3E', backgroundColor: 'rgba(255, 245, 245, 0.4)' },
    input: { flex: 1, fontSize: 14 },
    errorText: { color: '#E53E3E', fontSize: 11, marginTop: -8, marginLeft: 5 },
    rules: {
        padding: 10,
        borderRadius: 12,
        borderLeftWidth: 3,
        width: '100%',
        marginTop: 5
    },
    rulesTitle: { fontSize: 11, fontWeight: 'bold', marginBottom: 5 },
    rulesGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8
    },
    ruleRow: { flexDirection: 'row', alignItems: 'center', gap: 4, width: '45%' },
    ruleText: { fontSize: 10 },
    ruleFulfilled: { color: '#38A169', fontWeight: '600' },
    button: {
        height: 52,
        borderRadius: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        marginTop: 5,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        elevation: 4
    },
    buttonText: { color: 'white', fontSize: 16, fontWeight: 'bold' },
    star: { width: 2, height: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.4)', position: 'absolute' }
});
