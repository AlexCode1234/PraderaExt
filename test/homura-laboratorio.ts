import { strict as assert } from "node:assert";
import { test } from "node:test";
import { actualizarEditorialTuCanal, DUDAS_A_LA_VOZ } from "../src/editorialTuCanal";
import { REGLAS_NARRATIVAS, VOZ_FIRME } from "../src/runner/guionEditorial";
import type { FlowTemplate, Step } from "../src/types";
import { laboratorioEditorial } from "../src/runner/laboratorioEditorial";
import { dividirSalida } from "../webview/lienzoOps";
import { validarParalelos } from "../src/runner/paralelo";
import { idsSkillsAnimacion, skillsDeDirector } from "../src/agent/contextoCapacidades";

test("un cliente conectado descubre y verifica una receta nueva en el servidor de ejemplo", async () => {
  const r = await laboratorioEditorial({titulo:"Skills de Claude por MCP"}, null);
  assert.equal(r.estado, "ejecutado");
  assert.deepEqual(r.salida, {antes:0, despues:1, instruccion:"Agrupa los pedidos por estado y cuenta los pendientes.", integridad:true});
});
test("el cuaderno conserva un resultado discordante y distingue la falta de una prueba aplicable", async () => {
  const r = await laboratorioEditorial({}, {tipo:"umbral",pregunta:"¿Cuántos exceden o igualan 20 ms?",unidad:"ms",valores:[10,20,30],umbral:20,esperado:1,alcance:"Ejemplo sintético."});
  assert.equal(r.salida, 2); assert.equal(r.coincide, false);
  assert.equal((await laboratorioEditorial({}, "esto no es JSON")).estado, "sin-prueba-aplicable");
  const v = await laboratorioEditorial({}, {tipo:"vectores",consulta:[1,0],documentos:[{nombre:"A",vector:[0,1]},{nombre:"B",vector:[1,0]}],esperado:"B"});
  assert.equal(v.coincide, true);
});
const accion = (id:string): Step => ({id,kind:"logic",op:"set",title:id,value:id});
test("al dividir una salida condicional la otra mantiene su continuación implícita", () => {
  const original: Step[] = [{id:"t",kind:"trigger",title:"inicio",trigger:"manual"},{id:"p",kind:"logic",op:"if",title:"condición",expr:"true",then:null},accion("fin")];
  const r = dividirSalida(original,"p","then",accion("a"),accion("b"));
  assert.ok(r.ok); assert.equal(validarParalelos(r.steps), null);
  assert.equal(original[1].next,undefined); assert.equal(r.steps[1].next,"fin");
  const join = r.steps.find(s => s.title === "Reunir resultados");
  assert.equal(join?.next,null);
  const t = dividirSalida(original,"t","next",accion("a"),accion("b"));
  assert.ok(t.ok); assert.equal(t.steps.find(s=>s.title === "Reunir resultados")?.next,"p");
});
test("la dirección de arte y el animador reciben sus recetas en las escenas ilustradas", () => {
  assert.ok(skillsDeDirector("produccion-arte").includes("manga-luz-compartida"));
  assert.ok(idsSkillsAnimacion("Plano manga con micrófono").includes("animacion-manga-planos"));
  assert.ok(!idsSkillsAnimacion("Gráfico de barras").includes("animacion-manga-planos"));
});

test("la reserva del episodio ejecuta cien intentos concurrentes y admite un solo titular", async () => {
  const url = "https://aws.amazon.com/blogs/compute/handling-large-volume-of-transactions-with-aws-lambda-managed-instances/";
  const r = await laboratorioEditorial({ url }, null);
  assert.equal(r.estado, "ejecutado");
  assert.deepEqual(r.entrada, { asiento: "A-12", solicitudes: 100 });
  assert.equal(r.salida.aceptadas, 1);
  assert.equal(r.salida.rechazadas, 99);
  assert.ok(Number(r.salida.titular) >= 1 && Number(r.salida.titular) <= 100);
});

test("la voz editorial migra en las dos plantillas elegidas y respeta las personalizaciones", () => {
  const liz = "F3pPb09f6SpwgQJHax6h";
  const elegida = "VVBVYefvg7r5n2yHrobQ";
  for (const [id, voz, esperada] of [
    ["video-diario-tecnologia", liz, elegida], ["canelo-arquitectura", liz, elegida],
    ["bruno-taller", liz, liz], ["canelo-arquitectura", "personalizada", "personalizada"],
  ]) {
    const plantilla = { id, version: 1, vars: { VOZ_HOMURA: { default: voz } },
      flows: [{ id: "principal", steps: [{ kind: "director", serie: "homura-noticias" }] }],
    } as unknown as FlowTemplate;
    const actualizada = actualizarEditorialTuCanal(plantilla)!;
    assert.equal(actualizada.vars!.VOZ_HOMURA.default, esperada);
    assert.equal(actualizarEditorialTuCanal(actualizada), undefined);
    assert.equal(plantilla.vars!.VOZ_HOMURA.default, voz);
  }
});

test("las plantillas editoriales dejan de pedir dudas en la locución y conservan el rigor en el texto escrito", () => {
  const viejas = DUDAS_A_LA_VOZ.map(([antes]) => antes);
  const plantilla = { id: "bruno-taller", version: 3, flows: [{ id: "principal", steps: [
    { id: "disenar-lab", kind: "ai", prompt: 'Diseña {"tipo":"umbral","alcance":"qué enseña y qué queda por comprobar"}.' },
    { id: "x4", kind: "ai", prompt: viejas.slice(0, 7).join(" ") },
    { id: "t1", kind: "ai", prompt: "Escribe la publicación." },
    { id: "producir", kind: "director", serie: "homura-noticias", tono: "Abre con una pregunta." + viejas.slice(8).join(" ") },
  ] }] } as unknown as FlowTemplate;
  const nueva = actualizarEditorialTuCanal(plantilla)!;
  const pasos = nueva.flows![0].steps as unknown as Array<{ id: string; prompt?: string; tono?: string }>;
  const texto = pasos.map(s => (s.prompt ?? "") + (s.tono ?? "")).join("\n");
  for (const frase of viejas) assert.equal(texto.includes(frase.trim()), false, frase);
  assert.match(pasos.find(s => s.id === "x4")!.prompt!, /«Notas de rigor».*nunca la locución/);
  assert.equal(pasos.find(s => s.id === "t1")!.prompt!.includes("DOS CAPAS"), false);
  const tono = pasos.find(s => s.id === "producir")!.tono!;
  assert.equal(tono.split(VOZ_FIRME).length, 2);
  assert.match(tono, /idea central dicha en una frase afirmativa/);
  assert.equal(nueva.version, 4);
  assert.equal(actualizarEditorialTuCanal(nueva), undefined);
});
test("sin prueba aplicable, el cuaderno pide contar la fuente y no narrar la falta de prueba", async () => {
  const r = await laboratorioEditorial({ titulo: "Un modelo nuevo" }, { tipo: "documental", buscar: "demo" }) as { estado: string; alcance: string };
  assert.equal(r.estado, "sin-prueba-aplicable");
  assert.match(r.alcance, /hecho de la fuente.*no narres que faltó una prueba/);
  assert.match(REGLAS_NARRATIVAS, /nunca narran el proceso de producción ni lo que no se probó/);
});
