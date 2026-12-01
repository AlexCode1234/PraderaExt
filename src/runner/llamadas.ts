/**
 * LIBRO DE LLAMADAS A LA IA de una ejecución (2026-11-22): cada llamada del motor (tarjetas, Director de video y sus roles, animador, ojo) anota modelo, tokens y costo; al terminar
 * la ejecución se escribe `llamadas/<id de ejecución>.json` con el total y el desglose POR MODELO. Antes solo la traza de la tarjeta suelta traía `costUsd` y el Director (decenas de
 * llamadas dentro de un solo paso) no dejaba costo en ningún lado. Módulo puro: el motor llama `anotar` y `resumir`.
 */
export interface LlamadaIA { at: string; conexion: string; modelo: string; ms: number; tokens?: { input?: number; output?: number; cacheRead?: number; cacheWrite?: number }; costUsd?: number }
export interface ResumenModelo { llamadas: number; input: number; output: number; cacheRead: number; cacheWrite: number; usd: number; sinCosto: number }
export interface ResumenLlamadas { llamadas: number; usd: number; sinCosto: number; porModelo: Record<string, ResumenModelo> }

/** La llamada tal como la devolvió la conexión (`LlmResult`) → una fila del libro. */
export function filaDeLlamada(r: { connection?: string; model?: string; ms?: number; tokens?: LlamadaIA["tokens"]; costUsd?: number }, id: string, modeloPedido: string | undefined, at = new Date()): LlamadaIA {
  return { at: at.toISOString(), conexion: r.connection || id, modelo: r.model || modeloPedido || "(por defecto)", ms: r.ms ?? 0, ...(r.tokens ? { tokens: r.tokens } : {}), ...(typeof r.costUsd === "number" && Number.isFinite(r.costUsd) ? { costUsd: r.costUsd } : {}) };
}
/** Suma por modelo (clave «conexión/modelo»); las llamadas sin costo informado (Codex, locales) se cuentan aparte en `sinCosto`, nunca como 0 USD. */
export function resumirLlamadas(lista: readonly LlamadaIA[]): ResumenLlamadas {
  const porModelo: Record<string, ResumenModelo> = {};
  let usd = 0, sinCosto = 0;
  for (const l of lista) {
    const k = `${l.conexion}/${l.modelo}`, m = (porModelo[k] ??= { llamadas: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, usd: 0, sinCosto: 0 });
    m.llamadas++; m.input += l.tokens?.input ?? 0; m.output += l.tokens?.output ?? 0; m.cacheRead += l.tokens?.cacheRead ?? 0; m.cacheWrite += l.tokens?.cacheWrite ?? 0;
    if (typeof l.costUsd === "number") { m.usd += l.costUsd; usd += l.costUsd; } else { m.sinCosto++; sinCosto++; }
  }
  for (const m of Object.values(porModelo)) m.usd = Math.round(m.usd * 1e6) / 1e6;
  return { llamadas: lista.length, usd: Math.round(usd * 1e6) / 1e6, sinCosto, porModelo };
}
