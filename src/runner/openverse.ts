/**
 * OPENVERSE — buscar sonidos y música con licencia abierta, descargarlos con su crédito y juntar los créditos de un video.
 * API pública (documentada en https://api.openverse.org/v1/ ; esquema en /v1/schema/): GET /v1/audio/ con q, category, license, license_type…;
 * el token de acceso (opcional, sube el límite de uso) sale de POST /v1/auth_tokens/token/ con client_id y client_secret.
 *
 * Este archivo no depende de VS Code. Las credenciales llegan como dato (las guarda SecretStorage vía «Cuentas»); el token se pide y se renueva
 * aquí, vive solo en memoria y NUNCA se escribe en una plantilla, un registro ni un mensaje de error (todo texto que sale pasa por `limpiar`).
 * El User-Agent es genérico: no lleva datos de la persona.
 */
import * as fs from "node:fs";
import * as path from "node:path";

export const OPENVERSE_BASE = "https://api.openverse.org";
export const OPENVERSE_UA = "Pradera-VSCode-Extension";
export const OV_MAX_BYTES = 25 * 1024 * 1024;
export const OV_TIMEOUT_MS = 60_000;
export const OV_LIMIT_ANON = 20, OV_LIMIT_CUENTA = 50;
export const OV_AUDIO_EXT = [".mp3", ".wav", ".ogg", ".oga", ".opus", ".flac", ".m4a", ".aac", ".webm"] as const;

/** Errores de Pradera ya redactados para la persona (no se envuelven como fallos de red). */
export class OvError extends Error {}
export interface OvCfg { base?: string; clientId?: string; clientSecret?: string; timeoutMs?: number; maxBytes?: number }
export type TipoSonido = "efecto" | "musica";
export type LicenciaPedida = "comercial" | "cc0" | "cualquiera";
export interface SonidoFila { id: string; titulo: string; autor: string; licencia: string; version: string; url_licencia: string; atribucion: string; duracion: number | null; fuente: string; pagina: string; url: string; formato: string }
export interface Credito {
  titulo: string; autor: string | null; url_autor: string | null; licencia: string | null; licencia_nombre: string | null; version: string | null; url_licencia: string | null;
  pagina: string | null; fuente: string | null; atribucion: string; id: string | null; url_origen: string; archivo: string; descargado: string; obligacion: string; desconocida?: boolean;
}

/** Qué pide cada licencia, en lenguaje llano. */
export const LICENCIAS: Record<string, { nombre: string; obliga: "nada" | "credito" | "nc" | "nd"; texto: string }> = {
  cc0: { nombre: "CC0 (dominio público)", obliga: "nada", texto: "No pide nada." },
  pdm: { nombre: "Dominio público (PDM)", obliga: "nada", texto: "No pide nada." },
  by: { nombre: "CC BY", obliga: "credito", texto: "Hay que dar crédito al autor." },
  "by-sa": { nombre: "CC BY-SA", obliga: "credito", texto: "Hay que dar crédito y compartir lo derivado con la misma licencia." },
  "sampling+": { nombre: "Sampling+", obliga: "credito", texto: "Hay que dar crédito; no sirve para publicidad del producto." },
  "by-nc": { nombre: "CC BY-NC", obliga: "nc", texto: "Solo uso NO comercial: no sirve en videos de negocio ni promocionales." },
  "by-nc-sa": { nombre: "CC BY-NC-SA", obliga: "nc", texto: "Solo uso NO comercial: no sirve en videos de negocio ni promocionales." },
  "nc-sampling+": { nombre: "NC-Sampling+", obliga: "nc", texto: "Solo uso NO comercial." },
  "by-nd": { nombre: "CC BY-ND", obliga: "nd", texto: "Sin derivadas: no se puede recortar ni mezclar, y un video lo hace." },
  "by-nc-nd": { nombre: "CC BY-NC-ND", obliga: "nd", texto: "Sin derivadas y no comercial: no sirve para un video." },
};
export const esND = (lic: string) => /(^|-)nd($|-)/i.test(lic);
export const nombreLicencia = (lic: string, version?: string) => (LICENCIAS[lic]?.nombre ?? lic.toUpperCase()) + (version && !/^(cc0|pdm)$/.test(lic) ? ` ${version}` : "");

