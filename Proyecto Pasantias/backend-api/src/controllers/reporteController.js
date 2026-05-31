const ExcelJS = require('exceljs');
const path = require('path');

exports.generateEquipmentExcel = async (req, res) => {
    try {
        const { equipos, filters } = req.body;

        if (!equipos || !Array.isArray(equipos)) {
            return res.status(400).json({ ok: false, error: 'No se recibieron equipos para el reporte.' });
        }

        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Inventario');

        // 1. CARGAR IMÁGENES (Banners)
        try {
            const headerPath = path.join(__dirname, '../assets/arriba.jpg');
            const footerPath = path.join(__dirname, '../assets/abajo.jpg');

            const headerImgId = workbook.addImage({
                filename: headerPath,
                extension: 'jpeg',
            });

            worksheet.addImage(headerImgId, {
                tl: { col: 0, row: 0 },
                ext: { width: 850, height: 80 }
            });
        } catch (imgError) {
            console.error('Error cargando imágenes en backend:', imgError);
        }

        let currentRow = 6;

        // 2. TÍTULO
        const titleRow = worksheet.getRow(currentRow);
        titleRow.getCell(1).value = 'REPORTE DE INVENTARIO TÉCNICO - ACRUX';
        titleRow.getCell(1).font = { size: 16, bold: true, color: { argb: 'FF0055A0' } };
        worksheet.mergeCells(`A${currentRow}:I${currentRow}`);
        titleRow.alignment = { horizontal: 'center' };
        currentRow += 1;

        const dateRow = worksheet.getRow(currentRow);
        dateRow.getCell(1).value = `Generado el: ${new Date().toLocaleString('es-VE')}`;
        dateRow.getCell(1).font = { italic: true, color: { argb: 'FF718096' } };
        worksheet.mergeCells(`A${currentRow}:I${currentRow}`);
        dateRow.alignment = { horizontal: 'center' };
        currentRow += 2;

        // 3. RESUMEN
        worksheet.getRow(currentRow).getCell(1).value = 'RESUMEN GENERAL';
        worksheet.getRow(currentRow).getCell(1).font = { bold: true };
        currentRow += 1;

        const isSingleDomain = filters && filters.dominio && filters.dominio !== 'Todos';
        const totalActivos = equipos.filter(e => {
            const esCadafe = (e.dominio || '').toUpperCase() === 'CADAFE';
            const isOcsInactive = !esCadafe && (!e.fecha_ultimo_contacto_ocs || e.fecha_ultimo_contacto_ocs === 'null');
            return !isOcsInactive;
        }).length;

        if (!isSingleDomain) {
            const nomenEleval = new Set(equipos.filter(e => (e.dominio || '').toUpperCase() === 'ELEVAL').map(e => e.nomenclatura));
            const nomenCadafe = new Set(equipos.filter(e => (e.dominio || '').toUpperCase() === 'CADAFE').map(e => e.nomenclatura));
            const duplCount = [...nomenEleval].filter(n => nomenCadafe.has(n)).length;

            const resHeader = worksheet.getRow(currentRow);
            resHeader.values = ['Total Equipos', 'Activos', 'ELEVAL', 'CADAFE', 'Duplicados'];
            resHeader.font = { bold: true };
            resHeader.alignment = { horizontal: 'center' };
            
            const resValues = worksheet.getRow(currentRow + 1);
            resValues.values = [equipos.length, totalActivos, nomenEleval.size, nomenCadafe.size, duplCount];
            resValues.alignment = { horizontal: 'center' };
            currentRow += 3;
        } else {
            const totalEstandar = equipos.filter(e => e.esLegacy === 0).length;
            const totalDeptos = new Set(equipos.map(e => e.deptoNombre || 'PENDIENTE')).size;
            
            const resHeader = worksheet.getRow(currentRow);
            resHeader.values = ['Dominio', 'Total Equipos', 'Activos', 'Estandarizados', 'Deptos.'];
            resHeader.font = { bold: true };
            resHeader.alignment = { horizontal: 'center' };

            const resValues = worksheet.getRow(currentRow + 1);
            resValues.values = [filters.dominio, equipos.length, totalActivos, totalEstandar, totalDeptos];
            resValues.alignment = { horizontal: 'center' };
            currentRow += 3;
        }

        // 4. TABLA
        const tableHeader = ['#', 'Nomenclatura', 'Estándar', 'Dominio', 'Departamento', 'Usuario', 'Estado', 'Sist. Operativo', 'Ubicación'];
        const headerRow = worksheet.getRow(currentRow);
        headerRow.values = tableHeader;
        
        headerRow.eachCell((cell) => {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0055A0' } };
            cell.font = { color: { argb: 'FFFFFFFF' }, bold: true };
            cell.alignment = { horizontal: 'center' };
            cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
        });

        currentRow += 1;

        equipos.forEach((eq, index) => {
            const esCadafe = (eq.dominio || '').toUpperCase() === 'CADAFE';
            const isOcsInactive = !esCadafe && (!eq.fecha_ultimo_contacto_ocs || eq.fecha_ultimo_contacto_ocs === 'null');

            const row = worksheet.getRow(currentRow + index);
            row.values = [
                index + 1,
                eq.nomenclatura,
                eq.esLegacy === 1 ? 'NO ESTANDARIZADO' : 'ESTANDARIZADO',
                eq.dominio,
                eq.deptoNombre || 'PENDIENTE',
                eq.usuario || '—',
                isOcsInactive ? 'INACTIVO' : 'ACTIVO',
                eq.sistema_operativo || '—',
                eq.ubicacion || '—'
            ];

            row.eachCell((cell, colNumber) => {
                cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
                if ([1, 3, 4, 7].includes(colNumber)) cell.alignment = { horizontal: 'center' };
            });
        });

        currentRow += equipos.length + 1;

        // 5. FOOTER
        try {
            const footerPath = path.join(__dirname, '../assets/abajo.jpg');
            const footerImgId = workbook.addImage({
                filename: footerPath,
                extension: 'jpeg',
            });
            worksheet.addImage(footerImgId, {
                tl: { col: 0, row: currentRow },
                ext: { width: 850, height: 80 }
            });
        } catch (fError) {}

        worksheet.columns = [
            { width: 5 }, { width: 22 }, { width: 18 }, { width: 12 }, { width: 30 }, { width: 22 }, { width: 12 }, { width: 22 }, { width: 30 }
        ];

        // Enviar al cliente
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=Reporte_Inventario.xlsx');

        await workbook.xlsx.write(res);
        res.end();

    } catch (error) {
        console.error('Error en generateEquipmentExcel:', error);
        res.status(500).json({ ok: false, error: 'Error interno al generar el Excel.' });
    }
};
