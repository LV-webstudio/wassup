// Solo informa: pide los JSON a Rust, los filtra con los módulos de la fase 1 y pinta la tabla.
import { filtrarLatido } from "./lib/latido.js";
import { aplicarVigencia } from "./lib/vigencia.js";
import { renderizarTabla } from "./lib/vista.js";
import { iniciarArana } from "./arana.js";

const INTERVALO_MS = 5000;
const EVENTOS_MS = 3000;
// Latidos reales (14-10): las sesiones lo escriben al cambiar de tarea o de estado y al menos cada 20 min; más de 30 min sin latido = «sin datos».
export const UMBRAL_VENTANA_MS = 30 * 60 * 1000;

/** Latidos vigentes y medidas de todos los ficheros (lo comparten la tabla y la araña). */
export function prepararDatos(ficheros, ahoraReal = new Date()) {
  const latidos = [];
  const medidas = [];
  for (const f of ficheros) {
    const cont = Array.isArray(f.latidos) ? f : { latidos: [f] };
    const ahora = cont.ahora ? new Date(cont.ahora) : ahoraReal;
    medidas.push(...(cont.medidas ?? []));
    for (const e of cont.latidos) {
      const r = filtrarLatido(e);
      if (r.ok) latidos.push(aplicarVigencia(r.latido, ahora, cont.umbralMs ?? UMBRAL_VENTANA_MS));
    }
  }
  return { latidos, medidas };
}

export function construirHtml(ficheros, ahoraReal = new Date()) {
  const { latidos, medidas } = prepararDatos(ficheros, ahoraReal);
  return renderizarTabla(latidos, medidas);
}

let arana = null;
let enTabla = false;

async function refrescar() {
  try {
    const invoke = window.__TAURI__.core.invoke;
    const ficheros = JSON.parse(await invoke("leer_latidos"));
    const ahora = new Date();
    const { latidos, medidas } = prepararDatos(ficheros, ahora);
    if (enTabla) {
      const doc = new DOMParser().parseFromString(renderizarTabla(latidos, medidas), "text/html");
      document.getElementById("vista").replaceChildren(...doc.body.childNodes);
    }
    if (arana) arana.actualizar(latidos, ahora);
  } catch (e) {
    document.getElementById("vista").textContent = "Sin datos";
    if (arana) arana.actualizar([], new Date());
  }
}

// Eventos reales (cola de eventos/<sesion>.jsonl): solo se piden con la araña a la vista y la ventana visible.
async function refrescarEventos() {
  if (enTabla || document.hidden || !arana) return;
  try {
    const lote = JSON.parse(await window.__TAURI__.core.invoke("leer_eventos"));
    arana.eventos(lote, new Date());
  } catch (e) { /* sin eventos: la araña sigue con los latidos */ }
}

// Araña por defecto; la tecla T alterna con la tabla y se recuerda la elección.
function fijarModo(tabla) {
  enTabla = tabla;
  document.getElementById("app").classList.toggle("tabla", tabla);
  if (arana) arana.mostrar(!tabla);
  if (tabla) refrescar();
  else refrescarEventos();
}
function alternarModo() {
  fijarModo(!enTabla);
  try { localStorage.setItem("wassup-timing-modo", enTabla ? "tabla" : "arana"); } catch { /* sin almacenamiento */ }
}

if (typeof document !== "undefined") {
  // 14-10: la ventana no tiene marco; se arrastra pinchando en cualquier sitio con el botón izquierdo .
  document.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    if (e.target.closest && e.target.closest("#modo")) return;
    try { window.__TAURI__.window.getCurrentWindow().startDragging(); } catch { /* fuera de Tauri */ }
  });
  arana = iniciarArana(document.getElementById("lienzo"));
  document.getElementById("modo").addEventListener("click", alternarModo);
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === "t" || e.key === "T") alternarModo();
    else if ((e.key === "f" || e.key === "F") && !enTabla) arana.alternarFps(); // F: fps reales sobre la araña
    else if ((e.key === "r" || e.key === "R") && !enTabla) arana.alternarRed(); // R: modo «red» de las arañas
  });
  try { if (localStorage.getItem("wassup-timing-modo") === "tabla") fijarModo(true); } catch { /* sin almacenamiento */ }
  refrescar();
  setInterval(refrescar, INTERVALO_MS);
  refrescarEventos();
  setInterval(refrescarEventos, EVENTOS_MS);
}
