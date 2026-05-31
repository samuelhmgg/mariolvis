import React, { useState, useEffect, useCallback } from 'react';
import {
    StyleSheet, Text, View, TouchableOpacity,
    ScrollView, Platform, ActivityIndicator, Alert,
    TextInput, Modal, KeyboardAvoidingView
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useTheme } from '../context/ThemeContext';
import { useNotifications } from '../context/NotificationContext';

import { getUserById } from '../services/userService';
import { getSiguienteNomenclatura, syncEquiposWithAD, registrarVerificacion } from '../services/equipoApiService';
import { getNombreDepartamentosOnline, getDepartamentosOnline } from '../services/departamentoApiService';
import { getNextNomenclaturaLocal, getAllEquiposLocal } from '../services/equipoLocalService';
import {
    createDepartamentoOnline,
    updateDepartamentoOnline,
    deleteDepartamentoOnline,
} from '../services/departamentoApiService';
import GlobalHeader from '../components/GlobalHeader';
import ConfirmModal from '../components/ConfirmModal';
import SuccessOverlay from '../components/SuccessOverlay';
import { guardarEquipoCadafeSingle, saveEquiposCadafeLocal } from '../services/cadafeService';
import { syncEquiposLocal } from '../services/equipoApiService';
import { API_BASE_URL, networkStatus, checkServerConnectivity } from '../config/api';

/**
 * Pantalla de Generación de Nomenclaturas.
 * Permite reservar dinámicamente correlativos para equipos según su departamento.
 * Además, contiene el módulo de Gestión de Departamentos (Solo para administradores) 
 * y la interfaz de importación heredada.
 */

const isWeb = Platform.OS === 'web';

