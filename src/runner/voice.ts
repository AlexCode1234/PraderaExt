import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { findFfmpeg } from "./videolocal";

/**
 * TEXTO A VOZ — convierte un texto (o una lista de líneas) en archivos de audio narrados.
 *
 * Proveedores:
 *  - "windows" (por defecto en Windows): las voces que ya trae Windows (System.Speech, vía PowerShell). No hay que configurar nada.
 *    El texto NUNCA va en la línea de comandos: viaja en un archivo temporal que el guion fijo lee, así ningún texto puede ejecutar algo.
 *  - "say" (por defecto en macOS): el comando `say` del sistema. Sin probar: se hace lo mejor posible.
 *  - "cloud": una conexión de IA de tipo «voz» (API compatible con OpenAI, POST {base}/audio/speech). La llamada la hace
 *    quien invoca (se pasa en `speak`), para que este archivo no dependa de VS Code.
 *
 * La duración de cada archivo se lee del propio archivo (cabecera WAV; cuadros MP3; cajas M4A; páginas OGG), sin dependencias nativas.
 */

export const VOICE_MAX_LINES = 40;
export const VOICE_MAX_CHARS = 4000;
/** Orden de preferencia de idioma para elegir la voz del sistema: español de Chile primero y, si no hay, el más cercano. */
export const VOICE_PREFER = ["es-CL", "es-MX", "es-US", "es-419", "es-AR", "es-CO", "es-PE", "es-ES"];
export const NO_SPANISH_HELP = "Para agregar una voz en español: Configuración de Windows → Hora e idioma → Voz → «Administrar voces» → «Agregar voces» → busca «Español (México)» o «Español (España)» e instálala. Después vuelve a ejecutar el flujo.";

export interface SystemVoice { name: string; culture: string; gender?: string }
export interface VoiceOptions {
  /** Un solo texto → un archivo. */
  text?: string;
  /** Varias líneas → un archivo por línea (para sincronizar el texto del video con la voz). */
  lines?: string[];
  /** Con `text`: archivo de salida. Con `lines`: carpeta (quedan linea-01.wav, linea-02.wav…) o un archivo cuyo nombre se usa de prefijo. */
  out: string;
  /** Por defecto: "cloud" si se pasa `speak`; si no, el del sistema operativo. */
  provider?: "windows" | "say" | "cloud";
  /** Nombre (o parte del nombre) de la voz. Si falta se elige sola: una en español si la hay. */
  voice?: string;
  /** Velocidad de la voz del sistema: -10 (muy lenta) a 10 (muy rápida); 0 = normal. */
  rate?: number;
  /** Proveedor en la nube: recibe el texto y devuelve los bytes del audio y su extensión (".mp3", ".wav"). */
  speak?: (text: string, index: number) => Promise<{ bytes: Buffer; ext: string; voice?: string }>;
  /** Nombre a mostrar del proveedor en la nube. */
  providerName?: string;
  /** Quita solo el silencio de los bordes de cada toma cloud cuando se dispone de ffmpeg. */
  recortarBordes?: boolean;
  timeoutMs?: number;
  log?: (line: string) => void;
  /**
   * CACHÉ POR LÍNEA (2026-11-27). La voz de pago (ElevenLabs) se pagaba otra vez entera en cada corrección de la producción aunque cambiara una sola línea. Con `cache`, cada línea
   * tiene una huella (texto normalizado + proveedor + nombre del proveedor + voz + velocidad + recorte de bordes + `huella`): si su huella ya está en la carpeta de caché y el archivo existe
   * y no está vacío, se reutiliza con su duración; solo se sintetizan las que cambiaron. Sin infraestructura nueva: la caché es una carpeta (`dir`, por defecto `<salida>/cache-voz`).
   * `huella` = todo lo que cambia el audio y que `speak` esconde en su cierre (el id de voz, el modelo, la actuación por línea): texto fijo o función por índice de línea.
   */
  cache?: boolean | { dir?: string; huella?: string | ((indice: number) => string) };
}
export interface VoiceResult {
  /** Primer archivo (el único si se pidió `text`). */
  archivo: string;
  /** Duración del primer archivo, en segundos. */
  duracion: number;
  archivos: string[];
  duraciones: number[];
  /** Las líneas tal como llegaron (con sus *asteriscos* de resaltado): sirven de guion para el video. */
  lineas: string[];
  /** Suma de las duraciones, en segundos. */
  total: number;
  proveedor: string;
  voz: string;
  idioma: string;
  /** Aviso para la persona (por ejemplo: no hay voz en español instalada). */
  aviso?: string;
  /** Con `cache`: cuántas líneas se sintetizaron de verdad (se pagaron) y cuántas se reutilizaron de la caché. */
  sintetizadas?: number;
  reutilizadas?: number;
}

