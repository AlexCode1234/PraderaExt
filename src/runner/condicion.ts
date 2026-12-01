/**
 * Condición de «Si / si no» (logic.if). Módulo puro (sin VS Code).
 *
 * Caso real (Bruno, 2026-11-20): la IA escribió `{{steps.seleccion.sin_nueva}} != true`; el motor solo miraba si el texto interpolado
 * («true != true») estaba vacío, así que SIEMPRE tomaba «then»: el flujo siguió sin tendencia, el Director inventó «Falta el tema» y el video
 * salió con «Tema: .». Ahora la expresión se separa ANTES de interpolar (un valor que traiga «==» o «&&» no cambia la estructura) y se compara de verdad.
 *
 * Soporta: `a == b`, `a != b`, `a > b`, `a >= b`, `a < b`, `a <= b` (=== y !== igual), `a contiene b`, `a && b`, `a || b`, `!a`, `vacio(a)`, y un valor solo (verdadero si no está vacío).
 * Un operando entre comillas es texto literal; `true`/`false`/números se comparan por valor; `""`, `null` y `undefined` cuentan como vacío.
 */

export type Resolver = (texto: string) => string;

/** Verdadero si el texto no está vacío ni es false/0/null/undefined/[]/{} (lo mismo que hacía el motor con un valor solo). */
export function verdadero(v: string): boolean { const t = v.trim(); return !!t && !["false", "0", "null", "undefined", "[]", "{}", "no"].includes(t.toLowerCase()); }

/** Parte `s` por `sep` solo fuera de {{…}} y de comillas. */
function partir(s: string, sep: string): string[] {
  const out: string[] = []; let llaves = 0, comilla = "", ini = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (comilla) { if (c === comilla) comilla = ""; continue; }
    if (s.startsWith("{{", i)) { llaves++; i++; continue; }
    if (s.startsWith("}}", i) && llaves) { llaves--; i++; continue; }
    if (llaves) continue;
    if (c === '"' || c === "'") { comilla = c; continue; }
    if (s.startsWith(sep, i)) { out.push(s.slice(ini, i)); i += sep.length - 1; ini = i + 1; }
  }
  out.push(s.slice(ini));
  return out;
}

const OPS = ["===", "!==", "==", "!=", ">=", "<=", ">", "<", " contiene ", " contains "] as const;

/** El primer operador de comparación fuera de {{…}} y comillas: [izquierda, operador, derecha] o null. */
function comparacion(s: string): [string, string, string] | null {
  let llaves = 0, comilla = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (comilla) { if (c === comilla) comilla = ""; continue; }
    if (s.startsWith("{{", i)) { llaves++; i++; continue; }
    if (s.startsWith("}}", i) && llaves) { llaves--; i++; continue; }
    if (llaves) continue;
    if (c === '"' || c === "'") { comilla = c; continue; }
    for (const op of OPS) if (s.slice(i, i + op.length).toLowerCase() === op) return [s.slice(0, i), op.trim(), s.slice(i + op.length)];
  }
  return null;
}

/** Valor de un operando: literal entre comillas tal cual; lo demás interpolado. */
function operando(raw: string, r: Resolver): string {
  const t = raw.trim();
  if (t.length >= 2 && (t[0] === '"' || t[0] === "'") && t.at(-1) === t[0]) return t.slice(1, -1);
  return r(t).trim();
}
const VACIOS = new Set(["", "null", "undefined", "[]", "{}"]);
const num = (v: string): number | null => (/^-?\d+(\.\d+)?$/.test(v.replace(",", ".")) ? Number(v.replace(",", ".")) : null);
const norm = (v: string) => (VACIOS.has(v) ? "" : /^(true|false)$/i.test(v) ? v.toLowerCase() : v);

function comparar(a: string, op: string, b: string): boolean {
  const x = norm(a), y = norm(b), nx = num(x), ny = num(y);
  switch (op) {
    case "==": case "===": return nx !== null && ny !== null ? nx === ny : x === y;
    case "!=": case "!==": return nx !== null && ny !== null ? nx !== ny : x !== y;
    case "contiene": case "contains": return y !== "" && x.toLowerCase().includes(y.toLowerCase());
    default: {
      if (nx === null || ny === null) { const c = x.localeCompare(y); return op === ">" ? c > 0 : op === ">=" ? c >= 0 : op === "<" ? c < 0 : c <= 0; }
      return op === ">" ? nx > ny : op === ">=" ? nx >= ny : op === "<" ? nx < ny : nx <= ny;
    }
  }
}

function termino(t: string, r: Resolver): boolean {
  let s = t.trim(), neg = false;
  while (s.startsWith("!") && !s.startsWith("!=")) { neg = !neg; s = s.slice(1).trim(); }
  const m = /^vac[ií]o\s*\((.*)\)$/i.exec(s);
  let v: boolean;
  if (m) v = norm(operando(m[1], r)) === "";
  else { const c = comparacion(s); v = c ? comparar(operando(c[0], r), c[1], operando(c[2], r)) : verdadero(operando(s, r)); }
  return neg ? !v : v;
}

/** Evalúa la expresión cruda (con {{…}} sin resolver). `r` interpola un fragmento. */
export function evaluarCondicion(expr: string, r: Resolver): boolean {
  return partir(expr, "||").some(o => partir(o, "&&").every(y => termino(y, r)));
}
