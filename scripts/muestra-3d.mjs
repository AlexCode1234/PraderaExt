// Renderiza la muestra de la capa 3D: 3 tomas (anime con impact frame, papel recortado con paralaje, dolly zoom) a 1920x1080, 30 fps.
//   node scripts/muestra-3d.mjs [--out=ruta.mp4] [--det] [--software] [--ancho=1920 --alto=1080 --fps=30]
//   --det       renderiza dos veces y compara las huellas de píxeles (determinismo)
//   --software  fuerza el WebGL por software (prueba del respaldo)
import { build } from "esbuild";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (n, d) => (process.argv.find(a => a.startsWith(`--${n}=`)) ?? "").split("=")[1] ?? d;
const out = arg("out", path.join(os.homedir(), "Pradera", "videos", "muestra-3d-2026-11-21.mp4"));
const bundle = path.join(root, "test/.out/muestra-3d.cjs");
await build({ entryPoints: [path.join(root, "src/runner/capa3d.ts")], bundle: true, platform: "node", format: "cjs", alias: { vscode: path.join(root, "test/vscode-stub.ts") }, outfile: bundle, logLevel: "error", external: ["better-sqlite3"] });
const { renderCapa3d, sondearWebgl } = (await import("node:module")).createRequire(import.meta.url)(bundle);

const cielo = (c1, c2) => ({ tipo: "forma", forma: "rect", color: c1, color2: c2, cubrir: true, capa: "fondo", balanceo: 0 });
const spec = {
  semilla: 11,
  software: process.argv.includes("--software"),
  tomas: [
    { // 1 · anime: robot en toon con contorno, líneas de velocidad y un impact frame de 3 cuadros en el golpe (1,6 s)
      dur: 3, estilo: "anime", fondo: "#1b1033",
      estiloParams: { impactos: [{ at: 1.6, cuadros: 3 }], velocidad: { modo: "radial", at: 1.35, dur: 1.2, intensidad: 0.9, tinta: "blanco" } },
      camara: { movimiento: "push-in-overshoot", intensidad: 0.9, mano: 0.5 },
      capas: [cielo("#ffb347", "#6a1b9a"),
        { tipo: "forma", forma: "circulo", color: "#fff3b0", alto: 5.5, x: 5, y: 1.8, capa: "fondo" },
        { tipo: "forma", forma: "colina", color: "#2b1a52", ancho: 40, alto: 6, x: 0, y: -3.2, z: -0.3 },
        { tipo: "forma", forma: "colina", color: "#120a24", ancho: 44, alto: 4.5, x: 0, y: -5.3, capa: "frente" }],
      modelo3d: { id: "robot", clip: "celebrate", alto: 4.6, pos: [0, -2.9, 0.03], giro: 150 } },
    { // 2 · papel recortado: capas a distinta profundidad con paralaje real (truck a la derecha), sombras, borde irregular y balanceo
      dur: 2.7, estilo: "papel", fondo: "#f1e6cf",
      camara: { movimiento: "truck-der", intensidad: 1 },
      capas: [cielo("#8ecae6", "#e9f5db"),
        { tipo: "forma", forma: "circulo", color: "#ffb703", alto: 4, x: -5, y: 2.6, capa: "fondo" },
        { tipo: "forma", forma: "nube", color: "#ffffff", alto: 2.4, x: 4, y: 3, capa: "fondo" },
        { tipo: "forma", forma: "nube", color: "#fdfdfd", alto: 1.8, x: -9, y: 1.4, z: -0.45 },
        { tipo: "forma", forma: "colina", color: "#52b788", ancho: 38, alto: 6, x: 0, y: -2.2, z: -0.35 },
        { tipo: "forma", forma: "colina", color: "#2d6a4f", ancho: 38, alto: 6, x: 0, y: -3.4, z: -0.1 },
        { tipo: "forma", forma: "blob", color: "#e63946", motivo: "lunares", alto: 2.8, x: -3.2, y: -1.2, capa: "medio" },
        { tipo: "texto", texto: "PAPEL", color: "#e63946", alto: 2.9, x: 1.4, y: 0.9, capa: "frente" },
        { tipo: "forma", forma: "colina", color: "#1b4332", ancho: 40, alto: 5, x: 0, y: -5.4, capa: "frente" }] },
    { // 3 · dolly zoom (vértigo): el robot no cambia de tamaño y el fondo se le viene encima; foco en el sujeto, planos de frente desenfocados
      dur: 2.7, estilo: "anime", fondo: "#0b132b",
      estiloParams: { vineta: 0.4 },
      camara: { movimiento: "dolly-zoom", intensidad: 1.3, apertura: 0.6 },
      capas: [cielo("#1c2541", "#5bc0be"),
        ...[-9, -5.5, -2, 1.5, 5, 8.5].map((x, i) => ({ tipo: "forma", forma: "rect", color: i % 2 ? "#3a506b" : "#2a3f5f", ancho: 2.6, alto: 5 + (i * 7 % 4), x, y: -1 + (i * 3 % 3) * 0.4, capa: "fondo" })),
        ...[-11, -7, -3, 1, 5, 9].map((x, i) => ({ tipo: "forma", forma: "rect", color: "#223552", ancho: 2, alto: 4 + (i * 5 % 4), x, y: -1.6, z: -0.3 })),
        { tipo: "forma", forma: "rect", color: "#0b0d17", ancho: 2.2, alto: 14, x: -7.2, y: 0, capa: "frente" },
        { tipo: "forma", forma: "rect", color: "#0b0d17", ancho: 2.2, alto: 14, x: 7.2, y: 0, capa: "frente" },
        { tipo: "forma", forma: "colina", color: "#0b132b", ancho: 44, alto: 4, x: 0, y: -5.2, capa: "medio" }],
      modelo3d: { id: "robot", clip: "idle", alto: 6.4, pos: [0, -3.5, 0.0], giro: 200 } },
  ],
};

const w = Number(arg("ancho", 1920)), h = Number(arg("alto", 1080)), fps = Number(arg("fps", 30));
console.log("WebGL:", JSON.stringify(await sondearWebgl()));
fs.mkdirSync(path.dirname(out), { recursive: true });
const hashFrames = [0, 20, 48, 49, 50, 60, 100, 130, 170, 200, 240];
const t0 = Date.now(); let last = 0;
const r = await renderCapa3d({ spec, out, width: w, height: h, fps, hashFrames, onProgress: (f, n) => { if (f - last >= 30 || f === n) { last = f; console.log(`  cuadro ${f}/${n}  ${((Date.now() - t0) / 1000).toFixed(1)} s`); } } });
console.log(JSON.stringify({ path: r.path, codec: r.codec, mode: r.mode, size: `${r.width}x${r.height}`, fps: r.fps, seconds: r.seconds, frames: r.frames, bytes: r.bytes, ms: r.ms, wall_ms: Date.now() - t0, hashes: r.hashes }));
if (process.argv.includes("--det")) {
  const out2 = path.join(os.tmpdir(), "muestra-3d-det.mp4");
  const r2 = await renderCapa3d({ spec, out: out2, width: w, height: h, fps, hashFrames });
  const same = Object.keys(r.hashes).every(k => r.hashes[k] === r2.hashes[k]);
  console.log("determinismo (huellas de píxeles, 2 corridas):", same ? "IGUALES" : "DISTINTAS", JSON.stringify(r2.hashes));
  fs.rmSync(out2, { force: true });
}
