/**
 * OÍDO — «Escuchar audio»: medir un audio (volumen, silencios, ritmo, golpes, secciones), dibujarlo, transcribirlo, resumirlo para una IA,
 * sugerir cortes a compás, evaluar qué tan a compás está un montaje, detectar los cortes de imagen de un video y colocar efectos en su instante exacto.
 *
 * TODO es local y sin dependencias nuevas: el cálculo corre en la página `media/audio/analisis.html` dentro del Chrome o Edge que ya usa el video
 * (puppeteer-core, `decodeAudioData`). El audio no sale del equipo: solo `transcribir` lo envía (a ElevenLabs) y lo dice. Este archivo no depende de VS Code.
 *
 * Límites honestos: el tempo es confiable solo en música con pulso estable (`confianza`); el volumen es una aproximación de LUFS; no hay descripción de timbre ni de emoción.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { ABRIR_NAVEGADOR_MS, findBrowser, launchBrowser, closeBrowser, rmProfile } from "./video";

export const OIDO_MAX_SEG = 600;
export const OIDO_MAX_BYTES = 150 * 1024 * 1024;
export const OIDO_TIMEOUT_MS = 180_000;
export const OIDO_EFECTOS_MAX = 200;
export const OIDO_PISTA_MAX_SEG = 300;
export const OIDO_EXT = [".mp3", ".wav", ".m4a", ".ogg", ".oga", ".opus", ".flac", ".aac", ".mp4", ".webm", ".mov", ".m4v"] as const;

export interface OidoOpts { browser?: string; assetsDir?: string; maxSeg?: number; maxBytes?: number; timeoutMs?: number }
export interface Medida {
  duracion: number; canales: number; frecuencia: number | null; frecuenciaAnalisis: number;
  volumen: { integrado: number | null; unidad: string; pico: number; picoUnidad: string };
  silencios: Array<{ de: number; a: number }>; energia: number[]; brillo: number[];
  tempo: { bpm: number | null; confianza: number; fiable: boolean; aviso?: string; fase?: number };
  golpes: number[]; golpesFuerza: number[];
  secciones: Array<{ de: number; a: number; etiqueta: "bajo" | "medio" | "alto"; cambio: string }>;
}
export interface Plano { de: number; a: number; dur: number }
export interface Palabra { texto: string; inicio: number; fin: number }

const r2 = (x: number) => Math.round(x * 100) / 100;
const hhmmss = (s: number) => { const m = Math.floor(s / 60), x = Math.round(s - m * 60); return `${m}:${String(x === 60 ? 59 : x).padStart(2, "0")}`; };

// ---------------------------------------------------------------- la página de análisis
export function assetsAudioDir(explicit?: string): string {
  const cands = [explicit, path.join(__dirname, "..", "media", "audio"), path.join(__dirname, "..", "..", "media", "audio"), path.join(process.cwd(), "media", "audio")].filter((x): x is string => !!x);
  const hit = cands.find(d => fs.existsSync(path.join(d, "analisis.html")));
  if (!hit) throw new Error("No encuentro la página de análisis de audio (media/audio). Reinstala la extensión.");
  return hit;
}

function revisarArchivo(file: string, o: OidoOpts, que = "audio"): void {
  let st: fs.Stats; try { st = fs.statSync(file); } catch { throw new Error(`No existe el archivo de ${que}: ${file}`); }
  if (!st.isFile()) throw new Error(`«${file}» no es un archivo.`);
  const max = o.maxBytes ?? OIDO_MAX_BYTES;
  if (st.size > max) throw new Error(`El archivo pesa ${Math.round(st.size / 1048576)} MB y el máximo es ${Math.round(max / 1048576)} MB: recórtalo o conviértelo a un formato más liviano.`);
  if (!st.size) throw new Error(`El archivo de ${que} está vacío: ${file}`);
}

async function enPagina<T>(accion: "medir" | "imagen" | "planos" | "mezclar" | "extraer", archivos: string[], arg: Record<string, unknown>, o: OidoOpts): Promise<T> {
  const exe = findBrowser(o.browser);
  if (!exe) throw new Error("Escuchar audio necesita Google Chrome o Microsoft Edge instalado (el mismo que usa el video). Instálalo y vuelve a intentar.");
  const html = path.join(assetsAudioDir(o.assetsDir), "analisis.html"), live: { browser?: import("./video").Launched; profile?: string } = {};
  const limit = o.timeoutMs ?? OIDO_TIMEOUT_MS;
  let timer: NodeJS.Timeout | undefined;
  try {
    const br = await launchBrowser(exe, live, () => false, ABRIR_NAVEGADOR_MS, "analizar el audio");
    const page = await br.newPage();
    await page.goto(pathToFileURL(html).href, { waitUntil: "load", timeout: 30_000 });
    const input = await page.$("#f");
    if (!input) throw new Error("La página de análisis no tiene el campo de archivo: reinstala la extensión.");
    await (input as unknown as { uploadFile(...p: string[]): Promise<void> }).uploadFile(...archivos.map(a => path.resolve(a)));
    const tope = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error(`El análisis tardó más de ${Math.round(limit / 1000)} s y lo detuve: prueba con un archivo más corto.`)), limit); });
    const res = await Promise.race([page.evaluate(`PraderaOido.run(${JSON.stringify(accion)}, ${JSON.stringify(arg)})`) as Promise<{ ok?: T; error?: string }>, tope]);
    if (res.error) throw new Error(res.error);
    return res.ok as T;
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    throw new Error(m.replace(/^Evaluation failed: (Error: )?/, ""));
  } finally {
    if (timer) clearTimeout(timer);
    if (live.browser) await closeBrowser(live.browser);
    if (live.profile) await rmProfile(live.profile);
  }
}

/** Frecuencia de muestreo original leyendo la cabecera (WAV, MP3, FLAC, OGG); null si no se sabe. */
export function frecuenciaDe(file: string): number | null {
  let b: Buffer; try { const fd = fs.openSync(file, "r"); try { b = Buffer.alloc(65536); const n = fs.readSync(fd, b, 0, b.length, 0); b = b.subarray(0, n); } finally { fs.closeSync(fd); } } catch { return null; }
  const s4 = b.subarray(0, 4).toString("latin1");
  if (s4 === "RIFF" && b.length > 28) return b.readUInt32LE(24);
  if (s4 === "fLaC" && b.length > 21) return (b[18] << 12) | (b[19] << 4) | (b[20] >> 4);
  if (s4 === "OggS") { const i = b.indexOf("\x01vorbis", 0, "latin1"); if (i >= 0 && b.length > i + 16) return b.readUInt32LE(i + 12); if (b.includes("OpusHead")) return 48000; return null; }
  const tabla: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
  let i = 0; if (s4.startsWith("ID3") && b.length > 10) i = 10 + ((b[6] & 0x7f) << 21 | (b[7] & 0x7f) << 14 | (b[8] & 0x7f) << 7 | (b[9] & 0x7f));
  for (; i + 4 < b.length; i++) if (b[i] === 0xff && (b[i + 1] & 0xe0) === 0xe0) { const ver = (b[i + 1] >> 3) & 3, idx = (b[i + 2] >> 2) & 3; if (ver !== 1 && idx !== 3 && tabla[ver]) return tabla[ver][idx]; }
  return null;
}

