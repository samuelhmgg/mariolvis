import * as FileSystem from 'expo-file-system/legacy';
import { API_UPLOADS_URL } from '../config/api';

/* Genera el usuario corporativo a partir de la cédula. Siempre retorna en MAYÚSCULA.*/

export const generateUsuarioFromCedula = (cedula, esExtranjero = false) => {
    const cleaned = cedula.toString().replace(/\D/g, '');
    const numCedula = parseInt(cleaned, 10);
    if (isNaN(numCedula)) return null;

    let prefix = '';
    if (esExtranjero) {
        prefix = 'H';
    } else if (numCedula < 10000000) {
        prefix = 'J';
    } else if (numCedula >= 10000000 && numCedula < 20000000) {
        prefix = 'A';
    } else if (numCedula >= 20000000 && numCedula < 30000000) {
        prefix = 'B';
    } else if (numCedula >= 30000000 && numCedula < 40000000) {
        prefix = 'C';
    } else {
        prefix = 'C'; 
    }

    // Si tiene 8 dígitos, quitamos el primero para que el total (Letra + números) sea 8
    const numericPart = cleaned.length === 8 ? cleaned.substring(1) : cleaned;
    
    return `${prefix}${numericPart}`.toUpperCase();
};

/*Valida la contraseña con reglas estrictas*/
export const validatePassword = (password) => {
    if (!password || password.trim() === '') {
        return 'La contraseña es obligatoria';}
    if (password.length < 8) {
        return 'Mínimo 8 caracteres'; }
    if (password.length > 30) {
        return 'Máximo 30 caracteres'; }
    if (!/[A-Z]/.test(password)) {
        return 'Debe contener al menos una mayúscula';}
    if (!/[a-z]/.test(password)) {
        return 'Debe contener al menos una minúscula'; }
    if (!/[0-9]/.test(password)) {
        return 'Debe contener al menos un número'; }
    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
        return 'Debe contener al menos un carácter especial (!@#$%...)'; }
    return null; // Sin errores
};

/* Funciones auxiliares para validación en tiempo real */
export const checkPasswordLength = (pass) => pass.length >= 8;
export const checkPasswordUpper = (pass) => /[A-Z]/.test(pass);
export const checkPasswordLower = (pass) => /[a-z]/.test(pass);
export const checkPasswordNumber = (pass) => /[0-9]/.test(pass);
export const checkPasswordSpecial = (pass) => /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pass);

/* Formatea la cédula con puntos: 12345678 -> 12.345.678 */
export const formatCedula = (cedula) => {
    if (!cedula) return '';
    const stringCed = cedula.toString();
    const isJuridico = /^J/i.test(stringCed);
    const hasPrefix = /^[a-zA-Z](-|$)/.test(stringCed);
    const prefix = hasPrefix ? stringCed.charAt(0).toUpperCase() + '-' : '';
    
    let numericPart = hasPrefix ? stringCed.split('-')[1] || '' : stringCed;
    let suffix = '';
    
    if (isJuridico) {
       const parts = stringCed.split('-');
       if (parts.length > 2) { // J-12345678-9
           numericPart = parts[1];
           suffix = '-' + parts[2].replace(/\D/g, '').substring(0, 1);
       } else if (parts.length === 2 && stringCed.includes('-', 2)) {
           // Si viene algo como J-12345678- 
           numericPart = parts[1];
       }
    }

    const limit = isJuridico ? 9 : 8;
    const cleanedNumeric = numericPart.replace(/\D/g, '').substring(0, limit);
    if (!cleanedNumeric && !prefix) return '';
    
    // Si es jurídico y tiene el 9no dígito, extraerlo como sufijo
    if (isJuridico && cleanedNumeric.length > 8) {
        suffix = '-' + cleanedNumeric.charAt(8);
        const mainPart = cleanedNumeric.substring(0, 8);
        const formattedNumeric = mainPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
        return prefix + formattedNumeric + suffix;
    }
    
    const formattedNumeric = cleanedNumeric.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return prefix + formattedNumeric;
};

/* Formatea el número de teléfono con puntos: 04121234567 -> 0412.123.45.67 */
export const formatTelefono = (telefono) => {
    if (!telefono) return '';
    const cleaned = telefono.toString().replace(/\D/g, '');
    
    if (cleaned.length >= 4) {
        const prefix = cleaned.substring(0, 4);
        const rest = cleaned.substring(4);
        const formattedRest = formatPhone7(rest);
        return formattedRest ? `${prefix}.${formattedRest}` : prefix;
    }
    
    return cleaned;
};

/* Formatea solo la parte de 7 dígitos del teléfono: 1234567 -> 123.45.67 */
export const formatPhone7 = (digits) => {
    if (!digits) return '';
    const cleaned = digits.replace(/\D/g, '').substring(0, 7);
    if (cleaned.length > 3) {
        let result = cleaned.substring(0, 3) + '.';
        if (cleaned.length > 5) {
            result += cleaned.substring(3, 5) + '.' + cleaned.substring(5, 7);
        } else {
            result += cleaned.substring(3);
        }
        return result;
    }
    return cleaned;
};

