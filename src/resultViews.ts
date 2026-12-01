import type { Flow, FlowTemplate, RunRecord } from "./types";
import { flowsOf } from "./types";

export type WidgetKind = "metric" | "trend" | "alerts" | "table" | "kv" | "text";
const WIDGET_KINDS: readonly string[] = ["metric", "trend", "alerts", "table", "kv", "text"];
export interface ViewWidget {
  kind: WidgetKind;
  title: string;
  path?: string;
  unit?: string;
  /** Solo `table`: columnas (rutas dentro de cada fila; sin ellas se detectan), agrupar y contar por un campo, ordenar y tope de filas guardadas. */
  columns?: string[];
  groupBy?: string;
  sortBy?: string;
  desc?: boolean;
  limit?: number;
}
export interface TemplateView {
  id: string;
  title: string;
  flow: string;
  step: string;
  widgets: ViewWidget[];
  refresh?: boolean;
  actions?: Array<{ title: string; flow: string }>;
}
export interface ViewAlert { title: string; severity: "info" | "warning" | "critical" }
/** Tabla ya resuelta por el host: texto plano por celda. `bars`: la segunda columna es un conteo y se dibuja con barras. */
export interface ViewTable { type: "table"; columns: string[]; rows: string[][]; total: number; bars?: boolean }
export interface ViewPairs { type: "kv"; pairs: Array<[string, string]> }
export type ViewValue = string | number | ViewAlert[] | ViewTable | ViewPairs | null;
export interface ViewState {
  source: string;
  attempt: { at: string; status: "ok" | "error" | "missing" };
  latest?: { at: string; values: ViewValue[] };
  series: Array<Array<{ at: string; value: number }>>;
}
export type ViewStates = Record<string, ViewState>;

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === "string" && !!v.trim() && v.length <= max && !/[\u0000-\u001f]/.test(v);
const blocked = /^(?:__proto__|constructor|prototype|authorization|authentication|cookie|set-cookie|.*(?:secret|password|passwd|token|api[_-]?key|credential).*)$/i;
/** Palabras sueltas (tras separar camelCase, guiones y puntos) que delatan una credencial. «author» y «authors» NO están: se compara la palabra entera, no un trozo. */
const SENSITIVE_WORDS = new Set(["bearer", "jwt", "auth", "oauth", "authorization", "authentication", "session", "sessionid", "otp", "pin", "pwd", "signature", "privatekey", "cookie", "cookies", "jsessionid", "phpsessid", "sid", "passphrase", "privkey", "creds", "csrf", "xsrf"]);
/** Nombres de campo que nunca se leen ni se muestran (credenciales y claves peligrosas). */
export const isBlockedKey = (k: string): boolean => {
  if (blocked.test(k)) return true;
  const words = k.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return words.some((w, i) => SENSITIVE_WORDS.has(w) || (w === "private" && words[i + 1] === "key") || (w === "session" && words[i + 1] === "id"));
};
/** Marcador que reemplaza un valor con forma de credencial. */
export const CREDENCIAL_OMITIDA = "[credencial omitida]";
/**
 * Validación ESTRUCTURAL del valor (no lista de palabras): un JWT (tres segmentos base64url con cabecera «eyJ»), «Bearer» + una cadena larga y un bloque PEM
 * no se muestran ni se mandan al modelo aunque el campo se llame «nota». Va ANTES de recortar para no dejar un trozo del secreto.
 */
export function redactarCredenciales(text: string): string {
  return text
    .replace(/-----BEGIN [A-Z0-9 ]+-----[\s\S]*?(?:-----END [A-Z0-9 ]+-----|$)/g, CREDENCIAL_OMITIDA)
    .replace(/\beyJ[\w-]{6,}\.[\w-]{6,}\.[\w-]*/g, CREDENCIAL_OMITIDA)
    .replace(/\bBearer\s+[\w.~+\/=-]{16,}/gi, CREDENCIAL_OMITIDA);
}
const pathOk = (v: unknown) => v === undefined || (typeof v === "string" && v.length <= 160 && (v === "" || v.split(".").every(k => /^[\w-]+$/.test(k) && !isBlockedKey(k))));

const keyPath = (v: unknown) => typeof v === "string" && v.length > 0 && pathOk(v);

