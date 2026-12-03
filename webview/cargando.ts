/**
 * ESTADO DE CARGA común (0.22.2): el mismo componente en el chat del agente y en el panel principal.
 *  - Mientras una acción está en curso su botón queda deshabilitado (no hay doble clic), con `aria-busy="true"` y un indicador giratorio hecho con CSS (clase `.pcarga`;
 *    sin imágenes ni GIF). El indicador aparece solo si tarda más de 400 ms (lo decide el CSS con un retardo, así sobrevive a que la pantalla se redibuje).
 *  - Si tarda más de 5 s, una línea corta dice qué se está esperando. Si falla, la misma línea muestra el error en una línea y el botón vuelve a su estado.
 *  - `prefers-reduced-motion`: el indicador queda quieto (lo resuelve el CSS).
 * No depende de `vscode` ni del DOM global: se carga como módulo en el panel principal y como script suelto (window.PraderaCarga) en el chat.
 */
export const SPIN_MS = 400;
export const TEXTO_MS = 5000;
/** Un error en la línea caduca solo (y se puede cerrar con «×» o Escape): nunca queda pegado sobre la pradera. */
export const ERROR_MS = 8000;

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
/** El indicador giratorio como HTML (para las pantallas que se arman con cadenas). */
export const spinHtml = () => `<span class="pcarga" aria-hidden="true"></span>`;
/** Un botón como HTML, con o sin carga en curso: en curso queda `disabled` y `aria-busy="true"` con el indicador delante. */
export function botonHtml(o: { label: string; busy: boolean; cls?: string; attrs?: string }): string {
  return `<button class="${esc(o.cls ?? "btn")}${o.busy ? " cargando" : ""}" ${o.attrs ?? ""}${o.busy ? ' disabled aria-busy="true"' : ""}>${o.busy ? spinHtml() : ""}${esc(o.label)}</button>`;
}

/** Lo mínimo que se usa de un elemento (el DOM real y los dobles de las pruebas lo cumplen). */
export interface ElLike {
  setAttribute(n: string, v: string): void; removeAttribute(n: string): void; getAttribute(n: string): string | null;
  classList: { add(c: string): void; remove(c: string): void; contains(c: string): boolean };
  querySelector(sel: string): ElLike | null; remove(): void; insertBefore(n: ElLike, ref: ElLike | null): unknown; firstChild: ElLike | null;
  ownerDocument?: { createElement(t: string): ElLike }; className: string; textContent: string | null; hidden: boolean;
}
export interface CargadorOpts {
  /** La línea donde se escribe «Esperando…» y el error (una sola línea). */
  linea?: () => ElLike | null;
  /** Para dibujar el indicador dentro del botón. */
  crear?: (tag: string) => ElLike;
  setTimeout?: (f: () => void, ms: number) => unknown; clearTimeout?: (t: unknown) => void;
}
interface Item { desc: string; btn?: ElLike; t5?: unknown }

