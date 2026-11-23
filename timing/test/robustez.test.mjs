// Wassup Timing: el hook y el instalador con entradas rotas, por enlace, sin bash en el PATH, con tilde, BOM y CRLF.
// Todo con perfil FALSO (HOME/USERPROFILE/CLAUDE_CONFIG_DIR temporales) y datos inventados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync, symlinkSync, existsSync, statSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const TIMING = join(AQUI, "..");
const HOOK = join(TIMING, "latido-hook.mjs");
const INSTALAR = join(TIMING, "instalar-hooks.mjs");

const tmp = (n = "t") => mkdtempSync(join(tmpdir(), `timing-${n}-`));
const perfilFalso = () => { const h = tmp("perfil"); return { HOME: h, USERPROFILE: h, CLAUDE_CONFIG_DIR: join(h, ".claude"), PATH: process.env.PATH }; };
const correr = (script, args, input = "", env = perfilFalso(), cwd) => {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [script, ...args], { input, encoding: "utf8", env, cwd, maxBuffer: 1 << 26 });
  return { ...r, ms: Date.now() - t0 };
};
const lineas = (f) => readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));

const BASURA = [
  ["vacío", ""], ["null", "null"], ["lista", "[1,2]"], ["JSON cortado", '{"hook_event_name":"PostToolUse","tool_na'], ["basura", "\u0000\u0001 %%% }{ ñ"],
  ["1 MB", "x".repeat(1024 * 1024)], ["1 MB de JSON", JSON.stringify({ hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "y".repeat(1024 * 1024) } })],
  ["tool_input cadena", JSON.stringify({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: "texto suelto" })],
  ["número", "42"], ["cadena JSON", '"hola"'], ["tool_name raro", JSON.stringify({ hook_event_name: "PostToolUse", tool_name: { a: 1 }, tool_input: null })],
];

test("hook: con basura en la entrada sale 0, sin stdout ni stderr y en menos de 3 s", () => {
  const root = tmp("raiz");
  for (const [nombre, entrada] of BASURA) {
    const r = correr(HOOK, ["--root", root, "--sesion", "sesion-a", "--maquina", "PC"], entrada);
    assert.equal(r.status, 0, nombre);
    assert.equal(r.stdout, "", nombre);
    assert.equal(r.stderr, "", nombre);
    assert.ok(r.ms < 3000, `${nombre}: ${r.ms} ms`);
  }
  // argumentos rotos o ausentes: lo mismo
  for (const args of [[], ["--sesion"], ["--sesion", "con espacios y ñ", "--maquina", "PC", "--root", root], ["suelto"]]) {
    const r = correr(HOOK, args, JSON.stringify({ hook_event_name: "Stop" }));
    assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""], args.join(" "));
  }
});

test("hook: la carpeta compartida caída o inexistente no lo cuelga ni lo rompe", () => {
  const r = correr(HOOK, ["--root", join(tmp("x"), "no", "existe", "Z:"), "--sesion", "sesion-a", "--maquina", "PC"], JSON.stringify({ hook_event_name: "SessionStart" }));
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""]);
  assert.ok(r.ms < 3000);
  const sin = correr(HOOK, ["--sesion", "sesion-a", "--maquina", "PC"], JSON.stringify({ hook_event_name: "SessionStart" }), perfilFalso());
  assert.deepEqual([sin.status, sin.stdout, sin.stderr], [0, "", ""]);
});

test("hook: sin carpeta compartida no escribe nada, ni en el directorio actual ni en el perfil", () => {
  const cwd = tmp("cwd"); const env = perfilFalso();
  const r = correr(HOOK, ["--sesion", "sesion-a", "--maquina", "PC"], JSON.stringify({ hook_event_name: "SessionStart" }), env, cwd);
  assert.equal(r.status, 0);
  assert.deepEqual(readdirSync(cwd), []);
  assert.deepEqual(readdirSync(env.HOME), []);
});

