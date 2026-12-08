// Pruebas de la 0.18 (23-11-2026): norma de autorrelevo, relevo lanzar con sus comprobaciones y la puerta de cuota común
// · node --test "scripts/*.test.mjs". Datos de ejemplo genéricos: «sesion-a», «sesion-b»; ninguna ruta ni nombre real.
// No se lanza ninguna tarea real: «relevo lanzar» se prueba en seco y las comprobaciones con listas de procesos inventadas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  init, register, send, apuntarAutorrelevo, leerAutorrelevo, estadoAutorrelevo, textoAutorrelevo, ordenAutorrelevo, avisosRutaWindows,
  hijosSinDesacoplar, descendientesDe, raizSesion, comprobarRelevo, puertaCuota, ficheroCuota, RELEVO_RETOMAR_MAX_MIN, PROCESOS_LARGOS, VERSION,
  comprobarTarea, ordenGuion, lanzarOrden, huellaGuion, probarAutorrelevo,
} from './wassup.mjs';

const SCRIPT = fileURLToPath(new URL('./wassup.mjs', import.meta.url));
const w = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { encoding: 'utf8' });
const dos = (extra = {}) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wassup-018-'));
  init({ root, name: 'sesion-a', lang: 'es', maquina: 'equipo-1', redIp: null });
  register({ root, by: 'sesion-a', name: 'sesion-b' });
  const f = path.join(root, 'wassup.json');
  fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), ...extra }, null, 2));
  return root;
};
const retomar = (root, minutos = 0) => {
  const f = path.join(root, 'retomar-sesion-a.md');
  fs.writeFileSync(f, '# retomar\nsiguiente paso: …\n');
  const t = new Date(Date.now() - minutos * 60000);
  fs.utimesSync(f, t, t);
  return f;
};
// Árbol de procesos inventado: 1 → 100 claude → 200 zsh → 300 node (esta orden); 100 → 400 gcloud; 100 → 500 npx …mcp…
const PROCS = [
  { pid: 1, ppid: 0, tty: '??', args: '/sbin/launchd' },
  { pid: 100, ppid: 1, tty: 'ttys001', args: 'claude --remote-control x' },
  { pid: 200, ppid: 100, tty: '??', args: '/bin/zsh -c …' },
  { pid: 300, ppid: 200, tty: '??', args: '/usr/local/bin/node wassup.mjs relevo lanzar' },
  { pid: 400, ppid: 200, tty: '??', args: '/opt/sdk/bin/gcloud compute instances create x' },
  { pid: 500, ppid: 100, tty: '??', args: 'npx -y @example/server-mcp' },
  { pid: 600, ppid: 1, tty: '??', args: 'nohup ssh equipo-2 lote.sh' },
  { pid: 700, ppid: 200, tty: '??', args: '/usr/local/bin/node /usr/local/lib/node_modules/npm/bin/npm run lote' },
];

test('0.18 · la versión es 0.19.0', () => {
  assert.equal(VERSION, '0.19.0');
});

