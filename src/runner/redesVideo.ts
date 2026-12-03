import { open, stat as fsStat } from "node:fs/promises";

const THREADS = "https://graph.threads.net/v1.0";
const INSTAGRAM = "https://graph.instagram.com/v27.0";
const TIKTOK = "https://open.tiktokapis.com/v2";
const TIKTOK_UPLOAD_HOSTS = new Set(["open-upload.tiktokapis.com", "upload.tiktokapis.com"]);
const CHUNK_BYTES = 10 * 1024 * 1024;
const MAX_CHUNK_BYTES = 64 * 1024 * 1024;
const MAX_VIDEO_BYTES = 4 * 1024 * 1024 * 1024;

export type RedVideoService = "instagram" | "threads" | "tiktok";
export type RedVideoOp = "cuenta" | "publicar" | "estado";
export type RedVideoResult = {
  id?: string;
  url?: string;
  estado: string;
  publicado: boolean;
  motivo?: string;
  continuacion?: string;
  [key: string]: unknown;
};

export type RedesVideoEnv = {
  expand: (path: string) => string;
  request?: typeof fetch;
  log?: (line: string) => void;
  wait?: (ms: number) => Promise<void>;
  stat?: (path: string) => Promise<{ size: number }>;
  readChunk?: (path: string, offset: number, length: number) => Promise<Uint8Array>;
  pollAttempts?: number;
  shouldStop?: () => boolean;
  pollIntervalMs?: number;
};

type JsonResponse = Record<string, any>;
const text = (value: unknown) => String(value ?? "").trim();
const defaultWait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const requestFor = (env: RedesVideoEnv) => env.request ?? fetch;
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
const jsonHeaders = (token: string) => ({ ...bearer(token), "content-type": "application/json; charset=UTF-8" });

function tokenFrom(secrets: { token?: string }) {
  const token = text(secrets?.token);
  if (!token) throw new Error("Falta el token de acceso de la cuenta seleccionada.");
  return token;
}

function safeApiError(status: number, code?: unknown) {
  const reason = typeof code === "string" && /^[A-Za-z0-9_.-]{1,80}$/.test(code) ? ` (${code})` : "";
  return `La API respondió HTTP ${status}${reason}. Revisa la conexión y los permisos de la cuenta.`;
}

async function jsonCall(request: typeof fetch, url: string, init: RequestInit, service: "Instagram" | "Threads" | "TikTok"): Promise<JsonResponse> {
  const response = await request(url, { ...init, redirect: "error", signal: init.signal ?? AbortSignal.timeout(30_000) });
  const body = await response.json().catch(() => ({})) as JsonResponse;
  if (!response.ok) throw new Error(safeApiError(response.status, body?.error?.code ?? body?.error?.type));
  if (body?.error && body.error.code && body.error.code !== "ok") throw new Error(`${service} rechazó la solicitud (${String(body.error.code).slice(0, 80)}). Revisa los campos y permisos de la cuenta.`);
  if (body?.error?.message && !body?.data && !body?.id) throw new Error(`${service} rechazó la solicitud. Revisa los campos y permisos de la cuenta.`);
  return body;
}

function idForThreads(fields: Record<string, string>) {
  const id = text(fields.threadsUserId || fields.userId || fields.user_id || fields.id);
  if (!id || !/^\d+$/.test(id)) throw new Error("La cuenta Threads necesita su Threads user ID.");
  return id;
}

function idForTikTok(fields: Record<string, string>) {
  const id = text(fields.openId || fields.open_id || fields.userId || fields.user_id || fields.id);
  if (!id) throw new Error("La cuenta TikTok necesita el open ID de la cuenta autorizada.");
  return id;
}

function threadsResult(data: JsonResponse): RedVideoResult {
  const status = text(data.status).toUpperCase();
  // A GET to a creation container returns the container ID, not the media ID.
  if (status === "PUBLISHED") return { estado: "published", publicado: true };
  if (status === "FINISHED") return { id: String(data.id ?? ""), estado: "ready", publicado: false, continuacion: String(data.id ?? ""), motivo: "El contenedor está listo; falta confirmar threads_publish." };
  if (status === "ERROR" || status === "EXPIRED") return { id: String(data.id ?? ""), estado: status.toLowerCase(), publicado: false, motivo: "Threads no pudo completar el contenedor. No lo reenvíes sin revisar su estado." };
  return { id: String(data.id ?? ""), estado: status ? status.toLowerCase() : "processing", publicado: false, continuacion: String(data.id ?? ""), motivo: "Threads sigue procesando el contenedor." };
}

