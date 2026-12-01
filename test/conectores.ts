/**
 * Pruebas del lote «conectores» (las llama test/harness.ts): cuentas, Telegram, Slack, Discord, Google Sheets y Drive, Notion, GitHub y S3.
 * NADA sale a internet: `globalThis.fetch` se sustituye por un doble que registra cada petición (URL, método, cabeceras, cuerpo) y responde lo que cada prueba necesita.
 * Los servicios reales no se probaron (no hay credenciales): se verifica que lo que sale y lo que se entiende de la respuesta calza con la documentación de cada API.
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as crypto from "node:crypto";
import { validateFlow, MODULE_CATALOG } from "../src/agent/contract";
import { CARDS } from "../src/catalog";
import { SERVICES, SERVICE_IDS, CONN_OPS, CONN_WRITES, opService, isSlackWebhook, isDiscordWebhook, spreadsheetId, driveFolderId, driveFileId, notionId, githubRepo, googleKeyProblem, s3EndpointProblem } from "../src/services";
import { Accounts } from "../src/runner/accounts";
import { runConn, testAccount, telegramPayload, telegramMatches, flattenPage, notionProperty, type ConnEnv, type TgMessage } from "../src/runner/connectors";
import { signJwt, resetGoogleTokens, rowsByHeader, GOOGLE_TOKEN_URL } from "../src/runner/google";
import { signV4, awsEncode } from "../src/runner/s3";
import { FlowRunner } from "../src/runner/engine";
import { Store } from "../src/store";
import type { Bot, ConnStep, FlowTemplate, RunRecord } from "../src/types";
import { prompts, inputs, shown } from "./vscode-stub";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const out = { appendLine: () => {}, append: () => {}, show: () => {} };

// ---------------------------------------------------------------- doble de fetch
interface Req { url: string; method: string; headers: Record<string, string>; body: unknown }
function fake(handler: (r: Req) => Response | Promise<Response>) {
  const calls: Req[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    const headers: Record<string, string> = {}; new Headers(init?.headers).forEach((v, k) => { headers[k] = v; });
    const r: Req = { url: String(url), method: init?.method ?? "GET", headers, body: init?.body }; calls.push(r);
    return handler(r);
  }) as typeof fetch;
  return { calls, restore: () => { globalThis.fetch = orig; } };
}
const J = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const T = (t: string, status = 200) => new Response(t, { status });
const txt = (r: Req) => (typeof r.body === "string" ? r.body : r.body instanceof Uint8Array ? Buffer.from(r.body).toString("utf8") : "");
const js = (r: Req) => JSON.parse(txt(r));
const mkCtx = () => {
  const mem = new Map<string, unknown>(), sec = new Map<string, string>();
  return { sec, ctx: { globalStorageUri: { fsPath: "" }, globalState: { get: (k: string, d: unknown) => (mem.has(k) ? mem.get(k) : d), update: async (k: string, v: unknown) => void mem.set(k, v) },
    secrets: { get: async (k: string) => sec.get(k), store: async (k: string, v: string) => void sec.set(k, v), delete: async (k: string) => void sec.delete(k) } } };
};
async function rejected(p: Promise<unknown>): Promise<string> { try { await p; return "(no falló)"; } catch (e) { return e instanceof Error ? e.message : String(e); } }

export async function conectoresTests(ok: Ok, eq: Eq, tmp: string, root: string) {
  const dir = path.join(tmp, "conectores"); await fs.mkdir(dir, { recursive: true });
  const TOKEN = "123456789:AAH-secreto_del_bot_de_prueba_xyz";
  const HOOK_SLACK = "https://hooks.slack.com/services/T000/B000/SECRETOSLACK1234";
  const HOOK_DISCORD = "https://discord.com/api/webhooks/123456789012345678/SECRETODISCORD-abc_123";
  const rsa = crypto.generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  const SA = { type: "service_account", project_id: "proy", private_key_id: "kid123", private_key: rsa.privateKey, client_email: "bot@proy.iam.gserviceaccount.com" };
  const SA_JSON = JSON.stringify(SA);

  /** Cuentas con todos los servicios listos. */
  async function setup() {
    const { ctx, sec } = mkCtx(), acc = new Accounts(ctx as never);
    await acc.add({ name: "Bot avisos", service: "telegram" }); await acc.setSecret("telegram-bot-avisos", "token", TOKEN);
    await acc.add({ name: "Canal Slack", service: "slack" }); await acc.setSecret("slack-canal-slack", "webhook", HOOK_SLACK);
    await acc.add({ name: "Canal Discord", service: "discord" }); await acc.setSecret("discord-canal-discord", "webhook", HOOK_DISCORD);
    await acc.add({ name: "Planillas", service: "google" }); await acc.setSecret("google-planillas", "key", SA_JSON);
    await acc.add({ name: "Mi Notion", service: "notion" }); await acc.setSecret("notion-mi-notion", "token", "ntn_secreto_de_notion_para_pruebas_1234");
    await acc.add({ name: "Mi GitHub", service: "github" }); await acc.setSecret("github-mi-github", "token", "ghp_secretoGithubParaPruebas1234567890");
    await acc.add({ name: "Respaldos", service: "s3", fields: { endpoint: "https://s3.example.test", region: "us-east-1", bucket: "mi-bucket", accessKey: "AKIAEJEMPLO" } }); await acc.setSecret("s3-respaldos", "secret", "secretoS3ParaPruebas/abcdEFGH1234");
    const env: ConnEnv = { accounts: acc, expand: p => (path.isAbsolute(p) ? p : path.join(dir, p)), log: () => {} };
    const run = (s: Record<string, unknown>) => runConn({ id: "x", kind: "conn", title: "x", ...s } as ConnStep, env);
    return { acc, sec, env, run, ctx };
  }
  const S = await setup();

  // ================================================================ servicios y validaciones puras
  console.log("conectores: servicios, direcciones e ids");
  eq("slack: solo https://hooks.slack.com/services/…", [isSlackWebhook(HOOK_SLACK), isSlackWebhook("http://hooks.slack.com/services/a/b/c"), isSlackWebhook("https://hooks.slack.com.malo.cl/services/a/b/c"), isSlackWebhook("https://evil.test/services/a")], [true, false, false, false]);
  eq("discord: solo discord.com/api/webhooks/<id>/<token>", [isDiscordWebhook(HOOK_DISCORD), isDiscordWebhook("https://discord.com/api/v10/webhooks/123/abc"), isDiscordWebhook("https://discord.com.evil.cl/api/webhooks/1/a"), isDiscordWebhook("https://discord.com/api/webhooks/abc/x")], [true, true, false, false]);
  eq("ids a partir de enlaces: planilla, carpeta, archivo", [spreadsheetId("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp-_/edit#gid=0"), spreadsheetId("1AbCdEfGhIjKlMnOp"), spreadsheetId("hola"), driveFolderId("https://drive.google.com/drive/folders/0B1234567890abcdef?usp=sharing"), driveFolderId("https://drive.google.com/open?id=0B1234567890abcdef"), driveFileId("https://drive.google.com/file/d/1FileId12345678/view")],
    ["1AbCdEfGhIjKlMnOp-_", "1AbCdEfGhIjKlMnOp", "", "0B1234567890abcdef", "0B1234567890abcdef", "1FileId12345678"]);
  eq("notion: id con o sin guiones y desde la URL; github: repo desde la URL", [notionId("https://www.notion.so/ws/Mi-base-0123456789abcdef0123456789abcdef?v=1"), notionId("01234567-89ab-cdef-0123-456789abcdef"), notionId("nada"), githubRepo("https://github.com/mi-org/mi-app.git"), githubRepo("mi-org/mi-app"), githubRepo("mi-org")],
    ["01234567-89ab-cdef-0123-456789abcdef", "01234567-89ab-cdef-0123-456789abcdef", "", "mi-org/mi-app", "mi-org/mi-app", ""]);
  ok("clave de Google: rechaza texto, JSON ajeno y acepta la de cuenta de servicio", !!googleKeyProblem("hola") && !!googleKeyProblem('{"type":"user"}') && googleKeyProblem(SA_JSON) === null);
  ok("S3: https obligatorio salvo localhost; sin usuario dentro", s3EndpointProblem("https://s3.us-east-1.amazonaws.com") === null && s3EndpointProblem("http://localhost:9000") === null && !!s3EndpointProblem("http://s3.malo.cl") && !!s3EndpointProblem("https://u:p@s3.cl") && !!s3EndpointProblem("s3.cl"));
  eq("operación → servicio de la cuenta", [opService("sheets.read"), opService("drive.upload"), opService("telegram.send"), opService("s3.list"), opService("nada.x")], ["google", "google", "telegram", "s3", ""]);

  // ================================================================ cuentas
  console.log("conectores: cuentas");
  {
    const { ctx, sec } = mkCtx(), acc = new Accounts(ctx as never);
    const a = await acc.add({ name: "Bot de avisos", service: "telegram" });
    eq("alta: id legible, sin secretos todavía y queda incompleta", [a.id, (await acc.list()).map(x => [x.name, x.service, x.ready, x.secretsSet])], ["telegram-bot-de-avisos", [["Bot de avisos", "telegram", false, { token: false }]]]);
    ok("no deja repetir el nombre dentro del mismo servicio", /Ya tienes una cuenta/.test(await rejected(acc.add({ name: "bot de AVISOS", service: "telegram" }))));
    ok("pide un nombre", /nombre/.test(await rejected(acc.add({ name: "  ", service: "slack" }))));
    ok("S3 exige sus datos visibles y los valida", /Falta «Endpoint»/.test(await rejected(acc.add({ name: "x", service: "s3", fields: {} }))) && /https/.test(await rejected(acc.add({ name: "x", service: "s3", fields: { endpoint: "http://malo.cl", region: "a-b", bucket: "bucket1", accessKey: "k" } }))));
    ok("un token mal formado se rechaza con un mensaje claro y no se guarda", /no se ve como uno de Telegram/.test(await rejected(acc.setSecret(a.id, "token", "hola"))) && sec.size === 0);
    // el secreto se pide con el cuadro ENMASCARADO del IDE
    inputs.length = 0; prompts.input = () => TOKEN;
    eq("askSecret: lo pide con password:true, lo guarda en SecretStorage y la cuenta queda lista", [await acc.askSecret(a.id, "token"), inputs.map(i => i.password), sec.get(`pradera:account:${a.id}:token`) === TOKEN, (await acc.list())[0].ready], [true, [true], true, true]);
    eq("el estado que ve el webview no trae el valor del secreto", JSON.stringify(await acc.list()).includes("AAH-secreto"), false);
    eq("globalState (datos no secretos) tampoco lo guarda", JSON.stringify(ctx.globalState.get("accounts", [])).includes("AAH-secreto"), false);
    prompts.input = () => undefined;
    eq("cancelar el cuadro no cambia nada", [await acc.askSecret(a.id, "token"), sec.get(`pradera:account:${a.id}:token`) === TOKEN], [false, true]);
    // resolver
    const r = await acc.resolve("", "telegram");
    eq("resolve: vacío = la única cuenta del servicio; trae su secreto", [r.account.id, r.secrets.token === TOKEN], [a.id, true]);
    eq("resolve por nombre sin importar mayúsculas", (await acc.resolve("BOT DE avisos", "telegram")).account.id, a.id);
    ok("resolve: cuenta que no existe → mensaje con dónde crearla", /No encuentro la cuenta «otra» de Telegram/.test(await rejected(acc.resolve("otra", "telegram"))));
    ok("resolve: sin cuentas del servicio → mensaje de Tools y MCP → Cuentas", /No tienes ninguna cuenta de Slack\. Créala en Tools y MCP → Cuentas/.test(await rejected(acc.resolve("", "slack"))));
    await acc.add({ name: "Otro bot", service: "telegram" });
    ok("resolve: varias cuentas y ninguna elegida → pide elegir", /Hay varias cuentas de Telegram \(Bot de avisos, Otro bot\)/.test(await rejected(acc.resolve("", "telegram"))));
    ok("resolve: cuenta sin secreto → dice cuál falta", /le falta «Token del bot»/.test(await rejected(acc.resolve("Otro bot", "telegram"))));
    ok("secretsOf: incluye el token y su parte secreta (para ocultarlo en el historial)", (await acc.secretsOf("Bot de avisos", "telegram")).includes(TOKEN) && (await acc.secretsOf("Bot de avisos", "telegram")).includes("AAH-secreto_del_bot_de_prueba_xyz"));
    // google: el correo se llena solo y la clave se pide por archivo o pegada
    const g = await acc.add({ name: "G", service: "google" });
    prompts.pick = () => ({ label: "Pegar el contenido del JSON" }); prompts.input = () => SA_JSON;
    await acc.askSecret(g.id, "key");
    eq("google: al cargar la clave queda el correo de la cuenta de servicio como dato visible", [(await acc.list()).find(x => x.id === g.id)?.fields.email, (await acc.list()).find(x => x.id === g.id)?.ready], [SA.client_email, true]);
    const secs = await acc.secretsOf(g.id, "google");
    ok("google: se ocultan la clave completa, la private_key y su id", secs.includes(SA_JSON) && secs.includes(SA.private_key) && secs.includes("kid123"));
    const keyFile = path.join(dir, "clave.json"); await fs.writeFile(keyFile, SA_JSON);
    const g2 = await acc.add({ name: "G2", service: "google" });
    prompts.pick = () => ({ label: "Elegir el archivo .json…" }); prompts.open = () => [{ fsPath: keyFile }];
    eq("google: también se puede elegir el archivo .json", [await acc.askSecret(g2.id, "key"), (await acc.resolve(g2.id, "google")).account.fields.email], [true, SA.client_email]);
    prompts.pick = undefined; prompts.open = undefined; prompts.input = undefined;
    await acc.remove(a.id);
    eq("baja: se borran también sus secretos", [[...sec.keys()].some(k => k.includes(a.id)), (await acc.list()).some(x => x.id === a.id)], [false, false]);
  }

  // ================================================================ Telegram
  console.log("conectores: Telegram");
  {
    const f = fake(() => J({ ok: true, result: { message_id: 77, chat: { id: 555 } } }));
    try {
      const r = await S.run({ op: "telegram.send", account: "", chat: "555", text: "Hola <b>mundo</b>", format: "HTML" });
      const q = f.calls[0];
      eq("enviar: URL con el token, POST JSON y cuerpo exacto", [q.url, q.method, q.headers["content-type"], js(q)], [`https://api.telegram.org/bot${TOKEN}/sendMessage`, "POST", "application/json", { chat_id: "555", text: "Hola <b>mundo</b>", parse_mode: "HTML" }]);
      eq("enviar: devuelve id del mensaje y del chat", r, { ok: true, messageId: 77, chatId: 555 });
      await S.run({ op: "telegram.send", chat: "@micanal", text: "x".repeat(5000) });
      eq("enviar: texto cortado a 4096 y canal @nombre aceptado", [js(f.calls[1]).text.length, js(f.calls[1]).chat_id, "parse_mode" in js(f.calls[1])], [4096, "@micanal", false]);
      ok("enviar: chat inválido o mensaje vacío fallan sin llamar a Telegram", /usa el número del chat/.test(await rejected(S.run({ op: "telegram.send", chat: "mi amigo", text: "x" }))) && /mensaje de Telegram está vacío/.test(await rejected(S.run({ op: "telegram.send", chat: "1", text: "  " }))) && f.calls.length === 2);
      ok("enviar: modo de formato desconocido", /Modo de formato desconocido/.test(await rejected(S.run({ op: "telegram.send", chat: "1", text: "x", format: "Markdown" }))));
      // archivos
      await fs.writeFile(path.join(dir, "foto.png"), Buffer.from([137, 80, 78, 71])); await fs.writeFile(path.join(dir, "datos.csv"), "a,b\n1,2");
      await S.run({ op: "telegram.file", chat: "555", path: "foto.png", caption: "mira" });
      const fd = f.calls[f.calls.length - 1].body as FormData;
      eq("foto: sendPhoto multipart con chat_id, caption y el archivo", [f.calls[f.calls.length - 1].url.endsWith("/sendPhoto"), fd instanceof FormData, fd.get("chat_id"), fd.get("caption"), (fd.get("photo") as File).name, (fd.get("photo") as File).size], [true, true, "555", "mira", "foto.png", 4]);
      const r2 = await S.run({ op: "telegram.file", chat: "555", path: "datos.csv" }) as { enviado_como: string };
      eq("archivo no imagen: sendDocument", [f.calls[f.calls.length - 1].url.endsWith("/sendDocument"), (f.calls[f.calls.length - 1].body as FormData).get("document") instanceof Blob, r2.enviado_como], [true, true, "document"]);
      ok("archivo que no existe: mensaje claro", /No encuentro el archivo/.test(await rejected(S.run({ op: "telegram.file", chat: "1", path: "nada.png" }))));
    } finally { f.restore(); }
    // errores de la API en español, sin filtrar el token
    const errs: Array<[number, unknown, RegExp]> = [[401, { ok: false, error_code: 401, description: "Unauthorized" }, /no reconoce el token de la cuenta «Bot avisos».*Cuentas/], [404, { ok: false, description: "Not Found" }, /no reconoce el token/],
      [400, { ok: false, description: "Bad Request: chat not found" }, /no encuentra ese chat/], [403, { ok: false, description: "Forbidden: bot was blocked by the user" }, /no puede escribir/], [409, { ok: false, description: "Conflict" }, /otro programa ya está leyendo/],
      [429, { ok: false, description: "Too Many Requests", parameters: { retry_after: 12 } }, /espera 12 s/], [400, { ok: false, description: "Bad Request: can't parse entities: x" }, /formato del mensaje no es válido/]];
    for (const [st, body, re] of errs) { const g = fake(() => J(body, st)); try { const m = await rejected(S.run({ op: "telegram.send", chat: "1", text: "x" })); ok(`error ${st} → «${m.slice(0, 60)}…»`, re.test(m) && !m.includes(TOKEN)); } finally { g.restore(); } }
    { const g = fake(() => { throw Object.assign(new TypeError("fetch failed"), { cause: { code: `ENOTFOUND api.telegram.org/bot${TOKEN}` } }); }); try { const m = await rejected(S.run({ op: "telegram.send", chat: "1", text: "x" })); ok("sin internet: mensaje claro y el token no se cuela", /No pude conectar con Telegram/.test(m) && !m.includes(TOKEN), m); } finally { g.restore(); } }
    // probar la cuenta: getMe
    const g = fake(() => J({ ok: true, result: { username: "mi_bot", first_name: "Mi Bot" } }));
    try { const a = await S.acc.resolve("", "telegram"); eq("Probar: getMe, sin enviar mensajes", [await testAccount(a.account, a.secrets), g.calls.map(c => c.url.split("/").pop())], ["Conectada: el bot es @mi_bot (Mi Bot). Para que te escriba, abre el bot en Telegram y pulsa Iniciar.", ["getMe"]]); } finally { g.restore(); }

    // payload y filtro del disparador
    const msg: TgMessage = { message_id: 9, date: 1_800_000_000, text: "/estado@mi_bot hoy mismo", chat: { id: -100123, type: "supergroup", title: "Equipo", username: "equipo" }, from: { id: 42, first_name: "Ana", last_name: "Pérez", username: "anap" } };
    const p = telegramPayload(msg);
    eq("payload: comando, argumentos, quién y de dónde", [p.command, p.args, p.from, p.username, p.chatId, p.chatTitle, p.fromId, p.messageId, p.date], ["/estado", "hoy mismo", "Ana Pérez", "anap", "-100123", "Equipo", "42", 9, new Date(1_800_000_000_000).toISOString()]);
    eq("payload: texto normal no es comando; foto usa su caption", [telegramPayload({ message_id: 1, text: "hola que tal", chat: { id: 1 } }).command, telegramPayload({ message_id: 1, caption: "mi foto", photo: [{ file_id: "a" }, { file_id: "b" }], chat: { id: 1 } })], ["", { text: "mi foto", chatId: "1", chatTitle: "", chatType: "", from: "", username: "", fromId: "", messageId: 1, date: "", command: "", args: "", fileId: "b", fileName: "" }]);
    eq("filtro: por chat (id o @usuario), por comando (con @bot y argumentos) y por palabra", [telegramMatches(msg, "-100123", ""), telegramMatches(msg, "@Equipo", ""), telegramMatches(msg, "999", ""), telegramMatches(msg, "", "/estado"), telegramMatches(msg, "", "/est"), telegramMatches({ ...msg, text: "pedido 12", chat: { id: 1 } }, "", "Pedido"), telegramMatches({ ...msg, from: { is_bot: true } }, "", "")], [true, true, false, true, false, true, false]);
  }

  // ================================================================ Telegram: disparador (sondeo con offset)
  console.log("conectores: Telegram, el disparador escucha y corre una vez por mensaje");
  {
    const { ctx, sec } = mkCtx(), acc = new Accounts(ctx as never);
    await acc.add({ name: "Bot", service: "telegram" }); await acc.setSecret("telegram-bot", "token", TOKEN);
    const tpl = { schema: "pradera.flow/1", id: "tg", name: "tg", version: 1, steps: [{ id: "t", kind: "trigger", title: "msg", trigger: "telegram", account: "", chat: "", prefix: "{{vars.PREFIJO}}" }, { id: "s1", kind: "logic", title: "dato", op: "set", value: "{{trigger.message.from}}|{{trigger.message.text}}|{{trigger.message.chatId}}|{{trigger.message.args}}", saveAs: "salida" }] } as unknown as FlowTemplate;
    ok("la plantilla con disparador de Telegram valida", validateFlow(tpl) === null);
    const store = new Store({ ...ctx, globalStorageUri: { fsPath: path.join(dir, "tg-store") }, secrets: ctx.secrets } as never);
    await store.saveTemplates([tpl]);
    const bot = await store.addBot({ kind: "robot", name: "Bolt", template: { id: "tg", version: 1 }, vars: { PREFIJO: "" } });
    const runner = new FlowRunner(store, { run: async () => "[]" } as never, out as never, path.join(dir, "tg-run"), undefined, undefined, { autoPoll: false }, acc);
    await runner.hooksReady;
    // servidor de mentira que se comporta como getUpdates: entrega lo pendiente desde `offset` y olvida lo confirmado
    let pending: Array<{ update_id: number; message: TgMessage }> = [], nextId = 100;
    const say = (text: string, chat = 1, from = "Ana") => pending.push({ update_id: nextId++, message: { message_id: nextId, date: 1_800_000_000, text, chat: { id: chat }, from: { id: 7, first_name: from } } });
    const f = fake(r => { const b = js(r) as { offset?: number }; if (b.offset !== undefined) pending = pending.filter(u => u.update_id >= b.offset!); return J({ ok: true, result: pending }); });
    const history = async (n: number): Promise<RunRecord[]> => { for (let i = 0; i < 300; i++) { const r = await store.runs(bot.id); if (r.length >= n && !runner.isRunning(bot.id)) { await sleep(20); if (!runner.isRunning(bot.id)) return store.runs(bot.id); } await sleep(10); } return store.runs(bot.id); };
    try {
      say("mensaje viejo 1"); say("mensaje viejo 2");
      eq("primera revisión: lo pendiente queda como visto y no corre nada", [await runner.pollTelegram(bot.id, "principal"), (await store.runs(bot.id)).length], [0, 0]);
      const offFile = path.join(dir, "tg-run", "vistos", `tg-${bot.id}-principal.json`);
      eq("el offset quedó en disco (último id + 1)", JSON.parse(await fs.readFile(offFile, "utf8")).offset, 102);
      eq("sin novedades: nada", await runner.pollTelegram(bot.id, "principal"), 0);
      say("hola desde Telegram", 5, "Beto"); say("/pedido 3 pizzas", 5, "Beto");
      eq("dos mensajes nuevos: una ejecución por cada uno, en orden", await runner.pollTelegram(bot.id, "principal"), 2);
      const h = await history(2);
      eq("{{trigger.message.*}} llega a las tarjetas (más nueva primero)", h.map(r => [r.trigger, r.ok, r.steps[r.steps.length - 1].output]), [["telegram", true, "Beto|/pedido 3 pizzas|5|3 pizzas"], ["telegram", true, "Beto|hola desde Telegram|5|"]]);
      eq("el offset avanzó: revisar otra vez no repite ningún mensaje", [await runner.pollTelegram(bot.id, "principal"), (await store.runs(bot.id)).length], [0, 2]);
      ok("la petición lleva offset, timeout y solo pide «message»", (() => { const b = js(f.calls[f.calls.length - 1]); return b.offset === 104 && b.timeout === 0 && JSON.stringify(b.allowed_updates) === '["message"]'; })());
      // filtro por prefijo: se descartan los otros, pero igual se consumen (no vuelven)
      await store.updateBot({ id: bot.id, vars: { PREFIJO: "/pedido" } });
      say("charla"); say("/pedido 1 cafe", 9); say("otra charla");
      eq("con prefijo «/pedido» solo corre el que calza", await runner.pollTelegram(bot.id, "principal"), 1);
      eq("los que no calzaron se consumieron (no se acumulan)", [await runner.pollTelegram(bot.id, "principal"), pending.length], [0, 0]);
      // lista de chats permitidos: sin lista avisa (una sola vez) y responde a cualquiera; con lista descarta los demás chats y lo deja en el registro
      // (con un bot aparte: el historial de cada bot tiene tope y los demás conteos de esta prueba dependen de él)
      {
        const lg: string[] = [], rl = new FlowRunner(store, { run: async () => "[]" } as never, { ...out, appendLine: (l: string) => { lg.push(l); } } as never, path.join(dir, "tg-run-lista"), undefined, undefined, { autoPoll: false }, acc);
        const bl = await store.addBot({ kind: "robot", name: "Lista", template: { id: "tg", version: 1 }, vars: { PREFIJO: "/pedido" } });
        try {
          await rl.pollTelegram(bl.id, "principal");                                  // primera revisión: toma nota de lo pendiente
          say("/pedido sin lista", 6); const first = await rl.pollTelegram(bl.id, "principal"); const second = await rl.pollTelegram(bl.id, "principal");
          eq("sin lista de chats: responde a cualquiera y avisa en el registro UNA sola vez", [first, second, lg.filter(l => /AVISO.*Chats permitidos.*CUALQUIER persona/.test(l)).length], [1, 0, 1]);
          const withList = { ...tpl, steps: [{ ...tpl.steps[0], chats: "5, 77" }, ...tpl.steps.slice(1)] };
          ok("la plantilla con «chats» valida", validateFlow(withList) === null);
          await store.saveTemplates([withList]); lg.length = 0;
          say("/pedido a", 5); say("/pedido b", 6); say("/pedido c", 77); say("/pedido d", 6);
          eq("con lista «5, 77»: corre por los de esos chats y descarta los otros", await rl.pollTelegram(bl.id, "principal"), 2);
          ok("lo descartado queda anotado (chat y cantidad, sin el texto) y ya no hay aviso", lg.some(l => /2 mensaje\(s\) de chats no permitidos descartados \(chat 6\)/.test(l)) && !lg.some(l => /AVISO/.test(l) || /pedido b/.test(l)), lg.join(" | "));
          eq("lo descartado se consumió: no vuelve en la vuelta siguiente", [await rl.pollTelegram(bl.id, "principal"), pending.length], [0, 0]);
        } finally { rl.dispose(); await store.saveTemplates([tpl]); await store.removeBot(bl.id); }
      }
      // dormido
      await store.updateBot({ id: bot.id, asleep: true }); say("/pedido x");
      eq("bot dormido: no escucha ni corre", [await runner.pollTelegram(bot.id, "principal"), pending.length], [0, 1]);
      await store.updateBot({ id: bot.id, asleep: false });
      // más de 20 de golpe: se reparten sin perder ninguno
      pending = []; for (let i = 0; i < 25; i++) say(`/pedido n${i}`);
      const a = await runner.pollTelegram(bot.id, "principal"), b = await runner.pollTelegram(bot.id, "principal");
      const c3 = await runner.pollTelegram(bot.id, "principal");
      eq("25 mensajes juntos: 20 + 5, ninguno se pierde ni se repite", [a, b, c3, pending.length], [20, 5, 0, 0]);
      // errores: el sondeo no se cae y el estado no avanza
      f.restore();
      const g = fake(() => J({ ok: false, error_code: 409, description: "Conflict: terminated by other getUpdates request" }, 409));
      try { eq("error de Telegram en el sondeo: devuelve 0 sin romper", await runner.pollTelegram(bot.id, "principal"), 0); ok("con strict el error se propaga en español", /otro programa ya está leyendo/.test(await rejected(runner.pollTelegram(bot.id, "principal", 0, true)))); } finally { g.restore(); }
      // otra cuenta = otra primera vez
      await acc.add({ name: "Bot 2", service: "telegram" }); await acc.setSecret("telegram-bot-2", "token", "987654321:BBH-otro_token_de_prueba_largo_abc");
      eq("el agendador sabe qué escuchar", [runner.agenda.telegram], [[]]);   // autoPoll apagado en pruebas
      // el bucle real: escucha solo, toma nota de lo pendiente al partir y luego corre por cada mensaje; al dormir el bot o apagar, se detiene
      await acc.remove("telegram-bot-2"); pending = []; say("/pedido viejo");
      const h2 = fake(r => { const b = js(r) as { offset?: number }; if (b.offset !== undefined) pending = pending.filter(u => u.update_id >= b.offset!); return J({ ok: true, result: pending }); });
      const logs: string[] = []; const live = new FlowRunner(store, { run: async () => "[]" } as never, { ...out, appendLine: (l: string) => { logs.push(l); } } as never, path.join(dir, "tg-run-live"), undefined, undefined, {}, acc);
      try {
        ok("con el bot despierto el agendador escucha Telegram", live.agenda.telegram.length === 1, JSON.stringify(live.agenda));
        const seen = new Set((await store.runs(bot.id)).map(x => x.id));
        const fresh = async () => (await store.runs(bot.id)).filter(x => !seen.has(x.id));      // solo las ejecuciones NUEVAS de este bot: el historial se recorta a 30 y contar el total no sirve
        // espera por CONDICIÓN, no por tiempo: el bucle debe haber hecho su «primera revisión» antes de que llegue el mensaje (si no, el mensaje quedaría como ya visto, que es lo correcto por diseño); bajo carga tarda más de 700 ms
        for (let i = 0; i < 1500 && !logs.some(l => /primera revisión/.test(l)); i++) await sleep(20);
        ok("el bucle hizo su primera revisión", logs.some(l => /primera revisión/.test(l)), logs.join(" | "));
        eq("lo que ya estaba pendiente al partir no corre", (await fresh()).length, 0);
        say("/pedido 2 cafes", 8, "Carla");
        let nuevas = await fresh(); for (let i = 0; i < 1500 && !nuevas.length; i++) { await sleep(20); nuevas = await fresh(); }
        if (!nuevas.length) console.log("    registro del bucle: " + logs.slice(-14).join(" | ").slice(0, 2500));
        eq("un mensaje que llega después corre solo, una vez, sin que nadie pulse nada", [nuevas.length, nuevas[0]?.steps.at(-1)?.output], [1, "Carla|/pedido 2 cafes|8|2 cafes"]);
        await sleep(900);
        eq("y no se repite en las vueltas siguientes", (await fresh()).length, 1);
        await store.updateBot({ id: bot.id, asleep: true });
        ok("al dormir el bot deja de escuchar", live.agenda.telegram.length === 0);
      } finally { live.dispose(); h2.restore(); }
    } finally { f.restore(); runner.dispose(); }
  }

  // ================================================================ Slack y Discord
  console.log("conectores: Slack y Discord");
  {
    const f = fake(() => T("ok"));
    try {
      const r = await S.run({ op: "slack.send", account: "Canal Slack", text: "Hola *equipo*", heading: "Aviso" });
      eq("slack: POST JSON a la URL del webhook, con título como encabezado y el texto como sección", [f.calls[0].url, f.calls[0].method, js(f.calls[0]), r], [HOOK_SLACK, "POST", { text: "Hola *equipo*", blocks: [{ type: "header", text: { type: "plain_text", text: "Aviso" } }, { type: "section", text: { type: "mrkdwn", text: "Hola *equipo*" } }] }, { ok: true }]);
      await S.run({ op: "slack.send", text: "x", blocks: '[{"type":"divider"}]' });
      eq("slack: bloques propios reemplazan al título", js(f.calls[1]), { text: "x", blocks: [{ type: "divider" }] });
      await S.run({ op: "slack.send", text: "solo texto" });
      eq("slack: sin título ni bloques va solo el texto", js(f.calls[2]), { text: "solo texto" });
      ok("slack: bloques que no son lista, y mensaje vacío, fallan antes de enviar", /lista JSON de bloques/.test(await rejected(S.run({ op: "slack.send", text: "x", blocks: '{"a":1}' }))) && /vacío/.test(await rejected(S.run({ op: "slack.send", text: " " }))) && f.calls.length === 3);
    } finally { f.restore(); }
    // la URL se valida también al usar la cuenta (por si alguien la cambió a mano)
    { const { ctx } = mkCtx(), acc = new Accounts(ctx as never); await acc.add({ name: "S", service: "slack" }); (ctx.secrets as { store(k: string, v: string): Promise<void> }).store("pradera:account:slack-s:webhook", "https://evil.test/hook");
      const m = await rejected(runConn({ id: "x", kind: "conn", title: "x", op: "slack.send", text: "x" } as ConnStep, { accounts: acc, expand: p => p, log: () => {} })); ok("slack: una URL que no es de hooks.slack.com no se llama nunca", /no es un webhook entrante de Slack/.test(m), m); }
    for (const [st, body, re] of [[404, "no_service", /no reconoce el webhook.*revocado/], [400, "invalid_payload", /no aceptó el mensaje/], [500, "x", /problema de su lado/]] as Array<[number, string, RegExp]>) { const g = fake(() => T(body, st)); try { const m = await rejected(S.run({ op: "slack.send", text: "x" })); ok(`slack error ${st}`, re.test(m) && !m.includes("SECRETOSLACK"), m); } finally { g.restore(); } }
    const d = fake(() => J({ id: "999" }));
    try {
      const r = await S.run({ op: "discord.send", content: "Listo", username: "Pradera", embedTitle: "Deploy", embedText: "Todo bien", color: "#5865F2", link: "https://ejemplo.cl" });
      eq("discord: POST con ?wait=true y cuerpo con nombre, contenido y tarjeta (color a entero)", [d.calls[0].url, js(d.calls[0]), r], [`${HOOK_DISCORD}?wait=true`, { content: "Listo", username: "Pradera", embeds: [{ title: "Deploy", description: "Todo bien", color: 0x5865f2, url: "https://ejemplo.cl" }] }, { ok: true, id: "999" }]);
      await S.run({ op: "discord.send", content: "y".repeat(3000) });
      eq("discord: contenido cortado a 2000", js(d.calls[1]).content.length, 2000);
      ok("discord: vacío falla; sin tarjeta no manda embeds", /vacío/.test(await rejected(S.run({ op: "discord.send", content: "" }))) && !("embeds" in js(d.calls[1])));
    } finally { d.restore(); }
    { const g = fake(() => J({ message: "Unknown Webhook", code: 10015 }, 404)); try { ok("discord 404: el webhook ya no existe", /Discord no reconoce el webhook/.test(await rejected(S.run({ op: "discord.send", content: "x" })))); } finally { g.restore(); } }
    // probar: no envían nada
    { const g = fake(() => T("no_text", 400)); try { const a = await S.acc.resolve("", "slack"); ok("Probar Slack: manda un cuerpo vacío y entiende «no_text» como webhook válido (sin publicar nada)", /existe y Slack lo reconoce/.test(await testAccount(a.account, a.secrets)) && g.calls[0].body === "{}"); } finally { g.restore(); } }
    { const g = fake(() => J({ name: "Avisos", channel_id: "1" })); try { const a = await S.acc.resolve("", "discord"); ok("Probar Discord: GET al webhook (no publica)", /webhook «Avisos»/.test(await testAccount(a.account, a.secrets)) && g.calls[0].method === "GET"); } finally { g.restore(); } }
  }

  // ================================================================ Google: JWT
  console.log("conectores: Google, JWT de la cuenta de servicio");
  {
    const jwt = signJwt(SA, "https://www.googleapis.com/auth/spreadsheets", 1_800_000_000_000);
    const [h, c, sig] = jwt.split("."), dec = (x: string) => JSON.parse(Buffer.from(x, "base64url").toString("utf8"));
    eq("JWT: cabecera RS256/JWT con kid", dec(h), { alg: "RS256", typ: "JWT", kid: "kid123" });
    eq("JWT: iss, scope, aud, iat y exp a 1 hora", dec(c), { iss: SA.client_email, scope: "https://www.googleapis.com/auth/spreadsheets", aud: GOOGLE_TOKEN_URL, iat: 1_800_000_000, exp: 1_800_003_600 });
    ok("JWT: la firma verifica con la clave PÚBLICA (RSA-SHA256)", crypto.createVerify("RSA-SHA256").update(`${h}.${c}`).verify(rsa.publicKey, Buffer.from(sig, "base64url")));
    ok("JWT: no verifica con otra clave ni con el contenido alterado", !crypto.createVerify("RSA-SHA256").update(`${h}.${c}x`).verify(rsa.publicKey, Buffer.from(sig, "base64url")) && !crypto.createVerify("RSA-SHA256").update(`${h}.${c}`).verify(crypto.generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } }).publicKey, Buffer.from(sig, "base64url")));
    // token: se pide una vez y se reutiliza hasta que expira
    resetGoogleTokens();
    const f = fake(r => (r.url === GOOGLE_TOKEN_URL ? J({ access_token: "tok-1", expires_in: 3600 }) : J({ values: [["a"], ["1"]] })));
    try {
      await S.run({ op: "sheets.read", sheet: "1AbCdEfGhIjKlMnOp" }); await S.run({ op: "sheets.read", sheet: "1AbCdEfGhIjKlMnOp" });
      const tk = f.calls.filter(c => c.url === GOOGLE_TOKEN_URL);
      const form = new URLSearchParams(txt(tk[0]));
      eq("token: una sola petición para dos usos (caché), POST form con grant_type y assertion", [tk.length, tk[0].method, tk[0].headers["content-type"], form.get("grant_type"), (form.get("assertion") ?? "").split(".").length], [1, "POST", "application/x-www-form-urlencoded", "urn:ietf:params:oauth:grant-type:jwt-bearer", 3]);
      ok("token: las llamadas a Sheets llevan Authorization: Bearer", f.calls.filter(c => c.url !== GOOGLE_TOKEN_URL).every(c => c.headers.authorization === "Bearer tok-1"));
    } finally { f.restore(); }
    // 401 con el token en caché → se pide uno nuevo y se reintenta una vez
    { resetGoogleTokens(); let n = 0; const g = fake(r => (r.url === GOOGLE_TOKEN_URL ? J({ access_token: `tok-${++n}`, expires_in: 3600 }) : r.headers.authorization === "Bearer tok-2" ? J({ values: [["a"], ["1"]] }) : J({ error: { message: "expired" } }, 401)));
      try { const r = await S.run({ op: "sheets.read", sheet: "1AbCdEfGhIjKlMnOp" }); eq("si Google responde 401 renueva el token y reintenta", [r, n], [[{ a: "1" }], 2]); } finally { g.restore(); } }
    { resetGoogleTokens(); const g = fake(() => J({ error: "invalid_grant", error_description: "Invalid JWT Signature." }, 400));
      try { const m = await rejected(S.run({ op: "sheets.read", sheet: "1AbCdEfGhIjKlMnOp" })); ok("clave revocada: mensaje claro, sin la clave", /no aceptó la clave de la cuenta «Planillas».*revocada/.test(m) && !m.includes(rsa.privateKey.slice(40, 90)), m); } finally { g.restore(); } }
  }

  // ================================================================ Google Sheets
  console.log("conectores: Google Sheets");
  {
    const SID = "1AbCdEfGhIjKlMnOp-_", base = `https://sheets.googleapis.com/v4/spreadsheets/${SID}`;
    eq("filas por cabecera: repetidas con sufijo, vacías con nombre, filas cortas rellenadas y filas vacías fuera", rowsByHeader([["Nombre", "Monto", "Nombre", ""], ["Ana", "$ 1.000", "x"], [], ["", "", "", ""], ["Beto", "5", "y", "z", "extra"]]),
      [{ Nombre: "Ana", Monto: "$ 1.000", Nombre_2: "x", columna_4: "", columna_5: "" }, { Nombre: "Beto", Monto: "5", Nombre_2: "y", columna_4: "z", columna_5: "extra" }]);
    let sheet: string[][] = [["Fecha", "Cliente", "Monto"], ["2026-11-01", "Ana", "1000"], ["2026-11-02", "Beto", "2000"]];
    const f = fake(r => {
      if (r.url === GOOGLE_TOKEN_URL) return J({ access_token: "tok-s", expires_in: 3600 });
      if (r.method === "GET") return J({ values: r.url.includes("A1%3AZZ1") ? sheet.slice(0, 1) : sheet });
      if (r.url.includes(":append")) return J({ updates: { updatedRange: "Registro!A4:C4", updatedRows: 1 } });
      return J({ totalUpdatedCells: 1 });
    });
    try {
      resetGoogleTokens();
      const rows = await S.run({ op: "sheets.read", sheet: `https://docs.google.com/spreadsheets/d/${SID}/edit`, range: "Registro Ventas" });
      eq("leer: GET values con la pestaña entre comillas y las filas como objetos", [f.calls[1].url, f.calls[1].method, rows], [`${base}/values/${encodeURIComponent("'Registro Ventas'")}?majorDimension=ROWS`, "GET", [{ Fecha: "2026-11-01", Cliente: "Ana", Monto: "1000" }, { Fecha: "2026-11-02", Cliente: "Beto", Monto: "2000" }]]);
      eq("leer: un rango A1 se usa tal cual y limit corta", [(await S.run({ op: "sheets.read", sheet: SID, range: "Ventas!A1:C10", limit: 1 }) as unknown[]).length, decodeURIComponent(f.calls[f.calls.length - 1].url.split("/values/")[1].split("?")[0])], [1, "Ventas!A1:C10"]);
      ok("leer: sin planilla → pide la dirección", /Falta la planilla/.test(await rejected(S.run({ op: "sheets.read", sheet: "" }))));
      // agregar: mapea por cabecera (sin importar mayúsculas), ignora lo que no existe
      f.calls.length = 0;
      const r = await S.run({ op: "sheets.append", sheet: SID, range: "Registro", rows: JSON.stringify([{ cliente: "Carla", MONTO: 3500, Fecha: "2026-11-03", extra: "no existe" }, { Cliente: "=HYPERLINK(\"x\")", Monto: "7" }]) }) as Record<string, unknown>;
      const ap = f.calls.find(c => c.url.includes(":append"))!;
      eq("agregar: POST :append con RAW + INSERT_ROWS y cada dato en la columna de su nombre", [ap.method, ap.url.startsWith(`${base}/values/${encodeURIComponent("'Registro'!A1")}:append?`), ap.url.includes("valueInputOption=RAW"), ap.url.includes("insertDataOption=INSERT_ROWS"), js(ap)], ["POST", true, true, true, { majorDimension: "ROWS", values: [["2026-11-03", "Carla", 3500], ["", "=HYPERLINK(\"x\")", "7"]] }]);
      eq("agregar: resultado con cantidad, rango y columnas ignoradas (y una fórmula queda como texto, no se evalúa)", [r.agregadas, r.cabecera_creada, r.rango, r.columnas_ignoradas], [2, false, "Registro!A4:C4", ["extra"]]);
      // hoja vacía: se crea la cabecera con las llaves de las filas
      sheet = []; f.calls.length = 0;
      const r2 = await S.run({ op: "sheets.append", sheet: SID, rows: [{ a: 1, b: "x" }, { a: 2, c: true }] }) as Record<string, unknown>;
      eq("agregar a hoja vacía: crea la cabecera con todas las columnas y luego las filas", [js(f.calls.find(c => c.url.includes(":append"))!).values, r2.cabecera_creada, decodeURIComponent(f.calls.find(c => c.url.includes(":append"))!.url.split("/values/")[1].split(":append")[0])], [[["a", "b", "c"], [1, "x", ""], [2, "", true]], true, "A1"]);
      eq("agregar: lista vacía no llama a Google", [(await S.run({ op: "sheets.append", sheet: SID, rows: "[]" }) as { agregadas: number }).agregadas, f.calls.length], [0, f.calls.length]);
      ok("agregar: filas que no son objetos → mensaje", /deben ser objetos/.test(await rejected(S.run({ op: "sheets.append", sheet: SID, rows: "[1,2]" }))));
      // actualizar por clave
      sheet = [["id", "Estado", "Monto"], ["A1", "Pendiente", "10"], ["B2", "Pendiente", "20"]]; f.calls.length = 0;
      const u = await S.run({ op: "sheets.update", sheet: SID, range: "Pedidos", key: "ID", keyValue: " b2 ", values: { estado: "Entregado", Monto: 25 } }) as Record<string, unknown>;
      const bu = f.calls.find(c => c.url.endsWith("/values:batchUpdate"))!;
      eq("actualizar: encuentra la fila por la columna clave y manda batchUpdate RAW a sus celdas", [u, js(bu)], [{ encontrada: true, actualizada: true, agregada: false, fila: 3, cambios: 2 }, { valueInputOption: "RAW", data: [{ range: "'Pedidos'!B3", values: [["Entregado"]] }, { range: "'Pedidos'!C3", values: [[25]] }] }]);
      eq("actualizar: clave inexistente → no toca nada; con «crear» agrega la fila", [await S.run({ op: "sheets.update", sheet: SID, range: "Pedidos", key: "id", keyValue: "ZZ", values: { Estado: "x" } }), f.calls.filter(c => c.url.endsWith("values:batchUpdate")).length], [{ encontrada: false, actualizada: false, agregada: false }, 1]);
      const cr = await S.run({ op: "sheets.update", sheet: SID, range: "Pedidos", key: "id", keyValue: "ZZ", values: { Estado: "Nuevo" }, create: "true" });
      eq("actualizar con crear: la fila nueva lleva la clave y los valores", [cr, js(f.calls.filter(c => c.url.includes(":append")).pop()!).values], [{ encontrada: false, actualizada: false, agregada: true }, [["ZZ", "Nuevo", ""]]]);
      ok("actualizar: columna que no existe lista las que hay", /No existe la columna «correo» en la hoja \(tiene: id, Estado, Monto\)/.test(await rejected(S.run({ op: "sheets.update", sheet: SID, key: "correo", keyValue: "x", values: { Estado: "x" } }))) && /No existen estas columnas en la hoja: Nota/.test(await rejected(S.run({ op: "sheets.update", sheet: SID, key: "id", keyValue: "A1", values: { Nota: "x" } }))));
    } finally { f.restore(); }
    // errores de Google en español, con el correo con quien compartir
    const errs: Array<[number, unknown, RegExp]> = [[404, { error: { code: 404, message: "Requested entity was not found." } }, /COMPARTE la planilla con bot@proy\.iam\.gserviceaccount\.com/], [403, { error: { code: 403, status: "PERMISSION_DENIED", message: "The caller does not have permission" } }, /COMPARTE la planilla con bot@proy/],
      [400, { error: { code: 400, message: "Unable to parse range: Nada!A1" } }, /No encontré esa pestaña o rango/], [403, { error: { code: 403, message: "Google Sheets API has not been used in project 1 before or it is disabled." } }, /API de Google no está activada/], [429, { error: { message: "quota" } }, /ir más despacio/]];
    for (const [st, body, re] of errs) { resetGoogleTokens(); const g = fake(r => (r.url === GOOGLE_TOKEN_URL ? J({ access_token: "t", expires_in: 3600 }) : J(body, st))); try { const m = await rejected(S.run({ op: "sheets.read", sheet: SID })); ok(`sheets error ${st}: ${m.slice(0, 70)}…`, re.test(m), m); } finally { g.restore(); } }
  }

  // ================================================================ Google Drive
  console.log("conectores: Google Drive");
  {
    const FID = "0B1234567890abcdef", dl = path.join(dir, "descargas");
    const f = fake(r => {
      if (r.url === GOOGLE_TOKEN_URL) return J({ access_token: "tok-d", expires_in: 3600 });
      if (r.url.includes("/drive/v3/files?q=")) return J({ files: [{ id: "f1", name: "a.pdf", mimeType: "application/pdf", size: "1234", modifiedTime: "2026-11-01T10:00:00Z", webViewLink: "https://drive.google.com/file/d/f1" }, { id: "f2", name: "Docs", mimeType: "application/vnd.google-apps.folder" }] });
      if (r.url.includes("fields=id,name,mimeType,size")) return J(r.url.includes("/DOC1?") ? { id: "DOC1", name: "Informe", mimeType: "application/vnd.google-apps.document" } : { id: "FILE1xxxxxxx", name: "datos.csv", mimeType: "text/csv", size: "7" });
      if (r.url.includes("/export")) return new Response("PDF-EXPORTADO");
      if (r.url.includes("alt=media")) return new Response("a,b\n1,2");
      if (r.url.includes("uploadType=multipart")) return J({ id: "new1", name: "subido.txt", webViewLink: "https://drive.google.com/file/d/new1" });
      return J({}, 404);
    });
    try {
      resetGoogleTokens();
      const l = await S.run({ op: "drive.list", folder: `https://drive.google.com/drive/folders/${FID}?usp=sharing` }) as Array<Record<string, unknown>>;
      const q = new URL(f.calls[1].url).searchParams;
      eq("listar: consulta «en la carpeta, sin papelera», orden por nombre y soporte de unidades compartidas", [q.get("q"), q.get("orderBy"), q.get("supportsAllDrives"), q.get("includeItemsFromAllDrives"), f.calls[1].headers.authorization], [`'${FID}' in parents and trashed = false`, "name", "true", "true", "Bearer tok-d"]);
      eq("listar: filas en español, carpeta marcada y tamaño como número", l, [{ id: "f1", nombre: "a.pdf", tipo: "application/pdf", es_carpeta: false, tamano: 1234, modificado: "2026-11-01T10:00:00Z", enlace: "https://drive.google.com/file/d/f1" }, { id: "f2", nombre: "Docs", tipo: "application/vnd.google-apps.folder", es_carpeta: true, tamano: "", modificado: "", enlace: "" }]);
      const d1 = await S.run({ op: "drive.download", file: "FILE1xxxxxxx", path: dl + "/" }) as Record<string, unknown>;
      eq("descargar: baja con alt=media a la carpeta con el nombre del archivo", [d1.archivo, d1.bytes, await fs.readFile(path.join(dl, "datos.csv"), "utf8")], [path.join(dl, "datos.csv"), 7,"a,b\n1,2"]);
      const d3 = await S.run({ op: "drive.download", file: "https://drive.google.com/document/d/DOC1/edit", path: dl + "/" }) as Record<string, unknown>;
      ok("descargar un Google Doc: usa /export como PDF y le agrega la extensión", f.calls.some(c => c.url.includes("/files/DOC1/export?mimeType=application%2Fpdf")) && d3.archivo === path.join(dl, "Informe.pdf") && (await fs.readFile(path.join(dl, "Informe.pdf"), "utf8")) === "PDF-EXPORTADO");
      await fs.writeFile(path.join(dir, "subir.txt"), "contenido");
      const up = await S.run({ op: "drive.upload", path: "subir.txt", folder: FID, name: "subido.txt" }) as Record<string, unknown>;
      const uc = f.calls.find(c => c.url.includes("uploadType=multipart"))!, ub = txt(uc), bd = /boundary=(\S+)/.exec(uc.headers["content-type"])![1];
      eq("subir: multipart/related con metadatos (nombre y carpeta) y el contenido", [uc.method, uc.headers["content-type"].startsWith("multipart/related"), ub.includes('{"name":"subido.txt","parents":["' + FID + '"]}'), ub.includes("Content-Type: text/plain\r\n\r\ncontenido\r\n--" + bd + "--"), up], ["POST", true, true, true, { id: "new1", nombre: "subido.txt", enlace: "https://drive.google.com/file/d/new1", bytes: 9 }]);
      ok("subir: sin carpeta o archivo que no existe → mensajes claros", /Falta la carpeta de destino/.test(await rejected(S.run({ op: "drive.upload", path: "subir.txt", folder: "" }))) && /No encuentro el archivo a subir/.test(await rejected(S.run({ op: "drive.upload", path: "no.txt", folder: FID }))));
    } finally { f.restore(); }
    { resetGoogleTokens(); const g = fake(r => (r.url === GOOGLE_TOKEN_URL ? J({ access_token: "t", expires_in: 3600 }) : J({ error: { code: 403, message: "Service Accounts do not have storage quota.", errors: [{ reason: "storageQuotaExceeded" }] } }, 403)));
      try { ok("subir con cuenta de servicio sin cuota: explica el Drive compartido", /Drive compartido/.test(await rejected(S.run({ op: "drive.upload", path: "subir.txt", folder: FID })))); } finally { g.restore(); } }
    { resetGoogleTokens(); const g = fake(r => (r.url === GOOGLE_TOKEN_URL ? J({ access_token: "t", expires_in: 3600 }) : J({ error: { code: 404, message: "File not found: x" } }, 404)));
      try { ok("carpeta no compartida (404): pide compartirla con el correo de la cuenta", /COMPARTE la carpeta con bot@proy\.iam\.gserviceaccount\.com/.test(await rejected(S.run({ op: "drive.list", folder: FID })))); } finally { g.restore(); } }
  }

  // ================================================================ Notion
  console.log("conectores: Notion");
  {
    const DB = "0123456789abcdef0123456789abcdef", DBG = "01234567-89ab-cdef-0123-456789abcdef";
    const page = (n: number) => ({ object: "page", id: `p${n}`, url: `https://notion.so/p${n}`, properties: {
      Nombre: { type: "title", title: [{ plain_text: "Tarea " }, { plain_text: String(n) }] }, Notas: { type: "rich_text", rich_text: [{ plain_text: "hola" }] }, Monto: { type: "number", number: n * 10 }, Estado: { type: "status", status: { name: "En curso" } },
      Prioridad: { type: "select", select: { name: "Alta" } }, Tags: { type: "multi_select", multi_select: [{ name: "a" }, { name: "b" }] }, Fecha: { type: "date", date: { start: "2026-11-01", end: "2026-11-05" } }, Hecho: { type: "checkbox", checkbox: true },
      Web: { type: "url", url: "https://x.cl" }, Vacío: { type: "select", select: null }, Dueño: { type: "people", people: [{ id: "u1", name: "Ana" }] }, Id: { type: "unique_id", unique_id: { prefix: "T", number: 5 } }, Calc: { type: "formula", formula: { type: "number", number: 3 } } } });
    const schema = { Nombre: { type: "title" }, Notas: { type: "rich_text" }, Monto: { type: "number" }, Estado: { type: "status" }, Prioridad: { type: "select" }, Tags: { type: "multi_select" }, Fecha: { type: "date" }, Hecho: { type: "checkbox" }, Web: { type: "url" }, Dueño: { type: "people" } };
    eq("aplanar página: cada tipo a un dato simple", flattenPage(page(1)), { id: "p1", url: "https://notion.so/p1", Nombre: "Tarea 1", Notas: "hola", Monto: 10, Estado: "En curso", Prioridad: "Alta", Tags: "a, b", Fecha: "2026-11-01 → 2026-11-05", Hecho: true, Web: "https://x.cl", "Vacío": "", "Dueño": "Ana", Id: "T-5", Calc: 3 });
    eq("propiedad llamada «id» no pisa el id de la página", Object.keys(flattenPage({ id: "p", url: "u", properties: { id: { type: "number", number: 1 } } })), ["id", "url", "id_propiedad"]);
    eq("convertir a propiedades de Notion por tipo", [notionProperty("N", "title", "Hola"), notionProperty("N", "number", "$ 1.500"), notionProperty("N", "select", "Alta"), notionProperty("N", "multi_select", "a, b"), notionProperty("N", "date", "2026-11-16"), notionProperty("N", "checkbox", "sí"), notionProperty("N", "url", "https://x.cl"), notionProperty("N", "status", ""), notionProperty("N", "rich_text", "x".repeat(2500))],
      [{ title: [{ type: "text", text: { content: "Hola" } }] }, { number: 1500 }, { select: { name: "Alta" } }, { multi_select: [{ name: "a" }, { name: "b" }] }, { date: { start: "2026-11-16" } }, { checkbox: true }, { url: "https://x.cl" }, undefined, { rich_text: [{ type: "text", text: { content: "x".repeat(2000) } }, { type: "text", text: { content: "x".repeat(500) } }] }]);
    ok("convertir: número o fecha inválidos y tipos no soportados dan mensaje", /no lo es/.test(await rejected(Promise.resolve().then(() => notionProperty("Monto", "number", "mucho")))) && /no se entiende/.test(await rejected(Promise.resolve().then(() => notionProperty("F", "date", "ayer")))) && /no sabe escribir propiedades de tipo «people»/.test(await rejected(Promise.resolve().then(() => notionProperty("P", "people", "Ana")))));
    let n = 0;
    const f = fake(r => {
      if (r.url.endsWith("/users/me")) return J({ name: "Pradera", bot: { workspace_name: "Mi Espacio" } });
      if (r.method === "GET") return J({ properties: schema });
      if (r.url.endsWith("/pages")) return J({ id: "newp", url: "https://notion.so/newp" });
      const b = js(r); n++; const all = [1, 2, 3, 4, 5].map(page), from = b.start_cursor ? Number(b.start_cursor) : 0, chunk = all.slice(from, from + b.page_size);
      return J({ results: [...chunk, { object: "database", id: "x" }], has_more: from + chunk.length < all.length, next_cursor: String(from + chunk.length) });
    });
    try {
      const rows = await S.run({ op: "notion.read", database: `https://www.notion.so/ws/Mi-base-${DB}?v=2`, limit: 3 }) as Array<Record<string, unknown>>;
      const q = f.calls[0];
      eq("leer: POST /databases/<id con guiones>/query con Bearer y Notion-Version por defecto", [q.method, q.url, q.headers.authorization, q.headers["notion-version"], js(q)], ["POST", `https://api.notion.com/v1/databases/${DBG}/query`, "Bearer ntn_secreto_de_notion_para_pruebas_1234", "2022-06-28", { page_size: 3 }]);
      eq("leer: respeta el máximo, filas planas y descarta lo que no es página", [rows.length, rows.map(r => r.Nombre)], [3, ["Tarea 1", "Tarea 2", "Tarea 3"]]);
      const all = await S.run({ op: "notion.read", database: DB, limit: 100 }) as unknown[];
      ok("leer: pagina con start_cursor hasta agotar", all.length === 5 && n >= 2);
      f.calls.length = 0;
      await S.run({ op: "notion.read", database: DB, filterProp: "Estado", filterValue: "En curso" });
      eq("filtro simple: lee el tipo de la propiedad y arma el filtro (status igual a)", js(f.calls[1]).filter, { property: "Estado", status: { equals: "En curso" } });
      await S.run({ op: "notion.read", database: DB, filterProp: "Monto", filterValue: "$ 1.000" }); await S.run({ op: "notion.read", database: DB, filterProp: "Tags", filterValue: "a" });
      eq("filtro simple: número y multi-select", [js(f.calls[3]).filter, js(f.calls[5]).filter], [{ property: "Monto", number: { equals: 1000 } }, { property: "Tags", multi_select: { contains: "a" } }]);
      await S.run({ op: "notion.read", database: DB, filter: '{"property":"Hecho","checkbox":{"equals":true}}' });
      eq("filtro avanzado: se manda tal cual", js(f.calls[f.calls.length - 1]).filter, { property: "Hecho", checkbox: { equals: true } });
      ok("filtro simple con propiedad inexistente lista las que hay", /no tiene una propiedad «Nada»\. Tiene: Nombre/.test(await rejected(S.run({ op: "notion.read", database: DB, filterProp: "Nada", filterValue: "x" }))));
      f.calls.length = 0;
      const c = await S.run({ op: "notion.create", database: DB, properties: { nombre: "Comprar pan", Monto: "2.500", Estado: "Pendiente", Tags: "a, b", Fecha: "2026-11-20", Hecho: "false", Notas: "" } });
      eq("crear: GET del esquema y POST /pages con el padre y cada propiedad convertida (nombre sin importar mayúsculas, vacías fuera)", [f.calls[0].method, f.calls[1].url, js(f.calls[1]), c], ["GET", "https://api.notion.com/v1/pages", { parent: { database_id: DBG }, properties: { Nombre: { title: [{ type: "text", text: { content: "Comprar pan" } }] }, Monto: { number: 2500 }, Estado: { status: { name: "Pendiente" } }, Tags: { multi_select: [{ name: "a" }, { name: "b" }] }, Fecha: { date: { start: "2026-11-20" } }, Hecho: { checkbox: false } } }, { id: "newp", url: "https://notion.so/newp" }]);
      ok("crear: propiedad inexistente → lista las que existen y no crea nada", /no tiene estas propiedades: Colorr\. Tiene: Nombre/.test(await rejected(S.run({ op: "notion.create", database: DB, properties: { Colorr: "x" } }))) && f.calls.filter(x => x.url.endsWith("/pages")).length === 1);
      // versión de la API configurable
      const { ctx } = mkCtx(), acc = new Accounts(ctx as never); await acc.add({ name: "N", service: "notion", fields: { version: "2025-09-03" } }); await acc.setSecret("notion-n", "token", "ntn_otro_token_largo_para_pruebas_0000");
      f.calls.length = 0; await runConn({ id: "x", kind: "conn", title: "x", op: "notion.read", database: DB } as ConnStep, { accounts: acc, expand: p => p, log: () => {} });
      eq("versión 2025-09-03: usa Notion-Version configurada y consulta la fuente de datos", [f.calls[0].headers["notion-version"], f.calls[0].url], ["2025-09-03", `https://api.notion.com/v1/data_sources/${DBG}/query`]);
      const a = await S.acc.resolve("", "notion"); f.calls.length = 0;
      ok("Probar Notion: GET /users/me", /integración «Pradera» en el espacio «Mi Espacio»/.test(await testAccount(a.account, a.secrets)) && f.calls[0].url === "https://api.notion.com/v1/users/me");
    } finally { f.restore(); }
    for (const [st, body, re] of [[404, { object: "error", code: "object_not_found", message: "Could not find database" }, /conectada a ella.*Conexiones/], [401, { message: "API token is invalid." }, /no aceptó el token de la cuenta «Mi Notion»/], [400, { message: "body failed validation: Estado is expected to be status" }, /respondió 400.*Estado is expected/]] as Array<[number, unknown, RegExp]>) {
      const g = fake(() => J(body, st)); try { const m = await rejected(S.run({ op: "notion.read", database: DB })); ok(`notion error ${st}`, re.test(m) && !m.includes("ntn_secreto"), m); } finally { g.restore(); } }
    ok("notion: sin base → pide la dirección", /Falta la base de Notion/.test(await rejected(S.run({ op: "notion.read", database: "nada" }))));
  }

  // ================================================================ GitHub
  console.log("conectores: GitHub");
  {
    const issue = (n: number, pr = false) => ({ number: n, title: `Problema ${n}`, state: "open", user: { login: "ana" }, labels: [{ name: "bug" }, { name: "urgente" }], assignees: [{ login: "beto" }], comments: 2, created_at: "2026-11-01T00:00:00Z", updated_at: "2026-11-02T00:00:00Z", html_url: `https://github.com/o/r/issues/${n}`, body: "cuerpo ".repeat(200), ...(pr ? { pull_request: {} } : {}) });
    const f = fake(r => {
      if (r.url.endsWith("/user")) return J({ login: "ana" });
      if (r.method === "POST" && r.url.endsWith("/issues")) return J({ number: 42, id: 9001, html_url: "https://github.com/o/r/issues/42" }, 201);
      if (r.method === "POST" && r.url.endsWith("/comments")) return J({ id: 7, html_url: "https://github.com/o/r/issues/42#issuecomment-7" }, 201);
      if (r.url.includes("/pulls?")) return J([{ ...issue(5), head: { ref: "mi-rama" }, draft: true }]);
      return J([issue(1), issue(2, true), issue(3)]);
    });
    try {
      const rows = await S.run({ op: "github.issues", repo: "https://github.com/o/r", state: "open", labels: "bug, urgente", limit: 10 }) as Array<Record<string, unknown>>;
      const q = f.calls[0], u = new URL(q.url);
      eq("listar issues: GET /repos/o/r/issues con estado y etiquetas, versión de API, Accept y User-Agent", [q.method, u.pathname, u.searchParams.get("state"), u.searchParams.get("labels"), q.headers.accept, q.headers["x-github-api-version"], q.headers.authorization, q.headers["user-agent"]], ["GET", "/repos/o/r/issues", "open", "bug,urgente", "application/vnd.github+json", "2022-11-28", "Bearer ghp_secretoGithubParaPruebas1234567890", "Pradera-VSCode"]);
      eq("listar issues: descarta los PR que GitHub mezcla, y devuelve filas en español (cuerpo recortado)", [rows.map(r => r.numero), rows[0].etiquetas, rows[0].asignados, rows[0].autor, (rows[0].cuerpo as string).length <= 501], [[1, 3], "bug, urgente", "beto", "ana", true]);
      const pr = await S.run({ op: "github.issues", repo: "o/r", what: "pulls", state: "all" }) as Array<Record<string, unknown>>;
      eq("listar PR: usa /pulls y trae rama y borrador", [new URL(f.calls[f.calls.length - 1].url).pathname, pr[0].rama, pr[0].borrador], ["/repos/o/r/pulls", "mi-rama", true]);
      const c = await S.run({ op: "github.create", repo: "o/r", issueTitle: "Falla el login", body: "Pasos…", labels: "bug, urgente", assignees: "ana" });
      eq("crear issue: POST con título, cuerpo, etiquetas y asignados → número y enlace", [js(f.calls[f.calls.length - 1]), c], [{ title: "Falla el login", body: "Pasos…", labels: ["bug", "urgente"], assignees: ["ana"] }, { numero: 42, url: "https://github.com/o/r/issues/42", id: 9001 }]);
      const cm = await S.run({ op: "github.comment", repo: "o/r", number: "#42", body: "Lo reviso hoy" });
      eq("comentar: POST /issues/42/comments (sirve para PR) → id y enlace", [f.calls[f.calls.length - 1].url, js(f.calls[f.calls.length - 1]), cm], ["https://api.github.com/repos/o/r/issues/42/comments", { body: "Lo reviso hoy" }, { id: 7, url: "https://github.com/o/r/issues/42#issuecomment-7", numero: 42 }]);
      ok("faltantes: repo mal escrito, título vacío, sin número", /dueño\/nombre/.test(await rejected(S.run({ op: "github.issues", repo: "solo" }))) && /Falta el título/.test(await rejected(S.run({ op: "github.create", repo: "o/r", issueTitle: " " }))) && /Falta el número/.test(await rejected(S.run({ op: "github.comment", repo: "o/r", number: "", body: "x" }))));
      const a = await S.acc.resolve("", "github"); ok("Probar GitHub: GET /user", /Conectada como ana/.test(await testAccount(a.account, a.secrets)));
    } finally { f.restore(); }
    for (const [st, body, re] of [[401, { message: "Bad credentials" }, /puede haber vencido/], [404, { message: "Not Found" }, /también responde 404 cuando el token no tiene acceso/], [422, { message: "Validation Failed", errors: [{ message: "label does not exist" }] }, /label does not exist/], [410, { message: "Issues are disabled" }, /issues desactivados/]] as Array<[number, unknown, RegExp]>) {
      const g = fake(() => J(body, st)); try { const m = await rejected(S.run({ op: "github.create", repo: "o/r", issueTitle: "x" })); ok(`github error ${st}`, re.test(m) && !m.includes("ghp_secreto"), m); } finally { g.restore(); } }
  }

  // ================================================================ S3: firma SigV4
  console.log("conectores: S3 con firma SigV4 propia");
  {
    // vector de la documentación de AWS (GET Object con Range, solicitud de ejemplo de «Signature Calculations for the Authorization Header»)
    const h = signV4({ method: "GET", url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"), region: "us-east-1", accessKey: "AKIAIOSFODNN7EXAMPLE", secretKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", headers: { Range: "bytes=0-9" }, payloadHash: crypto.createHash("sha256").update("").digest("hex"), now: new Date("2013-05-24T00:00:00Z") });
    eq("SigV4: reproduce el vector de prueba de AWS (GET Object con Range)", h.authorization, "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request,SignedHeaders=host;range;x-amz-content-sha256;x-amz-date,Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
    // vector de la documentación de AWS: PUT Object con cuerpo «Welcome to Amazon S3.»
    const body = "Welcome to Amazon S3.", put = signV4({ method: "PUT", url: new URL("https://examplebucket.s3.amazonaws.com/test$file.text"), region: "us-east-1", accessKey: "AKIAIOSFODNN7EXAMPLE", secretKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", headers: { Date: "Fri, 24 May 2013 00:00:00 GMT", "x-amz-storage-class": "REDUCED_REDUNDANCY" }, payloadHash: crypto.createHash("sha256").update(body).digest("hex"), now: new Date("2013-05-24T00:00:00Z") });
    ok("SigV4: PUT Object de la documentación de AWS (cabeceras extra y «$» en la clave)", /Signature=98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd$/.test(put.authorization), put.authorization);
    eq("codificación URI de AWS: espacios, símbolos y barra", [awsEncode("a b/c!*'()~_-."), awsEncode("a/b c", true)], ["a%20b%2Fc%21%2A%27%28%29~_-.", "a/b%20c"]);
    const dl = path.join(dir, "s3dl");
    const store = new Map<string, Buffer>();
    const f = fake(r => {
      const u = new URL(r.url), key = decodeURIComponent(u.pathname.replace(/^\/mi-bucket\/?/, ""));
      if (r.method === "PUT") { store.set(key, Buffer.from(r.body as Uint8Array)); return new Response("", { status: 200, headers: { etag: '"abc123"' } }); }
      if (u.searchParams.get("list-type") === "2") {
        const all = ["respaldos/a & b.txt", "respaldos/c.txt", "otros/d.txt"].filter(k => k.startsWith(u.searchParams.get("prefix") ?? "")), from = Number(u.searchParams.get("continuation-token") ?? 0), max = Number(u.searchParams.get("max-keys")), chunk = all.slice(from, from + max);
        return T(`<?xml version="1.0"?><ListBucketResult><IsTruncated>${from + max < all.length}</IsTruncated><NextContinuationToken>${from + max}</NextContinuationToken>${chunk.map(k => `<Contents><Key>${k.replace(/&/g, "&amp;")}</Key><LastModified>2026-11-01T00:00:00.000Z</LastModified><ETag>&quot;e1&quot;</ETag><Size>12</Size></Contents>`).join("")}</ListBucketResult>`);
      }
      if (r.method === "GET" && store.has(key)) return new Response(new Uint8Array(store.get(key)!), { status: 200, headers: { "content-length": String(store.get(key)!.length) } });
      return T('<Error><Code>NoSuchKey</Code><Message>The specified key does not exist.</Message></Error>', 404);
    });
    try {
      await fs.writeFile(path.join(dir, "informe.pdf"), "PDF-DEL-INFORME");
      const up = await S.run({ op: "s3.upload", path: "informe.pdf", key: "respaldos/2026-11-16/" }) as Record<string, unknown>;
      const q = f.calls[0], auth = q.headers.authorization, hash = crypto.createHash("sha256").update("PDF-DEL-INFORME").digest("hex");
      eq("subir: PUT path-style al bucket con la clave (termina en / → agrega el nombre)", [q.method, q.url, up], ["PUT", "https://s3.example.test/mi-bucket/respaldos/2026-11-16/informe.pdf", { clave: "respaldos/2026-11-16/informe.pdf", bucket: "mi-bucket", bytes: 15, etag: "abc123" }]);
      ok("subir: firmado con SigV4 (credencial, región, hash del cuerpo y fecha) y sin mandar el secret", /^AWS4-HMAC-SHA256 Credential=AKIAEJEMPLO\/\d{8}\/us-east-1\/s3\/aws4_request,SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date,Signature=[0-9a-f]{64}$/.test(auth) && q.headers["x-amz-content-sha256"] === hash && /^\d{8}T\d{6}Z$/.test(q.headers["x-amz-date"]) && !JSON.stringify(q.headers).includes("secretoS3"), auth);
      ok("subir: la firma se puede recalcular de forma independiente (mismos insumos → misma firma)", (() => { const again = signV4({ method: "PUT", url: new URL(q.url), region: "us-east-1", accessKey: "AKIAEJEMPLO", secretKey: "secretoS3ParaPruebas/abcdEFGH1234", headers: { "content-type": "application/pdf" }, payloadHash: hash, now: new Date(Date.UTC(+q.headers["x-amz-date"].slice(0, 4), +q.headers["x-amz-date"].slice(4, 6) - 1, +q.headers["x-amz-date"].slice(6, 8), +q.headers["x-amz-date"].slice(9, 11), +q.headers["x-amz-date"].slice(11, 13), +q.headers["x-amz-date"].slice(13, 15))) }); return again.authorization === auth; })());
      const l = await S.run({ op: "s3.list", prefix: "respaldos/" }) as Array<Record<string, unknown>>;
      eq("listar: GET ?list-type=2&prefix=… y XML a filas (entidades decodificadas)", [new URL(f.calls[1].url).search, l], ["?list-type=2&max-keys=200&prefix=respaldos%2F", [{ clave: "respaldos/a & b.txt", tamano: 12, modificado: "2026-11-01T00:00:00.000Z", etag: "e1" }, { clave: "respaldos/c.txt", tamano: 12, modificado: "2026-11-01T00:00:00.000Z", etag: "e1" }]]);
      eq("listar: pagina con continuation-token cuando hay más que el máximo", (await S.run({ op: "s3.list", limit: 3 }) as unknown[]).length, 3);
      const d = await S.run({ op: "s3.download", key: "respaldos/2026-11-16/informe.pdf", path: dl + "/" }) as Record<string, unknown>;
      eq("descargar: GET firmado y archivo guardado con el nombre de la clave", [d.archivo, d.bytes, await fs.readFile(path.join(dl, "informe.pdf"), "utf8")], [path.join(dl, "informe.pdf"), 15, "PDF-DEL-INFORME"]);
      ok("descargar clave inexistente: «No encontré ese archivo en el bucket»", /No encontré ese archivo en el bucket «mi-bucket»/.test(await rejected(S.run({ op: "s3.download", key: "nada.txt", path: dl + "/" }))));
      const a = await S.acc.resolve("", "s3"); ok("Probar S3: lista 1 objeto del bucket", /Conectada al bucket «mi-bucket»/.test(await testAccount(a.account, a.secrets)));
    } finally { f.restore(); }
    for (const [st, code, re] of [[403, "SignatureDoesNotMatch", /no aceptó las llaves de la cuenta «Respaldos»/], [404, "NoSuchBucket", /No existe el bucket «mi-bucket»/], [403, "AccessDenied", /negó el permiso/], [403, "RequestTimeTooSkewed", /reloj de tu equipo/]] as Array<[number, string, RegExp]>) {
      const g = fake(() => T(`<Error><Code>${code}</Code><Message>x secretoS3ParaPruebas/abcdEFGH1234</Message></Error>`, st)); try { const m = await rejected(S.run({ op: "s3.list" })); ok(`s3 error ${code}`, re.test(m) && !m.includes("secretoS3"), m); } finally { g.restore(); } }
  }

  // ================================================================ el motor: pruebas del editor, confirmación, historial sin secretos
  console.log("conectores: motor (prueba del editor, historial sin secretos, validación)");
  {
    const { ctx } = mkCtx(), acc = new Accounts(ctx as never);
    await acc.add({ name: "Bot", service: "telegram" }); await acc.setSecret("telegram-bot", "token", TOKEN);
    await acc.add({ name: "Planillas", service: "google" }); await acc.setSecret("google-planillas", "key", SA_JSON);
    const mk = (id: string, steps: unknown[]) => ({ schema: "pradera.flow/1", id, name: id, version: 1, steps: [{ id: "t", kind: "trigger", title: "a mano", trigger: "manual" }, ...steps] }) as unknown as FlowTemplate;
    const store = new Store({ ...ctx, globalStorageUri: { fsPath: path.join(dir, "eng-store") } } as never);
    const tpl = mk("eng", [{ id: "s1", kind: "conn", title: "Leer hoja", op: "sheets.read", sheet: "1AbCdEfGhIjKlMnOp", saveAs: "filas" }, { id: "s2", kind: "conn", title: "Avisar", op: "telegram.send", chat: "5", text: "Hay {{steps.filas.length}} filas" }]);
    await store.saveTemplates([tpl]);
    const bot = await store.addBot({ kind: "robot", name: "Bolt", template: { id: "eng", version: 1 }, vars: {} });
    const runner = new FlowRunner(store, { run: async () => "[]" } as never, out as never, path.join(dir, "eng-run"), undefined, undefined, { autoPoll: false }, acc);
    await runner.hooksReady; resetGoogleTokens();
    const f = fake(r => (r.url === GOOGLE_TOKEN_URL ? J({ access_token: "t", expires_in: 3600 }) : r.url.includes("sheets.googleapis.com") ? J({ values: [["a"], ["1"], ["2"]] }) : J({ ok: true, result: { message_id: 1, chat: { id: 5 } } })));
    try {
      const dry = await runner.test(tpl);
      eq("prueba del editor: lee de verdad (Sheets) y SALTA la que envía (Telegram) sin llamarla", [dry.ok, dry.steps.map(s => [s.title, !!s.skipped]), f.calls.filter(c => c.url.includes("telegram")).length], [true, [["a mano", false], ["Leer hoja", false], ["Avisar", true]], 0]);
      await runner.run(bot.id, { type: "manual" });
      const h = (await store.runs(bot.id))[0];
      eq("ejecución real: la tarjeta de Telegram envía con el texto ya interpolado", [h.ok, js(f.calls.filter(c => c.url.includes("telegram"))[0]).text], [true, "Hay 2 filas"]);
      ok("el historial no guarda ni el token ni la clave de Google", !JSON.stringify(h).includes("AAH-secreto") && !JSON.stringify(h).includes(rsa.privateKey.slice(40, 90)));
    } finally { f.restore(); }
    // un fallo cuyo mensaje trae el token: el registro lo oculta
    const g = fake(() => J({ ok: false, error_code: 418, description: `soy una tetera ${TOKEN}` }, 418));
    try {
      await store.saveTemplates([mk("eng", [{ id: "s2", kind: "conn", title: "Avisar", op: "telegram.send", chat: "5", text: "x" }])]);
      await runner.run(bot.id, { type: "manual" });
      const rec = (await store.runs(bot.id))[0], s = JSON.stringify(rec);
      ok("error con el token adentro: el historial lo muestra tapado (••••)", rec.ok === false && !s.includes("AAH-secreto") && s.includes("••••"), s.slice(0, 300));
    } finally { g.restore(); runner.dispose(); }
    // validación del contrato
    const v = (s: Record<string, unknown>) => validateFlow(mk("v", [{ id: "s1", kind: "conn", title: "x", ...s }]));
    eq("valida una tarjeta de conector correcta", v({ op: "telegram.send", chat: "1", text: "hola", account: "Bot" }), null);
    ok("rechaza acción desconocida, campos que faltan y cuentas escritas como URL", /acción de conector desconocida/.test(v({ op: "telegram.borrar" }) ?? "") && /le falta el mensaje/.test(v({ op: "telegram.send", chat: "1" }) ?? "") && /le falta la planilla/.test(v({ op: "sheets.read" }) ?? "") && /no una dirección/.test(v({ op: "slack.send", text: "x", account: "https://hooks.slack.com/services/a/b/c" }) ?? ""));
    ok("conn sin op → falta «op»; el disparador de Telegram es válido", /le falta "op"/.test(validateFlow(mk("v", [{ id: "s1", kind: "conn", title: "x" }])) ?? "") && validateFlow({ schema: "pradera.flow/1", id: "v", name: "v", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "telegram", prefix: "/x" }, { id: "s", kind: "notify", title: "n", message: "m" }] }) === null);
  }

  // ================================================================ coherencia catálogo ⇄ contrato ⇄ motor
  console.log("conectores: coherencia del catálogo, el contrato y el esquema");
  {
    const conn = CARDS.filter(c => c.kind === "conn");
    eq("el catálogo tiene una tarjeta por cada acción del motor (ni más ni menos)", conn.map(c => c.op).sort(), [...CONN_OPS].sort());
    eq("todas las tarjetas de conector están en el grupo «Conectores», y solo ellas", [conn.every(c => c.group === "Conectores"), CARDS.filter(c => c.group === "Conectores").length], [true, conn.length]);
    eq("«escribe o envía» del catálogo calza con CONN_WRITES (se salta en la prueba y pide confirmación)", conn.filter(c => !!c.writes).map(c => c.op).sort(), [...CONN_WRITES].sort());
    ok("cada tarjeta lleva el campo «Cuenta» del servicio correcto", conn.every(c => { const a = c.fields.find(x => x.type === "account"); return a && a.key === "account" && a.service === opService(c.op!); }));
    ok("el disparador de Telegram está en el catálogo con su cuenta", !!CARDS.find(c => c.kind === "trigger" && c.op === "telegram")?.fields.some(x => x.type === "account" && x.service === "telegram"));
    ok("los valores por defecto de cada tarjeta validan como paso", conn.every(c => { const s = { id: "s1", kind: "conn", op: c.op, ...structuredClone(c.defaults) } as Record<string, unknown>; /* los obligatorios vacíos por diseño fallan; solo comprobamos que la acción exista */ const msg = validateFlow({ schema: "pradera.flow/1", id: "d", name: "d", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, s] }); return msg === null || /le falta/.test(msg); }));
    ok("el contrato del agente describe cada acción y el disparador", CONN_OPS.every(op => MODULE_CATALOG.includes(`"${op}"`)) && MODULE_CATALOG.includes('trigger:"telegram"'));
    const schema = JSON.parse(await fs.readFile(path.join(root, "schemas", "flow.schema.json"), "utf8"));
    const sc = schema.definitions.step.oneOf.find((o: { properties: { kind: { const: string } } }) => o.properties.kind.const === "conn");
    eq("el esquema JSON acepta exactamente esas acciones y el disparador telegram", [sc.properties.op.enum, schema.definitions.step.oneOf.find((o: { properties: { kind: { const: string } } }) => o.properties.kind.const === "trigger").properties.trigger.enum.includes("telegram")], [CONN_OPS, true]);
    ok("cada servicio de cuentas define sus campos y su ayuda", SERVICE_IDS.every(k => SERVICES[k].fields.length && SERVICES[k].help.length > 40));
    const tg = JSON.parse(await fs.readFile(path.join(root, "templates", "telegram-avisos.flow.json"), "utf8")), sh = JSON.parse(await fs.readFile(path.join(root, "templates", "sheets-registro.flow.json"), "utf8"));
    ok("plantillas de fábrica: telegram-avisos (RSS → Telegram) y sheets-registro (webhook → fila → aviso)", tg.steps[0].trigger === "rss" && tg.steps[1].op === "telegram.send" && sh.steps[0].trigger === "webhook" && sh.steps[1].op === "sheets.append" && sh.steps[2].kind === "notify");
    ok("ninguna plantilla de fábrica lleva claves dentro", !/AAH|hooks\.slack\.com|BEGIN PRIVATE|ntn_|ghp_/.test(JSON.stringify(tg) + JSON.stringify(sh)));
    ok("hay una skill de conectores para el agente", (await fs.readFile(path.join(root, "skills", "conectores.md"), "utf8")).includes("COMPARTIR la planilla"));
  }
  void shown;
}
