const Equipo = require('../models/Equipo');
const asyncHandler = require('../middlewares/asyncHandler');
const equipoService = require('../services/equipoService');

/**
 * Controlador para la gestión de equipos tecnológicos en la base de datos central.
 * Proporciona métodos para CRUD, generación de nomenclaturas y filtrado avanzado.
 */

/**
 * Genera la siguiente nomenclatura disponible para un departamento dado.
 * GET /api/equipos/siguiente?departamento=XXX
 * 
 * @param {Object} req - Objeto de petición Express con query parameter 'departamento'.
 * @param {Object} res - Objeto de respuesta Express.
 */
const getNextNomenclature = asyncHandler(async (req, res) => {
    const { departamento } = req.query;

    if (!departamento) {
        return res.status(400).json({
            ok: false,
            mensaje: "El parámetro 'departamento' es obligatorio"
        });
    }

    const siguienteCompleto = await equipoService.getNextNomenclature(departamento);

    res.status(200).json({
        ok: true,
        siguiente: siguienteCompleto
    });
});

/**
 * Registra manualmente un nuevo equipo en MongoDB.
 * POST /api/equipos
 * 
 * @param {Object} req - Objeto de petición Express con body ({ nomenclatura, dominio, departamento }).
 * @param {Object} res - Objeto de respuesta Express.
 */
const createEquipo = asyncHandler(async (req, res) => {
    const { nomenclatura, dominio, departamento } = req.body;
    const nomLimpia = nomenclatura.toUpperCase().trim();

    const nuevoEquipo = new Equipo({ 
        nomenclatura: nomLimpia, 
        dominio, 
        departamento: departamento || "Pendiente por verificar", 
        creadoPor: req.user._id,
        ultima_sincronizacion: Date.now() 
    });
    await nuevoEquipo.save();

    // Debug log – ayuda a identificar notificaciones "fantasma"
    console.log(`[NOTIF] Equipo creado: ${nuevoEquipo.nomenclatura} – Departamento: ${nuevoEquipo.departamento}`);

    res.status(201).json({
        ok: true,
        mensaje: "Equipo registrado exitosamente",
        equipo: nuevoEquipo
    });
});

/**
 * Recupera la lista de equipos filtrada por dominio o departamento.
 * GET /api/equipos
 * 
 * @param {Object} req - Objeto de petición Express con query parameters opcionales.
 * @param {Object} res - Objeto de respuesta Express.
 */
const getEquipos = asyncHandler(async (req, res) => {
    const { dominio, departamento, nomenclatura } = req.query;
    const filtro = {};

    if (dominio) filtro.dominio = dominio.toUpperCase().trim();
    if (departamento) {
        filtro.departamento = { $regex: new RegExp(departamento.trim(), 'i') };
    }
    if (nomenclatura) {
        filtro.nomenclatura = nomenclatura.toUpperCase().trim();
    }

    // .lean() es CRUCIAL: Retorna objetos JS planos en lugar de documentos Mongoose pesados.
    const equipos = await Equipo.find(filtro)
        .populate('creadoPor', 'nombre apellido usuario')
        .sort({ ultima_sincronizacion: -1 })
        .lean();

    res.status(200).json({
        ok: true,
        total: equipos.length,
        equipos
    });
});

/**
 * Obtiene el detalle de un equipo específico mediante su ID de MongoDB.
 * GET /api/equipos/:id
 * 
 * @param {Object} req - Objeto de petición Express con parámetro ID.
 * @param {Object} res - Objeto de respuesta Express.
 */
const getEquipoById = asyncHandler(async (req, res) => {
    const equipo = await Equipo.findById(req.params.id).populate('creadoPor', 'nombre apellido usuario');

    if (!equipo) {
        return res.status(404).json({ ok: false, mensaje: "Equipo no encontrado" });
    }

    res.status(200).json({ ok: true, equipo });
});

/**
 * Actualiza los campos de un equipo existente.
 * PUT /api/equipos/:id
 * 
 * @param {Object} req - Objeto de petición Express con body y parámetro ID.
 * @param {Object} res - Objeto de respuesta Express.
 */
const updateEquipo = asyncHandler(async (req, res) => {
    const equipoActualizado = await Equipo.findByIdAndUpdate(
        req.params.id,
        req.body,
        { new: true, runValidators: true }
    );

    if (!equipoActualizado) {
        return res.status(404).json({ ok: false, mensaje: "Equipo no encontrado" });
    }

    res.status(200).json({ ok: true, equipo: equipoActualizado });
});

/**
 * Elimina un registro de equipo definitivamente.
 * DELETE /api/equipos/:id
 * 
 * @param {Object} req - Objeto de petición Express con parámetro ID.
 * @param {Object} res - Objeto de respuesta Express.
 */
const deleteEquipo = asyncHandler(async (req, res) => {
    const equipoEliminado = await Equipo.findByIdAndDelete(req.params.id);

    if (!equipoEliminado) {
        return res.status(404).json({ ok: false, mensaje: "El equipo no existe" });
    }

    res.status(200).json({ ok: true, mensaje: "Eliminado con éxito" });
});

/**
 * Registra qué usuario verificó la existencia de un equipo en el AD desde la app.
 * Solo escribe `creadoPor` si el campo está vacío (no sobreescribe verificaciones previas).
 * POST /api/equipos/verificar
 * 
 * @param {Object} req - Objeto de petición Express con body ({ nomenclatura, dominio }) y req.user del JWT.
 * @param {Object} res - Objeto de respuesta Express.
 */
const verificarEquipo = asyncHandler(async (req, res) => {
    const { nomenclatura, dominio = 'ELEVAL' } = req.body;

    if (!nomenclatura) {
        return res.status(400).json({ ok: false, mensaje: "El campo 'nomenclatura' es obligatorio." });
    }

    const equipo = await Equipo.findOne({
        nomenclatura: nomenclatura.toUpperCase().trim(),
        dominio: dominio.toUpperCase().trim()
    });

    if (!equipo) {
        return res.status(404).json({
            ok: false,
            mensaje: `Equipo '${nomenclatura}' no encontrado en la base de datos. Auún no ha sido sincronizado desde el AD.`
        });
    }

    // Solo asignamos creadoPor si aún no tiene dueño (primera verificación gana)
    if (!equipo.creadoPor) {
        equipo.creadoPor = req.user._id;
        await equipo.save();
        await equipo.populate('creadoPor', 'nombre apellido usuario');
        console.log(`[AUDIT] ${req.user.usuario} verificó el equipo ${nomenclatura}`);
    } else {
        await equipo.populate('creadoPor', 'nombre apellido usuario');
    }

    res.status(200).json({
        ok: true,
        mensaje: equipo.creadoPor.toString() === req.user._id.toString()
            ? `Verificación registrada para ${nomenclatura}.`
            : `El equipo ${nomenclatura} ya fue verificado previamente.`,
        equipo
    });
});

module.exports = { getNextNomenclature, createEquipo, getEquipos, getEquipoById, updateEquipo, deleteEquipo, verificarEquipo };