export async function medirAudio(file: string, o: OidoOpts = {}): Promise<Medida> {
  revisarArchivo(file, o);
  return enPagina<Medida>("medir", [file], { maxSeg: o.maxSeg ?? OIDO_MAX_SEG, frecuencia: frecuenciaDe(file) }, o);
}

export async function imagenAudio(file: string, out: string, o: OidoOpts = {}): Promise<{ archivo: string; ancho: number; alto: number; bytes: number }> {
  revisarArchivo(file, o);
  const r = await enPagina<{ png: string }>("imagen", [file], { maxSeg: o.maxSeg ?? OIDO_MAX_SEG, frecuencia: frecuenciaDe(file), ancho: 1600 }, o);
  const dest = /\.png$/i.test(out) ? out : out + ".png", png = Buffer.from(r.png, "base64");
  await fs.promises.mkdir(path.dirname(dest), { recursive: true });
  await fs.promises.writeFile(dest, png);
  return { archivo: dest, ancho: png.readUInt32BE(16), alto: png.readUInt32BE(20), bytes: png.length };
}

export async function planosVideo(file: string, sensibilidad: number | undefined, o: OidoOpts = {}): Promise<{ duracion: number; muestreo: number; planos: Plano[] }> {
  revisarArchivo(file, o, "video");
  const s = sensibilidad === undefined || Number.isNaN(sensibilidad) ? 0.5 : sensibilidad;
  if (!(s >= 0 && s <= 1)) throw new Error("La sensibilidad debe estar entre 0 y 1 (más alto = detecta más cortes).");
  return enPagina("planos", [file], { sens: s, maxSeg: o.maxSeg ?? OIDO_MAX_SEG }, { timeoutMs: 300_000, ...o });
}

