export const CIAN = [94, 231, 255];
export const NARANJA = [255, 138, 61];
export const AMBAR = [255, 190, 70];
// Mínimos de movimiento en espera subidos el 14-10 .
export const PARAMS_ESTADO = {
    en_curso: { nombre: "en curso", color: CIAN, patas: 1.0, recogidas: 0.0, onda: 1.0, nube: 1.0, respira: 0.22, visible: 1, rotas: 0, titubeo: 0, actividad: 1.0 },
    esperando_titular: { nombre: "esperando al responsable", color: AMBAR, patas: 0.55, recogidas: 0.8, onda: 0.7, nube: 0.8, respira: 0.2, visible: 1, rotas: 0, titubeo: 0, actividad: 0.06 },
    esperando_turno: { nombre: "en cola", color: [150, 160, 210], patas: 0.35, recogidas: 1.0, onda: 0.5, nube: 0.6, respira: 0.1, visible: 0.8, rotas: 0, titubeo: 0, actividad: 0.1 },
    esperando_recurso: { nombre: "esperando recurso", color: [255, 140, 70], patas: 0.7, recogidas: 0.3, onda: 2.2, nube: 0.7, respira: 0.3, visible: 1, rotas: 0, titubeo: 1, actividad: 0.15 },
    cortada: { nombre: "cortada", color: [255, 80, 105], patas: 0.5, recogidas: 0.4, onda: 0.1, nube: 0.35, respira: 0.05, visible: 1, rotas: 1, titubeo: 0, actividad: 0 },
    hecho: { nombre: "hecho", color: [80, 225, 140], patas: 0.3, recogidas: 1.0, onda: 0.4, nube: 0.7, respira: 0.15, visible: 0.9, rotas: 0, titubeo: 0, actividad: 0.03 },
    sin_datos: { nombre: "sin datos", color: [110, 118, 132], patas: 0.2, recogidas: 1.0, onda: 0.0, nube: 0.22, respira: 0.04, visible: 0, rotas: 0, titubeo: 0, actividad: 0 },
};
/** Estado que se pinta: el del latido, salvo que un evento (espera_titular) lo fuerce unos segundos. */
export function estadoEfectivo(latido, forzado, forzadoHastaMs, ahoraMs) {
    if (latido === "sin_datos")
        return latido;
    return forzado && ahoraMs < forzadoHastaMs ? forzado : latido;
}
// ── Eventos (EVENTOS-FORMATO.md v1) ────────────────────────────────────────
export const TIPOS_EVENTO = ["herramienta", "edicion", "subagente_inicio", "subagente_fin", "consulta_web", "mensaje_sesion", "tokens", "espera_titular"];
const SESION = /^[A-Za-z0-9-]{1,64}$/;
/** Evento bien formado o null: lo desconocido se ignora, un tipo o sesión raros descartan la línea. */
export function eventoValido(x) {
    if (!x || typeof x !== "object" || Array.isArray(x))
        return null;
    const o = x;
    if (typeof o.sesion !== "string" || !SESION.test(o.sesion))
        return null;
    if (typeof o.tipo !== "string" || !TIPOS_EVENTO.includes(o.tipo))
        return null;
    if (typeof o.hora !== "string" || Number.isNaN(Date.parse(o.hora)))
        return null;
    const ev = { hora: o.hora, sesion: o.sesion, tipo: o.tipo };
    if (typeof o.n === "number" && Number.isFinite(o.n) && o.n >= 1)
        ev.n = Math.floor(o.n);
    if (typeof o.nombre === "string" && /^[A-Za-z0-9_:.-]{1,40}$/.test(o.nombre))
        ev.nombre = o.nombre;
    if (typeof o.ext === "string" && /^[a-z0-9]{1,8}$/.test(o.ext))
        ev.ext = o.ext;
    if (typeof o.sub === "string" && /^[0-9a-f]{4,12}$/.test(o.sub))
        ev.sub = o.sub;
    return ev;
}
const COLOR_PULSO = {
    herramienta: [190, 245, 255],
    edicion: [150, 255, 200],
    consulta_web: [255, 225, 140],
    tokens: [210, 190, 255],
    espera_titular: [255, 190, 70],
    subagente_inicio: [255, 255, 255],
    subagente_fin: [170, 180, 200],
    mensaje_sesion: [255, 236, 190],
};
const EXTRA = {
    herramienta: null,
    edicion: null,
    consulta_web: null,
    tokens: "brillo_tokens",
    espera_titular: "espera_titular",
    subagente_inicio: "subagente_entra",
    subagente_fin: "subagente_sale",
    mensaje_sesion: "chispa",
};
/** Qué animación corresponde a cada tipo de evento. */
export function accionEvento(tipo) {
    return { pulso: COLOR_PULSO[tipo], extra: EXTRA[tipo] };
}
/** Cuántas veces se anima una línea: las agrupadas por segundo (n > 1) se reparten en hasta 6 pulsos; tokens, uno. */
export function pulsosDe(ev) {
    if (ev.tipo === "tokens")
        return 1;
    return Math.max(1, Math.min(6, Math.floor(ev.n ?? 1) || 1));
}
/** Brillo extra que aportan los tokens (0..0.4). */
export function brilloTokens(n) {
    return Math.min(0.4, (n && n > 0 ? n : 2000) / 20000);
}
export const MAX_VISTOS = 4096;
export const EDAD_MAX_MS = 120_000;
export const MAX_ANIMADOS_POR_LOTE = 60;
/** Clave de deduplicación: hora, sesión, tipo, nombre y ext (la `n` va aparte; en tokens forma parte de la clave). */
export function claveEvento(ev) {
    const base = `${ev.hora}|${ev.sesion}|${ev.tipo}|${ev.nombre ?? ""}|${ev.ext ?? ""}${ev.sub ? `|${ev.sub}` : ""}`;
    return ev.tipo === "tokens" ? `${base}|${ev.n ?? ""}` : base;
}
/**
 * Filtra de un lote lo que aún no se ha animado. `vistos` guarda clave -> n ya animada (el hook reescribe la línea del
 * segundo en curso sumando `n`: solo se anima la diferencia). Con `primera` (histórico al abrir) solo se anota.
 * Lo más viejo que EDAD_MAX_MS se anota sin animar. Devuelve en orden cronológico, como mucho `max`.
 */
