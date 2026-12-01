// Muestra de UNA escena «remotion» al ancho del montaje (1080x1920): renderiza el TSX con el estudio, saca sus cuadros, la monta como escena «clip» con el renderer
// real y deja el MP4 + su hoja de contacto con las reglas medidas (composición, movimiento-real…). Sin IA: el TSX es el de la muestra anterior.
//   node scripts/muestra-remotion.mjs [--tsx=C:/Users/<yo>/Pradera/laboratorio/remotion/escena-1.tsx] [--estudio=~/ia-local/remotion-estudio] [--out=…/integra-1122/remotion] [--dur=3.5] [--ancho=1080]
import { build } from "esbuild";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), req = createRequire(import.meta.url);
const arg = (n, d) => (process.argv.find(a => a.startsWith(`--${n}=`)) ?? "").split("=").slice(1).join("=") || d;
const lab = path.join(os.homedir(), "Pradera", "laboratorio");
const tsx = path.resolve(arg("tsx", path.join(lab, "remotion", "escena-1.tsx"))), estudio = path.resolve(arg("estudio", "~/ia-local/remotion-estudio"));
const dirOut = path.resolve(arg("out", path.join(lab, "integra-1122", "remotion"))), dur = Number(arg("dur", "3.5")), ancho = Number(arg("ancho", "1080")), alto = Math.round(ancho * 16 / 9 / 2) * 2;
const bundle = path.join(root, "test/.out/muestra-remotion.cjs");
fs.mkdirSync(path.dirname(bundle), { recursive: true }); fs.mkdirSync(dirOut, { recursive: true });
fs.writeFileSync(path.join(root, "test/.out/muestra-remotion-entrada.ts"), `export * from "../../src/runner/video"; export * from "../../src/runner/guion"; export { hojaDeContacto } from "../../src/runner/hoja"; export { renderRemotion, cuadrosRemotion } from "../../src/runner/remotion";`);
await build({ entryPoints: [path.join(root, "test/.out/muestra-remotion-entrada.ts")], bundle: true, platform: "node", format: "cjs", alias: { vscode: path.join(root, "test/vscode-stub.ts") }, outfile: bundle, logLevel: "error", external: ["better-sqlite3"] });
const M = req(bundle), cfg = { estudio };
const clipMp4 = path.join(dirOut, "escena-remotion.mp4"), t0 = Date.now();
const rr = await M.renderRemotion(cfg, { id: "muestra-integra-1122", tsx: fs.readFileSync(tsx, "utf8"), width: ancho, height: alto, fps: 30, dur, paleta: { fondo: "#101826", texto: "#f4f1ea", acento: "#ffb703", acento2: "#219ebc" }, semilla: 1, out: clipMp4 });
console.log(`clip remotion ${ancho}x${alto}: ${(rr.ms / 1000).toFixed(1)} s`);
const frames = await M.cuadrosRemotion(cfg, clipMp4, path.join(dirOut, "cuadros"));
const poster = frames[0], clips = { [poster]: { fps: 30, frames } };
const guion = { version: 1, titulo: "Muestra remotion", aspecto: "9:16", red: "generico", estilo: "neon", fps: 30, escenas: [{ formato: "clip", planos: false, dur, voz: "El asistente responde con tus *documentos*.", datos: { imagen: poster }, transicion: { tipo: "corte" } }], subtitulos: { modo: "frase" }, audio: { sfx: "off" } };
const v = M.validarGuion(guion, M.catalogo());
if (!v.ok) { console.error("guion no válido:", v.errores.join(" ")); process.exit(1); }
const out = path.join(dirOut, "remotion-montaje.mp4");
const r = await M.renderVideoDetailed({ scene: "guion", params: { guion: v.guion, vozSeg: [], clips }, out, width: ancho });
console.log(JSON.stringify({ path: r.path, size: `${r.width}x${r.height}`, seconds: r.seconds, frames: r.frames, bytes: r.bytes, ms: Date.now() - t0 }));
const hj = await M.hojaDeContacto(v.guion, { archivo: out.replace(/\.mp4$/i, "-hoja.jpg"), bytes: r.bytes, clips });
console.log(hj.metricas.resumen); console.log("hoja:", hj.hoja);
fs.writeFileSync(path.join(dirOut, "metricas.json"), JSON.stringify(hj.metricas, null, 2));
