/**
 * CONVERTIR DATOS: CSV ↔ JSON, XML → JSON, YAML ↔ JSON. Funciones puras (sin VS Code, sin red): se prueban solas.
 *  - CSV: lector propio (comillas, saltos de línea dentro de un campo, `,` `;` o tabulador; BOM). Al escribir, tapa las «fórmulas» (=, +, -, @) para que Excel no las ejecute.
 *  - XML: `fast-xml-parser`; se RECHAZA cualquier DOCTYPE/ENTITY antes de leerlo (no hay entidades externas ni «billion laughs»).
 *  - YAML: `yaml` con esquema «core», sin etiquetas ni tipos raros y con tope de alias.
 * Todo con topes de tamaño y de filas: un archivo enorme da un error claro, no cuelga el IDE.
 */
import { XMLParser, XMLValidator } from "fast-xml-parser";
import * as YAML from "yaml";

export const CONVERT_MAX_CHARS = 50_000_000;
export const CSV_MAX_ROWS = 200_000;
export type ConvertOp = "csv-json" | "json-csv" | "xml-json" | "yaml-json" | "json-yaml";
export const CONVERT_OPS: ConvertOp[] = ["csv-json", "json-csv", "xml-json", "yaml-json", "json-yaml"];
export interface ConvertOpts { delimiter?: string; header?: boolean; numbers?: boolean; protect?: boolean }

const DELIMS: Record<string, string> = { ",": ",", ";": ";", tab: "\t", "\\t": "\t", "\t": "\t", "|": "|" };

function guardSize(text: string) { if (text.length > CONVERT_MAX_CHARS) throw new Error(`El texto es demasiado grande para convertirlo (${Math.round(text.length / 1e6)} millones de caracteres; máximo ${CONVERT_MAX_CHARS / 1e6}).`); }

/** Delimitador: en «auto», el más frecuente en la primera línea fuera de comillas (Excel en español usa «;»). */
export function sniffDelimiter(text: string): string {
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0, "|": 0 };
  let q = false;
  for (let i = 0; i < text.length && i < 20000; i++) {
    const c = text[i];
    if (c === '"') q = !q; else if (!q && (c === "\n" || c === "\r")) break; else if (!q && c in counts) counts[c]++;
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best[1] > 0 ? best[0] : ",";
}

/** Lee CSV (RFC 4180) en una matriz de textos. Una comilla sin cerrar es un error, no datos a medias. */
export function parseCsvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], f = "", q = false, i = 0, started = false;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i += 2; continue; } q = false; i++; continue; }
      f += c; i++; continue;
    }
    if (c === '"' && f === "") { q = true; started = true; i++; continue; }
    if (c === delimiter) { row.push(f); f = ""; started = true; i++; continue; }
    if (c === "\r" || c === "\n") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      i++;
      if (started || f !== "" || row.length) { row.push(f); rows.push(row); if (rows.length > CSV_MAX_ROWS + 1) throw new Error(`El CSV tiene más de ${CSV_MAX_ROWS} filas: pártelo antes de convertirlo.`); }
      row = []; f = ""; started = false; continue;
    }
    f += c; started = true; i++;
  }
  if (q) throw new Error('El CSV tiene unas comillas que nunca se cierran: revisa el archivo (una celda con comillas dentro debe escribirlas dobles: "").');
  if (started || f !== "" || row.length) { row.push(f); rows.push(row); }
  return rows;
}

const NUM = /^-?(0|[1-9]\d*)(\.\d+)?$/;
export function csvToJson(raw: string, o: ConvertOpts = {}): unknown[] {
  guardSize(raw);
  const text = raw.replace(/^﻿/, "");
  const d = !o.delimiter || o.delimiter === "auto" ? sniffDelimiter(text) : DELIMS[o.delimiter];
  if (!d) throw new Error(`Separador desconocido «${o.delimiter}» (usa auto, «,», «;», tab o «|»).`);
  const rows = parseCsvRows(text, d);
  const conv = (v: string): unknown => (o.numbers && NUM.test(v) && Number.isFinite(Number(v)) && (v.includes(".") || Number.isSafeInteger(Number(v))) ? Number(v) : v);
  if (o.header === false) return rows.map(r => r.map(conv));
  if (!rows.length) return [];
  const used = new Map<string, number>();
  const head = rows[0].map((h, i) => { let k = h.trim() || `columna_${i + 1}`; const n = (used.get(k) ?? 0) + 1; used.set(k, n); if (n > 1) k = `${k}_${n}`; return k; });
  return rows.slice(1).map(r => { const obj: Record<string, unknown> = {}; head.forEach((h, i) => { Object.defineProperty(obj, h, { value: conv(r[i] ?? ""), enumerable: true, writable: true, configurable: true }); }); return obj; });
}

