import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';

// --- IMÁGENES ASSETS ---
const getAssetBase64 = async (assetModule) => {
    try {
        const asset = Asset.fromModule(assetModule);
        await asset.downloadAsync();

        const uri = asset.localUri || asset.uri;
        const base64 = await FileSystem.readAsStringAsync(uri, {
            encoding: 'base64',
        });
        return `data:image/png;base64,${base64}`;
    } catch (e) {
        console.error('Error cargando asset:', e);
        return null;
    }
};

// --- UTILIDADES ---
const formatDate = (val) => {
    if (!val) return '—';
    try {
        const d = new Date(val);
        if (isNaN(d.getTime())) return val;
        return d.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    } catch { return '—'; }
};

const formatFullDate = (val) => {
    if (!val) return '—';
    try {
        const d = new Date(val);
        if (isNaN(d.getTime())) return d.toString();
        return d.toLocaleString('es-VE', {
            day: '2-digit', month: '2-digit', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });
    } catch { return '—'; }
};

const chunkArray = (array, size) => {
    const result = [];
    for (let i = 0; i < array.length; i += size) {
        result.push(array.slice(i, i + size));
    }
    return result;
};

// Genera un reporte PDF profesional para las nomenclaturas de equipos.

export const generateEquipmentReport = async (equipos, stats = {}, filters = {}) => {
    try {
        const headerImg = await getAssetBase64(require('../../assets/arriba.jpg'));
        const footerImg = await getAssetBase64(require('../../assets/abajo.jpg'));

        const dateStr = new Date().toLocaleString('es-VE', {
            day: '2-digit', month: '2-digit', year: 'numeric',
            hour: '2-digit', minute: '2-digit', second: '2-digit'
        });

        // Estilos CSS para el PDF
        const styles = `
            @page { margin: 0; }
            body { font-family: 'Helvetica', 'Arial', sans-serif; color: #333; margin: 0; padding: 0; }
            
            .page-container { 
                width: 100vw; 
                height: 100vh; 
                position: relative; 
                display: flex; 
                flex-direction: column;
                page-break-after: always;
            }
            
            .header-banner { width: 100%; height: 90px; object-fit: fill; }
            .footer-banner { width: 100%; height: 150px; object-fit: fill; position: absolute; bottom: 0; }
            
            .content-wrapper { flex: 1; padding: 20px 35px; }
            
            .report-header { display: flex; flex-direction: row; justify-content: space-between; align-items: center; border-bottom: 2px solid #0055A0; padding-bottom: 10px; margin-bottom: 15px; }
            .logo-section { display: flex; align-items: center; }
            .logo-text { font-size: 20px; font-weight: 800; color: #E53E3E; letter-spacing: -1px; }
            .logo-subtext { font-size: 9px; color: #0055A0; font-weight: bold; margin-left: 5px; }
            .report-title { text-align: center; width: 100%; }
            .title-main { font-size: 16px; font-weight: bold; color: #0055A0; margin: 0; text-transform: uppercase; }
            .title-date { font-size: 9px; color: #718096; margin-top: 2px; }
            
            .summary-grid { display: flex; flex-direction: row; gap: 10px; margin-bottom: 15px; }
            .summary-card { flex: 1; background: #F7FAFC; border: 1px solid #E2E8F0; padding: 8px; border-radius: 8px; text-align: center; }
            .summary-val { font-size: 14px; font-weight: bold; color: #2D3748; }
            .summary-lab { font-size: 8px; color: #718096; text-transform: uppercase; margin-top: 2px; }
            
            .filters-info { background: #EBF4FF; padding: 6px 10px; border-radius: 6px; margin-bottom: 15px; font-size: 9px; color: #2B6CB0; border-left: 4px solid #0055A0; }
            
            table { width: 100%; border-collapse: collapse; margin-top: 5px; }
            th { background-color: #0055A0; color: white; padding: 8px 6px; text-align: left; font-size: 10px; text-transform: uppercase; }
            td { padding: 8px 6px; border-bottom: 1px solid #EDF2F7; font-size: 9px; color: #4A5568; }
            tr:nth-child(even) { background-color: #F8FAFC; }
            
            .badge { padding: 1px 5px; border-radius: 4px; font-size: 8px; font-weight: bold; text-transform: uppercase; }
            .badge-eleval { background: #EBF4FF; color: #0055A0; }
            .badge-cadafe { background: #FFF3DC; color: #D48B31; }
            .badge-legacy { background: #FFF5EB; color: #DD6B20; }
            .badge-neutral { background: #F8FAFC; color: #4A5568; border: 1px solid #E2E8F0; }
            .badge-active { background: #F0FFF4; color: #38A169; }
            .badge-inactive { background: #FFF5F5; color: #E53E3E; }
            
            .page-number { position: absolute; bottom: 158px; right: 35px; font-size: 9px; color: #718096; font-weight: bold; z-index: 11; }
        `;

        // Lógica de paginación: 22 equipos en la primera hoja, 25 en las siguientes.
        const firstPageItems = equipos.slice(0, 22);
        const remainingItems = equipos.slice(22);
        const subsequentPages = chunkArray(remainingItems, 25);
        const pages = [firstPageItems, ...subsequentPages].filter(p => p.length > 0);


        // Calcular duplicados (aparecen en ambos dominios)
        const nomenEleval = new Set(equipos.filter(e => (e.dominio || '').toUpperCase() === 'ELEVAL').map(e => e.nomenclatura));
        const nomenCadafe = new Set(equipos.filter(e => (e.dominio || '').toUpperCase() === 'CADAFE').map(e => e.nomenclatura));
        const duplCount = [...nomenEleval].filter(n => nomenCadafe.has(n)).length;

        // Cálculos para resumen de un solo dominio
        const totalEstandar = equipos.filter(e => e.esLegacy === 0).length;
        const totalDeptos = new Set(equipos.map(e => e.deptoNombre || 'PENDIENTE')).size;
        const totalUsuarios = new Set(equipos.filter(e => e.usuario && e.usuario !== '—' && e.usuario !== 'Sin Asignar').map(e => e.usuario)).size;
        const totalActivos = equipos.filter(e => {
            const esCadafe = (e.dominio || '').toUpperCase() === 'CADAFE';
            const isOcsInactive = !esCadafe && (!e.fecha_ultimo_contacto_ocs || e.fecha_ultimo_contacto_ocs === 'null');
            return !isOcsInactive;
        }).length;

        let pagesHtml = '';
        let globalIndex = 1;

        pages.forEach((pageItems, index) => {
            const rows = pageItems.map(eq => {
                const esCadafe = (eq.dominio || '').toUpperCase() === 'CADAFE';
                const isOcsInactive = !esCadafe && (!eq.fecha_ultimo_contacto_ocs || eq.fecha_ultimo_contacto_ocs === 'null');

                const domainBadge = esCadafe ? 'badge-cadafe' : 'badge-eleval';
                const statusBadge = isOcsInactive ? 'badge-inactive' : (esCadafe ? '' : 'badge-active');
                const legacyBadge = eq.esLegacy === 1 ? '<span class="badge badge-legacy">No Estándar</span>' : '';

                return `
                    <tr>
                        <td style="text-align: center; color: #718096; font-weight: bold;">${globalIndex++}</td>
                        <td style="font-weight: bold; color: #2D3748;">${eq.nomenclatura}</td>
                        <td><span class="badge badge-neutral" style="font-size: 7px;">${eq.esLegacy === 1 ? 'NO ESTANDARIZADO' : 'ESTANDARIZADO'}</span></td>
                        <td><span class="badge ${domainBadge}">${eq.dominio}</span></td>
                        <td>${eq.deptoNombre || 'PENDIENTE'}</td>
                        <td>${eq.usuario || '—'}</td>
                        <td><span class="badge ${statusBadge}">${isOcsInactive ? 'INACTIVO' : 'ACTIVO'}</span></td>
                    </tr>
                `;
            }).join('');

            pagesHtml += `
                <div class="page-container">
                    ${headerImg ? `<img src="${headerImg}" class="header-banner" />` : ''}
                    
                    <div class="content-wrapper">
                        ${index === 0 ? `
                            <div class="report-header">
                                <div class="report-title">
                                    <p class="title-main">Reporte de Inventario Técnico</p>
                                    <p class="title-date">Generado el ${dateStr}</p>
                                </div>
                            </div>



                            <div class="summary-grid">
                                ${(!filters.dominio || filters.dominio === 'Todos') ? `
                                    <div class="summary-card">
                                        <div class="summary-val">${equipos.length}</div>
                                        <div class="summary-lab">Total Equipos</div>
                                    </div>
                                    <div class="summary-card">
                                        <div class="summary-val">${totalActivos}</div>
                                        <div class="summary-lab">Activos</div>
                                    </div>
                                    <div class="summary-card">
                                        <div class="summary-val">${equipos.filter(e => (e.dominio || '').toUpperCase() === 'ELEVAL').length}</div>
                                        <div class="summary-lab">ELEVAL</div>
                                    </div>
                                    <div class="summary-card">
                                        <div class="summary-val">${equipos.filter(e => (e.dominio || '').toUpperCase() === 'CADAFE').length}</div>
                                        <div class="summary-lab">CADAFE</div>
                                    </div>
                                    <div class="summary-card">
                                        <div class="summary-val">${duplCount}</div>
                                        <div class="summary-lab">Duplicados</div>
                                    </div>
                                ` : `
                                    <div class="summary-card">
                                        <div class="summary-val">${filters.dominio}</div>
                                        <div class="summary-lab">Dominio</div>
                                    </div>
                                    <div class="summary-card">
                                        <div class="summary-val">${equipos.length}</div>
                                        <div class="summary-lab">Total Equipos</div>
                                    </div>
                                    <div class="summary-card">
                                        <div class="summary-val">${totalActivos}</div>
                                        <div class="summary-lab">Activos</div>
                                    </div>
                                    <div class="summary-card">
                                        <div class="summary-val">${totalEstandar}</div>
                                        <div class="summary-lab">Estándar</div>
                                    </div>
                                    <div class="summary-card">
                                        <div class="summary-val">${totalDeptos}</div>
                                        <div class="summary-lab">Depto.</div>
                                    </div>
                                    <div class="summary-card">
                                        <div class="summary-val">${totalUsuarios}</div>
                                        <div class="summary-lab">Usuario</div>
                                    </div>
                                `}
                            </div>

                            
                        ` : `
                            <div style="margin-bottom: 20px; font-size: 10px; color: #0055A0; font-weight: bold; border-bottom: 1px solid #E2E8F0; padding-bottom: 5px;">
                                Continuación: Reporte de Inventario Técnico - CORPOELEC
                            </div>
                        `}

                        <table>
                            <thead>
                                <tr>
                                    <th style="width: 30px; text-align: center;">#</th>
                                    <th>Nomenclatura</th>
                                    <th>Estándar</th>
                                    <th>Dominio</th>
                                    <th>Departamento</th>
                                    <th>Usuario</th>
                                    <th>Estado </th>
                                </tr>
                            </thead>
                            <tbody>
                                ${rows}
                            </tbody>
                        </table>
                    </div>



                    <div class="page-number">Hoja ${index + 1} de ${pages.length}</div>
                    ${footerImg ? `<img src="${footerImg}" class="footer-banner" />` : ''}
                </div>
            `;
        });

        // HTML Completo
        const html = `
            <html>
                <head><style>${styles}</style></head>
                <body>
                    ${pagesHtml}
                </body>
            </html>
        `;

        const { uri } = await Print.printToFileAsync({ html });
        await Sharing.shareAsync(uri, { UTI: '.pdf', mimeType: 'application/pdf', dialogTitle: 'Compartir Reporte' });
        return { ok: true, uri };

    } catch (error) {
        console.error('Error al generar PDF:', error);
        return { ok: false, error: error.message };
    }
};

