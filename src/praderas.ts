/**
 * Praderas (0.19.0): cajas de bots, como las cajas de Pokémon. Es ORGANIZACIÓN VISUAL: los bots de una pradera que no se está mirando
 * siguen funcionando igual (horarios, webhooks, carpetas, Telegram, objetivos en curso); el motor ni se entera de las praderas.
 * Este módulo es puro (sin VS Code) para poder probarlo.
 */
import type { Bot, LastRun } from "./types";
import { avisoMoverBot, type GrupoCuentas } from "./gruposCuentas";
import { esEntorno, horasMarea, minutosFloracion, type Entorno } from "./entornos";

/** `marcaId` = id de la marca (GrupoCuentas) que reúne las cuentas de esta pradera. Opcional: sin él la pradera se comporta como siempre. */
export interface Pradera { id: string; name: string; orden: number; entorno?: Entorno; mareaHoras?: number; floracionMin?: number; marcaId?: string; /** Clave estable de las órdenes externas de alta (src/runner/ordenAlta.ts): repetir la orden no duplica. */ clave?: string }
export const PRADERA_BASE: Pradera = { id: "p1", name: "Pradera 1", orden: 0 };
export const MAX_NOMBRE = 30;

/** Nombre apto para el webview: sin HTML (se quitan etiquetas y los < > sueltos), sin caracteres de control, espacios colapsados, 1 a 30 caracteres. */
export function sanearNombre(raw: unknown): string {
  return String(raw ?? "").replace(/<[^>]*>/g, "").replace(/[<>]/g, "").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\ufeff]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NOMBRE).trim();
}
const clave = (n: string) => n.normalize("NFKC").toLocaleLowerCase("es");
/** Valida un nombre contra la lista (sin repetidos, sin distinguir mayúsculas; `salvo` = la pradera que se está renombrando). Devuelve el nombre saneado o el motivo. */
export function validarNombre(lista: Pradera[], raw: unknown, salvo?: string): { ok: true; name: string } | { ok: false; error: string } {
  const name = sanearNombre(raw);
  if (!name) return { ok: false, error: "Ponle un nombre de 1 a 30 caracteres (sin etiquetas HTML)." };
  if (lista.some(p => p.id !== salvo && clave(p.name) === clave(name))) return { ok: false, error: `Ya existe una pradera llamada «${name}».` };
  return { ok: true, name };
}
/** La lista ordenada y con al menos una pradera. */
export function ordenar(lista: Pradera[] | undefined): Pradera[] {
  const ok = (Array.isArray(lista) ? lista : []).filter(p => p && typeof p.id === "string" && p.id && typeof p.name === "string" && p.name);
  const l = ok.length ? ok : [{ ...PRADERA_BASE }];
  return l.slice().sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0)).map((p, i) => ({ id: p.id, name: p.name, orden: i,
    ...(esEntorno(p.entorno) ? { entorno: p.entorno } : {}),
    ...(p.mareaHoras !== undefined ? { mareaHoras: horasMarea(p.mareaHoras) } : {}),
    ...(p.floracionMin !== undefined ? { floracionMin: minutosFloracion(p.floracionMin) } : {}),
    ...(typeof p.marcaId === "string" && p.marcaId ? { marcaId: p.marcaId } : {}),
    ...(typeof p.clave === "string" && p.clave ? { clave: p.clave } : {}),
  }));
}
export const primera = (lista: Pradera[]): Pradera => ordenar(lista)[0];
/** La pradera de un bot: la suya, o la primera si no trae el campo (store viejo) o apunta a una que ya no existe. */
export function praderaDe(lista: Pradera[], bot: Pick<Bot, "pradera">): Pradera {
  const l = ordenar(lista);
  return l.find(p => p.id === bot.pradera) ?? l[0];
}
export const botsDe = (lista: Pradera[], bots: Bot[], id: string): Bot[] => bots.filter(b => praderaDe(lista, b).id === id);
export function idNuevo(lista: Pradera[]): string { let n = lista.length + 1; while (lista.some(p => p.id === `p${n}`)) n++; return `p${n}`; }

/** Migración: la lista se asegura (≥ 1) y todo bot sin pradera pasa a la primera, sin perder nada más. */
export function migrar(lista: Pradera[] | undefined, bots: Bot[]): { praderas: Pradera[]; bots: Bot[]; cambio: boolean } {
  const praderas = ordenar(lista);
  let cambio = !Array.isArray(lista) || !lista.length || JSON.stringify(lista) !== JSON.stringify(praderas);
  const out = bots.map(b => { const p = praderaDe(praderas, b); if (b.pradera === p.id) return b; cambio = true; return { ...b, pradera: p.id }; });
  return { praderas, bots: out, cambio };
}

