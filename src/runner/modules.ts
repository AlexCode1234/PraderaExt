/**
 * Módulos nativos de pasos (no requieren MCP): fs, excel, pdf, ai (con memoria local), table, http, logic.aggregate.
 * Todos reciben el paso YA interpolado y un entorno con el storage de la extensión.
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as os from "node:os";
import fg from "fast-glob";
import ExcelJS from "exceljs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { ocrMode, fillPdfWithOcr } from "./ocr";
import type { FsStep, ExcelStep, PdfStep, AiStep, TableStep, HttpStep, LogicStep, EngineId, SwitchCase, LlmTrace } from "../types";
import type { LlmResult } from "./llm";
import type { Databases } from "./db";
import { memoryFor, memoryIsRemote, windowOf } from "./memoria";
import { toolSpecs, runToolLoop, toolCallsLimit, toolSecondsLimit, type ToolSpec, type ToolOutcome } from "./iaTools";
import { mask } from "./traza";
import { maskSecrets } from "./codeHash";

export interface ModuleEnv {
  storageDir: string;                                          // globalStorageUri.fsPath
  workspaceDir?: string;
  llm: (engine: EngineId | undefined, prompt: string) => Promise<string>;
  log: (s: string) => void;
  /** 0.20.0 — la misma llamada a la IA pero con medición (tokens, costo, modelo) y con prompt de sistema y modelo propios. Sin ella se usa `llm` y la medición queda «no informada». */
  llmx?: (engine: EngineId | undefined, prompt: string, o: { system?: string; model?: string; timeoutMs?: number }) => Promise<LlmResult>;
  /** Recibe la medición de la llamada en curso (el motor la deja en el registro de la tarjeta). */
  sink?: (t: LlmTrace, parcial?: boolean) => void;   // parcial: avance de un bucle de herramientas (la traza final ya suma todas las rondas)
  /** Bases de datos (memoria «por red» y herramientas de conocimiento). */
  dbs?: Databases;
  /** Valores que no deben quedar en la traza ni volver a la IA (entradas secretas, llaves, cabeceras). */
  secrets?: readonly string[];
  /** Ejecuta UNA herramienta ya validada de la tarjeta de IA (http, MCP, otro flujo, conocimiento, tabla). */
  toolExec?: (spec: ToolSpec, args: Record<string, unknown>) => Promise<ToolOutcome>;
}

export const expandPath = (p: string, env: ModuleEnv) => {
  if (p.startsWith("~")) p = path.join(os.homedir(), p.slice(1));
  return path.isAbsolute(p) ? p : path.join(env.workspaceDir ?? process.cwd(), p);
};
export const asRows = (v: unknown): Record<string, unknown>[] => {
  if (Array.isArray(v)) return v as Record<string, unknown>[];
  if (typeof v === "string") { try { const j = JSON.parse(v); return Array.isArray(j) ? j : [j]; } catch { return []; } }
  return v ? [v as Record<string, unknown>] : [];
};

// ---------------------------------------------------------------- fs
export async function runFs(s: FsStep, env: ModuleEnv) {
  const p = expandPath(s.path, env);
  switch (s.op) {
    case "list": return (await fs.readdir(p, { withFileTypes: true })).map(d => ({ name: d.name, dir: d.isDirectory(), path: path.join(p, d.name) }));
    case "glob": return (await fg(s.pattern ?? "**/*", { cwd: p, absolute: true, onlyFiles: true })).sort();
    case "read": return await fs.readFile(p, "utf8");
    case "write": await fs.mkdir(path.dirname(p), { recursive: true }); await fs.writeFile(p, s.content ?? ""); return p;
    case "copy": case "move": {
      if (!s.to) throw new Error(`fs.${s.op}: falta "to"`);
      let to = expandPath(s.to, env);
      // si el destino es una carpeta (existe como tal o termina en / o \), conserva el nombre original
      const isDir = /[\\/]$/.test(s.to) || await fs.stat(to).then(st => st.isDirectory(), () => false);
      if (isDir) to = path.join(to, path.basename(p));
      await fs.mkdir(path.dirname(to), { recursive: true });
      if (s.op === "copy") await fs.copyFile(p, to);
      else await fs.rename(p, to).catch(async () => { await fs.copyFile(p, to); await fs.rm(p, { force: true }); });   // rename falla entre discos
      return to;
    }
    case "delete": await fs.rm(p, { recursive: true, force: true }); return p;
  }
}

