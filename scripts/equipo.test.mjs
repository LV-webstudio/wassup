// Pruebas de la 0.15 (senado del 19-10-2026): piezas de equipo · node --test "scripts/*.test.mjs"
// Datos de ejemplo genéricos: sesiones «sesion-a», «sesion-b»…; ninguna ruta ni nombre real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  apuntarFrase, avisoEntrega, cerrarCondicion, cerrarVentana, comprobarNorma, crearBundle, darDictamen, encolar, frasesVigentes,
  importarBundle, init, nuevoRecordatorio, pausar, pideAcuseEscrito, planRelevo, ponerAlias, ponerVigente, puertaDespliegue,
  rafagaDeCaidas, reanudar, recordatorioHecho, recordatoriosPendientes, register, relevar, reservar, resolverAlias, send,
  siguienteCodigo, soltarReserva, tomarDeCola, unread, verCola, verReservas, vigenteDe, writeAtomic,
} from './wassup.mjs';
import * as C from './hooks/c-acuse-recibido.mjs';
import { escaparCmd, lanzamiento, resolverOrden, vigilarPasada } from './wassup.mjs';

const SCRIPT = fileURLToPath(new URL('./wassup.mjs', import.meta.url));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wassup-015-'));
const w = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { encoding: 'utf8' });
const dos = () => {
  const root = tmp();
  init({ root, name: 'sesion-a', lang: 'es', maquina: 'equipo-1', redIp: '192.0.2.10' });
  register({ root, by: 'sesion-a', name: 'sesion-b' });
  init({ root, name: 'sesion-b', maquina: 'equipo-2', redIp: '192.0.2.11' });
  return root;
};
const repoGit = () => {
  const r = tmp();
  const g = (...a) => execFileSync('git', ['-C', r, '-c', 'user.name=Prueba', '-c', 'user.email=prueba@example.invalid', ...a], { encoding: 'utf8' }).trim();
  g('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(r, 'a.txt'), 'uno\n');
  g('add', '.');
  g('commit', '-qm', 'base');
  const base = g('rev-parse', 'HEAD');
  g('switch', '-qc', 'rama-x');
  fs.mkdirSync(path.join(r, 'tests'));
  fs.writeFileSync(path.join(r, 'tests', 'b.test.mjs'), 'ok\n');
  fs.writeFileSync(path.join(r, 'a.txt'), 'dos\n');
  g('add', '.');
  g('commit', '-qm', 'cambio con test');
  return { r, g, base, punta: g('rev-parse', 'HEAD') };
};

test('punto 7 · escritura atómica: sin .tmp sueltos y el fichero entero', () => {
  const d = tmp();
  const f = path.join(d, 'estado.json');
  for (let i = 0; i < 20; i++) writeAtomic(f, JSON.stringify({ i, relleno: 'x'.repeat(1000) }));
  assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).i, 19);
  assert.deepEqual(fs.readdirSync(d).filter((x) => x.endsWith('.tmp')), []);
});

test('L1 · códigos de mensaje con contador compartido, sin repetirse', () => {
  const root = dos();
  assert.equal(siguienteCodigo({ root, prefijo: 'l' }).codigo, '[L-0001]');
  assert.equal(siguienteCodigo({ root, prefijo: 'L' }).codigo, '[L-0002]');
  assert.equal(siguienteCodigo({ root, prefijo: 'P' }).codigo, '[P-0001]');
  assert.throws(() => siguienteCodigo({ root, prefijo: 'L1' }));
  // send --codigo antepone el código al asunto.
  const r = w('send', '--root', root, '--from', 'sesion-a', '--to', 'sesion-b', '--subject', 'hola', '--body', 'texto', '--codigo', 'L');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(unread({ root, me: 'sesion-b' })[0].messages[0].subject, '[L-0003] hola');
});

test('F4 · L3 · alias: el nombre vigente responde también por un alias o por su ref antigua', () => {
  const root = dos();
  ponerAlias({ root, nombre: 'sesion-b', ref: 'ref-1', maquina: 'equipo-2', otros: ['apodo-b'] });
  assert.equal(resolverAlias(root, 'apodo-b').nombre, 'sesion-b');
  relevar({ root, nombre: 'sesion-b', refNueva: 'ref-2' });
  const s = resolverAlias(root, 'ref-1');
  assert.equal(s.nombre, 'sesion-b');
  assert.equal(s.ref, 'ref-2');
  assert.deepEqual(s.anteriores.map((x) => x.ref), ['ref-1']);
  // send a un alias llega al buzón vigente.
  const r = w('send', '--root', root, '--from', 'sesion-a', '--to', 'apodo-b', '--subject', 'por alias', '--body', 'texto');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(unread({ root, me: 'sesion-b' })[0].messages[0].subject, 'por alias');
});

