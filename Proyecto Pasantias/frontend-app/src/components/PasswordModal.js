import React from 'react';
import { Modal, StyleSheet, Text, View, TouchableOpacity, Dimensions } from 'react-native';
import { Ionicons, SimpleLineIcons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

const { width } = Dimensions.get('window');

export default function PasswordModal({ visible, usuario, onClose }) {
    const { colors, isDark } = useTheme();

    return (
        <Modal animationType="fade" transparent={true} visible={visible} onRequestClose={onClose}>
            <View style={[styles.centeredView, { backgroundColor: colors.modalOverlay }]}>
                <View style={[styles.modalView, { backgroundColor: colors.menuCard }]}>
                    <View style={[styles.iconContainer, { backgroundColor: isDark ? colors.surfaceSecondary : '#EEF2FF' }]}>
                        <SimpleLineIcons name="shield" size={40} color={colors.primary} />
                    </View>
                    <Text style={[styles.modalTitle, { color: colors.text }]}>¡Usuario Creado!</Text>
                    <View style={[styles.alertBox, { backgroundColor: isDark ? 'rgba(255, 243, 205, 0.1)' : '#FFF3CD', borderColor: isDark ? '#D48B31' : 'transparent', borderWidth: isDark ? 1 : 0 }]}>
                        <Ionicons name="warning-outline" size={20} color={isDark ? '#F6AD55' : '#856404'} />
                        <Text style={[styles.alertText, { color: isDark ? '#F6AD55' : '#856404' }]}>
                            Resguarde su usuario corporativo.
                        </Text>
                    </View>
                    <View style={[styles.passwordContainer, { backgroundColor: colors.searchBg, borderColor: colors.border }]}>
                        <Text style={[styles.passwordLabel, { color: colors.textTertiary }]}>Su Usuario Corporativo es:</Text>
                        <Text style={[styles.passwordText, { color: colors.primary }]}>{usuario}</Text>
                    </View>
                    <TouchableOpacity style={[styles.button, { backgroundColor: colors.primary }]} onPress={onClose}>
                        <Text style={styles.textStyle}>Entendido</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    centeredView: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center'
    },

    modalView: {
        width: width * 0.85,
        maxWidth: 400,
        borderRadius: 30,
        padding: 30,
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 4,
        elevation: 5
    },

    iconContainer: {
        width: 80,
        height: 80,
        borderRadius: 40,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 20
    },

    modalTitle: {
        fontSize: 22,
        fontWeight: 'bold',
        marginBottom: 15
    },

    alertBox: {
        flexDirection: 'row',
        borderRadius: 12,
        padding: 15,
        marginBottom: 25,
        alignItems: 'center',
        gap: 10
    },

    alertText: {
        flex: 1,
        fontSize: 14,
        fontWeight: '500'
    },

    passwordContainer: {
        width: '100%',
        borderRadius: 15,
        padding: 20,
        alignItems: 'center',
        marginBottom: 30,
        borderWidth: 0.5
    },

    passwordLabel: {
        fontSize: 12,
        fontWeight: 'bold',
        marginBottom: 10,
        letterSpacing: 1
    },

    passwordText: {
        fontSize: 32,
        fontWeight: 'bold',
        letterSpacing: 2
    },

    button: {
        borderRadius: 12,
        paddingVertical: 15, paddingHorizontal: 40,
        elevation: 2,
        width: '100%'
    },

    textStyle: {
        color: 'white',
        fontWeight: 'bold',
        textAlign: 'center',
        fontSize: 16
    },
});
