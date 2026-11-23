export function estimar(l, medidas) {
    const esperaTurnoSeg = l.esperaTurnoSeg ?? 0;
    const con = (restante) => ({ restante, esperaTurnoSeg });
    if (l.estado === "sin_datos")
        return con({ tipo: "sin_datos" });
    if (l.estado !== "en_curso")
        return con({ tipo: "no_aplica" });
    if (l.unidadesTotal === undefined)
        return con({ tipo: "en_curso" });
    const m = medidas.filter((x) => x.tipoTarea === l.tipoTarea && x.maquina === l.maquina);
    if (m.length === 0)
        return con({ tipo: "sin_datos" });
    const media = m.reduce((s, x) => s + x.segundosPorUnidad, 0) / m.length;
    const pendientes = Math.max(0, l.unidadesTotal - (l.unidadesHechas ?? 0));
    return con({ tipo: "segundos", segundos: Math.round(media * pendientes) });
}