test('0.18 · autorrelevo: se apunta en SU fichero, «falta» / «sin probar» / «ok», y probar otra tarea lo deja sin probar', () => {
  const root = dos();
  assert.deepEqual(estadoAutorrelevo({ root, sesiones: ['sesion-a', 'sesion-b'] }).map((x) => x.estado), ['falta', 'falta']);
  const d = apuntarAutorrelevo({ root, me: 'sesion-a', plataforma: 'darwin', tarea: 'wassup.autorrelevo.sesion-a' });
  assert.equal(d.plataforma, 'mac');
  assert.equal(d.probado, null);
  assert.ok(fs.existsSync(path.join(root, 'autorrelevo', 'sesion-a.json')), 'un fichero por sesión');
  assert.equal(estadoAutorrelevo({ root, sesiones: ['sesion-a'] })[0].estado, 'sin probar');
  apuntarAutorrelevo({ root, me: 'sesion-a', plataforma: 'darwin', tarea: 'wassup.autorrelevo.sesion-a', probado: '2026-11-23', existe: () => true });
  assert.equal(estadoAutorrelevo({ root, sesiones: ['sesion-a'] })[0].estado, 'ok');
  // Volver a apuntar la MISMA tarea sin --probado conserva la prueba; otra tarea la pierde.
  apuntarAutorrelevo({ root, me: 'sesion-a', plataforma: 'darwin', tarea: 'wassup.autorrelevo.sesion-a' });
  assert.equal(leerAutorrelevo(root, 'sesion-a').probado, '2026-11-23');
  apuntarAutorrelevo({ root, me: 'sesion-a', plataforma: 'darwin', tarea: 'otra-tarea' });
  assert.equal(leerAutorrelevo(root, 'sesion-a').probado, null);
  assert.throws(() => apuntarAutorrelevo({ root, me: 'sesion-a', plataforma: 'amiga', tarea: 'x' }), /plataforma/);
  assert.throws(() => apuntarAutorrelevo({ root, me: 'sesion-a', plataforma: 'linux', tarea: 'con espacio; rm -rf' }), /tarea/);
  assert.throws(() => apuntarAutorrelevo({ root, me: 'sesion-a', plataforma: 'linux', tarea: 't', probado: 'ayer' }), /probado/);
  assert.match(textoAutorrelevo([{ sesion: 'sesion-a', estado: 'ok' }]), /programado y probado en seco en todas/);
  assert.match(textoAutorrelevo([{ sesion: 'sesion-a', estado: 'ok' }, { sesion: 'sesion-b', estado: 'falta' }]), /FALTA o sin probar en sesion-b \(falta\)/);
});

test('0.18 · status dice a quién le falta el autorrelevo; health avisa solo si el equipo usa el relevo (umbral fijado)', () => {
  const root = dos({ relevo: { umbralContexto: 200000 } });
  apuntarAutorrelevo({ root, me: 'sesion-a', plataforma: 'linux', tarea: 'wassup-autorrelevo', probado: true, existe: () => true });
  assert.match(w('status', '--root', root).stdout, /autorrelevo: FALTA o sin probar en sesion-b \(falta\)/);
  const r = w('relevo', 'autorrelevo', '--root', root);
  assert.equal(r.status, 1, 'alguna sin autorrelevo: sale con 1');
  assert.match(r.stdout, /sesion-a · ok · linux · wassup-autorrelevo/);
  const h = w('health', '--root', root, '--me', 'sesion-b');
  assert.match(h.stderr, /autorrelevo falta/);
  assert.doesNotMatch(w('health', '--root', root, '--me', 'sesion-a').stderr, /autorrelevo/);
  const sinRelevo = dos();
  assert.doesNotMatch(w('health', '--root', sinRelevo, '--me', 'sesion-a').stderr, /autorrelevo/, 'sin umbral no se molesta');
  // Por la línea de órdenes, apuntar
  // (0.18 MEDIA-3: con --probado la tarea o el guion tienen que existir en la máquina; aquí, un guion real.)
  const guionB = path.join(root, 'autorrelevo-b.mjs');
  fs.writeFileSync(guionB, '// guion de ejemplo\n');
  const ap = w('relevo', 'autorrelevo', '--root', root, '--me', 'sesion-b', '--guion', guionB, '--plataforma', 'windows', '--probado', '2026-11-23');
  assert.equal(ap.status, 0, ap.stderr);
  assert.match(w('status', '--root', root).stdout, /autorrelevo: programado y probado en seco en todas \(2\)/);
});

test('0.18 · la orden que lanza la tarea es la de la plataforma (fuera de la sesión)', () => {
  assert.deepEqual(ordenAutorrelevo({ plataforma: 'mac', tarea: 'wassup.autorrelevo', uid: 501 }), ['launchctl', 'kickstart', 'gui/501/wassup.autorrelevo']);
  assert.deepEqual(ordenAutorrelevo({ plataforma: 'linux', tarea: 'wassup-autorrelevo.service' }), ['systemctl', '--user', 'start', 'wassup-autorrelevo.service']);
  assert.deepEqual(ordenAutorrelevo({ plataforma: 'windows', tarea: 'Wassup\\autorrelevo' }), ['schtasks', '/run', '/tn', 'Wassup\\autorrelevo']);
  assert.throws(() => ordenAutorrelevo({ plataforma: 'mac', tarea: 'a b' }), /no válida/);
});