export type ResultadoEliminar = { ok: true; praderas: Pradera[]; bots: Bot[] } | { ok: false; error: string; conBots?: number };
/** Elimina una pradera. Con bots adentro exige un destino y los mueve (nunca borra bots por borrar la caja). La última no se elimina. */
export function eliminar(lista: Pradera[], bots: Bot[], id: string, destino?: string): ResultadoEliminar {
  const l = ordenar(lista);
  if (!l.some(p => p.id === id)) return { ok: false, error: "Esa pradera no existe." };
  if (l.length <= 1) return { ok: false, error: "No se puede eliminar la última pradera: siempre tiene que haber una." };
  const dentro = botsDe(l, bots, id);
  if (dentro.length && !destino) return { ok: false, error: `«${l.find(p => p.id === id)!.name}» tiene ${dentro.length} bots: elige a qué pradera moverlos.`, conBots: dentro.length };
  if (dentro.length && (destino === id || !l.some(p => p.id === destino))) return { ok: false, error: "El destino no es válido: elige otra pradera.", conBots: dentro.length };
  const ids = new Set(dentro.map(b => b.id));
  return { ok: true, praderas: ordenar(l.filter(p => p.id !== id)), bots: bots.map(b => (ids.has(b.id) ? { ...b, pradera: destino } : b)) };
}
/** Sube (-1) o baja (+1) una pradera en el orden. */
export function reordenar(lista: Pradera[], id: string, dir: -1 | 1): Pradera[] {
  const l = ordenar(lista), i = l.findIndex(p => p.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= l.length) return l;
  [l[i], l[j]] = [l[j], l[i]];
  return l.map((p, k) => ({ ...p, orden: k }));
}

// ---------------------------------------------------------------- señal de actividad
export interface Actividad { trabajando: number; esperando: number; error: number }
/**
 * Por pradera: cuántos bots están trabajando, esperando una aprobación o con error en su última ejecución. Sirve para que nada quede escondido en una
 * pradera que no se está mirando.
 */
export function actividad(lista: Pradera[], bots: Bot[], estado: { running: Iterable<string>; esperando: Iterable<string>; lastRuns: Record<string, LastRun | undefined> }): Record<string, Actividad> {
  const run = new Set(estado.running), wait = new Set(estado.esperando), out: Record<string, Actividad> = {};
  for (const p of ordenar(lista)) out[p.id] = { trabajando: 0, esperando: 0, error: 0 };
  for (const b of bots) {
    const a = out[praderaDe(lista, b).id], g = b.goal?.estado;
    if (run.has(b.id) || g === "trabajando") a.trabajando++;
    if (wait.has(b.id) || g === "esperando") a.esperando++;
    if (estado.lastRuns[b.id] && estado.lastRuns[b.id]!.ok === false) a.error++;
  }
  return out;
}
export const hayActividad = (a?: Actividad) => !!a && (a.trabajando > 0 || a.esperando > 0 || a.error > 0);
/** « (pradera «X»)» cuando hay más de una pradera; vacío si no. Va en los avisos de aprobación para decir dónde vive el bot. */
export const ubicacion = (lista: Pradera[], bot: Pick<Bot, "pradera">): string => (ordenar(lista).length > 1 ? ` (pradera «${praderaDe(lista, bot).name}»)` : "");