test('L2 · relevo: orden de turnos y la ventana vieja solo se cierra con permiso explícito', () => {
  const root = dos();
  ponerAlias({ root, nombre: 'sesion-a', ref: 'r-a' });
  assert.deepEqual(planRelevo({ root, config: { relevo: { orden: ['sesion-b', 'sesion-a'] } } }).map((x) => x.nombre), ['sesion-b', 'sesion-a']);
  const sin = cerrarVentana({ tty: '/dev/ttys004', config: {}, ejecutar: false });
  assert.equal(sin.cerrada, false);
  assert.match(sin.aviso, /cierra tú la ventana/);
  assert.throws(() => cerrarVentana({ tty: '/dev/disk1', config: { relevo: { cerrarVentana: true } } }));
  if (process.platform === 'darwin') assert.match(cerrarVentana({ tty: '/dev/ttys004', config: { relevo: { cerrarVentana: true } }, ejecutar: false }).guion, /ttys004/);
});

test('P1 · recordatorios: tras un relevo salen los futuros para programarlos y los pasados sin hacer', () => {
  const root = dos();
  const now = new Date('2026-10-19T10:00:00Z');
  nuevoRecordatorio({ root, me: 'sesion-a', hora: '2026-10-19T09:00:00Z', texto: 'pasado', now });
  const f = nuevoRecordatorio({ root, me: 'sesion-a', hora: '2026-10-19T16:00:00Z', texto: 'futuro', now });
  let r = recordatoriosPendientes({ root, me: 'sesion-a', now });
  assert.deepEqual(r.futuros.map((x) => x.texto), ['futuro']);
  assert.deepEqual(r.pasados.map((x) => x.texto), ['pasado']);
  recordatorioHecho({ root, me: 'sesion-a', id: f.id });
  r = recordatoriosPendientes({ root, me: 'sesion-a', now });
  assert.equal(r.futuros.length, 0);
  assert.throws(() => nuevoRecordatorio({ root, me: 'sesion-a', hora: 'mañana', texto: 'x' }));
});

test('P2 · frases de autorización: valen en su ventana y caducan al relevarla', () => {
  const root = dos();
  apuntarFrase({ root, me: 'sesion-a', ventana: 'ref-1', alcance: 'despliegue de la rama x', texto: 'sí, despliega' });
  assert.equal(frasesVigentes({ root, me: 'sesion-a', ventana: 'ref-1' }).vigentes.length, 1);
  const otra = frasesVigentes({ root, me: 'sesion-a', ventana: 'ref-2' });
  assert.equal(otra.vigentes.length, 0);
  assert.equal(otra.caducadas.length, 1);
  assert.throws(() => apuntarFrase({ root, me: 'sesion-a', texto: 'sin ventana' }));
});

test('C2 · P5 · aviso de entrega: diff, tests tocados y cifras comprobadas o no', () => {
  const { r, base, punta } = repoGit();
  const a = avisoEntrega({ repo: r, base, nuevo: punta, sustituye: 'abc1234', comprobado: '24/24' });
  assert.match(a.texto, /sustituye a abc1234/);
  assert.deepEqual(a.tests.map((x) => x.fichero), ['tests/b.test.mjs']);
  assert.match(a.texto, /Cifras comprobadas por quien entrega: 24\/24/);
  assert.match(avisoEntrega({ repo: r, base, nuevo: punta, segunSubagente: '10/10' }).texto, /según el subagente/);
  assert.match(avisoEntrega({ repo: r, base, nuevo: punta }).texto, /SIN COMPROBAR/);
});

