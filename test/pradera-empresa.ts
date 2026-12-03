import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { consultarCapacidades, skillsParaPaso } from "../src/agent/contextoCapacidades";
import { validateFlow } from "../src/agent/contract";
import { guardarBorradorSkill, loadSkills } from "../src/agent/skills";
import { cardOf, CARDS, newStep } from "../src/catalog";
import { servidoresParaObjetivo, MCP_PRESETS } from "../src/runner/mcp";
import { pasoHiggsCli } from "../src/runner/higgsCliPaso";

test("carga de fábrica con descubrimiento paginado y un máximo de tres recetas por paso", async () => {
  const skills = await loadSkills("skills", "test/no-hay-skills");
  const p = skillsParaPaso(skills, "Correlaciona un problema de Dynatrace consultando DQL");
  assert.equal(p[0]?.id, "dynatrace-incidentes");
  assert.ok(p.length <= 3);
  const d = { skills: async () => skills, servidores: () => [], herramientas: async () => [] };
  const p1 = JSON.parse(await consultarCapacidades(d, {}, []));
  const p2 = JSON.parse(await consultarCapacidades(d, { pagina: p1.siguientePagina }, []));
  assert.equal(p1.totalSkills, skills.length);
  assert.equal(p2.pagina, 2);
  assert.equal(p1.skills.filter((a: {id: string}) => p2.skills.some((b: {id: string}) => a.id === b.id)).length, 0);
  assert.ok(skills.some(s => s.id === "blender-modelado-escenarios" && s.triggers.includes("modelado 3d")));
});

test("Objetivo activa por tema solo los MCP pertinentes y respeta la configuración previa", () => {
  const e = Object.fromEntries(MCP_PRESETS.filter(p => ["dynatrace", "aws-cloudwatch", "aws-dynamodb"].includes(p.name)).map(p => [p.name, p.config]));
  assert.deepEqual(servidoresParaObjetivo({ ...e, propio: {} }, "Revisar alertas en Dynatrace"), ["dynatrace", "propio"]);
  assert.deepEqual(servidoresParaObjetivo(e, "Informe de CloudWatch y DynamoDB").sort(), ["aws-cloudwatch","aws-dynamodb"]);
  assert.ok(MCP_PRESETS.filter(p => p.name in e).every(p => p.confirmacion));
});

test("el borrador de skill queda inactivo, no sobreescribe y rechaza secretos conocidos", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pradera-skill-test-"));
  const borrar = async (ruta: string) => { await fs.unlink(ruta).catch(() => {}); };
  try {
    const skill = { id: "diagnostico-demo", descripcion: "Diagnóstico", cuerpo: "Describe el dato.", activadores: ["demo"] };
    const resultado = await guardarBorradorSkill(dir, skill, []);
    assert.equal(resultado.estado, "borrador");
    assert.deepEqual(await loadSkills(dir, dir), []);
    await assert.rejects(guardarBorradorSkill(dir, skill, []));
    await assert.rejects(guardarBorradorSkill(dir, { ...skill, id: "segunda", cuerpo: "Ejemplo abcd-1234" }, ["abcd-1234"]), /secretos/);
    await assert.rejects(guardarBorradorSkill(dir, { ...skill, id: "../activa" }, []), /id/);
  } finally {
    const base = path.join(dir, "_borradores");
    await borrar(path.join(base, "diagnostico-demo.md"));
    await fs.rmdir(base).catch(() => {});
    await fs.rmdir(dir);
  }
});

test("las seis nuevas plantillas importan y las tarjetas empresariales conservan sus servidores", async () => {
  const ids = ["aws-regiones-disponibles","jira-sitios-autorizados","aws-dynamodb-describir","office-excel-revision-local","video-demo-producto-editorial","voz-higgsfield-espanol-nativo"];
  for (const id of ids) {
    const j = JSON.parse(await fs.readFile(path.join("templates", id + ".flow.json"), "utf8"));
    assert.equal(validateFlow(j), null, id);
  }
  const jira = CARDS.find(c => c.kind === "mcp" && c.op === "jira-rovo")!;
  const paso = newStep(jira, "leer-jira");
  assert.equal(paso.kind === "mcp" && paso.server, "jira-rovo");
  assert.equal(cardOf(paso)?.label, "Jira Cloud");
});

test("ElevenLabs dentro de Higgsfield narra el guion sin añadir instrucciones ni reutilizar la voz por nombre", async () => {
  const p = { op: "voz-ia", vozMotor: "elevenlabs", vozTipo: "element", vozId: "voz-aprobada", path: "salida.mp3", prompt: "Revisemos la factura y el número de atención." };
  const r = await pasoHiggsCli(p, {
    cli: { disponible: async () => ({ ok: true }), generar: async (tipo, modelo, args) => {
      assert.deepEqual({ tipo, modelo, args }, { tipo: "voz", modelo: "text2speech_v2", args: { prompt: p.prompt, variant: "elevenlabs", voice_id: "voz-aprobada", voice_type: "element" } });
      return { id: "mock", archivo: p.path, creditos: 1, segundos: 1, modelo };
    } }, resolverRuta: s => s, existeArchivo: () => true, log: () => {},
  });
  assert.equal(r.generado, true);
});
