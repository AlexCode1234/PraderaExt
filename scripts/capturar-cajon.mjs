// Cajón «Plantillas» a distintas alturas y anchos: mide dónde queda cada bloque y deja capturas. Uso: node scripts/capturar-cajon.mjs [carpeta] [etiqueta]
// Necesita Chrome/Edge y `npm run build`. Corre contra 127.0.0.1 con el host simulado (test/preview.html).
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.resolve(process.argv[2] ?? path.join(root, "test", ".out", "cajon")), etiqueta = process.argv[3] ?? "";
fs.mkdirSync(out, { recursive: true });
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".glb": "model/gltf-binary", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const exe = [process.env.PRADERA_BROWSER, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].filter(Boolean).find(p => fs.existsSync(p));
if (!exe) throw new Error("No encuentro Chrome ni Edge");
const srv = http.createServer((q, r) => {
  const p = path.join(root, decodeURIComponent((q.url ?? "/").split("?")[0]));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": MIME[path.extname(p)] ?? "application/octet-stream", "cache-control": "no-store" }); fs.createReadStream(p).pipe(r);
});
await new Promise(r => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;
const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-first-run", "--hide-scrollbars", "--force-color-profile=srgb"] });
const medidas = {}, errores = [];
try {
  for (const [w, h] of [[900, 360], [900, 420], [900, 540], [900, 800], [400, 420], [400, 700]]) {
    const page = await browser.newPage();
    page.on("pageerror", e => errores.push(e.message)); page.on("console", m => { if (m.type() === "error") errores.push(m.text()); });
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    await page.goto(`${base}/test/preview.html?quieto`);
    await page.waitForFunction("!document.querySelector('#load')", { timeout: 60000 });
    await sleep(900);
    await page.click("#bTpl"); await sleep(700);
    const m = await page.evaluate(() => {
      const r = s => { const e = document.querySelector(s); if (!e) return null; const q = e.getBoundingClientRect(); return { top: Math.round(q.top), bottom: Math.round(q.bottom), h: Math.round(q.height) }; };
      const d = document.querySelector("#drawer"), b = d.querySelector(".dbody"), l = document.querySelector("#tLista");
      const vis = e => { const q = e.getBoundingClientRect(), dr = b.getBoundingClientRect(); return q.height > 0 && q.bottom > dr.top && q.top < dr.bottom; };
      return { vh: innerHeight, drawer: r("#drawer"), head: r("#drawer .dhead"), tools: r("#drawer .dtools"), search: r("#drawer .dsearch"), body: r("#drawer .dbody"),
        scrollDrawer: d.scrollHeight - d.clientHeight, scrollBody: b.scrollHeight - b.clientHeight, tarjetasVisibles: [...l.querySelectorAll("details.tcard")].filter(vis).length,
        encabezados: [...l.querySelectorAll(".acc-b")].filter(vis).length, bodyDentro: b.getBoundingClientRect().bottom <= d.getBoundingClientRect().bottom + 1 && b.getBoundingClientRect().top < d.getBoundingClientRect().bottom - 60 };
    });
    medidas[`${w}x${h}`] = m;
    await page.screenshot({ path: path.join(out, `cajon${etiqueta}-${w}x${h}.png`) });
    await page.close();
  }
} finally { await browser.close(); srv.close(); }
console.log(JSON.stringify(medidas, null, 1)); console.log(errores.length ? errores : "sin errores de consola");