// ---------------------------------------------------------------- excel
export async function runExcel(s: ExcelStep, env: ModuleEnv) {
  const files = s.path.includes("[") ? asRows(s.path).map(String) : [s.path];   // acepta un array serializado de rutas ({{steps.archivos}})
  if (s.op === "read") {
    const all: Record<string, unknown>[] = [];
    for (const f of files) {
      const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(expandPath(f, env));
      const ws = s.sheet ? wb.getWorksheet(s.sheet) : wb.worksheets[0];
      if (!ws) throw new Error(`Hoja "${s.sheet}" no existe en ${f}`);
      const headers = (ws.getRow(1).values as unknown[]).map(h => String(h ?? "").trim());
      ws.eachRow((row, i) => {
        if (i === 1) return;
        const o: Record<string, unknown> = { _file: path.basename(f) };
        (row.values as unknown[]).forEach((v, j) => { if (headers[j]) o[headers[j]] = v && typeof v === "object" && "result" in (v as object) ? (v as { result: unknown }).result : v; });
        all.push(o);
      });
    }
    return all;
  }
  const p = expandPath(files[0], env), rows = asRows(s.rows);
  const wb = new ExcelJS.Workbook();
  if (s.op === "append") { try { await wb.xlsx.readFile(p); } catch { /* nuevo */ } }
  const ws = wb.getWorksheet(s.sheet ?? "Hoja1") ?? wb.addWorksheet(s.sheet ?? "Hoja1");
  const headers = [...new Set(rows.flatMap(r => Object.keys(r)))];
  if (ws.rowCount === 0) ws.addRow(headers);
  for (const r of rows) ws.addRow(headers.map(h => r[h] ?? ""));
  await fs.mkdir(path.dirname(p), { recursive: true }); await wb.xlsx.writeFile(p);
  return p;
}

// ---------------------------------------------------------------- pdf
export async function runPdf(s: PdfStep, env: ModuleEnv) {
  if (s.op === "extract") {
    const { extractText } = await import("unpdf");
    const buf = await fs.readFile(expandPath(s.path, env)), mode = ocrMode(s.ocr);
    const raw = (await extractText(new Uint8Array(buf), { mergePages: false })).text as string[];
    const got = await fillPdfWithOcr(buf, raw, mode, { log: env.log });
    if (got.ocr) env.log(`[pdf] OCR en ${got.ocr} página(s) de ${raw.length}`);
    if (got.aviso) env.log(`[pdf] ${got.aviso}`);
    return got.pages.join("\n\n");
  }
  if (s.op === "merge") {
    const out = await PDFDocument.create();
    for (const f of s.inputs ?? []) { const d = await PDFDocument.load(await fs.readFile(expandPath(f, env))); (await out.copyPages(d, d.getPageIndices())).forEach(p => out.addPage(p)); }
    const target = expandPath(s.out ?? s.path, env); await fs.mkdir(path.dirname(target), { recursive: true }); await fs.writeFile(target, await out.save()); return target;
  }
  if (s.op === "stamp") {
    const doc = await PDFDocument.load(await fs.readFile(expandPath(s.path, env)));
    const font = await doc.embedFont(StandardFonts.Helvetica);
    doc.getPages()[0].drawText(s.text ?? "", { x: s.x ?? 40, y: s.y ?? 40, size: 10, font, color: rgb(0.1, 0.1, 0.1) });
    const target = expandPath(s.out ?? s.path, env); await fs.writeFile(target, await doc.save()); return target;
  }
  // create: texto plano / markdown simple (# título, - viñetas, | tablas |) → PDF A4 paginado
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595, H = 842, M = 48; let page = doc.addPage([W, H]), y = H - M;
  const line = (t: string, size = 10, f = font, color = rgb(0.12, 0.12, 0.14)) => {
    if (y < M + size) { page = doc.addPage([W, H]); y = H - M; }
    for (const chunk of wrap(t, f, size, W - 2 * M)) { page.drawText(chunk, { x: M, y, size, font: f, color }); y -= size * 1.45; }
  };
  if (s.heading) { line(s.heading, 20, bold); y -= 8; }
  for (const raw of (s.text ?? "").split("\n")) {
    const t = raw.trimEnd();
    if (t.startsWith("# ")) { y -= 6; line(t.slice(2), 15, bold); }
    else if (t.startsWith("## ")) { y -= 4; line(t.slice(3), 12, bold); }
    else if (t.startsWith("- ")) line("•  " + t.slice(2));
    else if (t.startsWith("|")) line(t.split("|").filter(c => c.trim() && !/^-+$/.test(c.trim())).map(c => c.trim().padEnd(18)).join(" "), 9);
    else if (!t) y -= 6;
    else line(t);
  }
  const target = expandPath(s.out ?? s.path, env); await fs.mkdir(path.dirname(target), { recursive: true }); await fs.writeFile(target, await doc.save());
  return target;
}
function wrap(t: string, font: { widthOfTextAtSize(s: string, n: number): number }, size: number, max: number) {
  const words = t.split(" "), lines: string[] = []; let cur = "";
  for (const w of words) { const test = cur ? cur + " " + w : w; if (font.widthOfTextAtSize(test, size) > max && cur) { lines.push(cur); cur = w; } else cur = test; }
  if (cur) lines.push(cur); return lines.length ? lines : [""];
}

