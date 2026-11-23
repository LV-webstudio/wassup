// Instala (o quita) los hooks del latido y de los eventos de Wassup Timing en la configuración LOCAL de un proyecto de Claude Code.
// Lo lanza el titular desde fuera de la sesión (una sesión no puede tocar su propia configuración).
//   node <bin>/instalar-hooks.mjs --sesion mi-sesion --maquina PC --proyecto /ruta/al/proyecto --root /ruta/compartida
//   node <bin>/instalar-hooks.mjs --sesion mi-sesion --maquina PC --proyecto ... --quitar   → quita solo nuestros hooks (no pisa lo que hayas cambiado)
// Desactivado por defecto: nada se instala hasta que el titular lanza este programa a mano.
// - Copia previa: <proyecto>/.claude/settings.local.json.antes-latido (solo la primera vez).
// - Idempotente: si un evento ya tiene el hook de latido-hook.mjs, no lo duplica.
// - La carpeta compartida es OBLIGATORIA: sale de --root o de la variable de entorno WASSUP_ROOT (ruta ABSOLUTA).
//   Sin ninguna de las dos, o con una ruta relativa, se niega con salida 1 y no escribe nada.
//   Dentro se usan <compartida>/timing/{latidos,eventos,titulos}.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const EVENTOS = ["SessionStart", "UserPromptSubmit", "PostToolUse", "Stop", "Notification", "SessionEnd", "SubagentStart", "SubagentStop"];

function args(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--quitar") { a.quitar = true; continue; }
    if (argv[i].startsWith("--") && argv[i + 1] !== undefined) { a[argv[i].slice(2)] = argv[++i]; continue; }
    throw new Error(`argumento inesperado: ${argv[i]}`);
  }
  return a;
}

try {
  const a = args(process.argv.slice(2));
  for (const k of ["sesion", "maquina", "proyecto"]) if (!a[k]) throw new Error(`falta --${k}`);
  const rootBruto = a.root || process.env.WASSUP_ROOT;
  if (!a.quitar && !rootBruto) throw new Error("falta --root <carpeta compartida> (o la variable WASSUP_ROOT): sin ella no se instala nada");
  if (rootBruto && !/^([A-Za-z]:[\\/]|[\\/])/.test(rootBruto)) throw new Error("--root debe ser una ruta absoluta (p. ej. /mnt/compartida o D:\\compartida)");
  if (!/^[^"\r\n\\$`]{1,60}$/.test(a.maquina)) throw new Error("--maquina: texto corto sin comillas ni barras");
  if (!/^[a-z0-9_-]{1,30}$/i.test(a.sesion)) throw new Error("--sesion: solo letras, números o guion");
  if (!existsSync(a.proyecto)) throw new Error(`no existe la carpeta del proyecto: ${a.proyecto}`);

  const bin = dirname(fileURLToPath(import.meta.url));
  const raiz = rootBruto ? resolve(rootBruto).replace(/\\/g, "/") : "";
  const hook = join(bin, "latido-hook.mjs").replace(/\\/g, "/");
  const cmd = `node "${hook}" --root "${raiz}" --sesion ${a.sesion} --maquina "${a.maquina}"`;

  const dirClaude = join(a.proyecto, ".claude");
  const ajustes = join(dirClaude, "settings.local.json");
  const copia = ajustes + ".antes-latido";

  if (a.quitar) {
    // Se quitan SOLO nuestras entradas de la configuración de ahora: lo que el usuario haya cambiado después se queda.
    if (!existsSync(ajustes)) { console.log("No hay configuración local: nada que quitar."); process.exit(0); }
    const act = JSON.parse(readFileSync(ajustes, "utf8").replace(/^\uFEFF/, ""));
    if (!act || typeof act !== "object" || Array.isArray(act)) throw new Error("settings.local.json no es un objeto JSON: no se toca");
    let quitados = 0;
    for (const ev of Object.keys(act.hooks ?? {})) {
      if (!Array.isArray(act.hooks[ev])) continue;
      act.hooks[ev] = act.hooks[ev].map((g) => {
        const hs = Array.isArray(g?.hooks) ? g.hooks.filter((h) => !(typeof h?.command === "string" && h.command.includes("latido-hook.mjs"))) : g?.hooks;
        if (Array.isArray(g?.hooks)) quitados += g.hooks.length - hs.length;
        return Array.isArray(g?.hooks) ? { ...g, hooks: hs } : g;
      }).filter((g) => !Array.isArray(g?.hooks) || g.hooks.length > 0);
      if (act.hooks[ev].length === 0) delete act.hooks[ev];
    }
    if (act.hooks && Object.keys(act.hooks).length === 0) delete act.hooks;
    writeFileSync(ajustes, JSON.stringify(act, null, 2) + "\n");
    console.log(`Hooks QUITADOS (${quitados} entradas); lo demás de ${ajustes} no se ha tocado. La copia previa sigue en ${copia}.`);
    process.exit(0);
  }

  mkdirSync(dirClaude, { recursive: true });
  const s = existsSync(ajustes) ? JSON.parse(readFileSync(ajustes, "utf8").replace(/^\uFEFF/, "")) : {}; // con BOM también
  if (!s || typeof s !== "object" || Array.isArray(s)) throw new Error("settings.local.json no es un objeto JSON: no se toca");
  const copiaNueva = !existsSync(copia);
  if (copiaNueva) writeFileSync(copia, existsSync(ajustes) ? readFileSync(ajustes) : "{}\n");
  s.hooks ??= {};
  const puestos = [];
  for (const ev of EVENTOS) {
    const lista = (s.hooks[ev] ??= []);
    const ya = lista.some((g) => (g.hooks ?? []).some((h) => typeof h.command === "string" && h.command.includes("latido-hook.mjs")));
    if (!ya) { lista.push({ ...(ev === "PostToolUse" ? { matcher: "*" } : {}), hooks: [{ type: "command", command: cmd, timeout: 5 }] }); puestos.push(ev); }
  }
  writeFileSync(ajustes, JSON.stringify(s, null, 2) + "\n");
  mkdirSync(join(raiz, "timing", "titulos"), { recursive: true });
  console.log(`Hooks de ${a.sesion} en ${ajustes}: ${puestos.length ? "añadidos " + puestos.join(", ") : "ya estaban todos"}.`);
  console.log(`Copia previa (${copiaNueva ? "creada ahora" : "la de la primera instalación, no se ha cambiado"}): ${copia}. Para quitarlos, lo mismo con --quitar. Comprobar: ${raiz}/timing/latidos/${a.sesion}.json tras usar una herramienta.`);
} catch (e) {
  console.error("instalar-hooks:", e.message);
  process.exit(1);
}