test("hook: arranca y escribe por un enlace simbólico (o unión) a la carpeta, no sale 0 en silencio", (t) => {
  const d = tmp("enlace"); const enlace = join(d, "timing");
  try { symlinkSync(TIMING, enlace, process.platform === "win32" ? "junction" : "dir"); } catch { return t.skip("no se puede crear el enlace aquí"); }
  const root = tmp("raiz");
  const r = correr(join(enlace, "latido-hook.mjs"), ["--root", root, "--sesion", "sesion-a", "--maquina", "PC"], JSON.stringify({ hook_event_name: "SessionStart" }));
  assert.equal(r.status, 0);
  assert.ok(existsSync(join(root, "timing", "latidos", "sesion-a.json")), "el hook por enlace escribió el latido");
  const l = correr(join(enlace, "latido.mjs"), ["--root", root, "--sesion", "sesion-b", "--maquina", "PC", "--titulo", "Prueba", "--estado", "en_curso"], "");
  assert.equal(l.status, 0, l.stderr);
  assert.ok(existsSync(join(root, "timing", "latidos", "sesion-b.json")));
  const proy = tmp("proy");
  const i = correr(join(enlace, "instalar-hooks.mjs"), ["--sesion", "sesion-a", "--maquina", "PC", "--proyecto", proy, "--root", root]);
  assert.equal(i.status, 0, i.stderr);
  assert.ok(existsSync(join(proy, ".claude", "settings.local.json")));
});

test("sin bash en el PATH: hook e instalador funcionan solo con node, y las órdenes no usan bash", () => {
  const vacio = tmp("path");
  const env = { ...perfilFalso(), PATH: vacio }; // ni siquiera node: se llama por ruta absoluta
  const root = tmp("raiz"); const proy = tmp("proy");
  const h = correr(HOOK, ["--root", root, "--sesion", "sesion-a", "--maquina", "PC"], JSON.stringify({ hook_event_name: "Stop" }), env);
  assert.equal(h.status, 0);
  assert.equal(JSON.parse(readFileSync(join(root, "timing", "latidos", "sesion-a.json"), "utf8")).estado, "esperando_titular");
  const i = correr(INSTALAR, ["--sesion", "sesion-a", "--maquina", "PC", "--proyecto", proy, "--root", root], "", env);
  assert.equal(i.status, 0, i.stderr);
  const hooks = JSON.parse(readFileSync(join(proy, ".claude", "settings.local.json"), "utf8")).hooks;
  for (const grupos of Object.values(hooks)) for (const g of grupos) for (const h2 of g.hooks) {
    assert.match(h2.command, /^node "[^"]+latido-hook\.mjs" --root "[^"]+" --sesion \S+ --maquina "[^"]+"$/);
    assert.ok(!/\bbash\b|\.sh\b|\bsh -c\b/.test(h2.command));
  }
});

test("tilde, espacios, BOM y CRLF: la ruta «mamá x» y un settings.local.json con BOM y CRLF se conservan", () => {
  const casa = join(tmp("casa"), "mamá x"); const proy = join(casa, "proyecto ñ"); mkdirSync(join(proy, ".claude"), { recursive: true });
  const root = join(casa, "compartida ñ");
  const previo = { statusLine: { type: "command", command: "mi-barra" }, hooks: { Stop: [{ hooks: [{ type: "command", command: "otro-hook" }] }] }, permissions: { allow: ["Bash(ls)"] } };
  const aj = join(proy, ".claude", "settings.local.json");
  const crlf = "\uFEFF" + JSON.stringify(previo, null, 2).replace(/\n/g, "\r\n");
  writeFileSync(aj, crlf);
  const i = correr(INSTALAR, ["--sesion", "sesion-a", "--maquina", "PC", "--proyecto", proy, "--root", root]);
  assert.equal(i.status, 0, i.stderr);
  const s = JSON.parse(readFileSync(aj, "utf8"));
  assert.deepEqual(s.statusLine, previo.statusLine);
  assert.deepEqual(s.permissions, previo.permissions);
  assert.ok(s.hooks.Stop.some((g) => g.hooks.some((h) => h.command === "otro-hook")), "el hook ajeno sigue");
  assert.equal(s.hooks.Stop.length, 2);
  // la orden instalada funciona tal cual con esa ruta
  const cmd = s.hooks.SessionStart[0].hooks[0].command;
  assert.match(cmd, /^node "/);
  const m = /--root "([^"]+)" --sesion (\S+) --maquina "([^"]+)"/.exec(cmd);
  assert.ok(m && m[1].endsWith("compartida ñ"));
  const h = correr(HOOK, ["--root", m[1], "--sesion", m[2], "--maquina", m[3]], JSON.stringify({ hook_event_name: "SessionStart" }));
  assert.equal(h.status, 0);
  assert.ok(existsSync(join(root, "timing", "latidos", "sesion-a.json")));
  // copia previa con el contenido original (BOM incluido)
  assert.equal(readFileSync(aj + ".antes-latido", "utf8"), crlf);
});

test("instalador: sin --root se niega (distinto de 0, uso claro) y no crea nada; con ruta relativa también", () => {
  const cwd = tmp("cwd"); const proy = tmp("proy"); const env = perfilFalso();
  const r = correr(INSTALAR, ["--sesion", "sesion-a", "--maquina", "PC", "--proyecto", proy], "", env, cwd);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /--root/);
  assert.deepEqual(readdirSync(cwd), [], "nada en el directorio actual");
  assert.deepEqual(readdirSync(proy), [], "nada en el proyecto");
  assert.deepEqual(readdirSync(env.HOME), [], "nada en el perfil");
  const rel = correr(INSTALAR, ["--sesion", "sesion-a", "--maquina", "PC", "--proyecto", proy, "--root", "carpeta/relativa"], "", env, cwd);
  assert.notEqual(rel.status, 0);
  assert.match(rel.stderr, /absoluta/);
  assert.deepEqual(readdirSync(cwd), []);
  const mal = correr(INSTALAR, ["--sesion", "sesion-a", "--maquina", 'PC"; borrar', "--proyecto", proy, "--root", cwd]);
  assert.notEqual(mal.status, 0);
  const sinArgs = correr(INSTALAR, []);
  assert.notEqual(sinArgs.status, 0);
});

