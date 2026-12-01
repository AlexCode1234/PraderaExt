// Muestra del ANIMADOR POR ESCENA (2026-11-21): la noticia de los minicerebros (laboratorio 2026-11-21) en 5 escenas, cada una con su storyboard de acción;
// el animador (Opus por el CLI de Claude, como en la tripulación) escribe en PARALELO (tope 4) el código de cada escena, se prueba en la caja aislada y el
// texto de la escena queda como capa encima. Narra con la voz del sistema, deja MP4 + .srt + hoja de contacto y el guion con el código (para re-renderizar sin
// volver a llamar al modelo: --reusar).
// --reanimar=2,4 = lo que hace el Director cuando la hoja mide «movimiento-real» en una escena YA animada: la devuelve al animador con el motivo medido y su
// código anterior (reusa las demás del guion guardado). Las llamadas al modelo de las dos pasadas suman a lo más --max-llamadas (8 en total).
//   node scripts/muestra-animador.mjs [--out=ruta.mp4] [--reusar] [--reanimar=2,4] [--max-llamadas=8] [--sin-voz]
import { build } from "esbuild";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), req = createRequire(import.meta.url);
const arg = (n, d) => (process.argv.find(a => a.startsWith(`--${n}=`)) ?? "").split("=")[1] ?? d;
const out = path.resolve(arg("out", path.join(os.homedir(), "Pradera", "videos", "muestra-animador-2026-11-21.mp4")));
const guionJson = out.replace(/\.mp4$/i, ".guion.json"), MAX_LLAMADAS = Number(arg("max-llamadas", "8"));
const bundle = path.join(root, "test/.out/muestra-animador.cjs");
fs.mkdirSync(path.dirname(bundle), { recursive: true });
fs.writeFileSync(path.join(root, "test/.out/muestra-animador-entrada.ts"), `export * from "../../src/runner/video"; export * from "../../src/runner/guion"; export { hojaDeContacto } from "../../src/runner/hoja"; export { synthesizeVoice } from "../../src/runner/voice"; export { animarEscenas, escribirSimulacion, abrirValidador } from "../../src/runner/simulacion"; export { golpesNarrativos } from "../../src/runner/guionEditorial";`);
await build({ entryPoints: [path.join(root, "test/.out/muestra-animador-entrada.ts")], bundle: true, platform: "node", format: "cjs", alias: { vscode: path.join(root, "test/vscode-stub.ts") }, outfile: bundle, logLevel: "error", external: ["better-sqlite3"] });
const M = req(bundle), cat = M.catalogo();

// Plan del Director (texto) + storyboard de acción del Director de arte. Cifras: informe del laboratorio (preprint arXiv 2605.13315 y la prensa que lo cita).
const BASE = {
  version: 1, aspecto: "9:16", red: "reels", estilo: "neon", fps: 30, titulo: "¿Minicerebros que superan a una IA?",
  direccion: { paleta: { fondo: "#0a0a1c", texto: "#f4f1ff", acento: "#39d0ff", acento2: "#ff4d8d" }, ritmo: "medio" },
  subtitulos: { modo: "frase", estilo: "cinetico", palabras: 3 },
  audio: { sfx: "auto", musica: { genero: "lofi", energia: "media", semilla: 21 } },
  escenas: [
    { formato: "gancho", dur: 7, datos: { frase: "¿Una mente *colmena*?" }, voz: "La prensa dice que quince minicerebros conectados formaron una mente colmena y superaron a una inteligencia artificial.", transicion: { tipo: "zoom" } },
    { formato: "bloque", dur: 7, datos: { texto: "Un cultivo en una grilla *6x6*" }, voz: "Pero lo publicado es otra cosa: un solo cultivo de neuronas guía a un agente por una grilla de seis por seis.", transicion: { tipo: "deslizar" } },
    { formato: "contador", dur: 7, datos: { valor: 8, etiqueta: "neuronas ocultas en la IA rival" }, voz: "La inteligencia artificial rival era una red diminuta, con solo ocho neuronas ocultas.", transicion: { tipo: "fundido" } },
    { formato: "contador", dur: 7, datos: { valor: 1.25, decimales: 2, sufijo: "x", etiqueta: "más puntaje, no más veces" }, voz: "El cultivo sacó hasta uno coma veinticinco veces su puntaje. Es más puntaje, no más veces.", transicion: { tipo: "zoom" } },
    { formato: "bloque", dur: 7, datos: { texto: "Anuncio, no *ciencia*" }, voz: "De las quince unidades no hay preprint ni datos. Por ahora es un anuncio, no ciencia verificada." },
  ],
};
const ACCIONES = [
  { sujeto: "quince esferas de neuronas (organoides)", que_hace: "flotan sueltas y lanzan filamentos que se conectan entre ellas y laten", momento_clave: "las quince se encienden a la vez como una sola red", estilo: "2d" },
  { sujeto: "un agente (un punto con nariz) en una grilla de 6x6 con paredes", que_hace: "huele la comida, gira, avanza y choca una vez con una pared", momento_clave: "dobla en la esquina correcta y se come la comida: +2", estilo: "2d" },
  { sujeto: "una red neuronal diminuta con 8 nodos ocultos", que_hace: "recibe una señal que viaja nodo a nodo y los enciende de a uno", momento_clave: "los 8 nodos encendidos se ven chicos dentro de un marco enorme rotulado IA", estilo: "2d" },
  { sujeto: "dos medidores de puntaje, uno del cultivo y uno de la red", que_hace: "se llenan episodio a episodio y compiten de cerca", momento_clave: "el del cultivo termina 1,25 veces más alto que el de la red", estilo: "2d" },
  { sujeto: "una lupa sobre una hoja de preprint", que_hace: "barre las líneas del documento buscando la palabra HIVE", momento_clave: "no encuentra nada: aparece un contador en cero coincidencias", estilo: "2d" },
];

