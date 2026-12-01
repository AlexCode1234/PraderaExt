/*
 * Pradera · atmósfera 2D (clima y hora del día), sombras proyectadas con dirección de luz, luz propia de un personaje, bucle exacto y PIXEL ART.
 *
 *   PV.atm.HORAS                         amanecer, dia, mediodia, atardecer, penumbra, noche: multiplicador de color, cielo, sombra
 *   PV.atm.estado(cfg, t, total)         → { mult:[r,g,b], lluvia, niebla, hora, luna } con la transición de ~1 s por multiplicador de color
 *   PV.atm.capa(g, W, H, cfg, t, total)  dibuja niebla con paralaje, lluvia, halo de luna y el tinte de la hora sobre lo que ya hay en el lienzo
 *   PV.atm.sombra(g, cfg, x, y, ancho, alto, hora)   sombra proyectada hacia el lado contrario a la luz
 *   PV.atm.luzPropia(g, x, y, r, color, k)           resplandor de un personaje sobre el suelo
 *   PV.atm.pixel.pintar(tipo, o)         → lienzo pequeño (rejilla de píxeles) de un paisaje: bosque o río (follaje con onda viajera, agua en 6 capas)
 *
 * Todo depende solo de t. BUCLE EXACTO: con cfg.bucle el estado en t = total es IGUAL al de t = 0 (todo lo periódico da un número entero de vueltas
 * en `total` y la transición de hora/clima vuelve al estado base antes del final), así el último cuadro encadena con el primero sin salto.
 */