/** Convierte lo que venga (arreglo, texto JSON de la IA, o texto con saltos de línea) en una lista de líneas. */
export function toLines(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(x => (x && typeof x === "object" ? String((x as Record<string, unknown>).texto ?? (x as Record<string, unknown>).text ?? (x as Record<string, unknown>).linea ?? (x as Record<string, unknown>).frase ?? Object.values(x)[0] ?? "") : String(x ?? ""))).map(s => s.trim()).filter(Boolean);
  if (v === undefined || v === null) return [];
  const s = String(v).trim(), a = s.indexOf("["), b = s.lastIndexOf("]");
  if (a >= 0 && b > a) { try { const j = JSON.parse(s.slice(a, b + 1)) as unknown; if (Array.isArray(j)) return toLines(j); } catch { /* no era JSON: se parte por líneas */ } }
  return s.replace(/```[a-z]*/gi, "").split(/\r?\n/).map(x => x.replace(/^\s*(?:[-*•]\s+|\d+[.)]\s*)/, "").replace(/^["'“]|["'”],?$/g, "").trim()).filter(Boolean);
}

/** Lo que se le da a leer a la voz: sin marcas de resaltado ni símbolos de formato que la voz deletrearía. */
export function speakable(s: string): string {
  return String(s ?? "").replace(/\*+/g, "").replace(/[_#`~>|]+/g, " ").replace(/\s+/g, " ").trim();
}

