// Latido AUTOMÁTICO desde los hooks de Claude Code (Wassup Timing, F1).
// Uso en .claude/settings.local.json (lo pone instalar-hooks.mjs):
//   node ".../latido-hook.mjs" --root <compartida> --sesion NOMBRE --maquina NOMBRE
// La carpeta compartida llega por --root o por la variable de entorno WASSUP_ROOT. Si no hay ninguna de las dos,
// el hook sale con 0 sin escribir nada y en silencio. Carpetas: <compartida>/timing/{latidos,eventos,titulos}.
// Claude Code le pasa por stdin un JSON con `hook_event_name`. El estado sale del evento:
//   SessionStart / UserPromptSubmit / PostToolUse → en_curso · Stop / Notification → esperando_titular · SessionEnd → hecho
// El título NO sale del chat (podría llevar datos de clientes): se lee de <compartida>/timing/titulos/<sesion>.txt
// (primera línea), que la sesión cambia al cambiar de tarea; si no existe, se conserva el del último latido.
// PostToolUse refresca como mucho una vez cada 10 s. Nunca falla hacia Claude Code: cualquier error, salida 0 y en silencio.
// ADEMÁS añade eventos (solo clase de cosa, nunca contenido: ni rutas, ni textos, ni comandos) a <eventos>/<sesion>.jsonl.
import { closeSync, existsSync, fstatSync, ftruncateSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, realpathSync, renameSync, rmdirSync, statSync, unlinkSync, writeFileSync, writeSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { construirLatido, escribirLatido, leerArgs } from "./latido.mjs";

/** Carpetas de trabajo dentro de la compartida. */
export function carpetas(root) {
  return { latidos: join(root, "timing", "latidos"), eventos: join(root, "timing", "eventos"), titulos: join(root, "timing", "titulos") };
}
const REFRESCO_MS = 10 * 1000; // refresco cada 10 s (60 s era demasiado lento)
/** Patrón de datos personales: correo, teléfono o DNI/NIE. */
const DATO_PERSONAL = /[\w.+-]+@[\w-]+\.[\w.]+|(?:\+\d{2}[\s.-]?)?\b[6789]\d{2}[\s.-]?\d{3}[\s.-]?\d{3}\b|\b\d{8}[A-HJ-NP-TV-Z]\b|\b[XYZ]\d{7}[A-HJ-NP-TV-Z]\b/gi;

export const ESTADO_POR_EVENTO = {
  SessionStart: "en_curso",
  UserPromptSubmit: "en_curso",
  PostToolUse: "en_curso",
  Stop: "esperando_titular",
  Notification: "esperando_titular",
  SessionEnd: "hecho",
};

/** Título: primera línea de titulos/<sesion>.txt; si no hay, el del latido anterior; si tampoco, «sin título». */
export function tituloDe(sesion, dirTitulos, dirLatidos) {
  try {
    const f = join(dirTitulos, `${sesion}.txt`);
    if (existsSync(f)) {
      // Los datos personales se tapan ya al escribir (el visor puede volver a taparlos al leer).
      const t = readFileSync(f, "utf8").split(/\r?\n/)[0].replace(/"/g, "'").replace(DATO_PERSONAL, "[oculto]").trim().slice(0, 120);
      if (t) return t;
    }
  } catch { /* sigue */ }
  try {
    const prev = JSON.parse(readFileSync(join(dirLatidos, `${sesion}.json`), "utf8"));
    if (typeof prev.titulo === "string" && prev.titulo.trim()) return prev.titulo;
  } catch { /* sigue */ }
  return "sin título";
}

/** ¿Hay que escribir? PostToolUse solo si el latido tiene más de 10 s o el estado anterior era otro. */
export function tocaEscribir(evento, sesion, dirLatidos, ahora = Date.now()) {
  if (evento !== "PostToolUse") return true;
  try {
    const f = join(dirLatidos, `${sesion}.json`);
    const prev = JSON.parse(readFileSync(f, "utf8"));
    if (prev.estado !== "en_curso") return true;
    return ahora - statSync(f).mtimeMs >= REFRESCO_MS;
  } catch {
    return true;
  }
}

// ───────── EVENTOS (formato v1) ─────────
// Para animar la vista: qué clase de cosa ocurre, NUNCA su contenido. Lista blanca de campos: hora, sesion, tipo, n, nombre, ext, sub (6 hex del hash del agent_id),
// a (sesión receptora de un mensaje_sesion, solo si es una sesión conocida) y op (lee | escribe, en compartida).
export const TIPOS_EVENTO = ["herramienta", "edicion", "subagente_inicio", "subagente_fin", "consulta_web", "mensaje_sesion", "tokens", "espera_titular", "compartida"];
const CAMPOS_EVENTO = ["hora", "sesion", "tipo", "n", "nombre", "ext", "sub", "a", "op"];
const RE_A = /^[A-Za-z0-9-]{1,64}$/;
const RE_CLAVE = /^[A-Za-z0-9:_-]{1,80}$/; // para BUSCAR (bridge:session_…); lo que se escribe en «a» es RE_A
const RE_OP = /^(lee|escribe)$/;
const LECTORES = new Set(["Read", "Grep", "Glob"]);
const RE_NOMBRE = /^[A-Za-z0-9_:.-]{1,40}$/;
const RE_EXT = /^[a-z0-9]{1,8}$/;
const RE_HORA = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;
const RE_SESION = /^[a-z0-9_-]{1,30}$/i;
const EDITORES = new Set(["Edit", "Write", "NotebookEdit", "MultiEdit"]);
export const MAX_BYTES = 1024 * 1024;
export const DIAS_CONSERVAR = 7;
const VENTANA_TRANSCRIPT = 64 * 1024;

/** tool_name → nombre corto: mcp__servidor__x → «MCP:servidor»; lo que no parezca un nombre de herramienta, «otra». */
export function nombreHerramienta(t) {
  if (typeof t !== "string") return "otra";
  if (t.startsWith("mcp__")) {
    const srv = t.slice(5).split("__")[0].replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 30);
    return srv ? "MCP:" + srv : "MCP";
  }
  return RE_NOMBRE.test(t) ? t : "otra";
}

/** Solo la extensión (minúsculas, sin punto); nunca la ruta ni el nombre. */
export function extensionDe(ruta) {
  if (typeof ruta !== "string") return undefined;
  const base = ruta.split(/[\\/]/).pop() || "";
  const i = base.lastIndexOf(".");
  if (i <= 0) return undefined;
  const e = base.slice(i + 1).toLowerCase();
  return RE_EXT.test(e) ? e : undefined;
}

/** Deja pasar solo la lista blanca y con valores válidos; devuelve null si no es un evento. */
export function sanearEvento(ev) {
  if (!ev || typeof ev !== "object" || Array.isArray(ev)) return null;
  if (typeof ev.hora !== "string" || !RE_HORA.test(ev.hora)) return null;
  if (typeof ev.sesion !== "string" || !RE_SESION.test(ev.sesion)) return null;
  if (!TIPOS_EVENTO.includes(ev.tipo)) return null;
  const o = { hora: ev.hora, sesion: ev.sesion.toLowerCase(), tipo: ev.tipo };
  if (ev.n !== undefined && Number.isSafeInteger(ev.n) && ev.n >= 1 && ev.n <= 1e9) o.n = ev.n;
  if (ev.tipo === "tokens" && o.n === undefined) return null;
  if (typeof ev.nombre === "string" && RE_NOMBRE.test(ev.nombre.replace(/^MCP:/, "MCP_"))) o.nombre = ev.nombre;
  if (typeof ev.ext === "string" && RE_EXT.test(ev.ext)) o.ext = ev.ext;
  if (typeof ev.sub === "string" && /^[0-9a-f]{6}$/.test(ev.sub)) o.sub = ev.sub;
  if (ev.tipo === "mensaje_sesion" && typeof ev.a === "string" && RE_A.test(ev.a)) o.a = ev.a.toLowerCase();
  if (ev.tipo === "compartida") {
    if (typeof ev.op !== "string" || !RE_OP.test(ev.op)) return null;
    o.op = ev.op;
  }
  return o;
}

/** Último «usage» de los últimos ~64 KB del transcript → { n, huella } (input + output). Sin dato, null. */
export function tokensDelTranscript(ruta) {
  let fd;
  try {
    if (typeof ruta !== "string" || !existsSync(ruta)) return null;
    fd = openSync(ruta, "r");
    const tam = statSync(ruta).size;
    const ini = Math.max(0, tam - VENTANA_TRANSCRIPT);
    const buf = Buffer.alloc(tam - ini);
    readSync(fd, buf, 0, buf.length, ini);
    const lineas = buf.toString("utf8").split("\n");
    if (ini > 0) lineas.shift(); // la primera puede venir cortada
    for (let k = lineas.length - 1; k >= 0; k--) {
      if (!lineas[k].includes('"usage"')) continue;
      try {
        const o = JSON.parse(lineas[k]);
        const u = o?.message?.usage ?? o?.usage;
        const n = Number(u?.input_tokens) + Number(u?.output_tokens);
        if (Number.isFinite(n) && n > 0) return { n: Math.round(n), huella: createHash("md5").update(lineas[k]).digest("hex") };
      } catch { /* línea rara: se sigue buscando */ }
    }
  } catch { /* sin dato */ } finally { try { if (fd !== undefined) closeSync(fd); } catch { /* nada */ } }
  return null;
}

/** Destinatario de SendMessage → sesión receptora, solo si es conocida (un latido o alias.json); si no, undefined.
 *  «sesion-a [45d9ae]» → «sesion-a». Nunca se mira el texto del mensaje. */
export function receptorDe(to, conocidas) {
  if (typeof to !== "string" || !(conocidas instanceof Map)) return undefined;
  const nombre = to.replace(/\s*\[[^\]]*\]\s*$/, "").trim().toLowerCase();
  if (!RE_CLAVE.test(nombre)) return undefined;
  const a = conocidas.get(nombre);
  return typeof a === "string" && RE_A.test(a) ? a.toLowerCase() : undefined;
}

