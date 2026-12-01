/**
 * Huella de una tarjeta «Código» / «Ejecutar programa» y reglas comunes. SIN dependencias de Node ni de VS Code: la usan el host (para
 * decidir si algo corre) y el editor del webview (para mostrar «Aprobado / Pendiente»), y las dos deben calcular EXACTAMENTE lo mismo.
 *
 * La aprobación es por huella: se aprueba lo que la persona vio (lenguaje, código, variables de entorno, carpeta, tiempo, modo…).
 * Cualquier cambio da otra huella y se pide de nuevo. La huella NO incluye títulos ni «guardar como»: cambiarlos no altera lo que se ejecuta.
 */
import type { Step } from "../types";

export const CODE_LANGS = ["js", "ts", "python", "powershell", "bash", "cmd"] as const;
export const CODE_LANG_LABEL: Record<string, string> = { js: "JavaScript", ts: "TypeScript", python: "Python", powershell: "PowerShell", bash: "bash", cmd: "cmd" };
/** js y ts corren con el modelo de permisos de Node («cálculo»); el resto corre con todos los permisos de la persona. */
export const isNodeLang = (lang: unknown) => lang === "js" || lang === "ts";
export const DEFAULT_TIMEOUT_S = 30, MAX_TIMEOUT_S = 600;
export const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Nombres que una tarjeta no puede fijar: cambiarían cómo arranca el intérprete o chocarían con las variables de Pradera. */
export const ENV_RESERVED = /^(NODE_OPTIONS|NODE_PATH|ELECTRON_.*|PRADERA_.*|LD_PRELOAD|DYLD_.*|PYTHONSTARTUP|PYTHONPATH|PYTHONHOME)$/i;
export const truthyFlag = (v: unknown) => v === true || (typeof v === "string" && ["true", "si", "sí", "1", "yes"].includes(v.trim().toLowerCase()));

type Rec = Record<string, unknown>;
const sortedEnv = (e: unknown): Array<[string, string]> => (e && typeof e === "object" && !Array.isArray(e) ? Object.entries(e as Rec).map(([k, v]) => [k, String(v)] as [string, string]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)) : []);

/** Texto canónico de todo lo que decide qué se ejecuta. */
export function codeCanon(step: Step | Rec): string {
  const s = step as Rec;
  if (s.kind === "program") {
    return JSON.stringify({ k: "program", program: String(s.program ?? ""), args: Array.isArray(s.args) ? s.args.map(String) : String(s.args ?? ""), env: sortedEnv(s.env), cwd: String(s.cwd ?? "temp"), timeout: String(s.timeout ?? DEFAULT_TIMEOUT_S), testable: truthyFlag(s.testable) });
  }
  return JSON.stringify({ k: "code", lang: String(s.lang ?? "").toLowerCase(), code: String(s.code ?? ""), mode: String(s.mode ?? "once"), env: sortedEnv(s.env), cwd: String(s.cwd ?? "temp"), timeout: String(s.timeout ?? DEFAULT_TIMEOUT_S), testable: truthyFlag(s.testable) });
}
export const codeHash = (step: Step | Rec) => sha256(codeCanon(step));
export const isCodeStep = (s: unknown): s is Step => !!s && typeof s === "object" && ((s as Rec).kind === "code" || (s as Rec).kind === "program");

