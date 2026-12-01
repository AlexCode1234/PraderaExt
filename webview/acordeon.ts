/**
 * ACORDEÓN común (0.23.1): el mismo componente para los cajones («Tools y MCP» y «Plantillas»).
 *  - Cada sección es un encabezado-botón (`aria-expanded`, `aria-controls`) con flecha, contador y un resumen de estado de una línea cuando está plegada; el contenido es una región
 *    (`role="region"`, `aria-labelledby`) que se pliega con una animación de altura corta (se apaga con `prefers-reduced-motion`; plegada queda `inert`: nada de su interior toma el foco).
 *  - Cada tarjeta (`<details>`) se pliega a su fila compacta; un clic en un botón de la fila NO la pliega (solo el clic en la fila, Enter o Espacio).
 *  - El estado (por id de sección y de tarjeta) vive en el `store` (en el panel: `vscode.setState`), así que sobrevive a cada redibujado y a recargar la página.
 *  - `conservar()` guarda el foco, la selección y lo escrito en campos antes de redibujar un cajón y lo devuelve después: un cajón que se vuelve a pintar no borra lo que la persona escribe.
 * Sin dependencias del IDE: solo DOM. Las pruebas lo cargan en Chrome sin cabeza.
 */
export interface AccEstado { s: Record<string, boolean>; t: Record<string, boolean> }
export interface AccStore { leer(): AccEstado; guardar(e: AccEstado): void }
export interface SeccionInfo { n: number; resumen: string; atencion?: boolean }

/** Un identificador estable a partir del título: «Conexiones de IA» → «conexiones-de-ia». */
export const slug = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** Del estado guardado por una versión anterior (o roto) solo se aprovechan los pares id → booleano; todo lo demás se descarta sin romper nada. */
function soloBooleanos(v: unknown): Record<string, boolean> {
  const o: Record<string, boolean> = {};
  if (v && typeof v === "object" && !Array.isArray(v)) for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (typeof x === "boolean") o[k] = x;
  return o;
}
/** El estado guardado en `vscode.getState()` bajo la clave `acordeon` (sin tocar lo demás que haya ahí). */
export function storeVscode(api: { getState?(): unknown; setState?(s: unknown): void }, ns = "acordeon"): AccStore {
  let mem: AccEstado | undefined;
  return {
    leer() {
      if (mem) return mem;
      let e: AccEstado | undefined;
      try { const st = api.getState?.() as Record<string, AccEstado> | undefined; e = st && typeof st === "object" ? st[ns] : undefined; } catch { /* sin estado */ }
      mem = { s: soloBooleanos(e?.s), t: soloBooleanos(e?.t) }; return mem;
    },
    guardar(e) { mem = e; try { const st = api.getState?.(); api.setState?.({ ...(st && typeof st === "object" && !Array.isArray(st) ? st : {}), [ns]: e }); } catch { /* el estado es una comodidad */ } },
  };
}

const attrSel = (n: string, v: string) => `[${n}="${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"]`;
/** Cómo volver a encontrar un elemento después de redibujar: su id o su primer atributo data-*. */
function firma(el: Element): string {
  if (el.id) return attrSel("id", el.id);
  for (const a of Array.from(el.attributes)) if (a.name.startsWith("data-")) return el.tagName.toLowerCase() + attrSel(a.name, a.value);
  return "";
}
const indiceEn = (root: ParentNode, sel: string, el: Element) => Array.from(root.querySelectorAll(sel)).indexOf(el);

/** Guarda foco, selección y lo escrito (solo lo que la persona cambió respecto del valor dibujado); devuelve la función que lo repone tras redibujar. */
export function conservar(root: HTMLElement): () => void {
  const doc = root.ownerDocument, act = doc.activeElement as HTMLInputElement | null;
  const ediciones: Array<{ sel: string; i: number; valor?: string; marcado?: boolean }> = [];
  root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input,textarea").forEach(el => {
    const sel = firma(el); if (!sel) return;
    const t = (el as HTMLInputElement).type;
    if (t === "checkbox" || t === "radio") { if ((el as HTMLInputElement).checked !== (el as HTMLInputElement).defaultChecked) ediciones.push({ sel, i: indiceEn(root, sel, el), marcado: (el as HTMLInputElement).checked }); }
    else if (el.value !== el.defaultValue) ediciones.push({ sel, i: indiceEn(root, sel, el), valor: el.value });
  });
  const foco = act && root.contains(act) && firma(act) ? { sel: firma(act), i: indiceEn(root, firma(act), act), a: act.selectionStart, b: act.selectionEnd } : null;
  return () => {
    for (const e of ediciones) { const el = root.querySelectorAll<HTMLInputElement>(e.sel)[e.i]; if (!el) continue; if (e.marcado !== undefined) el.checked = e.marcado; else el.value = e.valor ?? ""; }
    if (foco) { const el = root.querySelectorAll<HTMLInputElement>(foco.sel)[foco.i]; if (el && doc.activeElement !== el) { el.focus({ preventScroll: true }); try { if (foco.a !== null && foco.b !== null) el.setSelectionRange(foco.a, foco.b); } catch { /* no es un campo de texto */ } } }
  };
}

