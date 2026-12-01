// Muestras del kit de animación PK (sin IA: el código de cada escena es examples/kit-animacion/*.js): escenas de 5 s con el renderer real + hoja de contacto.
//   node scripts/muestras-kit.mjs [--solo=monitos-mundo] [--out=C:/Users/<yo>/Pradera/laboratorio/kit]
import { build } from "esbuild";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), req = createRequire(import.meta.url);
const arg = (n, d) => (process.argv.find(a => a.startsWith(`--${n}=`)) ?? "").split("=")[1] ?? d;
const dirOut = path.resolve(arg("out", path.join(os.homedir(), "Pradera", "laboratorio", "kit"))), solo = arg("solo", "");
const bundle = path.join(root, "test/.out/muestras-kit.cjs");
fs.mkdirSync(path.dirname(bundle), { recursive: true });
fs.writeFileSync(path.join(root, "test/.out/muestras-kit-entrada.ts"), `export * from "../../src/runner/video"; export * from "../../src/runner/guion"; export { hojaDeContacto } from "../../src/runner/hoja";`);
await build({ entryPoints: [path.join(root, "test/.out/muestras-kit-entrada.ts")], bundle: true, platform: "node", format: "cjs", alias: { vscode: path.join(root, "test/vscode-stub.ts") }, outfile: bundle, logLevel: "error", external: ["better-sqlite3"] });
const M = req(bundle);
const ESC = [
  { id: "monitos-mundo", estilo: "2d", idea: "Dos monitos en un mundo: uno toma un regalo y se lo ofrece al otro, que se sorprende y celebran.", paleta: { fondo: "#8fd3ff", texto: "#1d2430", acento: "#e85d4a", acento2: "#3f9f9a" }, golpes: [[0, 1.8, "camina y saluda"], [1.8, 3.8, "toma el regalo y lo ofrece"], [3.8, 5, "impacto: se abre y celebran"]] },
  { id: "monitos-desfile", estilo: "2d", idea: "Desfile de seis monitos del rig v2: cruzan caminando en dos filas, uno corre, tres saltan y uno saluda.", paleta: { fondo: "#9fdcff", texto: "#1d2430", acento: "#e85d4a", acento2: "#3f9f9a" }, golpes: [[0, 1.3, "entran caminando"], [1.3, 3.3, "saltos con anticipación"], [3.3, 5, "saludo y salen"]] },
  { id: "papel-sobre-imagen", estilo: "2d", idea: "Papel recortado sobre una foto: la chispa señala lo importante y un busto reacciona.", paleta: { fondo: "#26315f", texto: "#fbf6ea", acento: "#ec7a4f", acento2: "#f6cf55" }, golpes: [[0, 1.8, "entra la chispa y señala"], [1.8, 3.2, "impacto: la flecha llega"], [3.2, 5, "la etiqueta se escribe"]] },
  { id: "quaternius-camina", estilo: "3d", idea: "Un personaje 3D camina por un sendero con la cámara siguiéndolo.", paleta: { fondo: "#bfe6ff", texto: "#1d2430", acento: "#ec7a4f", acento2: "#3f9f9a" }, golpes: [[0, 2, "camina"], [2, 3.6, "la cámara orbita"], [3.6, 5, "llega y ella asiente"]] },
  // collage (2026-11-22): recortes estáticos en stop-motion a 12 fps (salen con --out=C:/Users/<yo>/Pradera/laboratorio/collage)
  { id: "collage-fotos-noticia", estilo: "2d", idea: "Collage de la noticia: tres fotos recortadas (marco con cinta, tijera, papel rasgado con grapa) entran en stop-motion y un titular de letras recortadas.", paleta: { fondo: "#efe5d3", texto: "#3b1f3a", acento: "#e9a7b4", acento2: "#9cc3e0" }, golpes: [[0, 1.4, "entran las fotos"], [1.4, 3, "titular letra por letra"], [3, 5, "la etiqueta y el vaivén"]] },
  { id: "collage-concepto", estilo: "2d", idea: "Collage que explica la fotosíntesis: sol, hoja y agua de papel; flechas de papel crecen hacia la hoja y sale el oxígeno.", paleta: { fondo: "#d5e7f2", texto: "#26315f", acento: "#c8443a", acento2: "#d9a441" }, golpes: [[0, 1.6, "llegan sol, hoja y agua"], [1.6, 3.3, "las flechas crecen"], [3.3, 5, "sale el oxígeno"]] },
].filter(e => !solo || e.id === solo);
fs.mkdirSync(dirOut, { recursive: true });
for (const e of ESC) {
  const codigo = fs.readFileSync(path.join(root, "examples", "kit-animacion", e.id + ".js"), "utf8");
  const guion = { version: 1, aspecto: "9:16", red: "generico", estilo: "neon", fps: 30, direccion: { paleta: e.paleta }, escenas: [{ formato: "simulacion", dur: 5, datos: { idea: e.idea, codigo, estilo: e.estilo, semilla: 7 }, golpes: e.golpes.map(([de, a, que]) => ({ de, a, que })) }], subtitulos: { modo: "off" }, audio: { sfx: "off" } };
  const v = M.validarGuion(guion, M.catalogo());
  if (!v.ok) { console.error(e.id, "guion no válido:", v.errores.join(" ")); process.exitCode = 1; continue; }
  const out = path.join(dirOut, e.id + ".mp4"), t0 = Date.now();
  const r = await M.renderVideoDetailed({ scene: "guion", params: { guion: v.guion }, out, width: 1080, hashFrames: [15, 75, 135], onProgress: (f, n) => { if (f % 50 === 0 || f === n) console.log(`  ${e.id} cuadro ${f}/${n}  ${((Date.now() - t0) / 1000).toFixed(1)} s`); } });
  console.log(JSON.stringify({ id: e.id, path: r.path, size: `${r.width}x${r.height}`, seconds: r.seconds, frames: r.frames, bytes: r.bytes, ms: r.ms, hashes: r.hashes }));
  const hj = await M.hojaDeContacto(v.guion, { archivo: out.replace(/\.mp4$/i, "-hoja.jpg"), bytes: r.bytes });
  console.log(hj.metricas.resumen); console.log("hoja:", hj.hoja);
}
