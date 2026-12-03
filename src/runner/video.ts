import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
import { normalizarMp4, type ResultadoLoudnorm } from "./loudnorm";
import { fuenteKit, activosKit, type ActivosKit } from "./kitAnimacion";
import { catalogo, validarGuion, compilarGuion, fuentesDe, imagenesDe, leerImagenUsuario, modelos3dDe, usaCapa3d, usaSimulacion3d, tamanoAspecto, parseGuion, type Compilado, type Guion, type Aspecto } from "./guion";

/**
 * VIDEO POR CÓDIGO — renderiza una escena HTML a un MP4 sin ffmpeg ni modelos de video.
 *
 * Cómo funciona: abre el Chrome o Edge ya instalado, sin cabeza (puppeteer-core, no descarga Chromium), carga la escena
 * en una página SIN RED, y dentro de la página dibuja cuadro a cuadro (t = cuadro / fps, sin relojes reales), codifica con
 * WebCodecs (H.264; VP9 si no hay H.264) y multiplexa con mp4-muxer. El archivo vuelve a Node por trozos en base64.
 *
 * CONTRATO DE ESCENA. La página define:
 *
 *   window.pradera = {
 *     duration?: number,                                  // segundos, si la tarjeta no los fija
 *     setup?(): void | Promise<void>,                     // una vez, antes del primer cuadro
 *     frame(t: number, i: number): void | Promise<void>,  // dibuja el cuadro i en el instante t (segundos)
 *   };
 *
 * y dibuja en `<canvas id="stage">` (el motor le pone el tamaño pedido antes de setup). Si no hay ese lienzo, la escena
 * se toma como DOM y cada cuadro sale por captura de pantalla: funciona, pero es varias veces más lento.
 * Antes de cargar la escena el motor deja `window.PRADERA_VIDEO = { width, height, fps, seconds, frames }`,
 * `window.PRADERA_PARAMS` (los parámetros de la tarjeta) y `window.PraderaVideo` (media/video/pradera-video.js).
 * La escena debe ser determinista: nada de Date.now, Math.random sin semilla, requestAnimationFrame ni red.
 *
 * AUDIO (opcional, `audio` en las opciones). Sin ffmpeg: Node lee los archivos de voz o música y se los pasa a la página, que los
 * mezcla con la música y los efectos generados por código (media/video/pradera-audio.js) sobre un OfflineAudioContext de
 * 48 kHz estéreo, codifica la mezcla con WebCodecs AudioEncoder (AAC; Opus si no hay AAC) y la agrega como pista del MP4.
 * La escena puede declarar sus marcas de sonido: window.pradera.audio = () => ({ sfx: [{ at, type, gain? }], music?: { mood, seed } }).
 * Sin `audio` el MP4 sale mudo, igual que antes.
 *
 * NUNCA SE QUEDA COLGADO: hay un tope total (`timeoutMs`), un tope sin avance (`stallMs`) y el navegador se cierra siempre;
 * si no responde al cierre en unos segundos, se mata el proceso. Con el equipo cargado Chrome a veces no termina de ABRIR
 * (puppeteer.launch no vuelve nunca): por eso la apertura tiene su propio tope, se reintenta una vez y el Chrome que quedó
 * a medio abrir se mata buscándolo por su carpeta de perfil temporal.
 */

export const VIDEO_SCENES = ["camara-pixel", "texto-cinetico", "dato-grande", "terminal", "guion", "capa3d"] as const;
/** Archivos de la librería de escena que la página puede pedir (todo lo demás se bloquea). `guion.html` los carga con <script src>. */
export const VIDEO_LIBS = ["pradera-video.js", "pradera-capt.js", "pradera-layout.js", "pradera-anim.js", "pradera-estilos.js", "pradera-formatos.js", "pradera-graficos.js", "pradera-direccion.js", "pradera-movimiento.js", "pradera-atmosfera.js", "pradera-personajes.js", "pradera-mundos.js", "pradera-composicion.js", "pradera-analisis.js", "pradera-capa3d.js", "pradera-simulacion.js", "pradera-camara3d.js", "pradera-estilos3d.js", "pradera-escena3d.js", "vendor/pradera-three.js"] as const;
export const VIDEO_MAX_SECONDS = 120;
export const VIDEO_MAX_FPS = 60;
export const AUDIO_EXTENSIONS = [".wav", ".mp3", ".m4a", ".ogg", ".oga", ".opus", ".aac", ".flac"] as const;
export const SFX_TYPES = ["whoosh", "pop", "tick", "rise", "hit", "type", "thud", "swipe", "marker", "ding", "ka-ching", "beep-cuenta", "shimmer"] as const;
export const MUSIC_MOODS = ["tranquilo", "alegre", "tenso", "epico"] as const;
/** Géneros de música procedural (síntesis propia en pradera-audio.js; el chiptune sigue usando `mood`). */
export const MUSIC_GENEROS = ["chiptune", "lofi", "corporativo", "percusion-anuncio"] as const;
/** Tope de audio que se le pasa a la página en un render (voz + música), en bytes. */
export const AUDIO_MAX_BYTES = 80 * 1024 * 1024;

/** Música generada por código (chiptune de 8 bits). Misma semilla y mismo ánimo = exactamente la misma música. */
export interface SynthSpec {
  mood?: (typeof MUSIC_MOODS)[number];
  /** Género: chiptune (por defecto, con `mood`), lofi, corporativo o percusion-anuncio. */
  genero?: (typeof MUSIC_GENEROS)[number];
  energia?: "baja" | "media" | "alta";
  seed?: number | string;
  /** Pulsos por minuto; si falta lo decide el ánimo. */
  bpm?: number;
  /** Tono: 0–11 semitonos sobre do; si falta lo decide la semilla. */
  key?: number;
}
export interface VideoSfx { at: number; type: (typeof SFX_TYPES)[number]; gain?: number }
export interface VideoAudio {
  /** Narración: cada archivo (wav, mp3, m4a, ogg) empieza a sonar en el segundo `at`. */
  voice?: Array<{ file: string; at: number; gain?: number }>;
  /** Música de fondo: un archivo o generada (`synth`). `duckUnderVoice` (por defecto true) la baja mientras hay voz. */
  music?: { file?: string; synth?: SynthSpec; gain?: number; duckUnderVoice?: boolean };
  /** Efectos que vienen de un archivo (wav, mp3…): suenan en el segundo `at` sin bajar la música. */
  clips?: Array<{ file: string; at: number; gain?: number }>;
  /** Efectos puntuales, además de los que declare la escena. */
  sfx?: VideoSfx[];
  /** true = sumar las marcas de sonido que declara la propia escena con window.pradera.audio() (y su música, si no se indicó otra). */
  scene?: boolean;
  /** Volumen de los efectos que declara la escena (1 = tal cual). */
  sfxGain?: number;
}
/** Datos de la pista de audio que quedó en el MP4. */
export interface VideoAudioResult {
  /** Códec WebCodecs: "mp4a.40.2" (AAC-LC) u "opus". */
  codec: string; name: string; sampleRate: number; channels: number; bitrate: number; seconds: number;
  /** Pico y RMS de la mezcla final (1 = tope digital). El limitador deja el pico bajo 0,9. */
  peak: number; rms: number;
  /** RMS de la mezcla cada 0,25 s. */
  envelope: number[];
  /** Huella de las muestras de la mezcla: igual huella = mismas muestras. */
  hash: string;
  /** Parte de las muestras que tocó el limitador (0 = nada). */
  limited: number;
  voices: Array<{ at: number; seconds: number }>;
  sfx: number; music: string; song: { mood: string; bpm: number; seed: number; tonic: number } | null; chunks: number;
}

