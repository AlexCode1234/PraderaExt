/**
 * HIGGSFIELD — video IA (texto→video e imagen→video) por la API oficial de la plataforma. Módulo puro: sin VS Code, con `fetch` inyectado.
 *
 * Documentación oficial (consultada 2026-11-28):
 *  - Autenticación: `Authorization: Key <KEY_ID>:<KEY_SECRET>` (https://docs.higgsfield.ai/docs/authentication.md). Base: https://api.higgsfield.ai
 *  - Envío: `POST /<modelo>/<flujo>` (p. ej. `/kling-video/v2.6/pro/image-to-video`), cabecera `Idempotency-Key`; responde al instante
 *    `{status:"queued", request_id, status_url, cancel_url}` (https://docs.higgsfield.ai/docs/guides/video, modelos: /docs/models/kling-2-6/pro-*-to-video.md).
 *  - Estado: GET `status_url` hasta un estado terminal `completed | failed | nsfw | canceled`; en `completed` el video está en `video.url`;
 *    sondeo de 2 s ×1,5 hasta 10 s (https://docs.higgsfield.ai/docs/concepts/polling.md y /concepts/requests.md). Las salidas se borran tras ≥ 7 días: se descargan siempre.
 *  - Errores: 403 = sin saldo, 422 = parámetros inválidos, 429 = cola llena o límite (`Retry-After`), reintentar solo GET y 5xx con la MISMA Idempotency-Key (/concepts/errors.md).
 *  - Imagen de referencia: `image_url` debe ser pública; un archivo local se sube con `POST /files/generate-upload-url` {content_type} → `public_url` + `upload_url` (PUT sin credenciales) (/concepts/file-uploads.md).
 * La API de Kling 2.6 NO ofrece movimiento de cámara como campo: se describe en el prompt. Campos de verdad: prompt, image_url, duration (5|10), aspect_ratio (16:9|9:16|1:1), sound, cfg_scale.
 *
 * La llave (id + secreto) llega como dato desde una cuenta (SecretStorage) y solo viaja en `Authorization`. Todo texto que sale de aquí pasa por `tapar`: ni el error
 * ni el registro la llevan, aunque el servicio la repita en su respuesta.
 */
import { tapar } from "./llaves";

export const HIGGS_BASE = "https://api.higgsfield.ai";
export const HIGGS_MODELO = "kling-video/v2.6/pro";
export const HIGGS_DURACIONES = [5, 10] as const;
export const HIGGS_ASPECTOS = ["16:9", "9:16", "1:1"] as const;
export const HIGGS_ESPERA_MS = 10 * 60_000;
export const HIGGS_USD_POR_CLIP = 0.67;        // clip de 5 s (cifra del equipo; falta medir en la consola: ver pendientes del informe)
export const HIGGS_MAX_CLIPS = 3;
export const HIGGS_MAX_USD = 3;
export const HIGGS_MAX_USD_DIA = 5;

export type CodigoHiggs = "sin_llave" | "llave_invalida" | "sin_saldo" | "contenido" | "tiempo" | "limite" | "parametros" | "red" | "fallo" | "tope" | "seco";
/** Error con motivo en español y un código para decidir (el paso cae al motor de siempre con cualquiera de ellos). */
export class HiggsError extends Error {
  constructor(public codigo: CodigoHiggs, mensaje: string) { super(mensaje); this.name = "HiggsError"; }
}

