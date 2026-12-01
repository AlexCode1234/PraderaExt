/*
 * Pradera · biblioteca común de animación (entradas, énfasis y transiciones entre escenas). Todo es función pura del
 * progreso `p` (0..1) o del tiempo: sin estado entre cuadros, sin Date.now ni animaciones CSS, así dos renders salen iguales.
 *
 *   PV.ease.{spring,elastic,outBounce,steps,snap}                      curvas extra (las de siempre siguen en PV.ease)
 *   PV.anim.entrada(tipo, p, opts)  → { a, dx, dy, sx, sy, rot, clip }  tipos: PV.anim.ENTRADAS
 *   PV.anim.aplicar(g, r, bbox, fn) dibuja fn() con esa transformación alrededor del centro de bbox (y su recorte)
 *   PV.anim.enfasis(tipo, q, opts)  → { sx, sy, dx, dy, flash, p }       q = segundos desde que empieza el énfasis; tipos: PV.anim.ENFASIS
 *   PV.anim.transicion(tipo, g, A, B, p, W, H, opts)                     compone dos lienzos fuera de pantalla; tipos: PV.anim.TRANSICIONES
 *   PV.anim.KIND                    qué evento de sonido dispara cada animación (el kit del estilo lo traduce a un efecto)
 */
(function (root) {
  "use strict";
  var PV = root.PraderaVideo;
  if (!PV || PV.anim) return;
  var clamp = PV.clamp, lerp = PV.lerp, ease = PV.ease;

  // ---- curvas extra
  ease.outBounce = function (t) { var n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375; return n * (t -= 2.625 / d) * t + 0.984375; };
  ease.elastic = function (t) { if (t <= 0) return 0; if (t >= 1) return 1; return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3) + 1; };
  /** Resorte amortiguado analítico (sin estado): zeta < 1 rebota, omega = rapidez. */
  ease.spring = function (t, zeta, omega) {
    zeta = zeta === undefined ? 0.55 : zeta; omega = omega || 14; if (t <= 0) return 0;
    if (zeta >= 1) return 1 - Math.exp(-omega * t) * (1 + omega * t);
    var wd = omega * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + (zeta * omega / wd) * Math.sin(wd * t));
  };
  ease.steps = function (t, n) { n = n || 6; return Math.min(1, Math.floor(t * n) / (n - 1 || 1)); };
  ease.snap = function (t) { return t < 0.5 ? 0.5 * Math.pow(2 * t, 3) : 1 - 0.5 * Math.pow(2 - 2 * t, 3); };

  var A = PV.anim = {};
  var DIRS = { arriba: [0, -1], abajo: [0, 1], izq: [-1, 0], der: [1, 0] };

  // ---- entradas (descriptores de transformación; aplicar() los dibuja)
  var E = {
    fundido: function (p) { return { a: ease.out(p) }; },
    deslizar: function (p, o) { var d = DIRS[o.dir || "abajo"], e = ease.outCubic(p), dist = o.dist || 90; return { a: Math.min(1, p * 3), dx: d[0] * (1 - e) * dist, dy: d[1] * (1 - e) * dist }; },
    pop: function (p, o) { var e = ease.outBack(p), s = lerp(o.de === undefined ? 0.55 : o.de, 1, e); return { a: Math.min(1, p * 5), sx: s, sy: s }; },
    escala: function (p, o) { var e = ease.outCubic(p), s = lerp(o.de === undefined ? 0.92 : o.de, 1, e); return { a: ease.out(p), sx: s, sy: s }; },
    mascara: function (p) { return { a: 1, clip: ease.outCubic(p) }; },
    sello: function (p, o) {
      var e = ease.outExpo(clamp(p * 1.4)), s = lerp(o.de === undefined ? 1.9 : o.de, 1, e), shake = p > 0.55 ? Math.sin(p * 60) * (1 - p) * 10 : 0;
      return { a: Math.min(1, p * 8), sx: s, sy: s, rot: -0.03 * (1 - e), dx: shake };
    },
    caida: function (p, o) { return { a: Math.min(1, p * 6), dy: -(1 - ease.outBounce(p)) * (o.dist || 220) }; },
    corte: function (p) { return { a: p > 0 ? 1 : 0 }; },
  };
  A.ENTRADAS = Object.keys(E);
  A.entrada = function (tipo, p, opts) {
    var f = E[tipo] || E.fundido;
    return Object.assign({ a: 1, dx: 0, dy: 0, sx: 1, sy: 1, rot: 0, clip: null }, f(clamp(p), opts || {}));
  };
  /** Dibuja fn() con la transformación r alrededor del centro de bb {x,y,w,h}. No dibuja nada si es invisible. */
  A.aplicar = function (g, r, bb, fn) {
    if (r.a <= 0.002) return;
    var cx = bb.x + bb.w / 2, cy = bb.y + bb.h / 2;
    g.save();
    g.globalAlpha *= clamp(r.a);
    if (r.clip !== null && r.clip !== undefined) { g.beginPath(); g.rect(bb.x - 24, bb.y - 24, (bb.w + 48) * r.clip, bb.h + 48); g.clip(); }
    g.translate(cx + r.dx, cy + r.dy); if (r.rot) g.rotate(r.rot); g.scale(r.sx, r.sy); g.translate(-cx, -cy);
    fn();
    g.restore();
  };

  // ---- énfasis (sobre algo ya visible); q = segundos desde su inicio
  var F = {
    pulso: function (q, o) { var d = o.dur || 0.5, n = o.veces || 1, x = clamp(q / d) * n, f = x - Math.floor(x); var s = q < 0 || q > d * n ? 1 : 1 + (o.amp || 0.06) * Math.sin(Math.PI * f); return { sx: s, sy: s }; },
    sacudida: function (q, o) { var d = o.dur || 0.45; if (q < 0 || q > d) return {}; return { dx: Math.sin(q * (o.hz || 28)) * (o.amp || 14) * (1 - q / d) }; },
    "zoom-golpe": function (q, o) { var d = o.dur || 0.4; if (q < 0 || q > d) return {}; var s = 1 + (o.amp || 0.08) * Math.pow(1 - q / d, 2); return { sx: s, sy: s }; },
    destello: function (q, o) { var d = o.dur || 0.28; if (q < 0 || q > d) return {}; return { flash: Math.sin(Math.PI * q / d) * (o.fuerza || 0.85) }; },
    resaltado: function (q, o) { return { p: ease.outCubic(clamp(q / (o.dur || 0.35))) }; },
    subrayado: function (q, o) { return { p: ease.outCubic(clamp(q / (o.dur || 0.4))) }; },
  };
  A.ENFASIS = Object.keys(F);
  A.enfasis = function (tipo, q, opts) { return Object.assign({ sx: 1, sy: 1, dx: 0, dy: 0, flash: 0, p: 0 }, (F[tipo] || F.pulso)(q, opts || {})); };

  // ---- transiciones entre escenas: A (sale) y B (entra) ya están dibujadas en dos lienzos
  var T = {
    corte: function (g, a, b, p, W, H) { g.drawImage(p < 0.5 ? a : b, 0, 0, W, H); },
    fundido: function (g, a, b, p, W, H) { g.drawImage(a, 0, 0, W, H); g.globalAlpha = ease.inOut(p); g.drawImage(b, 0, 0, W, H); g.globalAlpha = 1; },
    deslizar: function (g, a, b, p, W, H, o) { var d = DIRS[o.dir || "izq"], e = ease.inOut(p); g.drawImage(a, d[0] * e * W, d[1] * e * H, W, H); g.drawImage(b, -d[0] * (1 - e) * W, -d[1] * (1 - e) * H, W, H); },
    cortina: function (g, a, b, p, W, H, o) {
      var e = ease.inOut(p), d = o.dir || "der"; g.drawImage(a, 0, 0, W, H);
      g.save(); g.beginPath();
      if (d === "der") g.rect(0, 0, W * e, H); else if (d === "izq") g.rect(W * (1 - e), 0, W * e, H); else if (d === "abajo") g.rect(0, 0, W, H * e); else g.rect(0, H * (1 - e), W, H * e);
      g.clip(); g.drawImage(b, 0, 0, W, H); g.restore();
      g.fillStyle = o.color || "#fff"; g.globalAlpha = 0.9 * Math.sin(Math.PI * p);
      if (d === "der") g.fillRect(W * e - 4, 0, 8, H); else if (d === "izq") g.fillRect(W * (1 - e) - 4, 0, 8, H); else if (d === "abajo") g.fillRect(0, H * e - 4, W, 8); else g.fillRect(0, H * (1 - e) - 4, W, 8);
      g.globalAlpha = 1;
    },
    flash: function (g, a, b, p, W, H, o) { g.drawImage(p < 0.5 ? a : b, 0, 0, W, H); g.fillStyle = o.color || "#fff"; g.globalAlpha = Math.sin(Math.PI * p); g.fillRect(0, 0, W, H); g.globalAlpha = 1; },
    "whip-pan": function (g, a, b, p, W, H, o) {
      var d = DIRS[o.dir || "izq"], e = ease.inOut(p), blur = Math.sin(Math.PI * p);
      for (var k = 0; k < 3; k++) {            // estela: copias desplazadas y translúcidas imitan el desenfoque direccional
        if (k && blur < 0.02) continue;      // sin movimiento no hay estela (p=0 y p=1 salen exactos)
        var off = k * blur * 0.045;
        g.globalAlpha = k === 0 ? 1 : 0.28; g.drawImage(a, d[0] * (e + off) * W, d[1] * (e + off) * H, W, H);
        g.drawImage(b, -d[0] * (1 - e - off) * W, -d[1] * (1 - e - off) * H, W, H);
      }
      g.globalAlpha = 1;
    },
  };
  T.zoom = function (g, a, b, p, W, H) {
      var e = ease.inOut(p), sa = 1 + 0.35 * e, sb = 0.8 + 0.2 * e;
      g.save(); g.translate(W / 2, H / 2); g.scale(sa, sa); g.translate(-W / 2, -H / 2); g.drawImage(a, 0, 0, W, H); g.restore();
      g.save(); g.globalAlpha = clamp(e * 1.4); g.translate(W / 2, H / 2); g.scale(sb, sb); g.translate(-W / 2, -H / 2); g.drawImage(b, 0, 0, W, H); g.restore(); g.globalAlpha = 1;
    };
  // ---- transiciones MOTIVADAS (2026-11-21, técnica de reel): cuentan algo, no solo cambian de plano
  /** Portal en espiral: A gira y se hunde mientras B se abre por un círculo en el centro, con brazos de espiral del color de acento. p=0 → A exacta, p=1 → B exacta. */
  T.portal = function (g, a, b, p, W, H, o) {
    var e = ease.inOut(p), cx = W / 2, cy = H / 2, R = Math.hypot(W, H) / 2 + 8, r = R * Math.pow(e, 1.35);
    if (p <= 0) { g.drawImage(a, 0, 0, W, H); return; }
    if (p >= 1) { g.drawImage(b, 0, 0, W, H); return; }
    g.save(); g.translate(cx, cy); g.rotate(1.7 * e * e); g.scale(1 + 0.45 * e, 1 + 0.45 * e); g.translate(-cx, -cy); g.drawImage(a, 0, 0, W, H); g.restore();
    g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
    var sb = 1.5 - 0.5 * e; g.translate(cx, cy); g.rotate(-1.2 * (1 - e)); g.scale(sb, sb); g.translate(-cx, -cy); g.drawImage(b, 0, 0, W, H); g.restore();
    var fuerza = Math.sin(Math.PI * p);
    g.save(); g.strokeStyle = o.color || "#7cff6b"; g.lineCap = "round"; g.shadowColor = o.color || "#7cff6b"; g.shadowBlur = 24;
    for (var k = 0; k < 6; k++) {
      var a0 = k * Math.PI / 3 + e * Math.PI * 5, rr = Math.max(12, r) * (1.02 + 0.06 * (k % 3));
      g.globalAlpha = 0.85 * fuerza; g.lineWidth = 6 + 22 * fuerza * (1 - k / 8);
      g.beginPath(); g.arc(cx, cy, rr, a0, a0 + 0.9); g.stroke();
      g.beginPath(); g.arc(cx, cy, rr * 0.55 + 20, a0 + 1.4, a0 + 1.9); g.stroke();
    }
    g.restore(); g.globalAlpha = 1;
  };
  /** Barrido con desenfoque de movimiento: el cuadro se arrastra en una dirección con 10 copias decrecientes (desenfoque direccional) y estelas de luz. */
  T["barrido-desenfoque"] = function (g, a, b, p, W, H, o) {
    var d = DIRS[o.dir || "izq"], e = ease.inOut(p), sp = Math.sin(Math.PI * p);
    var pinta = function (img, base) { g.drawImage(img, d[0] * base * W, d[1] * base * H, W, H); };
    g.globalAlpha = 1; pinta(a, e); pinta(b, e - 1);
    if (sp > 0.02) {
      for (var k = 1; k <= 10; k++) { var off = -k * sp * 0.03; g.globalAlpha = 0.16 * (1 - k / 11); pinta(a, e + off); pinta(b, e - 1 + off); }
      g.globalAlpha = 0.22 * sp; g.fillStyle = "#ffffff";
      for (var s = 0; s < 14; s++) { var hh = PV.hash2(s, 1, 41), ll = (0.3 + 0.7 * PV.hash2(s, 2, 41)) * sp; if (d[1]) g.fillRect(hh * W, (PV.hash2(s, 3, 41) - ll / 2) * H, 3, ll * H); else g.fillRect((PV.hash2(s, 3, 41) - ll / 2) * W, hh * H, ll * W, 3); }
    }
    g.globalAlpha = 1;
  };
  /** Glitch: bandas horizontales que se desplazan y toman de B cada vez más (al azar fijo por cuadro), con separación de color. p=0 → A, p=1 → B. */
  T.glitch = function (g, a, b, p, W, H) {
    var fr = Math.floor(p * 14), f = Math.sin(Math.PI * p), kx = a.width / W, ky = a.height / H;
    g.drawImage(p < 0.5 ? a : b, 0, 0, W, H);
    if (f < 0.02) return;
    for (var s = 0; s < 11; s++) {
      var y = PV.hash2(fr, s, 51) * H, h = (0.02 + 0.08 * PV.hash2(fr, s, 52)) * H, dx = (PV.hash2(fr, s, 53) - 0.5) * 0.16 * W * f, src = PV.hash2(fr, s, 54) < p ? b : a;
      g.drawImage(src, 0, y * ky, a.width, h * ky, dx, y, W, h);
    }
    g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.28 * f; g.drawImage(p < 0.5 ? a : b, 0.012 * W * f, 0, W, H); g.drawImage(p < 0.5 ? a : b, -0.01 * W * f, 0, W, H);
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; void kx;
  };
  A.TRANSICIONES = Object.keys(T);
  A.transicion = function (tipo, g, a, b, p, W, H, o) { (T[tipo] || T.fundido)(g, a, b, clamp(p), W, H, o || {}); };

  /** Evento de sonido que dispara cada animación (el kit del estilo lo traduce a un efecto). null = silenciosa. */
  A.KIND = {
    fundido: null, deslizar: "entrada", pop: "palabra", escala: null, mascara: "entrada", sello: "golpe", caida: "golpe", corte: null,
    pulso: "enfasis", sacudida: "impacto", "zoom-golpe": "impacto", destello: "subida", resaltado: "trazo", subrayado: "trazo",
    "t:corte": null, "t:fundido": null, "t:deslizar": "transicion", "t:cortina": "transicion", "t:flash": "impacto", "t:whip-pan": "transicion", "t:zoom": "transicion", "t:portal": "subida", "t:barrido-desenfoque": "transicion", "t:glitch": "impacto",
  };
})(typeof window !== "undefined" ? window : globalThis);
