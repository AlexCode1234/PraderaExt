/*
 * Pradera · subtítulos sincronizados con la voz (UMD: lo usa la página del video y el host de Node).
 *
 * Sin marcas de palabra reales del motor de voz, cada palabra entra en proporción a su largo: el peso de una palabra son sus
 * letras (más 2 si termina en puntuación, que trae una pausa). Es el mismo reparto que usa la escena «texto-cinetico».
 * Error esperable con la voz sintética del sistema: ±0,15 s.
 *
 *   partir(texto, maxPalabras = 7)         → frases de hasta N palabras (corta en puntuación y balancea los trozos)
 *   pesos(palabras)                        → peso de cada palabra
 *   timeline(frase, voz)                   → [{ palabra, w0, w1, at, dur }]  at = voz * w0 (segundos desde que empieza la frase)
 *   frases(texto, vozSeg, inicio, max)     → [{ texto, at, dur, palabras }]  at en segundos (inicio + reparto de la voz entre frases)
 *   srt(frases)                            → texto .srt
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PraderaCapt = factory();
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var C = {};
  var clean = function (s) { return String(s == null ? "" : s).replace(/\*/g, "").replace(/\s+/g, " ").trim(); };
  var letters = function (w) { return Math.max(1, w.replace(/[^\p{L}\p{N}]/gu, "").length); };
  C.limpiar = clean;
  C.palabras = function (frase) { return clean(frase).split(" ").filter(Boolean); };
  C.pesos = function (palabras) { return palabras.map(function (w) { return letters(w) + (/[,.;:!?…]$/.test(w) ? 2 : 0); }); };
  C.partir = function (texto, max) {
    max = max || 7;
    var out = [];
    clean(texto).split(/(?<=[.!?…;:])\s+/).forEach(function (sent) {
      var w = sent.split(" ").filter(Boolean);
      if (!w.length) return;
      var n = Math.ceil(w.length / max), size = Math.ceil(w.length / n);      // trozos parejos: 9 palabras → 5 + 4, no 7 + 2
      for (var i = 0; i < w.length; i += size) out.push(w.slice(i, i + size).join(" "));
    });
    return out;
  };
  C.timeline = function (frase, voz) {
    var w = C.palabras(frase), p = C.pesos(w), tot = p.reduce(function (a, b) { return a + b; }, 0) || 1, acc = 0;
    return w.map(function (pal, i) {
      var w0 = acc / tot; acc += p[i]; var w1 = acc / tot;
      return { palabra: pal, w0: w0, w1: w1, at: voz * w0, dur: voz * (w1 - w0) };
    });
  };
  C.frases = function (texto, vozSeg, inicio, max) {
    var fr = C.partir(texto, max), pes = fr.map(function (f) { return C.pesos(C.palabras(f)).reduce(function (a, b) { return a + b; }, 0); });
    var tot = pes.reduce(function (a, b) { return a + b; }, 0) || 1, acc = 0, ini = inicio || 0;
    return fr.map(function (f, i) {
      var a = acc / tot; acc += pes[i]; var b = acc / tot;
      return { texto: f, at: ini + vozSeg * a, dur: vozSeg * (b - a), palabras: C.timeline(f, vozSeg * (b - a)) };
    });
  };
  var pad = function (n, k) { n = String(n); while (n.length < k) n = "0" + n; return n; };
  C.tc = function (s) { var ms = Math.round(s * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60; return pad(h, 2) + ":" + pad(m, 2) + ":" + pad(sec, 2) + "," + pad(ms % 1000, 3); };
  C.srt = function (frases) {
    return frases.map(function (f, i) { return (i + 1) + "\n" + C.tc(f.at) + " --> " + C.tc(f.at + f.dur) + "\n" + f.texto + "\n"; }).join("\n");
  };
  return C;
});