export interface HiggsLlave { keyId: string; secret: string }
export interface HiggsRespuesta { status: number; text(): Promise<string>; arrayBuffer(): Promise<ArrayBuffer>; headers?: { get(n: string): string | null } }
export interface HiggsInit { method: string; headers: Record<string, string>; body?: string | Uint8Array; /** Siempre «manual»: una redirección nunca se sigue sola (la llave no puede ir a otro destino). */ redirect?: "manual" }
export type HiggsFetch = (url: string, init: HiggsInit) => Promise<HiggsRespuesta>;
export interface HiggsCfg {
  llave: Partial<HiggsLlave>; fetch: HiggsFetch; base?: string;
  /** Pausa inyectable (pruebas: instantánea). */ dormir?: (ms: number) => Promise<void>;
  /** Reloj inyectable. */ ahora?: () => number;
  log?: (t: string) => void; uuid?: () => string;
}
export interface PedidoClip {
  prompt: string; modelo?: string;
  /** URL https pública, o bytes de un archivo local (se sube a Higgsfield). Vacío = texto→video. */
  imagen?: string | { bytes: Uint8Array; tipo: string };
  duracion?: number; aspecto?: string; sonido?: boolean; cfgScale?: number;
}
export interface TrabajoClip { requestId: string; statusUrl: string; cancelUrl?: string }
export interface ClipListo { requestId: string; videoUrl: string; expiraEn?: string }

const sec = (c: HiggsCfg) => [c.llave.keyId, c.llave.secret];
const limpiar = (c: HiggsCfg, t: unknown) => tapar(t, ...sec(c));
const pausa = (c: HiggsCfg, ms: number) => (c.dormir ?? (m => new Promise<void>(r => setTimeout(r, m))))(ms);
const hora = (c: HiggsCfg) => (c.ahora ?? Date.now)();

/** Falla ANTES de tocar la red si no hay llave completa. */
export function exigirLlave(c: Pick<HiggsCfg, "llave">): HiggsLlave {
  const k = (c.llave.keyId ?? "").trim(), s = (c.llave.secret ?? "").trim();
  if (!k || !s) throw new HiggsError("sin_llave", "Higgsfield no está conectado: falta la llave (id y secreto). Créala en la consola de Higgsfield y guárdala en Tools y MCP → Cuentas → «Higgsfield». No se llamó a la red ni se gastó nada.");
  return { keyId: k, secret: s };
}
const cabeceras = (c: HiggsCfg, extra: Record<string, string> = {}) => { const k = exigirLlave(c); return { authorization: `Key ${k.keyId}:${k.secret}`, "content-type": "application/json", ...extra }; };

/** La dirección base: https siempre (la llave no viaja en claro); http solo hacia este mismo equipo (pruebas). */
export function baseHiggs(base?: string): string {
  const b = (base || HIGGS_BASE).trim().replace(/\/+$/, "");
  let u: URL; try { u = new URL(b); } catch { throw new HiggsError("parametros", `La dirección de Higgsfield «${tapar(b).slice(0, 80)}» no es válida.`); }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname))) throw new HiggsError("parametros", "La dirección de Higgsfield debe empezar con https:// (la llave no se envía sin cifrar).");
  return b;
}
/** ¿El destino es un servidor público por https? Rechaza http, localhost, nombres internos y direcciones IP privadas, de loopback o de enlace local (IPv4 e IPv6). Se usa con toda URL que nos entrega el servicio (subida, video, redirecciones). */
export function motivoDestinoNoPublico(url: string): string | undefined {
  let u: URL; try { u = new URL(url); } catch { return "no es una dirección válida"; }
  if (u.protocol !== "https:") return "no es https";
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!h || h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".lan") || (!h.includes(".") && !h.includes(":"))) return "es un servidor interno";
  const v4 = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (v4) { const a = Number(v4[1]), b = Number(v4[2]); if (a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) return "es una dirección privada o de este equipo"; }
  if (h.includes(":")) { if (h === "::" || h === "::1" || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h) || /^::ffff:/.test(h)) return "es una dirección privada o de este equipo"; }
  return undefined;
}
/** Una URL que recibe la llave debe ser del host de la API: jamás se la mandamos a una `status_url` ajena. */
function mismoHost(c: HiggsCfg, url: string): string {
  const b = new URL(baseHiggs(c.base));
  let u: URL; try { u = new URL(url); } catch { throw new HiggsError("fallo", "Higgsfield devolvió una dirección de seguimiento no válida."); }
  if (u.protocol !== b.protocol) throw new HiggsError("fallo", "Higgsfield devolvió una dirección de seguimiento que no es https; no se le envía la llave.");
  if (u.host !== b.host) throw new HiggsError("fallo", `Higgsfield devolvió una dirección de seguimiento de otro servidor (${limpiar(c, u.host)}); no se le envía la llave.`);
  return u.toString();
}

