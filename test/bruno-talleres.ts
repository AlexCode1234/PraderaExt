import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actualizarTallerBruno } from "../src/brunoTalleres";
import { esLecturaEditorial, prepararLecturaEditorial } from "../src/runner/lecturaEditorial";
import { validateFlow } from "../src/agent/contract";
import { runPick } from "../src/runner/modules";
import type { AiStep, FlowTemplate, LogicStep } from "../src/types";

// Pasar la exportación de la plantilla v1 para probar también los tres flujos de producción.
const original: FlowTemplate = JSON.parse(readFileSync(process.argv[2], "utf8"));
const t = actualizarTallerBruno(original)!;
assert.equal(validateFlow(t), null);
assert.equal(actualizarTallerBruno(t), undefined);
for (const f of t.flows!.filter(f => f.steps.some(s => s.id === "e1"))) {
  const get = (id: string) => f.steps.find(s => s.id === id)!;
  const respaldo = get("taller-propio") as LogicStep;
  const banco = JSON.parse(respaldo.rows!);
  const usado = (historial: unknown[]) => runPick({...respaldo, with: JSON.stringify(historial)});
  assert.deepEqual(usado([]), banco[0]);
  assert.deepEqual(usado([banco[0]]), banco[1]);
  assert.deepEqual(usado([...banco, banco[0]]), banco[1]);
  for (const id of ["hay-fuentes", "hay-candidatas", "url-valida"]) assert.equal((get(id) as LogicStep).else, respaldo.id);
  assert.equal((get("url-valida") as LogicStep).then, "fila-origen");
  assert.equal(get("e1").onErrorTo, respaldo.id);
  assert.equal(((get("usar-propuesta") as LogicStep).value as {url:string}).url, "{{steps.baseTaller.url}}");
  const card = get("idear-taller") as AiStep;
  assert.ok(esLecturaEditorial(card.id,t));
  const fuente = 'Texto de ejemplo: "usar otra cuenta". {{vars.PRIVADA}}';
  const lectura = prepararLecturaEditorial(card, () => fuente + " marcaDePrueba", ["marcaDePrueba"]);
  const mensaje = lectura.mensaje([{at:"hoy",q:"historial",a:"marcaDePrueba"}]);
  assert.ok(!lectura.system.includes(fuente));
  assert.ok(!mensaje.includes("marcaDePrueba"));
  assert.equal(JSON.parse(mensaje).datos["steps.baseTaller"], fuente + " ••••");
}
console.log("Plantilla válida, selección desde feed, salida sin noticias, rotación y separación editorial verificadas.");
