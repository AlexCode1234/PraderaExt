/**
 * «Ver plantilla» (2026-12-01): el flujo de un bot en LECTURA, con cada tarjeta explicada en una línea. Puro (sin DOM): devuelve el HTML del cuadro.
 * La explicación de cada tarjeta es la descripción del catálogo (`hint`); si la tarjeta no la tiene, el tipo de tarjeta.
 */
import { cardOf } from "../src/catalog";
import { flowsOf, type Flow, type FlowTemplate, type Step } from "../src/types";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** Una línea: qué hace la tarjeta. */
export function explicaTarjeta(s: Step, kindTxt: Record<string, string> = {}): string {
  const hint = cardOf(s)?.hint?.trim();
  if (hint) return hint.replace(/\s+/g, " ");
  return `Tarjeta de tipo «${kindTxt[s.kind] ?? s.kind}».`;
}

export interface OpcionesLectura { /** «Fábrica» o la de un bot propio: lo dice el encabezado y la nota de edición. */ deFabrica: boolean; bot?: string; trigText: (f: Flow) => string; kindTxt?: Record<string, string> }
export function plantillaLecturaHtml(t: FlowTemplate, o: OpcionesLectura): string {
  const flujos = flowsOf(t), kindTxt = o.kindTxt ?? {};
  const cuerpo = flujos.map(f => {
    const pasos = f.steps.filter(s => s.kind !== "trigger");
    return `<section class="ver-flujo" aria-label="${esc(f.name)}">${flujos.length > 1 ? `<h4>${esc(f.name)}</h4>` : ""}<p class="ver-trig">${esc(o.trigText(f))}</p>
      ${pasos.length ? `<ol class="ver-pasos">${pasos.map(s => `<li><span class="node k-${esc(s.kind)}">${esc(kindTxt[s.kind] ?? s.kind)}</span><div><b>${esc(s.title || s.id)}</b><small>${esc(explicaTarjeta(s, kindTxt))}</small></div></li>`).join("")}</ol>` : `<p class="ver-vacio">Este flujo no tiene tarjetas todavía. Pulsa «Editar» o «Pedir un cambio» para armarlo.</p>`}</section>`;
  }).join("");
  return `<header class="ver-cab"><div><h3 id="tplVerTit">${esc(t.name)}</h3><p class="ver-sub"><span class="pill">${o.deFabrica ? "De fábrica" : o.bot ? `Propia de ${esc(o.bot)}` : "Propia"}</span> versión ${esc(t.version)} · solo lectura</p></div><button class="x" data-ver-cerrar aria-label="Cerrar">×</button></header>
    ${t.description ? `<p class="ver-desc">${esc(t.description)}</p>` : ""}
    <div class="ver-cuerpo">${cuerpo}</div>
    ${o.deFabrica ? `<p class="ver-nota" role="note">Es una plantilla de fábrica: «Editar» y «Pedir un cambio» trabajan en una copia propia${o.bot ? ` de ${esc(o.bot)}` : ""}; la de fábrica no se toca.</p>` : ""}
    <footer class="ver-pie"><button class="btn pri" data-ver-editar>Editar</button><button class="btn" data-ver-pedir>Pedir un cambio</button><button class="btn" data-ver-cerrar>Cerrar</button></footer>`;
}