// ------------------------------------------------------------------ duración de un archivo de audio
function wavSeconds(b: Buffer): number | undefined {
  if (b.length < 44 || b.toString("latin1", 0, 4) !== "RIFF" || b.toString("latin1", 8, 12) !== "WAVE") return undefined;
  let o = 12, byteRate = 0;
  while (o + 8 <= b.length) {
    const id = b.toString("latin1", o, o + 4), size = b.readUInt32LE(o + 4);
    if (id === "fmt " && o + 20 <= b.length) byteRate = b.readUInt32LE(o + 16);
    else if (id === "data") {
      if (!byteRate) return undefined;
      const real = size === 0 || size === 0xffffffff || o + 8 + size > b.length ? b.length - (o + 8) : size;     // cabeceras "de transmisión" traen el tamaño en 0 o en 0xFFFFFFFF
      return real / byteRate;
    }
    o += 8 + size + (size % 2);
  }
  return undefined;
}
const MP3_BITRATES: Record<string, number[]> = {
  "1-1": [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448], "1-2": [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384], "1-3": [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  "2-1": [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256], "2-2": [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160], "2-3": [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
function mp3Seconds(b: Buffer): number | undefined {
  let o = 0;
  if (b.length > 10 && b.toString("latin1", 0, 3) === "ID3") o = 10 + ((b[6] & 0x7f) << 21 | (b[7] & 0x7f) << 14 | (b[8] & 0x7f) << 7 | (b[9] & 0x7f));
  let seconds = 0, frames = 0, misses = 0;
  while (o + 4 <= b.length) {
    if (b[o] !== 0xff || (b[o + 1] & 0xe0) !== 0xe0) { o++; if (++misses > 65536 && !frames) return undefined; continue; }
    const verBits = (b[o + 1] >> 3) & 3, layerBits = (b[o + 1] >> 1) & 3, brIdx = b[o + 2] >> 4, srIdx = (b[o + 2] >> 2) & 3, pad = (b[o + 2] >> 1) & 1;
    if (verBits === 1 || layerBits === 0 || brIdx === 0 || brIdx === 15 || srIdx === 3) { o++; continue; }
    const v1 = verBits === 3, layer = 4 - layerBits;
    const sr = [44100, 48000, 32000][srIdx] / (v1 ? 1 : verBits === 2 ? 2 : 4), br = MP3_BITRATES[(v1 ? "1" : "2") + "-" + layer][brIdx] * 1000;
    const samples = layer === 1 ? 384 : layer === 2 || v1 ? 1152 : 576;
    const len = layer === 1 ? (Math.floor(12 * br / sr) + pad) * 4 : Math.floor(samples / 8 * br / sr) + pad;
    if (len < 8) { o++; continue; }
    seconds += samples / sr; frames++; o += len;
  }
  return frames > 1 ? seconds : undefined;
}
function m4aSeconds(b: Buffer): number | undefined {
  const i = b.indexOf("mvhd", 0, "latin1");
  if (i < 4 || i + 32 > b.length) return undefined;
  const v = b[i + 4];
  if (v === 1) { if (i + 40 > b.length) return undefined; const scale = b.readUInt32BE(i + 24), dur = Number(b.readBigUInt64BE(i + 28)); return scale ? dur / scale : undefined; }
  const scale = b.readUInt32BE(i + 16), dur = b.readUInt32BE(i + 20);
  return scale ? dur / scale : undefined;
}
function oggSeconds(b: Buffer): number | undefined {
  if (b.toString("latin1", 0, 4) !== "OggS") return undefined;
  let rate = 0;
  const vb = b.indexOf("\x01vorbis", 0, "latin1"), op = b.indexOf("OpusHead", 0, "latin1");
  if (op >= 0 && op < 200) rate = 48000; else if (vb >= 0 && vb + 16 <= b.length) rate = b.readUInt32LE(vb + 12);
  const last = b.lastIndexOf("OggS", b.length, "latin1");
  if (!rate || last < 0 || last + 14 > b.length) return undefined;
  return Number(b.readBigUInt64LE(last + 6)) / rate;
}
/** Segundos que dura un archivo de audio (WAV, MP3, M4A/MP4, OGG/Opus), leídos del propio archivo. */
export function audioSecondsOf(b: Buffer): number | undefined {
  const s = wavSeconds(b) ?? oggSeconds(b) ?? (b.toString("latin1", 4, 8) === "ftyp" ? m4aSeconds(b) : undefined) ?? mp3Seconds(b);
  return s !== undefined && isFinite(s) && s >= 0 ? Math.round(s * 1000) / 1000 : undefined;
}
export async function audioDuration(file: string): Promise<number> {
  let b: Buffer;
  try { b = await fs.promises.readFile(file); } catch { throw new Error(`No existe el archivo de audio: ${file}`); }
  const s = audioSecondsOf(b);
  if (s === undefined) throw new Error(`No pude medir cuánto dura "${path.basename(file)}". Usa WAV, MP3, M4A u OGG.`);
  return s;
}

/**
 * Recorta el silencio del principio y del final de un WAV PCM de 16 bits (las voces del sistema dejan ~0,1 s antes y ~0,75 s después).
 * Así la duración que se informa es la de la voz de verdad y el texto del video calza con lo que suena.
 * Deja 15 ms antes y 120 ms después. Devuelve el mismo buffer si no es PCM de 16 bits o no hay nada que recortar.
 */
export function trimWavSilence(b: Buffer, threshold = 0.01): Buffer {
  if (b.length < 44 || b.toString("latin1", 0, 4) !== "RIFF" || b.toString("latin1", 8, 12) !== "WAVE") return b;
  let o = 12, fmt = -1, data = -1, size = 0;
  while (o + 8 <= b.length) {
    const id = b.toString("latin1", o, o + 4), sz = b.readUInt32LE(o + 4);
    if (id === "fmt ") fmt = o + 8;
    if (id === "data") { data = o + 8; size = sz === 0 || sz === 0xffffffff || o + 8 + sz > b.length ? b.length - (o + 8) : sz; break; }
    o += 8 + sz + (sz % 2);
  }
  if (fmt < 0 || data < 0 || b.readUInt16LE(fmt) !== 1 || b.readUInt16LE(fmt + 14) !== 16) return b;
  const ch = b.readUInt16LE(fmt + 2), rate = b.readUInt32LE(fmt + 4), frame = ch * 2, n = Math.floor(size / frame), lim = Math.round(threshold * 32768);
  let first = -1, last = -1;
  for (let i = 0; i < n && first < 0; i++) for (let c = 0; c < ch; c++) if (Math.abs(b.readInt16LE(data + i * frame + c * 2)) > lim) { first = i; break; }
  if (first < 0) return b;                                                        // todo es silencio: no se toca
  for (let i = n - 1; i >= first && last < 0; i--) for (let c = 0; c < ch; c++) if (Math.abs(b.readInt16LE(data + i * frame + c * 2)) > lim) { last = i; break; }
  const from = Math.max(0, first - Math.round(rate * 0.015)), to = Math.min(n, last + 1 + Math.round(rate * 0.12));
  if (from === 0 && to === n) return b;
  const body = b.subarray(data + from * frame, data + to * frame), head = Buffer.alloc(44);
  head.write("RIFF", 0, "latin1"); head.writeUInt32LE(36 + body.length, 4); head.write("WAVEfmt ", 8, "latin1"); head.writeUInt32LE(16, 16);
  b.copy(head, 20, fmt, fmt + 16); head.write("data", 36, "latin1"); head.writeUInt32LE(body.length, 40);
  return Buffer.concat([head, body]);
}

// ------------------------------------------------------------------ voces de Windows (System.Speech por PowerShell)
/**
 * Guion FIJO de PowerShell. No recibe texto por la línea de comandos: lee el trabajo (texto, voz, velocidad, archivos de salida)
 * de un archivo JSON cuya ruta llega por la variable de entorno PRADERA_TTS_JOB, y `Speak()` recibe el texto como dato.
 */
const WINDOWS_SCRIPT = `
$ErrorActionPreference = 'Stop'
$list = @()
try {
  try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch { }
  Add-Type -AssemblyName System.Speech
  $job = [System.IO.File]::ReadAllText($env:PRADERA_TTS_JOB, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $all = @($s.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo })
  $list = @($all | ForEach-Object { @{ name = $_.Name; culture = $_.Culture.Name; gender = "$($_.Gender)" } })
  if ($all.Count -eq 0) { throw 'SIN_VOCES' }
  $pick = $null
  $want = [string]$job.voice
  if ($want) {
    $pick = $all | Where-Object { $_.Name -eq $want } | Select-Object -First 1
    if (-not $pick) { $pick = $all | Where-Object { $_.Name.ToLower().Contains($want.ToLower()) } | Select-Object -First 1 }
    if (-not $pick) { throw 'VOZ_NO_EXISTE' }
  }
  if (-not $pick) { foreach ($c in $job.prefer) { $pick = $all | Where-Object { $_.Culture.Name -eq $c } | Select-Object -First 1; if ($pick) { break } } }
  if (-not $pick) { $pick = $all | Where-Object { $_.Culture.Name.StartsWith('es') } | Select-Object -First 1 }
  if (-not $pick) { $pick = $all[0] }
  $done = 0
  if (@($job.items).Count -gt 0) {
    $s.SelectVoice($pick.Name)
    $s.Rate = [Math]::Max(-10, [Math]::Min(10, [int]$job.rate))
    $fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(24000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
    foreach ($it in @($job.items)) {
      $s.SetOutputToWaveFile([string]$it.out, $fmt)
      $s.Speak([string]$it.text)
      $s.SetOutputToNull()
      $done++
    }
  }
  $s.Dispose()
  [Console]::Out.WriteLine('PRADERA_TTS ' + (@{ ok = $true; voice = $pick.Name; culture = $pick.Culture.Name; done = $done; voices = $list } | ConvertTo-Json -Depth 4 -Compress))
} catch {
  [Console]::Out.WriteLine('PRADERA_TTS ' + (@{ ok = $false; error = "$($_.Exception.Message)"; voices = $list } | ConvertTo-Json -Depth 4 -Compress))
  exit 1
}
`;

function powershellPath(): string {
  const sys = process.env.SystemRoot || process.env.windir;
  const p = sys ? path.join(sys, "System32", "WindowsPowerShell", "v1.0", "powershell.exe") : "";
  return p && fs.existsSync(p) ? p : "powershell.exe";
}

interface WinReply { ok: boolean; voice?: string; culture?: string; done?: number; error?: string; voices?: SystemVoice[] | SystemVoice }
async function windowsJob(job: { items: Array<{ text: string; out: string }>; voice?: string; rate?: number }, timeoutMs: number): Promise<WinReply> {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "pradera-voz-"));
  const jobFile = path.join(dir, "trabajo.json");
  try {
    await fs.promises.writeFile(jobFile, JSON.stringify({ items: job.items, voice: job.voice ?? "", rate: Math.round(Number(job.rate) || 0), prefer: VOICE_PREFER }), "utf8");
    const out = await new Promise<string>((resolve, reject) => {
      const child = spawn(powershellPath(), ["-NoProfile", "-NonInteractive", "-NoLogo", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(WINDOWS_SCRIPT, "utf16le").toString("base64")],
        { windowsHide: true, env: { ...process.env, PRADERA_TTS_JOB: jobFile }, stdio: ["ignore", "pipe", "pipe"] });
      let so = "", se = "";
      const timer = setTimeout(() => { child.kill(); reject(new Error(`La voz de Windows no respondió en ${Math.round(timeoutMs / 1000)} s.`)); }, timeoutMs);
      child.stdout.setEncoding("utf8").on("data", d => { so += d; });
      child.stderr.setEncoding("utf8").on("data", d => { se += d; });
      child.on("error", e => { clearTimeout(timer); reject(new Error(`No pude usar la voz de Windows (PowerShell no arrancó: ${e.message}).`)); });
      child.on("close", () => { clearTimeout(timer); if (so.includes("PRADERA_TTS ")) resolve(so); else reject(new Error(`La voz de Windows falló: ${(se || so).replace(/#< CLIXML[\s\S]*/, "").trim().slice(0, 300) || "sin respuesta"}`)); });
    });
    const line = out.split(/\r?\n/).find(l => l.startsWith("PRADERA_TTS ")) ?? "";
    return JSON.parse(line.slice("PRADERA_TTS ".length)) as WinReply;
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
const voiceList = (v: WinReply["voices"]): SystemVoice[] => (Array.isArray(v) ? v : v ? [v] : []);

/** Voces instaladas en el sistema (Windows: las de System.Speech). En otros sistemas devuelve lo que se pueda. */
export async function listSystemVoices(): Promise<SystemVoice[]> {
  if (process.platform === "win32") return voiceList((await windowsJob({ items: [] }, 30_000)).voices);
  if (process.platform === "darwin") return (await sayVoices()).map(v => ({ name: v.name, culture: v.locale.replace("_", "-") }));
  return [];
}

// ------------------------------------------------------------------ macOS (`say`), sin probar
function run(bin: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let so = "", se = "";
    const timer = setTimeout(() => { child.kill(); reject(new Error(`"${bin}" no respondió en ${Math.round(timeoutMs / 1000)} s.`)); }, timeoutMs);
    child.stdout.on("data", d => { so += d; }); child.stderr.on("data", d => { se += d; });
    child.on("error", e => { clearTimeout(timer); reject(e); });
    child.on("close", code => { clearTimeout(timer); if (code === 0) resolve(so); else reject(new Error((se || so).trim().slice(0, 300) || `"${bin}" terminó con código ${code}`)); });
  });
}
async function sayVoices(): Promise<Array<{ name: string; locale: string }>> {
  const out = await run("say", ["-v", "?"], 15_000).catch(() => "");
  return out.split("\n").map(l => /^(.+?)\s{2,}([a-z]{2}[_-][A-Za-z0-9]+)\s/.exec(l)).filter((m): m is RegExpExecArray => !!m).map(m => ({ name: m[1].trim(), locale: m[2] }));
}

/** Pasa a PCM para medir y recortar los bordes sin tocar respiraciones internas. */
export async function recortarLocucion(archivo: string, salida: string, ffmpeg = findFfmpeg()): Promise<string> {
  if (!ffmpeg) throw new Error("FFmpeg no está disponible para recortar la locución.");
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "pradera-recorte-voz-"));
  try {
    const pcm = path.join(dir, "locucion.wav");
    await run(ffmpeg, ["-nostdin", "-loglevel", "error", "-i", archivo, "-vn", "-c:a", "pcm_s16le", pcm], 30_000);
    const wav = await fs.promises.readFile(pcm), corte = trimWavSilence(wav, 0.005);
    if (corte === wav) return archivo;
    await fs.promises.writeFile(salida, corte);
    return salida;
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

// ------------------------------------------------------------------ caché por línea
interface EntradaCache { archivo: string; duracion: number; voz?: string; idioma?: string }
/** Huella de una línea: todo lo que cambia el audio. El texto va normalizado (espacios y Unicode): «Hola  mundo» y «Hola mundo» son la misma toma. */
export function huellaDeLinea(x: { texto: string; proveedor: string; nombre?: string; voz?: string; rate?: number; recortar: boolean; extra?: string }): string {
  const texto = x.texto.normalize("NFC").replace(/\s+/g, " ").trim();
  return createHash("sha256").update(JSON.stringify({ t: texto, p: x.proveedor, n: x.nombre ?? "", v: x.voz ?? "", r: Number(x.rate) || 0, b: x.recortar, x: x.extra ?? "" })).digest("hex").slice(0, 24);
}
/** La entrada de caché de una huella, solo si su archivo existe y no está vacío y la duración guardada es válida; si no, undefined (se sintetiza de nuevo). */
function leerCache(dir: string, huella: string): EntradaCache | undefined {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, `${huella}.json`), "utf8")) as EntradaCache;
    if (!m || typeof m.archivo !== "string" || path.basename(m.archivo) !== m.archivo || !(Number(m.duracion) > 0)) return undefined;
    return fs.statSync(path.join(dir, m.archivo)).size > 0 ? m : undefined;
  } catch { return undefined; }
}
function escribirCache(dir: string, huella: string, m: EntradaCache): void {
  const f = path.join(dir, `${huella}.json`), tmp = `${f}.${process.pid}.tmp`;
  try { fs.writeFileSync(tmp, JSON.stringify(m)); fs.renameSync(tmp, f); } catch { try { fs.rmSync(tmp, { force: true }); } catch { /* sin caché esta vez */ } }
}

