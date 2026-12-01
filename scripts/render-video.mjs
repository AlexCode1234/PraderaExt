// Renderiza una escena a MP4 desde la terminal (desarrollo): compila src/runner/video.ts al vuelo y lo ejecuta.
//   node scripts/render-video.mjs <escena|ruta.html> <salida.mp4> [--seconds 8] [--fps 30] [--width 1080] [--height 1920] [--params '{"k":1}'|@archivo.json] [--audio JSON|@archivo.json] [--hardware]
//   --audio: {"music":{"synth":{"mood":"alegre","seed":7}},"scene":true,"voice":[{"file":"voz.wav","at":0.5}],"sfx":[{"at":1,"type":"pop"}]}
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const args = process.argv.slice(2);
const pos = [], opt = {};
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith("--")) { const k = args[i].slice(2); if (k === "hardware") opt[k] = true; else opt[k] = args[++i]; }
  else pos.push(args[i]);
}
if (pos.length < 2) { console.error("uso: node scripts/render-video.mjs <escena|ruta.html> <salida.mp4> [--seconds N] [--fps N] [--width N] [--height N] [--params JSON|@archivo] [--audio JSON|@archivo] [--hardware]"); process.exit(2); }

const outJs = path.resolve("test/.out/video-cli.cjs");
await esbuild.build({ entryPoints: ["src/runner/video.ts"], bundle: true, platform: "node", format: "cjs", target: "node18", outfile: outJs, logLevel: "warning" });
const { renderVideoDetailed } = createRequire(import.meta.url)(outJs);

let params = opt.params;
if (params?.startsWith("@")) params = fs.readFileSync(params.slice(1), "utf8");
let audio = opt.audio;
if (audio?.startsWith("@")) audio = fs.readFileSync(audio.slice(1), "utf8");
if (audio) audio = JSON.parse(audio);
let last = 0;
const r = await renderVideoDetailed({
  scene: pos[0], out: pos[1], params, audio, hardware: !!opt.hardware,
  seconds: opt.seconds ? Number(opt.seconds) : undefined, fps: opt.fps ? Number(opt.fps) : undefined,
  width: opt.width ? Number(opt.width) : undefined, height: opt.height ? Number(opt.height) : undefined,
  onProgress: (i, n) => { const now = Date.now(); if (now - last > 2000 || i === n) { last = now; process.stdout.write(`  cuadro ${i} de ${n}\n`); } },
});
if (r.audio) r.audio.envelope = `[${r.audio.envelope.length} tramos de 0,25 s]`;
console.log(JSON.stringify(r, null, 1));
