/*
 * Pradera · autocrítica del video: hoja de contacto y métricas OBJETIVAS medidas sobre los cuadros que dibuja el propio motor.
 *
 *   PV.analisis.analizar(canvas, o)  → { quieto:{pct, pares, intervalo}, escenas:[{ j, formato, t, texto:{cortado, fuera, bajoContraste}, personajes:{superpuestos, cortados} }] }
 *   PV.analisis.hoja(canvas, o)      → data:URL (jpeg) con N cuadros repartidos y su tiempo
 *   PV.analisis.movimiento(canvas,o) → { escenas:[{escena, formato, pares, activos, real, residual, bruto}], soloCamara:[n], pctTiempo } MOVIMIENTO REAL: por escena,
 *                                       cuánto del cuadro cambia DESCONTANDO la cámara (y el fondo que se desliza): se dibuja el contenido SIN cámara, con el fondo
 *                                       congelado, y además se descuenta la traslación/escala global que quede (alineación de miniaturas, `residualAlineado`).
 *   PV.analisis.tomas(canvas, o)     → { max, paso, umbral, lista:[{de, a, dur}] } tomas SOSTENIDAS: tramos en que la imagen (sin subtítulos) casi no se aparta
 *                                       del cuadro con que empezó el tramo (menos del 3 % de los píxeles de una miniatura de 48 px cambia FUERTE contra ese ancla:
 *                                       una textura que se desliza o un brillo que respira no cuentan). Ninguna debería pasar de 3 s.
 *
 * Nada de esto mira imágenes con un modelo: son píxeles y cajas. «Video quieto» = porcentaje de instantes en que el cuadro es casi idéntico al de
 * 0,2 s antes (menos del 0,4 % de los píxeles cambia). El contraste del texto se mide sobre los píxeles de su caja (claro contra oscuro, WCAG).
 */
