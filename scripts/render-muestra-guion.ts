/** Render operativo local: no llama IA, no publica y no genera imágenes ni voces de pago. */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { catalogo, compilarGuion, lineasDeVoz, normalizarGolpes, srtDeCompilado, validarGuion } from "../src/runner/guion";
import { golpesNarrativos } from "../src/runner/guionEditorial";
import { synthesizeVoice } from "../src/runner/voice";
import { renderVideoDetailed } from "../src/runner/video";
import { hojaDeContacto } from "../src/runner/hoja";
import { audioParaRevision } from "../src/runner/oido";

async function main() {
  const args = process.argv.slice(2), arg = (nombre: string) => args[args.indexOf(nombre) + 1];
  if (!args.includes("--imagen") || !args.includes("--out")) throw new Error("Uso: --imagen <PNG existente> --out <MP4 nuevo>");
  const imagen = path.resolve(arg("--imagen")), out = path.resolve(arg("--out")), prefix = out.replace(/\.mp4$/i, "");
  if (!/\.mp4$/i.test(out)) throw new Error("La salida debe terminar en .mp4.");
  await fs.access(imagen);
  await fs.mkdir(path.dirname(out), { recursive: true });
  const nombre = path.basename(prefix).toLowerCase(), existentes = (await fs.readdir(path.dirname(out))).filter(n => {
    const t = n.toLowerCase(); return t === nombre || t.startsWith(nombre + ".") || t.startsWith(nombre + "-");
  });
  if (existentes.length) throw new Error("El prefijo ya tiene archivos: elige uno nuevo para conservarlos. " + existentes.join(", "));
  const cat = catalogo(), fuente = JSON.parse(await fs.readFile(path.resolve("examples/guion-editorial/noticia-clara.json"), "utf8"));
  const bruto = JSON.parse(JSON.stringify(fuente.guion).replaceAll("__escenario__.png", imagen.replaceAll("\\", "/")));
  const v = validarGuion(bruto, cat); if (!v.ok || !v.guion) throw new Error(v.errores.join(" "));
  if (v.avisos.some(s => /se recortó/.test(s))) throw new Error("Hay texto recortado: " + v.avisos.join(" "));
  const guion = v.guion;
  const lineas = lineasDeVoz(guion);
  const voz = args.includes("--audio-json") ? JSON.parse(await fs.readFile(path.resolve(arg("--audio-json")), "utf8")) as Awaited<ReturnType<typeof synthesizeVoice>>
    : await synthesizeVoice({ lines: lineas, out: prefix + "-voz", provider: "windows", voice: "Sabina", rate: 0, log: console.log });
  if (JSON.stringify(voz.lineas) !== JSON.stringify(lineas) || voz.archivos.length !== lineas.length || voz.duraciones.length !== lineas.length || voz.duraciones.some(s => !Number.isFinite(s) || s <= 0)) throw new Error("Las voces recibidas no corresponden exactamente al guion o faltan duraciones.");
  for (const file of voz.archivos) await fs.access(file);
  const musica = args.includes("--musica") ? path.resolve(arg("--musica")) : undefined;
  if (musica) { await fs.access(musica); guion.audio = { ...guion.audio, musica: { archivo: musica, ganancia: .5 } }; }
  const tiempos = compilarGuion(guion, { cat, vozSeg: voz.duraciones });
  // La duración real de la voz puede ampliar la escena: los cambios visuales la acompañan entera.
  guion.escenas.forEach((e, i) => { e.dur = tiempos.escenas[i].dur; e.golpes = normalizarGolpes(golpesNarrativos(tiempos.escenas[i].dur), 30, "Muestra", []); });
  const comp = compilarGuion(guion, { cat, vozSeg: voz.duraciones });
  if (comp.escenas.some(e => e.golpes?.some(g => !Number.isFinite(g.dur)))) throw new Error("Hay un cambio visual sin duración válida.");
  await fs.writeFile(prefix + ".guion.json", JSON.stringify({ ...fuente, guion, voz: { proveedor: voz.proveedor, voz: voz.voz, duraciones: voz.duraciones } }, null, 2), "utf8");
  const audio = { voice: voz.archivos.map((file, i) => ({ file, at: comp.voces![i].at })), scene: true, ...(musica ? { music: { file: musica, gain: .5, duckUnderVoice: true } } : {}) };
  let ultimo = -1;
  const video = await renderVideoDetailed({ scene: "guion", out, params: { guion, vozSeg: voz.duraciones }, width: 1280, height: 720, fps: 30, audio,
    onProgress: (n, total) => { const pct = Math.floor(n / total * 10) * 10; if (pct !== ultimo) { ultimo = pct; console.log(`Render ${pct}%`); } } });
  await fs.writeFile(prefix + ".srt", srtDeCompilado(comp), "utf8");
  const hoja = await hojaDeContacto(guion, { archivo: prefix + "-hoja.jpg", bytes: video.bytes, vozSeg: voz.duraciones, cat });
  const audioRevision = await audioParaRevision(out, prefix + ".audio.wav");
  const evidencia = { video, voz: { nombre: voz.voz, proveedor: voz.proveedor, idioma: voz.idioma }, hoja: hoja.hoja, metricas: hoja.metricas, audioRevision };
  await fs.writeFile(prefix + ".evidencia.json", JSON.stringify(evidencia, null, 2), "utf8");
  console.log(JSON.stringify({ archivo: video.path, segundos: video.seconds, bytes: video.bytes, hoja: hoja.hoja, medicion: hoja.metricas.resumen, audioRevision }, null, 2));
}
main().catch(e => { console.error(e); process.exitCode = 1; });
