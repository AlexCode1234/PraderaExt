/**
 * Barra de praderas del mundo (0.19.0), estilo caja de Pokémon: ‹ flecha · nombre · contador de bots · flecha ›, más la lista para saltar directo
 * y las acciones (nueva, renombrar, reordenar, eliminar). Marca las otras praderas con un bot trabajando, esperando aprobación o con error.
 * Solo usa variables del tema. barraHtml es una función pura (se prueba sin navegador): todo texto que viene de un nombre pasa por esc().
 */
import type { Actividad, Pradera } from "../src/praderas";
import { ENTORNOS, horasMarea, minutosFloracion } from "../src/entornos";
import { hayActividad } from "../src/praderas";
import type { FromWebview } from "../src/types";

export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
export interface BarraEstado { praderas: Pradera[]; activa: string; conteo: Record<string, number>; actividad: Record<string, Actividad>; lista: boolean; menu: boolean;
  /** id de pradera → nombre de su marca (solo las que tienen una vigente). */ marcas?: Record<string, string> }

/** Las señales de una pradera como texto accesible: «2 trabajando · 1 esperando aprobación · 1 con error». */
export function senalTexto(a?: Actividad): string {
  if (!a) return "";
  return [a.trabajando ? `${a.trabajando} trabajando` : "", a.esperando ? `${a.esperando} esperando aprobación` : "", a.error ? `${a.error} con error` : ""].filter(Boolean).join(" · ");
}
const marcas = (a?: Actividad) => (!hayActividad(a) ? "" : `<span class="pbm" title="${esc(senalTexto(a))}" aria-label="${esc(senalTexto(a))}">${a!.trabajando ? `<i class="pw" aria-hidden="true"></i>` : ""}${a!.esperando ? `<i class="pq" aria-hidden="true"></i>` : ""}${a!.error ? `<i class="pe" aria-hidden="true"></i>` : ""}</span>`);

export function barraHtml(s: BarraEstado): string {
  const n = s.praderas.length, i = Math.max(0, s.praderas.findIndex(p => p.id === s.activa)), cur = s.praderas[i] ?? s.praderas[0];
  const bots = s.conteo[cur?.id ?? ""] ?? 0;
  const marcaCur = s.marcas?.[cur?.id ?? ""];
  const otras = s.praderas.filter(p => p.id !== cur?.id && hayActividad(s.actividad[p.id]));
  const resumenOtras = otras.map(p => `${p.name}: ${senalTexto(s.actividad[p.id])}`).join(" | ");
  const total = otras.reduce((t, p) => ({ trabajando: t.trabajando + s.actividad[p.id].trabajando, esperando: t.esperando + s.actividad[p.id].esperando, error: t.error + s.actividad[p.id].error }), { trabajando: 0, esperando: 0, error: 0 });
  return `<div class="pb-nav" role="group" aria-label="Praderas">
    <button class="pb-arrow" id="pPrev" aria-label="Pradera anterior" ${n < 2 ? "disabled" : ""}>‹</button>
    <button class="pb-name" id="pCur" aria-haspopup="listbox" aria-expanded="${s.lista}" title="${esc(resumenOtras || "Cambiar de pradera")}"><b>${esc(cur?.name ?? "")}</b>${marcaCur ? `<span class="pb-marca" title="Marca de esta pradera">${esc(marcaCur)}</span>` : ""}<span class="pb-count">${bots} ${bots === 1 ? "bot" : "bots"}</span>${otras.length ? `<span class="pb-other" aria-label="Otras praderas: ${esc(senalTexto(total))}">${marcas(total)}</span>` : ""}<i class="chev ${s.lista ? "up" : ""}"></i></button>
    <button class="pb-arrow" id="pNext" aria-label="Pradera siguiente" ${n < 2 ? "disabled" : ""}>›</button>
    <button class="pb-act" id="pAdd" aria-label="Nueva pradera" title="Nueva pradera">+</button>
    <button class="pb-act" id="pMenu" aria-haspopup="menu" aria-expanded="${s.menu}" aria-label="Más acciones de la pradera" title="Cambiar entorno, renombrar, reordenar o eliminar">⋯</button>
  </div>
  ${s.lista ? `<div class="pb-list" role="listbox" aria-label="Praderas">${s.praderas.map(p => `<button class="pb-row ${p.id === s.activa ? "on" : ""}" role="option" aria-selected="${p.id === s.activa}" data-pid="${esc(p.id)}"><b>${esc(p.name)}</b>${s.marcas?.[p.id] ? `<span class="pb-marca">${esc(s.marcas[p.id])}</span>` : ""}<span>${s.conteo[p.id] ?? 0} ${(s.conteo[p.id] ?? 0) === 1 ? "bot" : "bots"}</span>${p.id !== s.activa ? marcas(s.actividad[p.id]) : ""}</button>`).join("")}</div>` : ""}
  ${s.menu ? `<div class="pb-menu" role="menu"><button role="menuitem" data-pact="marca" title="Las cuentas y el gasto de esta pradera se agrupan bajo esta marca">Marca de esta pradera · ${esc(marcaCur ?? "Ninguna")}</button><button role="menuitem" data-pact="entorno">Entorno · ${ENTORNOS[cur?.entorno ?? "pradera"]}</button>${cur?.entorno === "chiloe" || cur?.entorno === "playa" ? `<button role="menuitem" data-pact="marea">Intervalo de marea · ${horasMarea(cur.mareaHoras)} h</button>` : ""}${cur?.entorno === "desierto" ? `<button role="menuitem" data-pact="floracion">Floración cada ${minutosFloracion(cur.floracionMin)} min</button>` : ""}<button role="menuitem" data-pact="rename">Renombrar «${esc(cur?.name ?? "")}»</button><button role="menuitem" data-pact="up" ${i === 0 ? "disabled" : ""}>Mover antes</button><button role="menuitem" data-pact="down" ${i >= n - 1 ? "disabled" : ""}>Mover después</button><button role="menuitem" class="danger" data-pact="remove" ${n < 2 ? "disabled" : ""}>Eliminar${n < 2 ? " (es la última)" : ""}</button></div>` : ""}`;
}

