/**
 * Pruebas de la 0.22.2 «Chat sin esperas»: crear/eliminar conversaciones al instante, guardado agrupado, carga visible en los botones, latido contra un anfitrión caído,
 * versión visible y aviso de versión nueva instalada, nota de capacidades nuevas para conversaciones viejas y sugerencia de modelo mayor (test/chat.ts).
 * Sin IDE, sin red, sin IA real: el panel del chat corre con un panel y servicios de mentira que cuentan lo que se les pide; el HTML se prueba en Chrome/Edge si hay.
 */
import * as fs from "node:fs/promises";
import * as fsSync from "node:fs";
import * as path from "node:path";
import * as vm from "node:vm";
import { performance } from "node:perf_hooks";
import { AgentDb } from "../src/db";
import { ChatConvs } from "../src/agent/chatConvs";
import { AgentChatPanel } from "../src/agent/chatPanel";
import { PraderaPanel } from "../src/panel";
import { chatHtml } from "../src/agent/chatHtml";
import { Turnos } from "../src/agent/agenteTurnos";
import { capacidadesActuales, notaCapacidadesNuevas, esModeloChico, MODELOS_CHICOS, SUGERENCIA_MODELO, capacidadesSupuestas } from "../src/agent/capacidades";
import { compararVersiones, mayorInstalada, versionNuevaInstalada, nombreCarpetaExtension } from "../src/versiones";
import { crearCargador, botonHtml, spinHtml, SPIN_MS, TEXTO_MS, ERROR_MS, type ElLike } from "../webview/cargando";
import { crearLatido, avisoDesconectadoHtml, LATIDO_MS } from "../webview/latido";
import { Connections } from "../src/runner/llm";
import { Uri, window as vsWindow, workspace as vsWorkspace } from "./vscode-stub";
import { findBrowser, launchBrowser, closeBrowser, rmProfile } from "../src/runner/video";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
/** Umbral de «inmediato»: el encargo pide menos de 150 ms para que la interfaz responda. Con 100 conversaciones de ~20 KB se mide en milisegundos; 150 ms deja ~20 veces de margen para equipos lentos. */
const UMBRAL_MS = 150;

/** Un elemento de mentira con lo que usa el cargador (no hay DOM en Node). */
class FakeEl implements ElLike {
  attrs = new Map<string, string>(); kids: FakeEl[] = []; className = ""; textContent: string | null = ""; hidden = false; parent: FakeEl | null = null;
  classes = new Set<string>();
  classList = { add: (c: string) => { this.classes.add(c); }, remove: (c: string) => { this.classes.delete(c); }, contains: (c: string) => this.classes.has(c) };
  setAttribute(n: string, v: string) { this.attrs.set(n, v); } removeAttribute(n: string) { this.attrs.delete(n); } getAttribute(n: string) { return this.attrs.get(n) ?? null; }
  get firstChild() { return this.kids[0] ?? null; }
  insertBefore(n: ElLike, _ref: ElLike | null) { (n as FakeEl).parent = this; this.kids.unshift(n as FakeEl); }
  querySelector(sel: string): ElLike | null { return this.kids.find(k => sel.startsWith(".") && k.className === sel.slice(1)) ?? null; }
  remove() { if (this.parent) this.parent.kids = this.parent.kids.filter(k => k !== this); }
  ownerDocument = { createElement: (_t: string) => new FakeEl() };
}
/** Reloj de mentira: nada espera de verdad. */
function reloj() {
  let now = 0, id = 0; const q = new Map<number, { at: number; f: () => void }>();
  return {
    setTimeout: (f: () => void, ms: number) => { const i = ++id; q.set(i, { at: now + ms, f }); return i; },
    clearTimeout: (i: unknown) => { q.delete(i as number); },
    avanzar(ms: number) { const hasta = now + ms; for (;;) { const next = [...q.entries()].filter(([, v]) => v.at <= hasta).sort((a, b) => a[1].at - b[1].at)[0]; if (!next) break; now = next[1].at; q.delete(next[0]); next[1].f(); } now = hasta; },
  };
}