test('C1 · F1 · E6 · bundle: se crea en local, se copia con su sha, queda VIGENTE y se importa a refs/qa/', () => {
  const root = dos();
  const { r, base } = repoGit();
  const destino = tmp();
  const c = crearBundle({ repo: r, rango: `${base}..rama-x`, destino, root, por: 'sesion-a' });
  assert.ok(fs.existsSync(c.fichero));
  assert.match(c.sha256, /^[0-9a-f]{64}$/);
  assert.equal(vigenteDe({ root, rama: 'rama-x' }).sha256, c.sha256);
  assert.match(fs.readFileSync(path.join(root, 'VIGENTE.md'), 'utf8'), /\*\*VIGENTE\*\*/);
  // Un vigente nuevo de la misma rama deja el anterior obsoleto.
  ponerVigente({ root, rama: 'rama-x', hash: 'abcdef1', por: 'sesion-b' });
  assert.equal(vigenteDe({ root, rama: 'rama-x' }).hash, 'abcdef1');
  assert.match(fs.readFileSync(path.join(root, 'VIGENTE.md'), 'utf8'), /obsoleto/);
  // Importar: con el sha bueno, a refs/qa/<rama>; con uno malo, no.
  // El repo de la QA es un espejo que ya tiene la base (como el de verdad).
  const qa = tmp();
  execFileSync('git', ['clone', '-q', '--no-local', '--branch', 'main', r, qa]);
  execFileSync('git', ['-C', qa, 'reset', '-q', '--hard', base]);
  assert.throws(() => importarBundle({ fichero: c.fichero, sha256: c.sha256, repo: tmp(), rama: 'rama-x' }), /falta la base/);
  assert.throws(() => importarBundle({ fichero: c.fichero, sha256: '0'.repeat(64), repo: qa, rama: 'rama-x' }), /no coincide/);
  const i = importarBundle({ fichero: c.fichero, sha256: c.sha256, repo: qa, rama: 'rama-x', worktree: path.join(tmp(), 'wt') });
  assert.equal(i.ref, 'refs/qa/rama-x');
  assert.equal(i.hash, c.hash);
  assert.ok(fs.existsSync(path.join(i.worktree, 'tests', 'b.test.mjs')));
  assert.equal(execFileSync('git', ['-C', qa, 'branch', '--list', 'rama-x'], { encoding: 'utf8' }).trim(), '');
});

test('F2 · cola: lo que lleva más de 48 h sin tocar es VIEJO y no se toma sin confirmar', () => {
  const root = dos();
  const hace3dias = new Date(Date.now() - 72 * 3600e3);
  const vieja = encolar({ root, por: 'sesion-a', texto: 'encargo antiguo', now: hace3dias });
  const nueva = encolar({ root, por: 'sesion-a', texto: 'encargo de hoy' });
  assert.deepEqual(verCola({ root }).map((e) => e.vieja), [true, false]);
  assert.throws(() => tomarDeCola({ root, por: 'sesion-b', id: vieja.id }), /VIEJO/);
  assert.equal(tomarDeCola({ root, por: 'sesion-b', id: vieja.id, confirmo: true }).estado, 'en curso');
  assert.equal(tomarDeCola({ root, por: 'sesion-b', id: nueva.id }).estado, 'en curso');
});

test('F3 · reservas: un recurso tiene un dueño; caducada, otro la puede tomar', () => {
  const root = dos();
  reservar({ root, me: 'sesion-a', recurso: 'puerto:9350', horas: 1, tarea: 'e2e' });
  assert.throws(() => reservar({ root, me: 'sesion-b', recurso: 'puerto:9350' }), (e) => e.code === 3);
  assert.throws(() => soltarReserva({ root, me: 'sesion-b', recurso: 'puerto:9350' }));
  assert.equal(soltarReserva({ root, me: 'sesion-a', recurso: 'puerto:9350' }).soltada, true);
  reservar({ root, me: 'sesion-a', recurso: 'emulador', horas: 1, now: new Date(Date.now() - 2 * 3600e3) });
  assert.equal(verReservas({ root })[0].caducada, true);
  assert.equal(reservar({ root, me: 'sesion-b', recurso: 'emulador' }).dueno, 'sesion-b');
  // Por la línea de órdenes, ocupado sale con código 3.
  const r = w('reserva', 'tomar', '--root', root, '--me', 'sesion-a', '--recurso', 'emulador');
  assert.equal(r.status, 3, r.stderr);
});

test('C6 · pausa: deja escrito qué queda a medias, con los cambios sin commit', () => {
  const root = dos();
  const { r } = repoGit();
  fs.writeFileSync(path.join(r, 'a.txt'), 'a medias\n');
  const p = pausar({ root, me: 'sesion-a', motivo: 'URGENTE de la coordinadora', repo: r, aMedias: 'la prueba del paso 3' });
  assert.equal(p.sinCommit, 1);
  assert.match(p.texto, /Cambios sin commit \(1\)/);
  assert.match(p.texto, /la prueba del paso 3/);
  assert.equal(reanudar({ root, me: 'sesion-a' }).habia, true);
  assert.equal(reanudar({ root, me: 'sesion-a' }).habia, false);
});

