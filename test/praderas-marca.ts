/**
 * Praderas con marca (R1-R5): cada pradera puede atarse a una marca, y Publicaciones, Marcas y Gasto se miran «Esta pradera» o «Todas».
 * Todo puro (entrada -> salida) más el Store real con un globalState de mentira.
 */
import { test } from "node:test";
import { strict as assert } from "node:assert";
import { Store } from "../src/store";
import {
  ordenar, migrar, botsDe, atarMarca, limpiarMarca, marcaDePradera, marcaParaBotNuevo, botsSinMarca,
  botsDelAlcance, idsDelAlcance, filtrarPorBots, pendientesFuera, planMoverBot, parcheMover, esAlcance, type Pradera,
} from "../src/praderas";
import { borrarMarca, archivarMarca, type GrupoCuentas } from "../src/gruposCuentas";
import { resumenPorMarca, SIN_MARCA_ID } from "../src/tableroMarcas";
import { tableroHtml } from "../webview/tableroMarcas";
import { barraHtml } from "../webview/praderas";
import { alcanceHtml } from "../webview/alcance";
import type { Bot, LlmTotal } from "../src/types";
import type { PublicacionVista } from "../src/publicaciones";

const bot = (id: string, pradera: string, grupoCuentas?: string): Bot => ({ schema: "pradera.bot/1", id, name: "Bot " + id, kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "fake", vars: {}, pradera, ...(grupoCuentas ? { grupoCuentas } : {}) });
const marca = (id: string, nombre: string, extra: Partial<GrupoCuentas> = {}): GrupoCuentas => ({ id, nombre, cuentas: {}, ...extra });
const chat = (costUsd: number): LlmTotal => ({ llamadas: 1, sinCosto: 0, ms: 0, costUsd });
let seq = 0;
const pub = (botId: string, estado: PublicacionVista["estado"], extra: Partial<PublicacionVista> = {}): PublicacionVista => ({ id: `p${seq++}`, botId, bot: botId, estado, red: "instagram", ...extra }) as unknown as PublicacionVista;
const mkStore = (seed: Record<string, unknown> = {}) => {
  const datos = new Map<string, unknown>(Object.entries(seed));
  const store = new Store({ globalState: { get: (k: string, d?: unknown) => (datos.has(k) ? structuredClone(datos.get(k)) : d), update: async (k: string, v: unknown) => { if (v === undefined) datos.delete(k); else datos.set(k, structuredClone(v)); } }, secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} } } as never);
  return { datos, store };
};

// Estado de ejemplo: 2 praderas y 6 bots. «Tecnología» con marca TuCanal; «Pradera 1» sin marca (como hoy).
const MARCAS = [marca("m-tec", "TuCanal"), marca("m-otra", "Otra Marca")];
const PRADERAS: Pradera[] = [{ id: "p1", name: "Pradera 1", orden: 0 }, { id: "p2", name: "Tecnología", orden: 1, marcaId: "m-tec" }];
const BOTS: Bot[] = [bot("a1", "p1"), bot("a2", "p1", "m-otra"), bot("a3", "p1"), bot("b1", "p2", "m-tec"), bot("b2", "p2", "m-tec"), bot("b3", "p2")];

test("ordenar() conserva marcaId y no inventa uno donde no hay", () => {
  const l = ordenar(PRADERAS);
  assert.deepEqual(l.map(p => p.marcaId), [undefined, "m-tec"]);
  assert.equal("marcaId" in l[0], false, "la pradera sin marca queda idéntica a hoy");
  assert.deepEqual(ordenar([{ id: "p1", name: "A", orden: 0, marcaId: "" }, { id: "p2", name: "B", orden: 1, marcaId: 5 as never }]).map(p => "marcaId" in p), [false, false]);
  // reordenar y re-guardar (lo que hace cada acción de la barra) no pierde la marca
  assert.equal(ordenar(ordenar(PRADERAS).reverse().map((p, i) => ({ ...p, orden: i }))).find(p => p.id === "p2")!.marcaId, "m-tec");
});

test("migración sin pérdida: datos viejos (sin el campo) y nuevos se leen igual; migrar no cambia nada", () => {
  const viejo = [{ id: "p1", name: "Pradera 1", orden: 0 }, { id: "p2", name: "Tecnología", orden: 1 }];
  const m = migrar(viejo, BOTS);
  assert.equal(m.cambio, false);
  assert.deepEqual(m.praderas, viejo);
  assert.deepEqual(m.bots, BOTS);
  const conMarca = migrar(PRADERAS, BOTS);
  assert.equal(conMarca.cambio, false, "con marcaId ya guardado tampoco hay cambio (no se reescribe)");
  assert.deepEqual(conMarca.praderas, PRADERAS);
  assert.equal(botsDe(PRADERAS, BOTS, "p1").length + botsDe(PRADERAS, BOTS, "p2").length, 6);
});

