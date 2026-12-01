/**
 * VARIABLE GUARDADA: un valor suelto que PERSISTE entre ejecuciones, propio de cada bot (contadores, «último visto», no repetir avisos).
 * Un archivo JSON por bot en la carpeta de almacenamiento de la extensión (`variables/<bot>.json`): no viaja en exportaciones ni en plantillas.
 * Escritura atómica (temporal + renombrar) y en fila por bot: dos flujos del mismo bot no se pisan. No es para secretos (no se cifra).
 * Sin VS Code: se prueba solo.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { renameSeguro } from "../fsSeguro";

export type VarOp = "get" | "set" | "add" | "push" | "delete";
export const VAR_OPS: VarOp[] = ["get", "set", "add", "push", "delete"];
export const KEY_RE = /^[\p{L}\p{N}_.-]{1,64}$/u;
export const MAX_KEYS = 500, MAX_VALUE_CHARS = 64_000, MAX_LIST = 1000;

export interface VarRequest { op: string; key: string; value?: unknown; amount?: unknown; max?: unknown; unique?: unknown; default?: unknown }

const chains = new Map<string, Promise<unknown>>();
const safeId = (id: string) => id.replace(/[^\w.-]/g, "_").slice(0, 80) || "bot";
const file = (dir: string, botId: string) => path.join(dir, "variables", `${safeId(botId)}.json`);

async function load(f: string): Promise<Record<string, unknown>> {
  let raw: string;
  try { raw = await fs.promises.readFile(f, "utf8"); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return {}; throw e; }
  try { const j = JSON.parse(raw); if (j && typeof j === "object" && !Array.isArray(j)) return j as Record<string, unknown>; } catch { /* abajo */ }
  throw new Error(`El archivo de variables de este bot está dañado (${f}). Revísalo o bórralo: Pradera no lo reemplaza sola para no perder datos.`);
}
async function save(f: string, data: Record<string, unknown>) {
  await fs.promises.mkdir(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.${Date.now()}.tmp`;
  await fs.promises.writeFile(tmp, JSON.stringify(data));
  await renameSeguro(tmp, f);
}
const truthy = (v: unknown) => v === true || ["si", "sí", "true", "1", "yes"].includes(String(v ?? "").trim().toLowerCase());
/** Texto que parece JSON → dato; cualquier otra cosa queda igual. */
const parseMaybe = (v: unknown): unknown => { if (typeof v !== "string") return v; const t = v.trim(); if (!/^[\[{]/.test(t)) return v; try { return JSON.parse(t); } catch { return v; } };

/** Corre una operación sobre las variables de un bot. Devuelve el valor (get), el valor guardado (set/add/push) o si había algo que borrar (delete). */
export function runVar(storageDir: string, botId: string, r: VarRequest): Promise<unknown> {
  const f = file(storageDir, botId);
  const key = String(r.key ?? "").trim();
  if (!VAR_OPS.includes(r.op as VarOp)) return Promise.reject(new Error(`Operación desconocida «${r.op}» (${VAR_OPS.join(", ")}).`));
  if (!KEY_RE.test(key)) return Promise.reject(new Error(`El nombre de la variable «${key}» no sirve: de 1 a 64 letras, números, «_», «-» o «.».`));
  if (key === "__proto__" || key === "constructor" || key === "prototype") return Promise.reject(new Error(`«${key}» es un nombre reservado.`));
  const run = (chains.get(f) ?? Promise.resolve()).then(async () => {
    const data = await load(f);
    const has = Object.prototype.hasOwnProperty.call(data, key);
    if (r.op === "get") return has ? data[key] : (r.default === undefined || r.default === "" ? null : parseMaybe(r.default));
    if (r.op === "delete") { if (has) { delete data[key]; await save(f, data); } return has; }
    let next: unknown;
    if (r.op === "set") { next = parseMaybe(r.value); if (next === undefined) throw new Error("Falta el valor que se guarda."); }
    else if (r.op === "add") {
      const by = r.amount === undefined || r.amount === "" ? 1 : Number(r.amount);
      if (!Number.isFinite(by)) throw new Error(`«Cuánto sumar» debe ser un número (llegó «${String(r.amount)}»).`);
      const cur = has ? data[key] : 0;
      if (typeof cur !== "number") throw new Error(`La variable «${key}» no es un número (guarda ${Array.isArray(cur) ? "una lista" : typeof cur}): no se le puede sumar.`);
      next = Math.round((cur + by) * 1e9) / 1e9;
    } else {
      const cur = has ? data[key] : [];
      if (!Array.isArray(cur)) throw new Error(`La variable «${key}» no es una lista: no se le puede agregar.`);
      const item = parseMaybe(r.value); if (item === undefined) throw new Error("Falta el valor que se agrega.");
      const max = r.max === undefined || r.max === "" ? MAX_LIST : Math.min(MAX_LIST, Math.max(1, Math.floor(Number(r.max)) || MAX_LIST));
      const sig = JSON.stringify(item);
      const list = truthy(r.unique) && cur.some(x => JSON.stringify(x) === sig) ? cur : [...cur, item];
      next = list.slice(-max);                                  // al pasarse del tope salen los más viejos
    }
    if (JSON.stringify(next).length > MAX_VALUE_CHARS) throw new Error(`El valor es demasiado grande (máximo ${MAX_VALUE_CHARS} caracteres): esto es para datos chicos, no para archivos.`);
    if (!has && Object.keys(data).length >= MAX_KEYS) throw new Error(`Este bot ya guarda ${MAX_KEYS} variables: borra alguna antes de crear otra.`);
    data[key] = next;
    await save(f, data);
    return next;
  });
  chains.set(f, run.catch(() => undefined));
  return run;
}
