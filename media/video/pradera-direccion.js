/*
 * Pradera · dirección de video: color con contraste garantizado, paleta desde una imagen, ritmo, luz y cámara.
 * Funciones PURAS y deterministas. Las usan dos lados con el MISMO código: Node (valida el guion y anota los ajustes) y la página del video
 * (aplica la dirección). Sin dependencias, sin red.
 *
 *   PD.garantizarPaleta(p)            → { paleta, ajustes:[texto] }   texto/fondo ≥ 4,5:1 y acentos/fondo ≥ 3:1 (titulares grandes); ajusta la luminosidad
 *   PD.paletaDePixeles(rgba,w,h)      → paleta (4 bits por canal, colores dominantes, empates por clave: siempre igual)
 *   PD.estiloConDireccion(def, dir)   → definición de estilo nueva (la original no se toca)
 *   PD.camara(tipo, u, tl, semilla)   → { z, x, y, rot } transformación de cámara de una escena (los 8 movimientos planos)
 *   PD.camaraEscena(esc, u, tl, semilla, ctx) → { fondo, medio, frente, blur } cámara con capas: movimientos nuevos y encuadre
 *   PD.tratarImagen(img, luz, semilla)→ lienzo con la luz aplicada (solo en la página)
 */
(function (root) {
  "use strict";
  var PD = {};
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  // ---------------------------------------------------------------- color
  PD.RITMOS = { calmo: { durK: 1.3, stagger: 0.13, transK: 1.3, energia: "baja" }, medio: { durK: 1, stagger: null, transK: 1, energia: null }, rapido: { durK: 0.75, stagger: 0.05, transK: 0.7, energia: "alta" } };
  PD.PATRONES = ["puntos", "rejilla", "franjas", "columnas"];
  PD.FONDOS = ["liso", "degradado", "malla", "patron", "imagen"];
  PD.VELOS = ["ninguno", "abajo", "completo", "lateral"];
  PD.CAMARAS = ["ninguna", "acercar", "alejar", "izquierda", "derecha", "arriba", "abajo", "orbita", "sacudida", "paralaje", "foco", "empuje-dato", "dolly-zoom", "paneo-inercia", "seguimiento", "temblor-mano"];

  PD.hex = function (s) {
    var m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(s == null ? "" : s).trim());
    if (!m) return null;
    var h = m[1].length === 3 ? m[1].replace(/./g, function (c) { return c + c; }) : m[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  };
  PD.aHex = function (rgb) { return "#" + rgb.map(function (v) { var n = Math.round(clamp(v, 0, 255)).toString(16); return n.length < 2 ? "0" + n : n; }).join(""); };
  function lin(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  PD.lum = function (rgb) { return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]); };
  PD.contraste = function (a, b) {
    var x = PD.lum(typeof a === "string" ? PD.hex(a) : a), y = PD.lum(typeof b === "string" ? PD.hex(b) : b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  function toHsl(c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
    if (d > 1e-9) { s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
    return [h, s, l];
  }
  function toRgb(h) {
    var H = h[0], S = h[1], L = h[2];
    if (S < 1e-9) return [L * 255, L * 255, L * 255];
    var q = L < 0.5 ? L * (1 + S) : L + S - L * S, p = 2 * L - q;
    var f = function (t) { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return [f(H + 1 / 3) * 255, f(H) * 255, f(H - 1 / 3) * 255];
  }
  PD.mezcla = function (a, b, t) { var x = PD.hex(a), y = PD.hex(b); return PD.aHex([0, 1, 2].map(function (i) { return x[i] + (y[i] - x[i]) * t; })); };

  /** Cambia la luminosidad de `fg` (manteniendo el tono) hasta llegar a `min` contra los fondos; devuelve {color, cambio}. */
  PD.ajustarContraste = function (fg, fondos, min) {
    fondos = Array.isArray(fondos) ? fondos : [fondos];
    var ok = function (c) { return fondos.every(function (f) { return PD.contraste(c, f) >= min; }); };
    if (ok(fg)) return { color: fg, cambio: false };
    var hsl = toHsl(PD.hex(fg)), best = null;
    [1, -1].forEach(function (dir) {                                  // aclarar u oscurecer: gana el que menos se aleja del color original
      for (var i = 1; i <= 100; i++) {
        var L = clamp(hsl[2] + dir * i * 0.01, 0, 1), c = PD.aHex(toRgb([hsl[0], hsl[1], L]));
        if (ok(c)) { if (!best || i < best.i) best = { i: i, c: c }; return; }
        if (L <= 0 || L >= 1) return;
      }
    });
    if (best) return { color: best.c, cambio: true };
    var blanco = fondos.every(function (f) { return PD.contraste("#ffffff", f) >= min; }), negro = fondos.every(function (f) { return PD.contraste("#000000", f) >= min; });
    return { color: blanco ? "#ffffff" : negro ? "#000000" : (PD.contraste("#ffffff", fondos[0]) >= PD.contraste("#000000", fondos[0]) ? "#ffffff" : "#000000"), cambio: true };
  };

  /**
   * Completa y corrige una paleta {fondo, fondo2?, texto, acento, acento2?, tenue?} (hex). El texto debe dar ≥ 4,5:1 sobre el fondo (y el fondo2);
   * los acentos ≥ 3:1 (se usan en titulares grandes). Lo que se tuvo que cambiar queda anotado en `ajustes`.
   */
  PD.garantizarPaleta = function (p) {
    var ajustes = [], out = {};
    ["fondo", "fondo2", "texto", "acento", "acento2", "tenue"].forEach(function (k) { if (p[k] !== undefined && PD.hex(p[k])) out[k] = PD.aHex(PD.hex(p[k])); });
    if (!out.fondo || !out.texto || !out.acento) return { paleta: out, ajustes: ["La paleta necesita fondo, texto y acento."] };
    var fondos = [out.fondo].concat(out.fondo2 ? [out.fondo2] : []);
    var fix = function (campo, min, nombre) {
      var r = PD.ajustarContraste(out[campo], fondos, min);
      if (r.cambio) { ajustes.push(nombre + " " + out[campo] + " no llegaba a " + String(min).replace(".", ",") + ":1 contra el fondo; se ajustó su luminosidad a " + r.color + "."); out[campo] = r.color; }
    };
    fix("texto", 4.5, "El texto");
    fix("acento", 3, "El acento");
    if (!out.acento2) out.acento2 = out.acento; else fix("acento2", 3, "El acento 2");
    if (!out.tenue) out.tenue = PD.mezcla(out.fondo, out.texto, 0.12);
    return { paleta: out, ajustes: ajustes };
  };

  // ---------------------------------------------------------------- paleta desde una imagen
  /** Colores dominantes por cuantización a 4 bits por canal; todo orden con desempate por clave, así dos corridas dan la misma paleta. */
  PD.coloresDominantes = function (data, w, h, n) {
    n = n || 5;
    var step = Math.max(1, Math.floor(Math.sqrt(w * h / 6000))), bins = {};
    for (var y = 0; y < h; y += step) for (var x = 0; x < w; x += step) {
      var i = (y * w + x) * 4; if (data[i + 3] < 128) continue;
      var k = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4), b = bins[k] || (bins[k] = { k: k, n: 0, r: 0, g: 0, b: 0 });
      b.n++; b.r += data[i]; b.g += data[i + 1]; b.b += data[i + 2];
    }
    var list = Object.keys(bins).map(function (k) { return bins[k]; }).sort(function (a, b) { return b.n - a.n || a.k - b.k; }), out = [];
    for (var j = 0; j < list.length && out.length < n; j++) {
      var c = [list[j].r / list[j].n, list[j].g / list[j].n, list[j].b / list[j].n];
      if (out.every(function (o) { return Math.abs(o.c[0] - c[0]) + Math.abs(o.c[1] - c[1]) + Math.abs(o.c[2] - c[2]) > 90; })) out.push({ c: c, n: list[j].n });
    }
    return out;
  };
  PD.paletaDePixeles = function (data, w, h) {
    var dom = PD.coloresDominantes(data, w, h, 6);
    if (!dom.length) return PD.garantizarPaleta({ fondo: "#101014", texto: "#ffffff", acento: "#ffd400" }).paleta;
    var hs = dom.map(function (d) { var x = toHsl(d.c); return { c: d.c, h: x[0], s: x[1], l: x[2], n: d.n }; });
    var base = hs.slice().sort(function (a, b) { return a.l - b.l; })[0];                 // el más oscuro de los dominantes: fondo
    var fondo = PD.aHex(toRgb([base.h, Math.min(base.s, 0.55), Math.min(base.l, 0.16)]));
    var resto = hs.filter(function (x) { return x !== base; }).sort(function (a, b) { return b.s * (0.4 + b.l) - a.s * (0.4 + a.l); });
    var a1 = resto[0] || base, a2 = resto.filter(function (x) { return Math.abs(x.h - a1.h) > 0.08; })[0] || resto[1] || a1;
    var vivo = function (x) { return PD.aHex(toRgb([x.h, Math.max(0.55, x.s), clamp(x.l, 0.5, 0.65)])); };
    var oscuro = PD.lum(PD.hex(fondo)) < 0.3;
    return PD.garantizarPaleta({ fondo: fondo, texto: oscuro ? "#f6f4ee" : "#14141a", acento: vivo(a1), acento2: vivo(a2) }).paleta;
  };

  // ---------------------------------------------------------------- estilos de casa
  /**
   * Cuatro estilos de casa para la dirección (direccion.casa): cambian la CAJA y la textura de todo el video, no la paleta.
   *   brutalista  sombra dura sin desenfoque (abajo a la derecha), borde grueso, esquinas rectas
   *   brillo      brillo de acento en el borde (nunca junto a una sombra dura)
   *   collage     papel recortado: sombra suave, giro leve y un trozo de cinta
   *   vector      formas planas: sin sombra, sin borde, esquinas redondas
   */
  PD.aplicarCasa = function (d, casa) {
    var P = d.paleta || {};
    if (casa === "brutalista") { d.caja = { borde: 6, radio: 0, sombra: { dx: 14, dy: 14, color: P.texto || "#111111" } }; d.paleta = Object.assign({}, P, { borde: P.texto || "#111111" }); d.textura = []; }
    else if (casa === "brillo") { d.caja = { borde: 0, radio: 28, sombra: false, brillo: true }; }
    else if (casa === "collage") { d.caja = { borde: 0, radio: 6, sombra: false, papel: true }; d.textura = [{ tipo: "grano", cantidad: 0.07 }]; }
    else if (casa === "vector") { d.caja = { borde: 0, radio: 56, sombra: false }; d.textura = []; }
    d.casa = casa;
    return d;
  };

  // ---------------------------------------------------------------- estilo con dirección
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  /** Deriva una definición de estilo a partir de `def` y la dirección ya validada; `paletaImg` es la paleta sacada de la imagen (si pidió paletaDesde). */
  PD.estiloConDireccion = function (def, dir, paletaImg) {
    var d = clone(def), ajustes = [];
    dir = dir || {};
    d.id = def.id + "+dir";
    var P = dir.paleta || paletaImg;
    if (P) {
      var g = PD.garantizarPaleta(P), p = g.paleta, o = def.paleta || {};
      ajustes = ajustes.concat(g.ajustes);
      var nueva = Object.assign({}, o, { fondo: p.fondo, texto: p.texto, acento: p.acento, acento2: p.acento2, tenue: p.tenue });
      nueva.borde = o.borde === o.acento ? p.acento : o.borde === o.texto ? p.texto : PD.mezcla(p.fondo, "#000000", 0.4);
      var tar = PD.mezcla(p.fondo, p.texto, 0.08);
      nueva.tarjeta = PD.contraste(p.texto, tar) >= 4.5 ? tar : p.fondo;
      d.paleta = nueva;
      if (d.fondo && d.fondo.colores) d.fondo.colores = p.fondo2 ? [p.fondo, p.fondo2] : [p.fondo, p.tenue];
      if (d.fondo && d.fondo.color && d.paleta[d.fondo.color] === undefined) d.fondo.color = "tenue";
      if (p.fondo2) d.fondo = Object.assign({}, d.fondo || {}, { tipo: "degradado", colores: [p.fondo, p.fondo2], angulo: (d.fondo && d.fondo.angulo) || 90 });
    }
    var tp = dir.tipografia;
    if (tp) {
      d.fuentes = Object.assign({}, def.fuentes || {}); d.pesos = Object.assign({}, def.pesos || {});
      if (tp.titular) d.fuentes.display = tp.titular;
      if (tp.cuerpo) d.fuentes.sans = tp.cuerpo;
      if (tp.pesoTitular) d.pesos.display = tp.pesoTitular;
      if (tp.pesoCuerpo) d.pesos.sans = tp.pesoCuerpo;
      if (tp.mayusculas !== undefined) d.mayusculas = !!tp.mayusculas;
    }
    var R = PD.RITMOS[dir.ritmo || "medio"];
    d.movimiento = Object.assign({}, def.movimiento || {});
    if (R.stagger !== null) d.movimiento.stagger = R.stagger;
    if (R.energia) d.movimiento.energia = R.energia;
    if (dir.semilla !== undefined) d.semilla = dir.semilla;
    var f = dir.fondo;
    if (f) {
      var c = d.paleta || {}, colores = f.colores && f.colores.length ? f.colores : [c.fondo, c.tenue || c.fondo];
      if (f.tipo === "liso") d.fondo = { tipo: "liso" };
      else if (f.tipo === "degradado") d.fondo = { tipo: "degradado", colores: colores, angulo: f.angulo === undefined ? 90 : f.angulo };
      else if (f.tipo === "malla") d.fondo = { tipo: "malla", colores: f.colores && f.colores.length ? f.colores : [c.acento, c.acento2 || c.acento], alpha: 0.5 };
      else if (f.tipo === "patron") d.fondo = { tipo: f.patron || "puntos", color: "acento", alpha: 0.2, paso: Math.round(90 * (f.escala || 1)), grosor: 2 };
      if (d.fondo && f.tipo !== "liso" && f.tipo !== "imagen") d.fondo.glow = true;
      else if (f.tipo === "imagen") d.fondo = { tipo: "imagen", ruta: f.imagen };
    }
    if (dir.casa) PD.aplicarCasa(d, dir.casa);
    var tex = (d.textura || []).filter(function (x) { return x.tipo !== "grano" && x.tipo !== "vineta"; }), L = dir.luz;
    if (L) {
      var keep = (d.textura || []).filter(function (x) { return x.tipo === "grano" || x.tipo === "vineta"; });
      if (L.grano === undefined && L.vineta === undefined) tex = tex.concat(keep);
      if (L.vineta !== undefined && L.vineta > 0) tex.push({ tipo: "vineta", cantidad: L.vineta });
      if (L.grano !== undefined && L.grano > 0) tex.push({ tipo: "grano", cantidad: L.grano });
      if (L.grano === undefined && L.vineta !== undefined) tex = tex.concat(keep.filter(function (x) { return x.tipo === "grano"; }));
      if (L.vineta === undefined && L.grano !== undefined) tex = tex.concat(keep.filter(function (x) { return x.tipo === "vineta"; }));
      d.textura = tex;
    }
    return { def: d, ajustes: ajustes };
  };

  // ---------------------------------------------------------------- cámara (cualquier escena)
  /** u = avance 0..1 de la escena, tl = segundos desde que empieza. Deriva solo de t y la semilla. */
  PD.camara = function (tipo, u, tl, semilla) {
    u = clamp(u, 0, 1);
    var e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2, s = (Number(semilla) || 0) * 0.37;
    switch (tipo) {
      case "acercar": return { z: 1 + 0.12 * e, x: 0, y: 0, rot: 0 };
      case "alejar": return { z: 1.12 - 0.12 * e, x: 0, y: 0, rot: 0 };
      case "izquierda": return { z: 1.1, x: 0.04 - 0.08 * e, y: 0, rot: 0 };
      case "derecha": return { z: 1.1, x: -0.04 + 0.08 * e, y: 0, rot: 0 };
      case "arriba": return { z: 1.1, x: 0, y: 0.04 - 0.08 * e, rot: 0 };
      case "abajo": return { z: 1.1, x: 0, y: -0.04 + 0.08 * e, rot: 0 };
      case "revelado-lateral": return { z: 1.12, x: -0.05 * (1 - e), y: 0, rot: 0 };
      case "giro-cenital":
      case "orbita": return { z: 1.06, x: 0.022 * Math.sin(tl * 0.55 + s), y: 0.016 * Math.cos(tl * 0.45 + s), rot: 0.006 * Math.sin(tl * 0.4 + s) };
      case "sacudida": return { z: 1.02, x: 0.006 * (Math.sin(tl * 37 + s) + 0.5 * Math.sin(tl * 61 + s * 2)), y: 0.005 * (Math.sin(tl * 43 + s * 3) + 0.5 * Math.sin(tl * 71 + s)), rot: 0.0025 * Math.sin(tl * 29 + s) };
      default: return { z: 1, x: 0, y: 0, rot: 0 };
    }
  };

  // ---------------------------------------------------------------- cámara con capas: movimientos nuevos y encuadre
  /**
   * PD.camaraEscena({camara, encuadre}, u, tl, semilla, ctx) → { fondo, medio, frente, blur:{fondo, medio} }, cada capa { z, x, y, rot } (x e y en fracción de W y H, como PD.camara).
   *   fondo = el fondo del estilo · medio = el contenido de la escena (formato + presentador) · frente = la atmósfera (clima, luna).
   *   ctx = { W, H, foco?:{x,y,w,h} (caja del elemento destacado; sin ella, el centro óptico), ruta?:[{u,x,y}] (centro del elemento destacado en el tiempo),
   *           caja?:{x0,y0,x1,y1} (unión del texto de la escena), seguro?:{x,y,w,h} }.
   * Las amplitudes van en fracción del LADO CORTO (1080 px en 1080p y en 9:16), así un paneo mueve lo mismo en 16:9 y en vertical.
   * Con `caja` y `seguro`, el texto de la escena nunca sale de la zona segura (agrandada por PD.ZOOM_SEGURO): se limita el zoom y el desplazamiento.
   * Puro: depende solo de sus argumentos (el ruido es un valor suave por semilla, sin Math.random).
   */
  PD.CAMARAS_NUEVAS = ["paralaje", "foco", "empuje-dato", "dolly-zoom", "paneo-inercia", "seguimiento", "temblor-mano"];
  PD.ENCUADRES = ["general", "medio", "detalle"];
  PD.ENCUADRE_ZOOM = { general: 1, medio: 1.07, detalle: 1.15 };
  PD.ZOOM_SEGURO = 1.12;
  var suave = function (x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  var cubico = function (x) { x = clamp(x, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  var hashN = function (n, s) { var h = Math.imul(n ^ s, 374761393); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 * 2 - 1; };
  var ruido = function (t, s) { var i = Math.floor(t), f = suave(t - i); return hashN(i, s) * (1 - f) + hashN(i + 1, s) * f; };
  var capaNeutra = function () { return { z: 1, x: 0, y: 0, rot: 0 }; };

  /** Paneo con arranque y frenado suaves y un pasón del 5 % al final que vuelve a su sitio: 0 → ~1.05 → 1. */
  PD.inerciaCurva = function (u) { u = clamp(u, 0, 1); return u < 0.78 ? 1.05 * suave(u / 0.78) : 1.05 - 0.05 * suave((u - 0.78) / 0.22); };

  /** Ajusta una capa para que la caja de texto, ya transformada, quede dentro de la zona segura agrandada. */
  PD.limitarATexto = function (c, caja, seguro, W, H, kz) {
    if (!caja || !seguro) return c;
    var k = kz || PD.ZOOM_SEGURO, cx = W / 2, cy = H / 2, mr = Math.abs(c.rot) * Math.max(W, H) * 0.5 + 4;
    var z0 = cx + (seguro.x - cx) * k + mr, z1 = cx + (seguro.x + seguro.w - cx) * k - mr, w0 = cy + (seguro.y - cy) * k + mr, w1 = cy + (seguro.y + seguro.h - cy) * k - mr;
    // la zona segura agrandada puede pasar del cuadro (en 16:9 la zona ya llega casi a los bordes): el texto con cámara nunca sale de la imagen, con un margen del 1,2 % del ancho y 1 % del alto
    var ex = W * 0.012, ey = H * 0.01;
    z0 = Math.max(z0, ex); z1 = Math.min(z1, W - ex); w0 = Math.max(w0, ey); w1 = Math.min(w1, H - ey);
    var bw = caja.x1 - caja.x0, bh = caja.y1 - caja.y0, z = c.z;
    if (bw > 1) z = Math.min(z, (z1 - z0) / bw);
    if (bh > 1) z = Math.min(z, (w1 - w0) / bh);
    z = Math.max(1, z);
    var lx = z0 - (cx + z * (caja.x0 - cx)), hx = z1 - (cx + z * (caja.x1 - cx)), ly = w0 - (cy + z * (caja.y0 - cy)), hy = w1 - (cy + z * (caja.y1 - cy));
    var tx = c.x * W, ty = c.y * H;
    tx = lx > hx ? (lx + hx) / 2 : clamp(tx, lx, hx); ty = ly > hy ? (ly + hy) / 2 : clamp(ty, ly, hy);
    return { z: z, x: tx / W, y: ty / H, rot: c.rot };
  };

  /** El fondo nunca deja ver el borde del cuadro: zoom mínimo según lo que se desplaza, se gira y se desenfoca. */
  function cubrir(c, blur, W, H) {
    var zx = 1 + 2 * (Math.abs(c.x * W) + 2.5 * blur) / W, zy = 1 + 2 * (Math.abs(c.y * H) + 2.5 * blur) / H;
    return { z: Math.max(c.z, zx, zy) + 1.5 * Math.abs(c.rot), x: c.x, y: c.y, rot: c.rot };
  }
  function pasoRuta(ruta, u) {
    if (!ruta || !ruta.length) return null;
    if (u <= ruta[0].u) return { x: ruta[0].x, y: ruta[0].y };
    for (var i = 1; i < ruta.length; i++) if (u <= ruta[i].u) { var a = ruta[i - 1], b = ruta[i], f = suave((u - a.u) / Math.max(1e-6, b.u - a.u)); return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }; }
    var l = ruta[ruta.length - 1]; return { x: l.x, y: l.y };
  }

  function capasCrudas(esc, u, tl, semilla, ctx) {
    ctx = ctx || {}; u = clamp(u, 0, 1);
    var W = ctx.W || 1080, H = ctx.H || 1920, m = Math.min(W, H), cx = W / 2, cy = H / 2, sd = Math.imul(Math.round(Number(semilla) || 0) | 0, 2654435761) | 0;
    var fx = function (a) { return a * m / W; }, fy = function (a) { return a * m / H; }, esc1 = m / 1080;
    var P = ctx.foco ? { x: ctx.foco.x + ctx.foco.w / 2, y: ctx.foco.y + ctx.foco.h / 2 } : { x: cx, y: H * 0.45 };       // centro óptico: un poco sobre el centro geométrico
    var dir = hashN(7, sd) < 0 ? -1 : 1, e = suave(u);
    var fondo = capaNeutra(), medio = capaNeutra(), frente = capaNeutra(), blur = { fondo: 0, medio: 0 };
    switch (esc.camara) {
      case "paralaje": {
        var p = (e - 0.5) * dir;
        fondo = { z: 1.04, x: -p * fx(0.014), y: p * fy(0.008), rot: 0 }; medio = { z: 1.03, x: -p * fx(0.045), y: 0, rot: 0 }; frente = { z: 1.05, x: -p * fx(0.08), y: 0, rot: 0 };
        break;
      }
      case "foco":
        blur.fondo = 10 * esc1 * e; blur.medio = 5 * esc1 * (1 - suave(u / 0.5));
        fondo = { z: 1.06, x: 0, y: 0, rot: 0 }; medio = { z: 1 + 0.03 * e, x: 0, y: 0, rot: 0 }; frente = { z: 1.03, x: 0, y: 0, rot: 0 };
        break;
      case "empuje-dato": {
        var z = 1 + 0.26 * Math.pow(u, 2.2), kP = 1.5, px = cx + (P.x - cx) * kP, py = cy + (P.y - cy) * kP;      // el pivote queda más allá del dato: al crecer, el dato se acerca al centro
        medio = { z: z, x: (1 - z) * (px - cx) / W, y: (1 - z) * (py - cy) / H, rot: 0 };
        fondo = { z: 1 + (z - 1) * 0.5, x: 0, y: 0, rot: 0 }; frente = { z: 1 + (z - 1) * 0.7, x: 0, y: 0, rot: 0 };
        break;
      }
      case "dolly-zoom": {
        var ed = cubico(u);
        fondo = { z: 1 + 0.2 * ed, x: 0, y: 0, rot: 0 }; medio = { z: 1.07 - 0.07 * ed, x: 0, y: 0, rot: 0 }; frente = { z: 1 + 0.2 * ed, x: 0, y: 0, rot: 0 };
        break;
      }
      case "paneo-inercia": {
        var q = (PD.inerciaCurva(u) - 0.5) * dir;
        medio = { z: 1.08, x: fx(0.09) * q, y: 0, rot: 0 }; fondo = { z: 1.05, x: fx(0.06) * q, y: 0, rot: 0 }; frente = { z: 1.08, x: fx(0.11) * q, y: 0, rot: 0 };
        break;
      }
      case "seguimiento": {
        var ruta = ctx.ruta, fin = pasoRuta(ruta, 1), ahora = pasoRuta(ruta, u), tx, ty;
        var mueve = ruta && ruta.length > 1 && (Math.abs(ruta[0].x - fin.x) + Math.abs(ruta[0].y - fin.y)) > 0.012 * m;
        if (mueve) { tx = clamp((fin.x - ahora.x) * 0.55, -0.06 * m, 0.06 * m); ty = clamp((fin.y - ahora.y) * 0.55, -0.06 * m, 0.06 * m); }
        else { tx = dir * 0.05 * m * (0.5 - e); ty = 0.012 * m * (0.5 - e); }       // sin nada que se desplace en el formato, la cámara acompaña un deslizamiento suave
        var zs = 1.05 + 0.04 * e;
        medio = { z: zs, x: tx / W, y: ty / H, rot: 0 }; fondo = { z: 1.08, x: tx * 0.6 / W, y: ty * 0.6 / H, rot: 0 }; frente = { z: 1.08, x: tx * 1.1 / W, y: ty * 1.1 / H, rot: 0 };
        break;
      }
      case "temblor-mano": {
        var sx = sd ^ 0x1b873593, sy = sd ^ 0x2545f491, sr = sd ^ 0x68e31da4, sz = sd ^ 0x7f4a7c15;
        var t = tl, c = { z: 1.025 + 0.006 * ruido(t * 0.6 + 9, sz), x: fx(0.0035) * (ruido(t * 1.3, sx) + 0.5 * ruido(t * 3.1 + 11, sx)), y: fy(0.0035) * (ruido(t * 1.1 + 3, sy) + 0.5 * ruido(t * 2.9 + 17, sy)), rot: 0.0012 * ruido(t * 0.9 + 5, sr) };
        fondo = { z: c.z, x: c.x * 0.8, y: c.y * 0.8, rot: c.rot }; medio = c; frente = { z: c.z, x: c.x * 1.2, y: c.y * 1.2, rot: c.rot };
        break;
      }
      default: break;
    }
    // Encuadre: escala inicial de toda la escena (recorte) hacia el elemento destacado; las capas lo componen por fuera de su movimiento.
    var ze = PD.ENCUADRE_ZOOM[esc.encuadre] || 1;
    if (ze !== 1) {
      var tex = (1 - ze) * (P.x - cx), tey = (1 - ze) * (P.y - cy);
      var comp = function (c) { return { z: c.z * ze, x: (c.x * W * ze + tex) / W, y: (c.y * H * ze + tey) / H, rot: c.rot }; };
      fondo = comp(fondo); medio = comp(medio); frente = comp(frente);
    }
    return { fondo: fondo, medio: medio, frente: frente, blur: blur, W: W, H: H, esc1: esc1 };
  }
  /** El fondo cubre el cuadro, el texto queda en la zona segura. */
  function cerrar(r, ctx) { return { fondo: cubrir(r.fondo, r.blur.fondo, r.W, r.H), medio: PD.limitarATexto(r.medio, ctx.caja, ctx.seguro, r.W, r.H, ctx.zoomSeguro), frente: cubrir(r.frente, 0, r.W, r.H), blur: r.blur }; }
  PD.camaraEscena = function (esc, u, tl, semilla, ctx) { ctx = ctx || {}; return cerrar(capasCrudas(esc, u, tl, semilla, ctx), ctx); };

  // ---------------------------------------------------------------- sub-planos: cortes de plano DENTRO de una escena (ritmo de reel, 2026-11-21)
  /**
   * Una escena larga se parte en planos de ~2–3 s (general → detalle → otro ángulo → revelado) con un corte seco entre ellos: la misma escena, sin
   * pedir escenas nuevas al Director. Ninguna toma queda quieta más de PD.TOMA_MAX segundos (la hoja de contacto lo mide: «toma-sostenida»).
   *   PD.subPlanos(dur, {ritmo, encuadre, camara, semilla}) → null (escena corta) | [{ de, a, encuadre, camara, angulo }]  (segundos desde el inicio de la escena)
   *   PD.planoEn(planos, t) → índice del plano en t
   *   PD.camaraPlano(planos, t, tl, semilla, ctx) → capas { fondo, medio, frente, blur, plano }  (t = segundos desde el inicio de la escena)
   * Puro: depende solo de sus argumentos.
   */
  PD.TOMA_MAX = 3;
  PD.CON_CAMARA_MAX = 4.5;
  PD.PLANO_SEG = { calmo: 2.8, medio: 2.4, rapido: 2.0 };
  PD.CLASICAS = ["acercar", "alejar", "izquierda", "derecha", "arriba", "abajo", "orbita", "sacudida"];
  var CICLO_PLANOS = [
    { encuadre: "detalle", camara: "empuje-dato", angulo: 0 },        // del general al detalle
    { encuadre: "medio", camara: "paneo-inercia", angulo: 1 },        // cambio de ángulo
    { encuadre: "general", camara: "alejar", angulo: 0 },             // revelado
    { encuadre: "detalle", camara: "seguimiento", angulo: -1 },       // otro detalle, desde el otro lado
  ];
  var FONDO_PLANO = [1, 1.16, 1.07, 1.22];                            // el fondo cambia de escala en cada corte: el corte se lee aunque el texto limite el zoom
  PD.subPlanos = function (dur, o) {
    o = o || {}; dur = Number(dur) || 0;
    if (!(dur > PD.TOMA_MAX + 0.25)) return null;
    if (o.camara && o.camara !== "ninguna" && !(dur > PD.CON_CAMARA_MAX)) return null;       // con un movimiento del Director la toma no está quieta: se parte desde 4,5 s
    var seg = PD.PLANO_SEG[o.ritmo] || PD.PLANO_SEG.medio, n = Math.max(2, Math.round(dur / seg), Math.ceil(dur / PD.TOMA_MAX - 1e-9)), d = dur / n;
    var sd = Math.imul(Math.round(Number(o.semilla) || 0) | 0, 2654435761) | 0, off = Math.floor((hashN(3, sd) + 1) * 2) % CICLO_PLANOS.length, giro = hashN(5, sd) < 0 ? -1 : 1;
    var r3 = function (x) { return Math.round(x * 1000) / 1000; };
    var out = [{ de: 0, a: r3(d), encuadre: o.encuadre || "general", camara: o.camara || null, angulo: 0 }];
    for (var i = 1, k = off; i < n; i++, k++) {
      var c = CICLO_PLANOS[k % CICLO_PLANOS.length];
      if (c.encuadre === out[i - 1].encuadre || c.camara === out[i - 1].camara) { k++; c = CICLO_PLANOS[k % CICLO_PLANOS.length]; }
      out.push({ de: r3(i * d), a: i === n - 1 ? r3(dur) : r3((i + 1) * d), encuadre: c.encuadre, camara: c.camara, angulo: c.angulo * giro });
    }
    return out;
  };
  PD.planoEn = function (planos, t) { var j = 0; for (var i = 0; i < planos.length; i++) if (t >= planos[i].de - 1e-9) j = i; return j; };
  PD.camaraPlano = function (planos, t, tl, semilla, ctx) {
    ctx = ctx || {};
    var j = PD.planoEn(planos, t), p = planos[j], u = clamp((t - p.de) / Math.max(0.3, p.a - p.de), 0, 1), cam = p.camara || null;
    var r = capasCrudas({ camara: cam && PD.CAMARAS_NUEVAS.indexOf(cam) >= 0 ? cam : null, encuadre: p.encuadre }, u, tl, (Number(semilla) || 0) + j * 7, ctx);
    if (cam && PD.CLASICAS.indexOf(cam) >= 0) {
      var cl = PD.camara(cam, u, tl, (Number(semilla) || 0) + j);
      r.medio = { z: r.medio.z * cl.z, x: r.medio.x + cl.x, y: r.medio.y + cl.y, rot: r.medio.rot + cl.rot };
      r.fondo = { z: r.fondo.z * (1 + (cl.z - 1) * 0.6), x: r.fondo.x + cl.x * 0.6, y: r.fondo.y + cl.y * 0.6, rot: r.fondo.rot + cl.rot };
      r.frente = { z: r.frente.z * (1 + (cl.z - 1) * 1.2), x: r.frente.x + cl.x * 1.2, y: r.frente.y + cl.y * 1.2, rot: r.frente.rot + cl.rot };
    }
    if (p.angulo) { r.medio.rot += 0.03 * p.angulo; r.fondo.rot += 0.045 * p.angulo; r.fondo.x += 0.025 * p.angulo; r.frente.rot += 0.05 * p.angulo; }
    r.fondo.z *= FONDO_PLANO[j % FONDO_PLANO.length] * (1 + 0.07 * suave(u));       // el fondo SIEMPRE deriva dentro del plano: aunque el texto no deje zoom, la toma no queda quieta
    r.fondo.x += 0.03 * (suave(u) - 0.5) * (j % 2 ? 1 : -1); r.frente.x += 0.05 * (suave(u) - 0.5) * (j % 2 ? 1 : -1);
    if (p.encuadre === "detalle") r.blur.fondo = Math.max(r.blur.fondo, 6 * r.esc1);
    // ctx.zoomSeguro: margen de la zona segura para el texto. En una escena SIN cámara del Director los sub-planos los pone el motor: el que llama pasa 1
    // (zona segura exacta, como sin cámara) y, si el texto no deja holgura, el plano va sin giro.
    var c = cerrar(r, ctx), kz = ctx.zoomSeguro || PD.ZOOM_SEGURO;
    if (c.medio.rot && ctx.caja && ctx.seguro) { var sinGiro = PD.limitarATexto({ z: r.medio.z, x: r.medio.x, y: r.medio.y, rot: 0 }, ctx.caja, ctx.seguro, r.W, r.H, kz); if (sinGiro.z <= 1.0001 || c.medio.z <= 1.0001) c.medio = sinGiro; }
    c.plano = j; return c;
  };

  // ---------------------------------------------------------------- luz sobre imágenes (solo con DOM)
  PD.tratarImagen = function (img, luz, semilla) {
    var W = Math.min(img.width, 2048), H = Math.round(img.height * W / img.width), c = document.createElement("canvas"); c.width = W; c.height = H;
    var g = c.getContext("2d", { willReadFrequently: true });
    if (luz.desenfoque > 0) { g.filter = "blur(" + Math.round(luz.desenfoque * W / 1080) + "px)"; var m = Math.round(luz.desenfoque * 2 * W / 1080); g.drawImage(img, -m, -m, W + 2 * m, H + 2 * m); g.filter = "none"; }
    else g.drawImage(img, 0, 0, W, H);
    if (luz.tinte && luz.tinte.intensidad > 0) {
      g.save(); g.globalCompositeOperation = "multiply"; g.globalAlpha = luz.tinte.intensidad; g.fillStyle = luz.tinte.color; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = "source-over"; g.globalAlpha = luz.tinte.intensidad * 0.25; g.fillRect(0, 0, W, H); g.restore();
    }
    if (luz.velo && luz.velo !== "ninguno") {
      var gr = luz.velo === "abajo" ? g.createLinearGradient(0, H * 0.35, 0, H) : luz.velo === "lateral" ? g.createLinearGradient(0, 0, W, 0) : null;
      if (gr) { gr.addColorStop(0, "rgba(0,0,0," + (luz.velo === "abajo" ? 0 : 0.7) + ")"); gr.addColorStop(1, "rgba(0,0,0," + (luz.velo === "abajo" ? 0.75 : 0) + ")"); g.fillStyle = gr; }
      else g.fillStyle = "rgba(0,0,0,0.5)";
      g.fillRect(0, 0, W, H);
    }
    if (luz.vineta > 0) { var v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0," + clamp(luz.vineta, 0, 1) + ")"); g.fillStyle = v; g.fillRect(0, 0, W, H); }
    if (luz.grano > 0) {
      var im = g.getImageData(0, 0, W, H), d = im.data, a = clamp(luz.grano, 0, 1) * 70, sd = (Number(semilla) || 0) | 0;
      for (var i = 0, p = 0; i < d.length; i += 4, p++) {
        var hh = Math.imul(p ^ sd, 374761393); hh = Math.imul(hh ^ (hh >>> 13), 1274126177); var n = (((hh ^ (hh >>> 16)) >>> 0) / 4294967296 - 0.5) * a;
        d[i] = clamp(d[i] + n, 0, 255); d[i + 1] = clamp(d[i + 1] + n, 0, 255); d[i + 2] = clamp(d[i + 2] + n, 0, 255);
      }
      g.putImageData(im, 0, 0);
    }
    return c;
  };

  // ---------------------------------------------------------------- envolvente de amplitud de un audio (para el habla de avatares y títeres)
  /** RMS cada `paso` s (por defecto 20 ms) de un AudioBuffer/arreglo de canales, normalizado a 0..1 con suavizado; deterministas. */
  PD.envolvente = function (canales, rate, paso) {
    paso = paso || 0.02;
    var n = canales[0].length, w = Math.max(1, Math.round(rate * paso)), out = [], pico = 0;
    for (var s = 0; s < n; s += w) {
      var acc = 0, c = 0;
      for (var q = s; q < Math.min(n, s + w); q++) { var v = 0; for (var k = 0; k < canales.length; k++) v += canales[k][q]; v /= canales.length; acc += v * v; c++; }
      var r = Math.sqrt(acc / c); out.push(r); if (r > pico) pico = r;
    }
    if (pico < 0.004) return { paso: paso, v: out.map(function () { return 0; }) };                     // silencio: nada se mueve
    var sm = [], prev = 0;
    for (var i = 0; i < out.length; i++) { var t = Math.min(1, Math.pow(out[i] / pico, 0.7)); prev = t > prev ? prev + (t - prev) * 0.7 : prev + (t - prev) * 0.35; sm.push(Math.round(prev * 1000) / 1000); }
    return { paso: paso, v: sm };
  };
  PD.ampEn = function (env, t) {
    if (!env || t < 0) return 0;
    var f = t / env.paso, i = Math.floor(f);
    if (i >= env.v.length - 1) return i === env.v.length - 1 ? env.v[i] : 0;
    return env.v[i] + (env.v[i + 1] - env.v[i]) * (f - i);
  };

  if (typeof module !== "undefined" && module.exports) module.exports = PD;
  root.PraderaDireccion = PD;
  if (root.PraderaVideo) root.PraderaVideo.direccion = PD;
})(typeof window !== "undefined" ? window : globalThis);
