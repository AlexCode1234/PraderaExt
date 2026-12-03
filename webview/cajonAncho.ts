/**
 * Ancho del cajón lateral (0.23.3): por defecto relativo al panel (`min(560px, 92vw)`), redimensionable arrastrando su borde izquierdo (o con el teclado),
 * recordado POR CAJÓN y con un botón «ancho completo / normal». Las funciones de cálculo son puras (se prueban sin navegador); `montarAncho` solo toca el DOM.
 * El cajón nunca se sale del panel: el ancho se limita al ancho de la ventana menos el margen.
 */
export const ANCHO_MIN = 320, MARGEN = 32, ANCHO_NORMAL_MAX = 560, PASO = 24, PASO_GRANDE = 96;
export interface AnchoCajon { w?: number; full?: boolean }
export type AnchosGuardados = Record<string, AnchoCajon>;

/** El tope real: lo que cabe en la ventana. */
export const anchoMaximo = (vw: number) => Math.max(240, Math.round(vw - MARGEN));
/** El mínimo útil: 320 px, o lo que quepa si la ventana es más angosta. */
export const anchoMinimo = (vw: number) => Math.min(ANCHO_MIN, anchoMaximo(vw));
/** El ancho por defecto: `min(560px, 92vw)`. */
export const anchoPorDefecto = (vw: number) => Math.min(ANCHO_NORMAL_MAX, Math.round(vw * 0.92));
/** Limita un ancho pedido a [mínimo, máximo]. */
export const limitar = (px: number, vw: number) => Math.round(Math.min(anchoMaximo(vw), Math.max(anchoMinimo(vw), Number.isFinite(px) ? px : anchoPorDefecto(vw))));
/** El ancho que se aplica hoy a un cajón con ese estado. */
export function anchoEfectivo(e: AnchoCajon | undefined, vw: number): number { return e?.full ? anchoMaximo(vw) : e?.w ? limitar(e.w, vw) : Math.min(anchoPorDefecto(vw), anchoMaximo(vw)); }
/** Lo guardado por una versión anterior (o roto) → solo lo que sirve: por cajón, `w` numérico y `full` booleano. */
export function leerAnchos(st: unknown): AnchosGuardados {
  const raw = st && typeof st === "object" ? (st as { anchoCajon?: unknown }).anchoCajon : undefined, out: AnchosGuardados = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const w = (v as AnchoCajon).w, full = (v as AnchoCajon).full, e: AnchoCajon = {};
    if (typeof w === "number" && Number.isFinite(w) && w >= 200 && w <= 4000) e.w = Math.round(w);
    if (full === true) e.full = true;
    if (Object.keys(e).length) out[k] = e;
  }
  return out;
}
/** El ancho tras una tecla sobre el borde (flechas, Mayús = salto grande, Inicio/Fin = mínimo/máximo); `undefined` si la tecla no cambia nada. La flecha izquierda ENSANCHA (el cajón está pegado a la derecha). */
export function anchoPorTecla(actual: number, tecla: string, mayus: boolean, vw: number): number | undefined {
  const p = mayus ? PASO_GRANDE : PASO;
  if (tecla === "ArrowLeft") return limitar(actual + p, vw);
  if (tecla === "ArrowRight") return limitar(actual - p, vw);
  if (tecla === "Home") return anchoMinimo(vw);
  if (tecla === "End") return anchoMaximo(vw);
  return undefined;
}