/** Primer problema de una tarjeta de código/programa, o null. Lo comparten el contrato del agente, el guardado y el motor. */
export function codeProblem(s: Rec): string | null {
  const id = String(s.id ?? "?");
  const tpl = (v: unknown) => typeof v === "string" && v.includes("{{");
  if (s.timeout != null && s.timeout !== "" && !tpl(s.timeout) && !(Number(s.timeout) >= 1 && Number(s.timeout) <= MAX_TIMEOUT_S)) return `el tiempo máximo de ${id} debe estar entre 1 y ${MAX_TIMEOUT_S} segundos`;
  if (s.env != null) {
    if (typeof s.env !== "object" || Array.isArray(s.env)) return `"env" de ${id} debe ser un objeto {NOMBRE: valor}`;
    for (const [k, v] of Object.entries(s.env as Rec)) {
      if (!ENV_NAME.test(k)) return `la variable de entorno "${k}" de ${id} no es válida (letras, números y _; no empieza con número)`;
      if (ENV_RESERVED.test(k)) return `la variable de entorno "${k}" de ${id} está reservada (cambia cómo arranca el intérprete)`;
      if (typeof v !== "string") return `el valor de la variable de entorno "${k}" de ${id} debe ser texto (usa "{{vars.NOMBRE}}" para un secreto)`;
    }
  }
  if (s.cwd != null && typeof s.cwd !== "string") return `"cwd" de ${id} debe ser "temp", "workspace" o una carpeta`;
  if (s.kind === "program") {
    if (typeof s.program !== "string" || !s.program.trim()) return `a la tarjeta ${id} le falta el programa a ejecutar ("program")`;
    if (s.args != null && !Array.isArray(s.args) && !(typeof s.args === "string" && tpl(s.args))) return `"args" de ${id} debe ser una lista de textos (cada argumento aparte, nunca una línea de comando)`;
    if (Array.isArray(s.args) && s.args.some(a => typeof a !== "string" && typeof a !== "number")) return `cada argumento de ${id} debe ser un texto`;
    return null;
  }
  const lang = String(s.lang ?? "");
  if (!(CODE_LANGS as readonly string[]).includes(lang)) return `lenguaje desconocido "${lang}" en ${id} (usa ${CODE_LANGS.join(", ")})`;
  if (s.source != null && s.source !== "inline") return `${id}: esta versión solo admite el código dentro de la tarjeta (source "inline"), no desde un archivo`;
  if (typeof s.code !== "string" || !s.code.trim()) return `a la tarjeta ${id} le falta el código ("code")`;
  if (s.mode != null && s.mode !== "once" && s.mode !== "each") return `modo desconocido "${String(s.mode)}" en ${id} (usa once o each)`;
  if (s.mode === "each" && (s.rows == null || s.rows === "")) return `a la tarjeta ${id} («una vez por fila») le falta la lista a recorrer ("rows")`;
  return null;
}

/** Quita de un texto los valores secretos (≥ 4 caracteres: los más cortos darían falsos positivos por todos lados). */
export function maskSecrets(text: string, secrets: readonly string[]): string {
  let t = text;
  for (const s of secrets) if (s && s.length >= 4) t = t.split(s).join("••••");
  return t;
}
/** Igual que maskSecrets pero sobre un dato anidado (texto, listas, objetos). */
export function maskDeep<T>(v: T, secrets: readonly string[]): T {
  if (!secrets.some(s => s && s.length >= 4)) return v;
  const walk = (x: unknown): unknown => {
    if (typeof x === "string") return maskSecrets(x, secrets);
    if (Array.isArray(x)) return x.map(walk);
    if (x && typeof x === "object") return Object.fromEntries(Object.entries(x as Rec).map(([k, y]) => [maskSecrets(k, secrets), walk(y)]));
    return x;
  };
  return walk(v) as T;
}

// ---------------------------------------------------------------- SHA-256 (puro, sin crypto de Node: el webview no la tiene síncrona)
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
export function sha256(text: string): string {
  const data = new TextEncoder().encode(text), n = data.length;
  const total = ((n + 9 + 63) >> 6) << 6, buf = new Uint8Array(total);
  buf.set(data); buf[n] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, Math.floor((n * 8) / 0x100000000)); dv.setUint32(total - 4, (n * 8) >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), w = new Uint32Array(64);
  const rot = (x: number, k: number) => (x >>> k) | (x << (32 - k));
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) { const a = w[i - 15], b = w[i - 2]; w[i] = (w[i - 16] + (rot(a, 7) ^ rot(a, 18) ^ (a >>> 3)) + w[i - 7] + (rot(b, 17) ^ rot(b, 19) ^ (b >>> 10))) >>> 0; }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  return [...h].map(x => (x >>> 0).toString(16).padStart(8, "0")).join("");
}
