import * as fs from "node:fs";
import * as path from "node:path";

/**
 * LinkedIn por la API oficial (Microsoft Learn → LinkedIn → Community Management → Videos API, Posts API y versionado).
 * Sin `vscode`: se prueba contra un servidor local que imita la API (la base se inyecta); nunca contra LinkedIn real.
 *
 * Video, en 5 pasos:
 *   1. POST {base}/rest/videos?action=initializeUpload  {initializeUploadRequest:{owner, fileSizeBytes, uploadCaptions, uploadThumbnail}}
 *        → {value:{video, uploadToken, uploadInstructions:[{firstByte,lastByte,uploadUrl}], captionsUploadUrl?}}
 *   2. PUT a cada uploadUrl con SU trozo (≤ 4 MB, application/octet-stream, sin token): el ETag de la respuesta es el id de la parte.
 *   3. (opcional) subtítulos .srt a captionsUploadUrl (multipart: metadata + file).
 *   4. POST {base}/rest/videos?action=finalizeUpload  {finalizeUploadRequest:{video, uploadToken, uploadedPartIds:[ETags en orden]}}
 *   5. GET {base}/rest/videos/{urn} hasta status AVAILABLE · POST {base}/rest/posts con content.media.id = urn del video.
 * Cabeceras de todas las llamadas a /rest: Authorization Bearer, Linkedin-Version (AAAAMM) y X-Restli-Protocol-Version 2.0.0.
 */
export const LI_BASE = "https://api.linkedin.com";
export const LI_LIMITS = { minBytes: 75 * 1024, maxBytes: 500 * 1024 * 1024, text: 3000, part: 4_194_304, minMs: 3_000, maxMin: 30 };

