// Pruebas de la 0.16 (30-10-2026): un solo umbral de relevo, la Básica sin nombres reales y las propuestas W-xx del equipo · node --test "scripts/*.test.mjs"
// Datos de ejemplo genéricos: sesiones «sesion-a», «sesion-b»; ninguna ruta ni nombre real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  init, register, umbralRelevo, textoUmbral, crearBundle, importarBundle, basesDeBundle, avisoEntrega, reservar, liberarReserva,
  verReservas, cwdDeProceso, autorizacionDeOidas, pareceOrdenQa, ponerAlias, unread,
} from './wassup.mjs';

const SCRIPT = fileURLToPath(new URL('./wassup.mjs', import.meta.url));
const RAIZ = path.resolve(path.dirname(SCRIPT), '..');
const w = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { encoding: 'utf8' });
const dos = (extra = {}) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wassup-016-'));
  init({ root, name: 'sesion-a', lang: 'es', maquina: 'equipo-1', redIp: '192.0.2.10' });
  register({ root, by: 'sesion-a', name: 'sesion-b' });
  const f = path.join(root, 'wassup.json');
  fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), ...extra }, null, 2));
  return root;
};

test('0.16 · un solo umbral de relevo: relevo.umbralContexto, entero ≥ 10.000; lo demás es «sin fijar»', () => {
  assert.equal(umbralRelevo({ relevo: { umbralContexto: 600000 } }), 600000);
  assert.equal(umbralRelevo({ relevo: { umbralContexto: '200000' } }), 200000);
  for (const v of [undefined, null, '', 0, 9999, 150000.5, 'mucho', -200000]) assert.equal(umbralRelevo({ relevo: { umbralContexto: v } }), null, String(v));
  assert.equal(umbralRelevo({}), null);
  assert.match(textoUmbral({ relevo: { umbralContexto: 600000 } }), /600\.000 tokens .*el mismo para todas/);
  assert.match(textoUmbral({}), /sin fijar/);
  assert.match(textoUmbral({}, false), /not set/);
});

test('0.16 · relevo umbral, relevo plan y status dicen el MISMO umbral, el de la config', () => {
  const root = dos({ relevo: { umbralContexto: 600000, orden: ['sesion-b', 'sesion-a'] } });
  const u = w('relevo', 'umbral', '--root', root);
  assert.equal(u.status, 0, u.stderr);
  assert.match(u.stdout, /umbral de relevo: 600\.000 tokens/);
  assert.deepEqual(JSON.parse(w('relevo', 'umbral', '--root', root, '--json').stdout), { umbralContexto: 600000 });
  const p = w('relevo', 'plan', '--root', root);
  assert.match(p.stdout.split('\n')[0], /600\.000 tokens/);
  assert.match(p.stdout, /1\. sesion-b/);
  assert.match(w('status', '--root', root).stdout, /umbral de relevo: 600\.000 tokens/);
  // Sin fijar: lo dice, no se inventa una cifra.
  const sin = dos();
  assert.match(w('relevo', 'umbral', '--root', sin).stdout, /sin fijar/);
  assert.match(w('status', '--root', sin).stdout, /sin fijar/);
});

test('0.16 · la versión es la misma en el núcleo, las copias de los plugins y el marketplace', () => {
  const v = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
  const nucleo = v('scripts/wassup.mjs').match(/export const VERSION = '([^']+)'/)[1];
  assert.match(nucleo, /^\d+\.\d+\.\d+$/, 'versión con tres números (0.17: ya no se fija aquí la 0.16)');
  for (const f of ['plugins/wassup/skills/wassup/scripts/wassup.mjs', 'plugins/wassup-es/skills/wassup/scripts/wassup.mjs']) assert.equal(v(f), v('scripts/wassup.mjs'), f);
  for (const f of ['plugins/wassup/.claude-plugin/plugin.json', 'plugins/wassup-es/.claude-plugin/plugin.json']) assert.equal(JSON.parse(v(f)).version, nucleo, f);
  for (const p of JSON.parse(v('.claude-plugin/marketplace.json')).plugins) assert.equal(p.version, nucleo, p.name);
});

/*
 * W-C2 (auditoría del 22-10): ningún nombre real (clientes, personas, proyectos) en el árbol. La lista vive FUERA
 * del repo (WASSUP_NOMBRES o ~/.wassup/nombres-basica.txt, una por línea): en el repo no se escribe ninguno.
 * Sin la lista, la prueba se omite y lo dice.
 */