test('0.18 · Windows: letra de unidad mapeada → UNC; ruta corta 8.3 → la larga; C: y UNC no avisan', () => {
  assert.equal(avisosRutaWindows('Z:\\equipo\\WASSUP').length, 1);
  assert.match(avisosRutaWindows('Z:\\equipo\\WASSUP')[0].es, /UNC/);
  assert.match(avisosRutaWindows('C:\\PROGRA~1\\wassup')[0].es, /8\.3/);
  assert.deepEqual(avisosRutaWindows('C:\\Program Files\\wassup'), []);
  assert.deepEqual(avisosRutaWindows('\\\\servidor\\recurso\\WASSUP'), []);
});

test('0.18 · procesos largos atados a la sesión: los descendientes (gcloud, npm run…), no los MCP ni los ya desacoplados', () => {
  assert.deepEqual(descendientesDe(100, PROCS).map((p) => p.pid).sort((a, b) => a - b), [200, 300, 400, 500, 700]);
  const { raiz, cadena } = raizSesion(PROCS, 300);
  assert.equal(raiz, 100);
  assert.deepEqual(cadena, [300, 200, 100]);
  const atados = hijosSinDesacoplar({ procesos: PROCS, raiz, excluir: cadena });
  assert.deepEqual(atados.map((p) => p.pid), [400, 700], 'gcloud y npm (vía node) sí; el MCP y el ssh adoptado por 1, no');
  assert.deepEqual(hijosSinDesacoplar({ procesos: PROCS, raiz, excluir: cadena, nombres: ['ssh'] }), [], 'la lista se puede cambiar');
  assert.deepEqual(hijosSinDesacoplar({ procesos: PROCS, raiz: null }), []);
  assert.ok(PROCESOS_LARGOS.includes('gcloud') && PROCESOS_LARGOS.includes('ssh') && PROCESOS_LARGOS.includes('npm'));
});

test('0.18 · relevo lanzar: se niega sin autorrelevo probado, con retomar viejo, con algo sin leer o con procesos atados', () => {
  const root = dos();
  const sin = comprobarRelevo({ root, me: 'sesion-a', retomar: retomar(root), procesos: PROCS, pid: 300 });
  assert.equal(sin.ok, false);
  assert.ok(sin.motivos.some((m) => /no tienes autorrelevo/.test(m.es)));
  assert.ok(sin.motivos.some((m) => /2 proceso\(s\) largo\(s\) atados/.test(m.es)), 'gcloud y npm atados');
  apuntarAutorrelevo({ root, me: 'sesion-a', plataforma: 'linux', tarea: 'wassup-autorrelevo', probado: true, existe: () => true });
  const viejo = comprobarRelevo({ root, me: 'sesion-a', retomar: retomar(root, RELEVO_RETOMAR_MAX_MIN + 5), procesos: [], pid: 300 });
  assert.ok(viejo.motivos.some((m) => /retomar\.md tiene 2\d min \(como mucho 20\)/.test(m.es)));
  assert.ok(comprobarRelevo({ root, me: 'sesion-a', procesos: [] }).motivos.some((m) => /falta --retomar/.test(m.es)));
  init({ root, name: 'sesion-b', lang: 'es', maquina: 'equipo-2', redIp: null });
  send({ root, from: 'sesion-b', to: 'sesion-a', subject: 'algo', body: 'léelo', expect: 'nada' });
  const pend = comprobarRelevo({ root, me: 'sesion-a', retomar: retomar(root), procesos: [], pid: 300 });
  assert.ok(pend.motivos.some((m) => /1 mensaje\(s\) sin leer/.test(m.es)));
  // Todo en orden: lista la orden de la plataforma.
  const limpio = dos();
  apuntarAutorrelevo({ root: limpio, me: 'sesion-a', plataforma: 'linux', tarea: 'wassup-autorrelevo', probado: true, existe: () => true });
  const ok = comprobarRelevo({ root: limpio, me: 'sesion-a', retomar: retomar(limpio), procesos: PROCS.filter((p) => ![400, 700].includes(p.pid)), pid: 300, existe: () => true });
  assert.equal(ok.ok, true, JSON.stringify(ok.motivos));
  assert.deepEqual(ok.orden, ['systemctl', '--user', 'start', 'wassup-autorrelevo']);
  // Windows: los avisos de rutas van con la comprobación.
  const win = comprobarRelevo({ root: limpio, me: 'sesion-a', retomar: retomar(limpio), procesos: [], pid: 300, plataforma: 'win32' });
  assert.ok(Array.isArray(win.avisos));
});

