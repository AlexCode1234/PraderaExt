/**
 * ELEVENLABS — voz, efectos de sonido, música y transcripción por la API pública (https://elevenlabs.io/docs/api-reference).
 *
 * Este archivo no depende de VS Code: recibe la llave como dato (la guarda SecretStorage, ver `Connections`) y la manda SOLO en el
 * encabezado `xi-api-key`. La llave nunca va en la URL, en el cuerpo, en un mensaje de error ni en el registro: todo texto que sale de aquí
 * pasa por `limpiar`, que la tapa aunque el servicio la repita en su respuesta.
 */
import { tapar, comprobarDestino } from "./llaves";
export const ELEVEN_BASE = "https://api.elevenlabs.io";
export const ELEVEN_MODELO = "eleven_multilingual_v2";
export const ELEVEN_STT = "scribe_v2";
export const ELEVEN_FORMATO = "mp3_44100_128";
export const ELEVEN_TEXTO_MAX = 5000;
export const ELEVEN_SFX_SEG: [number, number] = [0.5, 30];
/** SFX v3. `eleven_text_to_sound_v2` (el default de la API) está deprecado y se retira el 2027-03-01 (https://elevenlabs.io/docs/changelog, 2026-11-02 «SFX v3»; https://elevenlabs.io/docs/overview/models). */
export const ELEVEN_SFX_MODELO = "eleven_text_to_sound_v3";
export const ELEVEN_MUSICA_SEG: [number, number] = [3, 600];
export const ELEVEN_MUSICA_MODELO = "music_v2_5";
export const ELEVEN_MUSICA_FORMATO = "auto";
export const ELEVEN_STT_MAX_BYTES = 100 * 1024 * 1024;

export interface ElevenCfg { key: string; base?: string; timeoutMs?: number }

/** Tapa la llave (y cualquier cosa con forma de llave, también a medias: `sk_91fa4***5e68`) en un texto que va a salir. Ver src/runner/llaves.ts. */
export function limpiar(s: string, key?: string): string { return tapar(s, key); }

/** La dirección base: https siempre; http solo hacia este mismo equipo (pruebas con un servidor local). Así la llave no viaja en claro por la red. */
export function baseSegura(base?: string): string {
  const b = (base || ELEVEN_BASE).trim().replace(/\/+$/, "");
  let u: URL;
  try { u = new URL(b); } catch { throw new Error(`La dirección de ElevenLabs "${b}" no es válida.`); }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) throw new Error("La dirección de ElevenLabs debe empezar con https:// (la llave no se envía sin cifrar).");
  comprobarDestino("elevenlabs", b);              // barrera: la llave de ElevenLabs solo va a ElevenLabs (o a este equipo)
  return b;
}

/** Lo que el servicio dijo, ya clasificado: llave inválida · llave válida sin permiso para esa función · cuota agotada · otro. */
export interface FalloEleven { clase: "llave" | "permiso" | "cuota" | "limite" | "plan" | "otro"; status: number; permiso?: string; detalle: string }
export function clasificarFallo(status: number, cuerpo: string, key?: string): FalloEleven {
  let est = "", msg = "";
  try {
    const j = JSON.parse(cuerpo) as { detail?: unknown; message?: unknown; error?: unknown };
    const d = j.detail ?? j.message ?? j.error;
    if (typeof d === "string") msg = d;
    else if (Array.isArray(d)) msg = String((d[0] as { msg?: unknown })?.msg ?? "");
    else if (d && typeof d === "object") { est = String((d as { status?: unknown }).status ?? ""); msg = String((d as { message?: unknown }).message ?? ""); }
  } catch { msg = cuerpo.slice(0, 160); }
  const detalle = limpiar(msg, key).replace(/\s+/g, " ").trim().slice(0, 200), todo = `${est} ${msg}`.toLowerCase();
  const permiso = /missing[_ ]permission|permission/.test(todo) ? (/permission[s]?\s+([a-z_]+)/.exec(msg.toLowerCase())?.[1] ?? /([a-z]+_(?:read|write))/.exec(msg.toLowerCase())?.[1]) : undefined;
  if (/missing[_ ]permission/.test(todo) || (/permission/.test(todo) && (status === 401 || status === 403))) return { clase: "permiso", status, ...(permiso ? { permiso } : {}), detalle };
  if (/quota/.test(todo) || status === 402 && /credit|quota|character/.test(todo)) return { clase: "cuota", status, detalle };
  if (status === 402) return { clase: "plan", status, detalle };
  if (status === 429) return { clase: "limite", status, detalle };
  if (status === 401 || /invalid[_ ]api[_ ]key|invalid_key/.test(todo)) return { clase: "llave", status, detalle };
  return { clase: "otro", status, detalle };
}

