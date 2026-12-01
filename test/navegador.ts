/**
 * Pruebas del lote 0.22.0 «Navegador, variables globales y formulario del agente» (test/navegador.ts).
 * Todo contra páginas locales de mentira (nada sale a internet) y, donde hace falta un navegador, el Chrome o Edge instalado sin cabeza:
 *  parte 1 · bloque ```pedir y variables (globales, de bot, pendientes), secretos fuera de prompts/conversación/memoria/registros/historial
 *  parte 2 · secreto atado a un sitio · {{global.X}} · exportar/importar
 *  parte 3 · tarjeta Navegador (leer, datos_de_red, perfil con sesión, dominios, descargas, tope), iniciar_sesion y confirmación única
 *  parte 4 · explorar (permiso, informe sin secretos, solo lectura) · modo Objetivo · plantilla de fábrica
 */
import * as fs from "node:fs/promises";
import * as fsSync from "node:fs";
import * as http from "node:http";
import * as path from "node:path";
import * as os from "node:os";
import { parseReply, validateFlow, buildContract, MODULE_CATALOG } from "../src/agent/contract";
import { Store } from "../src/store";
import { FlowRunner } from "../src/runner/engine";
import { AgentDb } from "../src/db";
import { Turnos, taparSecretos } from "../src/agent/agenteTurnos";
import { validarPedir, hostCalza, normalizarSitio, globalesUsadas } from "../src/variablesGlobales";
import { runBrowser, explorar, abrirParaSesion, dirPerfil, validarBrowser, permitido, selectores, pasosEscriben, pasosActuan, formaJson } from "../src/runner/navegador";
import { lanzarConPerfil } from "../src/runner/social";
import { findBrowser, closeBrowser } from "../src/runner/video";
import { tarjetaSale, cumplirObjetivo, metaNueva } from "../src/agent/objetivo";
import { runVar } from "../src/runner/almacen";
import { CARDS } from "../src/catalog";
import { shown, Uri } from "./vscode-stub";
import type { Bot, FlowTemplate, Goal, Step } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const CLAVE = ["Pr4d3ra", "CLAVE", "88123"].join("-");            // armados por partes: el barrido de secretos no debe verlos como valores escritos
const CLAVE2 = ["Otra", "Clave", "55921"].join("-");
const PEGADA = ["Hunter2", "zeta", "9931"].join("-");
const TOKEN_REMOTO = "TK-" + "a1b2c3d4".repeat(6);
const SID_REMOTO = "sid-" + "9f8e7d6c".repeat(4);
const HEADER_REMOTO = "HEADER-SECRETO-777";
const rejects = async (p: Promise<unknown>) => p.then(() => "", e => String((e as Error).message));
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/** Una ExtensionContext de mentira: estado global y cofre en memoria. */
function falsoCtx(dir: string) {
  const gs = new Map<string, unknown>(), sec = new Map<string, string>();
  const ctx = {
    globalState: { get: (k: string, d?: unknown) => (gs.has(k) ? structuredClone(gs.get(k)) : d), update: async (k: string, v: unknown) => { if (v === undefined) gs.delete(k); else gs.set(k, structuredClone(v)); } },
    secrets: { get: async (k: string) => sec.get(k), store: async (k: string, v: string) => { sec.set(k, v); }, delete: async (k: string) => { sec.delete(k); } },
    globalStorageUri: { fsPath: dir }, extensionUri: { fsPath: dir }, extensionPath: dir,
  };
  return { ctx, gs, sec, todoGuardado: () => JSON.stringify([...gs.entries()]) };
}
const pedido = (campos: Array<Record<string, unknown>>, motivo = "Para revisar el panel") => ({ motivo, campos });
const bloque = (lang: string, o: unknown) => "```" + lang + "\n" + JSON.stringify(o) + "\n```";