export interface VideoOptions {
  /** HTML completo, ruta a un .html, o el nombre de una plantilla de fábrica (camara-pixel, texto-cinetico, dato-grande, terminal). */
  scene: string;
  /** Ruta del MP4 a escribir. */
  out: string;
  width?: number;      // 1080
  height?: number;     // 1920
  fps?: number;        // 30 (máx. 60)
  /** Duración. Si falta se usa window.pradera.duration. Máx. 120 s. */
  seconds?: number;
  /**
   * Queda en window.PRADERA_PARAMS (objeto, o texto JSON). Con scene "guion": `{ guion, vozSeg? }` — el guion se valida, se compila (duraciones,
   * transiciones, subtítulos) y el tamaño sale de su `aspecto`; `vozSeg` = duración de cada voz (en el orden de las escenas con `voz`).
   */
  params?: unknown;
  /** Ejecutable del navegador. Si falta: Chrome, luego Edge, luego Chromium. */
  browser?: string;
  /** Bits por segundo. Por defecto según el tamaño (≈7 Mb/s a 1080x1920 y 30 fps). */
  bitrate?: number;
  /** true = preferir el codificador por hardware (más rápido, menos reproducible entre equipos). */
  hardware?: boolean;
  /** Carpeta con pradera-video.js, pradera-render.js y vendor/ (por defecto, media/video de la extensión). */
  assetsDir?: string;
  /** Cuadros de los que se quiere la huella de píxeles crudos (por defecto: primero, central y último). */
  hashFrames?: number[];
  onProgress?: (frame: number, total: number) => void;
  signal?: AbortSignal;
  /** Tope de tiempo total del render (ms). Por defecto 20 minutos. */
  timeoutMs?: number;
  /** Tope sin avance (ms): si pasa este tiempo sin que el render progrese, se detiene. Por defecto 60 segundos. */
  stallMs?: number;
  /** Pistas de audio. Si falta, el video sale mudo. */
  audio?: VideoAudio;
  /** false = no normalizar el volumen final a −14 LUFS (por defecto se normaliza si hay audio y ffmpeg). */
  normalizarVolumen?: boolean;
}

export interface VideoResult {
  path: string; codec: string; container: "mp4"; mode: "canvas" | "dom"; browser: string;
  width: number; height: number; fps: number; seconds: number; frames: number; bytes: number; ms: number;
  /** Huella (FNV-1a) de los píxeles crudos de algunos cuadros: sirve para comprobar que la escena es determinista. */
  hashes: Record<string, string>;
  /** Pista de audio, si el video la lleva. */
  audio?: VideoAudioResult;
  /** Normalización final del volumen (−14 LUFS): si se aplicó, o por qué no. */
  loudnorm?: ResultadoLoudnorm;
  /** Lo que la dirección tuvo que corregir (contraste de la paleta, también la sacada de una imagen). */
  direccionAjustes?: string[];
}

/**
 * Tasa de bits por defecto: ~6,5 Mbit/s a 1080x1920 y 30 fps (unos 4 MB cada 5 s) y proporcional al área y a los cuadros por segundo, con piso de 0,6 y
 * techo de 8 Mbit/s a 1080p (20 Mbit/s en 4K). El texto sigue nítido: es la tasa que ya usan los videos de texto; lo que pesaba antes era ir al techo (6,8 Mbit/s).
 */
export function bitrateAuto(width: number, height: number, fps: number): number {
  const v = width * height * fps * 0.105;
  return Math.round(Math.min(20_000_000, Math.max(600_000, v)));
}

export interface VoiceMark { at: number; dur: number; voz: number }
/**
 * Línea de tiempo de una narración por líneas: cada línea empieza cuando termina la anterior más un respiro.
 * Devuelve, por línea, cuándo entra (`at`), cuánto dura su tramo (`dur`) y cuánto dura su voz (`voz`), y la duración total del video.
 */
export function voiceTimeline(durations: number[], o: { lead?: number; gap?: number; tail?: number } = {}): { marks: VoiceMark[]; seconds: number } {
  const lead = o.lead ?? 0.5, gap = o.gap ?? 0.45, tail = o.tail ?? 0.9, r3 = (n: number) => Math.round(n * 1000) / 1000;
  let t = lead; const marks: VoiceMark[] = [];
  for (const d of durations) { const voz = Math.max(0, Number(d) || 0), dur = Math.max(voz, 0.8) + gap; marks.push({ at: r3(t), dur: r3(dur), voz: r3(voz) }); t += dur; }
  return { marks, seconds: r3(Math.min(VIDEO_MAX_SECONDS, t - gap + tail)) };
}

const homeish = (p: string) => path.resolve(p.startsWith("~") ? path.join(os.homedir(), p.slice(1)) : p);

/** Lee los archivos de audio y arma lo que se le entrega a la página (configuración + archivos en base64). */
async function loadAudio(a: VideoAudio | undefined): Promise<{ cfg: Record<string, unknown>; files: Array<{ key: string; b64: string }> } | undefined> {
  if (!a) return undefined;
  const files: Array<{ key: string; b64: string }> = []; let total = 0;
  const take = async (file: string, what: string): Promise<{ key: string; name: string }> => {
    const p = homeish(String(file ?? "").trim());
    if (!String(file ?? "").trim()) throw new Error(`Falta la ruta del archivo de ${what}.`);
    const ext = path.extname(p).toLowerCase();
    if (!(AUDIO_EXTENSIONS as readonly string[]).includes(ext)) throw new Error(`El archivo de ${what} "${path.basename(p)}" no es un audio que Pradera sepa leer. Formatos: WAV, MP3, M4A, OGG.`);
    let buf: Buffer;
    try { buf = await fs.promises.readFile(p); } catch { throw new Error(`No existe el archivo de ${what}: ${p}`); }
    total += buf.length;
    if (total > AUDIO_MAX_BYTES) throw new Error(`El audio del video pesa demasiado (más de ${Math.round(AUDIO_MAX_BYTES / 1048576)} MB entre voz y música). Usa archivos más cortos o comprimidos (MP3, M4A).`);
    const key = "a" + files.length;
    files.push({ key, b64: buf.toString("base64") });
    return { key, name: path.basename(p) };
  };
  const num = (v: unknown, what: string) => { if (v === undefined || v === null || (v as unknown) === "") return undefined; const n = Number(v); if (!(n >= 0 && n <= 4)) throw new Error(`El volumen de ${what} debe estar entre 0 y 4 (llegó ${String(v)}).`); return n; };
  const voice: Array<Record<string, unknown>> = [];
  for (const v of a.voice ?? []) {
    const at = Number(v?.at);
    if (!(at >= 0)) throw new Error(`Cada voz necesita el segundo en que empieza ("at"); llegó ${String(v?.at)}.`);
    voice.push({ ...(await take(v.file, "voz")), at, gain: num(v.gain, "la voz") });
  }
  let music: Record<string, unknown> | undefined;
  if (a.music && (a.music.file || a.music.synth)) {
    const base = { gain: num(a.music.gain, "la música"), duck: a.music.duckUnderVoice !== false };
    if (a.music.file) music = { ...(await take(a.music.file, "música")), ...base };
    else {
      const gen = a.music.synth?.genero;
      if (gen !== undefined && !(MUSIC_GENEROS as readonly string[]).includes(String(gen))) throw new Error(`El género de la música debe ser uno de: ${MUSIC_GENEROS.join(", ")} (llegó "${String(gen)}").`);
      const mood = a.music.synth?.mood;
      if (mood !== undefined && !(MUSIC_MOODS as readonly string[]).includes(String(mood))) throw new Error(`El ánimo de la música debe ser uno de: ${MUSIC_MOODS.join(", ")} (llegó "${String(mood)}").`);
      music = { synth: a.music.synth ?? {}, ...base };
    }
  }
  const sfx: VideoSfx[] = [];
  for (const x of a.sfx ?? []) {
    if (!(SFX_TYPES as readonly string[]).includes(String(x?.type))) throw new Error(`Efecto de sonido desconocido: "${String(x?.type)}". Los que hay: ${SFX_TYPES.join(", ")}.`);
    if (!(Number(x.at) >= 0)) throw new Error(`Cada efecto necesita el segundo en que suena ("at"); llegó ${String(x.at)}.`);
    sfx.push({ at: Number(x.at), type: x.type, gain: num(x.gain, "los efectos") });
  }
  const clips: Array<Record<string, unknown>> = [];
  for (const c of a.clips ?? []) {
    const at = Number(c?.at);
    if (!(at >= 0)) throw new Error(`Cada efecto de archivo necesita el segundo en que suena ("at"); llegó ${String(c?.at)}.`);
    clips.push({ ...(await take(c.file, "efecto")), at, gain: num(c.gain, "los efectos") });
  }
  if (!voice.length && !music && !sfx.length && !clips.length && !a.scene) return undefined;
  return { cfg: { voice, clips, music: music ?? null, sfx, scene: !!a.scene, sfxGain: num(a.sfxGain, "los efectos") ?? 1 }, files };
}