export interface OpcionesAncho {
  /** El elemento del cajón. */ drawer: HTMLElement;
  /** Qué cajón es («tpl», «tools», «vid»). */ cajon: string;
  /** Lee y guarda el estado del webview (por cajón). */ leer(): AnchosGuardados; guardar(a: AnchosGuardados): void;
}
/** Aplica el ancho del cajón y (re)monta el borde arrastrable y el botón «ancho completo / normal». Se llama después de cada redibujado del cajón. */
export function montarAncho(o: OpcionesAncho): void {
  const { drawer } = o, win = drawer.ownerDocument.defaultView!, vw = () => win.innerWidth;
  const estado = () => o.leer()[o.cajon], poner = (e: AnchoCajon | undefined) => { const a = o.leer(); if (e && (e.w || e.full)) a[o.cajon] = e; else delete a[o.cajon]; o.guardar(a); };
  const aplicar = (px: number) => { drawer.style.setProperty("--dw", px + "px"); grip.setAttribute("aria-valuenow", String(px)); grip.setAttribute("aria-valuemin", String(anchoMinimo(vw()))); grip.setAttribute("aria-valuemax", String(anchoMaximo(vw()))); grip.setAttribute("aria-valuetext", `${px} píxeles de ancho`); };
  drawer.querySelector(".dgrip")?.remove();
  const grip = drawer.ownerDocument.createElement("div");
  grip.className = "dgrip"; grip.tabIndex = 0; grip.setAttribute("role", "separator"); grip.setAttribute("aria-orientation", "vertical"); grip.setAttribute("aria-label", "Cambiar el ancho del cajón (arrastra, o usa las flechas izquierda y derecha)"); grip.title = "Arrastra para cambiar el ancho · doble clic: ancho normal";
  drawer.appendChild(grip);
  const actual = () => anchoEfectivo(estado(), vw());
  aplicar(actual());
  // arrastre con el puntero (ratón, lápiz o dedo)
  grip.addEventListener("pointerdown", e => {
    e.preventDefault(); grip.setPointerCapture(e.pointerId);
    const x0 = e.clientX, w0 = actual();
    const mover = (m: PointerEvent) => { const w = limitar(w0 + (x0 - m.clientX), vw()); aplicar(w); poner({ w }); botonTxt(); };
    const fin = () => { grip.removeEventListener("pointermove", mover); grip.removeEventListener("pointerup", fin); grip.removeEventListener("pointercancel", fin); };
    grip.addEventListener("pointermove", mover); grip.addEventListener("pointerup", fin); grip.addEventListener("pointercancel", fin);
  });
  grip.addEventListener("dblclick", () => { poner(undefined); aplicar(actual()); botonTxt(); });
  grip.addEventListener("keydown", e => { const w = anchoPorTecla(actual(), e.key, e.shiftKey, vw()); if (w === undefined) return; e.preventDefault(); aplicar(w); poner({ w }); botonTxt(); });
  // botón «ancho completo / normal» en la cabecera
  drawer.querySelector(".dhead [data-ancho]")?.remove();
  const cab = drawer.querySelector<HTMLElement>(".dhead"), cerrar = cab?.querySelector(".x") ?? null;
  const b = drawer.ownerDocument.createElement("button"); b.type = "button"; b.className = "btn sm"; b.dataset.ancho = "1";
  const botonTxt = () => { const full = !!estado()?.full; b.textContent = full ? "Ancho normal" : "Ancho completo"; b.setAttribute("aria-pressed", String(full)); b.title = full ? "Volver al ancho normal" : "Usar todo el ancho del panel"; };
  b.onclick = () => { const full = !estado()?.full; poner(full ? { ...estado(), full: true } : { w: estado()?.w }); aplicar(actual()); botonTxt(); };
  botonTxt();
  if (cab) { const agrupar = drawer.ownerDocument.createElement("span"); agrupar.className = "dhead-acc"; agrupar.append(b); if (cerrar) { cab.insertBefore(agrupar, cerrar); agrupar.append(cerrar); } else cab.append(agrupar); }
  win.addEventListener("resize", () => { if (drawer.isConnected) aplicar(actual()); }, { once: true });
}

