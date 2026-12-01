/**
 * Aviso de ayuda del Modo Objetivo: cuando un objetivo pasa a «esperando» (pregunta, aprobación, dato, cuenta, sesión…), avisa a la persona por
 * WhatsApp o correo (`politicas.avisarA`) además del panel. Módulo PURO (sin VS Code): el canal y el reloj entran por parámetro.
 *  - Un aviso por espera (clave = `esperaDesde`); recordatorio único tras `recordarHoras` si sigue esperando.
 *  - El resultado (enviado/falló y por qué) es un `GoalAviso` para la traza; un fallo NUNCA lanza ni cambia la espera.
 *  - El mensaje no lleva datos sensibles: sin llaves, sin direcciones con parámetros, texto recortado.
 */
import type { Goal, GoalAviso } from "../types";
import { enviarPorCanal, tipoCanal, type CanalAviso } from "../runner/avisoCanal";
import { normPoliticas } from "./objetivoRutas";

export const MAX_AVISOS = 20, TIMEOUT_AVISO_MS = 20_000;
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
/** ¿El destino sirve? Correo con forma de correo o teléfono con 8 a 15 dígitos (admite +, espacios, guiones y paréntesis). */
export function destinoValido(avisarA: string): boolean {
  const d = avisarA.trim();
  return d.includes("@") ? EMAIL.test(d) : /^\+?[\d\s().-]{8,24}$/.test(d) && (d.match(/\d/g)?.length ?? 0) >= 8 && (d.match(/\d/g)?.length ?? 0) <= 15;
}
const una = (t: unknown, n: number) => {
  const s = String(t ?? "").replace(/\s+/g, " ").trim()
    .replace(/(https?:\/\/[^\s?#]+)[^\s]*/gi, "$1")                              // sin parámetros de la dirección
    .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]{8,}/gi, "$1 «oculto»")
    .replace(/\b(?:sk|pk|ghp|gho|xox[abp]|AKIA)[-_A-Za-z0-9]{12,}\b/g, "«oculto»")
    .replace(/\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{28,}\b/g, "«oculto»");       // cadenas largas mezcladas: parecen llaves
  return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s;
};
/** Qué pide el objetivo, en una línea. */
export function quePide(g: Goal): string {
  const base = g.esperaTipo === "pregunta" ? g.pregunta || g.pedir?.motivo || g.motivo
    : g.esperaTipo === "codigo" ? "aprobar o rechazar código que escribió (no se ejecuta sin tu OK)"
    : g.esperaTipo === "publicacion" ? "revisar la pieza antes de publicarla"
    : g.esperaTipo === "cuenta" ? "crear una cuenta o conexión que le falta"
    : g.esperaTipo === "sesion" ? "iniciar sesión en la IA"
    : g.esperaTipo === "navegador" ? "tu ayuda en el navegador (sesión o permiso)"
    : g.motivo;
  return una(base || "tu ayuda para seguir", 160);
}
export function mensajeAviso(botNombre: string, g: Goal, tipo: GoalAviso["tipo"]): string {
  return `${una(botNombre, 60) || "Un bot"}${tipo === "recordatorio" ? " sigue esperándote" : " necesita tu ayuda"}.\nObjetivo: ${una(g.text, 140)}\nPide: ${quePide(g)}\nPara responder, abre Pradera en VS Code y entra al bot.`;
}
/** Qué corresponde enviar ahora para la espera actual: el aviso, el recordatorio (ya venció) o nada. */
export function pendienteDeAviso(g: Goal, ahora: number): GoalAviso["tipo"] | undefined {
  if (g.estado !== "esperando" || !g.esperaTipo || !g.esperaDesde) return undefined;
  const p = normPoliticas(g.politicas);
  if (!p.avisarA) return undefined;
  const mios = (g.avisos ?? []).filter(a => a.desde === g.esperaDesde);
  if (!mios.some(a => a.tipo === "aviso")) return "aviso";
  if (p.recordarHoras && !mios.some(a => a.tipo === "recordatorio") && ahora >= Date.parse(g.esperaDesde) + p.recordarHoras * 3_600_000) return "recordatorio";
  return undefined;
}
/** Milisegundos hasta el recordatorio de la espera actual (0 si ya venció; undefined si no hay uno por mandar). */
export function msHastaRecordatorio(g: Goal, ahora: number): number | undefined {
  if (g.estado !== "esperando" || !g.esperaTipo || !g.esperaDesde) return undefined;
  const p = normPoliticas(g.politicas), mios = (g.avisos ?? []).filter(a => a.desde === g.esperaDesde);
  if (!p.avisarA || !p.recordarHoras || !mios.some(a => a.tipo === "aviso") || mios.some(a => a.tipo === "recordatorio")) return undefined;
  return Math.max(0, Date.parse(g.esperaDesde) + p.recordarHoras * 3_600_000 - ahora);
}
export interface DepsAviso { canal?: CanalAviso; botNombre: string; ahora?: () => number; timeoutMs?: number }
/** Envía el aviso (o recordatorio) y devuelve el registro para la traza. Nunca lanza: un fallo queda como `ok: false` con el motivo. */
export async function enviarAviso(g: Goal, tipo: GoalAviso["tipo"], d: DepsAviso): Promise<GoalAviso> {
  const avisarA = normPoliticas(g.politicas).avisarA ?? "", at = new Date((d.ahora ?? Date.now)()).toISOString();
  const base = { at, desde: g.esperaDesde ?? at, tipo, espera: g.esperaTipo ?? "pregunta" } as const;
  if (!avisarA) return { ...base, ok: false, error: "sin destino" };
  const canal = tipoCanal(avisarA);
  if (!destinoValido(avisarA)) return { ...base, canal, ok: false, error: canal === "correo" ? "el correo de aviso no tiene forma de correo" : "el teléfono de aviso no parece un número (8 a 15 dígitos)" };
  if (!d.canal) return { ...base, canal, ok: false, error: "no hay canal de aviso configurado" };
  const asunto = `${una(d.botNombre, 60) || "Un bot"} ${tipo === "recordatorio" ? "sigue esperándote" : "necesita tu ayuda"}`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([enviarPorCanal(d.canal, avisarA, asunto, mensajeAviso(d.botNombre, g, tipo)),
      new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error("el envío no respondió a tiempo")), d.timeoutMs ?? TIMEOUT_AVISO_MS); })]);
    return { ...base, canal, ok: true };
  } catch (e) { return { ...base, canal, ok: false, error: una(e instanceof Error ? e.message : String(e), 200) || "falló el envío" }; }
  finally { if (timer) clearTimeout(timer); }
}
export const anotarAviso = (g: Goal, a: GoalAviso): Goal => ({ ...g, avisos: [...(g.avisos ?? []), a].slice(-MAX_AVISOS) });
/**
 * El gancho que usa el bucle del objetivo (`ObjetivoDeps.avisarEspera`): avisa SOLO si esta espera aún no tiene aviso; `alEnviar` recibe el objetivo con el aviso
 * ya anotado (el host programa ahí el recordatorio). Un fallo de envío vuelve como registro `ok: false`, nunca como excepción.
 */
export const avisadorDeEspera = (deps: () => DepsAviso, alEnviar?: (g: Goal) => void) => async (g: Goal): Promise<GoalAviso | undefined> => {
  const d = deps();
  if (pendienteDeAviso(g, (d.ahora ?? Date.now)()) !== "aviso") return undefined;
  const av = await enviarAviso(g, "aviso", d);
  try { alEnviar?.(anotarAviso(g, av)); } catch { /* programar el recordatorio no puede tumbar el aviso */ }
  return av;
};