/** Mensaje en español para un error HTTP del servicio. Distingue llave inválida, llave válida sin permiso, cuota agotada y límite de uso. */
export function mensajeHttp(status: number, cuerpo: string, key?: string): string {
  const f = clasificarFallo(status, cuerpo, key), extra = f.detalle ? ` (${f.detalle})` : "";
  if (f.clase === "permiso") return `La llave de ElevenLabs es válida, pero no tiene permiso para esta función${f.permiso ? ` («${f.permiso}»)` : ""}. Actívalo en elevenlabs.io → Developers → API keys, o usa una llave sin restricciones.${extra}`;
  if (f.clase === "cuota") return `Se agotó la cuota de tu plan de ElevenLabs (caracteres o créditos): la llave está bien. Espera la renovación o sube de plan.${extra}`;
  if (f.clase === "llave") return `ElevenLabs rechazó la llave (${status}): no existe, está mal copiada o fue desactivada. Vuelve a ponerla en Tools y MCP → Conexiones → «Clave».`;
  if (status === 403) return `ElevenLabs no permite esto con tu llave o tu plan (403): puede ser una restricción de permisos o de dirección IP de la llave.${extra}`;
  if (status === 402) return `Tu plan de ElevenLabs no incluye esta función o se acabó el saldo (402).${extra}`;
  if (status === 404) return `ElevenLabs no encontró lo pedido (404): revisa el id de la voz.${extra}`;
  if (status === 422) return `ElevenLabs no aceptó los datos (422).${extra || " Revisa el texto, la voz y el modelo."}`;
  if (status === 429) return `ElevenLabs está limitando las solicitudes o se agotó tu cupo (429): espera un rato o revisa tu plan.${extra}`;
  if (status >= 500) return `ElevenLabs tuvo un problema de su lado (${status}): intenta de nuevo en unos minutos.${extra}`;
  return `ElevenLabs respondió ${status}.${extra}`;
}

export class ErrorEleven extends Error { constructor(msg: string, readonly fallo: FalloEleven) { super(msg); this.name = "ErrorEleven"; } }
async function llamar(cfg: ElevenCfg, ruta: string, init: { json?: unknown; form?: FormData; get?: boolean }, que: string): Promise<{ bytes: Buffer; tipo: string }> {
  if (!cfg.key?.trim()) throw new Error("Falta la llave de ElevenLabs. Ponla en Tools y MCP → Conexiones → «Clave» de la conexión ElevenLabs.");
  const base = baseSegura(cfg.base), ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), cfg.timeoutMs ?? 180_000);
  try {
    const headers: Record<string, string> = { "xi-api-key": cfg.key.trim() };
    if (init.json !== undefined) headers["content-type"] = "application/json";
    let res: Response;
    try { res = await fetch(base + ruta, init.get ? { method: "GET", headers, signal: ctl.signal } : { method: "POST", headers, body: init.form ?? JSON.stringify(init.json), signal: ctl.signal }); }
    catch (e) {
      if ((e as Error).name === "AbortError") throw new Error(`ElevenLabs no respondió a tiempo al ${que}.`);
      throw new Error(`No pude conectar con ElevenLabs para ${que}: ${limpiar((e as Error).message, cfg.key)}`);
    }
    if (!res.ok) { const cuerpo = await res.text().catch(() => ""); throw new ErrorEleven(mensajeHttp(res.status, cuerpo, cfg.key), clasificarFallo(res.status, cuerpo, cfg.key)); }
    return { bytes: Buffer.from(await res.arrayBuffer()), tipo: res.headers.get("content-type") ?? "" };
  } finally { clearTimeout(timer); }
}
const audio = (r: { bytes: Buffer; tipo: string }, que: string, key: string): Buffer => {
  if (!r.bytes.length) throw new Error(`ElevenLabs devolvió un audio vacío al ${que}.`);
  if (/json|text/i.test(r.tipo)) throw new Error(`ElevenLabs no devolvió audio al ${que}: ${limpiar(r.bytes.toString("utf8").slice(0, 160), key)}`);
  return r.bytes;
};