export interface BarraHandle { update(s: Omit<BarraEstado, "lista" | "menu">): void; }
/** Dibuja la barra en `root` y la mantiene sincronizada. `onSelect` cambia la pradera que se mira (solo visual: no toca a ningún bot). */
export function montarBarra(root: HTMLElement, post: (m: FromWebview) => void, onChange: (activa: string) => void): BarraHandle {
  let st: BarraEstado = { praderas: [], activa: "", conteo: {}, actividad: {}, lista: false, menu: false };
  const go = (id: string) => { st.lista = false; st.menu = false; post({ type: "pradera:select", id }); onChange(id); };
  const paint = () => {
    root.hidden = !st.praderas.length;
    root.innerHTML = barraHtml(st);
    const idx = st.praderas.findIndex(p => p.id === st.activa), n = st.praderas.length;
    const q = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel);
    q("#pPrev")!.onclick = () => go(st.praderas[(idx - 1 + n) % n].id);
    q("#pNext")!.onclick = () => go(st.praderas[(idx + 1) % n].id);
    q("#pCur")!.onclick = () => { st.lista = !st.lista; st.menu = false; paint(); };
    q("#pAdd")!.onclick = () => { st.lista = false; st.menu = false; paint(); post({ type: "pradera:add" }); };
    q("#pMenu")!.onclick = () => { st.menu = !st.menu; st.lista = false; paint(); };
    root.querySelectorAll<HTMLElement>("[data-pid]").forEach(b => (b.onclick = () => go(b.dataset.pid!)));
    root.querySelectorAll<HTMLButtonElement>("[data-pact]").forEach(b => (b.onclick = () => {
      const act = b.dataset.pact, id = st.activa; st.menu = false; paint();
      if (act === "marca") post({ type: "pradera:marca", id });
      if (act === "entorno") post({ type: "pradera:entorno", id });
      if (act === "marea") post({ type: "pradera:marea", id });
      if (act === "floracion") post({ type: "pradera:floracion", id });
      if (act === "rename") post({ type: "pradera:rename", id });
      if (act === "up") post({ type: "pradera:move", id, dir: -1 });
      if (act === "down") post({ type: "pradera:move", id, dir: 1 });
      if (act === "remove") post({ type: "pradera:remove", id });
    }));
  };
  root.addEventListener("keydown", e => { if ((e as KeyboardEvent).key === "Escape" && (st.lista || st.menu)) { st.lista = false; st.menu = false; paint(); } });
  document.addEventListener("pointerdown", e => { if ((st.lista || st.menu) && !root.contains(e.target as Node)) { st.lista = false; st.menu = false; paint(); } });
  return { update(s) { st = { ...st, ...s }; paint(); } };
}
