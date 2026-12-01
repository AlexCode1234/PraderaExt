/**
 * Tablero por marca (HU-5): resumenPorMarca (src/tableroMarcas.ts) y tableroHtml (webview/tableroMarcas.ts). Todo puro: entrada -> salida.
 */
import { resumenPorMarca, SIN_MARCA_ID } from "../src/tableroMarcas";
import { tableroHtml, textoPublicaciones } from "../webview/tableroMarcas";
import { perfDashboard } from "../webview/inspector";
import type { Bot, LlmTotal, RunRecord, RunStepRecord } from "../src/types";
import type { GrupoCuentas } from "../src/gruposCuentas";
import type { PublicacionVista } from "../src/publicaciones";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;

const bot = (id: string, name: string, grupoCuentas?: string): Bot => ({ id, name, ...(grupoCuentas ? { grupoCuentas } : {}) } as unknown as Bot);
const grupo = (id: string, nombre: string): GrupoCuentas => ({ id, nombre, cuentas: {} });
const paso = (id: string, costUsd: number | undefined, model = "m1", connection = "claude"): RunStepRecord =>
  ({ id, title: id, kind: "ai", status: "ok", ms: 10, llm: { connection, model, ms: 100, ...(costUsd !== undefined ? { costUsd } : {}), tokens: { input: 10, output: 5 } } }) as RunStepRecord;
const corrida = (botId: string, n: number, steps: RunStepRecord[]): RunRecord =>
  ({ id: `${botId}-r${n}`, botId, template: "t", templateName: "T", version: 1, trigger: "manual", at: new Date(Date.UTC(2026, 10, 27, 12, n)).toISOString(), ms: 1000, ok: true, steps }) as RunRecord;
const chat = (costUsd: number | undefined, llamadas = 1): LlmTotal => ({ llamadas, sinCosto: costUsd === undefined ? llamadas : 0, ms: 0, ...(costUsd !== undefined ? { costUsd } : {}) });
let seq = 0;
const pub = (botId: string, estado: PublicacionVista["estado"], extra: Partial<PublicacionVista> = {}): PublicacionVista =>
  ({ id: `${botId}-${estado}-${seq++}`, botId, bot: botId, estado, red: "instagram", ...extra }) as unknown as PublicacionVista;