/** LinkedIn versiona su API por mes (AAAAMM) y retira las versiones viejas: por defecto se usa la del mes anterior. */
export function linkedinHeaders(token: string, version?: string, now = new Date()): Record<string, string> {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const v = version && /^\d{6}$/.test(version) ? version : `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  return { authorization: `Bearer ${token}`, "content-type": "application/json", "linkedin-version": v, "x-restli-protocol-version": "2.0.0" };
}
/** Cuerpo de una publicación pública en el feed (texto, y una imagen o video ya subidos si hay). LinkedIn admite hasta 3.000 caracteres. */
export function buildLinkedInPost(author: string, text: string, mediaUrn?: string | readonly string[], title?: string) {
  return {
    author, commentary: text.slice(0, LI_LIMITS.text), visibility: "PUBLIC", lifecycleState: "PUBLISHED", isReshareDisabledByAuthor: false,
    distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
    ...(typeof mediaUrn === "string" ? { content: { media: { ...(title ? { title: title.slice(0, 200) } : {}), id: mediaUrn } } }
      : mediaUrn?.length ? { content: { multiImage: { images: mediaUrn.map(id => ({ id })) } } } : {}),
  };
}

export const AUTOR_OK = /^urn:li:(person|organization):[A-Za-z0-9_-]+$/;

export interface LinkedInVideoOpts {
  token: string; author: string; version?: string; text: string; video: string; title?: string;
  base?: string; log?: (l: string) => void;
  /** Solo pruebas: límites y esperas más cortos. */
  maxBytes?: number; minBytes?: number; pollMs?: number; maxWaitMs?: number; retryMs?: number; partTimeoutMs?: number;
}
export interface LinkedInPostResult { id: string; url?: string; video?: string; mensaje: string; subtitulos?: boolean }

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
/** Quita el token de cualquier texto que vaya a un error o a un registro. */
export const scrub = (s: string, token?: string) => (token ? s.split(token).join("«token»") : s).replace(/Bearer\s+[\w.~+/=-]{12,}/gi, "Bearer «token»");
const brief = (s: string, n = 260) => s.replace(/\s+/g, " ").slice(0, n);

/** Un error de la API de LinkedIn, dicho en español con lo que hay que hacer. Nunca incluye el token. */
export function liError(paso: string, status: number, body: string, token?: string, version?: string): Error {
  let code = "", msg = "";
  try { const j = JSON.parse(body) as { code?: string; message?: string }; code = String(j.code ?? ""); msg = String(j.message ?? ""); } catch { msg = body; }
  const det = brief(scrub(msg, token), 200);
  const cab = `LinkedIn no aceptó «${paso}» (${status}${code ? " " + code : ""})`;
  if (status === 401) return new Error(`${cab}: el token venció, se revocó o no es válido. Genera un token nuevo en tu app de LinkedIn y guárdalo en Tools y MCP → Canales de aviso → LinkedIn → Token.`);
  if (status === 403) return new Error(`${cab}: el token no tiene permiso para esto. Para publicar como persona necesita w_member_social (producto «Share on LinkedIn» de tu app); como página, w_organization_social y que seas administrador de esa página; y el autor (URN) debe ser el dueño del token.${det ? " Detalle: " + det : ""}`);
  if (status === 426 || code === "NONEXISTENT_VERSION") return new Error(`${cab}: LinkedIn retiró o no conoce la versión de API ${version ?? ""}. Pon una versión vigente (AAAAMM, p. ej. la de este mes o la anterior) en Canales de aviso → LinkedIn → Versión de la API.`);
  if (code === "VERSION_MISSING") return new Error(`${cab}: falta la versión de la API. Escribe una (AAAAMM) en la configuración del canal.`);
  if (status === 429) return new Error(`${cab}: LinkedIn pide ir más lento (demasiadas peticiones). Espera unos minutos y vuelve a ejecutar.`);
  if (status === 400 && /EXPIRED_UPLOAD_URL/.test(code + msg)) return new Error(`${cab}: el enlace de subida venció. Vuelve a ejecutar para empezar la subida de nuevo.`);
  if (status === 400 && /INVALID_URN|INVALID_VIDEO|owner|author/i.test(code + msg)) return new Error(`${cab}: el autor (URN) no es válido o no corresponde a este token. Debe verse como urn:li:person:XXXX o urn:li:organization:1234.${det ? " Detalle: " + det : ""}`);
  if (status === 400 || status === 422) return new Error(`${cab}: LinkedIn rechazó los datos. Si es el video: debe ser MP4, de 3 segundos a 30 minutos y de 75 KB a 500 MB.${det ? " Detalle: " + det : ""}`);
  if (status >= 500) return new Error(`${cab}: LinkedIn tuvo un problema de su lado. Vuelve a intentar en unos minutos.${det ? " Detalle: " + det : ""}`);
  return new Error(`${cab}.${det ? " " + det : ""}`);
}

/** Revisión previa SIN red: el archivo existe, es MP4 y está dentro de los límites; el texto cabe. Devuelve el tamaño. */
export function validateLinkedInVideo(file: string, text: string, o: { maxBytes?: number; minBytes?: number } = {}): number {
  if (text.length > LI_LIMITS.text) throw new Error(`El texto de la publicación tiene ${text.length} caracteres y LinkedIn admite hasta ${LI_LIMITS.text}. Acórtalo.`);
  if (!file) throw new Error("Falta el video (ruta a un archivo MP4).");
  if (path.extname(file).toLowerCase() !== ".mp4") throw new Error(`LinkedIn solo admite video MP4 por la API y «${path.basename(file)}» no lo es. Conviértelo a .mp4 (la tarjeta Video de Pradera ya entrega MP4).`);
  let st: fs.Stats;
  try { st = fs.statSync(file); } catch { throw new Error(`No existe el video a publicar: ${file}`); }
  if (!st.isFile()) throw new Error(`La ruta del video no es un archivo: ${file}`);
  const max = o.maxBytes ?? LI_LIMITS.maxBytes, min = o.minBytes ?? LI_LIMITS.minBytes;
  if (st.size > max) throw new Error(`El video pesa ${(st.size / 1048576).toFixed(0)} MB y LinkedIn admite hasta ${(max / 1048576).toFixed(0)} MB. Comprímelo o acórtalo.`);
  if (st.size < min) throw new Error(`El video pesa solo ${(st.size / 1024).toFixed(0)} KB y LinkedIn pide al menos ${(min / 1024).toFixed(0)} KB (¿se generó vacío o cortado?).`);
  return st.size;
}

/** ¿Esta dirección de subida es de LinkedIn (o es la base inyectada en pruebas)? El token NUNCA viaja a las subidas, pero igual no subimos el video a cualquier sitio. */
function subidaOk(u: string, base: string): boolean {
  try {
    const x = new URL(u), b = new URL(base);
    if (x.origin === b.origin) return true;
    return x.protocol === "https:" && /(^|\.)(linkedin\.com|licdn\.com)$/i.test(x.hostname);
  } catch { return false; }
}

interface Ctx { token: string; headers: Record<string, string>; base: string; version?: string; log: (l: string) => void; o: LinkedInVideoOpts }

async function api(c: Ctx, paso: string, p: string, init: { method?: string; body?: unknown } = {}): Promise<{ status: number; json: Record<string, unknown>; headers: Headers }> {
  let res: Response;
  try {
    res = await fetch(c.base + p, { method: init.method ?? "GET", headers: c.headers, ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}), signal: AbortSignal.timeout(60_000) });
  } catch (e) { throw new Error(`No pude hablar con LinkedIn en «${paso}»: ${brief(scrub(String((e as Error).message), c.token), 160)}. Revisa tu conexión a internet.`); }
  const text = await res.text();
  if (!res.ok) throw liError(paso, res.status, text, c.token, c.headers["linkedin-version"]);
  let json: Record<string, unknown> = {};
  try { json = text ? JSON.parse(text) as Record<string, unknown> : {}; } catch { /* sin cuerpo */ }
  return { status: res.status, json, headers: res.headers };
}

/** Sube UN trozo leyendo solo esos bytes del archivo (nunca el video entero en memoria). 3 intentos con espera. Devuelve el ETag sin comillas. */
async function subirParte(c: Ctx, fd: fs.promises.FileHandle, size: number, i: number, n: number, ins: { firstByte: number; lastByte: number; uploadUrl: string }): Promise<string> {
  const first = Number(ins.firstByte), last = Math.min(Number(ins.lastByte), size - 1), len = last - first + 1;
  if (!(len > 0) || len > LI_LIMITS.part) throw new Error(`LinkedIn indicó un trozo de video inválido (bytes ${ins.firstByte}-${ins.lastByte}). Vuelve a intentar.`);
  if (!subidaOk(ins.uploadUrl, c.base)) throw new Error("LinkedIn devolvió una dirección de subida que no es suya; no subo el video ahí.");
  const buf = Buffer.alloc(len);
  const { bytesRead } = await fd.read(buf, 0, len, first);
  const body = new Uint8Array(buf.buffer, buf.byteOffset, bytesRead);
  let ultimo = "";
  for (let t = 1; t <= 3; t++) {
    try {
      const res = await fetch(ins.uploadUrl, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body, signal: AbortSignal.timeout(c.o.partTimeoutMs ?? 180_000) });
      if (res.ok) {
        const et = (res.headers.get("etag") ?? "").replace(/^W\//, "").replace(/^"|"$/g, "");
        if (!et) throw new Error("la respuesta no trajo ETag");
        return et;
      }
      ultimo = `respondió ${res.status}`;
      if (![408, 429].includes(res.status) && res.status < 500) throw liError(`subir la parte ${i} de ${n}`, res.status, await res.text().catch(() => ""), c.token, c.headers["linkedin-version"]);
    } catch (e) {
      if (/^LinkedIn no aceptó/.test((e as Error).message)) throw e;
      ultimo = brief(scrub(String((e as Error).message), c.token), 120);
    }
    if (t < 3) { c.log(`parte ${i}/${n}: intento ${t} falló (${ultimo}); reintento`); await wait((c.o.retryMs ?? 1500) * t); }
  }
  throw new Error(`No pude subir la parte ${i} de ${n} del video tras 3 intentos (${ultimo}). Revisa tu conexión y vuelve a ejecutar.`);
}

/** Sube el .srt (misma carpeta y nombre que el video). Falla en silencio: en un video del feed los subtítulos son opcionales. */
async function subirSubtitulos(c: Ctx, url: string, srt: string): Promise<boolean> {
  try {
    if (!subidaOk(url, c.base)) throw new Error("dirección no válida");
    const fd = new FormData();
    fd.append("metadata", JSON.stringify({ format: "SRT", formattedForEasyReader: true, largeText: true, source: "USER_PROVIDED", locale: { variant: "AMERICAN", country: "US", language: "EN" }, transcriptType: "CLOSED_CAPTION" }));
    fd.append("file", new Blob([fs.readFileSync(srt)], { type: "text/plain" }), path.basename(srt));
    const res = await fetch(url, { method: "POST", body: fd, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`respondió ${res.status}`);
    return true;
  } catch (e) { c.log(`los subtítulos no se pudieron subir (${brief(String((e as Error).message), 100)}); el video sigue sin ellos`); return false; }
}

/** Sube el video por partes, espera a que LinkedIn lo procese y lo publica. Devuelve el id del post y su enlace. */
export async function publishLinkedInVideo(o: LinkedInVideoOpts): Promise<LinkedInPostResult> {
  const text = String(o.text ?? "");
  if (!AUTOR_OK.test(String(o.author ?? ""))) throw new Error(`El autor de LinkedIn «${o.author ?? ""}» no está bien escrito. Debe ser urn:li:person:XXXX (tu perfil) o urn:li:organization:1234 (tu página).`);
  if (!o.token) throw new Error("Falta el token de LinkedIn: Tools y MCP → Canales de aviso → LinkedIn → Token.");
  const size = validateLinkedInVideo(o.video, text, o);
  const log = o.log ?? (() => undefined);
  const c: Ctx = { token: o.token, headers: linkedinHeaders(o.token, o.version), base: (o.base ?? LI_BASE).replace(/\/+$/, ""), log, o };
  const srt = o.video.replace(/\.mp4$/i, ".srt"), tieneSrt = fs.existsSync(srt) && fs.statSync(srt).isFile() && fs.statSync(srt).size > 0;

  log(`paso 1/5 · iniciar la subida (${(size / 1048576).toFixed(1)} MB${tieneSrt ? ", con subtítulos" : ""})`);
  const ini = await api(c, "iniciar la subida del video", "/rest/videos?action=initializeUpload", { method: "POST", body: { initializeUploadRequest: { owner: o.author, fileSizeBytes: size, uploadCaptions: tieneSrt, uploadThumbnail: false } } });
  const v = (ini.json.value ?? {}) as { video?: string; uploadToken?: string; uploadInstructions?: Array<{ firstByte: number; lastByte: number; uploadUrl: string }>; captionsUploadUrl?: string };
  if (!v.video || !Array.isArray(v.uploadInstructions) || !v.uploadInstructions.length) throw new Error("LinkedIn no devolvió instrucciones de subida para el video. Vuelve a intentar; si se repite, revisa que la versión de la API sea vigente.");

  const ids: string[] = [];
  const fd = await fs.promises.open(o.video, "r");
  try {
    const n = v.uploadInstructions.length;
    for (let i = 0; i < n; i++) { log(`paso 2/5 · subiendo la parte ${i + 1} de ${n}`); ids.push(await subirParte(c, fd, size, i + 1, n, v.uploadInstructions[i])); }
  } finally { await fd.close().catch(() => undefined); }

  let subtitulos = false;
  if (tieneSrt && v.captionsUploadUrl) { log("paso 3/5 · subiendo los subtítulos"); subtitulos = await subirSubtitulos(c, v.captionsUploadUrl, srt); }
  else if (tieneSrt) log("paso 3/5 · LinkedIn no ofreció subir subtítulos; sigo sin ellos");

  log("paso 4/5 · cerrar la subida");
  await api(c, "cerrar la subida del video", "/rest/videos?action=finalizeUpload", { method: "POST", body: { finalizeUploadRequest: { video: v.video, uploadToken: v.uploadToken ?? "", uploadedPartIds: ids } } });

  const every = o.pollMs ?? 5000, tope = o.maxWaitMs ?? 180_000, t0 = Date.now();
  log("paso 5/5 · esperando que LinkedIn procese el video");
  for (;;) {
    const st = await api(c, "consultar el estado del video", `/rest/videos/${encodeURIComponent(v.video)}`);
    const estado = String(st.json.status ?? "");
    if (estado === "AVAILABLE") break;
    if (estado === "PROCESSING_FAILED") throw new Error(`LinkedIn no pudo procesar el video${st.json.processingFailureReason ? ` (${brief(String(st.json.processingFailureReason), 120)})` : ""}. Revisa que sea MP4, de 3 segundos a 30 minutos y con audio y video válidos. No se publicó nada.`);
    if (Date.now() - t0 >= tope) throw new Error(`LinkedIn sigue procesando el video tras ${Math.round(tope / 60000 * 10) / 10} minutos (estado ${estado || "desconocido"}). El video quedó subido (${v.video}) pero no se publicó: vuelve a ejecutar en unos minutos.`);
    await wait(every);
  }

  const post = await api(c, "publicar el video", "/rest/posts", { method: "POST", body: buildLinkedInPost(o.author, text, v.video, o.title) }).catch(e => { throw new Error(`${(e as Error).message} El video ya quedó subido y procesado (${v.video}).`); });
  const id = post.headers.get("x-restli-id") ?? "";
  if (!id) throw new Error(`LinkedIn aceptó la publicación pero no devolvió su id. Revisa tu perfil: puede que ya esté publicada (video ${v.video}).`);
  return { id, url: `https://www.linkedin.com/feed/update/${id}/`, video: v.video, subtitulos, mensaje: `Video publicado en LinkedIn (${id})${subtitulos ? " con subtítulos" : ""}` };
}

