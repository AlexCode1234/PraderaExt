/** Utilidades comunes de los conectores: petición con tope de tiempo, errores en español y ocultamiento de secretos. */

/** Quita de un texto los valores secretos (token, URL de webhook, claves…). */
export function scrub(text: string, secrets: string[]): string { let t = text; for (const s of secrets) if (s && s.length >= 4) t = t.split(s).join("••••"); return t; }
export const clip = (s: string, n = 200) => (s.length > n ? s.slice(0, n) + "…" : s);

/** Error de un conector: mensaje ya en español y sin secretos. */
export class ConnError extends Error { constructor(msg: string, readonly status?: number) { super(msg); this.name = "ConnError"; } }

/** fetch (el de globalThis, para poder sustituirlo en pruebas) con tope de 30 s y errores de red legibles. */
export async function call(service: string, url: string, init: RequestInit, secrets: string[], timeoutMs = 30_000): Promise<Response> {
  try { return await globalThis.fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(timeoutMs) }); }
  catch (e) {
    const m = e instanceof Error ? e.message : String(e), cause = (e as { cause?: { code?: string; message?: string } } | undefined)?.cause;
    const timeout = /abort|timeout/i.test(m) || (e as { name?: string }).name === "TimeoutError";
    throw new ConnError(scrub(timeout ? `${service} no respondió a tiempo. Revisa tu conexión a internet e inténtalo de nuevo.` : `No pude conectar con ${service}: ${cause?.code ?? cause?.message ?? m}. Revisa tu conexión a internet.`, secrets));
  }
}
export interface Body { text: string; json: any }   // eslint-disable-line @typescript-eslint/no-explicit-any
export async function body(res: Response): Promise<Body> {
  const text = await res.text().catch(() => "");
  let json: any = undefined;                         // eslint-disable-line @typescript-eslint/no-explicit-any
  if (text && /^\s*[\[{]/.test(text)) { try { json = JSON.parse(text); } catch { /* texto */ } }
  return { text, json };
}
/** Mensaje corto que trae la respuesta de error de cualquier API (description, error.message, message…). */
export function detailOf(b: Body): string {
  const j = b.json;
  const m = j ? (typeof j.error === "string" ? j.error : j.error?.message) ?? j.description ?? j.message ?? (Array.isArray(j.errors) ? j.errors.map((x: { message?: string }) => x.message).filter(Boolean).join("; ") : "") : b.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return clip(String(m ?? ""), 220);
}
/** Error estándar por código HTTP. `hints` reemplaza el mensaje de un código concreto con uno más útil. */
export function httpError(service: string, accountName: string, status: number, b: Body, secrets: string[], hints: Partial<Record<number, string>> = {}): ConnError {
  const d = detailOf(b), tail = d ? ` (${d})` : "";
  let msg: string;
  if (hints[status]) msg = hints[status]!;
  else if (status === 401) msg = `${service} no aceptó las credenciales de la cuenta «${accountName}» (401). Revisa la cuenta en Tools y MCP → Cuentas y vuelve a definir su clave.`;
  else if (status === 403) msg = `${service} negó el permiso (403)${tail}. Revisa que la cuenta «${accountName}» tenga acceso a lo que pides.`;
  else if (status === 404) msg = `${service} no encontró lo que pides (404)${tail}. Revisa el id o la dirección.`;
  else if (status === 429) msg = `${service} pide ir más despacio (429). Espera unos minutos o baja la frecuencia del flujo.`;
  else if (status >= 500) msg = `${service} tuvo un problema de su lado (${status}). Inténtalo de nuevo más tarde.`;
  else msg = `${service} respondió ${status}${tail || ": " + clip(b.text, 160)}`;
  return new ConnError(scrub(msg, secrets), status);
}
/** Valor de una tarjeta que debe ser un objeto JSON (puede llegar como texto ya interpolado). */
export function asObject(v: unknown, what: string): Record<string, unknown> {
  if (v == null || v === "") return {};
  if (typeof v === "string") { try { const j = JSON.parse(v); if (j && typeof j === "object" && !Array.isArray(j)) return j; } catch { /* abajo */ } throw new ConnError(`«${what}» debe ser un objeto JSON, por ejemplo {"nombre": "valor"}.`); }
  if (typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  throw new ConnError(`«${what}» debe ser un objeto JSON, por ejemplo {"nombre": "valor"}.`);
}
export const str = (v: unknown) => (v == null ? "" : typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v));
export const num = (v: unknown, d: number, min = 1, max = 1000) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= min ? Math.min(n, max) : d; };
export const truthyVal = (v: unknown) => v === true || /^(true|1|si|sí|yes)$/i.test(String(v ?? "").trim());