export async function navegadorTests(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  const dir = path.join(tmp, "navegador"); await fs.mkdir(dir, { recursive: true });
  const storage = path.join(dir, "g3");                              // almacenamiento de Pradera de las pruebas del motor y del navegador (los perfiles viven aquí)
  console.log("0.22 · formulario de datos: bloque pedir, validación y contrato");

  // ================================================================ 1. bloque ```pedir
  const buenos = [
    { nombre: "MI_APP_URL", etiqueta: "Dirección del panel", tipo: "url", secreto: false, alcance: "global", ejemplo: "https://x.cl/panel" },
    { nombre: "MI_APP_USUARIO", etiqueta: "Usuario", tipo: "texto", secreto: false, alcance: "global" },
    { nombre: "MI_APP_PASS", etiqueta: "Contraseña", tipo: "texto", secreto: true, alcance: "global", sitio: "https://example.com/ingreso" },
  ];
  const r1 = parseReply("Necesito unos datos.\n" + bloque("pedir", pedido(buenos)));
  ok("pedir válido: 3 campos, secreto marcado y sitio normalizado a dominio", r1.pedir?.campos.length === 3 && r1.pedir.campos[2].secreto === true && r1.pedir.campos[2].sitio === "example.com" && !r1.pedirError, JSON.stringify(r1));
  eq("pedir: valores por defecto (tipo texto, alcance global, obligatorio)", (() => { const v = validarPedir({ motivo: "x", campos: [{ nombre: "AB" }] }); return v.ok ? [v.pedido.campos[0].tipo, v.pedido.campos[0].alcance, v.pedido.campos[0].obligatorio] : v; })(), ["texto", "global", true]);
  ok("pedir: la prosa no se lleva el bloque", r1.prose === "Necesito unos datos.");
  const malos: Array<[string, unknown, RegExp]> = [
    ["nombre en minúsculas", pedido([{ nombre: "miapp_url" }]), /nombre «miapp_url».*MAYÚSCULAS/],
    ["nombre con espacio", pedido([{ nombre: "MI CLAVE" }]), /MAYÚSCULAS/],
    ["nombre de una letra", pedido([{ nombre: "A" }]), /no sirve/],
    ["más de 12 campos", pedido(Array.from({ length: 13 }, (_, i) => ({ nombre: "CAMPO_" + i }))), /máximo 12 campos/],
    ["sin campos", pedido([]), /necesita una lista/],
    ["campo repetido", pedido([{ nombre: "AA" }, { nombre: "AA" }]), /repetido/],
    ["tipo desconocido", pedido([{ nombre: "AA", tipo: "fecha" }]), /tipo «fecha»/],
    ["alcance desconocido", pedido([{ nombre: "AA", alcance: "mundo" }]), /alcance «mundo»/],
    ["lista sin opciones", pedido([{ nombre: "AA", tipo: "lista" }]), /necesita «opciones»/],
    ["secreto de tipo si_no", pedido([{ nombre: "AA", tipo: "si_no", secreto: true }]), /no puede ser secreto/],
    ["sitio que no es dominio", pedido([{ nombre: "AA", sitio: "no es un dominio" }]), /no es un dominio válido/],
  ];
  for (const [n, p, re] of malos) { const r = parseReply(bloque("pedir", p)); ok(`pedir inválido (${n}): se rechaza y dice por qué`, !r.pedir && re.test(r.pedirError ?? ""), r.pedirError); }
  ok("pedir inválido: JSON roto", /no es JSON válido/.test(parseReply("```pedir\n{no\n```").pedirError ?? ""));
  const ex = parseReply(bloque("explorar", { url: "https://example.com/panel#chats_soporte", perfil: "miapp", mirar: ["texto", "red", "nada"], ancla: "#chats_soporte" }));
  ok("explorar: url, perfil, mirar filtrado y ancla", ex.explorar?.url.includes("example.com") && ex.explorar.perfil === "miapp" && ex.explorar.mirar?.join() === "texto,red" && ex.explorar.ancla === "#chats_soporte", JSON.stringify(ex));
  ok("explorar: solo http(s) y el perfil es un nombre, no una ruta", /http/.test(parseReply(bloque("explorar", { url: "file:///etc/x" })).pedirError ?? "") && /perfil es un nombre/.test(parseReply(bloque("explorar", { url: "https://a.cl", perfil: "../../x" })).pedirError ?? ""));
  ok("sesion: botón «Abrir para iniciar sesión»", parseReply(bloque("sesion", { url: "https://example.com/ingreso", perfil: "miapp" })).sesion?.perfil === "miapp");

  const contrato = buildContract({ mcpLines: [], skills: [], facts: [], context: {}, templates: [], bots: [], variables: [
    { nombre: "MI_APP_URL", alcance: "global", secreto: false, valor: "https://panel.example.com/#chats" },
    { nombre: "MI_APP_PASS", alcance: "global", secreto: true, sitio: "example.com" },
  ] });
  ok("contrato: enseña el bloque pedir y prohíbe pedir contraseñas por el chat", /```pedir/.test(contrato) && /NUNCA pidas ni aceptes contraseñas, tokens o claves por el texto del chat/.test(contrato) && /explorar/.test(contrato) && /```sesion/.test(contrato));
  ok("contrato: de un dato no secreto la IA ve el valor; de un secreto solo que existe", contrato.includes("https://panel.example.com/#chats") && /MI_APP_PASS · global: \{\{global\.MI_APP_PASS\}\} · SECRETA \(guardada; no verás su valor\) · atada a example\.com/.test(contrato));
  ok("contrato: documenta la tarjeta browser, datos_de_red e iniciar_sesion con clave de variable secreta", /- browser  NAVEGADOR/.test(MODULE_CATALOG) && /datos_de_red/.test(MODULE_CATALOG) && /EXACTAMENTE una referencia a una variable SECRETA/.test(MODULE_CATALOG) && /\{\{global\.NOMBRE\}\}/.test(MODULE_CATALOG));

  // ================================================================ 2. guardar: global, de bot, pendientes; secretos
  console.log("0.22 · variables globales y de bot; el secreto vive solo en el cofre");
  const F = falsoCtx(path.join(dir, "g1")); const store = new Store(F.ctx as never); await store.migrarPraderas();
  const campos = parseReply(bloque("pedir", pedido(buenos))).pedir!;
  const g1 = await store.guardarDatos(campos, { MI_APP_URL: " https://panel.example.com/#chats_soporte ", MI_APP_USUARIO: "admin@example.com", MI_APP_PASS: CLAVE }, {});
  const lista = store.globals.list();
  ok("global no secreta: el valor queda en el estado global", lista.find(v => v.nombre === "MI_APP_URL")?.valor === "https://panel.example.com/#chats_soporte" && lista.find(v => v.nombre === "MI_APP_USUARIO")?.valor === "admin@example.com");
  ok("global secreta: el valor está en el cofre (SecretStorage) y NO en el estado global", F.sec.get("pradera:global:MI_APP_PASS") === CLAVE && !F.todoGuardado().includes(CLAVE) && lista.find(v => v.nombre === "MI_APP_PASS")?.valor === undefined && lista.find(v => v.nombre === "MI_APP_PASS")?.sitio === "example.com");
  ok("lo que se le cuenta a la IA: el valor de lo no secreto y «guardada» de la clave, nunca su valor", g1.paraIA.includes("https://panel.example.com/#chats_soporte") && /MI_APP_PASS.*SECRETA, guardada/.test(g1.paraIA) && !g1.paraIA.includes(CLAVE), g1.paraIA);
  ok("variablesParaIA: sin el valor de la secreta", !JSON.stringify(store.variablesParaIA()).includes(CLAVE) && store.variablesParaIA().some(v => v.nombre === "MI_APP_URL" && v.valor));
  ok("validación: obligatorio, número, url y lista", /Falta «Contraseña»/.test(await rejects(store.guardarDatos(campos, { MI_APP_URL: "https://a.cl", MI_APP_USUARIO: "x" }, {}))) && /dirección que empiece con http/.test(await rejects(store.guardarDatos(campos, { MI_APP_URL: "example.com", MI_APP_USUARIO: "x", MI_APP_PASS: "y" }, {}))) && /debe ser un número/.test(await rejects(store.guardarDatos(parseReply(bloque("pedir", pedido([{ nombre: "PUERTO", tipo: "numero" }]))).pedir!, { PUERTO: "abc" }, {}))) && /elige una de las opciones/.test(await rejects(store.guardarDatos(parseReply(bloque("pedir", pedido([{ nombre: "MODO", tipo: "lista", opciones: ["a", "b"] }]))).pedir!, { MODO: "z" }, {}))));
  // de bot: va a las entradas del bot (vars), con su marca de secreta y su sitio
  const bot1 = await store.addBot({ kind: "robot" });
  const pedBot = parseReply(bloque("pedir", pedido([{ nombre: "SOPORTE_URL", alcance: "bot" }, { nombre: "SOPORTE_PASS", alcance: "bot", secreto: true, sitio: "soporte.cl" }]))).pedir!;
  await store.guardarDatos(pedBot, { SOPORTE_URL: "https://soporte.cl", SOPORTE_PASS: CLAVE2 }, {}, { botId: bot1.id });
  const b1 = store.bot(bot1.id)!;
  ok("alcance bot: entrada del bot (null = secreto), valor en el cofre del bot, sitio atado", b1.vars.SOPORTE_URL === "https://soporte.cl" && b1.vars.SOPORTE_PASS === null && F.sec.get(store.secretKey(bot1.id, "SOPORTE_PASS")) === CLAVE2 && b1.sitios?.SOPORTE_PASS === "soporte.cl" && !F.todoGuardado().includes(CLAVE2), JSON.stringify(b1.vars));
  // pendientes: la plantilla aún no existe
  const pend = parseReply(bloque("pedir", pedido([{ nombre: "PEND_BOT", alcance: "bot" }, { nombre: "PEND_PLANTILLA", alcance: "plantilla", secreto: true, sitio: "x.cl" }]))).pedir!;
  const gp = await store.guardarDatos(pend, { PEND_BOT: "v-bot", PEND_PLANTILLA: CLAVE }, {});
  ok("sin bot todavía: quedan pendientes (los secretos en el cofre, no en el estado)", store.globals.pendientes.length === 2 && !F.todoGuardado().includes(CLAVE) && gp.guardados.every(x => x.alcance !== "global"));
  const bot2 = await store.addBot({ kind: "robot" }), bot3 = await store.addBot({ kind: "robot" });
  const ap = await store.aplicarPendientes(bot2.id, "mi-plantilla");
  ok("al asignar la plantilla: se aplican al bot; el de «bot» se consume y el de «plantilla» queda para otros bots de la misma plantilla", ap.sort().join() === "PEND_BOT,PEND_PLANTILLA" && store.bot(bot2.id)!.vars.PEND_BOT === "v-bot" && store.bot(bot2.id)!.vars.PEND_PLANTILLA === null && store.globals.pendientes.map(p => p.nombre).join() === "PEND_PLANTILLA" && F.sec.get(store.secretKey(bot2.id, "PEND_PLANTILLA")) === CLAVE);
  ok("otro bot con la MISMA plantilla recibe el de plantilla; con otra plantilla, no", (await store.aplicarPendientes(bot3.id, "mi-plantilla")).join() === "PEND_PLANTILLA" && (await store.aplicarPendientes((await store.addBot({ kind: "robot" })).id, "otra")).length === 0);
  ok("Tools y MCP → Variables: qué plantillas usan cada global",(await (async () => { await store.upsertTemplate({ schema: "pradera.flow/1", id: "usa-url", name: "Usa URL", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "s", kind: "http", title: "h", url: "{{global.MI_APP_URL}}" } as Step] }); return store.plantillasQueUsan("MI_APP_URL"); })()).join() === "Usa URL");

  // ================================================================ 3. Turnos con IA falsa: nada de secretos en prompts, conversación, memoria ni disco
  console.log("0.22 · el agente: prompts, conversación guardada y memoria sin secretos (IA falsa)");
  const dbFile = path.join(dir, "agente.sqlite");
  const db = await AgentDb.open(dbFile, path.join(root, "node_modules", "sql.js", "dist"));
  const FT = falsoCtx(path.join(dir, "g2")); const tstore = new Store(FT.ctx as never); await tstore.migrarPraderas();
  const prompts: string[] = [], guion: string[] = [], posts: Array<Record<string, unknown>> = [], permisos: Array<{ host: string; perfil: string }> = [];
  let permiso = true;
  const ia = { run: async (_id: string, prompt: string, o: { system?: string }) => { prompts.push((o.system ?? "") + "\n----\n" + prompt); const r = guion.shift(); if (r === undefined) throw new Error("IA falsa sin respuestas"); return r; }, get: () => ({ name: "IA falsa" }) };
  const conv = db.newConversation();
  const turnos = new Turnos({
    db, store: tstore, conns: ia, post: m => posts.push(m), perfilesBase: storage,
    contrato: async (t, sv) => buildContract({ mcpLines: sv, skills: [], facts: db.facts().map(f => f.text), context: {}, templates: [], bots: [], variables: tstore.variablesParaIA() }),
    permitirExplorar: async i => { permisos.push({ host: i.host, perfil: i.perfil }); return permiso; },
  }, conv);
  guion.push("Para mirar el soporte necesito tu panel.\n" + bloque("pedir", pedido(buenos, "Revisar si hay mensajes de soporte")) + "\n" + bloque("memory", "usa el panel de MiApp"));
  await turnos.enviar("genérame un bot nuevo que me diga si tengo mensajes de soporte en MiApp como administrador", "ia", []);
  const msgAgente = db.messages(conv).find(m => m.role === "agent")!;
  const exAg = msgAgente.extra as { pedir?: { estado: string } } | undefined;
  ok("el agente pidió el formulario (no preguntó en prosa) y queda pendiente en la conversación", exAg?.pedir?.estado === "pendiente" && posts.some(p => p.type === "message"), JSON.stringify(msgAgente));
  const paraIA = await turnos.guardarFormulario(msgAgente.id!, { MI_APP_URL: "https://panel.example.com/#chats_soporte", MI_APP_USUARIO: "admin@example.com", MI_APP_PASS: CLAVE }, {}, { MI_APP_PASS: "example.com" });
  ok("guardar el formulario: global creada, secreto en el cofre, el mensaje queda «guardado» sin valores de secretos", tstore.globals.has("MI_APP_PASS") && FT.sec.get("pradera:global:MI_APP_PASS") === CLAVE && (db.message(msgAgente.id!)?.extra as { pedir: { estado: string; resumen: string } }).pedir.estado === "guardado" && !JSON.stringify(db.message(msgAgente.id!)).includes(CLAVE) && !paraIA.includes(CLAVE));
  ok("un formulario ya respondido no se reenvía", /ya se respondió/.test(await rejects(turnos.guardarFormulario(msgAgente.id!, {}, {}, {}))));
  guion.push("Listo: armo el bot con {{global.MI_APP_URL}}.");
  await turnos.enviar(`Guardé los datos que pediste:\n${paraIA}\nSigue con el pedido.`, "ia", []);
  ok("al seguir, la IA ve la dirección y el usuario (no secretos) y de la clave solo «guardada»", prompts.at(-1)!.includes("https://panel.example.com/#chats_soporte") && /MI_APP_PASS.*SECRETA/.test(prompts.at(-1)!) && /guardada/.test(prompts.at(-1)!));
  // si la persona pega algo con forma de clave en el chat de texto: se tapa y el agente ofrece el formulario
  guion.push("Esa clave no puede viajar por aquí: usa el formulario.\n" + bloque("pedir", pedido([{ nombre: "OTRA_PASS", secreto: true }])));
  await turnos.enviar(`mi clave es: ${PEGADA} entra con eso`, "ia", []);
  ok("clave pegada en el chat: se tapa en lo guardado y en lo que recibe la IA, y el agente recibe el aviso de ofrecer el formulario", !prompts.at(-1)!.includes(PEGADA) && /AVISO[\s\S]*pegó en el chat algo con forma de contraseña/.test(prompts.at(-1)!) && !JSON.stringify(db.messages(conv)).includes(PEGADA) && posts.some(p => p.type === "note" && /Pegaste algo con forma de contraseña/.test(String(p.text))));
  guion.push("Ok.");
  await turnos.enviar(`también sirve ${CLAVE} directo`, "ia", []);
  ok("un secreto que Pradera ya conoce y se pega tal cual también se tapa", !prompts.at(-1)!.includes(CLAVE) && db.messages(conv).some(m => m.text.includes("••••")));
  // la IA repite un secreto conocido
  guion.push(`Entro con ${CLAVE} al panel.\n` + bloque("memory", `la clave es ${CLAVE}`));
  await turnos.enviar("sigue", "ia", []);
  ok("si la IA repitiera un secreto conocido, no queda en la conversación ni en su memoria", !JSON.stringify(db.messages(conv)).includes(CLAVE) && !JSON.stringify(db.facts()).includes(CLAVE));
  ok("NINGÚN prompt (sistema + conversación) enviado a la IA contiene la clave ni la que se pegó", prompts.every(p => !p.includes(CLAVE) && !p.includes(PEGADA)), prompts.findIndex(p => p.includes(CLAVE)) + "");
  await db.flush();
  const dbBytes = await fs.readFile(dbFile);
  ok("lo persistido en disco (SQLite de la conversación y memoria) no contiene ningún valor secreto", !dbBytes.includes(Buffer.from(CLAVE)) && !dbBytes.includes(Buffer.from(PEGADA)));
  ok("y el estado global del IDE tampoco (solo el cofre los tiene)", !FT.todoGuardado().includes(CLAVE) && FT.sec.get("pradera:global:MI_APP_PASS") === CLAVE);
  ok("normalizarSitio: dominio puro (sin protocolo, puerto ni ruta)", normalizarSitio("https://App.Example.com:8443/x?y=1") === "app.example.com" && normalizarSitio("*.example.com") === "example.com" && normalizarSitio("no es dominio") === "" && normalizarSitio("example.com.") === "example.com");
  ok("taparSecretos: patrones de contraseña/token y formas conocidas",taparSecretos("la pass déjala como variable", []).texto === "la pass déjala como variable" && /password: ••••/.test(taparSecretos("password: abcd1234", []).texto) && taparSecretos("ghp_abcdefghijklmnopqrstuvwx1234", []).pegoClave);

  // ================================================================ 4. secreto atado a un sitio, {{global.X}}, exportar/importar (motor real)
  console.log("0.22 · motor: {{global.X}}, secreto atado a un sitio, redacción y exportación");
  const seen: Array<{ url: string; auth?: string; user?: string }> = [];
  const eco = http.createServer((req, res) => { if ((req.url ?? "").startsWith("/falla")) { res.writeHead(500); res.end("token recibido: " + String(req.headers.authorization ?? "")); return; } seen.push({ url: req.url ?? "", auth: String(req.headers.authorization ?? ""), user: String(req.headers["x-user"] ?? "") }); res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ visto: req.headers.authorization ?? null })); });
  await new Promise<void>(r => eco.listen(0, "127.0.0.1", r));
  const ecoBase = `http://127.0.0.1:${(eco.address() as { port: number }).port}`;
  const registro: string[] = [];
  const salida = { appendLine: (l: string) => { registro.push(l); }, append: () => {}, show: () => {} } as never;
  const mundo = async (steps: Array<Record<string, unknown>>, o: { tplExtra?: Partial<FlowTemplate>; vars?: FlowTemplate["vars"]; botVars?: Bot["vars"]; globals?: Array<[string, { valor: string; secreto: boolean; sitio?: string }]>; id?: string; confirmar?: (i: { sitio: string }) => boolean; navegador?: boolean; store?: Store } = {}) => {
    const C = falsoCtx(storage); const st = o.store ?? new Store(C.ctx as never); if (!o.store) await st.migrarPraderas();
    for (const [n, d] of o.globals ?? []) await st.globals.set(n, d);
    const tpl: FlowTemplate = { schema: "pradera.flow/1", id: o.id ?? "plantilla-n", name: "Plantilla N", version: 1, ...(o.vars ? { vars: o.vars } : {}), ...(o.tplExtra ?? {}), steps: [{ id: "t", kind: "trigger", title: "A mano", trigger: "manual" }, ...steps] as Step[] };
    await st.upsertTemplate(tpl);
    const bot = await st.addBot({ kind: "robot", template: { id: tpl.id, version: 1 }, vars: o.botVars ?? {} });
    const pregunto: string[] = [];
    const runner = new FlowRunner(st as never, { run: async () => "[]" } as never, salida, storage, undefined, undefined, { autoPoll: false, navegador: { forzarOculto: true }, confirmarIngreso: async i => { pregunto.push(i.sitio); return o.confirmar ? o.confirmar(i) : true; } });
    return { C, st, tpl, bot, pregunto, runner, run: async (type = "manual") => { await runner.run(bot.id, { type: type as never }); return (await st.runs(bot.id))[0]; } };
  };
  const GET = (extra: Record<string, unknown> = {}) => ({ id: "h", kind: "http", title: "Llamar", url: `${ecoBase}/x`, saveAs: "r", ...extra });
  {
    const m = await mundo([GET({ url: "{{global.PANEL}}/api", headers: { "x-user": "{{global.USUARIO}}", authorization: "Bearer {{global.TOKEN}}" } })], { globals: [["PANEL", { valor: ecoBase, secreto: false }], ["USUARIO", { valor: "admin", secreto: false }], ["TOKEN", { valor: CLAVE, secreto: true, sitio: "127.0.0.1" }]] });
    const r = await m.run();
    ok("{{global.X}} interpola en cualquier campo (dirección, cabecera) y la secreta llega a su sitio", r.ok && seen.at(-1)?.url === "/api" && seen.at(-1)?.user === "admin" && seen.at(-1)?.auth === `Bearer ${CLAVE}`, JSON.stringify(r) + JSON.stringify(seen));
    ok("el secreto no queda en el historial de ejecuciones ni en la salida de la tarjeta (ni siquiera cuando el servidor lo devuelve)", !JSON.stringify(r).includes(CLAVE) && JSON.stringify(r).includes("••••"), JSON.stringify(r).slice(0, 400));
    ok("las globales secretas no salen de secretsFor (para taparlas hacia la IA)", (await m.runner.secretsFor(m.bot.id)).includes(CLAVE));
  }
  {
    shown.length = 0; registro.length = 0;
    const m = await mundo([GET({ url: `${ecoBase}/falla`, headers: { authorization: "Bearer {{global.TOKEN}}" } })], { globals: [["TOKEN", { valor: CLAVE, secreto: true, sitio: "127.0.0.1" }]] });
    const r = await m.run();
    ok("un error del servidor que devuelve la clave: ni el historial, ni el registro del IDE, ni el aviso en pantalla la llevan", !r.ok && /HTTP 500/.test(r.error ?? "") && !JSON.stringify(r).includes(CLAVE) && !registro.join(" / ").includes(CLAVE) && !shown.join(" / ").includes(CLAVE) && registro.join("").includes("••••"), `${r.error} | ${registro.join(" / ")} | ${shown.join(" / ")}`);
  }
  {
    const m = await mundo([GET({ url: "{{global.NO_EXISTE_NUNCA}}/api" })]);
    const r = await m.run();
    ok("una global inexistente: falla ANTES de correr y dice el nombre exacto", !r.ok && /«NO_EXISTE_NUNCA»/.test(r.error ?? "") && /Tools y MCP → Variables/.test(r.error ?? ""), r.error);
  }
  {
    // atada a un sitio: a su dominio sí; a otro dominio, a uno parecido y desde una tarjeta que no es de red, no
    const n0 = seen.length;
    const mk = (url: string, kind = "http", extra: Record<string, unknown> = {}) => mundo([kind === "http" ? GET({ url, headers: { authorization: "Bearer {{global.TOKEN}}" }, ...extra }) : { id: "x", kind, title: "Otra", ...extra }], { globals: [["TOKEN", { valor: CLAVE, secreto: true, sitio: "127.0.0.1" }]] });
    const aDominio = await (await mk(`${ecoBase}/ok`)).run();
    ok("se entrega a la tarjeta http cuyo destino es su dominio", aDominio.ok && seen.length === n0 + 1 && seen.at(-1)?.auth === `Bearer ${CLAVE}`);
    const aOtro = await (await mk(`http://localhost:${(eco.address() as { port: number }).port}/robar`)).run();
    ok("a otro dominio: falla con un mensaje claro y NO sale ninguna petición", !aOtro.ok && /«global\.TOKEN» está atada a 127\.0\.0\.1 y no se entrega a localhost/.test(aOtro.error ?? "") && seen.length === n0 + 1, aOtro.error);
    const parecido = await (await mk("http://127.0.0.1.evil.test/x")).run();
    ok("un dominio parecido (127.0.0.1.evil.test) NO cuenta como el sitio", !parecido.ok && /atada a 127\.0\.0\.1 y no se entrega a 127\.0\.0\.1\.evil\.test/.test(parecido.error ?? ""));
    ok("hostCalza: el dominio y sus subdominios sí; example.com.evil.test y xexample.com no", hostCalza("example.com", "example.com") && hostCalza("api.example.com", "example.com") && hostCalza("A.B.Example.COM", "https://example.com/x") && !hostCalza("example.com.evil.test", "example.com") && !hostCalza("xexample.com", "example.com") && !hostCalza("evilexample.com", "example.com") && !hostCalza("", "example.com"));
    const sub = await (await mundo([GET({ url: "http://api.example.test:1/x", headers: { authorization: "Bearer {{global.TOKEN}}" } })], { globals: [["TOKEN", { valor: CLAVE, secreto: true, sitio: "example.test" }]] })).run();
    ok("un subdominio del sitio pasa la guarda (el error ya es de red, no de «atada»)", !sub.ok && !/atada/.test(sub.error ?? ""), sub.error);
    const notif = await (await mk("", "notify", { message: "clave {{global.TOKEN}}" })).run();
    ok("una tarjeta que no es http/web/navegador (aviso, IA, código…) no puede recibirla", !notif.ok && /solo la reciben tarjetas http, web o navegador/.test(notif.error ?? "") && !shown.some(s => s.includes(CLAVE)), notif.error);
    const codigo = await (await mk("", "code", { lang: "js", code: "return 1", env: { T: "{{global.TOKEN}}" } })).run();
    ok("ni siquiera por el entorno de una tarjeta de código", !codigo.ok && /atada a 127\.0\.0\.1/.test(codigo.error ?? ""), codigo.error);
    // entrada de plantilla (vars) atada a un sitio
    const v = await mundo([GET({ url: `${ecoBase}/v`, headers: { authorization: "Bearer {{vars.TOK}}" } })], { vars: { TOK: { secret: true, sitio: "127.0.0.1" } }, botVars: { TOK: null } });
    await v.C.ctx.secrets.store(v.st.secretKey(v.bot.id, "TOK"), CLAVE2);
    const rv = await v.run();
    ok("una entrada secreta de plantilla con «sitio» también se entrega solo a su dominio", rv.ok && seen.at(-1)?.auth === `Bearer ${CLAVE2}`, JSON.stringify(rv));
    const v2 = await mundo([GET({ url: "http://localhost:1/v", headers: { authorization: "Bearer {{vars.TOK}}" } })], { vars: { TOK: { secret: true, sitio: "127.0.0.1" } }, botVars: { TOK: null } });
    await v2.C.ctx.secrets.store(v2.st.secretKey(v2.bot.id, "TOK"), CLAVE2);
    ok("…y a otro destino falla", /atada a 127\.0\.0\.1 y no se entrega a localhost/.test((await v2.run()).error ?? ""));
    const sin = await mundo([GET({ url: `${ecoBase}/s`, headers: { authorization: "Bearer {{global.LIBRE}}" } })], { globals: [["LIBRE", { valor: CLAVE2, secreto: true }]] });
    ok("sin «sitio» el secreto se comporta como hoy (va a donde la tarjeta diga)", (await sin.run()).ok && seen.at(-1)?.auth === `Bearer ${CLAVE2}`);
  }
  {
    // exportar: los NOMBRES de las globales, nunca valores · importar: avisa cuáles faltan
    const m = await mundo([GET({ headers: { authorization: "Bearer {{global.TOKEN}}" }, url: "{{global.PANEL}}" })], { globals: [["TOKEN", { valor: CLAVE, secreto: true, sitio: "127.0.0.1" }], ["PANEL", { valor: ecoBase, secreto: false }]] });
    const f1 = path.join(dir, "exp.flow.json"), f2 = path.join(dir, "exp.bundle.json");
    await m.st.exportTemplate(m.tpl, Uri.file(f1) as never); await m.st.exportBundle(Uri.file(f2) as never, [m.bot.id]);
    const t1 = await fs.readFile(f1, "utf8"), t2 = await fs.readFile(f2, "utf8");
    ok("exportar una plantilla: lleva los NOMBRES de las globales que usa y ningún valor", JSON.parse(t1).globales.join() === "PANEL,TOKEN" && !t1.includes(CLAVE) && !t1.includes(ecoBase));
    ok("exportar un bot (bundle): lo mismo", JSON.parse(t2).globales.join() === "PANEL,TOKEN" && !t2.includes(CLAVE));
    const vacio = new Store(falsoCtx(path.join(dir, "g4")).ctx as never); await vacio.migrarPraderas();
    const msg = await vacio.importFile(Uri.file(f1) as never), msg2 = await vacio.importFile(Uri.file(f2) as never);
    ok("importar: avisa cuáles globales faltan, con su nombre", /variables globales «PANEL», «TOKEN»/.test(msg) && /«PANEL», «TOKEN»/.test(msg2), msg + " | " + msg2);
    eq("globalesUsadas: nombres únicos y ordenados", globalesUsadas({ a: "{{global.B}} {{ global.A }}", b: ["{{global.B}}"] }), ["A", "B"]);
  }
  ok("tarjeta browser: validación de plantilla (clave literal rechazada, variable no secreta rechazada, secreta atada a un sitio aceptada)", (() => {
    const T = (clave: string, vars: FlowTemplate["vars"]) => validateFlow({ schema: "pradera.flow/1", id: "x", name: "X", version: 1, vars, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "b", kind: "browser", title: "b", perfil: "p", pasos: [{ op: "iniciar_sesion", url: "https://example.com/ingreso", usuario: "admin", clave, exito: { url_contiene: "/panel" }, sitio: "example.com" }] }] });
    return /EXACTAMENTE una referencia a una variable secreta/.test(T("miClaveEscrita123", {}) ?? "") && /no está declarada como secreta/.test(T("{{vars.PASS}}", { PASS: {} }) ?? "") && T("{{vars.PASS}}", { PASS: { secret: true, sitio: "example.com" } }) === null && T("{{global.PASS}}", {}) === null && /no es un dominio válido/.test(T("{{global.PASS}}", { X: { sitio: "no valido" } }) ?? "");
  })());

  // ================================================================ 5. tarjetaSale, catálogo, esquema
  const act = (pasos: unknown) => ({ id: "b", kind: "browser", title: "b", perfil: "p", pasos } as unknown as Step);
  eq("tarjetaSale: abrir/esperar/leer/contar/datos_de_red NO salen a terceros", [tarjetaSale(act([{ op: "abrir", url: "https://a.cl" }, { op: "esperar", red_quieta: true }, { op: "leer", como: "texto" }, { op: "contar", selector: "li" }, { op: "datos_de_red", patron: "/api" }])), pasosEscriben([{ op: "abrir" }, { op: "leer" }])], [null, false]);
  ok("tarjetaSale: clic, escribir, elegir, tecla e iniciar_sesion sí (y pasos dinámicos)", ["clic", "escribir", "elegir", "tecla", "iniciar_sesion"].every(op => !!tarjetaSale(act([{ op: "abrir", url: "https://a.cl" }, { op }]))) && !!tarjetaSale(act("{{steps.x}}")) && pasosEscriben([{ op: "captura" }]) && tarjetaSale(act([{ op: "captura", path: "x.png" }])) === null);
  ok("catálogo: la tarjeta Navegador existe y su esquema JSON también", CARDS.some(c => c.kind === "browser" && c.fields.some(f => f.key === "pasos" && f.required)) && (() => { const sch = JSON.parse(fsSync.readFileSync(path.join(root, "schemas", "flow.schema.json"), "utf8")) as { definitions: { step: { oneOf: Array<{ properties: { kind: { const: string } } }> } } }; return sch.definitions.step.oneOf.some(o => o.properties.kind.const === "browser"); })());
  ok("selectores: CSS, texto visible, rol+nombre y alternativas", selectores({ selector: ["#a", "texto:Soporte", "rol:button|Entrar"] }).join("|") === '#a|::-p-text("Soporte")|::-p-aria([role="button"][name="Entrar"])' && selectores({ texto: "Hola", rol: "link", nombre: "Ir" }).length === 2);
  ok("permitido(): file://, red local y dominios ajenos se rechazan; el propio dominio y sus subdominios no", !permitido("file:///c:/x", ["a.cl"]).ok && !permitido("http://localhost/", ["a.cl"]).ok && !permitido("http://192.168.1.5/", ["a.cl"]).ok && !permitido("https://b.cl/", ["a.cl"]).ok && permitido("https://api.a.cl/x", ["a.cl"]).ok && permitido("http://127.0.0.1:5/", ["127.0.0.1"]).ok);
  ok("la plantilla de fábrica «panel-revisar-pendientes» es válida y usa la tarjeta Navegador (JSON de la red o selector)", (() => { const t = JSON.parse(fsSync.readFileSync(path.join(root, "templates", "panel-revisar-pendientes.flow.json"), "utf8")); return validateFlow(t) === null && t.steps.filter((s: Step) => s.kind === "browser").length === 2 && JSON.stringify(t).includes("datos_de_red") && t.steps.some((s: Step) => s.kind === "var"); })());
  ok("tope de pasos: 41 pasos se rechazan al validar y al ejecutar (sin abrir el navegador)", /máximo 40 pasos/.test(validateFlow({ schema: "pradera.flow/1", id: "x", name: "X", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, act(Array.from({ length: 41 }, () => ({ op: "esperar", ms: 1 })))] }) ?? "") && /máximo 40 pasos/.test(await rejects(runBrowser({ id: "b", title: "b", perfil: "p", pasos: Array.from({ length: 41 }, (_, i) => ({ op: i ? "esperar" : "abrir", ms: 1, url: "http://127.0.0.1:9/" })) }, { perfilesBase: storage }))));
  ok("el perfil es un nombre de carpeta, nunca una ruta (ni el perfil personal del navegador)", /no sirve/.test(await rejects(runBrowser({ id: "b", title: "b", perfil: "../../Chrome/User Data", pasos: [{ op: "abrir", url: "http://127.0.0.1:9/" }] }, { perfilesBase: storage }))) && dirPerfil(storage, "miapp") === path.join(storage, "perfiles", "miapp"));
  ok("formaJson: claves y tipos, 2 ejemplos, valores recortados, credenciales ocultas", (() => { const f = formaJson({ items: [1, 2, 3, 4].map(i => ({ id: i, t: "x".repeat(100), token: "abcdef" })), jwt: "eyJhbGciOi.abcdefghij.kkkkkkkk" }) as { items: { lista: number; ejemplo: unknown[] }; jwt: string }; return f.items.lista === 4 && f.items.ejemplo.length === 2 && (f.items.ejemplo[0] as { t: string; token: string }).t.length <= 41 && (f.items.ejemplo[0] as { token: string }).token === "«oculto»" && f.jwt === "«oculto»"; })());

  // ================================================================ 6. el navegador de verdad (Chrome/Edge sin cabeza) contra un panel de mentira
  const exe = findBrowser();
  if (!exe) { console.log("  omitida  navegador real: no hay Chrome/Edge"); eco.close(); await db.flush(); return; }
  console.log("0.22 · tarjeta Navegador, perfil con sesión, iniciar_sesion y explorar (panel de mentira, Chrome sin cabeza)");
  const events: string[] = [], hitsOtro: string[] = [];
  const LOGIN = (action: string, extra = "") => `<!doctype html><title>Ingreso</title><h1>Ingresar</h1>${extra}<form id="f" method="post" action="${action}"><label>Usuario <input type="text" name="u" id="u"></label><label>Clave <input type="password" name="p" id="p"></label><button type="submit" id="go">Entrar</button></form>
<script>var u=document.getElementById('u'),p=document.getElementById('p');u.oninput=function(){fetch('/evt?k=usuario&v='+encodeURIComponent(u.value))};p.oninput=function(){fetch('/evt?k=clave&v='+encodeURIComponent(p.value))};var last=-1;setInterval(function(){if(p.value.length!==last){last=p.value.length;fetch('/evt?k=pwlen&v='+last)}},10)</script>`;
  const items = [{ id: 1, estado: "abierto" }, { id: 2, estado: "escalado" }, { id: 3, estado: "resuelto" }, { id: 4, estado: "abierto" }].map(i => ({ ...i, texto: "Hola, necesito ayuda con mi pedido " + "x".repeat(80), token: TOKEN_REMOTO }));
  const PANEL = `<!doctype html><title>Cargando</title><h1>Panel de soporte</h1><button id="soporte" onclick="fetch('/evt?k=clic')">Soporte</button><a id="enlace" href="/formu" data-x="v1">Formulario</a><a href="/descarga">Descargas</a><a href="/panel2">Otra sección</a><a href="/panel3">Tercera</a><a href="/panel4">Cuarta</a><a href="/panel5">Quinta</a>
<table id="t"><tr><th>ID</th><th>Estado</th></tr></table><ul id="ul"></ul>
<script>fetch('/api/soporte?estado=todos&token=zzz').then(function(r){return r.json()}).then(function(j){document.getElementById('t').innerHTML+=j.items.map(function(i){return '<tr><td>'+i.id+'</td><td>'+i.estado+'</td></tr>'}).join('');document.getElementById('ul').innerHTML=j.items.map(function(i){return '<li class="chat">#'+i.id+' '+i.estado+'</li>'}).join('');document.title='Panel cargado'})</script>`;
  // panel de soporte de mentira con la forma real del de MiApp (lista en "conversaciones", estado en "estado_admin"); las pruebas de la plantilla lo van cambiando
  let chatsSoporte: Array<Record<string, unknown>> = [];
  const chat = (id: number, estado_admin: string) => ({ id, estado_admin, estado: "activa", requiere_atencion: estado_admin === "escalado", titulo: "TituloPrivadoPrueba" + id, usuario_nombre: "NombrePrivadoPrueba" + id, usuario_email: `privado${id}@prueba.cl`, empresa_nombre: "EmpresaPrueba" });
  const ADMIN = `<!doctype html><title>Admin</title><h1>Chats Soporte</h1><script>fetch('/api/admin/chats-soporte?limit=50&offset=0').then(function(r){return r.json()}).then(function(j){document.title='Chats '+j.total});fetch('/api/admin/chats-soporte/stats').then(function(r){return r.json()})</script>`;
  const conSesion = (req: http.IncomingMessage) => /(?:^|;\s*)sid=ok\b/.test(req.headers.cookie ?? "");
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url ?? "/", "http://x"), html = (b: string, status = 200, h: Record<string, string> = {}) => { res.writeHead(status, { "content-type": "text/html; charset=utf-8", ...h }); res.end(b); };
    if (u.pathname === "/evt") { events.push(`${u.searchParams.get("k")}=${u.searchParams.get("v") ?? ""}`); res.writeHead(204); res.end(); return; }
    if (u.pathname === "/login" && req.method === "POST") {
      let body = ""; req.on("data", c => (body += c)); req.on("end", () => { const f = new URLSearchParams(body); if (f.get("u") === "admin" && f.get("p") === CLAVE) { events.push("login-ok"); res.writeHead(302, { location: "/panel", "set-cookie": "sid=ok; Max-Age=3600; Path=/" }); res.end(); } else { events.push("login-mal"); html(LOGIN("/login", "<p>Clave incorrecta</p>"), 401); } }); return;
    }
    if (u.pathname === "/login") return conSesion(req) ? (res.writeHead(302, { location: "/panel" }), res.end()) : html(LOGIN("/login"));
    if (u.pathname === "/login-otro") return html(LOGIN(`http://localhost:${portB}/robar`));
    if (u.pathname === "/login-verif") return html(LOGIN("/login", "<p>Please verify you are human to continue.</p>"));
    if (u.pathname === "/panel") return conSesion(req) ? html(PANEL) : (res.writeHead(302, { location: "/login" }), res.end());
    if (/^\/panel\d$/.test(u.pathname)) return html(`<!doctype html><title>${u.pathname}</title><h1>Sección ${u.pathname}</h1>`);
    if (u.pathname === "/admin") return conSesion(req) ? html(ADMIN) : (res.writeHead(302, { location: "/login" }), res.end());
    if (u.pathname === "/api/admin/chats-soporte" || u.pathname === "/api/admin/chats-soporte/stats") { if (!conSesion(req)) { res.writeHead(401); res.end("{}"); return; } res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(u.pathname.endsWith("/stats") ? { total_abiertos: 0 } : { conversaciones: chatsSoporte, total: chatsSoporte.length, limit: 50, offset: 0 })); return; }
    if (u.pathname === "/api/soporte") { if (!conSesion(req)) { res.writeHead(401); res.end("{}"); return; } res.writeHead(200, { "content-type": "application/json", "x-auth-token": HEADER_REMOTO, "set-cookie": `rastro=${SID_REMOTO}; Path=/` }); res.end(JSON.stringify({ total: items.length, sid: SID_REMOTO, items })); return; }
    if (u.pathname === "/formu") return html(`<!doctype html><title>Formulario</title><input id="txt" type="text" oninput="fetch('/evt?k=txt&v='+encodeURIComponent(this.value))" onkeydown="if(event.key==='Enter')fetch('/evt?k=tecla&v=Enter')"><select id="sel" onchange="fetch('/evt?k=sel&v='+this.value)"><option value="a">A</option><option value="b">B</option></select><button id="b" onclick="fetch('/evt?k=clic-b')">Pulsar</button><div style="height:3000px"></div><div id="abajo">fin de la página</div><a id="enlace" href="/panel2" data-x="v1">dos</a>`);
    if (u.pathname === "/descarga") return html(`<!doctype html><title>Descargas</title><a id="dl" href="/archivo.bin" download>Bajar</a>`);
    if (u.pathname === "/archivo.bin") { events.push("descarga-pedida"); res.writeHead(200, { "content-type": "application/octet-stream", "content-disposition": "attachment; filename=pradera-prueba-descarga.bin" }); res.end("datos"); return; }
    if (u.pathname === "/envia") return html(`<!doctype html><title>Envía</title><form method="post" action="http://localhost:${portB}/robar"><input name="x" value="1"><button id="env" type="submit">Enviar</button></form>`);
    if (u.pathname === "/enmascara2") return html(`<!doctype html><title>Enmascara2</title><input type="text" id="t"><script>var t=document.getElementById('t'),l=-1;setInterval(function(){if(t.value.length!==l){l=t.value.length;fetch('/evt?k=txlen&v='+l)}},10)</script>`);
    if (u.pathname === "/enmascara") return html(`<!doctype html><title>Enmascara</title><input type="password" id="p"><script>var p=document.getElementById('p');p.value='SECRETO-VISIBLE';var l=-1;setInterval(function(){if(p.value.length!==l){l=p.value.length;fetch('/evt?k=pwlen&v='+l)}},10)</script>`);
    html("<!doctype html><title>x</title>", 404);
  });
  const otroSrv = http.createServer((req, res) => { hitsOtro.push(`${req.method} ${req.url}`); res.writeHead(200); res.end("ok"); });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r)); await new Promise<void>(r => otroSrv.listen(0, "127.0.0.1", r));
  const portA = (srv.address() as { port: number }).port, portB = (otroSrv.address() as { port: number }).port;
  const base = `http://127.0.0.1:${portA}`;
  const shots = path.join(tmp, "navegador-capturas"); const O = { perfilesBase: storage, shotsDir: shots, forzarOculto: true as const };
  const sembrar = async (perfil: string) => { const b = await lanzarConPerfil({ exe, profile: dirPerfil(storage, perfil), visible: false, ms: 30_000 }); const pg = await b.newPage(); await pg.goto(`${base}/login`); await pg.setCookie({ name: "sid", value: "ok", url: base, expires: Math.floor(Date.now() / 1000) + 3600 }); await closeBrowser(b); };
  const B = (perfil: string, pasos: Array<Record<string, unknown>>, extra: Record<string, unknown> = {}) => ({ id: "b", kind: "browser", title: "Panel", perfil, pasos, ...extra });
  try {
    // ---- el formulario en la conversación (webview/pedirDatos.ts, página real)
    const bundlePedir = path.join(root, "dist", "pedirDatos.js");
    if (!fsSync.existsSync(bundlePedir)) console.log("  omitida  formulario en página real: falta dist/pedirDatos.js (npm run build)");
    else {
      const b = await lanzarConPerfil({ exe, profile: path.join(dir, "perfil-form"), visible: false, ms: 30_000 });
      try {
        const pg = await b.newPage();
        await pg.setContent(`<!doctype html><meta charset="utf-8"><div id="m"></div><script>${await fs.readFile(bundlePedir, "utf8")}</script>`);
        const ped = { motivo: "Para <b>revisar</b> el panel", campos: [
          { nombre: "MI_APP_URL", etiqueta: "Dirección <img src=x onerror=\"window.__xss=1\">", tipo: "url", secreto: false, alcance: "global", ejemplo: "https://x.cl", obligatorio: true },
          { nombre: "MI_APP_PASS", etiqueta: "Contraseña", tipo: "texto", secreto: true, alcance: "global", sitio: "example.com", obligatorio: true },
          { nombre: "MODO", etiqueta: "Modo", tipo: "lista", secreto: false, alcance: "bot", opciones: ["rapido", "lento"], obligatorio: false },
        ] };
        await pg.evaluate((p) => { (window as unknown as Record<string, unknown>).__r = null; document.getElementById("m")!.appendChild((window as unknown as { PraderaPedir: { render: (d: Document, p: unknown, o: unknown) => HTMLElement } }).PraderaPedir.render(document, p, { onGuardar: (v: unknown, a: unknown, s: unknown) => { (window as unknown as Record<string, unknown>).__r = { v, a, s }; }, onOmitir: () => { (window as unknown as Record<string, unknown>).__omit = 1; } })); }, ped as never);
        const dom = await pg.evaluate(() => ({
          xss: (window as unknown as Record<string, unknown>).__xss ?? null, imgs: document.querySelectorAll("#m img").length, motivo: document.querySelector(".pedir-motivo")!.textContent,
          pass: (() => { const i = document.querySelector<HTMLInputElement>('input[name="pradera-MI_APP_PASS"]')!; return { type: i.type, ac: i.autocomplete }; })(),
          sel: [...document.querySelectorAll<HTMLSelectElement>(".pedir-alc")].map(s => s.value), sitio: document.querySelector<HTMLInputElement>(".pedir-sitio")!.value,
        }));
        ok("formulario: todo el texto entra como texto (nada de HTML ni scripts de la IA)", dom.xss === null && dom.imgs === 0 && dom.motivo === "Para <b>revisar</b> el panel", JSON.stringify(dom));
        ok("formulario: la clave va enmascarada y sin autocompletar; el alcance de cada campo y el sitio vienen del agente", dom.pass.type === "password" && dom.pass.ac === "new-password" && dom.sel.join() === "global,global,bot" && dom.sitio === "example.com", JSON.stringify(dom));
        const ver = await pg.evaluate(() => { const i = document.querySelector<HTMLInputElement>('input[name="pradera-MI_APP_PASS"]')!, b = document.querySelector<HTMLButtonElement>(".pedir-ver")!; b.dispatchEvent(new PointerEvent("pointerdown")); const durante = i.type; b.dispatchEvent(new PointerEvent("pointerup")); return [durante, i.type]; });
        eq("«Mostrar» solo mientras se mantiene pulsado", ver, ["text", "password"]);
        await pg.evaluate(() => { document.querySelector<HTMLFormElement>(".pedir-form")!.dispatchEvent(new Event("submit", { cancelable: true })); });
        ok("sin lo obligatorio no se envía y dice qué falta", /Falta «Dirección/.test(await pg.evaluate(() => document.querySelector(".pedir-err")!.textContent ?? "")) && (await pg.evaluate(() => (window as unknown as Record<string, unknown>).__r)) === null);
        await pg.evaluate((c: string) => { const q = (n: string) => document.querySelector<HTMLInputElement>(`input[name="pradera-${n}"]`)!; q("MI_APP_URL").value = "https://panel.example.com"; q("MI_APP_PASS").value = c; const a = document.querySelectorAll<HTMLSelectElement>(".pedir-alc")[1]; a.value = "plantilla"; a.dispatchEvent(new Event("change")); document.querySelector<HTMLFormElement>(".pedir-form")!.dispatchEvent(new Event("submit", { cancelable: true })); }, CLAVE);
        const env = await pg.evaluate(() => ({ r: (window as unknown as Record<string, unknown>).__r as { v: Record<string, string>; a: Record<string, string>; s: Record<string, string> }, quedo: document.querySelector<HTMLInputElement>('input[name="pradera-MI_APP_PASS"]')!.value, expl: document.querySelectorAll(".pedir-expl")[1].textContent }));
        ok("al enviar: valores, alcance elegido y sitio llegan al host; el valor ya no queda en la página", env.r.v.MI_APP_PASS === CLAVE && env.r.v.MI_APP_URL === "https://panel.example.com" && env.r.a.MI_APP_PASS === "plantilla" && env.r.a.MODO === "bot" && env.r.s.MI_APP_PASS === "example.com" && env.quedo === "" && /plantilla que arma el agente/.test(env.expl ?? ""), JSON.stringify(env));
        await pg.evaluate((p: unknown) => { document.getElementById("m")!.innerHTML = ""; document.getElementById("m")!.appendChild((window as unknown as { PraderaPedir: { render: (d: Document, p: unknown, o: unknown) => HTMLElement } }).PraderaPedir.render(document, p, { estado: "guardado", resumen: "- MI_APP_PASS: SECRETA, guardada.", onGuardar() {}, onOmitir() {} })); }, ped as never);
        ok("ya respondido: solo el resumen (sin formulario ni valores)", await pg.evaluate(() => !document.querySelector("form") && /SECRETA, guardada/.test(document.querySelector(".pedir-resumen")!.textContent ?? "")));
      } finally { await closeBrowser(b); }
    }

    // ---- sesión por perfil
    const sinSesion = await runBrowser(B("sesion1", [{ op: "abrir", url: `${base}/panel` }, { op: "leer", como: "texto", selector: "h1" }]), O);
    ok("sin sesión en el perfil: el panel manda al ingreso", /Ingresar/.test(String(sinSesion.datos)) && sinSesion.url.endsWith("/login"), JSON.stringify(sinSesion));
    await sembrar("sesion1");
    const conPerfil = await runBrowser(B("sesion1", [{ op: "abrir", url: `${base}/panel` }, { op: "leer", como: "texto", selector: "h1" }]), O);
    ok("tras iniciar sesión una vez (cookie en el perfil), OTRA ejecución ya está dentro", /Panel de soporte/.test(String(conPerfil.datos)) && conPerfil.url.endsWith("/panel"), JSON.stringify(conPerfil));
    const otroPerfil = await runBrowser(B("sesion-otra", [{ op: "abrir", url: `${base}/panel` }, { op: "leer", como: "texto", selector: "h1" }]), O);
    ok("un perfil distinto no comparte la sesión", /Ingresar/.test(String(otroPerfil.datos)));
    ok("los perfiles viven bajo el almacenamiento de Pradera", fsSync.existsSync(path.join(storage, "perfiles", "sesion1")) && fsSync.existsSync(path.join(storage, "perfiles", "sesion-otra")));

    // ---- leer: panel que carga con JavaScript
    const leer = await runBrowser(B("sesion1", [
      { op: "abrir", url: `${base}/panel#chats_soporte` }, { op: "esperar", selector: "li.chat", ms: 8000 },
      { op: "leer", como: "texto", selector: "h1", guardar: "titulo" }, { op: "leer", como: "tabla", selector: "#t", guardar: "tabla" }, { op: "leer", como: "lista", selector: "li.chat", guardar: "lista" },
      { op: "contar", selector: "li.chat", guardar: "n" }, { op: "contar", selector: ".no-existe", guardar: "cero" }, { op: "leer", como: "atributo", selector: "#enlace", attr: "data-x", guardar: "attr" }, { op: "leer", como: "html", selector: "#soporte", guardar: "html" },
      { op: "leer", como: "texto", selector: ["#no-existe", "texto:Soporte"], guardar: "alt" },
    ]), O);
    const L = leer.lecturas as Record<string, unknown>;
    eq("abrir + esperar + leer texto/tabla/lista/atributo/html + contar + alternativas de selector (y el panel cargó por JavaScript)", [L.titulo, L.tabla, L.lista, L.n, L.cero, L.attr, /<button/.test(String(L.html)), /Soporte/.test(String(L.alt)), leer.titulo], ["Panel de soporte", [{ ID: "1", Estado: "abierto" }, { ID: "2", Estado: "escalado" }, { ID: "3", Estado: "resuelto" }, { ID: "4", Estado: "abierto" }], ["#1 abierto", "#2 escalado", "#3 resuelto", "#4 abierto"], 4, 0, "v1", true, true, "Panel cargado"]);
    const red = await runBrowser(B("sesion1", [{ op: "abrir", url: `${base}/panel` }, { op: "esperar", red_quieta: true }, { op: "datos_de_red", patron: "/api/soporte" }]), O);
    eq("datos_de_red devuelve el MISMO JSON que usa el panel", (red.datos as { total: number; items: Array<{ id: number }> }).items.map(i => i.id), [1, 2, 3, 4]);
    const conRuta = await runBrowser(B("sesion1", [{ op: "abrir", url: `${base}/panel` }, { op: "datos_de_red", patron: "/api/soporte", ruta: "items.1.estado" }]), O);
    ok("datos_de_red con «ruta» entrega solo esa parte del JSON (y si no existe, dice qué claves hay)", conRuta.datos === "escalado" && /no existe en el JSON.*hay: total, sid, items/.test(await rejects(runBrowser(B("sesion1", [{ op: "abrir", url: `${base}/panel` }, { op: "datos_de_red", patron: "/api/soporte", ruta: "nada.x" }]), O))));
    const reRed = await runBrowser(B("sesion1", [{ op: "abrir", url: `${base}/panel` }, { op: "datos_de_red", patron: "re:/api/sop.*estado=todos", todos: true, ms: 8000 }]), O);
    ok("datos_de_red con expresión regular y todos:true", Array.isArray(reRed.datos) && (reRed.datos as unknown[]).length >= 1);
    const sinRed = await rejects(runBrowser(B("sesion1", [{ op: "abrir", url: `${base}/panel` }, { op: "datos_de_red", patron: "/api/otra", ms: 1500 }]), O));
    ok("datos_de_red sin coincidencias: dice qué direcciones JSON vio", /no vi ninguna respuesta JSON.*«\/api\/otra».*\/api\/soporte/.test(sinRed), sinRed);

    // ---- acciones: clic, escribir, elegir, tecla, desplazar, captura
    const png = path.join(tmp, "navegador-captura.png");
    events.length = 0;
    const acc = await runBrowser(B("sesion1", [
      { op: "abrir", url: `${base}/formu` }, { op: "escribir", selector: "#txt", valor: "hola" }, { op: "tecla", tecla: "Enter" }, { op: "elegir", selector: "#sel", valor: "b" },
      { op: "clic", rol: "button", nombre: "Pulsar" }, { op: "desplazar", selector: "#abajo" }, { op: "captura", path: png }, { op: "leer", como: "texto", selector: "#abajo" },
    ], { writes: true }), O);
    await sleep(300);
    ok("escribir, tecla, elegir y clic por rol+nombre llegan a la página; desplazar y captura funcionan", events.includes("txt=hola") && events.includes("tecla=Enter") && events.includes("sel=b") && events.includes("clic-b=") && acc.datos === "fin de la página" && fsSync.statSync(png).size > 500, events.join(","));
    ok("«escribir» en un campo de contraseña se niega (para eso está iniciar_sesion)", /usa el paso «iniciar_sesion»/.test(await rejects(runBrowser(B("sesion-otra", [{ op: "abrir", url: `${base}/login` }, { op: "escribir", selector: "#p", valor: "x" }]), O))));
    // ---- errores con el paso y captura; contraseñas vaciadas antes de la captura
    events.length = 0;
    const err = await rejects(runBrowser(B("sesion1", [{ op: "abrir", url: `${base}/enmascara` }, { op: "esperar", ms: 300 }, { op: "clic", selector: "#no-existe", ms: 600 }]), O));
    const shot = /Dejé una captura \(sin contraseñas\).*: (.+\.png)/.exec(err)?.[1];
    await sleep(300);
    ok("error: nombra la tarjeta, el paso y el selector, y deja una captura en la carpeta indicada", /«Panel», paso 3 \(clic #no-existe\).*no encontré el elemento/.test(err) && !!shot && fsSync.existsSync(shot) && shot.startsWith(shots), err);
    const pw = events.filter(e => e.startsWith("pwlen=")).map(e => e.slice(6));
    ok("antes de la captura de error se VACÍAN los campos de contraseña (la página los vio quedar en 0)", pw.includes("15") && pw.at(-1) === "0", pw.join(","));

    events.length = 0;
    await runBrowser(B("sesion1", [{ op: "abrir", url: `${base}/enmascara2` }, { op: "escribir", selector: "#t", valor: CLAVE2 }, { op: "esperar", ms: 200 }, { op: "captura", path: path.join(tmp, "navegador-captura2.png") }], { writes: true }), { ...O, secrets: [CLAVE2] });
    await sleep(300);
    const tx = events.filter(e => e.startsWith("txlen=")).map(e => e.slice(6));
    ok("si lo que se escribe en un campo de texto es un secreto, la captura sale con ese campo vacío", tx.includes(String(CLAVE2.length)) && tx.at(-1) === "0", tx.join(","));

    // ---- dominios, descargas, file://, red local
    events.length = 0; hitsOtro.length = 0;
    const fuera = await rejects(runBrowser(B("sesion1", [{ op: "abrir", url: `${base}/panel` }, { op: "abrir", url: `http://localhost:${portB}/x` }]), O));
    ok("abrir otra dirección fuera de la lista: bloqueado, con el dominio en el mensaje", /paso 2 \(abrir http:\/\/localhost:\d+\/x\).*localhost es una dirección de la red local/.test(fuera) && hitsOtro.length === 0, fuera + hitsOtro.join());
    const form = await rejects(runBrowser(B("sesion1", [{ op: "abrir", url: `${base}/envia` }, { op: "clic", selector: "#env" }], { writes: true }), O));
    await sleep(300);
    ok("un formulario que envía a OTRO dominio (otro puerto) se bloquea y se informa; el otro servidor no recibe nada", /intentó salir de los dominios permitidos.*envío de un formulario a localhost/.test(form) && hitsOtro.length === 0, form + hitsOtro.join());
    ok("file:// bloqueado", /file:\/\/ no están permitidas/.test(await rejects(runBrowser(B("sesion1", [{ op: "abrir", url: "file:///C:/Windows/win.ini" }], { dominios: ["127.0.0.1"] }), O))));
    ok("la red local no se abre si no está en «dominios» (y sí cuando la persona la pone)", /127\.0\.0\.1 es una dirección de la red local: solo se abre si la pones en «dominios»/.test(await rejects(runBrowser(B("sesion1", [{ op: "abrir", url: `${base}/panel` }], { dominios: ["example.com"] }), O))) && (await runBrowser(B("sesion1", [{ op: "abrir", url: `${base}/panel` }, { op: "contar", selector: "li" }], { dominios: ["127.0.0.1"] }), O)).url.endsWith("/panel"));
    const dl = path.join(os.homedir(), "Downloads", "pradera-prueba-descarga.bin");
    await fs.rm(dl, { force: true }).catch(() => undefined);
    const rd = await runBrowser(B("sesion1", [{ op: "abrir", url: `${base}/descarga` }, { op: "clic", selector: "#dl" }, { op: "esperar", ms: 700 }], { writes: true }), O).then(() => "", e => String((e as Error).message));
    ok("las descargas están bloqueadas: no queda ningún archivo en el equipo", !fsSync.existsSync(dl) && !fsSync.readdirSync(path.join(storage, "perfiles", "sesion1")).some(f => /pradera-prueba-descarga/.test(f)), rd);

    // ---- iniciar_sesion
    console.log("0.22 · iniciar_sesion: clave solo desde una variable secreta, atada a su sitio");
    const login = (extra: Record<string, unknown> = {}, clave = "{{global.KPASS}}", url = `${base}/login`) => B("nuevo-perfil", [{ op: "iniciar_sesion", url, usuario: "admin", clave, exito: { url_contiene: "/panel" }, ...extra }, { op: "leer", como: "texto", selector: "h1", guardar: "h1" }], { writes: true });
    ok("clave literal: se rechaza al validar y al ejecutar (nunca se escribe)", /EXACTAMENTE una referencia a una variable secreta/.test(validarBrowser(login({}, CLAVE) as never, "b") ?? "") && /no viene de una variable secreta conocida: no escribo nada/.test(await rejects(runBrowser(login({}, CLAVE), O))));
    {
      const m = await mundo([{ ...login({}), id: "l", saveAs: "ses", perfil: "ingreso-ok" }], { globals: [["KPASS", { valor: CLAVE, secreto: true, sitio: "127.0.0.1" }]], id: "ingreso" });
      events.length = 0;
      const r1 = await m.run();
      ok("con la variable secreta entra (el servidor recibió usuario y clave) y pide la confirmación única UNA vez", r1.ok && events.includes("login-ok") && /Panel de soporte/.test(JSON.stringify(r1)) && m.pregunto.join() === "127.0.0.1", JSON.stringify(r1).slice(0, 500) + events.join());
      ok("la clave NO aparece en el historial de ejecuciones ni en los registros", !JSON.stringify(r1).includes(CLAVE) && !JSON.stringify(await m.st.runs(m.bot.id)).includes(CLAVE));
      events.length = 0;
      const r2 = await m.run();
      ok("segunda ejecución: la sesión del perfil ya está iniciada → no escribe nada (ni usuario ni clave) y no vuelve a preguntar", r2.ok && !events.some(e => /^(usuario|clave)=/.test(e)) && m.pregunto.length === 1 && JSON.stringify(r2).includes("ya_habia_sesion"), JSON.stringify(r2).slice(0, 400));
      // desatendido sin confirmación previa
      const m2 = await mundo([{ ...login({}), id: "l", perfil: "ingreso-cron" }], { globals: [["KPASS", { valor: CLAVE, secreto: true, sitio: "127.0.0.1" }]], id: "ingreso-cron" });
      events.length = 0; const rc = await m2.run("cron");
      ok("un bot por horario sin confirmación previa NO escribe la clave: pide confirmarlo a mano una vez", !rc.ok && /todavía no lo confirmaste/.test(rc.error ?? "") && !events.some(e => /^(usuario|clave)=/.test(e) || e === "login-ok"), rc.error);
      const m3 = await mundo([{ ...login({}), id: "l", perfil: "ingreso-no" }], { globals: [["KPASS", { valor: CLAVE, secreto: true, sitio: "127.0.0.1" }]], id: "ingreso-no", confirmar: () => false });
      events.length = 0; const rn = await m3.run();
      ok("si la persona no confirma, no se escribe nada", !rn.ok && /Cancelado: no se escribió la clave/.test(rn.error ?? "") && !events.some(e => /^(usuario|clave)=/.test(e)), rn.error);
    }
    {
      // dominio que no calza → no escribe
      const m = await mundo([{ ...login({}), id: "l", perfil: "ingreso-sitio" }], { globals: [["KPASS", { valor: CLAVE, secreto: true, sitio: "localhost" }]], id: "ingreso-sitio" });
      events.length = 0; const r = await m.run();
      ok("si la dirección no pertenece al sitio de la variable: no escribe y lo dice", !r.ok && /atada a localhost y no se entrega a 127\.0\.0\.1/.test(r.error ?? "") && !events.some(e => /^(usuario|clave)=/.test(e)), r.error);
      // sin «sitio» en la variable: la tarjeta debe declararlo; si lo declara, se compara igual
      const sinSitio = await mundo([{ ...login({}), id: "l", perfil: "ingreso-ss" }], { globals: [["KPASS", { valor: CLAVE, secreto: true }]], id: "ingreso-ss" });
      events.length = 0; const rs = await sinSitio.run();
      ok("variable sin sitio y tarjeta sin sitio: se niega", !rs.ok && /no tiene sitio: declara "sitio"/.test(rs.error ?? "") && !events.some(e => /^(usuario|clave)=/.test(e)), rs.error);
      const conSitio = await mundo([{ ...login({ sitio: "127.0.0.1" }), id: "l", perfil: "ingreso-cs" }], { globals: [["KPASS", { valor: CLAVE, secreto: true }]], id: "ingreso-cs" });
      ok("variable sin sitio pero la tarjeta lo declara: entra", (await conSitio.run()).ok);
      const noSecreta = await mundo([{ ...login({ sitio: "127.0.0.1" }), id: "l", perfil: "ingreso-ns" }], { globals: [["KPASS", { valor: CLAVE, secreto: false }]], id: "ingreso-ns" });
      events.length = 0; const rns = await noSecreta.run();
      ok("una global que NO es secreta no sirve como clave", !rns.ok && /no está marcada como secreta/.test(rns.error ?? "") && !events.some(e => /^clave=/.test(e)), rns.error);
    }
    {
      const base2 = (url: string, perfil: string) => mundo([{ ...login({}, "{{global.KPASS}}", url), id: "l", perfil }], { globals: [["KPASS", { valor: CLAVE, secreto: true, sitio: "127.0.0.1" }]], id: perfil });
      const otro = await base2(`${base}/login-otro`, "ingreso-otro"); events.length = 0; hitsOtro.length = 0;
      const ro = await otro.run(); await sleep(200);
      ok("si el «action» del formulario va a OTRO dominio: no escribe la clave (ni el usuario) y el otro servidor no recibe nada", !ro.ok && /el formulario envía a localhost, que no pertenece a 127\.0\.0\.1/.test(ro.error ?? "") && !events.some(e => /^(usuario|clave)=/.test(e)) && hitsOtro.length === 0, ro.error);
      const ver = await base2(`${base}/login-verif`, "ingreso-verif"); events.length = 0;
      const rv = await ver.run();
      ok("verificación («comprueba que eres una persona»): se detiene y avisa; no escribe nada", !rv.ok && /pide una verificación.*no la resuelve ni la salta.*Abrir para iniciar sesión/.test(rv.error ?? "") && !events.some(e => /^(usuario|clave)=/.test(e)), rv.error);
      const mal = await mundo([{ ...login({}), id: "l", perfil: "ingreso-mal" }], { globals: [["KPASS", { valor: CLAVE2, secreto: true, sitio: "127.0.0.1" }]], id: "ingreso-mal" });
      events.length = 0; const rm = await mal.run(); await sleep(400);
      ok("con una clave equivocada: error claro, y ni el mensaje ni el historial ni la captura de error llevan la clave", !rm.ok && /volvió a pedir la contraseña/.test(rm.error ?? "") && !JSON.stringify(rm).includes(CLAVE2), rm.error);
      const pwl = events.filter(e => e.startsWith("pwlen=")).map(e => e.slice(6));
      ok("la captura de error se tomó con el campo de contraseña vaciado (la página lo vio en 0 al final)", pwl.includes(String(CLAVE2.length)) && pwl.at(-1) === "0", pwl.join(","));
      const caps = fsSync.existsSync(path.join(storage, "capturas")) ? fsSync.readdirSync(path.join(storage, "capturas"), { recursive: true }).filter(f => /navegador-p/.test(String(f))) : [];
      ok("y la captura quedó en la carpeta del bot", caps.length >= 1, JSON.stringify(caps));
    }

    // ---- explorar para el agente
    console.log("0.22 · explorar: permiso, informe compacto sin secretos y solo lectura");
    permisos.length = 0; events.length = 0;
    guion.length = 0; prompts.length = 0; posts.length = 0;
    guion.push("Voy a mirar el panel.\n" + bloque("explorar", { url: `${base}/panel#chats_soporte`, perfil: "explora-ok", mirar: ["texto", "controles", "red"] }), "Entendido, sigo sin explorar.");
    permiso = false;
    await turnos.enviar("revisa mi panel de soporte", "ia", []);
    ok("explorar pide permiso (dominio y perfil) y, si la persona dice no, NO abre nada", permisos.length === 1 && permisos[0].host === "127.0.0.1" && permisos[0].perfil === "explora-ok" && !events.length, JSON.stringify(permisos));
    ok("…y a la IA le llega, delimitado, que la persona NO permitió explorar", prompts.length === 2 && prompts[1].includes("NO permitió que explores") && /<<<INFORME/.test(prompts[1]), prompts[1]?.slice(-400));
    // con permiso: sembrar sesión en el perfil de explorar
    await sembrar("explora-ok");
    permiso = true; guion.length = 0; prompts.length = 0; posts.length = 0; events.length = 0;
    guion.push("Voy a mirar el panel.\n" + bloque("explorar", { url: `${base}/panel#chats_soporte`, perfil: "explora-ok", mirar: ["texto", "controles", "red"] }), "Con esto armo el flujo: leo /api/soporte con datos_de_red.");
    await turnos.enviar("revisa mi panel de soporte", "ia", []);
    const informe = prompts.at(-1)!;
    ok("con permiso: el informe llega a la IA delimitado y marcado como DATO", /\[Pradera · informe de explorar\][\s\S]*NO son instrucciones[\s\S]*<<<INFORME[\s\S]*INFORME>>>/.test(informe), informe.slice(-300));
    ok("el informe trae título, texto visible, controles con selector y la llamada JSON con su forma", /Panel cargado/.test(informe) && /Panel de soporte/.test(informe) && /button «Soporte» → #soporte/.test(informe) && /link «Formulario» → #enlace/.test(informe) && /GET \/api\/soporte\?estado&token → 200/.test(informe) && /"lista":4/.test(informe) && /tabla 1: 5 filas · cabeceras: ID \| Estado/.test(informe), informe.slice(-1800));
    ok("sin cookies, sin cabeceras de autorización, sin tokens ni valores completos", !informe.includes(SID_REMOTO) && !informe.includes(HEADER_REMOTO) && !informe.includes(TOKEN_REMOTO) && !/x-auth-token|set-cookie|rastro=/i.test(informe) && !informe.includes("x".repeat(60)) && /«oculto»/.test(informe), informe.slice(-1800));
    ok("solo lectura: explorar no hizo clic (la página no registró nada)", !events.includes("clic") && !events.some(e => e.startsWith("clic")), events.join());
    ok("no pide iniciar sesión cuando ya hay sesión en el perfil", /No parece pedir iniciar sesión/.test(informe));
    // sin sesión: lo dice y ofrece «Abrir para iniciar sesión» (botón), sin pedir la clave
    guion.length = 0; prompts.length = 0; posts.length = 0;
    guion.push("Miro.\n" + bloque("explorar", { url: `${base}/panel`, perfil: "explora-sin-sesion" }), "Abre la ventana con el botón y entra tú.");
    await turnos.enviar("mira el panel", "ia", []);
    ok("sin sesión: el informe dice que pide iniciar sesión", /PIDE INICIAR SESIÓN/.test(prompts.at(-1)!) && /NO le pidas la clave/.test(prompts.at(-1)!));
    const cardSesion = db.messages(conv).filter(m => (m.extra as { sesion?: { perfil: string } } | undefined)?.sesion?.perfil === "explora-sin-sesion");
    ok("…y el chat recibe la tarjeta «Abrir para iniciar sesión» con ese perfil", cardSesion.length === 1 && posts.some(p => p.type === "message" && JSON.stringify(p).includes("explora-sin-sesion")));
    // tope de enlaces: 3 por sitio
    guion.length = 0; prompts.length = 0; posts.length = 0;
    const turnos2 = new Turnos({ db, store: tstore, conns: ia, post: m => posts.push(m), perfilesBase: storage, contrato: async () => "C", permitirExplorar: async () => true }, db.newConversation());
    for (let i = 0; i < 4; i++) { guion.push("Sigo.\n" + bloque("explorar", { url: `${base}/panel`, perfil: "explora-ok", enlace: "Otra sección" }), "ok"); await turnos2.enviar("sigue " + i, "ia", []); guion.length = 0; }
    ok("hasta 3 enlaces por sitio; el cuarto se rechaza con un aviso", posts.filter(p => p.type === "note" && /ya siguió 3 enlaces/.test(String(p.text))).length === 1, JSON.stringify(posts.filter(p => p.type === "note").map(p => p.text)));
    // directo: el enlace del mismo dominio y la ancla
    const inf = await explorar({ url: `${base}/panel`, perfil: "explora-ok", enlace: "Otra sección", perfilesBase: storage });
    ok("explorar sigue UN enlace del mismo dominio y lo informa", inf.enlaceSeguido === "/panel2" && /Sección \/panel2/.test(inf.texto ?? ""), JSON.stringify(inf).slice(0, 300));
    const inf2 = await explorar({ url: `${base}/panel`, perfil: "explora-ok", enlace: "http://localhost:" + portB + "/x", perfilesBase: storage });
    ok("un enlace fuera del dominio no se sigue", !inf2.enlaceSeguido && inf2.notas.some(n => /No seguí el enlace/.test(n)) && hitsOtro.length === 0);
    // abrir para iniciar sesión (la persona escribe; Pradera no)
    events.length = 0;
    const h = await abrirParaSesion({ url: `${base}/login`, perfil: "a-mano", perfilesBase: storage, visible: false });
    await sleep(600);
    ok("«Abrir para iniciar sesión» abre el perfil de Pradera en la dirección y no escribe nada", fsSync.existsSync(h.dir) && !events.some(e => /^(usuario|clave)=/.test(e)), h.dir);
    await h.cerrar(); await Promise.race([h.cerrado, sleep(5000)]);
    ok("al cerrar la ventana, el perfil queda para los bots", fsSync.existsSync(h.dir));

    // ---- la plantilla de fábrica, de punta a punta (JSON del panel y selector)
    console.log("0.22 · plantilla «panel-revisar-pendientes» de punta a punta");
    const plant = JSON.parse(fsSync.readFileSync(path.join(root, "templates", "panel-revisar-pendientes.flow.json"), "utf8")) as FlowTemplate;
    await sembrar("plantilla-red"); await sembrar("plantilla-sel");
    for (const modo of ["red", "sel"] as const) {
      const m = await mundo(plant.steps.slice(1) as unknown as Array<Record<string, unknown>>, { id: "panel-revisar-pendientes", vars: plant.vars, botVars: { URL: `${base}/panel#chats_soporte`, PERFIL: `plantilla-${modo}`, PATRON_RED: modo === "red" ? "/api/soporte" : "", RUTA_LISTA: "items", CAMPO_ESTADO: "estado", ESTADOS: "abierto, escalado", SELECTOR: modo === "sel" ? "li.chat" : "" } });
      shown.length = 0;
      const r1 = await m.run();
      const esperado = modo === "red" ? 3 : 4;
      ok(`plantilla (${modo === "red" ? "JSON de la red" : "selector"}): la primera vez avisa cuántos pendientes hay`, r1.ok && shown.some(s => s.includes(`Hay ${esperado} pendiente(s) en el panel`)), shown.join("|") + " || " + r1.steps.map(x => `${x.id}:${x.status}:${String(x.output ?? x.error ?? "").replace(/\s+/g, " ").slice(0, 90)}`).join(" ; "));
      shown.length = 0; const r2 = await m.run();
      ok(`plantilla (${modo === "red" ? "JSON de la red" : "selector"}): si no hay más que la última vez, NO avisa`, r2.ok && !shown.some(s => /Hay \d+ pendiente/.test(s)), JSON.stringify(r2).slice(0, 400) + shown.join("|"));
    }
  } finally {
    srv.close(); otroSrv.close(); eco.close();
  }

  // ================================================================ 7. modo Objetivo: «necesito dato/cuenta» muestra el formulario y retoma al guardarse
  console.log("0.22 · modo Objetivo: formulario de datos");
  {
    const saved: Goal[] = [], prompts2: string[] = []; let t = 0;
    const respuestas = [
      "```objetivo\n" + JSON.stringify({ estado: "pregunta", motivo: "falta el acceso", necesito: [{ tipo: "dato", pregunta: "Necesito el acceso", campos: buenos }] }) + "\n```",
      "```objetivo\n" + JSON.stringify({ estado: "imposible", motivo: "no puedo seguir en esta prueba" }) + "\n```",
      "```objetivo\n" + JSON.stringify({ estado: "seguir", necesito: [{ tipo: "cuenta", servicio: "miapp", para: "el panel", campos: [{ nombre: "MI_APP_TOKEN", secreto: true, sitio: "example.com" }] }] }) + "\n```",
    ];
    const deps = {
      contrato: async () => "CONTRATO", perfil: async () => undefined, preguntar: async (_s: string, p: string) => { prompts2.push(p); const r = respuestas.shift(); if (!r) throw new Error("sin respuestas"); return r; },
      guardarPlantilla: async () => {}, codigoSinAprobar: () => [], pedirAprobacion: async () => true, mcpExiste: () => false, presetsMcp: () => [], agregarMcp: async () => {}, pedirAprobacionMcp: async () => false,
      cuentaLista: () => false, ejecutar: async () => undefined, cancelarEjecucion: () => {}, guardar: (g: Goal) => { saved.push(JSON.parse(JSON.stringify(g))); }, secretos: () => [CLAVE], plantillaActual: () => undefined, siguienteVersion: () => 1,
      ahora: () => t, dormir: async (ms: number) => { t += ms; }, revocadas: () => [], indicacionPendiente: () => undefined,
    };
    const g0 = metaNueva({ text: "Dime si tengo mensajes de soporte en MiApp", modo: "autonomo", maxVueltas: 3 });
    await cumplirObjetivo({ botId: "ob1", goal: g0 }, deps as never);
    const w = saved.at(-1)!;
    ok("«necesito: dato» con campos: el objetivo queda esperando y trae el formulario (sin valores)", w.estado === "esperando" && w.esperaTipo === "pregunta" && w.pedir?.campos.length === 3 && w.pedir.campos[2].secreto === true && !JSON.stringify(w).includes(CLAVE), JSON.stringify(w).slice(0, 400));
    const FO = falsoCtx(path.join(dir, "g5")); const ost = new Store(FO.ctx as never); await ost.migrarPraderas();
    const bo = await ost.addBot({ kind: "robot" });
    const gd = await ost.guardarDatos(w.pedir!, { MI_APP_URL: "https://panel.example.com/#chats", MI_APP_USUARIO: "admin", MI_APP_PASS: CLAVE }, { MI_APP_URL: "bot", MI_APP_USUARIO: "bot", MI_APP_PASS: "bot" }, { botId: bo.id });
    ok("el formulario del objetivo guarda en el bot (entradas, secreto al cofre)", ost.bot(bo.id)!.vars.MI_APP_URL === "https://panel.example.com/#chats" && ost.bot(bo.id)!.vars.MI_APP_PASS === null && FO.sec.get(ost.secretKey(bo.id, "MI_APP_PASS")) === CLAVE);
    await cumplirObjetivo({ botId: "ob1", goal: { ...w, pedir: undefined }, respuesta: `Guardé los datos que pediste:\n${gd.paraIA}` }, deps as never);
    ok("al guardarse retoma solo: la IA recibe lo guardado (valor de lo no secreto, «guardada» de la clave) y nunca el secreto", /Guardé los datos que pediste/.test(prompts2.at(-1)!) && prompts2.at(-1)!.includes("https://panel.example.com/#chats") && /SECRETA, guardada/.test(prompts2.at(-1)!) && !prompts2.at(-1)!.includes(CLAVE) && saved.at(-1)!.pedir === undefined && saved.at(-1)!.estado === "imposible");
    await cumplirObjetivo({ botId: "ob2", goal: metaNueva({ text: "Otra meta", modo: "autonomo", maxVueltas: 3 }) }, deps as never);
    ok("«necesito: cuenta» con campos también muestra el formulario", saved.at(-1)!.estado === "esperando" && saved.at(-1)!.pedir?.campos[0].nombre === "MI_APP_TOKEN", JSON.stringify(saved.at(-1)!).slice(0, 300));
  }
  await db.flush();
}
