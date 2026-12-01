/**
 * «En paralelo» (2026-11-21): ramas que corren a la vez, con el motor real (FlowRunner con el doble de vscode).
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FlowRunner } from "../src/runner/engine";
import { datosFaltantes, mensajeFaltantes } from "../src/runner/vacio";
import { validateFlow, sugerenciasFlujo } from "../src/agent/contract";
import { Candados, recursoDe, sugerirParalelos, validarParalelos, paraleloQueContiene } from "../src/runner/paralelo";
import { EventEmitter, hooks } from "./vscode-stub";
import type { Bot, FlowTemplate, RunRecord, Step } from "../src/types";

type S = Record<string, unknown>;
const T0 = { id: "t", kind: "trigger", title: "Iniciar", trigger: "manual" };
const tplDe = (steps: S[]) => ({ schema: "pradera.flow/1", id: "par", name: "Par", version: 1, steps: [T0, ...steps] }) as unknown as FlowTemplate;
const espera = (id: string, ms: number, more: S = {}) => ({ id, kind: "logic", title: id, op: "wait", ms, ...more });
const set = (id: string, value: unknown, more: S = {}) => ({ id, kind: "logic", title: id, op: "set", value, ...more });
const par = (ramas: Array<[string, string]>, luego: string, more: S = {}) => ({ id: "p", kind: "logic", title: "En paralelo", op: "paralelo", ramas: ramas.map(([label, desde]) => ({ label, desde })), luego, ...more });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function mundo(steps: S[], o: { conns?: S } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-paralelo-"));
  let tpl = tplDe(steps);
  const bot: Bot = { schema: "pradera.bot/1", id: "bp", name: "par", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "fake", vars: {}, template: { id: "par", version: 1 } };
  const recs: RunRecord[] = [];
  const store = { get bots() { return [bot]; }, bot: (id: string) => (id === bot.id ? bot : undefined), template: () => tpl, onChange: new EventEmitter<void>().event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async (x: RunRecord) => { recs.push(x); }, secretValues: () => [], webhookToken: async () => undefined };
  const runner = new FlowRunner(store as never, (o.conns ?? { run: async () => "[]" }) as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(dir, "motor"), undefined, undefined, { autoPoll: false } as never, undefined as never);
  const inicios: Record<string, number> = {}, fines: Record<string, number> = {}, pasos: Array<{ id: string; status: string; rama?: string }> = [];
  runner.onEvent(e => { if (e.type === "run:step") { const id = e.step.id; pasos.push({ id, status: e.status, ...(e.rama ? { rama: e.rama } : {}) }); if (e.status === "start") inicios[id] = (inicios[id] ?? 0) + 1; else fines[id] = Date.now(); } });
  return { dir, runner, inicios, fines, pasos, cambiar: (s: S[]) => { tpl = tplDe(s); }, run: async () => { const n = recs.length; await runner.run("bp", { type: "manual" } as never); return recs[n]; } };
}

test("3 ramas con demoras corren en ~max(demora), no en la suma; fusión de saveAs y registro por rama", async () => {
  const m = mundo([
    par([["A", "a1"], ["B", "b1"], ["C", "c1"]], "fin", { saveAs: "par" }),
    espera("a1", 300), set("a2", "imagenes", { saveAs: "imgs" }),
    espera("b1", 300), set("b2", "musica", { saveAs: "musica" }),
    espera("c1", 300), set("c2", "efectos", { saveAs: "sfx" }),
    set("fin", "{{steps.imgs}}+{{steps.musica}}+{{steps.sfx}}", { saveAs: "todo" }),
  ]);
  const t0 = Date.now(), rec = await m.run(), ms = Date.now() - t0;
  assert.equal(rec.ok, true, rec.error);
  assert.ok(ms < 750, `tardó ${ms} ms (en fila serían ≥ 900)`);
  const fin = rec.steps.find(s => s.id === "fin")!;
  assert.equal(fin.output, "imagenes+musica+efectos");
  // el paralelo va primero; cada tarjeta de rama lleva su rama; las ramas no corren en fila (a2 no está antes que b1)
  assert.equal(rec.steps[1].id, "p");
  assert.deepEqual(rec.steps.filter(s => s.rama).map(s => `${s.rama}:${s.id}`).sort(), ["A:a1", "A:a2", "B:b1", "B:b2", "C:c1", "C:c2"]);
  assert.deepEqual(rec.steps.slice(2, 5).map(s => s.id).sort(), ["a1", "b1", "c1"]);   // por hora de inicio: las tres esperas arrancaron juntas
  assert.deepEqual(JSON.parse(rec.steps[1].output!).ramas.map((x: { label: string; ok: boolean }) => [x.label, x.ok]), [["A", true], ["B", true], ["C", true]]);
  assert.equal(m.inicios.fin, 1);
  assert.equal(m.inicios.b1, 1);         // ninguna rama se recorrió dos veces (ni en fila después del paralelo)
});

test("max limita cuántas ramas van a la vez", async () => {
  const m = mundo([par([["A", "a"], ["B", "b"], ["C", "c"]], "fin", { max: 1 }), espera("a", 150), espera("b", 150), espera("c", 150), set("fin", "ok")]);
  const t0 = Date.now(), rec = await m.run();
  assert.equal(rec.ok, true, rec.error); assert.ok(Date.now() - t0 >= 430);
});

test("validación: mismo saveAs en dos ramas, lectura cruzada, rama que salta afuera, a otra rama, anidado > 2", () => {
  const v = (steps: S[]) => validateFlow(tplDe(steps)) ?? "";
  assert.equal(v([par([["A", "a"], ["B", "b"]], "fin"), set("a", "1", { saveAs: "x" }), set("b", "2", { saveAs: "y" }), set("fin", "{{steps.x}}{{steps.y}}")]), "");
  assert.match(v([par([["A", "a"], ["B", "b"]], "fin"), set("a", "1", { saveAs: "x" }), set("b", "2", { saveAs: "x" }), set("fin", "{{steps.x}}")]), /guardan las dos «x»/);
  assert.match(v([par([["A", "a"], ["B", "b"]], "fin"), set("a", "1", { saveAs: "x" }), set("b", "{{steps.x}}", { saveAs: "y" }), set("fin", "{{steps.y}}")]), /lee \{\{steps\.x\}\}, que produce la rama «A».*Muévela después de «fin»/);
  assert.match(v([set("antes", "0"), par([["A", "a"], ["B", "b"]], "fin"), set("a", "1", { next: "antes" }), set("b", "2"), set("fin", "3")]), /sale a «antes».*fuera de la rama/);
  assert.match(v([par([["A", "a"], ["B", "b"]], "fin"), set("a", "1"), set("a2", "1", { next: "b" }), set("b", "2"), set("fin", "3")]), /salta a «b», que es el comienzo de otra rama/);
  assert.match(v([par([["A", "a"], ["B", "b"]], "fin"), set("a", "1"), set("b", "2"), set("fin", "3"), set("despues", "4"), set("x", "5")].map(s => s.id === "a" ? { ...s, next: "despues" } : s)), /sale a «despues»/);
  assert.match(v([par([["A", "a"]], "fin"), set("a", "1"), set("fin", "3")]), /al menos 2 ramas/);
  assert.match(v([par([["A", "a"], ["B", "nada"]], "fin"), set("a", "1"), set("fin", "3")]), /tarjeta inexistente \("nada"\)/);
  // anidado: 2 niveles sí, 3 no
  const q = (id: string, ramas: Array<[string, string]>, luego: string) => ({ ...par(ramas, luego), id, title: id });
  const dos = [par([["A", "q"], ["B", "b"]], "fin"), q("q", [["A1", "q1"], ["A2", "q2"]], "qf"), set("q1", "1"), set("q2", "2"), set("qf", "3"), set("b", "4"), set("fin", "5")];
  assert.equal(v(dos), "");
  const tres = [par([["A", "q"], ["B", "b"]], "fin"), q("q", [["A1", "r"], ["A2", "q2"]], "qf"), q("r", [["X", "r1"], ["Y", "r2"]], "rf"), set("r1", "1"), set("r2", "2"), set("rf", "3"), set("q2", "2"), set("qf", "3"), set("b", "4"), set("fin", "5")];
  assert.match(v(tres), /más de 2 niveles/);
  assert.equal(paraleloQueContiene(dos as unknown as Step[], "q1"), "p");
});

test("rama falla con «detener»: corta las demás y el paso falla con el motivo de la rama", async () => {
  const m = mundo([par([["A", "a1"], ["B", "b1"]], "fin"), espera("a1", 100), set("a2", "dato: {{steps.nunca.x}}", { saveAs: "malo" }), espera("b1", 300), espera("b2", 300), set("fin", "ok")]);
  const t0 = Date.now(), rec = await m.run();
  assert.equal(rec.ok, false);
  assert.match(rec.error!, /^Rama «A»: «a2» no corrió/);
  assert.ok(Date.now() - t0 < 550, "la rama B se cortó antes de su segunda espera");
  assert.equal(m.inicios.b2, undefined); assert.equal(m.inicios.fin, undefined);
  assert.equal(rec.retomable, true);
});

test("rama falla con «seguir»: las demás terminan, el paso informa, y quien lee lo que no dejó la rama caída frena con ese motivo", async () => {
  const pasos = (fin: S) => [par([["A", "a1"]  , ["B", "b1"]], "fin", { alFallar: "seguir" }), set("a1", "dato: {{steps.nunca.x}}", { saveAs: "ia" }), espera("b1", 50), set("b2", "bien", { saveAs: "musica" }), fin];
  const m = mundo(pasos(set("fin", "{{steps.musica}}", { saveAs: "todo" })));
  const rec = await m.run();
  assert.equal(rec.ok, true, rec.error);
  const salida = JSON.parse(rec.steps.find(s => s.id === "p")!.output!);
  assert.deepEqual(salida.ramas.map((x: { label: string; ok: boolean }) => [x.label, x.ok]), [["A", false], ["B", true]]);
  assert.equal(rec.steps.find(s => s.id === "fin")!.output, "bien");
  m.cambiar(pasos(set("fin", "{{steps.ia}}", { saveAs: "todo" })));
  const rec2 = await m.run();
  assert.equal(rec2.ok, false);
  assert.match(rec2.error!, /lee \{\{steps\.ia\}\}, que debía dejar la rama «A».*falló/);
});

test("guardia en el motor: una rama que lee lo que produce otra frena (el motor revisa el paralelo antes de correrlo; la guardia de datos también frena)", async () => {
  const bloq = new Map([["x", "que produce la rama «A» de «En paralelo», y las ramas corren a la vez: es una dependencia oculta. Mueve esta tarjeta después de «luego» (fin)"]]);
  const f = datosFaltantes({ value: "{{steps.x}}" }, { x: "valor de una vuelta anterior" }, [], undefined, bloq);
  assert.deepEqual(f.map(z => z.motivo), ["otra-rama"]);
  assert.match(mensajeFaltantes(f, "b2"), /«b2» no corrió: lee \{\{steps\.x\}\}, que produce la rama «A».*Mueve esta tarjeta después de «luego» \(fin\)/);
  assert.deepEqual(datosFaltantes({ value: "{{steps.x?}}" }, {}, [], undefined, bloq), []);
  const m = mundo([par([["A", "a"], ["B", "b1"]], "fin"), set("a", "1", { saveAs: "x" }), espera("b1", 30), set("b2", "{{steps.x}}"), set("fin", "ok")]);
  const rec = await m.run();
  assert.equal(rec.ok, false);
  assert.match(rec.error!, /lee \{\{steps\.x\}\}, que produce la rama «A».*Muévela después de «fin»/);
  assert.equal(m.inicios.a, undefined);   // no corrió nada de las ramas
});

test("cancelar corta todas las ramas, también una aprobación abierta", async () => {
  hooks.answer = () => new Promise(() => {});               // nadie contesta
  try {
    const m = mundo([par([["A", "a"], ["B", "b1"]], "fin"), { id: "a", kind: "logic", title: "¿Sigo?", op: "approve", message: "x", timeout: 30 }, espera("b1", 200), espera("b2", 200), espera("b3", 200), set("fin", "ok")]);
    const t0 = Date.now(), corriendo = m.run();
    await sleep(120); m.runner.cancel("bp");
    const rec = await corriendo;
    assert.equal(rec.ok, false); assert.match(rec.error!, /Detenido por la persona/);
    assert.ok(Date.now() - t0 < 700, `tardó ${Date.now() - t0} ms`);
    assert.equal(m.inicios.b2, undefined); assert.equal(m.inicios.fin, undefined);
  } finally { hooks.answer = undefined; }
});

test("aprobación en una rama no frena a la otra", async () => {
  hooks.answer = (_l, msg) => (/Publicar/.test(msg) ? sleep(600).then(() => "Aprobar") : undefined);
  try {
    const m = mundo([par([["A", "a"], ["B", "b1"]], "fin"), { id: "a", kind: "logic", title: "¿Publico?", op: "approve", message: "Publicar", timeout: 30, saveAs: "ok" }, espera("b1", 150), espera("b2", 150), set("fin", "{{steps.ok.aprobado}}")]);
    const t0 = Date.now(), rec = await m.run();
    assert.equal(rec.ok, true, rec.error);
    assert.ok(m.fines.b2 < m.fines.a, "la rama B terminó mientras A esperaba la aprobación");
    assert.ok(Date.now() - t0 < 1000);
    assert.equal(rec.steps.find(s => s.id === "fin")!.output, "true");
  } finally { hooks.answer = undefined; }
});

test("candado de recurso: dos IA locales en ramas distintas van de a una; dos en la nube, a la vez", async () => {
  for (const [base, minimo, maximo] of [["http://localhost:11434/v1", 580, 2000], ["https://api.ejemplo.com/v1", 0, 520]] as const) {
    let vivas = 0, pico = 0;
    const conns = { get: (id: string) => ({ id, type: "cloud", baseUrl: base }), run: async () => { vivas++; pico = Math.max(pico, vivas); await sleep(300); vivas--; return "listo"; } };
    const m = mundo([par([["A", "a"], ["B", "b"]], "fin"), { id: "a", kind: "llm", title: "a", prompt: "x", engine: "local", saveAs: "ta" }, { id: "b", kind: "llm", title: "b", prompt: "y", engine: "local", saveAs: "tb" }, set("fin", "{{steps.ta}}{{steps.tb}}")], { conns });
    const t0 = Date.now(), rec = await m.run(), ms = Date.now() - t0;
    assert.equal(rec.ok, true, rec.error);
    assert.ok(ms >= minimo && ms < maximo, `${base}: ${ms} ms`);
    assert.equal(pico, base.includes("localhost") ? 1 : 2);
  }
  // la imagen local y el navegador también son exclusivos
  assert.equal(recursoDe({ id: "i", kind: "localimage", title: "i" } as never), "gpu");
  assert.equal(recursoDe({ id: "n", kind: "browser", title: "n", perfil: "ventas" } as never), "navegador:ventas");
  assert.equal(recursoDe({ id: "w", kind: "web", title: "w", op: "text" } as never), undefined);
  const c = new Candados(), orden: string[] = [];
  await Promise.all(["1", "2"].map(n => c.con("gpu", async () => { orden.push("in" + n); await sleep(50); orden.push("out" + n); })));
  assert.deepEqual(orden, ["in1", "out1", "in2", "out2"]);
});

test("retomar tras fallo de rama: la rama que terminó no se repite; la que falló sigue desde su tarjeta", async () => {
  const archivo = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pradera-par-ret-")), "dato.txt");
  const m = mundo([par([["A", "a"], ["B", "b1"]], "fin"), set("a", "hecho-a", { saveAs: "ra" }), set("b1", "antes", { saveAs: "rb1" }), { id: "b2", kind: "fs", title: "Leer", op: "read", path: archivo, saveAs: "leido" }, set("fin", "{{steps.ra}}|{{steps.rb1}}|{{steps.leido}}", { saveAs: "todo" })]);
  const r1 = await m.run();
  assert.equal(r1.ok, false); assert.equal(r1.retomable, true);
  assert.deepEqual([m.inicios.a, m.inicios.b1, m.inicios.b2], [1, 1, 1]);
  fs.writeFileSync(archivo, "contenido");
  const r = await m.runner.retomar("bp", r1.id);
  assert.equal(r.ejecutada, true, r.error ?? JSON.stringify(r.plan));
  const r2 = (m.runner as unknown as { lastRec: Map<string, RunRecord> }).lastRec.get("bp")!;
  assert.equal(r2.ok, true, r2.error);
  assert.deepEqual([m.inicios.a, m.inicios.b1, m.inicios.b2, m.inicios.fin], [1, 1, 2, 1]);   // a y b1 no se repitieron
  assert.equal(r2.steps.find(s => s.id === "fin")!.output, "hecho-a|antes|contenido");
});

test("sugerencias: tarjetas lentas independientes en fila se sugieren; las que leen a otra no", () => {
  const steps = [T0, { id: "w1", kind: "web", title: "Fuente 1", op: "text", url: "a", saveAs: "f1" }, { id: "w2", kind: "web", title: "Fuente 2", op: "text", url: "b", saveAs: "f2" }, { id: "w3", kind: "web", title: "Fuente 3", op: "text", url: "c", saveAs: "f3" },
    { id: "r", kind: "llm", title: "Resumen", prompt: "{{steps.f1}} {{steps.f2}} {{steps.f3}}" }] as unknown as Step[];
  assert.deepEqual(sugerirParalelos(steps).map(x => x.ids), [["w1", "w2", "w3"]]);
  assert.match(sugerenciasFlujo(tplDe(steps.slice(1) as never))[0], /«Fuente 1», «Fuente 2» y «Fuente 3».*«En paralelo»/);
  assert.equal(validarParalelos(steps), null);
});

test("el evento run:step trae la rama en que corre cada tarjeta (el lienzo enciende a la vez las ramas activas); fuera de un paralelo no la trae", async () => {
  const m = mundo([
    set("antes", 1),
    par([["Imágenes", "a1"], ["Música", "b1"]], "fin"),
    espera("a1", 120), set("a2", "x", { saveAs: "x" }),
    espera("b1", 120),
    set("fin", "listo"),
  ]);
  try {
    await m.run();
    const de = (id: string, status: string) => m.pasos.find(x => x.id === id && x.status === status);
    assert.deepEqual([de("a1", "start")?.rama, de("a2", "start")?.rama, de("b1", "start")?.rama], ["Imágenes", "Imágenes", "Música"]);
    assert.deepEqual([de("a1", "ok")?.rama, de("b1", "ok")?.rama], ["Imágenes", "Música"], "el «terminó» también dice de qué rama es (así se apaga solo esa)");
    assert.equal(de("antes", "start")?.rama, undefined);
    assert.equal(de("p", "start")?.rama, undefined);
    assert.equal(de("fin", "start")?.rama, undefined);
    const ia = m.pasos.findIndex(x => x.id === "a1" && x.status === "start"), ib = m.pasos.findIndex(x => x.id === "b1" && x.status === "start"), fa = m.pasos.findIndex(x => x.id === "a1" && x.status === "ok");
    assert.ok(ia >= 0 && ib >= 0 && ib < fa, "la segunda rama empieza antes de que termine la primera: corren a la vez");
  } finally { fs.rmSync(m.dir, { recursive: true, force: true }); }
});
