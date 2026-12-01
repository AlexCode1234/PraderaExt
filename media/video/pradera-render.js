/*
 * Pradera · motor de render dentro de la página (lo inyecta src/runner/video.ts; no lo incluyas en tu escena).
 * Dibuja cada cuadro llamando a window.pradera.frame(t, i) con t = i / fps (sin relojes reales),
 * lo codifica con WebCodecs (H.264; VP9 si no hay H.264) y lo multiplexa a MP4 con mp4-muxer.
 * El archivo sale por trozos en base64 hacia window.__praderaChunk (expuesta por Node).
 *
 * AUDIO (opcional): si el render trae pistas, las mezcla con PraderaAudio.mix (media/video/pradera-audio.js) ANTES del primer
 * cuadro, codifica la mezcla con AudioEncoder (AAC; Opus si no hay AAC) y la agrega como pista de audio del mismo MP4.
 * La escena puede declarar sus marcas de sonido con window.pradera.audio(): { sfx: [{ at, type, gain? }], music?: { mood, seed } }.
 */
(function () {
  "use strict";
  if (window.__praderaRender) return;
  var R = (window.__praderaRender = {});
  var cfg, canvas, enc, muxer, target, total, codecName = "", encErr = null, hashes = {}, hashCtx = null, gop = 60, usDur = 0;
  var aenc = null, mix = null, aPos = 0, aErr = null, audioOut = null, ABLOCK = 4800;

  /** Nivel H.264 mínimo que admite el tamaño y la cadencia pedidos. */
  function avcLevel(w, h, fps) {
    var mbs = Math.ceil(w / 16) * Math.ceil(h / 16), rate = mbs * fps;
    var L = [[0x1f, 3600, 108000], [0x20, 5120, 216000], [0x28, 8192, 245760], [0x2a, 8704, 522240], [0x32, 22080, 589824], [0x33, 36864, 983040], [0x34, 36864, 2073600]];
    for (var i = 0; i < L.length; i++) if (mbs <= L[i][1] && rate <= L[i][2]) return L[i][0];
    return 0x34;
  }
  function hex2(n) { return (n < 16 ? "0" : "") + n.toString(16); }

  async function pickConfig() {
    if (typeof VideoEncoder === "undefined") throw new Error("Este navegador no tiene WebCodecs (VideoEncoder). Usa Chrome o Edge recientes.");
    var lvl = hex2(avcLevel(cfg.width, cfg.height, cfg.fps));
    var base = { width: cfg.width, height: cfg.height, bitrate: cfg.bitrate, framerate: cfg.fps, latencyMode: "quality" };
    var tries = [];
    var accel = cfg.hardware ? ["no-preference", "prefer-software"] : ["prefer-software", "no-preference"];
    if (cfg.codec !== "vp9") {
      ["6400", "4d00", "42e0", "4200"].forEach(function (p) {
        accel.forEach(function (a) { tries.push({ mux: "avc", c: Object.assign({}, base, { codec: "avc1." + p + lvl, hardwareAcceleration: a, avc: { format: "avc" } }) }); });
      });
    }
    accel.forEach(function (a) { tries.push({ mux: "vp9", c: Object.assign({}, base, { codec: "vp09.00.41.08", hardwareAcceleration: a }) }); });
    for (var i = 0; i < tries.length; i++) {
      try {
        var s = await VideoEncoder.isConfigSupported(tries[i].c);
        if (s && s.supported) return tries[i];
      } catch (e) { /* configuración no reconocida: probar la siguiente */ }
    }
    throw new Error("El navegador no puede codificar H.264 ni VP9 a " + cfg.width + "x" + cfg.height + " @ " + cfg.fps + " fps.");
  }

  function fnv(data) {
    var h = 0x811c9dc5;
    for (var i = 0; i < data.length; i++) { h ^= data[i]; h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16);
  }
  function hashSource(src, i) {
    if (!cfg.hashFrames || cfg.hashFrames.indexOf(i) < 0) return;
    if (!hashCtx) {
      var c = document.createElement("canvas"); c.width = cfg.width; c.height = cfg.height;
      hashCtx = c.getContext("2d", { willReadFrequently: true });
    }
    hashCtx.clearRect(0, 0, cfg.width, cfg.height);
    hashCtx.drawImage(src, 0, 0, cfg.width, cfg.height);
    hashes[i] = fnv(hashCtx.getImageData(0, 0, cfg.width, cfg.height).data);
  }

  function waitQueue() {
    if (enc.encodeQueueSize <= 3) return Promise.resolve();
    return new Promise(function (res) {
      var done = function () { enc.removeEventListener("dequeue", done); clearTimeout(tm); res(); };
      var tm = setTimeout(done, 250);
      enc.addEventListener("dequeue", done);
    });
  }

  function encode(src, i) {
    if (encErr) throw encErr;
    var vf = new VideoFrame(src, { timestamp: Math.round(i * 1e6 / cfg.fps), duration: usDur });
    try { enc.encode(vf, { keyFrame: i % gop === 0 }); } finally { vf.close(); }
    if (mix) feedAudio(Math.round((i + 1) / cfg.fps * mix.sampleRate), false);
  }

  // ------------------------------------------------------------------ audio
  async function pickAudio() {
    if (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined") throw new Error("Este navegador no puede codificar audio (WebCodecs AudioEncoder). Usa Chrome o Edge recientes, o quita el audio del video.");
    var tries = [
      { mux: "aac", name: "AAC", c: { codec: "mp4a.40.2", sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 } },
      { mux: "opus", name: "Opus", c: { codec: "opus", sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 } },
    ];
    for (var i = 0; i < tries.length; i++) {
      try { var s = await AudioEncoder.isConfigSupported(tries[i].c); if (s && s.supported) return tries[i]; } catch (e) { /* probar el siguiente */ }
    }
    throw new Error("El navegador no puede codificar audio AAC ni Opus. Quita el audio del video o usa Chrome o Edge recientes.");
  }

  /** Junta voz, música y efectos (los de la tarjeta y los que declara la escena) y deja la mezcla lista. */
  async function prepareAudio(seconds) {
    var A = cfg.audio, PA = window.PraderaAudio, files = window.__praderaAudioFiles || {};
    if (!PA) throw new Error("Falta el motor de audio de Pradera (pradera-audio.js). Reinstala la extensión.");
    var declared = null;
    if (A.scene && window.pradera && typeof window.pradera.audio === "function") { try { declared = await window.pradera.audio(); } catch (e) { throw new Error("window.pradera.audio() de la escena falló: " + (e && e.message || e)); } }
    var sfx = [];
    var addFx = function (list, k) {
      (Array.isArray(list) ? list : []).forEach(function (f) { if (f && PA.SFX_TYPES.indexOf(String(f.type)) >= 0 && Number(f.at) >= 0) sfx.push({ at: Number(f.at), type: String(f.type), gain: f.gain === undefined ? undefined : Number(f.gain) * k }); });
    };
    var fxGain = A.sfxGain === undefined || A.sfxGain === null ? 1 : Number(A.sfxGain);
    if (declared) addFx(declared.sfx, fxGain);
    addFx(A.sfx, 1);
    if (fxGain !== 1) sfx.forEach(function (f) { if (f.gain === undefined) f.gain = 0.5 * fxGain; });
    var voice = [];
    for (var i = 0; i < (A.voice || []).length; i++) {
      var v = A.voice[i];
      voice.push({ buffer: await PA.decode(files[v.key] || "", v.name), at: v.at, gain: v.gain });
    }
    var music = null;
    if (A.music && A.music.key) music = { buffer: await PA.decode(files[A.music.key] || "", A.music.name), gain: A.music.gain, duck: A.music.duck };
    else if (A.music && A.music.synth) music = { synth: A.music.synth, gain: A.music.gain, duck: A.music.duck };
    else if (!A.music && declared && declared.music) music = { synth: declared.music, gain: declared.music.gain, duck: true };
    var clips = [];
    for (var ci = 0; ci < (A.clips || []).length; ci++) {
      var cl = A.clips[ci];
      clips.push({ buffer: await PA.decode(files[cl.key] || "", cl.name), at: cl.at, gain: cl.gain });
    }
    window.__praderaAudioFiles = {};
    if (!voice.length && !music && !sfx.length && !clips.length) return null;
    var m = await PA.mix({ seconds: seconds, voice: voice, music: music, sfx: sfx, clips: clips });
    m.voiceInfo = voice.map(function (x) { return { at: x.at, seconds: Math.round(x.buffer.duration * 1000) / 1000 }; });
    return m;
  }

  /** Entrega al codificador la mezcla hasta la muestra `until` (en bloques de 0,1 s; `all` = también el resto). */
  function feedAudio(until, all) {
    if (aErr) throw aErr;
    until = Math.min(until, mix.frames);
    while (aPos < until && (all || until - aPos >= ABLOCK || until === mix.frames)) {
      var len = Math.min(ABLOCK, mix.frames - aPos), data = new Float32Array(len * 2);
      data.set(mix.l.subarray(aPos, aPos + len), 0); data.set(mix.r.subarray(aPos, aPos + len), len);
      var ad = new AudioData({ format: "f32-planar", sampleRate: mix.sampleRate, numberOfFrames: len, numberOfChannels: 2, timestamp: Math.round(aPos * 1e6 / mix.sampleRate), data: data });
      try { aenc.encode(ad); } finally { ad.close(); }
      aPos += len;
    }
  }

  /** Prepara escena, codificador y multiplexor. Devuelve el modo ("canvas" rápido o "dom" por capturas). */
  R.init = async function (c) {
    cfg = c;
    var P = window.pradera;
    if (!P || typeof P.frame !== "function") throw new Error("La escena no define window.pradera.frame(t, i). Revisa el contrato de escena de Pradera.");
    var seconds = cfg.seconds || Number(P.duration) || 0;
    if (!(seconds > 0)) throw new Error("Falta la duración: pásala en la tarjeta o define window.pradera.duration (segundos).");
    if (seconds > cfg.maxSeconds) throw new Error("La escena dura " + seconds + " s y el tope es " + cfg.maxSeconds + " s.");
    cfg.seconds = seconds;
    total = Math.max(1, Math.round(seconds * cfg.fps));
    usDur = Math.round(1e6 / cfg.fps);
    gop = Math.max(1, Math.round(cfg.fps * 2));
    if (!cfg.hashFrames) cfg.hashFrames = [0, Math.floor(total / 2), total - 1];
    var el = document.getElementById("stage");
    canvas = el && el.tagName === "CANVAS" ? el : null;
    if (canvas && (canvas.width !== cfg.width || canvas.height !== cfg.height)) { canvas.width = cfg.width; canvas.height = cfg.height; }
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    if (typeof P.setup === "function") await P.setup();
    if (canvas && (canvas.width !== cfg.width || canvas.height !== cfg.height)) throw new Error("El lienzo #stage debe medir " + cfg.width + "x" + cfg.height + " (mide " + canvas.width + "x" + canvas.height + ").");

    var pick = await pickConfig();
    codecName = pick.c.codec;
    var apick = null;
    if (cfg.audio) {
      mix = await prepareAudio(total / cfg.fps);
      if (mix) apick = await pickAudio();
    }
    target = new Mp4Muxer.ArrayBufferTarget();
    var mopts = { target: target, video: { codec: pick.mux, width: cfg.width, height: cfg.height, frameRate: cfg.fps }, fastStart: "in-memory" };
    if (apick) { mopts.audio = { codec: apick.mux, numberOfChannels: 2, sampleRate: mix.sampleRate }; mopts.firstTimestampBehavior = "offset"; }
    muxer = new Mp4Muxer.Muxer(mopts);
    if (apick) {
      var achunks = 0;
      aenc = new AudioEncoder({
        output: function (chunk, meta) { try { muxer.addAudioChunk(chunk, meta); achunks++; } catch (e) { aErr = e; } },
        error: function (e) { aErr = e; },
      });
      aenc.configure(apick.c);
      audioOut = { codec: apick.c.codec, name: apick.name, sampleRate: mix.sampleRate, channels: 2, bitrate: apick.c.bitrate, seconds: mix.frames / mix.sampleRate,
        peak: Math.round(mix.peak * 1e4) / 1e4, rms: Math.round(mix.rms * 1e4) / 1e4, envelope: mix.envelope, hash: mix.hash, limited: Math.round(mix.limited * 1e4) / 1e4,
        voices: mix.voiceInfo, sfx: mix.info.sfx, music: mix.info.music, song: mix.info.song || null, chunks: function () { return achunks; } };
    }
    enc = new VideoEncoder({
      output: function (chunk, meta) { try { muxer.addVideoChunk(chunk, meta); } catch (e) { encErr = e; } },
      error: function (e) { encErr = e; },
    });
    enc.configure(pick.c);
    return { mode: canvas ? "canvas" : "dom", total: total, seconds: seconds, codec: codecName, container: "mp4", audio: audioOut ? audioOut.codec : null };
  };

  /** Camino rápido: todo el bucle corre dentro de la página (canvas → VideoFrame → codificador). */
  R.runCanvas = async function () {
    var P = window.pradera;
    for (var i = 0; i < total; i++) {
      await P.frame(i / cfg.fps, i);
      hashSource(canvas, i);
      encode(canvas, i);
      await waitQueue();
      if (window.__praderaProgress && (i % 5 === 4 || i === total - 1)) window.__praderaProgress(i + 1, total);
    }
    return R.finish();
  };

  /** Camino lento (escenas en DOM): Node pide el cuadro, saca la captura y la devuelve para codificar. */
  R.step = async function (i) { await window.pradera.frame(i / cfg.fps, i); return true; };
  R.pushPng = async function (i, b64) {
    var bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (var k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
    var bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    try { hashSource(bmp, i); encode(bmp, i); } finally { bmp.close(); }
    await waitQueue();
    return true;
  };

  R.finish = async function () {
    await enc.flush();
    if (encErr) throw encErr;
    enc.close();
    var audio = null;
    if (mix && aenc) {
      feedAudio(mix.frames, true);
      await aenc.flush();
      if (aErr) throw aErr;
      aenc.close();
      audio = Object.assign({}, audioOut, { chunks: audioOut.chunks() });
      mix = null;
    }
    muxer.finalize();
    var bytes = new Uint8Array(target.buffer), CH = 3 * 262144;
    for (var off = 0; off < bytes.length; off += CH) {
      var part = bytes.subarray(off, Math.min(bytes.length, off + CH)), s = "";
      for (var j = 0; j < part.length; j += 32768) s += String.fromCharCode.apply(null, part.subarray(j, j + 32768));
      await window.__praderaChunk(btoa(s));
    }
    return { bytes: bytes.length, frames: total, codec: codecName, container: "mp4", hashes: hashes, audio: audio };
  };
})();
