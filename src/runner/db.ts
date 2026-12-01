import * as vscode from "vscode";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { renameSeguro } from "../fsSeguro";
import * as os from "node:os";
import type { DbConnection, DbConnectionInfo, DbStep } from "../types";
import { asRows } from "./modules";

/**
 * Bases de datos para los flujos. Una CONEXIÓN es una base a la que los bots pueden leer y escribir:
 *  - sqlite: un archivo .sqlite/.db (se crea si no existe). Motor empaquetado (sql.js), sin instalar nada.
 *  - postgres / mysql: un servidor (host, puerto, base, usuario); la contraseña vive en SecretStorage.
 * Siempre existe la conexión "pradera": una SQLite propia en el almacenamiento de la extensión, lista para usar.
 * Los datos SIEMPRE viajan como parámetros (nunca pegados al SQL), así una noticia con comillas no rompe ni inyecta nada.
 */
type Row = Record<string, unknown>;
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
export function ident(name: string, what = "nombre"): string {
  if (!IDENT.test(name ?? "")) throw new Error(`${what} inválido: "${name}" (solo letras, números y guion bajo)`);
  return name;
}
const expand = (p: string) => (p.startsWith("~") ? path.join(os.homedir(), p.slice(1)) : p);
/** Valor listo para guardar: objetos y listas como JSON, booleanos como 0/1, vacío como NULL. */
const cell = (v: unknown): unknown => (v === undefined || v === null ? null : typeof v === "boolean" ? (v ? 1 : 0) : typeof v === "object" ? JSON.stringify(v) : v);

/** Una conexión ya abierta (ver `Databases.batch`). Los datos SIEMPRE en `params`. */
export interface DbSession {
  type: DbConnection["type"];
  query(sql: string, params?: unknown[]): Promise<Row[]>;
  exec(sql: string, params?: unknown[]): Promise<number>;
  /** Corre `fn` dentro de una transacción: si falla, se deshace lo que alcanzó a escribir. */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}
function sqliteRun(db: import("sql.js").Database, sql: string, p: unknown[], write: boolean): { rows: Row[]; changes: number } {
  if (!write) { const st = db.prepare(sql); st.bind(p as never); const rows: Row[] = []; while (st.step()) rows.push(st.getAsObject() as Row); st.free(); return { rows, changes: 0 }; }
  db.run(sql, p as never);
  return { rows: [], changes: db.getRowsModified() };
}

export class Databases {
  private readonly _onChange = new vscode.EventEmitter<void>();
  readonly onChange = this._onChange.event;
  private chain = new Map<string, Promise<unknown>>();        // una operación a la vez por archivo SQLite
  private sqlMod?: Promise<import("sql.js").SqlJsStatic>;
  constructor(private ctx: vscode.ExtensionContext, private wasmDir: string) {}

  private get builtin(): DbConnection { return { id: "pradera", name: "Base de Pradera", type: "sqlite", file: path.join(this.ctx.globalStorageUri.fsPath, "datos.sqlite"), builtin: true }; }
  get custom(): DbConnection[] { return this.ctx.globalState.get<DbConnection[]>("databases", []); }
  get all(): DbConnection[] { return [this.builtin, ...this.custom]; }
  get(id: string): DbConnection {
    const c = this.all.find(x => x.id === (id || "pradera"));
    if (!c) throw new Error(`La base de datos "${id}" no existe. Créala en Tools y MCP → Bases de datos.`);
    return c;
  }
  private secretKey(id: string) { return `pradera:db:${id}`; }

