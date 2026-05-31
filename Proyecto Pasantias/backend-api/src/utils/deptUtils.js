
/**
 * Utilidades para la clasificación automática de equipos por departamento.
 * Utiliza un glosario dinámico para mapear siglas contenidas en la nomenclatura a nombres oficiales.
 */

/**
 * Determina el nombre completo del departamento basándose en los caracteres de la nomenclatura.
 * Busca coincidencias dentro de las siglas definidas en el glosario, priorizando las más largas.
 * 
 * @param {string} nomenclatura - La nomenclatura del equipo (ej: 'CENCARATIT0001').
 * @param {Array<Object>} glosarioExterno - Lista de departamentos con sus respectivas siglas.
 * @returns {string} Nombre del departamento o 'PENDIENTE_CLASIFICACION' si no hubo match.
 */
const identificarDepartamento = (nomenclatura, glosarioExterno = []) => {
    if (!nomenclatura) return 'PENDIENTE_CLASIFICACION';
    const nomUpper = nomenclatura.toUpperCase();
    
    const sortedMap = [];
    glosarioExterno.forEach(item => {
        item.siglas.forEach(s => sortedMap.push({ sigla: s, nombre: item.nombre }));
    });
    sortedMap.sort((a, b) => b.sigla.length - a.sigla.length);

    for (const item of sortedMap) {
        if (nomUpper.includes(item.sigla)) {
            return item.nombre;
        }
    }

    return 'PENDIENTE_CLASIFICACION';
};

/**
 * Identifica la sigla principal asociada a un equipo para la generación de nuevas nomenclaturas.
 * Si no hay match en el glosario, intenta extraer la sigla directamente de la cadena 'CENCAR'.
 * 
 * @param {string} nomenclatura - La nomenclatura del equipo.
 * @param {Array<Object>} glosarioExterno - Lista de departamentos con sus respectivas siglas.
 * @returns {string} Sigla identificada o 'PENDIENTE'.
 */
const identificarSigla = (nomenclatura, glosarioExterno = []) => {
    if (!nomenclatura) return 'PENDIENTE';
    const nomUpper = nomenclatura.toUpperCase();

    // 1. Intentar por Glosario
    const sortedMap = [];
    glosarioExterno.forEach(item => {
        item.siglas.forEach(s => sortedMap.push({ sigla: s, siglaPrincipal: item.siglas[0] }));
    });
    sortedMap.sort((a, b) => b.sigla.length - a.sigla.length);

    for (const item of sortedMap) {
        if (nomUpper.includes(item.sigla)) {
            return item.siglaPrincipal;
        }
    }

    // 2. Si comienza con CENCAR, extraer lo que esté entre CENCAR y los números
    if (nomUpper.startsWith('CENCAR')) {
        const extraido = nomUpper.replace('CENCAR', '').replace(/[^A-Z]/g, '');
        if (extraido && extraido.length >= 2) return extraido;
    }

    return 'PENDIENTE';
};

module.exports = { identificarDepartamento, identificarSigla };
