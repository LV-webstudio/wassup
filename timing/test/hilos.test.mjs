// Hilos: «a» (sesión receptora) en mensaje_sesion y tipo «compartida» con «op». Datos inventados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { construirEventos, escribirEventos, ejecutar, sanearEvento, receptorDe, sesionesConocidas, dentroDe } from "../latido-hook.mjs";

const tmp = () => mkdtempSync(join(tmpdir(), "hilos-"));
const T0 = new Date(Math.floor(Date.now() / 1000) * 1000 + 250);
const lineas = (f) => readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const SECRETOS = ["contrato-secreto", "hola Marta, la hipoteca", "destinatario-secreto", "Perez Lopez"];
const sinSecretos = (texto) => { for (const s of SECRETOS) assert.ok(!texto.includes(s), `se coló: ${s}`); };

test("hilos: mensaje_sesion lleva «a» solo si el receptor es una sesión conocida, sin [ref] y nunca el texto", () => {
  const conocidas = new Map([["sesion-a", "sesion-a"], ["el-jefe", "sesion-a"]]);
  const env = (to) => construirEventos({ hook_event_name: "PostToolUse", tool_name: "SendMessage", tool_input: { to, message: "hola Marta, la hipoteca" } }, "sesion-b", T0, { conocidas }).find((e) => e.tipo === "mensaje_sesion");
  assert.equal(env("sesion-a [45d9ae]").a, "sesion-a");
  assert.equal(env("Sesion-A").a, "sesion-a");
  assert.equal(env("el-jefe").a, "sesion-a"); // alias → sesión
  assert.equal(env("destinatario-secreto").a, undefined);
  assert.equal(env("bridge:session_01AbCdEf").a, undefined); // no está en el mapa
  const conPuente = new Map([["bridge:session_01abcdef", "sesion-a"]]);
  assert.equal(receptorDe("bridge:session_01AbCdEf", conPuente), "sesion-a");
  assert.equal(receptorDe("bridge:session_01AbCdEf [45d9ae]", conPuente), "sesion-a");
  assert.equal(receptorDe("sesion-a", new Map([["sesion-a", "no:vale"]])), undefined); // «a» sigue la lista blanca
  assert.equal(receptorDe("sesion-a", undefined), undefined);
  assert.equal(receptorDe({ x: 1 }, conocidas), undefined);
  sinSecretos(JSON.stringify(env("destinatario-secreto")));
});

test("hilos: sesionesConocidas lee los latidos y alias.json (lista u objeto) e ignora lo raro", () => {
  const raiz = tmp(); const lat = join(raiz, "latidos"); mkdirSync(lat);
  writeFileSync(join(lat, "sesion-c.json"), "{}"); writeFileSync(join(lat, "no vale.json"), "{}"); writeFileSync(join(lat, "nube.txt"), "x");
  writeFileSync(join(raiz, "alias.json"), JSON.stringify({ jefe: "sesion-a", malo: "a b", x: 3 }));
  assert.deepEqual([...sesionesConocidas(lat).entries()].sort(), [["jefe", "sesion-a"], ["sesion-c", "sesion-c"]]);
  const otra = tmp(); mkdirSync(join(otra, "timing"));
  writeFileSync(join(otra, "timing", "alias.json"), JSON.stringify(["sesion-d"]));
  assert.equal(sesionesConocidas(lat, otra).get("sesion-d"), "sesion-d");
  writeFileSync(join(raiz, "alias.json"), "no es json {{{");
  assert.ok(sesionesConocidas(lat).has("sesion-c"), "un alias.json roto no impide leer los latidos");
});

