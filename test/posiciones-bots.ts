/** Posición de salida de los bots: ninguno nace ni queda encima de otro (0.37.10). Entrada → salida. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { posicionLibre, separarEncimados, DISTANCIA_MIN, type Punto } from "../src/posicionesBots";
import { Store } from "../src/store";
import type { Bot } from "../src/types";

const bot = (id: string, name: string, position?: Punto, pradera = "p1"): Bot => ({ schema: "pradera.bot/1", id, name, kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "claude", vars: {}, pradera, ...(position ? { position } : {}) });
const ctxCon = (bots: Bot[]) => { const mem = new Map<string, unknown>([["bots", bots], ["praderas", [{ id: "p1", name: "Pradera 1", orden: 0 }, { id: "p2", name: "Pradera 2", orden: 1 }]], ["praderaActiva", "p1"]]); return { mem, ctx: { globalState: { get: (k: string, d: unknown) => mem.get(k) ?? d, update: async (k: string, v: unknown) => { mem.set(k, v); } }, secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} } } as never }; };
const azarFijo = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };
const lejos = (a: Punto, b: Punto) => Math.hypot(a[0] - b[0], a[1] - b[1]) >= DISTANCIA_MIN;

test("posicionLibre: la preferida si está libre; si no, un punto a DISTANCIA_MIN o más de todos", () => {
  assert.deepEqual(posicionLibre([[0, 0]], Math.random, [5, 5]), [5, 5]);
  const p = posicionLibre([[0, 0]], azarFijo(0.5, 0.5, 0.9, 0.9), [0.2, 0.1]);       // la preferida está encima; el azar (0,0) también; el tercero cae lejos
  assert.ok(lejos(p, [0, 0]), JSON.stringify(p));
});
test("posicionLibre: con la pradera llena (azar siempre al centro) la espiral igual encuentra un punto libre", () => {
  const ocupados: Punto[] = []; for (let i = 0; i < 30; i++) ocupados.push(posicionLibre(ocupados, () => 0.5));
  for (let i = 0; i < ocupados.length; i++) for (let j = 0; j < i; j++) assert.ok(lejos(ocupados[i], ocupados[j]), `${i} y ${j} encimados`);
});
test("separarEncimados: sin encimados devuelve la MISMA lista; con encimados mueve solo a los segundos, por id, y no toca nada más", () => {
  const ok = [bot("a", "A", [0, 0]), bot("b", "B", [3, 3])];
  assert.equal(separarEncimados(ok).bots, ok);
  const r = separarEncimados([bot("a", "Tuerca", [0.5, 0.5]), bot("b", "AWSNeptune", [0.7, 0.6]), bot("c", "Sin posición"), bot("d", "Otra pradera", [1, 1], "p2")], azarFijo(0.1, 0.9, 0.9, 0.1, 0.3, 0.7));
  assert.deepEqual(r.cambios.map(c => c.id), ["b", "c"]);                  // «a» se queda; «d» está en otra pradera: no cuenta
  assert.deepEqual(r.bots[0], bot("a", "Tuerca", [0.5, 0.5]));
  assert.deepEqual(r.bots[3], bot("d", "Otra pradera", [1, 1], "p2"));
  const { id, name, kind, engine } = r.bots[1]; assert.deepEqual([id, name, kind, engine], ["b", "AWSNeptune", "robot", "claude"]);
  const pos = r.bots.slice(0, 3).map(b => b.position as Punto);
  assert.ok(lejos(pos[0], pos[1]) && lejos(pos[0], pos[2]) && lejos(pos[1], pos[2]), JSON.stringify(pos));
});
test("Store.addBot: bots nuevos (normal y «con objetivo») nacen en puntos libres, aunque el azar quiera el mismo; repararPosiciones es idempotente", async () => {
  const { ctx, mem } = ctxCon([bot("a", "Tuerca", [0, 0])]);
  const s = new Store(ctx);
  const orig = Math.random; Math.random = () => 0.5;            // el azar insiste en el centro, donde ya está Tuerca
  try {
    const nuevo = await s.addBot({ kind: "robot", name: "AWSNeptune" });
    const otro = await s.addBot({ kind: "robot", name: "Otro" });
    const pos = s.bots.map(b => b.position as Punto);
    assert.equal(pos.length, 3);
    assert.ok(lejos(pos[0], pos[1]) && lejos(pos[0], pos[2]) && lejos(pos[1], pos[2]), JSON.stringify(pos));
    assert.ok(nuevo.position && otro.position);
    const pedido = await s.addBot({ kind: "gata", position: [8, 8] });      // una posición pedida y libre se respeta
    assert.deepEqual(pedido.position, [8, 8]);
  } finally { Math.random = orig; }
  mem.set("bots", [bot("x", "Uno", [2, 2]), bot("y", "Dos", [2, 2])]);
  assert.deepEqual((await s.repararPosiciones()).map(c => c.id), ["y"]);
  assert.deepEqual(await s.repararPosiciones(), []);
});
