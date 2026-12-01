/**
 * Ronda 5 (2026-11-28): órdenes externas de corrida, bandeja y contador del juez seguros entre ventanas, reclamo de RSS/correo y
 * «archivar publicaciones y partir de cero». Cada «ventana» es otra instancia sobre el MISMO almacenamiento (como dos ventanas de VS Code).
 */
import { strict as a } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FlowRunner } from "../src/runner/engine";
import { RevisionesPublicacion, archivoRevisiones } from "../src/runner/publicaciones";
import { CiclosJuez, archivoCiclos } from "../src/runner/cicloJuez";
import { ListaCompartida } from "../src/runner/listaCompartida";
import { leerOrden, ESPERA_MS } from "../src/runner/ordenes";
import { planArchivarPublicaciones, destinoPorDefecto } from "../src/archivarPublicaciones";
import { EventEmitter } from "./vscode-stub";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "pradera-r5-"));
const pausa = (ms: number) => new Promise(r => setTimeout(r, ms));
const out = { appendLine: () => {}, append: () => {}, show: () => {} };
const tpl: any = { schema: "pradera.flow/1", id: "video-prueba", name: "Video de prueba", version: 1, flows: [
  { id: "principal", name: "Principal", steps: [{ id: "t", kind: "trigger", title: "A mano", trigger: "manual" }, { id: "fin", kind: "logic", title: "fin", op: "set", value: "hecho" }] },
  { id: "otro", name: "Otro", steps: [{ id: "t", kind: "trigger", title: "A mano", trigger: "manual" }, { id: "fin", kind: "logic", title: "fin", op: "set", value: "otro" }] },
] };
tpl.steps = tpl.flows[0].steps;
/** Un «mundo»: un bot y una plantilla; `ventana()` crea otra instancia del motor sobre el mismo almacenamiento; las ejecuciones se juntan en `recs`. */
function mundo(dir = tmp(), plantilla: any = tpl, deps: Record<string, unknown> = {}) {
  const bot: any = { schema: "pradera.bot/1", id: "bot1", name: "Homura", kind: "gata", model: { file: "g.glb", anims: [] }, engine: "fake", vars: {}, template: { id: plantilla.id, version: 1 } };
  const recs: any[] = [], ch = new EventEmitter<void>();
  const store = { get bots() { return [bot]; }, bot: (id: string) => (id === bot.id ? bot : undefined), template: () => plantilla, onChange: ch.event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async (r: any) => { recs.push(r); }, gruposCuentas: [] };
  const ventanas: FlowRunner[] = [];
  const ventana = () => { const r = new FlowRunner(store as never, { run: async () => "[]" } as never, out as never, dir, undefined, undefined, { autoPoll: false, ...deps }); ventanas.push(r); return r; };
  return { dir, bot, recs, ventana, cerrar: () => ventanas.forEach(v => v.dispose()) };
}
/** Deja una orden como la escribiría el equipo (y la «envejece» para que no parezca a medio escribir). */
function orden(dir: string, id: string, contenido: string) {
  const d = path.join(dir, "ordenes"); fs.mkdirSync(d, { recursive: true });
  const f = path.join(d, `${id}.json`); fs.writeFileSync(f, contenido);
  const viejo = new Date(Date.now() - 10_000); fs.utimesSync(f, viejo, viejo);
  return f;
}
const resultado = (dir: string, id: string) => JSON.parse(fs.readFileSync(path.join(dir, "ordenes", "resultados", `${id}.json`), "utf8"));