test('0.18 · relevo lanzar por la línea de órdenes: en SECO por defecto, sale con 1 si se niega', () => {
  const root = dos();
  const f = retomar(root);
  const no = w('relevo', 'lanzar', '--root', root, '--me', 'sesion-a', '--retomar', f);
  assert.equal(no.status, 1);
  assert.match(no.stdout, /NO · no tienes autorrelevo/);
  assert.match(no.stdout, /No me relevo/);
  // Con autorrelevo probado, el resultado en seco dice qué lanzaría (o se niega por procesos reales de esta máquina).
  apuntarAutorrelevo({ root, me: 'sesion-a', plataforma: 'linux', tarea: 'wassup-autorrelevo', probado: true, existe: () => true });
  const j = JSON.parse(w('relevo', 'lanzar', '--root', root, '--me', 'sesion-a', '--retomar', f, '--json').stdout);
  assert.equal(j.deVerdad, false);
  assert.deepEqual(j.orden, ['systemctl', '--user', 'start', 'wassup-autorrelevo']);
});

// ---------- 0.18 · arreglos de la QA del 23-11 ----------

test('0.18 · MEDIA-1 · cuota --puerta acepta también el cuota.json de la barra de LV (semanal, cinco_horas, leido en segundos)', () => {
  const now = new Date('2026-11-23T10:00:00Z');
  const seg = Math.floor(now.getTime() / 1000);
  const lv = (o) => ({ semanal: 6, cinco_horas: null, reinicio_semanal: seg + 86400, ritmo: 1.32, nivel: 'ROJO', leido: seg - 60, por: 'mac', ...o });
  const r = puertaCuota({ registro: lv(), tope: 96, now });
  assert.equal(r.sigue, true, r.es);
  assert.match(r.es, /semanal 6 % < 96 %/);
  assert.equal(puertaCuota({ registro: lv({ semanal: 97 }), tope: 96, now }).sigue, false);
  assert.equal(puertaCuota({ registro: lv({ cinco_horas: 99 }), tope: 96, now }).sigue, false, 'cinco_horas ≥ 99 para');
  assert.equal(puertaCuota({ registro: lv({ cinco_horas: null }), tope: 96, now }).sigue, true, 'cinco_horas null = sin dato de 5 h, no para');
  assert.equal(puertaCuota({ registro: lv({ leido: seg - 40 * 60 }), tope: 96, now }).sigue, false, 'dato viejo (leido hace 40 min): se para');
  assert.equal(puertaCuota({ registro: lv({ leido: seg * 1000 - 60000 }), tope: 96, now }).sigue, true, 'leido también en milisegundos');
  assert.equal(puertaCuota({ registro: lv({ nivel: 'ROJO' }), tope: 96, nube: true, now }).sigue, false, '--nube en ROJO para');
  assert.equal(puertaCuota({ registro: lv({ leido: undefined }), tope: 96, now }).sigue, false, 'sin fecha: se para');
  assert.equal(puertaCuota({ registro: { semanal: 'seis', leido: seg }, tope: 96, now }).sigue, false, 'semanal sin número: sin dato');
  // El formato de Wassup sigue valiendo, y manda si vienen los dos.
  assert.equal(puertaCuota({ registro: { actualizado: '2026-11-23T09:55:00Z', semanal_pct: 50, semanal: 99, cinco_horas_pct: 1 }, tope: 96, now }).sigue, true);
});

test('0.18 · MEDIA-1 · cuota --puerta por la línea de órdenes con un cuota.json real de LV', () => {
  const root = dos();
  fs.writeFileSync(path.join(root, 'cuota.json'), JSON.stringify({ semanal: 6, cinco_horas: null, reinicio_semanal: 1796000400, ritmo: 1.32, nivel: 'ROJO', leido: Math.floor(Date.now() / 1000), por: 'mac' }));
  const r = w('cuota', '--root', root, '--puerta', '96');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^sigue · semanal 6 % < 96 % · ROJO/);
  assert.equal(w('cuota', '--root', root, '--puerta', '96', '--nube').status, 3, 'ROJO con --nube para');
});

