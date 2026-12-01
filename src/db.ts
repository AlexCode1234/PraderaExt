/**
 * Memoria del agente en SQLite (sql.js = SQLite compilado a WASM: sin binarios nativos,
 * funciona igual en VS Code, Kiro y Cursor). El archivo vive en globalStorage/pradera.sqlite.
 *
 *  conversations  hilos de chat
 *  messages       mensajes de cada hilo (con la plantilla propuesta, si la hubo)
 *  memory         hechos durables que el agente aprende del usuario (preferencias, rutas, cuentas…)
 *  context        pares clave/valor de contexto de trabajo (última plantilla tocada, etc.)
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { renameSeguro } from "./fsSeguro";
import initSqlJs, { type Database } from "sql.js";

/** `extra` (0.22.0): lo que el mensaje trae además del texto: el formulario de datos que pidió el agente (sin valores), la página a explorar o el botón «Abrir para iniciar sesión». Nunca guarda valores de secretos. */
export interface ChatMsg { id?: number; role: "user" | "agent"; text: string; flow?: unknown; mcp?: unknown; extra?: unknown; error?: string; at?: string }
export interface MemoryFact { id: number; kind: string; text: string; at: string }
export interface Conversation { id: number; title: string; updatedAt: string; messages: number }
/** Lo que se guarda de una conversación al borrarla, por si el guardado en disco falla y hay que devolverla. */
export interface ConvSnapshot { conv: { id: number; title: string; created_at: string; updated_at: string; version: string | null; caps_json: string | null }; messages: Array<Record<string, unknown>> }

export class AgentDb {
  private db!: Database;
  private static seqTmp = 0;
  private timer: NodeJS.Timeout | undefined;
  /** Guardado agrupado (0.22.2): cada cambio se hace en memoria al instante y el archivo se reescribe una vez, `saveDelayMs` después del último cambio. */
  private dirty = false;
  private enVuelo: Promise<void> = Promise.resolve();
  private esperan: Array<{ ok: () => void; fail: (e: unknown) => void }> = [];
  /** Se llama si el guardado agrupado falla (los datos siguen en memoria y se reintentan en el próximo cambio). */
  onSaveError?: (e: unknown) => void;
  /** Milisegundos de espera del guardado agrupado (las pruebas lo cambian). */
  saveDelayMs = 400;
  private constructor(private file: string) {}

  /** `wasmDir` = carpeta donde está sql-wasm.wasm (dist/ en la extensión empaquetada). */
  static async open(file: string, wasmDir: string): Promise<AgentDb> {
    const self = new AgentDb(file);
    const SQL = await initSqlJs({ locateFile: (f: string) => path.join(wasmDir, f) });
    let data: Uint8Array | undefined;
    try { data = new Uint8Array(await fs.readFile(file)); } catch { /* base nueva */ }
    self.db = new SQL.Database(data);
    self.db.run(`
      CREATE TABLE IF NOT EXISTS conversations (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, conv_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        role TEXT NOT NULL, text TEXT NOT NULL, flow_json TEXT, mcp_json TEXT, error TEXT, at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS messages_conv ON messages(conv_id, id);
      CREATE TABLE IF NOT EXISTS memory (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL DEFAULT 'hecho', text TEXT NOT NULL UNIQUE, at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS context (key TEXT PRIMARY KEY, value TEXT NOT NULL, at TEXT NOT NULL);
    `);
    // 0.22.0: columna para el formulario de datos / explorar / sesión (bases creadas antes no la tienen)
    if (!self.rows<{ name: string }>("PRAGMA table_info(messages)").some(c => c.name === "extra_json")) self.db.run("ALTER TABLE messages ADD COLUMN extra_json TEXT");
    // 0.22.2: con qué versión y qué capacidades del contrato se creó cada conversación (las viejas quedan en null)
    const ccols = self.rows<{ name: string }>("PRAGMA table_info(conversations)").map(c => c.name);
    if (!ccols.includes("version")) self.db.run("ALTER TABLE conversations ADD COLUMN version TEXT");
    if (!ccols.includes("caps_json")) self.db.run("ALTER TABLE conversations ADD COLUMN caps_json TEXT");
    self.dirty = true;                          // esquema nuevo o migrado: la próxima vez que se vacíe (al desactivar, a más tardar) queda escrito
    return self;
  }