(function (root) {
  "use strict";
  /**
   * MOVIMIENTO REAL (2026-11-21, «fondo corredizo, sin dinamismo»): fracción de píxeles de una miniatura de luminancia que cambia FUERTE entre dos cuadros
   * DESPUÉS de descontar la mejor traslación + escala global (lo que hace una cámara: deslizar, acercar, alejar). Búsqueda exhaustiva chica: escala en MOV.escalas,
   * desplazamiento de ±MOV.desp píxeles de la miniatura; se mide en el interior (sin el borde que entra o sale por el desplazamiento). Pura: sirve en la página
   * (sobre el render sin cámara) y en Node (sobre los cuadros de un MP4 ya hecho, p. ej. para comparar videos viejos sin guion).
   *   a, b = luminancias (0-255) de w x h · → { residual, bruto, escala, dx, dy }
   */
  var MOV = { paso: 0.4, dt: 0.2, ancho: 64, fuerte: 30, umbral: 0.02, activoMin: 0.5, escalas: [0.96, 0.98, 1, 1.02, 1.04], desp: 3, borde: 0.08, maxSoloCamara: 1, maxPctTiempo: 30 };
  function residualAlineado(a, b, w, h, o) {
    o = o || {}; var esc = o.escalas || MOV.escalas, D = o.desp === undefined ? MOV.desp : o.desp, F = o.fuerte || MOV.fuerte, bo = Math.round(Math.min(w, h) * (o.borde === undefined ? MOV.borde : o.borde)) + D;
    var cx = (w - 1) / 2, cy = (h - 1) / 2, x0 = bo, x1 = w - bo, y0 = bo, y1 = h - bo, n = Math.max(1, (x1 - x0) * (y1 - y0));
    var cuenta = function (s, dx, dy, tope) {
      var c = 0;
      for (var y = y0; y < y1; y++) {
        var fy = (y - cy) * s + cy + dy, iy = Math.floor(fy), ty = fy - iy; if (iy < 0) { iy = 0; ty = 0; } else if (iy >= h - 1) { iy = h - 2; ty = 1; }
        for (var x = x0; x < x1; x++) {
          var fx = (x - cx) * s + cx + dx, ix = Math.floor(fx), tx = fx - ix; if (ix < 0) { ix = 0; tx = 0; } else if (ix >= w - 1) { ix = w - 2; tx = 1; }
          var k = iy * w + ix, v = (b[k] * (1 - tx) + b[k + 1] * tx) * (1 - ty) + (b[k + w] * (1 - tx) + b[k + w + 1] * tx) * ty;       // bilineal: un acercamiento de 2 % no deja bordes falsos
          if (Math.abs(a[y * w + x] - v) > F) c++;
        }
        if (c > tope) return c;
      }
      return c;
    };
    var bruto = cuenta(1, 0, 0, Infinity), mejor = bruto, ms = 1, mdx = 0, mdy = 0;
    for (var i = 0; i < esc.length; i++) for (var dy = -D; dy <= D; dy++) for (var dx = -D; dx <= D; dx++) {
      if (esc[i] === 1 && dx === 0 && dy === 0) continue;
      var c = cuenta(esc[i], dx, dy, mejor); if (c < mejor) { mejor = c; ms = esc[i]; mdx = dx; mdy = dy; }
    }
    return { residual: mejor / n, bruto: bruto / n, escala: ms, dx: mdx, dy: mdy };
  }
  /** Juicio de una lista de escenas medidas: cuáles solo tienen cámara/fondo y qué parte del tiempo suman. */
  function juicioMovimiento(escenas, total, o) {
    o = Object.assign({}, MOV, o || {});
    var solo = escenas.filter(function (e) { return e.pares > 0 && e.real < o.activoMin; }), tSolo = solo.reduce(function (a, e) { return a + (e.dur || 0); }, 0);
    return { soloCamara: solo.map(function (e) { return e.escena; }), pctTiempo: total > 0 ? Math.round(tSolo / total * 1000) / 10 : 0, ok: solo.length <= o.maxSoloCamara && (total > 0 ? tSolo / total * 100 : 0) <= o.maxPctTiempo };
  }
  /** fracción del alto que se mide (sin subtítulo): la banda de la producción o, con subtítulos y sin banda, el 75 % de arriba. */
  function altoSinSubtitulo(gu, H) { var b = gu && gu.produccion && gu.produccion.banda, sub = gu && gu.subtitulos && gu.subtitulos.modo && gu.subtitulos.modo !== "off"; if (b > 0 && b < (H || 1920)) return b / (H || 1920); return sub ? 0.75 : 1; }
  if (typeof module === "object" && module.exports) module.exports = { MOV: MOV, residualAlineado: residualAlineado, juicioMovimiento: juicioMovimiento, altoSinSubtitulo: altoSinSubtitulo };
  var PV = root.PraderaVideo;
  if (!PV || PV.analisis) return;
  var lum = function (r, g, b) { var f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  var AN = PV.analisis = {};

  /** `fr` (0-1): solo la parte de arriba del cuadro (r9: el movimiento se mide SIN la franja del subtítulo, que siempre se mueve). */
  function mini(canvas, w, h, fr) { var c = document.createElement("canvas"); c.width = w; c.height = h; var g = c.getContext("2d", { willReadFrequently: true }); if (fr > 0 && fr < 1) g.drawImage(canvas, 0, 0, canvas.width, Math.max(1, Math.round(canvas.height * fr)), 0, 0, w, h); else g.drawImage(canvas, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; }
  AN.altoSinSubtitulo = altoSinSubtitulo;
  /** Miniatura PROMEDIADA (se achica a la mitad varias veces, con suavizado alto): una reducción de un golpe muestrea pocos píxeles y el grano o una rejilla fina parecen cambio. */
  function miniSuave(canvas, w, h) {
    var src = canvas, sw = canvas.width, sh = canvas.height;
    while (sw / 2 >= w * 1.5) { var c = document.createElement("canvas"); c.width = Math.round(sw / 2); c.height = Math.round(sh / 2); var x = c.getContext("2d"); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high"; x.drawImage(src, 0, 0, c.width, c.height); src = c; sw = c.width; sh = c.height; }
    var k = document.createElement("canvas"); k.width = w; k.height = h; var g = k.getContext("2d", { willReadFrequently: true }); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, w, h); return g.getImageData(0, 0, w, h).data;
  }
  /** Cambio PERCEPTIBLE entre dos miniaturas: fracción de píxeles que cambian más de `fuerte` (suma de |ΔR|+|ΔG|+|ΔB|); un velo o un brillo que respira no llega. */
  function cambioFuerte(a, b, fuerte) { var n = a.length / 4, c = 0; for (var i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > fuerte) c++; return c / n; }
  function cambio(a, b) { var n = a.length / 4, c = 0; for (var i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 36) c++; return c / n; }

  /**
   * TEXTO CORTADO — criterio (2026-11-21, caso 2026-11-25: un titular salía por los dos bordes y el control decía «ningún texto cortado»).
   * Antes se medía UN solo instante por escena (al 78 %): lo que se cortaba al final de un empuje de cámara, o en otro momento, no se veía.
   * Ahora se mide la caja REAL en pantalla (PV.rects ya lleva la transformación de la cámara y de la animación: es el equivalente al getBoundingClientRect de un DOM;
   * aquí todo es lienzo, no hay scrollWidth) en un instante cada `paso` s de toda la escena, y se juzga la RACHA de instantes seguidos en que un mismo texto está cortado:
   *   - cortado = su caja sale del cuadro más de 0,15 % del lado (3 px en 1920): tocar el borde ya es perder letras, no hace falta que falte el 2 % del texto (el caso real salía 4 px por cada lado)
   *     (y no está entero fuera: un texto aparcado fuera de cuadro no se ve, no está «cortado»).
   *   - PERMITIDO: que entre o salga del cuadro mientras algo se mueve: racha de hasta 0,4 s con el texto en movimiento, y todo instante dentro de la ventana de una transición
   *     entre escenas (el texto saliente se desliza fuera por diseño).
   *   - FALLA: racha mayor de 0,4 s (sostenido: no se puede leer), o 2 instantes seguidos quietos (en reposo) con el texto cortado, sea cual sea la duración.
   * «Quieto» = su centro se movió menos del 0,3 % del ancho entre dos instantes (0,1 s).
   * Función pura (sin DOM): recibe [{ t, trans, rects:[{x,y,w,h,t,a}] }] y devuelve ["texto (lado, de x a y s)", …].
   */
  AN.CORTE = { paso: 0.1, tolerancia: 0.0015, sostenidoMax: 0.4, reposoMuestras: 2, quietoFrac: 0.003 };
  AN.cortes = function (muestras, W, H, o) {
    var C = Object.assign({}, AN.CORTE, o || {}), porTexto = {}, orden = [];
    muestras.forEach(function (m, i) {
      var vistos = {};
      m.rects.forEach(function (r) {
        if (!(r.a > 0.5) || !r.t || r.w < 6 || r.h < 6) return;
        var nombre = String(r.t).slice(0, 30), n = vistos[nombre] = (vistos[nombre] || 0) + 1, k = nombre + "#" + n;
        if (r.x + r.w <= 0 || r.x >= W || r.y + r.h <= 0 || r.y >= H) { (porTexto[k] = porTexto[k] || { nombre: nombre, pts: [] }).pts.push({ i: i, t: m.t, fuera: true }); return; }       // entero fuera de cuadro: no se ve
        var izq = Math.max(0, -r.x), der = Math.max(0, r.x + r.w - W), arr = Math.max(0, -r.y), aba = Math.max(0, r.y + r.h - H);
        var cort = (izq + der) > C.tolerancia * W || (arr + aba) > C.tolerancia * H;
        if (!porTexto[k]) { porTexto[k] = { nombre: nombre, pts: [] }; orden.push(k); }
        porTexto[k].pts.push({ i: i, t: m.t, trans: !!m.trans, cort: cort && !m.trans, cx: r.x + r.w / 2, cy: r.y + r.h / 2, lado: izq > 0 && izq >= der ? "izquierdo" : der > 0 ? "derecho" : arr > 0 && arr >= aba ? "superior" : "inferior" });
      });
    });
    var out = [];
    orden.forEach(function (k) {
      var pts = porTexto[k].pts.filter(function (p) { return !p.fuera; }), racha = [];
      var cerrar = function () {
        if (!racha.length) return;
        var quietos = 0, mejor = 0, dur = racha[racha.length - 1].t - racha[0].t + C.paso;
        racha.forEach(function (p, q) {
          var v = racha[q + 1] || racha[q - 1], quieto = v && (Math.abs(v.cx - p.cx) + Math.abs(v.cy - p.cy)) < C.quietoFrac * W;
          quietos = quieto ? quietos + 1 : 0; mejor = Math.max(mejor, quietos);
        });
        if (dur > C.sostenidoMax + 1e-6 || mejor >= C.reposoMuestras) out.push(porTexto[k].nombre + " (borde " + racha[0].lado + ", de " + Math.round(racha[0].t * 10) / 10 + " a " + Math.round((racha[racha.length - 1].t + C.paso) * 10) / 10 + " s)");
        racha = [];
      };
      pts.forEach(function (p, q) {
        if (p.cort && (!racha.length || p.i === racha[racha.length - 1].i + 1)) racha.push(p);
        else { cerrar(); if (p.cort) racha.push(p); }
      });
      cerrar();
    });
    return out;
  };
  AN.TOMA_PASO = 0.25; AN.TOMA_UMBRAL = 0.03; AN.TOMA_ANCHO = 48; AN.TOMA_FUERTE = 120;
  /** Tomas sostenidas: se dibuja cada 0,25 s SIN subtítulos y se compara contra el cuadro ancla del tramo; cuando cambia más del umbral, empieza otra toma. */
  AN.tomas = function (canvas, o) {
    o = o || {}; var G = root.__praderaGuion, total = G.total(), paso = o.paso || AN.TOMA_PASO, umbral = o.umbral || AN.TOMA_UMBRAL, tw = AN.TOMA_ANCHO, th = Math.max(8, Math.round(tw * canvas.height / canvas.width));       // miniatura gruesa: una textura fina que se desliza (rejilla, grano) no cuenta como cambio de toma
    var dib = function (t) { if (G.frameSinSubtitulos) G.frameSinSubtitulos(t); else G.frame(t, Math.round(t * (o.fps || 30))); return miniSuave(canvas, tw, th); };
    var lista = [], t0 = 0, ancla = dib(0), max = 0;
    for (var t = paso; t <= total - 1e-6; t += paso) {
      var m = dib(t); var cm = cambioFuerte(ancla, m, AN.TOMA_FUERTE);
      if (cm >= umbral) { if (t - t0 > 1.5) lista.push({ de: Math.round(t0 * 100) / 100, a: Math.round(t * 100) / 100, dur: Math.round((t - t0) * 100) / 100 }); max = Math.max(max, t - t0); t0 = t; ancla = m; }
    }
    var fin = total - t0; max = Math.max(max, fin); if (fin > 1.5) lista.push({ de: Math.round(t0 * 100) / 100, a: Math.round(total * 100) / 100, dur: Math.round(fin * 100) / 100 });
    return { max: Math.round(max * 100) / 100, paso: paso, umbral: umbral, lista: lista.filter(function (x) { return x.dur > 3; }) };
  };

  AN.MOV = MOV; AN.residualAlineado = residualAlineado; AN.juicioMovimiento = juicioMovimiento;
  function lumMini(canvas, w, h) { var d = miniSuave(canvas, w, h), v = new Float32Array(w * h); for (var i = 0, j = 0; i < d.length; i += 4, j++) v[j] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; return v; }
  /**
   * Movimiento real por escena: pares de cuadros (t, t + dt) cada `paso` s en el tramo PROPIO de la escena (sin las transiciones), dibujados SIN cámara, sin
   * subtítulos ni atmósfera y con el fondo congelado (G.frameContenido); a lo que quede se le descuenta la traslación/escala global. Un par es «activo» si el
   * residual pasa MOV.umbral; la escena «solo tiene cámara» si menos de MOV.activoMin de sus pares son activos.
   */
  AN.movimiento = function (canvas, o) {
    o = Object.assign({}, MOV, o || {}); var G = root.__praderaGuion, esc = G.escenas(), total = G.total(), tw = o.ancho, th = Math.max(8, Math.round(tw * canvas.height / canvas.width));
    var dib = function (t) { if (G.frameContenido) G.frameContenido(t); else if (G.frameSinSubtitulos) G.frameSinSubtitulos(t); else G.frame(t); return lumMini(canvas, tw, th); };
    var out = esc.map(function (e, j) {
      var nx = esc[j + 1], fin = Math.min(e.ini + e.dur, nx ? nx.start : total) - o.dt - 0.05, ini = e.ini + 0.15, pares = 0, activos = 0, sr = 0, sb = 0;
      for (var t = ini; t <= fin + 1e-6; t += o.paso) {
        var r = residualAlineado(dib(t), dib(t + o.dt), tw, th, o); pares++; sr += r.residual; sb += r.bruto; if (r.residual >= o.umbral) activos++;
      }
      return { escena: j + 1, formato: e.formato, dur: Math.round(e.dur * 100) / 100, pares: pares, activos: activos, real: pares ? Math.round(activos / pares * 100) / 100 : 0, residual: pares ? Math.round(sr / pares * 10000) / 10000 : 0, bruto: pares ? Math.round(sb / pares * 10000) / 10000 : 0 };
    });
    var j = juicioMovimiento(out, total, o);
    return { escenas: out, soloCamara: j.soloCamara, pctTiempo: j.pctTiempo, ok: j.ok, umbral: o.umbral, paso: o.paso, dt: o.dt };
  };

  /**
   * TEXTO OCULTO y CARAS (2026-11-28): en las escenas animadas el texto vive dentro del cuadro de la caja; su registro (PK.__registro) dice si algo dibujado
   * DESPUÉS lo tapa, si un texto cae sobre una cara, si una cara queda tapada, si un personaje baja a la franja del subtítulo o si algo se pinta a sangre ahí.
   * Antes el medidor no veía nada de eso («texto cortado: ninguno» con «TIVOS» y «TAS 2» a la vista).
   */
  function oculto(rr, reg, d, per) {
    var add = function (lista, v) { if (lista.indexOf(v) < 0) lista.push(v); };
    rr.forEach(function (r) { if (r.tapado && r.t) { add(d.tapado, String(r.t).slice(0, 30)); add(d.cortado, String(r.t).slice(0, 30) + " (tapado)"); } if (r.sobreCara && r.t) add(d.sobreCara, String(r.t).slice(0, 30) + " → " + r.sobreCara.join("/")); });
    if (!reg) return;
    (reg.personajes || []).forEach(function (p) { if (p.tapada) add(per.caraTapada, p.id); if (p.enSubtitulo) add(per.enSubtitulo, p.id + " (" + p.enSubtitulo + " px)"); });
    if (reg.invade) add(d.invadeSubtitulo, "desde y=" + reg.invade.y0 + " (" + reg.invade.n + " pieza(s))");
  }
  AN.oculto = oculto;
  AN.analizar = function (canvas, o) {
    o = o || {}; var G = root.__praderaGuion, fps = o.fps || 30, total = G.total(), esc = G.escenas(), lay = G.layout(), W = lay.W, H = lay.H, k = canvas.width / W;
    var tw = 90, th = Math.max(8, Math.round(90 * canvas.height / canvas.width)), N = Math.min(o.muestras || 36, Math.max(4, Math.floor(total * 2))), inter = 0.2, pares = [], quietos = 0;
    for (var i = 0; i < N; i++) {
      var t = 0.4 + (total - 0.4 - inter - 0.2) * (i / Math.max(1, N - 1)); if (t < 0) t = 0;
      G.frame(t, Math.round(t * fps)); var a = mini(canvas, tw, th, o.altoMedido); G.frame(t + inter, Math.round((t + inter) * fps)); var b = mini(canvas, tw, th, o.altoMedido), c = cambio(a, b);
      pares.push({ t: Math.round(t * 100) / 100, cambio: Math.round(c * 10000) / 10000 }); if (c < 0.004) quietos++;
    }
    var escenas = [];
    var g2 = canvas.getContext("2d", { willReadFrequently: true });
    esc.forEach(function (e, j) {
      var tm = e.ini + e.dur * 0.78, rects = G.muestra(tm), cajas = (PV.cajas || []).slice(), sg0 = lay.seguro, d = { cortado: [], fuera: [], bajoContraste: [], solapaSubtitulo: [], tapado: [], sobreCara: [], invadeSubtitulo: [] }, per = { superpuestos: [], cortados: [], caraTapada: [], enSubtitulo: [] };
      // con cámara o encuadre el contenido se agranda (hasta PD.ZOOM_SEGURO, 1,12) alrededor del centro: la zona segura se mide con ese margen; PD.camaraEscena limita el texto a esa misma zona
      var kz = (e.camara && e.camara !== "ninguna") || (e.encuadre && e.encuadre !== "general") ? (root.PraderaDireccion ? root.PraderaDireccion.ZOOM_SEGURO : 1.12) : 1, sg = { x: W / 2 + (sg0.x - W / 2) * kz, y: H / 2 + (sg0.y - H / 2) * kz, w: sg0.w * kz, h: sg0.h * kz };
      // texto de la escena solapado con el subtítulo: en 4 instantes de la escena, ¿un texto que NO es subtítulo cae dentro de la caja del subtítulo?
      [0.3, 0.5, 0.7, 0.9].forEach(function (u) {
        var rr = G.muestra(e.ini + e.dur * u), cap = rr.filter(function (r) { return r.c && r.a > 0.5; });
        oculto(rr, PV.regSim || null, d, per);
        if (!cap.length) return;
        var x0 = Math.min.apply(null, cap.map(function (r) { return r.x; })) - 18, y0 = Math.min.apply(null, cap.map(function (r) { return r.y; })) - 18, x1 = Math.max.apply(null, cap.map(function (r) { return r.x + r.w; })) + 18, y1 = Math.max.apply(null, cap.map(function (r) { return r.y + r.h; })) + 18;
        rr.forEach(function (r) {
          if (r.c || !(r.a > 0.5) || !r.t || r.w < 6) return;
          var iw = Math.min(x1, r.x + r.w) - Math.max(x0, r.x), ih = Math.min(y1, r.y + r.h) - Math.max(y0, r.y);
          if (iw > 0 && ih > 0 && iw * ih > 0.25 * r.w * r.h && d.solapaSubtitulo.indexOf(String(r.t).slice(0, 30)) < 0) d.solapaSubtitulo.push(String(r.t).slice(0, 30));
        });
      });
      // texto cortado: la caja real en pantalla en un instante cada 0,1 s de TODA la escena (no solo al 78 %); ver AN.cortes
      var ms = [], nxe = esc[j + 1], hasta = e.ini + e.dur - 0.02;
      for (var tt = e.ini + AN.CORTE.paso / 2; tt < hasta; tt += AN.CORTE.paso) ms.push({ t: tt, trans: !!nxe && nxe.start < nxe.ini && tt >= nxe.start - 1e-9, rects: G.muestra(tt).filter(function (r) { return !r.c; }) });
      AN.cortes(ms, W, H).forEach(function (c) { d.cortado.push(c); });
      // El barrido dejó otro instante en el canvas: restituir el cuadro de estas cajas.
      rects = G.muestra(tm).filter(function (r) { return !r.c; }); // el subtítulo ya se midió aparte
      rects.forEach(function (r) {
        if (!(r.a > 0.5) || !r.t || r.w < 6 || r.h < 6) return;
        var ox = Math.max(0, -r.x) + Math.max(0, r.x + r.w - W), oy = Math.max(0, -r.y) + Math.max(0, r.y + r.h - H);
        if (ox > AN.CORTE.tolerancia * W || oy > AN.CORTE.tolerancia * H) return;        // cortado en este instante: ya lo juzgó AN.cortes (racha); aquí no tiene sentido medir su contraste ni su zona
        if (r.x < sg.x - 12 || r.x + r.w > sg.x + sg.w + 12 || r.y < sg.y - 12 || r.y + r.h > sg.y + sg.h + 12) d.fuera.push(String(r.t).slice(0, 30));
        var x0 = Math.max(0, Math.floor(r.x * k)), y0 = Math.max(0, Math.floor(r.y * k)), w = Math.min(canvas.width - x0, Math.ceil(r.w * k)), h = Math.min(canvas.height - y0, Math.ceil(r.h * k));
        if (w < 4 || h < 4) return;
        var px = g2.getImageData(x0, y0, Math.min(w, 260), Math.min(h, 120)).data, ls = [];
        for (var q = 0; q < px.length; q += 16) ls.push(lum(px[q], px[q + 1], px[q + 2]));
        ls.sort(function (x, y) { return x - y; });
        var lo = ls[Math.floor(ls.length * 0.05)], hi = ls[Math.floor(ls.length * 0.95)], ratio = (hi + 0.05) / (lo + 0.05);
        if (ratio < 3 && String(r.t).trim().length > 1) d.bajoContraste.push(String(r.t).slice(0, 30) + " (" + ratio.toFixed(1) + ":1)");
      });
      var ps = cajas.filter(function (c) { return !c.mueve; });
      for (var a = 0; a < ps.length; a++) {
        var c1 = ps[a];
        if (c1.x1 <= 0 || c1.x0 >= W) continue;          // fuera de cuadro por composición (corte limpio), no cortado a medias
        if (c1.x0 < -0.015 * W || c1.x1 > 1.015 * W || c1.y0 < -0.01 * H) per.cortados.push(c1.q);
        for (var b2 = a + 1; b2 < ps.length; b2++) { var c2 = ps[b2], ov = Math.min(c1.b1, c2.b1) - Math.max(c1.b0, c2.b0), mn = Math.min(c1.b1 - c1.b0, c2.b1 - c2.b0); if (ov > 0.25 * mn) per.superpuestos.push(c1.q + "/" + c2.q); }
      }
      escenas.push({ j: j, formato: e.formato, t: Math.round(tm * 100) / 100, texto: d, personajes: per });
    });
    var tomas = o.tomas === false ? null : AN.tomas(canvas, o);
    var movimiento = o.movimiento === false ? null : AN.movimiento(canvas, {});
    return { tomas: tomas, movimiento: movimiento, quieto: { pct: Math.round(quietos / N * 1000) / 10, pares: pares.length, intervalo: inter, cambioMedio: Math.round(pares.reduce(function (s, p) { return s + p.cambio; }, 0) / pares.length * 10000) / 10000 }, escenas: escenas };
  };

  /** Hoja de contacto: n cuadros repartidos (uno por escena como mínimo cuando caben), en cols columnas, con el segundo de cada uno. */
  AN.hoja = function (canvas, o) {
    o = o || {}; var G = root.__praderaGuion, fps = o.fps || 30, total = G.total(), n = o.tiempos && o.tiempos.length ? Math.min(24, o.tiempos.length) : Math.max(2, Math.min(24, o.n || 12)), cols = o.cols || 4, tw = o.ancho || 270, th = Math.round(tw * canvas.height / canvas.width), rows = Math.ceil(n / cols), pad = 8;
    var c = document.createElement("canvas"); c.width = cols * (tw + pad) + pad; c.height = rows * (th + 26 + pad) + pad; var g = c.getContext("2d");
    g.fillStyle = "#111"; g.fillRect(0, 0, c.width, c.height); g.font = "16px sans-serif"; g.textBaseline = "top";
    for (var i = 0; i < n; i++) {
      var t = o.tiempos && o.tiempos.length ? Math.min(total - 1 / fps, o.tiempos[i]) : Math.min(total - 1 / fps, 0.1 + (total - 0.2) * (i / Math.max(1, n - 1)));
      G.frame(t, Math.round(t * fps));
      var x = pad + (i % cols) * (tw + pad), y = pad + Math.floor(i / cols) * (th + 26 + pad);
      g.drawImage(canvas, x, y, tw, th); g.fillStyle = "#eee"; g.fillText(t.toFixed(1) + " s", x + 2, y + th + 4);
    }
    return c.toDataURL("image/jpeg", 0.85);
  };
})(typeof window !== "undefined" ? window : globalThis);
