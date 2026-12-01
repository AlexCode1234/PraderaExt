import * as fs from "node:fs";
import * as path from "node:path";
import { ABRIR_NAVEGADOR_MS, launchBrowser, closeBrowser, rmProfile, findBrowser, type Launched } from "./video";

/**
 * OCR (texto desde imágenes y PDF escaneados), 100 % local y sin instalar nada en el sistema.
 *
 *  - Reconocimiento: tesseract.js (WebAssembly) en un hilo aparte. El motor (dist/ocr-worker.js) y los datos de idioma
 *    español + inglés (media/ocr/lang/*.traineddata.gz) VIAJAN CON LA EXTENSIÓN: no se descarga nada en el primer uso.
 *  - Imágenes (png, jpg, bmp, webp): van directo al reconocedor, sin navegador.
 *  - PDF: cada página se dibuja con pdf.js dentro del Chrome o Edge ya instalado (sin cabeza, sin red; el mismo que usa el video)
 *    y la imagen resultante se reconoce. Sin Chrome ni Edge, un PDF escaneado no se puede leer por OCR (las imágenes sí).
 *
 * Modo (`ocr` en la tarjeta): "auto" = solo lo que no trae texto (páginas de PDF sin texto, imágenes) · "never" = nunca ·
 * "always" = también las páginas de PDF que ya traen texto (útil cuando la capa de texto está mala).
 */
export type OcrMode = "auto" | "never" | "always";
export const OCR_MODES: readonly OcrMode[] = ["auto", "never", "always"];
export const OCR_IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "bmp", "webp"] as const;
export const OCR_LANGS = "spa+eng";
/** Páginas de PDF que se reconocen por documento (el resto se avisa y se deja sin leer). */
export const OCR_MAX_PAGES = 100;
/** Lado largo, en píxeles, al que se dibuja cada página de PDF antes de reconocerla (≈ 250 dpi en una hoja A4). */
const PAGE_PX = 2600;

export const isOcrImage = (ext: string) => (OCR_IMAGE_EXTENSIONS as readonly string[]).includes(ext.replace(/^\./, "").toLowerCase());
export function ocrMode(v: unknown): OcrMode {
  const s = String(v ?? "").trim().toLowerCase();
  if (!s) return "auto";
  if (s === "auto" || s === "automatico" || s === "automático") return "auto";
  if (s === "never" || s === "nunca" || s === "no" || s === "false") return "never";
  if (s === "always" || s === "siempre" || s === "si" || s === "sí" || s === "true") return "always";
  throw new Error(`Modo de OCR «${String(v)}» no válido. Usa auto, never o always.`);
}

export interface OcrOptions {
  /** Idiomas de tesseract (por defecto español + inglés). */
  langs?: string;
  /** Carpeta con ocr-worker.js (por defecto, dist de la extensión). */
  workerDir?: string;
  /** Carpeta con los datos de idioma (por defecto, media/ocr/lang de la extensión). */
  langDir?: string;
  /** Ejecutable de Chrome/Edge para rasterizar PDF. */
  browser?: string;
  /** Tope total, en ms, de una lectura (por defecto 15 min). */
  timeoutMs?: number;
  log?: (line: string) => void;
}
export interface OcrPdfResult { pages: Array<string | undefined>; reconocidas: number; omitidas: number; aviso?: string }

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const sleep = (ms: number) => new Promise<void>(r => { const t = setTimeout(r, ms); (t as { unref?: () => void }).unref?.(); });

