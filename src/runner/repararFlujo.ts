import { flowsOf, type FlowTemplate, type LlmStep, type RunRecord } from "../types";
import { buscarRedactorLamina } from "./laminaVuelta";

export function corridaRetomableDeFicha(runs: readonly Pick<RunRecord, "id" | "ok" | "retomable">[], ultima?: { ok: boolean; runId?: string }) {
  if (!ultima || ultima.ok) return;
  const corrida = ultima.runId ? runs.find(r => r.id === ultima.runId) : runs[0];
  if (corrida && !corrida.ok && corrida.retomable) return corrida.id;
}

/** Reparación acotada. El modelo propone una instrucción, nunca cambia el grafo ni ejecuta acciones. */
export function planReparacion(tpl: FlowTemplate, flowId: string, pasoId: string, run: Pick<RunRecord, "steps">) {
  const flujos = flowsOf(tpl), padre = flujos.find(f => f.id === flowId);
  const falloPadre = padre?.steps.find(s => s.id === pasoId);
  if (!padre || !falloPadre) return;
  const hijo = falloPadre.kind === "logic" && falloPadre.op === "call" ? flujos.find(f => f.id === falloPadre.flow) : undefined;
  const flujo = hijo ?? padre;
  const registro = hijo ? run.steps.find(s => s.status === "error" && s.title.startsWith(falloPadre.title + " › ") &&
    flujo.steps.some(p => p.id === s.id)) : run.steps.find(s => s.id === falloPadre.id && s.status === "error");
  const paso = hijo ? flujo.steps.find(s => s.id === registro?.id) : falloPadre;
  let redactar: LlmStep | undefined;
  if (paso?.kind === "llm") redactar = paso;
  if (paso?.kind === "localimage" && paso.fichaDidactica) redactar = buscarRedactorLamina(flujos, flujo.id, paso.fichaDidactica);
  if (!redactar || !paso || flujo.steps.indexOf(redactar) > flujo.steps.indexOf(paso)) return;
  return { flujoId: flujo.id, pasoId: redactar.id, desde: hijo ? falloPadre.id : redactar.id, prompt: redactar.prompt };
}

export function instruccionReparacion(respuesta: string): string | undefined {
  try {
    const objeto: unknown = JSON.parse(respuesta.trim());
    if (!objeto || typeof objeto !== "object" || !("instruccion" in objeto) ||
      Object.keys(objeto).length !== 1 || typeof objeto.instruccion !== "string") return;
    const valor = objeto.instruccion.trim();
    if (valor.length >= 12 && valor.length <= 800 && !/[{}<>]/.test(valor) && !/https?:\/\//i.test(valor)) return valor;
  } catch { /* Solo se admite el objeto exacto. */ }
}
