/**
 * Skills del ANIMADOR (2026-11-22): quien escribe el código de una escena (animador de producción, animador por escena del Director de video y su ojo)
 * recibe, además de las skills de su rol (video-arte), un grupo propio `animacion-*` elegido por la TÉCNICA de la escena, con presupuesto aparte.
 *  1. Puro: técnica del pedido → ids (collage, 3d, kit; técnica sin skill instalada cae al estilo), presupuesto propio, las de rol intactas.
 *  2. Motor real (FlowRunner): la escalera del animador y la de la tripulación con modelo fijo mandan esas skills en el system; la de video-arte no.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as path from "node:path";
import { EventEmitter } from "vscode";
import { FlowRunner } from "../src/runner/engine";
import { loadSkills } from "../src/agent/skills";
import { skillsDeAnimacion, idsSkillsAnimacion, tecnicasDelPedido, skillsParaPaso, skillsDeDirector, PRESUPUESTO_ANIMACION } from "../src/agent/contextoCapacidades";
import { promptUsuarioSimulacion, lineaTecnica, type PedidoSimulacion } from "../src/runner/simulacion";

const raiz = process.cwd(), dirSkills = path.join(raiz, "skills");
const pedido = (x: Partial<PedidoSimulacion> = {}): string => promptUsuarioSimulacion({ idea: "tres fotos de la noticia entran y un titular", estilo: "2d", dur: 5, ...x });
const COLLAGE = pedido({ tecnicas: [{ tecnica: "collage", elemento: "fotos de la noticia, recortadas" }, { tecnica: "collage", elemento: "titular" }] });

test("técnica del pedido → skills animacion-*: collage, 3d, kit; una técnica sin skill instalada (estilo-limpio, remotion) cae al estilo; sin técnica, por estilo", async () => {
  assert.match(COLLAGE, /TÉCNICA DE LA ESCENA: collage \(fotos de la noticia, recortadas, titular\)\./);
  assert.deepEqual(tecnicasDelPedido(COLLAGE), { estilo: "2d", tecnicas: ["collage"] });
  assert.deepEqual(idsSkillsAnimacion(COLLAGE), ["animacion-principios", "animacion-collage"]);
  assert.deepEqual(idsSkillsAnimacion(pedido({ estilo: "3d" })), ["animacion-principios", "animacion-3d-quaternius", "animacion-three-cine"]);
  assert.deepEqual(idsSkillsAnimacion(pedido()), ["animacion-principios", "animacion-actuacion", "animacion-interaccion"]);
  assert.deepEqual(idsSkillsAnimacion(pedido({ tecnicas: [{ tecnica: "kit", elemento: "monito" }, { tecnica: "collage", elemento: "fotos" }] })), ["animacion-principios", "animacion-actuacion", "animacion-interaccion", "animacion-collage"]);
  const todas = await loadSkills(dirSkills, path.join(raiz, "__sin_skills__")), hay = (id: string) => todas.some(s => s.id === id);
  for (const t of ["estilo-limpio", "remotion"]) {
    const p = pedido({ tecnicas: [{ tecnica: t, elemento: "todo" }] });
    assert.deepEqual(idsSkillsAnimacion(p).slice(0, 2), ["animacion-principios", `animacion-${t}`], "convención: la técnica nueva entra sola cuando exista su skill");
    if (!hay(`animacion-${t}`)) assert.deepEqual(skillsDeAnimacion(todas, p).map(s => s.id).sort(), ["animacion-actuacion", "animacion-interaccion", "animacion-principios"], "sin la skill instalada cae al estilo 2d, sin error");
  }
  // integración collage + limpio: el estilo visual «limpio» del video llega al animador como técnica «estilo-limpio» y su skill entra por la convención
  const LIMPIO = pedido({ visual: "limpio", tecnicas: [{ tecnica: "kit", elemento: "monito" }] });
  assert.deepEqual(tecnicasDelPedido(LIMPIO).tecnicas, ["kit", "estilo-limpio"]);
  assert.ok(hay("animacion-estilo-limpio"), "la skill del estilo limpio está instalada");
  assert.ok(skillsDeAnimacion(todas, LIMPIO).some(s => s.id === "animacion-estilo-limpio"), "el animador de una escena «limpio» recibe animacion-estilo-limpio");
  assert.equal(tecnicasDelPedido(pedido({ visual: "limpio", tecnicas: [{ tecnica: "estilo-limpio", elemento: "x" }] })).tecnicas.length, 1, "no se duplica");
  assert.equal(lineaTecnica([{ tecnica: "Collage", elemento: "a" }, { tecnica: "3d", elemento: "b" }]).startsWith("TÉCNICA DE LA ESCENA: collage (a), 3d (b)."), true);
});

test("presupuesto propio: las skills de animación caben en el suyo (enteras si se puede) y NO le restan a las de video-arte", async () => {
  const todas = await loadSkills(dirSkills, path.join(raiz, "__sin_skills__"));
  const rol = skillsParaPaso(todas, COLLAGE.slice(0, 1500), "", 12_000, skillsDeDirector("video-arte")), anim = skillsDeAnimacion(todas, COLLAGE, { yaVan: rol.map(s => s.id) });
  assert.deepEqual(anim.map(s => s.id).sort(), ["animacion-collage", "animacion-principios"]);
  assert.ok(anim.reduce((n, s) => n + s.body.length, 0) <= PRESUPUESTO_ANIMACION);
  for (const s of anim) assert.equal(s.body, todas.find(x => x.id === s.id)!.body.replace(/\r\n/g, "\n"), `${s.id} entra entera`);
  const kit = skillsDeAnimacion(todas, pedido()); assert.equal(kit.length, 3);
  const entera = (id: string) => todas.find(x => x.id === id)!.body.split("\r").join("");
  for (const s of kit) assert.equal(s.body, entera(s.id), `${s.id} entra entera con tres skills`);
  const limpio = skillsDeAnimacion(todas, pedido({ visual: "limpio", tecnicas: [{ tecnica: "kit", elemento: "monito" }] })); assert.ok(limpio.length >= 3);
  for (const s of limpio) assert.equal(s.body, entera(s.id), `${s.id} entra entera en el estilo limpio (cuatro skills)`);
  assert.deepEqual(rol.map(s => s.id), skillsParaPaso(todas, COLLAGE.slice(0, 1500), "", 12_000, skillsDeDirector("video-arte")).map(s => s.id));
  assert.deepEqual(skillsDeAnimacion(todas, COLLAGE, { yaVan: ["animacion-collage"] }).map(s => s.id), ["animacion-principios"], "no repite lo que el rol ya trae");
});

test("motor real: la escalera del ANIMADOR (y la tripulación con modelo fijo) manda las skills animacion-* de la técnica en el system; la de video-arte no", async () => {
  const sistemas: string[] = [];
  const conns = { get: () => ({ model: "m" }), run: async (_id: string, _p: string, o: { system?: string }) => { sistemas.push(o.system ?? ""); return "ok"; } };
  const bot = { schema: "pradera.bot/1", id: "b", name: "B", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "fake", vars: {}, template: { id: "t", version: 1 } };
  const store = { get bots() { return [bot]; }, bot: () => bot, template: () => undefined, onChange: new EventEmitter<void>().event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async () => {}, secretValues: () => [], webhookToken: async () => undefined };
  const out = { appendLine: () => {}, append: () => {}, show: () => {} };
  const r = new FlowRunner(store as never, conns as never, out as never, path.join(raiz, "test", ".out", "skills-animador"), undefined, undefined, { autoPoll: false, skillsBuiltin: dirSkills } as never) as unknown as Record<string, (...a: unknown[]) => any>;
  const s = { kind: "director", op: "produccion", escalar: "no" }, ctx = { steps: {} };
  const va = skillsDeDirector("video-arte"), ultimo = () => sistemas[sistemas.length - 1];
  await r.escaleraDirector(bot, s, va, ctx, true)[0].ia("SISTEMA", COLLAGE);
  assert.match(ultimo(), /### Collage en stop-motion \(kit PK\)/); assert.match(ultimo(), /PK\.collage\.tq\(\)/); assert.match(ultimo(), /### Principios de animación|### [^\n]*rincipios/);
  const conArte = ultimo();
  await r.escaleraDirector(bot, s, va, ctx)[0].ia("SISTEMA", COLLAGE);
  assert.doesNotMatch(ultimo(), /Collage en stop-motion/, "el Director de arte (sin animacion) no recibe las skills del animador");
  assert.ok(conArte.startsWith(ultimo()), "las skills de video-arte van iguales y las de animación se SUMAN después (no le restan)");
  await r.escaleraDirector(bot, s, va, ctx, true)[0].ia("SISTEMA", pedido({ estilo: "3d" }));
  assert.match(ultimo(), /Quaternius/); assert.doesNotMatch(ultimo(), /Collage en stop-motion/);
  // tripulación con modelo fijo para «animacion»: la llamada directa también lleva las skills del animador
  const { asignar } = r.tripulacionDirector(bot, { ...s, tripulacion: { animacion: { modelo: "fijo-x" } } }, ctx);
  const esc = asignar("animacion", r.escaleraDirector(bot, s, va, ctx, true), va, "lanzar", true);
  await esc[0].ia("SISTEMA", COLLAGE); assert.match(ultimo(), /### Collage en stop-motion/);
});
