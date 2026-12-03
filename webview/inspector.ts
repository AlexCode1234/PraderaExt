/**
 * Inspector de ejecuciones (0.20.0): se abre desde el historial del panel del bot.
 *  - Lista de ejecuciones (fecha, disparador, duración, ok/error) con el filtro «solo con error».
 *  - Detalle: línea de tiempo con barras de duración, estado y vuelta del ciclo; al abrir una tarjeta, sus entradas ya interpoladas, su salida (JSON y TABLA), su error
 *    y, si es de IA, el prompt de sistema, el de entrada, la respuesta, las herramientas llamadas, los tokens (entrada, salida, caché), el costo y el tiempo.
 *  - Totales por ejecución y por bot: tokens y costo, tiempo promedio, tasa de fallas.
 * La LÓGICA (agregados, tabla, agrupación por vuelta, vista vuelta a vuelta) y el HTML son funciones puras que se prueban sin navegador (test/observa.ts).
 * Todo valor que viene de una ejecución se escapa (`esc`): nunca se inyecta HTML. Solo variables del tema; textos en español.
 */
import type { LlmPorModelo, LlmTotal, LlmTrace, LlmUsage, RunRecord, RunStepRecord } from "../src/types";
import { llmDePaso, sumarLlmTotales } from "../src/llmAcum";
import { estimarTarjetaGuardada, metricasDeCorrida } from "../src/metricasTarjetas";
import { resultadoPublicacionRun } from "./resultadoPublicacionRun";

export const esc = (s: unknown): string => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const NI = "no informado";

