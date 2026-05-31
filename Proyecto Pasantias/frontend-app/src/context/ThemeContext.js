import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Contexto de gestión de apariencia y sistema de diseño (Theming).
 * Centraliza las paletas de colores Light/Dark y persiste la preferencia del usuario.
 */

const THEME_KEY = 'ACRUX_DARK_MODE';

/** Paleta de colores para el modo claro (Light Mode). */
const lightColors = {
    background: '#f8fbff',
    gradientColors: ['#f8fbff', '#E1E9FF'],
    gradientColors3: ['#f8fbff', '#E1E9FF', '#dee5f8'],
    surface: '#FFFFFF',
    surfaceSecondary: '#F7FAFC',
    surfaceTertiary: '#F8FAFC',
    card: '#FFFFFF',
    text: '#1A202C',
    textSecondary: '#718096',
    textTertiary: '#A0AEC0',
    textInverse: '#FFFFFF',
    primary: '#0055A0',
    primaryLight: '#EBF4FF',
    primaryDark: '#003366',
    border: '#E2E8F0',
    borderLight: '#F7FAFC',
    divider: '#f1f1f1ff',
    headerBg: 'transparent',
    navButton: '#FFFFFF',
    navButtonBorder: '#FFFFFF',
    userButton: '#FFFFFF',
    userButtonBorder: '#FFFFFF',
    avatarBorder: '#FFFFFF',
    menuCard: '#FFFFFF',
    menuArrow: '#FFFFFF',
    notisCard: '#FFFFFF',
    notisArrow: '#FFFFFF',
    notiItemBorder: '#F7FAFC',
    notiIconBg: '#F0FFF4',
    tabBarBg: '#FFFFFF',
    tabBarActive: '#0055A0',
    tabBarInactive: '#718096',
    tabBarShadow: '#000',
    fabButtonBg: '#0055A0',
    fabButtonBorder: '#FFFFFF',
    statCardBg: '#FFFFFF',
    statLabel: '#A0AEC0',
    chartCardBg: '#FFFFFF',
    chartTitle: '#2D3748',
    barLabel: '#4A5568',
    barTrack: '#EDF2F7',
    barValue: '#718096',
    syncBtnBg: '#FFFFFF',
    syncBtnText: '#1A202C',
    syncBtnSub: '#718096',
    iconCircleBg: '#EBF4FF',
    syncContainerBg: '#F7FAFC',
    syncContainerBorder: '#E2E8F0',
    syncInfoLabel: '#718096',
    searchBg: '#FFFFFF',
    searchPlaceholder: '#A0AEC0',
    filterChipBg: '#FFFFFF',
    filterChipText: '#4A5568',
    filterChipActiveBg: '#0055A0',
    filterChipActiveText: '#FFFFFF',
    dropdownBg: '#FFFFFF',
    dropdownBorder: '#E2E8F0',
    dropdownItemBg: '#FFFFFF',
    dropdownItemSelectedBg: '#EBF4FF',
    equipoCardBg: '#FFFFFF',
    detailBg: '#F7FAFC',
    inputBg: '#F8FAFC',
    inputBorder: '#E2E8F0',
    inputText: '#2D3748',
    labelText: '#4A5568',
    modalOverlay: 'rgba(0,0,0,0.6)',
    modalBg: '#FFFFFF',
    statusBarStyle: 'dark',
    successOverlayBg: '#FFFFFF',
    successText: '#1A202C',
    helpSectionBg: '#F8FAFC',
    helpSectionBorder: '#EDF2F7',
    helpSectionHeaderBg: '#FFFFFF',
    helpFooterBg: '#EDF2F7',
    helpFooterBorder: '#E2E8F0',
    logCardBg: '#FFFFFF',
    logItemBg: '#FFFFFF',
    profileCardBg: '#FFFFFF',
    profilePhotoBorder: '#EEF2FF',
    profileGridBg: '#F7FAFC',
    userCardBg: '#FFFFFF',
    adminSectionBg: '#FFFFFF',
    adminHeaderBg: '#EBF4FF',
    adminBorderColor: '#EBF4FF',
    ruleCardBg: '#F0F9FF',
    ruleCardBorder: '#E1E9FF',
    badgeRoleAdminBg: '#C6F6D5',
    badgeRoleStdBg: '#EDF2F7',
    importStatBg: '#F8FAFC',
    previewHeaderBg: '#EBF4FF',
    previewRowAlt: '#F8FAFC',
};