function firstExisting(cands: string[], probe: string): string | undefined { return cands.find(d => { try { return fs.existsSync(path.join(d, probe)); } catch { return false; } }); }
export function ocrWorkerDir(explicit?: string): string {
  const hit = firstExisting(explicit ? [explicit] : [__dirname, path.join(__dirname, "..", "dist"), path.join(__dirname, "..", "..", "dist"), path.join(process.cwd(), "dist")], "ocr-worker.js");
  if (!hit) throw new Error("No encuentro el motor de OCR (dist/ocr-worker.js). Reinstala la extensión.");
  return hit;
}
export function ocrLangDir(langs: string, explicit?: string): string {
  const first = langs.split("+")[0] || "spa";
  const hit = firstExisting(explicit ? [explicit] : [path.join(__dirname, "..", "media", "ocr", "lang"), path.join(__dirname, "..", "..", "media", "ocr", "lang"), path.join(process.cwd(), "media", "ocr", "lang")], `${first}.traineddata.gz`);
  if (!hit) throw new Error(`No encuentro los datos de idioma del OCR (media/ocr/lang/${first}.traineddata.gz). Reinstala la extensión: vienen incluidos, no se descargan.`);
  return hit;
}

// ---------------------------------------------------------------- reconocedor compartido
type TWorker = { recognize(img: Buffer): Promise<{ data: { text: string } }>; terminate(): Promise<unknown> };
let shared: { key: string; worker: Promise<TWorker>; idle?: NodeJS.Timeout } | undefined;
let chain: Promise<unknown> = Promise.resolve();

/** Cierra el reconocedor (se vuelve a abrir solo al siguiente uso). Se llama al apagar la extensión y al terminar las pruebas. */
export async function closeOcr(): Promise<void> {
  const s = shared; shared = undefined;
  if (!s) return;
  if (s.idle) clearTimeout(s.idle);
  try { await (await s.worker).terminate(); } catch { /* ya estaba cerrado */ }
}

async function recognizer(o: OcrOptions): Promise<TWorker> {
  const langs = o.langs || OCR_LANGS;
  const workerPath = path.join(ocrWorkerDir(o.workerDir), "ocr-worker.js"), langPath = ocrLangDir(langs, o.langDir);
  const key = [langs, workerPath, langPath].join("|");
  if (shared && shared.key !== key) await closeOcr();
  if (!shared) {
    const { createWorker, OEM } = await import("tesseract.js");
    const worker = createWorker(langs, OEM.LSTM_ONLY, { workerPath, langPath, cacheMethod: "none", gzip: true, logger: () => undefined, errorHandler: () => undefined }) as unknown as Promise<TWorker>;
    shared = { key, worker };
    worker.catch(() => { if (shared?.worker === worker) shared = undefined; });
  }
  const s = shared;
  if (s.idle) clearTimeout(s.idle);
  return s.worker;
}
function releaseSoon() {
  const s = shared; if (!s) return;
  if (s.idle) clearTimeout(s.idle);
  s.idle = setTimeout(() => { if (shared === s) void closeOcr(); }, 20_000); s.idle.unref?.();
}
/** Una imagen por vez por el mismo reconocedor (tesseract no procesa en paralelo dentro de un hilo). */
function recognize(img: Buffer, o: OcrOptions): Promise<string> {
  const job = chain.then(async () => {
    const w = await recognizer(o);
    try {
      const r = await w.recognize(img);
      return clean(r.data.text);
    } finally { releaseSoon(); }
  });
  chain = job.then(() => undefined, () => undefined);
  return job.catch(e => { throw new Error(explain(e)); });
}
function explain(e: unknown): string {
  const m = msg(e);
  if (/traineddata|Error opening data file|language/i.test(m)) return `El OCR no pudo cargar los datos de idioma (${m.split("\n")[0]}). Reinstala la extensión: los datos de español e inglés vienen incluidos.`;
  return `El OCR falló: ${m.split("\n")[0]}`;
}
const clean = (t: string) => t.replace(/\r\n?/g, "\n").replace(/\u0000/g, "").normalize("NFC").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

/** Texto de una imagen (png, jpg, bmp, webp) por OCR. */
export async function ocrImage(buf: Buffer, o: OcrOptions = {}): Promise<string> {
  const timeout = o.timeoutMs ?? 15 * 60_000;
  return Promise.race([recognize(buf, o), sleep(timeout).then(() => { throw new Error(`El OCR superó el tiempo máximo (${Math.round(timeout / 1000)} s).`); })]);
}