/** El animador: Opus por el CLI de Claude ya autenticado (la conexión «claude» de Pradera), con tope de llamadas en toda la corrida. */
let llamadas = 0;
const claude = (sistema, prompt) => new Promise((res, rej) => {
  if (llamadas >= MAX_LLAMADAS) return rej(new Error(`tope de ${MAX_LLAMADAS} llamadas alcanzado`));
  const n = ++llamadas, t0 = Date.now();
  console.log(`  [animador] llamada ${n}/${MAX_LLAMADAS} → claude-opus-5-5`);
  // entorno limpio: sin las variables de la sesión que lanzó este script (el CLI usa su propio inicio de sesión global, como la conexión «claude» sin carpeta)
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC|CLAUDECODE)/i.test(k)));
  const p = spawn("claude", ["-p", "--output-format", "json", "--model", "claude-opus-5-5"], { shell: true, env, stdio: ["pipe", "pipe", "pipe"] });
  let o = "", e = "";
  p.stdout.on("data", d => (o += d)); p.stderr.on("data", d => (e += d));
  p.on("close", code => {
    try { const j = JSON.parse(o); if (j.is_error) return rej(new Error(String(j.result).slice(0, 300))); console.log(`  [animador] llamada ${n} lista en ${((Date.now() - t0) / 1000).toFixed(0)} s`); return res(String(j.result ?? "")); }
    catch { return code === 0 ? res(o) : rej(new Error((e || o).slice(0, 300))); }
  });
  p.stdin.end(`${sistema}\n\n---\n\n${prompt}\n\nResponde SOLO el objeto JSON.`);
});

