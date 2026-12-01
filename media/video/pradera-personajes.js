/*
 * Pradera · personajes y presentadores. Todo dibujado por código en canvas, función pura del tiempo y de la envolvente de amplitud del audio real.
 *
 *   PV.presentador(g, cfg, S, L, t, amp, img, o)   dibuja un personaje (imagen) con respiración, balanceo y un aro que reacciona al habla
 *   PV.formatos.avatar                              formato de escena «avatar»
 *
 * HONESTIDAD: esto NO sincroniza labios. Mueve el personaje y el aro según la amplitud del audio de la escena (cuánto suena), nada más.
 */
(function (root) {
  "use strict";
  var PV = root.PraderaVideo;
  if (!PV || !PV.formatos || PV.presentador) return;
  var ease = PV.ease, clamp = PV.clamp, F = PV.formatos;

  var TAM = {
    capa: { izq: 0.28, der: 0.28, centro: 0.36, esquina: 0.2 },
    escena: { izq: 0.5, der: 0.5, centro: 0.62, esquina: 0.22 },
  };
  /** Rectángulo cuadrado donde va el personaje, dentro de la zona segura. */
  PV.presentadorRect = function (L, posicion, tamano, modo) {
    var sg = L.seguro, W = L.W, w = Math.min(sg.w, W * (tamano || TAM[modo || "capa"][posicion || "der"] || 0.3)), h = w;
    var x = posicion === "izq" ? sg.x : posicion === "centro" ? sg.x + (sg.w - w) / 2 : sg.x + sg.w - w;
    var y = sg.y + sg.h - h - (posicion === "centro" ? sg.h * 0.04 : 0);
    return { x: x, y: y, w: w, h: h };
  };

  function ondas(g, S, cx, cy, rx, ry, a, t, forma) {
    var col = S.color("acento");
    g.save(); g.lineWidth = Math.max(3, rx * 0.025); g.strokeStyle = col;
    for (var k = 0; k < 3; k++) {
      var fase = (t * 0.9 + k / 3) % 1, grow = 0.05 + 0.16 * a * (0.4 + fase), alpha = a * (1 - fase) * 0.85;
      if (alpha < 0.02) continue;
      g.globalAlpha = clamp(alpha, 0, 1);
      if (forma === "circulo") { g.beginPath(); g.arc(cx, cy, rx * (1.04 + grow), 0, Math.PI * 2); g.stroke(); }
      else { PV.rrect(g, cx - rx * (1 + grow), cy - ry * (1 + grow), 2 * rx * (1 + grow), 2 * ry * (1 + grow), Math.min(rx, ry) * 0.2); g.stroke(); }
    }
    g.restore();
  }

  /**
   * cfg: { posicion, marco, tamano? }; amp 0..1 (amplitud del audio en este instante); t segundos; img imagen cargada (o null: silueta).
   * o: { modo: "capa"|"escena", entrada: 0..1 (progreso de aparición), rect? }
   */
  PV.presentador = function (g, cfg, S, L, t, amp, img, o) {
    o = o || {};
    var r = o.rect || PV.presentadorRect(L, cfg.posicion, cfg.tamano, o.modo), marco = cfg.marco || "circulo", p = o.entrada === undefined ? 1 : o.entrada;
    if (p <= 0.002) return;
    var cx = r.x + r.w / 2, cy = r.y + r.h / 2, a = clamp(amp || 0, 0, 1);
    var resp = 1 + 0.012 * Math.sin(t * Math.PI * 2 * 0.32), bal = 0.014 * Math.sin(t * 1.25), esc = resp + 0.045 * a, salto = -a * r.h * 0.018;
    g.save(); g.globalAlpha *= clamp(p * 2);
    var pop = ease.outBack(clamp(p)) ;
    g.translate(cx, cy + (1 - clamp(p)) * r.h * 0.12 + salto); g.rotate(bal); g.scale(esc * (0.8 + 0.2 * pop), esc * (0.8 + 0.2 * pop)); g.translate(-cx, -cy);
    ondas(g, S, cx, cy, r.w / 2, r.h / 2, a, t, marco === "circulo" ? "circulo" : "caja");
    if (marco === "circulo") {
      g.save(); g.beginPath(); g.arc(cx, cy, r.w / 2, 0, Math.PI * 2); g.clip();
      g.fillStyle = S.color("tarjeta"); g.fillRect(r.x, r.y, r.w, r.h);
      if (img) { var s = Math.max(r.w / img.width, r.h / img.height); g.drawImage(img, cx - img.width * s / 2, cy - img.height * s / 2, img.width * s, img.height * s); }
      g.restore();
      g.lineWidth = Math.max(4, r.w * 0.025); g.strokeStyle = S.color("acento"); g.beginPath(); g.arc(cx, cy, r.w / 2, 0, Math.PI * 2); g.stroke();
    } else if (marco === "tarjeta") {
      S.caja(g, r, { fill: S.color("tarjeta"), radio: r.w * 0.08 });
      if (img) { g.save(); PV.rrect(g, r.x + r.w * 0.04, r.y + r.w * 0.04, r.w * 0.92, r.h * 0.92, r.w * 0.06); g.clip(); var s2 = Math.max(r.w * 0.92 / img.width, r.h * 0.92 / img.height); g.drawImage(img, cx - img.width * s2 / 2, cy - img.height * s2 / 2, img.width * s2, img.height * s2); g.restore(); }
    } else if (img) {
      var s3 = Math.min(r.w / img.width, r.h / img.height); g.drawImage(img, cx - img.width * s3 / 2, cy - img.height * s3 / 2, img.width * s3, img.height * s3);
    } else { g.fillStyle = S.color("acento"); g.beginPath(); g.arc(cx, cy, r.w * 0.3, 0, Math.PI * 2); g.fill(); }
    g.restore();
  };

  /** avatar: un personaje guía en grande con texto opcional. La voz y los subtítulos vienen de la escena (campo «voz» y guion.subtitulos). */
  F.avatar = function (g, d, S, L, len, ctx) {
    var sg = L.seguro, img = d.imagen ? ctx.img(d.imagen) : null, pos = d.posicion || "centro", marco = d.marco || "circulo", vertical = L.H >= L.W;
    var textoRect = null, lay = null, sub = null;
    var r;
    if (vertical) {
      var topH = d.texto ? sg.h * 0.34 : 0;
      if (d.texto) { lay = S.flujo(g, d.texto, { maxW: sg.w, maxH: topH * (d.sub ? 0.74 : 1), max: 130, min: 44, role: "display", lh: 1.06 }); sub = d.sub ? S.flujo(g, d.sub, { maxW: sg.w, maxH: topH * 0.26, max: 48, min: 28, role: "sans", weight: 600, lh: 1.2, upper: false }) : null; }
      var avail = sg.h - topH, side = Math.min(sg.w * (pos === "esquina" ? 0.34 : pos === "centro" ? 0.9 : 0.72), avail * 0.9);
      r = { x: pos === "izq" ? sg.x : pos === "centro" ? sg.x + (sg.w - side) / 2 : sg.x + sg.w - side, y: sg.y + topH + (avail - side) / 2, w: side, h: side };
      if (d.texto) textoRect = { x: sg.x, y: sg.y, w: sg.w, h: topH };
    } else {
      var side2 = Math.min(sg.h * 0.86, sg.w * 0.42);
      r = { x: pos === "izq" ? sg.x : pos === "centro" ? sg.x + (sg.w - side2) / 2 : sg.x + sg.w - side2, y: sg.y + (sg.h - side2) / 2, w: side2, h: side2 };
      if (d.texto) {
        var tw = sg.w - side2 - 64, tx = pos === "izq" ? sg.x + side2 + 64 : sg.x;
        lay = S.flujo(g, d.texto, { maxW: tw, maxH: sg.h * 0.6, max: 120, min: 40, role: "display", lh: 1.06 }); sub = d.sub ? S.flujo(g, d.sub, { maxW: tw, maxH: sg.h * 0.2, max: 44, min: 26, role: "sans", weight: 600, lh: 1.2, upper: false }) : null;
        textoRect = { x: tx, y: sg.y, w: tw, h: sg.h };
      }
    }
    var ev = [{ at: 0.05, kind: "entrada", gain: 0.6 }];
    return {
      ev: ev, ampMax: 1,
      draw: function (g, t) {
        var p = clamp(t / 0.45);
        PV.presentador(g, { posicion: pos, marco: marco }, S, L, t, ctx.amp ? ctx.amp(t) : 0, img, { rect: r, entrada: p });
        if (lay && textoRect) {
          var by = textoRect.y + (vertical ? (textoRect.h - lay.h - (sub ? 18 + sub.h : 0)) / 2 : (textoRect.h - lay.h - (sub ? 24 + sub.h : 0)) / 2);
          g.save(); g.globalAlpha *= clamp((t - 0.1) / 0.4);
          lay.words.forEach(function (w, i) { S.txt(g, w.t, { x: textoRect.x + w.x, y: by + w.y, size: lay.size, role: "display", color: S.color(w.hi ? "acento" : "texto"), shadow: S.def.textoSombra || undefined }); });
          if (sub) sub.words.forEach(function (w) { S.txt(g, w.t, { x: textoRect.x + w.x, y: by + lay.h + 18 + w.y, size: sub.size, role: "sans", weight: 600, color: S.color("texto", 0.85) }); });
          g.restore();
        }
      },
    };
  };

  // ================================================================ HISTORIAS: personajes (títere vector e imagen), escenarios, cámara y luz
  var PD = root.PraderaDireccion, hash2 = PV.hash2, mixc = PV.mix, css = PV.css;
  var EASE = ease.inOut;
  var LUZ = {
    dia: { tinte: null, vineta: 0.12, sombra: 0.25, rim: null },
    atardecer: { tinte: ["#ff9a55", 0.4], vineta: 0.22, sombra: 0.35, rim: "#ffb066" },
    noche: { tinte: ["#2b3a8f", 0.55], vineta: 0.38, sombra: 0.4, rim: "#6fb7ff" },
    tenso: { tinte: ["#8a1c1c", 0.3], vineta: 0.5, sombra: 0.5, rim: "#ff4d4d" },
    calido: { tinte: ["#ffcf80", 0.22], vineta: 0.18, sombra: 0.3, rim: "#ffd9a0" },
    amanecer: { tinte: ["#ffb27a", 0.28], vineta: 0.16, sombra: 0.26, rim: "#ffc58f" },
    penumbra: { tinte: ["#4a4c9a", 0.45], vineta: 0.35, sombra: 0.3, rim: "#9aa0ff" },
  };

  /** Quita el fondo liso de una imagen por clave de color (con tolerancia y borde suave); si ya trae transparencia, la respeta. Devuelve un lienzo. */
  PV.quitarFondo = function (img, clave, tol) {
    var c = document.createElement("canvas"); c.width = img.width; c.height = img.height; var g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0);
    var im = g.getImageData(0, 0, c.width, c.height), d = im.data, n = d.length / 4, esquinas = [0, c.width - 1, (c.height - 1) * c.width, n - 1], conAlfa = esquinas.some(function (i) { return d[i * 4 + 3] < 250; });
    if (conAlfa) return c;
    var k = clave ? PD.hex(clave) : [d[0], d[1], d[2]], t = tol === undefined ? 40 : tol;
    for (var i = 0; i < n; i++) {
      var o = i * 4, dist = Math.abs(d[o] - k[0]) + Math.abs(d[o + 1] - k[1]) + Math.abs(d[o + 2] - k[2]);
      if (dist <= t) d[o + 3] = 0; else if (dist < t * 1.6) d[o + 3] = Math.round(255 * (dist - t) / (t * 0.6));
    }
    g.putImageData(im, 0, 0); return c;
  };
  PV.preparaPersonajes = function (historia, raw) {
    var out = {};
    ((historia && historia.personajes) || []).forEach(function (p) {
      if (p.tipo === "3d") { out[p.id] = { inst: instancia3d(p.modelo) }; return; }
      if (p.tipo !== "imagen" || !p.imagenes) return;
      var exps = {}; Object.keys(p.imagenes).forEach(function (k) { var im = raw[p.imagenes[k]]; if (im) exps[k] = PV.quitarFondo(im, p.fondoClave, p.tolerancia); });
      out[p.id] = { exps: exps };
    });
    return out;
  };

  // ---------------------------------------------------------------- títere vector
  function forma(g, estilo, x, y, w, h, r) {            // caja de cuerpo/cabeza según el estilo del personaje
    if (estilo === "pixel") { var q = 10; x = Math.round(x / q) * q; y = Math.round(y / q) * q; w = Math.round(w / q) * q; h = Math.round(h / q) * q; g.beginPath(); g.rect(x, y, w, h); return; }
    if (estilo === "anguloso") { PV.rrect(g, x, y, w, h, Math.min(10, r)); return; }
    PV.rrect(g, x, y, w, h, r);
  }
  var ARM = 74;
  function brazo(g, sx, sy, th, s, col, oscuro, piel, pixel) {
    var ex = sx + s * Math.sin(th) * ARM, ey = sy + Math.cos(th) * ARM;
    g.lineCap = pixel ? "butt" : "round";
    g.strokeStyle = oscuro; g.lineWidth = 24; g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke();
    g.strokeStyle = col; g.lineWidth = 16; g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke();
    g.fillStyle = piel; g.beginPath(); g.arc(ex, ey, 11, 0, Math.PI * 2); g.fill();
  }
  /** Dibuja el títere con los pies en (0,0) mirando a la DERECHA (el que llama voltea con scale(-1,1)). e: { t, exp, amp, hablando, camina, gesto:{g,q}, parpadeo(0..1), rim } */
  PV.titere = function (g, P, e) {
    var ap = P || {}, estilo = ap.cuerpo || "redondo", col = ap.color || "#e4572e", piel = ap.piel || "#f2cfa6", oscuro = PV.mix(col, "#000000", 0.45), contorno = PV.mix(col, "#000000", 0.6), t = e.t;
    var W = 112 * (ap.ancho || 1), HB = 120 * (ap.altura || 1), R = 62, pixel = estilo === "pixel";
    var walk = e.camina ? Math.sin(t * 9) : 0, bob = e.camina ? -Math.abs(walk) * 9 : Math.sin(t * 1.6) * 2;
    var gq = e.gesto ? e.gesto.q : 0, gn = e.gesto ? e.gesto.g : "", salto = 0, cabY = 0, thF = 0.22 + 0.05 * Math.sin(t * 1.4), thB = 0.22 + 0.04 * Math.cos(t * 1.2);
    if (e.camina) { thF = 0.25 + walk * 0.55; thB = 0.25 - walk * 0.55; }
    if (gn === "saludar") thF = 2.55 + 0.35 * Math.sin(t * 15);
    else if (gn === "señalar") thF = 0.2 + 1.3 * EASE(Math.min(1, gq * 4));
    else if (gn === "asentir") cabY = Math.sin(gq * Math.PI * 4) * 8;
    else if (gn === "saltar") { salto = -Math.sin(gq * Math.PI) * 70; thF = thB = 2.4; }
    else if (gn === "encogerse") { thF = thB = 1.0 * EASE(Math.min(1, gq * 5)); cabY = 9 * EASE(Math.min(1, gq * 5)); }
    if (e.pose) { if (e.pose.thF !== undefined) thF = e.pose.thF; if (e.pose.thB !== undefined) thB = e.pose.thB; }
    var topB = -(46 + HB), hy = topB - R * 0.85 + cabY, hx = 0, rim = e.rim;
    g.save(); g.translate(0, bob + salto); g.lineJoin = "round";
    if (e.pose) { g.translate(e.pose.dx || 0, e.pose.dy || 0); if (e.pose.lean) g.rotate(e.pose.lean); g.scale(e.pose.sx || 1, e.pose.sy || 1); }       // acciones: inclinación, aplastar y estirar desde los pies
    var sombra = function () { g.fillStyle = contorno; g.strokeStyle = contorno; g.lineWidth = 6; };
    if (ap.accesorio === "capa") { g.fillStyle = ap.colorAccesorio || "#7a1fa2"; g.beginPath(); g.moveTo(-W * 0.45, topB + 10); g.lineTo(-W * 0.95, -20); g.lineTo(W * 0.1, -30); g.closePath(); g.fill(); }
    // piernas
    var l1 = e.camina ? Math.max(0, walk) * 10 : 0, l2 = e.camina ? Math.max(0, -walk) * 10 : 0;
    [[-W * 0.22, l1], [W * 0.22, l2]].forEach(function (Lg) { sombra(); g.fillStyle = oscuro; forma(g, estilo, Lg[0] - 11, -46 - Lg[1], 22, 46, 8); g.fill(); g.stroke(); g.fillStyle = contorno; forma(g, estilo, Lg[0] - 16, -10 - Lg[1], 34, 12, 6); g.fill(); });
    brazo(g, -W / 2 + 6, topB + 24, -thB, 1, oscuro, contorno, piel, pixel);                 // brazo de atrás
    // cuerpo
    sombra(); g.fillStyle = col; forma(g, estilo, -W / 2, topB, W, HB, estilo === "redondo" ? 44 : 12); g.fill(); g.stroke();
    if (ap.accesorio === "corbata") { g.fillStyle = ap.colorAccesorio || "#c0392b"; g.beginPath(); g.moveTo(-9, topB + 4); g.lineTo(9, topB + 4); g.lineTo(13, topB + 70); g.lineTo(0, topB + 86); g.lineTo(-13, topB + 70); g.closePath(); g.fill(); }
    if (rim) { g.strokeStyle = rim; g.lineWidth = 5; g.globalAlpha = 0.7; g.beginPath(); g.moveTo(-W / 2 + 3, topB + 40); g.lineTo(-W / 2 + 3, topB + HB - 30); g.stroke(); g.globalAlpha = 1; }
    brazo(g, W / 2 - 6, topB + 24, thF, 1, col, contorno, piel, pixel);                      // brazo de adelante
    // cabeza
    sombra(); g.fillStyle = piel;
    if (estilo === "redondo") { g.beginPath(); g.arc(hx, hy, R, 0, Math.PI * 2); } else forma(g, estilo, hx - R, hy - R, R * 2, R * 2, 20);
    g.fill(); g.stroke();
    if (rim) { g.strokeStyle = rim; g.lineWidth = 5; g.globalAlpha = 0.7; g.beginPath(); g.arc(hx, hy, R - 3, Math.PI * 0.72, Math.PI * 1.2); g.stroke(); g.globalAlpha = 1; }
    // pelo
    var pel = ap.pelo || "ninguno", cp = ap.colorPelo || "#3b2a20";
    if (pel !== "ninguno") {
      g.fillStyle = cp; g.strokeStyle = PV.mix(cp, "#000000", 0.5); g.lineWidth = 5;
      if (pel === "punta") { g.beginPath(); for (var k = -3; k <= 3; k++) { g.moveTo(hx + k * 16 - 9, hy - R * 0.8); g.lineTo(hx + k * 16, hy - R - 22 - (k % 2 ? 6 : 0)); g.lineTo(hx + k * 16 + 9, hy - R * 0.8); } g.fill(); g.stroke(); }
      else { g.beginPath(); g.arc(hx, hy - 4, R + 3, Math.PI * 1.02, Math.PI * 1.98); g.closePath(); g.fill(); g.stroke(); if (pel === "largo") { g.fillRect(hx - R - 4, hy - 8, 16, 80); g.fillRect(hx + R - 12, hy - 8, 16, 80); } }
    }
    // cara
    var ex = e.exp || "neutral", mi = e.mira === undefined ? 1 : e.mira, a = Math.max(0, Math.min(1, e.amp || 0)), eyeY = hy - 6, ox = hx + 3;
    var blink = e.parpadeo || 0, ojo = function (dx, escala, guino) {
      var cx = ox + dx;
      if (guino || (ex === "feliz" && !e.hablando)) { g.strokeStyle = "#1a1a1a"; g.lineWidth = 6; g.lineCap = "round"; g.beginPath(); if (guino) { g.moveTo(cx - 11, eyeY); g.lineTo(cx + 11, eyeY); } else g.arc(cx, eyeY + 6, 12, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); return; }
      var ry = 14 * escala * (1 - 0.9 * blink); g.fillStyle = "#ffffff"; g.strokeStyle = "#1a1a1a"; g.lineWidth = 4; g.beginPath(); g.ellipse(cx, eyeY, 14, Math.max(1.5, ry), 0, 0, Math.PI * 2); g.fill(); g.stroke();
      if (blink < 0.6) { g.fillStyle = "#1a1a1a"; g.beginPath(); g.arc(cx + mi * 3 + (ex === "pensando" ? 3 : 0), eyeY + (ex === "pensando" ? -5 : 1), Math.max(2, 7 * Math.min(1, escala)), 0, Math.PI * 2); g.fill(); }
    };
    var esc = ex === "sorprendido" ? 1.35 : ex === "triste" ? 0.85 : ex === "enojado" ? 0.8 : 1;
    ojo(-26, esc, false); ojo(26, esc, ex === "guiño");
    // cejas
    g.strokeStyle = "#2a1c14"; g.lineWidth = 6; g.lineCap = "round";
    var ceja = function (dx, inner, lift) { var cx = ox + dx, s = dx < 0 ? 1 : -1; g.beginPath(); g.moveTo(cx - s * 14, eyeY - 24 - lift); g.lineTo(cx + s * 14, eyeY - 24 - lift + inner); g.stroke(); };
    if (ex === "sorprendido") { ceja(-26, 0, 12); ceja(26, 0, 12); }
    else if (ex === "triste") { ceja(-26, -10, 2); ceja(26, -10, 2); }
    else if (ex === "enojado") { ceja(-26, 12, -2); ceja(26, 12, -2); }
    else if (ex === "pensando") { ceja(-26, 0, 10); ceja(26, 4, -2); }
    else if (ex === "feliz") { ceja(-26, 0, 6); ceja(26, 0, 6); }
    else { ceja(-26, 0, 0); ceja(26, 0, 0); }
    // boca: por amplitud del audio si habla; si no, por la expresión
    var my = hy + 34; g.lineWidth = 6; g.strokeStyle = "#1a1a1a";
    if (e.hablando && a > 0.06) {
      var mh = 6 + a * 30, mw = 24 + a * 12; g.fillStyle = "#4a1420"; g.beginPath(); g.ellipse(ox, my + mh * 0.2, mw / 2, mh / 2, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = "#e07a8a"; if (mh > 18) { g.beginPath(); g.ellipse(ox, my + mh * 0.55, mw * 0.28, mh * 0.18, 0, 0, Math.PI * 2); g.fill(); }
    } else if (ex === "feliz" || ex === "guiño") { g.beginPath(); g.arc(ox, my - 10, 22, Math.PI * 0.12, Math.PI * 0.88); g.stroke(); }
    else if (ex === "sorprendido") { g.fillStyle = "#4a1420"; g.beginPath(); g.ellipse(ox, my + 4, 9, 12, 0, 0, Math.PI * 2); g.fill(); g.stroke(); }
    else if (ex === "triste") { g.beginPath(); g.arc(ox, my + 22, 18, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
    else if (ex === "enojado") { g.beginPath(); g.moveTo(ox - 16, my + 6); g.lineTo(ox + 16, my + 2); g.stroke(); }
    else if (ex === "pensando") { g.beginPath(); g.moveTo(ox - 4, my + 4); g.lineTo(ox + 16, my - 2); g.stroke(); }
    else { g.beginPath(); g.moveTo(ox - 13, my + 2); g.lineTo(ox + 13, my + 2); g.stroke(); }
    // accesorios de la cabeza
    var acc = ap.accesorio, ca = ap.colorAccesorio || "#222222";
    if (acc === "gafas") { g.strokeStyle = ca; g.lineWidth = 5; g.beginPath(); g.arc(ox - 26, eyeY, 21, 0, Math.PI * 2); g.moveTo(ox + 47, eyeY); g.arc(ox + 26, eyeY, 21, 0, Math.PI * 2); g.moveTo(ox - 5, eyeY); g.lineTo(ox + 5, eyeY); g.stroke(); }
    else if (acc === "sombrero") { g.fillStyle = ca; g.strokeStyle = PV.mix(ca, "#000000", 0.4); g.lineWidth = 5; g.fillRect(hx - 44, hy - R - 36, 88, 40); g.strokeRect(hx - 44, hy - R - 36, 88, 40); g.fillRect(hx - 66, hy - R + 2, 132, 12); }
    else if (acc === "lazo") { g.fillStyle = ca === "#222222" ? "#e84393" : ca; g.beginPath(); g.moveTo(hx + 20, hy - R + 2); g.lineTo(hx + 58, hy - R - 18); g.lineTo(hx + 58, hy - R + 24); g.closePath(); g.moveTo(hx + 20, hy - R + 2); g.lineTo(hx - 18, hy - R - 18); g.lineTo(hx - 18, hy - R + 24); g.closePath(); g.fill(); }
    else if (acc === "antenas") { g.strokeStyle = ca === "#222222" ? "#555555" : ca; g.lineWidth = 5; [-26, 26].forEach(function (dx) { g.beginPath(); g.moveTo(hx + dx, hy - R + 4); g.lineTo(hx + dx * 1.5, hy - R - 36); g.stroke(); g.fillStyle = "#ffd400"; g.beginPath(); g.arc(hx + dx * 1.5, hy - R - 40, 8, 0, Math.PI * 2); g.fill(); }); }
    g.restore();
  };

  // ---------------------------------------------------------------- escenarios por código (capas con paralaje)
  function sky(g, S, W, H, gy, a, b) { var gr = g.createLinearGradient(0, 0, 0, gy); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(-W, -H, W * 3, gy + H); }
  function suelo(g, S, W, H, gy, c) { g.fillStyle = c; g.fillRect(-W, gy, W * 3, H * 2); g.fillStyle = PV.mix(c, "#000000", 0.25); g.fillRect(-W, gy, W * 3, 6); }
  var ESCENARIO = {
    interior: function (g, S, W, H, gy, par, seed) {
      var fondo = S.color("fondo"), ac = S.color("acento"), ac2 = S.color("acento2");
      sky(g, S, W, H, gy, mixc(fondo, ac, 0.14), mixc(fondo, ac, 0.05)); suelo(g, S, W, H, gy, mixc(fondo, "#000000", 0.3));
      g.save(); g.translate(par(0.25), 0);
      g.fillStyle = mixc(ac2, "#ffffff", 0.55); PV.rrect(g, W * 0.1, gy * 0.18, W * 0.3, gy * 0.38, 10); g.fill(); g.strokeStyle = mixc(fondo, "#000000", 0.4); g.lineWidth = 10; g.stroke();
      g.beginPath(); g.moveTo(W * 0.25, gy * 0.18); g.lineTo(W * 0.25, gy * 0.56); g.moveTo(W * 0.1, gy * 0.37); g.lineTo(W * 0.4, gy * 0.37); g.stroke();
      [[0.58, 0.2, 0.14, 0.2], [0.78, 0.26, 0.12, 0.16]].forEach(function (f, i) { g.fillStyle = mixc(i ? ac : ac2, fondo, 0.4); g.fillRect(W * f[0], gy * f[1], W * f[2], gy * f[3]); g.strokeStyle = mixc(fondo, "#000000", 0.5); g.lineWidth = 6; g.strokeRect(W * f[0], gy * f[1], W * f[2], gy * f[3]); });
      g.restore();
      g.fillStyle = mixc(fondo, "#000000", 0.5); g.fillRect(-W, gy - 18, W * 3, 18);
    },
    calle: function (g, S, W, H, gy, par, seed) {
      var fondo = S.color("fondo"), ac = S.color("acento"), tx = S.color("texto");
      sky(g, S, W, H, gy, mixc(ac, tx, 0.3), mixc(fondo, ac, 0.3));
      [[0.3, 0.55, "#000000", 0.55], [0.6, 0.75, "#000000", 0.7]].forEach(function (cap, ci) {
        g.save(); g.translate(par(cap[0]), 0);
        for (var i = -2; i < 12; i++) {
          var bw = W * (0.14 + 0.05 * hash2(i, ci, seed)), bh = gy * (0.3 + 0.45 * hash2(i, ci + 7, seed)), bx = i * W * 0.17 + ci * 40;
          g.fillStyle = mixc(fondo, cap[2], cap[3] * 0.6); g.fillRect(bx, gy - bh, bw, bh); g.fillStyle = css(mixc(ac, "#ffffff", 0.5), 0.5);
          for (var wy = gy - bh + 22; wy < gy - 30; wy += 46) for (var wx = bx + 14; wx < bx + bw - 20; wx += 34) if (hash2(wx | 0, wy | 0, seed) > 0.4) g.fillRect(wx, wy, 14, 20);
        }
        g.restore();
      });
      suelo(g, S, W, H, gy, mixc(fondo, "#000000", 0.45)); g.fillStyle = css(tx, 0.35); for (var x = -W; x < W * 2; x += 120) g.fillRect(x, gy + (H - gy) * 0.5, 60, 6);
      g.save(); g.translate(par(0.8), 0); [0.15, 0.6, 1.1].forEach(function (f) { g.fillStyle = mixc(fondo, "#000000", 0.6); g.fillRect(W * f, gy - 300, 10, 300); g.fillStyle = mixc(ac, "#ffffff", 0.6); g.beginPath(); g.arc(W * f + 5, gy - 310, 16, 0, Math.PI * 2); g.fill(); }); g.restore();
    },
    campo: function (g, S, W, H, gy, par, seed) {
      var fondo = S.color("fondo"), ac = S.color("acento"), ac2 = S.color("acento2"), tx = S.color("texto");
      sky(g, S, W, H, gy, mixc(ac, tx, 0.4), mixc(ac, "#ffffff", 0.6)); g.fillStyle = mixc(ac2, "#ffffff", 0.5); g.beginPath(); g.arc(W * 0.78, gy * 0.28, 60, 0, Math.PI * 2); g.fill();
      [[0.2, 0.35, 0.5], [0.5, 0.22, 0.3]].forEach(function (c, i) { g.save(); g.translate(par(c[0]), 0); g.fillStyle = mixc(mixc(ac, fondo, 0.5), "#000000", 0.1 + i * 0.15); g.beginPath(); g.moveTo(-W, gy); for (var x = -W; x <= W * 2; x += 40) g.lineTo(x, gy - gy * c[2] * 0.4 - Math.sin(x * 0.004 + i * 2) * gy * c[1] * 0.35); g.lineTo(W * 2, gy); g.fill(); g.restore(); });
      suelo(g, S, W, H, gy, mixc(mixc(ac, fondo, 0.55), "#000000", 0.1));
      g.save(); g.translate(par(0.7), 0); for (var i = 0; i < 5; i++) { var tx2 = W * (0.1 + i * 0.23), th = 120 + 60 * hash2(i, 3, seed); g.fillStyle = "#5b3a24"; g.fillRect(tx2 - 9, gy - th, 18, th); g.fillStyle = mixc(mixc(ac, fondo, 0.4), "#000000", 0.15); g.beginPath(); g.arc(tx2, gy - th - 30, 62, 0, Math.PI * 2); g.fill(); } g.restore();
    },
    espacio: function (g, S, W, H, gy, par, seed) {
      var fondo = S.color("fondo"), ac = S.color("acento"), ac2 = S.color("acento2");
      g.fillStyle = mixc(fondo, "#000000", 0.55); g.fillRect(-W, -H, W * 3, H * 3);
      g.save(); g.translate(par(0.1), 0); g.fillStyle = "#ffffff"; for (var i = 0; i < 90; i++) { g.globalAlpha = 0.4 + 0.6 * hash2(i, 5, seed); g.fillRect(hash2(i, 1, seed) * W * 1.6 - W * 0.3, hash2(i, 2, seed) * gy, 3, 3); } g.globalAlpha = 1; g.restore();
      g.save(); g.translate(par(0.25), 0); g.fillStyle = mixc(ac2, fondo, 0.3); g.beginPath(); g.arc(W * 0.72, gy * 0.4, W * 0.18, 0, Math.PI * 2); g.fill(); g.strokeStyle = css(mixc(ac, "#ffffff", 0.4), 0.7); g.lineWidth = 8; g.beginPath(); g.ellipse(W * 0.72, gy * 0.4, W * 0.3, W * 0.06, -0.3, 0, Math.PI * 2); g.stroke(); g.restore();
      suelo(g, S, W, H, gy, mixc(fondo, ac, 0.22));
    },
    escritorio: function (g, S, W, H, gy, par, seed) {
      var fondo = S.color("fondo"), ac = S.color("acento"), ac2 = S.color("acento2");
      sky(g, S, W, H, gy, mixc(fondo, ac, 0.1), mixc(fondo, ac, 0.03)); suelo(g, S, W, H, gy, mixc(fondo, "#7a5230", 0.55));
      g.save(); g.translate(par(0.2), 0); g.fillStyle = mixc(fondo, "#000000", 0.55); PV.rrect(g, W * 0.15, gy * 0.22, W * 0.34, gy * 0.3, 12); g.fill(); g.fillStyle = mixc(ac, fondo, 0.4); g.fillRect(W * 0.165, gy * 0.24, W * 0.31, gy * 0.26); g.fillStyle = mixc(fondo, "#000000", 0.5); g.fillRect(W * 0.3, gy * 0.52, W * 0.04, gy * 0.14);
      g.fillStyle = mixc(ac2, fondo, 0.2); g.fillRect(W * 0.62, gy * 0.5, W * 0.16, gy * 0.07); g.fillStyle = mixc(ac, fondo, 0.2); g.fillRect(W * 0.63, gy * 0.43, W * 0.14, gy * 0.07); g.restore();
      g.fillStyle = mixc(fondo, "#3d2814", 0.7); g.fillRect(-W, gy - 26, W * 3, 40);
    },
  };
  function fondoGeneric(g, S, W, H, gy, par, seed, es, ctx) {
    var fondo = S.color("fondo"), col = es.colores || [fondo, mixc(fondo, S.color("acento"), 0.25)];
    if (es.fondo === "imagen") { var im = ctx.img(es.imagen); if (im) { var sc = Math.max(W * 1.2 / im.width, H * 1.2 / im.height); g.save(); g.translate(par(0.15), 0); g.drawImage(im, (W - im.width * sc) / 2, (H - im.height * sc) / 2, im.width * sc, im.height * sc); g.restore(); return; } }
    var gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, col[0]); gr.addColorStop(1, col[col.length - 1]); g.fillStyle = gr; g.fillRect(-W, -H, W * 3, H * 3);
    if (es.fondo === "patron") { g.fillStyle = css(S.color("texto"), 0.08); for (var y = -H; y < H * 2; y += 80) for (var x = -W; x < W * 2; x += 80) { g.beginPath(); g.arc(x + par(0.3) % 80, y, 5, 0, Math.PI * 2); g.fill(); } }
    suelo(g, S, W, H, gy, mixc(col[col.length - 1], "#000000", 0.3));
  }

  // ---------------------------------------------------------------- escenarios nuevos por código (capas con paralaje; la hora viene de la luz de la escena)
  var HORA_DE_LUZ = { dia: "dia", atardecer: "atardecer", noche: "noche", tenso: "penumbra", calido: "atardecer", amanecer: "amanecer", penumbra: "penumbra" };
  function skyHora(g, S, W, H, gy, hora, a, b) { var h = PV.atm.HORAS[hora] || PV.atm.HORAS.dia; sky(g, S, W, H, gy, a || h.cielo[0], b || h.cielo[1]); return h; }
  function arboleda(g, S, W, gy, par, seed, col, escala, f, n) {
    g.save(); g.translate(par(f), 0);
    for (var i = -2; i < n; i++) {
      var x = i * W * 0.2 + hash2(i, 3, seed) * W * 0.08, h = gy * (0.34 + 0.22 * hash2(i, 5, seed)) * escala, w = W * 0.075 * escala;
      g.fillStyle = col; g.fillRect(x - w * 0.12, gy - h * 0.6, w * 0.24, h * 0.6); g.beginPath(); g.arc(x, gy - h * 0.72, w * 0.95, 0, Math.PI * 2); g.arc(x - w * 0.55, gy - h * 0.55, w * 0.65, 0, Math.PI * 2); g.arc(x + w * 0.55, gy - h * 0.55, w * 0.65, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }
  ESCENARIO.bosque = function (g, S, W, H, gy, par, seed, t, luz) {
    var hora = HORA_DE_LUZ[luz] || "dia", hh = skyHora(g, S, W, H, gy, hora, mixc(S.color("acento"), "#9fd6b4", 0.6), "#e8f5d0"), noche = hora === "noche" || hora === "penumbra";
    var base = noche ? "#12312f" : "#2f6b4a";
    arboleda(g, S, W, gy, par, seed, mixc(base, "#ffffff", 0.35), 1.15, 0.15, 12); arboleda(g, S, W, gy, par, seed + 1, mixc(base, "#ffffff", 0.12), 1.0, 0.35, 11);
    suelo(g, S, W, H, gy, mixc(noche ? "#17402c" : "#4f8a3a", "#000000", 0.1));
    // rayos de luz desde arriba a la izquierda (la luz principal)
    if (!noche) { g.save(); g.globalAlpha = 0.14; g.fillStyle = hh.sol; for (var r = 0; r < 4; r++) { var rx = W * (0.1 + r * 0.22) + par(0.3); g.beginPath(); g.moveTo(rx, 0); g.lineTo(rx + W * 0.07, 0); g.lineTo(rx + W * 0.07 + gy * 0.45, gy); g.lineTo(rx + gy * 0.45 - W * 0.04, gy); g.closePath(); g.fill(); } g.restore(); }
    arboleda(g, S, W, gy, par, seed + 2, mixc(base, "#000000", 0.3), 1.45, 0.75, 8);
  };
  ESCENARIO.playa = function (g, S, W, H, gy, par, seed, t, luz) {
    var hora = HORA_DE_LUZ[luz] || "dia", hh = skyHora(g, S, W, H, gy, hora), hz = gy * 0.62, noche = hora === "noche";
    g.fillStyle = hh.sol; g.beginPath(); g.arc(W * 0.7 + par(0.1), hz - gy * 0.18, W * 0.05, 0, Math.PI * 2); g.fill();
    var mar = g.createLinearGradient(0, hz, 0, gy); mar.addColorStop(0, noche ? "#13306a" : "#2f93c6"); mar.addColorStop(1, noche ? "#1d4a8a" : "#59c2d9"); g.fillStyle = mar; g.fillRect(-W, hz, W * 3, gy - hz);
    g.strokeStyle = css("#ffffff", 0.45); g.lineWidth = 5; for (var i = 0; i < 6; i++) { var y = hz + (gy - hz) * (i + 1) / 7, off = par(0.12 + i * 0.03) + (t * (8 + i * 3)) % 120; g.beginPath(); for (var x = -W - 120; x < W * 2; x += 120) { g.moveTo(x + off, y); g.quadraticCurveTo(x + off + 30, y - 10, x + off + 60, y); } g.stroke(); }
    suelo(g, S, W, H, gy, mixc(noche ? "#4a4a68" : "#e6cf98", "#000000", 0.05));
    g.fillStyle = css("#ffffff", 0.7); g.fillRect(-W, gy - 6, W * 3, 8);
    g.save(); g.translate(par(0.85), 0); [0.12, 0.85].forEach(function (f, i) { var px = W * f, hgt = gy * (0.55 + 0.1 * i); g.strokeStyle = "#6b4a2a"; g.lineWidth = 16; g.beginPath(); g.moveTo(px, gy); g.quadraticCurveTo(px + 30, gy - hgt * 0.55, px + 10, gy - hgt); g.stroke(); g.fillStyle = noche ? "#15402a" : "#2f8f4a"; for (var l = 0; l < 6; l++) { var a = -Math.PI * 0.95 + l * Math.PI * 0.38; g.beginPath(); g.moveTo(px + 10, gy - hgt); g.quadraticCurveTo(px + 10 + Math.cos(a) * 90, gy - hgt + Math.sin(a) * 60 - 20, px + 10 + Math.cos(a) * 170, gy - hgt + Math.sin(a) * 110 + 30); g.quadraticCurveTo(px + 10 + Math.cos(a) * 90, gy - hgt + Math.sin(a) * 60 + 10, px + 10, gy - hgt); g.fill(); } }); g.restore();
  };
  ESCENARIO.aula = function (g, S, W, H, gy, par, seed, t, luz) {
    var fondo = S.color("fondo"), ac = S.color("acento"), noche = (HORA_DE_LUZ[luz] || "dia") === "noche";
    sky(g, S, W, H, gy, mixc(fondo, ac, noche ? 0.06 : 0.12), mixc(fondo, ac, 0.03)); suelo(g, S, W, H, gy, mixc("#8a5a34", fondo, 0.35));
    g.save(); g.translate(par(0.2), 0);
    g.fillStyle = mixc("#1f4d3a", fondo, 0.25); PV.rrect(g, W * 0.1, gy * 0.18, W * 0.5, gy * 0.38, 10); g.fill(); g.strokeStyle = "#8a6a44"; g.lineWidth = 14; g.stroke();
    g.fillStyle = css("#ffffff", 0.6); g.fillRect(W * 0.14, gy * 0.26, W * 0.2, 5); g.fillRect(W * 0.14, gy * 0.33, W * 0.3, 5); g.fillRect(W * 0.14, gy * 0.4, W * 0.16, 5);
    g.fillStyle = noche ? "#1b2750" : mixc("#bfe2ff", "#ffffff", 0.3); g.fillRect(W * 0.72, gy * 0.14, W * 0.2, gy * 0.42); g.strokeStyle = "#8a6a44"; g.lineWidth = 10; g.strokeRect(W * 0.72, gy * 0.14, W * 0.2, gy * 0.42); g.beginPath(); g.moveTo(W * 0.82, gy * 0.14); g.lineTo(W * 0.82, gy * 0.56); g.stroke();
    g.restore();
    g.save(); g.translate(par(0.55), 0); for (var i = 0; i < 6; i++) { var x = W * (0.02 + i * 0.2); g.fillStyle = mixc("#a8743e", "#000000", 0.2); g.fillRect(x, gy - 90, W * 0.14, 14); g.fillRect(x + 12, gy - 76, 12, 76); g.fillRect(x + W * 0.14 - 24, gy - 76, 12, 76); g.fillStyle = mixc(ac, "#ffffff", 0.3); g.fillRect(x + W * 0.04, gy - 108, W * 0.05, 18); } g.restore();
  };
  ESCENARIO.azotea = function (g, S, W, H, gy, par, seed, t, luz) {
    var hora = HORA_DE_LUZ[luz] || "dia", hh = skyHora(g, S, W, H, gy, hora), noche = hora === "noche" || hora === "penumbra";
    if (noche) { g.fillStyle = "#ffffff"; for (var s = 0; s < 70; s++) { g.globalAlpha = 0.3 + 0.7 * hash2(s, 2, seed); g.fillRect(hash2(s, 1, seed) * W * 1.4 - W * 0.2 + par(0.05), hash2(s, 3, seed) * gy * 0.5, 3, 3); } g.globalAlpha = 1; }
    [[0.25, 0.55, 0.28], [0.45, 0.4, 0.45]].forEach(function (cap, ci) {
      g.save(); g.translate(par(cap[0]), 0);
      for (var i = -2; i < 12; i++) {
        var bw = W * (0.1 + 0.06 * hash2(i, ci, seed)), bh = gy * (0.25 + cap[1] * hash2(i, ci + 9, seed)), bx = i * W * 0.15 + ci * 30;
        g.fillStyle = mixc(noche ? "#0f1636" : "#5a6a88", "#000000", cap[2] * 0.4 + ci * 0.15); g.fillRect(bx, gy - bh, bw, bh);
        for (var wy = gy - bh + 20; wy < gy - 26; wy += 40) for (var wx = bx + 12; wx < bx + bw - 18; wx += 30) if (hash2(wx | 0, wy | 0, seed) > (noche ? 0.45 : 0.9)) { g.fillStyle = css("#ffd98a", 0.9); g.fillRect(wx, wy, 12, 18); }
      }
      g.restore();
    });
    suelo(g, S, W, H, gy, mixc(noche ? "#2a2f44" : "#7a8294", "#000000", 0.1));
    g.fillStyle = mixc("#4a4f62", "#000000", 0.2); g.fillRect(-W, gy - 70, W * 3, 24);
    g.save(); g.translate(par(0.9), 0); g.fillStyle = mixc("#5a5f72", "#000000", 0.3); g.fillRect(W * 0.78, gy - 240, 150, 170); g.fillRect(W * 0.8, gy - 70, 14, 70); g.fillRect(W * 0.86, gy - 70, 14, 70); g.restore();
  };
  /** Los escenarios de pixel art: el paisaje se pinta en una rejilla de píxeles (1 píxel = 8 del video) y se estira sin suavizar. */
  function pixelEscenario(tipo) {
    return function (g, S, W, H, gy, par, seed, t, luz) {
      var esc = 8, pw = Math.ceil(W * 3 / esc), ph = Math.ceil(H / esc);
      var c = PV.atm.pixel.pintar(tipo, { pw: pw, ph: ph, t: t || 0, u: PV.atm.fase(t || 0, 4), periodo: 4, hora: HORA_DE_LUZ[luz] || "dia", par: par(0.5) / esc, semilla: seed });
      g.save(); g.imageSmoothingEnabled = false; g.drawImage(c, -W, 0, pw * esc, ph * esc); g.restore();
    };
  }
  ESCENARIO["bosque-pixel"] = pixelEscenario("bosque");
  ESCENARIO["rio-pixel"] = pixelEscenario("rio");

  // ---------------------------------------------------------------- el formato «historia»
  function seg(list, t) { for (var i = 0; i < list.length; i++) if (t >= list[i].t0 && t < list[i].t1) return list[i]; return null; }
  function xPersonaje(h, q, t) {
    var tr = h.tray[q] || [], x = null;
    for (var i = 0; i < tr.length; i++) { var s = tr[i]; if (t < s.t0) break; if (t >= s.t1) x = s.x1; else { x = s.x0 + (s.x1 - s.x0) * EASE((t - s.t0) / Math.max(1e-6, s.t1 - s.t0)); break; } }
    return x === null ? (tr.length ? tr[0].x0 : 0.5) : x;
  }
  function visible(h, q, t) { var v = h.vis[q] || []; for (var i = 0; i < v.length; i++) if (t >= v[i][0] && t <= v[i][1]) return true; return false; }
  function ultimoPor(lista, t) { var r = null; for (var i = 0; i < lista.length; i++) if (lista[i].t <= t) r = lista[i]; else break; return r; }
  var ACCIONES = { lanzar: 1, golpear: 1, atrapar: 1, esquivar: 1, festejar: 1 };
  PV.cajas = PV.cajas || [];

  F.historia = function (g, d, S, L, len, ctx) {
    var h = ctx.h, His = ctx.historia, W = L.W, H = L.H, vertical = H >= W, fps = PV.env().fps || 30;
    if (!h || !His) throw new Error("La escena de historia no tiene su línea de tiempo: el guion debe llevar «historia».");
    var gy = Math.round(H * (vertical ? 0.78 : 0.8)), ch = H * (vertical ? 0.34 : 0.5), k = ch / 290, seed = ctx.semilla || 0, sg = L.seguro, sgcy = sg.y + sg.h / 2;
    var escen = His.escenarios.filter(function (e) { return e.id === h.escenario; })[0] || His.escenarios[0], luz = LUZ[h.luz] || LUZ.dia, atm = ctx.atm || null;
    var pers = {}; His.personajes.forEach(function (p) { pers[p.id] = p; });
    var wx = function (xf) { return W * (0.06 + 0.88 * xf); };
    var ev = [];
    var gmax = Math.min(sg.w * 0.62, 640), globos = h.hab.map(function (hb) { var l = S.flujo(g, hb.texto, { maxW: gmax, maxH: H * 0.22, max: 52, min: 28, role: "sans", weight: 700, lh: 1.14, upper: false }); l.dx = (gmax - l.w) / 2; return l; });
    var conVoz = h.hab.length > 0 && h.hab.every(function (hb) { return !!hb.env; }), modoG = His.globos || "auto", usaGlobos = modoG === "si" || (modoG === "auto" && !conVoz);
    var titulos = h.tit.map(function (tt) { return { tt: tt, lay: S.flujo(g, tt.titulo, { maxW: sg.w, maxH: H * 0.3, max: 120, min: 48, role: "display", lh: 1.06 }), sub: tt.texto ? S.flujo(g, tt.texto, { maxW: sg.w, maxH: H * 0.12, max: 48, min: 28, role: "sans", weight: 600, lh: 1.2, upper: false }) : null }; });
    Object.keys(h.tray).forEach(function (q) { h.tray[q].forEach(function (s2) { if (s2.modo !== "fija") ev.push({ at: s2.t0, kind: "tick", gain: 0.5 }); }); });
    h.tit.forEach(function (tt) { ev.push({ at: tt.t0, kind: "golpe", gain: 0.6 }); });
    h.ges.forEach(function (gs) { if (ACCIONES[gs.g] && gs.contacto !== undefined && gs.quien) ev.push({ at: gs.contacto + (gs.detencion || 0) / fps, kind: gs.g === "festejar" ? "enfasis" : "impacto", gain: 0.7 }); });
    function hablaDe(q, t) { for (var i = 0; i < h.hab.length; i++) { var hb = h.hab[i]; if (hb.quien === q && t >= hb.t0 && t < hb.t1) return hb; } return null; }
    function ampDe(hb, t) { if (!hb) return 0; if (hb.env) return PD.ampEn(hb.env, t - hb.t0); var u = t - hb.t0; return 0.45 + 0.35 * Math.sin(u * 17) * Math.sin(u * 5.3 + 1); }
    function hablaCualquiera(t) { for (var i = 0; i < h.hab.length; i++) if (t >= h.hab[i].t0 && t < h.hab[i].t1) return h.hab[i]; return null; }
    function enFondo(q, t) { var p = ultimoPor(h.plano && h.plano[q] || [], t); return !!(p && p.f); }
    var escF = function (q, t) { return k * (enFondo(q, t) ? 0.82 : 1); }, gyQ = function (q, t) { return gy - (enFondo(q, t) ? H * 0.03 : 0); };
    /** Caja de un personaje en el mundo: de la coronilla (con sombrero o antenas) al pecho, y su ancho de cuerpo. */
    function caja(q, t) {
      var P = pers[q], a = (P.apariencia && P.apariencia.altura) || 1, kk = escF(q, t), px = wx(xPersonaje(h, q, t)), g0 = gyQ(q, t), top = P.tipo === "vector" ? 207 + 120 * a : 300;
      return { q: q, x0: px - 80 * kk, x1: px + 80 * kk, b0: px - 58 * kk * ((P.apariencia && P.apariencia.ancho) || 1), b1: px + 58 * kk * ((P.apariencia && P.apariencia.ancho) || 1), y0: g0 - top * kk, y1: g0, pecho: g0 - 70 * kk, cintura: g0 - 20 * kk };
    }
    function presentes(t) { return Object.keys(h.tray).filter(function (q) { return visible(h, q, t); }); }
    function centro(t) { var xs = presentes(t).map(function (q) { return xPersonaje(h, q, t); }); return xs.length ? wx((Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2) : W / 2; }
    /** Cámara que ENCUADRA: la caja (cabeza a pecho) entra completa en la zona segura; con dos personajes cerca, el encuadre incluye a los dos o corta limpio al que no cabe. */
    function encuadre(cajas, zmax, abajo) {
      var x0 = Math.min.apply(null, cajas.map(function (c) { return c.x0; })), x1 = Math.max.apply(null, cajas.map(function (c) { return c.x1; })), y0 = Math.min.apply(null, cajas.map(function (c) { return c.y0; })), y1 = Math.max.apply(null, cajas.map(function (c) { return abajo === "cintura" ? c.cintura : c.pecho; }));
      var z = Math.min(sg.w * 0.88 / (x1 - x0), sg.h * 0.8 / (y1 - y0), zmax);
      return { z: z, fx: (x0 + x1) / 2, fy: (y0 + y1) / 2 - (sgcy - H / 2) / z };
    }
    function objetivo(c, t, p) {
      var hc = hablaCualquiera(t), q = c.quien || (hc && hc.quien), vis = presentes(t), z = 1, fx = W / 2, fy = H / 2, pq = q && visible(h, q, t) ? q : null;
      switch (c.tipo) {
        case "plano-medio": case "primer-plano": {
          if (!pq) { var cc = centro(t); z = c.tipo === "primer-plano" ? 1.6 : 1.25; fx = cc; fy = gy - ch * 0.5; break; }
          var par = null; h.ges.forEach(function (gs) { if (ACCIONES[gs.g] && gs.hacia && t >= gs.t0 && t <= gs.t1 && (gs.quien === pq || gs.hacia === pq)) par = gs.quien === pq ? gs.hacia : gs.quien; });
          var cercanos = vis.filter(function (o) { return o !== pq && !seg(h.tray[o].filter(function (s2) { return s2.modo !== "fija"; }), t) && Math.abs(xPersonaje(h, o, t) - xPersonaje(h, pq, t)) * W * 0.88 < W * 0.42; }), zmax = c.tipo === "primer-plano" ? 2.3 : 1.7, ab = c.tipo === "primer-plano" ? "pecho" : "cintura";
          if (par && visible(h, par, t) && cercanos.indexOf(par) < 0) cercanos.push(par);          // en una acción entre dos, el encuadre lleva a los dos
          var e = encuadre([caja(pq, t)].concat(cercanos.map(function (o) { return caja(o, t); })), zmax, ab);
          // si el encuadre deja a otro personaje cortado a medias por el borde, se suma al encuadre (hasta que nadie quede cortado); si así ya no cabe a z >= 1, plano general
          for (var it = 0; it < 4; it++) {
            var vw = W / e.z, vl = e.fx - vw / 2, vr = e.fx + vw / 2, corta = vis.filter(function (o) { if (o === pq || cercanos.indexOf(o) >= 0 || seg(h.tray[o].filter(function (s2) { return s2.modo !== "fija"; }), t)) return false; var b = caja(o, t); return b.x1 > vl && b.x0 < vr && (b.x0 < vl || b.x1 > vr); });
            if (!corta.length) break; cercanos = cercanos.concat(corta); e = encuadre([caja(pq, t)].concat(cercanos.map(function (o) { return caja(o, t); })), zmax, ab);
          }
          if (cercanos.length && e.z < 1) e = encuadre([caja(pq, t)].concat(cercanos.map(function (o) { return caja(o, t); })), 1, "cintura");
          if (par && e.z < 1) e.z = Math.max(0.8, e.z);
          z = e.z; fx = e.fx; fy = e.fy; break;
        }
        case "acercar": { var cq = pq ? caja(pq, t).x0 / 2 + caja(pq, t).x1 / 2 : centro(t); z = 1 + 0.6 * EASE(p); fx = cq; fy = gy - ch * (0.5 + 0.2 * p) - (sgcy - H / 2) / z * 0.5; break; }
        case "alejar": z = 1.7 - 0.7 * EASE(p); fx = (pq ? wx(xPersonaje(h, pq, t)) : centro(t)) * (1 - p) + W / 2 * p; fy = (gy - ch * 0.55) * (1 - p) + (H / 2) * p; break;
        case "paneo": z = 1.3; fx = W * (0.36 + 0.28 * p); fy = gy - ch * 0.5; break;
        case "seguimiento": { var e2 = encuadre([caja(pq || vis[0] || Object.keys(h.tray)[0], t)], 1.5, "cintura"); z = Math.max(1.3, e2.z); fx = e2.fx; fy = e2.fy; break; }
        case "sacudida": z = 1.12; fx = W / 2 + 8 * Math.sin(t * 41); fy = H / 2 + 6 * Math.sin(t * 53 + 1); break;
        default: z = 1; fx = W / 2; fy = H / 2;
      }
      return { z: z, fx: Math.max(-W + W / (2 * z), Math.min(2 * W - W / (2 * z), fx)), fy: Math.max(-H * 0.3 + H / (2 * z), Math.min(H * 1.2 - H / (2 * z), fy)) };
    }
    function camara(t) {
      var i = 0; for (; i < h.cam.length; i++) if (t < h.cam[i].t1) break; i = Math.min(i, h.cam.length - 1);
      var c = h.cam[i], p = (t - c.t0) / Math.max(1e-6, c.t1 - c.t0), now = objetivo(c, t, Math.max(0, Math.min(1, p)));
      if (i > 0) { var pc = h.cam[i - 1], prev = objetivo(pc, pc.t1 - 1e-3, 1), u = EASE(Math.max(0, Math.min(1, (t - c.t0) / 0.55))); return { z: prev.z + (now.z - prev.z) * u, fx: prev.fx + (now.fx - prev.fx) * u, fy: prev.fy + (now.fy - prev.fy) * u }; }
      return now;
    }
    function dibujaPersonaje(g, q, t, cam) {
      var P = pers[q], xf = xPersonaje(h, q, t), px = wx(xf), kk = escF(q, t), g0 = gyQ(q, t), mv = seg(h.tray[q].filter(function (s2) { return s2.modo !== "fija"; }), t), camina = !!mv;
      var miras = ultimoPor(h.mira[q] || [], t), dirm = miras ? miras.d : 1, ex = ultimoPor(h.exp[q] || [], t), expr = ex ? ex.e : "neutral", gg = null, pose = null, ga = null;
      for (var i = 0; i < h.ges.length; i++) {
        var gs = h.ges[i]; if (gs.quien !== q || t < gs.t0 || t > gs.t1) continue;
        if (ACCIONES[gs.g]) { ga = gs; var crel = (gs.contacto === undefined ? gs.t0 + 0.5 : gs.contacto) - gs.t0, u2 = PV.mov.detener(t - gs.t0, crel, gs.detencion || 0, fps); pose = PV.mov.pose(gs.g, u2, { contacto: crel }); }
        else gg = { g: gs.g, q: (t - gs.t0) / Math.max(0.3, gs.t1 - gs.t0) };
      }
      var hb = hablaDe(q, t), amp = ampDe(hb, t), ph = (hash2(q.length * 7 + (P.nombre || "").length, 3, seed) * 3) % 3.3, bl = ((t + ph) % 3.3) < 0.14 ? Math.sin(((t + ph) % 3.3) / 0.14 * Math.PI) : 0;
      var rim = P.luz || luz.rim;
      if (atm) PV.atm.sombra(g, atm, px, g0 + 2, ch * 0.3 * kk / k, ch * kk / k, HORA_DE_LUZ[h.luz] || "dia"); else { g.fillStyle = "rgba(0,0,0," + luz.sombra + ")"; g.beginPath(); g.ellipse(px, g0 + 8, ch * 0.28 * kk / k, ch * 0.05, 0, 0, Math.PI * 2); g.fill(); }
      if (P.luz) PV.atm.luzPropia(g, px, g0 + 6, ch * 0.9 * kk / k, P.luz, 0.55);
      g.save(); g.translate(px, g0); g.scale(kk * dirm, kk);
      if (P.tipo === "vector") PV.titere(g, P.apariencia || {}, { t: t + ph, exp: expr, amp: amp, hablando: !!hb, camina: camina, gesto: gg, pose: pose, parpadeo: bl, mira: 1, rim: rim });
      else if (P.tipo === "3d") {
        var c3 = ctx.chars && ctx.chars[q], sq3 = 1 + amp * 0.05, bob3 = camina ? 0 : Math.sin(t * 1.6) * 2, salto3 = gg && gg.g === "asentir" ? Math.sin(gg.q * Math.PI * 4) * 6 : (pose && pose.dy) || 0;
        if (c3 && c3.inst) {
          var clip = PV.clip3d(camina, gg ? gg.g : (ga && ga.g === "festejar" ? "saltar" : null)), ds = c3.inst.dur[clip] || 1, tt3 = gg && (clip === "wave" || clip === "celebrate") ? gg.q * ds : t + ph;
          g.translate(0, bob3 + salto3); if (pose) { g.translate(pose.dx || 0, 0); g.rotate(pose.lean || 0); g.scale(pose.sx || 1, pose.sy || 1); } g.scale(1 / sq3, sq3);
          PV.dibujar3d(g, c3.inst, { clip: clip, tiempo: tt3, alto: 215, luz: { tinte: luz.tinte, rim: rim } });
          if (hb && amp > 0.08) { g.strokeStyle = "rgba(255,255,255,0.8)"; g.lineWidth = 6; g.lineCap = "round"; for (var q3 = 0; q3 < 2; q3++) { g.globalAlpha = Math.min(1, amp) * (q3 ? 0.5 : 0.9); g.beginPath(); g.arc(70, -250, 26 + q3 * 18 + amp * 10, -0.9, 0.9); g.stroke(); } g.globalAlpha = 1; }
        }
      } else {
        var ci = ctx.chars && ctx.chars[q], im = ci && (ci.exps[expr] || ci.exps.neutral || ci.exps[Object.keys(ci.exps)[0]]);
        if (im) {
          var hh = 290, ww = hh * im.width / im.height, bob = camina ? -Math.abs(Math.sin(t * 9)) * 9 : Math.sin(t * 1.6) * 2, salto = (gg && gg.g === "saltar" ? -Math.sin(gg.q * Math.PI) * 70 : 0) + (pose ? (pose.dy || 0) : 0), sq = 1 + amp * 0.05;
          g.translate(pose ? pose.dx || 0 : 0, bob + salto); g.rotate(Math.sin(t * 1.3) * 0.02 + (hb ? Math.sin(t * 9) * 0.03 * amp : 0) + (camina ? Math.sin(t * 9) * 0.04 : 0) + (pose ? pose.lean || 0 : 0));
          g.scale((1 / sq) * (pose ? pose.sx || 1 : 1), sq * (pose ? pose.sy || 1 : 1)); g.drawImage(im, -ww / 2, -hh, ww, hh);
        }
      }
      g.restore();
      if (PV.recording && PV.cajas) { var b = caja(q, t), sx = function (x) { return W / 2 + (x - cam.fx) * cam.z; }, sy = function (y) { return H / 2 + (y - cam.fy) * cam.z; }; PV.cajas.push({ q: q, x0: sx(b.x0), x1: sx(b.x1), b0: sx(b.b0), b1: sx(b.b1), y0: sy(b.y0), y1: sy(b.y1), pecho: sy(b.pecho), mueve: camina }); }
      return { q: q, x: px, y: gy - ch * 1.02 };
    }
    /** Objetos de las acciones (proyectil con estela, chispa, onda, confeti). Se dibujan en el mundo, sobre los personajes. */
    function efectos(g, t) {
      var ac = S.color("acento"), ac2 = S.color("acento2");
      h.ges.forEach(function (gs) {
        if (!ACCIONES[gs.g] || gs.contacto === undefined) return;
        var hold = (gs.detencion || 0) / fps, tq = t - gs.t0, crel = gs.contacto - gs.t0, te = PV.mov.detener(tq, crel, gs.detencion || 0, fps), apos = t - (gs.contacto + hold);
        if (t < gs.t0 || t > gs.t1 + 0.6) return;
        var q = gs.quien, kk = escF(q, t), dir = (ultimoPor(h.mira[q] || [], t) || { d: 1 }).d, px = wx(xPersonaje(h, q, t)), g0 = gyQ(q, t), a = (pers[q].apariencia && pers[q].apariencia.altura) || 1, topB = -(46 + 120 * a);
        if (gs.g === "festejar") {
          for (var i = 0; i < 16; i++) { var u0 = (te * 1.3 + hash2(i, 1, seed)) % 1, cx = px + (hash2(i, 2, seed) - 0.5) * ch * 0.9, cy = g0 - ch * (1.0 + 0.2 * hash2(i, 3, seed)) + u0 * ch * 0.8; g.save(); g.translate(cx, cy); g.rotate(u0 * 9 + i); g.fillStyle = [ac, ac2, S.color("texto")][i % 3]; g.globalAlpha = Math.min(1, te / 0.2) * (1 - Math.max(0, tq - 1.2) / 0.4); g.fillRect(-7 * kk / k, -3 * kk / k, 14 * kk / k, 6 * kk / k); g.restore(); }
          return;
        }
        var hand = function (th) { return { x: px + dir * (50 + Math.sin(th) * 74) * kk, y: g0 + (topB + 24 + Math.cos(th) * 74) * kk }; };
        if (gs.g === "lanzar" && gs.hacia && visible(h, gs.hacia, t)) {
          var b = { x: wx(xPersonaje(h, gs.hacia, t)) - dir * 24 * escF(gs.hacia, t), y: gyQ(gs.hacia, t) - 130 * escF(gs.hacia, t) }, a0 = hand(2.3), rel = gs.t0 + 0.58, alto = Math.abs(b.x - a0.x) * 0.22 + 70 * kk;
          if (apos < 0.001) PV.mov.proyectil(g, a0, b, gs.t0 + te, rel, gs.t0 + crel, alto, 18 * kk, ac);
          PV.mov.chispa(g, b.x, b.y, apos, ac, 70 * kk, 0.32); PV.mov.onda(g, b.x, b.y, apos, ac2, 60 * kk, 0.45);
        } else if (gs.g === "golpear") {
          var hp = hand(1.6); PV.mov.chispa(g, hp.x + dir * 20 * kk, hp.y, apos, ac, 80 * kk, 0.3); PV.mov.onda(g, hp.x + dir * 20 * kk, hp.y, apos, ac2, 70 * kk, 0.45);
        } else if (gs.g === "atrapar") { var hp2 = hand(1.5); PV.mov.chispa(g, hp2.x + dir * 14 * kk, hp2.y, apos, ac, 46 * kk, 0.25); }
      });
    }
    return {
      ev: ev,
      draw: function (g, t) {
        var cam = camara(t), par = function (f) { return (cam.fx - W / 2) * f; };
        g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip();
        g.translate(W / 2, H / 2); g.scale(cam.z, cam.z); g.translate(-cam.fx, -cam.fy);
        var fn = ESCENARIO[escen.fondo];
        if (fn) fn(g, S, W, H, gy, par, seed, t, h.luz); else fondoGeneric(g, S, W, H, gy, par, seed, escen, ctx);
        var hab = hablaCualquiera(t), orden = presentes(t).sort(function (a, b) { return (enFondo(b, t) ? 1 : 0) - (enFondo(a, t) ? 1 : 0) || (hab && hab.quien === a ? 1 : 0) - (hab && hab.quien === b ? 1 : 0) || xPersonaje(h, a, t) - xPersonaje(h, b, t); });
        var cabezas = [];
        orden.forEach(function (q) { cabezas.push(dibujaPersonaje(g, q, t, cam)); });
        efectos(g, t);
        g.restore();
        if (luz.tinte) { g.save(); g.globalCompositeOperation = "multiply"; g.globalAlpha = luz.tinte[1]; g.fillStyle = luz.tinte[0]; g.fillRect(0, 0, W, H); g.restore(); }
        var vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.78); vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0," + luz.vineta + ")"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
        h.hab.forEach(function (hb, i) {
          var sig = h.hab[i + 1];
          if (t < hb.t0 - 0.05 || (sig && t >= sig.t0 - 0.05)) return;          // el globo queda hasta que habla otro o termina la escena
          var lay = globos[i], prog = Math.max(0, Math.min(1, (t - hb.t0) / Math.max(0.3, hb.t1 - hb.t0 - 0.2))), n = Math.max(1, Math.ceil(lay.n * (usaGlobos ? prog : 1)));
          if (hb.quien === null) {
            if (!usaGlobos) return;       // con globos «no» el narrador no dibuja caja (su línea va en el subtítulo); antes sin voz se dibujaba igual
            var bw = lay.w + 60, bh = lay.h + 36, bx = sg.x + (sg.w - bw) / 2, by = sg.y + sg.h - bh - 8;
            S.caja(g, { x: bx, y: by, w: bw, h: bh }, { fill: S.color("fondo", 0.86), radio: 22, borde: 0, sombra: false });
            lay.words.slice(0, n).forEach(function (w) { S.txt(g, w.t, { x: bx + 30 + w.x - lay.dx, y: by + 18 + w.y, size: lay.size, role: "sans", weight: 700, color: S.color("texto") }); });
            return;
          }
          if (!usaGlobos) return;
          var cb = cabezas.filter(function (c) { return c.q === hb.quien; })[0]; if (!cb) return;
          var sx = W / 2 + (cb.x - cam.fx) * cam.z, sy = H / 2 + (cb.y - cam.fy) * cam.z, bw2 = lay.w + 56, bh2 = lay.h + 40;
          var bx2 = Math.max(sg.x, Math.min(sg.x + sg.w - bw2, sx - bw2 / 2)), by2 = Math.max(sg.y, Math.min(sg.y + sg.h - bh2 - 30, sy - bh2 - 36));
          g.save(); g.fillStyle = S.color("texto"); g.strokeStyle = S.color("fondo"); g.lineWidth = 5; PV.rrect(g, bx2, by2, bw2, bh2, 26); g.fill(); g.stroke();
          g.beginPath(); var tx3 = Math.max(bx2 + 30, Math.min(bx2 + bw2 - 30, sx)); g.moveTo(tx3 - 14, by2 + bh2 - 1); g.lineTo(sx, by2 + bh2 + 30); g.lineTo(tx3 + 14, by2 + bh2 - 1); g.closePath(); g.fill(); g.restore();
          lay.words.slice(0, n).forEach(function (w) { S.txt(g, w.t, { x: bx2 + 28 + w.x - lay.dx, y: by2 + 20 + w.y, size: lay.size, role: "sans", weight: 700, color: S.color("fondo") }); });
        });
        titulos.forEach(function (tc) {
          if (t < tc.tt.t0 || t > tc.tt.t1) return;
          if (tc.tt.cartel) {       // dato de la escena: cartel compacto arriba de la zona segura, encima de todo y sin velo (no tapa a nadie)
            var ca = Math.min(1, (t - tc.tt.t0) / 0.25), sz = Math.min(96, tc.lay.size), wc = Math.min(sg.w, S.medir(g, tc.tt.titulo, sz, "display") + 80), hc = sz * 1.35, xc = sg.x + (sg.w - wc) / 2, yc = sg.y + 10;
            g.save(); g.globalAlpha *= ca; g.fillStyle = S.color("fondo", 0.86); PV.rrect(g, xc, yc, wc, hc, 22); g.fill();
            S.txt(g, tc.tt.titulo, { x: xc + wc / 2, y: yc + hc * 0.74, size: sz, role: "display", align: "center", color: S.color("acento"), maxW: wc - 40 }); g.restore();
            return;
          }
          var a = Math.min(1, (t - tc.tt.t0) / 0.3, (tc.tt.t1 - t) / 0.3); g.save(); g.globalAlpha *= Math.max(0, a);
          g.fillStyle = S.color("fondo", 0.72); g.fillRect(0, 0, W, H);
          var by3 = sg.y + (sg.h - tc.lay.h - (tc.sub ? 30 + tc.sub.h : 0)) / 2;
          tc.lay.words.forEach(function (w) { S.txt(g, w.t, { x: sg.x + w.x, y: by3 + w.y, size: tc.lay.size, role: "display", color: S.color(w.hi ? "acento" : "texto") }); });
          if (tc.sub) tc.sub.words.forEach(function (w) { S.txt(g, w.t, { x: sg.x + w.x, y: by3 + tc.lay.h + 30 + w.y, size: tc.sub.size, role: "sans", weight: 600, color: S.color("texto", 0.85) }); });
          g.restore();
        });
      },
      info: function (t) { var c = camara(t); return { camara: c, personajes: presentes(t).map(function (q) { var b = caja(q, t); return { q: q, x: wx(xPersonaje(h, q, t)), caja: b }; }) }; },
    };
  };

  // ---------------------------------------------------------------- personajes 3D (three.js con WebGL por software; sin GPU, sin red)
  var T3 = { gltf: {}, rend: null, canvas: null, TH: null };
  PV.gltf3d = T3.gltf;        // los GLB ya leídos (id → GLTF): también los usa la capa 3D (pradera-capa3d.js)
  var SPRITE = 512;
  /** Carga three.js (un solo archivo del paquete) y lee los modelos GLB que pide la historia ({id: base64}). */
  PV.preparar3d = async function (modelos) {
    var ids = Object.keys(modelos || {}); if (!ids.length) return;
    if (!root.PraderaThree) {
      await new Promise(function (res, rej) {
        var s = document.createElement("script"); s.src = new URL("../vendor/pradera-three.js", document.baseURI).href;
        s.onload = res; s.onerror = function () { rej(new Error("No pude cargar el motor 3D (vendor/pradera-three.js). Reinstala la extensión.")); }; document.head.appendChild(s);
      });
    }
    var TH = T3.TH = root.PraderaThree;
    if (!T3.rend) {
      T3.canvas = document.createElement("canvas"); T3.canvas.width = T3.canvas.height = SPRITE;
      try { T3.rend = new TH.THREE.WebGLRenderer({ canvas: T3.canvas, alpha: true, antialias: true, premultipliedAlpha: true }); } catch (e) { throw new Error("Este navegador no pudo iniciar WebGL para los personajes 3D: " + (e && e.message || e)); }
      T3.rend.setSize(SPRITE, SPRITE, false); T3.rend.setClearColor(0x000000, 0);
    }
    for (var i = 0; i < ids.length; i++) {
      if (T3.gltf[ids[i]]) continue;
      var bin = atob(modelos[ids[i]]), u8 = new Uint8Array(bin.length); for (var k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
      T3.gltf[ids[i]] = await new Promise(function (res, rej) { new TH.GLTFLoader().parse(u8.buffer, "", res, rej); });
    }
  };
  /** Una copia del modelo con su cámara, sus luces y su mezclador de animaciones (cada personaje tiene la suya). */
  function instancia3d(id) {
    var g = T3.gltf[id], TH = T3.TH; if (!g) return null;
    var THREE = TH.THREE, scene = new THREE.Scene(), model = TH.SkeletonUtils.clone(g.scene), box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    var s = 2 / Math.max(size.x, size.y, size.z, 0.0001); model.scale.setScalar(s); model.position.set(-c.x * s, -box.min.y * s, -c.z * s);
    var pivote = new THREE.Group(); pivote.add(model); scene.add(pivote);
    var amb = new THREE.AmbientLight(0xffffff, 0.9), key = new THREE.DirectionalLight(0xffffff, 2.1), rim = new THREE.DirectionalLight(0xffffff, 0); key.position.set(3, 5, 4); rim.position.set(-4, 3, -3); scene.add(amb, key, rim);
    var cam = new THREE.PerspectiveCamera(26, 1, 0.1, 50); cam.position.set(0, 1, 5.2); cam.lookAt(0, 1, 0);
    var mixer = new THREE.AnimationMixer(model), acciones = {};
    g.animations.forEach(function (a) { acciones[a.name] = mixer.clipAction(a); });
    return { id: id, THREE: THREE, scene: scene, cam: cam, pivote: pivote, mixer: mixer, acciones: acciones, amb: amb, key: key, rim: rim, clips: g.animations.map(function (a) { return a.name; }), dur: g.animations.reduce(function (m, a) { m[a.name] = a.duration; return m; }, {}) };
  }
  /** Dibuja el personaje 3D con los pies en (0,0) y `alto` de alto, en el instante dado de su clip. o: { clip, tiempo, giro, luz } */
  PV.dibujar3d = function (g, inst, o) {
    if (!inst) return;
    var THREE = inst.THREE, nombre = inst.acciones[o.clip] ? o.clip : (inst.acciones.idle ? "idle" : inst.clips[0]), act = inst.acciones[nombre];
    inst.mixer.stopAllAction();
    if (act) { act.reset(); act.play(); inst.mixer.setTime(Math.max(0, o.tiempo)); }
    inst.pivote.rotation.y = o.giro === undefined ? (inst.id === "samoyedo" ? -1 : 1) * Math.PI * 0.42 : o.giro;      // cada modelo mira hacia un lado de fábrica: se normaliza a «mira a la derecha»
    var L = o.luz || {}, tinte = L.tinte ? new THREE.Color(L.tinte[0]) : null, blanco = new THREE.Color(0xffffff);
    inst.key.color.copy(tinte ? blanco.clone().lerp(tinte, L.tinte[1] * 0.8) : blanco); inst.key.intensity = L.tinte ? 2.1 - L.tinte[1] * 1.2 : 2.2;
    inst.amb.intensity = L.tinte ? 0.9 - L.tinte[1] * 0.45 : 0.95; inst.amb.color.copy(tinte ? blanco.clone().lerp(tinte, L.tinte[1]) : blanco);
    if (L.rim) { inst.rim.color.set(L.rim); inst.rim.intensity = 2.2; } else inst.rim.intensity = 0;
    T3.rend.render(inst.scene, inst.cam);
    var S = o.alto * 1.2;                                   // el cuadro de 512 px cubre 2,4 unidades; el personaje mide 2: sus pies quedan a 0,9167 del alto del cuadro
    g.drawImage(T3.canvas, -S / 2, -S * 0.9167, S, S);
  };
  /** Los clips que usa cada acción: caminar = walk, saludar = wave, saltar = celebrate; el resto, idle. */
  PV.clip3d = function (camina, gesto) { return camina ? "walk" : gesto === "saludar" ? "wave" : gesto === "saltar" ? "celebrate" : "idle"; };
})(typeof window !== "undefined" ? window : globalThis);
