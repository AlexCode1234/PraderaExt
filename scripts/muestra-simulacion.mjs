// Muestra del formato «simulacion»: gancho con el pong que aprende (el ejemplo del contrato), luego una lámina y el cierre. Hoja de contacto + MP4.
//   node scripts/muestra-simulacion.mjs [--out=ruta.mp4] [--det]
import { build } from "esbuild";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), req = createRequire(import.meta.url);
const arg = (n, d) => (process.argv.find(a => a.startsWith(`--${n}=`)) ?? "").split("=")[1] ?? d;
const out = path.resolve(arg("out", path.join(os.homedir(), "Pradera", "videos", "muestra-simulacion-2026-11-21.mp4")));
const bundle = path.join(root, "test/.out/muestra-simulacion.cjs");
fs.mkdirSync(path.dirname(bundle), { recursive: true });
fs.writeFileSync(path.join(root, "test/.out/muestra-simulacion-entrada.ts"), `export * from "../../src/runner/video"; export * from "../../src/runner/guion"; export { hojaDeContacto } from "../../src/runner/hoja"; export { EJEMPLO_PONG } from "../../src/runner/simulacion";`);
await build({ entryPoints: [path.join(root, "test/.out/muestra-simulacion-entrada.ts")], bundle: true, platform: "node", format: "cjs", alias: { vscode: path.join(root, "test/vscode-stub.ts") }, outfile: bundle, logLevel: "error", external: ["better-sqlite3"] });
const M = req(bundle);
const guion = {
  version: 1, aspecto: "9:16", red: "generico", estilo: "neon", fps: 30,
  direccion: { paleta: { fondo: "#0d0a1f", texto: "#f5f1ff", acento: "#39d0ff", acento2: "#ff4d6d" } },
  escenas: [
    { formato: "simulacion", dur: 6, datos: { idea: "Neuronas en un chip aprenden a jugar pong: la paleta falla, llega una señal de error y en las jugadas siguientes acierta.", rotulo: "Cada *error* le enseña al chip", codigo: M.EJEMPLO_PONG }, golpes: [{ de: 0, a: 2.3, que: "falla dos veces" }, { de: 2.3, a: 4.3, que: "la señal de error corrige" }, { de: 4.3, a: 6, que: "acierta" }], transicion: { tipo: "fundido", dur: 0.4 } },
    { formato: "gancho", dur: 3, camara: "paralaje", datos: { frase: "800 mil neuronas *aprendieron* solas", promesa: "Solo con señales de error" } },
    { formato: "cta", dur: 3, datos: { texto: "Así aprende un chip vivo", accion: "Lee la noticia" } },
  ],
  subtitulos: { modo: "off" }, audio: { sfx: "auto" },
};
const v = M.validarGuion(guion, M.catalogo());
if (!v.ok) { console.error("Guion no válido:", v.errores.join(" ")); process.exit(1); }
fs.mkdirSync(path.dirname(out), { recursive: true });
const t0 = Date.now(), hf = [10, 30, 60, 100, 150];
const r = await M.renderVideoDetailed({ scene: "guion", params: { guion: v.guion }, out, width: 1080, audio: { scene: true }, hashFrames: hf, onProgress: (f, n) => { if (f % 60 === 0 || f === n) console.log(`  cuadro ${f}/${n}  ${((Date.now() - t0) / 1000).toFixed(1)} s`); } });
console.log(JSON.stringify({ path: r.path, size: `${r.width}x${r.height}`, fps: r.fps, seconds: r.seconds, frames: r.frames, bytes: r.bytes, ms: r.ms, hashes: r.hashes }));
const h = await M.hojaDeContacto(v.guion, { archivo: out.replace(/\.mp4$/i, "-hoja.jpg"), bytes: r.bytes });
console.log(h.metricas.resumen); console.log("hoja:", h.hoja, "· ok:", h.metricas.ok);
if (process.argv.includes("--det")) {
  const out2 = path.join(os.tmpdir(), "muestra-simulacion-det.mp4"), r2 = await M.renderVideoDetailed({ scene: "guion", params: { guion: v.guion }, out: out2, width: 1080, audio: { scene: true }, hashFrames: hf });
  console.log("determinismo:", Object.keys(r.hashes).every(k => r.hashes[k] === r2.hashes[k]) ? "IGUALES" : "DISTINTAS"); fs.rmSync(out2, { force: true });
}