test('0.18 · MEDIA-3 · comprobarTarea mira la plataforma de verdad (launchctl print · systemctl --user cat · schtasks /query)', () => {
  const llamadas = [];
  const ejecuta = (estado) => (cmd, args) => { llamadas.push([cmd, ...args]); return typeof estado === 'function' ? estado() : { status: estado }; };
  assert.equal(comprobarTarea({ plataforma: 'mac', tarea: 'wassup.x', plataformaActual: 'darwin', uid: 501, ejecutar: ejecuta(0) }).existe, true);
  assert.deepEqual(llamadas.at(-1), ['launchctl', 'print', 'gui/501/wassup.x']);
  assert.equal(comprobarTarea({ plataforma: 'linux', tarea: 'wassup.x', plataformaActual: 'linux', ejecutar: ejecuta(0) }).existe, true);
  assert.deepEqual(llamadas.at(-1), ['systemctl', '--user', 'cat', 'wassup.x']);
  assert.equal(comprobarTarea({ plataforma: 'windows', tarea: 'Wassup\\x', plataformaActual: 'win32', ejecutar: ejecuta(0) }).existe, true);
  assert.deepEqual(llamadas.at(-1), ['schtasks', '/query', '/tn', 'Wassup\\x']);
  const no = comprobarTarea({ plataforma: 'windows', tarea: 'zz', plataformaActual: 'win32', ejecutar: ejecuta(1) });
  assert.equal(no.existe, false);
  assert.match(no.motivo.es, /no existe/);
  assert.equal(comprobarTarea({ plataforma: 'linux', tarea: 'zz', plataformaActual: 'linux', ejecutar: ejecuta(() => ({ error: Object.assign(new Error('x'), { code: 'ENOENT' }) })) }).existe, false, 'sin la herramienta: no se da por buena');
  const otra = comprobarTarea({ plataforma: 'windows', tarea: 'zz', plataformaActual: 'darwin', ejecutar: ejecuta(0) });
  assert.equal(otra.existe, false, 'otra plataforma: no se puede comprobar aquí');
  assert.match(otra.motivo.es, /otra plataforma|esta máquina/);
});

