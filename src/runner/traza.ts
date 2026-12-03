/**
 * Traza de ejecución (0.20.0): helpers PUROS (sin VS Code) que arman lo que queda en el historial de cada ejecución:
 * entradas ya interpoladas de cada tarjeta, medición de la IA, resumen de lo que quedó en `steps.*` y los topes de tamaño.
 * Todo texto que pasa por aquí sale ya sin secretos (••••). Los datos viven solo en el equipo (globalStorage de la extensión).
 */
import type { LlmToolCall, LlmTrace, LlmUsage, RunRecord, RunStepRecord, StepsFinalItem } from "../types";

export type TraceLevel = "completo" | "basico" | "apagado";
/** Topes de la traza (caracteres, salvo `run` que son bytes del JSON y `laps`/`records` que son cantidades). */
export const LIMITS = { field: 2000, prompt: 20_000, run: 300_000, firstLaps: 50, lastLaps: 10, records: 600, tools: 40, finalValue: 300, vars: 500 } as const;
/** Cuántas ejecuciones se guardan por bot (hoy son 30: se respeta ese número). */
export const MAX_RUNS = 30;

export function traceLevel(raw: unknown): TraceLevel { return raw === "basico" || raw === "apagado" ? raw : "completo"; }
export const clip = (t: string, n: number): string => (t.length > n ? t.slice(0, Math.max(0, n - 1)) + "…" : t);

/** Valores secretos fuera (los de menos de 4 caracteres no se tocan: taparían texto normal). */
export function mask(text: string, secrets: readonly string[]): string {
  let t = text;
  for (const s of secrets) if (s && s.length >= 4) t = t.split(s).join("••••");
  return t;
}
const SECRET_KEY = /auth|api[-_]?key|token|secret|cookie|passw|^pass$|contrase|bearer|clave/i;
/** Cabeceras y campos con nombre de credencial: su valor nunca queda en la traza, aunque no sea una entrada secreta conocida. */
export function maskSensitiveKeys<T>(v: T, depth = 0): T {
  if (depth > 6 || v == null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(x => maskSensitiveKeys(x, depth + 1)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = SECRET_KEY.test(k) && (typeof x === "string" || typeof x === "number") && String(x) !== "" ? "••••" : maskSensitiveKeys(x, depth + 1);
  return out as T;
}
const text = (v: unknown): string => { if (typeof v === "string") return v; try { return JSON.stringify(v) ?? String(v); } catch { return String(v); } };

/** Campos estructurales de una tarjeta: no son «entradas». */
const STRUCTURAL = new Set(["id", "kind", "title", "anim", "retries", "next", "onError", "onErrorTo", "pos", "saveAs", "writes"]);
/** Los campos de la tarjeta (YA interpolados) como texto recortado, sin secretos. Vacío si no hay nada que mostrar. */
export function inputsOf(resolved: Record<string, unknown>, secrets: readonly string[], max: number = LIMITS.field): Record<string, string> {
  const safe = maskSensitiveKeys(resolved) as Record<string, unknown>, out: Record<string, string> = {};
  for (const [k, v] of Object.entries(safe)) {
    if (STRUCTURAL.has(k) || v === undefined || v === null || v === "") continue;
    out[k] = clip(mask(text(v), secrets), max);
  }
  return out;
}

// ---------------------------------------------------------------- ciclos
/** ¿La vuelta `i` (0-based) de un ciclo de `total` se guarda? Las primeras 50 y las últimas 10. */
export const lapWanted = (i: number, total: number): boolean => i < LIMITS.firstLaps || i >= total - LIMITS.lastLaps;
/** Cuántas vueltas de un ciclo de `total` NO se guardan. */
export const lapsOmitted = (total: number): number => Math.max(0, total - LIMITS.firstLaps - LIMITS.lastLaps);

// ---------------------------------------------------------------- medición de la IA
export const hasUsage = (u?: LlmUsage): boolean => !!u && [u.input, u.output, u.cacheRead, u.cacheWrite].some(x => typeof x === "number");
/** Suma dos mediciones; un campo que ninguna trae sigue sin informar (nunca se vuelve 0). */
export function sumUsage(a?: LlmUsage, b?: LlmUsage): LlmUsage | undefined {
  if (!hasUsage(a)) return hasUsage(b) ? { ...b } : undefined;
  if (!hasUsage(b)) return { ...a };
  const add = (x?: number, y?: number) => (typeof x === "number" || typeof y === "number" ? (x ?? 0) + (y ?? 0) : undefined);
  const r: LlmUsage = { input: add(a!.input, b!.input), output: add(a!.output, b!.output), cacheRead: add(a!.cacheRead, b!.cacheRead), cacheWrite: add(a!.cacheWrite, b!.cacheWrite) };
  for (const k of Object.keys(r) as Array<keyof LlmUsage>) if (r[k] === undefined) delete r[k];
  return r;
}
export const sumCost = (a?: number, b?: number): number | undefined => (typeof a === "number" || typeof b === "number" ? (a ?? 0) + (b ?? 0) : undefined);

/** La medición lista para guardar según el nivel: en «basico» no van ni el sistema, ni el prompt, ni la respuesta. */
export function llmForLevel(t: LlmTrace | undefined, secrets: readonly string[], level: TraceLevel): LlmTrace | undefined {
  if (!t || level === "apagado") return undefined;
  const m = (s?: string, n: number = LIMITS.prompt) => (s === undefined ? undefined : clip(mask(s, secrets), n));
  const tools: LlmToolCall[] | undefined = t.tools?.slice(0, LIMITS.tools).map(c => ({ ...c, args: m(c.args, 500), result: level === "basico" ? undefined : m(c.result, 1000), error: m(c.error, 300) }));
  const base: LlmTrace = { connection: t.connection, ...(t.connectionName ? { connectionName: t.connectionName } : {}), ...(t.model ? { model: t.model } : {}), ms: t.ms, ...(t.tokens ? { tokens: t.tokens } : {}), ...(typeof t.costUsd === "number" ? { costUsd: t.costUsd, ...(t.costoEstimado ? { costoEstimado: true } : {}) } : {}), ...(t.skills ? { skills: t.skills } : {}), ...(t.rounds ? { rounds: t.rounds } : {}), ...(tools?.length ? { tools } : {}) };
  if (level === "basico") { if (base.tools) base.tools = base.tools.map(c => ({ ...c, args: undefined })); return base; }
  const turns = t.turns && t.turns.length > 1 ? t.turns.map(u => ({ ...u, prompt: m(u.prompt, 6000), response: m(u.response, 6000) })) : undefined;
  return { ...base, ...(t.system ? { system: m(t.system) } : {}), ...(t.prompt !== undefined ? { prompt: m(t.prompt) } : {}), ...(t.response !== undefined ? { response: m(t.response) } : {}), ...(turns ? { turns } : {}) };
}

// ---------------------------------------------------------------- lo que quedó en steps.*
function kindOf(v: unknown): { type: string; size?: string } {
  if (v === null || v === undefined) return { type: "vacío" };
  if (typeof v === "string") return { type: "texto", size: `${v.length} caracteres` };
  if (typeof v === "number") return { type: "número" };
  if (typeof v === "boolean") return { type: "sí/no" };
  if (Array.isArray(v)) return { type: "lista", size: `${v.length} elemento${v.length === 1 ? "" : "s"}` };
  return { type: "objeto", size: `${Object.keys(v as object).length} campo${Object.keys(v as object).length === 1 ? "" : "s"}` };
}
/** Resumen de `steps.*` al terminar: nombre, tipo, tamaño y el valor recortado (sin secretos). */
export function summarizeSteps(steps: Record<string, unknown>, secrets: readonly string[], maxItems = 80, ids: ReadonlySet<string> = new Set()): StepsFinalItem[] {
  const out: StepsFinalItem[] = [];
  // cada tarjeta deja su resultado bajo su id Y bajo su «guardar como»: si el valor es el mismo, se muestra solo con el nombre que le puso la persona
  const named = new Set<unknown>(Object.entries(steps).filter(([k]) => !ids.has(k)).map(([, v]) => v));
  for (const [name, v] of Object.entries(steps)) {
    if (out.length >= maxItems) break;
    if (ids.has(name) && named.has(v)) continue;
    const k = kindOf(v);
    out.push({ name, type: k.type, ...(k.size ? { size: k.size } : {}), value: clip(mask(text(maskSensitiveKeys(v)), secrets), LIMITS.finalValue) });
  }
  return out;
}
/** Entradas usadas por la ejecución: las secretas salen como ••••. */
export function varsUsed(vars: Record<string, string>, secretNames: readonly string[], secrets: readonly string[]): Record<string, string> {
  const hide = new Set(secretNames), out: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars)) out[k] = hide.has(k) && v !== "" ? "••••" : clip(mask(String(v ?? ""), secrets), LIMITS.vars);
  return out;
}

