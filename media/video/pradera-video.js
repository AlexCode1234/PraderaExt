/*
 * PraderaVideo — librería de escena para "video por código" (JS plano, sin dependencias).
 * El motor de render la inyecta antes de cargar la escena; también puedes abrir una escena suelta en el navegador
 * con <script src="../pradera-video.js"></script> para verla en vivo (vista previa).
 *
 * Todo es determinista: el azar y el ruido llevan semilla y el tiempo llega por parámetro (t en segundos).
 * No usa red, relojes ni fuentes remotas.
 *
 *   PV.env()                              → { width, height, fps, seconds, frames, params }
 *   PV.rng(seed) · PV.hash2 · PV.noise2 · PV.fbm · PV.ease.* · PV.clamp · PV.lerp · PV.mix
 *   new PV.PixelStage({ canvas, viewW, viewH, worldW, worldH })   lienzo pixel-art por capas con paralaje
 *     .add({ name, depth, static, draw(ctx, t, stage) })           depth: 0 = plano del sujeto · mayor = más lejos · Infinity = cielo · negativo = primer plano
 *     .render(t, cam, rect?)                                       cam = { x, y, zoom, dolly, roll }
 *   PV.moves.{hold,pullBack,pushIn,dollyZoom,craneUp,pan}          movimientos de cámara con nombre
 *   PV.timeline([{ at, dur, move, title, subtitle }])              línea de tiempo declarativa → .at(t)
 *   PV.draw.{sky,sun,stars,water,hills,cloud,pine,tree,cabin,house,lighthouse,smoke,grass,fireflies,birds,disc,rect}
 *   PV.hud.{viewfinder,title,tag,split,progress}                   interfaz de visor, títulos y pantalla dividida
 *   PV.text.{font,fit,wrap,list}                                   texto con fuentes del sistema
 */
