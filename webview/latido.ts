/**
 * LATIDO del panel (0.22.2). Si VS Code reinicia el anfitrión de extensiones (actualización automática, recarga), los paneles que ya estaban en pantalla se quedan con su HTML y su JS
 * viejos pero NADIE escucha sus mensajes: todo botón que depende del anfitrión «no hace nada», sin aviso. Aquí el webview le manda un `ping` al anfitrión (al cargar, al recuperar el foco y
 * antes de cada acción que espera respuesta); el anfitrión contesta `pong` con su versión. Sin respuesta en ~1,5 s, o con otra versión que la del HTML, el panel se cubre con un aviso
 * claro y sus botones quedan deshabilitados. Nada falla en silencio. Sin `vscode`: la lógica se prueba con un reloj falso.
 */
export const LATIDO_MS = 1500;
export type MotivoMuerto = "sin-respuesta" | "version";

export interface LatidoOpts {
  /** Versión con que se generó este HTML. */
  version: string;
  /** Manda el ping al anfitrión. */
  ping(): void;
  /** El panel quedó desconectado (se llama una vez por caída). */
  onMuerto(motivo: MotivoMuerto, hostVersion?: string): void;
  /** El anfitrión volvió a contestar con la versión correcta. */
  onVivo?(): void;
  ms?: number;
  setTimeout?: (f: () => void, ms: number) => unknown; clearTimeout?: (t: unknown) => void;
}
export function crearLatido(o: LatidoOpts) {
  const st = o.setTimeout ?? ((f, ms) => setTimeout(f, ms)), ct = o.clearTimeout ?? ((t: unknown) => clearTimeout(t as never));
  let timer: unknown, muerto = false, esperando = false;
  const caer = (m: MotivoMuerto, hv?: string) => { if (!muerto) { muerto = true; o.onMuerto(m, hv); } };
  return {
    /** Pide una señal de vida; si no llega a tiempo, el panel cae. Varias llamadas seguidas comparten la misma espera. */
    verificar() { if (esperando) return; esperando = true; o.ping(); timer = st(() => { esperando = false; caer("sin-respuesta"); }, o.ms ?? LATIDO_MS); },
    /** Llegó el `pong` del anfitrión. */
    pong(hostVersion: string) {
      ct(timer); esperando = false;
      if (hostVersion !== o.version) return caer("version", hostVersion);
      if (muerto) { muerto = false; o.onVivo?.(); }
    },
    get muerto() { return muerto; },
  };
}
export type Latido = ReturnType<typeof crearLatido>;

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
/** El aviso que cubre el panel. «Reabrir panel» le pide al anfitrión (si ya no existe, no pasa nada: por eso el texto dice cómo hacerlo a mano). */
export function avisoDesconectadoHtml(version: string, motivo: MotivoMuerto, hostVersion?: string): string {
  const detalle = motivo === "version" ? `Este panel es de la versión ${esc(version)} y Pradera ahora corre la ${esc(hostVersion ?? "?")}.` : `Este panel es de la versión ${esc(version)} y nadie contestó desde el IDE.`;
  return `<div class="muerto-caja" role="alertdialog" aria-labelledby="muertoT" aria-describedby="muertoD"><h2 id="muertoT">Pradera se actualizó o se reinició. Este panel quedó desconectado.</h2>`
    + `<p id="muertoD">${detalle} Los botones no responden hasta reabrirlo.</p><button id="muertoReabrir" class="btn pri">Reabrir panel</button>`
    + `<p class="muerto-mano">Si no pasa nada: cierra esta pestaña y abre Pradera desde su icono, o recarga la ventana (Ctrl+Shift+P → «Developer: Reload Window»).</p></div>`;
}
/** Cubre el panel con el aviso y deshabilita todo lo demás (se recuerda qué estaba habilitado para devolverlo si el anfitrión vuelve). */
export function mostrarMuerto(doc: Document, version: string, motivo: MotivoMuerto, hostVersion: string | undefined, reabrir: () => void) {
  let cap = doc.getElementById("muerto");
  if (!cap) { cap = doc.createElement("div"); cap.id = "muerto"; cap.className = "muerto"; doc.body.appendChild(cap); }
  cap.innerHTML = avisoDesconectadoHtml(version, motivo, hostVersion); cap.hidden = false;
  for (const e of Array.from(doc.querySelectorAll<HTMLElement>("button, select, input, textarea"))) {
    if (cap.contains(e) || e.hasAttribute("data-latido") || (e as HTMLButtonElement).disabled) continue;
    e.setAttribute("data-latido", ""); (e as HTMLButtonElement).disabled = true;
  }
  doc.getElementById("muertoReabrir")?.addEventListener("click", reabrir);
}
export function ocultarMuerto(doc: Document) {
  const cap = doc.getElementById("muerto"); if (cap) cap.hidden = true;
  for (const e of Array.from(doc.querySelectorAll<HTMLElement>("[data-latido]"))) { e.removeAttribute("data-latido"); (e as HTMLButtonElement).disabled = false; }
}
/** CSS del aviso (variables del tema; el chat y media/webview.css lo comparten con sus propios colores). */
export const LATIDO_CSS = `.muerto{position:fixed;inset:0;z-index:99;display:flex;align-items:center;justify-content:center;background:var(--bg);opacity:.97}.muerto[hidden]{display:none}
.muerto-caja{max-width:440px;padding:22px;border:1px solid var(--line);background:var(--card);color:var(--ink);display:flex;flex-direction:column;gap:10px;font:13px/1.5 system-ui,sans-serif}.muerto-caja h2{margin:0;font-size:15px}.muerto-caja p{margin:0}.muerto-mano{color:var(--mute);font-size:12px}`;

(globalThis as { PraderaLatido?: unknown }).PraderaLatido = { crearLatido, mostrarMuerto, ocultarMuerto, avisoDesconectadoHtml, LATIDO_MS };