// ---------------------------------------------------------------- ai con memoria (local o por red), prompt de sistema, herramientas y medición
export async function runAi(s: AiStep, env: ModuleEnv, lectura?: ReturnType<typeof import("./lecturaEditorial").prepararLecturaEditorial>) {
  if (lectura && toolSpecs(s.tools, s.title || s.id).length) throw new Error("La tarjeta de lectura editorial solo admite una respuesta de texto.");
  const remote = memoryIsRemote(s), mem = memoryFor(s, env), secrets = env.secrets ?? [];
  if (s.memory.mode === "new") await mem.reset();
  const { total, recent } = await mem.load(windowOf(s.memory.window));
  const where = remote ? `compartida (${mem.label})` : "local";
  const prompt = lectura ? lectura.mensaje(recent) : [
    `Eres un módulo de IA dentro de un flujo automatizado. Tienes una memoria ${where} llamada "${s.memory.name}" con ${total} entradas; aquí van las últimas:`,
    ...recent.map(e => `[${e.at}] Q: ${e.q}\nA: ${e.a}`),
    s.context ? `\nContexto del flujo:\n${s.context}` : "",
    `\nTarea actual:\n${s.prompt}`,
    `\nResponde solo con el resultado pedido, sin preámbulos. Si piden JSON, devuelve JSON válido.`,
  ].join("\n");
  const system = lectura?.system ?? (typeof s.system === "string" && s.system.trim() ? s.system.trim() : undefined), model = typeof s.model === "string" && s.model.trim() ? s.model.trim() : undefined;
  const call = env.llmx ?? (async (engine, p, o): Promise<LlmResult> => { const t0 = Date.now(); const text = await env.llm(engine, o.system ? `${o.system}\n\n${p}` : p); return { text, connection: engine ?? "", ms: Date.now() - t0 }; });
  const specs = toolSpecs(s.tools, s.title || s.id);
  let answer: string;
  if (specs.length) {
    if (!env.toolExec) throw new Error(`«${s.title || s.id}»: las herramientas de la IA no están disponibles en este contexto.`);
    try {
      const r = await runToolLoop({
        prompt, system, specs, maxCalls: toolCallsLimit(s.maxToolCalls), maxSeconds: toolSecondsLimit(s.toolSeconds), mask: t => mask(t, secrets),
        llm: (p, sys, timeoutMs) => call(s.engine, p, { system: sys, model, timeoutMs }),
        exec: (spec, args) => env.toolExec!(spec, args),
        onTrace: t => env.sink?.(t, true),
      });
      answer = r.text; env.sink?.(r.trace);
    } catch (e) { if (e instanceof Error && "trace" in e) env.sink?.((e as { trace: LlmTrace }).trace); throw e; }
  } else {
    const r = await call(s.engine, prompt, { system, model });
    answer = r.text;
    env.sink?.({ connection: r.connection, ...(r.connectionName ? { connectionName: r.connectionName } : {}), ...(r.model || model ? { model: r.model ?? model } : {}), ...(system ? { system } : {}), prompt, response: r.text, ...(r.tokens ? { tokens: r.tokens } : {}), ...(typeof r.costUsd === "number" ? { costUsd: r.costUsd } : {}), ms: r.ms });
  }
  const total2 = await mem.append({ at: new Date().toISOString(), q: mask(s.prompt, secrets).slice(0, 400), a: mask(answer, secrets).slice(0, 2000) });
  env.log(`[ai] memoria ${s.memory.name}${remote ? ` (${mem.label})` : ""}: ${total2} entradas`);
  try { return JSON.parse(answer); } catch { return answer; }
}

