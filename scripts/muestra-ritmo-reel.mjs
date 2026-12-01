// Muestra del ritmo de reel (2026-11-21): sub-planos cada ~2–3 s, tipografía cinética con la voz (palabra clave tipo sticker), transiciones motivadas
// (portal, barrido con desenfoque, glitch), mundos como metáfora (hud-juego, pelea, ascii-glitch, noir, wireframe) y una mascota que atraviesa las escenas.
// Narra con la voz del equipo (la del sistema) para que los tiempos de las palabras sean los de una voz real. Deja el MP4, el .srt y la hoja de contacto.
//   node scripts/muestra-ritmo-reel.mjs [--out=ruta.mp4] [--sin-voz] [--det]
import { build } from "esbuild";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), req = createRequire(import.meta.url);
const arg = (n, d) => (process.argv.find(a => a.startsWith(`--${n}=`)) ?? "").split("=")[1] ?? d;
const out = path.resolve(arg("out", path.join(os.homedir(), "Pradera", "videos", "muestra-ritmo-reel-2026-11-21.mp4")));
const bundle = path.join(root, "test/.out/muestra-ritmo-reel.cjs");
fs.mkdirSync(path.dirname(bundle), { recursive: true });
fs.writeFileSync(path.join(root, "test/.out/muestra-ritmo-reel-entrada.ts"), `export * from "../../src/runner/video"; export * from "../../src/runner/guion"; export { hojaDeContacto } from "../../src/runner/hoja"; export { synthesizeVoice } from "../../src/runner/voice";`);
await build({ entryPoints: [path.join(root, "test/.out/muestra-ritmo-reel-entrada.ts")], bundle: true, platform: "node", format: "cjs", alias: { vscode: path.join(root, "test/vscode-stub.ts") }, outfile: bundle, logLevel: "error", external: ["better-sqlite3"] });
const M = req(bundle);

export const GUION_RITMO_REEL = {
  version: 1, aspecto: "9:16", red: "reels", estilo: "neon", fps: 30, titulo: "Ritmo de reel",
  direccion: { paleta: { fondo: "#0b0a1a", texto: "#f4f1ff", acento: "#7cff6b", acento2: "#ff4d6d" }, ritmo: "rapido" },
  subtitulos: { modo: "frase", estilo: "cinetico", palabras: 3 },
  mascota: { cuerpo: "redondo", color: "#ff8a3d", accesorio: "antenas" },
  audio: { sfx: "auto", musica: { genero: "percusion-anuncio", energia: "alta", semilla: 11 } },
  escenas: [
    { formato: "gancho", camara: "paralaje", datos: { frase: "Tu video se queda *quieto*", promesa: "y la gente se va" }, voz: "Tu video dura cuarenta segundos y la última toma se queda *quieta*.", transicion: { tipo: "portal" } },
    { formato: "lista", mundo: { tipo: "hud-juego", puntaje: 1500, nivel: "NIVEL REEL", vidas: 3 }, datos: { titulo: "Cada 2 o 3 segundos", items: ["Plano general", "Detalle", "Otro ángulo", "Revelado"] }, voz: "Ahora cada escena corta de plano cada dos o tres segundos, como un *reel*.", transicion: { tipo: "barrido-desenfoque" } },
    { formato: "bloque", mundo: { tipo: "pelea", a: "RITMO", b: "TOMA QUIETA", remate: "DERROTADA" }, datos: { texto: "Ritmo contra la toma *quieta*" }, voz: "El ritmo pelea contra la toma quieta y la deja *derrotada*.", transicion: { tipo: "glitch" } },
    { formato: "terminal", mundo: { tipo: "ascii-glitch", frame0: 540 }, datos: { titulo: "~/hoja", lineas: [{ texto: "pradera hoja --medir" }, { texto: "toma-sostenida: 2,4 s", prompt: false, etiqueta: "ok" }, { texto: "texto-cortado: ninguno", prompt: false, etiqueta: "ok" }] }, voz: "La hoja de contacto mide cada toma y avisa si pasa de tres *segundos*.", transicion: { tipo: "zoom" } },
    { formato: "cta", mundo: { tipo: "noir" }, datos: { texto: "Busca la toma *sostenida*", accion: "Revisa tu video" }, voz: "Revisa tu próximo video y busca la toma *sostenida*." },
  ],
};

const v = M.validarGuion(GUION_RITMO_REEL, M.catalogo());
if (!v.ok) { console.error("Guion no válido:", v.errores.join(" ")); process.exit(1); }
if (v.avisos.length) console.log("avisos:", v.avisos.join(" | "));
fs.mkdirSync(path.dirname(out), { recursive: true });
const lineas = M.lineasDeVoz(v.guion);
let vozSeg, audio = { scene: true };
if (!process.argv.includes("--sin-voz")) {
  const voz = await M.synthesizeVoice({ lines: lineas, out: out.replace(/\.mp4$/i, "") + "-voz", log: l => console.log("  [voz]", l) });
  vozSeg = voz.duraciones; audio = { scene: true, voice: voz.archivos.map(file => ({ file, at: 0 })) };
  console.log(`voz: ${voz.proveedor} · ${voz.voz ?? ""} · ${voz.duraciones.join(" + ")} = ${voz.total} s`);
}
const comp = M.compilarGuion(v.guion, vozSeg ? { vozSeg } : {});
console.log("escenas:", comp.escenas.map(e => `${e.formato} ${e.dur}s planos=${e.planos ? e.planos.map(p => p.encuadre[0] + "@" + p.de).join(",") : "-"}${e.mundo ? " mundo=" + e.mundo.tipo : ""}`).join(" | "), "· total", comp.total, "s");
const t0 = Date.now(), hf = [15, 90, 200, 400, 600];
const r = await M.renderVideoDetailed({ scene: "guion", params: { guion: v.guion, ...(vozSeg ? { vozSeg } : {}) }, out, width: 1080, audio, hashFrames: hf, onProgress: (f, n) => { if (f % 120 === 0 || f === n) console.log(`  cuadro ${f}/${n}  ${((Date.now() - t0) / 1000).toFixed(1)} s`); } });
console.log(JSON.stringify({ path: r.path, size: `${r.width}x${r.height}`, fps: r.fps, seconds: r.seconds, frames: r.frames, bytes: r.bytes, ms: r.ms }));
const srt = M.escribirSrt(v.guion, vozSeg, out); if (srt) console.log("subtítulos:", srt);
const h = await M.hojaDeContacto(v.guion, { archivo: out.replace(/\.mp4$/i, "-hoja.jpg"), bytes: r.bytes, n: 16, ...(vozSeg ? { vozSeg } : {}) });
console.log(h.metricas.resumen); console.log("tomas:", JSON.stringify(h.metricas.tomas)); console.log("hoja:", h.hoja, "· ok:", h.metricas.ok);
if (process.argv.includes("--det")) {
  const out2 = path.join(os.tmpdir(), "muestra-ritmo-reel-det.mp4"), r2 = await M.renderVideoDetailed({ scene: "guion", params: { guion: v.guion, ...(vozSeg ? { vozSeg } : {}) }, out: out2, width: 1080, audio, hashFrames: hf });
  console.log("determinismo:", Object.keys(r.hashes).every(k => r.hashes[k] === r2.hashes[k]) ? "IGUALES" : "DISTINTAS"); fs.rmSync(out2, { force: true });
}