test("instalador: idempotente (2 veces, 0 duplicados), 8 eventos, copia previa intacta, --quitar la devuelve", () => {
  const proy = tmp("proy"); const root = tmp("raiz"); mkdirSync(join(proy, ".claude"));
  const aj = join(proy, ".claude", "settings.local.json");
  const original = JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: "ajeno" }] }] }, otra: 1 }, null, 2) + "\n";
  writeFileSync(aj, original);
  const args = ["--sesion", "sesion-a", "--maquina", "PC", "--proyecto", proy, "--root", root];
  assert.equal(correr(INSTALAR, args).status, 0);
  const uno = readFileSync(aj, "utf8");
  const dos = correr(INSTALAR, args);
  assert.equal(dos.status, 0);
  assert.match(dos.stdout, /ya estaban todos/);
  assert.match(dos.stdout, /no se ha cambiado/);
  assert.equal(readFileSync(aj, "utf8"), uno);
  const s = JSON.parse(uno);
  assert.deepEqual(Object.keys(s.hooks).sort(), ["Notification", "PostToolUse", "SessionEnd", "SessionStart", "Stop", "SubagentStart", "SubagentStop", "UserPromptSubmit"]);
  for (const [ev, grupos] of Object.entries(s.hooks)) assert.equal(grupos.flatMap((g) => g.hooks).filter((h) => h.command.includes("latido-hook.mjs")).length, 1, ev);
  assert.equal(readFileSync(aj + ".antes-latido", "utf8"), original);
  assert.equal(correr(INSTALAR, [...args, "--quitar"]).status, 0);
  assert.equal(readFileSync(aj, "utf8"), original);
  // quitar sin copia previa: no falla ni inventa nada
  const otro = tmp("proy2");
  const q = correr(INSTALAR, ["--sesion", "sesion-a", "--maquina", "PC", "--proyecto", otro, "--quitar"]);
  assert.equal(q.status, 0);
  assert.deepEqual(readdirSync(otro), []);
});

test("instalador: un settings.local.json roto o que no es un objeto no se toca", () => {
  for (const malo of ["{ roto", "[1,2]", "null"]) {
    const proy = tmp("proy"); mkdirSync(join(proy, ".claude")); const aj = join(proy, ".claude", "settings.local.json");
    writeFileSync(aj, malo);
    const r = correr(INSTALAR, ["--sesion", "sesion-a", "--maquina", "PC", "--proyecto", proy, "--root", tmp("raiz")]);
    assert.notEqual(r.status, 0, malo);
    assert.equal(readFileSync(aj, "utf8"), malo);
  }
});