/** Paleta de colores para el modo oscuro (Dark Mode). */
const darkColors = {
    background: '#0F172A',
    gradientColors: ['#0F172A', '#1E293B'],
    gradientColors3: ['#0F172A', '#1E293B', '#0F172A'],
    surface: '#1E293B',
    surfaceSecondary: '#334155',
    surfaceTertiary: '#1E293B',
    card: '#1E293B',
    text: '#FFFFFF',
    textSecondary: '#FFFFFF',
    textTertiary: '#F1F5F9',
    textInverse: '#0F172A',
    primary: '#3B82F6',
    primaryLight: '#1E3A5F',
    primaryDark: '#60A5FA',
    border: '#FFFFFF',        
    borderLight: '#F1F5F9',
    divider: '#FFFFFF',
    headerBg: 'transparent',
    navButton: '#1E293B',
    navButtonBorder: '#FFFFFF',
    userButton: '#1E293B',
    userButtonBorder: '#FFFFFF',
    avatarBorder: '#FFFFFF',
    menuCard: '#1E293B',
    menuArrow: '#1E293B',
    notisCard: '#1E293B',
    notisArrow: '#1E293B',
    notiItemBorder: '#FFFFFF',
    notiIconBg: '#1A3A2A',
    tabBarBg: '#1E293B',
    tabBarActive: '#FFFFFF',
    tabBarInactive: 'rgba(255, 255, 255, 0.6)',
    tabBarShadow: '#000',
    fabButtonBg: '#3B82F6',
    fabButtonBorder: '#FFFFFF',
    statCardBg: '#1E293B',
    statLabel: '#CBD5E1',
    chartCardBg: '#1E293B',
    chartTitle: '#FFFFFF',
    barLabel: '#FFFFFF',
    barTrack: '#334155',
    barValue: '#FFFFFF',
    syncBtnBg: '#1E293B',
    syncBtnText: '#FFFFFF',
    syncBtnSub: '#F1F5F9',
    iconCircleBg: '#1E3A5F',
    syncContainerBg: '#0F172A',
    syncContainerBorder: '#FFFFFF',
    syncInfoLabel: '#F1F5F9',
    searchBg: '#1E293B',
    searchPlaceholder: '#94A3B8',
    filterChipBg: '#1E293B',
    filterChipText: '#F1F5F9',
    filterChipActiveBg: '#3B82F6',
    filterChipActiveText: '#FFFFFF',
    dropdownBg: '#1E293B',
    dropdownBorder: '#FFFFFF',
    dropdownItemBg: '#1E293B',
    dropdownItemSelectedBg: '#1E3A5F',
    equipoCardBg: '#1E293B',
    detailBg: '#0F172A',
    inputBg: '#0F172A',
    inputBorder: '#FFFFFF',
    inputText: '#FFFFFF',
    labelText: '#F1F5F9',
    modalOverlay: 'rgba(0,0,0,0.85)',
    modalBg: '#1E293B',
    statusBarStyle: 'light',
    successOverlayBg: '#1E293B',
    successText: '#FFFFFF',
    helpSectionBg: '#0F172A',
    helpSectionBorder: '#FFFFFF',
    helpSectionHeaderBg: '#1E293B',
    helpFooterBg: '#0F172A',
    helpFooterBorder: '#FFFFFF',
    logCardBg: '#1E293B',
    logItemBg: '#1E293B',
    profileCardBg: '#1E293B',
    profilePhotoBorder: '#FFFFFF',
    profileGridBg: '#0F172A',
    userCardBg: '#1E293B',
    adminSectionBg: '#1E293B',
    adminHeaderBg: '#1E3A5F',
    adminBorderColor: '#FFFFFF',
    ruleCardBg: '#0F172A',
    ruleCardBorder: '#FFFFFF',
    badgeRoleAdminBg: '#1A3A2A',
    badgeRoleStdBg: '#334155',
    importStatBg: '#0F172A',
    previewHeaderBg: '#1E3A5F',
    previewRowAlt: '#0F172A',
};

const ThemeContext = createContext({
    isDark: false,
    colors: lightColors,
    toggleTheme: () => {},
    loadUserTheme: (userId) => {},
});

/**
 * Proveedor del contexto de tema. 
 * Maneja el estado de modo oscuro y expone funciones para persistir preferencias individuales.
 * 
 * @param {Object} props - Hijos de React a envolver.
 */
export function ThemeProvider({ children }) {
    const [isDark, setIsDark] = useState(false);
    const [isLoaded, setIsLoaded] = useState(false);
    const [currentUserId, setCurrentUserId] = useState(null);

    /**
     * Carga de forma asíncrona la preferencia de tema desde el almacenamiento local.
     * Soporta claves individuales por ID de usuario.
     * 
     * @param {string|null} userId - Identificador del usuario actual.
     */
    const loadUserTheme = useCallback(async (userId) => {
        try {
            const key = userId ? `${THEME_KEY}_${userId}` : THEME_KEY;
            const value = await AsyncStorage.getItem(key);
            setIsDark(value === 'true');
            setCurrentUserId(userId);
        } catch (e) {
            console.log("Error loading theme:", e);
        } finally {
            setIsLoaded(true);
        }
    }, []);

    useEffect(() => {
        loadUserTheme(null);
    }, [loadUserTheme]);

    /**
     * Alterna entre modo oscuro y claro, persistiendo el cambio inmediatamente.
     */
    const toggleTheme = useCallback(() => {
        setIsDark(prev => {
            const next = !prev;
            const key = currentUserId ? `${THEME_KEY}_${currentUserId}` : THEME_KEY;
            AsyncStorage.setItem(key, String(next)).catch(() => {});
            return next;
        });
    }, [currentUserId]);

    const colors = isDark ? darkColors : lightColors;

    if (!isLoaded && !currentUserId) return null;

    return (
        <ThemeContext.Provider value={{ isDark, colors, toggleTheme, loadUserTheme }}>
            {children}
        </ThemeContext.Provider>
    );
}

/**
 * Hook personalizado para acceder de forma simplificada al contexto de tema.
 * 
 * @returns {Object} El estado y funciones del proveedor de tema.
 */
export function useTheme() {
    return useContext(ThemeContext);
}

export default ThemeContext;
