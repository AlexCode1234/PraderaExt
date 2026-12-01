/**
 * FORMULARIO DE DATOS del agente (0.22.0): lo que la persona ve cuando el agente le pide direcciones, usuarios, claves o ids (bloque ```pedir).
 * Se dibuja en la conversación del agente y en el panel del objetivo. Reglas:
 *  - Solo variables del tema (nada de colores fijos). Todo el texto entra por textContent: nada se interpreta como HTML.
 *  - Los secretos van enmascarados, sin autocompletar, con «mostrar» solo mientras se mantiene pulsado; su valor viaja directo al host y NUNCA vuelve al webview ni a la IA.
 *  - Cada campo elige su alcance (global / solo un bot / solo una plantilla) y, si es secreto, el sitio donde vale.
 * Este archivo no depende de `vscode`: se carga como módulo en el panel principal y como script suelto (window.PraderaPedir) en el chat.
 */
export type Alcance = "global" | "bot" | "plantilla";
export interface CampoVista { nombre: string; etiqueta: string; tipo: "texto" | "url" | "numero" | "lista" | "si_no"; secreto: boolean; alcance: Alcance; ejemplo?: string; opciones?: string[]; obligatorio: boolean; sitio?: string }
export interface PedidoVista { motivo: string; campos: CampoVista[] }
export interface PedirOpts {
  /** El host valida de nuevo todo: aquí solo se arma lo escrito. */
  onGuardar(valores: Record<string, string>, alcances: Record<string, Alcance>, sitios: Record<string, string>): void;
  onOmitir(): void;
  /** Ya respondido: se muestra el resumen (sin valores de secretos) y no se puede reenviar. */
  estado?: "pendiente" | "guardado" | "omitido"; resumen?: string;
  /** Hay un bot elegido: «solo este bot» tiene sentido. */
  hayBot?: boolean;
}
const ALCANCE_TXT: Record<Alcance, [string, string]> = {
  global: ["Todos mis bots", "Cualquier bot o plantilla la usa como {{global.NOMBRE}}. Se administra en Tools y MCP → Variables."],
  bot: ["Solo un bot", "Queda en las entradas de un bot: se aplica cuando le asignas la plantilla."],
  plantilla: ["Solo esta plantilla", "Queda para los bots que usen la plantilla que arma el agente."],
};

function el<K extends keyof HTMLElementTagNameMap>(d: Document, tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = d.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e;
}

