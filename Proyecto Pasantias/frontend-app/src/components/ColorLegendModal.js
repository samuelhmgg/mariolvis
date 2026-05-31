import React from 'react';
import { Modal, StyleSheet, Text, View, TouchableOpacity, ScrollView, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

const { height } = Dimensions.get('window');

export default function ColorLegendModal({ visible, onClose }) {
    const { colors, isDark } = useTheme();

    const ColorItem = ({ color, title, description, icon }) => (
        <View style={[styles.colorItem, { backgroundColor: colors.searchBg, borderColor: colors.border }]}>
            <View style={[styles.colorBar, { backgroundColor: color }]} />
            <View style={styles.colorTextContainer}>
                <View style={styles.titleRow}>
                    <Ionicons name={icon} size={18} color={color} style={styles.itemIcon} />
                    <Text style={[styles.colorTitle, { color }]}>{title}</Text>
                </View>
                <Text style={[styles.colorDescription, { color: colors.textSecondary }]}>{description}</Text>
            </View>
        </View>
    );

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
            <View style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}>
                <View style={[styles.modalCard, { backgroundColor: colors.menuCard, borderColor: colors.border }]}>
                    <View style={[styles.header, { borderBottomColor: colors.border }]}>
                        <View style={styles.headerTitleRow}>
                            <View style={[styles.iconBox, { backgroundColor: isDark ? colors.surfaceSecondary : '#EBF4FF' }]}>
                                <Ionicons name="color-palette-outline" size={24} color={colors.primary} />
                            </View>
                            <View>
                                <Text style={[styles.title, { color: colors.text }]}>Leyenda de Colores</Text>
                                <Text style={[styles.subtitle, { color: colors.primary }]}>Referencia Técnica ACRUX</Text>
                            </View>
                        </View>
                        <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                            <Ionicons name="close" size={24} color={colors.textTertiary} />
                        </TouchableOpacity>
                    </View>

                    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollBody}>

                        <Text style={[styles.sectionTitle, { color: colors.textTertiary }]}>Estatus y Dominios</Text>

                        <ColorItem
                            color={isDark ? '#60A5FA' : '#0055A0'}
                            title="Azul (Activo / ELEVAL)"
                            description="Equipos estandarizados del dominio ELEVAL que han reportado contacto reciente con el servidor OCS."
                            icon="desktop-outline"
                        />

                        <ColorItem
                            color="#E53E3E"
                            title="Rojo (Inactivo / ELEVAL)"
                            description="Equipos registrados en el dominio ELEVAL que no han tenido contacto con OCS en el período esperado."
                            icon="cloud-offline"
                        />

                        <ColorItem
                            color="#D48B31"
                            title="Amarillo (CADAFE)"
                            description="Equipos importados desde el dominio CADAFE. Gestionados mediante inventarios externos."
                            icon="desktop-outline"
                        />

                        <ColorItem
                            color="#DD6B20"
                            title="Naranja (No Estándar)"
                            description="Equipos con nomenclaturas antiguas que no cumplen con los estándares técnicos actuales."
                            icon="alert-circle"
                        />

                        <View style={[styles.divider, { backgroundColor: colors.border }]} />

                        <Text style={[styles.sectionTitle, { color: colors.textTertiary }]}>Clasificación por Departamento</Text>

                        <ColorItem
                            color="#38A169"
                            title="Verde (Oficial)"
                            description="El departamento está validado y registrado correctamente en el catálogo corporativo."
                            icon="business-outline"
                        />

                        <ColorItem
                            color={colors.textTertiary}
                            title="Gris (Otros / Manual)"
                            description="Departamentos ingresados manualmente o ubicaciones no identificadas oficialmente."
                            icon="location-outline"
                        />

                    </ScrollView>

                    <View style={[styles.footer, { backgroundColor: isDark ? colors.surfaceSecondary : '#EDF2F7' }]}>
                        <Text style={[styles.footerText, { color: colors.textTertiary }]}>CORPOELEC · SISTEMA ACRUX 2026</Text>
                    </View>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    modalCard: { width: '90%', maxHeight: height * 0.75, borderRadius: 25, overflow: 'hidden', elevation: 15, borderWidth: 0.5 },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 0.3 },
    headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    iconBox: { width: 42, height: 42, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    title: { fontSize: 18, fontWeight: 'bold' },
    subtitle: { fontSize: 11, fontWeight: '800' },
    closeBtn: { padding: 5 },
    scrollBody: { padding: 20 },

    sectionTitle: { fontSize: 14, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 15, marginTop: 5 },

    colorItem: { flexDirection: 'row', marginBottom: 18, borderRadius: 12, overflow: 'hidden', borderWidth: 0.5 },
    colorBar: { width: 6 },
    colorTextContainer: { flex: 1, padding: 12 },
    titleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
    itemIcon: { marginRight: 8 },
    colorTitle: { fontSize: 13, fontWeight: 'bold' },
    colorDescription: { fontSize: 12, lineHeight: 18 },

    divider: { height: 1, marginVertical: 20 },

    footer: { padding: 15, alignItems: 'center' },
    footerText: { fontSize: 10, fontWeight: 'bold', letterSpacing: 1 }
});
