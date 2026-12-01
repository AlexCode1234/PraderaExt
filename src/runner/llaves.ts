/**
 * 0.23.3 — dos barreras sobre las llaves de las conexiones por API (módulo puro, sin VS Code):
 *  1. `tapar`: todo mensaje que sale hacia el panel o los registros pasa por aquí. Tapa la llave conocida, cualquier cosa con forma de llave
 *     (también las que el proveedor devuelve a medias: `sk_91fa4*****5e68`) y las cabeceras de autenticación. No deja NINGÚN fragmento.
 *  2. `comprobarDestino`: la función que arma una petición con llave recibe el TIPO de la conexión y la base a la que va, y rechaza una combinación incoherente
 *     (una llave de ElevenLabs hacia el host de OpenAI, una de OpenAI hacia ElevenLabs…). Así un error de dispatch no puede mandar la llave a otro proveedor.
 */
import type { PruebaConexion } from "../types";
export type TipoLlave = "anthropic" | "openai" | "elevenlabs";

const MARCAS_LLAVE = /\b(?:sk|pk|rk|ghp|gho|ghs|glpat|xox[abp]|xi)[-_](?!api-key\b)[A-Za-z0-9_*.•…-]{4,}/gi;
const AUTORIZACION = /\b(bearer|basic)\s+[A-Za-z0-9._~+/=*•-]{6,}/gi;
const CABECERA = /\b(xi-api-key|x-api-key|authorization|api[_-]?key)(["']?\s*[:=]\s*["']?)(?!«llave»)[^\s"',;]{4,}/gi;
const COLA_ENMASCARADA = /\*{4,}[A-Za-z0-9_-]{0,12}/g;

/** Tapa llaves en un texto que va a salir. `conocidas` = llaves reales de esa conexión (se tapan enteras y, si el texto trae un trozo de ≥ 6 caracteres de ellas, ese trozo). */
export function tapar(texto: unknown, ...conocidas: Array<string | undefined>): string {
  let t = String(texto ?? "");
  for (const k of conocidas) {
    if (!k || k.length < 4) continue;
    t = t.split(k).join("«llave»");
    if (k.length >= 12) { const ini = k.slice(0, 6), fin = k.slice(-6); t = t.split(ini).join("«llave»").split(fin).join("«llave»"); }
  }
  t = t.replace(AUTORIZACION, (_m, n: string) => `${n} «llave»`);
  t = t.replace(CABECERA, (_m, n: string, sep: string) => `${n}${sep}«llave»`);
  t = t.replace(MARCAS_LLAVE, "«llave»");
  t = t.replace(COLA_ENMASCARADA, "«llave»");
  return t.replace(/(«llave»\s*){2,}/g, "«llave»");
}

/** El proveedor dueño de un host conocido (o `undefined` si no es de ninguno de los tres). */
export function proveedorDeHost(host: string): TipoLlave | undefined {
  const h = host.toLowerCase();
  if (h === "openai.com" || h.endsWith(".openai.com")) return "openai";
  if (h === "anthropic.com" || h.endsWith(".anthropic.com")) return "anthropic";
  if (h === "elevenlabs.io" || h.endsWith(".elevenlabs.io")) return "elevenlabs";
  return undefined;
}
const esLocal = (host: string) => ["localhost", "127.0.0.1", "[::1]", "::1"].includes(host.toLowerCase()) || host.toLowerCase().endsWith(".localhost");
const NOMBRE_TIPO: Record<TipoLlave, string> = { anthropic: "Claude (Anthropic)", openai: "OpenAI o compatible", elevenlabs: "ElevenLabs" };

/** El tipo de llave que guarda una conexión (ElevenLabs por tipo o por proveedor; Anthropic por proveedor; el resto, API compatible con OpenAI). */
export function tipoDeLlave(c: { provider?: string; kind?: string }): TipoLlave {
  return c.kind === "elevenlabs" || c.provider === "elevenlabs" ? "elevenlabs" : c.provider === "anthropic" ? "anthropic" : "openai";
}

/**
 * Lanza si `urlOBase` no es un destino coherente para una llave de ese tipo:
 *  - un host de OTRO proveedor conocido se rechaza siempre;
 *  - ElevenLabs solo va a elevenlabs.io o a este mismo equipo (pruebas): jamás a un host cualquiera.
 * Anthropic y las APIs compatibles con OpenAI sí pueden usar un host propio (un proxy, OpenRouter, Ollama…).
 */
export function comprobarDestino(tipo: TipoLlave, urlOBase: string): void {
  let host: string;
  try { host = new URL(urlOBase).hostname; } catch { throw new Error(`La dirección «${tapar(urlOBase).slice(0, 80)}» no es válida.`); }
  const dueno = proveedorDeHost(host);
  if (dueno && dueno !== tipo) throw new Error(`Barrera de llaves: una conexión de ${NOMBRE_TIPO[tipo]} no puede enviar su llave a ${host} (es de ${NOMBRE_TIPO[dueno]}). Revisa la dirección de la conexión.`);
  if (tipo === "elevenlabs" && !dueno && !esLocal(host)) throw new Error(`Barrera de llaves: la llave de ElevenLabs solo se envía a elevenlabs.io, no a ${host}.`);
}

/** El aviso de una prueba de conexión, en palabras: una sola verdad por resultado (llave inválida, sin permiso, cuota, sin red, sesión, programa). Nunca lleva la llave. */
export function textoPrueba(r: PruebaConexion): string {
  if (r.estado === "conectada") return r.via === "estado" ? "Sesión iniciada (lo confirma el propio programa; no gastó cupo)." : r.via === "lectura" ? "La llave funciona (prueba de solo lectura, sin costo)." : "Conexión lista: respondió bien.";
  const m = tapar(r.mensaje ?? "");
  if (r.estado === "noEncontrado") return "No encontré el programa de esta conexión.";
  if (r.clase === "llave") return m || "La llave fue rechazada o falta: cámbiala con «Clave».";
  if (r.clase === "permiso") return m || "La llave es válida pero no tiene permiso para esta operación.";
  if (r.clase === "cuota" || r.clase === "limite") return m || "Se agotó la cuota o el límite de uso: la llave está bien.";
  if (r.clase === "red") return m || "Sin conexión: revisa tu internet.";
  if (r.estado === "sesion") return "La sesión no está iniciada o venció: usa «Iniciar sesión».";
  return `La prueba falló: ${m || "error"}`;
}
