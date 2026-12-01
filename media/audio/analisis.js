/**
 * PraderaOido — análisis de audio y video LOCAL, sin dependencias. Corre dentro de la página `analisis.html` (Chrome o Edge sin cabeza,
 * como el motor de video) y, para las pruebas, también en Node (`require`): la parte matemática (`medir`) no toca el navegador.
 *
 *   PraderaOido.run(accion, arg)   accion: "medir" | "imagen" | "planos" | "mezclar" · los archivos llegan por <input id="f"> (nunca por la red).
 *   PraderaOido.medir(canales, sr) → medidas (ver abajo) a partir de las muestras ya decodificadas.
 *
 * Honestidad de las medidas:
 *   - volumen.integrado es una APROXIMACIÓN de LUFS (K-weighting y compuerta de BS.1770 sobre audio a 22,05 kHz: lo que pasa de 11 kHz no cuenta).
 *   - tempo solo es confiable con ritmo estable; `confianza` baja = estimación débil.
 *   - no describe timbre, instrumentos ni emoción.
 */
(function (root) {
  "use strict";
  var PO = {};
  var RATE = 22050;                // frecuencia de análisis (decodeAudioData remuestrea a esta)
  var NFFT = 1024, HOP = 256;      // flujo espectral: 46 ms de ventana, 11,6 ms de paso
  var PI2 = Math.PI * 2;

  function r1(x) { return Math.round(x * 10) / 10; }
  function r2(x) { return Math.round(x * 100) / 100; }
  function r3(x) { return Math.round(x * 1000) / 1000; }
  function db(x) { return x > 1e-9 ? 20 * Math.log10(x) : -90; }

  // ---------------------------------------------------------------- FFT (radix-2, en el sitio)
  var fftCache = {};
  function fftPlan(n) {
    if (fftCache[n]) return fftCache[n];
    var cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n), bits = Math.round(Math.log2(n)), i;
    for (i = 0; i < n / 2; i++) { cos[i] = Math.cos(PI2 * i / n); sin[i] = -Math.sin(PI2 * i / n); }
    for (i = 0; i < n; i++) { var r = 0, x = i; for (var b = 0; b < bits; b++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
    return (fftCache[n] = { cos: cos, sin: sin, rev: rev });
  }
  PO.fft = function (re, im) {
    var n = re.length, p = fftPlan(n), i, j, k, size, half, step, tr, ti, a, b;
    for (i = 0; i < n; i++) { j = p.rev[i]; if (j > i) { tr = re[i]; re[i] = re[j]; re[j] = tr; tr = im[i]; im[i] = im[j]; im[j] = tr; } }
    for (size = 2; size <= n; size <<= 1) {
      half = size >> 1; step = n / size;
      for (i = 0; i < n; i += size) for (j = 0, k = 0; j < half; j++, k += step) {
        a = i + j; b = a + half;
        tr = re[b] * p.cos[k] - im[b] * p.sin[k]; ti = re[b] * p.sin[k] + im[b] * p.cos[k];
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  };
  function hann(n) { var w = new Float64Array(n); for (var i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(PI2 * i / n); return w; }

  // ---------------------------------------------------------------- volumen (K-weighting de BS.1770, coeficientes para cualquier frecuencia)
  function kFilters(fs) {
    var G = 3.999843853973347, f0 = 1681.9744509555319, Q = 0.7071752369554196;
    var K = Math.tan(Math.PI * f0 / fs), Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416), a0 = 1 + K / Q + K * K;
    var s1 = { b: [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0], a: [2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0] };
    var fc = 38.13547087613982, Q2 = 0.5003270373253953, K2 = Math.tan(Math.PI * fc / fs), c0 = 1 + K2 / Q2 + K2 * K2;
    var s2 = { b: [1, -2, 1], a: [2 * (K2 * K2 - 1) / c0, (1 - K2 / Q2 + K2 * K2) / c0] };
    return [s1, s2];
  }
  function biquad(x, f) {
    var n = x.length, y = new Float32Array(n), b0 = f.b[0], b1 = f.b[1], b2 = f.b[2], a1 = f.a[0], a2 = f.a[1], x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (var i = 0; i < n; i++) { var v = x[i], o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; y[i] = o; x2 = x1; x1 = v; y2 = y1; y1 = o; }
    return y;
  }
  /** LUFS integrado aproximado (compuerta absoluta −70 y relativa −10). Devuelve null si todo es silencio. */
  function integrado(canales, sr) {
    var fl = kFilters(sr), sub = Math.round(0.1 * sr), n = canales[0].length, nsub = Math.floor(n / sub), z = new Float64Array(nsub), c, i, j;
    if (nsub < 4) return null;
    for (c = 0; c < canales.length; c++) {
      var y = biquad(biquad(canales[c], fl[0]), fl[1]);
      for (i = 0; i < nsub; i++) { var s = 0, o = i * sub; for (j = 0; j < sub; j++) s += y[o + j] * y[o + j]; z[i] += s / sub; }
    }
    var blocks = [], b, k;
    for (i = 0; i + 4 <= nsub; i++) { b = (z[i] + z[i + 1] + z[i + 2] + z[i + 3]) / 4; blocks.push(b); }
    var l = function (m) { return -0.691 + 10 * Math.log10(m); }, pass = [], sum = 0;
    for (k = 0; k < blocks.length; k++) if (blocks[k] > 0 && l(blocks[k]) > -70) { pass.push(blocks[k]); sum += blocks[k]; }
    if (!pass.length) return null;
    var rel = l(sum / pass.length) - 10, s2 = 0, n2 = 0;
    for (k = 0; k < pass.length; k++) if (l(pass[k]) > rel) { s2 += pass[k]; n2++; }
    return n2 ? l(s2 / n2) : null;
  }

  // ---------------------------------------------------------------- medir
  function mediaMovil(a, w) {
    var n = a.length, out = new Float64Array(n), acc = 0, i, lo = 0, hi = -1;
    for (i = 0; i < n; i++) {
      var nh = Math.min(n - 1, i + w), nl = Math.max(0, i - w);
      while (hi < nh) { hi++; acc += a[hi]; }
      while (lo < nl) { acc -= a[lo]; lo++; }
      out[i] = acc / (hi - lo + 1);
    }
    return out;
  }
  function percentil(arr, p) { var s = Array.prototype.slice.call(arr).sort(function (a, b) { return a - b; }); return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))] : 0; }

  /** Espectro por cuadros: flujo espectral (golpes), y sumas por cuadro para el centroide. */
  function espectro(mono, sr) {
    var n = mono.length, frames = Math.max(0, Math.floor((n - NFFT) / HOP) + 1), w = hann(NFFT), re = new Float64Array(NFFT), im = new Float64Array(NFFT), half = NFFT / 2 + 1;
    var prev = new Float64Array(half), flux = new Float64Array(frames), sumM = new Float64Array(frames), sumFM = new Float64Array(frames), i, k, t;
    for (t = 0; t < frames; t++) {
      var o = t * HOP;
      for (i = 0; i < NFFT; i++) { re[i] = mono[o + i] * w[i]; im[i] = 0; }
      PO.fft(re, im);
      var f = 0, sm = 0, sfm = 0;
      for (k = 0; k < half; k++) {
        var m = Math.sqrt(re[k] * re[k] + im[k] * im[k]) * 4 / NFFT, L = Math.log(1 + 1000 * m);
        if (k > 0) { var d = L - prev[k]; if (d > 0) f += d; }
        prev[k] = L; sm += m; sfm += m * (k * sr / NFFT);
      }
      flux[t] = f; sumM[t] = sm; sumFM[t] = sfm;
    }
    return { flux: flux, sumM: sumM, sumFM: sumFM, frames: frames, fr: sr / HOP };
  }

  /** Golpes: picos del flujo espectral por encima de su entorno; luego se afina el instante con la envolvente en el tiempo. */
  function golpes(flux, fr, mono, sr) {
    var n = flux.length, out = [], fuerza = [], i, j;
    if (n < 8) return { t: out, f: fuerza };
    var loc = mediaMovil(flux, Math.round(0.5 * fr)), p99 = percentil(flux, 0.99), piso = Math.max(0.6, 0.12 * p99), w = Math.max(1, Math.round(0.04 * fr)), minGap = Math.round(0.07 * fr), last = -1e9;
    // la desviación de entorno: un pulso real sobresale del promedio, el ruido estacionario no
    var cand = [];
    for (i = 1; i < n - 1; i++) {
      var v = flux[i]; if (v < piso || v < loc[i] * 1.9 + 0.35) continue;
      var ok = true; for (j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) if (flux[j] > v || (flux[j] === v && j < i)) { ok = false; break; }
      if (ok) cand.push(i);
    }
    var vmax = 0; for (i = 0; i < cand.length; i++) vmax = Math.max(vmax, flux[cand[i]]);
    for (i = 0; i < cand.length; i++) {
      if (cand[i] - last < minGap) continue; last = cand[i];
      out.push(afinar(mono, sr, (cand[i] * HOP + NFFT * 0.35) / sr)); fuerza.push(r2(Math.min(1, flux[cand[i]] / (vmax || 1))));
    }
    return { t: out, f: fuerza };
  }
  /** Busca, cerca del instante dado, dónde empieza de verdad el golpe (la envolvente supera un 30 % de su máximo local). */
  function afinar(mono, sr, t0) {
    var a = Math.max(0, Math.round((t0 - 0.06) * sr)), b = Math.min(mono.length - 1, Math.round((t0 + 0.03) * sr)), seg = Math.round(0.002 * sr), i, j, mx = 0, env = [];
    for (i = a; i + seg <= b; i += seg) { var s = 0; for (j = 0; j < seg; j++) s += mono[i + j] * mono[i + j]; var e = Math.sqrt(s / seg); env.push(e); if (e > mx) mx = e; }
    if (mx <= 1e-6) return r3(t0);
    var umbral = 0.3 * mx;
    for (i = 0; i < env.length; i++) if (env[i] >= umbral) return r3((a + i * seg) / sr);
    return r3(t0);
  }

  /** Tempo por autocorrelación de la envolvente de ataques + peine de múltiplos del pulso. */
  function tempo(flux, fr) {
    var n = flux.length, dur = n / fr;
    if (n < fr * 3) return { bpm: null, confianza: 0, fiable: false, aviso: "El audio es demasiado corto (menos de 3 s) para estimar el tempo." };
    var loc = mediaMovil(flux, Math.round(0.2 * fr)), o = new Float64Array(n), i, e0 = 0;
    for (i = 0; i < n; i++) { o[i] = Math.max(0, flux[i] - loc[i]); e0 += o[i] * o[i]; }
    if (e0 < 1e-6) return { bpm: null, confianza: 0, fiable: false, aviso: "No hay ataques que medir (silencio o sonido continuo): no se puede estimar un tempo." };
    var maxLag = Math.min(n - 2, Math.round(Math.min(dur / 2.2, 4.5) * fr)), r = new Float64Array(maxLag + 2), l;
    for (l = 1; l <= maxLag + 1 && l < n; l++) { var s = 0; for (i = 0; i + l < n; i++) s += o[i] * o[i + l]; r[l] = (s / (n - l)) / (e0 / n); }
    var at = function (x) { var a = Math.floor(x), f = x - a; if (a < 1 || a + 1 >= r.length) return 0; return r[a] * (1 - f) + r[a + 1] * f; };
    var best = null, scores = [], bpm;
    for (bpm = 55; bpm <= 200; bpm += 0.1) {
      var lag = 60 / bpm * fr, s2 = 0, cnt = 0;
      for (var k = 1; k <= 3; k++) { if (lag * k > maxLag) break; s2 += Math.max(0, Math.min(1, at(lag * k))); cnt++; }
      if (!cnt) continue;
      var raw = s2 / cnt, prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 110) / 1.0, 2));
      scores.push([bpm, raw, raw * prior]);
    }
    for (i = 0; i < scores.length; i++) if (!best || scores[i][2] > best[2]) best = scores[i];
    if (!best) return { bpm: null, confianza: 0, fiable: false, aviso: "No pude estimar el tempo." };
    var conf = Math.max(0, Math.min(1, (best[1] - 0.08) / 0.5)), res = { bpm: r1(best[0]), confianza: r2(conf), fiable: conf >= 0.5 };
    if (conf < 0.25) res.aviso = "No se detecta un pulso claro: el número de bpm es una estimación muy débil, no lo uses para montar a compás.";
    else if (conf < 0.5) res.aviso = "El ritmo no es estable (o hay poco pulso): el tempo es una estimación débil; revisa los golpes antes de confiar en el compás.";
    res._T = 60 / best[0];
    return res;
  }
  /** Fase del pulso: el desfase (s) que mejor alinea una rejilla de periodo T con los golpes. */
  function fasePulso(golpesT, T, dur) {
    if (!golpesT.length || !T) return 0;
    var best = 0, bs = -1, steps = 40, ph;
    for (var p = 0; p < steps; p++) {
      ph = T * p / steps; var s = 0;
      for (var g = 0; g < golpesT.length; g++) { var d = ((golpesT[g] - ph) % T + T) % T; d = Math.min(d, T - d); s += Math.max(0, 1 - d / 0.06); }
      if (s > bs) { bs = s; best = ph; }
    }
    // afina con el promedio circular de los golpes cercanos a esa fase
    var acc = 0, c = 0; for (var q = 0; q < golpesT.length; q++) { var d2 = ((golpesT[q] - best + T / 2) % T + T) % T - T / 2; if (Math.abs(d2) < 0.06) { acc += d2; c++; } }
    return r3(((best + (c ? acc / c : 0)) % T + T) % T);
  }

  function secciones(en, br, dur) {
    var n = en.length; if (!n) return [];
    var lo = percentil(en, 0.1), hi = percentil(en, 0.9), rango = hi - lo, lab = [], i;
    var suave = new Float64Array(n); for (i = 0; i < n; i++) { var tri = [en[Math.max(0, i - 1)], en[i], en[Math.min(n - 1, i + 1)]].sort(function (p, q) { return p - q; }); suave[i] = tri[1]; }
    for (i = 0; i < n; i++) lab.push(rango < 4 ? "medio" : suave[i] < lo + rango / 3 ? "bajo" : suave[i] > lo + 2 * rango / 3 ? "alto" : "medio");
    // tramos y fusión de los que duran menos de 2 s
    var seg = []; for (i = 0; i < n; i++) { if (seg.length && seg[seg.length - 1].l === lab[i]) seg[seg.length - 1].b = i + 1; else seg.push({ a: i, b: i + 1, l: lab[i] }); }
    var minB = 4, cambio = true;
    while (cambio && seg.length > 1) {
      cambio = false;
      for (i = 0; i < seg.length; i++) if (seg[i].b - seg[i].a < minB) {
        var prev = seg[i - 1], next = seg[i + 1], into = prev && next ? ((prev.b - prev.a) >= (next.b - next.a) ? prev : next) : (prev || next);
        if (!into) continue; into.a = Math.min(into.a, seg[i].a); into.b = Math.max(into.b, seg[i].b); seg.splice(i, 1); cambio = true; break;
      }
      for (i = 1; i < seg.length; i++) if (seg[i].l === seg[i - 1].l) { seg[i - 1].b = seg[i].b; seg.splice(i, 1); cambio = true; break; }
    }
    // el brillo parte un tramo si cambia con firmeza (±40 %) durante 2 s o más
    var out = [], tmed = function (a, b) { var s = 0, c = 0; for (var k = a; k < b; k++) if (br[k] > 0) { s += br[k]; c++; } return c ? s / c : 0; };
    seg.forEach(function (sg) {
      var cut = sg.a, k, base = tmed(sg.a, Math.min(sg.b, sg.a + 4)), startBase = sg.a;
      for (k = sg.a + 4; k + 4 <= sg.b; k++) {
        var cur = tmed(k, k + 4);
        if (base > 0 && cur > 0 && (cur / base > 1.4 || cur / base < 0.7) && (sg.b - k) >= 4) { out.push({ a: cut, b: k, l: sg.l, br: base }); cut = k; base = cur; startBase = k; }
      }
      out.push({ a: cut, b: sg.b, l: sg.l, br: tmed(cut, sg.b) }); void startBase;
    });
    return out.map(function (s, idx) {
      var p = out[idx - 1], c;
      if (!p) c = "inicio";
      else if (p.l !== s.l) c = (s.l === "alto" || (s.l === "medio" && p.l === "bajo")) ? "sube la energía" : "baja la energía";
      else c = s.br > p.br ? "más brillante" : "más oscuro";
      return { de: r2(s.a * 0.5), a: r2(Math.min(dur, s.b * 0.5)), etiqueta: s.l, cambio: c };
    });
  }

  /**
   * canales: Float32Array[] a `sr` Hz. Devuelve la medida completa (ver el contrato en skills/sonido.md).
   */
  PO.medir = function (canales, sr, info) {
    var n = canales[0].length, dur = n / sr, mono = new Float32Array(n), c, i, pico = 0;
    for (i = 0; i < n; i++) { var s = 0; for (c = 0; c < canales.length; c++) { var v = canales[c][i]; s += v; if (Math.abs(v) > pico) pico = Math.abs(v); } mono[i] = s / canales.length; }
    var lufs = integrado(canales, sr);
    // energía y brillo por medio segundo
    var blk = Math.round(0.5 * sr), nb = Math.max(1, Math.ceil(n / blk)), energia = [], k;
    for (k = 0; k < nb; k++) { var a = k * blk, b = Math.min(n, a + blk), ss = 0; for (i = a; i < b; i++) ss += mono[i] * mono[i]; energia.push(r1(db(Math.sqrt(ss / Math.max(1, b - a))))); }
    var esp = espectro(mono, sr), brillo = [], perBlk = blk / HOP;
    for (k = 0; k < nb; k++) { var t0 = Math.round(k * perBlk), t1 = Math.min(esp.frames, Math.round((k + 1) * perBlk)), sm = 0, sf = 0; for (var t = t0; t < t1; t++) { sm += esp.sumM[t]; sf += esp.sumFM[t]; } brillo.push(sm > 1e-6 && energia[k] > -70 ? Math.round(sf / sm) : 0); }
    // silencios: ventanas de 50 ms por debajo de −50 dBFS durante 0,3 s o más
    var w50 = Math.round(0.05 * sr), nw = Math.floor(n / w50), sil = [], ini = -1;
    for (k = 0; k <= nw; k++) {
      var quiet = false;
      if (k < nw) { var s5 = 0; for (i = k * w50; i < (k + 1) * w50; i++) s5 += mono[i] * mono[i]; quiet = db(Math.sqrt(s5 / w50)) < -50; }
      if (quiet && ini < 0) ini = k; else if (!quiet && ini >= 0) { if ((k - ini) * 0.05 >= 0.3) sil.push({ de: r2(ini * 0.05), a: r2(k * 0.05) }); ini = -1; }
    }
    var tem = tempo(esp.flux, esp.fr), gl = golpes(esp.flux, esp.fr, mono, sr), pulso = tem._T; delete tem._T;
    if (tem.bpm && pulso) tem.fase = fasePulso(gl.t, pulso, dur);
    var out = {
      duracion: r2(dur), canales: info && info.canales || canales.length, frecuencia: info && info.frecuencia || null, frecuenciaAnalisis: sr,
      volumen: { integrado: lufs === null ? null : r1(lufs), unidad: "LUFS aproximado", pico: r1(db(pico)), picoUnidad: "dBFS de muestra" },
      silencios: sil, energia: energia, brillo: brillo, tempo: tem, golpes: gl.t, golpesFuerza: gl.f, secciones: secciones(energia, brillo, dur),
    };
    return out;
  };

  // ---------------------------------------------------------------- navegador: decodificar, imagen, planos, mezcla
  function ctxOff(canales, n, sr) { return new OfflineAudioContext(canales, n, sr); }
  async function decodificar(file, sr, maxSeg) {
    var ab = await file.arrayBuffer(), buf;
    try { buf = await ctxOff(2, 1, sr).decodeAudioData(ab); }
    catch (e) { throw new Error("No pude leer el audio de «" + file.name + "»: el formato no es compatible, el archivo está dañado o el video no trae sonido. Prueba con WAV, MP3, M4A u OGG."); }
    if (maxSeg && buf.duration > maxSeg) throw new Error("El audio dura " + Math.round(buf.duration) + " s y el máximo es " + maxSeg + " s (" + Math.round(maxSeg / 60) + " min): recórtalo antes de analizarlo.");
    return buf;
  }
  function canalesDe(buf) { var o = []; for (var c = 0; c < buf.numberOfChannels; c++) o.push(buf.getChannelData(c)); return o; }
  function b64(bytes) { var s = "", CH = 0x8000; for (var i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH)); return btoa(s); }

  function colorEsp(v) { // v 0..1 → oscuro, azul, magenta, naranja, amarillo
    var stops = [[0, 0, 8], [30, 10, 90], [140, 20, 130], [240, 100, 40], [255, 235, 140]], x = Math.max(0, Math.min(1, v)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i, a = stops[i], b = stops[i + 1];
    return [Math.round(a[0] + (b[0] - a[0]) * f), Math.round(a[1] + (b[1] - a[1]) * f), Math.round(a[2] + (b[2] - a[2]) * f)];
  }
  function reglaPaso(dur, ancho) { var pasos = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300]; for (var i = 0; i < pasos.length; i++) if (dur / pasos[i] <= ancho / 70) return pasos[i]; return 300; }
  function dibujar(canales, sr, med, o) {
    var W = o.ancho || 1600, Hreg = 26, Hond = 190, Hesp = 420, Hsec = 34, H = Hreg + Hond + Hesp + Hsec, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    var g = cv.getContext("2d"), n = canales[0].length, dur = n / sr, i, x, y;
    g.fillStyle = "#0b0d14"; g.fillRect(0, 0, W, H);
    // forma de onda (mínimo y máximo por columna)
    var mid = Hreg + Hond / 2; g.fillStyle = "#6fc3ff";
    for (x = 0; x < W; x++) {
      var a = Math.floor(x / W * n), b = Math.max(a + 1, Math.floor((x + 1) / W * n)), mn = 1, mx = -1;
      for (i = a; i < b; i += Math.max(1, Math.floor((b - a) / 64))) { var v = 0; for (var c = 0; c < canales.length; c++) v += canales[c][i]; v /= canales.length; if (v < mn) mn = v; if (v > mx) mx = v; }
      if (mx < mn) { mn = 0; mx = 0; }
      g.fillRect(x, mid - mx * (Hond / 2 - 2), 1, Math.max(1, (mx - mn) * (Hond / 2 - 2)));
    }
    // espectrograma con frecuencia logarítmica
    var N = 2048, w = hann(N), re = new Float64Array(N), im = new Float64Array(N), top = Hreg + Hond, fmin = 40, fmax = Math.min(sr / 2, 11000), img = g.createImageData(W, Hesp), mono = new Float32Array(n);
    for (i = 0; i < n; i++) { var s = 0; for (var cc = 0; cc < canales.length; cc++) s += canales[cc][i]; mono[i] = s / canales.length; }
    for (x = 0; x < W; x++) {
      var ctr = Math.round((x + 0.5) / W * n), st = ctr - N / 2;
      for (i = 0; i < N; i++) { var idx = st + i; re[i] = idx >= 0 && idx < n ? mono[idx] * w[i] : 0; im[i] = 0; }
      PO.fft(re, im);
      for (y = 0; y < Hesp; y++) {
        var f = fmin * Math.pow(fmax / fmin, 1 - y / (Hesp - 1)), bin = f * N / sr, b0 = Math.floor(bin), fr = bin - b0;
        var m0 = Math.sqrt(re[b0] * re[b0] + im[b0] * im[b0]), m1 = Math.sqrt(re[b0 + 1] * re[b0 + 1] + im[b0 + 1] * im[b0 + 1]), m = (m0 * (1 - fr) + m1 * fr) * 4 / N, d = db(m);
        var col = colorEsp((d + 90) / 80), p = (y * W + x) * 4; img.data[p] = col[0]; img.data[p + 1] = col[1]; img.data[p + 2] = col[2]; img.data[p + 3] = 255;
      }
    }
    g.putImageData(img, 0, top);
    // marcas de frecuencia
    g.font = "11px sans-serif"; g.fillStyle = "rgba(255,255,255,.75)"; g.textBaseline = "middle";
    [100, 200, 500, 1000, 2000, 5000, 10000].forEach(function (f) { if (f > fmax) return; var yy = top + (1 - Math.log(f / fmin) / Math.log(fmax / fmin)) * (Hesp - 1); g.fillRect(0, yy, 6, 1); g.fillText(f >= 1000 ? (f / 1000) + " kHz" : f + " Hz", 9, yy); });
    // golpes (marcas en la forma de onda) y secciones (franja inferior)
    g.strokeStyle = "rgba(255,230,90,.85)"; g.lineWidth = 1;
    (med.golpes || []).forEach(function (t, k) { var xx = Math.round(t / dur * W) + 0.5, fz = (med.golpesFuerza && med.golpesFuerza[k]) || 0.5; g.beginPath(); g.moveTo(xx, Hreg); g.lineTo(xx, Hreg + 8 + fz * 40); g.stroke(); });
    var colSec = { bajo: "#2b6a4a", medio: "#8a6d1f", alto: "#a33a3a" };
    (med.secciones || []).forEach(function (s) {
      var x0 = Math.round(s.de / dur * W), x1 = Math.round(s.a / dur * W), yy = Hreg + Hond + Hesp;
      g.fillStyle = colSec[s.etiqueta] || "#444"; g.fillRect(x0, yy, Math.max(1, x1 - x0 - 1), Hsec);
      g.fillStyle = "#fff"; g.font = "12px sans-serif"; g.textBaseline = "middle"; if (x1 - x0 > 50) g.fillText(s.etiqueta, x0 + 6, yy + Hsec / 2);
      g.strokeStyle = "rgba(255,255,255,.55)"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(x0 + 0.5, Hreg); g.lineTo(x0 + 0.5, yy); g.stroke(); g.setLineDash([]);
    });
    // regla de tiempo
    g.fillStyle = "#151925"; g.fillRect(0, 0, W, Hreg); g.fillStyle = "#cfd6e6"; g.font = "11px sans-serif"; g.textBaseline = "middle"; g.strokeStyle = "#cfd6e6";
    var paso = reglaPaso(dur, W);
    for (var t = 0; t <= dur + 1e-6; t += paso) { var xx2 = Math.round(t / dur * W) + 0.5; g.beginPath(); g.moveTo(xx2, Hreg - 8); g.lineTo(xx2, Hreg); g.stroke(); var lab = t >= 60 ? Math.floor(t / 60) + ":" + ("0" + Math.round(t % 60)).slice(-2) : (Math.round(t * 10) / 10) + " s"; g.fillText(lab, Math.min(W - 40, xx2 + 3), 11); }
    return cv.toDataURL("image/png").replace(/^data:image\/png;base64,/, "");
  }

  async function planos(file, sens, maxSeg) {
    var url = URL.createObjectURL(file), v = document.createElement("video"); v.muted = true; v.preload = "auto"; v.src = url;
    await new Promise(function (ok, no) { v.onloadeddata = ok; v.onerror = function () { no(new Error("No pude abrir «" + file.name + "» como video: Chrome no reconoce su formato o el archivo está dañado.")); }; });
    if (!v.videoWidth) throw new Error("«" + file.name + "» no trae imagen: no es un video (para un audio usa «medir»).");
    var dur = v.duration;
    if (!isFinite(dur) || dur <= 0) throw new Error("No pude saber cuánto dura el video.");
    if (maxSeg && dur > maxSeg) throw new Error("El video dura " + Math.round(dur) + " s y el máximo es " + maxSeg + " s: recórtalo antes de analizarlo.");
    var W = 64, H = Math.max(16, Math.round(64 * (v.videoHeight || 36) / (v.videoWidth || 64))), cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    var g = cv.getContext("2d", { willReadFrequently: true });
    var seek = function (t) { return new Promise(function (ok) { var done = function () { v.removeEventListener("seeked", done); ok(); }; v.addEventListener("seeked", done); v.currentTime = Math.min(Math.max(0, t), Math.max(0, dur - 0.001)); }); };
    var grab = async function (t) { await seek(t); g.drawImage(v, 0, 0, W, H); return g.getImageData(0, 0, W, H).data; };
    var dif = function (a, b) { var s = 0; for (var i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return s / (a.length / 4 * 3 * 255); };
    var step = Math.max(0.1, dur / 1500), ts = [], i; for (var t = 0; t < dur; t += step) ts.push(t);
    var frames = [], d = [];
    for (i = 0; i < ts.length; i++) { frames.push(new Uint8ClampedArray(await grab(ts[i]))); if (i) d.push(dif(frames[i - 1], frames[i])); }
    var thr = 0.25 - 0.2 * Math.max(0, Math.min(1, sens)), cuts = [];
    for (i = 0; i < d.length; i++) {
      var l = d[i - 1] || 0, r = d[i + 1] || 0;
      if (d[i] >= thr && d[i] >= 1.8 * Math.max(l, r)) {
        // afina el instante con 4 bisecciones entre las dos muestras
        var lo = ts[i], hi = ts[i + 1], A = frames[i], half = d[i] / 2;
        for (var q = 0; q < 4; q++) { var mid = (lo + hi) / 2, fm = await grab(mid); if (dif(A, fm) >= half) hi = mid; else lo = mid; }
        cuts.push(Math.round(hi * 100) / 100);
      }
    }
    URL.revokeObjectURL(url);
    var out = [], prev = 0; cuts.forEach(function (c) { out.push({ de: r2(prev), a: r2(c), dur: r2(c - prev) }); prev = c; });
    out.push({ de: r2(prev), a: r2(dur), dur: r2(dur - prev) });
    return { duracion: r2(dur), muestreo: r2(step), planos: out };
  }

  async function mezclar(files, arg, maxSeg) {
    var SR = 48000, items = arg.items, total = 0, bufs = [], i;
    for (i = 0; i < items.length; i++) {
      var f = files[i], buf; try { buf = await ctxOff(2, 1, SR).decodeAudioData(await f.arrayBuffer()); } catch (e) { throw new Error("No pude leer el efecto «" + f.name + "»: formato no compatible o archivo dañado."); }
      if (buf.duration > 60) throw new Error("El efecto «" + f.name + "» dura " + Math.round(buf.duration) + " s: los efectos deben durar 60 s o menos.");
      bufs.push(buf); total = Math.max(total, items[i].en + buf.duration);
    }
    if (total + 0.05 > maxSeg) throw new Error("La pista de efectos duraría " + Math.round(total) + " s y el máximo es " + maxSeg + " s.");
    var n = Math.ceil((total + 0.05) * SR), L = new Float32Array(n), R = new Float32Array(n), entradas = [];
    for (i = 0; i < items.length; i++) {
      var b = bufs[i], l = b.getChannelData(0), r = b.numberOfChannels > 1 ? b.getChannelData(1) : l, o = Math.round(items[i].en * SR), gn = items[i].ganancia;
      for (var j = 0; j < b.length && o + j < n; j++) { L[o + j] += l[j] * gn; R[o + j] += r[j] * gn; }
      entradas.push({ dur: r3(b.duration) });
    }
    var pk = 0; for (i = 0; i < n; i++) { pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); }
    var esc = pk > 0.98 ? 0.98 / pk : 1, pcm = new Int16Array(n * 2);
    for (i = 0; i < n; i++) { pcm[i * 2] = Math.round(Math.max(-1, Math.min(1, L[i] * esc)) * 32767); pcm[i * 2 + 1] = Math.round(Math.max(-1, Math.min(1, R[i] * esc)) * 32767); }
    return { pcm: b64(new Uint8Array(pcm.buffer)), rate: SR, frames: n, duracion: r3(n / SR), entradas: entradas, escala: r3(esc) };
  }

  PO.pcmEstereo16 = function (l, r) {
    r = r || l; var pcm = new Int16Array(l.length * 2);
    for (var i = 0; i < l.length; i++) { pcm[i * 2] = Math.round(Math.max(-1, Math.min(1, l[i])) * 32767); pcm[i * 2 + 1] = Math.round(Math.max(-1, Math.min(1, r[i])) * 32767); }
    return new Uint8Array(pcm.buffer);
  };
  /** Punto de entrada desde el host. Siempre devuelve {ok} o {error}: nada se lanza hacia puppeteer. */
  PO.run = async function (accion, arg) {
    try {
      var input = document.getElementById("f"), files = input ? Array.prototype.slice.call(input.files) : [];
      if (!files.length) throw new Error("No llegó ningún archivo a la página de análisis.");
      if (accion === "planos") return { ok: await planos(files[0], arg.sens, arg.maxSeg) };
      if (accion === "mezclar") return { ok: await mezclar(files, arg, arg.maxSeg) };
      var buf = await decodificar(files[0], accion === "extraer" ? 48000 : RATE, arg.maxSeg);
      if (accion === "extraer") return { ok: { pcm: b64(PO.pcmEstereo16(buf.getChannelData(0), buf.numberOfChannels > 1 ? buf.getChannelData(1) : undefined)), rate: buf.sampleRate } };
      var can = canalesDe(buf);
      var med = PO.medir(can, buf.sampleRate, { canales: buf.numberOfChannels, frecuencia: arg.frecuencia || null });
      if (accion === "medir") return { ok: med };
      if (accion === "imagen") return { ok: { png: dibujar(can, buf.sampleRate, med, arg), medida: { duracion: med.duracion } } };
      throw new Error("Acción desconocida: " + accion);
    } catch (e) { return { error: String(e && e.message || e) }; }
  };

  root.PraderaOido = PO;
  if (typeof module !== "undefined" && module.exports) module.exports = PO;
})(typeof window !== "undefined" ? window : globalThis);