/** Tapa credenciales y tokens en un texto que va a salir. */
export function limpiar(s: string, secretos: Array<string | undefined> = []): string {
  let t = String(s ?? "");
  for (const x of secretos) if (x && x.length >= 4) t = t.split(x).join("«llave»");
  return t.replace(/(bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, "$1«llave»").replace(/("?(?:access_token|client_secret|client_id)"?\s*[:=]\s*"?)[^\s",;&]+/gi, "$1«llave»");
}

/** https siempre; http solo hacia este mismo equipo (pruebas con un servidor local). */
export function baseSegura(base?: string): string {
  const b = (base || OPENVERSE_BASE).trim().replace(/\/+$/, "");
  let u: URL;
  try { u = new URL(b); } catch { throw new OvError(`La dirección de Openverse «${b}» no es válida.`); }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) throw new OvError("La dirección de Openverse debe empezar con https://.");
  return b;
}

const hostPrivado = (h: string) => /^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i.test(h) || /^\[?::1\]?$/.test(h) || /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^169\.254\./.test(h) || /^0\./.test(h) || /^\[?f[cd][0-9a-f]{2}:/i.test(h);

/** Mensaje en español para un error HTTP de Openverse. */
export function mensajeHttp(status: number, cuerpo: string, retryAfter?: string | null, conCuenta = false, secretos: Array<string | undefined> = []): string {
  let detalle = "";
  try { const j = JSON.parse(cuerpo) as { detail?: unknown; message?: unknown; error_description?: unknown }; const d = j.detail ?? j.message ?? j.error_description; detalle = typeof d === "string" ? d : ""; } catch { detalle = cuerpo.slice(0, 120); }
  detalle = limpiar(detalle, secretos).replace(/\s+/g, " ").trim().slice(0, 160);
  const extra = detalle ? ` (${detalle})` : "";
  if (status === 429) {
    const seg = Number(retryAfter);
    const espera = Number.isFinite(seg) && seg > 0 ? `espera unos ${Math.ceil(seg)} segundos` : "espera unos minutos";
    return `Openverse está limitando las búsquedas (429): ${espera} y vuelve a intentar.${conCuenta ? "" : " Con una cuenta de Openverse (Tools y MCP → Cuentas → «Openverse», es gratis) el límite sube."}${extra}`;
  }
  if (status === 401) return conCuenta ? `Openverse rechazó las credenciales de la cuenta (401): revisa el id y el secreto en Tools y MCP → Cuentas → «Openverse».${extra}` : `Openverse pidió una cuenta para esa solicitud (401): baja la cantidad de resultados o crea una cuenta «Openverse».${extra}`;
  if (status === 400 || status === 422) return `Openverse no aceptó la búsqueda (${status}).${extra || " Revisa el texto y los filtros."}`;
  if (status === 404) return `Openverse no encontró ese sonido (404): puede haber sido retirado.${extra}`;
  if (status >= 500) return `Openverse tuvo un problema de su lado (${status}): intenta de nuevo en unos minutos.${extra}`;
  return `Openverse respondió ${status}.${extra}`;
}

// ---------------------------------------------------------------- token (solo en memoria)
const tokens = new Map<string, { token: string; exp: number }>();
const conCuenta = (cfg: OvCfg) => !!(cfg.clientId?.trim() && cfg.clientSecret?.trim());
const secretosDe = (cfg: OvCfg) => [cfg.clientId, cfg.clientSecret, ...[...tokens.values()].map(t => t.token)];
export const olvidarTokens = () => tokens.clear();

async function conTope<T>(cfg: OvCfg, que: string, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), cfg.timeoutMs ?? OV_TIMEOUT_MS);
  try { return await fn(ctl.signal); }
  catch (e) {
    if ((e as Error).name === "AbortError") throw new OvError(`Openverse no respondió a tiempo al ${que}.`);
    if (e instanceof OvError) throw e;
    throw new OvError(`No pude conectar con Openverse para ${que}: ${limpiar((e as Error).message, secretosDe(cfg))}`);
  } finally { clearTimeout(timer); }
}

