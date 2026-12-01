import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { aplicarAlta, leerAlta, pareceSecreto, REDES_APAGADAS, type AltaStore } from "../src/runner/ordenAlta";
import { OrdenesExternas, tipoDeOrden } from "../src/runner/ordenes";
import { validarNombre, type Pradera } from "../src/praderas";
import type { Bot, FlowTemplate } from "../src/types";

/** Doble en memoria del Store: mismas reglas de nombre de pradera (validarNombre real), mismos campos que escribe el Store real. */
function doble(o: { praderas?: Pradera[]; bots?: Partial<Bot>[]; marcas?: Array<{ id: string; archivada?: boolean }>; plantillas?: Array<Partial<FlowTemplate>> } = {}) {
  let n = 0;
  const st = {
    praderas: (o.praderas ?? [{ id: "p1", name: "Pradera 1", orden: 0 }]) as Pradera[], bots: (o.bots ?? []) as Bot[], gruposCuentas: o.marcas ?? [],
    plantillas: (o.plantillas ?? [{ id: "canelo-arquitectura", version: 7, vars: { TONO: { default: "x" }, TEMA: { default: "y" } } }]) as FlowTemplate[],
    template(id: string) { return this.plantillas.find(t => t.id === id); },
    async addPradera(raw: unknown, clave?: string) { const v = validarNombre(this.praderas, raw); if (!v.ok) throw new Error(v.error); const p: Pradera = { id: "p" + (++n + 1), name: v.name, orden: this.praderas.length, ...(clave ? { clave } : {}) }; this.praderas = [...this.praderas, p]; return p; },
    async atarMarcaPradera(id: string, marcaId: string | undefined) { const m = this.gruposCuentas.find(x => x.id === marcaId); if (!m) throw new Error("La marca ya no existe."); this.praderas = this.praderas.map(p => p.id === id ? { ...p, marcaId } : p); },
    async addBot(partial: Partial<Bot> & { kind: string }) { const b = { schema: "pradera.bot/1", id: "b" + (++n), name: partial.name ?? "Bot", vars: {}, ...partial } as Bot; this.bots = [...this.bots, b]; return b; },
  };
  return st satisfies AltaStore & Record<string, unknown>;
}
const ORDEN = { tipo: "alta", praderas: [{ clave: "tucanaldev", nombre: "TuCanalDev" }], bots: [{ clave: "tucanaldev-diario", nombre: "TuCanalDev diario", pradera: "tucanaldev", plantilla: "canelo-arquitectura", variables: { TONO: "cercano" } }] };
const leer = (j: unknown) => { const l = leerAlta(j); assert.ok(l.alta, l.motivo); return l.alta!; };

