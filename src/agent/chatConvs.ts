/**
 * Crear, abrir y eliminar conversaciones del chat (0.22.2). Antes cada una de estas acciones volvía a armar TODO el estado del panel (`init`), que sondeaba los programas
 * de IA (`claude --version` tarda ~6 s en Windows) y releía las skills: «+ Nueva» demoraba 6 a 7 s. Ahora solo se manda lo que cambia (la lista y, si cambió la elegida,
 * su historial); el archivo se guarda después, agrupado (src/db.ts), y si ese guardado falla la conversación eliminada vuelve con un aviso.
 * Sin `vscode`: se prueba con una base real y un `post` de mentira.
 */
import type { AgentDb, ChatMsg, Conversation } from "../db";

export interface ConvDeps {
  db: AgentDb;
  post(m: Record<string, unknown>): void;
  get(): number; set(id: number): void;
  /** Versión y capacidades del contrato con que se crean las conversaciones nuevas. */
  meta(): { version: string; caps: string[] };
}
export class ChatConvs {
  constructor(private d: ConvDeps) {}

  private estado(conHistorial: boolean): { type: "conv"; conv: number; conversations: Conversation[]; history?: ChatMsg[] } {
    const conv = this.d.get();
    return { type: "conv", conv, conversations: this.d.db.conversations(), ...(conHistorial ? { history: this.d.db.messages(conv) } : {}) };
  }
  private fin(op: string | undefined, ok: boolean, error?: string) { if (op) this.d.post({ type: "fin", op, ok, ...(error ? { error } : {}) }); }

  /** «+ Nueva»: aparece al instante. Si la conversación actual sigue vacía no se crea otra (un doble clic no deja dos). */
  nueva(op?: string): void {
    const { db } = this.d, cur = this.d.get();
    if (!(db.exists(cur) && db.messageCount(cur) === 0)) this.d.set(db.newConversation(undefined, this.d.meta()));
    this.d.post(this.estado(true)); this.fin(op, true);
  }
  abrir(id: number, op?: string): void {
    if (!this.d.db.exists(id)) { this.d.post(this.estado(false)); return this.fin(op, false, "Esa conversación ya no existe."); }
    this.d.set(id); this.d.post(this.estado(true)); this.fin(op, true);
  }
  /** Eliminar: sale de la lista al instante; el guardado en disco es agrupado y, si falla, la conversación vuelve y se avisa. */
  eliminar(id: number, op?: string): void {
    const { db } = this.d, snap = db.snapshotConversation(id);
    if (!snap) { this.d.post(this.estado(false)); return this.fin(op, true); }
    db.deleteConversation(id);
    const eraLaActual = this.d.get() === id;
    if (eraLaActual) this.d.set(db.conversations()[0]?.id ?? db.newConversation(undefined, this.d.meta()));
    this.d.post(this.estado(eraLaActual)); this.fin(op, true);
    db.alGuardar().catch(e => {
      db.restoreConversation(snap);
      this.d.post({ ...this.estado(false), type: "fallo", op, error: `No pude guardar en disco (${e instanceof Error ? e.message : e}): la conversación «${snap.conv.title}» volvió a la lista.` });
    });
  }
}
