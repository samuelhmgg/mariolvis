import React, { useState, useCallback, useRef, useMemo } from 'react';
import { StyleSheet, Text, View, ScrollView, Platform, TouchableOpacity, ActivityIndicator, KeyboardAvoidingView, TextInput, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from '@react-navigation/native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useTheme } from '../context/ThemeContext';


import { getUserById } from '../services/userService';
import { getLogs, clearLogs, deleteLogsByFilter, getCountsByType, deleteLogsByIds } from '../services/historialService';
import { formatDisplayDate, startOfDay, endOfDay, getPastDate } from '../utils/dateUtils';
import GlobalHeader from '../components/GlobalHeader';
import ConfirmModal from '../components/ConfirmModal';
import ClearHistoryModal from '../components/ClearHistoryModal';
import RangeCalendarModal from '../components/RangeCalendarModal';
import SuccessOverlay from '../components/SuccessOverlay';

/**
 * Pantalla de Historial de Operaciones.
 * Visualiza el registro de auditoría local (logs) del sistema.
 * Permite filtrar por tipo de operación, fechas y búsqueda textual,
 * asegurando la trazabilidad de la gestión de inventario y sincronizaciones.
 */

const isWeb = Platform.OS === 'web';

export default function HistorialOperacionesScreen({ navigation, route }) {
    const scrollRef = useRef(null);
    const initialUser = route.params?.user || {};
    const [user, setUser] = useState(initialUser);
    const { colors, isDark } = useTheme();

    // Filtros
    const [filtroActivo, setFiltroActivo] = useState('ALL');
    const [searchQuery, setSearchQuery] = useState('');
    const [startDate, setStartDate] = useState(null);
    const [endDate, setEndDate] = useState(null);

    // Estado de datos
    const [history, setHistory] = useState([]);
    const [counts, setCounts] = useState({ ALL: 0, CREATE: 0, SYNC: 0, UPDATE: 0, DELETE: 0, IMPORT: 0 });
    const [loading, setLoading] = useState(true);

    // UI states
    const [showBackToTop, setShowBackToTop] = useState(false);
    const [showRangeCalendar, setShowRangeCalendar] = useState(false);
    const [rangeAction, setRangeAction] = useState('FILTER'); // 'FILTER' | 'DELETE'
    const [clearModalVisible, setClearModalVisible] = useState(false);
    const [isSearching, setIsSearching] = useState(false);
    const [clearRange, setClearRange] = useState({ start: null, end: null });
    const [successMsg, setSuccessMsg] = useState('');
    const [showSuccess, setShowSuccess] = useState(false);
    const [successType, setSuccessType] = useState('success'); // 'success' | 'empty'
    const [selectedIds, setSelectedIds] = useState([]);

    const [listKey, setListKey] = useState(0);

    const [confirmModal, setConfirmModal] = useState({
        visible: false,
        title: '',
        message: '',
        type: 'primary',
        icon: 'help-circle',
        singleButton: true,
        onConfirm: () => { }
    });

    const loadHistoryData = useCallback(() => {
        setLoading(true);
        try {
            const baseFilters = {
                search: searchQuery,
                startDate: startDate ? startOfDay(startDate) : null,
                endDate: endDate ? endOfDay(endDate) : null
            };

            const filters = {
                ...baseFilters,
                tipo: filtroActivo,
                limite: 300
            };

            // Filtro especial IMPORT: logs de tipo SYNC con título que contiene 'CADAFE'
            let logs;
            if (filtroActivo === 'IMPORT') {
                logs = getLogs({ ...baseFilters, tipo: 'SYNC', limite: 300 })
                    .filter(l => l.titulo.includes('CADAFE') || l.descripcion.includes('CADAFE'));
            } else {
                logs = getLogs(filters);
            }
            setHistory(logs);

            // Actualizar Conteos de Tabs
            const newCounts = getCountsByType(baseFilters);
            // Contar importaciones CADAFE
            const allSyncs = getLogs({ ...baseFilters, tipo: 'SYNC', limite: 500 });
            newCounts.IMPORT = allSyncs.filter(l => l.titulo.includes('CADAFE') || l.descripcion.includes('CADAFE')).length;
            setCounts(newCounts);

        } catch (error) {
            console.error('Error cargando historial:', error);
        } finally {
            setLoading(false);
            setSelectedIds([]);
        }
    }, [filtroActivo, searchQuery, startDate, endDate]);

    useFocusEffect(
        useCallback(() => {
            const refreshed = getUserById(user.id);
            if (refreshed) setUser(refreshed);
            loadHistoryData();
        }, [user.id, loadHistoryData])
    );

    const handleDeleteSelection = () => {
        setConfirmModal({
            visible: true,
            title: 'Eliminar Selección',
            message: `¿Estás seguro de eliminar los ${selectedIds.length} registros seleccionados?`,
            type: 'danger',
            icon: 'trash-outline',
            onConfirm: () => {
                setConfirmModal(prev => ({ ...prev, visible: false }));
                setTimeout(() => {
                    const count = deleteLogsByIds(selectedIds);
                    if (count > 0) {
                        loadHistoryData();
                        setListKey(prev => prev + 1);
                        setSuccessMsg(`${count} registros eliminados.`);
                        setSuccessType('success');
                    } else {
                        setSuccessMsg('Error al eliminar los registros.');
                        setSuccessType('empty');
                    }
                    setShowSuccess(true);
                    setSelectedIds([]);
                }, 300);
            }
        });
    };

    const handleClearHistory = () => {
        setClearModalVisible(true);
    };

    const onSelectClearOption = (optionId) => {
        let title = '';
        let message = '';
        let onConfirmAction = () => { };

        if (optionId === 'RANGE') {
            setRangeAction('DELETE');
            setShowRangeCalendar(true);
            return;
        }

        if (optionId === 'ALL') {
            title = 'Eliminar Todo';
            message = '¿Estás seguro de borrar el historial completo? Esta acción es irreversible.';
            onConfirmAction = () => {
                setConfirmModal(prev => ({ ...prev, visible: false }));
                setTimeout(() => {
                    const count = clearLogs();
                    if (count >= 0) {
                        setHistory([]);
                        setCounts({ ALL: 0, CREATE: 0, SYNC: 0, UPDATE: 0, DELETE: 0, IMPORT: 0 });
                        setListKey(prev => prev + 1);
                        setSuccessMsg(`Historial eliminado (${count} registros).`);
                        setSuccessType(count > 0 ? 'success' : 'empty');
                    } else {
                        setSuccessMsg('No se pudo limpiar el historial.');
                        setSuccessType('empty');
                    }
                    setShowSuccess(true);
                }, 300);
            };
        } else {
            const days = parseInt(optionId);
            const label = days === 7 ? 'últimos 7 días' : days === 15 ? 'últimos 15 días' : 'último mes';
            title = `Limpiar ${label}`;
            message = `Se borrarán todos los registros generados en los ${label} (incluyendo hoy). ¿Deseas continuar?`;
            onConfirmAction = () => {
                setConfirmModal(prev => ({ ...prev, visible: false }));
                setTimeout(() => {
                    const dateLimit = getPastDate(days);
                    // Usamos startDate para borrar de esa fecha HACIA ADELANTE (lo más reciente)
                    const count = deleteLogsByFilter({ startDate: dateLimit });
                    if (count >= 0) {
                        loadHistoryData();
                        setListKey(prev => prev + 1);
                        setSuccessMsg(count > 0
                            ? `${count} registros de los ${label} eliminados.`
                            : `No hay registros de los ${label}.`
                        );
                        setSuccessType(count > 0 ? 'success' : 'empty');
                    } else {
                        setSuccessMsg('Fallo al eliminar registros recientes.');
                        setSuccessType('empty');
                    }
                    setShowSuccess(true);
                }, 300);
            };
        }

        setConfirmModal({
            visible: true,
            title,
            message,
            type: 'danger',
            icon: 'warning-outline',
            onConfirm: () => {
                onConfirmAction();
                setClearModalVisible(false);
            }
        });
    };

    const openDateSearch = () => {
        setRangeAction('FILTER');
        setShowRangeCalendar(true);
    };

    const handleSelectRange = (start, end) => {
        setShowRangeCalendar(false);
        if (rangeAction === 'FILTER') {
            setStartDate(start);
            setEndDate(end);
        } else {
            handleConfirmRangeDelete(start, end);
        }
    };

    const handleConfirmRangeDelete = (start, end) => {
        setConfirmModal({
            visible: true,
            title: 'Eliminar por Rango',
            message: `¿Borrar registros desde ${start.toLocaleDateString()} hasta ${end.toLocaleDateString()}?`,
            type: 'danger',
            icon: 'warning-outline',
            onConfirm: () => {
                setConfirmModal(prev => ({ ...prev, visible: false }));
                setTimeout(() => {
                    const success = deleteLogsByFilter({ startDate: startOfDay(start), endDate: endOfDay(end) });
                    if (success > 0) {
                        loadHistoryData();
                        setListKey(prev => prev + 1);
                        setSuccessMsg(`${success} registros de el rango eliminados.`);
                        setSuccessType('success');
                    } else if (success === 0) {
                        setSuccessMsg('No hay registros en el rango seleccionado.');
                        setSuccessType('empty');
                    } else {
                        setSuccessMsg('Fallo al eliminar por rango.');
                        setSuccessType('empty');
                    }
                    setShowSuccess(true);
                }, 300);
            }
        });
    };

    const clearDateFilters = () => {
        setStartDate(null);
        setEndDate(null);
    };

    const handleScroll = (event) => {
        const offsetY = event.nativeEvent.contentOffset.y;
        setShowBackToTop(offsetY > 300);
    };

    const scrollToTop = () => {
        if (scrollRef.current) {
            scrollRef.current.scrollToOffset({ offset: 0, animated: true });
        }
    };


    return (
        <LinearGradient colors={colors.gradientColors3} style={styles.container}>
            <StatusBar style={colors.statusBarStyle} />
            <SafeAreaView style={styles.safeArea}>
                <GlobalHeader user={user} />

                <View style={styles.mainHeader}>
                    <View>
                        <Text style={[styles.title, { color: colors.text }]}>Historial de Operaciones</Text>
                        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Registro de actividad del sistema</Text>
                    </View>
                </View>

                {/* BARRA DE BÚSQUEDA Y PAPELERA */}
                <View style={styles.filterSection}>
                    <View style={styles.topSearchRow}>
                        <View style={[styles.searchBar, { flex: 1, backgroundColor: colors.searchBg, borderColor: colors.border }]}>
                            <Ionicons name="search-outline" size={18} color={colors.textTertiary} />
                            <TextInput
                                style={[styles.searchInput, { color: colors.text }]}
                                placeholder="Buscar en historial..."
                                placeholderTextColor={colors.searchPlaceholder}
                                value={searchQuery}
                                onChangeText={setSearchQuery}
                            />
                            {searchQuery.length > 0 && (
                                <TouchableOpacity onPress={() => setSearchQuery('')}>
                                    <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
                                </TouchableOpacity>
                            )}
                        </View>

                        <TouchableOpacity
                            style={[
                                styles.trashBtnAlt, 
                                { backgroundColor: isDark ? 'rgba(229, 62, 62, 0.1)' : '#FFF5F5', borderColor: isDark ? '#E53E3E' : '#FED7D7' },
                                selectedIds.length > 0 && { backgroundColor: '#E53E3E', borderColor: '#E53E3E' }
                            ]}
                            onPress={() => {
                                if (selectedIds.length > 0) {
                                    handleDeleteSelection();
                                } else {
                                    handleClearHistory();
                                }
                            }}
                        >
                            <Ionicons name="trash-outline" size={22} color={selectedIds.length > 0 ? '#FFFFFF' : '#E53E3E'} />
                        </TouchableOpacity>
                    </View>
                    {selectedIds.length > 0 && (
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, marginBottom: 8, paddingHorizontal: 4 }}>
                            <Text style={{ fontSize: 13, fontWeight: 'bold', color: colors.text }}>{selectedIds.length} seleccionados</Text>
                            <TouchableOpacity onPress={() => setSelectedIds([])}>
                                <Text style={{ fontSize: 13, color: colors.primary, fontWeight: 'bold' }}>Cancelar</Text>
                            </TouchableOpacity>
                        </View>
                    )}
                </View>

                {/* FILTROS DE CATEGORÍA + FECHA UNIFICADOS */}
                <View style={{ paddingHorizontal: 20, marginBottom: 12 }}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabsContainer}>
                        {/* Filtro de Fecha integrado como Tab */}
                        <TouchableOpacity
                            style={[
                                styles.tabBtn,
                                { backgroundColor: colors.searchBg, borderColor: colors.border, marginRight: 12, paddingHorizontal: 15 },
                                (startDate || endDate) && { backgroundColor: colors.primary, borderColor: colors.primary }
                            ]}
                            onPress={openDateSearch}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Ionicons name="calendar-sharp" size={14} color={(startDate || endDate) ? 'white' : colors.textSecondary} />
                                <Text style={[styles.tabText, { color: colors.textSecondary }, (startDate || endDate) && { color: 'white' }]}>
                                    {startDate ? `${startDate.toLocaleDateString('es-VE', { day: '2-digit', month: 'short' })} - ${endDate ? endDate.toLocaleDateString('es-VE', { day: '2-digit', month: 'short' }) : '...'}` : 'Filtrar Fecha'}
                                </Text>
                                {(startDate || endDate) && (
                                    <TouchableOpacity onPress={(e) => { e.stopPropagation(); clearDateFilters(); }}>
                                        <Ionicons name="close-circle" size={14} color="white" />
                                    </TouchableOpacity>
                                )}
                            </View>
                        </TouchableOpacity>

                        <FilterTab label="Todos" value="ALL" current={filtroActivo} setFiltro={setFiltroActivo} count={counts.ALL} colors={colors} isDark={isDark} />
                        <FilterTab label="Añadidos" value="CREATE" current={filtroActivo} setFiltro={setFiltroActivo} count={counts.CREATE} colors={colors} isDark={isDark} />
                        <FilterTab label="Sincronizaciones" value="SYNC" current={filtroActivo} setFiltro={setFiltroActivo} count={counts.SYNC} colors={colors} isDark={isDark} />
                        <FilterTab label="Cambios" value="UPDATE" current={filtroActivo} setFiltro={setFiltroActivo} count={counts.UPDATE} colors={colors} isDark={isDark} />
                        <FilterTab label="Eliminados" value="DELETE" current={filtroActivo} setFiltro={setFiltroActivo} count={counts.DELETE} colors={colors} isDark={isDark} />
                        <FilterTab label="Import. CADAFE" value="IMPORT" current={filtroActivo} setFiltro={setFiltroActivo} count={counts.IMPORT} isCadafe colors={colors} isDark={isDark} />
                    </ScrollView>
                </View>

                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
                    <FlatList
                        key={listKey.toString()}
                        ref={scrollRef}
                        data={history}
                        renderItem={({ item, index }) => {
                            const isEquipmentLog = (item.tipo === 'CREATE' || item.tipo === 'UPDATE' || item.tipo === 'DELETE') && (item.titulo.startsWith('CENCAR') || item.titulo.startsWith('CEN'));
                            const isCadafeImport = item.tipo === 'SYNC' && (item.titulo.includes('CADAFE') || item.descripcion.includes('CADAFE'));
                            const isDominioCadafe = item.descripcion && item.descripcion.includes('CADAFE');
                            const isSelected = selectedIds.includes(item.id);
                            const selectModeActive = selectedIds.length > 0;

                            return (
                                <View style={[styles.unifiedCard, { backgroundColor: isSelected ? (isDark ? '#2D3748' : '#E2E8F0') : colors.equipoCardBg, borderColor: isSelected ? colors.primary : colors.border, borderWidth: isSelected ? 1.5 : 0.5, marginHorizontal: 20, marginBottom: index === history.length - 1 ? 100 : 12 }]}>
                                    <TouchableOpacity
                                        style={[styles.logItem, { backgroundColor: isSelected ? (isDark ? '#2D3748' : '#E2E8F0') : colors.equipoCardBg }]}
                                        onPress={() => {
                                            if (selectModeActive) {
                                                if (isSelected) {
                                                    setSelectedIds(prev => prev.filter(id => id !== item.id));
                                                } else {
                                                    setSelectedIds(prev => [...prev, item.id]);
                                                }
                                            } else if (isEquipmentLog) {
                                                navigation.navigate('Consultar', { 
                                                    search: item.titulo,
                                                    filter: { exactMatch: true }
                                                });
                                            }
                                        }}
                                        onLongPress={() => {
                                            if (!isSelected) {
                                                setSelectedIds(prev => [...prev, item.id]);
                                            }
                                        }}
                                        delayLongPress={300}
                                        activeOpacity={isEquipmentLog || selectModeActive ? 0.7 : 1}
                                    >
                                        <View style={[styles.indicator, { backgroundColor: item.color || colors.primary }]} />
                                        <View style={styles.itemContent}>
                                            <View style={styles.itemHeader}>
                                                <Ionicons name={item.icon || 'information-circle'} size={14} color={item.color || colors.primary} />
                                                <Text style={[styles.itemDate, { color: colors.textTertiary }]}>{formatDisplayDate(item.fecha)}</Text>
                                                {isDominioCadafe && (
                                                    <View style={[styles.cadafeBadge, { backgroundColor: isDark ? '#2D261A' : '#FFFBEB', borderColor: isDark ? '#D48B31' : '#FDE68A' }]}>
                                                        <Text style={[styles.cadafeBadgeText, { color: '#D48B31' }]}>CADAFE</Text>
                                                    </View>
                                                )}
                                                {isCadafeImport && (
                                                    <View style={[styles.importBadge, { backgroundColor: isDark ? '#2D261A' : '#FEF3C7' }]}>
                                                        <Ionicons name="cloud-upload" size={10} color="#D48B31" />
                                                        <Text style={[styles.importBadgeText, { color: '#D48B31' }]}>Importación</Text>
                                                    </View>
                                                )}
                                                {isEquipmentLog && (
                                                    <View style={[styles.consultChip, { backgroundColor: isDark ? colors.surfaceSecondary : '#EBF4FF' }]}>
                                                        <Text style={[styles.consultChipText, { color: isDark ? colors.primary : '#0055A0' }]}>Ver equipo</Text>
                                                        <Ionicons name="chevron-forward" size={10} color={isDark ? colors.primary : '#0055A0'} />
                                                    </View>
                                                )}
                                            </View>
                                            <Text style={[styles.itemTitle, { color: item.color || colors.primary }]}>{item.titulo}</Text>
                                            <Text style={[styles.itemDesc, { color: colors.textSecondary }]}>{item.descripcion}</Text>
                                        </View>
                                    </TouchableOpacity>
                                </View>
                            );
                        }}
                        keyExtractor={item => item.id.toString()}
                        onScroll={handleScroll}
                        scrollEventThrottle={16}
                        showsVerticalScrollIndicator={false}
                        initialNumToRender={15}
                        maxToRenderPerBatch={10}
                        windowSize={5}
                        ListEmptyComponent={() => (
                            loading ? (
                                <View style={styles.loadingContainer}>
                                    <ActivityIndicator size="large" color={colors.primary} />
                                    <Text style={[styles.loadingText, { color: colors.textTertiary }]}>Cargando registros...</Text>
                                </View>
                            ) : (
                                <View style={styles.emptyContainer}>
                                    <Ionicons name="documents-outline" size={60} color={colors.textTertiary} />
                                    <Text style={[styles.emptyText, { color: colors.textTertiary }]}>No hay registros para mostrar</Text>
                                    {(searchQuery || startDate || endDate || filtroActivo !== 'ALL') && (
                                        <Text style={[styles.emptySub, { color: colors.textTertiary }]}>Prueba ajustando los filtros</Text>
                                    )}
                                </View>
                            )
                        )}
                    />
                </KeyboardAvoidingView>

                {showBackToTop && (
                    <TouchableOpacity
                        style={[styles.fabBtn, { backgroundColor: colors.primary }]}
                        onPress={scrollToTop}
                        activeOpacity={0.8}
                    >
                        <Ionicons name="arrow-up" size={22} color="white" />
                    </TouchableOpacity>
                )}


                <ConfirmModal
                    {...confirmModal}
                    onClose={() => setConfirmModal({ ...confirmModal, visible: false })}
                />

                <ClearHistoryModal
                    visible={clearModalVisible}
                    onClose={() => setClearModalVisible(false)}
                    onSelectOption={onSelectClearOption}
                />

                <SuccessOverlay
                    visible={showSuccess}
                    message={successMsg}
                    type={successType}
                    duration={2500}
                    onClose={() => setShowSuccess(false)}
                />

                <RangeCalendarModal
                    visible={showRangeCalendar}
                    onClose={() => setShowRangeCalendar(false)}
                    onSelectRange={handleSelectRange}
                />
            </SafeAreaView>
        </LinearGradient>
    );
}

