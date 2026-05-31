import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

/**
 * Este servicio ahora es solo un puente informativo.
 * La generación real ocurre en el componente ExcelGenerator.js (WebView)
 * para garantizar compatibilidad offline y  espectacular 
 */
export const generateEquipmentExcel = async () => {
    // No hace nada directamente, el componente en la pantalla maneja la lógica.
    return { ok: true };
};