test("atarMarca: ata, suelta, y rechaza marcas inexistentes o archivadas; no toca a los bots", () => {
  const l = atarMarca(PRADERAS, "p1", "m-otra", MARCAS);
  assert.equal(l[0].marcaId, "m-otra");
  assert.equal(l[1].marcaId, "m-tec");
  assert.equal("marcaId" in atarMarca(l, "p1", undefined, MARCAS)[0], false);
  assert.throws(() => atarMarca(PRADERAS, "p1", "fantasma", MARCAS), /ya no existe/);
  assert.throws(() => atarMarca(PRADERAS, "p1", "m-otra", [marca("m-otra", "Otra Marca", { archivada: true })]), /archivada/);
  assert.throws(() => atarMarca(PRADERAS, "nada", "m-tec", MARCAS), /no existe/);
});

test("bot nuevo en una pradera con marca hereda esa marca; en una sin marca, como hoy", async () => {
  const { store } = mkStore({ praderas: PRADERAS, gruposCuentas: MARCAS, bots: [], praderaActiva: "p2" });
  const n1 = await store.addBot({ kind: "robot" });
  assert.equal(n1.pradera, "p2"); assert.equal(n1.grupoCuentas, "m-tec");
  await store.setPraderaActiva("p1");
  const n2 = await store.addBot({ kind: "robot" });
  assert.equal("grupoCuentas" in n2, false, "la pradera sin marca crea bots sin marca");
  const n3 = await store.addBot({ kind: "robot", pradera: "p2", grupoCuentas: "m-otra" });
  assert.equal(n3.grupoCuentas, "m-otra", "una marca que ya viene en el pedido manda");
  assert.equal(marcaParaBotNuevo(PRADERAS, "p2", [marca("m-tec", "TuCanal", { archivada: true })]), undefined, "una marca archivada no se hereda");
  assert.equal(marcaParaBotNuevo(PRADERAS, "p2", []), undefined, "una referencia colgada no se hereda");
});

test("borrar una marca limpia la referencia en las praderas", async () => {
  const { store, datos } = mkStore({ praderas: PRADERAS, gruposCuentas: MARCAS, bots: [] });
  await store.guardarMarcas(borrarMarca(MARCAS, "m-tec", [], []));
  assert.equal((datos.get("praderas") as Pradera[]).find(p => p.id === "p2")!.marcaId, undefined);
  assert.equal(store.praderas.find(p => p.id === "p2")!.marcaId, undefined);
  assert.deepEqual(limpiarMarca(PRADERAS, "m-tec").map(p => p.marcaId), [undefined, undefined]);
  // archivar (no borrar) deja la referencia: la marca sigue existiendo
  const otro = mkStore({ praderas: PRADERAS, gruposCuentas: MARCAS, bots: [] }).store;
  await otro.guardarMarcas(archivarMarca(MARCAS, "m-tec", true));
  assert.equal(marcaDePradera(otro.praderas, "p2", otro.gruposCuentas)?.archivada, true);
});

test("alcance: los bots y las publicaciones de una pradera no aparecen en otra; «Todas» muestra todo; los bots sin marca entran", () => {
  const pubs = [pub("a1", "publicada"), pub("a2", "pendiente"), pub("b1", "pendiente"), pub("b3", "publicada"), pub("a3", "pendiente", { eliminada: true } as never)];
  const idsP1 = idsDelAlcance(PRADERAS, BOTS, "p1", "pradera")!, idsP2 = idsDelAlcance(PRADERAS, BOTS, "p2", "pradera")!;
  assert.deepEqual([...idsP1].sort(), ["a1", "a2", "a3"]);
  assert.deepEqual([...idsP2].sort(), ["b1", "b2", "b3"]);
  assert.deepEqual(filtrarPorBots(pubs, idsP1).map(p => p.botId).sort(), ["a1", "a2", "a3"]);
  assert.deepEqual(filtrarPorBots(pubs, idsP2).map(p => p.botId).sort(), ["b1", "b3"]);
  assert.equal(idsDelAlcance(PRADERAS, BOTS, "p1", "todas"), null);
  assert.equal(filtrarPorBots(pubs, null).length, 5, "«Todas» no filtra nada");
  assert.deepEqual(botsDelAlcance(PRADERAS, BOTS, "p2", "pradera").map(b => b.id), ["b1", "b2", "b3"], "b3 no tiene marca y igual está");
  assert.equal(botsDelAlcance(PRADERAS, BOTS, "p2", "todas").length, 6);
  assert.equal(esAlcance("pradera") && esAlcance("todas"), true); assert.equal(esAlcance("x"), false);
});