export async function chatTests(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  const dir = path.join(tmp, "chat022"); await fs.mkdir(dir, { recursive: true });
  await chatHerramientasTests(ok, eq, tmp, root);
  const real = "x".repeat(1500);
  const sembrar = async (file: string, n: number) => {
    const db = await AgentDb.open(file, path.join(root, "dist")); db.saveDelayMs = 30;
    for (let i = 0; i < n; i++) { const c = db.newConversation(); for (let j = 0; j < 12; j++) db.addMessage(c, { role: j % 2 ? "agent" : "user", text: `mensaje ${j} ${real}`, ...(j === 5 ? { flow: { schema: "pradera.flow/1", id: "a", name: "A", version: 1, steps: Array.from({ length: 8 }, (_, k) => ({ id: "s" + k, kind: "notify", title: real.slice(0, 200), message: "hola" })) } } : {}) }); }
    await db.flush(); return db;
  };

  // ================================================================ guardado agrupado y escritura atómica (src/db.ts)
  console.log("0.22.2 · guardado agrupado de la base del agente");
  {
    const file = path.join(dir, "grupo.sqlite");
    const db = await sembrar(file, 100);
    const t0 = performance.now(); const c = db.newConversation(); db.addMessage(c, { role: "user", text: "hola" }); const dt = performance.now() - t0;
    ok(`escribir en la base es en memoria: 1 conversación + 1 mensaje con 100 conversaciones tarda ${dt.toFixed(1)} ms (< ${UMBRAL_MS} ms)`, dt < UMBRAL_MS);
    ok("una lectura inmediata tras escribir ve el dato (antes de que llegue al archivo)", db.messages(c)[0]?.text === "hola" && db.pendiente);
    const lista = db.conversations(); const borrar = lista[lista.length - 1].id;
    db.deleteConversation(borrar);
    await db.dispose();                                                                    // «desactivar» justo después de eliminar: el vaciado es garantizado
    const db2 = await AgentDb.open(file, path.join(root, "dist"));
    ok("al desactivar justo después de eliminar y escribir no se pierde nada: lo eliminado no está, lo escrito sí", !db2.exists(borrar) && db2.messages(c)[0]?.text === "hola" && !db2.conversations().some(x => x.id === borrar));
    await db2.dispose();
    const arch = await fs.readdir(dir);
    ok("no quedan temporales de guardado", !arch.some(f => f.endsWith(".tmp")), arch.join(","));
  }
  {
    // 20 guardados simultáneos: nombre de temporal único por escritura y en serie por archivo (antes: ENOENT en rename)
    const file = path.join(dir, "carrera.sqlite");
    const db = await AgentDb.open(file, path.join(root, "dist"));
    db.newConversation("a");
    const res = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => { db.addMessage(db.currentConversation(), { role: "user", text: "m" + i }); return db.flush(); }));
    ok("20 flush concurrentes no fallan", res.every(r => r.status === "fulfilled"), res.filter(r => r.status === "rejected").map(r => String((r as PromiseRejectedResult).reason)).join("; "));
    await db.dispose();
    const v = await AgentDb.open(file, path.join(root, "dist"));
    ok("y el archivo final es una base válida con todos los mensajes", v.messages(v.currentConversation()).length === 20 && !(await fs.readdir(dir)).some(f => f.startsWith("carrera.sqlite.") && f.endsWith(".tmp")));
    await v.dispose();
    ok("src/runner/db.ts también escribe con temporal único", /\$\{file\}\.\$\{process\.pid\}\.\$\{Date\.now\(\)\}/.test(await fs.readFile(path.join(root, "src", "runner", "db.ts"), "utf8")));
  }

  // ================================================================ crear / abrir / eliminar sin esperar (ChatConvs)
  console.log("0.22.2 · «+ Nueva», abrir y eliminar: solo lo que cambia, al instante");
  for (const n of [1, 20, 100]) {
    const db = await sembrar(path.join(dir, `convs${n}.sqlite`), n);
    const posts: Array<Record<string, unknown>> = []; let conv = db.currentConversation();
    const cv = new ChatConvs({ db, post: m => posts.push(m), get: () => conv, set: id => { conv = id; }, meta: () => ({ version: "0.22.2", caps: capacidadesActuales() }) });
    const t0 = performance.now(); cv.nueva("o1"); const tNueva = performance.now() - t0;
    const nueva = conv, estado = posts.find(p => p.type === "conv") as { conversations: Array<{ id: number }>; history?: unknown[] };
    ok(`${n} conversaciones · «+ Nueva» responde en ${tNueva.toFixed(1)} ms (< ${UMBRAL_MS} ms), aparece en la lista y la historia viene vacía`, tNueva < UMBRAL_MS && estado.conversations[0].id === nueva && estado.history?.length === 0 && posts.some(p => p.type === "fin" && p.ok && p.op === "o1"));
    const antes = db.conversations().length; cv.nueva("o2");
    ok(`${n} conversaciones · un segundo clic (la actual sigue vacía) no crea otra`, db.conversations().length === antes && conv === nueva);
    db.addMessage(nueva, { role: "user", text: "algo" });
    const objetivo = db.conversations().find(c => c.id !== nueva)!.id; posts.length = 0;
    const t1 = performance.now(); cv.eliminar(objetivo, "o3"); const tDel = performance.now() - t1;
    const est2 = posts.find(p => p.type === "conv") as { conversations: Array<{ id: number }>; history?: unknown[] };
    ok(`${n} conversaciones · eliminar responde en ${tDel.toFixed(1)} ms (< ${UMBRAL_MS} ms), sale de la lista y NO reenvía el historial de la elegida`, tDel < UMBRAL_MS && !est2.conversations.some(c => c.id === objetivo) && est2.history === undefined && !db.exists(objetivo));
    const t2 = performance.now(); cv.abrir(db.conversations().at(-1)!.id, "o4"); const tAbrir = performance.now() - t2;
    ok(`${n} conversaciones · abrir responde en ${tAbrir.toFixed(1)} ms (< ${UMBRAL_MS} ms) con su historial`, tAbrir < UMBRAL_MS && posts.some(p => p.type === "conv" && Array.isArray(p.history)));
    await db.dispose();
  }
  {
    // fallo de guardado: la conversación eliminada vuelve y el error se ve
    const sub = path.join(dir, "falla"); await fs.mkdir(sub, { recursive: true });
    const file = path.join(sub, "p.sqlite");
    const db = await sembrar(file, 3); db.saveDelayMs = 20;
    const posts: Array<Record<string, unknown>> = []; let conv = db.currentConversation();
    const cv = new ChatConvs({ db, post: m => posts.push(m), get: () => conv, set: id => { conv = id; }, meta: () => ({ version: "0.22.2", caps: [] }) });
    const objetivo = db.conversations()[2].id;
    await fs.rm(sub, { recursive: true, force: true }); await fs.writeFile(sub, "ahora soy un archivo");           // el disco ya no deja guardar
    cv.eliminar(objetivo, "borrar");
    ok("fallo de guardado · al eliminar sale de la lista al instante y se confirma", !db.exists(objetivo) && posts.some(p => p.type === "fin" && p.ok === true));
    await sleep(300);
    const fallo = posts.find(p => p.type === "fallo") as { error: string; conversations: Array<{ id: number }> } | undefined;
    ok("fallo de guardado · la conversación vuelve a la lista y el error queda a la vista", !!fallo && db.exists(objetivo) && fallo.conversations.some(c => c.id === objetivo) && /No pude guardar en disco/.test(fallo.error) && /volvió a la lista/.test(fallo.error), JSON.stringify(fallo)?.slice(0, 200));
    db.onSaveError = () => undefined; await fs.rm(sub, { force: true });
    await db.dispose().catch(() => undefined);
  }

  // ================================================================ el panel real: crear/eliminar no preparan contrato, ni sondean MCP, ni llaman a la IA, ni detectan conexiones
  console.log("0.22.2 · panel del chat: lo lento ya no se pide al crear, abrir o eliminar");
  const posts: Array<{ t: number; m: Record<string, any> }> = []; let handler: ((m: unknown) => unknown) | undefined; let htmlPuesto = "";
  Object.assign(vsWorkspace, { onDidChangeConfiguration: () => ({ dispose() {} }) });
  Object.assign(Uri, { joinPath: (b: { fsPath: string }, ...p: string[]) => ({ fsPath: path.join(b.fsPath, ...p), toString: () => path.join(b.fsPath, ...p) }) });
  Object.assign(vsWindow, { createWebviewPanel: () => ({
    webview: { set html(v: string) { htmlPuesto = v; }, get html() { return htmlPuesto; }, options: undefined, postMessage: (m: Record<string, any>) => { posts.push({ t: performance.now(), m }); return Promise.resolve(true); }, onDidReceiveMessage: (h: (m: unknown) => unknown) => { handler = h; return { dispose() {} }; }, asWebviewUri: (u: { fsPath: string }) => ({ toString: () => "vscode-webview://x/" + path.basename(u.fsPath) }), cspSource: "csp" },
    reveal() {}, onDidDispose() {}, iconPath: undefined, visible: true, dispose() {} }) });
  const espias = { detect: 0, detectado: 0, run: 0, listTools: 0, plantillas: 0, skills: 0 };
  const db = await sembrar(path.join(dir, "panel.sqlite"), 100);
  const conns = { detect: async () => { espias.detect++; return [{ id: "claude", name: "Claude Code", kind: "text", found: true, model: "claude-haiku-4" }]; }, detectado: async () => { espias.detectado++; return [{ id: "claude", name: "Claude Code", kind: "text", found: true, sinConfirmar: true, model: "claude-haiku-4" }]; }, run: async () => { espias.run++; return "ok"; }, get: () => ({ name: "Claude Code" }) };
  const ctx = { extension: { packageJSON: { version: "0.22.2" } }, extensionUri: { fsPath: root }, extensionPath: path.join(dir, "ext", "pradera.pradera-0.22.2"), globalStorageUri: { fsPath: dir }, globalState: { get: (_k: string, d: unknown) => d, update: async () => {} } };
  const store = { bots: [], praderas: [], get latestTemplates() { espias.plantillas++; return []; }, globals: { names: () => [] }, todosLosSecretos: async () => [] };
  const runner = { mcp: { configs: () => ({ pw: {} }), listTools: async () => { espias.listTools++; return []; } }, runningIds: [] };
  const s = { ctx, store, runner, conns, db, skillsBuiltin: path.join(root, "skills"), skillsUser: path.join(dir, "sin-skills") } as never;
  (AgentChatPanel as unknown as { current?: unknown }).current = undefined;
  AgentChatPanel.show(s);
  const esperar = async (pred: () => boolean, ms = 5000) => { const t0 = performance.now(); while (!pred() && performance.now() - t0 < ms) await sleep(1); };
  const op = async (msg: Record<string, unknown>, fin = true) => { posts.length = 0; const t0 = performance.now(); const p = handler!(msg); await esperar(() => posts.length > 0); const primero = performance.now() - t0; await Promise.resolve(p); if (fin) await esperar(() => posts.some(x => x.m.type === "fin")); return primero; };
  await op({ type: "ready" }, false); await sleep(30);
  ok("al abrir: el panel se pinta con lo ya conocido y confirma las conexiones en segundo plano (init → conns)", posts.some(x => x.m.type === "init") && espias.detectado >= 1 && espias.detect === 1 && posts.some(x => x.m.type === "conns") && posts.some(x => x.m.type === "version" && x.m.actual === "0.22.2"));
  const base = { ...espias };
  const tNew = await op({ type: "newConv", op: "newConv" });
  const lista = db.conversations(); const viejo = lista[lista.length - 1].id;
  const tDel = await op({ type: "deleteConv", id: viejo, op: "del:1" });
  const tOpen = await op({ type: "openConv", id: db.conversations()[1].id, op: "open:2" });
  ok(`panel con 100 conversaciones: «+ Nueva» ${tNew.toFixed(1)} ms · eliminar ${tDel.toFixed(1)} ms · abrir ${tOpen.toFixed(1)} ms hasta la primera respuesta (< ${UMBRAL_MS} ms)`, tNew < UMBRAL_MS && tDel < UMBRAL_MS && tOpen < UMBRAL_MS);
  ok("crear, eliminar y abrir NO detectan conexiones, ni preparan el contrato (plantillas), ni sondean MCP, ni llaman a la IA", espias.detect === base.detect && espias.detectado === base.detectado && espias.plantillas === base.plantillas && espias.listTools === base.listTools && espias.run === base.run, JSON.stringify(espias));
  ok("cada acción con `op` recibe su `fin`", posts.some(x => x.m.type === "fin" && x.m.op === "open:2" && x.m.ok));
  posts.length = 0; await op({ type: "ping" }, false);
  ok("ping → pong con la versión en ejecución", posts.some(x => x.m.type === "pong" && x.m.v === "0.22.2"));
  posts.length = 0; await op({ type: "showContract", servers: [], op: "contract" });
  ok("«Ver contrato» empieza con la versión en ejecución", posts.some(x => x.m.type === "contract" && String(x.m.text).startsWith("# Pradera v0.22.2")));
  posts.length = 0; await op({ type: "pedirGuardar", id: 99999, valores: {}, alcances: {}, sitios: {}, connection: "claude", servers: [], op: "pedir:99999" });
  ok("un guardado de formulario que falla llega como `fin` con el error (el formulario lo muestra)", posts.some(x => x.m.type === "fin" && x.m.ok === false && /ya no existe/.test(x.m.error)));
  ok("el HTML que genera el panel lleva la versión y el latido", /window\.PraderaLatido\.crearLatido/.test(htmlPuesto) && htmlPuesto.includes('const VER="0.22.2"') && /chatLib\.js/.test(htmlPuesto) && /id="ver"/.test(htmlPuesto));
  // serializador: reconstruye con la versión actual
  htmlPuesto = ""; const opts: { value?: unknown } = {};
  const fake = { webview: { set html(v: string) { htmlPuesto = v; }, set options(v: unknown) { opts.value = v; }, postMessage: () => Promise.resolve(true), onDidReceiveMessage: () => ({ dispose() {} }), asWebviewUri: (u: { fsPath: string }) => ({ toString: () => "vscode-webview://x/" + path.basename(u.fsPath) }), cspSource: "csp" }, onDidDispose() {}, iconPath: undefined as unknown, visible: true, dispose() {} };
  AgentChatPanel.restaurar(s, fake as never);
  ok("restaurar (chat): el panel se reconstruye con el HTML y las opciones de la versión en ejecución", htmlPuesto.includes('const VER="0.22.2"') && !!(opts.value as { enableScripts?: boolean })?.enableScripts);
  {
    const deep = (): any => new Proxy(function () {}, { get: (_t, k) => (k === "then" ? undefined : k === Symbol.toPrimitive ? () => "" : deep()), apply: () => deep() });
    const s2 = { ...(s as object), store: deep(), runner: deep(), conns: deep(), notifier: deep(), dbs: deep(), accounts: deep() };
    htmlPuesto = ""; opts.value = undefined;
    (PraderaPanel as unknown as { current?: unknown }).current = undefined;
    const wv2 = { set html(v: string) { htmlPuesto = v; }, set options(v: unknown) { opts.value = v; }, postMessage: () => Promise.resolve(true), onDidReceiveMessage: () => ({ dispose() {} }), asWebviewUri: fake.webview.asWebviewUri, cspSource: "csp" };
    const p = PraderaPanel.restaurar(s2 as never, { ...fake, webview: wv2 } as never);
    ok("restaurar (pradera): se reconstruye con la versión actual visible y `window.__PRADERA_V`", htmlPuesto.includes('window.__PRADERA_V = "0.22.2"') && /id="ver"[^>]*>v0\.22\.2</.test(htmlPuesto) && /id="vnew"/.test(htmlPuesto) && !!(opts.value as { enableScripts?: boolean })?.enableScripts);
    p.dispose();
  }
  const ext = await fs.readFile(path.join(root, "src", "extension.ts"), "utf8"), pj = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
  ok("la extensión registra el serializador de los DOS paneles y los activa por onWebviewPanel", /registerWebviewPanelSerializer\("pradera",/.test(ext) && /registerWebviewPanelSerializer\("pradera\.agent",/.test(ext) && pj.activationEvents.includes("onWebviewPanel:pradera") && pj.activationEvents.includes("onWebviewPanel:pradera.agent") && /^\d+\.\d+\.\d+$/.test(pj.version));
  await db.dispose();

  // ================================================================ detect() con vigencia (src/runner/llm.ts)
  console.log("0.22.2 · detect() con caché");
  {
    const gs = new Map<string, unknown>();
    const c = new Connections({ globalState: { get: (k: string, d?: unknown) => (gs.has(k) ? gs.get(k) : d), update: async (k: string, v: unknown) => { gs.set(k, v); } }, secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} } } as never);
    const t0 = performance.now(); const a = await c.detect(); const t1 = performance.now(); const lanz = c.sondeosLanzados;
    const b = await c.detect(); const t2 = performance.now();
    ok(`la segunda detección no lanza programas (${lanz} lanzados la primera vez: ${(t1 - t0).toFixed(0)} ms; la segunda ${(t2 - t1).toFixed(1)} ms)`, c.sondeosLanzados === lanz && JSON.stringify(a.map(x => x.found)) === JSON.stringify(b.map(x => x.found)) && t2 - t1 < 50);
    const sc = await c.detectado();
    ok("detectado() devuelve al instante lo que ya se sabe, con el mismo resultado", sc.length === a.length && sc.every(x => !(x as { sinConfirmar?: boolean }).sinConfirmar || x.type === "cli"));
    c.invalidarDeteccion(); await c.detect(); ok("invalidar y `detect(true)` vuelven a sondear", c.sondeosLanzados > lanz);
    const n = c.sondeosLanzados; c.vigenciaSondeoMs = -1; await c.detect(); ok("pasada la vigencia vuelve a sondear", c.sondeosLanzados > n);
  }

  // ================================================================ estado de carga (webview/cargando.ts)
  console.log("0.22.2 · estado de carga común");
  {
    const rl = reloj(), linea = new FakeEl(); linea.hidden = true;
    const C = crearCargador({ linea: () => linea, setTimeout: rl.setTimeout, clearTimeout: rl.clearTimeout });
    const btn = new FakeEl(); btn.textContent = "+ Nueva";
    ok("iniciar: el botón queda deshabilitado, con aria-busy y con el indicador", C.iniciar("newConv", "crear la conversación", btn) && btn.getAttribute("disabled") === "" && btn.getAttribute("aria-busy") === "true" && btn.classList.contains("cargando") && !!btn.querySelector(".pcarga"));
    ok("un segundo clic (la misma acción en curso) no hace nada", C.iniciar("newConv", "crear la conversación", btn) === false && C.cantidad === 1);
    rl.avanzar(TEXTO_MS - 100); ok("antes de 5 s no hay texto de espera", linea.hidden === true);
    rl.avanzar(200); ok("pasados 5 s, una línea dice qué se espera", linea.hidden === false && /Esperando: crear la conversación/.test(linea.textContent ?? ""));
    C.fin("newConv", true); ok("al terminar bien: vuelve a su estado y la línea se limpia", btn.getAttribute("aria-busy") === null && btn.getAttribute("disabled") === null && !btn.classList.contains("cargando") && !btn.querySelector(".pcarga") && linea.hidden === true);
    const b2 = new FakeEl(); C.iniciar("del:1", "eliminar la conversación", b2); C.fin("del:1", false, "No pude eliminar:\n el disco está lleno");
    ok("al fallar: el botón vuelve a su estado y el error queda visible en UNA línea", b2.getAttribute("disabled") === null && /^No pude eliminar: el disco está lleno$/.test(linea.textContent ?? "") && linea.className.includes("error") && linea.hidden === false);
    { // 0.37.10: el error de la línea caduca (8 s), se cierra con «×»/Escape y el mismo texto repetido renueva (no se apila)
      const rl2 = reloj(), l2 = new FakeEl(); l2.hidden = true;
      const C2 = crearCargador({ linea: () => l2, setTimeout: rl2.setTimeout, clearTimeout: rl2.clearTimeout });
      C2.error("Elige explícitamente una opción de privacidad devuelta por TikTok.");
      ok("el error queda visible con su «×»", l2.hidden === false && l2.kids.length === 1 && l2.kids[0].getAttribute("aria-label") === "Cerrar aviso");
      rl2.avanzar(ERROR_MS - 100); ok("antes de 8 s sigue", l2.hidden === false);
      rl2.avanzar(200); ok("pasados 8 s caduca solo", l2.hidden === true && l2.kids.length === 0);
      C2.error("uno"); rl2.avanzar(5000); C2.error("uno"); rl2.avanzar(5000);
      ok("el mismo texto repetido renueva el plazo y no se apila (una sola línea, un solo «×»)", l2.hidden === false && l2.kids.length === 1 && l2.textContent === "uno");
      rl2.avanzar(3100); ok("y caduca 8 s después del último", l2.hidden === true);
      C2.error("dos"); (l2.kids[0] as unknown as { onclick: () => void }).onclick(); ok("la «×» lo cierra", l2.hidden === true);
      C2.error("tres"); ok("cerrarError (Escape / cambio de pantalla) lo cierra y avisa que había uno", C2.cerrarError() === true && l2.hidden === true && C2.cerrarError() === false);
      const b9 = new FakeEl(); C2.iniciar("y", "algo largo", b9); rl2.avanzar(TEXTO_MS + 10); ok("el «Esperando…» no lo toca el plazo del error", l2.hidden === false && /Esperando/.test(l2.textContent ?? ""));
    }
    const b3 = new FakeEl(); C.iniciar("x", "algo", b3); rl.avanzar(10_000); C.fin("x", true);
    const h = botonHtml({ label: "Probando…", busy: true, cls: "btn sm", attrs: 'data-op="conn:test:claude"' });
    ok("el HTML del botón en carga está deshabilitado, con aria-busy e indicador", /<button [^>]*\bdisabled\b[^>]*aria-busy="true"/.test(h) && h.includes(spinHtml()) && /class="btn sm cargando"/.test(h));
    const h2 = botonHtml({ label: "Probar", busy: false });
    ok("y en reposo no", !/disabled|aria-busy|pcarga/.test(h2));
    eq("umbrales: indicador a los 400 ms y texto a los 5 s", [SPIN_MS, TEXTO_MS], [400, 5000]);
    const css = await fs.readFile(path.join(root, "media", "webview.css"), "utf8");
    ok("el CSS retrasa el indicador 400 ms, no usa imágenes y respeta prefers-reduced-motion", /\.pcarga\{[^}]*animation:pshow 0s linear \.4s forwards,pspin \.8s linear \.4s infinite/.test(css) && /prefers-reduced-motion:reduce\)\{\.pcarga\{animation:pshow 0s linear \.4s forwards;/.test(css) && !/url\(/.test(css.slice(css.indexOf("0.22.2 · estado de carga"))));
    // 0.37.18: vuelve el alcance ORIGINAL (todo el CSS desde la sección 0.22.2 hasta el final). 0.37.16 lo había acotado a esa sola sección para que pasara; lo que fallaba eran reglas reales
    // de Publicaciones y del modo limpio con colores y radios fijos: se arreglaron en media/webview.css (tokens del tema), no en la prueba.
    const bloque = css.slice(css.indexOf("0.22.2 · estado de carga"));
    ok("el CSS nuevo cumple las reglas de temas: nada de radios en px, blur(px), #hex ni rgba(números) (rgba(var(--token)) sí", bloque.length > 200 && !/border-radius:\d+px/.test(bloque) && !/blur\(\d+px\)/.test(bloque) && !/#[0-9a-fA-F]{3,8}\b/.test(bloque) && !/rgba?\(\s*\d/.test(bloque));
    const html = chatHtml({ nonce: "n", cspSource: "c", pedirUri: "p.js", cargaUri: "q.js", version: "0.22.2" });
    ok("el chat usa el mismo componente y respeta reduced-motion", /window\.PraderaCarga\.crearCargador/.test(html) && /@media \(prefers-reduced-motion:reduce\)\{\.pcarga/.test(html));
  }

  // ================================================================ latido (webview/latido.ts)
  console.log("0.22.2 · latido contra un anfitrión caído");
  {
    const rl = reloj(); const ev: string[] = [];
    const L = crearLatido({ version: "0.22.2", ping: () => ev.push("ping"), onMuerto: (m, hv) => ev.push(`muerto:${m}:${hv ?? ""}`), onVivo: () => ev.push("vivo"), setTimeout: rl.setTimeout, clearTimeout: rl.clearTimeout });
    L.verificar(); L.verificar(); rl.avanzar(LATIDO_MS + 10);
    eq("sin respuesta en 1,5 s → aviso (y los pings repetidos comparten la espera)", ev, ["ping", "muerto:sin-respuesta:"]);
    L.pong("0.22.2"); eq("si el anfitrión vuelve con la misma versión, el panel revive", ev.slice(2), ["vivo"]);
    ev.length = 0; L.verificar(); L.pong("0.22.2"); rl.avanzar(5000); eq("respuesta correcta → no pasa nada", ev, ["ping"]);
    ev.length = 0; L.verificar(); L.pong("0.22.3"); eq("versión distinta → aviso con la versión que responde", ev, ["ping", "muerto:version:0.22.3"]);
    const av = avisoDesconectadoHtml("0.22.1", "version", "0.22.2");
    ok("el aviso dice lo pedido, trae «Reabrir panel» y cómo hacerlo a mano", /Pradera se actualizó o se reinició\. Este panel quedó desconectado\./.test(av) && /Reabrir panel/.test(av) && /cierra esta pestaña y abre Pradera desde su icono, o recarga la ventana/.test(av) && /0\.22\.1/.test(av) && /0\.22\.2/.test(av));
    ok("el aviso escapa lo que viene de fuera", !/<img/.test(avisoDesconectadoHtml("<img>", "version", "<img>")));
  }

  // ================================================================ versiones
  console.log("0.22.2 · versión en ejecución y versión instalada");
  {
    ok("0.22.10 > 0.22.9 (numérico, no por texto)", compararVersiones("0.22.10", "0.22.9") === 1 && compararVersiones("0.22.9", "0.22.10") === -1 && compararVersiones("0.22.2", "0.22.2") === 0 && compararVersiones("1.0.0", "0.99.99") === 1 && compararVersiones("basura", "0.1.0") === 0);
    eq("el nombre de carpeta se separa en id y versión (con sufijo de plataforma)", [nombreCarpetaExtension("pradera.pradera-0.22.1"), nombreCarpetaExtension("pradera.pradera-0.22.1-win32-x64"), nombreCarpetaExtension(".obsolete")], [{ id: "pradera.pradera", version: "0.22.1" }, { id: "pradera.pradera", version: "0.22.1" }, null]);
    const dirs = ["pradera.pradera-0.20.0", "pradera.pradera-0.22.1", "pradera.pradera-0.22.10", "pradera.pradera-0.22.9", "otra.extension-9.9.9", "pradera.pradera-extra-5.0.0", "extensions.json", ".obsolete"];
    eq("de las carpetas hermanas toma la mayor versión del MISMO id; los prefijos distintos se ignoran", mayorInstalada(dirs, "pradera.pradera"), "0.22.10");
    eq("hay una más nueva en disco → se avisa", await versionNuevaInstalada("C:/ext/pradera.pradera-0.22.1", "0.22.1", async () => dirs), "0.22.10");
    eq("la en ejecución ya es la mayor → no hay aviso", await versionNuevaInstalada("C:/ext/pradera.pradera-0.22.10", "0.22.10", async () => dirs), undefined);
    eq("carpeta ilegible → no rompe nada", await versionNuevaInstalada("C:/ext/pradera.pradera-0.22.1", "0.22.1", async () => { throw new Error("EACCES"); }), undefined);
    eq("una carpeta de desarrollo sin versión en el nombre → no rompe nada", await versionNuevaInstalada("/home/dev/proyectos/pradera", "0.22.2", async () => dirs), undefined);
  }

  // ================================================================ conversación vieja con contrato nuevo
  console.log("0.22.2 · conversaciones viejas: nota de capacidades nuevas");
  {
    const caps = capacidadesActuales();
    ok("el contrato de hoy lista bloques y tarjetas (browser, explorar, pedir incluidos)", ["bloque:pedir", "bloque:explorar", "bloque:sesion", "tarjeta:browser", "tarjeta:ai", "tarjeta:web"].every(c => caps.includes(c)), caps.join(","));
    const nota = notaCapacidadesNuevas(null);
    ok("sin lista guardada (conversación anterior) → la nota nombra navegador, explorar y formulario y dice que lo anterior ya no aplica", /browser/.test(nota) && /explorar/.test(nota) && /formulario de datos/.test(nota) && /ya no aplica/.test(nota), nota);
    eq("una conversación con todas las capacidades de hoy → sin nota", notaCapacidadesNuevas(caps), "");
    ok("una guardada con el contrato viejo (sin browser/explorar/pedir) → nota; las suposiciones excluyen lo de la 0.22", /browser/.test(notaCapacidadesNuevas(capacidadesSupuestas(caps))) && !capacidadesSupuestas(caps).includes("bloque:pedir"));
    const f = path.join(dir, "notas.sqlite"); const d = await AgentDb.open(f, path.join(root, "dist")); d.saveDelayMs = 20;
    const vieja = d.newConversation("vieja");                                                       // sin meta: anterior a la 0.22.2
    const nueva = d.newConversation("nueva", { version: "0.22.2", caps });
    const prompts: string[] = [];
    const t = new Turnos({ db: d, store: { todosLosSecretos: async () => [], guardarDatos: async () => ({ paraIA: "" }), globals: {} } as never, conns: { run: async (_c: string, _p: string, o: { system?: string }) => { prompts.push(o.system ?? ""); return "listo"; } } as never, contrato: async () => "CONTRATO", post: () => {}, perfilesBase: dir, permitirExplorar: async () => false, version: "0.22.2" }, vieja);
    await t.enviar("hola", "claude", []);
    ok("el primer turno de una conversación vieja lleva la nota", /## AVISO DE VERSIÓN/.test(prompts[0]) && /ya no aplica/.test(prompts[0]));
    await t.enviar("otra vez", "claude", []);
    ok("el segundo turno ya no (se pone al día una sola vez)", !/AVISO DE VERSIÓN/.test(prompts[1]) && JSON.stringify(d.convMeta(vieja)?.caps) === JSON.stringify(caps));
    t.conv = nueva; await t.enviar("hola", "claude", []);
    ok("una conversación nueva no lleva la nota", !/AVISO DE VERSIÓN/.test(prompts[2]));
    await d.dispose();
    const d2 = await AgentDb.open(f, path.join(root, "dist"));
    ok("la versión y las capacidades de cada conversación se guardan en la base", d2.convMeta(nueva)?.version === "0.22.2" && d2.convMeta(nueva)?.caps.length === caps.length && d2.convMeta(vieja)?.version === "0.22.2");
    await d2.dispose();
  }

  // ================================================================ modelo débil
  console.log("0.22.2 · sugerencia de modelo mayor");
  {
    eq("modelos chicos por nombre", ["claude-haiku-4-5", "gpt-4o-mini", "gpt-5-nano", "gemini-flash", "mistral-small", "model-lite"].map(m => esModeloChico(m)), [true, true, true, true, true, true]);
    eq("modelos grandes, vacío y nulo no", [esModeloChico("claude-opus-4"), esModeloChico("sonnet"), esModeloChico(""), esModeloChico(undefined)], [false, false, false, false]);
    eq("la lista vive en un solo lugar", MODELOS_CHICOS, ["haiku", "mini", "nano", "flash", "small", "lite"]);
    const html = chatHtml({ nonce: "n", cspSource: "c", pedirUri: "p.js", cargaUri: "q.js", version: "0.22.2" });
    ok("el chat recibe esa lista y el texto de la sugerencia (solo sugiere: no bloquea)", html.includes(JSON.stringify(MODELOS_CHICOS)) && html.includes(JSON.stringify(SUGERENCIA_MODELO)) && /id="weak"/.test(html) && /Para armar flujos con navegador conviene un modelo mayor/.test(SUGERENCIA_MODELO));
  }

  // ================================================================ el JS del chat se puede leer y el HTML trae lo pedido
  console.log("0.22.2 · HTML del chat");
  const nonce = "abc123", html = chatHtml({ nonce, cspSource: "csp", pedirUri: "PEDIR.js", cargaUri: "LIB.js", version: "0.22.2" });
  {
    const scripts = [...html.matchAll(/<script nonce="abc123">([\s\S]*?)<\/script>/g)].map(m => m[1]);
    let sintaxis = "";
    try { for (const sc of scripts) new vm.Script(sc); } catch (e) { sintaxis = String((e as Error).message); }
    ok("el script embebido del chat tiene sintaxis válida", scripts.length === 1 && !sintaxis, sintaxis);
    ok("la cabecera muestra la versión y hay franja de versión nueva, línea de estado y botón Recargar", /id="ver"/.test(html) && /id="vnew"/.test(html) && /id="opline"/.test(html) && /id="bReload"/.test(html) && /Recargar ahora/.test(html));
    ok("todos los botones del encargo pasan por `run` (Nueva, eliminar, abrir, Memoria, Conversaciones, enviar, Ver contrato, guardar formulario)", ["'newConv'", "'del:'", "'open:'", "'mem'", "'convs'", "'send'", "'contract'", "'pedir:'"].every(k => html.includes("run(" + k) || html.includes("const snap=convs.slice(), op=" + k) || html.includes("run(op,")));
  }

  // ================================================================ el chat en un navegador real (si hay Chrome o Edge)
  const exe = findBrowser();
  if (!exe) { console.log("  omitidas  chat en el navegador: no hay Chrome ni Edge en este equipo"); return; }
  const dp = path.join(root, "dist", "pedirDatos.js"), dl = path.join(root, "dist", "chatLib.js");
  if (!fsSync.existsSync(dp) || !fsSync.existsSync(dl)) { console.log("  omitidas  chat en el navegador: faltan dist/pedirDatos.js o dist/chatLib.js (npm run build)"); return; }
  console.log("0.22.2 · chat en el navegador");
  const live: { browser?: Awaited<ReturnType<typeof launchBrowser>>; profile?: string } = {};
  try {
    const br = await launchBrowser(exe, live, () => false, 60_000, "probar el chat", true);
    const page = await br.newPage(); const errores: string[] = []; page.on("pageerror", e => errores.push(String((e as Error).message)));
    const stub = `<script nonce="${nonce}">window.__posted=[];window.__host=true;window.acquireVsCodeApi=()=>({postMessage:m=>{window.__posted.push(m);if(m.type==='ping'&&window.__host)setTimeout(()=>window.dispatchEvent(new MessageEvent('message',{data:{type:'pong',v:'0.22.2'}})),5);}});</script>`;
    const pagina = html.replace(/<script nonce="abc123" src="PEDIR\.js"><\/script>/, () => stub + `<script nonce="${nonce}">${fsSync.readFileSync(dp, "utf8")}</script>`).replace(/<script nonce="abc123" src="LIB\.js"><\/script>/, () => `<script nonce="${nonce}">${fsSync.readFileSync(dl, "utf8")}</script>`);
    await page.setViewport({ width: 900, height: 700 });
    await page.setContent(pagina, { waitUntil: "load" });
    const ev = <T,>(code: string) => page.evaluate(code) as Promise<T>;
    const msg = (m: unknown) => ev(`window.dispatchEvent(new MessageEvent('message',{data:${JSON.stringify(m)}}))`);
    await msg({ type: "init", connections: [{ id: "claude", name: "Claude Code", found: true, model: "claude-haiku-4" }], connection: "claude", servers: [], bots: [], history: [], conversations: [{ id: 1, title: "uno", updatedAt: "2026-11-18T10:00", messages: 3 }], conv: 1, facts: [], skills: [] });
    ok("la sugerencia de modelo mayor aparece con un modelo chico", await ev<boolean>("!document.querySelector('#weak').hidden && /modelo mayor/.test(document.querySelector('#weak').textContent)"));
    await msg({ type: "init", connections: [{ id: "claude", name: "Claude Code", found: true, model: "claude-opus-4" }], connection: "claude", servers: [], bots: [], history: [], conversations: [], conv: 1, facts: [], skills: [] });
    ok("y se va con un modelo mayor", await ev<boolean>("document.querySelector('#weak').hidden"));
    await msg({ type: "version", actual: "0.22.2", nueva: "0.22.10" });
    ok("versión visible y franja «Hay una versión más nueva instalada (0.22.10)» con el botón", await ev<boolean>("document.querySelector('#ver').textContent==='v0.22.2' && !document.querySelector('#vnew').hidden && /0\\.22\\.10/.test(document.querySelector('#vnewTxt').textContent) && document.querySelector('#bReload').textContent==='Recargar ahora'"));
    await msg({ type: "version", actual: "0.22.2" }); ok("sin versión nueva la franja se oculta", await ev<boolean>("document.querySelector('#vnew').hidden"));
    await ev("window.__posted.length=0; document.querySelector('#bNew').click(); document.querySelector('#bNew').click();");
    const st = await ev<{ n: number; dis: boolean; busy: string | null; op: string }>("({ n: window.__posted.filter(m=>m.type==='newConv').length, dis: document.querySelector('#bNew').disabled, busy: document.querySelector('#bNew').getAttribute('aria-busy'), op: (window.__posted.find(m=>m.type==='newConv')||{}).op })");
    ok("«+ Nueva»: un doble clic manda UN pedido; el botón queda deshabilitado con aria-busy", st.n === 1 && st.dis && st.busy === "true" && st.op === "newConv", JSON.stringify(st));
    ok("«+ Nueva» agrega la conversación a la lista al instante (optimista)", await ev<boolean>("(document.querySelector('#bConvs').click(), [...document.querySelectorAll('#sideBody .item')].length === 1 && /Nueva conversación/.test(document.querySelector('#sideBody').textContent))"));
    const t0 = Date.now(); let visible = false, antes = true;
    antes = await ev<boolean>("getComputedStyle(document.querySelector('#bNew .pcarga')).opacity === '0'");
    while (!visible && Date.now() - t0 < 4000) { await sleep(100); visible = await ev<boolean>("(() => { const s = document.querySelector('#bNew .pcarga'); return !!s && getComputedStyle(s).opacity === '1'; })()"); }
    ok(`el indicador giratorio está oculto al principio y se ve pasados los 400 ms (tardó ${Date.now() - t0} ms en el navegador sin cabeza)`, antes && visible);
    await msg({ type: "fin", op: "newConv", ok: true });
    ok("al terminar el botón vuelve a su estado", await ev<boolean>("!document.querySelector('#bNew').disabled && document.querySelector('#bNew').getAttribute('aria-busy')===null && !document.querySelector('#bNew .pcarga')"));
    await ev("document.querySelector('#bContract').click()"); await msg({ type: "fin", op: "contract", ok: false, error: "Sin respuesta en 20 s" });
    ok("si la acción falla, el error queda visible en una línea y el botón vuelve", await ev<boolean>("(() => { const l = document.querySelector('#opline'); return !l.hidden && /Sin respuesta en 20 s/.test(l.textContent) && !document.querySelector('#bContract').disabled; })()"));
    await msg({ type: "conv", conv: 1, conversations: [{ id: 1, title: "uno", updatedAt: "2026-11-18T10:00", messages: 3 }] });
    await ev("window.__posted.length=0; document.querySelector('[data-del]').click()");
    ok("eliminar: la conversación sale de la lista al instante y se pide con su `op`", await ev<boolean>("document.querySelectorAll('#sideBody [data-del]').length===0 && window.__posted.some(m=>m.type==='deleteConv'&&m.op==='del:1')"));
    // 0.37.10 · «Ver contrato»: un solo cuadro, alterna con el mismo botón, se cierra con «×», Escape y clic fuera
    const nCont = () => ev<number>("document.querySelectorAll('#contractBox').length");
    await msg({ type: "contract", text: "CONTRATO UNO" }); await msg({ type: "contract", text: "CONTRATO DOS" });
    ok("el contrato nunca se abre dos veces: el segundo reemplaza al primero", (await nCont()) === 1 && await ev<boolean>("document.querySelector('#contractBox pre').textContent==='CONTRATO DOS'"));
    await ev("window.__posted.length=0; document.querySelector('#bContract').click()");
    ok("un segundo clic en «Ver contrato» lo cierra (y no vuelve a pedirlo)", (await nCont()) === 0 && await ev<boolean>("!window.__posted.some(m=>m.type==='showContract')"));
    await ev("document.querySelector('#bContract').click()"); await msg({ type: "fin", op: "contract", ok: true }); await msg({ type: "contract", text: "TRES" });
    ok("con el cuadro cerrado, el clic lo pide y lo abre", (await nCont()) === 1 && await ev<boolean>("window.__posted.some(m=>m.type==='showContract')"));
    await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
    ok("Escape cierra el contrato", (await nCont()) === 0);
    await msg({ type: "contract", text: "CUATRO" }); await ev("document.querySelector('#contractClose').click()");
    ok("la «×» cierra el contrato", (await nCont()) === 0 && await ev<boolean>("!!document.querySelector('#contractClose')===false"));
    await msg({ type: "contract", text: "CINCO" }); await ev("document.querySelector('#msgs').click()");
    ok("un clic fuera cierra el contrato", (await nCont()) === 0);
    await msg({ type: "contract", text: "SEIS" }); await ev("document.querySelector('#contractBox pre').click()");
    ok("un clic dentro del contrato no lo cierra (se puede seleccionar el texto)", (await nCont()) === 1);
    await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
    await msg({ type: "fin", op: "del:1", ok: false, error: "no se pudo" });
    ok("si eliminar falla, la conversación vuelve a la lista", await ev<boolean>("document.querySelectorAll('#sideBody [data-del]').length===1"));
    // latido: el anfitrión deja de contestar
    await ev("window.__host=false; document.querySelector('#bMem').click()");
    await sleep(LATIDO_MS + 400);
    ok("sin respuesta del anfitrión el panel se cubre con el aviso y los botones quedan deshabilitados", await ev<boolean>("(() => { const m = document.querySelector('#muerto'); return !!m && !m.hidden && /quedó desconectado/.test(m.textContent) && document.querySelector('#bNew').disabled && document.querySelector('#send').disabled && !document.querySelector('#muertoReabrir').disabled; })()"));
    await ev("window.__host=true; window.dispatchEvent(new MessageEvent('message',{data:{type:'pong',v:'0.22.2'}}))");
    ok("si el anfitrión vuelve, el aviso se va y los botones vuelven", await ev<boolean>("document.querySelector('#muerto').hidden && !document.querySelector('#bNew').disabled"));
    await msg({ type: "pong", v: "0.21.0" });
    ok("un anfitrión de OTRA versión también cubre el panel", await ev<boolean>("!document.querySelector('#muerto').hidden"));
    ok("sin errores de JavaScript en la página", errores.length === 0, errores.join(" | "));
  } catch (e) { ok("chat en el navegador: recorrido completo", false, String((e as Error).message ?? e)); }
  finally { if (live.browser) await closeBrowser(live.browser); if (live.profile) await rmProfile(live.profile); }
}

/**
 * 0.23.0 · el chat con las herramientas de Pradera y procesos vivos (src/agent/agenteTurnos.ts): lo que le pide a la conexión, el formulario que ESPERA a la persona,
 * explorar con el mismo permiso por dominio y los bloques de texto como respaldo cuando la conexión no tiene herramientas.
 */
async function chatHerramientasTests(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  console.log("0.23.0 · chat con herramientas de Pradera");
  const dir = path.join(tmp, "chat023"); await fs.mkdir(dir, { recursive: true });
  const SECRETO = ["SECRETO", "chat", "5d2f"].join("-");
  const db = await AgentDb.open(path.join(dir, "h.sqlite"), path.join(root, "dist")); db.saveDelayMs = 20;
  const conv = db.newConversation("c", { version: "0.23.0", caps: capacidadesActuales() });
  const llamadas: Array<{ prompt: string; o: Record<string, unknown> }> = [], contratos: Array<boolean | undefined> = [], posts: Array<Record<string, unknown>> = [];
  let respuesta = "listo", guardados = 0, permitir = true;
  const conns = {
    run: async (_c: string, prompt: string, o: Record<string, unknown>) => { llamadas.push({ prompt, o }); return respuesta; },
    puedeUsarHerramientas: async () => true, admiteVivo: async () => true,
  };
  const t = new Turnos({
    db, store: { todosLosSecretos: async () => [SECRETO], guardarDatos: async () => { guardados++; return { paraIA: "- USUARIO_X: guardado\n- CLAVE_X: guardada" }; }, globals: {} } as never,
    conns: conns as never, contrato: async (_t, _s, h) => { contratos.push(h); return "CONTRATO"; }, post: m => { posts.push(m); }, perfilesBase: dir,
    permitirExplorar: async () => permitir, explorar: async () => ({ urlInicial: "https://x.cl", urlFinal: "https://x.cl", titulo: "x", texto: `texto con ${SECRETO}`, controles: [], red: [], bloqueos: [], notas: [], pideSesion: false } as never),
    mcpExternos: sv => Object.fromEntries(sv.map(n => [n, { command: "x" }])), version: "0.23.0",
  }, conv);
  await t.enviar("hola agente", "claude", ["gh"]);
  const o = llamadas[0].o;
  ok("con una conexión que tiene herramientas el contrato las prefiere (tercer argumento = true)", contratos[0] === true);
  ok("pide el uso «chat», las herramientas de Pradera (con la conversación) y los MCP marcados", o.uso === "chat" && (o.herramientas as { conv: number }).conv === conv && Object.keys(o.mcpExternos as object).join() === "gh");
  ok("pide un proceso vivo por conversación con SOLO el mensaje nuevo (la conversación completa va al proceso nuevo)", (o.vivo as { clave: string; mensaje: string }).clave === `chat:${conv}` && (o.vivo as { mensaje: string }).mensaje === "hola agente" && /# Conversación/.test(llamadas[0].prompt) && typeof (o.vivo as { historial: () => string }).historial === "function");
  ok("avisa el estado del proceso y los avisos de modo al chat (callbacks)", typeof o.onProceso === "function" && typeof o.onAviso === "function");
  (o.onProceso as (e: string) => void)("vivo"); (o.onAviso as (l: string) => void)("Arranque limpio no disponible.");
  ok("el estado «vivo» llega al webview como un mensaje «proceso» y el aviso como una nota", posts.some(m => m.type === "proceso" && m.estado === "vivo") && posts.some(m => m.type === "note" && /Arranque limpio/.test(String(m.text))));

  // el formulario de la herramienta pedir_datos: la llamada ESPERA y la respuesta de la persona vuelve a la herramienta (no se manda otro mensaje al agente)
  const pedido = { motivo: "Conectar", campos: [{ nombre: "USUARIO_X", etiqueta: "Usuario", tipo: "texto", secreto: false, alcance: "global", obligatorio: true }, { nombre: "CLAVE_X", etiqueta: "Clave", tipo: "texto", secreto: true, alcance: "global", obligatorio: true }] } as never;
  let resuelto: { estado: string; resumen?: string } | undefined;
  const espera = t.pedirDatosHerramienta(pedido).then(r => { resuelto = r; });
  const form = [...posts].reverse().find(m => m.type === "message" && (m.msg as { extra?: { pedir?: unknown } }).extra?.pedir)?.msg as { id: number };
  await sleep(30);
  ok("el formulario queda en el chat como siempre (pendiente) y la herramienta sigue esperando", !!form && t.hayEspera(form.id) && resuelto === undefined);
  const antes = llamadas.length, paraIA = await t.guardarFormulario(form.id, { USUARIO_X: "ana", CLAVE_X: SECRETO }, {}, {});
  await espera;
  ok("al guardar, la herramienta recibe lo que la IA puede ver (de un secreto solo «guardada») y los valores fueron al cofre", resuelto?.estado === "guardado" && /CLAVE_X: guardada/.test(resuelto.resumen ?? "") && !JSON.stringify(resuelto).includes(SECRETO) && guardados === 1 && paraIA === resuelto.resumen && !t.hayEspera(form.id));
  ok("responder el formulario de una herramienta NO manda un mensaje nuevo al agente por su cuenta", llamadas.length === antes);
  const espera2 = t.pedirDatosHerramienta(pedido); const form2 = [...posts].reverse().find(m => m.type === "message" && (m.msg as { extra?: { pedir?: unknown } }).extra?.pedir)?.msg as { id: number };
  t.omitirFormulario(form2.id);
  eq("omitir el formulario: la herramienta recibe «omitido»", (await espera2).estado, "omitido");
  const corto = new Turnos({ db, store: { todosLosSecretos: async () => [], guardarDatos: async () => ({ paraIA: "" }), globals: {} } as never, conns: conns as never, contrato: async () => "C", post: () => {}, perfilesBase: dir, permitirExplorar: async () => true }, conv);
  corto.tiempoFormularioMs = 60; const venc = await corto.pedirDatosHerramienta(pedido);
  eq("si la persona no responde en el plazo, el formulario vence como «omitido» y la herramienta no queda colgada", venc.estado, "omitido");

  // explorar por herramienta: mismo permiso por dominio, mismo tapado
  const ex = await t.explorarParaHerramienta({ url: "https://panel.cl/x" });
  ok("explorar_pagina: pasa por el permiso de la persona y el informe sale sin secretos", ex.negado === false && !ex.texto.includes(SECRETO) && /••••/.test(ex.texto));
  permitir = false; const exN = await t.explorarParaHerramienta({ url: "https://panel.cl/y" });
  ok("si la persona no permite el sitio, la herramienta recibe «negado» y no se explora", exN.negado === true && !/texto con/.test(exN.texto));
  ok("un secreto que el agente repita en su respuesta se tapa igual que antes", await (async () => { respuesta = `la clave es ${SECRETO}`; await t.enviar("sigue", "claude", []); const m = db.messages(conv).at(-1)!; return !m.text.includes(SECRETO); })());

  // respaldo: sin herramientas ni proceso vivo todo sigue con bloques de texto
  const sinH = { run: async (_c: string, prompt: string, o: Record<string, unknown>) => { llamadas.push({ prompt, o }); return "Necesito un dato.\n```pedir\n{\"motivo\":\"para conectar\",\"campos\":[{\"nombre\":\"URL_X\",\"etiqueta\":\"Dirección\"}]}\n```"; } };
  const conv2 = db.newConversation("b", { version: "0.23.0", caps: capacidadesActuales() }), contratos2: Array<boolean | undefined> = [];
  const t2 = new Turnos({ db, store: { todosLosSecretos: async () => [], guardarDatos: async () => ({ paraIA: "" }), globals: {} } as never, conns: sinH as never, contrato: async (_t, _s, h) => { contratos2.push(h); return "C"; }, post: () => {}, perfilesBase: dir, permitirExplorar: async () => true }, conv2);
  await t2.enviar("quiero conectar", "claude", []);
  const o2 = llamadas.at(-1)!.o, m2 = db.messages(conv2).at(-1)!;
  ok("conexión sin herramientas ni vivo (API, CLI viejo): contrato sin la sección de herramientas y sin pedir ni herramientas ni proceso vivo", contratos2[0] === false && o2.herramientas === undefined && o2.vivo === undefined && o2.uso === "chat");
  ok("…y el bloque ```pedir sigue funcionando (formulario pendiente en el chat)", !!(m2.extra as { pedir?: { estado: string } } | undefined)?.pedir && (m2.extra as { pedir: { estado: string } }).pedir.estado === "pendiente");
  await db.dispose();
}
