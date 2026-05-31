import React from 'react';
import { Modal, StyleSheet, Text, View, TouchableOpacity, Dimensions, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

export default function ClearHistoryModal({ visible, onClose, onSelectOption }) {
    const { colors, isDark } = useTheme();

    const options = [
        { id: '7', label: '7 días', icon: 'calendar-outline', color: '#3182CE' },
        { id: '30', label: 'Último mes', icon: 'calendar-number-outline', color: '#DD6B20' },
        { id: 'RANGE', label: 'Personalizado', icon: 'options-outline', color: '#805AD5' },
        { id: 'ALL', label: 'Todo el historial', icon: 'trash-outline', color: '#E53E3E' },
    ];

    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
            <View style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}>
                <TouchableOpacity style={styles.dismissArea} activeOpacity={1} onPress={onClose} />

                <View style={[styles.modalCard, { backgroundColor: colors.menuCard }]}>
                    <View style={[styles.dragHandle, { backgroundColor: colors.border }]} />

                    <View style={styles.header}>
                        <View style={[styles.iconBox, { backgroundColor: isDark ? colors.surfaceSecondary : '#EBF8FF' }]}>
                            <Ionicons name="trash-bin-outline" size={20} color={colors.primary} />
                        </View>
                        <View>
                            <Text style={[styles.title, { color: colors.text }]}>Limpiar Historial</Text>
                            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Seleccione el periodo</Text>
                        </View>
                    </View>

                    <View style={styles.optionsContainer}>
                        {options.map((opt) => (
                            <TouchableOpacity
                                key={opt.id}
                                style={[styles.optionRow, { borderBottomColor: colors.border }]}
                                onPress={() => {
                                    onSelectOption(opt.id);
                                    onClose();
                                }}
                            >
                                <View style={[styles.optionIcon, { backgroundColor: opt.color + '15' }]}>
                                    <Ionicons name={opt.icon} size={18} color={opt.color} />
                                </View>
                                <Text style={[styles.optionLabel, { color: colors.text }]}>{opt.label}</Text>
                                <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                            </TouchableOpacity>
                        ))}
                    </View>

                    <TouchableOpacity style={[styles.cancelBtn, { backgroundColor: isDark ? colors.searchBg : '#F7FAFC', borderColor: colors.border }]} onPress={onClose}>
                        <Text style={[styles.cancelText, { color: colors.textTertiary }]}>Cancelar</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        justifyContent: 'flex-end',
    },
    dismissArea: {
        flex: 1,
    },
    modalCard: {
        borderTopLeftRadius: 30,
        borderTopRightRadius: 30,
        padding: 20,
        paddingBottom: Platform.OS === 'ios' ? 35 : 20,
        shadowColor: '#000',
        elevation: 20,
    },
    dragHandle: {
        width: 36,
        height: 4,
        borderRadius: 2,
        alignSelf: 'center',
        marginBottom: 15,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginBottom: 15,
    },
    iconBox: {
        width: 40,
        height: 40,
        borderRadius: 10,
        justifyContent: 'center',
        alignItems: 'center',
    },
    title: {
        fontSize: 18,
        fontWeight: 'bold',
    },
    subtitle: {
        fontSize: 12,
    },
    optionsContainer: {
        marginBottom: 15,
    },
    optionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        paddingHorizontal: 4,
        borderBottomWidth: 0.3,
    },
    optionIcon: {
        width: 36,
        height: 36,
        borderRadius: 10,
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12,
    },
    optionLabel: {
        flex: 1,
        fontSize: 14,
        fontWeight: '600',
    },
    cancelBtn: {
        paddingVertical: 12,
        borderRadius: 15,
        alignItems: 'center',
        borderWidth: 0.5,
    },
    cancelText: {
        fontSize: 14,
        fontWeight: 'bold',
    },
});