/** Sesiones conocidas: nombre (en minúsculas) → sesión. Salen de los latidos (<sesion>.json) y de alias.json, en la carpeta
 *  TIMING (hermana de latidos) o en <root>/timing. alias.json: lista de nombres o { "alias": "sesion" }. */
export function sesionesConocidas(dirLatidos, root) {
  const m = new Map();
  if (typeof dirLatidos !== "string" || !dirLatidos) return m;
  const poner = (k, v) => { if (typeof k === "string" && typeof v === "string" && RE_CLAVE.test(k) && RE_A.test(v)) m.set(k.toLowerCase(), v.toLowerCase()); };
  try { for (const f of readdirSync(dirLatidos)) if (f.endsWith(".json")) poner(f.slice(0, -5), f.slice(0, -5)); } catch { /* sin latidos */ }
  for (const f of [join(dirname(dirLatidos), "alias.json"), ...(root ? [join(root, "timing", "alias.json")] : [])]) {
    try {
      const j = JSON.parse(readFileSync(f, "utf8"));
      if (Array.isArray(j)) j.forEach((n) => poner(n, n));
      else if (j && typeof j === "object") for (const [k, v] of Object.entries(j)) poner(k, v);
    } catch { /* no hay o no se entiende */ }
  }
  return m;
}

