/**
 * VIDEO LOCAL (imagen → clip): anima una imagen en este equipo con Wan 2.2 TI2V 5B (GGUF) corrido por `sd-cli -M vid_gen`
 * (stable-diffusion.cpp, el mismo programa de la «Imagen local»), sin nube. Medido en una GPU NVIDIA de 8 GB: ~3 min para 3,4 s a 832x480.
 *  - Los modelos salen de los ajustes `pradera.localVideo.*` (con auto-detección en `~/ia-local/modelos`); el programa, de `pradera.localImage.exe`.
 *  - sd-cli entrega un .webm (VP8); ffmpeg lo pasa a MP4 H.264 (yuv420p, crf 20). ffmpeg se busca en PATH y en la carpeta de WinGet.
 *  - Una sola generación sd-cli a la vez en todo el motor (cola compartida con la imagen local, sdcola.ts). La conversión con ffmpeg corre FUERA de la cola (usa CPU).
 *  - Se escribe en temporales junto al destino y solo se renombra si el resultado es válido: nunca queda un archivo a medias.
 *  - Deja una bitácora `<salida>.log` con el comando, los tiempos y las últimas líneas de sd-cli.
 * No depende de VS Code: se prueba solo (con un sd-cli y un ffmpeg falsos).
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { randomBytes } from "node:crypto";
import { spawnLimited, minimalEnv, whichAll } from "./code";
import { enqueueSd, sdStats } from "./sdcola";

export const DOCS_HINT_VIDEO = "Mira docs/generacion-local.md (pasos para instalarlo a mano).";
/** Resolución por aspecto (múltiplos de 32, medidas con Wan 2.2 5B en 8 GB). */
export const VIDEO_PRESETS: Record<string, [number, number]> = { horizontal: [832, 480], vertical: [480, 832] };
/** Los formatos de la «Imagen local» y de los flujos se reducen a uno de los dos. */
const ALIAS: Record<string, string> = { "16:9": "horizontal", "1:1": "horizontal", "9:16": "vertical", "4:5": "vertical" };
export const FPS = 24, SEG_MIN = 2, SEG_MAX = 5, SEG_DEFECTO = 3.4, PASOS = 20, PROMPT_MAX = 1000;
export const DEFAULT_TIMEOUT_S = 1500, MAX_TIMEOUT_S = 3600;
/** Máximo de clips animados por video (tope duro; la tarjeta Director lo baja con «maxClips»). */
export const MAX_CLIPS_VIDEO = 2;
export const NEGATIVO = "blurry, distorted, morphing, melting, new objects, scene change, worst quality";
export const EXTRA_DEFECTO = ["--offload-to-cpu", "--diffusion-fa"];
const MODELOS_DIRS = [path.join(os.homedir(), "ia-local", "modelos")];
const SD_EXES = [path.join(os.homedir(), "ia-local", "sd", "sd-cli.exe")];
const NOMBRES = { model: "Wan2.2-TI2V-5B-Q5_K_M.gguf", t5: "umt5-xxl-encoder-Q5_K_M.gguf", vae: "Wan2.2_VAE.safetensors", tae: "taew2_2.safetensors" };
const MANAGED = new Set(["-M", "--mode", "-p", "--prompt", "-n", "--negative-prompt", "-i", "--init-img", "-o", "--output", "-W", "--width", "-H", "--height", "-s", "--seed", "--steps", "--cfg-scale", "--sampling-method", "--flow-shift", "--video-frames", "--fps", "--diffusion-model", "--t5xxl", "--taesd", "--vae"]);

export interface LocalVideoCfg {
  exe: string; model: string; t5: string; vae: string; tae: string; ffmpeg: string;
  extraArgs?: string[]; timeoutS?: number;
  /** SOLO para pruebas: argumentos que van ANTES de los de sd-cli / de ffmpeg (para correr un guion de Node en vez del programa real). */
  prefixArgs?: string[]; ffmpegPrefixArgs?: string[];
}
export interface LocalVideoOpts { image: string; prompt: string; width: number; height: number; frames: number; seconds: number; seed: number; out: string }
export interface LocalVideoResult { archivo: string; semilla: number; ancho: number; alto: number; cuadros: number; fps: number; segundos: number; ms: number; msGeneracion: number; msConversion: number; bitacora: string }