// ---------------------------------------------------------------- formatos
export function fmtMs(ms: number | undefined): string {
  if (typeof ms !== "number" || !Number.isFinite(ms)) return "—";
  return ms < 1000 ? `${Math.round(ms)} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1).replace(".", ",")} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
}
/** Un número de tokens; si el proveedor no lo informó, «no informado» (nunca un 0 inventado). */
export const fmtTokens = (n: number | undefined): string => (typeof n === "number" ? n.toLocaleString("es-CL") : NI);
export const fmtCost = (c: number | undefined): string => (typeof c === "number" ? `US$ ${c > 0 && c < 0.000000005 ? c.toExponential(2) : c < 0.01 ? c.toFixed(8) : c.toFixed(4)}`.replace(".", ",") : NI);
export function fmtGastoIA(costo: number | undefined, llamadas: number, pendientes = 0, estimado?: number): string {
  if (!llamadas) return "N/A";
  if (costo === undefined) return "Pendiente de cobro o tarifa";
  const estimacion = estimado === undefined ? "" : estimado === costo ? " (estimado)" : ` · ${fmtCost(estimado)} estimados`;
  return fmtCost(costo) + estimacion + (pendientes ? ` · ${pendientes} pendientes` : "");
}
export const fmtDate = (iso: string): string => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" }); };
export const TRIGGER_TXT: Record<string, string> = { cron: "horario", manual: "a mano", folder: "carpeta", drop: "archivo arrastrado", onSave: "al guardar", webhook: "webhook", rss: "RSS", email: "correo", telegram: "Telegram", error: "flujo de error" };

// ---------------------------------------------------------------- agregados
export interface TokenSums { input?: number; output?: number; cacheRead?: number; cacheWrite?: number }
export interface Totals {
  tokens: TokenSums; costUsd?: number; estimadoUsd?: number;
  /** Llamadas a la IA que informaron tokens / que no. */
  calls: { informed: number; notInformed: number }; toolCalls: number; llmMs: number;
  /** Llamadas con costo informado / sin él (un costo no informado NO cuenta como 0). */
  costCalls: { informed: number; notInformed: number };
  /** El acumulado repartido por conexión y modelo (todas las llamadas de todas las tarjetas). */
  models: LlmPorModelo[];
}
const add = (a: number | undefined, b: number | undefined) => (typeof a === "number" || typeof b === "number" ? (a ?? 0) + (b ?? 0) : undefined);
/** Suma `src` en `dst` por conexión+modelo (mutando `dst`): un campo ausente en ambos sigue ausente. */
export function mergeModelos(dst: Map<string, LlmPorModelo>, src: LlmPorModelo[]): void {
  for (const m of src) {
    const key = `${m.connection}|${m.model ?? ""}`, x = dst.get(key) ?? dst.set(key, { connection: m.connection, ...(m.connectionName ? { connectionName: m.connectionName } : {}), ...(m.model ? { model: m.model } : {}), llamadas: 0, sinCosto: 0 }).get(key)!;
    sumarLlmTotales(x, m);
  }
}
/**
 * Tokens y costo de una ejecución: se suma solo lo que el proveedor informó. Lee el acumulado de cada tarjeta (TODAS sus llamadas) y, en corridas viejas
 * que solo guardaron la última, cae a `llm`. Es la ÚNICA suma: aggregateRuns y perfDashboard salen de aquí.
 */
export function runTotals(run: RunRecord): Totals {
  const t: Totals = { tokens: {}, calls: { informed: 0, notInformed: 0 }, costCalls: { informed: 0, notInformed: 0 }, toolCalls: 0, llmMs: 0, models: [] };
  const models = new Map<string, LlmPorModelo>();
  for (const s of metricasDeCorrida(run)) {
    t.toolCalls += s.herramientas;
    const a = llmDePaso(s); if (!a) continue;
    const g = a.total, sinTok = Math.min(g.llamadas, g.sinTokens ?? 0);
    t.calls.informed += g.llamadas - sinTok; t.calls.notInformed += sinTok;
    t.costCalls.informed += g.llamadas - g.sinCosto; t.costCalls.notInformed += g.sinCosto;
    t.tokens = { input: add(t.tokens.input, g.tokensIn), output: add(t.tokens.output, g.tokensOut), cacheRead: add(t.tokens.cacheRead, g.cacheRead), cacheWrite: add(t.tokens.cacheWrite, g.cacheWrite) };
    t.costUsd = add(t.costUsd, g.costUsd); t.estimadoUsd = add(t.estimadoUsd, g.estimadoUsd); t.llmMs += g.ms ?? 0;
    mergeModelos(models, a.porModelo);
  }
  t.models = [...models.values()];
  return t;
}
export interface BotAggregate { runs: number; ok: number; failed: number; failRate: number; avgMs: number; tokens: TokenSums; costUsd?: number; estimadoUsd?: number; calls: { informed: number; notInformed: number }; pendientes?: number }
/** Resumen del bot sobre sus últimas `n` ejecuciones (la lista llega con la más nueva primero). */
export function aggregateRuns(runs: RunRecord[], n = 30): BotAggregate {
  const last = runs.slice(0, Math.max(1, n)), a: BotAggregate = { runs: last.length, ok: 0, failed: 0, failRate: 0, avgMs: 0, tokens: {}, calls: { informed: 0, notInformed: 0 } };
  let ms = 0;
  for (const r of last) {
    if (r.ok) a.ok++; else a.failed++;
    ms += r.ms || 0;
    const t = runTotals(r); a.tokens = { input: add(a.tokens.input, t.tokens.input), output: add(a.tokens.output, t.tokens.output), cacheRead: add(a.tokens.cacheRead, t.tokens.cacheRead), cacheWrite: add(a.tokens.cacheWrite, t.tokens.cacheWrite) };
    a.costUsd = add(a.costUsd, t.costUsd); a.calls.informed += t.calls.informed; a.calls.notInformed += t.calls.notInformed;
    a.estimadoUsd = add(a.estimadoUsd, t.estimadoUsd); a.pendientes = (a.pendientes ?? 0) + t.costCalls.notInformed;
  }
  a.failRate = a.runs ? a.failed / a.runs : 0; a.avgMs = a.runs ? Math.round(ms / a.runs) : 0;
  return a;
}
export const filterRuns = (runs: RunRecord[], onlyErrors: boolean): RunRecord[] => (onlyErrors ? runs.filter(r => !r.ok || r.steps.some(s => s.status === "error")) : runs);

// ---------------------------------------------------------------- dashboard de rendimiento (determinista, sin modelo)
export interface PerfStep { id: string; title: string; plantilla: string; ruta: string; kind: string; count: number; avgMs: number; maxMs: number; failures: number; costUsd?: number; estimadoUsd?: number; callsNoCost: number; tokensIn?: number; tokensOut?: number; herramientas: number; creditosHiggs?: number; skills?: string[] }
export interface PerfModel { key: string; connection: string; model?: string; calls: number; input?: number; output?: number; costUsd?: number; estimadoUsd?: number; costPct?: number; callsNoCost: number; top: boolean }
export interface PerfRun { objetivoDesde?: string; creditosHiggs?: number; at: string; plantilla: string; origen: string; ok: boolean; ms: number; costUsd?: number; estimadoUsd?: number; callsNoCost: number }
export interface PerfPlantilla { creditosHiggs?: number; nombre: string; corridas: number; ms: number; maxMs: number; costUsd?: number; estimadoUsd?: number; callsNoCost: number }
export interface PerfDashboard {
  runs: number; ok: number; okPct?: number; avgMs: number; last?: { at: string; ok: boolean; ms: number };
  /** Gasto: solo lo que el proveedor informó. `callsNoCost` = llamadas a la IA sin costo informado (no cuentan como gratis). */
  cost: { creditosHiggs?: number; totalUsd?: number; estimadoUsd?: number; callsWithCost: number; callsNoCost: number };
  plantillas: PerfPlantilla[]; perRun: PerfRun[]; steps: PerfStep[]; models: PerfModel[]; topModel?: string;
  /** Gasto del «Chat visual» del bot: llamadas sueltas al modelo que NO son corridas (no entran en el gasto de las ejecuciones). */
  chat?: LlmTotal;
}
/** Rendimiento y gasto de las últimas ejecuciones (la lista llega con la más nueva primero). Un costo ausente queda ausente: nunca se suma un 0 inventado. */
export function perfDashboard(runs: RunRecord[], chat?: LlmTotal): PerfDashboard {
  const d: PerfDashboard = { runs: runs.length, ok: 0, avgMs: 0, cost: { callsWithCost: 0, callsNoCost: 0 }, plantillas: [], perRun: [], steps: [], models: [], ...(chat?.llamadas ? { chat } : {}) };
  if (!runs.length) return d;
  const steps = new Map<string, PerfStep & { ms: number }>(), models = new Map<string, LlmPorModelo>(), plantillas = new Map<string, PerfPlantilla>();
  let ms = 0;
  for (const r of runs) {
    if (r.ok) d.ok++;
    ms += r.ms || 0;
    const t = runTotals(r);                                   // una sola suma: acumulado de todas las llamadas de cada tarjeta
    d.cost.totalUsd = add(d.cost.totalUsd, t.costUsd); d.cost.estimadoUsd = add(d.cost.estimadoUsd, t.estimadoUsd); d.cost.callsWithCost += t.costCalls.informed; d.cost.callsNoCost += t.costCalls.notInformed;
    mergeModelos(models, t.models);
    const plantilla = r.templateName + " v" + r.version, clavePlantilla = JSON.stringify([r.template, r.version]);
    const pl = plantillas.get(clavePlantilla) ?? { nombre: plantilla, corridas: 0, ms: 0, maxMs: 0, callsNoCost: 0 };
    pl.corridas++; pl.ms += r.ms; pl.maxMs = Math.max(pl.maxMs, r.ms);
    pl.costUsd = add(pl.costUsd, t.costUsd); pl.estimadoUsd = add(pl.estimadoUsd, t.estimadoUsd); pl.callsNoCost += t.costCalls.notInformed;
    plantillas.set(clavePlantilla, pl);
    let creditosHiggs: number | undefined;
    for (const m of metricasDeCorrida(r)) {
      const clave = JSON.stringify([clavePlantilla, m.ruta, m.id]);
      const st = steps.get(clave) ?? { id: m.id, title: m.title, plantilla, ruta: m.ruta, kind: m.kind, count: 0, avgMs: 0, maxMs: 0, failures: 0, callsNoCost: 0, ms: 0, herramientas: 0 };
      st.count += m.veces; st.ms += m.ms; st.maxMs = Math.max(st.maxMs, m.maxMs); st.failures += m.errores; st.herramientas += m.herramientas;
      if (m.skills?.length) st.skills = [...new Set([...(st.skills ?? []), ...m.skills])];
      const a = m.llmTotal;
      if (a) {
        st.costUsd = add(st.costUsd, a.costUsd); st.estimadoUsd = add(st.estimadoUsd, a.estimadoUsd); st.callsNoCost += a.sinCosto;
        st.tokensIn = add(st.tokensIn, add(a.tokensIn, add(a.cacheRead, a.cacheWrite))); st.tokensOut = add(st.tokensOut, a.tokensOut);
      }
      st.creditosHiggs = add(st.creditosHiggs, m.creditosHiggs);
      creditosHiggs = add(creditosHiggs, m.creditosHiggs);
      steps.set(clave, st);
    }
    pl.creditosHiggs = add(pl.creditosHiggs, creditosHiggs);
    d.cost.creditosHiggs = add(d.cost.creditosHiggs, creditosHiggs);
    d.perRun.unshift({ objetivoDesde: r.objetivoDesde, creditosHiggs, at: r.at, plantilla, origen: r.origen === "objetivo" ? "Objetivo" : r.origen === "plantilla" ? "Plantilla" : "Sin origen registrado", ok: r.ok, ms: r.ms || 0, costUsd: t.costUsd, estimadoUsd: t.estimadoUsd, callsNoCost: t.costCalls.notInformed });
  }
  d.plantillas = [...plantillas.values()];
  d.okPct = Math.round((d.ok / runs.length) * 100); d.avgMs = Math.round(ms / runs.length);
  d.last = { at: runs[0].at, ok: runs[0].ok, ms: runs[0].ms || 0 };
  d.steps = [...steps.values()].map(({ ms: total, ...s }) => ({ ...s, avgMs: Math.round(total / s.count) })).sort((a, b) => b.avgMs - a.avgMs);
  const spent = d.cost.totalUsd ?? 0;
  d.models = [...models.values()].map((m): PerfModel => ({ key: `${m.connection}|${m.model ?? ""}`, connection: m.connectionName || m.connection, model: m.model, calls: m.llamadas, callsNoCost: m.sinCosto, input: m.tokensIn, output: m.tokensOut, costUsd: m.costUsd, estimadoUsd: m.estimadoUsd, top: false,
      ...(m.costUsd !== undefined && spent > 0 ? { costPct: Math.round((m.costUsd / spent) * 1000) / 10 } : {}) }))
    .sort((a, b) => (b.costUsd ?? -1) - (a.costUsd ?? -1) || b.calls - a.calls);
  const top = d.models.find(m => m.costUsd !== undefined && m.costUsd > 0);
  if (top) { top.top = true; d.topModel = top.key; }
  return d;
}

// ---------------------------------------------------------------- línea de tiempo y vueltas
export interface TimelineRow { index: number; id: string; title: string; kind: string; status: "ok" | "error"; skipped?: boolean; ms: number; pct: number; offsetMs?: number; lap?: string; slowest: boolean }
/** Una barra por registro: el ancho es relativo a la tarjeta más lenta; `offsetMs` es cuándo empezó respecto al inicio de la ejecución (si hay `startedAt`). */
export function timeline(run: RunRecord): TimelineRow[] {
  const max = Math.max(1, ...run.steps.map(s => s.ms || 0)), t0 = Date.parse(run.at);
  let slow = -1, slowMs = 0;
  run.steps.forEach((s, i) => { if ((s.ms || 0) > slowMs) { slowMs = s.ms; slow = i; } });
  return run.steps.map((s, i) => ({
    index: i, id: s.id, title: s.title, kind: s.kind, status: s.status, ...(s.skipped ? { skipped: true } : {}), ms: s.ms || 0, pct: Math.max(1, Math.round(((s.ms || 0) / max) * 100)),
    ...(s.startedAt && Number.isFinite(t0) ? { offsetMs: Math.max(0, Date.parse(s.startedAt) - t0) } : {}), ...(s.iter ? { lap: lapLabel(s) } : {}), slowest: i === slow && slowMs > 0,
  }));
}
/** «vuelta 3» · con ciclos anidados «vuelta 2.5». */
export const lapLabel = (s: Pick<RunStepRecord, "iter" | "iterPath" | "iterTotal">): string => (s.iter ? `vuelta ${s.iterPath?.length ? s.iterPath.join(".") : s.iter}${s.iterTotal ? ` de ${s.iterTotal}` : ""}` : "");
export interface LapGroup { key: string; path: number[]; steps: number[] }
/** Agrupa los registros por vuelta (la ruta de vueltas es la clave). Los que no están dentro de un ciclo no entran: `outside` los lista, en orden. */
export function groupByLap(steps: RunStepRecord[]): { laps: LapGroup[]; outside: number[] } {
  const laps: LapGroup[] = [], by = new Map<string, LapGroup>(), outside: number[] = [];
  steps.forEach((s, i) => {
    if (!s.iter) { outside.push(i); return; }
    const path = s.iterPath?.length ? s.iterPath : [s.iter], key = path.join(".");
    let g = by.get(key); if (!g) { g = { key, path, steps: [] }; by.set(key, g); laps.push(g); }
    g.steps.push(i);
  });
  return { laps, outside };
}
export interface LapPoint { lap: string; index: number; output?: string; error?: string; changed: boolean }
/** Cómo cambia lo que dejó UNA tarjeta (por id) de vuelta en vuelta. `changed` = distinto de la vuelta anterior. */
export function lapSeries(run: RunRecord, stepId: string): LapPoint[] {
  const out: LapPoint[] = []; let prev: string | undefined;
  run.steps.forEach((s, i) => {
    if (s.id !== stepId || !s.iter) return;
    const cur = `${s.output ?? ""}|${s.error ?? ""}`;
    out.push({ lap: lapLabel({ iter: s.iter, iterPath: s.iterPath }).replace("vuelta ", ""), index: i, output: s.output, error: s.error, changed: prev !== undefined && prev !== cur });
    prev = cur;
  });
  return out;
}

// ---------------------------------------------------------------- tabla
export interface TableView { columns: string[]; rows: Array<Record<string, string>>; total: number; shown: number; partial: boolean }
const cellText = (v: unknown): string => (v === null || v === undefined ? "" : typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v));
/** Si la salida es una lista de objetos, sus primeras `max` filas como tabla. Una salida recortada (termina a mitad de la lista) se aprovecha hasta la última fila completa y se avisa. */
export function tableOf(output: string | undefined, max = 100): TableView | null {
  if (!output || !output.trimStart().startsWith("[")) return null;
  let list: unknown, partial = false;
  try { list = JSON.parse(output); }
  catch {
    const cut = output.lastIndexOf("},");
    if (cut < 0) return null;
    try { list = JSON.parse(output.slice(0, cut + 1) + "]"); partial = true; } catch { return null; }
  }
  if (!Array.isArray(list) || !list.length) return null;
  const objs = list.filter(x => x && typeof x === "object" && !Array.isArray(x)) as Array<Record<string, unknown>>;
  if (objs.length < list.length * 0.8 || !objs.length) return null;
  const columns: string[] = [];
  for (const o of objs.slice(0, max)) for (const k of Object.keys(o)) if (!columns.includes(k) && columns.length < 40) columns.push(k);
  const rows = objs.slice(0, max).map(o => Object.fromEntries(columns.map(c => [c, cellText(o[c]).slice(0, 300)])));
  return { columns, rows, total: objs.length, shown: rows.length, partial };
}
/** El JSON de la salida con sangría si lo es; si no, el texto tal cual. */
export function prettyOutput(output: string | undefined): string { if (!output) return ""; try { return JSON.stringify(JSON.parse(output), null, 2); } catch { return output; } }
/** Una ejecución completa como JSON (para copiar o exportar). Ya viene sin secretos desde el motor. */
export const runToJson = (run: RunRecord): string => JSON.stringify(run, null, 2);

// ---------------------------------------------------------------- HTML (puro; todo escapado)
export interface InspState { runId?: string; step?: number; onlyErrors: boolean; /** vuelta elegida por tarjeta (id → índice en lapSeries) */ lap: Record<string, number>; tab: "json" | "tabla" }
export const newState = (): InspState => ({ onlyErrors: false, lap: {}, tab: "json" });

const tokenCells = (u?: LlmUsage): string => [["Entrada", u?.input], ["Salida", u?.output], ["Caché leída", u?.cacheRead], ["Caché escrita", u?.cacheWrite]]
  .map(([k, v]) => `<div class="insp-kv"><span>${k}</span><b class="${typeof v === "number" ? "" : "ni"}">${esc(fmtTokens(v as number | undefined))}</b></div>`).join("");
const pre = (t: string | undefined, cls = ""): string => `<pre class="insp-pre ${cls}">${esc(t ?? "")}</pre>`;

export function totalsHtml(run: RunRecord): string {
  const t = runTotals(run), slow = timeline(run).find(r => r.slowest);
  const n = t.calls.informed + t.calls.notInformed;
  return `<div class="insp-grid">
    <div class="insp-kv"><span>Duración total</span><b>${esc(fmtMs(run.ms))}</b></div>
    <div class="insp-kv"><span>Tarjetas</span><b>${run.steps.length}</b></div>
    <div class="insp-kv"><span>Más lenta</span><b>${slow ? esc(`${slow.title} · ${fmtMs(slow.ms)}`) : "—"}</b></div>
    ${n ? `<div class="insp-kv"><span>Llamadas a la IA</span><b>${n}${t.calls.notInformed ? ` (${t.calls.notInformed} sin tokens informados)` : ""}</b></div>
    <div class="insp-kv"><span>Tokens (entrada / salida)</span><b>${esc(fmtTokens(t.tokens.input))} / ${esc(fmtTokens(t.tokens.output))}</b></div>
    <div class="insp-kv"><span>Caché (leída / escrita)</span><b>${esc(fmtTokens(t.tokens.cacheRead))} / ${esc(fmtTokens(t.tokens.cacheWrite))}</b></div>` : ""}
    <div class="insp-kv"><span>Costo</span><b>${esc(fmtGastoIA(t.costUsd, t.costCalls.informed + t.costCalls.notInformed, t.costCalls.notInformed, t.estimadoUsd))}</b></div>
  </div>${run.trimmed ? `<p class="insp-note">${esc(run.trimmed)}</p>` : ""}`;
}
export function aggregateHtml(runs: RunRecord[], n = 30): string {
  const a = aggregateRuns(runs, n);
  if (!a.runs) return "";
  const calls = a.calls.informed + a.calls.notInformed;
  return `<div class="insp-agg" aria-label="Resumen del bot">
    <div class="insp-kv"><span>Últimas ${a.runs}</span><b>${a.ok} bien · ${a.failed} con falla</b></div>
    <div class="insp-kv"><span>Tasa de fallas</span><b>${Math.round(a.failRate * 100)} %</b></div>
    <div class="insp-kv"><span>Tiempo promedio</span><b>${esc(fmtMs(a.avgMs))}</b></div>
    ${calls ? `<div class="insp-kv"><span>Tokens (entrada / salida)</span><b>${esc(fmtTokens(a.tokens.input))} / ${esc(fmtTokens(a.tokens.output))}</b></div>` : ""}
    <div class="insp-kv"><span>Costo acumulado</span><b>${esc(fmtGastoIA(a.costUsd, calls, a.pendientes, a.estimadoUsd))}</b></div>
  </div>`;
}
export function listHtml(runs: RunRecord[], st: InspState): string {
  const shown = filterRuns(runs, st.onlyErrors);
  if (!runs.length) return `<p class="insp-none">Aún no hay ejecuciones guardadas. Si desactivaste el historial en Ajustes → pradera.trace.level, vuelve a activarlo.</p>`;
  if (!shown.length) return `<p class="insp-none">Ninguna de las últimas ${runs.length} ejecuciones tuvo errores.</p>`;
  return shown.map(r => {
    const bad = !r.ok || r.steps.some(s => s.status === "error");
    const editorial = resultadoPublicacionRun(r);
    return `<button class="insp-run ${r.id === st.runId ? "on" : ""} ${bad ? "bad" : ""}" data-run="${esc(r.id)}" aria-pressed="${r.id === st.runId}"><i class="dot ${editorial ? "warn" : r.ok ? "ok" : "bad"}"></i><span><b>${esc(fmtDate(r.at))}${editorial ? " · " + esc(editorial.etiqueta) : ""}</b><small>${esc(TRIGGER_TXT[r.trigger] ?? r.trigger)}${r.flow ? " · " + esc(r.flow) : ""}${r.file ? " · " + esc(r.file) : ""}</small></span><em>${esc(fmtMs(r.ms))}</em></button>`;
  }).join("");
}
export function timelineHtml(run: RunRecord, st: InspState): string {
  const rows = timeline(run);
  if (!rows.length) return `<p class="insp-none">Esta ejecución no dejó tarjetas.</p>`;
  return `<div class="insp-tl" role="list">${rows.slice(0, 600).map(r => `<button class="insp-row ${r.status} ${r.index === st.step ? "on" : ""} ${r.slowest ? "slow" : ""}" role="listitem" data-step="${r.index}" aria-pressed="${r.index === st.step}" ${r.offsetMs !== undefined ? `title="Empezó a los ${esc(fmtMs(r.offsetMs))} de iniciada la ejecución"` : ""}>
    <span class="insp-n">${r.index + 1}</span><span class="insp-t">${esc(r.title)}${r.lap ? `<small class="insp-lap">${esc(r.lap)}</small>` : ""}${r.skipped ? `<small class="insp-lap">omitida</small>` : ""}${r.slowest ? `<small class="insp-lap slowtag">la más lenta</small>` : ""}</span>
    <span class="insp-bar" aria-hidden="true"><i style="width:${r.pct}%"></i></span><em>${esc(fmtMs(r.ms))}</em></button>`).join("")}</div>`;
}
/** Detalle de una tarjeta: entradas, salida (JSON o tabla), error, log y la medición de la IA. */
export function stepHtml(run: RunRecord, index: number, st: InspState): string {
  const paso = run.steps[index]; if (!paso) return `<p class="insp-none">Elige una tarjeta de la línea de tiempo.</p>`;
  const s = { ...paso, ...estimarTarjetaGuardada(paso, run.at) };
  const laps = lapSeries(run, s.id), cur = laps.findIndex(p => p.index === index);
  const nav = laps.length > 1 ? `<div class="insp-lapnav" role="group" aria-label="Vuelta a vuelta"><button data-lapgo="-1" ${cur <= 0 ? "disabled" : ""} aria-label="Vuelta anterior">‹</button><span>vuelta <b>${esc(laps[cur]?.lap ?? "")}</b> · ${cur + 1} de ${laps.length} guardadas</span><button data-lapgo="1" ${cur >= laps.length - 1 ? "disabled" : ""} aria-label="Vuelta siguiente">›</button>${laps[cur]?.changed ? `<em class="insp-changed">cambió respecto a la anterior</em>` : ""}</div>` : "";
  const table = st.tab === "tabla" ? tableOf(s.output) : null;
  const out = s.output
    ? `<div class="insp-tabs" role="tablist"><button role="tab" data-tab="json" aria-selected="${st.tab === "json"}">JSON</button>${tableOf(s.output) ? `<button role="tab" data-tab="tabla" aria-selected="${st.tab === "tabla"}">Tabla</button>` : ""}</div>${table ? tableHtml(table) : pre(prettyOutput(s.output))}${s.truncated ? `<p class="insp-note">La salida se recortó al guardarla.</p>` : ""}`
    : `<p class="insp-none">Sin datos de salida.</p>`;
  const inputs = s.inputs && Object.keys(s.inputs).length
    ? `<table class="insp-tbl"><tbody>${Object.entries(s.inputs).map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td><pre class="insp-pre inline">${esc(v)}</pre></td></tr>`).join("")}</tbody></table>`
    : `<p class="insp-none">${run.level === "basico" ? "El nivel de traza «básico» no guarda las entradas." : "Esta tarjeta no tiene entradas guardadas."}</p>`;
  return `<div class="insp-card"><div class="insp-chead"><b>${index + 1}. ${esc(s.title)}</b><code>${esc(s.kind)}${s.op ? "." + esc(s.op) : ""}</code>${s.saveAs ? `<code>${esc("{{steps." + s.saveAs + "}}")}</code>` : ""}<span class="insp-pill ${s.status}">${s.skipped ? "omitida" : s.status === "ok" ? "ok" : "error"}</span><small>${esc(fmtMs(s.ms))}${s.startedAt ? " · " + esc(new Date(s.startedAt).toLocaleTimeString("es-CL")) : ""}${s.iter ? " · " + esc(lapLabel(s)) : ""}</small></div>
    ${nav}
    ${s.error ? `<div class="errbox">${esc(s.error)}</div>` : ""}
    ${s.omitted ? `<p class="insp-note">Este ciclo tiene ${s.omitted} vueltas más que no se guardaron (se guardan las primeras 50 y las últimas 10).</p>` : ""}
    <h4>Entradas (ya interpoladas)</h4>${inputs}
    <h4>Salida</h4>${out}
    ${s.log ? `<h4>Lo que escribió el código</h4>${pre(s.log)}` : ""}
    ${llmTotalHtml(s)}${s.llm ? llmHtml(s.llm) : ""}
    ${laps.length > 1 ? lapListHtml(laps, cur) : ""}</div>`;
}
const tableHtml = (t: TableView): string => `<div class="insp-tblwrap"><table class="insp-tbl data"><thead><tr>${t.columns.map(c => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead><tbody>${t.rows.map(r => `<tr>${t.columns.map(c => `<td>${esc(r[c])}</td>`).join("")}</tr>`).join("")}</tbody></table></div><p class="insp-note">Mostrando ${t.shown} de ${t.total} filas${t.partial ? " (la salida se recortó al guardarla)" : ""}.</p>`;
/** Cómo cambió lo que dejó la tarjeta en cada vuelta (las primeras 60). */
const lapListHtml = (laps: LapPoint[], cur: number): string => `<h4>Vuelta a vuelta</h4><div class="insp-laps">${laps.slice(0, 60).map((p, i) => `<button class="insp-lapitem ${i === cur ? "on" : ""} ${p.changed ? "chg" : ""}" data-lapat="${i}"><b>${esc(p.lap)}</b><span>${esc((p.error ? "error: " + p.error : p.output ?? "").replace(/\s+/g, " ").slice(0, 90))}</span></button>`).join("")}</div>`;

/** Tarjeta con varias llamadas a la IA: el acumulado de TODAS (la medición de abajo es solo la última). Con una sola llamada no se repite. */
export function llmTotalHtml(s: RunStepRecord): string {
  const g = s.llmTotal;
  if (!g || g.llamadas <= (s.llm?.rounds ?? 1)) return "";
  const pm = s.llmPorModelo ?? [];
  return `<h4>IA · todas las llamadas de la tarjeta</h4><div class="insp-grid">
    <div class="insp-kv"><span>Llamadas</span><b>${g.llamadas}${g.sinCosto ? ` · ${g.sinCosto} sin costo informado` : ""}</b></div>
    <div class="insp-kv"><span>Tiempo</span><b>${esc(fmtMs(g.ms))}</b></div>
    <div class="insp-kv"><span>Costo</span><b>${esc(fmtGastoIA(g.costUsd, g.llamadas, g.sinCosto, g.estimadoUsd))}</b></div>
    <div class="insp-kv"><span>Tokens (entrada / salida)</span><b>${esc(fmtTokens(g.tokensIn))} / ${esc(fmtTokens(g.tokensOut))}</b></div></div>
    ${pm.length > 1 ? `<table class="insp-tbl"><tbody>${pm.map(m => `<tr><th scope="row">${esc(m.connectionName ?? m.connection)}${m.model ? ` · ${esc(m.model)}` : ""}</th><td>${m.llamadas} llamadas</td><td>${esc(fmtCost(m.costUsd))}</td></tr>`).join("")}</tbody></table>` : ""}`;
}
export function llmHtml(l: LlmTrace): string {
  return `<h4>IA · medición</h4><div class="insp-grid">
    <div class="insp-kv"><span>Conexión</span><b>${esc(l.connectionName ?? l.connection ?? "") || NI}</b></div>
    <div class="insp-kv"><span>Modelo</span><b class="${l.model ? "" : "ni"}">${esc(l.model ?? NI)}</b></div>
    <div class="insp-kv"><span>Tiempo</span><b>${esc(fmtMs(l.ms))}${l.rounds && l.rounds > 1 ? ` · ${l.rounds} rondas` : ""}</b></div>
    <div class="insp-kv"><span>Costo</span><b>${esc(fmtGastoIA(l.costUsd, l.rounds ?? 1, 0, l.costoEstimado ? l.costUsd : undefined))}</b></div></div>
    <div class="insp-grid tok" aria-label="Tokens">${tokenCells(l.tokens)}</div>
    ${l.tools?.length ? `<h4>Herramientas llamadas (${l.tools.length})</h4><div class="insp-tools">${l.tools.map(c => `<details class="insp-tool ${c.ok ? "" : "bad"}"><summary><i class="dot ${c.ok ? "ok" : "bad"}"></i><b>${esc(c.name)}</b><small>${esc(c.type)}${c.skipped ? " · omitida en la prueba" : ""}</small><em>${esc(fmtMs(c.ms))}</em></summary>${c.args ? `<p>Argumentos</p>${pre(c.args)}` : ""}${c.ok ? (c.result ? `<p>Resultado</p>${pre(c.result)}` : "") : `<p>Error</p>${pre(c.error, "bad")}`}</details>`).join("")}</div>` : ""}
    ${l.system !== undefined ? `<details class="insp-det"><summary>Prompt de sistema</summary>${pre(l.system)}</details>` : ""}
    ${l.prompt !== undefined ? `<details class="insp-det"><summary>Prompt de entrada</summary>${pre(l.prompt)}</details>` : ""}
    ${l.response !== undefined ? `<details class="insp-det"><summary>Respuesta</summary>${pre(l.response)}</details>` : ""}
    ${l.system === undefined && l.prompt === undefined ? `<p class="insp-none">El nivel de traza «básico» no guarda los prompts.</p>` : ""}
    ${l.turns?.length ? `<details class="insp-det"><summary>Rondas con herramientas (${l.turns.length})</summary>${l.turns.map((t, i) => `<p>Ronda ${i + 1} · ${esc(fmtMs(t.ms))} · tokens ${esc(fmtTokens(t.tokens?.input))} / ${esc(fmtTokens(t.tokens?.output))}</p>${t.response ? pre(t.response) : ""}`).join("")}</details>` : ""}`;
}
export function varsHtml(run: RunRecord): string {
  const vars = Object.entries(run.vars ?? {}), fin = run.stepsFinal ?? [];
  if (!vars.length && !fin.length) return "";
  return `<details class="insp-det"><summary>Entradas usadas y variables al final</summary>
    ${vars.length ? `<h4>Entradas del bot</h4><table class="insp-tbl"><tbody>${vars.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</tbody></table>` : ""}
    ${fin.length ? `<h4>Lo que quedó en steps.*</h4><table class="insp-tbl"><thead><tr><th>Nombre</th><th>Tipo</th><th>Tamaño</th><th>Valor</th></tr></thead><tbody>${fin.map(f => `<tr><th scope="row">${esc(f.name)}</th><td>${esc(f.type)}</td><td>${esc(f.size ?? "")}</td><td><pre class="insp-pre inline">${esc(f.value)}</pre></td></tr>`).join("")}</tbody></table>` : ""}</details>`;
}
export function detailHtml(run: RunRecord | undefined, st: InspState): string {
  if (!run) return `<p class="insp-none">Elige una ejecución de la lista.</p>`;
  const editorial = resultadoPublicacionRun(run);
  const estado = run.ajusteEditorial ? "Montaje pendiente de ajustes" : editorial?.etiqueta ?? (run.ok ? "Terminó bien" : "Falló");
  return `<div class="insp-dhead"><span class="insp-pill ${editorial ? "warn" : run.ok ? "ok" : "error"}">${esc(estado)}</span><b>${esc(fmtDate(run.at))}</b><small>${esc(run.templateName)} v${run.version}${run.flow ? " · " + esc(run.flow) : ""} · ${esc(TRIGGER_TXT[run.trigger] ?? run.trigger)}</small>
    <span class="insp-acts"><button class="btn sm" data-act="copy">Copiar como JSON</button><button class="btn sm" data-act="export">Exportar a archivo</button>${run.retomable && !run.ok ? `<button class="btn sm pri" data-act="retomar" title="Vuelve a ejecutar la tarjeta que falló y sigue; lo ya hecho se conserva">Retomar desde donde falló</button><button class="btn sm" data-act="retomar-desde">Retomar desde…</button>` : ""}</span></div>
    ${run.ajusteEditorial ? `<div class="iwarn">${esc(run.ajusteEditorial)}</div>` : ""}
    ${editorial?.detalle ? `<p class="iwarn editorial">${esc(editorial.detalle)}</p>` : ""}
    ${run.error ? `<div class="errbox">${esc(run.error)}</div>` : ""}
    ${totalsHtml(run)}${varsHtml(run)}
    <h4>Línea de tiempo</h4>${timelineHtml(run, st)}
    <div class="insp-sel">${stepHtml(run, st.step ?? -1, st)}</div>`;
}
/** Estado inicial al abrir/actualizar: queda elegida la ejecución pedida (o la más nueva) y, de ella, la tarjeta con error o la más lenta. */
export function normalizeState(runs: RunRecord[], st: InspState): InspState {
  const shown = filterRuns(runs, st.onlyErrors), run = shown.find(r => r.id === st.runId) ?? shown[0];
  if (!run) return { ...st, runId: undefined, step: undefined };
  if (run.id === st.runId && st.step !== undefined && run.steps[st.step]) return st;
  const aviso = resultadoPublicacionRun(run)?.stepId;
  const relevante = run.steps.findIndex(s => aviso ? s.id === aviso : s.status === "error");
  const slow = timeline(run).find(r => r.slowest)?.index;
  return { ...st, runId: run.id, step: relevante >= 0 ? relevante : slow ?? (run.steps.length ? 0 : undefined) };
}

// ---------------------------------------------------------------- DOM (pegamento fino; la lógica está arriba)
export interface InspectorApi { botId: string; botName: string; runs(): RunRecord[]; post(m: { type: "runs:export" | "runs:copy" | "run:resume"; id: string; run: string; elegir?: boolean }): void; onClose(): void }
export interface InspectorHandle { update(): void; close(): void; readonly open: boolean }
export function openInspector(api: InspectorApi): InspectorHandle {
  const root = document.createElement("div");
  root.className = "insp"; root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", `Inspector de ejecuciones de ${api.botName}`);
  document.body.appendChild(root);
  let st = newState(), isOpen = true;
  const prevFocus = document.activeElement as HTMLElement | null;
  const render = () => {
    const runs = api.runs(); st = normalizeState(runs, st);
    const run = runs.find(r => r.id === st.runId);
    const keep = root.querySelector<HTMLElement>(".insp-detail")?.scrollTop ?? 0, keepL = root.querySelector<HTMLElement>(".insp-list")?.scrollTop ?? 0;
    root.innerHTML = `<div class="insp-head"><b>Inspector · ${esc(api.botName)}</b><label class="insp-chk"><input type="checkbox" id="iErr" ${st.onlyErrors ? "checked" : ""}> Solo con error</label><button class="btn sm" data-act="close" aria-label="Cerrar el inspector">Cerrar</button></div>
      <div class="insp-body"><aside class="insp-list" aria-label="Ejecuciones">${aggregateHtml(runs)}${listHtml(runs, st)}</aside><section class="insp-detail" aria-label="Detalle de la ejecución">${detailHtml(run, st)}</section></div>`;
    root.querySelector<HTMLElement>(".insp-detail")!.scrollTop = keep; root.querySelector<HTMLElement>(".insp-list")!.scrollTop = keepL;
  };
  const series = () => { const run = api.runs().find(r => r.id === st.runId), s = run?.steps[st.step ?? -1]; return run && s ? lapSeries(run, s.id) : []; };
  root.addEventListener("click", e => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("button"); if (!t) return;
    if (t.dataset.act === "close") return close();
    if (t.dataset.run) { st = { ...st, runId: t.dataset.run, step: undefined, lap: {} }; return render(); }
    if (t.dataset.step) { st = { ...st, step: Number(t.dataset.step) }; return render(); }
    if (t.dataset.tab) { st = { ...st, tab: t.dataset.tab === "tabla" ? "tabla" : "json" }; return render(); }
    if (t.dataset.lapgo || t.dataset.lapat) { const ser = series(), cur = ser.findIndex(p => p.index === st.step), to = t.dataset.lapat ? Number(t.dataset.lapat) : cur + Number(t.dataset.lapgo); if (ser[to]) st = { ...st, step: ser[to].index }; return render(); }
    if (t.dataset.act === "copy" && st.runId) return api.post({ type: "runs:copy", id: api.botId, run: st.runId });
    if (t.dataset.act === "export" && st.runId) return api.post({ type: "runs:export", id: api.botId, run: st.runId });
    if (t.dataset.act === "retomar" && st.runId) return api.post({ type: "run:resume", id: api.botId, run: st.runId });
    if (t.dataset.act === "retomar-desde" && st.runId) return api.post({ type: "run:resume", id: api.botId, run: st.runId, elegir: true });
  });
  root.addEventListener("change", e => { const t = e.target as HTMLInputElement; if (t.id === "iErr") { st = { ...st, onlyErrors: t.checked }; render(); } });
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && isOpen) { e.stopPropagation(); close(); } };
  document.addEventListener("keydown", onKey, true);
  function close() { if (!isOpen) return; isOpen = false; document.removeEventListener("keydown", onKey, true); root.remove(); prevFocus?.focus?.(); api.onClose(); }
  render(); root.querySelector<HTMLElement>('[data-act="close"]')?.focus();
  return { update: () => { if (isOpen) render(); }, close, get open() { return isOpen; } };
}
