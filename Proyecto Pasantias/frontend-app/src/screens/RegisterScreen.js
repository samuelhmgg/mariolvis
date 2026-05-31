import React, { useState, useEffect } from 'react';
import {
    StyleSheet, Text, View, TextInput, TouchableOpacity,
    ScrollView, Dimensions, Platform, KeyboardAvoidingView
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import {
    generateUsuarioFromCedula,
    validateUserFields,
    formatCedula,
    formatPhone7,
    checkPasswordLength,
    checkPasswordUpper,
    checkPasswordLower,
    checkPasswordNumber,
    checkPasswordSpecial
} from '../utils/passwordUtils';
import { createUser, getUserByCedula, getUserByUsername, getUserCount } from '../services/userService';
import { createUserOnServer, bootstrapAdmin, getSystemStatus } from '../services/userApiService';
import { checkServerConnectivity } from '../config/api';
import { CARGOS_PERMITIDOS } from '../constants/corporateData';
import ConfirmModal from '../components/ConfirmModal';
import { useTheme } from '../context/ThemeContext';

/**
 * Pantalla de Registro de Usuarios.
 * Gestiona el flujo de creación de cuentas (incluyendo el "Bootstrap Administrativo" inicial).
 * Incluye validación de reglas de contraseña robustas, generación automática de alias corporativos (ej. JPEREZ)
 * y un proceso especial para el primer usuario administrador con bloqueo de seguridad temporal.
 */

const { width } = Dimensions.get('window');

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

export default function RegisterScreen({ navigation }) {
    const { colors, isDark } = useTheme();
    const [formData, setFormData] = useState({
        nombre: '',
        apellido: '',
        cedula: '',
        tipoCedula: 'V',
        cargo: '',
        prefijo: '0412',
        telefono: '',
        contraseña: '',
        confirmarContraseña: '',
        rol: 'estandar',
    });

    const [fullName, setFullName] = useState('');
    const [showTipoCedulaPicker, setShowTipoCedulaPicker] = useState(false);
    const [showPrefixPicker, setShowPrefixPicker] = useState(false);
    const [errors, setErrors] = useState({});
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [showCargoPicker, setShowCargoPicker] = useState(false);
    const [showRolPicker, setShowRolPicker] = useState(false);
    const [createdUsuario, setCreatedUsuario] = useState(null);
    const [isFirstUser, setIsFirstUser] = useState(false);
    const [isServerOnline, setIsServerOnline] = useState(null);
    const [isRegistering, setIsRegistering] = useState(false);

    // Verificación de contraseña de desarrollador (solo para el primer usuario / admin)
    const DEV_PASSWORD = 'Admin123*';
    const [devPassword, setDevPassword] = useState('');
    const [devUnlocked, setDevUnlocked] = useState(false);
    const [devError, setDevError] = useState('');
    const [showDevPassword, setShowDevPassword] = useState(false);

    useEffect(() => {
        // 1. Verificar usuarios locales
        const count = getUserCount();
        setIsFirstUser(count === 0);

        // 2. Verificar estado del servidor (si el servidor está vacío, es el primer admin)
        checkServerConnectivity().then(online => {
            setIsServerOnline(online);
            if (online) {
                getSystemStatus().then(res => {
                    if (res.ok) {
                        // Si el servidor reporta que tiene usuarios, YA NO es el primer usuario
                        // del sistema global, aunque no tengamos usuarios locales.
                        setIsFirstUser(!res.hasUsers);
                        console.log(`[REG-STATUS] Server has users: ${res.hasUsers} -> isFirstUser: ${!res.hasUsers}`);
                    }
                });
            }
        });
    }, []);

    const [notifVisible, setNotifVisible] = useState(false);
    const [notifConfig, setNotifConfig] = useState({ title: '', message: '', type: 'primary', icon: 'info', onConfirm: () => { } });

    const showNotification = (title, message, type = 'success', icon = 'checkmark-circle-outline', onConfirm = () => { }) => {
        setNotifConfig({ title, message, type, icon, onConfirm });
        setNotifVisible(true);
    };

    const handleInputChange = (field, value) => {
        let finalValue = value;
        if (field === 'fullName') {
            // Filtrar solo letras y espacios
            const filteredValue = value.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ\s]/g, '');
            setFullName(filteredValue);
            const parts = filteredValue.trim().split(' ');
            const nombre = parts[0] || '';
            const apellido = parts.slice(1).join(' ') || '';
            setFormData(prev => ({ ...prev, nombre, apellido }));
        } else if (field === 'cedula') {
            const cleaned = value.replace(/\D/g, '');
            const maxLen = formData.tipoCedula === 'J' ? 9 : 8;
            if (cleaned.length <= maxLen) finalValue = cleaned;
            else return;

            if (!isFirstUser) setFormData(prev => ({ ...prev, cedula: finalValue, contraseña: finalValue }));
            else setFormData(prev => ({ ...prev, cedula: finalValue }));
        } else if (field === 'telefono') {
            const cleaned = value.replace(/\D/g, '');
            if (cleaned.length <= 7) finalValue = cleaned;
            else return;
            setFormData(prev => ({ ...prev, [field]: finalValue }));
        } else {
            setFormData(prev => ({ ...prev, [field]: finalValue }));
        }
        if (errors[field]) setErrors(prev => ({ ...prev, [field]: null }));
    };

    const handleCreateUser = () => {
        if (!fullName.trim().includes(' ') && !isFirstUser) {
            setErrors({ fullName: 'El nombre y apellido son obligatorios' });
            return;
        }

        if (isFirstUser) {
            const passRules = [
                checkPasswordLength(formData.contraseña),
                checkPasswordUpper(formData.contraseña),
                checkPasswordLower(formData.contraseña),
                checkPasswordNumber(formData.contraseña),
                checkPasswordSpecial(formData.contraseña)
            ];
            if (passRules.some(r => !r)) {
                setErrors({ contraseña: 'La contraseña no cumple con todas las reglas' });
                return;
            }
            if (formData.contraseña !== formData.confirmarContraseña) {
                setErrors({ confirmarContraseña: 'Las contraseñas no coinciden' });
                return;
            }
        }

        const validationErrors = validateUserFields(formData);
        if (Object.keys(validationErrors).length > 0) {
            setErrors(validationErrors);
            return;
        }

        const cedulaLimpia = formData.cedula.replace(/\D/g, '').trim();
        if (getUserByCedula(cedulaLimpia)) {
            setErrors({ cedula: 'Esta cédula ya está registrada' });
            return;
        }

        const usuario = generateUsuarioFromCedula(cedulaLimpia, formData.tipoCedula === 'E');
        if (getUserByUsername(usuario)) {
            setErrors({ cedula: 'Este usuario ya existe' });
            return;
        }

        const cedulaLimpiaFinal = formData.cedula.replace(/\D/g, '').trim();
        const cedulaFormateada = `${formData.tipoCedula}-${cedulaLimpiaFinal}`;

        showNotification(
            isFirstUser ? 'Confirmar Administrador' : 'Confirmar Registro',
            `¿Estás seguro de registrar al siguiente personal?\n\n• Nombre: ${formData.nombre.trim()} ${formData.apellido.trim()}\n• Cédula: ${cedulaFormateada}\n• Rol: ${isFirstUser ? 'Administrador' : (formData.rol === 'admin' ? 'Administrador' : 'Operador')}`,
            'primary',
            isFirstUser ? 'shield-checkmark-outline' : 'person-add-outline',
            () => proceedWithCreation(usuario)
        );
    };

    const proceedWithCreation = async (usuario) => {
        setIsRegistering(true);
        try {
            // Verificar conexión antes de intentar crear
            if (!isServerOnline) {
                showNotification(
                    'Sin Conexión',
                    'Se requiere conexión al servidor para registrar usuarios nuevos. Conéctate a la red e intenta de nuevo.',
                    'warning',
                    'wifi-outline'
                );
                return;
            }

            const cedulaLimpia = formData.cedula.replace(/\D/g, '').trim();
            const telCompleto = formData.telefono.trim() ? `${formData.prefijo}${formData.telefono}` : null;
            const cedulaFinal = `${formData.tipoCedula}-${cedulaLimpia}`;

            const userData = {
                usuario,
                contraseña: formData.contraseña,
                nombre: formData.nombre.trim(),
                apellido: formData.apellido.trim(),
                cedula: cedulaFinal,
                cargo: formData.cargo,
                telefono: telCompleto || null,
                rol: isFirstUser ? 'admin' : formData.rol,
                debeCambiarPass: isFirstUser ? false : true,
            };

            // 1. Intentar crear en el servidor primero (usando bootstrap si es el primero)
            let serverResult;
            if (isFirstUser) {
                serverResult = await bootstrapAdmin(userData);
            } else {
                serverResult = await createUserOnServer(userData);
            }

            if (!serverResult.ok) {
                showNotification('Error del Servidor', serverResult.error || 'No se pudo crear el usuario en el servidor.', 'danger', 'alert-circle-outline');
                return;
            }


            // 2. También guardar en SQLite local como caché (fallback offline)
            createUser(
                usuario,
                formData.contraseña,
                formData.nombre.trim(),
                formData.apellido.trim(),
                cedulaFinal,
                formData.cargo,
                telCompleto,
                isFirstUser ? 'admin' : formData.rol,
                isFirstUser ? 0 : 1
            );

            setCreatedUsuario(usuario);
        } catch (e) {
            showNotification('Error', e.message, 'danger', 'alert-circle-outline');
        } finally {
            setIsRegistering(false);
        }
    };

    const handleBack = () => navigation.goBack();

    // Verificar contraseña de desarrollador
    const handleDevPasswordCheck = () => {
        if (devPassword === DEV_PASSWORD) {
            setDevUnlocked(true);
            setDevError('');
        } else {
            setDevError('Contraseña incorrecta. Contacte al desarrollador.');
            setDevPassword('');
        }
    };

    // Gradiente dinámico
    const regGradient = isDark
        ? ['#000B18', '#001A33', '#002B52']
        : ['#0055A0', '#003366'];

    return (
        <LinearGradient colors={regGradient} style={styles.container}>
            <StatusBar style="light" />
            <SafeAreaView style={styles.safeArea}>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
                    <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                        <View style={[styles.card, { backgroundColor: colors.menuCard }, createdUsuario && styles.successCard]}>
                            {isRegistering && (
                                <View style={[styles.loadingOverlay, { backgroundColor: isDark ? 'rgba(0,11,24,0.9)' : 'rgba(255,255,255,0.9)' }]}>
                                    <View style={styles.loadingContent}>
                                        <Text style={[styles.loadingText, { color: colors.primary }]}>Procesando registro...</Text>
                                        <Text style={[styles.loadingSubtext, { color: colors.textSecondary }]}>Por favor, espere un momento</Text>
                                    </View>
                                </View>
                            )}

                            {/* === PANTALLA DE VERIFICACIÓN DE CONTRASEÑA DEL DESARROLLADOR === */}
                            {isFirstUser && !devUnlocked && !createdUsuario ? (
                                <View style={styles.devGateContainer}>
                                    <View style={[styles.devIconBox, { backgroundColor: isDark ? colors.surfaceSecondary : '#EBF8FF', borderColor: isDark ? colors.border : '#BEE3F8' }]}>
                                        <Ionicons name="shield-checkmark" size={36} color={colors.primary} />
                                    </View>
                                    <Text style={[styles.devGateTitle, { color: colors.text }]}>Acceso Restringido</Text>
                                    <Text style={[styles.devGateSubtitle, { color: colors.textSecondary }]}>
                                        El registro del Administrador principal requiere autorización del desarrollador.
                                    </Text>

                                    <View style={[styles.devBadge, { backgroundColor: isDark ? 'rgba(90, 95, 207, 0.2)' : '#EEF2FF' }]}>
                                        <Ionicons name="lock-closed" size={13} color={isDark ? '#7F84F1' : '#5A5FCF'} />
                                        <Text style={[styles.devBadgeText, { color: isDark ? '#7F84F1' : '#5A5FCF' }]}>Solo para el Administrdor</Text>
                                    </View>

                                    <Text style={[styles.devInputLabel, { color: colors.textTertiary }]}>CONTRASEÑA DEL DESARROLLADOR</Text>
                                    <View style={[styles.devInputContainer, { backgroundColor: colors.searchBg, borderColor: colors.border }, devError ? styles.inputError : null]}>
                                        <Ionicons name="key-outline" size={20} color={colors.textTertiary} />
                                        <TextInput
                                            style={[styles.textInput, { color: colors.text }]}
                                            placeholder="Ingrese la clave"
                                            placeholderTextColor={colors.searchPlaceholder}
                                            secureTextEntry={!showDevPassword}
                                            value={devPassword}
                                            onChangeText={(v) => { setDevPassword(v); setDevError(''); }}
                                            onSubmitEditing={handleDevPasswordCheck}
                                            returnKeyType="done"
                                            autoFocus
                                        />
                                        <TouchableOpacity onPress={() => setShowDevPassword(!showDevPassword)}>
                                            <Ionicons name={showDevPassword ? 'eye-off' : 'eye'} size={22} color={colors.textTertiary} />
                                        </TouchableOpacity>
                                    </View>
                                    {devError ? (
                                        <View style={styles.devErrorRow}>
                                            <Ionicons name="alert-circle-outline" size={14} color="#E53E3E" />
                                            <Text style={styles.devErrorText}>{devError}</Text>
                                        </View>
                                    ) : null}

                                    <TouchableOpacity style={[styles.devBtn, { backgroundColor: colors.primary, shadowColor: colors.primary }]} onPress={handleDevPasswordCheck}>
                                        <Ionicons name="lock-open-outline" size={18} color="white" />
                                        <Text style={styles.devBtnText}>Verificar Acceso</Text>
                                    </TouchableOpacity>

                                    <TouchableOpacity style={styles.devBackBtn} onPress={handleBack}>
                                        <Ionicons name="arrow-back" size={16} color={colors.textTertiary} />
                                        <Text style={[styles.devBackBtnText, { color: colors.textTertiary }]}>Volver al inicio</Text>
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                <>
                                    {!createdUsuario ? (
                                        <>
                                            <View style={styles.header}>
                                                <TouchableOpacity onPress={handleBack} style={styles.backBtn}>
                                                    <Ionicons name="arrow-back" size={24} color={colors.textTertiary} />
                                                </TouchableOpacity>
                                                <View style={styles.headerTitleContainer}>
                                                    <View style={[styles.headerIconBox, { backgroundColor: isDark ? colors.surfaceSecondary : '#EBF8FF' }]}>
                                                        <Ionicons name="person-add" size={20} color={colors.primary} />
                                                    </View>
                                                    <Text style={[styles.title, { color: colors.text }]}>Nuevo Usuario</Text>
                                                </View>
                                                <View style={{ width: 40 }} />
                                            </View>

                                            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Complete los datos del personal para generar su acceso corporativo.</Text>

                                            <View style={styles.form}>
                                                <Text style={[styles.inputLabel, { color: colors.textTertiary }]}>NOMBRE Y APELLIDO</Text>
                                                <View style={[styles.inputContainer, { backgroundColor: colors.searchBg, borderColor: colors.border }, (errors.nombre || errors.apellido || errors.fullName) && styles.inputError]}>
                                                    <Ionicons name="person-outline" size={20} color={colors.textTertiary} />
                                                    <TextInput
                                                        style={[styles.textInput, { color: colors.text }]}
                                                        placeholder="Nombre completo"
                                                        placeholderTextColor={colors.searchPlaceholder}
                                                        value={fullName}
                                                        onChangeText={(v) => handleInputChange('fullName', v)}
                                                    />
                                                </View>
                                                {(errors.nombre || errors.apellido || errors.fullName) && <Text style={styles.errorMsg}>{errors.nombre || errors.apellido || errors.fullName}</Text>}

                                                <Text style={[styles.inputLabel, { color: colors.textTertiary }]}>CÉDULA DE IDENTIDAD</Text>
                                                <View style={[styles.inputContainer, { backgroundColor: colors.searchBg, borderColor: colors.border }, errors.cedula && styles.inputError]}>
                                                    <TouchableOpacity style={styles.prefixTrigger} onPress={() => setShowTipoCedulaPicker(!showTipoCedulaPicker)}>
                                                        <Text style={[styles.prefixText, { color: colors.primary }]}>{formData.tipoCedula}</Text>
                                                        <Ionicons name="chevron-down" size={14} color={colors.textSecondary} />
                                                    </TouchableOpacity>
                                                    <View style={[styles.divider, { backgroundColor: colors.border }]} />
                                                    <TextInput
                                                        style={[styles.textInput, { color: colors.text }]}
                                                        placeholder="Ej: 11.523.967"
                                                        placeholderTextColor={colors.searchPlaceholder}
                                                        keyboardType="numeric"
                                                        value={formatCedula(`${formData.tipoCedula}-${formData.cedula}`).replace(/^[VEJ]-/, '')}
                                                        onChangeText={(v) => handleInputChange('cedula', v)}
                                                    />
                                                </View>
                                                {errors.cedula && <Text style={styles.errorMsg}>{errors.cedula}</Text>}
                                                {showTipoCedulaPicker && (
                                                    <View style={[styles.dropdownBox, { backgroundColor: colors.menuCard, borderColor: colors.border }]}>
                                                        {['V', 'E', 'J'].map(t => (
                                                            <TouchableOpacity key={t} style={[styles.dropdownItem, { borderBottomColor: colors.border }]} onPress={() => { setFormData(prev => ({ ...prev, tipoCedula: t })); setShowTipoCedulaPicker(false); }}>
                                                                <Text style={[styles.dropdownText, { color: colors.textSecondary }]}>{t} - {t === 'V' ? 'Venezolano' : t === 'E' ? 'Extranjero' : 'Jurídico'}</Text>
                                                            </TouchableOpacity>
                                                        ))}
                                                    </View>
                                                )}

                                                {!isFirstUser && (
                                                    <>
                                                        <Text style={[styles.inputLabel, { color: colors.textTertiary }]}>TIPO DE USUARIO (ROL)</Text>
                                                        <TouchableOpacity style={[styles.inputContainer, { backgroundColor: colors.searchBg, borderColor: colors.border }]} onPress={() => setShowRolPicker(!showRolPicker)}>
                                                            <Ionicons name="shield-outline" size={20} color={colors.textTertiary} />
                                                            <Text style={[styles.textInput, { color: colors.text }]}>{formData.rol === 'admin' ? 'Administrador' : 'Estandar'}</Text>
                                                            <Ionicons name="chevron-down" size={20} color={colors.textTertiary} />
                                                        </TouchableOpacity>
                                                        {showRolPicker && (
                                                            <View style={[styles.dropdownBox, { backgroundColor: colors.menuCard, borderColor: colors.border }]}>
                                                                {['estandar', 'admin'].map(r => (
                                                                    <TouchableOpacity key={r} style={[styles.dropdownItem, { borderBottomColor: colors.border }]} onPress={() => { setFormData(prev => ({ ...prev, rol: r })); setShowRolPicker(false); }}>
                                                                        <Text style={[styles.dropdownText, { color: colors.textSecondary }]}>{r === 'admin' ? 'Administrador' : 'Estandar'}</Text>
                                                                    </TouchableOpacity>
                                                                ))}
                                                            </View>
                                                        )}
                                                    </>
                                                )}

                                                <Text style={[styles.inputLabel, { color: colors.textTertiary }]}>CARGO</Text>
                                                <TouchableOpacity style={[styles.inputContainer, { backgroundColor: colors.searchBg, borderColor: colors.border }, errors.cargo && styles.inputError]} onPress={() => setShowCargoPicker(!showCargoPicker)}>
                                                    <Ionicons name="briefcase-outline" size={20} color={colors.textTertiary} />
                                                    <Text style={[styles.textInput, { color: formData.cargo ? colors.text : colors.searchPlaceholder }]}>{formData.cargo || 'Seleccione un cargo'}</Text>
                                                    <Ionicons name="chevron-down" size={20} color={colors.textTertiary} />
                                                </TouchableOpacity>
                                                {errors.cargo && <Text style={styles.errorMsg}>{errors.cargo}</Text>}
                                                {showCargoPicker && (
                                                    <View style={[styles.dropdownBox, { backgroundColor: colors.menuCard, borderColor: colors.border }]}>
                                                        <ScrollView style={{ maxHeight: 150 }} nestedScrollEnabled>
                                                            {CARGOS_PERMITIDOS.map(c => (
                                                                <TouchableOpacity key={c} style={[styles.dropdownItem, { borderBottomColor: colors.border }]} onPress={() => { setFormData(prev => ({ ...prev, cargo: c })); setShowCargoPicker(false); }}>
                                                                    <Text style={[styles.dropdownText, { color: colors.textSecondary }]}>{c}</Text>
                                                                </TouchableOpacity>
                                                            ))}
                                                        </ScrollView>
                                                    </View>
                                                )}

                                                <View style={styles.phoneRow}>
                                                    <TouchableOpacity style={[styles.phonePrefix, { backgroundColor: isDark ? colors.surfaceSecondary : '#EBF8FF' }]} onPress={() => setShowPrefixPicker(!showPrefixPicker)}>
                                                        <Text style={[styles.prefixText, { color: colors.primary }]}>{formData.prefijo}</Text>
                                                        <Ionicons name="chevron-down" size={14} color={colors.textSecondary} />
                                                    </TouchableOpacity>
                                                    <View style={[styles.phoneInputBox, { backgroundColor: colors.searchBg, borderColor: colors.border }]}>
                                                        <TextInput
                                                            style={[styles.textInput, { color: colors.text }]}
                                                            placeholder="123.45.67"
                                                            placeholderTextColor={colors.searchPlaceholder}
                                                            keyboardType="numeric"
                                                            value={formatPhone7(formData.telefono)}
                                                            onChangeText={(v) => handleInputChange('telefono', v)}
                                                        />
                                                    </View>
                                                </View>
                                                {showPrefixPicker && (
                                                    <View style={[styles.dropdownBox, { backgroundColor: colors.menuCard, borderColor: colors.border }]}>
                                                        {['0412', '0414', '0424', '0416', '0426'].map(p => (
                                                            <TouchableOpacity key={p} style={[styles.dropdownItem, { borderBottomColor: colors.border }]} onPress={() => { setFormData(prev => ({ ...prev, prefijo: p })); setShowPrefixPicker(false); }}>
                                                                <Text style={[styles.dropdownText, { color: colors.textSecondary }]}>{p}</Text>
                                                            </TouchableOpacity>
                                                        ))}
                                                    </View>
                                                )}

                                                {isFirstUser && (
                                                    <>
                                                        <Text style={[styles.inputLabel, { color: colors.textTertiary }]}>NUEVA CONTRASEÑA</Text>
                                                        <View style={[styles.inputContainer, { backgroundColor: colors.searchBg, borderColor: colors.border }, errors.contraseña && styles.inputError]}>
                                                            <Ionicons name="lock-closed-outline" size={20} color={colors.textTertiary} />
                                                            <TextInput style={[styles.textInput, { color: colors.text }]} placeholder="Min. 8 caracteres" placeholderTextColor={colors.searchPlaceholder} secureTextEntry={!showPassword} value={formData.contraseña} onChangeText={(v) => handleInputChange('contraseña', v)} />
                                                            <TouchableOpacity onPress={() => setShowPassword(!showPassword)}><Ionicons name={showPassword ? "eye-off" : "eye"} size={22} color={colors.textTertiary} /></TouchableOpacity>
                                                        </View>
                                                        {formData.contraseña.length > 0 && (
                                                            <>
                                                                <Text style={[styles.inputLabel, { color: colors.textTertiary }]}>CONFIRMAR CONTRASEÑA</Text>
                                                                <View style={[styles.inputContainer, { backgroundColor: colors.searchBg, borderColor: colors.border }, errors.confirmarContraseña && styles.inputError]}>
                                                                    <Ionicons name="checkmark-done" size={20} color={colors.textTertiary} />
                                                                    <TextInput style={[styles.textInput, { color: colors.text }]} placeholder="Repite la contraseña" placeholderTextColor={colors.searchPlaceholder} secureTextEntry={!showConfirmPassword} value={formData.confirmarContraseña} onChangeText={(v) => handleInputChange('confirmarContraseña', v)} />
                                                                    <TouchableOpacity onPress={() => setShowConfirmPassword(!showConfirmPassword)}><Ionicons name={showConfirmPassword ? "eye-off" : "eye"} size={20} color={colors.primary} /></TouchableOpacity>
                                                                </View>
                                                                <View style={[styles.rules, { backgroundColor: isDark ? colors.surfaceSecondary : '#F7FAFC', borderLeftColor: colors.primary }]}>
                                                                    <Text style={[styles.rulesTitle, { color: colors.text }]}>Reglas de seguridad:</Text>
                                                                    <View style={styles.rulesGrid}>
                                                                        <RuleItem label="Mínimo 8 caracteres" fulfilled={checkPasswordLength(formData.contraseña)} colors={colors} />
                                                                        <RuleItem label="1 Mayúscula" fulfilled={checkPasswordUpper(formData.contraseña)} colors={colors} />
                                                                        <RuleItem label="1 Minúscula" fulfilled={checkPasswordLower(formData.contraseña)} colors={colors} />
                                                                        <RuleItem label="1 Número" fulfilled={checkPasswordNumber(formData.contraseña)} colors={colors} />
                                                                        <RuleItem label="1 Caracter especial (*,@,#,etc)" fulfilled={checkPasswordSpecial(formData.contraseña)} colors={colors} />
                                                                    </View>
                                                                </View>
                                                                {formData.confirmarContraseña.length > 0 && (
                                                                    <View style={styles.validationRow}>
                                                                        <Ionicons name={formData.contraseña === formData.confirmarContraseña ? "checkmark-circle" : "alert-circle-outline"} size={14} color={formData.contraseña === formData.confirmarContraseña ? "#38A169" : "#E53E3E"} />
                                                                        <Text style={[styles.ruleText, { color: formData.contraseña === formData.confirmarContraseña ? '#38A169' : '#E53E3E' }]}>{formData.contraseña === formData.confirmarContraseña ? "Las contraseñas coinciden" : "Las contraseñas no coinciden"}</Text>
                                                                    </View>
                                                                )}
                                                            </>
                                                        )}
                                                    </>
                                                )}

                                                <TouchableOpacity style={[styles.mainBtn, { backgroundColor: colors.primary, shadowColor: colors.primary }]} onPress={handleCreateUser}>
                                                    <Text style={styles.mainBtnText}>REGISTRAR</Text>
                                                </TouchableOpacity>
                                            </View>
                                        </>
                                    ) : (
                                        <View style={styles.successWrapper}>
                                            <View style={styles.successIconBox}><Ionicons name="checkmark" size={35} color="white" /></View>
                                            <Text style={[styles.successHeading, { color: colors.text }]}>¡Usuario Creado!</Text>
                                            <View style={[styles.corpUserBox, { backgroundColor: isDark ? colors.surfaceSecondary : '#F8FAFC', borderColor: colors.border }]}>
                                                <Text style={[styles.corpUserLabel, { color: colors.textTertiary }]}>USUARIO CORPORATIVO</Text>
                                                <Text style={[styles.corpUserValue, { color: colors.primary }]}>{createdUsuario}</Text>
                                            </View>
                                            <View style={[styles.warningBox, { backgroundColor: isDark ? 'rgba(255, 249, 219, 0.1)' : '#FFF9DB', borderColor: isDark ? 'rgba(255, 243, 191, 0.3)' : '#FFF3BF' }]}>
                                                <Ionicons name="warning-outline" size={22} color={isDark ? '#ECC94B' : '#856404'} />
                                                <Text style={[styles.warningText, { color: isDark ? '#ECC94B' : '#856404' }]}>
                                                    {isFirstUser ? "Guarde bien su contraseña de administrador." : "Comparta este usuario al personal.\nLa contraseña es su número de cédula."}
                                                </Text>
                                            </View>
                                            <TouchableOpacity style={[styles.understoodBtn, { backgroundColor: colors.primary }]} onPress={() => {
                                                if (isFirstUser) {
                                                    navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
                                                } else {
                                                    navigation.goBack();
                                                }
                                            }}>
                                                <Text style={styles.understoodBtnText}>Entendido</Text>
                                            </TouchableOpacity>
                                        </View>
                                    )}
                                </>
                            )}
                        </View>
                    </ScrollView>
                </KeyboardAvoidingView>

                {notifVisible && (
                    <ConfirmModal
                        visible={notifVisible}
                        onClose={() => setNotifVisible(false)}
                        {...notifConfig}
                        confirmText="Aceptar"
                        onConfirm={() => {
                            const action = notifConfig.onConfirm;
                            setNotifVisible(false);
                            if (action) {
                                setTimeout(() => { action(); }, 150);
                            }
                        }}
                    />
                )}
            </SafeAreaView>
        </LinearGradient>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    safeArea: { flex: 1 },
    scrollContent: { padding: 15, flexGrow: 1, justifyContent: 'center' },
    card: { borderRadius: 30, padding: 20, width: '100%', maxWidth: 420, alignSelf: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.1, shadowRadius: 20, elevation: 10, borderWidth: 0.5 },
    successCard: { padding: 30 },

    loadingOverlay: {
        ...StyleSheet.absoluteFillObject,
        zIndex: 999,
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 30,
    },
    loadingContent: {
        alignItems: 'center',
        gap: 10,
    },
    loadingText: {
        fontSize: 18,
        fontWeight: 'bold',
    },
    loadingSubtext: {
        fontSize: 14,
    },

    // === DEV GATE STYLES ===
    devGateContainer: {
        alignItems: 'center',
        paddingVertical: 10,
        paddingHorizontal: 5,
        gap: 12,
    },
    devIconBox: {
        width: 72,
        height: 72,
        borderRadius: 22,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 4,
        borderWidth: 2,
    },
    devGateTitle: {
        fontSize: 22,
        fontWeight: 'bold',
        textAlign: 'center',
    },
    devGateSubtitle: {
        fontSize: 13,
        textAlign: 'center',
        lineHeight: 19,
        paddingHorizontal: 10,
    },
    devBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 12,
        paddingVertical: 5,
        borderRadius: 20,
    },
    devBadgeText: {
        fontSize: 12,
        fontWeight: '600',
    },
    devInputLabel: {
        alignSelf: 'flex-start',
        fontSize: 11,
        fontWeight: 'bold',
        letterSpacing: 0.5,
        marginBottom: 6,
        width: '100%',
    },
    devInputContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 12,
        borderWidth: 0.5,
        paddingHorizontal: 15,
        height: 52,
        gap: 10,
        width: '100%',
    },
    devErrorRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        alignSelf: 'flex-start',
    },
    devErrorText: {
        color: '#E53E3E',
        fontSize: 12,
    },
    devBtn: {
        height: 52,
        borderRadius: 14,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        gap: 8,
        marginTop: 6,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.25,
        shadowRadius: 8,
        elevation: 5,
    },
    devBtnText: {
        color: 'white',
        fontSize: 16,
        fontWeight: 'bold',
    },
    devBackBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 8,
        marginTop: 4,
    },
    devBackBtnText: {
        fontSize: 14,
    },

    // === FORM STYLES ===
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
    headerTitleContainer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    headerIconBox: { padding: 8, borderRadius: 10 },
    title: { fontSize: 20, fontWeight: 'bold' },
    backBtn: { padding: 5 },
    subtitle: { fontSize: 13, textAlign: 'center', lineHeight: 18, marginBottom: 15 },
    form: { width: '100%', gap: 12 },
    inputLabel: { fontSize: 11, fontWeight: 'bold', letterSpacing: 0.5, marginBottom: 6 },
    inputContainer: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderWidth: 0.5, paddingHorizontal: 15, height: 48, gap: 10 },
    inputError: { borderColor: '#FEB2B2', backgroundColor: 'rgba(255, 245, 245, 0.4)' },
    textInput: { flex: 1, fontSize: 15 },
    prefixTrigger: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    prefixText: { fontSize: 16, fontWeight: 'bold' },
    divider: { width: 1, height: 20 },
    errorMsg: { color: '#E53E3E', fontSize: 11, marginTop: -10, marginLeft: 5 },
    dropdownBox: { borderRadius: 12, borderWidth: 0.5, marginTop: -10, elevation: 5, zIndex: 10 },
    dropdownItem: { padding: 14, borderBottomWidth: 0.3 },
    dropdownText: { fontSize: 14 },
    phoneRow: { flexDirection: 'row', gap: 10 },
    phonePrefix: { borderRadius: 12, paddingHorizontal: 12, height: 48, justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: 5 },
    phoneInputBox: { flex: 1, borderRadius: 12, borderWidth: 0.5, paddingHorizontal: 15, height: 48, justifyContent: 'center' },
    mainBtn: { height: 52, borderRadius: 14, justifyContent: 'center', alignItems: 'center', marginTop: 10, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2 },
    mainBtnText: { color: 'white', fontSize: 16, fontWeight: 'bold' },
    rules: { padding: 12, borderRadius: 14, borderLeftWidth: 4, marginTop: 5 },
    rulesTitle: { fontSize: 11, fontWeight: 'bold', marginBottom: 8 },
    rulesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    ruleRow: { flexDirection: 'row', alignItems: 'center', gap: 5, width: '47%' },
    ruleText: { fontSize: 10 },
    ruleFulfilled: { color: '#38A169', fontWeight: '600' },
    validationRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5, marginLeft: 5 },
    successWrapper: { alignItems: 'center' },
    successIconBox: { backgroundColor: '#48BB78', width: 60, height: 60, borderRadius: 30, justifyContent: 'center', alignItems: 'center', marginBottom: 20 },
    successHeading: { fontSize: 28, fontWeight: 'bold', marginBottom: 25 },
    corpUserBox: { width: '100%', borderRadius: 20, padding: 25, alignItems: 'center', marginBottom: 20, borderWidth: 0.5 },
    corpUserLabel: { fontSize: 12, fontWeight: 'bold', letterSpacing: 1, marginBottom: 12 },
    corpUserValue: { fontSize: 36, fontWeight: 'bold', letterSpacing: 2 },
    warningBox: { width: '100%', borderRadius: 15, padding: 15, flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 25, borderWidth: 0.5 },
    warningText: { flex: 1, fontSize: 14, lineHeight: 20 },
    understoodBtn: { width: '100%', height: 58, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
    understoodBtnText: { color: 'white', fontSize: 18, fontWeight: 'bold' },
});
