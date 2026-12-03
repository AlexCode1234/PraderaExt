// Publicaciones en CADA tema (anime, neon-nocturno, pixel-art, plastilina: claro y oscuro; y el nativo de VS Code claro y oscuro): capturas + contraste medido de los colores de marca.
// Uso: node scripts/capturar-publicaciones-temas.mjs [carpeta de salida]. Usa test/vista-publicaciones.html (webview REAL + motor de temas REAL), Chrome/Edge sin cabeza, 127.0.0.1.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import puppeteer from "puppeteer-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.resolve(process.argv[2] ?? path.join(root, "test", ".out", "capturas-publicaciones-temas"));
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
const exe = [process.env.PRADERA_BROWSER, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].filter(Boolean).find(p => fs.existsSync(p));
if (!exe) throw new Error("No encuentro Chrome ni Edge");
const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-first-run", "--hide-scrollbars", "--force-color-profile=srgb"] });
const COMBOS = [["anime", "claro"], ["anime", "oscuro"], ["neon-nocturno", "claro"], ["neon-nocturno", "oscuro"], ["pixel-art", "claro"], ["pixel-art", "oscuro"], ["plastilina", "claro"], ["plastilina", "oscuro"], ["nativo", "claro"], ["nativo", "oscuro"]];
const ESCENAS = ["bandeja", "detalle", "publicadas"];
const medidas = {}, errores = [];
try {
  for (const [tid, modo] of COMBOS) for (const escena of ESCENAS) {
    const nombre = `pub-${tid}-${modo}-${escena}`;
    const page = await browser.newPage();
    page.on("pageerror", e => errores.push(nombre + ": " + e.message)); page.on("console", m => { if (m.type() === "error") errores.push(nombre + ": " + m.text()); });
    await page.setViewport({ width: 1320, height: 830, deviceScaleFactor: 1 });
    await page.goto(`${base}/test/vista-publicaciones.html?tema=${modo}&escena=${escena}${tid === "nativo" ? "" : "&tid=" + tid}`);
    await page.waitForFunction("window.__listo === true", { timeout: 30000 });
    await new Promise(r => setTimeout(r, 250));
    await page.screenshot({ path: path.join(out, nombre + ".png") });
    medidas[nombre] = await page.evaluate(() => {
      const num = s => (s.match(/[\d.]+/g) || []).map(Number);
      const rgba = c => { const [r, g, b, a = 1] = num(c); return { r, g, b, a }; };
      const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
      const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
      const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      const fondo = e => { let c = { r: 255, g: 255, b: 255, a: 1 }; const cadena = []; for (let n = e; n; n = n.parentElement) cadena.push(n); for (const n of cadena.reverse()) { const b = rgba(getComputedStyle(n).backgroundColor); if (b.a > 0) c = over(b, c); } return c; };
      const res = {};
      for (const [k, sel] of [["linkedin", ".pub-logo-linkedin"], ["instagram", ".pub-logo-instagram"], ["youtube", ".pub-logo-youtube"], ["facebook", ".pub-logo-facebook"], ["pestana-activa", ".pub-tabs button.on"], ["canal-publicada", ".pub-canal-publicada .pub-canal-marca, .pub-canal-v-publicada .pub-canal-marca"], ["limpio-pub", ".limpio-pub"]]) {
        const e = document.querySelector(sel); if (!e) continue;
        const col = rgba(getComputedStyle(e).color), bg = fondo(e);
        res[k] = { color: getComputedStyle(e).color, contraste: +cr(over(col, bg), bg).toFixed(2) };
      }
      const cs = getComputedStyle(document.documentElement);
      res.tokens = Object.fromEntries(["--marca-linkedin", "--marca-instagram", "--marca-youtube", "--marca-facebook", "--vio-fill", "--on-vio", "--pill"].map(t => [t, cs.getPropertyValue(t).trim()]));
      return res;
    });
    await page.close();
  }
} finally { await browser.close(); srv.close(); }
fs.writeFileSync(path.join(out, "mediciones-temas.json"), JSON.stringify(medidas, null, 2));
const filas = [];
for (const [n, m] of Object.entries(medidas)) for (const [k, v] of Object.entries(m)) if (k !== "tokens" && v.contraste !== undefined) filas.push([n, k, v.contraste]);
const bajos = filas.filter(f => f[2] < 4.5);
console.log(`${Object.keys(medidas).length} capturas en ${out}; ${filas.length} mediciones de contraste; menores a 4,5: ${bajos.length}`);
for (const f of bajos) console.log("BAJO", f.join(" · "));
const porClave = {}; for (const [n, k, c] of filas) { const t = n.split("-").slice(1, -1).join("-"); (porClave[k] ??= {})[t] = Math.min(porClave[k][t] ?? 99, c); }
console.log(JSON.stringify(porClave));
console.log(errores.length ? errores : "sin errores de consola");
