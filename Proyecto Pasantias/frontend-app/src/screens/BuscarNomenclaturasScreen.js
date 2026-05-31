import React, { useState, useCallback, useMemo, useRef } from 'react';
import {StyleSheet, Text, View, TouchableOpacity, TextInput, FlatList, ScrollView, Platform, ActivityIndicator, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from '@react-navigation/native';
import RangeCalendarModal from '../components/RangeCalendarModal';
import { startOfDay, endOfDay } from '../utils/dateUtils';
import { generateEquipmentReport } from '../services/pdfService';
import { generateEquipmentExcel } from '../services/excelService';
import ExportModal from '../components/ExportModal';
import ExcelGenerator from '../components/ExcelGenerator';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import { useTheme } from '../context/ThemeContext';

import { getEquipos, syncEquiposWithAD } from '../services/equipoApiService';
import { getDepartamentosOnline, getNombreDepartamentosOnline } from '../services/departamentoApiService';
import { getAllEquiposLocal, saveEquiposLocal } from '../services/equipoLocalService';
import { getDuplicadosLocalInterdominio, getDuplicadosServidor } from '../services/cadafeService';
import { getUserById } from '../services/userService';
import GlobalHeader from '../components/GlobalHeader';
import ConfirmModal from '../components/ConfirmModal';
import SuccessOverlay from '../components/SuccessOverlay';
import ColorLegendModal from '../components/ColorLegendModal';
import { checkServerConnectivity, networkStatus } from '../config/api';

/**
 * Pantalla de Consulta de Nomenclaturas.
 * Constituye el núcleo de auditoría visual del sistema ACRUX. 
 * Dispone de una grilla reactiva con filtros avanzados (dominio, departamento, asignación, estado OCS, fechas)
 * y un motor local para generar y exportar la data filtrada en formato PDF y Excel corporativo.
 */

const DOMINIOS = ['Todos', 'ELEVAL', 'CADAFE'];
const ASIGNACIONES = ['Todos', 'Asignados', 'Sin Asignar'];
const ESTANDAR_OPTIONS = ['Todos', 'Activos en OCS', 'Inactivos en OCS', 'Estandarizado', 'No estandarizado', 'Cargados Hoy', 'Modificados Hoy', 'Eliminados Hoy', 'Duplicados'];

// ─── Componentes auxiliares estables ─────────────────────────────────────────

const DetailRow = ({ icon, label, value, colors }) => (
    <View style={styles.detailRow}>
        <View style={[styles.detailIconBox, { backgroundColor: colors.detailBg }]}><Ionicons name={icon} size={16} color={colors.textSecondary} /></View>
        <View style={styles.detailContent}>
            <Text style={[styles.detailLabel, { color: colors.textTertiary }]}>{label}</Text>
            <Text style={[styles.detailValue, { color: colors.text }]}>{value || '—'}</Text>
        </View>
    </View>
);



/**
 * Componente EquipoCard Memoizado para alto rendimiento en listas virtuales.
 */
const EquipoCard = React.memo(({ 
    eq, 
    isExpanded, 
    onPress, 
    colors, 
    isDark, 
    renderFullDate 
}) => {
    const esCadafe = (eq.dominio || '').toUpperCase() === 'CADAFE';
    const isOcsInactive = !esCadafe && (!eq.fecha_ultimo_contacto_ocs || eq.fecha_ultimo_contacto_ocs === 'null');

    const accentColor = eq.isDeletedToday ? '#E53E3E' 
        : esCadafe ? '#D48B31'
        : isOcsInactive ? '#E53E3E'
        : eq.esLegacy === 1 ? '#DD6B20' : colors.primary;

    const cardBgColor = isDark
        ? (eq.isDeletedToday ? '#2D1A1A' : esCadafe ? '#2D261A' : isOcsInactive ? '#2D1A1A' : eq.esLegacy === 1 ? '#2D201A' : '#1A2333')
        : (eq.isDeletedToday ? '#FFF5F5' : esCadafe ? '#FFF8EC' : isOcsInactive ? '#FFF5F5' : eq.esLegacy === 1 ? '#FFF5EB' : '#EBF4FF');

    const cardIcon = eq.isDeletedToday ? 'trash-outline'
        : esCadafe ? 'desktop-outline'
        : isOcsInactive ? 'cloud-offline'
        : eq.esLegacy === 1 ? 'alert-circle' : 'desktop-outline';

    return (
        <View style={styles.innerContainer}>
            <TouchableOpacity
                style={[styles.equipoCard, { backgroundColor: colors.equipoCardBg, borderColor: colors.border, borderWidth: 0.5 }]}
                onPress={onPress}
            >
                <View style={[styles.cardAccentBar, { backgroundColor: accentColor }]} />
                <View style={styles.cardHeader}>
                    <View style={[styles.cardIconBox, { backgroundColor: cardBgColor }]}>
                        <Ionicons name={cardIcon} size={22} color={accentColor} />
                    </View>
                    <View style={styles.cardMainInfo}>
                        <Text style={[styles.cardNomenclatura, { color: colors.text }]}>{eq.nomenclatura}</Text>
                        <View style={styles.cardBadgesRow}>
                            <View style={[
                                styles.miniChip,
                                { backgroundColor: isDark ? colors.surfaceSecondary : (esCadafe ? '#FFF3DC' : isOcsInactive ? '#FFF5F5' : undefined) }
                            ]}>
                                <Text style={[
                                    styles.miniChipText,
                                    { color: accentColor, fontWeight: (isOcsInactive || esCadafe) ? 'bold' : 'normal' }
                                ]}>
                                    {esCadafe ? 'CADAFE' : isOcsInactive ? 'Inactivo OCS' : (eq.dominio || '—')}
                                </Text>
                            </View>
                            {eq.esLegacy === 1 && (
                                <View style={[styles.miniChip, { backgroundColor: isDark ? '#2D201A' : '#FEF3C7' }]}>
                                    <Text style={[styles.miniChipText, { color: isDark ? '#F6AD55' : '#92400E' }]}>No estand.</Text>
                                </View>
                            )}
                            <View style={[styles.miniChip, { backgroundColor: isDark ? colors.surfaceTertiary : (eq.deptoEsOficial ? '#F0FFF4' : '#F7FAFC') }]}>
                                <Text style={[styles.miniChipText, { color: isDark ? colors.textSecondary : (eq.deptoEsOficial ? '#276749' : '#718096') }]}>
                                    {eq.deptoNombre}
                                </Text>
                            </View>
                        </View>
                    </View>
                    <Ionicons
                        name={isExpanded ? 'chevron-up' : 'chevron-down'}
                        size={18} color={colors.textTertiary}
                    />
                </View>

                {isExpanded && (
                    <View style={styles.cardDetails}>
                        <View style={[styles.divider, { backgroundColor: colors.divider }]} />
                        <DetailRow 
                            icon="person-outline" 
                            label={esCadafe ? "Usuario" : "Usuario AD"} 
                            value={(eq.usuario || '').toLowerCase() === 'importado de archivo' ? 'N/A' : eq.usuario} 
                            colors={colors} 
                        />
                        {eq.creadoPor && (
                            <DetailRow 
                                icon="shield-checkmark" 
                                label="Verificado Por" 
                                value={typeof eq.creadoPor === 'object' 
                                    ? `${eq.creadoPor.nombre} ${eq.creadoPor.apellido} (@${eq.creadoPor.usuario})`
                                    : 'Auditor Corporativo'} 
                                colors={colors} 
                            />
                        )}
                        <DetailRow icon="business-outline" label="Ubicación" value={eq.ubicacion} colors={colors} />
                        <DetailRow icon="hardware-chip-outline" label="S. Operativo" value={eq.sistema_operativo} colors={colors} />
                        <DetailRow icon="calendar-outline" label="Último Contacto OCS" value={renderFullDate(eq.fecha_ultimo_contacto_ocs)} colors={colors} />
                        <DetailRow icon="sync-outline" label="Sincronización Local" value={renderFullDate(eq.ultima_sincronizacion)} colors={colors} />
                    </View>
                )}
            </TouchableOpacity>
        </View>
    );
}, (prev, next) => {
    return prev.isExpanded === next.isExpanded && prev.isDark === next.isDark && prev.eq === next.eq;
});

// ─── Header con búsqueda y filtros ───────────────────────────────────────────

const SearchHeader = React.memo(({
    searchText, setSearchText,
    selectedDominio, selectedDepto, selectedAsignacion, selectedEstandar,
    activeDropdown, isSyncing, isGeneratingPdf, isGeneratingExcel, totalCount, filteredCount,
    onShowHelp, onPickDate, onClearFilters,
    onOpenDropdown, onSelectDropdown, onCloseDropdown, onPrint, onClearFilter,
    startDate, endDate,
    filtrosDepto = [],
    colors,
    isDark
}) => {
    const filters = [
        { id: 'dominio', lab: selectedDominio === 'Todos' ? 'Servidor' : selectedDominio, act: selectedDominio !== 'Todos', ico: 'server-outline' },
        { id: 'depto', lab: selectedDepto === 'Todos' ? 'Departamento' : (selectedDepto.includes(' - ') ? selectedDepto.split(' - ')[1].trim() : selectedDepto), act: selectedDepto !== 'Todos', ico: 'business-outline' },
        { id: 'asignacion', lab: selectedAsignacion === 'Todos' ? 'Usuario' : selectedAsignacion, act: selectedAsignacion !== 'Todos', ico: 'person-outline' },
        { id: 'fecha', lab: startDate ? `${startDate.toLocaleDateString('es-VE', { day: '2-digit', month: 'short' })}${endDate ? ` - ${endDate.toLocaleDateString('es-VE', { day: '2-digit', month: 'short' })}` : ''}` : 'Fecha', act: !!startDate, ico: 'calendar-outline' },
        { id: 'estandar', lab: selectedEstandar === 'Todos' ? 'Estado' : selectedEstandar, act: selectedEstandar !== 'Todos', ico: 'checkmark-circle-outline' },
    ].sort((a, b) => (b.act ? 1 : 0) - (a.act ? 1 : 0));

    const dropdownOptions =
        activeDropdown === 'dominio' ? DOMINIOS :
            activeDropdown === 'depto' ? filtrosDepto :
                activeDropdown === 'estandar' ? ESTANDAR_OPTIONS :
                    ASIGNACIONES;

    const dropdownTitle =
        activeDropdown === 'dominio' ? 'Seleccionar Servidor' :
            activeDropdown === 'depto' ? 'Seleccionar Departamento' :
                activeDropdown === 'estandar' ? 'Seleccionar Estado' :
                    'Seleccionar Asignación';

    const hasAnyFilter = searchText !== '' || selectedDominio !== 'Todos' || selectedDepto !== 'Todos' ||
        !!startDate || selectedAsignacion !== 'Todos' || selectedEstandar !== 'Todos';

    return (
        <View style={styles.headerWrapper}>
            <View style={styles.innerContainer}>
                {/* Título */}
                <View style={styles.mainHeader}>
                    <View style={styles.titleSection}>
                        <View style={[styles.titleIconBox, { backgroundColor: isDark ? colors.surfaceSecondary : '#EBF4FF', borderColor: colors.border }]}><Ionicons name="search" size={24} color={isDark ? "#FFFFFF" : colors.primary} /></View>
                        <View>
                            <Text style={[styles.mainTitle, { color: colors.text }]}>Consultar Nomenclaturas</Text>
                            <Text style={[styles.mainSubtitle, { color: colors.textSecondary }]}>{String(totalCount || 0)} equipos registrados</Text>
                        </View>
                    </View>
                </View>

                {/* Barra de búsqueda + chips */}
                <View style={styles.searchBox}>
                    <View style={[styles.searchWrapper, { backgroundColor: colors.searchBg, borderColor: colors.border }]}>
                        <Ionicons name="search-outline" size={20} color={colors.textTertiary} />
                        <TextInput
                            style={[styles.searchInput, { color: colors.text }]}
                            placeholder="Buscar..."
                            placeholderTextColor={colors.searchPlaceholder}
                            value={searchText}
                            onChangeText={setSearchText}
                            blurOnSubmit={false}
                        />
                        {searchText.length > 0 && (
                            <TouchableOpacity onPress={() => setSearchText('')}>
                                <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
                            </TouchableOpacity>
                        )}
                    </View>

                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                        {filters.map(f => (
                            <TouchableOpacity
                                key={f.id}
                                style={[
                                    styles.filterChip,
                                    { backgroundColor: colors.filterChipBg, borderColor: colors.border },
                                    f.act && { backgroundColor: colors.filterChipActiveBg, borderColor: colors.filterChipActiveBg }
                                ]}
                                onPress={() => f.id === 'fecha' ? onPickDate() : onOpenDropdown(f.id)}
                            >
                                <Ionicons name={f.ico} size={14} color={f.act ? colors.filterChipActiveText : colors.filterChipText} />
                                <Text style={[
                                    styles.filterChipText,
                                    { color: colors.filterChipText },
                                    f.act && { color: colors.filterChipActiveText }
                                ]} numberOfLines={1}>
                                    {f.lab}
                                </Text>
                                {f.act && (
                                    <TouchableOpacity
                                        onPress={() => onClearFilter(f.id)}
                                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                                    >
                                        <Ionicons name="close-circle" size={14} color="rgba(255,255,255,0.9)" />
                                    </TouchableOpacity>
                                )}
                            </TouchableOpacity>
                        ))}
                        {hasAnyFilter && (
                            <TouchableOpacity
                                style={[styles.clearBtn, { borderColor: isDark ? '#E53E3E' : '#FED7D7', backgroundColor: isDark ? 'rgba(229, 62, 62, 0.1)' : '#FFF5F5' }]}
                                onPress={onClearFilters}
                            >
                                <Ionicons name="trash-outline" size={18} color="#E53E3E" />
                            </TouchableOpacity>
                        )}
                    </ScrollView>

                    {/* Dropdown inline */}
                    {activeDropdown !== null && (
                        <View style={[styles.inlineDropdown, { backgroundColor: colors.dropdownBg, borderColor: colors.dropdownBorder }]}>
                            <View style={[styles.inlineDropdownHeader, { borderBottomColor: colors.border }]}>
                                <Text style={[styles.inlineDropdownTitle, { color: colors.text }]}>{dropdownTitle}</Text>
                                <TouchableOpacity onPress={onCloseDropdown}>
                                    <Ionicons name="close-circle" size={22} color={colors.textTertiary} />
                                </TouchableOpacity>
                            </View>
                            <ScrollView nestedScrollEnabled style={{ maxHeight: 200 }}>
                                {dropdownOptions.map(opt => {
                                    const isSelected =
                                        (activeDropdown === 'dominio' && opt === selectedDominio) ||
                                        (activeDropdown === 'depto' && opt === selectedDepto) ||
                                        (activeDropdown === 'asignacion' && opt === selectedAsignacion) ||
                                        (activeDropdown === 'estandar' && opt === selectedEstandar);
                                    return (
                                        <TouchableOpacity
                                            key={opt}
                                            style={[
                                                styles.inlineDropItem,
                                                { backgroundColor: colors.dropdownItemBg },
                                                isSelected && { backgroundColor: colors.dropdownItemSelectedBg }
                                            ]}
                                            onPress={() => onSelectDropdown(opt)}
                                        >
                                            <Text style={[
                                                styles.inlineDropText,
                                                { color: colors.text },
                                                isSelected && { color: colors.primary, fontWeight: 'bold' }
                                            ]}>
                                                {String(opt || '')}
                                            </Text>
                                            {isSelected && <Ionicons name="checkmark-circle" size={18} color={colors.primary} />}
                                        </TouchableOpacity>
                                    );
                                })}
                            </ScrollView>
                        </View>
                    )}
                </View>

                {/* Botones Acciones */}
                <View style={[styles.actionRow, { justifyContent: 'space-between', marginBottom: 5 }]}>
                    <TouchableOpacity style={[styles.btnLegend, { backgroundColor: colors.primary }]} onPress={onShowHelp}>
                        <Ionicons name="information-circle-outline" size={18} color="white" />
                        <Text style={styles.btnText}>Info de Colores</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.btnPrint, { backgroundColor: colors.primary, borderColor: colors.primary }]}
                        onPress={onPrint}
                        disabled={isGeneratingPdf || isGeneratingExcel}
                    >
                        {(isGeneratingPdf || isGeneratingExcel) ? (
                            <>
                                <ActivityIndicator size="small" color="white" />
                                <Text style={[styles.btnText, { color: 'white' }]}>Cargando...</Text>
                            </>
                        ) : (
                            <>
                                <Ionicons name="document-text-outline" size={18} color="white" />
                                <Text style={[styles.btnText, { color: 'white' }]}>Exportar</Text>
                            </>
                        )}
                    </TouchableOpacity>
                </View>

                <View style={styles.resultsBar}>
                    <Text style={[styles.resultsCount, { color: colors.textSecondary }]}>{String(filteredCount || 0)} encontrados</Text>
                </View>
            </View>
        </View>
    );
});

