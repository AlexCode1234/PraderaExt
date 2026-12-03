import assert from "node:assert/strict";
import { actualizarSuministroLunita } from "../src/leccionesLunita";
import { corridaRetomableDeFicha, instruccionReparacion, planReparacion } from "../src/runner/repararFlujo";
import type { FlowTemplate, RunStepRecord } from "../src/types";
import { accionesRecuperacion } from "../webview/recuperarFlujo";
import lunita from "../templates/lunita-ia-explicada.flow.json";

const historial = [
  { id: "nueva", ok: true },
  { id: "fallida", ok: false, retomable: true },
  { id: "sin-punto", ok: false },
];
assert.equal(corridaRetomableDeFicha(historial, { ok: false, runId: "fallida" }), "fallida");
assert.equal(corridaRetomableDeFicha(historial, { ok: false, runId: "sin-punto" }), undefined);
assert.equal(corridaRetomableDeFicha(historial, { ok: false, runId: "desconocida" }), undefined);
assert.equal(corridaRetomableDeFicha(historial, { ok: true, runId: "nueva" }), undefined);
const t = lunita as FlowTemplate;
const actual = actualizarSuministroLunita(t) ?? t;
const error: RunStepRecord = {
  id: "ilustrar", title: "Sin novedad: preparar una lección práctica › Dibujar el ejemplo",
  kind: "localimage", status: "error", ms: 7,
};
const reparacion = planReparacion(actual, "noticias", "leccion-del-dia", { steps: [error] });
assert.deepEqual([reparacion?.flujoId, reparacion?.pasoId, reparacion?.desde], ["lecciones", "redactar", "leccion-del-dia"]);
assert.equal(planReparacion(actual, "noticias", "t", { steps: [error] }), undefined);
assert.equal(instruccionReparacion('{"instruccion":"Usa un nombre breve para la técnica."}'), "Usa un nombre breve para la técnica.");
assert.equal(instruccionReparacion('{"instruccion":"Reutiliza {{steps.otro}}."}'), undefined);
assert.equal(instruccionReparacion('{"instruccion":"Cambia a una cuenta privada.","destino":"otro"}'), undefined);
assert.equal(instruccionReparacion('{"instruccion":null}'), undefined);
assert.match(accionesRecuperacion("luna", "fallida", false), /Retomar desde donde falló/);
assert.match(accionesRecuperacion("luna", "fallida", false), /Reparar con IA y retomar/);
assert.equal((accionesRecuperacion("luna", "fallida", true).match(/ disabled/g) ?? []).length, 2);
assert.equal(accionesRecuperacion("luna", "fallida", false, true), "");
assert.equal(accionesRecuperacion("luna", undefined, false), "");
console.log("15 comprobaciones de recuperación del bot correctas");
