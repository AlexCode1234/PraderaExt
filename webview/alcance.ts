/**
 * Alcance de las vistas por pradera: «Esta pradera / Todas». Es SOLO de vista: filtra lo que se muestra en Publicaciones, Marcas y Gasto; no cambia ningún
 * estado ni la protección de doble envío. HTML = función pura (se prueba sin navegador); todo nombre pasa por esc().
 */
import type { Alcance } from "../src/praderas";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
export interface AlcanceVista {
  modo: Alcance; pradera: string;
  /** Piezas por revisar de OTRAS praderas (solo se avisa si el alcance es «Esta pradera»). */
  fuera?: number;
  /** Con una sola pradera no hay nada que elegir: no se dibuja. */
  hayVarias: boolean;
}
/** El interruptor «Esta pradera · X / Todas» y, si hay piezas por revisar fuera del alcance, el aviso con la acción para verlas. */
export function alcanceHtml(a: AlcanceVista): string {
  if (!a.hayVarias) return "";
  const on = (m: Alcance) => a.modo === m;
  const fuera = a.modo === "pradera" && (a.fuera ?? 0) > 0 ? a.fuera! : 0;
  return `<div class="alcance" role="group" aria-label="Qué praderas se muestran">
    <button type="button" class="alc-btn${on("pradera") ? " on" : ""}" data-alcance="pradera" aria-pressed="${on("pradera")}" title="Esta pradera · ${esc(a.pradera)}">Esta pradera · ${esc(a.pradera)}</button>
    <button type="button" class="alc-btn${on("todas") ? " on" : ""}" data-alcance="todas" aria-pressed="${on("todas")}">Todas</button></div>
    ${fuera ? `<p class="pub-fuera" role="status"><b>${fuera} ${fuera === 1 ? "pendiente" : "pendientes"} en otras praderas</b><button type="button" class="btn sm" data-alcance="todas">Verlas</button></p>` : ""}`;
}
/** Conecta los botones del interruptor dentro de `root`. */
export function cablearAlcance(root: ParentNode, cambiar: (m: Alcance) => void): void {
  root.querySelectorAll<HTMLButtonElement>("[data-alcance]").forEach(b => b.onclick = () => cambiar(b.dataset.alcance === "todas" ? "todas" : "pradera"));
}
