import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { FlowRunner, implicitWriteOf } from "../src/runner/engine";
import { ObservacionLamina, componerFicha } from "../src/runner/fichaDidactica";
import { buscarRedactorLamina } from "../src/runner/laminaVuelta";
import { planificar, recuperarPuntoDeRetomaFallida } from "../src/runner/retomar";
import { Store } from "../src/store";
import type { FlowTemplate, Step } from "../src/types";

async function probar() {
  const temp = await fs.realpath(os.tmpdir());
  const dir = await fs.mkdtemp(path.join(temp, "pradera-retoma-lunita-"));
  const estado = new Map<string, unknown>();
  const store = new Store({
    globalStorageUri: { fsPath: dir },
    globalState: { get: (k: string, d: unknown) => estado.get(k) ?? d, update: async (k: string, v: unknown) => { estado.set(k, v); } },
    secrets: { get: async () => undefined },
  } as never);
  const inicio: Step = { id: "inicio", kind: "trigger", title: "Inicio", trigger: "manual" };
  const preparar: Step = { id: "preparar", kind: "logic", op: "set", title: "Preparar un dato", value: "dato guardado", saveAs: "dato" };
  const llamada: Step = { id: "leccion-del-dia", kind: "logic", op: "call", title: "Preparar lección", flow: "lecciones", input: "{{steps.dato}}", saveAs: "leccion" };
  const redactorNoticias: Step = { id: "redactar", kind: "llm", title: "Redactar noticia", prompt: "Noticia", saveAs: "editorial" };
  const redactorLecciones: Step = { id: "redactar", kind: "llm", title: "Redactar lección", prompt: "Lección", saveAs: "editorial" };
  const tpl: FlowTemplate = {
    schema: "pradera.flow/1", id: "lunita-ia-explicada", name: "Lunita", version: 20, steps: [inicio, preparar, llamada],
    flows: [
      { id: "noticias", name: "Noticias", steps: [inicio, preparar, llamada, redactorNoticias] },
      { id: "lecciones", name: "Lecciones", steps: [inicio, { id: "consulta", kind: "http", method: "GET", title: "Leer", url: "http://127.0.0.1:41419/dato", saveAs: "dato" }, { id: "fin", kind: "logic", op: "return", title: "Entregar", value: "{{trigger.body}}" }, redactorLecciones] },
    ],
  };
  llamada.next = null;
  const anteriorFetch = globalThis.fetch;
  let visitas = 0;
  globalThis.fetch = (async () => new Response(++visitas === 1 ? "fallo sintético" : "ok", { status: visitas === 1 ? 500 : 200 })) as typeof fetch;
  const runner = new FlowRunner(store, {} as never, { appendLine() {}, show() {} } as never, dir, undefined, undefined, { autoPoll: false });
  try {
    await store.saveTemplates([tpl]);
    const bot = await store.addBot({ kind: "robot", name: "Lunita", template: { id: tpl.id, version: tpl.version }, vars: {} });
    await runner.run(bot.id, { type: "manual" }, "noticias");
    const [punto] = await runner.puntos(bot.id);
    assert.equal(punto?.fallo.stepId, llamada.id);
    const reintento = { ...punto, at: new Date(Date.parse(punto.at) + 1000).toISOString(), hechas: [], fallo: { ...punto.fallo, mensaje: "La tarjeta desde la que se quería retomar ya no está en el flujo" } };
    assert.equal(recuperarPuntoDeRetomaFallida(reintento, [punto]), punto);
    assert.equal(recuperarPuntoDeRetomaFallida(reintento, [punto, { ...punto, id: "ambiguo" }]), reintento);
    const tplConEfecto = structuredClone(tpl);
    tplConEfecto.flows![1].steps.push({ id: "enviar", kind: "notify", title: "Publicar", message: "texto", channel: "linkedin" });
    assert.equal(planificar(punto, tplConEfecto, { saleATerceros: implicitWriteOf }).tipo, "confirmar");
    assert.equal(planificar(punto, tplConEfecto, { saleATerceros: implicitWriteOf, confirmado: true }).tipo, "ok");
    assert.equal((await runner.retomar(bot.id, punto.id)).ejecutada, true);
    const [corrida] = await store.runs(bot.id);
    assert.equal(corrida.ok, true);
    assert.equal(visitas, 2);
    assert.equal(corrida.steps.some(s => s.id === preparar.id), false);
    assert.match(corrida.steps.find(s => s.id === llamada.id)?.output ?? "", /dato guardado/);
    assert.equal(buscarRedactorLamina(tpl.flows!, "lecciones", "{{steps.editorial}}"), redactorLecciones);
    assert.equal(buscarRedactorLamina(tpl.flows!, "otro", "{{steps.editorial}}"), undefined);
    assert.throws(() => componerFicha({ temaVisual: "" }), ObservacionLamina);
    console.log("13 comprobaciones de reanudación y lámina correctas");
  } finally {
    runner.dispose();
    globalThis.fetch = anteriorFetch;
    const realDir = await fs.realpath(dir);
    if (path.dirname(realDir) === temp && path.basename(realDir).startsWith("pradera-retoma-lunita-")) {
      await fs.rm(realDir, { recursive: true, force: true });
    }
  }
}

void probar().catch(e => { console.error(e); process.exitCode = 1; });
