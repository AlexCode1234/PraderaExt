/**
 * Pruebas de las praderas (cajas de bots, 0.19.0): el Store REAL con un globalState de mentira, el motor REAL y el webhook REAL en 127.0.0.1.
 * Lo central: las cajas son organización visual; un bot de una pradera que no se está mirando sigue trabajando igual.
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { Store } from "../src/store";
import { FlowRunner } from "../src/runner/engine";
import { hookUrl, HOOK_TOKEN_HEADER } from "../src/runner/webhook";
import { sanearNombre, validarNombre, actividad, hayActividad, migrar, ubicacion, eliminar, type Pradera } from "../src/praderas";
import { barraHtml, senalTexto } from "../webview/praderas";
import { buildContract } from "../src/agent/contract";
import { cumplirObjetivo, metaNueva, type ObjetivoDeps } from "../src/agent/objetivo";
import { config, hooks, shown } from "./vscode-stub";
import type { Bot, FlowTemplate, Goal, LastRun } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const rej = async (p: Promise<unknown>) => { try { await p; return ""; } catch (e) { return e instanceof Error ? e.message : String(e); } };

export async function praderasTests(ok: Ok, eq: Eq, tmp: string, _root: string) {
  const dir = path.join(tmp, "praderas"); await fs.mkdir(dir, { recursive: true });
  const botBase = (id: string, extra: Partial<Bot> = {}): Bot => ({ schema: "pradera.bot/1", id, name: "Bot " + id, kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "fake", vars: {}, ...extra });
  /** Un contexto de extensión de mentira: globalState en memoria (clona al leer y al escribir, como el de verdad) y secretos en memoria. */
  const mkCtx = (seed: Record<string, unknown> = {}, sub = "x") => {
    const m = new Map<string, unknown>(Object.entries(seed)), sec = new Map<string, string>();
    return { m, ctx: { globalState: { get: (k: string, d?: unknown) => (m.has(k) ? structuredClone(m.get(k)) : d), update: async (k: string, v: unknown) => { if (v === undefined) m.delete(k); else m.set(k, structuredClone(v)); } },
      secrets: { get: async (k: string) => sec.get(k), store: async (k: string, v: string) => { sec.set(k, v); }, delete: async (k: string) => { sec.delete(k); } }, globalStorageUri: { fsPath: path.join(dir, sub) } } as never };
  };

  // ================================================================ migración de un store viejo
  console.log("praderas: migración");
  {
    const viejos = [botBase("a1", { position: [1, 2], schedule: "0 9 * * *", pinned: true, color: "#ff0000" }), botBase("a2", { asleep: true, template: { id: "t", version: 3 }, vars: { K: "v", S: null } })];
    const c = mkCtx({ bots: viejos, templates: [], seeded: true });
    const st = new Store(c.ctx);
    eq("store viejo: antes de migrar hay una pradera virtual y los bots caen en ella", [st.praderas.map(p => p.name), st.bots.every(b => st.praderaOf(b).id === st.praderas[0].id), c.m.has("praderas")], [["Pradera 1"], true, false]);
    await st.migrarPraderas();
    eq("migración: queda «Pradera 1» persistida y todos los bots apuntan a ella", [c.m.get("praderas"), (c.m.get("bots") as Bot[]).map(b => b.pradera)], [[{ id: "p1", name: "Pradera 1", orden: 0 }], ["p1", "p1"]]);
    const despues = c.m.get("bots") as Bot[];
    eq("migración: no se pierde ni cambia nada más de cada bot (posición, horario, ancla, color, plantilla, entradas, sueño)", despues.map(({ pradera: _p, ...r }) => r), viejos);
    const antes = JSON.stringify([c.m.get("praderas"), c.m.get("bots")]);
    await st.migrarPraderas();
    eq("migrar dos veces no cambia nada (idempotente)", JSON.stringify([c.m.get("praderas"), c.m.get("bots")]), antes);
    const sinBots = mkCtx({}); const s0 = new Store(sinBots.ctx); await s0.migrarPraderas();
    eq("un store vacío también queda con una pradera", s0.praderas.length, 1);
    const huerfano = migrar([{ id: "p1", name: "A", orden: 0 }, { id: "p2", name: "B", orden: 1 }], [botBase("x", { pradera: "p9" }), botBase("y", { pradera: "p2" })]);
    eq("un bot que apunta a una pradera que no existe pasa a la primera; el que apunta a una real se queda", huerfano.bots.map(b => b.pradera), ["p1", "p2"]);
  }

  // ================================================================ crear / renombrar / reordenar / eliminar / mover
  console.log("praderas: crear, renombrar, reordenar, eliminar y mover");
  const c = mkCtx({ bots: [botBase("b1"), botBase("b2")] });
  const st = new Store(c.ctx); await st.migrarPraderas();
  {
    const fin = await st.addPradera("Finanzas"), ti = await st.addPradera("  TI  ");
    eq("crear: ids nuevos, orden al final y nombre recortado", [st.praderas.map(p => [p.id, p.name, p.orden])], [[["p1", "Pradera 1", 0], ["p2", "Finanzas", 1], ["p3", "TI", 2]]]);
    await st.renamePradera(fin.id, "Contabilidad");
    eq("renombrar", st.praderas[1].name, "Contabilidad");
    await st.renamePradera(fin.id, "CONTABILIDAD");
    eq("renombrar a la misma palabra cambiando mayúsculas se permite (no choca consigo misma)", st.praderas[1].name, "CONTABILIDAD");
    await st.reordenarPradera(ti.id, -1);
    eq("reordenar: TI sube un lugar", st.praderas.map(p => p.name), ["Pradera 1", "TI", "CONTABILIDAD"]);
    await st.reordenarPradera(st.praderas[0].id, -1); await st.reordenarPradera(st.praderas[2].id, 1);
    eq("reordenar en los bordes no hace nada", st.praderas.map(p => p.name), ["Pradera 1", "TI", "CONTABILIDAD"]);
    eq("el orden se guarda sin huecos (0,1,2)", st.praderas.map(p => p.orden), [0, 1, 2]);
    await st.moveBot("b1", ti.id);
    eq("mover un bot a otra pradera", [st.praderaOf(st.bot("b1")!).name, st.praderaOf(st.bot("b2")!).name], ["TI", "Pradera 1"]);
    eq("mover a una pradera inexistente se rechaza", /no existe/.test(await rej(st.moveBot("b1", "p99"))), true);
    eq("mover un bot que no existe se rechaza", /no encontrado/.test(await rej(st.moveBot("zz", ti.id))), true);
    const antesBots = st.bots.length;
    const m1 = await rej(st.removePradera(ti.id));
    eq("eliminar una pradera con bots SIN destino se rechaza y no toca nada", [/tiene 1 bots|elige a qué pradera/.test(m1), st.praderas.length, st.bots.length], [true, 3, antesBots]);
    eq("el destino no puede ser la misma pradera ni una que no existe", [/destino no es válido/.test(await rej(st.removePradera(ti.id, ti.id))), /destino no es válido/.test(await rej(st.removePradera(ti.id, "p99"))), st.praderas.length], [true, true, 3]);
    await st.removePradera(ti.id, "p1");
    eq("eliminar con destino: los bots se mueven (ninguno se borra) y la caja desaparece", [st.praderas.map(p => p.name), st.bots.length, st.praderaOf(st.bot("b1")!).name], [["Pradera 1", "CONTABILIDAD"], antesBots, "Pradera 1"]);
    await st.removePradera(fin.id);
    eq("eliminar una pradera vacía no pide destino", st.praderas.map(p => p.name), ["Pradera 1"]);
    const ultima = await rej(st.removePradera("p1"));
    ok("la última pradera no se elimina, aunque tenga o no bots", /última pradera/.test(ultima) && st.praderas.length === 1, ultima);
    eq("siempre hay al menos una pradera", eliminar([{ id: "p1", name: "Solo", orden: 0 }], [], "p1").ok, false);
  }

  // ================================================================ nombres
  console.log("praderas: nombres");
  {
    const lista: Pradera[] = [{ id: "p1", name: "Finanzas", orden: 0 }, { id: "p2", name: "Árbol", orden: 1 }];
    const v = (x: unknown, salvo?: string) => validarNombre(lista, x, salvo);
    eq("vacío, solo espacios, nulo y solo etiquetas se rechazan", [v("").ok, v("    ").ok, v(null).ok, v("<b></b>").ok, v("​\u0007").ok], [false, false, false, false, false]);
    eq("repetido sin distinguir mayúsculas ni tildes de composición, pero distinto de sí misma", [v("finanzas").ok, v("FINANZAS ").ok, v("ÁRBOL").ok, v("finanzas", "p1").ok, v("Finanzas 2").ok], [false, false, false, true, true]);
    ok("el mensaje de repetido nombra la pradera", /Ya existe una pradera llamada «finanzas»/.test((v("finanzas") as { error: string }).error));
    eq("1 a 30 caracteres: se recorta a 30, y 30 exactos valen", [sanearNombre("x".repeat(80)).length, v("y".repeat(30)).ok, sanearNombre("a" + " ".repeat(60) + "b")], [30, true, "a b"]);
    eq("sin HTML: se quitan las etiquetas y los < > sueltos", [sanearNombre("<img src=x onerror=alert(1)>Hola"), sanearNombre("<script>alert(1)</script>"), sanearNombre("a < b > c"), sanearNombre("Caja <b>1</b>")], ["Hola", "alert(1)", "a c", "Caja 1"]);
    eq("sin caracteres de control ni de ancho cero y con espacios colapsados", sanearNombre("A\u0000B​C\n\tD"), "A B C D");
    const base = new Store(mkCtx({}).ctx);
    eq("Store.addPradera aplica las mismas reglas (vacío, repetido)", [/Ponle un nombre/.test(await rej(base.addPradera(""))), (await rej(base.addPradera("Pradera 1"))) !== ""], [true, true]);
    const hostil = await base.addPradera(`<img src=x onerror="alert(1)">Caja "mala"`);
    ok("un nombre con HTML se guarda ya limpio (sin < ni >)", !/[<>]/.test(hostil.name) && hostil.name === `Caja "mala"`, hostil.name);
  }

  // ================================================================ la pradera activa persiste
  console.log("praderas: la activa se recuerda");
  {
    const cc = mkCtx({ bots: [botBase("b1")] }); const a = new Store(cc.ctx); await a.migrarPraderas();
    const p2 = await a.addPradera("Segunda");
    eq("sin elegir, la activa es la primera", a.praderaActiva.id, "p1");
    await a.setPraderaActiva(p2.id);
    const b = new Store(cc.ctx);          // «se cerró y se abrió el IDE»: otro Store sobre el mismo globalState
    eq("la última pradera abierta persiste entre sesiones", b.praderaActiva.id, p2.id);
    eq("elegir una pradera que no existe se rechaza", /no existe/.test(await rej(b.setPraderaActiva("p9"))), true);
    await b.removePradera(p2.id);
    eq("si se elimina la activa, pasa a otra y queda guardada", [b.praderaActiva.id, new Store(cc.ctx).praderaActiva.id], ["p1", "p1"]);
    const nuevo = await b.addBot({ kind: "robot" });
    eq("un bot nuevo (p. ej. creado desde el chat) cae en la pradera activa", nuevo.pradera, "p1");
    const p3 = await b.addPradera("Tercera"); await b.setPraderaActiva(p3.id);
    const desdeChat = await b.addBot({ kind: "gata" });
    eq("…y si la activa es otra, cae en esa", [desdeChat.pradera, b.praderaOf(desdeChat).name], [p3.id, "Tercera"]);
  }

  // ================================================================ el motor no se entera de las cajas
  console.log("praderas: los bots de otra pradera siguen trabajando");
  {
    const cc = mkCtx({}, "motor"); const store = new Store(cc.ctx); await store.migrarPraderas();
    const otra = await store.addPradera("Otra");
    const tpl = (id: string, steps: Array<Record<string, unknown>>, extra: Record<string, unknown> = {}) => ({ schema: "pradera.flow/1", id, name: id, version: 1, steps: [{ id: "t", kind: "trigger", title: "inicio", ...(extra.trigger as object ?? { trigger: "manual" }) }, ...steps], ...(extra.flows ? { flows: extra.flows } : {}) }) as unknown as FlowTemplate;
    await store.upsertTemplate(tpl("simple", [{ id: "s1", kind: "logic", title: "Dato", op: "set", value: "hecho", saveAs: "d" }]));
    await store.upsertTemplate(tpl("lento", [{ id: "s1", kind: "logic", title: "Esperar", op: "wait", ms: 500 }, { id: "s2", kind: "logic", title: "Fin", op: "set", value: "ok", saveAs: "f" }]));
    await store.upsertTemplate(tpl("horario", [{ id: "s1", kind: "logic", title: "Dato", op: "set", value: "x", saveAs: "d" }], { trigger: { trigger: "cron", cron: "* * * * *" } }));
    await store.upsertTemplate(tpl("gancho", [{ id: "s1", kind: "logic", title: "Eco", op: "set", value: "{{trigger.body.hola}}", saveAs: "e" }], { trigger: { trigger: "webhook" } }));
    await store.upsertTemplate(tpl("aprobar", [{ id: "s1", kind: "logic", title: "Pedir", op: "approve", message: "¿Sigo?", then: "s2", else: "s3" }, { id: "s2", kind: "logic", title: "Sí", op: "set", value: "si", saveAs: "r" }, { id: "s3", kind: "logic", title: "No", op: "set", value: "no", saveAs: "r" }]));
    const mk = async (name: string, template: string, pradera: string, extra: Partial<Bot> = {}) => store.addBot({ kind: "robot", name, template: { id: template, version: 1 }, engine: "fake", pradera, ...extra });
    const bCron = await mk("Horario", "horario", otra.id), bHook = await mk("Gancho", "gancho", otra.id), bLento = await mk("Lento", "lento", otra.id), bMan = await mk("Manual", "simple", otra.id), bAp = await mk("Aprobador", "aprobar", otra.id);
    const bVista = await mk("Vista", "simple", "p1");
    config["webhook.port"] = 0;
    const runner = new FlowRunner(store, { run: async () => "[]" } as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(dir, "motor-almacen"), undefined, undefined, { autoPoll: false, approveCode: async () => false });
    await store.setPraderaActiva("p1");                // se está mirando la primera; los 5 bots de «Otra» están «escondidos»
    runner.reschedule(); await runner.hooksReady;
    eq("la agenda incluye al bot con horario y al de webhook aunque su pradera no se esté mirando", [runner.agenda.cron, runner.agenda.webhooks, runner.hooks.listening], [1, true, true]);
    // webhook real
    const token = (await store.webhookToken(bHook.id))!, port = runner.hooks.port;
    const r = await fetch(hookUrl(port, bHook.id, "principal"), { method: "POST", headers: { "content-type": "application/json", [HOOK_TOKEN_HEADER]: token }, body: JSON.stringify({ hola: "desde fuera" }) });
    ok("un POST real al webhook de un bot de otra pradera lo ejecuta", r.status === 202, String(r.status));
    for (let i = 0; i < 40 && !(await store.runs(bHook.id)).length; i++) await sleep(50);
    const rh = (await store.runs(bHook.id))[0];
    eq("…y el resultado es el esperado", [rh?.ok, rh?.trigger, rh?.steps.at(-1)?.output], [true, "webhook", "desde fuera"]);
    // horario (disparo del cron por el camino real del motor)
    await runner.run(bCron.id, { type: "cron" });
    eq("una ejecución por horario de un bot de otra pradera corre", [(await store.runs(bCron.id))[0]?.ok, (await store.runs(bCron.id))[0]?.trigger], [true, "cron"]);
    // cambiar de pradera NUNCA detiene ni reinicia una ejecución en curso
    const corriendo = runner.run(bLento.id, { type: "manual" });
    await sleep(120);
    const ids0 = runner.runningIds;
    await store.setPraderaActiva(otra.id); await sleep(50); await store.setPraderaActiva("p1"); await sleep(50); await store.setPraderaActiva(otra.id); await store.setPraderaActiva("p1");
    const ids1 = runner.runningIds;
    await corriendo;
    const rl = (await store.runs(bLento.id))[0];
    eq("cambiar de pradera 4 veces en plena ejecución: sigue en curso, no se reinicia y termina bien", [ids0.includes(bLento.id), ids1.includes(bLento.id), rl.ok, rl.steps.map(s => s.title), (await store.runs(bLento.id)).length], [true, true, true, ["inicio", "Esperar", "Fin"], 1]);
    eq("la agenda no se tocó con los cambios de pradera (nada se reprogramó a mano)", [runner.agenda.cron, runner.agenda.webhooks], [1, true]);
    // señal de actividad + avisos de aprobación con su pradera
    let responder!: (v: string) => void;
    hooks.answer = (_l, _m, items) => (items.includes("Aprobar") ? new Promise<string>(res => { responder = res; }) : undefined);
    const before = shown.length;
    const esperando = runner.run(bAp.id, { type: "manual" });
    await sleep(120);
    const aviso = shown.slice(before).find(x => /pide tu aprobación/.test(x)) ?? "";
    ok("el aviso de aprobación aparece aunque el bot esté en otra pradera y dice en cuál", /Aprobador \(pradera «Otra»\) pide tu aprobación/.test(aviso), aviso);
    const lr: Record<string, LastRun | undefined> = store.lastRuns;
    const act1 = actividad(store.praderas, store.bots, { running: runner.runningIds, esperando: runner.waitingIds, lastRuns: lr });
    eq("señal de actividad: la pradera escondida marca 1 esperando aprobación (y 1 trabajando: el que pide aprobación está en plena ejecución)", [act1[otra.id].esperando, act1[otra.id].trabajando, hayActividad(act1[otra.id]), hayActividad(act1.p1)], [1, 1, true, false]);
    responder("Aprobar"); await esperando; hooks.answer = undefined;
    const act2 = actividad(store.praderas, store.bots, { running: runner.runningIds, esperando: runner.waitingIds, lastRuns: store.lastRuns });
    eq("al responder, la señal de espera se apaga", [act2[otra.id].esperando, act2[otra.id].trabajando, runner.waitingIds], [0, 0, []]);
    eq("con una sola pradera el aviso no menciona praderas", ubicacion([{ id: "p1", name: "Pradera 1", orden: 0 }], {}), "");
    // error en la última ejecución de un bot escondido
    await store.upsertTemplate(tpl("rota", [{ id: "s1", kind: "fs", title: "Leer", op: "read", path: path.join("Z:", "no-existe", "x.txt") }]));
    const bRota = await mk("Rota", "rota", otra.id);
    await runner.run(bRota.id, { type: "manual" });
    const act3 = actividad(store.praderas, store.bots, { running: runner.runningIds, esperando: [], lastRuns: store.lastRuns });
    eq("señal de actividad: un bot escondido con error en su última ejecución marca la pradera", [act3[otra.id].error, act3.p1.error, senalTexto(act3[otra.id])], [1, 0, "1 con error"]);
    void bVista; void bMan;
    // objetivo en curso en una pradera que no se mira: sigue y termina
    {
      const bGol = await mk("Metas", "simple", otra.id);
      let soltar!: (s: string) => void; const g: Goal[] = [];
      const deps: ObjetivoDeps = { maxMs: 60_000, contrato: async () => "C", preguntar: () => new Promise(res => { soltar = res; }), guardarPlantilla: async () => {}, codigoSinAprobar: () => [], pedirAprobacion: async () => true, ejecutar: async () => undefined, cancelarEjecucion: () => {},
        guardar: x => { g.push(structuredClone(x)); }, secretos: () => [], plantillaActual: () => undefined, siguienteVersion: () => 1 };
      const p = cumplirObjetivo({ botId: bGol.id, goal: metaNueva({ text: "algo" }) }, deps);
      await sleep(30); await store.setPraderaActiva(otra.id); await store.setPraderaActiva("p1");
      soltar("```objetivo\n{\"estado\":\"imposible\",\"motivo\":\"da igual\"}\n```");
      const res = await p;
      eq("un objetivo en curso en otra pradera no se afecta por cambiar de caja", [res.estado, g.some(x => x.estado === "trabajando")], ["imposible", true]);
    }
    runner.dispose();
  }

  // ================================================================ interfaz: barra y contrato (HTML puro)
  console.log("praderas: barra, contrato y nombre hostil");
  {
    const lista: Pradera[] = [{ id: "p1", name: "Finanzas", orden: 0 }, { id: "p2", name: "TI", orden: 1 }, { id: "p3", name: "Casa", orden: 2 }];
    const act = { p2: { trabajando: 2, esperando: 1, error: 0 }, p3: { trabajando: 0, esperando: 0, error: 1 }, p1: { trabajando: 0, esperando: 0, error: 0 } };
    const html = barraHtml({ praderas: lista, activa: "p1", conteo: { p1: 3, p2: 5, p3: 1 }, actividad: act, lista: false, menu: false });
    ok("la barra trae ‹ nombre › y el contador de bots de la activa", /id="pPrev"/.test(html) && /id="pNext"/.test(html) && /<b>Finanzas<\/b><span class="pb-count">3 bots<\/span>/.test(html), html.slice(0, 400));
    ok("marca que hay actividad en OTRAS praderas (sin listarlas) y no marca la activa", /pb-other/.test(html) && /2 trabajando · 1 esperando aprobación · 1 con error/.test(html));
    const lst = barraHtml({ praderas: lista, activa: "p1", conteo: { p1: 3, p2: 5, p3: 1 }, actividad: act, lista: true, menu: false });
    ok("la lista desplegable trae todas las praderas con su conteo y las señales de las otras", (lst.match(/data-pid=/g) ?? []).length === 3 && /5 bots/.test(lst) && /1 bot</.test(lst) && /1 con error/.test(lst));
    ok("con una sola pradera las flechas están desactivadas y no se puede eliminar", /id="pPrev" aria-label="Pradera anterior" disabled/.test(barraHtml({ praderas: [lista[0]], activa: "p1", conteo: {}, actividad: {}, lista: false, menu: true })) && /data-pact="remove" disabled/.test(barraHtml({ praderas: [lista[0]], activa: "p1", conteo: {}, actividad: {}, lista: false, menu: true })));
    const hostil: Pradera[] = [{ id: "p1", name: `<img src=x onerror=alert(1)>`, orden: 0 }, { id: "p2", name: `"><script>alert(2)</script>`, orden: 1 }];
    const h = barraHtml({ praderas: hostil, activa: "p1", conteo: {}, actividad: {}, lista: true, menu: true });
    ok("un nombre con HTML (aunque se colara sin sanear) sale escapado: no se inyecta ninguna etiqueta", !/<img|<script/i.test(h) && /&lt;img src=x onerror=alert\(1\)&gt;/.test(h) && /&quot;&gt;&lt;script&gt;/.test(h), h.slice(0, 500));
    const contrato = buildContract({ mcpLines: [], skills: [], facts: [], context: {}, templates: [], bots: [{ name: "Lia", kind: "samoyedo", pradera: "Finanzas" }, { name: "Bolt", kind: "robot", pradera: "TI", template: "x" }], praderaActiva: "TI" });
    ok("el contrato del chat lista los bots con su pradera y dice cuál es la activa", /Lia \(samoyedo\) · pradera «Finanzas»/.test(contrato) && /Bolt \(robot\) · pradera «TI» → x/.test(contrato) && /pradera activa es «TI»/.test(contrato));
    const solo = buildContract({ mcpLines: [], skills: [], facts: [], context: {}, templates: [], bots: [{ name: "Lia", kind: "samoyedo" }] });
    ok("con una sola pradera el contrato queda como siempre (sin ruido)", !/pradera/.test(solo.split("## Bots en la pradera")[1].split("## Ejemplo")[0]));
  }
}
