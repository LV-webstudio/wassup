// Vista «araña» (por defecto): cada sesión es una nube de puntos y su araña muestra lo que hace. Solo informa.
// Canvas 2D sin dependencias. Las capas de cada nube (frente y fondo) se pintan UNA vez; por fotograma solo se
// reparten en franjas que ondulan (campo de flujo barato) y titilan unos pocos puntos. Pools fijos, sin objetos por
// fotograma, sin shadowBlur en el bucle (el brillo de las etiquetas se pinta al cambiar el texto, no cada fotograma).
import {
  PARAMS_ESTADO, CIAN, NARANJA, MAX_SESIONES, estadoEfectivo, accionEvento, pulsosDe, brilloTokens, nuevosEventos,
  puntosPorNube, repartoCapas, radioNube, centrosNubes, generarNubeArana, etiquetaArana, contarRecientes, ritmoDe,
  siguienteEscala, UMBRAL_RAFAGA, cambioSubagente, SUB_TTL_SIN_ID_MS, SUB_TTL_CON_ID_MS,
} from "./lib/arana.js";
import { unaPorSesion, semillaDe } from "./lib/constelacion.js";

const MONO = `ui-monospace,"Cascadia Mono","Consolas","SFMono-Regular",Menlo,monospace`;
const NPATAS = 24;
const MAX_PULSOS = 24;
const MAX_SUBS = 6;
const MAX_ANIMADOS = 60; // por lote; el recuento de ev/min va aparte y no tiene tope
const MAX_CHISPAS = 16;
const NUM = ["patas", "recogidas", "onda", "nube", "respira", "visible", "rotas", "titubeo"];
const BLANCO = [214, 230, 255]; // puntos blancos fríos
const FONDO = "#03060c"; // negro azulado
const CHISPA = [255, 236, 190];
const STRIDE = 10; // por pata: raíz(2), rodilla(2), punta(2), velocidades de rodilla(2) y de punta(2)
const FRANJAS_FRENTE = 12;
const FRANJAS_FONDO = 8;
const MAX_VIAJEROS = 8; // luz que recorre los hilos de la red aunque no haya eventos
const MAX_PAQUETES = 48; // modo red: paquetes entre arañas
// Color de cada sesión (14-10): cuerpo, patas y letras. Ni cian ni ámbar, que son de ESTADO (van en el halo).
const COLOR_SESION = {}; // sin colores fijos: cada sesión toma uno de la paleta por su nombre
const COLORES_EXTRA = [[240, 140, 220], [200, 220, 120], [255, 170, 120], [150, 230, 230]];
// Contorno del halo por estado (BAJA de la QA de v3: un halo del mismo tono que el cuerpo se distinguía poco). Además del color: trazo propio y un borde oscuro debajo.
const TRAZO_HALO = { esperando_titular: [8, 5], esperando_turno: [2, 4], esperando_recurso: [5, 3], cortada: [11, 4] };
const SEGS = 128; // contador de eventos REALES por segundo (no solo los animados)
const NPATAS_MINI = 12;

