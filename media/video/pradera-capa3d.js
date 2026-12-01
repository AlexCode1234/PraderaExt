/*
 * Pradera · formato «capa3d» del guion: una escena con cámara real (three.js) dentro del MISMO video que las escenas 2D.
 *
 *   PV.formatos.capa3d(g, datos, S, L, len, ctx) → { ev, draw(g, t), info(t) }
 *   PV.capa3d.cargar()  → carga three.js y la capa 3D (una sola vez; solo se pide cuando el guion trae alguna escena «capa3d»)
 *
 * La escena 3D se dibuja en un lienzo WebGL compartido del tamaño del video y se copia al lienzo de la escena 2D: por eso las transiciones, los
 * subtítulos y la marca funcionan igual que con cualquier otro formato. Es determinista: el cuadro sale solo de (datos, t). Los GLB vienen del mismo
 * camino que los personajes 3D (PRADERA_MODELOS → PV.preparar3d → PV.gltf3d); las imágenes, de las del guion (ctx.img).
 *
 * datos: { estilo: anime|papel|neutro, estiloParams?, fondo?, planos: [{tipo, capa|z, x, y, alto, …}], modelo?: {id, clip, alto, pos, giro},
 *          camara3d?: {movimiento, intensidad, …}, impactos?: [{at, cuadros}], velocidad?: {modo, at, dur, intensidad, …}, semilla? }
 * Los tiempos de impactos y velocidad cuentan desde el inicio de la escena (sin la transición de entrada).
 */
