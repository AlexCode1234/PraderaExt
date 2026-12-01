// Guion mixto de 4 escenas en UN solo video: 2 escenas 2D con cámaras nuevas (paralaje, empuje-dato) + 1 escena 3D anime + 1 escena 3D papel.
// Dibuja la hoja de contacto, la mide y renderiza el MP4.
//   node scripts/muestra-mixta.mjs [--out=ruta.mp4] [--aspecto=9:16|16:9] [--ancho=1080] [--det]
import { build } from "esbuild";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), req = createRequire(import.meta.url);
const arg = (n, d) => (process.argv.find(a => a.startsWith(`--${n}=`)) ?? "").split("=")[1] ?? d;
const out = path.resolve(arg("out", path.join(os.homedir(), "Pradera", "videos", "muestra-mixta-2026-11-21.mp4")));
const bundle = path.join(root, "test/.out/muestra-mixta.cjs");
fs.mkdirSync(path.dirname(bundle), { recursive: true });
fs.writeFileSync(path.join(root, "test/.out/muestra-mixta-entrada.ts"), `export * from "../../src/runner/video"; export * from "../../src/runner/guion"; export { hojaDeContacto } from "../../src/runner/hoja"; export { escenaCapa3d } from "../../src/runner/capa3d";`);
await build({ entryPoints: [path.join(root, "test/.out/muestra-mixta-entrada.ts")], bundle: true, platform: "node", format: "cjs", alias: { vscode: path.join(root, "test/vscode-stub.ts") }, outfile: bundle, logLevel: "error", external: ["better-sqlite3"] });
const M = req(bundle);

const aspecto = arg("aspecto", "9:16");
const cielo = { tipo: "forma", forma: "rect", color: "#ffb347", color2: "#6a1b9a", cubrir: true, capa: "fondo", balanceo: 0 };
const guion = {
  version: 1, aspecto, red: "generico", estilo: "neon", fps: 30,
  direccion: { paleta: { fondo: "#120a24", texto: "#fff7e6", acento: "#ffb703", acento2: "#e63946" } },
  escenas: [
    { formato: "gancho", dur: 3, camara: "paralaje", datos: { frase: "Mira esto con *profundidad*", promesa: "Cámara real dentro del video" } },
    M.escenaCapa3d({
      estilo: "anime", impactos: [{ at: 2.0, cuadros: 3 }], velocidad: { modo: "radial", at: 1.7, dur: 1.2, intensidad: 0.9 },
      camara3d: { movimiento: "push-in-overshoot", intensidad: 0.55, mano: 0.4 },
      planos: [cielo, { tipo: "forma", forma: "circulo", color: "#fff3b0", alto: 5.5, x: 4, y: 1.8, capa: "fondo" }, { tipo: "forma", forma: "colina", color: "#2b1a52", ancho: 40, alto: 6, x: 0, y: -3.2, z: -0.3 }, { tipo: "forma", forma: "colina", color: "#120a24", ancho: 44, alto: 4.5, x: 0, y: -5.3, capa: "frente" }],
      modelo: { id: "robot", clip: "celebrate", alto: 3.6, pos: [0, -3.3, 0.03], giro: 150 },
    }, { dur: 3.6, transicion: { tipo: "corte" } }),
    { formato: "dato", dur: 3.4, camara: "empuje-dato", datos: { titular: "Pedidos atendidos este mes", valor: 1280, unidad: "pedidos", serie: [6, 8, 7, 11, 13], etiqueta: "un 18 % más que el mes anterior", pie: "Datos de ejemplo" } },
    M.escenaCapa3d({
      estilo: "papel", camara3d: { movimiento: "truck-der", intensidad: 0.2 },
      planos: [{ tipo: "forma", forma: "rect", color: "#8ecae6", color2: "#e9f5db", cubrir: true, capa: "fondo", balanceo: 0 },
        { tipo: "forma", forma: "circulo", color: "#ffb703", alto: 4, x: -2, y: 3.2, capa: "fondo" }, { tipo: "forma", forma: "nube", color: "#ffffff", alto: 2.2, x: 1.5, y: 4.2, capa: "fondo" },
        { tipo: "forma", forma: "colina", color: "#52b788", ancho: 38, alto: 6, x: 0, y: -2.2, z: -0.35 }, { tipo: "forma", forma: "colina", color: "#2d6a4f", ancho: 38, alto: 6, x: 0, y: -3.4, z: -0.1 },
        { tipo: "forma", forma: "blob", color: "#e63946", motivo: "lunares", alto: 2.2, x: -1.6, y: -1.4, capa: "medio" },
        { tipo: "texto", texto: "PAPEL", color: "#e63946", alto: 1.2, x: 0, y: 1.0, z: -0.05 }, { tipo: "forma", forma: "colina", color: "#1b4332", ancho: 40, alto: 5, x: 0, y: -5.4, capa: "frente" }],
    }, { dur: 3.4 }),
  ],
  subtitulos: { modo: "off" }, audio: { sfx: "auto" },
};
const v = M.validarGuion(guion, M.catalogo());
if (!v.ok) { console.error("Guion no válido:", v.errores.join(" ")); process.exit(1); }
console.log("avisos:", v.avisos.join(" | ") || "(ninguno)");
fs.mkdirSync(path.dirname(out), { recursive: true });
const hojaArchivo = out.replace(/\.mp4$/i, "-hoja.jpg");
const t0 = Date.now();
const r = await M.renderVideoDetailed({ scene: "guion", params: { guion: v.guion }, out, width: Number(arg("ancho", aspecto === "16:9" ? 1920 : 1080)), audio: { scene: true }, hashFrames: [0, 40, 100, 130, 160, 250, 290], onProgress: (f, n) => { if (f % 60 === 0 || f === n) console.log(`  cuadro ${f}/${n}  ${((Date.now() - t0) / 1000).toFixed(1)} s`); } });
console.log(JSON.stringify({ path: r.path, size: `${r.width}x${r.height}`, fps: r.fps, seconds: r.seconds, frames: r.frames, bytes: r.bytes, ms: r.ms, wall_ms: Date.now() - t0, audio: !!r.audio, hashes: r.hashes }));
const h = await M.hojaDeContacto(v.guion, { archivo: hojaArchivo, bytes: r.bytes });
console.log(h.metricas.resumen);
console.log("hoja:", h.hoja, "· ok:", h.metricas.ok);
if (process.argv.includes("--det")) {
  const out2 = path.join(os.tmpdir(), "muestra-mixta-det.mp4"), r2 = await M.renderVideoDetailed({ scene: "guion", params: { guion: v.guion }, out: out2, width: Number(arg("ancho", aspecto === "16:9" ? 1920 : 1080)), audio: { scene: true }, hashFrames: [0, 40, 100, 130, 160, 250, 290] });
  console.log("determinismo:", Object.keys(r.hashes).every(k => r.hashes[k] === r2.hashes[k]) ? "IGUALES" : "DISTINTAS", JSON.stringify(r2.hashes)); fs.rmSync(out2, { force: true });
}
process.exitCode = h.metricas.ok ? 0 : 3;
