/**
 * EDITORIAL · HTML único + render cuadro a cuadro (Chrome sin cabeza vía puppeteer-core, el mismo navegador del motor de video) + mezcla de audio.
 * Lo único que impide el host aquí: una página que lanza errores de ejecución («código que no corre»).
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { closeBrowser, findBrowser, launchBrowser } from "../video";
import type { DatosHtml } from "./editorialTimeline";

const leer = (d: string, f: string) => fs.readFileSync(path.join(d, f), "utf8");
export function dirEditorial(mediaDir: string): string { return path.join(mediaDir, "editorial"); }
export function armarHtml(datos: DatosHtml, mediaDir: string): string {
  const ed = dirEditorial(mediaDir), three = leer(path.join(mediaDir, "vendor"), "pradera-three.js");
  const safe = (s: string) => s.replace(/<\/script/gi, "<\\/script");
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>${datos.tema.marcaTexto} · video editorial</title>
<style>body{margin:0;background:#000}canvas{display:block;max-width:100%;max-height:100vh;object-fit:contain;margin:auto}</style>
<canvas id="stage" width="1080" height="1920"></canvas>
<script>${safe(three)}</script>
<script>${safe(leer(ed, "motor.js"))}</script>
<script>${safe(leer(ed, "visuales.js"))}</script>
<script>${safe(leer(ed, "visuales3d.js"))}</script>
<script>window.addEventListener("error",function(e){(window.__errores=window.__errores||[]).push(String(e.message))});E.arrancar(${safe(JSON.stringify(datos))});</script></html>`;
}
const run = (bin: string, args: string[]): Promise<{ out: string; err: string }> => new Promise((res, rej) => execFile(bin, args, { windowsHide: true, maxBuffer: 1e8 }, (e, out, err) => (e ? rej(new Error(`${bin}: ${String(err || e.message).slice(0, 400)}`)) : res({ out: String(out), err: String(err) }))));

export interface SalidaRender { ok: boolean; errores: string[]; avisosTexto: string[]; cuadros: number; segundos: number; /** Caja real del panel de cada escena (el motor la dimensiona al contenido): el verificador mide el golpe dentro de ella. */ cajas?: Record<string, { x: number; y: number; w: number; h: number }> }
/** Mezcla: voz normalizada + música bajo la voz con ducking (sidechain) y limitador. Devuelve la ruta del .m4a. */
export async function mezclar(o: { voz: string; musica?: string; salida: string; duracion: number; lead?: number }): Promise<string> {
  const lead = Math.round((o.lead ?? 0.3) * 1000), d = o.duracion;
  const args = ["-hide_banner", "-loglevel", "error", "-y", "-i", o.voz]; let fc: string;
  if (o.musica) {
    args.push("-stream_loop", "-1", "-i", o.musica);
    fc = `[0:a]aresample=48000,highpass=f=70,loudnorm=I=-16:TP=-1.5:LRA=7,adelay=${lead}:all=1,asplit=2[vo][sc];` +
      `[1:a]aresample=48000,atrim=duration=${d},asetpts=N/SR/TB,volume=0.55,afade=t=in:d=0.6,afade=t=out:st=${Math.max(0, d - 1.8)}:d=1.8[m];` +
      `[m][sc]sidechaincompress=threshold=0.03:ratio=10:attack=12:release=500:makeup=1[md];` +
      `[vo][md]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.89,aformat=channel_layouts=stereo[a]`;
  } else fc = `[0:a]aresample=48000,highpass=f=70,loudnorm=I=-16:TP=-1.5:LRA=7,adelay=${lead}:all=1,alimiter=limit=0.89,aformat=channel_layouts=stereo[a]`;
  args.push("-filter_complex", fc, "-map", "[a]", "-t", String(d), "-c:a", "aac", "-b:a", "192k", o.salida);
  await run("ffmpeg", args); return o.salida;
}
export async function renderizar(o: { html: string; salida?: string; audio?: string; fps?: number; navegador?: string; cuadros?: { dir: string; tiempos: number[] }; log?: (s: string) => void; formato?: "mp4"; /** Texto de los metadatos del archivo (p. ej. la marca de contenido generado con IA). */ comentario?: string }): Promise<SalidaRender> {
  const exe = findBrowser(o.navegador); if (!exe) throw new Error("No encuentro Chrome ni Edge para dibujar el video.");
  const live: { browser?: Awaited<ReturnType<typeof launchBrowser>>; profile?: string } = {}, fps = o.fps ?? 30, errores: string[] = [];
  const browser = await launchBrowser(exe, live, () => false, 60_000, "dibujar el video editorial", false);
  try {
    const page = await browser.newPage(); await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
    page.on("pageerror", e => errores.push(String((e as Error).message ?? e))); page.on("console", m => { if (m.type() === "error") errores.push(m.text().slice(0, 200)); });
    await page.goto(pathToFileURL(path.resolve(o.html)).href); await page.evaluate(() => (document as Document).fonts.ready);
    await page.evaluate(() => (window as any).pradera?.listo ?? true);   // las capturas reales del laboratorio (cuadros del juego) se decodifican antes del primer cuadro
    const prev = await page.evaluate(() => ({ ok: typeof (window as any).pradera?.frame === "function", d: (window as any).pradera?.duration as number, err: (window as any).__errores as string[] | undefined }));
    if (!prev.ok || errores.length || prev.err?.length) return { ok: false, errores: [...errores, ...(prev.err ?? []), ...(!prev.ok ? ["la página no creó window.pradera"] : [])], avisosTexto: [], cuadros: 0, segundos: 0 };
    const shot = async (t: number, tipo: "jpeg", q: number) => Buffer.from(await page.evaluate((t, tipo, q) => { (window as any).pradera.frame(t); return (document.querySelector("canvas") as HTMLCanvasElement).toDataURL("image/" + tipo, q).split(",")[1]; }, t, tipo, q), "base64");
    if (o.cuadros) { fs.mkdirSync(o.cuadros.dir, { recursive: true }); for (const [i, t] of o.cuadros.tiempos.entries()) fs.writeFileSync(path.join(o.cuadros.dir, `f${String(i).padStart(3, "0")}.jpg`), await shot(t, "jpeg", 0.92)); return { ok: !errores.length, errores, avisosTexto: await page.evaluate(() => (window as any).pradera.avisos as string[]), cuadros: o.cuadros.tiempos.length, segundos: prev.d }; }
    if (!o.salida) throw new Error("Falta la ruta de salida del video.");
    const n = Math.round(prev.d * fps), args = ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-"];
    if (o.audio) args.push("-i", o.audio);
    args.push("-map", "0:v", ...(o.audio ? ["-map", "1:a", "-c:a", "copy"] : []), "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-vf", "scale=in_range=pc:out_range=tv,format=yuv420p", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "iec61966-2-1", "-r", String(fps), "-t", String(prev.d), "-movflags", "+faststart", ...(o.comentario ? ["-metadata", `comment=${o.comentario}`] : []), o.salida);
    const { spawn } = await import("node:child_process"), ff = spawn("ffmpeg", args, { stdio: ["pipe", "ignore", "inherit"], windowsHide: true }), fin = new Promise<number>(r => ff.on("close", c => r(c ?? 1)));
    for (let i = 0; i < n; i++) { const buf = await shot(i / fps, "jpeg", 0.95); if (!ff.stdin.write(buf)) await new Promise<void>(r => ff.stdin.once("drain", () => r())); if (i % 300 === 0) o.log?.(`  [editorial] cuadro ${i}/${n}`); if (errores.length) break; }
    ff.stdin.end(); const code = await fin; if (code !== 0) errores.push("ffmpeg salió con " + code);
    const cajas = await page.evaluate(() => Object.fromEntries(((window as any).pradera.escenas as Array<{ id: string; box: { x: number; y: number; w: number; h: number } }>).map(e => [e.id, e.box])));
    return { ok: !errores.length, errores, avisosTexto: await page.evaluate(() => (window as any).pradera.avisos as string[]), cuadros: n, segundos: prev.d, cajas };
  } finally { await closeBrowser(browser); }
}
/** Hoja de contacto: cuadros a mitad y casi al final de cada escena, en una sola imagen. */
export async function hojaDeContacto(html: string, datos: DatosHtml, salida: string, o: { navegador?: string; cols?: number } = {}): Promise<string> {
  const tiempos = datos.escenas.flatMap(e => [e.start + (e.end - e.start) * .42, Math.max(e.start + .1, e.end - 0.75)]).map(t => Math.round(Math.min(datos.duration - .05, t) * 100) / 100);
  const dir = path.join(path.dirname(salida), "_hoja"); fs.rmSync(dir, { recursive: true, force: true });
  await renderizar({ html, cuadros: { dir, tiempos }, navegador: o.navegador });
  const cols = o.cols ?? 5, filas = Math.ceil(tiempos.length / cols);
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", path.join(dir, "f%03d.jpg"), "-vf", `scale=270:480,tile=${cols}x${filas}:padding=6:color=0x111111`, "-frames:v", "1", "-q:v", "3", salida]);
  fs.rmSync(dir, { recursive: true, force: true }); return salida;
}
