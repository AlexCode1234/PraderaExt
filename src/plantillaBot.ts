/**
 * La plantilla de un bot: ver, editar y pedir un cambio (2026-12-01). Pura (sin vscode ni DOM): la usan el panel del bot (webview) y el host.
 * Regla: una plantilla de FÁBRICA no se modifica nunca; editarla o pedirle un cambio al agente trabaja sobre una copia propia del bot.
 */
import type { FlowTemplate } from "./types";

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
  return { ...structuredClone(t), id: idCopiaPropia(t.id, bot.id), name: `${t.name} · ${bot.name}`, version: 1 };
}