/** ¿La ruta cae dentro de la carpeta compartida? Solo se compara; la ruta nunca sale de aquí. */
export function dentroDe(ruta, root) {
  if (typeof ruta !== "string" || !ruta || typeof root !== "string" || !root) return false;
  if (!/^([A-Za-z]:[\\/]|[\\/])/.test(ruta)) return false; // solo rutas absolutas
  const sinMayus = process.platform === "win32" || process.platform === "darwin" || /^[A-Za-z]:/.test(root);
  const norm = (s) => { const x = resolve(s).replace(/\\/g, "/").replace(/\/+$/, ""); return sinMayus ? x.toLowerCase() : x; };
  const r = norm(root), p = norm(ruta);
  return p === r || p.startsWith(r + "/");
}

/** Entrada de hook → eventos (sin escribir). De la entrada solo se lee tool_name, la extensión de tool_input.file_path,
 *  el tipo de agente y el uso de tokens; nada más. */
export function construirEventos(entrada, sesion, ahora = new Date(), opciones = {}) {
  const hora = ahora.toISOString();
  // «sub»: 6 hex del SHA-256 del agent_id cuando el evento ocurre DENTRO
  // de un subagente; sirve para contar subagentes vivos. Nunca el id entero.
  const idSub = entrada && typeof entrada.agent_id === "string" && entrada.agent_id ? createHash("sha256").update(entrada.agent_id).digest("hex").slice(0, 6) : undefined;
  const base = (tipo, extra = {}) => ({ hora, sesion, tipo, ...extra, ...(idSub ? { sub: idSub } : {}) });
  const ev = [];
  const e = entrada && typeof entrada === "object" ? entrada : {};
  const hook = e.hook_event_name;
  if (hook === "PostToolUse") {
    ev.push(base("herramienta", { nombre: nombreHerramienta(e.tool_name) }));
    if (EDITORES.has(e.tool_name)) {
      const ext = extensionDe(e.tool_input?.file_path ?? e.tool_input?.notebook_path);
      ev.push(base("edicion", ext ? { ext } : {}));
    }
    if (e.tool_name === "WebSearch" || e.tool_name === "WebFetch") ev.push(base("consulta_web"));
    if (e.tool_name === "SendMessage") {
      const a = receptorDe(e.tool_input?.to, opciones.conocidas);
      ev.push(base("mensaje_sesion", a ? { a } : {}));
    }
    // Hilos (14-10): lectura o escritura en la carpeta compartida. Bash no cuenta; la ruta nunca se guarda.
    const op = LECTORES.has(e.tool_name) ? "lee" : EDITORES.has(e.tool_name) ? "escribe" : undefined;
    const ruta = e.tool_input?.file_path ?? e.tool_input?.notebook_path ?? e.tool_input?.path;
    if (op && dentroDe(ruta, opciones.root)) ev.push(base("compartida", { op }));
  } else if (hook === "SubagentStart" || hook === "SubagentStop") {
    const bruto = e.agent_type ?? e.subagent_type ?? e.agent_name;
    const nombre = typeof bruto === "string" && RE_NOMBRE.test(bruto) ? bruto : undefined;
    ev.push(base(hook === "SubagentStart" ? "subagente_inicio" : "subagente_fin", nombre ? { nombre } : {}));
  } else if (hook === "Stop" || hook === "Notification") {
    ev.push(base("espera_titular"));
  }
  if (["PostToolUse", "Stop", "SubagentStop"].includes(hook)) {
    const t = tokensDelTranscript(e.transcript_path);
    if (t && opciones.huellaPrevia !== t.huella) {
      ev.push(base("tokens", { n: t.n }));
      opciones.huellaNueva = t.huella;
    }
  }
  return ev.map(sanearEvento).filter(Boolean);
}