test('E1 · dictamen y puerta de despliegue por hash', () => {
  const root = dos();
  assert.equal(puertaDespliegue({ root, hash: 'abc1234' }).abierta, false);
  darDictamen({ root, por: 'sesion-b', hash: 'abc1234def', veredicto: 'APTO-CON-CONDICION', condiciones: ['comprobar el dato vivo'] });
  assert.equal(puertaDespliegue({ root, hash: 'abc1234' }).abierta, false);
  cerrarCondicion({ root, hash: 'abc1234def', n: 1, por: 'sesion-a' });
  assert.equal(puertaDespliegue({ root, hash: 'abc1234' }).abierta, true);
  darDictamen({ root, por: 'sesion-b', hash: 'fff0000', veredicto: 'NO-APTO' });
  assert.equal(puertaDespliegue({ root, hash: 'fff0000' }).abierta, false);
  assert.throws(() => darDictamen({ root, por: 'sesion-b', hash: 'abc', veredicto: 'APTO' }));
  assert.throws(() => darDictamen({ root, por: 'sesion-b', hash: 'abc1234', veredicto: 'APTO-CON-CONDICION' }));
  // Por la línea de órdenes: --condicion repetible y la puerta con su código de salida.
  assert.equal(w('dictamen', '--root', root, '--por', 'sesion-b', '--hash', '1234567', '--veredicto', 'APTO-CON-CONDICION', '--condicion', 'uno', '--condicion', 'dos').status, 0);
  const puerta = w('dictamen', '--root', root, '--puerta', '--hash', '1234567');
  assert.equal(puerta.status, 1);
  assert.match(puerta.stdout, /2 condición/);
});

test('E2 · vigía: una ráfaga de caídas del emulador marca la pasada INVÁLIDA', () => {
  const sano = Array.from({ length: 100 }, (_, i) => `✓ prueba ${i}`);
  assert.equal(rafagaDeCaidas(sano), null);
  const caidas = [...sano.slice(0, 10), ...Array.from({ length: 6 }, () => 'Error: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:9350')];
  assert.equal(rafagaDeCaidas(caidas).caidas, 5);
  // Sueltas y lejos unas de otras no cuentan como ráfaga.
  const sueltas = Array.from({ length: 400 }, (_, i) => (i % 80 === 0 ? 'Could not reach Cloud Firestore backend' : 'ok'));
  assert.equal(rafagaDeCaidas(sueltas), null);
  const r = w('vigia', '--umbral', '3', '--', process.execPath, '-e', "for (let i = 0; i < 5; i++) console.log('ERR_CONNECTION_REFUSED'); setTimeout(() => {}, 5000)");
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /PASADA INVÁLIDA/);
  assert.equal(w('vigia', '--', process.execPath, '-e', "console.log('todo bien')").status, 0);
});

test('F6 · una norma no se relaja por mensaje sin la frase de la persona responsable', () => {
  assert.equal(comprobarNorma('Revisión hecha, 3 hallazgos.').ok, true);
  assert.equal(comprobarNorma('Propongo relajar la norma de no subir a GitHub.').ok, false);
  assert.equal(comprobarNorma('Propongo relajar la norma. Frase: «sí, relájala» (2026-10-19, ventana ref-1)').ok, true);
  const root = dos();
  const r = w('send', '--root', root, '--from', 'sesion-a', '--to', 'sesion-b', '--subject', 'cambio', '--body', 'Ya no hace falta la norma de la frase para desplegar: quítala.');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /F6/);
  assert.throws(() => send({ root, from: 'sesion-a', to: 'sesion-b', subject: 's', body: 'quitar la regla del dictamen', comprobarPrueba: true }));
});

