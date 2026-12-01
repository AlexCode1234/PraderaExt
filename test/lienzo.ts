/**
 * Pruebas del lienzo libre y de las señales de problema (0.20.0, las llama test/harness.ts). Todo sin navegador: la lógica pura de webview/lienzo.ts
 * (disposición, rejilla, conexiones, zoom, insignias) y el Store REAL con un globalState de mentira (guardar, exportar e importar conservan `pos`).
 * El recorrido en un navegador de verdad (arrastrar, zoom, ordenar, insignias) está en test/editor.ts.
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { Store } from "../src/store";
import { validateFlow } from "../src/agent/contract";
import { withFlows, flowsOf, type FlowTemplate, type Step } from "../src/types";
import * as LZ from "../webview/lienzo";
import * as LO from "../webview/lienzoOps";
import { validarParalelos } from "../src/runner/paralelo";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;

/** Tarjeta mínima válida para armar flujos de prueba. */
const S = (id: string, extra: Record<string, unknown> = {}) => ({ id, kind: "notify", title: id, message: "x", ...extra }) as unknown as Step;
const T = (extra: Record<string, unknown> = {}) => ({ id: "t", kind: "trigger", title: "Inicio", trigger: "manual", ...extra }) as unknown as Step;
const IF = (id: string, then: string, otherwise: string, extra: Record<string, unknown> = {}) => ({ id, kind: "logic", title: id, op: "if", expr: "{{trigger.body}}", then, else: otherwise, ...extra }) as unknown as Step;
const SW = (id: string, cases: Array<[string, string | null]>, def?: string | null) => ({ id, kind: "logic", title: id, op: "switch", value: "{{trigger.body}}", cases: cases.map(([label, to]) => ({ label, equals: label, to })), ...(def !== undefined ? { default: def } : {}) }) as unknown as Step;
const EACH = (id: string) => ({ id, kind: "logic", title: id, op: "each", rows: "{{trigger.body}}" }) as unknown as Step;
const END = (id: string) => ({ id, kind: "logic", title: id, op: "endEach" }) as unknown as Step;
const tpl = (steps: Step[], extra: Partial<FlowTemplate> = {}): FlowTemplate => ({ schema: "pradera.flow/1", id: "lienzo-prueba", name: "Lienzo", version: 1, steps, ...extra }) as FlowTemplate;
const ids = (steps: Step[]) => steps.map(s => s.id);

