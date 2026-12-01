/*
 * Pradera · «mundos» (metáfora visual por escena) y mascota persistente. Canvas 2D, función pura del tiempo: sin estado entre cuadros, sin Math.random.
 *
 *   PV.mundos.LISTA                                         ids: hud-juego, pelea, noir, wireframe, ascii-glitch
 *   PV.mundos.franja(m, L)                                  alto que el mundo reserva ARRIBA de la zona segura (HUD): el contenido se compone debajo
 *   PV.mundos.fondo(g, m, S, L, tl, len, o)                 capa de fondo del mundo (bajo el contenido; se mueve con la cámara del fondo)
 *   PV.mundos.sobre(g, m, S, L, tl, len, o)                 HUD fijo a la pantalla (sobre el contenido, fuera de la cámara); L = el layout ENTERO del video
 *   PV.mundos.grado(g, m, S, L, tl, len, o)                 tratamiento de color del cuadro entero (noir: B/N con un acento) y cortes de glitch
 *   PV.mundos.impacto(m, tl, len)                           golpe de cámara del mundo (pelea: cada golpe sacude la cámara)
 *   PV.mascota(g, cfg, L, t, o)                             personaje que atraviesa todas las escenas (PV.titere), reacciona a la palabra clave y habla con la voz
 *
 * Un mundo cambia el GÉNERO visual de una escena sin cambiar su formato: el contenido (gráfico, lámina, frase) sigue siendo el mismo, con un marco
 * que cuenta la metáfora: progreso = juego con puntaje, vencer un problema = pelea, investigar = noir, estructura = wireframe, render o error = glitch.
 * El texto del mundo se dibuja con S.txt (queda medido por la hoja de contacto: zona segura, cortado, contraste).
 */
