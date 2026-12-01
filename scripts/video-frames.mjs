// Abre un MP4 en el navegador sin cabeza, salta a varios instantes y guarda capturas PNG (para revisar un render a ojo).
//   node scripts/video-frames.mjs <video.mp4> <carpeta> <t1,t2,…> [ancho=540] [porFila=0 → además arma una hoja de contacto .jpg]
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [mp4, dir, times, w = "540", row = "0"] = process.argv.slice(2);
const perRow = Number(row) || 0, shots = [];
if (!mp4 || !dir || !times) { console.error("uso: node scripts/video-frames.mjs <video.mp4> <carpeta> <t1,t2,…> [ancho]"); process.exit(2); }
const exe = ["C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find(p => fs.existsSync(p));
fs.mkdirSync(dir, { recursive: true });
const html = path.join(dir, "_visor.html");
fs.writeFileSync(html, `<!doctype html><body style="margin:0;background:#000"><video id="v" muted playsinline preload="auto" style="display:block;width:${Number(w)}px" src="${pathToFileURL(path.resolve(mp4)).href}"></video></body>`);
const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--allow-file-access-from-files", "--autoplay-policy=no-user-gesture-required"] });
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(html).href);
  const meta = await page.evaluate(() => new Promise((res, rej) => {
    const v = document.getElementById("v");
    const ok = () => res({ duration: v.duration, width: v.videoWidth, height: v.videoHeight });
    if (v.readyState >= 1) ok(); else { v.onloadedmetadata = ok; v.onerror = () => rej(new Error("no se pudo abrir el video: " + (v.error && v.error.message))); }
  }));
  console.log(JSON.stringify(meta));
  const h = Math.round(Number(w) * meta.height / meta.width);
  await page.setViewport({ width: Number(w), height: h, deviceScaleFactor: 1 });
  const base = path.basename(mp4).replace(/\.[^.]+$/, "");
  for (const t of times.split(",").map(Number)) {
    await page.evaluate(tt => new Promise(res => { const v = document.getElementById("v"); v.onseeked = () => requestAnimationFrame(() => requestAnimationFrame(res)); v.currentTime = Math.min(tt, v.duration - 0.02); }), t);
    const f = path.join(dir, `${base}-${String(t.toFixed(2)).padStart(5, "0")}.png`);
    await page.screenshot({ path: f, clip: { x: 0, y: 0, width: Number(w), height: h } });
    console.log(f); shots.push(f);
  }
  if (perRow > 0) {   // hoja de contacto: todas las capturas en una sola imagen
    const rows = Math.ceil(shots.length / perRow);
    await page.setViewport({ width: Number(w) * Math.min(perRow, shots.length), height: h * rows, deviceScaleFactor: 1 });
    await page.setContent(`<body style="margin:0;background:#000;font-size:0">${shots.map(s => `<img width="${Number(w)}" height="${h}" src="${pathToFileURL(path.resolve(s)).href}">`).join("")}</body>`, { waitUntil: "load" });
    const sheet = path.join(dir, `${base}-hoja.jpg`);
    await page.screenshot({ path: sheet, type: "jpeg", quality: 82 });
    console.log(sheet);
  }
} finally { await browser.close(); fs.rmSync(html, { force: true }); }
