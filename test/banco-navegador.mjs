// Banco de pruebas de la webview de Publicaciones en Chrome/Edge sin cabeza (0.37.13: sacado de unitarios-refresco-publicaciones.mjs para que lo usen las dos baterías).
// Compila `vista` (un .ts que monta la pantalla con dobles del host), la sirve en 127.0.0.1 junto con media/webview.css y abre páginas «?caso=…».
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import { execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url"; import { build } from "esbuild"; import puppeteer from "puppeteer-core";

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const esperar = ms => new Promise(r => setTimeout(r, ms));

/** `vista`: ruta relativa a la raíz del .ts del banco; `carpeta`: subcarpeta de test/.out; `clip`: genera un MP4 de 40 s (ffmpeg) en /tmp/clip.mp4. */
export async function montarBanco({ vista, carpeta, clip = false, alto = 620 }) {
  const tmp = path.join(RAIZ, "test", ".out", carpeta); fs.mkdirSync(tmp, { recursive: true });
  await build({ entryPoints: [path.join(RAIZ, vista)], bundle: true, format: "iife", platform: "browser", target: "es2022", outfile: path.join(tmp, "vista.js"), logLevel: "warning" });
  if (clip) execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=15", "-t", "40", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "ultrafast", path.join(tmp, "clip.mp4")]);
  fs.writeFileSync(path.join(tmp, "vista.html"), `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/media/webview.css"></head><body><section id="publicaciones" class="ui card" hidden></section><script src="/tmp/vista.js"></script></body></html>`);
  const srv = http.createServer((q, r) => { const u = new URL(q.url, "http://x"), p = u.pathname.startsWith("/tmp/") ? path.join(tmp, u.pathname.slice(5)) : path.join(RAIZ, decodeURIComponent(u.pathname)); if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
    const size = fs.statSync(p).size, ext = path.extname(p), tipo = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".mp4": "video/mp4" }[ext] ?? "application/octet-stream", rg = q.headers.range;
    if (rg) { const [a, b] = rg.replace("bytes=", "").split("-"), ini = +a, fin = b ? +b : size - 1; r.writeHead(206, { "content-type": tipo, "content-range": `bytes ${ini}-${fin}/${size}`, "accept-ranges": "bytes", "content-length": fin - ini + 1 }); return fs.createReadStream(p, { start: ini, end: fin }).pipe(r); }
    r.writeHead(200, { "content-type": tipo, "accept-ranges": "bytes", "content-length": size }); fs.createReadStream(p).pipe(r); });
  await new Promise(r => srv.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${srv.address().port}`;
  const exe = [process.env.PRADERA_BROWSER, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].filter(Boolean).find(p => fs.existsSync(p));
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-first-run", "--autoplay-policy=no-user-gesture-required"] });
  const abrir = async (caso, ancho = 1200) => { const pg = await browser.newPage(); await pg.evaluateOnNewDocument(() => { try { localStorage.clear(); } catch { /* sin almacenamiento */ } }); pg.on("pageerror", e => { throw e; }); await pg.setViewport({ width: ancho, height: alto }); await pg.goto(`${base}/tmp/vista.html?caso=${caso}`); await pg.waitForFunction("window.__listo === true", { timeout: 20000 }); await esperar(150); return pg; };
  let fallos = 0;
  const t = async (nombre, f) => { try { await f(); console.log("ok   ", nombre); } catch (e) { fallos++; console.log("FALLA", nombre, "-", e.message.split("\n")[0]); } };
  return { base, browser, abrir, t, get fallos() { return fallos; }, cerrar: async () => { await browser.close(); srv.close(); } };
}