test('0.18 · MEDIA-3 · --probado exige que la tarea o el guion existan en esta máquina', () => {
  const root = dos();
  assert.throws(() => apuntarAutorrelevo({ root, me: 'sesion-a', plataforma: 'linux', tarea: 'zz-no-existe', probado: true, existe: () => false }), /no existe|does not exist/);
  assert.equal(leerAutorrelevo(root, 'sesion-a'), null, 'si falla la comprobación no se apunta como probado');
  assert.equal(apuntarAutorrelevo({ root, me: 'sesion-a', plataforma: 'linux', tarea: 'zz-no-existe' }).probado, null, 'sin --probado se puede apuntar sin comprobar');
  const por = w('relevo', 'autorrelevo', '--root', root, '--me', 'sesion-a', '--tarea', 'zz-qa-tarea-que-no-existe', '--plataforma', process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux', '--probado');
  assert.equal(por.status, 1, por.stdout + por.stderr);
  assert.match(por.stderr, /no existe|does not exist/);
  assert.equal(leerAutorrelevo(root, 'sesion-a').probado, null);
  assert.throws(() => apuntarAutorrelevo({ root, me: 'sesion-a', plataforma: 'windows', guion: path.join(root, 'no-hay.ps1'), probado: true }), /no existe|does not exist/);
});

test('0.18 · MEDIA-2 · guion de autorrelevo: se apunta, y se lanza como hijo directo con el PID de la sesión (-Pid)', () => {
  const root = dos();
  const g = path.join(root, 'auto relevo.ps1');
  fs.writeFileSync(g, '# guion de ejemplo\n');
  const d = apuntarAutorrelevo({ root, me: 'sesion-a', plataforma: 'windows', guion: g, probado: true });
  assert.equal(d.guion, path.resolve(g));
  assert.equal(d.tarea ?? null, null);
  assert.equal(estadoAutorrelevo({ root, sesiones: ['sesion-a'] })[0].estado, 'ok', 'con guion probado cuenta como programado');
  assert.deepEqual(ordenGuion({ guion: 'C:\\r\\a.ps1', pid: 4321 }), ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'C:\\r\\a.ps1', '-Pid', '4321']);
  assert.deepEqual(ordenGuion({ guion: '/r/a.sh', pid: 4321 }), ['sh', '/r/a.sh', '4321']);
  assert.deepEqual(ordenGuion({ guion: '/r/a.mjs', pid: 7 }), [process.execPath, '/r/a.mjs', '7']);
  assert.deepEqual(ordenGuion({ guion: '/r/a.sh', pid: 7, args: ['--sesion', '{pid}'] }), ['sh', '/r/a.sh', '--sesion', '7'], 'el parámetro se puede cambiar');
  assert.throws(() => ordenGuion({ guion: '/r/a.sh', pid: 'x' }), /pid/i);
  // comprobarRelevo da la orden con el PID del claude de la sesión (o el forzado con sesionPid).
  const ok = comprobarRelevo({ root, me: 'sesion-a', retomar: retomar(root), procesos: PROCS.filter((p) => ![400, 700].includes(p.pid)), pid: 300, plataforma: 'win32' });
  assert.equal(ok.ok, true, JSON.stringify(ok.motivos));
  assert.deepEqual(ok.orden.slice(0, 6), ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.resolve(g)]);
  assert.deepEqual(ok.orden.slice(6), ['-Pid', '100']);
  const forzado = comprobarRelevo({ root, me: 'sesion-a', retomar: retomar(root), procesos: [], pid: 300, sesionPid: 9999, plataforma: 'win32' });
  assert.deepEqual(forzado.orden.slice(6), ['-Pid', '9999']);
  const sin = comprobarRelevo({ root, me: 'sesion-a', retomar: retomar(root), procesos: [], pid: 300, plataforma: 'win32' });
  assert.equal(sin.ok, false);
  assert.ok(sin.motivos.some((m) => /PID de la sesión/.test(m.es)), 'sin claude a la vista y sin --pid: no se lanza a ciegas');
  // El guion desaparece: se niega.
  fs.rmSync(g);
  assert.ok(comprobarRelevo({ root, me: 'sesion-a', retomar: retomar(root), procesos: [], pid: 300, sesionPid: 1, plataforma: 'win32' }).motivos.some((m) => /no existe/.test(m.es)));
});

test('0.18 · MEDIA-3 · relevo lanzar --de-verdad: salida 0 solo si se lanzó; con el guion roto o la tarea inexistente, 1 y lo dice', () => {
  const guionOk = (root, destino) => {
    const g = path.join(root, 'auto-ok.mjs');
    fs.writeFileSync(g, `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(destino)}, process.argv.slice(2).join(' ')); console.log('hecho');\n`);
    return g;
  };
  const rooter = () => {
    const root = dos();
    return { root, f: retomar(root) };
  };
  // 1) guion que funciona: lanzado, salida 0, y recibe el PID de la sesión (--pid).
  let { root, f } = rooter();
  const marca = path.join(root, 'marca.txt');
  apuntarAutorrelevo({ root, me: 'sesion-a', plataforma: 'linux', guion: guionOk(root, marca), probado: true });
  let r = w('relevo', 'lanzar', '--root', root, '--me', 'sesion-a', '--retomar', f, '--pid', String(process.pid), '--de-verdad');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /lanzado el autorrelevo/);
  assert.equal(fs.readFileSync(marca, 'utf8'), String(process.pid));
  // 2) guion que falla: NO lanzado, salida 1.
  ({ root, f } = rooter());
  const roto = path.join(root, 'auto-roto.mjs');
  fs.writeFileSync(roto, "console.error('fallo de ejemplo'); process.exit(3);\n");
  apuntarAutorrelevo({ root, me: 'sesion-a', plataforma: 'linux', guion: roto, probado: true });
  r = w('relevo', 'lanzar', '--root', root, '--me', 'sesion-a', '--retomar', f, '--pid', String(process.pid), '--de-verdad');
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout + r.stderr, /NO lanzado/);
  assert.doesNotMatch(r.stdout, /^lanzado el autorrelevo/m);
  // 3) tarea que no existe (fichero de autorrelevo escrito a mano, como «probado»): se niega, 1 y dice que no existe.
  ({ root, f } = rooter());
  fs.mkdirSync(path.join(root, 'autorrelevo'), { recursive: true });
  const pl = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux';
  fs.writeFileSync(path.join(root, 'autorrelevo', 'sesion-a.json'), JSON.stringify({ sesion: 'sesion-a', plataforma: pl, tarea: 'zz-qa-tarea-que-no-existe', probado: '2026-11-23' }));
  r = w('relevo', 'lanzar', '--root', root, '--me', 'sesion-a', '--retomar', f, '--pid', String(process.pid), '--de-verdad');
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /NO · .*no existe/);
  assert.doesNotMatch(r.stdout, /^lanzado el autorrelevo/m);
  // 4) lanzarOrden: la orden de la plataforma vuelve con error → no «lanzado».
  assert.equal(lanzarOrden({ orden: ['x', 'y'], ejecutar: () => ({ status: 1, stderr: 'Access denied' }) }).ok, false);
  assert.equal(lanzarOrden({ orden: ['x'], ejecutar: () => ({ error: Object.assign(new Error('no'), { code: 'ENOENT' }) }) }).ok, false);
  assert.equal(lanzarOrden({ orden: ['x'], ejecutar: () => ({ status: 0, stdout: 'ok' }) }).ok, true);
});

