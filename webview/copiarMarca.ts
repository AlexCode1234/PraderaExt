import type { Bot } from "../src/types";
import type { GrupoCuentas } from "../src/gruposCuentas";
import type { RedVideo } from "../src/publicaciones";
import { copiarBotAMarca } from "../src/copiarBot";

/** HU-4: acción «Copiar a otra marca» en la ficha del bot. Estado por bot: abierto y marca elegida (vive solo en el webview). */
const estado = new Map<string, { marca: string }>();
const escHtml = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** Marcas a las que se puede copiar: todas menos la actual. */
export const marcasDestino = (bot: Pick<Bot, "grupoCuentas">, grupos: readonly GrupoCuentas[]): GrupoCuentas[] => grupos.filter(g => g.id !== bot.grupoCuentas);

/** Resumen de lo que hará la copia (lo que se ve antes de confirmar). */
export function resumenCopia(bot: Bot, marca: GrupoCuentas, grupos: readonly GrupoCuentas[], redes: readonly RedVideo[]): string {
  const { apagadas, porConfigurar } = copiarBotAMarca(bot, marca.id, grupos, "previsualizacion", redes);
  return `Se copia el flujo de «${bot.name}» con su configuración y sus vistas a «${marca.nombre}». No se copia historial, gasto ni publicaciones.`
    + " La copia nace dormida (sin horario: no corre sola hasta que la actives) y con publicación en revisión: nada sale sin que lo apruebes."
    + (porConfigurar.length ? ` Por configurar con las cuentas de «${marca.nombre}»: ${porConfigurar.join(", ")}.` : "")
    + (apagadas.length ? ` Quedan apagados los canales ${apagadas.map(a => a.nombre).join(", ")} por falta de cuenta.` : " Todos los canales del flujo tienen cuenta en esa marca.");
}

export function copiarMarcaHtml(bot: Bot, grupos: readonly GrupoCuentas[], redes: readonly RedVideo[]): string {
  const abierto = estado.get(bot.id), otras = marcasDestino(bot, grupos);
  const boton = `<button type="button" class="btn" id="pCopiarMarca" aria-expanded="${!!abierto}" aria-controls="pCopiarMarcaCaja">Copiar a otra marca</button>`;
  if (!abierto) return `<div class="copiar-marca">${boton}<div id="pCopiarMarcaCaja" aria-live="polite"></div></div>`;
  if (!otras.length) return `<div class="copiar-marca">${boton}<div id="pCopiarMarcaCaja" aria-live="polite"><p class="ihelp">Aún no hay otra marca a la que copiar este bot. Crea una marca y vuelve.</p><button type="button" class="btn sm" id="pCopiarCrear">Crear una marca</button> <button type="button" class="btn sm" id="pCopiarCancelar">Cancelar</button></div></div>`;
  const marca = otras.find(g => g.id === abierto.marca);
  return `<div class="copiar-marca">${boton}<div id="pCopiarMarcaCaja" aria-live="polite">
    <label>Marca destino<select id="pCopiarDestino"><option value="">Elige una marca…</option>${otras.map(g => `<option value="${escHtml(g.id)}" ${marca?.id === g.id ? "selected" : ""}>${escHtml(g.nombre)}</option>`).join("")}</select></label>
    ${marca ? `<p class="ihelp" id="pCopiarResumen">${escHtml(resumenCopia(bot, marca, grupos, redes))}</p>` : ""}
    <div class="row"><button type="button" class="btn pri sm" id="pCopiarConfirmar" ${marca ? "" : "disabled"}>Copiar el bot</button> <button type="button" class="btn sm" id="pCopiarCancelar">Cancelar</button></div>
  </div></div>`;
}

/** Engancha los controles de copiarMarcaHtml. `redibujar` vuelve a pintar la ficha; `post` manda el mensaje al host. */
export function copiarMarcaWire(panel: ParentNode, bot: Bot, post: (m: { type: "bot:copiarMarca"; id: string; marca: string }) => void, redibujar: () => void, abrirMarcas: () => void): void {
  const on = (sel: string, f: () => void) => { const el = panel.querySelector<HTMLElement>(sel); if (el) el.onclick = f; };
  on("#pCopiarMarca", () => { if (estado.has(bot.id)) estado.delete(bot.id); else estado.set(bot.id, { marca: "" }); redibujar(); panel.querySelector<HTMLElement>(estado.has(bot.id) ? "#pCopiarDestino, #pCopiarCancelar" : "#pCopiarMarca")?.focus(); });
  on("#pCopiarCancelar", () => { estado.delete(bot.id); redibujar(); panel.querySelector<HTMLElement>("#pCopiarMarca")?.focus(); });
  on("#pCopiarCrear", abrirMarcas);
  const sel = panel.querySelector<HTMLSelectElement>("#pCopiarDestino");
  if (sel) sel.onchange = () => { estado.set(bot.id, { marca: sel.value }); redibujar(); panel.querySelector<HTMLElement>("#pCopiarDestino")?.focus(); };
  on("#pCopiarConfirmar", () => { const e = estado.get(bot.id); if (!e?.marca) return; post({ type: "bot:copiarMarca", id: bot.id, marca: e.marca }); estado.delete(bot.id); redibujar(); });
}

/** Texto del aviso al terminar la copia. */
export const avisoCopiado = (nombre: string, apagadas: ReadonlyArray<{ nombre: string }>, porConfigurar: readonly string[] = []): string =>
  `Copia creada: «${nombre}». Está dormida y publica en revisión: configúrala y actívala cuando quieras.`
  + (porConfigurar.length ? ` Por configurar: ${porConfigurar.join(", ")}.` : "")
  + (apagadas.length ? ` Quedaron apagados por falta de cuenta: ${apagadas.map(a => a.nombre).join(", ")}.` : "");