export function renderPedir(doc: Document, pedido: PedidoVista, o: PedirOpts): HTMLElement & { terminar?(error?: string): void } {
  const box = el(doc, "div", "pedir");
  box.setAttribute("role", "group"); box.setAttribute("aria-label", "Datos que pide el agente");
  const head = el(doc, "h3", "pedir-h", "El agente necesita unos datos"); box.appendChild(head);
  if (pedido.motivo) box.appendChild(el(doc, "p", "pedir-motivo", pedido.motivo));
  if (o.estado && o.estado !== "pendiente") {
    box.classList.add("hecho");
    box.appendChild(el(doc, "p", "pedir-estado", o.estado === "guardado" ? "Datos guardados." : "Dijiste «ahora no»."));
    if (o.resumen) box.appendChild(el(doc, "pre", "pedir-resumen", o.resumen));
    return box;
  }
  const form = el(doc, "form", "pedir-form"); form.setAttribute("autocomplete", "off"); form.noValidate = true;
  const inputs = new Map<string, HTMLInputElement | HTMLSelectElement>(), alcances = new Map<string, HTMLSelectElement>(), sitios = new Map<string, HTMLInputElement>();
  const err = el(doc, "div", "pedir-err"); err.setAttribute("role", "alert"); err.hidden = true;
  const uid = Math.random().toString(36).slice(2, 7);
  for (const c of pedido.campos) {
    const fid = `pf-${uid}-${c.nombre}`, row = el(doc, "div", "pedir-row");
    const lab = el(doc, "label", "pedir-lab", c.etiqueta + (c.obligatorio ? "" : " (opcional)")); lab.htmlFor = fid;
    const code = el(doc, "code", "pedir-nombre", c.secreto ? c.nombre + " · secreto" : c.nombre); lab.appendChild(doc.createTextNode(" ")); lab.appendChild(code);
    row.appendChild(lab);
    let inp: HTMLInputElement | HTMLSelectElement;
    if (c.tipo === "lista" || c.tipo === "si_no") {
      const s = el(doc, "select"); s.id = fid;
      const opts: Array<[string, string]> = c.tipo === "si_no" ? [["si", "Sí"], ["no", "No"]] : (c.opciones ?? []).map(x => [x, x] as [string, string]);
      s.appendChild(Object.assign(el(doc, "option", undefined, "Elige…"), { value: "" }));
      for (const [v, t] of opts) s.appendChild(Object.assign(el(doc, "option", undefined, t), { value: v }));
      inp = s;
    } else {
      const i = el(doc, "input"); i.id = fid; i.spellcheck = false;
      i.type = c.secreto ? "password" : c.tipo === "url" ? "url" : "text"; if (c.tipo === "numero") i.inputMode = "decimal";
      i.autocomplete = c.secreto ? "new-password" : "off"; i.name = `pradera-${c.nombre}`;
      if (c.ejemplo) i.placeholder = c.ejemplo;
      if (c.secreto) { i.setAttribute("data-lpignore", "true"); i.setAttribute("data-1p-ignore", "true"); }
      inp = i;
    }
    inp.setAttribute("aria-required", c.obligatorio ? "true" : "false");
    const line = el(doc, "div", "pedir-line"); line.appendChild(inp);
    if (c.secreto && inp instanceof HTMLInputElement) {
      const ver = el(doc, "button", "btn sm pedir-ver", "Mostrar"); ver.type = "button"; ver.title = "Mantén pulsado para ver lo que escribiste"; ver.setAttribute("aria-label", `Mantén pulsado para ver ${c.etiqueta}`);
      const show = () => { inp.type = "text"; }, hide = () => { inp.type = "password"; };
      ver.addEventListener("pointerdown", show); for (const ev of ["pointerup", "pointerleave", "pointercancel", "blur"] as const) ver.addEventListener(ev, hide);
      ver.addEventListener("keydown", e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); show(); } }); ver.addEventListener("keyup", hide);
      line.appendChild(ver);
    }
    row.appendChild(line);
    inputs.set(c.nombre, inp);
    // alcance
    const sc = el(doc, "select", "pedir-alc"); sc.setAttribute("aria-label", `Dónde se guarda ${c.etiqueta}`);
    const lista: Alcance[] = ["global", "bot", "plantilla"];
    for (const a of lista) sc.appendChild(Object.assign(el(doc, "option", undefined, ALCANCE_TXT[a][0]), { value: a, selected: a === c.alcance }));
    const expl = el(doc, "small", "pedir-expl", ALCANCE_TXT[c.alcance][1]);
    sc.addEventListener("change", () => { expl.textContent = ALCANCE_TXT[sc.value as Alcance][1]; });
    alcances.set(c.nombre, sc);
    const meta = el(doc, "div", "pedir-meta"); meta.appendChild(sc); meta.appendChild(expl); row.appendChild(meta);
    if (c.secreto) {
      const si = el(doc, "input", "pedir-sitio"); si.type = "text"; si.spellcheck = false; si.autocomplete = "off"; si.placeholder = "sitio donde vale, p. ej. example.com"; si.value = c.sitio ?? ""; si.setAttribute("aria-label", `Sitio donde vale ${c.etiqueta}`);
      sitios.set(c.nombre, si);
      row.appendChild(si);
      row.appendChild(el(doc, "small", "pedir-expl", "Recomendado: con el sitio puesto, la clave solo se entrega a tarjetas que van a ese dominio; si un bot intenta usarla en otro, falla."));
    }
    form.appendChild(row);
  }
  form.appendChild(err);
  const acts = el(doc, "div", "acts pedir-acts");
  const ok = el(doc, "button", "btn pri", "Guardar"); ok.type = "submit";
  const no = el(doc, "button", "btn ghost", "Ahora no"); no.type = "button";
  acts.appendChild(ok); acts.appendChild(no);
  acts.appendChild(el(doc, "span", "hint pedir-pie", "Las claves se guardan cifradas en el IDE y no pasan por la IA ni por la conversación."));
  form.appendChild(acts); box.appendChild(form);
  form.addEventListener("submit", e => {
    e.preventDefault();
    const valores: Record<string, string> = {}, al: Record<string, Alcance> = {}, si: Record<string, string> = {};
    for (const c of pedido.campos) {
      const v = inputs.get(c.nombre)!.value;
      if (c.obligatorio && !v.trim()) { err.hidden = false; err.textContent = `Falta «${c.etiqueta}».`; inputs.get(c.nombre)!.focus(); return; }
      valores[c.nombre] = v; al[c.nombre] = alcances.get(c.nombre)!.value as Alcance;
      const s = sitios.get(c.nombre)?.value.trim(); if (s) si[c.nombre] = s;
    }
    err.hidden = true; ok.disabled = true; ok.setAttribute("aria-busy", "true"); ok.classList.add("cargando");
    const sp = el(doc, "span", "pcarga"); sp.setAttribute("aria-hidden", "true"); ok.insertBefore(sp, ok.firstChild);      // estado de carga (0.22.2): el mismo indicador del resto del panel
    o.onGuardar(valores, al, si);
    for (const i of inputs.values()) if (i instanceof HTMLInputElement) i.value = "";      // el valor ya salió: no queda en la página
  });
  no.addEventListener("click", () => { no.disabled = true; o.onOmitir(); });
  /** Si el guardado falló: el botón vuelve a su estado y el error queda a la vista en una línea (los valores ya no están: hay que escribirlos otra vez). */
  const terminar = (error?: string) => { ok.disabled = false; ok.removeAttribute("aria-busy"); ok.classList.remove("cargando"); ok.querySelector(".pcarga")?.remove(); no.disabled = false; if (error) { err.hidden = false; err.textContent = error; } };
  return Object.assign(box, { terminar });
}
/** Para el chat (script suelto): window.PraderaPedir.render(document, pedido, opciones). */
(globalThis as unknown as { PraderaPedir?: { render: typeof renderPedir } }).PraderaPedir = { render: renderPedir };
