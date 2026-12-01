/*
 * Pradera · formatos de COMPOSICIÓN: herramientas para que un bot arme piezas dinámicas desde cero (no plantillas fijas).
 *
 *   lamina          una composición grande (tarjetas con título, texto e icono por código) y una CÁMARA VIRTUAL 2D que la recorre por zonas
 *                   con aceleración suave; la zona activa brilla en el borde (acento) y el resto se atenúa. Un solo plano continuo.
 *   dividida        pantalla dividida en 2 o 3 franjas (apiladas o lado a lado); cada franja trae su contenido (formato, imagen, personaje, texto)
 *   comparador      antes/después con un divisor blanco fino que BARRE en 3 a 4 s sobre dos imágenes o paneles
 *   terminal        terminal que se teclea (con etiquetas de color)
 *   contador        número que cuenta hasta su valor
 *   progreso        barras de progreso
 *   tabla-barras    tabla con barras comparativas
 *   tira-film       tira de film con cuadros que pasan (galería rápida)
 *   tarjeta-codigo  tarjeta de código con colores y líneas resaltadas
 *   ventana-app     ventana de aplicación con marco y fondo desenfocado para una captura
 *   paisaje         pixel art: bosque con follaje de onda viajera o río con agua en 6 capas (bucle exacto)
 *
 * Cada uno devuelve { ev, draw(g, t), info(t) }; info(t) entrega el estado interno (zona activa, divisor, franjas…) para revisar y probar.
 */