/** Token de acceso de la cuenta (cliente → token); se renueva solo cuando está por vencer. */
async function obtenerToken(cfg: OvCfg, base: string, forzar = false): Promise<string | undefined> {
  if (!conCuenta(cfg)) return undefined;
  const k = `${base}|${cfg.clientId}`, hit = tokens.get(k);
  if (!forzar && hit && hit.exp - 60_000 > Date.now()) return hit.token;
  const body = new URLSearchParams({ grant_type: "client_credentials", client_id: cfg.clientId!.trim(), client_secret: cfg.clientSecret!.trim() });
  const j = await conTope(cfg, "pedir el acceso", async signal => {
    const res = await fetch(`${base}/v1/auth_tokens/token/`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": OPENVERSE_UA, accept: "application/json" }, body, signal });
    const txt = await res.text().catch(() => "");
    if (!res.ok) throw new OvError(mensajeHttp(res.status === 400 ? 401 : res.status, txt, res.headers.get("retry-after"), true, secretosDe(cfg)));
    try { return JSON.parse(txt) as { access_token?: string; expires_in?: number }; } catch { throw new OvError("Openverse devolvió un acceso que no pude leer."); }
  });
  if (!j.access_token) throw new OvError("Openverse no entregó un token de acceso: revisa las credenciales de la cuenta.");
  tokens.set(k, { token: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000 });
  return j.access_token;
}

async function getJson(cfg: OvCfg, ruta: string, params: URLSearchParams | undefined, que: string, reintento = true): Promise<unknown> {
  const base = baseSegura(cfg.base), token = await obtenerToken(cfg, base);
  const url = `${base}${ruta}${params ? "?" + params.toString() : ""}`;
  const r = await conTope(cfg, que, async signal => {
    const headers: Record<string, string> = { "user-agent": OPENVERSE_UA, accept: "application/json" };
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await fetch(url, { headers, signal });
    return { status: res.status, retry: res.headers.get("retry-after"), txt: await res.text().catch(() => "") };
  });
  if (r.status === 401 && token && reintento) { await obtenerToken(cfg, base, true); return getJson(cfg, ruta, params, que, false); }
  if (r.status < 200 || r.status >= 300) throw new OvError(mensajeHttp(r.status, r.txt, r.retry, !!token, secretosDe(cfg)));
  try { return JSON.parse(r.txt); } catch { throw new OvError("Openverse devolvió una respuesta que no pude leer."); }
}

// ---------------------------------------------------------------- buscar
interface Api { id?: string; title?: string; creator?: string; creator_url?: string; license?: string; license_version?: string; license_url?: string; attribution?: string; duration?: number | null; source?: string; provider?: string; foreign_landing_url?: string; url?: string; filetype?: string; category?: string | null }
const cache = new Map<string, { t: number; filas: SonidoFila[] }>();
const CACHE_MS = 60_000;

const fila = (a: Api): SonidoFila => {
  const lic = String(a.license ?? "").toLowerCase(), ver = String(a.license_version ?? "");
  return {
    id: String(a.id ?? ""), titulo: String(a.title ?? "").trim() || "(sin título)", autor: String(a.creator ?? "").trim() || "(autor desconocido)", licencia: lic, version: ver,
    url_licencia: String(a.license_url ?? ""), atribucion: String(a.attribution ?? "").trim() || textoAtribucion(a.title, a.creator, lic, ver, a.license_url, a.foreign_landing_url),
    duracion: typeof a.duration === "number" ? Math.round(a.duration) / 1000 : null, fuente: String(a.source ?? a.provider ?? ""), pagina: String(a.foreign_landing_url ?? ""), url: String(a.url ?? ""), formato: String(a.filetype ?? ""),
  };
};
function textoAtribucion(titulo: unknown, autor: unknown, lic: string, ver: string, urlLic: unknown, pagina: unknown): string {
  return `«${String(titulo ?? "Sin título")}»${autor ? ` de ${String(autor)}` : ""} — ${nombreLicencia(lic, ver)}${urlLic ? ` (${String(urlLic)})` : ""}${pagina ? `. Fuente: ${String(pagina)}` : ""}`;
}

export interface BuscarOpts { q: string; tipo?: TipoSonido | ""; licencia?: LicenciaPedida | ""; duracionMax?: number; limit?: number }
/** Parámetros que se mandan a la API (los expone para poder probarlos). */
export function parametrosBusqueda(o: BuscarOpts, cuenta: boolean): URLSearchParams {
  const q = String(o.q ?? "").trim();
  if (!q) throw new OvError("Falta qué sonido buscar (por ejemplo «whoosh» o «piano suave»).");
  if (q.length > 200) throw new OvError("La búsqueda es demasiado larga (máximo 200 caracteres).");
  if (o.tipo && o.tipo !== "efecto" && o.tipo !== "musica") throw new OvError(`Tipo de sonido desconocido «${String(o.tipo)}» (efecto o musica).`);
  const lic = (o.licencia || "comercial") as string;
  if (!["comercial", "cc0", "cualquiera"].includes(lic)) throw new OvError(`Licencia desconocida «${lic}» (comercial, cc0 o cualquiera).`);
  const limit = clampLimit(o.limit, cuenta), p = new URLSearchParams();
  p.set("q", q);
  if (o.tipo) p.set("category", o.tipo === "efecto" ? "sound_effect" : "music");
  if (lic === "cc0") p.set("license", "cc0,pdm"); else p.set("license_type", lic === "comercial" ? "commercial" : "all");
  p.set("page_size", String(cuenta ? Math.min(OV_LIMIT_CUENTA, limit * 2 + 5) : OV_LIMIT_ANON));   // se piden de más: las «sin derivadas» se descartan aquí
  return p;
}
const clampLimit = (v: unknown, cuenta: boolean) => { const n = Math.floor(Number(v)); const max = cuenta ? OV_LIMIT_CUENTA : OV_LIMIT_ANON; return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : Math.min(10, max); };

export async function buscarSonidos(cfg: OvCfg, o: BuscarOpts): Promise<SonidoFila[]> {
  const cuenta = conCuenta(cfg), params = parametrosBusqueda(o, cuenta), limit = clampLimit(o.limit, cuenta);
  const dmax = o.duracionMax === undefined || o.duracionMax === null || (o.duracionMax as unknown) === "" ? undefined : Number(o.duracionMax);
  if (dmax !== undefined && !(dmax > 0)) throw new OvError("La duración máxima debe ser un número de segundos mayor que 0.");
  const key = JSON.stringify([baseSegura(cfg.base), params.toString(), cuenta, dmax, limit]), hit = cache.get(key);
  if (hit && Date.now() - hit.t < CACHE_MS) return hit.filas.map(f => ({ ...f }));
  const j = await getJson(cfg, "/v1/audio/", params, "buscar") as { results?: Api[] };
  const lic = (o.licencia || "comercial");
  let filas = (j.results ?? []).map(fila).filter(f => f.id && f.url && !esND(f.licencia));   // el video recorta y mezcla: nunca «sin derivadas»
  if (lic === "cc0") filas = filas.filter(f => f.licencia === "cc0" || f.licencia === "pdm");
  if (dmax !== undefined) filas = filas.filter(f => f.duracion === null || f.duracion <= dmax);
  filas = filas.slice(0, limit);
  if (cache.size > 50) cache.delete(cache.keys().next().value as string);
  cache.set(key, { t: Date.now(), filas });
  return filas.map(f => ({ ...f }));
}
export const vaciarCache = () => cache.clear();

// ---------------------------------------------------------------- descargar
/** ¿Los primeros bytes son de un audio conocido? Devuelve la extensión o null. */
export function extensionDeAudio(b: Buffer): string | null {
  if (b.length < 12) return null;
  const s4 = b.subarray(0, 4).toString("latin1");
  if (s4 === "RIFF" && b.subarray(8, 12).toString("latin1") === "WAVE") return ".wav";
  if (s4 === "OggS") return b.subarray(28, 36).toString("latin1").includes("Opus") ? ".opus" : ".ogg";
  if (s4 === "fLaC") return ".flac";
  if (b.subarray(0, 3).toString("latin1") === "ID3") return ".mp3";
  if (b.subarray(4, 8).toString("latin1") === "ftyp") return ".m4a";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return ".webm";
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return (b[1] & 0x06) === 0 ? ".aac" : ".mp3";
  return null;
}
const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "sonido";

export interface DescargaOpts { id?: string; url?: string; path: string; expand?: (p: string) => string }
export interface Descarga { archivo: string; credito: Credito; bytes: number }

async function bajar(cfg: OvCfg, url: string, hostOrigen: string, hostBase: string): Promise<Buffer> {
  const max = cfg.maxBytes ?? OV_MAX_BYTES;
  return conTope(cfg, "descargar el sonido", async signal => {
    let actual = new URL(url);
    for (let salto = 0; salto < 4; salto++) {
      const h = actual.hostname.toLowerCase();
      if (hostPrivado(h) && h !== hostBase) throw new OvError("La dirección del sonido apunta a una red interna: no la descargo.");
      if (actual.protocol !== "https:" && !(actual.protocol === "http:" && h === hostBase)) throw new OvError("El sonido está en una dirección que no es https: no la descargo.");
      const res = await fetch(actual, { redirect: "manual", headers: { "user-agent": OPENVERSE_UA, accept: "audio/*,*/*;q=0.5" }, signal });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        const dest = new URL(res.headers.get("location")!, actual);
        await res.body?.cancel().catch(() => undefined);
        if (dest.hostname.toLowerCase() !== hostOrigen) throw new OvError(`El servidor del sonido lo redirige a otro sitio (${dest.hostname}): no lo sigo, por seguridad.`);
        actual = dest; continue;
      }
      if (!res.ok) { await res.body?.cancel().catch(() => undefined); throw new OvError(`No pude descargar el sonido: el servidor respondió ${res.status}.`); }
      const tipo = res.headers.get("content-type") ?? "";
      if (/^(text|application\/json|application\/xml|image|video\/mp4)/i.test(tipo) && !/audio/i.test(tipo)) { await res.body?.cancel().catch(() => undefined); throw new OvError(`Eso no es un audio (el servidor dice «${tipo.split(";")[0]}»): no lo guardo.`); }
      const largo = Number(res.headers.get("content-length"));
      if (Number.isFinite(largo) && largo > max) { await res.body?.cancel().catch(() => undefined); throw new OvError(`El sonido pesa ${Math.round(largo / 1048576)} MB y el máximo es ${Math.round(max / 1048576)} MB: no lo descargo.`); }
      const trozos: Buffer[] = []; let n = 0;
      const reader = res.body?.getReader();
      if (!reader) throw new OvError("El servidor no entregó datos.");
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        n += value.length;
        if (n > max) { await reader.cancel().catch(() => undefined); throw new OvError(`El sonido supera el máximo de ${Math.round(max / 1048576)} MB: lo corté y no lo guardo.`); }
        trozos.push(Buffer.from(value));
      }
      return Buffer.concat(trozos);
    }
    throw new OvError("El servidor del sonido redirigió demasiadas veces.");
  });
}