// ---------------------------------------------------------------- cortes a compás
export type ModoCorte = "golpe" | "compas" | "seccion";
export interface CortesOpts { cada?: ModoCorte | ""; min?: number; max?: number }
/** Deja cada plano entre `min` y `max`: une los cortes que dejan un plano demasiado corto y parte los planos demasiado largos en partes iguales. */
function normalizar(cortes: number[], dur: number, min: number, max: number): number[] {
  let c = [...new Set(cortes.map(x => r2(x)))].filter(x => x > 0 && x < dur).sort((a, b) => a - b);
  for (let guard = 0; guard < 10000; guard++) {
    const pts = [0, ...c, dur]; let cambio = false;
    for (let i = 1; i < pts.length; i++) {
      const d = pts[i] - pts[i - 1];
      if (d < min - 1e-9 && pts.length > 2) { const quita = i === pts.length - 1 ? pts[i - 1] : pts[i]; c = c.filter(x => x !== quita); cambio = true; break; }
      if (d > max + 1e-9) { const n = Math.ceil(d / max), add: number[] = []; for (let k = 1; k < n; k++) add.push(pts[i - 1] + (d * k) / n); c = [...c, ...add.map(r2)].sort((a, b) => a - b); cambio = true; break; }
    }
    if (!cambio) break;
  }
  return c;
}
export function cortesSugeridos(m: Medida, o: CortesOpts = {}): { modo: ModoCorte; cortes: number[]; planos: Plano[]; minimo: number; maximo: number; aviso?: string } {
  let modo = (o.cada || "golpe") as ModoCorte;
  if (!["golpe", "compas", "seccion"].includes(modo)) throw new Error(`«cada» debe ser golpe, compas o seccion (llegó «${String(o.cada)}»).`);
  const min = o.min === undefined || (o.min as unknown) === "" ? 1 : Number(o.min), max = o.max === undefined || (o.max as unknown) === "" ? 8 : Number(o.max);
  if (!(min > 0) || !(max >= min)) throw new Error("La duración mínima del plano debe ser mayor que 0 y no pasar de la máxima.");
  const dur = m.duracion, avisos: string[] = [];
  let cand: number[] = [];
  const golpeFuerte = (a: number, b: number): number | undefined => {
    let best: number | undefined, bf = -1;
    m.golpes.forEach((t, i) => { const f = m.golpesFuerza[i] ?? 0.5; if (t >= a - 1e-9 && t <= b + 1e-9 && f > bf + 1e-9) { bf = f; best = t; } });
    return best;
  };
  const porGolpes = () => {
    const out: number[] = []; let cur = 0;
    while (dur - cur > max) {
      const hi = Math.min(cur + max, dur - min), lo = cur + min;
      if (hi < lo) break;
      const g = golpeFuerte(lo, hi); const t = g ?? hi; out.push(t); cur = t;
    }
    return out;
  };
  if (modo === "compas") {
    const bpm = m.tempo.bpm;
    if (!bpm) { avisos.push("No hay un tempo medible: usé los golpes en vez del compás."); modo = "golpe"; }
    else {
      if (!m.tempo.fiable) avisos.push(`El tempo (${bpm} bpm) tiene confianza baja (${m.tempo.confianza}): el compás puede no calzar con la música.`);
      const beat = 60 / bpm, fase = m.tempo.fase ?? 0, bar = beat * 4, unit = bar <= max ? bar : beat, paso = Math.max(1, Math.ceil(min / unit - 1e-9));
      for (let k = 0, t = fase; t < dur; k++, t = fase + k * unit * paso) if (t >= min - 1e-9 && t <= dur - min + 1e-9) cand.push(t);
    }
  }
  if (modo === "seccion") {
    const anclas = m.secciones.slice(1).map(s => s.de);
    if (!anclas.length) avisos.push("No hay cambios de sección claros: partí por golpes.");
    let cur = 0; const out: number[] = [];
    for (const a of anclas) { if (a - cur >= min) { const snap = golpeFuerte(a - 0.25, a + 0.25); out.push(snap ?? a); cur = snap ?? a; } }
    cand = out;
  }
  if (modo === "golpe") cand = porGolpes();
  else if (modo === "seccion" || modo === "compas") { /* ya armado */ }
  const cortes = normalizar(cand, dur, min, max);
  const pts = [0, ...cortes, dur], planos = pts.slice(1).map((t, i) => ({ de: r2(pts[i]), a: r2(t), dur: r2(t - pts[i]) }));
  if (planos.some(p => p.dur > max + 0.011 || p.dur < min - 0.011)) avisos.push(`El audio dura ${r2(dur)} s: no todos los planos caben entre ${min} y ${max} s.`);
  return { modo, cortes, planos, minimo: min, maximo: max, ...(avisos.length ? { aviso: avisos.join(" ") } : {}) };
}

