const CIAN = "#22e6ff";
const NARANJA = "#ff8a1f";
const AMBAR = "#ffb300";
const VERDE = "#3ddc84";
const ROJO_APAGADO = "#a8433f";
const GRIS = "#6b7280";
/** Color y animación de cada estado. */
export function estiloEstado(estado) {
    switch (estado) {
        case "en_curso":
            return { color: CIAN, nucleo: NARANJA, nodo: true, halo: "radial", periodoMs: 1300, opacidadNube: 0.5 };
        case "esperando_titular":
        case "esperando_turno":
        case "esperando_recurso":
            return { color: AMBAR, nucleo: null, nodo: true, halo: "suave", periodoMs: 3600, opacidadNube: 0.42 };
        case "hecho":
            return { color: VERDE, nucleo: null, nodo: true, halo: "ninguno", periodoMs: 0, opacidadNube: 0.4 };
        case "cortada":
            return { color: ROJO_APAGADO, nucleo: null, nodo: true, halo: "ninguno", periodoMs: 0, opacidadNube: 0.3 };
        case "sin_datos":
            return { color: GRIS, nucleo: null, nodo: false, halo: "ninguno", periodoMs: 0, opacidadNube: 0.2 };
    }
}
/** Latido suave 0..1 (0 si no hay periodo). */
export function pulso(tMs, periodoMs) {
    if (!(periodoMs > 0))
        return 0;
    return 0.5 - 0.5 * Math.cos((2 * Math.PI * tMs) / periodoMs);
}
/** Reparte n celdas en una rejilla (2×2 si hay 4); la última fila incompleta queda centrada. */
export function repartirNubes(n, ancho, alto) {
    if (!(n > 0) || !(ancho > 0) || !(alto > 0))
        return [];
    const horizontal = ancho >= alto;
    const mayor = Math.ceil(Math.sqrt(n));
    const cols = horizontal ? mayor : Math.ceil(n / mayor);
    const filas = Math.ceil(n / cols);
    const cw = ancho / cols;
    const ch = alto / filas;
    const celdas = [];
    for (let i = 0; i < n; i++) {
        const f = Math.floor(i / cols);
        const c = i % cols;
        const enFila = f === filas - 1 ? n - f * cols : cols;
        const desplazo = ((cols - enFila) * cw) / 2;
        celdas.push({ x: desplazo + c * cw, y: f * ch, ancho: cw, alto: ch });
    }
    return celdas;
}
/** Cuántas partículas por nube: 150-250 si hay sitio, menos si la nube es pequeña. */
export function particulasPorNube(ancho, alto) {
    const n = Math.round((ancho * alto) / 400);
    return Math.max(60, Math.min(220, n));
}
/** Una sola nube por sesión: gana el latido con la hora más reciente (a igualdad, el último). */
export function unaPorSesion(latidos) {
    const mapa = new Map();
    for (const l of latidos) {
        const previo = mapa.get(l.sesion);
        if (!previo || !(Date.parse(l.hora) < Date.parse(previo.hora)))
            mapa.set(l.sesion, l);
    }
    return [...mapa.values()];
}
const NOMBRE_ESTADO = {
    en_curso: "en curso",
    esperando_titular: "esperando a la titular",
    esperando_turno: "esperando turno",
    esperando_recurso: "esperando recurso",
    cortada: "cortada",
    hecho: "hecho",
    sin_datos: "sin datos",
};
export function haceCuanto(horaIso, ahora) {
    const t = Date.parse(horaIso);
    if (Number.isNaN(t))
        return "hace ?";
    const min = Math.floor(Math.max(0, ahora.getTime() - t) / 60000);
    if (min < 1)
        return "hace <1 min";
    if (min < 60)
        return `hace ${min} min`;
    return `hace ${Math.floor(min / 60)} h ${min % 60} min`;
}
/** Segunda línea de la etiqueta: «máquina · estado · hace N min» (y «· X de Y» si hay unidades). */
export function textoEstado(l, ahora) {
    const partes = [l.maquina, NOMBRE_ESTADO[l.estado], haceCuanto(l.hora, ahora)];
    if (l.unidadesTotal !== undefined)
        partes.push(`${l.unidadesHechas ?? 0} de ${l.unidadesTotal}`);
    return partes.join(" · ");
}
/** Recorta con «…» hasta que quepa en `max` (la medida de texto la pone quien llama). */
export function recortarTexto(texto, max, medir) {
    if (medir(texto) <= max)
        return texto;
    let fin = texto.length;
    while (fin > 0 && medir(texto.slice(0, fin) + "…") > max)
        fin--;
    return fin > 0 ? texto.slice(0, fin) + "…" : "";
}
function mulberry32(a) {
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export function semillaDe(texto) {
    let h = 2166136261;
    for (let i = 0; i < texto.length; i++)
        h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
    return h >>> 0;
}
/** Nube tipo galaxia (densidad gaussiana, determinista por semilla) y sus pares de vecinas cercanas. */
export function generarNube(semilla, n, distanciaMax = 0.22, vecinasMax = 3) {
    const rnd = mulberry32(semilla);
    const particulas = [];
    for (let i = 0; i < n; i++) {
        const u = Math.max(rnd(), 1e-9);
        const rad = Math.min(1, Math.sqrt(-2 * Math.log(u)) * 0.38);
        const ang = rnd() * Math.PI * 2;
        particulas.push({
            x: Math.cos(ang) * rad,
            y: Math.sin(ang) * rad,
            r: 0.5 + rnd() * 1.1,
            fase: rnd() * Math.PI * 2,
            vel: 0.15 + rnd() * 0.35,
            amp: 0.01 + rnd() * 0.03,
        });
    }
    const cuenta = new Array(n).fill(0);
    const vecinas = [];
    const d2max = distanciaMax * distanciaMax;
    for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n && cuenta[i] < vecinasMax; j++) {
            if (cuenta[j] >= vecinasMax)
                continue;
            const dx = particulas[i].x - particulas[j].x;
            const dy = particulas[i].y - particulas[j].y;
            if (dx * dx + dy * dy <= d2max) {
                vecinas.push([i, j]);
                cuenta[i]++;
                cuenta[j]++;
            }
        }
    }
    return { particulas, vecinas };
}