  private rows<T>(sql: string, params: unknown[] = []): T[] {
    const st = this.db.prepare(sql); st.bind(params as never);
    const out: T[] = []; while (st.step()) out.push(st.getAsObject() as T); st.free(); return out;
  }
  private exec(sql: string, params: unknown[] = []) { this.db.run(sql, params as never); this.saveSoon(); }
  private lastId() { return Number(this.rows<{ id: number }>("SELECT last_insert_rowid() AS id")[0].id); }
  private saveSoon() { this.dirty = true; clearTimeout(this.timer); this.timer = setTimeout(() => void this.flush().catch(e => this.onSaveError?.(e)), this.saveDelayMs); }
  /** Hay cambios en memoria que todavía no están en el archivo. */
  get pendiente(): boolean { return this.dirty; }
  /**
   * Escribe YA el archivo completo (temporal → reemplazo atómico) y vuelve cuando quedó en disco. Se serializa con otros guardados.
   * Úsalo antes de cualquier lectura que dependa del ARCHIVO y al desactivar la extensión; las lecturas de esta clase ven la memoria y no lo necesitan.
   */
  flush(): Promise<void> {
    clearTimeout(this.timer);
    const run = this.enVuelo.then(async () => {
      const pend = this.esperan.splice(0);
      if (!this.dirty && !pend.length) return;
      try {
        this.dirty = false;                                        // lo que cambie desde aquí vuelve a marcarse y se guarda de nuevo
        const bytes = Buffer.from(this.db.export());               // instantánea síncrona: no se mezcla con cambios posteriores
        await fs.mkdir(path.dirname(this.file), { recursive: true });
        const tmp = `${this.file}.${process.pid}.${++AgentDb.seqTmp}.tmp`;     // nombre único por escritura: nunca se pisan dos
        await fs.writeFile(tmp, bytes); await renameSeguro(tmp, this.file);
        for (const w of pend) w.ok();
      } catch (e) { this.dirty = true; for (const w of pend) w.fail(e); throw e; }
    });
    this.enVuelo = run.catch(() => undefined);
    return run;
  }
  /** Una promesa que se cumple cuando el próximo guardado agrupado deja los cambios de ahora en disco, o se rechaza si falla. No fuerza el guardado: no bloquea la interfaz. */
  alGuardar(): Promise<void> {
    return new Promise<void>((ok, fail) => { this.esperan.push({ ok, fail }); this.saveSoon(); });
  }

  // ---------- conversaciones
  conversations(): Conversation[] {
    return this.rows(`SELECT c.id, c.title, c.updated_at AS updatedAt, (SELECT COUNT(*) FROM messages m WHERE m.conv_id = c.id) AS messages
      FROM conversations c ORDER BY c.updated_at DESC LIMIT 50`);
  }
  newConversation(title = "Nueva conversación", meta?: { version: string; caps: string[] }): number {
    const now = new Date().toISOString();
    this.exec("INSERT INTO conversations (title, created_at, updated_at, version, caps_json) VALUES (?, ?, ?, ?, ?)", [title, now, now, meta?.version ?? null, meta ? JSON.stringify(meta.caps) : null]);
    return this.lastId();
  }
  /** Versión y capacidades del contrato con que se creó (o se puso al día por última vez) la conversación; null = anterior a la 0.22.2. */
  convMeta(id: number): { version: string; caps: string[] } | null {
    const r = this.rows<{ version: string | null; caps_json: string | null }>("SELECT version, caps_json FROM conversations WHERE id = ?", [id])[0];
    if (!r?.caps_json) return null;
    try { return { version: r.version ?? "", caps: JSON.parse(r.caps_json) as string[] }; } catch { return null; }
  }
  setConvMeta(id: number, meta: { version: string; caps: string[] }) { this.exec("UPDATE conversations SET version = ?, caps_json = ? WHERE id = ?", [meta.version, JSON.stringify(meta.caps), id]); }
  /** Cuántos mensajes tiene (sin armar la lista de todas). */
  messageCount(id: number): number { return Number(this.rows<{ n: number }>("SELECT COUNT(*) AS n FROM messages WHERE conv_id = ?", [id])[0]?.n ?? 0); }
  exists(id: number): boolean { return this.rows("SELECT 1 AS x FROM conversations WHERE id = ?", [id]).length > 0; }
  snapshotConversation(id: number): ConvSnapshot | undefined {
    const conv = this.rows<ConvSnapshot["conv"]>("SELECT id, title, created_at, updated_at, version, caps_json FROM conversations WHERE id = ?", [id])[0];
    return conv && { conv, messages: this.rows<Record<string, unknown>>("SELECT id, conv_id, role, text, flow_json, mcp_json, extra_json, error, at FROM messages WHERE conv_id = ? ORDER BY id", [id]) };
  }
  restoreConversation(s: ConvSnapshot) {
    if (this.exists(s.conv.id)) return;
    const c = s.conv;
    this.exec("INSERT INTO conversations (id, title, created_at, updated_at, version, caps_json) VALUES (?, ?, ?, ?, ?, ?)", [c.id, c.title, c.created_at, c.updated_at, c.version, c.caps_json]);
    for (const m of s.messages) this.exec("INSERT INTO messages (id, conv_id, role, text, flow_json, mcp_json, extra_json, error, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", [m.id, m.conv_id, m.role, m.text, m.flow_json ?? null, m.mcp_json ?? null, m.extra_json ?? null, m.error ?? null, m.at]);
  }
  /** Último hilo, o uno nuevo si no hay. */
  currentConversation(meta?: { version: string; caps: string[] }): number { return this.conversations()[0]?.id ?? this.newConversation(undefined, meta); }
  deleteConversation(id: number) { this.db.run("DELETE FROM messages WHERE conv_id = ?", [id] as never); this.exec("DELETE FROM conversations WHERE id = ?", [id]); }