// ---------------------------------------------------------------- tablas locales
export async function runTable(s: TableStep, env: ModuleEnv) {
  const dir = path.join(env.storageDir, "tables"); await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${s.table.replace(/[^\w-]/g, "_")}.json`);
  let rows: Record<string, unknown>[] = [];
  try { rows = JSON.parse(await fs.readFile(file, "utf8")); } catch { /* nueva */ }
  const save = () => fs.writeFile(file, JSON.stringify(rows, null, 1));
  switch (s.op) {
    case "create": if (!rows.length) await save(); return { table: s.table, rows: rows.length };
    case "clear": rows = []; await save(); return { table: s.table, rows: 0 };
    case "insert": rows.push(...asRows(s.rows).map(r => ({ ...r, _at: new Date().toISOString() }))); await save(); return { table: s.table, rows: rows.length };
    case "upsert": {
      const key = s.key ?? "id";
      for (const r of asRows(s.rows)) { const i = rows.findIndex(x => x[key] === r[key]); const v = { ...r, _at: new Date().toISOString() }; if (i >= 0) rows[i] = { ...rows[i], ...v }; else rows.push(v); }
      await save(); return { table: s.table, rows: rows.length };
    }
    case "query": {
      let out = rows;
      for (const [k, v] of Object.entries(s.where ?? {})) out = out.filter(r => String(r[k]) === String(v));
      return out.slice(0, s.limit ?? 500);
    }
  }
}

// ---------------------------------------------------------------- http
export async function runHttp(s: HttpStep) {
  const headers: Record<string, string> = { "content-type": "application/json", ...(s.headers ?? {}) };
  const body = s.body == null ? undefined : typeof s.body === "string" ? s.body : JSON.stringify(s.body);
  let encoded = "";
  if (s.auth) {
    const { username, password } = s.auth;
    if (!/^https:\/\//i.test(s.url)) throw new Error("La autenticación Basic requiere una dirección HTTPS.");
    if (!username.trim() || /[:\x00-\x1f\x7f]/.test(username)) throw new Error("La autenticación Basic necesita un usuario resuelto, sin dos puntos ni caracteres de control.");
    if (!password.trim() || /[\x00-\x1f\x7f]/.test(password)) throw new Error("La autenticación Basic necesita una variable secreta con un valor válido.");
    encoded = Buffer.from(`${username}:${password}`, "utf8").toString("base64");
    headers.Authorization = `Basic ${encoded}`;
  }
  const res = await fetch(s.url, { method: s.method ?? "GET", headers, body, ...(encoded ? { redirect: "manual" } : {}) });
  if (encoded && res.status >= 300 && res.status < 400) throw new Error(`HTTP ${res.status}: la API redirige la petición con Basic. Usa la URL final del servicio.`);
  const raw = await res.text();
  const text = s.auth ? maskSecrets(raw, [encoded, JSON.stringify(s.auth.password).slice(1, -1), s.auth.password]) : raw;
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
  try { return JSON.parse(text); } catch { return text; }
}

// ---------------------------------------------------------------- logic.filter
/**
 * Número desde texto de planilla o web: "$ 9.990" → 9990 · "1.234,50" → 1234.5 · "0,99" → 0.99 · "1,299.00" → 1299 · "Gratis" → NaN.
 * Regla: con ambos separadores, el último es el decimal; con uno solo, es decimal si no deja grupos de exactamente 3 dígitos.
 */
export function parseNumber(v: unknown): number {
  if (typeof v === "number") return v;
  if (v == null) return NaN;
  let s = String(v).replace(/[^\d.,-]/g, "");
  if (!/\d/.test(s)) return NaN;
  const lastDot = s.lastIndexOf("."), lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    const dec = lastDot > lastComma ? "." : ",", thou = dec === "." ? "," : ".";
    s = s.split(thou).join("").replace(dec, ".");
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? "." : ",", parts = s.split(sep);
    const thousands = parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && parts[0].replace("-", "").length >= 1 && parts[0].replace("-", "") !== "0");
    s = thousands ? parts.join("") : parts.join(".");
  }
  return Number(s);
}
const DATE = /^\d{4}-\d{2}-\d{2}/;
export type CmpOp = "<" | "<=" | ">" | ">=" | "==" | "!=" | "contains";
/**
 * Compara dos valores como lo haría una persona: fechas AAAA-MM-DD por día, números aunque vengan como "$ 9.990",
 * y texto sin distinguir mayúsculas. La usan «Filtrar filas» y «Según el valor».
 */
export function compare(have: unknown, cmp: CmpOp | string, want: unknown): boolean {
  if (cmp === "contains") return String(have ?? "").toLowerCase().includes(String(want ?? "").toLowerCase());
  // fechas (2026-11-16 o 2026-11-16T09:00…): se comparan por día
  if (DATE.test(String(have ?? "")) && DATE.test(String(want ?? ""))) {
    const a = String(have).slice(0, 10), b = String(want).slice(0, 10);
    return cmp === "==" ? a === b : cmp === "!=" ? a !== b : cmp === "<" ? a < b : cmp === "<=" ? a <= b : cmp === ">" ? a > b : a >= b;
  }
  const hn = parseNumber(have), wn = parseNumber(want);
  if (cmp === "==" || cmp === "!=") {
    const eq = !isNaN(hn) && !isNaN(wn) ? hn === wn : String(have ?? "").trim().toLowerCase() === String(want ?? "").trim().toLowerCase();
    return cmp === "==" ? eq : !eq;
  }
  if (isNaN(hn) || isNaN(wn)) return false;          // sin número no se puede comparar: no cumple
  return cmp === "<" ? hn < wn : cmp === "<=" ? hn <= wn : cmp === ">" ? hn > wn : hn >= wn;
}
export function runFilter(s: LogicStep) {
  const rows = asRows(s.rows), field = s.field ?? "", cmp = s.cmp ?? "==", want = s.value;
  return rows.filter(r => compare(field ? (r as Record<string, unknown>)[field] : r, cmp, want));
}

// ---------------------------------------------------------------- logic.switch
/** «Según el valor»: índice del primer caso que calza con `value` (-1 = ninguno → salida «si no»). */
export function matchCase(value: unknown, cases: SwitchCase[] | undefined): number {
  return (cases ?? []).findIndex(c => {
    if (!c || typeof c !== "object") return false;
    if (c.contains !== undefined && c.contains !== "") return compare(value, "contains", c.contains);
    if (c.cmp) return compare(value, c.cmp, c.value);
    if (c.equals !== undefined) return compare(value, "==", c.equals);
    return false;
  });
}

// ---------------------------------------------------------------- logic.sort / unique / limit / fields / merge
type Row = Record<string, unknown>;
const isObj = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const cell = (r: unknown, col: string): unknown => (col ? (isObj(r) ? r[col] : undefined) : r);
const empty = (v: unknown) => v == null || (typeof v === "string" && !v.trim());
/** ¿El valor es un número escrito ("$ 9.990", "12,5 %", 7)? "Producto 3" no lo es. */
export function looksNumber(v: unknown): boolean {
  if (typeof v === "number") return !isNaN(v);
  if (typeof v !== "string") return false;
  return /^[-+]?\d[\d.,]*$/.test(v.replace(/[\s$€£¥%]|CLP|USD|EUR|UF/gi, ""));
}
/** Lista escrita ("a, b"), JSON (["a","b"]) o array → nombres limpios. */
export function asList(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(x => String(x).trim()).filter(Boolean);
  if (typeof v !== "string" || !v.trim()) return [];
  if (v.trim().startsWith("[")) { try { const j = JSON.parse(v); if (Array.isArray(j)) return j.map(x => String(x).trim()).filter(Boolean); } catch { /* lista escrita */ } }
  return v.split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
}
const asMap = (v: unknown, what: string): Record<string, string> => {
  if (v == null || v === "") return {};
  let o: unknown = v;
  if (typeof v === "string") { try { o = JSON.parse(v); } catch { throw new Error(`${what}: se esperaba un objeto JSON como {"columna": "valor"}`); } }
  if (!isObj(o)) throw new Error(`${what}: se esperaba un objeto JSON como {"columna": "valor"}`);
  return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, typeof x === "string" ? x : x == null ? "" : JSON.stringify(x)]));
};
const int = (v: unknown, d: number) => { const n = Math.floor(Number(v)); return v === undefined || v === null || v === "" || isNaN(n) || n < 0 ? d : n; };

/**
 * Ordena por una columna. `as`: auto (fecha si todas lo son; número si todas lo parecen; si no, texto), number, date o text.
 * El texto se ordena en español (la á va junto a la a, la ñ después de la n). Las filas sin valor quedan siempre al final.
 */
export function runSort(s: LogicStep): unknown[] {
  const rows = asRows(s.rows) as unknown[], by = (s.by ?? "").trim(), desc = s.dir === "desc";
  const have = rows.map(r => cell(r, by)).filter(v => !empty(v));
  const kind = s.as && s.as !== "auto" ? s.as : have.length && have.every(v => DATE.test(String(v))) ? "date" : have.length && have.every(looksNumber) ? "number" : "text";
  const col = new Intl.Collator("es", { sensitivity: "base", numeric: true });
  const cmp = (a: unknown, b: unknown): number => {
    if (kind === "number") { const x = parseNumber(a), y = parseNumber(b); return isNaN(x) || isNaN(y) ? (isNaN(x) ? 1 : 0) - (isNaN(y) ? 1 : 0) : x - y; }
    if (kind === "date") { const x = String(a).slice(0, 19), y = String(b).slice(0, 19); return x < y ? -1 : x > y ? 1 : 0; }
    return col.compare(String(a), String(b));
  };
  return rows.map((r, i) => ({ r, i, v: cell(r, by) })).sort((x, y) => {
    const ex = empty(x.v) || (kind === "number" && isNaN(parseNumber(x.v))), ey = empty(y.v) || (kind === "number" && isNaN(parseNumber(y.v)));
    if (ex || ey) return ex === ey ? x.i - y.i : ex ? 1 : -1;
    return (desc ? -1 : 1) * cmp(x.v, y.v) || x.i - y.i;
  }).map(x => x.r);
}
/** Quita repetidos: por la columna `by` (sin distinguir mayúsculas ni espacios sobrantes) o por la fila completa. Queda la primera de cada una; las filas sin esa columna se conservan todas. */
export function runUnique(s: LogicStep): unknown[] {
  const by = (s.by ?? "").trim(), seen = new Set<string>();
  return (asRows(s.rows) as unknown[]).filter(r => {
    const v = cell(r, by);
    if (by && empty(v)) return true;
    const k = by ? String(v).trim().toLowerCase() : JSON.stringify(r);
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
}
/** Primeras o últimas `count` filas, saltándose `skip` desde ese mismo extremo. Sin `count` = todas las que queden. */
export function runLimit(s: LogicStep): unknown[] {
  const rows = asRows(s.rows) as unknown[], skip = int(s.skip, 0), count = int(s.count, Infinity);
  if (s.from === "last") { const end = Math.max(0, rows.length - skip); return rows.slice(Math.max(0, end - count), end); }
  return rows.slice(skip, count === Infinity ? undefined : skip + count);
}
/**
 * Columnas: `keep` deja solo esas (si una falta queda vacía), `drop` quita, `rename` cambia nombres y `add` agrega columnas
 * calculadas; `calc(plantilla, fila)` resuelve los {{fila.columna}} de cada una contra la fila ORIGINAL.
 */
export function runFields(s: LogicStep, calc: (tpl: string, row: Row) => string = (t, row) => t.replace(/\{\{\s*fila\.([\p{L}\p{N}_.-]+)\s*\}\}/gu, (_, k: string) => { const v = row[k]; return v == null ? "" : typeof v === "string" ? v : JSON.stringify(v); })): Row[] {
  const keep = asList(s.keep), drop = new Set(asList(s.drop)), rename = asMap(s.rename, "Renombrar"), add = asMap(s.add, "Columnas nuevas");
  return (asRows(s.rows) as unknown[]).map(raw => {
    const row: Row = isObj(raw) ? raw : { valor: raw };
    let out: Row = keep.length ? Object.fromEntries(keep.map(k => [k, row[k] ?? ""])) : { ...row };
    for (const k of drop) delete out[k];
    if (Object.keys(rename).length) out = Object.fromEntries(Object.entries(out).map(([k, v]) => [rename[k] || k, v]));
    for (const [k, tpl] of Object.entries(add)) out[k] = calc(tpl, row);
    return out;
  });
}
/**
 * Une dos listas. concat: una después de la otra. lookup («buscar y completar»): a cada fila de `rows` le agrega las columnas
 * de la primera fila de `with` cuya columna `onWith` (por defecto la misma `on`) vale lo mismo; lo que la fila ya trae no se pisa
 * (salvo que esté vacío). Las filas sin pareja quedan como estaban.
 */
export function runMerge(s: LogicStep): unknown[] {
  const a = asRows(s.rows) as unknown[], b = asRows(s.with) as unknown[];
  if (s.mode === "except") {
    // Deja solo las filas cuyo valor de `on` NO aparece en `with` (una lista de textos, o filas con la columna `onWith`).
    const on = (s.on ?? "").trim(), onB = (s.onWith ?? "").trim() || on, k = (v: unknown) => (empty(v) ? "" : String(v).trim().toLowerCase());
    const vistos = new Set<string>(); for (const r of b) { const v = isObj(r) ? r[onB] : r; if (k(v)) vistos.add(k(v)); }
    return a.filter(r => { const v = on ? (isObj(r) ? r[on] : undefined) : r; return !k(v) || !vistos.has(k(v)); });
  }
  if (s.mode !== "lookup") return [...a, ...b];
  const on = (s.on ?? "").trim(), onB = (s.onWith ?? "").trim() || on;
  if (!on) throw new Error("Unir listas: falta la columna por la que se cruzan");
  const key = (v: unknown) => (empty(v) ? "" : looksNumber(v) ? "n:" + parseNumber(v) : "t:" + String(v).trim().toLowerCase());
  const idx = new Map<string, Row>();
  for (const r of b) { if (!isObj(r)) continue; const k = key(r[onB]); if (k && !idx.has(k)) idx.set(k, r); }
  return a.map(r => {
    if (!isObj(r)) return r;
    const m = idx.get(key(r[on])); if (!m) return r;
    const out: Row = { ...m, ...r };
    for (const [k, v] of Object.entries(r)) if (empty(v) && !empty(m[k])) out[k] = m[k];
    if (onB !== on && !(onB in r)) delete out[onB];
    return out;
  });
}

// ---------------------------------------------------------------- logic.date
const p2 = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
/** Fecha desde texto: AAAA-MM-DD, AAAA-MM-DD HH:mm, ISO completo, DD-MM-AAAA o DD/MM/AAAA (con hora opcional). Sin hora = medianoche local. */
export function parseDate(v: unknown, now: Date = new Date()): { date: Date; hasTime: boolean } {
  if (v instanceof Date) return { date: v, hasTime: true };
  const t = String(v ?? "").trim();
  if (!t || /^(ahora|now)$/i.test(t)) return { date: new Date(now), hasTime: true };
  if (/^(hoy|today)$/i.test(t)) return { date: new Date(now.getFullYear(), now.getMonth(), now.getDate()), hasTime: false };
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(t);
  if (!m) { const c = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[T\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(t); if (c) m = [c[0], c[3], c[2], c[1], c[4], c[5], c[6]] as unknown as RegExpExecArray; }
  if (m) {
    const [y, mo, d, h, mi, se] = [m[1], m[2], m[3], m[4], m[5], m[6]].map(x => (x === undefined ? 0 : Number(x)));
    const date = new Date(y, mo - 1, d, h, mi, se);
    if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) throw new Error(`Fecha y hora: la fecha "${t}" no existe`);
    return { date, hasTime: m[4] !== undefined };
  }
  if (/^\d{4}-\d{2}-\d{2}T/.test(t) || /^[A-Za-z]{3},? /.test(t)) { const date = new Date(t); if (!isNaN(date.getTime())) return { date, hasTime: true }; }
  throw new Error(`Fecha y hora: no entiendo la fecha "${t.slice(0, 40)}". Escríbela como AAAA-MM-DD (por ejemplo 2026-11-16) o DD-MM-AAAA`);
}
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
/** Formatos: date (AAAA-MM-DD) · datetime (AAAA-MM-DD HH:mm) · time (HH:mm) · cl (DD-MM-AAAA) · long (16 de noviembre de 2026) · weekday (lunes) · iso · o un patrón con AAAA MM DD HH mm ss. */
export function formatDate(d: Date, format = "date"): string {
  const f = (format || "date").trim();
  switch (f) {
    case "date": return ymd(d);
    case "datetime": return `${ymd(d)} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
    case "time": return `${p2(d.getHours())}:${p2(d.getMinutes())}`;
    case "cl": return `${p2(d.getDate())}-${p2(d.getMonth() + 1)}-${d.getFullYear()}`;
    case "long": return `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`;
    case "weekday": return DIAS[d.getDay()];
    case "iso": return d.toISOString();
  }
  return f.replace(/AAAA|YYYY|MM|DD|HH|mm|ss/g, k => (k === "AAAA" || k === "YYYY" ? String(d.getFullYear()) : p2(k === "MM" ? d.getMonth() + 1 : k === "DD" ? d.getDate() : k === "HH" ? d.getHours() : k === "mm" ? d.getMinutes() : d.getSeconds())));
}
/**
 * «Fecha y hora». add: la fecha `value` (vacío = ahora) ± `days` y `hours` → texto (AAAA-MM-DD; con hora si sumas horas o lo pides en `format`).
 * format: escribe `value` en otro formato. diff: cuánto falta desde `value` hasta `to` (vacío = ahora) en `unit` (days por defecto) → número; negativo si `to` es anterior.
 */