const clave = (o) => [o.tipo, o.nombre ?? "", o.ext ?? "", o.sub ?? "", o.a ?? "", o.op ?? ""].join("|");
const diaUTC = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Rota si pasa de ~1 MB o el fichero es de otro día; borra los rotados de más de 7 días. */
export function rotarSiToca(fichero, dir, sesion, ahora = new Date()) {
  try {
    if (!existsSync(fichero)) return false;
    const st = statSync(fichero);
    const dia = diaUTC(st.mtimeMs);
    if (st.size <= MAX_BYTES && dia === diaUTC(ahora.getTime())) return false;
    let nuevo = join(dir, `${sesion}-${dia}.jsonl`);
    for (let n = 1; existsSync(nuevo); n++) nuevo = join(dir, `${sesion}-${dia}-${n}.jsonl`);
    renameSync(fichero, nuevo);
    purgarRotados(dir, sesion, ahora);
    return true;
  } catch { return false; }
}

export function purgarRotados(dir, sesion, ahora = new Date()) {
  try {
    const re = new RegExp(`^${sesion.replace(/[^a-z0-9_-]/gi, "")}-(\\d{4}-\\d\\d-\\d\\d)(-\\d+)?\\.jsonl$`);
    const limite = ahora.getTime() - DIAS_CONSERVAR * 86400000;
    for (const f of readdirSync(dir)) {
      const m = re.exec(f);
      if (m && Date.parse(m[1] + "T23:59:59Z") < limite) { try { unlinkSync(join(dir, f)); } catch { /* sigue */ } }
    }
  } catch { /* nada */ }
}