async function threadsCuenta(fields: Record<string, string>, token: string, request: typeof fetch) {
  const result = await jsonCall(request, `${THREADS}/me?fields=id,username`, { headers: bearer(token) }, "Threads");
  const previo=text(fields.userId||fields.threadsUserId||fields.user_id||fields.id);
  if (!result.id || !/^\d+$/.test(String(result.id)))throw new Error("Threads no devolvió la identidad autorizada.");
  if (previo && String(result.id) !== previo) throw new Error("El token Threads pertenece a otra cuenta. Vuelve a conectar la cuenta correcta.");
  const userId = String(result.id), username = String(result.username ?? "");
  return { id: userId, userId, username, nombre: username, estado: "connected" };
}

async function getThreadsContainer(id: string, token: string, request: typeof fetch) {
  return jsonCall(request, `${THREADS}/${encodeURIComponent(id)}?fields=id,status,error_message`, { headers: bearer(token) }, "Threads");
}

async function threadsEstado(fields: Record<string, string>, token: string, p: Record<string, unknown>, request: typeof fetch) {
  const id = text(p.creationId || p.containerId || p.continuacion || p.publicacion);
  if (!id) throw new Error("Falta el creationId del contenedor de Threads para consultar su estado.");
  const data = await getThreadsContainer(id, token, request);
  const result = threadsResult(data);
  if (data.permalink) result.url = String(data.permalink);
  return result;
}

