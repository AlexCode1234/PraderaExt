// Capturas y medición de cuadros por segundo de la pradera en el host simulado (test/preview.html).
// Uso:
//   node scripts/capturar-temas.mjs fps  [etiqueta] [query]    → mide cuadros por segundo (query: p. ej. "tema=pixel-art&modo=claro&quieto")
//   node scripts/capturar-temas.mjs base [salida]              → capturas de la interfaz (editor y cajón) para comparar píxeles
//   node scripts/capturar-temas.mjs temas [carpeta] [filtro]   → capturas de cada tema/modo/estación en docs/capturas/temas (filtro: expresión regular sobre el nombre, p. ej. "^neon|etiquetas")
// Necesita Chrome o Edge instalado y `npm run build` hecho. Todo corre contra 127.0.0.1.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".glb": "model/gltf-binary", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const exe = [process.env.PRADERA_BROWSER, "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"].filter(Boolean).find(p => fs.existsSync(p));
if (!exe) throw new Error("No encuentro Chrome ni Edge");

const srv = http.createServer((q, r) => {
  if (q.url === "/favicon.ico") { r.writeHead(204); return r.end(); }
  const p = path.join(root, decodeURIComponent((q.url ?? "/").split("?")[0]));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": MIME[path.extname(p)] ?? "application/octet-stream", "cache-control": "no-store" }); fs.createReadStream(p).pipe(r);
});
await new Promise(r => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;
const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: [...(process.env.SIN_LIMITE ? ["--disable-frame-rate-limit", "--disable-gpu-vsync"] : []), "--no-first-run", "--hide-scrollbars", "--force-color-profile=srgb", "--ignore-gpu-blocklist", "--enable-webgl", "--use-angle=default", "--enable-unsafe-swiftshader"] });
const errors = [];
async function open(w = 1400, h = 900, query = "") {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text() + " " + (m.location().url ?? "")); });
  await page.goto(`${base}/test/preview.html${query}`);
  await page.waitForFunction("!document.querySelector('#load')", { timeout: 60000 });
  await sleep(1500);
  return page;
}
async function fps(page, ms = 5000) {
  return page.evaluate(ms => new Promise(res => { let n = 0, t0 = performance.now(), worst = 0, last = t0; const tick = t => { n++; worst = Math.max(worst, t - last); last = t; if (t - t0 < ms) requestAnimationFrame(tick); else res({ fps: +(n / ((t - t0) / 1000)).toFixed(1), peorCuadroMs: +worst.toFixed(1) }); }; requestAnimationFrame(tick); }), ms);
}
const mode = process.argv[2] ?? "fps";
try {
  if (mode === "fps") {
    const page = await open(1400, 900, process.argv[4] ? "?" + process.argv[4] : "");
    console.log(JSON.stringify({ etiqueta: process.argv[3] ?? "", ...(await fps(page)), errores: errors }));
  } else if (mode === "base") {
    const out = process.argv[3] ?? path.join(root, "test", ".out", "base"); fs.mkdirSync(out, { recursive: true });
    const page = await open();
    await page.click("#bTpl"); await sleep(600);
    await page.screenshot({ path: path.join(out, "cajon.png"), clip: { x: 900, y: 50, width: 500, height: 840 } });
    await page.evaluate(() => { for (const card of document.querySelectorAll("#drawer .tcard")) { const b = [...card.querySelectorAll("button")].find(x => x.textContent.trim() === "Editar"); if (b) { b.click(); return; } } });
    await page.waitForSelector("#editor .ed-tabs", { timeout: 10000 }); await sleep(800);
    await page.screenshot({ path: path.join(out, "editor.png") });
    console.log("capturas en", out, errors.length ? errors : "sin errores");
  }
  else if (mode === "temas") {
    const out = process.argv[3] ?? path.join(root, "docs", "capturas", "temas"); fs.mkdirSync(out, { recursive: true });
    const only = process.argv[4] ? new RegExp(process.argv[4]) : null;
    const shot = async (name, query, steps) => {
      if (only && !only.test(name)) return;
      const page = await open(1400, 900, "?" + query);
      await steps?.(page);
      await sleep(3500);
      await page.screenshot({ path: path.join(out, name + ".png") });
      await page.close();
      console.log("ok", name);
    };
    const drawer = async page => { await page.click("#bTpl"); await sleep(700); };
    const night = async page => { await page.click("#bNight"); await sleep(400); };
    const editor = async page => { await drawer(page); await page.evaluate(() => { for (const card of document.querySelectorAll("#drawer .tcard")) { const b = [...card.querySelectorAll("button")].find(x => x.textContent.trim() === "Editar"); if (b) { b.click(); return; } } }); await page.waitForSelector("#editor .ed-tabs", { timeout: 10000 }); await sleep(600); };
    const pop = async page => { await page.click("#bTheme"); await sleep(500); };
    await shot("anime-claro", "tema=anime&modo=claro", drawer);
    await shot("anime-claro-editor", "tema=anime&modo=claro", editor);
    await shot("anime-oscuro", "tema=anime&modo=oscuro", async p => { await night(p); await drawer(p); });
    await shot("anime-oscuro-editor", "tema=anime&modo=oscuro", editor);
    await shot("anime-nativo-vscode-oscuro", "tema=anime&modo=nativo&vs=dark", drawer);
    await shot("anime-nativo-vscode-claro", "tema=anime&modo=nativo&vs=light", drawer);
    await shot("neon", "tema=neon-nocturno&modo=oscuro&quieto&pos=-3.4,1.5;2.9,0.4;0.1,3.1", drawer);
    await shot("neon-sin-panel", "tema=neon-nocturno&modo=oscuro&quieto&pos=-3.4,1.5;2.9,0.4;0.1,3.1");
    await shot("neon-editor", "tema=neon-nocturno&modo=oscuro", editor);
    await shot("neon-selector", "tema=neon-nocturno&modo=oscuro", pop);
    for (const e of ["primavera", "verano", "otono", "invierno"]) await shot("estacion-" + e, "tema=anime&modo=claro&estacion=" + e);
    await shot("estacion-otono-neon", "tema=neon-nocturno&modo=oscuro&estacion=otono");
    // temas nuevos: claro, oscuro, editor y una con estación (?quieto: los bots no pasean y la captura es estable)
    for (const [id, est] of [["pixel-art", "invierno"], ["plastilina", "primavera"]]) {
      await shot(id + "-claro", `tema=${id}&modo=claro&quieto`, drawer);
      await shot(id + "-oscuro", `tema=${id}&modo=oscuro&quieto`, async p => { await night(p); await drawer(p); });
      await shot(id + "-editor", `tema=${id}&modo=claro&quieto`, editor);
      await shot(id + "-editor-oscuro", `tema=${id}&modo=oscuro&quieto`, editor);
      await shot(id + "-estacion-" + est, `tema=${id}&modo=claro&estacion=${est}&quieto`);
    }
    // tres bots juntos: las etiquetas no se encimen (compactas o subidas con hilo)
    for (const id of ["anime", "pixel-art", "plastilina", "neon-nocturno"]) await shot("etiquetas-tres-bots-" + id, `tema=${id}&modo=${id === "neon-nocturno" ? "oscuro" : "claro"}&quieto&juntos`);
    console.log(errors.length ? errors : "sin errores");
  }
} finally { await browser.close(); srv.close(); }