/** Añade los eventos al fichero de la sesión. Los del mismo segundo con igual tipo, nombre y ext se agrupan sumando n
 *  (se reescribe, como mucho, el final del fichero que cae en ese mismo segundo; el resto solo se añade). */
/** Cerrojo por sesión: una carpeta `<sesion>.lock` que solo puede crear UN proceso a la vez. Espera hasta ~2 s; un cerrojo de más de
 *  5 s se da por abandonado. Si no lo consigue, no escribe (es mejor perder un evento que corromper el fichero). */
export function conCerrojo(dir, sesion, fn) {
  const lock = join(dir, `${sesion}.lock`);
  const espera = new Int32Array(new SharedArrayBuffer(4));
  const limite = Date.now() + 2000;
  let tengo = false;
  while (!tengo) {
    try { mkdirSync(lock); tengo = true; } catch (e) {
      if (e.code !== "EEXIST") return null;
      try { if (Date.now() - statSync(lock).mtimeMs > 5000) { rmdirSync(lock); continue; } } catch { /* otro lo quitó */ }
      if (Date.now() > limite) return null;
      Atomics.wait(espera, 0, 0, 5 + Math.floor(Math.random() * 10));
    }
  }
  try { return fn(); } finally { try { rmdirSync(lock); } catch { /* nada */ } }
}

export function escribirEventos(eventos, dir, sesion, ahora = new Date()) {
  if (!eventos.length) return null;
  mkdirSync(dir, { recursive: true });
  return conCerrojo(dir, sesion, () => escribirEventosSinCerrojo(eventos, dir, sesion, ahora));
}

