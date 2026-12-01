/**
 * Tablero por marca (HU-5): cuánto gasta y qué produce cada marca (grupo de cuentas = cliente de la agencia).
 * Función PURA: no suma nada por su cuenta. Cada bot sale de `runTotals` / `perfDashboard` (webview/inspector.ts, la única suma de gasto)
 * más el gasto del «Chat visual» (`Store.gastoChat`); la marca solo agrega lo que ya calculó cada bot.
 * El gasto cuenta lo que el proveedor informó: una llamada sin costo informado NO suma cero inventado, se avisa aparte (`sinCosto`).
 */
import type { Bot, LlmPorModelo, LlmTotal, RunRecord } from "./types";
import type { GrupoCuentas } from "./gruposCuentas";
import type { EstadoPublicacion, PublicacionVista } from "./publicaciones";
import { mergeModelos, perfDashboard, runTotals } from "../webview/inspector";

/** Id de la fila que junta los bots sin marca o con una marca que ya no existe. */
export const SIN_MARCA_ID = "__sin-marca__";
export const SIN_MARCA_NOMBRE = "Sin marca";

export interface FilaBot { id: string; nombre: string; gasto: number; gastoChat: number; corridas: number; sinCosto: number }
export interface ModeloGasto { key: string; connection: string; model?: string; costUsd: number }
export interface FilaMarca {
  marcaId: string; nombre: string;
  /** USD informados: corridas + chat visual de todos sus bots. Nunca NaN ni undefined. */
  gasto: number;
  /** Llamadas a la IA sin costo informado (no cuentan como gratis). */
  sinCosto: number;
  corridas: number;
  publicacionesPorEstado: Partial<Record<EstadoPublicacion, number>>;
  modeloQueMasGasta?: ModeloGasto;
  botQueMasGasta?: { id: string; nombre: string; gasto: number };
  bots: FilaBot[];
}
export interface TableroMarcas { filas: FilaMarca[]; total: { gasto: number; sinCosto: number; corridas: number; publicaciones: number; bots: number } }

const num = (n: number | undefined): number => (typeof n === "number" && Number.isFinite(n) ? n : 0);
const porNombre = (a: string, b: string) => a.localeCompare(b, "es") || (a < b ? -1 : a > b ? 1 : 0);

/** El que más gasta: mayor gasto > 0; en empate, el nombre (y luego el id) más bajo: el mismo resultado sin importar el orden de entrada. */
export function botQueMasGasta(bots: readonly FilaBot[]): FilaMarca["botQueMasGasta"] {
  const top = [...bots].filter(b => b.gasto > 0).sort((a, b) => b.gasto - a.gasto || porNombre(a.nombre, b.nombre) || porNombre(a.id, b.id))[0];
  return top ? { id: top.id, nombre: top.nombre, gasto: top.gasto } : undefined;
}
/** Modelo con más costo informado; en empate, más llamadas y luego la clave más baja. */
export function modeloQueMasGasta(modelos: Iterable<LlmPorModelo>): ModeloGasto | undefined {
  const top = [...modelos].filter(m => num(m.costUsd) > 0)
    .sort((a, b) => num(b.costUsd) - num(a.costUsd) || b.llamadas - a.llamadas || porNombre(`${a.connection}|${a.model ?? ""}`, `${b.connection}|${b.model ?? ""}`))[0];
  return top ? { key: `${top.connection}|${top.model ?? ""}`, connection: top.connectionName || top.connection, ...(top.model ? { model: top.model } : {}), costUsd: num(top.costUsd) } : undefined;
}

/** Marca en la que cuenta una corrida: la que tenía el bot al correr (`marcaId`; "" = sin marca). Sin dato (corrida vieja) o marca que ya no existe: la actual del bot. */
export function marcaDeCorrida(r: Pick<RunRecord, "marcaId">, actual: string, marcas: ReadonlyMap<string, string>): string {
  if (r.marcaId === undefined) return actual;
  if (r.marcaId === "") return SIN_MARCA_ID;
  return marcas.has(r.marcaId) ? r.marcaId : SIN_MARCA_ID;
}

