/**
 * Modo limpio (webview/modoLimpio.ts): el indicador compacto por bot, el atajo H y la preferencia guardada. Todo puro: entrada -> salida.
 */
import { indicadorBots, indicadorHtml, itemLimpio, esAtajoLimpio, limpioGuardado } from "../webview/modoLimpio";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export function modoLimpioTests(ok: Ok, eq: Eq): void {
  console.log("modo limpio: indicador por bot, atajo y preferencia");
  const corre = itemLimpio({ id: "a", name: "Lia", st: { text: "Trabajando 2/5 · Guion", cls: "run" } });
  eq("trabajando: estado y fase (paso actual)", [corre.estado, corre.etiqueta, corre.fase], ["trabajando", "Trabajando", "2/5 · Guion"]);
  eq("trabajando sin paso: fase vacía", itemLimpio({ id: "a", name: "Lia", st: { text: "Trabajando", cls: "run" } }).fase, "");
  eq("terminó bien: libre con la última corrida ok", itemLimpio({ id: "a", name: "Lia", st: { text: "Libre", cls: "" }, ultimaOk: true }).estado, "bien");
  eq("nunca corrió: libre", itemLimpio({ id: "a", name: "Lia", st: { text: "Libre", cls: "" } }).estado, "libre");
  eq("falló: «Falló la última vez»", itemLimpio({ id: "a", name: "Lia", st: { text: "Falló la última vez", cls: "err" } }).estado, "fallo");
  eq("falta configurar no es una falla", itemLimpio({ id: "a", name: "Lia", st: { text: "Falta configurar", cls: "err" } }).estado, "atencion");
  eq("dormido", itemLimpio({ id: "a", name: "Lia", st: { text: "Durmiendo", cls: "sleep" } }).estado, "dormido");
  eq("publicación por revisar = espera", itemLimpio({ id: "a", name: "Lia", st: { text: "Publicación por revisar", cls: "wait" } }).estado, "espera");

  const r = indicadorBots([
    { id: "d", name: "Zeta", st: { text: "Durmiendo", cls: "sleep" } },
    { id: "b", name: "Beto", st: { text: "Libre", cls: "" }, ultimaOk: true },
    { id: "f", name: "Fa", st: { text: "Falló la última vez", cls: "err" } },
    { id: "t", name: "Tara", st: { text: "Trabajando 1/3 · Montaje", cls: "run" } },
  ]);
  eq("orden: trabajando, falla, bien, dormido", r.items.map(i => i.id), ["t", "f", "b", "d"]);
  eq("resumen para el lector de pantalla", r.resumen, "4 bots · 1 trabajando · 1 con falla");
  eq("sin bots", indicadorBots([]), { items: [], resumen: "Sin bots" });
  eq("un bot, singular", indicadorBots([{ id: "a", name: "A", st: { text: "Libre", cls: "" } }]).resumen, "1 bot");

  const h = indicadorHtml([{ id: "x", name: "<b>Lia</b>", st: { text: "Trabajando 2/5 · Guion", cls: "run" } }], esc);
  ok("html: nombre escapado, estado y fase juntos", h.includes("&lt;b&gt;Lia&lt;/b&gt;") && h.includes("Trabajando · 2/5 · Guion") && h.includes('class="lb trabajando"'));
  eq("html sin bots = vacío", indicadorHtml([], esc), "");

  ok("atajo: H sin modificadores", esAtajoLimpio({ key: "h" }) && esAtajoLimpio({ key: "H", target: { tagName: "DIV" } }));
  ok("atajo: no dentro de campos de texto", !esAtajoLimpio({ key: "h", target: { tagName: "INPUT" } }) && !esAtajoLimpio({ key: "h", target: { tagName: "TEXTAREA" } }) && !esAtajoLimpio({ key: "h", target: { tagName: "SELECT" } }) && !esAtajoLimpio({ key: "h", target: { tagName: "DIV", isContentEditable: true } }));
  ok("atajo: no con Ctrl/Cmd/Alt ni repetido, ni otras teclas", !esAtajoLimpio({ key: "h", ctrlKey: true }) && !esAtajoLimpio({ key: "h", metaKey: true }) && !esAtajoLimpio({ key: "h", altKey: true }) && !esAtajoLimpio({ key: "h", repeat: true }) && !esAtajoLimpio({ key: "j" }));
  eq("preferencia: se lee del estado guardado", [limpioGuardado({ limpio: true, otro: 1 }), limpioGuardado({ limpio: false }), limpioGuardado(undefined), limpioGuardado([true]), limpioGuardado("x")], [true, false, false, false, false]);
}
