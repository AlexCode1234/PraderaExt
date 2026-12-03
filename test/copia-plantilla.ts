/** 0.37.11: la copia propia de plantilla (caso real: el bot lunita a1fe93e2) no rompe al bot. Entrada → salida, con el estado real copiado (test/fixtures/lunita-copia-estado-real.json). */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { Store } from "../src/store";
import { copiaPropiaDeBot, idCopiaPropia, mismaFamilia, origenDeCopia, pasosIguales } from "../src/plantillaBot";
import { repararCopiasIdenticas, migrarCopias } from "../src/copiasPlantilla";
import { planificar, huellaDe, type PuntoControl } from "../src/runner/retomar";
import { actualizarLeccionesLunita, actualizarDireccionLunita, actualizarSuministroLunita, actualizarFuenteLunita } from "../src/leccionesLunita";
import { flowsOf, type Bot, type FlowTemplate } from "../src/types";

const real = JSON.parse(fs.readFileSync(path.join(__dirname, "../../test/fixtures/lunita-copia-estado-real.json"), "utf8")) as { bot: Bot; templates: FlowTemplate[] };
const ORIGEN = real.templates.find(t => t.id === "lunita-ia-explicada")!, COPIA_REAL = real.templates.find(t => t.id === idCopiaPropia("lunita-ia-explicada", "a1fe93e2"))!;
const clon = <T,>(x: T): T => structuredClone(x);
const almacen = (bot: Bot, templates: FlowTemplate[]) => {
  const mem = new Map<string, unknown>([["bots", [clon(bot)]], ["templates", clon(templates)]]);
  return new Store({ globalState: { get: (k: string, d: unknown) => mem.get(k) ?? d, update: async (k: string, v: unknown) => { mem.set(k, v); } }, secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} } } as never);
};
const botEnCopia = (): Bot => ({ ...clon(real.bot), template: { id: COPIA_REAL.id, version: COPIA_REAL.version } });
const botEnOrigen = (): Bot => ({ ...clon(real.bot), template: { id: ORIGEN.id, version: ORIGEN.version } });
const todosLosPasos = (t: FlowTemplate) => flowsOf(t).flatMap(f => f.steps);
const cambiaUnPaso = (t: FlowTemplate, id: string, titulo: string): FlowTemplate => { const n = clon(t); for (const f of flowsOf(n)) for (const s of f.steps) if (s.id === id) s.title = titulo; if (n.flows) n.steps = n.flows[0].steps; return n; };

