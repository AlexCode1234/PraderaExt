// Prueba de la línea editorial sin abrir VS Code ni lanzar bots.
//   node scripts/editorial-prueba.mjs <canelo|bruno|homura|arcade|tucanaldev> <carpeta-laboratorio> [--sin-render] [--sin-musica] [--local] [--director-real] [--reusar-director[=investigacion,angulo,guion,correccion]] [--angulo-fijo] [--sin-investigar]
//   --higgsfield[=publicar]  enciende HIGGSFIELD: imagen/clip generados con IA por la herramienta oficial de terminal (modelos baratos; «publicar» = calidad). El gasto va a <carpeta>/gastos.json y
//   --higgsfield-doble=<carpeta con imagen.png y clip.mp4>  mismo recorrido SIN gastar: la «herramienta» devuelve esos archivos (para mirar cómo se integra el material en el video).
//   PRADERA_HF_PRESUPUESTO (créditos, por defecto 10) es el TOPE TOTAL de la carpeta: lo ya gastado en corridas anteriores se descuenta del tope de esta corrida.
// La carpeta trae entrada/{fuente.txt|../fuente.txt, extras.json, angulo.json, plan.json}. Por defecto el «modelo director» de la prueba es un doble que devuelve
// el ángulo y el guion escritos a mano (pasan por los MISMOS validadores del host). Con `--director-real` el ángulo y el guion los escribe un modelo de verdad por el
// «--angulo-fijo» toma el ángulo de entrada/angulo.json (lo que aportó el laboratorio propio) y solo el guion lo escribe el modelo; «--sin-investigar» no busca fuentes nuevas (bastan las de entrada/extras.json). El paso «investigacion» le da al modelo búsqueda y lectura web de verdad.
// mismo camino que el bot (`deps.ia(system, prompt, fase)`): sin llaves nuevas, usa la CLI de Claude ya autenticada del equipo (`claude -p --model sonnet`) o, si no está, `codex exec`. La llave de ElevenLabs se toma de la variable de entorno ELEVENLABS_API_KEY (si falta, voz local) y NUNCA se imprime.
import { build } from "esbuild";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [canal, carpeta, ...flags] = process.argv.slice(2);
if (!canal || !carpeta) { console.error("uso: node scripts/editorial-prueba.mjs <canelo|bruno> <carpeta> [--sin-render] [--sin-musica] [--local] [--director-real] [--reusar-director]"); process.exit(2); }
// ritmo = palabras habladas por segundo medidas de la voz de cada canal (el presupuesto de palabras del guion se ajusta a él)
const CANALES = {
  canelo: { ritmo: 2.59, plantilla: "canelo-arquitectura", tema: "Inside GitHub's new Git storage architecture", voz: "VVBVYefvg7r5n2yHrobQ", meta: { titulo: "Inside GitHub's new Git storage architecture", medio: "GitHub Engineering", url: "https://github.blog/engineering/architecture-optimization/inside-githubs-new-git-storage-architecture/" }, pie: "FUENTE: GITHUB ENGINEERING · K. RAMAN Y B. CELENZA" },
  bruno: { ritmo: 2.31, plantilla: "bruno-taller", tema: "Amazon EC2 Detailed Monitoring para instancias de cómputo acelerado", voz: "F3pPb09f6SpwgQJHax6h", meta: { titulo: "Monitor the efficiency and availability of accelerated computing instances with Amazon EC2 Detailed Monitoring and performance status checks", medio: "AWS Compute Blog", url: "https://aws.amazon.com/blogs/compute/monitor-the-efficiency-and-availability-of-accelerated-computing-instances-with-amazon-ec2-detailed-monitoring-and-performance-status-checks/" }, pie: "FUENTE: AWS COMPUTE BLOG" },
  // canales de IDEA (sin noticia ni fuente.txt): el tema es la idea (PRADERA_TEMA la cambia); el laboratorio lo escribe el modelo y lo corre el host
  arcade: { ritmo: 2.59, plantilla: "codigo-arcade-un-minuto", idea: true, tema: "Pong donde la pelota rebota y acelera con cada golpe de pala", voz: "VVBVYefvg7r5n2yHrobQ", meta: {}, pie: undefined },
  tucanaldev: { ritmo: 2.59, plantilla: "software-construccion", idea: true, tema: "Aislar los datos de cada empresa en un sistema multi-tenant", voz: "VVBVYefvg7r5n2yHrobQ", meta: {}, pie: undefined },
  homura: { ritmo: 2.24, plantilla: "video-diario-tecnologia", tema: "Detectores de IA: qué hábitos hacen detectable un texto, por qué marcan a humanos y qué hacer", voz: "VOZ_HOMURA", meta: { titulo: "GPTZero y Pangram se pelean por ser el mejor detector de textos hechos con IA. Los he probado y basta cambiar unas frases para engañarlos", medio: "Xataka", autor: "Iván Linares", fecha: "2026-11-27", url: "https://www.xataka.com/robotica-e-ia/gptzero-pangram-se-pelean-ser-mejor-detector-textos-hechos-ia-he-probado-basta-cambiar-unas-frases-para-enganarlos" }, pie: "FUENTE: XATAKA · IVÁN LINARES" },
}[canal];
if (!CANALES) { console.error("canal desconocido"); process.exit(2); }
// PRADERA_TEMA / PRADERA_MEDIO / PRADERA_URL: prueba con otro tema sin tocar los canales de fábrica (p. ej. un tema que provoque defectos conocidos)
if (process.env.PRADERA_TEMA && CANALES.idea) CANALES.tema = process.env.PRADERA_TEMA;
else if (process.env.PRADERA_TEMA) { CANALES.tema = process.env.PRADERA_TEMA; CANALES.meta = { titulo: process.env.PRADERA_TEMA, medio: process.env.PRADERA_MEDIO ?? "Fuente", url: process.env.PRADERA_URL ?? "" }; CANALES.pie = "FUENTE: " + (process.env.PRADERA_MEDIO ?? "FUENTE").toUpperCase(); }
const out = path.join(os.tmpdir(), `pradera-editorial-${process.pid}.cjs`);
await build({ stdin: { contents: `export * from "./src/runner/produccion/editorial"; export { hojaDeContacto } from "./src/runner/produccion/editorialRender"; export { elevenMusica, ELEVEN_BASE } from "./src/runner/eleven"; export { crearHiggsCli, gastoNuevo } from "./src/runner/higgsCli"; export { ejecutarProceso, entornoReal, escribirArchivo } from "./src/runner/higgsCliNodo";`, resolveDir: raiz, loader: "ts" }, bundle: true, platform: "node", format: "cjs", outfile: out, logLevel: "error", external: ["vscode"] });
const M = (await import(pathToFileURL(out).href)).default ?? (await import(pathToFileURL(out).href));
const lee = f => JSON.parse(fs.readFileSync(path.join(carpeta, "entrada", f), "utf8"));
// llave de ElevenLabs: SOLO de la variable de entorno ELEVENLABS_API_KEY (nunca de un archivo ni de un argumento); jamás se imprime.
// Sin llave, o si no responde, la prueba usa la voz local.
async function llave() {
  const k = (process.env.ELEVENLABS_API_KEY ?? "").trim();
  if (!k) { console.log("  [voz] sin ELEVENLABS_API_KEY: voz local"); return undefined; }
  try { const r = await fetch("https://api.elevenlabs.io/v1/user/subscription", { headers: { "xi-api-key": k } }); if (r.ok) return k; } catch {}
  console.log("  [voz] ELEVENLABS_API_KEY no respondió: voz local"); return undefined;
}
const key = flags.includes("--local") ? undefined : await llave();
// Homura: la voz «Valeria» de su conexión se busca por nombre en el catálogo de la cuenta (si no está, se usa la de Bruno)
if (key && CANALES.voz === "VOZ_HOMURA") { try { const r = await fetch("https://api.elevenlabs.io/v1/voices", { headers: { "xi-api-key": key } }), j = await r.json(); CANALES.voz = (j.voices ?? []).find(v => /valeria/i.test(v.name))?.voice_id ?? "F3pPb09f6SpwgQJHax6h"; } catch { CANALES.voz = "F3pPb09f6SpwgQJHax6h"; } }
const cfg = key ? { key, base: M.ELEVEN_BASE } : undefined;
const musicaArchivo = path.join(carpeta, "musica.mp3");
// Director real: la misma firma que usa el bot (system, prompt, fase) → texto. Sin llaves nuevas: CLI ya autenticada (claude, o codex si no hay claude).
function exeDe(nombre) { for (const d of (process.env.PATH ?? "").split(path.delimiter)) for (const e of ["", ".exe", ".cmd"]) { const f = path.join(d, nombre + e); if (fs.existsSync(f) && fs.statSync(f).isFile()) return f; } }
function exeClaude() { const npm = path.join(process.env.APPDATA ?? "", "npm", "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe"); return fs.existsSync(npm) ? npm : exeDe("claude"); }
async function iaReal(system, prompt, fase) {
  const previo = path.join(carpeta, `director-${fase}.txt`); const reus = flags.find(f => f.startsWith("--reusar-director")), fases = reus?.split("=")[1]?.split(","); if (reus && (!fases || fases.includes(fase)) && fs.existsSync(previo)) { console.log(`  [director-real] ${fase}: respuesta guardada reutilizada (${path.basename(previo)})`); return fs.readFileSync(previo, "utf8"); } // re-render con el mismo guion, sin volver a pagar al modelo
  const { spawn } = await import("node:child_process"), claude = exeClaude(), codex = exeDe("codex"), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "director-"));
  const sysFile = path.join(tmp, "system.txt"); fs.writeFileSync(sysFile, system, "utf8");
  const web = fase === "investigacion", [exe, args, entrada] = claude ? [claude, ["-p", "--model", "sonnet", "--system-prompt-file", sysFile, "--tools", web ? "WebSearch,WebFetch" : "", ...(web ? ["--allowedTools", "WebSearch", "WebFetch"] : []), "--no-session-persistence", "--disable-slash-commands", "--output-format", "text"], prompt] : [codex, ["exec", "--skip-git-repo-check", "-"], `${system}\n\n${prompt}`];
  if (!exe) throw new Error("no hay CLI de modelo (claude ni codex) en el PATH");
  console.log(`  [director-real] ${fase}: ${path.basename(exe)} (${Math.round(system.length / 1000)}k de sistema, ${Math.round(prompt.length / 1000)}k de pedido)`);
  const t0 = Date.now();
  const out = await new Promise((res, rej) => { const p = spawn(exe, args, { cwd: tmp, windowsHide: true }); let o = "", e = ""; p.stdout.on("data", d => o += d); p.stderr.on("data", d => e += d); p.on("error", rej); p.on("close", c => c === 0 ? res(o) : rej(new Error(`${path.basename(exe)} salió con ${c}: ${e.slice(0, 300)}`))); p.stdin.end(entrada); setTimeout(() => { p.kill(); rej(new Error(`el modelo no respondió en ${web ? 12 : 5} min`)); }, web ? 720_000 : 300_000); });
  fs.writeFileSync(path.join(carpeta, `director-${fase}.txt`), out, "utf8"); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`  [director-real] ${fase}: ${Math.round((Date.now() - t0) / 1000)} s, ${out.length} caracteres`); return out;
}
const deps = {
  ia: flags.includes("--director-real") ? iaReal : async (_s, _p, fase) => JSON.stringify(fase === "investigacion" ? { fuentes: [] } : fase === "angulo" ? lee("angulo.json") : lee("plan.json")),
  laboratorio: true, mediaDir: path.join(raiz, "media", "video"), log: s => console.log(s), renderVideo: !flags.includes("--sin-render"),
  voz: { ...(cfg ? { eleven: { cfg, voiceId: CANALES.voz } } : {}), permitirLocal: true },
  musica: flags.includes("--sin-musica") ? undefined : async ({ segundos, prompt }) => {
    if (fs.existsSync(musicaArchivo)) return musicaArchivo;
    if (!cfg) return undefined;
    const r = await M.elevenMusica(cfg, { prompt, seconds: Math.min(120, Math.max(30, segundos)), instrumental: true });
    fs.writeFileSync(musicaArchivo, r.bytes); return musicaArchivo;
  },
};
// HIGGSFIELD por terminal (sin llaves en el script: usa la sesión ya iniciada de la herramienta). El tope de esta corrida = presupuesto total de la carpeta − lo ya gastado.
const hfFlag = flags.find(f => f === "--higgsfield" || f.startsWith("--higgsfield=") && !f.startsWith("--higgsfield-doble")), hfDoble = flags.find(f => f.startsWith("--higgsfield-doble="))?.split("=")[1];
let hf;
if (hfDoble) { // doble: copia los archivos de ejemplo, no llama a nada ni gasta
  let n = 0; const cli = { disponible: async () => ({ ok: true, saldo: 0 }), saldo: async () => 0, costo: async () => 0, generar: async (tipo, modelo, _p, o) => { const k = ++n, ext = tipo === "video" ? ".mp4" : ".png", archivo = path.join(o.carpeta, o.nombre + ext); fs.mkdirSync(o.carpeta, { recursive: true }); fs.copyFileSync(path.join(hfDoble, tipo === "video" ? "clip.mp4" : "imagen.png"), archivo); return { archivo, creditos: 0, segundos: 0, modelo: modelo + " (doble)", id: "doble-" + k }; } };
  deps.generado = { cli, calidad: "normal" };
}
if (hfFlag && !hfDoble) {
  const archivoGastos = path.join(carpeta, "gastos.json"), previo = fs.existsSync(archivoGastos) ? JSON.parse(fs.readFileSync(archivoGastos, "utf8")) : { corridas: [], total: 0 };
  const presupuesto = Number(process.env.PRADERA_HF_PRESUPUESTO ?? 10), control = { gasto: M.gastoNuevo(), topes: { porCorrida: Math.max(0, Math.round((presupuesto - previo.total) * 100) / 100), porDia: 30 } };
  const cli = M.crearHiggsCli({ ejecutar: M.ejecutarProceso, entorno: M.entornoReal(), fetch: globalThis.fetch, escribir: M.escribirArchivo, control, log: l => console.log("  [higgsfield] " + l) });
  const saldoAntes = await cli.saldo().catch(() => null);
  deps.generado = { cli, calidad: hfFlag.split("=")[1] === "publicar" ? "publicar" : "normal" };
  hf = { archivoGastos, previo, control, cli, saldoAntes };
}
if (flags.includes("--hoja")) { // solo la hoja de contacto, con el HTML y la timeline ya generados
  const datos = JSON.parse(fs.readFileSync(path.join(carpeta, "timeline.json"), "utf8")), html = path.join(carpeta, `${CANALES.plantilla}.html`);
  fs.writeFileSync(html, (await import("node:fs")).readFileSync(html, "utf8")); console.log(await M.hojaDeContacto(html, datos, path.join(carpeta, "hoja.jpg"))); fs.rmSync(out, { force: true }); process.exit(0);
}
const fuente = CANALES.idea ? "" : fs.readFileSync(path.join(carpeta, "fuente.txt"), "utf8");
const extrasDe = () => (CANALES.idea && !fs.existsSync(path.join(carpeta, "entrada", "extras.json")) ? [] : lee("extras.json"));
const r = await M.producirEditorial({ tema: CANALES.tema, plantillaId: CANALES.plantilla, texto: fuente, meta: CANALES.meta, carpeta, extras: extrasDe(), pie: CANALES.pie, semilla: CANALES.tema, ritmoVoz: CANALES.ritmo, ...(flags.includes("--sin-investigar") ? { investigar: false } : {}), ...(flags.includes("--angulo-fijo") ? { angulo: lee("angulo.json") } : {}) }, deps);
console.log(JSON.stringify({ ok: r.ok, sinAngulo: r.sinAngulo, planPor: r.planPor, voz: r.voz?.motor, duracion: r.datos?.duration, archivo: r.archivo, hoja: r.hoja, errores: r.errores }, null, 1));
if (hf) { // gastos.json: lo gastado en esta corrida, el acumulado y el saldo (sin correo ni token)
  const saldoDespues = await hf.cli.saldo().catch(() => null), creditos = Math.round(hf.control.gasto.gastos.reduce((a, g) => a + g.creditos, 0) * 10000) / 10000;
  const j = { presupuesto: Number(process.env.PRADERA_HF_PRESUPUESTO ?? 10), corridas: [...hf.previo.corridas, { fecha: new Date().toISOString(), gastos: hf.control.gasto.gastos, reutilizados: (r.ia?.usos ?? []).filter(u => u.reusado).length, creditos, omitidos: hf.control.gasto.omitidos, saldoAntes: hf.saldoAntes, saldoDespues }], total: Math.round((hf.previo.total + creditos) * 10000) / 10000 };
  fs.writeFileSync(hf.archivoGastos, JSON.stringify(j, null, 2)); console.log(`[higgsfield] gastado en esta corrida: ${creditos} créditos · acumulado ${j.total} de ${j.presupuesto} · saldo ${saldoDespues}`);
}
console.log("OBSERVACIONES:\n" + r.observaciones.map(o => " - " + o).join("\n"));
fs.rmSync(out, { force: true });
