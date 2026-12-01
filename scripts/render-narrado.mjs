// Video narrado desde la terminal (desarrollo): líneas → «Texto a voz» → línea de tiempo → video texto-cinetico con voz, música y efectos.
//   node scripts/render-narrado.mjs <salida.mp4> [--lines '["frase 1","frase 2"]'|@archivo.json] [--mood tranquilo|alegre|tenso|epico] [--seed 7]
//        [--voice Sabina] [--rate 0] [--width 1080] [--height 1920] [--fps 30] [--no-music] [--no-sfx]
// Deja además <salida>.json con todo lo que hace falta para comprobar la sincronía (instantes, duraciones, datos del audio).
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const args = process.argv.slice(2), pos = [], opt = {};
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith("--")) { const k = args[i].slice(2); if (k.startsWith("no-")) opt[k] = true; else opt[k] = args[++i]; }
  else pos.push(args[i]);
}
if (!pos.length) { console.error("uso: node scripts/render-narrado.mjs <salida.mp4> [--lines JSON|@archivo] [--mood M] [--seed N] [--voice V] [--rate N] [--no-music] [--no-sfx]"); process.exit(2); }

const outJs = path.resolve("test/.out/narrado-cli.cjs");
await esbuild.build({ stdin: { contents: 'export * from "./src/runner/video"; export * from "./src/runner/voice";', resolveDir: process.cwd(), loader: "ts" }, bundle: true, platform: "node", format: "cjs", target: "node18", outfile: outJs, logLevel: "warning" });
const { renderVideoDetailed, synthesizeVoice, voiceTimeline, listSystemVoices } = createRequire(import.meta.url)(outJs);

let lines = opt.lines;
if (lines?.startsWith("@")) lines = fs.readFileSync(lines.slice(1), "utf8");
lines = lines ? JSON.parse(lines) : ["La *pradera* ahora tiene voz", "Cada frase aparece cuando *suena*", "La música se *genera* con código", "Sin programas extra ni *internet*", "Así se ve un video *narrado*"];

const out = path.resolve(pos[0]), voiceDir = out.replace(/\.mp4$/i, "") + "-voz";
console.log("voces instaladas:", (await listSystemVoices()).map(v => `${v.name} (${v.culture})`).join(", "));
const t0 = Date.now();
const voz = await synthesizeVoice({ lines, out: voiceDir, voice: opt.voice, rate: opt.rate ? Number(opt.rate) : undefined, log: l => console.log("  aviso:", l) });
const msVoz = Date.now() - t0;
console.log(`voz: ${voz.voz} (${voz.idioma}) · ${voz.proveedor} · ${voz.duraciones.join(" + ")} = ${voz.total} s · ${msVoz} ms`);
const tl = voiceTimeline(voz.duraciones);
let last = 0;
const r = await renderVideoDetailed({
  scene: "texto-cinetico", out, seconds: tl.seconds, params: { lineas: voz.lineas, tiempos: tl.marks, firma: "Pradera" },
  width: opt.width ? Number(opt.width) : undefined, height: opt.height ? Number(opt.height) : undefined, fps: opt.fps ? Number(opt.fps) : undefined,
  audio: {
    voice: voz.archivos.map((file, i) => ({ file, at: tl.marks[i].at })),
    ...(opt["no-music"] ? {} : { music: { synth: { mood: opt.mood || "tranquilo", seed: opt.seed ? Number(opt.seed) : 7 } } }),
    scene: !opt["no-sfx"],
  },
  onProgress: (i, n) => { const now = Date.now(); if (now - last > 2000 || i === n) { last = now; process.stdout.write(`  cuadro ${i} de ${n}\n`); } },
});
const info = { video: { ...r, audio: r.audio ? { ...r.audio, envelope: undefined } : undefined }, envelope: r.audio?.envelope, voz, marcas: tl.marks, msVoz };
fs.writeFileSync(out.replace(/\.mp4$/i, "") + ".json", JSON.stringify(info, null, 1));
console.log(JSON.stringify(info.video, null, 1));
console.log("marcas:", JSON.stringify(tl.marks));