export function runDate(s: LogicStep, now: Date = new Date()): string | number {
  const action = s.action ?? "add";
  const base = parseDate(s.value, now);
  const num = (v: unknown, what: string) => { if (v === undefined || v === null || v === "") return 0; const n = parseNumber(v); if (isNaN(n)) throw new Error(`Fecha y hora: "${String(v).slice(0, 20)}" no es un número de ${what}`); return n; };
  if (action === "diff") {
    const to = parseDate(s.to, now), unit = s.unit ?? "days";
    if (unit === "days" && !(base.hasTime && to.hasTime)) {       // por calendario: de un día al otro, sin importar la hora
      const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
      return Math.round((day(to.date) - day(base.date)) / 86_400_000);
    }
    const ms = to.date.getTime() - base.date.getTime();
    return Math.round((ms / (unit === "minutes" ? 60_000 : unit === "hours" ? 3_600_000 : 86_400_000)) * 100) / 100;
  }
  if (action === "format") return formatDate(base.date, s.format);
  const days = num(s.days, "días"), hours = num(s.hours, "horas");
  const d = new Date(base.date);
  d.setDate(d.getDate() + Math.trunc(days));                      // por calendario: no se corre con el cambio de hora
  d.setTime(d.getTime() + ((days - Math.trunc(days)) * 24 + hours) * 3_600_000);
  return formatDate(d, s.format || (hours || (base.hasTime && String(s.value ?? "").trim() !== "") ? "datetime" : "date"));
}

