import React, { useState, useCallback } from 'react';
import {
    StyleSheet, Text, View, TouchableOpacity,
    ScrollView, ActivityIndicator, Alert, Modal
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';

import GlobalHeader from '../components/GlobalHeader';
import ConfirmModal from '../components/ConfirmModal';
import SuccessOverlay from '../components/SuccessOverlay';
import { checkServerConnectivity } from '../config/api';
import {
    parseTxtCadafe,
    parseCsvCadafe,
    limpiarNomenclaturasCadafe,
    saveEquiposCadafeLocal,
    importarCadafeAlServidor,
    clearCadafeServidor,
} from '../services/cadafeService';
import { getAllEquiposLocal } from '../services/equipoLocalService';
import { getDatabase } from '../database/database';
import { useTheme } from '../context/ThemeContext';

/**
 * Pantalla de Importación de Datos (Bulk Upload).
 * Permite a los administradores cargar inventarios masivos desde archivos .txt o .csv,
 * limpiando formatos de nomenclatura y consolidando la data heredada de CADAFE o OCS
 * en la base de datos central y local.
 */
// ─── Componente: Tarjeta de estadística ──────────────────────────────────────
const StatMini = ({ icon, label, value, color, colors }) => (
    <View style={[styles.statMini, { backgroundColor: colors.searchBg, borderTopColor: color, borderColor: colors.border }]}>
        <Ionicons name={icon} size={16} color={color} />
        <Text style={[styles.statMiniNumber, { color }]} numberOfLines={1}>{value}</Text>
        <Text style={[styles.statMiniLabel, { color: colors.textSecondary }]} numberOfLines={1}>{label}</Text>
    </View>
);

// ─── Componente: Fila de equipo en preview ────────────────────────────────────
const EquipoRow = ({ item, index, colors }) => (
    <View style={[styles.previewRow, { borderBottomColor: colors.border }, index % 2 === 0 && { backgroundColor: colors.searchBg }]}>
        <View style={[styles.legacyDot, { backgroundColor: item.esLegacy ? '#DD6B20' : '#38A169' }]} />
        <Text style={[styles.previewNom, { color: colors.text }]} numberOfLines={1}>{item.nomenclatura}</Text>
        <View style={[styles.previewBadge, { backgroundColor: item.esLegacy ? 'rgba(254, 243, 199, 0.2)' : 'rgba(240, 255, 244, 0.2)' }]}>
            <Text style={[styles.previewBadgeText, { color: item.esLegacy ? '#F6AD55' : '#48BB78' }]}>
                {item.esLegacy ? 'No Estandarizados' : 'Estándar'}
            </Text>
        </View>
    </View>
);

// ─── Pantalla Principal ───────────────────────────────────────────────────────
export default function ImportarCadafeScreen({ route, navigation }) {
    const { colors, isDark } = useTheme();
    const user = route.params?.user || {};

    // ─── Estado del archivo ────────────────────────────────────────────────
    const [archivoNombre, setArchivoNombre] = useState('');
    const [equiposParsed, setEquiposParsed] = useState([]);
    const [statsParsed, setStatsParsed] = useState(null);
    const [loadingParse, setLoadingParse] = useState(false);

    const [savingMongo, setSavingMongo] = useState(false);
    const [savedLocal, setSavedLocal] = useState(false);
    const [savedMongo, setSavedMongo] = useState(false);
    const [hasCambios, setHasCambios] = useState(true);
    const [resultadoMongo, setResultadoMongo] = useState(null);
    const [cambiosGuardados, setCambiosGuardados] = useState(null); // { creados, removidos }
    const [importDominio, setImportDominio] = useState('CADAFE');

    // ─── Paginación Preview ──────────────────────────────────────────────
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 8;
    const totalPages = Math.ceil(equiposParsed.length / itemsPerPage) || 1;

    // ─── Mostrar preview completo ──────────────────────────────────────────
    const [showFullPreview, setShowFullPreview] = useState(false);

    // ─── UI ───────────────────────────────────────────────────────────────
    const [confirmModal, setConfirmModal] = useState({ visible: false });
    const [successMsg, setSuccessMsg] = useState('');
    const [successType, setSuccessType] = useState('success');
    const [showSuccess, setShowSuccess] = useState(false);

    // ─── Seleccionar Archivo ──────────────────────────────────────────────
    const handleSeleccionarArchivo = async () => {
        try {
            setLoadingParse(true);
            const result = await DocumentPicker.getDocumentAsync({
                type: [
                    'text/plain',
                    'text/csv',
                    'application/vnd.ms-excel',
                    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                    'application/kswps', // WPS Office específico
                    'application/kset',  // WPS Spreadsheets
                    'application/ksppt', // WPS Presentation - no funciono =(
                    '*/*'
                ],
                copyToCacheDirectory: true,
            });

            if (result.canceled || !result.assets || result.assets.length === 0) {
                setLoadingParse(false);
                return;
            }

            const asset = result.assets[0];
            const nombre = asset.name || 'archivo';
            const ext = nombre.split('.').pop().toLowerCase();

            // Leer contenido del archivo
            const contenido = await FileSystem.readAsStringAsync(asset.uri, {
                encoding: 'utf8',
            });

            // Parsear según extensión
            let nomenclaturasCrudas;
            if (ext === 'csv') {
                nomenclaturasCrudas = parseCsvCadafe(contenido);
            } else {
                nomenclaturasCrudas = parseTxtCadafe(contenido);
            }

            // Limpiar y clasificar
            const { equipos, stats } = limpiarNomenclaturasCadafe(nomenclaturasCrudas, importDominio);

            // Delta-matching: Calcular duplicados contra el otro dominio (ignora case)
            const todosLosEquipos = getAllEquiposLocal();
            const otroDominio = importDominio === 'CADAFE' ? 'ELEVAL' : 'CADAFE';
            const equiposOtro = todosLosEquipos.filter(e => (e.dominio || '').toUpperCase() === otroDominio);
            const setOtro = new Set(equiposOtro.map(e => (e.nomenclatura || '').toUpperCase().trim()));

            const numDups = equipos.filter(e => {
                const nomLimpia = (e.nomenclatura || '').toUpperCase().trim();
                return setOtro.has(nomLimpia);
            }).length;

            // --- NUEVO: DETECTAR SI EL ARCHIVO TIENE CAMBIOS REALES ---
            const equiposActuales = getAllEquiposLocal().filter(e => (e.dominio || '').toUpperCase() === importDominio);
            const mapaActual = new Set(equiposActuales.map(e => e.nomenclatura));
            const nuevos = equipos.filter(e => !mapaActual.has(e.nomenclatura));
            const nomenclaturasArchivo = new Set(equipos.map(e => e.nomenclatura));
            const eliminados = equiposActuales.filter(e => !nomenclaturasArchivo.has(e.nomenclatura));

            setArchivoNombre(nombre);
            setEquiposParsed(equipos);
            setStatsParsed({ ...stats, duplicadosInter: numDups });
            setHasCambios(nuevos.length > 0 || eliminados.length > 0);
            setCurrentPage(1); // Reset page
            setSavedLocal(false);
            setSavedMongo(false);
            setResultadoMongo(null);

        } catch (error) {
            Alert.alert('Error al leer archivo', error.message || 'No se pudo leer el archivo seleccionado.');
        } finally {
            setLoadingParse(false);
        }
    };

    // ─── Sincronización Unificada (Local + Mongo) ────────────────────────
    const handleSincronizarTodo = useCallback(async () => {
        if (equiposParsed.length === 0) return;

        const isOnline = await checkServerConnectivity();
        setConfirmModal({
            visible: true,
            title: 'Sincronizar Equipos',
            message: isOnline
                ? `Se guardarán ${equiposParsed.length} equipos en el dispositivo y se subirán al servidor central.`
                : `No detectamos conexión. Los ${equiposParsed.length} equipos se guardarán LOCALMENTE para sincronizarlos luego.`,
            confirmText: isOnline ? 'Sincronizar' : 'Guardar Local',
            type: 'primary',
            icon: 'sync-circle-outline',
            onConfirm: async () => {
                setConfirmModal(prev => ({ ...prev, visible: false }));
                setSavingMongo(true);

                try {
                    // 1. Lógica Delta
                    const equiposActuales = getAllEquiposLocal().filter(e => (e.dominio || '').toUpperCase() === (importDominio || 'CADAFE').toUpperCase());
                    const mapaActual = new Set(equiposActuales.map(e => (e.nomenclatura || '').trim().toUpperCase()));

                    const nuevosOMasRecientes = equiposParsed.filter(e => !mapaActual.has((e.nomenclatura || '').trim().toUpperCase()));
                    const nomenclaturasEnArchivo = new Set(equiposParsed.map(e => (e.nomenclatura || '').trim().toUpperCase()));
                    const paraEliminar = equiposActuales.filter(e => !nomenclaturasEnArchivo.has((e.nomenclatura || '').trim().toUpperCase()));

                    // --- DETENER SI NO HAY CAMBIOS ---
                    if (nuevosOMasRecientes.length === 0 && paraEliminar.length === 0) {
                        setSavedMongo(true);
                        setSavedLocal(true);
                        setSavingMongo(false);
                        setSuccessType('info');
                        setSuccessMsg('Sin cambios que guardar.\nEquipos ya registrados en el sistema.');
                        setShowSuccess(true);
                        return;
                    }

                    // 2. GUARDAR LOCAL
                    const resLocal = saveEquiposCadafeLocal(equiposParsed);
                    const duplicadosInterdominio = resLocal?.duplicadosInterdominio || 0;

                    // EFECTUAR LA ELIMINACIÓN REAL EN LA BD ---
                    if (paraEliminar.length > 0) {
                        const db = getDatabase();
                        db.withTransactionSync(() => {
                            paraEliminar.forEach(eq => {
                                db.runSync('DELETE FROM equipos WHERE nomenclatura = ? AND dominio = ?', [eq.nomenclatura, eq.dominio]);
                            });
                        });
                    }

                    setSavedLocal(true);
                    setCambiosGuardados({
                        creados: nuevosOMasRecientes.length,
                        eliminados: paraEliminar.length,
                        duplicadosInterdominio: duplicadosInterdominio
                    });

                    // 3. Subir al servidor (Sincronización Completa)
                    if (isOnline && (nuevosOMasRecientes.length > 0 || paraEliminar.length > 0)) {
                        try {
                            const resultado = await importarCadafeAlServidor(
                                equiposParsed.map(e => e.nomenclatura).join('\n'), // Enviamos TODO para sync completo
                                'txt',
                                archivoNombre,
                                importDominio
                            );
                            const stats = resultado.stats || {};
                            const totalDups = Math.max(duplicadosInterdominio, stats.saltados || 0);
                            setResultadoMongo({
                                insertados: stats.insertados ?? 0,
                                actualizados: stats.actualizados ?? 0,
                                eliminados: resultado.eliminados ?? paraEliminar.length,
                                saltados: totalDups,
                            });
                            setSavedMongo(true);
                        } catch (error) {
                            setResultadoMongo({ insertados: nuevosOMasRecientes.length, actualizados: 0, saltados: duplicadosInterdominio });
                            setSavedMongo(false);
                        }
                    } else if (isOnline) {
                        setSavedMongo(true);
                        setResultadoMongo({ insertados: 0, actualizados: 0, saltados: 0 });
                    } else {
                        setResultadoMongo({ insertados: nuevosOMasRecientes.length, actualizados: 0, saltados: duplicadosInterdominio });
                    }

                    let msg = `✓ Sincronización Exitosa:\n`;
                    if (nuevosOMasRecientes.length > 0) msg += `· ${nuevosOMasRecientes.length} nuevo(s)/actualizado(s)\n`;
                    if (paraEliminar.length > 0) msg += `· ${paraEliminar.length} eliminado(s)\n`;
                    if (duplicadosInterdominio > 0) msg += `· ${duplicadosInterdominio} duplicado(s) ELEVAL`;

                    setSuccessMsg(msg);
                    setShowSuccess(true);
                } catch (error) {
                    Alert.alert('Error al guardar', error.message || 'No se pudieron guardar los equipos.');
                } finally {
                    setSavingMongo(false);
                }
            }
        });
    }, [equiposParsed, archivoNombre, importDominio]);

    // ─── Reset ────────────────────────────────────────────────────────────
    const handleReset = () => {
        setArchivoNombre('');
        setEquiposParsed([]);
        setStatsParsed(null);
        setSavedLocal(false);
        setSavedMongo(false);
        setResultadoMongo(null);
        setCambiosGuardados(null);
        setHasCambios(true);
        setSuccessType('success');
    };

    const currentItems = equiposParsed.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
    const hasDatos = equiposParsed.length > 0;

    return (
        <LinearGradient colors={colors.gradientColors3} style={styles.container}>
            <StatusBar style={colors.statusBarStyle} />
            <SafeAreaView style={styles.safeArea}>
                <View style={styles.topBar}>
                    <View style={{ flex: 1 }}>
                        <GlobalHeader user={user} />
                    </View>
                </View>
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>

                    <View style={styles.pageHeader}>
                        <LinearGradient colors={[colors.primary, colors.primaryDark]} style={styles.headerIconBox}>
                            <Ionicons name="cloud-upload" size={28} color="white" />
                        </LinearGradient>
                        <View style={{ flex: 1 }}>
                            <Text style={[styles.pageTitle, { color: colors.text }]}>Importar Datos</Text>
                            <Text style={[styles.pageSubtitle, { color: colors.textSecondary }]}>Solo administradores · Archivos .txt / .csv</Text>
                        </View>
                    </View>

                    {/* ── Selector de Dominio ── */}
                    <View style={styles.domainSection}>
                        <Text style={[styles.domainSectionTitle, { color: colors.textSecondary }]}>1. Configurar Dominio de Destino</Text>
                        <View style={styles.domainSelectorGrid}>
                            <TouchableOpacity
                                style={[styles.domainOption, { backgroundColor: colors.searchBg, borderColor: colors.border }, importDominio === 'CADAFE' && [styles.domainOptionActive, { borderColor: colors.primary }]]}
                                onPress={() => !loadingParse && setImportDominio('CADAFE')}
                                disabled={loadingParse}
                            >
                                <Text style={[styles.domainOptionText, { color: colors.textSecondary }, importDominio === 'CADAFE' && { color: colors.primary }]}>CADAFE</Text>
                                {importDominio === 'CADAFE' && <View style={[styles.domainCheck, { backgroundColor: colors.primary }]}><Ionicons name="checkmark" size={12} color="white" /></View>}
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.domainOption, { backgroundColor: colors.searchBg, borderColor: colors.border }, importDominio === 'ELEVAL' && [styles.domainOptionActive, { borderColor: colors.primary }]]}
                                onPress={() => !loadingParse && setImportDominio('ELEVAL')}
                                disabled={loadingParse}
                            >
                                <Text style={[styles.domainOptionText, { color: colors.textSecondary }, importDominio === 'ELEVAL' && { color: colors.primary }]}>ELEVAL</Text>
                                {importDominio === 'ELEVAL' && <View style={[styles.domainCheck, { backgroundColor: colors.primary }]}><Ionicons name="checkmark" size={12} color="white" /></View>}
                            </TouchableOpacity>
                        </View>
                    </View>


                    {/* ── Selector de Archivo ── */}
                    <TouchableOpacity
                        style={[styles.selectorBtn, { shadowColor: colors.primary, borderWidth: 0.5, borderColor: colors.border }]}
                        onPress={handleSeleccionarArchivo}
                        disabled={loadingParse}
                        activeOpacity={0.8}
                    >
                        <LinearGradient colors={[colors.primary, colors.primaryDark]} style={styles.selectorGradient}>
                            {loadingParse
                                ? <ActivityIndicator color="white" size={22} />
                                : <Ionicons name="folder-open" size={26} color="white" />
                            }
                            <View>
                                <Text style={styles.selectorBtnText}>
                                    {loadingParse ? 'Leyendo archivo...' : 'Seleccionar Archivo'}
                                </Text>
                                <Text style={styles.selectorBtnSub}>
                                    {archivoNombre ? archivoNombre : 'Formatos: .txt · .csv'}
                                </Text>
                            </View>
                        </LinearGradient>
                    </TouchableOpacity>



                    {/* ── Estadísticas del Archivo ── */}
                    {statsParsed && (
                        <View style={[styles.statsCard, { backgroundColor: colors.menuCard, borderLeftColor: colors.primary, borderColor: colors.border }]}>
                            <View style={styles.statsCardHeader}>
                                <Ionicons name="stats-chart" size={18} color={colors.primary} />
                                <Text style={[styles.statsCardTitle, { color: colors.text }]}>Análisis del Archivo</Text>
                                <TouchableOpacity onPress={handleReset} style={styles.resetMiniBtn}>
                                    <Ionicons name="close-circle-outline" size={18} color={colors.textTertiary} />
                                </TouchableOpacity>
                            </View>

                            <View style={styles.statsRow}>
                                <StatMini icon="list" label="Leídos" value={statsParsed.total} color={colors.text} colors={colors} />
                                <StatMini icon="checkmark-circle" label="Válidos" value={statsParsed.validos} color="#38A169" colors={colors} />
                                <StatMini icon="close-circle" label="Desechados" value={statsParsed.noValidos} color="#E53E3E" colors={colors} />
                            </View>

                            <View style={[styles.statsRow, { marginTop: 8 }]}>
                                <StatMini icon="pricetag" label="Estándar" value={statsParsed.estandar} color={colors.primary} colors={colors} />
                                <StatMini icon="warning" label="No Estándarizados" value={statsParsed.legacy} color="#DD6B20" colors={colors} />
                                <StatMini icon="copy" label="Duplicados" value={(statsParsed.duplicadosInternos || 0) + (statsParsed.duplicadosInter || 0)} color="#805AD5" colors={colors} />
                            </View>

                            {/* Barra de progreso estándar vs legacy */}
                            {statsParsed.validos > 0 && (
                                <View style={[styles.progressBar, { backgroundColor: isDark ? colors.surfaceSecondary : '#EDF2F7' }]}>
                                    <View style={[styles.progressFill, {
                                        flex: statsParsed.estandar,
                                        backgroundColor: colors.primary
                                    }]} />
                                    <View style={[styles.progressFill, {
                                        flex: statsParsed.legacy,
                                        backgroundColor: '#DD6B20'
                                    }]} />
                                </View>
                            )}
                            <View style={styles.progressLegend}>
                                <View style={styles.legendDot}>
                                    <View style={[styles.dot, { backgroundColor: colors.primary }]} />
                                    <Text style={[styles.legendText, { color: colors.textSecondary }]}>Estándar ({Math.round((statsParsed.estandar / statsParsed.validos) * 100)}%)</Text>
                                </View>
                                <View style={styles.legendDot}>
                                    <View style={[styles.dot, { backgroundColor: '#DD6B20' }]} />
                                    <Text style={[styles.legendText, { color: colors.textSecondary }]}>No Estándarizados ({statsParsed.validos > 0 ? Math.round((statsParsed.legacy / statsParsed.validos) * 100) : 0}%)</Text>
                                </View>
                            </View>
                        </View>
                    )}

                    {/* ── Preview ── */}
                    {hasDatos && (
                        <View style={[styles.previewCard, { backgroundColor: colors.menuCard, borderColor: colors.border }]}>
                            <View style={[styles.previewHeader, { backgroundColor: isDark ? colors.primaryLight : '#EBF4FF', borderBottomColor: colors.border }]}>
                                <Ionicons name="eye" size={18} color={colors.primary} />
                                <Text style={[styles.previewTitle, { color: isDark ? colors.text : colors.primary }]}>
                                    Vista Previa ({equiposParsed.length})
                                </Text>
                                <View style={styles.paginationControls}>
                                    <TouchableOpacity
                                        onPress={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                                        disabled={currentPage === 1}
                                        style={[styles.pageBtn, currentPage === 1 && { opacity: 0.3 }]}
                                    >
                                        <Ionicons name="chevron-back" size={20} color={colors.primary} />
                                    </TouchableOpacity>
                                    <Text style={[styles.pageIndicator, { color: colors.textSecondary }]}>{currentPage} / {totalPages}</Text>
                                    <TouchableOpacity
                                        onPress={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                                        disabled={currentPage === totalPages}
                                        style={[styles.pageBtn, currentPage === totalPages && { opacity: 0.3 }]}
                                    >
                                        <Ionicons name="chevron-forward" size={20} color={colors.primary} />
                                    </TouchableOpacity>
                                </View>
                            </View>

                            <View>
                                {currentItems.map((item, i) => (
                                    <EquipoRow key={item.nomenclatura} item={item} index={i} colors={colors} />
                                ))}
                            </View>

                            <TouchableOpacity
                                style={[styles.showFullBtn, { borderTopColor: colors.border }]}
                                onPress={() => setShowFullPreview(true)}
                            >
                                <Text style={[styles.showFullText, { color: colors.textTertiary }]}>Ver Listado Completo</Text>
                                <Ionicons name="expand-outline" size={14} color={colors.textTertiary} />
                            </TouchableOpacity>
                        </View>
                    )}

                    {/* ── Botones de Guardado ── */}
                    {hasDatos && (
                        <View style={styles.saveSection}>
                            <Text style={[styles.saveSectionTitle, { color: colors.text }]}>Guardar Datos</Text>

                            {/* Botón de Sincronización */}
                            <TouchableOpacity
                                style={[styles.saveBtn, (savedLocal || savedMongo) && styles.saveBtnDone, { shadowColor: colors.primary }]}
                                onPress={handleSincronizarTodo}
                                disabled={savingMongo || (savedLocal && savedMongo)}
                                activeOpacity={0.8}
                            >
                                <LinearGradient
                                    colors={(savedLocal || savedMongo) ? ['#38A169', '#2F855A'] : [colors.primary, colors.primaryDark]}
                                    style={styles.syncGradient}
                                >
                                    {savingMongo
                                        ? <ActivityIndicator color="white" />
                                        : <Ionicons name={(savedLocal && savedMongo) ? 'checkmark-circle' : 'sync-circle'} size={32} color="white" />
                                    }
                                    <View style={{ flex: 1 }}>
                                        <Text style={styles.saveBtnText}>
                                            {(savedLocal && savedMongo) ? 'Equipos Sincronizados' : 'Sincronizar'}
                                        </Text>
                                        <Text style={styles.saveBtnSub}>
                                            {savedLocal && !savedMongo
                                                ? '✓ Guardado local · Sincronización con servidor pendiente'
                                                : 'Asegura disponibilidad offline y actualización global'}
                                        </Text>
                                    </View>
                                </LinearGradient>
                            </TouchableOpacity>

                            {/* Resultado del guardado: Añadidos / Eliminados */}
                            {cambiosGuardados && (
                                <View style={[styles.resultCard, { backgroundColor: isDark ? 'rgba(72, 187, 120, 0.1)' : '#F0FFF4', borderColor: isDark ? '#2F855A' : '#C6F6D5' }]}>
                                    <View style={styles.resultTitleRow}>
                                        <Ionicons name="checkmark-circle" size={16} color={isDark ? '#48BB78' : '#276749'} />
                                        <Text style={[styles.resultTitle, { color: isDark ? '#48BB78' : '#276749' }]}>Cambios Registrados en Historial</Text>
                                    </View>
                                    <View style={styles.resultRow}>
                                        <View style={[styles.resultBadgeAdded, { backgroundColor: isDark ? '#1A3A2A' : '#C6F6D5', borderColor: isDark ? '#2F855A' : '#9AE6B4' }]}>
                                            <Ionicons name="add-circle" size={14} color={isDark ? '#48BB78' : '#276749'} />
                                            <Text style={[styles.resultBadgeAddedText, { color: isDark ? '#48BB78' : '#276749' }]}>
                                                Añadidos: {cambiosGuardados.creados}
                                            </Text>
                                        </View>
                                        {cambiosGuardados.removidos > 0 && (
                                            <View style={[styles.resultBadgeRemoved, { backgroundColor: isDark ? '#3A1A1A' : '#FED7D7', borderColor: isDark ? '#9B2C2C' : '#FCA5A5' }]}>
                                                <Ionicons name="remove-circle" size={14} color={isDark ? '#F56565' : '#C53030'} />
                                                <Text style={[styles.resultBadgeRemovedText, { color: isDark ? '#F56565' : '#C53030' }]}>
                                                    Eliminados: {cambiosGuardados.removidos}
                                                </Text>
                                            </View>
                                        )}
                                        {/* Badge de duplicados ELEVAL/CADAFE */}
                                        {cambiosGuardados.duplicadosInterdominio > 0 && (
                                            <View style={[styles.resultBadgeRemoved, { backgroundColor: isDark ? '#3A2A1A' : '#FFF3DC', borderColor: isDark ? '#9B6E2C' : '#D48B31' }]}>
                                                <Ionicons name="alert-circle" size={14} color={isDark ? '#F6AD55' : '#D48B31'} />
                                                <Text style={[styles.resultBadgeRemovedText, { color: isDark ? '#F6AD55' : '#D48B31' }]}>
                                                    Duplicados: {cambiosGuardados.duplicadosInterdominio}
                                                </Text>
                                            </View>
                                        )}
                                        {cambiosGuardados.removidos === 0 && !cambiosGuardados.duplicadosInterdominio && (
                                            <View style={[styles.resultBadgeNone, { backgroundColor: colors.searchBg }]}>
                                                <Ionicons name="checkmark" size={14} color={colors.textTertiary} />
                                                <Text style={[styles.resultBadgeNoneText, { color: colors.textTertiary }]}>Sin eliminaciones</Text>
                                            </View>
                                        )}
                                    </View>
                                    {cambiosGuardados.duplicadosInterdominio > 0 && (
                                        <Text style={{ fontSize: 11, color: isDark ? '#F6AD55' : '#B7791F', marginTop: 6, fontStyle: 'italic' }}>
                                            ⚠️ Las nomenclaturas duplicadas se guardan igualmente .
                                        </Text>
                                    )}
                                    {!savedMongo && (
                                        <Text style={[styles.resultOfflineNote, { color: '#DD6B20' }]}>
                                            ⚠️ Guardado solo en dispositivo — sube cuando tengas red
                                        </Text>
                                    )}
                                </View>
                            )}
                        </View>
                    )}

                </ScrollView>

                {/* ── Modal Preview Completo ── */}
                <Modal visible={showFullPreview} animationType="slide" onRequestClose={() => setShowFullPreview(false)}>
                    <LinearGradient colors={colors.gradientColors3} style={{ flex: 1 }}>
                        <SafeAreaView style={{ flex: 1 }}>
                            <View style={[styles.modalHeader, { backgroundColor: colors.primary }]}>
                                <Text style={styles.modalTitle}>Listado Completo ({equiposParsed.length})</Text>
                                <TouchableOpacity onPress={() => setShowFullPreview(false)} style={styles.modalCloseBtn}>
                                    <Ionicons name="close" size={24} color="white" />
                                </TouchableOpacity>
                            </View>
                            <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
                                {equiposParsed.map((item, i) => (
                                    <EquipoRow key={item.nomenclatura} item={item} index={i} colors={colors} />
                                ))}
                            </ScrollView>
                        </SafeAreaView>
                    </LinearGradient>
                </Modal>

                <ConfirmModal
                    visible={confirmModal.visible}
                    {...confirmModal}
                    onClose={() => setConfirmModal(prev => ({ ...prev, visible: false }))}
                    onConfirm={confirmModal.onConfirm || (() => setConfirmModal(prev => ({ ...prev, visible: false })))}
                />
                <SuccessOverlay
                    visible={showSuccess}
                    message={successMsg}
                    type={successType}
                    duration={3000}
                    onClose={() => {
                        setShowSuccess(false);
                        if (successType !== 'error') handleReset();
                    }}
                />
            </SafeAreaView>
        </LinearGradient>
    );
}

// ─── Estilos ──────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
    container: { flex: 1 },
    safeArea: { flex: 1 },
    topBar: { flexDirection: 'row', alignItems: 'center', paddingRight: 5, paddingTop: 4, paddingBottom: 4 },
    backBtn: {
        width: 40,
        height: 40,
        justifyContent: 'center',
        alignItems: 'center',
        marginLeft: 12,
        marginRight: 4,
        backgroundColor: 'white',
        borderRadius: 12,
        elevation: 3,
        shadowColor: '#000',
        shadowOpacity: 0.1,
        shadowRadius: 4,
        shadowOffset: { width: 0, height: 2 },
    },
    scrollContent: { paddingBottom: 120, paddingHorizontal: 20 },

    // Header
    pageHeader: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 5, marginBottom: 16 },
    headerIconBox: { width: 52, height: 52, borderRadius: 15, justifyContent: 'center', alignItems: 'center', elevation: 4 },
    pageTitle: { fontSize: 20, fontWeight: 'bold' },
    pageSubtitle: { fontSize: 12, marginTop: 2 },

    // Selector de archivo
    selectorBtn: { borderRadius: 18, overflow: 'hidden', marginBottom: 16, elevation: 4 },
    selectorGradient: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 18 },
    selectorBtnText: { fontSize: 16, fontWeight: 'bold', color: 'white' },
    selectorBtnSub: { fontSize: 11, color: 'rgba(255,255,255,0.8)', marginTop: 2 },

    // Stats
    statsCard: {
        borderRadius: 18,
        padding: 12,
        marginBottom: 16,
        elevation: 3,
        borderLeftWidth: 6,
        borderWidth: 0.5,
    },
    statsCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
    statsCardTitle: { flex: 1, fontSize: 14, fontWeight: 'bold' },
    resetMiniBtn: { padding: 4 },
    statsRow: { flexDirection: 'row', gap: 6, marginBottom: 14 },
    statMini: {
        alignItems: 'center',
        borderRadius: 10,
        paddingVertical: 8,
        paddingHorizontal: 4,
        flex: 1,
        borderTopWidth: 3,
        borderWidth: 0.5,
        gap: 2,
        minWidth: 0,
    },
    statMiniNumber: { fontSize: 16, fontWeight: 'bold' },
    statMiniLabel: { fontSize: 8, fontWeight: 'bold', textAlign: 'center' },

    progressBar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', marginBottom: 8 },
    progressFill: { height: '100%' },
    progressLegend: { flexDirection: 'row', gap: 16 },
    legendDot: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    dot: { width: 8, height: 8, borderRadius: 4 },
    legendText: { fontSize: 11 },

    // Preview
    previewCard: {
        borderRadius: 18,
        marginBottom: 16,
        elevation: 3,
        overflow: 'hidden',
        borderWidth: 0.5,
    },
    previewHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 12,
        borderBottomWidth: 0.3,
    },
    previewTitle: { fontSize: 13, fontWeight: 'bold' },
    paginationControls: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    pageBtn: { padding: 4 },
    pageIndicator: { fontSize: 12, fontWeight: 'bold', minWidth: 40, textAlign: 'center' },
    previewRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, gap: 10, borderBottomWidth: 0.3 },
    legacyDot: { width: 8, height: 8, borderRadius: 4 },
    previewNom: { flex: 1, fontSize: 13, fontWeight: '600', fontFamily: 'monospace' },
    previewBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
    previewBadgeText: { fontSize: 9, fontWeight: 'bold' },
    showFullBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        padding: 12,
        borderTopWidth: 0.3,
    },
    showFullText: { fontSize: 12, fontWeight: '500' },

    // Guardar
    saveSection: { marginBottom: 16 },
    saveSectionTitle: { fontSize: 16, fontWeight: 'bold', marginBottom: 12 },
    saveBtn: {
        borderRadius: 16,
        marginBottom: 12,
        elevation: 3,
        overflow: 'hidden'
    },
    syncGradient: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        padding: 16,
    },
    saveBtnDone: { elevation: 1 },
    saveBtnText: { fontSize: 15, fontWeight: 'bold', color: 'white' },
    saveBtnSub: { fontSize: 11, color: 'rgba(255,255,255,0.8)', marginTop: 2 },

    resultCard: {
        borderRadius: 14,
        padding: 14,
        borderWidth: 0.5,
    },
    resultTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
    resultTitle: { fontSize: 13, fontWeight: 'bold' },
    resultRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
    resultBadgeAdded: {
        flexDirection: 'row', alignItems: 'center', gap: 5,
        paddingHorizontal: 10, paddingVertical: 6,
        borderRadius: 10, borderWidth: 0.5,
    },
    resultBadgeAddedText: { fontSize: 13, fontWeight: 'bold' },
    resultBadgeRemoved: {
        flexDirection: 'row', alignItems: 'center', gap: 5,
        paddingHorizontal: 10, paddingVertical: 6,
        borderRadius: 10, borderWidth: 0.5,
    },
    resultBadgeRemovedText: { fontSize: 13, fontWeight: 'bold' },
    resultBadgeNone: {
        flexDirection: 'row', alignItems: 'center', gap: 5,
        paddingHorizontal: 10, paddingVertical: 6,
        borderRadius: 10,
    },
    resultBadgeNoneText: { fontSize: 12 },
    resultOfflineNote: { fontSize: 11, marginTop: 8, fontStyle: 'italic' },

    // Modal preview completo
    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingVertical: 15,
    },
    modalTitle: { fontSize: 18, fontWeight: 'bold', color: 'white' },
    modalCloseBtn: { padding: 4 },

    domainSection: { marginBottom: 16 },
    domainSectionTitle: { fontSize: 13, fontWeight: 'bold', marginBottom: 8 },
    domainSelectorGrid: { flexDirection: 'row', gap: 12 },
    domainOption: { flex: 1, borderRadius: 12, padding: 12, alignItems: 'center', borderWidth: 2 },
    domainOptionActive: {},
    domainOptionText: { fontSize: 13, fontWeight: 'bold' },
    domainCheck: { position: 'absolute', top: 5, right: 5, width: 18, height: 18, borderRadius: 9, justifyContent: 'center', alignItems: 'center' },

    clearDomainBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        padding: 12,
        backgroundColor: '#FFF5F5',
        borderRadius: 15,
        borderWidth: 0.5,
        borderColor: '#FED7D7',
        marginTop: -8,
        marginBottom: 16
    },
    clearDomainText: {
        fontSize: 13,
        fontWeight: 'bold',
        color: '#C53030'
    }
});
