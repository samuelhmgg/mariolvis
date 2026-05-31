import { Modal, StyleSheet, Text, View, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../context/ThemeContext';

export default function ExportModal({ visible, onClose, onSelectPDF, onSelectExcel, isGeneratingPdf, isGeneratingExcel }) {
    const { colors, isDark } = useTheme();

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
            <View style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}>
                <View style={[styles.modalCard, { backgroundColor: colors.menuCard, borderColor: colors.border }]}>
                    <View style={styles.header}>
                        <View style={[styles.iconCircle, { backgroundColor: isDark ? colors.surfaceSecondary : '#EBF8FF' }]}>
                            <Ionicons name="download-outline" size={32} color={colors.primary} />
                        </View>
                        <Text style={[styles.title, { color: colors.text }]}>Exportar Reporte</Text>
                        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Selecciona el formato de descarga deseado</Text>
                    </View>

                    <View style={styles.optionsContainer}>
                        {/* Opción PDF */}
                        <TouchableOpacity
                            style={[styles.optionBtn, { backgroundColor: colors.searchBg, borderColor: colors.border }]}
                            onPress={onSelectPDF}
                            disabled={isGeneratingPdf || isGeneratingExcel}
                        >
                            <LinearGradient colors={['#E53E3E', '#C53030']} style={styles.optionIconBox}>
                                {isGeneratingPdf ? (
                                    <ActivityIndicator size="small" color="white" />
                                ) : (
                                    <Ionicons name="document-text" size={30} color="white" />
                                )}
                            </LinearGradient>
                            <View style={styles.optionTextContent}>
                                <Text style={[styles.optionTitle, { color: colors.text }]}>Documento PDF</Text>
                                <Text style={[styles.optionDesc, { color: colors.textSecondary }]}>Ideal para impresión y lectura oficial.</Text>
                            </View>
                            <Ionicons name="chevron-forward" size={20} color={colors.textTertiary} />
                        </TouchableOpacity>

                        {/* Opción Excel */}
                        <TouchableOpacity
                            style={[styles.optionBtn, { backgroundColor: colors.searchBg, borderColor: colors.border }]}
                            onPress={onSelectExcel}
                            disabled={isGeneratingPdf || isGeneratingExcel}
                        >
                            <LinearGradient colors={['#38A169', '#2F855A']} style={styles.optionIconBox}>
                                {isGeneratingExcel ? (
                                    <ActivityIndicator size="small" color="white" />
                                ) : (
                                    <Ionicons name="grid" size={30} color="white" />
                                )}
                            </LinearGradient>
                            <View style={styles.optionTextContent}>
                                <Text style={[styles.optionTitle, { color: colors.text }]}>Libro de Excel</Text>
                                <Text style={[styles.optionDesc, { color: colors.textSecondary }]}>Ideal para análisis de datos y edición.</Text>
                            </View>
                            <Ionicons name="chevron-forward" size={20} color={colors.textTertiary} />
                        </TouchableOpacity>
                    </View>

                    <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
                        <Text style={[styles.closeBtnText, { color: colors.textTertiary }]}>Cancelar</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 25,
    },
    modalCard: {
        borderRadius: 30,
        padding: 25,
        width: '100%',
        maxWidth: 400,
        elevation: 20,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.3,
        shadowRadius: 20,
        borderWidth: 0.5,
    },
    header: {
        alignItems: 'center',
        marginBottom: 25,
    },
    iconCircle: {
        width: 70,
        height: 70,
        borderRadius: 35,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 15,
    },
    title: {
        fontSize: 22,
        fontWeight: 'bold',
    },
    subtitle: {
        fontSize: 14,
        textAlign: 'center',
        marginTop: 5,
    },
    optionsContainer: {
        gap: 15,
        marginBottom: 25,
    },
    optionBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 15,
        borderRadius: 20,
        borderWidth: 0.5,
    },
    optionIconBox: {
        width: 55,
        height: 55,
        borderRadius: 15,
        justifyContent: 'center',
        alignItems: 'center',
    },
    optionTextContent: {
        flex: 1,
        marginLeft: 15,
    },
    optionTitle: {
        fontSize: 16,
        fontWeight: 'bold',
    },
    optionDesc: {
        fontSize: 12,
        marginTop: 2,
    },
    closeBtn: {
        alignItems: 'center',
        paddingVertical: 10,
    },
    closeBtnText: {
        fontSize: 16,
        fontWeight: '600',
    },
});