/** Texto a voz: POST /v1/text-to-speech/{voice_id}?output_format=mp3_44100_128 con {text, model_id}. */
export type InterpretacionEleven = { speed: number; stability: number; style: number };
export async function elevenVoz(cfg: ElevenCfg, o: { voiceId: string; text: string; model?: string; interpretacion?: InterpretacionEleven }): Promise<{ bytes: Buffer; ext: ".mp3" }> {
  const voz = String(o.voiceId ?? "").trim();
  if (!/^[A-Za-z0-9]{6,40}$/.test(voz)) throw new Error("Falta el id de la voz de ElevenLabs (o no es válido): ponlo en la conexión («Voz por defecto») o en el campo «Nombre de la voz».");
  if (!o.text?.trim()) throw new Error("Falta el texto que hay que narrar.");
  if (o.text.length > ELEVEN_TEXTO_MAX) throw new Error(`El texto es demasiado largo para ElevenLabs (${o.text.length} caracteres; máximo ${ELEVEN_TEXTO_MAX}).`);
  const r = await llamar(cfg, `/v1/text-to-speech/${encodeURIComponent(voz)}?output_format=${ELEVEN_FORMATO}`, { json: {
    text: o.text, model_id: o.model?.trim() || ELEVEN_MODELO,
    ...(o.interpretacion ? { voice_settings: o.interpretacion } : {}),
  } }, "narrar");
  return { bytes: audio(r, "narrar", cfg.key), ext: ".mp3" };
}

/** Efecto de sonido: POST /v1/sound-generation con {text, model_id, duration_seconds?, prompt_influence?, loop?}. */
export async function elevenSfx(cfg: ElevenCfg, o: { text: string; seconds?: number; model?: string; prompt_influence?: number; loop?: boolean }): Promise<{ bytes: Buffer; ext: ".mp3" }> {
  if (!o.text?.trim()) throw new Error("Falta describir el efecto de sonido.");
  if (o.text.length > 450) throw new Error("La descripción del efecto es demasiado larga (máximo 450 caracteres).");
  if (o.prompt_influence !== undefined && !(o.prompt_influence >= 0 && o.prompt_influence <= 1)) throw new Error(`La influencia del prompt debe estar entre 0 y 1 (llegó ${o.prompt_influence}).`);
  const body: Record<string, unknown> = { text: o.text.trim(), model_id: o.model?.trim() || ELEVEN_SFX_MODELO };
  if (o.prompt_influence !== undefined) body.prompt_influence = o.prompt_influence;
  if (o.loop !== undefined) body.loop = o.loop;
  if (o.seconds !== undefined && !Number.isNaN(o.seconds)) {
    if (!(o.seconds >= ELEVEN_SFX_SEG[0] && o.seconds <= ELEVEN_SFX_SEG[1])) throw new Error(`La duración del efecto debe estar entre ${ELEVEN_SFX_SEG[0]} y ${ELEVEN_SFX_SEG[1]} segundos (llegó ${o.seconds}).`);
    body.duration_seconds = o.seconds;
  }
  const r = await llamar(cfg, `/v1/sound-generation?output_format=${ELEVEN_FORMATO}`, { json: body }, "crear el efecto");
  return { bytes: audio(r, "crear el efecto", cfg.key), ext: ".mp3" };
}