async function threadsPublicar(fields: Record<string, string>, token: string, p: Record<string, unknown>, request: typeof fetch, env: RedesVideoEnv): Promise<RedVideoResult> {
  const userId = idForThreads(fields);
  let creationId = text(p.creationId || p.containerId || p.continuacion || p.publicacion);
  if (!creationId) {
    const videoUrl = text(p.videoUrl || p.video_url);
    if (!videoUrl) throw new Error("Threads solo acepta un video disponible mediante videoUrl HTTPS pública; una ruta local no sirve.");
    let parsed: URL;
    try { parsed = new URL(videoUrl); } catch { throw new Error("La URL de Threads debe ser HTTPS pública y accesible por Meta."); }
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw new Error("La URL de Threads debe ser HTTPS pública y accesible por Meta.");
    const body = new URLSearchParams({ media_type: "VIDEO", video_url: videoUrl });
    const caption = text(p.texto || p.text || p.caption);
    if([...caption].length>500)throw new Error("Threads admite hasta 500 caracteres. Prepara una versión breve y revísala; no se recortó ni publicó el texto.");
    if (caption) body.set("text", caption);
    if (p.generadoIA === true || p.generadoIA === "si" || p.isMadeWithAi === true) body.set("is_made_with_ai", "true");
    const created = await jsonCall(request, `${THREADS}/${encodeURIComponent(userId)}/threads`, {
      method: "POST", headers: { ...bearer(token), "content-type": "application/x-www-form-urlencoded" }, body,
    }, "Threads");
    creationId = text(created.id);
    if (!creationId) throw new Error("Threads no devolvió el ID del contenedor; no se confirmó la publicación.");
    env.log?.("Threads creó un contenedor de video.");
  }

  const max = Math.max(1, Math.min(60, Math.floor(env.pollAttempts ?? 3)));
  const wait = env.wait ?? defaultWait;
  let current: JsonResponse = {};
  for (let i = 0; i < max; i++) {
    if(env.shouldStop?.())return {id:creationId,estado:"paused",publicado:false,continuacion:creationId,motivo:"Se detuvo antes de publicar. El contenedor se conserva."};
    try { current = await getThreadsContainer(creationId, token, request); }
    catch { return { id: creationId, estado: "unknown", publicado: false, continuacion: creationId, motivo: "No se pudo consultar el contenedor Threads. Conserva el ID y revisa su estado antes de reintentar." }; }
    const status = text(current.status).toUpperCase();
    if (status === "FINISHED" || status === "PUBLISHED" || status === "ERROR" || status === "EXPIRED") break;
    if (i + 1 < max) await wait(Math.max(0, Math.min(5_000, env.pollIntervalMs ?? 1_000)));
  }
  const status = text(current.status).toUpperCase();
  if (status === "PUBLISHED") {
    const done = threadsResult(current);
    if (current.permalink) done.url = String(current.permalink);
    return done;
  }
  if (status !== "FINISHED") return { ...threadsResult(current), continuacion: creationId };

  if(env.shouldStop?.())return {id:creationId,estado:"paused",publicado:false,continuacion:creationId,motivo:"Se detuvo antes de publicar. El contenedor se conserva."};
  let published: JsonResponse;
  try {
    published = await jsonCall(request, `${THREADS}/${encodeURIComponent(userId)}/threads_publish`, {
      method: "POST", headers: { ...bearer(token), "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ creation_id: creationId }),
    }, "Threads");
  } catch {
    return { id: creationId, estado: "publish_uncertain", publicado: false, continuacion: creationId, motivo: "No se pudo confirmar threads_publish. Consulta el estado del mismo contenedor antes de reintentar." };
  }
  const postId = text(published.id);
  if (!postId) return { id: creationId, estado: "publishing", publicado: false, continuacion: creationId, motivo: "Threads aceptó la publicación sin devolver un ID final. Consulta el mismo contenedor antes de reintentar." };
  const post = await jsonCall(request, `${THREADS}/${encodeURIComponent(postId)}?fields=id,permalink`, { headers: bearer(token) }, "Threads").catch(() => ({} as JsonResponse));
  return { id: postId, ...(post.permalink ? { url: String(post.permalink) } : {}), estado: "published", publicado: true };
}

function idForInstagram(fields: Record<string, string>) {
  const id = text(fields.userId || fields.instagramUserId || fields.user_id || fields.id);
  if (!id || !/^\d+$/.test(id)) throw new Error("La cuenta Instagram necesita el user ID profesional autorizado.");
  return id;
}

function instagramResult(data: JsonResponse): RedVideoResult {
  const status = text(data.status_code || data.status).toUpperCase();
  // The status endpoint is queried by creation ID; don't expose that as the published media ID.
  if (status === "PUBLISHED") return { estado: "published", publicado: true };
  if (status === "FINISHED") return { id: String(data.id ?? ""), estado: "ready", publicado: false, continuacion: String(data.id ?? ""), motivo: "El contenedor está listo; falta confirmar media_publish." };
  if (status === "ERROR" || status === "EXPIRED") return { id: String(data.id ?? ""), estado: status.toLowerCase(), publicado: false, motivo: "Instagram no pudo completar el contenedor. No lo reenvíes sin revisar su estado." };
  return { id: String(data.id ?? ""), estado: status ? status.toLowerCase() : "processing", publicado: false, continuacion: String(data.id ?? ""), motivo: "Instagram sigue procesando el contenedor." };
}

async function instagramCuenta(fields: Record<string, string>, token: string, request: typeof fetch) {
  const previo=text(fields.userId||fields.instagramUserId||fields.user_id||fields.id);
  const data = await jsonCall(request, `${INSTAGRAM}/me?fields=user_id,username`, { headers: bearer(token) }, "Instagram");
  const userId=text(data.user_id||data.id);
  if(!/^\d+$/.test(userId))throw new Error("Instagram no devolvió la identidad profesional autorizada.");
  if (previo && userId !== previo) throw new Error("El token Instagram pertenece a otra cuenta. Vuelve a conectar la cuenta correcta.");
  return { id:userId,userId,username:String(data.username??""),nombre:String(data.username??""),estado:"connected" };
}

async function getInstagramContainer(id: string, token: string, request: typeof fetch) {
  return jsonCall(request, `${INSTAGRAM}/${encodeURIComponent(id)}?fields=id,status_code,status`, { headers: bearer(token) }, "Instagram");
}

async function instagramEstado(token: string, p: Record<string, unknown>, request: typeof fetch) {
  const id = text(p.creationId || p.containerId || p.continuacion || p.publicacion);
  if (!id) throw new Error("Falta el creationId del contenedor de Instagram para consultar su estado.");
  return instagramResult(await getInstagramContainer(id, token, request));
}

async function instagramPublicar(fields: Record<string, string>, token: string, p: Record<string, unknown>, request: typeof fetch, env: RedesVideoEnv): Promise<RedVideoResult> {
  const userId = idForInstagram(fields);
  let creationId = text(p.creationId || p.containerId || p.continuacion || p.publicacion);
  if (!creationId) {
    const videoUrl = text(p.videoUrl || p.video_url);
    if (!videoUrl) throw new Error("Instagram Login solo acepta videoUrl HTTPS pública en este módulo; una ruta local no está admitida.");
    let parsed: URL;
    try { parsed = new URL(videoUrl); } catch { throw new Error("La URL de Instagram debe ser HTTPS pública y accesible por Meta."); }
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw new Error("La URL de Instagram debe ser HTTPS pública y accesible por Meta.");
    const body = new URLSearchParams({ media_type: "REELS", video_url: videoUrl });
    const caption = text(p.texto || p.text || p.caption);
    if (caption) body.set("caption", caption);
    const created = await jsonCall(request, `${INSTAGRAM}/${encodeURIComponent(userId)}/media`, {
      method: "POST", headers: { ...bearer(token), "content-type": "application/x-www-form-urlencoded" }, body,
    }, "Instagram");
    creationId = text(created.id);
    if (!creationId) throw new Error("Instagram no devolvió el ID del contenedor; no se confirmó la publicación.");
    env.log?.("Instagram creó un contenedor de Reel.");
  }

  const max = Math.max(1, Math.min(60, Math.floor(env.pollAttempts ?? 3))), wait = env.wait ?? defaultWait;
  let current: JsonResponse = {};
  for (let i = 0; i < max; i++) {
    if(env.shouldStop?.())return {id:creationId,estado:"paused",publicado:false,continuacion:creationId,motivo:"Se detuvo antes de publicar. El contenedor se conserva."};
    try { current = await getInstagramContainer(creationId, token, request); }
    catch { return { id: creationId, estado: "unknown", publicado: false, continuacion: creationId, motivo: "No se pudo consultar el contenedor Instagram. Conserva el ID y revisa su estado antes de reintentar." }; }
    const status = text(current.status_code || current.status).toUpperCase();
    if (status === "FINISHED" || status === "PUBLISHED" || status === "ERROR" || status === "EXPIRED") break;
    if (i + 1 < max) await wait(Math.max(0, Math.min(5_000, env.pollIntervalMs ?? 1_000)));
  }
  const status = text(current.status_code || current.status).toUpperCase();
  if (status === "PUBLISHED") return instagramResult(current);
  if (status !== "FINISHED") return { ...instagramResult(current), continuacion: creationId };

  if(env.shouldStop?.())return {id:creationId,estado:"paused",publicado:false,continuacion:creationId,motivo:"Se detuvo antes de publicar. El contenedor se conserva."};
  let published: JsonResponse;
  try {
    published = await jsonCall(request, `${INSTAGRAM}/${encodeURIComponent(userId)}/media_publish`, {
      method: "POST", headers: { ...bearer(token), "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ creation_id: creationId }),
    }, "Instagram");
  } catch {
    return { id: creationId, estado: "publish_uncertain", publicado: false, continuacion: creationId, motivo: "No se pudo confirmar media_publish. Consulta el estado del mismo contenedor antes de reintentar." };
  }
  const postId = text(published.id);
  if (!postId) return { id: creationId, estado: "publishing", publicado: false, continuacion: creationId, motivo: "Instagram aceptó la publicación sin devolver un ID final. Consulta el mismo contenedor antes de reintentar." };
  const post = await jsonCall(request, `${INSTAGRAM}/${encodeURIComponent(postId)}?fields=id,permalink`, { headers: bearer(token) }, "Instagram").catch(() => ({} as JsonResponse));
  return { id: postId, ...(post.permalink ? { url: String(post.permalink) } : {}), estado: "published", publicado: true };
}

type TikTokData = {
  status?: string;
  publish_id?: string;
  upload_url?: string;
  publicaly_available_post_id?: Array<string | number>;
  fail_reason?: string;
  [key: string]: unknown;
};

async function tikTokCall(request: typeof fetch, path: string, token: string, body?: object) {
  const result = await jsonCall(request, `${TIKTOK}${path}`, {
    method: "POST", headers: jsonHeaders(token), ...(body ? { body: JSON.stringify(body) } : {}),
  }, "TikTok");
  return (result.data ?? {}) as TikTokData & Record<string, any>;
}

async function tiktokCreator(token: string, request: typeof fetch, fields?: Record<string, string>) {
  const data = await tikTokCall(request, "/post/publish/creator_info/query/", token, {});
  const options = Array.isArray(data.privacy_level_options) ? data.privacy_level_options.filter((x: unknown) => typeof x === "string") as string[] : [];
  if (!options.length) throw new Error("TikTok no devolvió opciones vigentes de privacidad para esta cuenta.");
  const userId = text(fields?.userId||fields?.openId||fields?.open_id);
  const username = String(data.creator_username ?? ""), nombre = String(data.creator_nickname ?? username);
  if(!username)throw new Error("TikTok no devolvió la identidad del creador.");
  if(fields?.username&&fields.username!==username)throw new Error("El token TikTok pertenece a otra cuenta. Vuelve a conectar la cuenta correcta.");
  return {
    ...(userId ? { id: userId, userId } : {}), username, nombre,
    creator_username: username, creator_nickname: nombre,
    privacy_level_options: options,
    comment_disabled: Boolean(data.comment_disabled), duet_disabled: Boolean(data.duet_disabled), stitch_disabled: Boolean(data.stitch_disabled),
    max_video_post_duration_sec: Number(data.max_video_post_duration_sec ?? 0), estado: "connected",
  };
}

function normalizeTikTokStatus(data: TikTokData, publishId: string, privacy?: string): RedVideoResult {
  const raw = text(data.status).toUpperCase();
  const posts = Array.isArray(data.publicaly_available_post_id) ? data.publicaly_available_post_id.filter(x => /^\d+$/.test(String(x))).map(String) : [];
  if (raw === "FAILED") return { id: publishId, estado: "failed", publicado: false, motivo: text(data.fail_reason) || "TikTok no pudo publicar el video." };
  if (raw === "SEND_TO_USER_INBOX") return { id: publishId, estado: "inbox_draft", publicado: false, motivo: "TikTok dejó un borrador para revisión manual. No es una publicación confirmada." };
  if (raw === "PUBLISH_COMPLETE" && posts.length) return { id: posts[0], estado: "published_public", publicado: true, continuacion: publishId };
  if (raw === "PUBLISH_COMPLETE") return {
    id: publishId, estado: privacy === "PUBLIC_TO_EVERYONE" ? "moderation_pending" : "published_nonpublic", publicado: false,
    motivo: privacy === "PUBLIC_TO_EVERYONE" ? "TikTok completó el envío, pero aún no devolvió un ID disponible públicamente." : "TikTok completó la publicación sin disponibilidad pública confirmada.",
    continuacion: publishId,
  };
  return { id: publishId, estado: raw ? raw.toLowerCase() : "processing", publicado: false, motivo: text(data.fail_reason) || "TikTok aún procesa la publicación.", continuacion: publishId };
}

async function tiktokEstado(token: string, p: Record<string, unknown>, request: typeof fetch) {
  const publishId = text(p.publishId || p.publish_id || p.continuacion || p.publicacion);
  if (!publishId || publishId.length > 64) throw new Error("Falta un publish_id válido de TikTok para consultar el estado.");
  const data = await tikTokCall(request, "/post/publish/status/fetch/", token, { publish_id: publishId });
  return normalizeTikTokStatus(data, publishId, text(p.privacidad || p.privacy_level));
}

async function fileStat(path: string) { return fsStat(path); }
async function fileReadChunk(path: string, offset: number, length: number) {
  const file = await open(path, "r");
  try {
    const out = Buffer.alloc(length);
    const { bytesRead } = await file.read(out, 0, length, offset);
    return out.subarray(0, bytesRead);
  } finally { await file.close(); }
}

async function tiktokUpload(path: string, uploadUrl: string, size: number, token: string, request: typeof fetch, env: RedesVideoEnv) {
  let url: URL;
  try { url = new URL(uploadUrl); } catch { throw new Error("TikTok devolvió una URL de carga inválida; no se subieron bytes."); }
  if (url.protocol !== "https:" || !/^((open-upload|upload)(\.[a-z0-9-]+)?)\.tiktokapis\.com$/.test(url.hostname) || url.username || url.password) throw new Error("TikTok devolvió una URL de carga fuera de sus hosts oficiales permitidos; no se subieron bytes.");
  const read = env.readChunk ?? fileReadChunk;
  const chunks = Math.max(1,Math.floor(size / CHUNK_BYTES));
  for (let i = 0; i < chunks; i++) {
    if(env.shouldStop?.())throw new Error("Carga detenida por la persona. Conserva el identificador del envío.");
    const start = i * CHUNK_BYTES, expected = i===chunks-1?size-start:CHUNK_BYTES, bytes = await read(path, start, expected);
    if (bytes.byteLength !== expected) throw new Error("El archivo cambió o no se pudo leer completo durante la carga a TikTok.");
    const end = start + bytes.byteLength - 1;
    const response = await request(uploadUrl, {
      method: "PUT", redirect: "error", headers: {
        "content-type": "video/mp4", "content-length": String(bytes.byteLength), "content-range": `bytes ${start}-${end}/${size}`,
      }, body: bytes as BodyInit, signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error(safeApiError(response.status));
    env.log?.(`TikTok recibió el tramo ${i + 1} de ${chunks}.`);
  }
}

function choiceFlag(value: unknown, label: string) {
  if(value==="si")return true;
  if(value==="no")return false;
  if (typeof value !== "boolean") throw new Error(`Elige explícitamente si permitir ${label} antes de publicar en TikTok.`);
  return value;
}

async function tiktokPublicar(fields: Record<string, string>, token: string, p: Record<string, unknown>, request: typeof fetch, env: RedesVideoEnv): Promise<RedVideoResult> {
  const prior = text(p.publishId || p.publish_id || p.continuacion || p.publicacion);
  if (prior) return tiktokEstado(token, { ...p, publishId: prior }, request); // reanudar nunca recrea el post ni sube de nuevo
  const caption=text(p.texto||p.title);
  if([...caption].length>2200)throw new Error("El texto supera 2200 caracteres. Prepara una versión breve y revísala; no se recortó ni publicó.");

  const creator = await tiktokCreator(token, request, fields);
  const privacy = text(p.privacy_level || p.privacidad);
  if (!privacy) throw new Error("Falta elegir quién puede ver el video en TikTok: elige una de las opciones que devuelve TikTok para tu cuenta.");
  if (!creator.privacy_level_options.includes(privacy)) throw new Error("La opción de privacidad ya no está disponible para esta cuenta TikTok; vuelve a consultar creator_info.");
  const allowComments = choiceFlag(p.comments_enabled ?? p.comentarios, "comentarios");
  const allowDuet = choiceFlag(p.duet_enabled ?? p.duetos, "Duet");
  const allowStitch = choiceFlag(p.stitch_enabled ?? p.stitch, "Stitch");
  const disableComment = creator.comment_disabled || !allowComments;
  const disableDuet = creator.duet_disabled || !allowDuet;
  const disableStitch = creator.stitch_disabled || !allowStitch;
  if (allowComments && creator.comment_disabled || allowDuet && creator.duet_disabled || allowStitch && creator.stitch_disabled) throw new Error("La cuenta TikTok tiene interacciones desactivadas; actualiza las opciones antes de enviar el consentimiento.");

  const path = env.expand(text(p.video));
  if (!path) throw new Error("Falta la ruta del MP4 local para TikTok.");
  const st = await (env.stat ?? fileStat)(path).catch(() => null);
  if (!st || !Number.isSafeInteger(st.size) || st.size <= 0 || st.size > MAX_VIDEO_BYTES) throw new Error("El MP4 no existe, está vacío o supera el máximo de 4 GiB admitido por este conector.");
  const chunkSize = Math.min(CHUNK_BYTES, MAX_CHUNK_BYTES, st.size);
  if(env.shouldStop?.())throw new Error("Publicación detenida antes de subir el video.");
  const total = Math.max(1,Math.floor(st.size / chunkSize));
  const data = await tikTokCall(request, "/post/publish/video/init/", token, {
    post_info: {
      title: caption, privacy_level: privacy,
      disable_comment: disableComment, disable_duet: disableDuet, disable_stitch: disableStitch,
      brand_content_toggle: p.brand_content_toggle === true,
      ...(p.brand_organic_toggle === true ? { brand_organic_toggle: true } : {}),
      ...(p.is_aigc === true || p.generadoIA === true || p.generadoIA === "si" ? { is_aigc: true } : {}),
    },
    source_info: { source: "FILE_UPLOAD", video_size: st.size, chunk_size: chunkSize, total_chunk_count: total },
  });
  const publishId = text(data.publish_id), uploadUrl = text(data.upload_url);
  if (!publishId || !uploadUrl) throw new Error("TikTok no devolvió publish_id y upload_url; no se confirmó el inicio del envío.");
  try { await tiktokUpload(path, uploadUrl, st.size, token, request, env); }
  catch { return { id: publishId, estado: "upload_failed", publicado: false, continuacion: publishId, motivo: "No se pudo confirmar la carga del video. Conserva publish_id y consulta estado antes de iniciar otro envío." }; }
  const max = Math.max(1, Math.min(60, Math.floor(env.pollAttempts ?? 3))), wait = env.wait ?? defaultWait;
  let status: RedVideoResult = { id: publishId, estado: "processing_upload", publicado: false, continuacion: publishId };
  for (let i = 0; i < max; i++) {
    if(env.shouldStop?.())return {...status,estado:"paused",motivo:"Se detuvo la espera. Consulta el mismo envío antes de repetir."};
    let data: TikTokData;
    try { data = await tikTokCall(request, "/post/publish/status/fetch/", token, { publish_id: publishId }); }
    catch { return { id: publishId, estado: "unknown", publicado: false, continuacion: publishId, motivo: "No se pudo confirmar el estado tras subir el video. Conserva publish_id y consulta antes de reintentar." }; }
    status = normalizeTikTokStatus(data, publishId, privacy);
    if (["failed", "inbox_draft", "published_public", "published_nonpublic"].includes(status.estado)) break;
    if (i + 1 < max) await wait(Math.max(0, Math.min(5_000, env.pollIntervalMs ?? 1_000)));
  }
  return status;
}

/** Clientes oficiales de publicación directa; no gestionan OAuth ni modifican el almacenamiento de cuentas. */
export async function redesVideoApi(service: RedVideoService, op: RedVideoOp, fields: Record<string, string>, secrets: { token: string }, p: Record<string, unknown>, env: RedesVideoEnv): Promise<unknown> {
  if (!["instagram", "threads", "tiktok"].includes(String(service))) throw new Error("La red de publicación directa no está soportada.");
  if (!["cuenta", "publicar", "estado"].includes(String(op))) throw new Error("La operación de publicación directa no está soportada.");
  const token = tokenFrom(secrets), request = requestFor(env);
  if (service === "instagram") {
    if (op === "cuenta") return instagramCuenta(fields, token, request);
    if (op === "estado") return instagramEstado(token, p, request);
    return instagramPublicar(fields, token, p, request, env);
  }
  if (service === "threads") {
    if (op === "cuenta") return threadsCuenta(fields, token, request);
    if (op === "estado") return threadsEstado(fields, token, p, request);
    return threadsPublicar(fields, token, p, request, env);
  }
  if (op === "cuenta") return tiktokCreator(token, request, fields);
  if (op === "estado") return tiktokEstado(token, p, request);
  return tiktokPublicar(fields, token, p, request, env);
}
