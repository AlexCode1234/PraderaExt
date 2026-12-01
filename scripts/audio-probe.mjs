// Comprueba el AUDIO de un MP4 de verdad: lo abre en el navegador sin cabeza, decodifica la pista con decodeAudioData y mide.
//   node scripts/audio-probe.mjs <video.mp4> [--json salida.json] [--onset 0.012] [--silence 0.25]
// Entrega: duración, canales, pico, RMS total, RMS por segundo, y los "arranques" (instantes donde el sonido aparece tras un silencio).
// También lee las cajas del MP4 para decir qué pistas trae (video / audio y su códec).
import puppeteer from "puppeteer-core";
import fs from "node:fs";

const args = process.argv.slice(2), pos = [], opt = {};
for (let i = 0; i < args.length; i++) { if (args[i].startsWith("--")) opt[args[i].slice(2)] = args[++i]; else pos.push(args[i]); }
if (!pos.length) { console.error("uso: node scripts/audio-probe.mjs <video.mp4> [--json salida.json] [--onset umbral] [--silence segundos]"); process.exit(2); }
const bytes = fs.readFileSync(pos[0]);

/** Pistas del MP4 según sus cajas: tipo de manejador (vide/soun) y códec de la entrada de muestra. */
function tracks(b) {
  const out = [];
  const walk = (start, end, path) => {
    let o = start;
    while (o + 8 <= end) {
      let size = b.readUInt32BE(o); const type = b.toString("latin1", o + 4, o + 8); let head = 8;
      if (size === 1) { size = Number(b.readBigUInt64BE(o + 8)); head = 16; } else if (size === 0) size = end - o;
      if (size < head || o + size > end) break;
      if (type === "trak") out.push({});
      if (type === "hdlr" && path.endsWith("mdia") && out.length) out[out.length - 1].handler = b.toString("latin1", o + head + 8, o + head + 12);
      if (type === "stsd" && out.length) out[out.length - 1].codec = b.toString("latin1", o + head + 12, o + head + 16);
      if (["moov", "trak", "mdia", "minf", "stbl"].includes(type)) walk(o + head, o + size, path + "/" + type);
      o += size;
    }
  };
  walk(0, b.length, "");
  return out;
}

const exe = ["C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find(p => fs.existsSync(p));
const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--mute-audio"] });
let r;
try {
  const page = await browser.newPage();
  await page.evaluate("window.__b64=''");
  const b64 = bytes.toString("base64"), CH = 4 * 1024 * 1024;
  for (let o = 0; o < b64.length; o += CH) await page.evaluate(p => { window.__b64 += p; }, b64.slice(o, o + CH));
  r = await page.evaluate(async (onsetThr, silenceSec) => {
    const bin = atob(window.__b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    let buf;
    try { buf = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(u8.buffer.slice(0)); } catch (e) { return { audio: false, error: String(e && e.message || e) }; }
    const n = buf.length, sr = buf.sampleRate, ch = [];
    for (let c = 0; c < buf.numberOfChannels; c++) ch.push(buf.getChannelData(c));
    let peak = 0, sum = 0; const perSec = [], w10 = [], W = Math.round(sr * 0.01);
    let accS = 0, cS = 0, acc10 = 0, c10 = 0;
    for (let i = 0; i < n; i++) {
      let e = 0;
      for (const d of ch) { const v = d[i], a = Math.abs(v); if (a > peak) peak = a; e += v * v; }
      e /= ch.length; sum += e; accS += e; cS++; acc10 += e; c10++;
      if (cS === sr || i === n - 1) { perSec.push(Math.round(Math.sqrt(accS / cS) * 1e4) / 1e4); accS = 0; cS = 0; }
      if (c10 === W || i === n - 1) { w10.push(Math.sqrt(acc10 / c10)); acc10 = 0; c10 = 0; }
    }
    // arranques: una ventana de 10 ms sobre el umbral después de `silenceSec` de silencio (bajo un tercio del umbral)
    const onsets = [], need = Math.round(silenceSec / 0.01); let quiet = need;
    for (let i = 0; i < w10.length; i++) {
      if (w10[i] >= onsetThr) { if (quiet >= need) onsets.push(Math.round(i * 0.01 * 1000) / 1000); quiet = 0; }
      else if (w10[i] < onsetThr / 3) quiet++;
    }
    return { audio: true, duration: Math.round(buf.duration * 1000) / 1000, sampleRate: sr, channels: buf.numberOfChannels, peak: Math.round(peak * 1e4) / 1e4, rms: Math.round(Math.sqrt(sum / n) * 1e4) / 1e4, rmsPerSecond: perSec, onsets, rms10ms: w10.map(v => Math.round(v * 1e4) / 1e4) };
  }, Number(opt.onset) || 0.012, Number(opt.silence) || 0.25);
} finally { await browser.close(); }
r.tracks = tracks(bytes); r.bytes = bytes.length;
if (opt.json) fs.writeFileSync(opt.json, JSON.stringify(r));
const { rms10ms, ...show } = r;
console.log(JSON.stringify(show, null, 1));