// ─── Pantalla Principal ───────────────────────────────────────────────────────

export default function BuscarNomenclaturasScreen({ navigation, route }) {
    const insets = useSafeAreaInsets();
    const initialUser = route.params?.user || {};
    const [user, setUser] = useState(initialUser);
    const { colors, isDark } = useTheme();

    const [equipos, setEquipos] = useState([]);
    const [isSyncing, setIsSyncing] = useState(false);
    const [expandedCard, setExpandedCard] = useState(null);

    // Filtros con valores iniciales desde route.params (Dashboard Interactivo)
    const [searchText, setSearchText] = useState(route.params?.search || '');
    const [selectedDominio, setSelectedDominio] = useState(route.params?.filter?.dominio || 'Todos');
    const [selectedDepto, setSelectedDepto] = useState(route.params?.filter?.depto || 'Todos');
    const [startDate, setStartDate] = useState(null);
    const [endDate, setEndDate] = useState(null);
    const [selectedAsignacion, setSelectedAsignacion] = useState('Todos');
    const [selectedEstandar, setSelectedEstandar] = useState(route.params?.filter?.estandar || 'Todos');
    const [exactMatch, setExactMatch] = useState(false);

    // Datos Dinámicos
    const [glosarioDB, setGlosarioDB] = useState([]);
    const [filtrosDepto, setFiltrosDepto] = useState(['Todos', 'Otros']);

    // UI
    const [activeDropdown, setActiveDropdown] = useState(null);
    const [showRangeCalendar, setShowRangeCalendar] = useState(false);
    const [showBackToTop, setShowBackToTop] = useState(false);
    const [showLegend, setShowLegend] = useState(false);
    const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
    const [isGeneratingExcel, setIsGeneratingExcel] = useState(false);
    const [excelData, setExcelData] = useState(null);
    const [showExportModal, setShowExportModal] = useState(false);
    const flatListRef = useRef(null);
    const glosarioMap = useRef(new Map());
    const isDataLoaded = useRef(false); // Para evitar recargas costosas cada vez que se entra a la pestaña // Mapa para búsqueda ultra-rápida de departamentos

    const [confirmModal, setConfirmModal] = useState({ visible: false, title: '', message: '', onConfirm: () => { } });
    const [successMsg, setSuccessMsg] = useState('');
    const [showSuccess, setShowSuccess] = useState(false);

    // Ref para evitar que la limpieza automática borre los parámetros recién aplicados del dashboard
    const skipNextReset = useRef(false);

    const clearFilters = useCallback(() => {
        setSearchText(''); setSelectedDominio('Todos'); setSelectedDepto('Todos');
        setStartDate(null); setEndDate(null);
        setSelectedAsignacion('Todos'); setSelectedEstandar('Todos');
        setActiveDropdown(null);
        setExactMatch(false);
    }, []);

    // Efecto para sincronizar el usuario y manejar búsqueda y filtros externos
    useFocusEffect(
        useCallback(() => {
            // Actualizar usuario
            if (user?.id) {
                const refreshed = getUserById(user.id);
                if (refreshed) setUser(refreshed);
            }

            // Cargar Catálogo de Departamentos y crear Mapa de búsqueda
            getDepartamentosOnline().then(res => {
                if (res.ok) {
                    setGlosarioDB(res.departamentos);
                    // Indexar para búsqueda O(1)
                    const map = new Map();
                    res.departamentos.forEach(d => {
                        map.set(d.nombre.toUpperCase(), d.nombre);
                        (d.siglas || []).forEach(s => map.set(s.toUpperCase(), d.nombre));
                    });
                    glosarioMap.current = map;
                }
            }).finally(() => {
                // Siempre cargar los datos locales DESPUÉS de poblar el glosario
                // Esto garantiza que se vean los nombres oficiales y no las siglas temporales
                if (!isDataLoaded.current) {
                    loadLocalData();
                    isDataLoaded.current = true;
                }
            });
            
            getNombreDepartamentosOnline().then(nombres => setFiltrosDepto(['Todos', ...nombres, 'Otros (No en glosario)']));

            // Manejar filtros pasados por navegación (Dashboard / Notificaciones / Historial)
            if (route.params?.filter || route.params?.search) {
                const { filter, search } = route.params;
                
                const processSearch = async () => {
                    if (search) setSearchText(search);
                    
                    let targetDominio = 'ELEVAL';

                    if (filter) {
                        const { dominio, depto, estandar, exactMatch: isExact } = filter;
                        if (dominio) {
                            setSelectedDominio(dominio);
                            targetDominio = dominio;
                        }
                        if (depto) setSelectedDepto(depto);
                        if (estandar) setSelectedEstandar(estandar);
                        
                        if (isExact && search) {
                            setExactMatch(true);
                            
                            // 1. Verificar si existe localmente
                            const localTerm = search.trim().toUpperCase();
                            const existsLocal = (equipos || []).some(e => e.nomenclatura.toUpperCase() === localTerm);
                            
                            // 2. Si NO existe localmente y estamos online, buscar en el servidor
                            if (!existsLocal) {
                                try {
                                    const isOnline = await checkServerConnectivity();
                                    if (isOnline) {
                                        setIsSyncing(true);
                                        const res = await getEquipos({ nomenclatura: localTerm });
                                        if (res.ok && res.equipos && res.equipos.length > 0) {
                                            // Enriquecer el equipo del servidor con los campos necesarios para el renderizado
                                            const eq = res.equipos[0];
                                            const enriched = {
                                                ...eq,
                                                deptoNombre: eq.departamento || 'No asignado',
                                                deptoEsOficial: false, // Opcional: podrías normalizarlo aquí también
                                                searchSource: `${eq.nomenclatura} ${eq.usuario} ${eq.departamento} ${eq.dominio}`.toLowerCase()
                                            };
                                            // Añadir temporalmente al estado
                                            setEquipos(prev => [enriched, ...prev]);
                                            console.log('[ONLINE_SEARCH] Equipo recuperado del servidor:', enriched.nomenclatura);
                                        }
                                        setIsSyncing(false);
                                    }
                                } catch (e) {
                                    console.log('[ONLINE_SEARCH] Falló búsqueda remota:', e.message);
                                    setIsSyncing(false);
                                }
                            }

                            // Expandir automáticamente
                            setExpandedCard(`${search}-${targetDominio}`);
                        }
                    }
                };

                processSearch();
                skipNextReset.current = true;
                navigation.setParams({ filter: undefined, search: undefined });
            }

            // Solo limpiar si NO estamos recibiendo parámetros nuevos de ningún tipo
            if (!route.params?.filter && !route.params?.search) {
                if (!skipNextReset.current) {
                    clearFilters();
                } else {
                    skipNextReset.current = false;
                }
            }
        }, [user?.id, route.params, clearFilters, loadLocalData])
    );



    // ─── Helpers ─────────────────────────────────────────────────────────────

    const renderFullDate = useCallback((val) => {
        if (!val) return '—';
        try {
            const d = new Date(val);
            if (isNaN(d.getTime())) return val;
            const dd = String(d.getDate()).padStart(2, '0');
            const mm = String(d.getMonth() + 1).padStart(2, '0');
            const yyyy = d.getFullYear();
            let h = d.getHours();
            const min = String(d.getMinutes()).padStart(2, '0');
            const ampm = h >= 12 ? 'PM' : 'AM';
            h = h % 12 || 12;
            return `${dd}/${mm}/${yyyy} - ${String(h).padStart(2, '0')}:${min} ${ampm}`;
        } catch { return '—'; }
    }, []);

    const normalizarDepto = useCallback((v, nomenclature) => {
        const vuNorm = (v || '').trim().toUpperCase();
        const isPending = !v || vuNorm === 'PENDIENTE' || vuNorm === 'PENDIENTE_CLASIFICACION' || vuNorm === 'PENDIENTE POR VERIFICAR';

        // 1. Búsqueda instantánea en Mapa (O(1))
        const deptoOficial = glosarioMap.current.get(vuNorm);
        if (deptoOficial) {
            return { nombre: deptoOficial, esOficial: true, prioridad: 0 };
        }

        // 2. Si está pendiente, intentar identificar por siglas dentro de la nomenclatura
        if (isPending && nomenclature) {
            const nomUpper = nomenclature.toUpperCase();
            // Solo recorremos el mapa si es necesario
            for (let [key, value] of glosarioMap.current) {
                if (key.length > 2 && nomUpper.includes(key)) {
                    return { nombre: value, esOficial: true, prioridad: 0 };
                }
            }
            return { nombre: 'PENDIENTE', esOficial: false, prioridad: 2 };
        }

        return { nombre: v || 'PENDIENTE', esOficial: false, prioridad: 1 };
    }, []);

    // ─── Carga de datos locales ───────────────────────────────────────────────

    const loadLocalData = useCallback(() => {
        try {
            const local = getAllEquiposLocal() || [];
            const map = glosarioMap.current;

            // 1. Equipos activos
            const enriched = local.map(eq => {
                const vuNorm = (eq.departamento || '').trim().toUpperCase();
                let deptoN = map.get(vuNorm) || eq.departamento || 'PENDIENTE';
                let deptoOficial = map.has(vuNorm);

                if (!deptoOficial && (deptoN === 'PENDIENTE' || !eq.departamento)) {
                    const nomU = (eq.nomenclatura || '').toUpperCase();
                    for (let [key, val] of map) {
                        if (key.length > 2 && nomU.includes(key)) {
                            deptoN = val;
                            deptoOficial = true;
                            break;
                        }
                    }
                }
                
                return { 
                    ...eq, 
                    deptoNombre: deptoN, 
                    deptoEsOficial: deptoOficial,
                    deptoNormalizado: deptoN.toLowerCase(),
                    searchSource: `${eq.nomenclatura} ${eq.usuario} ${deptoN} ${eq.ubicacion} ${eq.dominio}`.toLowerCase()
                };
            });

            // 2. Inyectar Marcas de Modificados y Ghosts de Eliminados Hoy (Historial)
            try {
                const { getDatabase } = require('../database/database');
                const db = getDatabase();
                const now = new Date();
                const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                
                const historialHoy = db.getAllSync(
                    "SELECT titulo as nomenclatura, tipo, descripcion FROM historial_operaciones WHERE fecha LIKE ?",
                    [`${todayStr}%`]
                );

                if (historialHoy && historialHoy.length > 0) {
                    const modificadosSet = new Set(historialHoy.filter(h => h.tipo === 'UPDATE').map(h => (h.nomenclatura || '').trim().toUpperCase()));
                    const añadidosSet = new Set(historialHoy.filter(h => h.tipo === 'INSERT').map(h => (h.nomenclatura || '').trim().toUpperCase()));
                    const eliminados = historialHoy.filter(h => h.tipo === 'DELETE');

                    // Marcar modificados y añadidos
                    enriched.forEach(eq => {
                        const nomU = (eq.nomenclatura || '').trim().toUpperCase();
                        if (modificadosSet.has(nomU)) {
                            eq.isModifiedToday = true;
                        }
                        if (añadidosSet.has(nomU)) {
                            eq.isAddedToday = true;
                        }
                    });
                    console.log(`[AUDIT] Hoy: ${modificadosSet.size} mods, ${añadidosSet.size} adds, ${eliminados.length} dels`);

                    // Inyectar eliminados (Ghosts)
                    eliminados.forEach(h => {
                        if (!enriched.some(e => e.nomenclatura === h.nomenclatura)) {
                            let extractedDominio = 'ELEVAL';
                            if (h.descripcion && h.descripcion.includes('CADAFE')) {
                                extractedDominio = 'CADAFE';
                            }
                            enriched.push({
                                nomenclatura: h.nomenclatura,
                                dominio: extractedDominio,
                                departamento: 'S/D',
                                usuario: 'S/U',
                                isDeletedToday: true,
                                deptoNombre: 'ELIMINADO',
                                deptoEsOficial: false,
                                deptoNormalizado: 'eliminado',
                                searchSource: `${h.nomenclatura} eliminado`.toLowerCase()
                            });
                        }
                    });
                }
            } catch (err) {
                console.log('Error inyectando eliminados:', err);
            }

            setEquipos(enriched);
        } catch (e) { console.log('Error cargando datos locales:', e); }
    }, []);

    // Eliminado el useFocusEffect redundante para loadLocalData(), 
    // ahora está garantizado post-glosario.

    // ─── Sincronización ───────────────────────────────────────────────────────

    const handleSyncManual = async (full = false) => {
        if (isSyncing) return;
        setIsSyncing(true);

        // Forzar recarga tras sync
        isDataLoaded.current = false;
        
        loadLocalData();
        setSuccessMsg(full ? 'Actualizando desde AD...' : 'Datos locales actualizados');
        setShowSuccess(true);

        // 2. Proceso de red (No bloquea el mensaje anterior)
        try {
            const isOnline = await checkServerConnectivity();

            if (full) {
                if (!isOnline) {
                    setConfirmModal({
                        visible: true, title: 'Sin Conexión',
                        message: 'Para actualizar desde el AD debes estar conectado.',
                        onConfirm: () => setConfirmModal({ ...confirmModal, visible: false })
                    });
                    setIsSyncing(false);
                    return;
                }
                const resAd = await syncEquiposWithAD();
                if (resAd.ok) {
                    await AsyncStorage.setItem('LAST_AD_SYNC', new Date().toISOString());
                    setSuccessMsg('¡Sincronización AD Completa!');
                    setShowSuccess(true);
                }
            } else if (isOnline) {
                const res = await getEquipos();
                if (res.equipos) {
                    saveEquiposLocal(res.equipos);
                    await AsyncStorage.setItem('LAST_LOCAL_SYNC', new Date().toISOString());
                    setSuccessMsg('Inventario actualizado desde el servidor');
                    setShowSuccess(true);
                }
                loadLocalData();
            }
        } catch (e) {
            console.log('Sync de red silencioso falló');
        } finally { setIsSyncing(false); }
    };

    // ─── Generación de PDF ────────────────────────────────────────────────────

    const handleGeneratePDF = async () => {
        setIsGeneratingPdf(true);
        try {
            const reportFilters = {
                search: searchText,
                dominio: selectedDominio,
                depto: selectedDepto,
                estandar: selectedEstandar
            };

            // ORDENAR POR DEPARTAMENTO PARA EL REPORTE (A-Z)
            const reportData = [...sortedEquipos].sort((a, b) => {
                const deptA = (a.deptoNombre || 'PENDIENTE').toUpperCase();
                const deptB = (b.deptoNombre || 'PENDIENTE').toUpperCase();
                return deptA.localeCompare(deptB);
            });

            const result = await generateEquipmentReport(reportData, {}, reportFilters);
            if (!result.ok) {
                setConfirmModal({
                    visible: true, title: 'Error de Reporte',
                    message: result.error || 'No se pudo generar el PDF.',
                    confirmText: 'Cerrar', type: 'danger', icon: 'alert-circle-outline',
                    singleButton: true, onConfirm: () => setConfirmModal(prev => ({ ...prev, visible: false })),
                });
            }
        } catch (error) {
            console.error('Error fatal al generar reporte:', error);
            setConfirmModal({
                visible: true, title: 'Error Inesperado',
                message: 'Ocurrió un error crítico al procesar el documento.',
                confirmText: 'Aceptar', type: 'danger', icon: 'alert-circle-outline',
                onConfirm: () => setConfirmModal(prev => ({ ...prev, visible: false })),
            });
        } finally {
            setIsGeneratingPdf(false);
            setShowExportModal(false);
        }
    };

    const handleGenerateExcel = async () => {
        setIsGeneratingExcel(true);
        try {
            // Cargar imágenes corporativas localmente para el motor
            const hAsset = Asset.fromModule(require('../../assets/arriba.jpg'));
            const fAsset = Asset.fromModule(require('../../assets/abajo.jpg'));
            await Promise.all([hAsset.downloadAsync(), fAsset.downloadAsync()]);

            const headerBase64 = await FileSystem.readAsStringAsync(hAsset.localUri, { encoding: 'base64' });
            const footerBase64 = await FileSystem.readAsStringAsync(fAsset.localUri, { encoding: 'base64' });

            // ORDENAR POR DEPARTAMENTO PARA EL EXCEL (A-Z)
            const excelSorted = [...sortedEquipos].sort((a, b) => {
                const deptA = (a.deptoNombre || 'PENDIENTE').toUpperCase();
                const deptB = (b.deptoNombre || 'PENDIENTE').toUpperCase();
                return deptA.localeCompare(deptB);
            });

            setExcelData({
                equipos: excelSorted,
                filters: { dominio: selectedDominio, depto: selectedDepto },
                headerBase64,
                footerBase64
            });
        } catch (error) {
            console.error('Error al preparar motor de Excel:', error);
            setIsGeneratingExcel(false);
            setShowExportModal(false);
        }
    };

    // ─── Filtrado y Orden ──────────────────────────────────────────────

    const filteredEquipos = useMemo(() => {
        // En modo exactMatch (desde notificación/historial), priorizamos el código exacto
        if (exactMatch && searchText) {
            const term = searchText.trim().toUpperCase();
            return (equipos || []).filter(eq => 
                eq.nomenclatura.toUpperCase() === term && 
                (selectedDominio === 'Todos' || eq.dominio === selectedDominio)
            );
        }

        const keywords = searchText.toLowerCase().trim().split(/\s+/).filter(k => k.length > 0);
        return (equipos || []).filter(eq => {
            if (keywords.length > 0 && !keywords.every(kw => eq.searchSource.includes(kw))) return false;
            if (selectedDominio !== 'Todos' && eq.dominio !== selectedDominio) return false;

            if (selectedDepto !== 'Todos') {
                if (selectedDepto === 'Otros (No en glosario)') {
                    if (eq.deptoEsOficial) return false;
                } else {
                    const deptoName = selectedDepto.includes(' - ') ? selectedDepto.split(' - ')[1].trim() : selectedDepto;
                    const fl = deptoName.toLowerCase();
                    if (!eq.deptoNormalizado.includes(fl) && !(eq.departamento || '').toLowerCase().includes(fl)) return false;
                }
            }

            if (startDate) {
                const startStr = startOfDay(startDate);
                const endStr = endDate ? endOfDay(endDate) : endOfDay(startDate);

                const matchesDate = [
                    eq.fecha_creacion_ad, 
                    eq.fecha_modificacion_ad, 
                    eq.fecha_registro, 
                    eq.fecha_importacion
                ].some(fechaRaw => {
                    if (!fechaRaw) return false;
                    try {
                        // Limpiar formato si es necesario y convertir a ISO
                        const dISO = new Date(fechaRaw).toISOString();
                        return dISO >= startStr && dISO <= endStr;
                    } catch { return false; }
                });

                if (!matchesDate) return false;
            }

            if (selectedAsignacion !== 'Todos') {
                const u = (eq.usuario || '').toLowerCase().trim();
                const hasU = u !== '' && u !== 'sin asignar' && u !== 'pendiente' && u !== 'n/a' && u !== 'importado de archivo';
                if (selectedAsignacion === 'Asignados' && !hasU) return false;
                if (selectedAsignacion === 'Sin Asignar' && hasU) return false;
            }

            if (selectedEstandar !== 'Todos') {
                if (selectedEstandar === 'Activos en OCS') {
                    if ((eq.dominio || '').toUpperCase() === 'CADAFE' || !eq.fecha_ultimo_contacto_ocs) return false;
                }
                else if (selectedEstandar === 'Inactivos en OCS') {
                    if ((eq.dominio || '').toUpperCase() === 'CADAFE' || eq.fecha_ultimo_contacto_ocs) return false;
                }
                else if (selectedEstandar === 'Estandarizado') {
                    if (eq.esLegacy === 1) return false;
                }
                else if (selectedEstandar === 'No estandarizado') {
                    if (eq.esLegacy !== 1) return false;
                }
                else if (selectedEstandar === 'Cargados Hoy') {
                    if (eq.isAddedToday) return true;
                    return false;
                }
                else if (selectedEstandar === 'Modificados Hoy') {
                    if (eq.isModifiedToday) return true;
                    return false;
                }
                else if (selectedEstandar === 'Eliminados Hoy') {
                    // Si el equipo es un "ghost" (marcado como eliminado), lo dejamos pasar
                    if (eq.isDeletedToday) return true;
                    return false;
                }
                else if (selectedEstandar === 'Duplicados') {
                    const nomNorm = (eq.nomenclatura || '').trim().toUpperCase();
                    const domNorm = (eq.dominio || '').toUpperCase();
                    
                    const esDuplicadoInterdominio = equipos.some(other =>
                        (other.nomenclatura || '').trim().toUpperCase() === nomNorm &&
                        (other.dominio || '').toUpperCase() !== domNorm
                    );

                    if (!esDuplicadoInterdominio) return false;
                }
            }

            return true;
        });
    }, [equipos, searchText, selectedDominio, selectedDepto, startDate, endDate, selectedAsignacion, selectedEstandar]);

    const sortedEquipos = useMemo(() =>
        [...filteredEquipos].sort((a, b) => {
            // 1. Priorizar Activos (ELEVAL con OCS o CADAFE)
            const isAActive = (a.dominio || '').toUpperCase() === 'CADAFE' || (!!a.fecha_ultimo_contacto_ocs && a.fecha_ultimo_contacto_ocs !== 'null');
            const isBActive = (b.dominio || '').toUpperCase() === 'CADAFE' || (!!b.fecha_ultimo_contacto_ocs && b.fecha_ultimo_contacto_ocs !== 'null');
            
            if (isAActive !== isBActive) return isAActive ? -1 : 1;

            // 2. Estandarizado (No legacy) primero
            if (a.esLegacy !== b.esLegacy) return (a.esLegacy || 0) - (b.esLegacy || 0);

            // 3. Prioridad por Dominio (ELEVAL primero)
            if (a.dominio !== b.dominio) return a.dominio === 'ELEVAL' ? -1 : 1;

            // 4. Alfabético por nomenclatura
            return (a.nomenclatura || '').localeCompare(b.nomenclatura || '');
        }),
        [filteredEquipos]);

    // ─── Acciones de filtros ──────────────────────────────────────────────────

    const handleClearFilter = useCallback((id) => {
        if (id === 'dominio') setSelectedDominio('Todos');
        if (id === 'depto') setSelectedDepto('Todos');
        if (id === 'asignacion') setSelectedAsignacion('Todos');
        if (id === 'fecha') { setStartDate(null); setEndDate(null); }
        if (id === 'estandar') setSelectedEstandar('Todos');
        setActiveDropdown(null);
    }, []);

    const handleFilterPress = useCallback((id) => {
        if (id === 'fecha') { setShowRangeCalendar(true); setActiveDropdown(null); }
        else { setActiveDropdown(prev => prev === id ? null : id); }
    }, []);

    const handleDropdownSelect = useCallback((value) => {
        if (activeDropdown === 'dominio') setSelectedDominio(value);
        if (activeDropdown === 'depto') setSelectedDepto(value);
        if (activeDropdown === 'asignacion') setSelectedAsignacion(value);
        if (activeDropdown === 'estandar') setSelectedEstandar(value);
        setActiveDropdown(null);
    }, [activeDropdown]);

    const handleSelectRange = (start, end) => {
        setStartDate(start);
        setEndDate(end);
        setShowRangeCalendar(false);
    };

    // ─── Render de Cards ──────────────────────────────────────────────────────

    const renderItem = useCallback(({ item: eq }) => {
        const cardUniqueId = `${eq.nomenclatura}-${eq.dominio}`;
        const isExpanded = expandedCard === cardUniqueId;

        return (
            <EquipoCard
                eq={eq}
                isExpanded={isExpanded}
                colors={colors}
                isDark={isDark}
                renderFullDate={renderFullDate}
                onPress={() => {
                    const targetId = `${eq.nomenclatura}-${eq.dominio}`;
                    if (!isExpanded && networkStatus.isOnline === false) {
                        setConfirmModal({
                            visible: true,
                            title: 'Modo de Consulta Offline',
                            message: 'Estás visualizando datos locales. La información de este equipo (como la última sincronización u OCS) podría no ser la más reciente al no haber conexión con el servidor.',
                            confirmText: 'Ver Detalles',
                            type: 'warning',
                            icon: 'cloud-offline-outline',
                            singleButton: true,
                            onConfirm: () => {
                                setConfirmModal(prev => ({ ...prev, visible: false }));
                                setExpandedCard(targetId);
                            }
                        });
                    } else {
                        setExpandedCard(prev => prev === targetId ? null : targetId);
                    }
                }}
            />
        );
    }, [expandedCard, colors, isDark, renderFullDate]);

    const handleScroll = useCallback((e) => {
        setShowBackToTop(e.nativeEvent.contentOffset.y > 150);
    }, []);

    // ─── Render Principal ─────────────────────────────────────────────────────

    return (
        <LinearGradient colors={colors.gradientColors3} style={styles.container}>
            <StatusBar style={colors.statusBarStyle} />
            <SafeAreaView style={styles.safeArea}>
                <GlobalHeader user={user} />

                <SearchHeader
                    searchText={searchText} setSearchText={setSearchText}
                    selectedDominio={selectedDominio} selectedDepto={selectedDepto}
                    selectedAsignacion={selectedAsignacion}
                    selectedEstandar={selectedEstandar}
                    startDate={startDate} endDate={endDate}
                    activeDropdown={activeDropdown} isSyncing={isSyncing} isGeneratingPdf={isGeneratingPdf}
                    isGeneratingExcel={isGeneratingExcel}
                    totalCount={equipos.length} filteredCount={filteredEquipos.length}
                    onShowHelp={() => setShowLegend(true)}
                    onPickDate={() => setShowRangeCalendar(true)}
                    onClearFilters={clearFilters}
                    onOpenDropdown={handleFilterPress}
                    onSelectDropdown={handleDropdownSelect}
                    onCloseDropdown={() => setActiveDropdown(null)}
                    onClearFilter={handleClearFilter}
                    onPrint={() => setShowExportModal(true)}
                    filtrosDepto={filtrosDepto}
                    colors={colors}
                    isDark={isDark}
                />

                <FlatList
                    ref={flatListRef}
                    data={sortedEquipos}
                    renderItem={renderItem}
                    keyExtractor={item => `${item.nomenclatura}-${item.dominio}`}
                    contentContainerStyle={[styles.scrollContent, { paddingBottom: 120 + insets.bottom }]}
                    onScroll={handleScroll}
                    scrollEventThrottle={16}
                    keyboardShouldPersistTaps="handled"
                    initialNumToRender={10}
                    maxToRenderPerBatch={10}
                    windowSize={5}
                    removeClippedSubviews={true}
                    getItemLayout={(data, index) => ({ length: 85, offset: 85 * index, index })}
                    updateCellsBatchingPeriod={50}
                />

                {/* Botones flotantes */}
                <View style={[styles.fabContainer, { bottom: 75 + insets.bottom }]}>
                    {showBackToTop && (
                        <TouchableOpacity
                            style={[styles.fabBtn, { backgroundColor: colors.primary }]}
                            onPress={() => flatListRef.current?.scrollToOffset({ offset: 0, animated: true })}
                            activeOpacity={0.8}
                        >
                            <Ionicons name="arrow-up" size={22} color="white" />
                        </TouchableOpacity>
                    )}
                </View>

                {/* Modales */}
                <ConfirmModal
                    visible={confirmModal.visible}
                    {...confirmModal}
                    onClose={() => setConfirmModal(prev => ({ ...prev, visible: false }))}
                />
                <SuccessOverlay visible={showSuccess} message={successMsg} onClose={() => setShowSuccess(false)} />
                <ColorLegendModal visible={showLegend} onClose={() => setShowLegend(false)} />

                <RangeCalendarModal
                    visible={showRangeCalendar}
                    onClose={() => setShowRangeCalendar(false)}
                    onSelectRange={handleSelectRange}
                />

                <ExportModal
                    visible={showExportModal}
                    onClose={() => setShowExportModal(false)}
                    isGeneratingPdf={isGeneratingPdf}
                    isGeneratingExcel={isGeneratingExcel}
                    onSelectPDF={handleGeneratePDF}
                    onSelectExcel={handleGenerateExcel}
                />

                {/* Generador de Excel Offline via WebView */}
                <ExcelGenerator
                    data={excelData}
                    onComplete={() => {
                        setIsGeneratingExcel(false);
                        setExcelData(null);
                        setShowExportModal(false);
                    }}
                    onError={(err) => {
                        setIsGeneratingExcel(false);
                        setExcelData(null);
                        setShowExportModal(false);
                        setConfirmModal({
                            visible: true, title: 'Error de Motor',
                            message: 'No se pudo completar el reporte: ' + err,
                            confirmText: 'Aceptar', type: 'danger', icon: 'alert-circle-outline',
                            onConfirm: () => setConfirmModal(prev => ({ ...prev, visible: false })),
                        });
                    }}
                />
            </SafeAreaView>
        </LinearGradient>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    safeArea: { flex: 1 },
    innerContainer: { paddingHorizontal: 20 },
    scrollContent: { paddingBottom: 100 },

    headerWrapper: { marginBottom: 10 },
    mainHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 10 },
    titleSection: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    titleIconBox: { width: 48, height: 48, borderRadius: 14, justifyContent: 'center', alignItems: 'center', elevation: 2, borderWidth: 0.5 },
    mainTitle: { fontSize: 18, fontWeight: 'bold' },
    mainSubtitle: { fontSize: 11, marginTop: 2 },

    searchBox: { gap: 10, marginBottom: 10 },
    searchWrapper: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, height: 50, borderRadius: 15, borderWidth: 0.5, gap: 10, elevation: 2 },
    searchInput: { flex: 1, fontSize: 15, fontWeight: '500' },
    filterRow: { gap: 8, paddingBottom: 2 },
    filterChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 0.5, elevation: 1 },
    filterChipActive: { elevation: 3 },
    filterChipText: { fontSize: 13, fontWeight: '600' },
    filterChipTextActive: { fontWeight: 'bold' },
    clearBtn: { width: 40, height: 38, borderRadius: 10, justifyContent: 'center', alignItems: 'center', borderWidth: 0.5 },

    inlineDropdown: { marginTop: 5, borderRadius: 15, borderWidth: 0.5, elevation: 5, overflow: 'hidden' },
    inlineDropdownHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 12, borderBottomWidth: 0.3 },
    inlineDropdownTitle: { fontSize: 14, fontWeight: 'bold' },
    inlineDropItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 12, borderBottomWidth: 0.3, borderBottomColor: 'rgba(0,0,0,0.05)' },
    inlineDropText: { fontSize: 14 },

    actionRow: { flexDirection: 'row', gap: 10, marginTop: 5 },
    btnLegend: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 42, borderRadius: 12, elevation: 2 },
    btnPrint: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 42, borderRadius: 12, borderWidth: 0.5 },
    btnText: { fontSize: 13, fontWeight: 'bold', color: 'white' },

    resultsBar: { marginBottom: 5 },
    resultsCount: { fontSize: 12, fontWeight: '700' },

    equipoCard: { borderRadius: 20, marginBottom: 12, elevation: 3, overflow: 'hidden', borderWidth: 0.5 },
    cardAccentBar: { width: 6, height: '100%', position: 'absolute', left: 0, top: 0 },
    cardHeader: { flexDirection: 'row', alignItems: 'center', padding: 15, gap: 12 },
    cardIconBox: { width: 44, height: 44, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
    cardMainInfo: { flex: 1, gap: 4 },
    cardNomenclatura: { fontSize: 16, fontWeight: 'bold' },
    cardBadgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    miniChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
    miniChipText: { fontSize: 11, fontWeight: '600' },

    cardDetails: { padding: 15, paddingTop: 0, gap: 8 },
    detailRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    detailIconBox: { width: 32, height: 32, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
    detailContent: { flex: 1 },
    detailLabel: { fontSize: 10, fontWeight: 'bold', marginBottom: 1 },
    detailValue: { fontSize: 13, fontWeight: '600' },
    divider: { height: 1, marginVertical: 5 },

    fabContainer: { position: 'absolute', bottom: 100, right: 20 },
    fabBtn: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center', elevation: 5 }
});
