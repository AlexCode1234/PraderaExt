/*
 * Pradera · estilos (pieles) de video: fuentes empaquetadas, tokens, texto, cajas, fondo y texturas. Lo usa la escena «guion».
 *
 * Un ESTILO es un JSON (media/video/estilos/<id>.json): paleta, fuentes, textura, caja, movimiento, transición y audio.
 * Un FORMATO (pradera-formatos.js) dibuja la estructura de una escena SOLO con estos tokens (nunca colores ni fuentes literales).
 *
 *   PV.fuentes.cargar()         registra con FontFace los bytes que entrega el motor (window.PRADERA_FONTS); la página no tiene red
 *   PV.estilo(def)              → S: S.color · S.font · S.txt · S.flujo · S.caja · S.fondo · S.post · S.sonido
 *   PV.KITS                     kit de efectos: evento (palabra, entrada, golpe, impacto…) → tipo de efecto + volumen
 *
 * Con PV.recording = true, S.txt anota cada texto dibujado (en coordenadas lógicas) en PV.rects: las pruebas lo usan para
 * comprobar que ningún texto queda fuera de la zona segura.
 */
(function (root) {
  "use strict";
  var PV = root.PraderaVideo;
  if (!PV || PV.estilo) return;
  var clamp = PV.clamp, hash2 = PV.hash2;

  // ---------------------------------------------------------------- fuentes
  var FB = {
    display: 'Impact, "Arial Black", "Arial Narrow Bold", sans-serif',
    sans: '"Segoe UI", "Helvetica Neue", Arial, sans-serif',
    serif: 'Georgia, "Times New Roman", serif',
    mono: 'Consolas, "SF Mono", Menlo, "Courier New", monospace',
  };
  var ranges = {}, loaded = [];
  function bytesOf(b64) { var bin = atob(b64), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
  PV.fuentes = {
    /** Familias que quedaron registradas (para las pruebas). */
    cargadas: function () { return loaded.slice(); },
    cargar: async function () {
      var list = root.PRADERA_FONTS || [];
      if (list.length && !(root.FontFace && document.fonts)) throw new Error("Este navegador no puede cargar fuentes con FontFace.");
      for (var i = 0; i < list.length; i++) {
        var f = list[i], ff;
        try { ff = new root.FontFace(f.family, bytesOf(f.b64), { weight: f.weight || "400", style: f.style || "normal" }); await ff.load(); }
        catch (e) { throw new Error('No pude cargar la fuente empaquetada "' + f.family + '": ' + (e && e.message || e)); }
        document.fonts.add(ff);
        var w = String(f.weight || "400").split(/\s+/).map(Number), r = ranges[f.family] || (ranges[f.family] = [1e9, 0]);
        r[0] = Math.min(r[0], w[0]); r[1] = Math.max(r[1], w[w.length - 1]);
        if (loaded.indexOf(f.family) < 0) loaded.push(f.family);
      }
      if (document.fonts.ready) await document.fonts.ready;
      return loaded.slice();
    },
    /** Peso que de verdad existe para la familia (evita el negrita falso de una fuente de un solo peso). */
    peso: function (family, w) { var r = ranges[family]; return r ? clamp(w, r[0], r[1]) : w; },
  };

  // ---------------------------------------------------------------- kits de efectos
  PV.KITS = {
    medio: { palabra: ["pop", 0.3], entrada: ["swipe", 0.3], golpe: ["thud", 0.5], impacto: ["hit", 0.5], enfasis: ["pop", 0.28], subida: ["rise", 0.35], trazo: ["marker", 0.3], transicion: ["whoosh", 0.4], tick: ["tick", 0.3], precio: ["ka-ching", 0.5], cierre: ["ding", 0.4], cuenta: ["beep-cuenta", 0.3], brillo: ["shimmer", 0.3], tecla: ["type", 0.3] },
    seco: { palabra: ["pop", 0.38], entrada: ["thud", 0.3], golpe: ["thud", 0.6], impacto: ["hit", 0.55], enfasis: ["pop", 0.34], subida: ["rise", 0.4], trazo: ["marker", 0.28], transicion: ["swipe", 0.42], tick: ["tick", 0.34], precio: ["ka-ching", 0.55], cierre: ["ding", 0.42], cuenta: ["beep-cuenta", 0.34], brillo: ["shimmer", 0.25], tecla: ["type", 0.34] },
    suave: { palabra: ["pop", 0.2], entrada: ["swipe", 0.2], golpe: ["pop", 0.3], impacto: ["thud", 0.4], enfasis: ["pop", 0.18], subida: ["shimmer", 0.3], trazo: ["marker", 0.2], transicion: ["whoosh", 0.28], tick: ["tick", 0.2], precio: ["ding", 0.4], cierre: ["ding", 0.32], cuenta: ["beep-cuenta", 0.22], brillo: ["shimmer", 0.24], tecla: ["type", 0.2] },
    noticia: { palabra: ["tick", 0.3], entrada: ["swipe", 0.34], golpe: ["hit", 0.5], impacto: ["hit", 0.55], enfasis: ["pop", 0.26], subida: ["rise", 0.4], trazo: ["marker", 0.3], transicion: ["whoosh", 0.42], tick: ["tick", 0.3], precio: ["ding", 0.4], cierre: ["ding", 0.4], cuenta: ["beep-cuenta", 0.3], brillo: ["shimmer", 0.25], tecla: ["type", 0.3] },
  };

  // ---------------------------------------------------------------- utilidades
  function rr(g, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2)); g.beginPath();
    if (!r) { g.rect(x, y, w, h); return; }
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  PV.rrect = rr;
  /**
   * "ofertón *fin de semana*" → [{t:"ofertón",hi:false},{t:"fin",hi:true},{t:"de",hi:true},{t:"semana",hi:true}]
   * Un signo pegado al asterisco ("*café*?", "¿*tu* café") se queda pegado a su palabra (nunca queda suelto como «café ?»).
   */
  PV.marcas = function (str) {
    var out = [], hi = false, cur = "", glue = false;     // glue: la palabra que sigue va pegada a la anterior (sin espacio entre ambas)
    var flush = function (cierra) {
      var parts = cur.split(/(\s+)/), pendiente = glue;
      parts.forEach(function (p, i) {
        if (!p) return;
        if (/^\s+$/.test(p)) { pendiente = false; return; }
        if (pendiente && out.length) { var prev = out[out.length - 1]; prev.t += p; prev.hi = prev.hi || hi; } else out.push({ t: p, hi: hi });
        pendiente = false;
      });
      // ¿el texto termina en una palabra (sin espacio)? entonces lo siguiente se pega a ella
      glue = cur.length > 0 ? !/\s$/.test(cur) : glue; cur = "";
    };
    String(str == null ? "" : str).split("").forEach(function (ch) { if (ch === "*") { flush(); hi = !hi; } else cur += ch; });
    flush();
    return out;
  };
  PV.rects = []; PV.recording = false; PV.k = 1;
  function record(g, x, y, w, h, text) {
    if (!PV.recording) return;
    var m = g.getTransform(), k = PV.k || 1, p = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(function (q) { return [(m.a * q[0] + m.c * q[1] + m.e) / k, (m.b * q[0] + m.d * q[1] + m.f) / k]; });
    var xs = p.map(function (q) { return q[0]; }), ys = p.map(function (q) { return q[1]; });
    var x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys);
    PV.rects.push({ x: x0, y: y0, w: Math.max.apply(null, xs) - x0, h: Math.max.apply(null, ys) - y0, t: text, a: g.globalAlpha });
  }

  // ---------------------------------------------------------------- el estilo
  PV.estilo = function (def) {
    var P = Object.assign({ fondo: "#101014", texto: "#ffffff", acento: "#ffd400", acento2: "#ff3b6b", tenue: "#2a2a33", borde: "#000000", tarjeta: "#1c1c24" }, def.paleta || {});
    var fu = Object.assign({ display: "Anton", sans: "Space Grotesk", mono: "Space Mono" }, def.fuentes || {});
    var pesos = Object.assign({ display: 400, sans: 600, mono: 400 }, def.pesos || {});
    var caja = Object.assign({ borde: 0, radio: 24, sombra: false }, def.caja || {});
    var mov = Object.assign({ entrada: "pop", ease: "outBack", stagger: 0.08, energia: "media" }, def.movimiento || {});
    var S = { def: def, id: def.id, c: P, caja: caja, mov: mov, mayusculas: def.mayusculas !== false };
    var kit = PV.KITS[(def.audio && def.audio.kit) || "medio"] || PV.KITS.medio;

    S.color = function (name, a) { var c = P[name] || name; return a === undefined || a >= 1 ? c : PV.css(c, a); };
    S.font = function (role, px, weight, italic) {
      var fam = fu[role] || fu.sans, w = PV.fuentes.peso(fam, weight || pesos[role] || 400);
      return (italic ? "italic " : "") + w + " " + Math.round(px) + 'px "' + fam + '", ' + (FB[role] || FB.sans);
    };
    /** Kit de efectos del estilo: evento → { type, gain }. */
    S.sonido = function (kind) { var k = kit[kind]; return k ? { type: k[0], gain: k[1] } : null; };

    /** Anota un rectángulo de texto que se dibujó por otra vía (texto recortado, cinta que se desplaza). */
    S.registrar = function (g, x, y, w, h, t) { record(g, x, y, w, h, t); };
    S.medir = function (g, str, px, role, weight) { g.font = S.font(role, px, weight); return g.measureText(String(str)).width; };

    /** Una línea de texto. o: { x, y (línea base), size, role, weight, color, align, upper, maxW, min, stroke:{w,color}, shadow:{dx,dy,color}, alpha, tracking, italic, crit } */
    S.txt = function (g, str, o) {
      var s = o.upper ? String(str).toUpperCase() : String(str), size = o.size || 48, role = o.role || "sans";
      g.textAlign = "left"; g.textBaseline = "alphabetic"; g.letterSpacing = (o.tracking || 0) + "px";
      g.font = S.font(role, size, o.weight, o.italic);
      var w = g.measureText(s).width;
      if (o.maxW && w > o.maxW) { size = Math.max(o.min || 12, Math.floor(size * o.maxW / w)); g.font = S.font(role, size, o.weight, o.italic); w = g.measureText(s).width; }
      var m = g.measureText(s), asc = m.actualBoundingBoxAscent || size * 0.8, desc = m.actualBoundingBoxDescent || size * 0.2;
      var x = o.x - (o.align === "center" ? w / 2 : o.align === "right" ? w : 0);
      if (o.alpha !== undefined) { g.save(); g.globalAlpha *= o.alpha; }
      if (o.shadow) { g.fillStyle = o.shadow.color; g.fillText(s, x + o.shadow.dx, o.y + o.shadow.dy); }
      if (o.stroke) { g.lineJoin = "round"; g.lineWidth = o.stroke.w; g.strokeStyle = o.stroke.color; g.strokeText(s, x, o.y); }
      g.fillStyle = o.color || P.texto; g.fillText(s, x, o.y);
       if (o.crit !== false && (typeof o.crit !== "function" || o.crit(x, o.y - asc, w, asc + desc))) record(g, x, o.y - asc, w, asc + desc, s);
      if (o.alpha !== undefined) g.restore();
      g.letterSpacing = "0px";
      return { x: x, y: o.y, w: w, size: size, asc: asc, desc: desc };
    };

    /**
     * Calcula (sin dibujar) cómo cae un texto en varias líneas dentro de maxW x maxH, con el mayor tamaño que cabe.
     * Devuelve { size, lh, w, h, lines:[{ y (línea base, desde arriba del bloque), w, x, words:[{ t, hi, x, w, i }] }], words:[…] }; las x son relativas al bloque.
     * o: { maxW, maxH, max, min, role, weight, lh (1.1), upper, align ("center"|"left"), tracking }
     */
    S.flujo = function (g, str, o) {
      var toks = PV.marcas(str), up = o.upper !== undefined ? o.upper : S.mayusculas && o.role === "display";
      toks.forEach(function (t) { if (up) t.t = t.t.toUpperCase(); });
      var maxW = o.maxW, maxH = o.maxH || 1e9, lhR = o.lh || 1.1, size = o.max || 120, min = o.min || 24, res;
      // `min` es el tamaño cómodo, pero un titular o un dato grande NUNCA debe salirse del ancho: si una palabra no cabe ni a `min`, sigue bajando hasta que quepa (suelo: 40 % de `min`, al menos 12 px)
      var suelo = Math.max(12, Math.floor(min * 0.4));
      for (; size >= suelo; size -= 2) {
        g.font = S.font(o.role || "display", size, o.weight); g.letterSpacing = (o.tracking || 0) + "px";
        var sp = g.measureText(" ").width + (o.tracking || 0), lines = [{ words: [], w: 0 }], over = false;
        toks.forEach(function (t, i) {
          var w = g.measureText(t.t).width; if (w > maxW) over = true;
          var ln = lines[lines.length - 1];
          if (ln.words.length && ln.w + sp + w > maxW) { ln = { words: [], w: 0 }; lines.push(ln); }
          ln.words.push({ t: t.t, hi: t.hi, w: w, i: i }); ln.w += (ln.words.length > 1 ? sp : 0) + w;
        });
        var h = lines.length * size * lhR;
        res = { size: size, lh: size * lhR, lines: lines, sp: sp, over: over, h: h };
        if (!over && h <= maxH) break;
        if (size <= min && !over) break;       // por debajo de `min` solo se baja para que una palabra quepa a lo ancho; si lo que sobra es altura, se queda en `min`
      }
      g.letterSpacing = "0px";
      var words = [], wmax = 0;
      res.lines.forEach(function (ln, r) {
        var x = o.align === "left" ? 0 : (maxW - ln.w) / 2, cx = x;
        ln.x = x; ln.y = (r + 0.82) * res.lh; wmax = Math.max(wmax, ln.w);
        ln.words.forEach(function (w) { w.x = cx; cx += w.w + res.sp; w.y = ln.y; words.push(w); });
      });
      res.words = words; res.w = wmax; res.n = words.length;
      return res;
    };
    /** Dibuja una palabra del flujo en (bx + w.x, by + w.y). */
    S.palabra = function (g, w, lay, bx, by, o) {
      return S.txt(g, w.t, Object.assign({ x: bx + w.x, y: by + w.y, size: lay.size, role: "display" }, o));
    };

    /** Caja con borde y sombra dura según el estilo. o: { fill, borde, bordeColor, radio, sombra:{dx,dy,color}|false, alpha } */
    S.caja = function (g, r, o) {
      o = o || {};
      var radio = o.radio !== undefined ? o.radio : caja.radio, bw = o.borde !== undefined ? o.borde : caja.borde, sh = o.sombra !== undefined ? o.sombra : caja.sombra;
      g.save(); if (o.alpha !== undefined) g.globalAlpha *= o.alpha;
      var fillC = o.fill || P.tarjeta;
      if (caja.papel) {
        // papel recortado (collage): un pelín girado, sombra suave desplazada y un trozo de cinta
        var rot = (hash2(Math.round(r.x), Math.round(r.y), 5) - 0.5) * 0.028, pcx = r.x + r.w / 2, pcy = r.y + r.h / 2;
        g.translate(pcx, pcy); g.rotate(rot); g.translate(-pcx, -pcy);
        g.shadowColor = "rgba(0,0,0,0.30)"; g.shadowBlur = 18; g.shadowOffsetX = 5; g.shadowOffsetY = 9;
        rr(g, r.x, r.y, r.w, r.h, radio); g.fillStyle = fillC; g.fill();
        g.shadowBlur = 0; g.shadowOffsetX = 0; g.shadowOffsetY = 0;
        g.fillStyle = "rgba(244,228,170,0.8)"; g.save(); g.translate(pcx, r.y); g.rotate(-0.05); g.fillRect(-Math.min(48, r.w * 0.12), -11, Math.min(96, r.w * 0.24), 24); g.restore();
        g.restore(); return;
      }
      if (caja.brillo) {
        // brillo de acento: el borde de la caja brilla (sin sombra dura)
        g.shadowColor = P.acento; g.shadowBlur = 30; rr(g, r.x, r.y, r.w, r.h, radio); g.fillStyle = fillC; g.fill(); g.shadowBlur = 0;
        g.lineWidth = 3; g.strokeStyle = P.acento; rr(g, r.x + 1.5, r.y + 1.5, r.w - 3, r.h - 3, Math.max(0, radio - 1.5)); g.stroke();
        g.restore(); return;
      }
      if (caja.vidrio && fillC === P.tarjeta) {
        // vidrio esmerilado: velo claro translúcido, borde fino brillante y un reflejo que baja por el borde superior
        rr(g, r.x, r.y, r.w, r.h, radio); g.fillStyle = "rgba(255,255,255,0.15)"; g.fill();
        var rf = g.createLinearGradient(r.x, r.y, r.x, r.y + r.h); rf.addColorStop(0, "rgba(255,255,255,0.22)"); rf.addColorStop(0.5, "rgba(255,255,255,0)"); g.fillStyle = rf; rr(g, r.x, r.y, r.w, r.h, radio); g.fill();
        g.lineWidth = 2.5; g.strokeStyle = "rgba(255,255,255,0.42)"; rr(g, r.x + 1.25, r.y + 1.25, r.w - 2.5, r.h - 2.5, Math.max(0, radio - 1.25)); g.stroke();
        g.restore(); return;
      }
      if (sh) { rr(g, r.x + sh.dx, r.y + sh.dy, r.w, r.h, radio); g.fillStyle = sh.color || P.borde; g.fill(); }
      rr(g, r.x, r.y, r.w, r.h, radio); g.fillStyle = fillC; g.fill();
      if (bw) { g.lineWidth = bw; g.strokeStyle = o.bordeColor || P.borde; rr(g, r.x + bw / 2, r.y + bw / 2, r.w - bw, r.h - bw, Math.max(0, radio - bw / 2)); g.stroke(); }
      g.restore();
    };

    // ---- fondo animado (solo depende de t)
    var bg = def.fondo || { tipo: "liso" };
    var semN = (function (v) { if (v === undefined) return 0; if (typeof v === "number") return Math.abs(Math.round(v)) >>> 0; var h = 0x811c9dc5; String(v).split("").forEach(function (ch) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193); }); return h >>> 0; })(def.semilla);
    S.semilla = semN;
    S.fondo = function (g, t, L) {
      var W = L.W, H = L.H, c = bg.colores || [P.fondo, P.fondo];
      if (bg.tipo === "degradado") {
        var ang = (bg.angulo === undefined ? 90 : bg.angulo) * Math.PI / 180, gr = g.createLinearGradient(W / 2 - Math.cos(ang) * W / 2, H / 2 - Math.sin(ang) * H / 2, W / 2 + Math.cos(ang) * W / 2, H / 2 + Math.sin(ang) * H / 2);
        gr.addColorStop(0, c[0]); gr.addColorStop(1, c[c.length - 1]); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      } else { g.fillStyle = P.fondo; g.fillRect(0, 0, W, H); }
      if (bg.tipo === "imagen" && bg.canvas) {
        var ic = bg.canvas, isc = Math.max(W / ic.width, H / ic.height), iw = ic.width * isc, ih = ic.height * isc;
        g.drawImage(ic, (W - iw) / 2, (H - ih) / 2, iw, ih);
      }
      if (bg.glow) {          // resplandor de acento (dos manchas grandes y suaves): el fondo nunca queda plano
        var gl1 = g.createRadialGradient(W * 0.18, H * 0.14, 0, W * 0.18, H * 0.14, Math.max(W, H) * 0.6), gl2 = g.createRadialGradient(W * 0.9, H * 0.92, 0, W * 0.9, H * 0.92, Math.max(W, H) * 0.55);
        gl1.addColorStop(0, PV.css(P.acento, 0.16)); gl1.addColorStop(1, PV.css(P.acento, 0)); gl2.addColorStop(0, PV.css(P.acento2 || P.acento, 0.12)); gl2.addColorStop(1, PV.css(P.acento2 || P.acento, 0));
        g.fillStyle = gl1; g.fillRect(0, 0, W, H); g.fillStyle = gl2; g.fillRect(0, 0, W, H);
      }
      if (bg.tipo === "malla") {
        // malla de color (vidrio): manchas grandes y suaves que derivan despacio; solo dependen de t
        var mc = bg.colores || [P.acento, P.acento2], R = Math.max(W, H) * 0.62;
        for (var bi = 0; bi < mc.length; bi++) {
          var ph = bi * 2.1 + (semN % 628) / 100, bx = W * (0.5 + 0.38 * Math.sin(t * 0.32 + ph)), by = H * (0.5 + 0.36 * Math.cos(t * 0.27 + ph * 1.3)), rg = g.createRadialGradient(bx, by, 0, bx, by, R);
          rg.addColorStop(0, PV.css(mc[bi], bg.alpha || 0.55)); rg.addColorStop(1, PV.css(mc[bi], 0)); g.fillStyle = rg; g.fillRect(0, 0, W, H);
        }
      } else if (bg.tipo === "columnas") {
        // filetes verticales de periódico (y uno grueso arriba)
        var cs = bg.paso || 270; g.fillStyle = S.color(bg.color || "tenue", bg.alpha || 1);
        for (var cxp = cs / 2; cxp < W; cxp += cs) g.fillRect(Math.round(cxp), 0, bg.grosor || 2, H);
        g.fillStyle = S.color("texto", 0.9); g.fillRect(0, 0, W, 14); g.fillRect(0, 26, W, 4);
      } else if (bg.tipo === "puntos") {
        var step = (bg.paso || 54), off = (t * 18) % step; g.fillStyle = S.color(bg.color || "tenue", bg.alpha || 1);
        for (var y = -step; y < H + step; y += step) for (var x = -step; x < W + step; x += step) { var s = 5 * (0.6 + 0.4 * Math.sin((x + y) * 0.004 + t * 0.9)); g.fillRect(Math.round(x + off), Math.round(y + off * 0.6), Math.ceil(s), Math.ceil(s)); }
      } else if (bg.tipo === "rejilla") {
        var st = bg.paso || 90, o2 = (t * 8) % st; g.strokeStyle = S.color(bg.color || "tenue", bg.alpha || 0.6); g.lineWidth = bg.grosor || 2; g.beginPath();
        for (var gx = -st + o2; gx < W + st; gx += st) { g.moveTo(gx, 0); g.lineTo(gx, H); }
        for (var gy = -st + o2; gy < H + st; gy += st) { g.moveTo(0, gy); g.lineTo(W, gy); }
        g.stroke();
      } else if (bg.tipo === "diorama") {
        // estilo «limpio»: escena con rayas verticales de 2 tonos (0–62 %), piso de madera clara (62–67 %) y zócalo de madera oscura con borde astillado (67–100 %)
        var ye = Math.round(H * (bg.escena || 0.625)), yp = Math.round(H * ((bg.escena || 0.625) + (bg.franjaPiso || 0.05))), ra = W * 0.05;
        g.fillStyle = c[0]; g.fillRect(0, 0, W, ye); g.fillStyle = c[1] || c[0]; for (var rx = ra; rx < W; rx += 2 * ra) g.fillRect(Math.round(rx), 0, Math.round(ra), ye);
        var vg = g.createRadialGradient(W / 2, ye * 0.46, Math.min(W, ye) * 0.3, W / 2, ye * 0.46, Math.max(W, ye) * 0.75); vg.addColorStop(0, "rgba(20,8,0,0)"); vg.addColorStop(1, "rgba(20,8,0,0.22)"); g.fillStyle = vg; g.fillRect(0, 0, W, ye);
        g.fillStyle = bg.piso || P.tenue; g.fillRect(0, ye, W, yp - ye + 8); g.fillStyle = "rgba(255,226,190,0.18)"; g.fillRect(0, ye, W, 3);
        g.fillStyle = bg.madera || P.borde; g.beginPath(); g.moveTo(0, H + 2);
        for (var zx = 0; zx <= W + 26; zx += 26) g.lineTo(zx, yp + (hash2(zx, 3, 17) - 0.5) * 12 - (hash2(zx, 4, 17) < 0.18 ? 4 + hash2(zx, 5, 17) * 7 : 0));
        g.lineTo(W + 26, H + 2); g.closePath(); g.fill();
      } else if (bg.tipo === "franjas") {
        var fw = bg.paso || 120, fo = (t * 30) % (fw * 2); g.fillStyle = S.color(bg.color || "tenue", bg.alpha || 0.5);
        g.save(); g.translate(W / 2, H / 2); g.rotate(-0.5);
        for (var fx = -W - fw * 2 + fo; fx < W + fw * 2; fx += fw * 2) g.fillRect(fx, -H, fw, H * 2);
        g.restore();
      }
    };

    // ---- texturas de postproceso (grano, viñeta, líneas): baratas y deterministas
    var tex = def.textura || [], grainTile = null, vig = {};
    function makeGrain(seed) {
      var c = document.createElement("canvas"); c.width = c.height = 192; var x = c.getContext("2d"), im = x.createImageData(192, 192);
      for (var i = 0; i < 192 * 192; i++) { var v = Math.round(hash2(i % 192, (i / 192) | 0, seed) * 255); im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
      x.putImageData(im, 0, 0); return c;
    }
    S.post = function (g, t, L, fr) {
      for (var i = 0; i < tex.length; i++) {
        var x = tex[i], q = x.cantidad === undefined ? 0.05 : x.cantidad;
        if (x.tipo === "grano") {
          if (!grainTile) grainTile = makeGrain(def.semilla !== undefined ? semN : def.id.length * 977 + 13);
          var pat = g.createPattern(grainTile, "repeat"), ox = Math.floor(hash2(fr, 1, 7) * 192), oy = Math.floor(hash2(fr, 2, 7) * 192);
          g.save(); g.globalCompositeOperation = "overlay"; g.globalAlpha = Math.min(1, q * 4); g.translate(ox, oy); g.fillStyle = pat; g.fillRect(-ox, -oy, L.W + 192, L.H + 192); g.restore();
        } else if (x.tipo === "vineta") {
          var key = L.W + "x" + L.H, gr = vig[key];
          if (!gr) { gr = vig[key] = g.createRadialGradient(L.W / 2, L.H / 2, Math.min(L.W, L.H) * 0.35, L.W / 2, L.H / 2, Math.max(L.W, L.H) * 0.75); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,1)"); }
          g.save(); g.globalAlpha = q; g.fillStyle = gr; g.fillRect(0, 0, L.W, L.H); g.restore();
        } else if (x.tipo === "vhs") {
          // cinta VHS: dos bandas de seguimiento que se desplazan, estela de color y una franja de ruido; todo depende solo del cuadro
          var cv = g.canvas, k = cv.width / L.W;
          if (!root.__vhsTmp || root.__vhsTmp.width !== cv.width || root.__vhsTmp.height !== cv.height) { root.__vhsTmp = document.createElement("canvas"); root.__vhsTmp.width = cv.width; root.__vhsTmp.height = cv.height; }
          var tc = root.__vhsTmp, tg = tc.getContext("2d", { willReadFrequently: true }); tg.setTransform(1, 0, 0, 1, 0, 0); tg.clearRect(0, 0, tc.width, tc.height); tg.drawImage(cv, 0, 0);
          g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
          g.globalAlpha = 0.28 * q; g.globalCompositeOperation = "lighter"; g.drawImage(tc, Math.round(7 * k), 0); g.globalAlpha = 0.18 * q; g.drawImage(tc, Math.round(-6 * k), 0);
          g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
          for (var b = 0; b < 2; b++) {
            var sc = Math.floor(fr / 6), by = Math.floor(hash2(sc, b, 31) * (L.H - 140)) * k, bh = Math.floor((24 + hash2(sc, b, 32) * 60) * k), off = Math.round((hash2(sc, b, 33) - 0.5) * 46 * k * q);
            if (hash2(sc, b, 34) > 0.45 * (q + 0.5)) continue;
            g.drawImage(tc, 0, by, tc.width, bh, off, by, tc.width, bh);
          }
          var ny = Math.floor((L.H * 0.9 + fr * 7) % L.H) * k; g.fillStyle = "rgba(255,255,255,0.16)";
          for (var nx = 0; nx < tc.width; nx += Math.floor(9 * k)) if (hash2(nx, fr, 35) > 0.55) g.fillRect(nx, ny, Math.floor((8 + hash2(nx, fr, 36) * 30) * k), Math.max(1, Math.floor(3 * k)));
          g.restore();
        } else if (x.tipo === "lineas") {
          g.save(); g.globalAlpha = q; g.fillStyle = "#000"; for (var y = 0; y < L.H; y += 4) g.fillRect(0, y, L.W, 1.5); g.restore();
        }
      }
    };

    /** Luminancia relativa (WCAG) de un color del estilo y contraste entre dos. */
    S.contraste = function (a, b) {
      var lum = function (c) { var r = PV.rgb(P[c] || c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r[0] + 0.7152 * r[1] + 0.0722 * r[2]; };
      var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    };
    return S;
  };
})(typeof window !== "undefined" ? window : globalThis);