// ---------------------------------------------------------------- tope de tamaño
const size = (r: unknown) => Buffer.byteLength(JSON.stringify(r));
/**
 * Deja el registro por debajo de `max` bytes sin tocar lo esencial (estado, tiempos, errores): va quitando primero lo más prescindible —
 * las rondas intermedias de la IA, luego el detalle de prompts, luego las entradas, luego las salidas largas y por último las tarjetas del medio.
 * Devuelve un aviso (o undefined si ya cabía).
 */
export function fitRun(rec: RunRecord, max: number = LIMITS.run): string | undefined {
  if (size(rec) <= max) return undefined;
  const passes: Array<[string, (s: RunStepRecord) => void]> = [
    ["rondas intermedias de la IA", s => { if (s.llm?.turns) delete s.llm.turns; }],
    ["prompts largos", s => { if (s.llm) { for (const k of ["system", "prompt", "response"] as const) if (s.llm[k]) s.llm[k] = clip(s.llm[k]!, 3000); } }],
    ["entradas largas", s => { if (s.inputs) for (const k of Object.keys(s.inputs)) s.inputs[k] = clip(s.inputs[k], 400); }],
    ["salidas largas", s => { if (s.output) s.output = clip(s.output, 1500); if (s.log) s.log = clip(s.log, 800); }],
    ["entradas y prompts", s => { delete s.inputs; if (s.llm) { delete s.llm.system; delete s.llm.prompt; delete s.llm.response; } }],
  ];
  const done: string[] = [];
  for (const [what, f] of passes) { for (const s of rec.steps) f(s); done.push(what); if (size(rec) <= max) return `Se recortó: ${done.join(", ")}.`; }
  // último recurso: se van las tarjetas del medio (se dejan siempre las que fallaron)
  const keep = (s: RunStepRecord, i: number) => s.status === "error" || i < 40 || i >= rec.steps.length - 20;
  const before = rec.steps.length;
  rec.steps = rec.steps.filter(keep);
  if (size(rec) > max && rec.stepsFinal) rec.stepsFinal = rec.stepsFinal.slice(0, 20);
  done.push(`${before - rec.steps.length} registros del medio`);
  return `Se recortó: ${done.join(", ")}.`;
}
