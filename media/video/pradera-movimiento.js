/*
 * Pradera · reglas de animación reutilizables (personajes y objetos) y golpes por cuadro.
 *
 * Todo es función pura del tiempo (sin estado entre cuadros): dos renders salen iguales.
 *
 *   PV.mov.detener(u, contacto, cuadros, fps)   tiempo local con una DETENCIÓN de N cuadros en el contacto
 *   PV.mov.anticipar(p, atras)                  0..1 → empieza yéndose hacia atrás (anticipación) y llega con rebase
 *   PV.mov.arco(a, b, alto, p)                  trayectoria en ARCO entre dos puntos {x,y}
 *   PV.mov.solape(p, retraso)                   cola / capa que llega TARDE (seguimiento con rebase)
 *   PV.mov.estirar(vx, vy, k)                   estirar y encoger según la velocidad → {sx, sy, rot}
 *   PV.mov.estela(g, f, n, paso, dibujo)        estela: n copias atenuadas de lo que f(p) dibuja
 *   PV.mov.pose(gesto, u, o)                    pose del títere (brazos, inclinación, aplastar, paso) para lanzar, golpear, atrapar, esquivar, festejar
 *   PV.mov.chispa / onda / proyectil             objetos: destello radial, onda expansiva y proyectil con estela
 *   PV.mov.golpes(lista, fps, dur)              normaliza golpes [{de, a, que}] (segundos o cuadros) y los ajusta a la grilla de cuadros
 *
 * Los golpes de una escena (guion.escenas[i].golpes) se escriben en segundos (por defecto) o en cuadros: {de: 0, a: 66, "en": "cuadros"}.
 * El motor los pasa a cuadros enteros: lo que se declara a los 22 cuadros ocurre EN el cuadro 22.
 */