const cell = (v: unknown, d: string, protect: boolean): string => {
  if (v === null || v === undefined) return "";
  let s = typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (protect && typeof v === "string" && /^[=+\-@\t\r]/.test(s) && !NUM.test(s)) s = "'" + s;      // Excel no ejecuta una celda que empieza con comilla simple
  return /["\r\n]/.test(s) || s.includes(d) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function jsonToCsv(data: unknown, o: ConvertOpts = {}): string {
  if (!Array.isArray(data)) throw new Error("Para pasar a CSV hace falta una lista (por ejemplo las filas de una tarjeta anterior).");
  if (data.length > CSV_MAX_ROWS) throw new Error(`La lista tiene más de ${CSV_MAX_ROWS} filas: pártela antes de convertirla.`);
  const d = o.delimiter && o.delimiter !== "auto" ? DELIMS[o.delimiter] : ",";
  if (!d) throw new Error(`Separador desconocido «${o.delimiter}» (usa «,», «;», tab o «|»).`);
  const protect = o.protect !== false;
  if (data.every(r => Array.isArray(r))) return (data as unknown[][]).map(r => r.map(v => cell(v, d, protect)).join(d)).join("\n") + (data.length ? "\n" : "");
  const cols: string[] = [];
  for (const r of data) { if (!r || typeof r !== "object" || Array.isArray(r)) throw new Error("Cada elemento de la lista debe ser un objeto (columna: valor) o una lista de valores."); for (const k of Object.keys(r)) if (!cols.includes(k)) cols.push(k); }
  const lines = [cols.map(c => cell(c, d, protect)).join(d)];
  for (const r of data as Array<Record<string, unknown>>) lines.push(cols.map(c => cell(r[c], d, protect)).join(d));
  return lines.join("\n") + "\n";
}

export function xmlToJson(raw: string): unknown {
  guardSize(raw);
  if (/<!\s*(DOCTYPE|ENTITY)/i.test(raw)) throw new Error("Ese XML trae una definición DOCTYPE/ENTITY: Pradera no la procesa (puede esconder entidades externas o expansiones que cuelgan el equipo). Quítala y vuelve a intentar.");
  const text = raw.replace(/^﻿/, "");
  if (!text.trim()) throw new Error("El XML está vacío.");
  const v = XMLValidator.validate(text);
  if (v !== true) throw new Error(`El XML no es válido: ${v.err.msg} (línea ${v.err.line}).`);
  const p = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", textNodeName: "#text", parseTagValue: false, parseAttributeValue: false, trimValues: true, ignoreDeclaration: true, processEntities: true, allowBooleanAttributes: false });
  return JSON.parse(JSON.stringify(p.parse(text)));
}

export function yamlToJson(raw: string): unknown {
  guardSize(raw);
  const docs = YAML.parseAllDocuments(raw, { schema: "core", uniqueKeys: true });
  if (docs.length > 1) throw new Error("Ese YAML trae varios documentos (---): convierte uno por vez.");
  if (docs[0]?.errors.length) throw new Error(`El YAML no es válido: ${docs[0].errors[0].message.split("\n")[0]}`);
  let v: unknown;
  try { v = docs[0]?.toJS({ maxAliasCount: 50 }); } catch { throw new Error("El YAML usa demasiados alias (anclas &/*): se rechazó para no colgar el equipo."); }
  return JSON.parse(JSON.stringify(v ?? null));
}
export function jsonToYaml(data: unknown): string { return YAML.stringify(data, { schema: "core", lineWidth: 0 }); }

/** Convierte. Las salidas «…-json» devuelven el dato; las demás, el texto. */
export function convertir(op: string, input: unknown, o: ConvertOpts = {}): unknown {
  const asText = (v: unknown) => { if (typeof v === "string") return v; if (v === undefined || v === null) throw new Error("No llegó nada que convertir (revisa el campo «Datos» o «Archivo»)."); return JSON.stringify(v); };
  const asData = (v: unknown): unknown => { if (typeof v !== "string") return v; try { return JSON.parse(v); } catch { throw new Error("Eso no es JSON válido (revisa comillas y comas)."); } };
  switch (op) {
    case "csv-json": return csvToJson(asText(input), o);
    case "json-csv": return jsonToCsv(asData(input), o);
    case "xml-json": return xmlToJson(asText(input));
    case "yaml-json": return yamlToJson(asText(input));
    case "json-yaml": return jsonToYaml(asData(input));
    default: throw new Error(`Conversión desconocida «${op}» (${CONVERT_OPS.join(", ")}).`);
  }
}
