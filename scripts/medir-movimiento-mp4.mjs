// «movimiento-real» sobre un MP4 YA HECHO (sin guion): para comparar videos viejos con los nuevos con la MISMA medida.
// Lee cuadros del MP4 con el Chrome del motor (sin ffmpeg), arma miniaturas de luminancia (las mismas de la hoja), tapa la franja de subtítulos (cambia con la
// voz, no es «algo que actúa») y, por escena, cuenta los pares (t, t + 0,2 s) cada 0,4 s cuyo cambio NO se explica con una traslación/escala global (cámara):
// residualAlineado de media/video/pradera-analisis.js. Las escenas salen de la dirección del día (--direccion=…-direccion.txt) o de un JSON [{ini, dur}].
//   node scripts/medir-movimiento-mp4.mjs <video.mp4> (--direccion=<txt> | --escenas=<json>) [--franja=0.74]
import { build } from "esbuild";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), req = createRequire(import.meta.url);
const arg = (n, d) => (process.argv.find(a => a.startsWith(`--${n}=`)) ?? "").slice(n.length + 3) || d;
const mp4 = path.resolve(process.argv[2] ?? ""); if (!fs.existsSync(mp4)) { console.error("falta el MP4"); process.exit(2); }
const AN = req(path.join(root, "media/video/pradera-analisis.js")), MOV = AN.MOV, franja = Number(arg("franja", "0.74"));
let escenas;
if (arg("escenas")) escenas = JSON.parse(fs.readFileSync(arg("escenas"), "utf8")).map((e, i) => ({ escena: i + 1, formato: e.formato ?? "?", ini: e.ini, dur: e.dur }));
else if (arg("direccion")) escenas = [...fs.readFileSync(arg("direccion"), "utf8").matchAll(/ESCENA (\d+) — ([\w-]+) · ([\d.]+) s \(desde ([\d.]+) s\)/g)].map(m => ({ escena: Number(m[1]), formato: m[2], dur: Number(m[3]), ini: Number(m[4]) }));
if (!escenas?.length) { console.error("sin escenas (usa --direccion o --escenas)"); process.exit(2); }
const bundle = path.join(root, "test/.out/medir-mp4.cjs");
fs.mkdirSync(path.dirname(bundle), { recursive: true });
fs.writeFileSync(path.join(root, "test/.out/medir-mp4-entrada.ts"), `export { findBrowser, launchBrowser, closeBrowser, rmProfile } from "../../src/runner/video";`);
await build({ entryPoints: [path.join(root, "test/.out/medir-mp4-entrada.ts")], bundle: true, platform: "node", format: "cjs", alias: { vscode: path.join(root, "test/vscode-stub.ts") }, outfile: bundle, logLevel: "error", external: ["better-sqlite3"] });
const V = req(bundle), live = {}, b = await V.launchBrowser(V.findBrowser(), live, () => false, undefined, "medir el movimiento de un MP4");
try {
  const page = await b.newPage();
  // mismo origen para el video y la página (un file:// deja el lienzo «contaminado» y no se pueden leer sus píxeles): se sirven por intercepción, sin red
  const bytes = fs.readFileSync(mp4);
  await page.setRequestInterception(true);
  page.on("request", rq => {
    const u = rq.url();
    if (u === "http://pradera.local/v.html") return void rq.respond({ status: 200, contentType: "text/html", body: "<!doctype html><video preload=\"auto\" muted></video>" });
    if (u === "http://pradera.local/v.mp4") return void rq.respond({ status: 200, contentType: "video/mp4", body: bytes });
    void rq.abort("blockedbyclient");
  });
  await page.goto("http://pradera.local/v.html", { waitUntil: "load" });
  const tiempos = [];
  for (const e of escenas) { const fin = e.ini + e.dur - MOV.dt - 0.4; for (let t = e.ini + 0.4; t <= fin + 1e-6; t += MOV.paso) tiempos.push(Math.round(t * 1000) / 1000, Math.round((t + MOV.dt) * 1000) / 1000); }
  const r = await page.evaluate(async (ts, ancho, franja) => {
    const v = document.querySelector("video"); v.muted = true;
    v.src = URL.createObjectURL(await (await fetch("/v.mp4")).blob());       // blob del mismo origen: se puede buscar (seek) y leer sus píxeles
    await new Promise((res, rej) => { v.addEventListener("loadeddata", res, { once: true }); v.addEventListener("error", () => rej(new Error("el navegador no pudo decodificar el MP4")), { once: true }); });
    v.pause();
    const W = v.videoWidth, H = v.videoHeight, tw = ancho, th = Math.max(8, Math.round(tw * H / W)), out = [];
    const c0 = document.createElement("canvas"); c0.width = W; c0.height = H; const g0 = c0.getContext("2d");
    for (const t of ts) {
      await new Promise(res => { v.addEventListener("seeked", res, { once: true }); v.currentTime = Math.min(t, v.duration - 0.05); });
      g0.drawImage(v, 0, 0, W, H);
      // la misma miniatura promediada de la hoja (miniSuave): se achica a la mitad varias veces con suavizado alto
      let src = c0, sw = W, sh = H;
      while (sw / 2 >= tw * 1.5) { const c = document.createElement("canvas"); c.width = Math.round(sw / 2); c.height = Math.round(sh / 2); const x = c.getContext("2d"); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high"; x.drawImage(src, 0, 0, c.width, c.height); src = c; sw = c.width; sh = c.height; }
      const k = document.createElement("canvas"); k.width = tw; k.height = th; const g = k.getContext("2d", { willReadFrequently: true }); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, tw, th);
      const d = g.getImageData(0, 0, tw, th).data, lum = [];
      for (let i = 0, j = 0; i < d.length; i += 4, j++) lum.push(Math.floor(j / tw) >= th * franja ? 0 : Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]));       // franja de subtítulos tapada
      out.push(lum);
    }
    return { W, H, tw, th, out, dur: v.duration };
  }, tiempos, MOV.ancho, franja);
  const media = r.out.map(l => l.reduce((a, x) => a + x, 0) / l.length), distintos = new Set(r.out.map(l => l.join(","))).size;
  if (process.argv.includes("--debug")) console.log("luminancia media de los primeros cuadros:", media.slice(0, 8).map(x => x.toFixed(1)).join(" "), "· cuadros distintos:", distintos, "de", r.out.length);
  if (distintos < r.out.length / 4) throw new Error(`el navegador no decodificó el MP4 (solo ${distintos} cuadros distintos de ${r.out.length}): ¿falta el códec H.264 en este Chrome?`);
  let q = 0;
  const med = escenas.map(e => {
    const fin = e.ini + e.dur - MOV.dt - 0.4; let pares = 0, activos = 0, sr = 0;
    for (let t = e.ini + 0.4; t <= fin + 1e-6; t += MOV.paso) { const x = AN.residualAlineado(r.out[q], r.out[q + 1], r.tw, r.th); q += 2; pares++; sr += x.residual; if (x.residual >= MOV.umbral) activos++; }
    return { escena: e.escena, formato: e.formato, dur: e.dur, pares, activos, real: pares ? Math.round(activos / pares * 100) / 100 : 0, residual: pares ? Math.round(sr / pares * 10000) / 10000 : 0 };
  });
  const total = escenas.reduce((a, e) => Math.max(a, e.ini + e.dur), 0), j = AN.juicioMovimiento(med, total);
  const tReal = med.reduce((a, e) => a + e.dur * e.real, 0);
  console.log(JSON.stringify({ video: path.basename(mp4), tamano: `${r.W}x${r.H}`, escenas: med, soloCamara: j.soloCamara, pctTiempoSoloCamara: j.pctTiempo, ok: j.ok, pctTiempoConMovimientoReal: Math.round(tReal / total * 1000) / 10 }, null, 1));
} finally { await V.closeBrowser(b).catch(() => {}); if (live.profile) await V.rmProfile(live.profile); }