test("contador «N pendientes en otras praderas»: cuenta las pendientes fuera del alcance, ni más ni menos", () => {
  const pubs = [pub("a1", "pendiente"), pub("a2", "publicada"), pub("b1", "pendiente"), pub("b2", "pendiente"), pub("b3", "pendiente", { eliminada: true } as never), pub("b3", "rechazada")];
  const ids1 = idsDelAlcance(PRADERAS, BOTS, "p1", "pradera"), ids2 = idsDelAlcance(PRADERAS, BOTS, "p2", "pradera");
  assert.equal(pendientesFuera(pubs, ids1), 2, "desde la pradera 1: b1 y b2 están en otra");
  assert.equal(pendientesFuera(pubs, ids2), 1, "desde la pradera 2: solo a1");
  assert.equal(pendientesFuera(pubs, null), 0, "con «Todas» no hay nada fuera");
  assert.equal(pendientesFuera(pubs, new Set<string>()), 3, "un bot que ya no existe también se avisa");
  // el filtro es solo de vista: no muta nada
  const copia = JSON.stringify(pubs); filtrarPorBots(pubs, ids1); pendientesFuera(pubs, ids1); assert.equal(JSON.stringify(pubs), copia);
});

test("gasto y marcas por pradera: resumenPorMarca con los bots filtrados; el gasto de una no aparece en la otra", () => {
  const chats = { a1: chat(1), a2: chat(2), a3: chat(4), b1: chat(10), b2: chat(20), b3: chat(40) };
  const pubs = [pub("a1", "publicada"), pub("b1", "publicada"), pub("b3", "pendiente")];
  const de = (activa: string, alcance: "pradera" | "todas") => { const bs = botsDelAlcance(PRADERAS, BOTS, activa, alcance); return resumenPorMarca(bs, MARCAS, {}, chats, pubs); };
  const p1 = de("p1", "pradera"), p2 = de("p2", "pradera"), todas = de("p1", "todas");
  assert.equal(p1.total.gasto, 7); assert.equal(p2.total.gasto, 70); assert.equal(todas.total.gasto, 77);
  assert.equal(p1.total.bots, 3); assert.equal(p2.total.bots, 3); assert.equal(todas.total.bots, 6);
  assert.deepEqual(p2.filas.map(f => f.marcaId).sort(), ["m-otra", "m-tec", SIN_MARCA_ID].sort());
  const sinMarcaP2 = p2.filas.find(f => f.marcaId === SIN_MARCA_ID)!;
  assert.deepEqual(sinMarcaP2.bots.map(b => b.id), ["b3"], "el bot sin marca de la pradera sigue en el gasto (filtro por bots, no por marca)");
  assert.equal(sinMarcaP2.gasto, 40);
  assert.equal(p1.filas.find(f => f.marcaId === "m-tec")!.gasto, 0, "TuCanal no gasta nada en la pradera 1");
  assert.equal(p2.filas.find(f => f.marcaId === "m-tec")!.publicacionesPorEstado.publicada, 1);
  assert.equal(p1.filas.find(f => f.marcaId === "m-tec")!.publicacionesPorEstado.publicada, undefined);
  assert.equal(p1.total.gasto + p2.total.gasto, todas.total.gasto);
});

test("mover un bot a una pradera de otra marca: aviso con las dos salidas; nunca cambio silencioso", async () => {
  const a2 = BOTS.find(b => b.id === "a2")!;           // de «Otra Marca», va a «Tecnología» (TuCanal)
  const plan = planMoverBot(a2, PRADERAS, "p2", MARCAS);
  assert.match(plan.aviso!, /hoy es de la marca «Otra Marca»/); assert.match(plan.aviso!, /no se publicarán con «TuCanal»/);
  assert.equal(plan.marcaDestino, "m-tec"); assert.equal(plan.nombreDestino, "TuCanal");
  assert.deepEqual(parcheMover("p2", "conservar", plan.marcaDestino), { pradera: "p2" });
  assert.deepEqual(parcheMover("p2", "pasar", plan.marcaDestino), { pradera: "p2", grupoCuentas: "m-tec" });
  // sin aviso: bot sin marca, misma marca, pradera sin marca
  assert.equal(planMoverBot(BOTS.find(b => b.id === "a1")!, PRADERAS, "p2", MARCAS).aviso, null);
  assert.equal(planMoverBot(BOTS.find(b => b.id === "b1")!, PRADERAS, "p2", MARCAS).aviso, null);
  assert.equal(planMoverBot(a2, PRADERAS, "p1", MARCAS).aviso, null);
  // el Store: «conservar» mueve y deja la marca; «pasar» mueve y cambia la marca
  const { store } = mkStore({ praderas: PRADERAS, gruposCuentas: MARCAS, bots: structuredClone(BOTS) });
  await store.moveBot("a2", "p2");
  assert.deepEqual([store.bot("a2")!.pradera, store.bot("a2")!.grupoCuentas], ["p2", "m-otra"]);
  await store.moveBot("a2", "p1");
  await store.moveBot("a2", "p2", "pasar");
  assert.deepEqual([store.bot("a2")!.pradera, store.bot("a2")!.grupoCuentas], ["p2", "m-tec"]);
  await assert.rejects(store.moveBot("a1", "p1", "pasar"), /no tiene marca/);
});