test("privacidad: ningún marcador falso llega a latidos/, eventos/, titulos/ ni a la salida del hook", () => {
  const root = tmp("raiz"); const titulos = join(root, "timing", "titulos"); mkdirSync(titulos, { recursive: true });
  const M = ["MARCADOR-xyz", "C:\\Users\\niño\\x", "/Users/x/y", "Z:\\RELEVOS\\n", "a@b.es", "600123456", "Cliente Ejemplo SL", "bridge:session_01AbCdEfGh", "11111111-2222-3333-4444-555555555555"];
  writeFileSync(join(titulos, "sesion-a.txt"), 'Tarea de a@b.es 600123456 "comillas"\nsegunda línea MARCADOR-xyz\n');
  const campos = { message: M[0] + M[3], summary: M.join(" "), to: M[7], prompt: M.join(" "), cwd: M[1], file_path: M[2], command: M.join(" "), session_id: M[8], agent_id: M[8] };
  const entradas = [
    { hook_event_name: "SessionStart", ...campos }, { hook_event_name: "UserPromptSubmit", ...campos },
    { hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: campos, ...campos }, { hook_event_name: "PostToolUse", tool_name: "SendMessage", tool_input: campos, ...campos },
    { hook_event_name: "PostToolUse", tool_name: "Cliente Ejemplo SL", tool_input: campos }, { hook_event_name: "SubagentStart", agent_type: "Cliente Ejemplo SL", ...campos },
    { hook_event_name: "Notification", ...campos }, { hook_event_name: "Stop", ...campos }, { hook_event_name: "SessionEnd", ...campos },
  ];
  let salida = "";
  for (const e of entradas) { const r = correr(HOOK, ["--root", root, "--sesion", "sesion-a", "--maquina", "PC"], JSON.stringify(e)); salida += r.stdout + r.stderr; assert.equal(r.status, 0); }
  const todos = (d) => readdirSync(d).flatMap((n) => { const f = join(d, n); return statSync(f).isDirectory() ? todos(f) : [f]; });
  let texto = salida;
  for (const f of todos(join(root, "timing"))) if (!f.includes(`${"titulos"}`)) texto += readFileSync(f, "utf8"); // titulos/ lo escribe la persona; el hook solo lo lee
  for (const q of ["MARCADOR-xyz", "Users", "RELEVOS", "a@b.es", "600123456", "Ejemplo", "bridge", "session_", "11111111", "Cliente", "mamá"]) assert.ok(!texto.toLowerCase().includes(q.toLowerCase()), `fuga: ${q}`);
  // el latido: lista blanca estricta
  const l = JSON.parse(readFileSync(join(root, "timing", "latidos", "sesion-a.json"), "utf8"));
  assert.deepEqual(Object.keys(l).sort(), ["estado", "hora", "maquina", "sesion", "titulo"]);
  assert.ok(l.titulo.length <= 120 && !l.titulo.includes('"') && /\[oculto\]/.test(l.titulo));
  assert.ok(!l.titulo.includes("a@b.es") && !l.titulo.includes("600123456"));
  assert.match(l.hora, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/);
  // eventos: lista blanca
  for (const e of lineas(join(root, "timing", "eventos", "sesion-a.jsonl"))) {
    for (const k of Object.keys(e)) assert.ok(["hora", "sesion", "tipo", "n", "nombre", "ext", "sub", "a", "op"].includes(k), k);
    if (e.nombre) assert.match(e.nombre, /^[A-Za-z0-9_:.-]{1,40}$/);
    if (e.sub) assert.match(e.sub, /^[0-9a-f]{6}$/);
  }
});