const isFile = (p: string) => { try { return !!p && fs.statSync(p).isFile(); } catch { return false; } };

/** ffmpeg: PATH primero y, en Windows, la carpeta de paquetes de WinGet (Gyan.FFmpeg). */
export function findFfmpeg(): string {
  const hit = whichAll("ffmpeg")[0]; if (hit) return hit;
  const pk = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), "Microsoft", "WinGet", "Packages");
  try {
    for (const d of fs.readdirSync(pk)) {
      if (!/^Gyan\.FFmpeg/i.test(d)) continue;
      const root = path.join(pk, d);
      for (const v of fs.readdirSync(root)) { const f = path.join(root, v, "bin", process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg"); if (isFile(f)) return f; }
    }
  } catch { /* sin WinGet */ }
  return "";
}

/** Lo que la persona puso en los ajustes; lo vacío se completa con lo que haya en las carpetas conocidas. */
export function cfgFromSettings(get: (key: string) => unknown, o: { dirs?: string[]; exes?: string[]; ffmpeg?: () => string } = {}): LocalVideoCfg {
  const s = (k: string) => String(get(k) ?? "").trim();
  const dirs = o.dirs ?? MODELOS_DIRS, auto = (nombre: string) => { for (const d of dirs) { const f = path.join(d, nombre); if (isFile(f)) return f; } return ""; };
  const exe = s("localImage.exe") || (o.exes ?? SD_EXES).find(isFile) || "";
  const extra = get("localVideo.extraArgs"), t = Number(get("localVideo.timeoutSeconds"));
  return { exe, model: s("localVideo.model") || auto(NOMBRES.model), t5: s("localVideo.t5") || auto(NOMBRES.t5), vae: s("localVideo.vae") || auto(NOMBRES.vae), tae: s("localVideo.tae") || auto(NOMBRES.tae), ffmpeg: (o.ffmpeg ?? findFfmpeg)(),
    extraArgs: Array.isArray(extra) ? extra.map(String) : undefined, timeoutS: Number.isFinite(t) && t > 0 ? t : undefined };
}

/** Qué falta para poder animar: lista de problemas en español (vacía = todo está). No toca la GPU ni ejecuta nada. */
export function missingLocalVideo(cfg: LocalVideoCfg): string[] {
  const out: string[] = [];
  const need: Array<[string, string, string]> = [[cfg.exe, "el programa sd-cli", "pradera.localImage.exe"], [cfg.model, "el modelo de video Wan 2.2 (.gguf)", "pradera.localVideo.model"], [cfg.t5, "el codificador de texto umt5 (.gguf)", "pradera.localVideo.t5"], [cfg.ffmpeg, "ffmpeg (para el MP4)", "PATH"]];
  for (const [p, what, key] of need) {
    if (!p) out.push(`falta ${what} (ajuste ${key})`);
    else if (!isFile(p)) out.push(`no encuentro ${what} en «${p}» (revisa ${key})`);
  }
  if (!cfg.tae && !cfg.vae) out.push("falta el decodificador: el TAE rápido o el VAE (ajustes pradera.localVideo.tae / pradera.localVideo.vae)");
  for (const [p, key] of [[cfg.tae, "tae"], [cfg.vae, "vae"]] as const) if (p && !isFile(p)) out.push(`no encuentro el archivo de pradera.localVideo.${key} en «${p}»`);
  return out;
}

/** Cuadros de Wan: 4n+1 más cercano a segundos·24 (3,4 s → 81). */
export function cuadrosDe(seconds: number): number { return Math.round((seconds * FPS - 1) / 4) * 4 + 1; }

/** Ancho y alto de un PNG (cabecera IHDR) o null. */
export function dimensionesPng(file: string): [number, number] | null {
  try { const fd = fs.openSync(file, "r"); try { const b = Buffer.alloc(24); if (fs.readSync(fd, b, 0, 24, 0) < 24 || b.readUInt32BE(0) !== 0x89504e47) return null; return [b.readUInt32BE(16), b.readUInt32BE(20)]; } finally { fs.closeSync(fd); } } catch { return null; }
}

/** El movimiento va SIEMPRE con la regla conservadora de Wan 5B: lo que ya está en la imagen se mueve, nada nuevo aparece. */
export function promptMovimiento(m: string): string {
  const t = m.replace(/\s+/g, " ").trim().replace(/[.\s]+$/, "");
  return /the scene stays the same/i.test(t) ? t : `${t}, the scene stays the same`;
}

/** Valida y normaliza lo que pidió la tarjeta. Los errores dicen qué campo y qué rango. */
export function normalizeLocalVideo(o: { image?: unknown; prompt?: unknown; seconds?: unknown; preset?: unknown; seed?: unknown }): Omit<LocalVideoOpts, "out"> {
  const image = String(o.image ?? "").trim();
  if (!image) throw new Error("Falta la imagen que se va a animar («Imagen»).");
  const prompt = String(o.prompt ?? "").trim();
  if (!prompt) throw new Error("Falta describir el movimiento («Movimiento»): solo cómo se mueve lo que ya está en la imagen, en inglés.");
  if (prompt.length > PROMPT_MAX) throw new Error(`El movimiento es demasiado largo (${prompt.length} caracteres; máximo ${PROMPT_MAX}).`);
  if (prompt.includes("\0")) throw new Error("El movimiento trae un carácter nulo: no es texto válido.");
  const sec = o.seconds === undefined || o.seconds === "" ? SEG_DEFECTO : Number(String(o.seconds).replace(",", "."));
  if (!Number.isFinite(sec) || sec < SEG_MIN || sec > SEG_MAX) throw new Error(`Los segundos deben estar entre ${SEG_MIN} y ${SEG_MAX} (llegó ${String(o.seconds)}).`);
  let preset = String(o.preset ?? "").trim().toLowerCase();
  if (ALIAS[preset]) preset = ALIAS[preset];
  if (!preset || preset === "auto") { const d = dimensionesPng(path.resolve(image)); preset = d && d[1] > d[0] ? "vertical" : "horizontal"; }
  const p = VIDEO_PRESETS[preset]; if (!p) throw new Error(`Resolución desconocida «${String(o.preset)}» (usa horizontal 832x480, vertical 480x832, auto, o un formato 16:9, 9:16, 1:1, 4:5).`);
  let seed: number;
  if (o.seed === undefined || o.seed === "" || Number(o.seed) < 0) seed = randomBytes(4).readUInt32BE(0) % 2_147_483_647;
  else { seed = Number(o.seed); if (!Number.isInteger(seed) || seed > 4_294_967_295) throw new Error(`La semilla debe ser un entero entre 0 y 4294967295 (llegó ${String(o.seed)}).`); }
  return { image, prompt: promptMovimiento(prompt), width: p[0], height: p[1], frames: cuadrosDe(sec), seconds: Math.round((cuadrosDe(sec) / FPS) * 10) / 10, seed };
}

/** Los argumentos exactos de sd-cli (el comando que dio el clip bueno: prueba 3 del laboratorio). */
export function buildArgs(cfg: LocalVideoCfg, o: LocalVideoOpts): string[] {
  const extra = cfg.extraArgs ?? EXTRA_DEFECTO;
  for (const a of extra) { if (typeof a !== "string") throw new Error("Las opciones extra (pradera.localVideo.extraArgs) deben ser una lista de textos."); if (MANAGED.has(a.split("=")[0])) throw new Error(`La opción extra «${a}» ya la pone Pradera: quítala de pradera.localVideo.extraArgs.`); }
  return [...(cfg.prefixArgs ?? []), "-M", "vid_gen", "--diffusion-model", cfg.model, ...(cfg.tae ? ["--taesd", cfg.tae] : ["--vae", cfg.vae]), "--t5xxl", cfg.t5,
    "-i", o.image, "-p", o.prompt, "-n", NEGATIVO, "--cfg-scale", "6.0", "--sampling-method", "euler", "--flow-shift", "3.0",
    "-W", String(o.width), "-H", String(o.height), "--video-frames", String(o.frames), "--steps", String(PASOS), "--fps", String(FPS), "-s", String(o.seed), ...extra, "-o", o.out];
}
/** webm (VP8) de sd-cli → MP4 H.264 (yuv420p, crf 20, sin audio, listo para streaming). */
export function ffmpegArgs(cfg: LocalVideoCfg, entrada: string, salida: string): string[] {
  return [...(cfg.ffmpegPrefixArgs ?? []), "-y", "-hide_banner", "-loglevel", "error", "-i", entrada, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-preset", "medium", "-movflags", "+faststart", "-an", salida];
}

const tailText = (s: string, n = 600) => { const t = s.trim(); return t.length > n ? "…" + t.slice(t.length - n) : t; };
const esWebm = (f: string) => { try { const fd = fs.openSync(f, "r"); try { const b = Buffer.alloc(4); return fs.readSync(fd, b, 0, 4, 0) === 4 && b.readUInt32BE(0) === 0x1a45dfa3 && fs.fstatSync(fd).size > 32; } finally { fs.closeSync(fd); } } catch { return false; } };
const esMp4 = (f: string) => { try { const fd = fs.openSync(f, "r"); try { const b = Buffer.alloc(8); return fs.readSync(fd, b, 0, 8, 0) === 8 && b.subarray(4, 8).toString("latin1") === "ftyp" && fs.fstatSync(fd).size > 32; } finally { fs.closeSync(fd); } } catch { return false; } };

/**
 * Anima la imagen. `out` es el MP4 final. Espera su turno si hay otro sd-cli en curso (cola compartida con la imagen local).
 * Errores en español: qué falta, qué rechazó el programa o cuánto tardó.
 */
export async function generateLocalVideo(cfg: LocalVideoCfg, req: LocalVideoOpts, hooks: { onLog?: (l: string) => void; onQueued?: () => void } = {}): Promise<LocalVideoResult> {
  const missing = missingLocalVideo(cfg);
  if (missing.length) throw new Error(`El video local no está listo: ${missing.join("; ")}. ${DOCS_HINT_VIDEO}`);
  const image = path.resolve(req.image);
  if (!isFile(image)) throw new Error(`No existe la imagen que se iba a animar: ${image}`);
  let out = path.resolve(req.out); if (!/\.mp4$/i.test(out)) out += ".mp4";
  const o: LocalVideoOpts = { ...req, image, out };
  buildArgs(cfg, { ...o, out: "x.webm" });         // valida las opciones extra ANTES de esperar turno
  if (sdStats.live > 0 || sdStats.queued > 0) hooks.onQueued?.();
  const dir = path.dirname(out), id = randomBytes(4).toString("hex"), webm = path.join(dir, `.${path.basename(out, ".mp4")}-${id}.tmp.webm`), mp4 = path.join(dir, `.${path.basename(out, ".mp4")}-${id}.tmp.mp4`);
  const bitacora = out.replace(/\.mp4$/i, "") + ".log", lineas: string[] = [];
  const log = (l: string) => { lineas.push(l); hooks.onLog?.(l.slice(0, 300)); };
  await fs.promises.mkdir(dir, { recursive: true });
  const t0 = Date.now(), timeoutS = Math.min(MAX_TIMEOUT_S, Math.max(1, cfg.timeoutS ?? DEFAULT_TIMEOUT_S));
  let tGen = 0, tConv = 0;
  const escribirBitacora = async (resultado: string) => { try { await fs.promises.writeFile(bitacora, [`# video local ${new Date().toISOString()}`, `resultado: ${resultado}`, `generación: ${Math.round(tGen / 1000)} s · conversión: ${Math.round(tConv / 1000)} s · total: ${Math.round((Date.now() - t0) / 1000)} s`, `sd-cli: ${path.basename(cfg.exe)} ${buildArgs({ ...cfg, prefixArgs: [] }, { ...o, out: "<tmp>.webm" }).map(a => (/\s/.test(a) ? JSON.stringify(a) : a)).join(" ")}`, "", ...lineas.slice(-60)].join("\n") + "\n", "utf8"); } catch { /* la bitácora nunca tumba la generación */ } };
  try {
    // 1) sd-cli, dentro de la cola de GPU
    let lastLine = "";
    await enqueueSd(async () => {
      const tg = Date.now();
      try {
        const r = await spawnLimited({ cmd: cfg.exe, args: buildArgs(cfg, { ...o, out: webm }), cwd: path.dirname(cfg.exe), env: minimalEnv(), timeoutMs: timeoutS * 1000, maxOutput: 200_000,
          onChunk: (_k, t) => { for (const l of t.split("\n")) { const x = l.trim(); if (x) { lastLine = x; log(x); } } } });
        if (r.timedOut) throw new Error(`La animación tardó más de ${timeoutS} s y se detuvo (se cerró el programa y todo lo que lanzó). Prueba menos segundos o sube pradera.localVideo.timeoutSeconds.`);
        if (r.spawnError) throw new Error(`No pude arrancar «${cfg.exe}»: ${r.spawnError.code === "ENOENT" ? "no existe" : r.spawnError.code === "EACCES" || r.spawnError.code === "EPERM" ? "no tengo permiso para ejecutarlo" : r.spawnError.message}. ${DOCS_HINT_VIDEO}`);
        if (r.code !== 0) throw new Error(`sd-cli terminó con error (código ${r.code}): ${tailText(r.stderr || r.stdout || lastLine) || "sin mensaje"}`);
        if (!esWebm(webm)) throw new Error(`sd-cli terminó sin crear un video válido${lastLine ? ` (última línea: ${tailText(lastLine, 200)})` : ""}.`);
      } finally { tGen = Date.now() - tg; }
    });
    // 2) ffmpeg, fuera de la cola
    const tc = Date.now();
    const rc = await spawnLimited({ cmd: cfg.ffmpeg, args: ffmpegArgs(cfg, webm, mp4), cwd: dir, env: minimalEnv(), timeoutMs: 300_000, maxOutput: 100_000, onChunk: (_k, t) => { for (const l of t.split("\n")) if (l.trim()) log(`[ffmpeg] ${l.trim()}`); } });
    tConv = Date.now() - tc;
    if (rc.spawnError) throw new Error(`No pude arrancar ffmpeg «${cfg.ffmpeg}»: ${rc.spawnError.message}`);
    if (rc.timedOut) throw new Error("ffmpeg tardó más de 5 minutos convirtiendo el clip a MP4 y se detuvo.");
    if (rc.code !== 0) throw new Error(`ffmpeg no pudo convertir el clip a MP4 (código ${rc.code}): ${tailText(rc.stderr || rc.stdout) || "sin mensaje"}`);
    if (!esMp4(mp4)) throw new Error("ffmpeg terminó sin crear un MP4 válido.");
    await fs.promises.rename(mp4, out);
    await escribirBitacora("ok");
    return { archivo: out, semilla: o.seed, ancho: o.width, alto: o.height, cuadros: o.frames, fps: FPS, segundos: o.seconds, ms: Date.now() - t0, msGeneracion: tGen, msConversion: tConv, bitacora };
  } catch (e) {
    await escribirBitacora(`error: ${(e as Error).message.slice(0, 300)}`);
    throw e;
  } finally { await Promise.all([fs.promises.rm(webm, { force: true }), fs.promises.rm(mp4, { force: true })]).catch(() => undefined); }
}

/** Saca los cuadros de un clip MP4 como JPEG (`dir/c0001.jpg`…) para que el render del video los dibuje como fondo. Devuelve las rutas en orden. */
export async function extraerCuadros(cfg: Pick<LocalVideoCfg, "ffmpeg" | "ffmpegPrefixArgs">, mp4: string, dir: string): Promise<string[]> {
  await fs.promises.mkdir(dir, { recursive: true });
  const r = await spawnLimited({ cmd: cfg.ffmpeg, args: [...(cfg.ffmpegPrefixArgs ?? []), "-y", "-hide_banner", "-loglevel", "error", "-i", mp4, "-q:v", "3", path.join(dir, "c%04d.jpg")], cwd: dir, env: minimalEnv(), timeoutMs: 120_000, maxOutput: 100_000 });
  if (r.spawnError || r.timedOut || r.code !== 0) throw new Error(`No pude sacar los cuadros del clip: ${r.spawnError?.message ?? (r.timedOut ? "ffmpeg tardó demasiado" : tailText(r.stderr || r.stdout) || `código ${r.code}`)}`);
  const lista = (await fs.promises.readdir(dir)).filter(f => /^c\d{4}\.jpg$/.test(f)).sort().map(f => path.join(dir, f));
  if (!lista.length) throw new Error("ffmpeg no sacó ningún cuadro del clip.");
  return lista;
}

// ---------------------------------------------------------------- animar las imágenes de un video del Director
export interface ClipsAnimados { clips: Record<string, { fps: number; frames: string[] }>; archivos: Array<{ escena: number; archivo: string; ms: number }>; avisos: string[]; tmp: string }
/**
 * Dentro del armado del video: genera un clip por cada imagen que el Director pidió animar (`animarImagen` + `movimiento`, máx. MAX_CLIPS_VIDEO) y
 * saca sus cuadros para que el render los dibuje de fondo. Una imagen cuyo clip falla (o cuyo pedido es inválido) NO detiene el video: queda con la imagen
 * fija y se devuelve un aviso. `tmp` es la carpeta de cuadros (bórrala cuando termine el render).
 */
export async function animarEscenas(cfg: LocalVideoCfg, escenas: Array<{ datos?: Record<string, unknown> }>, filas: unknown,
  o: { salida: string; resolver?: (p: string) => string; semilla?: number; onLog?: (l: string) => void; tmpBase?: string; generar?: typeof generateLocalVideo; extraer?: typeof extraerCuadros; validar: (m: unknown) => { ok: boolean; texto: string; motivo?: string } }): Promise<ClipsAnimados> {
  const res: ClipsAnimados = { clips: {}, archivos: [], avisos: [], tmp: "" };
  const lista = (Array.isArray(filas) ? filas : []).filter((f): f is Record<string, unknown> => !!f && typeof f === "object");
  const pedidos = lista.filter(f => f.animarImagen === true || ["si", "sí", "true", "1"].includes(String(f.animarImagen ?? "").trim().toLowerCase()));
  if (!pedidos.length) return res;
  const gen = o.generar ?? generateLocalVideo, ext = o.extraer ?? extraerCuadros, resolver = o.resolver ?? ((p: string) => path.resolve(p));
  const falta = missingLocalVideo(cfg);
  if (falta.length) { res.avisos.push(`No animé ${pedidos.length} imagen(es): el video local no está listo (${falta.join("; ")}). Quedan con la imagen fija.`); return res; }
  res.tmp = await fs.promises.mkdtemp(path.join(o.tmpBase ?? os.tmpdir(), "pradera-clips-"));
  const base = o.salida.replace(/\.mp4$/i, "");
  let hechos = 0;
  for (const f of pedidos) {
    const n = Number(f.escena), r = `escena ${String(f.escena ?? "?")}`;
    if (hechos >= MAX_CLIPS_VIDEO) { res.avisos.push(`${r}: ya hay ${MAX_CLIPS_VIDEO} clips animados (el máximo por video); queda con la imagen fija.`); continue; }
    const esc = Number.isInteger(n) ? escenas[n - 1] : undefined, key = esc?.datos && typeof esc.datos.imagen === "string" ? esc.datos.imagen : "";
    if (!key) { res.avisos.push(`${r}: no tiene imagen para animar (la imagen no se generó o la escena no la usa); queda como está.`); continue; }
    const mv = o.validar(f.movimiento);
    if (!mv.ok) { res.avisos.push(`${r}: no se animó la imagen: ${mv.motivo}.`); continue; }
    try {
      const op = normalizeLocalVideo({ image: resolver(key), prompt: mv.texto, preset: "auto", ...(o.semilla !== undefined ? { seed: o.semilla } : {}) });
      const clip = await gen(cfg, { ...op, out: `${base}-clip-escena-${n}.mp4` }, { onLog: o.onLog });
      const frames = await ext(cfg, clip.archivo, path.join(res.tmp, `e${n}`));
      res.clips[key] = { fps: clip.fps, frames }; res.archivos.push({ escena: n, archivo: clip.archivo, ms: clip.ms }); hechos++;
    } catch (e) { res.avisos.push(`${r}: el clip animado falló y la escena sigue con la imagen fija: ${(e as Error).message.split("\n")[0].slice(0, 300)}`); }
  }
  return res;
}