/** Reconstruye una spec de vistas SOLO con los campos conocidos: lo que invente el modelo (HTML, estilos, scripts, campos extra) no pasa. Devuelve lo recibido si no tiene forma de lista. */
export function cleanViews(raw: unknown): unknown {
  if (!Array.isArray(raw)) return raw;
  return raw.map(v => {
    if (!obj(v)) return v;
    const widgets = Array.isArray(v.widgets) ? v.widgets.map(w => {
      if (!obj(w)) return w;
      const o: Record<string, unknown> = { kind: w.kind, title: w.title };
      for (const k of ["path", "unit", "columns", "groupBy", "sortBy", "desc", "limit"]) if (w[k] !== undefined) o[k] = w[k];
      return o;
    }) : v.widgets;
    const o: Record<string, unknown> = { id: v.id, title: v.title, flow: v.flow, step: v.step, widgets };
    if (v.refresh !== undefined) o.refresh = v.refresh;
    if (v.actions !== undefined) o.actions = Array.isArray(v.actions) ? v.actions.map(a => (obj(a) ? { title: a.title, flow: a.flow } : a)) : v.actions;
    return o;
  });
}

export function validateViews(raw: unknown, flows: Pick<Flow, "id" | "steps">[]): string | null {
  if (raw === undefined) return null;
  if (!Array.isArray(raw) || raw.length > 8) return "Vistas: se permiten hasta 8 vistas por plantilla.";
  const ids = new Set<string>();
  for (const view of raw) {
    if (!obj(view) || !text(view.id, 48) || !/^[a-z0-9-]+$/.test(view.id) || isBlockedKey(view.id) || ids.has(view.id) || !text(view.title, 80))
      return "Vistas: cada vista necesita un identificador único y un título.";
    ids.add(view.id);
    const flow = flows.find(f => f.id === view.flow);
    if (!flow?.steps.some(s => s.id === view.step && s.kind !== "trigger" && !isBlockedKey(s.id)))
      return "Vistas: la tarjeta de datos debe existir en el flujo elegido.";
    if (view.refresh !== undefined && typeof view.refresh !== "boolean") return "Vistas: Actualizar debe ser verdadero o falso.";
    if (view.actions !== undefined && (!Array.isArray(view.actions) || view.actions.length > 4 || view.actions.some(a => !obj(a) || !text(a.title, 48) || !flows.some(f => f.id === a.flow))))
      return "Vistas: cada acción necesita un nombre y un flujo existente.";
    if (!Array.isArray(view.widgets) || !view.widgets.length || view.widgets.length > 8) return "Vistas: agrega entre 1 y 8 indicadores.";
    for (const w of view.widgets) {
      if (!obj(w) || !WIDGET_KINDS.includes(w.kind as string) || !text(w.title, 80) || !pathOk(w.path) || (w.unit !== undefined && !text(w.unit, 20)))
        return "Vistas: revisa el tipo, título, unidad y ruta del indicador. Usa campos separados por puntos.";
      if (["columns", "groupBy", "sortBy", "desc", "limit"].some(k => w[k] !== undefined) && w.kind !== "table")
        return "Vistas: columnas, agrupación, orden y límite solo existen en las tablas.";
      if ((w.columns !== undefined && (!Array.isArray(w.columns) || !w.columns.length || w.columns.length > 12 || !w.columns.every(keyPath)))
        || (w.groupBy !== undefined && !keyPath(w.groupBy)) || (w.sortBy !== undefined && !keyPath(w.sortBy))
        || (w.desc !== undefined && typeof w.desc !== "boolean")
        || (w.limit !== undefined && !(Number.isInteger(w.limit) && (w.limit as number) >= 1 && (w.limit as number) <= 100)))
        return "Vistas: revisa las columnas, la agrupación, el orden o el límite de la tabla (campos separados por puntos; hasta 12 columnas y 100 filas).";
    }
  }
  return null;
}

/** Huella de lo que una vista lee. Los campos de tabla solo suman cuando existen: las vistas viejas conservan su huella y sus lecturas. */
export const sourceOf = (v: TemplateView) => JSON.stringify([v.flow, v.step, v.widgets.map(w => {
  const extra = [w.columns, w.groupBy, w.sortBy, w.desc, w.limit];
  return extra.some(x => x !== undefined) ? [w.kind, w.path ?? "", w.unit ?? "", ...extra.map(x => x ?? null)] : [w.kind, w.path ?? "", w.unit ?? ""];
})]);

export function matchingViews(tpl: FlowTemplate, flowId: string) {
  if (!tpl.views?.length || validateViews(tpl.views, flowsOf(tpl))) return [];
  return tpl.views.filter(v => v.flow === flowId);
}

function safeText(value: unknown, secrets: string[], max: number): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  let cleaned = redactarCredenciales(value);
  for (const secret of secrets) {
    if (secret && (secret.length >= 4 || cleaned === secret)) cleaned = cleaned.split(secret).join("••••");
  }
  return cleaned.replace(/[\u0000-\u001f]/g, " ").slice(0, max);
}

