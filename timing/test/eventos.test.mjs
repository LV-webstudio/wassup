import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, existsSync, utimesSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HOOK = fileURLToPath(new URL("../latido-hook.mjs", import.meta.url));
import { construirEventos, escribirEventos, ejecutar, registrarEventos, sanearEvento, nombreHerramienta, extensionDe, MAX_BYTES } from "../latido-hook.mjs";

const tmp = () => mkdtempSync(join(tmpdir(), "eventos-"));
const B = Math.floor(Date.now() / 1000) * 1000; // inicio de segundo real: la rotación por día compara con la fecha del fichero
const T0 = new Date(B + 250);
const iso = (ms) => new Date(ms).toISOString();
const lineas = (f) => readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));

// Datos que NUNCA deben aparecer en un evento.
const SECRETOS = ["C:\\Clientes\\Perez Lopez\\contrato-secreto.docx", "/home/ana/clave-privada.pem", "https://banco.example.com/tok?x=1", "rm -rf /clientes", "612345678", "ana@ejemplo.com", "hola Marta, la hipoteca", "destinatario-secreto"];
const sinSecretos = (texto) => { for (const s of SECRETOS) assert.ok(!texto.includes(s), `se coló: ${s}`); for (const s of ["contrato-secreto", "clave-privada", "banco.example", "hipoteca", "Perez", "http"]) assert.ok(!texto.includes(s), `se coló: ${s}`); };

test("PostToolUse: herramienta con el nombre de la herramienta y nada más", () => {
  const ev = construirEventos({ hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "rm -rf /clientes" }, tool_response: { stdout: "612345678" } }, "mi-sesion", T0);
  assert.deepEqual(ev, [{ hora: iso(B + 250), sesion: "mi-sesion", tipo: "herramienta", nombre: "Bash" }]);
});

test("Edit/Write/NotebookEdit dan además «edicion» con solo la extensión", () => {
  for (const [t, ruta, ext] of [["Edit", "C:\\Clientes\\Perez Lopez\\contrato-secreto.docx", "docx"], ["Write", "/home/ana/clave-privada.PEM", "pem"], ["NotebookEdit", "/x/y/nota.ipynb", "ipynb"]]) {
    const campo = t === "NotebookEdit" ? { notebook_path: ruta } : { file_path: ruta };
    const ev = construirEventos({ hook_event_name: "PostToolUse", tool_name: t, tool_input: { ...campo, new_string: "hola Marta, la hipoteca" } }, "s", T0);
    assert.deepEqual(ev.map((e) => e.tipo), ["herramienta", "edicion"]);
    assert.equal(ev[1].ext, ext);
    sinSecretos(JSON.stringify(ev));
  }
  // sin extensión (o rara): se omite el campo
  assert.equal(construirEventos({ hook_event_name: "PostToolUse", tool_name: "Write", tool_input: { file_path: "/x/Makefile" } }, "s", T0)[1].ext, undefined);
  assert.equal(extensionDe("/x/.env"), undefined);
  assert.equal(extensionDe("/x/a.extension-muy-larga"), undefined);
});

test("WebSearch/WebFetch dan consulta_web sin URL y SendMessage da mensaje_sesion sin destinatario ni texto", () => {
  const w = construirEventos({ hook_event_name: "PostToolUse", tool_name: "WebFetch", tool_input: { url: "https://banco.example.com/tok?x=1", prompt: "hola Marta, la hipoteca" } }, "s", T0);
  assert.deepEqual(w.map((e) => e.tipo), ["herramienta", "consulta_web"]);
  const m = construirEventos({ hook_event_name: "PostToolUse", tool_name: "SendMessage", tool_input: { to: "destinatario-secreto", message: "hola Marta, la hipoteca" } }, "s", T0);
  assert.deepEqual(m.map((e) => e.tipo), ["herramienta", "mensaje_sesion"]);
  sinSecretos(JSON.stringify([w, m]));
});

test("herramientas MCP se acortan a MCP:<servidor>; nombres raros pasan a «otra»", () => {
  assert.equal(nombreHerramienta("mcp__claude_ai_Gmail__send_message"), "MCP:claude_ai_Gmail");
  assert.equal(nombreHerramienta("mcp__"), "MCP");
  assert.equal(nombreHerramienta("Grep"), "Grep");
  assert.equal(nombreHerramienta("raro con espacios y ana@ejemplo.com"), "otra");
  assert.equal(nombreHerramienta(42), "otra");
});