test('F5 · acuse automático; el escrito, solo cuando cambia el encargo', () => {
  assert.equal(pideAcuseEscrito('[L-1] Gracias, todo correcto.'), false);
  assert.equal(pideAcuseEscrito('[L-2] URGENTE: deja lo que estés haciendo.'), true);
  assert.equal(pideAcuseEscrito('Acuse de una línea.'), true);
  assert.equal(pideAcuseEscrito('URGENTE, pero sin acuse.'), false);
  const cross = (de, t) => `<cross-session-message from="x" from-name="${de}">${t}</cross-session-message>`;
  const ctx = (p) => C.decidir({ prompt: p }, { carpeta: undefined }).hookSpecificOutput.additionalContext;
  assert.match(ctx(cross('sesion-a', 'Gracias.')), /basta el RECIBIDO/);
  assert.match(ctx(cross('sesion-a', 'URGENTE: antes que nada, esto.')), /acuse escrito de una línea/);
  // unread --acusar deja leído y dice cuál pide acuse escrito.
  const root = dos();
  send({ root, from: 'sesion-a', to: 'sesion-b', subject: 'gracias', body: 'todo bien' });
  send({ root, from: 'sesion-a', to: 'sesion-b', subject: 'URGENTE', body: 'cambia de tarea' });
  const r = w('unread', '--root', root, '--me', 'sesion-b', '--acusar');
  assert.match(r.stdout, /#1 · gracias · acusado solo/);
  assert.match(r.stdout, /#2 · URGENTE · ACUSE ESCRITO/);
  assert.equal(unread({ root, me: 'sesion-b' }).length, 0);
});

test('punto 7 · veto rápido: empate o 2 rondas sin mayoría → se suspende y se escala', async () => {
  const { estadoVotacion } = await import('./wassup.mjs');
  assert.equal(estadoVotacion({ ronda: 1, si: 3, no: 1 }).estado, 'aprobada');
  assert.equal(estadoVotacion({ ronda: 1, si: 1, no: 3 }).estado, 'rechazada');
  assert.deepEqual(estadoVotacion({ ronda: 1, si: 2, no: 2 }), { estado: 'suspendida', escalar: true, motivo: 'empate' });
  assert.equal(estadoVotacion({ ronda: 1, si: 1, no: 1, matiz: 0 }).motivo, 'empate');
  assert.equal(estadoVotacion({ ronda: 1, si: 0, no: 0 }).estado, 'abierta');
  assert.equal(estadoVotacion({ ronda: 2, si: 0, no: 0 }).escalar, true);
  const r = w('senado', '--propuesta', 'P1', '--ronda', '1', '--si', '2', '--no', '2');
  assert.equal(r.status, 4);
  assert.match(r.stdout, /SUSPENDIDA \(empate\): «P1»/);
});

test('revisión cruzada · MEDIA-1: el vigía lanza sin shell; en Windows, .cmd y .bat por cmd.exe con cada argumento escapado', () => {
  assert.deepEqual(lanzamiento(['node', '-e', 'console.log("a b")'], 'darwin'), ['node', ['-e', 'console.log("a b")'], { shell: false }]);
  assert.deepEqual(lanzamiento(['node.exe', '-e', 'x'], 'win32')[2], { shell: false });
  const [orden, args, op] = lanzamiento(['npx.cmd', 'playwright', 'test', '--grep', 'a "b" & c'], 'win32');
  assert.match(orden, /cmd(\.exe)?$/i);
  assert.deepEqual(args.slice(0, 3), ['/d', '/s', '/c']);
  assert.equal(op.windowsVerbatimArguments, true);
  // Las comillas, el & y los espacios quedan dentro de su argumento (no se pueden inyectar órdenes).
  assert.equal(escaparCmd('a "b" & c'), '^"a^ \\^"b\\^"^ ^&^ c^"');
  assert.ok(!/(^|[^^])&/.test(args[3]), 'ningún & sin escapar');
});

test('re-QA · MEDIA-1: en Windows, npx se resuelve con PATH y PATHEXT, el .cmd va por su ruta completa y con el escape doblado', () => {
  const bin = tmp();
  fs.writeFileSync(path.join(bin, 'npx.cmd'), '@node "%~dp0\\npx-cli.js" %*\r\n');
  fs.writeFileSync(path.join(bin, 'node.exe'), '');
  const env = { PATH: `${tmp()};${bin}`, PATHEXT: '.COM;.EXE;.BAT;.CMD', ComSpec: 'C:\\Windows\\system32\\cmd.exe' };
  assert.equal(resolverOrden('npx', { env }), path.join(bin, 'npx.cmd'));
  assert.equal(resolverOrden('npx.cmd', { env }), path.join(bin, 'npx.cmd'));
  assert.equal(resolverOrden('node', { env }), path.join(bin, 'node.exe'));
  assert.equal(resolverOrden('no-existe', { env }), null);
  // npx a secas (antes, ENOENT): cmd.exe con la ruta completa del shim, para que su %~dp0 apunte a su carpeta.
  const [orden, args, op] = lanzamiento(['npx', 'playwright', 'test'], 'win32', { env });
  assert.equal(orden, env.ComSpec);
  assert.deepEqual(args.slice(0, 3), ['/d', '/s', '/c']);
  assert.equal(op.windowsVerbatimArguments, true);
  assert.ok(args[3].startsWith(`"${path.join(bin, 'npx.cmd').replace(/([()\][%!^"`<>&|;, *?])/g, '^$1')} `), args[3]);
  // Un .exe va directo, por su ruta, sin shell.
  assert.deepEqual(lanzamiento(['node', '-v'], 'win32', { env }), [path.join(bin, 'node.exe'), ['-v'], { shell: false }]);
  // El argumento hostil de la re-QA: con el escape doblado, el %* del shim lo vuelve a leer y aún queda escapado.
  const hostil = lanzamiento(['npx', 'ruta\\"con', 'x & echo INYECTADO > f'], 'win32', { env })[1][3];
  assert.ok(hostil.endsWith(` ${escaparCmd('ruta\\"con', true)} ${escaparCmd('x & echo INYECTADO > f', true)}"`), hostil);
  assert.equal(escaparCmd('a & b', true), '^^^"a^^^ ^^^&^^^ b^^^"');
  // Quitar una capa de ^ (lo que hace cmd /c) deja exactamente el escape simple, que el shim vuelve a leer.
  assert.equal(escaparCmd('x & echo I > f', true).replace(/\^(.)/g, '$1'), escaparCmd('x & echo I > f'));
});