/** Mata los procesos del navegador que usan esta carpeta de perfil temporal (sirve cuando el navegador nunca terminó de abrir y no hay a quién pedirle que cierre). */
async function killByProfile(profile: string): Promise<void> {
  await new Promise<void>(res => {
    let k: import("node:child_process").ChildProcess;
    try {
      // La carpeta viaja por variable de entorno, nunca pegada al comando.
      k = process.platform === "win32"
        ? spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($env:PRADERA_KILL_MARK) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"], { windowsHide: true, stdio: "ignore", env: { ...process.env, PRADERA_KILL_MARK: profile } })
        : spawn("pkill", ["-9", "-f", profile], { stdio: "ignore" });
    } catch { res(); return; }
    const t = setTimeout(() => { try { k.kill(); } catch { /* nada */ } res(); }, 10_000);
    k.on("error", () => { clearTimeout(t); res(); }); k.on("close", () => { clearTimeout(t); res(); });
  });
}
export const rmProfile = (profile: string) => fs.promises.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);

/** Tope para que el navegador abra (ms). 25 s por defecto; `PRADERA_NAVEGADOR_ABRIR_MS` lo cambia (las pruebas lo suben para no fallar por un equipo cargado). */
export const ABRIR_NAVEGADOR_MS = Number(process.env.PRADERA_NAVEGADOR_ABRIR_MS) || 25_000;
/** Tope sin avance de un render de video (ms). 60 s por defecto; `PRADERA_RENDER_STALL_MS` lo cambia (las pruebas lo suben para no fallar por un equipo cargado). */
const STALL_RENDER_MS = Number(process.env.PRADERA_RENDER_STALL_MS) || 60_000;
export type Launched = Awaited<ReturnType<typeof import("puppeteer-core").launch>>;
/**
 * Abre el navegador con tope propio y un reintento. `live` queda siempre al día (perfil y navegador) para que quien llama
 * pueda limpiar aunque esto no haya terminado.
 */
export async function launchBrowser(exe: string, live: { browser?: Launched; profile?: string }, cancelled: () => boolean, openMs = ABRIR_NAVEGADOR_MS, what = "renderizar el video", loopback = false, /** Banderas extra de Chrome (solo las pone quien las pide: las pruebas de determinismo piden canvas por software). */ extraArgs: string[] = []): Promise<Launched> {
  const { default: puppeteer } = await import("puppeteer-core");
  let why = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const profile = await fs.promises.mkdtemp(path.join(os.tmpdir(), "pradera-chrome-"));
    live.profile = profile;
    const pending = puppeteer.launch({
      executablePath: exe, headless: true, protocolTimeout: 0, timeout: openMs - 5000, userDataDir: profile,
      args: [`--host-resolver-rules=MAP * ~NOTFOUND${loopback ? ", EXCLUDE 127.0.0.1" : ""}`, "--disable-extensions", "--no-first-run", "--no-default-browser-check", "--mute-audio", "--hide-scrollbars",
        "--force-color-profile=srgb", "--enable-unsafe-swiftshader", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-features=Translate,MediaRouter", ...extraArgs],
    });
    const got = await Promise.race([pending.then(b => ({ b }), (e: unknown) => ({ e })), sleep(openMs).then(() => undefined)]);
    if (got && "b" in got) {
      if (!cancelled()) { live.browser = got.b; return got.b; }
      await closeBrowser(got.b); await rmProfile(profile); live.profile = undefined;
      throw new Error("Render de video cancelado.");
    }
    // No abrió (o abrió a medias): si llega a abrir más tarde se cierra, y lo que haya quedado vivo con este perfil se mata.
    void pending.then(b => closeBrowser(b, 500), () => undefined);
    why = got ? String((got.e as Error)?.message ?? got.e).split("\n")[0] : `no respondió en ${Math.round(openMs / 1000)} s`;
    await killByProfile(profile); await rmProfile(profile); live.profile = undefined;
    if (cancelled()) break;
  }
  throw new Error(`No pude abrir el navegador para ${what} (${why}). Cierra otros programas pesados y vuelve a intentarlo.`);
}

const sleep = (ms: number) => new Promise<void>(r => { const t = setTimeout(r, ms); (t as { unref?: () => void }).unref?.(); });

/**
 * Cierra el navegador SIEMPRE: primero por las buenas; si no contesta en unos segundos (Chrome a veces no termina de salir,
 * sobre todo con el equipo cargado), mata el proceso y sus hijos. Nunca espera sin tope.
 */
export async function closeBrowser(browser: { close(): Promise<void>; process(): import("node:child_process").ChildProcess | null }, graceMs = 4000): Promise<void> {
  const proc = browser.process();
  const alive = () => !!proc && proc.exitCode === null && proc.signalCode === null;
  const closed = browser.close().then(() => true, () => true);
  const polite = await Promise.race([closed, sleep(graceMs).then(() => false)]);
  if (polite && !alive()) return;
  if (!proc?.pid || !alive()) return;
  try {
    if (process.platform === "win32") {
      await new Promise<void>(res => {
        const k = spawn("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
        const t = setTimeout(res, 3000);
        k.on("error", () => { clearTimeout(t); res(); }); k.on("close", () => { clearTimeout(t); res(); });
      });
    }
    if (alive()) proc.kill("SIGKILL");
  } catch { /* ya no estaba */ }
  await Promise.race([closed, sleep(1500)]);
}

/** Navegadores Chromium instalados en el equipo, en orden de preferencia: Chrome, Edge, Chromium. */
export function browserCandidates(): string[] {
  const env = [process.env.PRADERA_BROWSER, process.env.CHROME_PATH].filter((x): x is string => !!x);
  if (process.platform === "win32") {
    const roots = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA, "C:\\Program Files", "C:\\Program Files (x86)"].filter((x): x is string => !!x);
    const rel = ["Google\\Chrome\\Application\\chrome.exe", "Microsoft\\Edge\\Application\\msedge.exe", "Chromium\\Application\\chrome.exe"];
    return [...env, ...rel.flatMap(r => roots.map(root => path.join(root, r)))];
  }
  if (process.platform === "darwin") {
    const apps = ["Google Chrome.app/Contents/MacOS/Google Chrome", "Microsoft Edge.app/Contents/MacOS/Microsoft Edge", "Chromium.app/Contents/MacOS/Chromium"];
    return [...env, ...apps.flatMap(a => ["/Applications/" + a, path.join(os.homedir(), "Applications", a)])];
  }
  const bins = ["google-chrome", "google-chrome-stable", "microsoft-edge", "microsoft-edge-stable", "chromium", "chromium-browser"];
  return [...env, ...bins.flatMap(b => ["/usr/bin/" + b, "/usr/local/bin/" + b, "/snap/bin/" + b]), "/opt/google/chrome/chrome"];
}

/** Ruta del navegador a usar, o undefined si no hay ninguno. */
export function findBrowser(explicit?: string): string | undefined {
  if (explicit) return fs.existsSync(explicit) ? explicit : undefined;
  return [...new Set(browserCandidates())].find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } });
}

function assetsDirOf(explicit?: string): string {
  const cands = [explicit, path.join(__dirname, "..", "media", "video"), path.join(__dirname, "..", "..", "media", "video"), path.join(process.cwd(), "media", "video")].filter((x): x is string => !!x);
  const hit = cands.find(d => fs.existsSync(path.join(d, "pradera-render.js")));
  if (!hit) throw new Error("No encuentro los archivos del motor de video (media/video). Reinstala la extensión.");
  return hit;
}