test('0.18 · BAJA-1 · autorrelevo no escribe en una carpeta que no es de Wassup (sin wassup.json)', () => {
  const vacia = fs.mkdtempSync(path.join(os.tmpdir(), 'wassup-018-sin-'));
  assert.throws(() => apuntarAutorrelevo({ root: vacia, me: 'sesion-a', plataforma: 'linux', tarea: 't' }), /wassup\.json/);
  assert.equal(fs.existsSync(path.join(vacia, 'autorrelevo')), false);
});

test('0.18 · cuota --puerta: 0 sigue, 3 para (tope, 5 h, dato viejo o ausente, --nube en ROJO/NEGRO)', () => {
  const now = new Date('2026-11-23T10:00:00Z');
  const reg = (o) => ({ esquema: 'wassup-cuota/1', actualizado: '2026-11-23T09:55:00Z', semanal_pct: 50, cinco_horas_pct: 10, ritmo: 1, nivel: 'VERDE', ...o });
  assert.equal(puertaCuota({ registro: reg(), tope: 96, now }).sigue, true);
  assert.equal(puertaCuota({ registro: reg({ semanal_pct: 96 }), tope: 96, now }).sigue, false);
  assert.equal(puertaCuota({ registro: reg({ cinco_horas_pct: 99 }), tope: 96, now }).sigue, false);
  assert.equal(puertaCuota({ registro: reg({ actualizado: '2026-11-23T08:00:00Z' }), tope: 96, now }).sigue, false, 'dato viejo: se para');
  assert.equal(puertaCuota({ registro: null, tope: 96, now }).sigue, false, 'sin dato: se para');
  assert.equal(puertaCuota({ registro: reg({ nivel: 'ROJO', semanal_pct: 88 }), tope: 96, now }).sigue, true, 'ROJO sin --nube sigue hasta el tope');
  assert.equal(puertaCuota({ registro: reg({ nivel: 'ROJO', semanal_pct: 88 }), tope: 96, nube: true, now }).sigue, false);
  assert.throws(() => puertaCuota({ registro: reg(), tope: 'mucho', now }), /tope|limit/);
  assert.throws(() => puertaCuota({ registro: reg(), tope: 0, now }), /tope|limit/);
});

test('0.18 · cuota --puerta por la línea de órdenes: ruta del cuota.json desde la config (sin rutas fijas)', () => {
  const root = dos({ cuota: { fichero: 'CUOTA/cuota.json' } });
  assert.equal(ficheroCuota(root, { cuota: { fichero: 'CUOTA/cuota.json' } }), path.join(root, 'CUOTA', 'cuota.json'));
  assert.equal(ficheroCuota(root, {}), path.join(root, 'cuota.json'));
  const sin = w('cuota', '--root', root, '--puerta', '96');
  assert.equal(sin.status, 3, 'sin fichero: para');
  fs.mkdirSync(path.join(root, 'CUOTA'));
  fs.writeFileSync(path.join(root, 'CUOTA', 'cuota.json'), JSON.stringify({ actualizado: new Date().toISOString(), semanal_pct: 40, cinco_horas_pct: 5, nivel: 'VERDE' }));
  const si = w('cuota', '--root', root, '--puerta', '96');
  assert.equal(si.status, 0, si.stderr);
  assert.match(si.stdout, /^sigue · semanal 40 % < 96 %/);
  assert.equal(w('cuota', '--root', root, '--puerta', '40').status, 3);
  assert.equal(w('cuota', '--root', root).status, 1, 'sin --puerta: uso');
});

