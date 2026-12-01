/*
 * Pradera · formatos de escena: cada uno dibuja la ESTRUCTURA (titular, dato, oferta, lista…) usando SOLO los tokens del estilo
 * (S.color, S.font, S.txt, S.caja…) y las medidas de la zona segura (L.seguro). Cualquier formato sirve con cualquier estilo.
 *
 *   PV.formatos[id](g, datos, S, L, len, ctx) → { draw(g, t), ev: [{ at, kind, gain? }] }
 *     len  = segundos que dura la escena en pantalla; t = segundo local (0..len)
 *     draw = función pura de t (sin estado entre cuadros); ev = efectos de sonido atados a las animaciones (el kit del estilo los traduce)
 *     ctx  = { img(clave) → imagen del usuario ya cargada o null }
 *
 * Los metadatos de cada formato (límites, ejemplo, duración mínima) viven en media/video/formatos.json.
 */
(function (root) {
  "use strict";
  var PV = root.PraderaVideo;
  if (!PV || PV.formatos) return;
  var A = PV.anim, ease = PV.ease, clamp = PV.clamp, lerp = PV.lerp, span = PV.span, CAPT = root.PraderaCapt;
  var F = PV.formatos = {};

  // ---------------------------------------------------------------- utilidades comunes
  var SYM = { CLP: "$", USD: "US$", EUR: "€", MXN: "MX$", ARS: "AR$", COP: "COL$", PEN: "S/", UF: "UF " };
  function money(n, moneda) { var c = String(moneda || "CLP").toUpperCase(), dec = c === "CLP" || c === "COP" || c === "ARS" ? 0 : (Math.round(n) === n ? 0 : 2); return (SYM[c] !== undefined ? SYM[c] : c + " ") + PV.text.number(n, dec); }
  /** Color de texto con mejor contraste sobre un fondo de la paleta. */
  function sobre(S, c) { var best = "texto", bc = 0; ["texto", "fondo", "#111111", "#ffffff"].forEach(function (k) { var v = S.contraste(k, c); if (v > bc) { bc = v; best = k; } }); return S.color(best); }
  function ent(S) { return S.mov.entrada || "pop"; }
  function entDur(tipo) { return tipo === "mascara" ? 0.4 : tipo === "fundido" || tipo === "escala" ? 0.35 : 0.3; }
  function inset(sg, f) { f = f || 0.97; return { x: sg.x + sg.w * (1 - f) / 2, y: sg.y, w: sg.w * f, h: sg.h }; }
  var EV = function () { var l = []; return { l: l, add: function (at, kind, gain) { l.push({ at: at, kind: kind, gain: gain }); } }; };
  var tk = function (len, k) { return clamp(len / (k || 5), 0.45, 1); };      // comprime los tiempos si la escena es corta
  function check(g, cx, cy, r, color) { g.save(); g.strokeStyle = color; g.lineWidth = Math.max(4, r * 0.28); g.lineCap = "round"; g.lineJoin = "round"; g.beginPath(); g.moveTo(cx - r * 0.45, cy + r * 0.02); g.lineTo(cx - r * 0.1, cy + r * 0.38); g.lineTo(cx + r * 0.5, cy - r * 0.32); g.stroke(); g.restore(); }
  function cover(g, img, r, radio) {
    g.save(); PV.rrect(g, r.x, r.y, r.w, r.h, radio || 0); g.clip();
    var s = Math.max(r.w / img.width, r.h / img.height), w = img.width * s, h = img.height * s; g.drawImage(img, r.x + (r.w - w) / 2, r.y + (r.h - h) / 2, w, h); g.restore();
  }
  /** Caja de resalte que envuelve las mayúsculas de la fuente (mide una «H») y deja aire abajo para ¿ ? y tildes. */
  function hiBox(g, S, size, role, base) { g.font = S.font(role, size); var a = g.measureText("H").actualBoundingBoxAscent || size * 0.75; return { y: base - a - size * 0.1, h: a + size * 0.27 }; }
  /** Color de la línea que tacha el precio anterior: el de la paleta que más contrasta con el fondo (nunca un verde pálido sobre texto claro). */
  function tachado(S) { var k = ["acento", "acento2"].filter(function (c) { return S.contraste(c, "fondo") >= 4.5; })[0]; return S.color(k || "texto"); }
  function shadowOf(S) { return S.def.textoSombra || null; }

  // ---------------------------------------------------------------- frase grande (gancho y bloque)
  function frase(g, d, S, L, len, o) {
    var sg = inset(L.seguro), E = EV(), stg = Math.min(0.14, S.mov.stagger || 0.08) * (len < 3.5 ? 0.8 : 1), tipo = ent(S), pf = 1;
    var texto = d.texto !== undefined ? d.texto : d.frase;
    var lay = S.flujo(g, texto, { maxW: sg.w, maxH: sg.h * (d.promesa ? 0.58 : 0.74), max: o.max, min: 56, role: "display", lh: 1.06 });
    var pro = d.promesa ? S.flujo(g, d.promesa, { maxW: sg.w, maxH: sg.h * 0.18, max: 58, min: 34, role: "sans", weight: 600, lh: 1.2, upper: false }) : null;
    var firma = d.firma ? 1 : 0, gap = 48 * pf, totalH = lay.h + (pro ? gap + pro.h : 0), by = sg.y + (sg.h - totalH) / 2 - (firma ? 20 : 0);
    var t0 = 0.12, wt = lay.words.map(function (w, i) { return t0 + i * stg; }), tEnd = t0 + lay.n * stg;
    var hiFirst = -1; lay.words.forEach(function (w, i) { if (w.hi && hiFirst < 0) hiFirst = i; });
    if (o.gancho) { E.add(0, "subida", 0.9); E.add(hiFirst >= 0 ? wt[hiFirst] + 0.05 : 0.3, "impacto", 1); }
    else E.add(0.02, "entrada", 0.8);
    lay.words.slice(0, 8).forEach(function (w, i) { if (!(o.gancho && i === hiFirst)) E.add(wt[i], "palabra", 0.5); });
    if (pro) E.add(tEnd + 0.25, "entrada", 0.7);
    var sh = shadowOf(S);
    return {
      ev: E.l,
      draw: function (g, t) {
        lay.words.forEach(function (w, i) {
          var p = (t - wt[i]) / entDur(tipo), bb = { x: sg.x + w.x, y: by + w.y - lay.size * 0.82, w: w.w, h: lay.size };
          A.aplicar(g, A.entrada(tipo, p, { de: 0.5 }), bb, function () {
            var color = S.color("texto");
            if (w.hi) {
              var hp = ease.outCubic(clamp((t - wt[i] - 0.1) / 0.35)), pad = lay.size * 0.1;
              var hb = hiBox(g, S, lay.size, "display", by + w.y); g.fillStyle = S.color("acento"); g.fillRect(bb.x - pad, hb.y, (w.w + pad * 2) * hp, hb.h);
              color = hp > 0.5 ? sobre(S, "acento") : color;
            }
            S.palabra(g, w, lay, sg.x, by, { color: color, shadow: sh && !w.hi ? sh : undefined });
          });
        });
        if (pro) {
          var pp = (t - tEnd - 0.25) / 0.45, py = by + lay.h + gap;
          A.aplicar(g, A.entrada("deslizar", pp, { dir: "abajo", dist: 40 }), { x: sg.x, y: py, w: sg.w, h: pro.h }, function () {
            pro.words.forEach(function (w) { S.txt(g, w.t, { x: sg.x + w.x, y: py + w.y, size: pro.size, role: "sans", weight: 600, color: S.color("texto", 0.88) }); });
          });
        }
        if (d.firma) S.txt(g, d.firma, { x: sg.x + sg.w / 2, y: sg.y + sg.h - 14, size: 38, role: "sans", weight: 600, align: "center", color: S.color("texto", 0.7), alpha: clamp((t - 0.5) / 0.4), maxW: sg.w });
      },
    };
  }
  F.gancho = function (g, d, S, L, len) { return frase(g, d, S, L, len, { max: 190, gancho: true }); };
  F.bloque = function (g, d, S, L, len) { return frase(g, d, S, L, len, { max: 200 }); };

  // ---------------------------------------------------------------- subtítulo viral palabra por palabra
  F.subtitulo = function (g, d, S, L, len) {
    var sg = inset(L.seguro, 0.96), n = clamp(Math.round(Number(d.palabrasPorGrupo) || 2), 1, 3), E = EV(), resalte = d.resalte || "caja";
    var words = CAPT.palabras(d.texto), pesos = CAPT.pesos(words), groups = [], i;
    for (i = 0; i < words.length; i += n) groups.push({ w: words.slice(i, i + n), p: pesos.slice(i, i + n) });
    var useLen = Math.max(0.6, len - 0.3), tot = pesos.reduce(function (a, b) { return a + b; }, 0) || 1, acc = 0;
    groups.forEach(function (gr) { gr.a = 0.1 + useLen * acc / tot; var s = gr.p.reduce(function (x, y) { return x + y; }, 0); acc += s; gr.b = 0.1 + useLen * acc / tot; gr.lay = S.flujo(g, gr.w.join(" "), { maxW: sg.w, maxH: sg.h * 0.4, max: n === 1 ? 260 : 190, min: 60, role: "display", lh: 1.05 }); gr.sum = s;
      var c = 0; gr.sub = gr.w.map(function (w, j) { var a = gr.a + (gr.b - gr.a) * c / gr.sum; c += gr.p[j]; return [a, gr.a + (gr.b - gr.a) * c / gr.sum]; }); });
    groups.slice(0, 24).forEach(function (gr) { E.add(gr.a, "palabra", 0.5); });
    var cy = d.posicion === "inferior" ? sg.y + sg.h * 0.74 : sg.y + sg.h * 0.5, sh = shadowOf(S);
    return {
      ev: E.l,
      draw: function (g, t) {
        var gi = 0; for (var q = 0; q < groups.length; q++) if (t >= groups[q].a) gi = q;
        var gr = groups[gi], lay = gr.lay, by = cy - lay.h / 2, p = (t - gr.a) / 0.16;
        var bb = { x: sg.x, y: by, w: sg.w, h: lay.h };
        A.aplicar(g, A.entrada("pop", p, { de: 0.82 }), bb, function () {
          lay.words.forEach(function (w) {
            var a = gr.sub[w.i], on = t >= a[0] && t < a[1] || (gi === groups.length - 1 && t >= a[0]), bx = sg.x, wy = by + w.y, pad = lay.size * 0.08;
            var color = S.color("texto");
            if (on && resalte === "caja") { var hb = hiBox(g, S, lay.size, "display", wy); g.fillStyle = S.color("acento"); PV.rrect(g, bx + w.x - pad, hb.y, w.w + pad * 2, hb.h, S.caja.radio > 0 ? 14 : 0); g.fill(); color = sobre(S, "acento"); }
            else if (on && resalte === "color") color = S.color("acento");
            S.txt(g, w.t, { x: bx + w.x, y: wy, size: lay.size, role: "display", color: color, stroke: on && resalte === "caja" ? undefined : { w: lay.size * 0.12, color: S.color("fondo") }, shadow: sh });
            if (on && resalte === "subrayado") { g.fillStyle = S.color("acento"); g.fillRect(bx + w.x, wy + lay.size * 0.1, w.w, Math.max(6, lay.size * 0.07)); }
          });
        });
      },
    };
  };

  // ---------------------------------------------------------------- dato grande
  F.dato = function (g, d, S, L, len) {
    var sg = inset(L.seguro, 0.96), k = tk(len, 5), E = EV(), valor = Number(d.valor) || 0, dec = Math.max(0, Math.min(4, d.decimales | 0)), pre = d.prefijo || "", uni = d.unidad || "";
    var tit = S.flujo(g, d.titular || "", { maxW: sg.w, maxH: sg.h * 0.22, max: 80, min: 40, role: "sans", weight: 700, lh: 1.12, upper: false });
    var serie = (d.serie || []).slice(0, 8).map(function (x) { return typeof x === "object" ? { v: Number(x.valor) || 0, e: x.etiqueta } : { v: Number(x) || 0 }; });
    var barH = serie.length ? Math.min(sg.h * 0.26, 330) : 0, hasLab = serie.some(function (s) { return s.e; }), pieH = d.pie ? 60 : 0, labH = hasLab ? 56 : 0;
    var numTop = sg.y + tit.h + 30, numBot = sg.y + sg.h - barH - labH - pieH - (serie.length ? 40 : 0) - (d.etiqueta ? 70 : 0);
    var full = pre + PV.text.number(valor, dec), fs = 320; g.font = S.font("display", fs); var fw = g.measureText(full + (uni ? " " : "")).width + (uni ? S.medir(g, uni, fs * 0.4, "display") : 0);
    var size = Math.min(fs, Math.floor(fs * sg.w / Math.max(1, fw)), Math.floor((numBot - numTop) * 0.95)); size = Math.max(90, size);
    var t0 = 0.25 * k, dur = 1.2 * k, maxV = Math.max.apply(null, serie.map(function (s) { return s.v; }).concat([1e-9]));
    for (var i = 0; i < 10; i++) E.add(t0 + i * dur / 10, "tick", 0.55);
    E.add(t0 + dur + 0.05, "impacto", 0.9);
    return {
      ev: E.l,
      draw: function (g, t) {
        var tp = (t - 0.05) / 0.4;
        A.aplicar(g, A.entrada("deslizar", tp, { dir: "abajo", dist: 40 }), { x: sg.x, y: sg.y, w: sg.w, h: tit.h }, function () { tit.words.forEach(function (w) { S.txt(g, w.t, { x: sg.x + w.x, y: sg.y + w.y, size: tit.size, role: "sans", weight: 700, color: S.color("texto") }); }); });
        var p = ease.outExpo(clamp((t - t0) / dur)), cur = valor * p, str = pre + PV.text.number(cur, dec), cy = numTop + (numBot - numTop) / 2 + size * 0.36;
        var pop = A.enfasis("zoom-golpe", t - (t0 + dur), { amp: 0.06 });
        g.save(); g.translate(sg.x + sg.w / 2, cy - size * 0.3); g.scale(pop.sx, pop.sy); g.translate(-(sg.x + sg.w / 2), -(cy - size * 0.3));
        var uw = uni ? S.medir(g, uni, size * 0.4, "display") + 16 : 0, nw = S.medir(g, pre + PV.text.number(valor, dec), size, "display"), x0 = sg.x + sg.w / 2 - (nw + uw) / 2;
        S.txt(g, str, { x: x0, y: cy, size: size, role: "display", color: S.color("acento"), shadow: shadowOf(S), alpha: clamp(t / 0.15) });
        if (uni) S.txt(g, uni, { x: x0 + nw + 16, y: cy, size: size * 0.4, role: "display", color: S.color("texto"), alpha: clamp(t / 0.15) });
        g.restore();
        if (d.etiqueta) S.txt(g, d.etiqueta, { x: sg.x + sg.w / 2, y: cy + 62, size: 44, role: "sans", weight: 600, align: "center", color: S.color("texto", 0.8), maxW: sg.w, alpha: clamp((t - 0.6) / 0.4) });
        if (serie.length) {
          var gap = 18, bw = (sg.w - gap * (serie.length - 1)) / serie.length, by = sg.y + sg.h - pieH - labH;
          serie.forEach(function (s, j) {
            var bp = ease.outCubic(clamp((t - (0.5 + j * 0.08) * k) / 0.55)), h = Math.max(6, barH * s.v / maxV * bp), x = sg.x + j * (bw + gap), last = j === serie.length - 1;
            g.fillStyle = last ? S.color("acento") : S.color("texto", 0.28); g.fillRect(x, by - h, bw, h);
            if (s.e) S.txt(g, s.e, { x: x + bw / 2, y: by + 44, size: 34, role: "sans", weight: 600, align: "center", color: S.color("texto", 0.85), maxW: bw + gap - 4, alpha: bp });
          });
        }
        if (d.pie) S.txt(g, d.pie, { x: sg.x + sg.w / 2, y: sg.y + sg.h - 8, size: 38, role: "sans", weight: 500, align: "center", color: S.color("texto", 0.7), maxW: sg.w, alpha: clamp((t - 1) / 0.5) });
      },
    };
  };

  // ---------------------------------------------------------------- antes / después
  F["antes-despues"] = function (g, d, S, L, len, ctx) {
    var sg = inset(L.seguro, 0.98), E = EV(), k = tk(len, 6), panel = { x: sg.x, y: sg.y, w: sg.w, h: sg.h }, rad = S.caja.radio;
    var t0 = len * 0.42, t1 = t0 + (d.divisor === "corte" ? 0.01 : 0.6 * k);
    var states = [d.antes || {}, d.despues || {}].map(function (st, idx) {
      var fill = idx ? S.color("acento") : S.color("tarjeta"), ink = sobre(S, idx ? "acento" : "tarjeta");
      var pad = 40, img = st.imagen ? ctx.img(st.imagen) : null, imgH = img ? panel.h * 0.42 : 0, inner = { x: panel.x + pad, y: panel.y + 150 + imgH, w: panel.w - pad * 2, h: panel.h - 150 - imgH - 170 };
      var val = st.valor !== undefined && st.valor !== "" ? S.flujo(g, String(st.valor), { maxW: inner.w, maxH: inner.h * 0.55, max: 260, min: 70, role: "display", lh: 1.0, upper: false }) : null;
      var tx = st.texto ? S.flujo(g, st.texto, { maxW: inner.w, maxH: inner.h * (val ? 0.4 : 0.9), max: 72, min: 34, role: "sans", weight: 600, lh: 1.18, upper: false }) : null;
      return { st: st, fill: fill, ink: ink, img: img, imgH: imgH, inner: inner, val: val, tx: tx };
    });
    var res = d.resultado ? S.flujo(g, d.resultado, { maxW: panel.w - 150, maxH: 130, max: 54, min: 34, role: "display", lh: 1.1, align: "center" }) : null;
    E.add(0.05, "entrada", 0.8); if (d.divisor !== "corte") E.add(t0, "transicion", 1); E.add(t1, "impacto", 0.9); if (res) E.add(t1 + 0.35, "cierre", 0.9);
    function paint(g, s, idx, t, alpha) {
      var inner = s.inner, y = inner.y, content = (s.val ? s.val.h : 0) + (s.tx ? s.tx.h + (s.val ? 18 : 0) : 0), room = inner.h, oy = y + Math.max(0, (room - content) / 2);
      g.save(); g.globalAlpha *= alpha;
      S.caja(g, panel, { fill: s.fill, radio: rad });
      if (s.img) cover(g, s.img, { x: panel.x + 40, y: panel.y + 130, w: panel.w - 80, h: s.imgH - 20 }, Math.min(rad, 24));
      var lab = String(s.st.titulo || (idx ? "Después" : "Antes")), pillW = S.medir(g, lab.toUpperCase(), 52, "display") + 56;
      S.caja(g, { x: panel.x + 40, y: panel.y + 40, w: pillW, h: 80 }, { fill: S.color(idx ? "fondo" : "acento"), radio: Math.min(rad, 40), borde: S.caja.borde ? 4 : 0 });
      S.txt(g, lab, { x: panel.x + 40 + 28, y: panel.y + 40 + 58, size: 52, role: "display", upper: true, color: sobre(S, idx ? "fondo" : "acento"), maxW: panel.w - 160 });
      var yy = oy;
      if (s.val) { s.val.words.forEach(function (w) { S.txt(g, w.t, { x: inner.x + w.x, y: yy + w.y, size: s.val.size, role: "display", color: s.ink }); }); yy += s.val.h + 18; }
      if (s.tx) s.tx.words.forEach(function (w) { S.txt(g, w.t, { x: inner.x + w.x, y: yy + w.y, size: s.tx.size, role: "sans", weight: 600, color: s.ink }); });
      if (idx && res) {
        var rp = (t - t1 - 0.3) / 0.4, rh = res.h + 40, ry = panel.y + panel.h - rh - 40, bw = Math.min(panel.w - 80, res.w + 90);
        A.aplicar(g, A.entrada("pop", rp, {}), { x: panel.x + (panel.w - bw) / 2, y: ry, w: bw, h: rh }, function () {
          S.caja(g, { x: panel.x + (panel.w - bw) / 2, y: ry, w: bw, h: rh }, { fill: S.color("fondo"), radio: Math.min(rad, 30) });
          res.words.forEach(function (w) { S.txt(g, w.t, { x: panel.x + 75 + w.x, y: ry + 20 + w.y, size: res.size, role: "display", color: sobre(S, "fondo") }); });
        });
      }
      g.restore();
    }
    return {
      ev: E.l,
      draw: function (g, t) {
        A.aplicar(g, A.entrada("escala", t / 0.4, { de: 0.94 }), panel, function () {
          paint(g, states[0], 0, t, 1);
          var p = ease.inOut(clamp((t - t0) / (t1 - t0))), dx = panel.x + panel.w * (1 - p);
          if (p > 0) {
            g.save(); g.beginPath(); g.rect(dx, panel.y - 30, panel.w, panel.h + 60); g.clip(); paint(g, states[1], 1, t, 1); g.restore();
            if (p < 1 && d.divisor !== "corte") { g.fillStyle = S.color("texto"); g.fillRect(dx - 5, panel.y, 10, panel.h); g.beginPath(); g.arc(dx, panel.y + panel.h / 2, 34, 0, Math.PI * 2); g.fillStyle = S.color("acento2"); g.fill(); g.lineWidth = 6; g.strokeStyle = S.color("texto"); g.stroke(); }
          }
        });
      },
    };
  };

  // ---------------------------------------------------------------- titular con cinta
  F.titular = function (g, d, S, L, len) {
    var sg = inset(L.seguro, 0.97), E = EV(), k = tk(len, 5), hasRib = d.cinta && d.cinta.length, ribH = hasRib ? 104 : 0, left = true;
    var etq = String(d.etiqueta || "").toUpperCase(), chipW = etq ? S.medir(g, etq, 54, "display", 400) + 64 : 0, chipH = etq ? 88 : 0;
    var avail = sg.h - ribH - (hasRib ? 36 : 0) - chipH - (etq ? 34 : 0);
    var tit = S.flujo(g, d.titular, { maxW: sg.w, maxH: avail * (d.bajada ? 0.62 : 0.85), max: 150, min: 54, role: "display", lh: 1.06, align: "left" });
    var baj = d.bajada ? S.flujo(g, d.bajada, { maxW: sg.w, maxH: avail * 0.3, max: 50, min: 32, role: "sans", weight: 500, lh: 1.22, align: "left", upper: false }) : null;
    var meta = [d.fuente, d.fecha].filter(Boolean).join("  ·  "), metaH = meta ? 56 : 0;
    var stack = chipH + (etq ? 34 : 0) + tit.h + (baj ? 26 + baj.h : 0) + (meta ? 22 + metaH : 0), top = sg.y + Math.max(0, (sg.h - ribH - (hasRib ? 36 : 0) - stack) / 2);
    var tt = top + chipH + (etq ? 34 : 0), items = hasRib ? d.cinta.join("    •    ") : "", ribY = sg.y + sg.h - ribH, speed = 150;
    E.add(0.0, "subida", 0.8); E.add(0.28, "impacto", 0.8); E.add(0.55, "entrada", 0.7); if (hasRib) E.add(0.9, "entrada", 0.5);
    return {
      ev: E.l,
      draw: function (g, t) {
        if (etq) A.aplicar(g, A.entrada("deslizar", t / 0.35, { dir: "izq", dist: 120 }), { x: sg.x, y: top, w: chipW, h: chipH }, function () {
          S.caja(g, { x: sg.x, y: top, w: chipW, h: chipH }, { fill: S.color("acento"), radio: Math.min(S.caja.radio, 14) });
          S.txt(g, etq, { x: sg.x + 32, y: top + 64, size: 54, role: "display", color: sobre(S, "acento") });
        });
        A.aplicar(g, A.entrada("mascara", (t - 0.25) / 0.55, {}), { x: sg.x, y: tt, w: sg.w, h: tit.h }, function () { tit.words.forEach(function (w) { S.txt(g, w.t, { x: sg.x + w.x, y: tt + w.y, size: tit.size, role: "display", color: S.color("texto"), shadow: shadowOf(S) }); }); });
        var y = tt + tit.h;
        if (baj) { var bp = (t - 0.7) / 0.4; A.aplicar(g, A.entrada("deslizar", bp, { dir: "abajo", dist: 30 }), { x: sg.x, y: y + 26, w: sg.w, h: baj.h }, function () { baj.words.forEach(function (w) { S.txt(g, w.t, { x: sg.x + w.x, y: y + 26 + w.y, size: baj.size, role: "sans", weight: 500, color: S.color("texto", 0.9) }); }); }); y += 26 + baj.h; }
        if (meta) S.txt(g, meta, { x: sg.x, y: y + 22 + 40, size: 38, role: "sans", weight: 600, color: S.color("acento"), maxW: sg.w, alpha: clamp((t - 0.9) / 0.4) });
        if (hasRib) {
          var rp = (t - 0.2) / 0.4;
          A.aplicar(g, A.entrada("deslizar", rp, { dir: "abajo", dist: 90 }), { x: sg.x, y: ribY, w: sg.w, h: ribH }, function () {
            g.fillStyle = S.color("acento"); g.fillRect(sg.x, ribY, sg.w, ribH);
            g.save(); g.beginPath(); g.rect(sg.x, ribY, sg.w, ribH); g.clip();
            g.font = S.font("sans", 48, 700); var w1 = g.measureText(items + "    •    ").width, off = (t * speed) % w1;
            for (var x = sg.x - off; x < sg.x + sg.w; x += w1) S.txt(g, items + "    •    ", { x: x, y: ribY + 68, size: 48, role: "sans", weight: 700, color: sobre(S, "acento"), crit: false });
            g.restore();
            S.registrar(g, sg.x, ribY, sg.w, ribH, "cinta");
          });
        }
      },
    };
  };

  // ---------------------------------------------------------------- carrusel de puntos
  F.carrusel = function (g, d, S, L, len) {
    var sg = inset(L.seguro, 0.97), E = EV(), pts = (d.puntos || []).slice(0, 6), n = pts.length, numerar = d.numerar !== false;
    var titH = d.titulo ? 110 : 0, dotsH = 70, cardW = sg.w * 0.88, cardH = Math.min(sg.h - titH - dotsH - 30, sg.h * 0.55), cx = sg.x + (sg.w - cardW) / 2, cy = sg.y + titH + 10;
    var slot = (len - 0.4) / Math.max(1, n), cards = pts.map(function (p, i) {
      var pad = 44, bw = cardW - pad * 2, top = pad + (numerar ? 128 : 0);
      var t1 = S.flujo(g, p.titulo, { maxW: bw, maxH: (cardH - top - pad) * (p.texto ? 0.55 : 0.9), max: 96, min: 44, role: "display", lh: 1.08, align: "left", upper: S.mayusculas });
      var t2 = p.texto ? S.flujo(g, p.texto, { maxW: bw, maxH: cardH - top - pad - t1.h - 26, max: 50, min: 32, role: "sans", weight: 500, lh: 1.25, align: "left", upper: false }) : null;
      return { t1: t1, t2: t2, pad: pad, top: top, at: 0.3 + i * slot };
    });
    cards.forEach(function (c, i) { E.add(c.at, i ? "entrada" : "palabra", 0.8); });
    return {
      ev: E.l,
      draw: function (g, t) {
        if (d.titulo) A.aplicar(g, A.entrada("fundido", t / 0.4, {}), { x: sg.x, y: sg.y, w: sg.w, h: titH }, function () { S.txt(g, d.titulo, { x: sg.x, y: sg.y + 70, size: 58, role: "sans", weight: 700, color: S.color("texto"), maxW: sg.w, upper: false }); });
        cards.forEach(function (c, i) {
          var a = clamp((t - c.at) / 0.4), last = i === n - 1, out = last ? 0 : clamp((t - (c.at + slot)) / 0.35);
          if (a <= 0 || out >= 1) return;
          var dx = (1 - ease.outCubic(a)) * 70 - ease.inOut(out) * 70, al = ease.out(a) * (1 - out);
          g.save(); g.globalAlpha *= al; g.translate(dx, 0);
          S.caja(g, { x: cx, y: cy, w: cardW, h: cardH }, { fill: S.color("tarjeta") });
          if (numerar) { g.beginPath(); g.arc(cx + c.pad + 46, cy + c.pad + 46, 46, 0, Math.PI * 2); g.fillStyle = S.color("acento"); g.fill(); S.txt(g, String(i + 1), { x: cx + c.pad + 46, y: cy + c.pad + 46 + 20, size: 58, role: "display", align: "center", color: sobre(S, "acento"), upper: false }); }
          c.t1.words.forEach(function (w) { S.txt(g, w.t, { x: cx + c.pad + w.x, y: cy + c.top + w.y, size: c.t1.size, role: "display", color: S.color("texto"), upper: false }); });
          if (c.t2) c.t2.words.forEach(function (w) { S.txt(g, w.t, { x: cx + c.pad + w.x, y: cy + c.top + c.t1.h + 26 + w.y, size: c.t2.size, role: "sans", weight: 500, color: S.color("texto", 0.85) }); });
          g.restore();
        });
        var idx = 0; cards.forEach(function (c, i) { if (t >= c.at + (i === n - 1 ? 0 : slot * 0.5)) idx = i; });
        var dw = 22, gap = 22, tot = n * dw + (n - 1) * gap, dx0 = sg.x + (sg.w - tot) / 2, dy = sg.y + sg.h - 26;
        for (var j = 0; j < n; j++) { g.beginPath(); g.arc(dx0 + dw / 2 + j * (dw + gap), dy, j === idx ? 15 : 10, 0, Math.PI * 2); g.fillStyle = j === idx ? S.color("acento") : S.color("texto", 0.3); g.fill(); }
      },
    };
  };

  // ---------------------------------------------------------------- oferta con precio y cuenta regresiva
  function parseCuenta(v) {
    if (v === undefined || v === null || v === "") return null;
    if (typeof v === "number") return v;
    var s = String(v).trim(), m = s.split(":").map(Number);
    if (m.some(function (x) { return !isFinite(x); })) return null;
    return m.length === 3 ? m[0] * 3600 + m[1] * 60 + m[2] : m.length === 2 ? m[0] * 60 + m[1] : m[0];
  }
  F.oferta = function (g, d, S, L, len) {
    var sg = inset(L.seguro, 0.96), E = EV(), k = tk(len, 6), f = clamp(sg.h / 1050, 0.62, 1.2), antes = Number(d.precioAntes) || 0, ahora = Number(d.precioAhora) || 0;
    var desc = d.descuento !== undefined && d.descuento !== "" ? Number(d.descuento) : (antes > 0 ? Math.round((1 - ahora / antes) * 100) : 0);
    var cuenta0 = parseCuenta(d.cuenta), sA = money(antes, d.moneda), sN = money(ahora, d.moneda);
    var prod = d.producto ? S.flujo(g, d.producto, { maxW: sg.w, maxH: 120 * f, max: 64 * f, min: 34, role: "sans", weight: 700, lh: 1.15, upper: false }) : null;
    var cond = S.flujo(g, d.condiciones, { maxW: sg.w, maxH: 190 * f, max: 40 * f, min: 30, role: "sans", weight: 500, lh: 1.22, upper: false });
    var hasta = "Hasta: " + d.hasta, hSize = 56 * f;
    g.font = S.font("display", 100 * f); var aSize = Math.min(120 * f, 100 * f * sg.w * 0.7 / Math.max(1, S.medir(g, sA, 100 * f, "display")));
    var bw = 250 * f, bh = 112 * f, hasBadge = desc > 0, availP = sg.w - (hasBadge ? bw + 28 : 0);
    var nSize = Math.min(320 * f, 320 * f * availP / Math.max(1, S.medir(g, sN, 320 * f, "display"))), pW = S.medir(g, sN, nSize, "display"), rowW = pW + (hasBadge ? 28 + bw : 0), px0 = sg.x + (sg.w - rowW) / 2;
    var gapY = 26 * f, hs = [prod ? prod.h : 0, aSize * 1.25, nSize * 1.0, cuenta0 !== null ? 120 * f : 0, hSize * 1.3, cond.h];
    var used = hs.filter(function (h) { return h > 0; }), total = used.reduce(function (a, b) { return a + b; }, 0) + gapY * (used.length - 1), y0 = sg.y + (sg.h - total) / 2, ys = [], acc = y0;
    hs.forEach(function (h) { ys.push(acc); if (h > 0) acc += h + gapY; });
    var tA = 0.3 * k, tS = 0.9 * k, tN = 1.5 * k, tB = 1.78 * k, tC = 2.1 * k, tH = 2.35 * k;
    if (prod) E.add(0.05, "entrada", 0.7); E.add(tA, "entrada", 0.8); E.add(tS, "trazo", 1); E.add(tN, "precio", 1); E.add(tN, "impacto", 0.7); E.add(tB, "golpe", 0.8);
    if (cuenta0 !== null) for (var i = 0; i < 3; i++) E.add(tC + i, "cuenta", 0.9);
    E.add(tH, "cierre", 0.6);
    var sh = shadowOf(S);
    return {
      ev: E.l,
      draw: function (g, t) {
        var cx = sg.x + sg.w / 2;
        if (prod) A.aplicar(g, A.entrada("fundido", (t - 0.05) / 0.4, {}), { x: sg.x, y: ys[0], w: sg.w, h: prod.h }, function () { prod.words.forEach(function (w) { S.txt(g, w.t, { x: sg.x + w.x, y: ys[0] + w.y, size: prod.size, role: "sans", weight: 700, color: S.color("texto") }); }); });
        var ay = ys[1] + aSize * 1.0;
        A.aplicar(g, A.entrada("deslizar", (t - tA) / 0.35, { dir: "abajo", dist: 50 }), { x: sg.x, y: ys[1], w: sg.w, h: aSize * 1.25 }, function () {
          var r = S.txt(g, sA, { x: cx, y: ay, size: aSize, role: "display", align: "center", color: S.color("texto", 0.62), upper: false });
          var sp = ease.outCubic(clamp((t - tS) / 0.4)); g.strokeStyle = S.color("acento2"); g.lineWidth = Math.max(8, aSize * 0.09); g.lineCap = "round";
          g.beginPath(); g.moveTo(r.x - 16, r.y - r.size * 0.2); g.lineTo(r.x - 16 + (r.w + 32) * sp, r.y - r.size * 0.2 - 4 * sp); g.stroke();
        });
        var ny = ys[2] + nSize * 0.86;
        A.aplicar(g, A.entrada("sello", (t - tN) / 0.5, { de: 1.7 }), { x: px0, y: ys[2], w: pW, h: nSize }, function () { S.txt(g, sN, { x: px0, y: ny, size: nSize, role: "display", align: "left", color: S.color("acento"), shadow: sh, upper: false }); });
        if (desc > 0) {
          var bx = px0 + pW + 28, by = ys[2] + nSize * 0.5 - bh / 2;
          A.aplicar(g, A.entrada("sello", (t - tB) / 0.45, { de: 2 }), { x: bx, y: by, w: bw, h: bh }, function () {
            g.save(); g.translate(bx + bw / 2, by + bh / 2); g.rotate(-0.1); g.translate(-(bx + bw / 2), -(by + bh / 2));
            S.caja(g, { x: bx, y: by, w: bw, h: bh }, { fill: S.color("acento2"), radio: Math.min(S.caja.radio, 28) });
            S.txt(g, "-" + desc + "%", { x: bx + bw / 2, y: by + bh * 0.72, size: 84 * f, role: "display", align: "center", color: sobre(S, "acento2"), upper: false });
            g.restore();
          });
        }
        if (cuenta0 !== null) {
          var rem = Math.max(0, cuenta0 - Math.max(0, t - tC)), hh = Math.floor(rem / 3600), mm = Math.floor(rem / 60) % 60, ss = Math.floor(rem) % 60, p2 = function (n) { return (n < 10 ? "0" : "") + n; }, str = p2(hh) + ":" + p2(mm) + ":" + p2(ss);
          var cbw = Math.min(sg.w, 560 * f), cby = ys[3];
          A.aplicar(g, A.entrada("pop", (t - tC) / 0.35, {}), { x: cx - cbw / 2, y: cby, w: cbw, h: 112 * f }, function () {
            S.caja(g, { x: cx - cbw / 2, y: cby, w: cbw, h: 112 * f }, { fill: S.color("fondo"), bordeColor: S.color("acento"), borde: 6, radio: Math.min(S.caja.radio, 26), sombra: false });
            S.txt(g, str, { x: cx, y: cby + 112 * f * 0.72, size: 84 * f, role: "mono", weight: 700, align: "center", color: S.color("acento"), tracking: 3, upper: false });
          });
        }
        A.aplicar(g, A.entrada("deslizar", (t - tH) / 0.4, { dir: "abajo", dist: 30 }), { x: sg.x, y: ys[4], w: sg.w, h: hSize * 1.3 + 20 + cond.h }, function () {
          S.txt(g, hasta, { x: cx, y: ys[4] + hSize, size: hSize, role: "sans", weight: 700, align: "center", color: S.color("texto"), maxW: sg.w, upper: false });
          cond.words.forEach(function (w) { S.txt(g, w.t, { x: sg.x + w.x, y: ys[5] + w.y, size: cond.size, role: "sans", weight: 500, color: S.color("texto", 0.88) }); });
        });
      },
    };
  };

  // ---------------------------------------------------------------- ficha de producto
  F["ficha-producto"] = function (g, d, S, L, len, ctx) {
    var sg = inset(L.seguro, 0.97), E = EV(), wide = L.aspecto === "16:9", k = tk(len, 5), rad = Math.min(S.caja.radio, 40), img = d.imagen ? ctx.img(d.imagen) : null;
    var ir = wide ? { x: sg.x, y: sg.y, w: sg.w * 0.42, h: sg.h } : { x: sg.x, y: sg.y, w: sg.w, h: sg.h * 0.4 };
    var tc = wide ? { x: sg.x + sg.w * 0.46, y: sg.y, w: sg.w * 0.54, h: sg.h } : { x: sg.x, y: sg.y + ir.h + 30, w: sg.w, h: sg.h - ir.h - 30 };
    var attrs = (d.atributos || []).slice(0, 3), f = clamp(tc.h / 760, 0.6, 1.2), priceH = 230 * f, attrH = attrs.length * 64 * f;
    var nm = S.flujo(g, d.nombre, { maxW: tc.w, maxH: tc.h - priceH - attrH - 60, max: 92 * f + 20, min: 40, role: "display", lh: 1.05, align: "left", upper: false });
    var total = nm.h + (attrs.length ? 22 + attrH : 0) + 26 + priceH, ty = tc.y + Math.max(0, (tc.h - total) / 2);
    var sP = money(Number(d.precio) || 0, d.moneda), sB = d.precioAntes ? money(Number(d.precioAntes), d.moneda) : "";
    var ini = String(d.nombre || "?").replace(/\*/g, "").trim().charAt(0).toUpperCase();
    E.add(0.05, "entrada", 0.8); E.add(0.5 * k, "palabra", 0.7); attrs.forEach(function (a, i) { E.add((0.8 + i * 0.25) * k, "palabra", 0.6); }); E.add(1.5 * k, "precio", 1);
    return {
      ev: E.l,
      draw: function (g, t) {
        A.aplicar(g, A.entrada("escala", t / 0.45, { de: 0.9 }), ir, function () {
          S.caja(g, ir, { fill: S.color("acento"), radio: rad });
          if (img) cover(g, img, ir, rad);
          else {
            g.save(); PV.rrect(g, ir.x, ir.y, ir.w, ir.h, rad); g.clip(); g.fillStyle = S.color("fondo", 0.18);
            for (var yy = ir.y; yy < ir.y + ir.h; yy += 46) for (var xx = ir.x + ((yy - ir.y) / 46 % 2 ? 23 : 0); xx < ir.x + ir.w; xx += 46) g.fillRect(xx, yy, 8, 8);
            g.restore();
            S.txt(g, ini, { x: ir.x + ir.w / 2, y: ir.y + ir.h / 2 + Math.min(ir.w, ir.h) * 0.2, size: Math.min(ir.w, ir.h) * 0.62, role: "display", align: "center", color: sobre(S, "acento"), crit: false, upper: false });
            S.registrar(g, ir.x + ir.w * 0.3, ir.y + ir.h * 0.25, ir.w * 0.4, ir.h * 0.5, "inicial");
          }
          if (d.insignia) {
            var iw = S.medir(g, String(d.insignia).toUpperCase(), 50, "display") + 52;
            A.aplicar(g, A.entrada("sello", (t - 0.7 * k) / 0.45, { de: 2 }), { x: ir.x + 24, y: ir.y + 24, w: iw, h: 78 }, function () {
              S.caja(g, { x: ir.x + 24, y: ir.y + 24, w: iw, h: 78 }, { fill: S.color("acento2"), radio: Math.min(rad, 20) });
              S.txt(g, d.insignia, { x: ir.x + 24 + 26, y: ir.y + 24 + 56, size: 50, role: "display", upper: true, color: sobre(S, "acento2"), maxW: ir.w - 100 });
            });
          }
        });
        A.aplicar(g, A.entrada("deslizar", (t - 0.3 * k) / 0.4, { dir: "abajo", dist: 40 }), { x: tc.x, y: ty, w: tc.w, h: nm.h }, function () { nm.words.forEach(function (w) { S.txt(g, w.t, { x: tc.x + w.x, y: ty + w.y, size: nm.size, role: "display", color: S.color("texto"), upper: false }); }); });
        var y = ty + nm.h + 22;
        attrs.forEach(function (a, i) {
          var ap = (t - (0.8 + i * 0.25) * k) / 0.35, ry = y + i * 64 * f;
          A.aplicar(g, A.entrada("deslizar", ap, { dir: "der", dist: 60 }), { x: tc.x, y: ry, w: tc.w, h: 60 * f }, function () {
            g.beginPath(); g.arc(tc.x + 24 * f, ry + 30 * f, 24 * f, 0, Math.PI * 2); g.fillStyle = S.color("acento2"); g.fill(); check(g, tc.x + 24 * f, ry + 30 * f, 24 * f, sobre(S, "acento2"));
            S.txt(g, a, { x: tc.x + 64 * f, y: ry + 44 * f, size: 46 * f, role: "sans", weight: 600, color: S.color("texto"), maxW: tc.w - 64 * f, upper: false });
          });
        });
        var py = ty + nm.h + (attrs.length ? 22 + attrH : 0) + 26, pp = (t - 1.5 * k) / 0.5;
        A.aplicar(g, A.entrada("sello", pp, { de: 1.5 }), { x: tc.x, y: py, w: tc.w, h: priceH }, function () {
          var by = py + priceH * 0.92, x = tc.x;
          if (sB) { var r0 = S.txt(g, sB, { x: x, y: py + 40 * f, size: 50 * f, role: "sans", weight: 700, color: S.color("texto", 0.92), upper: false }); g.strokeStyle = tachado(S); g.lineWidth = Math.max(7, 9 * f); g.lineCap = "round"; g.beginPath(); g.moveTo(r0.x - 4, r0.y - r0.size * 0.28); g.lineTo(r0.x + r0.w + 4, r0.y - r0.size * 0.28); g.stroke(); }
          S.txt(g, sP, { x: x, y: by, size: 150 * f, role: "display", color: S.color("acento"), shadow: shadowOf(S), maxW: tc.w, upper: false });
        });
      },
    };
  };

  // ---------------------------------------------------------------- lista de beneficios
  F.lista = function (g, d, S, L, len) {
    var sg = inset(L.seguro, 0.97), E = EV(), items = (d.items || []).slice(0, 5), n = items.length, tit = d.titulo ? S.flujo(g, d.titulo, { maxW: sg.w, maxH: sg.h * 0.22, max: 124, min: 44, role: "display", lh: 1.06, align: "left" }) : null;
    var titH = tit ? tit.h + 64 : 0, rh = Math.min(sg.h * 0.2, 250, (sg.h - titH) / Math.max(1, n)), bd = Math.min(86, rh * 0.62), step = Math.min(0.75, Math.max(0.3, (len - 1.1) / Math.max(1, n)));
    var rows = items.map(function (s, i) { return { lay: S.flujo(g, s, { maxW: sg.w - bd - 36, maxH: rh * 0.92, max: 88, min: 34, role: "sans", weight: 700, lh: 1.12, align: "left", upper: false }), at: (tit ? 0.55 : 0.2) + i * step }; });
    var top = sg.y + Math.max(0, (sg.h - titH - n * rh) / 2);
    if (tit) E.add(0.05, "entrada", 0.8);
    rows.forEach(function (r) { E.add(r.at, "palabra", 0.9); });
    return {
      ev: E.l,
      draw: function (g, t) {
        if (tit) A.aplicar(g, A.entrada("mascara", t / 0.5, {}), { x: sg.x, y: top, w: sg.w, h: tit.h }, function () { tit.words.forEach(function (w) { S.txt(g, w.t, { x: sg.x + w.x, y: top + w.y, size: tit.size, role: "display", color: S.color("texto"), shadow: shadowOf(S) }); }); });
        if (tit) { var rp = ease.outCubic(clamp((t - 0.3) / 0.5)); g.fillStyle = S.color("acento"); g.fillRect(sg.x, top + tit.h + 22, sg.w * 0.34 * rp, 12); }       // regla de acento bajo el título: ancla el bloque
        rows.forEach(function (r, i) {
          var ry = top + titH + i * rh, p = (t - r.at) / 0.4;
          if (i > 0) { g.fillStyle = S.color("tenue", 0.8 * clamp(p * 2)); g.fillRect(sg.x, ry, sg.w, 3); }          // filete entre filas: reparte el alto con intención
          A.aplicar(g, A.entrada("deslizar", p, { dir: "der", dist: 120 }), { x: sg.x, y: ry, w: sg.w, h: rh }, function () {
            var cy = ry + rh / 2, ck = Math.max(0, ease.outBack(clamp((t - r.at - 0.1) / 0.3)));
            g.beginPath(); g.arc(sg.x + bd / 2, cy, bd / 2 * Math.max(0.0001, ck), 0, Math.PI * 2); g.fillStyle = S.color("acento"); g.fill();
            if (S.caja.borde) { g.lineWidth = Math.min(6, S.caja.borde); g.strokeStyle = S.color("borde"); g.stroke(); }
            check(g, sg.x + bd / 2, cy, bd / 2 * 0.9 * ck, sobre(S, "acento"));
            r.lay.words.forEach(function (w) { S.txt(g, w.t, { x: sg.x + bd + 36 + w.x, y: cy - r.lay.h / 2 + w.y, size: r.lay.size, role: "sans", weight: 700, color: S.color("texto") }); });
          });
        });
      },
    };
  };

  // ---------------------------------------------------------------- llamada a la acción final
  /** Estrella de 4 puntas (chispa de brillo). */
  function chispa(g, x, y, r, rot, color) {
    g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = color; g.beginPath();
    g.moveTo(0, -r); g.quadraticCurveTo(0, 0, r, 0); g.quadraticCurveTo(0, 0, 0, r); g.quadraticCurveTo(0, 0, -r, 0); g.quadraticCurveTo(0, 0, 0, -r); g.fill(); g.restore();
  }
  /**
   * cta — animación de marca (2026-11-22, a partir de un cierre de marca): cada pieza entra escalonada y después sigue viva por su cuenta.
   *  - el logo de la marca (guion.marca.logo, si hay) cae con rebote y rotación, flota, con un halo que late y un anillo de brillo al aterrizar;
   *  - las palabras del mensaje entran una a una (pop) y después cada una flota desfasada de las demás;
   *  - el botón se sella con rebote, respira, se inclina un poco, un brillo lo barre cada ~1,7 s y la flecha empuja hacia adelante; al aterrizar suelta un anillo y chispas;
   *  - «donde» sube y respira; de fondo, tres luces lentas y unas brasas suben (ambiente: baja opacidad, no es lo que mueve la escena).
   * Todo es función pura de t.
   */
  F.cta = function (g, d, S, L, len, ctx) {
    var sg = inset(L.seguro, 0.96), E = EV(), f = clamp(sg.h / 1000, 0.62, 1.2), W = L.W, H = L.H, TAU = Math.PI * 2, logo = ctx && ctx.logo ? ctx.logo : null;
    var lw = logo ? Math.min(sg.w * 0.5, sg.h * 0.17 * logo.width / logo.height, 340 * f) : 0, lh = logo ? lw * logo.height / logo.width : 0;
    var tx = d.texto ? S.flujo(g, d.texto, { maxW: sg.w, maxH: sg.h * (logo ? 0.28 : 0.4), max: 170 * f + 20, min: 56, role: "display", lh: 1.06 }) : { h: 0, words: [], size: 0 };
    var bh = (d.texto ? 150 : 190) * f, bsz = (d.texto ? 66 : 80) * f, aw = bsz * 0.5; g.font = S.font("sans", bsz, 800);
    var tw = S.medir(g, d.accion, bsz, "sans", 800), bw = Math.min(sg.w, tw + aw + 220 * f), dsz = 56 * f, gap = 52 * f, hasDonde = !!d.donde;
    var total = (logo ? lh + gap : 0) + tx.h + (d.texto ? gap : 0) + bh + (hasDonde ? gap * 0.8 + dsz : 0), top = sg.y + (sg.h - total) / 2;
    var ly = top, ty = top + (logo ? lh + gap : 0), by = ty + tx.h + (d.texto ? gap : 0), bx = sg.x + (sg.w - bw) / 2, bcx = bx + bw / 2, bcy = by + bh / 2;
    var n = tx.words.length, tW0 = logo ? 0.5 : 0.12, stg = Math.min(0.1, 0.5 / Math.max(1, n)), tB = Math.min(tW0 + n * stg + 0.12, Math.max(0.7, len * 0.5));
    E.add(0, "subida", 0.7); E.add(logo ? 0.12 : tW0, "impacto", 0.9); E.add(tB, "cierre", 1); E.add(tB + 0.5, "enfasis", 0.7);
    var rnd = function (i) { var s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
    var brasas = []; for (var i = 0; i < 14; i++) brasas.push({ x: rnd(i + 50) * W, v: 110 + rnd(i + 9) * 170, ph: rnd(i + 3) * TAU, r: (4 + rnd(i + 7) * 8) * f, a: 0.25 + rnd(i + 11) * 0.4 });
    var luces = [{ c: "acento", x: 0.2, y: 0.78, r: 0.62, a: 0.22, w1: 0.9, w2: 0.7 }, { c: "acento2", x: 0.85, y: 0.15, r: 0.5, a: 0.2, w1: 0.8, w2: 0.6 }, { c: "acento", x: 0.6, y: 0.5, r: 0.4, a: 0.1, w1: 1.1, w2: 1.3 }];
    function ambiente(g, t) {
      var k = clamp(t / 0.6);
      luces.forEach(function (l, i) {
        var cx = W * (l.x + 0.13 * Math.sin(t * l.w1 + i * 2)), cy = H * (l.y + 0.07 * Math.cos(t * l.w2 + i)), r = W * l.r, gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
        gr.addColorStop(0, S.color(l.c, l.a * k)); gr.addColorStop(1, S.color(l.c, 0)); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      });
      brasas.forEach(function (b) {
        var y = H + 40 - ((t * b.v + b.ph * 100) % (H + 80)), a = b.a * k * clamp(1 - Math.abs(y - H * 0.5) / (H * 0.7) + 0.3);
        g.fillStyle = S.color("acento", a); g.beginPath(); g.arc(b.x + Math.sin(t * 2 + b.ph) * 30 * f, y, b.r, 0, TAU); g.fill();
      });
    }
    return {
      ev: E.l,
      draw: function (g, t) {
        var fl = A.enfasis("destello", t, { dur: 0.3 }).flash;
        ambiente(g, t);
        // ondas de llamada: tres anillos salen del botón y se abren, uno cada 0,4 s (el «tócame» de siempre); van DETRÁS del mensaje
        var og = clamp((t - tB - 0.5) / 0.3), rad = Math.min(S.caja.radio || 0, bh / 2) || 0;
        if (og > 0) for (var o = 0; o < 3; o++) {
          var ou = ((t - tB - 0.5) / 1.2 + o / 3) % 1, ex2 = ou * 190 * f;
          g.save(); g.lineWidth = (4 + 12 * (1 - ou)) * f; g.strokeStyle = S.color("acento", 0.6 * (1 - ou) * og); PV.rrect(g, bx - ex2, by - ex2, bw + ex2 * 2, bh + ex2 * 2, rad + ex2); g.stroke(); g.restore();
        }
        // 1) logo: cae con rebote y rotación, flota; halo que late y anillo de brillo al aterrizar
        if (logo) {
          var lx = sg.x + (sg.w - lw) / 2, lcx = lx + lw / 2, lcy = ly + lh / 2, L1 = clamp((t - 0.12) / 0.83), sc = L1 <= 0 ? 0 : ease.outBack(L1), flota = Math.sin(t * 2.6) * 10 * f * clamp((t - 1) / 0.3);
          var caida = (1 - ease.outCubic(clamp((t - 0.12) / 0.48))) * -300 * f, ha = clamp((t - 0.4) / 0.6) * (0.85 + Math.sin(t * 3) * 0.15), hr = lw * 0.95 * (0.4 + ease.outCubic(clamp((t - 0.4) / 0.8)) * 0.6) * (1 + 0.04 * Math.sin(t * 3));
          var hg = g.createRadialGradient(lcx, lcy, 0, lcx, lcy, hr); hg.addColorStop(0, S.color("acento", 0.55 * ha)); hg.addColorStop(1, S.color("acento", 0)); g.fillStyle = hg; g.fillRect(lcx - hr, lcy - hr, hr * 2, hr * 2);
          var rr = clamp((t - 0.8) / 0.7); if (rr > 0 && rr < 1) { g.save(); g.lineWidth = 8 * f; g.strokeStyle = S.color("acento", (1 - rr) * 0.9); g.beginPath(); g.arc(lcx, lcy, lw * (0.5 + 0.9 * rr), 0, TAU); g.stroke(); g.restore(); }
          g.save(); g.globalAlpha = clamp((t - 0.12) / 0.18); g.translate(lcx, lcy + caida + flota); g.rotate((1 - L1) * -0.25 + Math.sin(t * 1.7) * 0.03 * clamp((t - 1) / 0.3)); g.scale(sc, sc); g.drawImage(logo, -lw / 2, -lh / 2, lw, lh); g.restore();
        }
        // 2) mensaje: palabra por palabra, y cada una flota desfasada de las demás
        tx.words.forEach(function (w, i) {
          var at = tW0 + i * stg, p = (t - at) / 0.38, bb = { x: sg.x + w.x, y: ty + w.y - tx.size * 0.82, w: w.w || tx.size * 2, h: tx.size };
          var flo = Math.sin(TAU * (t - at) / 1.9 + i * 0.9) * 9 * f * clamp((t - at - 0.45) / 0.4);
          A.aplicar(g, A.entrada("pop", p, { de: 0.4 }), bb, function () { S.txt(g, w.t, { x: sg.x + w.x, y: ty + w.y + flo, size: tx.size, role: "display", color: w.hi ? S.color("acento") : S.color("texto"), shadow: shadowOf(S) }); });
        });
        // 3) botón: se sella con rebote, respira, se inclina, lo barre un brillo y la flecha empuja
        var vive = clamp((t - tB - 0.4) / 0.4), pulse = A.enfasis("pulso", t - (tB + 0.5), { dur: 0.8, veces: 2, amp: 0.05 }), resp = 1 + 0.04 * Math.sin(TAU * t / 1.3) * vive, tilt = 0.03 * Math.sin(TAU * t / 2.2) * vive;
        A.aplicar(g, A.entrada("sello", (t - tB) / 0.5, { de: 1.6 }), { x: bx, y: by, w: bw, h: bh }, function () {
          g.save(); g.translate(bcx, bcy); g.rotate(tilt); g.scale(pulse.sx * resp, pulse.sy * resp); g.translate(-bcx, -bcy);
          S.caja(g, { x: bx, y: by, w: bw, h: bh }, { fill: S.color("acento"), radio: rad });
          var u = (t - tB - 0.6) / 1.7;
          if (u > 0) {
            u -= Math.floor(u); g.save(); PV.rrect(g, bx, by, bw, bh, rad); g.clip(); g.translate(bx - bh + u * (bw + bh * 1.6), by); g.transform(1, 0, -0.32, 1, 0, 0);
            var sh = g.createLinearGradient(0, 0, bh * 0.9, 0); sh.addColorStop(0, "rgba(255,255,255,0)"); sh.addColorStop(0.5, "rgba(255,255,255,0.45)"); sh.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = sh; g.fillRect(0, 0, bh * 0.9, bh); g.restore();
          }
          var ink = sobre(S, "acento"), lcx2 = bcx - (aw + 16 * f) / 2, nud = (6 + 10 * (0.5 + 0.5 * Math.sin(TAU * t / 0.9))) * f * vive;
          S.txt(g, d.accion, { x: lcx2, y: by + bh * 0.66, size: bsz, role: "sans", weight: 800, align: "center", color: ink, maxW: bw - aw - 60 * f, upper: false });
          var ax = lcx2 + tw / 2 + 16 * f + nud;
          g.save(); g.strokeStyle = ink; g.lineWidth = Math.max(6, bsz * 0.13); g.lineCap = "round"; g.lineJoin = "round"; g.beginPath(); g.moveTo(ax, bcy - aw * 0.5); g.lineTo(ax + aw * 0.5, bcy); g.lineTo(ax, bcy + aw * 0.5); g.stroke(); g.restore();
          g.restore();
        });
        // anillo y chispas al aterrizar el botón
        var ar = clamp((t - tB - 0.1) / 0.6); if (ar > 0 && ar < 1) { g.save(); g.lineWidth = 8 * f; g.strokeStyle = S.color("acento", (1 - ar) * 0.8); var ex = ar * 70 * f; PV.rrect(g, bx - ex, by - ex, bw + ex * 2, bh + ex * 2, rad + ex); g.stroke(); g.restore(); }
        [[0.12, -0.46, -0.9], [0.25, 0.5, -0.8], [0.4, 0.36, 0.9]].forEach(function (c) {
          var k = clamp((t - tB - c[0]) / 0.55), v = Math.sin(k * Math.PI); if (k > 0 && k < 1) chispa(g, bcx + c[1] * bw, bcy + c[2] * bh * 0.7, 34 * f * v * 1.3, k * 1.6, S.color("texto"));
        });
        // 4) dónde encontrarte: sube y respira
        if (hasDonde) {
          var dp = clamp((t - tB - 0.3) / 0.4), dy = (1 - ease.outCubic(dp)) * 40 * f + Math.sin(TAU * t / 2.2) * 5 * f * dp;
          S.txt(g, d.donde, { x: sg.x + sg.w / 2, y: by + bh + gap * 0.8 + dsz * 0.85 + dy, size: dsz, role: "mono", weight: 700, align: "center", color: S.color("texto", 0.9), maxW: sg.w, alpha: dp, upper: false });
        }
        if (fl > 0) { g.save(); g.globalAlpha = fl * 0.7; g.fillStyle = "#fff"; g.fillRect(0, 0, L.W, L.H); g.restore(); }
      },
    };
  };
  // ---------------------------------------------------------------- formatos con imagen del usuario
  // Utilidades de color para MEDIR el contraste del texto sobre la imagen (WCAG): se muestrea la imagen en una cuadrícula chica, así que es
  // una función de los píxeles y sale igual en cada render.
  function relLum(r, gc, b) { function f(c) { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); } return 0.2126 * f(r) + 0.7152 * f(gc) + 0.0722 * f(b); }
  function frac(o, def) {
    if (!o || typeof o !== "object") return def;
    var x = clamp(Number(o.x) || 0, 0, 0.95), y = clamp(Number(o.y) || 0, 0, 0.95), w = clamp(Number(o.w) || 0, 0.05, 1 - x), h = clamp(Number(o.h) || 0, 0.05, 1 - y);
    return { x: x, y: y, w: w, h: h };
  }
  function offCanvas(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; return c; }

  /** Caja del sujeto en fracciones de la imagen (alfa > 40 en una muestra de 96 px de ancho); null si el PNG casi no tiene sujeto. */
  function cajaDelSujeto(suj) {
    var sw = 96, sh = Math.max(8, Math.round(96 * suj.height / suj.width)), x = offCanvas(sw, sh).getContext("2d", { willReadFrequently: true });
    x.drawImage(suj, 0, 0, sw, sh);
    var px = x.getImageData(0, 0, sw, sh).data, x0 = sw, y0 = sh, x1 = -1, y1 = -1, n = 0;
    for (var y = 0; y < sh; y++) for (var q = 0; q < sw; q++) if (px[(y * sw + q) * 4 + 3] > 40) { n++; if (q < x0) x0 = q; if (q > x1) x1 = q; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return n < sw * sh * 0.01 ? null : { x0: x0 / sw, y0: y0 / sh, x1: (x1 + 1) / sw, y1: (y1 + 1) / sh };
  }
  /** La imagen a cover del lienzo W x H dibujada en un lienzo auxiliar a escala q; con `radio` (px del lienzo W x H) sale desenfocada. Se hace UNA vez por escena, no por cuadro. */
  function capaCover(img, W, H, q, radio) {
    var cw = Math.max(8, Math.round(W * q)), ch = Math.max(8, Math.round(H * q)), c = offCanvas(cw, ch), x = c.getContext("2d"), s = Math.max(cw / img.width, ch / img.height) * (radio ? 1.12 : 1);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
    if (radio) {
      if ("filter" in x) x.filter = "blur(" + (radio * q).toFixed(1) + "px)";
      else { var m = offCanvas(Math.max(4, Math.round(cw / 12)), Math.max(4, Math.round(ch / 12))), mg = m.getContext("2d"); mg.imageSmoothingQuality = "high"; mg.drawImage(img, 0, 0, m.width, m.height); x.drawImage(m, 0, 0, cw, ch); return c; }       // sin filtro: se baja a 1/12 y se sube (desenfoque de respaldo)
    }
    x.drawImage(img, (cw - img.width * s) / 2, (ch - img.height * s) / 2, img.width * s, img.height * s);
    return c;
  }
  /** Capa de «primer plano» sin recorte real: la misma imagen con una máscara radial suave en el centro (el fondo desenfocado queda alrededor). */
  function capaCentro(img, W, H, q) {
    var c = capaCover(img, W, H, q, 0), x = c.getContext("2d"), cw = c.width, ch = c.height, rg = x.createRadialGradient(cw * 0.5, ch * 0.56, ch * 0.1, cw * 0.5, ch * 0.56, ch * 0.44);
    x.globalCompositeOperation = "destination-in"; rg.addColorStop(0, "rgba(0,0,0,1)"); rg.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = rg; x.fillRect(0, 0, cw, ch);
    return c;
  }
  /** Con qué se anima una imagen-fondo según lo que trae: «sujeto» (PNG recortado), «capas» (solo imagen) o «estatica» (nada que animar). El motor (imagenCapas.ts) avisa el modo cuando no es «sujeto». */
  PV.modoImagenFondo = function (d, ctx) { var img = d && d.imagen && ctx ? ctx.img(d.imagen) : null, suj = d && d.sujeto && ctx ? ctx.img(d.sujeto) : null; return img && suj ? "sujeto" : img ? "capas" : "estatica"; };

  /**
   * imagen-fondo: la imagen a pantalla completa (cover), un velo que sube lo justo para que el texto cumpla 4,5:1, texto grande y MOVIMIENTO CON SENTIDO (2026-11-22):
   *  - «sujeto» (datos.sujeto = el mismo cuadro recortado con alfa, lo deja el motor con rembg + BiRefNet): parallax 2.5D. Arranca igual que la foto, el fondo se desenfoca (cambio de foco) y se desplaza
   *    a otra velocidad que el sujeto; el sujeto entra con rebote y respira, se inclina un poco y proyecta su sombra sobre el fondo.
   *  - «capas» (solo imagen, el recorte no estaba disponible): lo mismo con un primer plano de máscara suave en el centro sobre el fondo desenfocado (marcado como aviso por el motor).
   *  - «estatica» (sin imagen): degradado estático del estilo.
   * Todo es función pura de t; la cámara de la escena (acercar, izquierda…) se reparte entre las capas con profundidad distinta.
   */
  F["imagen-fondo"] = function (g, d, S, L, len, ctx) {
    var sg = inset(L.seguro, 0.97), E = EV(), img = d.imagen ? ctx.img(d.imagen) : null, W = L.W, H = L.H, cam = d.camara || "acercar", completo = d.velo === "completo";
    var stg = Math.min(0.14, S.mov.stagger || 0.08), tipo = ent(S), TAU = Math.PI * 2;
    var lay = S.flujo(g, d.texto, { maxW: sg.w, maxH: sg.h * (completo ? 0.6 : 0.5), max: L.aspecto === "16:9" ? 150 : 170, min: 56, role: "display", lh: 1.06 });
    var sub = d.sub ? S.flujo(g, d.sub, { maxW: sg.w, maxH: sg.h * 0.16, max: 56, min: 32, role: "sans", weight: 600, lh: 1.2, upper: false }) : null;
    var gap = 34, blockH = lay.h + (sub ? gap + sub.h : 0);
    var by = completo ? sg.y + (sg.h - blockH) / 2 : sg.y + sg.h - blockH, ty = by - 36, th = blockH + 72;       // zona del texto (para medir)
    // cámara: z (zoom) y x, y (desplazamiento −1..1 del sobrante), función pura de la fracción del tiempo
    function camara(u) {
      u = clamp(u, 0, 1); var e = ease.inOut(u);
      if (cam === "alejar") return { z: 1.14 - 0.14 * e, x: 0, y: 0 };
      if (cam === "orbita") return { z: 1.12, x: 0.55 * Math.sin(u * 3.4), y: 0.4 * Math.cos(u * 2.7), };
      if (cam === "sacudida") return { z: 1.06, x: 0.12 * Math.sin(u * 160) , y: 0.1 * Math.sin(u * 190 + 1) };
      if (cam === "izquierda") return { z: 1.12, x: 0.8 - 1.6 * e, y: 0 };
      if (cam === "derecha") return { z: 1.12, x: -0.8 + 1.6 * e, y: 0 };
      if (cam === "arriba") return { z: 1.12, x: 0, y: 0.8 - 1.6 * e };
      if (cam === "abajo") return { z: 1.12, x: 0, y: -0.8 + 1.6 * e };
      return { z: 1 + 0.14 * e, x: 0, y: 0 };
    }
    // ---- capas (se preparan UNA vez; el dibujo de cada cuadro solo las mueve)
    var suj = img && d.sujeto ? ctx.img(d.sujeto) : null, caja = suj ? cajaDelSujeto(suj) : null, modo = img ? (caja ? "sujeto" : "capas") : "estatica", q = clamp(PV.k || 1, 0.25, 1);
    var nitida = img ? capaCover(img, W, H, q, 0) : null, lejos = img ? capaCover(img, W, H, q * 0.5, 34) : null, cerca = modo === "sujeto" ? capaCover(suj, W, H, q, 0) : modo === "capas" ? capaCentro(img, W, H, q) : null;
    // luz de contorno: la silueta del sujeto desenfocada y teñida con el acento del estilo (una vez por escena); se dibuja bajo el sujeto y late con él
    var aura = null;
    if (modo === "sujeto") {
      aura = offCanvas(cerca.width, cerca.height); var ax = aura.getContext("2d");
      if ("filter" in ax) ax.filter = "blur(" + (22 * q).toFixed(1) + "px)";
      ax.drawImage(cerca, 0, 0); ax.drawImage(cerca, 0, 0); ax.filter = "none"; ax.globalCompositeOperation = "source-in"; ax.fillStyle = S.color("acento"); ax.fillRect(0, 0, aura.width, aura.height);
    }
    // pivote del primer plano (los pies del sujeto): en «capas», abajo al centro
    var pvx = W * 0.5, pvy = H * 0.78;
    if (modo === "sujeto") { var iw = suj.width, ih = suj.height, s0 = Math.max(W / iw, H / ih); pvx = (W - iw * s0) / 2 + iw * s0 * (caja.x0 + caja.x1) / 2; pvy = (H - ih * s0) / 2 + ih * s0 * caja.y1; }
    function fondoPlano(gx, w, h) {      // sin imagen: degradado del propio estilo (la muestra y las pruebas)
      var gr = gx.createLinearGradient(0, 0, w, h); gr.addColorStop(0, S.color("acento")); gr.addColorStop(1, S.color("acento2")); gx.fillStyle = gr; gx.fillRect(0, 0, w, h);
      gx.fillStyle = "rgba(255,255,255,0.12)"; gx.beginPath(); gx.arc(w * 0.76, h * 0.3, w * 0.34, 0, Math.PI * 2); gx.fill();
    }
    function punch(t) { var u = (t - 1.1) % 1.5; return t < 1.1 ? 0 : (u < 0 ? u + 1.5 : u) < 0.45 ? Math.sin(Math.PI * ((u < 0 ? u + 1.5 : u) / 0.45)) : 0; }       // un latido de escala cada 1,5 s desde 1,1 s
    /** El cuadro de la imagen en el instante t, en coordenadas de W x H (el lienzo `gx` ya viene escalado). `medir` = sin sombra (la prueba de contraste del velo no la necesita). */
    function comp(gx, t, medir) {
      var c = camara(t / Math.max(0.5, len));
      if (modo === "estatica") { fondoPlano(gx, W, H); return; }
      // 1) fondo: lejos. Empieza nítido (igual que la foto), se desenfoca en 0,9 s y se desplaza despacio, en sentido contrario al sujeto
      var zb = 1.14 + (c.z - 1) * 0.35, mx = W * (zb - 1) / 2, my = H * (zb - 1) / 2, foco = ease.outCubic(clamp(t / 0.9));
      var bx = -c.x * mx * 0.5 + Math.sin(t * TAU / 5.1 + 0.4) * mx * 0.62, by2 = -c.y * my * 0.5 + Math.cos(t * TAU / 6.3) * my * 0.5;
      gx.save(); gx.translate(W / 2 + bx, H / 2 + by2); gx.scale(zb, zb); gx.translate(-W / 2, -H / 2);
      gx.drawImage(lejos, 0, 0, W, H); if (foco < 1) { gx.globalAlpha = 1 - foco; gx.drawImage(nitida, 0, 0, W, H); gx.globalAlpha = 1; }
      gx.restore();
      gx.fillStyle = "rgba(0,0,0," + (0.2 * foco).toFixed(3) + ")"; gx.fillRect(0, 0, W, H);
      // 2) primer plano: cerca. Entra con rebote desde el tamaño de la foto, respira, se inclina y se balancea
      var ent1 = ease.outBack(clamp((t - 0.1) / 0.75)), vivo = ease.outCubic(clamp((t - 0.35) / 0.6)), zf = 1 + (c.z - 1) * 0.9, golpe = punch(t);
      var rot = (0.06 * Math.sin(t * TAU / 2.4) + 0.025 * Math.sin(t * TAU / 1.05 + 1)) * vivo, resp = Math.sin(t * TAU / 1.6 + 0.6) * vivo;
      var base = 1 + 0.05 * ent1 + 0.035 * golpe, sx = base - 0.025 * resp, sy = base + 0.04 * resp;
      var fx = W * 0.04 * Math.sin(t * TAU / 3.3) * vivo - c.x * W * 0.05, fy = -H * 0.012 * resp - c.y * H * 0.03;
      gx.save(); gx.translate(W / 2 + fx, H / 2 + fy); gx.scale(zf, zf); gx.translate(-W / 2, -H / 2);
      gx.translate(pvx, pvy); gx.rotate(rot); gx.scale(sx, sy); gx.translate(-pvx, -pvy);
      if (!medir) { var k = PV.k || 1; gx.shadowColor = "rgba(0,0,0,0.6)"; gx.shadowBlur = 44 * k; gx.shadowOffsetX = 30 * k * Math.sin(t * TAU / 3.7 + 0.8); gx.shadowOffsetY = 26 * k; }
      var ent0 = clamp((t - 0.05) / 0.2);
      if (aura) { gx.globalAlpha = ent0 * clamp(0.66 + 0.3 * Math.sin(t * TAU / 1.6 + 0.6) + 0.34 * golpe); gx.drawImage(aura, 0, 0, W, H); }
      gx.globalAlpha = ent0; gx.drawImage(cerca, 0, 0, W, H);
      gx.restore();
    }
    // Velo: negro con la opacidad MÍNIMA con que el píxel más claro de la zona del texto, ya oscurecido, da ≥ 5:1 con el texto blanco. Se mide con el cuadro compuesto en varios instantes (el sujeto se mueve).
    var alpha = 0.5;
    (function medir() {
      var sw = 48, sh = Math.max(8, Math.round(48 * H / W)), cv = offCanvas(sw, sh), gx = cv.getContext("2d", { willReadFrequently: true });
      var r0 = clamp(Math.floor((completo ? 0 : ty) / H * sh), 0, sh - 1), r1 = clamp(Math.ceil((completo ? H : ty + th) / H * sh), r0 + 1, sh), mx = -1, hot = [0, 0, 0];
      [0, 0.35, 0.8, 1.4, 2.1, 2.9, 3.6].forEach(function (tt) {
        if (tt > Math.max(0.5, len)) return;
        gx.clearRect(0, 0, sw, sh); gx.save(); gx.scale(sw / W, sh / H); comp(gx, tt, true); gx.restore();
        var px = gx.getImageData(0, r0, sw, r1 - r0).data;
        for (var i = 0; i < px.length; i += 4) { var l = relLum(px[i], px[i + 1], px[i + 2]); if (l > mx) { mx = l; hot = [px[i], px[i + 1], px[i + 2]]; } }
      });
      // hot = el píxel más claro de la zona del texto; buscar el menor alfa tal que contraste(blanco, hot·(1−a)) ≥ 5
      alpha = 0.88;
      for (var a = 0.3; a <= 0.88; a += 0.02) { var q2 = 1 - a; if (1.05 / (relLum(hot[0] * q2, hot[1] * q2, hot[2] * q2) + 0.05) >= 5) { alpha = a; break; } }
      alpha = Math.round(alpha * 100) / 100;
    })();
    var t0 = 0.15, wt = lay.words.map(function (w, i) { return t0 + i * stg; }), tEnd = t0 + lay.n * stg;
    E.add(0.02, "entrada", 0.7); lay.words.slice(0, 6).forEach(function (w, i) { E.add(wt[i], "palabra", 0.45); });
    return {
      ev: E.l, velo: alpha, modo: modo,
      draw: function (g, t) {
        g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip(); comp(g, t, false); g.restore();
        var vp = clamp(t / 0.5);
        if (completo) { g.fillStyle = "rgba(0,0,0," + (alpha * vp).toFixed(3) + ")"; g.fillRect(0, 0, W, H); }
        else {
          var y0 = Math.max(0, ty - H * 0.24), gr = g.createLinearGradient(0, y0, 0, ty); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0," + (alpha * vp).toFixed(3) + ")");
          g.fillStyle = gr; g.fillRect(0, y0, W, ty - y0); g.fillStyle = "rgba(0,0,0," + (alpha * vp).toFixed(3) + ")"; g.fillRect(0, ty, W, H - ty);
        }
        lay.words.forEach(function (w, i) {
          var p = (t - wt[i]) / entDur(tipo), bb = { x: sg.x + w.x, y: by + w.y - lay.size * 0.82, w: w.w, h: lay.size };
          A.aplicar(g, A.entrada(tipo, p, { de: 0.5 }), bb, function () {
            var color = "#ffffff";
            if (w.hi) {
              var hp = ease.outCubic(clamp((t - wt[i] - 0.1) / 0.35)), pad = lay.size * 0.1, hb = hiBox(g, S, lay.size, "display", by + w.y);
              g.fillStyle = S.color("acento"); g.fillRect(bb.x - pad, hb.y, (w.w + pad * 2) * hp, hb.h); color = hp > 0.5 ? sobre(S, "acento") : color;
            }
            S.palabra(g, w, lay, sg.x, by, { color: color, shadow: w.hi ? undefined : { dx: 0, dy: 3, color: "rgba(0,0,0,0.45)" } });
          });
        });
        if (sub) {
          var sp = (t - tEnd - 0.1) / 0.45, sy = by + lay.h + gap;
          A.aplicar(g, A.entrada("deslizar", sp, { dir: "abajo", dist: 36 }), { x: sg.x, y: sy, w: sg.w, h: sub.h }, function () {
            sub.words.forEach(function (w) { S.txt(g, w.t, { x: sg.x + w.x, y: sy + w.y, size: sub.size, role: "sans", weight: 600, color: "#ffffff", shadow: { dx: 0, dy: 3, color: "rgba(0,0,0,0.45)" } }); });
          });
        }
      },
    };
  };

  /**
   * clip: un clip ya renderizado (la escena Remotion de la producción) a pantalla completa y SIN texto encima: el clip trae el suyo. `imagen` es su primer
   * cuadro; con clip, el lienzo de esa imagen toma el cuadro que toca en cada instante (avanzarClips de guion.html). Cubre el cuadro (cover), sin cámara ni velo.
   */
  F.clip = function (g, d, S, L, len, ctx) {
    var img = d.imagen ? ctx.img(d.imagen) : null, W = L.W, H = L.H, E = EV(), sg = inset(L.seguro, 0.97);
    // sin clip (la muestra del catálogo y las pruebas): degradado del estilo y un rótulo «Clip» dentro de la zona segura
    var lay = img ? null : S.flujo(g, "Clip", { maxW: sg.w, maxH: sg.h * 0.3, max: 150, min: 56, role: "display", lh: 1.06 }), by = lay ? sg.y + (sg.h - lay.h) / 2 : 0;
    E.add(0.02, "entrada", 0.5);
    return {
      ev: E.l,
      draw: function (g, t) {
        if (img) { var s = Math.max(W / img.width, H / img.height), iw = img.width * s, ih = img.height * s; g.drawImage(img, (W - iw) / 2, (H - ih) / 2, iw, ih); return; }
        var gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, S.color("acento")); gr.addColorStop(1, S.color("acento2")); g.fillStyle = gr; g.fillRect(0, 0, W, H);
        var u = clamp(t / Math.max(0.5, len)); g.fillStyle = "rgba(255,255,255,0.14)"; g.beginPath(); g.arc(W * (0.3 + 0.4 * u), H * 0.42, W * 0.3, 0, Math.PI * 2); g.fill();
        lay.words.forEach(function (w) { S.palabra(g, w, lay, sg.x, by, { color: "#ffffff", shadow: { dx: 0, dy: 3, color: "rgba(0,0,0,0.45)" } }); });
      },
    };
  };

  /** captura: una captura de pantalla dentro de un marco neutro (ventana o tableta genéricas), con título, zona resaltada y acercamiento. */
  F.captura = function (g, d, S, L, len, ctx) {
    var sg = inset(L.seguro, 0.97); sg.h -= 40;       // aire para que los subtítulos no toquen el marco
    var E = EV(), img = d.imagen ? ctx.img(d.imagen) : null, tablet = d.marco === "tableta";
    var iw = img ? img.width : 1600, ih = img ? img.height : 900, rg = frac(d.region, { x: 0, y: 0, w: 1, h: 1 }), foco = d.foco ? frac(d.foco, null) : null;
    var rw = rg.w * iw, rh = rg.h * ih, ar = rw / rh, wide = L.aspecto === "16:9", rad = Math.min(S.caja.radio || 0, 28) + (tablet ? 16 : 6);
    var f = clamp(Math.min(sg.w, sg.h) / 760, 0.6, 1.2), bar = tablet ? 0 : Math.round(54 * f), bez = tablet ? Math.round(30 * f) : Math.round(10 * f);
    var tl = S.flujo(g, d.titulo, { maxW: wide ? sg.w * 0.4 : sg.w, maxH: wide ? sg.h * 0.8 : sg.h * 0.26, max: wide ? 110 : 100, min: 44, role: "display", lh: 1.06, upper: false });
    var pie = d.pie ? S.flujo(g, d.pie, { maxW: wide ? sg.w * 0.4 : sg.w, maxH: sg.h * 0.1, max: 44, min: 30, role: "sans", weight: 600, lh: 1.2, upper: false }) : null;
    var gap = 34 * f, areaW = wide ? sg.w * 0.56 : sg.w, areaH = wide ? sg.h : sg.h - tl.h - gap - (pie ? pie.h + gap : 0);
    var cw = Math.min(areaW - bez * 2, (areaH - bar - bez * 2) * ar), chh = cw / ar, fw = cw + bez * 2, fh = chh + bar + bez * 2;
    var blockH = wide ? fh : tl.h + gap + fh + (pie ? gap + pie.h : 0), y0 = sg.y + Math.max(0, (sg.h - blockH) / 2);
    var fx = wide ? sg.x + sg.w - fw : sg.x + (sg.w - fw) / 2, fy = wide ? sg.y + (sg.h - fh) / 2 : y0 + tl.h + gap, tx = sg.x, ty = wide ? sg.y + (sg.h - tl.h - (pie ? gap + pie.h : 0)) / 2 : y0;
    var cx = fx + bez, cy = fy + bar + bez, k = tk(len, 5);
    // vista (en fracciones de la imagen): al inicio la región; luego se acerca a la zona resaltada (o, sin ella, un poco al centro)
    var v0 = { x: rg.x, y: rg.y, w: rg.w, h: rg.h }, v1 = v0;
    var zmax = clamp(Number(d.zoom) || (foco ? 1.8 : 1.08), 1, 3);
    if (foco) {
      var fw0 = foco.w * 1.45, fh0 = foco.h * 1.45, vw = Math.max(fw0, fh0 * ar * ih / iw), vh = vw * iw / ih / ar;
      vw = Math.max(vw, rg.w / zmax); vh = vw * iw / ih / ar;
      vw = Math.min(vw, rg.w); vh = vw * iw / ih / ar; if (vh > rg.h) { vh = rg.h; vw = vh * ar * ih / iw; }
      v1 = { x: clamp(foco.x + foco.w / 2 - vw / 2, rg.x, rg.x + rg.w - vw), y: clamp(foco.y + foco.h / 2 - vh / 2, rg.y, rg.y + rg.h - vh), w: vw, h: vh };
    } else { var zz = 1 / zmax; v1 = { x: rg.x + rg.w * (1 - zz) / 2, y: rg.y + rg.h * (1 - zz) / 2, w: rg.w * zz, h: rg.h * zz }; }
    var tz0 = Math.min(len * 0.35, 1.6), tz1 = Math.min(len * 0.85, tz0 + 2.2);
    E.add(0.05, "entrada", 0.7); E.add(0.5 * k, "palabra", 0.6); if (foco) E.add(tz0, "impacto", 0.6);
    function vista(t) { var u = ease.inOutCubic ? ease.inOutCubic(clamp((t - tz0) / Math.max(0.3, tz1 - tz0))) : clamp((t - tz0) / (tz1 - tz0)); return { x: lerp(v0.x, v1.x, u), y: lerp(v0.y, v1.y, u), w: lerp(v0.w, v1.w, u), h: lerp(v0.h, v1.h, u), u: u }; }
    function placeholder(g, r) {
      g.fillStyle = S.color("tarjeta"); g.fillRect(r.x, r.y, r.w, r.h);
      var n = 9; for (var i = 0; i < n; i++) { var ww = r.w * (0.25 + 0.5 * ((i * 37) % 11) / 11), yy = r.y + r.h * (0.08 + i * 0.1); g.fillStyle = S.color("texto", i % 3 === 0 ? 0.22 : 0.1); g.fillRect(r.x + r.w * 0.06, yy, ww, r.h * 0.045); }
      g.fillStyle = S.color("acento", 0.35); g.fillRect(r.x + r.w * 0.62, r.y + r.h * 0.2, r.w * 0.3, r.h * 0.4);
    }
    return {
      ev: E.l,
      draw: function (g, t) {
        A.aplicar(g, A.entrada("deslizar", t / 0.4, { dir: "abajo", dist: 40 }), { x: tx, y: ty, w: wide ? sg.w * 0.4 : sg.w, h: tl.h }, function () {
          tl.words.forEach(function (w) { S.txt(g, w.t, { x: tx + w.x - (wide ? 0 : 0), y: ty + w.y, size: tl.size, role: "display", color: S.color("texto"), upper: false, align: "left" }); });
        });
        if (pie) { var py = wide ? ty + tl.h + gap : fy + fh + gap; A.aplicar(g, A.entrada("deslizar", (t - 0.6 * k) / 0.4, { dir: "abajo", dist: 30 }), { x: tx, y: py, w: pie.w, h: pie.h }, function () { pie.words.forEach(function (w) { S.txt(g, w.t, { x: tx + w.x, y: py + w.y, size: pie.size, role: "sans", weight: 600, color: S.color("texto", 0.85), upper: false }); }); }); }
        var fr = { x: fx, y: fy, w: fw, h: fh };
        A.aplicar(g, A.entrada("escala", (t - 0.15) / 0.5, { de: 0.92 }), fr, function () {
          g.save(); PV.rrect(g, fx + 0, fy + 14, fw, fh, rad); g.fillStyle = "rgba(0,0,0,0.28)"; g.fill(); g.restore();       // sombra suave del marco
          g.save(); PV.rrect(g, fx, fy, fw, fh, rad); g.fillStyle = tablet ? S.color("borde") : S.color("tenue"); g.fill(); g.restore();
          if (!tablet) { for (var q = 0; q < 3; q++) { g.beginPath(); g.arc(fx + bar * 0.55 + q * bar * 0.5, fy + bar / 2, bar * 0.14, 0, Math.PI * 2); g.fillStyle = S.color("texto", 0.35); g.fill(); } }
          var v = vista(t), r = { x: cx, y: cy, w: cw, h: chh };
          g.save(); PV.rrect(g, cx, cy, cw, chh, Math.max(4, rad - bez - 2)); g.clip();
          if (img) g.drawImage(img, v.x * iw, v.y * ih, v.w * iw, v.h * ih, cx, cy, cw, chh); else placeholder(g, r);
          if (foco) {
            var hp = ease.outCubic ? ease.outCubic(clamp((t - tz0 + 0.2) / 0.5)) : clamp((t - tz0 + 0.2) / 0.5);
            var zx = cx + (foco.x * iw - v.x * iw) / (v.w * iw) * cw, zy = cy + (foco.y * ih - v.y * ih) / (v.h * ih) * chh, zw = foco.w * iw / (v.w * iw) * cw, zh = foco.h * ih / (v.h * ih) * chh, pad = 10 * f;
            g.save(); g.fillStyle = "rgba(0,0,0," + (0.42 * hp).toFixed(3) + ")"; g.beginPath(); g.rect(cx, cy, cw, chh); g.roundRect(zx - pad, zy - pad, zw + pad * 2, zh + pad * 2, 14 * f); g.fill("evenodd"); g.restore();
            g.save(); g.globalAlpha = hp; g.lineWidth = Math.max(4, 8 * f); g.strokeStyle = S.color("acento"); PV.rrect(g, zx - pad, zy - pad, zw + pad * 2, zh + pad * 2, 14 * f); g.stroke(); g.restore();
          }
          g.restore();
        });
      },
    };
  };
  // Utilidades compartidas con los formatos de pradera-graficos.js (gráficos, bento, problema-solución, testimonio, lanzamiento).
  PV.fmt = { money: money, sobre: sobre, ent: ent, entDur: entDur, inset: inset, EV: EV, tk: tk, check: check, cover: cover, hiBox: hiBox, shadowOf: shadowOf, tachado: tachado };
})(typeof window !== "undefined" ? window : globalThis);