// ------------------------------------------------------------------ entrada principal
const AUDIO_OUT = /\.(wav|mp3|m4a|ogg|oga|opus|aac|flac|aiff?)$/i;

/** Sintetiza `text` (un archivo) o `lines` (un archivo por línea) y devuelve rutas y duraciones. */
export async function synthesizeVoice(o: VoiceOptions): Promise<VoiceResult> {
  const byLines = o.lines !== undefined;
  const lineas = byLines ? (o.lines ?? []).map(x => String(x ?? "").trim()).filter(Boolean) : [String(o.text ?? "").trim()].filter(Boolean);
  if (!lineas.length) throw new Error(byLines ? "No hay líneas para narrar: la lista llegó vacía." : "Falta el texto que hay que narrar.");
  if (lineas.length > VOICE_MAX_LINES) throw new Error(`Son demasiadas líneas para narrar (${lineas.length}); el máximo es ${VOICE_MAX_LINES}.`);
  const texts = lineas.map(speakable);
  texts.forEach((t, i) => {
    if (!t) throw new Error(`La línea ${i + 1} no tiene nada que decir (solo símbolos).`);
    if (t.length > VOICE_MAX_CHARS) throw new Error(`${byLines ? `La línea ${i + 1}` : "El texto"} es demasiado largo para narrar (${t.length} caracteres; máximo ${VOICE_MAX_CHARS}). Divídelo en partes.`);
  });
  if (!String(o.out ?? "").trim()) throw new Error("Falta dónde guardar el audio.");
  const provider = o.provider ?? (o.speak ? "cloud" : process.platform === "win32" ? "windows" : process.platform === "darwin" ? "say" : undefined);
  if (!provider) throw new Error("En Linux Pradera no trae una voz integrada. Crea una conexión de IA de tipo «Voz» en Tools y MCP → Conexiones de IA y elígela en la tarjeta.");

  // Dónde queda cada archivo. La extensión real la decide el proveedor (WAV en las voces del sistema).
  const outAbs = path.resolve(o.out.startsWith("~") ? path.join(os.homedir(), o.out.slice(1)) : o.out);
  const isFile = AUDIO_OUT.test(outAbs);
  const dir = byLines && !isFile ? outAbs : path.dirname(outAbs);
  const stem = isFile ? path.basename(outAbs).replace(AUDIO_OUT, "") : byLines ? "linea" : path.basename(outAbs);
  const nameOf = (i: number, ext: string) => path.join(dir, byLines ? `${stem}-${String(i + 1).padStart(2, "0")}${ext}` : `${stem}${ext}`);
  await fs.promises.mkdir(dir, { recursive: true });

  // caché por línea: qué líneas ya tienen audio válido (huella igual, archivo existente y no vacío) y cuáles hay que sintetizar
  const cfg = o.cache ? (o.cache === true ? {} : o.cache) : undefined;
  const cacheDir = cfg ? path.resolve(cfg.dir ? (cfg.dir.startsWith("~") ? path.join(os.homedir(), cfg.dir.slice(1)) : cfg.dir) : path.join(dir, "cache-voz")) : undefined;
  const huellas = cfg ? texts.map((t, i) => huellaDeLinea({ texto: t, proveedor: provider, nombre: o.providerName, voz: o.voice, rate: o.rate, recortar: !!o.recortarBordes, extra: typeof cfg.huella === "function" ? cfg.huella(i) : cfg.huella })) : [];
  if (cacheDir) await fs.promises.mkdir(cacheDir, { recursive: true });
  const reuso = new Map<number, EntradaCache>(), pend: number[] = [];
  texts.forEach((_, i) => { const hit = cacheDir ? leerCache(cacheDir, huellas[i]) : undefined; if (hit) reuso.set(i, hit); else pend.push(i); });
  const destino = (i: number, ext: string) => (cacheDir ? path.join(cacheDir, `${huellas[i]}${ext}`) : nameOf(i, ext));
  const delCache = reuso.values().next().value as EntradaCache | undefined;

  const archivos: string[] = new Array(texts.length).fill("");
  let proveedor = "", voz = "", idioma = "", aviso: string | undefined;
  if (provider === "windows") {
    if (process.platform !== "win32") throw new Error("Las voces de Windows solo existen en Windows. Elige una conexión de voz en la tarjeta.");
    pend.forEach(i => { archivos[i] = destino(i, ".wav"); });
    if (pend.length) {
      const r = await windowsJob({ items: pend.map(i => ({ text: texts[i], out: archivos[i] })), voice: o.voice, rate: o.rate }, o.timeoutMs ?? 60_000 + pend.length * 20_000);
      const names = voiceList(r.voices).map(v => `${v.name} (${v.culture})`).join(", ");
      if (!r.ok) {
        if (r.error === "SIN_VOCES") throw new Error(`Este Windows no tiene ninguna voz instalada. ${NO_SPANISH_HELP}`);
        if (r.error === "VOZ_NO_EXISTE") throw new Error(`No hay una voz instalada que se llame "${o.voice}". Las que hay: ${names || "ninguna"}.`);
        throw new Error(`La voz de Windows falló: ${r.error ?? "error desconocido"}`);
      }
      voz = r.voice ?? ""; idioma = r.culture ?? "";
    } else { voz = delCache?.voz ?? ""; idioma = delCache?.idioma ?? ""; }
    proveedor = "Voces de Windows";
    if (!idioma.toLowerCase().startsWith("es") && !o.voice) aviso = `Este equipo no tiene una voz en español: se usó "${voz}" (${idioma}), que leerá el texto con acento extranjero. ${NO_SPANISH_HELP}`;
  } else if (provider === "say") {
    const voices = pend.length ? await sayVoices() : [];
    const want = (o.voice ?? "").trim().toLowerCase();
    const pick = want ? voices.find(v => v.name.toLowerCase() === want) ?? voices.find(v => v.name.toLowerCase().includes(want))
      : VOICE_PREFER.map(c => voices.find(v => v.locale.replace("_", "-") === c)).find(Boolean) ?? voices.find(v => v.locale.startsWith("es"));
    if (pend.length && want && !pick) throw new Error(`No hay una voz instalada que se llame "${o.voice}".`);
    if (pend.length) {
      const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), "pradera-voz-"));
      try {
        for (const i of pend) {
          archivos[i] = destino(i, ".wav");
          const tf = path.join(tmp, `t${i}.txt`); await fs.promises.writeFile(tf, texts[i], "utf8");      // el texto va por archivo, no por argumento
          await run("say", [...(pick ? ["-v", pick.name] : []), "-r", String(Math.round(175 * (1 + (Number(o.rate) || 0) * 0.06))), "--data-format=LEI16@24000", "-o", archivos[i], "-f", tf], o.timeoutMs ?? 120_000)
            .catch(e => { throw new Error(`La voz de macOS (say) falló: ${(e as Error).message}`); });
        }
      } finally { await fs.promises.rm(tmp, { recursive: true, force: true }).catch(() => undefined); }
      voz = pick?.name ?? "la del sistema"; idioma = pick?.locale.replace("_", "-") ?? "";
      if (!pick || !pick.locale.startsWith("es")) aviso = "No encontré una voz en español en este Mac: se usó la voz del sistema. Agrégala en Ajustes del Sistema → Accesibilidad → Contenido hablado → Voz del sistema → Gestionar voces.";
    } else { voz = delCache?.voz ?? ""; idioma = delCache?.idioma ?? ""; }
    proveedor = "Voz de macOS";
  } else {
    if (!o.speak) throw new Error("Falta la conexión de voz. Créala en Tools y MCP → Conexiones de IA → Agregar conexión → «Cloud · Voz».");
    for (const i of pend) {
      const r = await o.speak(texts[i], i);
      if (!r.bytes?.length) throw new Error(`${o.providerName ?? "La conexión de voz"} devolvió un audio vacío.`);
      const file = destino(i, /^\.\w+$/.test(r.ext) ? r.ext.toLowerCase() : ".mp3");
      await fs.promises.writeFile(file, r.bytes);
      archivos[i] = file; if (r.voice) voz = r.voice;
    }
    if (!pend.length) voz = delCache?.voz ?? "";
    proveedor = o.providerName ?? "Conexión de voz"; voz = voz || o.voice || "";
  }

  // Las voces del sistema dejan silencio antes y después de hablar: se recorta para que la duración sea la de la voz (solo las líneas nuevas).
  if (provider !== "cloud") for (const i of pend) {
    const raw = await fs.promises.readFile(archivos[i]), cut = trimWavSilence(raw);
    if (cut !== raw) await fs.promises.writeFile(archivos[i], cut);
  }
  if (provider === "cloud" && o.recortarBordes && pend.length) {
    const ffmpeg = findFfmpeg();
    const originales = pend.map(i => archivos[i]);
    try {
      const nuevos = await Promise.all(originales.map(f => recortarLocucion(f, f.replace(AUDIO_OUT, "-locucion.wav"), ffmpeg)));
      pend.forEach((i, k) => { archivos[i] = nuevos[k]; });
    } catch (e) {
      pend.forEach((i, k) => { archivos[i] = originales[k]; });
      o.log?.(`Se conservó el audio de la voz sin recortar bordes: ${(e as Error).message}`);
    }
  }
  const duraciones: number[] = new Array(texts.length).fill(0);
  for (const i of pend) {
    const d = await audioDuration(archivos[i]);
    if (!(d > 0)) throw new Error(`El audio "${path.basename(archivos[i])}" salió vacío (0 segundos).`);
    duraciones[i] = d;
    if (cacheDir) escribirCache(cacheDir, huellas[i], { archivo: path.basename(archivos[i]), duracion: d, voz, idioma });
  }
  for (const [i, m] of reuso) { archivos[i] = path.join(cacheDir!, m.archivo); duraciones[i] = m.duracion; }
  if (cacheDir) o.log?.(`caché por línea: ${pend.length} nueva(s) sintetizada(s), ${reuso.size} reutilizada(s)`);
  if (aviso) o.log?.(aviso);
  return { archivo: archivos[0], duracion: duraciones[0], archivos, duraciones, lineas, total: Math.round(duraciones.reduce((a, b) => a + b, 0) * 1000) / 1000, proveedor, voz, idioma, ...(aviso ? { aviso } : {}), ...(cacheDir ? { sintetizadas: pend.length, reutilizadas: reuso.size } : {}) };
}

