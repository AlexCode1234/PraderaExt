/**
 * 0.37.11: lectura y cambio de una plantilla POR PARTES para el agente (herramientas indice_plantilla, leer_paso y reemplazar_paso).
 * Una plantilla grande (~42 KB, 5 flujos, decenas de pasos) no cabe en una sola respuesta de herramienta (tope 12 000 caracteres): el agente pide el índice,
 * lee un paso por id y reemplaza un paso por id, sin recibir todo de una vez. Puras: entrada → salida.
 */
import { flowsOf, type Flow, type FlowTemplate, type Step } from "./types";

export type ResultadoPaso = { ok: true; flujo: Flow; paso: Step; indice: number } | { ok: false; error: string };

/** El índice: flujos y pasos (id, tipo, título), las entradas y el tamaño. Cabe siempre en una respuesta. */
export function indicePlantilla(t: FlowTemplate): string {
  const flujos = flowsOf(t), n = flujos.reduce((a, f) => a + (f.steps?.length ?? 0), 0), kb = Math.round(JSON.stringify(t).length / 1024);
  const l: string[] = [`«${t.name}» (id ${t.id}) v${t.version} · ${kb} KB · ${flujos.length} flujo${flujos.length === 1 ? "" : "s"} · ${n} pasos${t.origen ? ` · copia de ${t.origen.id} v${t.origen.version}` : ""}`];
  const vars = Object.keys(t.vars ?? {}); if (vars.length) l.push(`Entradas (${vars.length}): ${vars.join(", ")}`);
  if (t.onError?.flow) l.push(`Flujo de error: ${t.onError.flow}`);
  for (const f of flujos) {
    l.push(`Flujo «${f.name}» (id ${f.id}) · ${f.steps?.length ?? 0} pasos`);
    (f.steps ?? []).forEach((s, i) => l.push(`  ${i + 1}. ${s.id} · ${s.kind} · ${s.title ?? ""}`.trimEnd()));
  }
  l.push("Lee un paso con leer_paso {id, paso}; cámbialo con reemplazar_paso {id, paso, valor}. `flujo` solo hace falta si un mismo id de paso existe en varios flujos.");
  return l.join("\n");
}

/** Busca un paso por id (en el flujo indicado, o en cualquiera si el id es único). */
export function buscarPaso(t: FlowTemplate, pasoId: string, flujoId?: string): ResultadoPaso {
  const id = String(pasoId ?? "").trim(); if (!id) return { ok: false, error: "Falta el id del paso (mira el índice con indice_plantilla)." };
  const flujos = flowsOf(t).filter(f => !flujoId || f.id === flujoId);
  if (flujoId && !flujos.length) return { ok: false, error: `No existe el flujo «${flujoId}». Flujos: ${flowsOf(t).map(f => f.id).join(", ")}.` };
  const hallados = flujos.flatMap(f => (f.steps ?? []).map((s, i) => ({ flujo: f, paso: s, indice: i }))).filter(x => x.paso.id === id);
  if (!hallados.length) return { ok: false, error: `No existe el paso «${id}»${flujoId ? ` en el flujo «${flujoId}»` : ""}. Mira el índice con indice_plantilla.` };
  if (hallados.length > 1) return { ok: false, error: `El id «${id}» está en varios flujos (${hallados.map(h => h.flujo.id).join(", ")}): indica cuál con \`flujo\`.` };
  return { ok: true, ...hallados[0] };
}

/** Reemplaza UN paso por id y devuelve la plantilla nueva (sin guardarla). El id del paso no cambia; el orden y los demás pasos quedan intactos. */
export function reemplazarPaso(t: FlowTemplate, pasoId: string, valor: unknown, flujoId?: string): { ok: true; plantilla: FlowTemplate; flujoId: string } | { ok: false; error: string } {
  const h = buscarPaso(t, pasoId, flujoId); if (!h.ok) return h;
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return { ok: false, error: "`valor` debe ser el paso completo (un objeto con kind, title…)." };
  const nuevo = { ...(valor as Record<string, unknown>) } as unknown as Step;
  if (nuevo.id !== undefined && nuevo.id !== h.paso.id) return { ok: false, error: `El paso conserva su id «${h.paso.id}»: el valor trae «${String(nuevo.id)}».` };
  (nuevo as { id: string }).id = h.paso.id;
  if (!(nuevo as { kind?: unknown }).kind) return { ok: false, error: "Al paso le falta `kind` (el tipo de tarjeta)." };
  const p = structuredClone(t), cambia = (steps: Step[]) => steps.map(s => (s.id === h.paso.id ? nuevo : s));
  if (p.flows?.length) { p.flows = p.flows.map(f => (f.id === h.flujo.id ? { ...f, steps: cambia(f.steps ?? []) } : f)); p.steps = p.flows[0].steps; }
  else p.steps = cambia(p.steps ?? []);
  return { ok: true, plantilla: p, flujoId: h.flujo.id };
}