test("sin red ni ejecución de texto: los programas de Timing no hablan con nadie ni usan eval", () => {
  for (const f of ["latido-hook.mjs", "latido.mjs", "instalar-hooks.mjs"]) {
    const c = readFileSync(join(TIMING, f), "utf8");
    assert.ok(!/(?<![.\w])exec(Sync|File|FileSync)?\(|shell:\s*true/.test(c), f + ": sin shell");
    assert.ok((c.match(/spawn\(/g) ?? []).length === (f === "latido-hook.mjs" ? 1 : 0) && (f !== "latido-hook.mjs" || /spawn\(process\.execPath, \[/.test(c)), f + ": solo se lanza node con argumentos en array");
    assert.ok(!/https?:\/\/|fetch\(|node:(net|http|https|dgram|tls)|\beval\(|new Function/.test(c), f);
  }
});

test("concurrencia: varios hooks a la vez dejan líneas JSON completas y ningún .tmp suelto", async () => {
  const root = tmp("raiz");
  const lanzar = (i) => new Promise((ok) => {
    const p = spawn(process.execPath, [HOOK, "--root", root, "--sesion", "sesion-a", "--maquina", "PC"], { stdio: ["pipe", "ignore", "ignore"] });
    p.on("close", ok);
    p.stdin.end(JSON.stringify({ hook_event_name: "PostToolUse", tool_name: i % 2 ? "Read" : "Grep" }));
  });
  const codigos = await Promise.all(Array.from({ length: 8 }, (_, i) => lanzar(i)));
  assert.ok(codigos.every((c) => c === 0));
  const ls = lineas(join(root, "timing", "eventos", "sesion-a.jsonl")); // si una línea estuviera cortada, JSON.parse lanzaría
  assert.ok(ls.length >= 1);
  assert.equal(JSON.parse(readFileSync(join(root, "timing", "latidos", "sesion-a.json"), "utf8")).sesion, "sesion-a");
  assert.deepEqual(readdirSync(join(root, "timing", "latidos")).filter((n) => n.endsWith(".tmp")), []);
});

test("MEDIA-b: 40 hooks a la vez no corrompen el .jsonl (cada línea es JSON) ni dejan cerrojos", async () => {
  const root = tmp("raiz");
  const lanzar = (i) => new Promise((ok) => {
    const p = spawn(process.execPath, [HOOK, "--root", root, "--sesion", "sesion-a", "--maquina", "PC"], { stdio: ["pipe", "ignore", "ignore"] });
    p.on("close", ok);
    p.stdin.end(JSON.stringify({ hook_event_name: "PostToolUse", tool_name: ["Read", "Grep", "Glob", "Edit"][i % 4], tool_input: { file_path: `/x/${i}.md` } }));
  });
  const codigos = await Promise.all(Array.from({ length: 40 }, (_, i) => lanzar(i)));
  assert.ok(codigos.every((c) => c === 0));
  const crudo = readFileSync(join(root, "timing", "eventos", "sesion-a.jsonl"), "utf8");
  assert.ok(crudo.endsWith("\n"));
  const ls = crudo.split("\n").filter(Boolean).map((l) => JSON.parse(l)); // lanza si una línea está rota
  const herramientas = ls.filter((l) => l.tipo === "herramienta").reduce((n, l) => n + (l.n ?? 1), 0);
  assert.equal(herramientas, 40, "no se pierde ninguno");
  assert.deepEqual(readdirSync(join(root, "timing", "eventos")).filter((n) => n.endsWith(".lock")), []);
});

test("MEDIA-c: --quitar quita solo nuestros hooks y respeta lo que el usuario cambió después", () => {
  const proy = tmp("proy"); const root = tmp("raiz"); mkdirSync(join(proy, ".claude"));
  const aj = join(proy, ".claude", "settings.local.json");
  writeFileSync(aj, JSON.stringify({ permissions: { allow: ["Bash(ls)"] } }));
  const args = ["--sesion", "sesion-a", "--maquina", "PC", "--proyecto", proy, "--root", root];
  assert.equal(correr(INSTALAR, args).status, 0);
  const s = JSON.parse(readFileSync(aj, "utf8"));
  s.permissions.allow.push("Bash(pwd)"); // cambio posterior del usuario
  s.hooks.Stop.push({ hooks: [{ type: "command", command: "mi-hook-nuevo" }] });
  s.env = { A: "1" };
  writeFileSync(aj, "﻿" + JSON.stringify(s, null, 2)); // y con BOM
  const q = correr(INSTALAR, [...args, "--quitar"]);
  assert.equal(q.status, 0, q.stderr);
  const f = JSON.parse(readFileSync(aj, "utf8"));
  assert.deepEqual(f, { permissions: { allow: ["Bash(ls)", "Bash(pwd)"] }, hooks: { Stop: [{ hooks: [{ type: "command", command: "mi-hook-nuevo" }] }] }, env: { A: "1" } });
  assert.ok(!readFileSync(aj, "utf8").startsWith("﻿"), "se escribe sin BOM");
});

test("MEDIA-d: si el disco o la ruta de red se quedan colgados, el hook sale 0 en menos de 3 s", (t) => {
  const root = tmp("raiz"); const titulos = join(root, "timing", "titulos"); mkdirSync(titulos, { recursive: true });
  // En Windows, el mkfifo de Git Bash no da un FIFO que bloquee (QA de la 0.16): allí no se prueba.
  if (process.platform === "win32") return t.skip("sin FIFO de verdad en Windows");
  const mk = spawnSync("mkfifo", [join(titulos, "sesion-a.txt")]); // una lectura de este fichero se queda bloqueada para siempre
  if (mk.status !== 0) return t.skip("sin mkfifo en este sistema");
  const r = correr(HOOK, ["--root", root, "--sesion", "sesion-a", "--maquina", "PC"], JSON.stringify({ hook_event_name: "SessionStart" }));
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""]);
  assert.ok(r.ms < 3000, `${r.ms} ms`);
  assert.ok(r.ms >= 1500, "esperó al vigilante, no salió antes de tiempo por otra causa");
});

test("MEDIA-e: settings.local.json con BOM se lee y se escribe sin corromper", () => {
  const proy = tmp("proy"); mkdirSync(join(proy, ".claude")); const aj = join(proy, ".claude", "settings.local.json");
  writeFileSync(aj, "﻿{\r\n  \"env\": { \"A\": \"1\" }\r\n}\r\n");
  const r = correr(INSTALAR, ["--sesion", "sesion-a", "--maquina", "PC", "--proyecto", proy, "--root", tmp("raiz")]);
  assert.equal(r.status, 0, r.stderr);
  const txt = readFileSync(aj, "utf8");
  assert.ok(!txt.startsWith("﻿"));
  assert.deepEqual(JSON.parse(txt).env, { A: "1" });
});

// ---- 0.17.2: pérdidas de MEDIA-b en el Mac. Diagnóstico medido: el vigilante de 2 s contaba el ARRANQUE del hijo
// (con muchos hooks a la vez, un Node tarda hasta 2 s en arrancar) y mataba hijos sanos antes de escribir; y un SIGKILL entre
// ftruncate y write borraba líneas que ya habían escrito otros.

test("0.17.2: un hijo que tarda en ARRANCAR (2,5 s) escribe igual: el vigilante cuenta el trabajo, no el arranque", () => {
  const root = tmp("raiz");
  const env = { ...perfilFalso(), WASSUP_TIMING_PRUEBA_ARRANQUE_MS: "2500" };
  const r = correr(HOOK, ["--root", root, "--sesion", "sesion-a", "--maquina", "PC"], JSON.stringify({ hook_event_name: "PostToolUse", tool_name: "Read", tool_input: { file_path: "/x/a.md" } }), env);
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""]);
  assert.ok(r.ms >= 2500, `${r.ms} ms: esperó al hijo lento`);
  const f = join(root, "timing", "eventos", "sesion-a.jsonl");
  assert.ok(existsSync(f), "con el vigilante de antes (2 s desde el padre) el hijo moría sin escribir");
  assert.equal(lineas(f).filter((l) => l.tipo === "herramienta").length, 1);
});

test("0.17.2: un escritor que muere a media reescritura no borra las líneas que otros ya escribieron en ese segundo", () => {
  const d = tmp("eventos");
  // Dos procesos aparte, en el MISMO segundo: el primero escribe «Read»; el segundo agrupa y muere tras el primer paso de su reescritura.
  const guion = (morir, herramienta) => `
    import { construirEventos, escribirEventos } from ${JSON.stringify(HOOK.startsWith("/") ? "file://" + HOOK : "file:///" + HOOK.replace(/\\\\/g, "/"))};
    const ahora = new Date(${JSON.stringify(new Date().toISOString().slice(0, 10) + "T10:00:00.300Z")}); // HOY (UTC): rotarSiToca rota si el fichero es de otro día
    const ev = construirEventos({ hook_event_name: "PostToolUse", tool_name: "${herramienta}", tool_input: { file_path: "/x/a.md" } }, "sesion-a", ahora);
    escribirEventos(ev, ${JSON.stringify(d)}, "sesion-a", ahora);`;
  const uno = spawnSync(process.execPath, ["--input-type=module", "-e", guion(false, "Read")], { encoding: "utf8" });
  assert.equal(uno.status, 0, uno.stderr);
  const dos = spawnSync(process.execPath, ["--input-type=module", "-e", guion(true, "Grep")], { encoding: "utf8", env: { ...process.env, WASSUP_TIMING_PRUEBA_MORIR_A_MEDIAS: "1" } });
  assert.equal(dos.status, 0, dos.stderr);
  const l = lineas(join(d, "sesion-a.jsonl"));
  const nombres = l.filter((x) => x.tipo === "herramienta").map((x) => x.nombre).sort();
  assert.deepEqual(nombres, ["Grep", "Read"], "la línea «Read» del otro proceso sigue (antes: recortar primero la borraba)");
  // Morir dentro de la sección crítica deja el cerrojo (como un SIGKILL de verdad): pasados 5 s se da por abandonado y el siguiente escribe.
  assert.deepEqual(readdirSync(d).filter((n) => n.endsWith(".lock")), ["sesion-a.lock"]);
  utimesSync(join(d, "sesion-a.lock"), new Date(Date.now() - 6000), new Date(Date.now() - 6000));
  const tres = spawnSync(process.execPath, ["--input-type=module", "-e", guion(false, "Glob")], { encoding: "utf8" });
  assert.equal(tres.status, 0, tres.stderr);
  assert.deepEqual(lineas(join(d, "sesion-a.jsonl")).filter((x) => x.tipo === "herramienta").map((x) => x.nombre).sort(), ["Glob", "Grep", "Read"]);
  assert.deepEqual(readdirSync(d).filter((n) => n.endsWith(".lock")), [], "el cerrojo abandonado se quita");
});

// ---- 0.17.3: carpetas explícitas (--dir/--eventos/--titulos, la interfaz del hook del 14-10) y principal(argv) para envoltorios.
test("0.17.3: con --dir (y --eventos/--titulos) escribe donde se le dice, sin --root, como el hook de la primera versión", () => {
  const base = tmp("compat"); const lat = join(base, "TIMING", "latidos"); const ev = join(base, "otra", "eventos"); const tit = join(base, "TIMING", "titulos");
  mkdirSync(tit, { recursive: true }); writeFileSync(join(tit, "sesion-a.txt"), "Tarea de prueba\n");
  const env = { ...perfilFalso() }; delete env.WASSUP_ROOT;
  const r = correr(HOOK, ["--sesion", "sesion-a", "--maquina", "Mac", "--dir", lat, "--titulos", tit, "--eventos", ev], JSON.stringify({ hook_event_name: "PostToolUse", tool_name: "Read", tool_input: { file_path: "/x/a.md" } }), env);
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""]);
  assert.equal(JSON.parse(readFileSync(join(lat, "sesion-a.json"), "utf8")).titulo, "Tarea de prueba");
  assert.equal(lineas(join(ev, "sesion-a.jsonl"))[0].nombre, "Read");
  // Sin --eventos ni --titulos: las hermanas de --dir
  const base2 = tmp("compat2"); const lat2 = join(base2, "TIMING", "latidos");
  correr(HOOK, ["--sesion", "sesion-b", "--maquina", "Mac", "--dir", lat2], JSON.stringify({ hook_event_name: "PostToolUse", tool_name: "Grep", tool_input: {} }), env);
  assert.equal(lineas(join(base2, "TIMING", "eventos", "sesion-b.jsonl"))[0].nombre, "Grep");
  // Ni --root ni --dir: no escribe nada (como antes)
  const vacio = tmp("vacio");
  const r3 = correr(HOOK, ["--sesion", "sesion-c", "--maquina", "Mac"], JSON.stringify({ hook_event_name: "SessionStart" }), { ...env }, vacio);
  assert.equal(r3.status, 0);
  assert.deepEqual(readdirSync(vacio), []);
});

test("0.17.3: un envoltorio que llama a principal(argv) con sus carpetas por defecto escribe igual (el hijo es el hook, con ese argv)", () => {
  const base = tmp("envoltorio"); const lat = join(base, "T", "latidos");
  const env = tmp("guion"); const guion = join(env, "envoltorio.mjs");
  writeFileSync(guion, `import { principal } from ${JSON.stringify("file://" + HOOK.replace(/\\\\/g, "/"))};\nconst argv = process.argv.slice(2);\nif (!argv.includes("--dir")) argv.push("--dir", ${JSON.stringify(lat)});\nprincipal(argv);\n`);
  const r = correr(guion, ["--sesion", "sesion-a", "--maquina", "PC"], JSON.stringify({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: "/x/a.ts" } }));
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""]);
  assert.equal(lineas(join(base, "T", "eventos", "sesion-a.jsonl"))[0].nombre, "Edit");
  assert.ok(existsSync(join(lat, "sesion-a.json")));
});
