/*
 * Pradera · formatos del lote 2 del catálogo de video: gráfico de barras, gráfico de línea, carrera de barras, cuadrícula bento,
 * problema-solución, testimonio y lanzamiento. Se registran en PV.formatos igual que los del lote 1 (pradera-formatos.js) y se dibujan
 * SOLO con los tokens del estilo y la zona segura: sirven con cualquier piel y en los 4 aspectos.
 *
 *   PV.formatos[id](g, datos, S, L, len, ctx) → { draw(g, t), ev: [{ at, kind, gain? }] }
 *
 * Los datos de los gráficos entran por el guion como arreglos paralelos (`etiquetas` y `valores`); la validación (largos iguales, números
 * finitos) vive en src/runner/guion.ts. Todo es función pura de t: sin azar ni reloj, dos renders salen iguales.
 */
(function (root) {
  "use strict";
  var PV = root.PraderaVideo;
  if (!PV || !PV.formatos || !PV.fmt || PV.graficos) return;
  PV.graficos = true;
  var F = PV.formatos, H = PV.fmt, A = PV.anim, ease = PV.ease, clamp = PV.clamp, lerp = PV.lerp;
  var inset = H.inset, EV = H.EV, tk = H.tk, sobre = H.sobre, shadowOf = H.shadowOf, check = H.check, cover = H.cover;

  // ---------------------------------------------------------------- utilidades
  function fmt(v, dec, pre, uni) { return (pre || "") + PV.text.number(v, dec) + (uni ? " " + uni : ""); }
  function titulo(g, S, sg, texto, frac) {
    if (!texto) return { h: 0, words: [], size: 0 };
    return S.flujo(g, texto, { maxW: sg.w, maxH: sg.h * (frac || 0.2), max: 84, min: 38, role: "sans", weight: 700, lh: 1.12, upper: false, align: "left" });
  }
  function dibujaTitulo(g, S, sg, lay, t) {
    if (!lay.h) return;
    A.aplicar(g, A.entrada("deslizar", t / 0.4, { dir: "abajo", dist: 40 }), { x: sg.x, y: sg.y, w: sg.w, h: lay.h }, function () {
      lay.words.forEach(function (w) { S.txt(g, w.t, { x: sg.x + w.x, y: sg.y + w.y, size: lay.size, role: "sans", weight: 700, color: S.color("texto") }); });
    });
  }
  function pie(g, S, sg, texto, t, t0) {
    if (texto) S.txt(g, texto, { x: sg.x + sg.w / 2, y: sg.y + sg.h - 8, size: 34, role: "sans", weight: 500, align: "center", color: S.color("texto", 0.72), maxW: sg.w, alpha: clamp((t - (t0 || 0.8)) / 0.5), upper: false });
  }
  /** Texto centrado en cx que nunca se sale de [xmin, xmax] (mide primero el ancho que tendrá tras el ajuste a maxW). */
  function centrado(g, S, str, cx, y, o, xmin, xmax) {
    var w = Math.min(S.medir(g, str, o.size, o.role || "sans", o.weight), o.maxW || 1e9);
    return S.txt(g, str, Object.assign({}, o, { x: clamp(cx, xmin + w / 2, xmax - w / 2), y: y, align: "center" }));
  }
  function rect(g, S, r, fill, radio) {
    if (r.w < 2 || r.h < 2) return;
    S.caja(g, r, { fill: fill, radio: Math.min(radio === undefined ? S.caja.radio : radio, r.w / 2, r.h / 2, 28) });
  }
  function rejilla(g, S, x, y, w, h, n) {
    g.save(); g.fillStyle = S.color("texto", 0.13);
    for (var i = 0; i <= n; i++) g.fillRect(x, y + h * i / n - 1.5, w, 3);
    g.restore();
  }
  var COLS = ["acento", "acento2", "texto-55", "texto-34"];
  function colSerie(S, i) { var c = COLS[i % COLS.length]; return c.indexOf("texto-") === 0 ? S.color("texto", Number(c.slice(6)) / 100) : S.color(c); }

  // ---------------------------------------------------------------- gráfico de barras
  F["grafico-barras"] = function (g, d, S, L, len) {
    var sg = inset(L.seguro, 0.96), E = EV(), k = tk(len, 5), et = (d.etiquetas || []).slice(0, 8), vals = (d.valores || []).map(Number), n = Math.min(et.length, vals.length);
    vals = vals.slice(0, n); et = et.slice(0, n);
    var dec = clamp(d.decimales | 0, 0, 4), pre = d.prefijo || "", uni = d.unidad || "", tit = titulo(g, S, sg, d.titulo, 0.2), titH = tit.h ? tit.h + 34 : 0, pieH = d.fuente ? 60 : 0;
    var area = { x: sg.x, y: sg.y + titH, w: sg.w, h: sg.h - titH - pieH }, maxV = Math.max.apply(null, vals.concat([1e-9]));
    var hi = d.resalta ? clamp((d.resalta | 0) - 1, 0, n - 1) : vals.indexOf(Math.max.apply(null, vals));
    var horiz = d.orientacion === "horizontal" || (d.orientacion !== "vertical" && L.aspecto !== "16:9" && n > 5);
    var t0 = 0.4, stg = Math.min(0.14, (len * 0.4) / Math.max(1, n)) * (len < 3.5 ? 0.8 : 1), dur = Math.min(0.75, len * 0.22);
    E.add(0.05, "entrada", 0.7); vals.slice(0, 8).forEach(function (v, i) { E.add(t0 + i * stg + dur * 0.8, "tick", 0.5); }); E.add(t0 + (n - 1) * stg + dur + 0.05, "impacto", 0.9);
    var pl, cw, bw, lw, vW, rh;
    if (!horiz) {
      pl = { x: area.x, y: area.y + 80, w: area.w, h: area.h - 80 - 76 }; cw = pl.w / n; bw = Math.min(230, cw * 0.62);
    } else {
      var lblSize = 38; lw = 0; et.forEach(function (e) { lw = Math.max(lw, S.medir(g, e, lblSize, "sans", 600)); });
      lw = Math.min(area.w * 0.36, lw + 10); vW = S.medir(g, fmt(maxV, dec, pre, uni), 44, "display") + 24;
      rh = Math.min(150, area.h / n); pl = { x: area.x, y: area.y + Math.max(0, (area.h - rh * n) / 2), w: area.w, h: rh * n };
    }
    return {
      ev: E.l,
      draw: function (g, t) {
        dibujaTitulo(g, S, sg, tit, t);
        if (!horiz) {
          rejilla(g, S, pl.x, pl.y, pl.w, pl.h, 4);
          for (var i = 0; i < n; i++) {
            var bp = ease.outCubic(clamp((t - t0 - i * stg) / dur)), x = pl.x + i * cw + (cw - bw) / 2, h = pl.h * vals[i] / maxV * bp, col = i === hi ? S.color("acento") : S.color("texto", 0.3);
            if (h >= 6) rect(g, S, { x: x, y: pl.y + pl.h - h, w: bw, h: h }, col, 18);
            if (bp > 0.02) centrado(g, S, fmt(vals[i] * bp, dec, pre, uni), x + bw / 2, pl.y + pl.h - h - 20, { size: 50, role: "display", color: S.color("texto"), maxW: cw * 1.1, min: 20, alpha: clamp(bp * 2), upper: false }, sg.x, sg.x + sg.w);
            centrado(g, S, et[i], pl.x + i * cw + cw / 2, pl.y + pl.h + 54, { size: 38, role: "sans", weight: 600, color: S.color("texto", 0.9), maxW: cw - 8, min: 18, alpha: clamp(bp * 3), upper: false }, sg.x, sg.x + sg.w);
          }
          g.fillStyle = S.color("texto", 0.55); g.fillRect(pl.x, pl.y + pl.h - 2, pl.w, 5);
        } else {
          var bx = pl.x + lw + 16, bmax = pl.w - lw - 16 - vW;
          for (var j = 0; j < n; j++) {
            var p = ease.outCubic(clamp((t - t0 - j * stg) / dur)), y = pl.y + j * rh, bh = rh * 0.6, bl = bmax * vals[j] / maxV * p, c2 = j === hi ? S.color("acento") : S.color("texto", 0.3);
            S.txt(g, et[j], { x: pl.x, y: y + rh / 2 + 13, size: 38, role: "sans", weight: 600, color: S.color("texto", 0.92), maxW: lw, min: 18, alpha: clamp(p * 3), upper: false });
            if (bl >= 6) rect(g, S, { x: bx, y: y + (rh - bh) / 2, w: bl, h: bh }, c2, 14);
            if (p > 0.02) S.txt(g, fmt(vals[j] * p, dec, pre, uni), { x: bx + bl + 14, y: y + rh / 2 + 16, size: 44, role: "display", color: S.color("texto"), maxW: vW - 8, min: 20, alpha: clamp(p * 2), upper: false });
          }
          g.fillStyle = S.color("texto", 0.55); g.fillRect(bx - 3, pl.y, 5, pl.h);
        }
        pie(g, S, sg, d.fuente, t, t0 + n * stg + 0.3);
      },
    };
  };

  // ---------------------------------------------------------------- gráfico de línea
  F["grafico-linea"] = function (g, d, S, L, len) {
    var sg = inset(L.seguro, 0.96), E = EV(), et = (d.etiquetas || []).slice(0, 12), vals = (d.valores || []).map(Number), n = Math.min(et.length, vals.length);
    vals = vals.slice(0, n); et = et.slice(0, n);
    var dec = clamp(d.decimales | 0, 0, 4), pre = d.prefijo || "", uni = d.unidad || "", tit = titulo(g, S, sg, d.titulo, 0.2), titH = tit.h ? tit.h + 30 : 0, pieH = d.fuente ? 60 : 0;
    var area = { x: sg.x, y: sg.y + titH, w: sg.w, h: sg.h - titH - pieH }, pl = { x: area.x + 56, y: area.y + 100, w: area.w - 112, h: area.h - 100 - 90 };
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), rg = (mx - mn) || Math.max(1, Math.abs(mx) * 0.2), lo = mn - rg * 0.18, hi = mx + rg * 0.18;
    var xs = vals.map(function (v, i) { return pl.x + (n > 1 ? pl.w * i / (n - 1) : pl.w / 2); }), ys = vals.map(function (v) { return pl.y + pl.h * (1 - (v - lo) / (hi - lo)); });
    var iMax = vals.indexOf(mx), iFin = d.resalta ? clamp((d.resalta | 0) - 1, 0, n - 1) : n - 1, conArea = d.area !== false && d.area !== "false";
    var t0 = 0.4, dl = clamp(len * 0.55, 1.2, 3.2), step = Math.max(1, Math.ceil(n / (L.aspecto === "16:9" ? 8 : 5))), mostrar = [];
    for (var i = 0; i < n; i += step) mostrar.push(i);
    if (mostrar[mostrar.length - 1] !== n - 1 && n - 1 - mostrar[mostrar.length - 1] >= step * 0.8) mostrar.push(n - 1);
    E.add(0.05, "entrada", 0.7); for (var q = 0; q < Math.min(n, 8); q++) E.add(t0 + dl * q / Math.max(1, n - 1), "tick", 0.4); E.add(t0 + dl + 0.05, "impacto", 0.9);
    function etiquetaValor(g, t, idx, pf) {
      var p = clamp((pf - idx + 0.2) / 0.2), txt = fmt(vals[idx], dec, pre, uni);
      if (p <= 0) return;
      centrado(g, S, txt, xs[idx], ys[idx] - 36, { size: 54, role: "display", color: S.color("texto"), maxW: pl.w * 0.5, min: 24, alpha: clamp(p * 2), upper: false }, sg.x, sg.x + sg.w);
    }
    return {
      ev: E.l,
      draw: function (g, t) {
        dibujaTitulo(g, S, sg, tit, t);
        rejilla(g, S, pl.x, pl.y, pl.w, pl.h, 4);
        var prog = ease.inOut(clamp((t - t0) / dl)), pf = prog * (n - 1), full = Math.floor(pf), fr = pf - full;
        var px = xs.slice(0, full + 1), py = ys.slice(0, full + 1);
        if (full < n - 1) { px.push(lerp(xs[full], xs[full + 1], fr)); py.push(lerp(ys[full], ys[full + 1], fr)); }
        if (px.length > 1) {
          if (conArea) { g.save(); g.beginPath(); g.moveTo(px[0], pl.y + pl.h); px.forEach(function (x, j) { g.lineTo(x, py[j]); }); g.lineTo(px[px.length - 1], pl.y + pl.h); g.closePath(); g.fillStyle = S.color("acento", 0.2); g.fill(); g.restore(); }
          g.save(); g.lineWidth = 13; g.lineJoin = "round"; g.lineCap = "round"; g.strokeStyle = S.color("acento"); g.beginPath(); px.forEach(function (x, j) { if (j) g.lineTo(x, py[j]); else g.moveTo(x, py[j]); }); g.stroke(); g.restore();
        }
        for (var j = 0; j < n; j++) {
          var p = ease.outBack(clamp((pf - j + 0.3) / 0.3)); if (p <= 0.01) continue;
          var r = (j === iFin || j === iMax ? 20 : 13) * Math.max(0.0001, p);
          g.beginPath(); g.arc(xs[j], ys[j], r, 0, Math.PI * 2); g.fillStyle = S.color("fondo"); g.fill(); g.lineWidth = 8; g.strokeStyle = S.color("acento"); g.stroke();
        }
        etiquetaValor(g, t, iFin, pf); if (iMax !== iFin) etiquetaValor(g, t, iMax, pf);
        g.fillStyle = S.color("texto", 0.55); g.fillRect(pl.x, pl.y + pl.h - 2, pl.w, 5);
        mostrar.forEach(function (j) { centrado(g, S, et[j], xs[j], pl.y + pl.h + 56, { size: 36, role: "sans", weight: 600, color: S.color("texto", 0.9), maxW: Math.max(80, pl.w / Math.max(1, mostrar.length) * 0.95), min: 18, alpha: clamp((t - 0.3) / 0.4), upper: false }, sg.x, sg.x + sg.w); });
        pie(g, S, sg, d.fuente, t, t0 + dl);
      },
    };
  };

  // ---------------------------------------------------------------- carrera de barras
  F["carrera-barras"] = function (g, d, S, L, len) {
    var sg = inset(L.seguro, 0.96), E = EV(), per = (d.periodos || []).slice(0, 12), np = per.length;
    var ser = (d.series || []).slice(0, 8).map(function (s) { return { n: String(s.nombre), v: (s.valores || []).map(Number).slice(0, np) }; }), ns = ser.length;
    var dec = clamp(d.decimales | 0, 0, 4), pre = d.prefijo || "", uni = d.unidad || "", tit = titulo(g, S, sg, d.titulo, 0.18), titH = tit.h ? tit.h + 26 : 0, pieH = d.fuente ? 60 : 0, band = 130;
    var area = { x: sg.x, y: sg.y + titH, w: sg.w, h: sg.h - titH - pieH - band }, maxAll = 1e-9;
    ser.forEach(function (s) { s.v.forEach(function (v) { maxAll = Math.max(maxAll, v); }); });
    var rowH = Math.min(130, area.h / Math.max(1, ns)), lw = 0;
    ser.forEach(function (s) { lw = Math.max(lw, S.medir(g, s.n, 38, "sans", 700)); });
    lw = Math.min(area.w * 0.34, lw + 10); var vW = S.medir(g, fmt(maxAll, dec, pre, uni), 42, "display") + 24, bx = area.x + lw + 16, bmax = area.w - lw - 16 - vW;
    var top = area.y + Math.max(0, (area.h - rowH * ns) / 2), tS = 0.5, tE = Math.max(tS + 1.4, len - 0.9), eps = maxAll * 0.025;
    function pos(t) { return np > 1 ? ease.inOut(clamp((t - tS) / (tE - tS))) * (np - 1) : 0; }
    function valAt(s, ps) { var i = Math.min(Math.floor(ps), np - 1), f = ps - i; return lerp(s.v[i] === undefined ? 0 : s.v[i], s.v[Math.min(i + 1, np - 1)] === undefined ? 0 : s.v[Math.min(i + 1, np - 1)], ease.inOut(f)); }
    E.add(0.05, "entrada", 0.7); for (var q = 1; q < np && q < 9; q++) E.add(tS + (tE - tS) * q / (np - 1), "tick", 0.35); E.add(tE + 0.05, "impacto", 0.9);
    return {
      ev: E.l,
      draw: function (g, t) {
        dibujaTitulo(g, S, sg, tit, t);
        var ps = pos(t), vs = ser.map(function (s) { return valAt(s, ps); }), ap = clamp(t / 0.5);
        vs.forEach(function (v, i) {
          var rank = 0; vs.forEach(function (w, j) { if (j !== i) rank += 1 / (1 + Math.exp(-(w - v) / eps)); });
          var y = top + rank * rowH, bh = rowH * 0.64, bl = bmax * v / maxAll;
          S.txt(g, ser[i].n, { x: area.x, y: y + rowH / 2 + 13, size: 38, role: "sans", weight: 700, color: S.color("texto"), maxW: lw, min: 18, alpha: ap, upper: false });
          rect(g, S, { x: bx, y: y + (rowH - bh) / 2, w: Math.max(0, bl), h: bh }, colSerie(S, i), 14);
          S.txt(g, fmt(v, dec, pre, uni), { x: bx + Math.max(0, bl) + 14, y: y + rowH / 2 + 15, size: 42, role: "display", color: S.color("texto"), maxW: vW - 8, min: 18, alpha: ap, upper: false });
        });
        g.fillStyle = S.color("texto", 0.5); g.fillRect(bx - 3, top, 5, rowH * ns);
        var by = sg.y + sg.h - pieH - band, pi = clamp(Math.round(ps), 0, np - 1);
        S.txt(g, per[pi] || "", { x: sg.x + sg.w, y: by + band * 0.78, size: 104, role: "display", align: "right", color: S.color("texto"), maxW: sg.w * 0.6, min: 40, upper: false, alpha: ap });
        g.fillStyle = S.color("tenue"); g.fillRect(sg.x, by + band * 0.9, sg.w * 0.34, 12); g.fillStyle = S.color("acento"); g.fillRect(sg.x, by + band * 0.9, sg.w * 0.34 * (np > 1 ? ps / (np - 1) : 1), 12);
        pie(g, S, sg, d.fuente, t, tE);
      },
    };
  };

  // ---------------------------------------------------------------- cuadrícula bento
  var BENTO = {
    alto: { 3: [[0, 0, 1, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]], 4: [[0, 0, 1, 0.4], [0, 0.4, 0.5, 0.3], [0.5, 0.4, 0.5, 0.3], [0, 0.7, 1, 0.3]], 5: [[0, 0, 0.6, 0.34], [0.6, 0, 0.4, 0.34], [0, 0.34, 0.4, 0.3], [0.4, 0.34, 0.6, 0.3], [0, 0.64, 1, 0.36]], 6: [[0, 0, 1, 0.28], [0, 0.28, 0.5, 0.24], [0.5, 0.28, 0.5, 0.24], [0, 0.52, 0.5, 0.24], [0.5, 0.52, 0.5, 0.24], [0, 0.76, 1, 0.24]] },
    ancho: { 3: [[0, 0, 0.5, 1], [0.5, 0, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]], 4: [[0, 0, 0.5, 0.55], [0.5, 0, 0.5, 0.55], [0, 0.55, 0.4, 0.45], [0.4, 0.55, 0.6, 0.45]], 5: [[0, 0, 0.4, 1], [0.4, 0, 0.3, 0.5], [0.7, 0, 0.3, 0.5], [0.4, 0.5, 0.3, 0.5], [0.7, 0.5, 0.3, 0.5]], 6: [[0, 0, 0.4, 0.5], [0.4, 0, 0.3, 0.5], [0.7, 0, 0.3, 0.5], [0, 0.5, 0.3, 0.5], [0.3, 0.5, 0.3, 0.5], [0.6, 0.5, 0.4, 0.5]] },
  };
  F.bento = function (g, d, S, L, len) {
    var sg = inset(L.seguro, 0.97), E = EV(), k = tk(len, 5), cel = (d.celdas || []).slice(0, 6), n = Math.max(3, cel.length), tit = titulo(g, S, sg, d.titulo, 0.16), titH = tit.h ? tit.h + 28 : 0;
    var ga = { x: sg.x, y: sg.y + titH, w: sg.w, h: sg.h - titH }, gap = 22, tpl = (L.aspecto === "16:9" ? BENTO.ancho : BENTO.alto)[Math.min(6, n)], rad = Math.min(S.caja.radio, 36);
    var fills = ["acento", "tarjeta", "tarjeta", "acento2", "tarjeta", "tarjeta"];
    var cells = cel.map(function (c, i) {
      var u = tpl[i], r = { x: ga.x + u[0] * ga.w + (u[0] > 0 ? gap / 2 : 0), y: ga.y + u[1] * ga.h + (u[1] > 0 ? gap / 2 : 0), w: u[2] * ga.w - (u[0] > 0 ? gap / 2 : 0) - (u[0] + u[2] < 0.999 ? gap / 2 : 0), h: u[3] * ga.h - (u[1] > 0 ? gap / 2 : 0) - (u[1] + u[3] < 0.999 ? gap / 2 : 0) };
      var fk = fills[i % fills.length], ink = sobre(S, fk), pad = Math.min(34, r.w * 0.09), inner = { x: r.x + pad, y: r.y + pad * 0.9, w: r.w - pad * 2, h: r.h - pad * 1.8 };
      var hasV = c.valor !== undefined && c.valor !== "", hasX = !!c.texto, f = clamp(Math.min(r.w, r.h) / 420, 0.55, 1.25);
      var lt = S.flujo(g, c.titulo || "", { maxW: inner.w, maxH: inner.h * (hasV ? 0.3 : 0.42), max: 54 * f + 10, min: 26, role: "sans", weight: 700, lh: 1.12, upper: false, align: "left" });
      var lv = hasV ? S.flujo(g, String(c.valor), { maxW: inner.w, maxH: inner.h * (hasX ? 0.44 : 0.62), max: 190 * f, min: 40, role: "display", lh: 1.0, upper: false, align: "left" }) : null;
      var lx = hasX ? S.flujo(g, c.texto, { maxW: inner.w, maxH: inner.h * 0.34, max: 40 * f + 8, min: 24, role: "sans", weight: 500, lh: 1.18, upper: false, align: "left" }) : null;
      var tot = lt.h + (lv ? lv.h + 8 : 0) + (lx ? lx.h + 10 : 0);
      return { r: r, fk: fk, ink: ink, inner: inner, lt: lt, lv: lv, lx: lx, oy: inner.y + Math.max(0, (inner.h - tot) / 2) };
    });
    var stg = Math.min(0.16, (len * 0.4) / Math.max(1, cells.length)), t0 = 0.12;
    E.add(0.02, "entrada", 0.7); cells.forEach(function (c, i) { E.add(t0 + i * stg, "palabra", 0.55); });
    return {
      ev: E.l,
      draw: function (g, t) {
        dibujaTitulo(g, S, sg, tit, t);
        cells.forEach(function (c, i) {
          var p = (t - t0 - i * stg) / 0.4;
          A.aplicar(g, A.entrada("pop", p, { de: 0.8 }), c.r, function () {
            S.caja(g, c.r, { fill: S.color(c.fk), radio: rad });
            var y = c.oy, x = c.inner.x;
            c.lt.words.forEach(function (w) { S.txt(g, w.t, { x: x + w.x, y: y + w.y, size: c.lt.size, role: "sans", weight: 700, color: c.ink }); });
            y += c.lt.h + 8;
            if (c.lv) { c.lv.words.forEach(function (w) { S.txt(g, w.t, { x: x + w.x, y: y + w.y, size: c.lv.size, role: "display", color: c.ink }); }); y += c.lv.h + 10; }
            if (c.lx) c.lx.words.forEach(function (w) { S.txt(g, w.t, { x: x + w.x, y: y + w.y, size: c.lx.size, role: "sans", weight: 500, color: c.ink }); });
          });
        });
      },
    };
  };

  // ---------------------------------------------------------------- problema → solución
  function cruz(g, cx, cy, r, color) { g.save(); g.strokeStyle = color; g.lineWidth = Math.max(5, r * 0.3); g.lineCap = "round"; g.beginPath(); g.moveTo(cx - r * 0.4, cy - r * 0.4); g.lineTo(cx + r * 0.4, cy + r * 0.4); g.moveTo(cx + r * 0.4, cy - r * 0.4); g.lineTo(cx - r * 0.4, cy + r * 0.4); g.stroke(); g.restore(); }
  F["problema-solucion"] = function (g, d, S, L, len) {
    var sg = inset(L.seguro, 0.98), E = EV(), panel = { x: sg.x, y: sg.y, w: sg.w, h: sg.h }, rad = Math.min(S.caja.radio, 44), k = tk(len, 7), t0 = len * 0.44, t1 = t0 + 0.6 * k;
    var etiq = [d.etiquetaProblema || "Problema", d.etiquetaSolucion || "Solución"], pad = 44, textos = [d.problema, d.solucion];
    var states = textos.map(function (tx, idx) {
      var fk = idx ? "acento" : "tarjeta", prueba = idx && d.prueba ? S.flujo(g, d.prueba, { maxW: panel.w - pad * 4, maxH: 110, max: 46, min: 28, role: "sans", weight: 700, lh: 1.12, align: "left", upper: false }) : null;
      var top = panel.y + 170, bot = panel.y + panel.h - pad - (prueba ? prueba.h + 80 : 0), inner = { x: panel.x + pad, y: top, w: panel.w - pad * 2, h: bot - top };
      var lay = S.flujo(g, tx, { maxW: inner.w, maxH: inner.h, max: 170, min: 44, role: "display", lh: 1.06, align: "left", upper: false });
      return { fk: fk, ink: sobre(S, fk), lay: lay, inner: inner, prueba: prueba, oy: inner.y + Math.max(0, (inner.h - lay.h) / 2) };
    });
    E.add(0.05, "entrada", 0.8); E.add(0.35, "impacto", 0.6); E.add(t0, "transicion", 1); E.add(t1, "impacto", 0.9); E.add(t1 + 0.3, "cierre", 0.9);
    function paint(g, s, idx, t) {
      S.caja(g, panel, { fill: S.color(s.fk), radio: rad });
      var lab = String(etiq[idx]), pw = S.medir(g, lab.toUpperCase(), 50, "display") + 150, fillC = idx ? "fondo" : "acento2", ink = sobre(S, fillC);
      S.caja(g, { x: panel.x + pad, y: panel.y + pad, w: pw, h: 86 }, { fill: S.color(fillC), radio: Math.min(rad, 43), borde: S.caja.borde ? 4 : 0 });
      if (idx) check(g, panel.x + pad + 45, panel.y + pad + 43, 28, ink); else cruz(g, panel.x + pad + 45, panel.y + pad + 43, 28, ink);
      S.txt(g, lab, { x: panel.x + pad + 92, y: panel.y + pad + 60, size: 50, role: "display", upper: true, color: ink, maxW: panel.w - pad * 2 - 110 });
      var stg = 0.07, base = idx ? t1 - 0.1 : 0.15;
      s.lay.words.forEach(function (w, i) {
        var p = (t - base - i * stg) / 0.3, bb = { x: s.inner.x + w.x, y: s.oy + w.y - s.lay.size * 0.8, w: w.w, h: s.lay.size };
        A.aplicar(g, A.entrada(idx ? "pop" : "deslizar", idx ? p : p, { dir: "abajo", dist: 40, de: 0.7 }), bb, function () { S.txt(g, w.t, { x: s.inner.x + w.x, y: s.oy + w.y, size: s.lay.size, role: "display", color: s.ink }); });
      });
      if (s.prueba) {
        var rp = (t - t1 - 0.35) / 0.4, pw2 = Math.min(panel.w - pad * 2, s.prueba.w + 80), ph = s.prueba.h + 44, px = panel.x + (panel.w - pw2) / 2, py = panel.y + panel.h - pad - ph;
        A.aplicar(g, A.entrada("pop", rp, {}), { x: px, y: py, w: pw2, h: ph }, function () {
          S.caja(g, { x: px, y: py, w: pw2, h: ph }, { fill: S.color("fondo"), radio: Math.min(rad, ph / 2) });
          s.prueba.words.forEach(function (w) { S.txt(g, w.t, { x: px + (pw2 - s.prueba.w) / 2 + w.x, y: py + 22 + w.y, size: s.prueba.size, role: "sans", weight: 700, color: sobre(S, "fondo") }); });
        });
      }
    }
    return {
      ev: E.l,
      draw: function (g, t) {
        var sac = A.enfasis("sacudida", t - 0.3, { dur: 0.4, amp: 10 });
        A.aplicar(g, A.entrada("escala", t / 0.4, { de: 0.94 }), panel, function () {
          g.save(); g.translate(sac.dx || 0, 0); paint(g, states[0], 0, t); g.restore();
          var p = ease.inOut(clamp((t - t0) / (t1 - t0))), dx = panel.x + panel.w * (1 - p);
          if (p > 0) {
            g.save(); g.beginPath(); g.rect(dx, panel.y - 30, panel.w + 40, panel.h + 60); g.clip(); paint(g, states[1], 1, t); g.restore();
            if (p < 1) { g.fillStyle = S.color("texto"); g.fillRect(dx - 5, panel.y, 10, panel.h); }
          }
        });
      },
    };
  };

  // ---------------------------------------------------------------- testimonio
  function estrella(g, cx, cy, r, color) {
    g.beginPath(); for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g[i ? "lineTo" : "moveTo"](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    g.closePath(); g.fillStyle = color; g.fill();
  }
  F.testimonio = function (g, d, S, L, len, ctx) {
    var sg = inset(L.seguro, 0.96), E = EV(), wide = L.aspecto === "16:9", f = clamp(sg.h / 1000, 0.6, 1.15), img = d.imagen ? ctx.img(d.imagen) : null, est = clamp(d.estrellas | 0, 0, 5);
    var avR = 56 * f, authH = Math.max(avR * 2, 120 * f) + (est ? 40 * f : 0) + (d.resultado ? 40 * f + 92 * f : 0), qMark = 150 * f;
    var qr = { x: sg.x, y: sg.y + qMark * 0.7, w: sg.w, h: sg.h - authH - qMark * 0.7 - 60 * f };
    var q = S.flujo(g, d.cita, { maxW: qr.w, maxH: qr.h, max: (wide ? 108 : 120) * f + 20, min: 36, role: "display", lh: 1.16, align: "left", upper: false });
    var total = qMark * 0.7 + q.h + 60 * f + authH, top = sg.y + Math.max(0, (sg.h - total) / 2), qy = top + qMark * 0.7, ay = qy + q.h + 60 * f;
    var stg = Math.min(0.11, (len * 0.35) / Math.max(1, q.n)), t0 = 0.3, tA = t0 + q.n * stg + 0.25;
    E.add(0.02, "entrada", 0.7); E.add(t0, "palabra", 0.5); E.add(tA, "entrada", 0.8); if (d.resultado) E.add(tA + 0.5, "precio", 0.8); if (est) E.add(tA + 0.2, "brillo", 0.6);
    var ini = String(d.autor || "?").trim().charAt(0).toUpperCase();
    return {
      ev: E.l,
      draw: function (g, t) {
        A.aplicar(g, A.entrada("pop", t / 0.45, { de: 0.5 }), { x: sg.x, y: top, w: qMark, h: qMark }, function () { S.txt(g, "“", { x: sg.x, y: top + qMark * 1.4, size: qMark * 1.9, role: "display", color: S.color("acento"), upper: false, crit: false }); });
        S.registrar(g, sg.x, top, qMark * 0.6, qMark * 0.6, "“");
        q.words.forEach(function (w, i) {
          var p = (t - t0 - i * stg) / 0.3, bb = { x: sg.x + w.x, y: qy + w.y - q.size * 0.8, w: w.w, h: q.size };
          A.aplicar(g, A.entrada("deslizar", p, { dir: "abajo", dist: 26 }), bb, function () { S.txt(g, w.t, { x: sg.x + w.x, y: qy + w.y, size: q.size, role: "display", color: w.hi ? S.color("acento") : S.color("texto"), upper: false }); });
        });
        var ap = (t - tA) / 0.45, ah = avR * 2;
        A.aplicar(g, A.entrada("deslizar", ap, { dir: "der", dist: 70 }), { x: sg.x, y: ay, w: sg.w, h: ah }, function () {
          g.save(); g.beginPath(); g.arc(sg.x + avR, ay + avR, avR, 0, Math.PI * 2); g.fillStyle = S.color("acento"); g.fill();
          if (img) { g.clip(); cover(g, img, { x: sg.x, y: ay, w: ah, h: ah }, 0); }
          g.restore();
          if (!img) S.txt(g, ini, { x: sg.x + avR, y: ay + avR + avR * 0.36, size: avR * 1.15, role: "display", align: "center", color: sobre(S, "acento"), upper: false, crit: false });
          var tx = sg.x + ah + 28 * f, mw = sg.w - ah - 28 * f;
          S.txt(g, d.autor, { x: tx, y: ay + avR * 0.82, size: 52 * f + 6, role: "sans", weight: 800, color: S.color("texto"), maxW: mw, min: 26, upper: false });
          if (d.cargo) S.txt(g, d.cargo, { x: tx, y: ay + avR * 0.82 + 54 * f + 8, size: 38 * f + 4, role: "sans", weight: 500, color: S.color("texto", 0.82), maxW: mw, min: 22, upper: false });
          if (est) { for (var s = 0; s < 5; s++) { var sp = ease.outBack(clamp((t - tA - 0.2 - s * 0.08) / 0.3)); if (s < est && sp > 0) estrella(g, tx + 24 * f + s * 56 * f, ay + ah + 52 * f, 22 * f * sp, S.color("acento")); } }
        });
        if (d.resultado) {
          var rp = (t - tA - 0.5) / 0.4, rs = 50 * f + 6, rw = Math.min(sg.w, S.medir(g, d.resultado, rs, "display") + 80 * f), rh = 92 * f, ry = ay + Math.max(ah, avR * 2) + (est ? 100 * f : 40 * f);
          A.aplicar(g, A.entrada("sello", rp, { de: 1.5 }), { x: sg.x, y: ry, w: rw, h: rh }, function () {
            S.caja(g, { x: sg.x, y: ry, w: rw, h: rh }, { fill: S.color("acento"), radio: Math.min(S.caja.radio, rh / 2) });
            S.txt(g, d.resultado, { x: sg.x + rw / 2, y: ry + rh * 0.68, size: rs, role: "display", align: "center", color: sobre(S, "acento"), maxW: rw - 40, upper: false });
          });
        }
      },
    };
  };

  // ---------------------------------------------------------------- lanzamiento (cuenta atrás + revelación)
  F.lanzamiento = function (g, d, S, L, len) {
    var sg = inset(L.seguro, 0.97), E = EV(), cx = sg.x + sg.w / 2, f = clamp(sg.h / 1000, 0.62, 1.2), nCuenta = clamp(d.cuenta === undefined || d.cuenta === "" ? 3 : d.cuenta | 0, 0, 5);
    var step = nCuenta ? clamp((len - 3.4) / nCuenta, 0.42, 0.8) : 0, tR = 0.3 + nCuenta * step, atr = (d.atributos || []).slice(0, 3);
    var pillH = d.fecha ? 112 * f : 0, chipsH = atr.length ? 92 * f : 0;
    var chipW = atr.map(function (a) { return S.medir(g, a, 40 * f + 4, "sans", 700) + 90 * f; }), rows = [[]], rw = 0;
    atr.forEach(function (a, i) { if (rw + chipW[i] > sg.w && rows[rows.length - 1].length) { rows.push([]); rw = 0; } rows[rows.length - 1].push(i); rw += chipW[i] + 20; });
    chipsH = atr.length ? rows.length * (84 * f + 18) : 0;
    var sl = d.eslogan ? S.flujo(g, d.eslogan, { maxW: sg.w, maxH: sg.h * 0.14, max: 56 * f + 6, min: 30, role: "sans", weight: 600, lh: 1.14, upper: false }) : null;
    var rest = (sl ? sl.h + 34 : 0) + (chipsH ? chipsH + 34 : 0) + (pillH ? pillH + 40 : 0), nm = S.flujo(g, d.producto, { maxW: sg.w, maxH: Math.max(sg.h * 0.24, sg.h - rest - 20), max: 210 * f + 20, min: 56, role: "display", lh: 1.04 });
    var total = nm.h + rest, top = sg.y + Math.max(0, (sg.h - total) / 2), cyC = sg.y + sg.h / 2, R = Math.min(sg.w, sg.h) * 0.3;
    for (var c = 0; c < nCuenta; c++) E.add(0.3 + c * step, "cuenta", 0.8);
    E.add(tR - 0.05, "subida", 0.9); E.add(tR, "impacto", 1); E.add(tR + 0.45, "brillo", 0.7); if (d.fecha) E.add(tR + 1.3, "cierre", 0.9);
    return {
      ev: E.l,
      draw: function (g, t) {
        // ---- cuenta atrás
        if (nCuenta && t < tR + 0.05) {
          var ci = clamp(Math.floor((t - 0.3) / step), -1, nCuenta - 1), q = ((t - 0.3) / step) - ci;
          if (t >= 0.3 && ci >= 0) {
            var num = nCuenta - ci, pop = A.enfasis("zoom-golpe", (q * step), { dur: 0.35, amp: 0.18 }), fade = t > tR - 0.12 ? clamp((tR + 0.05 - t) / 0.17) : 1;
            g.save(); g.globalAlpha *= fade;
            g.lineWidth = 22 * f; g.strokeStyle = S.color("tenue"); g.beginPath(); g.arc(cx, cyC, R, 0, Math.PI * 2); g.stroke();
            g.strokeStyle = S.color("acento"); g.lineCap = "round"; g.beginPath(); g.arc(cx, cyC, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - q), false); g.stroke();
            g.translate(cx, cyC); g.scale(pop.sx, pop.sy); g.translate(-cx, -cyC);
            S.txt(g, String(num), { x: cx, y: cyC + R * 0.62, size: R * 1.75, role: "display", align: "center", color: S.color("texto"), upper: false });
            g.restore();
          }
        }
        // ---- revelación
        if (t >= tR - 0.02) {
          var q2 = t - tR, ap = ease.outCubic(clamp(q2 / 0.5));
          g.save(); g.translate(cx, top + nm.h / 2); g.globalAlpha = 0.11 * ap;
          for (var r = 0; r < 14; r++) { var a0 = r * Math.PI * 2 / 14 + t * 0.12; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, Math.max(sg.w, sg.h), a0, a0 + Math.PI / 14); g.closePath(); g.fillStyle = S.color("acento"); g.fill(); }
          g.restore();
          A.aplicar(g, A.entrada("sello", q2 / 0.55, { de: 2.4 }), { x: sg.x, y: top, w: sg.w, h: nm.h }, function () {
            nm.words.forEach(function (w) { S.txt(g, w.t, { x: sg.x + w.x, y: top + w.y, size: nm.size, role: "display", color: w.hi ? S.color("acento") : S.color("texto"), shadow: shadowOf(S) }); });
          });
          var y = top + nm.h;
          if (sl) { y += 34; var sp = (t - tR - 0.35) / 0.4, sy = y; A.aplicar(g, A.entrada("deslizar", sp, { dir: "abajo", dist: 40 }), { x: sg.x, y: sy, w: sg.w, h: sl.h }, function () { sl.words.forEach(function (w) { S.txt(g, w.t, { x: sg.x + w.x, y: sy + w.y, size: sl.size, role: "sans", weight: 600, color: S.color("texto", 0.92) }); }); }); y += sl.h; }
          if (chipsH) {
            y += 34;
            rows.forEach(function (row, ri) {
              var tw = row.reduce(function (s, i) { return s + chipW[i] + 20; }, -20), x = cx - tw / 2, ry = y + ri * (84 * f + 18);
              row.forEach(function (i) {
                var cp = (t - tR - 0.6 - i * 0.18) / 0.35, w = chipW[i], cr = { x: x, y: ry, w: w, h: 84 * f }, px = x;
                A.aplicar(g, A.entrada("pop", cp, { de: 0.7 }), cr, function () {
                  S.caja(g, cr, { fill: S.color("tarjeta"), radio: Math.min(S.caja.radio, 42 * f) });
                  g.beginPath(); g.arc(px + 40 * f, ry + 42 * f, 18 * f, 0, Math.PI * 2); g.fillStyle = S.color("acento2"); g.fill(); check(g, px + 40 * f, ry + 42 * f, 18 * f, sobre(S, "acento2"));
                  S.txt(g, atr[i], { x: px + 72 * f, y: ry + 42 * f + 14 * f, size: 40 * f + 4, role: "sans", weight: 700, color: sobre(S, "tarjeta"), maxW: w - 72 * f - 16, min: 20, upper: false });
                });
                x += w + 20;
              });
            });
            y += chipsH;
          }
          if (pillH) {
            y += 40; var pp = (t - tR - 1.2) / 0.45, ps = 56 * f + 4, pw = Math.min(sg.w, S.medir(g, d.fecha, ps, "display") + 120 * f), px2 = cx - pw / 2, py = Math.min(y, sg.y + sg.h - pillH);
            A.aplicar(g, A.entrada("sello", pp, { de: 1.6 }), { x: px2, y: py, w: pw, h: pillH }, function () {
              S.caja(g, { x: px2, y: py, w: pw, h: pillH }, { fill: S.color("acento"), radio: Math.min(S.caja.radio, pillH / 2) });
              S.txt(g, d.fecha, { x: cx, y: py + pillH * 0.7, size: ps, role: "display", align: "center", color: sobre(S, "acento"), maxW: pw - 50, upper: false });
            });
          }
          var fl = A.enfasis("destello", q2, { dur: 0.3 }).flash;
          if (fl > 0) { g.save(); g.globalAlpha = fl * 0.75; g.fillStyle = "#fff"; g.fillRect(0, 0, L.W, L.H); g.restore(); }
        }
      },
    };
  };
})(typeof window !== "undefined" ? window : globalThis);