const flecha = `<span class="acc-arrow" aria-hidden="true"></span>`;
const escHtml = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** Pliega o despliega una sección ya armada. */
function poner(sec: HTMLElement, abierta: boolean) {
  const b = sec.querySelector<HTMLElement>(".acc-b")!, r = sec.querySelector<HTMLElement>(".acc-r")!;
  sec.dataset.open = abierta ? "1" : "0"; b.setAttribute("aria-expanded", String(abierta));
  if (abierta) r.removeAttribute("inert"); else r.setAttribute("inert", "");
}

/**
 * Arma las secciones de un cuerpo de cajón: cada `<h4>` hijo directo pasa a ser el encabezado-botón y lo que le sigue hasta el siguiente `<h4>` queda en su región.
 * Los nodos se MUEVEN (no se copian): los eventos ya conectados siguen funcionando. `info` se busca por el slug del título.
 */
export function aplicarAcordeon(body: HTMLElement, info: Record<string, SeccionInfo>, store: AccStore, o: { forzar?: boolean } = {}): void {
  const doc = body.ownerDocument, est = store.leer();
  const hs = Array.from(body.children).filter(c => c.tagName === "H4") as HTMLElement[];
  const secs: HTMLElement[] = [];
  hs.forEach((h, k) => {
    const titulo = (h.textContent ?? "").trim(), id = slug(titulo), inf = info[id] ?? { n: 0, resumen: "" };
    const nodos: Element[] = []; for (let n = h.nextElementSibling; n && n.tagName !== "H4"; n = n.nextElementSibling) nodos.push(n);
    const sec = doc.createElement("section"); sec.className = "acc"; sec.dataset.acc = id;
    const abierta = o.forzar ? true : est.s[id] ?? (!!inf.atencion || k === 0);
    sec.innerHTML = `<h4 class="acc-h"><button type="button" class="acc-b" id="acc-b-${id}" aria-expanded="${abierta}" aria-controls="acc-r-${id}">${flecha}<span class="acc-t">${escHtml(titulo)}</span>${inf.n ? `<span class="acc-n" aria-label="${inf.n} elementos">${inf.n}</span>` : ""}${inf.atencion ? `<span class="acc-warn" role="img" aria-label="Requiere atención" title="Requiere atención"></span>` : ""}<span class="acc-s">${escHtml(inf.resumen)}</span></button></h4><div class="acc-r" id="acc-r-${id}" role="region" aria-labelledby="acc-b-${id}"><div class="acc-in"></div></div>`;
    const dentro = sec.querySelector(".acc-in")!; for (const n of nodos) dentro.appendChild(n);
    h.replaceWith(sec); secs.push(sec); poner(sec, abierta);
    sec.querySelector<HTMLElement>(".acc-b")!.onclick = () => { const e = store.leer(), ahora = sec.dataset.open !== "1"; if (!o.forzar) { e.s[id] = ahora; store.guardar(e); } poner(sec, ahora); };
  });
  if (secs.length) {
    const barra = doc.createElement("div"); barra.className = "acc-tools"; barra.setAttribute("role", "group"); barra.setAttribute("aria-label", "Secciones");
    barra.innerHTML = `<button type="button" class="btn sm" data-acc-todo="0">Plegar todo</button><button type="button" class="btn sm" data-acc-todo="1">Desplegar todo</button>`;
    body.insertBefore(barra, secs[0]);
    barra.querySelectorAll<HTMLElement>("[data-acc-todo]").forEach(b => (b.onclick = () => { const v = b.dataset.accTodo === "1", e = store.leer(); for (const s of secs) { e.s[s.dataset.acc!] = v; poner(s, v); } if (!o.forzar) store.guardar(e); else body.querySelectorAll<HTMLDetailsElement>("details.subcat").forEach(d => (d.open = v)); }));
  }
  // ---- tarjetas (<details>): estado recordado, aria-expanded y «los botones de la fila no pliegan»
  body.querySelectorAll<HTMLDetailsElement>("details").forEach(d => {
    const sum = d.querySelector(":scope > summary"); if (!sum) return;
    const sec = d.closest<HTMLElement>("section.acc")?.dataset.acc ?? "", base = d.dataset.conn ?? d.dataset.id ?? d.dataset.sub ?? slug((sum.querySelector("b")?.textContent ?? sum.textContent ?? "").slice(0, 60)), key = `${sec}/${base}`;
    d.dataset.accKey = key;
    const guardado = est.t[key]; if (o.forzar && d.classList.contains("subcat")) d.open = true; else if (guardado !== undefined) d.open = guardado;
    sum.setAttribute("aria-expanded", String(d.open));
    d.addEventListener("toggle", () => { if (!(o.forzar && d.classList.contains("subcat"))) { const e = store.leer(); e.t[key] = d.open; store.guardar(e); } sum.setAttribute("aria-expanded", String(d.open)); });
  });
  body.addEventListener("click", e => {
    const t = e.target as HTMLElement, sum = t.closest("summary");
    if (sum && body.contains(sum) && t.closest("button,a,select")) e.preventDefault();
  });
}