const LISTA = process.env.WASSUP_NOMBRES || path.join(os.homedir(), '.wassup', 'nombres-basica.txt');
test('0.16 · W-C2: ningún nombre de la lista externa en los ficheros del repo', { skip: !fs.existsSync(LISTA) && `sin lista de nombres (${LISTA})` }, async () => {
  const nombres = fs.readFileSync(LISTA, 'utf8').split(/\r?\n/).map((x) => x.trim()).filter((x) => x.length >= 3 && !x.startsWith('#'));
  const ficheros = execFileSync('git', ['-C', RAIZ, 'ls-files'], { encoding: 'utf8' }).split('\n').filter((f) => f && !/\.(png|jpg|ico|gif|webp)$/i.test(f));
  // Desde el repo de la Completa (que lleva por diseño los nombres de los rangos) solo cuentan los ficheros de la Básica.
  const herramienta = path.join(RAIZ, 'herramientas', 'preparar-basica.mjs');
  const { esDeBasica } = fs.existsSync(herramienta) ? await import(pathToFileURL(herramienta).href) : { esDeBasica: () => true };
  const hallados = [];
  for (const f of ficheros.filter(esDeBasica)) {
    const p = path.join(RAIZ, f);
    if (!fs.existsSync(p)) continue;
    const texto = fs.readFileSync(p, 'utf8').toLowerCase();
    for (const n of nombres) if (texto.includes(n.toLowerCase())) hallados.push(`${f}: «${n.slice(0, 2)}…»`);
  }
  assert.deepEqual(hallados, []);
});