test("hilos: compartida con op lee/escribe solo dentro de --root, nunca la ruta, y Bash no cuenta", () => {
  const root = tmp();
  const ev = (tool_name, tool_input, opc = { root }) => construirEventos({ hook_event_name: "PostToolUse", tool_name, tool_input }, "s", T0, opc).filter((e) => e.tipo === "compartida");
  assert.deepEqual(ev("Read", { file_path: join(root, "Perez Lopez", "contrato-secreto.docx") }).map((e) => e.op), ["lee"]);
  assert.deepEqual(ev("Grep", { pattern: "x", path: root }).map((e) => e.op), ["lee"]);
  assert.deepEqual(ev("Write", { file_path: join(root, "a.md"), content: "x" }).map((e) => e.op), ["escribe"]);
  assert.deepEqual(ev("NotebookEdit", { notebook_path: join(root, "n.ipynb") }).map((e) => e.op), ["escribe"]);
  assert.equal(ev("Read", { file_path: join(root + "-otra", "a.md") }).length, 0); // prefijo parecido, fuera
  assert.equal(ev("Read", { file_path: join(root, "..", "fuera.md") }).length, 0); // «..» que sale
  assert.equal(ev("Read", { file_path: "relativa/a.md" }).length, 0);
  assert.equal(ev("Glob", { pattern: "**/*.md" }).length, 0);
  assert.equal(ev("Bash", { command: `cat ${join(root, "a.md")}` }).length, 0);
  assert.equal(ev("Read", { file_path: join(root, "a.md") }, {}).length, 0, "sin --root no hay compartida");
  sinSecretos(JSON.stringify(ev("Read", { file_path: join(root, "Perez Lopez", "contrato-secreto.docx") })));
  assert.ok(dentroDe(root, root));
  assert.ok(!dentroDe(42, root) && !dentroDe(root, ""));
});

test("hilos: lista blanca de a y op, y agrupación por segundo con n", () => {
  const h = "2026-10-14T02:00:00.100Z";
  assert.equal(sanearEvento({ hora: h, sesion: "s", tipo: "compartida" }), null);
  assert.equal(sanearEvento({ hora: h, sesion: "s", tipo: "compartida", op: "borra" }), null);
  assert.equal(sanearEvento({ hora: h, sesion: "s", tipo: "mensaje_sesion", a: "con espacio" }).a, undefined);
  assert.equal(sanearEvento({ hora: h, sesion: "s", tipo: "mensaje_sesion", a: "a:b_c" }).a, undefined);
  assert.equal(sanearEvento({ hora: h, sesion: "s", tipo: "herramienta", a: "sesion-a", op: "lee" }).a, undefined);
  assert.equal(sanearEvento({ hora: h, sesion: "s", tipo: "herramienta", a: "sesion-a", op: "lee" }).op, undefined);
  const dir = tmp();
  const f = escribirEventos([
    { hora: h, sesion: "s", tipo: "compartida", op: "lee" }, { hora: h, sesion: "s", tipo: "compartida", op: "lee" },
    { hora: h, sesion: "s", tipo: "compartida", op: "escribe" }, { hora: h, sesion: "s", tipo: "mensaje_sesion", a: "sesion-a" },
    { hora: h, sesion: "s", tipo: "mensaje_sesion", a: "sesion-c" },
  ], dir, "s", new Date(h));
  assert.deepEqual(lineas(f).map((l) => [l.tipo, l.op ?? l.a, l.n ?? 1]), [["compartida", "lee", 2], ["compartida", "escribe", 1], ["mensaje_sesion", "sesion-a", 1], ["mensaje_sesion", "sesion-c", 1]]);
});

test("hilos: de punta a punta, --root (y WASSUP_ROOT) y los latidos dan «a» y «op» en el fichero", () => {
  const raiz = tmp(); const lat = join(raiz, "timing", "latidos"); mkdirSync(lat, { recursive: true });
  writeFileSync(join(lat, "sesion-a.json"), "{}");
  const args = ["--sesion", "sesion-b", "--maquina", "PC", "--root", raiz];
  ejecutar(args, JSON.stringify({ hook_event_name: "PostToolUse", tool_name: "SendMessage", tool_input: { to: "sesion-a [45d9ae]", message: "hola Marta, la hipoteca" } }), T0, {});
  ejecutar(args, JSON.stringify({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: join(raiz, "x.md") } }), T0, {});
  const f = join(raiz, "timing", "eventos", "sesion-b.jsonl");
  const ls = lineas(f);
  assert.equal(ls.find((l) => l.tipo === "mensaje_sesion").a, "sesion-a");
  assert.equal(ls.find((l) => l.tipo === "compartida").op, "escribe");
  sinSecretos(readFileSync(f, "utf8"));
  // la misma carpeta por la variable de entorno
  const raiz2 = tmp();
  ejecutar(["--sesion", "sesion-b", "--maquina", "PC"], JSON.stringify({ hook_event_name: "PostToolUse", tool_name: "Read", tool_input: { file_path: join(raiz2, "y.md") } }), T0, { WASSUP_ROOT: raiz2 });
  assert.equal(lineas(join(raiz2, "timing", "eventos", "sesion-b.jsonl")).find((l) => l.tipo === "compartida").op, "lee");
});
