// Panel de sesiones · solo lectura. Sin dependencias: SVG y CSS a mano.
// Los datos salen de ../salida/panel.json (fetch) o, con file://, de ../salida/panel.js (window.PANEL).
(function () {
  "use strict";
  var REFRESCO_MS = 30000;
  var COLORES = { VERDE: "#3ddc97", AMBAR: "#ffb454", ROJO: "#ff5d6c", NEGRO: "#55646a", SIN_DATOS: "#55646a" };
  var ETIQUETA = { en_curso: "En curso", esperando_titular: "Esperando a la titular", esperando_turno: "Esperando turno", esperando_recurso: "Esperando recurso", cortada: "Cortada", hecho: "Hecho", sin_datos: "Sin datos" };

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function $(id) { return document.getElementById(id); }
  function dos(n) { return (n < 10 ? "0" : "") + n; }
  function hm(ms) { var d = new Date(ms); return dos(d.getHours()) + ":" + dos(d.getMinutes()); }
  function minutosDe(hhmm) { var p = /^(\d{1,2}):(\d{2})$/.exec(hhmm || ""); return p ? Number(p[1]) * 60 + Number(p[2]) : null; }

  function hace(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return "hace " + s + " s";
    var m = Math.floor(s / 60);
    if (m < 60) return "hace " + m + " min";
    return "hace " + Math.floor(m / 60) + " h " + (m % 60) + " min";
  }

  // ---- sesiones ----
  function pintarSesiones(p) {
    var umbral = ((p.config && p.config.umbralLatidoMin) || 30) * 60000;
    var items = (p.sesiones && p.sesiones.items) || [];
    $("sesiones").innerHTML = items.map(function (s) {
      var t = Date.parse(s.hora);
      var edad = isNaN(t) ? Infinity : Date.now() - t;
      var vivo = edad >= 0 && edad < umbral && s.estado !== "hecho";
      var hay = s.estado !== "sin_datos" && !isNaN(t);
      var barra = "";
      if (typeof s.unidadesTotal === "number" && s.unidadesTotal > 0) {
        var pc = Math.min(100, Math.round(((s.unidadesHechas || 0) / s.unidadesTotal) * 100));
        barra = '<div class="barra" title="' + pc + ' %"><i style="--w:' + pc + '%"></i></div><div class="estado">' + (s.unidadesHechas || 0) + " de " + s.unidadesTotal + " · " + pc + " %</div>";
      }
      return '<article class="tarjeta sesion"><h3><span class="punto' + (vivo ? " vivo" : "") + '"></span>' + esc(s.sesion) +
        '<span class="maq">' + esc(s.maquina) + '</span></h3><p class="titulo">' + esc(s.titulo) + "</p>" + barra +
        '<div class="estado">' + esc(ETIQUETA[s.estado] || s.estado) + (hay ? " · " + hm(t) + " (" + hace(edad) + ")" : "") + "</div></article>";
    }).join("");
  }

  // ---- gráfica de cuota ----
  function pintarCuota(p) {
    var c = p.cuota || {};
    var u = c.ultima;
    var nivel = u ? u.nivel : "SIN_DATOS";
    var color = COLORES[nivel] || COLORES.SIN_DATOS;
    $("cuota-cifras").innerHTML = u
      ? '<div class="cifra"><b>' + esc(u.semanal) + ' %</b><span>semanal</span></div><div class="cifra"><b>' + esc(u.cinco_horas) + ' %</b><span>ventana 5 h</span></div><div class="cifra"><b class="nivel ' + esc(nivel) + '">' + esc(nivel) + "</b><span>nivel" + (u.ritmo != null ? " · ritmo " + esc(u.ritmo) : "") + "</span></div>"
      : '<p class="vacio">Sin datos de cuota.</p>';
    var serie = (c.serie || []).slice();
    var W = 720, H = 240, L = 36, R = 12, T = 12, B = 26;
    var tope = Number((p.config && p.config.topeDia) || 35);
    var max = Math.max(60, tope + 10);
    serie.forEach(function (q) { max = Math.max(max, q.semanal, q.cinco_horas); });
    max = Math.ceil(max / 10) * 10;
    var ahora = Date.now();
    var d0 = new Date(); d0.setHours(0, 0, 0, 0);
    var t0 = d0.getTime(), t1 = t0 + 86400000;
    function X(ms) { return L + ((ms - t0) / (t1 - t0)) * (W - L - R); }
    function Y(v) { return T + (1 - v / max) * (H - T - B); }
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Cuota semanal y de 5 horas a lo largo del día">';
    for (var v = 0; v <= max; v += max / 5) s += '<line class="eje" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text class="rotulo" x="' + (L - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + Math.round(v) + "</text>";
    for (var h = 0; h <= 24; h += 4) s += '<text class="rotulo" x="' + X(t0 + h * 3600000) + '" y="' + (H - 8) + '" text-anchor="middle">' + dos(h) + "h</text>";
    s += '<line class="tope" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(tope) + '" y2="' + Y(tope) + '"/><text class="rotulo" x="' + (W - R) + '" y="' + (Y(tope) - 4) + '" text-anchor="end" style="fill:#ff5d6c">tope ' + tope + " %</text>";
    if (serie.length) {
      var ult = serie[serie.length - 1];
      var trazo = function (clave, col) {
        var pts = serie.map(function (q) { return [X(q.t * 1000), Y(q[clave])]; });
        pts.push([X(Math.max(ahora, ult.t * 1000)), Y(ult[clave])]); // se mantiene hasta ahora
        var dd = pts.map(function (q, i) { return (i ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1); }).join(" ");
        var len = 0;
        for (var i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        return '<path class="linea" style="--len:' + Math.ceil(len + 2) + '" stroke="' + col + '" d="' + dd + '"/>';
      };
      s += trazo("cinco_horas", "#4fd6e8") + trazo("semanal", color);
    } else {
      s += '<text class="rotulo" x="' + W / 2 + '" y="' + H / 2 + '" text-anchor="middle">Aún no hay lecturas hoy</text>';
    }
    s += "</svg>";
    $("grafica").innerHTML = s + '<div class="leyenda"><span><i style="background:' + color + '"></i>semanal (' + esc(nivel) + ')</span><span><i style="background:#4fd6e8"></i>ventana de 5 h</span><span><i style="background:#ff5d6c"></i>tope del día</span></div>';
  }

  // ---- línea de tiempo ----
  function pintarTiempo(p) {
    var ev = (p.eventos && p.eventos.items) || [];
    var co = (p.commits && p.commits.items) || [];
    var W = 960, H = 150, L = 20, R = 20;
    function X(min) { return L + (min / 1440) * (W - L - R); }
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Eventos y commits del día">';
    for (var h = 0; h <= 24; h += 3) s += '<line class="eje" x1="' + X(h * 60) + '" x2="' + X(h * 60) + '" y1="14" y2="116"/><text class="rotulo" x="' + X(h * 60) + '" y="134" text-anchor="middle">' + dos(h) + "h</text>";
    s += '<text class="rotulo" x="' + L + '" y="10">eventos de la red</text><text class="rotulo" x="' + L + '" y="116">commits</text>';
    var n = 0;
    ev.forEach(function (e) {
      var m = minutosDe(e.hora); if (m == null) return;
      s += '<circle class="pto" style="animation-delay:' + (n * 60) + 'ms" cx="' + X(m) + '" cy="' + (36 + (n % 3) * 14) + '" r="5" fill="#4fd6e8"><title>' + esc(e.hora + " · " + e.sesion + " · " + e.texto) + "</title></circle>";
      n++;
    });
    co.forEach(function (c) {
      var m = minutosDe(c.hora); if (m == null) return;
      s += '<circle class="pto" style="animation-delay:' + (n * 60) + 'ms" cx="' + X(m) + '" cy="' + (78 + (n % 3) * 10) + '" r="4" fill="#3ddc97"><title>' + esc(c.hora + " · " + c.repo + " · " + c.asunto) + "</title></circle>";
      n++;
    });
    var m0 = new Date(); var ahoraMin = m0.getHours() * 60 + m0.getMinutes();
    s += '<line x1="' + X(ahoraMin) + '" x2="' + X(ahoraMin) + '" y1="14" y2="116" stroke="#ffb454" stroke-width="1.2"/>';
    s += "</svg>";
    $("tiempo").innerHTML = s;
    var todos = ev.map(function (e) { return { h: e.hora, q: e.sesion, t: e.texto }; })
      .concat(co.map(function (c) { return { h: c.hora, q: c.repo, t: c.asunto }; }))
      .sort(function (a, b) { return a.h < b.h ? 1 : -1; }).slice(0, 8);
    $("ultimos").innerHTML = todos.length
      ? todos.map(function (x) { return "<li><b>" + esc(x.h) + "</b>" + esc(x.q) + " · " + esc(x.t) + "</li>"; }).join("")
      : "<li>Sin eventos todavía.</li>";
  }

  // ---- despliegues y commits por repo ----
  function pintarDespliegues(p) {
    var it = (p.despliegues && p.despliegues.items) || [];
    $("despliegues").innerHTML = it.length
      ? '<table class="desp"><thead><tr><th>Servicio</th><th>Revisión</th><th>Hora</th><th>Vuelta atrás</th></tr></thead><tbody>' +
        it.map(function (d) { return '<tr><td title="' + esc(d.servicio) + '">' + esc(d.servicio) + "</td><td>" + esc(d.revision) + "</td><td>" + esc(d.hora) + "</td><td>" + esc(d.vueltaAtras) + "</td></tr>"; }).join("") + "</tbody></table>"
      : '<p class="vacio">Sin despliegues registrados.</p>';
  }
  function pintarBarras(p) {
    var r = (p.commits && p.commits.porRepo) || [];
    var max = 1;
    r.forEach(function (x) { max = Math.max(max, x.total); });
    $("barras").innerHTML = r.length
      ? r.map(function (x) {
          var pc = Math.round((x.total / max) * 100);
          return '<div class="fila-repo"><span class="nom" title="' + esc(x.repo) + '">' + esc(x.repo) + '</span><div class="barra"><i style="--w:' + pc + '%"></i></div><span class="num">' + (x.estado === "ok" ? x.total : "—") + "</span></div>";
        }).join("")
      : '<p class="vacio">Sin datos de commits.</p>';
  }

  function pintar(p) {
    pintarSesiones(p); pintarCuota(p); pintarTiempo(p); pintarDespliegues(p); pintarBarras(p);
    var g = Date.parse(p.generado);
    $("reloj").textContent = (p.fecha || "") + " · datos de " + (isNaN(g) ? "?" : hm(g) + " (" + hace(Date.now() - g) + ")") + " · se refresca cada 30 s";
  }

  // ---- carga ----
  function cargarScriptDatos() {
    return new Promise(function (ok, ko) {
      var s = document.createElement("script");
      s.src = "../salida/panel.js?t=" + Date.now();
      s.onload = function () { s.remove(); ok(window.PANEL); };
      s.onerror = function () { s.remove(); ko(new Error("sin panel.js")); };
      document.head.appendChild(s);
    });
  }
  function cargar() {
    var viaFetch = location.protocol !== "file:" && typeof fetch === "function"
      ? fetch("../salida/panel.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("estado"); return r.json(); })
      : Promise.reject(new Error("file"));
    return viaFetch.catch(cargarScriptDatos).then(function (p) {
      if (!p) throw new Error("vacío");
      pintar(p);
    }).catch(function () {
      if (window.PANEL) pintar(window.PANEL);
      else $("reloj").textContent = "Sin datos: ejecuta «npm run recoger»";
    });
  }
  cargar();
  setInterval(cargar, REFRESCO_MS);
})();