// ─── Modal de edición/creación de departamento ────────────────────────────────
function DepartamentoFormModal({ visible, departamento, onClose, onSave }) {
    const { colors, isDark } = useTheme();
    const [nombre, setNombre] = useState('');
    const [siglaText, setSiglaText] = useState('');
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');

    useEffect(() => {
        if (visible) {
            setNombre(departamento ? departamento.nombre : '');
            setSiglaText(departamento ? (departamento.siglas?.[0] || '') : '');
            setFormError('');
        }
    }, [visible, departamento]);

    const handleSave = async () => {
        const nombreTrim = nombre.trim();
        const siglaTrim = siglaText.trim().toUpperCase();

        if (!nombreTrim) { setFormError('El nombre es obligatorio.'); return; }
        if (!siglaTrim) { setFormError('La sigla es obligatoria.'); return; }
        if (/\s/.test(siglaTrim)) { setFormError('La sigla no puede contener espacios.'); return; }

        setSaving(true);
        setFormError('');
        const result = departamento
            ? await updateDepartamentoOnline(departamento._id, nombreTrim, [siglaTrim])
            : await createDepartamentoOnline(nombreTrim, [siglaTrim]);
        setSaving(false);

        if (!result.ok) {
            setFormError(result.error || 'Error al guardar.');
            return;
        }
        onSave(result.departamento);
    };

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={styles.modalOverlay}
            >
                <View style={[styles.formModal, { backgroundColor: colors.menuCard }]}>
                    {/* Header */}
                    <View style={[styles.formModalHeader, { backgroundColor: isDark ? colors.surfaceSecondary : '#FAF5FF', borderBottomColor: colors.border }]}>
                        <View style={[styles.formModalIconBox, { backgroundColor: isDark ? colors.surfaceTertiary : '#EBF4FF' }]}>
                            <Ionicons name={departamento ? 'create-outline' : 'add-circle-outline'} size={22} color={isDark ? "#FFFFFF" : colors.primary} />
                        </View>
                        <Text style={[styles.formModalTitle, { color: colors.text }]}>
                            {departamento ? 'Editar Departamento' : 'Nuevo Departamento'}
                        </Text>
                        <TouchableOpacity onPress={onClose} style={styles.formModalClose}>
                            <Ionicons name="close" size={22} color={colors.textTertiary} />
                        </TouchableOpacity>
                    </View>

                    {/* Body */}
                    <View style={styles.formModalBody}>
                        <Text style={[styles.formLabel, { color: colors.textSecondary }]}>Nombre del Departamento</Text>
                        <TextInput
                            style={[styles.formInput, { backgroundColor: colors.searchBg, borderColor: colors.border, color: colors.text }]}
                            value={nombre}
                            onChangeText={setNombre}
                            placeholder="Ej: Talento Humano"
                            placeholderTextColor={colors.searchPlaceholder}
                            autoCapitalize="words"
                        />

                        <Text style={[styles.formLabel, { marginTop: 14, color: colors.textSecondary }]}>Sigla del Departamento</Text>
                        <TextInput
                            style={[styles.formInput, { backgroundColor: colors.searchBg, borderColor: colors.border, color: colors.text }]}
                            value={siglaText}
                            onChangeText={t => setSiglaText(t.replace(/\s/g, '').toUpperCase())}
                            placeholder="Ej: TH"
                            placeholderTextColor={colors.searchPlaceholder}
                            autoCapitalize="characters"
                            maxLength={10}
                        />
                        <Text style={[styles.formHint, { color: colors.textTertiary }]}>
                            Esta sigla se usará como prefijo en las nomenclaturas generadas.
                        </Text>

                        {formError ? (
                            <View style={styles.formErrorBox}>
                                <Ionicons name="alert-circle-outline" size={16} color="#E53E3E" />
                                <Text style={styles.formErrorText}>{formError}</Text>
                            </View>
                        ) : null}
                    </View>

                    {/* Footer */}
                    <View style={[styles.formModalFooter, { borderTopColor: colors.border }]}>
                        <TouchableOpacity style={[styles.formCancelBtn, { backgroundColor: isDark ? colors.surfaceSecondary : '#F7FAFC' }]} onPress={onClose} disabled={saving}>
                            <Text style={[styles.formCancelText, { color: colors.textSecondary }]}>Cancelar</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={[styles.formSaveBtn, { backgroundColor: colors.primary }]} onPress={handleSave} disabled={saving}>
                            {saving
                                ? <ActivityIndicator color="white" size="small" />
                                : <Text style={styles.formSaveText}>{departamento ? 'Guardar Cambios' : 'Crear Departamento'}</Text>
                            }
                        </TouchableOpacity>
                    </View>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

// ─── Pantalla Principal ───────────────────────────────────────────────────────
export default function AgregarNomenclaturaScreen({ route }) {
    const initialUser = route.params?.user || {};
    const [user, setUser] = useState(initialUser);
    const navigation = useNavigation();
    const { colors, isDark } = useTheme();
    const { addNotification } = useNotifications();

    const isAdmin = user?.rol === 'admin';

    const [selectedDepto, setSelectedDepto] = useState('');
    const [selectedDominio, setSelectedDominio] = useState('ELEVAL');
    const [showDeptoFilter, setShowDeptoFilter] = useState(false);
    const [departamentos, setDepartamentos] = useState([]);
    const [loadingDepts, setLoadingDepts] = useState(true);
    const [siguienteNom, setSiguienteNom] = useState('');
    const [loading, setLoading] = useState(false);
    const [syncing, setSyncing] = useState(false);
    const [apiError, setApiError] = useState('');

    const [confirmModal, setConfirmModal] = useState({ visible: false, title: '', message: '', type: 'primary', icon: 'sync-circle-outline' });
    const [successMsg, setSuccessMsg] = useState('');
    const [showSuccess, setShowSuccess] = useState(false);

    // ─── Estado de gestión de departamentos (admin) ───────────────────────────
    const [showGestion, setShowGestion] = useState(false);
    const [formModalVisible, setFormModalVisible] = useState(false);
    const [editingDepto, setEditingDepto] = useState(null); // null = crear nuevo
    const [showBackToTop, setShowBackToTop] = useState(false);
    const scrollRef = React.useRef(null);

    const cargarDepartamentos = useCallback(() => {
        setLoadingDepts(true);
        getDepartamentosOnline().then(res => {
            if (res.ok) {
                setDepartamentos(res.departamentos);
            } else {
                setApiError('Error al cargar departamentos del servidor');
            }
        }).finally(() => setLoadingDepts(false));
    }, []);

    useFocusEffect(
        useCallback(() => {
            const refreshed = getUserById(user.id);
            if (refreshed) setUser(refreshed);
            handleReset();
            cargarDepartamentos();

            if (networkStatus.isOnline === false) {
                setApiError('Modo offline — datos locales');
            } else if (networkStatus.isOnline === null) {
                setApiError('Verificando red...');
            } else {
                setApiError('');
            }
        }, [user.id])
    );

    const handleReset = useCallback(() => {
        setSelectedDepto('');
        setSiguienteNom('');
        setApiError('');
    }, []);

    useEffect(() => {
        const syncInterval = setInterval(() => {
            if (networkStatus.isOnline === false) {
                setApiError('Modo offline — datos locales');
            } else if (networkStatus.isOnline === null) {
                setApiError('Verificando red...');
            } else if (apiError.includes('offline') || apiError.includes('Verificando')) {
                setApiError('');
            }
        }, 3000);
        return () => clearInterval(syncInterval);
    }, [apiError]);

    useEffect(() => {
        if (!selectedDepto) {
            setSiguienteNom('');
            if (networkStatus.isOnline !== false) setApiError('');
            return;
        }

        const deptoInfo = departamentos.find(d => d.nombre === selectedDepto);
        const sigla = deptoInfo ? deptoInfo.siglas[0] : (selectedDepto || '').substring(0, 3).toUpperCase();
        
        const executeFetch = () => {
            const localValue = getNextNomenclaturaLocal(sigla);
            setSiguienteNom(localValue);
            setApiError('Cargando de red...');

            setLoading(true);
            getSiguienteNomenclatura(sigla)
                .then(data => {
                    if (data.ok) {
                        setSiguienteNom(data.siguiente);
                        setApiError('');
                    } else {
                        setApiError('Modo offline — datos locales');
                    }
                })
                .catch(() => {
                    setApiError('Modo offline — datos locales');
                    setSiguienteNom(localValue);
                })
                .finally(() => setLoading(false));
        };

        // Si está offline, advertir antes de mostrar
        if (networkStatus.isOnline === false) {
            setConfirmModal({
                visible: true,
                title: 'Advertencia de Precisión',
                message: 'Se encuentra en modo Offline. La nomenclatura mostrada podría no ser totalmente acertada ya que no se encuentra en la red corporativa para validar duplicados globales.',
                confirmText: 'Entendido',
                type: 'warning',
                icon: 'cloud-offline-outline',
                singleButton: true,
                onConfirm: () => {
                    setConfirmModal(prev => ({ ...prev, visible: false }));
                    executeFetch();
                }
            });
        } else {
            executeFetch();
        }
    }, [selectedDepto]);

    const handleSync = async () => {
        if (!siguienteNom || syncing) return;
        setSyncing(true);

        const isOnline = await checkServerConnectivity();

        if (!isOnline) {
            setSyncing(false);
            setConfirmModal({
                visible: true,
                title: 'Modo Offline',
                message: 'No se puede validar en el Directorio Activo sin conexión. La nomenclatura se ha reservado localmente pero requiere sincronización posterior.',
                confirmText: 'Entendido',
                type: 'warning',
                icon: 'cloud-offline-outline',
                onConfirm: () => setConfirmModal({ ...confirmModal, visible: false })
            });
            return;
        }

        try {
            await syncEquiposWithAD();
            const exists = getAllEquiposLocal().some(eq => eq.nomenclatura.toUpperCase() === siguienteNom.toUpperCase());

            if (exists) {
                // Registrar la verificación del equipo con el usuario actual (fire‑and‑forget)
                registrarVerificacion(siguienteNom, 'ELEVAL').catch(err => console.warn('Error al registrar verificación:', err.message));
                setShowSuccess(true);
                setTimeout(() => handleReset(), 2000);
            } else {
                setConfirmModal({
                    visible: true,
                    title: 'Pendiente en AD',
                    message: `La nomenclatura ${siguienteNom} aún no se propaga en el Directorio Activo. Verifica la unión al dominio del equipo físico.`,
                    confirmText: 'Aceptar',
                    type: 'warning',
                    icon: 'time-outline',
                    onConfirm: () => setConfirmModal({ ...confirmModal, visible: false })
                });
            }
        } catch (error) {
            setConfirmModal({
                visible: true,
                title: 'Error de Servidor',
                message: 'El servidor central no responde. Inténtalo más tarde.',
                confirmText: 'Aceptar',
                type: 'danger',
                icon: 'alert-circle-outline',
                onConfirm: () => setConfirmModal({ ...confirmModal, visible: false })
            });
        } finally {
            setSyncing(false);
        }
    };

    // ─── Handlers de gestión de departamentos ─────────────────────────────────

    const handleOpenCreate = () => {
        setEditingDepto(null);
        setFormModalVisible(true);
    };

    const handleOpenEdit = (dep) => {
        setEditingDepto(dep);
        setFormModalVisible(true);
    };

    const handleFormSave = (savedDepto) => {
        setFormModalVisible(false);
        const msg = editingDepto
            ? `Departamento "${savedDepto.nombre}" actualizado.`
            : `Departamento "${savedDepto.nombre}" creado correctamente.`;
        setSuccessMsg(msg);
        setShowSuccess(true);
        cargarDepartamentos(); // refrescar lista
    };

    const handleDeleteDepto = (dep) => {
        setConfirmModal({
            visible: true,
            title: '¿Eliminar Departamento?',
            message: `¿Estás seguro de que deseas eliminar "${dep.nombre}"?\n\nEsta acción no puede deshacerse y podría afectar los equipos registrados bajo este departamento.`,
            confirmText: 'Sí, eliminar',
            type: 'danger',
            icon: 'trash-outline',
            onConfirm: async () => {
                setConfirmModal(prev => ({ ...prev, visible: false }));
                const result = await deleteDepartamentoOnline(dep._id);
                if (result.ok) {
                    setSuccessMsg(`Departamento "${dep.nombre}" eliminado.`);
                    setShowSuccess(true);
                    cargarDepartamentos();
                } else {
                    setConfirmModal({
                        visible: true,
                        title: 'Error al eliminar',
                        message: result.error || 'No se pudo eliminar el departamento.',
                        confirmText: 'Cerrar',
                        type: 'danger',
                        icon: 'alert-circle-outline',
                        onConfirm: () => setConfirmModal(prev => ({ ...prev, visible: false }))
                    });
                }
            }
        });
    };

    return (
        <LinearGradient colors={colors.gradientColors3} style={styles.container}>
            <StatusBar style={colors.statusBarStyle} />
            <SafeAreaView style={styles.safeArea}>
                <GlobalHeader user={user} />
                <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent} onScroll={(e) => setShowBackToTop(e.nativeEvent.contentOffset.y > 150)} scrollEventThrottle={16}>
                    <View style={styles.innerContainer}>

                        {/* ── Sección: Siguiente Nomenclatura ── */}
                        <View style={styles.sectionHeader}>
                            <View style={styles.sectionTitleRow}>
                                <View style={[styles.sectionIconBox, { backgroundColor: isDark ? colors.surfaceSecondary : 'white' }]}>
                                    <Ionicons
                                        name="add-circle-outline"
                                        size={24}
                                        color={colors.primary}
                                    />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.sectionTitle, { color: colors.text }]}>Siguiente Nomenclatura</Text>
                                    <Text style={[
                                        styles.sectionSubtitle,
                                        { color: colors.textTertiary },
                                        apiError.includes('offline') && { color: '#E53E3E', fontWeight: 'bold' }
                                    ]}>
                                        {apiError ? `⚠️ ${apiError}` : 'Consulta el correlativo disponible'}
                                    </Text>
                                </View>
                            </View>
                        </View>

                        <View style={[styles.formCard, { backgroundColor: colors.equipoCardBg, borderColor: colors.border }]}>
                            <View style={styles.formBody}>
                                <View style={styles.inputGroup}>
                                    <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Seleccionar Servidor (Dominio)</Text>
                                    <View style={[styles.domainOption, styles.domainOptionActive, { backgroundColor: isDark ? colors.surfaceSecondary : '#EBF4FF', borderColor: colors.primary, flexDirection: 'column', gap: 5, paddingVertical: 15, justifyContent: 'center' }]}>
                                        <Ionicons name="server" size={32} color={isDark ? "#FFFFFF" : colors.primary} />
                                        <Text style={[styles.domainOptionText, { color: isDark ? "#FFFFFF" : colors.primary, fontSize: 16, fontWeight: '900' }]}>ELEVAL</Text>
                                    </View>
                                </View>

                                <View style={styles.inputGroup}>
                                    <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Seleccionar Departamento</Text>
                                    <TouchableOpacity style={[styles.dropdownSelector, { backgroundColor: colors.searchBg, borderColor: colors.border }]} onPress={() => setShowDeptoFilter(!showDeptoFilter)}>
                                        <Text style={[styles.dropdownSelectorText, { color: colors.text }]}>{selectedDepto || 'Buscar departamento...'}</Text>
                                        <Ionicons name="chevron-down" size={18} color={colors.textTertiary} />
                                    </TouchableOpacity>
                                    {showDeptoFilter && (
                                        <View style={[styles.dropdownListContainer, { backgroundColor: colors.dropdownBg, borderColor: colors.border }]}>
                                            <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled>
                                                {loadingDepts ? (
                                                    <View style={{ padding: 20 }}><ActivityIndicator color={colors.primary} /></View>
                                                ) : (
                                                    departamentos.map(dep => (
                                                        <TouchableOpacity key={dep._id || dep.nombre} style={[styles.dropdownListItem, { borderBottomColor: colors.divider }]} onPress={() => { setSelectedDepto(dep.nombre); setShowDeptoFilter(false); }}>
                                                            <Text style={[styles.dropdownListText, { color: colors.text }]}>
                                                                {dep.siglas?.length > 0 ? `${dep.siglas[0]} - ` : ''}{dep.nombre}
                                                            </Text>
                                                        </TouchableOpacity>
                                                    ))
                                                )}
                                            </ScrollView>
                                        </View>
                                    )}
                                </View>

                                <View style={styles.inputGroup}>
                                    <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Nomenclatura Generada</Text>
                                    <View style={[styles.resultContainer, { backgroundColor: colors.searchBg, borderColor: colors.border, borderWidth: 0.5 }, siguienteNom && { backgroundColor: isDark ? colors.surfaceSecondary : '#EBF4FF', borderColor: colors.border, borderWidth: 0.5 }]}>
                                        {loading ? <ActivityIndicator color={colors.primary} /> :
                                            siguienteNom ? (
                                                <View style={styles.singleLineResult}>
                                                    <Ionicons name="pricetag" size={26} color={isDark ? "#FFFFFF" : colors.primary} />
                                                    <Text style={[styles.resultNomenclatura, { color: isDark ? "#FFFFFF" : colors.primary }]}>{siguienteNom}</Text>
                                                </View>
                                            ) : <Text style={[styles.resultPlaceholder, { color: colors.textTertiary }]}>Completa los pasos</Text>}
                                    </View>
                                </View>

                                {siguienteNom ? (
                                    <TouchableOpacity
                                        style={styles.syncBtn}
                                        onPress={handleSync}
                                        disabled={syncing}
                                    >
                                        {syncing ? <ActivityIndicator color="white" /> : (
                                            <Text style={styles.syncBtnText}>Verificar y Sincronizar</Text>
                                        )}
                                    </TouchableOpacity>
                                ) : null}

                                {selectedDepto && (
                                    <TouchableOpacity style={[styles.resetBtn, { backgroundColor: isDark ? colors.surfaceTertiary : '#F7FAFC' }]} onPress={handleReset}>
                                        <Text style={[styles.resetBtnText, { color: colors.textSecondary }]}>Nueva consulta</Text>
                                    </TouchableOpacity>
                                )}
                            </View>

                            {/* Reglas Detalladas al final */}
                            <View style={[styles.ruleCardContainer, { backgroundColor: isDark ? colors.surfaceSecondary : '#F0F9FF', borderTopColor: colors.border }]}>
                                <View style={styles.ruleCardHeader}>
                                    <Ionicons name="information-circle" size={20} color={isDark ? "#FFFFFF" : colors.primary} />
                                    <Text style={[styles.ruleCardTitle, { color: isDark ? "#FFFFFF" : colors.primary }]}>Estructura de la Nomenclatura</Text>
                                </View>
                                <Text style={[styles.ruleCardDescription, { color: colors.textSecondary }]}>Compuesta por tres bloques:</Text>
                                <View style={styles.ruleStepsContainer}>
                                    <View style={styles.ruleStep}><Text style={[styles.ruleStepBadge, { backgroundColor: colors.primary }]}>1</Text><Text style={[styles.ruleStepText, { color: colors.textSecondary }]}>Fijo: <Text style={[styles.ruleStepBold, { color: colors.primary }]}>CENCAR</Text></Text></View>
                                    <View style={styles.ruleStep}><Text style={[styles.ruleStepBadge, { backgroundColor: colors.primary }]}>2</Text><Text style={[styles.ruleStepText, { color: colors.textSecondary }]}>Depto: <Text style={[styles.ruleStepBold, { color: colors.primary }]}>3 letras del área</Text></Text></View>
                                    <View style={styles.ruleStep}><Text style={[styles.ruleStepBadge, { backgroundColor: colors.primary }]}>3</Text><Text style={[styles.ruleStepText, { color: colors.textSecondary }]}>Núm: <Text style={[styles.ruleStepBold, { color: colors.primary }]}>4 dígitos correlativos</Text></Text></View>
                                </View>
                            </View>
                        </View>

                        {/* ── Sección Admin: Gestión de Departamentos ── */}
                        {isAdmin && (
                            <>
                                {/* Tarjeta Importar Datos */}
                                <View style={[styles.adminSection, { backgroundColor: colors.equipoCardBg, borderColor: colors.border }]}>
                                    <TouchableOpacity
                                        style={[styles.adminSectionHeader, { backgroundColor: colors.primary, borderBottomColor: colors.border, paddingVertical: 20 }]}
                                        onPress={() => navigation.navigate('ImportarCadafe', { user })}
                                        activeOpacity={0.8}
                                    >
                                        <View style={styles.adminSectionTitleRow}>
                                            <View style={[styles.adminIconBox, { backgroundColor: 'rgba(255,255,255,0.2)' }]}>
                                                <Ionicons name="cloud-upload" size={24} color="white" />
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                <Text style={[styles.adminSectionTitle, { color: 'white', fontSize: 18 }]}>Importar Datos</Text>
                                                <Text style={[styles.adminSectionSubtitle, { color: 'rgba(255,255,255,0.8)' }]}>Cargar archivos .txt o .csv para ELEVAL o CADAFE</Text>
                                            </View>
                                            <Ionicons name="chevron-forward" size={20} color="white" />
                                        </View>
                                    </TouchableOpacity>
                                </View>

                                {/* Tarjeta Gestión de Departamentos */}
                                <View style={[styles.adminSection, { backgroundColor: colors.equipoCardBg, borderColor: colors.border }]}>
                                    <TouchableOpacity
                                        style={[styles.adminSectionHeader, { backgroundColor: colors.primary, borderBottomColor: colors.border }]}
                                        onPress={() => setShowGestion(prev => !prev)}
                                        activeOpacity={0.8}
                                    >
                                        <View style={styles.adminSectionTitleRow}>
                                            <View style={[styles.adminIconBox, { backgroundColor: 'rgba(255,255,255,0.2)' }]}>
                                                <Ionicons name="business" size={20} color="white" />
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                <Text style={[styles.adminSectionTitle, { color: 'white' }]}>Gestión de Departamentos</Text>
                                                <Text style={[styles.adminSectionSubtitle, { color: 'rgba(255,255,255,0.8)' }]}>Añadir o editar Departamentos o Siglas</Text>
                                            </View>
                                            <Ionicons
                                                name={showGestion ? 'chevron-up' : 'chevron-down'}
                                                size={20}
                                                color="white"
                                                style={{ marginLeft: 8 }}
                                            />
                                        </View>
                                    </TouchableOpacity>

                                    {showGestion && (
                                        <View style={styles.adminSectionBody}>
                                            {/* Botón añadir */}
                                            <TouchableOpacity style={[styles.addDeptoBtn, { backgroundColor: colors.primary }]} onPress={handleOpenCreate}>
                                                <Ionicons name="add-circle" size={18} color="white" />
                                                <Text style={styles.addDeptoBtnText}>Añadir Nuevo Departamento</Text>
                                            </TouchableOpacity>

                                            {/* Lista de departamentos */}
                                            {loadingDepts ? (
                                                <View style={styles.deptoLoadingBox}>
                                                    <ActivityIndicator color={colors.primary} />
                                                    <Text style={[styles.deptoLoadingText, { color: colors.textTertiary }]}>Cargando departamentos...</Text>
                                                </View>
                                            ) : departamentos.length === 0 ? (
                                                <View style={styles.emptyDeptoBox}>
                                                    <Ionicons name="folder-open-outline" size={36} color={colors.textTertiary} />
                                                    <Text style={[styles.emptyDeptoText, { color: colors.textTertiary }]}>No hay departamentos registrados</Text>
                                                </View>
                                            ) : (
                                                departamentos.map((dep) => (
                                                    <View key={dep._id || dep.nombre} style={[styles.deptoRow, { backgroundColor: isDark ? colors.surfaceTertiary : '#FAF5FF', borderColor: colors.border }]}>
                                                        <View style={styles.deptoRowLeft}>
                                                            <View style={[styles.deptoSiglaBox, { backgroundColor: colors.primary }]}>
                                                                <Text style={styles.deptoSiglaText}>
                                                                    {dep.siglas?.[0] || '—'}
                                                                </Text>
                                                            </View>
                                                            <View style={{ flex: 1 }}>
                                                                <Text style={[styles.deptoNombre, { color: colors.text }]}>{dep.nombre}</Text>
                                                                <Text style={[styles.deptoSiglasAll, { color: colors.textTertiary }]}>
                                                                    {dep.siglas?.[0] || '—'}
                                                                </Text>
                                                            </View>
                                                        </View>
                                                        <View style={styles.deptoRowActions}>
                                                            <TouchableOpacity
                                                                style={[styles.actionBtnEdit, { backgroundColor: isDark ? colors.surfaceSecondary : '#EBF4FF' }]}
                                                                onPress={() => handleOpenEdit(dep)}
                                                            >
                                                                <Ionicons name="create-outline" size={16} color={isDark ? colors.primary : '#2B6CB0'} />
                                                            </TouchableOpacity>
                                                            <TouchableOpacity
                                                                style={[styles.actionBtnDelete, { backgroundColor: isDark ? 'rgba(229, 62, 62, 0.1)' : '#FFF5F5' }]}
                                                                onPress={() => handleDeleteDepto(dep)}
                                                            >
                                                                <Ionicons name="trash-outline" size={16} color="#E53E3E" />
                                                            </TouchableOpacity>
                                                        </View>
                                                    </View>
                                                ))
                                            )}
                                        </View>
                                    )}
                                </View>
                            </>
                        )}

                    </View>
                </ScrollView>

                {showBackToTop && (
                    <TouchableOpacity
                        style={[styles.fabBtn, { position: 'absolute', right: 20, bottom: 100, backgroundColor: colors.primary }]}
                        onPress={() => scrollRef.current?.scrollTo({ y: 0, animated: true })}
                        activeOpacity={0.8}
                    >
                        <Ionicons name="arrow-up" size={22} color="white" />
                    </TouchableOpacity>
                )}

                <ConfirmModal visible={confirmModal.visible} {...confirmModal} onClose={() => setConfirmModal({ ...confirmModal, visible: false })} onConfirm={confirmModal.onConfirm || (() => setConfirmModal({ ...confirmModal, visible: false }))} />
                <SuccessOverlay visible={showSuccess} message={successMsg} onClose={() => setShowSuccess(false)} />

                {/* Modal de formulario de departamento */}
                <DepartamentoFormModal
                    visible={formModalVisible}
                    departamento={editingDepto}
                    onClose={() => setFormModalVisible(false)}
                    onSave={handleFormSave}
                />
            </SafeAreaView>
        </LinearGradient>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    safeArea: { flex: 1 },
    scrollContent: { paddingBottom: 100 },
    innerContainer: { paddingHorizontal: 20, width: '100%', alignSelf: 'center' },

    // Sección Normal
    sectionHeader: { marginVertical: 15 },
    sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    sectionIconBox: { width: 45, height: 45, borderRadius: 12, justifyContent: 'center', alignItems: 'center', elevation: 3 },
    sectionTitle: { fontSize: 20, fontWeight: 'bold' },
    sectionSubtitle: { fontSize: 13, marginTop: 2 },

    // Tarjeta de formulario
    formCard: { borderRadius: 20, elevation: 4, overflow: 'hidden', borderWidth: 0.5 },
    formBody: { padding: 20 },
    inputGroup: { marginBottom: 18 },
    inputLabel: { fontSize: 13, fontWeight: 'bold', marginBottom: 8 },

    // Selector dominio
    domainOption: { flex: 1, borderRadius: 12, padding: 12, alignItems: 'center', borderWidth: 2 },
    domainOptionActive: {},
    domainOptionText: { fontSize: 14, fontWeight: 'bold' },

    // Dropdown
    dropdownSelector: { flexDirection: 'row', alignItems: 'center', height: 45, borderRadius: 10, paddingHorizontal: 12, borderWidth: 0.5 },
    dropdownSelectorText: { flex: 1, fontSize: 14 },
    dropdownListContainer: { position: 'absolute', top: 75, left: 0, right: 0, borderRadius: 10, elevation: 10, zIndex: 1000, borderWidth: 0.5 },
    dropdownListItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, borderBottomWidth: 0.3 },
    dropdownListText: { fontSize: 13, flex: 1 },

    // Resultado y botones
    resultContainer: { minHeight: 70, borderRadius: 12, borderWidth: 0.5, alignItems: 'center', justifyContent: 'center', padding: 15 },
    resultContainerActive: {},
    singleLineResult: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    resultNomenclatura: { fontSize: 24, fontWeight: '900', letterSpacing: 2 },
    resultPlaceholder: { fontSize: 13 },
    syncBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#38A169', alignItems: 'center', marginBottom: 10 },
    syncBtnText: { fontSize: 15, fontWeight: 'bold', color: 'white' },
    resetBtn: { paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
    resetBtnText: { fontSize: 13, fontWeight: 'bold' },

    // Reglas
    ruleCardContainer: { padding: 15, borderTopWidth: 0.3 },
    ruleCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 5 },
    ruleCardTitle: { fontSize: 14, fontWeight: 'bold' },
    ruleCardDescription: { fontSize: 12, marginBottom: 8 },
    ruleStepsContainer: { gap: 6 },
    ruleStep: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    ruleStepBadge: { color: 'white', fontSize: 9, fontWeight: 'bold', width: 16, height: 16, borderRadius: 8, textAlign: 'center', lineHeight: 16 },
    ruleStepText: { fontSize: 12 },
    ruleStepBold: { fontWeight: 'bold' },

    // ── Sección Admin ──────────────────────────────────────────────────────────
    adminSection: {
        marginTop: 20,
        borderRadius: 20,
        overflow: 'hidden',
        elevation: 4,
        borderWidth: 0.5,
    },
    adminSectionHeader: {
        padding: 16,
        borderBottomWidth: 0.3,
    },
    adminSectionTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    adminIconBox: {
        width: 40,
        height: 40,
        borderRadius: 10,
        justifyContent: 'center',
        alignItems: 'center',
    },
    adminSectionTitle: { fontSize: 16, fontWeight: 'bold' },
    adminSectionSubtitle: { fontSize: 11, marginTop: 1 },
    adminBadge: {
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
    },
    adminBadgeText: { fontSize: 10, fontWeight: 'bold', color: 'white', letterSpacing: 0.5 },

    adminSectionBody: { padding: 16, gap: 10 },

    addDeptoBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 12,
        borderRadius: 12,
        marginBottom: 4,
    },
    addDeptoBtnText: { color: 'white', fontWeight: 'bold', fontSize: 14 },

    deptoLoadingBox: { alignItems: 'center', paddingVertical: 20, gap: 8 },
    deptoLoadingText: { fontSize: 13 },
    emptyDeptoBox: { alignItems: 'center', paddingVertical: 24, gap: 8 },
    emptyDeptoText: { fontSize: 13 },

    deptoRow: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 12,
        padding: 12,
        gap: 10,
        borderWidth: 0.5,
    },
    deptoRowLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
    deptoSiglaBox: {
        width: 42,
        height: 42,
        borderRadius: 10,
        justifyContent: 'center',
        alignItems: 'center',
    },
    deptoSiglaText: { fontSize: 11, fontWeight: 'bold', color: 'white', textAlign: 'center' },
    deptoNombre: { fontSize: 13, fontWeight: 'bold' },
    deptoSiglasAll: { fontSize: 11, marginTop: 2 },

    deptoRowActions: { flexDirection: 'row', gap: 8 },
    actionBtnEdit: {
        width: 34,
        height: 34,
        borderRadius: 8,
        justifyContent: 'center',
        alignItems: 'center',
    },
    actionBtnDelete: {
        width: 34,
        height: 34,
        borderRadius: 8,
        justifyContent: 'center',
        alignItems: 'center',
    },

    // ── Modal de Formulario ────────────────────────────────────────────────────
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.5)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    formModal: {
        width: '100%',
        maxWidth: 420,
        borderRadius: 20,
        overflow: 'hidden',
        elevation: 20,
    },
    formModalHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 16,
        borderBottomWidth: 0.3,
    },
    formModalIconBox: {
        width: 36,
        height: 36,
        borderRadius: 9,
        justifyContent: 'center',
        alignItems: 'center',
    },
    formModalTitle: { flex: 1, fontSize: 16, fontWeight: 'bold' },
    formModalClose: { padding: 4 },
    formModalBody: { padding: 20 },
    formLabel: { fontSize: 13, fontWeight: 'bold', marginBottom: 6 },
    formInput: {
        borderRadius: 10,
        borderWidth: 0.5,
        paddingHorizontal: 14,
        paddingVertical: 11,
        fontSize: 14,
    },
    formHint: { fontSize: 11, marginTop: 5 },
    formErrorBox: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, backgroundColor: 'rgba(229, 62, 62, 0.1)', padding: 8, borderRadius: 8 },
    formErrorText: { color: '#E53E3E', fontSize: 12, fontWeight: '600' },
    formModalFooter: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 0.3 },
    formCancelBtn: { flex: 1, height: 45, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
    formCancelText: { fontSize: 14, fontWeight: 'bold' },
    formSaveBtn: { flex: 2, height: 45, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
    formSaveText: { color: 'white', fontSize: 14, fontWeight: 'bold' },
    fabBtn: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center', elevation: 5 }
});
