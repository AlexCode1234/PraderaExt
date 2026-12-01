/**
 * Dónde vive la vista que edita el chat visual (puro, sin VS Code: lo prueban test/dashboards.ts con un store de mentira).
 *  - SIEMPRE en `Bot.views` (override por bot): cambiar el dashboard de un bot no toca el de los demás bots que usan la misma plantilla.
 *  - `Bot.views`, si existe, manda sobre `FlowTemplate.views` (ver `vistasEfectivas`).
 *  - «Usar esta vista en la plantilla» la promueve a `FlowTemplate.views` (afecta a TODOS los bots de esa plantilla y versión) y exige confirmación del host con el número de bots.
 *  - «Volver a la vista de la plantilla» borra el override.
 */
import { flowsOf, type Bot, type FlowTemplate } from "./types";
import { validateViews, type TemplateView } from "./resultViews";

export interface VistaStore {
  bot(id: string): Bot | undefined;
  readonly bots: readonly Bot[];
  template(id: string, version: number): FlowTemplate | undefined;
  updateBot(patch: Partial<Bot> & { id: string }): Promise<void>;
  upsertTemplate(t: FlowTemplate): Promise<unknown>;
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const tplOf = (store: VistaStore, bot: Bot) => (bot.template ? store.template(bot.template.id, bot.template.version) : undefined);

/** Guarda lo que pidió el chat: en el bot, nunca en la plantilla. Si queda idéntica a la de la plantilla no hay override que guardar (así «Deshacer» devuelve al bot a la plantilla). */
export async function guardarVistaDeBot(store: VistaStore, botId: string, views: TemplateView[]): Promise<void> {
  const bot = store.bot(botId); if (!bot) throw new Error("El bot ya no existe.");
  const tpl = tplOf(store, bot);
  await store.updateBot({ id: botId, views: tpl && same(views, tpl.views ?? []) ? undefined : views });
}

/** Cuántos bots usan la misma versión de la plantilla del bot (el bot mismo incluido): los que verían el cambio al promover. */
export const botsDeLaPlantilla = (store: VistaStore, bot: Bot): number =>
  bot.template ? store.bots.filter(b => b.template?.id === bot.template!.id && b.template.version === bot.template!.version).length : 0;

export type VistaAccion = { ok: true; mensaje: string } | { ok: false; error: string };

/** Pasa la vista propia del bot a la plantilla. `confirmar(n)` es el modal del host: dice cuántos bots se afectan; sin «sí» no se toca nada. */
export async function promoverVistaAPlantilla(store: VistaStore, botId: string, confirmar: (bots: number, plantilla: string) => Promise<boolean>): Promise<VistaAccion> {
  const bot = store.bot(botId); if (!bot) return { ok: false, error: "El bot ya no existe." };
  const tpl = tplOf(store, bot);
  if (!tpl) return { ok: false, error: "Este bot no usa una plantilla: su vista ya es solo suya." };
  if (!bot.views?.length) return { ok: false, error: "Este bot ya usa la vista de la plantilla: no hay una vista propia que subir." };
  const bad = validateViews(bot.views, flowsOf(tpl));
  if (bad) return { ok: false, error: bad };
  const n = botsDeLaPlantilla(store, bot);
  if (!(await confirmar(n, tpl.name))) return { ok: false, error: "No se cambió nada." };
  await store.upsertTemplate({ ...tpl, views: bot.views });
  await store.updateBot({ id: botId, views: undefined });
  return { ok: true, mensaje: `La vista quedó en la plantilla «${tpl.name}» (${n === 1 ? "1 bot la usa" : n + " bots la usan"}).` };
}

/** Borra la vista propia del bot: vuelve a mandar la de la plantilla. */
export async function volverAVistaDePlantilla(store: VistaStore, botId: string): Promise<VistaAccion> {
  const bot = store.bot(botId); if (!bot) return { ok: false, error: "El bot ya no existe." };
  if (!bot.views?.length) return { ok: false, error: "Este bot ya usa la vista de la plantilla." };
  await store.updateBot({ id: botId, views: undefined });
  return { ok: true, mensaje: "Volviste a la vista de la plantilla." };
}