const mezcla = (a, b, t) => a + (b - a) * t;
const ruido = (s, t) => Math.sin(t * 0.9 + s * 12.9) * 0.6 + Math.sin(t * 2.3 + s * 4.1) * 0.3 + Math.sin(t * 5.1 + s * 7.7) * 0.1;
const rgb = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
function azar(semilla) { let s = semilla >>> 0 || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
// Campo de flujo: desplazamiento horizontal (px) de la franja a altura yn (0..1) de la capa; barato y suave, como humo.
const flujo = (yn, t, fase) => Math.sin(yn * 5.1 + t * 0.55 + fase) * 0.6 + Math.sin(yn * 11.7 - t * 0.9 + fase * 1.7) * 0.4;

export function iniciarArana(lienzo) {
  const ctx = lienzo.getContext("2d", { alpha: false });
  const quieto = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false, addEventListener() {} };
  let W = 0, H = 0, DPR = 1;
  let visible = true;
  let raf = 0;
  let anterior = 0;
  let tiempo = 0;
  let sesiones = [];
  const vistos = new Map();
  let primera = true;
  const chispas = [];
  for (let i = 0; i < MAX_CHISPAS; i++) chispas.push({ act: false, de: null, a: null, t: 0, curva: 0 });
  // Medida y adaptación: fps reales cada 0,5 s; si bajan de 50 durante 2 s, se reduce el nº de puntos.
  let verFps = typeof location !== "undefined" && /[?&]fps\b/.test(location.search || "");
  let escala = 1, segBajo = 0, fps = 0, cuadros = 0, acum = 0, puntosTotal = 0, jitter = 0;
  let viñeta = null, grano = null, patronGrano = null, polvo = null;
  // Modo «red» (tecla R; la vista por defecto sigue siendo la constelación): las arañas en las esquinas, unidas por
  // hilos con paquetes al ritmo de los ev/min reales de cada sesión.
  let modoRed = typeof location !== "undefined" && /[?&]red\b/.test(location.search || "");
  const paquetes = [];
  for (let i = 0; i < MAX_PAQUETES; i++) paquetes.push({ act: false, de: null, a: null, k: 0, u: 0, v: 0.4 });

  // Sprites de brillo, con clave numérica (5 bits por canal) para no crear cadenas por llamada.
  const sprites = new Map();
  function sprite(c) {
    const k = ((c[0] >> 3) << 10) | ((c[1] >> 3) << 5) | (c[2] >> 3);
    let s = sprites.get(k);
    if (s) return s;
    if (sprites.size > 300) sprites.clear();
    s = document.createElement("canvas");
    s.width = s.height = 32;
    const g = s.getContext("2d");
    const col = `${(c[0] >> 3) << 3},${(c[1] >> 3) << 3},${(c[2] >> 3) << 3}`;
    const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, `rgba(${col},1)`); r.addColorStop(0.3, `rgba(${col},.5)`); r.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = r; g.fillRect(0, 0, 32, 32);
    sprites.set(k, s);
    return s;
  }
  function brillo(x, y, rad, c, a) {
    if (a <= 0.01) return;
    ctx.globalAlpha = a > 1 ? 1 : a;
    ctx.drawImage(sprite(c), x - rad, y - rad, rad * 2, rad * 2);
  }

  function crearSesion(nombre) {
    const semilla = semillaDe(nombre);
    const r = azar(semilla + 99);
    const s = {
      sesion: nombre, titulo: "", estadoLatido: "sin_datos", forzado: null, forzadoHasta: 0, estado: "sin_datos",
      semilla, fase: (semilla % 628) / 100, cx: 0, cy: 0, R: 100, k: 1, puntos: 0, dpr: 0, nube: null, capa: null, lado: 0,
      fondo: null, capaF: null, ladoF: 0,
      titilan: new Uint16Array(0), tf: new Float32Array(0), tfase: new Float32Array(0),
      e: { color: [110, 118, 132] }, brilloTok: 0, destello: 0, ritmo: 0, rt: 0,
      ofx: (r() - 0.5) * 0.5, ofy: (r() - 0.5) * 0.4,
      tx: 0, ty: 0, cos: 1, sin: 0, esc: 1, ax: 0, ay: 0, amp: 3,
      px2: new Float32Array(NPATAS), py2: new Float32Array(NPATAS), // puntas de las patas en pantalla (para los pulsos)
      patas: new Float32Array(NPATAS * STRIDE), patasListas: false,
      pulsos: [], subs: [], onda: { act: false, t: 0 }, ultOnda: -1e9,
      anillo: new Float64Array(256).fill(-1e9), nAnillo: 0, // marcas de tiempo de los eventos (ring de 256)
      l1: "", l2: "", l3: "", lx: 0, ly: 0, etqEn: -1, evMin: 0, etq: null, etqClave: "",
      colSes: COLOR_SESION[nombre] || COLORES_EXTRA[semilla % COLORES_EXTRA.length],
      viajeros: [], proxAmbiente: 2 + r() * 3, emitir: 0, evRed: 0,
      cubos: new Float32Array(SEGS), cuboSeg: new Float64Array(SEGS).fill(-1), usaInicio: false, ultFinMs: -1e15,
    };
    for (let i = 0; i < MAX_VIAJEROS; i++) s.viajeros.push({ h: 0, u: 1, v: 1 });
    for (const c of NUM) s.e[c] = PARAMS_ESTADO.sin_datos[c];
    for (let i = 0; i < MAX_PULSOS; i++) s.pulsos.push({ act: false, pata: 0, dest: 0, t: 0, v: 1, c: CIAN, f: 1 });
    for (let i = 0; i < MAX_SUBS; i++) s.subs.push({ act: false, ang: 0, giro: 0, vida: 0, fin: false, id: "", visto: 0, fase: 0 });
    return s;
  }

  // Capa de puntos y malla, pintada una vez. `fondo`: puntos más pequeños y tenues.
  function pintarCapa(nube, R, previo, fondo) {
    const lado = Math.ceil(R * 2.2);
    const c = previo && previo.width === Math.ceil(lado * DPR) ? previo : document.createElement("canvas");
    c.width = c.height = Math.ceil(lado * DPR);
    const g = c.getContext("2d");
    g.scale(DPR, DPR); g.translate(lado / 2, lado / 2);
    const { x, y, b, hilos, nHilos, n } = nube;
    g.strokeStyle = fondo ? "rgba(170,195,235,0.04)" : "rgba(190,212,245,0.075)"; g.lineWidth = fondo ? 0.5 : 0.6; g.beginPath();
    for (let i = 0; i < nHilos; i++) { const a = hilos[2 * i], d = hilos[2 * i + 1]; g.moveTo(x[a], y[a]); g.lineTo(x[d], y[d]); }
    g.stroke();
    const a0 = fondo ? 0.55 : 1;
    for (let i = 0; i < n; i++) {
      g.fillStyle = `rgba(214,230,255,${(b[i] * a0).toFixed(2)})`;
      const w = fondo ? 0.8 : b[i] > 0.75 ? 1.6 : 1;
      g.fillRect(x[i] - w / 2, y[i] - w / 2, w, w);
    }
    return { c, lado };
  }
  function construir(s, R, total) {
    s.R = R; s.puntos = total; s.dpr = DPR;
    s.k = Math.max(0.7, Math.min(1, 0.55 + R / 620));
    s.amp = Math.max(4, R * 0.05); // la red ondula a la vista (antes 0,022: «está quieta», 14-10)
    const { frente, fondo } = repartoCapas(total);
    s.nube = generarNubeArana(s.semilla, R, frente);
    const f = pintarCapa(s.nube, R, s.capa, false);
    s.capa = f.c; s.lado = f.lado;
    s.fondo = generarNubeArana(s.semilla + 1234, R * 1.15, Math.max(8, fondo));
    const g = pintarCapa(s.fondo, R * 1.15, s.capaF, true);
    s.capaF = g.c; s.ladoF = g.lado;
    const n = s.nube.n, nt = Math.max(24, Math.min(140, Math.round(n / 12)));
    const r = azar(s.semilla + 7);
    s.titilan = new Uint16Array(nt); s.tf = new Float32Array(nt); s.tfase = new Float32Array(nt);
    for (let i = 0; i < nt; i++) { s.titilan[i] = (r() * n) | 0; s.tf[i] = 0.4 + r() * 1.6; s.tfase[i] = r() * 6.28; }
    for (const p of s.pulsos) p.act = false;
    for (const v of s.viajeros) { v.h = (Math.random() * s.nube.nHilos) | 0; v.u = Math.random(); v.v = 0.7 + Math.random() * 0.9; }
  }

  function colocar() {
    const n = sesiones.length;
    if (!n || !W || !H) return;
    const R = radioNube(W, H, n) * (modoRed ? 0.62 : 1);
    const puntos = Math.round(puntosPorNube(W, H, n, escala) * (modoRed ? 0.6 : 1));
    const cs = centrosNubes(n, W, H);
    sesiones.forEach((s, i) => {
      if (modoRed) { // esquinas de un rectángulo (4) o un óvalo (otro número)
        const a = -Math.PI / 2 + (i / n) * Math.PI * 2 + (n === 4 ? Math.PI / 4 : 0);
        s.cx = W / 2 + Math.cos(a) * W * 0.34; s.cy = H / 2 + Math.sin(a) * H * 0.3;
      } else { s.cx = cs[i].cx; s.cy = cs[i].cy; }
      if (!s.nube || Math.abs(s.R - R) > 4 || s.dpr !== DPR || Math.abs(s.puntos - puntos) > puntos * 0.1) construir(s, R, puntos);
    });
    puntosTotal = sesiones.reduce((a, s) => a + (s.nube ? s.nube.n + s.fondo.n : 0), 0);
  }

  // Viñeteado, grano y polvo: se pintan al cambiar el tamaño, nunca por fotograma.
  function acabados() {
    try {
      const cv = document.createElement("canvas");
      cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
      const g = cv.getContext("2d");
      const r = Math.hypot(W, H) / 2 * DPR;
      const gr = g.createRadialGradient(cv.width / 2, cv.height / 2, r * 0.45, cv.width / 2, cv.height / 2, r * 1.02);
      gr.addColorStop(0, "rgba(0,2,6,0)"); gr.addColorStop(1, "rgba(0,2,6,0.62)");
      g.fillStyle = gr; g.fillRect(0, 0, cv.width, cv.height);
      viñeta = cv;
    } catch { viñeta = null; }
    if (!grano) {
      try {
        const cg = document.createElement("canvas");
        cg.width = cg.height = 128;
        const g = cg.getContext("2d");
        const im = g.createImageData(128, 128), d = im.data, r = azar(20261014);
        for (let i = 0; i < d.length; i += 4) { const v = (r() * 255) | 0; d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255; }
        g.putImageData(im, 0, 0);
        grano = cg;
        patronGrano = ctx.createPattern(cg, "repeat");
      } catch { grano = null; patronGrano = null; }
    }
    try { // polvo del primer plano (paralaje rápido): puntos suaves y dispersos
      const cp = document.createElement("canvas");
      cp.width = W; cp.height = H;
      const g = cp.getContext("2d"), r = azar(77);
      const n = Math.max(20, Math.round((W * H) / 2600));
      for (let i = 0; i < n; i++) {
        const rad = 1.2 + r() * 2.6, x = r() * W, y = r() * H;
        const gr = g.createRadialGradient(x, y, 0, x, y, rad * 2);
        gr.addColorStop(0, `rgba(190,225,255,${0.1 + r() * 0.16})`); gr.addColorStop(1, "rgba(190,225,255,0)");
        g.fillStyle = gr; g.fillRect(x - rad * 2, y - rad * 2, rad * 4, rad * 4);
      }
      polvo = cp;
    } catch { polvo = null; }
  }

  let medirTimer = 0;
  function medir() {
    const w = lienzo.clientWidth, h = lienzo.clientHeight;
    if (!w || !h) return;
    DPR = Math.min(window.devicePixelRatio || 1, 1.5);
    if (w * h * DPR * DPR > 1.6e6) DPR = 1;
    if (w === W && h === H && lienzo.width === Math.round(w * DPR)) return;
    W = w; H = h;
    lienzo.width = Math.round(W * DPR); lienzo.height = Math.round(H * DPR);
    acabados();
    colocar();
    if (quieto.matches) pintarQuieto();
  }
  const medirPronto = () => { clearTimeout(medirTimer); medirTimer = setTimeout(medir, 120); };

  // ── Actualización ──
  function transformar(s, t) {
    // Más movimiento (14-10): deriva de ~40×30 px y respiración 0,04 + 0,02·ritmo.
    const kd = modoRed ? 0.5 : 1;
    s.tx = s.cx + ruido(s.semilla * 0.001, t * 0.18) * 40 * kd;
    s.ty = s.cy + ruido(s.semilla * 0.002 + 3, t * 0.15) * 30 * kd;
    // La actividad acelera la respiración (hasta ×2,6) y la hace algo más honda.
    const hz = s.e.respira * (1 + s.ritmo * 1.6);
    s.esc = 1 + Math.sin(t * Math.PI * 2 * hz) * (0.04 + 0.02 * s.ritmo);
    const rot = ruido(s.semilla * 0.003, t * 0.05) * 0.05;
    s.cos = Math.cos(rot) * s.esc; s.sin = Math.sin(rot) * s.esc;
    const ko = modoRed ? 0 : 1; // en red, la araña en el centro de su nube
    s.ax = s.tx + s.ofx * s.R * ko; s.ay = s.ty + s.ofy * s.R * ko;
  }
  // Patas con cinemática fluida: la rodilla y la punta siguen su objetivo con un muelle amortiguado (inercia y un leve rebote).
  function moverPatas(s, t, dt) {
    const e = s.e, k = s.k, larg = 34 * k * e.patas * (1 + s.brilloTok * 0.25) * (modoRed ? 1.35 : 1), r0 = 15 * k, P = s.patas;
    const snap = !s.patasListas || dt >= 0.5;
    const pasos = dt > 0.026 ? 2 : 1, h = Math.min(dt, 0.05) / pasos;
    for (let i = 0; i < NPATAS; i++) {
      const o = i * STRIDE, base = (i / NPATAS) * Math.PI * 2;
      const a1 = base + Math.sin(t * 3 * e.onda + i * 0.9) * 0.28 * e.onda, codo = r0 + larg * 0.55;
      const giro = e.recogidas * 1.3 + Math.sin(t * 2.1 * e.onda + i) * 0.25 * e.onda;
      const a2 = a1 + giro * (i % 2 ? 1 : -1) * 0.6;
      const tkx = Math.cos(a1) * codo, tky = Math.sin(a1) * codo * 1.05;
      let tex = tkx + Math.cos(a2) * larg * 0.6, tey = tky + Math.sin(a2) * larg * 0.6;
      if (e.rotas > 0.5 && i % 3 === 0) { tex = tkx + Math.cos(a1) * 6; tey = tky + 22 * e.rotas; }
      P[o] = Math.cos(a1) * r0; P[o + 1] = Math.sin(a1) * r0 * 1.05;
      if (snap) { P[o + 2] = tkx; P[o + 3] = tky; P[o + 4] = tex; P[o + 5] = tey; P[o + 6] = P[o + 7] = P[o + 8] = P[o + 9] = 0; }
      else {
        for (let p = 0; p < pasos; p++) {
          P[o + 6] += ((tkx - P[o + 2]) * 90 - P[o + 6] * 11) * h; P[o + 7] += ((tky - P[o + 3]) * 90 - P[o + 7] * 11) * h;
          P[o + 8] += ((tex - P[o + 4]) * 55 - P[o + 8] * 7) * h; P[o + 9] += ((tey - P[o + 5]) * 55 - P[o + 9] * 7) * h;
          P[o + 2] += P[o + 6] * h; P[o + 3] += P[o + 7] * h; P[o + 4] += P[o + 8] * h; P[o + 5] += P[o + 9] * h;
        }
      }
      s.px2[i] = s.ax + P[o + 4]; s.py2[i] = s.ay + P[o + 5];
    }
    s.patasListas = true;
  }
  function avanzar(t, dt) {
    const ahoraMs = performance.now();
    for (const s of sesiones) {
      s.estado = estadoEfectivo(s.estadoLatido, s.forzado, s.forzadoHasta, ahoraMs);
      const obj = PARAMS_ESTADO[s.estado], k = 1 - Math.exp(-dt * 2.6);
      for (const c of NUM) s.e[c] = mezcla(s.e[c], obj[c], k);
      const col = s.e.color, oc = obj.color;
      col[0] = mezcla(col[0], oc[0], k); col[1] = mezcla(col[1], oc[1], k); col[2] = mezcla(col[2], oc[2], k);
      s.brilloTok = Math.max(0, s.brilloTok - dt * 0.15);
      s.destello = Math.max(0, s.destello - dt * 1.6);
      s.ritmo += (s.rt - s.ritmo) * (1 - Math.exp(-dt * 1.2));
      transformar(s, t);
      moverPatas(s, t, dt);
      for (const p of s.pulsos) if (p.act) { p.t += dt * p.v; if (p.t > 1) p.act = false; }
      for (const u of s.subs) {
        if (!u.act) continue;
        if (!u.fin && ahoraMs - u.visto > (u.id ? SUB_TTL_CON_ID_MS : SUB_TTL_SIN_ID_MS)) u.fin = true; // sin noticias: se recoge
        u.vida = u.fin ? u.vida - dt * 0.9 : Math.min(1, u.vida + dt * 0.8);
        if (u.vida <= 0) { u.act = false; continue; }
        u.ang += dt * u.giro;
      }
      if (s.onda.act) { s.onda.t += dt * 0.8; if (s.onda.t >= 1) s.onda.act = false; }
      // Luz por los hilos (siempre): cuando termina uno, salta a otro.
      if (s.nube) for (const v of s.viajeros) { v.u += dt * v.v; if (v.u >= 1) { v.h = (Math.random() * s.nube.nHilos) | 0; v.u = 0; v.v = 0.7 + Math.random() * 0.9; } }
      // Pulsos ambiente sin eventos, al 40 % del brillo: cada 3-5 s en curso y cada 8-12 s en espera.
      s.proxAmbiente -= dt;
      if (s.proxAmbiente <= 0) {
        const enCurso = s.estado === "en_curso", espera = s.estado.startsWith("esperando");
        if ((enCurso || espera) && s.nube) lanzarPulso(s, s.colSes, 0.4);
        s.proxAmbiente = enCurso ? 3 + Math.random() * 2 : 8 + Math.random() * 4;
      }
      // Modo red: la sesión manda paquetes a las demás al ritmo de SUS ev/min (sin eventos, ninguno).
      // Ritmo de los últimos 10 s (BAJA: con los ev/min de 60 s seguían saliendo paquetes ~1 min tras cortar).
      if (modoRed && s.evRed > 0 && sesiones.length > 1) {
        s.emitir += dt * (s.evRed / 60);
        while (s.emitir >= 1) {
          s.emitir -= 1;
          const q = libre(paquetes), otros = sesiones.filter((x) => x !== s);
          if (q) { q.act = true; q.de = s; q.a = otros[(Math.random() * otros.length) | 0]; q.k = (Math.random() * 3) | 0; q.u = 0; q.v = 0.35 + Math.random() * 0.25; }
        }
      }
      if (ahoraMs - s.etqEn > 500) actualizarEtiqueta(s, ahoraMs);
    }
    for (const c of chispas) {
      if (!c.act) continue;
      c.t += dt * 0.7;
      if (c.t >= 1) { c.act = false; c.a.destello = 1; }
    }
    for (const q of paquetes) {
      if (!q.act) continue;
      q.u += dt * q.v;
      if (q.u >= 1) { q.act = false; q.a.destello = Math.min(1, q.a.destello + 0.3); }
    }
  }
  function actualizarEtiqueta(s, ahoraMs) {
    s.etqEn = ahoraMs;
    const ahoraReloj = Date.now();
    s.evMin = Math.round(contar(s, ahoraReloj, 60));
    s.evRed = contar(s, ahoraReloj, 10) * 6;
    s.rt = ritmoDe(contarRecientes(s.anillo, ahoraMs, 5000));
    let subs = 0;
    for (const u of s.subs) if (u.act && !u.fin) subs++;
    [s.l1, s.l2, s.l3] = etiquetaArana(s.sesion, s.titulo, s.estado, s.evMin, subs);
    const ang = Math.atan2(s.cy - H / 2, s.cx - W / 2) || -Math.PI / 2;
    const fx = W < 800 ? 0.85 : 1;
    let lx = s.cx + Math.cos(ang) * s.R * 0.55, ly = s.cy + Math.sin(ang) * s.R * 0.5 - 20;
    if (modoRed) { lx = s.cx < W / 2 ? s.cx - 30 : s.cx - 170 * fx; ly = s.cy < H / 2 ? s.cy - s.R * 0.75 - 30 : s.cy + s.R * 0.75 + 16; }
    s.lx = Math.max(8, Math.min(W - 190 * fx, lx));
    s.ly = Math.max(20, Math.min(H - 44, ly));
    pintarEtiqueta(s, fx);
  }
  // Etiqueta con un brillo muy leve: se pinta en su propio lienzo solo cuando cambia el texto o el color.
  function pintarEtiqueta(s, f) {
    const col = s.e.color, cs = s.colSes, clave = `${s.l1}|${s.l2}|${s.l3}|${col[0] >> 5}${col[1] >> 5}${col[2] >> 5}|${cs.join()}|${f}|${DPR}`;
    if (clave === s.etqClave) return;
    s.etqClave = clave;
    try {
      const w = Math.ceil(230 * f), h = Math.ceil(52 * f);
      if (!s.etq) s.etq = document.createElement("canvas");
      s.etq.width = Math.ceil(w * DPR); s.etq.height = Math.ceil(h * DPR);
      const g = s.etq.getContext("2d");
      g.scale(DPR, DPR); g.textAlign = "left";
      // Letras del COLOR DE LA SESIÓN (14-10) con un borde fino oscuro para que se lean sobre la red;
      // la 3.ª línea (ev/min y subagentes) va del color del ESTADO.
      g.lineJoin = "round"; g.lineWidth = 3; g.strokeStyle = "rgba(3,6,12,0.85)";
      const claro = [mezcla(cs[0], 235, 0.5), mezcla(cs[1], 240, 0.5), mezcla(cs[2], 248, 0.5)];
      g.font = `600 ${13 * f}px ${MONO}`; g.shadowColor = rgb(cs, 0.55); g.shadowBlur = 5;
      g.strokeText(s.l1, 4, 16 * f); g.fillStyle = rgb(cs, 1); g.fillText(s.l1, 4, 16 * f);
      g.shadowBlur = 0; g.font = `${11 * f}px ${MONO}`;
      g.strokeText(s.l2, 4, 31 * f); g.fillStyle = rgb(claro, 1); g.fillText(s.l2, 4, 31 * f);
      g.strokeText(s.l3, 4, 45 * f); g.fillStyle = rgb(col, 0.95); g.fillText(s.l3, 4, 45 * f);
      s.etqW = w; s.etqH = h;
    } catch { s.etq = null; }
  }
  function anotar(s, ahoraMs) { s.anillo[s.nAnillo++ & 255] = ahoraMs; }
  // Eventos reales por segundo de reloj (BAJA: evMin solo contaba los animados, con tope de 60 por lote).
  function sumar(s, relojMs, n) {
    const seg = Math.floor(relojMs / 1000), i = seg % SEGS;
    if (s.cuboSeg[i] !== seg) { s.cuboSeg[i] = seg; s.cubos[i] = 0; }
    s.cubos[i] += n;
  }
  function contar(s, relojMs, segundos) {
    const seg = Math.floor(relojMs / 1000);
    let n = 0;
    for (let k = 0; k < segundos; k++) { const i = (seg - k) % SEGS; if (s.cuboSeg[i] === seg - k) n += s.cubos[i]; }
    return n;
  }
  // Subagentes: una vez por línea de evento (no por pulso animado).
  function seguirSubagente(s, ev) {
    const cambio = cambioSubagente(ev, s);
    if (ev.tipo === "subagente_inicio") s.usaInicio = true;
    if (ev.tipo === "subagente_fin") s.ultFinMs = Date.parse(ev.hora);
    if (!cambio) return;
    const ahoraMs = performance.now();
    const vivo = ev.sub ? s.subs.find((u) => u.act && !u.fin && u.id === ev.sub) : null;
    if (cambio === "sale") {
      const u = vivo || s.subs.find((x) => x.act && !x.fin && !x.id) || s.subs.find((x) => x.act && !x.fin);
      if (u) u.fin = true;
      return;
    }
    if (vivo) { vivo.visto = ahoraMs; return; }
    const u = libre(s.subs);
    if (!u) return;
    u.act = true; u.fin = false; u.vida = 0; u.id = ev.sub || ""; u.visto = ahoraMs; u.fase = Math.random() * 6.28;
    // Repartidas por la órbita, cada una a su ritmo y sentido.
    let n = 0; for (const x of s.subs) if (x.act && x !== u) n++;
    u.ang = (n / MAX_SUBS) * Math.PI * 2 + Math.random() * 0.4;
    u.giro = (n % 2 ? -1 : 1) * (0.35 + Math.random() * 0.35);
  }

  // ── Eventos ──
  function libre(lista) { for (const o of lista) if (!o.act) return o; return null; }
  // Un pulso de luz por una pata hasta un punto de la nube. `fuerza` 0,4 = pulso ambiente (sin evento).
  function lanzarPulso(s, color, fuerza) {
    const p = libre(s.pulsos);
    if (p && s.titilan.length) { p.act = true; p.pata = (Math.random() * NPATAS) | 0; p.dest = s.titilan[(Math.random() * s.titilan.length) | 0]; p.t = 0; p.v = 0.55 + Math.random() * 0.5; p.c = color; p.f = fuerza; }
    s.destello = Math.min(1, s.destello + 0.2 * fuerza);
  }
  function aplicarEvento(ev, accion) {
    const s = sesiones.find((x) => x.sesion === ev.sesion);
    if (!s) return;
    const ahoraMs = performance.now();
    anotar(s, ahoraMs);
    if (quieto.matches || !s.nube) return;
    switch (accion.extra) {
      case "chispa": {
        const otros = sesiones.filter((x) => x !== s);
        const c = libre(chispas);
        if (c && otros.length) { c.act = true; c.de = s; c.a = otros[(Math.random() * otros.length) | 0]; c.t = 0; c.curva = (Math.random() - 0.5) * 0.7; }
        break;
      }
      case "brillo_tokens": s.brilloTok = Math.min(1, s.brilloTok + brilloTokens(ev.n)); break;
      case "espera_titular": s.forzado = "esperando_titular"; s.forzadoHasta = ahoraMs + 8000; break;
      default: break;
    }
    lanzarPulso(s, accion.pulso, 1);
    // Una ráfaga de eventos lanza una onda expansiva que recorre la nube.
    if (!s.onda.act && ahoraMs - s.ultOnda > 2500 && contarRecientes(s.anillo, ahoraMs, 1200) >= UMBRAL_RAFAGA) {
      s.onda.act = true; s.onda.t = 0; s.ultOnda = ahoraMs;
    }
  }

  // ── Pintado ──
  // Una capa repartida en franjas horizontales que se desplazan según el campo de flujo (ondula como humo).
  function pintarCapa2(s, capa, lado, franjas, ox, oy, esc, alfa, t, fase, amp) {
    ctx.globalAlpha = alfa;
    ctx.setTransform(DPR * s.cos * esc, DPR * s.sin * esc, -DPR * s.sin * esc, DPR * s.cos * esc, DPR * (s.tx + ox), DPR * (s.ty + oy));
    const ch = capa.height, cw = capa.width, sh = ch / franjas, dh = lado / franjas;
    for (let i = 0; i < franjas; i++) {
      const dx = flujo((i + 0.5) / franjas, t, fase) * amp;
      const sy = i * sh, alto = Math.min(sh + 1, ch - sy);
      ctx.drawImage(capa, 0, sy, cw, alto, -lado / 2 + dx, -lado / 2 + i * dh, lado, alto * (lado / ch));
    }
  }
  // Araña pequeña (≈0,4 de la principal): patas en dos tramos que ondulan, cápsula, núcleo naranja y un hilo a su principal.
  function pintarMini(s, u, ax, ay, k, col, vis, t) {
    const v = Math.min(1, u.vida), a = v * vis;
    if (a <= 0.02) return;
    const d = s.R * (modoRed ? 0.5 : 0.42) * Math.sin(v * Math.PI / 2);
    const ux = ax + Math.cos(u.ang) * d, uy = ay + Math.sin(u.ang) * d * 0.8;
    const km = k * 0.4, r0 = 15 * km, larg = 34 * km, codo = r0 + larg * 0.55;
    ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
    ctx.strokeStyle = rgb(col, 0.22 * a); ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ux, uy); ctx.stroke();
    ctx.strokeStyle = rgb(col, 0.8 * a); ctx.lineWidth = 0.8; ctx.beginPath();
    for (let j = 0; j < NPATAS_MINI; j++) {
      const a1 = (j / NPATAS_MINI) * Math.PI * 2 + Math.sin(t * 5 + j * 0.9 + u.fase) * 0.3;
      const a2 = a1 + (j % 2 ? 1 : -1) * 0.4 + Math.sin(t * 4 + j + u.fase) * 0.15;
      const kx = ux + Math.cos(a1) * codo, ky = uy + Math.sin(a1) * codo * 1.05;
      ctx.moveTo(ux + Math.cos(a1) * r0, uy + Math.sin(a1) * r0 * 1.05); ctx.lineTo(kx, ky);
      ctx.lineTo(kx + Math.cos(a2) * larg * 0.6, ky + Math.sin(a2) * larg * 0.6);
    }
    ctx.stroke();
    ctx.beginPath(); ctx.ellipse(ux, uy, 13 * km, 16 * km, 0, 0, Math.PI * 2);
    ctx.fillStyle = rgb([col[0] * 0.45, col[1] * 0.45, col[2] * 0.45], 0.85 * a); ctx.fill();
    ctx.strokeStyle = rgb(col, 0.95 * a); ctx.lineWidth = 1; ctx.stroke();
    ctx.globalCompositeOperation = "lighter";
    brillo(ux, uy, 16 * km + 4, col, 0.3 * a); brillo(ux, uy, 2.5, NARANJA, 0.95 * a);
    ctx.globalCompositeOperation = "source-over";
  }
  function pintarSesion(s, t, camx, camy) {
    const e = s.e, k = s.k, rit = s.ritmo;
    ctx.globalCompositeOperation = "source-over";
    const nubeA = e.nube * (1 + rit * 0.3);
    // 1) Fondo: más grande, más tenue y más lento (paralaje).
    if (s.capaF) pintarCapa2(s, s.capaF, s.ladoF, FRANJAS_FONDO, -camx * 0.4, -camy * 0.4, 1.0, Math.min(1, nubeA * 0.8), t * 0.6, s.fase + 2, s.amp * 0.7);
    // 2) Frente.
    if (s.capa) pintarCapa2(s, s.capa, s.lado, FRANJAS_FRENTE, camx * 0.5, camy * 0.5, 1, Math.min(1, nubeA * (0.85 + s.brilloTok * 0.4)), t, s.fase, s.amp * (1 + rit * 0.8));
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalCompositeOperation = "lighter";
    const { x, y } = s.nube, amp = s.amp * (1 + rit * 0.8), lado = s.lado;
    for (let i = 0; i < s.titilan.length; i++) {
      const a = (0.5 + 0.5 * Math.sin(t * s.tf[i] + s.tfase[i])) ** 6 * nubeA;
      if (a > 0.05) {
        const j = s.titilan[i], dx = flujo((y[j] + lado / 2) / lado, t, s.fase) * amp;
        brillo(s.tx + camx * 0.5 + (x[j] + dx) * s.cos - y[j] * s.sin, s.ty + camy * 0.5 + (x[j] + dx) * s.sin + y[j] * s.cos, 3.4, BLANCO, a * 0.9);
      }
    }
    // Luz que recorre los hilos de la red (siempre), con estela.
    const { hilos } = s.nube;
    for (const v of s.viajeros) {
      const a = hilos[2 * v.h], b = hilos[2 * v.h + 1];
      for (let j = 0; j < 4; j++) {
        const u = Math.max(0, v.u - j * 0.06);
        const px = mezcla(x[a], x[b], u), py = mezcla(y[a], y[b], u);
        const dx = flujo((py + lado / 2) / lado, t, s.fase) * amp;
        brillo(s.tx + camx * 0.5 + (px + dx) * s.cos - py * s.sin, s.ty + camy * 0.5 + (px + dx) * s.sin + py * s.cos, 3.2 - j * 0.55, BLANCO, (0.55 - j * 0.12) * nubeA);
      }
    }
    // El cuerpo va del COLOR DE LA SESIÓN; el ESTADO, en el halo (colE). «Sin datos» ya no desaparece: 0,35 como
    // mínimo, igual que en el modo red (BAJA de la QA de v3).
    const ax = s.ax, ay = s.ay, vis = Math.max(e.visible, 0.35), col = s.colSes, colE = e.color;
    // Onda expansiva de una ráfaga de eventos: un aro tenue que cruza la nube.
    if (s.onda.act) {
      const u = s.onda.t, a = (1 - u) * (1 - u) * 0.38 * vis;
      ctx.globalAlpha = 1; ctx.strokeStyle = rgb(col, a); ctx.lineWidth = 1.4 * (1 - u) + 0.4;
      ctx.beginPath(); ctx.ellipse(ax, ay, s.R * 1.1 * u + 6, s.R * 0.95 * u + 5, 0, 0, Math.PI * 2); ctx.stroke();
    }
    if (vis > 0.02) {
      const tit = e.titubeo > 0.05 ? (Math.sin(t * 37) > 0.6 ? 0.45 : 1) * e.titubeo + (1 - e.titubeo) : 1;
      const alfa = vis * tit, P = s.patas;
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1; ctx.lineWidth = 1; ctx.strokeStyle = rgb(col, 0.75 * alfa); ctx.fillStyle = rgb(col, 0.95 * alfa);
      ctx.beginPath();
      for (let i = 0; i < NPATAS; i++) {
        const o = i * STRIDE;
        ctx.moveTo(ax + P[o], ay + P[o + 1]); ctx.lineTo(ax + P[o + 2], ay + P[o + 3]); ctx.lineTo(ax + P[o + 4], ay + P[o + 5]);
      }
      ctx.stroke();
      for (let i = 0; i < NPATAS; i++) ctx.fillRect(s.px2[i] - 1.2, s.py2[i] - 1.2, 2.4, 2.4);
      // Cápsula con rejilla.
      ctx.save(); ctx.beginPath(); ctx.ellipse(ax, ay, 13 * k, 16 * k, 0, 0, Math.PI * 2);
      ctx.fillStyle = rgb([col[0] * 0.45, col[1] * 0.45, col[2] * 0.45], 0.85 * alfa); ctx.fill(); ctx.clip();
      ctx.strokeStyle = rgb(col, 0.55 * alfa); ctx.lineWidth = 0.7; ctx.beginPath();
      const paso = 4 * k;
      for (let g = -16 * k; g <= 16 * k; g += paso) { ctx.moveTo(ax - 14 * k, ay + g); ctx.lineTo(ax + 14 * k, ay + g); ctx.moveTo(ax + g, ay - 17 * k); ctx.lineTo(ax + g, ay + 17 * k); }
      ctx.stroke(); ctx.restore();
      ctx.strokeStyle = rgb(col, 0.95 * alfa); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(ax, ay, 13 * k, 16 * k, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.globalCompositeOperation = "lighter";
      const late = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * (0.6 + e.onda * 0.9) * (1 + rit * 0.6));
      brillo(ax, ay, (40 + late * 10) * k + s.destello * 20, col, (0.14 + late * 0.1 + s.destello * 0.3 + rit * 0.1) * alfa);
      // HALO del ESTADO: anillo del color del estado que late alrededor del cuerpo (ámbar = esperando al responsable).
      ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
      const hrx = (21 + late * 2) * k, hry = (24 + late * 2) * k, trazo = TRAZO_HALO[s.estado];
      ctx.strokeStyle = `rgba(3,6,12,${0.8 * alfa})`; ctx.lineWidth = 4.5; // borde oscuro: separa el halo del cuerpo
      ctx.beginPath(); ctx.ellipse(ax, ay, hrx, hry, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = rgb(colE, (0.65 + late * 0.35) * alfa); ctx.lineWidth = s.estado === "cortada" ? 2.6 : 2;
      if (trazo) { ctx.setLineDash(trazo); ctx.lineDashOffset = -t * 10; }
      ctx.beginPath(); ctx.ellipse(ax, ay, hrx, hry, 0, 0, Math.PI * 2); ctx.stroke();
      if (trazo) ctx.setLineDash([]);
      if (s.estado === "hecho") { // «hecho»: doble anillo
        ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(ax, ay, hrx + 5 * k, hry + 5 * k, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalCompositeOperation = "lighter";
      brillo(ax, ay, (30 + late * 6) * k, colE, 0.18 * alfa);
      brillo(ax, ay, (7 + late * 2) * k, NARANJA, 0.95 * alfa);
      ctx.globalAlpha = alfa; ctx.fillStyle = rgb(NARANJA, 1); ctx.beginPath(); ctx.arc(ax, ay, 3.2 * k, 0, Math.PI * 2); ctx.fill();
      if (s.estado === "esperando_titular") {
        const u = (t * 0.45) % 1;
        ctx.globalAlpha = 1; ctx.strokeStyle = rgb(colE, (1 - u) * 0.6 * alfa); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(ax, ay, (20 + u * 60) * k, 0, Math.PI * 2); ctx.stroke();
      }
      // Pulsos con estela: salen por una pata y se meten en la nube hasta un punto, que destella al llegar.
      for (const p of s.pulsos) {
        if (!p.act) continue;
        const px = s.px2[p.pata], py = s.py2[p.pata];
        const dx = s.tx + camx * 0.5 + x[p.dest] * s.cos - y[p.dest] * s.sin, dy = s.ty + camy * 0.5 + x[p.dest] * s.sin + y[p.dest] * s.cos;
        for (let j = 0; j < 9; j++) {
          const u = Math.max(0, p.t - j * 0.028);
          let bx, by;
          if (u < 0.35) { const v = u / 0.35; bx = mezcla(ax, px, v); by = mezcla(ay, py, v); }
          else { const v = (u - 0.35) / 0.65; bx = mezcla(px, dx, v); by = mezcla(py, dy, v); }
          const f = 1 - j / 9; // la estela se apaga y se encoge
          brillo(bx, by, (6.5 * f + 1.2) * (0.6 + 0.4 * k), p.c, 0.95 * f * f * vis * p.f);
        }
        if (p.t > 0.92) brillo(dx, dy, 10, p.c, (1 - p.t) * 9 * vis * p.f);
      }
      // Subagentes (14-10): la misma araña que su principal, en pequeño y de su color, en órbita a su alrededor.
      for (const u of s.subs) if (u.act) pintarMini(s, u, ax, ay, k, col, vis, t);
    }
    ctx.globalCompositeOperation = "source-over";
    // Etiqueta (con su brillo ya pintado) unida a la araña con una recta fina.
    if (vis > 0.02 && !modoRed) { ctx.globalAlpha = 0.55 * vis; ctx.strokeStyle = rgb(col, 1); ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(ax, ay - 16 * k); ctx.lineTo(s.lx + 2, s.ly + 6); ctx.stroke(); }
    ctx.globalAlpha = mezcla(0.35, 1, Math.min(1, e.nube + 0.2));
    if (s.etq) ctx.drawImage(s.etq, s.lx - 4, s.ly - 16 * (W < 800 ? 0.85 : 1), s.etqW, s.etqH);
    ctx.globalAlpha = 1;
  }
  // Modo red: 3 hilos curvos entre cada par de arañas (ondulan y brillan más con la actividad de las dos) y paquetes
  // del color de la sesión que los manda.
  function curvaRed(A, B, k, t) {
    const dx = B.ax - A.ax, dy = B.ay - A.ay, c = 0.12 + k * 0.08 + Math.sin(t * 0.9 + k * 2.1) * 0.05;
    curvaRed.x = (A.ax + B.ax) / 2 - dy * c; curvaRed.y = (A.ay + B.ay) / 2 + dx * c;
  }
  function pintarRed(t) {
    if (!modoRed) return;
    const n = sesiones.length;
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = sesiones[i], b = sesiones[j], act = Math.min(1, (a.evRed + b.evRed) / 120);
      for (let k = 0; k < 3; k++) {
        curvaRed(a, b, k, t);
        const f = k / 2, c = a.colSes, d = b.colSes;
        ctx.globalAlpha = 0.16 + act * 0.3; ctx.lineWidth = 0.8 + act * 0.8;
        ctx.strokeStyle = rgb([mezcla(c[0], d[0], f), mezcla(c[1], d[1], f), mezcla(c[2], d[2], f)], 1);
        ctx.beginPath(); ctx.moveTo(a.ax, a.ay); ctx.quadraticCurveTo(curvaRed.x, curvaRed.y, b.ax, b.ay); ctx.stroke();
      }
    }
    for (const q of paquetes) {
      if (!q.act) continue;
      curvaRed(q.de, q.a, q.k, t);
      for (let j = 0; j < 5; j++) {
        const u = Math.max(0, q.u - j * 0.02), v = 1 - u;
        brillo(v * v * q.de.ax + 2 * v * u * curvaRed.x + u * u * q.a.ax, v * v * q.de.ay + 2 * v * u * curvaRed.y + u * u * q.a.ay, 5 - j * 0.7, q.de.colSes, 0.95 - j * 0.17);
      }
    }
    ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
  }
  // Chispas entre sesiones: arcos curvos (bezier) con partículas que los siguen.
  function pintarChispas(t) {
    for (const c of chispas) {
      if (!c.act) continue;
      const ax = c.de.ax, ay = c.de.ay, bx = c.a.ax, by = c.a.ay;
      const mx = (ax + bx) / 2 - (by - ay) * c.curva, my = (ay + by) / 2 + (bx - ax) * c.curva;
      ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.16 * (1 - c.t * 0.6);
      ctx.strokeStyle = rgb(CHISPA, 1); ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(mx, my, bx, by); ctx.stroke();
      const nx = -(by - ay), ny = bx - ax, nl = Math.hypot(nx, ny) || 1;
      for (let j = 0; j < 16; j++) {
        const u = Math.max(0, c.t - j * 0.016), v = 1 - u;
        const w = Math.sin(t * 9 + j * 1.7) * 2.2 * (j / 16) * Math.sin(u * Math.PI); // las partículas de la cola bailan alrededor del arco
        const px = v * v * ax + 2 * v * u * mx + u * u * bx + (nx / nl) * w, py = v * v * ay + 2 * v * u * my + u * u * by + (ny / nl) * w;
        const f = 1 - j / 16;
        brillo(px, py, 7.5 * f + 1, CHISPA, 0.95 * f);
      }
    }
    ctx.globalCompositeOperation = "source-over";
  }
  function pintar(t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = FONDO; ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    // «Cámara» lenta: cada capa se mueve según su profundidad (paralaje).
    const camx = Math.sin(t * 0.11) * 9, camy = Math.cos(t * 0.083) * 6;
    for (const s of sesiones) { if (s.nube) { pintarSesion(s, t, camx, camy); ctx.setTransform(DPR, 0, 0, DPR, 0, 0); } }
    pintarRed(t);
    pintarChispas(t);
    if (polvo) { // polvo del primer plano, el que más se mueve
      ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.7;
      const ox = ((t * 5 + camx * 2.2) % W + W) % W, oy = camy * 2.2;
      ctx.drawImage(polvo, -ox, oy); ctx.drawImage(polvo, W - ox, oy);
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.globalAlpha = 1;
    if (viñeta) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(viñeta, 0, 0); ctx.setTransform(DPR, 0, 0, DPR, 0, 0); }
    if (patronGrano) { // grano finísimo: el mismo ruido precalculado, solo desplazado
      ctx.globalAlpha = 0.045; ctx.fillStyle = patronGrano; ctx.save(); ctx.translate(jitter % 128, (jitter * 7) % 128);
      ctx.fillRect(-128, -128, W + 256, H + 256); ctx.restore(); ctx.globalAlpha = 1;
    }
    if (verFps) {
      ctx.font = `10px ${MONO}`; ctx.fillStyle = "rgba(94,231,255,0.9)"; ctx.textAlign = "left";
      ctx.fillText(`${fps ? Math.round(fps) : "--"} fps · ${puntosTotal} pts · x${escala}`, 8, 14);
    }
  }
  function pintarQuieto() {
    if (!W || !visible) return;
    avanzar(5, 1); avanzar(5, 1);
    pintar(5);
  }

  // ── Bucle ──
  function cuadro(ahora) {
    raf = 0;
    if (document.hidden || !visible || quieto.matches) return;
    const dt = Math.min(0.05, (ahora - anterior) / 1000);
    anterior = ahora; tiempo += dt;
    // fps reales (media cada 0,5 s) y ajuste de puntos si se queda por debajo de 50 durante 2 s
    cuadros++; acum += (ahora - (cuadro.prev || ahora)) / 1000; cuadro.prev = ahora;
    if (acum >= 0.5) { fps = cuadros / acum; cuadros = 0; acum = 0; }
    if (fps) {
      const r = siguienteEscala(escala, segBajo, fps, dt);
      segBajo = r.segBajo;
      if (r.escala !== escala) { escala = r.escala; fps = 0; cuadros = 0; acum = 0; colocar(); }
    }
    if ((cuadro.n = (cuadro.n || 0) + 1) % 3 === 0) jitter = (Math.random() * 1024) | 0;
    avanzar(tiempo, dt);
    pintar(tiempo);
    raf = requestAnimationFrame(cuadro);
  }
  function programar() {
    if (raf || document.hidden || !visible) return;
    if (quieto.matches) { pintarQuieto(); return; }
    anterior = performance.now(); cuadro.prev = 0; cuadros = 0; acum = 0; fps = 0; segBajo = 0;
    raf = requestAnimationFrame(cuadro);
  }
  function parar() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  if (typeof ResizeObserver !== "undefined") new ResizeObserver(medirPronto).observe(lienzo);
  else window.addEventListener("resize", medirPronto);
  document.addEventListener("visibilitychange", () => (document.hidden ? parar() : programar()));
  if (quieto.addEventListener) quieto.addEventListener("change", () => { parar(); programar(); });
  medir();
  programar();

  return {
    /** Latidos ya filtrados y con vigencia aplicada (como los de la tabla). */
    actualizar(latidos) {
      const lista = unaPorSesion(latidos).slice(0, MAX_SESIONES);
      const nuevas = lista.map((l) => sesiones.find((s) => s.sesion === l.sesion) || crearSesion(l.sesion));
      const cambio = nuevas.length !== sesiones.length || nuevas.some((s, i) => s !== sesiones[i]);
      sesiones = nuevas;
      lista.forEach((l, i) => { sesiones[i].titulo = String(l.titulo || ""); sesiones[i].estadoLatido = l.estado; });
      if (cambio) colocar();
      for (const s of sesiones) s.etqEn = -1;
      if (quieto.matches) pintarQuieto();
    },
    /** Eventos leídos (cola de los ficheros): anima solo los nuevos. El primer lote solo se anota. */
    eventos(lote, ahora = new Date()) {
      if (!Array.isArray(lote)) return;
      const todos = nuevosEventos(lote, vistos, { primera, ahoraMs: ahora.getTime(), max: Infinity });
      primera = false;
      const reloj = Date.now();
      for (const { ev, veces } of todos) {
        const s = sesiones.find((x) => x.sesion === ev.sesion);
        if (!s) continue;
        sumar(s, reloj, ev.tipo === "tokens" ? 1 : veces);
        seguirSubagente(s, ev);
      }
      for (const s of sesiones) s.etqEn = -1;
      const nuevos = todos.length > MAX_ANIMADOS ? todos.slice(todos.length - MAX_ANIMADOS) : todos;
      for (const { ev, veces } of nuevos) {
        const accion = accionEvento(ev.tipo);
        const n = Math.min(pulsosDe({ tipo: ev.tipo, n: veces }), 6);
        for (let i = 0; i < n; i++) setTimeout(() => aplicarEvento(ev, accion), i * (900 / n));
      }
    },
    mostrar(si) {
      visible = si;
      if (si) { medir(); colocar(); programar(); } else parar();
    },
    /** Tecla F: enseña u oculta los fps reales. */
    alternarFps() { verFps = !verFps; if (quieto.matches) pintarQuieto(); return verFps; },
    /** Tecla R: modo «red» (las arañas en las esquinas, unidas por hilos) o constelación. */
    alternarRed() {
      modoRed = !modoRed;
      for (const q of paquetes) q.act = false;
      for (const s of sesiones) { s.etqEn = -1; s.emitir = 0; }
      colocar(); if (quieto.matches) pintarQuieto();
      return modoRed;
    },
    estadisticas() { return { fps, puntos: puntosTotal, escala, modoRed }; },
  };
}
