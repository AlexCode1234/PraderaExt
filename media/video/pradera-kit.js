/*
 * Pradera Kit (PK) — kit de animación que el animador usa DENTRO de la caja de la simulación (iframe sandbox + Worker, sin red).
 * Lo inyecta pradera-simulacion.js antes del código generado: el código del animador llama PK.* sin importar nada.
 *
 *   PK.cuadro(ctx, t, w, h, paleta)          primera línea del código 2D: fija el estado del cuadro (lienzo, tiempo, tamaño, hervor de la línea)
 *   tiempo y curvas   PK.ev, PK.pop, PK.EZ.*, PK.curva(x1,y1,x2,y2), PK.resorte/mover/pista, PK.RESORTE.*
 *   geometría         PK.elipse, PK.rrect, PK.arco, PK.capsula, PK.xform, PK.rotar, PK.bbox, PK.remuestrear, PK.subcamino, PK.puntoEn
 *   trazo a mano      PK.tinta, PK.pintar, PK.achurado, PK.lapiz, PK.punteado, PK.grano, PK.estallido, PK.destello, PK.texto
 *   cámara            PK.camara(cx, cy, zoom, rot), PK.pantalla(), PK.empuje(...)
 *   morph             PK.morph(A, B, u), PK.mezclaColor(a, b, u)
 *   papel recortado   PK.papel.{recorte, rect, pat, cara, chispa, persona, mano, reloj, gato, taza, planta, libros, etiqueta, fondo, PAL}
 *   estilo «limpio»   PK.estilo("limpio") = PK.limpio.{escenario, fondo, piso, zocalo, recorte, tarjeta, cinta, cartel, capitulo, contador, estrellitas, smear, aplaste, caer, banderines, plano, monito, acabado}
 *   curvas con nombre PK.ez("back.out(1.6)") · PK.linea (parámetro de posición) · PK.escalonar · PK.amortiguar (curvas de GSAP y Lenis reimplementadas)
 *   monitos 2D        PK.personaje(id, o).en(x, y).tam(px).mira(1|-1).vista(v).accion(nombre, t, o).expresion(e).boca(v).dibujar()   (rig «pradera.rig2d/2», compatible con /1)
 *   mundo y objetos   PK.mundo.*, PK.prop.*, PK.fisica.*
 *   activos           PK.imagen(nombre), PK.dibujarImagen(nombre, x, y, w, h, o)      (los pasa la página a la caja: sin red)
 *   collage           PK.collage.{escena, recorte, letras, flecha, cinta, grapa, tira, fondo, entrada, salida, flota, jitter, tq, capa, camara, trama, formas}  («pradera.collage/1»)
 *   3D                PK.q3d.{personaje, clips, hueso, alcanzar, sostener, toon, luces, suelo, camara, seguir}     (solo en estilo «3d»)
 *
 * Determinista: nada de Math.random ni Date; todo sale de (t, claves). Mismo t = mismos píxeles.
 * Procedencia: el núcleo (azar con claves, curvas, resortes en forma cerrada, geometría, línea que hierve, tinta, achurado, lápiz, punteado, grano, cámara,
 * morph por ángulo) y el estilo de papel recortado se portaron de cth9191/animate @7e5eb56 (MIT, © cth9191): plugins/animate/skills/animate/kit/{core,morph}.js
 * y styles/cut-paper/kit.js. Las curvas por personalidad, de LottieFiles/motion-design-skill @d77a9fc (MIT, © 2025 LottieFiles). Ver media/video/THIRD_PARTY.md.
 * El rig de monitos, las acciones, la física simple, el mundo y el 3D son propios de Pradera.
 *
 * Carga en Node (module.exports, para pruebas y para `activosDe`) y en la caja (self.PraderaKit → var PK).
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.PraderaKit = api;
})(typeof self !== "undefined" ? self : globalThis, function (root) {
  "use strict";

  var _OC = typeof OffscreenCanvas !== "undefined" ? OffscreenCanvas : null;
  var _cib = typeof createImageBitmap !== "undefined" ? createImageBitmap : null;
  var _Blob = typeof Blob !== "undefined" ? Blob : null;
  var _DM = typeof DOMMatrix !== "undefined" ? DOMMatrix : null;

  var PK = { version: "pradera.kit/1", RIG: "pradera.rig2d/2", RIG_COMPAT: ["pradera.rig2d/1"] };

  // =================================================================== estado del cuadro
  var S = { ctx: null, t: 0, W: 1080, H: 1920, B: 0, base: [1, 0, 0, 1, 0, 0], paleta: {}, pat: {}, UNIT: 1 };
  /** Fija el cuadro: lienzo, tiempo (s), tamaño lógico, paleta del video. Llamarlo PRIMERO en cada cuadro. */
  PK.cuadro = function (ctx, t, w, h, paleta) {
    S.ctx = ctx; S.t = +t || 0; S.W = w || 1080; S.H = h || 1920; S.B = Math.floor(S.t * 12); S.paleta = paleta || {}; S.pat = {};
    S.UNIT = Math.min(S.W, S.H) / 1080; collageReinicio();
    var m = ctx && ctx.getTransform ? ctx.getTransform() : null;
    S.base = m ? [m.a, m.b, m.c, m.d, m.e, m.f] : [1, 0, 0, 1, 0, 0];
    PK.ctx = ctx; PK.t = S.t; PK.W = S.W; PK.H = S.H; PK.B = S.B; PK.UNIT = S.UNIT; PK.paleta = S.paleta;
    return PK;
  };
  /** Tiempo «en dos» (12 cambios por segundo, como la animación hecha a mano). */
  PK.enDos = function (t) { return Math.floor((t === undefined ? S.t : t) * 12) / 12; };
  function setT(a, b, c, d, e, f) {
    var B = S.base;
    S.ctx.setTransform(B[0] * a + B[2] * b, B[1] * a + B[3] * b, B[0] * c + B[2] * d, B[1] * c + B[3] * d, B[0] * e + B[2] * f + B[4], B[1] * e + B[3] * f + B[5]);
  }
  PK.pantalla = function () { var B = S.base; S.ctx.setTransform(B[0], B[1], B[2], B[3], B[4], B[5]); };

  // =================================================================== azar con claves (animate/core.js)
  function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function hash() {
    var h = 2166136261 >>> 0;
    for (var k = 0; k < arguments.length; k++) { var s = String(arguments[k]); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= 124; h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  /** RNG(claves…) → { f() 0..1, r(a,b), n(amp) -amp..amp, i(a,b) entero, pick(lista) }. Mismas claves = misma secuencia. */
  function RNG() {
    var f = mulberry32(hash.apply(null, arguments));
    return { f: f, r: function (a, b) { return a + (b - a) * f(); }, n: function (amt) { return (f() * 2 - 1) * amt; }, i: function (a, b) { return a + Math.floor(f() * (b - a + 1)); }, pick: function (arr) { return arr[Math.floor(f() * arr.length)]; } };
  }
  PK.RNG = RNG; PK.hash = hash;

  // =================================================================== matemática, curvas, tiempo
  var TAU = Math.PI * 2, DEG = Math.PI / 180;
  var clamp = function (x, a, b) { a = a === undefined ? 0 : a; b = b === undefined ? 1 : b; return x < a ? a : x > b ? b : x; };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var seg = function (t, a, b) { return clamp((t - a) / (b - a)); };
  var dist = function (a, b) { return Math.hypot(b[0] - a[0], b[1] - a[1]); };
  var smooth = function (a, b, x) { var u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
  var mod = function (a, n) { return ((a % n) + n) % n; };
  /** Bézier cúbica (x1,y1,x2,y2) como en CSS: devuelve f(t) 0..1. */
  function curva(x1, y1, x2, y2) {
    return function (t) {
      t = clamp(t); if (t === 0 || t === 1) return t;
      var u = t; for (var i = 0; i < 8; i++) { var x = 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u - t, dx = 3 * (1 - u) * (1 - u) * x1 + 6 * (1 - u) * u * (x2 - x1) + 3 * u * u * (1 - x2); if (Math.abs(x) < 1e-5) break; u = clamp(u - x / (dx || 1e-6)); }
      return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
    };
  }
  var EZ = {
    lineal: function (t) { return clamp(t); },
    o2: function (t) { return 1 - Math.pow(1 - clamp(t), 2); }, o3: function (t) { return 1 - Math.pow(1 - clamp(t), 3); }, o5: function (t) { return 1 - Math.pow(1 - clamp(t), 5); },
    i2: function (t) { return Math.pow(clamp(t), 2); }, i3: function (t) { return Math.pow(clamp(t), 3); },
    io: function (t) { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    seno: function (t) { return -(Math.cos(Math.PI * clamp(t)) - 1) / 2; },
    back: function (t) { t = clamp(t) - 1; return 1 + 2.70158 * t * t * t + 1.70158 * t * t; },
    elastico: function (t) { t = clamp(t); if (t === 0 || t === 1) return t; return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * TAU / 3) + 1; },
    rebote: function (t) { t = clamp(t); var n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375; return n * (t -= 2.625 / d) * t + 0.984375; },
  };
  // curvas con nombre (motion-design-skill, timing-easing-tables): entrada = desacelera, salida = acelera, en pantalla = ambas
  EZ.estandar = curva(0.2, 0, 0, 1); EZ.enfasis = curva(0.05, 0.7, 0.1, 1); EZ.salida = curva(0.3, 0, 1, 1); EZ.suave = curva(0.4, 0, 0.2, 1); EZ.saltarin = curva(0.175, 0.885, 0.32, 1.275); EZ.latigo = curva(0.68, -0.55, 0.265, 1.55);
  // curvas con NOMBRE al modo de GSAP (greensock/gsap-skills, MIT: power1-4 · back · expo · circ · sine · elastic · bounce × in/out/inOut, con parámetros
  // «back.out(1.6)», «elastic.out(1, 0.3)») y la curva por defecto de Lenis (darkroomengineering/lenis, MIT: 1,001 − 2^(−10t), expo-out). Reimplementadas
  // desde la definición matemática: NO se usa ni se copia la librería GSAP.
  var EZ_IN = {
    none: function (t) { return t; }, power1: function (t) { return t * t; }, power2: function (t) { return t * t * t; }, power3: function (t) { return t * t * t * t; }, power4: function (t) { return t * t * t * t * t; },
    sine: function (t) { return 1 - Math.cos(t * Math.PI / 2); }, expo: function (t) { return t <= 0 ? 0 : Math.pow(2, 10 * (t - 1)); }, circ: function (t) { return 1 - Math.sqrt(Math.max(0, 1 - t * t)); },
    bounce: function (t) { return 1 - EZ.rebote(1 - t); },
  };
  var _ezCache = {};
  /** Curva por nombre: "back.out(1.6)", "power2.inOut", "expo.out", "elastic.out(1, 0.3)", "lenis", "none", una clave de PK.EZ ("io") o una función. → f(t) 0..1. */
  function ez(nombre) {
    if (typeof nombre === "function") return nombre;
    var k = String(nombre === undefined ? "power1.out" : nombre).replace(/\s+/g, "");
    if (_ezCache[k]) return _ezCache[k];
    if (EZ[k] && k !== "back") return (_ezCache[k] = EZ[k]);
    if (k === "lenis") return (_ezCache[k] = function (t) { return Math.min(1, 1.001 - Math.pow(2, -10 * clamp(t))); });
    var m = /^([a-z]+[1-4]?)(?:\.(in|out|inOut))?(?:\(([^)]*)\))?$/.exec(k);
    if (!m) throw new Error("Curva desconocida: «" + nombre + "» (usa power1-4, back, expo, circ, sine, elastic, bounce o none, con .in/.out/.inOut).");
    var fam = m[1], tipo = m[2] || "out", args = (m[3] || "").split(",").filter(Boolean).map(Number), fin;
    if (fam === "back") { var sb = args.length ? args[0] : 1.70158; fin = function (t) { return t * t * ((sb + 1) * t - sb); }; }
    else if (fam === "elastic") { var am = Math.max(1, args.length ? args[0] : 1), pe = args.length > 1 ? args[1] : 0.3, sh = pe / TAU * Math.asin(1 / am); fin = function (t) { if (t <= 0 || t >= 1) return t; return -(am * Math.pow(2, 10 * (t - 1)) * Math.sin((t - 1 - sh) * TAU / pe)); }; }
    else fin = EZ_IN[fam];
    if (!fin) throw new Error("Curva desconocida: «" + nombre + "».");
    var f = tipo === "in" ? function (t) { return fin(clamp(t)); } : tipo === "out" ? function (t) { return 1 - fin(1 - clamp(t)); } : function (t) { t = clamp(t); return t < 0.5 ? fin(t * 2) / 2 : 1 - fin((1 - t) * 2) / 2; };
    return (_ezCache[k] = f);
  }
  // las del estilo «limpio» (ficha del reel): entradas con sobrepaso 1,6 y contadores que frenan (expo-out de Lenis)
  EZ.entrada = ez("back.out(1.6)"); EZ.expoOut = ez("expo.out"); EZ.lenis = ez("lenis"); EZ.contador = EZ.lenis; EZ.caida = ez("bounce.out"); EZ.resorteGsap = ez("elastic.out(1, 0.4)");
  /**
   * Escalonado (stagger de GSAP): inicio de la pieza i de n. o: {cada (s, 0,07 = dominó del reel), desde: "inicio"|"centro"|"fin", total (s: reparte en vez de «cada»)}.
   */
  function escalonar(i, n, o) {
    o = o || {}; n = Math.max(1, n || 1); var cada = o.total !== undefined ? o.total / Math.max(1, n - 1) : (o.cada === undefined ? 0.07 : o.cada), d = o.desde || "inicio";
    var k = d === "fin" ? n - 1 - i : d === "centro" ? Math.abs(i - (n - 1) / 2) : i;
    return k * cada;
  }
  /**
   * Línea de tiempo con el PARÁMETRO DE POSICIÓN de GSAP, en forma cerrada (sin estado: cada cuadro la arma y la lee igual).
   *   var tl = PK.linea({ d: 0.4, ez: "back.out(1.6)" }).a("cartel").a("lupa", { d: 0.6 }, "<0.07").a("respuesta", {}, "+=0.3").a("pose", { d: 0.4 }, 2.6);
   *   tl.p("lupa") → 0..1 con su curva en el t del cuadro · tl.t("lupa") inicio · tl.fin("lupa") · tl.dur()
   * pos: número (absoluto) · ">" (al terminar la anterior; por defecto) · "<" (cuando empezó la anterior) · "<0.2" · ">-0.1" · "+=0.5" / "-=0.2" (desde el
   * final de la línea) · "nombre" o "nombre+=0.3" (desde el inicio de otra pieza).
   */
  function linea(def) {
    def = def || {}; var it = {}, ult = null, fin = 0;
    var api = {
      a: function (nombre, o, pos) {
        o = o || {}; var d = o.d === undefined ? (def.d === undefined ? 0.5 : def.d) : o.d, t0, m;
        if (typeof pos === "number") t0 = pos;
        else if (pos === undefined || pos === ">") t0 = ult ? ult.t0 + ult.d : 0;
        else if ((m = /^([<>])(-?[\d.]+)?$/.exec(pos))) t0 = (ult ? (m[1] === "<" ? ult.t0 : ult.t0 + ult.d) : 0) + (m[2] ? +m[2] : 0);
        else if ((m = /^([+-])=([\d.]+)$/.exec(pos))) t0 = fin + (m[1] === "+" ? 1 : -1) * +m[2];
        else if ((m = /^([^+-]+)(?:([+-])=([\d.]+))?$/.exec(pos)) && it[m[1]]) t0 = it[m[1]].t0 + (m[2] ? (m[2] === "+" ? 1 : -1) * +m[3] : 0);
        else throw new Error("Posición desconocida en PK.linea: «" + pos + "».");
        it[nombre] = ult = { t0: Math.max(0, t0), d: Math.max(1e-6, d), ez: ez(o.ez || def.ez || "power1.out") }; fin = Math.max(fin, ult.t0 + ult.d);
        return api;
      },
      p: function (nombre, t) { var x = it[nombre]; if (!x) return 0; return x.ez(clamp(((t === undefined ? S.t : t) - x.t0) / x.d)); },
      t: function (nombre) { return it[nombre] ? it[nombre].t0 : 0; },
      fin: function (nombre) { return it[nombre] ? it[nombre].t0 + it[nombre].d : fin; },
      dur: function () { return fin; },
      nombres: function () { return Object.keys(it); },
    };
    return api;
  }
  /** Suavizado de Lenis en forma cerrada (damp con lambda): el valor que tendría x persiguiendo a y desde t0. */
  function amortiguar(x, y, lambda, dt) { return lerp(x, y, 1 - Math.exp(-(lambda === undefined ? 6 : lambda) * Math.max(0, dt))); }
  /** Duración base (s) por personalidad × tipo: PK.DURACION.jugueton.normal = 0,25. */
  PK.DURACION = { jugueton: { rapido: 0.15, normal: 0.25, lento: 0.4 }, premium: { rapido: 0.35, normal: 0.5, lento: 0.8 }, sobrio: { rapido: 0.2, normal: 0.3, lento: 0.45 }, energico: { rapido: 0.1, normal: 0.18, lento: 0.3 } };
  /** Progreso 0..1 de un evento que empieza en t0 y dura d (en el tiempo del cuadro). */
  var ev = function (t0, d) { return clamp((S.t - t0) / (d === undefined ? 0.25 : d)); };
  /** Escala de «pop» con rebote atrás: 0 antes de t0, llega a 1 en d. */
  var pop = function (t0, d) { return S.t < t0 ? 0 : EZ.back(clamp((S.t - t0) / (d || 0.25))); };
  // resortes en forma cerrada (sin estado): cualquier cuadro se dibuja solo
  var RESORTE = { firme: { k: 320, d: 30 }, suave: { k: 170, d: 26 }, pesado: { k: 90, d: 19 }, jugueton: { k: 260, d: 14 } };
  function resorte(t, k, d) {
    k = k || 170; d = d || 26; if (t <= 0) return 0;
    var w0 = Math.sqrt(k), z = d / (2 * w0);
    if (z < 1) { var wd = w0 * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + (z * w0 / wd) * Math.sin(wd * t)); }
    return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  }
  var mover = function (t0, a, b, p) { p = p || RESORTE.suave; return a + (b - a) * resorte(S.t - t0, p.k, p.d); };
  /** Valor con varios destinos: claves = [[t, valor], …] ordenadas; un resorte por cambio (continuo aunque cambie a mitad). */
  function pista(claves, p) { p = p || RESORTE.suave; var v = claves[0][1]; for (var i = 1; i < claves.length; i++) v += (claves[i][1] - claves[i - 1][1]) * resorte(S.t - claves[i][0], p.k, p.d); return v; }
  /** Interpola claves [[t, v], …] con una curva (EZ.io por defecto) entre cada par. Valores número o [x, y]. */
  function claves(lista, t, ez) {
    ez = ez || EZ.io; t = t === undefined ? S.t : t;
    if (t <= lista[0][0]) return lista[0][1];
    for (var i = 1; i < lista.length; i++) if (t < lista[i][0]) {
      var a = lista[i - 1], b = lista[i], u = ez((t - a[0]) / (b[0] - a[0]));
      return Array.isArray(a[1]) ? a[1].map(function (v, j) { return lerp(v, b[1][j], u); }) : lerp(a[1], b[1], u);
    }
    return lista[lista.length - 1][1];
  }
  Object.assign(PK, { TAU: TAU, DEG: DEG, clamp: clamp, lerp: lerp, seg: seg, dist: dist, smooth: smooth, mod: mod, curva: curva, EZ: EZ, ev: ev, pop: pop, RESORTE: RESORTE, resorte: resorte, mover: mover, pista: pista, claves: claves, ez: ez, escalonar: escalonar, linea: linea, amortiguar: amortiguar });

  // =================================================================== geometría (animate/core.js)
  function elipse(cx, cy, rx, ry, rot, n, a0, a1) {
    rot = rot || 0; n = n || 64; a0 = a0 || 0; a1 = a1 === undefined ? TAU : a1;
    var P = [], c = Math.cos(rot), s = Math.sin(rot), full = Math.abs(a1 - a0 - TAU) < 1e-6;
    for (var i = 0; i < n; i++) { var a = a0 + (a1 - a0) * i / (full ? n : n - 1), x = Math.cos(a) * rx, y = Math.sin(a) * ry; P.push([cx + x * c - y * s, cy + x * s + y * c]); }
    return P;
  }
  function rrect(x, y, w, h, r, n) {
    n = n || 6; r = Math.min(r === undefined ? 8 : r, w / 2, h / 2);
    var P = [], cs = [[x + w - r, y + r, -Math.PI / 2], [x + w - r, y + h - r, 0], [x + r, y + h - r, Math.PI / 2], [x + r, y + r, Math.PI]];
    cs.forEach(function (q) { for (var i = 0; i <= n; i++) { var a = q[2] + (Math.PI / 2) * i / n; P.push([q[0] + Math.cos(a) * r, q[1] + Math.sin(a) * r]); } });
    return P;
  }
  function arco(cx, cy, r, a0, a1, n, sy) { n = n || 18; sy = sy === undefined ? 1 : sy; var P = []; for (var i = 0; i <= n; i++) { var a = a0 + (a1 - a0) * i / n; P.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * sy]); } return P; }
  function xform(P, tx, ty, rot, sx, sy) { rot = rot || 0; sx = sx === undefined ? 1 : sx; sy = sy === undefined ? sx : sy; var c = Math.cos(rot), s = Math.sin(rot); return P.map(function (p) { return [tx + p[0] * sx * c - p[1] * sy * s, ty + p[0] * sx * s + p[1] * sy * c]; }); }
  function rotar(P, cx, cy, a) { var c = Math.cos(a), s = Math.sin(a); return P.map(function (p) { return [cx + (p[0] - cx) * c - (p[1] - cy) * s, cy + (p[0] - cx) * s + (p[1] - cy) * c]; }); }
  function bbox(P, pad) { pad = pad || 0; var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; P.forEach(function (p) { if (p[0] < x0) x0 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[0] > x1) x1 = p[0]; if (p[1] > y1) y1 = p[1]; }); return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad }; }
  function remuestrear(P, closed, step) {
    var out = [], n = P.length, m = closed ? n : n - 1;
    for (var i = 0; i < m; i++) { var a = P[i], b = P[(i + 1) % n], k = Math.max(1, Math.ceil(dist(a, b) / step)); for (var j = 0; j < k; j++) out.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]); }
    if (!closed) out.push(P[n - 1]);
    return out;
  }
  function largo(P) { var L = 0; for (var i = 1; i < P.length; i++) L += dist(P[i - 1], P[i]); return L; }
  function subcamino(P, frac) {
    var want = largo(P) * clamp(frac), out = [P[0]];
    for (var i = 1; i < P.length; i++) { var d = dist(P[i - 1], P[i]); if (want >= d) { out.push(P[i]); want -= d; } else { var k = want / (d || 1); out.push([lerp(P[i - 1][0], P[i][0], k), lerp(P[i - 1][1], P[i][1], k)]); break; } }
    return out;
  }
  function puntoEn(P, frac) { var Q = subcamino(P, frac); return Q[Q.length - 1]; }
  function capsula(x1, y1, x2, y2, w, n) {
    n = n || 8; var a = Math.atan2(y2 - y1, x2 - x1), r = w / 2, P = [], i, t;
    for (i = 0; i <= n; i++) { t = a - Math.PI / 2 + Math.PI * i / n; P.push([x2 + Math.cos(t) * r, y2 + Math.sin(t) * r]); }
    for (i = 0; i <= n; i++) { t = a + Math.PI / 2 + Math.PI * i / n; P.push([x1 + Math.cos(t) * r, y1 + Math.sin(t) * r]); }
    return P;
  }
  Object.assign(PK, { elipse: elipse, rrect: rrect, arco: arco, xform: xform, rotar: rotar, bbox: bbox, remuestrear: remuestrear, largo: largo, subcamino: subcamino, puntoEn: puntoEn, capsula: capsula });

  // =================================================================== trazo a mano: la línea «hierve» cada 2 cuadros (animate/core.js)
  function wobble(P, closed, amt, key, step) {
    var Q = remuestrear(P, closed, step || 7), n = Q.length, R = RNG("wob", key, S.B);
    var f1 = R.r(0.012, 0.03), f2 = R.r(0.05, 0.1), p1 = R.r(0, TAU), p2 = R.r(0, TAU), sx = R.n(amt * 0.5), sy = R.n(amt * 0.5), out = new Array(n), s = 0;
    for (var i = 0; i < n; i++) {
      var a = Q[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = Q[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], nx = a[1] - b[1], ny = b[0] - a[0], l = Math.hypot(nx, ny) || 1;
      if (i) s += dist(Q[i - 1], Q[i]);
      var o = amt * (0.75 * Math.sin(s * f1 + p1) + 0.35 * Math.sin(s * f2 + p2));
      out[i] = [Q[i][0] + nx / l * o + sx, Q[i][1] + ny / l * o + sy];
    }
    return out;
  }
  function trazar(P, closed) {
    var ctx = S.ctx, n = P.length; ctx.beginPath(); if (n < 2) return;
    if (closed) {
      ctx.moveTo((P[n - 1][0] + P[0][0]) / 2, (P[n - 1][1] + P[0][1]) / 2);
      for (var i = 0; i < n; i++) { var p = P[i], q = P[(i + 1) % n]; ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
      ctx.closePath();
    } else {
      ctx.moveTo(P[0][0], P[0][1]);
      for (var j = 1; j < n - 1; j++) { var p2 = P[j], q2 = P[j + 1]; ctx.quadraticCurveTo(p2[0], p2[1], (p2[0] + q2[0]) / 2, (p2[1] + q2[1]) / 2); }
      ctx.lineTo(P[n - 1][0], P[n - 1][1]);
    }
  }
  /** Trazo a mano. o: {closed, color, w, amt, key, alpha, frac (se escribe 0..1), double, raw}. */
  function tinta(P, o) {
    o = o || {}; var ctx = S.ctx, closed = !!o.closed, key = o.key === undefined ? "ink" : o.key, Q = o.raw ? P : wobble(P, closed, o.amt === undefined ? 1.8 : o.amt, key), cl = closed;
    if (o.frac !== undefined && o.frac < 1) { if (o.frac <= 0) return Q; Q = subcamino(closed ? Q.concat([Q[0]]) : Q, o.frac); cl = false; }
    ctx.strokeStyle = o.color || PAL.ink; ctx.lineWidth = o.w === undefined ? 3 : o.w; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.globalAlpha = o.alpha === undefined ? 1 : o.alpha;
    trazar(Q, cl); ctx.stroke();
    if (o.double) { var Q2 = wobble(P, closed, (o.amt === undefined ? 1.8 : o.amt) * 1.6 + 0.8, key + "~"); if (!cl && closed) Q2 = subcamino(Q2.concat([Q2[0]]), o.frac === undefined ? 1 : o.frac); ctx.lineWidth = (o.w === undefined ? 3 : o.w) * 0.4; ctx.globalAlpha = (o.alpha === undefined ? 1 : o.alpha) * 0.55; trazar(Q2, cl); ctx.stroke(); }
    ctx.globalAlpha = 1;
    return Q;
  }
  /** Forma rellena + texturas recortadas + contorno a mano. o: {fill, fillAl, tex:[{k:'hatch'|'cross'|'pencil'|'stipple'}], line (false = sin), w, key, amt, raw}. */
  function pintar(P, o) {
    o = o || {}; var ctx = S.ctx, key = o.key || "paint", Q = o.raw ? P : wobble(P, true, o.amt === undefined ? 1.6 : o.amt, key);
    ctx.save(); trazar(Q, true);
    if (o.fill) { ctx.globalAlpha = o.fillAl === undefined ? 1 : o.fillAl; ctx.fillStyle = o.fill; ctx.fill(); ctx.globalAlpha = 1; }
    if (o.tex) { ctx.clip(); var bb = bbox(Q, 6); o.tex.forEach(function (t, i) { textura(bb, Object.assign({ key: key + ":" + i }, t)); }); }
    ctx.restore();
    if (o.line !== false) { ctx.strokeStyle = o.line || PAL.ink; ctx.lineWidth = o.w === undefined ? 3 : o.w; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.globalAlpha = o.lineAl === undefined ? 1 : o.lineAl; trazar(Q, true); ctx.stroke(); ctx.globalAlpha = 1; }
    return Q;
  }
  function textura(bb, t) {
    if (t.k === "hatch") achurado(bb, t);
    else if (t.k === "cross") { achurado(bb, t); achurado(bb, Object.assign({}, t, { a: (t.a === undefined ? 0.7 : t.a) + (t.a2 === undefined ? 1.25 : t.a2), key: t.key + "x" })); }
    else if (t.k === "pencil") lapiz(bb, t);
    else if (t.k === "stipple") punteado(bb, t);
    else if (t.k === "fn") t.fn(bb);
  }
  /** Achurado paralelo dentro del recorte actual. t: {a, gap, c, w, al, dash:[min,max], dens(x,y)}. */
  function achurado(bb, t) {
    var ctx = S.ctx, a = t.a === undefined ? 0.7 : t.a, gap = t.gap || 7, Sd = RNG("hs", t.key), R = RNG("hj", t.key, S.B);
    var cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2, rad = Math.hypot(bb.x1 - bb.x0, bb.y1 - bb.y0) / 2 + 4, ca = Math.cos(a), sa = Math.sin(a), jit = t.jit === undefined ? 0.9 : t.jit, dash = t.dash;
    ctx.beginPath();
    for (var d = -rad; d <= rad; d += gap) {
      var dd = d + Sd.n(gap * 0.3), u = -rad + (dash ? Sd.r(0, dash[1]) : 0);
      while (u < rad) {
        var len = dash ? Sd.r(dash[0], dash[1]) : rad * 2, u2 = Math.min(rad, u + len), mu = (u + u2) / 2, mx = cx + ca * mu - sa * dd, my = cy + sa * mu + ca * dd, p = Sd.f();
        if (!t.dens || p < t.dens(mx, my)) { var e1 = R.n(jit), e2 = R.n(jit); ctx.moveTo(cx + ca * u - sa * (dd + e1), cy + sa * u + ca * (dd + e1)); ctx.lineTo(cx + ca * u2 - sa * (dd + e2), cy + sa * u2 + ca * (dd + e2)); }
        u = u2 + (dash ? Sd.r(t.skip ? t.skip[0] : 3, t.skip ? t.skip[1] : 12) : 0);
      }
    }
    ctx.strokeStyle = t.c || PAL.ink; ctx.lineWidth = t.w === undefined ? 1.2 : t.w; ctx.globalAlpha = t.al === undefined ? 0.5 : t.al; ctx.lineCap = "round"; ctx.stroke(); ctx.globalAlpha = 1;
  }
  /** Trazos de lápiz de color en diagonal (tope de trazos: t.max). */
  function lapiz(bb, t) {
    var ctx = S.ctx, Sd = RNG("ps", t.key), R = RNG("pj", t.key, S.B), area = (bb.x1 - bb.x0) * (bb.y1 - bb.y0);
    var n = Math.min(t.max === undefined ? 2500 : t.max, t.n === undefined ? Math.floor(area / (t.per || 700)) : t.n), a = t.a === undefined ? -0.95 : t.a, L = t.len || 14;
    ctx.beginPath();
    for (var i = 0; i < n; i++) {
      var x = Sd.r(bb.x0, bb.x1), y = Sd.r(bb.y0, bb.y1), p = Sd.f(), aa = a + Sd.n(0.22), l = L * (0.5 + Sd.f() * 0.7);
      if (t.dens && p > t.dens(x, y)) continue;
      var jx = R.n(1.1), jy = R.n(1.1), dx = Math.cos(aa) * l / 2, dy = Math.sin(aa) * l / 2;
      ctx.moveTo(x - dx + jx, y - dy + jy); ctx.lineTo(x + dx + jx, y + dy + jy);
    }
    ctx.strokeStyle = t.c; ctx.lineWidth = t.w === undefined ? 1.4 : t.w; ctx.globalAlpha = t.al === undefined ? 0.45 : t.al; ctx.lineCap = "round"; ctx.stroke(); ctx.globalAlpha = 1;
  }
  function punteado(bb, t) {
    var ctx = S.ctx, Sd = RNG("ss", t.key), R = RNG("sj", t.key, S.B), n = t.n || 400, sz = t.s || 2.2, jit = t.jit === undefined ? 0.8 : t.jit;
    ctx.fillStyle = t.c; ctx.globalAlpha = t.al === undefined ? 1 : t.al; ctx.beginPath();
    for (var i = 0; i < n; i++) { var x = Sd.r(bb.x0, bb.x1), y = Sd.r(bb.y0, bb.y1), p = Sd.f(), s = sz * (0.6 + Sd.f() * 0.8); if (t.dens && p > t.dens(x, y)) continue; ctx.rect(x + R.n(jit), y + R.n(jit), s, s); }
    ctx.fill(); ctx.globalAlpha = 1;
  }
  // grano del papel: una baldosa de 256 px por variante (3, cambia con el hervor) dibujada como patrón → barato aunque haya 40 recortes
  var _baldosas = {};
  function baldosaGrano(v) {
    if (!_OC) return null; var k = "g" + v; if (_baldosas[k]) return _baldosas[k];
    var c = new _OC(256, 256), g = c.getContext("2d"), R = RNG("grano", v), i;
    g.fillStyle = "rgba(255,255,255,0.32)"; for (i = 0; i < 900; i++) g.fillRect(R.r(0, 256), R.r(0, 256), 1.6, 1.6);
    g.fillStyle = "rgba(50,30,15,0.11)"; for (i = 0; i < 900; i++) g.fillRect(R.r(0, 256), R.r(0, 256), 1.6, 1.6);
    g.strokeStyle = "rgba(255,255,255,0.10)"; g.lineWidth = 1; g.beginPath(); for (i = 0; i < 140; i++) { var x = R.r(0, 256), y = R.r(0, 256), a = -0.35 + R.n(0.2), l = R.r(10, 28); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); } g.stroke();
    return (_baldosas[k] = c);
  }
  function patronGrano(v) {
    if (S.pat["g" + v]) return S.pat["g" + v];
    var b = baldosaGrano(v); if (!b || !S.ctx.createPattern) return null;
    return (S.pat["g" + v] = S.ctx.createPattern(b, "repeat"));
  }
  /** Grano dentro del recorte actual (bb = caja). k = densidad relativa (1). */
  function granoEn(bb, key, k) {
    var ctx = S.ctx, v = (S.B + (hash(key) & 7)) % 3, p = patronGrano(v);
    if (p) { ctx.save(); ctx.globalAlpha = Math.min(1, k === undefined ? 1 : k); ctx.fillStyle = p; ctx.fillRect(bb.x0, bb.y0, bb.x1 - bb.x0, bb.y1 - bb.y0); ctx.restore(); return; }
    var area = (bb.x1 - bb.x0) * (bb.y1 - bb.y0), n = Math.min(900, Math.floor(area / 400 * (k || 1)));       // sin OffscreenCanvas (Node): punteado liviano
    punteado(bb, { key: key + "g1", c: "rgba(255,255,255,0.30)", n: n, s: 1.5, jit: 0.3 }); punteado(bb, { key: key + "g2", c: "rgba(50,30,15,0.10)", n: n, s: 1.5, jit: 0.3 });
  }
  /** Grano de pantalla completa (papel). o: {al}. */
  function grano(o) { o = o || {}; var ctx = S.ctx; ctx.save(); PK.pantalla(); granoEn({ x0: 0, y0: 0, x1: S.W, y1: S.H }, "pantalla", o.al === undefined ? 0.9 : o.al); ctx.restore(); }
  Object.assign(PK, { wobble: wobble, trazar: trazar, tinta: tinta, pintar: pintar, achurado: achurado, lapiz: lapiz, punteado: punteado, granoEn: granoEn, grano: grano });

  // =================================================================== efectos y texto
  function estallido(cx, cy, r0, r1, o) {
    o = o || {}; var ctx = S.ctx, R = RNG("bur", o.key || "b", S.B), n = o.n || 12;
    ctx.save(); ctx.strokeStyle = o.c || PAL.ink; ctx.lineWidth = o.w || 3; ctx.lineCap = "round"; ctx.globalAlpha = o.al === undefined ? 1 : o.al; ctx.beginPath();
    for (var i = 0; i < n; i++) { var a = i / n * TAU + R.n(0.15) + (o.rot || 0), a1 = r0 * R.r(0.85, 1.1), b1 = r1 * R.r(0.75, 1.15); ctx.moveTo(cx + Math.cos(a) * a1, cy + Math.sin(a) * a1); ctx.lineTo(cx + Math.cos(a) * b1, cy + Math.sin(a) * b1); }
    ctx.stroke(); ctx.restore();
  }
  function destello(x, y, s, c) { var ctx = S.ctx; ctx.save(); ctx.fillStyle = c || "#fff8dc"; ctx.beginPath(); ctx.moveTo(x, y - s); ctx.quadraticCurveTo(x, y, x + s, y); ctx.quadraticCurveTo(x, y, x, y + s); ctx.quadraticCurveTo(x, y, x - s, y); ctx.quadraticCurveTo(x, y, x, y - s); ctx.fill(); ctx.restore(); }
  var FUENTE = { sans: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif", mano: "'Segoe Print', 'Comic Sans MS', 'Chalkboard SE', 'Marker Felt', cursive", mono: "Consolas, 'Cascadia Mono', Menlo, monospace", display: "'Arial Black', 'Segoe UI Black', Impact, sans-serif" };
  /** Texto. o: {fuente: sans|mano|mono|display, peso, align, rot, frac (se escribe 0..1), contorno:{w, color}, al, key (temblor de mano)}. Devuelve el ancho. */
  function texto(str, x, y, size, color, o) {
    o = o || {}; var ctx = S.ctx; str = String(str);
    ctx.save(); var R = RNG("ht", o.key === undefined ? str : o.key, S.B), jit = o.mano === false ? 0 : (o.fuente === "mano" ? 0.7 : 0);
    ctx.translate(x + R.n(jit), y + R.n(jit)); ctx.rotate((o.rot || 0) + R.n(jit * 0.008));
    ctx.font = (o.peso || (o.fuente === "mano" ? 400 : 800)) + " " + size + "px " + (FUENTE[o.fuente || "sans"] || o.fuente); ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
    var w = ctx.measureText(str).width, x0 = o.align === "center" ? -w / 2 : o.align === "right" ? -w : 0, frac = clamp(o.frac === undefined ? 1 : o.frac);
    if (frac <= 0) { ctx.restore(); return w; }
    if (frac < 1) { ctx.beginPath(); ctx.rect(x0 - 4, -size * 1.2, w * frac + 4, size * 1.7); ctx.clip(); }
    ctx.globalAlpha = o.al === undefined ? 1 : o.al;
    if (o.contorno) { ctx.lineJoin = "round"; ctx.strokeStyle = o.contorno.color || "#000"; ctx.lineWidth = o.contorno.w || size * 0.18; ctx.strokeText(str, x0, 0); }
    ctx.fillStyle = color; ctx.fillText(str, x0, 0);
    ctx.restore();
    return w;
  }
  function anchoTexto(str, size, o) { o = o || {}; var ctx = S.ctx; ctx.save(); ctx.font = (o.peso || (o.fuente === "mano" ? 400 : 800)) + " " + size + "px " + (FUENTE[o.fuente || "sans"] || o.fuente); var w = ctx.measureText(String(str)).width; ctx.restore(); return w; }
  Object.assign(PK, { estallido: estallido, destello: destello, FUENTE: FUENTE, texto: texto, anchoTexto: anchoTexto });

  // =================================================================== cámara (pone un punto del mundo en un punto de la pantalla)
  /** El punto del mundo (cx, cy) queda en el centro de la pantalla (más sx, sy), con zoom y giro. Afecta lo que se dibuja después. */
  PK.camara = function (cx, cy, zoom, rot, sx, sy) {
    zoom = zoom || 1; rot = rot || 0; var c = Math.cos(rot) * zoom, s = Math.sin(rot) * zoom;
    setT(c, s, -s, c, S.W / 2 + (sx || 0) - (c * cx - s * cy), S.H / 2 + (sy || 0) - (s * cx + c * cy));
  };
  /** Empuje suave de cámara entre t0 y t1: de (zoom 1, centro) a (zoom z, punto p). Devuelve {cx, cy, zoom} para PK.camara. */
  PK.empuje = function (t0, t1, p, z) { var u = EZ.io(seg(S.t, t0, t1)); return { cx: lerp(S.W / 2, p[0], u), cy: lerp(S.H / 2, p[1], u), zoom: lerp(1, z, u) }; };
  /** Temblor de cámara decreciente desde t0 (impactos). Devuelve [dx, dy]. */
  PK.temblor = function (t0, amp, d) { var e = S.t - t0; if (e < 0 || e > (d || 0.4)) return [0, 0]; var k = (1 - e / (d || 0.4)) * (amp || 14), R = RNG("tb", S.B); return [R.n(k), R.n(k)]; };

  // =================================================================== morph de formas (animate/morph.js)
  function porAngulo(P, m) {
    m = m || 96; var c = P.reduce(function (a, p) { return [a[0] + p[0] / P.length, a[1] + p[1] / P.length]; }, [0, 0]), Q = remuestrear(P, true, 4), out = [];
    for (var i = 0; i < m; i++) {
      var a = -Math.PI + i / m * TAU, best = null, bd = 1e9;
      for (var j = 0; j < Q.length; j++) { var q = Q[j], d = Math.atan2(q[1] - c[1], q[0] - c[0]) - a; d = Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); var r = Math.hypot(q[0] - c[0], q[1] - c[1]); if (d < bd - 1e-4 || (Math.abs(d - bd) < 1e-4 && r > best[2])) { bd = d; best = [q[0], q[1], r]; } }
      out.push([best[0], best[1]]);
    }
    return { P: out, c: c };
  }
  /** Forma intermedia entre dos contornos cerrados A y B (u 0..1), remuestreados por ángulo alrededor de su centro. */
  PK.morph = function (A, B, u, m) { var a = porAngulo(A, m), b = porAngulo(B, m); return a.P.map(function (p, i) { return [lerp(p[0], b.P[i][0], u), lerp(p[1], b.P[i][1], u)]; }); };
  function hexARgb(h) { h = String(h).trim(); if (/^#[0-9a-f]{3}$/i.test(h)) h = "#" + h[1] + h[1] + h[2] + h[2] + h[3] + h[3]; var m = /^#([0-9a-f]{6})/i.exec(h); if (!m) return [128, 128, 128]; var n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  /** Mezcla dos colores #hex (u 0..1) → «rgb(…)». */
  PK.mezclaColor = function (a, b, u) { var x = hexARgb(a), y = hexARgb(b); return "rgb(" + x.map(function (v, i) { return Math.round(lerp(v, y[i], u)); }).join(",") + ")"; };
  /** Aclara (k > 0) u oscurece (k < 0) un color #hex. */
  PK.tono = function (c, k) { var x = hexARgb(c), t = k > 0 ? 255 : 0, a = Math.abs(k); return "#" + x.map(function (v) { var r = Math.round(v + (t - v) * a); return (r < 16 ? "0" : "") + r.toString(16); }).join(""); };

  // =================================================================== PAPEL RECORTADO (animate/styles/cut-paper/kit.js)
  var PAL = {
    ink: "#2a1d18", paper: "#fbf6ea", cream: "#f3ead6", navy: "#26315f", night: "#141c40", wood: "#c08048", woodD: "#97582b", woodL: "#dba26a", mustard: "#d9a441",
    orange: "#ec7a4f", orangeD: "#c4542e", yellow: "#f6cf55", teal: "#3f9f9a", mint: "#a9d9c6", pink: "#f3a3bf", pinkL: "#f8c3d4", sky: "#cfe2ee", purple: "#8c7ad8",
    blue: "#4c6fb5", green: "#5aa05a", greenD: "#3d7c46", skin1: "#efc19e", skin2: "#c68a62", skin3: "#8a5638", grey: "#8a8590", charcoal: "#4a4550", brick: "#b98576",
  };
  function torn(Q, key, amt) {
    if (!amt) return Q; var R = RNG("torn", key), n = Q.length;
    return Q.map(function (p, i) { var a = Q[(i + 1) % n], b = Q[(i - 1 + n) % n], nx = a[1] - b[1], ny = b[0] - a[0], l = Math.hypot(nx, ny) || 1, j = R.n(amt); return [p[0] + nx / l * j, p[1] + ny / l * j]; });
  }
  /** Un recorte de papel: borde rasgado que hierve, sombra suave, grano, lápiz de cera opcional, patrón. o: {key, tear, amt, shadow, sb, sx, sy, shc, pat(bb), crayon, crAl, grain, shade, line, lw, al}. */
  function recorte(P, fill, o) {
    o = o || {}; var ctx = S.ctx, key = o.key === undefined ? "cut" : o.key, Q = torn(wobble(P, true, o.amt === undefined ? 0.9 : o.amt, key, 5), key, o.tear === undefined ? 1.3 : o.tear);
    ctx.save();
    if (o.al !== undefined) ctx.globalAlpha = o.al;
    if (o.shadow !== false) { ctx.shadowColor = o.shc || "rgba(35,20,10,0.30)"; ctx.shadowBlur = (o.sb === undefined ? 12 : o.sb) * S.UNIT; ctx.shadowOffsetX = (o.sx === undefined ? 3 : o.sx) * S.UNIT; ctx.shadowOffsetY = (o.sy === undefined ? 7 : o.sy) * S.UNIT; }
    trazar(Q, true); ctx.fillStyle = fill; ctx.fill();
    ctx.restore();
    ctx.save(); trazar(Q, true); ctx.clip(); var bb = bbox(Q, 2);
    if (o.pat) o.pat(bb);
    if (o.crayon) lapiz(bb, { key: key + "cr", c: o.crayon, al: o.crAl === undefined ? 0.4 : o.crAl, per: o.crPer || 45, len: o.crLen || 20, a: o.crA === undefined ? -0.9 : o.crA, w: 1.7, max: 1800 });
    if (o.grain !== false) granoEn(bb, key, o.grain === undefined ? 1 : o.grain);
    if (o.shade !== false && ctx.createLinearGradient) { var g = ctx.createLinearGradient(bb.x0, bb.y0, bb.x0, bb.y1); g.addColorStop(0, "rgba(255,255,255,0.10)"); g.addColorStop(1, "rgba(30,15,5,0.13)"); ctx.fillStyle = g; ctx.fillRect(bb.x0, bb.y0, bb.x1 - bb.x0, bb.y1 - bb.y0); }
    ctx.restore();
    if (o.line) { ctx.strokeStyle = o.line; ctx.lineWidth = o.lw || 3; ctx.lineJoin = "round"; trazar(Q, true); ctx.stroke(); }
    return Q;
  }
  var rect = function (x, y, w, h, r) { return rrect(x, y, w, h, r === undefined ? 4 : r); };
  var pat = {
    rayas: function (c, w, gap, a) { return function (bb) { var ctx = S.ctx; ctx.save(); var cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2, R = Math.hypot(bb.x1 - bb.x0, bb.y1 - bb.y0) / 2 + 10; ctx.translate(cx, cy); ctx.rotate(a || 0); ctx.fillStyle = c; for (var x = -R; x < R; x += gap) ctx.fillRect(x, -R, w, 2 * R); ctx.restore(); }; },
    puntos: function (c, r, gap) { return function (bb) { var ctx = S.ctx; ctx.fillStyle = c; ctx.beginPath(); var row = 0; for (var y = bb.y0; y < bb.y1 + gap; y += gap, row++) for (var x = bb.x0 + (row % 2) * gap / 2; x < bb.x1 + gap; x += gap) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); } ctx.fill(); }; },
    cuadrille: function (c, w) { return function (bb) { pat.rayas(c, w, w * 2, 0)(bb); pat.rayas(c, w, w * 2, Math.PI / 2)(bb); }; },
    lineas: function (c, gap, y0) { return function (bb) { var ctx = S.ctx; ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); for (var y = bb.y0 + (y0 || 0); y < bb.y1; y += gap) { ctx.moveTo(bb.x0, y); ctx.lineTo(bb.x1, y); } ctx.stroke(); }; },
    madera: function (c) { return function (bb) { var ctx = S.ctx, R = RNG("wg", Math.round(bb.x0), Math.round(bb.y0)); ctx.strokeStyle = c; ctx.lineWidth = 2.2; ctx.beginPath(); for (var y = bb.y0; y < bb.y1; y += R.r(14, 30)) { ctx.moveTo(bb.x0, y); for (var x = bb.x0; x <= bb.x1; x += 40) ctx.lineTo(x, y + Math.sin(x * 0.01 + y) * 4); } ctx.stroke(); }; },
  };
  var punto = function (x, y, r, c) { var ctx = S.ctx; ctx.fillStyle = c || PAL.ink; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); };
  /** Cara simple con ánimo: sonrie | feliz | wow | triste | concentrado. */
  function cara(x, y, s, animo) {
    animo = animo || "sonrie"; var ctx = S.ctx, I = PAL.ink;
    var ojo = function (ex) {
      if (animo === "feliz") { tinta(arco(ex, y + 5 * s, 8 * s, Math.PI * 1.15, Math.PI * 1.85, 8), { w: 3.6 * s, color: I, amt: 0.2, key: "fe" + ex + animo }); return; }
      if (animo === "concentrado") { tinta([[ex - 7 * s, y], [ex + 7 * s, y]], { w: 3.6 * s, color: I, amt: 0.2, key: "ff" + ex }); return; }
      punto(ex, y, (animo === "wow" ? 7.5 : 6) * s, I); punto(ex + 2 * s, y - 2.4 * s, 2 * s, "#fff");
    };
    ojo(x - 16 * s); ojo(x + 16 * s);
    ctx.fillStyle = "rgba(240,110,120,0.45)"; ctx.beginPath(); ctx.ellipse(x - 27 * s, y + 11 * s, 7 * s, 4.5 * s, 0, 0, TAU); ctx.ellipse(x + 27 * s, y + 11 * s, 7 * s, 4.5 * s, 0, 0, TAU); ctx.fill();
    if (animo === "triste") { tinta(arco(x, y + 22 * s, 8 * s, Math.PI * 1.2, Math.PI * 1.8, 8), { w: 3.2 * s, color: I, amt: 0.2, key: "fms" }); }
    else if (animo === "wow") { ctx.fillStyle = I; ctx.beginPath(); ctx.ellipse(x, y + 16 * s, 5 * s, 7 * s, 0, 0, TAU); ctx.fill(); }
    else if (animo === "feliz") { ctx.fillStyle = I; ctx.beginPath(); ctx.arc(x, y + 10 * s, 10 * s, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.fillStyle = "#e8707a"; ctx.beginPath(); ctx.ellipse(x, y + 16 * s, 5.5 * s, 3 * s, 0, 0, TAU); ctx.fill(); }
    else tinta(arco(x, y + 8 * s, 8 * s, Math.PI * 0.2, Math.PI * 0.8, 8), { w: 3.2 * s, color: I, amt: 0.2, key: "fm" + animo });
  }
  /** LA CHISPA: el héroe del papel recortado (estrella naranja con cara que flota, parpadea y mece sus rayos). o: {rayos, animo, key, s, color}. */
  function chispa(x, y, r, o) {
    o = o || {}; var sc = o.s === undefined ? 1 : o.s; if (sc <= 0.01) return; r *= sc;
    var key = o.key || "spk", ph = key.length * 1.7, col = o.color || PAL.orange, colD = o.colorD || PAL.orangeD;
    y += Math.sin(S.t * TAU * 0.9 + ph) * r * 0.035;
    var animo = o.animo || "sonrie"; if (animo !== "feliz" && animo !== "concentrado" && (S.B + Math.round(ph * 5)) % 37 < 2) animo = "concentrado";
    var n = o.rayos || 9, r0 = (o.rot === undefined ? -Math.PI / 2 : o.rot) + Math.sin(S.t * 2.1 + ph) * 0.05, RR = RNG("rays", key);
    for (var i = 0; i < n; i++) { var a = r0 + i / n * TAU + RR.n(0.05), L = r * (0.92 + RR.f() * 0.16); recorte(capsula(x + Math.cos(a) * r * 0.25, y + Math.sin(a) * r * 0.25, x + Math.cos(a) * L, y + Math.sin(a) * L, r * 0.36), col, { key: key + "r" + i, crayon: colD, crAl: 0.4, crPer: 30, sb: 6, sy: 4, tear: 0.7, grain: 0.6 }); }
    recorte(elipse(x, y, r * 0.52, r * 0.5, 0, 30), col, { key: key + "b", crayon: colD, crAl: 0.3, crPer: 30, shadow: false, tear: 0.5, grain: 0.6 });
    cara(x, y + r * 0.04, r / 64, animo);
  }
  /** Busto de persona con hombros en (x, y). o: {key, piel, pelo, polera, poleraPat, animo, barba, lentes}. */
  function persona(x, y, s, o) {
    o = o || {}; var key = o.key || "ps", skin = o.piel || PAL.skin2, hair = o.pelo || "#2b211d";
    recorte(rect(x - 125 * s, y, 250 * s, 330 * s, 80 * s), o.polera || PAL.blue, { key: key + "t", pat: o.poleraPat });
    recorte(rect(x - 24 * s, y - 46 * s, 48 * s, 66 * s, 12 * s), skin, { key: key + "n", shadow: false });
    recorte(elipse(x - 74 * s, y - 112 * s, 14 * s, 20 * s, 0, 14), skin, { key: key + "el" });
    recorte(elipse(x + 74 * s, y - 112 * s, 14 * s, 20 * s, 0, 14), skin, { key: key + "er" });
    recorte(elipse(x, y - 116 * s, 76 * s, 86 * s, 0, 30), skin, { key: key + "h" });
    if (o.barba) recorte([[x - 74 * s, y - 120 * s], [x - 70 * s, y - 60 * s], [x - 30 * s, y - 32 * s], [x + 30 * s, y - 32 * s], [x + 70 * s, y - 60 * s], [x + 74 * s, y - 120 * s], [x + 50 * s, y - 80 * s], [x - 50 * s, y - 80 * s]], hair, { key: key + "bd", shadow: false });
    recorte([[x - 80 * s, y - 120 * s], [x - 82 * s, y - 170 * s], [x - 40 * s, y - 214 * s], [x + 40 * s, y - 214 * s], [x + 84 * s, y - 168 * s], [x + 80 * s, y - 122 * s], [x + 60 * s, y - 160 * s], [x - 50 * s, y - 166 * s]], hair, { key: key + "hr", sb: 4 });
    cara(x, y - 118 * s, s * 1.25, o.animo || "sonrie");
    if (o.lentes) { var ctx = S.ctx; ctx.strokeStyle = PAL.ink; ctx.lineWidth = 4 * s; ctx.beginPath(); ctx.arc(x - 21 * s, y - 118 * s, 17 * s, 0, TAU); ctx.moveTo(x + 38 * s, y - 118 * s); ctx.arc(x + 21 * s, y - 118 * s, 17 * s, 0, TAU); ctx.moveTo(x - 4 * s, y - 120 * s); ctx.lineTo(x + 4 * s, y - 120 * s); ctx.stroke(); }
  }
  /** Mano tipo mitón con manga, apuntando en el ángulo a desde el extremo de la manga (x, y). */
  function manoPapel(x, y, s, a, piel, manga, o) {
    o = o || {}; var c = Math.cos(a), si = Math.sin(a), k = o.key || "hd";
    recorte(capsula(x - c * 200 * s, y - si * 200 * s, x, y, 92 * s, 4), manga, { key: k + "s", pat: o.mangaPat });
    recorte(elipse(x + c * 40 * s, y + si * 40 * s, 46 * s, 36 * s, a, 22), piel, { key: k + "h" });
    recorte(elipse(x + c * 36 * s - si * 34 * s, y + si * 36 * s + c * 34 * s, 22 * s, 13 * s, a + 0.5, 14), piel, { key: k + "t", sb: 4 });
  }
  function reloj(x, y, r, h, m, key) {
    key = key || "ck"; recorte(elipse(x, y, r, r, 0, 36), PAL.woodD, { key: key + "o" }); recorte(elipse(x, y, r * 0.84, r * 0.84, 0, 36), PAL.paper, { key: key + "i", shadow: false });
    for (var i = 0; i < 12; i++) { var a = i / 12 * TAU; tinta([[x + Math.cos(a) * r * 0.66, y + Math.sin(a) * r * 0.66], [x + Math.cos(a) * r * 0.76, y + Math.sin(a) * r * 0.76]], { w: 4, color: PAL.ink, amt: 0.2, key: key + "t" + i }); }
    var ah = (h % 12 + m / 60) / 12 * TAU - Math.PI / 2, am = m / 60 * TAU - Math.PI / 2;
    tinta([[x, y], [x + Math.cos(ah) * r * 0.42, y + Math.sin(ah) * r * 0.42]], { w: 7, color: PAL.ink, amt: 0.3, key: key + "h" }); tinta([[x, y], [x + Math.cos(am) * r * 0.64, y + Math.sin(am) * r * 0.64]], { w: 5, color: PAL.ink, amt: 0.3, key: key + "m" }); punto(x, y, 6);
  }
  /** Gato durmiendo (vida de fondo). */
  function gato(x, y, s, c, key) {
    c = c || PAL.charcoal; key = key || "cat";
    recorte(elipse(x, y, 80 * s, 40 * s, 0, 30), c, { key: key + "b" }); recorte(capsula(x + 70 * s, y + 20 * s, x - 70 * s, y + 30 * s, 20 * s), c, { key: key + "t", sb: 4 });
    recorte([[x - 96 * s, y - 34 * s], [x - 88 * s, y - 72 * s], [x - 70 * s, y - 44 * s], [x - 46 * s, y - 72 * s], [x - 40 * s, y - 30 * s], [x - 50 * s, y + 6 * s], [x - 90 * s, y + 6 * s]], c, { key: key + "h" });
    tinta(arco(x - 78 * s, y - 24 * s, 6 * s, 0.2, Math.PI - 0.2, 6), { w: 2.6, color: "#d8d0c4", amt: 0.2, key: key + "e1" }); tinta(arco(x - 58 * s, y - 24 * s, 6 * s, 0.2, Math.PI - 0.2, 6), { w: 2.6, color: "#d8d0c4", amt: 0.2, key: key + "e2" });
    var zf = mod(S.t * 18, 36); texto("z", x - 30 * s, y - (70 + zf) * s, 34 * s, "rgba(255,255,255,0.8)", { fuente: "mano", key: key + "z1" }); texto("z", x - 10 * s, y - (100 + zf) * s, 26 * s, "rgba(255,255,255,0.6)", { fuente: "mano", key: key + "z2" });
  }
  function taza(x, y, s, c, key, vapor) {
    key = key || "mug"; recorte(elipse(x + 46 * s, y + 30 * s, 22 * s, 26 * s, 0, 18), c, { key: key + "hd", sb: 4 }); recorte(rect(x - 44 * s, y, 88 * s, 96 * s, 14 * s), c, { key: key + "b" });
    if (vapor !== false) for (var i = 0; i < 3; i++) { var P = []; for (var k = 0; k <= 10; k++) P.push([x - 22 * s + i * 22 * s + Math.sin(k * 0.9 + i + S.t * 4) * 9 * s, y - 14 * s - k * 9 * s]); tinta(P, { w: 4 * s, color: "rgba(255,255,255,0.75)", amt: 0.8, key: key + "st" + i }); }
  }
  function planta(x, y, s, maceta, key) {
    key = key || "pl"; var R = RNG("pl", key);
    for (var i = 0; i < 7; i++) { var a = -Math.PI / 2 + R.n(0.9) + Math.sin(S.t * 1.3 + i) * 0.03, L = R.r(90, 150) * s, cx = x + Math.cos(a) * L * 0.5, cy = y - 40 * s + Math.sin(a) * L * 0.5; recorte(rotar(elipse(cx, cy, L * 0.5, 20 * s, 0, 16), cx, cy, a), i % 2 ? PAL.green : PAL.greenD, { key: key + "l" + i, sb: 5 }); }
    recorte([[x - 56 * s, y - 40 * s], [x + 56 * s, y - 40 * s], [x + 42 * s, y + 60 * s], [x - 42 * s, y + 60 * s]], maceta || PAL.blue, { key: key + "p", pat: pat.rayas("rgba(255,255,255,0.18)", 8, 26) });
  }
  function libros(x, y, s, key) {
    key = key || "bk"; var cols = [PAL.teal, PAL.pink, PAL.purple, PAL.yellow, PAL.blue, PAL.green], R = RNG("bk", key), yy = y;
    for (var i = 0; i < 4; i++) { var w = R.r(150, 200) * s, h = R.r(30, 42) * s; recorte(rect(x - w / 2 + R.n(10), yy - h, w, h, 4), cols[(i + key.length) % cols.length], { key: key + i, sb: 5, pat: pat.rayas("rgba(255,255,255,0.35)", 6, 1000) }); yy -= h; }
  }
  /** Etiqueta de papel rasgado con letra a mano (texto en el mundo, nunca texto pelado). o: {rot, s (escala, para el pop), fill, color, tape, frac}. */
  function etiqueta(str, x, y, size, o) {
    o = o || {}; var ctx = S.ctx, ts = o.s === undefined ? 1 : o.s; if (ts <= 0.01) return;
    var w = anchoTexto(str, size, { fuente: "mano" }) + size * 0.9, h = size * 1.45;
    ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot === undefined ? -0.03 : o.rot); ctx.scale(ts, ts);
    recorte(rect(-w / 2, -h / 2, w, h, 3), o.fill || PAL.paper, { key: "tag" + str, tear: 1.6 });
    if (o.tape !== false) recorte(rect(-34, -h / 2 - 16, 68, 30, 2), "rgba(240,230,190,0.75)", { key: "tape" + str, shadow: false, grain: 0.3, shade: false });
    texto(str, -w / 2 + size * 0.45, size * 0.36, size, o.color || PAL.ink, { fuente: "mano", key: "tagt" + str, frac: o.frac });
    ctx.restore();
  }
  /** Fondo de color a sangre en papel (una pared por escena). */
  function fondoPapel(c, key) { var ctx = S.ctx; ctx.save(); PK.pantalla(); recorte(rect(-30, -30, S.W + 60, S.H + 60, 0), c, { key: key || "backdrop", shadow: false, tear: 0, grain: 0.8, shade: false }); ctx.restore(); }
  PK.papel = { PAL: PAL, recorte: recorte, rect: rect, pat: pat, torn: torn, cara: cara, chispa: chispa, persona: persona, mano: manoPapel, reloj: reloj, gato: gato, taza: taza, planta: planta, libros: libros, etiqueta: etiqueta, fondo: fondoPapel, punto: punto };
  PK.PAL = PAL;

  // =================================================================== RIG 2D «pradera.rig2d/2»: monitos construidos como en una hoja de modelo
  /*
   * CONSTRUCCIÓN: nada de rectángulos. Torso = contorno alrededor de una columna bézier (la línea de acción) con un perfil de ancho por forma
   * (frijol, pera, gota, alto, redondo, caja); brazos y piernas = mangueras que se afinan («rubber hose») con codo y rodilla curvos; manos de
   * guante con pulgar; pies con volumen; cabeza = cráneo + mandíbula u hocico (unión de elipses) sobre una esfera: ojos, boca, orejas y nariz
   * giran con la vista (frente, 3/4, perfil). Contorno de grosor variable: silueta gruesa (más gruesa abajo) bajo todo + línea fina por pieza.
   * Unidades «u»: alto ≈ 85-95 u, suelo en y = 0, x = adelante (según `mira`), lado + = hacia la cámara. Vista θ: 0 frente, π/2 perfil.
   * PRINCIPIOS: línea de acción (arco), aplastar y estirar (sq, también la cabeza, con retraso), anticipación y overshoot, follow-through y
   * overlap (cabeza, orejas, cola, pelo y ropa con resorte: se re-evalúa la pose en t − d, sin estado), arcos en manos y pies, contrapposto
   * (cadera y hombros opuestos) y peso, parpadeo y respiración en reposo.
   * MOVIMIENTO REAL: caminar, correr, saltar, celebrar, saludar, sentarse, levantarse y empujar salen de curvas medidas en mocap (MOCAP, CMU
   * Graphics Lab, ver media/models/mocap/FUENTE.md) con la exageración del cartoon encima. Sin la tabla, ciclo de libro contacto-paso.
   */
  /* <mocap:generado> */
  var MOCAP = {"fuente":"CMU Graphics Lab Motion Capture Database, mocap.cs.cmu.edu (NSF EIA-0196217). Curvas derivadas por scripts/mocap-a-claves.mjs.","caminar":{"clip":"16_15","ciclos":2,"duracion":1.171,"zancada":1.547,"apoyo":0.605,"pieFr":{"x":[0.355,0.32,0.269,0.206,0.14,0.076,0.016,-0.039,-0.095,-0.15,-0.207,-0.265,-0.322,-0.379,-0.429,-0.444,-0.412,-0.361,-0.28,-0.183,-0.066,0.068,0.205,0.313],"y":[-0.028,-0.017,-0.015,-0.013,-0.015,-0.016,-0.016,-0.018,-0.018,-0.02,-0.021,-0.025,-0.03,-0.048,-0.08,-0.121,-0.158,-0.185,-0.181,-0.15,-0.103,-0.055,-0.027,-0.02],"pitch":[0.142,0.039,-0.13,-0.241,-0.3,-0.324,-0.326,-0.33,-0.335,-0.343,-0.358,-0.382,-0.426,-0.513,-0.696,-1.019,-1.343,-1.291,-1.165,-0.942,-0.702,-0.439,-0.221,0.03],"lat":0.113},"pieFo":{"x":[-0.334,-0.393,-0.441,-0.453,-0.418,-0.359,-0.275,-0.174,-0.057,0.081,0.222,0.332,0.361,0.308,0.26,0.193,0.127,0.066,0.006,-0.053,-0.107,-0.161,-0.218,-0.28],"y":[-0.037,-0.057,-0.092,-0.139,-0.185,-0.221,-0.218,-0.18,-0.124,-0.069,-0.034,-0.024,-0.02,-0.007,-0.005,-0.006,-0.009,-0.01,-0.013,-0.012,-0.014,-0.015,-0.017,-0.02],"pitch":[-0.503,-0.604,-0.781,-1.144,-1.498,-1.465,-1.34,-1.095,-0.804,-0.56,-0.364,-0.085,0.026,-0.105,-0.267,-0.323,-0.363,-0.378,-0.393,-0.397,-0.403,-0.417,-0.431,-0.454],"lat":-0.015},"dy":[0.012,0.017,0.011,0.004,-0.005,-0.011,-0.013,-0.01,-0.001,0.002,0.004,0.01,0.017,0.021,0.015,0.006,-0.006,-0.013,-0.017,-0.012,-0.004,0.002,0.005,0.014],"lean":[-0.025,-0.028,-0.043,-0.057,-0.063,-0.065,-0.068,-0.068,-0.066,-0.057,-0.048,-0.041,-0.032,-0.035,-0.042,-0.052,-0.053,-0.052,-0.051,-0.049,-0.041,-0.033,-0.029,-0.027],"cab":[0.066,0.065,0.08,0.092,0.091,0.095,0.111,0.122,0.123,0.113,0.099,0.085,0.072,0.071,0.074,0.08,0.071,0.066,0.069,0.072,0.067,0.063,0.064,0.061],"hFr":[-0.15,-0.143,-0.133,-0.11,-0.111,-0.096,-0.057,-0.009,0.037,0.069,0.089,0.097,0.095,0.092,0.09,0.078,0.045,0.017,-0.017,-0.045,-0.077,-0.112,-0.136,-0.147],"cFr":[0.368,0.319,0.309,0.303,0.346,0.381,0.391,0.393,0.407,0.441,0.489,0.547,0.577,0.6,0.593,0.577,0.571,0.55,0.543,0.524,0.509,0.487,0.463,0.423],"hFo":[0.052,0.054,0.063,0.056,0.024,0.011,0.002,-0.018,-0.044,-0.079,-0.105,-0.122,-0.135,-0.132,-0.129,-0.114,-0.103,-0.095,-0.069,-0.046,-0.027,-0.011,0.017,0.046],"cFo":[0.584,0.599,0.596,0.577,0.59,0.578,0.556,0.539,0.526,0.513,0.487,0.45,0.411,0.379,0.365,0.345,0.343,0.372,0.392,0.431,0.472,0.521,0.55,0.574],"cad":[-0.087,-0.081,-0.045,-0.017,0.02,0.049,0.058,0.074,0.088,0.097,0.094,0.101,0.097,0.099,0.06,0.038,0.006,-0.024,-0.038,-0.049,-0.062,-0.078,-0.084,-0.086],"hom":[0.017,0.024,0.021,0.019,0.02,0.029,0.036,0.043,0.051,0.057,0.06,0.065,0.069,0.075,0.081,0.086,0.08,0.068,0.057,0.047,0.036,0.026,0.022,0.019],"giro":[-0.127,-0.134,-0.151,-0.146,-0.15,-0.108,-0.068,-0.015,0.025,0.045,0.054,0.067,0.081,0.1,0.111,0.084,0.068,0.045,0.015,-0.016,-0.059,-0.093,-0.111,-0.129]},"correr":{"clip":"16_35+16_36+35_17","ciclos":2,"duracion":0.767,"zancada":2.622,"apoyo":0.288,"pieFr":{"x":[0.23,0.206,0.128,0.03,-0.066,-0.161,-0.251,-0.336,-0.404,-0.455,-0.498,-0.538,-0.554,-0.552,-0.53,-0.475,-0.398,-0.314,-0.231,-0.145,-0.058,0.045,0.142,0.216],"y":[-0.065,-0.044,-0.021,-0.015,-0.013,-0.016,-0.037,-0.072,-0.111,-0.142,-0.177,-0.216,-0.25,-0.28,-0.301,-0.31,-0.305,-0.284,-0.248,-0.201,-0.153,-0.108,-0.078,-0.068],"pitch":[-0.213,-0.285,-0.305,-0.301,-0.321,-0.374,-0.481,-0.675,-0.951,-1.304,-1.543,-1.708,-1.749,-1.845,-1.907,-1.928,-1.829,-1.634,-1.374,-1.098,-0.838,-0.596,-0.432,-0.32],"lat":0.067},"pieFo":{"x":[-0.557,-0.548,-0.511,-0.45,-0.363,-0.271,-0.177,-0.078,0.027,0.135,0.224,0.274,0.271,0.217,0.128,0.031,-0.067,-0.162,-0.262,-0.351,-0.424,-0.477,-0.523,-0.558],"y":[-0.28,-0.31,-0.323,-0.32,-0.296,-0.259,-0.21,-0.154,-0.104,-0.068,-0.052,-0.047,-0.04,-0.021,-0.006,-0.005,-0.007,-0.012,-0.033,-0.07,-0.107,-0.139,-0.179,-0.225],"pitch":[-1.689,-1.759,-1.781,-1.763,-1.688,-1.512,-1.272,-0.993,-0.714,-0.447,-0.264,-0.197,-0.266,-0.374,-0.424,-0.463,-0.495,-0.531,-0.618,-0.799,-1.047,-1.35,-1.561,-1.62],"lat":-0.102},"dy":[-0.06,-0.042,-0.012,0.018,0.043,0.053,0.046,0.025,-0.001,-0.024,-0.041,-0.045,-0.037,-0.018,0.009,0.034,0.05,0.053,0.044,0.021,-0.009,-0.032,-0.045,-0.048],"lean":[0.082,0.082,0.08,0.093,0.111,0.126,0.129,0.129,0.119,0.103,0.084,0.078,0.08,0.075,0.065,0.072,0.084,0.092,0.09,0.079,0.056,0.034,0.017,0.019],"cab":[-0.159,-0.165,-0.161,-0.177,-0.193,-0.207,-0.203,-0.205,-0.201,-0.187,-0.169,-0.165,-0.166,-0.157,-0.137,-0.141,-0.156,-0.168,-0.173,-0.171,-0.153,-0.144,-0.134,-0.144],"hFr":[-0.803,-0.782,-0.732,-0.669,-0.572,-0.488,-0.424,-0.382,-0.346,-0.319,-0.296,-0.293,-0.313,-0.326,-0.348,-0.401,-0.473,-0.554,-0.617,-0.667,-0.689,-0.705,-0.712,-0.729],"cFr":[1.984,1.998,2.003,1.994,1.965,1.954,1.99,2.039,2.07,2.077,2.066,2.044,2.005,1.939,1.88,1.83,1.793,1.805,1.842,1.878,1.892,1.911,1.934,1.968],"hFo":[-0.289,-0.304,-0.326,-0.388,-0.47,-0.567,-0.635,-0.692,-0.729,-0.744,-0.747,-0.739,-0.723,-0.676,-0.603,-0.524,-0.45,-0.393,-0.344,-0.297,-0.249,-0.222,-0.172,-0.183],"cFo":[2.076,2.041,1.986,1.943,1.878,1.877,1.909,1.947,1.963,1.974,1.992,2.001,2.006,1.997,1.981,1.953,1.938,1.96,2.016,2.062,2.091,2.099,2.094,2.1],"cad":[-0.065,-0.051,-0.039,0,0.058,0.056,0.059,0.062,0.044,0.045,0.056,0.073,0.068,0.063,0.052,0.01,-0.039,-0.032,-0.046,-0.063,-0.049,-0.058,-0.107,-0.067],"hom":[0.067,0.057,0.048,0.037,0.026,0.019,0.022,0.029,0.039,0.046,0.056,0.058,0.061,0.064,0.065,0.068,0.073,0.074,0.072,0.062,0.058,0.052,0.044,0.04],"giro":[-0.146,-0.134,-0.119,-0.097,-0.097,-0.059,-0.011,0.03,0.04,0.04,0.067,0.083,0.091,0.064,0.037,0.003,0.002,-0.037,-0.088,-0.135,-0.153,-0.152,-0.147,-0.162]},"saltar":{"clip":"16_01","N":28,"t":[-0.517,-0.463,-0.409,-0.355,-0.301,-0.247,-0.193,-0.139,-0.085,-0.031,0.023,0.077,0.131,0.185,0.24,0.294,0.348,0.402,0.456,0.51,0.564,0.618,0.672,0.726,0.78,0.834,0.888,0.942],"fases":{"agache":-0.517,"fondo":-0.092,"despegue":0,"cima":0.317,"aterriza":0.567,"caida":0.675,"fin":0.942},"altura":0.315,"agacheMax":0.22,"caidaMax":0.113,"dy":[0.009,0.022,0.041,0.067,0.1,0.139,0.176,0.209,0.221,0.191,0.116,0.003,-0.12,-0.215,-0.281,-0.315,-0.31,-0.27,-0.197,-0.093,0.023,0.089,0.115,0.1,0.068,0.039,0.02,0.01],"lean":[0.099,0.146,0.196,0.242,0.284,0.323,0.358,0.369,0.349,0.317,0.267,0.207,0.164,0.13,0.118,0.102,0.086,0.074,0.072,0.07,0.089,0.125,0.124,0.102,0.079,0.058,0.041,0.024],"cab":[-0.071,-0.113,-0.151,-0.173,-0.199,-0.223,-0.258,-0.271,-0.257,-0.256,-0.243,-0.212,-0.207,-0.171,-0.148,-0.115,-0.082,-0.065,-0.06,-0.062,-0.074,-0.125,-0.115,-0.086,-0.074,-0.061,-0.058,-0.047],"hFr":[-0.244,-0.331,-0.43,-0.524,-0.589,-0.628,-0.657,-0.646,-0.579,-0.523,-0.469,-0.393,-0.353,-0.336,-0.325,-0.29,-0.249,-0.21,-0.2,-0.182,-0.169,-0.208,-0.212,-0.165,-0.223,-0.252,-0.263,-0.262],"cFr":[0.483,0.534,0.597,0.652,0.66,0.634,0.59,0.538,0.472,0.453,0.471,0.462,0.481,0.534,0.583,0.59,0.597,0.593,0.635,0.669,0.694,0.649,0.651,0.654,0.377,0.377,0.388,0.409],"hFo":[-0.295,-0.382,-0.458,-0.534,-0.612,-0.676,-0.728,-0.743,-0.706,-0.666,-0.594,-0.496,-0.457,-0.445,-0.419,-0.362,-0.32,-0.296,-0.297,-0.294,-0.292,-0.299,-0.283,-0.274,-0.296,-0.297,-0.295,-0.276],"cFo":[0.596,0.653,0.694,0.739,0.78,0.795,0.793,0.765,0.716,0.678,0.589,0.498,0.495,0.557,0.594,0.583,0.572,0.578,0.619,0.636,0.64,0.555,0.449,0.399,0.416,0.435,0.477,0.507],"pFr":[0.153,0.226,0.304,0.388,0.481,0.581,0.675,0.748,0.763,0.704,0.558,0.374,0.224,0.183,0.192,0.208,0.196,0.174,0.164,0.165,0.26,0.412,0.484,0.445,0.367,0.28,0.206,0.156],"rFr":[-0.47,-0.58,-0.7,-0.832,-0.979,-1.138,-1.291,-1.414,-1.451,-1.363,-1.128,-0.798,-0.436,-0.365,-0.447,-0.519,-0.496,-0.444,-0.408,-0.426,-0.671,-0.932,-1.046,-0.978,-0.841,-0.685,-0.558,-0.47],"pFo":[0.125,0.198,0.289,0.384,0.481,0.579,0.669,0.744,0.746,0.671,0.515,0.329,0.176,0.131,0.159,0.16,0.139,0.123,0.128,0.146,0.232,0.39,0.46,0.428,0.349,0.264,0.192,0.144],"rFo":[-0.442,-0.556,-0.694,-0.849,-1.01,-1.173,-1.322,-1.45,-1.474,-1.368,-1.116,-0.771,-0.416,-0.341,-0.451,-0.493,-0.46,-0.413,-0.394,-0.414,-0.664,-0.937,-1.042,-0.979,-0.843,-0.687,-0.554,-0.462]},"saludar":{"clip":"141_16","brazo":"fondo","subida":0.175,"baja":0.183,"sostiene":1.308,"frecuencia":4.586,"amplitud":0.192,"h":1.367,"ab":1.073,"c":1.358,"cab":-1.259,"lean":-0.111,"cabeza":0.012},"sentarse":{"clip":"143_18","N":16,"baja":0.45,"sentarse":{"duracion":0.742,"dy":[0.013,0.026,0.04,0.059,0.089,0.142,0.198,0.247,0.288,0.323,0.355,0.388,0.425,0.434,0.434,0.437],"atras":[0,-0.03,-0.061,-0.094,-0.117,-0.137,-0.156,-0.182,-0.211,-0.233,-0.249,-0.259,-0.267,-0.283,-0.289,-0.289],"lean":[0.171,0.273,0.376,0.477,0.541,0.57,0.584,0.618,0.639,0.634,0.601,0.533,0.432,0.345,0.247,0.155],"cab":[0.844,0.85,0.863,0.859,0.844,0.822,0.782,0.706,0.653,0.648,0.668,0.634,0.562,0.522,0.519,0.512],"pFr":[0.3,0.382,0.458,0.538,0.642,0.777,0.911,1.029,1.132,1.219,1.289,1.365,1.444,1.474,1.48,1.495],"rFr":[-0.584,-0.674,-0.752,-0.836,-0.973,-1.157,-1.328,-1.454,-1.547,-1.622,-1.683,-1.754,-1.825,-1.827,-1.821,-1.833],"hFr":[-0.436,-0.582,-0.712,-0.803,-0.811,-0.746,-0.658,-0.605,-0.509,-0.346,-0.208,-0.118,-0.051,-0.064,-0.117,-0.135],"cFr":[0.614,0.637,0.652,0.636,0.622,0.621,0.631,0.64,0.594,0.53,0.557,0.677,0.812,0.916,0.996,0.984]},"levantarse":{"duracion":1.392,"dy":[0.436,0.436,0.435,0.433,0.435,0.434,0.434,0.437,0.435,0.436,0.438,0.436,0.334,0.163,0.048,0.011],"atras":[0,-0.003,-0.009,-0.014,-0.016,-0.018,-0.018,-0.018,-0.019,-0.021,-0.019,0.002,0.071,0.151,0.241,0.303],"lean":[0.115,0.007,-0.07,-0.129,-0.17,-0.188,-0.189,-0.182,-0.163,-0.091,0.104,0.404,0.527,0.475,0.313,0.163],"cab":[0.489,0.453,0.422,0.416,0.418,0.426,0.431,0.457,0.459,0.43,0.342,0.163,0.106,0.099,0.114,0.14],"pFr":[1.487,1.493,1.491,1.493,1.498,1.496,1.497,1.504,1.5,1.501,1.508,1.486,1.239,0.837,0.48,0.272],"rFr":[-1.819,-1.819,-1.81,-1.794,-1.793,-1.791,-1.793,-1.798,-1.795,-1.794,-1.807,-1.822,-1.65,-1.222,-0.797,-0.543],"hFr":[-0.138,-0.106,-0.105,0.024,0.195,0.21,0.204,0.052,0.036,-0.016,-0.235,-0.41,-0.406,-0.608,-0.613,-0.547],"cFr":[0.899,0.424,0.222,0.357,0.473,0.597,0.513,0.513,0.436,0.447,0.602,0.646,0.543,0.738,0.552,0.454]}},"empujar":{"clip":"143_28","lean":0.303,"leanMax":0.401,"hFr":-0.673,"cFr":0.984,"hFo":-0.375,"cFo":0.785,"frecuencia":1.306}};
  /* </mocap:generado> */
  PK.MOCAP = MOCAP;
  var bump = function (u, c, w) { var x = (u - c) / w; return x * x >= 1 ? 0 : 1 - x * x; };
  function crom(p0, p1, p2, p3, u) { var u2 = u * u, u3 = u2 * u; return 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (3 * p1 - p0 - 3 * p2 + p3) * u3); }
  /** Curva clave cíclica (Catmull-Rom sobre muestras parejas): fase 0..1. */
  function enCiclo(a, p) { var n = a.length, x = mod(p, 1) * n, i = Math.floor(x) % n; return crom(a[(i - 1 + n) % n], a[i], a[(i + 1) % n], a[(i + 2) % n], x - Math.floor(x)); }
  /** Curva clave de un tramo (muestras parejas): u 0..1. */
  function enTramo(a, u) { var n = a.length, x = clamp(u) * (n - 1), i = Math.min(n - 2, Math.floor(x)); return crom(a[Math.max(0, i - 1)], a[i], a[i + 1], a[Math.min(n - 1, i + 2)], x - i); }
  /** Curva clave por tiempos explícitos ts (s). */
  function enSerie(ts, a, t) { var n = a.length; if (t <= ts[0]) return a[0]; if (t >= ts[n - 1]) return a[n - 1]; var i = 0; while (i < n - 2 && t > ts[i + 1]) i++; return crom(a[Math.max(0, i - 1)], a[i], a[i + 1], a[Math.min(n - 1, i + 2)], (t - ts[i]) / (ts[i + 1] - ts[i])); }
  var _medias = {};
  function mediaDe(clave, a) { if (_medias[clave] === undefined) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; _medias[clave] = s / a.length; } return _medias[clave]; }
  PK.mocap = { ciclo: enCiclo, tramo: enTramo, serie: enSerie };

  /*
   * DISEÑOS BASE (parametrizables: PK.personaje(id, { proporciones: {cabeza, piernas, brazos, torso, ancho}, cuerpo: "pera", paleta })).
   * cabeza = radio del cráneo (u); torso = largo de la columna; ancho = ancho del torso; brazo/pierna = [segmento 1, segmento 2]; gBrazo/gPierna = grosor
   * [raíz, punta]; pie = [largo, alto]; ojos = {az (ángulo en la esfera), y, w, h, tipo}; boca = {y, w}.
   */
  var PERSONAJES = {
    "monito-a": { nombre: "Nico", forma: "nino", especie: "humano", cara: "nino", cabeza: 17, craneo: [1, 1.03], cuello: 2.5, torso: 23, ancho: 21, prof: 0.8, cuerpo: "frijol", hombros: 0.42,
      brazo: [11.5, 10.5], gBrazo: [6.2, 4.6], pierna: [12.5, 11.5], gPierna: [8.2, 6.2], grosor: 7.5, mano: 4.3, tipoMano: "mano", pie: [11, 5.8], tipoPie: "zapato",
      ojos: { az: 0.42, y: 0.1, w: 0.19, h: 0.25, tipo: "grande" }, boca: { y: 0.56, w: 0.27 }, orejas: "humano", nariz: "boton", pelo: "nino", ropa: "polera",
      paleta: { cuerpo: "#e85d4a", piel: "#f2c29b", pelo: "#3a2a22", pantalon: "#2f4f7f", zapato: "#2a1d18", contorno: "#2a1d18", mejillas: "rgba(240,110,120,0.5)", ojo: "#5a3a22", extra: "#fbf6ea" } },
    "monito-b": { nombre: "Mishi", forma: "gata", especie: "gato", cara: "gato", cabeza: 17.5, craneo: [1.06, 0.94], cuello: 2, torso: 22, ancho: 22, prof: 0.85, cuerpo: "pera", hombros: 0.36,
      brazo: [11, 10], gBrazo: [6, 4.6], pierna: [12, 11], gPierna: [8.6, 6], grosor: 7, cola: true, mano: 4.4, tipoMano: "pata", pie: [9.5, 5.4], tipoPie: "pata",
      ojos: { az: 0.46, y: 0.02, w: 0.2, h: 0.24, tipo: "gato" }, boca: { y: 0.5, w: 0.2 }, orejas: "gato", nariz: "gato", bigotes: true, panza: true,
      paleta: { cuerpo: "#f6cf55", piel: "#f6cf55", pelo: "#e0a92a", pantalon: "#f6cf55", zapato: "#fbf6ea", contorno: "#2a1d18", mejillas: "rgba(240,110,120,0.55)", extra: "#fbf6ea", ojo: "#3f9f6a" } },
    "monito-c": { nombre: "Bit", forma: "robot", especie: "robot", cara: "robot", cabeza: 15.5, craneo: [1.12, 0.92], cuello: 3, torso: 25, ancho: 25, prof: 0.75, cuerpo: "caja", hombros: 0.46,
      brazo: [12, 11.5], gBrazo: [5, 4.4], pierna: [12, 11.5], gPierna: [6.4, 5.6], grosor: 6, mano: 4.6, tipoMano: "guante", pie: [11.5, 6], tipoPie: "bota",
      ojos: { az: 0.36, y: -0.02, w: 0.17, h: 0.22, tipo: "pantalla" }, boca: { y: 0.42, w: 0.3 }, antena: true,
      paleta: { cuerpo: "#7fb3c8", piel: "#d9e6ec", pelo: "#ec7a4f", pantalon: "#5d8aa0", zapato: "#3a4a55", contorno: "#1f2a33", mejillas: "rgba(236,122,79,0.45)", extra: "#ffd23f", ojo: "#ffd23f" } },
    "monito-d": { nombre: "Osa", forma: "osa", especie: "oso", cara: "oso", cabeza: 18.5, craneo: [1.08, 1], cuello: 1.5, torso: 27, ancho: 31, prof: 0.9, cuerpo: "redondo", hombros: 0.34,
      brazo: [12, 11], gBrazo: [7.6, 6], pierna: [10.5, 9.5], gPierna: [10, 8], grosor: 9, mano: 5, tipoMano: "pata", pie: [11, 6.2], tipoPie: "pata",
      ojos: { az: 0.4, y: 0.0, w: 0.13, h: 0.16, tipo: "punto" }, boca: { y: 0.55, w: 0.22 }, orejas: "oso", nariz: "oso", panza: true,
      paleta: { cuerpo: "#9b6b4a", piel: "#e8c9a6", pelo: "#7a5236", pantalon: "#9b6b4a", zapato: "#6b4a33", contorno: "#2a1d18", mejillas: "rgba(240,110,120,0.5)", extra: "#5aa05a", ojo: "#2a1d18" } },
    "monito-e": { nombre: "Ana", forma: "adulto", especie: "humano", cara: "adulto", cabeza: 11.5, craneo: [0.93, 1.06], cuello: 4, torso: 30, ancho: 20, prof: 0.7, cuerpo: "alto", hombros: 0.5,
      brazo: [14.5, 13.5], gBrazo: [5.2, 3.8], pierna: [17, 16], gPierna: [7.4, 5], grosor: 6, mano: 3.6, tipoMano: "mano", pie: [10.5, 4.8], tipoPie: "zapato",
      ojos: { az: 0.42, y: 0.0, w: 0.15, h: 0.15, tipo: "almendra" }, boca: { y: 0.62, w: 0.24 }, orejas: "humano", nariz: "perfil", pelo: "coleta", ropa: "bufanda",
      paleta: { cuerpo: "#3f9f9a", piel: "#c68a62", pelo: "#24160f", pantalon: "#26315f", zapato: "#97582b", contorno: "#22170f", mejillas: "rgba(220,90,90,0.4)", extra: "#f6cf55", ojo: "#3b2414" } },
    "monito-f": { nombre: "Toby", forma: "perro", especie: "perro", cara: "perro", cabeza: 15.5, craneo: [1, 0.95], cuello: 2.5, torso: 24, ancho: 22, prof: 0.85, cuerpo: "frijol", hombros: 0.38,
      brazo: [11.5, 10.5], gBrazo: [6.2, 4.8], pierna: [12, 11], gPierna: [8.4, 6.2], grosor: 7, cola: true, mano: 4.4, tipoMano: "pata", pie: [10, 5.6], tipoPie: "pata",
      ojos: { az: 0.38, y: -0.02, w: 0.17, h: 0.2, tipo: "perro" }, boca: { y: 0.6, w: 0.24 }, orejas: "perro", nariz: "perro", panza: true, ropa: "panuelo",
      paleta: { cuerpo: "#c98b52", piel: "#c98b52", pelo: "#7a4a26", pantalon: "#c98b52", zapato: "#f3e2c8", contorno: "#2a1d18", mejillas: "rgba(240,110,120,0.4)", extra: "#f3e2c8", ojo: "#2a1d18", ropa: "#e85d4a" } },
    "monito-g": { nombre: "Blop", forma: "criatura", especie: "criatura", cara: "criatura", cabeza: 16, craneo: [1.12, 0.92], cuello: 0.5, torso: 30, ancho: 30, prof: 0.95, cuerpo: "gota", hombros: 0.3,
      brazo: [10, 9.5], gBrazo: [6, 4.4], pierna: [8.5, 7.5], gPierna: [9, 7], grosor: 7, mano: 4.4, tipoMano: "guante", pie: [10, 6], tipoPie: "pata",
      ojos: { az: 0.36, y: -0.08, w: 0.24, h: 0.3, tipo: "grande" }, boca: { y: 0.5, w: 0.48 }, antenas: true, panza: true,
      paleta: { cuerpo: "#8c7ad8", piel: "#8c7ad8", pelo: "#5e4cb0", pantalon: "#8c7ad8", zapato: "#5e4cb0", contorno: "#211a3a", mejillas: "rgba(255,140,190,0.55)", extra: "#a9d9c6", ojo: "#3f9f9a" } },
    /* ---- Reparto de la tienda de ejemplo (animales semi-humanos, de pie y vestidos). La raza se lee en la silueta: pug = hocico chato, papada y orejas de rosa dobladas; samoyedo = pelaje esponjoso, cola enroscada sobre el lomo; pastor = hocico largo y orejas paradas. */
    "pug": { nombre: "Tendero", forma: "pug", especie: "perro", cara: "pug", cabeza: 17.5, craneo: [1.1, 0.97], cuello: 1.2, torso: 24, ancho: 28, prof: 0.92, cuerpo: "redondo", hombros: 0.34,
      brazo: [10.5, 9.5], gBrazo: [6.8, 5.4], pierna: [10.2, 9.2], gPierna: [8.8, 7], grosor: 8, cola: true, colaTipo: "rizo", mano: 4.6, tipoMano: "pata", pie: [10.5, 5.8], tipoPie: "zapato",
      ojos: { az: 0.4, y: -0.04, w: 0.2, h: 0.23, tipo: "grande" }, boca: { y: 0.6, w: 0.22 }, orejas: "pug", nariz: "perro", bigote: true, papada: true, arrugas: true, ropa: "delantal", lapiz: true,
      paleta: { cuerpo: "#d8b98a", piel: "#d8b98a", pelo: "#2b2623", mascara: "#2b2623", pantalon: "#5a3f2a", zapato: "#8c5a3c", contorno: "#2a1d18", mejillas: "rgba(225,120,110,0.45)", extra: "#ead3ae", ojo: "#3a2418", ropa: "#2e6b4f", camisa: "#efe3c8", camisaCuadros: "#c9b48a", bigote: "#d8d0c2", lapiz: "#f2c230" } },
    "samoyedo": { nombre: "Sami", forma: "samoyedo", especie: "perro", cara: "samoyedo", cabeza: 15.5, craneo: [1.04, 0.96], cuello: 1.5, torso: 23, ancho: 24, prof: 0.88, cuerpo: "pera", hombros: 0.36,
      brazo: [11.5, 10.5], gBrazo: [6.8, 5.2], pierna: [12.5, 11.5], gPierna: [8.6, 6.6], grosor: 7.5, cola: true, colaTipo: "esponjosa", mano: 4.6, tipoMano: "pata", pie: [10.5, 5.8], tipoPie: "zapato", pelaje: true,
      ojos: { az: 0.38, y: -0.02, w: 0.15, h: 0.17, tipo: "perro" }, boca: { y: 0.6, w: 0.24 }, orejas: "samoyedo", nariz: "perro", ropa: "chaleco",
      paleta: { cuerpo: "#f8f6f1", piel: "#f8f6f1", pelo: "#ece6da", pantalon: "#35506b", zapato: "#f4f1ea", contorno: "#2a1d18", mejillas: "rgba(245,140,150,0.55)", extra: "#efe5d6", ojo: "#2e2018", ropa: "#f2a33a", camisa: "#7fb8d6" } },
    "pastor-aleman": { nombre: "Fiscalizador", forma: "pastor", especie: "perro", cara: "pastor", cabeza: 15, craneo: [0.98, 1.0], cuello: 2.6, torso: 27, ancho: 22, prof: 0.8, cuerpo: "alto", hombros: 0.46,
      brazo: [13, 12], gBrazo: [6, 4.8], pierna: [14, 13], gPierna: [7.6, 5.8], grosor: 6.6, cola: true, colaTipo: "hoz", mano: 4.2, tipoMano: "pata", pie: [11, 5.4], tipoPie: "zapato",
      ojos: { az: 0.38, y: -0.04, w: 0.14, h: 0.15, tipo: "perro" }, boca: { y: 0.6, w: 0.24 }, orejas: "pastor", nariz: "perro", ropa: "traje", lentes: true, gafete: true,
      paleta: { cuerpo: "#b9803f", piel: "#b9803f", pelo: "#2b2623", mascara: "#2b2623", pantalon: "#3a3d42", zapato: "#14110f", contorno: "#1d1511", mejillas: "rgba(200,100,90,0.25)", extra: "#d9a96b", ojo: "#3a2616", camisa: "#3a3d42", manga: "#3a3d42", ropa: "#7a1f2b", camisaBlanca: "#f1eee6", lente: "#14110f", gafete: "#f4f1ea" } },
    "loba": { nombre: "Aura", forma: "loba", especie: "perro", cara: "pastor", cabeza: 14.8, craneo: [0.98, 1.0], cuello: 2.6, torso: 25, ancho: 20, prof: 0.78, cuerpo: "alto", hombros: 0.44,
      brazo: [12.5, 11.5], gBrazo: [5.6, 4.4], pierna: [13, 12], gPierna: [7, 5.4], grosor: 6.2, cola: true, colaTipo: "hoz", mano: 4, tipoMano: "pata", pie: [10.5, 5.2], tipoPie: "zapato", orejaAlto: 0.82,
      ojos: { az: 0.38, y: -0.04, w: 0.145, h: 0.17, tipo: "perro" }, boca: { y: 0.6, w: 0.24 }, orejas: "pastor", nariz: "perro", ropa: "chaleco", lentes: "redondos",
      paleta: { cuerpo: "#b9b4c8", piel: "#b9b4c8", pelo: "#8d86a6", mascara: "#ece7f4", pantalon: "#4a4560", zapato: "#2b2640", contorno: "#26203a", mejillas: "rgba(190,120,200,0.3)", extra: "#ece7f4", ojo: "#7a5cc6", ropa: "#6c4ab6", camisa: "#f1ecf8", lente: "rgba(255,255,255,0.2)", lenteBorde: "#6c4ab6" } },
  };
  PK.PERSONAJES = PERSONAJES;
  /** Nombres cortos de los diseños base. */
  var ALIAS = { nino: "monito-a", nico: "monito-a", gato: "monito-b", gata: "monito-b", mishi: "monito-b", robot: "monito-c", bit: "monito-c", oso: "monito-d", osa: "monito-d", adulto: "monito-e", adulta: "monito-e", ana: "monito-e", perro: "monito-f", toby: "monito-f", mario: "pug", "don-mario": "pug", donmario: "pug", sami: "samoyedo", aura: "loba", fiscalizador: "pastor-aleman", pastor: "pastor-aleman", criatura: "monito-g", blop: "monito-g" };
  PK.DISENOS = ALIAS;
  var EXPRESIONES = ["neutral", "feliz", "muy-feliz", "sorpresa", "triste", "enojo", "pensativo", "guino", "miedo", "esfuerzo"];
  PK.EXPRESIONES = EXPRESIONES;
  var CUERPOS = ["frijol", "pera", "gota", "alto", "redondo", "caja"];
  PK.CUERPOS = CUERPOS;
  /** Diseño a medida a partir de uno base: proporciones (multiplicadores), forma del cuerpo. */
  function disenar(base, o) {
    var D = JSON.parse(JSON.stringify(base)), p = o.proporciones || {};
    if (p.cabeza) D.cabeza *= p.cabeza;
    if (p.piernas) { D.pierna = D.pierna.map(function (v) { return v * p.piernas; }); }
    if (p.brazos) { D.brazo = D.brazo.map(function (v) { return v * p.brazos; }); }
    if (p.torso) D.torso *= p.torso;
    if (p.ancho) { D.ancho *= p.ancho; D.gBrazo = D.gBrazo.map(function (v) { return v * Math.sqrt(p.ancho); }); D.gPierna = D.gPierna.map(function (v) { return v * Math.sqrt(p.ancho); }); }
    if (o.cuerpo && CUERPOS.indexOf(o.cuerpo) >= 0) D.cuerpo = o.cuerpo;
    return D;
  }
  /** Perfil del torso por forma: u 0 (pelvis) → 1 (hombros) → [lado, frente, espalda] en mitades del ancho. */
  function perfilTorso(forma, u, prof) {
    switch (forma) {
      case "pera": return [1.06 - 0.42 * Math.pow(u, 1.4), (0.86 - 0.34 * u) * prof, (0.76 - 0.22 * u) * prof];
      case "gota": { var g = 0.36 + 0.7 * bump(u, 0.3, 0.78); return [g, g * prof * 1.05, g * prof * 0.95]; }
      case "alto": return [0.66 + 0.3 * u - 0.1 * bump(u, 0.52, 0.22), (0.52 + 0.14 * bump(u, 0.78, 0.28)) * prof, 0.5 * prof];
      case "redondo": { var r = 0.5 + 0.54 * bump(u, 0.42, 0.78); return [r, r * prof * 1.1, r * prof]; }
      case "caja": return [0.94 + 0.05 * Math.sin(Math.PI * u), 0.86 * prof, 0.84 * prof];
      default: return [0.9 + 0.08 * Math.sin(Math.PI * u) - 0.1 * u, (0.62 + 0.34 * bump(u, 0.32, 0.42)) * prof, (0.6 + 0.12 * bump(u, 0.74, 0.3) - 0.08 * bump(u, 0.4, 0.3)) * prof];      // frijol
    }
  }
  var TAPAS = { frijol: [0.24, 0.2], pera: [0.26, 0.2], gota: [0.22, 0.32], alto: [0.16, 0.14], redondo: [0.28, 0.26], caja: [0.12, 0.12] };

  /** IK analítico de 2 huesos en el plano: desde o hacia t con largos L1, L2; flex = +1 / -1 elige hacia qué lado se dobla la articulación. */
  function ik2(o, t, L1, L2, flex) {
    var dx = t[0] - o[0], dy = t[1] - o[1], d = Math.hypot(dx, dy), dMax = (L1 + L2) * 0.999, dMin = Math.abs(L1 - L2) + 1e-3;
    var dd = clamp(d, dMin, dMax), base = Math.atan2(dy, dx), cosA = clamp((L1 * L1 + dd * dd - L2 * L2) / (2 * L1 * dd), -1, 1), a = Math.acos(cosA) * (flex || 1);
    var a1 = base - a, j = [o[0] + Math.cos(a1) * L1, o[1] + Math.sin(a1) * L1], ux = d ? dx / d : 0, uy = d ? dy / d : 1, fin = [o[0] + ux * dd, o[1] + uy * dd];
    return { codo: j, fin: fin, alcanza: d <= dMax + 1e-6 };
  }
  PK.ik2 = ik2;
  var dirDe = function (a) { return [Math.sin(a), Math.cos(a)]; };

  /** Pose base (de pie, quieta). Ángulos: 0 = colgando, + = hacia adelante. ab = abducción (hacia afuera). */
  function poseBase() {
    return { lean: 0, cab: 0, cabY: 0, cabLat: 0, dy: 0, sq: 1, arco: 0.06, cad: 0, hom: 0, lado: 0, hFr: 0.12, cFr: 0.18, hFo: -0.1, cFo: 0.18, abFr: 0.1, abFo: 0.1, caFr: 0, caFo: 0,
      pFr: 0.04, rFr: 0, pFo: -0.04, rFo: 0, ptFr: 0, ptFo: 0, manoFr: null, manoFo: null, pieFr: null, pieFo: null, formaFr: "relajada", formaFo: "relajada", expr: null, boca: null, ojos: null };
  }
  function mezclaPose(a, b, u) {
    var o = {};
    for (var k in a) {
      var va = a[k], vb = b[k];
      if (typeof va === "number" && typeof vb === "number") o[k] = lerp(va, vb, u);
      else if (Array.isArray(va) && Array.isArray(vb)) o[k] = [lerp(va[0], vb[0], u), lerp(va[1], vb[1], u)];
      else o[k] = u < 0.5 ? va : vb;
    }
    for (var k2 in b) if (!(k2 in o)) o[k2] = u < 0.5 ? a[k2] : b[k2];
    return o;
  }
  var largoPierna = function (D) { return D.pierna[0] + D.pierna[1]; };
  /** Distancia que avanza el cuerpo en un ciclo de paso (u). */
  function cicloPaso(D, o) {
    if (o.zancada) return 4 * o.zancada;
    if (o._zc) return o._zc;
    var M = o.rapido ? MOCAP.correr : MOCAP.caminar;
    return M && M.zancada ? M.zancada * largoPierna(D) * (o.rapido ? 0.62 : 0.78) : (o.rapido ? 52 : 36);
  }
  /** Ciclo de libro (contacto → bajada → paso → subida), por si falta la tabla de mocap. */
  function caminarLibro(P, fase, o, D) {
    var Z = cicloPaso(D, o) / 4, lift = o.rapido ? 7 : 4.5;
    var pie = function (p) { p = mod(p, 1); if (p < 0.5) return [Z * (1 - 4 * p), 0]; var q = (p - 0.5) * 2; return [-Z + 2 * Z * EZ.seno(q), -lift * Math.sin(Math.PI * q)]; };
    P.pieFr = pie(fase); P.pieFo = pie(fase + 0.5);
    P.dy = -(Math.abs(Math.cos(fase * TAU)) * 1.6) + (o.rapido ? 1.5 : 0.6);
    P.lean = o.rapido ? 0.18 : 0.06; P.cab = -P.lean * 0.6 + Math.sin(fase * TAU * 2) * 0.03;
    var sw = o.rapido ? 0.9 : 0.55; P.hFr = -Math.sin(fase * TAU) * sw; P.hFo = Math.sin(fase * TAU) * sw; P.cFr = o.rapido ? 1.3 : 0.35; P.cFo = o.rapido ? 1.3 : 0.35;
    return P;
  }
  /** Caminar / correr con las curvas medidas (mocap) + exageración: pies plantados en el apoyo (avance lineal), vuelo con la forma real. */
  function caminar(P, fase, o, D) {
    var M = o.rapido ? MOCAP.correr : MOCAP.caminar; if (!M || !M.pieFr) return caminarLibro(P, fase, o, D);
    var L = largoPierna(D), zc = cicloPaso(D, o), ap = o.rapido ? M.apoyo : Math.max(M.apoyo, 0.64), ex = o.rapido ? 1.2 : 1.35, k = o.rapido ? "r" : "c";
    var pie = function (Q, p) {
      p = mod(p, 1); var x0 = zc * ap * 0.5 + (o.rapido ? 3 : 1.2), x1 = x0 - zc * ap;
      if (p < ap) return [lerp(x0, x1, p / ap), 0];
      var xa = enCiclo(Q.x, ap), xb = enCiclo(Q.x, 0.9999), sh = clamp((enCiclo(Q.x, p) - xa) / ((xb - xa) || 1), -0.15, 1.15);
      return [lerp(x1, x0, sh), Math.min(0, enCiclo(Q.y, p)) * L * (o.rapido ? 1.05 : 1.4)];
    };
    // el pie del fondo usa la misma curva medida medio ciclo después (simetría): cada pie apoya desde su propio talón
    P.pieFr = pie(M.pieFr, fase); P.pieFo = pie(M.pieFr, fase + 0.5);
    var pit0 = enCiclo(M.pieFr.pitch, ap * 0.5);
    P.ptFr = (enCiclo(M.pieFr.pitch, fase) - pit0) * 0.9; P.ptFo = (enCiclo(M.pieFr.pitch, fase + 0.5) - pit0) * 0.9;
    var dyM = (enCiclo(M.dy, fase) - mediaDe(k + "dy", M.dy)) * L * ex * 1.25;
    P.dy = dyM + (o.rapido ? 2.4 : 0.9);
    var aMax = zc * ap * 0.5 + 1.5, alcance = L * 0.975;                                                   // zancada larga: la cadera baja para que el pie de apoyo llegue (rodillas dobladas, no patina)
    P.dy = Math.max(P.dy, L * 0.96 - Math.sqrt(Math.max(1, alcance * alcance - aMax * aMax)) + dyM * 0.5);
    P.lean = (o.rapido ? 0.22 : 0.07) + (enCiclo(M.lean, fase) - mediaDe(k + "le", M.lean)) * 2;
    P.cab = -P.lean * 0.55 + (enCiclo(M.cab, fase) - mediaDe(k + "ca", M.cab)) * 1.5;
    P.hFr = (enCiclo(M.hFr, fase) - mediaDe(k + "hr", M.hFr)) * ex * 1.3 + 0.04; P.hFo = (enCiclo(M.hFo, fase) - mediaDe(k + "ho", M.hFo)) * ex * 1.3 - 0.04;
    P.cFr = Math.max(0.12, enCiclo(M.cFr, fase) * 1.15 + (o.rapido ? 0.45 : 0.2)); P.cFo = Math.max(0.12, enCiclo(M.cFo, fase) * 1.15 + (o.rapido ? 0.45 : 0.2));
    P.cad = enCiclo(M.cad, fase) * 1.8; P.hom = enCiclo(M.hom, fase) * 1.8 - P.cad * 0.3; P.abFr = P.abFo = 0.12;
    P.arco = o.rapido ? 0.16 : 0.09; P.sq = 1 - clamp(dyM / L, -0.12, 0.12) * 0.9;
    if (o.rapido) { P.formaFr = P.formaFo = "puno"; }
    return P;
  }
  /** Salto medido (mocap): tj = s desde el despegue (negativo = anticipación). Llena piernas (FK en el aire, pies plantados en el suelo), brazos y aplastar/estirar. */
  function saltoPose(P, tj, o, D, altura) {
    var M = MOCAP.saltar, L = largoPierna(D);
    if (!M || !M.t) { var u = clamp((tj + 0.5) / 1.4); P.dy = Math.sin(u * Math.PI) * -altura; return P; }
    var F = M.fases, ser = function (a) { return enSerie(M.t, a, tj); };
    var kAlt = altura / Math.max(1, M.altura * L), dyD = ser(M.dy) * L;                          // en el aire: altura pedida; en el suelo: agache real (× 1,2)
    P.dy = dyD < 0 ? dyD * kAlt : dyD * 1.2;
    P.lean = ser(M.lean) * 1.25; P.cab = ser(M.cab) * 0.8 - 0.05;
    P.hFr = ser(M.hFr) * 1.25; P.cFr = Math.max(0.1, ser(M.cFr)); P.hFo = ser(M.hFo) * 1.25; P.cFo = Math.max(0.1, ser(M.cFo));
    var aire = smooth(F.despegue - 0.03, F.despegue + 0.06, tj) * (1 - smooth(F.aterriza - 0.06, F.aterriza + 0.02, tj));
    var fk = function (p, r) { var h = [0, 0], j = [Math.sin(p) * D.pierna[0], Math.cos(p) * D.pierna[0]], f = [j[0] + Math.sin(p + r) * D.pierna[1], j[1] + Math.cos(p + r) * D.pierna[1]]; return [f[0] - h[0], f[1]]; };
    var hipY = -(L * 0.96 + D.pie[1] * 0.45) + P.dy, aFr = fk(ser(M.pFr) * 1.2, ser(M.rFr) * 1.25), aFo = fk(ser(M.pFo) * 1.2, ser(M.rFo) * 1.25);
    var enAire = function (a, dx) { return [a[0] + dx, Math.min(0, hipY + a[1] + D.pie[1] * 0.45)]; };
    P.pieFr = [lerp(2.6, enAire(aFr, 1)[0], aire), lerp(0, enAire(aFr, 1)[1], aire)]; P.pieFo = [lerp(-2.6, enAire(aFo, -1)[0], aire), lerp(0, enAire(aFo, -1)[1], aire)];
    var v = (enSerie(M.t, M.dy, tj + 0.03) - enSerie(M.t, M.dy, tj - 0.03)) / 0.06;                 // velocidad vertical (L/s, + = baja)
    P.sq = clamp(1 - v * 0.09 - Math.max(0, dyD / L) * 0.55, 0.78, 1.2);
    P.arco = -0.25 * Math.max(0, dyD / L) * 4 + 0.25 * aire;
    return P;
  }
  /** Las acciones: (pose, t local, opciones, datos del personaje, contexto {aLocal, hombro, cabeza}) → pose. */
  var ACCIONES = {
    quieto: function (P, t) {
      var b = Math.sin(t * TAU / 3.4), w = Math.sin(t * TAU / 7.5 + 0.6);
      P.sq = 1 + 0.016 * b; P.arco = 0.07 + 0.03 * b; P.cad = 0.07 * w; P.hom = -0.05 * w; P.lado = 1.1 * w; P.cabLat = 0.045 * w;
      P.hFr = 0.1 + 0.035 * b; P.hFo = -0.08 - 0.035 * b; P.cFr = 0.24 + 0.03 * b; P.cFo = 0.22 + 0.03 * b; P.cab = 0.03 * Math.sin(t * 0.9); P.cabY = -0.4 * b;
      P.pieFr = [2.6 + 0.6 * Math.max(0, -w), -0.0]; P.pieFo = [-2.6 - 0.6 * Math.max(0, w), 0]; P.dy = 0.35 * Math.abs(w);
      return P;
    },
    caminar: function (P, t, o, D) { return caminar(P, o.fase !== undefined ? o.fase : t / (o.rapido ? 0.72 : 1.05), o, D); },
    correr: function (P, t, o, D) { return caminar(P, o.fase !== undefined ? o.fase : t / 0.72, Object.assign({}, o, { rapido: true }), D); },
    apuntar: function (P, t, o, D, C) {
      // anticipación (la mano se recoge 0,12 s) → arco hacia el objetivo con overshoot; el cuerpo se inclina hacia donde apunta
      var ua = EZ.io(t / 0.12), u = resorte(t - 0.12, 240, 15), ant = t < 0.12 ? ua : 1 - clamp(u);
      P.lean = 0.1 * clamp(u) - 0.05 * ant; P.arco = -0.1 * ant + 0.12 * clamp(u);
      var tg = o.a ? C.aLocal(o.a) : [40, -60], sh = C.hombro(P), dx = tg[0] - sh[0], dy = tg[1] - sh[1], d = Math.hypot(dx, dy) || 1, Lb = (D.brazo[0] + D.brazo[1]) * 1.06;
      var fin = [sh[0] + dx / d * Lb, sh[1] + dy / d * Lb], ini = [sh[0] + 1, sh[1] + 15], rec = [sh[0] - 2, sh[1] + 8];
      var A = t < 0.12 ? [lerp(ini[0], rec[0], ua), lerp(ini[1], rec[1], ua)] : rec, ctl = [(A[0] + fin[0]) / 2 - dy / d * 8, (A[1] + fin[1]) / 2 - 10];
      P.manoFr = t < 0.12 ? A : [(1 - u) * (1 - u) * A[0] + 2 * (1 - u) * u * ctl[0] + u * u * fin[0], (1 - u) * (1 - u) * A[1] + 2 * (1 - u) * u * ctl[1] + u * u * fin[1]];
      P.cab = clamp(Math.atan2(dy, Math.abs(dx)) * 0.4, -0.3, 0.3) * clamp(u);
      P.hFo = -0.25; P.cFo = 0.55; P.formaFr = u > 0.3 ? "apunta" : "puno"; P.pieFr = [5, 0]; P.pieFo = [-3, 0]; P.cad = 0.04; P.hom = -0.05;
      if (!P.expr) P.expr = "neutral"; return P;
    },
    celebrar: function (P, t, o, D) {
      // saltitos con el ritmo del salto medido (fondo del agache → caída), brazos arriba con las palmas abiertas
      var per = o.periodo || 0.8, M = MOCAP.saltar, F = M && M.fases ? M.fases : { fondo: -0.09, caida: 0.68 }, p = mod(t, per) / per;
      saltoPose(P, lerp(F.fondo - 0.1, F.caida + 0.05, p), o, D, o.alto || 16);
      var ola = Math.sin(t * TAU * 2.5) * 0.18; P.hFr = 2.2 + ola; P.cFr = 0.35; P.hFo = 2.1 - ola; P.cFo = 0.35; P.abFr = P.abFo = 0.8; P.cab = -0.1; P.formaFr = P.formaFo = "palma";
      if (!P.expr) P.expr = "muy-feliz"; return P;
    },
    saltar: function (P, t, o, D) {
      // un salto: t = 0 empieza la anticipación (agache medido), después despega, cima, aterriza y recupera
      var M = MOCAP.saltar, F = M && M.fases ? M.fases : { agache: -0.5 };
      saltoPose(P, t + F.agache, o, D, o.alto || 22);
      P.formaFr = P.formaFo = "palma"; if (!P.expr) P.expr = t + F.agache < 0 ? "esfuerzo" : "muy-feliz"; return P;
    },
    hablar: function (P, t, o) {
      var g = Math.sin(t * TAU * 0.7), g2 = Math.sin(t * TAU * 1.9), arcoM = Math.max(0, g);
      P.hFr = 0.55 + 0.4 * arcoM; P.cFr = 1.35 + 0.35 * g2; P.abFr = 0.3 + 0.25 * arcoM; P.caFr = -0.2 * g2; P.hFo = -0.05; P.cFo = 0.3;
      P.cab = 0.07 * Math.sin(t * TAU * 1.1); P.cabY = Math.abs(Math.sin(t * TAU * 1.5)) * -1.2; P.lean = 0.03 * g; P.arco = 0.1 + 0.05 * g; P.cabLat = 0.05 * Math.sin(t * TAU * 0.45);
      P.formaFr = "palma"; P.cad = 0.05 * Math.sin(t * TAU / 4); P.hom = -P.cad * 0.8;
      if (P.boca === null) P.boca = o.texto ? PK.bocaTexto(o.texto, t, o.cps) : 0.25 + 0.55 * Math.abs(Math.sin(t * 11.3) * Math.sin(t * 4.7 + 1));
      if (!P.expr) P.expr = "feliz"; return P;
    },
    sorpresa: function (P, t) {
      // anticipación: un agache mínimo (0,07 s) → estira hacia atrás (línea de acción en C) → se asienta con resorte
      var s = resorte(t - 0.07, 300, 14), ag = t < 0.07 ? Math.sin(t / 0.07 * Math.PI * 0.5) : Math.max(0, 1 - (t - 0.07) / 0.05), up = t < 0.32 && t > 0.07 ? Math.sin((t - 0.07) / 0.25 * Math.PI) : 0;
      P.dy = -up * 8 + ag * 2.5; P.lean = -0.2 * s; P.arco = 0.45 * s - 0.2 * ag; P.cab = -0.15 * s; P.hFr = lerp(0.1, 2.2, s); P.cFr = 0.55; P.hFo = lerp(-0.1, 1.95, s); P.cFo = 0.55; P.abFr = P.abFo = 0.35 * s;
      P.sq = 1 + 0.1 * up - 0.08 * ag; P.pFo = -0.15 * s; P.pFr = 0.1 * s; P.formaFr = P.formaFo = "palma"; if (!P.expr) P.expr = "sorpresa"; return P;
    },
    empujar: function (P, t, o, D, C) {
      // inclinación y ritmo de los golpes medidos (mocap «empujar»): línea de acción recta del pie de atrás a las manos
      var M = MOCAP.empujar || { lean: 0.3, frecuencia: 1.3 }, e = Math.sin(t * TAU * Math.max(0.8, M.frecuencia)) * 0.5 + 0.5, tg = o.a ? C.aLocal(o.a) : [26, -42];
      P.lean = M.lean * 1.25 + 0.05 * e; P.arco = -0.12; P.cab = -0.28; P.manoFr = [tg[0] - 1 + e * 1.5, tg[1] - 2]; P.manoFo = [tg[0] - 3 + e * 1.5, tg[1] + 4];
      P.pieFr = [7 + e * 2, 0]; P.pieFo = [-15, 0]; P.ptFo = 0.35; P.dy = 1.8; P.sq = 0.97 - 0.03 * e; P.formaFr = P.formaFo = "palma"; if (!P.expr) P.expr = "esfuerzo"; return P;
    },
    tomar: function (P, t, o, D, C) {
      var tg = o.objeto ? C.aLocal(o.objeto) : [22, -12], ta = o.tAgarre || 0.6, sh = C.hombro(P), u = EZ.io(t / ta), lev = EZ.o3((t - ta) / 0.5);
      var pecho = [sh[0] + 10, sh[1] + 12], ini = [sh[0] + 3, sh[1] + 18];
      var arcoA = function (a, b, k, h) { var c = [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - h]; return [(1 - k) * (1 - k) * a[0] + 2 * (1 - k) * k * c[0] + k * k * b[0], (1 - k) * (1 - k) * a[1] + 2 * (1 - k) * k * c[1] + k * k * b[1]]; };
      P.manoFr = t < ta ? arcoA(ini, tg, u, 4) : arcoA(tg, pecho, lev, 6);
      var bajo = clamp((tg[1] + 30) / 40, 0, 1), k = (t < ta ? u : 1 - lev) * bajo;
      P.lean = k * 0.45; P.dy = k * 5; P.arco = -0.3 * k; P.rFr = -P.dy * 0.12; P.rFo = -P.dy * 0.12; P.cab = 0.2 * (t < ta ? u : 1 - lev);
      P.formaFr = t < ta * 0.85 ? "palma" : "puno"; if (!P.expr) P.expr = t < ta ? "pensativo" : "feliz";
      C.agarrado = t >= ta; return P;
    },
    saludar: function (P, t) {
      // saludo medido (mocap): brazo arriba y afuera en ~0,2 s con overshoot; el antebrazo oscila de lado (exagerado: más lento y más amplio)
      var M = MOCAP.saludar || { subida: 0.2, frecuencia: 4.6, amplitud: 0.19, h: 1.37, ab: 1.07, c: 1.36, cab: -1.26 }, u = resorte(t, 220, 18), fr = M.frecuencia * 0.5, osc = Math.sin(t * TAU * fr) * Math.min(0.6, M.amplitud * 2.6) * u;
      P.hFr = lerp(0.1, Math.min(2.6, M.h * 1.55), u); P.abFr = lerp(0.1, M.ab * 0.75, u); P.cFr = lerp(0.2, 0.55, u) + osc * 0.6; P.caFr = lerp(0, M.cab * 0.25, u) + osc;
      P.cab = 0.08; P.cabLat = -0.08 * u; P.hom = 0.08 * u; P.cad = -0.05 * u; P.formaFr = "palma"; if (!P.expr) P.expr = "feliz"; return P;
    },
    pensar: function (P, t, o, D, C) {
      var hd = C.cabeza(P); P.manoFr = [hd[0] + D.cabeza * 0.32, hd[1] + D.cabeza * 0.82]; P.cab = 0.12 + 0.03 * Math.sin(t * 1.4); P.cabLat = 0.12; P.hFo = -0.3; P.cFo = 1.6;
      P.cad = 0.06; P.hom = -0.05; P.lado = 1; P.arco = 0.04; P.formaFr = "puno"; P.ojos = "arriba"; if (!P.expr) P.expr = "pensativo"; return P;
    },
    triste: function (P, t) {
      var b = Math.sin(t * TAU / 4.2);
      P.lean = 0.14; P.arco = -0.5; P.cab = 0.42 + 0.02 * Math.sin(t * 1.2); P.hFr = 0.03; P.hFo = -0.02; P.cFr = P.cFo = 0.1; P.abFr = P.abFo = 0.02; P.sq = 0.95 + 0.012 * b; P.dy = 1.6; P.cabY = 1.2;
      if (!P.expr) P.expr = "triste"; return P;
    },
    sentarse: function (P, t, o, D) {
      // de pie → sentado con las curvas medidas (cadera baja y va atrás, el torso se inclina adelante para contrapesar y vuelve); o.alto = alto del asiento (u)
      var M = MOCAP.sentarse, L = largoPierna(D), seat = o.alto === undefined ? L * 0.5 : o.alto, cad0 = L * 0.96 + D.pie[1] * 0.45, baja = Math.max(2, cad0 - seat - D.gPierna[0] * 0.5);
      var T = M && M.sentarse ? M.sentarse : null, dur = T ? T.duracion * 1.1 : 0.8, u = clamp(t / dur);
      var fr = T ? enTramo(T.dy, u) / Math.max(0.05, M.baja) : EZ.io(u);
      P.dy = fr * baja; P.lean = T ? enTramo(T.lean, u) * 1.15 : 0.5 * Math.sin(u * Math.PI); P.cab = T ? -P.lean * 0.6 + enTramo(T.cab, u) : 0;
      if (u >= 1) { var r = Math.sin((t - dur) * TAU / 3.6); P.lean = (T ? T.lean[T.lean.length - 1] : 0.15) * 1.15 + 0.01 * r; P.sq = 1 + 0.012 * r; }
      P.lado = 0; P.pieFr = [6, 0]; P.pieFo = [3, 0]; P.arco = -0.12 * fr; P.hFr = 0.35 + 0.4 * fr; P.cFr = 0.5 + 0.4 * fr; P.hFo = 0.25 + 0.35 * fr; P.cFo = 0.5 + 0.4 * fr;
      if (!P.expr) P.expr = "neutral"; return P;
    },
    levantarse: function (P, t, o, D) {
      var M = MOCAP.sentarse, L = largoPierna(D), seat = o.alto === undefined ? L * 0.5 : o.alto, cad0 = L * 0.96 + D.pie[1] * 0.45, baja = Math.max(2, cad0 - seat - D.gPierna[0] * 0.5);
      var T = M && M.levantarse ? M.levantarse : null, dur = T ? T.duracion * 0.9 : 1, u = clamp(t / dur), fr = T ? enTramo(T.dy, u) / Math.max(0.05, M.baja) : 1 - EZ.io(u);
      P.dy = clamp(fr, 0, 1.05) * baja; P.lean = T ? enTramo(T.lean, u) * 1.2 : 0.5 * Math.sin(u * Math.PI); P.cab = -P.lean * 0.5; P.pieFr = [6 - 3.4 * u, 0]; P.pieFo = [3 - 5.6 * u, 0];
      P.arco = -0.15 * fr; P.hFr = 0.35 * fr + 0.1; P.hFo = 0.25 * fr; P.cFr = P.cFo = 0.5 * fr + 0.2; if (!P.expr) P.expr = "esfuerzo"; return P;
    },
  };
  PK.ACCIONES = Object.keys(ACCIONES);

  /** Visema (0..1 de apertura o letra A E I O U M) del texto hablado en t (cps = caracteres por segundo, 14). */
  PK.bocaTexto = function (txt, t, cps) {
    txt = String(txt || ""); var i = Math.floor(t * (cps || 14)); if (i < 0 || i >= txt.length) return 0;
    var c = txt[i].toLowerCase(); if ("aá".indexOf(c) >= 0) return "A"; if ("eé".indexOf(c) >= 0) return "E"; if ("ií".indexOf(c) >= 0) return "I"; if ("oó".indexOf(c) >= 0) return "O"; if ("uúü".indexOf(c) >= 0) return "U";
    if ("mbp".indexOf(c) >= 0) return "M"; if (/[\s.,;:!?¡¿]/.test(c)) return 0; return 0.35;
  };
  /** Visema desde la alineación por carácter de ElevenLabs: {characters, character_start_times_seconds, character_end_times_seconds}. */
  PK.bocaAlineacion = function (al, t) {
    if (!al || !al.characters) return 0; var ch = al.characters, ini = al.character_start_times_seconds || [], fin = al.character_end_times_seconds || [];
    for (var i = 0; i < ch.length; i++) if (t >= ini[i] && t < (fin[i] === undefined ? ini[i] + 0.07 : fin[i])) return PK.bocaTexto(ch[i], 0, 1);
    return 0;
  };
  // caras: cejas [alto, interior arriba (+ triste / − enojo), arco], párpado superior (0..1), inclinación del párpado, párpado inferior, boca {w, ab, son (sonrisa), redonda, dientes, lado}
  var EXPR = {
    neutral: { ceja: [0, 0, 0.12], lid: 0.14, tilt: 0, inf: 0, boca: { w: 0.75, ab: 0, son: 0.14 } },
    feliz: { ceja: [0.12, 0.05, 0.25], lid: 0.06, inf: 0.22, boca: { w: 1, ab: 0.32, son: 0.7 }, mej: 1.15 },
    "muy-feliz": { ceja: [0.32, 0.1, 0.3], arcos: true, boca: { w: 1.2, ab: 0.85, son: 0.85 }, mej: 1.35 },
    sorpresa: { ceja: [0.8, 0.12, 0.35], lid: 0, pup: 0.62, boca: { w: 0.55, ab: 0.95, son: 0, redonda: true } },
    triste: { ceja: [0.18, 0.6, -0.05], lid: 0.34, tilt: -0.4, boca: { w: 0.7, ab: 0.04, son: -0.6 } },
    enojo: { ceja: [-0.3, -0.75, 0], lid: 0.32, tilt: 0.45, boca: { w: 0.85, ab: 0.22, son: -0.45, dientes: true } },
    pensativo: { ceja: [0.1, 0, 0.2], asim: 0.4, lid: 0.3, boca: { w: 0.5, ab: 0, son: -0.08, lado: 0.4 } },
    guino: { ceja: [0.15, 0, 0.25], lid: 0.06, guino: true, boca: { w: 0.95, ab: 0.15, son: 0.65, lado: 0.2 }, mej: 1 },
    miedo: { ceja: [0.6, 0.65, 0], lid: 0, pup: 0.48, boca: { w: 0.9, ab: 0.35, son: -0.35, dientes: true } },
    esfuerzo: { ceja: [-0.2, -0.65, 0], apretados: true, boca: { w: 1.05, ab: 0.35, son: -0.25, dientes: true } },
  };
  var VISEMA = { A: { w: 0.95, ab: 1, son: 0.1 }, E: { w: 1.15, ab: 0.55, son: 0.3, dientes: true }, I: { w: 1.2, ab: 0.3, son: 0.4, dientes: true }, O: { w: 0.6, ab: 0.85, son: 0, redonda: true }, U: { w: 0.42, ab: 0.5, son: 0, redonda: true }, M: { w: 0.85, ab: 0, son: 0.04, apretada: true } };
  PK.VISEMAS = Object.keys(VISEMA);

  var VISTAS = { frente: 0, "3/4": 0.45, tres: 0.45, perfil: 1 };
  function vistaA(v) { if (typeof v === "number") return clamp(v); return VISTAS[v] !== undefined ? VISTAS[v] : 0.45; }
  function Monito(id, o) {
    o = o || {}; var real = PERSONAJES[ALIAS[id] || id] ? (ALIAS[id] || id) : "monito-a", base = PERSONAJES[real];
    this.id = real; this.D = (o.proporciones || o.cuerpo) ? disenar(base, o) : base; this.x = S.W / 2; this.y = S.H * 0.8; this.s = 4; this.f = 1; this.rot = 0;
    this.th = vistaA(o.vista === undefined ? 0.45 : o.vista) * Math.PI / 2;
    this.pal = Object.assign({}, base.paleta, o.paleta || {}); this.estilo = o.estilo || "plano"; this.acc = o.accesorio; this.clave = o.clave || this.id; this.parp = true; this._info = { agarrado: false };
    var t0 = S.t; this.P = ACCIONES.quieto(poseBase(), t0); this._acc = "quieto";
    this._hist = function (d) { return { P: ACCIONES.quieto(poseBase(), Math.max(0, t0 - d)), dx: 0 }; };
  }
  var MP = Monito.prototype;
  /** Pies (centro entre los pies) en (x, y) de pantalla/mundo. */
  MP.en = function (x, y) { this.x = x; this.y = y; return this; };
  /** Altura de referencia en px (100 u). */
  MP.tam = function (px) { this.s = px / 100; return this; };
  MP.escala = function (k) { this.s = k; return this; };
  /** Hacia dónde mira: 1 = derecha, -1 = izquierda (o un punto [x, y]: mira hacia él). */
  MP.mira = function (d) { this.f = Array.isArray(d) ? (d[0] >= this.x ? 1 : -1) : d < 0 ? -1 : 1; this._miraA = Array.isArray(d) ? [d[0], d[1]] : null; return this; };       // con un punto, además los ojos lo siguen (salvo que la pose fije .ojos())
  /** Vista: "frente" | "3/4" | "perfil" o 0..1 (0 frente, 1 perfil). Por defecto 3/4. */
  MP.vista = function (v) { this.th = vistaA(v) * Math.PI / 2; return this; };
  MP.paleta = function (p) { if (this._fijo) return this; Object.assign(this.pal, p); return this; };       // un personaje del reparto (PK.reparto) conserva su color: lo fija la biblia
  MP.papel = function (si) { if (this._fijo) return this; this.estilo = si === false ? "plano" : "papel"; return this; };
  /** Construcción «cartulina» (estilo limpio): cuerpo y cabeza en UNA pieza, 4 patitas rectangulares, bracitos mínimos, ojos ^ ^ y sin boca; o: {accesorio}. */
  MP.cartulina = function (o) { if (this._fijo) return this; this.estilo = o === false ? "plano" : "cartulina"; if (o && o.accesorio !== undefined) this.acc = o.accesorio; return this; };
  /** Accesorio de la construcción cartulina (la expresión va en ojos y accesorios): lentes | sombrero | audifonos | lazo | gorro | ninguno. */
  MP.accesorio = function (a) { this.acc = a; return this; };
  MP.inclina = function (a) { this.rot = a; return this; };
  MP.aLocal = function (p) { return [(p[0] - this.x) / (this.f * this.s), (p[1] - this.y) / this.s]; };
  MP.aMundo = function (q) { return [this.x + this.f * this.s * q[0], this.y + this.s * q[1]]; };
  MP._ctx = function (sinEfectos) {
    var self = this, D = this.D;
    return { aLocal: function (p) { return self.aLocal(p); }, hombro: function (P) { return self._esq(P).hombro; }, cabeza: function (P) { return self._esq(P).cabeza; }, get agarrado() { return self._info.agarrado; }, set agarrado(v) { if (!sinEfectos) self._info.agarrado = v; }, D: D };
  };
  /** Acción del cuerpo entero (ver PK.ACCIONES). t = segundos desde que empieza. */
  MP.accion = function (nombre, t, o) {
    var f = ACCIONES[nombre] || ACCIONES.quieto, self = this, D = this.D, tt = Math.max(0, t || 0); o = o || {};
    this.P = f(poseBase(), tt, o, D, this._ctx()); this._acc = nombre;
    this._hist = function (d) { return { P: f(poseBase(), Math.max(0, tt - d), o, D, self._ctx(true)), dx: 0 }; };
    return this;
  };
  /** Mezcla la pose actual con otra acción (u 0..1): transiciones sin saltos. */
  MP.mezcla = function (nombre, t, u, o) {
    var f = ACCIONES[nombre] || ACCIONES.quieto, self = this, D = this.D, tt = Math.max(0, t || 0), uu = clamp(u), prev = this._hist; o = o || {};
    this.P = mezclaPose(this.P, f(poseBase(), tt, o, D, this._ctx()), uu);
    this._hist = function (d) { var h = prev(d); return { P: mezclaPose(h.P, f(poseBase(), Math.max(0, tt - d), o, D, self._ctx(true)), uu), dx: h.dx }; };
    return this;
  };
  var CLAVES_CAPA = ["hFr", "cFr", "hFo", "cFo", "abFr", "abFo", "caFr", "caFo", "manoFr", "manoFo", "formaFr", "formaFo", "cab", "cabLat", "boca", "expr", "ojos"];
  /** Encima de la acción, otra solo para brazos y cabeza (caminar + saludar, caminar + hablar). */
  MP.capa = function (nombre, t, o) {
    var f = ACCIONES[nombre] || ACCIONES.quieto, self = this, D = this.D, tt = Math.max(0, t || 0), prev = this._hist; o = o || {};
    var pon = function (P, B) { CLAVES_CAPA.forEach(function (k) { var v = B[k]; if (v === null || v === undefined || ((k === "formaFr" || k === "formaFo") && v === "relajada")) return; P[k] = v; }); return P; };
    pon(this.P, f(poseBase(), tt, o, D, this._ctx()));
    this._hist = function (d) { var h = prev(d); return { P: pon(Object.assign({}, h.P), f(poseBase(), Math.max(0, tt - d), o, D, self._ctx(true))), dx: h.dx }; };
    return this;
  };
  /** Camina de `de` a `a` (puntos del suelo) entre t0 y t1, con los pies plantados (la fase sale de la distancia). Después de t1 queda quieto. o.rapido = corre. */
  MP.camina = function (t, o) {
    var self = this, t0 = o.t0 || 0, t1 = o.t1 === undefined ? 1 : o.t1, L = largoPierna(this.D);
    // paso según la velocidad: más rápido = zancada más larga (hasta 1,75 piernas) para no pasar de ~1,7 ciclos por segundo
    var vMax = 1.875 * Math.hypot(o.a[0] - o.de[0], o.a[1] - o.de[1]) / Math.max(0.05, t1 - t0) / this.s / Math.max(0.3, Math.sin(this.th)), zb = cicloPaso(this.D, o);
    var oz = Object.assign({}, o, { _zc: o.zancada ? undefined : clamp(vMax / (o.rapido ? 2.2 : 1.7), zb, L * (o.rapido ? 2.4 : 1.75)) });
    var en = function (tt) { var u = EZ.io(seg(tt, t0, t1)); return [lerp(o.de[0], o.a[0], u), lerp(o.de[1], o.a[1], u)]; };
    var pose = function (tt) {
      var p = en(tt), rec = Math.hypot(p[0] - o.de[0], p[1] - o.de[1]) / self.s / Math.max(0.3, Math.sin(self.th));      // en 3/4 el paso se ve acortado: la fase sale de la distancia real
      if (tt >= t1) return ACCIONES.quieto(poseBase(), tt - t1);
      var P = caminar(poseBase(), rec / cicloPaso(self.D, oz), oz, self.D);
      if (tt - t0 < 0.25) P = mezclaPose(ACCIONES.quieto(poseBase(), tt), P, EZ.io((tt - t0) / 0.25));
      return P;
    };
    var p = en(t); this.en(p[0], p[1]); if (o.a[0] !== o.de[0]) this.f = o.a[0] > o.de[0] ? 1 : -1;
    this.P = pose(t); this._acc = t >= t1 ? "quieto" : "caminar";
    this._hist = function (d) { var q = en(t - d); return { P: pose(Math.max(0, t - d)), dx: (p[0] - q[0]) * self.f / self.s }; };
    return this;
  };
  MP.expresion = function (e) { this.P.expr = e; return this; };
  /** Boca: número 0..1 (apertura) o visema "A" "E" "I" "O" "U" "M". */
  MP.boca = function (v) { this.P.boca = v; return this; };
  MP.ojos = function (v) { this.P.ojos = v; return this; };
  /** Forma de la mano: "relajada" | "palma" | "puno" | "apunta" (cual = "frente" | "fondo" | "ambas"). */
  MP.manos = function (forma, cual) { if (cual !== "fondo") this.P.formaFr = forma; if (cual === "fondo" || cual === "ambas") this.P.formaFo = forma; return this; };
  /** Mano frente/fondo a un punto del mundo (IK), encima de la acción. */
  MP.mano = function (cual, p) { if (cual === "fondo") this.P.manoFo = this.aLocal(p); else this.P.manoFr = this.aLocal(p); return this; };
  MP.parpadeo = function (si) { this.parp = si !== false; return this; };

  // ------------------------------------------------------------------ esqueleto 2,5D: sagital (adelante, abajo) + lado, proyectado con la vista θ
  MP._esq = function (P) {
    var D = this.D, sT = Math.sin(this.th), cT = Math.cos(this.th), L = largoPierna(D), ah = D.pie[1] * 0.45, R = D.cabeza;
    var pr = function (fw, y, lat) { return [fw * sT - lat * cT, y]; };
    var hipY = -(L * 0.96 + ah) + P.dy, T = D.torso * P.sq, lean = P.lean, up = [Math.sin(lean), -Math.cos(lean)], fw = [Math.cos(lean), Math.sin(lean)];
    var NS = [up[0] * T, hipY + up[1] * T], mid = [NS[0] / 2, (hipY + NS[1]) / 2], ctl = [mid[0] + fw[0] * P.arco * T * 0.32, mid[1] + fw[1] * P.arco * T * 0.32];
    var tg = [NS[0] - ctl[0], NS[1] - ctl[1]], top = Math.atan2(tg[0], -tg[1]), ca = top + P.cab;
    var enCol = function (u) { var a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u; return [b * ctl[0] + c * NS[0], a * hipY + b * ctl[1] + c * NS[1]]; };
    var cs = [NS[0] + Math.sin(ca) * (D.cuello + R * D.craneo[1] * 0.92), NS[1] - Math.cos(ca) * (D.cuello + R * D.craneo[1] * 0.92) + P.cabY];
    var hw = D.ancho * (D.hombros || 0.42), cw = D.ancho * 0.27, sh = enCol(0.86), lado = P.lado;
    return {
      pr: pr, sT: sT, cT: cT, hipY: hipY, T: T, NS: NS, ctl: ctl, top: top, ca: ca, enCol: enCol, cabS: cs, lado: lado, hw: hw, cw: cw, shS: sh, ah: ah,
      hip: pr(0, hipY, lado), cuello: pr(NS[0], NS[1], lado * 0.6), cabeza: pr(cs[0], cs[1], lado * 0.4), up: up,
      hombro: pr(sh[0], sh[1] - hw * Math.sin(P.hom), lado * 0.7 + hw), hombroFo: pr(sh[0], sh[1] + hw * Math.sin(P.hom), lado * 0.7 - hw),
    };
  };
  /** Brazo k (+1 frente, -1 fondo): [hombro, codo, muñeca] en local de pantalla + dirección final. FK 3D (ángulo + abducción) o IK a la mano. */
  MP._brazo = function (E, P, k) {
    var D = this.D, sT = E.sT, cT = E.cT, a0 = E.top, L1 = D.brazo[0], L2 = D.brazo[1];
    var root3 = [E.shS[0], E.shS[1] - k * E.hw * Math.sin(P.hom), E.lado * 0.7 + k * E.hw], o = [root3[0] * sT - root3[2] * cT, root3[1]], mano = k > 0 ? P.manoFr : P.manoFo;
    if (mano) {
      var d = Math.hypot(mano[0] - o[0], mano[1] - o[1]), st = d > (L1 + L2) ? Math.min(1.1, d / (L1 + L2)) : 1;            // estirar: la manguera se alarga un poco antes de quedarse corta
      var r = ik2(o, mano, L1 * st, L2 * st, -1); return { pts: [o, r.codo, r.fin], dir: Math.atan2(r.fin[1] - r.codo[1], r.fin[0] - r.codo[0]) };
    }
    var a = a0 + (k > 0 ? P.hFr : P.hFo), b = k > 0 ? P.abFr : P.abFo, c = k > 0 ? P.cFr : P.cFo, cb = k > 0 ? P.caFr : P.caFo;
    var d3 = function (an, bn) { return [Math.sin(an) * Math.cos(bn), Math.cos(an) * Math.cos(bn), Math.sin(bn) * k]; };
    var u1 = d3(a, b), u2 = d3(a + c, b + cb), e3 = [root3[0] + u1[0] * L1, root3[1] + u1[1] * L1, root3[2] + u1[2] * L1], w3 = [e3[0] + u2[0] * L2, e3[1] + u2[1] * L2, e3[2] + u2[2] * L2];
    var e = [e3[0] * sT - e3[2] * cT, e3[1]], w = [w3[0] * sT - w3[2] * cT, w3[1]];
    if (w[1] > -1) w[1] = -1;
    return { pts: [o, e, w], dir: Math.atan2(w[1] - e[1], w[0] - e[0]) };
  };
  /** Pierna k: IK sagital (rodilla adelante) y después proyección; devuelve también el tobillo sagital y el punto de apoyo. */
  MP._pierna = function (E, P, k) {
    var D = this.D, sT = E.sT, cT = E.cT, L1 = D.pierna[0], L2 = D.pierna[1], ah = E.ah;
    var hy = E.hipY - k * E.cw * Math.sin(P.cad), latH = E.lado + k * E.cw, latK = E.lado * 0.5 + k * E.cw * 0.96, latA = k * E.cw * 0.9;
    var oS = [0, hy], pie = k > 0 ? P.pieFr : P.pieFo, rod, tob;
    if (pie) { var r = ik2(oS, [pie[0], Math.min(0, pie[1]) - ah], L1, L2, 1); rod = r.codo; tob = r.fin; }
    else { var p = k > 0 ? P.pFr : P.pFo, rr = k > 0 ? P.rFr : P.rFo; rod = [Math.sin(p) * L1, hy + Math.cos(p) * L1]; tob = [rod[0] + Math.sin(p + rr) * L2, rod[1] + Math.cos(p + rr) * L2]; }
    if (tob[1] > -ah) tob[1] = -ah;
    var pr = function (q, lat) { return [q[0] * sT - lat * cT, q[1]]; };
    return { pts: [pr(oS, latH), pr(rod, latK), pr(tob, latA)], tobS: tob, apoyo: pr([tob[0], tob[1] + ah], latA), lat: latA };
  };

  // ------------------------------------------------------------------ formas (en unidades locales)
  /** Manguera: curva Catmull-Rom por los puntos, ancho que va de w0 a w1 (con un leve bulto al medio). */
  function manguera(pts, w0, w1, n, bulto) {
    n = n || 5; var C = [], i, j;
    for (i = 0; i < pts.length - 1; i++) for (j = 0; j < n; j++) {
      var u = j / n, p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      C.push([crom(p0[0], p1[0], p2[0], p3[0], u), crom(p0[1], p1[1], p2[1], p3[1], u)]);
    }
    C.push(pts[pts.length - 1]);
    var m = C.length, Lt = [], Rt = [];
    for (i = 0; i < m; i++) {
      var a = C[Math.max(0, i - 1)], b = C[Math.min(m - 1, i + 1)], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1, nx = -ty / l, ny = tx / l, t = i / (m - 1);
      var w = lerp(w0, w1, t) * (1 + (bulto || 0.06) * Math.sin(Math.PI * t)) / 2; Lt.push([C[i][0] + nx * w, C[i][1] + ny * w]); Rt.push([C[i][0] - nx * w, C[i][1] - ny * w]);
    }
    var fin = C[m - 1], fa = C[m - 2], ang = Math.atan2(fin[1] - fa[1], fin[0] - fa[0]), ini = C[0], ib = C[1], angI = Math.atan2(ini[1] - ib[1], ini[0] - ib[0]), out = Lt.slice();
    for (i = 1; i < 4; i++) { var q = ang + Math.PI / 2 - Math.PI * i / 4; out.push([fin[0] + Math.cos(q) * w1 / 2, fin[1] + Math.sin(q) * w1 / 2]); }
    for (i = Rt.length - 1; i >= 0; i--) out.push(Rt[i]);
    for (i = 1; i < 4; i++) { var q2 = angI + Math.PI / 2 - Math.PI * i / 4; out.push([ini[0] + Math.cos(q2) * w0 / 2, ini[1] + Math.sin(q2) * w0 / 2]); }
    return out;
  }
  function rayoElipse(e, ca, sa) {
    var r = -(e.r || 0), c = Math.cos(r), s = Math.sin(r), ox = -e.x * c + e.y * s, oy = -e.x * s - e.y * c, dx = ca * c - sa * s, dy = ca * s + sa * c;
    ox /= e.rx; oy /= e.ry; dx /= e.rx; dy /= e.ry;
    var A = dx * dx + dy * dy, B = 2 * (ox * dx + oy * dy), C = ox * ox + oy * oy - 1, disc = B * B - 4 * A * C;
    if (disc < 0) return 0; var t = (-B + Math.sqrt(disc)) / (2 * A); return t > 0 ? t : 0;
  }
  /** Unión polar de elipses alrededor del origen (cráneo + mandíbula + hocico + nariz…): contorno suave sin esquinas. */
  /** Contorno «esponjoso» (pelaje): elipse con n mechones redondeados de amplitud amp (0..0,3). */
  function esponja(cx, cy, rx, ry, n, amp, fase) { var P = [], m = n * 5; for (var i = 0; i < m; i++) { var a = i / m * TAU, r = 1 - amp + amp * Math.abs(Math.sin(n * a / 2 + (fase || 0))); P.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]); } return P; }
  function unionElipses(E, n) { var P = []; for (var i = 0; i < n; i++) { var a = i / n * TAU - Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a), r = 0; for (var j = 0; j < E.length; j++) { var t = rayoElipse(E[j], ca, sa); if (t > r) r = t; } P.push([ca * r, sa * r]); } return P; }
  /** Expande un contorno (px de pantalla) hacia afuera: más grueso abajo (peso) → silueta de grosor variable. */
  function expandir(Q, w) {
    var n = Q.length, area = 0, i; for (i = 0; i < n; i++) { var p = Q[i], q = Q[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
    var sg = area > 0 ? 1 : -1, out = new Array(n);
    for (i = 0; i < n; i++) {
      var a = Q[(i - 1 + n) % n], b = Q[(i + 1) % n], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1, nx = ty / l * sg, ny = -tx / l * sg;
      var k = w * (0.78 + 0.72 * Math.max(0, ny)); out[i] = [Q[i][0] + nx * k, Q[i][1] + ny * k];
    }
    return out;
  }
  /** Agrega al camino actual (sin beginPath) un contorno cerrado suave, como trazar(). */
  function caminoSuave(g, P) { var n = P.length; if (n < 3) return; g.moveTo((P[n - 1][0] + P[0][0]) / 2, (P[n - 1][1] + P[0][1]) / 2); for (var i = 0; i < n; i++) { var p = P[i], q = P[(i + 1) % n]; g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); } g.closePath(); }
  PK.rig = { manguera: manguera, unionElipses: unionElipses, expandir: expandir, perfilTorso: perfilTorso };
  var oscuro = function (c, k) { return /^#/.test(c) ? PK.tono(c, -(k === undefined ? 0.16 : k)) : c; };
  var claro = function (c, k) { return /^#/.test(c) ? PK.tono(c, k === undefined ? 0.25 : k) : c; };

  /** Parpadeo determinista: cobertura 0..1 del párpado (cierra en 2 cuadros, abre en 4); intervalos 2,4-4,6 s por personaje; a veces doble. */
  function parpadeo(t, clave) {
    var h = hash(clave), per = 2.4 + (h % 220) / 100, x = t + (h % 97) / 31, k = Math.floor(x / per), e = x - k * per, R = RNG("parp", clave, k), off = R.r(0, per * 0.35);
    var c = function (e2) { return e2 < 0 ? 0 : e2 < 0.06 ? e2 / 0.06 : e2 < 0.1 ? 1 : e2 < 0.24 ? 1 - (e2 - 0.1) / 0.14 : 0; };
    return Math.max(c(e - off), R.f() < 0.22 ? c(e - off - 0.32) : 0);
  }

  /** Dibuja el monito. Devuelve dónde quedaron sus partes (pantalla): {manoFrente, manoFondo, cabeza, pies:[frente, fondo], caja, agarrado}. */
  MP.dibujar = function () {
    if (this.estilo === "cartulina") return this._cartulina();
    var ctx = S.ctx, P = this.P, D = this.D, pal = this.pal, s = this.s, f = this.f, self = this, papel = this.estilo === "papel", cont = pal.contorno;
    var E = this._esq(P), sT = E.sT, cT = E.cT, R = D.cabeza, t = S.t;
    // ---- follow-through: re-evalúa la pose un poco antes (sin estado) y mide la velocidad de cadera y cabeza
    var muestra = function (d) { var h = self._hist(d), E2 = self._esq(h.P); return { cab: [E2.cabeza[0] - h.dx, E2.cabeza[1]], hip: [E2.hip[0] - h.dx, E2.hip[1]], P: h.P, top: E2.top }; };
    var h1 = muestra(0.05), h2 = muestra(0.11), h3 = muestra(0.2);
    var vel = function (a, b, dt) { return [(a[0] - b[0]) / dt, (a[1] - b[1]) / dt]; };
    var vCab = vel([E.cabeza[0], E.cabeza[1]], h1.cab, 0.05), vCabL = vel(h1.cab, h2.cab, 0.06), vCabL2 = vel(h2.cab, h3.cab, 0.09), vHip = vel(h1.hip, h2.hip, 0.06), vHip2 = vel(h2.hip, h3.hip, 0.09);
    var arrastre = function (v1, v2, k) { return clamp(-(v1[0] - 0.45 * v2[0]) * k, -0.9, 0.9); }, rebote = function (v1, v2, k) { return clamp((v1[1] - 0.45 * v2[1]) * k, -0.8, 0.8); };
    var cabLag = (h1.top - E.top) * 0.6, sqC = 1 + (h1.P.sq - 1) * 1.3;
    var items = [], add = function (it) { items.push(it); return it; };
    var forma = function (Pts, fill, o) { o = o || {}; return add({ P: Pts, fill: fill, sombra: o.sombra, borde: o.borde, key: o.key || "p" + items.length, fino: o.fino, alpha: o.alpha, luz: o.luz }); };
    var dib = function (fn) { return add({ fn: fn }); };
    var W = function (q) { return [self.x + f * s * q[0], self.y + s * q[1]]; };
    var lwO = Math.max(1.4, 1.1 * s), lwI = Math.max(0.8, 0.42 * s);

    // ---- piezas, de atrás hacia adelante
    var bFo = this._brazo(E, P, -1), bFr = this._brazo(E, P, 1), pFo = this._pierna(E, P, -1), pFr = this._pierna(E, P, 1);
    var tono = function (c, k) { return k < 0 ? oscuro(c, 0.12) : c; };
    // cola (detrás de todo): cadena con onda que se retrasa por segmento + arrastre de la cadera
    if (D.cola && D.colaTipo) {
      // colas de raza: rizo (pug: espiral apretada sobre el lomo) · esponjosa (samoyedo: plumero grueso que se enrosca sobre la espalda) · hoz (pastor: larga, peluda, caída)
      var cb = [-(D.ancho * 0.42 * sT), E.hipY - D.torso * 0.26], drc = arrastre(vHip, vHip2, 0.012), ptsR = [];
      if (D.colaTipo === "rizo") {
        for (var ri = 0; ri < 10; ri++) { var ar = -0.5 + ri * 0.66 + drc * 0.3, rr = 6.2 - ri * 0.42; ptsR.push([cb[0] - 3.2 * sT + Math.cos(ar) * rr * (0.4 + 0.6 * sT) * -1, cb[1] - 5 + Math.sin(ar) * rr]); }
        forma(manguera(ptsR, D.grosor * 0.5, D.grosor * 0.3, 3, 0.1), pal.cuerpo, { key: "cola", sombra: true });
      } else if (D.colaTipo === "esponjosa") {
        var acE = -2.0 + drc * 0.8, segsE = 6; ptsR = [cb];
        for (var ei = 1; ei <= segsE; ei++) { acE += 0.43 + Math.sin(t * TAU * 0.5 - ei * 0.5) * 0.05 * (ei / segsE); var pe = ptsR[ei - 1]; ptsR.push([pe[0] + Math.cos(acE) * 4.6 * (sT * 0.75 + 0.25), pe[1] + Math.sin(acE) * 4.6]); }
        forma(manguera(ptsR, D.grosor * 1.35, D.grosor * 1.0, 3, 0.3), pal.pelo, { key: "colaf", sombra: true });
        forma(manguera(ptsR, D.grosor * 1.0, D.grosor * 0.72, 3, 0.3), pal.cuerpo, { key: "cola", sombra: true });
      } else {
        var acH = -3.45 + drc * 0.6, segsH = 5; ptsR = [cb];
        for (var hi = 1; hi <= segsH; hi++) { acH -= 0.1 + Math.sin(t * TAU * 0.45 - hi * 0.6) * 0.04; var ph2 = ptsR[hi - 1]; ptsR.push([ph2[0] + Math.cos(acH) * 4.4 * (sT * 0.8 + 0.2), ph2[1] + Math.sin(acH) * 4.4]); }
        forma(manguera(ptsR, D.grosor * 1.3, D.grosor * 0.75, 3, 0.4), pal.cuerpo, { key: "cola", sombra: true });
        forma(manguera(ptsR.slice(-3), D.grosor * 0.7, D.grosor * 0.5, 3), pal.mascara || pal.pelo, { key: "colap" });
      }
    } else if (D.cola) {
      var perro = D.especie === "perro", base = [-(D.ancho * 0.45 * sT), E.hipY - (perro ? D.torso * 0.25 : 2)], ptsC = [base], ang0 = perro ? -2.2 : -2.5, dr = arrastre(vHip, vHip2, 0.012), segs = 5, lc = (perro ? 13 : 30) / segs;
      var ac = ang0 + dr;
      for (var ci = 1; ci <= segs; ci++) { var ph = perro ? Math.sin(t * TAU * 2.6 - ci * 0.6) * 0.35 : Math.sin(t * TAU * 0.55 - ci * 0.75) * 0.28; ac += (perro ? 0.12 : 0.32) + ph * (ci / segs) + dr * 0.15; var pc = ptsC[ci - 1]; ptsC.push([pc[0] + Math.cos(ac) * lc * (sT * 0.8 + 0.2), pc[1] + Math.sin(ac) * lc]); }
      forma(manguera(ptsC, D.grosor * (perro ? 0.85 : 0.75), D.grosor * (perro ? 0.45 : 0.5), 3, 0.1), pal.cuerpo, { key: "cola", sombra: true });
      if (!perro) forma(manguera(ptsC.slice(-2), D.grosor * 0.62, D.grosor * 0.5, 3), pal.extra || claro(pal.cuerpo), { key: "colap" });
    }
    // coleta (adulta): detrás de la cabeza y del torso alto, con resorte
    var hcS = E.cabS, cab3 = E.cabeza;
    if (D.pelo === "coleta") {
      var ra = [cab3[0] - R * 0.92 * sT, cab3[1] - R * (0.45 + 0.25 * cT)], lean2 = arrastre(vCabL, vCabL2, 0.02) + Math.sin(t * TAU * 0.4) * 0.05, rb = rebote(vCabL, vCabL2, 0.01);
      var pts2 = [ra], ang2 = Math.PI * (0.5 + 0.14 * sT) - lean2 * 1.2 + rb * 0.3;
      for (var q2 = 1; q2 <= 3; q2++) { ang2 += 0.12 - lean2 * 0.3 * q2; var pp = pts2[q2 - 1]; pts2.push([pp[0] + Math.cos(ang2) * R * 0.48, pp[1] + Math.sin(ang2) * R * 0.48]); }
      forma(manguera(pts2, R * (0.3 + 0.18 * sT), R * 0.16, 3, 0.45), pal.pelo, { key: "coleta", sombra: true });
    }
    // brazo y pierna del fondo
    var mano = function (b, k) { return this._mano(b, k, P, add, forma); }.bind(this);
    forma(manguera(bFo.pts, D.gBrazo[0], D.gBrazo[1], 5), tono(pal.manga || pal.cuerpo, -1), { key: "bFo", sombra: true });
    mano(bFo, -1);
    forma(manguera(pFo.pts, D.gPierna[0], D.gPierna[1], 5), tono(pal.pantalon, -1), { key: "pFo", sombra: true });
    this._pie(pFo, P.ptFo, -1, forma, dib);
    forma(manguera(pFr.pts, D.gPierna[0], D.gPierna[1], 5), pal.pantalon, { key: "pFr", sombra: true });
    this._pie(pFr, P.ptFr, 1, forma, dib);
    // torso alrededor de la columna (línea de acción)
    var torso = this._torso(E, P), Tp = torso.P;
    forma(Tp, pal.cuerpo, { key: "torso", sombra: true, luz: true });
    var clipT = function (fn) { return dib(function (g, M) { g.save(); M.trazo(Tp); g.clip(); fn(g, M); g.restore(); }); };
    // franja: todo lo que queda por debajo de la altura u de la columna (u 0 pelvis → 1 hombros), recortado al torso
    var franja = function (u, col, borde) { return clipT(function (g, M) { var a = E.enCol(u), b = E.enCol(u + 0.04), n2 = [-(b[1] - a[1]), b[0] - a[0]], l2 = Math.hypot(n2[0], n2[1]) || 1, big = D.ancho * 3; var Q = [[a[0] * sT + n2[0] / l2 * big, a[1] + n2[1] / l2 * big], [a[0] * sT - n2[0] / l2 * big, a[1] - n2[1] / l2 * big], [a[0] * sT - n2[0] / l2 * big + 0, a[1] + big], [a[0] * sT + n2[0] / l2 * big, a[1] + big]]; g.fillStyle = col; M.trazo(Q, true); g.fill(); if (borde) { g.strokeStyle = cont; g.lineWidth = lwI; M.trazo([Q[0], Q[1]], false); g.stroke(); } }); };
    var xCol = function (u) { return E.enCol(u)[0] * sT + torso.ext(u, 1) * 0.5 * sT; };
    if (D.ropa === "polera") franja(0.2, pal.pantalon, true);
    // ropa de la serie: la camisa cubre todo el torso y encima va la prenda
    if (D.ropa === "delantal" || D.ropa === "chaleco" || D.ropa === "traje") clipT(function (g, M) { g.fillStyle = pal.camisa; M.trazo(Tp, true); g.fill(); });
    if (D.ropa === "delantal" && pal.camisaCuadros) clipT(function (g, M) {      // camisa de cuadros: rejilla suave sobre la camisa
      g.strokeStyle = pal.camisaCuadros; g.lineWidth = lwI * 2.1; g.globalAlpha = 0.9;
      for (var qu = 0; qu < 9; qu++) { var cu = E.enCol(0.05 + qu * 0.12); M.trazo([[-D.ancho, cu[1]], [D.ancho, cu[1]]], false); g.stroke(); }
      for (var qv = -4; qv <= 4; qv++) { var c0 = E.enCol(0.02), c1 = E.enCol(1); M.trazo([[c0[0] * sT + qv * 4.2, c0[1]], [c1[0] * sT + qv * 4.2, c1[1]]], false); g.stroke(); }
      g.globalAlpha = 1;
    });
    if (D.ropa === "delantal") {
      franja(0.8, pal.ropa, true);
      clipT(function (g, M) { var c = E.enCol(0.44), x = xCol(0.44), w = D.ancho * (0.2 + 0.18 * cT); g.fillStyle = oscuro(pal.ropa, 0.14); g.strokeStyle = cont; g.lineWidth = lwI; M.trazo([[x - w, c[1] - 4.2], [x + w, c[1] - 4.2], [x + w, c[1] + 4.2], [x - w, c[1] + 4.2]], true); g.fill(); g.stroke(); var u = E.enCol(0.8), h = E.enCol(0.97); g.strokeStyle = oscuro(pal.ropa, 0.25); g.lineWidth = lwI * 1.6; [-1, 1].forEach(function (k) { M.trazo([[xCol(0.8) + k * D.ancho * 0.16 * cT, u[1]], [xCol(0.97) + k * D.ancho * 0.11 * cT, h[1]]], false); g.stroke(); }); });
    }
    if (D.gafete) clipT(function (g, M) {      // gafete genérico con «$» (sin escudo ni texto oficial)
      var c = E.enCol(0.58), x = xCol(0.58) + D.ancho * 0.2 * cT, wb = 3.6, hb = 4.4;
      g.fillStyle = pal.gafete; g.strokeStyle = cont; g.lineWidth = lwI; M.trazo([[x - wb, c[1] - hb], [x + wb, c[1] - hb], [x + wb, c[1] + hb], [x - wb, c[1] + hb]], true); g.fill(); g.stroke();
      var q = M.W([x, c[1] + 1.4]); g.fillStyle = "#14110f"; g.font = "800 " + Math.max(6, 7.4 * M.s) + "px Arial, sans-serif"; g.textAlign = "center"; g.fillText("$", q[0], q[1]); g.textAlign = "start";
    });
    if (D.ropa === "traje") clipT(function (g, M) {
      var cy = E.enCol(0.97)[1], cy2 = E.enCol(0.6)[1], x = xCol(0.8), w = D.ancho * (0.1 + 0.2 * cT);
      g.fillStyle = pal.camisaBlanca; M.trazo([[x - w, cy - 1], [x + w, cy - 1], [x, cy2]], true); g.fill(); g.strokeStyle = cont; g.lineWidth = lwI; g.stroke();
      g.fillStyle = pal.ropa; M.trazo([[x - 1.5, cy + 0.5], [x + 1.5, cy + 0.5], [x + 2.4, cy2 - 4], [x, cy2 - 0.5], [x - 2.4, cy2 - 4]], true); g.fill();
      g.strokeStyle = oscuro(pal.camisa, 0.5); g.lineWidth = lwI * 1.3; [-1, 1].forEach(function (k) { M.trazo([[x + k * w * 1.05, cy - 1], [x + k * w * 0.2, cy2 + 1]], false); g.stroke(); });
    });
    if (D.ropa === "chaleco") clipT(function (g, M) {      // chaleco naranja abierto sobre la polera celeste, con chapita de nombre
      g.fillStyle = pal.ropa; M.trazo(Tp, true); g.fill();
      var c1 = E.enCol(0.98), c2 = E.enCol(0.2), x1 = xCol(0.98), x2 = xCol(0.2), w = D.ancho * 0.2 * (0.25 + 0.75 * cT);
      g.fillStyle = pal.camisa; g.strokeStyle = oscuro(pal.ropa, 0.3); g.lineWidth = lwI * 1.2; M.trazo([[x1 - w * 1.2, c1[1] - 2], [x1 + w * 1.2, c1[1] - 2], [x2 + w * 0.7, c2[1]], [x2 - w * 0.7, c2[1]]], true); g.fill(); g.stroke();
      var c = E.enCol(0.72), x = xCol(0.72) + D.ancho * 0.2 * cT;
      g.fillStyle = "#fff"; g.strokeStyle = cont; g.lineWidth = lwI; M.trazo([[x - 3.2, c[1] - 1.6], [x + 3.2, c[1] - 1.6], [x + 3.2, c[1] + 1.6], [x - 3.2, c[1] + 1.6]], true); g.fill(); g.stroke();
      g.strokeStyle = "#5a6a78"; g.lineWidth = lwI * 0.9; M.trazo([[x - 2, c[1]], [x + 2, c[1]]], false); g.stroke();
    });
    if (D.panza) { var pz = E.enCol(0.4), lw2 = torso.lat(0.4); forma(elipse(pz[0] * sT + torso.ext(0.4, 1) * 0.42 * sT - E.lado * cT, pz[1], lw2 * (0.55 * cT + 0.32 * sT) + 1, D.torso * 0.3, 0, 24), D.especie === "oso" ? pal.piel : pal.extra || pal.piel, { key: "panza", fino: true }); }
    if (D.especie === "robot") clipT(function (g, M) { var c = E.enCol(0.55), pcx = c[0] * sT + torso.ext(0.55, 1) * 0.5 * sT; g.fillStyle = oscuro(pal.cuerpo, 0.3); M.circulo([pcx, c[1]], 4.2); g.fill(); g.globalAlpha = 0.55 + 0.45 * Math.sin(t * 5); g.fillStyle = pal.extra; M.circulo([pcx, c[1]], 2.6); g.fill(); g.globalAlpha = 1; });
    // bufanda / pañuelo: base en el cuello + puntas con resorte que se arrastran
    if (D.pelaje) { var rk = E.enCol(0.93); forma(esponja(rk[0] * sT, rk[1] + 1.5, D.ancho * (0.5 + 0.12 * cT) + 2, 7.5, 9, 0.2, t * 0.4), pal.cuerpo, { key: "pecho", sombra: true }); }
    if (D.ropa === "bufanda" || D.ropa === "panuelo" || D.panuelo) {
      var nk = E.enCol(0.97), nb = [nk[0] * sT, nk[1]], cc = pal.ropa || pal.extra, bw = D.ancho * 0.36;
      var dr2 = arrastre(vHip, vHip2, 0.02), rb2 = rebote(vHip, vHip2, 0.012), aP = Math.PI * 0.5 + dr2 * 1.1 + 0.22 * sT + Math.sin(t * TAU * 0.9) * 0.06;
      if (D.ropa === "bufanda") {
        var pts3 = [[nb[0] - bw * 0.5 * sT, nb[1] + 1]]; for (var q3 = 1; q3 <= 3; q3++) { var pq = pts3[q3 - 1], aq = aP + q3 * (0.05 + dr2 * 0.4) + rb2; pts3.push([pq[0] + Math.cos(aq) * 5.2, pq[1] + Math.sin(aq) * 5.2]); }
        forma(manguera(pts3, 4.4, 4, 3, 0), oscuro(cc, 0.08), { key: "bufp", sombra: true });
      } else {
        var tip = [nb[0] + 1.5 * sT - 2 * cT, nb[1] + 8 + rb2 * 3], ang4 = dr2 * 0.6;
        forma([[nb[0] - bw * sT * 0.5 - bw * cT * 0.6, nb[1] - 1], [nb[0] + bw * sT * 0.55 + bw * cT * 0.6, nb[1] - 1], [tip[0] + Math.sin(ang4) * 6, tip[1] + Math.cos(ang4) * 2]], cc, { key: "pan", sombra: true });
      }
      forma(elipse(nb[0], nb[1] - 0.5, bw * (0.55 * sT + 0.75 * cT) + 1.5, 3.2, 0, 20), cc, { key: "bufb", sombra: true });
    }
    // cuello
    if (D.cuello > 1) forma(manguera([[E.NS[0] * sT, E.NS[1] + 2], [cab3[0], cab3[1] + R * 0.6]], R * 0.42 + D.ancho * 0.08, R * 0.38, 2, 0), D.especie === "humano" ? oscuro(pal.piel, 0.08) : pal.cuerpo, { key: "cuello" });
    // cabeza (y orejas, pelo, antenas, cara)
    this._cabeza(E, P, { forma: forma, dib: dib, cabLag: cabLag, sqC: sqC, vCab: vCabL, vCab2: vCabL2, arrastre: arrastre, rebote: rebote, lwI: lwI, lwO: lwO });
    // brazo del frente encima de todo
    forma(manguera(bFr.pts, D.gBrazo[0], D.gBrazo[1], 5), pal.manga || pal.cuerpo, { key: "bFr", sombra: true });
    mano(bFr, 1);

    // ---- render: sombra en el suelo, silueta gruesa (plano), piezas con relleno + sombra propia + línea fina, detalles
    ctx.save();
    if (this.rot) { ctx.translate(this.x, this.y); ctx.rotate(this.rot); ctx.translate(-this.x, -this.y); }
    ctx.save(); ctx.fillStyle = "rgba(0,0,0,0.16)"; ctx.beginPath(); ctx.ellipse(this.x + f * s * (E.hip[0] * 0.5), this.y + 1.2 * s, D.ancho * 0.85 * s * clamp(1 + P.dy / 50, 0.45, 1.15), 3.4 * s, 0, 0, TAU); ctx.fill(); ctx.restore();
    var M = {
      W: W, s: s, f: f,
      trazo: function (Pts, cerrado) { trazar(Pts.map(W), cerrado !== false); },
      circulo: function (c, r) { var p = W(c); ctx.beginPath(); ctx.arc(p[0], p[1], r * s, 0, TAU); },
    };
    items.forEach(function (it) { if (it.P) it.Q = it.P.map(W); });
    if (!papel) { ctx.fillStyle = cont; items.forEach(function (it) { if (it.Q && it.borde !== false) { trazar(expandir(it.Q, it.fino ? lwO * 0.45 : lwO), true); ctx.fill(); } }); }
    var luz = [0.1 * f, -0.09];
    items.forEach(function (it) {
      if (it.fn) { ctx.save(); it.fn(ctx, M); ctx.restore(); return; }
      if (papel) { recorte(it.Q, it.fill, { key: self.clave + it.key, sb: 5, sy: 3, tear: 0.6, grain: 0.7 }); return; }
      ctx.save(); if (it.alpha !== undefined) ctx.globalAlpha = it.alpha;
      trazar(it.Q, true); ctx.fillStyle = it.fill; ctx.fill();
      if (it.sombra && /^#|^rgb/.test(it.fill)) {
        var bb = bbox(it.Q), w = bb.x1 - bb.x0, h = bb.y1 - bb.y0; ctx.clip(); ctx.fillStyle = oscuro(/^#/.test(it.fill) ? it.fill : "#888888", 0.17); ctx.globalAlpha = 0.85;
        ctx.beginPath(); ctx.rect(bb.x0 - 4, bb.y0 - 4, w + 8, h + 8); caminoSuave(ctx, it.Q.map(function (p) { return [p[0] + luz[0] * w, p[1] + luz[1] * h]; })); ctx.fill("evenodd");
        if (it.luz) { ctx.globalAlpha = 0.18; ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.ellipse(bb.x0 + w * (f > 0 ? 0.62 : 0.38), bb.y0 + h * 0.28, w * 0.16, h * 0.1, -0.5 * f, 0, TAU); ctx.fill(); }
      }
      ctx.restore();
      ctx.strokeStyle = cont; ctx.lineWidth = lwI; ctx.lineJoin = "round"; trazar(it.Q, true); ctx.stroke();
    });
    ctx.restore();
    var todos = []; items.forEach(function (it) { if (it.Q) for (var i = 0; i < it.Q.length; i += 3) todos.push(it.Q[i]); });
    var bb2 = bbox(todos.length ? todos : [[this.x, this.y]], lwO);
    return { manoFrente: W(bFr.pts[2]), manoFondo: W(bFo.pts[2]), cabeza: W(cab3), pies: [W(pFr.apoyo), W(pFo.apoyo)], caja: { x: bb2.x0, y: bb2.y0, w: bb2.x1 - bb2.x0, h: bb2.y1 - bb2.y0 }, agarrado: this._info.agarrado };
  };

  /** Torso: contorno alrededor de la columna bézier con el perfil de la forma; tapas redondeadas arriba y abajo. */
  MP._torso = function (E, P) {
    var D = this.D, sT = E.sT, cT = E.cT, hw = D.ancho / 2, br = 1 + clamp((P.sq - 1) * 2, -0.05, 0.05), tp = TAPAS[D.cuerpo] || TAPAS.frijol, n = 12, der = [], izq = [], k;
    var ancho = hw / Math.sqrt(P.sq);
    var lat = function (u) { var pf = perfilTorso(D.cuerpo, clamp(u), D.prof || 0.8), r = u > 0.55 ? 1 + (br - 1) * (u - 0.55) / 0.45 : 1; return pf[0] * ancho * r; };
    var ext = function (u, lado) { var pf = perfilTorso(D.cuerpo, clamp(u), D.prof || 0.8), a = lado > 0 ? pf[1] : pf[2]; return Math.hypot(a * sT, pf[0] * cT) * ancho; };
    var tan = function (u) { var a = E.enCol(Math.max(0, u - 0.02)), b = E.enCol(Math.min(1, u + 0.02)), tx = (b[0] - a[0]) * sT, ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1; return [tx / l, ty / l]; };
    for (k = 0; k <= n + 4; k++) {
      var u = -tp[0] + (1 + tp[0] + tp[1]) * k / (n + 4), uc = clamp(u), c = E.enCol(uc), tg = tan(uc), nx = -tg[1], ny = tg[0];
      var fall = u < 0 ? Math.sqrt(Math.max(0, 1 - (u / tp[0]) * (u / tp[0]))) : u > 1 ? Math.sqrt(Math.max(0, 1 - ((u - 1) / tp[1]) * ((u - 1) / tp[1]))) : 1;
      var ex = u < 0 ? u * D.torso * P.sq : u > 1 ? (u - 1) * D.torso * P.sq : 0, cx = c[0] * sT - E.lado * cT * (1 - uc * 0.4) + tg[0] * ex, cy = c[1] + tg[1] * ex;
      der.push([cx + nx * ext(uc, 1) * fall, cy + ny * ext(uc, 1) * fall]); izq.push([cx - nx * ext(uc, -1) * fall, cy - ny * ext(uc, -1) * fall]);
    }
    return { P: der.concat(izq.reverse()), lat: lat, ext: ext };
  };
  /** Mano: guante/mano/pata con pulgar según la forma (relajada, palma, puño, apunta). */
  MP._mano = function (b, k, P, add, forma) {
    var D = this.D, pal = this.pal, w = b.pts[2], a = b.dir, h = D.mano, tipo = D.tipoMano, fm = k > 0 ? P.formaFr : P.formaFo, c = Math.cos(a), sn = Math.sin(a);
    var col = tipo === "mano" ? pal.piel : tipo === "guante" ? "#fbf6ea" : tipo === "pata" ? (pal.extra && D.especie !== "oso" ? pal.extra : claro(pal.cuerpo, 0.18)) : pal.piel;
    if (k < 0) col = oscuro(col, 0.08);
    var L = function (x, y) { return [w[0] + x * c - y * sn, w[1] + x * sn + y * c]; }, ladoP = k > 0 ? -1 : -1;
    var palma = function (rx, ry, dedos) { var Pp = []; for (var i = 0; i < 22; i++) { var an = i / 22 * TAU, r = 1 + (dedos ? 0.13 * Math.max(0, Math.cos(an * 4)) * (Math.abs(Math.sin(an)) < 0.75 && Math.cos(an) > 0 ? 1 : 0) : 0); Pp.push(L(h * 0.72 + Math.cos(an) * rx * r, Math.sin(an) * ry * r)); } return Pp; };
    if (tipo === "guante") forma(elipse(L(h * 0.05, 0)[0], L(h * 0.05, 0)[1], h * 0.42, h * 0.62, a, 14), "#fbf6ea", { key: "puno" + k, fino: true });
    if (fm === "palma") {
      for (var d = -1.5; d <= 1.5; d += 1) { var ad = d * 0.32; forma(manguera([L(h * 0.8, d * h * 0.18), L(h * 0.8 + Math.cos(ad) * h * 0.95, d * h * 0.18 + Math.sin(ad) * h * 0.95)], h * 0.36, h * 0.32, 2, 0), col, { key: "dedo" + k + d }); }
      forma(palma(h * 0.72, h * 0.72, false), col, { key: "palma" + k, sombra: true });
      forma(manguera([L(h * 0.55, ladoP * h * 0.45), L(h * 0.95, ladoP * h * 1.15)], h * 0.42, h * 0.34, 2, 0), col, { key: "pulgar" + k });
    } else if (fm === "puno" || fm === "apunta") {
      forma(palma(h * 0.66, h * 0.7, false), col, { key: "puno" + k, sombra: true });
      if (fm === "apunta") forma(manguera([L(h * 1.05, ladoP * h * 0.25), L(h * 2.05, ladoP * h * 0.25)], h * 0.38, h * 0.32, 2, 0), col, { key: "indice" + k });
      forma(elipse(L(h * 0.95, ladoP * h * 0.48)[0], L(h * 0.95, ladoP * h * 0.48)[1], h * 0.32, h * 0.22, a + 0.4, 12), col, { key: "pulgar" + k, fino: true });
    } else {
      forma(palma(h * 0.85, h * 0.68, tipo !== "pata"), col, { key: "mano" + k, sombra: true });
      forma(elipse(L(h * 0.55, ladoP * h * 0.62)[0], L(h * 0.55, ladoP * h * 0.62)[1], h * 0.42, h * 0.24, a - 0.75 * ladoP, 12), col, { key: "pulgar" + k, fino: true });
    }
  };
  /** Pie con volumen (zapato con puntera, pata o bota), inclinado según el talón/punta; la suela nunca baja del suelo. */
  MP._pie = function (pl, pit, k, forma, dib) {
    var D = this.D, pal = this.pal, sT = Math.sin(this.th), a = pl.pts[2], Lf = D.pie[0], Hf = D.pie[1], kx = 0.5 + 0.5 * sT, tipo = D.tipoPie, ah = Hf * 0.45;
    var col = k < 0 ? oscuro(pal.zapato, 0.1) : pal.zapato, cp = Math.cos(-(pit || 0)), sp = Math.sin(-(pit || 0));
    var els = tipo === "pata" ? [{ x: Lf * 0.08, y: -Hf * 0.45, rx: Lf * 0.52, ry: Hf * 0.5 }, { x: Lf * 0.3, y: -Hf * 0.42, rx: Lf * 0.36, ry: Hf * 0.46 }]
      : tipo === "bota" ? [{ x: Lf * 0.05, y: -Hf * 0.55, rx: Lf * 0.42, ry: Hf * 0.6 }, { x: Lf * 0.36, y: -Hf * 0.38, rx: Lf * 0.3, ry: Hf * 0.4 }, { x: -Lf * 0.08, y: -Hf * 0.95, rx: Lf * 0.26, ry: Hf * 0.45 }]
        : [{ x: -Lf * 0.1, y: -Hf * 0.42, rx: Lf * 0.24, ry: Hf * 0.42 }, { x: Lf * 0.38, y: -Hf * 0.44, rx: Lf * 0.34, ry: Hf * 0.46 }, { x: Lf * 0.04, y: -Hf * 0.78, rx: Lf * 0.22, ry: Hf * 0.36 }];
    var cen = [Lf * 0.12, -Hf * 0.5], loc = els.map(function (e) { return { x: e.x - cen[0], y: e.y - cen[1], rx: e.rx, ry: e.ry }; });
    var U = unionElipses(loc, 30), piso = 0, Pp = U.map(function (p) {
      var x = (p[0] + cen[0]) * kx, y = p[1] + cen[1] + ah, rx = x * cp - y * sp, ry = x * sp + y * cp;            // gira sobre el tobillo
      return [a[0] + rx, Math.min(a[1] + ry, piso)];
    });
    forma(Pp, col, { key: "pie" + k, sombra: true });
    if (tipo === "zapato" || tipo === "bota") dib(function (g, M) { g.save(); M.trazo(Pp); g.clip(); g.fillStyle = claro(pal.zapato, 0.55); g.globalAlpha = 0.9; var y0 = Math.max.apply(null, Pp.map(function (p) { return p[1]; })); M.trazo([[a[0] - Lf, y0 - Hf * 0.2], [a[0] + Lf * 1.2, y0 - Hf * 0.2], [a[0] + Lf * 1.2, y0 + 2], [a[0] - Lf, y0 + 2]]); g.fill(); g.restore(); });
    if (tipo === "pata") dib(function (g, M) { g.strokeStyle = pal.contorno; g.lineWidth = Math.max(0.8, 0.35 * M.s); g.lineCap = "round"; for (var i = 0; i < 2; i++) { var x = a[0] + (Lf * (0.3 + i * 0.16)) * kx, y = Math.min(0, a[1] + ah) - Hf * 0.05; var p0 = M.W([x, y - Hf * 0.32]), p1 = M.W([x, y]); g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.stroke(); } });
  };

  /** Cabeza construida: cráneo + mandíbula/hocico/nariz (unión), orejas, pelo, antenas y la cara proyectada en la esfera según la vista. */
  MP._cabeza = function (E, P, H) {
    var D = this.D, pal = this.pal, s = this.s, f = this.f, self = this, th = this.th, sT = E.sT, cT = E.cT, R = D.cabeza, c = E.cabeza, t = S.t, esp = D.especie, cara = D.cara;
    var sq = clamp(H.sqC, 0.8, 1.25), kx = D.craneo[0] / Math.sqrt(sq), ky = D.craneo[1] * sq, roll = (E.ca + H.cabLag) * sT + (P.cabLat || 0);
    var cr = Math.cos(roll), sr = Math.sin(roll);
    var Hl = function (x, y) { return [c[0] + x * cr - y * sr, c[1] + x * sr + y * cr]; };                     // cabeza-local (u) → local de pantalla
    var Hp = function (x, y) { var q = Hl(x, y); return [self.x + f * s * q[0], self.y + s * q[1]]; };
    var esf = function (az, y) { return [R * kx * Math.sin(az) * Math.sqrt(Math.max(0, 1 - y * y)), R * ky * y]; };    // punto de la esfera de la cabeza
    var forma = H.forma, dib = H.dib, piel = esp === "humano" ? pal.piel : esp === "robot" ? pal.piel : pal.cuerpo, cont = pal.contorno;
    var mapE = function (Pts) { return Pts.map(function (p) { return Hl(p[0], p[1]); }); };
    // ---- orejas (las de atrás antes del cráneo) con follow-through
    var drag = H.arrastre(H.vCab, H.vCab2, 0.012), bote = H.rebote(H.vCab, H.vCab2, 0.01);
    var orejas = [];
    if (D.orejas) [1, -1].forEach(function (k) {
      var tipo = D.orejas, OZ = { humano: [1.5, 0.08, 0.3], perro: [1.25, -0.55, 0.1], oso: [0.75, -0.72, 0.55], gato: [0.62, -0.66, 0.55], pug: [1.2, -0.7, 0.2], samoyedo: [0.62, -0.74, 0.55], pastor: [0.55, -0.76, 0.5] }[tipo] || [0.62, -0.66, 0.55], az = th - k * OZ[0], fz = Math.cos(az), y = OZ[1];
      var p = esf(az, y), delante = fz > OZ[2];
      orejas.push({ k: k, tipo: tipo, p: p, fz: fz, delante: delante, az: az });
    });
    var oreja = function (o) {
      var p = o.p, k = o.k, cl = o.fz < 0 ? oscuro(piel, 0.1) : piel;
      if (o.tipo === "gato") {
        var tilt = drag * 0.5 + bote * 0.3 + (o.fz < 0 ? 0.1 : 0) * k, w = R * 0.42, hgt = R * 0.72, bx = p[0], by = p[1] + R * 0.15, ang = -0.18 * Math.sin(o.az) + tilt, ca2 = Math.cos(ang), sa2 = Math.sin(ang);
        var tri = [[-w * (0.45 + 0.4 * Math.abs(Math.cos(o.az))), 0], [-w * 0.05, -hgt], [w * 0.1, -hgt * 0.95], [w * (0.45 + 0.4 * Math.abs(Math.cos(o.az))), 0]].map(function (q) { return [bx + q[0] * ca2 - q[1] * sa2, by + q[0] * sa2 + q[1] * ca2]; });
        forma(mapE(tri), cl, { key: "oreja" + k, sombra: true });
        if (o.fz > -0.2) forma(mapE(tri.map(function (q) { return [bx + (q[0] - bx) * 0.55, by + (q[1] - by) * 0.62 - R * 0.04]; })), "#f3a3bf", { key: "orejai" + k, fino: true });
      } else if (o.tipo === "perro") {
        var sw = drag * 1.4 + bote * 0.8 + Math.sin(t * TAU * 0.7 + k) * 0.05, ax = p[0], ay = p[1], pts = [[ax, ay], [ax - k * 0 + Math.sin(sw) * R * 0.45 - R * 0.12 * Math.sin(o.az), ay + Math.cos(sw) * R * 0.55], [ax + Math.sin(sw * 1.4) * R * 0.85 - R * 0.18 * Math.sin(o.az), ay + Math.cos(sw * 1.4) * R * 1.05]];
        forma(mapE(manguera(pts, R * 0.5, R * 0.42, 3, 0.4)), o.fz < 0 ? oscuro(pal.pelo, 0.08) : pal.pelo, { key: "oreja" + k, sombra: true });
      } else if (o.tipo === "pug") {
        // oreja de «rosa»: pequeña, caída y doblada hacia adelante, oscura como la máscara
        var swP = drag * 1.0 + bote * 0.6 + Math.sin(t * TAU * 0.6 + k) * 0.03, wP = R * (0.24 + 0.08 * Math.abs(o.fz)), ax2 = p[0], ay2 = p[1];
        var tipP = [ax2 - Math.sin(o.az) * R * 0.16 + Math.sin(swP) * R * 0.2, ay2 + R * 0.62 * Math.cos(swP)];
        var rosa = [[ax2 - wP, ay2 - R * 0.12], [ax2 + wP, ay2 - R * 0.12], [ax2 + wP * 0.9, ay2 + R * 0.2], tipP, [ax2 - wP * 0.9, ay2 + R * 0.2]];
        forma(mapE(rosa), o.fz < 0 ? oscuro(pal.pelo, 0.12) : pal.pelo, { key: "oreja" + k, sombra: true });
        forma(mapE([[ax2 - wP * 0.55, ay2 - R * 0.06], [ax2 + wP * 0.6, ay2 - R * 0.04], [ax2 + Math.sin(swP) * R * 0.1, ay2 + R * 0.24]]), claro(pal.pelo, 0.18), { key: "orejai" + k, fino: true });
      } else if (o.tipo === "samoyedo" || o.tipo === "pastor") {
        // paradas: samoyedo = triángulo corto de puntas redondas, rosado por dentro; pastor = grande, alta y puntuda con el interior de la máscara
        var al = o.tipo === "pastor", tiltE = drag * 0.4 + bote * 0.25, wE = R * (al ? 0.5 : 0.42) * (0.55 + 0.45 * Math.abs(Math.cos(o.az))), hE = R * (al ? 1.12 * (D.orejaAlto || 1) : 0.62), bx2 = p[0], by2 = p[1] + R * 0.2, an2 = -0.16 * Math.sin(o.az) + tiltE, c3 = Math.cos(an2), s3 = Math.sin(an2);
        var cuerpoE = al ? [[-wE * 0.62, 0], [-wE * 0.4, -hE * 0.55], [-wE * 0.02, -hE], [wE * 0.42, -hE * 0.55], [wE * 0.62, 0]] : [[-wE * 0.62, 0], [-wE * 0.5, -hE * 0.6], [-wE * 0.15, -hE * 0.95], [wE * 0.25, -hE * 0.88], [wE * 0.55, -hE * 0.45], [wE * 0.62, 0]];
        var giro = function (Q, kk) { return Q.map(function (q) { return [bx2 + q[0] * kk * c3 - q[1] * kk * s3, by2 + q[0] * kk * s3 + q[1] * kk * c3]; }); };
        forma(mapE(giro(cuerpoE, 1)), cl, { key: "oreja" + k, sombra: true });
        if (o.fz > -0.2) forma(mapE(giro(cuerpoE, 0.56).map(function (q) { return [q[0], q[1] + R * 0.1]; })), al ? pal.mascara : "#f3b7c2", { key: "orejai" + k, fino: true });
      } else if (o.tipo === "oso") {
        forma(mapE(elipse(p[0], p[1], R * 0.33 * (0.6 + 0.4 * Math.abs(o.fz)), R * 0.32, 0, 18)), cl, { key: "oreja" + k, sombra: true });
        forma(mapE(elipse(p[0] + 0.3 * Math.sin(o.az), p[1] + 0.5, R * 0.17 * Math.abs(o.fz) + 0.5, R * 0.17, 0, 14)), pal.piel, { key: "orejai" + k, fino: true });
      } else {
        forma(mapE(elipse(p[0], p[1], R * 0.13 * (0.5 + Math.abs(o.fz)), R * 0.22, 0, 14)), oscuro(piel, 0.04), { key: "oreja" + k, sombra: true });
      }
    };
    orejas.forEach(function (o) { if (!o.delante) oreja(o); });
    // ---- antenas (robot: una con resorte; criatura: dos tentáculos)
    var antena = function (az, largo, k, bola) {
      var b0 = esf(az, -0.92), sw = drag * 1.2 + bote * 0.9 + Math.sin(t * TAU * 1.3 + k * 2) * 0.12, pts = [[b0[0], b0[1]]];
      for (var i = 1; i <= 3; i++) { var an = -Math.PI / 2 + Math.sin(az) * 0.4 + sw * i / 3 * 1.2; pts.push([pts[i - 1][0] + Math.cos(an) * largo / 3, pts[i - 1][1] + Math.sin(an) * largo / 3]); }
      forma(mapE(manguera(pts, R * 0.12, R * 0.08, 3, 0)), D.especie === "robot" ? cont : pal.pelo, { key: "ant" + k, fino: true });
      var tp = pts[3]; forma(mapE(elipse(tp[0], tp[1], R * bola, R * bola, 0, 14)), D.especie === "robot" ? pal.pelo : pal.extra, { key: "antb" + k, sombra: true });
    };
    if (D.antena) antena(th * 0.25, R * 0.75, 0, 0.17);
    if (D.antenas) { antena(th - 0.55, R * 0.7, 1, 0.15); antena(th + 0.55, R * 0.6, 2, 0.13); }
    // ---- cráneo + mandíbula / hocico (unión de elipses en cabeza-local)
    var hs = function (x) { return x * sT; }, cab;
    var mx = R * 0.8 * sT, elips = [{ x: 0, y: 0, rx: R * kx, ry: R * ky }];
    if (cara === "nino") elips.push({ x: hs(R * 0.12), y: R * 0.34 * ky, rx: R * 0.8 * kx, ry: R * 0.64 * ky });
    else if (cara === "adulto") { elips.push({ x: hs(R * 0.2), y: R * 0.5 * ky, rx: R * 0.7 * kx, ry: R * 0.7 * ky }); elips.push({ x: hs(R * 0.48), y: R * 0.95 * ky, rx: R * 0.28, ry: R * 0.2 }); elips.push({ x: hs(R * 0.98), y: R * 0.22 * ky, rx: R * 0.14 * sT + 0.01, ry: R * 0.14 }); }
    else if (cara === "gato") { [-1, 1].forEach(function (k) { elips.push({ x: -k * R * 0.62 * cT + hs(R * 0.12), y: R * 0.3 * ky, rx: R * 0.42, ry: R * 0.36 }); }); elips.push({ x: hs(R * 0.6), y: R * 0.36 * ky, rx: R * (0.3 + 0.1 * sT), ry: R * 0.26 }); }
    else if (cara === "perro") elips.push({ x: hs(R * 0.78), y: R * 0.36 * ky, rx: R * (0.38 + 0.42 * sT), ry: R * 0.32 });
    else if (cara === "pug") {
      [-1, 1].forEach(function (k) { elips.push({ x: -k * R * 0.55 * cT + hs(R * 0.16), y: R * 0.38 * ky, rx: R * 0.46, ry: R * 0.42 }); });
      elips.push({ x: hs(R * 0.62), y: R * 0.42 * ky, rx: R * (0.42 + 0.1 * sT), ry: R * 0.34 });
      if (D.papada) elips.push({ x: hs(R * 0.3), y: R * 1.12 * ky, rx: R * (0.74 - 0.12 * sT), ry: R * 0.42 });
    }
    else if (cara === "samoyedo") { [-1, 1].forEach(function (k) { elips.push({ x: -k * R * 0.7 * cT + hs(R * 0.1), y: R * 0.32 * ky, rx: R * 0.42, ry: R * 0.42 }); }); elips.push({ x: hs(R * 0.7), y: R * 0.4 * ky, rx: R * (0.26 + 0.26 * sT), ry: R * 0.22 }); }
    else if (cara === "pastor") { elips.push({ x: hs(R * 0.5), y: R * 0.3 * ky, rx: R * (0.5 + 0.1 * sT), ry: R * 0.4 }); elips.push({ x: hs(R * 1.0), y: R * 0.38 * ky, rx: R * (0.3 + 0.7 * sT), ry: R * 0.27 }); }
    else if (cara === "oso") elips.push({ x: hs(R * 0.62), y: R * 0.4 * ky, rx: R * (0.4 + 0.2 * sT), ry: R * 0.32 });
    else if (cara === "criatura") elips.push({ x: hs(R * 0.1), y: R * 0.32 * ky, rx: R * 0.98 * kx, ry: R * 0.6 * ky });
    if (cara === "robot") { cab = []; for (var i = 0; i < 40; i++) { var an = i / 40 * TAU, co = Math.cos(an), si = Math.sin(an); cab.push([R * kx * (co < 0 ? -1 : 1) * Math.pow(Math.abs(co), 0.55), R * ky * (si < 0 ? -1 : 1) * Math.pow(Math.abs(si), 0.55)]); } }
    else cab = unionElipses(elips, 52);
    if (D.pelaje) forma(mapE(esponja(hs(R * 0.05), R * 0.18 * ky, R * kx * 1.17 + (cara === "samoyedo" ? R * 0.18 * cT : 0), R * ky * 1.14, 13, 0.1, t * 0.5)), pal.cuerpo, { key: "ruff", sombra: true });
    forma(mapE(cab), piel, { key: "craneo", sombra: true, luz: true });
    var hocico = cara === "perro" || cara === "oso" || cara === "gato" || cara === "pug" || cara === "samoyedo" || cara === "pastor" ? elips[cara === "pug" && D.papada ? elips.length - 2 : elips.length - 1] : null;
    if (hocico && cara !== "gato") forma(mapE(elipse(hocico.x + hs(R * 0.05) + (cara === "pastor" ? hocico.rx * 0.12 * sT : 0), hocico.y + R * (cara === "pastor" ? 0.08 : 0.04), hocico.rx * (cara === "pastor" ? 0.72 : cara === "pug" ? 0.95 : 0.9), hocico.ry * (cara === "pastor" ? 0.62 : 0.92), 0, 26)), cara === "oso" ? pal.piel : cara === "pug" || cara === "pastor" ? pal.mascara : pal.extra, { key: "hocico", fino: true });
    if (cara === "pug") dib(function (g) {      // máscara oscura alrededor de los ojos y arrugas de la frente y del hocico
      g.save(); g.strokeStyle = oscuro(pal.cuerpo, 0.4); g.lineCap = "round"; g.lineWidth = lwI * 1.25;
      for (var wi = 0; wi < 3; wi++) { var ya = -0.66 + wi * 0.1, a1 = Hp(esf(th - 0.42 + 0.0, ya)[0], esf(th, ya)[1]), a2 = Hp(esf(th + 0.42, ya)[0], esf(th, ya)[1] ), mid = Hp(esf(th, ya - 0.05)[0], esf(th, ya - 0.07)[1]); if (cT > 0.25) { g.beginPath(); g.moveTo(a1[0], a1[1]); g.quadraticCurveTo(mid[0], mid[1] - R * s * 0.06, a2[0], a2[1]); g.stroke(); } }
      [1, -1].forEach(function (k) { var az = th - k * 0.42; if (Math.cos(az) < 0.2) return; var q0 = Hp(esf(az, 0.2)[0], esf(az, 0.2)[1]), q1 = Hp(esf(th - k * 0.22, 0.52)[0], esf(th, 0.52)[1]); g.beginPath(); g.moveTo(q0[0], q0[1]); g.quadraticCurveTo(q0[0] + k * f * R * s * 0.06, (q0[1] + q1[1]) / 2, q1[0], q1[1]); g.stroke(); });
      if (D.papada && cT > 0.15) { var j0 = Hp(hs(R * 0.1) - R * 0.62 * cT, R * ky * 1.0), j1 = Hp(hs(R * 0.1) + R * 0.62 * cT, R * ky * 1.0), jm = Hp(hs(R * 0.3), R * ky * 1.2); g.beginPath(); g.moveTo(j0[0], j0[1]); g.quadraticCurveTo(jm[0], jm[1] + R * s * 0.1, j1[0], j1[1]); g.stroke(); }      // pliegue de la papada
      g.restore();
    });
    if (cara === "gato") forma(mapE(elipse(hs(R * 0.55), R * 0.4 * ky, R * (0.32 + 0.08 * sT), R * 0.24, 0, 24)), pal.extra, { key: "hocico", fino: true });
    if (cara === "robot") { var pw = R * kx * (0.62 + 0.25 * cT), pcx = hs(R * 0.34); forma(mapE(rrect(pcx - pw, -R * ky * 0.6, pw * 2, R * ky * 1.18, R * 0.38)), "#1b2a35", { key: "pantalla", fino: true }); }
    // ---- pelo (delante del cráneo)
    if (D.pelo === "nino" || D.pelo === "coleta") {
      var aF = lerp(0.3, -0.55, sT) - Math.PI * 0 , aB = lerp(-Math.PI - 0.3, -Math.PI - 0.85, sT), out = [], nO = 16, gr = 1.08;
      for (var j = 0; j <= nO; j++) { var aa = lerp(aF, aB, j / nO), mech = D.pelo === "nino" ? 1 + 0.06 * Math.abs(Math.sin(j / nO * Math.PI * 5.5)) : 1; out.push([Math.cos(aa) * R * kx * gr * mech, Math.sin(aa) * R * ky * gr * mech]); }
      var m1 = [lerp(-R * 0.6, -R * 0.42, sT), lerp(-R * 0.3, R * 0.02, sT)], m2 = [lerp(R * 0.6, R * 0.42, sT), lerp(-R * 0.3, -R * 0.48, sT)];
      var fr = [], nF = D.pelo === "nino" ? 7 : 5, pa = out[nO], pb = out[0];
      for (var q = 1; q < nF; q++) {
        var u = q / nF, A = u < 0.5 ? [lerp(pa[0], m1[0], u * 2), lerp(pa[1], m1[1], u * 2)] : u < 0.75 ? [lerp(m1[0], m2[0], (u - 0.5) * 4), lerp(m1[1], m2[1], (u - 0.5) * 4)] : [lerp(m2[0], pb[0], (u - 0.75) * 4), lerp(m2[1], pb[1], (u - 0.75) * 4)];
        fr.push(D.pelo === "nino" && q % 2 === 0 ? [A[0] * 0.92, A[1] + R * 0.13] : A);
      }
      forma(mapE(out.concat(fr)), pal.pelo, { key: "pelo", sombra: true });
      if (D.pelo === "nino") { var dr = drag * 1.1 + bote * 0.7, b1 = esf(th * 0.2 - 0.25, -0.98), tuft = [[b1[0] - R * 0.12, b1[1] + R * 0.05], [b1[0] + Math.sin(-0.4 + dr) * R * 0.36, b1[1] - Math.cos(-0.4 + dr) * R * 0.36], [b1[0] + R * 0.16, b1[1] + R * 0.06]]; forma(mapE(tuft), pal.pelo, { key: "mechon", sombra: true }); }
      else { var mo = esf(th * 0 - Math.PI * 0.62, -0.62); forma(mapE(elipse(mo[0] - R * 0.08 * sT, mo[1], R * 0.13, R * 0.13, 0, 12)), pal.extra, { key: "colet", fino: true }); }
    }
    orejas.forEach(function (o) { if (o.delante) oreja(o); });
    if (D.lapiz) orejas.forEach(function (o) {      // lápiz amarillo tras la oreja (la de ese lado, si se ve)
      if (o.k !== 1 || o.fz < 0.05) return; var q = o.p, ln = R * 0.62, a = -0.28 + drag * 0.3, ca4 = Math.cos(a), sa4 = Math.sin(a), wq = R * 0.07;
      var b0 = [q[0] - R * 0.2, q[1] + R * 0.22], b1 = [b0[0] + ca4 * ln, b0[1] + sa4 * ln], nx = -sa4 * wq, ny = ca4 * wq;
      forma(mapE([[b0[0] + nx, b0[1] + ny], [b1[0] + nx, b1[1] + ny], [b1[0] - nx, b1[1] - ny], [b0[0] - nx, b0[1] - ny]]), pal.lapiz, { key: "lapiz", fino: true });
      forma(mapE([[b1[0] + nx, b1[1] + ny], [b1[0] + ca4 * R * 0.2, b1[1] + sa4 * R * 0.2], [b1[0] - nx, b1[1] - ny]]), "#e9c9a4", { key: "lapizp", fino: true });
    });
    // ---- cara (encima): ojos, cejas, mejillas, nariz, boca
    var ex = EXPR[P.expr || "neutral"] || EXPR.neutral, O = D.ojos, lwI = H.lwI, lwO = H.lwO, cerr = this.parp ? parpadeo(t, this.clave) : 0;
    var mirada = P.ojos === "arriba" ? [0.15, -0.8] : P.ojos === "abajo" ? [0.1, 0.7] : P.ojos === "lado" ? [0.85, 0] : Array.isArray(P.ojos) ? P.ojos : [0.3 * sT, 0];
    if (P.ojos === undefined && this._miraA) { var lm = this.aLocal(this._miraA), mdx = lm[0], mdy = lm[1] + 85, mn = Math.sqrt(mdx * mdx + mdy * mdy) || 1; mirada = [clamp(0.2 + 0.65 * mdx / mn, -0.9, 0.9), clamp(0.8 * mdy / mn, -0.8, 0.8)]; }       // ojos hacia el punto de .mira([x, y]) (la cabeza va a ~85 u sobre los pies)
    var ins = function (k) { return k > 0 ? 1 : -1; };
    dib(function (g) {
      var ojoW = function (k) { return O.w * R * s; }, ojoH = O.h * R * s;
      [1, -1].forEach(function (k) {
        var az = th - k * O.az, fz = Math.cos(az); if (fz < 0.1) return;
        var p = esf(az, O.y), e = Hp(p[0], p[1]), ew = ojoW(k) * Math.pow(fz, 0.65) * (O.tipo === "pantalla" ? 1 : 1), eh = ojoH, rot = roll * f, inn = ins(k) * f;
        g.save(); g.translate(e[0], e[1]); g.rotate(rot);
        var lid = clamp(Math.max(ex.lid || 0, cerr)), feliz = ex.arcos, guino = ex.guino && k > 0, apret = ex.apretados;
        g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = cont;
        if (feliz || guino) { g.lineWidth = lwO * 0.85; g.beginPath(); g.moveTo(-ew, eh * 0.2); g.quadraticCurveTo(0, -eh * 1.15, ew, eh * 0.2); g.stroke(); g.restore(); return; }
        if (apret) { g.lineWidth = lwO * 0.8; g.beginPath(); g.moveTo(-ew * inn, -eh * 0.6); g.lineTo(ew * inn * 0.9, 0); g.lineTo(-ew * inn, eh * 0.6); g.stroke(); g.restore(); return; }
        if (lid > 0.96) { g.lineWidth = lwO * 0.8; g.beginPath(); g.moveTo(-ew, 0); g.quadraticCurveTo(0, eh * 0.5, ew, 0); g.stroke(); g.restore(); return; }
        var pant = O.tipo === "pantalla", punto = O.tipo === "punto";
        if (punto) {
          var gy = (1 - lid * 0.8); g.fillStyle = cont; g.beginPath(); g.ellipse(mirada[0] * ew * 0.25, mirada[1] * eh * 0.2, ew * 0.85, eh * gy, 0, 0, TAU); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.arc(-ew * 0.25 + mirada[0] * ew * 0.2, -eh * 0.35, ew * 0.3, 0, TAU); g.fill(); g.restore(); return;
        }
        g.beginPath(); if (pant) { if (g.roundRect) g.roundRect(-ew, -eh, ew * 2, eh * 2, ew * 0.5); else g.rect(-ew, -eh, ew * 2, eh * 2); } else g.ellipse(0, 0, ew, eh, 0, 0, TAU);
        g.fillStyle = pant ? pal.ojo : "#ffffff"; if (pant) { g.shadowColor = pal.ojo; g.shadowBlur = 8 * s / 4; } g.fill(); g.shadowBlur = 0; g.save(); g.clip();
        if (!pant) {
          var ir = Math.min(ew * 1.15, eh) * (O.tipo === "perro" ? 0.86 : O.tipo === "almendra" ? 0.78 : 0.66) * (ex.pup || 1) * (O.tipo === "perro" || O.tipo === "almendra" ? 1 : 1), ix = clamp(mirada[0] * f, -1, 1) * (ew - ir * 0.7) * 0.75, iy = mirada[1] * (eh - ir) * 0.6;
          g.fillStyle = pal.ojo; g.beginPath(); g.ellipse(ix, iy, ir * Math.max(0.55, fz), ir, 0, 0, TAU); g.fill();
          g.fillStyle = "#14100e"; g.beginPath(); g.ellipse(ix, iy, ir * (O.tipo === "gato" ? 0.22 : 0.55) * Math.max(0.55, fz), ir * (O.tipo === "gato" ? 0.85 : 0.58), 0, 0, TAU); g.fill();
          g.fillStyle = "#ffffff"; g.beginPath(); g.arc(ix - ir * 0.32 * f, iy - ir * 0.36, ir * 0.3, 0, TAU); g.fill(); g.beginPath(); g.arc(ix + ir * 0.3 * f, iy + ir * 0.32, ir * 0.12, 0, TAU); g.fill();
        } else { g.fillStyle = "#fff6c8"; g.globalAlpha = 0.6; g.beginPath(); g.arc(-ew * 0.3, -eh * 0.4, ew * 0.25, 0, TAU); g.fill(); g.globalAlpha = 1; }
        // párpados: superior (expresión + parpadeo, inclinado) e inferior (sonrisa)
        var tilt = (ex.tilt || 0) * inn, yl = -eh + 2 * eh * lid, lidC = pant ? "#1b2a35" : piel;
        if (lid > 0.01 || tilt) { g.fillStyle = lidC; g.beginPath(); g.moveTo(-ew - 2, -eh - 2); g.lineTo(ew + 2, -eh - 2); g.lineTo(ew + 2, yl + tilt * eh * 0.9); g.quadraticCurveTo(0, yl + eh * 0.15, -ew - 2, yl - tilt * eh * 0.9); g.closePath(); g.fill(); }
        if (ex.inf) { g.fillStyle = lidC; g.beginPath(); g.moveTo(-ew - 2, eh + 2); g.lineTo(ew + 2, eh + 2); g.lineTo(ew + 2, eh - 2 * eh * ex.inf); g.quadraticCurveTo(0, eh - 2 * eh * ex.inf * 1.6, -ew - 2, eh - 2 * eh * ex.inf); g.closePath(); g.fill(); }
        g.restore();
        g.lineWidth = lwI; g.beginPath(); if (pant) { if (g.roundRect) g.roundRect(-ew, -eh, ew * 2, eh * 2, ew * 0.5); else g.rect(-ew, -eh, ew * 2, eh * 2); } else g.ellipse(0, 0, ew, eh, 0, 0, TAU); g.stroke();
        if (!pant) { g.lineWidth = lwO * 0.75; g.beginPath(); if (lid > 0.05 || tilt) { g.moveTo(-ew, yl - tilt * eh * 0.9); g.quadraticCurveTo(0, yl + eh * 0.15, ew, yl + tilt * eh * 0.9); } else g.ellipse(0, 0, ew, eh, 0, Math.PI * 1.08, Math.PI * 1.92); g.stroke(); }
        g.restore();
      });
    });
    // cejas
    if (D.especie !== "robot" || true) dib(function (g) {
      [1, -1].forEach(function (k) {
        var az = th - k * O.az, fz = Math.cos(az); if (fz < 0.15) return;
        var p = esf(az, O.y), cj = ex.ceja, alto = cj[0] + (ex.asim && k > 0 ? ex.asim : 0), inn = ins(k), ew = O.w * R * Math.pow(fz, 0.65) * 1.05;
        var y0 = p[1] - O.h * R - R * 0.12 - alto * R * 0.14, xi = p[0] + inn * ew * 0.9, xo = p[0] - inn * ew * 1.05, yi = y0 - cj[1] * R * 0.12, yo = y0 + cj[1] * R * 0.04;
        var a = Hp(xo, yo), b = Hp(xi, yi), m = Hp(p[0], y0 - cj[2] * R * 0.12);
        g.strokeStyle = D.especie === "humano" ? pal.pelo : D.especie === "robot" ? pal.ojo : oscuro(pal.cuerpo, 0.45); g.lineCap = "round"; g.lineWidth = Math.max(1.2, R * s * (D.especie === "humano" ? 0.075 : 0.06));
        g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2, b[0], b[1]); g.stroke();
      });
    });
    if (D.lentes) dib(function (g) {      // lentes oscuros (fiscalizador): dos lentes y puente
      g.save(); g.fillStyle = pal.lente; g.strokeStyle = cont; g.lineWidth = lwI * 1.1; var pts = [];
      [1, -1].forEach(function (k) {
        var az = th - k * O.az, fz = Math.cos(az); if (fz < 0.1) return; var p = esf(az, O.y), e = Hp(p[0], p[1]), redondo = D.lentes === "redondos", ew = O.w * R * s * Math.pow(fz, 0.65) * (redondo ? 1.9 : 1.55), eh = O.h * R * s * (redondo ? 1.75 : 1.45); pts.push(e);
        g.fillStyle = pal.lente; g.strokeStyle = redondo ? pal.lenteBorde : cont; g.lineWidth = lwI * (redondo ? 1.9 : 1.1); g.beginPath(); g.ellipse(e[0], e[1], ew, eh, roll * f, 0, TAU); g.fill(); g.stroke();
        if (D.lentes !== "redondos") { g.fillStyle = "rgba(255,255,255,0.35)"; g.beginPath(); g.ellipse(e[0] - ew * 0.3, e[1] - eh * 0.35, ew * 0.28, eh * 0.14, -0.5, 0, TAU); g.fill(); }
      });
      if (pts.length > 1) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); g.lineTo(pts[1][0], pts[1][1]); g.lineWidth = lwI * 1.6; g.stroke(); }
      g.restore();
    });
    // mejillas, nariz, bigotes, boca
    dib(function (g) {
      var mej = ex.mej || (esp === "robot" ? 0 : 0.85);
      if (mej) { g.fillStyle = pal.mejillas; [1, -1].forEach(function (k) { var az = th - k * (O.az + 0.22), fz = Math.cos(az); if (fz < 0.2) return; var p = esf(az, O.y + O.h * 0.9 + 0.08), q = Hp(p[0], p[1]); g.beginPath(); g.ellipse(q[0], q[1], R * s * 0.15 * fz * mej, R * s * 0.085 * mej, roll * f, 0, TAU); g.fill(); }); }
      var nz = D.nariz, np = null;
      if (nz === "boton") { var pn = esf(th, 0.33), q1 = Hp(pn[0], pn[1]); g.fillStyle = oscuro(piel, 0.14); g.beginPath(); g.ellipse(q1[0], q1[1], R * s * 0.075 * (0.6 + 0.4 * cT), R * s * 0.055, 0, 0, TAU); g.fill(); np = pn; }
      else if (nz === "perfil") { var pn2 = esf(th * 0.95, 0.3), q2 = Hp(pn2[0] + R * 0.05 * sT, pn2[1]); g.strokeStyle = oscuro(piel, 0.3); g.lineWidth = lwI * 1.1; g.beginPath(); g.moveTo(q2[0] - f * R * s * 0.04, q2[1] - R * s * 0.18); g.quadraticCurveTo(q2[0] + f * R * s * 0.1, q2[1] + R * s * 0.02, q2[0] - f * R * s * 0.03, q2[1] + R * s * 0.04); g.stroke(); np = pn2; }
      else if (hocico) {
        var tipX = hocico.x + hocico.rx * 0.78 * sT, tipY = hocico.y - hocico.ry * (cara === "gato" ? 0.55 : 0.45), q3 = Hp(tipX, tipY), nr = R * s * (cara === "perro" || cara === "pug" ? 0.2 : cara === "oso" || cara === "pastor" ? 0.17 : cara === "samoyedo" ? 0.15 : 0.09);
        g.fillStyle = cara === "gato" ? "#e8707a" : "#2a1d18"; g.beginPath();
        if (cara === "gato") { g.moveTo(q3[0] - nr * Math.max(0.5, cT + 0.3), q3[1] - nr * 0.5); g.lineTo(q3[0] + nr * Math.max(0.5, cT + 0.3), q3[1] - nr * 0.5); g.lineTo(q3[0], q3[1] + nr * 0.6); g.closePath(); }
        else g.ellipse(q3[0], q3[1], nr * (0.75 + 0.25 * cT), nr * 0.68, roll * f, 0, TAU);
        g.fill(); g.fillStyle = "rgba(255,255,255,0.7)"; g.beginPath(); g.ellipse(q3[0] - nr * 0.3 * f, q3[1] - nr * 0.25, nr * 0.25, nr * 0.15, 0, 0, TAU); g.fill();
        np = [tipX, tipY];
        if (D.bigotes) { g.strokeStyle = cont; g.lineWidth = lwI * 0.9; g.globalAlpha = 0.8; [1, -1].forEach(function (k) { var bx = tipX - k * R * 0.25 * cT, fz = Math.cos(th - k * 0.9); if (fz < 0.05) return; for (var i = -1; i <= 1; i++) { var a0 = Hp(bx, tipY + R * 0.12), a1 = Hp(bx - k * R * 0.75 * (0.4 + 0.6 * fz) - R * 0.25 * sT * (k > 0 ? 1 : 0), tipY + R * 0.1 + i * R * 0.12 - R * 0.05); g.beginPath(); g.moveTo(a0[0], a0[1]); g.lineTo(a1[0], a1[1]); g.stroke(); } }); g.globalAlpha = 1; }
      }
      if (D.bigote && np) {      // bigote del tendero: dos mechones plateados bajo la nariz
        g.fillStyle = pal.bigote; g.strokeStyle = cont; g.lineWidth = lwI * 0.8;
        [1, -1].forEach(function (k) {      // cada mechón: de debajo de la nariz hacia afuera y abajo, afinándose en la punta (manubrio)
          if (Math.cos(th - k * 0.9) < 0.05) return; var bx = np[0] - R * 0.03 * sT, y0 = np[1] + R * 0.1, tx = bx - k * R * 0.42 * cT - R * 0.3 * sT * (k > 0 ? 1 : 0.5), ty = np[1] + R * 0.34, mx = (bx + tx) / 2 - k * R * 0.02;
          var P0 = Hp(bx - k * R * 0.03 * cT, y0), Pt = Hp(tx, ty), Ct = Hp(mx, y0 - R * 0.04), Cb = Hp(mx + k * R * 0.04 * cT, np[1] + R * 0.3);
          g.beginPath(); g.moveTo(P0[0], P0[1]); g.quadraticCurveTo(Ct[0], Ct[1], Pt[0], Pt[1]); g.quadraticCurveTo(Cb[0], Cb[1], P0[0], P0[1]); g.closePath(); g.fill(); g.stroke();
        });
      }
      // boca: visema o la de la expresión
      var v = P.boca, b = typeof v === "number" ? { w: 0.78 + 0.25 * clamp(v), ab: clamp(v), son: 0.12 } : v && VISEMA[v] ? VISEMA[v] : ex.boca;
      if (typeof v === "number" && v <= 0.02) b = { w: 0.8, ab: 0, son: 0.1 };
      var mY = hocico && cara !== "gato" ? np[1] + R * 0.28 : hocico ? np[1] + R * 0.2 : D.boca.y, mp = hocico ? [np[0] - R * 0.05 * sT, mY] : esf(th, D.boca.y * 0.9);
      if (!hocico) mp[1] = R * ky * D.boca.y;
      var m = Hp(mp[0], mp[1]), fzB = Math.max(0.42, Math.cos(th * 0.92)), hw = D.boca.w * R * s * b.w * fzB, hu = R * s * 0.11;
      dibujarBoca(g, m, hw, hu, roll * f, b, cont, lwO, cara === "gato" && !(b.ab > 0.06), esp === "robot" ? pal.ojo : null);
    });
  };
  /** Boca con forma: comisuras (sonrisa), labio superior e inferior, interior oscuro, lengua y dientes; redonda para O/U; «ω» del gato. */
  function dibujarBoca(g, m, hw, h, rot, b, cont, lw, gato, led) {
    g.save(); g.translate(m[0], m[1]); g.rotate(rot); g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = led || cont; g.lineWidth = Math.max(1, lw * 0.75);
    var son = b.son || 0, ab = clamp(b.ab || 0), lado = (b.lado || 0) * h, yc = -son * h * 0.9;
    if (led) { g.shadowColor = led; g.shadowBlur = 6; }
    if (gato) { g.beginPath(); g.moveTo(-hw, yc * 0.5); g.quadraticCurveTo(-hw * 0.5, h * 1.2, 0, 0); g.quadraticCurveTo(hw * 0.5, h * 1.2, hw, yc * 0.5); g.stroke(); g.restore(); return; }
    if (b.redonda && ab > 0.05) {
      var oval = function () { g.beginPath(); g.ellipse(0, h * 0.4, hw, h * (0.6 + ab * 1.7), 0, 0, TAU); };
      oval(); g.fillStyle = led ? "#1b2a35" : "#4a1a1f"; g.fill(); g.save(); g.clip(); if (!led) { g.fillStyle = "#e8707a"; g.beginPath(); g.ellipse(0, h * (0.6 + ab * 1.7) + h * 0.4, hw * 0.8, h * 0.9, 0, 0, TAU); g.fill(); } g.restore(); oval(); g.stroke(); g.restore(); return;
    }
    if (ab < 0.06) {
      g.beginPath(); g.moveTo(-hw, yc + lado); g.quadraticCurveTo(0, son * h * 1.5 + 2 * (b.apretada ? -0.2 * h : 0), hw, yc - lado); g.stroke();
      if (son > 0.3) { [-1, 1].forEach(function (k) { g.beginPath(); g.moveTo(k * hw * 1.02, yc - h * 0.25); g.quadraticCurveTo(k * hw * 1.18, yc, k * hw * 1.02, yc + h * 0.25); g.stroke(); }); }
      g.restore(); return;
    }
    var top = son * h * 0.45 - ab * h * 0.35, bot = son * h * 1.3 + ab * h * 2.7;
    var camino = function () { g.beginPath(); g.moveTo(-hw, yc + lado); g.quadraticCurveTo(0, 2 * top - yc, hw, yc - lado); g.quadraticCurveTo(0, 2 * bot - yc, -hw, yc + lado); g.closePath(); };
    camino(); g.fillStyle = led ? "#1b2a35" : "#4a1a1f"; g.fill(); g.save(); g.clip();
    if (!led) {
      if (ab > 0.3) { g.fillStyle = "#e8707a"; g.beginPath(); g.ellipse(0, bot + h * 0.2, hw * 0.7, h * 1.1, 0, 0, TAU); g.fill(); }
      if (b.dientes || ab > 0.5) { g.fillStyle = "#ffffff"; g.fillRect(-hw, Math.min(yc, top) - h, hw * 2, h * (b.dientes ? 1.5 : 1.25)); }
    }
    g.restore(); camino(); g.stroke(); g.restore();
  }
  /** Un monito listo para encadenar: PK.personaje("monito-a").en(x, y).tam(380).accion("caminar", t).dibujar(). o: {paleta, estilo: "plano"|"papel", clave, vista, proporciones, cuerpo}. */
  PK.personaje = function (id, o) { return new Monito(id, o); };
  /** Paleta de un personaje con los colores del video (paleta de la caja): el cuerpo toma el acento o el acento2. */
  PK.paletaDesde = function (id, paleta, cual) { var D = PERSONAJES[ALIAS[id] || id] || PERSONAJES["monito-a"], p = paleta || S.paleta, c = p[cual || "acento"]; return c ? Object.assign({}, D.paleta, { cuerpo: c, pantalon: D.especie !== "humano" && D.especie !== "robot" ? c : D.paleta.pantalon }) : Object.assign({}, D.paleta); };

  // =================================================================== ESTILO «limpio»: diorama de cartulina en 3 franjas fijas (escena · piso de madera · subtítulos)
  // Ficha de la referencia (técnica y medidas; ningún personaje ni marca del reel).
  var LP = {
    madera: "#472813", maderaO: "#3d210e", piso: "#6f4526", crema: "#f3e9d4", coral: "#d77556", rosa: "#b8557e", rosaO: "#a95979", dorado: "#e8bd48", doradoO: "#d2ad30",
    naranja: "#fb986d", coralO: "#a3432a", petroleo: "#296678", petroleoL: "#488595", lavanda: "#796698", rojo: "#f95755", durazno: "#fbb866", tinta: "#2b2230", estrella: "#fbe36a",
    cinta: "rgba(232,220,192,0.72)", fondo: "#5a3418",
  };
  /** Fondo por capítulo (el color ES el marcador de capítulo): [tono, tono de la raya]. */
  var FONDOS_L = {
    // los dos tonos de cada fondo caen en el MISMO tramo de color (cada canal en el mismo bloque de 32): la regla «composicion» los lee como un solo fondo a sangre
    rosa: ["#b45476", "#ac4c6c"], petroleo: ["#2c6a76", "#26646e"], lavanda: ["#766896", "#6e628c"], mostaza: ["#d4ac32", "#cca62a"],
    ladrillo: ["#cc6e36", "#c6662e"], oliva: ["#768a36", "#6e8230"], lima: ["#96b24e", "#8eaa46"], madera: ["#b67638", "#ae6e30"], pizarra: ["#385676", "#30506e"],
  };
  var ORDEN_L = ["rosa", "petroleo", "lavanda", "mostaza", "ladrillo", "oliva", "lima", "pizarra"];
  /** Franjas del layout (fracción del alto): escena 0–62 %, piso de madera 62–67 %, subtítulos sobre madera oscura 67–100 %. */
  // 0,5625 · 1920 = 1080: el borde del piso cae justo en una celda de 20 px (las reglas medidas no lo leen como pieza cortada). 2026-11-28 (r7): el subtítulo sube ~120 px
  // (la interfaz de TikTok/Reels/Shorts tapa el último ~25 % del alto), así que la escena termina en 1080 y el zócalo empieza en 1176 (antes 1200 y 1296).
  var FRANJAS_L = { escena: 0.5625, piso: 0.05 };
  function franjas() {
    var e = Math.round(S.H * FRANJAS_L.escena), p = Math.round(S.H * (FRANJAS_L.escena + FRANJAS_L.piso));
    return { escena: { y0: 0, y1: e, h: e }, piso: { y0: e, y1: p, h: p - e }, subtitulos: { y0: p, y1: S.H, h: S.H - p }, suelo: e + Math.round((p - e) * 0.55), cx: S.W / 2 };
  }
  function coloresFondo(c, i) {
    // producción: el fondo lo fija la dirección de arte de la corrida (PK.__produccion); el animador no rota colores por capítulo (L.ORDEN)
    if (PROD && PROD.fondo) { var fb = String(PROD.fondo); return [fb, PK.tono(fb, lumHexKit(fb) < 0.35 ? 0.05 : -0.06)]; }
    if (Array.isArray(c)) return c;
    if (c === undefined || c === null) c = ORDEN_L[(i || 0) % ORDEN_L.length];
    if (FONDOS_L[c]) return FONDOS_L[c];
    return [c, PK.tono(c, -0.07)];
  }
  function poli(P) { var ctx = S.ctx; ctx.beginPath(); ctx.moveTo(P[0][0], P[0][1]); for (var i = 1; i < P.length; i++) ctx.lineTo(P[i][0], P[i][1]); ctx.closePath(); }
  /** Fondo de la franja de escena: color plano + rayas verticales de 2 tonos (o puntos / liso), luz de arriba y viñeta. o: {tipo: rayas|puntos|liso, ancho (fracción), vineta}. */
  function fondoL(c, o) {
    o = o || {}; var ctx = S.ctx, F = franjas(), cs = coloresFondo(c, o.capitulo), y1 = F.piso.y0 + 2, W = S.W;
    ctx.save(); PK.pantalla();
    ctx.fillStyle = cs[0]; ctx.fillRect(0, 0, W, y1);
    var tipo = o.tipo || "rayas";
    if (tipo === "rayas") { var a = W * (o.ancho || 0.05); ctx.fillStyle = cs[1]; for (var x = a; x < W; x += 2 * a) ctx.fillRect(Math.round(x), 0, Math.round(a), y1); }
    else if (tipo === "puntos") { var st = W * 0.06; ctx.fillStyle = cs[1]; ctx.beginPath(); for (var yy = st / 2, r = 0; yy < y1; yy += st, r++) for (var xx = (r % 2) * st / 2; xx < W + st; xx += st) { ctx.moveTo(xx + st * 0.12, yy); ctx.arc(xx, yy, st * 0.12, 0, TAU); } ctx.fill(); }
    if (ctx.createLinearGradient) {
      var g = ctx.createLinearGradient(0, 0, 0, y1); g.addColorStop(0, "rgba(255,244,226,0.06)"); g.addColorStop(0.6, "rgba(255,244,226,0)"); g.addColorStop(1, "rgba(30,12,0,0.04)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, y1);
      var cy = y1 * 0.46, rg = ctx.createRadialGradient(W / 2, cy, Math.min(W, y1) * 0.28, W / 2, cy, Math.max(W, y1) * 0.74);
      rg.addColorStop(0, "rgba(20,8,0,0)"); rg.addColorStop(1, "rgba(20,8,0," + (o.vineta === undefined ? 0.08 : o.vineta) + ")"); ctx.fillStyle = rg; ctx.fillRect(0, 0, W, y1);
    }
    ctx.restore();
  }
  /** Tabla de madera clara (el suelo donde todo se apoya) con vetas finas horizontales. */
  function pisoL(o) {
    o = o || {}; var ctx = S.ctx, F = franjas(), y0 = F.piso.y0, h = F.piso.h + 8, R = RNG("veta-piso"), c = o.color || LP.piso;
    ctx.save(); PK.pantalla();
    ctx.fillStyle = c; ctx.fillRect(0, y0, S.W, h);
    ctx.fillStyle = PK.tono(c, 0.16); ctx.fillRect(0, y0, S.W, Math.max(2, 3 * S.UNIT));
    ctx.lineWidth = Math.max(1, 1.6 * S.UNIT); ctx.lineCap = "round";
    for (var k = 0; k < 6; k++) {
      var yy = y0 + h * (0.18 + 0.68 * k / 5) + R.n(2), x = R.r(-80, 0);
      ctx.strokeStyle = k % 2 ? "rgba(255,226,190,0.16)" : "rgba(40,18,4,0.22)"; ctx.beginPath();
      while (x < S.W) { var l = R.r(120, 360); ctx.moveTo(x, yy); ctx.quadraticCurveTo(x + l / 2, yy + R.n(2.5), x + l, yy + R.n(1)); x += l + R.r(14, 60); }
      ctx.stroke();
    }
    ctx.restore();
  }
  /** Zócalo de madera oscura donde van los subtítulos, con el borde de arriba astillado (fijo: no tiembla). */
  function zocaloL(o) {
    o = o || {}; var ctx = S.ctx, F = franjas(), y0 = F.subtitulos.y0, R = RNG("zocalo"), c = o.color || LP.madera, P = [[0, S.H + 4]], st = 26 * S.UNIT;
    for (var x = 0; x <= S.W + st; x += st) P.push([x, y0 + R.n(6 * S.UNIT) - (R.f() < 0.18 ? R.r(4, 11) * S.UNIT : 0)]);
    P.push([S.W + st, S.H + 4]);
    ctx.save(); PK.pantalla();
    ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = 16 * S.UNIT; ctx.shadowOffsetY = -3 * S.UNIT;
    poli(P); ctx.fillStyle = c; ctx.fill(); ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.save(); poli(P); ctx.clip();
    ctx.lineWidth = Math.max(1, 2 * S.UNIT); var R2 = RNG("veta-zocalo");
    for (var k = 0; k < 9; k++) { var yy = y0 + 24 * S.UNIT + (S.H - y0) * k / 9 + R2.n(6); ctx.strokeStyle = k % 3 ? "rgba(20,8,0,0.28)" : "rgba(255,214,170,0.07)"; ctx.beginPath(); ctx.moveTo(0, yy); for (var xx = 0; xx <= S.W; xx += 60) ctx.lineTo(xx, yy + Math.sin(xx * 0.004 + k) * 5 * S.UNIT); ctx.stroke(); }
    if (ctx.createLinearGradient) { var g = ctx.createLinearGradient(0, y0, 0, S.H); g.addColorStop(0, "rgba(255,220,180,0.08)"); g.addColorStop(1, "rgba(0,0,0,0.3)"); ctx.fillStyle = g; ctx.fillRect(0, y0 - 20, S.W, S.H - y0 + 20); }
    ctx.restore(); ctx.restore();
  }
  /** Las 3 franjas de una vez (fondo del capítulo, piso, zócalo). c = nombre de PK.limpio.FONDOS, #hex o [tono, raya]. */
  function escenarioL(c, o) { HOST.interno++; try { fondoL(c, o); pisoL(o && o.piso); zocaloL(o && o.zocalo); } finally { HOST.interno--; } return franjas(); }
  /** Sombra de contacto: elipse difusa bajo un objeto apoyado (opacidad ~35 %). k = 0..1 (se achica si el objeto sube). */
  function sombraL(x, y, rx, k, al) {
    var ctx = S.ctx; k = k === undefined ? 1 : clamp(k, 0.15, 1.3); rx = rx * k; var ry = Math.max(4, rx * 0.16);
    ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx);
    if (ctx.createRadialGradient) { var g = ctx.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx); g.addColorStop(0, "rgba(28,10,0," + (al === undefined ? 0.36 : al) * k + ")"); g.addColorStop(1, "rgba(28,10,0,0)"); ctx.fillStyle = g; }
    else ctx.fillStyle = "rgba(28,10,0,0.3)";
    ctx.beginPath(); ctx.arc(0, 0, rx, 0, TAU); ctx.fill(); ctx.restore();
  }
  /**
   * Recorte de cartulina: borde claro de troquel (2-3 % del ancho, crema), sombra suave, relleno con gradiente lineal (luz arriba-izquierda) y, si es un
   * objeto «UI», línea oscura fina. P = puntos cerrados. o: {borde (px, 0 = sin troquel), crema, sombra, luz, linea, lw, alpha}.
   */
  function recorteL(P, fill, o) {
    o = o || {}; var ctx = S.ctx, bb = bbox(P), w = bb.x1 - bb.x0, h = bb.y1 - bb.y0, b = o.borde === undefined ? clamp(w * 0.025, 3 * S.UNIT, 14 * S.UNIT) : o.borde;
    ctx.save(); if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    if (o.sombra !== false) { ctx.shadowColor = "rgba(30,12,0,0.34)"; ctx.shadowBlur = 14 * S.UNIT; ctx.shadowOffsetX = 2 * S.UNIT; ctx.shadowOffsetY = 7 * S.UNIT; }
    poli(P);
    if (b > 0) { ctx.lineWidth = b * 2; ctx.strokeStyle = o.crema || LP.crema; ctx.stroke(); ctx.fillStyle = o.crema || LP.crema; ctx.fill(); }
    else { ctx.fillStyle = fill; ctx.fill(); }
    ctx.shadowColor = "rgba(0,0,0,0)"; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
    var relleno = fill;
    if (o.luz !== false && /^#/.test(fill) && ctx.createLinearGradient) { var g = ctx.createLinearGradient(bb.x0, bb.y0, bb.x0 + w * 0.3, bb.y1); g.addColorStop(0, PK.tono(fill, 0.17)); g.addColorStop(0.55, fill); g.addColorStop(1, PK.tono(fill, -0.2)); relleno = g; }
    poli(P); ctx.fillStyle = relleno; ctx.fill();
    if (o.linea) { ctx.lineWidth = o.lw || Math.max(2, w * 0.004 + 2 * S.UNIT); ctx.strokeStyle = o.linea === true ? LP.tinta : o.linea; poli(P); ctx.stroke(); }
    ctx.restore();
    return { x: bb.x0, y: bb.y0, w: w, h: h };
  }
  /** Tira de cinta adhesiva semitransparente (bordes dentados). */
  function cintaL(x, y, w, rot) {
    var ctx = S.ctx, h = w * 0.34, n = 4, P = [];
    for (var i = 0; i <= n; i++) P.push([-w / 2 + (i % 2 ? 2.5 : 0) * S.UNIT, -h / 2 + h * i / n]);
    for (var j = n; j >= 0; j--) P.push([w / 2 - (j % 2 ? 2.5 : 0) * S.UNIT, -h / 2 + h * j / n]);
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0); poli(P); ctx.fillStyle = LP.cinta; ctx.fill(); ctx.restore();
  }
  /** Tarjeta de papel crema (sombra suave, sin troquel) con cinta opcional. o: {color, radio, cinta: true|"esquinas", rot}. Devuelve la caja. */
  function tarjetaL(x, y, w, h, o) {
    o = o || {}; var ctx = S.ctx, r = o.radio === undefined ? 12 * S.UNIT : o.radio;
    ctx.save(); if (o.rot) { ctx.translate(x + w / 2, y + h / 2); ctx.rotate(o.rot); ctx.translate(-(x + w / 2), -(y + h / 2)); }
    recorteL(rrect(x, y, w, h, r, 5), o.color || LP.crema, { borde: 0, luz: o.luz === true });
    if (o.cinta === "esquinas") { cintaL(x + 10 * S.UNIT, y + 6 * S.UNIT, Math.min(90 * S.UNIT, w * 0.3), -0.62); cintaL(x + w - 10 * S.UNIT, y + 6 * S.UNIT, Math.min(90 * S.UNIT, w * 0.3), 0.62); }
    else if (o.cinta) cintaL(x + w / 2, y + 2 * S.UNIT, Math.min(110 * S.UNIT, w * 0.32), -0.05);
    ctx.restore();
    return { x: x, y: y, w: w, h: h };
  }
  var FUENTE_L = "display";
  /** Progreso de una entrada con sobrepaso (back.out(1.6)): 0 antes de t0, pasa de 1 y vuelve. */
  function entraL(t0, d) { return S.t < t0 ? 0 : EZ.entrada((S.t - t0) / (d || 0.42)); }
  /** Oscilación que se apaga (follow-through): amplitud amp desde t0, frecuencia f (Hz), decae con k. */
  function vaivenL(t0, amp, f, k) { var e = S.t - t0; if (e < 0) return 0; return amp * Math.exp(-e * (k === undefined ? 3.2 : k)) * Math.sin(e * TAU * (f || 2.2)); }
  /**
   * Cartel de papel crema con cinta en las esquinas, en MAYÚSCULAS. Cae desde arriba con back.out(1.6) en t0 y se mece al aterrizar (follow-through).
   * lineas = texto ("\n" separa renglones) o lista. o: {t0, size, prefijo ("1/3", chip coral), rot (rad), color, tinta, ancho (máx px)}. Devuelve la caja (o null antes de t0).
   */
  function cartelL(lineas, x, y, o) {
    o = o || {}; var t0 = o.t0 === undefined ? 0 : o.t0; if (S.t < t0) return null;
    var L = (Array.isArray(lineas) ? lineas : String(lineas).split("\n")).map(function (s) { return String(s).toUpperCase(); }), size = o.size || 58 * S.UNIT, maxW = o.ancho || S.W * 0.82;
    var anchos = L.map(function (s) { return anchoTexto(s, size, { fuente: FUENTE_L }); }), wl = Math.max.apply(null, anchos), chip = o.prefijo ? anchoTexto(o.prefijo, size * 0.78, { fuente: FUENTE_L }) + size * 0.7 : 0;
    var k = Math.min(1, (maxW - size * 0.9 - chip) / Math.max(1, wl)); size *= k; wl *= k; chip *= k; anchos = anchos.map(function (a) { return a * k; });
    var pad = size * 0.48, w = wl + chip + pad * 2, h = L.length * size * 1.12 + pad * 1.5, u = entraL(t0, o.d || 0.45);
    var yy = lerp(-h - 40 * S.UNIT, y, u), rot = (o.rot === undefined ? -0.025 : o.rot) + vaivenL(t0 + (o.d || 0.45) * 0.7, 0.05, 1.6, 3);
    // CAPA SUPERIOR garantizada por la librería (no por el orden de llamadas): en una producción el cartel se dibuja al final del cuadro
    encima(function () {
      var ctx = S.ctx; ctx.save(); ctx.translate(x, yy); ctx.rotate(rot);
      tarjetaL(-w / 2, 0, w, h, { cinta: "esquinas", color: o.color });
      if (chip) { var ch = size * 1.02, cxp = -w / 2 + pad * 0.7; recorteL(rrect(cxp, (h - ch) / 2, chip - size * 0.18, ch, 10 * S.UNIT, 4), LP.coral, { borde: 0, sombra: false }); texto(o.prefijo, cxp + (chip - size * 0.18) / 2, h / 2 + size * 0.3, size * 0.78, LP.crema, { fuente: FUENTE_L, align: "center" }); }
      L.forEach(function (s, i) { texto(s, -w / 2 + pad + chip + wl / 2, pad * 0.75 + size * 0.92 + i * size * 1.12, size, o.tinta || LP.tinta, { fuente: FUENTE_L, align: "center" }); });
      ctx.restore();
    }, { hud: !!o.hud });
    return { x: x - w / 2, y: yy, w: w, h: h };
  }
  /** Cartel de capítulo arriba de la escena: «n/total» en chip coral + título. o: {t0, y, size}. */
  function capituloL(n, total, titulo, o) {
    o = o || {};
    if (PROD && PROD.capitulo) { n = PROD.capitulo.n; total = PROD.capitulo.total; }       // producción: n/total los pone el pipeline, no el animador
    return cartelL(titulo, S.W / 2, o.y === undefined ? S.H * 0.158 : o.y, Object.assign({ prefijo: total ? n + "/" + total : String(n), size: 54 * S.UNIT, hud: true }, o));
  }
  function formatoL(v, f, o) {
    var dec = o.decimales || 0, s = dec ? v.toFixed(dec).replace(".", ",") : String(Math.round(v));
    if (f === "%") return s + " %"; if (f === "x") return "x" + s; if (f === "n/m") return s + "/" + (o.total === undefined ? "?" : o.total); if (f === "h") return s + "h"; return s;
  }
  /**
   * Contador HUD en tarjeta de papel: etiqueta chica + número grande que CUENTA de `de` a `a` con expo-out (Lenis) entre t0 y t0 + d; al llegar da un pop.
   * o: {t0, d, x, y (esquina superior izquierda), formato: "n"|"%"|"x"|"n/m"|"h", total, decimales, ancho, rot}. Devuelve {valor, texto, caja}.
   */
  function contadorL(etiqueta, de, a, o) {
    o = o || {}; var t0 = o.t0 === undefined ? 0.3 : o.t0, d = o.d === undefined ? 1.2 : o.d, u = EZ.contador(clamp((S.t - t0) / d)), v = lerp(de, a, u), txt = formatoL(v, o.formato, o);
    var ent = entraL(t0 - 0.35, 0.4); if (ent <= 0) return { valor: de, texto: formatoL(de, o.formato, o), caja: null };
    // en una producción el contador va arriba, bajo el cartel de capítulo (no a media escena, donde lo tapaban los objetos) y se reubica si choca con el reparto
    var w = o.ancho || 250 * S.UNIT, h = w * 0.62, auto = o.x === undefined && o.y === undefined, yDef = PROD ? S.H * 0.215 : S.H * 0.36, xDer = S.W - w - (PROD ? 140 : 70) * S.UNIT, xIzq = (PROD ? 84 : 70) * S.UNIT, pos = { x: o.x === undefined ? xDer : o.x, y: o.y === undefined ? yDef : o.y };       // producción: dentro de la zona segura (a la derecha van los botones de la red)
    var llega = S.t - (t0 + d), pp = llega > 0 && llega < 0.3 ? 1 + 0.12 * Math.sin(llega / 0.3 * Math.PI) : 1, sc = ent * pp;
    encima(function () {
      var ctx = S.ctx, x = pos.x, y = pos.y;
      ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(o.rot === undefined ? 0.03 : o.rot); ctx.scale(sc, sc); ctx.translate(-w / 2, -h / 2);
      tarjetaL(0, 0, w, h, { cinta: true });
      var etq = String(etiqueta).toUpperCase(), es = h * 0.17, ae = anchoTexto(etq, es, { fuente: FUENTE_L }); if (ae > w * 0.88) es *= w * 0.88 / ae;       // la etiqueta nunca se sale de su tarjeta
      texto(etq, w / 2, h * 0.3, es, LP.coralO, { fuente: FUENTE_L, align: "center" });       // coral oscuro: el coral sobre el crema daba 2,2-2,5:1 (lo midió el medidor al ver por fin el texto de las escenas animadas)
      var big = h * 0.46, ancho = anchoTexto(txt, big, { fuente: FUENTE_L }); if (ancho > w * 0.86) big *= w * 0.86 / ancho;
      texto(txt, w / 2, h * 0.82, big, LP.tinta, { fuente: FUENTE_L, align: "center" });
      ctx.restore();
    }, { hud: true, auto: auto ? { pos: pos, w: w, h: h, cands: [[xDer, yDef], [xIzq, yDef], [xDer, yDef + h + 30 * S.UNIT], [xIzq, yDef + h + 30 * S.UNIT]] } : null });
    return { valor: v, texto: txt, caja: { x: pos.x, y: pos.y, w: w, h: h } };
  }
  /** Estrella de 4 puntas (destello). */
  function estrella4(x, y, s, c, rot) { var ctx = S.ctx; ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0); ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(0, -s); ctx.quadraticCurveTo(s * 0.12, -s * 0.12, s, 0); ctx.quadraticCurveTo(s * 0.12, s * 0.12, 0, s); ctx.quadraticCurveTo(-s * 0.12, s * 0.12, -s, 0); ctx.quadraticCurveTo(-s * 0.12, -s * 0.12, 0, -s); ctx.fill(); ctx.restore(); }
  /** Estrellitas de ANTICIPACIÓN (o de éxito): un racimo de n destellos amarillos que nacen escalonados en t0 y se apagan en d. */
  function estrellitasL(x, y, r, t0, o) {
    o = o || {}; var n = o.n || 4, d = o.d || 0.5, R = RNG("estr", o.key || "e", Math.round(x), Math.round(y)), vis = false;
    for (var i = 0; i < n; i++) {
      var ti = t0 + escalonar(i, n, { cada: 0.07 }), e = (S.t - ti) / d; var ang = R.r(0, TAU), rr = r * R.r(0.35, 1), s = r * R.r(0.16, 0.3);
      if (e < 0 || e > 1) continue; vis = true;
      estrella4(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr, s * Math.sin(e * Math.PI), o.color || LP.estrella, e * 1.2);
    }
    return vis;
  }
  /** SMEAR / cuadro de impacto: estrella blanca grande que dura 1-2 cuadros (frames a fps) desde t0. Devuelve si se dibujó. */
  function smearL(x, y, s, t0, o) {
    o = o || {}; var fps = o.fps || 30, n = o.cuadros || 2; if (S.t < t0 || S.t >= t0 + n / fps) return false;
    var k = S.t < t0 + 1 / fps ? 1 : 0.78, ctx = S.ctx;
    estrella4(x, y, s * k, "#ffffff", 0.08); estrella4(x, y, s * 0.55 * k, "#ffffff", Math.PI / 4 + 0.08);
    ctx.save(); ctx.strokeStyle = "#ffffff"; ctx.lineWidth = Math.max(3, s * 0.05); ctx.lineCap = "round"; ctx.beginPath();
    for (var i = 0; i < 8; i++) { var a = i / 8 * TAU + 0.2; ctx.moveTo(x + Math.cos(a) * s * 0.9, y + Math.sin(a) * s * 0.9); ctx.lineTo(x + Math.cos(a) * s * 1.35, y + Math.sin(a) * s * 1.35); }
    ctx.stroke(); ctx.restore();
    return true;
  }
  /**
   * Aplastar y estirar alrededor de un impacto en tImp: antes estira (cae), en el golpe aplasta y rebota amortiguado; conserva el volumen. → {sx, sy}.
   * o: {k (0,28), d (0,32 s de rebote)}.
   */
  function aplasteL(tImp, o) {
    o = o || {}; var k = o.k === undefined ? 0.28 : o.k, d = o.d || 0.32, e = S.t - tImp, sy = 1;
    if (e >= -0.12 && e < 0) sy = 1 + k * 0.45 * (1 + e / 0.12);
    else if (e >= 0 && e < d) sy = 1 - k * Math.exp(-e * 9) * Math.cos(e / d * Math.PI * 2.2);
    return { sx: 1 / Math.max(0.2, sy), sy: sy };
  }
  /** Caída con rebote (bounce.out) desde y0 hasta y1 entre t0 y t0 + d. */
  function caerL(t0, y0, y1, d) { return S.t < t0 ? y0 : lerp(y0, y1, EZ.caida((S.t - t0) / (d || 0.6))); }
  /** Dibuja fn() escalado (sx, sy) desde la base (x, y): para el aplaste o una entrada que crece desde el piso. */
  function escalarDesde(x, y, sx, sy, fn) { var ctx = S.ctx; ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy === undefined ? sx : sy); ctx.translate(-x, -y); fn(); ctx.restore(); }
  /**
   * Banderines en una cuerda de x0,y0 a x1,y1 con comba; cada uno se mece con follow-through retrasado por posición (t − i·retraso). Si viene o.t0 (la cuerda
   * se movió), la amplitud parte grande y se apaga. o: {n, colores, comba, t0, amp, tam}.
   */
  function banderinesL(x0, y0, x1, y1, o) {
    o = o || {}; var n = o.n || 7, cols = o.colores || [LP.coral, LP.dorado, LP.petroleo, LP.crema, LP.rosa], comba = o.comba === undefined ? 60 * S.UNIT : o.comba, ctx = S.ctx, tam = o.tam || 46 * S.UNIT;
    var amp0 = o.t0 === undefined ? 0 : Math.exp(-Math.max(0, S.t - o.t0) * 2.4) * (S.t >= o.t0 ? 1 : 0), cmb = comba * (1 + 0.25 * amp0 * Math.sin((S.t - (o.t0 || 0)) * 9));
    var pt = function (u) { return [lerp(x0, x1, u), lerp(y0, y1, u) + cmb * 4 * u * (1 - u)]; };
    ctx.save(); ctx.strokeStyle = LP.tinta; ctx.lineWidth = Math.max(2, 3 * S.UNIT); ctx.beginPath(); for (var q = 0; q <= 20; q++) { var p = pt(q / 20); q ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); } ctx.stroke(); ctx.restore();
    for (var i = 0; i < n; i++) {
      var u = (i + 0.5) / n, p2 = pt(u), a = (o.amp === undefined ? 0.07 : o.amp) * Math.sin(S.t * 3.1 - i * 0.7) + 0.32 * amp0 * Math.sin((S.t - (o.t0 || 0)) * 8 - i * 0.55);
      ctx.save(); ctx.translate(p2[0], p2[1]); ctx.rotate(a);
      recorteL([[-tam * 0.42, 0], [tam * 0.42, 0], [0, tam]], cols[i % cols.length], { borde: 2.5 * S.UNIT, sombra: true });
      ctx.restore();
    }
  }
  /**
   * Plano y corte seco: cortes = inicios de cada plano (s) → {i, tl (s dentro del plano), dur, pose} donde `pose` = tl congelado `hold` s antes del corte
   * (la acción aterriza y se queda quieta; el idle sigue). o: {hold (0,4), fin (duración total)}.
   */
  function planoL(cortes, o) {
    o = o || {}; var t = S.t, i = 0; for (var k = 0; k < cortes.length; k++) if (t >= cortes[k]) i = k;
    var fin = i + 1 < cortes.length ? cortes[i + 1] : (o.fin === undefined ? cortes[i] + 3 : o.fin), dur = fin - cortes[i], tl = t - cortes[i], hold = o.hold === undefined ? 0.4 : o.hold;
    return { i: i, tl: tl, dur: dur, pose: Math.min(tl, Math.max(0, dur - hold)), quieto: tl > dur - hold };
  }
  /** Grano de papel/cartón global y viñeta leve encima de todo (último paso del cuadro). */
  function acabadoL(o) { o = o || {}; HOST.interno++; try { grano({ al: o.grano === undefined ? 0.55 : o.grano }); } finally { HOST.interno--; } }
  /** Un monito de la construcción «cartulina» (diseños propios de Pradera: PK.DISENOS). */
  function monitoL(id, o) { return PK.personaje(id, Object.assign({ estilo: "cartulina", vista: "frente" }, o || {})); }

  var LIMPIO = {
    nombre: "limpio", PAL: LP, FONDOS: FONDOS_L, ORDEN: ORDEN_L, FRANJAS: FRANJAS_L,
    franjas: franjas, fondo: fondoL, piso: pisoL, zocalo: zocaloL, escenario: escenarioL, sombra: sombraL, recorte: recorteL, cinta: cintaL, tarjeta: tarjetaL,
    cartel: cartelL, capitulo: capituloL, contador: contadorL, estrellitas: estrellitasL, smear: smearL, estrella: estrella4, entra: entraL, vaiven: vaivenL,
    aplaste: aplasteL, caer: caerL, escalar: escalarDesde, banderines: banderinesL, plano: planoL, acabado: acabadoL, monito: monitoL,
  };
  PK.limpio = LIMPIO;
  /** Estilos visuales del kit: PK.estilo("limpio") → su API (PK.limpio). */
  PK.ESTILOS = PK.ESTILOS || {}; PK.ESTILOS.limpio = LIMPIO;
  if (!PK.estilo) PK.estilo = function (n) { var e = PK.ESTILOS[n]; if (!e) throw new Error("Estilo desconocido del kit: «" + n + "» (hay: " + Object.keys(PK.ESTILOS).join(", ") + ")."); return e; };

  /*
   * CONSTRUCCIÓN «cartulina» del rig (diseño propio de Pradera para el estilo limpio): cuerpo-cabeza en UNA pieza ancha (≈ 1,1-1,6 : 1 según la forma del
   * diseño), 4 patitas rectangulares cortas (≈ 25 % del alto del cuerpo, ancho ≈ 12 %), 2 bracitos mínimos, ojos ^ ^ sin boca; la expresión la llevan los
   * ojos, las mejillas y el ACCESORIO. Usa la MISMA pose de las acciones del rig (dy, aplastar/estirar, inclinación, pies y brazos) y los colores del diseño.
   */
  var RATIO_C = { frijol: 1.55, pera: 1.42, caja: 1.62, redondo: 1.36, alto: 1.08, gota: 1.28 };
  var ACC_DEF = { humano: "gorro", gato: "orejas-gato", robot: "antena", oso: "orejas-oso", perro: "orejas-perro", criatura: "antenas" };
  MP._cartulina = function () {
    var ctx = S.ctx, P = this.P, D = this.D, pal = this.pal, s = this.s, f = this.f, self = this, t = S.t;
    var E = this._esq(P), Lp = largoPierna(D), Bh = 40 * (D.cuerpo === "alto" ? 1.18 : 1), Bw = Bh * (RATIO_C[D.cuerpo] || 1.5), leg = Bh * 0.27, lw = Bw * 0.12;
    var sq = Math.pow(P.sq, 1.6), sy = clamp(sq, 0.7, 1.3), sx = 1 / Math.sqrt(sy), lean = clamp(P.lean * 0.55 + (P.cad || 0) * 0.2, -0.45, 0.45);
    var base = Math.min(-1.5, -leg + P.dy * 0.7), W = function (q) { return [self.x + f * s * q[0], self.y + s * q[1]]; };
    // follow-through del accesorio: la pose 0,08 s antes (sin estado)
    var hp = this._hist(0.08).P, lag = clamp((P.dy - hp.dy) * 0.12 + (P.lean - hp.lean) * 4, -1, 1);
    var cx = Math.sin(lean) * Bh * 0.5, bodyTop = base - Bh * sy, rot = lean;
    var cuerpoLocal = function (q) { var px = q[0] * sx, py = q[1] * sy, c = Math.cos(rot), sn = Math.sin(rot); return [px * c - py * sn, base + px * sn + py * c]; };
    var r0 = Bh * (D.cuerpo === "redondo" || D.cuerpo === "gota" ? 0.42 : D.cuerpo === "caja" ? 0.18 : 0.3);
    var cuerpo = rrect(-Bw / 2, -Bh, Bw, Bh, r0, 6).map(cuerpoLocal);
    if (D.cuerpo === "gota" || D.cuerpo === "pera") cuerpo = cuerpo.map(function (p) { var u = clamp((base - p[1]) / (Bh * sy)); return [p[0] * (1 + (D.cuerpo === "pera" ? 0.1 : 0.14) * (1 - u) - 0.05 * u), p[1]]; });
    // patitas: frente/fondo alternan como las piernas del rig (la distancia del pie sale de la pose)
    var pFr = this._pierna(E, P, 1), pFo = this._pierna(E, P, -1), k = leg / Lp, xs = [-0.33, -0.11, 0.11, 0.33], patas = [], pies = [];
    for (var i = 0; i < 4; i++) {
      var pl = i % 2 ? pFo : pFr, dx = clamp(pl.tobS[0] * k * 1.3, -leg * 0.9, leg * 0.9), lift = clamp(pl.apoyo[1] * k * 1.6, -leg * 0.8, 0);       // el avance del pie (sagital) se ve como vaivén lateral en la vista de frente
      var top = cuerpoLocal([xs[i] * Bw, -2]), pie = [xs[i] * Bw * sx + dx + cx * 0.2, lift];
      var ang = Math.atan2(pie[0] - top[0], pie[1] - top[1]), c = Math.cos(ang), sn = Math.sin(ang), hw = lw / 2;
      patas.push({ P: [[top[0] - hw * c, top[1] + hw * sn], [top[0] + hw * c, top[1] - hw * sn], [pie[0] + hw * c, pie[1] - hw * sn], [pie[0] - hw * c, pie[1] + hw * sn]], pie: pie, fondo: i % 2 === 1 });
      pies.push(pie);
    }
    // bracitos: dirección del brazo del rig (el del frente al lado +x, el del fondo espejado), cortos
    var bFr = this._brazo(E, P, 1), bFo = this._brazo(E, P, -1), la = Bh * 0.34, wa = Bw * 0.1;
    var brazo = function (b, lado) {
      var v = [b.pts[2][0] - b.pts[0][0], b.pts[2][1] - b.pts[0][1]], l = Math.hypot(v[0], v[1]) || 1, dxv = Math.abs(v[0]) / l, dyv = v[1] / l;
      var dir = [lado * Math.max(0.75, dxv), Math.min(dyv, 0.4)];       // en reposo el bracito sale hacia el lado (no cuelga: no se confunde con una pata) var dl = Math.hypot(dir[0], dir[1]) || 1; dir = [dir[0] / dl, dir[1] / dl];
      var o2 = cuerpoLocal([lado * (Bw / 2 - wa * 0.2), -Bh * 0.42]), fin = [o2[0] + dir[0] * la, o2[1] + dir[1] * la];
      return { P: manguera([o2, [o2[0] + dir[0] * la * 0.5, o2[1] + dir[1] * la * 0.5], fin], wa, wa * 0.9, 3, 0), fin: fin };
    };
    var aFr = brazo(bFr, 1), aFo = brazo(bFo, -1);
    // ---- dibujo
    var col = pal.cuerpo, colO = PK.tono(/^#/.test(col) ? col : "#888888", -0.2), bord = Math.max(2.5, Bw * 0.028 * s), lin = Math.max(1, 0.5 * s);
    var silueta = [aFo.P, aFr.P, cuerpo].concat(patas.map(function (q) { return q.P; }));
    sombraL(this.x + f * s * cx * 0.3, this.y + 1.5 * s, Bw * 0.62 * s, clamp(1 + P.dy / 60, 0.3, 1.1));
    ctx.save();
    if (this.rot) { ctx.translate(this.x, this.y); ctx.rotate(this.rot); ctx.translate(-this.x, -this.y); }
    // troquel crema de TODA la silueta con sombra suave (una sola pieza de cartulina)
    ctx.save(); ctx.shadowColor = "rgba(30,12,0,0.32)"; ctx.shadowBlur = 10 * S.UNIT; ctx.shadowOffsetY = 5 * S.UNIT; ctx.lineJoin = "round"; ctx.lineWidth = bord * 2; ctx.strokeStyle = LP.crema; ctx.fillStyle = LP.crema;
    silueta.forEach(function (Q) { poli(Q.map(W)); ctx.stroke(); ctx.fill(); });
    ctx.restore();
    var pieza = function (Q, c, luz) { var Wq = Q.map(W), bb = bbox(Wq); poli(Wq); if (luz && ctx.createLinearGradient && /^#/.test(c)) { var g = ctx.createLinearGradient(bb.x0, bb.y0, bb.x0 + (bb.x1 - bb.x0) * 0.3 * f, bb.y1); g.addColorStop(0, PK.tono(c, 0.18)); g.addColorStop(0.55, c); g.addColorStop(1, PK.tono(c, -0.22)); ctx.fillStyle = g; } else ctx.fillStyle = c; ctx.fill(); ctx.strokeStyle = "rgba(40,20,10,0.25)"; ctx.lineWidth = lin; ctx.stroke(); };
    patas.forEach(function (q) { pieza(q.P, q.fondo ? colO : PK.tono(/^#/.test(col) ? col : "#888888", -0.1), false); });
    pieza(aFo.P, colO, false);
    pieza(cuerpo, col, true);
    // panza / cara: banda clara (opcional por diseño)
    if (D.panza && pal.extra && /^#/.test(pal.extra)) { var pz = rrect(-Bw * 0.26, -Bh * 0.42, Bw * 0.52, Bh * 0.32, Bh * 0.14, 4).map(cuerpoLocal); ctx.globalAlpha = 0.55; pieza(pz, pal.extra, false); ctx.globalAlpha = 1; }
    // ojos ^ ^ (la expresión va aquí), mejillas, accesorio
    var ex = P.expr || "feliz", mirada = (Math.sin(this.th) * 0.08 + (P.cabLat || 0) * 0.05) * Bw, eo = Bw * 0.17, ey = -Bh * 0.62, er = Bh * 0.11, cer = this.parp ? parpadeo(t, this.clave) : 0;
    ctx.save(); ctx.strokeStyle = pal.contorno || LP.tinta; ctx.fillStyle = pal.contorno || LP.tinta; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = Math.max(2.5, Bh * 0.065 * s);
    [-1, 1].forEach(function (l) {
      var c = W(cuerpoLocal([l * eo + mirada, ey])), r = er * s, x0 = c[0], y0 = c[1], tipo = ex;
      if (cer > 0.6) tipo = "cerrado"; if (ex === "guino" && l > 0) tipo = "cerrado";
      ctx.beginPath();
      if (tipo === "cerrado") { ctx.moveTo(x0 - r, y0); ctx.lineTo(x0 + r, y0); ctx.stroke(); }
      else if (tipo === "sorpresa" || tipo === "miedo") { ctx.arc(x0, y0, r * (tipo === "miedo" ? 0.45 : 0.72), 0, TAU); ctx.fill(); }
      else if (tipo === "triste") { ctx.moveTo(x0 - r, y0 - r * 0.25 * l); ctx.lineTo(x0 + r, y0 + r * 0.25 * l); ctx.stroke(); }
      else if (tipo === "enojo") { ctx.moveTo(x0 - r, y0 - r * 0.45 * -l); ctx.lineTo(x0 + r, y0 + r * 0.45 * -l); ctx.stroke(); }
      else if (tipo === "esfuerzo") { ctx.moveTo(x0 - r * l * 0.8, y0 - r * 0.6); ctx.lineTo(x0 + r * l * 0.6, y0); ctx.lineTo(x0 - r * l * 0.8, y0 + r * 0.6); ctx.stroke(); }
      else if (tipo === "pensativo" || tipo === "neutral") { ctx.ellipse(x0 + (tipo === "pensativo" ? r * 0.3 : 0), y0 - (tipo === "pensativo" ? r * 0.3 : 0), r * 0.32, r * 0.55, 0, 0, TAU); ctx.fill(); }
      else { ctx.moveTo(x0 - r, y0 + r * 0.45); ctx.lineTo(x0, y0 - r * 0.45); ctx.lineTo(x0 + r, y0 + r * 0.45); ctx.stroke(); }       // ^ (feliz, por defecto)
    });
    if (ex !== "enojo" && ex !== "triste") { ctx.fillStyle = pal.mejillas || "rgba(240,110,120,0.5)"; [-1, 1].forEach(function (l) { var c = W(cuerpoLocal([l * eo * 1.55 + mirada, ey + Bh * 0.17])); ctx.beginPath(); ctx.ellipse(c[0], c[1], Bh * 0.07 * s, Bh * 0.045 * s, 0, 0, TAU); ctx.fill(); }); }
    ctx.restore();
    var acc = this.acc === undefined ? ACC_DEF[D.especie] || "ninguno" : this.acc, top = function (u, dy) { return cuerpoLocal([u * Bw, -Bh + (dy || 0)]); };
    var extra = function (Q, c) { pieza(Q, c, true); };
    var tinta = pal.contorno || LP.tinta;
    if (acc === "orejas-gato" || acc === "orejas-oso" || acc === "orejas-perro" || acc === "antena" || acc === "antenas") {
      [-1, 1].forEach(function (l) {
        if (acc === "antena" && l < 0) return;
        var b = top(acc === "antena" ? 0 : l * 0.3, 1.5), sw = lag * 0.35 * (acc === "orejas-perro" ? 2 : 1) + Math.sin(t * 2.4 + l) * 0.04;
        if (acc === "orejas-gato") extra([[b[0] - Bh * 0.17, b[1]], [b[0] + Math.sin(sw) * Bh * 0.2 + l * Bh * 0.05, b[1] - Bh * 0.3], [b[0] + Bh * 0.17, b[1]]], col);
        else if (acc === "orejas-oso") extra(elipse(b[0] + l * Bh * 0.04, b[1] - Bh * 0.06, Bh * 0.15, Bh * 0.14, 0, 16), col);
        else if (acc === "orejas-perro") extra(rrect(-Bh * 0.09, 0, Bh * 0.18, Bh * 0.42, Bh * 0.09, 4).map(function (q) { var a = l * (0.35 + sw); return [b[0] + l * Bh * 0.05 + q[0] * Math.cos(a) - q[1] * Math.sin(a), b[1] - Bh * 0.06 + q[0] * Math.sin(a) + q[1] * Math.cos(a)]; }), pal.pelo || colO);
        else { var tip = [b[0] + l * Bh * 0.08 + Math.sin(sw * 2) * Bh * 0.18, b[1] - Bh * 0.34]; ctx.save(); ctx.strokeStyle = tinta; ctx.lineWidth = Math.max(2, Bh * 0.04 * s); ctx.lineCap = "round"; var a1 = W(b), a2 = W(tip); ctx.beginPath(); ctx.moveTo(a1[0], a1[1]); ctx.lineTo(a2[0], a2[1]); ctx.stroke(); ctx.restore(); extra(elipse(tip[0], tip[1], Bh * 0.075, Bh * 0.075, 0, 14), pal.extra || LP.dorado); }
      });
    } else if (acc === "gorro") { var g0 = top(0, 0.5); extra(rrect(-Bw * 0.36, -Bh * 0.2, Bw * 0.72, Bh * 0.24, Bh * 0.1, 4).map(function (q) { return [g0[0] + q[0], g0[1] + q[1]]; }), pal.pelo || LP.coral); extra(elipse(g0[0] + Bw * 0.2 + lag * Bh * 0.1, g0[1] - Bh * 0.24, Bh * 0.08, Bh * 0.08, 0, 12), pal.extra || LP.crema); }
    else if (acc === "sombrero") { var s0 = top(0, 0.5); extra(rrect(-Bw * 0.42, -Bh * 0.05, Bw * 0.84, Bh * 0.08, Bh * 0.04, 3).map(function (q) { return [s0[0] + q[0], s0[1] + q[1]]; }), LP.tinta); extra(rrect(-Bw * 0.24, -Bh * 0.34, Bw * 0.48, Bh * 0.3, Bh * 0.06, 3).map(function (q) { return [s0[0] + q[0], s0[1] + q[1] + lag * 2]; }), LP.tinta); }
    else if (acc === "lazo") { var l0 = top(0.28, 1); extra([[l0[0], l0[1]], [l0[0] - Bh * 0.2, l0[1] - Bh * 0.13 + lag * 3], [l0[0] - Bh * 0.2, l0[1] + Bh * 0.1], [l0[0], l0[1]], [l0[0] + Bh * 0.2, l0[1] - Bh * 0.13 - lag * 3], [l0[0] + Bh * 0.2, l0[1] + Bh * 0.1]], LP.coral); }
    if (acc === "lentes") { ctx.save(); ctx.strokeStyle = tinta; ctx.lineWidth = Math.max(2, Bh * 0.035 * s); [-1, 1].forEach(function (l) { var c = W(cuerpoLocal([l * eo + mirada, ey])); ctx.beginPath(); ctx.arc(c[0], c[1], er * 1.7 * s, 0, TAU); ctx.stroke(); }); var a = W(cuerpoLocal([-eo * 0.45 + mirada, ey])), b2 = W(cuerpoLocal([eo * 0.45 + mirada, ey])); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b2[0], b2[1]); ctx.stroke(); ctx.restore(); }
    if (acc === "audifonos") { var h0 = top(-0.5, Bh * 0.3), h1 = top(0.5, Bh * 0.3), hc = top(0, -Bh * 0.12); ctx.save(); ctx.strokeStyle = LP.tinta; ctx.lineWidth = Math.max(3, Bh * 0.06 * s); ctx.lineCap = "round"; var A = W(h0), B = W(h1), C = W(hc); ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.quadraticCurveTo(C[0], C[1] - Bh * 0.2 * s, B[0], B[1]); ctx.stroke(); ctx.restore(); [h0, h1].forEach(function (p) { extra(rrect(p[0] - Bh * 0.07, p[1] - Bh * 0.1, Bh * 0.14, Bh * 0.22, Bh * 0.05, 3), LP.coral); }); }
    pieza(aFr.P, PK.tono(/^#/.test(col) ? col : "#888888", -0.06), false);
    ctx.restore();
    var todos = []; silueta.forEach(function (Q) { Q.forEach(function (p) { todos.push(W(p)); }); });
    var bb2 = bbox(todos, bord); bb2.y0 = Math.min(bb2.y0, W(top(0, -Bh * 0.4))[1]);
    var piesW = [W(pies[0]), W(pies[1])]; piesW.forEach(function (p) { if (p[1] > self.y) p[1] = self.y; });
    return { manoFrente: W(aFr.fin), manoFondo: W(aFo.fin), cabeza: W(cuerpoLocal([0, -Bh * 0.62])), pies: piesW, caja: { x: bb2.x0, y: bb2.y0, w: bb2.x1 - bb2.x0, h: bb2.y1 - bb2.y0 }, agarrado: this._info.agarrado };
  };

  // =================================================================== física simple (forma cerrada: cualquier t se calcula solo)
  PK.fisica = {
    /** Cae desde y0 (en t0) al suelo y rebota. → {y, golpes:[t de cada choque], enSuelo}. o: {g (px/s²), rebote (0..1), v0}. */
    caida: function (t, t0, y0, suelo, o) {
      o = o || {}; var g = o.g || 2600, e = o.rebote === undefined ? 0.45 : o.rebote, v = o.v0 || 0, tt = t - t0, y = y0, golpes = [], tAcum = t0;
      if (tt <= 0) return { y: y0, golpes: golpes, enSuelo: false };
      for (var k = 0; k < 12; k++) {
        var h = suelo - y, tc = (-v + Math.sqrt(v * v + 2 * g * Math.max(0, h))) / g;
        if (tt < tc) return { y: y + v * tt + 0.5 * g * tt * tt, golpes: golpes, enSuelo: false };
        tt -= tc; tAcum += tc; golpes.push(tAcum); var vImp = v + g * tc; v = -vImp * e; y = suelo;
        if (Math.abs(v) < 40) return { y: suelo, golpes: golpes, enSuelo: true };
      }
      return { y: suelo, golpes: golpes, enSuelo: true };
    },
    /** Tiro parabólico: posición en t desde p0 con velocidad v0 (px/s) y gravedad g. */
    tiro: function (t, t0, p0, v0, g) { var tt = Math.max(0, t - t0); g = g === undefined ? 2600 : g; return [p0[0] + v0[0] * tt, p0[1] + v0[1] * tt + 0.5 * g * tt * tt]; },
    /** Aplastar y estirar al chocar: 0 lejos del golpe, 1 en el golpe (decae en d). Usa con PK.aplastar. */
    impacto: function (t, golpes, d) { d = d || 0.14; var m = 0; (golpes || []).forEach(function (tg) { var e = t - tg; if (e >= 0 && e < d) m = Math.max(m, 1 - e / d); }); return m; },
  };
  /** Dibuja fn() aplastado/estirado alrededor de (x, y) (la base del objeto): k > 0 aplasta, k < 0 estira (conserva el volumen). */
  PK.aplastar = function (x, y, k, fn) { var ctx = S.ctx, sx = 1 + k * 0.35, sy = 1 / sx; ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy); ctx.translate(-x, -y); fn(); ctx.restore(); };

  // =================================================================== objetos (props)
  var lw0 = function () { return 3 * S.UNIT; };
  PK.prop = {
    pelota: function (x, y, r, c, o) { o = o || {}; var ctx = S.ctx; if (o.papel) return recorte(elipse(x, y, r, r, 0, 28), c, { key: o.key || "pel" }); ctx.save(); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.lineWidth = lw0(); ctx.strokeStyle = o.contorno || PAL.ink; ctx.stroke(); ctx.strokeStyle = "rgba(255,255,255,0.6)"; ctx.lineWidth = r * 0.12; ctx.beginPath(); ctx.arc(x, y, r * 0.7, (o.rot || 0) - 2.4, (o.rot || 0) - 1.4); ctx.stroke(); ctx.restore(); },
    caja: function (x, y, w, h, c, o) { o = o || {}; var ctx = S.ctx; if (o.papel) return recorte(rect(x - w / 2, y - h, w, h, 6), c, { key: o.key || "caja", pat: pat.rayas("rgba(0,0,0,0.08)", 6, w / 3, Math.PI / 2) }); ctx.save(); ctx.fillStyle = c; ctx.strokeStyle = o.contorno || PAL.ink; ctx.lineWidth = lw0(); ctx.beginPath(); ctx.rect(x - w / 2, y - h, w, h); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.moveTo(x - w / 2, y - h * 0.62); ctx.lineTo(x + w / 2, y - h * 0.62); ctx.stroke(); ctx.restore(); },
    regalo: function (x, y, w, c, cinta, o) { o = o || {}; PK.prop.caja(x, y, w, w * 0.8, c, o); var ctx = S.ctx; ctx.save(); ctx.fillStyle = cinta || PAL.yellow; ctx.fillRect(x - w * 0.08, y - w * 0.8, w * 0.16, w * 0.8); ctx.beginPath(); ctx.ellipse(x - w * 0.14, y - w * 0.86, w * 0.16, w * 0.09, -0.4, 0, TAU); ctx.ellipse(x + w * 0.14, y - w * 0.86, w * 0.16, w * 0.09, 0.4, 0, TAU); ctx.fill(); ctx.restore(); },
    globo: function (x, y, r, c, o) { o = o || {}; var ctx = S.ctx, by = y + Math.sin(S.t * 2 + x) * r * 0.06; ctx.save(); ctx.strokeStyle = PAL.ink; ctx.lineWidth = 2 * S.UNIT; ctx.beginPath(); ctx.moveTo(x, by + r * 1.15); ctx.bezierCurveTo(x + r * 0.3, by + r * 1.6, x - r * 0.3, by + r * 2, x, by + r * 2.6); ctx.stroke(); ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, by, r * 0.86, r * 1.1, 0, 0, TAU); ctx.fill(); ctx.lineWidth = lw0(); ctx.stroke(); ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.beginPath(); ctx.ellipse(x - r * 0.3, by - r * 0.4, r * 0.16, r * 0.28, -0.4, 0, TAU); ctx.fill(); ctx.restore(); return [x, by + r * 2.6]; },
    /** Cartel con texto (el texto vive en el mundo). */
    cartel: function (x, y, w, h, str, o) { o = o || {}; var ctx = S.ctx; ctx.save(); ctx.fillStyle = o.palo || PAL.woodD; ctx.fillRect(x - w * 0.03, y - h * 0.2, w * 0.06, h * 1.4); ctx.restore(); if (o.papel) recorte(rect(x - w / 2, y - h, w, h, 8), o.fondo || PAL.paper, { key: o.key || "cartel" }); else { ctx.save(); ctx.fillStyle = o.fondo || PAL.paper; ctx.strokeStyle = PAL.ink; ctx.lineWidth = lw0(); ctx.beginPath(); ctx.rect(x - w / 2, y - h, w, h); ctx.fill(); ctx.stroke(); ctx.restore(); } texto(str, x, y - h * 0.32, Math.min(h * 0.42, w * 0.8 / Math.max(1, String(str).length) * 1.8), o.color || PAL.ink, { align: "center", fuente: o.fuente || "mano", frac: o.frac }); },
  };

  // ---- props de la tienda de ejemplo: celular con chat (estilo mensajería, sin marca), maletín gris liso, máquina de tarjetas y POS genéricos (sin marca ni logo)
  var rr = function (ctx, x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); };
  /** Cabeza de un diseño del rig centrada en (cx, cy) con alto de cuerpo `tam` (px): para avatares y pegatinas. Devuelve el Monito ya dibujado. */
  function cabezaEn(id, cx, cy, tam, expr, vista) {
    var m = PK.personaje(id).tam(tam).mira(1).vista(vista === undefined ? "frente" : vista); m.parpadeo(false); m.en(0, 0).accion("quieto", 0.35).expresion(expr || "neutral");
    var est = m._esq(m.P), cab = m.aMundo(est.cabeza); m.en(cx - cab[0], cy - cab[1]).accion("quieto", S.t).expresion(expr || "neutral"); m.dibujar(); return m;
  }
  /**
   * Celular de pie con un chat estilo mensajería (verde azulado y globos; sin logo ni marca). (x, y) = centro; w = ancho (alto = 2,05 w). o: {rot,
   * chat: "Aura" (nombre del contacto, por defecto «Aura»), avatar: id del diseño del rig para el avatar (por defecto «loba»), mensajes: [{de: "aura"|"yo", texto}],
   * revela: cuántos mensajes se ven (puede ser fraccionario: el último aparece con pop), escribiendo: true (tres puntos de «escribiendo…»),
   * pegatina: 0..1 (el diseño `avatar` sale de la pantalla creciendo, como pegatina animada; se dibuja encima del celular)}.
   */
  PK.prop.celular = function (x, y, w, o) {
    o = o || {}; var ctx = S.ctx, h = w * 2.05, u = w / 100, ink = PAL.ink, av = o.avatar || "loba", msgs = o.mensajes || [], rev = o.revela === undefined ? msgs.length : o.revela;
    ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot || 0);
    ctx.fillStyle = "rgba(0,0,0,0.16)"; ctx.beginPath(); ctx.ellipse(w * 0.04, h * 0.5 + 2 * u, w * 0.5, 3.5 * u, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "#23262e"; ctx.strokeStyle = ink; ctx.lineWidth = Math.max(2, 2.4 * u); rr(ctx, -w / 2, -h / 2, w, h, w * 0.14); ctx.fill(); ctx.stroke();
    var sx = -w / 2 + w * 0.05, sy = -h / 2 + w * 0.1, sw = w * 0.9, sh = h - w * 0.2;
    ctx.save(); rr(ctx, sx, sy, sw, sh, w * 0.08); ctx.clip();
    ctx.fillStyle = "#e9dfd0"; ctx.fillRect(sx, sy, sw, sh);                                           // fondo del chat
    ctx.fillStyle = "#1f7a6d"; ctx.fillRect(sx, sy, sw, w * 0.3);                                       // barra del contacto
    ctx.fillStyle = "#14110f"; ctx.fillRect(sx, sy + w * 0.3, sw, Math.max(1, u));
    var ax = sx + w * 0.17, ay = sy + w * 0.16; ctx.fillStyle = "#cdbfe8"; ctx.beginPath(); ctx.arc(ax, ay, w * 0.11, 0, TAU); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(ax, ay, w * 0.1, 0, TAU); ctx.clip(); cabezaEn(av, ax, ay + w * 0.005, w * 0.74, "neutral"); ctx.restore();
    texto(o.chat || "Aura", ax + w * 0.16, ay + w * 0.035, w * 0.115, "#ffffff", { fuente: "sans", peso: 700, mano: false });
    texto(o.escribiendo ? "escribiendo..." : "en linea", ax + w * 0.16, ay + w * 0.115, w * 0.065, "rgba(255,255,255,0.8)", { fuente: "sans", peso: 500, mano: false });
    var yy = sy + w * 0.4, mw = sw * 0.78;
    for (var i = 0; i < msgs.length; i++) {
      var vis = clamp(rev - i); if (vis <= 0) break; var m = msgs[i], suya = m.de !== "yo", fs = w * 0.082, lineas = [], pal = String(m.texto).split(" "), cur = "";
      pal.forEach(function (p) { var t2 = cur ? cur + " " + p : p; if (anchoTexto(t2, fs, { fuente: "sans", peso: 500 }) > mw - w * 0.1 && cur) { lineas.push(cur); cur = p; } else cur = t2; }); lineas.push(cur);
      var bw = Math.min(mw, Math.max.apply(null, lineas.map(function (l) { return anchoTexto(l, fs, { fuente: "sans", peso: 500 }); })) + w * 0.12), bh = lineas.length * fs * 1.25 + w * 0.09, bx = suya ? sx + w * 0.04 : sx + sw - bw - w * 0.04;
      ctx.save(); ctx.translate(bx + (suya ? 0 : bw), yy + bh / 2); ctx.scale(0.85 + 0.15 * EZ.o3(vis), 0.85 + 0.15 * EZ.o3(vis)); ctx.translate(-(bx + (suya ? 0 : bw)), -(yy + bh / 2)); ctx.globalAlpha = Math.min(1, vis * 2);
      ctx.fillStyle = suya ? "#ffffff" : "#d4f2c0"; ctx.strokeStyle = "rgba(0,0,0,0.25)"; ctx.lineWidth = Math.max(1, u); rr(ctx, bx, yy, bw, bh, w * 0.05); ctx.fill(); ctx.stroke();
      lineas.forEach(function (l, k) { texto(l, bx + w * 0.06, yy + w * 0.075 + k * fs * 1.25, fs, "#1b1b1b", { fuente: "sans", peso: 500, mano: false }); });
      ctx.restore(); yy += bh + w * 0.05;
    }
    if (o.escribiendo) { ctx.fillStyle = "#ffffff"; rr(ctx, sx + w * 0.04, yy, w * 0.26, w * 0.12, w * 0.05); ctx.fill(); ctx.fillStyle = "#8a8590"; for (var d = 0; d < 3; d++) { ctx.globalAlpha = 0.45 + 0.55 * Math.max(0, Math.sin(S.t * 7 - d * 0.9)); ctx.beginPath(); ctx.arc(sx + w * (0.1 + d * 0.075), yy + w * 0.06, w * 0.02, 0, TAU); ctx.fill(); } ctx.globalAlpha = 1; }
    ctx.fillStyle = "#f4efe6"; ctx.fillRect(sx, sy + sh - w * 0.16, sw, w * 0.16); ctx.strokeStyle = "rgba(0,0,0,0.2)"; ctx.lineWidth = Math.max(1, u); ctx.strokeRect(sx, sy + sh - w * 0.16, sw, w * 0.16);
    ctx.fillStyle = "#ffffff"; rr(ctx, sx + w * 0.05, sy + sh - w * 0.135, sw * 0.7, w * 0.11, w * 0.055); ctx.fill();
    ctx.fillStyle = "#1f7a6d"; ctx.beginPath(); ctx.arc(sx + sw - w * 0.1, sy + sh - w * 0.08, w * 0.065, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#0e0f13"; rr(ctx, -w * 0.12, -h / 2 + w * 0.035, w * 0.24, w * 0.035, w * 0.018); ctx.fill();    // parlante
    ctx.restore();
    var pg = clamp(o.pegatina || 0);
    if (pg > 0) { var e = EZ.o3(pg), tam = w * 1.3 * (0.3 + 0.7 * e); ctx.save(); ctx.globalAlpha = Math.min(1, pg * 3); var mm = PK.personaje(av).tam(tam).mira(1).vista("3/4"); mm.en(x + (o.pegatinaX || 0) * w, y - h * 0.3 - e * h * 0.06).accion("saludar", Math.max(0, S.t - (o.pegatinaT || 0))).expresion("feliz").dibujar(); ctx.restore(); }
  };
  /** Maletín gris liso (sin logo): base centrada en (x, y); w = ancho. o: {color, abierto}. */
  PK.prop.maletin = function (x, y, w, o) {
    o = o || {}; var ctx = S.ctx, h = w * 0.7, c = o.color || "#8a8d94";
    ctx.save(); ctx.fillStyle = "rgba(0,0,0,0.16)"; ctx.beginPath(); ctx.ellipse(x, y + 1, w * 0.52, w * 0.05, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = lw0(); ctx.fillStyle = "#6d7078"; rr(ctx, x - w * 0.16, y - h - w * 0.15, w * 0.32, w * 0.2, w * 0.06); ctx.stroke();      // asa
    ctx.fillStyle = c; rr(ctx, x - w / 2, y - h, w, h, w * 0.09); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "rgba(0,0,0,0.3)"; ctx.lineWidth = lw0() * 0.5; ctx.beginPath(); ctx.moveTo(x - w / 2, y - h * 0.52); ctx.lineTo(x + w / 2, y - h * 0.52); ctx.stroke();
    ctx.fillStyle = "#d7d9de"; ctx.strokeStyle = PAL.ink; ctx.lineWidth = lw0() * 0.6; [-0.3, 0.3].forEach(function (k) { rr(ctx, x + k * w - w * 0.07, y - h * 0.58, w * 0.14, h * 0.13, w * 0.02); ctx.fill(); ctx.stroke(); });
    ctx.fillStyle = "rgba(255,255,255,0.18)"; rr(ctx, x - w * 0.44, y - h * 0.93, w * 0.5, h * 0.1, w * 0.04); ctx.fill();
    ctx.restore();
  };
  /** Máquina de tarjetas portátil genérica (sin marca): (x, y) = base centrada; w = ancho. o: {monto: "$12.500", ok: true (pantalla verde «OK»), rot}. */
  PK.prop.tarjetas = function (x, y, w, o) {
    o = o || {}; var ctx = S.ctx, h = w * 1.9, u = w / 100;
    ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot || 0); ctx.fillStyle = "rgba(0,0,0,0.16)"; ctx.beginPath(); ctx.ellipse(0, 1, w * 0.52, 3 * u, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = lw0(); ctx.fillStyle = "#3a3d44"; rr(ctx, -w / 2, -h, w, h, w * 0.14); ctx.fill(); ctx.stroke();
    ctx.fillStyle = o.ok ? "#4cc27a" : "#cfe6df"; rr(ctx, -w * 0.4, -h * 0.94, w * 0.8, h * 0.28, w * 0.06); ctx.fill(); ctx.stroke();
    texto(o.ok ? "OK" : (o.monto || "$ 0"), 0, -h * 0.94 + h * 0.19, w * (o.ok ? 0.3 : 0.2), "#14110f", { fuente: "sans", align: "center", mano: false });
    ctx.fillStyle = "#d7d9de"; for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++) { rr(ctx, -w * 0.34 + c * w * 0.26, -h * 0.57 + r * h * 0.1, w * 0.2, h * 0.07, w * 0.03); ctx.fill(); }
    ctx.fillStyle = "#4cc27a"; rr(ctx, -w * 0.34, -h * 0.25, w * 0.3, h * 0.07, w * 0.03); ctx.fill(); ctx.fillStyle = "#e0594b"; rr(ctx, w * 0.04, -h * 0.25, w * 0.3, h * 0.07, w * 0.03); ctx.fill();
    ctx.fillStyle = "#14110f"; ctx.fillRect(-w * 0.38, -h * 0.12, w * 0.76, h * 0.03);                                                     // ranura de la tarjeta
    ctx.restore();
  };
  /** POS de mostrador genérico (pantalla con la lista y el total + cajón; sin marca). (x, y) = base centrada; w = ancho. o: {total: "$ 18.400", lineas: ["Pan", "Leche"]}. */
  PK.prop.pos = function (x, y, w, o) {
    o = o || {}; var ctx = S.ctx, u = w / 100, lineas = o.lineas || ["Pan 1 kg", "Leche", "Atun"];
    ctx.save(); ctx.fillStyle = "rgba(0,0,0,0.16)"; ctx.beginPath(); ctx.ellipse(x, y + 1, w * 0.55, 3 * u, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = lw0(); ctx.fillStyle = "#4a4d55"; rr(ctx, x - w * 0.5, y - w * 0.22, w, w * 0.22, w * 0.04); ctx.fill(); ctx.stroke();       // cajón
    ctx.fillStyle = "#6d7078"; rr(ctx, x - w * 0.08, y - w * 0.5, w * 0.16, w * 0.3, w * 0.02); ctx.fill(); ctx.stroke();                                                         // pie
    ctx.fillStyle = "#2c2f36"; rr(ctx, x - w * 0.42, y - w * 0.98, w * 0.84, w * 0.5, w * 0.05); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#e9f3ee"; rr(ctx, x - w * 0.37, y - w * 0.93, w * 0.74, w * 0.4, w * 0.03); ctx.fill();
    ctx.fillStyle = "#1f7a6d"; ctx.fillRect(x - w * 0.37, y - w * 0.93, w * 0.74, w * 0.07);
    lineas.slice(0, 3).forEach(function (l, i) { texto(l, x - w * 0.33, y - w * 0.79 + i * w * 0.075, w * 0.06, "#1b1b1b", { fuente: "sans", peso: 500, mano: false }); });
    ctx.fillStyle = "#14110f"; ctx.fillRect(x - w * 0.37, y - w * 0.58, w * 0.74, Math.max(1, u * 0.8));
    texto(o.total || "$ 0", x + w * 0.33, y - w * 0.545, w * 0.085, "#14110f", { fuente: "sans", align: "right", mano: false });
    ctx.restore();
  };

  // =================================================================== mundo 2D (fondos baratos con paralaje)
  PK.mundo = {
    cielo: function (arriba, abajo) { var ctx = S.ctx; ctx.save(); PK.pantalla(); var g = ctx.createLinearGradient ? ctx.createLinearGradient(0, 0, 0, S.H) : null; if (g) { g.addColorStop(0, arriba); g.addColorStop(1, abajo || arriba); ctx.fillStyle = g; } else ctx.fillStyle = arriba; ctx.fillRect(0, 0, S.W, S.H); ctx.restore(); },
    sol: function (x, y, r, c) { var ctx = S.ctx; ctx.save(); ctx.fillStyle = c || "#ffd23f"; ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.arc(x, y, r * (1.35 + 0.05 * Math.sin(S.t * 2)), 0, TAU); ctx.fill(); ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.restore(); },
    /** Nubes que cruzan (velocidad px/s, paralaje por capa). */
    nubes: function (y, n, c, vel, key) { var ctx = S.ctx, R = RNG("nub", key || "n"); ctx.save(); ctx.fillStyle = c || "rgba(255,255,255,0.9)"; for (var i = 0; i < (n || 4); i++) { var w = R.r(160, 300) * S.UNIT, x = mod(R.r(0, S.W + 400) + S.t * (vel || 30) * R.r(0.6, 1.3), S.W + 400) - 200, yy = y + R.n(80) * S.UNIT; ctx.beginPath(); ctx.ellipse(x, yy, w * 0.5, w * 0.2, 0, 0, TAU); ctx.ellipse(x - w * 0.22, yy - w * 0.1, w * 0.22, w * 0.18, 0, 0, TAU); ctx.ellipse(x + w * 0.15, yy - w * 0.14, w * 0.26, w * 0.2, 0, 0, TAU); ctx.fill(); } ctx.restore(); },
    /** Colinas onduladas desde y hasta abajo; dx = desplazamiento (paralaje: cámara × factor). */
    colinas: function (y, c, amp, key, dx) { var ctx = S.ctx, R = RNG("col", key || "c"), f1 = R.r(0.002, 0.004), f2 = R.r(0.006, 0.01), p1 = R.r(0, TAU); amp = (amp || 60) * S.UNIT; ctx.save(); ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(-50, S.H + 50); for (var x = -50; x <= S.W + 50; x += 20) ctx.lineTo(x, y + Math.sin((x + (dx || 0)) * f1 + p1) * amp + Math.sin((x + (dx || 0)) * f2) * amp * 0.3); ctx.lineTo(S.W + 50, S.H + 50); ctx.closePath(); ctx.fill(); ctx.restore(); },
    suelo: function (y, c, linea) { var ctx = S.ctx; ctx.save(); ctx.fillStyle = c; ctx.fillRect(-2000, y, S.W + 4000, S.H * 2); if (linea !== false) { ctx.strokeStyle = linea || "rgba(0,0,0,0.25)"; ctx.lineWidth = 4 * S.UNIT; ctx.beginPath(); ctx.moveTo(-2000, y); ctx.lineTo(S.W + 2000, y); ctx.stroke(); } ctx.restore(); },
    arbol: function (x, y, s, c, o) { o = o || {}; var ctx = S.ctx, sw = Math.sin(S.t * 1.2 + x * 0.01) * 0.03; if (o.papel) { recorte(rect(x - 14 * s, y - 120 * s, 28 * s, 120 * s, 6), PAL.woodD, { key: "tr" + x }); recorte(elipse(x + sw * 200 * s, y - 170 * s, 80 * s, 90 * s, sw, 26), c || PAL.green, { key: "co" + x }); return; } ctx.save(); ctx.fillStyle = PAL.woodD; ctx.fillRect(x - 12 * s, y - 120 * s, 24 * s, 120 * s); ctx.fillStyle = c || PAL.green; ctx.beginPath(); ctx.ellipse(x + sw * 200 * s, y - 170 * s, 80 * s, 90 * s, sw, 0, TAU); ctx.fill(); ctx.fillStyle = "rgba(255,255,255,0.12)"; ctx.beginPath(); ctx.ellipse(x - 25 * s + sw * 200 * s, y - 200 * s, 30 * s, 26 * s, 0, 0, TAU); ctx.fill(); ctx.restore(); },
    casa: function (x, y, s, c, techo, o) { o = o || {}; var ctx = S.ctx, cut = o.papel ? function (P, col, k) { recorte(P, col, { key: k + x }); } : function (P, col) { ctx.fillStyle = col; ctx.strokeStyle = PAL.ink; ctx.lineWidth = lw0(); ctx.beginPath(); P.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath(); ctx.fill(); ctx.stroke(); }; cut(rect(x - 90 * s, y - 140 * s, 180 * s, 140 * s, 2), c || PAL.cream, "cs"); cut([[x - 110 * s, y - 135 * s], [x, y - 230 * s], [x + 110 * s, y - 135 * s]], techo || PAL.brick, "te"); cut(rect(x - 22 * s, y - 70 * s, 44 * s, 70 * s, 4), PAL.woodD, "pu"); cut(rect(x + 34 * s, y - 112 * s, 40 * s, 36 * s, 3), PAL.sky, "ve"); },
  };

  // =================================================================== activos (imágenes y modelos que la página pasa a la caja; sin red)
  var ACT = {}, AVISOS = [];
  /** La imagen `nombre` (ImageBitmap) o null si no vino. */
  PK.imagen = function (nombre) { var a = ACT[nombre]; return a && a.tipo === "imagen" ? a.v : null; };
  /** Dibuja la imagen ajustada a la caja. o: {ajuste: "cubrir"|"contener", r (radio), al}. Devuelve false si no hay imagen. */
  PK.dibujarImagen = function (nombre, x, y, w, h, o) {
    o = o || {}; var img = PK.imagen(nombre); if (!img) return false; var ctx = S.ctx, iw = img.width, ih = img.height, k = (o.ajuste === "contener" ? Math.min : Math.max)(w / iw, h / ih), dw = iw * k, dh = ih * k;
    ctx.save(); if (o.al !== undefined) ctx.globalAlpha *= o.al; if (o.r || o.ajuste !== "contener") { ctx.beginPath(); if (o.r && ctx.roundRect) ctx.roundRect(x, y, w, h, o.r); else ctx.rect(x, y, w, h); ctx.clip(); }
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); ctx.restore(); return true;
  };
  /** Una celda activa por pista. 'src: null' limpia la pista y no deja la pose anterior debajo. */
  PK.exposicion = function (claves, t, fps) {
    var cuadro = Math.floor(t * (fps || 30) + 1e-8), activa = null;
    for (var i = 0; i < claves.length && claves[i].cuadro <= cuadro; i++) activa = claves[i];
    return activa && (activa.hasta == null || cuadro < activa.hasta) ? activa : null;
  };
  /** Capas de atrás hacia delante. Profundidad 0 = fija; 1 = todo el movimiento de cámara. */
  PK.multiplano = function (camara, capas) {
    var ctx = S.ctx, c = camara || {};
    capas.forEach(function (capa) {
      if (capa.visible === false) return;
      var z = capa.profundidad == null ? 1 : capa.profundidad;
      ctx.save();
      try {
        if (z !== 0) {
          ctx.translate(S.W / 2 + (c.x || 0) * z, S.H / 2 + (c.y || 0) * z);
          var k = 1 + ((c.zoom || 1) - 1) * z;
          ctx.scale(k, k);
          ctx.translate(-S.W / 2, -S.H / 2);
        }
        capa.dibuja();
      } finally { ctx.restore(); }
    });
  };
  PK.avisos = function () { return AVISOS.slice(); };
  /** Nombres de activos que usa un código (para que el motor los lea del disco y se los pase a la caja). Solo literales: PK.imagen("x"), PK.collage.recorte("x"), src: "x.png" (escena de collage), "quaternius/…", "kaykit/…". */
  PK.activosDe = function (codigo) {
    var src = String(codigo || ""), modelos = {}, imagenes = {}, m, re = /["'`]((?:quaternius|kaykit)\/[A-Za-z0-9_.-]+)["'`]/g, ri = /PK\s*\.\s*(?:imagen|dibujarImagen|collage\s*\.\s*(?:recorte|tieneAlfa))\s*\(\s*["'`]([^"'`]{1,300})["'`]/g, rs = /\bsrc\s*:\s*["'`]([^"'`]{1,300}\.(?:png|jpe?g|webp))["'`]/gi, ra = /\.\s*(?:recorte|tieneAlfa)\s*\(\s*["'`]([^"'`]{1,300}\.(?:png|jpe?g|webp))["'`]/gi;
    while ((m = re.exec(src))) modelos[m[1]] = true;
    while ((m = ri.exec(src))) imagenes[m[1]] = true;
    while ((m = rs.exec(src))) imagenes[m[1]] = true;
    while ((m = ra.exec(src))) imagenes[m[1]] = true;
    var mod = Object.keys(modelos);
    if (mod.some(function (x) { return /^quaternius\//.test(x); })) { modelos["quaternius/animaciones"] = true; modelos["quaternius/animaciones2"] = true; }
    if (mod.some(function (x) { return /^kaykit\//.test(x); })) { modelos["kaykit/animaciones-movimiento"] = true; modelos["kaykit/animaciones-general"] = true; }
    return { modelos: Object.keys(modelos).sort(), imagenes: Object.keys(imagenes).sort() };
  };
  /** Solo para la caja: decodifica los activos que mandó la página. lista = {nombre: {tipo: "imagen"|"glb", datos: ArrayBuffer}}. Texturas de GLB SIN red: createImageBitmap(Blob). */
  PK.__cargarActivos = function (lista) {
    var nombres = Object.keys(lista || {}), PT = root.PraderaThree, errores = [];
    return Promise.all(nombres.map(function (n) {
      var a = lista[n];
      if (a.tipo === "imagen") {
        if (!_cib || !_Blob) { errores.push(n + ": no hay createImageBitmap"); return null; }
        return _cib(new _Blob([a.datos])).then(function (b) { ACT[n] = { tipo: "imagen", v: b }; }, function (e) { errores.push(n + ": no se pudo decodificar la imagen (" + (e && e.message || e) + ")"); });
      }
      if (a.tipo === "glb") {
        if (!PT || !PT.GLTFLoader) { errores.push(n + ": los modelos 3D solo funcionan con «estilo»: «3d»"); return null; }
        var loader = new PT.GLTFLoader();
        loader.register(function (parser) { parser.loadImageSource = function (i) { return imagenSinRed(parser, i, PT.THREE, n); }; return { name: "PK_texturas_sin_red" }; });
        return new Promise(function (res) { loader.parse(a.datos, "", function (g) { ACT[n] = { tipo: "glb", v: g }; res(); }, function (e) { errores.push(n + ": " + (e && e.message || e)); res(); }); });
      }
      errores.push(n + ": tipo de activo desconocido «" + a.tipo + "»"); return null;
    })).then(function () { return { ok: !errores.length, errores: errores, avisos: AVISOS.slice() }; });
  };
  function imagenSinRed(parser, i, THREE, n) {
    if (parser.sourceCache[i] !== undefined) return parser.sourceCache[i].then(function (t) { return t.clone(); });
    var def = parser.json.images[i], bytes;
    if (def.bufferView !== undefined) bytes = parser.getDependency("bufferView", def.bufferView);
    else if (/^data:/.test(def.uri || "")) { var b64 = def.uri.split(",")[1] || "", bin = atob(b64), u8 = new Uint8Array(bin.length); for (var k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k); bytes = Promise.resolve(u8.buffer); }
    else { AVISOS.push(n + ": la textura «" + (def.uri || i) + "» es un archivo externo y la caja no tiene red: el modelo queda sin esa textura"); return (parser.sourceCache[i] = Promise.reject(new Error("textura externa"))); }
    var p = bytes.then(function (bv) { return _cib(new _Blob([bv], { type: def.mimeType || "image/png" }), { premultiplyAlpha: "none", colorSpaceConversion: "none" }); }).then(function (bmp) { var tx = new THREE.Texture(bmp); tx.needsUpdate = true; return tx; });
    p.catch(function (e) { AVISOS.push(n + ": no pude decodificar la textura " + i + " (" + (e && e.message || e) + ")"); });
    return (parser.sourceCache[i] = p);
  }
  PK.__activos = ACT;

  // =================================================================== 3D (Quaternius / KayKit) — solo en estilo «3d»
  var CLON = {}, TOON = {}, GRAD = {};
  var familia = function (id) { return id.split("/")[0]; };
  var BIBLIOTECAS = { quaternius: ["quaternius/animaciones", "quaternius/animaciones2"], kaykit: ["kaykit/animaciones-movimiento", "kaykit/animaciones-general"] };
  function marcar(o) { o.traverse(function (x) { x.userData.pkCompartido = true; }); }
  /** Lista de clips disponibles para un personaje (nombres). */
  /**
   * Desenfoque de movimiento 2D: dibuja fn(tt, k) en `n` instantes del obturador (de t - obturador a t); los anteriores van tenues y el último opaco.
   * Para lo que cruza rápido el cuadro (un golpe, un lanzamiento, una entrada): PK.desenfoque(ctx, t, function (tt) { dibujarPelota(tt); }, { n: 4, obturador: 1 / 20 }).
   */
  PK.desenfoque = function (ctx, t, fn, o) { o = o || {}; var n = clamp(Math.round(o.n || 4), 2, 8), ob = o.obturador === undefined ? 1 / 24 : o.obturador, a0 = ctx.globalAlpha; for (var i = 0; i < n; i++) { var k = (i + 1) / n; ctx.globalAlpha = a0 * (i === n - 1 ? 1 : (o.fuerza === undefined ? 0.4 : o.fuerza) * k); fn(t - ob * (1 - k), k); } ctx.globalAlpha = a0; };
  PK.q3d = {};
  PK.q3d.clips = function (id) {
    var out = [], libs = BIBLIOTECAS[familia(id)] || [];
    [id].concat(libs).forEach(function (n) { var a = ACT[n]; if (a && a.tipo === "glb") a.v.animations.forEach(function (c) { if (out.indexOf(c.name) < 0) out.push(c.name); }); });
    return out;
  };
  function buscarClip(id, nombre) {
    var libs = [id].concat(BIBLIOTECAS[familia(id)] || []), todos = [];
    libs.forEach(function (n) { var a = ACT[n]; if (a && a.tipo === "glb") todos = todos.concat(a.v.animations); });
    var low = String(nombre).toLowerCase();
    return todos.filter(function (c) { return c.name === nombre; })[0] || todos.filter(function (c) { return c.name.toLowerCase() === low; })[0] || todos.filter(function (c) { return c.name.toLowerCase().indexOf(low) >= 0; })[0] || null;
  }
  /** Material toon (3 tonos) con el mismo color/mapa; cacheado. */
  function toonDe(THREE, m, tonos) {
    var k = m.uuid + ":" + (tonos || 3); if (TOON[k]) return TOON[k];
    var gk = tonos || 3, gm = GRAD[gk];
    // Rampa con sombra TEÑIDA (fría y luminosa) en vez de gris oscuro: el tono de sombra conserva la saturación del color en vez de apagarlo.
    if (!gm) { var d = new Uint8Array(gk * 4), SOMBRA_TOON = [118, 128, 168]; for (var i = 0; i < gk; i++) { var u = i / (gk - 1); for (var ch = 0; ch < 3; ch++) d[i * 4 + ch] = Math.round(SOMBRA_TOON[ch] + (255 - SOMBRA_TOON[ch]) * u); d[i * 4 + 3] = 255; } gm = GRAD[gk] = new THREE.DataTexture(d, gk, 1, THREE.RGBAFormat); gm.minFilter = gm.magFilter = THREE.NearestFilter; gm.needsUpdate = true; }
    var t = new THREE.MeshToonMaterial({ color: m.color ? m.color.clone() : new THREE.Color(0xffffff), map: m.map || null, gradientMap: gm, transparent: m.transparent, alphaTest: m.alphaTest, side: m.side });
    t.userData.pkCompartido = true; return (TOON[k] = t);
  }
  /**
   * Un personaje 3D animado, agregado a la escena. id = "quaternius/hombre" | "quaternius/mujer" | "kaykit/caballero" | "kaykit/maga" | "kaykit/picara".
   * o: { clip: "Walk_Loop", t (s del clip), pos: [x, y, z], rotY, escala, clave (para dos copias del mismo modelo), mezcla: [{clip, t, peso}], unaVez (no repite), toon: true|{tonos}, tinte: {"nombre material": "#hex"} }
   * Devuelve el objeto (o null si el modelo no vino: el resto de la escena se dibuja igual).
   */
  PK.q3d.personaje = function (THREE, escena, id, o) {
    o = o || {}; var a = ACT[id]; if (!a || a.tipo !== "glb") { if (AVISOS.indexOf("falta " + id) < 0) AVISOS.push("falta " + id); return null; }
    var PT = root.PraderaThree, key = o.clave || id, c = CLON[key];
    if (!c) {
      var obj = PT.SkeletonUtils.clone(a.v.scene); marcar(obj); obj.userData.huesos = {};
      obj.traverse(function (x) { if (x.isBone) obj.userData.huesos[x.name] = x; if (x.isMesh) { x.frustumCulled = false; x.castShadow = o.sombra !== false; if (o.toon !== false) { var mats = Array.isArray(x.material) ? x.material : [x.material], nm = mats.map(function (m) { var tm = toonDe(THREE, m, o.toon && o.toon.tonos); if (o.tinte && o.tinte[m.name]) { tm = tm.clone(); tm.color.set(o.tinte[m.name]); tm.userData.pkCompartido = true; } return tm; }); x.material = Array.isArray(x.material) ? nm : nm[0]; } } });
      c = CLON[key] = { obj: obj, mixer: new THREE.AnimationMixer(obj) };
    }
    var capas = [{ clip: o.clip || (familia(id) === "kaykit" ? "Idle_A" : "Idle_Loop"), t: o.t === undefined ? S.t : o.t, peso: 1 }].concat(o.mezcla || []);
    c.mixer.stopAllAction();
    var suma = capas.reduce(function (s2, k) { return s2 + (k.peso === undefined ? 1 : k.peso); }, 0) || 1;
    capas.forEach(function (k) {
      var clip = buscarClip(id, k.clip); if (!clip) { if (AVISOS.indexOf("clip " + k.clip) < 0) AVISOS.push("clip " + k.clip + " no existe en " + id); return; }
      var ac = c.mixer.clipAction(clip); ac.reset(); ac.enabled = true; ac.setEffectiveWeight((k.peso === undefined ? 1 : k.peso) / suma);
      if (o.unaVez || k.unaVez) { ac.setLoop(THREE.LoopOnce, 1); ac.clampWhenFinished = true; }
      ac.play(); ac.time = (o.unaVez || k.unaVez) ? clamp(k.t === undefined ? S.t : k.t, 0, clip.duration - 1e-3) : mod(k.t === undefined ? S.t : k.t, clip.duration);
    });
    c.mixer.update(0);
    var p = o.pos || [0, 0, 0]; c.obj.position.set(p[0], p[1], p[2]); c.obj.rotation.set(0, o.rotY || 0, 0); c.obj.scale.setScalar(o.escala || 1);
    escena.add(c.obj); c.obj.updateMatrixWorld(true);
    return c.obj;
  };
  /** Posición en el mundo de un hueso (p. ej. "hand_r", "Head", "hand.r" en KayKit). */
  PK.q3d.hueso = function (THREE, obj, nombre) { var h = obj && obj.userData.huesos && (obj.userData.huesos[nombre] || obj.userData.huesos[nombre.replace("_", ".")] || obj.userData.huesos[nombre.replace(".", "_")]); if (!h) return null; obj.updateMatrixWorld(true); return h.getWorldPosition(new THREE.Vector3()); };
  /** IK por CCD sobre una cadena de huesos (de la punta a la raíz) para que la punta llegue a `objetivo` [x,y,z]. Encima del clip. */
  PK.q3d.alcanzar = function (THREE, obj, cadena, objetivo, o) {
    o = o || {}; if (!obj) return false; var H = obj.userData.huesos, bones = cadena.map(function (n) { return H[n]; }).filter(Boolean); if (bones.length < 2) return false;
    var fin = bones[0], tg = new THREE.Vector3(objetivo[0], objetivo[1], objetivo[2]), pe = new THREE.Vector3(), pb = new THREE.Vector3(), q = new THREE.Quaternion(), qi = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), peso = o.peso === undefined ? 1 : o.peso;
    for (var it = 0; it < (o.iter || 10); it++) for (var i = 1; i < bones.length; i++) {
      var b = bones[i]; obj.updateMatrixWorld(true); fin.getWorldPosition(pe); b.getWorldPosition(pb);
      v1.subVectors(pe, pb).normalize(); v2.subVectors(tg, pb).normalize(); var ang = Math.acos(clamp(v1.dot(v2), -1, 1)); if (ang < 1e-4) continue;
      q.setFromUnitVectors(v1, v2); b.getWorldQuaternion(qi); var qw = q.multiply(qi); var pq = new THREE.Quaternion(); if (b.parent) b.parent.getWorldQuaternion(pq); b.quaternion.slerp(pq.invert().multiply(qw), peso);
    }
    obj.updateMatrixWorld(true); return true;
  };
  /** Pone un objeto en la mano (u otro hueso) del personaje este cuadro. */
  PK.q3d.sostener = function (THREE, obj, hueso, cosa, offset) { var H = obj && obj.userData.huesos && obj.userData.huesos[hueso]; if (!H || !cosa) return false; obj.updateMatrixWorld(true); H.getWorldPosition(cosa.position); if (offset) cosa.position.add(new THREE.Vector3(offset[0], offset[1], offset[2])); return true; };
  /** Luz de estudio suave (hemisférica + sol) con los colores del video. */
  PK.q3d.luces = function (THREE, escena, paleta, o) { o = o || {}; paleta = paleta || S.paleta; var h = new THREE.HemisphereLight(new THREE.Color(paleta.texto || "#ffffff"), new THREE.Color(paleta.fondo || "#202020"), o.ambiente === undefined ? 1.6 : o.ambiente); escena.add(h); var d = new THREE.DirectionalLight(0xffffff, o.sol === undefined ? 2.2 : o.sol); var c0 = o.centro || [0, 0, 0]; d.position.set(c0[0] + (o.dir ? o.dir[0] : 3), c0[1] + (o.dir ? o.dir[1] : 6), c0[2] + (o.dir ? o.dir[2] : 4)); d.target.position.set(c0[0], c0[1], c0[2]); escena.add(d.target); escena.add(d);
    // SOMBRAS PROYECTADAS (o.sombras: false las apaga): el sol proyecta sobre un área de `area` m alrededor de `centro`; la proyectan los personajes y las mallas con castShadow, la recibe el suelo.
    if (o.sombras !== false) { var ar = o.area || 7, sc = d.shadow.camera; d.castShadow = true; d.shadow.mapSize.set(1024, 1024); sc.left = -ar; sc.right = ar; sc.top = ar; sc.bottom = -ar; sc.near = 0.5; sc.far = 40; sc.updateProjectionMatrix(); d.shadow.bias = -0.0006; d.shadow.normalBias = 0.04; d.shadow.radius = 3; }
    return d; };
  /** Suelo circular de color: recibe las sombras proyectadas. */
  PK.q3d.suelo = function (THREE, escena, color, radio) { var m = new THREE.Mesh(new THREE.CircleGeometry(radio || 30, 48), new THREE.MeshToonMaterial({ color: new THREE.Color(color || "#6aa84f") })); m.material.userData.outlineParameters = { visible: false }; m.rotation.x = -Math.PI / 2; m.receiveShadow = true; escena.add(m); return m; };
  /** Malla toon lista (proyecta sombra): PK.q3d.malla(THREE, escena, new THREE.BoxGeometry(1, 1, 1), paleta.acento, { pos, rot, escala, recibe, brillo }). brillo = emisivo 0..1 (pantallas, luces: alimenta el resplandor). */
  PK.q3d.malla = function (THREE, escena, geo, color, o) { o = o || {}; var mt = new THREE.MeshToonMaterial({ color: new THREE.Color(color || S.paleta.acento) }); if (o.brillo) { mt.emissive = new THREE.Color(color || S.paleta.acento); mt.emissiveIntensity = o.brillo; } var m = new THREE.Mesh(geo, mt); if (o.pos) m.position.set(o.pos[0], o.pos[1], o.pos[2]); if (o.rot) m.rotation.set(o.rot[0], o.rot[1], o.rot[2]); if (o.escala !== undefined) { if (Array.isArray(o.escala)) m.scale.set(o.escala[0], o.escala[1], o.escala[2]); else m.scale.setScalar(o.escala); } m.castShadow = o.sombra !== false; m.receiveShadow = !!o.recibe; escena.add(m); return m; };
  /**
   * Acabado del cuadro 3D (lo aplica el motor al renderizar): o = { contorno: 0..2 (línea de tinta en todo lo toon), tinta: "#hex", resplandor: 0..1 (halo de lo claro; úsalo con fondo oscuro),
   * umbral, radio, vineta: 0..0.6, exposicion: 0.6..1.6 (curva de cine; cambia un poco los colores de la paleta) }.
   */
  PK.q3d.acabado = function (escena, o) { escena.userData.acabado = Object.assign({}, escena.userData.acabado || {}, o || {}); return escena; };
  /** Sombra de contacto (disco oscuro bajo el personaje). */
  PK.q3d.sombra = function (THREE, escena, pos, r) { var m = new THREE.Mesh(new THREE.CircleGeometry(r || 0.45, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false })); m.material.userData.outlineParameters = { visible: false }; m.rotation.x = -Math.PI / 2; m.position.set(pos[0], 0.01, pos[2]); escena.add(m); return m; };
  /** Coloca la cámara: o = {pos:[x,y,z], mira:[x,y,z], fov}. */
  PK.q3d.camara = function (camara, o) { if (o.fov) { camara.fov = o.fov; camara.updateProjectionMatrix(); } camara.position.set(o.pos[0], o.pos[1], o.pos[2]); camara.lookAt(o.mira[0], o.mira[1], o.mira[2]); return camara; };
  /** Cámara que sigue a un punto: distancia, alto, ángulo (rad, alrededor del eje Y) y órbita (rad/s). */
  PK.q3d.seguir = function (camara, objetivo, o) { o = o || {}; var a = (o.angulo || 0) + (o.orbita || 0) * S.t, d = o.dist || 4, h = o.alto === undefined ? 1.6 : o.alto; return PK.q3d.camara(camara, { pos: [objetivo[0] + Math.sin(a) * d, objetivo[1] + h, objetivo[2] + Math.cos(a) * d], mira: [objetivo[0], objetivo[1] + (o.altoMira === undefined ? 1 : o.altoMira), objetivo[2]], fov: o.fov }); };
  /** Recorre un camino (lista de puntos [x, z]) entre t0 y t1: posición y rumbo (rotY) del personaje. */
  /**
   * o: { arranque, frenado } = fracción del tramo en que acelera / frena (por defecto 0 y 0,15: llega frenando, no se clava), giro = metros de curva en cada esquina (0,6).
   * Devuelve además: vel (m/s en este instante), paso (segundos de clip de caminata recorridos a 1,4 m/s: úsalo como `t` del clip y los pies no patinan) y
   * quieto (peso para mezclar el clip Idle: 0 andando, sube al frenar).
   */
  PK.q3d.camino = function (puntos, t, t0, t1, o) {
    o = o || {}; var a = clamp(o.arranque === undefined ? 0 : o.arranque, 0, 0.5), f = clamp(o.frenado === undefined ? 0.15 : o.frenado, 0, 0.5), vm = 1 / (1 - a / 2 - f / 2);
    var perfil = function (x) { x = clamp(x, 0, 1); if (x < a) return vm * x * x / (2 * a); if (x <= 1 - f) return vm * (x - a / 2); var r2 = 1 - x; return 1 - vm * r2 * r2 / (2 * f); };       // velocidad trapezoidal integrada
    var x0 = seg(t, t0, t1), u = perfil(x0), P2 = puntos.map(function (p) { return [p[0], p[1]]; }), L = largo(P2), p = puntoEn(P2, u);
    var g = (o.giro === undefined ? 0.6 : o.giro) / Math.max(0.01, L), pa = puntoEn(P2, Math.max(0, u - g / 2)), pb = puntoEn(P2, Math.min(1, u + Math.max(g / 2, 0.002))), r = Math.atan2(pb[0] - pa[0], pb[1] - pa[1]);       // rumbo entre un punto atrás y uno adelante: la esquina se dobla en curva
    var dur = Math.max(1e-3, t1 - t0), vel = (t < t0 || t > t1) ? 0 : (x0 < a ? vm * x0 / a : x0 <= 1 - f ? vm : vm * (1 - x0) / f) * L / dur, k = clamp(vel / Math.max(0.01, vm * L / dur), 0, 1);
    return { pos: [p[0], 0, p[1]], rotY: isFinite(r) ? r : 0, avance: u * L, vel: vel, paso: u * L / 1.4, quieto: Math.min(50, (1 - k) / (k + 1e-3)) };
  };
  /** El CCDIKSolver de three (para cadenas definidas a mano). */
  Object.defineProperty(PK.q3d, "CCDIKSolver", { get: function () { return root.PraderaThree && root.PraderaThree.CCDIKSolver; } });

  // =================================================================== COLLAGE «pradera.collage/1»: recortes ESTÁTICOS superpuestos que se mueven en stop-motion
  /*
   * Ficha de estilo medida en un reel de referencia:
   *  · Recortes de foto con borde blanco de sticker (6–12 px) y sombra suave abajo-derecha; tiras de papel con borde RASGADO y fibra blanca; fotos con marco.
   *  · Las piezas NO se deforman: solo cambian posición, giro y escala. Entran deslizando con sobrepaso, cayendo o con «pop», y quedan flotando apenas.
   *  · El papel «hierve» en dos (12 cambios/s): grano y jitter de 1–3 px cambian cada 2 cuadros aunque la pieza esté quieta.
   *  · Capas a distintas profundidades (cielo, edificios, sujeto, flores) con paralaje al mover la cámara; textura de papel/cartulina en todo el fondo.
   *  · Texto: titulares de letras recortadas (cada letra un papel, fuente y giro distintos) y etiquetas de papel; paleta crema + rosa polvo + cielo + ciruela.
   * Todo es determinista: el tiempo se cuantiza a `fps` (8 o 12) y el jitter sale de RNG(clave, cuadro, semilla). Mismo t = mismos píxeles.
   * Imágenes: llegan como bytes (activos del kit, igual que Quaternius). PNG con alfa → recorte por su silueta (borde de sticker por dilatación); foto sin
   * alfa → recorte por forma («tijera», «rasgado», «foto», «rect», «circulo» o un polígono). Lo pesado (borde, trama, grano) se hornea UNA vez por pieza.
   */
  // Ámbito propio: sus nombres (recorte, pieza, fondo…) no pisan los del papel recortado ni del rig (las funciones se elevan en el mismo ámbito).
  var collageReinicio = function () { /* se define abajo */ };
  (function () {
    var CPAL = { crema: "#efe5d3", cartulina: "#e8dcc6", kraft: "#c9a57a", rosa: "#e9a7b4", rosaP: "#f6d3da", cielo: "#9cc3e0", cieloP: "#d5e7f2", ciruela: "#3b1f3a", tinta: "#2a1d18", oliva: "#8a9a5b", mostaza: "#d9a441", rojo: "#c8443a", blanco: "#fbf8f1", noche: "#26315f", verde: "#6f9a6a" };
    var CFUENTES = ["Georgia, 'Times New Roman', serif", "'Arial Black', Impact, sans-serif", "'Courier New', Consolas, monospace", "Impact, 'Arial Narrow', sans-serif", "'Trebuchet MS', 'Segoe UI', sans-serif", "'Times New Roman', Georgia, serif", "Verdana, 'Segoe UI', sans-serif", "'Segoe Print', 'Comic Sans MS', cursive"];
    var CF = { fps: 12, semilla: 1, cam: [0, 0, 1] }, _laminas = {}, _laminasOrden = [], _alfas = {}, LAMINAS_MAX = 24;
    /** Reinicia el estado del collage (lo llama PK.cuadro en cada cuadro: nada queda pegado del cuadro anterior). */
    collageReinicio = function () { CF.fps = 12; CF.semilla = 1; CF.cam = [0, 0, 1]; };
    /** Fija los cuadros por segundo del stop-motion (8 o 12) y la semilla del jitter para lo que se dibuje después. */
    function config(o) { o = o || {}; if (o.fps) CF.fps = Math.max(1, Math.min(30, +o.fps)); if (o.semilla !== undefined) CF.semilla = o.semilla; return { fps: CF.fps, semilla: CF.semilla }; }
    var cfps = function (o) { return (o && o.fps) || CF.fps; };
    /** Tiempo cuantizado al stop-motion: floor(t·fps)/fps (12 fps = «en dos» a 24). */
    function tq(o, t) { var f = cfps(o); t = t === undefined ? S.t : t; return Math.floor(t * f + 1e-6) / f; }
    /** Índice del cuadro de stop-motion. */
    function nCuadro(o) { return Math.floor(S.t * cfps(o) + 1e-6); }
    /** Temblor determinista de una pieza en ESTE cuadro de stop-motion: {x, y, r}. o: {amp (px, 2,5), giro (rad, 0,012), fps}. */
    function jitter(key, o) { o = o || {}; var R = RNG("cj", key, nCuadro(o), CF.semilla), a = (o.amp === undefined ? 2.5 : o.amp) * S.UNIT, g = o.giro === undefined ? 0.012 : o.giro; return { x: R.n(a), y: R.n(a), r: R.n(g) }; }
    /** Cámara del collage: desplaza (dx, dy) y acerca (zoom) con paralaje por capa (las capas profundas se mueven menos). */
    function camaraC(dx, dy, zoom) { CF.cam = [dx || 0, dy || 0, zoom || 1]; }
    /** Paralaje de una capa (0 = fondo lejano, 1 = frente) para el punto (x, y): → {x, y, s}. */
    function capa(p, x, y) {
      p = p === undefined ? 0.5 : p; var c = CF.cam, s = 1 + (c[2] - 1) * p;
      return { x: S.W / 2 + (x - S.W / 2) * s - c[0] * p, y: S.H / 2 + (y - S.H / 2) * s - c[1] * p, s: s };
    }

    // ---------------------------------------------------------------- formas (coordenadas locales centradas en 0,0)
    function fRect(w, h) { return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]; }
    /** Recorte «a tijera»: polígono de 8–12 lados rectos alrededor de la caja (un corte de tijera, no una curva). o: {lados, k (cuánto entra, 0,12)}. */
    function tijera(w, h, key, o) {
      o = o || {}; var R = RNG("tij", key, CF.semilla), n = o.lados || R.i(8, 12), a0 = R.r(0, TAU), k = o.k === undefined ? 0.12 : o.k, P = [];
      for (var i = 0; i < n; i++) {
        var a = a0 + (i + R.n(0.3)) / n * TAU, c = Math.cos(a), s = Math.sin(a), e = 5, r = 1 / Math.pow(Math.pow(Math.abs(c), e) + Math.pow(Math.abs(s), e), 1 / e);
        var rr = r * (1 - R.r(0, k)); P.push([c * rr * w / 2, s * rr * h / 2]);
      }
      return P;
    }
    /** Cuadrilátero torcido (papelito de una letra, etiqueta): cada esquina se corre hasta k·min(w, h). */
    function cuadrilatero(w, h, key, k) { var R = RNG("cua", key, CF.semilla), m = Math.min(w, h) * (k === undefined ? 0.08 : k); return fRect(w, h).map(function (p) { return [p[0] + R.n(m), p[1] + R.n(m)]; }); }
    /** Normal hacia afuera de cada punto de un contorno cerrado. */
    function normales(Q) {
      var n = Q.length, area = 0, i, out = new Array(n); for (i = 0; i < n; i++) { var p = Q[i], q = Q[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
      var sg = area > 0 ? 1 : -1;
      for (i = 0; i < n; i++) { var a = Q[(i - 1 + n) % n], b = Q[(i + 1) % n], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1; out[i] = [ty / l * sg, -tx / l * sg]; }
      return out;
    }
    /** Borde RASGADO (estático: el papel no cambia de forma): ruido grueso + diente fino a lo largo del contorno. amt en px (6), paso de muestreo (4). */
    function rasgar(P, key, amt, paso) {
      amt = amt === undefined ? 6 : amt; var Q = remuestrear(P, true, paso || 4), n = Q.length, N = normales(Q), R = RNG("ras", key, CF.semilla), m = Math.max(3, Math.round(n / 7)), lo = [], i;
      for (i = 0; i < m; i++) lo.push(R.n(1));
      return Q.map(function (p, j) { var u = j / n * m, i0 = Math.floor(u), f = smooth(0, 1, u - i0), low = lerp(lo[i0 % m], lo[(i0 + 1) % m], f), d = amt * (0.55 * low + 0.45 * R.n(1)); return [p[0] + N[j][0] * d, p[1] + N[j][1] * d]; });
    }
    function poligono(g, P) { g.beginPath(); if (!P.length) return; g.moveTo(P[0][0], P[0][1]); for (var i = 1; i < P.length; i++) g.lineTo(P[i][0], P[i][1]); g.closePath(); }
    /** Forma de una pieza: {sil (silueta: lo que lleva sombra y borde), dentro (lo que muestra la imagen o el color)}. */
    function formaPieza(forma, w, h, key, o) {
      if (Array.isArray(forma)) return { sil: forma, dentro: forma };
      if (forma === "rect") return { sil: fRect(w, h), dentro: fRect(w, h) };
      if (forma === "circulo") { var E = elipse(0, 0, w / 2, h / 2, 0, 48); return { sil: E, dentro: E }; }
      if (forma === "foto") { var m = Math.min(w, h) * (o.marco === undefined ? 0.05 : o.marco), pb = o.polaroid ? Math.min(w, h) * 0.16 : m, F = fRect(w - 2 * m, h - m - pb); return { sil: fRect(w, h), dentro: F.map(function (p) { return [p[0], p[1] + (m - pb) / 2]; }), marco: true }; }
      if (forma === "rasgado") { var a = (o.rasgado === undefined ? 6 : o.rasgado), fib = (o.fibra === undefined ? 5 : o.fibra); return { sil: rasgar(fRect(w, h), key + "s", a * 1.2), dentro: rasgar(fRect(w - 2 * fib, h - 2 * fib), key + "d", a), fibra: true }; }
      var T = tijera(w, h, key, o); return { sil: T, dentro: T };      // «tijera» (por defecto)
    }

    // ---------------------------------------------------------------- texturas
    var _tramas = {};
    function baldosaTrama(paso, color, rad) {
      if (!_OC) return null; var k = paso + "|" + color + "|" + rad; if (_tramas[k]) return _tramas[k];
      var n = Math.max(2, Math.round(paso)), c = new _OC(n, n), g = c.getContext("2d"); g.fillStyle = color; g.beginPath(); g.arc(n / 2, n / 2, rad, 0, TAU); g.fill();
      return (_tramas[k] = c);
    }
    /** Trama de puntos (halftone) sobre la caja bb en el contexto g (respeta el recorte activo). o: {paso (10), color, al (0,22), r (radio relativo 0,3), ang}. */
    function tramaEn(g, bb, o) {
      o = o || {}; var paso = o.paso || 10, col = o.color || "rgba(40,25,30,1)", rad = paso * (o.r === undefined ? 0.3 : o.r), b = baldosaTrama(paso, col, rad);
      g.save(); g.globalAlpha = o.al === undefined ? 0.22 : o.al;
      if (b && g.createPattern) { var p = g.createPattern(b, "repeat"); g.translate(bb.x0, bb.y0); g.rotate(o.ang === undefined ? 0.26 : o.ang); g.fillStyle = p; var L = Math.hypot(bb.x1 - bb.x0, bb.y1 - bb.y0); g.fillRect(-L, -L, 3 * L, 3 * L); }
      else { g.fillStyle = col; g.beginPath(); var cnt = 0; for (var y = bb.y0; y < bb.y1 && cnt < 1500; y += paso) for (var x = bb.x0; x < bb.x1 && cnt < 1500; x += paso, cnt++) { g.moveTo(x + rad, y); g.arc(x, y, rad, 0, TAU); } g.fill(); }
      g.restore();
    }
    /** Grano de papel (con la baldosa del kit) y unas fibras sobre la caja bb del contexto g. */
    function papelEn(g, bb, key, k) {
      var v = (nCuadro() + (hash(key) & 7)) % 3, b = baldosaGrano(v);        // el grano «hierve» al ritmo del stop-motion
      if (b && g.createPattern) { g.save(); g.globalAlpha = Math.min(1, k === undefined ? 0.8 : k); g.fillStyle = g.createPattern(b, "repeat"); g.fillRect(bb.x0, bb.y0, bb.x1 - bb.x0, bb.y1 - bb.y0); g.restore(); }
      else { var Rg = RNG("pg", key, v), ng = Math.min(400, Math.floor((bb.x1 - bb.x0) * (bb.y1 - bb.y0) / 2500)); g.save(); g.fillStyle = "rgba(50,30,15,0.10)"; g.beginPath(); for (var q = 0; q < ng; q++) g.rect(Rg.r(bb.x0, bb.x1), Rg.r(bb.y0, bb.y1), 1.6, 1.6); g.fill(); g.restore(); }
      var R = RNG("fib", key), n = Math.min(30, Math.round((bb.x1 - bb.x0) * (bb.y1 - bb.y0) / 40000) + 3);
      g.save(); g.strokeStyle = "rgba(120,95,70,0.10)"; g.lineWidth = 1; g.beginPath();
      for (var i = 0; i < n; i++) { var x = R.r(bb.x0, bb.x1), y = R.r(bb.y0, bb.y1), a = R.r(0, TAU), l = R.r(8, 30); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + 0.6) * l * 0.5, y + Math.sin(a + 0.6) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); }
      g.stroke(); g.restore();
    }
    /** Trama por luminancia de lo YA dibujado en g (fotos «de revista»): puntos más grandes donde es oscuro. Solo en lienzos con getImageData. */
    function tramaLuminancia(g, ancho, alto, o) {
      if (!g.getImageData) return; var paso = o.paso || 8, d; try { d = g.getImageData(0, 0, ancho, alto).data; } catch (e) { return; }
      g.save(); g.globalCompositeOperation = "source-atop"; g.fillStyle = "rgba(255,250,240," + (o.aclarar === undefined ? 0.28 : o.aclarar) + ")"; g.fillRect(0, 0, ancho, alto);
      g.fillStyle = o.color || "rgba(45,25,35,0.62)"; g.beginPath();
      for (var y = paso / 2, fila = 0; y < alto; y += paso * 0.87, fila++) for (var x = paso / 2 + (fila % 2) * paso / 2; x < ancho; x += paso) {
        var i = (Math.floor(y) * ancho + Math.floor(x)) * 4; if (d[i + 3] < 128) continue;
        var lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255, r = paso * 0.56 * Math.sqrt(1 - lum); if (r < 0.4) continue;
        g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU);
      }
      g.fill(); g.restore();
    }

    // ---------------------------------------------------------------- la pieza
    var SOMBRA = { dura: { c: "rgba(35,22,15,0.38)", b: 0, x: 7, y: 9 }, suave: { c: "rgba(35,22,15,0.32)", b: 16, x: 4, y: 10 } };
    function ponerSombra(g, tipo, k) { var s = SOMBRA[tipo === true ? "suave" : tipo]; if (!s) return; k = k || 1; g.shadowColor = s.c; g.shadowBlur = s.b * S.UNIT; g.shadowOffsetX = s.x * S.UNIT * k; g.shadowOffsetY = s.y * S.UNIT * k; }
    /** ¿La imagen trae transparencia de verdad (≥ 2 % de píxeles con alfa < 128)? Se mide una vez por imagen. */
    function tieneAlfa(nombre) {
      if (_alfas[nombre] !== undefined) return _alfas[nombre]; var img = PK.imagen(nombre); if (!img || !_OC) return false;
      var c = new _OC(64, 64), g = c.getContext("2d"); g.drawImage(img, 0, 0, 64, 64); var d = g.getImageData(0, 0, 64, 64).data, n = 0; for (var i = 3; i < d.length; i += 4) if (d[i] < 128) n++;
      return (_alfas[nombre] = n / 4096 >= 0.02);
    }
    /** Dibuja la imagen ajustada a la caja w×h centrada en 0,0. o: {ajuste: cubrir|contener, encuadre: [fx, fy] (0..1), zoom}. */
    function imagenEnCaja(g, img, w, h, o) {
      var iw = img.width, ih = img.height, k = (o.ajuste === "contener" ? Math.min : Math.max)(w / iw, h / ih) * (o.zoom || 1), dw = iw * k, dh = ih * k, en = o.encuadre || [0.5, 0.5];
      g.drawImage(img, -w / 2 + (w - dw) * en[0], -h / 2 + (h - dh) * en[1], dw, dh);
    }
    /**
     * Pinta una pieza en el contexto g (ya trasladado/girado a su centro). relleno = color CSS o {img}. o: {borde (px de sticker), bordeColor, sombra:
     * "suave"|"dura"|false, papel (grano, true), trama (true|{paso, color, al}: puntos encima), linea}.
     */
    function pieza(g, F, relleno, o, key) {
      o = o || {}; var borde = o.borde || 0, bc = o.bordeColor || CPAL.blanco, img = relleno && relleno.img, bb = bbox(F.sil, borde + 2);
      g.save(); if (o.sombra !== false && !o.sinSombra) ponerSombra(g, o.sombra || "suave");
      poligono(g, F.sil); g.fillStyle = F.marco || F.fibra || borde ? bc : (img ? "#d9cfbf" : relleno); g.fill();
      if (borde) { g.lineJoin = "round"; g.lineWidth = borde * 2; g.strokeStyle = bc; g.stroke(); }
      g.restore();
      g.save(); poligono(g, F.dentro); g.clip();
      if (img) imagenEnCaja(g, img, relleno.w, relleno.h, o); else { g.fillStyle = relleno; g.fill(); }
      if (o.trama && !img) tramaEn(g, bbox(F.dentro, 2), o.trama === true ? {} : o.trama);
      if (o.papel !== false) papelEn(g, bbox(F.dentro, 2), key, img ? 0.35 : 0.8);
      g.restore();
      if ((F.marco || F.fibra || borde) && o.papel !== false) { g.save(); poligono(g, F.sil); g.clip(); papelEn(g, bb, key + "b", 0.5); g.restore(); }
      if (o.linea) { g.save(); poligono(g, F.dentro); g.strokeStyle = o.linea; g.lineWidth = 2 * S.UNIT; g.stroke(); g.restore(); }
    }
    /** Lámina horneada (OffscreenCanvas) de una imagen recortada: borde, trama y grano se calculan UNA vez; cada cuadro solo la pega girada. */
    function lamina(nombre, img, w, h, forma, o, key) {
      var borde = o.borde || 0, k = [nombre, Math.round(w), Math.round(h), JSON.stringify(forma), borde, o.bordeColor, JSON.stringify(o.trama || 0), o.papel, o.ajuste, JSON.stringify(o.encuadre || 0), o.zoom, o.marco, o.polaroid, o.rasgado, o.lados, CF.semilla, key].join("|");
      if (_laminas[k]) return _laminas[k];
      var pad = Math.ceil(borde + 6 + (forma === "rasgado" ? 12 : 0)), W = Math.ceil(w + 2 * pad), H = Math.ceil(h + 2 * pad), c = new _OC(W, H), g = c.getContext("2d", { willReadFrequently: !!o.trama });
      if (forma === "alfa") {
        var t = new _OC(W, H), gt = t.getContext("2d"); gt.translate(W / 2, H / 2); imagenEnCaja(gt, img, w, h, { ajuste: "contener", zoom: o.zoom, encuadre: o.encuadre });
        if (borde) { for (var i = 0; i < 16; i++) { var a = i / 16 * TAU; g.drawImage(t, Math.cos(a) * borde, Math.sin(a) * borde); } g.globalCompositeOperation = "source-in"; g.fillStyle = o.bordeColor || CPAL.blanco; g.fillRect(0, 0, W, H); g.globalCompositeOperation = "source-over"; }
        g.drawImage(t, 0, 0);
        if (o.trama) tramaLuminancia(g, W, H, o.trama === true ? {} : o.trama);
        if (o.papel !== false) { g.save(); g.globalCompositeOperation = "source-atop"; papelEn(g, { x0: 0, y0: 0, x1: W, y1: H }, key, 0.45); g.restore(); }
      } else {
        g.translate(W / 2, H / 2); var F = formaPieza(forma, w, h, key, o);
        pieza(g, F, { img: img, w: F.marco ? w * 0.92 : w, h: F.marco ? h * 0.9 : h }, Object.assign({}, o, { sinSombra: true, trama: false }), key);
        if (o.trama) { g.save(); poligono(g, F.dentro); g.clip(); g.setTransform(1, 0, 0, 1, 0, 0); tramaLuminancia(g, W, H, o.trama === true ? {} : o.trama); g.restore(); }
      }
      _laminas[k] = { c: c, pad: pad, W: W, H: H }; _laminasOrden.push(k);
      while (_laminasOrden.length > LAMINAS_MAX) delete _laminas[_laminasOrden.shift()];
      return _laminas[k];
    }

    // ---------------------------------------------------------------- movimiento: entradas, flotar
    /**
     * Entrada de una pieza (en tiempo de stop-motion). e = "cae" | "desliza" | "pop" | "cinta" | "sube" o {tipo, t0, d, desde: izq|der|arriba|abajo, giro, rebote}.
     * → {dx, dy, rot, s, sy, vis, cinta (0..1: cuánto de la cinta ya está pegada)}.
     */
    function entrada(e, key, o) {
      var r = { dx: 0, dy: 0, rot: 0, s: 1, sy: 1, vis: true, cinta: 1 }; if (!e) return r; if (typeof e === "string") e = { tipo: e };
      var t = tq(o), t0 = e.t0 || 0, d = e.d || (e.tipo === "cae" ? 1 : 0.5), R = RNG("ent", key, CF.semilla), sg = R.f() < 0.5 ? -1 : 1;
      if (t < t0) { r.vis = false; r.cinta = 0; return r; }
      var u = clamp((t - t0) / d), tipo = e.tipo || "pop";
      if (tipo === "cae") {
        var alto = e.alto || S.H * 0.8, c = PK.fisica.caida(t, t0, -alto, 0, { rebote: e.rebote === undefined ? 0.32 : e.rebote, g: e.g || 6400 });
        r.dy = c.y; r.rot = (e.giro === undefined ? R.n(0.6) + 0.25 * sg : e.giro) * clamp(-c.y / alto * 1.4); var ug = c.golpes.length ? t - c.golpes[c.golpes.length - 1] : 9;
        if (ug < 0.1) { r.sy = 0.93; r.rot += 0.03 * sg; }
      } else if (tipo === "desliza" || tipo === "sube") {
        var desde = tipo === "sube" ? "abajo" : e.desde || (sg < 0 ? "izq" : "der"), k = 1 - EZ.back(u), dist = e.dist || (desde === "izq" || desde === "der" ? S.W : S.H * 0.7);
        if (desde === "izq") r.dx = -dist * k; else if (desde === "der") r.dx = dist * k; else if (desde === "arriba") r.dy = -dist * k; else r.dy = dist * k;
        r.rot = (1 - EZ.o3(u)) * 0.14 * sg;
      } else if (tipo === "pop") {
        r.s = EZ.back(u); r.rot = (1 - EZ.o3(u)) * 0.4 * sg; if (r.s < 0.03) r.vis = false;
      } else if (tipo === "cinta") {
        var v = clamp(u / 0.6), b = EZ.o3(v); r.dy = -110 * S.UNIT * (1 - b); r.s = 1 + 0.1 * (1 - b); r.rot = (1 - b) * 0.12 * sg; r.cinta = seg(u, 0.6, 1);
        if (u >= 0.6 && u < 0.75) { r.s = 0.97; r.sy = 0.97; }
      }
      return r;
    }
    /** Salida: {t0, tipo: desliza|pop|cae, hacia}. → mismo objeto que entrada (vis = false al terminar). */
    function salida(e, key, o) {
      var r = { dx: 0, dy: 0, rot: 0, s: 1, sy: 1, vis: true, cinta: 1 }; if (!e) return r; if (typeof e === "string") e = { tipo: e };
      var t = tq(o), t0 = e.t0 === undefined ? 1e9 : e.t0, d = e.d || 0.4, R = RNG("sal", key, CF.semilla), sg = R.f() < 0.5 ? -1 : 1; if (t < t0) return r;
      var u = clamp((t - t0) / d), k = EZ.i3(u); if (u >= 1) { r.vis = false; return r; }
      if (e.tipo === "pop") { r.s = 1 - EZ.i2(u); r.rot = u * 0.4 * sg; }
      else if (e.tipo === "cae") { r.dy = k * S.H; r.rot = k * 0.8 * sg; }
      else { var h = e.hacia || (sg < 0 ? "izq" : "der"); if (h === "izq") r.dx = -k * S.W * 1.1; else if (h === "der") r.dx = k * S.W * 1.1; else if (h === "arriba") r.dy = -k * S.H; else r.dy = k * S.H; r.rot = k * 0.15 * sg; }
      return r;
    }
    /** Vaivén de una pieza ya puesta (flota, se mece), en tiempo de stop-motion: → {x, y, r}. f = amplitud en px (o true = 10). */
    function flota(f, key, o) {
      if (!f) return { x: 0, y: 0, r: 0 }; var A = (f === true ? 10 : f) * S.UNIT, R = RNG("flo", key, CF.semilla), t = tq(o), w = R.r(1.1, 1.8), ph = R.r(0, TAU);
      return { x: A * 0.5 * Math.sin(t * w * 0.7 + ph * 2), y: A * Math.sin(t * w + ph), r: 0.035 * Math.sin(t * w * 0.8 + ph) * (A / (10 * S.UNIT)) };
    }

    // ---------------------------------------------------------------- piezas sueltas
    /**
     * UN RECORTE en su lugar, con su vida. src = nombre de imagen (ruta literal: el motor la lee) o color CSS.
     * o: {x, y, w, h, rot, escala, forma: auto|alfa|tijera|rasgado|foto|rect|circulo|[puntos], borde, bordeColor, sombra, trama, papel, ajuste, encuadre, zoom,
     *     marco, polaroid, capa (0..1 paralaje), entrada, salida, flota, jitter (false | {amp, giro}), cinta: true|"dos"|"grapa", key, color (si falta la imagen)}.
     * → {x, y, w, h, rot} (dónde quedó, para apuntarle con una flecha) o null si aún no entra.
     */
    function recorte(src, o) {
      o = o || {}; var ctx = S.ctx, key = o.key || String(src), w = o.w || 360 * S.UNIT, h = o.h || w;
      var en = entrada(o.entrada, key, o), sa = salida(o.salida, key, o); if (!en.vis || !sa.vis) return null;
      var j = o.jitter === false ? { x: 0, y: 0, r: 0 } : jitter(key, o.jitter || {}), fl = flota(o.flota, key, o);
      var cp = capa(o.capa, (o.x === undefined ? S.W / 2 : o.x), (o.y === undefined ? S.H / 2 : o.y));
      var x = cp.x + en.dx + sa.dx + j.x + fl.x, y = cp.y + en.dy + sa.dy + j.y + fl.y, rot = (o.rot || 0) + en.rot + sa.rot + j.r + fl.r, s = (o.escala || 1) * en.s * sa.s * cp.s;
      var esImg = typeof src === "string" && /[\/\\]|\.(png|jpe?g|webp)$/i.test(src) && !/^(#|rgb|hsl)/i.test(src), img = esImg ? PK.imagen(src) : null;
      if (esImg && !img && AVISOS.indexOf("collage: falta la imagen " + src) < 0) AVISOS.push("collage: falta la imagen " + src);
      var forma = o.forma || "auto"; if (forma === "auto") forma = img ? (tieneAlfa(src) ? "alfa" : "tijera") : "tijera";
      var borde = o.borde === undefined ? (img && forma !== "foto" && forma !== "rasgado" ? 10 * S.UNIT : 0) : o.borde * S.UNIT, oo = Object.assign({}, o, { borde: borde });
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s * en.sy);
      if (img && _OC) {
        var L = lamina(src, img, w, h, forma, oo, key); ctx.save(); if (o.sombra !== false) ponerSombra(ctx, o.sombra || "suave", s); ctx.drawImage(L.c, -L.W / 2, -L.H / 2); ctx.restore();
      } else {
        var F = formaPieza(forma === "alfa" ? "tijera" : forma, w, h, key, oo);
        pieza(ctx, F, img ? { img: img, w: w, h: h } : (img === null && esImg ? (o.color || CPAL.kraft) : src), oo, key);
      }
      if (o.cinta) { var pc = en.cinta; if (pc > 0) { var cs = 1 + 0.35 * (1 - EZ.o3(pc)); if (o.cinta === "grapa") grapa(0, -h / 2 + 14 * S.UNIT, 0.08, { s: cs }); else { cinta(0, -h / 2, Math.max(120 * S.UNIT, w * 0.32), -0.06 + RNG("cr", key).n(0.12), { key: key + "c", s: cs }); if (o.cinta === "dos") cinta(0, h / 2, Math.max(120 * S.UNIT, w * 0.32), 0.05, { key: key + "c2", s: cs }); } } }
      ctx.restore();
      return { x: x, y: y, w: w * s, h: h * s, rot: rot };
    }
    /** Cinta adhesiva translúcida con extremos dentados. o: {ancho (px, 46), color, al, key, s (escala, para que «se pegue»)}. */
    function cinta(x, y, largo, ang, o) {
      o = o || {}; var ctx = S.ctx, an = (o.ancho || 46) * S.UNIT, L = largo / 2, R = RNG("cin", o.key || "cinta", CF.semilla), P = [], n = 5, i;
      P.push([-L, -an / 2]); P.push([L, -an / 2]); for (i = 1; i < n; i++) P.push([L + (i % 2 ? -1 : 1) * 4 * S.UNIT + R.n(2), -an / 2 + an * i / n]); P.push([L, an / 2]); P.push([-L, an / 2]); for (i = n - 1; i > 0; i--) P.push([-L + (i % 2 ? 1 : -1) * 4 * S.UNIT + R.n(2), -an / 2 + an * i / n]);
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang || 0); if (o.s) ctx.scale(o.s, o.s); ctx.globalAlpha = o.al === undefined ? 0.78 : o.al;
      ctx.shadowColor = "rgba(40,30,20,0.18)"; ctx.shadowBlur = 3 * S.UNIT; ctx.shadowOffsetY = 2 * S.UNIT; poligono(ctx, P); ctx.fillStyle = o.color || "#efe4b8"; ctx.fill(); ctx.shadowColor = "transparent";
      ctx.clip(); papelEn(ctx, bbox(P, 2), (o.key || "cinta") + "g", 0.4); ctx.restore();
    }
    /** Grapa metálica. o: {s, color}. */
    function grapa(x, y, ang, o) {
      o = o || {}; var ctx = S.ctx, u = S.UNIT * (o.s || 1); ctx.save(); ctx.translate(x, y); ctx.rotate(ang || 0); ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(30,25,25,0.35)"; ctx.lineWidth = 6 * u; ctx.beginPath(); ctx.moveTo(-26 * u, 3 * u); ctx.lineTo(-26 * u, -4 * u); ctx.lineTo(26 * u, -4 * u); ctx.lineTo(26 * u, 3 * u); ctx.stroke();
      ctx.strokeStyle = o.color || "#9aa0a6"; ctx.lineWidth = 4 * u; ctx.beginPath(); ctx.moveTo(-26 * u, 1 * u); ctx.lineTo(-26 * u, -6 * u); ctx.lineTo(26 * u, -6 * u); ctx.lineTo(26 * u, 1 * u); ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.7)"; ctx.lineWidth = 1.2 * u; ctx.beginPath(); ctx.moveTo(-22 * u, -7 * u); ctx.lineTo(20 * u, -7 * u); ctx.stroke(); ctx.restore();
    }
    function luminancia(c) { var x = hexARgb(c); return (0.299 * x[0] + 0.587 * x[1] + 0.114 * x[2]) / 255; }
    /**
     * LETRAS RECORTADAS (nota de rescate): cada letra es un papel distinto (color, fuente, peso, tamaño y giro) y entra escalonada.
     * o: {t0, paso (s entre letras, 0,07), entrada (pop|cae|desliza|cinta), d, colores, tintas, giro (0,14), align (center|left|right), key, capa, sombra, mayus (0..1),
     *    maxAncho (por defecto el ancho menos 90 px por lado: si no cabe, se achica entero)}. → ancho dibujado.
     */
    function letras(str, x, y, size, o) {
      o = o || {}; var ctx = S.ctx, key = o.key || "let" + str, R = RNG("let", key, CF.semilla), chars = Array.from(String(str)), gap = size * 0.05, total = 0, P = [];
      var cols = o.colores || [CPAL.blanco, CPAL.crema, CPAL.rosa, CPAL.mostaza, CPAL.cielo, "#1f1a17", CPAL.rojo, CPAL.rosaP, "#f4f1e8", CPAL.ciruela], tintas = o.tintas || ["#1f1a17", CPAL.ciruela, CPAL.rojo, CPAL.noche];
      chars.forEach(function (ch, i) {
        if (/\s/.test(ch)) { P.push({ esp: true, w: size * 0.32 }); total += size * 0.32; return; }
        var f = R.pick(CFUENTES), peso = R.pick(["400", "700", "900"]), sz = size * R.r(0.82, 1.16), fondo = R.pick(cols), osc = luminancia(fondo) < 0.42, tinta = osc ? CPAL.blanco : R.pick(tintas), c = R.f() < (o.mayus === undefined ? 0.6 : o.mayus) ? ch.toUpperCase() : ch.toLowerCase();
        ctx.font = peso + " " + sz + "px " + f; var cw = ctx.measureText ? ctx.measureText(c).width : sz * 0.6, pw = Math.max(cw, sz * 0.4) + sz * 0.34, ph = sz * 1.2;
        P.push({ c: c, f: f, peso: peso, sz: sz, fondo: fondo, tinta: tinta, w: pw, h: ph, dy: R.n(size * 0.07), rot: R.n(o.giro === undefined ? 0.14 : o.giro), i: i }); total += pw + gap;
      });
      var cp = capa(o.capa, x, y), x0 = (o.align === "left" ? cp.x : o.align === "right" ? cp.x - total : cp.x - total / 2), cx = x0, k = 0;
      var maxA = o.maxAncho || S.W - 180 * S.UNIT, kf = total * cp.s > maxA ? maxA / (total * cp.s) : 1;     // el titular nunca se sale del cuadro: se achica entero
      ctx.save(); ctx.translate(cp.x, cp.y); ctx.scale(kf, kf); ctx.translate(-cp.x, -cp.y);
      P.forEach(function (p) {
        if (p.esp) { cx += p.w; return; }
        var kk = key + "/" + p.i, en = entrada({ tipo: o.entrada || "pop", t0: (o.t0 || 0) + k * (o.paso === undefined ? 0.07 : o.paso), d: o.d || 0.35 }, kk, o), sa = salida(o.salida ? Object.assign({}, o.salida, { t0: o.salida.t0 + k * 0.03 }) : null, kk, o); k++;
        if (en.vis && sa.vis) {
          var j = jitter(kk, { amp: 2.4, giro: 0.035 });
          ctx.save(); ctx.translate(cx + p.w / 2 + en.dx + sa.dx + j.x, cp.y + p.dy + en.dy + sa.dy + j.y); ctx.rotate(p.rot + en.rot + sa.rot + j.r); ctx.scale(en.s * sa.s * cp.s, en.s * sa.s * cp.s * en.sy);
          pieza(ctx, { sil: cuadrilatero(p.w, p.h, kk), dentro: cuadrilatero(p.w, p.h, kk) }, p.fondo, { sombra: o.sombra || "dura", papel: true }, kk);
          ctx.fillStyle = p.tinta; ctx.font = p.peso + " " + p.sz + "px " + p.f; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(p.c, 0, p.sz * 0.04);
          ctx.restore();
        }
        cx += p.w + gap;
      });
      ctx.restore();
      return total * kf;
    }
    /** Tira de papel rasgado a lo ancho (franja de cartulina con fibra blanca, como las bandas que separan capas). o: {key, rasgado, capa, rot, trama}. */
    function tira(y, alto, color, o) {
      o = o || {}; var ctx = S.ctx, key = o.key || "tira" + Math.round(y), cp = capa(o.capa === undefined ? 0.3 : o.capa, S.W / 2, y), j = jitter(key, { amp: 1.5, giro: 0.003 });
      ctx.save(); ctx.translate(cp.x + j.x, cp.y + j.y); ctx.rotate((o.rot || 0) + j.r); ctx.scale(cp.s, cp.s);
      pieza(ctx, formaPieza("rasgado", S.W * 1.15, alto, key, { rasgado: o.rasgado === undefined ? 9 : o.rasgado, fibra: o.fibra === undefined ? 7 : o.fibra }), color || CPAL.crema, { sombra: o.sombra === undefined ? "suave" : o.sombra, trama: o.trama, papel: true }, key);
      ctx.restore();
    }
    /** Fondo de cartulina a sangre: color + grano + fibras (+ trama tenue). o: {grano, trama, color de trama}. */
    function fondo(color, o) {
      o = o || {}; var ctx = S.ctx; ctx.save(); PK.pantalla(); ctx.fillStyle = color || CPAL.cartulina; ctx.fillRect(-20, -20, S.W + 40, S.H + 40);
      var bb = { x0: 0, y0: 0, x1: S.W, y1: S.H }; papelEn(ctx, bb, "cfondo", o.grano === undefined ? 1 : o.grano); if (o.trama) tramaEn(ctx, bb, o.trama === true ? { al: 0.07, paso: 14 } : o.trama);
      ctx.restore();
    }
    /** Flecha de papel recortado de (x1, y1) a (x2, y2). o: {color, ancho (px, 34), borde, sombra, frac (0..1 crece), key, curva (px de comba)}. */
    function flecha(x1, y1, x2, y2, o) {
      o = o || {}; var ctx = S.ctx, frac = o.frac === undefined ? 1 : clamp(o.frac); if (frac <= 0.01) return;
      var key = o.key || "fle", a = Math.atan2(y2 - y1, x2 - x1), L = Math.hypot(x2 - x1, y2 - y1) * frac, an = (o.ancho || 34) * S.UNIT, hc = an * 2.3, hl = Math.min(an * 2, L * 0.6), R = RNG("fle", key, CF.semilla), cv = (o.curva || 0) * S.UNIT, P = [], i, n = 6;
      for (i = 0; i <= n; i++) { var u = i / n * (L - hl); P.push([u, -an / 2 + cv * Math.sin(Math.PI * u / L) + R.n(an * 0.06)]); }
      P.push([L - hl + R.n(3), -hc / 2]); P.push([L, cv * 0.1]); P.push([L - hl + R.n(3), hc / 2]);
      for (i = n; i >= 0; i--) { var v = i / n * (L - hl); P.push([v, an / 2 + cv * Math.sin(Math.PI * v / L) + R.n(an * 0.06)]); }
      var j = jitter(key, { amp: 2, giro: 0.01 });
      ctx.save(); ctx.translate(x1 + j.x, y1 + j.y); ctx.rotate(a + j.r);
      pieza(ctx, { sil: P, dentro: P }, o.color || CPAL.rojo, { borde: o.borde === undefined ? 6 * S.UNIT : o.borde * S.UNIT, sombra: o.sombra || "dura", papel: true, trama: o.trama }, key);
      ctx.restore();
    }
    /**
     * ENSAMBLA una escena de collage: fondo de cartulina, tiras, 3–7 recortes (por capa, de atrás hacia adelante), flechas y letras.
     * def: {fps (12), semilla, dur (5), fondo (color), fondoO, camara: {de: [dx, dy, zoom], a: [dx, dy, zoom]}, tiras: [{y, alto, color, ...}],
     *       recortes: [{src, ...opciones de recorte}], flechas: [{de: clave|[x,y], a: clave|[x,y], ...}], letras: [{texto, x, y, size, ...}]}.
     * → {clave: {x, y, w, h, rot}} de cada recorte visible.
     */
    function escena(def) {
      def = def || {}; config({ fps: def.fps || 12, semilla: def.semilla === undefined ? 1 : def.semilla });
      var cam = def.camara || {}, de = cam.de || [0, 0, 1], a = cam.a || de, u = EZ.io(clamp(tq() / (def.dur || 5)));
      camaraC(lerp(de[0], a[0], u), lerp(de[1], a[1], u), lerp(de[2] || 1, a[2] || 1, u));
      fondo(def.fondo || CPAL.cartulina, def.fondoO);
      (def.tiras || []).forEach(function (t, i) { tira(t.y, t.alto || 220 * S.UNIT, t.color, Object.assign({ key: "tira" + i }, t)); });
      var rs = def.recortes || [], out = {};
      if ((rs.length < 3 || rs.length > 7) && AVISOS.indexOf("collage: una escena lleva de 3 a 7 recortes") < 0) AVISOS.push("collage: una escena lleva de 3 a 7 recortes");
      rs.map(function (r, i) { return { r: r, i: i }; }).sort(function (p, q) { return ((p.r.capa === undefined ? 0.5 : p.r.capa) - (q.r.capa === undefined ? 0.5 : q.r.capa)) || p.i - q.i; })
        .forEach(function (p) { var k = p.r.key || "r" + p.i, res = recorte(p.r.src, Object.assign({}, p.r, { key: k })); if (res) out[k] = res; });
      var pto = function (v, lado) { if (Array.isArray(v)) return v; var r = out[v]; return r ? [r.x + (lado || 0) * r.w * 0.45, r.y] : null; };
      (def.flechas || []).forEach(function (f, i) { var p1 = pto(f.de, 0.6), p2 = pto(f.a, -0.6); if (p1 && p2) flecha(p1[0], p1[1], p2[0], p2[1], Object.assign({ key: "fl" + i }, f, { frac: f.t0 === undefined ? f.frac : EZ.o3(clamp((tq() - f.t0) / (f.d || 0.5))) })); });
      (def.letras || []).forEach(function (l, i) { letras(l.texto, l.x === undefined ? S.W / 2 : l.x, l.y, l.size || 110 * S.UNIT, Object.assign({ key: "le" + i }, l)); });
      return out;
    }
    PK.collage = {
      version: "pradera.collage/1", PAL: CPAL, FUENTES: CFUENTES, SOMBRA: SOMBRA,
      config: config, tq: tq, cuadro: nCuadro, jitter: jitter, entrada: entrada, salida: salida, flota: flota, camara: camaraC, capa: capa,
      formas: { rect: fRect, tijera: tijera, cuadrilatero: cuadrilatero, rasgar: rasgar, pieza: formaPieza },
      recorte: recorte, pieza: pieza, trama: tramaEn, papel: papelEn, tieneAlfa: tieneAlfa, cinta: cinta, grapa: grapa, letras: letras, tira: tira, fondo: fondo, flecha: flecha, escena: escena,
    };
  })();

  // =================================================================== PRODUCCIÓN FIJADA POR EL HOST (2026-11-28)
  /*
   * En la tarjeta «produccion» cada escena la escribe una llamada INDEPENDIENTE del modelo: lo que debe ser igual en todas (reparto, paleta, escenario,
   * capítulo n/total, franja del subtítulo, cortes de plano) lo fija el HOST antes de que corra el código del animador (pradera-simulacion.js llama
   * PK.__produccion(cfg) al armar la caja y PK.__antes / PK.__despues en cada cuadro). El animador coloca y anima; no decide identidad, color ni capas.
   *   cfg = { fondo: "#hex", paleta: ["#hex"…], visual: "limpio"|undefined, capitulo: {n, total}, banda: y0 lógico de la franja del subtítulo,
   *           reparto: { id: { tipo: "personaje"|"objeto", nombre, kit: "monito-x", color, forma } }, planos: [{ de, z, cx, cy }] }
   * Garantías del kit en producción:
   *   · CAPA SUPERIOR: carteles, contadores y todo fillText/strokeText van al final del cuadro (orden de capas por librería, no por orden de llamadas);
   *     el contador automático se reubica si choca con un personaje u objeto.
   *   · REGISTRO de lo dibujado (cajas en unidades lógicas): textos, personajes (cuerpo y cara), objetos y lo que invade la franja del subtítulo.
   *     De ahí salen las medidas «texto tapado», «cara tapada», «personaje en el subtítulo» y «dibujo a sangre bajo el subtítulo».
   *   · La cámara del host (cortes de plano) y la escala del lienzo son transparentes: el animador dibuja siempre en 1080 x 1920 lógicos.
   */
  var PROD = null;
  var HOST = { g: null, orig: null, k: 1, base: null, capa: true, volcando: false, interno: 0, cola: [], ops: [], textos: [], personajes: [], objetos: [], n: 0, path: null, clip: [false], prof: 0, invade: { n: 0, area: 0, y0: null } };
  var MAX_OPS = 6000;
  /** Fija (o borra con null) la dirección de producción de esta caja. La llama el host una vez al armar la caja. */
  PK.__produccion = function (cfg) { PROD = cfg && typeof cfg === "object" ? cfg : null; return PROD; };
  PK.produccion = function () { return PROD; };
  function lumHexKit(c) { var x = hexARgb(c); return (0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2]) / 255; }
  function mul(A, B) { return [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]]; }
  function inv(A) { var d = A[0] * A[3] - A[1] * A[2] || 1e-9; return [A[3] / d, -A[1] / d, -A[2] / d, A[0] / d, (A[2] * A[5] - A[3] * A[4]) / d, (A[1] * A[4] - A[0] * A[5]) / d]; }
  function aArr(m) { return m && m.a !== undefined ? [m.a, m.b, m.c, m.d, m.e, m.f] : Array.isArray(m) ? m.slice(0, 6) : [1, 0, 0, 1, 0, 0]; }
  function aMat(A) { return _DM ? new _DM(A) : { a: A[0], b: A[1], c: A[2], d: A[3], e: A[4], f: A[5] }; }
  function ap(M, x, y) { return [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]; }
  function cajaM(M, x0, y0, x1, y1) {
    var p = [ap(M, x0, y0), ap(M, x1, y0), ap(M, x0, y1), ap(M, x1, y1)], k = HOST.k || 1;
    return { x0: Math.min(p[0][0], p[1][0], p[2][0], p[3][0]) / k, y0: Math.min(p[0][1], p[1][1], p[2][1], p[3][1]) / k, x1: Math.max(p[0][0], p[1][0], p[2][0], p[3][0]) / k, y1: Math.max(p[0][1], p[1][1], p[2][1], p[3][1]) / k };
  }
  function areaC(c) { return Math.max(0, c.x1 - c.x0) * Math.max(0, c.y1 - c.y0); }
  function interC(a, b) { return Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)); }
  function devM() { return aArr(HOST.orig.getTransform()); }
  /** ¿Se puede diferir a la capa superior? Solo con el lienzo instrumentado por el host, fuera del volcado y sin recorte propio activo. */
  function diferible() { return !!(HOST.g && HOST.capa && !HOST.volcando && S.ctx === HOST.g); }
  /** Dibuja fn ahora o al final del cuadro (capa superior). o: {hud: en coordenadas de pantalla sin la cámara del host, auto: {pos, w, h, cands} (se reubica si choca)}. */
  function encima(fn, o) {
    o = o || {};
    if (!diferible()) return fn();
    HOST.cola.push({ tipo: "fn", fn: fn, M: o.hud && HOST.kbase ? HOST.kbase.slice() : devM(), al: S.ctx.globalAlpha, auto: o.auto || null, hud: !!o.hud });
  }
  PK.encima = encima;
  var ESTADO_TXT = ["font", "fillStyle", "strokeStyle", "lineWidth", "lineJoin", "lineCap", "miterLimit", "textAlign", "textBaseline", "direction", "globalAlpha", "globalCompositeOperation", "shadowColor", "shadowBlur", "shadowOffsetX", "shadowOffsetY", "filter", "letterSpacing"];
  function tamFuente(f) { var m = /(\d+(?:\.\d+)?)px/.exec(String(f || "")); return m ? Number(m[1]) : 10; }
  /** Caja lógica de un texto que se dibuja con el estado actual de g (antes de dibujarlo). */
  function cajaTexto(g, s, x, y, M) {
    var w = 0; try { w = g.measureText(String(s)).width; } catch (e) { w = String(s).length * tamFuente(g.font) * 0.55; }
    var sz = tamFuente(g.font), al = g.textAlign, bl = g.textBaseline, x0 = al === "center" ? x - w / 2 : al === "right" || al === "end" ? x - w : x;
    var y0 = bl === "top" || bl === "hanging" ? y : bl === "middle" ? y - sz * 0.5 : bl === "bottom" || bl === "ideographic" ? y - sz : y - sz * 0.8;
    return cajaM(M, x0, y0, x0 + w, y0 + sz);
  }
  function regOp(c, extra) {
    if (HOST.ops.length >= MAX_OPS) return;
    var g = HOST.g, op = { x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1, i: HOST.n++, a: g ? g.globalAlpha : 1, k: HOST.interno > 0 };
    if (extra) for (var q in extra) op[q] = extra[q];
    HOST.ops.push(op);
    if (!op.k && !HOST.volcando && PROD && PROD.banda !== undefined && PROD.banda !== null && op.y1 > PROD.banda + 6 && op.a > 0.3) {
      var dentro = { x0: op.x0, y0: Math.max(op.y0, PROD.banda), x1: op.x1, y1: op.y1 }, ar = areaC(dentro);
      if (ar > 400) { HOST.invade.n++; if (ar > HOST.invade.area) HOST.invade.caja = redC(op); HOST.invade.area = Math.max(HOST.invade.area, Math.round(ar)); HOST.invade.y0 = HOST.invade.y0 === null ? Math.round(dentro.y0) : Math.min(HOST.invade.y0, Math.round(dentro.y0)); }
    }
    return op;
  }
  function regTexto(g, s, x, y, M) {
    var c = cajaTexto(g, s, x, y, M), t = String(s).trim(); if (!t) return;
    HOST.textos.push({ t: t.slice(0, 40), x: c.x0, y: c.y0, w: c.x1 - c.x0, h: c.y1 - c.y0, i: HOST.n++, hud: !!HOST.hudActual });
  }
  /**
   * Instrumenta el contexto 2D del cuadro (lo hace el host en cada cuadro): transformación relativa al host (cámara + escala), recorte de la franja del
   * subtítulo, texto diferido a la capa superior y registro de cajas. Devuelve g.
   */
  PK.__instrumentar = function (g) {
    if (!g) return g;
    if (g.__pkOrig) { HOST.g = g; HOST.orig = g.__pkOrig; return g; }
    var o = {}; ["save", "restore", "clip", "beginPath", "moveTo", "lineTo", "quadraticCurveTo", "bezierCurveTo", "arc", "arcTo", "ellipse", "rect", "roundRect", "fill", "stroke", "fillRect", "strokeRect", "drawImage", "fillText", "strokeText", "setTransform", "getTransform", "resetTransform"].forEach(function (k) { if (typeof g[k] === "function") o[k] = g[k].bind(g); });
    HOST.g = g; HOST.orig = o; Object.defineProperty(g, "__pkOrig", { value: o });
    var pt = function (x, y) { var M = devM(), p = ap(M, x, y), k = HOST.k || 1, b = HOST.path || (HOST.path = [Infinity, Infinity, -Infinity, -Infinity]); p[0] /= k; p[1] /= k; if (p[0] < b[0]) b[0] = p[0]; if (p[1] < b[1]) b[1] = p[1]; if (p[0] > b[2]) b[2] = p[0]; if (p[1] > b[3]) b[3] = p[1]; };
    var trazo = function (extra) { var b = HOST.path; if (!b || b[0] === Infinity) return; var M = devM(), e = extra ? (g.lineWidth || 1) * Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])) / (HOST.k || 1) / 2 : 0; regOp({ x0: b[0] - e, y0: b[1] - e, x1: b[2] + e, y1: b[3] + e }); };
    g.save = function () { HOST.clip.push(HOST.clip[HOST.clip.length - 1]); HOST.prof++; return o.save(); };
    g.restore = function () { if (HOST.prof <= 0) return; HOST.prof--; if (HOST.clip.length > 1) HOST.clip.pop(); return o.restore(); };       // nunca deshace el estado del host
    g.clip = function () { HOST.clip[HOST.clip.length - 1] = true; return o.clip.apply(null, arguments); };
    g.beginPath = function () { HOST.path = null; return o.beginPath(); };
    g.moveTo = function (x, y) { pt(x, y); return o.moveTo(x, y); };
    g.lineTo = function (x, y) { pt(x, y); return o.lineTo(x, y); };
    g.quadraticCurveTo = function (a, b, x, y) { pt(a, b); pt(x, y); return o.quadraticCurveTo(a, b, x, y); };
    g.bezierCurveTo = function (a, b, c, d, x, y) { pt(a, b); pt(c, d); pt(x, y); return o.bezierCurveTo(a, b, c, d, x, y); };
    g.arc = function (x, y, r) { pt(x - r, y - r); pt(x + r, y + r); pt(x - r, y + r); pt(x + r, y - r); return o.arc.apply(null, arguments); };
    g.arcTo = function (a, b, c, d) { pt(a, b); pt(c, d); return o.arcTo.apply(null, arguments); };
    g.ellipse = function (x, y, rx, ry) { var r = Math.max(rx, ry); pt(x - r, y - r); pt(x + r, y + r); pt(x - r, y + r); pt(x + r, y - r); return o.ellipse.apply(null, arguments); };
    g.rect = function (x, y, w, h) { pt(x, y); pt(x + w, y + h); pt(x + w, y); pt(x, y + h); return o.rect(x, y, w, h); };
    if (o.roundRect) g.roundRect = function (x, y, w, h) { pt(x, y); pt(x + w, y + h); pt(x + w, y); pt(x, y + h); return o.roundRect.apply(null, arguments); };
    g.fill = function () { trazo(false); return o.fill.apply(null, arguments); };
    g.stroke = function () { trazo(true); return o.stroke.apply(null, arguments); };
    g.fillRect = function (x, y, w, h) { regOp(cajaM(devM(), x, y, x + w, y + h)); return o.fillRect(x, y, w, h); };
    g.strokeRect = function (x, y, w, h) { regOp(cajaM(devM(), x, y, x + w, y + h)); return o.strokeRect(x, y, w, h); };
    g.drawImage = function (img) { var a = arguments, d = a.length >= 9 ? [a[5], a[6], a[7], a[8]] : a.length >= 5 ? [a[1], a[2], a[3], a[4]] : [a[1], a[2], img && img.width || 0, img && img.height || 0]; regOp(cajaM(devM(), d[0], d[1], d[0] + d[2], d[1] + d[3])); return o.drawImage.apply(null, a); };
    var texto = function (fill) {
      return function (s, x, y, mw) {
        var a = arguments, recortado = HOST.clip[HOST.clip.length - 1];
        if (HOST.volcando || !HOST.capa || recortado) { regTexto(g, s, x, y, devM()); return (fill ? o.fillText : o.strokeText).apply(null, a); }
        var st = {}; ESTADO_TXT.forEach(function (k) { if (g[k] !== undefined) st[k] = g[k]; });
        HOST.cola.push({ tipo: "txt", fill: fill, args: Array.prototype.slice.call(a), st: st, M: devM() });
      };
    };
    g.fillText = texto(true); g.strokeText = texto(false);
    // transformaciones RELATIVAS al host: el animador ve un lienzo lógico sin escala ni cámara (setTransform(1,0,0,1,0,0) no rompe la cámara del host)
    g.getTransform = function () { return aMat(mul(inv(HOST.base || [1, 0, 0, 1, 0, 0]), devM())); };
    g.setTransform = function (a, b, c, d, e, f) { var X = arguments.length >= 6 ? [a, b, c, d, e, f] : aArr(a); return o.setTransform.apply(null, mul(HOST.base || [1, 0, 0, 1, 0, 0], X)); };
    g.resetTransform = function () { return o.setTransform.apply(null, HOST.base || [1, 0, 0, 1, 0, 0]); };
    return g;
  };
  /** Plano del host en t: {z, cx, cy} (z = 1: plano general). Los cortes los decide el host (cfg.planos), nunca el animador. */
  function planoHost(t) { var ps = PROD && PROD.planos, p = null; if (!ps || !ps.length) return null; for (var i = 0; i < ps.length; i++) if (t >= ps[i].de - 1e-9) p = ps[i]; return p && p.z && p.z !== 1 ? p : null; }
  /** Empieza un cuadro de producción: reinicia el registro, instrumenta g, recorta la franja del subtítulo y aplica la cámara del host. */
  PK.__antes = function (g, t, w, h, k) {
    HOST.cola = []; HOST.ops = []; HOST.textos = []; HOST.personajes = []; HOST.objetos = []; HOST.n = 0; HOST.path = null; HOST.clip = [false]; HOST.prof = 0; HOST.interno = 0; HOST.volcando = false;
    HOST.invade = { n: 0, area: 0, y0: null }; HOST.hudActual = false; HOST.k = k || 1; HOST.g = null;
    HOST.capa = !(PROD && PROD.capaSuperior === false);       // solo las pruebas del medidor la apagan (para ver que detecta un texto tapado)
    PK.__instrumentar(g);
    var o = HOST.orig, K = [HOST.k, 0, 0, HOST.k, 0, 0], p = planoHost(+t || 0);
    o.setTransform.apply(null, K); o.save();
    if (PROD && PROD.banda > 0) { o.beginPath(); o.rect(0, 0, w, PROD.banda); o.clip(); }       // nada del animador entra a la franja del subtítulo (zona segura real)
    var B = p ? mul(K, [p.z, 0, 0, p.z, (p.cx === undefined ? w / 2 : p.cx) * (1 - p.z), (p.cy === undefined ? h / 2 : p.cy) * (1 - p.z)]) : K;
    HOST.base = B; HOST.kbase = K; o.setTransform.apply(null, B);
  };
  /** Ubica un contador automático donde menos choca con personajes y objetos (cajas lógicas registradas en este cuadro). */
  function ubicar(it) {
    var a = it.auto, obst = [];
    HOST.personajes.forEach(function (p) { obst.push({ c: p.caja, k: 3 }); if (p.cara) obst.push({ c: p.cara, k: 6 }); });
    HOST.objetos.forEach(function (q) { obst.push({ c: q.caja, k: 2 }); });
    var full = S.W * S.H;
    HOST.ops.forEach(function (op) { if (op.k || op.a < 0.5) return; var ar = areaC(op); if (ar > full * 0.12 || ar < 900) return; obst.push({ c: op, k: 1 }); });
    var mejor = null;
    a.cands.forEach(function (cd, i) {
      var c = { x0: cd[0], y0: cd[1], x1: cd[0] + a.w, y1: cd[1] + a.h }, sc = 0;
      obst.forEach(function (ob) { sc += interC(c, ob.c) * ob.k; });
      sc = sc / (a.w * a.h) + i * 0.02;       // a igualdad, el orden de preferencia (evita que salte de lado sin motivo)
      if (!mejor || sc < mejor.sc) mejor = { sc: sc, x: cd[0], y: cd[1] };
    });
    if (mejor) { a.pos.x = mejor.x; a.pos.y = mejor.y; }
  }
  /** Vuelca la capa superior (carteles, contadores, textos) en el orden en que se pidieron. */
  PK.__volcar = function () {
    var g = HOST.g, o = HOST.orig; if (!g || !o) return;
    var cola = HOST.cola; HOST.cola = []; HOST.volcando = true;
    try {
      cola.forEach(function (it) {
        o.save();
        try {
          o.setTransform.apply(null, it.M);
          if (it.tipo === "txt") { for (var k in it.st) try { g[k] = it.st[k]; } catch (e) { /* propiedad no soportada */ } regTexto(g, it.args[0], it.args[1], it.args[2], it.M); (it.fill ? o.fillText : o.strokeText).apply(null, it.args); }
          else { if (it.auto) ubicar(it); g.globalAlpha = it.al; var b = HOST.base; if (it.hud) HOST.base = it.M; HOST.hudActual = it.hud; try { it.fn(); } finally { HOST.base = b; HOST.hudActual = false; } }
        } finally { o.restore(); }
      });
    } finally { HOST.volcando = false; }
  };
  /** Cierra un cuadro de producción: deshace el estado del animador, dibuja el zócalo (estilo limpio), vuelca la capa superior y devuelve el registro. */
  PK.__despues = function (g) {
    var o = HOST.orig; if (!o) return null;
    while (HOST.prof > 0) { HOST.prof--; o.restore(); }
    o.restore();       // quita el recorte de la franja y la cámara
    var K = HOST.kbase || [HOST.k, 0, 0, HOST.k, 0, 0]; HOST.base = K; o.setTransform.apply(null, K);
    S.ctx = g; S.base = [1, 0, 0, 1, 0, 0];
    if (PROD && PROD.banda > 0 && PROD.visual === "limpio") { HOST.interno++; try { zocaloL(); granoEn({ x0: 0, y0: PROD.banda, x1: S.W, y1: S.H }, "zocalo-host", 0.55); } finally { HOST.interno--; } }
    o.save(); if (PROD && PROD.banda > 0) { o.beginPath(); o.rect(0, 0, S.W, PROD.banda); o.clip(); }
    try { PK.__volcar(); } finally { o.restore(); }
    return PK.__registro();
  };
  /** Personaje dibujado: cuerpo y cara en cajas lógicas (para colisiones y medidas). */
  function registrarPersonaje(m, i0) {
    if (!HOST.g || S.ctx !== HOST.g) return;
    var M = devM(), E = m._esq(m.P), R = m.D.cabeza * (m.D.craneo ? Math.max(m.D.craneo[0], m.D.craneo[1]) : 1), cab = m.aMundo(E.cabeza), s = m.s, an = m.D.ancho * s * 0.8;
    if (m.estilo === "cartulina") { cab = [m.x, m.y - 62 * s]; R = 30; }
    var cara = cajaM(M, cab[0] - R * s * 0.95, cab[1] - R * s * 1.05, cab[0] + R * s * 0.95, cab[1] + R * s * 0.9);
    var cuerpo = cajaM(M, Math.min(m.x - an, cab[0] - R * s), cab[1] - R * s * 1.2, Math.max(m.x + an, cab[0] + R * s), m.y + 4 * s);
    HOST.personajes.push({ id: m._rep || m.id, caja: cuerpo, cara: cara, i0: i0, i1: HOST.n });
  }
  var _dibujarMonito = MP.dibujar;
  MP.dibujar = function () { var i0 = HOST.n, r = _dibujarMonito.apply(this, arguments); registrarPersonaje(this, i0); return r; };
  /** El registro del cuadro (unidades lógicas): textos, personajes, objetos, lo que tapa caras o textos y lo que invade la franja del subtítulo. */
  PK.__registro = function () {
    var full = S.W * S.H, ops = HOST.ops, tapa = function (caja, desde, min) { for (var i = 0; i < ops.length; i++) { var op = ops[i]; if (op.i <= desde || op.k || op.a < 0.5) continue; var ar = areaC(op); if (ar > full * 0.3) continue; if (interC(op, caja) >= min * areaC(caja)) return op; } return null; };
    // QUIÉN tapa (r8): el op que tapa pertenece al rango de op de un personaje o de una pieza del reparto, o es un dibujo suelto; con su caja, para que la corrección sea de una vuelta
    var por = function (op) {
      var q = { de: "dibujo", caja: redC(op) };
      for (var j = 0; j < HOST.personajes.length; j++) { var pj = HOST.personajes[j]; if (op.i >= pj.i0 && op.i < pj.i1) { q.de = "personaje"; q.id = pj.id; return q; } }
      for (var j2 = 0; j2 < HOST.objetos.length; j2++) { var ob = HOST.objetos[j2]; if (op.i >= ob.i0 && op.i < ob.i1) { q.de = "pieza"; q.id = ob.id; return q; } }
      return q;
    };
    var personajes = HOST.personajes.map(function (p) {
      var tp = tapa(p.cara, p.i1, 0.35), r = { id: p.id, caja: redC(p.caja), cara: redC(p.cara), tapada: !!tp };
      if (tp) r.tapadaPor = por(tp);
      if (PROD && PROD.banda > 0 && p.caja.y1 > PROD.banda + 8) r.enSubtitulo = Math.round(p.caja.y1 - PROD.banda);
      return r;
    });
    var textos = HOST.textos.map(function (t) {
      var c = { x0: t.x, y0: t.y, x1: t.x + t.w, y1: t.y + t.h }, tt = tapa(c, t.i, 0.25), r = { t: t.t, x: Math.round(t.x), y: Math.round(t.y), w: Math.round(t.w), h: Math.round(t.h), tapado: !!tt };
      if (tt) r.tapadoPor = por(tt);
      if (PROD && PROD.banda > 0 && c.y1 > PROD.banda + 6) r.cortado = Math.round(c.y1 - PROD.banda);       // el host recorta ahí: un texto que cruza la franja sale cortado
      var choca = HOST.personajes.filter(function (p) { return interC(c, p.cara) > 0.15 * areaC(c); }).map(function (p) { return p.id; });
      if (choca.length) r.sobreCara = choca;
      return r;
    });
    return { textos: textos, personajes: personajes, objetos: HOST.objetos.map(function (q) { return { id: q.id, caja: redC(q.caja) }; }), invade: HOST.invade.n ? { n: HOST.invade.n, area: HOST.invade.area, y0: HOST.invade.y0, caja: HOST.invade.caja || null } : null, ops: ops.length, banda: PROD && PROD.banda > 0 ? PROD.banda : null };
  };
  function redC(c) { return { x0: Math.round(c.x0), y0: Math.round(c.y0), x1: Math.round(c.x1), y1: Math.round(c.y1) }; }

  // ------------------------------------------------------------------ reparto de la biblia: personajes y objetos por id (identidad y color fijos)
  /**
   * PK.reparto(id, o) → el personaje u objeto del reparto con SU diseño y SU color (los fija la biblia, no el animador). Personaje = monito del rig
   * (.en/.tam/.mira/.accion/.expresion/.sostener/.dibujar; .paleta no lo recolorea). Objeto = pieza recurrente con forma y color fijos (.en/.tam/.gira/.dibujar).
   */
  PK.reparto = function (id, o) {
    var R = PROD && PROD.reparto, r = R && R[id];
    if (!r) throw new Error("«" + id + "» no está en el reparto de esta producción" + (R ? " (hay: " + Object.keys(R).join(", ") + ")" : "") + ".");
    o = o || {};
    if (r.tipo === "objeto") return new ObjetoReparto(id, r);
    var pal = { cuerpo: r.color, ropa: r.color }; if (r.paleta) for (var q in r.paleta) pal[q] = r.paleta[q];
    var m = PK.personaje(r.kit || "monito-a", { paleta: pal, vista: o.vista, clave: "rep-" + id, estilo: "plano" });
    m._rep = id; m._fijo = true;
    return m;
  };
  PK.repartoIds = function () { return PROD && PROD.reparto ? Object.keys(PROD.reparto) : []; };
  /** Objeto sostenido en la mano del frente: fn(x, y, s) dibuja el objeto centrado en (x, y) con escala s; el tamaño queda topado (≤ 1,3 × la cabeza). */
  MP.sostener = function (fn, o) {
    o = o || {}; var E = this._esq(this.P), b = this._brazo(E, this.P, 1), mu = b && b[2] ? this.aMundo(b[2]) : this.aMundo(E.hombro), cab = this.D.cabeza * this.s * 2;
    var tam = Math.min(o.tam || cab, cab * 1.3);       // un objeto sostenido nunca es más grande que la cabeza (no tapa la cara)
    var self = this; this._sostiene = function () { fn(mu[0], mu[1], tam); };
    var dib = this.dibujar; this.dibujar = function () { var r = dib.apply(self, arguments); self._sostiene(); return r; };
    return this;
  };
  function ObjetoReparto(id, r) { this.id = id; this.r = r; this.x = S.W / 2; this.y = S.H * 0.5; this.s = 260; this.rot = 0; }
  var OP_ = ObjetoReparto.prototype;
  OP_.en = function (x, y) { this.x = x; this.y = y; return this; };
  OP_.tam = function (px) { this.s = px; return this; };
  OP_.gira = function (a) { this.rot = a; return this; };
  // (2026-11-29): la producción ya no tiene personajes (todo el reparto es objeto). Un código que todavía encadena la API del personaje
  // (.mira/.accion/.expresion/.sostener…) no debe romperse: esas llamadas no hacen nada en un objeto (sin cara ni cuerpo).
  ["mira", "accion", "mezcla", "expresion", "mano", "manos", "sostener", "paleta", "vista", "capa", "habla", "visema", "papel", "cartulina", "parpadeo"].forEach(function (k) { OP_[k] = function () { return this; }; });
  /** Dibuja la pieza (forma de la biblia: disco | bandeja | rack | tarjeta | caja) con su color; (x, y) = centro. */
  OP_.dibujar = function () {
    var ctx = S.ctx, s = this.s, c = this.r.color || "#888888", forma = this.r.forma || "tarjeta", i0 = HOST.n, osc = PK.tono(c, -0.35), cl = PK.tono(c, 0.55);
    ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(this.rot);
    if (forma === "disco") {
      recorteL(circulo(0, 0, s / 2, 40), c, { borde: 6 * S.UNIT });
      ctx.strokeStyle = cl; ctx.lineWidth = Math.max(2, s * 0.012); ctx.beginPath();
      for (var g = -2; g <= 2; g++) { var d = g * s * 0.16, hh = Math.sqrt(Math.max(0, s * s / 4 - d * d)) * 0.92; ctx.moveTo(d, -hh); ctx.lineTo(d, hh); ctx.moveTo(-hh, d); ctx.lineTo(hh, d); }
      ctx.stroke();
    } else if (forma === "bandeja") {
      recorteL(rrect(-s / 2, -s * 0.22, s, s * 0.44, 10 * S.UNIT, 4), osc, { borde: 5 * S.UNIT, linea: c, lw: Math.max(3, s * 0.02) });
      ctx.fillStyle = cl; for (var j = 0; j < 4; j++) ctx.fillRect(-s * 0.4 + j * s * 0.21, -s * 0.12, s * 0.15, s * 0.24);
    } else if (forma === "rack") {
      recorteL(rrect(-s * 0.3, -s / 2, s * 0.6, s, 10 * S.UNIT, 4), osc, { borde: 5 * S.UNIT, linea: c, lw: Math.max(3, s * 0.02) });
      ctx.fillStyle = c; for (var q = 0; q < 4; q++) ctx.fillRect(-s * 0.22, -s * 0.42 + q * s * 0.22, s * 0.44, s * 0.13);
    } else {
      recorteL(rrect(-s / 2, -s * 0.31, s, s * 0.62, 12 * S.UNIT, 4), c, { borde: 6 * S.UNIT });
      ctx.fillStyle = osc; for (var u = 0; u < 4; u++) ctx.fillRect(-s * 0.36 + u * s * 0.19, -s * 0.15, s * 0.12, s * 0.3);
    }
    ctx.restore();
    if (HOST.g && S.ctx === HOST.g) { var M = devM(), hs = forma === "rack" ? s / 2 : forma === "disco" ? s / 2 : s * 0.32; HOST.objetos.push({ id: this.id, caja: cajaM(M, this.x - s / 2, this.y - hs, this.x + s / 2, this.y + hs), i0: i0, i1: HOST.n }); }
    return this;
  };
  function circulo(cx, cy, r, n) { var P = []; for (var i = 0; i < n; i++) { var a = i / n * TAU; P.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return P; }


  return PK;
});