// ---------------------------------------------------------------- sincronía de unos cortes con los golpes
export function sincronia(m: Medida, cortes: number[], tolMs = 80): { cortes: Array<{ t: number; golpe: number | null; distancia_ms: number | null; dentro: boolean }>; dentro80: number; mediana_ms: number | null; coincidenciaAlAzar: number; golpes: number; aviso?: string } {
  const lista = (Array.isArray(cortes) ? cortes : []).map(Number).filter(x => Number.isFinite(x) && x >= 0);
  if (!lista.length) throw new Error("Faltan los cortes a evaluar: una lista de segundos, por ejemplo [1.5, 3, 4.5].");
  const g = m.golpes;
  if (!g.length) return { cortes: lista.map(t => ({ t, golpe: null, distancia_ms: null, dentro: false })), dentro80: 0, mediana_ms: null, coincidenciaAlAzar: 0, golpes: 0, aviso: "No se detectaron golpes en el audio: no hay contra qué comparar los cortes." };
  const filas = lista.map(t => { let b = g[0]; for (const x of g) if (Math.abs(x - t) < Math.abs(b - t)) b = x; const d = Math.round((t - b) * 1000); return { t: r2(t), golpe: b, distancia_ms: d, dentro: Math.abs(d) <= tolMs }; });
  const dentro = filas.filter(f => f.dentro).length, abs = filas.map(f => Math.abs(f.distancia_ms!)).sort((a, b) => a - b);
  // qué tan seguido caería un corte al azar cerca de algún golpe (si hay muchos golpes, cualquier corte «acierta»)
  let cubierto = 0, fin = 0; for (const x of g) { const a = Math.max(fin, x - tolMs / 1000), b = x + tolMs / 1000; if (b > a) cubierto += b - a; fin = Math.max(fin, b); }
  const azar = Math.min(100, Math.round((cubierto / Math.max(m.duracion, 1e-6)) * 100));
  return { cortes: filas, dentro80: Math.round((dentro / filas.length) * 100), mediana_ms: abs[Math.floor(abs.length / 2)], coincidenciaAlAzar: azar, golpes: g.length,
    ...(azar >= 60 ? { aviso: `Hay tantos golpes (${g.length}) que un corte al azar ya caería cerca de uno ${azar} % de las veces: el porcentaje dice poco.` } : {}) };
}

