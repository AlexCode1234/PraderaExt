/*
 * Pradera · disposición por relación de aspecto y zonas seguras (lo usa la escena «guion»).
 *
 *   PV.layout(aspecto, red, { zonas?: {top,bottom,left,right} }) → { W, H, u, aspecto, red, perfil, seguro:{x,y,w,h}, centro:{x,y}, margen }
 *
 * Todo se dibuja en coordenadas NATIVAS (1080 de lado corto: 9:16 = 1080x1920, 1:1 = 1080x1080, 4:5 = 1080x1350, 16:9 = 1920x1080);
 * si el video se pide a otro tamaño, la escena escala el lienzo entero. Lo informativo (texto, precios, botones) va dentro de `seguro`.
 * Los márgenes de cada perfil viven en media/video/zonas.json (el motor los entrega en window.PRADERA_ZONAS) y se pueden pisar con `zonas`.
 */
(function (root) {
  "use strict";
  var PV = root.PraderaVideo;
  if (!PV || PV.layout) return;
  var DEFAULT = {
    tamanos: { "9:16": [1080, 1920], "1:1": [1080, 1080], "4:5": [1080, 1350], "16:9": [1920, 1080] },
    perfiles: {
      "universal-9x16": { top: 285, bottom: 340, left: 64, right: 120 }, tiktok: { top: 140, bottom: 300, left: 64, right: 130 },
      reels: { top: 250, bottom: 300, left: 64, right: 100 }, shorts: { top: 140, bottom: 340, left: 64, right: 120 },
      "cuadrado-4x5": { top: 64, bottom: 120, left: 64, right: 64 }, "cuadrado-1x1": { top: 64, bottom: 120, left: 64, right: 64 },
      "horizontal-16x9": { top: 54, bottom: 80, left: 96, right: 96 },
    },
    porAspecto: { "9:16": { reels: "reels", tiktok: "tiktok", shorts: "shorts", linkedin: "universal-9x16", generico: "universal-9x16" }, "4:5": { "*": "cuadrado-4x5" }, "1:1": { "*": "cuadrado-1x1" }, "16:9": { "*": "horizontal-16x9" } },
  };
  var Z = function () { return root.PRADERA_ZONAS || DEFAULT; };
  PV.ASPECTOS = ["9:16", "1:1", "4:5", "16:9"];
  PV.REDES = ["reels", "tiktok", "shorts", "linkedin", "generico"];
  PV.sizeOf = function (aspecto) { var s = Z().tamanos[aspecto]; if (!s) throw new Error("Relación de aspecto desconocida: " + aspecto + " (usa " + PV.ASPECTOS.join(", ") + ")."); return { W: s[0], H: s[1] }; };
  PV.layout = function (aspecto, red, over) {
    var sz = PV.sizeOf(aspecto), map = Z().porAspecto[aspecto] || {}, perfil = map[red || "generico"] || map["*"] || map.generico;
    var m = Object.assign({}, Z().perfiles[perfil], (over && over.zonas) || {});
    var x = m.left, y = m.top, w = sz.W - m.left - m.right, h = sz.H - m.top - m.bottom;
    if (!(w > 100 && h > 100)) throw new Error("Las zonas seguras dejan un área demasiado chica (" + w + "x" + h + ").");
    return { W: sz.W, H: sz.H, u: 1, aspecto: aspecto, red: red || "generico", perfil: perfil, margen: m, seguro: { x: x, y: y, w: w, h: h }, centro: { x: x + w / 2, y: y + h / 2 } };
  };
})(typeof window !== "undefined" ? window : globalThis);