/** Cuerpo del error del servicio → texto corto sin llave (FastAPI: `{detail}`). */
function detalle(c: HiggsCfg, cuerpo: string): string {
  let m = "";
  try { const j = JSON.parse(cuerpo) as { detail?: unknown; error?: unknown; message?: unknown }; const d = j.detail ?? j.error ?? j.message; m = typeof d === "string" ? d : Array.isArray(d) ? String((d[0] as { msg?: unknown })?.msg ?? "") : d ? JSON.stringify(d) : ""; } catch { m = cuerpo; }
  return limpiar(c, m).replace(/\s+/g, " ").trim().slice(0, 200);
}
/** Error HTTP → motivo en español. */
export function errorHttp(c: HiggsCfg, status: number, cuerpo: string, retryAfter?: string | null): HiggsError {
  const d = detalle(c, cuerpo), sufijo = d ? ` (${d})` : "";
  if (status === 401) return new HiggsError("llave_invalida", `Higgsfield rechazó la llave${sufijo}: revisa el id y el secreto en Tools y MCP → Cuentas → «Higgsfield».`);
  if (status === 402 || status === 403) return new HiggsError("sin_saldo", `Higgsfield dice que no hay saldo o permiso${sufijo}: recarga la cuenta en la consola y vuelve a intentar.`);
  if (status === 422) return new HiggsError("parametros", `Higgsfield rechazó los parámetros del clip${sufijo}.`);
  if (status === 429) return new HiggsError("limite", `Higgsfield tiene la cola llena o llegaste a su límite${retryAfter ? `; reintenta en ${limpiar(c, retryAfter)} s` : ""}${sufijo}.`);
  return new HiggsError(status >= 500 ? "red" : "fallo", `Higgsfield respondió ${status}${sufijo}.`);
}

async function llamar(c: HiggsCfg, url: string, init: HiggsInit): Promise<HiggsRespuesta> {
  try { return await c.fetch(url, { ...init, redirect: "manual" }); }
  catch (e) { throw new HiggsError("red", `No pude conectar con Higgsfield: ${limpiar(c, e instanceof Error ? e.message : e).slice(0, 160)}`); }
}
/** Con reintentos (backoff con tope) solo para fallas de red y 5xx; lo demás se devuelve tal cual. */
async function conReintentos(c: HiggsCfg, intentos: number, f: () => Promise<HiggsRespuesta>): Promise<HiggsRespuesta> {
  let espera = 1000, ultimo: HiggsError | undefined;
  for (let i = 0; i < intentos; i++) {
    try { const r = await f(); if (r.status < 500) return r; ultimo = new HiggsError("red", `Higgsfield respondió ${r.status}.`); }
    catch (e) { if (!(e instanceof HiggsError) || e.codigo !== "red") throw e; ultimo = e; }
    if (i < intentos - 1) { await pausa(c, espera); espera = Math.min(espera * 2, 8000); }
  }
  throw ultimo ?? new HiggsError("red", "No pude conectar con Higgsfield.");
}