  async add(c: Omit<DbConnection, "id">): Promise<DbConnection> {
    const base = (c.name || c.type).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || c.type;
    let id = base, n = 2; while (this.all.some(x => x.id === id)) id = `${base}-${n++}`;
    const conn: DbConnection = { ...c, id, builtin: false, file: c.file ? expand(c.file.trim()) : undefined };
    if (conn.type === "sqlite" && !conn.file) throw new Error("Indica el archivo de la base SQLite");
    if (conn.type !== "sqlite" && (!conn.host || !conn.database)) throw new Error("Faltan el servidor o el nombre de la base");
    await this.ctx.globalState.update("databases", [...this.custom, conn]); this._onChange.fire();
    return conn;
  }
  async remove(id: string) {
    await this.ctx.globalState.update("databases", this.custom.filter(c => c.id !== id));
    await this.ctx.secrets.delete(this.secretKey(id)); this._onChange.fire();
  }
  async askPassword(id: string): Promise<boolean> {
    const c = this.get(id);
    const v = await vscode.window.showInputBox({ prompt: `Contraseña de ${c.name} (se guarda cifrada en el IDE)`, password: true, ignoreFocusOut: true });
    if (v === undefined) return false;
    await this.ctx.secrets.store(this.secretKey(id), v); this._onChange.fire();
    return true;
  }
  /** Estado de cada conexión y sus tablas (para Tools y MCP y para el editor). */
  async info(): Promise<DbConnectionInfo[]> {
    return Promise.all(this.all.map(async (c): Promise<DbConnectionInfo> => {
      try { return { ...c, ok: true, tables: await this.tables(c.id) }; }
      catch (e) { return { ...c, ok: false, error: (e instanceof Error ? e.message : String(e)).slice(0, 200), tables: [] }; }
    }));
  }
  async tables(id: string): Promise<string[]> {
    const c = this.get(id);
    const sql = c.type === "sqlite" ? "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
      : c.type === "postgres" ? "SELECT table_name AS name FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY 1"
      : "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY 1";
    return (await this.query(id, sql)).map(r => String(r.name ?? r.NAME ?? r.table_name ?? r.TABLE_NAME));
  }

  // ---------------------------------------------------------------- ejecución
  /** SELECT (o cualquier sentencia que devuelva filas). `params` van como ? en orden (en Postgres también se aceptan $1, $2…). */
  query(id: string, sql: string, params: unknown[] = []): Promise<Row[]> { return this.run(id, sql, params, false).then(r => r.rows); }
  /** INSERT / UPDATE / DELETE / CREATE. Devuelve cuántas filas cambió. */
  exec(id: string, sql: string, params: unknown[] = []): Promise<number> { return this.run(id, sql, params, true).then(r => r.changes); }

  private async run(id: string, sql: string, params: unknown[], write: boolean): Promise<{ rows: Row[]; changes: number }> {
    const c = this.get(id), p = params.map(cell);
    if (c.type === "sqlite") return this.sqlite(c, async db => ({ ...sqliteRun(db, sql, p, write), dirty: write }));
    const s = await this.open(c);
    try { return await s.run(sql, p); } finally { await s.close(); }
  }

  /** Abre UNA conexión al servidor (postgres / mysql) para correr una o varias sentencias. */
  private async open(c: DbConnection): Promise<{ run(sql: string, p: unknown[]): Promise<{ rows: Row[]; changes: number }>; close(): Promise<void> }> {
    const pass = await this.ctx.secrets.get(this.secretKey(c.id));
    if (c.type === "postgres") {
      const { Client } = await import("pg");
      const cl = new Client({ host: c.host, port: c.port ?? 5432, database: c.database, user: c.user, password: pass, ssl: c.ssl ? { rejectUnauthorized: false } : undefined, connectionTimeoutMillis: 10_000 });
      await cl.connect();
      return {
        run: async (sql, p) => { let n = 0; const text = /\$\d/.test(sql) ? sql : sql.replace(/\?/g, () => `$${++n}`); const r = await cl.query(text, p); return { rows: (r.rows ?? []) as Row[], changes: r.rowCount ?? 0 }; },
        close: async () => { await cl.end().catch(() => {}); },
      };
    }
    const mysql = await import("mysql2/promise");
    const cn = await mysql.createConnection({ host: c.host, port: c.port ?? 3306, database: c.database, user: c.user, password: pass, ssl: c.ssl ? {} : undefined, connectTimeout: 10_000 });
    return {
      run: async (sql, p) => { const [r] = await cn.query(sql, p); return Array.isArray(r) ? { rows: r as Row[], changes: 0 } : { rows: [], changes: (r as { affectedRows?: number }).affectedRows ?? 0 }; },
      close: async () => { await cn.end().catch(() => {}); },
    };
  }

