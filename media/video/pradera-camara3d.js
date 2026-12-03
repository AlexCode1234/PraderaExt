/*
 * Pradera · rig de cámara 3D (matemática pura, sin three.js ni DOM).
 * Carga en la página de render (window.PraderaCamara3D) y en Node (module.exports): la misma matemática se prueba sin navegador.
 *
 * Una cámara = una función determinista del tiempo: PraderaCamara3D.crear({ movimiento, duracion, semilla, … }).en(t)
 * devuelve { pos:[x,y,z], target:[x,y,z], fov (grados, vertical), roll (rad), foco (distancia al plano nítido), apertura (0 = sin desenfoque) }.
 * Mismo (opciones, t) = mismos números: el ruido de la cámara en mano sale de un hash con semilla, nunca de Math.random ni del reloj.
 *
 * Pose base: cámara en [0,0,D] mirando al origen con `fov` (D por defecto 10). Cada movimiento parte de esa pose y se mueve con su easing.
 * Mundo: +x derecha, +y arriba, +z hacia la cámara (la cámara mira hacia -z).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.PraderaCamara3D = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var PI = Math.PI, RAD = PI / 180;
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var lerp = function (a, b, k) { return a + (b - a) * k; };
  var add = function (a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; };
  var sub = function (a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; };
  var mul = function (a, k) { return [a[0] * k, a[1] * k, a[2] * k]; };
  var len = function (a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); };
  var mix3 = function (a, b, k) { return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; };

  // ------------------------------------------------------------------ easings
  var c1 = 1.70158, c3 = c1 + 1;
  var EASINGS = {
    "lineal": function (u) { return u; },
    "suave": function (u) { return u * u * (3 - 2 * u); },
    "in-cubic": function (u) { return u * u * u; },
    "out-cubic": function (u) { return 1 - Math.pow(1 - u, 3); },
    "in-out-cubic": function (u) { return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; },
    "in-out-sine": function (u) { return -(Math.cos(PI * u) - 1) / 2; },
    "out-expo": function (u) { return u >= 1 ? 1 : 1 - Math.pow(2, -10 * u); },
    "out-back": function (u) { return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2); },
  };

  // ------------------------------------------------------------------ ruido con semilla (determinista)
  function semillaDe(s) {
    if (typeof s === "number" && isFinite(s)) return s | 0;
    var h = 0x811c9dc5, str = String(s === undefined ? 7 : s);
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h | 0;
  }
  function hash(seed, n) {
    var h = (seed | 0) ^ Math.imul(n | 0, 0x27d4eb2d);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  /** Ruido suave 1D en [-1, 1]. */
  function ruido(seed, x) {
    var i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f);
    return (hash(seed, i) * (1 - s) + hash(seed, i + 1) * s) * 2 - 1;
  }
  /** Dos capas de ruido (lenta + rápida): el temblor de una cámara al hombro. */
  function temblor(seed, t, lento, rapido) { return ruido(seed, t * lento) * 0.6 + ruido(seed + 977, t * rapido) * 0.4; }

  // ------------------------------------------------------------------ helpers de geometría de cámara
  /** Rota la dirección de mirada d alrededor del eje Y (grados > 0 = hacia la derecha). */
  function yaw(d, ang) { var c = Math.cos(ang), s = Math.sin(ang); return [d[0] * c - d[2] * s, d[1], d[0] * s + d[2] * c]; }
  /** Inclina la dirección de mirada (ang > 0 = hacia arriba). */
  function pitch(d, ang) {
    var h = Math.hypot(d[0], d[2]), l = len(d), p = Math.atan2(d[1], h) + ang;
    p = clamp(p, -1.5, 1.5);
    var h2 = l * Math.cos(p), k = h > 1e-9 ? h2 / h : 0;
    return [d[0] * k, l * Math.sin(p), d[2] * k];
  }
  /** Mueve la posición sobre una esfera alrededor del objetivo: az/el en radianes sobre los ángulos de partida y radio r. */
  function orbitar(pos0, tgt, az, el, r) {
    var off = sub(pos0, tgt), r0 = len(off) || 1, az0 = Math.atan2(off[0], off[2]), el0 = Math.asin(clamp(off[1] / r0, -1, 1));
    var a = az0 + az, e = clamp(el0 + el, -1.45, 1.45);
    return add(tgt, [r * Math.sin(a) * Math.cos(e), r * Math.sin(e), r * Math.cos(a) * Math.cos(e)]);
  }
  /** Objetivo móvil: función t→[x,y,z], o lista de puntos repartidos en la duración (interpolación lineal con el easing). */
  function objetivoDe(o, base, D) {
    if (typeof o.objetivo === "function") return o.objetivo;
    var pts = Array.isArray(o.puntos) && o.puntos.length > 1 ? o.puntos : [[-0.4 * D, 0, 0], [0.4 * D, 0, 0]];
    var ease = EASINGS[o.easing] || EASINGS.suave, dur = o.duracion;
    return function (t) {
      var u = ease(clamp(t / dur, 0, 1)) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(u));
      return mix3(pts[i], pts[i + 1], u - i);
    };
  }

  // ------------------------------------------------------------------ movimientos
  // Cada uno: (c, u, e, t) → { pos?, target?, fov?, roll?, foco?, apertura? }. c = { pos, target, fov, D, amp, o (opciones), seed }.
  // u = avance lineal 0..1, e = avance con easing.
  var M = {};
  var def = function (id, nombre, ease, desc, fn) { M[id] = { id: id, nombre: nombre, easing: ease, descripcion: desc, aplica: fn }; };
  var mover = function (c, d) { return { pos: add(c.pos, d), target: add(c.target, d) }; };

  def("fija", "Fija", "lineal", "Sin movimiento.", function (c) { return {}; });
  def("dolly-in", "Dolly in", "suave", "La cámara avanza hacia el sujeto (parallax real: lo cercano crece más rápido).", function (c, u, e) {
    return { pos: orbitar(c.pos, c.target, 0, 0, c.D * (1 - 0.45 * c.amp * e)) };
  });
  def("dolly-out", "Dolly out", "suave", "La cámara retrocede y abre el cuadro.", function (c, u, e) {
    return { pos: orbitar(c.pos, c.target, 0, 0, c.D * (1 + 0.6 * c.amp * e)) };
  });
  def("truck-der", "Truck derecha", "suave", "Desplazamiento lateral paralelo al plano, hacia la derecha.", function (c, u, e) { return mover(c, [0.35 * c.D * c.amp * e, 0, 0]); });
  def("truck-izq", "Truck izquierda", "suave", "Desplazamiento lateral paralelo al plano, hacia la izquierda.", function (c, u, e) { return mover(c, [-0.35 * c.D * c.amp * e, 0, 0]); });
  def("pedestal-arriba", "Pedestal arriba", "suave", "La cámara sube en vertical sin inclinarse.", function (c, u, e) { return mover(c, [0, 0.25 * c.D * c.amp * e, 0]); });
  def("pedestal-abajo", "Pedestal abajo", "suave", "La cámara baja en vertical sin inclinarse.", function (c, u, e) { return mover(c, [0, -0.25 * c.D * c.amp * e, 0]); });
  def("paneo", "Paneo", "in-out-sine", "La cámara gira sobre su eje hacia un lado (`grados`, > 0 = derecha). Sin parallax.", function (c, u, e) {
    var d = sub(c.target, c.pos), ang = (c.o.grados === undefined ? 22 : c.o.grados) * RAD * c.amp * e;
    return { target: add(c.pos, yaw(d, ang)) };
  });
  def("tilt", "Tilt", "in-out-sine", "La cámara cabecea (`grados`, > 0 = hacia arriba).", function (c, u, e) {
    var d = sub(c.target, c.pos), ang = (c.o.grados === undefined ? 14 : c.o.grados) * RAD * c.amp * e;
    return { target: add(c.pos, pitch(d, ang)) };
  });
  def("orbita", "Órbita", "in-out-sine", "Gira alrededor del sujeto (`grados`, por defecto 120).", function (c, u, e) {
    var g = (c.o.grados === undefined ? 120 : c.o.grados) * RAD * c.amp * e;
    return { pos: orbitar(c.pos, c.target, g, 0, c.D) };
  });
  def("giro-cenital", "Giro cenital", "in-out-sine", "Plano casi vertical con giro óptico sobre un sujeto con volumen.", function (c, u, e) {
    var g = (c.o.grados === undefined ? 35 : c.o.grados) * RAD * c.amp;
    return { pos: orbitar(c.pos, c.target, 0, 1.44, c.D), roll: g * (e - 0.5) };
  });
  def("arco", "Arco", "suave", "Medio círculo corto con un poco de altura y acercamiento.", function (c, u, e) {
    return { pos: orbitar(c.pos, c.target, 55 * RAD * c.amp * e, 10 * RAD * c.amp * e, c.D * (1 - 0.1 * c.amp * e)) };
  });
  def("grua", "Grúa", "in-out-cubic", "Sube y se aleja mirando siempre al sujeto (se inclina hacia abajo).", function (c, u, e) {
    return { pos: add(c.pos, [0, 0.55 * c.D * c.amp * e, 0.2 * c.D * c.amp * e]) };
  });
  def("dolly-zoom", "Dolly zoom (vértigo)", "in-out-cubic", "Avanza mientras abre el lente: el sujeto no cambia de tamaño y el fondo se le viene encima (`direccion`: in|out).", function (c, u, e) {
    var dir = c.o.direccion === "out" ? -1 : 1, k = dir > 0 ? 1 - 0.55 * c.amp * e : 1 + 0.9 * c.amp * e;
    var fov = 2 * Math.atan(Math.tan(c.fov * RAD / 2) / k) / RAD;
    return { pos: orbitar(c.pos, c.target, 0, 0, c.D * k), fov: clamp(fov, 6, 120) };
  });
  def("seguimiento", "Seguimiento a objetivo", "suave", "Sigue a un objetivo que se mueve (`puntos` o `objetivo(t)`), con un pequeño retraso.", function (c, u, e, t) {
    var f = c.seguir, lag = c.o.retraso === undefined ? 0.25 : c.o.retraso, a = f(t), b = f(Math.max(0, t - lag)), a0 = f(0);
    var off = sub(c.pos, c.target);
    return { target: a, pos: [b[0] + off[0], c.pos[1] + (b[1] - a0[1]) * 0.5, c.pos[2]] };
  });
  def("rack-focus", "Rack focus", "in-out-sine", "Cámara casi quieta; el foco pasa de un plano a otro (`foco`: [cerca, lejos]).", function (c, u, e) {
    var f = Array.isArray(c.o.foco) ? c.o.foco : [0.65 * c.D, 1.6 * c.D];
    return { pos: orbitar(c.pos, c.target, 0, 0, c.D * (1 - 0.04 * c.amp * e)), foco: lerp(f[0], f[1], e), apertura: c.o.apertura === undefined ? 1 : c.o.apertura };
  });
  def("mano-alzada", "Cámara en mano", "lineal", "Temblor determinista de cámara al hombro (`intensidad` 1 = suave, 3 = persecución).", function (c, u, e, t) {
    return {};   // el temblor se suma abajo, igual para todos los movimientos (campo `mano`)
  });
  def("empuje-a-punto", "Empuje a punto", "in-out-cubic", "Avanza hacia un punto del encuadre (`punto`) y lo centra.", function (c, u, e) {
    var p = c.o.punto || [0.18 * c.D, 0.06 * c.D, 0], dir = sub(c.pos, c.target), n = len(dir) || 1;
    var fin = add(p, mul(dir, 0.3 * c.D / n * (c.o.cierre === undefined ? 1 : c.o.cierre)));
    return { pos: mix3(c.pos, fin, e * Math.min(1, c.amp)), target: mix3(c.target, p, e * Math.min(1, c.amp)) };
  });
  def("revelado-lateral", "Revelado lateral", "in-out-cubic", "Parte tras un elemento del borde y se desliza al lado hasta descubrir al sujeto.", function (c, u, e) {
    return { pos: add(c.pos, [(-0.45 + 0.55 * e) * c.D * c.amp, 0, 0]), target: add(c.target, [(-0.25 + 0.25 * e) * c.D * c.amp, 0, 0]) };
  });
  def("push-in-overshoot", "Push-in con overshoot", "out-back", "Empuje rápido que se pasa un poco y vuelve (el easing out-back rebasa 1).", function (c, u, e) {
    return { pos: orbitar(c.pos, c.target, 0, 0, c.D * (1 - 0.4 * c.amp * e)) };
  });

  var LISTA = Object.keys(M).map(function (k) { return { id: k, nombre: M[k].nombre, easing: M[k].easing, descripcion: M[k].descripcion }; });

  /** Los 9 movimientos 2D del motor actual (y los de las historias) y su equivalente 3D. */
  var MAPA_2D = {
    ninguna: { movimiento: "fija" },
    acercar: { movimiento: "dolly-in" },
    alejar: { movimiento: "dolly-out" },
    izquierda: { movimiento: "truck-izq" },
    derecha: { movimiento: "truck-der" },
    arriba: { movimiento: "pedestal-arriba" },
    abajo: { movimiento: "pedestal-abajo" },
    orbita: { movimiento: "orbita" },
    sacudida: { movimiento: "mano-alzada", intensidad: 2.6 },
    // cámaras con capas de la dirección 2D (src/runner/direccion.ts): en una escena 3D se vuelven su cámara real
    paralaje: { movimiento: "truck-der", intensidad: 0.8 },
    foco: { movimiento: "rack-focus" },
    "empuje-dato": { movimiento: "empuje-a-punto" },
    "dolly-zoom": { movimiento: "dolly-zoom" },
    "paneo-inercia": { movimiento: "paneo" },
    "temblor-mano": { movimiento: "mano-alzada", intensidad: 1.2 },
    // historias (src/runner/historia.ts)
    "plano-general": { movimiento: "fija" },
    "plano-medio": { movimiento: "dolly-in", intensidad: 0.4 },
    "primer-plano": { movimiento: "dolly-in", intensidad: 0.9 },
    paneo: { movimiento: "paneo" },
    seguimiento: { movimiento: "seguimiento" },
  };
  /**
   * Lo contrario: una cámara que solo existe en 3D pedida en una escena 2D se vuelve su equivalente más cercano de la dirección 2D
   * (acercar, alejar, izquierda, derecha, arriba, abajo, orbita, sacudida, ninguna, paralaje, foco, empuje-dato, dolly-zoom, paneo-inercia, seguimiento, temblor-mano).
   */
  var MAPA_3D_A_2D = {
    "fija": "ninguna", "dolly-in": "acercar", "dolly-out": "alejar", "truck-izq": "izquierda", "truck-der": "derecha", "pedestal-arriba": "arriba", "pedestal-abajo": "abajo",
    "giro-cenital": "orbita", "paneo": "paneo-inercia", "tilt": "arriba", "orbita": "orbita", "arco": "orbita", "grua": "arriba", "dolly-zoom": "dolly-zoom", "seguimiento": "seguimiento", "rack-focus": "foco",
    "mano-alzada": "temblor-mano", "empuje-a-punto": "empuje-dato", "revelado-lateral": "derecha", "push-in-overshoot": "acercar",
  };
  /** Equivalente 2D de un movimiento (de 3D o ya 2D); null si no se reconoce. */
  function a2D(nombre) {
    var n = String(nombre || "").trim();
    if (MAPA_3D_A_2D[n]) return MAPA_3D_A_2D[n];
    var m = MAPA_2D[sinTilde(n)];
    return m ? MAPA_3D_A_2D[m.movimiento] || null : null;
  }
  var sinTilde = function (s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim(); };
  /** Opciones de cámara 3D para un movimiento 2D del motor actual (acercar, alejar, izquierda, derecha, arriba, abajo, orbita, sacudida, ninguna). */
  function desde2D(nombre2d, extra) {
    var m = MAPA_2D[sinTilde(nombre2d)] || MAPA_2D.ninguna;
    return Object.assign({}, m, extra || {});
  }

  /**
   * Crea la cámara. Opciones:
   *   movimiento (id de LISTA, o un nombre 2D), duracion (s), semilla, easing (de EASINGS), intensidad (0..3, 1 = normal),
   *   base: { pos, target, fov }, mano (0..3: temblor extra sobre cualquier movimiento), grados, punto, cierre, direccion, foco, apertura,
   *   puntos | objetivo (seguimiento), retraso.
   */
  function crear(o) {
    o = Object.assign({}, o || {});
    var id = M[o.movimiento] ? o.movimiento : (MAPA_2D[sinTilde(o.movimiento)] ? MAPA_2D[sinTilde(o.movimiento)].movimiento : "fija");
    if (id !== o.movimiento && MAPA_2D[sinTilde(o.movimiento)] && MAPA_2D[sinTilde(o.movimiento)].intensidad !== undefined && o.intensidad === undefined) o.intensidad = MAPA_2D[sinTilde(o.movimiento)].intensidad;
    var mv = M[id], base = o.base || {};
    var pos = base.pos || [0, 0, 10], target = base.target || [0, 0, 0], fov = base.fov || 40;
    var dur = o.duracion > 0 ? o.duracion : 1, amp = o.intensidad === undefined ? 1 : clamp(o.intensidad, 0, 3);
    var seed = semillaDe(o.semilla === undefined ? 7 : o.semilla);
    var ease = EASINGS[o.easing] || EASINGS[mv.easing] || EASINGS.lineal;
    o.duracion = dur; o.easing = o.easing || mv.easing;
    var D = len(sub(pos, target)) || 10;
    var c = { pos: pos, target: target, fov: fov, D: D, amp: amp, o: o, seed: seed, seguir: id === "seguimiento" ? objetivoDe(o, base, D) : null };
    var mano = id === "mano-alzada" ? amp : (Number(o.mano) || 0);
    return {
      id: id, duracion: dur, semilla: seed, easing: o.easing,
      en: function (t) {
        t = clamp(t, 0, dur);   // antes del inicio = pose inicial; después del final = pose final (el temblor también se congela)
        var u = clamp(t / dur, 0, 1), e = ease(u), r = mv.aplica(c, u, e, t) || {};
        var p = {
          pos: (r.pos || pos).slice(), target: (r.target || target).slice(), fov: r.fov === undefined ? fov : r.fov, roll: r.roll || 0,
          foco: r.foco === undefined ? 0 : r.foco, apertura: r.apertura === undefined ? (o.apertura || 0) : r.apertura,
        };
        if (!p.foco) p.foco = len(sub(p.pos, p.target)) || D;   // por defecto el foco sigue al sujeto (también en un dolly zoom)
        if (mano > 0) {
          var k = mano * D * 0.012, tt = t;
          p.pos = add(p.pos, [temblor(seed + 1, tt, 1.7, 5.3) * k, temblor(seed + 2, tt, 1.9, 6.1) * k, temblor(seed + 3, tt, 1.3, 4.7) * k * 0.35]);
          p.target = add(p.target, [temblor(seed + 4, tt, 1.5, 5.9) * k * 0.8, temblor(seed + 5, tt, 1.8, 5.1) * k * 0.8, 0]);
          p.roll += temblor(seed + 6, tt, 1.1, 4.3) * 0.5 * RAD * mano;
        }
        return p;
      },
    };
  }

  /** Muestras de una cámara (para pruebas y vistas previas): n+1 poses repartidas en la duración. */
  function muestrear(o, n) {
    var cam = crear(o), out = [];
    for (var i = 0; i <= n; i++) out.push(cam.en(cam.duracion * i / n));
    return out;
  }

  return { crear: crear, muestrear: muestrear, desde2D: desde2D, a2D: a2D, MAPA_3D_A_2D: MAPA_3D_A_2D, LISTA: LISTA, EASINGS: EASINGS, MAPA_2D: MAPA_2D, ruido: ruido, semillaDe: semillaDe, hash: hash, orbitar: orbitar, yaw: yaw, pitch: pitch };
});
