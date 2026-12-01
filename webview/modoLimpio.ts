/**
 * Modo limpio: oculta los menús y deja solo el mundo 3D con un indicador compacto por bot (nombre, estado y fase).
 * Todo lo de aquí es puro (entrada -> salida): los datos son los mismos que alimentan la lista «Bots» (`statusOf` de main.ts), no otra fuente.
 */
export type EstadoLimpio = "trabajando" | "bien" | "fallo" | "dormido" | "espera" | "atencion" | "libre";
export interface EntradaLimpio {
  id: string;
  name: string;
  /** Lo que devuelve `statusOf`: texto visible y clase (run = trabajando, wait = espera, sleep = dormido, err = falla o falta algo). */
  st: { text: string; cls: string };
  /** ¿La última corrida terminó bien? `undefined` = nunca corrió. */
  ultimaOk?: boolean;
}
export interface ItemLimpio { id: string; nombre: string; estado: EstadoLimpio; etiqueta: string; /** paso actual si corre («2/5 · Guion») */ fase: string }

export const ETIQUETA_ESTADO: Record<EstadoLimpio, string> = {
  trabajando: "Trabajando", bien: "Terminó bien", fallo: "Falló", dormido: "Dormido", espera: "Esperándote", atencion: "Falta configurar", libre: "Libre",
};
const ORDEN: EstadoLimpio[] = ["trabajando", "fallo", "atencion", "espera", "bien", "libre", "dormido"];

/** Estado y fase de un bot a partir de su `statusOf`. La fase solo existe mientras corre: «Trabajando 2/5 · Guion» -> «2/5 · Guion». */
export function itemLimpio(e: EntradaLimpio): ItemLimpio {
  const { cls, text } = e.st;
  let estado: EstadoLimpio;
  if (cls === "run") estado = "trabajando";
  else if (cls === "sleep") estado = "dormido";
  else if (cls === "wait") estado = "espera";
  else if (cls === "err") estado = /^Fall/.test(text) ? "fallo" : "atencion";
  else estado = e.ultimaOk === true ? "bien" : "libre";
  const fase = estado === "trabajando" ? text.replace(/^Trabajando ?/, "").trim() : "";
  return { id: e.id, nombre: e.name, estado, etiqueta: ETIQUETA_ESTADO[estado], fase };
}

/** Los indicadores ordenados por lo que importa (trabajando primero) y una frase corta para el lector de pantalla. */
export function indicadorBots(entradas: readonly EntradaLimpio[]): { items: ItemLimpio[]; resumen: string } {
  const items = entradas.map(itemLimpio).sort((a, b) => ORDEN.indexOf(a.estado) - ORDEN.indexOf(b.estado) || a.nombre.localeCompare(b.nombre));
  const n = (e: EstadoLimpio) => items.filter(i => i.estado === e).length;
  const partes = [n("trabajando") && `${n("trabajando")} trabajando`, n("fallo") && `${n("fallo")} con falla`, n("espera") && `${n("espera")} esperándote`].filter(Boolean);
  return { items, resumen: items.length ? `${items.length} ${items.length === 1 ? "bot" : "bots"}${partes.length ? " · " + partes.join(" · ") : ""}` : "Sin bots" };
}

/** HTML del indicador; `esc` escapa todo valor. Sin bots, nada. */
export function indicadorHtml(entradas: readonly EntradaLimpio[], esc: (s: unknown) => string): string {
  const { items, resumen } = indicadorBots(entradas);
  if (!items.length) return "";
  return `<li class="lb-resumen">${esc(resumen)}</li>` + items.map(i =>
    `<li class="lb ${i.estado}" data-id="${esc(i.id)}"><i class="dot" aria-hidden="true"></i><b>${esc(i.nombre)}</b><span>${esc(i.etiqueta)}${i.fase ? " · " + esc(i.fase) : ""}</span></li>`).join("");
}

/** Atajo H: solo sin modificadores y sin estar escribiendo en un campo. */
export function esAtajoLimpio(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; repeat?: boolean; target?: unknown }): boolean {
  if (e.key.toLowerCase() !== "h" || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return false;
  const t = e.target as { tagName?: string; isContentEditable?: boolean } | null | undefined;
  if (t?.isContentEditable) return false;
  return !/^(INPUT|TEXTAREA|SELECT)$/i.test(t?.tagName ?? "");
}

/** Lee la preferencia del estado del webview (`vscode.getState()`); cualquier otra forma = desactivado. */
export const limpioGuardado = (st: unknown): boolean => !!st && typeof st === "object" && !Array.isArray(st) && (st as { limpio?: unknown }).limpio === true;
