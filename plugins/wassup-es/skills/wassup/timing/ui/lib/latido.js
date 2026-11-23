export const ESTADOS = [
    "en_curso",
    "esperando_titular",
    "esperando_turno",
    "esperando_recurso",
    "hecho",
    "cortada",
    "sin_datos",
];
const CAMPOS_TEXTO = ["sesion", "maquina", "titulo", "hora"];
const CAMPOS_OPCIONALES = ["tipoTarea", "unidadesHechas", "unidadesTotal", "esperaTurnoSeg"];
const PERMITIDOS = new Set([...CAMPOS_TEXTO, "estado", ...CAMPOS_OPCIONALES]);
const MAX_TEXTO = 120;
/** Correo, teléfono (9 cifras que empiezan por 6-9, con o sin prefijo) o DNI/NIE. */
const DATO_PERSONAL = /[\w.+-]+@[\w-]+\.[\w.]+|(?:\+\d{2}[\s.-]?)?\b[6789]\d{2}[\s.-]?\d{3}[\s.-]?\d{3}\b|\b\d{8}[A-HJ-NP-TV-Z]\b|\b[XYZ]\d{7}[A-HJ-NP-TV-Z]\b/gi;
/** Sin datos personales (14-10): se tapan con «[oculto]», como hace el recolector, y el latido sigue valiendo. */
export const ocultarDatos = (t) => t.replace(DATO_PERSONAL, "[oculto]");
const esTexto = (v) => typeof v === "string" && v.trim() !== "" && v.length <= MAX_TEXTO;
const esNumero = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;
/** Filtro tipo M23: solo pasa lo previsto; cualquier campo extra se rechaza. */
export function filtrarLatido(entrada) {
    if (typeof entrada !== "object" || entrada === null || Array.isArray(entrada)) {
        return { ok: false, motivo: "no es un objeto" };
    }
    const o = entrada;
    for (const k of Object.keys(o)) {
        if (!PERMITIDOS.has(k))
            return { ok: false, motivo: `campo no permitido: ${k}` };
    }
    for (const k of CAMPOS_TEXTO) {
        if (!esTexto(o[k]))
            return { ok: false, motivo: `campo obligatorio inválido: ${k}` };
    }
    if (!ESTADOS.includes(o.estado))
        return { ok: false, motivo: "estado desconocido" };
    if (o.tipoTarea !== undefined && !esTexto(o.tipoTarea))
        return { ok: false, motivo: "tipoTarea inválido" };
    for (const k of ["unidadesHechas", "unidadesTotal", "esperaTurnoSeg"]) {
        if (o[k] !== undefined && !esNumero(o[k]))
            return { ok: false, motivo: `${k} inválido` };
    }
    const latido = {
        sesion: o.sesion,
        maquina: ocultarDatos(o.maquina),
        titulo: ocultarDatos(o.titulo),
        estado: o.estado,
        hora: o.hora,
    };
    for (const k of CAMPOS_OPCIONALES) {
        if (o[k] !== undefined)
            latido[k] = k === "tipoTarea" ? ocultarDatos(o[k]) : o[k];
    }
    return { ok: true, latido };
}