(function (root) {
  "use strict";
  var PV = root.PraderaVideo;
  if (!PV || PV.mov) return;
  var clamp = PV.clamp, lerp = PV.lerp;
  var M = PV.mov = {};

  M.detener = function (u, contacto, cuadros, fps) {
    var h = (cuadros || 0) / (fps || 30);
    if (!h || u < contacto) return u;
    return u < contacto + h ? contacto : u - h;
  };
  /** p 0..1. Primero se echa hacia atrás `atras` (0,18 por defecto) hasta p=0,3 y luego acelera pasando de 1 con un rebase suave. */
  M.anticipar = function (p, atras) {
    atras = atras === undefined ? 0.18 : atras; p = clamp(p);
    if (p < 0.3) { var a = p / 0.3; return -atras * Math.sin(a * Math.PI / 2); }
    var q = (p - 0.3) / 0.7, e = 1 - Math.pow(1 - q, 3);
    return -atras + (1 + atras + 0.06) * e - 0.06 * q;
  };
  M.arco = function (a, b, alto, p) { p = clamp(p); return { x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p) - 4 * alto * p * (1 - p) }; };
  /** Seguimiento retrasado: lo que `p` hace, esto lo hace `retraso` (0..1 del recorrido) después y con un rebase pequeño. */
  M.solape = function (p, retraso) {
    var q = clamp((p - (retraso || 0.15)) / Math.max(0.05, 1 - (retraso || 0.15)));
    return q + 0.12 * Math.sin(q * Math.PI) * (1 - q) * 2;
  };
  M.estirar = function (vx, vy, k) {
    k = k === undefined ? 0.0009 : k; var v = Math.sqrt(vx * vx + vy * vy), e = clamp(v * k, 0, 0.45);
    return { sx: 1 + e, sy: 1 - e * 0.55, rot: Math.atan2(vy, vx) };
  };
  M.estela = function (g, f, n, paso, dibujo) {
    for (var i = n; i >= 1; i--) { g.save(); g.globalAlpha *= 0.42 * (1 - i / (n + 1)); dibujo(f(-i * paso), i); g.restore(); }
  };

  // ---------------------------------------------------------------- poses de los gestos de acción (u = segundos desde que empieza el gesto, ya con la detención aplicada)
  var ease = function (t) { t = clamp(t); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
  var out = function (t) { t = clamp(t); return 1 - Math.pow(1 - t, 3); };
  /**
   * Devuelve { thF, thB, lean, sx, sy, dx, dy, fase } para el títere (thF/thB: ángulo del brazo; 0 = colgando, 1,57 = al frente, 3,14 = arriba).
   * fase: "anticipa" | "acciona" | "contacto" | "sigue" | "reposo". o: { contacto (s del gesto) }.
   */
  M.pose = function (g, u, o) {
    o = o || {};
    var r = { thF: undefined, thB: undefined, lean: 0, sx: 1, sy: 1, dx: 0, dy: 0, fase: "reposo" };
    if (g === "golpear") {
      var c = o.contacto === undefined ? 0.5 : o.contacto;
      if (u < 0.22) { var a = ease(u / 0.22); r.thF = -0.9 * a; r.lean = -0.14 * a; r.sy = 1 - 0.06 * a; r.dx = -10 * a; r.fase = "anticipa"; }
      else if (u < c) { var b = out((u - 0.22) / (c - 0.22)); r.thF = -0.9 + 2.5 * b; r.lean = -0.14 + 0.3 * b; r.sx = 1 + 0.08 * b; r.dx = -10 + 44 * b; r.thB = 0.22 - 0.6 * b; r.fase = "acciona"; }
      else if (u < c + 0.12) { r.thF = 1.6; r.lean = 0.16; r.sx = 1.04; r.dx = 34; r.fase = "contacto"; }
      else { var d = clamp((u - c - 0.12) / 0.45), s = M.solape(d, 0.1); r.thF = 1.6 - 1.38 * s; r.lean = 0.16 * (1 - s); r.dx = 34 * (1 - s); r.fase = d < 1 ? "sigue" : "reposo"; }
    } else if (g === "lanzar") {
      if (u < 0.35) { var a2 = ease(u / 0.35); r.thF = -1.1 * a2; r.lean = -0.12 * a2; r.sy = 1 - 0.05 * a2; r.dx = -8 * a2; r.fase = "anticipa"; }
      else if (u < 0.58) { var b2 = out((u - 0.35) / 0.23); r.thF = -1.1 + 3.3 * b2; r.lean = -0.12 + 0.26 * b2; r.sy = 1 + 0.03 * b2; r.dx = -8 + 14 * b2; r.fase = "acciona"; }
      else { var d2 = clamp((u - 0.58) / 0.5), s2 = M.solape(d2, 0.12); r.thF = 2.2 - 1.98 * s2; r.lean = 0.14 * (1 - s2); r.dx = 6 * (1 - s2); r.fase = d2 < 1 ? "sigue" : "reposo"; }
    } else if (g === "atrapar") {
      var c3 = o.contacto === undefined ? 0.6 : o.contacto;
      if (u < c3) { var a3 = out(u / c3); r.thF = 1.5 * a3; r.thB = 0.22 + 0.5 * a3; r.lean = -0.05 * a3; r.fase = "anticipa"; }
      else if (u < c3 + 0.12) { r.thF = 1.5; r.lean = -0.1; r.dx = -8; r.sx = 0.97; r.fase = "contacto"; }
      else { var d3 = clamp((u - c3 - 0.12) / 0.4); r.thF = 1.5 - 1.28 * ease(d3); r.lean = -0.1 * (1 - d3); r.dx = -8 * (1 - d3); r.fase = d3 < 1 ? "sigue" : "reposo"; }
    } else if (g === "esquivar") {
      var c4 = o.contacto === undefined ? 0.4 : o.contacto;
      if (u < 0.15) { var a4 = ease(u / 0.15); r.sy = 1 - 0.1 * a4; r.lean = 0.05 * a4; r.fase = "anticipa"; }
      else if (u < c4) { var b4 = out((u - 0.15) / (c4 - 0.15)); r.dx = -52 * b4; r.lean = -0.3 * b4; r.sy = 0.9 + 0.06 * b4; r.thF = 0.9 * b4; r.thB = 0.9 * b4; r.dy = 0; r.fase = "acciona"; }
      else { var d4 = clamp((u - c4) / 0.5), s4 = M.solape(d4, 0.1); r.dx = -52 * (1 - s4); r.lean = -0.3 * (1 - s4); r.sy = 0.96 + 0.04 * s4; r.thF = 0.9 * (1 - s4) + 0.22 * s4; r.thB = 0.9 * (1 - s4) + 0.22 * s4; r.fase = d4 < 1 ? "sigue" : "reposo"; }
    } else if (g === "festejar") {
      var ph = u / 0.5, sal = Math.abs(Math.sin(ph * Math.PI)), prev = 1 - sal;
      r.thF = r.thB = 2.7 + 0.25 * Math.sin(u * 16); r.dy = -sal * 58; r.sy = 1 + 0.06 * sal - 0.1 * Math.max(0, prev - 0.85) * 6; r.sx = 1 - 0.03 * sal; r.fase = "acciona";
    }
    return r;
  };

  // ---------------------------------------------------------------- objetos
  /** Destello radial: n rayos que se alejan y se apagan en `dur` segundos desde el contacto. q = segundos desde el contacto. */
  M.chispa = function (g, x, y, q, color, tam, dur) {
    dur = dur || 0.3; if (q < 0 || q > dur) return;
    var p = q / dur, n = 10, R0 = tam * (0.25 + 0.5 * p), R1 = tam * (0.6 + 1.1 * p);
    g.save(); g.globalAlpha *= 1 - p; g.strokeStyle = color; g.lineCap = "round"; g.lineWidth = Math.max(3, tam * 0.1 * (1 - p));
    for (var i = 0; i < n; i++) { var a = i / n * Math.PI * 2 + 0.2; g.beginPath(); g.moveTo(x + Math.cos(a) * R0, y + Math.sin(a) * R0); g.lineTo(x + Math.cos(a) * R1, y + Math.sin(a) * R1); g.stroke(); }
    g.restore();
  };
  M.onda = function (g, x, y, q, color, tam, dur) {
    dur = dur || 0.45; if (q < 0 || q > dur) return;
    var p = q / dur; g.save(); g.globalAlpha *= (1 - p) * 0.9; g.strokeStyle = color; g.lineWidth = Math.max(2, tam * 0.12 * (1 - p)); g.beginPath(); g.ellipse(x, y, tam * (0.3 + 1.4 * p), tam * (0.3 + 1.4 * p) * 0.8, 0, 0, Math.PI * 2); g.stroke(); g.restore();
  };
  /** Proyectil que vuela de a a b en ARCO entre t0 y t1 (segundos), estirado por la velocidad y con estela. Se congela en t1 durante la detención. */
  M.proyectil = function (g, a, b, t, t0, t1, alto, radio, color) {
    if (t < t0) return null;
    var p = clamp((t - t0) / Math.max(1e-6, t1 - t0)), pos = M.arco(a, b, alto, p);
    var dp = 0.02, p2 = M.arco(a, b, alto, clamp(p + dp)), vx = (p2.x - pos.x) / dp / (t1 - t0), vy = (p2.y - pos.y) / dp / (t1 - t0), es = M.estirar(vx, vy, 0.00045);
    var dibuja = function (q, esc) { g.save(); g.translate(q.x, q.y); g.rotate(es.rot); g.scale(es.sx * (esc || 1), es.sy * (esc || 1)); g.fillStyle = color; g.beginPath(); g.arc(0, 0, radio, 0, Math.PI * 2); g.fill(); g.restore(); };
    if (p > 0 && p < 1) M.estela(g, function (d) { return M.arco(a, b, alto, clamp(p + d / (t1 - t0))); }, 5, 0.03, function (q, i) { dibuja(q, 1 - i * 0.12); });
    g.save(); g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 4; dibuja(pos, 1); g.restore();
    return pos;
  };

  // ---------------------------------------------------------------- golpes por cuadro
  /**
   * lista: [{de, a, que, en?}] → [{de, a, que, cuadroDe, cuadroA, dur}]. `en` = "cuadros" o "s" (por defecto, segundos; también vale «22f» o «0,9s»).
   * Los tiempos se ajustan a la grilla de cuadros: de = cuadroDe / fps.
   */
  M.golpes = function (lista, fps, durEscena) {
    fps = fps || 30; var out = [];
    (lista || []).forEach(function (x) {
      var cv = function (v) { var s = String(v).trim().replace(",", "."), m = /^(-?\d*\.?\d+)\s*(f|s)?$/i.exec(s); if (!m) return NaN; var n = parseFloat(m[1]), u = (m[2] || (x.en === "cuadros" || x.en === "f" ? "f" : "s")).toLowerCase(); return u === "f" ? Math.round(n) : Math.round(n * fps); };
      var a = cv(x.de), b = cv(x.a);
      if (!(a >= 0) || !(b > a)) return;
      if (durEscena !== undefined) b = Math.min(b, Math.round(durEscena * fps));
      out.push({ de: a / fps, a: b / fps, que: String(x.que || ""), cuadroDe: a, cuadroA: b, dur: (b - a) / fps });
    });
    return out;
  };
  /** Golpe activo en t (segundos de la escena) y avance 0..1 dentro de él (o null). */
  M.golpeEn = function (lista, t) {
    for (var i = 0; i < lista.length; i++) if (t >= lista[i].de - 1e-9 && t < lista[i].a - 1e-9) return { i: i, g: lista[i], p: (t - lista[i].de) / (lista[i].a - lista[i].de) };
    return null;
  };
  /** Golpe de cámara: un acercamiento corto (impacto) que arranca EXACTAMENTE en el cuadro del golpe y se asienta en ~8 cuadros. */
  M.impacto = function (lista, t, fps) {
    var k = 0; for (var i = 0; i < lista.length; i++) {
      if (!/^(impacto|golpe|flash|pulso|sacudida|zoom)/i.test(lista[i].que)) continue;
      var q = (t - lista[i].de) * (fps || 30);
      if (q >= 0 && q < 8) k = Math.max(k, 0.05 * Math.pow(1 - q / 8, 2));
    }
    return k;
  };
})(typeof window !== "undefined" ? window : globalThis);
