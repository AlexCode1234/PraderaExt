// Corrida REAL corta del pipeline de producción (fase 1): solo preproducción + animatic + crítico ciego, con el CLI de Claude (sesión ya iniciada).
//   node scripts/produccion-laboratorio.mjs [--dossier=ruta.md] [--out=carpeta] [--max=8] [--duracion=30] [--director=claude-fable-5-2] [--critico=claude-sonnet-5-5]
//   --retomar=ruta/biblia.json sigue una biblia cortada (presupuesto o cupo) desde la primera sección que falta. La biblioteca vive en <out>/biblioteca (compartida entre corridas).
// Usa las MISMAS piezas que la extensión: argsCli (modo «limpio», sin herramientas; el crítico solo con Read para abrir la hoja), las skills de oficio
//   --producir: tras la puerta del crítico anima cada escena con animarEscena real (Opus, ojo con Read, caja abrirValidador), monta y hace la hoja del video final.
//   --tope=22: llamadas a Claude de TODA la corrida (directores, crítico, animador y ojo). Voz: PRADERA_ELEVEN_KEY + PRADERA_ELEVEN_VOZ; sin ellas, mudo con subtítulos.
// cargadas como lo hace llmCall, el renderer y la hoja de contacto reales. No imprime credenciales; deja en la carpeta de la corrida biblia.json,
// animatic.mp4, su hoja y llamadas.json (modelo, ms, tokens, costo y el texto de cada respuesta, para diagnosticar).
import { build } from "esbuild";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), req = createRequire(import.meta.url);
const arg = (n, d) => (process.argv.find(a => a.startsWith(`--${n}=`)) ?? "").split("=").slice(1).join("=") || d;
const dossierRuta = path.resolve(arg("dossier", path.join(os.homedir(), "Pradera", "video-diario", "2026-11-28-investigacion.md")));
// cada corrida en su carpeta (corrida-AAAAMMDD-HHMMSS): una corrida nueva nunca pisa la biblia de otra (2026-11-22: un rebuild con --max=0 pisó la biblia real)
const base = path.resolve(arg("out", path.join(os.homedir(), "Pradera", "laboratorio", "produccion"))), out = path.join(base, `corrida-${new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15)}`);
if (!(Number(arg("max", "8")) > 0)) { console.error("--max debe ser 1 o más (cada corrida gasta cupo de Claude)"); process.exit(2); }
const retomar = arg("retomar", ""), max = Number(arg("max", "8")), duracion = Number(arg("duracion", "30")), mDirector = arg("director", "claude-fable-5-2"), mCritico = arg("critico", "claude-sonnet-5-5");
const producir = process.argv.includes("--producir"), mAnimador = arg("animador", "claude-opus-5-5"), tope = Number(arg("tope", "22"));
// --animatic=claude-sonnet-5-5: el animatic lo dibuja el animador en modo barato (1 intento, sin ojo) con este modelo; --animatic=titeres = como antes
const mAnimatic = arg("animatic", "claude-sonnet-5-5");
// al retomar, el animatic animado de esa corrida (animatic-guion.json junto a la biblia) se reutiliza: no se vuelven a pedir sus escenas
const previoAnRuta = retomar ? path.join(path.dirname(path.resolve(retomar)), "animatic-guion.json") : "", previoAn = previoAnRuta && fs.existsSync(previoAnRuta) ? JSON.parse(fs.readFileSync(previoAnRuta, "utf8")) : undefined;

const bundle = path.join(root, "test/.out/produccion-laboratorio.cjs"), entrada = path.join(root, "test/.out/produccion-laboratorio-entrada.ts");
fs.mkdirSync(path.dirname(bundle), { recursive: true });
fs.writeFileSync(entrada, [
  'export * from "../../src/runner/produccion";', 'export { renderVideoDetailed } from "../../src/runner/video";', 'export { hojaDeContacto } from "../../src/runner/hoja";',
  'export { loadSkills } from "../../src/agent/skills";', 'export { skillsParaPaso, textoSkills, skillsDeDirector } from "../../src/agent/contextoCapacidades";',
  'export { argsCli, perfilEfectivo, capsDeAyuda } from "../../src/runner/perfilAgente";', 'export { lanzarCli } from "../../src/runner/cliVivo";', 'export { parseClaudeResult } from "../../src/runner/llm";',
  'export { animarEscena, abrirValidador } from "../../src/runner/simulacion";', 'export { synthesizeVoice } from "../../src/runner/voice";', 'export { elevenVoz } from "../../src/runner/eleven";',
].join("\n"));
await build({ entryPoints: [entrada], bundle: true, platform: "node", format: "cjs", alias: { vscode: path.join(root, "test/vscode-stub.ts") }, outfile: bundle, logLevel: "error", external: ["better-sqlite3"] });
const M = req(bundle);

