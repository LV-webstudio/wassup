import { estimar } from "./restante.js";
const ETIQUETA = {
    en_curso: "En curso",
    esperando_titular: "Esperando a la titular",
    esperando_turno: "Esperando turno",
    esperando_recurso: "Esperando recurso",
    cortada: "Cortada",
    hecho: "Hecho",
    sin_datos: "Sin datos",
};
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export function formatearDuracion(seg) {
    if (seg < 60)
        return `${seg} s`;
    const m = Math.floor(seg / 60);
    if (m < 60)
        return `${m} min`;
    return `${Math.floor(m / 60)} h ${m % 60} min`;
}
function textoRestante(r) {
    switch (r.tipo) {
        case "segundos": return `≈ ${formatearDuracion(r.segundos)}`;
        case "en_curso": return "en curso";
        case "sin_datos": return "sin datos";
        case "no_aplica": return "—";
    }
}
export const PILA_FUENTES = `"Segoe UI",system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif`;
const CSS = `:root{--bg:#fff;--fg:#1b1b1b;--bd:#ccc}
@media (prefers-color-scheme:dark){:root{--bg:#161616;--fg:#e8e8e8;--bd:#444}}
body{margin:0;padding:8px;background:var(--bg);color:var(--fg);font:12px/16px ${PILA_FUENTES}}
table{border-collapse:collapse;width:100%;table-layout:fixed}
th,td{text-align:left;padding:3px 6px;border-bottom:1px solid var(--bd);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`;
const COLUMNAS = `<colgroup><col style="width:15%"><col style="width:13%"><col style="width:26%"><col style="width:24%"><col style="width:22%"></colgroup>`;
const celda = (texto) => `<td title="${esc(texto)}">${esc(texto)}</td>`;
/** Solo la tabla (la usa también la ventana): nombres en una línea, con title para ver el texto completo. */
export function renderizarTabla(latidos, medidas) {
    const filas = latidos
        .map((l) => {
        const e = estimar(l, medidas);
        const espera = e.esperaTurnoSeg > 0 ? ` (espera de turno: ${formatearDuracion(e.esperaTurnoSeg)})` : "";
        return `<tr data-estado="${l.estado}">${celda(l.sesion)}${celda(l.maquina)}${celda(l.titulo)}${celda(ETIQUETA[l.estado])}${celda(textoRestante(e.restante) + espera)}</tr>`;
    })
        .join("\n");
    return `<table>${COLUMNAS}<thead><tr><th>Sesión</th><th>Máquina</th><th>Tarea</th><th>Estado</th><th>Restante</th></tr></thead>
<tbody>
${filas}
</tbody></table>`;
}
/** Página estática, solo lectura: sin botones, formularios ni scripts. */
export function renderizarHtml(latidos, medidas) {
    return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>Wassup Timing</title>
<style>${CSS}</style></head><body>
${renderizarTabla(latidos, medidas)}</body></html>
`;
}
