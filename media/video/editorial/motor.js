/* Motor editorial de Pradera: un solo HTML, un canvas 1080x1920, cuadro a cuadro con tiempo virtual (window.pradera.frame(t)).
 * Sin relojes reales ni Math.random: todo es función de t. Datos: { duration, tema, escenas, captions, fuente } (los pone el host).
 * Biblioteca de visuales en visuales.js (window.V) y visuales 3D en visuales3d.js (window.V3). */
(function (root) {
"use strict";
var tau = Math.PI * 2;
var E = {}; E.avisos = []; E.vistos = {};
E.sat = function (x) { return Math.max(0, Math.min(1, x)); };
E.ease = function (x) { return 1 - Math.pow(1 - E.sat(x), 3); };
E.io = function (x) { x = E.sat(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
E.back = function (x) { x = E.sat(x); return 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2); };
E.mix = function (a, b, x) { return a + (b - a) * x; };
E.pop = function (t, tb, d) { d = d || .26; return t < tb - .08 ? 0 : E.back((t - (tb - .08)) / d); };
E.punch = function (t, tb, k) { k = k == null ? .3 : k; return t < tb ? 1 : 1 + k * Math.exp(-9 * (t - tb)); };
E.hash = function (n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
E.hex = function (h) { h = h.replace("#", ""); if (h.length === 3) h = h.replace(/./g, "$&$&"); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; };
E.rgba = function (h, a) { var c = E.hex(h); return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")"; };
E.mixc = function (a, b, x) { var p = E.hex(a), q = E.hex(b); x = E.sat(x); return "rgb(" + Math.round(p[0] + (q[0] - p[0]) * x) + "," + Math.round(p[1] + (q[1] - p[1]) * x) + "," + Math.round(p[2] + (q[2] - p[2]) * x) + ")"; };
var g, TH, C, F, S, D, CL = {};
/* capturas reales del laboratorio (juego corriendo): cuadros JPEG precargados; E.clip(id) los entrega a los visuales */
E.clip = function (id) { return CL[id]; };
E.init = function (cv, ctx, tema) { g = ctx; TH = tema; C = tema.colores; F = tema.fuentes; E.g = g; E.C = C; E.F = F; E.TH = TH; };
E.font = function (size, peso, fam) { var f = fam === "mono" ? F.mono : fam === "titulo" ? F.titulo : F.texto; return (peso || 400) + " " + Math.round(size) + "px " + f; };
E.rect = function (x, y, w, h, fill, stroke, r, lw) { g.beginPath(); g.roundRect(x, y, w, h, r == null ? 22 : r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 2; g.stroke(); } };
E.line = function (x1, y1, x2, y2, col, w) { g.strokeStyle = col; g.lineWidth = w || 2; g.lineCap = "round"; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
E.circle = function (x, y, r, fill, stroke, lw) { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, tau); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 2; g.stroke(); } };
/* texto con ajuste al ancho: nunca se corta, si no cabe baja el cuerpo */
E.text = function (s, x, y, size, ink, o) {
  o = o || {}; var fam = o.fam || (o.mono ? "mono" : "texto"), peso = o.peso || (o.heavy ? 700 : 400), width = o.width || 920;
  g.textAlign = o.align || "left"; g.textBaseline = "alphabetic"; g.font = E.font(size, peso, fam);
  var w = g.measureText(s).width || 1; if (w > width) { var ns = Math.floor(size * width / w); var clave = s.replace(/\d/g, "#"); if (ns < size * .62 && !E.vistos[clave]) { E.vistos[clave] = 1; E.avisos.push("texto reducido a " + ns + "px (pedía " + Math.round(size) + "): «" + s.slice(0, 50) + "»"); } size = ns; g.font = E.font(size, peso, fam); }
  g.fillStyle = ink || C.ink; g.fillText(s, x, y); return size;
};
E.wrap = function (s, maxW, size, peso, fam) {
  g.font = E.font(size, peso || 400, fam || "texto"); var out = [], row = "";
  s.split(" ").forEach(function (w) { var nx = row ? row + " " + w : w; if (row && g.measureText(nx).width > maxW) { out.push(row); row = w; } else row = nx; });
  if (row) out.push(row); return out;
};
E.glow = function (col, blur, fn) { g.save(); g.shadowColor = col; g.shadowBlur = blur; fn(); g.restore(); };
E.check = function (x, y, k, col, p) { p = p == null ? 1 : p; var a = [x - 18 * k, y + k], b = [x - 5 * k, y + 14 * k], c = [x + 20 * k, y - 15 * k], p1 = E.sat(p * 2), p2 = E.sat(p * 2 - 1);
  if (p1 > 0) E.line(a[0], a[1], E.mix(a[0], b[0], p1), E.mix(a[1], b[1], p1), col, 7 * k); if (p2 > 0) E.line(b[0], b[1], E.mix(b[0], c[0], p2), E.mix(b[1], c[1], p2), col, 7 * k); };
E.cross = function (x, y, k, col, p) { p = p == null ? 1 : p; var p1 = E.sat(p * 2), p2 = E.sat(p * 2 - 1);
  if (p1 > 0) E.line(x - 15 * k, y - 15 * k, x - 15 * k + 30 * k * p1, y - 15 * k + 30 * k * p1, col, 7 * k); if (p2 > 0) E.line(x + 15 * k, y - 15 * k, x + 15 * k - 30 * k * p2, y - 15 * k + 30 * k * p2, col, 7 * k); };
/* tiempo del golpe i de la escena: el host entrega G ya resuelto con las palabras de la voz */
E.beat = function (c, i) { var G = c.G; return G[Math.min(i, G.length - 1)]; };

/* ------------------------------ fondos con profundidad ------------------------------ */
var grano;
function hacerGrano() { var cv = document.createElement("canvas"); cv.width = cv.height = 256; var x = cv.getContext("2d"), im = x.createImageData(256, 256);
  for (var i = 0; i < 65536; i++) { var v = Math.floor(E.hash(i + 1) * 255); im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; } x.putImageData(im, 0, 0); return cv; }
function fondo(t, cam) {
  var f = TH.fondo || {}, w = 1080, h = 1920;
  var gr = g.createRadialGradient(540 + 120 * Math.sin(t * .13), 900 + 60 * Math.cos(t * .1), 40, 540, 960, 1150);
  gr.addColorStop(0, C.bg2); gr.addColorStop(.62, C.bg); gr.addColorStop(1, C.bgBorde || C.bg);
  g.globalAlpha = 1; g.fillStyle = gr; g.fillRect(0, 0, w, h);
  var ox = cam.x, oy = cam.y, est = f.estilo || "puntos";
  g.save(); g.translate(-ox * .12 + 14 * Math.sin(t * .11), -oy * .12 + 10 * Math.cos(t * .09));
  if (est === "puntos") { g.globalAlpha = .2; for (var x = -40; x <= 1120; x += 48) for (var y = 160; y < 1800; y += 48) { var p = (x * 14 + y * 7) % 59; E.circle(x, y, Math.sin(p + t * .9) > .7 ? 2.3 : 1.2, C.acento); } }
  else if (est === "plano") { g.globalAlpha = .55; g.strokeStyle = E.rgba(C.linea, .5); g.lineWidth = 1; for (var x2 = -40; x2 <= 1120; x2 += 90) { g.beginPath(); g.moveTo(x2, 120); g.lineTo(x2, 1820); g.stroke(); } for (var y2 = 120; y2 <= 1820; y2 += 90) { g.beginPath(); g.moveTo(-40, y2); g.lineTo(1120, y2); g.stroke(); } g.globalAlpha = .9; g.strokeStyle = E.rgba(C.acento, .26); g.lineWidth = 2; for (var k = 0; k < 4; k++) { var yy = 120 + 450 * k; g.beginPath(); g.moveTo(-40, yy); g.lineTo(1120, yy); g.stroke(); } }
  else if (est === "diagonal") { g.globalAlpha = .6; g.strokeStyle = E.rgba(C.linea, .55); g.lineWidth = 2; for (var d = -1900; d < 1300; d += 64) { g.beginPath(); g.moveTo(d, 1900); g.lineTo(d + 1900, 0); g.stroke(); } }
  g.restore();
  g.save(); g.translate(-ox * .35, -oy * .35); g.lineWidth = 2;
  for (var j = 0; j < 3; j++) { g.strokeStyle = E.rgba(C.acento, .05 + .025 * j); g.beginPath(); g.arc(540 + (150 + 60 * j) * Math.sin(t * .13 + j * 2.1), 1040 + 90 * Math.cos(t * .11 + j), 330 + j * 170, 0, tau); g.stroke(); }
  if (est !== "puntos") { g.fillStyle = E.rgba(C.acento, .045); g.beginPath(); g.roundRect(120 + 40 * Math.sin(t * .1), 300, 340, 520, 40); g.fill(); g.fillStyle = E.rgba(C.acento2 || C.acento, .04); g.beginPath(); g.roundRect(660 - 40 * Math.sin(t * .12), 980, 300, 520, 40); g.fill(); }
  g.restore();
  var lg = g.createRadialGradient(540 - ox * .6, 880 - oy * .6, 0, 540 - ox * .6, 880 - oy * .6, 560); lg.addColorStop(0, E.rgba(C.acento, .11)); lg.addColorStop(1, E.rgba(C.acento, 0)); g.fillStyle = lg; g.fillRect(0, 0, w, h);
}
function postproceso(t) {
  var vg = g.createRadialGradient(540, 960, 520, 540, 960, 1180); vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0," + (TH.vineta == null ? .5 : TH.vineta) + ")"); g.globalAlpha = 1; g.fillStyle = vg; g.fillRect(0, 0, 1080, 1920);
  if (!grano) grano = hacerGrano(); var gi = Math.floor(t * 24), ox = (gi * 53) % 256, oy = (gi * 91) % 256;
  g.save(); g.globalAlpha = TH.grano == null ? .045 : TH.grano; g.globalCompositeOperation = "overlay"; g.translate(-ox, -oy);
  for (var x = 0; x < 1080 + 256; x += 256) for (var y = 0; y < 1920 + 256; y += 256) g.drawImage(grano, x, y); g.restore();
}

/* ------------------------------ composiciones de plano ------------------------------ */
/* tit.y = línea base de la primera línea del titular; el antetítulo va 24 px sobre su parte alta */
var COMPOS = {
  arriba:   { box: { x: 70, y: 220, w: 940, h: 880 }, tit: { y: 1290, size: 112 }, panel: true,  titulo: "abajo" },
  abajo:    { box: { x: 70, y: 660, w: 940, h: 830 }, tit: { y: 405, size: 122 },  panel: true,  titulo: "arriba" },
  completa: { box: { x: 0, y: 190, w: 1080, h: 1300 }, tit: { y: 405, size: 128 }, panel: false, titulo: "encima" },
  flotante: { box: { x: 110, y: 780, w: 860, h: 700 }, tit: { y: 405, size: 122 }, panel: "tarjeta", titulo: "arriba" }
};
E.COMPOS = COMPOS;
function usoDe(comp, box) { var b = box || comp.box; return comp.titulo === "encima" ? { x: 70, y: 380, w: b.w - 140, h: b.h - 410 } : { x: 60, y: 50, w: b.w - 120, h: b.h - 100 }; } /* márgenes ≥ lo que recorta el zoom máximo (~6 %): el contenido nunca se corta en el borde del plano */

/* ------------------------------ cámara ------------------------------ */
function camara(sc, t) {
  var ks = sc.camara && sc.camara.length ? sc.camara : [{ t: sc.start, fx: .5, fy: .5, z: 1 }, { t: sc.end, fx: .5, fy: .5, z: 1.06 }];
  var z = ks[0].z, fx = ks[0].fx, fy = ks[0].fy;
  for (var i = 1; i < ks.length; i++) { var k = ks[i], d = k.d || .8; if (t <= k.t - d) break; var a = E.ease((t - (k.t - d)) / d), pk = ks[i - 1]; z = E.mix(pk.z, k.z, a); fx = E.mix(pk.fx, k.fx, a); fy = E.mix(pk.fy, k.fy, a); }
  // cámara lenta continua: un empuje suave a lo largo de TODO el plano y una deriva mínima, además de los movimientos que arrancan en cada golpe
  var dur = Math.max(1, (sc.end || 1) - (sc.start || 0)), pr = E.sat((t - (sc.start || 0)) / dur), ph = t - (sc.start || 0);
  return { z: z * (1 + .015 * pr), fx: fx + .035 * Math.sin(ph * .45 + (sc.start || 0)), fy: fy + .03 * Math.cos(ph * .37) };
}
function aplicarCamara(box, cm) { // el foco (fx,fy) se acerca al centro a medida que sube el zoom
  var k = Math.min(1, (cm.z - 1) * 7), px = box.w / 2 + (cm.fx * box.w - box.w / 2) * k, py = box.h / 2 + (cm.fy * box.h - box.h / 2) * k;
  var mx = box.w / 2 * (1 - 1 / cm.z), my = box.h / 2 * (1 - 1 / cm.z); // el encuadre nunca se sale de la caja: no se ve nada fuera del panel
  px = Math.max(box.w / 2 - mx, Math.min(box.w / 2 + mx, px)); py = Math.max(box.h / 2 - my, Math.min(box.h / 2 + my, py));
  g.translate(box.w / 2, box.h / 2); g.scale(cm.z, cm.z); g.translate(-px, -py);
}

/* ------------------------------ titular cinético ------------------------------ */
function titular(sc, t, comp, a) {
  var T = comp.tit, size = T.size, lines = sc.titular, local = t - sc.start;
  var en = (sc.enfasis || "").toLowerCase().replace(/[.,;:!?¿¡«»"]/g, ""), et = sc.enfasisT == null ? 1e9 : sc.enfasisT;
  g.save(); var maxW = 930, rows = [];
  lines.forEach(function (ln) { var s = size; g.font = E.font(s, 700, "titulo"); var w = g.measureText(ln).width; while (w > maxW && s > 54) { s -= 4; g.font = E.font(s, 700, "titulo"); w = g.measureText(ln).width; } rows.push({ s: s, t: ln }); });
  var y = T.y;
  if (comp.titulo === "encima") { var top = T.y - size - 120, hh = rows.length * (size + 14) + 220, sg = g.createLinearGradient(0, top, 0, top + hh); sg.addColorStop(0, E.rgba(C.bg, .9 * a)); sg.addColorStop(.75, E.rgba(C.bg, .62 * a)); sg.addColorStop(1, E.rgba(C.bg, 0)); g.fillStyle = sg; g.fillRect(0, top, 1080, hh); }
  rows.forEach(function (r, ri) {
    var words = r.t.split(" "), x = 80; g.font = E.font(r.s, 700, "titulo"); var sp = g.measureText(" ").width;
    g.save(); g.beginPath(); g.rect(0, y - r.s * 1.0, 1080, r.s * 1.3); g.clip();
    words.forEach(function (w, wj) {
      var ww = g.measureText(w).width, isEn = en && w.toLowerCase().replace(/[.,;:!?¿¡«»"]/g, "") === en;
      var sw = E.ease((local - ri * .09 - wj * .05) / .42), yy = y + (1 - sw) * r.s * .95, col = C.ink, k = 1, on = true;
      if (isEn) { on = t >= et - .02; k = on ? E.punch(t, et, .16) : 1; col = on ? C.acento : C.apagado; }
      g.save(); g.globalAlpha = a * E.sat(sw * 1.4); g.translate(x, yy); g.scale(k, k); g.fillStyle = col;
      if (isEn && on) { g.shadowColor = E.rgba(C.acento, .55); g.shadowBlur = 28; } g.textAlign = "left"; g.fillText(w, 0, 0); g.restore();
      if (isEn && on) { var u = E.ease((t - et) / .35); g.globalAlpha = a; E.rect(x, y + 10, ww * u, 8, C.acento, null, 4); }
      x += ww * (isEn ? 1.1 : 1) + sp; /* la palabra resaltada crece hacia la derecha: se le reserva su espacio para que nunca se pegue a la siguiente */
    });
    g.restore(); y += r.s + 12;
  });
  g.restore();
}

/* ambiente: partículas que suben despacio y un destello diagonal que cruza el plano; siempre hay algo vivo aunque la voz explique */
function ambiente(t, box, k) {
  g.save(); g.globalAlpha *= .9 * k;
  for (var i = 0; i < 16; i++) { var sp = 14 + 26 * E.hash(i + 7), x = E.hash(i * 3 + 1) * box.w + 18 * Math.sin(t * .5 + i), y = box.h - ((t * sp + E.hash(i * 3 + 2) * box.h) % (box.h + 40)) + 20; E.circle(x, y, 1.6 + 2.4 * E.hash(i + 33), E.rgba(C.acento, .12 + .22 * E.hash(i + 51))); }
  var ph = (t * .11) % 1.7 - .35, bx = ph * (box.w + 500) - 250, gr = g.createLinearGradient(bx - 150, 0, bx + 150, box.h * .45); gr.addColorStop(0, E.rgba(C.ink, 0)); gr.addColorStop(.5, E.rgba(C.ink, .045)); gr.addColorStop(1, E.rgba(C.ink, 0)); g.fillStyle = gr; g.fillRect(0, 0, box.w, box.h);
  g.restore();
}
/* ------------------------------ escena ------------------------------ */
function visualDe(sc) { return root.V[sc.visual.tipo] || root.V3[sc.visual.tipo]; }
/* el panel se dimensiona a lo que muestra el visual (V[tipo].alto): nada de paneles altos con una barra o una fila perdidas adentro */
function boxDe(sc, comp) {
  if (sc._box) return sc._box;
  var b = comp.box, v = visualDe(sc), nb = { x: b.x, y: b.y, w: b.w, h: b.h };
  if (comp.panel && v && v.alto) { var need = v.alto(sc.visual.p || {}, { x: 60, y: 50, w: b.w - 120, h: b.h - 100 }, E); if (need) { var h = Math.max(380, Math.min(b.h, Math.round(need + 110))); nb.y = b.y + Math.round((b.h - h) / 2); nb.h = h; } }
  return (sc._box = nb);
}
/* el panel crece al entrar cada elemento de una lista (cada golpe): no reserva alto vacío para lo que aún no se dijo. Devuelve la altura dibujada del panel. */
function altoPanel(sc, t, box) {
  var v = visualDe(sc); if (!v || !v.filas) return box.h; var f = v.filas(sc.visual.p || {}, { w: box.w - 120 }, E); if (!f || f.n < 2) return box.h;
  var G = sc.G || [], shown = 0, last = -9; for (var i = 0; i < G.length; i++) if (t >= G[i] - .05) { shown++; last = G[i]; }
  var filas = Math.min(f.n, Math.max(1, Math.ceil(Math.max(1, shown) / f.k))), previas = Math.max(1, filas - 1), k = filas > 1 ? E.ease((t - (last - .05)) / .25) : 1, vis = shown <= f.k ? 1 : previas + (filas - previas) * k, rows = Math.max(1, Math.min(f.n, vis));
  var rhs = f.rhs || Array.apply(null, Array(f.n)).map(function () { return f.rh; }), need = f.h0, sv = 0; rhs.forEach(function (r, j) { need += r; sv += r * E.sat(rows - j); });
  var top = 50 + (box.h - 100 - need) / 2; /* el contenido se centra en el panel final: el panel llega hasta la última fila visible + su margen */
  return Math.max(Math.min(box.h, 300), Math.min(box.h, Math.round(top + f.h0 + sv + 60)));
}
/* listas: el panel no aparece vacío; entra con su primer elemento (si el primer golpe llega tarde, solo se ve el titular hasta entonces) */
function alfaPanel(sc, t) { var v = visualDe(sc); if (!v || !(v.filas || v.tardio) || (sc.visual.p || {}).inicio != null) return 1; var G0 = (sc.G || [])[0]; if (G0 == null || G0 - sc.start < .6) return 1; return E.sat((t - (G0 - .06)) / .2); }
function foco(sc) { var comp = COMPOS[sc.compo] || COMPOS.arriba, box = boxDe(sc, comp), v = visualDe(sc), u = usoDe(comp, box), f = v && v.foco ? v.foco(sc.visual.p || {}, u) : { x: u.x + u.w / 2, y: u.y + u.h / 2 }; return { x: box.x + f.x, y: box.y + f.y }; }
/* sub-golpes: en cada palabra secundaria sale un anillo del foco del visual; así el plano nunca se queda quieto mientras la voz sigue explicando */
/* lista o ventana que entra en su primer golpe: hasta entonces el panel muestra su marco con una etiqueta (nunca un lienzo vacío) y no hay anillos */
function etiquetaEspera(sc, t, box, bh) {
  var v = visualDe(sc), G0 = (sc.G || [])[0]; if (!v || !(v.filas || v.tardio) || G0 == null || (sc.visual.p || {}).inicio != null) return; var la = 1 - E.sat((t - (G0 - .04)) / .16); if (la <= 0) return;
  var p = sc.visual.p || {}, txt = String(p.titulo || sc.antetitulo || "").toUpperCase(); g.save(); g.globalAlpha *= la;
  if (v.sinEtiqueta) { g.restore(); return; } /* (comparacion ya muestra sus tarjetas con título) */ E.text(txt, box.w / 2, bh / 2 - 6, 32, C.muted, { mono: true, heavy: true, align: "center", width: box.w - 120 });
  for (var i = 0; i < 3; i++) E.circle(box.w / 2 + (i - 1) * 34, bh / 2 + 40, 7 + 4 * Math.max(0, Math.sin(t * 5 - i * 1.1)), E.rgba(C.acento, .55)); g.restore(); }
function gestos(sc, t, box, comp) {
  var M = sc.M || []; if (!M.length) return; var v = visualDe(sc), u = usoDe(comp, box), f = v && v.foco ? v.foco(sc.visual.p || {}, u) : { x: u.x + u.w / 2, y: u.y + u.h / 2 };
  for (var i = 0; i < M.length; i++) { var dt = t - M[i]; if (dt < 0 || dt > .65) continue; var p = E.ease(dt / .65), a = 1 - p;
    g.save(); g.globalAlpha = .6 * a; g.strokeStyle = C.acento; g.lineWidth = 4 + 5 * a; g.beginPath(); g.arc(f.x, f.y, 40 + 360 * p, 0, tau); g.stroke(); g.globalAlpha = .3 * a; g.lineWidth = 3; g.beginPath(); g.arc(f.x, f.y, 20 + 220 * p, 0, tau); g.stroke(); g.restore(); }
}
function dibujarVisual(sc, t, box, cm, uso) {
  var v = visualDe(sc); if (!v) return;
  v.dibujar({ g: g, t: t, u: t - sc.start, box: { x: 0, y: 0, w: box.w, h: box.h }, uso: uso, p: sc.visual.p || {}, G: sc.G && sc.G.length ? sc.G : [sc.start + .5], th: TH, C: C, E: E, sc: sc, cam: cm });
}
function escena(i, t, a) {
  var sc = S[i], comp = COMPOS[sc.compo] || COMPOS.arriba, box = boxDe(sc, comp), uso = usoDe(comp, box), cm = camara(sc, t), local = t - sc.start;
  g.save(); g.globalAlpha = a;
  var yk = comp.tit.y - comp.tit.size - 20;
  g.save(); g.translate(0, 26 * (1 - E.ease(local / .5))); g.globalAlpha = a * E.ease(local / .4);
  E.rect(80, yk - 27, 10, 36, C.acento, null, 5); E.text((sc.antetitulo || "").toUpperCase(), 106, yk, 32, C.acento, { mono: true, heavy: true, width: 860 });
  g.restore();
  g.save(); g.translate(box.x, box.y);
  var intro = i === 0 ? E.ease(local / .4) : E.ease((local + TR.pre) / TR.dur); // el plano termina de entrar justo antes de su primera palabra g.globalAlpha = a * intro; var esc = E.mix(.965, 1, intro); g.translate(box.w / 2, box.h / 2); g.scale(esc, esc); g.translate(-box.w / 2, -box.h / 2);
  var panel = comp.panel, pal = 1;
  if (panel && pal > 0) { g.save(); g.globalAlpha *= pal;
    if (panel === "tarjeta") { g.translate(box.w / 2, box.h / 2); g.rotate(-.018 + .006 * Math.sin(t * .6)); g.translate(-box.w / 2, -box.h / 2); }
    var bh = altoPanel(sc, t, box);
    g.save(); g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 50; g.shadowOffsetY = 26; E.rect(0, 0, box.w, bh, E.rgba(C.panel, .92), null, 36); g.restore();
    E.rect(0, 0, box.w, bh, null, C.linea, 36, 2);
    g.save(); g.beginPath(); g.roundRect(0, 0, box.w, bh, 36); g.clip();
    g.save(); g.globalAlpha *= .5; g.strokeStyle = E.rgba(C.linea, .5); g.lineWidth = 1; var pxo = -(cm.fx - .5) * (cm.z - 1) * 300;
    for (var gx = -60; gx < box.w + 60; gx += 60) { g.beginPath(); g.moveTo(gx + pxo, 0); g.lineTo(gx + pxo, bh); g.stroke(); } for (var gy = 0; gy < bh; gy += 60) { g.beginPath(); g.moveTo(0, gy); g.lineTo(box.w, gy); g.stroke(); } g.restore();
    ambiente(t, box, 1);
    g.save(); g.translate(0, 4 * Math.sin(t * 1.15 + sc.start)); aplicarCamara(box, cm); dibujarVisual(sc, t, box, cm, uso); g.restore(); etiquetaEspera(sc, t, box, bh); gestos(sc, t, box, comp);
    var vg = g.createLinearGradient(0, 0, 0, bh); vg.addColorStop(0, "rgba(0,0,0,.18)"); vg.addColorStop(.2, "rgba(0,0,0,0)"); vg.addColorStop(.8, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.22)"); g.fillStyle = vg; g.fillRect(0, 0, box.w, bh);
    g.restore();
    g.restore();
  } else if (panel) { ambiente(t, box, 1); gestos(sc, t, box, comp); /* panel aún oculto: el plano no se queda quieto (partículas y anillos de sub-golpe) */
  } else { ambiente(t, box, .6); g.save(); aplicarCamara(box, cm); dibujarVisual(sc, t, box, cm, uso); g.restore(); gestos(sc, t, box, comp); }
  g.restore();
  if (sc.rotulo) { g.save(); g.globalAlpha = a * E.ease(local / .5); g.font = E.font(26, 700, "mono"); var rw = Math.min(940, g.measureText(sc.rotulo).width + 40), rx = 540 - rw / 2, ry = 1656; /* franja propia entre los subtítulos (hasta ~1644) y la línea del pie (1722): no pisa titular, panel ni subtítulos */ E.rect(rx, ry, rw, 52, E.rgba(C.bg, .88), C.alerta, 26, 2); E.text(sc.rotulo, rx + rw / 2, ry + 36, 26, C.alerta, { mono: true, heavy: true, align: "center", width: rw - 28 }); g.restore(); }
  g.globalAlpha = a; titular(sc, t, comp, a);
  g.restore();
}

/* ------------------------------ transiciones con sentido ------------------------------ */
var TR = { dur: .36, pre: .22 }, TD = TR.dur;
function transicion(i, t) { // entra la escena i; dura TD y termina 0.2 s después de su inicio
  var sc = S[i], t0 = sc.start - TR.pre, p = E.sat((t - t0) / TD), tipo = (sc.transicion && sc.transicion.tipo) || "ficha", ez = E.io(p), fa = foco(S[i - 1]), fb = foco(sc);
  if (tipo === "empuje") {
    var dir = (sc.transicion && sc.transicion.dir) || "izq", dx = dir === "izq" ? -1 : dir === "der" ? 1 : 0, dy = dir === "arriba" ? -1 : dir === "abajo" ? 1 : 0;
    g.save(); g.translate(dx * 1080 * ez * .55, dy * 1920 * ez * .22); escena(i - 1, t, 1 - E.sat(p * 1.25)); g.restore();
    g.save(); g.translate(-dx * 1080 * (1 - ez) * .55, -dy * 1920 * (1 - ez) * .22); escena(i, t, E.sat(p * 1.4)); g.restore();
  } else if (tipo === "zoom") {
    var k = 1 + 1.1 * ez * ez; g.save(); g.translate(fa.x, fa.y); g.scale(k, k); g.translate(-fa.x, -fa.y); escena(i - 1, t, 1 - E.sat(p * 1.5)); g.restore();
    var k2 = E.mix(.8, 1, ez); g.save(); g.translate(fb.x, fb.y); g.scale(k2, k2); g.translate(-fb.x, -fb.y); escena(i, t, E.sat((p - .3) * 1.6)); g.restore();
  } else if (tipo === "barrido") {
    escena(i - 1, t, 1); var xx = -140 + 1360 * ez; g.save(); g.beginPath(); g.rect(0, 0, xx, 1920); g.clip(); fondo(t, { x: 0, y: 0 }); escena(i, t, 1); g.restore();
    g.save(); g.fillStyle = C.acento; g.globalAlpha = .9 * (1 - Math.abs(p - .5) * 1.4); g.fillRect(xx - 6, 0, 12, 1920); g.restore();
  } else { // ficha: un token del plano que sale viaja al foco del que entra
    var s1 = 1 - E.sat(p * 1.6), s2 = E.sat((p - .35) * 1.7);
    g.save(); g.translate(fa.x, fa.y); var q = E.mix(1, .9, ez); g.scale(q, q); g.translate(-fa.x, -fa.y); escena(i - 1, t, s1); g.restore();
    g.save(); g.translate(fb.x, fb.y); var q2 = E.mix(1.07, 1, E.ease(s2)); g.scale(q2, q2); g.translate(-fb.x, -fb.y); escena(i, t, s2); g.restore();
    var tx = E.mix(fa.x, fb.x, ez), ty = E.mix(fa.y, fb.y, ez) - Math.sin(ez * Math.PI) * 140, rr = 20 + 26 * Math.sin(ez * Math.PI);
    g.save(); g.globalAlpha = Math.min(1, Math.sin(p * Math.PI) * 2.4); E.glow(C.acento, 34, function () { E.circle(tx, ty, rr, C.acento); }); E.circle(tx, ty, rr * .45, C.bg); g.restore();
  }
}

/* ------------------------------ subtítulos, cabecera, pie ------------------------------ */
function subtitulos(t) {
  var row = D.captions.find(function (c) { return t >= c.start && t < c.end; }); if (!row) return;
  var estilo = TH.subtitulos || "caja", inn = E.sat((t - row.start) / .1), size = estilo === "terminal" ? 46 : 52, fam = estilo === "terminal" ? "mono" : "texto";
  g.font = E.font(size, 700, fam); var sp = g.measureText(" ").width, ws = row.words.map(function (w) { return g.measureText(w.w).width; }), total = ws.reduce(function (a, b) { return a + b; }, 0) + sp * (ws.length - 1);
  var scale = Math.min(1, 860 / total); g.save(); g.globalAlpha = inn; g.translate(540, 0); g.scale(scale, scale); var y = 1608;
  if (estilo === "caja") { E.rect(-total / 2 - 36, y - 76, total + 72, 112, E.rgba(C.bg, .93), C.linea, 20); E.rect(-total / 2 - 28, y - 60, 5, 80, C.acento, null, 3); }
  else if (estilo === "terminal") { E.rect(-total / 2 - 70, y - 70, total + 130, 104, E.rgba(C.bg, .92), C.linea, 10); E.text(">", -total / 2 - 44, y - 2, 46, C.acento, { mono: true, heavy: true }); }
  else { g.shadowColor = "rgba(0,0,0,.7)"; g.shadowBlur = 20; g.shadowOffsetY = 4; }
  var x = -total / 2;
  row.words.forEach(function (w, j) { var nx = row.words[j + 1], cur = t >= w.t - .03 && (!nx || t < nx.t - .03), done = nx && t >= nx.t - .03; g.textAlign = "left"; g.font = E.font(size, 700, fam); g.fillStyle = cur ? C.acento : done ? C.ink : C.apagado2; g.fillText(w.w, x, y);
    if (cur && estilo !== "terminal") E.rect(x, y + 14, ws[j], 5, C.acento, null, 2); x += ws[j] + sp; });
  g.restore();
}
function cabecera(t) {
  g.save(); E.rect(80, 118, 14, 34, C.acento, null, 4); E.rect(98, 118, 14, 20, E.rgba(C.acento, .55), null, 4);
  E.text(TH.marcaTexto || "PRADERA", 130, 148, 32, C.ink, { heavy: true, fam: "titulo", width: 420 }); E.text(TH.serie || "", 1000, 146, 28, C.muted, { mono: true, align: "right", width: 420 });
  E.line(80, 178, 1000, 178, C.linea, 2); E.line(80, 178, 80 + 920 * E.sat(t / D.duration), 178, C.acento, 4); g.restore();
}
function pie() {
  E.line(80, 1722, 1000, 1722, C.linea, 2); var f = D.fuente || {};
  E.text(f.pie || "", 80, 1774, 27, C.muted, { mono: true, width: 760 }); E.text(f.fecha || "", 1000, 1774, 27, C.muted, { mono: true, align: "right", width: 260 });
}

/* ------------------------------ frame ------------------------------ */
function frame(t) {
  var i = 0; for (var k = 0; k < S.length; k++) if (t >= S[k].start) i = k;
  var sc = S[i], cm0 = camara(sc, t), o = { x: (cm0.fx - .5) * (cm0.z - 1) * 960, y: (cm0.fy - .5) * (cm0.z - 1) * 960 };
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.shadowBlur = 0;
  fondo(t, o); cabecera(t);
  var next = S[i + 1];
  if (next && t >= next.start - TR.pre && t < next.start - TR.pre + TR.dur) transicion(i + 1, t);
  else if (i > 0 && t < sc.start - TR.pre + TR.dur) transicion(i, t);
  else escena(i, t, 1);
  g.globalAlpha = 1; subtitulos(t); pie(); postproceso(t);
}
E.arrancar = function (datos) {
  D = datos; S = D.escenas; var esperas = []; CL = {};
  Object.keys(D.capturas || {}).forEach(function (id) { var c = D.capturas[id]; CL[id] = { fps: c.fps, w: c.w, h: c.h, segundos: c.segundos, imgs: c.cuadros.map(function (u) { var im = new Image(); esperas.push(new Promise(function (ok) { im.onload = ok; im.onerror = ok; })); im.src = u; return im; }) }; }); if (D.trans) { TR.dur = D.trans.dur; TR.pre = D.trans.pre; TD = TR.dur; } var cv = document.querySelector("canvas"); E.init(cv, cv.getContext("2d"), D.tema);
  root.pradera = { duration: D.duration, frame: frame, listo: Promise.all(esperas), avisos: E.avisos, escenas: S.map(function (s) { var cp = COMPOS[s.compo] || COMPOS.arriba, bx = boxDe(s, cp); return { id: s.id, start: s.start, end: s.end, compo: s.compo, G: s.G, M: s.M, box: { x: bx.x, y: bx.y, w: bx.w, h: bx.h } }; }) }; frame(.5);
};
root.E = E;
})(window);