export interface LinkedInProbe { ok: true; nombre?: string; cuenta?: string; version: string; avisos: string[] }
/** Comprueba el token y el autor SIN publicar: dos lecturas (GET /v2/userinfo y GET /rest/videos/<id inexistente>, que solo sirve para validar la versión de la API). */
export async function probeLinkedIn(o: { token: string; author?: string; version?: string; base?: string }): Promise<LinkedInProbe> {
  if (!o.token) throw new Error("Falta el token de LinkedIn: Tools y MCP → Canales de aviso → LinkedIn → Token.");
  if (!o.author || !AUTOR_OK.test(o.author)) throw new Error(`El autor «${o.author ?? ""}» no está bien escrito. Debe ser urn:li:person:XXXX o urn:li:organization:1234.`);
  const base = (o.base ?? LI_BASE).replace(/\/+$/, ""), h = linkedinHeaders(o.token, o.version), version = h["linkedin-version"], avisos: string[] = [];
  const get = async (p: string, hh: Record<string, string>) => {
    try { const r = await fetch(base + p, { headers: hh, signal: AbortSignal.timeout(30_000) }); return { status: r.status, text: await r.text() }; }
    catch (e) { throw new Error(`No pude hablar con LinkedIn: ${brief(scrub(String((e as Error).message), o.token), 140)}. Revisa tu conexión a internet.`); }
  };
  let nombre: string | undefined, sub: string | undefined;
  const ui = await get("/v2/userinfo", { authorization: h.authorization });
  if (ui.status === 401) throw liError("comprobar el token", 401, ui.text, o.token, version);
  if (ui.status === 200) { try { const j = JSON.parse(ui.text) as { name?: string; sub?: string }; nombre = j.name; sub = j.sub; } catch { /* sin nombre */ } }
  else if (ui.status === 403) avisos.push("El token es válido pero no trae los permisos openid/profile, así que no puedo mostrar el nombre de la cuenta. No hace falta para publicar.");
  else avisos.push(`No pude leer el nombre de la cuenta (LinkedIn respondió ${ui.status}).`);
  const vr = await get("/rest/videos/urn%3Ali%3Avideo%3Apradera-prueba", h);
  if (vr.status === 426) throw liError("comprobar la versión de la API", 426, vr.text, o.token, version);
  if (vr.status === 401) throw liError("comprobar el token", 401, vr.text, o.token, version);
  const m = /^urn:li:person:(.+)$/.exec(o.author);
  if (sub && m && m[1] !== sub) avisos.push(`LinkedIn informa que esta cuenta tiene id «${sub}» y tu autor termina en «${m[1]}». Si al publicar da error de permiso, revisa el URN.`);
  if (/^urn:li:organization:/.test(o.author)) avisos.push("Para publicar como página el token necesita w_organization_social y que seas administrador de la página: eso solo se comprueba al publicar.");
  return { ok: true, nombre, cuenta: sub, version, avisos };
}