// ---------------------------------------------------------------- 1. órdenes externas
test("orden válida con dos ventanas: corre UNA vez como «Ejecutar bot ahora», se mueve a tomadas y deja su resultado", async () => {
  const m = mundo(), v1 = m.ventana(), v2 = m.ventana();
  orden(m.dir, "homura-20261128", JSON.stringify({ bot: "bot1", flujo: "otro", motivo: "pieza para revisar", publicar: true, extra: { x: 1 } }));
  const tomadas = await Promise.all([v1.ordenes.sondear(), v2.ordenes.sondear()]);
  await Promise.all([v1.ordenes.esperar(), v2.ordenes.esperar()]);
  a.equal(tomadas[0] + tomadas[1], 1, "una sola ventana la toma");
  a.equal(m.recs.length, 1, "una sola corrida");
  a.deepEqual([m.recs[0].trigger, m.recs[0].flow, m.recs[0].ok], ["manual", "Otro", true], "manual, el flujo pedido");
  const r = resultado(m.dir, "homura-20261128");
  a.deepEqual([r.orden, r.bot, r.flujo, r.motivo, r.estado, r.runId], ["homura-20261128", "bot1", "otro", "pieza para revisar", "sin-pieza", m.recs[0].id]);          // r6: la plantilla de prueba no deja pieza: «sin-pieza», nunca «ok» en silencio
  a.ok(Date.parse(r.inicio) <= Date.parse(r.fin));
  a.equal(r.publicar, undefined, "las claves desconocidas se ignoran"); a.equal(r.extra, undefined);
  a.ok(fs.existsSync(path.join(m.dir, "ordenes", "tomadas", "homura-20261128.json")) && !fs.existsSync(path.join(m.dir, "ordenes", "homura-20261128.json")));
  // otra vuelta de las dos ventanas: nada nuevo
  a.deepEqual(await Promise.all([v1.ordenes.sondear(), v2.ordenes.sondear()]), [0, 0]); a.equal(m.recs.length, 1);
  m.cerrar();
});

test("orden con bot inexistente, flujo inexistente o JSON basura: resultado «invalida» con el motivo, sin correr y sin excepción", async () => {
  const m = mundo(), v = m.ventana();
  orden(m.dir, "sin-bot", JSON.stringify({ bot: "no-existe" }));
  orden(m.dir, "sin-flujo", JSON.stringify({ bot: "bot1", flujo: "publicar-en-todas" }));
  orden(m.dir, "basura", "{bot: 'bot1',,,");
  orden(m.dir, "lista", "[1,2]");
  orden(m.dir, "sin-nada", "{}");
  a.equal(await v.ordenes.sondear(), 5); await v.ordenes.esperar();
  a.equal(m.recs.length, 0, "nada corrió");
  const e = (id: string) => { const r = resultado(m.dir, id); a.equal(r.estado, "invalida", id); return r.error as string; };
  a.match(e("sin-bot"), /No existe un bot con id «no-existe»/);
  a.match(e("sin-flujo"), /no tiene el flujo «publicar-en-todas» \(tiene: principal, otro\)/);
  a.match(e("basura"), /no es JSON válido/); a.match(e("lista"), /debe ser un objeto/); a.match(e("sin-nada"), /Falta «bot»/);
  m.cerrar();
});

test("orden a medio escribir o con el bot ocupado: se deja para la próxima vuelta; la pura limpia la orden", async () => {
  const m = mundo(), v = m.ventana();
  const f = orden(m.dir, "recien", JSON.stringify({ bot: "bot1" }));
  const ahora = new Date(); fs.utimesSync(f, ahora, ahora);                      // recién escrita
  a.equal(await v.ordenes.sondear(), 0); a.ok(fs.existsSync(f), "espera a que deje de cambiar");
  const viejo = new Date(Date.now() - ESPERA_MS - 1000); fs.utimesSync(f, viejo, viejo);
  (v as any).running.add("bot1");
  a.equal(await v.ordenes.sondear(), 0, "el bot está corriendo en esta ventana: no se toma"); a.ok(fs.existsSync(f));
  (v as any).running.delete("bot1");
  a.equal(await v.ordenes.sondear(), 1); await v.ordenes.esperar(); a.equal(resultado(m.dir, "recien").estado, "sin-pieza");
  const flujos = (id: string) => (id === "b" ? ["principal"] : undefined);
  a.deepEqual(leerOrden('\uFEFF{"bot":" b ","motivo":"  x  ","flujo":"principal","otra":1}', flujos), { orden: { bot: "b", flujo: "principal", motivo: "x" } });
  a.match(leerOrden('{"bot":"b","flujo":3}', flujos).motivo!, /«flujo» debe ser/);
  m.cerrar();
});

