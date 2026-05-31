import React, { useState } from 'react';
import { Modal, StyleSheet, Text, View, TouchableOpacity, ScrollView, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

const { height } = Dimensions.get('window');

export default function HelpModal({ visible, onClose }) {
    const { colors, isDark } = useTheme();
    const [expandedSection, setExpandedSection] = useState('INTRO');

    const toggleSection = (section) => {
        setExpandedSection(expandedSection === section ? null : section);
    };

    const HelpSection = ({ id, icon, title, children }) => (
        <View style={[styles.sectionContainer, { backgroundColor: colors.searchBg, borderColor: colors.border }]}>
            <TouchableOpacity
                style={[styles.sectionHeader, { backgroundColor: colors.equipoCardBg }, expandedSection === id && { backgroundColor: isDark ? colors.primary : '#0055A0' }]}
                onPress={() => toggleSection(id)}
                activeOpacity={0.7}
            >
                <View style={styles.titleRow}>
                    <Ionicons name={icon} size={22} color={expandedSection === id ? 'white' : (isDark ? colors.primary : '#0055A0')} />
                    <Text style={[styles.sectionTitle, { color: colors.text }, expandedSection === id && styles.sectionTitleActive]}>{title}</Text>
                </View>
                <Ionicons
                    name={expandedSection === id ? "chevron-up" : "chevron-down"}
                    size={20}
                    color={expandedSection === id ? 'white' : colors.textTertiary}
                />
            </TouchableOpacity>
            {expandedSection === id && (
                <View style={[styles.sectionContent, { borderTopColor: colors.border, backgroundColor: colors.searchBg }]}>
                    {children}
                </View>
            )}
        </View>
    );

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
            <View style={styles.overlay}>
                <View style={[styles.modalCard, { backgroundColor: colors.menuCard }]}>
                    <View style={[styles.header, { borderBottomColor: colors.border }]}>
                        <View style={styles.headerTitleRow}>
                            <View style={[styles.iconBox, { backgroundColor: isDark ? colors.surfaceSecondary : '#EBF4FF' }]}>
                                <Ionicons name="help-buoy" size={24} color={colors.primary} />
                            </View>
                            <View>
                                <Text style={[styles.title, { color: colors.text }]}>Guía de Usuario ACRUX</Text>
                                <Text style={[styles.subtitle, { color: colors.primary }]}>Soporte Integral CORPOELEC</Text>
                            </View>
                        </View>
                        <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                            <Ionicons name="close" size={24} color={colors.textTertiary} />
                        </TouchableOpacity>
                    </View>

                    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollBody}>

                        <HelpSection id="INTRO" icon="star-outline" title="Introducción y Conectividad">
                            <Text style={[styles.text, { color: colors.textSecondary }]}>ACRUX es la plataforma central para la gestión de nomenclaturas técnicas registradas en el dominio Eleval. Funciona en dos estados principales:</Text>
                            <Text style={[styles.step, { color: colors.primary }]}>Estado de Red:</Text>
                            <Text style={[styles.text, { color: colors.textSecondary }]}>- Punto Verde: Conectado a la Red Corporativa. Acceso total a servidores.</Text>
                            <Text style={[styles.text, { color: colors.textSecondary }]}>- Punto Rojo: Modo Offline. Consultas limitadas a la base de datos local del dispositivo.</Text>
                        </HelpSection>

                        <HelpSection id="SYNC" icon="sync-outline" title="Sincronización (Home)">
                            <Text style={[styles.text, { color: colors.textSecondary }]}>El motor de datos se actualiza mediante gestos en el botón central:</Text>
                            <Text style={[styles.text, { color: colors.textSecondary }]}>- Toque Rápido: Actualiza los contadores locales con la caché del teléfono.</Text>
                            <Text style={[styles.text, { color: colors.textSecondary }]}>- Toque Largo (Mantener): Inicia la sincronización profunda con el Directorio Activo (AD).</Text>
                            <View style={[styles.faqBox, { backgroundColor: isDark ? colors.surfaceSecondary : '#F0F7FF', borderLeftColor: colors.primary }]}>
                                <Text style={[styles.faqTitle, { color: colors.primary }]}>Aviso Importante</Text>
                                <Text style={[styles.faqText, { color: colors.textSecondary }]}>La sincronización global garantiza que la información consultada sea la versión oficial registrada en el servidor central.</Text>
                            </View>
                        </HelpSection>

                        <HelpSection id="HOME" icon="home-outline" title="Pantalla de Inicio">
                            <Text style={[styles.step, { color: colors.primary }]}>1. Visualización de Contadores</Text>
                            <Text style={[styles.text, { color: colors.textSecondary }]}>Observa el total de equipos registrados y su distribución proporcional por departamentos.</Text>
                            <Text style={[styles.step, { color: colors.primary }]}>2. Categorización Técnica</Text>
                            <Text style={[styles.text, { color: colors.textSecondary }]}>Los equipos se clasifican en Operativos o No estandarizados según su estatus en el sistema.</Text>
                        </HelpSection>

                        <HelpSection id="LEYENDA" icon="color-palette-outline" title="Leyenda de Colores">
                            <Text style={[styles.step, { color: colors.primary }]}>Estatus y Dominios:</Text>
                            <Text style={[styles.text, { borderLeftWidth: 3, borderLeftColor: '#0055A0', paddingLeft: 8, color: colors.textSecondary }]}>- <Text style={[styles.bold, { color: colors.text }]}>Azul (Activo/ELEVAL):</Text> Equipo estandarizado del dominio ELEVAL con contacto reciente en el servidor OCS.</Text>
                            <Text style={[styles.text, { borderLeftWidth: 3, borderLeftColor: '#E53E3E', paddingLeft: 8, color: colors.textSecondary }]}>- <Text style={[styles.bold, { color: colors.text }]}>Rojo (Inactivo/ELEVAL):</Text> Equipo registrado en ELEVAL que no ha reportado actividad o contacto en el servidor OCS.</Text>
                            <Text style={[styles.text, { borderLeftWidth: 3, borderLeftColor: '#D48B31', paddingLeft: 8, color: colors.textSecondary }]}>- <Text style={[styles.bold, { color: colors.text }]}>Amarillo (CADAFE):</Text> Equipos pertenecientes al dominio CADAFE, gestionados mediante importación de inventario externo.</Text>
                            <Text style={[styles.text, { borderLeftWidth: 3, borderLeftColor: '#DD6B20', paddingLeft: 8, color: colors.textSecondary }]}><Text style={[styles.bold, { color: colors.text }]}>- Naranja (No Estándar):</Text> Equipos cuya nomenclatura no cumple con los estándares actuales de estandarización técnica.</Text>

                            <Text style={[styles.step, { color: colors.primary }]}>Clasificación por Departamento:</Text>
                            <Text style={[styles.text, { borderLeftWidth: 3, borderLeftColor: '#276749', paddingLeft: 8, color: colors.textSecondary }]}>- <Text style={[styles.bold, { color: colors.text }]}>Verde (Oficial):</Text> El departamento asignado está plenamente validado y registrado en el catálogo corporativo.</Text>
                            <Text style={[styles.text, { borderLeftWidth: 3, borderLeftColor: '#718096', paddingLeft: 8, color: colors.textSecondary }]}>- <Text style={[styles.bold, { color: colors.text }]}>Gris (Otros/Manual):</Text> Ubicaciones o departamentos ingresados manualmente o no identificados en el glosario oficial.</Text>
                        </HelpSection>

                        <HelpSection id="BUSCAR" icon="search-outline" title="Consultas y Reportes">
                            <Text style={[styles.step, { color: colors.primary }]}>1. Búsqueda y Filtros</Text>
                            <Text style={[styles.text, { color: colors.textSecondary }]}>Usa la barra de búsqueda para filtrar resultados. Segmenta por Dominio, Departamento o por Fecha de Sincronización oficial.</Text>
                            <Text style={[styles.step, { color: colors.primary }]}>2. Exportación de Datos</Text>
                            <Text style={[styles.text, { color: colors.textSecondary }]}>El comando de impresión genera un reporte PDF con los equipos visibles tras aplicar tus filtros.</Text>
                        </HelpSection>

                        <HelpSection id="REGISTRO" icon="add-circle-outline" title="Registro de Nomenclatura">
                            <Text style={[styles.step, { color: colors.primary }]}>1. Validación en Servidor</Text>
                            <Text style={[styles.text, { color: colors.textSecondary }]}>Al ingresar el identificador, el sistema verifica automáticamente la existencia del equipo en el Directorio Activo. De no estar conectado a la red corporativa se hará la búsqueda con los datos locales</Text>
                            <Text style={[styles.step, { color: colors.primary }]}>2. Protocolos de Guardado</Text>
                            <Text style={[styles.text, { color: colors.textSecondary }]}>El registro requiere completar todos los campos obligatorios para mantener la integridad de la base de datos.</Text>
                        </HelpSection>

                        <HelpSection id="PERFIL" icon="person-outline" title="Mi Perfil y Fotografías">
                            <Text style={[styles.step, { color: colors.primary }]}>1. Gestión de Perfil</Text>
                            <Text style={[styles.text, { color: colors.textSecondary }]}>Accede a la edición para actualizar tu nombre, teléfono corporativo o contraseña personal.</Text>
                            <Text style={[styles.step, { color: colors.primary }]}>2. Menú de Fotografía</Text>
                            <Text style={[styles.text, { color: colors.textSecondary }]}>Pulsa tu foto para desplegar opciones avanzadas: Ver fotografía, Cambiar (Cámara/Galería) o Eliminar imagen.</Text>
                        </HelpSection>

                        <HelpSection id="HISTORIAL" icon="list-outline" title="Historial de Auditoría">
                            <Text style={[styles.step, { color: colors.primary }]}>Fechas de Registro:</Text>
                            <Text style={[styles.text, { color: colors.textSecondary }]}>La fecha mostrada indica el momento en que se realizó la Sincronización con el Directorio Activo.</Text>
                            <Text style={[styles.step, { color: colors.primary }]}>Herramientas de Navegación:</Text>
                            <Text style={[styles.text, { color: colors.textSecondary }]}>Usa el botón flotante ubicado en la parte inferior para retornar instantáneamente al inicio de la lista.</Text>
                        </HelpSection>

                        <HelpSection id="SISTEMA" icon="settings-outline" title="Mensajería y Cierre">
                            <Text style={[styles.text, { color: colors.textSecondary }]}>- Modales de Sistema: Los avisos azules requieren atención o confirmación; los verdes indican éxito en la operación.</Text>
                            <Text style={[styles.text, { color: colors.textSecondary }]}>- Cierre de Sesión: Utiliza el icono de salida en el encabezado para finalizar tu actividad de forma segura.</Text>
                        </HelpSection>

                    </ScrollView>

                    <View style={[styles.footer, { backgroundColor: isDark ? colors.surfaceSecondary : '#EDF2F7', borderTopColor: colors.border }]}>
                        <Text style={[styles.footerText, { color: colors.textTertiary }]}>SISTEMA ACRUX | CORPOELEC 2026</Text>
                    </View>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', alignItems: 'center' },
    modalCard: { width: '92%', height: height * 0.85, borderRadius: 25, overflow: 'hidden', elevation: 12 },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 0.5 },
    headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    iconBox: { width: 42, height: 42, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    title: { fontSize: 18, fontWeight: 'bold' },
    subtitle: { fontSize: 11, fontWeight: '800' },
    closeBtn: { padding: 5 },
    scrollBody: { padding: 15, paddingBottom: 30 },

    sectionContainer: { marginBottom: 10, borderRadius: 15, overflow: 'hidden', borderWidth: 0.5 },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
    sectionHeaderActive: {},
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    sectionTitle: { fontSize: 14, fontWeight: 'bold' },
    sectionTitleActive: { color: 'white' },
    sectionContent: { padding: 16, borderTopWidth: 0.5 },

    text: { fontSize: 13, lineHeight: 20, marginBottom: 10 },
    bold: { fontWeight: 'bold' },
    step: { fontSize: 13, fontWeight: 'bold', marginBottom: 6, marginTop: 4 },

    faqBox: { padding: 12, borderRadius: 10, marginTop: 8, borderLeftWidth: 4 },
    faqTitle: { fontSize: 12, fontWeight: 'bold', marginBottom: 4 },
    faqText: { fontSize: 11, fontStyle: 'italic', lineHeight: 16 },

    footer: { padding: 15, borderTopWidth: 0.5, alignItems: 'center' },
    footerText: { fontSize: 10, fontWeight: 'bold', letterSpacing: 1 }
});
