import React, { useState, useEffect } from 'react';
import { Modal, StyleSheet, Text, View, TextInput, TouchableOpacity, ScrollView, Image, ActivityIndicator, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { validatePassword, formatCedula, resolveLocalUri, formatDate, formatDateTime } from '../utils/passwordUtils';
import { updateUserProfile, updateUserPhoto, getUserById, getUserByCedula } from '../services/userService';
import { updateUserOnServer, uploadPhotoToServer, ensureProfilesDirectory } from '../services/userApiService';
import EventBus, { EVENTS } from '../utils/eventBus';

import * as SecureStore from 'expo-secure-store';
import { CARGOS_PERMITIDOS } from '../constants/corporateData';
import { checkServerConnectivity } from '../config/api';
import ConfirmModal from './ConfirmModal';
import { useTheme } from '../context/ThemeContext';


const { width, height } = Dimensions.Dimensions ? Dimensions.Dimensions.get('window') : Dimensions.get('window');
const DEFAULT_USER_IMAGE = require('../../assets/user.png');

export default function EditUserModal({ visible, onClose, user, onUserUpdated, isSelf, canEditCargo, navigation }) {
    const { colors, isDark } = useTheme();
    const [nombre, setNombre] = useState('');
    const [apellido, setApellido] = useState('');
    const [cargo, setCargo] = useState('');
    const [telefono, setTelefono] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [showCargoPicker, setShowCargoPicker] = useState(false);
    const [foto, setFoto] = useState(null);
    const [errors, setErrors] = useState({});
    const [imgError, setImgError] = useState(false);
    const [prefijo, setPrefijo] = useState('0412');
    const [showPrefixPicker, setShowPrefixPicker] = useState(false);
    const [photoMenuVisible, setPhotoMenuVisible] = useState(false);
    const [editPhotoChoiceVisible, setEditPhotoChoiceVisible] = useState(false);
    const [viewPhotoVisible, setViewPhotoVisible] = useState(false);
    const [notifVisible, setNotifVisible] = useState(false);
    const [notifConfig, setNotifConfig] = useState({ title: '', message: '', type: 'primary', icon: 'information-circle-outline', onConfirm: () => { } });
    const [loading, setLoading] = useState(false);
    const [isEditing, setIsEditing] = useState(false); // Nuevo: modo visualización vs edición

    // Estado original para detectar cambios
    const [originalData, setOriginalData] = useState(null);

    useEffect(() => {
        if (user && visible) {
            setNombre(user.nombre || '');
            setApellido(user.apellido || '');
            setCargo(user.cargo || '');
            if (user.telefono) {
                const fullTel = user.telefono;
                if (fullTel.length >= 4) {
                    setPrefijo(fullTel.substring(0, 4));
                    setTelefono(fullTel.substring(4));
                } else { setTelefono(fullTel); }
            } else { setTelefono(''); }

            const resolved = resolveLocalUri(user.foto, user.fechaActualizado);
            setFoto(resolved);
            setImgError(false);
            setNewPassword('');
            setErrors({});
            setShowPassword(false);
            setShowCargoPicker(false);
            setShowPrefixPicker(false);
            setIsEditing(false); // Siempre empezar en modo visualización

            // Guardar snapshot de los datos originales
            const prefOriginal = user.telefono?.length >= 4 ? user.telefono.substring(0, 4) : '0412';
            const telOriginal = user.telefono?.length >= 4 ? user.telefono.substring(4) : (user.telefono || '');
            setOriginalData({
                nombre: user.nombre || '',
                apellido: user.apellido || '',
                cargo: user.cargo || '',
                prefijo: prefOriginal,
                telefono: telOriginal,
                foto: resolved,
            });
        }
    }, [user, visible]);

    const showNotification = (title, message, type = 'success', icon = 'checkmark-circle-outline', onConfirm = () => { }) => {
        setNotifConfig({ title, message, type, icon, onConfirm });
        setNotifVisible(true);
    };

    const handlePickImage = async () => {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') return;
        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.7
        });
        if (!result.canceled) {
            setFoto(result.assets[0].uri);
            setImgError(false);
        }
        setEditPhotoChoiceVisible(false);
    };

    const handleTakePhoto = async () => {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') return;
        const result = await ImagePicker.launchCameraAsync({
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.7
        });
        if (!result.canceled) {
            setFoto(result.assets[0].uri);
            setImgError(false);
        }
        setEditPhotoChoiceVisible(false);
    };

    const deletePhoto = () => {
        setPhotoMenuVisible(false);
        // Pedir confirmación antes de eliminar
        showNotification(
            'Eliminar Foto',
            '¿Estás seguro que deseas eliminar tu foto de perfil? Esta acción no se puede deshacer.',
            'danger',
            'trash-outline',
            () => {
                setFoto(null);
                setImgError(false);
            }
        );
    };

    const handleSave = async () => {
        const nameRegex = /^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/;
        const newErrors = {};
        if ((canEditCargo || isSelf)) {
            if (!nombre.trim()) newErrors.nombre = 'El nombre es obligatorio';
            else if (!nameRegex.test(nombre)) newErrors.nombre = 'Solo se permiten letras';
            if (!apellido.trim()) newErrors.apellido = 'El apellido es obligatorio';
            else if (!nameRegex.test(apellido)) newErrors.apellido = 'Solo se permiten letras';
        }
        if (canEditCargo && !cargo)
            newErrors.cargo = 'Seleccione cargo';
        if (newPassword.trim().length > 0) {
            const passError = validatePassword(newPassword);
            if (passError) newErrors.password = passError;
        }
        if (telefono.trim() && telefono.trim().length !== 7)
            newErrors.telefono = 'Debe tener 7 dígitos';

        if (Object.keys(newErrors).length > 0) { setErrors(newErrors); return; }

        setLoading(true);
        try {
            const telFinal = telefono.trim() ? `${prefijo}${telefono.trim()}` : null;

            // Resolver el ID de SQLite de forma segura:
            const sqliteUser = getUserByCedula(user.cedula);
            const sqliteId = sqliteUser?.id ?? user.id; // fallback por si acaso

            // Detectar si la foto es nueva (URI local del dispositivo)
            const isNewLocalPhoto = foto &&
                (foto.startsWith('file://') || foto.startsWith('content://') || foto.includes('Cache') || foto.includes('tmp'));

            // --- SINCRONIZACIÓN AUTOMÁTICA CON MONGO ---
            const isOnline = await checkServerConnectivity();
            let finalPhotoFilename = user.foto; // Mantener foto actual por defecto

            if (isOnline) {
                // 1. Si la foto es NUEVA, subirla PRIMERO para obtener el nuevo nombre de archivo
                if (isNewLocalPhoto) {
                    console.log("[SYNC] Subiendo foto al servidor PRIMERO...");
                    const photoRes = await uploadPhotoToServer(user.cedula, foto);
                    if (photoRes.ok && photoRes.filename) {
                        finalPhotoFilename = photoRes.filename;
                        console.log("[SYNC] Foto subida con éxito:", finalPhotoFilename);

                        // Soporte Offline: Copiar la foto local al directorio oficial
                        try {
                            const localDir = await ensureProfilesDirectory();
                            const finalLocalUri = `${localDir}${finalPhotoFilename}`;
                            await FileSystem.copyAsync({ from: foto, to: finalLocalUri });
                        } catch (copyErr) { console.log("[SYNC] Error copia local:", copyErr.message); }
                    } else {
                        throw new Error(photoRes.error || 'Error al subir la foto de perfil al servidor.');
                    }
                } else if (foto === null) {
                    finalPhotoFilename = null; // Marcar para eliminar en Mongo
                }

                // 2. Subir datos de perfil al servidor (incluyendo el nuevo nombre de foto si cambió)
                const profilePayload = {
                    nombre: nombre.trim(),
                    apellido: apellido.trim(),
                    cargo: cargo,
                    telefono: telFinal,
                    foto: finalPhotoFilename // Esto asegura que Mongo se actualice con el nombre correcto
                };

                console.log("[SYNC] Actualizando perfil completo en Mongo...");
                const updateRes = await updateUserOnServer(user.cedula, profilePayload);
                if (!updateRes.ok) {
                    throw new Error(updateRes.error || 'Error al actualizar el perfil en el servidor.');
                }
                // Garantizar que la foto quede actualizada en SQLite con el id correcto
                updateUserProfile(sqliteId, nombre.trim(), apellido.trim(), cargo, telFinal, newPassword.trim() || null);
                updateUserPhoto(sqliteId, finalPhotoFilename);
            } else {
                // MODO OFFLINE
                if (foto === null) {
                    finalPhotoFilename = null;
                } else if (isNewLocalPhoto) {
                    finalPhotoFilename = foto; // Guardar URI temporal si no hay red
                }

                // Actualizar SQLite localmente con el id correcto
                updateUserProfile(sqliteId, nombre.trim(), apellido.trim(), cargo, telFinal, newPassword.trim() || null);
                updateUserPhoto(sqliteId, finalPhotoFilename);
            }

            // --- ACTUALIZACIÓN DE CREDENCIALES SEGUROS (Huella) ---
            if (isSelf) {
                try {
                    const savedCreds = await SecureStore.getItemAsync('user_credentials');
                    if (savedCreds) {
                        const data = JSON.parse(savedCreds);
                        // Solo actualizamos si es el mismo usuario (por si acaso)
                        if (data.username.toUpperCase() === user.usuario.toUpperCase()) {
                            const newData = {
                                ...data,
                                nombre: nombre.trim(),
                                // Si hay nueva contraseña, la actualizamos; si no, mantenemos la anterior
                                password: newPassword.trim() || data.password
                            };
                            await SecureStore.setItemAsync('user_credentials', JSON.stringify(newData));
                            console.log("[BIOMETRIC] Credenciales actualizadas en SecureStore");
                        }
                    }
                } catch (storeErr) {
                    console.log("[BIOMETRIC] Error actualizando SecureStore:", storeErr.message);
                }
            }

            // --- NOTIFICAR CAMBIO GLOBAL (Instantáneo) ---
            const updatedUser = getUserByCedula(user.cedula);
            if (updatedUser) {
                console.log('[EventBus] Emitiendo USER_UPDATED → cedula:', updatedUser.cedula, 'foto:', updatedUser.foto);
                EventBus.emit(EVENTS.USER_UPDATED, { ...updatedUser });
            }

            setLoading(false);

            if (onUserUpdated) onUserUpdated();
            showNotification('¡Guardado!', 'Los datos han sido actualizados correctamente.', 'success', 'checkmark-circle-outline', () => { onClose(); });
        } catch (e) {
            setLoading(false);
            showNotification('Error', e.message, 'danger', 'alert-circle-outline');
        }
    };

    if (!user) return null;

    // Detectar si hay cambios respecto a los datos originales
    const hasChanges = originalData ? (
        nombre !== originalData.nombre ||
        apellido !== originalData.apellido ||
        cargo !== originalData.cargo ||
        prefijo !== originalData.prefijo ||
        telefono !== originalData.telefono ||
        foto !== originalData.foto ||
        newPassword.trim().length > 0
    ) : false;

    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
            <View style={styles.overlay}>
                <View style={[styles.modalCard, { backgroundColor: colors.menuCard }]}>
                    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
                        <View style={styles.modalHeader}>
                            <Text style={[styles.modalTitle, { color: colors.text }]}>
                                {isEditing ? (isSelf ? 'Editar Perfil' : 'Editar Usuario') : (isSelf ? 'Mi Perfil' : 'Detalles de Usuario')}
                            </Text>
                            <TouchableOpacity onPress={() => {
                                if (isEditing) setIsEditing(false);
                                else onClose();
                            }}>
                                <Ionicons name={isEditing ? "arrow-back" : "close"} size={28} color={colors.textTertiary} />
                            </TouchableOpacity>
                        </View>

                        {/* Foto Section */}
                        {(canEditCargo || isSelf) && (
                            <View style={styles.photoWrapper}>
                                <TouchableOpacity style={[styles.photoContainer, { backgroundColor: colors.searchBg }]} onPress={() => setPhotoMenuVisible(true)} activeOpacity={0.7}>
                                    <Image
                                        key={foto || 'default'}
                                        source={foto && !imgError ? { uri: foto } : DEFAULT_USER_IMAGE}
                                        style={[styles.profilePhoto, { borderColor: isDark ? colors.border : '#EEF2FF' }]}
                                        onError={() => setImgError(true)}
                                    />
                                </TouchableOpacity>
                                <TouchableOpacity style={[styles.cameraBtn, { backgroundColor: colors.primary }]} onPress={() => setPhotoMenuVisible(true)}>
                                    <Ionicons name="camera" size={18} color="white" />
                                </TouchableOpacity>
                            </View>
                        )}

                        {/* Nombre destacado (Solo en vista) */}
                        {!isEditing && (
                            <View style={styles.headerNameContainer}>
                                <Text style={[styles.headerName, { color: colors.text }]}>{user.nombre} {user.apellido}</Text>
                                <View style={[styles.roleBadgeSimple, { backgroundColor: user.rol === 'admin' ? (isDark ? 'rgba(72, 187, 120, 0.1)' : '#F0FFF4') : (isDark ? 'rgba(49, 130, 206, 0.1)' : '#EBF8FF') }]}>
                                    <Ionicons 
                                        name={user.rol === 'admin' ? "shield-checkmark" : "person"} 
                                        size={12} 
                                        color={user.rol === 'admin' ? '#48BB78' : colors.primary} 
                                    />
                                    <Text style={[styles.roleBadgeSimpleText, { color: user.rol === 'admin' ? '#48BB78' : colors.primary }]}>
                                        {user.rol === 'admin' ? 'Administrador' : 'Operador Corporativo'}
                                    </Text>
                                </View>
                            </View>
                        )}

                        {/* Renderizado Condicional: Ver vs Editar */}
                        {!isEditing ? (
                            <View style={styles.viewModeContainer}>
                                <View style={[styles.infoGrid, { backgroundColor: isDark ? 'rgba(0,0,0,0.1)' : '#F7F9FC', borderColor: colors.border }]}>
                                    <View style={styles.infoItem}>
                                        <Text style={[styles.infoLabel, { color: colors.textTertiary }]}>Cédula</Text>
                                        <Text style={[styles.infoValue, { color: colors.text }]}>{formatCedula(user.cedula)}</Text>
                                    </View>
                                    <View style={styles.infoItem}>
                                        <Text style={[styles.infoLabel, { color: colors.textTertiary }]}>Usuario</Text>
                                        <Text style={[styles.infoValue, { color: colors.primary }]}>@{user.usuario}</Text>
                                    </View>
                                    <View style={styles.infoItem}>
                                        <Text style={[styles.infoLabel, { color: colors.textTertiary }]}>Cargo Oficial</Text>
                                        <Text style={[styles.infoValue, { color: colors.textSecondary }]}>{user.cargo || 'No especificado'}</Text>
                                    </View>
                                    <View style={styles.infoItem}>
                                        <Text style={[styles.infoLabel, { color: colors.textTertiary }]}>Teléfono</Text>
                                        <Text style={[styles.infoValue, { color: colors.textSecondary }]}>{user.telefono || 'Sin registro'}</Text>
                                    </View>
                                    <View style={styles.infoItem}>
                                        <Text style={[styles.infoLabel, { color: colors.textTertiary }]}>Registro</Text>
                                        <Text style={[styles.infoValue, { color: colors.textTertiary }]}>{formatDate(user.fechaCreado)}</Text>
                                    </View>
                                </View>

                                {/* Lista de Nomenclaturas */}
                                <View style={styles.nomenclatureSection}>
                                    <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
                                        Equipos Verificados ({user.nomenclaturas?.length || 0})
                                    </Text>
                                    {user.nomenclaturas && user.nomenclaturas.length > 0 ? (
                                        <View style={styles.equipmentList}>
                                            {user.nomenclaturas.map((item, idx) => (
                                                <TouchableOpacity 
                                                    key={`${item.nomenclatura}-${idx}`} 
                                                    style={[styles.equipmentRow, { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#FFFFFF', borderColor: colors.border }]}
                                                    onPress={() => {
                                                        onClose();
                                                        navigation.navigate('Consultar', { 
                                                            search: item.nomenclatura, 
                                                            filter: { exactMatch: true } 
                                                        });
                                                    }}
                                                >
                                                    <View style={[styles.equipmentIcon, { backgroundColor: isDark ? 'rgba(66, 153, 225, 0.1)' : '#EBF8FF' }]}>
                                                        <Ionicons name="hardware-chip" size={18} color={isDark ? '#4299E1' : colors.primary} />
                                                    </View>
                                                    <View style={styles.equipmentInfo}>
                                                        <Text style={[styles.equipmentName, { color: colors.text }]}>{item.nomenclatura}</Text>
                                                        <Text style={[styles.equipmentDate, { color: colors.textTertiary }]}>
                                                            <Ionicons name="time-outline" size={10} /> {formatDateTime(item.fecha)}
                                                        </Text>
                                                    </View>
                                                    <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                                                </TouchableOpacity>
                                            ))}
                                        </View>
                                    ) : (
                                        <View style={styles.emptyTags}>
                                            <Ionicons name="information-circle-outline" size={30} color={colors.textTertiary} />
                                            <Text style={[styles.emptyTagsText, { color: colors.textTertiary }]}>Este usuario no ha verificado equipos aún.</Text>
                                        </View>
                                    )}
                                </View>

                                <TouchableOpacity 
                                    style={[styles.editTransitionBtn, { backgroundColor: colors.primary }]}
                                    onPress={() => setIsEditing(true)}
                                >
                                    <Ionicons name="create-outline" size={20} color="white" />
                                    <Text style={styles.editTransitionText}>Editar Información</Text>
                                </TouchableOpacity>
                            </View>
                        ) : (
                            <>
                                <View style={styles.formGroup}>
                                    <View style={{ flexDirection: 'row', gap: 10 }}>
                                        <View style={{ flex: 1 }}>
                                            <Text style={[styles.label, { color: colors.textSecondary }]}>Nombre</Text>
                                            <View style={[styles.inputGroup, { backgroundColor: colors.searchBg, borderColor: colors.border }, errors.nombre && styles.inputError]}>
                                                <TextInput
                                                    style={[styles.fieldInput, { color: colors.text }]}
                                                    value={nombre}
                                                    onChangeText={(v) => setNombre(v.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ\s]/g, ''))}
                                                    placeholder="Ej: Juan"
                                                    placeholderTextColor={colors.searchPlaceholder}
                                                />
                                            </View>
                                            {errors.nombre && <Text style={styles.errorText}>{errors.nombre}</Text>}
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <Text style={[styles.label, { color: colors.textSecondary }]}>Apellido</Text>
                                            <View style={[styles.inputGroup, { backgroundColor: colors.searchBg, borderColor: colors.border }, errors.apellido && styles.inputError]}>
                                                <TextInput
                                                    style={[styles.fieldInput, { color: colors.text }]}
                                                    value={apellido}
                                                    onChangeText={(v) => setApellido(v.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ\s]/g, ''))}
                                                    placeholder="Ej: Pérez"
                                                    placeholderTextColor={colors.searchPlaceholder}
                                                />
                                            </View>
                                            {errors.apellido && <Text style={styles.errorText}>{errors.apellido}</Text>}
                                        </View>
                                    </View>

                                    {canEditCargo && (
                                        <>
                                            <Text style={[styles.label, { color: colors.textSecondary }]}>Cargo</Text>
                                            <TouchableOpacity style={[styles.inputGroup, { backgroundColor: colors.searchBg, borderColor: colors.border }]} onPress={() => setShowCargoPicker(!showCargoPicker)} activeOpacity={0.7}>
                                                <Ionicons name="briefcase-outline" size={20} color={colors.textTertiary} />
                                                <Text style={[styles.fieldInput, { color: cargo ? colors.text : colors.searchPlaceholder }]}>
                                                    {cargo || 'Seleccionar cargo'}
                                                </Text>
                                                <Ionicons name={showCargoPicker ? "chevron-up" : "chevron-down"} size={20} color={colors.textTertiary} />
                                            </TouchableOpacity>
                                            {errors.cargo && <Text style={styles.errorText}>{errors.cargo}</Text>}

                                            {showCargoPicker && (
                                                <View style={[styles.pickerListInline, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
                                                    <ScrollView style={{ maxHeight: 180 }} nestedScrollEnabled>
                                                        {CARGOS_PERMITIDOS.map(c => (
                                                            <TouchableOpacity key={c} style={styles.cargoItem} onPress={() => { setCargo(c); setShowCargoPicker(false); }}>
                                                                <Text style={[styles.cargoText, { color: colors.textSecondary }, cargo === c && { color: colors.primary, fontWeight: 'bold' }]}>{c}</Text>
                                                                {cargo === c && <Ionicons name="checkmark" size={18} color={colors.primary} />}
                                                            </TouchableOpacity>
                                                        ))}
                                                    </ScrollView>
                                                </View>
                                            )}
                                        </>
                                    )}

                                    <Text style={[styles.label, { color: colors.textSecondary }]}>Teléfono Corporativo</Text>
                                    <View style={styles.phoneRow}>
                                        <TouchableOpacity style={[styles.prefixBtn, { backgroundColor: colors.searchBg, borderColor: colors.border }]} onPress={() => setShowPrefixPicker(!showPrefixPicker)}>
                                            <Text style={[styles.prefixText, { color: colors.text }]}>{prefijo}</Text>
                                            <Ionicons name="chevron-down" size={14} color={colors.textTertiary} />
                                        </TouchableOpacity>
                                        <View style={[styles.inputGroup, { backgroundColor: colors.searchBg, borderColor: colors.border, flex: 1, marginBottom: 0 }, errors.telefono && styles.inputError]}>
                                            <TextInput
                                                style={[styles.fieldInput, { color: colors.text }]}
                                                value={telefono}
                                                onChangeText={setTelefono}
                                                placeholder="1234567"
                                                placeholderTextColor={colors.searchPlaceholder}
                                                keyboardType="numeric"
                                                maxLength={7}
                                            />
                                        </View>
                                    </View>
                                    {errors.telefono && <Text style={styles.errorText}>{errors.telefono}</Text>}

                                    <Text style={[styles.label, { color: colors.textSecondary }]}>Nueva Contraseña (opcional)</Text>
                                    <View style={[styles.inputGroup, { backgroundColor: colors.searchBg, borderColor: colors.border }, errors.password && styles.inputError]}>
                                        <Ionicons name="lock-closed-outline" size={20} color={colors.textTertiary} />
                                        <TextInput
                                            style={[styles.fieldInput, { color: colors.text }]}
                                            value={newPassword}
                                            onChangeText={setNewPassword}
                                            placeholder="Mín. 8 caracteres"
                                            placeholderTextColor={colors.searchPlaceholder}
                                            secureTextEntry={!showPassword}
                                        />
                                        <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
                                            <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color={colors.textTertiary} />
                                        </TouchableOpacity>
                                    </View>
                                    {errors.password && <Text style={styles.errorText}>{errors.password}</Text>}
                                </View>

                                <TouchableOpacity
                                    style={[
                                        styles.saveBtn,
                                        { backgroundColor: colors.primary, shadowColor: colors.primary },
                                        (loading || !hasChanges) && styles.saveBtnDisabled
                                    ]}
                                    onPress={handleSave}
                                    disabled={loading || !hasChanges}
                                >
                                    {loading
                                        ? <ActivityIndicator color="white" />
                                        : <Text style={styles.saveBtnText}>
                                            {hasChanges ? 'Guardar Cambios' : 'Sin cambios que guardar'}
                                        </Text>
                                    }
                                </TouchableOpacity>
                            </>
                        )}
                    </ScrollView>
                </View>
            </View>

            {/* Menú Principal de Foto */}
            <Modal visible={photoMenuVisible} transparent animationType="fade">
                <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setPhotoMenuVisible(false)}>
                    <View style={[styles.photoPickerCard, { backgroundColor: colors.menuCard }]}>
                        <Text style={[styles.photoPickerTitle, { color: colors.text }]}>Opciones de Foto</Text>
                        <TouchableOpacity style={[styles.photoOption, { backgroundColor: colors.searchBg }]} onPress={() => { setViewPhotoVisible(true); setPhotoMenuVisible(false); }}>
                            <Ionicons name="eye-outline" size={22} color={colors.primary} />
                            <Text style={[styles.photoOptionText, { color: colors.textSecondary }]}>Ver Foto</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={[styles.photoOption, { backgroundColor: colors.searchBg }]} onPress={() => { setEditPhotoChoiceVisible(true); setPhotoMenuVisible(false); }}>
                            <Ionicons name="create-outline" size={22} color={colors.primary} />
                            <Text style={[styles.photoOptionText, { color: colors.textSecondary }]}>Cambiar Foto</Text>
                        </TouchableOpacity>
                        {foto && (
                            <TouchableOpacity style={[styles.photoOption, { backgroundColor: colors.searchBg }]} onPress={deletePhoto}>
                                <Ionicons name="trash-outline" size={22} color="#E53E3E" />
                                <Text style={[styles.photoOptionText, { color: '#E53E3E' }]}>Eliminar Foto</Text>
                            </TouchableOpacity>
                        )}
                        <TouchableOpacity style={styles.cancelPhotoBtn} onPress={() => setPhotoMenuVisible(false)}>
                            <Text style={[styles.cancelPhotoText, { color: colors.textTertiary }]}>Cancelar</Text>
                        </TouchableOpacity>
                    </View>
                </TouchableOpacity>
            </Modal>

            {/* Elección de Cámara/Galería */}
            <Modal visible={editPhotoChoiceVisible} transparent animationType="fade">
                <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setEditPhotoChoiceVisible(false)}>
                    <View style={[styles.photoPickerCard, { backgroundColor: colors.menuCard }]}>
                        <Text style={[styles.photoPickerTitle, { color: colors.text }]}>Subir nueva foto</Text>
                        <TouchableOpacity style={[styles.photoOption, { backgroundColor: colors.searchBg }]} onPress={handlePickImage}>
                            <Ionicons name="images-outline" size={22} color={colors.primary} />
                            <Text style={[styles.photoOptionText, { color: colors.textSecondary }]}>Desde Galería</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={[styles.photoOption, { backgroundColor: colors.searchBg }]} onPress={handleTakePhoto}>
                            <Ionicons name="camera-outline" size={22} color={colors.primary} />
                            <Text style={[styles.photoOptionText, { color: colors.textSecondary }]}>Tomar Foto</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.cancelPhotoBtn} onPress={() => { setEditPhotoChoiceVisible(false); setPhotoMenuVisible(true); }}>
                            <Text style={[styles.cancelPhotoText, { color: colors.textTertiary }]}>Volver</Text>
                        </TouchableOpacity>
                    </View>
                </TouchableOpacity>
            </Modal>

            {/* Visor de Foto */}
            <Modal visible={viewPhotoVisible} transparent animationType="fade">
                <View style={styles.fullScreenOverlay}>
                    <View style={styles.viewerHeader}>
                        <TouchableOpacity onPress={() => setViewPhotoVisible(false)} style={styles.closeViewerBtn}>
                            <Ionicons name="arrow-back" size={28} color="white" />
                        </TouchableOpacity>
                        <Text style={styles.viewerTitle}>Vista de Perfil</Text>
                    </View>
                    <Image
                        source={foto && !imgError ? { uri: foto } : DEFAULT_USER_IMAGE}
                        style={styles.fullPhoto}
                        resizeMode="contain"
                        onError={() => setImgError(true)}
                    />
                </View>
            </Modal>

            <ConfirmModal
                visible={notifVisible}
                title={notifConfig.title}
                message={notifConfig.message}
                type={notifConfig.type}
                icon={notifConfig.icon}
                onConfirm={() => { setNotifVisible(false); notifConfig.onConfirm(); }}
                singleButton={true}
                onClose={() => setNotifVisible(false)}
            />
        </Modal>
    );
}