test("subagente_inicio/fin con el tipo de agente si viene, sin él si no, y nunca texto libre", () => {
  const a = construirEventos({ hook_event_name: "SubagentStart", agent_type: "Explore", prompt: "hola Marta, la hipoteca" }, "s", T0);
  assert.deepEqual(a.map((e) => [e.tipo, e.nombre]), [["subagente_inicio", "Explore"]]);
  const b = construirEventos({ hook_event_name: "SubagentStop", subagent_type: "ecc:code-reviewer" }, "s", T0);
  assert.deepEqual(b.map((e) => [e.tipo, e.nombre]), [["subagente_fin", "ecc:code-reviewer"]]);
  const c = construirEventos({ hook_event_name: "SubagentStop" }, "s", T0);
  assert.deepEqual(c, [{ hora: iso(B + 250), sesion: "s", tipo: "subagente_fin" }]);
  const d = construirEventos({ hook_event_name: "SubagentStart", agent_type: "revisa el contrato de ana@ejemplo.com" }, "s", T0);
  assert.equal(d[0].nombre, undefined);
});

test("Stop y Notification dan espera_titular; otros eventos, nada", () => {
  for (const h of ["Stop", "Notification"]) {
    assert.deepEqual(construirEventos({ hook_event_name: h, message: "hola Marta, la hipoteca" }, "s", T0).map((e) => e.tipo), ["espera_titular"]);
  }
  assert.deepEqual(construirEventos({ hook_event_name: "UserPromptSubmit", prompt: "hola Marta" }, "s", T0), []);
  assert.deepEqual(construirEventos(null, "s", T0), []);
});

test("tokens: último usage del final del transcript (input+output); sin transcript se omite; no se repite", () => {
  const d = tmp();
  const tr = join(d, "t.jsonl");
  const relleno = JSON.stringify({ type: "user", message: { content: "x".repeat(100000) } });
  writeFileSync(tr, [relleno, JSON.stringify({ message: { usage: { input_tokens: 1, output_tokens: 1 } } }), relleno, JSON.stringify({ message: { role: "assistant", content: "hola Marta, la hipoteca", usage: { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 99999 } } }), JSON.stringify({ type: "system" })].join("\n") + "\n");
  const ev = construirEventos({ hook_event_name: "Stop", transcript_path: tr }, "s", T0);
  assert.deepEqual(ev.map((e) => [e.tipo, e.n]), [["espera_titular", undefined], ["tokens", 1500]]);
  sinSecretos(JSON.stringify(ev));
  assert.equal(construirEventos({ hook_event_name: "Stop", transcript_path: join(d, "no-existe") }, "s", T0).some((e) => e.tipo === "tokens"), false);
  // por el registrador: la segunda vez con el mismo transcript no repite los tokens
  const a = { sesion: "s", eventos: join(d, "ev") };
  const entrada = { hook_event_name: "Stop", transcript_path: tr };
  registrarEventos(entrada, a, join(d, "ev"), new Date(B + 1000));
  registrarEventos(entrada, a, join(d, "ev"), new Date(B + 2000));
  assert.equal(lineas(join(d, "ev", "s.jsonl")).filter((e) => e.tipo === "tokens").length, 1);
});

test("lista blanca: un campo de más se descarta y los valores raros no pasan", () => {
  const o = sanearEvento({ hora: "2026-10-14T10:00:00Z", sesion: "s", tipo: "herramienta", nombre: "Bash", ext: "ts", ruta: "/x/y", comando: "ls", url: "http://x" });
  assert.deepEqual(Object.keys(o).sort(), ["ext", "hora", "nombre", "sesion", "tipo"]);
  assert.equal(sanearEvento({ hora: "ayer", sesion: "s", tipo: "herramienta" }), null);
  assert.equal(sanearEvento({ hora: "2026-10-14T10:00:00Z", sesion: "s", tipo: "inventado" }), null);
  assert.equal(sanearEvento({ hora: "2026-10-14T10:00:00Z", sesion: "s", tipo: "tokens" }), null);
  assert.equal(sanearEvento({ hora: "2026-10-14T10:00:00Z", sesion: "s", tipo: "herramienta", nombre: "https://banco.example.com/x", ext: "/etc/passwd" }).nombre, undefined);
});

