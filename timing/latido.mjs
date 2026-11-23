// Escribe el latido de una sesión (Wassup Timing, F1). Lo usa latido-hook.mjs; también sirve a mano:
//   node latido.mjs --root <compartida> --sesion NOMBRE --maquina NOMBRE --titulo "..." --estado en_curso [--hechas N --total M]
// Escribe <compartida>/timing/latidos/<sesion>.json
import { mkdirSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ESTADOS = ["en_curso", "esperando_titular", "esperando_turno", "esperando_recurso", "cortada", "hecho"];

export function leerArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) throw new Error(`argumento inesperado: ${argv[i]}`);
    const k = argv[i].slice(2);
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--")) throw new Error(`falta el valor de --${k}`);
    a[k] = v;
    i++;
  }
  return a;
}

export function construirLatido(a, ahora = new Date()) {
  for (const k of ["sesion", "maquina", "titulo", "estado"]) if (!a[k]) throw new Error(`falta --${k}`);
  if (!ESTADOS.includes(a.estado)) throw new Error(`estado no válido: ${a.estado} (${ESTADOS.join(", ")})`);
  if (!/^[a-z0-9_-]{1,30}$/i.test(a.sesion)) throw new Error("--sesion: solo letras, números, guion");
  if (a.titulo.length > 120 || a.maquina.length > 120) throw new Error("texto demasiado largo (máx. 120)");
  const l = { sesion: a.sesion.toLowerCase(), maquina: a.maquina, titulo: a.titulo, estado: a.estado, hora: ahora.toISOString() };
  if (a.hechas !== undefined || a.total !== undefined) {
    const h = Number(a.hechas), t = Number(a.total);
    if (!Number.isFinite(h) || !Number.isFinite(t) || h < 0 || t < 0) throw new Error("--hechas y --total deben ir juntos y ser números");
    l.unidadesHechas = h;
    l.unidadesTotal = t;
  }
  return l;
}

/** Carpeta de latidos dentro de la compartida. */
export function carpetaLatidos(root) {
  return join(root, "timing", "latidos");
}

export function escribirLatido(l, dir) {
  mkdirSync(dir, { recursive: true });
  const f = join(dir, `${l.sesion}.json`);
  const tmp = `${f}.${process.pid}.tmp`; // un nombre por proceso: dos hooks a la vez no se pisan
  writeFileSync(tmp, JSON.stringify(l) + "\n");
  renameSync(tmp, f);
  return f;
}

/** ¿Se ha lanzado este fichero? Rutas reales: por una unión o un enlace simbólico también arranca. */
function esPrincipal(url, argv1 = process.argv[1]) {
  if (!argv1) return false;
  const real = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };
  try { return real(fileURLToPath(url)) === real(argv1); } catch { return false; }
}

if (esPrincipal(import.meta.url)) {
  try {
    const a = leerArgs(process.argv.slice(2));
    const root = a.root || process.env.WASSUP_ROOT;
    if (!root) throw new Error("falta --root (o la variable WASSUP_ROOT)");
    console.log("latido:", escribirLatido(construirLatido(a), carpetaLatidos(root)));
  } catch (e) {
    console.error("latido.mjs:", e.message);
    process.exit(1);
  }
}
