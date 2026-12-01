/**
 * Acumulado de las llamadas a la IA de UNA tarjeta (2026-11-27). Una tarjeta puede hacer muchas llamadas (el Director de producción: directores,
 * crítico, juez, correcciones, animador); `llm` guarda solo la última traza y por eso el gasto salía subestimado. Aquí se suman TODAS, por tarjeta
 * y por modelo. Puro (sin vscode): lo usan el motor y el inspector. Un costo o unos tokens que el proveedor no informó quedan AUSENTES: nunca se suman como 0.
 */
import type { LlmTrace, LlmUsage, LlmTotal, LlmPorModelo, RunStepRecord } from "./types";

export interface LlmAcc { total: LlmTotal; porModelo: LlmPorModelo[] }
const num = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const sum = (a: number | undefined, b: number | undefined): number | undefined => (num(a) || num(b) ? (num(a) ? a : 0) + (num(b) ? b : 0) : undefined);
const tieneTokens = (u?: LlmUsage): boolean => !!u && (num(u.input) || num(u.output) || num(u.cacheRead) || num(u.cacheWrite));

/** Suma una traza (una llamada, o las `rounds` de un bucle de herramientas) al acumulado de la tarjeta. */
export function acumularLlm(acc: LlmAcc | undefined, t: LlmTrace, llamadas?: number): LlmAcc {
  const n = Math.max(1, Math.floor(llamadas ?? t.rounds ?? 1)), informed = tieneTokens(t.tokens), costed = num(t.costUsd);
  const a: LlmAcc = acc ?? { total: { llamadas: 0, sinCosto: 0, ms: 0 }, porModelo: [] };
  const sumar = <T extends LlmTotal | LlmPorModelo>(x: T): T => {
    x.llamadas += n; x.ms !== undefined && (x.ms += num(t.ms) ? t.ms : 0);
    x.tokensIn = sum(x.tokensIn, t.tokens?.input); x.tokensOut = sum(x.tokensOut, t.tokens?.output);
    if (!informed) x.sinTokens = (x.sinTokens ?? 0) + n;
    if (costed) x.costUsd = sum(x.costUsd, t.costUsd); else x.sinCosto += n;
    return x;
  };
  const tot = sumar(a.total);
  tot.cacheRead = sum(tot.cacheRead, t.tokens?.cacheRead); tot.cacheWrite = sum(tot.cacheWrite, t.tokens?.cacheWrite);
  for (const k of ["tokensIn", "tokensOut", "cacheRead", "cacheWrite", "costUsd"] as const) if (tot[k] === undefined) delete tot[k];
  const model = t.model || undefined;
  let m = a.porModelo.find(x => x.connection === t.connection && x.model === model);
  if (!m) { m = { connection: t.connection, ...(t.connectionName ? { connectionName: t.connectionName } : {}), ...(model ? { model } : {}), llamadas: 0, sinCosto: 0 }; a.porModelo.push(m); }
  sumar(m);
  for (const k of ["tokensIn", "tokensOut", "costUsd"] as const) if (m[k] === undefined) delete m[k];
  return a;
}

/** El acumulado de una tarjeta: el guardado si existe; en corridas viejas (solo `llm`, la última llamada) se arma desde ahí. */
export function llmDePaso(s: Pick<RunStepRecord, "llm" | "llmTotal" | "llmPorModelo">): LlmAcc | undefined {
  if (s.llmTotal && s.llmTotal.llamadas > 0) return { total: s.llmTotal, porModelo: s.llmPorModelo?.length ? s.llmPorModelo : s.llm ? acumularLlm(undefined, s.llm).porModelo : [] };
  return s.llm ? acumularLlm(undefined, s.llm) : undefined;
}