(function (root) {
  "use strict";
  var PV = root.PraderaVideo;
  if (!PV || PV.atm) return;
  var clamp = PV.clamp, lerp = PV.lerp, hash2 = PV.hash2;
  var A = PV.atm = {};

  A.HORAS = {
    amanecer: { mult: [255, 218, 196], cielo: ["#f0a07c", "#ffe0b0"], sol: "#ffd27a", sombra: 0.24, largo: 1.1 },
    dia: { mult: [255, 255, 255], cielo: ["#5aa9ec", "#d4ecff"], sol: "#fff3b0", sombra: 0.28, largo: 0.5 },
    mediodia: { mult: [255, 255, 246], cielo: ["#4d9de0", "#cfe8ff"], sol: "#fffbe0", sombra: 0.34, largo: 0.25 },
    atardecer: { mult: [255, 178, 122], cielo: ["#d9683f", "#ffc47e"], sol: "#ffb35c", sombra: 0.36, largo: 1.5 },
    penumbra: { mult: [150, 152, 204], cielo: ["#343a78", "#9a6aa6"], sol: "#f2b6c8", sombra: 0.3, largo: 1.2 },
    noche: { mult: [72, 88, 166], cielo: ["#0a0f2e", "#24336a"], sol: "#dfe8ff", sombra: 0.2, largo: 0.8, luna: true },
  };
  var CLIMAS = { ninguno: [0, 0], lluvia: [0.9, 0.12], niebla: [0, 0.8], "lluvia-niebla": [0.8, 0.6] };
  A.CLIMAS = Object.keys(CLIMAS);
  var hora = function (n) { return A.HORAS[n] || A.HORAS.dia; };

  /** Claves de estado de la atmósfera: la base y los cambios [{t, hora?, clima?}]. Con bucle vuelve a la base 1 s antes del final. */
  function claves(cfg, total) {
    var base = { t: 0, hora: cfg.hora || "dia", clima: cfg.clima || "ninguno" }, ks = [base], prev = base;
    (cfg.cambios || []).slice().sort(function (a, b) { return a.t - b.t; }).forEach(function (c) { prev = { t: c.t, hora: c.hora || prev.hora, clima: c.clima || prev.clima }; ks.push(prev); });
    if (cfg.bucle && total > 2.5) { var ult = ks[ks.length - 1]; if (ult.hora !== base.hora || ult.clima !== base.clima) ks.push({ t: Math.max(ult.t + 1, total - 1), hora: base.hora, clima: base.clima }); }
    return ks;
  }
  function puntoDe(k) { var h = hora(k.hora), c = CLIMAS[k.clima] || CLIMAS.ninguno; return { mult: h.mult, lluvia: c[0], niebla: c[1], luna: h.luna ? 1 : 0, horaK: k.hora }; }
  A.estado = function (cfg, t, total) {
    var ks = claves(cfg || {}, total), i = 0; for (var q = 0; q < ks.length; q++) if (t >= ks[q].t - 1e-9) i = q;
    var b = puntoDe(ks[i]), a = i > 0 ? puntoDe(ks[i - 1]) : b, p = i > 0 ? clamp((t - ks[i].t) / 1.0) : 1; p = p * p * (3 - 2 * p);
    return { mult: [lerp(a.mult[0], b.mult[0], p), lerp(a.mult[1], b.mult[1], p), lerp(a.mult[2], b.mult[2], p)], lluvia: lerp(a.lluvia, b.lluvia, p), niebla: lerp(a.niebla, b.niebla, p), luna: lerp(a.luna, b.luna, p), hora: p >= 0.5 ? b.horaK : a.horaK, p: p };
  };
  /** Segundos de una vuelta de lo periódico: `total` dividido en un número ENTERO de cuadros por vuelta y de vueltas (~1,2 s cada una). */
  A.vuelta = function (total) {
    var fps = (PV.env().fps || 30), F = Math.max(1, Math.round((total || 1.2) * fps)), best = 1;
    for (var n = 1; n <= F; n++) if (F % n === 0 && Math.abs(F / n / fps - 1.2) < Math.abs(F / best / fps - 1.2)) best = n;
    return F / best / fps;
  };
  /** Fase 0..1 de una vuelta de `periodo` s, calculada con cuadros ENTEROS: en t = total la fase es exactamente 0 (bucle exacto, sin error de decimales). */
  A.fase = function (t, periodo) { var fps = PV.env().fps || 30, pf = Math.max(1, Math.round(periodo * fps)); return (Math.round(t * fps) % pf) / pf; };

  A.capa = function (g, W, H, cfg, t, total) {
    if (!cfg) return;
    var s = A.estado(cfg, t, total), u = A.fase(t, A.vuelta(total)), inten = cfg.intensidad === undefined ? 1 : cfg.intensidad;
    g.save();
    if (s.niebla > 0.01) {
      for (var l = 0; l < 3; l++) {
        var off = ((u * (l + 1)) % 1) * W * (l % 2 ? -1 : 1), a = s.niebla * inten * (0.16 + l * 0.07), y0 = H * (0.5 + l * 0.14);
        for (var k = -1; k < 3; k++) {
          var gx = k * W + off, gr = g.createLinearGradient(0, y0 - H * 0.16, 0, y0 + H * 0.16);
          gr.addColorStop(0, "rgba(214,224,236,0)"); gr.addColorStop(0.5, "rgba(214,224,236," + a + ")"); gr.addColorStop(1, "rgba(214,224,236,0)");
          g.fillStyle = gr; g.save(); g.translate(gx, 0); g.fillRect(0, y0 - H * 0.16, W, H * 0.32); g.restore();
        }
      }
    }
    if (s.luna > 0.02 && cfg.luna !== false) {
      var mx = W * 0.78, my = H * 0.13, r = Math.min(W, H) * 0.07, gl = g.createRadialGradient(mx, my, r * 0.4, mx, my, r * 5);
      gl.addColorStop(0, "rgba(200,220,255," + 0.5 * s.luna + ")"); gl.addColorStop(1, "rgba(200,220,255,0)"); g.fillStyle = gl; g.fillRect(mx - r * 5, my - r * 5, r * 10, r * 10);
      g.globalAlpha = s.luna; g.fillStyle = "#e8f0ff"; g.beginPath(); g.arc(mx, my, r, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
    }
    if (s.lluvia > 0.01) {
      var n = Math.round(160 * s.lluvia * inten), L = H * 0.07;
      g.strokeStyle = "rgba(205,220,240,0.55)"; g.lineWidth = Math.max(2, W * 0.0022); g.lineCap = "round"; g.beginPath();
      for (var i = 0; i < n; i++) {
        var x0 = hash2(i, 1, 11) * (W + 200) - 100, m = 1 + (i % 2), y = ((hash2(i, 2, 11) + u * m) % 1) * (H + L) - L, sl = 0.16;
        g.moveTo(x0, y); g.lineTo(x0 - L * sl, y + L);
      }
      g.stroke();
    }
    g.globalCompositeOperation = "multiply"; g.fillStyle = "rgb(" + Math.round(s.mult[0]) + "," + Math.round(s.mult[1]) + "," + Math.round(s.mult[2]) + ")"; g.fillRect(0, 0, W, H);
    g.restore();
  };

  /** Sombra proyectada de un cuerpo de `alto` píxeles parado en (x, y): hacia el lado contrario de la luz (cfg.luz izq = luz desde la izquierda). */
  A.sombra = function (g, cfg, x, y, ancho, alto, horaK) {
    var h = hora(horaK || (cfg && cfg.hora) || "dia"), dir = cfg && cfg.luz === "der" ? -1 : 1, len = alto * 0.5 * h.largo, cx = x + dir * len * 0.5;
    g.save(); g.fillStyle = "rgba(0,0,0," + h.sombra + ")"; g.beginPath(); g.ellipse(cx, y + 6, ancho * 0.5 + len * 0.5, Math.max(8, alto * 0.05), 0, 0, Math.PI * 2); g.fill(); g.restore();
  };
  A.luzPropia = function (g, x, y, r, color, k) {
    k = k === undefined ? 0.5 : k;
    g.save(); g.globalCompositeOperation = "lighter"; var gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, PV.css(color, k)); gr.addColorStop(1, PV.css(color, 0)); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r, r * 0.45, 0, 0, Math.PI * 2); g.fill(); g.restore();
  };

  // ================================================================ PIXEL ART
  var PIX = A.pixel = {}, lienzos = {};
  /** Un lienzo de pw x ph píxeles que se reutiliza (el dibujo es de píxeles enteros; se ve con suavizado apagado). */
  PIX.lienzo = function (pw, ph) {
    var k = pw + "x" + ph, c = lienzos[k]; if (!c) { c = document.createElement("canvas"); c.width = pw; c.height = ph; lienzos[k] = c; }
    return c;
  };
  var rgbh = function (c) { return PV.rgb(c); };
  var mixh = function (a, b, t) { var x = rgbh(a), y = rgbh(b); return "rgb(" + Math.round(lerp(x[0], y[0], t)) + "," + Math.round(lerp(x[1], y[1], t)) + "," + Math.round(lerp(x[2], y[2], t)) + ")"; };
  PIX.CAPAS_AGUA = ["profundidad", "luzCielo", "reflejos", "orilla", "ribera", "gotas"];
  var FOLLAJE = { luz: "#A8C94A", medio: "#6B8E23", sombra: "#3F6B2A", fria: "#1F3D33", acento: "#E6C34A" };
  function px(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); }

  /**
   * Pinta un paisaje en la rejilla de píxeles. tipo: "bosque" | "rio". o: { pw, ph, t, periodo, hora, capas (lista, para pruebas), par (corrimiento en píxeles de la rejilla), semilla }.
   * El follaje son RACIMOS que se corren 1 px con la fase retrasada a favor del viento (onda viajera); el agua son 6 capas.
   */
  PIX.pintar = function (tipo, o) {
    var pw = o.pw, ph = o.ph, c = PIX.lienzo(pw, ph), g = c.getContext("2d"), t = o.t || 0, u = o.u !== undefined ? o.u : A.fase(t, o.periodo || 4), H = hora(o.hora), sem = o.semilla || 0, par = Math.round(o.par || 0);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, pw, ph);
    var hy = Math.round(ph * (tipo === "rio" ? 0.5 : 0.62)), shore = tipo === "rio" ? Math.round(ph * 0.8) : ph, noche = o.hora === "noche" || o.hora === "penumbra";
    var tone = function (k) { return noche ? mixh(FOLLAJE[k], "#10204a", 0.45) : o.hora === "atardecer" ? mixh(FOLLAJE[k], "#c0603a", 0.22) : FOLLAJE[k]; };
    // cielo en bandas (cada banda es un tono: pixel art no tiene degradado suave)
    var nb = 7;
    for (var b = 0; b < nb; b++) px(g, 0, Math.floor(b * hy / nb), pw, Math.ceil(hy / nb) + 1, mixh(H.cielo[0], H.cielo[1], b / (nb - 1)));
    // sol o luna
    var sx = Math.round(pw * 0.74), sy = Math.round(hy * 0.3), sr = Math.max(5, Math.round(pw * 0.05));
    for (var yy = -sr; yy <= sr; yy++) for (var xx = -sr; xx <= sr; xx++) if (xx * xx + yy * yy <= sr * sr) px(g, sx + xx, sy + yy, 1, 1, noche ? "#e8f0ff" : "#fff1a8");
    // nubes
    for (var n = 0; n < 3; n++) { var cx = Math.round(((hash2(n, 3, sem) * pw * 1.4 + u * pw * (n + 1)) % (pw * 1.4)) - pw * 0.2), cy = Math.round(hy * (0.14 + 0.18 * hash2(n, 4, sem))); px(g, cx, cy, 14, 3, "rgba(255,255,255,0.75)"); px(g, cx + 3, cy - 2, 8, 2, "rgba(255,255,255,0.75)"); }
    // colinas lejanas en dos capas (siluetas escalonadas)
    [[0.78, 0.2, 1, "#5f8f6f"], [0.9, 0.14, 2, "#3f6b55"]].forEach(function (cap, ci) {
      var col = noche ? mixh(cap[3], "#10204a", 0.5) : cap[3];
      for (var x = 0; x < pw; x++) { var wx = x + par * cap[2] * 0.3, h = Math.round(hy * cap[1] * (0.6 + 0.5 * Math.sin(wx * 0.07 + ci * 2.1) + 0.3 * Math.sin(wx * 0.19 + sem))); px(g, x, hy - h, 1, h + 1, col); }
    });
    if (tipo === "bosque") {
      px(g, 0, hy, pw, ph - hy, tone("sombra"));
      for (var f = 0; f < 3; f++) px(g, 0, hy + f * 3 + 1, pw, 1, tone("fria"));
      // suelo con hierba: franja clara y flores del acento
      px(g, 0, hy, pw, 2, tone("luz"));
      for (var fl = 0; fl < 14; fl++) px(g, ((hash2(fl, 5, sem) * pw * 1.3 - par * 0.9) % pw + pw) % pw, hy + 4 + Math.floor(hash2(fl, 6, sem) * (ph - hy - 6)), 2, 2, fl % 2 ? FOLLAJE.acento : "#f2efe0");
      PIX.arboles(g, pw, ph, hy, u, par, tone, sem, o.sombraDir || 1);
    } else {
      var caps = o.capas || PIX.CAPAS_AGUA, has = function (k) { return caps.indexOf(k) >= 0; };
      // ribera trasera: franja oscura con el contorno de los árboles
      if (has("ribera")) { for (var xr = 0; xr < pw; xr++) { var hr = 2 + Math.round(3 * (0.5 + 0.5 * Math.sin((xr + par * 0.5) * 0.31 + sem)) + 2 * hash2(xr + par, 7, sem)); px(g, xr, hy - hr, 1, hr, tone("fria")); } px(g, 0, hy - 1, pw, 1, tone("sombra")); }
      // profundidad: bandas de azul dither (más oscuro lejos, más claro cerca)
      var deep = noche ? "#0b1a3a" : "#1f5f86", near = noche ? "#16305c" : "#3f93b8";
      for (var r = hy; r < shore; r++) {
        var q = (r - hy) / (shore - hy), base = has("profundidad") ? mixh(deep, near, q) : "#2a5060";
        for (var x2 = 0; x2 < pw; x2++) { var d = PV.bayer(x2, r); px(g, x2, r, 1, 1, has("profundidad") && q * 5 % 1 > d ? mixh(deep, near, Math.min(1, q + 0.12)) : base); }
      }
      // luz del cielo: reflejo del color del horizonte en la franja alta del agua
      if (has("luzCielo")) for (var r2 = hy; r2 < hy + Math.round((shore - hy) * 0.3); r2++) { var qq = 1 - (r2 - hy) / ((shore - hy) * 0.3); g.globalAlpha = 0.5 * qq; px(g, 0, r2, pw, 1, H.cielo[1]); g.globalAlpha = 1; }
      // reflejos de los árboles y del sol: columnas que se parten con un oleaje que viaja (bucle exacto)
      if (has("reflejos")) {
        var cols = [Math.round(pw * 0.22), Math.round(pw * 0.5), Math.round(pw * 0.83), sx];
        cols.forEach(function (cx0, ci) {
          for (var r3 = hy + 2; r3 < shore - 4; r3++) {
            var ph2 = Math.sin(Math.PI * 2 * (u * 2 - (r3 - hy) / 11 + ci * 0.25)), dx = Math.round(ph2 * 1.2);
            if (Math.floor((r3 - hy + Math.round(u * 8)) / 2) % 2 === 0) px(g, cx0 + dx - 1, r3, ci === 3 ? 3 : 4, 1, ci === 3 ? (noche ? "#cfdcff" : "#fff1a8") : tone(ci % 2 ? "medio" : "sombra"));
          }
        });
      }
      // orilla: espuma clara que sube y baja y una franja de arena
      if (has("orilla")) {
        px(g, 0, shore, pw, ph - shore, noche ? "#4a4f6a" : "#d9c79a"); px(g, 0, ph - 3, pw, 3, tone("sombra"));
        for (var x3 = 0; x3 < pw; x3++) { var yo = shore - 3 + Math.round(1.5 * Math.sin(Math.PI * 2 * (u * 2 + x3 / 17))); px(g, x3, yo, 1, 2, noche ? "#b6c8e8" : "#f4f1e6"); }
      }
      // gotas (anillos que crecen) y hojas que flotan
      if (has("gotas")) {
        for (var d1 = 0; d1 < 5; d1++) {
          var gx = Math.round(hash2(d1, 8, sem) * (pw - 20)) + 10, gy = hy + 8 + Math.round(hash2(d1, 9, sem) * (shore - hy - 20)), qd = (u + d1 / 5) % 1, rad = Math.round(1 + qd * 5);
          if (qd < 0.85) { g.globalAlpha = 1 - qd; for (var a2 = 0; a2 < 12; a2++) { var an = a2 / 12 * Math.PI * 2; px(g, gx + Math.round(Math.cos(an) * rad * 1.6), gy + Math.round(Math.sin(an) * rad * 0.7), 1, 1, "#e8f6ff"); } g.globalAlpha = 1; }
        }
        for (var h2 = 0; h2 < 4; h2++) px(g, ((hash2(h2, 10, sem) * pw + u * pw * (1 + h2 % 2)) % pw), hy + 10 + h2 * 9 + Math.round(Math.sin(Math.PI * 2 * (u * 2 + h2 * 0.3))), 3, 1, FOLLAJE.acento);
      }
      PIX.arboles(g, pw, ph, hy - 1, u, par, tone, sem + 3, 1, 0.5);
      if (!has("orilla")) px(g, 0, shore, pw, ph - shore, tone("sombra"));
      for (var gt = 0; gt < 16; gt++) px(g, ((hash2(gt, 20, sem) * pw * 1.3 - par * 0.9) % pw + pw) % pw, shore + 3 + Math.floor(hash2(gt, 21, sem) * (ph - shore - 4)), 1, 2, tone(gt % 2 ? "luz" : "medio"));
    }
    return c;
  };

  /**
   * Árboles de pixel art: tronco y racimos de follaje en 4 tonos (luz arriba-izquierda, medio, sombra, sombra fría). Cada racimo se corre 1 px
   * cuando la ONDA VIAJERA le toca: la fase depende de la x del racimo (el viento viaja de izquierda a derecha) y de u (bucle exacto).
   */
  PIX.arboles = function (g, pw, ph, hy, u, par, tone, sem, dirSombra, escala) {
    var n = 5, e = escala || 1;
    for (var i = 0; i < n; i++) {
      var x0 = Math.round(((hash2(i, 11, sem) * (pw * 1.2) - par * (0.8 + 0.15 * i)) % (pw * 1.2) + pw * 1.2) % (pw * 1.2) - pw * 0.1), alto = Math.round((26 + 14 * hash2(i, 12, sem)) * e), ancho = Math.round((22 + 8 * hash2(i, 13, sem)) * e);
      px(g, x0 - 1, hy - alto * 0.55, 3, alto * 0.55 + 3, tone("fria"));
      for (var rc = 0; rc < 22; rc++) {
        var rx = (hash2(i * 31 + rc, 14, sem) - 0.5) * ancho, ry = -alto * 0.3 - hash2(i * 31 + rc, 15, sem) * alto * 0.7, wob = Math.sin(Math.PI * 2 * (u * 2 - (x0 + rx) / 58)) > 0.35 ? 1 : 0, cw = 6 + Math.floor(hash2(rc, i, sem) * 3), chh = 5;
        var X = Math.round(x0 + rx + wob), Y = Math.round(hy + ry);
        px(g, X, Y, cw, chh, tone("medio")); px(g, X + 1, Y + chh - 2, cw - 1, 2, tone("sombra")); px(g, X, Y + chh - 1, cw, 1, tone("fria")); px(g, X, Y, cw - 2, 1, tone("luz")); px(g, X, Y, 1, chh - 2, tone("luz"));
      }
    }
  };
})(typeof window !== "undefined" ? window : globalThis);