test("alta: crea la pradera y el bot; el bot nace dormido, sin cadencia, sin redes y por revisión", async () => {
  const st = doble(), r = await aplicarAlta(st, leer(ORDEN));
  assert.equal(r.estado, "ok"); assert.deepEqual(r.praderas.map(x => [x.clave, x.estado]), [["tucanaldev", "creada"]]); assert.deepEqual(r.bots.map(x => [x.clave, x.estado]), [["tucanaldev-diario", "creada"]]);
  const p = st.praderas.find(x => x.clave === "tucanaldev")!, b = st.bots[0];
  assert.equal(b.pradera, p.id); assert.deepEqual(b.template, { id: "canelo-arquitectura", version: 7 }); assert.equal(b.clave, "tucanaldev-diario"); assert.equal(b.vars.TONO, "cercano");
  assert.equal(b.asleep, true); assert.equal(b.cadencia, undefined); assert.equal(b.schedule, undefined); assert.equal(b.publicacion, "revision"); assert.deepEqual(b.destinos, REDES_APAGADAS);
  assert.ok(Object.values(b.destinos!).every(v => v === false));
});
test("alta: doble pasada = idempotente (mismos ids, nada duplicado, nada modificado)", async () => {
  const st = doble(), r1 = await aplicarAlta(st, leer(ORDEN)), antes = JSON.stringify([st.praderas, st.bots]);
  const r2 = await aplicarAlta(st, leer(ORDEN));
  assert.equal(JSON.stringify([st.praderas, st.bots]), antes); assert.equal(st.praderas.length, 2); assert.equal(st.bots.length, 1);
  assert.deepEqual(r2.praderas.map(x => [x.clave, x.estado, x.id]), [["tucanaldev", "existente", r1.praderas[0].id]]); assert.deepEqual(r2.bots.map(x => [x.estado, x.id]), [["existente", r1.bots[0].id]]);
});
test("alta: SOLO agrega. Un homónimo sin clave no se adopta ni se toca; un bot homónimo no impide el alta", async () => {
  const st = doble({ praderas: [{ id: "p1", name: "Pradera 1", orden: 0 }, { id: "p2", name: "tucanaldev", orden: 1 }], bots: [{ id: "x1", name: "TuCanalDev diario", vars: {}, template: { id: "otra", version: 1 }, schedule: "0 9 * * *" }] });
  const r = await aplicarAlta(st, leer(ORDEN));
  assert.equal(r.estado, "parcial"); assert.equal(r.praderas[0].estado, "error"); assert.match(r.praderas[0].error!, /Ya existe una pradera/);
  assert.deepEqual(st.praderas[1], { id: "p2", name: "tucanaldev", orden: 1 }, "la pradera existente queda intacta"); assert.equal(st.praderas.length, 2);
  assert.equal(r.bots[0].estado, "error", "sin pradera con esa clave no hay bot"); assert.equal(st.bots.length, 1); assert.equal(st.bots[0].schedule, "0 9 * * *");
  // un bot con el mismo nombre pero sin clave NO se confunde con el nuevo: se crea otro
  const st2 = doble({ bots: [{ id: "x1", name: "TuCanalDev diario", vars: {}, template: { id: "otra", version: 1 } }] }), r2 = await aplicarAlta(st2, leer(ORDEN));
  assert.equal(r2.estado, "ok"); assert.equal(st2.bots.length, 2); assert.equal(st2.bots[0].id, "x1"); assert.equal(st2.bots[1].clave, "tucanaldev-diario");
});
test("alta: variables secretas o no declaradas se ignoran y se avisa solo el nombre de la clave", async () => {
  const o = { ...ORDEN, bots: [{ ...ORDEN.bots[0], variables: { TONO: "cercano", API_KEY: "abc", TEMA: "sk_live_1234567890abcdef", OTRA: "z", llave_eleven: "q" } }] };   // valores de prueba
  const st = doble(), r = await aplicarAlta(st, leer(o));
  assert.deepEqual(st.bots[0].vars, { TONO: "cercano" });
  const avisos = r.avisos.join("\n"); assert.match(avisos, /«API_KEY» parece un secreto/); assert.match(avisos, /«TEMA» parece un secreto/); assert.match(avisos, /«llave_eleven» parece un secreto/); assert.match(avisos, /no declara la variable «OTRA»/);
  assert.ok(!avisos.includes("sk_live") && !avisos.includes("abc"), "el valor nunca se repite en el resultado");
  assert.equal(pareceSecreto("TONO", "cercano"), false); assert.equal(pareceSecreto("X", "ghp_abcdefghijklmnop"), true);
});
test("alta: marca inexistente → la pradera se crea sin marca con aviso; plantilla o pradera inexistentes → error de ese bot, el resto sigue", async () => {
  const o = { tipo: "alta", praderas: [{ clave: "a", nombre: "Código Arcade", marca: "no-existe" }, { clave: "b", nombre: "Nia Lumen", marca: "m1" }], bots: [{ clave: "b1", nombre: "x", pradera: "a", plantilla: "no-hay" }, { clave: "b2", nombre: "y", pradera: "zzz", plantilla: "canelo-arquitectura" }, { clave: "b3", nombre: "z", pradera: "b", plantilla: "canelo-arquitectura" }] };
  const st = doble({ marcas: [{ id: "m1" }] }), r = await aplicarAlta(st, leer(o));
  assert.equal(r.estado, "parcial"); assert.equal(st.praderas.find(p => p.clave === "a")!.marcaId, undefined); assert.equal(st.praderas.find(p => p.clave === "b")!.marcaId, "m1");
  assert.match(r.praderas[0].aviso!, /sin marca/); assert.deepEqual(r.bots.map(b => b.estado), ["error", "error", "creada"]);
});
test("alta: forma de la orden — claves, listas vacías y tipo", () => {
  assert.match(leerAlta({ tipo: "alta" }).motivo!, /ni bots/); assert.match(leerAlta({ tipo: "alta", praderas: [{ clave: "Mal Clave", nombre: "x" }] }).motivo!, /clave/);
  assert.match(leerAlta({ tipo: "alta", bots: [{ clave: "b", nombre: "x", pradera: "p" }] }).motivo!, /plantilla/); assert.match(leerAlta({ tipo: "alta", praderas: [{ clave: "a", nombre: "x" }, { clave: "a", nombre: "y" }] }).motivo!, /repetida/);
  assert.match(leerAlta({ tipo: "otra" }).motivo!, /No es una orden de alta/); assert.equal(tipoDeOrden('{"bot":"x"}'), undefined); assert.equal(tipoDeOrden('{"tipo":"alta"}'), "alta"); assert.equal(tipoDeOrden("no json"), undefined);
});
test("órdenes por archivo: «alta» deja su resultado con los ids; sin tipo sigue siendo corrida; tipo desconocido es inválida", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ordenes-alta-")), st = doble(), corridas: string[] = [], reclamadas = new Set<string>();
  const o = new OrdenesExternas({ dir, reclamar: async k => !reclamadas.has(k) && !!reclamadas.add(k), flujosDe: id => id === "bot1" ? ["principal"] : undefined, ocupado: () => undefined,
    correr: async (b) => { corridas.push(b); return { corrio: true, ok: true, pieza: "p1" }; }, alta: async j => { const l = leerAlta(j); return l.alta ? { ...await aplicarAlta(st, l.alta) } : { estado: "invalida" as const, error: l.motivo }; }, ahora: () => new Date(Date.now() + 60_000) });
  fs.writeFileSync(path.join(dir, "alta1.json"), JSON.stringify(ORDEN)); fs.writeFileSync(path.join(dir, "corrida1.json"), JSON.stringify({ bot: "bot1" })); fs.writeFileSync(path.join(dir, "rara1.json"), JSON.stringify({ tipo: "borrar", todo: true }));
  assert.equal(await o.sondear(), 3); await o.esperar();
  const res = (id: string) => JSON.parse(fs.readFileSync(path.join(dir, "resultados", id + ".json"), "utf8"));
  const a = res("alta1"); assert.equal(a.tipo, "alta"); assert.equal(a.estado, "ok"); assert.equal(a.praderas[0].estado, "creada"); assert.ok(a.bots[0].id); assert.equal(st.bots.length, 1);
  assert.deepEqual(corridas, ["bot1"]); assert.equal(res("corrida1").estado, "ok"); assert.equal(res("rara1").estado, "invalida"); assert.match(res("rara1").error, /Tipo de orden desconocido/);
  assert.ok(fs.existsSync(path.join(dir, "tomadas", "alta1.json")), "la orden se mueve a tomadas");
  // la misma orden dejada otra vez: no duplica
  fs.writeFileSync(path.join(dir, "alta2.json"), JSON.stringify(ORDEN)); await o.sondear(); const b = res("alta2"); assert.equal(b.praderas[0].estado, "existente"); assert.equal(b.bots[0].id, a.bots[0].id); assert.equal(st.bots.length, 1); assert.equal(st.praderas.length, 2);
});