// golpes narrativos repartidos por código (como ensamblarPlan del Director): la regla «golpes» de la hoja no depende de que la IA los declare
for (const e of BASE.escenas) e.golpes = M.golpesNarrativos(e.dur);
const reanimar = (arg("reanimar", "") || "").split(",").map(Number).filter(n => n >= 1 && n <= BASE.escenas.length);
const registro = out.replace(/\.mp4$/i, ".animador.json"), previo = fs.existsSync(registro) ? JSON.parse(fs.readFileSync(registro, "utf8")) : { llamadas: 0, pasadas: [] };
let guion;
if (process.argv.includes("--reusar") && fs.existsSync(guionJson) && !reanimar.length) { guion = JSON.parse(fs.readFileSync(guionJson, "utf8")); console.log("reuso el guion animado:", guionJson); }
else {
  // con --reanimar: las escenas pedidas vuelven a su texto y se reescriben con el motivo medido; las demás quedan como están en el guion guardado
  const guardado = reanimar.length ? JSON.parse(fs.readFileSync(guionJson, "utf8")) : null, hojaPrev = reanimar.length ? JSON.parse(fs.readFileSync(out.replace(/\.mp4$/i, ".movimiento.json"), "utf8")) : null;
  llamadas = previo.llamadas;
  const bruto = guardado ? { ...guardado, escenas: guardado.escenas.map((e, i) => (reanimar.includes(i + 1) ? BASE.escenas[i] : e)) } : BASE;
  const v0 = M.validarGuion(bruto, cat); if (!v0.ok) { console.error("Guion base no válido:", v0.errores.join(" ")); process.exit(1); }
  const plan = { titulo: BASE.titulo, imagenes: [], musica: { genero: "lofi", energia: "media", descripcion: "" }, guion: v0.guion };
  const corregir = new Map(reanimar.map(n => { const me = hojaPrev.escenas.find(x => x.escena === n); return [n - 1, [`La hoja de contacto midió tu animación dentro del video: algo se mueve de verdad solo el ${Math.round((me?.real ?? 0) * 100)} % del tiempo (cambia menos del 2 % del cuadro en 0,2 s). Haz el sujeto más GRANDE y que se mueva todo el tiempo.`]]; }));
  const cache = new Map(reanimar.map(n => [n - 1, guardado.escenas[n - 1].datos.codigo]));
  const accionesPasada = guardado ? ACCIONES.map((a, i) => (reanimar.includes(i + 1) ? a : undefined)) : ACCIONES;
  const validador = await M.abrirValidador();
  const nivel = [{ nombre: "claude-opus-5-5", fijo: true, razon: "preset tripulacion-claude", ia: claude }];
  const t0 = Date.now();
  try {
    const escribir = p => M.escribirSimulacion(cache.has((p.escena ?? 0) - 1) ? { ...p, previo: cache.get(p.escena - 1) } : p, nivel, s => validador.validar(s));
    const r = await M.animarEscenas(plan, accionesPasada, escribir, { cat, concurrencia: 4, ...(corregir.size ? { corregir } : {}), contexto: "Dossier: preprint arXiv 2605.13315 (cultivos CL1 individuales en una grilla 6x6, 3 acciones, sensor de olor; superan a un DQN de 8 neuronas ocultas por 1.18x-1.25x). La «mente colmena» de 15 unidades solo aparece en prensa." });
    console.log(r.avisos.join("\n")); for (const x of r.rechazos) console.log("  rechazo ·", x);
    console.log(`animador: ${r.animadas.length} animadas (${r.animadas.join(", ")}), cayeron ${r.cayeron.join(", ") || "ninguna"}, ${llamadas} llamada(s) al modelo en total, ${r.simultaneas} a la vez, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    previo.llamadas = llamadas; previo.pasadas.push({ reanimar, animadas: r.animadas, cayeron: r.cayeron, rechazos: r.rechazos, llamadasTotal: llamadas }); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(registro, JSON.stringify(previo, null, 2));
  } finally { await validador.cerrar(); }
  guion = plan.guion;
  for (const e of guion.escenas) if (!e.golpes?.length) e.golpes = M.golpesNarrativos(Number(e.dur) || 7);
  fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(guionJson, JSON.stringify(guion, null, 2));
}
const v = M.validarGuion(guion, cat);
if (!v.ok) { console.error("Guion no válido:", v.errores.join(" ")); process.exit(1); }
console.log("escenas:", v.guion.escenas.map(e => `${e.formato}${e.datos.capa ? `/${e.datos.capa}` : ""}`).join(" | "));
let vozSeg, audio = { scene: true };
if (!process.argv.includes("--sin-voz")) {
  const voz = await M.synthesizeVoice({ lines: M.lineasDeVoz(v.guion), out: out.replace(/\.mp4$/i, "") + "-voz", log: l => console.log("  [voz]", l) });
  vozSeg = voz.duraciones; audio = { scene: true, voice: voz.archivos.map(file => ({ file, at: 0 })) };
  console.log(`voz: ${voz.proveedor} · ${voz.duraciones.join(" + ")} = ${voz.total} s`);
}
const t1 = Date.now();
const r = await M.renderVideoDetailed({ scene: "guion", params: { guion: v.guion, ...(vozSeg ? { vozSeg } : {}) }, out, width: 1080, audio, onProgress: (f, n) => { if (f % 150 === 0 || f === n) console.log(`  cuadro ${f}/${n}  ${((Date.now() - t1) / 1000).toFixed(1)} s`); } });
console.log(JSON.stringify({ path: r.path, size: `${r.width}x${r.height}`, seconds: r.seconds, frames: r.frames, bytes: r.bytes, ms: r.ms }));
const srt = M.escribirSrt(v.guion, vozSeg, out); if (srt) console.log("subtítulos:", srt);
const h = await M.hojaDeContacto(v.guion, { archivo: out.replace(/\.mp4$/i, "-hoja.jpg"), bytes: r.bytes, n: 16, ...(vozSeg ? { vozSeg } : {}) });
console.log(h.metricas.resumen); console.log("movimiento:", JSON.stringify(h.metricas.movimiento)); console.log("hoja:", h.hoja, "· ok:", h.metricas.ok);
if (h.metricas.movimiento) fs.writeFileSync(out.replace(/\.mp4$/i, ".movimiento.json"), JSON.stringify(h.metricas.movimiento, null, 2));
const comp = M.compilarGuion(v.guion, vozSeg ? { vozSeg } : {});
fs.writeFileSync(out.replace(/\.mp4$/i, ".escenas.json"), JSON.stringify(comp.escenas.map((e, i) => ({ escena: i + 1, formato: e.formato, ini: e.ini, dur: e.dur })), null, 2));
