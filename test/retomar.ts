/**
 * Pruebas 0.23.3 «retomar» (las llama test/harness.ts): una ejecución que falla en la tarjeta N guarda un punto de control y se retoma desde ahí.
 * Todo contra un servidor HTTP local que CUENTA cuántas veces se llamó cada ruta (los «espías»): las tarjetas 1 y 2 NO se vuelven a ejecutar al retomar.
 * Sin IA, sin red real, sin llaves.
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as http from "node:http";
import { FlowRunner } from "../src/runner/engine";
import { Store } from "../src/store";
import { construirPunto, guardarPunto, leerPunto, listarPuntos, podar, dirDeBot, huellaDe, planificar, explicarFallo, MAX_VALOR, MAX_POR_BOT, type PuntoControl } from "../src/runner/retomar";
import type { Flow, FlowTemplate, RunRecord } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const out = { appendLine: () => {}, append: () => {}, show: () => {} };
const SECRETO = ["valor", "secreto", "de", "prueba", "9f3a21"].join("-");

export async function retomarTests(ok: Ok, eq: Eq, tmp: string, _root: string) {
  console.log("retomar: punto de control y retomada");
  // ---------------------------------------------------------------- el servidor espía
  const hits: Record<string, number> = {}, fallan = new Set<string>();
  const srv = http.createServer((req, res) => {
    let b = ""; req.on("data", c => (b += c)); req.on("end", () => {
      const ruta = (req.url ?? "").split("?")[0]; hits[ruta] = (hits[ruta] ?? 0) + 1;
      if (fallan.has(ruta)) { res.writeHead(500); return void res.end("falla de prueba en " + ruta); }
      res.writeHead(200, { "content-type": "text/plain" }); res.end("ok" + ruta);
    });
  });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  const reset = () => { for (const k of Object.keys(hits)) delete hits[k]; fallan.clear(); };
  const get = (id: string, ruta: string, saveAs: string, more: Record<string, unknown> = {}) => ({ id, kind: "http", title: id, method: "GET", url: `${base}${ruta}`, saveAs, ...more });
  const set = (id: string, value: string, saveAs: string) => ({ id, kind: "logic", title: id, op: "set", value, saveAs });
  const trig = { id: "t", kind: "trigger", title: "inicio", trigger: "manual" };
  const T = (id: string, steps: unknown[], more: Record<string, unknown> = {}): FlowTemplate => ({ schema: "pradera.flow/1", id, name: id, version: 1, steps, ...more }) as unknown as FlowTemplate;
  const cinco = (c3 = "/c3"): FlowTemplate => T("cinco", [trig, get("c1", "/c1", "a"), get("c2", "/c2", "b"), get("c3", c3, "c"), get("c4", "/c4", "d"), set("c5", "{{steps.a}}|{{steps.b}}|{{steps.c}}|{{steps.d}}", "fin")]);

  let n = 0;
  async function world(tpl: FlowTemplate, o: { secrets?: Record<string, string> } = {}) {
    const dir = path.join(tmp, `retomar-${++n}`);
    const mem = new Map<string, unknown>(), sec = new Map<string, string>();
    const ctx = { globalStorageUri: { fsPath: dir }, globalState: { get: (k: string, d: unknown) => (mem.has(k) ? mem.get(k) : d), update: async (k: string, v: unknown) => void mem.set(k, v) }, secrets: { get: async (k: string) => sec.get(k), store: async (k: string, v: string) => void sec.set(k, v), delete: async (k: string) => void sec.delete(k) } };
    const store = new Store(ctx as never);
    await store.saveTemplates([tpl]);
    const bot = await store.addBot({ kind: "robot", name: "Bolt", template: { id: tpl.id, version: tpl.version }, vars: {} });
    for (const [k, v] of Object.entries(o.secrets ?? {})) sec.set(store.secretKey(bot.id, k), v);
    const runner = new FlowRunner(store, { run: async () => "[]" } as never, out as never, dir, undefined, undefined, { autoPoll: false });
    await runner.hooksReady;
    const runs = (): Promise<RunRecord[]> => store.runs(bot.id);
    const ultima = async () => (await runs())[0];
    return { store, bot, runner, runs, ultima, dir };
  }
  const salidaFinal = (r: RunRecord) => r.steps.find(s => s.id === "c5")?.output ?? r.stepsFinal?.find(f => f.name === "fin")?.value;

  // ---------------------------------------------------------------- referencia: la corrida completa sin falla
  reset();
  const wb = await world(cinco());
  await wb.runner.run(wb.bot.id, { type: "manual" });
  const base0 = await wb.ultima();
  ok("referencia: sin falla, las 4 llamadas corren una vez y el resultado final sale", base0?.ok === true && hits["/c1"] === 1 && hits["/c4"] === 1 && /ok\/c1\|ok\/c2\|ok\/c3\|ok\/c4/.test(String(salidaFinal(base0))), JSON.stringify(hits) + String(salidaFinal(base0)));
  const FINAL = String(salidaFinal(base0));
  wb.runner.dispose();

  // ---------------------------------------------------------------- falla en la 3 de 5 → retomar ejecuta solo 3, 4 y 5
  reset(); fallan.add("/c3");
  const w1 = await world(cinco());
  await w1.runner.run(w1.bot.id, { type: "manual" });
  const caida = await w1.ultima();
  ok("la ejecución cae en la tarjeta 3 y lo dice", caida?.ok === false && /HTTP 500/.test(caida.error ?? "") && hits["/c1"] === 1 && hits["/c2"] === 1 && hits["/c3"] === 1 && !hits["/c4"], JSON.stringify(hits));
  ok("el historial marca la ejecución como retomable", caida?.retomable === true);
  let pts = await w1.runner.puntos(w1.bot.id);
  ok("queda UN punto de control con la tarjeta que falló, las hechas y los valores reales de steps", pts.length === 1 && pts[0].fallo.stepId === "c3" && pts[0].hechas.filter(h => h !== "t").join() === "c1,c2" && pts[0].steps.a === "ok/c1" && pts[0].steps.b === "ok/c2", JSON.stringify(pts[0]?.steps));
  fallan.clear();
  const r1 = await w1.runner.retomar(w1.bot.id, caida.id);
  const fin1 = await w1.ultima();
  ok("retomar: la 1 y la 2 NO se vuelven a ejecutar (espías en 1) y la 3 se repite", r1.ejecutada && hits["/c1"] === 1 && hits["/c2"] === 1 && hits["/c3"] === 2 && hits["/c4"] === 1, JSON.stringify(hits) + JSON.stringify(r1));
  ok("retomar: el resultado final es IGUAL al de una corrida completa sin falla", fin1.ok === true && String(salidaFinal(fin1)) === FINAL, String(salidaFinal(fin1)));
  ok("retomar: el historial de la retomada solo tiene las tarjetas 3, 4 y 5", fin1.steps.map(s => s.id).join() === "c3,c4,c5", fin1.steps.map(s => s.id).join());
  ok("al terminar bien, el punto de control se borra", (await w1.runner.puntos(w1.bot.id)).length === 0);
  w1.runner.dispose();

  // ---------------------------------------------------------------- corregir la tarjeta que falló (la plantilla cambia) y retomar
  reset(); fallan.add("/c3");
  const w2 = await world(cinco());
  await w2.runner.run(w2.bot.id, { type: "manual" });
  const caida2 = await w2.ultima();
  await w2.store.saveTemplates([cinco("/c3-corregida")]);            // la persona corrige la tarjeta que falló (mismo id y versión)
  const r2 = await w2.runner.retomar(w2.bot.id, caida2.id);
  const fin2 = await w2.ultima();
  ok("corregir la tarjeta que falló y retomar: usa la corrección, no repite 1 y 2 y termina bien", r2.ejecutada && hits["/c3-corregida"] === 1 && hits["/c1"] === 1 && hits["/c2"] === 1 && fin2.ok === true, JSON.stringify(hits) + JSON.stringify(r2));
  w2.runner.dispose();

  // ---------------------------------------------------------------- cambiar una tarjeta ANTERIOR → aviso de obsoletos
  reset(); fallan.add("/c3");
  const w3 = await world(cinco());
  await w3.runner.run(w3.bot.id, { type: "manual" });
  const caida3 = await w3.ultima();
  fallan.clear();
  await w3.store.saveTemplates([T("cinco", [trig, get("c1", "/c1", "a"), get("c2", "/c2-nueva", "b"), get("c3", "/c3", "c"), get("c4", "/c4", "d"), set("c5", "{{steps.a}}|{{steps.b}}|{{steps.c}}|{{steps.d}}", "fin")])]);
  const antes = { ...hits };
  const r3 = await w3.runner.retomar(w3.bot.id, caida3.id);
  ok("cambió una tarjeta anterior: NO ejecuta y avisa cuáles resultados quedaron obsoletos y desde dónde ofrece retomar", !r3.ejecutada && r3.plan?.tipo === "obsoleto" && r3.plan.obsoletos?.map(o => o.id).join() === "c2" && r3.plan.primeraCambiada === "c2" && JSON.stringify(hits) === JSON.stringify(antes), JSON.stringify(r3.plan));
  ok("el aviso lo dice en palabras", /resultado guardado quedó obsoleto|resultados guardados quedaron obsoletos/.test(r3.plan?.mensaje ?? "") && /«c2»/.test(r3.plan?.mensaje ?? ""));
  const r3b = await w3.runner.retomar(w3.bot.id, caida3.id, { desde: "c2" });
  ok("retomar desde la primera cambiada: ejecuta 2 (nueva), 3 y 4, y la 1 no se repite", r3b.ejecutada && hits["/c1"] === 1 && hits["/c2-nueva"] === 1 && hits["/c3"] === 2 && hits["/c4"] === 1, JSON.stringify(hits) + JSON.stringify(r3b.plan));
  w3.runner.dispose();

  // ---------------------------------------------------------------- la tarjeta que falló ya no existe → estructura
  reset(); fallan.add("/c3");
  const w4 = await world(cinco());
  await w4.runner.run(w4.bot.id, { type: "manual" });
  const caida4 = await w4.ultima();
  await w4.store.saveTemplates([T("cinco", [trig, get("c1", "/c1", "a"), get("c2", "/c2", "b"), get("c4", "/c4", "d")])]);
  const r4 = await w4.runner.retomar(w4.bot.id, caida4.id);
  ok("la plantilla ya no tiene la tarjeta que falló: lo dice y ofrece ejecutar completo (no ejecuta nada)", !r4.ejecutada && r4.plan?.tipo === "estructura" && /ya no está en el flujo/.test(r4.plan.mensaje ?? "") && /ejecutar completo/.test(r4.plan.mensaje ?? "") && !hits["/c4"], JSON.stringify(r4));
  w4.runner.dispose();

  // ---------------------------------------------------------------- ciclo: falla en la vuelta 4 de 6 → retoma en la 4
  reset(); fallan.add("/lap4");
  const ciclo = (): FlowTemplate => T("ciclo", [trig, set("filas", '[1,2,3,4,5,6]', "filas"),
    { id: "e", kind: "logic", title: "cada", op: "each", rows: "{{steps.filas}}", saveAs: "fila", onError: "stop" },
    get("g", "/lap{{steps.fila}}", "r"), { id: "f", kind: "logic", title: "fin", op: "endEach", value: "{{steps.r}}", saveAs: "todo" }, set("z", "{{steps.todo}}", "fin")]);
  const wc0 = await world(ciclo());
  fallan.clear(); await wc0.runner.run(wc0.bot.id, { type: "manual" }); const refC = String((await wc0.ultima()).stepsFinal?.find(f => f.name === "fin")?.value ?? JSON.stringify((await wc0.ultima()).steps.at(-1)?.output)); wc0.runner.dispose();
  reset(); fallan.add("/lap4");
  const wc = await world(ciclo());
  await wc.runner.run(wc.bot.id, { type: "manual" });
  const caidaC = await wc.ultima();
  ok("ciclo: cae en la vuelta 4 de 6 (las vueltas 1 a 3 ya corrieron una vez)", caidaC.ok === false && hits["/lap1"] === 1 && hits["/lap3"] === 1 && hits["/lap4"] === 1 && !hits["/lap5"], JSON.stringify(hits));
  const ptC = (await wc.runner.puntos(wc.bot.id))[0];
  ok("el punto de control guarda la vuelta en que quedó y lo acumulado", ptC?.frames?.length === 1 && ptC.frames[0].i === 3 && ptC.frames[0].rows.length === 6, JSON.stringify(ptC?.frames?.[0] && { i: ptC.frames[0].i, acc: ptC.frames[0].acc }));
  fallan.clear();
  const rC = await wc.runner.retomar(wc.bot.id, caidaC.id);
  const finC = await wc.ultima();
  ok("ciclo: retoma en la vuelta 4 (las 1 a 3 NO se repiten), hace la 5 y la 6", rC.ejecutada && hits["/lap1"] === 1 && hits["/lap2"] === 1 && hits["/lap3"] === 1 && hits["/lap4"] === 2 && hits["/lap5"] === 1 && hits["/lap6"] === 1 && finC.ok, JSON.stringify(hits) + JSON.stringify(rC));
  const valC = String(finC.stepsFinal?.find(f => f.name === "fin")?.value ?? JSON.stringify(finC.steps.at(-1)?.output));
  ok("ciclo: el resultado final conserva las vueltas ya hechas y es igual al de la corrida completa", valC === refC && /lap1/.test(valC) && /lap6/.test(valC), valC + " ≟ " + refC);
  wc.runner.dispose();

  // ---------------------------------------------------------------- salida a terceros: no se repite sin confirmación
  reset(); fallan.add("/c3");
  const enviar = (): FlowTemplate => T("envio", [trig, get("c1", "/c1", "a"), { id: "envia", kind: "http", title: "envía", method: "POST", url: `${base}/enviar`, body: "{}", saveAs: "e" }, get("c3", "/c3", "c")]);
  const wt = await world(enviar());
  await wt.runner.run(wt.bot.id, { type: "manual" });
  const caidaT = await wt.ultima();
  fallan.clear();
  const rt0 = await wt.runner.retomar(wt.bot.id, caidaT.id);
  ok("retomar desde donde falló NO repite la tarjeta que ya envió (/enviar sigue en 1) y no pide confirmar", rt0.ejecutada && hits["/enviar"] === 1 && hits["/c3"] === 2, JSON.stringify(hits));
  reset(); fallan.add("/c3");
  const wt2 = await world(enviar()); await wt2.runner.run(wt2.bot.id, { type: "manual" }); const caidaT2 = await wt2.ultima(); fallan.clear();
  const rt1 = await wt2.runner.retomar(wt2.bot.id, caidaT2.id, { desde: "c1" });
  ok("retomar desde ANTES de una tarjeta que ya salió a terceros: pide confirmación explícita («volvería a enviar») y no la repite", !rt1.ejecutada && rt1.plan?.tipo === "confirmar" && rt1.plan.confirmar?.map(c => c.id).join() === "envia" && /volvería a enviar/.test(rt1.plan.mensaje ?? "") && hits["/enviar"] === 1, JSON.stringify(rt1.plan));
  const rt2 = await wt2.runner.retomar(wt2.bot.id, caidaT2.id, { desde: "c1", confirmado: true });
  ok("con la confirmación sí la repite", rt2.ejecutada && hits["/enviar"] === 2, JSON.stringify(hits));
  wt.runner.dispose(); wt2.runner.dispose();

  // ---------------------------------------------------------------- el secreto no queda en el punto de control
  reset(); fallan.add("/c3");
  const wsx = await world(T("secreto", [trig, set("c1", "token={{vars.TOKEN}}", "a"), get("c3", "/c3", "c")], { vars: { TOKEN: { secret: true, description: "x" } } }), { secrets: { TOKEN: SECRETO } });
  await wsx.runner.run(wsx.bot.id, { type: "manual" });
  const cs = await wsx.ultima(), pts2 = await wsx.runner.puntos(wsx.bot.id);
  const archivo = await fs.readFile(path.join(dirDeBot(wsx.dir, wsx.bot.id), `${cs.id}.json`), "utf8").catch(() => "");
  ok("el punto de control existe y NO contiene el valor del secreto (ni en steps ni en las entradas)", pts2.length === 1 && archivo.length > 0 && !archivo.includes(SECRETO) && JSON.stringify(pts2[0].vars.TOKEN) === '{"secreto":true}', archivo.slice(0, 300));
  wsx.runner.dispose();

  // ---------------------------------------------------------------- tope de tamaño, referencia a archivo, caducidad y poda
  const flow: Flow = { id: "principal", name: "p", steps: [trig, get("c1", "/c1", "a"), get("c2", "/c2", "b")] as never };
  const tpl = T("x", flow.steps);
  const grande = "x".repeat(MAX_VALOR + 10), arch = path.join(tmp, "retomar-grande.bin"); await fs.writeFile(arch, "datos");
  const p = await construirPunto({ runId: "r1", botId: "b", tpl, flow, trigger: { type: "manual" }, vars: { A: "1", CLAVE: "zzz" }, nombresSecretos: ["CLAVE"], secretos: ["zzz"], steps: { a: grande, b: arch + "", c: { ok: true } }, hechas: ["c1", "c2"], fallo: { stepId: "c3", titulo: "c3", mensaje: "falló" } });
  ok("tope de tamaño: un valor grande que no es un archivo se marca «no retomable»", p.noRetomables.includes("a") && !("a" in p.steps));
  ok("tope de tamaño: lo demás se guarda y un secreto en las entradas queda solo como referencia", p.steps.c !== undefined && JSON.stringify(p.vars.CLAVE) === '{"secreto":true}' && p.vars.A === "1");
  const pg = await construirPunto({ runId: "r2", botId: "b", tpl, flow, trigger: {}, vars: {}, nombresSecretos: [], secretos: [], steps: { a: grande.replace(/x/g, "y") }, hechas: ["c1"], fallo: { stepId: "c2", titulo: "c2", mensaje: "m" } });
  const ruta = path.join(tmp, "retomar-grande.txt"); await fs.writeFile(ruta, "contenido");
  const pf = await construirPunto({ runId: "r3", botId: "b", tpl, flow, trigger: {}, vars: {}, nombresSecretos: [], secretos: [], steps: { a: ruta }, hechas: ["c1"], fallo: { stepId: "c2", titulo: "c2", mensaje: "m" } });
  ok("un archivo pequeño o existente se guarda como valor/referencia", pg.noRetomables.includes("a") && pf.steps.a === ruta);
  const pArch = await construirPunto({ runId: "r4", botId: "b", tpl, flow, trigger: {}, vars: {}, nombresSecretos: [], secretos: [], steps: { a: path.join(tmp, "retomar-no-existe-" + "z".repeat(MAX_VALOR)) }, hechas: ["c1"], fallo: { stepId: "c2", titulo: "c2", mensaje: "m" } });
  ok("una ruta demasiado larga o que no existe no se toma por archivo (no retomable)", pArch.noRetomables.includes("a"));
  // un valor de tamaño grande que SÍ es una ruta a un archivo existente: se guarda la referencia
  const rutaLarga = path.join(tmp, "retomar-" + "a".repeat(10) + ".dat"); await fs.writeFile(rutaLarga, "z");
  const pRef = await construirPunto({ runId: "r5", botId: "b", tpl, flow, trigger: {}, vars: {}, nombresSecretos: [], secretos: [], steps: { a: rutaLarga, b: grande }, hechas: ["c1", "c2"], fallo: { stepId: "c3", titulo: "c3", mensaje: "m" }, existeArchivo: async () => true });
  ok("un resultado que ya es un archivo existente y no cabe se guarda como referencia a ese archivo", pRef.noRetomables.includes("b") && pRef.steps.a === rutaLarga);
  const planAjuste = planificar(p, tpl, { saleATerceros: () => false, desde: "c2" });
  ok("si un resultado era demasiado grande, se retoma desde la última tarjeta retomable (la que lo produjo) y lo dice", planAjuste.ajuste !== undefined && planAjuste.desde === "c1" && /demasiado grande/.test(planAjuste.ajuste), JSON.stringify(planAjuste));

  const raiz = path.join(tmp, "retomar-poda"); await fs.mkdir(raiz, { recursive: true });
  const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();
  for (let i = 0; i < 25; i++) { const q = await construirPunto({ runId: "e" + String(i).padStart(2, "0"), botId: "bp", tpl, flow, trigger: {}, vars: {}, nombresSecretos: [], secretos: [], steps: {}, hechas: [], fallo: { stepId: "c1", titulo: "c1", mensaje: "m" }, at: hace(i / 100) }); await guardarPunto(raiz, q); }
  const viejo = await construirPunto({ runId: "viejo", botId: "bp", tpl, flow, trigger: {}, vars: {}, nombresSecretos: [], secretos: [], steps: {}, hechas: [], fallo: { stepId: "c1", titulo: "c1", mensaje: "m" }, at: hace(8) });
  await fs.writeFile(path.join(dirDeBot(raiz, "bp"), "viejo.json"), JSON.stringify(viejo));
  await podar(raiz, "bp");
  const quedan = (await fs.readdir(dirDeBot(raiz, "bp"))).filter(f => f.endsWith(".json"));
  ok(`poda: pasadas 20 ejecuciones por bot quedan las ${MAX_POR_BOT} más nuevas, y las de más de 7 días se borran (${quedan.length} archivos)`, quedan.length === MAX_POR_BOT && !quedan.includes("viejo.json") && quedan.includes("e00.json") && !quedan.includes("e24.json"), quedan.join());
  ok("listarPuntos solo devuelve los vigentes y el más nuevo primero", (await listarPuntos(raiz, "bp")).length === MAX_POR_BOT && (await listarPuntos(raiz, "bp"))[0].id === "e00");
  ok("la escritura es atómica: no queda ningún temporal", !(await fs.readdir(dirDeBot(raiz, "bp"))).some(f => f.endsWith(".tmp")));

  // ---------------------------------------------------------------- punto de control corrupto: no rompe nada
  reset(); fallan.add("/c3");
  const wk = await world(cinco());
  await wk.runner.run(wk.bot.id, { type: "manual" });
  const caidaK = await wk.ultima(), fK = path.join(dirDeBot(wk.dir, wk.bot.id), `${caidaK.id}.json`);
  await fs.writeFile(fK, '{"v":1,"id":"x", esto no es json');
  const rK = await wk.runner.retomar(wk.bot.id, caidaK.id).catch(e => ({ ejecutada: false, error: "LANZÓ " + e }));
  ok("un punto de control corrupto no rompe nada: avisa y ofrece ejecutar completo", !rK.ejecutada && /No encontré el punto de control|dañado/.test((rK as { error?: string }).error ?? "") && !/LANZÓ/.test((rK as { error?: string }).error ?? ""), JSON.stringify(rK));
  ok("…y la lista de puntos lo ignora", (await wk.runner.puntos(wk.bot.id)).length === 0);
  await fs.writeFile(fK, JSON.stringify({ v: 1, id: caidaK.id, botId: "otro" }));
  ok("un archivo con otra forma (o de otro bot) tampoco se acepta", (await leerPunto(wk.dir, wk.bot.id, caidaK.id)) === undefined);
  const rK2 = await wk.runner.retomar(wk.bot.id, "no-existe");
  ok("un id que no existe da un aviso claro", !rK2.ejecutada && /No encontré el punto de control/.test(rK2.error ?? ""));
  wk.runner.dispose();

  // ---------------------------------------------------------------- el error se explica en llano y señala dónde corregir
  const ex = (m: string) => explicarFallo(m, "Paso X", "px");
  eq("falta una entrada → «Completar la entrada»", [ex("Falta el valor de NOTICIA").ir, /Falta la entrada «NOTICIA»/.test(ex("Falta el valor de NOTICIA").que)], [{ destino: "entrada", id: "NOTICIA" }, true]);
  eq("sesión vencida → Conexiones", ex("La conexión «Claude Code» no tiene la sesión iniciada o ya venció").ir, { destino: "conexiones" });
  eq("llave rechazada → Conexiones", ex("el proveedor rechazó la clave (HTTP 401)").ir, { destino: "conexiones" });
  eq("archivo inexistente → la tarjeta", [ex("ENOENT: no such file or directory, open 'x.pdf'").ir, /archivo o carpeta/.test(ex("ENOENT: no such file").que)], [{ destino: "tarjeta", id: "px" }, true]);
  eq("duración fuera de rango → la tarjeta", [ex("La duración del efecto debe estar entre 0.5 y 30 segundos (llegó 99)").ir, /rango/.test(ex("La duración del efecto debe estar entre 0.5 y 30 segundos").que)], [{ destino: "tarjeta", id: "px" }, true]);
  ok("un error desconocido igual dice qué tarjeta falló y que lo hecho se conserva", /Paso X/.test(ex("algo raro").que) && /se conserva/.test(ex("algo raro").arreglo ?? ""));
  ok("huella de tarjeta ignora su posición en el lienzo (pos) pero no su contenido", huellaDe({ ...(trig as never), pos: { x: 1, y: 2 } }) === huellaDe({ ...(trig as never), pos: { x: 9, y: 9 } }) && huellaDe(get("c1", "/a", "a") as never) !== huellaDe(get("c1", "/b", "a") as never));
  const pc: PuntoControl = p; void pc;
  await new Promise<void>(r => { srv.close(() => r()); srv.closeAllConnections?.(); });
  void sleep;
}
