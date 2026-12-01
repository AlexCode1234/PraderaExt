/*
 * Pradera · definición de los estilos visuales de la capa 3D y matemática pura de sus efectos (sin three.js ni DOM).
 * Carga en la página de render (window.PraderaEstilos3D) y en Node (module.exports), igual que pradera-camara3d.js.
 *
 *   «anime»  : MeshToonMaterial + contorno (OutlineEffect), líneas de velocidad por shader, impact frame de 2-4 cuadros, animación «a doses».
 *   «papel»  : planos de papel recortado a distinta profundidad, borde irregular, sombra desplazada, textura de papel por ruido, leve balanceo.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.PraderaEstilos3D = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var num = function (v, d, a, b) { v = Number(v); return isFinite(v) ? clamp(v, a, b) : d; };

  /** Profundidad de los planos 2.5D, como fracción de la distancia de la cámara al sujeto (z > 0 = hacia la cámara). */
  var CAPAS = { fondo: -0.6, medio: 0, frente: 0.35 };

  var ESTILOS = {
    anime: {
      id: "anime", nombre: "Anime",
      descripcion: "Cel shading con contorno negro, líneas de velocidad en los golpes, impact frame blanco/negro y movimiento a doses.",
      defecto: { contorno: { grosor: 0.0035, color: [0, 0, 0] }, tonos: 3, dosesFps: 12, grano: 0.025, vineta: 0.25, impactos: [], velocidad: null },
    },
    neutro: {
      id: "neutro", nombre: "Neutro",
      descripcion: "Planos y modelos con cámara real, sin estilización (colores planos, luz simple); admite impact frame y líneas de velocidad. Para revelados, paralaje y dolly zoom limpios.",
      defecto: { grano: 0.02, vineta: 0.2, impactos: [], velocidad: null },
    },
    papel: {
      id: "papel", nombre: "Papel recortado",
      descripcion: "Capas de papel a distinta profundidad con borde irregular, sombra desplazada, fibra de papel y un leve balanceo tipo stop-motion.",
      defecto: { borde: 9, irregularidad: 0.035, sombra: { dx: 0.09, dy: -0.12, opacidad: 0.38, desenfoque: 10 }, balanceo: { grados: 1.4, hz: 0.35 }, stopMotionFps: 10, grano: 0.035, vineta: 0.3 },
    },
  };
  var TIPOS_CAPA = ["imagen", "texto", "forma"];
  var FORMAS = ["rect", "blob", "colina", "circulo", "nube"];

  /** Parámetros del estilo con sus valores por defecto y topes; `errores` lista lo que no se pudo aceptar. */
  function normalizarEstilo(id, p) {
    p = p && typeof p === "object" ? p : {};
    var E = ESTILOS[id], er = [];
    if (!E) return { ok: false, errores: ["Estilo 3D desconocido: «" + id + "». Disponibles: " + Object.keys(ESTILOS).join(", ") + "."], valor: null };
    var d = E.defecto, v;
    if (id === "anime") {
      var co = p.contorno || {};
      v = {
        contorno: { grosor: num(co.grosor, d.contorno.grosor, 0.0005, 0.02), color: Array.isArray(co.color) && co.color.length === 3 ? co.color.map(function (x) { return num(x, 0, 0, 1); }) : d.contorno.color.slice() },
        tonos: Math.round(num(p.tonos, d.tonos, 2, 5)), dosesFps: Math.round(num(p.dosesFps, d.dosesFps, 6, 30)),
        grano: num(p.grano, d.grano, 0, 0.3), vineta: num(p.vineta, d.vineta, 0, 1),
        impactos: normalizarImpactos(p.impactos, er), velocidad: normalizarVelocidad(p.velocidad, er),
      };
    } else if (id === "neutro") {
      v = { dosesFps: 0, grano: num(p.grano, d.grano, 0, 0.3), vineta: num(p.vineta, d.vineta, 0, 1), impactos: normalizarImpactos(p.impactos, er), velocidad: normalizarVelocidad(p.velocidad, er) };
    } else {
      var sh = p.sombra || {}, ba = p.balanceo || {};
      v = {
        borde: num(p.borde, d.borde, 0, 30), irregularidad: num(p.irregularidad, d.irregularidad, 0, 0.2),
        sombra: { dx: num(sh.dx, d.sombra.dx, -0.5, 0.5), dy: num(sh.dy, d.sombra.dy, -0.5, 0.5), opacidad: num(sh.opacidad, d.sombra.opacidad, 0, 1), desenfoque: num(sh.desenfoque, d.sombra.desenfoque, 0, 40) },
        balanceo: { grados: num(ba.grados, d.balanceo.grados, 0, 10), hz: num(ba.hz, d.balanceo.hz, 0.05, 3) },
        stopMotionFps: Math.round(num(p.stopMotionFps, d.stopMotionFps, 0, 30)), grano: num(p.grano, d.grano, 0, 0.3), vineta: num(p.vineta, d.vineta, 0, 1),
      };
    }
    return { ok: er.length === 0, errores: er, valor: v };
  }

  // ------------------------------------------------------------------ impact frame
  /** Un golpe = 2-4 cuadros de impacto (por defecto 3) a partir del segundo `at`. */
  function normalizarImpactos(lista, er) {
    var out = [];
    (Array.isArray(lista) ? lista : []).forEach(function (x, i) {
      var at = Number(x && x.at);
      if (!(at >= 0)) { if (er) er.push("El impacto " + (i + 1) + " necesita «at» (segundo, ≥ 0)."); return; }
      out.push({ at: at, cuadros: Math.round(num(x.cuadros, 3, 2, 4)) });
    });
    return out.sort(function (a, b) { return a.at - b.at; });
  }
  /**
   * ¿El cuadro de t es de impacto? Devuelve { activa, k, n, modo }.
   * Modos por cuadro (k = 0..n-1): 0 «umbral» (la imagen en blanco y negro duro, invertida), 1 «lineas-negras» (blanco con la silueta negra y
   * líneas radiales negras), 2 «lineas-blancas» (negro con líneas blancas), 3 «flash» (blanco que se apaga). Con 2 cuadros: umbral + lineas-negras.
   */
  var MODOS = ["umbral", "lineas-negras", "lineas-blancas", "flash"];
  function faseImpacto(t, fps, impactos) {
    var i = Math.floor(t * fps + 1e-6), lista = impactos || [];
    for (var j = 0; j < lista.length; j++) {
      var a = Math.round(lista[j].at * fps), n = lista[j].cuadros || 3;
      if (i >= a && i < a + n) { var k = i - a; return { activa: true, k: k, n: n, modo: MODOS[k] }; }
    }
    return { activa: false, k: -1, n: 0, modo: null };
  }
  /** Convierte las marcas de sonido del plan (hit, thud…) en impactos del anime. */
  function impactosDeSfx(sfx, o) {
    o = o || {};
    var tipos = o.tipos || ["hit", "thud"], n = o.cuadros || 3, last = -9;
    return (Array.isArray(sfx) ? sfx : []).filter(function (s) { return s && tipos.indexOf(s.type) >= 0 && Number(s.at) >= 0; })
      .map(function (s) { return { at: Number(s.at), cuadros: n }; }).sort(function (a, b) { return a.at - b.at; })
      .filter(function (x) { var ok = x.at - last >= 0.25; if (ok) last = x.at; return ok; });
  }

  // ------------------------------------------------------------------ líneas de velocidad
  function normalizarVelocidad(v, er) {
    if (!v || typeof v !== "object") return null;
    var modo = v.modo === "lineal" ? "lineal" : "radial";
    if (v.modo !== undefined && v.modo !== "radial" && v.modo !== "lineal" && er) er.push("Las líneas de velocidad solo son «radial» o «lineal» (llegó «" + v.modo + "»).");
    return { modo: modo, at: num(v.at, 0, 0, 600), dur: num(v.dur, 1, 0.1, 60), intensidad: num(v.intensidad, 0.8, 0, 1), centro: Array.isArray(v.centro) ? [num(v.centro[0], 0.5, 0, 1), num(v.centro[1], 0.5, 0, 1)] : [0.5, 0.5], angulo: num(v.angulo, 0, -180, 180), densidad: num(v.densidad, 0.55, 0.1, 1), tinta: v.tinta === "negro" ? "negro" : "blanco" };
  }
  /** Intensidad de las líneas de velocidad en t: sube rápido, se sostiene y cae (0..intensidad). */
  function envolventeVelocidad(t, v) {
    if (!v) return 0;
    var x = (t - v.at) / v.dur;
    if (x <= 0 || x >= 1) return 0;
    var atk = Math.min(1, x / 0.15), rel = Math.min(1, (1 - x) / 0.35);
    return v.intensidad * atk * atk * (3 - 2 * atk) * rel * rel * (3 - 2 * rel);
  }

  // ------------------------------------------------------------------ papel: contornos irregulares
  function mulberry(seed) { var s = seed | 0; return function () { s = (s + 0x6d2b79f5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  /** Ruido de valor 1D periódico (para cerrar el contorno): n puntos con suavizado. */
  function ruidoCiclico(rnd, n, celdas) {
    var g = []; for (var i = 0; i < celdas; i++) g.push(rnd() * 2 - 1);
    var out = [];
    for (var j = 0; j < n; j++) {
      var x = j / n * celdas, i0 = Math.floor(x) % celdas, i1 = (i0 + 1) % celdas, f = x - Math.floor(x), s = f * f * (3 - 2 * f);
      out.push(g[i0] * (1 - s) + g[i1] * s);
    }
    return out;
  }
  /** Ruido de dos octavas: ondulación suave + tijera fina (el corte a mano de un recorte). */
  function fino(rnd, n, celdas, celdasFinas) { var a = ruidoCiclico(rnd, n, celdas), b = ruidoCiclico(rnd, n, celdasFinas); return a.map(function (v, i) { return v * 0.75 + b[i] * 0.4; }); }
  /**
   * Contorno cerrado de una pieza de papel, en píxeles dentro de [0,ancho]x[0,alto], con borde irregular determinista por semilla.
   * forma: rect | blob | colina | circulo | nube. `irreg` = amplitud del ruido como fracción del lado menor.
   */
  function contornoPapel(forma, ancho, alto, semilla, irreg) {
    var rnd = mulberry(semilla | 0), pts = [], m = Math.min(ancho, alto), amp = (irreg === undefined ? 0.035 : irreg) * m;
    var cx = ancho / 2, cy = alto / 2, i, a, r;
    if (forma === "rect") {
      var lado = Math.max(12, Math.round((ancho + alto) / 24)), ru = fino(rnd, lado * 4, Math.max(6, lado), lado * 6);
      var P = [[0, 0], [ancho, 0], [ancho, alto], [0, alto]], k = 0;
      for (var s = 0; s < 4; s++) {
        var a0 = P[s], b0 = P[(s + 1) % 4];
        for (i = 0; i < lado; i++) { var f = i / lado, nx = b0[1] - a0[1], ny = a0[0] - b0[0], nl = Math.hypot(nx, ny) || 1, d = ru[k++] * amp; pts.push([a0[0] + (b0[0] - a0[0]) * f + nx / nl * d, a0[1] + (b0[1] - a0[1]) * f + ny / nl * d]); }
      }
    } else if (forma === "colina") {
      var N = 140, ru2 = fino(rnd, N * 2, 9, 70), fase = rnd() * 6.283;
      for (i = 0; i <= N; i++) { var xx = ancho * i / N, yy = alto * (0.38 + 0.22 * Math.sin(i / N * 6.283 * 1.3 + fase)) + ru2[i] * amp; pts.push([xx, yy]); }
      pts.push([ancho, alto], [0, alto]);
    } else {
      var n = 96, ru3 = fino(rnd, n, forma === "blob" ? 7 : 14, 40);
      for (i = 0; i < n; i++) {
        a = i / n * 6.283185307;
        r = forma === "circulo" ? 1 : forma === "nube" ? 0.78 + 0.22 * Math.abs(Math.sin(a * 3 + 1)) : 0.86 + 0.14 * Math.sin(a * 3 + 0.7);
        var rx = cx * r + ru3[i] * amp, ry = cy * r + ru3[i] * amp;
        pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
      }
    }
    return pts;
  }

  /**
   * Planos 2.5D a partir de las imágenes y los textos de una escena: reparte fondo / medio / frente.
   * items: [{ tipo:"imagen"|"texto", imagen?, texto?, capa?: "fondo"|"medio"|"frente" }]. Sin `capa`: la primera imagen va al fondo,
   * los textos al frente y lo demás al medio. Devuelve la lista de capas con su z (fracción de la distancia de cámara).
   */
  function planosAuto(items) {
    var lista = Array.isArray(items) ? items : [], vistoFondo = false;
    return lista.map(function (it, i) {
      var capa = CAPAS[it.capa] !== undefined ? it.capa : (it.tipo === "texto" ? "frente" : (!vistoFondo && it.tipo === "imagen" ? "fondo" : "medio"));
      if (capa === "fondo") vistoFondo = true;
      return Object.assign({}, it, { capa: capa, z: it.z !== undefined ? Number(it.z) : CAPAS[capa], orden: i });
    });
  }

  /** Valida el especificador de una escena 3D; devuelve la lista de errores (vacía = válido). */
  function validarEscena(spec, camara) {
    var er = [], tomas = spec && Array.isArray(spec.tomas) ? spec.tomas : null;
    if (!tomas || !tomas.length) return ["La escena 3D necesita «tomas»: una lista con al menos una toma."];
    tomas.forEach(function (t, i) {
      var p = "toma " + (i + 1) + ": ";
      if (!ESTILOS[t.estilo]) er.push(p + "estilo «" + t.estilo + "» desconocido (" + Object.keys(ESTILOS).join(", ") + ").");
      if (!(Number(t.dur) > 0)) er.push(p + "«dur» debe ser un número de segundos mayor que 0.");
      var mv = t.camara && t.camara.movimiento;
      if (mv && camara && !camara.LISTA.some(function (m) { return m.id === mv; }) && !camara.MAPA_2D[String(mv).toLowerCase()]) er.push(p + "movimiento de cámara «" + mv + "» desconocido.");
      (t.capas || []).forEach(function (c, j) {
        if (TIPOS_CAPA.indexOf(c.tipo) < 0) er.push(p + "capa " + (j + 1) + ": tipo «" + c.tipo + "» (" + TIPOS_CAPA.join(", ") + ").");
        if (c.tipo === "forma" && FORMAS.indexOf(c.forma) < 0) er.push(p + "capa " + (j + 1) + ": forma «" + c.forma + "» (" + FORMAS.join(", ") + ").");
      });
      var est = normalizarEstilo(t.estilo, t.estiloParams);
      if (ESTILOS[t.estilo] && !est.ok) est.errores.forEach(function (x) { er.push(p + x); });
    });
    return er;
  }

  return { ESTILOS: ESTILOS, CAPAS: CAPAS, FORMAS: FORMAS, TIPOS_CAPA: TIPOS_CAPA, MODOS_IMPACTO: MODOS, normalizarEstilo: normalizarEstilo, normalizarImpactos: normalizarImpactos, normalizarVelocidad: normalizarVelocidad, faseImpacto: faseImpacto, impactosDeSfx: impactosDeSfx, envolventeVelocidad: envolventeVelocidad, contornoPapel: contornoPapel, planosAuto: planosAuto, validarEscena: validarEscena, mulberry: mulberry };
});
