/** 0.37.11: el agente lee y repara una plantilla grande POR PARTES (índice, leer un paso, reemplazar un paso) por el servidor MCP real. Plantilla real de lunita: 5 flujos. */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ServidorHerramientas, MAX_RESULTADO, type DepsHerramientas } from "../src/mcpPradera";
import { indicePlantilla, buscarPaso, reemplazarPaso } from "../src/plantillaPartes";
import { HERRAMIENTAS_PRADERA } from "../src/runner/perfilAgente";
import { flowsOf, type FlowTemplate } from "../src/types";

const real = JSON.parse(fs.readFileSync(path.join(__dirname, "../../test/fixtures/lunita-copia-estado-real.json"), "utf8")) as { templates: FlowTemplate[] };
const LUNITA = real.templates.find(t => t.id === "lunita-ia-explicada")!;
const pasos = (t: FlowTemplate) => flowsOf(t).flatMap(f => f.steps.map(s => ({ f: f.id, s })));

test("la plantilla real de lunita no cabe en una respuesta (era el corte tras «redactar»)", () => {
  assert.equal(flowsOf(LUNITA).length, 5); assert.ok(JSON.stringify(LUNITA, null, 1).length > MAX_RESULTADO * 3);
});
test("índice: cada flujo y cada paso (id · tipo · título) en una respuesta corta", () => {
  const ix = indicePlantilla(LUNITA);
  assert.ok(ix.length < MAX_RESULTADO, `el índice mide ${ix.length}`);
  for (const f of flowsOf(LUNITA)) assert.ok(ix.includes(`(id ${f.id})`), f.id);
  for (const { s } of pasos(LUNITA)) assert.ok(ix.includes(` ${s.id} · ${s.kind} · `), s.id);
});
test("buscarPaso / reemplazarPaso: solo cambia ese paso; el id, el orden y los demás pasos quedan iguales; errores claros", () => {
  const { f, s } = pasos(LUNITA).find(x => x.s.kind !== "trigger")!;
  assert.equal(buscarPaso(LUNITA, s.id, f).ok, true);
  assert.match((buscarPaso(LUNITA, "no-existe") as { error: string }).error, /No existe el paso/);
  assert.match((buscarPaso(LUNITA, s.id, "flujo-que-no-esta") as { error: string }).error, /No existe el flujo/);
  const r = reemplazarPaso(LUNITA, s.id, { ...s, title: "Reparado por el agente" }, f);
  assert.ok(r.ok); if (!r.ok) return;
  const antes = pasos(LUNITA), despues = pasos(r.plantilla);
  assert.deepEqual(despues.map(x => x.s.id), antes.map(x => x.s.id));
  assert.deepEqual(despues.filter((x, i) => JSON.stringify(x.s) !== JSON.stringify(antes[i].s)).map(x => [x.s.id, x.s.title]), [[s.id, "Reparado por el agente"]]);
  assert.match((reemplazarPaso(LUNITA, s.id, { ...s, id: "otro" }, f) as { error: string }).error, /conserva su id/);
  assert.match((reemplazarPaso(LUNITA, s.id, "no objeto", f) as { error: string }).error, /objeto/);
  assert.equal(JSON.stringify(LUNITA).includes("Reparado por el agente"), false, "no debe mutar la original");
});
test("por el servidor MCP real: leer_plantilla grande devuelve el índice; leer_paso y reemplazar_paso reparan sin recibir todo", async () => {
  const guardadas: FlowTemplate[] = [];
  const falla = () => { throw new Error("no se usa"); };
  const deps = { plantillas: () => [], plantilla: (id: string) => (id === LUNITA.id ? (guardadas.at(-1) ?? LUNITA) : undefined), guardarPlantilla: async (f: FlowTemplate) => { const g = { ...f, version: (guardadas.at(-1) ?? LUNITA).version + 1 }; guardadas.push(g); return g; },
    validar: (f: unknown) => ((f as FlowTemplate)?.schema === "pradera.flow/1" ? null : "falta schema"), catalogo: () => "", codigoSinAprobar: () => [], conexiones: () => [], cuentas: async () => [], variables: () => [], secretos: async () => [],
    explorar: falla, pedirDatos: falla, probar: falla, ejecutar: falla, ultimaEjecucion: falla, aprobar: falla } as unknown as DepsHerramientas;
  const srv = new ServidorHerramientas(deps); await srv.iniciar();
  try {
    const ses = srv.abrirSesion({ uso: "chat", conv: 1, permitidas: [...HERRAMIENTAS_PRADERA] });
    const c = new Client({ name: "prueba", version: "1" }); await c.connect(new StreamableHTTPClientTransport(new URL(srv.url), { requestInit: { headers: { Authorization: "Bearer " + ses.token } } }));
    const txt = (r: unknown) => ((r as { content: Array<{ text: string }> }).content ?? []).map(x => x.text).join("\n");
    const llamar = (name: string, args: Record<string, unknown>) => c.callTool({ name, arguments: args });
    assert.deepEqual(["indice_plantilla", "leer_paso", "reemplazar_paso"].filter(n => !(HERRAMIENTAS_PRADERA as readonly string[]).includes(n)), []);
    const grande = txt(await llamar("leer_plantilla", { id: LUNITA.id }));
    assert.match(grande, /es grande/); assert.match(grande, /Flujo «/); assert.ok(grande.length < MAX_RESULTADO);
    const ultimo = pasos(LUNITA).at(-1)!, destino = pasos(LUNITA).filter(x => x.s.kind !== "trigger").at(-1)!;
    assert.ok(txt(await llamar("indice_plantilla", { id: LUNITA.id })).includes(` ${ultimo.s.id} · `), "el índice llega hasta el ÚLTIMO paso");
    const uno = JSON.parse(txt(await llamar("leer_paso", { id: LUNITA.id, paso: destino.s.id, flujo: destino.f })));
    assert.equal(uno.id, destino.s.id);
    const ok = txt(await llamar("reemplazar_paso", { id: LUNITA.id, paso: destino.s.id, flujo: destino.f, valor: { ...uno, title: "Último paso reparado" } }));
    assert.match(ok, new RegExp(`versión ${LUNITA.version + 1}`)); assert.equal(guardadas.length, 1);
    assert.equal(pasos(guardadas[0]).find(x => x.s.id === destino.s.id && x.f === destino.f)!.s.title, "Último paso reparado");
    const mal = (await llamar("reemplazar_paso", { id: LUNITA.id, paso: "no-existe", valor: { kind: "logic" } })) as { isError?: boolean };
    assert.equal(mal.isError, true); assert.equal(guardadas.length, 1, "un paso inexistente no guarda nada");
  } finally { await srv.cerrar(); }
});