export async function lienzoTests(ok: Ok, eq: Eq, tmp: string, _root: string) {
  const dir = path.join(tmp, "lienzo"); await fs.mkdir(dir, { recursive: true });

  // ================================================================ rejilla y posiciones
  console.log("lienzo: rejilla y posiciones");
  eq("rejilla de 20 px: redondea al múltiplo más cercano", [LZ.snapV(29), LZ.snapV(31), LZ.snapV(50), LZ.snapV(0), LZ.snapV(10)], [20, 40, 60, 0, 20]);
  eq("con Alt (libre) no se acomoda: solo se redondea al píxel", [LZ.snapV(31.4, true), LZ.snapV(29.6, true)], [31, 30]);
  eq("snapPos redondea las dos coordenadas; clampPos no deja coordenadas negativas", [LZ.snapPos({ x: 33, y: 47 }), LZ.snapPos({ x: 33, y: 47 }, true), LZ.clampPos({ x: -50, y: 12 })], [{ x: 40, y: 40 }, { x: 33, y: 47 }, { x: 0, y: 12 }]);
  eq("validPos acepta { x, y } con números", [LZ.validPos({ x: 0, y: 0 }), LZ.validPos({ x: -5.5, y: 1e3 })], [true, true]);
  eq("validPos rechaza lo que no son números, lo infinito y lo gigante", [LZ.validPos({ x: "10", y: 5 }), LZ.validPos({ x: NaN, y: 5 }), LZ.validPos({ x: 1, y: Infinity }), LZ.validPos({ x: 1 }), LZ.validPos([1, 2]), LZ.validPos(null), LZ.validPos("x"), LZ.validPos({ x: 1e9, y: 0 })], [false, false, false, false, false, false, false, false]);
  eq("posProblem: sin posiciones, o con buenas, no hay problema", [LZ.posProblem([T(), S("a")]), LZ.posProblem([T({ pos: { x: 20, y: 40 } }), S("a", { pos: { x: 0, y: 0 } })])], [null, null]);
  ok("posProblem: una posición con texto o a medias se señala por el id de la tarjeta", /tarjeta a\b/.test(LZ.posProblem([T(), S("a", { pos: { x: "5", y: 1 } })]) ?? "") && /tarjeta b\b/.test(LZ.posProblem([T(), S("b", { pos: { x: 5 } })]) ?? "") && /tarjeta c\b/.test(LZ.posProblem([T(), S("c", { pos: [1, 2] })]) ?? ""), LZ.posProblem([T(), S("a", { pos: { x: "5", y: 1 } })]) ?? "(nada)");
  eq("hasFree: línea recta si ninguna tarjeta tiene posición válida", [LZ.hasFree([T(), S("a")]), LZ.hasFree([T(), S("a", { pos: { x: 1, y: 2 } })]), LZ.hasFree([T(), S("a", { pos: { x: "1", y: 2 } })])], [false, true, false]);
  // validateFlow: pos es un campo opcional que NO rechaza (es solo visual); el valor se revisa con posProblem
  eq("validateFlow acepta tarjetas con `pos` (campo solo visual)", validateFlow(tpl([T({ pos: { x: 20, y: 20 } }), S("a", { pos: { x: 20, y: 240 } })])), null);
  eq("validateFlow acepta una plantilla de varios flujos con `pos` en cada uno", validateFlow(withFlows(tpl([T(), S("a")]), [{ id: "principal", name: "A", steps: [T({ pos: { x: 0, y: 0 } }), S("a")] }, { id: "otro", name: "B", steps: [T(), S("b", { pos: { x: 40, y: 40 } })] }])), null);
  const a1 = S("a", { pos: { x: 40, y: 60 } }), sin = LZ.sinPos(a1);
  eq("sinPos quita la posición sin tocar el resto ni la tarjeta original", [(sin as unknown as Record<string, unknown>).pos, (a1 as unknown as Record<string, unknown>).pos, sin.id, (sin as unknown as { message: string }).message], [undefined, { x: 40, y: 60 }, "a", "x"]);
  { const z = S("z"); ok("sinPos de una tarjeta sin posición devuelve la misma tarjeta", LZ.sinPos(z) === z); }

  // ================================================================ conexiones
  console.log("lienzo: conexiones entre tarjetas");
  const edges = (steps: Step[]) => LZ.stepEdges(steps).map(e => `${steps[e.from].id}>${steps[e.to].id}:${e.kind}${e.label ? `(${e.label})` : ""}`);
  eq("flujo recto: una conexión normal a la siguiente", edges([T(), S("a"), S("b")]), ["t>a:seq", "a>b:seq"]);
  eq("«Si…»: Sí y No van a su tarjeta; sin destino sigue con la siguiente", edges([T(), IF("c", "a", "b"), S("a"), S("b")]), ["t>c:seq", "c>a:yes(Sí)", "c>b:no(No)", "a>b:seq"]);
  eq("«Si…» con el mismo destino en las dos ramas: una sola conexión «Sí / No»", edges([T(), IF("c", "a", "a"), S("a")]), ["t>c:seq", "c>a:yes(Sí / No)"]);
  eq("«Según el valor»: un camino por caso y «Si no»; un caso que termina no dibuja conexión", edges([T(), SW("sw", [["uno", "a"], ["dos", "b"], ["tres", null]], "c"), S("a"), S("b"), S("c")]), ["t>sw:seq", "sw>a:go(uno)", "sw>b:go(dos)", "sw>c:no(Si no)", "a>b:seq", "b>c:seq"]);
  eq("«Después de esta tarjeta» salta, y null termina el flujo (sin conexión)", edges([T(), S("a", { next: "c" }), S("b", { next: null }), S("c")]), ["t>a:seq", "a>c:go"]);
  eq("«Si falla: ir a…» es una rama de error aparte, además de la normal", edges([T(), S("a", { onError: "goto", onErrorTo: "e" }), S("b"), S("e")]), ["t>a:seq", "a>b:seq", "a>e:err(Si falla)", "b>e:seq"]);
  eq("ciclo: «Fin del ciclo» vuelve a su «Por cada fila» (y sigue con la tarjeta de después)", edges([T(), EACH("e1"), S("a"), END("f1"), S("z")]), ["t>e1:seq", "e1>a:seq", "a>f1:seq", "f1>z:seq", "f1>e1:loop(siguiente fila)"]);
  eq("«Devolver» termina el flujo: sin salida", edges([T(), { id: "r", kind: "logic", title: "r", op: "return" } as unknown as Step, S("a")]), ["t>r:seq"]);
  const apr = [T(), { id: "ap", kind: "logic", title: "ap", op: "approve", message: "ok?", then: "a", else: "b" } as unknown as Step, S("a"), S("b")];
  eq("«Esperar aprobación»: Aprobada y Rechazada", edges(apr), ["t>ap:seq", "ap>a:yes(Aprobada)", "ap>b:no(Rechazada)", "a>b:seq"]);

  // ================================================================ disposición automática
  console.log("lienzo: disposición automática");
  const flujos: Record<string, Step[]> = {
    lineal: [T(), S("a"), S("b"), S("c"), S("d")],
    conIf: [T(), IF("c", "a", "b"), S("a", { next: "fin" }), S("b"), S("fin")],
    conIfAnidado: [T(), IF("c1", "a", "c2"), S("a", { next: "z" }), IF("c2", "b", "z"), S("b"), S("z")],
    conSwitch: [T(), SW("sw", [["uno", "a"], ["dos", "b"], ["tres", "c"]], "d"), S("a", { next: "fin" }), S("b", { next: "fin" }), S("c", { next: "fin" }), S("d"), S("fin")],
    conCiclo: [T(), EACH("e1"), S("a"), EACH("e2"), S("b"), END("f2"), END("f1"), S("z")],
    conError: [T(), S("a", { onError: "goto", onErrorTo: "e" }), S("b"), S("e")],
    soloTrigger: [T()],
    huerfanas: [T(), S("a", { next: null }), S("sueltaX"), S("sueltaY")],
  };
  for (const [nombre, steps] of Object.entries(flujos)) {
    for (const dir of ["v", "h"] as const) {
      const ps = LZ.autoLayout(steps, dir);
      ok(`ordenar «${nombre}» (${dir === "v" ? "vertical" : "horizontal"}): una posición por tarjeta, sin solapes y en la rejilla de 20 px`,
        ps.length === steps.length && LZ.solapes(ps).length === 0 && ps.every(p => LZ.validPos(p) && p.x % 20 === 0 && p.y % 20 === 0 && p.x >= 0 && p.y >= 0), JSON.stringify(LZ.solapes(ps)));
    }
  }
  const lin = LZ.autoLayout(flujos.lineal, "v");
  eq("lineal vertical: todas en la misma columna y bajando", [new Set(lin.map(p => p.x)).size, lin.every((p, i) => !i || p.y > lin[i - 1].y)], [1, true]);
  const linH = LZ.autoLayout(flujos.lineal, "h");
  eq("lineal horizontal: todas en la misma fila y avanzando", [new Set(linH.map(p => p.y)).size, linH.every((p, i) => !i || p.x > linH[i - 1].x)], [1, true]);
  const cif = LZ.autoLayout(flujos.conIf, "v");
  ok("con «Si…»: Sí y No quedan en la misma capa, lado a lado; la tarjeta que une va debajo de las dos", cif[2].y === cif[3].y && cif[2].x !== cif[3].x && cif[4].y > cif[2].y && cif[1].y < cif[2].y, JSON.stringify(cif));
  const csw = LZ.autoLayout(flujos.conSwitch, "v");
  ok("con «Según el valor»: los tres casos abren abanico en una capa y «fin» queda debajo de todos", csw[2].y === csw[3].y && csw[3].y === csw[4].y && new Set([csw[2].x, csw[3].x, csw[4].x]).size === 3 && csw[6].y > csw[4].y, JSON.stringify(csw));
  const cer = LZ.autoLayout(flujos.conError, "v");
  ok("con «Si falla: ir a»: la tarjeta de error queda en una capa posterior a quien la lanza y sin pisar", cer[3].y > cer[1].y && LZ.solapes(cer).length === 0);
  const cci = LZ.autoLayout(flujos.conCiclo, "v");
  ok("con ciclos anidados: el orden de las capas sigue el orden del flujo", cci.every((p, i) => !i || p.y >= cci[i - 1].y));
  const antes = JSON.stringify(flujos.conSwitch), orden = ids(flujos.conSwitch);
  LZ.autoLayout(flujos.conSwitch, "v"); LZ.autoLayout(flujos.conSwitch, "h");
  eq("ordenar solo CALCULA: no toca las tarjetas ni su orden", [JSON.stringify(flujos.conSwitch), ids(flujos.conSwitch)], [antes, orden]);

  // ---- mover no cambia el orden de ejecución
  console.log("lienzo: mover no cambia el orden");
  {
    const steps = structuredClone(flujos.conSwitch), e0 = LZ.stepEdges(steps), ord0 = ids(steps), ps = LZ.autoLayout(steps, "v");
    steps.forEach((s, i) => { s.pos = { x: ps[i].x + 140, y: ps[i].y - 60 }; });          // lo que hace el editor al arrastrar: solo escribe `pos`
    steps[3].pos = { x: 0, y: 5000 };
    eq("tras poner `pos` a todas (y mandar una lejos), el orden y las conexiones son los mismos", [ids(steps), LZ.stepEdges(steps)], [ord0, e0]);
    eq("y la tarjeta sin `pos` es la misma que antes (firma de prueba/aprobación intacta)", JSON.stringify(steps.map(LZ.sinPos)), JSON.stringify(flujos.conSwitch));
    const orig = steps[0].pos; delete steps[0].pos; delete steps[1].pos;
    const mix = LZ.posicionesLibres(steps, "v");
    ok("mezcla con y sin `pos`: las que no tienen van a un sitio libre, sin pisar a las que sí", mix.length === steps.length && LZ.solapes(mix).length === 0 && LZ.validPos(orig), JSON.stringify(LZ.solapes(mix)));
    eq("las que SÍ tienen `pos` se pintan exactamente ahí", mix[4], { x: steps[4].pos!.x, y: steps[4].pos!.y });
  }
  { const taken = [{ x: 56, y: 40 }, { x: 56, y: 262 }];
    const q = LZ.freeSpot(taken, { x: 56, y: 40 }, "v");
    ok("freeSpot baja hasta un sitio que no pisa a nadie, en la rejilla", !taken.some(t => LZ.solapan(q, t)) && q.x % 20 === 0 && q.y % 20 === 0 && q.y > 262, JSON.stringify(q));
    const qh = LZ.freeSpot(taken, { x: 56, y: 40 }, "h");
    ok("freeSpot horizontal avanza hacia la derecha", !taken.some(t => LZ.solapan(qh, t)) && qh.x > 56 && qh.y === 40, JSON.stringify(qh)); }
  eq("cajaDe envuelve a todas las tarjetas", LZ.cajaDe([{ x: 100, y: 50 }, { x: 500, y: 300 }], 224, 142), { x: 100, y: 50, w: 624, h: 392 });

  // ================================================================ flechas
  console.log("lienzo: trazado de las flechas");
  { const a = { x: 100, y: 100 }, abajo = LZ.edgePath(a, { x: 100, y: 400 }), der = LZ.edgePath(a, { x: 600, y: 100 }), arriba = LZ.edgePath(a, { x: 100, y: -300 }), izq = LZ.edgePath(a, { x: -400, y: 100 });
    ok("tarjeta debajo: sale por abajo y entra por arriba", abajo.d.startsWith(`M${100 + 112} ${100 + 142} `) && abajo.end.y === 400 && abajo.end.x === 212, abajo.d);
    ok("tarjeta a la derecha: sale por el lado derecho y entra por el izquierdo", der.d.startsWith(`M${100 + 224} ${100 + 71} `) && der.end.x === 600 && der.end.y === 171, der.d);
    ok("tarjeta arriba y a la izquierda: sale por arriba / por el lado izquierdo", arriba.d.startsWith(`M212 100 `) && izq.d.startsWith(`M100 171 `), arriba.d + " | " + izq.d);
    ok("el punto medio de la curva queda entre las dos tarjetas", abajo.mid.y > 242 && abajo.mid.y < 400 && der.mid.x > 324 && der.mid.x < 600);
    eq("las ramas Sí y No salen desplazadas a lados distintos (para no pisarse)", [LZ.edgeOffset("yes") < 0, LZ.edgeOffset("no") > 0, LZ.edgeOffset("seq")], [true, true, 0]); }

  // ================================================================ zoom
  console.log("lienzo: zoom");
  eq("el zoom se queda entre 25 % y 200 %", [LZ.clampZ(0.01), LZ.clampZ(9), LZ.clampZ(NaN), LZ.clampZ(1.3)], [0.25, 2, 1, 1.3]);
  eq("botones + y −: pasos del 25 % hasta los topes", [LZ.pasoZoom(1, 1), LZ.pasoZoom(1, -1), LZ.pasoZoom(1.9, 1), LZ.pasoZoom(0.26, -1)], [1.25, 0.8, 2, 0.25]);
  { const v0 = { z: 1, sx: 300, sy: 120 }, cx = 410, cy = 200, v1 = LZ.zoomEn(v0, 1.5, cx, cy);
    const wx0 = (v0.sx + cx) / v0.z, wy0 = (v0.sy + cy) / v0.z, wx1 = (v1.sx + cx) / v1.z, wy1 = (v1.sy + cy) / v1.z;
    ok("zoom con la rueda: el punto bajo el cursor se queda quieto", Math.abs(wx0 - wx1) < 1e-9 && Math.abs(wy0 - wy1) < 1e-9 && v1.z === 1.5, JSON.stringify(v1));
    eq("zoom fuera de rango se recorta al tope", LZ.zoomEn(v0, 10, 0, 0).z, 2);
    eq("el desplazamiento nunca queda negativo", [LZ.zoomEn({ z: 1, sx: 0, sy: 0 }, 0.25, 500, 500).sx, LZ.zoomEn({ z: 1, sx: 0, sy: 0 }, 0.25, 500, 500).sy], [0, 0]); }
  { const caja = { x: 500, y: 300, w: 2000, h: 1200 }, v = LZ.ajustar(caja, 1000, 600);
    ok("«Ajustar a la vista»: toda la caja cabe y queda centrada", caja.w * v.z <= 1000 - 80 + 1e-6 && caja.h * v.z <= 600 - 80 + 1e-6 && v.z >= 0.25 && Math.abs((caja.x + caja.w / 2) * v.z - v.sx - 500) < 1e-6, JSON.stringify(v));
    eq("«Ajustar» no agranda un flujo chico más allá del 100 %", LZ.ajustar({ x: 0, y: 0, w: 300, h: 200 }, 1400, 800).z, 1);
    eq("«Ajustar» sin tarjetas vuelve al 100 %", LZ.ajustar({ x: 0, y: 0, w: 0, h: 0 }, 1000, 600), { z: 1, sx: 0, sy: 0 });
    eq("vistaOk acepta una vista guardada y rechaza basura", [LZ.vistaOk({ z: 1, sx: 0, sy: 0 }), LZ.vistaOk({ z: "1", sx: 0, sy: 0 }), LZ.vistaOk(null), LZ.vistaOk({ z: 1 })], [true, false, false, false]); }

  // ================================================================ guardar, exportar, importar
  console.log("lienzo: `pos` al guardar, exportar e importar");
  {
    const mk = (sub: string) => { const m = new Map<string, unknown>(), sec = new Map<string, string>(); return { m, ctx: { globalState: { get: (k: string, d?: unknown) => (m.has(k) ? structuredClone(m.get(k)) : d), update: async (k: string, v: unknown) => { if (v === undefined) m.delete(k); else m.set(k, structuredClone(v)); } },
      secrets: { get: async (k: string) => sec.get(k), store: async (k: string, v: string) => { sec.set(k, v); }, delete: async (k: string) => { sec.delete(k); } }, globalStorageUri: { fsPath: path.join(dir, sub) } } as never }; };
    const conPos = tpl([T({ pos: { x: 56, y: 40 } }), IF("c", "a", "b", { pos: { x: 56, y: 260 } }), S("a", { pos: { x: 20, y: 500 } }), S("b", { pos: { x: 360, y: 500 } })], { id: "con-pos" });
    const sinPosT = tpl([T(), S("a"), S("b")], { id: "sin-pos" });
    const A = mk("a"), st = new Store(A.ctx);
    await st.upsertTemplate(structuredClone(conPos)); await st.upsertTemplate(structuredClone(sinPosT));
    eq("el Store guarda la plantilla con la `pos` de cada tarjeta", flowsOf(st.template("con-pos")!)[0].steps.map(s => s.pos), [{ x: 56, y: 40 }, { x: 56, y: 260 }, { x: 20, y: 500 }, { x: 360, y: 500 }]);
    const fa = path.join(dir, "con-pos.flow.json");
    await st.exportTemplate(st.template("con-pos")!, { fsPath: fa } as never);
    const B = mk("b"), st2 = new Store(B.ctx);
    const msg = await st2.importFile({ fsPath: fa } as never);
    const back = st2.template("con-pos")!;
    eq("exportar y volver a importar conserva `pos` y el orden de las tarjetas", [flowsOf(back)[0].steps.map(s => s.pos), ids(flowsOf(back)[0].steps), validateFlow(back)], [[{ x: 56, y: 40 }, { x: 56, y: 260 }, { x: 20, y: 500 }, { x: 360, y: 500 }], ["t", "c", "a", "b"], null]);
    ok("el aviso de importación sigue siendo normal", /importada/.test(msg), msg);
    // plantilla SIN pos: lo guardado es idéntico, byte a byte, a lo que había (nada se ensucia con claves nuevas)
    const original = JSON.stringify(sinPosT);
    ok("una plantilla sin `pos` se guarda idéntica a antes (sin ninguna clave `pos`)", JSON.stringify(st.template("sin-pos")) === original && !original.includes('"pos"'), JSON.stringify(st.template("sin-pos")));
    const fb = path.join(dir, "sin-pos.flow.json");
    await st.exportTemplate(st.template("sin-pos")!, { fsPath: fb } as never);
    ok("y exportada tampoco trae `pos`", !(await fs.readFile(fb, "utf8")).includes('"pos"'));
    // varios flujos: cada uno con sus posiciones
    const multi = withFlows(tpl([T(), S("a")], { id: "multi" }), [{ id: "principal", name: "Uno", steps: [T({ pos: { x: 56, y: 40 } }), S("a", { pos: { x: 56, y: 260 } })] }, { id: "otro", name: "Dos", steps: [T(), S("b")] }]);
    await st.upsertTemplate(structuredClone(multi));
    eq("con varios flujos, cada flujo conserva sus propias posiciones (y el que no tiene, ninguna)", flowsOf(st.template("multi")!).map(f => f.steps.map(s => s.pos ?? null)), [[{ x: 56, y: 40 }, { x: 56, y: 260 }], [null, null]]);
    // «Quitar posiciones» = borrar la clave: la plantilla vuelve a ser la de antes
    const quitada = structuredClone(conPos); quitada.steps.forEach(s => { delete s.pos; });
    eq("quitar las posiciones deja la plantilla como si nunca se hubieran movido", JSON.stringify(quitada), JSON.stringify(tpl([T(), IF("c", "a", "b"), S("a"), S("b")], { id: "con-pos" })));
  }

  // ================================================================ señales de problema
  console.log("lienzo: insignias de la última ejecución");
  const NOW = Date.parse("2026-11-17T12:00:00Z"), min = (n: number) => new Date(NOW - n * 60_000).toISOString();
  type R = LZ.RunLike;
  const rs = (id: string, ago: number, steps: Array<[string, "ok" | "error", number?, string?]>, extra: Partial<R> = {}): R => ({ id, at: min(ago), ms: steps.reduce((a, s) => a + (s[2] ?? 100), 0), ok: !steps.some(s => s[1] === "error"), steps: steps.map(([sid, status, ms, error]) => ({ id: sid, title: sid.toUpperCase(), status, ms: ms ?? 100, error })), template: "x", botId: "b1", ...extra });
  const ID = ["t", "a", "b", "c"];
  const runs: R[] = [
    rs("r5", 600, [["t", "ok", 3], ["a", "ok"], ["b", "ok", 80], ["c", "ok"]]),
    rs("r4", 300, [["t", "ok", 3], ["a", "ok"], ["b", "error", 40, "HTTP 500"]]),
    rs("r3", 120, [["t", "ok", 3], ["a", "ok"], ["b", "ok", 90], ["c", "ok"]]),
    rs("r2", 60, [["t", "ok", 3], ["a", "ok"], ["b", "error", 50, "timeout"]]),
    rs("r1", 5, [["t", "ok", 3], ["a", "ok", 1800], ["b", "error", 4200, "No se encontró el selector «.precio»"]]),
  ];
  let ins = LZ.insigniasDe(ID, runs);
  eq("la última ejecución manda: ok, ok, error; la tarjeta que no llegó a correr es «nocorrio»", ID.map(id => ins.get(id)!.estado), ["ok", "ok", "error", "nocorrio"]);
  eq("la tarjeta que falló trae el mensaje y el tiempo que tardó", [ins.get("b")!.error, ins.get("b")!.ms, ins.get("a")!.ms], ["No se encontró el selector «.precio»", 4200, 1800]);
  eq("«falló N de las últimas M»: B falló en 3 de las 5 ejecuciones en las que corrió", [ins.get("b")!.fallas, ins.get("b")!.total, LZ.fallasTexto(ins.get("b"))], [3, 5, "falló 3 de las últimas 5"]);
  eq("una tarjeta que nunca falló: «sin fallas en las últimas M»; M cuenta solo las ejecuciones donde corrió (C corrió en 2)", [ins.get("a")!.fallas, ins.get("a")!.total, LZ.fallasTexto(ins.get("a")), ins.get("c")!.total, ins.get("c")!.fallas, LZ.fallasTexto(ins.get("c"))], [0, 5, "sin fallas en las últimas 5", 2, 0, "sin fallas en las últimas 2"]);
  eq("sin ninguna ejecución no hay señales", LZ.insigniasDe(ID, []).size, 0);
  ins = LZ.insigniasDe(ID, runs, { runId: "r3" });
  eq("elegir una ejecución anterior pinta ESA (todas ok, C sí corrió) y conserva el historial de fallas", [ID.map(id => ins.get(id)!.estado), ins.get("b")!.fallas, ins.get("b")!.total], [["ok", "ok", "ok", "ok"], 3, 5]);
  ins = LZ.insigniasDe(ID, runs, { runId: "no-existe" });
  eq("un id de ejecución que ya no existe cae en la más reciente", ins.get("b")!.estado, "error");
  ins = LZ.insigniasDe(ID, runs, { ventana: 2 });
  eq("la ventana limita cuántas ejecuciones recientes cuentan (últimas 2: r1 y r2 fallaron)", [ins.get("b")!.fallas, ins.get("b")!.total], [2, 2]);
  { const muchas = Array.from({ length: 14 }, (_, k) => rs("m" + k, k + 1, [["t", "ok"], ["a", k % 2 ? "ok" : "error"]]));
    const i2 = LZ.insigniasDe(["a"], muchas);
    eq("por defecto cuentan las últimas 10 ejecuciones (no las 14)", [i2.get("a")!.total, i2.get("a")!.fallas], [LZ.VENTANA, 5]); }
  { const ciclo = rs("rc", 1, [["t", "ok", 1], ["a", "ok", 10], ["a", "error", 20, "fila 2 falló"], ["a", "ok", 30]]), i3 = LZ.insigniasDe(["a"], [ciclo]);
    eq("una tarjeta de un ciclo con una vuelta que falló cuenta como fallida, y suma el tiempo de las vueltas", [i3.get("a")!.estado, i3.get("a")!.error, i3.get("a")!.ms], ["error", "fila 2 falló", 60]); }
  eq("textos de duración", [LZ.duracionTexto(3), LZ.duracionTexto(950), LZ.duracionTexto(9000), LZ.duracionTexto(4200), LZ.duracionTexto(125_000), LZ.duracionTexto(-1)], ["3 ms", "950 ms", "9,0 s", "4,2 s", "2 min 5 s", "—"]);
  eq("textos de «hace cuánto»", [LZ.haceTexto(min(0), NOW), LZ.haceTexto(min(5), NOW), LZ.haceTexto(min(180), NOW), LZ.haceTexto(min(60 * 24 * 3), NOW), LZ.haceTexto("basura", NOW)], ["hace un momento", "hace 5 min", "hace 3 h", "hace 3 d", "—"]);
  { const r = LZ.resumenRun(runs[4], NOW), bien = LZ.resumenRun(runs[2], NOW, false);
    eq("resumen del encabezado cuando falla: hace cuánto, cuánto tardó y en qué tarjeta", [r.texto, r.fallo?.id, r.fallo?.titulo], ["última ejecución hace 5 min · tardó 6,0 s · falló en «B»", "b", "B"]);
    eq("resumen de una ejecución que terminó bien (no es la última)", bien.texto, "ejecución hace 2 h · tardó 293 ms · terminó bien");
    ok("una ejecución que falló sin que ninguna tarjeta lo anote (p. ej. el disparador) lo dice igual", /falló: sin permiso/.test(LZ.resumenRun({ id: "x", at: min(1), ms: 5, ok: false, error: "sin permiso", steps: [] }, NOW).texto)); }
  { const steps = [T(), S("a"), S("b"), S("c")], e = LZ.stepEdges(steps), i4 = LZ.insigniasDe(ID, runs), marca = LZ.aristasConFalla(e, ID, i4);
    eq("se marca la conexión que llega hasta la tarjeta que falló (la que viene de una que sí corrió)", [...marca].map(k => `${ID[e[k].from]}>${ID[e[k].to]}`), ["a>b"]);
    eq("la conexión desde la tarjeta que falló hacia la que no corrió no se marca", [...marca].some(k => ID[e[k].from] === "b"), false);
    eq("sin errores en la ejecución mirada no se marca ninguna conexión", LZ.aristasConFalla(e, ID, LZ.insigniasDe(ID, runs, { runId: "r3" })).size, 0); }
  { const r = [rs("x1", 5, [["t", "ok"]], { flow: "Uno" }), rs("x2", 3, [["t", "ok"]], { flow: "Dos" }), rs("x3", 1, [["t", "ok"]])];
    eq("las ejecuciones se filtran por flujo (por nombre) y las que no dicen de cuál son van al primero", [LZ.runsDelFlujo(r, ["Uno", "principal"], true).map(x => x.id), LZ.runsDelFlujo(r, ["Dos", "otro"], false).map(x => x.id)], [["x3", "x1"], ["x2"]]); }
  paraleloOps(ok, eq);
}