(function (root) {
  "use strict";
  if (root.PraderaVideo) return;
  var PV = {};

  // ───────────────────────── matemática, azar y ruido con semilla ─────────────────────────
  var clamp = PV.clamp = function (v, a, b) { a = a === undefined ? 0 : a; b = b === undefined ? 1 : b; return v < a ? a : v > b ? b : v; };
  var lerp = PV.lerp = function (a, b, t) { return a + (b - a) * t; };
  /** Progreso 0..1 de t dentro de [a, b]. */
  var span = PV.span = function (t, a, b) { return clamp((t - a) / (b - a || 1e-9)); };
  var ease = PV.ease = {
    linear: function (t) { return t; },
    in: function (t) { return t * t; },
    out: function (t) { return 1 - (1 - t) * (1 - t); },
    inOut: function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; },
    inOutCubic: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    outCubic: function (t) { return 1 - Math.pow(1 - t, 3); },
    outExpo: function (t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); },
    outBack: function (t) { var c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
  };
  /** Generador con semilla (mulberry32): misma semilla, misma secuencia. */
  PV.rng = function (seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  /** Azar por coordenada entera: 0..1 estable para (x, y, semilla). */
  var hash2 = PV.hash2 = function (x, y, seed) {
    var h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul((seed | 0) + 1, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  /** Ruido de valor suavizado 0..1. */
  var noise2 = PV.noise2 = function (x, y, seed) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed), c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  };
  PV.fbm = function (x, y, seed, oct) {
    var s = 0, amp = 0.5, n = 0;
    for (var i = 0; i < (oct || 3); i++) { s += noise2(x, y, seed + i * 17) * amp; n += amp; x *= 2; y *= 2; amp *= 0.5; }
    return s / n;
  };
  var fbm = PV.fbm;

  // ───────────────────────── color ─────────────────────────
  var rgbOf = PV.rgb = function (c) {
    if (Array.isArray(c)) return c;
    var s = String(c).trim();
    if (s[0] === "#") {
      if (s.length === 4) s = "#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
      return [parseInt(s.slice(1, 3), 16) || 0, parseInt(s.slice(3, 5), 16) || 0, parseInt(s.slice(5, 7), 16) || 0];
    }
    var m = s.match(/(\d+)[ ,]+(\d+)[ ,]+(\d+)/);
    return m ? [+m[1], +m[2], +m[3]] : [0, 0, 0];
  };
  var css = PV.css = function (c, a) { var r = rgbOf(c); return a === undefined ? "rgb(" + r[0] + "," + r[1] + "," + r[2] + ")" : "rgba(" + r[0] + "," + r[1] + "," + r[2] + "," + a + ")"; };
  PV.mix = function (a, b, t) { var x = rgbOf(a), y = rgbOf(b); return css([Math.round(lerp(x[0], y[0], t)), Math.round(lerp(x[1], y[1], t)), Math.round(lerp(x[2], y[2], t))]); };
  var mix = PV.mix;
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  /** Umbral de tramado ordenado (Bayer 4x4) para el píxel (x, y): 0..1. */
  var bayer = PV.bayer = function (x, y) { return (BAYER[((y & 3) << 2) | (x & 3)] + 0.5) / 16; };

  /** Paletas de fábrica. Cada una trae cielo (de arriba abajo) y los tonos de la escena. */
  PV.PALETTES = {
    atardecer: { sky: ["#1b1440", "#3a1c5c", "#6d2470", "#a8336b", "#de5a52", "#f59a4a", "#ffd27a"], sun: "#fff1b8", sun2: "#ff9d5c", star: "#fff6da",
      far: "#5b2a6e", mid: "#3d2159", near: "#2a1a45", water: ["#2b2360", "#4a3585", "#ffb86b"], grass: ["#1f3a3d", "#2d5a4a", "#4f8a55"], dark: "#120d26",
      wood: "#6b3a2e", roof: "#2a1530", light: "#ffd866", accent: "#ffcf4a", ink: "#fff7e6", rec: "#ff3b3b" },
    noche: { sky: ["#050714", "#0a0f2a", "#111a44", "#1a2a63", "#274283", "#3a63a3"], sun: "#f4f7ff", sun2: "#b9c8f0", star: "#ffffff",
      far: "#16224f", mid: "#101a3d", near: "#0b122c", water: ["#0a1233", "#16265c", "#bcd2ff"], grass: ["#0c1f2b", "#12333a", "#1f5a50"], dark: "#04060f",
      wood: "#3b2a3a", roof: "#120d1f", light: "#ffd866", accent: "#7ad7ff", ink: "#f2f6ff", rec: "#ff3b3b" },
    amanecer: { sky: ["#23305e", "#4a4d8c", "#8a67a8", "#d58aa0", "#f7b58c", "#ffe0a3", "#fff4cf"], sun: "#ffffff", sun2: "#ffd08a", star: "#fffbe8",
      far: "#7a6aa6", mid: "#55508a", near: "#3b3a6b", water: ["#3d4c8a", "#6f79b8", "#fff0c2"], grass: ["#2c5146", "#3f7a52", "#7fb866"], dark: "#1a1c3a",
      wood: "#7a4a34", roof: "#3b2440", light: "#ffe28a", accent: "#ff7a59", ink: "#ffffff", rec: "#ff3b3b" },
  };
  /** Paleta por nombre u objeto (lo que falte se completa con "atardecer"). */
  PV.palette = function (p) {
    var base = PV.PALETTES.atardecer, out = {}, k;
    var src = typeof p === "string" ? (PV.PALETTES[p] || base) : (p && typeof p === "object" ? p : base);
    for (k in base) out[k] = base[k];
    for (k in src) if (src[k] !== undefined && src[k] !== null) out[k] = src[k];
    return out;
  };

  // ───────────────────────── entorno ─────────────────────────
  /** Tamaño, cadencia y parámetros que fijó la tarjeta (con valores por defecto si la escena se abre suelta). */
  PV.env = function () {
    var v = root.PRADERA_VIDEO || {}, p = root.PRADERA_PARAMS;
    if (typeof p === "string") { try { p = JSON.parse(p); } catch (e) { p = {}; } }
    return { width: v.width || 1080, height: v.height || 1920, fps: v.fps || 30, seconds: v.seconds || null, frames: v.frames || null, params: p && typeof p === "object" ? p : {} };
  };

  // ───────────────────────── primitivas pixel-art (coordenadas enteras, sin suavizado) ─────────────────────────
  var D = PV.draw = {};
  var R = D.rect = function (ctx, x, y, w, h, color) { if (w <= 0 || h <= 0) return; ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };

  /** Cielo: degradado vertical por bandas con tramado ordenado entre un tono y el siguiente. */
  D.sky = function (ctx, w, h, o) {
    o = o || {};
    var cols = (o.colors || PV.PALETTES.atardecer.sky).map(rgbOf), hz = o.horizon || h, y0 = o.top || 0;
    var img = ctx.createImageData(w, h), d = img.data, n = cols.length - 1;
    for (var y = 0; y < h; y++) {
      var f = clamp((y - y0) / (hz - y0)) * n, i = Math.min(n - 1, Math.floor(f)), fr = f - i;
      // el tramado se estira un poco con ruido lento para que las bandas no sean reglas perfectas
      for (var x = 0; x < w; x++) {
        var c = fr > bayer(x, y) ? cols[i + 1] : cols[i], k = (y * w + x) * 4;
        d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  };

  /** Disco de píxeles. o.bands: franjas horizontales recortadas en la mitad inferior (sol retro). o.glow: halo tramado. */
  D.disc = function (ctx, cx, cy, r, color, o) {
    o = o || {};
    cx = Math.round(cx); cy = Math.round(cy);
    var c2 = o.color2, x, dy;
    if (o.glow) {
      var gr = Math.round(r * (o.glowSize || 1.7));
      ctx.fillStyle = o.glow;
      for (dy = -gr; dy <= gr; dy++) for (x = -gr; x <= gr; x++) {
        var dd = Math.sqrt(x * x + dy * dy);
        if (dd > r && dd < gr && (1 - (dd - r) / (gr - r)) * 0.75 > bayer(cx + x, cy + dy)) ctx.fillRect(cx + x, cy + dy, 1, 1);
      }
    }
    for (dy = -r; dy <= r; dy++) {
      if (o.bands && dy > r * 0.1) { var ph = (dy - r * 0.1) / (r * 0.9); if (((dy + (o.phase | 0)) % 6) < 1 + ph * 3.2) continue; }
      var half = Math.floor(Math.sqrt(r * r - dy * dy));
      if (c2) {
        var f = (dy + r) / (2 * r);
        for (x = -half; x <= half; x++) { ctx.fillStyle = f > bayer(cx + x, cy + dy) * 0.9 + 0.05 ? c2 : color; ctx.fillRect(cx + x, cy + dy, 1, 1); }
      } else { ctx.fillStyle = color; ctx.fillRect(cx - half, cy + dy, half * 2 + 1, 1); }
    }
  };
  D.sun = function (ctx, cx, cy, r, o) { o = o || {}; D.disc(ctx, cx, cy, r, o.color || "#fff1b8", { color2: o.color2 || "#ff9d5c", bands: o.bands !== false, glow: o.glow || css(o.color2 || "#ff9d5c"), glowSize: o.glowSize, phase: o.phase }); };

  /** Estrellas que titilan (cada una con su fase). */
  D.stars = function (ctx, w, h, o) {
    o = o || {};
    var rnd = PV.rng((o.seed || 1) * 7 + 3), n = o.count || 90, t = o.t || 0, maxY = o.maxY || h * 0.5;
    for (var i = 0; i < n; i++) {
      var x = Math.floor(rnd() * w), y = Math.floor(Math.pow(rnd(), 1.6) * maxY), ph = rnd() * 6.28, sp = 1 + rnd() * 3, big = rnd() > 0.9;
      var b = 0.5 + 0.5 * Math.sin(t * sp + ph);
      if (b < 0.25) continue;
      ctx.fillStyle = css(o.color || "#ffffff", b > 0.7 ? 1 : 0.6);
      ctx.fillRect(x, y, 1, 1);
      if (big && b > 0.8) { ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y - 1, 1, 3); }
    }
  };

  /** Agua con ondas y reflejos que chispean (ruido con semilla). o.sunX: columna donde cae el reflejo del sol. */
  D.water = function (ctx, x, y, w, h, o) {
    o = o || {};
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    if (w <= 0 || h <= 0) return;
    var cols = (o.colors || PV.PALETTES.atardecer.water).map(rgbOf), deep = cols[0], midc = cols[1], light = cols[2];
    var t = o.t || 0, seed = o.seed || 1, sunX = o.sunX === undefined ? x + w / 2 : o.sunX, step = Math.floor(t * 6);
    var img = ctx.createImageData(w, h), d = img.data;
    for (var j = 0; j < h; j++) {
      var dep = j / h, spread = (o.spread || 10) + j * (o.widen === undefined ? 0.7 : o.widen), row = hash2(j, 7, seed);
      for (var i = 0; i < w; i++) {
        var wx = x + i, n = noise2(wx * 0.11 + t * 0.55 + row * 3, j * 0.6 - t * 0.35, seed);
        var c = n > 0.6 - dep * 0.12 ? midc : deep;
        var dx = Math.abs(wx - sunX);
        if (dx < spread) {
          var g = hash2(Math.floor((wx + row * 9) / 2), j, seed + step + Math.floor(row * 5));
          if (g > 0.34 + 0.62 * (dx / spread)) c = light;
        } else if (hash2(Math.floor(wx / 3), j, seed + Math.floor(t * 3 + row * 7)) > 0.985) c = light;
        var k = (j * w + i) * 4;
        d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
      }
    }
    ctx.putImageData(img, x, y);
  };

  /** Perfil de colinas: devuelve la altura (y) del borde en la columna x. */
  D.ridge = function (x, o) { return Math.round(o.y + (fbm(x * (o.freq || 0.02), (o.seed || 1) * 0.37, o.seed || 1, o.oct || 3) - 0.5) * 2 * (o.amp || 20) + (o.slope || 0) * x); };
  /** Colinas rellenas hasta o.bottom. o.rim: color del filo superior. o.shade: color tramado hacia abajo. */
  D.hills = function (ctx, o) {
    var x0 = o.x0 || 0, x1 = o.x1 === undefined ? ctx.canvas.width : o.x1, bottom = o.bottom === undefined ? ctx.canvas.height : o.bottom;
    for (var x = x0; x < x1; x++) {
      var top = D.ridge(x, o);
      if (top >= bottom) continue;
      ctx.fillStyle = o.color; ctx.fillRect(x, top, 1, bottom - top);
      if (o.rim) { ctx.fillStyle = o.rim; ctx.fillRect(x, top, 1, o.rimSize || 1); }
      if (o.shade) {
        ctx.fillStyle = o.shade;
        var sh = o.shadeSize || 26;
        for (var y = top + 2; y < Math.min(bottom, top + sh); y++) if ((y - top) / sh > bayer(x, y)) ctx.fillRect(x, y, 1, 1);
        if (top + sh < bottom) ctx.fillRect(x, top + sh, 1, bottom - top - sh);
      }
    }
  };
  /** Motas de textura (matas, flores) sobre una zona, estables por semilla. */
  D.speckle = function (ctx, x, y, w, h, o) {
    var rnd = PV.rng((o.seed || 1) * 13 + 5), n = o.count || 200, cols = o.colors || ["#ffffff"];
    for (var i = 0; i < n; i++) {
      var px = Math.floor(x + rnd() * w), py = Math.floor(y + rnd() * h), c = cols[Math.floor(rnd() * cols.length)], s = rnd();
      if (o.mask && !o.mask(px, py)) continue;
      ctx.fillStyle = c; ctx.fillRect(px, py, s > 0.8 ? 2 : 1, 1);
    }
  };

  D.cloud = function (ctx, x, y, w, o) {
    o = o || {};
    var rnd = PV.rng((o.seed || 1) * 31 + 11), n = Math.max(3, Math.round(w / 9));
    x = Math.round(x); y = Math.round(y);
    for (var i = 0; i < n; i++) {
      var bw = 8 + Math.floor(rnd() * 12), bh = 2 + Math.floor(rnd() * 4), bx = x + Math.floor((i / n) * w + rnd() * 6 - 3), by = y - bh + Math.floor(rnd() * 2);
      R(ctx, bx, by, bw, bh, o.color || "#f6b6a0");
      if (o.shade) R(ctx, bx + 1, by + bh - 1, bw - 2, 1, o.shade);
    }
    R(ctx, x - 2, y, w + 6, 2, o.shade || o.color || "#f6b6a0");
  };

  /** Pino por pisos. (x, y) = base del tronco. */
  D.pine = function (ctx, x, y, h, color, light) {
    x = Math.round(x); y = Math.round(y);
    var tiers = Math.max(2, Math.round(h / 7)), th = Math.ceil((h - 3) / tiers) + 2;
    R(ctx, x - 1, y - 3, 2, 3, color);
    for (var k = 0; k < tiers; k++) {
      var base = y - 3 - k * (th - 2), wmax = Math.round((h * 0.5) * (1 - k / (tiers + 0.6)));
      for (var r = 0; r < th; r++) {
        var half = Math.max(0, Math.round(wmax * (1 - r / th)));
        R(ctx, x - half, base - r, half * 2, 1, color);
        if (light && half > 1) R(ctx, x - half, base - r, 1, 1, light);
      }
    }
  };
  /** Árbol de copa redonda. */
  D.tree = function (ctx, x, y, h, color, light, trunk) {
    x = Math.round(x); y = Math.round(y);
    var r = Math.max(3, Math.round(h * 0.34));
    R(ctx, x - 1, y - Math.round(h * 0.45), 3, Math.round(h * 0.45), trunk || color);
    D.disc(ctx, x, y - h + r, r, color);
    D.disc(ctx, x - Math.round(r * 0.7), y - h + Math.round(r * 1.5), Math.round(r * 0.75), color);
    D.disc(ctx, x + Math.round(r * 0.7), y - h + Math.round(r * 1.5), Math.round(r * 0.75), color);
    if (light) { D.disc(ctx, x - Math.round(r * 0.35), y - h + Math.round(r * 0.7), Math.max(1, Math.round(r * 0.4)), light); }
  };

  /** ¿Está encendida la ventana k en el instante t? Parpadeo irregular y estable por semilla. */
  var flicker = D.flicker = function (t, seed, k) { var s = Math.floor(t * 7 + k * 3.1); return hash2(s, k, seed) > 0.16 || hash2(s + 1, k, seed) > 0.5; };

  /** Cabaña de madera con ventanas que parpadean. (x, y) = centro de la base; o.s = escala entera. */
  D.cabin = function (ctx, x, y, o) {
    o = o || {};
    var s = o.s || 1, t = o.t || 0, seed = o.seed || 1, wall = o.wall || "#6b3a2e", roof = o.roof || "#2a1530", lightc = o.light || "#ffd866", dark = o.dark || "#120d26";
    x = Math.round(x); y = Math.round(y);
    var B = function (a, b, c, d, col) { R(ctx, x + a * s, y + b * s, c * s, d * s, col); };
    B(-20, -18, 40, 18, wall);
    for (var p = -15; p < 0; p += 3) B(-20, p, 40, 1, mix(wall, dark, 0.35));
    B(-20, -18, 2, 18, mix(wall, dark, 0.5)); B(18, -18, 2, 18, mix(wall, dark, 0.5));
    B(10, -37, 5, 12, mix(wall, dark, 0.45)); B(9, -38, 7, 2, dark);
    for (var i = 0; i <= 15; i++) { var half = Math.round(i * 25 / 15); B(-half, -33 + i, half * 2, 1, roof); if (half > 0) { B(-half, -33 + i, 2, 1, o.rim || mix(roof, lightc, 0.35)); } }
    B(-25, -18, 50, 2, mix(roof, dark, 0.3));
    B(-4, -12, 8, 12, dark); B(2, -6, 1, 1, lightc);
    var wins = [[-15, -13], [8, -13]];
    for (var k = 0; k < wins.length; k++) {
      var on = flicker(t, seed, k), wc = on ? lightc : mix(lightc, wall, 0.45);
      B(wins[k][0] - 1, wins[k][1] - 1, 9, 8, dark); B(wins[k][0], wins[k][1], 7, 6, wc);
      B(wins[k][0] + 3, wins[k][1], 1, 6, dark); B(wins[k][0], wins[k][1] + 3, 7, 1, dark);
    }
    if (o.glow !== false) {     // luz cálida tramada que cae sobre el pasto
      ctx.fillStyle = css(lightc);
      for (var gy = 0; gy < 7 * s; gy++) for (var gx = -22 * s; gx < 22 * s; gx++) {
        var a = (1 - gy / (7 * s)) * (1 - Math.abs(gx) / (24 * s)) * 0.5;
        if (a > bayer(x + gx, y + gy)) ctx.fillRect(x + gx, y + gy, 1, 1);
      }
    }
    return { chimney: [x + 12 * s, y - 39 * s] };
  };

  /** Casita simple con ventanas que parpadean (para pueblos a lo lejos). */
  D.house = function (ctx, x, y, w, h, o) {
    o = o || {};
    x = Math.round(x); y = Math.round(y);
    var t = o.t || 0, seed = o.seed || 1, wall = o.wall || "#3d2159", roof = o.roof || "#1b1030", lightc = o.light || "#ffd866";
    R(ctx, x, y - h, w, h, wall);
    var rh = Math.max(2, Math.round(w * 0.35));
    for (var i = 0; i < rh; i++) { var half = Math.round((i + 1) * (w / 2 + 1) / rh); R(ctx, x + Math.round(w / 2) - half, y - h - rh + i, half * 2, 1, roof); }
    var cols = Math.max(1, Math.floor((w - 2) / 4)), rows = Math.max(1, Math.floor((h - 2) / 4));
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
      var id = c + r * 7 + (o.id || 0) * 31;
      if (hash2(id, 3, seed) < 0.3) continue;
      R(ctx, x + 2 + c * 4, y - h + 2 + r * 4, 2, 2, flicker(t, seed + 5, id) ? lightc : mix(lightc, wall, 0.6));
    }
  };

  /** Faro con haz giratorio. (x, y) = base. Devuelve la posición de la linterna. */
  D.lighthouse = function (ctx, x, y, h, o) {
    o = o || {};
    x = Math.round(x); y = Math.round(y);
    var t = o.t || 0, body = o.color || "#f2e9dc", stripe = o.stripe || "#b8343f", dark = o.dark || "#120d26", lightc = o.light || "#fff3b0";
    var wb = Math.max(4, Math.round(h * 0.2)), wt = Math.max(2, Math.round(wb * 0.6));
    for (var i = 0; i < h; i++) {
      var half = Math.round(lerp(wb, wt, i / h));
      R(ctx, x - half, y - i - 1, half * 2, 1, Math.floor(i / Math.max(3, h / 5)) % 2 ? stripe : body);
      R(ctx, x + half - 1, y - i - 1, 1, 1, dark);
    }
    var ly = y - h - 5;
    R(ctx, x - wt - 2, y - h - 1, wt * 2 + 4, 1, dark); R(ctx, x - wt, ly, wt * 2, 5, lightc); R(ctx, x - wt - 1, ly - 2, wt * 2 + 2, 2, dark); R(ctx, x - 1, ly - 4, 2, 2, dark);
    var ang = t * (o.speed || 1.4) + (o.phase || 0), len = (o.beam || h * 2.4);
    ctx.fillStyle = css(lightc);
    for (var side = 0; side < 2; side++) {
      var dir = Math.cos(ang + side * Math.PI), L = Math.abs(dir) * len, sg = dir < 0 ? -1 : 1;
      if (L < 3) continue;
      for (var st = 2; st < L; st++) {
        var hw = Math.round(st * 0.16) + 1, a = (1 - st / L) * 0.85 * Math.abs(dir);
        for (var dy = -hw; dy <= hw; dy++) { var px = x + sg * (st + wt), py = ly + 2 + dy; if (a > bayer(px, py)) ctx.fillRect(px, py, 1, 1); }
      }
    }
    return [x, ly + 2];
  };

  /** Humo de chimenea: bocanadas cuadradas que suben, se abren y se disuelven. */
  D.smoke = function (ctx, x, y, o) {
    o = o || {};
    var t = o.t || 0, seed = o.seed || 1, n = o.count || 9, rise = o.rise || 46, col = o.color || "#d9c7d6";
    for (var i = 0; i < n; i++) {
      var age = (t * (o.speed || 0.22) + i / n) % 1, cyc = Math.floor(t * (o.speed || 0.22) + i / n);
      var px = x + Math.sin(age * 5 + i) * (2 + age * 9) + age * (o.wind === undefined ? 14 : o.wind) + (hash2(i, cyc, seed) - 0.5) * 4;
      var py = y - age * rise, sz = 2 + Math.round(age * 5);
      ctx.fillStyle = css(col);
      for (var a = 0; a < sz; a++) for (var b = 0; b < sz; b++) {
        var gx = Math.round(px) + a, gy = Math.round(py) + b;
        if ((1 - age) * 0.9 > bayer(gx, gy)) ctx.fillRect(gx, gy, 1, 1);
      }
    }
  };

  /** Franja de pasto con briznas que se mecen. o.y = línea de suelo. */
  D.grass = function (ctx, o) {
    var x0 = o.x0 || 0, x1 = o.x1 === undefined ? ctx.canvas.width : o.x1, t = o.t || 0, seed = o.seed || 1, cols = o.colors || ["#1f3a3d", "#2d5a4a", "#4f8a55"], hmax = o.height || 10;
    for (var x = x0; x < x1; x++) {
      var base = typeof o.y === "function" ? o.y(x) : o.y, hgt = 2 + Math.floor(hash2(x, 1, seed) * hmax), c = cols[Math.floor(hash2(x, 2, seed) * cols.length)];
      var sway = Math.round(Math.sin(t * 1.8 + x * 0.21 + hash2(x, 3, seed) * 3) * hgt * 0.18);
      ctx.fillStyle = c;
      ctx.fillRect(x, base - hgt + 2, 1, hgt);
      ctx.fillRect(x + sway, base - hgt, 1, 2);
      if (o.flowers && hash2(x, 4, seed) > 0.94) { ctx.fillStyle = o.flowers[Math.floor(hash2(x, 5, seed) * o.flowers.length)]; ctx.fillRect(x + sway, base - hgt - 1, 2, 2); }
    }
  };

  /** Luciérnagas: puntos que derivan y se encienden por turnos. */
  D.fireflies = function (ctx, x, y, w, h, o) {
    o = o || {};
    var rnd = PV.rng((o.seed || 1) * 5 + 9), n = o.count || 14, t = o.t || 0;
    for (var i = 0; i < n; i++) {
      var bx = x + rnd() * w, by = y + rnd() * h, ph = rnd() * 6.28, sp = 0.4 + rnd() * 0.8;
      var px = Math.round(bx + Math.sin(t * sp + ph) * 7), py = Math.round(by + Math.cos(t * sp * 1.3 + ph) * 4), b = Math.sin(t * 2.2 + ph * 3);
      if (b < 0.1) continue;
      ctx.fillStyle = css(o.color || "#ffe98a"); ctx.fillRect(px, py, 1, 1);
      if (b > 0.7) { ctx.fillStyle = css(o.color || "#ffe98a", 0.45); ctx.fillRect(px - 1, py, 3, 1); ctx.fillRect(px, py - 1, 1, 3); }
    }
  };

  /** Bandada: aves en "v" que cruzan aleteando. */
  D.birds = function (ctx, x, y, o) {
    o = o || {};
    var t = o.t || 0, n = o.count || 5, col = o.color || "#120d26", rnd = PV.rng((o.seed || 1) * 3 + 1);
    for (var i = 0; i < n; i++) {
      var bx = Math.round(x + i * 9 + rnd() * 5 + t * (o.speed || 6)), by = Math.round(y + Math.abs(i - (n >> 1)) * 4 + rnd() * 3 + Math.sin(t * 1.3 + i) * 1.5), up = Math.sin(t * 9 + i * 1.7) > 0;
      ctx.fillStyle = col;
      ctx.fillRect(bx, by, 1, 1); ctx.fillRect(bx - 1, by + (up ? -1 : 1), 1, 1); ctx.fillRect(bx + 1, by + (up ? -1 : 1), 1, 1); ctx.fillRect(bx - 2, by + (up ? -1 : 0), 1, 1); ctx.fillRect(bx + 2, by + (up ? -1 : 0), 1, 1);
    }
  };

  // ───────────────────────── PixelStage: mundo en baja resolución, capas con paralaje y cámara ─────────────────────────
  /**
   * El mundo se dibuja en baja resolución (worldW x worldH píxeles "gordos") y cada capa se compone en el lienzo final
   * sin suavizado. En reposo (cámara en el centro, zoom 1, dolly 1) se ve una ventana de viewW x viewH.
   */
  function PixelStage(o) {
    o = o || {};
    this.canvas = o.canvas || document.getElementById("stage");
    this.out = this.canvas.getContext("2d");
    this.viewW = o.viewW || 270; this.viewH = o.viewH || 480;
    this.worldW = o.worldW || Math.round(this.viewW * 1.8); this.worldH = o.worldH || Math.round(this.viewH * 1.8);
    this.cx = this.worldW / 2; this.cy = this.worldH / 2;
    this.background = o.background || "#000";
    this.layers = [];
  }
  /** Agrega una capa. `depth`: 0 = plano del sujeto; mayor = más lejos (se mueve y escala menos); Infinity = cielo; negativo = primer plano. */
  PixelStage.prototype.add = function (l) {
    var c = document.createElement("canvas"); c.width = l.width || this.worldW; c.height = l.height || this.worldH;
    var layer = { name: l.name || "capa" + this.layers.length, depth: l.depth === undefined ? 0 : l.depth, isStatic: !!l.static, draw: l.draw, canvas: c, ctx: c.getContext("2d"), lastT: null, x: l.x || 0, y: l.y || 0 };
    layer.ctx.imageSmoothingEnabled = false;
    this.layers.push(layer);
    this.layers.sort(function (a, b) { return b.depth - a.depth; });
    return this;
  };
  /** Cámara en reposo: mira al centro del mundo. */
  PixelStage.prototype.camera = function (c) { return PV.camera(Object.assign({ x: this.cx, y: this.cy }, c || {})); };
  /** Dibuja el instante t visto por `cam` dentro de `rect` del lienzo final (por defecto, todo el lienzo). */
  PixelStage.prototype.render = function (t, cam, rect) {
    var g = this.out, W = this.canvas.width, H = this.canvas.height;
    rect = rect || { x: 0, y: 0, w: W, h: H };
    cam = PV.camera(cam || this.camera());
    var k = rect.w / this.viewW, Cx = rect.x + rect.w / 2, Cy = rect.y + rect.h / 2;
    g.save();
    g.beginPath(); g.rect(rect.x, rect.y, rect.w, rect.h); g.clip();
    g.fillStyle = this.background; g.fillRect(rect.x, rect.y, rect.w, rect.h);
    g.imageSmoothingEnabled = false;
    for (var i = 0; i < this.layers.length; i++) {
      var L = this.layers[i];
      if (L.lastT === null || (!L.isStatic && L.lastT !== t)) {
        if (!L.isStatic) L.ctx.clearRect(0, 0, L.canvas.width, L.canvas.height);
        L.draw(L.ctx, t, this);
        L.lastT = t;
      }
      var z = L.depth, inf = !isFinite(z);
      var s = cam.zoom * (inf ? 1 : (1 + z) / Math.max(0.05, cam.dolly + z)), f = inf ? 0 : 1 / (1 + z);
      var lx = this.cx + (cam.x - this.cx) * f, ly = this.cy + (cam.y - this.cy) * f;
      g.save();
      g.translate(Cx + cam.ox * k, Cy + cam.oy * k);
      if (cam.roll) g.rotate(cam.roll);
      g.scale(k * s, k * s);
      g.translate(-lx, -ly);
      g.drawImage(L.canvas, L.x, L.y);
      g.restore();
    }
    g.restore();
  };
  PV.PixelStage = PixelStage;

  /** Cámara virtual. x, y = punto del plano del sujeto que queda al centro · zoom = lente · dolly = distancia (1 = reposo; menor = más cerca) · roll en radianes · ox, oy = inclinación (desplaza todo el encuadre, en píxeles de la vista). */
  PV.camera = function (c) { c = c || {}; return { x: c.x || 0, y: c.y || 0, zoom: c.zoom === undefined ? 1 : c.zoom, dolly: c.dolly === undefined ? 1 : c.dolly, roll: c.roll || 0, ox: c.ox || 0, oy: c.oy || 0 }; };
  var camLerp = PV.cameraLerp = function (a, b, t) { return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), zoom: lerp(a.zoom, b.zoom, t), dolly: lerp(a.dolly, b.dolly, t), roll: lerp(a.roll, b.roll, t), ox: lerp(a.ox, b.ox, t), oy: lerp(a.oy, b.oy, t) }; };

  /**
   * Movimientos con nombre. Cada uno recibe el progreso ya suavizado (0..1), la cámara base y opciones del plano,
   * y devuelve la cámara de ese instante. `amount` escala la fuerza (1 = normal).
   */
  PV.moves = {
    hold: function (e, base) { return PV.camera(base); },
    /** Se aleja: el sujeto se achica mucho más que el fondo y aparece el mundo alrededor. */
    pullBack: function (e, base, o) { var a = o.amount || 1, c = PV.camera(base); c.dolly = lerp(base.dolly * (1 - 0.48 * Math.min(1, a)), base.dolly * (1 + 0.5 * a), e); return c; },
    /** Se acerca al sujeto. */
    pushIn: function (e, base, o) { var a = o.amount || 1, c = PV.camera(base); c.dolly = lerp(base.dolly * (1 + 0.4 * a), base.dolly * (1 - 0.45 * Math.min(1, a)), e); return c; },
    /** Efecto vértigo: la cámara se aleja y el lente cierra a la vez; el sujeto queda igual y el fondo se le viene encima. */
    dollyZoom: function (e, base, o) { var a = o.amount || 1, c = PV.camera(base), d = lerp(1, 1 + 1.9 * a, e); c.dolly = base.dolly * d; c.zoom = base.zoom * d; return c; },
    /** Grúa: la cámara sube e inclina hacia abajo para no soltar al sujeto; el horizonte trepa y el terreno se abre como visto desde arriba. */
    craneUp: function (e, base, o) {
      var a = o.amount || 1, c = PV.camera(base), dy = lerp(46 * a, -175 * a, e);
      c.y = base.y + dy; c.dolly = base.dolly * lerp(0.86, 1.12, e);
      c.oy = base.oy + dy * (c.zoom / c.dolly) * (o.keep === undefined ? 0.86 : o.keep);
      return c;
    },
    /** Paneo lateral. `dir`: 1 hacia la derecha, -1 hacia la izquierda. */
    pan: function (e, base, o) { var a = (o.amount || 1) * (o.dir || 1), c = PV.camera(base); c.x = base.x + lerp(-90 * a, 90 * a, e); return c; },
  };

  /**
   * Línea de tiempo declarativa: planos con inicio, duración, movimiento y textos.
   *   var tl = PV.timeline([{ at: 0, dur: 4, move: "pullBack", title: "PULL BACK", subtitle: "revela el mundo" }], { base: stage.camera() });
   *   var s = tl.at(t);   // { index, shot, local, p, e, cam }
   * Cada plano acepta además: ease (nombre de PV.ease), amount, dir, from / to (cámaras parciales que reemplazan el movimiento).
   */
  PV.timeline = function (shots, opts) {
    opts = opts || {};
    var list = (shots || []).map(function (s, i) { return Object.assign({ index: i, move: "hold", dur: 3 }, s); });
    var cur = 0;
    list.forEach(function (s) { if (s.at === undefined) s.at = cur; cur = s.at + s.dur; });
    var tl = { shots: list, duration: cur };
    tl.at = function (t) {
      var s = list[0];
      for (var i = 0; i < list.length; i++) if (t >= list[i].at) s = list[i];
      if (!s) return null;
      var base = PV.camera(Object.assign({}, opts.base || {}, s.base || {}));
      var local = t - s.at, p = clamp(local / s.dur), e = (ease[s.ease] || ease.inOut)(p), cam;
      if (s.from || s.to) cam = camLerp(PV.camera(Object.assign({}, base, s.from || {})), PV.camera(Object.assign({}, base, s.to || {})), e);
      else cam = (PV.moves[s.move] || PV.moves.hold)(e, base, s);
      return { index: s.index, shot: s, local: local, p: p, e: e, cam: cam };
    };
    return tl;
  };

  // ───────────────────────── texto (fuentes del sistema) ─────────────────────────
  var T = PV.text = {};
  T.FONTS = {
    display: 'Impact, Haettenschweiler, "Arial Narrow Bold", "Arial Black", "Helvetica Neue", Arial, sans-serif',
    sans: '"Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif',
    serif: 'Georgia, "Times New Roman", Times, serif',
    mono: 'Consolas, "SF Mono", Menlo, "DejaVu Sans Mono", "Courier New", monospace',
  };
  /** Cadena CSS de fuente: T.font("display", 120) · T.font("serif", 48, "italic") · T.font("sans", 40, "700"). */
  T.font = function (family, px, style) { return (style ? style + " " : "") + Math.round(px) + "px " + (T.FONTS[family] || family); };
  /** Mayor tamaño (entre min y max) con el que `str` cabe en maxW. */
  T.fit = function (ctx, str, maxW, family, max, min, style) {
    var size = max;
    ctx.font = T.font(family, size, style);
    var w = ctx.measureText(str).width;
    if (w > maxW) size = Math.max(min || 12, Math.floor(size * maxW / w));
    ctx.font = T.font(family, size, style);
    return size;
  };
  /** Parte `str` en líneas que caben en maxW con la fuente ya puesta en ctx. */
  T.wrap = function (ctx, str, maxW) {
    var words = String(str).split(/\s+/).filter(Boolean), lines = [], cur = "";
    for (var i = 0; i < words.length; i++) {
      var next = cur ? cur + " " + words[i] : words[i];
      if (cur && ctx.measureText(next).width > maxW) { lines.push(cur); cur = words[i]; } else cur = next;
    }
    if (cur) lines.push(cur);
    return lines;
  };
  /** Acepta un arreglo, un texto JSON con un arreglo (aunque venga envuelto en ``` o con prosa alrededor) o líneas sueltas → arreglo de textos. */
  T.list = function (v) {
    if (Array.isArray(v)) return v.map(function (x) { return x && typeof x === "object" ? String(x.texto || x.text || x.linea || x.frase || Object.values(x)[0] || "") : String(x); }).map(function (s) { return s.trim(); }).filter(Boolean);
    if (v === undefined || v === null) return [];
    var s = String(v).trim(), a = s.indexOf("["), b = s.lastIndexOf("]");
    if (a >= 0 && b > a) { try { var j = JSON.parse(s.slice(a, b + 1)); if (Array.isArray(j)) return T.list(j); } catch (e) { /* no era JSON: se parte por líneas */ } }
    return s.replace(/```[a-z]*/gi, "").split(/\r?\n/).map(function (x) { return x.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").replace(/^["'“]|["'”],?$/g, "").trim(); }).filter(Boolean);
  };
  /** Número con separador de miles chileno: 1234567.5 → "1.234.567,5". */
  T.number = function (n, dec) {
    var neg = n < 0, s = Math.abs(n).toFixed(dec || 0).split(".");
    s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return (neg ? "-" : "") + s.join(",");
  };

  // ───────────────────────── interfaz de visor, títulos y pantalla dividida (alta resolución) ─────────────────────────
  var H = PV.hud = {};
  var two = function (n) { return (n < 10 ? "0" : "") + Math.floor(n); };
  /** Código de tiempo HH:MM:SS:FF. */
  H.timecode = function (t, fps) { fps = fps || 30; var f = Math.round(t * fps); return "00:" + two(Math.floor(f / fps / 60)) + ":" + two(Math.floor(f / fps) % 60) + ":" + two(f % fps); };

  /** Marco de visor: esquinas, "REC" que parpadea, contador y etiqueta ("MOVE 01"). */
  H.viewfinder = function (ctx, rect, o) {
    o = o || {};
    var u = rect.w / 1080, t = o.t || 0, col = o.color || "#ffffff", m = (o.margin === undefined ? 44 : o.margin) * u, len = 74 * u, th = Math.max(2, Math.round(6 * u));
    var x0 = rect.x + m, y0 = rect.y + m, x1 = rect.x + rect.w - m, y1 = rect.y + rect.h - m;
    ctx.save();
    ctx.fillStyle = col; ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = 0; ctx.shadowOffsetX = ctx.shadowOffsetY = Math.max(1, 3 * u);
    var corner = function (x, y, sx, sy) { ctx.fillRect(sx > 0 ? x : x - len, sy > 0 ? y : y - th, len, th); ctx.fillRect(sx > 0 ? x : x - th, sy > 0 ? y : y - len, th, len); };
    corner(x0, y0, 1, 1); corner(x1, y0, -1, 1); corner(x0, y1, 1, -1); corner(x1, y1, -1, -1);
    if (o.cross !== false) { var cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2, cl = 16 * u; ctx.globalAlpha = 0.7; ctx.fillRect(cx - cl, cy - th / 4, cl * 2, th / 2); ctx.fillRect(cx - th / 4, cy - cl, th / 2, cl * 2); ctx.globalAlpha = 1; }
    var fs = 36 * u, ty = y0 + 34 * u + fs * 0.5;
    ctx.font = T.font("mono", fs, "700"); ctx.textBaseline = "middle";
    if (o.rec !== false) {
      var on = Math.floor(t * 2) % 2 === 0, rx = x0 + 40 * u;
      if (on) { ctx.fillStyle = o.recColor || "#ff3b3b"; ctx.beginPath(); ctx.arc(rx, ty, 13 * u, 0, 6.2832); ctx.fill(); }
      ctx.fillStyle = col; ctx.textAlign = "left"; ctx.fillText(o.recText || "REC", rx + 28 * u, ty + 2 * u);
    }
    if (o.timecode !== false) { ctx.fillStyle = col; ctx.textAlign = "right"; ctx.fillText(typeof o.timecode === "string" ? o.timecode : H.timecode(t, o.fps), x1 - 30 * u, ty + 2 * u); }
    if (o.label) {
      var by = y1 - 34 * u - fs * 0.5;
      ctx.textAlign = "left"; ctx.font = T.font("mono", fs * 0.9, "700");
      var tw = ctx.measureText(o.label).width, px = 16 * u;
      ctx.fillStyle = o.accent || "#ffcf4a"; ctx.fillRect(x0 + 28 * u, by - fs * 0.62, tw + px * 2, fs * 1.24);
      ctx.shadowColor = "transparent"; ctx.fillStyle = o.labelInk || "#120d26"; ctx.fillText(o.label, x0 + 28 * u + px, by + 2 * u);
    }
    if (o.info) { ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.fillStyle = col; ctx.textAlign = "right"; ctx.font = T.font("mono", fs * 0.72, "700"); ctx.fillText(o.info, x1 - 30 * u, y1 - 34 * u - fs * 0.5 + 2 * u); }
    ctx.restore();
  };

  /**
   * Título grande en mayúsculas + subtítulo en cursiva, con entrada (sube tras una máscara) y salida (se desvanece).
   * o: { title, subtitle, local (s desde que empezó el plano), dur (s del plano), y (0..1 del rect), align, color, accent, shadow, kicker }
   */
  H.title = function (ctx, rect, o) {
    o = o || {};
    var u = rect.w / 1080, local = o.local || 0, dur = o.dur || 4, margin = (o.margin === undefined ? 72 : o.margin) * u, maxW = rect.w - margin * 2;
    var inT = ease.outCubic(span(local, o.delay || 0.12, (o.delay || 0.12) + 0.5)), outT = 1 - span(local, dur - 0.4, dur - 0.05);
    if (inT <= 0 || outT <= 0) return;
    var title = String(o.title || "").toUpperCase(), align = o.align || "left", ax = align === "center" ? rect.x + rect.w / 2 : align === "right" ? rect.x + rect.w - margin : rect.x + margin;
    ctx.save();
    ctx.textAlign = align; ctx.textBaseline = "alphabetic"; ctx.globalAlpha = outT;
    var size = (o.size || 168) * u;
    ctx.font = T.font("display", size);
    var lines = T.wrap(ctx, title, maxW);
    if (lines.length > (o.maxLines || 2)) { size *= 0.78; ctx.font = T.font("display", size); lines = T.wrap(ctx, title, maxW); }
    var widest = 0; lines.forEach(function (l) { widest = Math.max(widest, ctx.measureText(l).width); });
    if (widest > maxW) { size = Math.floor(size * maxW / widest); ctx.font = T.font("display", size); }
    var lh = size * 1.02, subSize = (o.subSize || 58) * u, total = lines.length * lh + (o.subtitle ? subSize * 1.5 : 0);
    var top = rect.y + rect.h * (o.y === undefined ? 0.7 : o.y) - (o.anchor === "middle" ? total / 2 : 0), sh = Math.max(2, Math.round(size * 0.045));
    if (o.kicker) {
      ctx.font = T.font("mono", 34 * u, "700"); ctx.fillStyle = o.accent || "#ffcf4a"; ctx.globalAlpha = outT * inT;
      ctx.fillText(o.kicker, ax, top - 22 * u);
      ctx.globalAlpha = outT; ctx.font = T.font("display", size);
    }
    for (var i = 0; i < lines.length; i++) {
      var li = ease.outCubic(span(local, (o.delay || 0.12) + i * 0.09, (o.delay || 0.12) + 0.5 + i * 0.09)), y = top + (i + 1) * lh - size * 0.12;
      ctx.save();
      ctx.beginPath(); ctx.rect(rect.x, y - size * 0.92, rect.w, size * 1.12); ctx.clip();
      var dy = (1 - li) * size * 1.1;
      ctx.fillStyle = o.shadow || "rgba(10,6,24,.85)"; ctx.fillText(lines[i], ax + sh, y + dy + sh);
      ctx.fillStyle = o.color || "#fff7e6"; ctx.fillText(lines[i], ax, y + dy);
      ctx.restore();
    }
    if (o.subtitle) {
      var st = ease.outCubic(span(local, (o.delay || 0.12) + 0.28, (o.delay || 0.12) + 0.8));
      if (st > 0) {
        ctx.font = T.font("serif", subSize, "italic 600");
        var sl = T.wrap(ctx, String(o.subtitle), maxW), sy = top + lines.length * lh + subSize * 1.05;
        ctx.globalAlpha = outT * st;
        for (var k = 0; k < sl.length; k++) {
          ctx.lineJoin = "round"; ctx.lineWidth = subSize * 0.22; ctx.strokeStyle = o.shadow || "rgba(10,6,24,.9)"; ctx.strokeText(sl[k], ax, sy + k * subSize * 1.2 + (1 - st) * 18 * u);
          ctx.fillStyle = o.accent || "#ffcf4a"; ctx.fillText(sl[k], ax, sy + k * subSize * 1.2 + (1 - st) * 18 * u);
        }
      }
    }
    ctx.restore();
  };

  /** Etiqueta tipo pastilla ("NO CAMERA"). (x, y) = esquina superior izquierda, o centro si o.center. */
  H.tag = function (ctx, x, y, text, o) {
    o = o || {};
    var u = o.u || 1, fs = (o.size || 40) * u, px = 22 * u;
    ctx.save();
    ctx.font = T.font("mono", fs, "700"); ctx.textBaseline = "middle"; ctx.textAlign = "left";
    var dot = o.dot ? fs * 0.9 : 0, w = ctx.measureText(text).width + px * 2 + dot, h = fs * 1.5;
    if (o.center) x -= w / 2;
    ctx.fillStyle = o.bg || "rgba(10,6,24,.82)"; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    if (o.dot && o.dotOn !== false) { ctx.fillStyle = o.dot; ctx.beginPath(); ctx.arc(x + px + fs * 0.3, y + h / 2, fs * 0.3, 0, 6.2832); ctx.fill(); }
    ctx.fillStyle = o.fg || "#ffffff"; ctx.fillText(text, x + px + dot, y + h / 2 + 2 * u);
    ctx.restore();
    return { w: w, h: h };
  };

  /**
   * Pantalla dividida arriba / abajo. Llama a o.top(rect) y o.bottom(rect) para que cada mitad dibuje lo suyo
   * y luego pone la línea divisoria y las etiquetas (o.labels = ["NO CAMERA", "REC · CAMERA"]). o.bottomInset baja la etiqueta
   * de la mitad inferior (útil si una banda de texto tapa la división).
   */
  H.split = function (ctx, W, Hh, o) {
    o = o || {};
    var u = W / 1080, gap = Math.round((o.gap === undefined ? 10 : o.gap) * u), half = Math.round((Hh - gap) / 2), t = o.t || 0;
    var a = { x: 0, y: 0, w: W, h: half }, b = { x: 0, y: half + gap, w: W, h: Hh - half - gap };
    if (o.top) o.top(a);
    if (o.bottom) o.bottom(b);
    ctx.fillStyle = o.divider || "#0a0618"; ctx.fillRect(0, half, W, gap);
    var labels = o.labels || ["NO CAMERA", "REC · CAMERA"];
    if (labels[0]) H.tag(ctx, 56 * u, a.y + 56 * u, labels[0], { u: u, bg: o.tagBg, fg: o.ink, size: o.tagSize });
    if (labels[1]) H.tag(ctx, 56 * u, b.y + 56 * u + (o.bottomInset || 0), labels[1], { u: u, bg: o.tagBg, fg: o.ink, dot: o.rec || "#ff3b3b", dotOn: Math.floor(t * 2) % 2 === 0, size: o.tagSize });
    return { top: a, bottom: b };
  };

  /** Barra de progreso por segmentos (como las historias). */
  H.progress = function (ctx, rect, o) {
    o = o || {};
    var u = rect.w / 1080, n = o.count || 1, m = 48 * u, gap = 10 * u, h = Math.max(3, 8 * u), w = (rect.w - m * 2 - gap * (n - 1)) / n, y = rect.y + (o.y === undefined ? 64 : o.y) * u;
    for (var i = 0; i < n; i++) {
      var x = rect.x + m + i * (w + gap), f = clamp((o.value || 0) * n - i);
      ctx.fillStyle = o.track || "rgba(255,255,255,.25)"; ctx.fillRect(x, y, w, h);
      if (f > 0) { ctx.fillStyle = o.color || "#ffffff"; ctx.fillRect(x, y, w * f, h); }
    }
  };

  // ───────────────────────── vista previa (solo al abrir la escena suelta en un navegador) ─────────────────────────
  /** Reproduce la escena en bucle con requestAnimationFrame. El motor de render NO usa esto. */
  PV.preview = function () {
    var P = root.pradera, c = document.getElementById("stage");
    if (!P || !c) return;
    var e = PV.env(); c.width = e.width; c.height = e.height;
    c.style.cssText = "display:block;margin:0 auto;height:100vh;width:auto;max-width:100vw;object-fit:contain;image-rendering:auto";
    document.body.style.cssText = "margin:0;background:#111";
    Promise.resolve(P.setup ? P.setup() : null).then(function () {
      var dur = e.seconds || P.duration || 10, start = performance.now();
      (function loop(now) { var t = ((now - start) / 1000) % dur; P.frame(Math.floor(t * e.fps) / e.fps, Math.floor(t * e.fps)); requestAnimationFrame(loop); })(start);
    });
  };
  if (typeof document !== "undefined") root.addEventListener("load", function () { if (!root.PRADERA_VIDEO) PV.preview(); });

  root.PraderaVideo = PV;
})(typeof window !== "undefined" ? window : globalThis);
