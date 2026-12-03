/**
 * La plantilla de un bot: ver, editar y pedir un cambio (2026-12-01). Pura (sin vscode ni DOM): la usan el panel del bot (webview) y el host.
 * Regla: una plantilla de FÁBRICA no se modifica nunca; editarla o pedirle un cambio al agente trabaja sobre una copia propia del bot.
 */
import { flowsOf, type FlowTemplate } from "./types";

/** Id de la copia propia que un bot tiene de una plantilla de fábrica. Estable: pedir editar dos veces reutiliza la misma copia. */
export const idCopiaPropia = (plantillaId: string, botId: string) => `${plantillaId}-de-${botId}`;

/** Ejemplos de lo que se le puede pedir al agente sobre la plantilla de un bot (el chat los ofrece como botones). */
export const SUGERENCIAS_CAMBIO = [
  "Cambia la voz",
  "Publica también en TikTok",
  "Usa material generado",
  "Haz el texto más corto",
  "Cambia el horario",
] as const;

export interface PedidoCambio { prompt: string; foco: { botId: string; bot: string; plantillaId: string; plantilla: string; deFabrica: boolean; sugerencias: string[] } }
/** Lo que se le entrega al chat del agente para «Pedir un cambio»: el texto de partida (la persona lo completa) y el foco que el chat muestra con sus sugerencias. */
export function pedidoCambioPlantilla(o: { bot: { id: string; name: string }; plantilla: Pick<FlowTemplate, "id" | "name">; deFabrica: boolean }): PedidoCambio {
  const nota = o.deFabrica ? " Es una plantilla de fábrica: no la modifiques; crea una copia propia para este bot y haz el cambio ahí." : "";
  return {
    prompt: `Quiero cambiar la plantilla «${o.plantilla.name}» (id ${o.plantilla.id}) del bot «${o.bot.name}» (id ${o.bot.id}).${nota} Lo que quiero cambiar: `,
    foco: { botId: o.bot.id, bot: o.bot.name, plantillaId: o.plantilla.id, plantilla: o.plantilla.name, deFabrica: o.deFabrica, sugerencias: [...SUGERENCIAS_CAMBIO] },
  };
}

/** «Pedir un cambio» desde una pieza de Publicaciones (0.37.7): el chat se abre enfocado en esa pieza y la plantilla de su bot. La persona completa el pedido. */
export function pedidoCambioPieza(o: { bot: { id: string; name: string }; plantilla: Pick<FlowTemplate, "id" | "name">; deFabrica: boolean; pieza: string; runId?: string }): PedidoCambio {
  const base = pedidoCambioPlantilla(o);
  return { ...base, prompt: `Quiero un cambio en la pieza «${o.pieza}»${o.runId ? ` (corrida ${o.runId})` : ""} del bot «${o.bot.name}» (id ${o.bot.id}); su plantilla es «${o.plantilla.name}» (id ${o.plantilla.id}).${o.deFabrica ? " Es una plantilla de fábrica: no la modifiques; crea una copia propia para este bot y haz el cambio ahí." : ""} Lo que quiero cambiar de esta pieza: ` };
}

/** La copia propia de un bot a partir de su plantilla (id estable, nombre con el del bot, versión 1). */
export function copiaPropiaDeBot(t: FlowTemplate, bot: { id: string; name: string }): FlowTemplate {
  return { ...structuredClone(t), id: idCopiaPropia(t.id, bot.id), name: `${t.name} · ${bot.name}`, version: 1, origen: { id: t.id, version: t.version } };
}

/**
 * 0.37.14: en un objetivo, `guardar_plantilla` y `reemplazar_paso` aceptan CUALQUIER id. Si el id es de una plantilla que ya existe y NO es del bot que guarda
 * (ni la de su objetivo, ni la que tiene asignada, ni una copia propia suya), no se le agrega una versión: se guarda como copia propia del bot (`<id>-de-<bot>`,
 * que guarda su `origen`) y se avisa. Nunca rechaza ni bloquea: el trabajo se guarda igual, solo que no pisa la plantilla de otro. Pura.
 */
export function destinoDeGuardado(flow: FlowTemplate, o: { uso?: string; bot?: { id: string; name: string }; propios: string[]; existe(id: string): FlowTemplate | undefined }): { flow: FlowTemplate; copiaDe?: { id: string; nombre: string; version: number } } {
  if (o.uso !== "objetivo" || !o.bot) return { flow };
  const base = o.existe(flow.id);
  if (!base || o.propios.includes(flow.id) || flow.id.endsWith(`-de-${o.bot.id}`)) return { flow };
  const nombre = flow.name.endsWith(` · ${o.bot.name}`) ? flow.name : `${flow.name} · ${o.bot.name}`;
  return { flow: { ...flow, id: idCopiaPropia(flow.id, o.bot.id), name: nombre, origen: { id: base.id, version: base.version } }, copiaDe: { id: base.id, nombre: base.name, version: base.version } };
}

// ---------------------------------------------------------------- 0.37.11: la copia propia sigue a su plantilla de origen
const ordenado = (v: unknown): unknown => (Array.isArray(v) ? v.map(ordenado) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v as object).sort().map(k => [k, ordenado((v as Record<string, unknown>)[k])])) : v);
const sinPos = (s: unknown) => { const { pos: _p, ...r } = (s ?? {}) as Record<string, unknown>; return ordenado(r); };
/** Huella estable de un paso: su contenido sin la posición en el lienzo (que es solo visual). */
export const firmaPaso = (s: unknown): string => JSON.stringify(sinPos(s));
/** ¿Los flujos (id de flujo, id y contenido de cada paso, en orden) son los mismos? Ignora nombre, versión, descripción y posiciones del lienzo. */
export function pasosIguales(a: Pick<FlowTemplate, "name" | "steps" | "flows">, b: Pick<FlowTemplate, "name" | "steps" | "flows">): boolean {
  const f = (t: Pick<FlowTemplate, "name" | "steps" | "flows">) => flowsOf(t).map(x => ({ id: x.id, pasos: (x.steps ?? []).map(firmaPaso) }));
  return JSON.stringify(f(a)) === JSON.stringify(f(b));
}
const RE_COPIA = /^(.+)-de-([\w-]+)$/;
/** De qué plantilla salió una copia propia: lo que guarda `origen`, o (copias de antes de la 0.37.11) lo que dice su id «<plantilla>-de-<bot>». */
export function origenDeCopia(t: Pick<FlowTemplate, "id" | "origen">, botId?: string): { id: string; version?: number } | undefined {
  if (t.origen?.id) return t.origen;
  const m = RE_COPIA.exec(t.id); if (!m || (botId && m[2] !== botId)) return undefined;
  return { id: m[1] };
}
/** ¿Un punto de control hecho con la plantilla `tplId` sirve para la plantilla `tpl` del bot? Misma plantilla, o la copia propia de ella (o a la inversa, si el bot volvió a la original). */
export function mismaFamilia(tpl: Pick<FlowTemplate, "id" | "origen">, tplId: string, botId?: string): boolean {
  if (tpl.id === tplId) return true;
  if (origenDeCopia(tpl, botId)?.id === tplId) return true;
  const o = origenDeCopia({ id: tplId }, botId); return o?.id === tpl.id || (!!o && origenDeCopia(tpl, botId)?.id === o.id);
}
