/**
 * Tarjetas «Crear variables» (define) y «Renombrar variables» (rename), 0.20.0. Puras: trabajan sobre `steps` (lo que cada tarjeta dejó) y no tocan disco.
 * Nombres: letras, números y guion bajo (de 1 a 64). Un nombre nunca puede ser el id de una tarjeta del flujo ni uno de los del motor (ciclo, error).
 */
import type { VarsStep } from "../types";

export const VAR_NAME = /^[\p{L}\p{N}_]{1,64}$/u;
const RESERVED = new Set(["ciclo", "error", "fila"]);
const truthy = (v: unknown) => v === true || /^(true|1|si|sí|yes)$/i.test(String(v ?? "").trim());
/** Texto que parece JSON ({…} o […]) → dato; cualquier otra cosa queda igual (un «42» sigue siendo texto: para un número usa el número). */
const parseMaybe = (v: unknown): unknown => { if (typeof v !== "string") return v; const t = v.trim(); if (!/^[[{]/.test(t)) return v; try { return JSON.parse(t); } catch { return v; } };
const asObject = (v: unknown, what: string, title: string): Record<string, unknown> => {
  const p = parseMaybe(v);
  if (p && typeof p === "object" && !Array.isArray(p)) return p as Record<string, unknown>;
  throw new Error(`«${title}»: «${what}» debe ser un objeto JSON, por ejemplo {"nombre": "valor"}.`);
};
function checkName(name: string, ids: ReadonlySet<string>, title: string, role: string): void {
  if (!VAR_NAME.test(name)) throw new Error(`«${title}»: ${role} «${name.slice(0, 40)}» no sirve como nombre de variable (solo letras, números y guion bajo, hasta 64).`);
  if (RESERVED.has(name)) throw new Error(`«${title}»: ${role} «${name}» lo usa el motor (ciclos y errores); elige otro nombre.`);
  if (ids.has(name)) throw new Error(`«${title}»: ${role} «${name}» es el id de una tarjeta de este flujo: {{steps.${name}}} ya es lo que esa tarjeta dejó. Elige otro nombre.`);
}

/** Ejecuta la tarjeta sobre `steps` (el paso llega YA interpolado). `ids` = ids de las tarjetas del flujo. Devuelve lo que la tarjeta entrega. */
export function runVars(s: VarsStep, steps: Record<string, unknown>, ids: ReadonlySet<string>): Record<string, unknown> {
  const title = s.title || s.id;
  if (s.op === "define") {
    const values = asObject(s.values, "Variables y valores", title), names = Object.keys(values);
    if (!names.length) throw new Error(`«${title}»: no hay ninguna variable que crear.`);
    for (const n of names) checkName(n, ids, title, "la variable");
    const out: Record<string, unknown> = {};
    for (const n of names) out[n] = parseMaybe(values[n]);
    Object.assign(steps, out);
    return out;
  }
  if (s.op === "rename") {
    const map = asObject(s.map, "Cambios de nombre", title), pairs = Object.entries(map);
    if (!pairs.length) throw new Error(`«${title}»: no hay ningún nombre que cambiar.`);
    const keep = truthy(s.keep), moved: Array<[string, string, unknown]> = [];
    for (const [old, nuevo] of pairs) {
      const to = String(nuevo ?? "").trim();
      if (!VAR_NAME.test(old)) throw new Error(`«${title}»: el nombre actual «${old.slice(0, 40)}» no sirve como nombre de variable (solo letras, números y guion bajo).`);
      if (!Object.prototype.hasOwnProperty.call(steps, old)) throw new Error(`«${title}»: no existe {{steps.${old}}}. Todavía no hay una variable con ese nombre en esta ejecución (¿la creó una tarjeta anterior?).`);
      checkName(to, ids, title, "el nombre nuevo");
      moved.push([old, to, steps[old]]);
    }
    const targets = moved.map(m => m[1]);
    if (new Set(targets).size !== targets.length) throw new Error(`«${title}»: dos variables quedarían con el mismo nombre nuevo.`);
    // se leyó todo antes de escribir: así sirve también para intercambiar nombres (a → b y b → a)
    if (!keep) for (const [old, to] of moved) if (old !== to) delete steps[old];
    for (const [, to, value] of moved) steps[to] = value;
    return { renombradas: Object.fromEntries(moved.map(m => [m[0], m[1]])), conservadas: keep };
  }
  throw new Error(`«${title}»: operación desconocida «${String(s.op)}» (define o rename).`);
}