/** Valida el pedido sin tocar la red. Devuelve el cuerpo JSON del modelo y el flujo. */
export function armarPedido(p: PedidoClip): { ruta: string; flujo: "text-to-video" | "image-to-video"; cuerpo: Record<string, unknown> } {
  const prompt = (p.prompt ?? "").trim();
  if (!prompt) throw new HiggsError("parametros", "Falta el prompt del clip.");
  const modelo = (p.modelo ?? "").trim() || HIGGS_MODELO;
  if (!/^[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)*$/i.test(modelo)) throw new HiggsError("parametros", `El modelo «${tapar(modelo).slice(0, 60)}» no es válido (ejemplo: ${HIGGS_MODELO}).`);
  const cuerpo: Record<string, unknown> = { prompt };
  if (p.duracion !== undefined) { if (!(HIGGS_DURACIONES as readonly number[]).includes(p.duracion)) throw new HiggsError("parametros", `La duración debe ser ${HIGGS_DURACIONES.join(" o ")} segundos.`); cuerpo.duration = p.duracion; }
  if (p.aspecto) { if (!(HIGGS_ASPECTOS as readonly string[]).includes(p.aspecto)) throw new HiggsError("parametros", `La relación de aspecto debe ser ${HIGGS_ASPECTOS.join(", ")}.`); cuerpo.aspect_ratio = p.aspecto; }
  if (p.sonido !== undefined) cuerpo.sound = p.sonido ? "on" : "off";
  if (p.cfgScale !== undefined) { if (!(p.cfgScale >= 0 && p.cfgScale <= 1)) throw new HiggsError("parametros", "cfg_scale debe estar entre 0 y 1."); cuerpo.cfg_scale = p.cfgScale; }
  const flujo = p.imagen ? "image-to-video" : "text-to-video";
  return { ruta: `/${modelo}/${flujo}`, flujo, cuerpo };
}

/** Costo estimado en USD: tarifa del clip de 5 s, proporcional a la duración. Es una ESTIMACIÓN (el cobro real lo fija Higgsfield). */
export function costoEstimado(duracion: number | undefined, usdPorClip = HIGGS_USD_POR_CLIP): number {
  const d = duracion && duracion > 0 ? duracion : 5;
  return Math.round(usdPorClip * (d / 5) * 10000) / 10000;
}

/** Sube un archivo local y devuelve la URL pública para `image_url`. Las credenciales NO van al almacenamiento prefirmado. */
export async function subirImagen(c: HiggsCfg, img: { bytes: Uint8Array; tipo: string }): Promise<string> {
  if (!/^image\/(jpeg|png|webp|gif)$/.test(img.tipo)) throw new HiggsError("parametros", "La imagen de referencia debe ser JPEG, PNG, WebP o GIF.");
  const base = baseHiggs(c.base);
  const r = await llamar(c, `${base}/files/generate-upload-url`, { method: "POST", headers: cabeceras(c), body: JSON.stringify({ content_type: img.tipo }) });
  const t = await r.text();
  if (r.status >= 300) throw errorHttp(c, r.status, t, r.headers?.get("retry-after"));
  let j: { public_url?: string; upload_url?: string; upload_headers?: Record<string, string> };
  try { j = JSON.parse(t); } catch { throw new HiggsError("fallo", "Higgsfield no devolvió la dirección de subida de la imagen."); }
  if (!j.public_url || !j.upload_url) throw new HiggsError("fallo", "Higgsfield no devolvió la dirección de subida de la imagen.");
  { const m = motivoDestinoNoPublico(j.upload_url); if (m) throw new HiggsError("fallo", `Higgsfield dio una dirección de subida que ${m}; no se sube la imagen.`); }
  const up = await llamar(c, j.upload_url, { method: "PUT", headers: { ...(j.upload_headers ?? { "content-type": img.tipo }) }, body: img.bytes });   // sin Authorization
  if (up.status >= 300) throw new HiggsError("fallo", `No pude subir la imagen de referencia (respuesta ${up.status}).`);
  return j.public_url;
}