// ---------------------------------------------------------------- PDF → imágenes (pdf.js dentro del navegador, sin red)
let pdfjsSource: string | undefined;
/** pdf.js de unpdf (empaquetado en media/ocr/vendor) convertido de módulo a script: el `export{…}` final pasa a `window.pdfjsLib`. */
function pdfjsScript(): string {
  if (pdfjsSource) return pdfjsSource;
  const dir = firstExisting([path.join(__dirname, "..", "media", "ocr", "vendor"), path.join(__dirname, "..", "..", "media", "ocr", "vendor"), path.join(process.cwd(), "media", "ocr", "vendor")], "pdfjs.mjs");
  if (!dir) throw new Error("No encuentro el lector de PDF del OCR (media/ocr/vendor/pdfjs.mjs). Reinstala la extensión.");
  const src = fs.readFileSync(path.join(dir, "pdfjs.mjs"), "utf8");
  const m = /export\s*\{([^}]*)\}\s*;?\s*$/.exec(src);
  if (!m) throw new Error("El lector de PDF del OCR no tiene el formato esperado.");
  const pairs = m[1].split(",").map(x => x.trim()).filter(Boolean).map(x => { const a = /^(\S+)\s+as\s+(\S+)$/.exec(x); return a ? `${JSON.stringify(a[2])}:${a[1]}` : `${JSON.stringify(x)}:${x}`; });
  return (pdfjsSource = (src.slice(0, m.index).replace(/import\.meta\.url/g, JSON.stringify("file:///pdfjs/"))) + `\n;window.pdfjsLib={${pairs.join(",")}};`);
}

const PAGE_CODE = `
window.__praderaPdf = {
  doc: null,
  async open() {
    const bin = atob(window.__praderaPdfB64); window.__praderaPdfB64 = "";
    const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    this.doc = await window.pdfjsLib.getDocument({ data: bytes, isEvalSupported: false, useWorkerFetch: false, verbosity: 0 }).promise;
    return this.doc.numPages;
  },
  async png(n, side) {
    const page = await this.doc.getPage(n), v1 = page.getViewport({ scale: 1 });
    const scale = Math.min(4, Math.max(1, side / Math.max(v1.width, v1.height))), vp = page.getViewport({ scale });
    const c = document.createElement("canvas"); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const url = c.toDataURL("image/png"); page.cleanup(); c.width = c.height = 0;
    return url.slice(url.indexOf(",") + 1);
  },
};`;

/**
 * Reconoce por OCR las páginas `want` (1-based; por defecto todas) de un PDF. `pages[i]` es el texto de la página i+1, o undefined si no se pidió.
 * Pide hasta OCR_MAX_PAGES páginas por documento.
 */
