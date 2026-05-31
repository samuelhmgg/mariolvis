import React from 'react';
import { Modal, StyleSheet, Text, View, TouchableOpacity, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

/**
 * Componente Reutilizable: Modal de Confirmación y Notificación.
 * Muestra alertas estructuradas y requerimientos de confirmación en la UI.
 * Adaptable al tema oscuro/claro y soporta diferentes niveles de severidad (success, danger, warning).
 * @returns {JSX.Element} Modal renderizado
 */
export default function ConfirmModal({
    visible,
    onClose,
    onConfirm,
    title,
    message,
    confirmText = 'Confirmar',
    cancelText = 'Cancelar',
    type = 'primary', // 'primary', 'danger', 'warning', 'success'
    icon = 'help-circle-outline',
    singleButton = false
}) {
    const { colors, isDark } = useTheme();

    React.useEffect(() => {
        if (visible) {
            console.log(`[MODAL] Estado visible: ${visible} | Título: ${title}`);
        }
    }, [visible]);

    const getColors = () => {
        switch (type) {
            case 'danger': return {
                bg: isDark ? 'rgba(229, 62, 62, 0.15)' : '#FFF5F5',
                icon: '#E53E3E',
                btn: '#E53E3E'
            };
            case 'warning': return {
                bg: isDark ? 'rgba(217, 119, 6, 0.15)' : '#FFFBEB',
                icon: isDark ? '#F6AD55' : '#D97706',
                btn: isDark ? '#D97706' : '#D97706'
            };
            case 'success': return {
                bg: isDark ? 'rgba(56, 161, 105, 0.15)' : '#F0FFF4',
                icon: isDark ? '#48BB78' : '#38A169',
                btn: isDark ? '#38A169' : '#38A169'
            };
            default: return {
                bg: isDark ? 'rgba(43, 108, 176, 0.15)' : '#EBF8FF',
                icon: isDark ? colors.primary : '#0055A0',
                btn: isDark ? colors.primary : '#0055A0'
            };
        }
    };

    const modalColors = getColors();

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
            <View style={styles.overlay}>
                <View style={[styles.modalCard, { backgroundColor: colors.menuCard, borderColor: colors.border }]}>
                    {/* Header con Icono */}
                    <View style={[styles.iconCircle, { backgroundColor: modalColors.bg }]}>
                        <Ionicons name={icon} size={40} color={modalColors.icon} />
                    </View>

                    {/* Contenido */}
                    <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
                    <Text style={[styles.message, { color: colors.textSecondary }]}>{message}</Text>

                    {/* Botones */}
                    <View style={styles.buttonRow}>
                        {!singleButton && (
                            <TouchableOpacity style={[styles.cancelBtn, { backgroundColor: isDark ? colors.surfaceSecondary : '#F7FAFC', borderColor: colors.border }]} onPress={onClose}>
                                <Text style={[styles.cancelBtnText, { color: colors.textTertiary }]}>{cancelText}</Text>
                            </TouchableOpacity>
                        )}

                        <TouchableOpacity
                            style={[styles.confirmBtn, { backgroundColor: modalColors.btn }]}
                            onPress={() => {
                                onConfirm();
                            }}
                        >
                            <Text style={styles.confirmBtnText}>{confirmText}</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.7)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 30,
    },
    modalCard: {
        borderRadius: 35,
        padding: 30,
        width: '100%',
        maxWidth: 400,
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.3,
        shadowRadius: 20,
        elevation: 20,
        borderWidth: 0.5,
    },
    iconCircle: {
        width: 80,
        height: 80,
        borderRadius: 40,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 20,
    },
    title: {
        fontSize: 22,
        fontWeight: 'bold',
        marginBottom: 10,
        textAlign: 'center',
    },
    message: {
        fontSize: 15,
        textAlign: 'center',
        lineHeight: 22,
        marginBottom: 30,
    },
    buttonRow: {
        flexDirection: 'row',
        gap: 15,
        width: '100%',
    },
    cancelBtn: {
        flex: 1,
        paddingVertical: 16,
        borderRadius: 18,
        alignItems: 'center',
        borderWidth: 0.5,
    },
    cancelBtnText: {
        fontSize: 16,
        fontWeight: '600',
    },
    confirmBtn: {
        flex: 1,
        paddingVertical: 16,
        borderRadius: 18,
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        shadowRadius: 6,
        elevation: 4,
    },
    confirmBtnText: {
        fontSize: 16,
        fontWeight: 'bold',
        color: 'white',
    },
});