/** Crea el trabajo (no espera). Sin llave falla antes de cualquier llamada. */
export async function crearClip(c: HiggsCfg, p: PedidoClip): Promise<TrabajoClip> {
  exigirLlave(c);
  const { ruta, cuerpo } = armarPedido(p);
  if (p.imagen) cuerpo.image_url = typeof p.imagen === "string" ? urlPublica(p.imagen) : await subirImagen(c, p.imagen);
  const clave = (c.uuid ?? (() => `pradera-${hora(c).toString(36)}-${Math.random().toString(36).slice(2, 10)}`))();
  const url = `${baseHiggs(c.base)}${ruta}`;
  // MISMA Idempotency-Key en cada reintento: un timeout ambiguo no cobra dos veces.
  const r = await conReintentos(c, 3, () => llamar(c, url, { method: "POST", headers: cabeceras(c, { "idempotency-key": clave }), body: JSON.stringify(cuerpo) }));
  const t = await r.text();
  if (r.status >= 300) throw errorHttp(c, r.status, t, r.headers?.get("retry-after"));
  let j: { request_id?: string; status_url?: string; cancel_url?: string; status?: string };
  try { j = JSON.parse(t); } catch { throw new HiggsError("fallo", "Higgsfield respondió algo que no entiendo al crear el clip."); }
  if (!j.request_id || !j.status_url) throw new HiggsError("fallo", "Higgsfield no devolvió el identificador del clip.");
  c.log?.(`creado ${j.request_id} (${j.status ?? "queued"})`);
  return { requestId: j.request_id, statusUrl: mismoHost(c, j.status_url), ...(j.cancel_url ? { cancelUrl: mismoHost(c, j.cancel_url) } : {}) };
}
const urlPublica = (u: string): string => {
  if (!/^https:\/\//i.test(u.trim())) throw new HiggsError("parametros", "La imagen de referencia debe ser una dirección https pública o un archivo local.");
  return u.trim();
};

/** Sondea hasta un estado terminal, con espera creciente (2 s ×1,5 hasta 10 s) y un tope de tiempo total. Pasado el tope intenta cancelar (solo sirve si seguía en cola). */
export async function esperarClip(c: HiggsCfg, t: TrabajoClip, o: { esperaMs?: number } = {}): Promise<ClipListo> {
  const tope = o.esperaMs ?? HIGGS_ESPERA_MS, ini = hora(c);
  let paso = 2000, fallas = 0;
  for (;;) {
    let r: HiggsRespuesta | undefined;
    try { r = await llamar(c, mismoHost(c, t.statusUrl), { method: "GET", headers: cabeceras(c) }); }
    catch (e) { if (!(e instanceof HiggsError) || e.codigo !== "red") throw e; if (++fallas >= 4) throw e; }
    if (r) {
      const txt = await r.text();
      if (r.status === 401) throw errorHttp(c, 401, txt);
      if (r.status === 404) throw new HiggsError("fallo", "Higgsfield no encuentra ese clip (¿otra cuenta?).");
      if (r.status >= 500) { if (++fallas >= 4) throw errorHttp(c, r.status, txt); }
      else if (r.status >= 300) throw errorHttp(c, r.status, txt, r.headers?.get("retry-after"));
      else {
        fallas = 0;
        let j: { status?: string; video?: { url?: string }; error?: unknown; expires_at?: string } = {};
        try { j = JSON.parse(txt); } catch { /* respuesta vacía: se sigue sondeando */ }
        const st = String(j.status ?? "");
        if (st === "completed") {
          const url = j.video?.url;
          if (!url) throw new HiggsError("fallo", "Higgsfield terminó el clip pero no entregó el video.");
          return { requestId: t.requestId, videoUrl: url, ...(j.expires_at ? { expiraEn: j.expires_at } : {}) };
        }
        if (st === "nsfw") throw new HiggsError("contenido", "Higgsfield rechazó el contenido (el prompt o la imagen no pasan su moderación o derechos de autor). Cambia el pedido; no se puede forzar.");
        if (st === "failed") throw new HiggsError("fallo", `Higgsfield no pudo generar el clip${j.error ? `: ${limpiar(c, typeof j.error === "string" ? j.error : JSON.stringify(j.error)).slice(0, 160)}` : "."}`);
        if (st === "canceled") throw new HiggsError("fallo", "El clip se canceló en Higgsfield antes de empezar.");
      }
    }
    if (hora(c) - ini + paso > tope) {
      if (t.cancelUrl) { try { await llamar(c, t.cancelUrl, { method: "POST", headers: cabeceras(c) }); } catch { /* si ya empezó no se puede cancelar */ } }
      throw new HiggsError("tiempo", `Higgsfield no terminó el clip en ${Math.round(tope / 1000)} s; se dejó de esperar (puede seguir generándose y cobrarse: revisa la consola, id ${t.requestId}).`);
    }
    await pausa(c, paso + Math.floor(((c.ahora ? 0 : Math.random()) * 500)));
    paso = Math.min(Math.round(paso * 1.5), 10_000);
  }
}

/** Baja el video (URL prefirmada: SIN Authorization). Solo https hacia servidores públicos; una redirección se sigue a mano (máx. 3) revalidando cada destino. */
export async function descargarClip(c: HiggsCfg, url: string): Promise<Uint8Array> {
  let destino = url;
  for (let salto = 0; salto <= 3; salto++) {
    const m = motivoDestinoNoPublico(destino);
    if (m) throw new HiggsError("fallo", `La dirección del video ${m}; no se descarga.`);
    const r = await conReintentos(c, 3, () => llamar(c, destino, { method: "GET", headers: {} }));
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers?.get("location"); if (!loc) throw new HiggsError("fallo", "La descarga del video redirigió sin decir a dónde.");
      try { destino = new URL(loc, destino).toString(); } catch { throw new HiggsError("fallo", "La descarga del video redirigió a una dirección no válida."); }
      continue;
    }
    if (r.status >= 300) throw new HiggsError("fallo", `No pude descargar el video (respuesta ${r.status}). Las salidas de Higgsfield se borran a los 7 días.`);
    const b = new Uint8Array(await r.arrayBuffer());
    if (!b.length) throw new HiggsError("fallo", "El video descargado llegó vacío.");
    return b;
  }
  throw new HiggsError("fallo", "La descarga del video redirigió demasiadas veces.");
}