// ---------------------------------------------------------------- 2. bandeja y contador del juez entre ventanas
const bloqueo = (n: string) => ({ botId: "bot1", bot: "Homura", runId: `run-${n}`, stepId: "redes", tarjeta: "Redes", titulo: n, red: "LinkedIn", destino: "LinkedIn" });
async function bandeja(dir: string) { const r = new RevisionesPublicacion(archivoRevisiones(dir)); await r.cargar(); return r; }
const enDisco = (dir: string) => (JSON.parse(fs.readFileSync(path.join(dir, "publicaciones.json"), "utf8")) as any[]).map(p => p.titulo).sort();

test("bandeja: una ventana con copia vieja ya no pisa la de otra; un vaciado externo se adopta y lo archivado no resucita", async () => {
  const dir = tmp(), A = await bandeja(dir), B = await bandeja(dir);              // B cargó antes de que existiera «x»
  await A.mostrarBloqueo(bloqueo("x"), "m"); await pausa(15);
  await B.mostrarBloqueo(bloqueo("y"), "m"); await pausa(15);
  a.deepEqual(enDisco(dir), ["x", "y"], "B fusionó antes de escribir: «x» sigue");
  await A.sincronizar(); a.deepEqual(A.lista().map(p => p.titulo).sort(), ["x", "y"], "A ve lo que guardó B");
  // borrar es una lápida: B (que todavía tiene «x») escribe otra cosa y «x» no vuelve
  const x = A.lista().find(p => p.titulo === "x")!; await A.eliminar(x.id); await pausa(15);
  await B.mostrarBloqueo(bloqueo("z"), "m"); await pausa(15);
  a.deepEqual(enDisco(dir), ["y", "z"]);
  // vaciado a mano (como hizo el equipo): las ventanas adoptan el disco y no reescriben lo viejo
  await pausa(15); fs.writeFileSync(path.join(dir, "publicaciones.json"), "[]"); await pausa(15);
  await A.mostrarBloqueo(bloqueo("w"), "m");
  a.deepEqual(enDisco(dir), ["w"], "ni «y» ni «z» vuelven");
  await B.sincronizar(); a.deepEqual(B.lista().map(p => p.titulo), ["w"]);
  // archivar desde A: B con su copia escribe algo y nada de lo archivado vuelve
  const archivadas = await A.archivarTodo(async items => { a.deepEqual(items.map(p => p.titulo), ["w"]); });
  a.equal(archivadas.length, 1);
  await B.mostrarBloqueo(bloqueo("v"), "m");
  a.deepEqual(enDisco(dir), ["v"]);
  a.ok(fs.existsSync(path.join(dir, "publicaciones.lapidas.json")), "las lápidas quedan en su archivo");
});

test("fusión: en ambos lados gana el cambio más reciente; una lápida vieja no mata un cambio posterior; sin cambios, el disco nuevo manda", () => {
  let t = Date.parse("2026-11-28T12:00:00Z");
  const reloj = () => new Date(t);
  const L = new ListaCompartida<{ id: string; v: number; mod?: string; at?: string }>(x => x.id, reloj);
  const base = [{ id: "a", v: 1, at: "2026-11-28T11:00:00Z" }, { id: "b", v: 1, at: "2026-11-28T11:00:00Z" }];
  const mem = L.adoptar({ items: base.map(x => ({ ...x })), mtime: t, lapidas: {} });
  t += 1000; mem[0].v = 2; L.sellar(mem);                                        // esta ventana cambia «a» a las 12:00:01
  const disco = { items: [{ id: "a", v: 3, at: "2026-11-28T11:00:00Z", mod: "2026-11-28T12:00:05Z" }, { id: "b", v: 9, at: "2026-11-28T11:00:00Z", mod: "2026-11-28T12:00:02Z" }], mtime: t + 4000, lapidas: { c: "2026-11-28T10:00:00Z" } };
  const r = L.fusionar(mem, disco);
  a.deepEqual(r.items.map(x => [x.id, x.v]), [["a", 3], ["b", 9]], "el disco tiene cambios más nuevos en los dos");
  const L2 = new ListaCompartida<{ id: string; mod?: string }>(x => x.id, reloj);
  a.deepEqual(L2.fusionar([{ id: "c", mod: "2026-11-28T12:00:00Z" }], { items: [], mtime: 0, lapidas: { c: "2026-11-28T10:00:00Z" } }).items.map(x => x.id), ["c"], "lápida anterior al cambio: sobrevive");
  a.deepEqual(L2.fusionar([{ id: "c", mod: "2026-11-28T09:00:00Z" }], { items: [], mtime: 0, lapidas: { c: "2026-11-28T10:00:00Z" } }).items, [], "lápida posterior: no vuelve");
});