function escribirEventosSinCerrojo(eventos, dir, sesion, ahora) {
  const fichero = join(dir, `${sesion}.jsonl`);
  rotarSiToca(fichero, dir, sesion, ahora);
  const seg = eventos[0].hora.slice(0, 19);
  const cola = []; // líneas del final del fichero que son del mismo segundo
  let inicio = 0, prefijo = "";
  if (existsSync(fichero)) {
    const tam = statSync(fichero).size;
    inicio = tam;
    const fd = openSync(fichero, "r");
    try {
      const ini = Math.max(0, tam - 16384);
      const buf = Buffer.alloc(tam - ini);
      readSync(fd, buf, 0, buf.length, ini);
      let texto = buf.toString("latin1"); // 1 byte = 1 carácter: los desplazamientos son exactos
      let desde = ini;
      if (ini > 0) { const k = texto.indexOf("\n"); desde += k + 1; texto = texto.slice(k + 1); }
      if (texto.length && !texto.endsWith("\n")) prefijo = "\n"; // final sin salto: no se toca
      else {
        const lineas = texto.split("\n");
        lineas.pop();
        let pos = desde + texto.length;
        for (let k = lineas.length - 1; k >= 0; k--) {
          let o = null;
          try { o = sanearEvento(JSON.parse(lineas[k])); } catch { /* corrupta */ }
          if (!o || o.hora.slice(0, 19) !== seg) break;
          cola.unshift(o);
          pos -= lineas[k].length + 1;
        }
        if (cola.length) inicio = pos;
      }
    } finally { closeSync(fd); }
  }
  for (const nuevo of eventos) {
    const previo = cola.find((o) => clave(o) === clave(nuevo));
    if (previo) previo.n = (previo.n ?? 1) + (nuevo.n ?? 1);
    else cola.push({ ...nuevo });
  }
  const salida = prefijo + cola.map((o) => {
    const l = {};
    for (const c of CAMPOS_EVENTO) if (o[c] !== undefined) l[c] = o[c];
    if (l.n === 1 && l.tipo !== "tokens") delete l.n;
    return JSON.stringify(l);
  }).join("\n") + "\n";
  // 0.17.2: PRIMERO se escribe y DESPUÉS se recorta lo que sobre. Antes era al revés (recortar y escribir): si el
  // vigilante mataba al hijo entre las dos llamadas, se perdían las líneas de ese segundo que ya habían escrito otros.
  // Ahora un corte a medias deja, como mucho, la cola vieja o la nueva entera.
  const fd = openSync(fichero, existsSync(fichero) ? "r+" : "w");
  try {
    const escritos = writeSync(fd, salida, inicio, "latin1");
    if (process.env.WASSUP_TIMING_PRUEBA_MORIR_A_MEDIAS === "1") process.exit(0); // SOLO PRUEBAS: muere tras el primer paso
    if (fstatSync(fd).size > inicio + escritos) ftruncateSync(fd, inicio + escritos);
  } finally { closeSync(fd); }
  return fichero;
}

/** Eventos de esta entrada → fichero. Nunca lanza. */
export function registrarEventos(entrada, a, dir, ahora = new Date(), extra = {}) {
  try {
    const root = extra.root ?? a.root;
    if (!a.sesion || !RE_SESION.test(a.sesion)) return null;
    const sesion = a.sesion.toLowerCase();
    const estadoTok = join(dir, `${sesion}.tokens.estado`);
    let huellaPrevia;
    try { huellaPrevia = readFileSync(estadoTok, "utf8").trim(); } catch { /* primera vez */ }
    const opc = { huellaPrevia, root, conocidas: entrada?.tool_name === "SendMessage" ? sesionesConocidas(extra.latidos ?? join(dirname(dir), "latidos"), root) : undefined };
    const f = escribirEventos(construirEventos(entrada, sesion, ahora, opc), dir, sesion, ahora);
    if (f && opc.huellaNueva) { try { writeFileSync(estadoTok, opc.huellaNueva); } catch { /* nada */ } }
    return f;
  } catch { return null; }
}

/**
 * 0.17.3: carpetas EXPLÍCITAS, como el hook de la primera versión (14-10): `--dir <latidos>`, `--eventos <carpeta>`,
 * `--titulos <carpeta>`. Sin --eventos ni --titulos, las hermanas «eventos» y «titulos» de --dir. Con --dir no hace falta --root
 * (sin --root no se marcan los eventos «compartida», igual que entonces). Así se puede cambiar el fichero del hook sin tocar
 * la configuración de hooks de nadie.
 */
export function carpetasDe(a, root) {
  const dir = typeof a.dir === "string" && a.dir ? resolve(a.dir) : null;
  if (!root && !dir) return null;
  const base = dir ? { latidos: dir, eventos: join(dirname(dir), "eventos"), titulos: join(dirname(dir), "titulos") } : carpetas(root);
  return {
    latidos: base.latidos,
    eventos: typeof a.eventos === "string" && a.eventos ? resolve(a.eventos) : base.eventos,
    titulos: typeof a.titulos === "string" && a.titulos ? resolve(a.titulos) : base.titulos,
  };
}

