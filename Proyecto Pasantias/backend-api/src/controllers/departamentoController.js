const Departamento = require('../models/Departamento');
const asyncHandler = require('../middlewares/asyncHandler');

const GLOSARIO_BASE = [
    { siglas: ['ADI'], nombre: 'Adiestramiento' },
    { siglas: ['ASH'], nombre: 'Ashen' },
    { siglas: ['ASJ', 'CJU'], nombre: 'Asesoría Jurídica' },
    { siglas: ['ATIT', 'ATI'], nombre: 'ATIT' },
    { siglas: ['AUDI', 'AUD'], nombre: 'Auditoría Interna' },
    { siglas: ['CAT'], nombre: 'Centro de telefonía' },
    { siglas: ['COD',  'DIS'], nombre: 'Centro de Operaciones y Distribución' },
    { siglas: ['COM'], nombre: 'Comercial' },
    { siglas: ['FASM'], nombre: 'FASMIN' },
    { siglas: ['FIN'], nombre: 'Finanzas' },
    { siglas: ['GBS'], nombre: 'Bienes' },
    { siglas: ['GEN'], nombre: 'Generación' },
    { siglas: ['OBRAS', 'OBR'], nombre: 'Obras' },
    { siglas: ['PCV'], nombre: 'Control de Vegetación' },
    { siglas: ['PLAN', 'PLA'], nombre: 'Planificación' },
    { siglas: ['PRO'], nombre: 'Procura' },
    { siglas: ['PYP', 'GPP'], nombre: 'Gerencia Protección y Planta' },
    { siglas: ['TALEN', 'TAH', 'THU', 'TH'], nombre: 'Talento Humano' },
    { siglas: ['TRA'], nombre: 'Transmisión' },
    { siglas: ['GER'], nombre: 'Gerencia' } 
];

// GET /api/departamentos - Obtener todos los departamentos
const getDepartamentos = asyncHandler(async (req, res) => {
    const departamentos = await Departamento.find().sort({ nombre: 1 });
    res.status(200).json({
        ok: true,
        count: departamentos.length,
        departamentos
    });
});

// POST /api/departamentos/seed - Poblar la base de datos desde el glosario estático (Solo si está vacía)
const seedDepartamentos = asyncHandler(async (req, res) => {
    const count = await Departamento.countDocuments();
    
    if (count > 0 && !req.query.force) {
        return res.status(400).json({
            ok: false,
            mensaje: 'La base de datos ya tiene departamentos. Usa ?force=true para reescribir.'
        });
    }

    if (req.query.force) {
        await Departamento.deleteMany({});
    }

    const insertados = await Departamento.insertMany(GLOSARIO_BASE);

    res.status(201).json({
        ok: true,
        mensaje: 'Departamentos sincronizados desde el glosario base',
        cantidad: insertados.length
    });
});

// POST /api/departamentos - Crear uno nuevo manualmente
const createDepartamento = asyncHandler(async (req, res) => {
    const { nombre, siglas } = req.body;

    if (!nombre || !nombre.trim()) {
        return res.status(400).json({ ok: false, mensaje: 'El nombre del departamento es obligatorio.' });
    }
    if (!siglas || !Array.isArray(siglas) || siglas.length === 0) {
        return res.status(400).json({ ok: false, mensaje: 'Debes proveer al menos una sigla.' });
    }

    const existe = await Departamento.findOne({ nombre: nombre.trim() });
    if (existe) {
        return res.status(409).json({ ok: false, mensaje: `Ya existe un departamento con el nombre "${nombre.trim()}".` });
    }
    
    const nuevo = new Departamento({ nombre: nombre.trim(), siglas: siglas.map(s => s.trim().toUpperCase()) });
    await nuevo.save();

    res.status(201).json({
        ok: true,
        departamento: nuevo
    });
});

// PUT /api/departamentos/:id - Editar un departamento existente
const updateDepartamento = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { nombre, siglas } = req.body;

    if (!nombre || !nombre.trim()) {
        return res.status(400).json({ ok: false, mensaje: 'El nombre del departamento es obligatorio.' });
    }
    if (!siglas || !Array.isArray(siglas) || siglas.length === 0) {
        return res.status(400).json({ ok: false, mensaje: 'Debes proveer al menos una sigla.' });
    }

    // Verificar que no exista otro departamento con el mismo nombre
    const duplicado = await Departamento.findOne({ nombre: nombre.trim(), _id: { $ne: id } });
    if (duplicado) {
        return res.status(409).json({ ok: false, mensaje: `Ya existe otro departamento con el nombre "${nombre.trim()}".` });
    }

    const actualizado = await Departamento.findByIdAndUpdate(
        id,
        { nombre: nombre.trim(), siglas: siglas.map(s => s.trim().toUpperCase()) },
        { new: true, runValidators: true }
    );

    if (!actualizado) {
        return res.status(404).json({ ok: false, mensaje: 'Departamento no encontrado.' });
    }

    res.status(200).json({ ok: true, departamento: actualizado });
});

// DELETE /api/departamentos/:id - Eliminar un departamento
const deleteDepartamento = asyncHandler(async (req, res) => {
    const { id } = req.params;

    const eliminado = await Departamento.findByIdAndDelete(id);

    if (!eliminado) {
        return res.status(404).json({ ok: false, mensaje: 'Departamento no encontrado.' });
    }

    res.status(200).json({ ok: true, mensaje: `Departamento "${eliminado.nombre}" eliminado correctamente.` });
});

module.exports = {
    getDepartamentos,
    seedDepartamentos,
    createDepartamento,
    updateDepartamento,
    deleteDepartamento
};
