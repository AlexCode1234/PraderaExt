/**
 * Memoria de la tarjeta «IA con memoria» (0.20.0). Dos lugares, misma semántica de `mode` y `window`:
 *  - local (por defecto, `memory.store` vacío o «local»): un archivo .jsonl por nombre en el almacenamiento de la extensión (como siempre);
 *  - por red (`memory.store` = id de una conexión de base de datos de Tools y MCP): la tabla `pradera_memoria` de esa base (postgres, mysql o una sqlite externa).
 *    La tabla se crea si falta y TODA consulta va parametrizada: el nombre de la memoria, la pregunta y la respuesta nunca se pegan al SQL.
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { Databases } from "./db";
import type { AiStep } from "../types";

export interface MemEntry { at: string; q: string; a: string }
export interface MemoryStore {
  /** Para el registro: «local» o «base X». */
  label: string;
  /** Modo «Empezar de cero»: borra lo recordado con este nombre. */
  reset(): Promise<void>;
  /** Cuántas entradas hay y las últimas `window`. */
  load(window: number): Promise<{ total: number; recent: MemEntry[] }>;
  /** Agrega una entrada y devuelve cuántas hay ahora. */
  append(e: MemEntry): Promise<number>;
}
export const MEMORY_TABLE = "pradera_memoria";
const MAX_NAME = 120;
const isLocal = (store: unknown) => { const t = String(store ?? "").trim().toLowerCase(); return t === "" || t === "local"; };
/** ¿Esta tarjeta guarda su memoria en una base (por red)? */
export const memoryIsRemote = (s: Pick<AiStep, "memory">): boolean => !isLocal(s.memory?.store);
/** Cuántas entradas se leen: lo pedido (12 por defecto). Con 0 o menos se lee todo, como siempre con la memoria local; tope 500. */
export const windowOf = (w: unknown): number => { const n = Number(w ?? 12); return Number.isFinite(n) ? (n <= 0 ? 500 : Math.min(500, Math.floor(n))) : 12; };

export function localMemory(storageDir: string, name: string): MemoryStore {
  const dir = path.join(storageDir, "memory"), file = path.join(dir, `${name.replace(/[^\w-]/g, "_")}.jsonl`);
  const readAll = async (): Promise<MemEntry[]> => { try { return (await fs.readFile(file, "utf8")).split("\n").filter(Boolean).map(l => JSON.parse(l)); } catch { return []; } };
  return {
    label: "local",
    reset: async () => { await fs.mkdir(dir, { recursive: true }); await fs.writeFile(file, ""); },
    load: async window => { await fs.mkdir(dir, { recursive: true }); const all = await readAll(); return { total: all.length, recent: all.slice(-window) }; },
    append: async e => { await fs.mkdir(dir, { recursive: true }); await fs.appendFile(file, JSON.stringify(e) + "\n"); return (await readAll()).length; },
  };
}

function createSql(type: string): string {
  const cols = (id: string, nombre: string, creada: string) => `${id}, nombre ${nombre} NOT NULL, creada ${creada} NOT NULL, pregunta TEXT, respuesta TEXT`;
  if (type === "mysql") return `CREATE TABLE IF NOT EXISTS ${MEMORY_TABLE} (${cols("id BIGINT AUTO_INCREMENT PRIMARY KEY", "VARCHAR(190)", "VARCHAR(40)")}, KEY pradera_memoria_nombre (nombre))`;
  if (type === "postgres") return `CREATE TABLE IF NOT EXISTS ${MEMORY_TABLE} (${cols("id BIGSERIAL PRIMARY KEY", "TEXT", "TEXT")})`;
  return `CREATE TABLE IF NOT EXISTS ${MEMORY_TABLE} (${cols("id INTEGER PRIMARY KEY AUTOINCREMENT", "TEXT", "TEXT")})`;
}
export function dbMemory(dbs: Databases, connection: string, name: string): MemoryStore {
  const nombre = name.slice(0, MAX_NAME);
  const wrap = async <T>(f: () => Promise<T>): Promise<T> => { try { return await f(); } catch (e) { throw new Error(`Memoria por red (${connection}): ${e instanceof Error ? e.message : String(e)}`); } };
  const ensure = async (db: import("./db").DbSession) => {
    await db.exec(createSql(db.type));
    if (db.type !== "mysql") await db.exec(`CREATE INDEX IF NOT EXISTS pradera_memoria_nombre ON ${MEMORY_TABLE} (nombre, id)`);
  };
  return {
    label: `base ${connection}`,
    reset: () => wrap(() => dbs.batch(connection, async db => { await ensure(db); await db.exec(`DELETE FROM ${MEMORY_TABLE} WHERE nombre = ?`, [nombre]); })),
    load: window => wrap(() => dbs.batch(connection, async db => {
      await ensure(db);
      const total = Number((await db.query(`SELECT COUNT(*) AS n FROM ${MEMORY_TABLE} WHERE nombre = ?`, [nombre]))[0]?.n ?? 0);
      const lim = Math.max(1, Math.min(500, Math.floor(window)));              // entero ya validado: el único valor que se escribe en el SQL
      const rows = await db.query(`SELECT creada, pregunta, respuesta FROM ${MEMORY_TABLE} WHERE nombre = ? ORDER BY id DESC LIMIT ${lim}`, [nombre]);
      return { total, recent: rows.reverse().map(r => ({ at: String(r.creada ?? ""), q: String(r.pregunta ?? ""), a: String(r.respuesta ?? "") })) };
    })),
    append: e => wrap(() => dbs.batch(connection, async db => {
      await ensure(db);
      await db.exec(`INSERT INTO ${MEMORY_TABLE} (nombre, creada, pregunta, respuesta) VALUES (?, ?, ?, ?)`, [nombre, e.at, e.q, e.a]);
      return Number((await db.query(`SELECT COUNT(*) AS n FROM ${MEMORY_TABLE} WHERE nombre = ?`, [nombre]))[0]?.n ?? 0);
    })),
  };
}
/** La memoria que corresponde a la tarjeta. */
export function memoryFor(s: Pick<AiStep, "memory">, env: { storageDir: string; dbs?: Databases }): MemoryStore {
  const name = String(s.memory?.name ?? "memoria");
  if (isLocal(s.memory?.store)) return localMemory(env.storageDir, name);
  if (!env.dbs) throw new Error("Memoria por red: las bases de datos no están disponibles en este contexto.");
  return dbMemory(env.dbs, String(s.memory.store).trim(), name);
}