// ---------- propuestas del equipo (W-xx, 30-10) ----------

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wassup-016-'));
const repo = (texto = 'uno') => {
  const r = tmp();
  const g = (...a) => execFileSync('git', ['-C', r, '-c', 'user.name=Prueba', '-c', 'user.email=prueba@example.invalid', ...a], { encoding: 'utf8' }).trim();
  g('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(r, 'a.txt'), `${texto}\n`);
  g('add', '.');
  g('commit', '-qm', 'base');
  const base = g('rev-parse', 'HEAD');
  g('switch', '-qc', 'rama-x');
  fs.writeFileSync(path.join(r, 'a.txt'), 'dos\n');
  g('commit', '-qam', 'cambio');
  return { r, g, base };
};

test('0.16 · W-C6: el bundle dice qué base necesita; importar la comprueba antes y dice cuál falta', () => {
  const { r, base } = repo();
  const destino = tmp();
  const inc = crearBundle({ repo: r, rango: `${base}..rama-x`, destino });
  assert.deepEqual(inc.necesita, [base]);
  assert.deepEqual(basesDeBundle(inc.fichero), [base]);
  const comp = crearBundle({ repo: r, rama: 'rama-x', completo: true, destino });
  assert.deepEqual(comp.necesita, []);
  assert.match(comp.fichero, /-completo\.bundle$/);
  // Un repo con otra historia: el incremental no entra y dice la base que falta; el completo, sí.
  // (otro contenido: con el mismo, en el mismo segundo, git daría el mismo commit base)
  const otro = repo('otra historia').r;
  assert.throws(() => importarBundle({ fichero: inc.fichero, sha256: inc.sha256, repo: otro, rama: 'rama-x' }), new RegExp(`falta la base .*${base.slice(0, 12)}.*completo`));
  assert.equal(importarBundle({ fichero: comp.fichero, sha256: comp.sha256, repo: otro, rama: 'rama-x' }).ref, 'refs/qa/rama-x');
  // El aviso de entrega lo dice también.
  assert.match(avisoEntrega({ repo: r, base, nuevo: 'rama-x', bundle: inc.fichero, sha: inc.sha256 }).texto, new RegExp(`Necesita: ${base.slice(0, 12)}`));
  assert.match(avisoEntrega({ repo: r, base, nuevo: 'rama-x', bundle: comp.fichero, sha: comp.sha256 }).texto, /Completo: no necesita/);
  // Por la línea de órdenes.
  const o = w('bundle', 'crear', '--repo', r, '--rango', `${base}..rama-x`, '--destino', tmp());
  assert.equal(o.status, 0, o.stderr);
  assert.match(o.stdout, new RegExp(`Necesita: ${base.slice(0, 12)}`));
});

test('0.16 · W-C5: reserva con --pid y «liberar» que para SOLO ese proceso, y solo si sigue en su carpeta', { skip: process.platform === 'win32' && 'sin carpeta de proceso en Windows' }, async () => {
  const root = dos();
  const carpeta = fs.realpathSync(tmp());
  const hijo = (await import('node:child_process')).spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { cwd: carpeta, stdio: 'ignore' });
  try {
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(cwdDeProceso(hijo.pid), carpeta);
    reservar({ root, me: 'sesion-a', recurso: 'puerto:9350', pid: hijo.pid });
    assert.equal(verReservas({ root })[0].pid, hijo.pid);
    assert.throws(() => reservar({ root, me: 'sesion-a', recurso: 'otro', pid: 999999 }), /ningún proceso/);
    // Otra sesión no lo libera.
    assert.throws(() => liberarReserva({ root, me: 'sesion-b', recurso: 'puerto:9350' }), /solo lo libera su dueño/);
    // Si el PID ya trabaja en otra carpeta (se ha reutilizado), no se para nada.
    const f = path.join(root, 'reservas.json');
    const l = JSON.parse(fs.readFileSync(f, 'utf8'));
    fs.writeFileSync(f, JSON.stringify({ ...l, 'puerto:9350': { ...l['puerto:9350'], cwd: '/otra/carpeta' } }));
    const parados = [];
    assert.throws(() => liberarReserva({ root, me: 'sesion-a', recurso: 'puerto:9350', matar: (p) => parados.push(p) }), /ya no es el de la reserva/);
    assert.deepEqual(parados, []);
    fs.writeFileSync(f, JSON.stringify(l));
    // El dueño, con la misma carpeta: se para ese PID y se suelta la reserva.
    const r = liberarReserva({ root, me: 'sesion-a', recurso: 'puerto:9350', matar: (p) => parados.push(p) });
    assert.deepEqual(parados, [hijo.pid]);
    assert.equal(r.parado, hijo.pid);
    assert.deepEqual(verReservas({ root }), []);
  } finally {
    hijo.kill();
  }
  // Un proceso que ya no está: solo se suelta la reserva.
  const root2 = dos();
  const corto = spawnSync(process.execPath, ['-e', 'console.log(process.pid)'], { encoding: 'utf8' });
  fs.writeFileSync(path.join(root2, 'reservas.json'), JSON.stringify({ gpu: { dueno: 'sesion-a', desde: 'x', caduca: '2999-01-01T00:00:00Z', pid: Number(corto.stdout), cwd: '/' } }));
  assert.deepEqual(liberarReserva({ root: root2, me: 'sesion-a', recurso: 'gpu', matar: () => assert.fail('no debe parar nada') }), { recurso: 'gpu', parado: null });
});

test('0.16 · W-03: una autorización dada por hecha sin decir si la viste tú avisa; con la línea «Autorización:», no', () => {
  for (const t of ['La titular ya ha puesto el ! en tu ventana', 'ya lo ha aprobado', 'tienes su ok para desplegar', 'she already approved it']) assert.equal(autorizacionDeOidas(t), true, t);
  for (const t of ['Autorización: me lo dicen\nya lo ha aprobado', 'Authorization: I saw it in my window\nalready approved', 'hay que pedir el ok', 'sin novedad']) assert.equal(autorizacionDeOidas(t), false, t);
  const root = dos();
  const r = w('send', '--root', root, '--from', 'sesion-a', '--to', 'sesion-b', '--subject', 'despliegue', '--body', 'Ya lo ha aprobado, adelante.');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /W-03/);
  const r2 = w('send', '--root', root, '--from', 'sesion-a', '--to', 'sesion-b', '--subject', 'despliegue', '--body', 'Ya lo ha aprobado.\nAutorización: me lo dicen');
  assert.doesNotMatch(r2.stderr, /W-03/);
});