export async function ocrPdf(buf: Buffer, want: number[] | undefined, o: OcrOptions = {}): Promise<OcrPdfResult> {
  const exe = findBrowser(o.browser);
  if (!exe) throw new Error("Para leer por OCR un PDF escaneado hace falta Google Chrome o Microsoft Edge instalado en este equipo (no encontré ninguno). Las imágenes sí se leen sin navegador.");
  const totalMs = o.timeoutMs ?? 15 * 60_000;
  let stopped = "", halt: (m: string) => void = () => undefined;
  const stop = new Promise<never>((_, rej) => { halt = m => { if (!stopped) { stopped = m; rej(new Error(m)); } }; });
  stop.catch(() => undefined);
  const timer = setTimeout(() => halt(`El OCR del PDF superó el tiempo máximo (${Math.round(totalMs / 1000)} s) y se detuvo.`), totalMs);
  const live: { browser?: Launched; profile?: string } = {};
  const work = async (): Promise<OcrPdfResult> => {
    const br = await launchBrowser(exe, live, () => !!stopped, ABRIR_NAVEGADOR_MS, "leer el PDF por OCR");
    const page = await br.newPage();
    await page.setRequestInterception(true);
    page.on("request", req => { const u = req.url(); if (u.startsWith("data:") || u.startsWith("blob:") || u === "about:blank") void req.continue().catch(() => undefined); else void req.abort("blockedbyclient").catch(() => undefined); });
    await page.setOfflineMode(true);
    const errors: string[] = [];
    page.on("pageerror", e => { if (errors.length < 3) errors.push(msg(e)); });
    await page.goto("about:blank");
    await page.evaluate(pdfjsScript());
    await page.evaluate(PAGE_CODE);
    await page.evaluate("window.__praderaPdfB64='';");
    const b64 = buf.toString("base64"), CH = 4 * 1024 * 1024;
    for (let i = 0; i < Math.max(1, b64.length); i += CH) await page.evaluate(p => { (window as unknown as { __praderaPdfB64: string }).__praderaPdfB64 += p; }, b64.slice(i, i + CH));
    let total: number;
    try { total = await page.evaluate("window.__praderaPdf.open()") as number; }
    catch (e) { throw new Error(`No pude abrir el PDF para el OCR: ${msg(e).split("\n")[0]}${errors.length ? ` (${errors.join(" | ")})` : ""}`); }
    const all = (want ?? Array.from({ length: total }, (_, i) => i + 1)).filter(n => n >= 1 && n <= total);
    const take = all.slice(0, OCR_MAX_PAGES), omitidas = all.length - take.length;
    const pages: Array<string | undefined> = Array.from({ length: total }, () => undefined);
    for (const n of take) {
      const png = await page.evaluate((k, side) => (window as unknown as { __praderaPdf: { png(k: number, s: number): Promise<string> } }).__praderaPdf.png(k, side), n, PAGE_PX);
      pages[n - 1] = await recognize(Buffer.from(png, "base64"), o);
      o.log?.(`[ocr] página ${n}/${total}: ${pages[n - 1]!.length} caracteres`);
    }
    return { pages, reconocidas: take.length, omitidas, ...(omitidas ? { aviso: `solo se leyeron ${OCR_MAX_PAGES} páginas por OCR (quedaron ${omitidas} sin leer)` } : {}) };
  };
  try { return await Promise.race([work(), stop]); }
  finally {
    clearTimeout(timer);
    if (live.browser) await closeBrowser(live.browser);
    if (live.profile) await rmProfile(live.profile);
  }
}

/**
 * Completa con OCR el texto por página de un PDF: "auto" reconoce solo las páginas sin texto, "always" todas, "never" ninguna.
 * Si el OCR no se puede aplicar (por ejemplo, no hay Chrome ni Edge): en "always" lanza el error claro; en "auto" deja las páginas
 * como estaban y devuelve `aviso` (un PDF sin texto no es un error: ya era así antes del OCR).
 */
export async function fillPdfWithOcr(buf: Buffer, pages: string[], mode: OcrMode, o: OcrOptions = {}): Promise<{ pages: string[]; ocr: number; aviso?: string }> {
  if (mode === "never") return { pages, ocr: 0 };
  const want = pages.map((t, i) => (mode === "always" || !t.trim() ? i + 1 : 0)).filter(Boolean);
  if (!want.length) return { pages, ocr: 0 };
  try {
    const r = await ocrPdf(buf, want, o);
    const out = pages.map((t, i) => { const got = r.pages[i]; return got === undefined ? t : got; });
    return { pages: out, ocr: r.reconocidas, ...(r.aviso ? { aviso: r.aviso } : {}) };
  } catch (e) {
    if (mode === "always") throw e;
    o.log?.(`[ocr] ${msg(e)}`);
    return { pages, ocr: 0, aviso: `parece escaneado y no pude aplicar OCR (${msg(e).split("\n")[0]})` };
  }
}