test("contador del juez entre ventanas: no se pisan, ven lo de la otra y un archivo vaciado afuera se adopta", async () => {
  const dir = tmp();
  const A = new CiclosJuez(archivoCiclos(dir)), B = new CiclosJuez(archivoCiclos(dir)); await A.cargar(); await B.cargar();
  await A.contarAutomatica("bot1", "r1"); await pausa(15);
  await B.contarAutomatica("bot1", "r2"); await pausa(15);
  const ids = () => (JSON.parse(fs.readFileSync(path.join(dir, "ciclos-juez.json"), "utf8")) as any[]).map(c => c.runId).sort();
  a.deepEqual(ids(), ["r1", "r2"]);
  await B.contarAutomatica("bot1", "r1"); await pausa(15);
  a.equal(A.ver("bot1", "r1")?.usadas, 1, "A aún no sincroniza"); await A.sincronizar(); a.equal(A.ver("bot1", "r1")?.usadas, 2, "ve la vuelta que contó B");
  fs.writeFileSync(path.join(dir, "ciclos-juez.json"), "[]"); await pausa(15);
  await A.contarAutomatica("bot1", "r3");
  a.deepEqual(ids(), ["r3"], "lo vaciado afuera no vuelve");
  const archivados = await B.archivarTodo(async () => {}); a.deepEqual(archivados.map(c => c.runId), ["r3"]);
  await A.contarAutomatica("bot1", "r4"); a.deepEqual(ids(), ["r4"]);
});

// ---------------------------------------------------------------- 3. RSS y correo
test("RSS con dos ventanas: la entrada nueva corre una sola vez aunque las dos revisen a la vez", async () => {
  let feed: any[] = [{ titulo: "A", url: "https://x.cl/a", fecha: "2026-11-14", resumen: "" }];
  const rss: any = { schema: "pradera.flow/1", id: "rss", name: "rss", version: 1, steps: [{ id: "t", kind: "trigger", title: "Entrada", trigger: "rss", url: "https://x.cl/feed", every: 10 }, { id: "s", kind: "logic", title: "s", op: "set", value: "{{trigger.item.titulo}}" }] };
  const m = mundo(tmp(), rss, { articles: async () => { await pausa(30); return feed; } }), v1 = m.ventana(), v2 = m.ventana();
  a.equal(await v1.checkNow("bot1", "principal"), 0, "primera revisión: reconocimiento");
  feed = [{ titulo: "B", url: "https://x.cl/b", fecha: "2026-11-15", resumen: "" }, ...feed];
  const n = await Promise.all([v1.checkNow("bot1", "principal"), v2.checkNow("bot1", "principal")]);
  await pausa(100);
  a.equal(n[0] + n[1], 1, "una sola ventana la corre"); a.equal(m.recs.length, 1);
  m.cerrar();
});