export function nuevosEventos(lote, vistos, opciones = {}) {
    const evs = lote.map(eventoValido).filter((e) => e !== null);
    evs.sort((a, b) => (a.hora < b.hora ? -1 : a.hora > b.hora ? 1 : 0));
    const salida = [];
    for (const ev of evs) {
        const k = claveEvento(ev);
        const n = ev.tipo === "tokens" ? 1 : ev.n ?? 1;
        const previo = vistos.get(k) ?? 0;
        if (n <= previo)
            continue;
        vistos.delete(k);
        vistos.set(k, n);
        if (vistos.size > MAX_VISTOS)
            vistos.delete(vistos.keys().next().value);
        const viejo = opciones.ahoraMs !== undefined && opciones.ahoraMs - Date.parse(ev.hora) > EDAD_MAX_MS;
        if (opciones.primera || viejo)
            continue;
        salida.push({ ev, veces: n - previo });
    }
    const max = opciones.max ?? MAX_ANIMADOS_POR_LOTE;
    return salida.length > max ? salida.slice(salida.length - max) : salida;
}
// ── Reparto de puntos y colocación ─────────────────────────────────────────
export const PUNTOS_REF = 2100; // del prototipo, a 1366×768
export const RADIO_REF = 276;
export const TOPE_TOTAL = 4000;
export const DENSIDAD = 2.4; // la ventana es pequeña: nubes más densas que a pantalla completa
export const MAX_SESIONES = 8;
export function radioNube(ancho, alto, n) {
    return Math.min(ancho, alto) * (n <= 4 ? 0.36 : 0.3);
}
/** Puntos de cada nube: crecen con el área, nunca más de 2.100 y, entre todas, nunca más de ~4.000. */
export function puntosPorNube(ancho, alto, n, escala = 1) {
    if (!(n > 0) || !(ancho > 0) || !(alto > 0))
        return 0;
    const r = radioNube(ancho, alto, n);
    const porArea = PUNTOS_REF * (r / RADIO_REF) ** 2 * DENSIDAD;
    const tope = Math.min(PUNTOS_REF, TOPE_TOTAL / n);
    return Math.max(120, Math.floor(Math.min(porArea, tope) * Math.max(0.1, Math.min(1, escala))));
}
/** Reparto de los puntos de una nube entre su capa principal (70 %) y la de fondo, más pequeña y tenue (30 %). */
export function repartoCapas(total) {
    const frente = Math.round(total * 0.7);
    return { frente, fondo: Math.max(0, Math.floor(total) - frente) };
}
/** Marcas de tiempo (ring) más recientes que `ventanaMs`; las huecas valen -1e9. */
export function contarRecientes(marcas, ahoraMs, ventanaMs) {
    let n = 0;
    for (let i = 0; i < marcas.length; i++)
        if (ahoraMs - marcas[i] <= ventanaMs)
            n++;
    return n;
}
// ── Subagentes vivos (14-10) ──
// En los eventos reales casi nunca llega `subagente_inicio` (sí `subagente_fin`), y un Agent síncrono da su
// PostToolUse DESPUÉS de su SubagentStop. Reglas: con `sub`, manda el id; sin él, `subagente_inicio` o, si la
// sesión nunca manda inicios, un Agent que no venga justo detrás de un fin.
export const SUB_TTL_SIN_ID_MS = 5 * 60_000;
export const SUB_TTL_CON_ID_MS = 90_000;
export const SUB_AGENT_TRAS_FIN_MS = 5_000;
export function cambioSubagente(ev, sesion) {
    if (ev.tipo === "subagente_fin")
        return "sale";
    if (ev.tipo === "subagente_inicio")
        return "entra";
    if (ev.sub)
        return "visto";
    if (ev.tipo === "herramienta" && ev.nombre === "Agent" && !sesion.usaInicio) {
        return Date.parse(ev.hora) - sesion.ultFinMs < SUB_AGENT_TRAS_FIN_MS ? null : "entra";
    }
    return null;
}
export const UMBRAL_RAFAGA = 6; // eventos en 1,2 s
export const ESCALA_MIN = 0.4;
export const FPS_MIN = 50;
export const SEG_BAJOS = 2;
/** Ritmo 0..1 de una sesión a partir de los eventos de los últimos 5 s (60 ev/min o más = 1). */
export function ritmoDe(recientes5s) {
    return Math.max(0, Math.min(1, (recientes5s * 12) / 60));
}
/** Adaptación de la cantidad de puntos: si los fps bajan de 50 durante 2 s seguidos, se reduce un 25 % (mínimo 0,4). */
export function siguienteEscala(escala, segBajo, fps, dt) {
    if (!(fps > 0) || fps >= FPS_MIN)
        return { escala, segBajo: 0 };
    const seg = segBajo + dt;
    if (seg >= SEG_BAJOS && escala > ESCALA_MIN)
        return { escala: Math.max(ESCALA_MIN, Math.round(escala * 75) / 100), segBajo: 0 };
    return { escala, segBajo: seg };
}
/** Centros de las nubes: una por cuadrante con 4 (se solapan por el borde, como en el vídeo). */
export function centrosNubes(n, ancho, alto) {
    if (!(n > 0))
        return [];
    if (n === 1)
        return [{ cx: ancho / 2, cy: alto / 2 }];
    const giro = n === 4 ? Math.PI / 4 : n === 2 ? Math.PI / 2 : 0;
    const out = [];
    for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i / n) * Math.PI * 2 + giro;
        out.push({ cx: ancho / 2 + Math.cos(a) * ancho * 0.3, cy: alto / 2 + Math.sin(a) * alto * 0.3 });
    }
    return out;
}
function azar(semilla) {
    let s = semilla >>> 0 || 1;
    return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}
