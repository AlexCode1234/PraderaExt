// Captura de la FICHA DEL BOT (panel flotante) con el bot real lunita (test/fixtures/lunita-copia-estado-real.json) en la pradera de prueba (test/preview.html).
// Uso: node scripts/capturar-ficha-bot.mjs <salida> <prefijo antes|despues> [css de comparación: ruta a un webview.css que sirve en lugar del actual]
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import { createRequire } from "node:module"; import { execFileSync } from "node:child_process";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), require = createRequire(path.join(root, "package.json"));
const [salida, prefijo = "despues", cssAntes, escenario = "bot"] = process.argv.slice(2);   // escenario «espera»: la última corrida quedó detenida por una revisión y hay una publicación pendiente fs.mkdirSync(salida, { recursive: true });
const exe = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(p => fs.existsSync(p));
execFileSync(process.execPath, [path.join(root, "esbuild.config.mjs")], { cwd: root, stdio: "ignore" });
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".glb": "model/gltf-binary", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split("?")[0])); if (cssAntes && /[\\/]media[\\/]webview\.css$/.test(f)) f = path.resolve(cssAntes); if (process.env.PRADERA_JS_ANTES && /[\\/]dist[\\/]webview\.js$/.test(f)) f = path.resolve(process.env.PRADERA_JS_ANTES); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": MIME[path.extname(f)] ?? "application/octet-stream", "cache-control": "no-store" }); fs.createReadStream(f).pipe(r); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const port = srv.address().port;
const fx = JSON.parse(fs.readFileSync(path.join(root, "test/fixtures/lunita-copia-estado-real.json"), "utf8"));
const bot = { ...fx.bot, position: [0, 1], pradera: "p1", goal: { text: "que investigue y cree la conexión a LinkedIn", modo: "herramientas", maxVueltas: 10, estado: "detenido", vueltas: [], startedAt: new Date().toISOString() } };
const lastRuns = escenario === "espera" ? { [bot.id]: { runId: "r1", at: new Date(Date.now() - 6 * 60_000).toISOString(), ok: false, error: "La tarjeta desde la que se quería retomar ya no está en el flujo. Revisa la publicación pendiente en Publicaciones y vuelve a aprobar cuando esté lista.", ms: 1200 } } : {};
const pendiente = { id: "pub1", botId: bot.id, bot: bot.name, runId: "r1", stepId: "principal/1", tarjeta: "Publicar", red: "LinkedIn", redElegida: "linkedin", destino: "Cuenta", texto: "x", titulo: "CellGemma predice respuestas celulares", at: new Date().toISOString(), estado: "pendiente", medios: [] };
const base = { templates: fx.templates, lastRuns, modelBase: "../media/models", running: [], connections: [], secrets: {}, praderas: [{ id: "p1", name: "Pradera 1", orden: 0 }], praderaActiva: "p1", bots: [bot] };
const puppeteer = require("puppeteer-core"), wait = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-first-run", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const medidas = {};
try {
  for (const [w, h, nombre] of [[1320, 830, "ancho"], [430, 830, "angosto"]]) {
    const p = await browser.newPage(); await p.setViewport({ width: w, height: h });
    await p.goto(`http://127.0.0.1:${port}/test/preview.html`); await wait(3500);
    await p.evaluate(m => window.postMessage(m, "*"), { type: "state", ...base }); await wait(3500);
    if (escenario === "espera") {   // la pieza pendiente abre Publicaciones (lista con «Abierta»): se captura y se cierra para ver la ficha del bot
      await p.evaluate(m => window.postMessage(m, "*"), { type: "publicaciones", items: [pendiente], marcas: [], agenda: { filas: [], archivadas: [] }, redes: {}, conexiones: {} }); await wait(700);
      await p.screenshot({ path: path.join(salida, `${prefijo}-publicaciones-lista-${nombre}.png`) }); await p.keyboard.press("Escape"); await wait(400);
    }
    const pos = await p.evaluate(() => { const c = [...document.querySelectorAll("#roster *")].find(e => e.children.length === 0 && e.textContent.trim() === "lunita"); if (!c) return null; const r = c.getBoundingClientRect(); return [r.left + 10, r.top + 5]; });
    if (pos) await p.mouse.click(pos[0], pos[1]); const clic = !!pos;
    await wait(700);
    const d = await p.evaluate(() => { const pn = document.querySelector("#panel"), r = pn.getBoundingClientRect(); return { visible: !pn.hidden, ancho: Math.round(r.width), izq: Math.round(r.left), grip: !!document.querySelector(".pgrip:not([hidden])"), sobra: pn.scrollWidth - pn.clientWidth }; });
    medidas[nombre] = { clic, ...d };
    await p.screenshot({ path: path.join(salida, `${prefijo}-ficha-bot-${escenario === "espera" ? "espera-revision" : "lunita"}-${nombre}.png`) });
    if (nombre === "ancho" && d.grip) {   // arrastrar el borde 120 px a la izquierda y comprobar que recuerda el ancho
      const g = await p.evaluate(() => { const r = document.querySelector(".pgrip").getBoundingClientRect(); return [r.left + 5, r.top + 100]; });
      await p.mouse.move(g[0], g[1]); await p.mouse.down(); await p.mouse.move(g[0] - 120, g[1], { steps: 6 }); await p.mouse.up(); await wait(200);
      medidas.arrastre = await p.evaluate(() => ({ ancho: Math.round(document.querySelector("#panel").getBoundingClientRect().width), guardado: (window.__estado ?? null) }));
      await p.screenshot({ path: path.join(salida, `${prefijo}-ficha-bot-lunita-ancho-arrastrada.png`) });
    }
    await p.close();
  }
} finally { await browser.close(); srv.close(); }
console.log(JSON.stringify(medidas));
