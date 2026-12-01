/*
 * Pradera · audio por código (lo inyecta src/runner/video.ts junto al motor de render; no lo incluyas en tu escena).
 *
 * Todo el sonido se arma DENTRO de la página, sin red, sin disco y sin ffmpeg:
 *   - PraderaAudio.music(spec, segundos)  música chiptune de 8 bits generada por semilla y ánimo ("tranquilo", "alegre", "tenso", "epico").
 *   - PraderaAudio.music({genero})        además del chiptune: "lofi", "corporativo" y "percusion-anuncio" (síntesis propia, sin muestras).
 *   - PraderaAudio.sfx(tipo)              efectos: PA.SFX_TYPES (whoosh, pop, tick, rise, hit, type, thud, swipe, marker, ding, ka-ching, beep-cuenta, shimmer).
 *   - PraderaAudio.mix(spec)              mezcla voz + música + efectos sobre un OfflineAudioContext (48 kHz estéreo), con fundidos,
 *                                         "ducking" (la música baja mientras hay voz) y un limitador para que nada sature.
 *
 * DETERMINISTA: las muestras de la música y de los efectos se calculan con aritmética pura y un generador con semilla
 * (nada de Math.random ni relojes): la misma semilla da exactamente las mismas muestras.
 */
(function () {
  "use strict";
  if (window.PraderaAudio) return;
  var PA = (window.PraderaAudio = {}), SR = (PA.SAMPLE_RATE = 48000), TAU = Math.PI * 2;
  PA.SFX_TYPES = ["whoosh", "pop", "tick", "rise", "hit", "type", "thud", "swipe", "marker", "ding", "ka-ching", "beep-cuenta", "shimmer"];
  PA.MOODS = ["tranquilo", "alegre", "tenso", "epico"];

  // ---------------------------------------------------------------- utilidades
  function fnvStr(s) { var h = 0x811c9dc5; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }
  function seedOf(v) { if (typeof v === "number" && isFinite(v)) return (Math.floor(v) >>> 0) || 1; if (v === undefined || v === null || v === "") return 1; var n = Number(v); return isFinite(n) ? (Math.floor(n) >>> 0) || 1 : fnvStr(v) || 1; }
  /** Generador con semilla (mulberry32): devuelve números en [0, 1). */
  function rng(seed) {
    var a = seedOf(seed);
    return function () { a = (a + 0x6d2b79f5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  PA.rng = rng;
  function fnvBytes(h, arr) { var b = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); for (var i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193); } return h; }
  /** Huella de un par de canales: sirve para comprobar que dos mezclas son idénticas muestra a muestra. */
  PA.hash = function (l, r) { var h = fnvBytes(0x811c9dc5, l); if (r) h = fnvBytes(h, r); return (h >>> 0).toString(16); };
  function midiHz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ---------------------------------------------------------------- efectos
  var FX = {
    /** Barrido de aire para cambios de escena: ruido por un filtro pasa-banda que sube y baja. */
    whoosh: function (R) {
      var n = Math.round(0.5 * SR), o = new Float32Array(n), lp = 0, bp = 0;
      for (var i = 0; i < n; i++) {
        var p = i / n, f = 350 + 3400 * Math.sin(Math.PI * Math.pow(p, 0.75)), k = 2 * Math.sin(Math.PI * f / SR);
        lp += k * bp; var hp = (R() * 2 - 1) - lp - 0.4 * bp; bp += k * hp;
        o[i] = bp * Math.pow(Math.sin(Math.PI * p), 1.5) * 0.55;
      }
      return o;
    },
    /** Burbuja corta para la aparición de una palabra o una línea. */
    pop: function () {
      var n = Math.round(0.11 * SR), o = new Float32Array(n), ph = 0;
      for (var i = 0; i < n; i++) {
        var p = i / n, f = 260 + 760 * Math.exp(-p * 5);
        ph += f / SR; o[i] = Math.sin(TAU * ph) * Math.min(1, i / 48) * Math.exp(-p * 6) * (1 - p) * 0.8;
      }
      return o;
    },
    /** Golpecito seco de contador. */
    tick: function (R) {
      var n = Math.round(0.035 * SR), o = new Float32Array(n), ph = 0;
      for (var i = 0; i < n; i++) {
        var p = i / n; ph += 2100 / SR;
        o[i] = ((ph % 1 < 0.5 ? 1 : -1) * 0.5 + (i < 90 ? (R() * 2 - 1) * 0.5 : 0)) * Math.min(1, i / 12) * Math.exp(-p * 7) * (1 - p) * 0.6;
      }
      return o;
    },
    /** Subida de tensión antes de un momento importante. */
    rise: function (R) {
      var n = Math.round(0.9 * SR), o = new Float32Array(n), ph = 0, lp = 0;
      for (var i = 0; i < n; i++) {
        var p = i / n, f = 200 * Math.pow(6, p); ph += f / SR;
        var x = (ph % 1 < 0.25 ? 1 : -1) * 0.5 * Math.pow(p, 1.4) + (R() * 2 - 1) * 0.35 * Math.pow(p, 3);
        lp += 0.35 * (x - lp);
        o[i] = lp * Math.min(1, (n - i) / 900) * 0.8;
      }
      return o;
    },
    /** Golpe grave para rematar. */
    hit: function (R) {
      var n = Math.round(0.6 * SR), o = new Float32Array(n), ph = 0, lp = 0;
      for (var i = 0; i < n; i++) {
        var p = i / n, f = 40 + 150 * Math.exp(-p * 9); ph += f / SR;
        lp += 0.25 * ((R() * 2 - 1) - lp);
        var x = Math.sin(TAU * ph) * Math.exp(-p * 5) + lp * 1.2 * Math.exp(-p * 28);
        o[i] = Math.tanh(x * 1.6) * Math.min(1, i / 24) * (1 - p) * 0.85;
      }
      return o;
    },
    /** Clic de tecla: golpe de ruido filtrado + un "toc" corto. */
    type: function (R) {
      var n = Math.round(0.05 * SR), o = new Float32Array(n), ph = 0, lp = 0, f = 1500 + R() * 300;
      for (var i = 0; i < n; i++) {
        var p = i / n; ph += f / SR; lp += 0.5 * ((R() * 2 - 1) - lp);
        o[i] = ((R() * 2 - 1 - lp) * 0.5 * Math.exp(-p * 18) + Math.sin(TAU * ph) * 0.4 * Math.exp(-p * 12)) * Math.min(1, i / 8) * (1 - p) * 0.8;
      }
      return o;
    },
    /** Golpe seco y grave de algo que cae o se sella. */
    thud: function () {
      var n = Math.round(0.28 * SR), o = new Float32Array(n), ph = 0;
      for (var i = 0; i < n; i++) {
        var p = i / n; ph += (48 + 70 * Math.exp(-p * 14)) / SR;
        o[i] = Math.tanh(Math.sin(TAU * ph) * 1.6) * Math.exp(-p * 7) * Math.min(1, i / 20) * (1 - p) * 0.9;
      }
      return o;
    },
    /** Chasquido de ruido agudo para pasar una tarjeta. */
    swipe: function (R) {
      var n = Math.round(0.2 * SR), o = new Float32Array(n), lp = 0;
      for (var i = 0; i < n; i++) {
        var p = i / n; lp += (0.25 + 0.5 * p) * ((R() * 2 - 1) - lp);
        o[i] = ((R() * 2 - 1) - lp) * Math.sin(Math.PI * Math.pow(p, 0.6)) * Math.exp(-p * 2.5) * 0.55;
      }
      return o;
    },
    /** Trazo de marcador: ruido pasa-banda que sube de volumen y se corta. */
    marker: function (R) {
      var n = Math.round(0.3 * SR), o = new Float32Array(n), lp = 0, bp = 0;
      for (var i = 0; i < n; i++) {
        var p = i / n, k = 2 * Math.sin(Math.PI * (1800 + 600 * Math.sin(p * 40)) / SR);
        lp += k * bp; var hp = (R() * 2 - 1) - lp - 0.5 * bp; bp += k * hp;
        o[i] = bp * Math.min(1, p * 8) * Math.min(1, (1 - p) * 8) * 0.5;
      }
      return o;
    },
    /** Campanita FM genérica de aviso (no imita ningún tono de marca). */
    ding: function () {
      var n = Math.round(0.7 * SR), o = new Float32Array(n), ph = 0, ph2 = 0;
      for (var i = 0; i < n; i++) {
        var p = i / n; ph2 += 1320 * 3.5 / SR; ph += 1320 / SR + Math.sin(TAU * ph2) * 0.0009 * Math.exp(-p * 9) * 6;
        o[i] = Math.sin(TAU * ph) * Math.exp(-p * 6) * Math.min(1, i / 30) * 0.6;
      }
      return o;
    },
    /** Caja registradora sintética: dos campanas y un tintineo. */
    "ka-ching": function (R) {
      var n = Math.round(0.8 * SR), o = new Float32Array(n), a = 0, b = 0, c = 0;
      for (var i = 0; i < n; i++) {
        var t = i / SR, g = t < 0.09 ? 0 : 1;
        a += 1760 / SR; b += 2349 / SR; c += 5200 / SR;
        var v = (t < 0.04 ? (R() * 2 - 1) * Math.exp(-t * 90) * 0.4 : 0)
          + Math.sin(TAU * a) * Math.exp(-t * 7) * 0.35 * Math.min(1, i / 20)
          + g * (Math.sin(TAU * b) * Math.exp(-(t - 0.09) * 6) * 0.35 + Math.sin(TAU * c) * Math.exp(-(t - 0.09) * 14) * 0.12);
        o[i] = v * Math.min(1, (n - i) / 800) * 0.8;
      }
      return o;
    },
    /** Pitido corto de cuenta regresiva. */
    "beep-cuenta": function () {
      var n = Math.round(0.14 * SR), o = new Float32Array(n), ph = 0;
      for (var i = 0; i < n; i++) { ph += 880 / SR; o[i] = Math.sin(TAU * ph) * Math.min(1, i / 60, (n - i) / 400) * 0.55; }
      return o;
    },
    /** Arpegio agudo y brillante que se apaga. */
    shimmer: function () {
      var n = Math.round(0.9 * SR), o = new Float32Array(n), notes = [1568, 1976, 2349, 2637, 3136];
      for (var k = 0; k < notes.length; k++) {
        var st = Math.round(k * 0.07 * SR), ph = 0;
        for (var i = st; i < n; i++) { var t = (i - st) / SR; ph += notes[k] / SR; o[i] += Math.sin(TAU * ph) * Math.exp(-t * 5.5) * Math.min(1, (i - st) / 40) * 0.17; }
      }
      for (var j = 0; j < n; j++) o[j] *= Math.min(1, (n - j) / 1200);
      return o;
    },
  };
  var fxCache = {};
  /** Muestras (mono, 48 kHz) de un efecto. Siempre las mismas para el mismo tipo. */
  PA.sfx = function (type) {
    if (!FX[type]) throw new Error('Efecto de sonido desconocido: "' + type + '". Los que hay: ' + PA.SFX_TYPES.join(", ") + ".");
    return fxCache[type] || (fxCache[type] = FX[type](rng(fnvStr("pradera-sfx-" + type))));
  };

  // ---------------------------------------------------------------- música chiptune
  var MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10];
  var MOODS = {
    //            tempo     escala         grados de la melodía           progresiones (grado de la raíz por compás)      timbres y densidad
    tranquilo: { bpm: 84,  scale: MAJOR, mel: [0, 1, 2, 4, 5],          prog: [[0, 5, 3, 4], [0, 3, 5, 4]], lead: "tri", duty: 0.5,  dens: 0.5,  tonics: [48, 50, 53, 55], drums: "suave" },
    alegre:    { bpm: 126, scale: MAJOR, mel: [0, 1, 2, 3, 4, 5, 6],    prog: [[0, 4, 5, 3], [0, 3, 4, 4]], lead: "sq",  duty: 0.5,  dens: 0.8,  tonics: [48, 50, 52, 55], drums: "pop" },
    tenso:     { bpm: 108, scale: MINOR, mel: [0, 1, 2, 3, 4, 5, 6],    prog: [[0, 5, 3, 4], [0, 0, 5, 6]], lead: "sq",  duty: 0.25, dens: 0.6,  tonics: [45, 47, 50, 52], drums: "pulso" },
    epico:     { bpm: 96,  scale: MINOR, mel: [0, 1, 2, 3, 4, 5, 6],    prog: [[0, 5, 2, 6], [0, 3, 5, 4]], lead: "sq",  duty: 0.5,  dens: 0.65, tonics: [45, 48, 50, 52], drums: "marcha" },
  };
  var MOOD_ALIAS = { calmo: "tranquilo", calma: "tranquilo", relajado: "tranquilo", feliz: "alegre", animado: "alegre", tension: "tenso", "tensión": "tenso", suspenso: "tenso", "épico": "epico", epica: "epico", "épica": "epico" };
  function moodOf(m) { m = String(m || "").trim().toLowerCase(); m = MOOD_ALIAS[m] || m; return MOODS[m] ? m : "tranquilo"; }
  PA.mood = moodOf;

  /** Suma una nota de onda cuadrada, triangular o de sierra a los dos canales. */
  function tone(L, Rr, t0, dur, hz, wave, duty, vol, pan, decay) {
    var a = Math.round(t0 * SR), n = Math.round(dur * SR), end = Math.min(L.length, a + n), ph = 0, inc = hz / SR;
    var gl = vol * Math.min(1, 1 - pan), gr = vol * Math.min(1, 1 + pan), att = 96, rel = Math.min(720, n >> 2);
    for (var i = Math.max(0, a); i < end; i++) {
      var k = i - a; ph += inc; var x = ph - Math.floor(ph), v;
      if (wave === "tri") v = Math.round((4 * Math.abs(x - 0.5) - 1) * 7.5) / 7.5;      // triangular en 16 escalones, como la consola
      else if (wave === "saw") v = 2 * x - 1;
      else v = x < duty ? 1 : -1;
      var e = (k < att ? k / att : 1) * (n - k < rel ? (n - k) / rel : 1) * (decay ? Math.exp(-k / SR * decay) * 0.75 + 0.25 : 1);
      v *= e; L[i] += v * gl; Rr[i] += v * gr;
    }
  }
  /** Ruido "de consola" (muestra retenida a `rate` Hz) con caída exponencial: cajas, platillos y redobles. */
  function noiseHit(L, Rr, R, t0, dur, rate, vol, pan, decay) {
    var a = Math.round(t0 * SR), n = Math.round(dur * SR), end = Math.min(L.length, a + n), held = 0, acc = 1, step = rate / SR;
    var gl = vol * Math.min(1, 1 - pan), gr = vol * Math.min(1, 1 + pan);
    for (var i = Math.max(0, a); i < end; i++) {
      acc += step; if (acc >= 1) { acc -= 1; held = R() * 2 - 1; }
      var k = i - a, v = held * Math.exp(-k / SR * decay) * (k < 24 ? k / 24 : 1);
      L[i] += v * gl; Rr[i] += v * gr;
    }
  }
  function kick(L, Rr, t0, vol) {
    var a = Math.round(t0 * SR), n = Math.round(0.16 * SR), end = Math.min(L.length, a + n), ph = 0;
    for (var i = Math.max(0, a); i < end; i++) {
      var k = i - a, p = k / n; ph += (45 + 120 * Math.exp(-p * 9)) / SR;
      var v = Math.sin(TAU * ph) * Math.exp(-p * 4.5) * (1 - p) * vol * (k < 24 ? k / 24 : 1);
      L[i] += v; Rr[i] += v;
    }
  }

  /**
   * Música chiptune determinista. spec = { mood?, seed? | semilla?, bpm? | tempo?, key? (0–11, semitonos sobre do) }.
   * Devuelve { l, r, bpm, tonic, mood, seed, bars } con las muestras a 48 kHz y pico normalizado a 0,6.
   */
  PA.music = function (spec, seconds) {
    spec = spec || {};
    var gen = PA.genero(spec.genero || spec.genre);
    if (gen && gen !== "chiptune") return GENEROS[gen](spec, seconds);
    var mood = moodOf(spec.mood || spec.animo || spec["ánimo"]), M = MOODS[mood], seed = seedOf(spec.seed !== undefined ? spec.seed : spec.semilla);
    var R = rng(seed ^ fnvStr(mood)), RD = rng((seed ^ 0x9e3779b9) >>> 0);
    var bpm = clamp(Number(spec.bpm || spec.tempo) || Math.round(M.bpm * (0.94 + R() * 0.12)), 50, 200);
    var keyRaw = spec.key !== undefined ? spec.key : spec.tono, keyIn = keyRaw === undefined || keyRaw === null || keyRaw === "" ? NaN : Number(keyRaw);
    var tonicPick = M.tonics[Math.floor(R() * M.tonics.length)];      // siempre consume un número: fijar el tono no cambia el resto de la canción
    var tonic = isFinite(keyIn) ? 48 + (((Math.round(keyIn) % 12) + 12) % 12) : tonicPick;
    var n = Math.max(1, Math.ceil(seconds * SR)), L = new Float32Array(n), Rr = new Float32Array(n);
    var step = 60 / bpm / 4, bar = step * 16, bars = Math.max(1, Math.ceil(seconds / bar));
    var deg = function (d) { return M.scale[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7); };
    var snap = function (d) {            // lleva un grado al más cercano que la melodía de este ánimo puede usar
      for (var k = 0; k < 4; k++) { if (M.mel.indexOf((((d - k) % 7) + 7) % 7) >= 0) return d - k; if (M.mel.indexOf((((d + k) % 7) + 7) % 7) >= 0) return d + k; }
      return d;
    };
    var progA = M.prog[Math.floor(R() * M.prog.length)], progB = M.prog[(M.prog.indexOf(progA) + 1) % M.prog.length];
    var rootAt = function (b) { var sec = Math.floor(b / 4) % 4; return (sec === 2 ? progB : progA)[b % 4]; };

    // Frases de 4 compases: A y B. La canción las ordena A A B A.
    function phrase() {
      var notes = [], prev = 2 + Math.floor(R() * 3);
      for (var b = 0; b < 4; b++) {
        var root = progA[b], starts = [];
        for (var s = 0; s < 16; s += 2) if (s === 0 || R() < M.dens * (s % 4 === 0 ? 1.1 : 0.7)) starts.push(s);
        if (mood === "alegre") for (var q = 1; q < 16; q += 2) if (R() < 0.12) starts.push(q);
        starts.sort(function (x, y) { return x - y; });
        for (var j = 0; j < starts.length; j++) {
          var st = starts[j], d;
          if (st % 4 === 0) {            // en el pulso: una nota del acorde, la más cercana a la anterior
            var best = null;
            for (var o = -7; o <= 7; o += 7) [0, 2, 4].forEach(function (c) { var cand = root + c + o; if (cand < -1 || cand > 11) return; if (best === null || Math.abs(cand - prev) < Math.abs(best - prev) || (Math.abs(cand - prev) === Math.abs(best - prev) && R() < 0.5)) best = cand; });
            d = best === null ? root : best;
            if (d === prev && R() < 0.5) d += R() < 0.5 ? 2 : -2;
          } else d = prev + (R() < 0.5 ? 1 : -1) * (R() < 0.8 ? 1 : 2);     // fuera del pulso: paso vecino
          d = snap(clamp(d, -1, 11));
          var len = Math.min(j + 1 < starts.length ? starts[j + 1] - st : 16 - st, 4 + (R() < 0.3 ? 4 : 0));
          notes.push({ s: b * 16 + st, len: len, d: d }); prev = d;
        }
      }
      var lastBar = notes.filter(function (x) { return x.s >= 48; });
      if (lastBar.length) { var fin = lastBar[lastBar.length - 1]; fin.d = snap(fin.d >= 6 ? 7 : fin.d >= 3 ? 4 : 0); fin.len = Math.max(fin.len, Math.min(6, 64 - fin.s)); }
      return notes;
    }
    var A = phrase(), B = phrase();
    var leadVol = mood === "tranquilo" ? 0.3 : 0.2, withIntro = bars >= 6;

    for (var b = 0; b < bars; b++) {
      var t0 = b * bar, root = rootAt(b), sec = Math.floor(b / 4) % 4, ph = sec === 2 ? B : A, inBar = b % 4;
      var chord = [root, root + 2, root + 4];
      // bajo (triangular)
      var bassSteps = mood === "tranquilo" ? [[0, 7], [8, 7]] : mood === "alegre" ? [[0, 2], [2, 2], [4, 2], [6, 2], [8, 2], [10, 2], [12, 2], [14, 2]] : mood === "tenso" ? [[0, 2], [2, 2], [4, 2], [6, 2], [8, 2], [10, 2], [12, 2], [14, 2]] : [[0, 3], [3, 3], [6, 2], [8, 3], [11, 3], [14, 2]];
      for (var i = 0; i < bassSteps.length; i++) {
        var bs = bassSteps[i], up = mood === "alegre" && i % 2 === 1 ? 12 : mood === "epico" && i === 5 ? 7 : 0;
        tone(L, Rr, t0 + bs[0] * step, bs[1] * step * (mood === "tenso" ? 0.6 : 0.92), midiHz(tonic - 12 + deg(root) + up), "tri", 0.5, 0.42, 0, 0);
      }
      // arpegio (pulso fino, alternando lados)
      var arpEvery = mood === "alegre" ? 1 : 2, arpVol = mood === "tranquilo" ? 0.085 : 0.075;
      for (var s = 0; s < 16; s += arpEvery) {
        var idx = s / arpEvery, c = mood === "tenso" ? chord[idx % 2 ? 2 : 0] : mood === "alegre" ? chord[[0, 1, 2, 1][idx % 4]] + (idx % 8 >= 4 ? 7 : 0) : chord[idx % 3] + (mood === "epico" && idx % 4 === 3 ? 7 : 0);
        tone(L, Rr, t0 + s * step, arpEvery * step * (mood === "tenso" ? 0.45 : 0.8), midiHz(tonic + 12 + deg(c)), "sq", 0.125, arpVol, idx % 2 ? 0.45 : -0.45, 6);
      }
      // melodía
      if (!withIntro || b >= 1) for (var m = 0; m < ph.length; m++) {
        var nt = ph[m]; if (Math.floor(nt.s / 16) !== inBar) continue;
        var shift = rootAt(b) - progA[inBar];       // en la sección B la frase se traslada con la armonía
        var hz = midiHz(tonic + 12 + deg(snap(nt.d + (sec === 2 ? shift : 0))));
        tone(L, Rr, t0 + (nt.s % 16) * step, nt.len * step * 0.88, hz, M.lead, M.duty, leadVol, 0, 2.2);
        if (mood === "epico") tone(L, Rr, t0 + (nt.s % 16) * step, nt.len * step * 0.88, hz / 2, "sq", 0.25, leadVol * 0.45, 0.15, 2.2);
      }
      // percusión
      if (withIntro && b < 1) continue;
      var fill = inBar === 3 && b + 1 < bars;
      for (var d16 = 0; d16 < 16; d16++) {
        var tt = t0 + d16 * step;
        if (M.drums === "suave") { if (d16 === 0 || d16 === 8) kick(L, Rr, tt, 0.4); if (d16 === 4 || d16 === 12) noiseHit(L, Rr, RD, tt, 0.05, 9000, 0.1, 0.2, 60); }
        else if (M.drums === "pop") { if (d16 === 0 || d16 === 8 || d16 === 6) kick(L, Rr, tt, d16 === 6 ? 0.35 : 0.55); if (d16 === 4 || d16 === 12) noiseHit(L, Rr, RD, tt, 0.14, 5200, 0.26, 0, 22); if (d16 % 2 === 0) noiseHit(L, Rr, RD, tt, 0.04, 12000, d16 % 4 === 2 ? 0.1 : 0.06, 0.3, 70); }
        else if (M.drums === "pulso") { if (d16 === 0 || d16 === 10) kick(L, Rr, tt, 0.55); if (d16 === 12) noiseHit(L, Rr, RD, tt, 0.12, 4200, 0.2, 0, 26); noiseHit(L, Rr, RD, tt, 0.03, 12000, d16 % 4 === 0 ? 0.09 : 0.045, d16 % 2 ? 0.35 : -0.35, 90); }
        else { if (d16 === 0 || d16 === 3 || d16 === 8 || d16 === 11) kick(L, Rr, tt, 0.6); if (d16 === 4 || d16 === 12) noiseHit(L, Rr, RD, tt, 0.18, 3600, 0.28, 0, 18); if (d16 % 2 === 0) noiseHit(L, Rr, RD, tt, 0.04, 11000, 0.06, 0.3, 70); }
        if (fill && d16 >= 12 && M.drums !== "suave") noiseHit(L, Rr, RD, tt, 0.09, 2600 - (d16 - 12) * 350, 0.2, (d16 - 13.5) * 0.3, 30);
      }
    }
    // suaviza el filo digital (pasa-bajos de un polo, ~9 kHz) y normaliza el pico a 0,6
    var a = 1 - Math.exp(-TAU * 9000 / SR), yl = 0, yr = 0, peak = 0;
    for (var k = 0; k < n; k++) { yl += a * (L[k] - yl); yr += a * (Rr[k] - yr); L[k] = yl; Rr[k] = yr; var p = Math.max(Math.abs(yl), Math.abs(yr)); if (p > peak) peak = p; }
    if (peak > 0) { var gk = 0.6 / peak; for (k = 0; k < n; k++) { L[k] *= gk; Rr[k] *= gk; } }
    return { l: L, r: Rr, bpm: bpm, tonic: tonic, mood: mood, seed: seed, bars: bars };
  };

  // ---------------------------------------------------------------- géneros nuevos (lofi, corporativo, percusión de anuncio)
  /** Nota con forma de onda "sin" (seno), "tri", "saw" o "sq", con ataque suave y caída exponencial opcional. */
  function voice(L, Rr, t0, dur, hz, wave, vol, pan, decay, att) {
    var a = Math.round(t0 * SR), n = Math.round(dur * SR), end = Math.min(L.length, a + n), ph = 0, inc = hz / SR;
    var gl = vol * Math.min(1, 1 - pan), gr = vol * Math.min(1, 1 + pan), at = Math.max(8, Math.round((att || 0.006) * SR)), rel = Math.min(2400, n >> 1);
    for (var i = Math.max(0, a); i < end; i++) {
      var k = i - a; ph += inc; var x = ph - Math.floor(ph), v;
      if (wave === "sin") v = Math.sin(TAU * x); else if (wave === "tri") v = 4 * Math.abs(x - 0.5) - 1; else if (wave === "saw") v = 2 * x - 1; else v = x < 0.5 ? 1 : -1;
      v *= (k < at ? k / at : 1) * (n - k < rel ? (n - k) / rel : 1) * (decay ? Math.exp(-k / SR * decay) : 1);
      L[i] += v * gl; Rr[i] += v * gr;
    }
  }
  /** Nota FM de dos operadores (timbre de piano eléctrico o campana). */
  function fm(L, Rr, t0, dur, hz, ratio, index, vol, pan, decay) {
    var a = Math.round(t0 * SR), n = Math.round(dur * SR), end = Math.min(L.length, a + n), pc = 0, pm = 0;
    var gl = vol * Math.min(1, 1 - pan), gr = vol * Math.min(1, 1 + pan), rel = Math.min(2400, n >> 1);
    for (var i = Math.max(0, a); i < end; i++) {
      var k = i - a, e = Math.exp(-k / SR * decay); pm += hz * ratio / SR; pc += hz / SR;
      var v = Math.sin(TAU * pc + Math.sin(TAU * pm) * index * e) * e * Math.min(1, k / 40) * (n - k < rel ? (n - k) / rel : 1);
      L[i] += v * gl; Rr[i] += v * gr;
    }
  }
  /** Pasa-bajos de un polo sobre los dos canales (hz = frecuencia de corte). */
  function lowpass(L, Rr, hz) {
    var a = 1 - Math.exp(-TAU * hz / SR), yl = 0, yr = 0;
    for (var i = 0; i < L.length; i++) { yl += a * (L[i] - yl); yr += a * (Rr[i] - yr); L[i] = yl; Rr[i] = yr; }
  }
  /** Reverberación de Schroeder (4 peines + 2 pasa-todo por canal), sin azar: siempre igual. */
  function reverb(L, Rr, mix, size) {
    var sc = size || 1, combsL = [1557, 1617, 1491, 1422], combsR = [1580, 1640, 1514, 1445], i, k;
    function run(src, delays) {
      var n = src.length, out = new Float32Array(n);
      for (var d = 0; d < delays.length; d++) {
        var dl = Math.round(delays[d] * sc), buf = new Float32Array(dl), pos = 0, lp = 0;
        for (i = 0; i < n; i++) { var y = buf[pos]; lp += 0.35 * (y - lp); out[i] += y; buf[pos] = src[i] + lp * 0.8; pos = (pos + 1) % dl; }
      }
      for (var ap = 0; ap < 2; ap++) {
        var al = ap ? 225 : 556, ab = new Float32Array(al), ap2 = 0;
        for (i = 0; i < n; i++) { var z = ab[ap2], w = out[i] + z * 0.5; ab[ap2] = w; out[i] = z - w * 0.5; ap2 = (ap2 + 1) % al; }
      }
      return out;
    }
    var wl = run(L, combsL), wr = run(Rr, combsR);
    for (k = 0; k < L.length; k++) { L[k] += wl[k] * mix * 0.25; Rr[k] += wr[k] * mix * 0.25; }
  }
  function finish(L, Rr, peakTo) {
    var peak = 0, n = L.length, k;
    for (k = 0; k < n; k++) { var p = Math.max(Math.abs(L[k]), Math.abs(Rr[k])); if (p > peak) peak = p; }
    if (peak > 0) { var g = (peakTo || 0.6) / peak; for (k = 0; k < n; k++) { L[k] *= g; Rr[k] *= g; } }
  }
  var ENERGY = { baja: 0, media: 1, alta: 2 };
  function genOf(spec, name, bpmLo, bpmHi, tonics) {
    var seed = seedOf(spec.seed !== undefined ? spec.seed : spec.semilla), R = rng(seed ^ fnvStr(name)), RD = rng((seed ^ 0x9e3779b9) >>> 0);
    var bpm = clamp(Number(spec.bpm || spec.tempo) || Math.round(bpmLo + R() * (bpmHi - bpmLo)), 50, 200);
    var kr = spec.key !== undefined ? spec.key : spec.tono, ki = kr === undefined || kr === null || kr === "" ? NaN : Number(kr);
    var pick = tonics[Math.floor(R() * tonics.length)];
    var en = ENERGY[String(spec.energia || spec.energy || "media").toLowerCase()]; if (en === undefined) en = 1;
    return { seed: seed, R: R, RD: RD, bpm: bpm, tonic: isFinite(ki) ? 48 + (((Math.round(ki) % 12) + 12) % 12) : pick, en: en };
  }
  var MAJ = [0, 2, 4, 5, 7, 9, 11];
  function degSemi(scale, d) { return scale[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7); }

  var GENEROS = {
    /** Lo-fi: acordes de séptima con piano eléctrico FM, bajo de seno, batería suave con swing y crepitar de vinilo. */
    lofi: function (spec, seconds) {
      var G = genOf(spec, "lofi", 70, 88, [48, 50, 53, 55]), R = G.R, RD = G.RD, bpm = G.bpm, tonic = G.tonic;
      var n = Math.max(1, Math.ceil(seconds * SR)), L = new Float32Array(n), Rr = new Float32Array(n);
      var step = 60 / bpm / 4, bar = step * 16, bars = Math.max(1, Math.ceil(seconds / bar)), swing = 0.14 + R() * 0.06;
      var progs = [[1, 4, 0, 5], [0, 5, 1, 4], [5, 1, 4, 0]], prog = progs[Math.floor(R() * progs.length)];
      var sw = function (s) { return (s % 2 ? swing * step : 0); };
      for (var b = 0; b < bars; b++) {
        var t0 = b * bar, root = prog[b % 4], chord = [root, root + 2, root + 4, root + 6];
        chord.forEach(function (c, j) { fm(L, Rr, t0 + 0.01 * j, bar * 0.92, midiHz(tonic + degSemi(MAJ, c)), 1, 1.1, 0.075, (j - 1.5) * 0.25, 1.6); });
        if (G.en >= 1) { var mel = [0, 2, 4, 2][Math.floor(R() * 4)]; for (var m = 0; m < 3; m++) if (R() < 0.7) fm(L, Rr, t0 + (2 + m * 5 + Math.floor(R() * 3)) * step + sw(m * 5), step * 5, midiHz(tonic + 12 + degSemi(MAJ, root + mel + m * 2)), 1, 0.8, 0.06, 0.3, 2.6); }
        voice(L, Rr, t0, step * 7, midiHz(tonic - 12 + degSemi(MAJ, root)), "sin", 0.3, 0, 2.2, 0.01);
        voice(L, Rr, t0 + step * 8 + sw(0), step * 6, midiHz(tonic - 12 + degSemi(MAJ, root + (R() < 0.5 ? 0 : 4))), "sin", 0.22, 0, 2.6, 0.01);
        if (bars >= 6 && b < 1) continue;
        for (var s = 0; s < 16; s++) {
          var tt = t0 + s * step + sw(s);
          if (s === 0 || (s === 10 && R() < 0.8)) kick(L, Rr, tt, 0.42);
          if (s === 4 || s === 12) noiseHit(L, Rr, RD, tt, 0.12, 4800, 0.16, 0.1, 24);
          if (G.en >= 1 && s % 2 === 0) noiseHit(L, Rr, RD, tt, 0.03, 11000, s % 4 === 0 ? 0.06 : 0.035, s % 4 ? 0.3 : -0.3, 120);
        }
      }
      lowpass(L, Rr, 3800);
      // crepitar de vinilo: chasquidos sueltos (azar con semilla)
      var RC = rng(G.seed ^ 0x51ed270b), tail = 0;
      for (var i = 0; i < n; i++) { if (RC() < 0.00022) tail = (RC() * 2 - 1) * 0.5; tail *= 0.9; L[i] += tail * 0.06; Rr[i] += tail * 0.06 * (RC() < 0.5 ? 1 : -1); }
      finish(L, Rr, 0.6);
      return { l: L, r: Rr, bpm: bpm, tonic: tonic, mood: "lofi", seed: G.seed, bars: bars };
    },
    /** Corporativo suave: pulsos brillantes en pentatónica mayor, colchón de cuerdas, bombo 4x4 suave y palmas. */
    corporativo: function (spec, seconds) {
      var G = genOf(spec, "corporativo", 98, 112, [48, 50, 53, 55]), R = G.R, RD = G.RD, bpm = G.bpm, tonic = G.tonic;
      var n = Math.max(1, Math.ceil(seconds * SR)), L = new Float32Array(n), Rr = new Float32Array(n);
      var step = 60 / bpm / 4, bar = step * 16, bars = Math.max(1, Math.ceil(seconds / bar));
      var progs = [[0, 4, 5, 3], [0, 5, 3, 4], [3, 0, 4, 5]], prog = progs[Math.floor(R() * progs.length)];
      var pent = [0, 2, 4, 7, 9];
      for (var b = 0; b < bars; b++) {
        var t0 = b * bar, root = prog[b % 4], rs = degSemi(MAJ, root);
        [0, 2, 4].forEach(function (c, j) { var hz = midiHz(tonic + degSemi(MAJ, root + c)); voice(L, Rr, t0, bar * 0.98, hz, "saw", 0.028, (j - 1) * 0.35, 0, 0.35); voice(L, Rr, t0, bar * 0.98, hz * 1.004, "saw", 0.02, (1 - j) * 0.3, 0, 0.35); });
        voice(L, Rr, t0, step * 3.5, midiHz(tonic - 12 + rs), "sin", 0.3, 0, 2.5, 0.01);
        voice(L, Rr, t0 + step * 8, step * 3.5, midiHz(tonic - 12 + rs), "sin", 0.25, 0, 2.5, 0.01);
        if (G.en >= 1) for (var s = 0; s < 16; s += 2) {
          var pi = pent[Math.floor(R() * pent.length)] + (s % 8 === 0 ? 12 : 0) + (R() < 0.25 ? 12 : 0);
          if (R() < 0.8) voice(L, Rr, t0 + s * step, step * 2.5, midiHz(tonic + 12 + rs + pi), "saw", 0.07, (s % 4 ? 0.4 : -0.4), 9, 0.004);
        }
        if (bars >= 6 && b < 1) continue;
        for (var d = 0; d < 16; d++) {
          var tt = t0 + d * step;
          if (d % 4 === 0) kick(L, Rr, tt, 0.42);
          if (d === 4 || d === 12) noiseHit(L, Rr, RD, tt, 0.09, 6500, 0.2, 0, 34);
          if (G.en >= 1 && d % 2 === 0) noiseHit(L, Rr, RD, tt, 0.03, 12000, d % 4 === 2 ? 0.07 : 0.04, d % 4 ? 0.3 : -0.3, 110);
        }
      }
      lowpass(L, Rr, 7000); reverb(L, Rr, 0.6, 1);
      finish(L, Rr, 0.6);
      return { l: L, r: Rr, bpm: bpm, tonic: tonic, mood: "corporativo", seed: G.seed, bars: bars };
    },
    /** Percusión de anuncio: bombo 4x4, palmas, hi-hat, bajo en corcheas, golpes de acordes y una parada antes de cada cuarto compás. */
    "percusion-anuncio": function (spec, seconds) {
      var G = genOf(spec, "percusion-anuncio", 118, 128, [45, 47, 50, 52]), R = G.R, RD = G.RD, bpm = G.bpm, tonic = G.tonic;
      var n = Math.max(1, Math.ceil(seconds * SR)), L = new Float32Array(n), Rr = new Float32Array(n);
      var step = 60 / bpm / 4, bar = step * 16, bars = Math.max(1, Math.ceil(seconds / bar));
      var MIN = [0, 2, 3, 5, 7, 8, 10], progs = [[0, 5, 3, 4], [0, 3, 4, 4], [0, 6, 5, 4]], prog = progs[Math.floor(R() * progs.length)];
      for (var b = 0; b < bars; b++) {
        var t0 = b * bar, root = prog[b % 4], rs = degSemi(MIN, root), drop = b % 4 === 3 && b + 1 < bars, last = bars >= 3 && b === bars - 1;
        for (var d = 0; d < 16; d++) {
          var tt = t0 + d * step;
          if (drop && d >= 8) { if (d >= 12) noiseHit(L, Rr, RD, tt, 0.06, 3000 + (d - 12) * 900, 0.1 + (d - 12) * 0.05, 0, 40); continue; }
          if (d % 4 === 0) kick(L, Rr, tt, 0.62);
          if (d === 4 || d === 12) { noiseHit(L, Rr, RD, tt, 0.14, 4600, 0.3, 0, 22); noiseHit(L, Rr, RD, tt + 0.004, 0.1, 2400, 0.12, 0.2, 30); }
          if (G.en >= 1) noiseHit(L, Rr, RD, tt, d % 4 === 2 ? 0.09 : 0.03, 12000, d % 4 === 2 ? 0.11 : 0.05, d % 2 ? 0.35 : -0.35, d % 4 === 2 ? 40 : 120);
          if (d % 2 === 0) voice(L, Rr, tt, step * 1.6, midiHz(tonic - 12 + rs + (d % 8 === 6 ? 7 : 0)), "sq", 0.2, 0, 5, 0.003);
          if (G.en >= 2 && (d === 2 || d === 6 || d === 10 || d === 14)) [0, 2, 4].forEach(function (c, j) { voice(L, Rr, tt, step * 1.2, midiHz(tonic + 12 + degSemi(MIN, root + c)), "saw", 0.06, (j - 1) * 0.4, 10, 0.002); });
        }
        if (b === 0 || last) { kick(L, Rr, t0, 0.8); voice(L, Rr, t0, 0.5, midiHz(tonic - 24), "sin", 0.5, 0, 5, 0.002); }
      }
      lowpass(L, Rr, 9500);
      finish(L, Rr, 0.6);
      return { l: L, r: Rr, bpm: bpm, tonic: tonic, mood: "percusion-anuncio", seed: G.seed, bars: bars };
    },
  };
  PA.GENEROS = ["chiptune", "lofi", "corporativo", "percusion-anuncio"];
  var GEN_ALIAS = { "percusión-anuncio": "percusion-anuncio", percusion: "percusion-anuncio", anuncio: "percusion-anuncio", "lo-fi": "lofi", corporate: "corporativo", chip: "chiptune" };
  PA.genero = function (g) { g = String(g || "").trim().toLowerCase(); g = GEN_ALIAS[g] || g; return PA.GENEROS.indexOf(g) >= 0 ? g : null; };

  // ---------------------------------------------------------------- mezcla
  /** Decodifica un archivo de audio (wav, mp3, m4a, ogg…) que llega en base64. Queda a 48 kHz. */
  PA.decode = async function (b64, name) {
    var bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    try { return await new OfflineAudioContext(2, 1, SR).decodeAudioData(bytes.buffer); }
    catch (e) { throw new Error('No pude leer el audio "' + (name || "archivo") + '": el formato no es compatible o el archivo está dañado. Usa WAV, MP3, M4A u OGG.'); }
  };

  /** Limitador con anticipación: nunca deja pasar un pico sobre `ceil` y no distorsiona lo que está por debajo. */
  PA.limit = function (l, r, ceil) {
    ceil = ceil || 0.89;
    var n = l.length, g = new Float32Array(n), LA = Math.round(0.005 * SR), up = 1 / LA, rel = 1 / (0.12 * SR), i, any = false;
    for (i = 0; i < n; i++) { var p = Math.max(Math.abs(l[i]), Math.abs(r[i])); if (p > ceil) { g[i] = ceil / p; any = true; } else g[i] = 1; }
    if (!any) return 0;
    for (i = n - 2; i >= 0; i--) { var back = g[i + 1] + up; if (back < g[i]) g[i] = back; }       // baja ANTES del pico
    var cut = 0;
    for (i = 1; i < n; i++) { var fwd = g[i - 1] + rel; if (fwd < g[i]) g[i] = fwd; }               // suelta de a poco
    for (i = 0; i < n; i++) { if (g[i] < 1) { l[i] *= g[i]; r[i] *= g[i]; cut++; } }
    return cut / n;
  };

  function stats(l, r, win) {
    var n = l.length, peak = 0, sum = 0, env = [], w = Math.round(win * SR), acc = 0, c = 0;
    for (var i = 0; i < n; i++) {
      var a = l[i], b = r[i], p = Math.max(Math.abs(a), Math.abs(b)); if (p > peak) peak = p;
      var e = (a * a + b * b) / 2; sum += e; acc += e; c++;
      if (c === w || i === n - 1) { env.push(Math.round(Math.sqrt(acc / c) * 1e5) / 1e5); acc = 0; c = 0; }
    }
    return { peak: peak, rms: Math.sqrt(sum / Math.max(1, n)), envelope: env };
  }
  PA.stats = stats;

  /**
   * Mezcla final. spec = {
   *   seconds,
   *   voice?: [{ buffer: AudioBuffer, at, gain? }],
   *   music?: { buffer?: AudioBuffer, synth?: {mood, seed…}, gain?, duck? },
   *   sfx?:   [{ at, type, gain? }],
   * }
   * Devuelve { l, r, frames, peak, rms, envelope (RMS cada 0,25 s), hash, limited, music }.
   */
  /** Segundos del fundido de salida de la música (cola de 0,8-1,2 s). */
  PA.COLA_MUSICA = 1;
  PA.mix = async function (spec) {
    var seconds = spec.seconds, n = Math.max(1, Math.round(seconds * SR)), ctx = new OfflineAudioContext(2, n, SR);
    var master = ctx.createGain(); master.connect(ctx.destination);
    var spans = [], info = { voices: 0, sfx: 0, music: "ninguna" };

    (spec.voice || []).forEach(function (v) {
      var at = Math.max(0, Number(v.at) || 0); if (at >= seconds || !v.buffer) return;
      var src = ctx.createBufferSource(), g = ctx.createGain(), vol = v.gain === undefined ? 1 : Math.max(0, Number(v.gain) || 0), end = Math.min(seconds, at + v.buffer.duration);
      src.buffer = v.buffer; src.connect(g); g.connect(master);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.008);                 // sin "clic" al entrar ni al salir
      if (end - 0.02 > at + 0.008) { g.gain.setValueAtTime(vol, end - 0.02); g.gain.linearRampToValueAtTime(0, end); }
      src.start(at); spans.push([at, end]); info.voices++;
    });

    var mu = spec.music;
    if (mu && (mu.buffer || mu.synth)) {
      var buf = mu.buffer;
      if (!buf) {
        var song = PA.music(mu.synth, seconds); buf = ctx.createBuffer(2, n, SR);
        buf.copyToChannel(song.l.subarray(0, n), 0); buf.copyToChannel(song.r.subarray(0, n), 1);
        info.music = "generada (" + song.mood + ", " + song.bpm + " ppm, semilla " + song.seed + ")"; info.song = { mood: song.mood, bpm: song.bpm, seed: song.seed, tonic: song.tonic };
      } else info.music = "archivo";
      var src = ctx.createBufferSource(), fade = ctx.createGain(), duck = ctx.createGain();
      // COLA (2026-11-28): fundido de salida de ~1 s que termina JUSTO al final del video (antes 1,5 s y, con una pista apenas más corta que el video,
      // la mezcla caía a cero 0,3 s antes). Una pista que se queda corta por menos de 2 s no se repite (un bucle de 0,3 s suena a error): su fundido termina con ella.
      var vol = mu.gain === undefined ? 0.5 : Math.max(0, Number(mu.gain) || 0), fin = Math.min(0.4, seconds / 4), corta = buf.duration < seconds && seconds - buf.duration < 2, finMus = corta ? buf.duration : seconds, fout = Math.min(PA.COLA_MUSICA, finMus / 4);
      src.buffer = buf; src.loop = buf.duration < seconds && !corta; src.connect(duck); duck.connect(fade); fade.connect(master);
      fade.gain.setValueAtTime(0, 0); fade.gain.linearRampToValueAtTime(vol, fin);
      fade.gain.setValueAtTime(vol, Math.max(fin, finMus - fout)); fade.gain.linearRampToValueAtTime(0, finMus);
      if (mu.duck !== false && spans.length) {
        // La música baja a ~30 % mientras hay voz. Tramos de voz separados por menos de 0,7 s cuentan como uno solo.
        var depth = 0.3, merged = [];
        spans.slice().sort(function (a, b) { return a[0] - b[0]; }).forEach(function (s) { var last = merged[merged.length - 1]; if (last && s[0] - last[1] < 0.7) last[1] = Math.max(last[1], s[1]); else merged.push([s[0], s[1]]); });
        duck.gain.setValueAtTime(1, 0);
        merged.forEach(function (s) {
          var a0 = Math.max(0, s[0] - 0.18);
          if (a0 > 0) duck.gain.setValueAtTime(1, a0); else duck.gain.setValueAtTime(s[0] <= 0.01 ? depth : 1, 0);
          duck.gain.linearRampToValueAtTime(depth, Math.max(s[0], 0.001));
          if (s[1] + 0.05 < seconds) { duck.gain.setValueAtTime(depth, s[1] + 0.05); duck.gain.linearRampToValueAtTime(1, Math.min(seconds, s[1] + 0.5)); }
        });
        info.ducked = merged.length;
      }
      src.start(0);
    }

    // Los efectos se suman a mano en UNA pista (muestra a muestra, en orden): con muchas fuentes superpuestas el motor de audio del navegador
    // puede sumar en otro orden y cambiar los últimos decimales; así dos renders del mismo guion dan exactamente las mismas muestras.
    var fxTrack = null;
    (spec.sfx || []).slice(0, 600).forEach(function (f) {
      var at = Number(f.at); if (!(at >= 0) || at >= seconds) return;
      var smp = PA.sfx(String(f.type)), g0 = f.gain === undefined ? 0.5 : Math.max(0, Number(f.gain) || 0), st = Math.round(at * SR), end = Math.min(n, st + smp.length);
      if (!fxTrack) fxTrack = new Float32Array(n);
      for (var q = st; q < end; q++) fxTrack[q] += smp[q - st] * g0;
      info.sfx++;
    });
    if (fxTrack) { var fb = ctx.createBuffer(1, n, SR); fb.copyToChannel(fxTrack, 0); var fsrc = ctx.createBufferSource(); fsrc.buffer = fb; fsrc.connect(master); fsrc.start(0); }

    // Efectos que vienen de un archivo: suenan tal cual en su instante y no bajan la música (no cuentan como voz).
    (spec.clips || []).slice(0, 80).forEach(function (c) {
      var at = Math.max(0, Number(c.at) || 0); if (at >= seconds || !c.buffer) return;
      var src2 = ctx.createBufferSource(), g2 = ctx.createGain(), vol2 = c.gain === undefined ? 1 : Math.max(0, Number(c.gain) || 0), end2 = Math.min(seconds, at + c.buffer.duration);
      src2.buffer = c.buffer; src2.connect(g2); g2.connect(master);
      g2.gain.setValueAtTime(0, at); g2.gain.linearRampToValueAtTime(vol2, at + 0.004);
      if (end2 - 0.02 > at + 0.004) { g2.gain.setValueAtTime(vol2, end2 - 0.02); g2.gain.linearRampToValueAtTime(0, end2); }
      src2.start(at); info.clips = (info.clips || 0) + 1;
    });

    var out = await ctx.startRendering();
    var l = new Float32Array(out.getChannelData(0)), r = new Float32Array(out.getChannelData(1));
    var limited = PA.limit(l, r, 0.89), st = stats(l, r, 0.25);
    return { l: l, r: r, frames: n, sampleRate: SR, peak: st.peak, rms: st.rms, envelope: st.envelope, hash: PA.hash(l, r), limited: limited, info: info };
  };
})();
