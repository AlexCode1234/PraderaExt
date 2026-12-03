/**
 * 0.37.11: las copias propias de un bot (`<plantilla>-de-<bot>`) siguen a su plantilla de origen.
 * Pura (sin vscode): recibe el almacén. Idempotente: se puede correr en cada arranque y antes de cada corrida.
 *  - repararCopiasIdenticas: un bot cuya copia es idéntica en pasos a una versión de su plantilla de origen vuelve a la de origen (la copia no aportaba nada y dejaba al bot fuera de las actualizaciones).
 *  - migrarCopias: las actualizaciones por id de plantilla (funciones puras `t → t'`) se aplican también a las copias por su origen, salvo en los pasos que la persona modificó.
 */
import { flowsOf, type Bot, type FlowTemplate, type Step } from "./types";
import { firmaPaso, origenDeCopia, pasosIguales } from "./plantillaBot";

export interface AlmacenCopias {
  readonly templates: FlowTemplate[]; readonly bots: Bot[]; readonly latestTemplates: FlowTemplate[];
  template(id: string, version?: number): FlowTemplate | undefined;
  upsertTemplate(t: FlowTemplate): Promise<void>;
  updateBot(p: Partial<Bot> & { id: string }): Promise<void>;
  deleteTemplate(id: string): Promise<void>;
}
export type Migracion = (t: FlowTemplate) => FlowTemplate | undefined;

export async function repararCopiasIdenticas(store: AlmacenCopias): Promise<string[]> {
  const hecho: string[] = [];
  for (const bot of [...store.bots]) {
    if (!bot.template) continue;
    const t = store.template(bot.template.id, bot.template.version) ?? store.template(bot.template.id); if (!t) continue;
    const o = origenDeCopia(t, bot.id); if (!o) continue;
    const versiones = store.templates.filter(x => x.id === o.id), ultima = store.template(o.id);
    if (!ultima || !versiones.some(v => pasosIguales(t, v))) continue;       // la persona cambió algo de verdad: la copia se queda
    await store.updateBot({ id: bot.id, template: { id: ultima.id, version: ultima.version } });
    hecho.push(`bot ${bot.name}: su copia ${t.id} v${t.version} era idéntica a «${ultima.id}»: vuelve a la plantilla original v${ultima.version}`);
    if (!store.bots.some(b => b.id !== bot.id && b.template?.id === t.id)) await store.deleteTemplate(t.id);
  }
  return hecho;
}

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Mezcla paso a paso: la migración manda en lo que la persona NO tocó (igual al de la versión de origen); lo que modificó se queda. */
export function mezclarMigracion(copia: FlowTemplate, base: FlowTemplate, migrada: FlowTemplate): FlowTemplate {
  const flujosCopia = flowsOf(copia), flujosBase = flowsOf(base);
  const flows = flowsOf(migrada).map(fm => {
    const fc = flujosCopia.find(x => x.id === fm.id), fb = flujosBase.find(x => x.id === fm.id);
    if (!fc) return fm;                                             // un flujo nuevo de la migración
    const pc = new Map((fc.steps ?? []).map(s => [s.id, s] as const)), pb = new Map((fb?.steps ?? []).map(s => [s.id, s] as const));
    const steps: Step[] = [];
    for (const sm of fm.steps ?? []) {
      const sc = pc.get(sm.id), sb = pb.get(sm.id);
      if (sc) steps.push(sb && firmaPaso(sc) !== firmaPaso(sb) ? sc : sm);          // modificado por la persona: se queda
      else if (!sb) steps.push(sm);                                                  // paso nuevo de la migración (la persona no lo borró porque no existía)
    }
    for (const sc of fc.steps ?? []) { const sb = pb.get(sc.id); if (!steps.some(s => s.id === sc.id) && sb && firmaPaso(sc) !== firmaPaso(sb)) steps.push(sc); }   // un paso suyo que la migración quitó: lo conserva si lo modificó
    return { ...fc, steps };
  });
  for (const fc of flujosCopia) if (!flows.some(f => f.id === fc.id)) flows.push(fc);
  const vars = { ...(copia.vars ?? {}) };
  for (const [k, v] of Object.entries(migrada.vars ?? {})) { const c = copia.vars?.[k], b = base.vars?.[k]; if (!c ? !b : igual(c, b)) vars[k] = v; }
  return { ...copia, steps: flows[0]?.steps ?? copia.steps, ...(copia.flows?.length || flows.length > 1 ? { flows } : {}), ...(Object.keys(vars).length ? { vars } : {}) };
}

export async function migrarCopias(store: AlmacenCopias, migraciones: Migracion[]): Promise<string[]> {
  const hecho: string[] = [];
  for (const copia of store.latestTemplates) {
    const o = origenDeCopia(copia); if (!o) continue;
    const origen = store.template(o.id); if (!origen) continue;
    const base = (o.version !== undefined ? store.template(o.id, o.version) : undefined) ?? (pasosIguales(copia, origen) ? origen : undefined);
    if (!base) continue;                                            // no sé de qué versión salió: sin ella no distingo lo que la persona cambió
    let actual: FlowTemplate = { ...structuredClone(copia), id: origen.id, name: origen.name };
    let cambio = false;
    for (const m of migraciones) { const r = m(actual); if (r) { actual = { ...r, id: origen.id }; cambio = true; } }
    if (!cambio) continue;
    const mezclada = mezclarMigracion(copia, base, actual);
    if (igual(flowsOf(mezclada).map(f => f.steps.map(firmaPaso)), flowsOf(copia).map(f => f.steps.map(firmaPaso))) && igual(mezclada.vars, copia.vars)) continue;
    const nueva: FlowTemplate = { ...mezclada, id: copia.id, name: copia.name, version: copia.version + 1, origen: { id: origen.id, version: origen.version } };
    await store.upsertTemplate(nueva);
    hecho.push(`copia ${copia.id}: v${copia.version} → v${nueva.version} (actualización de «${origen.id}» aplicada a lo que la persona no modificó)`);
  }
  return hecho;
}