export interface PedidoMusicaEleven { prompt: string; seconds: number; instrumental?: boolean; model?: string }
export function cuerpoMusica(o: PedidoMusicaEleven) {
  if (!o.prompt?.trim()) throw new Error("Falta describir la música.");
  if (o.prompt.trim().length > 4100) throw new Error("La descripción musical supera 4100 caracteres: resume las indicaciones sin cortarlas a mitad de frase.");
  if (!(o.seconds >= ELEVEN_MUSICA_SEG[0] && o.seconds <= ELEVEN_MUSICA_SEG[1])) throw new Error(`La música dura entre ${ELEVEN_MUSICA_SEG[0]} y ${ELEVEN_MUSICA_SEG[1]} segundos (llegó ${o.seconds}).`);
  return { prompt: o.prompt.trim(), music_length_ms: Math.round(o.seconds * 1000), force_instrumental: o.instrumental !== false, model_id: o.model?.trim() || ELEVEN_MUSICA_MODELO };
}
/** Music v2.5 explícito; auto devuelve el MP3 del modelo. Nunca se cambia de proveedor al fallar. */
export async function elevenMusica(cfg: ElevenCfg, o: PedidoMusicaEleven): Promise<{ bytes: Buffer; ext: ".mp3" }> {
  const r = await llamar(cfg, `/v1/music?output_format=${ELEVEN_MUSICA_FORMATO}`, { json: cuerpoMusica(o) }, "componer la música");
  return { bytes: audio(r, "componer la música", cfg.key), ext: ".mp3" };
}

export async function elevenPartitura(cfg: ElevenCfg, plan: ReturnType<typeof import("./partitura").leerPartitura>): Promise<Buffer> {
  const r = await llamar(cfg, `/v1/music?output_format=${ELEVEN_MUSICA_FORMATO}`, {
    json: { model_id: ELEVEN_MUSICA_MODELO, composition_plan: plan },
  }, "componer por escenas");
  return audio(r, "componer por escenas", cfg.key);
}