test('0.18 · MEDIA-4 · ningún código interno de encargo (L-nnnn) en los ficheros del repo (solo los ejemplos L-000x)', () => {
  const RAIZ = path.resolve(path.dirname(SCRIPT), '..');
  const hallados = [];
  const recorre = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === '.git' || e.name === 'node_modules') continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) recorre(p);
      else if (!/\.(png|jpg|ico|gif|webp|bundle)$/i.test(e.name)) {
        const t = fs.readFileSync(p, 'utf8');
        for (const m of t.matchAll(/\bL-\d{3,5}\b/g)) if (!/^L-0{3}\d$/.test(m[0])) hallados.push(`${path.relative(RAIZ, p)}: ${m[0]}`);
      }
    }
  };
  recorre(RAIZ);
  assert.deepEqual(hallados, []);
});

test('0.18 · propuesta 4 del equipo · probarAutorrelevo: en seco, existe y su huella .sha256 coincide (si no, lo dice)', () => {
  const root = dos();
  assert.equal(probarAutorrelevo({ root, me: 'sesion-a' }).estado, 'sin apuntar');
  const g = path.join(root, 'auto.mjs');
  fs.writeFileSync(g, '// guion\n');
  apuntarAutorrelevo({ root, me: 'sesion-a', plataforma: 'linux', guion: g, probado: true });
  assert.equal(huellaGuion(g).estado, 'sin huella');
  let r = probarAutorrelevo({ root, me: 'sesion-a' });
  assert.equal(r.estado, 'ok');
  assert.ok(r.avisos.some((x) => /sin huella/.test(x.es)), 'sin .sha256: aviso, no fallo');
  const hex = crypto.createHash('sha256').update(fs.readFileSync(g)).digest('hex');
  fs.writeFileSync(`${g}.sha256`, `${hex}  auto.mjs\n`);
  assert.equal(huellaGuion(g).estado, 'coincide');
  assert.equal(probarAutorrelevo({ root, me: 'sesion-a' }).estado, 'ok');
  fs.writeFileSync(g, '// guion cambiado\n');
  r = probarAutorrelevo({ root, me: 'sesion-a' });
  assert.equal(r.estado, 'fallo');
  assert.ok(r.motivos.some((x) => /huella/.test(x.es)));
  // relevo lanzar también se niega con la huella distinta.
  const l = comprobarRelevo({ root, me: 'sesion-a', retomar: retomar(root), procesos: [], pid: 300, sesionPid: 1 });
  assert.ok(l.motivos.some((x) => /huella/.test(x.es)));
  fs.rmSync(g);
  assert.equal(probarAutorrelevo({ root, me: 'sesion-a' }).estado, 'fallo');
  // Una tarea: existencia (sustituible).
  apuntarAutorrelevo({ root, me: 'sesion-b', plataforma: 'linux', tarea: 'wassup-ar', probado: true, existe: () => true });
  assert.equal(probarAutorrelevo({ root, me: 'sesion-b', existe: () => true }).estado, 'ok');
  assert.equal(probarAutorrelevo({ root, me: 'sesion-b', existe: () => false }).estado, 'fallo');
});

test('0.18 · propuesta 3 del equipo · la lista de procesos largos incluye render y servidores', () => {
  for (const n of ['blender', 'comfyui', 'uvicorn', 'gunicorn', 'vite', 'jupyter']) assert.ok(PROCESOS_LARGOS.includes(n), n);
  const lista = [{ pid: 100, ppid: 1, args: 'claude' }, { pid: 200, ppid: 100, args: '/opt/blender/blender -b x.blend -a' }, { pid: 201, ppid: 100, args: 'python3 -m uvicorn app:app' }];
  assert.deepEqual(hijosSinDesacoplar({ procesos: lista, raiz: 100 }).map((p) => p.pid), [200, 201]);
});
