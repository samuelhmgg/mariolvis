import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View, Animated, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

export default function SuccessOverlay({ visible, message, onClose, duration = 2000, type = 'success' }) {
    const { colors, isDark } = useTheme();
    const [fadeAnim] = useState(new Animated.Value(0));

    useEffect(() => {
        if (visible) {
            Animated.timing(fadeAnim, {
                toValue: 1,
                duration: 200,
                useNativeDriver: true,
            }).start();

            const timer = setTimeout(() => {
                Animated.timing(fadeAnim, {
                    toValue: 0,
                    duration: 200,
                    useNativeDriver: true,
                }).start(() => {
                    if (onClose) onClose();
                });
            }, duration);

            return () => clearTimeout(timer);
        } else {
            fadeAnim.setValue(0);
        }
    }, [visible, duration]);

    if (!visible) return null;

    const isSuccess = type === 'success';
    const isError = type === 'error';
    const isInfo = type === 'info';

    // Definición de colores e iconos según tipo
    let bgColor = '#38A169'; // Green
    let iconName = 'checkmark-done';

    if (isError) {
        bgColor = '#E53E3E'; // Red
        iconName = 'close-outline';
    } else if (isInfo) {
        bgColor = colors.primary; // Usar color primario dinámico
        iconName = 'close-circle-outline';
    }

    return (
        <Modal transparent visible={visible} animationType="none">
            <View style={styles.container}>
                <Animated.View style={[styles.successOverlay, { backgroundColor: colors.menuCard, opacity: fadeAnim, shadowColor: isDark ? '#000' : '#000' }]}>
                    <View style={styles.successCard}>
                        <View style={[styles.successCircle, { backgroundColor: bgColor }]}>
                            <Ionicons 
                                name={iconName} 
                                size={44} 
                                color="white" 
                            />
                        </View>
                        <Text style={[styles.successMsg, { color: colors.text }]}>{message || '¡Acción Exitosa!'}</Text>
                    </View>
                </Animated.View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: 'rgba(0,0,0,0.4)',
    },
    successOverlay: {
        width: '80%',
        maxWidth: 300,
        borderRadius: 24,
        padding: 25,
        justifyContent: 'center',
        alignItems: 'center',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.3,
        shadowRadius: 15,
        elevation: 10,
    },
    successCard: {
        alignItems: 'center'
    },
    successCircle: {
        width: 80,
        height: 80,
        borderRadius: 40,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 15,
    },
    successMsg: {
        fontSize: 18,
        fontWeight: 'bold',
        textAlign: 'center',
        paddingHorizontal: 10
    }
});