export async function descargarSonido(cfg: OvCfg, o: DescargaOpts): Promise<Descarga> {
  const id = String(o.id ?? "").trim(), urlDirecta = String(o.url ?? "").trim();
  if (!id && !urlDirecta) throw new OvError("Falta el sonido a descargar: pon su «id» (de la búsqueda) o su dirección «url».");
  if (!String(o.path ?? "").trim()) throw new OvError("Falta la carpeta donde guardar el sonido.");
  const base = baseSegura(cfg.base), hostBase = new URL(base).hostname.toLowerCase();
  let meta: SonidoFila | undefined, url = urlDirecta;
  if (id) {
    if (!/^[0-9a-zA-Z-]{8,64}$/.test(id)) throw new OvError("Ese id de Openverse no es válido (se ve como 1b2c3d4e-…).");
    meta = fila(await getJson(cfg, `/v1/audio/${encodeURIComponent(id)}/`, undefined, "pedir los datos del sonido") as Api);
    if (esND(meta.licencia)) throw new OvError(`«${meta.titulo}» tiene licencia ${nombreLicencia(meta.licencia, meta.version)} (sin derivadas): un video recorta y mezcla, así que no se descarga. Elige otro.`);
    url = meta.url;
  }
  let u: URL; try { u = new URL(url); } catch { throw new OvError("La dirección del sonido no es válida."); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new OvError("La dirección del sonido debe ser http o https.");
  const bytes = await bajar(cfg, u.href, u.hostname.toLowerCase(), hostBase);
  const ext = extensionDeAudio(bytes);
  if (!ext) throw new OvError("Lo que descargué no es un audio que Pradera reconozca (mp3, wav, ogg, flac, m4a…): no lo guardo.");
  const raw = o.expand ? o.expand(o.path) : o.path, comoArchivo = (OV_AUDIO_EXT as readonly string[]).includes(path.extname(raw).toLowerCase());
  const nombre = meta ? `${slug(meta.titulo)}-${meta.id.slice(0, 8)}` : slug(path.basename(u.pathname, path.extname(u.pathname)) || "sonido");
  const archivo = comoArchivo ? raw : path.join(raw, nombre + ext), carpeta = path.dirname(archivo);
  await fs.promises.mkdir(carpeta, { recursive: true });
  const tmp = archivo + ".part"; await fs.promises.writeFile(tmp, bytes); await fs.promises.rename(tmp, archivo);
  const lic = meta?.licencia ?? null, cr: Credito = {
    titulo: meta?.titulo ?? (path.basename(archivo, path.extname(archivo))), autor: meta?.autor ?? null, url_autor: null, licencia: lic, licencia_nombre: lic ? nombreLicencia(lic, meta?.version) : null, version: meta?.version ?? null,
    url_licencia: meta?.url_licencia ?? null, pagina: meta?.pagina ?? null, fuente: meta?.fuente ?? null,
    atribucion: meta?.atribucion ?? "Origen desconocido: descargado por dirección, sin datos de licencia. Averigua la licencia antes de publicar.",
    id: meta?.id ?? null, url_origen: u.href, archivo: path.basename(archivo), descargado: new Date().toISOString(), obligacion: lic ? (LICENCIAS[lic]?.texto ?? "Revisa la licencia.") : "Sin datos de licencia: revísala antes de publicar.", ...(meta ? {} : { desconocida: true }),
  };
  await fs.promises.writeFile(rutaCredito(archivo), JSON.stringify(cr, null, 2) + "\n", "utf8");
  return { archivo, credito: cr, bytes: bytes.length };
}
export const rutaCredito = (archivo: string) => path.join(path.dirname(archivo), path.basename(archivo, path.extname(archivo)) + ".credito.json");

// ---------------------------------------------------------------- créditos
export interface ResultadoCreditos { texto: string; creditos: Credito[]; sinCredito: string[]; avisos: string[]; aviso?: string; obligatorios: number }
export async function juntarCreditos(o: { carpeta?: string; archivos?: string[]; expand?: (p: string) => string }): Promise<ResultadoCreditos> {
  const ex = o.expand ?? ((p: string) => p), rutasCredito = new Set<string>(), sinCredito: string[] = [];
  const esCredito = (f: string) => /\.credito\.json$/i.test(f), esAudio = (f: string) => (OV_AUDIO_EXT as readonly string[]).includes(path.extname(f).toLowerCase());
  if (o.carpeta?.trim()) {
    const dir = ex(o.carpeta.trim()); let nombres: string[];
    try { nombres = await fs.promises.readdir(dir); } catch { throw new OvError(`No existe la carpeta de sonidos: ${dir}`); }
    for (const n of nombres) { if (esCredito(n)) rutasCredito.add(path.join(dir, n)); }
    for (const n of nombres.filter(esAudio)) if (!fs.existsSync(rutaCredito(path.join(dir, n)))) sinCredito.push(n);
  }
  const lista = (o.archivos ?? []).map(x => String(x).trim()).filter(Boolean);
  for (const a of lista) {
    const f = ex(a);
    if (esCredito(f)) { rutasCredito.add(f); continue; }
    const c = rutaCredito(f);
    if (fs.existsSync(c)) rutasCredito.add(c); else sinCredito.push(path.basename(f));
  }
  if (!o.carpeta?.trim() && !lista.length) throw new OvError("Falta la carpeta de sonidos («carpeta») o la lista de archivos usados («archivos»).");
  const creditos: Credito[] = [], vistos = new Set<string>(), avisos: string[] = [];
  for (const r of [...rutasCredito].sort()) {
    let c: Credito; try { c = JSON.parse(await fs.promises.readFile(r, "utf8")) as Credito; } catch { avisos.push(`No pude leer el crédito ${path.basename(r)}: revisa que sea un archivo de crédito de Pradera.`); continue; }
    const k = c.id || c.archivo || r; if (vistos.has(k)) continue; vistos.add(k); creditos.push(c);
  }
  const lineas: string[] = [];
  for (const c of creditos) {
    const lic = c.licencia ?? "", cat = LICENCIAS[lic]?.obliga;
    if (cat === "nc") avisos.push(`«${c.titulo}» tiene licencia ${c.licencia_nombre}: es solo para uso NO comercial. No la uses en un video comercial ni promocional.`);
    else if (cat === "nd") avisos.push(`«${c.titulo}» tiene licencia ${c.licencia_nombre}: no permite derivadas, y un video recorta y mezcla. No la uses.`);
    else if (!cat && lic) avisos.push(`«${c.titulo}» tiene una licencia que Pradera no conoce (${lic}): revísala antes de publicar.`);
    if (c.desconocida || !lic) { avisos.push(`«${c.titulo}» no tiene datos de licencia (se bajó por dirección): averigua de quién es antes de publicar.`); continue; }
    if (cat === "nada") continue;
    lineas.push(`• ${c.atribucion}`);
  }
  for (const s of sinCredito) avisos.push(`No hay crédito guardado para «${s}»: si lo bajaste con Pradera falta su .credito.json; si es tuyo o lo generaste tú, ignora este aviso; si no, averigua su licencia antes de publicar.`);
  const texto = lineas.length ? `Música y sonidos:\n${lineas.join("\n")}` : "";
  return { texto, creditos, sinCredito, avisos, ...(avisos.length ? { aviso: avisos.join(" ") } : {}), obligatorios: lineas.length };
}

// ---------------------------------------------------------------- probar la cuenta
/** Pide un token con las credenciales de la cuenta (inocuo: no busca ni descarga). Devuelve un texto para la persona. */
export async function probarCuenta(cfg: OvCfg): Promise<string> {
  if (!conCuenta(cfg)) throw new OvError("A la cuenta le falta el id o el secreto del cliente.");
  await obtenerToken(cfg, baseSegura(cfg.base), true);
  return "Conectada: Openverse entregó un acceso. Las búsquedas con esta cuenta tienen el límite de uso más alto.";
}
