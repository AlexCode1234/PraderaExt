/**
 * Pruebas del lote «control de flujo y datos» (las llama test/harness.ts): webhook real contra el servidor en un puerto libre,
 * «Según el valor», subflujos, flujo de error, «Si falla» por tarjeta, datos y fechas, aprobación, y disparadores RSS y correo con dobles.
 * Nada depende de internet: todo va contra 127.0.0.1 o contra dobles.
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as http from "node:http";
import * as net from "node:net";
import { validateFlow } from "../src/agent/contract";
import { CARDS, triggerTokens } from "../src/catalog";
import { compare, matchCase, runSort, runUnique, runLimit, runFields, runMerge, runDate, parseDate, formatDate, looksNumber, asList } from "../src/runner/modules";
import { FlowRunner, interpolate, type RunnerDeps } from "../src/runner/engine";
import { sameToken, parseHookBody, hookUrl, HOOK_MAX_BODY } from "../src/runner/webhook";
import { Databases } from "../src/runner/db";
import { Store } from "../src/store";
import type { Bot, EmailStep, FlowTemplate, LogicStep, RunRecord, Step } from "../src/types";
import { shown, hooks, config } from "./vscode-stub";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const L = (o: Record<string, unknown>) => ({ id: "x", kind: "logic", title: "x", ...o }) as unknown as LogicStep;
const T = (id: string, steps: unknown[], more: Record<string, unknown> = {}): FlowTemplate => ({ schema: "pradera.flow/1", id, name: id, version: 1, steps, ...more }) as unknown as FlowTemplate;
const trig = { id: "t", kind: "trigger", title: "inicio", trigger: "manual" };
const set = (id: string, value: string, more: Record<string, unknown> = {}) => ({ id, kind: "logic", title: id, op: "set", value, ...more });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const out = { appendLine: () => {}, append: () => {}, show: () => {} };

export async function controlTests(ok: Ok, eq: Eq, tmp: string, root: string) {
  let n = 0;
  /** Un Store de verdad sobre un contexto de extensión de mentira (estado y secretos en memoria, historial en disco). */
  async function world(tpl: FlowTemplate, o: { vars?: Record<string, string | null>; deps?: RunnerDeps; dbs?: boolean; secrets?: Record<string, string>; dir?: string } = {}) {
    const dir = o.dir ?? path.join(tmp, `ctl-${++n}`);
    const mem = new Map<string, unknown>(), sec = new Map<string, string>();
    const ctx = { globalStorageUri: { fsPath: dir }, globalState: { get: (k: string, d: unknown) => (mem.has(k) ? mem.get(k) : d), update: async (k: string, v: unknown) => void mem.set(k, v) },
      secrets: { get: async (k: string) => sec.get(k), store: async (k: string, v: string) => void sec.set(k, v), delete: async (k: string) => void sec.delete(k) } };
    const store = new Store(ctx as never);
    await store.saveTemplates([tpl]);
    const bot = await store.addBot({ kind: "robot", name: "Bolt", template: { id: tpl.id, version: tpl.version }, vars: o.vars ?? {} });
    for (const [k, v] of Object.entries(o.secrets ?? {})) sec.set(store.secretKey(bot.id, k), v);
    const dbs = o.dbs ? new Databases(ctx as never, path.join(root, "node_modules", "sql.js", "dist")) : undefined;
    const runner = new FlowRunner(store, { run: async () => "[]" } as never, out as never, dir, undefined, dbs, { autoPoll: false, ...o.deps });
    await runner.hooksReady;
    const runs = () => store.runs(bot.id);
    /** Espera a que el bot quede libre y devuelve su historial (lo más nuevo primero). */
    // Espera por condición con tope de ~30 s: con el equipo cargado (GPU generando) 6 s no alcanzaban y la prueba fallaba sin que hubiera defecto.
    const settled = async (min = 1): Promise<RunRecord[]> => { for (let i = 0; i < 2000; i++) { const r = await runs(); if (r.length >= min && !runner.isRunning(bot.id)) { await sleep(20); if (!runner.isRunning(bot.id)) return runs(); } await sleep(15); } return runs(); };
    return { store, bot, runner, runs, settled, dbs, sec, dir };
  }
  const last = (r: { steps: Array<{ title: string; output?: string; status: string; error?: string }> }) => r.steps[r.steps.length - 1];
  /** Prueba del editor de una plantilla suelta: títulos de las tarjetas que corrieron y salida de la última. */
  async function dry(tpl: FlowTemplate, flow?: string) {
    const w = await world(T("vacia", [trig]));
    const r = await w.runner.test(tpl, flow);
    w.runner.dispose();
    return { ...r, titles: r.steps.map(s => s.title), end: r.steps[r.steps.length - 1]?.output };
  }

  // ================================================================ datos
  console.log("datos: comparar, ordenar, únicos, recortar, columnas, unir");
  eq("comparar: números con $ y puntos, fechas por día, texto sin mayúsculas, contiene", [compare("$ 12.500", ">", "10000"), compare("9.990", "<", "10.000"), compare("2026-11-16T09:00:00Z", "==", "2026-11-16"), compare("2025-12-31", "<", "2026-01-01"), compare(" Pagado ", "==", "pagado"), compare("Gratis", ">", "0"), compare("Nueva IA de Claude", "contains", "claude"), compare("abc", "!=", "abd")], [true, true, true, true, true, false, true, true]);
  eq("según el valor: gana el primer caso que calza; ninguno = -1", [matchCase("$ 15.000", [{ equals: "pagado" }, { cmp: ">", value: "10000" }, { cmp: ">", value: "1" }]), matchCase("hola", [{ contains: "xyz" }, { equals: "chao" }]), matchCase("x", undefined), matchCase("2026-03-01", [{ cmp: "<", value: "2026-01-01" }, { cmp: ">=", value: "2026-01-01" }])], [1, -1, -1, 1]);
  const prod = [{ n: "Pan", p: "$ 1.990" }, { n: "Leche", p: "990" }, { n: "Queso", p: "$ 12.500" }, { n: "Sin precio" }, { n: "Agua", p: 600 }];
  eq("ordenar: números escritos como plata, de menor a mayor; sin valor al final", (runSort(L({ rows: JSON.stringify(prod), by: "p" })) as Array<{ n: string }>).map(r => r.n), ["Agua", "Leche", "Pan", "Queso", "Sin precio"]);
  eq("ordenar: de mayor a menor deja igual los sin valor al final", (runSort(L({ rows: JSON.stringify(prod), by: "p", dir: "desc" })) as Array<{ n: string }>).map(r => r.n), ["Queso", "Pan", "Leche", "Agua", "Sin precio"]);
  eq("ordenar: texto en español (tildes y ñ en su lugar)", (runSort(L({ rows: JSON.stringify(["zorro", "Álamo", "ñandú", "nube", "árbol", "Nogal"].map(n => ({ n }))), by: "n" })) as Array<{ n: string }>).map(r => r.n), ["Álamo", "árbol", "Nogal", "nube", "ñandú", "zorro"]);
  eq("ordenar: fechas, y texto que parece número no se confunde", [(runSort(L({ rows: JSON.stringify([{ f: "2026-11-16" }, { f: "2025-01-02T10:00:00Z" }, { f: "2026-02-01" }]), by: "f", dir: "desc" })) as Array<{ f: string }>).map(r => r.f.slice(0, 10)), (runSort(L({ rows: JSON.stringify([{ a: "Sala 10" }, { a: "Sala 9" }, { a: "Bodega 2" }]), by: "a" })) as Array<{ a: string }>).map(r => r.a)], [["2026-11-16", "2026-02-01", "2025-01-02"], ["Bodega 2", "Sala 9", "Sala 10"]]);
  eq("ordenar: lista vacía, columna que no existe (queda igual) y lista de textos sueltos", [runSort(L({ rows: "[]", by: "p" })), (runSort(L({ rows: JSON.stringify(prod), by: "no_existe" })) as Array<{ n: string }>).map(r => r.n), runSort(L({ rows: '["b","a","c"]', by: "" })), runSort(L({ rows: "", by: "x" }))], [[], prod.map(r => r.n), ["a", "b", "c"], []]);
  eq("ordenar: forzar texto ordena distinto que número", [(runSort(L({ rows: '[{"v":"10"},{"v":"9"},{"v":"100"}]', by: "v", as: "number" })) as Array<{ v: string }>).map(r => r.v), looksNumber("Producto 3"), looksNumber("$ 9.990"), looksNumber("12,5 %")], [["9", "10", "100"], false, true, true]);
  const dup = [{ url: "a.cl/1", t: "uno" }, { url: " A.CL/1 ", t: "repetida" }, { url: "a.cl/2", t: "dos" }, { t: "sin url" }, { t: "sin url 2" }, { url: "a.cl/2", t: "repetida 2" }];
  eq("únicos: por columna (sin mayúsculas ni espacios), conserva la primera y las que no traen la columna", (runUnique(L({ rows: JSON.stringify(dup), by: "url" })) as Array<{ t: string }>).map(r => r.t), ["uno", "dos", "sin url", "sin url 2"]);
  eq("únicos: por fila completa, lista vacía y textos sueltos", [runUnique(L({ rows: '[{"a":1},{"a":1},{"a":2},{"a":1,"b":2}]' })), runUnique(L({ rows: "[]", by: "x" })), runUnique(L({ rows: '["x","y","x"]' }))], [[{ a: 1 }, { a: 2 }, { a: 1, b: 2 }], [], ["x", "y"]]);
  const ten = JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  eq("recortar: primeras, últimas, con salto, más de las que hay, cero y vacía", [runLimit(L({ rows: ten, count: 3 })), runLimit(L({ rows: ten, count: 3, from: "last" })), runLimit(L({ rows: ten, count: 2, skip: 4 })), runLimit(L({ rows: ten, count: 2, skip: 1, from: "last" })), runLimit(L({ rows: ten, count: 99, skip: 8 })), runLimit(L({ rows: ten, count: 0 })), runLimit(L({ rows: ten, skip: 8 })), runLimit(L({ rows: "[]", count: 5 })), runLimit(L({ rows: ten, count: "2" }))],
    [[1, 2, 3], [8, 9, 10], [5, 6], [8, 9], [9, 10], [], [9, 10], [], [1, 2]]);
  const filas = JSON.stringify([{ "Código": "P-1", nombre: "Ñandú de peluche", precio: 9990, html: "<b>" }, { "Código": "P-2", nombre: "Camión", precio: 15000 }]);
  eq("columnas: dejar, renombrar y calcular con {{fila.columna}} (con tildes); la que falta queda vacía", runFields(L({ rows: filas, keep: "Código, nombre, stock", rename: { nombre: "producto" }, add: { detalle: "{{fila.Código}}: {{fila.nombre}} a ${{fila.precio}}" } })),
    [{ "Código": "P-1", producto: "Ñandú de peluche", stock: "", detalle: "P-1: Ñandú de peluche a $9990" }, { "Código": "P-2", producto: "Camión", stock: "", detalle: "P-2: Camión a $15000" }]);
  eq("columnas: quitar, lista vacía, textos sueltos y JSON escrito", [runFields(L({ rows: filas, drop: ["html", "precio", "no_existe"] })).map(r => Object.keys(r).join(",")), runFields(L({ rows: "[]", keep: "a" })), runFields(L({ rows: '["x"]', add: '{"doble": "{{fila.valor}}{{fila.valor}}"}' })), asList(' a , b\n c;;'), asList('["x", "y"]')],
    [["Código,nombre", "Código,nombre"], [], [{ valor: "x", doble: "xx" }], ["a", "b", "c"], ["x", "y"]]);
  ok("columnas: «rename» que no es un objeto se explica", (() => { try { runFields(L({ rows: filas, rename: "no soy json" })); return false; } catch (e) { return /objeto JSON/.test(String(e)); } })());
  const ventas = [{ rut: "11.111.111-1", total: 5000 }, { rut: "22.222.222-2", total: 700, ciudad: "" }, { rut: "99", total: 1 }], clientes = [{ rut: "22.222.222-2", nombre: "Doña Rosa", ciudad: "Talca" }, { rut: "11.111.111-1", nombre: "Panadería Ñuñoa", total: 999 }];
  eq("unir: una lista tras otra, y con listas vacías", [(runMerge(L({ rows: JSON.stringify(ventas), with: JSON.stringify(clientes) })) as unknown[]).length, runMerge(L({ rows: "[]", with: "[]" })), runMerge(L({ rows: '[{"a":1}]', with: "" }))], [5, [], [{ a: 1 }]]);
  eq("unir: buscar y completar por una columna (lo propio no se pisa, lo vacío se llena, sin pareja queda igual)", runMerge(L({ rows: JSON.stringify(ventas), with: JSON.stringify(clientes), mode: "lookup", on: "rut" })),
    [{ rut: "11.111.111-1", nombre: "Panadería Ñuñoa", total: 5000 }, { rut: "22.222.222-2", nombre: "Doña Rosa", ciudad: "Talca", total: 700 }, { rut: "99", total: 1 }]);
  eq("unir: la columna se llama distinto en la otra lista, y los números calzan aunque se escriban distinto", runMerge(L({ rows: '[{"id":"1.000","x":1},{"id":2,"x":2}]', with: '[{"codigo":1000,"n":"mil"},{"codigo":"2","n":"dos"}]', mode: "lookup", on: "id", onWith: "codigo" })), [{ n: "mil", id: "1.000", x: 1 }, { n: "dos", id: 2, x: 2 }]);
  ok("unir: cruzar sin decir por qué columna avisa", (() => { try { runMerge(L({ rows: "[{}]", with: "[{}]", mode: "lookup" })); return false; } catch (e) { return /columna/.test(String(e)); } })());

  console.log("fecha y hora");
  const now = new Date(2026, 10, 16, 14, 30, 0);      // lunes 16 de noviembre de 2026, 14:30 (hora local)
  eq("hoy ± días → AAAA-MM-DD; con horas incluye la hora", [runDate(L({ action: "add" }), now), runDate(L({ action: "add", days: -7 }), now), runDate(L({ days: "30" }), now), runDate(L({ action: "add", hours: 12 }), now), runDate(L({ action: "add", days: 1, hours: -3, value: "2026-11-16 02:00" }), now)],
    ["2026-11-16", "2026-11-09", "2026-12-16", "2026-11-17 02:30", "2026-11-16 23:00"]);
  eq("fin de mes, año bisiesto y fechas escritas a la chilena", [runDate(L({ value: "2026-01-31", days: 1 }), now), runDate(L({ value: "2028-02-28", days: 1 }), now), runDate(L({ value: "31-12-2026", days: 1 }), now), runDate(L({ value: "05/03/2026", days: 0 }), now), runDate(L({ value: "2026-11-16T23:30:00", days: 0, format: "date" }), now)],
    ["2026-02-01", "2028-02-29", "2027-01-01", "2026-03-05", "2026-11-16"]);
  eq("formatos", [runDate(L({ action: "format", value: "2026-11-16", format: "long" }), now), runDate(L({ action: "format", value: "2026-11-18", format: "weekday" }), now), runDate(L({ action: "format", value: "2026-03-05", format: "cl" }), now), runDate(L({ action: "format", format: "datetime" }), now), runDate(L({ action: "format", format: "time" }), now), runDate(L({ action: "format", value: "2026-03-05 07:08", format: "DD/MM/AAAA HH:mm" }), now), formatDate(now)],
    ["16 de noviembre de 2026", "miércoles", "05-03-2026", "2026-11-16 14:30", "14:30", "05/03/2026 07:08", "2026-11-16"]);
  eq("diferencia entre fechas: días por calendario, negativa hacia atrás, en horas y minutos", [runDate(L({ action: "diff", value: "2026-11-01", to: "2026-11-16" }), now), runDate(L({ action: "diff", value: "2026-12-25" }), now), runDate(L({ action: "diff", value: "2026-11-15" }), now), runDate(L({ action: "diff", value: "2026-11-16 08:00", to: "2026-11-16 14:30", unit: "hours" }), now), runDate(L({ action: "diff", value: "2026-11-16 14:00", unit: "minutes" }), now), runDate(L({ action: "diff", value: "2026-03-01", to: "2026-03-01" }), now)],
    [15, -39, 1, 6.5, 30, 0]);
  const bad = (o: Record<string, unknown>) => { try { runDate(L(o), now); return ""; } catch (e) { return String((e as Error).message); } };
  eq("fechas que no se entienden o no existen se explican en simple", [/no entiendo la fecha "mañana"/.test(bad({ value: "mañana" })), /no existe/.test(bad({ value: "31-02-2026" })), /no es un número/.test(bad({ days: "pocos" })), parseDate("hoy", now).hasTime, parseDate("ahora", now).hasTime], [true, true, true, false, true]);
  eq("el resultado calza con «Filtrar filas»", compare("2026-11-10", ">=", runDate(L({ days: -7 }), now)), true);
  eq("interpolación: nombres con tilde y con guion", interpolate("{{steps.fila.Código}}|{{trigger.headers.content-type}}|{{fila.x}}", { vars: {}, steps: { fila: { "Código": "P-1" } }, trigger: { headers: { "content-type": "application/json" } } }), "P-1|application/json|{{fila.x}}");

  // ================================================================ contrato y catálogo
  console.log("contrato y catálogo del control de flujo");
  const V = (steps: unknown[], more: Record<string, unknown> = {}) => validateFlow(T("x", [trig, ...steps], more)) ?? "";
  const sw = (o: Record<string, unknown>) => ({ id: "s1", kind: "logic", title: "según", op: "switch", value: "{{vars.X}}", ...o });
  eq("«Según el valor»: casos bien formados y destinos que existen", [V([sw({ cases: [{ label: "a", equals: "1", to: "s2" }, { contains: "x" }, { cmp: ">", value: "5", to: null }], default: "s2" }), set("s2", "x")]),
    /al menos un caso/.test(V([sw({ cases: [] })])), /al menos un caso/.test(V([sw({})])), /UNA condición/.test(V([sw({ cases: [{ label: "vacío" }] })])), /UNA condición/.test(V([sw({ cases: [{ equals: "1", contains: "x" }] })])),
    /comparación desconocida/.test(V([sw({ cases: [{ cmp: "~", value: "1" }] })])), /falta el valor/.test(V([sw({ cases: [{ cmp: ">" }] })])), /caso 2 de s1 apunta a una tarjeta inexistente/.test(V([sw({ cases: [{ equals: "1" }, { equals: "2", to: "nada" }] })])),
    /«si no»/.test(V([sw({ cases: [{ equals: "1" }], default: "nada" })])), /falta el valor a revisar/.test(V([sw({ value: "", cases: [{ equals: "1" }] })]))], ["", true, true, true, true, true, true, true, true, true]);
  const two = (a: unknown[], b: unknown[], more: Record<string, unknown> = {}) => validateFlow(T("x", [trig, ...a], { flows: [{ id: "a", name: "A", steps: [trig, ...a] }, { id: "b", name: "B", steps: [trig, ...b] }], ...more })) ?? "";
  const call = (flow: string) => ({ id: "c", kind: "logic", title: "llamar", op: "call", flow });
  eq("subflujo: debe existir, no puede ser él mismo ni cerrar un círculo", [two([call("b")], [set("s", "1")]), /no existe en la plantilla/.test(two([call("zzz")], [])), /su propio flujo/.test(two([call("a")], [])), /en círculo: A → B → A/.test(two([call("b")], [call("a")])), /falta elegir/.test(two([{ ...call(""), flow: undefined }], [])), /su propio flujo/.test(V([call("principal")])), /no existe/.test(V([call("otro")]))],
    ["", true, true, true, true, true, true]);
  eq("flujo de error: debe existir y la plantilla necesita varios flujos", [two([set("s", "1")], [set("s", "1")], { onError: { flow: "b" } }), /flujo de error "zzz" no existe/.test(two([], [], { onError: { flow: "zzz" } })), /varios flujos/.test(V([set("s", "1")], { onError: { flow: "x" } })),
    /su propio flujo de error/.test(validateFlow(T("x", [trig], { flows: [{ id: "a", name: "A", steps: [trig], onError: { flow: "a" } }, { id: "b", name: "B", steps: [trig] }] })) ?? "")], ["", true, true, true]);
  eq("«Si falla» por tarjeta y demás tarjetas nuevas", [V([set("s1", "a", { onError: "continue" }), set("s2", "b", { onError: "goto", onErrorTo: "s1" })]), /desconocido "ignorar"/.test(V([set("s1", "a", { onError: "ignorar" })])), /a dónde ir si falla/.test(V([set("s1", "a", { onError: "goto" })])), /inexistente/.test(V([set("s1", "a", { onError: "goto", onErrorTo: "nada" })])),
    /le falta el mensaje/.test(V([{ id: "s1", kind: "logic", title: "a", op: "approve" }])), /then\/else/.test(V([{ id: "s1", kind: "logic", title: "a", op: "approve", message: "¿?", then: "nada" }])), /le falta la lista/.test(V([{ id: "s1", kind: "logic", title: "o", op: "sort" }])),
    /segunda lista/.test(V([{ id: "s1", kind: "logic", title: "u", op: "merge", rows: "[]" }])), /columna por la que se cruzan/.test(V([{ id: "s1", kind: "logic", title: "u", op: "merge", rows: "[]", with: "[]", mode: "lookup" }])), /acción de fecha desconocida/.test(V([{ id: "s1", kind: "logic", title: "f", op: "date", action: "restar" }])),
    /operación desconocida "borrar"/.test(V([{ id: "s1", kind: "logic", title: "x", op: "borrar" }])), V([{ id: "s1", kind: "logic", title: "c", op: "fields", rows: "[]", add: { a: "{{fila.b}}" }, rename: '{"a":"b"}' }]), /objetos JSON/.test(V([{ id: "s1", kind: "logic", title: "c", op: "fields", rows: "[]", rename: "[1]" }]))],
    ["", true, true, true, true, true, true, true, true, true, true, "", true]);
  const vt = (t: Record<string, unknown>) => validateFlow(T("x", [{ id: "t", kind: "trigger", title: "t", ...t }, set("s1", "a")])) ?? "";
  eq("disparadores nuevos: webhook, RSS con dirección, correo con credenciales, error", [vt({ trigger: "webhook" }), vt({ trigger: "rss", url: "{{vars.RSS}}", every: 15 }), /necesita la dirección/.test(vt({ trigger: "rss" })), /1 o más/.test(vt({ trigger: "rss", url: "x", every: 0 })),
    vt({ trigger: "email", host: "{{vars.EMAIL_HOST}}", user: "{{vars.EMAIL_USER}}", pass: "{{vars.EMAIL_PASS}}" }), /"host", "user" y "pass"/.test(vt({ trigger: "email", host: "x" })), vt({ trigger: "error" }), /desconocido/.test(vt({ trigger: "telepatía" }))], ["", "", true, true, "", true, "", true]);
  const logic = CARDS.filter(c => c.kind === "logic").map(c => c.op), trigs = CARDS.filter(c => c.kind === "trigger").map(c => c.op);
  eq("catálogo: tarjetas nuevas en su grupo y disparadores nuevos", [["switch", "call", "return", "approve", "sort", "unique", "limit", "fields", "merge", "date"].filter(op => !logic.includes(op)), CARDS.filter(c => c.group === "Control").map(c => c.op).sort(), ["webhook", "rss", "email", "error"].filter(t => !trigs.includes(t)), CARDS.filter(c => c.kind === "logic" && c.writes).length],
    [[], ["approve", "call", "if", "paralelo", "return", "switch", "wait"], [], 0]);
  // cada tarjeta lógica del catálogo, recién arrastrada y con sus campos obligatorios llenos, debe ser aceptada por el contrato: no hay tarjetas que el motor no conozca
  const rej = CARDS.filter(c => c.kind === "logic" && c.op !== "each" && c.op !== "endEach").map(c => {
    const s = { id: "s1", kind: "logic", op: c.op, ...structuredClone(c.defaults) } as Record<string, unknown>;
    for (const fd of c.fields) if (fd.required && (s[fd.key] == null || s[fd.key] === "")) s[fd.key] = fd.type === "number" ? 1 : fd.type === "flow" ? "b" : fd.type === "cases" ? [{ equals: "1" }] : "x";
    if (c.op === "switch") s.cases = [{ label: "a", contains: "x" }];
    // «En paralelo» (2026-11-21) necesita sus ramas y dónde se juntan: tarjetas reales del flujo
    const extra = c.op === "paralelo" ? [set("r1", "a"), set("r2", "b"), set("fin", "c")] : [];
    if (c.op === "paralelo") Object.assign(s, { ramas: [{ label: "A", desde: "r1" }, { label: "B", desde: "r2" }], luego: "fin" });
    const e = validateFlow(T("x", [trig, s, ...extra], { flows: [{ id: "a", name: "A", steps: [trig, s, ...extra] }, { id: "b", name: "B", steps: [trig] }] }));
    return e ? `${c.op}: ${e}` : "";
  }).filter(Boolean);
  eq("catálogo: toda tarjeta lógica pasa la validación con sus valores de fábrica", rej, []);
  eq("{ } ofrece los datos del disparador que corresponde", [triggerTokens("webhook")[0][0], triggerTokens("rss").some(t => t[0] === "{{trigger.item.titulo}}"), triggerTokens("email").some(t => t[0] === "{{trigger.mail.subject}}"), triggerTokens("error").map(t => t[0]).slice(0, 3), triggerTokens("manual").some(t => t[0].includes("body")), triggerTokens("cron").some(t => t[0] === "{{date}}")],
    ["{{trigger.body}}", true, true, ["{{trigger.error}}", "{{trigger.step}}", "{{trigger.flow}}"], false, true]);
  const schema = JSON.parse(await fs.readFile(path.join(root, "schemas", "flow.schema.json"), "utf8"));
  const sOne = schema.definitions.step.oneOf as Array<{ properties: Record<string, { const?: string; enum?: string[] }> }>;
  eq("esquema JSON: conoce los disparadores, las operaciones, «Si falla» y el flujo de error", [["webhook", "rss", "email", "error"].every(x => sOne.find(o => o.properties.kind.const === "trigger")!.properties.trigger.enum!.includes(x)), logic.filter(op => !sOne.find(o => o.properties.kind.const === "logic")!.properties.op.enum!.includes(op!)), !!schema.definitions.base.properties.onError, !!schema.properties.onError, !!sOne.find(o => o.properties.kind.const === "logic")!.properties.cases], [true, [], true, true, true]);

  // ================================================================ motor: según el valor
  console.log("motor: «Según el valor»");
  const swTpl = (value: string) => T("sw", [trig,
    { id: "s1", kind: "logic", title: "según", op: "switch", value, saveAs: "ruta", cases: [{ label: "Pagado", equals: "pagado", to: "a" }, { label: "Caro", cmp: ">", value: "10.000", to: "b" }, { label: "Antiguo", cmp: "<", value: "2026-01-01", to: "c" }, { label: "IA", contains: "inteligencia", to: "d" }, { label: "Sigue", equals: "sigue" }, { label: "Fin", equals: "fin", to: null }], default: "e" },
    set("n", "siguiente:{{steps.ruta.salida}}", { next: null }), set("a", "A", { next: null }), set("b", "B", { next: null }), set("c", "C", { next: null }), set("d", "D", { next: null }), set("e", "E:{{steps.ruta.salida}}")]);
  eq("la plantilla de prueba valida", validateFlow(swTpl("x")), null);
  const ends: string[] = [];
  for (const v of ["PAGADO", "$ 12.500", "9.999", "2025-06-30", "2026-06-30", "Nueva Inteligencia artificial", "sigue", "fin", "otra cosa", ""]) { const r = await dry(swTpl(v)); ends.push(r.ok ? String(r.end) : "ERROR " + r.error); }
  eq("cada valor sale por su rama: igual, número, fecha, contiene, sin destino (sigue), fin y «si no»", ends, ["A", "B", "E:si no", "C", "E:si no", "D", "siguiente:Sigue", 'salió por «Fin» → termina aquí', "E:si no", "E:si no"]);
  { const r = await dry(swTpl("$ 12.500")); eq("la tarjeta anota por dónde salió y solo corre esa rama", [r.steps[1].output, r.titles], ['salió por «Caro» → sigue en "b"', ["inicio", "según", "b"]]); }
  { const r = await dry(T("sw2", [trig, set("v", '{"estado":"listo"}', { saveAs: "dato" }), { id: "s1", kind: "logic", title: "según", op: "switch", value: "{{steps.dato.estado}}", cases: [{ label: "ok", equals: "{{vars.NO}}listo", to: null }] }, set("z", "no debe llegar")])); eq("el valor y los casos aceptan {{…}}", [r.ok, r.titles], [true, ["inicio", "v", "según"]]); }

  // ================================================================ motor: subflujos
  console.log("motor: «Ejecutar otro flujo»");
  const subTpl = T("sub", [], { vars: { IVA: { default: "19" } }, flows: [
    { id: "main", name: "Principal", steps: [trig, set("s0", "antes"), { id: "s1", kind: "logic", title: "calcular", op: "call", flow: "doble", input: { n: 4, quien: "{{steps.s0}}" }, saveAs: "r" }, set("s2", "{{steps.r}}|{{steps.s0}}|{{steps.interno?}}")] },   // «?»: leer lo que no existe se pide explícito (guardia de dato faltante 2026-11-20)
    { id: "doble", name: "Doble", steps: [trig, set("interno", "{{trigger.body.n}}{{trigger.body.n}}-{{trigger.body.quien}}-{{vars.IVA}}-{{steps.s0?}}"), { id: "w", kind: "fs", title: "escribir", op: "write", path: path.join(tmp, "sub-no-debe-existir.txt"), content: "x" }, { id: "ret", kind: "logic", title: "devolver", op: "return", value: "resultado:{{steps.interno}}" }, set("nunca", "no llega")] },
    { id: "simple", name: "Simple", steps: [trig, set("a", "uno"), set("b", "último")] },
    { id: "main2", name: "Sin devolver", steps: [trig, { id: "s1", kind: "logic", title: "llamar", op: "call", flow: "simple" }, set("s2", "[{{steps.s1}}]")] },
  ] });
  subTpl.steps = subTpl.flows![0].steps;
  eq("la plantilla con subflujos valida", validateFlow(subTpl), null);
  { const r = await dry(subTpl, "main");
    eq("el subflujo recibe el input en {{trigger.body}}, comparte las entradas, tiene su propio contexto y devuelve lo que dice «Devolver»", [r.ok, r.end], [true, "resultado:44-antes-19-|antes|"]);
    eq("sus tarjetas quedan en el historial con el nombre de la que lo llamó; lo que sigue al «Devolver» no corre", r.titles, ["inicio", "s0", "calcular › inicio", "calcular › interno", "calcular › escribir", "calcular › devolver", "calcular", "s2"]);
    eq("en la prueba del editor lo que escribe dentro del subflujo también se salta", [r.steps[4].skipped, await fs.stat(path.join(tmp, "sub-no-debe-existir.txt")).then(() => true, () => false)], [true, false]); }
  { const r = await dry(subTpl, "main2"); eq("sin «Devolver» entrega lo último que dejó el subflujo", [r.ok, r.end], [true, "[último]"]); }
  { const w = await world(subTpl); await w.runner.run(w.bot.id, { type: "manual" }, "main"); const r = (await w.settled())[0];
    eq("en una ejecución real el subflujo sí escribe y el resultado llega igual", [r.ok, last(r).output, await fs.readFile(path.join(tmp, "sub-no-debe-existir.txt"), "utf8")], [true, "resultado:44-antes-19-|antes|", "x"]); w.runner.dispose(); }
  const chain = (k: number) => { const flows = Array.from({ length: k }, (_, i) => ({ id: `f${i}`, name: `F${i}`, steps: [trig, i < k - 1 ? { id: "c", kind: "logic", title: `nivel ${i + 1}`, op: "call", flow: `f${i + 1}` } : set("fondo", "llegué al fondo")] })); return T("cadena", flows[0].steps, { flows }); };
  { const okc = await dry(chain(6), "f0"), deep = await dry(chain(7), "f0");
    eq("profundidad: 5 niveles funcionan, el sexto se corta con un mensaje claro", [validateFlow(chain(7)), okc.ok, okc.end, deep.ok, /demasiados flujos uno dentro de otro \(máximo 5 niveles\)/.test(deep.error ?? "")], [null, true, "llegué al fondo", false, true]); }
  { const self = T("rec", [], { flows: [{ id: "a", name: "A", steps: [trig, call("b")] }, { id: "b", name: "B", steps: [trig, call("a")] }] }); self.steps = self.flows![0].steps;
    const r = await dry(self, "a");       // el contrato lo rechaza; si igual llegara al motor (plantilla antigua o editada a mano), no se queda dando vueltas
    eq("recursión: el motor la detecta y explica el círculo", [r.ok, /«A» terminaría ejecutándose dentro de sí mismo \(«A» → «B» → «A»\)/.test(r.error ?? ""), r.steps.length < 10], [false, true, true]);
    const gone = await dry(T("nf", [trig, call("fantasma")]));
    eq("flujo que no existe: mensaje claro", [gone.ok, /el flujo "fantasma" no existe/.test(gone.error ?? "")], [false, true]); }

  // ================================================================ motor: errores
  console.log("motor: flujo de error y «Si falla» por tarjeta");
  const boom = (id: string, more: Record<string, unknown> = {}) => ({ id, kind: "logic", title: "Calcular la fecha", op: "date", value: "esto no es una fecha", ...more });
  const errSteps = [{ id: "t", kind: "trigger", title: "falló", trigger: "error" }, set("s1", "{{trigger.error}}|{{trigger.step}}|{{trigger.flow}}|{{trigger.type}}")];
  { const tpl = T("err1", [trig, set("s0", "ok"), boom("s1"), set("s2", "no llega")], { vars: { CLAVE: { secret: true } }, flows: [{ id: "main", name: "Cobros", steps: [trig, set("s0", "clave {{vars.CLAVE}}"), boom("s1"), set("s2", "no llega")] }, { id: "aviso", name: "Si falla", steps: errSteps }], onError: { flow: "aviso" } });
    eq("la plantilla con flujo de error valida", validateFlow(tpl), null);
    const w = await world(tpl, { secrets: { CLAVE: "zafiro-777" } });
    await w.runner.run(w.bot.id, { type: "manual" }, "main");
    const rs = await w.settled(2);
    eq("al fallar un flujo corre el flujo de error, una sola vez", rs.map(r => [r.flow, r.trigger, r.ok]), [["Si falla", "error", true], ["Cobros", "manual", false]]);
    ok("el flujo de error recibe el mensaje, la tarjeta y el flujo que fallaron", /^Fecha y hora: no entiendo la fecha "esto no es una fecha".*\|Calcular la fecha\|Cobros\|error$/.test(last(rs[0]).output ?? ""), last(rs[0]).output);
    ok("la ejecución fallida queda en el historial con su error, sin el secreto", rs[1].steps.some(s => s.status === "error" && /no entiendo/.test(s.error ?? "")) && !JSON.stringify(rs).includes("zafiro-777") && JSON.stringify(rs[1]).includes("clave ••••"));
    await w.runner.run(w.bot.id, { type: "manual" }, "aviso");
    eq("el flujo de error, corrido a mano y sin fallar, no dispara nada más", (await w.settled(3)).length, 3);
    w.runner.dispose(); }
  { const tpl = T("err2", [], { flows: [{ id: "main", name: "Principal", steps: [trig, boom("s1")] }, { id: "aviso", name: "Aviso roto", steps: [errSteps[0], boom("s1", { title: "Aviso que también falla" })] }], onError: { flow: "aviso" } }); tpl.steps = tpl.flows![0].steps;
    const w = await world(tpl);
    await w.runner.run(w.bot.id, { type: "manual" }, "main"); await sleep(150);
    const rs = await w.settled(2);
    eq("no se encadena: si el flujo de error también falla, ahí termina", rs.map(r => [r.flow, r.trigger, r.ok]), [["Aviso roto", "error", false], ["Principal", "manual", false]]);
    await w.runner.run(w.bot.id, { type: "manual" }, "aviso"); await sleep(100);
    eq("ni se lanza a sí mismo cuando falla corrido a mano", (await w.settled(3)).length, 3);
    w.runner.dispose(); }
  { const tpl = T("err3", [], { flows: [{ id: "a", name: "Con el suyo", steps: [trig, boom("s1")], onError: { flow: "propio" } }, { id: "b", name: "Con el general", steps: [trig, boom("s1")] }, { id: "propio", name: "Propio", steps: errSteps }, { id: "general", name: "General", steps: errSteps }], onError: { flow: "general" } }); tpl.steps = tpl.flows![0].steps;
    eq("flujo de error por flujo: valida", validateFlow(tpl), null);
    const w = await world(tpl);
    await w.runner.run(w.bot.id, { type: "manual" }, "a"); await w.settled(2);
    await w.runner.run(w.bot.id, { type: "manual" }, "b");
    eq("el flujo de error propio de un flujo manda sobre el de la plantilla", (await w.settled(4)).map(r => r.flow), ["General", "Con el general", "Propio", "Con el suyo"]);
    w.runner.dispose(); }
  { const r = await dry(T("oe1", [trig, boom("s1", { onError: "continue", saveAs: "fecha" }), set("s2", "sigo: {{steps.error.mensaje}} en {{steps.error.tarjeta}} [{{steps.fecha}}]")]));
    eq("«Si falla: seguir»: el flujo termina bien, el error queda anotado y disponible", [r.ok, r.steps.map(s => s.status), /no entiendo la fecha.*el flujo siguió/.test(r.steps[1].error ?? ""), /^sigo: Fecha y hora: no entiendo.* en Calcular la fecha \[\]$/.test(r.end ?? "")], [true, ["ok", "error", "ok"], true, true]); }
  { const r = await dry(T("oe2", [trig, boom("s1", { onError: "goto", onErrorTo: "s3" }), set("s2", "saltada"), set("s3", "plan B"), set("s4", "fin")]));
    eq("«Si falla: ir a…» salta a la tarjeta elegida", [r.ok, r.titles, r.end], [true, ["inicio", "Calcular la fecha", "s3", "s4"], "fin"]); }
  { const r = await dry(T("oe3", [trig, boom("s1"), set("s2", "no llega")])), r2 = await dry(T("oe4", [trig, boom("s1", { onError: "stop" }), set("s2", "no llega")]));
    eq("sin elegir nada (o «detener») el flujo se detiene como siempre", [r.ok, r.titles, r2.ok, /no entiendo/.test(r.error ?? "")], [false, ["inicio", "Calcular la fecha"], false, true]); }
  { const r = await dry(T("oe5", [trig, { id: "e", kind: "logic", title: "cada", op: "each", rows: '[{"f":"2026-01-01"},{"f":"mala"}]', saveAs: "fila" }, { id: "d", kind: "logic", title: "sumar", op: "date", value: "{{steps.fila.f}}", days: 1, onError: "continue" }, set("x", "{{steps.fila.f}}→{{steps.d}}"), { id: "f", kind: "logic", title: "fin", op: "endEach", value: "{{steps.x}}", saveAs: "todo" }]));
    eq("dentro de un ciclo, «seguir» manda sobre «saltar la fila»: la fila que falló igual llega al final", [r.ok, r.end], [true, JSON.stringify(["2026-01-01→2026-01-02", 'mala→{"error":"Fecha y hora: no entiendo la fecha \\"mala\\". Escríbela como AAAA-MM-DD (por ejemplo 2026-11-16) o DD-MM-AAAA"}'], null, 1)]); }

  // ================================================================ motor: aprobación
  console.log("motor: «Esperar aprobación»");
  const apTpl = (more: Record<string, unknown> = {}) => T("ap", [trig, set("s0", "publicar oferta"), { id: "s1", kind: "logic", title: "¿Publico?", op: "approve", message: "¿Publico «{{steps.s0}}»?", timeout: 30, then: "si", else: "no", saveAs: "visto", ...more }, set("si", "PUBLICADO: {{steps.visto.motivo}}", { next: null }), set("no", "NO SE PUBLICA: {{steps.visto.motivo}}")]);
  eq("la plantilla con aprobación valida", validateFlow(apTpl()), null);
  const approve = async (answer: (() => unknown) | undefined, more: Record<string, unknown> = {}) => { hooks.answer = answer ? (_l, _m, items) => (items.includes("Aprobar") ? answer() : undefined) : undefined; const w = await world(apTpl(more)); const at = shown.length; await w.runner.run(w.bot.id, { type: "manual" }); const r = (await w.settled())[0]; w.runner.dispose(); hooks.answer = undefined; return { r, asked: shown.slice(at).find(x => /aprobación/.test(x)) ?? "" }; };
  { const a = await approve(() => "Aprobar"); eq("aprobada: sigue por «Aprobada» y muestra el mensaje con sus botones", [a.r.ok, last(a.r).output, a.asked], [true, "PUBLICADO: aprobada", "info: Bolt pide tu aprobación: ¿Publico «publicar oferta»?"]); }
  { const a = await approve(() => "Rechazar"); eq("rechazada: sigue por «Rechazada»", [a.r.ok, last(a.r).output, a.r.steps[2].output], [true, "NO SE PUBLICA: rechazada", 'rechazada → sigue en "no"']); }
  { const t0 = Date.now(), a = await approve(() => new Promise(() => {}), { timeout: 0.15 }); eq("tiempo agotado: cuenta como rechazada y se anota", [a.r.ok, last(a.r).output, Date.now() - t0 < 5000], [true, "NO SE PUBLICA: nadie respondió en 0.15 s", true]); }
  { const a = await approve(undefined); eq("cerrar el aviso sin responder: rechazada", last(a.r).output, "NO SE PUBLICA: se cerró el aviso sin responder"); }
  { const a = await approve(() => "Rechazar", { else: undefined }); eq("rechazada sin camino elegido: el flujo termina ahí (nunca sigue como si se hubiera aprobado)", [a.r.ok, a.r.steps.map(s => s.title)], [true, ["inicio", "s0", "¿Publico?"]]); }
  { hooks.answer = () => { throw new Error("no debe preguntar en la prueba"); }; const r = await dry(apTpl()); hooks.answer = undefined;
    eq("en la prueba del editor se considera aprobada, sin preguntar, y queda anotado", [r.ok, r.steps[2].output, r.end], [true, 'en la prueba se considera aprobada → sigue en "si"', "PUBLICADO: prueba"]); }

  // ================================================================ webhook
  console.log("webhook: servidor local, token y payload");
  eq("token: comparación exacta, y vacío nunca vale", [sameToken("abc", "abc"), sameToken("abc", "abd"), sameToken("", ""), sameToken("abc", undefined), sameToken(undefined, "abc"), sameToken("abc", "abcd")], [true, false, false, false, false, false]);
  eq("cuerpo: JSON, JSON sin cabecera, texto, formulario, JSON roto y vacío", [parseHookBody('{"a":1}', "application/json"), parseHookBody(' [1,2] ', "text/plain"), parseHookBody("hola", "text/plain"), parseHookBody("a=1&b=dos", "application/x-www-form-urlencoded"), parseHookBody("{roto", "application/json"), parseHookBody("", ""), parseHookBody("", "application/json")], [{ a: 1 }, [1, 2], "hola", { a: "1", b: "dos" }, "{roto", "", null]);
  config["webhook.port"] = 0;                           // 0 = un puerto libre cualquiera
  const hookTpl = T("hook", [], { flows: [
    { id: "recibir", name: "Recibir", steps: [{ id: "t", kind: "trigger", title: "Llega un webhook", trigger: "webhook" }, set("s1", "{{trigger.body.cliente}}|{{trigger.body.items.0.sku}}|{{trigger.query.origen}}|{{trigger.headers.x-extra}}|token:{{trigger.headers.x-pradera-token}}{{trigger.query.token}}|{{trigger.type}}|{{trigger.body}}")] },
    { id: "otro", name: "A mano", steps: [trig, set("s1", "manual")] },
  ] }); hookTpl.steps = hookTpl.flows![0].steps;
  {
    const w = await world(hookTpl);
    const port = w.runner.hooks.port, token = (await w.store.webhookToken(w.bot.id))!;
    const url = hookUrl(port, w.bot.id, "recibir");
    const post = async (u: string, body: string | undefined, headers: Record<string, string> = {}, method = "POST") => { const r = await fetch(u, { method, body, headers }); const text = await r.text(); let json: Record<string, unknown> = {}; try { json = JSON.parse(text); } catch { /* no es JSON */ } return { status: r.status, json }; };
    const info = w.runner.webhookInfo();
    eq("el servidor se levanta solo, en 127.0.0.1, y el bot recibe su token y su dirección", [w.runner.hooks.listening, port > 0, token.length >= 32, info.hooks[w.bot.id], info.listening, JSON.stringify(info).includes(token)], [true, true, true, [{ flow: "recibir", name: "Recibir", url }], true, false]);
    const r1 = await post(url + "?origen=tienda", JSON.stringify({ cliente: "Ñandú SpA", items: [{ sku: "P-1" }] }), { "content-type": "application/json", "x-pradera-token": token, "x-extra": "extra-1" });
    eq("POST con el token en la cabecera → 202 y el id de la ejecución, de inmediato", [r1.status, r1.json.ok, typeof r1.json.run], [202, true, "string"]);
    const done = (await w.settled())[0];
    eq("el flujo corre con el payload: cuerpo JSON, parámetros y cabeceras; el token no aparece en ninguna parte", [done.id, done.ok, done.trigger, last(done).output], [r1.json.run, true, "webhook", 'Ñandú SpA|P-1|tienda|extra-1|token:|webhook|{"cliente":"Ñandú SpA","items":[{"sku":"P-1"}]}']);
    const r2 = await post(`${url}?token=${encodeURIComponent(token)}&origen=q`, "solo texto", { "content-type": "text/plain" });
    const done2 = (await w.settled(2))[0];
    eq("POST con ?token= y cuerpo de texto → 202; el token tampoco queda en {{trigger.query}}", [r2.status, done2.id === r2.json.run, last(done2).output], [202, true, "||q||token:|webhook|solo texto"]);
    const r3 = await post(url, JSON.stringify({ cliente: token }), { "content-type": "application/json", "x-pradera-token": token });
    const done3 = (await w.settled(3))[0];
    ok("si el cuerpo trae el token, el historial lo guarda tapado", r3.status === 202 && !JSON.stringify(done3).includes(token) && /••••/.test(last(done3).output ?? ""), last(done3).output);
    eq("sin token, con token malo, con el de otro largo, o hacia un bot que no existe → 401 (no se sabe si la ruta existe)", [(await post(url, "{}")).status, (await post(url, "{}", { "x-pradera-token": token.slice(0, -1) + (token.endsWith("A") ? "B" : "A") })).status, (await post(url + "?token=x", "{}")).status, (await post(hookUrl(port, "noexiste", "recibir"), "{}", { "x-pradera-token": token })).status, (await post(hookUrl(port, "noexiste", "recibir"), "{}")).status], [401, 401, 401, 401, 401]);
    w.runner.hooks.limiter.reset();                      // 5+ tokens malos seguidos bloquean al origen (se prueba aparte, en test/seguridad.ts); aquí se limpia para seguir
    eq("ruta inexistente → 404 (otra dirección; flujo que no existe o sin webhook, ya con token válido)", [(await post(`http://127.0.0.1:${port}/`, "{}")).status, (await post(`http://127.0.0.1:${port}/hook/${w.bot.id}`, "{}", { "x-pradera-token": token })).status, (await post(hookUrl(port, w.bot.id, "fantasma"), "{}", { "x-pradera-token": token })).status, (await post(hookUrl(port, w.bot.id, "otro"), "{}", { "x-pradera-token": token })).status], [404, 404, 404, 404]);
    eq("otro método → 405", [(await post(url, undefined, { "x-pradera-token": token }, "GET")).status, (await post(url, "{}", { "x-pradera-token": token }, "PUT")).status, (await post(url, undefined, {}, "DELETE")).status], [405, 405, 405]);
    const big = "x".repeat(HOOK_MAX_BODY + 10);
    const chunked = await new Promise<number>((res, rej) => { const rq = http.request({ host: "127.0.0.1", port, path: `/hook/${w.bot.id}/recibir`, method: "POST", headers: { "x-pradera-token": token, "transfer-encoding": "chunked" } }, rs => { rs.resume(); res(rs.statusCode ?? 0); }); rq.on("error", rej); for (let i = 0; i < 12; i++) rq.write("y".repeat(100_000)); rq.end(); });
    eq("cuerpo de más de 1 MB → 413 (avisado de antemano o enviado por partes) y no corre nada", [(await post(url, big, { "x-pradera-token": token })).status, chunked, (await post(url, "x".repeat(HOOK_MAX_BODY - 10), { "x-pradera-token": token, "content-type": "text/plain" })).status, (await w.settled(4)).length], [413, 413, 202, 4]);
    const both = await Promise.all([post(url, '{"cliente":"uno"}', { "x-pradera-token": token }), post(url, '{"cliente":"dos"}', { "x-pradera-token": token })]);
    const after = await w.settled(6);
    eq("dos webhooks seguidos: el segundo espera en la cola y ninguno se pierde", [both.map(b => b.status), after.length, after.slice(0, 2).map(r => r.id).sort(), after.slice(0, 2).every(r => r.ok)], [[202, 202], 6, both.map(b => String(b.json.run)).sort(), true]);
    const tr = await w.runner.test(hookTpl, "recibir", undefined, w.bot.id);
    ok("la prueba del editor usa como muestra el último webhook recibido", tr.ok && /^(uno|dos)\|/.test(tr.steps[1].output ?? ""), tr.steps[1]?.output);
    const fresh = await w.store.resetWebhookToken(w.bot.id);
    eq("regenerar el token: el anterior deja de servir de inmediato", [fresh !== token, (await post(url, "{}", { "x-pradera-token": token })).status, (await post(url, "{}", { "x-pradera-token": fresh })).status], [true, 401, 202]);
    await w.settled(7);
    await w.store.updateBot({ id: w.bot.id, asleep: true }); await w.runner.hooksReady;
    eq("al dormir el bot el servidor se apaga (nadie más lo necesita)", [w.runner.hooks.listening, w.runner.agenda.webhooks, await fetch(url, { method: "POST", body: "{}", headers: { "x-pradera-token": fresh } }).then(r => r.status, () => "sin conexión")], [false, false, "sin conexión"]);
    await w.store.updateBot({ id: w.bot.id, asleep: false }); await w.runner.hooksReady;
    const url2 = hookUrl(w.runner.hooks.port, w.bot.id, "recibir");
    eq("al despertarlo vuelve a escuchar, con el mismo token", [w.runner.hooks.listening, (await post(url2, '{"cliente":"despierto"}', { "x-pradera-token": fresh })).status], [true, 202]);
    await w.settled(8);
    await w.store.removeBot(w.bot.id); await w.runner.hooksReady;
    eq("al quitar el bot se apaga el servidor y se borra su token", [w.runner.hooks.listening, await w.store.webhookToken(w.bot.id)], [false, undefined]);
    w.runner.dispose();
  }
  {
    const busy = net.createServer(); await new Promise<void>(r => busy.listen(0, "127.0.0.1", r));
    config["webhook.port"] = (busy.address() as net.AddressInfo).port;
    const at = shown.length, w = await world(hookTpl);
    const info = w.runner.webhookInfo(), t = await w.runner.test(hookTpl, "otro");
    eq("puerto ocupado: aviso claro, el servidor queda apagado y el resto de Pradera sigue funcionando", [w.runner.hooks.listening, /ya lo está usando otro programa/.test(info.error ?? ""), shown.slice(at).filter(x => /^warn: Pradera no pudo recibir webhooks/.test(x)).length, t.ok], [false, true, 1, true]);
    w.runner.dispose(); await new Promise(r => busy.close(r));
    config["webhook.port"] = 0;
  }
  {
    const w = await world(T("sinhook", [trig, set("s1", "x")]));
    eq("sin flujos con webhook el servidor ni se levanta", [w.runner.hooks.listening, w.runner.agenda.webhooks, Object.keys(w.runner.webhookInfo().hooks)], [false, false, []]);
    w.runner.dispose();
  }
  {
    const tpl = JSON.parse(await fs.readFile(path.join(root, "templates", "webhook-a-tabla.flow.json"), "utf8")) as FlowTemplate;
    const w = await world(tpl, { dbs: true });
    const token = (await w.store.webhookToken(w.bot.id))!, url = hookUrl(w.runner.hooks.port, w.bot.id, "principal");
    const send = (body: string) => fetch(url, { method: "POST", body, headers: { "x-pradera-token": token, "content-type": "application/json" } }).then(r => r.status);
    const at = shown.length;
    eq("plantilla webhook-a-tabla: acepta un objeto y una lista", [await send('{"cliente":"Doña Rosa","total":12500}'), (await w.settled(1)).length, await send('[{"cliente":"Panadería Ñuñoa","total":990},{"cliente":"Almacén El Sol","total":4500,"nota":"urgente"}]'), (await w.settled(2)).every(r => r.ok)], [202, 1, 202, true]);
    const rows = await w.dbs!.step({ id: "q", kind: "db", title: "", op: "query", sql: "SELECT cliente, total, nota FROM webhook_recibidos ORDER BY total" } as never) as Array<Record<string, unknown>>;
    eq("…y las filas quedan en la tabla de la base «pradera», con aviso", [rows.map(r => [r.cliente, r.total, r.nota ?? null]), shown.slice(at).filter(x => /guardé \d fila/.test(x)).map(x => x.replace(/^.*guardé (\d).*$/, "$1"))], [[["Panadería Ñuñoa", 990, null], ["Almacén El Sol", 4500, "urgente"], ["Doña Rosa", 12500, null]], ["1", "2"]]);
    eq("…y un cuerpo que no son filas se avisa sin fallar", [await send('"solo un texto"'), (await w.settled(3))[0].ok, shown.slice(at).some(x => /^warn: .*sin datos que guardar/.test(x))], [202, true, true]);
    w.runner.dispose();
  }

  // ================================================================ RSS y correo
  console.log("disparadores: RSS y correo (con dobles)");
  {
    let feed = [{ titulo: "B", url: "https://x.cl/b", fecha: "2026-11-15", resumen: "rb" }, { titulo: "A", url: "https://x.cl/a", fecha: "2026-11-14", resumen: "ra" }];
    const asked: string[] = [];
    const deps: RunnerDeps = { articles: async (url, limit) => { asked.push(`${url}#${limit}`); await sleep(30); return feed; } };
    const tpl = T("rss", [{ id: "t", kind: "trigger", title: "Entrada nueva", trigger: "rss", url: "{{vars.RSS}}", every: 10 }, set("s1", "{{trigger.item.titulo}}|{{trigger.item.url}}|{{trigger.item.fecha}}|{{trigger.item.resumen}}|{{trigger.type}}")], { vars: { RSS: { default: "https://x.cl/feed" } } });
    const w = await world(tpl, { deps });
    eq("el flujo queda agendado para revisarse (sin servidor de webhooks)", [w.runner.agenda.polls, w.runner.agenda.webhooks], [[`${w.bot.id}:principal`], false]);
    eq("primera revisión: toma nota de lo que ya hay y no dispara nada", [await w.runner.checkNow(w.bot.id, "principal"), (await w.runs()).length, asked], [0, 0, ["https://x.cl/feed#30"]]);
    eq("segunda revisión sin novedades: nada", [await w.runner.checkNow(w.bot.id, "principal"), (await w.runs()).length], [0, 0]);
    feed = [{ titulo: "D", url: "https://x.cl/d", fecha: "2026-11-16", resumen: "rd" }, { titulo: "C", url: "https://x.cl/c", fecha: "2026-11-16", resumen: "rc" }, ...feed];
    eq("dos entradas nuevas: una ejecución por cada una, de la más antigua a la más nueva", [await w.runner.checkNow(w.bot.id, "principal"), (await w.settled(2)).map(r => [r.trigger, r.ok, last(r).output])], [2, [["rss", true, "D|https://x.cl/d|2026-11-16|rd|rss"], ["rss", true, "C|https://x.cl/c|2026-11-16|rc|rss"]]]);
    eq("revisar otra vez no repite ninguna", [await w.runner.checkNow(w.bot.id, "principal"), (await w.runs()).length], [0, 2]);
    feed = [{ titulo: "E", url: "https://x.cl/e", fecha: "2026-11-16", resumen: "" }, ...feed];
    const twice = await Promise.all([w.runner.checkNow(w.bot.id, "principal"), w.runner.checkNow(w.bot.id, "principal")]);
    eq("dos revisiones a la vez no se pisan: la entrada nueva corre una sola vez", [twice.reduce((a, b) => a + b, 0), (await w.settled(3)).length], [1, 3]);
    feed = [{ titulo: "F", url: "https://x.cl/f", fecha: "2026-11-16", resumen: "" }, ...feed];
    await w.store.updateBot({ id: w.bot.id, asleep: true });
    eq("bot dormido: no revisa ni corre", [await w.runner.checkNow(w.bot.id, "principal"), w.runner.agenda.polls, (await w.runs()).length], [0, [], 3]);
    await w.store.updateBot({ id: w.bot.id, asleep: false });
    w.runner.dispose();
    // otra sesión del IDE: lo ya visto se recuerda en disco
    const w2r = new FlowRunner(w.store, { run: async () => "[]" } as never, out as never, w.dir, undefined, undefined, { autoPoll: false, ...deps });
    eq("lo ya visto se recuerda al reabrir: solo corre la que llegó mientras dormía", [await w2r.checkNow(w.bot.id, "principal"), last((await w.settled(4))[0]).output?.slice(0, 1), await w2r.checkNow(w.bot.id, "principal")], [1, "F", 0]);
    await w.store.updateBot({ id: w.bot.id, vars: { RSS: "https://otro.cl/feed" } });
    eq("si cambia la dirección, la primera revisión de la nueva vuelve a ser solo de reconocimiento", [await w2r.checkNow(w.bot.id, "principal"), (await w.runs()).length, asked.at(-1)], [0, 4, "https://otro.cl/feed#30"]);
    await w2r.run(w.bot.id, { type: "manual" });
    const t = await w2r.test(tpl, undefined, undefined, w.bot.id);
    eq("a mano y en la prueba del editor se usa la entrada más reciente como muestra", [last((await w.settled(5))[0]).output, t.steps[1].output], ["F|https://x.cl/f|2026-11-16||manual", "F|https://x.cl/f|2026-11-16||manual"]);
    feed = []; eq("fuente vacía o caída: no dispara ni rompe", [await w2r.checkNow(w.bot.id, "principal"), await new FlowRunner(w.store, {} as never, out as never, w.dir, undefined, undefined, { autoPoll: false, articles: async () => { throw new Error("sin red"); } }).checkNow(w.bot.id, "principal")], [0, 0]);
    w2r.dispose();
  }
  {
    const tpl = JSON.parse(await fs.readFile(path.join(root, "templates", "rss-a-aviso.flow.json"), "utf8")) as FlowTemplate;
    let feed: Array<Record<string, string>> = [{ titulo: "viejo", url: "u0" }];
    const w = await world(tpl, { deps: { articles: async () => feed }, vars: { PALABRA_URGENTE: "caída", PALABRA_INTERES: "agente" } });
    await w.runner.checkNow(w.bot.id, "principal");
    feed = [{ titulo: "Receta de pan", url: "u3", resumen: "nada que ver" }, { titulo: "Nuevo AGENTE de compras", url: "u2", resumen: "" }, { titulo: "Reportan Caída del servicio", url: "u1", resumen: "" }, ...feed];
    const at = shown.length;
    eq("plantilla rss-a-aviso: una ejecución por entrada y un aviso distinto según la palabra del título", [await w.runner.checkNow(w.bot.id, "principal"), (await w.settled(3)).map(r => r.ok), shown.slice(at)],
      [3, [true, true, true], ["warn: Bolt: Ojo, salió algo sobre «caída»: Reportan Caída del servicio\nu1", "info: Bolt: Para leer con calma: Nuevo AGENTE de compras\nu2"]]);
    w.runner.dispose();
    const roto = structuredClone(tpl); (roto.flows![0].steps as unknown[]).splice(1, 0, boom("x")); roto.steps = roto.flows![0].steps; roto.id = "rss-roto";
    feed = [{ titulo: "viejo", url: "u0" }];
    const w2 = await world(roto, { deps: { articles: async () => feed } });
    await w2.runner.checkNow(w2.bot.id, "principal"); feed = [{ titulo: "nuevo", url: "u9" }, ...feed];
    const at2 = shown.length; await w2.runner.checkNow(w2.bot.id, "principal"); await w2.settled(2);
    ok("…y si una tarjeta falla, su flujo de error avisa qué pasó y dónde", shown.slice(at2).some(x => /^error: Bolt: «Revisar el RSS» falló en la tarjeta «Calcular la fecha»: Fecha y hora: no entiendo/.test(x)), JSON.stringify(shown.slice(at2)));
    w2.runner.dispose();
  }
  {
    let inbox = [{ uid: 7, from: "ana@x.cl", fromName: "Ana", subject: "Hola", text: "primero", messageId: "<m7>", date: "2026-11-16T10:00:00Z" }];
    const got: EmailStep[] = [];
    const deps: RunnerDeps = { mail: async s => { got.push(s); return inbox; } };
    const tpl = T("mail", [{ id: "t", kind: "trigger", title: "Llega un correo", trigger: "email", host: "{{vars.EMAIL_HOST}}", user: "{{vars.EMAIL_USER}}", pass: "{{vars.EMAIL_PASS}}", every: 5 }, set("s1", "{{trigger.mail.from}}|{{trigger.mail.fromName}}|{{trigger.mail.subject}}|{{trigger.mail.text}}|{{trigger.mail.uid}}|{{trigger.type}}")],
      { vars: { EMAIL_HOST: { default: "imap.x.cl" }, EMAIL_USER: { default: "yo@x.cl" }, EMAIL_PASS: { secret: true } } });
    eq("la plantilla con disparador de correo valida", validateFlow(tpl), null);
    const w = await world(tpl, { deps });
    const at = shown.length;
    eq("sin la contraseña guardada: no revisa, no pregunta nada y no falla", [await w.runner.checkNow(w.bot.id, "principal"), got.length, shown.length - at], [0, 0, 0]);
    w.sec.set(w.store.secretKey(w.bot.id, "EMAIL_PASS"), "clave-de-app-123");
    eq("primera revisión: reconoce los correos sin leer que ya había", [await w.runner.checkNow(w.bot.id, "principal"), [got[0].host, got[0].user, got[0].pass, got[0].op, got[0].unseen, got[0].limit], (await w.runs()).length], [0, ["imap.x.cl", "yo@x.cl", "clave-de-app-123", "list", true, 10], 0]);
    inbox = [...inbox, { uid: 8, from: "luis@y.cl", fromName: "Luis Ñ.", subject: "Cotización", text: "¿me envías precios?", messageId: "<m8>", date: "2026-11-16T11:00:00Z" }];
    const fired = await w.runner.checkNow(w.bot.id, "principal"), rs = await w.settled(1);
    eq("llega un correo nuevo: una ejecución con sus datos, y la contraseña no queda en el historial", [fired, rs.length, last(rs[0]).output, JSON.stringify(rs).includes("clave-de-app-123")], [1, 1, "luis@y.cl|Luis Ñ.|Cotización|¿me envías precios?|8|email", false]);
    eq("segunda revisión con el correo todavía sin leer: no se repite", [await w.runner.checkNow(w.bot.id, "principal"), (await w.runs()).length], [0, 1]);
    await w.store.updateBot({ id: w.bot.id, asleep: true });
    inbox = [...inbox, { uid: 9, from: "z@z.cl", fromName: "", subject: "x", text: "y", messageId: "<m9>", date: "" }];
    eq("bot dormido: no revisa el correo", [await w.runner.checkNow(w.bot.id, "principal"), got.length], [0, 3]);
    w.runner.dispose();
  }
}
// para que el tipo Bot/Step no queden como imports sin uso si cambia el archivo
export type { Bot, Step };