(function (root) {
  "use strict";
  var PV = root.PraderaVideo;
  if (!PV || !PV.formatos || !PV.fmt || PV.formatos.capa3d) return;
  var C3 = PV.capa3d = { G: null, cargada: false };
  var LIBS = [["PraderaThree", "../vendor/pradera-three.js"], ["PraderaCamara3D", "../pradera-camara3d.js"], ["PraderaEstilos3D", "../pradera-estilos3d.js"], ["PraderaEscena3D", "../pradera-escena3d.js"]];

  function cargaScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement("script"); s.src = new URL(src, document.baseURI).href;
      s.onload = res; s.onerror = function () { rej(new Error("No pude cargar la capa 3D (" + src + "). Reinstala la extensión.")); };
      document.head.appendChild(s);
    });
  }
  /** Carga three.js y la capa 3D. Se llama antes de dibujar un guion que tiene escenas «capa3d». */
  C3.cargar = async function () {
    if (C3.cargada) return;
    for (var i = 0; i < LIBS.length; i++) if (!root[LIBS[i][0]]) await cargaScript(LIBS[i][1]);
    C3.cargada = true;
  };

  /** Renderer compartido del tamaño del lienzo del video (se rehace si cambia el tamaño). */
  function renderer(pw, ph) {
    if (C3.G && C3.G.W === pw && C3.G.H === ph) return C3.G;
    if (C3.G) { try { C3.G.r.dispose(); C3.G.rt.dispose(); } catch (e) { /* ya no estaba */ } C3.G = null; }
    var c = document.createElement("canvas"); c.width = pw; c.height = ph;
    C3.G = root.PraderaEscena3D.iniciarGL(c, pw, ph, { software: !!root.PRADERA_SOFTWARE3D });
    return C3.G;
  }

  /**
   * Copia el cuadro de WebGL al lienzo 2D leyendo los píxeles (readPixels → putImageData) y no con drawImage: así el lienzo 2D no cambia de modo de
   * composición según cuándo decida Chrome acelerarlo (con drawImage el texto 2D que sigue a una escena 3D salía a veces ±1 nivel distinto entre sesiones).
   */
  function pintar(g2, G) {
    var W = G.W, H = G.H, gl = G.gl, row = W * 4;
    if (!G.buf) { G.buf = new Uint8Array(W * H * 4); G.img = new ImageData(W, H); }
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, G.buf);
    var d = G.img.data;
    for (var y = 0; y < H; y++) d.set(G.buf.subarray((H - 1 - y) * row, (H - y) * row), y * row);       // WebGL lee de abajo hacia arriba
    g2.putImageData(G.img, 0, 0);
  }

  /** Los datos del formato → una toma de la capa 3D. `din` = segundos de la transición que trae la escena (la escena se dibuja desde ahí). */
  function tomaDe(d, len, din, ctx) {
    var cam = d.camara3d && typeof d.camara3d === "object" ? Object.assign({}, d.camara3d) : (ctx.camara ? { movimiento: ctx.camara } : { movimiento: "dolly-in", intensidad: 0.4 });
    var par = Object.assign({}, d.estiloParams || {});
    var imp = (Array.isArray(d.impactos) ? d.impactos : []).map(function (x) { return { at: Number(x.at) + din, cuadros: x.cuadros }; });
    if (imp.length) par.impactos = imp;
    if (d.velocidad && typeof d.velocidad === "object") par.velocidad = Object.assign({}, d.velocidad, { at: (Number(d.velocidad.at) || 0) + din });
    return { dur: len, estilo: d.estilo || "neutro", estiloParams: par, fondo: d.fondo, camara: cam, capas: Array.isArray(d.planos) ? d.planos.map(function (p) { return Object.assign({}, p); }) : [], modelo3d: d.modelo || null };
  }

  function huella(str) { var h = 0x811c9dc5; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0) % 1000; }

  PV.formatos.capa3d = function (g, d, S, L, len, ctx) {
    var E = PV.fmt.EV(), din = ctx.din || 0, pw = Math.round(L.W * PV.k), ph = Math.round(L.H * PV.k), esc = null;
    var toma = tomaDe(d, len, din, ctx), idx = huella(JSON.stringify(d));       // la semilla sale del contenido de la escena (no de cuántas se dibujaron antes)
    toma.modelo3d = toma.modelo3d && toma.modelo3d.id ? toma.modelo3d : null;
    // colores del estilo del guion (fondo, texto, acento…) o CSS; el texto usa la fuente de titulares del estilo (empaquetada)
    toma.fondo = S.color(d.fondo || "fondo");
    toma.capas.forEach(function (p) {
      if (p.tipo === "texto") { p.color = S.color(p.color || "texto"); p.fontFn = function (px) { return S.font("display", px, p.peso); }; }
      else { p.color = S.color(p.color || "acento"); if (p.color2) p.color2 = S.color(p.color2); if (p.bordeColor) p.bordeColor = S.color(p.bordeColor); }
    });
    toma.capas.forEach(function (p) { if (p.tipo === "imagen" && p.imagen && !ctx.img(p.imagen)) throw new Error("La capa 3D pide la imagen «" + p.imagen + "» y no está cargada."); });
    imp(toma).forEach(function (x) { E.add(x.at, "impacto", 1); });
    function imp(t) { return (t.estiloParams && t.estiloParams.impactos) || []; }
    /** Se arma al primer dibujo (síncrono: three.js y los GLB ya se cargaron en la preparación). */
    function armar() {
      if (esc) return esc;
      if (!root.PraderaEscena3D) throw new Error("La capa 3D no está cargada (falta PV.capa3d.cargar()).");
      var G = renderer(pw, ph), imagenes = {};
      toma.capas.forEach(function (p) { if (p.tipo === "imagen" && p.imagen) imagenes[p.imagen] = ctx.img(p.imagen); });
      if (toma.modelo3d && !(PV.gltf3d && PV.gltf3d[toma.modelo3d.id])) throw new Error("El modelo 3D «" + toma.modelo3d.id + "» no está cargado.");
      esc = root.PraderaEscena3D.construir(G, { semilla: d.semilla !== undefined ? d.semilla : (ctx.semilla || 7) + idx, tomas: [toma] }, { fps: ctx.fps || 30, gltf: PV.gltf3d || {}, imagenes: imagenes });
      esc.frame(0, 0); esc.frame(0, 0);          // el primer dibujo de WebGL de una escena sale distinto de los demás: se descarta para que el cuadro 0 sea igual en cada render
      return esc;
    }
    return {
      ev: E.l,
      draw: function (g2, t) {
        var e = armar(); e.frame(Math.max(0, Math.min(len, t)), 0);
        pintar(g2, C3.G);
        if (PV.recording) e.textos().forEach(function (q) { PV.rects.push({ x: q.x * L.W, y: q.y * L.H, w: q.w * L.W, h: q.h * L.H, t: q.t, a: 1 }); });       // los textos 3D entran a la medición de la hoja (cortado, zona segura, contraste)
      },
      info: function (t) { return { estilo: toma.estilo, camara: (toma.camara && toma.camara.movimiento) || null, gpu: C3.G ? C3.G.info : null, impactos: imp(toma), tl: t }; },
    };
  };
})(typeof window !== "undefined" ? window : globalThis);