// ---------------------------------------------------------------- logic.pick / split
/** Una fila de la lista: al azar, la primera o la última. Lista vacía → null. */
export function runPick(s: LogicStep, random: () => number = Math.random): unknown {
  const rows = asRows(s.rows); if (!rows.length) return null;
  if (s.how === "leastRecent") {
    const campo = s.field || "url";
    const historial = asRows(s.with);
    const ultimo = new Map(historial.map((r, i) => [r[campo], i]));
    const orden = (r: Record<string, unknown>) => ultimo.get(r[campo]) ?? -1;
    return rows.reduce((mejor, r) => orden(r) < orden(mejor) ? r : mejor);
  }
  return s.how === "first" ? rows[0] : s.how === "last" ? rows[rows.length - 1] : rows[Math.floor(random() * rows.length)];
}
/** Texto → filas: separa por `sep` (por defecto coma, punto y coma o salto de línea) y deja cada trozo en la columna `field` (por defecto "valor"). */
export function runSplit(s: LogicStep): Record<string, string>[] {
  const text = typeof s.value === "string" ? s.value : Array.isArray(s.value) ? s.value.join("\n") : String(s.value ?? "");
  const parts = (s.sep ? text.split(s.sep) : text.split(/[,;\n]+/)).map(x => x.trim()).filter(Boolean);
  const col = s.field || "valor";
  return [...new Set(parts)].map(p => ({ [col]: p }));
}

// ---------------------------------------------------------------- logic.aggregate / set
export function runAggregate(s: LogicStep) {
  const rows = asRows(s.rows), by = s.by, field = s.field, fn = s.fn ?? "sum";
  const groups = new Map<string, number[]>();
  for (const r of rows) { const k = by ? String(r[by] ?? "") : "*"; const v = Number(field ? r[field] : 1) || 0; groups.set(k, [...(groups.get(k) ?? []), v]); }
  const agg = (xs: number[]) => fn === "count" ? xs.length : fn === "avg" ? xs.reduce((a, b) => a + b, 0) / (xs.length || 1) : fn === "max" ? Math.max(...xs) : xs.reduce((a, b) => a + b, 0);
  const items = [...groups.entries()].map(([k, xs]) => ({ [by ?? "key"]: k, [fn]: Math.round(agg(xs) * 100) / 100 })).sort((a, b) => Number(b[fn]) - Number(a[fn]));
  return { count: items.length, items, markdown: items.map(i => `| ${i[by ?? "key"]} | ${i[fn]} |`).join("\n") };
}
