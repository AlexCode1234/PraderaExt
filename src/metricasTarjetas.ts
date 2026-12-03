import { llmDePaso, sumarLlmModelos, sumarLlmTotales } from "./llmAcum";
import { costoTarifado } from "./tarifasIA";
import type { MetricasTarjeta, RunRecord, RunStepRecord } from "./types";

export function medirTarjeta(map: Map<string, MetricasTarjeta>, ruta: string, paso: Pick<RunStepRecord, "id" | "title" | "kind" | "status" | "ms" | "skipped" | "llm" | "llmTotal" | "llmPorModelo">, herramientas = 0, creditosHiggs?: number): void {
  if (paso.skipped) return;
  const clave = JSON.stringify([ruta, paso.id]);
  let m = map.get(clave);
  if (!m) {
    m = { ruta, id: paso.id, title: paso.title, kind: paso.kind, veces: 0, ms: 0, maxMs: 0, errores: 0, herramientas: 0 };
    map.set(clave,m);
  }
  m.veces++;
  if (creditosHiggs !== undefined) m.creditosHiggs = (m.creditosHiggs ?? 0) + creditosHiggs;
  m.ms += paso.ms;
  m.maxMs = Math.max(m.maxMs, paso.ms);
  if (paso.status === "error") m.errores++;
  m.herramientas += herramientas + (paso.llm?.tools?.length ?? 0);
  if (paso.llm?.skills?.length) m.skills = [...new Set([...(m.skills ?? []), ...paso.llm.skills])];
  const a = llmDePaso(paso);
  if (!a) return;
  if (m.llmTotal) sumarLlmTotales(m.llmTotal, a.total);
  else m.llmTotal = { ...a.total };
  sumarLlmModelos(m.llmPorModelo ??= [], a.porModelo);
}

export function metricasDeCorrida(corrida: RunRecord): MetricasTarjeta[] {
  if (corrida.metricasTarjetas) return corrida.metricasTarjetas.map(m => {
    const sinMedir = m.kind === "image" && !m.llmTotal ? m.veces - m.errores : 0;
    return { ...m, ...(sinMedir > 0 ? { llmTotal: { llamadas: sinMedir, sinCosto: sinMedir, sinTokens: sinMedir, ms: m.ms } }
      : estimarTarjetaGuardada(m, corrida.at)) };
  });
  const mapa = new Map<string, MetricasTarjeta>();
  for (const paso of corrida.steps) {
    const sinMedir = paso.kind === "image" && paso.status === "ok" && !paso.llmTotal && !paso.llm;
    medirTarjeta(mapa, corrida.flow ?? "", { ...paso, ...(sinMedir ? { llmTotal: { llamadas: 1, sinCosto: 1, sinTokens: 1, ms: paso.ms } }
      : estimarTarjetaGuardada(paso, corrida.at)) });
  }
  return [...mapa.values()];
}

/** Completa una llamada histórica con modelo y uso completos, sin reescribir el registro original. */
export function estimarTarjetaGuardada(paso: Pick<RunStepRecord, "llmTotal" | "llmPorModelo"> & Partial<Pick<RunStepRecord, "llm">>, at: string) {
  const total = paso.llmTotal, modelo = paso.llmPorModelo?.[0];
  if (total?.llamadas !== 1 || total.sinCosto !== 1 || total.costUsd !== undefined || paso.llmPorModelo?.length !== 1 || !modelo) return;
  const usd = costoTarifado([], modelo.connection, modelo.model, {
    input: total.tokensIn, output: total.tokensOut, cacheRead: total.cacheRead, cacheWrite: total.cacheWrite,
  }, at);
  if (usd === undefined) return;
  return {
    llmTotal: { ...total, costUsd: usd, estimadoUsd: usd, sinCosto: 0 },
    llmPorModelo: [{ ...modelo, costUsd: usd, estimadoUsd: usd, sinCosto: 0 }],
    ...(paso.llm ? { llm: { ...paso.llm, costUsd: usd, costoEstimado: true } } : {}),
  };
}