  addMessage(conv: number, m: ChatMsg): number {
    const now = new Date().toISOString();
    this.exec("INSERT INTO messages (conv_id, role, text, flow_json, mcp_json, extra_json, error, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [conv, m.role, m.text, m.flow ? JSON.stringify(m.flow) : null, m.mcp ? JSON.stringify(m.mcp) : null, m.extra ? JSON.stringify(m.extra) : null, m.error ?? null, now]);
    const id = this.lastId();
    const count = this.rows<{ n: number }>("SELECT COUNT(*) AS n FROM messages WHERE conv_id = ?", [conv])[0].n;
    if (m.role === "user" && Number(count) === 1) this.exec("UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?", [m.text.replace(/\s+/g, " ").slice(0, 60), now, conv]);
    else this.exec("UPDATE conversations SET updated_at = ? WHERE id = ?", [now, conv]);
    return id;
  }
  messages(conv: number, limit = 200): ChatMsg[] {
    return this.rows<{ id: number; role: "user" | "agent"; text: string; flow_json: string | null; mcp_json: string | null; extra_json: string | null; error: string | null; at: string }>(
      "SELECT * FROM (SELECT id, role, text, flow_json, mcp_json, extra_json, error, at FROM messages WHERE conv_id = ? ORDER BY id DESC LIMIT ?) ORDER BY id ASC", [conv, limit])
      .map(r => ({ id: Number(r.id), role: r.role, text: r.text, flow: r.flow_json ? JSON.parse(r.flow_json) : undefined, mcp: r.mcp_json ? JSON.parse(r.mcp_json) : undefined, extra: r.extra_json ? JSON.parse(r.extra_json) : undefined, error: r.error ?? undefined, at: r.at }));
  }
  message(id: number): ChatMsg | undefined {
    const r = this.rows<{ id: number; role: "user" | "agent"; text: string; flow_json: string | null; mcp_json: string | null; extra_json: string | null }>("SELECT id, role, text, flow_json, mcp_json, extra_json FROM messages WHERE id = ?", [id])[0];
    return r && { id: Number(r.id), role: r.role, text: r.text, flow: r.flow_json ? JSON.parse(r.flow_json) : undefined, mcp: r.mcp_json ? JSON.parse(r.mcp_json) : undefined, extra: r.extra_json ? JSON.parse(r.extra_json) : undefined };
  }
  /** Cambia el `extra` de un mensaje (p. ej. el formulario ya respondido). */
  setExtra(id: number, extra: unknown) {
    this.exec("UPDATE messages SET extra_json = ? WHERE id = ?", [extra ? JSON.stringify(extra) : null, id]);
  }

  // ---------- memoria durable
  facts(): MemoryFact[] { return this.rows("SELECT id, kind, text, at FROM memory ORDER BY id ASC"); }
  remember(text: string, kind = "hecho"): boolean {
    const t = text.replace(/\s+/g, " ").trim().slice(0, 400); if (!t) return false;
    const before = this.facts().length;
    this.exec("INSERT OR IGNORE INTO memory (kind, text, at) VALUES (?, ?, ?)", [kind, t, new Date().toISOString()]);
    return this.facts().length > before;
  }
  forget(id: number) { this.exec("DELETE FROM memory WHERE id = ?", [id]); }

  // ---------- contexto de trabajo
  setContext(key: string, value: string) { this.exec("INSERT INTO context (key, value, at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, at = excluded.at", [key, value, new Date().toISOString()]); }
  context(): Record<string, string> { return Object.fromEntries(this.rows<{ key: string; value: string }>("SELECT key, value FROM context").map(r => [r.key, r.value])); }

  /** Al desactivar: vacía lo pendiente (aunque haya un guardado en vuelo) y cierra. */
  async dispose() { clearTimeout(this.timer); try { await this.flush(); } finally { this.db.close(); } }
}