test("de punta a punta con entradas sensibles: el .jsonl no lleva rutas, URLs, comandos ni textos", () => {
  const d = tmp();
  const ev = join(d, "ev");
  const a = { sesion: "mi-sesion", eventos: ev };
  const entradas = [
    { hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "rm -rf /clientes && curl https://banco.example.com/tok?x=1" } },
    { hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: "C:\\Clientes\\Perez Lopez\\contrato-secreto.docx", old_string: "612345678", new_string: "ana@ejemplo.com" } },
    { hook_event_name: "PostToolUse", tool_name: "WebFetch", tool_input: { url: "https://banco.example.com/tok?x=1" } },
    { hook_event_name: "PostToolUse", tool_name: "SendMessage", tool_input: { to: "destinatario-secreto", message: "hola Marta, la hipoteca" } },
    { hook_event_name: "SubagentStart", agent_type: "Explore", prompt: "hola Marta, la hipoteca" },
    { hook_event_name: "Notification", message: "hola Marta, la hipoteca", cwd: "/home/ana/clave-privada.pem" },
  ];
  entradas.forEach((e, i) => registrarEventos(e, a, ev, new Date(B + i * 1000)));
  const texto = readFileSync(join(ev, "mi-sesion.jsonl"), "utf8");
  sinSecretos(texto);
  for (const l of lineas(join(ev, "mi-sesion.jsonl"))) for (const k of Object.keys(l)) assert.ok(["hora", "sesion", "tipo", "n", "nombre", "ext"].includes(k));
  assert.deepEqual(lineas(join(ev, "mi-sesion.jsonl")).map((l) => l.tipo), ["herramienta", "herramienta", "edicion", "herramienta", "consulta_web", "herramienta", "mensaje_sesion", "subagente_inicio", "espera_titular"]);
});

test("agrupación: mismo segundo, tipo, nombre y ext suman n; otro segundo o clave, línea nueva", () => {
  const d = tmp();
  const a = { sesion: "s", eventos: d };
  const edit = { hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: "/x/a.ts" } };
  const read = { hook_event_name: "PostToolUse", tool_name: "Read", tool_input: { file_path: "/x/a.ts" } };
  const seg = (ms) => new Date(B + ms);
  registrarEventos(edit, a, d, seg(100));
  registrarEventos(read, a, d, seg(200));
  registrarEventos(edit, a, d, seg(300));
  registrarEventos(edit, a, d, seg(400));
  registrarEventos(edit, a, d, seg(1500));
  const l = lineas(join(d, "s.jsonl"));
  const de = (t, n) => l.filter((x) => x.tipo === t && x.nombre === n);
  assert.equal(de("herramienta", "Edit")[0].n, 3);
  assert.equal(de("herramienta", "Read")[0].n, undefined);
  assert.equal(l.find((x) => x.tipo === "edicion").n, 3);
  assert.equal(de("herramienta", "Edit").length, 2);
  assert.equal(de("herramienta", "Edit")[1].n, undefined);
  assert.equal(l.length, 5); // herr Edit(3), herr Read, edicion(3) en el 1.º segundo; herr Edit y edicion en el 2.º
});

test("rotación por tamaño y por día; se borran los rotados de más de 7 días", () => {
  const d = tmp();
  const f = join(d, "s.jsonl");
  const ev = (h) => [{ hora: h, sesion: "s", tipo: "espera_titular" }];
  // por tamaño
  writeFileSync(f, ("x".repeat(99) + "\n").repeat(Math.ceil(MAX_BYTES / 100) + 5));
  const hoy = new Date();
  escribirEventos(ev(hoy.toISOString()), d, "s", hoy);
  const dia = hoy.toISOString().slice(0, 10);
  assert.ok(existsSync(join(d, `s-${dia}.jsonl`)));
  assert.equal(lineas(f).length, 1);
  // por tamaño otra vez el mismo día: -1
  writeFileSync(f, ("x".repeat(99) + "\n").repeat(Math.ceil(MAX_BYTES / 100) + 5));
  escribirEventos(ev(hoy.toISOString()), d, "s", hoy);
  assert.ok(existsSync(join(d, `s-${dia}-1.jsonl`)));
  // por día: el fichero es de ayer
  const ayer = new Date(hoy.getTime() - 86400000);
  utimesSync(f, ayer, ayer);
  escribirEventos(ev(hoy.toISOString()), d, "s", hoy);
  assert.ok(existsSync(join(d, `s-${ayer.toISOString().slice(0, 10)}.jsonl`)));
  // purga: uno de hace 8 días y otro de hace 3
  const viejo = join(d, "s-2026-10-01.jsonl"), reciente = join(d, "s-2026-10-11.jsonl"), ajeno = join(d, "otra-2026-10-01.jsonl");
  for (const x of [viejo, reciente, ajeno]) writeFileSync(x, "{}\n");
  const ahora = new Date("2026-10-14T12:00:00Z");
  writeFileSync(f, ("x".repeat(99) + "\n").repeat(Math.ceil(MAX_BYTES / 100) + 5));
  escribirEventos(ev(ahora.toISOString()), d, "s", ahora);
  assert.equal(existsSync(viejo), false);
  assert.equal(existsSync(reciente), true);
  assert.equal(existsSync(ajeno), true);
});

