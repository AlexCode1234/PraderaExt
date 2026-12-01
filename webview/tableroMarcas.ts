/**
 * Tablero por marca (HU-5): una fila por marca con su gasto, corridas, publicaciones por estado y quién gasta más; al abrirla, sus bots.
 * Los números llegan calculados del host (`resumenPorMarca`, src/tableroMarcas.ts): aquí solo se pintan. HTML = función pura (se prueba sin navegador);
 * todo valor se escapa con `esc`. Moneda con `fmtCost` del inspector. El detalle de cada bot es el dashboard que ya existe (botón «Dashboard»).
 */
import type { EstadoPublicacion } from "../src/publicaciones";
import type { FilaBot, FilaMarca, TableroMarcas } from "../src/tableroMarcas";
import { esc, fmtCost } from "./inspector";

const ESTADOS: Record<EstadoPublicacion, string> = {
  pendiente: "por revisar", aprobada: "aprobada", publicando: "publicando", publicada: "publicada", preparada: "preparada", incompleta: "incompleta",
  rechazada: "rechazada", error: "con error", ajustes: "con ajustes", corregida: "corregida", "sin-conexion": "sin conexión",
};
const cuenta = (x: number, uno: string, varios: string) => `${x.toLocaleString("es-CL")} ${x === 1 ? uno : varios}`;
/** «3 publicada · 1 por revisar»; sin piezas, «sin publicaciones». */
export function textoPublicaciones(p: FilaMarca["publicacionesPorEstado"]): string {
  const partes = (Object.keys(ESTADOS) as EstadoPublicacion[]).filter(e => (p[e] ?? 0) > 0).map(e => `${(p[e] ?? 0).toLocaleString("es-CL")} ${ESTADOS[e]}`);
  return partes.length ? partes.join(" · ") : "sin publicaciones";
}
const gasto = (usd: number, sinCosto: number) => fmtCost(usd) + (sinCosto ? ` (+${sinCosto} sin costo informado)` : "");

function botHtml(b: FilaBot): string {
  return `<tr><th scope="row">${esc(b.nombre)}</th><td class="rv-num">${esc(fmtCost(b.gasto))}${b.gastoChat ? `<small> · chat ${esc(fmtCost(b.gastoChat))}</small>` : ""}</td><td class="rv-num">${b.corridas}</td>
    <td><button type="button" class="btn sm" data-tm-bot="${esc(b.id)}" aria-label="Abrir el dashboard de ${esc(b.nombre)}">Dashboard</button></td></tr>`;
}
function marcaHtml(f: FilaMarca, abierta: boolean): string {
  const modelo = f.modeloQueMasGasta ? `${f.modeloQueMasGasta.connection}${f.modeloQueMasGasta.model ? " · " + f.modeloQueMasGasta.model : ""}` : "—";
  return `<details class="tm-marca" data-tm-marca="${esc(f.marcaId)}" ${abierta ? "open" : ""}>
    <summary><b class="tm-nombre">${esc(f.nombre)}</b><span class="tm-gasto rv-num">${esc(gasto(f.gasto, f.sinCosto))}</span>
      <span class="tm-dato"><small>Corridas</small>${f.corridas}</span><span class="tm-dato"><small>Publicaciones</small>${esc(textoPublicaciones(f.publicacionesPorEstado))}</span>
      <span class="tm-dato"><small>Modelo que más gasta</small>${esc(modelo)}</span><span class="tm-dato"><small>Bot que más gasta</small>${esc(f.botQueMasGasta?.nombre ?? "—")}</span></summary>
    ${f.bots.length ? `<div class="insp-tblwrap"><table class="insp-tbl data"><caption class="sr-only">Bots de ${esc(f.nombre)}</caption><thead><tr><th scope="col">Bot</th><th scope="col">Gasto</th><th scope="col">Corridas</th><th scope="col"><span class="sr-only">Detalle</span></th></tr></thead>
      <tbody>${f.bots.map(botHtml).join("")}</tbody></table></div>` : `<p class="insp-none">Esta marca aún no tiene bots.</p>`}</details>`;
}
/** `rotulo` dice qué cuenta el tablero («Pradera «X»» o «Todas las praderas»): el total de una pradera no se confunde con el global. */
export function tableroHtml(t: TableroMarcas | undefined, abiertas: ReadonlySet<string> = new Set(), rotulo = ""): string {
  if (!t) return `<p class="insp-none" role="status">Calculando el tablero…</p>`;
  if (!t.filas.length) return `<p class="insp-none" role="status">Aún no hay marcas ni bots. Crea una marca en la pestaña «Marcas» y asígnala a un bot: aquí verás cuánto gasta y produce cada cliente.</p>`;
  return `${rotulo ? `<p class="tm-rotulo" role="status"><b>${esc(rotulo)}</b></p>` : ""}<div class="rv-kpis"><div class="insp-kv"><span>Gasto total</span><b>${esc(gasto(t.total.gasto, t.total.sinCosto))}</b></div>
    <div class="insp-kv"><span>Corridas</span><b>${t.total.corridas.toLocaleString("es-CL")}</b></div>
    <div class="insp-kv"><span>Publicaciones</span><b>${t.total.publicaciones.toLocaleString("es-CL")}</b></div>
    <div class="insp-kv"><span>Marcas · bots</span><b>${cuenta(t.filas.length, "marca", "marcas")} · ${cuenta(t.total.bots, "bot", "bots")}</b></div></div>
    <p class="help">Ordenadas por gasto. Cuenta las ejecuciones guardadas de cada bot y su chat visual; un costo que el proveedor no informó no se suma como cero.</p>
    <div class="tm-lista">${t.filas.map(f => marcaHtml(f, abiertas.has(f.marcaId))).join("")}</div>`;
}

/**
 * Pestaña «Gasto» de la pantalla Marcas: guarda el último tablero recibido y qué marcas dejó abiertas la persona; `pintar` lo dibuja en el contenedor que le den
 * (la pantalla se repinta entera, así que el estado vive aquí) y `pedir` le pide al host que lo recalcule.
 */
export function montarTablero(opts: { pedir(): void; abrirBot(id: string): void; /** Texto de alcance del tablero que se pinta. */ rotulo?(): string }) {
  let tablero: TableroMarcas | undefined;
  const abiertas = new Set<string>();
  return {
    pintar(body: HTMLElement) {
      body.innerHTML = tableroHtml(tablero, abiertas, opts.rotulo?.() ?? "");
      body.querySelectorAll<HTMLDetailsElement>("details[data-tm-marca]").forEach(d => d.ontoggle = () => { if (d.open) abiertas.add(d.dataset.tmMarca!); else abiertas.delete(d.dataset.tmMarca!); });
      body.querySelectorAll<HTMLButtonElement>("[data-tm-bot]").forEach(b => b.onclick = () => opts.abrirBot(b.dataset.tmBot!));
    },
    /** Al abrir la pestaña: borra lo anterior (se ve «Calculando…») y pide el cálculo fresco. */
    abrir() { tablero = undefined; opts.pedir(); },
    recibir(t: TableroMarcas) { tablero = t; },
  };
}
export type TableroMontado = ReturnType<typeof montarTablero>;