export function ejecutar(argv, entradaStdin, ahora = new Date(), env = process.env) {
  const a = leerArgs(argv);
  const root = a.root || env.WASSUP_ROOT || null;
  const c = carpetasDe(a, root);
  if (!c) return null; // sin carpeta compartida ni --dir: no se escribe nada
  let entrada = {};
  try { entrada = JSON.parse(entradaStdin || "{}") || {}; } catch { /* sin evento */ }
  const evento = entrada.hook_event_name || "";
  registrarEventos(entrada, a, c.eventos, ahora, { root, latidos: c.latidos });
  const estado = ESTADO_POR_EVENTO[evento];
  if (!estado) return null;
  if (!tocaEscribir(evento, a.sesion, c.latidos, ahora.getTime())) return null;
  const l = construirLatido({ sesion: a.sesion, maquina: a.maquina, titulo: tituloDe(a.sesion, c.titulos, c.latidos), estado }, ahora);
  return escribirLatido(l, c.latidos);
}

/** ¿Se ha lanzado este fichero? Compara rutas reales: por una unión (junction) o un enlace simbólico también arranca. */
export function esPrincipal(url, argv1 = process.argv[1]) {
  if (!argv1) return false;
  const real = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };
  try { return real(fileURLToPath(url)) === real(argv1); } catch { return false; }
}

/* Entrada del programa. El trabajo va en un proceso hijo y el principal solo espera: si el disco o la ruta de red están caídos y
 * una llamada del sistema se queda bloqueada, el principal MATA al hijo y sale con 0 de todos modos.
 * 0.17.2: el vigilante va en DOS tiempos. El hijo avisa en cuanto arranca (un byte por su salida) y desde ese aviso
 * tiene 2 s de TRABAJO. El arranque no cuenta: con muchos hooks a la vez, en el Mac, un Node tarda hasta 2 s solo en
 * arrancar, y el vigilante de antes (2 s desde el padre) mataba hijos sanos antes de escribir. Si el aviso no llega en 10 s
 * (fallo al lanzar), también se sale. Un hilo (Worker) no sirve: process.exit espera a un hilo bloqueado en el disco. */
if (process.env.WASSUP_TIMING_HIJO === "1") {
  const retraso = Number(process.env.WASSUP_TIMING_PRUEBA_ARRANQUE_MS); // SOLO PRUEBAS: un arranque lento
  if (retraso > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, retraso);
  try { process.stdout.write("a"); } catch { /* sin padre que escuche */ }
  let entrada = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (d) => { entrada += d; });
  process.stdin.on("end", () => {
    try { ejecutar(process.argv.slice(2), entrada); } catch { /* nunca molesta a Claude Code */ }
    process.exit(0);
  });
} else if (esPrincipal(import.meta.url)) {
  principal(process.argv.slice(2));
}

/** El padre: lee el evento, lanza el hijo con «argv» y lo vigila. Exportado para que un envoltorio local (p. ej. con las carpetas
 *  por defecto de una instalación) lo use sin copiar este fichero: el hijo es SIEMPRE este fichero, con el argv que se le pase. */
export function principal(argv) {
  let entrada = "";
  let hijo;
  const salir = () => { try { hijo?.kill("SIGKILL"); } catch { /* ya ha terminado */ } process.exit(0); };
  let vigilante = setTimeout(salir, 10000); // hasta que el hijo diga que ha arrancado
  vigilante.unref();
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (d) => { entrada += d; });
  process.stdin.on("error", salir);
  process.stdin.on("end", () => {
    try {
      hijo = spawn(process.execPath, [fileURLToPath(import.meta.url), ...argv], { env: { ...process.env, WASSUP_TIMING_HIJO: "1" }, stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
      hijo.stdout.once("data", () => { clearTimeout(vigilante); vigilante = setTimeout(salir, 2000); vigilante.unref(); }); // 2 s de trabajo
      hijo.stdout.on("error", () => {});
      hijo.on("exit", salir);
      hijo.on("error", salir);
      hijo.stdin.on("error", () => {});
      hijo.stdin.end(entrada);
    } catch { salir(); }
  });
}
