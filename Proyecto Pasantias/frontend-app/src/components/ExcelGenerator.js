import React from 'react';
import { WebView } from 'react-native-webview';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { EXCELJS_CODE } from './exceljs_lib_code';

// Componente Generador de Excel usando WebView (100% Offline & Premium)
// Usa inyección directa de código para evitar errores de Metro Assets.
const ExcelGenerator = ({ data, onComplete, onError }) => {
    if (!data || !EXCELJS_CODE) return null;

    const htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="utf-8">
            <script>${EXCELJS_CODE}</script>
        </head>
        <body>
            <script>
                window.onload = async () => {
                    try {
                        const { equipos, filters, headerBase64, footerBase64 } = ${JSON.stringify(data)};
                        
                        const workbook = new ExcelJS.Workbook();
                        const worksheet = workbook.addWorksheet('Inventario');                        // --- 1. CONFIGURACIÓN DE ANCHOS ---
                        worksheet.columns = [
                            { width: 10 }, // A: #
                            { width: 22 }, // B: Nomenclatura
                            { width: 14 }, // C: Estándar
                            { width: 25 }, // D: Servidor / ETIQUETAS RESUMEN
                            { width: 25 }, // E: Departamento / VALORES RESUMEN
                            { width: 25 }, // F: Usuario / VALORES RESUMEN
                            { width: 12 }, // G: Estado
                            { width: 25 }, // H: SO
                            { width: 35 }  // I: Ubicación
                        ];

                        // --- 2. IMÁGENES (Banner Centrado) ---
                        if (headerBase64) {
                            const headerImg = workbook.addImage({
                                base64: headerBase64,
                                extension: 'jpeg',
                            });
                            worksheet.addImage(headerImg, {
                                tl: { col: 1, row: 0.5 },
                                br: { col: 8, row: 5.5 }
                            });
                        }
                        
                        let curr = 6;

                        // --- 3. TÍTULO ---
                        const title = worksheet.getCell('A'+curr);
                        title.value = 'SISTEMA ACRUX - REPORTE INVENTARIO TÉCNICO';
                        title.font = { size: 16, bold: true, color: { argb: 'FF0055A0' } };
                        worksheet.mergeCells('A'+curr+':I'+curr);
                        title.alignment = { horizontal: 'center' };
                        curr++;

                        const dateStr = worksheet.getCell('A'+curr);
                        dateStr.value = 'Generado el: ' + new Date().toLocaleString('es-VE');
                        dateStr.font = { italic: true, color: { argb: 'FF718096' } };
                        worksheet.mergeCells('A'+curr+':I'+curr);
                        dateStr.alignment = { horizontal: 'center' };
                        curr += 2;

                        // --- 4. CUADRO DE RESUMEN (CENTRADO EN D-F) ---
                        const sumLabel = worksheet.getCell('D'+curr);
                        sumLabel.value = 'RESUMEN GENERAL';
                        sumLabel.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                        sumLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4A5568' } };
                        worksheet.mergeCells('D'+curr+':F'+curr);
                        sumLabel.alignment = { horizontal: 'center' };
                        curr++;

                        const dataStartRow = 18;
                        const dataEndRow = 17 + Math.max(1, equipos.length);
                        
                        const stats = [
                            ['Total Equipos', { formula: 'COUNTA(B' + dataStartRow + ':B' + dataEndRow + ')' }],
                            ['Equipos Activos', { formula: 'COUNTIF(G' + dataStartRow + ':G' + dataEndRow + ', "ACTIVO")' }],
                            ['Estandarizados', { formula: 'COUNTIF(C' + dataStartRow + ':C' + dataEndRow + ', "SÍ")' }],
                            ['Dominio CADAFE', { formula: 'COUNTIF(D' + dataStartRow + ':D' + dataEndRow + ', "CADAFE")' }],
                            ['Dominio ELEVAL', { formula: 'COUNTIF(D' + dataStartRow + ':D' + dataEndRow + ', "ELEVAL")' }]
                        ];

                        stats.forEach((stat, i) => {
                            const row = worksheet.getRow(curr + i);
                            row.getCell(4).value = stat[0]; // D
                            row.getCell(4).font = { bold: true };
                            row.getCell(4).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7FAFC' } };
                            
                            row.getCell(5).value = stat[1]; // E
                            row.getCell(5).alignment = { horizontal: 'center' };
                            row.getCell(5).font = { color: { argb: 'FF0055A0' }, bold: true }; // En azul tmb
                            worksheet.mergeCells('E'+(curr+i)+':F'+(curr+i));
                            
                            ['D','E','F'].forEach(col => {
                                worksheet.getCell(col+(curr+i)).border = {
                                    top: {style:'thin'}, left: {style:'thin'}, bottom: {style:'thin'}, right: {style:'thin'}
                                };
                            });
                        });
                        curr += stats.length + 1;

                        // --- ORDENAR POR DEPARTAMENTO (A-Z) ---
                        const sortedEquipos = [...equipos].sort((a, b) => {
                            const deptA = (a.deptoNombre || 'PENDIENTE').toUpperCase();
                            const deptB = (b.deptoNombre || 'PENDIENTE').toUpperCase();
                            return deptA.localeCompare(deptB);
                        });

                        // --- 5. CABECERA DE TABLA ---
                        const headerRow = worksheet.getRow(curr);
                        headerRow.values = ['#', 'Nomenclatura', 'Estándar', 'Servidor', 'Departamento', 'Usuario', 'Estado', 'Sist. Operativo', 'Ubicación'];
                        headerRow.height = 25;
                        headerRow.eachCell((cell) => {
                            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0055A0' } };
                            cell.font = { color: { argb: 'FFFFFFFF' }, bold: true };
                            cell.alignment = { horizontal: 'center', vertical: 'middle' };
                            cell.border = { top: {style:'thin'}, left: {style:'thin'}, bottom: {style:'thin'}, right: {style:'thin'} };
                        });
                        
                        // Agregar filtros a la cabecera
                        worksheet.autoFilter = 'A' + curr + ':I' + curr;
                        curr++;

                        // --- 6. DATOS CON ZEBRA STRIPES ---
                        sortedEquipos.forEach((eq, index) => {
                            const row = worksheet.getRow(curr + index);
                            const esCadafe = (eq.dominio || '').toUpperCase() === 'CADAFE';
                            const isActive = esCadafe || (eq.fecha_ultimo_contacto_ocs && eq.fecha_ultimo_contacto_ocs !== 'null');

                            row.values = [
                                index + 1,
                                eq.nomenclatura,
                                eq.esLegacy === 1 ? 'NO' : 'SÍ',
                                eq.dominio,
                                eq.deptoNombre || 'PENDIENTE',
                                eq.usuario || '—',
                                isActive ? 'ACTIVO' : 'INACTIVO',
                                eq.sistema_operativo || '—',
                                eq.ubicacion || '—'
                            ];

                            const isEven = index % 2 === 0;
                            row.eachCell(c => {
                                c.border = { top: {style:'thin'}, left: {style:'thin'}, bottom: {style:'thin'}, right: {style:'thin'} };
                                c.alignment = { vertical: 'middle' };
                                if (!isEven) {
                                    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF9FAFB' } };
                                }
                            });
                        });
                        
                        // --- 7. FOOTER (Al final de la tabla) ---
                        curr += equipos.length + 2;
                        if (footerBase64) {
                            const footerImg = workbook.addImage({
                                base64: footerBase64,
                                extension: 'jpeg',
                            });
                            worksheet.addImage(footerImg, {
                                tl: { col: 1, row: curr },
                                br: { col: 8, row: curr + 5.5 }
                            });
                        }

                        // 8. GENERAR Y ENVIAR AL CELULAR
                        const buffer = await workbook.xlsx.writeBuffer();
                        const blob = new Blob([buffer]);
                        const reader = new FileReader();
                        reader.onload = () => {
                            const b64 = reader.result.split(',')[1];
                            window.ReactNativeWebView.postMessage(JSON.stringify({ ok: true, base64: b64 }));
                        };
                        reader.readAsDataURL(blob);

                    } catch (err) {
                        window.ReactNativeWebView.postMessage(JSON.stringify({ ok: false, error: err.message }));
                    }
                };
            </script>
        </body>
        </html>
    `;

    const handleMessage = async (event) => {
        try {
            const response = JSON.parse(event.nativeEvent.data);
            if (response.ok) {
                const uri = FileSystem.cacheDirectory + 'Reporte_ACRUX_' + Date.now() + '.xlsx';
                await FileSystem.writeAsStringAsync(uri, response.base64, { encoding: 'base64' });
                await Sharing.shareAsync(uri, { 
                    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                    dialogTitle: 'Exportar Inventario Excel'
                });
                onComplete();
            } else {
                onError(response.error);
            }
        } catch (err) {
            onError(err.message);
        }
    };

    return (
        <WebView
            style={{ width: 0, height: 0, opacity: 0, position: 'absolute' }}
            source={{ html: htmlContent }}
            onMessage={handleMessage}
            originWhitelist={['*']}
            javaScriptEnabled={true}
            domStorageEnabled={true}
        />
    );
};

export default ExcelGenerator;