export const UMBRAL_POR_DEFECTO_MS = 5 * 60 * 1000;
/** Un latido antiguo, futuro o con hora ilegible pasa a «sin datos». */
export function aplicarVigencia(l, ahora, umbralMs = UMBRAL_POR_DEFECTO_MS) {
    const t = Date.parse(l.hora);
    const edad = ahora.getTime() - t;
    if (Number.isNaN(t) || edad < 0 || edad > umbralMs)
        return { ...l, estado: "sin_datos" };
    return l;
}
