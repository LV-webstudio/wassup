#!/usr/bin/env node
// Wassup · extras opcionales (sin red, sin dependencias; los hooks solo avisan y nunca bloquean).
//   sesiones  registrar|listar   → <root>/sesiones.json: quién está vivo (rol, máquina, sid interno), escritura atómica con cerrojo.
//   avisos    (hook PreToolUse)  → avisa de órdenes sensibles en Bash/PowerShell (push, despliegue…). NUNCA bloquea (modo «avisa»).
//   nivel     --semanal N --cinco N [--ritmo R]  → nivel de cuota (el de la barra de estado) y guardia (el criterio de la puerta de cuota).
//   uso       --maquina M --mapa rol=subcadena,… --salida DIR  → CSV de uso por rol y modelo (solo metadatos).
//   arranque  --me <rol>         → resumen corto de arranque (cuota, sesiones vivas, avisos): sin texto libre de ficheros ajenos.
// Cuota: umbrales de cuota.mjs; tope de la guardia en wassup.json → cuota.puerta; fichero en cuota.fichero.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nivel as nivelBarra } from './cuota.mjs';
import { ficheroCuota, normalizarCuota, puertaCuota } from './wassup.mjs';

const CADUCA_H = 36;
const pad = (n) => String(n).padStart(2, '0');

export function leerConfig(root) {
  try { return JSON.parse(fs.readFileSync(path.join(root, 'wassup.json'), 'utf8').replace(/^﻿/, '')); } catch { return {}; }
}
const atomico = (f, txt) => { const t = `${f}.${process.pid}.tmp`; fs.writeFileSync(t, txt); fs.renameSync(t, f); };

/** Cerrojo por mkdir; si en ~3 s no se consigue, sigue sin él (falla abierto: con `atomico` el JSON no se corrompe, pero
 *  en una carrera extrema podría perderse un registro de sesión; se acepta a cambio de no bloquear nunca un arranque). */
