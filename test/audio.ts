/**
 * Pruebas del lote «audio para video» (las llama test/harness.ts): pista de audio en el MP4, música y efectos por código,
 * tarjeta «Texto a voz», sincronía voz ↔ texto y los topes que impiden que un render se quede colgado.
 * NADA sale a internet: la conexión de voz en la nube se prueba con un `fetch` simulado. Las pruebas que necesitan Chrome/Edge
 * o las voces de Windows se OMITEN con un mensaje si no están (no fallan).
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { validateFlow, buildContract, MODULE_CATALOG, catalogoTarjeta } from "../src/agent/contract";
import { loadSkills, matchSkills } from "../src/agent/skills";
import { CARDS } from "../src/catalog";
import { renderVideoDetailed, findBrowser, voiceTimeline, type VideoResult } from "../src/runner/video";
import { synthesizeVoice, audioSecondsOf, audioDuration, toLines, speakable, voiceClips, listSystemVoices, trimWavSilence, type VoiceResult } from "../src/runner/voice";
import { Connections } from "../src/runner/llm";
import { FlowRunner } from "../src/runner/engine";
import { EventEmitter, shown } from "./vscode-stub";
import type { Bot, FlowTemplate, RunEvent } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const reject = async (p: Promise<unknown>) => p.then(() => "", e => String((e as Error).message));
const exists = (f: string) => fs.stat(f).then(() => true, () => false);

/** WAV PCM 16 bits mono con un tono (o silencio si amp = 0). `streaming` deja el tamaño de datos en 0xFFFFFFFF, como hacen algunas APIs. */
function wav(seconds: number, hz = 220, amp = 0.5, rate = 24000, streaming = false): Buffer {
  const n = Math.round(seconds * rate), b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0, "latin1"); b.writeUInt32LE(streaming ? 0xffffffff : 36 + n * 2, 4); b.write("WAVEfmt ", 8, "latin1");
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36, "latin1"); b.writeUInt32LE(streaming ? 0xffffffff : n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * hz * i / rate) * amp * 32767 * Math.min(1, i / 200, (n - i) / 200)), 44 + i * 2);
  return b;
}
/** MP3 de mentira pero bien formado: `frames` cuadros MPEG-1 capa III, 128 kb/s, 44,1 kHz (417 bytes cada uno, 1152 muestras). */
function fakeMp3(frames: number): Buffer {
  const one = Buffer.alloc(417); one[0] = 0xff; one[1] = 0xfb; one[2] = 0x90; one[3] = 0x00;
  return Buffer.concat(Array.from({ length: frames }, () => one));
}
/** Pistas de un MP4 leyendo sus cajas: manejador (vide/soun) y códec de la entrada de muestra. */
function mp4Tracks(b: Buffer): Array<{ handler?: string; codec?: string }> {
  const out: Array<{ handler?: string; codec?: string }> = [];
  const walk = (start: number, end: number, parent: string) => {
    let o = start;
    while (o + 8 <= end) {
      let size = b.readUInt32BE(o), head = 8; const type = b.toString("latin1", o + 4, o + 8);
      if (size === 1) { size = Number(b.readBigUInt64BE(o + 8)); head = 16; } else if (size === 0) size = end - o;
      if (size < head || o + size > end) break;
      if (type === "trak") out.push({});
      if (type === "hdlr" && parent === "mdia" && out.length) out[out.length - 1].handler = b.toString("latin1", o + head + 8, o + head + 12);
      if (type === "stsd" && out.length) out[out.length - 1].codec = b.toString("latin1", o + head + 12, o + head + 16);
      if (["moov", "trak", "mdia", "minf", "stbl"].includes(type)) walk(o + head, o + size, type);
      o += size;
    }
  };
  walk(0, b.length, "");
  return out;
}