  /**
   * Varias sentencias sobre UNA sola conexión abierta. En SQLite el archivo se lee una vez y se guarda una vez al final
   * (y solo si hubo escrituras), en vez de una vez por sentencia: es lo que hace rápidas las cargas masivas.
   * `s.transaction(fn)` agrupa sentencias: o quedan todas o ninguna. Dentro de `fn` usa SOLO la sesión `s`
   * (llamar a query/exec de esta clase sobre la misma base SQLite esperaría para siempre a que termine el lote).
   * Si `fn` falla, en SQLite no se guarda nada de lo escrito en el lote.
   */
  async batch<T>(id: string, fn: (s: DbSession) => Promise<T>): Promise<T> {
    const c = this.get(id);
    const session = (run: (sql: string, p: unknown[], write: boolean) => Promise<{ rows: Row[]; changes: number }>): DbSession => {
      const s: DbSession = {
        type: c.type,
        query: (sql, params = []) => run(sql, params.map(cell), false).then(r => r.rows),
        exec: (sql, params = []) => run(sql, params.map(cell), true).then(r => r.changes),
        transaction: async f => {
          await s.exec("BEGIN");
          try { const out = await f(); await s.exec("COMMIT"); return out; }
          catch (e) { await s.exec("ROLLBACK").catch(() => {}); throw e; }
        },
      };
      return s;
    };
    if (c.type === "sqlite") {
      let out!: T;
      await this.sqlite(c, async db => {
        let dirty = false;
        out = await fn(session(async (sql, p, write) => { if (write) dirty = true; return sqliteRun(db, sql, p, write); }));
        return { dirty };
      });
      return out;
    }
    const s = await this.open(c);
    try { return await fn(session((sql, p) => s.run(sql, p))); } finally { await s.close(); }
  }