export function crearCargador(o: CargadorOpts = {}) {
  const st = o.setTimeout ?? ((f, ms) => setTimeout(f, ms)), ct = o.clearTimeout ?? ((t: unknown) => clearTimeout(t as never));
  const items = new Map<string, Item>();
  let tLinea: unknown, xLinea: ElLike | undefined;
  const linea = (txt: string, cls: string) => {
    const l = o.linea?.(); if (!l) return;
    if (tLinea !== undefined) { ct(tLinea); tLinea = undefined; }
    xLinea?.remove(); xLinea = undefined;
    l.textContent = txt; l.className = "opline " + cls; l.hidden = !txt;
    if (cls !== "error" || !txt) return;
    // el error caduca solo y se puede cerrar; el mismo texto repetido renueva la misma línea (no se apila: hay una sola) y reinicia el plazo
    const x = (o.crear ?? l.ownerDocument?.createElement.bind(l.ownerDocument))?.("button");
    if (x) { x.className = "op-x"; x.setAttribute("type", "button"); x.setAttribute("aria-label", "Cerrar aviso"); x.textContent = "×"; (x as unknown as { onclick: () => void }).onclick = () => linea("", ""); l.insertBefore(x, null); xLinea = x; }
    tLinea = st(() => { tLinea = undefined; if (l.className.includes("error")) linea("", ""); }, ERROR_MS);
  };
  const marcar = (btn: ElLike, on: boolean) => {
    if (on) {
      btn.setAttribute("disabled", ""); btn.setAttribute("aria-busy", "true"); btn.classList.add("cargando");
      if (!btn.querySelector(".pcarga")) { const sp = (o.crear ?? btn.ownerDocument?.createElement.bind(btn.ownerDocument))?.("span"); if (sp) { sp.className = "pcarga"; sp.setAttribute("aria-hidden", "true"); btn.insertBefore(sp, btn.firstChild); } }
    } else { btn.removeAttribute("disabled"); btn.removeAttribute("aria-busy"); btn.classList.remove("cargando"); btn.querySelector(".pcarga")?.remove(); }
  };
  return {
    /** Empieza una acción. Devuelve false si esa misma acción ya está en curso (un segundo clic no hace nada). */
    iniciar(op: string, desc: string, btn?: ElLike, aviso?: string): boolean {
      if (items.has(op)) return false;
      const it: Item = { desc, btn }; items.set(op, it);
      if (aviso) linea(aviso, "espera");                    // 0.23.1: un aviso que sale al instante (no a los 5 s): p. ej. «Escribe la clave en el cuadro de arriba de la ventana»
      if (btn) marcar(btn, true);
      it.t5 = st(() => { if (items.has(op)) linea(`Esperando: ${desc}…`, "espera"); }, TEXTO_MS);
      return true;
    },
    /** Termina (bien o mal): el botón vuelve a su estado; si falló, el error queda visible en una línea. */
    fin(op: string, ok: boolean, error?: string) {
      const it = items.get(op); if (!it) return;
      items.delete(op); ct(it.t5);
      if (it.btn) marcar(it.btn, false);
      if (!ok) linea(String(error ?? "No se pudo completar.").replace(/\s+/g, " ").slice(0, 200), "error");
      else if (![...items.values()].length) linea("", "");
    },
    activo: (op: string) => items.has(op),
    get cantidad() { return items.size; },
    /** Tras redibujar una pantalla: vuelve a marcar los botones `[data-op]` de las acciones que siguen en curso. */
    aplicar(root: { querySelectorAll(sel: string): ArrayLike<ElLike> }) { for (const b of Array.from(root.querySelectorAll("[data-op]"))) { const op = b.getAttribute("data-op")!; if (items.has(op)) { marcar(b, true); items.get(op)!.btn = b; } } },
    /** Muestra un error en la línea (sin acción en curso). */
    error: (txt: string) => linea(String(txt).replace(/\s+/g, " ").slice(0, 200), "error"),
    /** Cierra el error que esté a la vista (la «×», Escape o un cambio de pantalla). Devuelve si había uno. */
    cerrarError(): boolean { const l = o.linea?.(); if (!l || l.hidden || !l.className.includes("error")) return false; linea("", ""); return true; },
  };
}
export type Cargador = ReturnType<typeof crearCargador>;

/** Estilos del indicador y de la línea, con colores del propio panel (variables). El chat los pega en su <style>; el panel principal los tiene en media/webview.css. */
export const CARGA_CSS = `.pcarga{display:inline-block;width:12px;height:12px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;margin-right:6px;vertical-align:-2px;opacity:0;animation:pshow 0s linear .4s forwards,pspin .8s linear .4s infinite}
@keyframes pshow{to{opacity:1}}@keyframes pspin{to{transform:rotate(360deg)}}
button.cargando{cursor:progress}
.opline{font-size:12px;padding:2px 14px;color:var(--mute)}.opline.error{color:var(--bad)}.opline[hidden]{display:none}
@media (prefers-reduced-motion:reduce){.pcarga{animation:pshow 0s linear .4s forwards;border-right-color:currentColor;opacity:.6}}`;

(globalThis as { PraderaCarga?: unknown }).PraderaCarga = { crearCargador, botonHtml, spinHtml, SPIN_MS, TEXTO_MS };