test('0.16 · W-E1·W-04: una orden de QA sin paquete avisa; con --qa se comprueba el sha256 y la ruta va en el mensaje', () => {
  assert.equal(pareceOrdenQa('Te toca: haz la QA de la rama-x'), true);
  assert.equal(pareceOrdenQa(`Haz la QA: paquete con sha256 ${'a'.repeat(64)}`), false);
  assert.equal(pareceOrdenQa('La QA salió bien'), false);
  const root = dos();
  const r = w('send', '--root', root, '--from', 'sesion-a', '--to', 'sesion-b', '--subject', 'QA', '--body', 'Te toca: haz la QA de la rama-x.');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /W-E1/);
  const paq = path.join(tmp(), 'rama-x.bundle');
  fs.writeFileSync(paq, 'contenido');
  const sha = execFileSync(process.execPath, ['-e', `process.stdout.write(require('crypto').createHash('sha256').update(require('fs').readFileSync(${JSON.stringify(paq)})).digest('hex'))`], { encoding: 'utf8' });
  const mal = w('send', '--root', root, '--from', 'sesion-a', '--to', 'sesion-b', '--subject', 'QA', '--body', 'Haz la QA.', '--qa', paq, '--sha256', '0'.repeat(64));
  assert.notEqual(mal.status, 0);
  assert.match(mal.stderr, /no el que dices/);
  assert.notEqual(w('send', '--root', root, '--from', 'sesion-a', '--to', 'sesion-b', '--subject', 'QA', '--body', 'Haz la QA.', '--qa', path.join(tmp(), 'no-esta.bundle'), '--sha256', sha).status, 0);
  const bien = w('send', '--root', root, '--from', 'sesion-a', '--to', 'sesion-b', '--subject', 'QA', '--body', 'Haz la QA.', '--qa', paq, '--sha256', sha);
  assert.equal(bien.status, 0, bien.stderr);
  assert.doesNotMatch(bien.stderr, /W-E1/);
  const m = unread({ root, me: 'sesion-b' })[0].messages.at(-1);
  assert.match(w('show', '--root', root, '--de', 'sesion-a', '--num', String(m.n)).stdout, new RegExp(`Paquete: .*rama-x\\.bundle · sha256 ${sha}`));
});

test('0.16 · W-A1·W-02: status dice el nombre y la ref vigentes de cada sesión (alias.json)', () => {
  const root = dos();
  ponerAlias({ root, nombre: 'sesion-b', ref: 'ref-2', maquina: 'equipo-2' });
  ponerAlias({ root, nombre: 'sesion-c', ref: 'ref-9', estado: 'relevada' });
  const r = w('status', '--root', root);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /vigente sesion-b → ref-2 · equipo-2/);
  assert.doesNotMatch(r.stdout, /sesion-c →/);
});

test('0.16 · BAJA-1 de la QA: un --sha256 mal escrito no dice «falta», dice que no es válido', () => {
  const { r } = repo();
  assert.throws(() => importarBundle({ fichero: 'x.bundle', repo: r, rama: 'rama-x' }), /Falta --sha256/);
  assert.throws(() => importarBundle({ fichero: 'x.bundle', sha256: '00', repo: r, rama: 'rama-x' }), /no válido: tienen que ser 64 caracteres/);
});

test('0.16 · BAJA-2 de la QA: el aviso de W-03 dice que «Autorización:» va en una línea aparte', () => {
  const root = dos();
  const r = w('send', '--root', root, '--from', 'sesion-a', '--to', 'sesion-b', '--subject', 'x', '--body', 'Ya lo ha aprobado. Autorización: me lo dicen');
  assert.match(r.stderr, /W-03.*línea APARTE/);
});

test('0.16 · BAJA-1 de la QA: un --sha256 mal escrito no dice «falta», dice que no es válido', () => {
  const { r } = repo();
  assert.throws(() => importarBundle({ fichero: 'x.bundle', repo: r, rama: 'rama-x' }), /Falta --sha256/);
  assert.throws(() => importarBundle({ fichero: 'x.bundle', sha256: '00', repo: r, rama: 'rama-x' }), /no válido: tienen que ser 64 caracteres/);
});

test('0.16 · BAJA-2 de la QA: el aviso de W-03 dice que «Autorización:» va en una línea aparte', () => {
  const root = dos();
  const r = w('send', '--root', root, '--from', 'sesion-a', '--to', 'sesion-b', '--subject', 'x', '--body', 'Ya lo ha aprobado. Autorización: me lo dicen');
  assert.match(r.stderr, /W-03.*línea APARTE/);
});