export function resumenPorMarca(
  bots: readonly Bot[], grupos: readonly GrupoCuentas[],
  runsPorBot: Readonly<Record<string, RunRecord[]>>, chatPorBot: Readonly<Record<string, LlmTotal | undefined>>,
  publicaciones: readonly PublicacionVista[],
): TableroMarcas {
  const nombres = new Map(grupos.map(g => [g.id, g.nombre] as const));
  const marcaDe = (b: Bot) => (b.grupoCuentas && nombres.has(b.grupoCuentas) ? b.grupoCuentas : SIN_MARCA_ID);
  const acc = new Map<string, { fila: FilaMarca; modelos: Map<string, LlmPorModelo> }>();
  const abrir = (id: string, nombre: string) => acc.get(id) ?? acc.set(id, { fila: { marcaId: id, nombre, gasto: 0, sinCosto: 0, corridas: 0, publicacionesPorEstado: {}, bots: [] }, modelos: new Map() }).get(id)!;
  for (const g of grupos) abrir(g.id, g.nombre);                                    // una marca sin bots también se ve, en cero
  const marcaDeBot = new Map<string, string>();
  const nombreDe = (id: string) => (id === SIN_MARCA_ID ? SIN_MARCA_NOMBRE : nombres.get(id)!);
  const botsContados = new Set<string>();

  for (const b of bots) {
    const actual = marcaDe(b);
    marcaDeBot.set(b.id, actual);
    const runs = runsPorBot[b.id] ?? [], chat = chatPorBot[b.id];
    // cada corrida cuenta en la marca que tenía el bot cuando corrió (RunRecord.marcaId); las viejas, sin ese dato, quedan en la marca actual
    const porMarca = new Map<string, RunRecord[]>([[actual, []]]);
    for (const r of runs) { const id = marcaDeCorrida(r, actual, nombres); porMarca.set(id, [...(porMarca.get(id) ?? []), r]); }
    for (const [id, rs] of porMarca) {
      const m = abrir(id, nombreDe(id));
      const chatAqui = id === actual ? chat : undefined;                           // el gasto del chat visual no guarda marca: sigue a la marca actual del bot
      const perf = perfDashboard(rs, chatAqui), gastoChat = num(chatAqui?.costUsd);
      m.fila.bots.push({ id: b.id, nombre: b.name, gasto: num(perf.cost.totalUsd) + gastoChat, gastoChat, corridas: perf.runs, sinCosto: perf.cost.callsNoCost + num(chatAqui?.sinCosto) });
      for (const r of rs) mergeModelos(m.modelos, runTotals(r).models);            // el desglose por modelo sale del mismo acumulador por paso
    }
  }
  for (const p of publicaciones) {
    const actual = marcaDeBot.get(p.botId);
    if (!actual || p.eliminada) continue;                                          // pieza de un bot que ya no existe, o marca de eliminada: no es producción
    const id = p.marcaId && nombres.has(p.marcaId) ? p.marcaId : actual;           // la pieza cuenta en la marca para la que se preparó (si ya no existe o es vieja: la actual del bot)
    const e = acc.get(id)!.fila.publicacionesPorEstado; e[p.estado] = (e[p.estado] ?? 0) + 1;
  }

  const filas = [...acc.values()].filter(({ fila }) => fila.marcaId !== SIN_MARCA_ID || fila.bots.length).map(({ fila, modelos }): FilaMarca => {
    fila.bots.sort((a, b) => b.gasto - a.gasto || porNombre(a.nombre, b.nombre) || porNombre(a.id, b.id));
    for (const b of fila.bots) { fila.gasto += b.gasto; fila.sinCosto += b.sinCosto; fila.corridas += b.corridas; }   // la marca = suma de sus bots, nada más
    const bm = botQueMasGasta(fila.bots), mm = modeloQueMasGasta(modelos.values());
    return { ...fila, ...(bm ? { botQueMasGasta: bm } : {}), ...(mm ? { modeloQueMasGasta: mm } : {}) };
  }).sort((a, b) => b.gasto - a.gasto || (a.marcaId === SIN_MARCA_ID ? 1 : b.marcaId === SIN_MARCA_ID ? -1 : 0) || porNombre(a.nombre, b.nombre));

  const total = { gasto: 0, sinCosto: 0, corridas: 0, publicaciones: 0, bots: 0 };
  for (const f of filas) {
    total.gasto += f.gasto; total.sinCosto += f.sinCosto; total.corridas += f.corridas; for (const b of f.bots) botsContados.add(b.id);
    total.publicaciones += Object.values(f.publicacionesPorEstado).reduce<number>((s, n) => s + (n ?? 0), 0);
  }
  total.bots = botsContados.size;                                                   // un bot movido de marca figura en dos filas pero es un solo bot
  return { filas, total };
}