function read(value: unknown, path: string) {
  for (const key of path ? path.split(".") : []) {
    if (!value || typeof value !== "object" || isBlockedKey(key) || !Object.prototype.hasOwnProperty.call(value, key)) return undefined;
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

const cell = (v: unknown, secrets: string[], max: number): string => {
  if (v === null || v === undefined) return "";
  return safeText(typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v), secrets, max) ?? "";
};
/** Texto largo (varias líneas) sin secretos ni caracteres de control. */
function longText(value: unknown, secrets: string[], max: number): string | null {
  if (typeof value === "number" && Number.isFinite(value)) value = String(value);
  if (typeof value !== "string" || !value.trim()) return null;
  let t = redactarCredenciales(value);
  for (const secret of secrets) if (secret && (secret.length >= 4 || t === secret)) t = t.split(secret).join("••••");
  return t.replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").slice(0, max);
}
const compare = (a: unknown, b: unknown): number => {
  if (a === undefined || a === null) return b === undefined || b === null ? 0 : 1;      // lo que no trae el campo va al final
  if (b === undefined || b === null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "es", { numeric: true });
};
/** Columnas detectadas: las claves (no secretas) de las primeras filas, con valores simples primero. */
function detectColumns(items: Array<Record<string, unknown>>): string[] {
  const simple: string[] = [], nested: string[] = [];
  for (const it of items.slice(0, 50)) for (const [k, v] of Object.entries(it)) {
    if (isBlockedKey(k) || simple.includes(k) || nested.includes(k)) continue;
    (v !== null && typeof v === "object" ? nested : simple).push(k);
  }
  return [...simple, ...nested].slice(0, 8);
}
function tableValue(value: unknown, w: Pick<ViewWidget, "columns" | "groupBy" | "sortBy" | "desc" | "limit">, secrets: string[]): ViewTable | null {
  if (!Array.isArray(value) || !value.length) return null;
  const items = value.slice(0, 5000).map(x => (obj(x) ? x : { valor: x }));
  if (w.groupBy) {
    const counts = new Map<string, number>();
    for (const it of items) { const k = cell(read(it, w.groupBy), secrets, 60) || "(sin valor)"; counts.set(k, (counts.get(k) ?? 0) + 1); }
    const rows = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es")).slice(0, 30).map(([k, n]) => [k, String(n)]);
    return { type: "table", columns: [w.groupBy.split(".").at(-1)!, "Cantidad"], rows, total: items.length, bars: true };
  }
  const ordered = w.sortBy ? [...items].sort((a, b) => (w.desc ? -1 : 1) * compare(read(a, w.sortBy!), read(b, w.sortBy!))) : items;
  const columns = w.columns?.length ? w.columns : detectColumns(items);
  const rows = ordered.slice(0, Math.min(w.limit ?? 50, 100)).map(it => columns.map(c => cell(read(it, c), secrets, 100)));
  return { type: "table", columns: columns.map(c => c.split(".").at(-1)!), rows, total: items.length };
}
function pairsValue(value: unknown, secrets: string[]): ViewPairs | null {
  if (!obj(value)) return null;
  const pairs = Object.entries(value).filter(([k]) => !isBlockedKey(k)).slice(0, 30).map(([k, v]): [string, string] => [k.slice(0, 60), cell(v, secrets, 160)]);
  return pairs.length ? { type: "kv", pairs } : null;
}

function widgetValue(w: ViewWidget, data: unknown, secrets: string[]): ViewValue {
  const value = read(data, w.path ?? "");
  if (w.kind === "table") return tableValue(value, w, secrets);
  if (w.kind === "kv") return pairsValue(value, secrets);
  if (w.kind === "text") return longText(value, secrets, 4000);
  if (w.kind === "alerts") {
    if (!Array.isArray(value)) return null;
    return value.slice(0, 20).flatMap((item): ViewAlert[] => {
      const title = safeText(obj(item) ? item.title : item, secrets, 180);
      if (!title) return [];
      return [{ title, severity: obj(item) && item.severity === "critical" ? "critical" : obj(item) && item.severity === "warning" ? "warning" : "info" }];
    });
  }
  if (typeof value === "number" && Number.isFinite(value) && !secrets.includes(String(value))) return value;
  return w.kind === "metric" ? safeText(value, secrets, 100) : null;
}

/** Conserva la última lectura válida cuando falla o la rama no produjo datos. */
export function updateView(view: TemplateView, previous: ViewState | undefined, at: string, ok: boolean, raw: unknown, secrets: string[]): ViewState {
  const source = sourceOf(view);
  const prior = previous?.source === source ? previous : undefined;
  // Una ejecución antigua que termina de persistir tarde no pisa una muestra más reciente.
  if (prior && prior.attempt.at > at) return prior;
  let data = raw;
  if (typeof data === "string" && data.length <= 128_000 && /^\s*[\[{]/.test(data)) {
    try { data = JSON.parse(data); } catch { /* la salida puede ser texto */ }
  }
  const values = ok ? view.widgets.map(w => widgetValue(w, data, secrets)) : [];
  const status = !ok ? "error" : values.every(v => v === null) ? "missing" : "ok";
  const next: ViewState = { source, attempt: { at, status }, latest: prior?.latest, series: prior?.series ?? [] };
  if (status !== "ok") return next;
  next.latest = { at, values };
  next.series = view.widgets.map((w, index) => {
    const value = values[index];
    const series = prior?.series[index] ?? [];
    return w.kind === "trend" && typeof value === "number"
      ? [...series.filter(p => p.at !== at), { at, value }].slice(-60)
      : series;
  });
  return next;
}

// ---------------------------------------------------------------- lectura de salidas guardadas y vista automática
/** La salida de una tarjeta como dato: JSON si lo es; una lista recortada a mitad se aprovecha hasta la última fila completa; si no, el texto tal cual. */
export function parseStepOutput(output: string): unknown {
  const t = output.trim();
  if (!/^[[{]/.test(t)) return output;
  try { return JSON.parse(t); } catch { /* recortada o texto */ }
  if (t.startsWith("[")) {
    const cut = t.lastIndexOf("},");
    if (cut > 0) { try { return JSON.parse(t.slice(0, cut + 1) + "]"); } catch { /* texto */ } }
  }
  return output;
}

export type AutoKind = WidgetKind | "file";
export interface AutoWidget {
  kind: AutoKind;
  title: string;
  value: ViewValue;
  /** `trend`: las lecturas de la misma tarjeta en las corridas guardadas (de la más vieja a la más nueva). */
  series?: Array<{ at: string; value: number }>;
  /** `file`: ruta de un video o imagen que dejó la tarjeta. */
  file?: { path: string; media: "image" | "video" };
}
export interface AutoView { stepId: string; stepTitle: string; at: string; widgets: AutoWidget[] }

/**
 * Ruta absoluta de ESTE equipo: «C:\…» / «C:/…» o «/…». Una ruta de red (UNC «\\host\recurso», «//host/recurso», «\\?\…») o relativa NO lo es:
 * abrirla mandaría credenciales de red a otra máquina o saldría de lo que produjo la corrida.
 */
export const esRutaLocalAbsoluta = (p: string): boolean => /^(?:[a-z]:[\\/][^\\/]|\/[^\\/])/i.test(p);
const MEDIA = /\.(png|jpe?g|gif|webp|svg|mp4|webm|mov|mkv)$/i;
/** Una ruta de archivo de video o imagen (absoluta o file://), de una sola línea. */
export function mediaPath(v: unknown): { path: string; media: "image" | "video" } | null {
  if (typeof v !== "string") return null;
  const p = v.trim().replace(/^file:\/\/\/(?=[a-z]:)/i, "").replace(/^file:\/\/(?=\/)/i, "");
  if (!p || p.length > 400 || /[\r\n\u0000]/.test(p) || !MEDIA.test(p) || !esRutaLocalAbsoluta(p)) return null;
  return { path: p, media: /\.(mp4|webm|mov|mkv)$/i.test(p) ? "video" : "image" };
}
const NUMBER = /^\s*-?\d+(?:[.,]\d+)?\s*$/;
const STATE_KEY = /^(status|estado|state|prioridad|priority|tipo|type)$/i;

/** Vista de resultado automática: la salida de la última tarjeta con datos de la última corrida exitosa. Sin corridas buenas ni datos → null. */
export function autoResultView(runs: RunRecord[]): AutoView | null {
  const run = runs.find(r => r.ok);
  if (!run) return null;
  let step: RunRecord["steps"][number] | undefined;
  for (let i = run.steps.length - 1; i >= 0 && !step; i--) {
    const s = run.steps[i];
    if (s.kind !== "trigger" && s.status === "ok" && !s.skipped && s.output?.trim()) step = s;
  }
  if (!step?.output) return null;
  const base = { stepId: step.id, stepTitle: step.title, at: run.at };
  const raw = step.output, data = parseStepOutput(raw), title = step.title;
  const widgets: AutoWidget[] = [];
  const file = mediaPath(data);
  if (file) widgets.push({ kind: "file", title, value: null, file });
  else if (typeof data === "number" || (typeof data === "string" && NUMBER.test(data))) {
    const num = typeof data === "number" ? data : Number(data.replace(",", "."));
    const series = [...runs].reverse().flatMap(r => {
      const o = r.ok ? r.steps.find(s => s.id === step!.id && s.status === "ok")?.output : undefined;
      const n = o !== undefined && NUMBER.test(o) ? Number(o.replace(",", ".")) : undefined;
      return n !== undefined && Number.isFinite(n) ? [{ at: r.at, value: n }] : [];
    });
    if (Number.isFinite(num)) widgets.push({ kind: "trend", title, value: num, series });
  } else if (Array.isArray(data)) {
    const table = tableValue(data, {}, []);
    if (table) {
      const key = table.columns.find(c => STATE_KEY.test(c));
      const counts = key ? tableValue(data, { groupBy: key }, []) : null;
      if (counts && counts.rows.length > 1 && counts.rows.length <= 12) widgets.push({ kind: "table", title: `${title} · por ${key}`, value: counts });
      widgets.push({ kind: "table", title, value: table });
    }
  } else if (obj(data)) {
    const pairs = pairsValue(data, []);
    if (pairs) widgets.push({ kind: "kv", title, value: pairs });
    for (const v of Object.values(data).slice(0, 30)) {
      const f = mediaPath(v);
      if (f && widgets.filter(w => w.kind === "file").length < 3 && !widgets.some(w => w.file?.path === f.path)) widgets.push({ kind: "file", title: f.path.split(/[\/]/).at(-1)!, value: null, file: f });
    }
  } else if (typeof data === "string" && data.trim()) {
    const t = longText(data, [], 4000);
    if (t) widgets.push({ kind: "text", title, value: t });
  }
  return widgets.length ? { ...base, widgets } : null;
}

/**
 * Lecturas de unas vistas calculadas desde corridas guardadas (su salida ya viene sin secretos). Sirve para repintar al cambiar la spec sin esperar otra ejecución.
 * Con una LISTA de corridas (la más nueva primero) cada vista toma la primera corrida buena DE SU FLUJO que tenga la tarjeta: con ids de tarjeta repetidos entre
 * flujos no se lee la del flujo equivocado. Una corrida guarda el NOMBRE de su flujo cuando la plantilla tiene varios (y nada si tiene uno); `flows` traduce id → nombre.
 * `previous` conserva las series de las vistas que no cambiaron.
 */
export function statesFromRun(views: TemplateView[], runs: RunRecord | RunRecord[] | undefined, previous: ViewStates = {}, flows: Array<{ id: string; name?: string }> = []): ViewStates {
  const out: ViewStates = {}, list = Array.isArray(runs) ? runs : runs ? [runs] : [], lista = Array.isArray(runs);
  for (const v of views) {
    const keep = previous[v.id]?.source === sourceOf(v) ? previous[v.id] : undefined;
    const nombre = flows.find(f => f.id === v.flow)?.name;
    const delFlujo = (r: RunRecord) => !r.flow || r.flow === v.flow || (nombre !== undefined && r.flow === nombre);
    let rec: RunRecord | undefined, step: RunRecord["steps"][number] | undefined;
    for (const r of list) {
      if ((lista && !r.ok) || !delFlujo(r)) continue;
      step = [...r.steps].reverse().find(s => s.id === v.step && s.status === "ok" && s.output !== undefined);
      if (step) { rec = r; break; }
    }
    if (rec && step?.output !== undefined) out[v.id] = updateView(v, keep, rec.at, true, parseStepOutput(step.output), []);
    else if (keep) out[v.id] = keep;
  }
  return out;
}

/** Las vistas que mandan para un bot: su vista propia (override) si la tiene; si no, las de su plantilla (o, sin plantilla, las del bot). */
export const vistasEfectivas = (bot: { views?: TemplateView[] } | undefined, tpl: { views?: TemplateView[] } | undefined): TemplateView[] =>
  bot?.views?.length ? bot.views : tpl ? tpl.views ?? [] : [];

/** Los flujos y tarjetas que existen en una corrida guardada: sirve para validar vistas de un bot sin plantilla. */
export function flowsOfRun(run: RunRecord | undefined): Array<Pick<Flow, "id" | "steps">> {
  if (!run) return [];
  return [{ id: run.flow ?? "principal", steps: run.steps.map(s => ({ id: s.id, kind: s.kind, title: s.title })) as unknown as Flow["steps"] }];
}