(function (root) {
  "use strict";
  var PV = root.PraderaVideo;
  if (!PV || !PV.formatos || !PV.fmt || PV.formatos.lamina) return;
  var F = PV.formatos, A = PV.anim, ease = PV.ease, clamp = PV.clamp, lerp = PV.lerp, FM = PV.fmt, EV = FM.EV;
  var inOut = function (p) { p = clamp(p); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };
  var outC = function (p) { p = clamp(p); return 1 - Math.pow(1 - p, 3); };
  var sm = function (p) { p = clamp(p); return p * p * (3 - 2 * p); };

  // ---------------------------------------------------------------- iconos por código
  PV.ICONOS = ["rayo", "check", "engranaje", "grafico", "candado", "reloj", "nube", "chat", "lupa", "cohete", "bombilla", "estrella", "corazon", "usuario", "moneda", "flecha"];
  PV.icono = function (g, nombre, cx, cy, r, color) {
    g.save(); g.translate(cx, cy); g.strokeStyle = color; g.fillStyle = color; g.lineWidth = Math.max(2, r * 0.16); g.lineCap = "round"; g.lineJoin = "round";
    var P = function () { g.beginPath(); for (var i = 0; i < arguments.length; i += 2) i ? g.lineTo(arguments[i] * r, arguments[i + 1] * r) : g.moveTo(arguments[i] * r, arguments[i + 1] * r); };
    switch (nombre) {
      case "rayo": P(0.15, -0.9, -0.5, 0.1, -0.02, 0.1, -0.2, 0.9, 0.5, -0.15, 0.02, -0.15); g.closePath(); g.fill(); break;
      case "check": P(-0.7, 0.05, -0.2, 0.55, 0.75, -0.55); g.stroke(); break;
      case "engranaje": g.beginPath(); g.arc(0, 0, r * 0.42, 0, Math.PI * 2); g.stroke(); for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4; g.beginPath(); g.moveTo(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58); g.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85); g.stroke(); } break;
      case "grafico": g.fillRect(-0.75 * r, 0.1 * r, 0.4 * r, 0.7 * r); g.fillRect(-0.2 * r, -0.35 * r, 0.4 * r, 1.15 * r); g.fillRect(0.35 * r, -0.8 * r, 0.4 * r, 1.6 * r); break;
      case "candado": g.fillRect(-0.55 * r, -0.05 * r, 1.1 * r, 0.8 * r); g.beginPath(); g.arc(0, -0.05 * r, 0.38 * r, Math.PI, 0); g.stroke(); break;
      case "reloj": g.beginPath(); g.arc(0, 0, r * 0.8, 0, Math.PI * 2); g.stroke(); P(0, -0.5, 0, 0, 0.4, 0.25); g.stroke(); break;
      case "nube": g.beginPath(); g.arc(-0.3 * r, 0.1 * r, 0.4 * r, Math.PI * 0.5, Math.PI * 1.5); g.arc(0.05 * r, -0.2 * r, 0.45 * r, Math.PI, 0); g.arc(0.45 * r, 0.1 * r, 0.35 * r, Math.PI * 1.5, Math.PI * 0.5); g.closePath(); g.fill(); break;
      case "chat": PV.rrect(g, -0.8 * r, -0.65 * r, 1.6 * r, 1.1 * r, 0.25 * r); g.fill(); g.beginPath(); g.moveTo(-0.3 * r, 0.4 * r); g.lineTo(-0.5 * r, 0.85 * r); g.lineTo(0.1 * r, 0.4 * r); g.fill(); break;
      case "lupa": g.beginPath(); g.arc(-0.15 * r, -0.15 * r, 0.5 * r, 0, Math.PI * 2); g.stroke(); P(0.2, 0.2, 0.8, 0.8); g.stroke(); break;
      case "cohete": g.beginPath(); g.moveTo(0, -0.9 * r); g.quadraticCurveTo(0.5 * r, -0.2 * r, 0.3 * r, 0.5 * r); g.lineTo(-0.3 * r, 0.5 * r); g.quadraticCurveTo(-0.5 * r, -0.2 * r, 0, -0.9 * r); g.fill(); P(-0.3, 0.5, -0.6, 0.85, -0.1, 0.65); g.stroke(); P(0.3, 0.5, 0.6, 0.85, 0.1, 0.65); g.stroke(); break;
      case "bombilla": g.beginPath(); g.arc(0, -0.2 * r, 0.55 * r, 0, Math.PI * 2); g.fill(); g.fillRect(-0.25 * r, 0.4 * r, 0.5 * r, 0.14 * r); g.fillRect(-0.18 * r, 0.62 * r, 0.36 * r, 0.12 * r); break;
      case "estrella": g.beginPath(); for (var k = 0; k < 10; k++) { var ra = k % 2 ? 0.4 * r : 0.9 * r, an = -Math.PI / 2 + k * Math.PI / 5; g.lineTo(Math.cos(an) * ra, Math.sin(an) * ra); } g.closePath(); g.fill(); break;
      case "corazon": g.beginPath(); g.moveTo(0, 0.75 * r); g.bezierCurveTo(-1 * r, 0, -0.7 * r, -0.8 * r, 0, -0.3 * r); g.bezierCurveTo(0.7 * r, -0.8 * r, 1 * r, 0, 0, 0.75 * r); g.fill(); break;
      case "usuario": g.beginPath(); g.arc(0, -0.35 * r, 0.3 * r, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(0, 0.75 * r, 0.7 * r, Math.PI * 1.15, Math.PI * 1.85); g.lineWidth = r * 0.3; g.stroke(); break;
      case "moneda": g.beginPath(); g.arc(0, 0, r * 0.8, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(0, 0, r * 0.45, 0, Math.PI * 2); g.stroke(); break;
      default: P(-0.8, 0, 0.7, 0); g.stroke(); P(0.2, -0.5, 0.75, 0, 0.2, 0.5); g.stroke();
    }
    g.restore();
  };
  var ACC = function (S, z) { return S.color(z && z.acento === "acento2" ? "acento2" : "acento"); };
  /** Texto en bloque con las palabras *marcadas* en el color de acento. Devuelve el diseño (alto en .h). */
  function bloque(g, S, str, bx, by, maxW, maxH, o) {
    o = o || {};
    var lay = S.flujo(g, str, { maxW: maxW, maxH: maxH, max: o.max || 60, min: o.min || 24, role: o.role || "sans", weight: o.weight, lh: o.lh || 1.12, upper: o.upper, align: o.align || "left" });
    lay.words.forEach(function (w) { S.txt(g, w.t, { x: bx + w.x, y: by + w.y, size: lay.size, role: o.role || "sans", weight: o.weight, upper: o.upper, color: S.color(w.hi ? (o.hi || "acento") : (o.color || "texto"), o.alpha), crit: o.crit }); });
    return lay;
  }
  function medir(g, S, str, maxW, maxH, o) { return S.flujo(g, str, { maxW: maxW, maxH: maxH, max: o.max, min: o.min, role: o.role || "sans", weight: o.weight, lh: o.lh || 1.12, upper: o.upper, align: "left" }); }
  function pintaLay(g, S, lay, bx, by, o) { o = o || {}; lay.words.forEach(function (w) { S.txt(g, w.t, { x: bx + w.x, y: by + w.y, size: lay.size, role: o.role || "sans", weight: o.weight, upper: o.upper, color: S.color(w.hi ? (o.hi || "acento") : (o.color || "texto"), o.alpha), crit: typeof o.crit === "function" ? o.crit(bx + w.x, by + w.y - lay.size * 0.82, w.w, lay.size) : o.crit }); }); }
  var cover = FM.cover;
  /** La definición de caja del estilo (radio, borde, sombra). OJO: S.caja es la función que dibuja la caja, no sus datos. */
  var CJ = function (S) { return Object.assign({ borde: 0, radio: 24, sombra: false }, (S.def && S.def.caja) || {}); };

  // ================================================================ LÁMINA con cámara virtual
  F.lamina = function (g, d, S, L, len, ctx) {
    var W = L.W, H = L.H, u = Math.min(W, H), sg = L.seguro, zonas = (d.zonas || []).slice(0, 8), n = zonas.length, vertical = H >= W, E = EV();
    var cols = vertical ? 2 : 3, rows = Math.ceil(n / cols), cw = 0.46 * u, ch = 0.78 * cw, gap = 0.09 * u, hd = d.titulo ? 0.2 * u : 0;
    var SW = cols * cw + (cols + 1) * gap, SH = hd + rows * ch + (rows + 1) * gap;
    var pos = zonas.map(function (z, i) { var r = Math.floor(i / cols), c = i % cols; if (r % 2) c = cols - 1 - c; return { x: gap + c * (cw + gap), y: hd + gap + r * (ch + gap), w: cw, h: ch }; });
    var orden = (d.recorrido && d.recorrido.length ? d.recorrido : zonas.map(function (z, i) { return i + 1; })).map(function (k) { var idx = typeof k === "number" || /^\d+$/.test(String(k)) ? Number(k) - 1 : zonas.findIndex(function (z) { return z.id === k; }); return idx >= 0 && idx < n ? idx : 0; });
    var m = orden.length, mov = Math.min(0.85, len / (m + 2) * 0.55), sgcy = sg.y + sg.h / 2;
    var zOv = Math.min(W / SW, H / SH) * 0.92, zonaZ = function (i) { return Math.min(sg.w * 0.94 / cw, sg.h * 0.6 / ch); };
    // horario: llegada (a) y salida (s) de cada zona; con golpes declarados la zona j llega exactamente en el golpe j
    var gp = ctx.golpes || [], arr = [], sal = [], t0 = 0.3, fin = Math.max(0.5, len - (d.cierre === false ? 0 : Math.min(1.1, len * 0.12)));
    if (gp.length >= m) { for (var j = 0; j < m; j++) { arr.push(Math.max(mov, gp[j].de)); sal.push(j + 1 < m ? Math.max(arr[j] + 0.2, gp[j + 1].de - mov) : Math.max(arr[j] + 0.2, Math.min(fin, gp[j].a))); } }
    else { var tz = (fin - t0) / m; for (var j2 = 0; j2 < m; j2++) { arr.push(t0 + j2 * tz + mov); sal.push(j2 + 1 < m ? t0 + (j2 + 1) * tz : fin); } }
    var kf = [{ a: 0, s: arr[0] - mov, z: zOv, cx: SW / 2, cy: SH / 2, sy: H / 2 }];
    orden.forEach(function (idx, j) { var p = pos[idx]; kf.push({ a: arr[j], s: sal[j], z: zonaZ(idx), cx: p.x + p.w / 2, cy: p.y + p.h / 2, sy: sgcy, idx: idx }); });
    if (d.cierre !== false) kf.push({ a: len, s: len, z: zOv, cx: SW / 2, cy: SH / 2, sy: H / 2 });
    function cam(t) {
      var i = 0; for (var q = 0; q < kf.length; q++) if (t >= kf[q].a - 1e-9) i = q;
      var cur = kf[i], nx = kf[i + 1], dr = cur.idx !== undefined ? 0.07 : 0;       // en una zona la cámara nunca queda clavada: se acerca despacio (7 %) mientras se lee
      var zHold = function (q) { return cur.z * (1 + dr * clamp(q)); };
      if (!nx || t <= cur.s) return { z: zHold((t - cur.a) / Math.max(0.3, cur.s - cur.a)), cx: cur.cx, cy: cur.cy, sy: cur.sy };
      var p = inOut((t - cur.s) / Math.max(1e-6, nx.a - cur.s));
      return { z: Math.exp(lerp(Math.log(zHold(1)), Math.log(nx.z), p)), cx: lerp(cur.cx, nx.cx, p), cy: lerp(cur.cy, nx.cy, p), sy: lerp(cur.sy, nx.sy, p) };
    }
    function peso(j, t) { var a = sm((t - (arr[j] - mov * 0.6)) / (mov * 0.6)), b = 1 - sm((t - (sal[j] - 0.0)) / (mov * 0.8)); return clamp(Math.min(a, j === m - 1 && d.cierre === false ? 1 : b)); }
    // texto de cada tarjeta (medido una sola vez)
    var pad = 0.04 * u, inW = cw - pad * 2;
    var cont = zonas.map(function (z) {
      var tit = medir(g, S, z.titulo || "", inW, ch * 0.34, { max: 0.07 * u, min: 0.04 * u, role: "display", upper: false, lh: 1.05 });
      var tx = z.texto ? medir(g, S, z.texto, inW, ch - pad * 2 - 0.12 * u - tit.h - 12, { max: 0.043 * u, min: 0.03 * u, role: "sans", weight: 600, lh: 1.16, upper: false }) : null;
      return { tit: tit, tx: tx };
    });
    var titL = d.titulo ? medir(g, S, d.titulo, SW - gap * 2, hd * 0.8, { max: 0.085 * u, min: 0.05 * u, role: "display", upper: false, lh: 1.05 }) : null;
    E.add(0.05, "entrada", 0.6); orden.forEach(function (idx, j) { E.add(arr[j] - mov, "transicion", 0.35); E.add(arr[j], "golpe", 0.55); });
    var rad = Math.min(CJ(S).radio, 0.08 * u), hardShadow = !!CJ(S).sombra, camNow = null, cardFill = S.contraste("fondo", "#ffffff") < 2.2 ? PV.mix(S.c.tarjeta, "#ffffff", 0.75) : S.color("tarjeta");       // en estilos claros la tarjeta es papel blanco: si no, se pierde contra el fondo
    /** El texto solo cuenta (zona segura, contraste) cuando de verdad se ve entero dentro de la zona segura; el que está fuera de cuadro no se anota. */
    function critFn(x, y, w, h) {
      var c = camNow; if (!c) return false;
      var x0 = W / 2 + (x - c.cx) * c.z, x1 = W / 2 + (x + w - c.cx) * c.z, y0 = c.sy + (y - c.cy) * c.z, y1 = c.sy + (y + h - c.cy) * c.z;
      return x0 >= sg.x + 2 && x1 <= sg.x + sg.w - 2 && y0 >= sg.y + 2 && y1 <= sg.y + sg.h - 2;
    }
    function draw(g, t) {
      var c = cam(t), zoomK = clamp((c.z - zOv) / Math.max(1e-6, zonaZ(0) - zOv)); camNow = c;
      g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip();
      g.translate(W / 2, c.sy); g.scale(c.z, c.z); g.translate(-c.cx, -c.cy);
      // la lámina: panel grande con una trama de puntos
      g.save(); PV.rrect(g, 0, 0, SW, SH, 0.05 * u); g.fillStyle = S.color("tarjeta", 0.5); g.fill(); g.lineWidth = 0.004 * u; g.strokeStyle = S.color("tenue"); g.stroke(); g.clip();
      g.fillStyle = S.color("texto", 0.07); for (var yy = 0.05 * u; yy < SH; yy += 0.06 * u) for (var xx = 0.05 * u; xx < SW; xx += 0.06 * u) g.fillRect(xx, yy, 0.006 * u, 0.006 * u);
      g.restore();
      if (titL) pintaLay(g, S, titL, gap, gap * 0.5 + (hd - titL.h) / 2 * 0.6, { role: "display", upper: false, crit: critFn });
      // conectores entre tarjetas consecutivas del recorrido
      g.save(); g.lineWidth = 0.008 * u; g.setLineDash([0.02 * u, 0.02 * u]); g.lineCap = "round";
      for (var q = 0; q + 1 < m; q++) { var a = pos[orden[q]], b = pos[orden[q + 1]], act = Math.max(peso(q, t), peso(q + 1, t)); g.strokeStyle = act > 0.4 ? S.color("acento", 0.7) : S.color("tenue", 0.9); g.beginPath(); g.moveTo(a.x + a.w / 2, a.y + a.h / 2); g.lineTo(b.x + b.w / 2, b.y + b.h / 2); g.stroke(); }
      g.restore();
      zonas.forEach(function (z, i) {
        var r = pos[i], j = orden.indexOf(i), w = j >= 0 ? peso(j, t) : 0, al = lerp(1, 0.4 + 0.6 * w, zoomK), acc = ACC(S, z), ent = outC((t - 0.08 * i) / 0.5);
        g.save(); g.globalAlpha *= al * ent; g.translate(0, (1 - ent) * 0.04 * u);
        S.caja(g, r, { fill: cardFill, radio: rad });
        if (w > 0.02) {       // zona activa: brillo de acento en el borde (o borde de acento si el estilo ya trae sombra dura)
          g.save(); g.lineWidth = 0.009 * u; g.strokeStyle = acc; if (!hardShadow) { g.shadowColor = acc; g.shadowBlur = 0.05 * u * w; } g.globalAlpha *= w; PV.rrect(g, r.x, r.y, r.w, r.h, rad); g.stroke(); g.restore();
        }
        var ic = 0.05 * u; g.beginPath(); g.arc(r.x + pad + ic, r.y + pad + ic, ic, 0, Math.PI * 2); g.fillStyle = acc; g.fill();
        PV.icono(g, z.icono || "estrella", r.x + pad + ic, r.y + pad + ic, ic * 0.62, S.color("fondo"));
        // Atenuar el panel conserva el foco; el texto visible mantiene su legibilidad.
        g.globalAlpha /= al;
        var crit = critFn, ty = r.y + pad + ic * 2 + 0.02 * u;
        pintaLay(g, S, cont[i].tit, r.x + pad, ty, { role: "display", upper: false, crit: crit });
        if (cont[i].tx) pintaLay(g, S, cont[i].tx, r.x + pad, ty + cont[i].tit.h + 12, { role: "sans", weight: 600, upper: false, alpha: 0.88, crit: crit });
        g.restore();
      });
      g.restore();
    }
    return {
      ev: E.l, draw: draw,
      info: function (t) { var ws = orden.map(function (idx, j) { return peso(j, t); }), best = 0; ws.forEach(function (v, j) { if (v > ws[best]) best = j; }); var c = cam(t); return { zona: orden[best], posicion: best, pesos: ws, camara: { x: c.cx, y: c.cy, z: c.z }, llegadas: arr.slice(), zonas: n, orden: orden.slice() }; },
    };
  };

  // ================================================================ PANTALLA DIVIDIDA
  F.dividida = function (g, d, S, L, len, ctx) {
    var W = L.W, H = L.H, fr = (d.franjas || []).slice(0, 3), n = fr.length, apiladas = d.orientacion ? d.orientacion === "horizontal" : H >= W, E = EV();
    var pr = (d.proporciones && d.proporciones.length === n ? d.proporciones : fr.map(function () { return 1; })), tot = pr.reduce(function (a, b) { return a + b; }, 0), sg = L.seguro, acc = 0;
    var rects = fr.map(function (f, i) {
      var q = pr[i] / tot, r = apiladas ? { x: 0, y: acc * H, w: W, h: q * H } : { x: acc * W, y: 0, w: q * W, h: H }; acc += q; return r;
    });
    var objs = fr.map(function (f, i) {
      var r = rects[i], pad = 0.035 * Math.min(r.w, r.h), s2 = { x: pad, y: pad, w: r.w - pad * 2, h: r.h - pad * 2 };
      // la zona segura del video también manda: el contenido de la franja queda dentro de ella
      var ix0 = Math.max(r.x + s2.x, sg.x) - r.x, iy0 = Math.max(r.y + s2.y, sg.y) - r.y, ix1 = Math.min(r.x + s2.x + s2.w, sg.x + sg.w) - r.x, iy1 = Math.min(r.y + s2.y + s2.h, sg.y + sg.h) - r.y;
      var seg = { x: ix0, y: iy0, w: Math.max(80, ix1 - ix0), h: Math.max(80, iy1 - iy0) };
      var subL = { W: r.w, H: r.h, u: 1, aspecto: L.aspecto, red: L.red, perfil: L.perfil, margen: L.margen, seguro: seg, centro: { x: seg.x + seg.w / 2, y: seg.y + seg.h / 2 } };
      var formato = f.formato, datos = f.datos;
      // título y cuerpo son DOS niveles (tamaño, peso y separación distintos); sin «titulo», una primera frase corta («Un saludo personal. Usa su nombre…») se separa sola
      var dos = null, ptit = f.titulo, pcue = f.texto;
      if (!formato && !f.imagen && !f.personaje) {
        if (!ptit && pcue) { var mm = /^(.{3,70}?)[.:!?]\s+(\S[\s\S]*)$/.exec(String(pcue).replace(/\*/g, "")); if (mm && mm[1].split(" ").length <= 7) { ptit = mm[1]; pcue = mm[2]; } }
        if (ptit && pcue) {
          var tl = medir(g, S, String(ptit), seg.w, seg.h * 0.4, { max: Math.min(120, seg.h * 0.3), min: 38, role: "display", upper: false, lh: 1.05 });
          var cl = medir(g, S, String(pcue), seg.w, seg.h * 0.4, { max: Math.max(28, Math.min(tl.size * 0.55, 64)), min: 26, role: "sans", weight: 500, upper: false, lh: 1.2 });
          dos = { tl: tl, cl: cl, gap: tl.size * 0.4, h: tl.h + tl.size * 0.4 + cl.h };
        } else if (ptit && !pcue) { formato = "bloque"; datos = { texto: ptit }; }
      }
      if (!formato && !dos && f.texto && !f.imagen && !f.personaje) { formato = "bloque"; datos = { texto: f.texto }; }
      var sub = formato && F[formato] && formato !== "dividida" && formato !== "lamina" ? F[formato](g, datos || {}, S, subL, len, Object.assign({}, ctx, { golpes: [] })) : null;
      (sub ? sub.ev : []).forEach(function (e) { E.add(e.at + 0.12 * i, e.kind, e.gain); });
      return { sub: sub, subL: subL, f: f, dos: dos };
    });
    E.add(0.05, "entrada", 0.7);
    function franja(g, o, r, i, t) {
      var f = o.f; g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip(); g.translate(r.x, r.y);
      g.fillStyle = i % 2 ? S.color("tarjeta") : S.color("fondo"); g.fillRect(0, 0, r.w, r.h);
      if (f.imagen) {
        var im = ctx.img(f.imagen), zz = 1 + 0.06 * clamp(t / len);
        if (im) { g.save(); g.translate(r.w / 2, r.h / 2); g.scale(zz, zz); g.translate(-r.w / 2, -r.h / 2); cover(g, im, { x: 0, y: 0, w: r.w, h: r.h }, 0); g.restore(); }
        else { g.fillStyle = S.color("acento", 0.25); g.fillRect(0, 0, r.w, r.h); }
        if (f.texto) { var lay = medir(g, S, f.texto, o.subL.seguro.w, r.h * 0.3, { max: 70, min: 32, role: "sans", weight: 700, upper: false }), by = r.h - lay.h - 50; g.fillStyle = S.color("fondo", 0.78); g.fillRect(o.subL.seguro.x - 14, by - 22, lay.w + 28, lay.h + 40); pintaLay(g, S, lay, o.subL.seguro.x, by, { weight: 700, upper: false }); }
      } else if (f.personaje) {
        var his = ctx.historia, p = his && his.personajes.filter(function (x) { return x.id === f.personaje; })[0], k = Math.min(r.h * 0.82, r.w * 1.2) / 300;
        g.save(); g.translate(r.w / 2, r.h * 0.9); g.scale(k, k);
        if (p && p.tipo === "vector" && PV.titere) PV.titere(g, p.apariencia || {}, { t: t + i * 0.7, exp: f.expresion || "neutral", amp: 0, hablando: false, camina: false, gesto: null, parpadeo: 0, mira: 1 });
        else { g.fillStyle = S.color("acento"); g.beginPath(); g.arc(0, -150, 90, 0, Math.PI * 2); g.fill(); }
        g.restore();
        if (f.texto) { var l2 = medir(g, S, f.texto, o.subL.seguro.w, r.h * 0.22, { max: 60, min: 30, role: "sans", weight: 700, upper: false }); pintaLay(g, S, l2, o.subL.seguro.x, o.subL.seguro.y, { weight: 700, upper: false }); }
      } else if (o.dos) {
        var D2 = o.dos, sgx = o.subL.seguro, y2 = sgx.y + Math.max(0, (sgx.h - D2.h) / 2);
        pintaLay(g, S, D2.tl, sgx.x, y2, { role: "display", upper: false });
        g.fillStyle = S.color("acento"); g.fillRect(sgx.x, y2 + D2.tl.h + D2.gap * 0.3, Math.min(sgx.w * 0.2, 150), 8);
        pintaLay(g, S, D2.cl, sgx.x, y2 + D2.tl.h + D2.gap, { role: "sans", weight: 500, upper: false, alpha: 0.82 });
      } else if (o.sub) o.sub.draw(g, Math.max(0, t - 0.12 * i));
      g.restore();
    }
    return {
      ev: E.l,
      draw: function (g, t) {
        fr.forEach(function (f, i) {
          var r = rects[i], p = outC((t - 0.12 * i) / 0.5), off = (1 - p) * (apiladas ? (i % 2 ? H : -H) * 0.25 : (i % 2 ? W : -W) * 0.25);
          g.save(); g.globalAlpha *= clamp(p * 2); g.translate(apiladas ? 0 : off, apiladas ? off : 0); franja(g, objs[i], r, i, t); g.restore();
        });
        g.save(); g.fillStyle = S.color("acento");
        for (var i = 1; i < n; i++) { var r2 = rects[i]; if (apiladas) g.fillRect(0, r2.y - 4, W, 8); else g.fillRect(r2.x - 4, 0, 8, H); }
        g.restore();
      },
      info: function (t) { return { franjas: n, apiladas: apiladas, rects: rects.map(function (r) { return { x: r.x, y: r.y, w: r.w, h: r.h }; }), t: t }; },
    };
  };

  // ================================================================ COMPARADOR (divisor antes/después que barre)
  F.comparador = function (g, d, S, L, len, ctx) {
    var W = L.W, H = L.H, sg = L.seguro, E = EV(), sentido = d.sentido || "izq-der", vert = sentido === "arriba-abajo";
    var barrido = clamp(d.barrido || Math.min(3.5, len * 0.6), 1, 5), t0 = Math.min(0.7, len * 0.14), t1 = t0 + barrido;
    var lados = [d.antes || {}, d.despues || {}].map(function (st, idx) {
      var im = st.imagen ? ctx.img(st.imagen) : null, fill = idx ? S.color("acento", 0.22) : S.color("tarjeta"), ink = S.color("texto");
      var tit = st.titulo ? medir(g, S, st.titulo, sg.w, H * 0.2, { max: 130, min: 54, role: "display", upper: false, lh: 1.04 }) : null;
      var tx = st.texto ? medir(g, S, st.texto, sg.w, H * 0.2, { max: 58, min: 32, role: "sans", weight: 600, upper: false }) : null;
      return { st: st, im: im, fill: fill, ink: ink, tit: tit, tx: tx, etiqueta: String(st.etiqueta || (idx ? "Después" : "Antes")) };
    });
    E.add(0.05, "entrada", 0.6); E.add(t0, "transicion", 0.8); E.add(t1, "impacto", 0.7);
    function lado(g, s, idx, t) {
      // Medir solo texto enteramente visible: el otro panel lo tapa durante el barrido.
      // Medir el rótulo ANTES ya oculto contra los píxeles del DESPUÉS produce un falso contraste bajo.
      var p = pos(t);
      function visible(x, y, w, h) {
        if (vert) return idx ? y + h <= H * p : y >= H * p;
        if (sentido === "der-izq") return idx ? x >= W * p : x + w <= W * p;
        return idx ? x + w <= W * p : x >= W * p;
      }
      g.fillStyle = S.color("fondo"); g.fillRect(0, 0, W, H); g.fillStyle = s.fill; g.fillRect(0, 0, W, H);
      if (s.im) { var z = 1 + 0.05 * clamp(t / len); g.save(); g.translate(W / 2, H / 2); g.scale(z, z); g.translate(-W / 2, -H / 2); cover(g, s.im, { x: 0, y: 0, w: W, h: H }, 0); g.restore(); g.fillStyle = "rgba(0,0,0,0.28)"; g.fillRect(0, 0, W, H); }
      var ink = s.im ? "#ffffff" : null, y = sg.y + sg.h * 0.32;
      if (s.tit) { s.tit.words.forEach(function (w) { S.txt(g, w.t, { x: sg.x + w.x, y: y + w.y, size: s.tit.size, role: "display", upper: false, color: ink || S.color(w.hi ? "acento" : "texto"), crit: visible }); }); y += s.tit.h + 24; }
      if (s.tx) s.tx.words.forEach(function (w) { S.txt(g, w.t, { x: sg.x + w.x, y: y + w.y, size: s.tx.size, role: "sans", weight: 600, upper: false, color: ink || S.color("texto", 0.9), crit: visible }); });
      var lab = s.etiqueta.toUpperCase(), lw = S.medir(g, lab, 46, "display") + 50, lx = idx ? sg.x + sg.w - lw : sg.x;
      S.caja(g, { x: lx, y: sg.y, w: lw, h: 72 }, { fill: S.color(idx ? "acento" : "fondo"), radio: 36, borde: 0, sombra: false });
      S.txt(g, lab, { x: lx + 25, y: sg.y + 52, size: 46, role: "display", color: S.color(idx ? "fondo" : "texto"), upper: false, crit: visible });
    }
    function pos(t) { var p = inOut((t - t0) / (t1 - t0)); return sentido === "der-izq" ? 1 - p : p; }
    return {
      ev: E.l,
      draw: function (g, t) {
        var p = pos(t), dx = sentido === "der-izq" ? W * p : W * p;
        lado(g, lados[0], 0, t);
        // «después» se ve del lado por donde pasó el divisor
        g.save(); g.beginPath(); if (vert) g.rect(0, 0, W, H * p); else if (sentido === "der-izq") g.rect(W * p, 0, W - W * p, H); else g.rect(0, 0, W * p, H); g.clip(); lado(g, lados[1], 1, t); g.restore();
        if (p > 0.002 && p < 0.998) {
          g.save(); g.shadowColor = "rgba(0,0,0,0.35)"; g.shadowBlur = 16; g.fillStyle = "#ffffff";
          if (vert) g.fillRect(0, H * p - 3, W, 6); else g.fillRect(dx - 3, 0, 6, H);
          var hx = vert ? W / 2 : dx, hy = vert ? H * p : H / 2; g.beginPath(); g.arc(hx, hy, 30, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0; g.strokeStyle = "#222"; g.lineWidth = 5; g.lineCap = "round"; g.lineJoin = "round";
          var s = sentido === "der-izq" ? -1 : 1; g.beginPath(); if (vert) { g.moveTo(hx - 10, hy - 4); g.lineTo(hx, hy + 6); g.lineTo(hx + 10, hy - 4); } else { g.moveTo(hx - s * 4, hy - 10); g.lineTo(hx + s * 6, hy); g.lineTo(hx - s * 4, hy + 10); } g.stroke(); g.restore();
        }
      },
      info: function (t) { return { divisor: pos(t), sentido: sentido, inicio: t0, fin: t1 }; },
    };
  };

  // ================================================================ TERMINAL que se teclea
  var COLORES_TERM = { texto: "texto", ok: "acento2", error: "acento", acento: "acento", acento2: "acento2", tenue: "tenue" };
  F.terminal = function (g, d, S, L, len, ctx) {
    var sg = L.seguro, E = EV(), lineas = (d.lineas || []).slice(0, 12), fw = sg.w;
    var fsMin = Math.max(26, Math.round(L.H * 0.024)), fs = Math.min(84, Math.round(L.H * 0.05));       // se empieza grande y se baja hasta que quepa: letra legible (≥ 2,4 % del alto)
    var total = lineas.reduce(function (a, l) { return a + String(l.texto || "").length; }, 0), vel = Math.max(d.velocidad || 30, total / Math.max(1, len * 0.8));
    function envolver(txt, cap1, cap2) {
      var out = [], words = String(txt).split(" "), cur = "", cap = cap1;
      words.forEach(function (w) {
        while (w.length > cap) { if (cur) { out.push(cur); cur = ""; cap = cap2; } out.push(w.slice(0, cap)); w = w.slice(cap); }
        if (!cur) cur = w; else if ((cur + " " + w).length <= cap) cur += " " + w; else { out.push(cur); cap = cap2; cur = w; }
      });
      out.push(cur); return out;
    }
    var lh, barH, pad, maxCh, plan, rows, alto;
    for (;;) {
      lh = fs * 1.45; barH = fs * 2; pad = fs * 0.8; maxCh = Math.max(10, Math.floor((fw - pad * 2) / (fs * 0.6)));
      var t = 0.3; rows = 0;
      plan = lineas.map(function (l) {
        var txt = String(l.texto || ""), esCmd = l.prompt !== false && l.tipo !== "salida", pre = (esCmd ? 2 : 0) + (l.etiqueta ? String(l.etiqueta).length + 3 : 0), ls = envolver(txt, Math.max(6, maxCh - pre), Math.max(6, maxCh - 2));
        var dur = esCmd ? txt.length / vel : 0.05, ini = t; t += dur + (esCmd ? 0.22 : 0.12); var p = { l: l, txt: txt, ls: ls, esCmd: esCmd, ini: ini, dur: dur, row: rows }; rows += ls.length; return p;
      });
      alto = barH + pad * 2 + rows * lh;
      if ((alto <= sg.h * 0.92 && plan.every(function (p) { return p.ls.length <= 3; })) || fs <= fsMin) break;       // lo más grande que quepa sin partir más de 3 líneas por entrada
      fs -= 2;
    }
    alto = Math.min(alto, sg.h); var x0 = sg.x, y0 = sg.y + (sg.h - alto) * 0.42;
    plan.forEach(function (p) { E.add(p.ini + (p.esCmd ? p.dur * 0.5 : 0), p.esCmd ? "palabra" : "tick", 0.3); });
    E.add(0.05, "entrada", 0.7);
    return {
      ev: E.l,
      draw: function (g, tt) {
        var ap = outC(tt / 0.4); g.save(); g.globalAlpha *= ap; g.translate(0, (1 - ap) * 30);
        S.caja(g, { x: x0, y: y0, w: fw, h: alto }, { fill: S.color("fondo"), radio: Math.min(CJ(S).radio, 26), borde: CJ(S).borde || 3, bordeColor: S.color("tenue") });
        g.fillStyle = S.color("tenue"); g.save(); PV.rrect(g, x0, y0, fw, alto, Math.min(CJ(S).radio, 26)); g.clip(); g.fillRect(x0, y0, fw, barH); g.restore();
        ["acento", "acento2", "texto"].forEach(function (c, i) { g.fillStyle = S.color(c, i < 2 ? 1 : 0.5); g.beginPath(); g.arc(x0 + pad + i * fs * 0.9, y0 + barH / 2, fs * 0.28, 0, Math.PI * 2); g.fill(); });
        if (d.titulo) S.txt(g, d.titulo, { x: x0 + fw / 2, y: y0 + barH / 2 + fs * 0.3, size: fs * 0.8, role: "mono", align: "center", color: S.color("texto", 0.7), maxW: fw * 0.5 });
        var last = -1; plan.forEach(function (p, i) { if (tt >= p.ini) last = i; });
        plan.forEach(function (p, i) {
          if (tt < p.ini) return;
          var n = p.esCmd ? Math.min(p.txt.length, Math.floor((tt - p.ini) * vel)) : p.txt.length, col = S.color(COLORES_TERM[p.l.color || "texto"] || "texto", p.esCmd ? 1 : 0.8), left = n, yb = y0 + barH + pad + fs;
          p.ls.forEach(function (ln, k) {
            if (left <= 0 && k > 0) return;
            var shown = ln.slice(0, Math.max(0, left)), px = x0 + pad, y = yb + (p.row + k) * lh;
            if (k === 0) {
              if (p.esCmd) { var pt = S.txt(g, "$", { x: px, y: y, size: fs, role: "mono", color: S.color("acento"), crit: false }); px += pt.w + fs * 0.7; }
              if (p.l.etiqueta) { var lab = String(p.l.etiqueta).toUpperCase(), lw = S.medir(g, lab, fs * 0.78, "mono") + fs * 0.7; g.fillStyle = S.color(COLORES_TERM[p.l.colorEtiqueta || "ok"] || "acento2"); PV.rrect(g, px, y - fs * 0.9, lw, fs * 1.1, fs * 0.2); g.fill(); S.txt(g, lab, { x: px + fs * 0.35, y: y - fs * 0.08, size: fs * 0.78, role: "mono", color: S.color("fondo") }); px += lw + fs * 0.5; }
            } else px += fs * 1.2;
            if (shown) S.txt(g, shown, { x: px, y: y, size: fs, role: "mono", color: col, maxW: x0 + fw - pad - px });
            if (i === last && left <= ln.length && Math.floor(tt * 2.4) % 2 === 0) { g.fillStyle = S.color("texto"); var cw2 = S.medir(g, shown || " ", fs, "mono"); g.fillRect(px + cw2 + 4, y - fs * 0.85, fs * 0.5, fs * 1.0); }
            left -= ln.length;
          });
        });
        g.restore();
      },
      info: function (tt) { var n = 0; plan.forEach(function (p) { if (tt >= p.ini) n += p.esCmd ? Math.min(p.txt.length, Math.floor((tt - p.ini) * vel)) : p.txt.length; }); return { caracteres: n, total: total, lineas: lineas.length, filas: rows, fs: fs, ventana: { x: x0, y: y0, w: fw, h: alto } }; },
    };
  };

  // ================================================================ CONTADOR
  F.contador = function (g, d, S, L, len) {
    var sg = L.seguro, E = EV(), desde = d.desde || 0, valor = Number(d.valor), dec = d.decimales || 0, dur = Math.min(len * 0.7, 2.6);
    var fmt = function (v) { var s = dec ? v.toFixed(dec).replace(".", ",") : String(Math.round(v)); return (d.prefijo || "") + s.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (d.sufijo || ""); };
    var big = medir(g, S, fmt(valor), sg.w, sg.h * 0.4, { max: 400, min: 90, role: "display", upper: false, lh: 1 }), et = d.etiqueta ? medir(g, S, d.etiqueta, sg.w, sg.h * 0.22, { max: 70, min: 34, role: "sans", weight: 700, upper: false, lh: 1.14 }) : null;
    var tot = big.h + (et ? 40 + et.h : 0), by = sg.y + (sg.h - tot) / 2;
    E.add(0.05, "subida", 0.8); E.add(dur, "impacto", 0.8);
    return {
      ev: E.l,
      draw: function (g, t) {
        var p = outC(t / dur), v = lerp(desde, valor, p), s = fmt(v), pulso = t > dur && t < dur + 0.3 ? 1 + 0.06 * Math.sin((t - dur) / 0.3 * Math.PI) : 1;
        g.save(); g.translate(sg.x + sg.w / 2, by + big.h / 2); g.scale(pulso, pulso); g.translate(-(sg.x + sg.w / 2), -(by + big.h / 2));
        S.txt(g, s, { x: sg.x + sg.w / 2, y: by + big.size * 0.82, size: big.size, role: "display", align: "center", upper: false, color: S.color("acento"), maxW: sg.w, });
        g.restore();
        g.fillStyle = S.color("acento"); g.fillRect(sg.x + sg.w * 0.2, by + big.h + 8, sg.w * 0.6 * p, 10);
        if (et) { var q = outC((t - 0.3) / 0.4); g.save(); g.globalAlpha *= q; pintaLay(g, S, et, sg.x + (sg.w - et.w) / 2 - 0, by + big.h + 40, { weight: 700, upper: false, role: "sans" }); g.restore(); }
      },
      info: function (t) { return { valor: lerp(desde, valor, outC(t / dur)), fin: dur }; },
    };
  };

  // ================================================================ PROGRESO
  F.progreso = function (g, d, S, L, len) {
    var sg = L.seguro, E = EV(), items = (d.items || []).slice(0, 5), n = items.length, rh = Math.min(sg.h * 0.13, 150), gap = rh * 0.55, tot = n * rh + (n - 1) * gap + (d.titulo ? 150 : 0), y0 = sg.y + (sg.h - tot) / 2;
    var tit = d.titulo ? medir(g, S, d.titulo, sg.w, 130, { max: 90, min: 44, role: "display", upper: false }) : null;
    E.add(0.05, "entrada", 0.6); items.forEach(function (it, i) { E.add(0.3 + i * 0.25, "palabra", 0.4); });
    return {
      ev: E.l,
      draw: function (g, t) {
        var y = y0; if (tit) { pintaLay(g, S, tit, sg.x, y, { role: "display", upper: false }); y += 150; }
        items.forEach(function (it, i) {
          var p = outC((t - 0.3 - i * 0.25) / 1.2), v = clamp((Number(it.valor) || 0) / 100) * p, ry = y + i * (rh + gap);
          S.txt(g, String(it.etiqueta || ""), { x: sg.x, y: ry + rh * 0.38, size: rh * 0.34, role: "sans", weight: 700, upper: false, color: S.color("texto"), maxW: sg.w * 0.75 });
          S.txt(g, Math.round(v * 100) + " %", { x: sg.x + sg.w, y: ry + rh * 0.38, size: rh * 0.34, role: "display", upper: false, align: "right", color: S.color(i % 2 ? "acento2" : "acento") });
          g.fillStyle = S.color("tenue"); PV.rrect(g, sg.x, ry + rh * 0.55, sg.w, rh * 0.28, rh * 0.14); g.fill();
          g.fillStyle = S.color(i % 2 ? "acento2" : "acento"); if (v > 0.002) { PV.rrect(g, sg.x, ry + rh * 0.55, Math.max(rh * 0.28, sg.w * v), rh * 0.28, rh * 0.14); g.fill(); }
        });
      },
      info: function (t) { return { valores: items.map(function (it, i) { return (Number(it.valor) || 0) * outC((t - 0.3 - i * 0.25) / 1.2); }) }; },
    };
  };

  // ================================================================ TABLA con barras comparativas
  F["tabla-barras"] = function (g, d, S, L, len) {
    var sg = L.seguro, E = EV(), filas = (d.filas || []).slice(0, 7), n = filas.length, max = Math.max.apply(null, filas.map(function (f) { return Number(f.valor) || 0; }).concat([1e-9]));
    var tit = d.titulo ? medir(g, S, d.titulo, sg.w, 150, { max: 92, min: 44, role: "display", upper: false }) : null, rh = Math.min(sg.h * 0.1, 130), gap = rh * 0.35, tot = (tit ? tit.h + 50 : 0) + n * rh + (n - 1) * gap, y0 = sg.y + (sg.h - tot) / 2;
    var colEt = sg.w * 0.34, best = filas.reduce(function (b, f, i) { return (Number(f.valor) || 0) > (Number(filas[b].valor) || 0) ? i : b; }, 0), dest = d.destacar !== undefined ? d.destacar - 1 : best;
    E.add(0.05, "entrada", 0.6); filas.forEach(function (f, i) { E.add(0.35 + i * 0.2, "palabra", 0.35); });
    return {
      ev: E.l,
      draw: function (g, t) {
        var y = y0; if (tit) { pintaLay(g, S, tit, sg.x, y, { role: "display", upper: false }); y += tit.h + 50; }
        filas.forEach(function (f, i) {
          var p = outC((t - 0.35 - i * 0.2) / 0.9), ry = y + i * (rh + gap), bw = (sg.w - colEt - 20) * (Number(f.valor) / max) * p, esD = i === dest, col = S.color(esD ? "acento" : "tenue");
          S.txt(g, String(f.etiqueta || ""), { x: sg.x, y: ry + rh * 0.66, size: rh * 0.36, role: "sans", weight: 700, upper: false, color: S.color("texto"), maxW: colEt - 16 });
          g.fillStyle = S.color("tenue", 0.35); PV.rrect(g, sg.x + colEt, ry + rh * 0.12, sg.w - colEt, rh * 0.76, rh * 0.18); g.fill();
          if (bw > 2) { g.fillStyle = col; PV.rrect(g, sg.x + colEt, ry + rh * 0.12, Math.max(rh * 0.3, bw), rh * 0.76, rh * 0.18); g.fill(); }
          var vt = (d.prefijo || "") + String(Math.round(Number(f.valor) * p * 10) / 10).replace(".", ",") + (d.unidad || ""), dentro = bw > (sg.w - colEt) * 0.55;
          if (dentro) S.txt(g, vt, { x: sg.x + colEt + bw - 16, y: ry + rh * 0.66, size: rh * 0.38, role: "display", upper: false, align: "right", color: esD ? FM.sobre(S, "acento") : S.color("texto"), maxW: Math.max(60, bw - 30) });
          else S.txt(g, vt, { x: sg.x + colEt + Math.max(rh * 0.3, bw) + 16, y: ry + rh * 0.66, size: rh * 0.38, role: "display", upper: false, color: S.color("texto"), maxW: sg.w - colEt - Math.max(rh * 0.3, bw) - 16 });
        });
      },
      info: function (t) { return { destacada: dest, anchos: filas.map(function (f, i) { return Number(f.valor) / max * outC((t - 0.35 - i * 0.2) / 0.9); }) }; },
    };
  };

  // ================================================================ CAMPO DE PUNTOS
  F["campo-puntos"] = function (g, d, S, L, len, ctx) {
    var sg = L.seguro, E = EV(), estados = d.estados, n = Math.round(d.puntos || 66);
    var seed = ctx.semilla || 0, gp = ctx.golpes || [];
    var comienzos = estados.map(function (_, i) { return i === 0 ? 0 : gp.length === estados.length ? gp[i].de : i * len / estados.length; });
    var caja = { x: sg.x + sg.w * .06, y: sg.y + sg.h * .22, w: sg.w * .88, h: sg.h * .49 };
    var titulo = medir(g, S, d.titulo, sg.w, sg.h * .16, { min: 24, max: Math.min(92, sg.h * .11), role: "display", upper: false });
    var rotulos = estados.map(function (e) { return medir(g, S, e.rotulo, sg.w, sg.h * .12, { min: 20, max: Math.min(57, sg.h * .068), role: "sans", upper: false }); });
    var puntos = Array.from({ length: n }, function (_, i) {
      return { x: PV.hash2(i, 1, seed), y: PV.hash2(i, 2, seed), fase: PV.hash2(i, 3, seed), foco: i % 11 < 3 };
    });
    function posicion(p, i, modo) {
      if (modo === "nube") return [0.04 + p.x * .92, .08 + p.y * .84];
      if (modo === "grupos") {
        var k = i % 3, a = p.x * Math.PI * 2, radio = Math.sqrt(p.y);
        return [.20 + .30 * k + .13 * radio * Math.cos(a), (k === 1 ? .43 : .59) + .27 * radio * Math.sin(a)];
      }
      var u = i / Math.max(1, n - 1);
      return [.04 + u * .92, .53 + Math.sin(u * Math.PI * 2) * .21 + (p.y - .5) * .085];
    }
    var formas = estados.map(function (e) { return puntos.map(function (p, i) { return posicion(p, i, e.forma); }); });
    comienzos.slice(1).forEach(function (t) { E.add(t, "enfasis", .42); });
    function estado(t) {
      var k = 0;
      while (k + 1 < comienzos.length && t >= comienzos[k + 1]) k++;
      var lapso = (comienzos[k + 1] === undefined ? len : comienzos[k + 1]) - comienzos[k];
      var paso = Math.min(.95, Math.max(.18, lapso * .48));
      return { indice: k, avance: k ? clamp((t - comienzos[k]) / paso) : 1 };
    }
    return {
      ev: E.l,
      info: estado,
      draw: function (g, t) {
        var st = estado(t), k = st.indice, anterior = formas[Math.max(0, k - 1)], nueva = formas[k];
        pintaLay(g, S, titulo, sg.x, sg.y + sg.h * .05, { role: "display", upper: false });
        g.save();
        g.strokeStyle = S.color("tenue", .23);
        for (var j = 1; j < 6; j++) {
          var y = caja.y + j * caja.h / 6;
          g.beginPath(); g.moveTo(caja.x, y); g.lineTo(caja.x + caja.w, y); g.stroke();
        }
        puntos.forEach(function (p, i) {
          var q = sm((st.avance - p.fase * .22) / .78), a = anterior[i], b = nueva[i];
          var deriva = lerp(estados[Math.max(0, k - 1)].forma === "ruta" ? 0 : .014, estados[k].forma === "ruta" ? 0 : .014, q);
          var pulso = t * 1.3 + p.fase * Math.PI * 2;
          var x = caja.x + caja.w * (lerp(a[0], b[0], q) + deriva * Math.sin(pulso));
          var y = caja.y + caja.h * (lerp(a[1], b[1], q) + deriva * Math.cos(pulso) - Math.sin(Math.PI * q) * (.04 + p.fase * .08));
          var radio = Math.max(2, Math.min(sg.w, sg.h) * (p.foco ? .010 : .005));
          g.fillStyle = S.color(p.foco ? "acento" : "texto", p.foco ? 1 : .53);
          g.beginPath(); g.arc(x, y, radio, 0, Math.PI * 2); g.fill();
        });
        g.restore();
        pintaLay(g, S, rotulos[k], sg.x, sg.y + sg.h * .76, { role: "sans", upper: false, color: "acento" });
      },
    };
  };

  // ================================================================ TIRA DE FILM
  F["tira-film"] = function (g, d, S, L, len) {
    var W = L.W, H = L.H, sg = L.seguro, E = EV(), cu = (d.cuadros || []).slice(0, 8), n = cu.length, per = d.cada || 1.4, vertical = H >= W;
    var fw = vertical ? sg.w * 0.86 : sg.w * 0.5, fh = fw * (vertical ? 1.15 : 0.62), pitch = fw + 70, cy = sg.y + sg.h / 2;
    var tms = cu.map(function (c, i) { return 0.25 + i * per; });
    var pal = ["acento", "acento2", "tarjeta", "tenue"];
    cu.forEach(function (c, i) { E.add(tms[i], "golpe", 0.45); });
    var lays = cu.map(function (c) { return c.texto ? medir(g, S, c.texto, fw - 80, fh * 0.5, { max: 90, min: 36, role: "display", upper: false, lh: 1.05 }) : null; });
    function offset(t) { var i = 0; for (var q = 0; q < n; q++) if (t >= tms[q] - 0.2) i = q; var prev = i === 0 ? 0 : i - 1, k = i === 0 ? 1 : inOut((t - (tms[i] - 0.2)) / 0.25); return lerp(prev, i, k) * pitch; }
    return {
      ev: E.l,
      draw: function (g, t) {
        var off = offset(t), flash = 0; for (var q = 0; q < n; q++) { var dq = t - tms[q]; if (dq >= 0 && dq < 0.12) flash = 1 - dq / 0.12; }
        g.save(); g.fillStyle = S.color("tarjeta"); g.fillRect(0, cy - fh / 2 - 70, W, fh + 140);
        g.fillStyle = S.color("fondo"); for (var s = -2; s < W / 36 + 3; s++) { var sx = s * 60 - (off % 60); g.fillRect(sx, cy - fh / 2 - 54, 28, 26); g.fillRect(sx, cy + fh / 2 + 28, 28, 26); }
        cu.forEach(function (c, i) {
          var x = W / 2 - fw / 2 + i * pitch - off, act = 1 - clamp(Math.abs(x + fw / 2 - W / 2) / pitch);
          if (x > W + 20 || x + fw < -20) return;
          g.save(); g.globalAlpha *= 0.5 + 0.5 * act;
          g.fillStyle = S.color(pal[i % pal.length]); g.fillRect(x, cy - fh / 2, fw, fh);
          var ink = FM.sobre(S, pal[i % pal.length]);
          if (lays[i]) lays[i].words.forEach(function (w) { S.txt(g, w.t, { x: x + 40 + w.x, y: cy - lays[i].h / 2 + w.y, size: lays[i].size, role: "display", upper: false, color: ink, crit: act > 0.6 }); });
          if (c.etiqueta) S.txt(g, String(c.etiqueta), { x: x + 30, y: cy - fh / 2 + 56, size: 36, role: "mono", color: ink, crit: act > 0.6 });
          g.restore();
        });
        g.restore();
        if (flash > 0) { g.save(); g.globalAlpha = 0.35 * flash; g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.restore(); }
      },
      info: function (t) { var i = 0; for (var q = 0; q < n; q++) if (t >= tms[q]) i = q; return { cuadro: i, tiempos: tms.slice() }; },
    };
  };

  // ================================================================ TARJETA DE CÓDIGO
  var KW = /\b(const|let|var|function|return|if|else|for|while|import|from|export|class|new|await|async|def|print|in|of|true|false|null|None|True|False|SELECT|FROM|WHERE)\b/g;
  F["tarjeta-codigo"] = function (g, d, S, L, len) {
    var sg = L.seguro, E = EV(), lin = String(d.codigo || "").split(/\r?\n/).slice(0, 12), res = (d.resaltar || []).map(Number), mxl = Math.max(20, lin.reduce(function (a, l) { return Math.max(a, l.length); }, 0)), fs = Math.max(28, Math.min(52, Math.floor((sg.w * 0.92) / (mxl * 0.6 + 2.8)))), lh = fs * 1.55, pad = fs * 1.0;
    var alto = Math.min(sg.h * 0.8, lin.length * lh + pad * 2 + fs * 2.6), y0 = sg.y + (sg.h - alto) / 2, per = Math.min(0.5, (len * 0.7) / Math.max(1, lin.length)), maxCh = Math.floor((sg.w - pad * 2 - fs * 2.2) / (fs * 0.6));
    E.add(0.05, "entrada", 0.7); lin.forEach(function (l, i) { E.add(0.3 + i * per, "tick", 0.25); });
    function colorear(g, txt, x, y, col) {
      var marks = [], re; KW.lastIndex = 0; while ((re = KW.exec(txt))) marks.push([re.index, re.index + re[0].length, "acento"]);
      var q = /(["'`])(?:(?!\1).)*\1/g; while ((re = q.exec(txt))) marks.push([re.index, re.index + re[0].length, "acento2"]);
      var cm = txt.indexOf("//"); if (cm < 0) cm = txt.indexOf("#"); if (cm >= 0) marks.push([cm, txt.length, "tenue"]);
      var nu = /\b\d+(\.\d+)?\b/g; while ((re = nu.exec(txt))) marks.push([re.index, re.index + re[0].length, "acento2"]);
      var cw = S.medir(g, "M", fs, "mono"), pos = 0;
      for (var i = 0; i < txt.length; i++) { var c = "texto", mk; for (var k = marks.length - 1; k >= 0; k--) { mk = marks[k]; if (i >= mk[0] && i < mk[1]) { c = mk[2]; break; } } if (txt[i] !== " ") S.txt(g, txt[i], { x: x + pos, y: y, size: fs, role: "mono", color: S.color(c, c === "tenue" ? 0.8 : 1), crit: false }); pos += cw; }
      S.registrar(g, x, y - fs * 0.8, txt.length * cw, fs, txt);
    }
    return {
      ev: E.l,
      draw: function (g, t) {
        var ap = outC(t / 0.4); g.save(); g.globalAlpha *= ap; g.translate(0, (1 - ap) * 30);
        S.caja(g, { x: sg.x, y: y0, w: sg.w, h: alto }, { fill: S.color("fondo"), radio: Math.min(CJ(S).radio, 24), borde: CJ(S).borde || 3, bordeColor: S.color("tenue") });
        if (d.titulo) S.txt(g, d.titulo, { x: sg.x + pad, y: y0 + pad + fs * 0.9, size: fs * 0.85, role: "mono", color: S.color("texto", 0.65), maxW: sg.w - pad * 2 });
        lin.forEach(function (l, i) {
          var ly = y0 + pad + fs * 2.3 + i * lh, vis = clamp((t - 0.3 - i * per) / Math.max(0.05, per)), n = Math.floor(l.length * vis), isH = res.indexOf(i + 1) >= 0;
          if (isH && vis > 0) { g.fillStyle = S.color("acento", 0.18 * vis); g.fillRect(sg.x + 8, ly - fs * 1.0, sg.w - 16, lh); g.fillStyle = S.color("acento"); g.fillRect(sg.x + 8, ly - fs * 1.0, 8, lh); }
          S.txt(g, String(i + 1), { x: sg.x + pad + fs * 0.9, y: ly, size: fs * 0.8, role: "mono", color: S.color("tenue"), align: "right", crit: false });
          if (n > 0) colorear(g, l.slice(0, Math.min(n, maxCh)), sg.x + pad + fs * 1.6, ly, "texto");
        });
        g.restore();
      },
      info: function (t) { return { lineas: lin.length, visibles: lin.filter(function (l, i) { return t >= 0.3 + i * per; }).length }; },
    };
  };

  // ================================================================ VENTANA DE APLICACIÓN (marco + fondo desenfocado)
  F["ventana-app"] = function (g, d, S, L, len, ctx) {
    var W = L.W, H = L.H, sg = L.seguro, E = EV(), img = d.imagen ? ctx.img(d.imagen) : null, ar = img ? img.width / img.height : 16 / 10, bar = 62;
    var cap = d.texto ? medir(g, S, d.texto, sg.w, sg.h * 0.2, { max: 64, min: 34, role: "sans", weight: 700, upper: false, lh: 1.14 }) : null;
    var areaH = sg.h - (cap ? cap.h + 70 : 0), cw = Math.min(sg.w - 20, (areaH - bar) * ar), ch = cw / ar, fw = cw, fh = ch + bar, fx = sg.x + (sg.w - fw) / 2, fy = sg.y + (areaH - fh) / 2;
    E.add(0.05, "entrada", 0.7);
    return {
      ev: E.l,
      draw: function (g, t) {
        // fondo: la misma captura desenfocada y oscurecida (o el color del estilo)
        if (img) { g.save(); try { g.filter = "blur(" + Math.round(34) + "px)"; } catch (e) { /* sin filtro */ } var s = Math.max(W / img.width, H / img.height) * 1.25; g.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s); g.filter = "none"; g.fillStyle = S.color("fondo", 0.55); g.fillRect(0, 0, W, H); g.restore(); }
        else { g.fillStyle = S.color("acento", 0.18); g.fillRect(0, 0, W, H); }
        var p = outC(t / 0.5), z = 1 + 0.035 * clamp(t / len);
        g.save(); g.globalAlpha *= clamp(p * 2); g.translate(sg.x + sg.w / 2, fy + fh / 2); g.scale((0.92 + 0.08 * p) * z, (0.92 + 0.08 * p) * z); g.translate(-(sg.x + sg.w / 2), -(fy + fh / 2));
        g.save(); g.shadowColor = "rgba(0,0,0,0.5)"; g.shadowBlur = 50; g.shadowOffsetY = 24; PV.rrect(g, fx, fy, fw, fh, 26); g.fillStyle = S.color("tarjeta"); g.fill(); g.restore();
        g.save(); PV.rrect(g, fx, fy, fw, fh, 26); g.clip(); g.fillStyle = S.color("tenue"); g.fillRect(fx, fy, fw, bar);
        ["#ff5f57", "#febc2e", "#28c840"].forEach(function (c, i) { g.fillStyle = c; g.beginPath(); g.arc(fx + 36 + i * 36, fy + bar / 2, 10, 0, Math.PI * 2); g.fill(); });
        if (d.titulo) S.txt(g, d.titulo, { x: fx + fw / 2, y: fy + bar / 2 + 10, size: 28, role: "sans", weight: 600, align: "center", color: S.color("texto", 0.75), maxW: fw * 0.6, crit: false });
        if (img) g.drawImage(img, fx, fy + bar, cw, ch); else { g.fillStyle = S.color("fondo"); g.fillRect(fx, fy + bar, cw, ch); for (var i = 0; i < 8; i++) { g.fillStyle = S.color("texto", i % 3 ? 0.1 : 0.2); g.fillRect(fx + 40, fy + bar + 40 + i * ch / 10, cw * (0.3 + 0.5 * ((i * 37) % 10) / 10), ch / 18); } }
        g.restore(); g.restore();
        if (cap) { var q = outC((t - 0.4) / 0.4); g.save(); g.globalAlpha *= q; var bx = sg.x + (sg.w - cap.w) / 2, by = fy + fh + 40; S.caja(g, { x: bx - 30, y: by - 22, w: cap.w + 60, h: cap.h + 44 }, { fill: S.color("fondo", 0.9), radio: 20 }); pintaLay(g, S, cap, bx, by, { weight: 700, upper: false }); g.restore(); }
      },
      info: function () { return { ventana: { x: fx, y: fy, w: fw, h: fh } }; },
    };
  };

  // ================================================================ PAISAJE en pixel art
  F.paisaje = function (g, d, S, L, len, ctx) {
    var W = L.W, H = L.H, E = EV(), esc = 8, pw = Math.ceil(W / esc), ph = Math.ceil(H / esc), tipo = d.tipo === "rio" ? "rio" : "bosque", sg = L.seguro;
    var tit = d.titulo ? medir(g, S, d.titulo, sg.w, sg.h * 0.2, { max: 110, min: 50, role: "display", upper: false, lh: 1.04 }) : null;
    var atm = ctx.atm || null, periodo = d.periodo || (atm && atm.bucle ? PV.atm.vuelta(ctx.total || len) : 4);
    E.add(0.05, "entrada", 0.5);
    return {
      ev: E.l,
      draw: function (g, t) {
        var c = PV.atm.pixel.pintar(tipo, { pw: pw, ph: ph, t: t, u: PV.atm.fase(t, periodo), periodo: periodo, hora: d.hora || (atm && atm.hora) || "dia", capas: d.capas, par: d.par === undefined ? 0 : d.par, semilla: ctx.semilla || 0 });
        g.save(); g.imageSmoothingEnabled = false; g.drawImage(c, 0, 0, pw * esc, ph * esc); g.restore();
        if (tit) { var q = outC((t - 0.2) / 0.5); g.save(); g.globalAlpha *= q; var by = sg.y + sg.h * 0.08; S.caja(g, { x: sg.x - 10, y: by - 20, w: tit.w + 20, h: tit.h + 40 }, { fill: S.color("fondo", 0.8), radio: 0 }); pintaLay(g, S, tit, sg.x, by, { role: "display", upper: false }); g.restore(); }
      },
      info: function (t) { return { tipo: tipo, periodo: periodo, pixeles: [pw, ph] }; },
    };
  };
})(typeof window !== "undefined" ? window : globalThis);
