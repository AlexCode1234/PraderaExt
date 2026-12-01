/** Ids de bots únicos (0.37.9): dos bots con el mismo id se dibujaban como UNO solo y un clic abría el primero de la lista. Entrada → salida. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { idsRepetidos, idLibre, repararIds } from "../src/botsIds";
import { Store } from "../src/store";
import type { Bot } from "../src/types";

const bot = (id: string, name: string, kind = "robot"): Bot => ({ schema: "pradera.bot/1", id, name, kind: kind as Bot["kind"], model: { file: kind + ".glb", anims: [] }, engine: "claude", vars: {} });
const ctxCon = (bots: Bot[]) => { const mem = new Map<string, unknown>([["bots", bots]]); return { mem, ctx: { globalState: { get: (k: string, d: unknown) => mem.get(k) ?? d, update: async (k: string, v: unknown) => { mem.set(k, v); } }, secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} } } as never }; };
let n = 0; const gen = () => "n" + ++n;

test("idsRepetidos: sin repetidos → []; repetidos o vacíos se listan", () => {
  assert.deepEqual(idsRepetidos([bot("a", "A"), bot("b", "B")]), []);
  assert.deepEqual(idsRepetidos([bot("a", "Lia"), bot("a", "AWSNeptune"), bot("", "X")]).sort(), ["", "a"]);
});
test("repararIds: el primero conserva su id, los demás reciben uno libre; sin repetidos devuelve la MISMA lista", () => {
  const ok = [bot("a", "A"), bot("b", "B")];
  assert.equal(repararIds(ok, gen).bots, ok);
  const r = repararIds([bot("a", "Lia"), bot("a", "AWSNeptune"), bot("a", "Homura"), bot("b", "B")], gen);
  assert.deepEqual(r.bots.map(b => b.name), ["Lia", "AWSNeptune", "Homura", "B"]);
  assert.equal(r.bots[0].id, "a"); assert.equal(new Set(r.bots.map(b => b.id)).size, 4);
  assert.deepEqual(r.cambios.map(c => [c.de, c.nombre]), [["a", "AWSNeptune"], ["a", "Homura"]]);
});
test("idLibre salta los usados y, si el generador se repite, igual termina", () => {
  assert.equal(idLibre(new Set(["x"]), (() => { let i = 0; return () => (i++ ? "y" : "x"); })()), "y");
  assert.match(idLibre(new Set(["z"]), () => "z"), /^z\d+$/);
});
test("Store.addBot nunca repite un id (ni uno que venga en el pedido) y repararBots separa los repetidos guardados", async () => {
  const { ctx, mem } = ctxCon([bot("a", "Lia", "samoyedo")]);
  const s = new Store(ctx);
  const b1 = await s.addBot({ kind: "robot", name: "AWSNeptune", id: "a" } as never);
  assert.notEqual(b1.id, "a");
  const viejo = [bot("q", "Lia", "samoyedo"), bot("q", "AWSNeptune")];
  mem.set("bots", viejo);
  const c = await s.repararBots();
  assert.equal(c.length, 1); assert.equal(s.bots[0].id, "q"); assert.notEqual(s.bots[1].id, "q"); assert.equal(s.bots[1].name, "AWSNeptune");
  assert.deepEqual(await s.repararBots(), []);          // idempotente
});