/*Valida la cédula: solo números y puntos, máximo 8 números */
export const validateCedula = (cedula, esExtranjero = false) => {
    if (!cedula || cedula.trim() === '') {
        return 'La cédula es obligatoria';
    }
    
    // Extraer solo la parte numérica (quitando V-, E-, J- y puntos)
    const cleaned = cedula.replace(/[\.\-]/g, '').replace(/^[VEJ]/i, '').trim();

    if (!/^\d+$/.test(cleaned)) {
        return 'La cédula debe contener solo números';
    }
    
    const isJuridico = cedula.toUpperCase().startsWith('J');
    if (esExtranjero) {
        if (cleaned.length !== 8) return 'Extranjero debe tener 8 números';
    } else if (isJuridico) {
        if (cleaned.length !== 9) return 'RIF (Jurídico) debe tener 9 dígitos';
    } else {
        if (cleaned.length < 7 || cleaned.length > 8) {
            return 'La cédula debe tener 7 u 8 dígitos';
        }
        const num = parseInt(cleaned, 10);
        if (num >= 40000000) return 'Rango de cédula no permitido (>40M)';
    }

    const usuario = generateUsuarioFromCedula(cleaned, esExtranjero);
    if (!usuario) {
        return 'ID fuera de rango corporativo permitido';
    }
    return null; // Sin errores
};

/* Formatea una fecha ISO a formato local legible: 2024-01-01 -> 01/01/2024 */
export const formatDate = (isoString) => {
    if (!isoString) return 'No registrada';
    try {
        const date = new Date(isoString);
        if (isNaN(date.getTime())) return 'Fecha inválida';
        return date.toLocaleDateString('es-ES', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });
    } catch (e) {
        return 'No registrada';
    }
};

/* Formatea una fecha ISO a formato local legible con HORA: 2024-01-01T12:00 -> 01/01/2024 12:00 PM */
export const formatDateTime = (isoString) => {
    if (!isoString) return 'No registrada';
    try {
        const date = new Date(isoString);
        if (isNaN(date.getTime())) return 'Fecha/Hora inválida';
        
        const fecha = date.toLocaleDateString('es-ES', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });
        
        const hora = date.toLocaleTimeString('es-ES', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
        });
        
        return `${fecha} ${hora}`;
    } catch (e) {
        return 'No registrada';
    }
};

/* Validaciones completas del formulario de registro. */
export const validateUserFields = (userData) => {
    const errors = {};

    const nameRegex = /^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/;

    if (!userData.nombre || userData.nombre.trim() === '') {
        errors.nombre = 'El nombre es obligatorio';
    } else if (!nameRegex.test(userData.nombre)) {
        errors.nombre = 'Solo se permiten letras';
    }

    if (!userData.apellido || userData.apellido.trim() === '') {
        errors.apellido = 'El apellido es obligatorio';
    } else if (!nameRegex.test(userData.apellido)) {
        errors.apellido = 'Solo se permiten letras';
    }

    const esExtranjero = userData.tipoCedula === 'E';
    const cedulaFinalParaValidar = userData.tipoCedula === 'J' ? `J-${userData.cedula}` : userData.cedula;
    const cedulaError = validateCedula(cedulaFinalParaValidar, esExtranjero);// Cédula
    if (cedulaError) {
        errors.cedula = cedulaError; }

    if (!userData.cargo || userData.cargo.trim() === '') {// Cargo
        errors.cargo = 'El cargo es obligatorio'; }

    // Validación de teléfono
    if (userData.telefono && userData.telefono.trim().length > 0) {
        const telLimpio = userData.telefono.replace(/\D/g, '');
        if (telLimpio.length < 7) {
            errors.telefono = 'Número demasiado corto';
        }
    }

    // Contraseña (Solo validamos que exista para el registro inicial, 
    // ya que será la cédula y se forzará el cambio real al primer ingreso)
    if (!userData.contraseña || userData.contraseña.trim() === '') {
        errors.contraseña = 'La contraseña es obligatoria';
    }

    return errors;
};


/*Resuelve la URI de una foto de perfil. 
Prioriza el archivo local (soporte offline) pero devuelve la URL del servidor
con un cache-buster (timestamp) para asegurar que los cambios se vean inmediatamente.*/
export const resolveLocalUri = (savedPath, version = null) => {
    if (!savedPath) return null;
    
    // Si ya es una URL completa o una imagen en base64
    if (savedPath.startsWith('http') || savedPath.startsWith('data:') || savedPath.startsWith('blob:')) {
        return savedPath;
    }

    // Cache-buster: Usamos la fecha de actualización para forzar a la app a recargar la imagen
    const safeVersion = version != null ? version : null;
    const cacheBuster = safeVersion ? `?v=${new Date(safeVersion).getTime()}` : `?v=${Date.now()}`;

    // Si es un nombre de archivo guardado en el servidor/sqlite (ej: profile_V123...jpg)
    if (savedPath.startsWith('profile_')) {
        const docDir = String(FileSystem.documentDirectory || '');
        const localDir = docDir.endsWith('/') 
            ? docDir + 'profiles/' 
            : docDir + '/profiles/';
        
        const localUri = `${localDir}${savedPath}`;
        const remoteUri = `${API_UPLOADS_URL}/${savedPath}${cacheBuster}`;

        // Nota: Como esta función es sincrónica, no podemos verificar si el archivo existe.
        // Retornamos la URL remota como prioridad si queremos asegurar que el cambio se vea siempre.
        // Pero para soporte offline, devolvemos la remota con la esperanza de que Image maneje el resto,
        // o devolvemos la remota directamente si hay internet.
        
        // RESTRICCIÓN: Para que el cambio de foto sea INSTANTÁNEO, lo mejor es usar la URL remota
        // mientras haya red. Si falla, el componente Image usará el fallback.
        return remoteUri;
    }

    // Si es una ruta local temporal del dispositivo (ej: al capturar/seleccionar)
    if (savedPath.includes('file://') || savedPath.includes('Content://')) {
        return savedPath;
    }

    // Fallback: Si solo es el nombre del archivo sin prefijo, intentar buscarlo localmente
    if (FileSystem.documentDirectory && !savedPath.includes('/')) {
        const docDir = String(FileSystem.documentDirectory || '');
        const base = docDir.endsWith('/') ? docDir : docDir + '/';
        return base + savedPath;
    }

    return savedPath;
};