/** Todo el flujo: crear, esperar, bajar. */
export async function generarClip(c: HiggsCfg, p: PedidoClip, o: { esperaMs?: number } = {}): Promise<{ bytes: Uint8Array; requestId: string }> {
  const t = await crearClip(c, p), l = await esperarClip(c, t, o);
  return { bytes: await descargarClip(c, l.videoUrl), requestId: l.requestId };
}

// ---------- topes por corrida (módulo puro: el motor solo guarda el contador)
export interface GastoHiggs { clips: number; usd: number; /** Contador de la herramienta de terminal (créditos): mismo objeto, mismas ramas y subflujos. */ cli?: import("./higgsCli").GastoCorrida }
export interface TopesHiggs { maxClips: number; maxUsd: number }
/** `undefined` = se puede pedir; si no, el motivo en español. Se mira ANTES de llamar a la API. */
export function motivoTope(g: GastoHiggs, t: TopesHiggs, costo: number): string | undefined {
  if (t.maxClips >= 0 && g.clips >= t.maxClips) return `Tope de clips por corrida alcanzado (${g.clips} de ${t.maxClips}): este clip no se pidió. Súbelo en «pradera.higgsfield.maxClips» si lo necesitas.`;
  if (t.maxUsd >= 0 && g.usd + costo > t.maxUsd + 1e-9) return `Tope de gasto por corrida alcanzado (US$ ${g.usd.toFixed(2)} gastados + US$ ${costo.toFixed(2)} de este clip superan US$ ${t.maxUsd.toFixed(2)}): este clip no se pidió. Súbelo en «pradera.higgsfield.maxUsd» si lo necesitas.`;
  return undefined;
}