/**
 * Normaliza lo que una tarjeta «Renderizar video» recibe como voz: la salida de «Texto a voz» ({archivos, duraciones, lineas}),
 * una lista de rutas, o una lista de {archivo, duracion?, texto?}. Si falta alguna duración se mide del archivo.
 */
export async function voiceClips(v: unknown, expand: (p: string) => string = p => p): Promise<Array<{ file: string; seconds: number; text?: string }>> {
  if (v === undefined || v === null || v === "") return [];
  let x: unknown = v;
  if (typeof x === "string") { const t = x.trim(); if (/^[[{]/.test(t)) { try { x = JSON.parse(t); } catch { throw new Error("La voz del video no es válida: se esperaba la salida de una tarjeta «Texto a voz» (por ejemplo {{steps.voz}})."); } } else x = t.split(/\r?\n/).map(s => s.trim()).filter(Boolean); }
  let items: Array<{ file: string; seconds?: number; text?: string }>;
  if (Array.isArray(x)) items = x.map(it => (typeof it === "string" ? { file: it } : { file: String((it as Record<string, unknown>)?.archivo ?? (it as Record<string, unknown>)?.file ?? ""), seconds: Number((it as Record<string, unknown>)?.duracion ?? (it as Record<string, unknown>)?.seconds) || undefined, text: ((it as Record<string, unknown>)?.texto ?? (it as Record<string, unknown>)?.text) as string | undefined }));
  else if (x && typeof x === "object") {
    const r = x as Partial<VoiceResult>;
    const files = Array.isArray(r.archivos) ? r.archivos : r.archivo ? [r.archivo] : [];
    items = files.map((file, i) => ({ file: String(file), seconds: Number(r.duraciones?.[i] ?? (i === 0 ? r.duracion : undefined)) || undefined, text: r.lineas?.[i] }));
  } else throw new Error("La voz del video no es válida: se esperaba la salida de una tarjeta «Texto a voz».");
  const out: Array<{ file: string; seconds: number; text?: string }> = [];
  for (const it of items) {
    if (!it.file.trim()) throw new Error("La voz del video trae un archivo sin ruta.");
    const file = expand(it.file.trim());
    out.push({ file, seconds: it.seconds && it.seconds > 0 ? it.seconds : await audioDuration(file), ...(it.text ? { text: String(it.text) } : {}) });
  }
  return out;
}