const FilterTab = ({ label, value, current, setFiltro, count, isCadafe, colors, isDark }) => {
    const isActive = current === value;
    const cadafeColor = isDark ? '#D48B31' : '#B7791F';

    return (
        <TouchableOpacity
            style={[
                styles.tabBtn,
                { backgroundColor: colors.searchBg, borderColor: colors.border },
                isActive && { backgroundColor: colors.primary, borderColor: colors.primary },
                isCadafe && isActive && { backgroundColor: cadafeColor, borderColor: cadafeColor },
            ]}
            onPress={() => setFiltro(value)}
        >
            <Text style={[styles.tabText, { color: colors.textSecondary }, isActive && styles.tabTextActive]}>
                {label}{count > 0 ? ` (${count})` : ''}
            </Text>
        </TouchableOpacity>
    );
};


const styles = StyleSheet.create({
    container: { flex: 1 },
    safeArea: { flex: 1 },
    mainHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 10, marginBottom: 15 },
    title: { fontSize: 22, fontWeight: 'bold' },
    subtitle: { fontSize: 13 },
    headerButtons: { flexDirection: 'row', gap: 10 },
    topSearchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 5 },
    trashBtnAlt: { width: 48, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center', borderWidth: 0.5 },

    filterSection: { paddingHorizontal: 20, marginBottom: 10 },
    searchBar: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, paddingHorizontal: 12, height: 44, elevation: 2, gap: 8, borderWidth: 0.5 },
    searchInput: { flex: 1, fontSize: 13 },

    tabsContainer: { marginBottom: 0, maxHeight: 40 },
    tabBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 18, marginRight: 8, borderWidth: 0.5, height: 32, justifyContent: 'center' },
    tabBtnActive: {},
    tabText: { fontSize: 12, fontWeight: '600' },
    tabTextActive: { color: 'white' },

    scrollContent: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 100 },
    unifiedCard: {
        borderRadius: 20,
        overflow: 'hidden',
        elevation: 3,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 10,
        borderWidth: 0.5,
    },
    logItem: {
        flexDirection: 'row',
        padding: 15,
    },
    itemSeparator: {
        borderBottomWidth: 0.3,
    },
    indicator: {
        width: 4,
        borderRadius: 2,
        marginRight: 15,
    },
    itemContent: {
        flex: 1,
    },
    itemHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginBottom: 5,
    },
    itemDate: {
        fontSize: 10,
        fontWeight: 'bold',
        textTransform: 'uppercase',
    },
    itemTitle: {
        fontSize: 14,
        fontWeight: 'bold',
        marginBottom: 4,
    },
    itemDesc: {
        fontSize: 12,
        lineHeight: 18,
    },

    emptyContainer: { alignItems: 'center', marginTop: 60 },
    emptyText: { marginTop: 10, fontSize: 15, fontWeight: 'bold' },
    emptySub: { fontSize: 13, marginTop: 5 },
    loadingContainer: { alignItems: 'center', marginTop: 40 },
    loadingText: { marginTop: 10 },

    fabBtn: { position: 'absolute', right: 20, bottom: 95, width: 48, height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center', elevation: 8, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } },
    consultChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, marginLeft: 'auto' },
    consultChipText: { fontSize: 10, fontWeight: 'bold' },

    // Tab CADAFE
    tabBtnCadafe: {},

    // Badge CADAFE en logs
    cadafeBadge: {
        borderWidth: 0.5,
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: 6,
    },
    cadafeBadgeText: { fontSize: 9, fontWeight: 'bold' },

    // Badge Importación en logs
    importBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: 6,
    },
    importBadgeText: { fontSize: 9, fontWeight: 'bold' },
});