test('re-QA · MEDIA-1: si la orden no existe, el vigía sale limpio con 127 y un mensaje, sin traza', async () => {
  let texto = '';
  const r = await vigilarPasada({ cola: ['orden-que-no-existe-wassup-015'], umbral: 5, ventana: 50, salida: { write: (b) => (texto += b) } });
  assert.equal(r.codigo, 127);
  assert.equal(r.error, 'ENOENT');
  assert.match(texto, /no se puede lanzar «orden-que-no-existe-wassup-015»: ENOENT/);
});

test('re-QA · BAJA: importar borra su copia wassup-qa-* también cuando falla', () => {
  const qa = () => new Set(fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('wassup-qa-')));
  const f = path.join(tmp(), 'x.bundle');
  fs.writeFileSync(f, 'no es un bundle');
  const antes = qa();
  assert.throws(() => importarBundle({ fichero: f, sha256: '0'.repeat(64), repo: tmp(), rama: 'r' }), /no coincide/);
  assert.deepEqual([...qa()].filter((n) => !antes.has(n)), []);
});

test('revisión cruzada · BAJAS: F6 con --no-relaja, excepción a la norma, importar sin adivinar la rama', () => {
  assert.equal(comprobarNorma('Propongo una excepción a la norma de GitHub.').ok, false);
  const root = dos();
  const bloq = w('send', '--root', root, '--from', 'sesion-a', '--to', 'sesion-b', '--subject', 'arreglo', '--body', 'Arreglo: quitar el tope de la regla vieja del parser.');
  assert.equal(bloq.status, 1);
  assert.match(bloq.stderr, /--no-relaja/);
  const ok = w('send', '--root', root, '--from', 'sesion-a', '--to', 'sesion-b', '--subject', 'arreglo', '--body', 'Arreglo: quitar el tope de la regla vieja del parser.', '--no-relaja');
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stderr, /confirmado con --no-relaja/);
  // importar: si el bundle no trae la rama pedida y trae varias, no elige una al azar.
  const { r, g, base } = repoGit();
  g('branch', 'otra-y');
  const b = path.join(tmp(), 'dos.bundle');
  execFileSync('git', ['-C', r, 'bundle', 'create', b, `${base}..rama-x`, `${base}..otra-y`]);
  const sha = (f) => execFileSync('shasum', ['-a', '256', f], { encoding: 'utf8' }).split(' ')[0];
  const qa = tmp();
  execFileSync('git', ['clone', '-q', '--no-local', '--branch', 'main', r, qa]);
  if (process.platform !== 'win32') assert.throws(() => importarBundle({ fichero: b, sha256: sha(b), repo: qa, rama: 'no-existe' }), /trae: /);
});