export interface VozEleven { id: string; name: string; categoria?: string; idioma?: string; preview?: string }
/** 0.24.1: hosts de donde ElevenLabs sirve la vista previa pública de cada voz. Solo se acepta https hacia ellos (el panel la reproduce tal cual; Pradera no sintetiza nada). */
export const HOSTS_VISTA_PREVIA = ["storage.googleapis.com", "elevenlabs.io", "elevenlabs.com"];
export function vistaPreviaSegura(v: unknown): string | undefined {
  try { const u = new URL(String(v ?? "")); if (u.protocol !== "https:" || u.username || u.password || u.href.length > 400) return undefined;
    return HOSTS_VISTA_PREVIA.some(h => u.hostname === h || u.hostname.endsWith("." + h)) ? u.href : undefined; } catch { return undefined; }
}
/** Las voces de la cuenta: GET /v1/voices (la llave va solo en el encabezado). Ordenadas por nombre; sin id válido se descartan. */
export async function elevenVoces(cfg: ElevenCfg): Promise<VozEleven[]> {
  const r = await llamar(cfg, "/v1/voices", { get: true }, "pedir las voces");
  let j: { voices?: Array<{ voice_id?: string; name?: string; category?: string; preview_url?: string; labels?: Record<string, string>; verified_languages?: Array<{ language?: string }> }> };
  try { j = JSON.parse(r.bytes.toString("utf8")); } catch { throw new Error("ElevenLabs devolvió una lista de voces que no pude leer."); }
  return (j.voices ?? []).filter(v => /^[A-Za-z0-9]{6,40}$/.test(String(v.voice_id ?? "")) && String(v.name ?? "").trim())
    .map(v => ({ id: String(v.voice_id), name: String(v.name).trim().slice(0, 60), ...(v.category ? { categoria: String(v.category) } : {}), ...((v.labels?.language || v.verified_languages?.[0]?.language) ? { idioma: String(v.labels?.language ?? v.verified_languages?.[0]?.language) } : {}), ...(vistaPreviaSegura(v.preview_url) ? { preview: vistaPreviaSegura(v.preview_url) } : {}) }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
}

export interface PruebaEleven { ok: boolean; clase?: FalloEleven["clase"] | "red"; mensaje?: string; modelos?: number }
/**
 * «Probar» una conexión ElevenLabs: GET /v1/models con `xi-api-key` (https://elevenlabs.io/docs/api-reference/models/list). Es de SOLO LECTURA y no gasta caracteres.
 * Ojo: /v1/user/subscription NO sirve de prueba (con llaves restringidas responde sin verificar permisos). Nunca llama al modelo de texto de otro proveedor.
 */
export async function elevenProbar(cfg: ElevenCfg): Promise<PruebaEleven> {
  try {
    const r = await llamar({ ...cfg, timeoutMs: cfg.timeoutMs ?? 20_000 }, "/v1/models", { get: true }, "probar la llave");
    let n: number | undefined; try { const j = JSON.parse(r.bytes.toString("utf8")); if (Array.isArray(j)) n = j.length; } catch { /* la respuesta no se lee: la llave sirvió igual */ }
    return { ok: true, ...(n !== undefined ? { modelos: n } : {}) };
  } catch (e) {
    const m = limpiar((e as Error).message, cfg.key), f = e instanceof ErrorEleven ? e.fallo : undefined;
    return { ok: false, clase: f?.clase ?? (/No pude conectar|no respondió a tiempo/.test(m) ? "red" : "otro"), mensaje: /No pude conectar|no respondió a tiempo/.test(m) ? `Sin conexión con ElevenLabs: ${m.replace(/^No pude conectar con ElevenLabs para [^:]+: /, "")}. Revisa tu internet (o la dirección de la conexión).` : m };
  }
}

export interface Transcripcion { texto: string; idioma: string; palabras: Array<{ texto: string; inicio: number; fin: number }>; /** Solo con `eventos: true`: sonidos que no son habla (risas, aplausos, música…) como «(laughter)». */ eventos?: Array<{ texto: string; inicio: number; fin: number }> }
/** Transcribir: POST /v1/speech-to-text (multipart) con model_id, file y language_code?. */
export async function elevenTranscribir(cfg: ElevenCfg, o: { bytes: Buffer; nombre: string; model?: string; language?: string; eventos?: boolean }): Promise<Transcripcion> {
  if (!o.bytes.length) throw new Error("El archivo de audio está vacío.");
  if (o.bytes.length > ELEVEN_STT_MAX_BYTES) throw new Error(`El archivo pesa demasiado para transcribirlo (máximo ${ELEVEN_STT_MAX_BYTES / 1048576} MB).`);
  const form = new FormData();
  form.append("model_id", o.model?.trim() || ELEVEN_STT);
  if (o.language?.trim()) form.append("language_code", o.language.trim());
  if (o.eventos) form.append("tag_audio_events", "true");   // https://elevenlabs.io/docs/api-reference/speech-to-text/convert: etiqueta (laughter), (footsteps)… como palabras de tipo audio_event
  form.append("file", new Blob([new Uint8Array(o.bytes)]), o.nombre.replace(/[^\w.-]/g, "_") || "audio");
  const r = await llamar(cfg, "/v1/speech-to-text", { form }, "transcribir");
  let j: { text?: string; language_code?: string; words?: Array<{ text?: string; type?: string; start?: number; end?: number }> };
  try { j = JSON.parse(r.bytes.toString("utf8")); } catch { throw new Error("ElevenLabs devolvió una transcripción que no pude leer."); }
  const t = (w: { text?: string; start?: number; end?: number }) => ({ texto: String(w.text ?? ""), inicio: Number(w.start) || 0, fin: Number(w.end) || 0 });
  return { texto: String(j.text ?? "").trim(), idioma: String(j.language_code ?? ""), palabras: (j.words ?? []).filter(w => w.type === undefined || w.type === "word").map(t), ...(o.eventos ? { eventos: (j.words ?? []).filter(w => w.type === "audio_event").map(t) } : {}) };
}