(function (root) {
  "use strict";
  var PV = root.PraderaVideo;
  if (!PV || PV.mundos) return;
  var clamp = PV.clamp, ease = PV.ease, hash2 = PV.hash2;
  var M = PV.mundos = {};
  M.LISTA = ["hud-juego", "pelea", "noir", "wireframe", "ascii-glitch"];
  var HUD = { "hud-juego": 132, pelea: 150, "ascii-glitch": 70 };
  /** Alto (px lógicos) que el mundo ocupa arriba de la zona segura con su marcador: el contenido de la escena se compone debajo. */
  M.franja = function (m) { return m && HUD[m.tipo] ? HUD[m.tipo] : 0; };

  /** Instantes de los golpes de una pelea (segundos desde el inicio de la escena): los del mundo o 3 repartidos antes del remate. */
  function golpesPelea(m, len) {
    if (Array.isArray(m.golpes) && m.golpes.length) return m.golpes.map(Number).filter(function (x) { return x >= 0 && x < len; }).slice(0, 6);
    return [0.3, 0.46, 0.6].map(function (u) { return Math.round(u * len * 100) / 100; });
  }
  var REMATE_U = 0.66;          // el remate («DERROTADO») entra al 66 % y está asentado antes del 78 % (el instante que mide la hoja)

  M.impacto = function (m, tl, len) {
    if (!m || m.tipo !== "pelea") return 0;
    var imp = 0;
    golpesPelea(m, len).concat([REMATE_U * len]).forEach(function (t0) { var q = tl - t0; if (q >= 0 && q < 0.32) imp = Math.max(imp, 0.06 * Math.pow(1 - q / 0.32, 2)); });
    return imp;
  };

  function lineaNeon(g, x0, y0, x1, y1) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }

  // ---------------------------------------------------------------- capa de fondo (bajo el contenido)
  M.fondo = function (g, m, S, L, tl, len, o) {
    if (!m) return;
    var W = L.W, H = L.H, ac = m.color || S.color("acento");
    if (m.tipo === "wireframe") {
      // suelo de rejilla en perspectiva que avanza hacia la cámara + pared de rejilla tenue + resplandor del horizonte
      var hy = H * 0.6, vx = W / 2;
      g.save();
      var gl = g.createLinearGradient(0, hy - H * 0.12, 0, hy + 4); gl.addColorStop(0, PV.css(ac, 0)); gl.addColorStop(1, PV.css(ac, 0.35)); g.fillStyle = gl; g.fillRect(0, hy - H * 0.12, W, H * 0.12 + 4);
      g.strokeStyle = PV.css(ac, 0.55); g.lineWidth = 2.5; g.shadowColor = ac; g.shadowBlur = 10;
      for (var i = -12; i <= 12; i++) lineaNeon(g, vx + i * W * 0.02, hy, vx + i * W * 0.22, H + 40);
      var fase = (tl * 0.9) % 1;
      for (var k = 0; k < 14; k++) { var z = (k + 1 - fase) / 14, y = hy + (H - hy) * Math.pow(z, 2.2); g.globalAlpha = clamp(z * 1.4, 0, 1); lineaNeon(g, 0, y, W, y); }
      g.globalAlpha = 0.16; g.shadowBlur = 0;
      for (var c = 0; c <= 10; c++) lineaNeon(g, c * W / 10, 0, c * W / 10, hy);
      for (var r = 0; r <= 8; r++) lineaNeon(g, 0, r * hy / 8, W, r * hy / 8);
      g.restore();
    } else if (m.tipo === "ascii-glitch") {
      // el fondo del estilo convertido en caracteres por luminancia (como un render que se está depurando)
      var cv = g.canvas, kx = cv.width / W, cols = 54, cw = W / cols, ch = cw * 1.7, rows = Math.ceil(H / ch);
      var tmp = M._mini || (M._mini = document.createElement("canvas")); tmp.width = cols; tmp.height = rows;
      var tg = tmp.getContext("2d", { willReadFrequently: true }); tg.setTransform(1, 0, 0, 1, 0, 0); tg.drawImage(cv, 0, 0, cv.width, cv.height, 0, 0, cols, rows);
      var px = tg.getImageData(0, 0, cols, rows).data, rampa = " .:-=+*#%@";
      g.save(); g.fillStyle = PV.css(S.color("fondo"), 0.72); g.fillRect(0, 0, W, H);
      g.font = S.font("mono", ch * 0.92, 700); g.textBaseline = "top"; g.fillStyle = ac;
      var salto = Math.floor(tl * 12);
      for (var yy = 0; yy < rows; yy++) for (var xx = 0; xx < cols; xx++) {
        var q = (yy * cols + xx) * 4, lu = (0.2126 * px[q] + 0.7152 * px[q + 1] + 0.0722 * px[q + 2]) / 255;
        var ruido = hash2(xx, yy + salto, 91) < 0.035 ? 0.5 : 0, idx = Math.min(rampa.length - 1, Math.floor((lu * 0.75 + ruido + 0.12) * rampa.length));
        if (idx <= 0) continue;
        g.globalAlpha = 0.22 + 0.33 * lu; g.fillText(rampa[idx], xx * cw, yy * ch);
      }
      g.restore(); void kx;
    } else if (m.tipo === "hud-juego") {
      // plataformas y monedas de pixel al fondo, tenues: el contenido manda
      g.save(); g.globalAlpha = 0.28; var q2 = 24, base = H * 0.86;
      for (var p = 0; p < 7; p++) { var px0 = (hash2(p, 3, 17) * W * 1.2 - W * 0.1 - tl * 40 * (0.5 + hash2(p, 4, 17))) % (W * 1.2); if (px0 < -W * 0.2) px0 += W * 1.2; var py0 = base - Math.floor(hash2(p, 5, 17) * 8) * q2 * 3, pw = (3 + Math.floor(hash2(p, 6, 17) * 5)) * q2; g.fillStyle = S.color("acento2"); g.fillRect(Math.round(px0 / q2) * q2, py0, pw, q2); g.fillStyle = ac; if (Math.floor(tl * 4 + p) % 2) g.fillRect(Math.round(px0 / q2) * q2 + q2, py0 - q2 * 2, q2, q2); }
      g.restore();
    } else if (m.tipo === "noir") {
      // persianas: franjas de luz diagonal sobre el fondo
      g.save(); g.globalAlpha = 0.13; g.fillStyle = "#ffffff"; g.translate(W * 0.15, 0); g.rotate(-0.32);
      for (var b = 0; b < 7; b++) g.fillRect(-W * 0.2, H * 0.08 + b * H * 0.075, W * 1.4, H * 0.028);
      g.restore();
    }
    void len; void o;
  };

  // ---------------------------------------------------------------- HUD fijo a la pantalla (sobre el contenido)
  function corazon(g, x, y, s, lleno, col) {
    var q = s / 5, f = [[1, 0], [3, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [0, 2], [1, 2], [2, 2], [3, 2], [4, 2], [1, 3], [2, 3], [3, 3], [2, 4]];
    g.fillStyle = lleno ? col : PV.css(col, 0.25); f.forEach(function (c) { g.fillRect(x + c[0] * q, y + c[1] * q, q + 0.5, q + 0.5); });
  }
  M.sobre = function (g, m, S, L, tl, len, o) {
    if (!m) return;
    o = o || {};
    var sg = L.seguro, W = L.W, H = L.H, ac = m.color || S.color("acento"), tx = S.color("texto"), fo = S.color("fondo"), top = sg.y + 8;       // L = el layout ENTERO: el marcador va en la franja de arriba que el mundo le quitó al contenido
    if (m.tipo === "hud-juego") {
      var meta = Number(m.puntaje) > 0 ? Number(m.puntaje) : 1200, ini = Number(m.desde) >= 0 ? Number(m.desde) : 0, paso = 100;
      var n = Math.max(1, Math.round((meta - ini) / paso)), cada = Math.max(0.45, (len * 0.8) / n), k = clamp(Math.floor(Math.max(0, tl - 0.35) / cada) + (tl >= 0.35 ? 1 : 0), 0, n);
      var pts = ini + k * paso, txt = ("000000" + Math.round(pts)).slice(-6);
      g.save(); g.fillStyle = PV.css(fo, 0.78); PV.rrect(g, sg.x, top, sg.w, 104, 6); g.fill(); g.strokeStyle = ac; g.lineWidth = 4; g.stroke();
      S.txt(g, "SCORE", { x: sg.x + 24, y: top + 40, size: 30, role: "mono", weight: 700, color: ac });
      S.txt(g, txt, { x: sg.x + 24, y: top + 88, size: 46, role: "mono", weight: 700, color: tx });
      S.txt(g, String(m.nivel || "NIVEL 1").toUpperCase(), { x: sg.x + sg.w - 24, y: top + 40, size: 30, role: "mono", weight: 700, color: ac, align: "right", maxW: sg.w * 0.45, min: 18 });
      var vidas = clamp(Number(m.vidas) || 3, 1, 5); for (var v = 0; v < vidas; v++) corazon(g, sg.x + sg.w - 24 - (vidas - v) * 46, top + 56, 36, true, S.color("acento2"));
      // +100 que sube desde el centro con cada punto
      for (var j = 1; j <= k; j++) {
        var t0 = 0.35 + (j - 1) * cada, q = tl - t0; if (q < 0 || q > 0.9) continue;
        var e = ease.outCubic(clamp(q / 0.9)), x = sg.x + 300 + 40 * hash2(j, 1, 55), y = top + 90 - e * 46;       // sube junto al puntaje, dentro del marcador
        S.txt(g, "+" + paso, { x: x, y: y, size: 44 * (0.8 + 0.25 * ease.outBack(clamp(q / 0.25))), role: "mono", weight: 700, color: ac, stroke: { w: 8, color: fo }, alpha: 1 - Math.pow(e, 3), crit: false });
      }
      g.restore();
    } else if (m.tipo === "pelea") {
      var gp = golpesPelea(m, len), rem = REMATE_U * len, hitsAntes = gp.filter(function (t) { return tl >= t; }).length;
      var vidaB = tl >= rem ? 0 : 1 - hitsAntes / (gp.length + 1), dañoA = clamp(Number(m.danoA) || 0.25, 0, 0.9), vidaA = 1 - dañoA * clamp(tl / Math.max(0.5, rem));
      var bw = (sg.w - 120) / 2, bh = 34, by = top + 58;
      g.save();
      var barra = function (x, vida, col, der) { g.fillStyle = "#1a1a1a"; g.fillRect(x - 4, by - 4, bw + 8, bh + 8); g.fillStyle = "#c0392b"; g.fillRect(x, by, bw, bh); g.fillStyle = col; var w = bw * clamp(vida); g.fillRect(der ? x + bw - w : x, by, w, bh); g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(der ? x + bw - w : x, by, w, bh * 0.35); };
      barra(sg.x, vidaA, "#ffd400", false); barra(sg.x + sg.w - bw, vidaB, "#ffd400", true);
      S.txt(g, String(m.a || "TÚ").toUpperCase(), { x: sg.x, y: top + 40, size: 34, role: "display", color: tx, stroke: { w: 8, color: fo }, maxW: bw, min: 18 });
      S.txt(g, String(m.b || "EL PROBLEMA").toUpperCase(), { x: sg.x + sg.w, y: top + 40, size: 34, role: "display", color: tx, stroke: { w: 8, color: fo }, align: "right", maxW: bw, min: 18 });
      S.txt(g, "VS", { x: W / 2, y: by + bh, size: 54, role: "display", color: ac, stroke: { w: 10, color: fo }, align: "center" });
      var reloj = String(Math.max(0, 99 - Math.floor(tl * 3))); S.txt(g, reloj, { x: W / 2, y: top + 40 + 98, size: 34, role: "mono", weight: 700, color: tx, align: "center" });
      // destello de cada golpe
      gp.forEach(function (t0) { var q = tl - t0; if (q >= 0 && q < 0.12) { g.fillStyle = "rgba(255,255,255," + (0.55 * (1 - q / 0.12)) + ")"; g.fillRect(0, 0, W, H); } });
      if (tl >= rem) {
        var qq = tl - rem, en = PV.anim.entrada("sello", clamp(qq / 0.3), { de: 1.8 }), sh = qq < 0.45 ? Math.sin(qq * 70) * (1 - qq / 0.45) * 12 : 0;
        var cx = W / 2, cy = sg.y + sg.h * 0.46, rr = { x: sg.x, y: cy - 130, w: sg.w, h: 200 };
        g.save(); g.globalAlpha = 0.55 * clamp(qq / 0.15); g.fillStyle = "#000000"; g.fillRect(0, cy - 150, W, 260); g.restore();        // franja oscura: el remate se lee sobre cualquier contenido
        PV.anim.aplicar(g, en, rr, function () {
          g.save(); g.translate(cx + sh, cy); g.rotate(-0.07); g.translate(-cx, -cy);
          S.txt(g, String(m.remate || "DERROTADO").toUpperCase(), { x: cx, y: cy + 62, size: 190, role: "display", color: m.colorRemate || "#ff2d2d", stroke: { w: 30, color: "#ffffff" }, shadow: { dx: 16, dy: 16, color: "#000000" }, align: "center", maxW: sg.w * 0.86, min: 60 });
          g.restore();
        });
      }
      g.restore();
    } else if (m.tipo === "noir") {
      // lluvia en diagonal (fija a la pantalla) y viñeta dura
      g.save(); g.strokeStyle = "rgba(220,225,235,0.32)"; g.lineWidth = 2.2;
      for (var i = 0; i < 110; i++) {
        var sp = 0.7 + hash2(i, 1, 77) * 0.6, x0 = hash2(i, 2, 77) * (W + 300) - 150, y0 = ((hash2(i, 3, 77) * (H + 200)) + tl * 1900 * sp) % (H + 200) - 100, l = 38 + 40 * sp;
        g.beginPath(); g.moveTo(x0 + (y0 * 0.18), y0); g.lineTo(x0 + (y0 + l) * 0.18 - 5, y0 + l); g.stroke();
      }
      var vg = g.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.28, W / 2, H * 0.5, Math.max(W, H) * 0.72); vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.62)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
      g.restore();
    } else if (m.tipo === "ascii-glitch") {
      var fr = Math.round(tl * (o.fps || 30)) + (Number(m.frame0) || 540);
      g.save(); S.txt(g, "FRAME " + ("0000" + fr).slice(-4), { x: sg.x + 8, y: top + 40, size: 32, role: "mono", weight: 700, color: ac });
      var prog = clamp(tl / Math.max(0.5, len)), celdas = 10, llenas = Math.floor(prog * celdas);
      S.txt(g, "RENDER " + Array(llenas + 1).join("#") + Array(celdas - llenas + 1).join("."), { x: sg.x + sg.w - 8, y: top + 40, size: 32, role: "mono", weight: 700, color: tx, align: "right", maxW: sg.w * 0.55, min: 16 });
      g.restore();
    }
  };

  // ---------------------------------------------------------------- tratamiento del cuadro entero
  var TMP = null;
  function copia(cv) { if (!TMP || TMP.width !== cv.width || TMP.height !== cv.height) { TMP = document.createElement("canvas"); TMP.width = cv.width; TMP.height = cv.height; } var tg = TMP.getContext("2d", { willReadFrequently: true }); tg.setTransform(1, 0, 0, 1, 0, 0); tg.clearRect(0, 0, TMP.width, TMP.height); tg.drawImage(cv, 0, 0); return TMP; }
  /** ¿Hay un corte de glitch en tl? Ráfagas de 3 cuadros cada ~0,9 s (y en el primer cuadro de la escena). */
  M.glitchEn = function (tl, fps) { var f = Math.round(tl * (fps || 30)); return f % 27 < 3; };
  M.grado = function (g, m, S, L, tl, len, o) {
    if (!m) return;
    o = o || {};
    var cv = g.canvas, Wd = cv.width, Hd = cv.height;
    if (m.tipo === "noir") {
      // blanco y negro con contraste duro; solo el color de acento (por tono) sobrevive
      var acc = PV.rgb(m.color || S.color("acento")), hA = tono(acc[0], acc[1], acc[2]);
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
      var im = g.getImageData(0, 0, Wd, Hd), d = im.data;
      for (var i = 0; i < d.length; i += 4) {
        var r = d[i], gg = d[i + 1], b = d[i + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), sat = mx ? (mx - mn) / mx : 0;
        if (sat > 0.35 && mx > 60) { var dh = Math.abs(tono(r, gg, b) - hA); if (dh > 180) dh = 360 - dh; if (dh < 28) continue; }
        var y = 0.2126 * r + 0.7152 * gg + 0.0722 * b; y = y < 128 ? y * 0.82 : 255 - (255 - y) * 0.82; d[i] = d[i + 1] = d[i + 2] = y;
      }
      g.putImageData(im, 0, 0); g.restore();
    } else if (m.tipo === "ascii-glitch" && M.glitchEn(tl, o.fps)) {
      var t = copia(cv), fr = Math.round(tl * (o.fps || 30));
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
      for (var s = 0; s < 6; s++) { var y0 = Math.floor(hash2(fr, s, 61) * Hd), h = Math.floor((0.015 + hash2(fr, s, 62) * 0.05) * Hd), dx = Math.round((hash2(fr, s, 63) - 0.5) * 0.09 * Wd); g.drawImage(t, 0, y0, Wd, h, dx, y0, Wd, h); }
      g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.22; g.drawImage(t, Math.round(0.008 * Wd), 0);
      g.restore();
    }
    void L; void len;
  };
  function tono(r, g, b) { var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return 0; var h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; return h < 0 ? h + 360 : h; }

  // ---------------------------------------------------------------- mascota persistente
  /**
   * cfg: { cuerpo, color, piel, accesorio, colorAccesorio, pelo, colorPelo, tamano (fracción del alto, 0,08–0,2) } — la apariencia de PV.titere.
   * o: { escenas:[{ start, ini, len, sg }], j (escena visible), claves:[t global de cada palabra clave], amp (0..1 de la voz), fps }
   * Va de esquina en esquina: en cada escena camina en 0,7 s al lado opuesto (atraviesa el corte), salta en cada palabra clave y habla con la voz.
   */
  PV.mascota = function (g, cfg, L, t, o) {
    if (!cfg || !o || !o.escenas || !o.escenas.length) return;
    var esc = o.escenas, j = clamp(o.j || 0, 0, esc.length - 1), s = esc[j], sg = L.seguro;       // va en las esquinas de abajo de la zona segura entera (junto al subtítulo, que va centrado)
    var tam = clamp(Number(cfg.tamano) || 0.11, 0.08, 0.2), alto = L.H * tam, k = alto / 300;
    var lado = function (q) { return q % 2 === 0 ? 1 : 0; };        // 1 = derecha, 0 = izquierda
    var xDe = function (q) { var m = alto * 0.36; return lado(q) ? sg.x + sg.w - m : sg.x + m; };
    var x1 = xDe(j), x0 = j > 0 ? xDe(j - 1) : (lado(0) ? L.W + alto : -alto), q = clamp((t - s.ini + 0.15) / 0.85), camina = q > 0 && q < 1;
    var x = x0 + (x1 - x0) * ease.inOut(q), y = sg.y + sg.h - (o.abajo || 0);
    var salto = null; (o.claves || []).forEach(function (tc) { var d = t - tc; if (d >= 0 && d < 0.55) salto = { g: "saltar", q: d / 0.55 }; });
    var gesto = salto || (j === 0 && t - s.ini > 0.7 && t - s.ini < 1.9 ? { g: "saludar", q: (t - s.ini - 0.7) / 1.2 } : null);
    var mira = x1 >= x0 ? 1 : -1, haciaCentro = lado(j) ? -1 : 1;
    g.save(); g.translate(x, y); g.scale(k * (camina ? mira : haciaCentro), k);
    PV.titere(g, cfg, { t: t, exp: salto ? "sorprendido" : "feliz", amp: o.amp || 0, hablando: (o.amp || 0) > 0.06 && !camina, camina: camina, gesto: gesto, parpadeo: (t % 3.1) < 0.12 ? 1 : 0, rim: null });
    g.restore();
  };
})(typeof window !== "undefined" ? window : globalThis);