fs.mkdirSync(out, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-prod-")), neutro = path.join(tmp, "neutro"); fs.mkdirSync(neutro);
const skills = await M.loadSkills(path.join(root, "skills"), path.join(tmp, "sin-skills-de-usuario"));
// capacidades del CLI instalado leyendo su ayuda (no llama al modelo), como la extensión: sin esto argsCli cae al modo «global» (carga la config del usuario y no usa el prompt de sistema)
const ayuda = await new Promise(res => { const ch = M.lanzarCli("claude", ["--help"], { cwd: neutro, env: { ...process.env } }); let o = ""; ch.stdout.on("data", d => { o += d; }); ch.stderr.on("data", d => { o += d; }); ch.on("close", () => res(o)); });
const caps = M.capsDeAyuda("claude", ayuda);
const registro = [];
let lanzadas = 0;
const guardarRegistro = () => fs.writeFileSync(path.join(out, "llamadas.json"), JSON.stringify({ total: registro.length, costoUsd: Math.round(registro.reduce((a, x) => a + (x.costoUsd ?? 0), 0) * 10000) / 10000, llamadas: registro }, null, 2));
/** Una llamada al CLI de Claude como la hace la extensión (modo limpio). `imagen` = ruta: solo entonces se permite Read y la carpeta de trabajo es la de la imagen. */
async function claude(modelo, system, prompt, skillsIds, imagen) {
  // tope de TODA la corrida (directores + crítico + animador + ojo): se reserva antes de esperar, así las escenas en paralelo no lo pasan
  if (lanzadas >= tope) throw new Error(`se agotó el presupuesto de ${tope} llamadas a Claude de esta corrida`);
  lanzadas++;
  const sk = M.skillsParaPaso(skills, prompt.slice(0, 1500), system, 12_000, skillsIds), sistema = [system, M.textoSkills(sk)].filter(Boolean).join("\n\n");
  const perfil = M.perfilEfectivo("tarjeta", imagen ? { permitidas: ["Read"] } : undefined), sis = path.join(tmp, `sis-${registro.length}.txt`);
  fs.writeFileSync(sis, [perfil.system, sistema].filter(Boolean).join("\n\n"));
  const r = M.argsCli({ id: "claude", cli: "claude", type: "cli" }, perfil, "limpio", { caps, modelo, archivoSistema: sis });
  if (r.modo !== "limpio") throw new Error(`el CLI no admite el arranque limpio (${r.avisos.join(" ")}): no corro para no cargar la configuración del usuario`);
  const t0 = Date.now(), cwd = imagen ? path.dirname(imagen) : neutro, texto = imagen ? `${prompt}\n\nLa imagen es el archivo «${path.basename(imagen)}» de tu carpeta de trabajo: ábrelo con la herramienta Read y mírala antes de responder.` : prompt;
  const salida = await new Promise((res, rej) => {
    const ch = M.lanzarCli("claude", r.args, { cwd, env: { ...process.env } });
    let o = "", e = ""; const timer = setTimeout(() => { ch.kill(); rej(new Error("sin respuesta tras 300 s")); }, 300_000);
    ch.stdout.on("data", d => { o += d; }); ch.stderr.on("data", d => { e += d; });
    ch.on("close", code => { clearTimeout(timer); let err = false; try { err = JSON.parse(o)?.is_error === true; } catch { /* texto */ } code === 0 && !err ? res(o.trim()) : rej(new Error(`claude terminó con ${code}: ${(e || o).slice(0, 300)}`)); });
    ch.stdin.end(texto);
  });
  const p = M.parseClaudeResult(salida);
  registro.push({ n: registro.length + 1, rol: skillsIds[0], modelo: p.model ?? modelo, ms: Date.now() - t0, tokens: p.tokens, costoUsd: p.costUsd, conImagen: !!imagen, respuesta: p.text }); guardarRegistro();
  console.log(`  [llamada ${registro.length}] ${skillsIds[0]} · ${p.model ?? modelo} · ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return p.text;
}
const nivel = d => [{ nombre: mDirector, razon: "preset tripulacion-claude", fijo: true, ia: (s, p) => claude(mDirector, s, p, M.skillsDeDirector(`produccion-${d}`)) }];
const esc = Object.fromEntries(M.DIRECTORES.map(d => [d, nivel(d)]));
const vision = { ve: true, nombre: mCritico, llamar: (s, p, img) => claude(mCritico, s, p, ["produccion-critico"], img) };
const motor = {
  render: async (g, archivo, o) => { const r = await M.renderVideoDetailed({ scene: "guion", params: { guion: g, vozSeg: o?.vozSeg ?? [] }, out: archivo, width: M.ANCHO_MONTAJE ?? 1080, ...(o?.voces?.length ? { audio: { voice: o.voces.map(file => ({ file, at: 0 })) } } : {}) }); console.log(`  [video] ${path.basename(archivo)} · ${r.frames} cuadros, ${r.seconds} s, ${r.bytes} bytes`); return { archivo: r.path, bytes: r.bytes }; },
  hoja: (g, archivo, o) => M.hojaDeContacto(g, { archivo, ...(o.bytes !== undefined ? { bytes: o.bytes } : {}), ...(o.vozSeg ? { vozSeg: o.vozSeg } : {}), n: 12, cols: 4 }),
};
const dossier = fs.readFileSync(dossierRuta, "utf8"), tema = dossier.split(/\r?\n/).map(l => l.replace(/^#+\s*/, "").trim()).find(Boolean);
// --producir: animador real por escena (Opus por el CLI, ojo con Read sobre la carpeta del ojo, caja con navegador propia de la corrida)
let validador;
const animar = (spec, o) => (validador ??= M.abrirValidador()).then(v => M.animarEscena(spec, { ...o, validador: v, reintentos: o.barato ? 0 : 1 }));
// skills del animador según lo que pide su prompt (kit 3D, papel recortado): la primera es la de siempre (rol del registro)
const skillsAnim = p => ["animacion-de-personajes", ...(/PK\.q3d|\(3d\)/.test(p) ? ["animacion-3d-quaternius"] : []), ...(/PK\.papel|papel recortado/.test(p) ? ["animacion-papel-recortado"] : [])];
const modeloAnimatic = mAnimatic === "titeres" ? false : [{ nombre: mAnimatic, razon: "animatic barato", fijo: true, ia: (s, p) => claude(mAnimatic, s, p, skillsAnim(p)) }];
const modeloAnimacion = [{ nombre: mAnimador, razon: "animador de la corrida", fijo: true, ia: (s, p) => claude(mAnimador, s, p, skillsAnim(p)) }];
const ojo = { carpeta: path.join(out, "ojo"), cuadros: 5, vueltas: 1, ver: (s, p, img) => claude(mAnimador, s, p, ["animacion-de-personajes"], img) };
// voz del montaje: ElevenLabs si hay llave en PRADERA_ELEVEN_KEY (voz: PRADERA_ELEVEN_VOZ); si no, mudo con subtítulos
const llave = process.env.PRADERA_ELEVEN_KEY, vozId = process.env.PRADERA_ELEVEN_VOZ;
const voz = llave && vozId ? async lineas => { const r = await M.synthesizeVoice({ lines: lineas, out: path.join(out, "voz"), provider: "cloud", providerName: "ElevenLabs", speak: async text => M.elevenVoz({ key: llave }, { voiceId: vozId, text }) }); return { archivos: r.archivos, duraciones: r.duraciones }; } : undefined;
if (producir && !voz) console.log(`  [voz] ${llave ? "falta PRADERA_ELEVEN_VOZ (id de la voz)" : "sin PRADERA_ELEVEN_KEY"}: el video final va mudo con subtítulos`);
const t0 = Date.now();
let r;
try { r = await M.producirEpisodio({ tema, dossier, duracion, aspecto: "9:16", id: `lab-${path.basename(dossierRuta, ".md")}` }, {
  ...(retomar ? { retomar: JSON.parse(fs.readFileSync(path.resolve(retomar), "utf8")) } : {}), esc, vision, motor, carpeta: out, biblioteca: new M.BibliotecaProduccion(path.join(base, "biblioteca")), maxLlamadas: max, reintentos: 1, log: l => console.log(l),
  animar, modeloAnimatic, ...(previoAn ? { animaticPrevio: previoAn } : {}),
  ...(producir ? { producir: true, modeloAnimacion, ojo, ...(voz ? { voz } : {}) } : {}),
}); } finally { guardarRegistro(); if (validador) await validador.then(v => v.cerrar(), () => undefined); }
const pr = r.produccion;
console.log(JSON.stringify({ ok: r.ok, etapa: r.etapa, llamadas: r.llamadas, biblia: r.archivoBiblia, animatic: r.animatic?.archivo, animaticAnimadas: r.animatic?.animadas, hoja: r.animatic?.hoja, critica: r.critica && { fuente: r.critica.fuente, puntajes: r.critica.puntajes, promedio: r.critica.promedio, pasa: r.critica.pasa, culpable: r.critica.culpable }, revision: r.revision && { director: r.revision.director, cambio: r.revision.cambio }, notas: r.biblia.notas.map(n => `${n.de}->${n.para}: ${n.atendida ? "atendida" : n.resultado}`), biblioteca: r.biblioteca,
  ...(pr ? { video: pr.archivo, hojaVideo: pr.hoja, conVoz: pr.conVoz, reglasVideo: pr.metricas?.reglas.map(x => `${x.ok ? "OK" : x.aviso ? "AVISO" : "FALLA"} ${x.id}: ${x.detalle}`.slice(0, 200)), escenas: pr.escenas.map(e => ({ escena: e.escena, animada: e.ok, llamadas: e.llamadas, movimientoAntes: e.ojo?.antes?.movimiento, movimientoDespues: e.ojo?.despues?.movimiento, ojo: e.ojo && `${e.ojo.modo} ${e.ojo.vueltas} vuelta(s)${e.ojo.corrigio ? " corrigió" : ""}`, notas: e.avisos.slice(0, 2).map(t => t.slice(0, 160)) })) } : {}),
  llamadasClaude: registro.length, costoUsd: Math.round(registro.reduce((a, x) => a + (x.costoUsd ?? 0), 0) * 10000) / 10000, carpeta: out, minutos: Math.round((Date.now() - t0) / 600) / 100 }, null, 2));
for (const a of r.avisos) console.log("aviso:", a);
fs.rmSync(tmp, { recursive: true, force: true });
