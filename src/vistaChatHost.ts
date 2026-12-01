/**
 * Cableado del chat visual con VS Code: de dónde sale la spec, cómo se valida y dónde se guarda.
 *  - SIEMPRE se guarda en `Bot.views` (la vista PROPIA del bot, ver `guardarVistaDeBot`): cambiar el dashboard de un bot no toca el de los otros que usan su plantilla.
 *  - `Bot.views`, si existe, manda sobre `FlowTemplate.views` al pintar y al registrar lecturas (`vistasEfectivas`).
 *  - «Usar esta vista en la plantilla» y «Volver a la vista de la plantilla»: `promoverVistaAPlantilla` / `volverAVistaDePlantilla` (src/vistaOverride.ts).
 * La llamada al modelo usa la conexión y el modelo del propio bot, sin herramientas ni MCP (perfil de tarjeta), con tope de tiempo; queda sumada al gasto del chat del bot.
 */
import * as vscode from "vscode";
import { flowsOf, type LlmTotal, type RunRecord } from "./types";
import type { Store } from "./store";
import type { Connections } from "./runner/llm";
import { autoResultView, flowsOfRun, parseStepOutput, statesFromRun, vistasEfectivas, esRutaLocalAbsoluta, type TemplateView, type ViewStates } from "./resultViews";
import { shapeOf, VistaChat } from "./vistaChat";
import { guardarVistaDeBot } from "./vistaOverride";

export const lastOkRun = (runs: RunRecord[]) => runs.find(r => r.ok);

export function viewsOfBot(store: Store, botId: string): { views: TemplateView[]; templateId?: string } {
  const bot = store.bot(botId), tpl = bot?.template && store.template(bot.template.id, bot.template.version);
  return tpl ? { views: vistasEfectivas(bot, tpl), templateId: tpl.id } : { views: bot?.views ?? [] };
}

/** Lecturas que ve el dashboard: las guardadas de las vistas que mandan (propias del bot o de la plantilla) o, si falta alguna, calculadas con la última corrida buena de su flujo. */
export async function viewStatesOf(store: Store, botId: string): Promise<{ template: string; states: ViewStates; chat?: LlmTotal } | undefined> {
  const bot = store.bot(botId); if (!bot) return;
  const tpl = bot.template && store.template(bot.template.id, bot.template.version);
  const chat = store.gastoChat(botId), extra = chat ? { chat } : {};
  const views = vistasEfectivas(bot, tpl);
  if (!views.length) return chat ? { template: tpl?.id ?? "", states: {}, ...extra } : undefined;
  if (!tpl) return { template: "", states: statesFromRun(views, await store.runs(botId)), ...extra };
  const saved = store.resultViews(botId, tpl), faltan = views.filter(v => !saved[v.id]);
  return { template: tpl.id, states: faltan.length ? { ...saved, ...statesFromRun(faltan, await store.runs(botId), {}, flowsOf(tpl)) } : saved, ...extra };
}

export function crearVistaChat(store: Store, conns: Connections): VistaChat {
  return new VistaChat({
    views: id => viewsOfBot(store, id).views,
    flows: async id => {
      const bot = store.bot(id), tpl = bot?.template && store.template(bot.template.id, bot.template.version);
      return tpl ? flowsOf(tpl) : flowsOfRun(lastOkRun(await store.runs(id)));
    },
    shape: async id => {
      const run = lastOkRun(await store.runs(id)); if (!run) return "";
      const wanted = viewsOfBot(store, id).views[0]?.step ?? autoResultView([run])?.stepId;
      const step = [...run.steps].reverse().find(s => s.id === wanted && s.output !== undefined);
      return step?.output !== undefined ? shapeOf(parseStepOutput(step.output)) : "";
    },
    save: async (id, views) => {
      const bot = store.bot(id); if (!bot) throw new Error("El bot ya no existe.");
      const tpl = bot.template && store.template(bot.template.id, bot.template.version);
      await guardarVistaDeBot(store, id, views);       // la plantilla NO se toca
      if (tpl) await store.saveViewStates(id, tpl.id, statesFromRun(views, await store.runs(id), store.resultViews(id, tpl), flowsOf(tpl)));
    },
    ask: async (id, system, prompt) => {
      const bot = store.bot(id); if (!bot) throw new Error("El bot ya no existe.");
      const r = await conns.runDetailed(bot.engine, prompt, { system, uso: "tarjeta", model: bot.engineModel || undefined, timeoutMs: 120_000 });
      await store.registrarGastoChat(id, r).catch(() => {});      // sin crear corridas: un contador aparte que Rendimiento muestra como «Chat visual»
      return r.text;
    },
  });
}

/** Abre un video o imagen que dejó la última corrida (la ruta se verifica contra lo que ESA corrida produjo: no se abre cualquier ruta que pida el webview). */
export async function abrirArchivoDeVista(store: Store, botId: string, filePath: string): Promise<void> {
  if (!esRutaLocalAbsoluta(filePath)) throw new Error("Solo se abren archivos con ruta local absoluta (no rutas de red ni relativas).");
  const auto = autoResultView(await store.runs(botId));
  const f = auto?.widgets.find(w => w.file?.path === filePath)?.file;
  if (!f) throw new Error("Ese archivo ya no corresponde a la última corrida.");
  const uri = vscode.Uri.file(f.path);
  try { await vscode.workspace.fs.stat(uri); } catch { throw new Error("El archivo ya no existe en el disco."); }
  if (f.media === "image") await vscode.commands.executeCommand("vscode.open", uri);
  else await vscode.env.openExternal(uri);
}