  /** Abre el archivo SQLite, corre `fn` y, si escribió, lo guarda de forma atómica. Serializado por archivo. */
  private sqlite<T extends { dirty?: boolean }>(c: DbConnection, fn: (db: import("sql.js").Database) => Promise<T>): Promise<T> {
    const file = c.file!;
    const job = (this.chain.get(file) ?? Promise.resolve()).catch(() => {}).then(async () => {
      this.sqlMod ??= import("sql.js").then(m => m.default({ locateFile: (f: string) => path.join(this.wasmDir, f) }));   // el WASM se compila una sola vez
      const SQL = await this.sqlMod;
      let data: Uint8Array | undefined;
      try { data = new Uint8Array(await fs.readFile(file)); } catch { /* base nueva */ }
      const db = new SQL.Database(data);
      try {
        const out = await fn(db);
        if (out.dirty || !data) { await fs.mkdir(path.dirname(file), { recursive: true }); const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`; await fs.writeFile(tmp, Buffer.from(db.export())); await renameSeguro(tmp, file); }
        return out;
      } finally { db.close(); }
    });
    this.chain.set(file, job);
    return job;
  }

  // ---------------------------------------------------------------- tarjetas
  /** Ejecuta una tarjeta de base de datos (el paso llega ya interpolado). */
  async step(s: DbStep): Promise<unknown> {
    const id = s.connection || "pradera", c = this.get(id), q = (n: string) => (c.type === "mysql" ? `\`${ident(n)}\`` : `"${ident(n)}"`);
    const params = (): unknown[] => { const v = s.params as unknown; if (v == null || v === "") return []; if (Array.isArray(v)) return v; try { const j = JSON.parse(String(v)); return Array.isArray(j) ? j : [j]; } catch { return [v]; } };
    switch (s.op) {
      case "query": return this.query(id, s.sql ?? "", params());
      case "exec": return { cambios: await this.exec(id, s.sql ?? "", params()) };
      case "select": {
        const where = (typeof s.where === "string" ? (s.where.trim() ? JSON.parse(s.where) : {}) : s.where ?? {}) as Row;
        const keys = Object.keys(where);
        const sql = `SELECT * FROM ${q(s.table ?? "")}${keys.length ? " WHERE " + keys.map(k => `${q(k)} = ?`).join(" AND ") : ""}${s.orderBy ? ` ORDER BY ${q(s.orderBy.replace(/\s+(asc|desc)$/i, ""))}${/\sdesc$/i.test(s.orderBy) ? " DESC" : ""}` : ""} LIMIT ${Math.max(1, Math.min(Number(s.limit) || 500, 10_000))}`;
        return this.query(id, sql, keys.map(k => where[k]));
      }
      case "insert": {
        const extra = (typeof s.extra === "string" ? (s.extra.trim() ? JSON.parse(s.extra) : {}) : s.extra ?? {}) as Row;
        const rows = asRows(s.rows).filter(r => r && typeof r === "object").map(r => ({ ...r, ...extra }));
        if (!rows.length) return { insertadas: 0, tabla: s.table };
        const table = q(s.table ?? ""), cols = [...new Set(rows.flatMap(r => Object.keys(r)))].map(k => ident(k, "columna"));
        const key = s.key ? ident(s.key, "columna clave") : "";
        if (s.create !== false) {
          const type = (k: string) => (rows.some(r => typeof r[k] === "number") && rows.every(r => r[k] == null || typeof r[k] === "number") ? (c.type === "sqlite" ? "REAL" : "DOUBLE PRECISION") : c.type === "mysql" ? (k === key ? "VARCHAR(512)" : "TEXT") : "TEXT");
          await this.exec(id, `CREATE TABLE IF NOT EXISTS ${table} (${cols.map(k => `${q(k)} ${type(k)}${k === key ? " PRIMARY KEY" : ""}`).join(", ")})`);
          if (c.type === "sqlite") {                      // columnas nuevas que aparezcan después se agregan solas
            const have = new Set((await this.query(id, `PRAGMA table_info(${table})`)).map(r => String(r.name)));
            for (const k of cols) if (!have.has(k)) await this.exec(id, `ALTER TABLE ${table} ADD COLUMN ${q(k)} ${type(k)}`);
          }
        }
        const mode = s.mode ?? (key ? "ignore" : "insert");
        const ph = `(${cols.map(() => "?").join(", ")})`;
        const upd = cols.filter(k => k !== key);
        const head = c.type === "mysql" ? (mode === "ignore" ? "INSERT IGNORE INTO" : "INSERT INTO") : c.type === "sqlite" && mode === "ignore" ? "INSERT OR IGNORE INTO" : "INSERT INTO";
        const tail = mode === "upsert" && key && upd.length ? (c.type === "mysql" ? ` ON DUPLICATE KEY UPDATE ${upd.map(k => `${q(k)} = VALUES(${q(k)})`).join(", ")}` : ` ON CONFLICT (${q(key)}) DO UPDATE SET ${upd.map(k => `${q(k)} = excluded.${q(k)}`).join(", ")}`)
          : mode === "ignore" && c.type === "postgres" ? " ON CONFLICT DO NOTHING" : "";
        let done = 0;
        for (const r of rows) done += await this.exec(id, `${head} ${table} (${cols.map(q).join(", ")}) VALUES ${ph}${tail}`, cols.map(k => r[k]));
        return { insertadas: done, recibidas: rows.length, tabla: s.table };
      }
    }
    throw new Error(`Operación de base de datos desconocida: ${String((s as { op?: string }).op)}`);
  }
}
