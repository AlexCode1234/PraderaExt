import { test } from "node:test";
import { strict as assert } from "node:assert";
import { copiarBotAMarca } from "../src/copiarBot";
import type { Bot } from "../src/types";
import type { GrupoCuentas } from "../src/gruposCuentas";

const grupos: GrupoCuentas[] = [
  { id: "a", nombre: "Marca A", cuentas: { instagram: "ig-a", youtube: "yt-a", linkedin: "li-a" } },
  { id: "b", nombre: "Marca B", cuentas: { instagram: "ig-b", meta: "fb-b" } },
  { id: "c", nombre: "Marca C", cuentas: {} },
];
const original = (): Bot => ({
  schema: "pradera.bot/1", id: "orig0001", name: "Lia", kind: "samoyedo", model: { file: "samoyedo.glb", anims: ["idle", "walk"] },
  template: { id: "video-x", version: 3 }, schedule: "0 9 * * *", engine: "claude", engineModel: "sonnet", vars: { TEMA: "ia", CLAVE: null }, position: [1, 2],
  grupoCuentas: "a", pradera: "p1", destinos: { tiktok: false },
  views: [{ id: "v1", title: "Resumen", blocks: [] }] as never,
  goal: { meta: "x", estado: "cumplido" } as never, goalHistory: [{ meta: "y" } as never], decisionCumplido: { at: "hoy" },
});

test("la copia tiene id nuevo, marca destino, nombre con la marca y conserva flujo, vistas y config", () => {
  const o = original();
  const { bot } = copiarBotAMarca(o, "b", grupos, "nuevo001");
  assert.notEqual(bot.id, o.id); assert.equal(bot.id, "nuevo001");
  assert.equal(bot.grupoCuentas, "b"); assert.equal(bot.name, "Lia · Marca B");
  assert.deepEqual(bot.template, o.template); assert.equal(bot.schedule, undefined); assert.deepEqual(bot.vars, o.vars);   // el horario NO se hereda: nace dormida
  assert.deepEqual(bot.views, o.views); assert.notEqual(bot.views, o.views);
});

test("la copia no trae objetivos ni histórico ni decisión", () => {
  const { bot } = copiarBotAMarca(original(), "b", grupos, "nuevo001");
  assert.equal(bot.goal, undefined); assert.equal(bot.goalHistory, undefined); assert.equal(bot.decisionCumplido, undefined);
});

test("redes sin cuenta en la marca destino quedan apagadas y se listan con motivo", () => {
  const { bot, apagadas } = copiarBotAMarca(original(), "b", grupos, "nuevo001", ["instagram", "youtube", "linkedin", "facebook", "tiktok"]);
  assert.deepEqual(apagadas.map(a => a.red), ["youtube", "linkedin"]);       // tiktok ya estaba apagado en el original: no se reporta de nuevo
  assert.match(apagadas[0].motivo, /Marca B.*YouTube/);
  assert.deepEqual(bot.destinos, { tiktok: false, youtube: false, linkedin: false });
  assert.equal(copiarBotAMarca(original(), "c", grupos, "n2", ["instagram"]).bot.destinos?.instagram, false);
});

test("sin redes que apagar, destinos queda como el original y no inventa vacíos", () => {
  const o = original(); delete o.destinos;
  const { bot, apagadas } = copiarBotAMarca(o, "b", grupos, "n3", ["instagram", "facebook"]);
  assert.equal(apagadas.length, 0); assert.equal(bot.destinos, undefined);
});

test("el original queda idéntico (comparación profunda) y mutar la copia no lo toca", () => {
  const o = original(), antes = JSON.stringify(o), ref = structuredClone(o);
  const { bot } = copiarBotAMarca(o, "c", grupos, "n4");
  assert.equal(JSON.stringify(o), antes); assert.deepEqual(o, ref);
  bot.vars.TEMA = "otro"; (bot.views as unknown as Array<{ title: string }>)[0].title = "X"; bot.model.anims.push("sleep"); bot.destinos!.instagram = true;
  assert.deepEqual(o, ref);
});

test("errores: marca inexistente, misma marca o id repetido", () => {
  assert.throws(() => copiarBotAMarca(original(), "zzz", grupos, "n5"), /ya no existe/);
  assert.throws(() => copiarBotAMarca(original(), "a", grupos, "n5"), /ya está en la marca/);
  assert.throws(() => copiarBotAMarca(original(), "b", grupos, "orig0001"), /id nuevo/);
});

test("la copia nace dormida: sin horario, asleep y publicación en revisión aunque el original publicara directo", () => {
  const o = original(); o.publicacion = "directo";
  const { bot } = copiarBotAMarca(o, "b", grupos, "nuevo001");
  assert.equal(bot.asleep, true); assert.equal(bot.schedule, undefined); assert.equal("schedule" in bot, false);
  assert.equal(bot.publicacion, "revision");
  assert.equal(o.schedule, "0 9 * * *"); assert.equal(o.publicacion, "directo"); assert.equal(o.asleep, undefined);   // el original no cambia
});

test("las variables con ids de cuentas de la marca origen se vacían y se listan por configurar", () => {
  const o = original(); o.vars = { TEMA: "ia", IG_CUENTA: "ig-a", YT_CUENTA: "yt-a", CLAVE: null, AJENA: "ig-b" };
  const { bot, porConfigurar } = copiarBotAMarca(o, "b", grupos, "nuevo001");
  assert.deepEqual(porConfigurar, ["IG_CUENTA", "YT_CUENTA"]);
  assert.deepEqual(bot.vars, { TEMA: "ia", IG_CUENTA: "", YT_CUENTA: "", CLAVE: null, AJENA: "ig-b" });
  assert.equal(o.vars.IG_CUENTA, "ig-a");
  assert.deepEqual(copiarBotAMarca(original(), "b", grupos, "n9").porConfigurar, []);          // sin variables de cuenta: nada por configurar
});

test("el resumen de confirmación dice que nace dormida, en revisión y lo que queda por configurar", async () => {
  const { resumenCopia, avisoCopiado } = await import("../webview/copiarMarca");
  const o = original(); o.vars = { IG_CUENTA: "ig-a" };
  const txt = resumenCopia(o, grupos[1], grupos, ["instagram"]);
  assert.match(txt, /nace dormida/); assert.match(txt, /publicación en revisión/); assert.match(txt, /Por configurar con las cuentas de «Marca B»: IG_CUENTA/);
  assert.match(avisoCopiado("Lia · Marca B", [], ["IG_CUENTA"]), /dormida.*Por configurar: IG_CUENTA/);
});