/** Nube de `puntos` puntos con filamentos (paseos desde el centro) y malla de vecinos, determinista por semilla. */
export function generarNubeArana(semilla, R, puntos) {
    const n = Math.max(1, Math.min(8000, Math.floor(puntos)));
    const rnd = azar(semilla);
    const x = new Float32Array(n);
    const y = new Float32Array(n);
    const b = new Float32Array(n);
    const hilos = new Uint16Array(Math.min(65534, Math.ceil(n * 1.6) * 2));
    let np = 0;
    let nh = 0;
    const hilo = (i, j) => {
        if (nh + 2 <= hilos.length) {
            hilos[nh++] = i;
            hilos[nh++] = j;
        }
    };
    const gauss = () => {
        let u = 0;
        for (let i = 0; i < 4; i++)
            u += rnd();
        return (u - 2) / 2;
    };
    const caminantes = Math.max(6, Math.round(n / 30));
    const PASOS = 26;
    for (let c = 0; c < caminantes && np < n; c++) {
        let px = gauss() * R * 0.45;
        let py = gauss() * R * 0.4;
        let a = rnd() * Math.PI * 2;
        let prev = -1;
        for (let p = 0; p < PASOS && np < n; p++) {
            a += (rnd() - 0.5) * 1.1;
            const paso = R * (0.025 + rnd() * 0.035);
            px += Math.cos(a) * paso;
            py += Math.sin(a) * paso * 0.9;
            if (Math.hypot(px, py * 1.1) > R)
                break;
            x[np] = px;
            y[np] = py;
            b[np] = 0.25 + rnd() * 0.6;
            if (prev >= 0)
                hilo(prev, np);
            prev = np++;
        }
    }
    while (np < n) {
        const px = gauss() * R * 0.55;
        const py = gauss() * R * 0.5;
        if (Math.hypot(px, py * 1.1) < R) {
            x[np] = px;
            y[np] = py;
            b[np] = 0.15 + rnd() * 0.5;
            np++;
        }
    }
    // Malla: cada punto se une a 1-2 vecinos cercanos (rejilla espacial, sin O(n²)).
    const celda = R * 0.07;
    const clave = (cx, cy) => (cx + 4096) * 8192 + (cy + 4096);
    const rejilla = new Map();
    for (let i = 0; i < n; i++) {
        const k = clave(Math.floor(x[i] / celda), Math.floor(y[i] / celda));
        const l = rejilla.get(k);
        if (l)
            l.push(i);
        else
            rejilla.set(k, [i]);
    }
    for (let i = 0; i < n; i++) {
        if (rnd() < 0.35)
            continue;
        const cx = Math.floor(x[i] / celda);
        const cy = Math.floor(y[i] / celda);
        let m = 0;
        for (let dx = -1; dx <= 1 && m < 2; dx++) {
            for (let dy = -1; dy <= 1 && m < 2; dy++) {
                const l = rejilla.get(clave(cx + dx, cy + dy));
                if (!l)
                    continue;
                for (const j of l) {
                    if (j > i && rnd() < 0.3) {
                        hilo(i, j);
                        if (++m >= 2)
                            break;
                    }
                }
            }
        }
    }
    return { n, x, y, b, hilos, nHilos: nh / 2 };
}
// ── Etiqueta ───────────────────────────────────────────────────────────────
export function recortar(s, max) {
    return s.length > max ? s.slice(0, max - 1) + "…" : s;
}
/** Tres líneas: sesión / «título · estado» / «N ev/min · N subagentes». */
export function etiquetaArana(sesion, titulo, estado, evMin, subagentes) {
    return [sesion, `${recortar(titulo.toLowerCase(), 34)} · ${PARAMS_ESTADO[estado].nombre}`, `${evMin} ev/min · ${subagentes} subagente${subagentes === 1 ? "" : "s"}`];
}