// ---------------------------------------------------------------- pradera con marca (varias praderas, cada una con su marca)
type MarcaRef = { id: string; nombre: string; archivada?: boolean };
/** La marca de una pradera, solo si todavía existe (una referencia colgada no cuenta). */
export function marcaDePradera<M extends MarcaRef>(lista: Pradera[], praderaId: string, marcas: readonly M[]): M | undefined {
  const id = ordenar(lista).find(p => p.id === praderaId)?.marcaId;
  return id ? marcas.find(m => m.id === id) : undefined;
}
/** Ata (o suelta, con `undefined`) la marca de una pradera. Solo marcas que existen y no están archivadas: una archivada no publica. */
export function atarMarca(lista: Pradera[], praderaId: string, marcaId: string | undefined, marcas: readonly MarcaRef[]): Pradera[] {
  const l = ordenar(lista);
  if (!l.some(p => p.id === praderaId)) throw new Error("Esa pradera no existe.");
  if (marcaId !== undefined) {
    const m = marcas.find(x => x.id === marcaId);
    if (!m) throw new Error("La marca ya no existe.");
    if (m.archivada) throw new Error("La marca «" + m.nombre + "» está archivada y no publica: restáurala antes de atarla a una pradera.");
  }
  return l.map(p => { if (p.id !== praderaId) return p; const { marcaId: _m, ...resto } = p; return marcaId ? { ...resto, marcaId } : resto; });
}
/** Al borrar una marca: las praderas que la tenían quedan sin marca (nada colgado). */
export function limpiarMarca(lista: Pradera[], marcaId: string): Pradera[] {
  return ordenar(lista).map(p => { if (p.marcaId !== marcaId) return p; const { marcaId: _m, ...resto } = p; return resto; });
}
/** La marca que hereda un bot nuevo creado en esta pradera: la de la pradera si existe y no está archivada; si no, ninguna (como hoy). */
export function marcaParaBotNuevo(lista: Pradera[], praderaId: string, marcas: readonly MarcaRef[]): string | undefined {
  const m = marcaDePradera(lista, praderaId, marcas);
  return m && !m.archivada ? m.id : undefined;
}
/** Bots de la pradera que no tienen marca (o la suya ya no existe): los candidatos de «ponerles la marca de la pradera». */
export function botsSinMarca(lista: Pradera[], bots: Bot[], praderaId: string, marcas: readonly MarcaRef[]): Bot[] {
  return botsDe(lista, bots, praderaId).filter(b => !b.grupoCuentas || !marcas.some(m => m.id === b.grupoCuentas));
}

// ---------------------------------------------------------------- alcance de las vistas (Publicaciones, Marcas, Gasto): solo de vista
export type Alcance = "pradera" | "todas";
export const esAlcance = (x: unknown): x is Alcance => x === "pradera" || x === "todas";
/** Los bots que entran en la vista: los de la pradera activa (con marca o sin ella) o todos. */
export function botsDelAlcance(lista: Pradera[], bots: Bot[], activa: string, alcance: Alcance): Bot[] {
  return alcance === "todas" ? bots : botsDe(lista, bots, activa);
}
/** Ids de bot del alcance; `null` = todos (no se filtra nada). */
export function idsDelAlcance(lista: Pradera[], bots: Bot[], activa: string, alcance: Alcance): Set<string> | null {
  return alcance === "todas" ? null : new Set(botsDe(lista, bots, activa).map(b => b.id));
}
/** Deja solo lo que pertenece a los bots del alcance (`ids` null = todo). No toca ningún estado de la pieza. */
export function filtrarPorBots<T extends { botId: string }>(items: readonly T[], ids: ReadonlySet<string> | null): T[] {
  return ids ? items.filter(i => ids.has(i.botId)) : [...items];
}
/** Piezas por revisar que quedan FUERA del alcance (otras praderas): el aviso que impide que una aprobación pendiente se pierda de vista. */
export function pendientesFuera(items: readonly { botId: string; estado: string; eliminada?: boolean }[], ids: ReadonlySet<string> | null): number {
  return ids ? items.filter(i => i.estado === "pendiente" && !i.eliminada && !ids.has(i.botId)).length : 0;
}

// ---------------------------------------------------------------- mover un bot a una pradera con otra marca
export interface PlanMover { /** Texto del aviso; null = nada que avisar (mismo caso que `avisoMoverBot`). */ aviso: string | null; /** Marca de la pradera destino (si existe). */ marcaDestino?: string; nombreDestino?: string }
/** Qué pasa al mover `bot` a `destino`: aviso solo si el bot tiene marca y la pradera destino tiene OTRA. Mover nunca cambia la marca ni las cuentas por sí solo. */
export function planMoverBot(bot: { name: string; grupoCuentas?: string }, lista: Pradera[], destinoId: string, marcas: readonly GrupoCuentas[]): PlanMover {
  const m = marcaDePradera(lista, destinoId, marcas);
  if (!m || m.archivada || !bot.grupoCuentas || bot.grupoCuentas === m.id) return { aviso: null, ...(m ? { marcaDestino: m.id, nombreDestino: m.nombre } : {}) };
  return { aviso: avisoMoverBot(bot, marcas, m.id), marcaDestino: m.id, nombreDestino: m.nombre };
}
/** Lo que se guarda al mover: siempre la pradera; la marca solo si la persona eligió «pasarlo a la marca X». */
export function parcheMover(praderaId: string, salida: "conservar" | "pasar", marcaDestino?: string): { pradera: string; grupoCuentas?: string } {
  return salida === "pasar" && marcaDestino ? { pradera: praderaId, grupoCuentas: marcaDestino } : { pradera: praderaId };
}