// ---------------------------------------------------------------- resumen para una IA
export interface TranscripcionLite { texto: string; idioma?: string; palabras: Palabra[]; eventos?: Palabra[] }
export const RESUMEN_MAX = 3200;
export function resumenTexto(m: Medida, t?: TranscripcionLite, extra?: { avisos?: string[]; planos?: Plano[] }): string {
  const L: string[] = [];
  L.push(`Audio de ${hhmmss(m.duracion)} (${m.duracion} s), ${m.canales === 1 ? "mono" : m.canales === 2 ? "estéreo" : m.canales + " canales"}${m.frecuencia ? `, ${m.frecuencia} Hz` : ""}. Volumen ≈ ${m.volumen.integrado === null ? "sin señal" : m.volumen.integrado + " LUFS (aproximado)"}, pico ${m.volumen.pico} dBFS.`);
  if (m.tempo.bpm) L.push(`Tempo: ${m.tempo.bpm} bpm, confianza ${m.tempo.fiable ? "alta" : m.tempo.confianza >= 0.25 ? "media-baja" : "muy baja"} (${m.tempo.confianza}).${m.tempo.aviso ? " " + m.tempo.aviso : ""}`);
  else L.push(`Tempo: no medible. ${m.tempo.aviso ?? ""}`.trim());
  L.push(`Secciones: ${m.secciones.map(s => `${hhmmss(s.de)}–${hhmmss(s.a)} ${s.etiqueta} (${s.cambio})`).join(" · ")}.`);
  if (m.silencios.length) L.push(`Silencios: ${m.silencios.slice(0, 10).map(s => `${s.de}–${s.a} s`).join(", ")}${m.silencios.length > 10 ? ` … (+${m.silencios.length - 10})` : ""}.`);
  else L.push("Silencios: ninguno de 0,3 s o más.");
  if (t) {
    const ps = t.palabras;
    if (!ps.length) L.push("Voz: no se detectó habla.");
    else {
      const tramos: Palabra[][] = []; let cur: Palabra[] = [];
      for (const p of ps) { if (cur.length && (p.inicio - cur[cur.length - 1].fin > 1.2 || p.fin - cur[0].inicio > 14)) { tramos.push(cur); cur = []; } cur.push(p); }
      if (cur.length) tramos.push(cur);
      L.push(`Voz${t.idioma ? ` (${t.idioma})` : ""}: de ${hhmmss(ps[0].inicio)} a ${hhmmss(ps[ps.length - 1].fin)}, ${ps.length} palabras. Por tramos:`);
      for (const tr of tramos.slice(0, 8)) { const txt = tr.map(x => x.texto).join(" ").replace(/\s+/g, " ").trim(); L.push(`  [${hhmmss(tr[0].inicio)}–${hhmmss(tr[tr.length - 1].fin)}] ${txt.length > 170 ? txt.slice(0, 169) + "…" : txt}`); }
      if (tramos.length > 8) L.push(`  … (+${tramos.length - 8} tramos más)`);
    }
    if (t.eventos?.length) L.push(`Eventos sonoros marcados por la transcripción: ${t.eventos.slice(0, 10).map(e => `${e.texto} ${hhmmss(e.inicio)}`).join(", ")}.`);
  }
  const fuertes = m.golpes.map((g, i) => ({ g, f: m.golpesFuerza[i] ?? 0 })).sort((a, b) => b.f - a.f).slice(0, 12).map(x => x.g).sort((a, b) => a - b);
  const cambios = m.secciones.slice(1).map(s => s.de);
  L.push(`Cortes sugeridos: golpes fuertes en ${fuertes.length ? fuertes.map(x => x + " s").join(", ") : "(ninguno)"}; cambios de sección en ${cambios.length ? cambios.map(x => x + " s").join(", ") : "(ninguno)"}.`);
  if (extra?.planos) L.push(`Cortes de imagen: ${extra.planos.length} planos (${extra.planos.slice(0, 12).map(p => p.dur + " s").join(", ")}).`);
  for (const a of extra?.avisos ?? []) L.push(`Aviso: ${a}`);
  L.push("Límites: el tempo vale solo con ritmo estable; el volumen es aproximado; no describe timbre ni emoción.");
  const txt = L.join("\n");
  return txt.length > RESUMEN_MAX ? txt.slice(0, RESUMEN_MAX - 1) + "…" : txt;
}

