/* Biblioteca de visuales 2D parametrizables del motor editorial. Cada visual: V[tipo] = { dibujar(c), foco?(p, uso) }.
 * c = { g, t, u (segundos desde que empieza la escena), uso {x,y,w,h}, p (parámetros del director, con datos reales de la fuente), G (tiempos de los golpes), C (colores), E (utilidades) }.
 * Todo es función de t: ningún estado entre cuadros. Los golpes caen en la palabra de la voz que los motiva. */
(function (root) {
"use strict";
var V = {}, tau = Math.PI * 2;
function col(c, n, d) { var C = c.C; return C[n] || (n && n[0] === "#" ? n : d || C.acento); }
function B(c, i) { return c.E.beat(c, i); }
function tarjeta(c, x, y, w, h, o) { var E = c.E, C = c.C; o = o || {}; var g = c.g; g.save(); if (o.sombra !== false) { g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 24; g.shadowOffsetY = 10; } E.rect(x, y, w, h, o.fill || C.panel2, null, o.r == null ? 24 : o.r); g.restore(); E.rect(x, y, w, h, null, o.borde || C.linea, o.r == null ? 24 : o.r, o.lw || 2); }
function etiquetaMini(c, s, x, y, ink, al) { c.E.text(s, x, y, 28, ink || c.C.muted, { mono: true, heavy: true, align: al || "left", width: 520 }); }
/* hueco del elemento que viene: SOLO el siguiente y apenas insinuado (el panel crece al entrar cada elemento; no reserva cajas vacías con aire) */
function fantasma(c, x, y, w, h, r, i) { var g = c.g, E = c.E, C = c.C; if (i != null) { var n = 0; for (var k = 0; k < c.G.length; k++) if (c.t >= c.G[k] - .05) n++; if (i > n) return; } g.save(); g.globalAlpha = .22; g.setLineDash([10, 16]); E.rect(x, y, w, h, null, E.rgba(C.linea, .9), r == null ? 24 : r, 2); g.setLineDash([]); g.restore(); }
function fmt(n, dec) { var s = Number(n).toFixed(dec || 0); var p = s.split("."); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, "."); return p.join(","); }

/* 1. campo de puntos: una nube se ordena en grupos y destaca uno */
V["campo-puntos"] = {
  foco: function (p, u) { return { x: u.x + u.w / 2, y: u.y + u.h / 2 }; },
  dibujar: function (c) {
    var E = c.E, g = c.g, C = c.C, u = c.uso, p = c.p, t = c.t, grupos = (p.grupos && p.grupos.length ? p.grupos : [{ etiqueta: "Todos", n: 60 }]).slice(0, 4), tot = 0, ng = grupos.length;
    grupos.forEach(function (gr) { gr.n = Math.max(1, Math.min(80, gr.n | 0)); tot += gr.n; });
    var t0 = B(c, 0), t1 = B(c, 1), centros = ng === 1 ? [[.5, .5]] : ng === 2 ? [[.27, .5], [.73, .5]] : ng === 3 ? [[.27, .33], [.73, .33], [.5, .75]] : [[.27, .3], [.73, .3], [.27, .72], [.73, .72]];
    var idx = 0, dim = p.resaltar == null ? ng - 1 : p.resaltar;
    grupos.forEach(function (gr, gi) {
      var cx = u.x + centros[gi][0] * u.w, cy = u.y + centros[gi][1] * u.h - 16, rad = Math.min(u.w / (ng > 1 ? 4.2 : 3), gr.n < 12 ? 40 + 16 * gr.n : 14 * Math.sqrt(gr.n) + 10), color = col(c, gr.color, [C.acento, C.acento2, C.alerta, C.ok][gi % 4]);
      for (var k = 0; k < gr.n; k++, idx++) {
        var sx = u.x + 30 + E.hash(idx * 3 + 1) * (u.w - 60) + 14 * Math.sin(t * .7 + idx), sy = u.y + 30 + E.hash(idx * 3 + 2) * (u.h - 140) + 14 * Math.cos(t * .6 + idx * 1.7);
        var a = k * 2.399963, r = rad * Math.sqrt((k + .5) / gr.n), tx = cx + r * Math.cos(a), ty = cy + r * Math.sin(a);
        var m = E.io((t - (t0 - .55 + E.hash(idx) * .5)) / .9), x = E.mix(sx, tx, m), y = E.mix(sy, ty, m), hl = t >= t1 - .05 && gi === dim, apag = t >= t1 - .05 && gi !== dim;
        var base = m > .5 ? color : C.muted, rr = (tot < 20 ? 17 : 7) + (hl ? 4 * E.punch(t, t1, .6) : 0);
        g.save(); g.globalAlpha = apag ? .28 : 1; if (hl) { g.shadowColor = color; g.shadowBlur = 22; } E.circle(x, y, rr, base); g.restore();
      }
      var la = E.sat((t - t0 - .6) / .4); if (la > 0) { g.save(); g.globalAlpha = la * (t >= t1 - .05 && gi !== dim ? .4 : 1); E.text(gr.etiqueta, cx, cy + rad + 56, 42, C.ink, { heavy: true, align: "center", width: u.w / (ng > 1 ? 2.2 : 1.2) }); E.text(String(gr.n), cx, cy + rad + 100, 38, color, { mono: true, heavy: true, align: "center" }); g.restore(); }
    });
    if (p.etiqueta) etiquetaMini(c, p.etiqueta, u.x + 10, u.y + 20);
  }
};

/* 2. grilla que se enciende: una lista, elemento por golpe */
V["grilla"] = {
  alto: function (p) { var n = Math.max(1, Math.min(6, (p.items || []).length)), rows = Math.ceil(n / (n <= 2 ? 1 : 2)); return rows * 240 + (rows - 1) * 22 + 20; },
  filas: function (p) { var n = Math.max(1, Math.min(6, (p.items || []).length)), k = n <= 2 ? 1 : 2; return { n: Math.ceil(n / k), k: k, rh: 262, h0: -2 }; },
  dibujar: function (c) {
    var E = c.E, g = c.g, C = c.C, u = c.uso, items = (c.p.items || []).slice(0, 6), n = items.length || 1, cols = n <= 2 ? 1 : 2, rows = Math.ceil(n / cols), gap = 22;
    var w = (u.w - gap * (cols - 1)) / cols, h = Math.min(240, (u.h - gap * (rows - 1)) / rows), y0 = u.y + (u.h - (rows * h + gap * (rows - 1))) / 2;
    items.forEach(function (it, i) {
      var tb = B(c, i), on = c.t >= tb - .03, pr = E.pop(c.t, tb, .3), nSh = 0; for (var q = 0; q < c.G.length; q++) if (c.t >= c.G[q] - .05) nSh++; if (!on && i > nSh) return; /* solo asoma el siguiente: nada de la lista entera en penumbra */
      var x = u.x + (i % cols) * (w + gap), y = y0 + Math.floor(i / cols) * (h + gap), k = E.mix(.94, 1, E.sat(pr)), glow = on ? Math.exp(-2.4 * (c.t - tb)) : 0, ink = on ? C.ink : C.muted;
      g.save(); g.translate(x + w / 2, y + h / 2); g.scale(k, k); g.translate(-w / 2, -h / 2); g.globalAlpha = .45 + .55 * E.sat(pr + (on ? 1 : 0));
      tarjeta(c, 0, 0, w, h, { borde: on ? C.acento : C.linea, lw: on ? 3 : 2, fill: on ? E.mixc(C.panel2, C.acento, .1 + .12 * glow) : C.panel2 });
      var cx = cols === 1 ? 46 : 44, cy = cols === 1 ? h / 2 : 48; E.circle(cx, cy, 22, on ? C.acento : C.linea); if (on) E.check(cx, cy, .8, C.bg, E.sat((c.t - tb + .04) / .25)); else E.text(String(i + 1), cx, cy + 9, 28, C.muted, { mono: true, heavy: true, align: "center" });
      var tx = cols === 1 ? 90 : 24, tw = w - tx - 24, tl = E.wrap(it.titulo || "", cols === 1 ? tw : tw - 46, 38, 700).slice(0, 2), dl = it.detalle ? E.wrap(it.detalle, tw, 30, 400).slice(0, 2) : [], bloque = tl.length * 44 + dl.length * 36 + (dl.length ? 6 : 0), y1 = cols === 1 ? (h - bloque) / 2 + 36 : 100 + (h - 100 - 20 - bloque) / 2 + 24;
      var by = cols === 2 ? 62 : y1; /* en 2 columnas el título arranca junto al número y sigue debajo; el detalle va después del título */
      tl.forEach(function (l, q) { E.text(l, cols === 2 && q === 0 ? tx + 46 : tx, by + q * 44, 38, ink, { heavy: true, width: cols === 2 && q === 0 ? tw - 46 : tw }); });
      dl.forEach(function (l, q) { E.text(l, tx, by + (tl.length - 1) * 44 + 46 + q * 36, 30, ink, { width: tw }); });
      g.restore();
    });
  }
};

/* 3. barras A → B: la misma magnitud antes y después (o dos magnitudes con la misma unidad) */
V["barras"] = {
  alto: function (p) { return Math.max(1, Math.min(4, (p.filas || []).length)) * 190 + (p.titulo ? 50 : 0) + 20; },
  dibujar: function (c) {
    var E = c.E, g = c.g, C = c.C, u = c.uso, filas = (c.p.filas || []).slice(0, 4), n = filas.length || 1, max = c.p.max || Math.max.apply(null, filas.map(function (f) { return Math.max(f.de == null ? 0 : f.de, f.a == null ? 0 : f.a); }).concat([1])) * 1.08;
    var t0 = B(c, 0), t1 = B(c, 1), rh = Math.min(190, (u.h - 60) / n), y0 = u.y + (u.h - rh * n) / 2, bx = u.x + 10, bw = u.w - 20;
    if (c.p.titulo) etiquetaMini(c, c.p.titulo, bx, u.y + 6);
    filas.forEach(function (f, i) {
      var y = y0 + i * rh, color = col(c, f.color, [C.acento, C.acento2, C.ok, C.alerta][i % 4]), tg = f.de == null ? B(c, i) : t0, ap = E.ease((c.u - .1 - i * .12) / .4);
      var ini = f.de == null ? f.a : f.de, fin = f.a == null ? f.de : f.a, m = f.de == null ? 1 : E.ease((c.t - (t1 - .03)) / .45), v = E.mix(ini, fin, m), grow = E.ease((c.t - (tg - .03)) / .45);
      var cambio = f.de != null && f.a != null && f.de !== f.a;
      g.save(); g.globalAlpha = ap; E.text(f.etiqueta || "", bx, y + 46, 40, C.ink, { heavy: true, width: bw * .62 });
      E.rect(bx, y + 66, bw, 64, E.rgba(C.linea, .5), null, 32);
      var w = Math.max(0, Math.min(1, v / max)) * bw * grow; E.rect(bx, y + 66, Math.max(w, 2), 64, cambio && m > .5 ? C.alerta : color, null, 32);
      if (cambio && grow > .9) { var wa = f.de / max * bw; E.line(bx + wa, y + 56, bx + wa, y + 140, C.ink, 4); }
      var txt = fmt(v, c.p.decimales || 0) + (f.unidad ? " " + f.unidad : ""); E.text(txt, bx + bw, y + 46, 46, cambio && m > .5 ? C.alerta : color, { mono: true, heavy: true, align: "right", width: 400 });
      g.restore();
    });
  }
};

/* 4. hoja escaneada: un texto se revisa y se marcan fragmentos */
V["hoja"] = {
  alto: function (p) { return 120 + Math.min(8, (p.lineas || ["…"]).length) * 58 + 30 + 40; },
  dibujar: function (c) {
    var E = c.E, g = c.g, C = c.C, u = c.uso, p = c.p, ls = (p.lineas || ["…"]).slice(0, 8), W = Math.min(u.w - 60, 760), n = ls.length, lh = 58, H = 120 + n * lh + 30, x0 = u.x + (u.w - W) / 2, y0 = u.y + (u.h - H) / 2;
    var t0 = B(c, 0), ap = E.ease((c.u - .05) / .5), marcar = p.marcar || [];
    g.save(); g.translate(x0 + W / 2, y0 + H / 2 + 4 * Math.sin(c.t * 1.3)); g.rotate(.008 * Math.sin(c.t * .8) - .012); g.translate(-W / 2, -H / 2); g.globalAlpha = Math.max(ap, .001);
    E.rect(14, 22, W, H, "rgba(0,0,0,.35)", null, 14); E.rect(0, 0, W, H, C.papel, null, 14);
    g.beginPath(); g.moveTo(W - 46, 0); g.lineTo(W, 46); g.lineTo(W - 46, 46); g.closePath(); g.fillStyle = E.mixc(C.papel, "#000000", .12); g.fill();
    E.text(p.etiqueta || "TEXTO ANALIZADO", 34, 56, 28, C.tinta2, { mono: true, heavy: true, width: W - 120 });
    ls.forEach(function (l, i) {
      var y = 118 + i * lh, mk = marcar.indexOf(i), tb = mk >= 0 ? B(c, mk + 1) : 1e9, f = E.ease((c.t - (tb - .05)) / .35);
      if (f > .01) E.rect(24, y - 36, (W - 48) * f, 50, C.acento, null, 8);
      E.text(l, 36, y, 34, f > .5 ? C.tinta : C.tinta, { width: W - 72 });
    });
    var sc = (c.t - t0) / Math.max(1.2, (B(c, 1) - t0) || 1.6); if (sc > 0 && sc < 1) { var y = 70 + (H - 90) * sc, gr = g.createLinearGradient(0, y - 60, 0, y); gr.addColorStop(0, E.rgba(C.acento2, 0)); gr.addColorStop(1, E.rgba(C.acento2, .45)); g.fillStyle = gr; g.fillRect(0, y - 60, W, 60); E.rect(-14, y - 3, W + 28, 7, C.acento2, null, 3); E.circle(-14, y, 9, C.acento2); E.circle(W + 14, y, 9, C.acento2); }
    g.restore();
    if (p.sello) { var tb2 = B(c, marcar.length + 1), k = E.sat((c.t - tb2 + .08) / .2); if (k > 0) { g.save(); g.translate(x0 + W - 90, y0 + H - 30); g.rotate(-.2); var s = E.mix(1.8, 1, k); g.scale(s, s); g.globalAlpha = k; var w2 = 330; E.rect(-w2 / 2, -42, w2, 84, E.rgba(C.bg, .85), C.alerta, 12, 6); E.text(p.sello, 0, 14, 44, C.alerta, { heavy: true, align: "center", width: w2 - 20 }); g.restore(); } }
  }
};

/* 5. medidores con aguja (1 a 3) */
V["medidores"] = {
  dibujar: function (c) {
    var E = c.E, g = c.g, C = c.C, u = c.uso, ms = (c.p.medidores || []).slice(0, 3), n = ms.length || 1, tau2 = Math.PI * 2;
    var R = n === 1 ? 250 : n === 2 ? 190 : 140, gap = u.w / n;
    ms.forEach(function (m, i) {
      var cx = u.x + gap * (i + .5), cy = u.y + u.h / 2 + (n === 1 ? 90 : 60), tb = B(c, i), max = m.max || 100, hi = Math.min(1, m.valor / max), lo = m.de == null ? 0 : Math.min(1, m.de / max), d = .7, x = (c.t - (tb - .05)) / d, ap = E.ease((c.u - .05) / .45);
      var v; if (x <= 0) v = lo; else if (x >= 1) { var uu = c.t - tb; v = hi + (hi - lo) * .04 * Math.exp(-6 * uu) * Math.sin(24 * uu); } else { var e = x < .24 ? -.06 * Math.sin(Math.PI * x / .24) : Math.pow((x - .24) / .76, 2.6); v = lo + (hi - lo) * e; }
      v += c.t >= tb ? .004 * Math.sin(c.t * 8 + i) : .012 * Math.sin(c.t * 3 + i * 2); // en reposo la aguja respira
      var now = m.tono === "alerta" && c.t >= tb - .1 ? C.alerta : col(c, m.color, [C.acento, C.acento2, C.ok][i % 3]);
      g.save(); g.globalAlpha = E.sat(ap * 1.5); g.lineCap = "butt"; g.strokeStyle = E.rgba(C.linea, .9); g.lineWidth = R * .2; g.beginPath(); g.arc(cx, cy, R, Math.PI, tau2); g.stroke();
      if (v > .003) { g.strokeStyle = now; g.beginPath(); g.arc(cx, cy, R, Math.PI, Math.PI + Math.PI * Math.max(0, v)); g.stroke(); }
      for (var k = 0; k <= 10; k++) { var an = Math.PI + Math.PI * k / 10; E.line(cx + Math.cos(an) * (R + R * .16), cy + Math.sin(an) * (R + R * .16), cx + Math.cos(an) * (R + R * (k % 5 ? .21 : .28)), cy + Math.sin(an) * (R + R * (k % 5 ? .21 : .28)), k % 5 ? C.linea : C.muted, 3); }
      var an2 = Math.PI + Math.PI * Math.max(0, Math.min(1, v)); E.line(cx - Math.cos(an2) * R * .16, cy - Math.sin(an2) * R * .16, cx + Math.cos(an2) * (R - R * .2), cy + Math.sin(an2) * (R - R * .2), C.ink, R * .06); E.circle(cx, cy, R * .12, C.ink); E.circle(cx, cy, R * .05, C.bg);
      var big = n === 1 ? 110 : n === 2 ? 76 : 56, k2 = E.punch(c.t, tb, .14); g.save(); g.translate(cx, cy + R * .48); g.scale(k2, k2); E.text(fmt(Math.round(Math.max(0, v) * max), 0) + (m.unidad ? " " + m.unidad : ""), 0, 0, big, now, { heavy: true, align: "center", width: gap - 40 }); g.restore();
      E.text(m.nombre || "", cx, cy - R - R * .36, n === 1 ? 46 : 36, C.ink, { heavy: true, align: "center", width: gap - 30 });
      g.restore();
    });
  },
  foco: function (p, u) { return { x: u.x + u.w / 2, y: u.y + u.h / 2 + 40 }; }
};

/* 6. palabras reemplazadas: una frase cambia en puntos concretos */
V["palabras"] = {
  alto: function (p, u, E) { var ls = E.wrap(p.frase || "", u.w - 70, 66, 700, "titulo"); return ls.length * 92 + 60; },
  dibujar: function (c) {
    var E = c.E, g = c.g, C = c.C, u = c.uso, p = c.p, frase = p.frase || "", cambios = p.cambios || [], size = 66, ls = E.wrap(frase, u.w - 70, size, 700, "titulo"), lh = size + 26, y0 = u.y + (u.h - ls.length * lh) / 2 + size;
    ls.forEach(function (l, li) {
      var ws = l.split(" "), x = u.x + 35; g.font = E.font(size, 700, "titulo"); var sp = g.measureText(" ").width;
      ws.forEach(function (w) {
        var ww = g.measureText(w).width, y = y0 + li * lh, norm = w.replace(/[.,;:!?¿¡«»"]/g, ""), ci = cambios.findIndex(function (k) { return k.de.toLowerCase() === norm.toLowerCase(); });
        if (ci < 0) E.text(w, x, y, size, C.ink, { heavy: true, fam: "titulo", width: ww + 2 });
        else {
          var tb = B(c, ci), pre = E.sat((c.t - (tb - .1)) / .12), gone = E.sat((c.t - (tb - .0)) / .14), pn = E.pop(c.t, tb, .3), nuevo = cambios[ci].a, nw; g.font = E.font(size - 6, 700, "titulo"); nw = Math.max(g.measureText(nuevo).width + 40, ww + 12);
          g.save(); g.globalAlpha = 1 - gone; E.text(w, x, y, size, C.ink, { heavy: true, fam: "titulo", width: ww + 2 }); if (pre > 0) E.line(x - 4, y - size * .3, x - 4 + (ww + 8) * pre, y - size * .3, C.alerta, 8); g.restore();
          if (pn > 0) { g.save(); g.translate(x - 6 + nw / 2, y - size * .3); var k = E.mix(.6, 1, pn); g.scale(k, k); g.globalAlpha = E.sat(pn * 1.5); E.rect(-nw / 2, -size * .62, nw, size * 1.15, E.rgba(C.acento, .2), C.acento, 14, 3); E.text(nuevo, 0, size * .2, size - 6, C.acento, { heavy: true, fam: "titulo", align: "center", width: nw - 26 }); g.restore(); }
          ww = Math.max(ww, nw - 12) * (gone > .5 ? 1 : 1);
        }
        x += ww + sp;
      });
    });
  }
};

/* 7. sellos sobre un documento */
V["sellos"] = {
  dibujar: function (c) {
    var E = c.E, g = c.g, C = c.C, u = c.uso, ss = (c.p.sellos || []).slice(0, 3), W = Math.min(u.w - 80, 700), H = Math.min(u.h - 40, 640), x0 = u.x + (u.w - W) / 2, y0 = u.y + (u.h - H) / 2;
    g.save(); E.rect(x0 + 12, y0 + 18, W, H, "rgba(0,0,0,.3)", null, 14); E.rect(x0, y0, W, H, C.papel, null, 14);
    E.text(c.p.titulo || "DOCUMENTO", x0 + 36, y0 + 64, 34, C.tinta2, { mono: true, heavy: true, width: W - 72 });
    for (var i = 0; i < 7; i++) E.rect(x0 + 36, y0 + 110 + i * 46, (W - 72) * (i % 3 === 2 ? .6 : 1 - (i % 2) * .1), 12, E.rgba(C.tinta2, .28), null, 6);
    ss.forEach(function (s, i) {
      var tb = B(c, i), k = E.sat((c.t - tb + .08) / .22); if (k <= 0) return; var color = col(c, s.color, C.alerta), sx = x0 + W * (.3 + .4 * (i % 2)), sy = y0 + H * (.45 + .2 * i);
      g.save(); g.translate(sx, sy); g.rotate(s.rot == null ? (i % 2 ? .14 : -.2) : s.rot); var kk = E.mix(2.1, 1, E.ease(k)); g.scale(kk, kk); g.globalAlpha = E.sat(k * 1.6);
      g.font = E.font(48, 700, "titulo"); var w2 = g.measureText(s.texto).width + 64; E.rect(-w2 / 2, -48, w2, 96, E.rgba(C.bg, .82), color, 14, 7); E.rect(-w2 / 2 + 9, -39, w2 - 18, 78, null, color, 8, 2); E.text(s.texto, 0, 17, 48, color, { heavy: true, fam: "titulo", align: "center", width: w2 - 20 }); g.restore();
    }); g.restore();
  }
};

/* 8. lista de fuentes */
V["fuentes"] = {
  alto: function (p) { return Math.max(1, Math.min(5, (p.fuentes || []).length)) * 150 + 80; },
  filas: function (p) { return { n: Math.max(1, Math.min(5, (p.fuentes || []).length)), k: 1, rh: 150, h0: 80 }; },
  dibujar: function (c) {
    var E = c.E, g = c.g, C = c.C, u = c.uso, fs = (c.p.fuentes || []).slice(0, 5), n = fs.length || 1, h = Math.min(150, (u.h - 80) / n), y0 = u.y + (u.h - n * h) / 2;
    etiquetaMini(c, c.p.titulo || "FUENTES CONSULTADAS", u.x + 24, y0 - 24);
    fs.forEach(function (f, i) {
      var tb = B(c, i), k = E.ease((c.t - (tb - .03)) / .3), y = y0 + i * h; if (k < .02) fantasma(c, u.x + 10, y + 8, u.w - 20, h - 16, 24, i); g.save(); g.globalAlpha = k; g.translate((1 - k) * 80, 0);
      tarjeta(c, u.x + 10, y + 8, u.w - 20, h - 16, { borde: C.linea }); E.circle(u.x + 66, y + h / 2, 24, C.acento); E.check(u.x + 66, y + h / 2, .8, C.bg, E.sat((c.t - tb) / .3));
      E.text(f.medio || "", u.x + 116, y + h / 2 - 4, 36, C.ink, { heavy: true, width: u.w - 330 }); E.text(f.titulo || "", u.x + 116, y + h / 2 + 40, 30, C.muted, { width: u.w - 330 }); if (f.fecha) E.text(f.fecha, u.x + u.w - 36, y + h / 2 + 10, 30, C.acento, { mono: true, align: "right", width: 180 });
      g.restore();
    });
  }
};

/* 9. tarjeta de cita */
V["cita"] = {
  alto: function (p, u, E) { var W = u.w - 40, size = (p.texto || "").length > 130 ? 40 : 48, ls = E.wrap(p.texto || "", W - 120, size, 600, "titulo"); return ls.length * (size + 18) + 250 + 30; },
  dibujar: function (c) {
    var E = c.E, g = c.g, C = c.C, u = c.uso, p = c.p, W = u.w - 40, size = (p.texto || "").length > 130 ? 40 : 48, ls = E.wrap(p.texto || "", W - 120, size, 600, "titulo"), H = Math.min(u.h - 20, ls.length * (size + 18) + 250), x0 = u.x + 20, y0 = u.y + (u.h - H) / 2, tb = B(c, 0), entra = tb - c.sc.start < 1 ? tb - .03 : c.sc.start + .1, t0 = entra + .15, ap = E.ease((c.t - entra) / .3); // la tarjeta entra con el golpe si este abre el plano; si el golpe llega tarde, ya está desde el inicio y el golpe la remata
    g.save(); g.globalAlpha = ap; g.translate(0, (1 - ap) * 40); tarjeta(c, x0, y0, W, H, { borde: C.acento, lw: 3 + (c.t >= tb - .03 ? 5 * Math.exp(-8 * (c.t - tb)) : 0) }); E.text("“", x0 + 36, y0 + 130, 190, E.rgba(C.acento, .9), { heavy: true, fam: "titulo", width: 200 });
    var words = (p.texto || "").split(" "), total = words.length, dur = tb - t0 > 1.8 ? tb - .1 - t0 : Math.max(1.4, Math.min(p.hasta ? B(c, 1) - t0 : total * .22, (c.sc.end - t0) - 1.9)), shown = Math.floor(E.sat((c.t - t0) / dur) * total + .0001), cnt = 0;
    ls.forEach(function (l, li) { var ws = l.split(" "), x = x0 + 62, y = y0 + 150 + li * (size + 18); g.font = E.font(size, 600, "titulo"); var sp = g.measureText(" ").width; ws.forEach(function (w) { var ww = g.measureText(w).width; cnt++; if (cnt <= shown) { g.fillStyle = (p.resaltar || "").toLowerCase() === w.toLowerCase().replace(/[.,;:!?]/g, "") ? C.acento : C.ink; g.textAlign = "left"; g.fillText(w, x, y); } x += ww + sp; }); });
    var ta = E.ease((c.t - Math.max(t0 + dur + .1, tb - .03)) / .35); g.globalAlpha = ap * ta; if (p.autor) { E.line(x0 + 62, y0 + H - 92, x0 + 62 + 90, y0 + H - 92, C.acento, 5); E.text(p.autor, x0 + 62, y0 + H - 46, 34, C.ink, { heavy: true, width: W - 120 }); var l2 = [p.fuente || p.rol, p.original ? "traducción" : ""].filter(Boolean).join(" · "); if (l2) E.text(l2, x0 + 62, y0 + H - 12, 28, C.muted, { mono: true, width: W - 120 }); }
    g.restore();
  }
};

/* 10. flujo entre nodos con paquetes que circulan */
V["flujo"] = {
  pos: function (n, u) { var out = []; if (n <= 4) { var h = Math.min(190, (u.h - 40) / n); for (var i = 0; i < n; i++) out.push({ x: u.x + u.w / 2, y: u.y + (u.h - n * h) / 2 + h * (i + .5), w: Math.min(760, u.w - 40), h: Math.min(160, h - 36) }); }
    else { var rows = Math.ceil(n / 2), rh = Math.min(200, (u.h - 40) / rows); for (var j = 0; j < n; j++) { var r = Math.floor(j / 2), cc = j % 2, cx = r % 2 ? 1 - cc : cc; out.push({ x: u.x + u.w * (cx ? .74 : .26), y: u.y + (u.h - rows * rh) / 2 + rh * (r + .5), w: u.w * .44, h: Math.min(120, rh - 50) }); } } return out; },
  alto: function (p) { var n = Math.max(2, Math.min(6, (p.nodos || []).length)); return n <= 4 ? n * 190 + 40 : Math.ceil(n / 2) * 200 + 40; },
  filas: function (p) { var n = Math.max(2, Math.min(6, (p.nodos || []).length)); return n <= 4 ? { n: n, k: 1, rh: 190, h0: 40 } : { n: 1, k: 1, rh: 200, h0: 40 }; },
  foco: function (p, u) { var ps = V["flujo"].pos(Math.max(2, Math.min(6, (p.nodos || []).length)), u); return { x: ps[Math.floor(ps.length / 2)].x, y: ps[Math.floor(ps.length / 2)].y }; },
  dibujar: function (c) {
    var E = c.E, g = c.g, C = c.C, u = c.uso, ns = (c.p.nodos || []).slice(0, 6), ps = V["flujo"].pos(ns.length, u);
    for (var i = 0; i < ns.length - 1; i++) {
      var a = ps[i], b = ps[i + 1], tb = B(c, i + 1), k = E.ease((c.t - (tb - .3)) / .3); if (k <= 0) continue;
      var ax = a.x, ay = a.y, bx = b.x, by = b.y, vert = Math.abs(ax - bx) < 20, sx = vert ? ax : ax + (bx > ax ? a.w / 2 : -a.w / 2), sy = vert ? ay + a.h / 2 : ay, ex = vert ? bx : bx + (bx > ax ? -b.w / 2 : b.w / 2), ey = vert ? by - b.h / 2 : by;
      if (!vert && Math.abs(ay - by) > 10 && Math.abs(ax - bx) < 10) { sx = ax; sy = ay + a.h / 2; ex = bx; ey = by - b.h / 2; }
      var mx = E.mix(sx, ex, k), my = E.mix(sy, ey, k); E.line(sx, sy, mx, my, E.rgba(C.acento, .75), 5);
      var ang = Math.atan2(ey - sy, ex - sx); if (k > .95) { g.fillStyle = C.acento; g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex - 22 * Math.cos(ang - .45), ey - 22 * Math.sin(ang - .45)); g.lineTo(ex - 22 * Math.cos(ang + .45), ey - 22 * Math.sin(ang + .45)); g.closePath(); g.fill(); }
      if (k >= 1) { for (var q = 0; q < 2; q++) { var ph = ((c.t * .55 + q * .5 + i * .17) % 1), px = E.mix(sx, ex, ph), py = E.mix(sy, ey, ph); E.glow(C.acento2, 18, function () { E.circle(px, py, 9, C.acento2); }); } }
    }
    ns.forEach(function (n, i) {
      var p = ps[i], tb = B(c, i), pr = E.pop(c.t, tb, .3); if (pr <= 0) { fantasma(c, p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, 24, i); return; } var on = c.t >= tb, hot = on ? Math.exp(-2.2 * (c.t - tb)) : 0;
      g.save(); g.translate(p.x, p.y); var k = E.mix(.7, 1, E.sat(pr)) * E.punch(c.t, tb, .08); g.scale(k, k); g.globalAlpha = E.sat(pr * 1.5);
      tarjeta(c, -p.w / 2, -p.h / 2, p.w, p.h, { borde: hot > .2 ? C.acento : C.linea, lw: 3, fill: E.mixc(C.panel2, C.acento, .08 + .14 * hot) });
      E.circle(-p.w / 2 + 38, 0, 20, C.acento); E.text(String(i + 1), -p.w / 2 + 38, 10, 28, C.bg, { mono: true, heavy: true, align: "center" });
      E.text(n.etiqueta || "", -p.w / 2 + 76, n.detalle ? -14 : 12, 38, C.ink, { heavy: true, width: p.w - 100 }); if (n.detalle) E.text(n.detalle, -p.w / 2 + 76, 36, 32, C.muted, { width: p.w - 100 });
      g.restore();
    });
  }
};

/* Cola conceptual: al segundo golpe baja la entrada y se hace visible el drenaje. */
V["cola-animada"] = {
  alto: function () { return 540; },
  dibujar: function (c) {
    var E = c.E, C = c.C, u = c.uso, x = u.x + u.w / 2, y = u.y + u.h / 2, w = u.w * .76;
    var t = c.t - B(c, 0), d = Math.max(0, c.t - B(c, 1));
    E.text(c.p.entrada, x - w / 3, y - 150, 33, C.ink, { align: "center", width: w / 2 });
    E.text(c.p.proceso, x, y + 98, 34, C.ink, { align: "center", width: w / 2 });
    E.text(c.p.salida, x + w / 3, y + 160, 33, C.ink, { align: "center", width: w / 2 });
    E.line(x - w / 2, y, x + w / 2, y, C.linea, 9);
    E.circle(x, y, 46, E.mixc(C.panel2, C.acento, .35));
    E.text("Recreación", x, y + 230, 28, C.muted, { align: "center" });
    for (var i = 0; i < 5; i++) {
      var llegada = E.ease((t - i * .22) / .7);
      if (llegada <= 0) continue;
      var salida = E.ease((d - i * .45) / 1.2);
      if (salida >= 1) continue;
      var espera = x - 56 - i * 47;
      E.circle(E.mix(E.mix(x - w / 2, espera, llegada), x + w / 2, salida), y, 16, salida > .45 ? C.acento2 : C.acento);
    }
  }
};

/* 11. línea de tiempo vertical */
V["linea-tiempo"] = {
  alto: function (p) { return Math.max(1, Math.min(5, (p.hitos || []).length)) * 170 + 40; },
  filas: function (p) { return { n: Math.max(1, Math.min(5, (p.hitos || []).length)), k: 1, rh: 170, h0: 40 }; },
  dibujar: function (c) {
    var E = c.E, g = c.g, C = c.C, u = c.uso, hs = (c.p.hitos || []).slice(0, 5), n = hs.length || 1, rh = Math.min(170, (u.h - 40) / n), y0 = u.y + (u.h - rh * n) / 2 + rh / 2, x = u.x + 130;
    var last = Math.max(0, n - 1), fin = E.ease((c.t - (B(c, 0) - .3)) / Math.max(.5, (B(c, last) - B(c, 0)) + .6)); E.line(x, y0 - rh / 2 + 20, x, y0 + (n - 1) * rh + rh / 2 - 20, E.rgba(C.linea, .9), 6);
    E.line(x, y0 - rh / 2 + 20, x, E.mix(y0 - rh / 2 + 20, Math.min(y0 + (n - 1) * rh, y0 + (n - 1) * rh * fin), 1), C.acento, 6);
    hs.forEach(function (h, i) {
      var tb = B(c, i), pr = E.pop(c.t, tb, .3), y = y0 + i * rh; if (pr <= 0) { fantasma(c, x + 50, y - 52, u.w - 190, 104, 24, i); return; } g.save(); g.globalAlpha = E.sat(pr * 1.5);
      E.glow(C.acento, 20, function () { E.circle(x, y, 22 * E.sat(pr), C.acento); }); E.circle(x, y, 9, C.bg);
      E.text(h.fecha || "", x - 40, y + 10, 32, C.acento, { mono: true, heavy: true, align: "right", width: 104 });
      g.translate((1 - E.sat(pr)) * 50, 0); tarjeta(c, x + 50, y - 52, u.w - 190, 104, { borde: C.linea }); E.text(h.etiqueta || "", x + 82, y + 12, 38, C.ink, { heavy: true, width: u.w - 250 }); g.restore();
    });
  }
};

/* 12. comparación lado a lado */
V["comparacion"] = {
  sinEtiqueta: true, /* sus tarjetas con título ya son el marco que se ve al entrar */
  /* alto de cada fila = lo que ocupa su texto envuelto (≤ 4 líneas de 36 px), el mayor de los dos lados */
  rhs: function (p, w, E) { var iz = (p.izq || {}).items || [], de = (p.der || {}).items || [], n = Math.max(1, Math.min(5, Math.max(iz.length, de.length))), out = []; for (var i = 0; i < n; i++) { var l = Math.max(E.wrap(String(iz[i] || ""), w - 120, 36, 600).length, E.wrap(String(de[i] || ""), w - 120, 36, 600).length, 1); out.push(Math.max(120, Math.min(4, l) * 42 + 48)); } return out; },
  alto: function (p, u, E) { var w = ((u && u.w) || 820 - 26) , rh = V["comparacion"].rhs(p, (w - 26) / 2, E), t = 0; rh.forEach(function (r) { t += r; }); return 150 + t; },
  filas: function (p, u, E) { var rh = V["comparacion"].rhs(p, (((u && u.w) || 820) - 26) / 2, E); return { n: rh.length, k: 1, rhs: rh, h0: 150 }; },
  dibujar: function (c) {
    var E = c.E, g = c.g, C = c.C, u = c.uso, p = c.p, lados = [p.izq || { titulo: "Antes", items: [] }, p.der || { titulo: "Después", items: [] }], gap = 26, w = (u.w - gap) / 2, rh = V["comparacion"].rhs(p, w, E), maxI = rh.length, tot = 0, offs = [];
    rh.forEach(function (r) { offs.push(tot); tot += r; }); var H = 130 + tot + 20, tops = u.y + (u.h - H) / 2, sh = 0, ult = -9; for (var q = 0; q < c.G.length; q++) if (c.t >= c.G[q] - .05) { sh++; ult = c.G[q]; }
    var prv = Math.max(1, sh - 1), rv = Math.min(maxI, sh <= 1 ? 1 : prv + (sh - prv) * E.ease((c.t - (ult - .05)) / .25)), vis = 0; rh.forEach(function (r, j) { vis += r * E.sat(rv - j); }); var Hc = 130 + vis + 20; /* la tarjeta crece con cada fila y mide lo que ocupa su texto */
    lados.forEach(function (L, s) {
      var x = u.x + s * (w + gap), color = s === 0 ? (p.marcaIzq === "ok" ? C.ok : C.alerta) : C.ok, ap = E.ease((c.u - .05 - s * .1) / .4);
      g.save(); g.globalAlpha = ap; tarjeta(c, x, tops, w, Hc, { borde: s ? C.acento : C.linea, lw: s ? 3 : 2 }); E.text(L.titulo || "", x + w / 2, tops + 74, 42, s ? C.acento : C.ink, { heavy: true, align: "center", width: w - 40, fam: "titulo" }); E.line(x + 30, tops + 102, x + w - 30, tops + 102, C.linea, 2);
      (L.items || []).slice(0, 5).forEach(function (it, i) { var ih = rh[i] || 120, tb = B(c, Math.min(i, c.G.length - 1)), k = E.pop(c.t, tb, .3), y = tops + 130 + (offs[i] || 0); if (k <= 0) { fantasma(c, x + 20, y + 10, w - 40, ih - 30, 18, i); return; } g.save(); g.globalAlpha = E.sat(k * 1.5); g.translate((s ? 40 : -40) * (1 - E.sat(k)), 0);
        if (s === 0 && p.marcaIzq !== "ok") E.cross(x + 44, y + ih / 2 - 4, .8, C.alerta, E.sat((c.t - tb) / .25)); else E.check(x + 44, y + ih / 2 - 4, .8, color, E.sat((c.t - tb) / .25));
        var ls = E.wrap(it, w - 120, 36, 600).slice(0, 4); ls.forEach(function (l, j) { E.text(l, x + 84, y + ih / 2 + 10 + (j - (ls.length - 1) / 2) * 42, 36, C.ink, { width: w - 104 }); }); g.restore(); });
      g.restore();
    });
  }
};

/* 13. diagrama de arquitectura que se arma por capas */
V["arquitectura"] = {
  alto: function (p) { var n = Math.max(1, Math.min(4, (p.capas || []).length)); return n * 190 + (n - 1) * 46 + 20; },
  filas: function (p) { return { n: Math.max(1, Math.min(4, (p.capas || []).length)), k: 1, rh: 236, h0: -26 }; },
  dibujar: function (c) {
    var E = c.E, g = c.g, C = c.C, u = c.uso, caps = (c.p.capas || []).slice(0, 4), n = caps.length || 1, gap = 46, h = Math.min(190, (u.h - gap * (n - 1) - 10) / n), y0 = u.y + (u.h - (n * h + gap * (n - 1))) / 2, dest = (c.p.destacar || "").toLowerCase();
    caps.forEach(function (L, i) {
      var tb = B(c, i), k = E.pop(c.t, tb, .34), y = y0 + i * (h + gap); if (k <= 0) { fantasma(c, u.x, y - 6, u.w, h + 12, 28, i); return; } var bl = (L.bloques || []).slice(0, 3), nb = bl.length || 1, bw = (u.w - 40 - 22 * (nb - 1)) / nb;
      if (i > 0) { var kk = E.ease((c.t - (tb - .35)) / .35); for (var b = 0; b < nb; b++) { var bx = u.x + 20 + b * (bw + 22) + bw / 2; E.line(bx, y - gap, bx, y - gap + gap * kk, E.rgba(C.acento, .8), 4); } }
      g.save(); g.globalAlpha = E.sat(k * 1.5); g.translate(0, (1 - E.sat(k)) * -60);
      E.rect(u.x, y - 6, u.w, h + 12, E.rgba(C.acento, .05), E.rgba(C.linea, .9), 28, 2); E.text((L.nombre || "").toUpperCase(), u.x + 24, y + 28, 28, C.muted, { mono: true, heavy: true, width: u.w - 60 });
      bl.forEach(function (b, j) { var bx2 = u.x + 20 + j * (bw + 22), by = y + 40, hot = dest && b.toLowerCase().indexOf(dest) >= 0 && c.t > tb + .4, pul = hot ? .5 + .5 * Math.sin(c.t * 4) : 0; tarjeta(c, bx2, by, bw, h - 56, { borde: hot ? C.acento : C.linea, lw: hot ? 4 : 2, fill: hot ? E.mixc(C.panel2, C.acento, .12 + .1 * pul) : C.panel2, r: 18, sombra: false });
        var ls = E.wrap(b, bw - 30, 34, 700); ls.slice(0, 2).forEach(function (l, q) { E.text(l, bx2 + bw / 2, by + (h - 56) / 2 + 10 + (q - (Math.min(ls.length, 2) - 1) / 2) * 40, 34, C.ink, { heavy: true, align: "center", width: bw - 24 }); }); });
      g.restore();
    });
  }
};

/* 14. bloque de código que se tipea */
V["codigo"] = {
  tardio: true, /* la ventana entra EN el golpe: hasta entonces el panel no aparece vacío */
  alto: function (p, u) { var ls = (p.lineas || ["// …"]).slice(0, 12), mx = Math.max.apply(null, ls.map(function (l) { return l.length; })), size = Math.max(26, Math.min(46, Math.floor((u.w - 130) / (mx * .6)))); return 120 + ls.length * (size + 16) + 30; },
  dibujar: function (c) {
    var E = c.E, g = c.g, C = c.C, u = c.uso, p = c.p, ls = (p.lineas || ["// …"]).slice(0, 12), t0 = p.inicio != null ? c.sc.start + p.inicio : B(c, 0), mx = Math.max.apply(null, ls.map(function (l) { return l.length; })), size = Math.max(26, Math.min(46, Math.floor((u.w - 130) / (mx * .6))));
    g.font = E.font(size, 400, "mono"); var cw = g.measureText("M").width, H = Math.min(u.h, 120 + ls.length * (size + 16)), y0 = u.y + (u.h - H) / 2, W = u.w;
    var pop = E.ease((c.t - (t0 - .03)) / .28); if (pop <= 0) return; g.save(); g.globalAlpha = pop; g.translate(u.x + W / 2, y0 + H / 2); g.scale(.94 + .06 * pop, .94 + .06 * pop); g.translate(-(u.x + W / 2), -(y0 + H / 2)); // la ventana entra EN el golpe
    tarjeta(c, u.x, y0, W, H, { fill: E.mixc(C.bg, "#000000", .35), r: 22 }); [C.alerta, C.acento2, C.ok].forEach(function (cc, i) { E.circle(u.x + 36 + i * 30, y0 + 38, 9, cc); }); E.text(p.titulo || p.lenguaje || "código", u.x + W - 28, y0 + 46, 28, C.muted, { mono: true, align: "right", width: 520 });
    var cps = p.velocidad || (p.inicio != null ? Math.max(30, ls.join("\n").length / Math.max(1.2, (c.sc.end - c.sc.start) * .6)) : (p.resaltar || []).length ? Math.max(34, ls.join(" ").length / Math.max(.8, (B(c, 1) - .6) - t0)) : 34), total = ls.join("\n").length, n = Math.max(0, Math.floor((c.t - t0) * cps)), cnt = 0, kw = /^(const|let|var|function|return|if|else|for|while|import|from|def|class|async|await|SELECT|FROM|WHERE|INSERT|UPDATE|git|push|fetch|true|false|null|new)$/;
    ls.forEach(function (l, i) {
      var y = y0 + 106 + i * (size + 16), take = Math.max(0, Math.min(l.length, n - cnt)); cnt += l.length + 1; var tb = (p.resaltar || []).indexOf(i), hl = tb >= 0 ? E.sat((c.t - (B(c, tb + 1) - .05)) / .3) : 0;
      if (hl > 0) E.rect(u.x + 12, y - size + 2, (W - 24) * hl, size + 12, E.rgba(C.acento, .18), null, 8);
      E.text(String(i + 1), u.x + 56, y, size - 8, C.dim, { mono: true, align: "right", width: 60 });
      var x = u.x + 80; g.font = E.font(size, 400, "mono"); var toks = l.slice(0, take).match(/(\/\/.*|#.*|"[^"]*"?|'[^']*'?|\w+|\s+|[^\w\s])/g) || [];
      toks.forEach(function (tk) { var color = /^(\/\/|#)/.test(tk) ? C.dim : /^["']/.test(tk) ? C.ok : /^\d/.test(tk) ? C.acento2 : kw.test(tk) ? C.acento : C.ink; g.textAlign = "left"; g.fillStyle = color; g.fillText(tk, x, y); x += g.measureText(tk).width; });
      if (take < l.length && n >= cnt - l.length - 1 && n < cnt) { if (Math.floor(c.t * 3) % 2 === 0) E.rect(x + 2, y - size + 4, cw * .7, size, C.acento, null, 2); }
    });
    g.restore();
  }
};

/* 14b. captura REAL del laboratorio (cuadros del juego corriendo) con marco de pantalla o consola, a tiempo con la voz; con `codigo` muestra debajo el código real del paso */
function capturaLay(p, u, E) {
  var cl = E.clip(p.clip), asp = cl ? cl.w / cl.h : 4 / 3, cod = p.codigo && p.codigo.lineas && p.codigo.lineas.length ? Math.min(5, p.codigo.lineas.length) : 0, head = 64, pad = 20, ch = cod ? 34 + cod * 42 : 0, gap = cod ? 16 : 0;
  var disp = u.h - head - pad * 2 - ch - gap, fw = Math.min(u.w - pad * 2, disp * asp), fh = fw / asp, w = fw + pad * 2, h = head + fh + pad * 2 + ch + gap, x = u.x + (u.w - w) / 2, y = u.y + (u.h - h) / 2;
  return { x: x, y: y, w: w, h: h, fx: x + pad, fy: y + head + pad * .5, fw: fw, fh: fh, cy: y + head + pad * .5 + fh + gap, ch: ch, cod: cod, head: head };
}
V["captura"] = {
  alto: function (p, u, E) { var L = capturaLay(p, u, E); return L.h + 40; },
  foco: function (p, u) { return { x: u.x + u.w / 2, y: u.y + u.h * .4 }; },
  dibujar: function (c) {
    var E = c.E, g = c.g, C = c.C, u = c.uso, p = c.p, cl = E.clip(p.clip), L = capturaLay(p, u, E), t0 = B(c, 0), consola = p.marco === "consola";
    var pop = E.ease((c.t - (c.sc.start + .05)) / .3); g.save(); g.globalAlpha *= pop; var cx = L.x + L.w / 2, cy = L.y + L.h / 2; g.translate(cx, cy); g.scale(.96 + .04 * pop, .96 + .04 * pop); g.translate(-cx, -cy);
    E.rect(L.x, L.y, L.w, L.h, E.mixc(C.bg, "#000000", .4), E.rgba(C.acento, .5), 26, 3);
    [C.alerta, C.acento2, C.ok].forEach(function (cc, i) { E.circle(L.x + 38 + i * 30, L.y + 34, 9, cc); });
    var rec = Math.floor(c.t * 1.6) % 2 === 0; E.circle(L.x + L.w - 40, L.y + 34, 8, rec ? C.alerta : E.rgba(C.alerta, .25));
    E.text(consola ? "$ node juego.js" : String(p.leyenda || "CAPTURA REAL").toUpperCase(), L.x + L.w - 62, L.y + 43, 26, C.muted, { mono: true, align: "right", width: L.w - 200 });
    if (cl && cl.imgs && cl.imgs.length) {
      var desde = Math.max(0, Number(p.desde) || 0), hasta = Math.min(cl.segundos, Number(p.hasta) || cl.segundos), len = Math.max(.5, hasta - desde), tt = Math.max(0, c.t - c.sc.start - .1), pos = desde + (tt % len);
      var im = cl.imgs[Math.min(cl.imgs.length - 1, Math.floor(pos * cl.fps))];
      g.save(); g.beginPath(); g.roundRect(L.fx, L.fy, L.fw, L.fh, 12); g.clip();
      if (im && im.complete && im.naturalWidth) g.drawImage(im, L.fx, L.fy, L.fw, L.fh); else { g.fillStyle = "#000"; g.fillRect(L.fx, L.fy, L.fw, L.fh); }
      g.globalAlpha = .07; g.fillStyle = "#000"; for (var yy = L.fy; yy < L.fy + L.fh; yy += 4) g.fillRect(L.fx, yy, L.fw, 2); g.restore();
      E.rect(L.fx, L.fy, L.fw, L.fh, null, E.rgba(C.acento, .55), 12, 2);
    } else E.text("sin captura", L.fx + L.fw / 2, L.fy + L.fh / 2, 34, C.muted, { align: "center", width: L.fw });
    if (L.cod) {
      var ls = p.codigo.lineas.slice(0, 5), mx = Math.max.apply(null, ls.map(function (l) { return l.length; })), size = Math.max(22, Math.min(32, Math.floor((L.w - 70) / (mx * .6))));
      E.rect(L.x + 14, L.cy, L.w - 28, L.ch, E.rgba(C.bg, .85), E.rgba(C.linea, .9), 16, 2);
      E.text(String(p.codigo.titulo || "código").toUpperCase(), L.x + L.w - 34, L.cy + 30, 26, C.dim, { mono: true, align: "right", width: L.w - 80 });
      var lit = E.sat((c.t - (t0 - .05)) / .3); g.font = E.font(size, 400, "mono");
      ls.forEach(function (l, i) { var y = L.cy + 60 + i * 42; if (lit > 0 && (p.codigo.resaltar || []).indexOf(i) >= 0) E.rect(L.x + 22, y - size + 2, (L.w - 44) * lit, size + 12, E.rgba(C.acento, .2), null, 8);
        g.textAlign = "left"; g.fillStyle = /^\s*\/\//.test(l) ? C.dim : C.ink; g.font = E.font(size, 400, "mono"); g.fillText(l, L.x + 34, y); });
    }
    g.restore();
  }
};

/* 14c. imagen o clip GENERADO CON IA (Higgsfield por terminal): marco propio sobre un fondo desenfocado de la misma toma. La imagen fija se mueve como cámara suave (Ken Burns);
   el clip (cuadros a 15 por segundo, mezclados entre sí) corre desde el inicio de la escena y, si es más corto, se queda en el último cuadro con la cámara siguiendo. Rótulo «GENERADO CON IA» siempre visible (la persona que mira lo ve, no solo la ficha). */
function generadoLay(p, u0, E) {
  var u = { x: u0.x, y: u0.y + 40, w: u0.w, h: u0.h - 40 };   // aire bajo el titular (en «completa» el titular termina casi donde empieza el área de uso)
  var cl = E.clip(p.recurso), asp = cl && cl.w && cl.h ? cl.w / cl.h : 9 / 16, pad = 14, head = 58, fh = u.h - head - pad * 2, fw = fh * asp;
  if (fw > u.w - pad * 2) { fw = u.w - pad * 2; fh = fw / asp; }
  var w = fw + pad * 2, h = fh + head + pad * 2, x = u.x + (u.w - w) / 2, y = u.y + (u.h - h) / 2;
  return { x: x, y: y, w: w, h: h, fx: x + pad, fy: y + head + pad * .4, fw: fw, fh: fh };
}
V["generado"] = {
  alto: function (p, u) { return u.h; },
  foco: function (p, u) { return { x: u.x + u.w / 2, y: u.y + u.h * .45 }; },
  dibujar: function (c) {
    var E = c.E, g = c.g, C = c.C, u = c.uso, p = c.p, cl = E.clip(p.recurso), L = generadoLay(p, u, E), imgs = cl && cl.imgs ? cl.imgs : [], n = imgs.length, bx = c.box;
    var dur = Math.max(1, c.sc.end - c.sc.start), tt = Math.max(0, c.t - c.sc.start - .1), k = Math.min(1, tt / dur), pos = n > 1 ? tt * cl.fps : 0, i0 = Math.min(n - 1, Math.floor(pos)), fr = n > 1 && i0 < n - 1 ? pos - i0 : 0;
    var im0 = imgs[i0], im1 = fr > 0 ? imgs[i0 + 1] : null, ok = function (im) { return im && im.complete && im.naturalWidth; };
    // fondo: la misma toma, cubriendo todo el plano y borrosa (se dibuja en miniatura y se estira: sin depender de filtros del navegador)
    if (ok(im0)) {
      var oc = E._gb || (E._gb = document.createElement("canvas")); oc.width = 36; oc.height = Math.max(8, Math.round(36 * bx.h / bx.w)); var og = oc.getContext("2d"), sc = Math.max(oc.width / im0.naturalWidth, oc.height / im0.naturalHeight);
      og.drawImage(im0, (oc.width - im0.naturalWidth * sc) / 2, (oc.height - im0.naturalHeight * sc) / 2, im0.naturalWidth * sc, im0.naturalHeight * sc);
      g.save(); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(oc, 0, 0, bx.w, bx.h); g.fillStyle = E.rgba(C.bg, .58); g.fillRect(0, 0, bx.w, bx.h);
      var ed = g.createLinearGradient(0, 0, 0, bx.h); ed.addColorStop(0, E.rgba(C.bg, .85)); ed.addColorStop(.1, E.rgba(C.bg, 0)); ed.addColorStop(.82, E.rgba(C.bg, 0)); ed.addColorStop(1, E.rgba(C.bg, 1)); g.fillStyle = ed; g.fillRect(0, 0, bx.w, bx.h); g.restore();   // los bordes del fondo se funden con el plano: sin cortes duros
    }
    var pop = E.ease((c.t - (c.sc.start + .05)) / .3), tb = c.G && c.G.length ? c.G[0] : c.sc.start + 1; g.save(); g.globalAlpha *= pop; var cx = L.x + L.w / 2, cy = L.y + L.h / 2; g.translate(cx, cy); g.scale(.96 + .04 * pop, .96 + .04 * pop); g.translate(-cx, -cy);
    g.save(); g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = 40; g.shadowOffsetY = 18; E.rect(L.x, L.y, L.w, L.h, E.mixc(C.bg, "#000000", .45), null, 26); g.restore();
    E.rect(L.x, L.y, L.w, L.h, null, E.rgba(C.acento, .55), 26, 3);
    [C.alerta, C.acento2, C.ok].forEach(function (cc, i) { E.circle(L.x + 38 + i * 30, L.y + 32, 9, cc); });
    E.text("GENERADO CON IA", L.x + L.w - 30, L.y + 42, 26, C.muted, { mono: true, align: "right", width: L.w - 190 });
    if (ok(im0)) {
      var zmax = n > 1 ? .04 : .1, z = 1 + zmax * E.io(k) + .02 * (E.punch(c.t, tb, .1) - 1) * 4, sx = E.hash(c.sc.start * 7.3) < .5 ? -1 : 1, sy = E.hash(c.sc.start * 3.1) < .5 ? -1 : 1, ex = (z - 1) * L.fw / 2;
      g.save(); g.beginPath(); g.roundRect(L.fx, L.fy, L.fw, L.fh, 14); g.clip(); g.translate(L.fx + L.fw / 2 + sx * ex * .8, L.fy + L.fh / 2 + sy * ex * .5); g.scale(z, z);
      g.drawImage(im0, -L.fw / 2, -L.fh / 2, L.fw, L.fh); if (ok(im1)) { g.globalAlpha *= fr; g.drawImage(im1, -L.fw / 2, -L.fh / 2, L.fw, L.fh); }
      g.restore();
      E.rect(L.fx, L.fy, L.fw, L.fh, null, E.rgba(C.acento, .5), 14, 2);
    } else E.text("sin imagen", L.fx + L.fw / 2, L.fy + L.fh / 2, 34, C.muted, { align: "center", width: L.fw });
    g.restore();
  }
};

/* 15. dato grande: una cifra con unidad que cuenta hasta su valor */
V["dato"] = {
  dibujar: function (c) {
    // la cifra cuenta desde que entra el plano hasta ~80 % en el tiempo de la frase, y remata en el golpe: el gancho nunca queda congelado
    var E = c.E, g = c.g, C = c.C, u = c.uso, p = c.p, tb = B(c, 0), pre = E.sat((c.u - .25) / Math.max(.8, tb - c.sc.start - .45)), hit = E.ease((c.t - (tb - .03)) / .4), val = (p.valor || 0) * (.8 * E.io(pre) + .2 * hit), dec = p.decimales || 0, cx = u.x + u.w / 2, cy = u.y + u.h / 2 - 30;
    for (var i = 0; i < 3; i++) { var R = 250 + i * 70, a = c.t * (.5 + i * .2) + i * 2; g.save(); g.strokeStyle = E.rgba(C.acento, .22 - i * .05); g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, R, 0, tau); g.stroke(); E.circle(cx + R * Math.cos(a), cy + R * Math.sin(a), 8 + i * 2, i === 1 ? C.acento2 : C.acento); g.restore(); }
    var s = p.fijo !== undefined ? String(p.fijo) : (p.prefijo || "") + fmt(val, dec) + (p.sufijo || ""), kk = E.punch(c.t, tb, .1); g.save(); g.translate(cx, cy + 40); g.scale(kk, kk); E.glow(E.rgba(C.acento, .5), 34, function () { E.text(s, 0, 0, 200, C.acento, { heavy: true, fam: "titulo", align: "center", width: u.w - 70 }); }); g.restore();
    E.text(p.unidad || "", cx, cy + 112, 44, C.ink, { heavy: true, align: "center", width: u.w - 80 });
    var ls = E.wrap(p.etiqueta || "", u.w - 120, 32, 400), ap = E.ease((c.u - .5) / .5); g.save(); g.globalAlpha = ap; ls.slice(0, 3).forEach(function (l, i) { E.text(l, cx, cy + 180 + i * 42, 32, C.muted, { align: "center", width: u.w - 100 }); }); g.restore();
  },
  foco: function (p, u) { return { x: u.x + u.w / 2, y: u.y + u.h / 2 }; }
};

root.V = V;
})(window);