test("ejecutar escribe el latido y los eventos bajo <root>/timing; WASSUP_ROOT sirve si no hay --root; sin ninguna no escribe", () => {
  const d = tmp();
  const f = ejecutar(["--root", d, "--sesion", "s", "--maquina", "PC"], JSON.stringify({ hook_event_name: "Stop" }), new Date(B), {});
  assert.equal(f, join(d, "timing", "latidos", "s.json"));
  assert.equal(JSON.parse(readFileSync(f, "utf8")).estado, "esperando_titular");
  assert.ok(existsSync(join(d, "timing", "eventos", "s.jsonl")));
  const otra = tmp();
  ejecutar(["--sesion", "s", "--maquina", "PC"], JSON.stringify({ hook_event_name: "SubagentStart" }), new Date(B + 5000), { WASSUP_ROOT: otra });
  assert.deepEqual(readdirSync(join(otra, "timing", "eventos")), ["s.jsonl"]);
  const nada = ejecutar(["--sesion", "s", "--maquina", "PC"], JSON.stringify({ hook_event_name: "Stop" }), new Date(B), {});
  assert.equal(nada, null);
});

test("el título sale de timing/titulos/<sesion>.txt con los datos personales tapados", () => {
  const d = tmp();
  mkdirSync(join(d, "timing", "titulos"), { recursive: true });
  writeFileSync(join(d, "timing", "titulos", "s.txt"), "Llamar a ana@ejemplo.com\nsegunda línea\n");
  const f = ejecutar(["--root", d, "--sesion", "s", "--maquina", "PC"], JSON.stringify({ hook_event_name: "SessionStart" }), new Date(B), {});
  assert.equal(JSON.parse(readFileSync(f, "utf8")).titulo, "Llamar a [oculto]");
});

test("el hook nunca falla: salida 0 con basura, sin argumentos, o con la carpeta imposible", () => {
  const bloqueo = join(tmp(), "fichero"); // un fichero en vez de carpeta: crear dentro es imposible
  writeFileSync(bloqueo, "x");
  const imposible = join(bloqueo, "sub");
  const casos = [
    [[], "no es json {{{"],
    [["--root", imposible, "--sesion", "s", "--maquina", "PC"], JSON.stringify({ hook_event_name: "PostToolUse", tool_name: "Bash" })],
    [["--sesion", "s con espacios", "--maquina", "PC"], JSON.stringify({ hook_event_name: "Stop" })],
    [["--sesion"], ""],
  ];
  for (const [args, stdin] of casos) {
    const r = spawnSync(process.execPath, [HOOK, ...args], { input: stdin, encoding: "utf8" });
    assert.equal(r.status, 0, args.join(" "));
  }
  assert.equal(registrarEventos({ hook_event_name: "Stop" }, { sesion: "s" }, "\0"), null);
});
// «sub» = 6 hex del SHA-256 del agent_id, para contar subagentes vivos.
test("sub: dentro de un subagente, 6 hex del hash del agent_id y nunca el id entero", () => {
  const id = "agente-secreto-1234567890";
  const ev = construirEventos({ hook_event_name: "PostToolUse", tool_name: "Read", agent_id: id }, "mi-sesion", new Date("2026-10-14T01:00:00Z"));
  assert.equal(ev.length, 1);
  assert.match(ev[0].sub, /^[0-9a-f]{6}$/);
  assert.ok(!JSON.stringify(ev).includes(id));
  const fin = construirEventos({ hook_event_name: "SubagentStop", agent_id: id }, "mi-sesion", new Date("2026-10-14T01:00:00Z"));
  assert.equal(fin.find((e) => e.tipo === "subagente_fin").sub, ev[0].sub);
});
test("sub: sin agent_id no aparece, y un sub mal formado no pasa el saneado", () => {
  const ev = construirEventos({ hook_event_name: "PostToolUse", tool_name: "Read" }, "mi-sesion", new Date("2026-10-14T01:00:00Z"));
  assert.equal(ev[0].sub, undefined);
  assert.equal(sanearEvento({ hora: "2026-10-14T01:00:00Z", sesion: "mi-sesion", tipo: "herramienta", sub: "ZZZ" }).sub, undefined);
  assert.equal(sanearEvento({ hora: "2026-10-14T01:00:00Z", sesion: "mi-sesion", tipo: "herramienta", sub: "a1b2c3d4" }).sub, undefined);
});