// ---------------------------------------------------------------- efectos en su instante
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** Lee la lista de palabras de una transcripción (lista, objeto con `palabras` o JSON en texto). */
export function palabrasDe(v: unknown): Palabra[] {
  let x = v; if (typeof x === "string") { try { x = JSON.parse(x); } catch { return []; } }
  const lista = Array.isArray(x) ? x : x && typeof x === "object" && Array.isArray((x as { palabras?: unknown }).palabras) ? (x as { palabras: unknown[] }).palabras : [];
  return lista.map(p => p as Record<string, unknown>).filter(p => p && typeof p.texto === "string" && Number.isFinite(Number(p.inicio))).map(p => ({ texto: String(p.texto), inicio: Number(p.inicio), fin: Number(p.fin) || Number(p.inicio) }));
}
/** Inicio de una palabra de la transcripción. «hola» = la primera; «hola#2» = la segunda. */
export function inicioDePalabra(pal: Palabra[], clave: string): { inicio: number; palabra: string } {
  const m = String(clave).trim().match(/^(.*?)(?:#(\d+))?$/), buscada = norm(m?.[1] ?? ""), n = Number(m?.[2] ?? 1);
  if (!buscada) throw new Error("«en_palabra» está vacía: pon la palabra donde debe sonar el efecto.");
  const hits = pal.filter(p => norm(p.texto) === buscada);
  if (!hits.length) throw new Error(`La palabra «${clave}» no aparece en la transcripción (${pal.length} palabras). Revisa cómo la escribió la transcripción.`);
  if (n > hits.length) throw new Error(`La palabra «${m?.[1]}» aparece ${hits.length} vez/veces en la transcripción; pediste la n.º ${n}.`);
  return { inicio: hits[n - 1].inicio, palabra: hits[n - 1].texto };
}
export interface EfectoIn { archivo: string; en?: number | string; en_palabra?: string; desfase?: number | string; ganancia?: number | string }
export function wavEstereo16(pcm: Buffer, rate: number): Buffer {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0, "latin1"); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8, "latin1"); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write("data", 36, "latin1"); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
/** Copia de escucha para el IDE: AAC del MP4 se decodifica localmente en Chrome y se guarda como WAV. El video original no cambia. */
export async function audioParaRevision(file:string,out:string,o:OidoOpts={}){
  revisarArchivo(file,{...o,maxBytes:500*1024*1024},"video");
  const r=await enPagina<{pcm:string;rate:number}>("extraer",[file],{maxSeg:1800},o);
  await fs.promises.writeFile(out,wavEstereo16(Buffer.from(r.pcm,"base64"),r.rate));return out;
}
export async function colocarEfectos(o: { efectos: EfectoIn[]; palabras?: unknown; path: string; expand?: (p: string) => string }, ob: OidoOpts = {}): Promise<{ pista: string; duracion: number; entradas: Array<{ archivo: string; en: number; dur: number; ganancia: number; palabra?: string }>; aviso?: string }> {
  const ex = o.expand ?? ((p: string) => p), lista = Array.isArray(o.efectos) ? o.efectos : [];
  if (!lista.length) throw new Error("Faltan los efectos a colocar: una lista de {archivo, en | en_palabra, ganancia?}.");
  if (lista.length > OIDO_EFECTOS_MAX) throw new Error(`Son ${lista.length} efectos y el máximo es ${OIDO_EFECTOS_MAX}.`);
  if (!String(o.path ?? "").trim()) throw new Error("Falta dónde guardar la pista de efectos (un archivo .wav).");
  let out = ex(String(o.path).trim()); const ext = path.extname(out).toLowerCase();
  if (ext && ext !== ".wav") throw new Error(`La pista de efectos sale en WAV (la acepta el guion de video): termina «${path.basename(out)}» en .wav.`);
  if (!ext) out += ".wav";
  const pal = o.palabras === undefined || o.palabras === null || o.palabras === "" ? [] : palabrasDe(o.palabras);
  const items: Array<{ en: number; ganancia: number }> = [], meta: Array<{ archivo: string; palabra?: string }> = [], archivos: string[] = [];
  for (const [i, e] of lista.entries()) {
    const nom = `efecto ${i + 1}`, f = ex(String(e?.archivo ?? "").trim());
    if (!f) throw new Error(`Al ${nom} le falta el archivo.`);
    revisarArchivo(f, { ...ob, maxBytes: Math.min(ob.maxBytes ?? OIDO_MAX_BYTES, 20 * 1024 * 1024) }, "efecto");
    let en: number, palabra: string | undefined;
    if (e.en_palabra !== undefined && String(e.en_palabra).trim() !== "") {
      if (!pal.length) throw new Error(`El ${nom} usa «en_palabra» pero no llegó la transcripción («palabras»): pásala desde la tarjeta «Transcribir».`);
      const r = inicioDePalabra(pal, String(e.en_palabra)); en = r.inicio + (Number(e.desfase) || 0); palabra = r.palabra;
    } else {
      if (e.en === undefined || e.en === null || String(e.en).trim() === "") throw new Error(`Al ${nom} le falta «en» (segundo) o «en_palabra».`);
      en = Number(e.en);
    }
    if (!Number.isFinite(en) || en < 0) throw new Error(`El instante del ${nom} no es válido (debe ser un segundo de 0 en adelante; salió ${en}).`);
    const gn = e.ganancia === undefined || String(e.ganancia) === "" ? 1 : Number(e.ganancia);
    if (!(gn >= 0 && gn <= 4)) throw new Error(`La ganancia del ${nom} debe estar entre 0 y 4.`);
    items.push({ en: Math.round(en * 1000) / 1000, ganancia: gn }); meta.push({ archivo: f, ...(palabra ? { palabra } : {}) }); archivos.push(f);
  }
  const r = await enPagina<{ pcm: string; rate: number; duracion: number; entradas: Array<{ dur: number }>; escala: number }>("mezclar", archivos, { items, maxSeg: OIDO_PISTA_MAX_SEG }, ob);
  await fs.promises.mkdir(path.dirname(out), { recursive: true });
  await fs.promises.writeFile(out, wavEstereo16(Buffer.from(r.pcm, "base64"), r.rate));
  return {
    pista: out, duracion: r.duracion,
    entradas: items.map((it, i) => ({ archivo: meta[i].archivo, en: it.en, dur: r.entradas[i].dur, ganancia: it.ganancia, ...(meta[i].palabra ? { palabra: meta[i].palabra } : {}) })),
    ...(r.escala < 1 ? { aviso: `La suma de efectos pasaba del máximo y bajé todo la pista a ${Math.round(r.escala * 100)} % para que no distorsione.` } : {}),
  };
}