// ---------------------------------------------------------------- 0.37.11: ancho de la ficha del bot (el panel flotante a la derecha de la pradera)
export const FICHA_MIN = 320, FICHA_MAX = 720, FICHA_NORMAL = 420;
/** Por defecto `min(420px, 92vw)`. */
export const fichaPorDefecto = (vw: number) => Math.min(FICHA_NORMAL, Math.round(vw * 0.92));
/** Entre 320 y 720 px, y nunca más de lo que cabe en la ventana (menos el margen). */
export const fichaLimitar = (px: number, vw: number) => { const max = Math.max(240, Math.min(FICHA_MAX, vw - MARGEN)), min = Math.min(FICHA_MIN, max); return Math.round(Math.min(max, Math.max(min, Number.isFinite(px) ? px : fichaPorDefecto(vw)))); };
/** Lo guardado por una versión anterior (o roto) → un número válido o nada. */
export function leerAnchoFicha(st: unknown): number | undefined { const w = st && typeof st === "object" ? (st as { anchoFicha?: unknown }).anchoFicha : undefined; return typeof w === "number" && Number.isFinite(w) && w >= 200 && w <= 4000 ? Math.round(w) : undefined; }
export const fichaEfectivo = (w: number | undefined, vw: number) => (w ? fichaLimitar(w, vw) : Math.min(fichaPorDefecto(vw), Math.max(240, vw - MARGEN)));
/** Ancho de la ficha del bot: borde izquierdo arrastrable (o con flechas), recordado en el estado del webview. El borde vive FUERA de la ficha (esta se desplaza) y sigue su posición. Una sola vez al iniciar. */
export function montarAnchoFicha(panel: HTMLElement, o: { leer(): number | undefined; guardar(w: number | undefined): void }): void {
  const doc = panel.ownerDocument, win = doc.defaultView!, vw = () => win.innerWidth;
  const grip = doc.createElement("div");
  grip.className = "pgrip"; grip.tabIndex = 0; grip.setAttribute("role", "separator"); grip.setAttribute("aria-orientation", "vertical"); grip.setAttribute("aria-label", "Cambiar el ancho de la ficha del bot (arrastra, o usa las flechas izquierda y derecha)"); grip.title = "Arrastra para cambiar el ancho · doble clic: ancho normal";
  doc.body.appendChild(grip);
  const actual = () => fichaEfectivo(o.leer(), vw());
  const sitiar = () => { const r = panel.getBoundingClientRect(), angosto = win.matchMedia?.("(max-width:760px)").matches; grip.hidden = panel.hidden || !!angosto || r.width === 0; if (grip.hidden) return; grip.style.left = Math.round(r.left - 5) + "px"; grip.style.top = Math.round(r.top) + "px"; grip.style.height = Math.round(r.height) + "px"; };
  const aplicar = (px: number) => { panel.style.setProperty("--pw", px + "px"); grip.setAttribute("aria-valuenow", String(px)); grip.setAttribute("aria-valuemin", String(fichaLimitar(0, vw()))); grip.setAttribute("aria-valuemax", String(fichaLimitar(99999, vw()))); grip.setAttribute("aria-valuetext", `${px} píxeles de ancho`); sitiar(); };
  aplicar(actual());
  grip.addEventListener("pointerdown", e => {
    e.preventDefault(); grip.setPointerCapture(e.pointerId);
    const x0 = e.clientX, w0 = actual();
    const mover = (m: PointerEvent) => { const w = fichaLimitar(w0 + (x0 - m.clientX), vw()); aplicar(w); o.guardar(w); };
    const fin = () => { grip.removeEventListener("pointermove", mover); grip.removeEventListener("pointerup", fin); grip.removeEventListener("pointercancel", fin); };
    grip.addEventListener("pointermove", mover); grip.addEventListener("pointerup", fin); grip.addEventListener("pointercancel", fin);
  });
  grip.addEventListener("dblclick", () => { o.guardar(undefined); aplicar(actual()); });
  grip.addEventListener("keydown", e => { const p = e.shiftKey ? PASO_GRANDE : PASO, w = e.key === "ArrowLeft" ? actual() + p : e.key === "ArrowRight" ? actual() - p : e.key === "Home" ? FICHA_MIN : e.key === "End" ? FICHA_MAX : undefined; if (w === undefined) return; e.preventDefault(); const f = fichaLimitar(w, vw()); aplicar(f); o.guardar(f); });
  new MutationObserver(sitiar).observe(panel, { attributes: true, attributeFilter: ["hidden", "style", "class"] });
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(sitiar).observe(panel);
  win.addEventListener("resize", () => aplicar(actual()));
}