test("R5: bots sin marca de la pradera; ponerles la marca solo toca a los confirmados que siguen sin marca", async () => {
  assert.deepEqual(botsSinMarca(PRADERAS, BOTS, "p2", MARCAS).map(b => b.id), ["b3"]);
  assert.deepEqual(botsSinMarca(PRADERAS, BOTS, "p1", MARCAS).map(b => b.id), ["a1", "a3"]);
  assert.deepEqual(botsSinMarca(PRADERAS, [bot("z", "p1", "borrada")], "p1", MARCAS).map(b => b.id), ["z"], "una marca que ya no existe cuenta como sin marca");
  const { store } = mkStore({ praderas: PRADERAS, gruposCuentas: MARCAS, bots: structuredClone(BOTS) });
  assert.equal(await store.ponerMarcaDePraderaA("p2", ["b3", "b1", "a1"]), 1, "b1 ya tiene marca y a1 es de otra pradera: no se tocan");
  assert.equal(store.bot("b3")!.grupoCuentas, "m-tec");
  assert.equal(store.bot("a1")!.grupoCuentas, undefined);
  assert.equal(store.bot("b1")!.grupoCuentas, "m-tec");
  await assert.rejects(store.ponerMarcaDePraderaA("p1", ["a1"]), /no tiene una marca activa/);
  await store.atarMarcaPradera("p1", "m-otra");
  assert.equal(await store.ponerMarcaDePraderaA("p1", ["a1", "a2"]), 1, "a2 ya era de otra marca: se respeta");
  assert.equal(store.bot("a2")!.grupoCuentas, "m-otra");
});

test("barra: el selector muestra la marca junto a la pradera y el menú ofrece «Marca de esta pradera»", () => {
  const base = { praderas: ordenar(PRADERAS), activa: "p2", conteo: { p1: 3, p2: 3 }, actividad: {}, lista: true, menu: true, marcas: { p2: "TuCanal" } };
  const h = barraHtml(base);
  assert.match(h, /pb-marca[^>]*>TuCanal</);
  assert.match(h, /data-pact="marca"[^>]*>Marca de esta pradera · TuCanal</);
  const sin = barraHtml({ ...base, activa: "p1" });
  assert.match(sin, /Marca de esta pradera · Ninguna/);
  assert.equal((barraHtml({ ...base, marcas: undefined }).match(/class="pb-marca"/g) ?? []).length, 0);
  assert.doesNotMatch(barraHtml({ ...base, marcas: { p2: "<img src=x onerror=alert(1)>" } }), /<img/);
});

test("alcance y tablero: interruptor accesible, aviso de pendientes fuera y rótulo del tablero", () => {
  const h = alcanceHtml({ modo: "pradera", pradera: "Tecnología", fuera: 3, hayVarias: true });
  assert.match(h, /aria-pressed="true"[^>]*>Esta pradera · Tecnología</);
  assert.match(h, /data-alcance="todas" aria-pressed="false">Todas</);
  assert.match(h, /role="status"><b>3 pendientes en otras praderas<\/b>/);
  assert.doesNotMatch(alcanceHtml({ modo: "todas", pradera: "Tecnología", fuera: 3, hayVarias: true }), /otras praderas/, "con «Todas» no hay nada fuera");
  assert.match(alcanceHtml({ modo: "pradera", pradera: "X", fuera: 1, hayVarias: true }), /1 pendiente en otras/);
  assert.equal(alcanceHtml({ modo: "pradera", pradera: "X", fuera: 5, hayVarias: false }), "", "con una sola pradera no se dibuja");
  assert.doesNotMatch(alcanceHtml({ modo: "pradera", pradera: "<b>x</b>", hayVarias: true }), /<b>x/);
  const t = resumenPorMarca(botsDelAlcance(PRADERAS, BOTS, "p2", "pradera"), MARCAS, {}, { b1: chat(3) }, []);
  assert.match(tableroHtml(t, new Set(), "Pradera «Tecnología»"), /tm-rotulo[^>]*><b>Pradera «Tecnología»<\/b>/);
  assert.doesNotMatch(tableroHtml(t), /tm-rotulo/);
});
