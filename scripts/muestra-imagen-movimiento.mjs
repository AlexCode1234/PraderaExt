// Muestra del movimiento CON SENTIDO de «imagen-fondo» (parallax 2.5D: sujeto recortado + fondo en capas) y del «cta» (animación de marca), 1080x1920.
// Sin IA de texto: el guion es sintético. El recorte del sujeto es el real (rembg + BiRefNet de ~/ia-local; ~45 s en CPU la primera vez, después queda al lado de la imagen).
// Deja el MP4, la hoja de contacto, una hoja con los cuadros de cada escena y la medición de «movimiento-real».
//   node scripts/muestra-imagen-movimiento.mjs --imagen=<png> [--logo=<png>] [--out=<carpeta>] [--ancho=1080]
import { build } from "esbuild";
import path from "node:path";
import fs from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), req = createRequire(import.meta.url);
const arg = (n, d) => (process.argv.find(a => a.startsWith(`--${n}=`)) ?? "").split("=").slice(1).join("=") || d;
const out = path.resolve(arg("out", "~/Pradera/laboratorio/imagen-movimiento")), ancho = Number(arg("ancho", "1080")), alto = Math.round(ancho * 16 / 9);
const imagenOrigen = path.resolve(arg("imagen", "")), logo = arg("logo", "") ? path.resolve(arg("logo", "")) : "";
if (!fs.existsSync(imagenOrigen)) throw new Error("Falta --imagen=<png existente>.");
fs.mkdirSync(out, { recursive: true });
const dirOut = path.join(root, "test/.out"); fs.mkdirSync(dirOut, { recursive: true });
const entrada = path.join(dirOut, "muestra-imagen-movimiento-entrada.ts"), bundle = path.join(dirOut, "muestra-imagen-movimiento.cjs");
fs.writeFileSync(entrada, `export * from "../../src/runner/video"; export * from "../../src/runner/guion"; export { hojaDeContacto } from "../../src/runner/hoja"; export { prepararSujetos } from "../../src/runner/imagenCapas";`);
await build({ entryPoints: [entrada], bundle: true, platform: "node", format: "cjs", alias: { vscode: path.join(root, "test/vscode-stub.ts") }, outfile: bundle, logLevel: "error", external: ["better-sqlite3"] });
const M = req(bundle), cat = M.catalogo();
// la imagen se copia a la carpeta de la muestra: el recorte (<imagen>-sujeto.png) queda aquí y no ensucia la carpeta de origen
const imagen = path.join(out, "escena-imagen.png"); if (!fs.existsSync(imagen)) fs.copyFileSync(imagenOrigen, imagen);
const g = M.validarGuion({ version: 1, aspecto: "9:16", estilo: "neon", fps: 30, subtitulos: { modo: "off" }, ...(logo ? { marca: { logo } } : {}), escenas: [
  { formato: "imagen-fondo", dur: 4.5, camara: "acercar", datos: { texto: "Un robot sin *cabeza*", sub: "y otro que lo mira", imagen } },
  { formato: "cta", dur: 3.5, datos: { texto: "Mira la noticia *completa*", accion: "Ver más", donde: "pradera.cl" } }] }, cat);
if (!g.ok) throw new Error(g.errores.join(" | "));
const guion = g.guion;
const t0 = Date.now(), sj = await M.prepararSujetos(guion, { onLog: l => console.log("  " + l) });
console.log(`recorte: ${sj.segmentadas} nuevo(s), ${sj.reutilizadas} reutilizado(s), modos ${JSON.stringify(sj.modos)}, avisos ${JSON.stringify(sj.avisos)} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
const mp4 = path.join(out, "muestra-imagen-movimiento.mp4"); let ult = -1;
const v = await M.renderVideoDetailed({ scene: "guion", out: mp4, params: { guion }, width: ancho, height: alto, fps: 30, onProgress: (i, n) => { const p = Math.floor(i / n * 10) * 10; if (p !== ult) { ult = p; console.log(`  render ${p}%`); } } });
console.log(`mp4: ${v.path} ${v.seconds} s ${v.width}x${v.height} ${(v.bytes / 1e6).toFixed(1)} MB`);
const hoja = await M.hojaDeContacto(guion, { archivo: path.join(out, "muestra-imagen-movimiento-hoja.jpg"), bytes: v.bytes, n: 12, cols: 4, ancho: 270, cat });
console.log(hoja.metricas.resumen);
const mv = hoja.metricas.reglas.find(r => r.id === "movimiento-real"); console.log("movimiento-real:", mv?.ok, mv?.detalle);
// cuadros de cada escena (los mismos instantes) para mirar el parallax y la animación de marca
const T = [[0, 0.5, 1.2, 1.9, 2.6, 3.4, 4.2], [0.3, 0.7, 1.1, 1.6, 2.2, 2.9, 3.4]], tiempos = []; let ini = 0;
guion.escenas.forEach((e, j) => { T[j].forEach(t => tiempos.push(ini + Math.min(t, e.dur - 0.05))); ini += e.dur; });
const dirCuadros = path.join(out, "cuadros"); fs.rmSync(dirCuadros, { recursive: true, force: true }); fs.mkdirSync(dirCuadros, { recursive: true });
const { results } = await M.probeGuiones(tiempos.map(t => ({ guion, times: [t], width: ancho, height: alto, thumb: { width: 360, height: 640, type: "image/png", dir: dirCuadros, base: `t${String(Math.round(t * 100)).padStart(5, "0")}` } })));
for (const r of results) if (!r.ok) throw new Error(r.error);
console.log("cuadros:", dirCuadros);
