/**
 * Pruebas del lote «endurecimiento»: límite de intentos con token malo en el webhook (429), lista de chats permitidos del disparador
 * de Telegram, y que sigan intactas las defensas que ya había (comparación en tiempo constante, 401 sin pistas).
 * Todo va contra 127.0.0.1 con un reloj falso: nada espera de verdad ni sale a internet.
 */
import * as http from "node:http";
import { WebhookServer, FailureLimiter, originOf, sameToken, hookUrl, HOOK_MAX_FAILS, HOOK_BLOCK_MS, HOOK_FAIL_WINDOW_MS, type HookRequest } from "../src/runner/webhook";
import { telegramMatches, telegramChatList, telegramChatOk, type TgMessage } from "../src/runner/connectors";
import { validateFlow } from "../src/agent/contract";
import { CARDS } from "../src/catalog";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;

export async function seguridadTests(ok: Ok, eq: Eq) {
  // ================================================================ webhook: límite de intentos
  console.log("webhook: límite de intentos con token malo");
  eq("valores por defecto: 5 fallos, ventana de 5 min, bloqueo de 10 min", [HOOK_MAX_FAILS, HOOK_FAIL_WINDOW_MS, HOOK_BLOCK_MS], [5, 300_000, 600_000]);
  {
    let t = 1_000_000; const lim = new FailureLimiter({ maxFails: 3, windowMs: 60_000, blockMs: 10_000 }, () => t);
    eq("limitador: 2 fallos no bloquean; el 3.º sí", [lim.fail("a"), lim.fail("a"), lim.blockedFor("a"), lim.fail("a"), lim.blockedFor("a")], [false, false, 0, true, 10]);
    eq("el bloqueo es por origen: otro origen sigue libre", [lim.blockedFor("b"), lim.fail("b")], [0, false]);
    t += 4_000; eq("cuenta regresiva del bloqueo", lim.blockedFor("a"), 6);
    t += 6_001; eq("pasado el tiempo el origen vuelve a intentar", lim.blockedFor("a"), 0);
    eq("y empieza de cero (necesita otros 3 fallos)", [lim.fail("a"), lim.fail("a"), lim.blockedFor("a")], [false, false, 0]);
    t += 61_000; eq("los fallos viejos (fuera de la ventana) no suman", [lim.fail("a"), lim.fail("a"), lim.blockedFor("a")], [false, false, 0]);
    lim.ok("a"); eq("un token bueno limpia los fallos sueltos", [lim.fail("a"), lim.fail("a"), lim.blockedFor("a")], [false, false, 0]);
    lim.fail("a"); eq("pero no levanta un bloqueo vigente", [lim.blockedFor("a") > 0, (lim.ok("a"), lim.blockedFor("a") > 0)], [true, true]);
    const many = new FailureLimiter({ maxFails: 3, windowMs: 60_000, blockMs: 10_000 }, () => t);
    for (let i = 0; i < 6500; i++) many.fail(`10.0.${i >> 8}.${i & 255}`);
    ok("memoria acotada: 6500 orígenes distintos no la inflan más de 5000", many.size <= 5000, String(many.size));
  }
  const fakeReq = (remote: string, headers: Record<string, string> = {}) => ({ socket: { remoteAddress: remote }, headers }) as unknown as http.IncomingMessage;
  eq("origen: la dirección que se conectó (con ::ffff: pelado)", [originOf(fakeReq("203.0.113.5")), originOf(fakeReq("::ffff:203.0.113.5"))], ["203.0.113.5", "203.0.113.5"]);
  eq("origen: desde este mismo equipo (túnel o proxy) manda la última dirección que anotó el proxy en x-forwarded-for, no la que el cliente dice primero", [originOf(fakeReq("127.0.0.1", { "x-forwarded-for": "1.1.1.1, 2.2.2.2" })), originOf(fakeReq("::1", { "cf-connecting-ip": "198.51.100.7" })), originOf(fakeReq("127.0.0.1"))], ["2.2.2.2", "198.51.100.7", "127.0.0.1"]);
  eq("origen: una dirección de otro equipo no puede falsear x-forwarded-for", originOf(fakeReq("203.0.113.5", { "x-forwarded-for": "9.9.9.9" })), "203.0.113.5");

  const SECRET = "tok-" + "x".repeat(40);
  let now = 5_000_000; const accepted: HookRequest[] = [], logs: string[] = [];
  const srv = new WebhookServer({ token: async id => (id === "b1" ? SECRET : undefined), accept: (_b, _f, req) => { accepted.push(req); return { status: 202, run: "r" + accepted.length }; }, log: l => logs.push(l) }, { maxFails: 3, windowMs: 60_000, blockMs: 30_000 }, () => now);
  await srv.start(0);
  try {
    const url = hookUrl(srv.port, "b1", "f");
    const post = async (headers: Record<string, string> = {}, u = url) => { const r = await fetch(u, { method: "POST", body: "{}", headers }); const j = await r.json().catch(() => ({})) as Record<string, unknown>; return { status: r.status, retry: r.headers.get("retry-after"), j }; };
    const bad = { "x-pradera-token": "malo" }, good = { "x-pradera-token": SECRET };
    eq("dos tokens malos → 401 (sin pistas de si el bot existe)", [(await post(bad)).status, (await post(bad, hookUrl(srv.port, "nadie", "f"))).status], [401, 401]);
    const third = await post(bad);
    eq("el 3.º malo sigue siendo 401, pero deja bloqueado al origen (y queda en el registro, sin el token)", [third.status, logs.some(l => /origen 127\.0\.0\.1 bloqueado/.test(l)), logs.join("").includes("malo")], [401, true, false]);
    const blockedBad = await post(bad), blockedGood = await post(good);
    eq("bloqueado: 429 con Retry-After, igual con token malo y con el bueno (ni se mira)", [blockedBad.status, blockedGood.status, blockedBad.retry, blockedGood.retry, blockedGood.j.ok, /Demasiados intentos/.test(String(blockedGood.j.error)), accepted.length], [429, 429, "30", "30", false, true, 0]);
    ok("el 429 no revela nada del token ni del bot", !JSON.stringify(blockedGood.j).includes(SECRET) && !/b1/.test(JSON.stringify(blockedGood.j)));
    now += 12_000;
    eq("la cuenta regresiva baja con el tiempo", (await post(good)).retry, "18");
    now += 18_001;
    const back = await post(good);
    eq("cumplido el bloqueo, el token bueno vuelve a entrar (202) y llega a la cola", [back.status, accepted.length], [202, 1]);
    eq("y la cuenta empezó de cero: dos malos más no bloquean", [(await post(bad)).status, (await post(bad)).status, (await post(good)).status], [401, 401, 202]);
    // otro origen (detrás de un proxy local) no se ve afectado por el bloqueo de éste
    for (let i = 0; i < 3; i++) await post({ ...bad, "x-forwarded-for": "198.51.100.9" });
    eq("origen distinto vía x-forwarded-for: el bloqueado no arrastra al resto", [(await post({ ...good, "x-forwarded-for": "198.51.100.9" })).status, (await post({ ...good, "x-forwarded-for": "198.51.100.10" })).status, (await post(good)).status], [429, 202, 202]);
    eq("el cliente no se libra del bloqueo inventando otra dirección a la izquierda", (await post({ ...good, "x-forwarded-for": "6.6.6.6, 198.51.100.9" })).status, 429);
    // rutas que no existen o métodos raros no cuentan como intento de adivinar el token
    const other = { "x-forwarded-for": "198.51.100.77" };
    for (let i = 0; i < 6; i++) await fetch(`http://127.0.0.1:${srv.port}/nada`, { method: "POST", body: "{}", headers: other });
    eq("pegarle 6 veces a una ruta que no existe no bloquea (no hay token que adivinar)", (await post({ ...good, ...other })).status, 202);
    // reiniciar el servidor limpia los bloqueos
    await srv.stop(); await srv.start(0);
    eq("al reiniciar el servidor se limpian los bloqueos", (await post({ ...good, "x-forwarded-for": "198.51.100.9" }, hookUrl(srv.port, "b1", "f"))).status, 202);
  } finally { await srv.stop(); }
  eq("la comparación del token sigue siendo en tiempo constante y exacta", [sameToken(SECRET, SECRET), sameToken(SECRET.slice(0, -1) + "y", SECRET), sameToken("", SECRET), sameToken(SECRET, undefined)], [true, false, false, false]);
  {
    // misma ruta de código para token bueno y malo: se mide cuántas veces se compara (una por petición con ruta válida), no el reloj
    let compared = 0; const s2 = new WebhookServer({ token: async () => { compared++; return SECRET; }, accept: () => ({ status: 202, run: "x" }), log: () => {} }, { maxFails: 100, windowMs: 1000, blockMs: 1000 });
    await s2.start(0);
    try { const u = hookUrl(s2.port, "b", "f"); await fetch(u, { method: "POST", body: "{}", headers: { "x-pradera-token": "malo" } }); await fetch(u, { method: "POST", body: "{}", headers: { "x-pradera-token": SECRET } }); eq("el token del bot se consulta igual con token malo y con el bueno", compared, 2); }
    finally { await s2.stop(); }
  }

  // ================================================================ Telegram: chats permitidos
  console.log("Telegram: lista de chats permitidos");
  const msg = (chat: number, username?: string, text = "hola"): TgMessage => ({ message_id: 1, date: 1_800_000_000, text, chat: { id: chat, ...(username ? { username } : {}) }, from: { id: 7, first_name: "Ana" } } as TgMessage);
  eq("lista: separa por coma, punto y coma, espacios y saltos de línea", telegramChatList("123, -1001;@Equipo", "\n456\n", undefined, ""), ["123", "-1001", "@Equipo", "456"]);
  eq("entradas válidas: ids (con signo) y @usuario de 5+ letras; lo demás no", ["123", "-1001234567", "@Equipo", "@ab", "abc", "12a", "@1abcde"].map(telegramChatOk), [true, true, true, false, false, false, false]);
  const allowed = "111, -1002222, @Equipo";
  eq("filtro con lista: pasan los chats de la lista (id o @usuario) y se descartan los demás", [telegramMatches(msg(111), allowed, ""), telegramMatches(msg(-1002222), allowed, ""), telegramMatches(msg(5, "equipo"), allowed, ""), telegramMatches(msg(222), allowed, ""), telegramMatches(msg(5, "otro"), allowed, "")], [true, true, true, false, false]);
  eq("sin lista (vacía o solo espacios) = de cualquiera, como antes", [telegramMatches(msg(222), "", ""), telegramMatches(msg(222), " , ", "")], [true, true]);
  eq("la lista y el prefijo se combinan (los dos deben cumplirse)", [telegramMatches(msg(111, undefined, "/ayuda"), allowed, "/ayuda"), telegramMatches(msg(111, undefined, "hola"), allowed, "/ayuda"), telegramMatches(msg(222, undefined, "/ayuda"), allowed, "/ayuda")], [true, false, false]);
  eq("el id no se confunde por prefijo (123 no deja pasar al chat 1234)", [telegramMatches(msg(1234), "123", ""), telegramMatches(msg(123), "123", "")], [false, true]);
  const tg = CARDS.find(c => c.kind === "trigger" && c.op === "telegram")!;
  eq("catálogo: «Chats permitidos» (lista) está primero y el chat suelto sigue disponible", [tg.fields.map(f => f.key).slice(0, 3), tg.fields[1].type, tg.defaults.chats], [["account", "chats", "chat"], "textarea", ""]);
  const mk = (extra: Record<string, unknown>) => validateFlow({ schema: "pradera.flow/1", id: "t", name: "T", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "telegram", ...extra }, { id: "s", kind: "notify", title: "n", message: "x" }] });
  eq("contrato: lista válida (ids, @usuario, entradas {{vars}}) pasa", [mk({ chats: "123, -1001234567\n@Equipo" }), mk({ chats: "{{vars.TELEGRAM_CHATS}}" }), mk({ chat: "@Equipo" }), mk({})], [null, null, null, null]);
  ok("contrato: una entrada inválida se rechaza diciendo cuál", /chat permitido inválido: "pepito"/.test(mk({ chats: "123, pepito" }) ?? "") && /inválido: "12a"/.test(mk({ chat: "12a" }) ?? ""));
}
