// Capturas y mediciones de Publicaciones con el fixture de 200 bots (test/vista-publicaciones.html), en Chrome/Edge sin cabeza, contra 127.0.0.1.
// Uso: node scripts/capturar-publicaciones.mjs [carpeta de salida] [filtro de escenas]
// Salida: PNG por tamaño × tema × escena y mediciones.json (scroll de página, barra de acciones dentro de la ventana, filas pintadas, contraste).
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import puppeteer from "puppeteer-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.resolve(process.argv[2] ?? path.join(root, "test", ".out", "capturas-publicaciones"));
const solo = process.argv[3] ? new RegExp(process.argv[3]) : null;
fs.mkdirSync(out, { recursive: true });
await build({ entryPoints: [path.join(root, "test/vista-publicaciones.ts")], bundle: true, format: "iife", platform: "browser", target: "es2022", outfile: path.join(root, "test/.out/vista-publicaciones.js"), logLevel: "warning" });
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const srv = http.createServer((q, r) => {
  const p = path.join(root, decodeURIComponent((q.url ?? "/").split("?")[0]));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": MIME[path.extname(p)] ?? "application/octet-stream", "cache-control": "no-store" }); fs.createReadStream(p).pipe(r);
});
await new Promise(r => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;
const exe = [process.env.PRADERA_BROWSER, "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"].filter(Boolean).find(p => fs.existsSync(p));
if (!exe) throw new Error("No encuentro Chrome ni Edge");
const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-first-run", "--hide-scrollbars", "--force-color-profile=srgb"] });
const TAMANOS = [[1320, 830], [1920, 1080]];
const ESCENAS = ["bandeja", "detalle", "juez", "devolver", "lote", "publicadas", "agenda", "praderas", "bots", "buscar", "vacio", "cargando", "error", "angosta"];
const medidas = {};
let n = 0;
try {
  for (const escena of ESCENAS) for (const [w, h] of escena === "angosta" ? [[700, 830]] : escena === "error" || escena === "cargando" ? [TAMANOS[0]] : TAMANOS) for (const tema of ["claro", "oscuro"]) {
    const nombre = `${String(++n).padStart(2, "0")}-${w}x${h}-${tema}-${escena}`;
    if (solo && !solo.test(nombre)) continue;
    const page = await browser.newPage(), errores = [];
    page.on("pageerror", e => errores.push(e.message)); page.on("console", m => { if (m.type() === "error") errores.push(m.text()); });
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    await page.goto(`${base}/test/vista-publicaciones.html?tema=${tema}&escena=${escena === "angosta" ? "detalle" : escena}`);
    await page.waitForFunction("window.__listo === true", { timeout: 30000 });
    await new Promise(r => setTimeout(r, 250));
    await page.screenshot({ path: path.join(out, `${nombre}.png`) });
    medidas[nombre] = { ...(await page.evaluate(() => window.__medir())), errores, titulo: await page.title() };
    await page.close();
  }
} finally { await browser.close(); srv.close(); }
fs.writeFileSync(path.join(out, "mediciones.json"), JSON.stringify(medidas, null, 2));
const malos = Object.entries(medidas).filter(([, m]) => m.scrollPagina > 0 || m.barraDentro === false || m.errores.length || m.menorContraste < 4.5);
console.log(`${Object.keys(medidas).length} capturas en ${out}`);
for (const [k, m] of malos) console.log("REVISAR", k, JSON.stringify({ scroll: m.scrollPagina, barra: m.barraDentro, contraste: m.menorContraste, peores: Object.entries(m.contraste).filter(([, v]) => v < 4.5), errores: m.errores }));
if (!malos.length) console.log("todas: sin scroll de página, barra dentro de la ventana, contraste ≥ 4.5 y sin errores");