// ================================================================ agregar en todas las direcciones y paralelo visual (2026-11-21)
function paraleloOps(ok: Ok, eq: Eq) {
  console.log("lienzo: agregar delante, detrás, arriba y abajo; carriles del paralelo");
  const P = (id: string, ramas: Array<[string, string]>, luego: string, extra: Record<string, unknown> = {}) => ({ id, kind: "logic", title: id, op: "paralelo", ramas: ramas.map(([label, desde]) => ({ label, desde })), luego, max: 4, alFallar: "detener", ...extra }) as unknown as Step;
  const N = (id: string, extra: Record<string, unknown> = {}) => S(id, extra);
  const rec = (v: unknown) => v as Record<string, unknown>;
  const okSteps = (r: LO.Res) => (r.ok ? r.steps : []);
  const err = (r: LO.Res) => (r.ok ? "" : r.error);
  const val = (steps: Step[]) => [validarParalelos(steps), validateFlow(tpl(steps))];
  const ramasNombres = (steps: Step[]) => (steps.find(s => rec(s).op === "paralelo") as unknown as { ramas: Array<{ label: string }> }).ramas.map(r => r.label);

  // ---- delante (después de esta, en el camino)
  const fila = () => [T(), S("a"), S("b"), S("c")];
  { const r = LO.agregarDelante(fila(), "a", N("n"));
    eq("delante: la nueva queda entre a y b, sin `next` sueltos (la fila sigue siendo la fila)", [ids(okSteps(r)), okSteps(r).some(s => "next" in (s as object))], [["t", "a", "n", "b", "c"], false]);
    eq("delante: el flujo resultante valida y las conexiones son las normales", [val(okSteps(r)), LZ.stepEdges(okSteps(r)).map(e => `${e.from}>${e.to}:${e.kind}`)], [[null, null], ["0>1:seq", "1>2:seq", "2>3:seq", "3>4:seq"]]); }
  { const f = fila(); rec(f[1]).next = "c";
    const r = LO.agregarDelante(f, "a", N("n"));
    eq("delante: si a saltaba a c, la nueva hereda el salto y a pasa por ella", [rec(okSteps(r)[2]).next, rec(okSteps(r)[1]).next, ids(okSteps(r))], ["c", undefined, ["t", "a", "n", "b", "c"]]); }
  { const f = fila(); rec(f[2]).next = null;
    const r = LO.agregarDelante(f, "b", N("n"));
    eq("delante de una tarjeta que terminaba el flujo: la nueva es la que termina", [rec(okSteps(r)[3]).next, rec(okSteps(r)[2]).next], [null, undefined]); }
  { const f = [T(), IF("q", "b", "c"), S("a"), S("b"), S("c")]; const r = LO.agregarDelante(f, "q", N("n"));
    eq("delante de un «Si»: los caminos que iban a la tarjeta de abajo pasan por la nueva", [rec(okSteps(r)[1]).then, rec(okSteps(r)[1]).else], ["b", "c"]); }
  { const f = [T(), IF("q", "a", "b"), S("a"), S("b")]; const r = LO.agregarDelante(f, "q", N("n"));
    eq("delante de un «Si» cuyo Sí iba a la tarjeta de abajo: ese camino pasa por la nueva", [rec(okSteps(r)[1]).then, rec(okSteps(r)[1]).else], ["n", "b"]); }
  eq("delante de «Devolver»: se rechaza con el motivo", err(LO.agregarDelante([T(), { id: "r", kind: "logic", title: "r", op: "return", value: "x" } as unknown as Step], "r", N("n"))).includes("termina el flujo"), true);
  eq("delante de una tarjeta que no existe: se rechaza", LO.agregarDelante(fila(), "zz", N("n")).ok, false);

  // ---- detrás (antes de esta: la anterior apunta a la nueva y la nueva a esta)
  { const f = fila(); rec(f[1]).next = "b";
    const r = LO.agregarDetras(f, "b", N("n"));
    eq("detrás: la nueva queda antes de b; lo que apuntaba a b (a.next) apunta a ella y ella cae en b por posición", [ids(okSteps(r)), rec(okSteps(r)[1]).next, rec(okSteps(r)[2]).next], [["t", "a", "n", "b", "c"], "n", undefined]); }
  { const f = [T(), IF("q", "b", "b"), S("a"), S("b")]; const r = LO.agregarDetras(f, "b", N("n"));
    eq("detrás de la tarjeta a la que van el Sí y el No: los dos caminos pasan por la nueva", [rec(okSteps(r)[1]).then, rec(okSteps(r)[1]).else], ["n", "n"]); }
  eq("detrás del disparador: se rechaza", err(LO.agregarDetras(fila(), "t", N("n"))).includes("disparador"), true);

  // ---- arriba/abajo SIN paralelo: envolver
  { const r = LO.agregarParalela(fila(), "b", "down", N("n")), st = okSteps(r);
    eq("abajo de una tarjeta suelta: la envuelve en un «En paralelo» (ella = rama 1, la nueva = rama 2, luego = la que seguía)", [ids(st), rec(st[2]).ramas, rec(st[2]).luego], [["t", "a", "s1", "b", "n", "c"], [{ label: "Rama 1", desde: "b" }, { label: "Rama 2", desde: "n" }], "c"]);
    eq("abajo: el paralelo valida para el motor y el guardado, y no hay `next` sueltos", [val(st), st.some(s => "next" in (s as object))], [[null, null], false]);
    eq("abajo: el lienzo dibuja paralelo→cada rama y cada rama «se junta» en c", LZ.stepEdges(st).map(e => `${st[e.from].id}>${st[e.to].id}:${e.label ?? e.kind}`), ["t>a:seq", "a>s1:seq", "s1>b:Rama 1", "s1>n:Rama 2", "b>c:se junta", "n>c:se junta"]);
    eq("abajo: avisa qué pasó", [r.ok && r.paralelo, r.ok && /rama de un «En paralelo» nuevo/.test(r.nota)], ["s1", true]); }
  { const r = LO.agregarParalela(fila(), "b", "up", N("n")), st = okSteps(r);
    eq("arriba de una tarjeta suelta: la nueva es la rama de arriba (primera), esta la segunda", [ids(st), rec(st[2]).ramas, val(st)], [["t", "a", "s1", "n", "b", "c"], [{ label: "Rama 1", desde: "n" }, { label: "Rama 2", desde: "b" }], [null, null]]); }
  { const f = [T(), S("a"), S("b"), S("c"), S("d")]; rec(f[2]).next = "d";
    const r = LO.agregarParalela(f, "b", "down", N("n")), st = okSteps(r);
    eq("si la tarjeta saltaba a d, luego = d y la rama nueva cierra en d (aunque abajo esté c)", [rec(st[2]).luego, rec(st[4]).next, rec(st[3]).next, val(st)], ["d", "d", "d", [null, null]]); }
  { const f = [T(), S("a", { saveAs: "x" }), S("b", { saveAs: "x" }), S("c")];
    const r = LO.agregarParalela(f, "a", "down", N("n", { saveAs: "x" }));
    eq("si quedaría inválido (dos ramas guardan «x» a la vez) no se hace y dice por qué, en español", [r.ok, err(r).includes("guardan las dos «x»")], [false, true]); }
  eq("envolver la última tarjeta: pide agregar una después", err(LO.agregarParalela(fila(), "c", "down", N("n"))).includes("última del flujo"), true);
  eq("envolver el disparador se rechaza", err(LO.agregarParalela(fila(), "t", "up", N("n"))).includes("disparador"), true);
  eq("envolver un «Si» (varias salidas) se rechaza", err(LO.agregarParalela([T(), IF("q", "a", "b"), S("a"), S("b")], "q", "up", N("n"))).includes("varios caminos"), true);
  eq("envolver una tarjeta de un ciclo se rechaza", err(LO.agregarParalela([T(), EACH("e"), S("a"), END("f"), S("z")], "e", "down", N("n"))).includes("ciclo"), true);
  { const f = fila(), antes = JSON.stringify(f); LO.agregarParalela(f, "b", "down", N("n")); LO.agregarDelante(f, "b", N("m")); LO.agregarDetras(f, "b", N("k"));
    eq("las operaciones no tocan la lista original (devuelven una copia)", JSON.stringify(f), antes); }

  // ---- arriba/abajo DENTRO de un paralelo: agrega una rama
  const par = () => okSteps(LO.agregarParalela(fila(), "b", "down", N("n")));          // t, a, s1, b, n, c
  { const st = okSteps(LO.agregarParalela(par(), "n", "down", N("m")));
    eq("abajo de una rama: rama nueva debajo de la suya (3 ramas), cierra sola en c", [ids(st), ramasNombres(st), rec(st[5]).next, val(st)], [["t", "a", "s1", "b", "n", "m", "c"], ["Rama 1", "Rama 2", "Rama 3"], undefined, [null, null]]); }
  { const st = okSteps(LO.agregarParalela(par(), "b", "up", N("m")));
    eq("arriba de una rama: rama nueva encima de la suya y primera de la lista", [ids(st), rec(st[2]).ramas, val(st)], [["t", "a", "s1", "m", "b", "n", "c"], [{ label: "Rama 3", desde: "m" }, { label: "Rama 1", desde: "b" }, { label: "Rama 2", desde: "n" }], [null, null]]); }
  { const dos = [T(), S("a"), P("p", [["Imágenes", "i1"], ["Música", "m1"]], "z"), S("i1"), S("i2"), S("m1"), S("z")];
    eq("el flujo de partida con un paralelo de 2 ramas valida", val(dos), [null, null]);
    const abajo = okSteps(LO.agregarParalela(dos, "i1", "down", N("n"))), arriba = okSteps(LO.agregarParalela(dos, "i2", "up", N("n")));
    eq("en una rama de 2 tarjetas: «abajo» cae después de TODA la rama; «arriba», antes de su primera tarjeta", [ids(abajo), ids(arriba)], [["t", "a", "p", "i1", "i2", "n", "m1", "z"], ["t", "a", "p", "n", "i1", "i2", "m1", "z"]]);
    eq("las etiquetas existentes se respetan y la nueva toma un nombre libre", [ramasNombres(abajo), val(abajo)], [["Imágenes", "Rama 3", "Música"], [null, null]]);
    const delante = okSteps(LO.agregarDelante(dos, "i2", N("n")));
    eq("delante de la última tarjeta de una rama: la nueva queda en la misma rama (cierra por posición)", [ids(delante), LZ.carriles(delante).map(c => `${c.label}:${c.ids.join("+")}`), val(delante)], [["t", "a", "p", "i1", "i2", "n", "m1", "z"], ["Imágenes:i1+i2+n", "Música:m1"], [null, null]]);
    const detras = okSteps(LO.agregarDetras(dos, "m1", N("n")));
    eq("detrás de la primera tarjeta de una rama: la nueva pasa a ser el comienzo de esa rama", [rec(detras[2]).ramas, LZ.carriles(detras).map(c => `${c.label}:${c.ids.join("+")}`), val(detras)], [[{ label: "Imágenes", desde: "i1" }, { label: "Música", desde: "n" }], ["Imágenes:i1+i2", "Música:n+m1"], [null, null]]);
    const junta = okSteps(LO.agregarDetras(dos, "z", N("n")));
    eq("detrás de «luego»: las ramas se juntan en la nueva y ella sigue en z", [rec(junta[2]).luego, ids(junta), val(junta)], ["n", ["t", "a", "p", "i1", "i2", "m1", "n", "z"], [null, null]]);
    eq("delante del propio paralelo = después de que se juntan: igual que detrás de «luego»", JSON.stringify(okSteps(LO.agregarDelante(dos, "p", N("n")))), JSON.stringify(junta)); }

  // ---- editar las ramas
  { const tres = okSteps(LO.agregarParalela(par(), "n", "down", N("m")));
    const dup = LO.renombrarRama(tres, "s1", 0, "Rama 2"), ren = LO.renombrarRama(tres, "s1", 0, "  Imágenes ");
    eq("renombrar: un nombre repetido o vacío se rechaza; uno libre se recorta y se aplica", [dup.ok, err(LO.renombrarRama(tres, "s1", 0, " ")).includes("nombre"), ren.ok && ramasNombres(okSteps(ren))], [false, true, ["Imágenes", "Rama 2", "Rama 3"]]);
    const q = LO.quitarRama(tres, "s1", 1), st = okSteps(q);
    eq("quitar la rama 2 (3 ramas): se van ella y sus tarjetas, el paralelo sigue válido con 2", [ids(st), ramasNombres(st), val(st)], [["t", "a", "s1", "b", "m", "c"], ["Rama 1", "Rama 3"], [null, null]]);
    eq("con solo 2 ramas no se puede quitar: dice cómo dejar de paralelizar", err(LO.quitarRama(par(), "s1", 0)).includes("al menos 2 ramas"), true);
    const colgada = structuredClone(tres); rec(colgada[1]).next = "n";                      // a salta a una tarjeta de la rama 2
    eq("no quita una rama a cuyas tarjetas apunta otra tarjeta de afuera", err(LO.quitarRama(colgada, "s1", 1)).includes("apunta a una tarjeta de la rama"), true);
    const json = LO.ramasDeJson(tres, "s1", JSON.stringify([{ label: "X", desde: "b" }, { label: "Y", desde: "n" }, { label: "Z", desde: "m" }]));
    eq("vista avanzada: JSON válido reemplaza las ramas; JSON roto o que no es lista se rechaza", [json.ok && ramasNombres(okSteps(json)), LO.ramasDeJson(tres, "s1", "[{").ok, LO.ramasDeJson(tres, "s1", "{}").ok], [["X", "Y", "Z"], false, false]);
    eq("cambiar dónde empieza una rama a una tarjeta que ya es de otra: se rechaza (dos ramas empezarían en la misma)", LO.cambiarDesde(tres, "s1", 1, "b").ok, false);
    eq("agregarRamaAlFinal: la rama nueva va al final", ramasNombres(okSteps(LO.agregarRamaAlFinal(par(), "s1", N("m")))), ["Rama 1", "Rama 2", "Rama 3"]);
    eq("paraleloDe: la tarjeta de una rama sabe en qué paralelo y rama está; una suelta, no", [LO.paraleloDe(tres, "m")?.p.id, LO.paraleloDe(tres, "m")?.rama, LO.paraleloDe(tres, "a")], ["s1", 2, undefined]); }
  eq("aplicar: un «En paralelo» nuevo no se agrega con una manija", err(LO.aplicar(fila(), { id: "a", dir: "fwd" }, P("zz", [], ""))).includes("En paralelo"), true);
  eq("aplicar despacha delante, detrás, arriba y abajo", (["fwd", "back", "up", "down"] as const).map(d => ids(okSteps(LO.aplicar(fila(), { id: "b", dir: d }, N("n"))))), [["t", "a", "b", "n", "c"], ["t", "a", "n", "b", "c"], ["t", "a", "s1", "n", "b", "c"], ["t", "a", "s1", "b", "n", "c"]]);
  eq("idLibre salta los ids ya usados y los reservados", LO.idLibre([T(), S("s4"), S("a")], ["s5"]), "s6");

  // ---- carriles y disposición: las ramas quedan una sobre otra (h) o lado a lado (v) entre el paralelo y su «luego»
  { const st = okSteps(LO.agregarParalela(par(), "n", "down", N("m")));                     // t, a, s1, b, n, m, c
    eq("modoLibre: un flujo con paralelo se pinta por capas aunque ninguna tarjeta tenga posición; uno en fila no", [LZ.modoLibre(st), LZ.hasFree(st), LZ.modoLibre(fila())], [true, false, false]);
    eq("carriles: uno por rama, con su etiqueta y sus tarjetas", LZ.carriles(st).map(c => `${c.idx}:${c.label}:${c.ids.join("+")}`), ["0:Rama 1:b", "1:Rama 2:n", "2:Rama 3:m"]);
    for (const dir of ["v", "h"] as const) {
      const ps = LZ.autoLayout(st, dir), at = (id: string) => ps[ids(st).indexOf(id)], eje = dir === "v" ? "x" : "y", capa = dir === "v" ? "y" : "x";
      eq(`«Ordenar» ${dir}: las 3 ramas están en la misma capa y cada una en su carril (${dir === "v" ? "lado a lado" : "una sobre otra"}), sin pisarse`, [at("n")[capa] === at("b")[capa] && at("m")[capa] === at("b")[capa], new Set([at("b")[eje], at("n")[eje], at("m")[eje]]).size, LZ.solapes(ps).length], [true, 3, 0]);
      eq(`«Ordenar» ${dir}: las ramas quedan centradas bajo el paralelo y «luego» centrada bajo ellas`, [at("s1")[eje], at("c")[eje]], [(at("b")[eje] + at("n")[eje] + at("m")[eje]) / 3, (at("b")[eje] + at("n")[eje] + at("m")[eje]) / 3].map(v => LZ.snapV(v)));
      ok(`«Ordenar» ${dir}: el paralelo va antes que las ramas y «luego» después de todas`, at("s1")[capa] < at("b")[capa] && at("c")[capa] > at("b")[capa], JSON.stringify(ps));
    } }
}
