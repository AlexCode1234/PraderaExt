// Capturas de Publicaciones con el ESTADO REAL copiado (respaldo de publicaciones.json + cadencia.json + estado mínimo), en Chrome/Edge sin cabeza, contra 127.0.0.1.
// Uso: node scripts/capturar-estado-real.mjs <carpeta del respaldo> <estado-min.json> <carpeta de salida> <prefijo (antes|despues)> [puerto]
// No toca el estado instalado: lee la COPIA; los videos se sirven en SOLO LECTURA desde su ruta guardada si existe (para ver el cuadro del video); nada se escribe fuera de la salida.
// Salida: <prefijo>-<NN>-<pieza>-<ancho|angosto>-<claro|oscuro>.png, piezas.json (la lista «Todas» en orden) y mediciones.json.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import puppeteer from "puppeteer-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [respaldo, minimo, out, prefijo = "despues", puerto = "0"] = process.argv.slice(2);
if (!respaldo || !minimo || !out) { console.error("uso: node scripts/capturar-estado-real.mjs <respaldo> <estado-min.json> <salida> [antes|despues] [puerto]"); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const tmp = path.join(root, "test", ".out", "estado-real-" + prefijo); fs.mkdirSync(tmp, { recursive: true });
await build({ entryPoints: [path.join(root, "test/estado-real-prep.ts")], bundle: true, platform: "node", format: "cjs", outfile: path.join(tmp, "prep.cjs"), logLevel: "warning", alias: { vscode: path.join(root, "test/vscode-stub.ts") } });
await build({ entryPoints: [path.join(root, "test/vista-estado-real.ts")], bundle: true, format: "iife", platform: "browser", target: "es2022", outfile: path.join(tmp, "vista.js"), logLevel: "warning" });
const { execFileSync } = await import("node:child_process");
const vista = path.join(tmp, "vista.json");
console.log(execFileSync(process.execPath, [path.join(tmp, "prep.cjs"), respaldo, minimo, vista], { encoding: "utf8" }).trim());
fs.writeFileSync(path.join(tmp, "vista.html"), `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Publicaciones · estado real</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/media/webview.css">
<style>html,body{margin:0;height:100%;overflow:hidden}body{background:var(--canvas);font-family:var(--font, system-ui, sans-serif);color:var(--ink)}</style></head>
<body><section id="publicaciones" class="ui card" hidden role="dialog" aria-modal="true" aria-labelledby="pubTitle"></section><script src="./vista.js"></script></body></html>`);
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json", ".mp4": "video/mp4" };
const srv = http.createServer((q, r) => {
  const u = new URL(q.url ?? "/", "http://x");
  if (u.pathname === "/__medio") {   // video o imagen de la pieza, SOLO LECTURA, solo dentro de una carpeta «publicaciones/<uuid>/»
    const f = u.searchParams.get("f") ?? "";
    if (!/[\\/]publicaciones[\\/][0-9a-f-]{36}[\\/][^\\/]+\.(mp4|png|jpe?g)$/i.test(f) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    const tam = fs.statSync(f).size, rango = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? ""), a = rango ? +rango[1] : 0, b = rango && rango[2] ? +rango[2] : tam - 1;
    r.writeHead(rango ? 206 : 200, { "content-type": MIME[path.extname(f).toLowerCase()] ?? "image/png", "accept-ranges": "bytes", "content-length": b - a + 1, ...(rango ? { "content-range": `bytes ${a}-${b}/${tam}` } : {}) });
    return fs.createReadStream(f, { start: a, end: b }).pipe(r);
  }
  const p = u.pathname.startsWith("/tmp/") ? path.join(tmp, u.pathname.slice(5)) : path.join(root, decodeURIComponent(u.pathname));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": MIME[path.extname(p)] ?? "application/octet-stream", "cache-control": "no-store" }); fs.createReadStream(p).pipe(r);
});
await new Promise(r => srv.listen(Number(puerto), "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;
const exe = [process.env.PRADERA_BROWSER, "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"].filter(Boolean).find(p => fs.existsSync(p));
if (!exe) throw new Error("No encuentro Chrome ni Edge");
const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-first-run", "--hide-scrollbars", "--force-color-profile=srgb", "--autoplay-policy=no-user-gesture-required"] });
const slug = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 36);
const url = (q = {}) => `${base}/tmp/vista.html?datos=${encodeURIComponent("/tmp/vista.json")}&${new URLSearchParams(q)}`;
const medidas = {};
try {
  // la lista «Todas» en orden
  const pg = await browser.newPage(); await pg.setViewport({ width: 1320, height: 830 });
  await pg.goto(url({ tema: "claro" })); await pg.waitForFunction("window.__listo === true", { timeout: 30000 });
  const piezas = await pg.evaluate(() => window.__piezas()); await pg.close();
  fs.writeFileSync(path.join(out, `${prefijo}-piezas.json`), JSON.stringify(piezas, null, 2));
  console.log("piezas (lista «Todas»):\n  " + piezas.map((t, i) => `${i + 1}. ${t}`).join("\n  "));
  let n = 0;
  for (const [i, titulo] of piezas.entries()) for (const [w, h, ancho] of [[1320, 830, "ancho"], [430, 830, "angosto"]]) for (const tema of ["claro", "oscuro"]) {
    if (ancho === "angosto" && tema === "oscuro") continue;
    const nombre = `${prefijo}-${String(i + 1).padStart(2, "0")}-${slug(titulo)}-${ancho}-${tema}`, errores = [];
    const page = await browser.newPage(); page.on("pageerror", e => errores.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errores.push(m.text()); });
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    await page.goto(url({ tema, pieza: titulo })); await page.waitForFunction("window.__listo === true", { timeout: 30000 }).catch(() => {});
    await new Promise(r => setTimeout(r, 400));
    await page.screenshot({ path: path.join(out, nombre + ".png") });
    medidas[nombre] = { errores, titulo: await page.title(), botonesApagados: await page.evaluate(() => [...document.querySelectorAll("#pubFicha button:disabled, .pb-detalle button:disabled")].map(b => (b.textContent || "").trim()).filter(Boolean)) };
    await page.close(); n++;
  }
  // escenas puntuales (un canal abierto): lo que el autor marcó en sus capturas
  const ESCENAS = [["tiktok-kubernetes", "Kubernetes v1.38", "tiktok"], ["tiktok-probing-dns", "Probing DNS", "tiktok"], ["instagram-bruno", "Exploring File Uploads", "instagram"], ["threads-bruno", "Exploring File Uploads", "threads"], ["linkedin-spark", "Consulta datos distintos", "linkedin"], ["youtube-homura", "El INE ya permite", "youtube"], ["tiktok-bruno", "Exploring File Uploads", "tiktok"]];
  for (const [nombre, titulo, canal] of ESCENAS) for (const [w, h, ancho] of [[1320, 830, "ancho"], [430, 830, "angosto"]]) {
    const page = await browser.newPage(), errores = []; page.on("pageerror", e => errores.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errores.push(m.text()); });
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    await page.goto(url({ tema: "claro", pieza: titulo, canal })); await page.waitForFunction("window.__listo === true", { timeout: 30000 }).catch(() => {});
    await new Promise(r => setTimeout(r, 400));
    const key = `${prefijo}-canal-${nombre}-${ancho}`;
    await page.screenshot({ path: path.join(out, key + ".png") });
    medidas[key] = { errores, titulo: await page.title(), botonesApagados: await page.evaluate(() => [...document.querySelectorAll(".pb-detalle button:disabled")].map(b => (b.textContent || "").trim()).filter(Boolean)) };
    await page.close(); n++;
  }
  console.log(`${n} capturas en ${out}`);
} finally { await browser.close(); srv.close(); }
fs.writeFileSync(path.join(out, `${prefijo}-mediciones.json`), JSON.stringify(medidas, null, 2));
const malos = Object.entries(medidas).filter(([, m]) => m.errores.length);
for (const [k, m] of malos) console.log("CONSOLA", k, JSON.stringify(m.errores));
console.log(malos.length ? "hay errores de consola" : "consola limpia en todas las capturas");
const apagados = Object.entries(medidas).filter(([, m]) => m.botonesApagados.length);
for (const [k, m] of apagados) console.log("BOTONES APAGADOS", k, JSON.stringify(m.botonesApagados));
