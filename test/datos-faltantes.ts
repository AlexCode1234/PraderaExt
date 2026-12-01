/**
 * Guardia de dato faltante + «Si / si no» que compara (2026-11-20). Caso real: Bruno (ejecución mwp2uifr6oec, 14:31): la IA devolvió {"sin_nueva":true},
 * el if «{{steps.seleccion.sin_nueva}} != true» tomó «then» igual (texto no vacío = verdadero), el Director inventó «Falta el tema» y el aviso salió con
 * «Fuente: . Tema: .» — y la ejecución «terminó bien».
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { evaluarCondicion } from "../src/runner/condicion";
import { datosFaltantes, mensajeFaltantes, refsOpcionales, nombresDelFlujo } from "../src/runner/vacio";
import { referenciaRota, validateFlow } from "../src/agent/contract";
import { FlowRunner } from "../src/runner/engine";
import { EventEmitter } from "./vscode-stub";
import type { Bot, FlowTemplate, RunRecord } from "../src/types";

const r = (vals: Record<string, string>) => (t: string) => t.replace(/\{\{\s*([\w.]+?)\??\s*\}\}/g, (_, k: string) => vals[k] ?? "");

test("condición: el caso real de Bruno ya no pasa", () => {
  assert.equal(evaluarCondicion("{{steps.seleccion.sin_nueva}} != true", r({ "steps.seleccion.sin_nueva": "true" })), false);
  assert.equal(evaluarCondicion("{{steps.seleccion.sin_nueva}} != true", r({})), true);
});
test("condición: comparaciones, lógica y compatibilidad", () => {
  const v = r({ a: "5", b: "10", t: "Nueva IA de Google", e: "", f: "false", j: "[]" });
  assert.equal(evaluarCondicion("{{a}} < {{b}}", v), true);            // numérico, no alfabético
  assert.equal(evaluarCondicion("{{a}} >= 5 && {{b}} == 10", v), true);
  assert.equal(evaluarCondicion("{{a}} > 7 || {{t}} contiene \"ia\"", v), true);
  assert.equal(evaluarCondicion("{{e}} == \"\"", v), true);
  assert.equal(evaluarCondicion("vacio({{e}})", v), true);
  assert.equal(evaluarCondicion("!{{e}}", v), true);
  assert.equal(evaluarCondicion("{{t}}", v), true);                     // valor solo: como antes
  assert.equal(evaluarCondicion("{{f}}", v), false);
  assert.equal(evaluarCondicion("{{j}}", v), false);
  assert.equal(evaluarCondicion("{{j}} == \"\"", v), true);
  // un VALOR que trae «==» o «&&» no cambia la estructura (se separa antes de interpolar)
  assert.equal(evaluarCondicion("{{t}}", r({ t: "a == b && c" })), true);
  assert.equal(evaluarCondicion("{{t}} == \"x\"", r({ t: "x || y" })), false);
});

test("guardia: campo que no vino, vacío, y opcional con «?»", () => {
  const steps = { seleccion: { sin_nueva: true }, dir: '{"titulo":"x","tema":""}', lista: [] as unknown[] };
  const f = datosFaltantes({ message: "Fuente: {{steps.seleccion.url}} Tema: {{steps.dir.tema}} Lista: {{steps.lista}} Op: {{steps.seleccion.idea?}}" }, steps);
  assert.deepEqual(f.map(x => [x.ref, x.motivo]), [["seleccion.url", "sin-campo"], ["dir.tema", "vacio"]]);
  assert.deepEqual(f[0].entrego, ["sin_nueva"]);
  assert.match(mensajeFaltantes(f, "Avisar"), /no trae el campo «url» \(trajo: sin_nueva\)/);
  assert.deepEqual(datosFaltantes({ v: "{{steps.nunca.x}}" }, {}).map(x => x.motivo), ["no-corrio"]);
  assert.deepEqual(datosFaltantes({ code: "return '{{steps.nada}}'" }, {}), []);   // el texto de un código no se interpola: no cuenta
});

test("guardia: campo OPCIONAL que es solo una referencia y llega vacío a propósito no frena (Homura 2026-11-21, presentador)", () => {
  const steps = { plan: { presentadorImagen: "", operacion: "video" }, elegida: { titulo: "" } };
  const campos = [{ key: "datos", required: true }, { key: "presentador" }, { key: "semilla" }];
  const step = { kind: "director", datos: "Título: {{steps.elegida.titulo}}", presentador: "{{steps.plan.presentadorImagen}}", semilla: "{{steps.plan.semilla}}" };
  const ok = refsOpcionales(step, campos);
  assert.deepEqual(ok, ["plan.presentadorImagen", "plan.semilla"]);
  const f = datosFaltantes(step, steps, ok);
  // el vacío del presentador se tolera; el campo que NO existe (semilla) y el texto obligatorio vacío siguen frenando
  assert.deepEqual(f.map(x => [x.ref, x.motivo]), [["elegida.titulo", "vacio"], ["plan.semilla", "sin-campo"]]);
  // opcional cuyo productor no corrió (rama de efectos apagada): no frena; en un campo obligatorio sí
  assert.deepEqual(datosFaltantes({ sfxFile: "{{steps.efecto.archivo}}" }, {}, refsOpcionales({ sfxFile: "{{steps.efecto.archivo}}" }, [{ key: "sfxFile" }])), []);
  assert.deepEqual(datosFaltantes({ path: "{{steps.efecto.archivo}}" }, {}, refsOpcionales({ path: "{{steps.efecto.archivo}}" }, [{ key: "path", required: true }])).map(x => x.motivo), ["no-corrio"]);
  // texto que mezcla una tarjeta de una rama no tomada (créditos con efectos apagados): existe en el flujo, no frena; un nombre inexistente sí
  const enFlujo = nombresDelFlujo([{ id: "f4", kind: "sound", saveAs: "creditos" }, { id: "t1", kind: "ai", saveAs: "texto" }]);
  assert.deepEqual(datosFaltantes({ value: "{{steps.texto}}\n\n{{steps.creditos.texto}}" }, { texto: "post" }, [], enFlujo), []);
  assert.deepEqual(datosFaltantes({ value: "{{steps.texto}} {{steps.credito.texto}}" }, { texto: "post" }, [], enFlujo).map(x => x.motivo), ["no-corrio"]);
  // la misma referencia usada también dentro de un texto: ahí sí frena
  assert.equal(datosFaltantes({ ...step, datos: "Con {{steps.plan.presentadorImagen}}" }, steps, ok).some(x => x.ref === "plan.presentadorImagen"), true);
});

test("validación: leer una tarjeta que no existe hace inválido el flujo de la IA (el editor sí guarda el borrador)", () => {
  const steps = [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "a", kind: "logic", title: "a", op: "set", value: "{{steps.selecion.url}}", saveAs: "x" }];
  assert.match(referenciaRota(steps) ?? "", /«selecion»/);
  assert.equal(referenciaRota([...steps.slice(0, 1), { ...steps[1], value: "{{steps.x}}" }]), null);
  assert.equal(validateFlow({ schema: "pradera.flow/1", id: "f", name: "f", version: 1, steps } as never), null);
});

// ---- motor real (FlowRunner con el doble de vscode), el flujo de Bruno reducido a lo que importa
function mundo(steps: Array<Record<string, unknown>>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-faltante-"));
  const tpl = { schema: "pradera.flow/1", id: "bruno", name: "Bruno", version: 1, steps: [{ id: "t", kind: "trigger", title: "Iniciar", trigger: "manual" }, ...steps] } as unknown as FlowTemplate;
  const bot: Bot = { schema: "pradera.bot/1", id: "bx", name: "bruno", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "fake", vars: {}, template: { id: tpl.id, version: 1 } };
  const recs: RunRecord[] = [];
  const store = { get bots() { return [bot]; }, bot: (id: string) => (id === bot.id ? bot : undefined), template: () => tpl, onChange: new EventEmitter<void>().event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async (x: RunRecord) => { recs.push(x); }, secretValues: () => [], webhookToken: async () => undefined };
  const runner = new FlowRunner(store as never, { run: async () => "[]" } as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(dir, "motor"), undefined, undefined, { autoPoll: false } as never, undefined as never);
  return { run: async () => { await runner.run("bx", { type: "manual" } as never); return recs.at(-1)!; } };
}
const BRUNO = (expr: string) => [
  { id: "s3", kind: "logic", title: "Elegir una tendencia nueva", op: "set", value: '{"sin_nueva":true}', saveAs: "seleccion" },
  { id: "s4", kind: "logic", title: "Comprobar que haya una tendencia", op: "if", expr, then: "s5", else: "s10" },
  { id: "s5", kind: "logic", title: "Dirigir video", op: "set", value: "Tema: {{steps.seleccion.idea_original}}", saveAs: "dir", next: "s9" },
  { id: "s9", kind: "logic", title: "Devolver", op: "return", value: { url: "{{steps.seleccion.url}}", video: "{{steps.dir}}" } },
  { id: "s10", kind: "logic", title: "Sin tendencia", op: "set", value: "No encontré una publicación nueva.", saveAs: "aviso" },
];

test("motor: con «sin_nueva» el if desvía al aviso y nada se dibuja", async () => {
  const rec = await mundo(BRUNO("{{steps.seleccion.sin_nueva}} != true")).run();
  assert.equal(rec.ok, true);
  assert.deepEqual(rec.steps.map(s => s.id), ["t", "s3", "s4", "s10"]);
});
test("motor: si la condición igual deja pasar, la tarjeta que lee el dato que no vino FALLA (no sigue con vacíos)", async () => {
  const rec = await mundo(BRUNO("true")).run();
  assert.equal(rec.ok, false);
  const bad = rec.steps.find(s => s.status === "error")!;
  assert.equal(bad.id, "s5");
  assert.match(String(bad.error), /seleccion\.idea_original.*no trae el campo «idea_original» \(trajo: sin_nueva\)/);
  assert.ok(!rec.steps.some(s => s.id === "s9"));
});