const styles = StyleSheet.create({
    // Estilos de Modo Visualización
    headerNameContainer: { alignItems: 'center', marginBottom: 20, marginTop: -10 },
    headerName: { fontSize: 20, fontWeight: 'bold', textAlign: 'center' },
    roleBadgeSimple: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, marginTop: 6 },
    roleBadgeSimpleText: { fontSize: 12, fontWeight: '700' },

    viewModeContainer: { paddingBottom: 10 },
    infoGrid: { flexDirection: 'row', flexWrap: 'wrap', borderRadius: 15, padding: 10, borderWidth: 0.5, marginBottom: 20 },
    infoItem: { width: '50%', padding: 10 },
    infoLabel: { fontSize: 11, fontWeight: 'bold', marginBottom: 2 },
    infoValue: { fontSize: 14, fontWeight: '600' },
    nomenclatureSection: { marginBottom: 25 },
    sectionTitle: { fontSize: 14, fontWeight: 'bold', marginBottom: 12 },
    tagGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    tag: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, borderWidth: 0.5, gap: 8, marginBottom: 4 },
    tagDot: { width: 6, height: 6, borderRadius: 3 },
    tagText: { fontSize: 13, fontWeight: 'bold' },

    equipmentList: { gap: 10 },
    equipmentRow: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        padding: 12, 
        borderRadius: 16, 
        borderWidth: 1,
        elevation: 2,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 4
    },
    equipmentIcon: { width: 40, height: 40, borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
    equipmentInfo: { flex: 1 },
    equipmentName: { fontSize: 14, fontWeight: 'bold', marginBottom: 2 },
    equipmentDate: { fontSize: 11 },
    
    emptyTags: { alignItems: 'center', padding: 20, gap: 10 },
    emptyTagsText: { fontSize: 13, textAlign: 'center' },
    editTransitionBtn: { flexDirection: 'row', height: 50, borderRadius: 14, justifyContent: 'center', alignItems: 'center', gap: 10, elevation: 4 },
    editTransitionText: { color: 'white', fontWeight: 'bold', fontSize: 15 },

    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
    modalCard: { width: '90%', maxHeight: '90%', borderRadius: 25, padding: 20 },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
    modalTitle: { fontSize: 20, fontWeight: 'bold' },
    photoWrapper: {
        alignSelf: 'center',
        width: 100,
        height: 100,
        marginBottom: 25,
    },
    photoContainer: {
        width: 100,
        height: 100,
        borderRadius: 50,
        elevation: 5,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.1,
        shadowRadius: 8,
        overflow: 'hidden',
    },
    profilePhoto: {
        width: '100%',
        height: '100%',
        borderRadius: 50,
        borderWidth: 3,
        resizeMode: 'cover'
    },
    cameraBtn: { position: 'absolute', bottom: 0, right: 0, width: 32, height: 32, borderRadius: 16, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: 'white' },
    formGroup: { gap: 12, marginBottom: 20 },
    label: { fontSize: 13, fontWeight: '600', marginLeft: 4 },
    inputGroup: { flexDirection: 'row', alignItems: 'center', borderWidth: 0.5, borderRadius: 12, paddingHorizontal: 12, height: 50, gap: 10 },
    inputError: { borderColor: '#E53E3E', backgroundColor: 'rgba(255, 245, 245, 0.4)' },
    fieldInput: { flex: 1, fontSize: 15 },
    phoneRow: { flexDirection: 'row', gap: 10 },
    prefixBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 0.5, borderRadius: 12, paddingHorizontal: 12, height: 50 },
    prefixText: { fontSize: 15, fontWeight: '600' },
    saveBtn: { height: 55, borderRadius: 16, justifyContent: 'center', alignItems: 'center', elevation: 4, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.2, shadowRadius: 12 },
    saveBtnDisabled: { opacity: 0.7 },
    saveBtnText: { color: 'white', fontSize: 16, fontWeight: 'bold' },
    errorText: { color: '#E53E3E', fontSize: 12, marginLeft: 10 },
    pickerListInline: { borderRadius: 12, borderWidth: 0.5, padding: 8, marginTop: -8 },
    cargoItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 12, borderRadius: 8 },
    cargoText: { fontSize: 14 },
    photoPickerCard: { width: '80%', borderRadius: 20, padding: 20, gap: 15 },
    photoPickerTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 5 },
    photoOption: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12 },
    photoOptionText: { fontSize: 15, fontWeight: '600' },
    cancelPhotoBtn: { alignItems: 'center', padding: 5 },
    cancelPhotoText: { fontWeight: '600' },

    // Visor de foto especial
    fullScreenOverlay: { flex: 1, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' },
    viewerHeader: { position: 'absolute', top: 50, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, zIndex: 10 },
    closeViewerBtn: { padding: 10 },
    viewerTitle: { color: 'white', fontSize: 18, fontWeight: 'bold', marginLeft: 10 },
    fullPhoto: { width: width, height: height * 0.7 },
});