// ---------------------------------------------------------------- 4. archivar y partir de cero
test("archivar (función pura): mueve carpetas de piezas y apartados; deja lápidas, cola de cupos y lo desconocido", () => {
  const plan = planArchivarPublicaciones([
    { nombre: "publicaciones.json", carpeta: false }, { nombre: "ciclos-juez.json", carpeta: false }, { nombre: "cadencia.json", carpeta: false }, { nombre: "cadencia", carpeta: true },
    { nombre: "cadencia-reclamos", carpeta: true }, { nombre: "publicaciones.lapidas.json", carpeta: false }, { nombre: "0b3f3f0e-1111-4a2b-9c3d-123456789abc", carpeta: true },
    { nombre: "ciclos-juez.corrupto-2026-11-27T10-00-00-000Z.json", carpeta: false }, { nombre: "publicaciones-mwwdtf9oj848-antes-comprobantes.json", carpeta: false },
    { nombre: "publicaciones.json.lock", carpeta: false }, { nombre: "notas-de-usuario.txt", carpeta: false }, { nombre: "no-es-uuid", carpeta: true },
  ], "C:/ejemplo/Pradera/respaldo-x");
  a.deepEqual(plan.carpetas, ["0b3f3f0e-1111-4a2b-9c3d-123456789abc"]);
  a.deepEqual(plan.archivos, ["ciclos-juez.corrupto-2026-11-27T10-00-00-000Z.json", "publicaciones-mwwdtf9oj848-antes-comprobantes.json"]);
  for (const k of ["cadencia.json", "cadencia", "cadencia-reclamos", "publicaciones.lapidas.json", "notas-de-usuario.txt", "no-es-uuid", "publicaciones.json.lock"]) a.ok(plan.conservar.includes(k), k);
  const d = destinoPorDefecto("C:/ejemplo/Pradera/Videos publicados", "C:/almacen", new Date(2026, 10, 28, 18, 24));
  a.equal(d, path.join("C:/ejemplo/Pradera", "respaldo-publicaciones-20261128-1824"));
  a.equal(destinoPorDefecto("", "C:/almacen", new Date(2026, 10, 28, 9, 5)), path.join("C:/almacen", "respaldos", "respaldo-publicaciones-20261128-0905"));
});

test("archivar (motor): respaldo completo, bandeja y contador vacíos con lápidas, cola de cupos intacta; otra ventana no lo resucita", async () => {
  const m = mundo(), v1 = m.ventana(), v2 = m.ventana(), pub = path.join(m.dir, "publicaciones");
  await Promise.all([(v1 as any).publicacionesReady, (v2 as any).publicacionesReady, (v1 as any).ciclosReady, (v2 as any).ciclosReady]);
  await v1.publicaciones.mostrarBloqueo(bloqueo("p1"), "m"); await v1.ciclos.contarAutomatica("bot1", "run-p1");
  const pieza = path.join(pub, "0b3f3f0e-1111-4a2b-9c3d-123456789abc"); fs.mkdirSync(pieza, { recursive: true }); fs.writeFileSync(path.join(pieza, "0.mp4"), "v");
  fs.writeFileSync(path.join(pub, "cadencia.json"), JSON.stringify({ espera: [], cupos: {}, producciones: {} }));
  await v2.publicaciones.sincronizar();                                              // v2 tiene «p1» en memoria
  const dest = path.join(tmp(), "respaldo-publicaciones-prueba");
  const r = await v1.archivarPublicaciones(dest);
  a.deepEqual([r.piezas, r.contadores, r.carpetas], [1, 1, 1]);
  a.deepEqual((JSON.parse(fs.readFileSync(path.join(dest, "publicaciones.json"), "utf8")) as any[]).map(p => p.titulo), ["p1"]);
  a.equal((JSON.parse(fs.readFileSync(path.join(dest, "ciclos-juez.json"), "utf8")) as any[]).length, 1);
  a.ok(fs.existsSync(path.join(dest, "bandeja", "0b3f3f0e-1111-4a2b-9c3d-123456789abc", "0.mp4")) && !fs.existsSync(pieza), "la carpeta de la pieza se movió");
  a.deepEqual(JSON.parse(fs.readFileSync(path.join(pub, "publicaciones.json"), "utf8")), []);
  a.ok(fs.existsSync(path.join(pub, "cadencia.json")), "la cola de cupos no se toca");
  await v2.publicaciones.mostrarBloqueo(bloqueo("nueva"), "m");
  a.deepEqual(enDisco(pub), ["nueva"], "«p1» no resucita desde la ventana vieja");
  await a.rejects(v1.archivarPublicaciones(dest), /ya tiene archivos/, "no se archiva encima de otro respaldo");
  await a.rejects(v1.archivarPublicaciones(path.join(pub, "x")), /dentro de la carpeta de publicaciones/);
  m.cerrar();
});