export function conCerrojo(dir, nombre, fn) {
  const c = path.join(dir, `${nombre}.lock`);
  let ok = false;
  for (let i = 0; i < 30 && !ok; i++) {
    try { fs.mkdirSync(c); ok = true; } catch {
      try { if (Date.now() - fs.statSync(c).mtimeMs > 5000) fs.rmdirSync(c); } catch { /* otro lo tiene */ }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
  try { return fn(); } finally { if (ok) { try { fs.rmdirSync(c); } catch { /* ya no está */ } } }
}

// ---------- 1) sesiones.json ----------
/** Apunta (o renueva) una sesión viva. `sid` es el id interno de Claude Code, NO el ref que da ListAgents. */
export function registrarSesion({ root, sesion, maquina, sid = '', now = new Date() }) {
  const rol = String(sesion || '').replace(/[^\w-]/g, '');
  if (!rol) return null;
  const f = path.join(root, 'sesiones.json');
  return conCerrojo(root, 'sesiones', () => {
    let d = {};
    try { d = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* nuevo */ }
    d.sesiones = d.sesiones || {};
    const maq = String(maquina || os.hostname()).slice(0, 40);
    d.sesiones[`${rol}@${maq.replace(/[^\w.-]/g, '_')}`] = { rol, maquina: maq, sid: String(sid).slice(0, 6), inicio: now.toISOString() };
    for (const [k, v] of Object.entries(d.sesiones)) if (now - Date.parse(v.inicio || 0) > CADUCA_H * 36e5) delete d.sesiones[k];
    d.actualizado = now.toISOString();
    atomico(f, JSON.stringify(d, null, 1));
    return d.sesiones;
  });
}
export function listarSesiones(root) {
  try { return Object.values(JSON.parse(fs.readFileSync(path.join(root, 'sesiones.json'), 'utf8')).sesiones || {}); } catch { return []; }
}

// ---------- 2) hook de avisos (Bash y PowerShell), solo avisa ----------
export const REGLAS_POR_DEFECTO = [
  { id: 'git-push', re: String.raw`(^|[;&|(\s'"])git(\s+(-C|-c|--git-dir|--work-tree|--exec-path)(\s+|=)(\"[^\"]*\"|'[^']*'|\S+)|\s+--[\w-]+)*\s+push([\s;&|)'"]|$)`, aviso: 'git push: solo con el visto bueno del usuario en esta ventana.' },
  { id: 'desplegar', re: String.raw`\bgcloud\b[^|;&\n]*\b(run (deploy|services update)|update-traffic)\b|\bfirebase(-tools)?\b[^|;&\n]*\bdeploy\b|\bcdk deploy\b|\bterraform apply\b|\bkubectl (apply|delete)\b`, aviso: 'Despliegue o cambio en producción: necesita el visto bueno del usuario.' },
];
export function enmascarar(s) {
  return String(s).replace(/(sk-|ghp_|AIza|AKIA|xox[bp]-|eyJ)[A-Za-z0-9_\-.]{8,}/g, '$1***')
    .replace(/((?:token|password|passwd|secret|clave|key|authorization)["'=:\s]+)\S+/gi, '$1***').replace(/\s+/g, ' ');
}
/** Reglas coincidentes para una orden. Las reglas pueden ampliarse en wassup.json → avisos.reglas [{id, re, aviso}]. */
export function reglasQueCasan(cmd, cfg = {}) {
  const reglas = [...REGLAS_POR_DEFECTO, ...(Array.isArray(cfg?.avisos?.reglas) ? cfg.avisos.reglas : [])];
  const dev = [];
  for (const r of reglas) { try { if (new RegExp(r.re, 'i').test(cmd)) dev.push(r); } catch { /* regla rota: se ignora */ } }
  return dev;
}
/** Evento de hook PreToolUse → { code: 0, salida? }. Nunca bloquea. */
export function avisarHook(evento, { root, me = 'desconocido', now = new Date() } = {}) {
  try {
    if (!['Bash', 'PowerShell'].includes(evento?.tool_name)) return { code: 0 };
    const cmd = String(evento.tool_input?.command ?? '');
    const casan = reglasQueCasan(cmd, root ? leerConfig(root) : {});
    if (!casan.length) return { code: 0 };
    if (root) {
      try {
        const d = path.join(root, 'HOOKS-AVISOS'); fs.mkdirSync(d, { recursive: true });
        for (const r of casan) fs.appendFileSync(path.join(d, `${String(me).replace(/[^\w-]/g, '')}.jsonl`), `${JSON.stringify({ hora: now.toISOString(), rol: me, modo: 'avisa', regla: r.id, cmd: enmascarar(cmd).slice(0, 120) })}\n`);
      } catch { /* sin registro: aun así avisa */ }
    }
    return { code: 0, salida: JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: `[AVISO, solo avisa] ${casan.map((r) => r.aviso).join(' ')}` } }) };
  } catch { return { code: 0 }; }
}

// ---------- 3) nivel de cuota y guardia ----------
// El nivel es el de la barra de estado (cuota.mjs) y la guardia es la puerta de cuota (wassup.mjs): un solo criterio.
// Tope de la guardia: wassup.json → cuota.puerta; por defecto, el % en el que la barra pasa a NEGRO.
export const TOPE_POR_DEFECTO = 97;
// Cuota en %: <0, >110 o no numérica = dato roto (NaN); de 100 a 110 (redondeo o pasarse del tope) = 100.
export const CUOTA_ABSURDA_POR_ENCIMA = 110;
export function normalizarPct(v) {
  if (!Number.isFinite(v) || v < 0 || v > CUOTA_ABSURDA_POR_ENCIMA) return NaN;
  return Math.min(v, 100);
}
const tope = (cfg) => { const t = Number(cfg?.cuota?.puerta); return t > 0 && t <= 100 ? t : TOPE_POR_DEFECTO; };
/** Dato roto = DESCONOCIDO y guardia puesta (como la puerta sin dato: se para). */
export function nivelCuota({ semanal, cincoH = 0, ritmo = null }, cfg = {}, ms = Date.now(), now = new Date()) {
  const s = normalizarPct(semanal), c = normalizarPct(cincoH);
  if (!Number.isFinite(s) || !Number.isFinite(c)) return { nivel: 'DESCONOCIDO', guardia: true };
  const puerta = puertaCuota({ registro: { semanal_pct: s, cinco_horas_pct: c, actualizado: Number.isFinite(ms) ? new Date(ms).toISOString() : undefined }, tope: tope(cfg), now });
  return { nivel: nivelBarra({ semanal: s, cincoH: c, ritmo: typeof ritmo === 'number' ? ritmo : null }), guardia: !puerta.sigue, ...(puerta.sigue ? {} : { motivo: puerta.es }) };
}

// ---------- 4) uso de Claude por rol y modelo (solo metadatos) ----------
function* ficheros(dir) {
  let es; try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of es) { const p = path.join(dir, e.name); if (e.isDirectory()) yield* ficheros(p); else if (e.name.endsWith('.jsonl')) yield p; }
}
export function resumenUso({ proyectos, mapa = [], rol = '', desde = '' }) {
  const vistos = new Set(); const ag = new Map();
  for (const f of ficheros(proyectos)) {
    const carpeta = path.relative(proyectos, f).split(path.sep)[0].toLowerCase();
    let r = (mapa.find(([, sub]) => carpeta.includes(String(sub).toLowerCase())) || [])[0] || rol;
    if (!r) continue;
    if (f.split(path.sep).includes('subagents')) r += '-subagente';
    let txt; try { txt = fs.readFileSync(f, 'utf8'); } catch { continue; }
    for (const l of txt.split('\n')) {
      if (!l.includes('"usage"')) continue;
      let d; try { d = JSON.parse(l); } catch { continue; }
      const m = d.message || {}; const u = m.usage; const mod = m.model || '?';
      if (d.type !== 'assistant' || !u || String(mod).startsWith('<')) continue;
      const k = d.requestId || d.uuid; if (vistos.has(k)) continue; vistos.add(k);
      const t = new Date(d.timestamp); if (Number.isNaN(+t)) continue;
      const dia = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; // día LOCAL
      if (dia < desde) continue;
      const key = `${r}\t${dia}\t${mod}`;
      const x = ag.get(key) || { ses: new Set(), n: 0, ent: 0, sal: 0, cl: 0, ce: 0 };
      x.ses.add(d.sessionId); x.n++; x.ent += u.input_tokens || 0; x.sal += u.output_tokens || 0; x.cl += u.cache_read_input_tokens || 0; x.ce += u.cache_creation_input_tokens || 0;
      ag.set(key, x);
    }
  }
  return [...ag.entries()].map(([k, x]) => { const [r, dia, mod] = k.split('\t'); return { rol: r, dia, modelo: mod, sesiones: x.ses.size, llamadas: x.n, entrada: x.ent, salida: x.sal, cache_lectura: x.cl, cache_escritura: x.ce }; })
    .sort((a, b) => a.dia.localeCompare(b.dia) || a.rol.localeCompare(b.rol) || a.modelo.localeCompare(b.modelo));
}
export function escribirUsoCsv({ filas, maquina, salida }) {
  fs.mkdirSync(salida, { recursive: true });
  const roles = [...new Set(filas.map((f) => f.rol.replace(/-subagente$/, '')))].sort();
  return roles.map((rol) => {
    const dest = path.join(salida, `claude-${String(maquina).replace(/[^\w.-]/g, '_')}-${rol}.csv`);
    const cab = 'fecha,maquina,rol,modelo,sesiones,llamadas,entrada,salida,cache_lectura,cache_escritura';
    const cuerpo = filas.filter((f) => f.rol.replace(/-subagente$/, '') === rol).map((f) => [f.dia, maquina, f.rol, f.modelo, f.sesiones, f.llamadas, f.entrada, f.salida, f.cache_lectura, f.cache_escritura].join(','));
    atomico(dest, `${[cab, ...cuerpo].join('\n')}\n`);
    return dest;
  });
}

// ---------- 5) arranque de un paso ----------
/** Resumen corto: SOLO cifras y nombres saneados; nunca texto libre de ficheros ajenos (inyección de instrucciones). */
export function resumenArranque({ root, me = 'desconocido', now = new Date() }) {
  const roto = 'cuota: no legible (sin cifras válidas; no la des por buena y pide que la refresquen) · GUARDIA: parar lo nuevo';
  let cuota = roto;
  try {
    const cfg = leerConfig(root);
    const c = JSON.parse(fs.readFileSync(ficheroCuota(root, cfg), 'utf8').replace(/^\uFEFF/, ''));
    const q = normalizarCuota(c);
    // Un dato de 5 h que no es un número no se da por 0: se dice que no se está vigilando.
    const hayCinco = typeof (c?.cinco_horas_pct ?? c?.cinco_horas) === 'number';
    if (q) {
      const r = nivelCuota({ semanal: q.semanal_pct, cincoH: q.cinco_horas_pct, ritmo: c.ritmo }, cfg, q.ms, now);
      if (r.nivel !== 'DESCONOCIDO') {
        cuota = `cuota semanal ${Math.round(normalizarPct(q.semanal_pct))}% · 5 h ${hayCinco ? `${Math.round(normalizarPct(q.cinco_horas_pct))}%` : 'ILEGIBLE (no se vigila)'} · nivel ${r.nivel}${r.guardia ? ` · GUARDIA: parar lo nuevo (${r.motivo})` : ''}`;
      }
    }
  } catch { /* sin dato */ }
  const vivas = listarSesiones(root).map((s) => `${String(s.rol).replace(/[^\w-]/g, '')} (sid ${String(s.sid).replace(/[^\w]/g, '')}) ${String(s.maquina).replace(/[^\w .-]/g, '')}`);
  let avisos = '';
  try {
    const dA = path.join(root, 'AVISOS');
    avisos = fs.readdirSync(dA).filter((n) => /^[\w.-]{1,40}$/.test(n) && !n.startsWith('.'))
      .map((n) => [n, fs.statSync(path.join(dA, n))]).filter(([, st]) => st.isFile() && now - st.mtimeMs < 864e5)
      .sort((a, b) => b[1].mtimeMs - a[1].mtimeMs).slice(0, 3).map(([n, st]) => `${n} (${st.size} B)`).join(', ');
  } catch { /* sin carpeta */ }
  return `[Wassup arranque] Sesión ${String(me).replace(/[^\w-]/g, '')}. ${cuota}. Sesiones vivas: ${vivas.join('; ') || 'sin datos'}.${avisos ? ` Hay avisos nuevos en AVISOS/: ${avisos} (léelos tú).` : ''}`.slice(0, 2200);
}

// ---------- línea de órdenes ----------
const arg = (a, n, d = '') => { const i = a.indexOf(`--${n}`); return i >= 0 && a[i + 1] !== undefined ? a[i + 1] : d; };
const esPrograma = () => { try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
async function stdin() { let s = ''; if (process.stdin.isTTY) return {}; for await (const c of process.stdin) s += c; try { return JSON.parse(s || '{}'); } catch { return {}; } }

if (esPrograma()) {
  const [cmd, ...a] = process.argv.slice(2);
  const root = path.resolve(arg(a, 'root', process.env.WASSUP_ROOT || '.'));
  const me = arg(a, 'me', process.env.WASSUP_ME || 'desconocido');
  try {
    if (cmd === 'sesiones') {
      if (a[0] === 'listar') console.log(JSON.stringify(listarSesiones(root), null, 1));
      else { const ev = await stdin(); registrarSesion({ root, sesion: me, maquina: arg(a, 'maquina', os.hostname()), sid: ev.session_id || '' }); }
    } else if (cmd === 'avisos') {
      const r = avisarHook(await stdin(), { root, me }); if (r.salida) process.stdout.write(r.salida); process.exit(0);
    } else if (cmd === 'nivel') {
      console.log(JSON.stringify(nivelCuota({ semanal: Number(arg(a, 'semanal', 0)), cincoH: Number(arg(a, 'cinco', 0)), ritmo: arg(a, 'ritmo') === '' ? null : Number(arg(a, 'ritmo')) }, leerConfig(root))));
    } else if (cmd === 'uso') {
      const mapa = arg(a, 'mapa').split(',').filter((x) => x.includes('=')).map((x) => x.split('=', 2));
      const rol = arg(a, 'rol');
      if (!rol && !mapa.length) { console.error('Falta --rol o --mapa.'); process.exit(1); }
      const salida = arg(a, 'salida');
      if (!salida) { console.error('Falta --salida.'); process.exit(1); }
      const filas = resumenUso({ proyectos: arg(a, 'proyectos', path.join(os.homedir(), '.claude', 'projects')), mapa, rol, desde: arg(a, 'desde') });
      for (const f of escribirUsoCsv({ filas, maquina: arg(a, 'maquina', os.hostname().split('.')[0]), salida })) console.log(f);
    } else if (cmd === 'arranque') {
      console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: resumenArranque({ root, me }) } }));
    } else { console.error('Uso: wassup-extras.mjs sesiones|avisos|nivel|uso|arranque [--root R] [--me ROL]'); process.exit(2); }
  } catch (e) { if (cmd === 'avisos') process.exit(0); console.error(String(e?.message || e)); process.exit(1); }
}