export async function marcasTableroTests(ok: Ok, eq: Eq) {
  const grupos = [grupo("g1", "Cliente Uno"), grupo("g2", "Cliente Dos")];

  // ------------------------------------------------ total = suma exacta de sus bots, incluido el chat
  const bots = [bot("a", "Alfa", "g1"), bot("b", "Beta", "g1"), bot("c", "Gamma", "g2")];
  const runs = {
    a: [corrida("a", 1, [paso("s1", 0.5)]), corrida("a", 2, [paso("s1", 0.25), paso("s2", 0.0625, "m2")])],
    b: [corrida("b", 1, [paso("s1", 0.125)])],
    c: [corrida("c", 1, [paso("s1", 2)])],
  };
  const chatPorBot = { a: chat(0.03125) };
  const t = resumenPorMarca(bots, grupos, runs, chatPorBot, []);
  const g1 = t.filas.find(f => f.marcaId === "g1")!, g2 = t.filas.find(f => f.marcaId === "g2")!;
  const gastoA = perfDashboard(runs.a, chatPorBot.a).cost.totalUsd! + 0.03125, gastoB = perfDashboard(runs.b).cost.totalUsd!;
  eq("marca: gasto del bot A = corridas (perfDashboard) + chat", g1.bots.find(b => b.id === "a")!.gasto, gastoA);
  eq("marca: gasto del bot A vale 0.84375", gastoA, 0.84375);
  eq("marca: total de la marca = suma exacta de sus bots (con chat)", g1.gasto, gastoA + gastoB);
  eq("marca: g1 = 0.96875", g1.gasto, 0.96875);
  eq("marca: corridas de g1 = 3", g1.corridas, 3);
  eq("marca: g2 = 2", [g2.gasto, g2.corridas], [2, 1]);
  eq("tablero: orden por gasto (mayor primero)", t.filas.map(f => f.marcaId), ["g2", "g1"]);
  eq("tablero: total general = suma de las marcas", [t.total.gasto, t.total.corridas, t.total.bots], [2.96875, 4, 3]);
  eq("marca: el gasto del chat va aparte en el bot", g1.bots.find(b => b.id === "a")!.gastoChat, 0.03125);

  // ------------------------------------------------ "Sin marca" agrupa huerfanos
  const h = resumenPorMarca([bot("a", "Alfa", "g1"), bot("x", "Sin grupo"), bot("y", "Grupo borrado", "ya-no-existe")], grupos,
    { a: [corrida("a", 1, [paso("s", 1)])], x: [corrida("x", 1, [paso("s", 0.5)])], y: [corrida("y", 1, [paso("s", 0.25)])] }, {}, []);
  const sm = h.filas.find(f => f.marcaId === SIN_MARCA_ID)!;
  eq("sin marca: agrupa al bot sin grupo y al de grupo inexistente", sm.bots.map(b => b.id).sort(), ["x", "y"]);
  eq("sin marca: nombre y gasto", [sm.nombre, sm.gasto], ["Sin marca", 0.75]);
  ok("sin marca: no aparece si no hay huerfanos", !resumenPorMarca(bots, grupos, runs, {}, []).filas.some(f => f.marcaId === SIN_MARCA_ID));

  // ------------------------------------------------ marca sin corridas: ceros, jamas NaN
  const z = resumenPorMarca([bot("a", "Alfa", "g1")], grupos, {}, {}, []);
  const zf = z.filas.find(f => f.marcaId === "g1")!, vacia = z.filas.find(f => f.marcaId === "g2")!;
  eq("sin corridas: gasto y corridas en cero", [zf.gasto, zf.corridas, zf.sinCosto], [0, 0, 0]);
  eq("sin corridas: sin modelo ni bot que mas gasta", [zf.modeloQueMasGasta, zf.botQueMasGasta], [undefined, undefined]);
  ok("sin corridas: todos los numeros son finitos", [zf.gasto, zf.bots[0].gasto, z.total.gasto, z.total.corridas].every(Number.isFinite));
  eq("marca sin bots: fila en cero", [vacia.gasto, vacia.corridas, vacia.bots.length], [0, 0, 0]);
  eq("sin nada: tablero vacio", resumenPorMarca([], [], {}, {}, []), { filas: [], total: { gasto: 0, sinCosto: 0, corridas: 0, publicaciones: 0, bots: 0 } });

  // costo no informado: no es cero inventado, se cuenta aparte
  const nc = resumenPorMarca([bot("a", "Alfa", "g1")], grupos, { a: [corrida("a", 1, [paso("s", undefined)])] }, { a: chat(undefined) }, []).filas.find(f => f.marcaId === "g1")!;
  eq("sin costo informado: gasto 0 y llamadas contadas aparte (corrida + chat)", [nc.gasto, nc.sinCosto], [0, 2]);

  // ------------------------------------------------ modelo y bot que mas gastan, con empate determinista
  const m = resumenPorMarca([bot("b1", "Zeta", "g1"), bot("b2", "Alfa", "g1")], grupos,
    { b1: [corrida("b1", 1, [paso("s", 1, "caro"), paso("t", 0.5, "barato")])], b2: [corrida("b2", 1, [paso("s", 1, "barato"), paso("t", 0.5, "caro")])] }, {}, []).filas[0];
  eq("empate de bots: gana el nombre mas bajo", m.botQueMasGasta, { id: "b2", nombre: "Alfa", gasto: 1.5 });
  eq("empate de modelos (1.5 y 1.5, mismas llamadas): gana la clave mas baja", m.modeloQueMasGasta?.model, "barato");
  const e1 = resumenPorMarca([bot("b1", "Zeta", "g1"), bot("b2", "Alfa", "g1")], grupos, { b1: [corrida("b1", 1, [paso("s", 1)])], b2: [corrida("b2", 1, [paso("s", 1)])] }, {}, []).filas[0].botQueMasGasta;
  const e2 = resumenPorMarca([bot("b2", "Alfa", "g1"), bot("b1", "Zeta", "g1")], grupos, { b1: [corrida("b1", 1, [paso("s", 1)])], b2: [corrida("b2", 1, [paso("s", 1)])] }, {}, []).filas[0].botQueMasGasta;
  eq("empate: mismo resultado sin importar el orden de entrada", e1, e2);
  const d = resumenPorMarca([bot("a", "Alfa", "g1")], grupos, { a: [corrida("a", 1, [paso("s", 0.1, "x"), paso("t", 0.7, "y", "codex"), paso("u", 0.2, "x")])] }, {}, []).filas[0];
  eq("modelo que mas gasta: el de mayor costo, con su conexion", [d.modeloQueMasGasta?.model, d.modeloQueMasGasta?.connection], ["y", "codex"]);
  eq("bot unico con gasto: es el que mas gasta", d.botQueMasGasta?.id, "a");

  // ------------------------------------------------ publicaciones por estado
  const p = resumenPorMarca(bots, grupos, {}, {}, [pub("a", "publicada"), pub("a", "publicada"), pub("b", "pendiente"), pub("c", "error"),
    pub("a", "publicada", { eliminada: true }), pub("fantasma", "publicada")]);
  eq("publicaciones: por estado y marca; ignora eliminadas y bots inexistentes", [p.filas.find(f => f.marcaId === "g1")!.publicacionesPorEstado, p.filas.find(f => f.marcaId === "g2")!.publicacionesPorEstado, p.total.publicaciones],
    [{ publicada: 2, pendiente: 1 }, { error: 1 }, 4]);

  // ------------------------------------------------ vista (HTML puro)
  eq("texto de publicaciones", [textoPublicaciones({ publicada: 3, pendiente: 1 }), textoPublicaciones({})], ["1 por revisar · 3 publicada", "sin publicaciones"]);
  ok("vista: estado vacio y de carga", /Aún no hay marcas/.test(tableroHtml({ filas: [], total: t.total })) && /Calculando/.test(tableroHtml(undefined)));
  const html = tableroHtml(t);
  ok("vista: total general y una fila por marca, con boton al dashboard de cada bot", /Gasto total/.test(html) && (html.match(/<details/g) ?? []).length === 2 && (html.match(/data-tm-bot=/g) ?? []).length === 3);
  ok("vista: moneda con el formato del inspector (US$ ...)", /US\$ 2,9688/.test(html), html.match(/US\$[^<]*/)?.[0]);
  const xss = tableroHtml(resumenPorMarca([bot("a", "<img src=x onerror=1>", "g1")], [grupo("g1", "<b>Hola</b>")], {}, {}, []));
  ok("vista: escapa nombres de marca y de bot", !/<img|<b>Hola/.test(xss) && /&lt;img/.test(xss));
  ok("vista: la marca abierta conserva open", /<details class="tm-marca" data-tm-marca="g1" open/.test(tableroHtml(t, new Set(["g1"]))));
}