interface Probe { audio: boolean; duration?: number; channels?: number; peak?: number; rms?: number; perHalf?: number[]; mediaDuration?: number; error?: string }
/** Abre el MP4 en el navegador sin cabeza y DECODIFICA su audio de verdad (decodeAudioData): duración, pico, RMS total y por medio segundo. */
async function probeAudio(file: string): Promise<Probe> {
  const { default: puppeteer } = await import("puppeteer-core");
  const browser = await puppeteer.launch({ executablePath: findBrowser()!, headless: true, args: ["--mute-audio", "--no-first-run", "--disable-extensions"] });
  try {
    const page = await browser.newPage();
    const b64 = (await fs.readFile(file)).toString("base64");
    return await page.evaluate(async (data: string) => {
      const bin = atob(data), u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const mediaDuration = await new Promise<number>(res => { const v = document.createElement("video"); v.muted = true; v.onloadedmetadata = () => res(v.duration); v.onerror = () => res(-1); v.src = URL.createObjectURL(new Blob([u8], { type: "video/mp4" })); setTimeout(() => res(-2), 8000); });
      let buf: AudioBuffer;
      try { buf = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(u8.buffer.slice(0) as ArrayBuffer); } catch (e) { return { audio: false, mediaDuration, error: String((e as Error)?.message ?? e) }; }
      const n = buf.length, ch: Float32Array[] = []; for (let c = 0; c < buf.numberOfChannels; c++) ch.push(buf.getChannelData(c));
      let peak = 0, sum = 0, acc = 0, cnt = 0; const perHalf: number[] = [], W = buf.sampleRate / 2;
      for (let i = 0; i < n; i++) {
        let e = 0; for (const d of ch) { const a = Math.abs(d[i]); if (a > peak) peak = a; e += d[i] * d[i]; }
        e /= ch.length; sum += e; acc += e; cnt++;
        if (cnt === W || i === n - 1) { perHalf.push(Math.sqrt(acc / cnt)); acc = 0; cnt = 0; }
      }
      return { audio: true, duration: buf.duration, channels: buf.numberOfChannels, peak, rms: Math.sqrt(sum / n), perHalf, mediaDuration };
    }, b64);
  } finally {
    const proc = browser.process();
    await Promise.race([browser.close().catch(() => undefined), new Promise(r => setTimeout(r, 5000))]);
    try { if (proc && proc.exitCode === null) proc.kill(); } catch { /* ya salió */ }
  }
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

export async function audioTests(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  console.log("audio para video");
  const dir = path.join(tmp, "audio"); await fs.mkdir(dir, { recursive: true });

  // ---------------------------------------------------------------- plantilla, catálogo, contrato y validación
  {
    const tpl = JSON.parse(await fs.readFile(path.join(root, "templates", "video-narrado.flow.json"), "utf8")) as FlowTemplate;
    eq("la plantilla video-narrado valida", validateFlow(tpl), null);
    const vid = tpl.steps[3] as unknown as { scene: string; voice: string; music: string; sfx: string };
    ok("video-narrado: guion por IA → texto a voz por líneas → video con voz, música y efectos → aviso", tpl.steps.map(s => s.kind).join(">") === "trigger>llm>voice>video>notify" && vid.scene === "texto-cinetico" && vid.voice === "{{steps.voz}}" && vid.music === "generada" && vid.sfx === "si", JSON.stringify(vid));
    const card = CARDS.find(c => c.kind === "voice");
    ok("catálogo: tarjeta Texto a voz en Inteligencia, marcada como escritura, con voz elegible", card?.label === "Texto a voz" && card.group === "Inteligencia" && card.writes === true && card.fields.some(f => f.key === "connection" && f.type === "voiceConnection") && card.fields.some(f => f.key === "lines"));
    const vcard = CARDS.find(c => c.kind === "video");
    ok("catálogo: la tarjeta de video ofrece voz, música (con ánimo), volumen y efectos", ["voice", "music", "mood", "musicFile", "musicGain", "sfx"].every(k => vcard?.fields.some(f => f.key === k)));
    const contract = buildContract({ mcpLines: [], skills: [], facts: [], context: {}, templates: [], bots: [] });
    ok("el contrato del agente explica la tarjeta voice y el audio del video", /- voice\s+\{lines \| text/.test(MODULE_CATALOG) && /music = "generada"/.test(MODULE_CATALOG) && /"lines"/.test(catalogoTarjeta("voice")), MODULE_CATALOG.match(/- voice[^\n]*/)?.[0] ?? "sin voice");
    const base = (step: Record<string, unknown>) => ({ schema: "pradera.flow/1", id: "x", name: "X", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "s", title: "s", ...step }] });
    ok("tarjeta voice sin nada que narrar no valida", /le falta qué narrar/.test(validateFlow(base({ kind: "voice", path: "~/v" })) ?? ""));
    ok("tarjeta voice sin path no valida", /le falta "path"/.test(validateFlow(base({ kind: "voice", lines: ["hola"] })) ?? ""));
    eq("tarjeta voice con líneas valida", validateFlow(base({ kind: "voice", lines: "{{steps.guion}}", path: "~/v" })), null);
    ok("video con música desconocida no valida", /música desconocida/.test(validateFlow(base({ kind: "video", scene: "texto-cinetico", path: "~/v.mp4", music: "radio" })) ?? ""));
    ok("video con ánimo desconocido no valida", /ánimo de música desconocido/.test(validateFlow(base({ kind: "video", scene: "texto-cinetico", path: "~/v.mp4", music: "generada", mood: "furioso" })) ?? ""));
    ok("video con música de archivo sin archivo no valida", /archivo de música/.test(validateFlow(base({ kind: "video", scene: "texto-cinetico", path: "~/v.mp4", music: "archivo" })) ?? ""));
    const skills = await loadSkills(path.join(root, "skills"), path.join(tmp, "no-existe"));
    const sk = skills.find(s => s.id === "video");
    ok("la skill de video calza con un pedido de narración y explica voz, ánimo y límites", matchSkills(skills, "quiero un video narrado con música").some(s => s.id === "video") && /"kind":"voice"/.test(sk?.body ?? "") && /Cómo elegir `mood`/.test(sk?.body ?? "") && /Límites del audio/.test(sk?.body ?? ""));
  }

  // ---------------------------------------------------------------- piezas puras: duración de archivos, líneas, línea de tiempo
  {
    eq("duración de un WAV leída de su cabecera", audioSecondsOf(wav(1.5)), 1.5);
    eq("duración de un WAV «de transmisión» (tamaño 0xFFFFFFFF en la cabecera)", audioSecondsOf(wav(0.75, 220, 0.5, 24000, true)), 0.75);
    eq("duración de un MP3 contando sus cuadros (100 cuadros de 1152 muestras a 44,1 kHz)", audioSecondsOf(fakeMp3(100)), Math.round(100 * 1152 / 44100 * 1000) / 1000);
    eq("un archivo que no es audio no tiene duración", audioSecondsOf(Buffer.from("esto no es audio, es texto plano y nada más")), undefined);
    const padded = Buffer.concat([wav(0.2, 220, 0).subarray(0, 44), wav(0.2, 220, 0).subarray(44), wav(1, 220, 0.5).subarray(44), wav(0.5, 220, 0).subarray(44)]);
    padded.writeUInt32LE(padded.length - 8, 4); padded.writeUInt32LE(padded.length - 44, 40);
    const cut = trimWavSilence(padded), cutS = audioSecondsOf(cut) ?? 0;
    ok("recorte de silencios: un WAV con 0,2 s de silencio antes y 0,5 s después queda en la voz más un margen corto", audioSecondsOf(padded) === 1.7 && cutS > 1.1 && cutS < 1.16 && cut.toString("latin1", 0, 4) === "RIFF", String(cutS));
    ok("recorte de silencios: un WAV que es puro silencio o que no tiene silencio no se toca", trimWavSilence(wav(0.5, 220, 0)).length === wav(0.5, 220, 0).length && trimWavSilence(Buffer.from("no es wav")).toString() === "no es wav");
    ok("medir un archivo que no existe: error claro", /No existe el archivo de audio/.test(await reject(audioDuration(path.join(dir, "nada.wav")))));
    eq("líneas desde el JSON que escribe la IA (con cerco de código)", toLines('```json\n["Hola *mundo*", "Segunda frase"]\n```'), ["Hola *mundo*", "Segunda frase"]);
    eq("líneas desde texto con renglones numerados", toLines("1. Uno\n2) Dos\n- Tres\n\n"), ["Uno", "Dos", "Tres"]);
    eq("lo que se le da a leer a la voz no lleva asteriscos ni símbolos", speakable("  Tus precios *suben* mañana #oferta_hoy "), "Tus precios suben mañana oferta hoy");
    const tl = voiceTimeline([2, 1, 3]);
    eq("línea de tiempo: cada línea entra cuando termina la anterior más un respiro, y la duración total sale sola", [tl.marks.map(m => m.at), tl.marks.map(m => m.voz), tl.seconds], [[0.5, 2.95, 4.4], [2, 1, 3], 8.3]);
    await fs.writeFile(path.join(dir, "c1.wav"), wav(1.25)); await fs.writeFile(path.join(dir, "c2.wav"), wav(0.5));
    const res: Partial<VoiceResult> = { archivos: [path.join(dir, "c1.wav"), path.join(dir, "c2.wav")], duraciones: [1.25, 0.5], lineas: ["Uno", "Dos"] };
    eq("la voz del video acepta la salida de «Texto a voz» (también como texto JSON)", (await voiceClips(JSON.stringify(res))).map(c => [path.basename(c.file), c.seconds, c.text]), [["c1.wav", 1.25, "Uno"], ["c2.wav", 0.5, "Dos"]]);
    eq("la voz del video acepta una lista de rutas y mide cada archivo", (await voiceClips([path.join(dir, "c1.wav"), path.join(dir, "c2.wav")])).map(c => c.seconds), [1.25, 0.5]);
    ok("texto a voz sin texto: error claro", /Falta el texto/.test(await reject(synthesizeVoice({ text: "  ", out: path.join(dir, "x.wav") }))));
    ok("texto a voz con demasiadas líneas: error claro", /demasiadas líneas/.test(await reject(synthesizeVoice({ lines: Array.from({ length: 41 }, (_, i) => "línea " + i), out: dir }))));
  }

  // ---------------------------------------------------------------- conexión de voz en la nube (fetch simulado)
  {
    const realFetch = globalThis.fetch; const calls: Array<{ url: string; body: Record<string, unknown>; auth?: string }> = [];
    const mp3 = fakeMp3(80);
    globalThis.fetch = (async (url: string, init: { body: string; headers: Record<string, string> }) => { calls.push({ url: String(url), body: JSON.parse(init.body), auth: init.headers.authorization }); return new Response(new Uint8Array(mp3), { status: 200, headers: { "content-type": "audio/mpeg" } }); }) as never;
    try {
      const state = new Map<string, unknown>([["connections", [{ id: "voz-nube", name: "Voz nube", type: "cloud", provider: "openai", kind: "voice", baseUrl: "https://tts.prueba.test/v1/", model: "tts-x", voice: "nova" }, { id: "texto", name: "Texto", type: "cloud", provider: "openai", model: "gpt" }]]]);
      const conns = new Connections({ globalState: { get: (k: string, d: unknown) => state.get(k) ?? d, update: async (k: string, v: unknown) => { state.set(k, v); } }, secrets: { get: async () => "clave-de-prueba", store: async () => {}, delete: async () => {} } } as never);
      const one = await conns.speech("voz-nube", "Hola mundo");
      eq("voz en la nube: POST {base}/audio/speech con model, voice, input y response_format, y la clave como Bearer", [calls[0].url, calls[0].body, calls[0].auth, one.ext, one.bytes.length], ["https://tts.prueba.test/v1/audio/speech", { model: "tts-x", voice: "nova", input: "Hola mundo", response_format: "mp3" }, "Bearer clave-de-prueba", ".mp3", mp3.length]);
      await conns.speech(undefined, "otra", { voice: "alloy", format: "wav" });
      eq("voz en la nube: sin id usa la primera conexión de voz, y la tarjeta puede cambiar voz y formato", [calls[1].body.voice, calls[1].body.response_format], ["alloy", "wav"]);
      ok("una conexión que no es de voz se rechaza con mensaje claro", /no es una conexión de voz/.test(await reject(conns.speech("texto", "hola"))));
      const r = await synthesizeVoice({ lines: ["Primera *línea*", "Segunda línea"], out: path.join(dir, "nube"), providerName: "Voz nube", speak: t => conns.speech("voz-nube", t) });
      eq("voz en la nube por líneas: un archivo por línea, escrito en disco, con su duración medida", [r.archivos.map(f => path.basename(f)), r.duraciones, r.lineas, r.proveedor, (await fs.readFile(r.archivos[1])).length, calls.at(-1)!.body.input],
        [["linea-01.mp3", "linea-02.mp3"], [2.09, 2.09], ["Primera *línea*", "Segunda línea"], "Voz nube", mp3.length, "Segunda línea"]);
      globalThis.fetch = (async () => new Response(JSON.stringify({ error: { message: "voz no encontrada" } }), { status: 404 })) as never;
      ok("voz en la nube: un error del proveedor llega con su mensaje", /HTTP 404 voz no encontrada/.test(await reject(conns.speech("voz-nube", "hola"))));
    } finally { globalThis.fetch = realFetch; }
  }

  // ---------------------------------------------------------------- voces de Windows
  if (process.platform !== "win32") console.log("  omitida  voces de Windows: este equipo no es Windows");
  else {
    const voices = await listSystemVoices().catch(() => []);
    if (!voices.length) console.log("  omitida  voces de Windows: no hay ninguna voz instalada (o PowerShell no respondió)");
    else {
      console.log("  info  voces instaladas: " + voices.map(v => `${v.name} (${v.culture})`).join(", "));
      const r = await synthesizeVoice({ lines: ["Hola, esto es una *prueba*.", "Segunda línea."], out: path.join(dir, "win") });
      const head = await fs.readFile(r.archivos[0]);
      ok("voz de Windows: un WAV válido por línea, con duración mayor que cero", r.archivos.length === 2 && head.toString("latin1", 0, 4) === "RIFF" && head.toString("latin1", 8, 12) === "WAVE" && r.duraciones.every(d => d > 0.3 && d < 15) && r.total > 0.6, JSON.stringify(r));
      ok("voz de Windows: dice qué voz usó y prefiere una en español si existe", !!r.voz && (!voices.some(v => v.culture.startsWith("es")) || r.idioma.startsWith("es")) && (r.idioma.startsWith("es") ? !r.aviso : /no tiene una voz en español/.test(r.aviso ?? "")), `${r.voz} ${r.idioma} ${r.aviso ?? ""}`);
      // Un texto hostil: si algo de esto se ejecutara, aparecería alguno de los archivos "trampa".
      const t1 = path.join(dir, "trampa1.txt"), t2 = path.join(dir, "trampa2.txt"), t3 = path.join(dir, "trampa3.txt");
      const evil = `Comillas "dobles" y 'simples'; $(New-Item -ItemType File -Path '${t1}') ; \`Set-Content -Path '${t2}' -Value x\`\n& cmd /c "echo x > ${t3}" | %TEMP% \${env:TEMP} @{a=1} --% </speak> fin`;
      const e = await synthesizeVoice({ text: evil, out: path.join(dir, "hostil.wav") });
      ok("texto con comillas, ;, $(), acentos graves y saltos de línea: se narra y NO se ejecuta nada", e.duracion > 1 && (await fs.readFile(e.archivo)).toString("latin1", 0, 4) === "RIFF" && !(await exists(t1)) && !(await exists(t2)) && !(await exists(t3)), JSON.stringify({ d: e.duracion, t1: await exists(t1), t2: await exists(t2), t3: await exists(t3) }));
      const noVoice = await reject(synthesizeVoice({ text: "hola", out: path.join(dir, "no.wav"), voice: "VozQueNoExiste" }));
      ok("una voz que no existe: error claro con las voces que sí hay", noVoice.includes('No hay una voz instalada que se llame "VozQueNoExiste"') && noVoice.includes(voices[0].name), noVoice);
      ok("no quedan archivos temporales de la voz junto a los audios", (await fs.readdir(path.join(dir, "win"))).every(f => /^linea-\d\d\.wav$/.test(f)), (await fs.readdir(path.join(dir, "win"))).join(","));
    }
  }

  // ---------------------------------------------------------------- render con audio (necesita Chrome o Edge)
  if (!findBrowser()) { console.log("  omitida  audio en el video: no hay Chrome ni Edge en este equipo"); return; }
  const small = { width: 160, height: 284, fps: 10 } as const;
  const plain = '<!doctype html><html><body style="margin:0"><canvas id="stage"></canvas><script>var c=document.getElementById("stage"),g;window.pradera={duration:2,setup:function(){g=c.getContext("2d")},frame:function(t){g.fillStyle="#123";g.fillRect(0,0,c.width,c.height);g.fillStyle="#fc4";g.fillRect(t*40,20,20,20)},audio:function(){return{sfx:[{at:0.2,type:"pop"},{at:1,type:"whoosh"},{at:9,type:"hit"},{at:1.2,type:"inventado"}]}}};<\/script></body></html>';
  const R = (o: Partial<Parameters<typeof renderVideoDetailed>[0]> & { out: string }) => renderVideoDetailed({ scene: plain, ...small, normalizarVolumen: false, ...o });

  // sin audio: el archivo sale como siempre, sin pista
  const mute = await R({ out: path.join(dir, "mudo.mp4") });
  eq("sin audio: el MP4 trae solo la pista de video", [mp4Tracks(await fs.readFile(mute.path)).map(t => t.handler), mute.audio], [["vide"], undefined]);
  const noMarks = await R({ out: path.join(dir, "vacio.mp4"), audio: {} });
  eq("audio vacío (sin voz, música ni efectos): tampoco hay pista", [mp4Tracks(await fs.readFile(noMarks.path)).map(t => t.handler), noMarks.audio], [["vide"], undefined]);

  // música generada + efectos
  const a = await R({ out: path.join(dir, "musica.mp4"), seconds: 3, audio: { music: { synth: { mood: "alegre", seed: 5 } }, sfx: [{ at: 0.5, type: "tick" }, { at: 1.5, type: "rise" }] } });
  const ta = mp4Tracks(await fs.readFile(a.path));
  ok("con audio: el MP4 trae pista de video y pista de audio (AAC u Opus)", ta.map(t => t.handler).join() === "vide,soun" && /^(mp4a|Opus)$/.test(ta[1].codec ?? "") && /^(mp4a\.40\.2|opus)$/.test(a.audio?.codec ?? ""), JSON.stringify([ta, a.audio?.codec]));
  console.log(`  info  códec de audio: ${a.audio?.name} (${a.audio?.codec}), ${a.audio?.sampleRate} Hz, ${a.audio?.channels} canales`);
  const pa = await probeAudio(a.path);
  ok("el navegador decodifica la pista: 2 canales, dura lo que el video, hay señal y no satura", pa.audio && pa.channels === 2 && Math.abs((pa.duration ?? 0) - 3) < 0.08 && Math.abs((pa.mediaDuration ?? 0) - 3) < 0.15 && (pa.rms ?? 0) > 0.02 && (pa.peak ?? 9) < 1, JSON.stringify({ ...pa, perHalf: undefined }));
  ok("el video mudo no tiene audio que decodificar", (await probeAudio(mute.path)).audio === false);
  ok("la mezcla que se midió antes de codificar calza con la que se decodifica del archivo (RMS ±25 %)", Math.abs((pa.rms ?? 0) / (a.audio?.rms ?? 1) - 1) < 0.25, `${pa.rms} vs ${a.audio?.rms}`);
  eq("los datos del audio cuentan lo que se mezcló", [a.audio?.sfx, a.audio?.voices.length, a.audio?.song?.mood, a.audio?.song?.seed, a.audio?.seconds, a.audio?.envelope.length], [2, 0, "alegre", 5, 3, 12]);
  ok("el video con audio conserva los mismos cuadros que el mudo (el audio no toca la imagen)", JSON.stringify((await R({ out: path.join(dir, "musica2.mp4"), audio: { music: { synth: { mood: "alegre", seed: 5 } } } })).hashes) === JSON.stringify(mute.hashes));

  // determinismo del sintetizador
  const mk = (seed: number, mood: "alegre" | "tenso" = "alegre") => R({ out: path.join(dir, `s-${mood}-${seed}.mp4`), seconds: 3, audio: { music: { synth: { mood, seed } } } });
  const [s5, s5b, s6, t5] = [await mk(5), await mk(5), await mk(6), await mk(5, "tenso")];
  ok("música: misma semilla y ánimo = exactamente las mismas muestras", s5.audio!.hash === s5b.audio!.hash && JSON.stringify(s5.audio!.envelope) === JSON.stringify(s5b.audio!.envelope), `${s5.audio!.hash} ${s5b.audio!.hash}`);
  ok("música: otra semilla u otro ánimo = otra música", s5.audio!.hash !== s6.audio!.hash && s5.audio!.hash !== t5.audio!.hash && t5.audio!.song!.bpm !== s5.audio!.song!.bpm, `${s5.audio!.hash} ${s6.audio!.hash} ${t5.audio!.hash}`);
  const moods = await Promise.all((["tranquilo", "epico"] as const).map(m => R({ out: path.join(dir, `m-${m}.mp4`), seconds: 2, audio: { music: { synth: { mood: m, seed: 1 } } } })));
  ok("los cuatro ánimos suenan (hay señal) y ninguno satura", [s5, t5, ...moods].every(x => x.audio!.rms > 0.015 && x.audio!.peak <= 0.9), JSON.stringify([s5, t5, ...moods].map(x => [x.audio!.song!.mood, x.audio!.rms, x.audio!.peak])));
  ok("ánimo desconocido: error claro", /ánimo de la música debe ser uno de/.test(await reject(R({ out: path.join(dir, "x.mp4"), audio: { music: { synth: { mood: "furioso" as never } } } }))));

  // efectos que declara la escena
  const fx = await R({ out: path.join(dir, "fx.mp4"), audio: { scene: true } });
  eq("efectos de la escena: suenan los que caen dentro del video y son de un tipo conocido", [fx.audio?.sfx, fx.audio?.music], [2, "ninguna"]);
  ok("los efectos se oyen donde la escena los marca (pop en 0,2 s y whoosh en 1 s) y hay silencio antes", fx.audio!.envelope[0] > 0.004 && fx.audio!.envelope[4] > 0.004 && fx.audio!.envelope[3] < 0.001 && fx.audio!.envelope[7] < 0.001, JSON.stringify(fx.audio!.envelope));
  ok("efecto desconocido en la tarjeta: error claro", /Efecto de sonido desconocido/.test(await reject(R({ out: path.join(dir, "x.mp4"), audio: { sfx: [{ at: 1, type: "bocina" as never }] } }))));
  for (const n of ["camara-pixel", "texto-cinetico", "dato-grande"] as const) {
    const r = await renderVideoDetailed({ scene: n, out: path.join(dir, `esc-${n}.mp4`), ...small, seconds: 4, audio: { scene: true } });
    ok(`la escena ${n} declara sus marcas de sonido y quedan en la pista`, (r.audio?.sfx ?? 0) >= 3 && mp4Tracks(await fs.readFile(r.path)).length === 2, JSON.stringify(r.audio?.sfx));
  }

  // voz + música: ducking, limitador y archivos
  const calla = path.join(dir, "silencio.wav"), tono = path.join(dir, "tono.wav"), fuerte = path.join(dir, "fuerte.wav");
  await fs.writeFile(calla, wav(2, 220, 0)); await fs.writeFile(tono, wav(1, 330, 0.4)); await fs.writeFile(fuerte, wav(1.5, 180, 0.98));
  const duck = (on: boolean) => R({ out: path.join(dir, `duck-${on}.mp4`), seconds: 6, audio: { voice: [{ file: calla, at: 1.5 }], music: { synth: { mood: "tenso", seed: 3 }, duckUnderVoice: on } } });
  const [dOn, dOff] = [await duck(true), await duck(false)];
  const win = (e: number[], a0: number, b0: number) => mean(e.slice(Math.round(a0 * 4), Math.round(b0 * 4)));
  const under = win(dOn.audio!.envelope, 1.75, 3.25) / win(dOff.audio!.envelope, 1.75, 3.25), after = win(dOn.audio!.envelope, 4.25, 4.75) / win(dOff.audio!.envelope, 4.25, 4.75), before = win(dOn.audio!.envelope, 0.5, 1.25) / win(dOff.audio!.envelope, 0.5, 1.25);
  ok("ducking: bajo la voz la música queda a ~30 % (RMS por tramos) y fuera de la voz vuelve a su volumen", under > 0.25 && under < 0.36 && after > 0.97 && after < 1.03 && before > 0.97 && before < 1.03, JSON.stringify({ under, before, after }));
  const pOn = await probeAudio(dOn.path), pOff = await probeAudio(dOff.path);
  const underFile = mean(pOn.perHalf!.slice(4, 6)) / mean(pOff.perHalf!.slice(4, 6));
  ok("ducking: también se mide en el archivo ya codificado", underFile > 0.22 && underFile < 0.4, String(underFile));
  const loud = await R({ out: path.join(dir, "fuerte.mp4"), seconds: 3, audio: { voice: [{ file: fuerte, at: 0.2 }, { file: fuerte, at: 0.25, gain: 1.5 }], music: { synth: { mood: "epico", seed: 2 }, gain: 1, duckUnderVoice: false } } });
  const pl = await probeAudio(loud.path);
  ok("limitador: dos voces fuertes encima de la música no saturan (pico bajo 1,0 también en el archivo)", loud.audio!.peak <= 0.8901 && loud.audio!.limited > 0 && (pl.peak ?? 9) < 1, JSON.stringify([loud.audio!.peak, loud.audio!.limited, pl.peak]));
  const v = await R({ out: path.join(dir, "voz.mp4"), seconds: 3, audio: { voice: [{ file: tono, at: 1 }] } });
  const pv = await probeAudio(v.path);
  ok("voz: el archivo de voz suena en su instante (silencio antes de 1 s, señal entre 1 y 2 s, silencio después)", pv.perHalf![0] < 0.002 && pv.perHalf![1] < 0.01 && pv.perHalf![2] > 0.15 && pv.perHalf![3] > 0.15 && pv.perHalf![5] < 0.002, JSON.stringify(pv.perHalf));
  eq("voz: los datos dicen cuándo entra y cuánto dura cada archivo", v.audio?.voices, [{ at: 1, seconds: 1 }]);
  const withFile = await R({ out: path.join(dir, "archivo.mp4"), seconds: 3, audio: { music: { file: tono, gain: 0.8 } } });
  ok("música desde un archivo: si es más corta que el video se repite", withFile.audio?.music === "archivo" && win(withFile.audio.envelope, 1.25, 2) > 0.05, JSON.stringify(withFile.audio?.envelope));
  ok("archivo de voz que no existe: error claro", /No existe el archivo de voz/.test(await reject(R({ out: path.join(dir, "x.mp4"), audio: { voice: [{ file: path.join(dir, "no-hay.wav"), at: 0 }] } }))));
  ok("archivo que no es audio: error claro", /no es un audio que Pradera sepa leer/.test(await reject(R({ out: path.join(dir, "x.mp4"), audio: { music: { file: path.join(root, "package.json") } } }))));
  await fs.writeFile(path.join(dir, "roto.mp3"), Buffer.from("esto dice ser mp3 pero no lo es"));
  ok("audio dañado: el error dice qué archivo no se pudo leer", /No pude leer el audio "roto\.mp3"/.test(await reject(R({ out: path.join(dir, "x.mp4"), audio: { music: { file: path.join(dir, "roto.mp3") } } }))));
  ok("un render con audio que falla no deja archivos a medias", !(await fs.readdir(dir)).some(f => f.startsWith("x.mp4")));

  // ---------------------------------------------------------------- sincronía voz ↔ texto
  {
    const L = ["Uno *primero* aquí", "Después viene el *segundo*", "Y al final el *tercero*"], durs = [1, 1.5, 0.8];
    const files = await Promise.all(durs.map(async (d, i) => { const f = path.join(dir, `l${i}.wav`); await fs.writeFile(f, wav(d, 200 + i * 80, 0.4)); return f; }));
    const tl = voiceTimeline(durs), fps = 20, fr = (t: number) => Math.round(t * fps);
    // cuadros a revisar: antes de la primera voz, y por cada línea uno a mitad de su voz y uno cerca del final de su tramo
    const mids = tl.marks.map(m => fr(m.at + m.voz * 0.6)), lates = tl.marks.map(m => fr(m.at + m.dur - 0.6)), frames = [fr(0.2), ...mids, ...lates];
    const sync = (lineas: string[], name: string, audio = false) => renderVideoDetailed({ scene: "texto-cinetico", out: path.join(dir, name), width: 216, height: 384, fps, seconds: tl.seconds, params: { lineas, tiempos: tl.marks }, hashFrames: frames,
      ...(audio ? { audio: { voice: files.map((file, i) => ({ file, at: tl.marks[i].at })), scene: true } } : {}) });
    const full = await sync(L, "sync.mp4", true);
    const only = await Promise.all(L.map((l, i) => sync([l, l, l], `sync-${i}.mp4`)));      // referencia: la misma línea en los tres tramos
    eq("sincronía: el video dura lo que suman las voces más los respiros", [full.seconds, full.frames], [tl.seconds, Math.round(tl.seconds * fps)]);
    ok("sincronía: a mitad de cada voz se ve SU línea (mismos píxeles que el video de referencia de esa línea)", tl.marks.every((_, i) => full.hashes[mids[i]] === only[i].hashes[mids[i]] && full.hashes[lates[i]] === only[i].hashes[lates[i]]), JSON.stringify([full.hashes, only.map(o => o.hashes)]));
    ok("sincronía: en ese mismo instante NO se ve ninguna de las otras líneas", tl.marks.every((_, i) => only.every((o, k) => k === i || o.hashes[mids[i]] !== full.hashes[mids[i]])));
    ok("sincronía: antes de que empiece la primera voz no hay texto (igual en todos los videos)", only.every(o => o.hashes[frames[0]] === full.hashes[frames[0]]));
    eq("sincronía: cada voz entra en su marca", full.audio?.voices, tl.marks.map((m, i) => ({ at: m.at, seconds: durs[i] })));
    const p = await probeAudio(full.path);
    // tramos de medio segundo completamente dentro de una voz vs. el respiro inicial (solo efectos suaves)
    ok("sincronía: en el archivo hay voz dentro de cada tramo y casi nada antes de la primera", tl.marks.every(m => p.perHalf![Math.floor((m.at + 0.05) * 2) + (((m.at + 0.05) * 2) % 1 > 0.6 ? 1 : 0)] > 0.05) && p.perHalf![0] < 0.05, JSON.stringify(p.perHalf));
  }

  // ---------------------------------------------------------------- la tarjeta dentro de un flujo real, y la prueba del editor
  {
    const vout = path.join(dir, "flujo-narrado.mp4"), vozDir = path.join(dir, "flujo-voz");
    const tpl: FlowTemplate = { schema: "pradera.flow/1", id: "narrado", name: "Narrado", version: 1, steps: [
      { id: "t", kind: "trigger", title: "a mano", trigger: "manual" },
      { id: "s1", kind: "llm", title: "guion", prompt: "guion", saveAs: "guion" },
      { id: "s2", kind: "voice", title: "narrar", mode: "lineas", lines: "{{steps.guion}}", connection: "voz-falsa", format: "wav", path: vozDir, saveAs: "voz" },
      { id: "s3", kind: "video", title: "video", scene: "texto-cinetico", voice: "{{steps.voz}}", music: "generada", mood: "alegre", musicGain: 0.4, sfx: "si", fps: 10, width: 216, height: 384, path: vout, saveAs: "video" },
      { id: "s4", kind: "notify", title: "avisar", message: "Narrado listo: {{steps.video}} ({{steps.voz.total}} s de voz)" },
    ] as never };
    eq("el flujo narrado valida", validateFlow(tpl), null);
    const bots: Bot[] = [{ schema: "pradera.bot/1", id: "n1", name: "Locutor", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "fake", vars: {}, template: { id: "narrado", version: 1 } }];
    const store = { get bots() { return bots; }, bot: (id: string) => bots.find(x => x.id === id), template: () => tpl, onChange: new EventEmitter<void>().event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async () => {}, secretValues: () => [] };
    const said: string[] = [];
    const conns = { run: async () => '["Hola *mundo*", "Esto es una *prueba* narrada"]', get: () => ({ name: "Voz falsa" }), speech: async (_id: string, text: string, o: { format?: string }) => { said.push(text + "|" + o.format); return { bytes: wav(0.6 + said.length * 0.3, 240, 0.4), ext: ".wav", voice: "falsa", name: "Voz falsa" }; } };
    const runner = new FlowRunner(store as never, conns as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(tmp, "storage"));
    const dry = await runner.test(tpl);
    ok("prueba del editor: las tarjetas voice y video se saltan, no se llama a la voz ni se escribe nada", dry.ok && dry.steps.filter(s => s.skipped).length >= 2 && !said.length && !(await exists(vout)) && !(await exists(vozDir)), JSON.stringify(dry).slice(0, 300));
    const fin = new Promise<RunEvent>(res => { const d = runner.onEvent(ev => { if (ev.type === "run:end") { d.dispose(); res(ev); } }); });
    await runner.run("n1", { type: "manual" }); const end = await fin;
    const made = await fs.readFile(vout).catch(() => Buffer.alloc(0));
    const expect = voiceTimeline([0.9, 1.2]).seconds, p = made.length ? await probeAudio(vout) : { audio: false } as Probe;
    eq("flujo real: la voz recibe las líneas sin asteriscos y en el formato pedido", said, ["Hola mundo|wav", "Esto es una prueba narrada|wav"]);
    ok("flujo real: guion → texto a voz → video narrado con pista de audio, y la duración sale de las voces", end.type === "run:end" && end.ok && mp4Tracks(made).map(t => t.handler).join() === "vide,soun" && p.audio && Math.abs((p.duration ?? 0) - expect) < 0.11 && (await fs.readdir(vozDir)).join() === "linea-01.wav,linea-02.wav" && shown.some(x => x.includes("Narrado listo: " + vout + " (2.1 s de voz)")), JSON.stringify([end, p.duration, expect, shown.slice(-1)]));
    runner.dispose();
  }

  // ---------------------------------------------------------------- un render nunca se queda colgado
  {
    const hang = (where: "setup" | "frame") => '<!doctype html><html><body><canvas id="stage"></canvas><script>window.pradera={duration:1,' + (where === "setup" ? "setup:function(){return new Promise(function(){})}," : "") + "frame:function(){" + (where === "frame" ? "return new Promise(function(){})" : "") + "}};<\/script></body></html>";
    const timed = async (o: Partial<Parameters<typeof renderVideoDetailed>[0]>, name: string) => { const t0 = Date.now(); const msg = await reject(renderVideoDetailed({ scene: hang("setup"), out: path.join(dir, name), ...small, ...o })); return { msg, ms: Date.now() - t0 }; };
    const stall = await timed({ stallMs: 2500 }, "colgado1.mp4");
    ok("escena que nunca termina de prepararse: se detiene sola por falta de avance, con mensaje claro", /dejó de avanzar \(3 s sin progreso al preparar la escena\)/.test(stall.msg) && stall.ms < 25_000, JSON.stringify(stall));
    const stall2 = await timed({ scene: hang("frame"), stallMs: 2500 }, "colgado2.mp4");
    ok("cuadro que nunca termina de dibujarse: también se detiene", /dejó de avanzar .* dibujar los cuadros/.test(stall2.msg) && stall2.ms < 25_000, JSON.stringify(stall2));
    const total = await timed({ timeoutMs: 2000 }, "colgado3.mp4");
    ok("tope total del render: se respeta", /superó el tiempo máximo \(2 s\)/.test(total.msg) && total.ms < 25_000, JSON.stringify(total));
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 1500);
    const cancel = await timed({ signal: ctl.signal }, "colgado4.mp4");
    ok("cancelar un render colgado lo corta de inmediato", /cancelado/.test(cancel.msg) && cancel.ms < 25_000, JSON.stringify(cancel));
    ok("los renders detenidos no dejan archivos", !(await fs.readdir(dir)).some(f => f.startsWith("colgado")));
    const again: VideoResult = await R({ out: path.join(dir, "despues.mp4") });
    ok("después de renders detenidos, el siguiente render funciona normal", again.frames === 20 && again.bytes > 1000);
  }
}
