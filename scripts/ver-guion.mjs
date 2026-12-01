// Dibuja cuadros de un guion (o de todos los estilos) a PNG, con el mismo código del render, para revisarlos a ojo y medir la zona segura.
//   node scripts/ver-guion.mjs estilos <carpeta> [aspecto=9:16]          → el formato nativo de cada estilo, 3 instantes
//   node scripts/ver-guion.mjs formatos <estilo> <carpeta> [aspecto]     → cada formato con el estilo dado
//   node scripts/ver-guion.mjs archivo <guion.json> <carpeta> [t1,t2,…]  → un guion tuyo
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const [modo, a, b, c] = process.argv.slice(2);
if (!modo) { console.error("uso: node scripts/ver-guion.mjs estilos <carpeta> [aspecto] | formatos <estilo> <carpeta> [aspecto] | archivo <guion.json> <carpeta> [t1,t2]"); process.exit(2); }
const outJs = path.resolve("test/.out/guion-cli.cjs");
await esbuild.build({ entryPoints: ["src/runner/video.ts"], bundle: true, platform: "node", format: "cjs", target: "node18", outfile: outJs, logLevel: "warning" });
const require = createRequire(import.meta.url);
const { probeGuiones } = require(outJs);
const G = require(path.resolve("test/.out/guion-cli.cjs"));
const gj = await esbuild.build({ entryPoints: ["src/runner/guion.ts"], bundle: true, platform: "node", format: "cjs", target: "node18", outfile: path.resolve("test/.out/guion-mod.cjs"), logLevel: "warning" });
const { catalogo, guionDeFormato, validarGuion, compilarGuion } = require(path.resolve("test/.out/guion-mod.cjs"));
const cat = catalogo();
const items = [];
const near = (g) => { const t = compilarGuion(validarGuion(g).guion).total; return [0.25, 0.6, 0.92].map(f => Math.round(t * f * 10) / 10); };
if (modo === "estilos") {
  const asp = b || "9:16";
  for (const e of Object.values(cat.estilos)) { const g = guionDeFormato(e.formatoNativo, e.datosMuestra, { estilo: e.id, aspecto: asp }); items.push({ guion: g, times: near(g), pngDir: a, pngBase: `${e.id}-${asp.replace(":", "x")}` }); }
} else if (modo === "formatos") {
  const asp = c || "9:16";
  for (const f of Object.values(cat.formatos)) { const g = guionDeFormato(f.id, undefined, { estilo: a, aspecto: asp }); items.push({ guion: g, times: near(g), pngDir: b, pngBase: `${a}-${f.id}-${asp.replace(":", "x")}` }); }
} else {
  const g = JSON.parse(fs.readFileSync(a, "utf8")); items.push({ guion: g, times: (c || "").split(",").filter(Boolean).map(Number).concat(c ? [] : near(g)), pngDir: b, pngBase: path.basename(a, ".json") });
}
const { results, blocked, fonts } = await probeGuiones(items);
console.log("fuentes:", fonts.join(", "), "· peticiones bloqueadas:", blocked.length);
results.forEach((r, i) => {
  const sg = r.layout?.seguro;
  const fuera = sg ? r.frames.flatMap(f => f.rects.filter(q => q.a > 0.02 && (q.x < sg.x - 2 || q.y < sg.y - 2 || q.x + q.w > sg.x + sg.w + 2 || q.y + q.h > sg.y + sg.h + 2)).map(q => `${f.t}s «${q.t.slice(0, 24)}»`)) : [];
  console.log(r.ok ? "ok " : "ERR", items[i].pngBase, r.error || "", r.frames.map(f => f.png && path.basename(f.png)).join(" "), fuera.length ? "· FUERA de zona: " + fuera.slice(0, 4).join("; ") : "");
});