/** Resuelve `scene` a un archivo .html. Si era HTML en línea lo deja en una carpeta temporal (se borra al terminar). */
async function sceneFile(scene: string, assets: string): Promise<{ file: string; tmp?: string }> {
  const s = (scene ?? "").trim();
  if (!s) throw new Error("Falta la escena del video (nombre de plantilla, ruta a un .html o HTML).");
  if ((VIDEO_SCENES as readonly string[]).includes(s)) return { file: path.join(assets, "escenas", s + ".html") };
  if (s.includes("<")) {
    const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), "pradera-video-"));
    const file = path.join(tmp, "escena.html");
    await fs.promises.writeFile(file, s, "utf8");
    return { file, tmp };
  }
  const file = path.resolve(s.startsWith("~") ? path.join(os.homedir(), s.slice(1)) : s);
  if (!fs.existsSync(file)) throw new Error(`No existe la escena "${scene}". Plantillas de fábrica: ${VIDEO_SCENES.join(", ")}.`);
  return { file };
}

const fileKey = (u: string) => decodeURIComponent(u.split(/[?#]/)[0]).toLowerCase();

/** Sin red y sin disco: solo pasan el .html de la escena, los .js de la librería de escena y los data:/blob: que genere la propia página. */
async function lockPage(page: import("puppeteer-core").Page, file: string, assets: string): Promise<string[]> {
  const allowed = new Set([fileKey(pathToFileURL(file).href), ...VIDEO_LIBS.map(f => fileKey(pathToFileURL(path.join(assets, f)).href))]);
  const blocked: string[] = [];
  await page.setRequestInterception(true);
  page.on("request", req => {
    const u = req.url();
    if (u.startsWith("data:") || u.startsWith("blob:") || u === "about:blank" || (u.startsWith("file:") && allowed.has(fileKey(u)))) void req.continue().catch(() => undefined);
    else { if (blocked.length < 20) blocked.push(u.slice(0, 120)); void req.abort("blockedbyclient").catch(() => undefined); }
  });
  await page.setOfflineMode(true);
  return blocked;
}

/** Lo que la página del guion necesita además del guion: fuentes empaquetadas (base64), zonas seguras e imágenes del usuario (data:). */
interface GuionPrep { comp: Compilado; params: { guion: Compilado; estilos: Record<string, unknown> }; width: number; height: number; fonts: Array<{ family: string; b64: string; weight: string }>; zonas: unknown; images: Record<string, string>; modelos: Record<string, string>; /** Clips animados del video local por imagen: los cuadros como data: JPEG (los saca ffmpeg antes; ver engine «animar»). */ clips: Record<string, { fps: number; frames: string[] }>; capa3d: boolean; /** three.js como texto para la caja de una simulación 3D (solo si el guion la trae). */ three?: string; /** Kit PK y sus activos para la caja (solo si el guion trae una simulación). */ kit?: string; kitActivos?: ActivosKit }
/** Kit PK para la caja: solo si el guion trae una simulación con código; los activos son los que ese código nombra. */
function kitDeGuion(g: Guion, dir: string): { kit?: string; kitActivos?: ActivosKit } {
  const cods = g.escenas.filter(e => e.formato === "simulacion" && typeof e.datos?.codigo === "string").map(e => e.datos.codigo as string);
  if (!cods.length) return {};
  return { kit: fuenteKit(dir), kitActivos: activosKit(cods.join(";\n"), dir) };
}
function prepararGuion(rawParams: unknown, size: { width?: number; height?: number }, dir: string): GuionPrep {
  let p: unknown = rawParams;
  if (typeof p === "string") { try { p = JSON.parse(p); } catch { p = { guion: p }; } }
  const box = (p && typeof p === "object" ? p : {}) as { guion?: unknown; vozSeg?: number[]; clips?: Record<string, { fps?: number; frames?: string[] }> };
  if (box.guion === undefined || box.guion === null || box.guion === "") throw new Error('La escena "guion" necesita el guion en los parámetros: {"guion": { "estilo": …, "escenas": […] }}.');
  const cat = catalogo(dir);
  const v = validarGuion(parseGuion(box.guion), cat);
  if (!v.ok) throw new Error("El guion no es válido: " + v.errores.join(" "));
  const comp = compilarGuion(v.guion as Guion, { cat, vozSeg: box.vozSeg });
  const used = [...new Set([comp.estilo, ...comp.escenas.map(e => e.estilo).filter((x): x is string => !!x)])];
  const nat = tamanoAspecto(comp.aspecto as Aspecto);
  let width = nat.width, height = nat.height;
  if (size.width && Number(size.width) > 0) { width = Math.max(16, Math.round(Number(size.width) / 2) * 2); height = Math.max(16, Math.round(width * nat.height / nat.width / 2) * 2); }
  const tp = comp.direccion?.tipografia, extra = [tp?.titular, tp?.cuerpo].filter((x): x is string => !!x);
  const fonts = fuentesDe(used, cat, extra).map(f => ({ family: f.family, weight: f.weight, b64: fs.readFileSync(f.path).toString("base64") }));
  const images: Record<string, string> = {};
  for (const img of imagenesDe(v.guion as Guion, cat)) images[img] = leerImagenUsuario(img);
  const clips: Record<string, { fps: number; frames: string[] }> = {};
  for (const [k, c] of Object.entries(box.clips ?? {})) {
    if (!images[k] || !Array.isArray(c?.frames) || !c.frames.length) continue;       // solo para imágenes que el guion usa
    clips[k] = { fps: Number(c.fps) > 0 ? Number(c.fps) : 24, frames: c.frames.map(f => `data:image/jpeg;base64,${fs.readFileSync(f).toString("base64")}`) };
  }
  const modelos: Record<string, string> = {};
  for (const m of modelos3dDe(v.guion as Guion)) { const f = path.join(dir, "..", "models", m + ".glb"); if (!fs.existsSync(f)) throw new Error(`No encuentro el modelo 3D «${m}» (${f}). Reinstala la extensión.`); modelos[m] = fs.readFileSync(f).toString("base64"); }
  return { comp, params: { guion: comp, estilos: Object.fromEntries(used.map(id => [id, cat.estilos[id]])) }, width, height, fonts, zonas: cat.zonas, images, modelos, clips, capa3d: usaCapa3d(v.guion as Guion), ...(usaSimulacion3d(v.guion as Guion) ? { three: fs.readFileSync(path.join(dir, "vendor", "pradera-three.js"), "utf8") } : {}), ...kitDeGuion(v.guion as Guion, dir) };
}
const FNV = "(function(d){var h=0x811c9dc5;for(var i=0;i<d.length;i++){h^=d[i];h=Math.imul(h,0x01000193);}return (h>>>0).toString(16);})";

/** Renderiza la escena y devuelve la ruta del MP4. */
export async function renderVideo(opts: VideoOptions): Promise<string> {
  return (await renderVideoDetailed(opts)).path;
}

/** Igual que renderVideo, con los datos del render (códec, cuadros, tamaño, tiempo, huellas). */
export async function renderVideoDetailed(opts: VideoOptions): Promise<VideoResult> {
  const t0 = Date.now();
  const even = (n: number) => Math.max(16, Math.round(n / 2) * 2);
  let width = even(Number(opts.width) || 1080), height = even(Number(opts.height) || 1920);
  let fps = Number(opts.fps) || 30;
  let seconds = opts.seconds === undefined || opts.seconds === null || (opts.seconds as unknown) === "" ? undefined : Number(opts.seconds);
  if (!(fps >= 1 && fps <= VIDEO_MAX_FPS)) throw new Error(`Los cuadros por segundo deben estar entre 1 y ${VIDEO_MAX_FPS} (llegó ${opts.fps}).`);
  if (seconds !== undefined && !(seconds > 0 && seconds <= VIDEO_MAX_SECONDS)) throw new Error(`La duración debe ser mayor que 0 y de hasta ${VIDEO_MAX_SECONDS} s (llegó ${opts.seconds}).`);
  if (width > 4096 || height > 4096) throw new Error("El tamaño máximo del video es 4096 px por lado.");
  if (!opts.out) throw new Error("Falta la ruta donde guardar el video.");

  const browserPath = findBrowser(opts.browser);
  if (!browserPath) throw new Error(opts.browser ? `No existe el navegador indicado: ${opts.browser}` : "Para renderizar video hace falta Google Chrome o Microsoft Edge instalado en este equipo (no encontré ninguno). Instala uno o indica su ruta.");

  const assets = assetsDirOf(opts.assetsDir);
  // Escena «guion»: se valida y compila aquí; de ella salen el tamaño (por su aspecto), la duración, las fuentes y las imágenes del usuario.
  const prep = (opts.scene ?? "").trim() === "guion" ? prepararGuion(opts.params, { width: opts.width, height: opts.height }, assets) : undefined;
  if (prep) { width = prep.width; height = prep.height; seconds = prep.comp.total; if (!opts.fps && prep.comp.fps) fps = prep.comp.fps; if (width > 4096 || height > 4096) throw new Error("El tamaño máximo del video es 4096 px por lado."); }
  const read = (f: string) => fs.promises.readFile(path.join(assets, f), "utf8");
  const [lib, runtime, muxer, audioLib] = await Promise.all([read("pradera-video.js"), read("pradera-render.js"), read(path.join("vendor", "mp4-muxer.js")), read("pradera-audio.js")]);
  const { file, tmp } = await sceneFile(opts.scene, assets);

  let params: unknown = prep ? prep.params : (opts.params ?? {});
  if (typeof params === "string") { const s = params.trim(); try { params = s ? JSON.parse(s) : {}; } catch { throw new Error("Los parámetros del video no son JSON válido."); } }

  let audioIn = opts.audio;
  if (prep) {
    // El guion decide su sonido: efectos atados a las animaciones (salvo sfx "off"), la música que pida y la voz de cada escena que la trae.
    const a: VideoAudio = { ...(opts.audio ?? {}) }, m = prep.comp.audio.musica;
    if (prep.comp.audio.sfx !== "off") a.scene = true;
    if (m?.archivo && !a.music) a.music = { file: m.archivo, ...(m.ganancia !== undefined ? { gain: m.ganancia } : {}) };
    else if (m?.genero && !a.music) a.music = { synth: { genero: m.genero, ...(m.energia ? { energia: m.energia } : {}), ...(m.bpm !== undefined ? { bpm: m.bpm } : {}), ...(m.tono !== undefined ? { key: m.tono } : {}), seed: m.semilla ?? 7 }, ...(m.ganancia !== undefined ? { gain: m.ganancia } : {}) };
    const at = prep.comp.voces?.length ? prep.comp.voces.map(v => v.at) : prep.comp.escenas.filter(e => e.vozAt !== undefined).map(e => e.vozAt as number);
    if (prep.comp.audio.efectos?.length) a.clips = [...(a.clips ?? []), ...prep.comp.audio.efectos.map(e => ({ file: e.archivo, at: e.at, ...(e.ganancia !== undefined ? { gain: e.ganancia } : {}) }))];
    if (a.voice) a.voice = a.voice.map((v, k) => ({ ...v, at: at[k] ?? v.at }));
    audioIn = a;
  }
  const audio = await loadAudio(audioIn);

  const out = path.resolve(opts.out), part = out + ".part";
  await fs.promises.mkdir(path.dirname(out), { recursive: true });

  const totalMs = opts.timeoutMs ?? 20 * 60_000, stallMs = opts.stallMs ?? STALL_RENDER_MS;
  // Todo lo que hace el render compite contra `stop`: si se cancela, se pasa del tope o deja de avanzar, la función
  // termina de inmediato aunque alguna llamada al navegador se haya quedado sin responder.
  let stopped = "", halt: (msg: string) => void = () => undefined;
  const stop = new Promise<never>((_, rej) => { halt = msg => { if (!stopped) { stopped = msg; rej(new Error(msg)); } }; });
  stop.catch(() => undefined);
  let beatAt = Date.now(), stage = "abrir el navegador";
  const beat = (what?: string) => { beatAt = Date.now(); if (what) stage = what; };
  const onAbort = () => halt("Render de video cancelado.");
  const timer = setTimeout(() => halt(`El render de video superó el tiempo máximo (${Math.round(totalMs / 1000)} s) y se detuvo.`), totalMs);
  const idle = setInterval(() => { if (Date.now() - beatAt > stallMs) halt(`El render de video dejó de avanzar (${Math.round(stallMs / 1000)} s sin progreso al ${stage}) y se detuvo.`); }, 500);
  let fd: fs.promises.FileHandle | undefined;
  const live: { browser?: Launched; profile?: string } = {};

  const work = async (): Promise<VideoResult> => {
    const br = await launchBrowser(browserPath, live, () => !!stopped);
    beat("preparar la página");
    const page = await br.newPage();
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    const blocked = await lockPage(page, file, assets);
    void blocked;
    const pageErrors: string[] = [];
    page.on("pageerror", e => { if (pageErrors.length < 5) pageErrors.push(String((e as Error)?.message ?? e)); });

    fd = await fs.promises.open(part, "w");
    await page.exposeFunction("__praderaChunk", async (b64: string) => { beat(); if (!stopped) await fd?.write(Buffer.from(b64, "base64")); });
    await page.exposeFunction("__praderaProgress", (i: number, n: number) => { beat(); try { opts.onProgress?.(i, n); } catch { /* el progreso nunca tumba el render */ } });
    await page.evaluateOnNewDocument(`window.PRADERA_VIDEO=${JSON.stringify({ width, height, fps, seconds: seconds ?? null, frames: seconds ? Math.round(seconds * fps) : null })};window.PRADERA_PARAMS=${JSON.stringify(params ?? {})};`);
    await page.evaluateOnNewDocument(lib);
    if (prep) await page.evaluateOnNewDocument(`window.PRADERA_VOZ_KEYS=${JSON.stringify((audio?.cfg.voice as Array<{ key: string }> | undefined)?.map(v => v.key) ?? [])};`);
    if (prep) await page.evaluateOnNewDocument(`window.PRADERA_FONTS=${JSON.stringify(prep.fonts)};window.PRADERA_ZONAS=${JSON.stringify(prep.zonas)};window.PRADERA_IMAGENES=${JSON.stringify(prep.images)};window.PRADERA_CLIPS=${JSON.stringify(prep.clips)};window.PRADERA_MODELOS=${JSON.stringify(prep.modelos)};window.PRADERA_CAPA3D=${prep.capa3d};`);
    if (prep?.three) await page.evaluateOnNewDocument(`window.PRADERA_THREE_SRC=${JSON.stringify(prep.three)};`);
    if (prep?.kit) await page.evaluateOnNewDocument(`window.PRADERA_KIT_SRC=${JSON.stringify(prep.kit)};window.PRADERA_KIT_ACTIVOS=${JSON.stringify(prep.kitActivos ?? {})};`);
    beat("cargar la escena");
    await page.goto(pathToFileURL(file).href, { waitUntil: "load", timeout: Math.min(60_000, stallMs) });
    beat("preparar la escena");
    await page.evaluate(muxer + "\n;window.Mp4Muxer=Mp4Muxer;");
    if (audio) {
      await page.evaluate(audioLib);
      await page.evaluate("window.__praderaAudioFiles={};");
      const CH = 4 * 1024 * 1024;      // base64 en trozos de 4 MB (múltiplo de 4: cada trozo es base64 válido por sí solo)
      for (const a of audio.files) for (let o = 0; o < Math.max(1, a.b64.length); o += CH) {
        await page.evaluate((k, part) => { const w = window as unknown as { __praderaAudioFiles: Record<string, string> }; w.__praderaAudioFiles[k] = (w.__praderaAudioFiles[k] || "") + part; }, a.key, a.b64.slice(o, o + CH));
        beat();
      }
    }
    await page.evaluate(runtime);

    const bitrate = Math.round(opts.bitrate ?? bitrateAuto(width, height, fps));
    const cfg = { width, height, fps, seconds: seconds ?? 0, maxSeconds: VIDEO_MAX_SECONDS, bitrate, hardware: !!opts.hardware, hashFrames: opts.hashFrames ?? null, audio: audio?.cfg ?? null };
    type Init = { mode: "canvas" | "dom"; total: number; seconds: number; codec: string };
    type Done = { bytes: number; frames: number; codec: string; hashes: Record<string, string>; audio: VideoAudioResult | null };
    const withPageErrors = (e: unknown): Error => {
      const msg = String((e as Error)?.message ?? e).replace(/^Error:\s*/, "").split("\n")[0];
      return new Error(pageErrors.length ? `${msg} · Error en la escena: ${pageErrors.join(" | ")}` : msg);
    };
    let init: Init, done: Done;
    try {
      beat(audio ? "preparar la escena y mezclar el audio" : "preparar la escena");
      init = await page.evaluate(c => (window as unknown as { __praderaRender: { init(c: unknown): Promise<Init> } }).__praderaRender.init(c), cfg);
      beat("dibujar los cuadros");
      if (init.mode === "canvas") {
        done = await page.evaluate(() => (window as unknown as { __praderaRender: { runCanvas(): Promise<Done> } }).__praderaRender.runCanvas());
      } else {
        // Camino lento: la escena es DOM; captura por cuadro desde Node.
        type Dom = { __praderaRender: { step(i: number): Promise<boolean>; pushPng(i: number, b: string): Promise<boolean>; finish(): Promise<Done> } };
        for (let i = 0; i < init.total; i++) {
          await page.evaluate(n => (window as unknown as Dom).__praderaRender.step(n), i);
          const png = await page.screenshot({ type: "png", encoding: "base64", clip: { x: 0, y: 0, width, height }, captureBeyondViewport: false }) as string;
          await page.evaluate((n, b) => (window as unknown as Dom).__praderaRender.pushPng(n, b), i, png);
          beat();
          if (i % 5 === 4 || i === init.total - 1) { try { opts.onProgress?.(i + 1, init.total); } catch { /* idem */ } }
        }
        beat("cerrar el archivo");
        done = await page.evaluate(() => (window as unknown as Dom).__praderaRender.finish());
      }
    } catch (e) {
      if (stopped) throw new Error(stopped);
      throw withPageErrors(e);
    }
    beat("guardar el archivo");
    await fd.close(); fd = undefined;
    const st = await fs.promises.stat(part);
    if (st.size !== done.bytes || st.size < 64) throw new Error(`El video llegó incompleto (${st.size} de ${done.bytes} bytes).`);
    if (stopped) throw new Error(stopped);
    await fs.promises.rm(out, { force: true });
    await fs.promises.rename(part, out);
    // volumen final: −14 LUFS reales con ffmpeg loudnorm en dos pasadas (sin ffmpeg queda como salió y se avisa en `loudnorm`)
    const loudnorm: ResultadoLoudnorm | undefined = done.audio && opts.normalizarVolumen !== false ? await normalizarMp4(out).catch(e => ({ aplicado: false, motivo: String((e as Error).message), objetivo: -14 })) : undefined;
    const bytesFinal = loudnorm?.aplicado ? (await fs.promises.stat(out)).size : st.size;
    const ajustesDir = prep ? await page.evaluate(() => { const w = window as unknown as { __praderaGuion?: { ajustes?(): string[] } }; return w.__praderaGuion?.ajustes?.() ?? []; }).catch(() => [] as string[]) : [];
    return { path: out, ...(ajustesDir.length ? { direccionAjustes: ajustesDir } : {}), codec: done.codec, container: "mp4", mode: init.mode, browser: browserPath, width, height, fps, seconds: init.seconds, frames: done.frames, bytes: bytesFinal, ms: Date.now() - t0, hashes: done.hashes, ...(done.audio ? { audio: done.audio } : {}), ...(loudnorm ? { loudnorm } : {}) };
  };

  try {
    if (opts.signal?.aborted) throw new Error("Render de video cancelado.");
    opts.signal?.addEventListener("abort", onAbort);
    const job = work();
    job.catch(() => undefined);       // si gana `stop`, lo que quede pendiente del trabajo no debe reventar como promesa sin dueño
    return await Promise.race([job, stop]);
  } catch (e) {
    if (stopped) throw new Error(stopped);
    throw e;
  } finally {
    clearTimeout(timer); clearInterval(idle);
    opts.signal?.removeEventListener("abort", onAbort);
    if (!stopped) stopped = "fin";      // desde aquí nada más se escribe en el archivo
    if (live.browser) await closeBrowser(live.browser);
    else if (live.profile) await killByProfile(live.profile);      // se detuvo mientras el navegador todavía estaba abriéndose
    if (live.profile) await rmProfile(live.profile);
    await fd?.close().catch(() => undefined);
    await fs.promises.rm(part, { force: true }).catch(() => undefined);
    if (tmp) await fs.promises.rm(tmp, { recursive: true, force: true }).catch(() => undefined);
  }
}

// ---------------------------------------------------------------- sondeo de guiones (miniaturas, pruebas, revisión a ojo)
export interface ProbeRect { x: number; y: number; w: number; h: number; t: string; a: number }
export interface ProbeItem {
  guion: unknown; vozSeg?: number[];
  /** Audios de voz (rutas, en el orden de las escenas con «voz»): se decodifican en la página y de ellos sale la amplitud que mueve a los personajes. */
  vocesAudio?: string[];
  /** Tamaño en píxeles; por defecto el nativo del aspecto. Debe conservar la proporción. */
  width?: number; height?: number;
  /** Instantes (segundos del video) a dibujar. */
  times: number[];
  /** Carpeta donde guardar un PNG por instante (nombre: `<pngBase>-<t>.png`). */
  pngDir?: string; pngBase?: string;
  /** Miniatura reducida de cada instante (por ejemplo 270x480 en webp). */
  thumb?: { width: number; height: number; type?: "image/webp" | "image/png"; quality?: number; dir: string; base: string };
  /** true = no recortar los instantes al último cuadro (para comprobar un bucle: t = total debe verse igual que t = 0). */
  exacto?: boolean;
  /** Devuelve en cada cuadro el estado interno de la escena (zona activa, divisor, franjas…) y las cajas de los personajes. */
  info?: boolean;
  /** Autocrítica en la página: video quieto, texto cortado, fuera de la zona segura, bajo contraste, personajes superpuestos o cortados. */
  analisis?: boolean | { muestras?: number };
  /** Hoja de contacto: N cuadros repartidos en un JPG (se guarda en `archivo`). */
  hoja?: { n?: number; cols?: number; ancho?: number; tiempos?: number[]; archivo: string };
  /** Clips animados por imagen (cuadros JPEG en disco), como en el render: la hoja y la medición ven el clip moverse, no su primer cuadro. */
  clips?: Record<string, { fps?: number; frames?: string[] }>;
}
export interface ProbeFrame { t: number; hash: string; thumbHash?: string; colores: number; rects: ProbeRect[]; png?: string; thumb?: string; thumbBytes?: number; info?: Record<string, unknown>; cajas?: Array<{ q: string; x0: number; x1: number; y0: number; y1: number; pecho: number; mueve: boolean }> }
export interface MovimientoEscena { escena: number; formato: string; dur: number; pares: number; activos: number; /** Fracción de pares en que algo se mueve de verdad (0-1). */ real: number; residual: number; bruto: number }
export interface MovimientoReal { escenas: MovimientoEscena[]; soloCamara: number[]; pctTiempo: number; ok: boolean; umbral: number; paso: number; dt: number }
export interface AnalisisPagina {
  quieto: { pct: number; pares: number; intervalo: number; cambioMedio: number };
  /** Tomas sostenidas (imagen sin subtítulos casi igual a su cuadro ancla): la más larga y las de más de 3 s. Ausente en páginas viejas. */
  tomas?: { max: number; paso: number; umbral: number; lista: Array<{ de: number; a: number; dur: number }> } | null;
  /** Movimiento REAL por escena (contenido sin cámara, fondo congelado, descontada la traslación/escala global): regla «movimiento-real». Ausente en páginas viejas. */
  movimiento?: MovimientoReal | null;
  escenas: Array<{ j: number; formato: string; t: number; texto: { cortado: string[]; fuera: string[]; bajoContraste: string[]; solapaSubtitulo?: string[]; /** Texto tapado por algo dibujado después (escenas animadas). */ tapado?: string[]; /** Texto encima de una cara. */ sobreCara?: string[]; /** Dibujo a sangre dentro de la franja del subtítulo. */ invadeSubtitulo?: string[] }; personajes: { superpuestos: string[]; cortados: string[]; /** Cara tapada por algo dibujado después. */ caraTapada?: string[]; /** Personaje que baja a la franja del subtítulo. */ enSubtitulo?: string[] } }>;
}
export interface ProbeResult { ok: boolean; error?: string; analisis?: AnalisisPagina; hoja?: string; total: number; layout?: { W: number; H: number; seguro: { x: number; y: number; w: number; h: number }; perfil: string; aspecto: string }; escenas?: Array<{ formato: string; ini: number; dur: number; len: number; start: number }>; avisos: string[]; frames: ProbeFrame[] }

/**
 * Carga varios guiones en UNA sola página (con las fuentes empaquetadas, sin red) y dibuja los instantes pedidos de cada uno con el mismo
 * código que el render final. Devuelve la huella de píxeles de cada cuadro, los rectángulos de texto (para comprobar la zona segura) y,
 * si se pide, PNG y miniaturas. No codifica video: es lo que usan las pruebas, las miniaturas del catálogo y la revisión a ojo.
 */
export async function probeGuiones(items: ProbeItem[], o: { browser?: string; assetsDir?: string; timeoutMs?: number } = {}): Promise<{ results: ProbeResult[]; blocked: string[]; fonts: string[] }> {
  const browserPath = findBrowser(o.browser);
  if (!browserPath) throw new Error("Hace falta Google Chrome o Microsoft Edge instalado para dibujar el guion.");
  const assets = assetsDirOf(o.assetsDir), cat = catalogo(assets), read = (f: string) => fs.promises.readFile(path.join(assets, f), "utf8");
  const lib = await read("pradera-video.js"), file = path.join(assets, "escenas", "guion.html");
  const allFonts = fuentesDe(Object.keys(cat.estilos), cat).map(f => ({ family: f.family, weight: f.weight, b64: fs.readFileSync(f.path).toString("base64") }));
  const live: { browser?: Launched; profile?: string } = {};
  const timer = setTimeout(() => { if (live.browser) void closeBrowser(live.browser); }, o.timeoutMs ?? 10 * 60_000);
  try {
    const br = await launchBrowser(browserPath, live, () => false, ABRIR_NAVEGADOR_MS, "dibujar el guion");
    const page = await br.newPage();
    await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
    const blocked = await lockPage(page, file, assets), pageErrors: string[] = [];
    page.on("pageerror", e => { if (pageErrors.length < 5) pageErrors.push(String((e as Error)?.message ?? e)); });
    await page.evaluateOnNewDocument(`window.PRADERA_VIDEO={width:1080,height:1920,fps:30,seconds:null,frames:null};window.PRADERA_PARAMS={};window.PRADERA_FONTS=${JSON.stringify(allFonts)};window.PRADERA_ZONAS=${JSON.stringify(cat.zonas)};window.PRADERA_IMAGENES={};`);
    await page.evaluateOnNewDocument(lib);
    await page.goto(pathToFileURL(file).href, { waitUntil: "load", timeout: 60_000 });
    await page.evaluate(() => (window as unknown as { pradera: { setup(): Promise<void> } }).pradera.setup());
    const fonts = await page.evaluate(() => (window as unknown as { PraderaVideo: { fuentes: { cargadas(): string[] } } }).PraderaVideo.fuentes.cargadas());
    const results: ProbeResult[] = [];
    for (const it of items) {
      const res: ProbeResult = { ok: false, total: 0, avisos: [], frames: [] };
      results.push(res);
      try {
        const v = validarGuion(parseGuion(it.guion), cat);
        if (!v.ok) { res.error = v.errores.join(" "); continue; }
        res.avisos = v.avisos;
        const prep = prepararGuion({ guion: it.guion, vozSeg: it.vozSeg, ...(it.clips ? { clips: it.clips } : {}) }, { width: it.width, height: it.height }, assets);
        const times = it.times.map(t => Math.min(Math.max(0, t), it.exacto ? prep.comp.total : Math.max(0, prep.comp.total - 1 / 60)));
        const vocesB64 = (it.vocesAudio ?? []).map(f => fs.readFileSync(f).toString("base64"));
        const out = await page.evaluate(async (pp, imgs, w, h, ts, thumb, fnv, voces, modelos, extra) => {
          type G = { preparar3d(m: Record<string, string>, o?: { capa3d?: boolean }): Promise<void>; envolventeDeAudio(b: string): Promise<unknown>; cargarEnvolventes(l: unknown[]): void; cargarImagenes(m: Record<string, string>, clips?: Record<string, unknown>): Promise<void>; cargar(g: unknown, e: unknown, c: HTMLCanvasElement): number; muestra(t: number): unknown[]; muestraAsync?(t: number): Promise<unknown[]>; abrirSim?(g: unknown): Promise<void>; precalentarSim?(): Promise<void>; layout(): unknown; escenas(): unknown[]; info(t: number): Record<string, unknown>; analizar(o: unknown): unknown; hoja(o: unknown): string };
          const win = window as unknown as { __praderaGuion: G; PraderaVideo: { env(): { fps: number }; cajas?: unknown[] } };
          const hashOf = eval(fnv) as (d: Uint8ClampedArray) => string;
          try {
            await win.__praderaGuion.cargarImagenes(imgs, extra.clips ?? {});
            await win.__praderaGuion.preparar3d(modelos, { capa3d: extra.capa3d });
            win.__praderaGuion.cargarEnvolventes(await Promise.all(voces.map(b => win.__praderaGuion.envolventeDeAudio(b))));
            const c = document.getElementById("stage") as HTMLCanvasElement; c.width = w; c.height = h;
            if (extra.three) (window as unknown as { PRADERA_THREE_SRC?: string }).PRADERA_THREE_SRC = extra.three;
            if (extra.kit) Object.assign(window, { PRADERA_KIT_SRC: extra.kit, PRADERA_KIT_ACTIVOS: extra.kitActivos ?? {} });
            await win.__praderaGuion.abrirSim?.(pp.guion);       // las simulaciones abren su caja antes de cargar (cargar es síncrono)
            const total = win.__praderaGuion.cargar(pp.guion, pp.estilos, c);
            await win.__praderaGuion.precalentarSim?.();
            const g = c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D, fps = pp.guion.fps || 30, frames: unknown[] = [];
            for (const t0 of ts) {
              const t = Math.round(t0 * fps) / fps, rects = win.__praderaGuion.muestraAsync ? await win.__praderaGuion.muestraAsync(t) : win.__praderaGuion.muestra(t);
              const d = g.getImageData(0, 0, w, h).data, seen = new Set<number>();
              for (let i = 0; i < d.length; i += 28) seen.add(((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4));
              const f: Record<string, unknown> = { t, hash: hashOf(d), colores: seen.size, rects, png: c.toDataURL("image/png") };
              if (extra.info) { f.info = win.__praderaGuion.info(t); f.cajas = (win.PraderaVideo.cajas ?? []).slice(); }
              if (thumb) {
                const tc = document.createElement("canvas"); tc.width = thumb.width; tc.height = thumb.height; const tg = tc.getContext("2d") as CanvasRenderingContext2D;
                tg.imageSmoothingQuality = "high"; tg.drawImage(c, 0, 0, thumb.width, thumb.height);
                f.thumb = tc.toDataURL(thumb.type || "image/webp", thumb.quality || 0.82); f.thumbHash = hashOf(tg.getImageData(0, 0, thumb.width, thumb.height).data);
              }
              frames.push(f);
            }
            const analisis = extra.analisis ? win.__praderaGuion.analizar(extra.analisis === true ? {} : extra.analisis) : undefined, hoja = extra.hoja ? win.__praderaGuion.hoja(extra.hoja) : undefined;
            return { total, layout: win.__praderaGuion.layout(), escenas: win.__praderaGuion.escenas(), frames, fps: win.PraderaVideo.env().fps, analisis, hoja };
          } catch (e) { return { error: String((e as Error)?.message ?? e) }; }
        }, prep.params, prep.images, prep.width, prep.height, times, it.thumb ?? null, FNV, vocesB64, prep.modelos, { clips: prep.clips, capa3d: prep.capa3d, three: prep.three ?? null, kit: prep.kit ?? null, kitActivos: prep.kitActivos ?? null, info: !!it.info, analisis: it.analisis ?? false, hoja: it.hoja ? { n: it.hoja.n, cols: it.hoja.cols, ancho: it.hoja.ancho, tiempos: it.hoja.tiempos } : false });
        const r = out as { error?: string; total?: number; layout?: ProbeResult["layout"]; escenas?: ProbeResult["escenas"]; frames?: Array<ProbeFrame & { png: string; thumb?: string }>; analisis?: AnalisisPagina; hoja?: string };
        if (r.analisis) res.analisis = r.analisis;
        if (r.hoja && it.hoja) { fs.mkdirSync(path.dirname(path.resolve(it.hoja.archivo)), { recursive: true }); fs.writeFileSync(it.hoja.archivo, Buffer.from(r.hoja.split(",")[1], "base64")); res.hoja = it.hoja.archivo; }
        if (r.error) { res.error = r.error + (pageErrors.length ? " · " + pageErrors.join(" | ") : ""); continue; }
        res.total = r.total ?? 0; res.layout = r.layout; res.escenas = r.escenas;
        for (const f of r.frames ?? []) {
          const fr: ProbeFrame = { t: f.t, hash: f.hash, colores: f.colores, rects: f.rects, ...(f.thumbHash ? { thumbHash: f.thumbHash } : {}), ...(f.info ? { info: f.info } : {}), ...(f.cajas ? { cajas: f.cajas } : {}) };
          const save = (data: string, dir: string, name: string) => { fs.mkdirSync(dir, { recursive: true }); const fp = path.join(dir, name); fs.writeFileSync(fp, Buffer.from(data.split(",")[1], "base64")); return fp; };
          if (it.pngDir) fr.png = save(f.png, it.pngDir, `${it.pngBase ?? "cuadro"}-${String(f.t).replace(".", "_")}.png`);
          if (it.thumb && f.thumb) { const fp = save(f.thumb, it.thumb.dir, `${it.thumb.base}.${(it.thumb.type ?? "image/webp") === "image/png" ? "png" : "webp"}`); fr.thumb = fp; fr.thumbBytes = fs.statSync(fp).size; }
          res.frames.push(fr);
        }
        res.ok = true;
      } catch (e) { res.error = String((e as Error)?.message ?? e) + (pageErrors.length ? " · " + pageErrors.join(" | ") : ""); }
    }
    return { results, blocked, fonts };
  } finally {
    clearTimeout(timer);
    if (live.browser) await closeBrowser(live.browser); else if (live.profile) await killByProfile(live.profile);
    if (live.profile) await rmProfile(live.profile);
  }
}

/** Comprueba, con el navegador, que cada familia empaquetada trae de verdad los glifos pedidos (compara el dibujo con dos tipografías de respaldo distintas). Devuelve los que faltan por familia. */
export async function probeFuentes(chars: string, o: { browser?: string; assetsDir?: string } = {}): Promise<{ families: string[]; faltan: Record<string, string[]>; sinRed: boolean }> {
  const browserPath = findBrowser(o.browser);
  if (!browserPath) throw new Error("Hace falta Google Chrome o Microsoft Edge instalado.");
  const assets = assetsDirOf(o.assetsDir), cat = catalogo(assets), lib = await fs.promises.readFile(path.join(assets, "pradera-video.js"), "utf8"), file = path.join(assets, "escenas", "guion.html");
  const fonts = fuentesDe(Object.keys(cat.estilos), cat).map(f => ({ family: f.family, weight: f.weight, b64: fs.readFileSync(f.path).toString("base64") }));
  const live: { browser?: Launched; profile?: string } = {};
  try {
    const br = await launchBrowser(browserPath, live, () => false, ABRIR_NAVEGADOR_MS, "revisar las fuentes");
    const page = await br.newPage(), blocked = await lockPage(page, file, assets);
    await page.evaluateOnNewDocument(`window.PRADERA_VIDEO={width:1080,height:1920,fps:30};window.PRADERA_PARAMS={};window.PRADERA_FONTS=${JSON.stringify(fonts)};window.PRADERA_ZONAS=${JSON.stringify(cat.zonas)};`);
    await page.evaluateOnNewDocument(lib);
    await page.goto(pathToFileURL(file).href, { waitUntil: "load", timeout: 60_000 });
    await page.evaluate(() => (window as unknown as { pradera: { setup(): Promise<void> } }).pradera.setup());
    const r = await page.evaluate((cs, fams) => {
      const faltan: Record<string, string[]> = {}, draw = (ch: string, fam: string, back: string) => {
        const c = document.createElement("canvas"); c.width = c.height = 90; const g = c.getContext("2d") as CanvasRenderingContext2D;
        g.font = `64px "${fam}", ${back}`; g.fillText(ch, 8, 66); return g.getImageData(0, 0, 90, 90).data.join(",");
      };
      for (const f of fams) { const miss: string[] = []; for (const ch of cs) if (draw(ch, f, "serif") !== draw(ch, f, "monospace")) miss.push(ch); faltan[f] = miss; }
      return { families: (window as unknown as { PraderaVideo: { fuentes: { cargadas(): string[] } } }).PraderaVideo.fuentes.cargadas(), faltan };
    }, [...new Set(chars)].filter(c => c.trim()), [...new Set(fonts.map(f => f.family))]);
    return { ...r, sinRed: blocked.length === 0 };
  } finally {
    if (live.browser) await closeBrowser(live.browser); else if (live.profile) await killByProfile(live.profile);
    if (live.profile) await rmProfile(live.profile);
  }
}

/** Ejecuta una expresión dentro de la página del guion (con la librería de escena y las fuentes cargadas, sin red). Para pruebas y diagnóstico: devuelve el valor serializable. */
export async function evalEnPagina<T = unknown>(expr: string, o: { browser?: string; assetsDir?: string } = {}): Promise<{ value: T; blocked: string[] }> {
  const browserPath = findBrowser(o.browser);
  if (!browserPath) throw new Error("Hace falta Google Chrome o Microsoft Edge instalado.");
  const assets = assetsDirOf(o.assetsDir), cat = catalogo(assets), lib = await fs.promises.readFile(path.join(assets, "pradera-video.js"), "utf8"), file = path.join(assets, "escenas", "guion.html");
  const fonts = fuentesDe(Object.keys(cat.estilos), cat).map(f => ({ family: f.family, weight: f.weight, b64: fs.readFileSync(f.path).toString("base64") }));
  const live: { browser?: Launched; profile?: string } = {};
  try {
    const br = await launchBrowser(browserPath, live, () => false, ABRIR_NAVEGADOR_MS, "revisar el motor");
    const page = await br.newPage(), blocked = await lockPage(page, file, assets);
    await page.evaluateOnNewDocument(`window.PRADERA_VIDEO={width:1080,height:1920,fps:30};window.PRADERA_PARAMS={};window.PRADERA_FONTS=${JSON.stringify(fonts)};window.PRADERA_ZONAS=${JSON.stringify(cat.zonas)};`);
    await page.evaluateOnNewDocument(lib);
    await page.goto(pathToFileURL(file).href, { waitUntil: "load", timeout: 60_000 });
    await page.evaluate(() => (window as unknown as { pradera: { setup(): Promise<void> } }).pradera.setup());
    const value = await page.evaluate(`(async()=>{${expr}})()`) as T;
    return { value, blocked };
  } finally {
    if (live.browser) await closeBrowser(live.browser); else if (live.profile) await killByProfile(live.profile);
    if (live.profile) await rmProfile(live.profile);
  }
}