test("el estado real: la copia de lunita es idéntica a su plantilla de origen (5 flujos) y no tiene origen guardado", () => {
  assert.equal(flowsOf(ORIGEN).length, 5); assert.equal(COPIA_REAL.version, 1); assert.equal(COPIA_REAL.origen, undefined);
  assert.ok(pasosIguales(COPIA_REAL, ORIGEN));
  assert.deepEqual(origenDeCopia(COPIA_REAL, "a1fe93e2"), { id: "lunita-ia-explicada" });          // copias de antes: el origen se deduce del id
  assert.equal(origenDeCopia({ id: "lunita-ia-explicada" }, "a1fe93e2"), undefined);
});
test("(a)(b) abrir «Editar» no crea ni guarda nada; la copia que se entrega guarda su origen", async () => {
  const s = almacen(botEnOrigen(), [ORIGEN]);
  const antes = JSON.stringify([s.templates.map(t => [t.id, t.version]), s.bot("a1fe93e2")!.template]);
  const r = await s.plantillaPropiaDeBot("a1fe93e2");
  assert.equal(r.nueva, true); assert.deepEqual(r.template.origen, { id: "lunita-ia-explicada", version: 17 });
  assert.equal(JSON.stringify([s.templates.map(t => [t.id, t.version]), s.bot("a1fe93e2")!.template]), antes, "abrir Editar cambió la plantilla del bot");
});
test("(a) guardar SIN cambio real no crea la copia; guardar un cambio real la crea y el bot pasa a ella", async () => {
  const s = almacen(botEnOrigen(), [ORIGEN]);
  const { template } = await s.plantillaPropiaDeBot("a1fe93e2");
  assert.deepEqual(await s.guardarDesdeEditor(template, "a1fe93e2"), { guardada: false });
  assert.equal(s.template(template.id), undefined); assert.equal(s.bot("a1fe93e2")!.template!.id, "lunita-ia-explicada");
  const paso = todosLosPasos(template).find(x => x.kind !== "trigger")!;
  assert.deepEqual(await s.guardarDesdeEditor(cambiaUnPaso(template, paso.id, "Título nuevo de la persona"), "a1fe93e2"), { guardada: true });
  assert.equal(s.bot("a1fe93e2")!.template!.id, template.id); assert.equal(s.template(template.id)!.origen!.id, "lunita-ia-explicada");
});
test("(c) un punto de control de la plantilla original sirve para la copia (mismo paso), y no para otra plantilla", () => {
  const flow = flowsOf(ORIGEN)[0], pasos = flow.steps, fallo = pasos[Math.min(5, pasos.length - 1)];
  const punto: PuntoControl = { v: 1, id: "p1", botId: "a1fe93e2", at: new Date().toISOString(), tplId: "lunita-ia-explicada", tplVersion: 17, flowId: flow.id, flowName: flow.name, trigger: {}, vars: {},
    huellas: Object.fromEntries(pasos.map(s => [s.id, huellaDe(s)])), hechas: pasos.slice(0, pasos.indexOf(fallo)).map(s => s.id), claves: {}, steps: {}, noRetomables: [], fallo: { stepId: fallo.id, titulo: fallo.title ?? fallo.id, mensaje: "x" } };
  const opc = { saleATerceros: () => false, aceptarObsoletos: true, confirmado: true };
  assert.equal(mismaFamilia(COPIA_REAL, "lunita-ia-explicada", "a1fe93e2"), true);
  assert.equal(planificar(punto, mismaFamilia(COPIA_REAL, punto.tplId, "a1fe93e2") ? COPIA_REAL : undefined, opc).tipo, "ok");
  assert.equal(mismaFamilia(COPIA_REAL, "otra-plantilla", "a1fe93e2"), false);
  assert.equal(planificar(punto, mismaFamilia(COPIA_REAL, "otra-plantilla", "a1fe93e2") ? COPIA_REAL : undefined, opc).tipo, "estructura");
  // a la inversa: el punto lo dejó la copia y el bot volvió a la original
  assert.equal(mismaFamilia(ORIGEN, COPIA_REAL.id, "a1fe93e2"), true);
});
test("(d) las migraciones por id llegan a la copia por su origen, salvo en los pasos que la persona modificó", async () => {
  const pasos = todosLosPasos(ORIGEN).filter(x => x.kind !== "trigger"), [a, b, c] = [pasos[0], pasos[1], pasos[2]];
  const copia = cambiaUnPaso({ ...clon(ORIGEN), id: COPIA_REAL.id, name: "Copia", version: 1, origen: { id: ORIGEN.id, version: 17 } }, b.id, "Lo escribió la persona");
  const s = almacen(botEnCopia(), [ORIGEN, copia]);
  const migracion = (t: FlowTemplate): FlowTemplate | undefined => { if (t.id !== "lunita-ia-explicada") return undefined; let x = cambiaUnPaso(t, a.id, "Migrada A"); x = cambiaUnPaso(x, b.id, "Migrada B"); return x; };
  const log = await migrarCopias(s, [migracion]);
  assert.equal(log.length, 1);
  const n = s.template(COPIA_REAL.id)!, por = new Map(todosLosPasos(n).map(x => [x.id, x]));
  assert.equal(por.get(a.id)!.title, "Migrada A"); assert.equal(por.get(b.id)!.title, "Lo escribió la persona"); assert.equal(por.get(c.id)!.title, c.title);
  assert.equal(n.version, 2); assert.equal(s.bot("a1fe93e2")!.template!.version, 2);
  assert.deepEqual(await migrarCopias(s, [migracion]), [], "la migración debe ser idempotente");
  assert.equal(s.template("lunita-ia-explicada", 17)!.version, 17);
});
test("(d) las actualizaciones reales de lunita y la voz interna reconocen la copia", async () => {
  const s = almacen(botEnCopia(), [ORIGEN, { ...clon(COPIA_REAL), origen: { id: ORIGEN.id, version: 17 } }]);
  await migrarCopias(s, [actualizarLeccionesLunita, actualizarDireccionLunita, actualizarSuministroLunita, actualizarFuenteLunita]);      // no debe lanzar ni dejar la copia inválida
  assert.equal(flowsOf(s.template(COPIA_REAL.id)!).length, 5);
});
test("(e) reparación al cargar: el bot con copia idéntica en pasos vuelve a la plantilla de origen y se anota; una copia con cambios se queda", async () => {
  const s = almacen(botEnCopia(), [ORIGEN, COPIA_REAL]);
  const log = await repararCopiasIdenticas(s);
  assert.equal(log.length, 1); assert.match(log[0], /lunita.*vuelve a la plantilla original v17/);
  assert.deepEqual(s.bot("a1fe93e2")!.template, { id: "lunita-ia-explicada", version: 17 }); assert.equal(s.template(COPIA_REAL.id), undefined);
  assert.deepEqual(await repararCopiasIdenticas(s), [], "idempotente");
  const paso = todosLosPasos(COPIA_REAL).find(x => x.kind !== "trigger")!;
  const s2 = almacen(botEnCopia(), [ORIGEN, cambiaUnPaso(COPIA_REAL, paso.id, "Cambio real")]);
  assert.deepEqual(await repararCopiasIdenticas(s2), []); assert.equal(s2.bot("a1fe93e2")!.template!.id, COPIA_REAL.id);
});
test("(f) «Volver a la plantilla original»: el bot usa la última versión de origen y la copia se conserva", async () => {
  const s = almacen(botEnCopia(), [ORIGEN, COPIA_REAL]);
  const r = await s.volverAPlantillaOriginal("a1fe93e2");
  assert.match(r.mensaje, /volvió a la plantilla original/); assert.deepEqual(s.bot("a1fe93e2")!.template, { id: "lunita-ia-explicada", version: 17 }); assert.ok(s.template(COPIA_REAL.id));
  await assert.rejects(() => s.volverAPlantillaOriginal("a1fe93e2"), /no es una copia propia/);
});
test("copiaPropiaDeBot guarda origen {id, version}", () => { const c = copiaPropiaDeBot(ORIGEN, { id: "a1fe93e2", name: "lunita" }); assert.deepEqual(c.origen, { id: "lunita-ia-explicada", version: 17 }); assert.equal(c.id, COPIA_REAL.id); });
