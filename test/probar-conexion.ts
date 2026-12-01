/**
 * Pruebas 0.23.3 «probar la conexión según su TIPO» y «nunca mostrar la llave» (las llama test/harness.ts).
 * Causa que cubren: «Probar» de una conexión ElevenLabs caía en el camino de texto (OpenAI-compatible con su base por defecto) y le mandaba la llave a api.openai.com,
 * que respondía «Incorrect API key provided: sk_91fa4***5e68…» y ese texto, con trozos de la llave, llegaba al panel.
 * NADA sale a internet: servidores HTTP en 127.0.0.1 que imitan los errores reales de ElevenLabs y de OpenAI, y un espía de `fetch` que falla la prueba
 * si alguna llave viaja a un host que no sea local.
 */
import * as http from "node:http";
import * as path from "node:path";
import { Connections } from "../src/runner/llm";
import { tapar, textoPrueba, comprobarDestino, tipoDeLlave, proveedorDeHost } from "../src/runner/llaves";
import { clasificarFallo, mensajeHttp } from "../src/runner/eleven";
import { estadoHtml, etiquetaEstado, programaInstalado } from "../webview/conexiones";
import type { ConnectionInfo } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
// una llave de prueba armada por partes (el barrido de secretos no debe ver un valor escrito)
const LLAVE = ["sk", "91fa4c0ffee11223344556677889900aabbccdd5e68"].join("_");
const ENMASCARADA = `${LLAVE.slice(0, 8)}${"*".repeat(37)}${LLAVE.slice(-4)}`;

interface Hit { method: string; url: string; headers: http.IncomingHttpHeaders }
async function servidor(handler: (req: http.IncomingMessage, res: http.ServerResponse, hits: Hit[]) => void) {
  const hits: Hit[] = [];
  const srv = http.createServer((req, res) => { req.resume(); req.on("end", () => { hits.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers }); handler(req, res, hits); }); });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r));
  return { hits, base: `http://127.0.0.1:${(srv.address() as { port: number }).port}`, cerrar: () => new Promise<void>(r => srv.close(() => r())) };
}
const json = (res: http.ServerResponse, status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };

export async function probarConexionTests(ok: Ok, eq: Eq, tmp: string, _root: string) {
  console.log("probar conexión: barrera de llaves y mensajes por tipo");
  // ---------------------------------------------------------------- puras: tapar
  const t1 = tapar(`Incorrect API key provided: ${ENMASCARADA}. You can find your API key at https://platform.openai.com/account/api-keys.`);
  ok("tapar: la llave enmascarada que devuelve OpenAI (sk_91fa4***5e68) sale sin ningún fragmento", !t1.includes("91fa4") && !t1.includes("5e68") && !t1.includes("***") && t1.includes("«llave»"), t1);
  ok("tapar: llave completa, llave conocida, cabeceras y Bearer", (() => { const x = tapar(`x-api-key: ${LLAVE} authorization: Bearer abcdef123456 y ${LLAVE}`, LLAVE); return !x.includes("91fa4") && !x.includes("abcdef123456"); })());
  ok("tapar: no toca texto normal (falsos positivos: «task-list», «desk-top», una noticia, xi-api-key como nombre)", tapar("task-list desk-top Noticia: la IA mejora. Usa la cabecera xi-api-key.") === "task-list desk-top Noticia: la IA mejora. Usa la cabecera xi-api-key.");
  ok("tapar: un trozo (≥ 6) de la llave conocida también se tapa", !tapar(`la llave empieza con ${LLAVE.slice(0, 6)} y termina ${LLAVE.slice(-6)}`, LLAVE).includes(LLAVE.slice(-6)));

  // ---------------------------------------------------------------- puras: destino coherente
  const lanza = (f: () => void) => { try { f(); return ""; } catch (e) { return (e as Error).message; } };
  ok("barrera: ElevenLabs → api.openai.com se rechaza (es justo el error de la captura)", /Barrera de llaves/.test(lanza(() => comprobarDestino("elevenlabs", "https://api.openai.com/v1"))));
  ok("barrera: ElevenLabs → un host cualquiera se rechaza; → elevenlabs.io y → este equipo pasan", /solo se envía a elevenlabs\.io/.test(lanza(() => comprobarDestino("elevenlabs", "https://ejemplo.invalido"))) && lanza(() => comprobarDestino("elevenlabs", "https://api.elevenlabs.io")) === "" && lanza(() => comprobarDestino("elevenlabs", "http://127.0.0.1:5000")) === "");
  ok("barrera: OpenAI-compatible → elevenlabs.io o anthropic.com se rechaza; → su host, OpenRouter o Ollama pasan", /Barrera/.test(lanza(() => comprobarDestino("openai", "https://api.elevenlabs.io"))) && /Barrera/.test(lanza(() => comprobarDestino("openai", "https://api.anthropic.com"))) && lanza(() => comprobarDestino("openai", "https://openrouter.ai/api/v1")) === "" && lanza(() => comprobarDestino("openai", "http://localhost:11434/v1")) === "");
  ok("barrera: Anthropic → api.openai.com se rechaza", /Barrera/.test(lanza(() => comprobarDestino("anthropic", "https://api.openai.com"))));
  eq("tipoDeLlave y proveedorDeHost", [tipoDeLlave({ kind: "elevenlabs" }), tipoDeLlave({ provider: "anthropic" }), tipoDeLlave({ provider: "openai", kind: "voice" }), proveedorDeHost("api.elevenlabs.io"), proveedorDeHost("api.openai.com"), proveedorDeHost("x.com")], ["elevenlabs", "anthropic", "openai", "elevenlabs", "openai", undefined]);

  // ---------------------------------------------------------------- puras: clasificar el error de ElevenLabs
  const det = (status: number, detail: unknown) => clasificarFallo(status, JSON.stringify({ detail }), LLAVE);
  eq("ElevenLabs: llave inválida", det(401, { status: "invalid_api_key", message: "Invalid API key" }).clase, "llave");
  const perm = det(401, { status: "missing_permissions", message: "The API key you used is missing the permission models_read to execute this operation." });
  eq("ElevenLabs: llave válida sin permiso → clase «permiso» y nombra el permiso que falta", [perm.clase, perm.permiso], ["permiso", "models_read"]);
  ok("ElevenLabs: el mensaje de permiso lo dice en español y nombra el permiso", /válida, pero no tiene permiso.*models_read/.test(mensajeHttp(401, JSON.stringify({ detail: { status: "missing_permissions", message: "The API key you used is missing the permission models_read to execute this operation." } }), LLAVE)));
  eq("ElevenLabs: cuota agotada (también cuando llega como 401) y límite 429", [det(401, { status: "quota_exceeded", message: "This request exceeds your quota of 10000." }).clase, det(429, { message: "too_many_concurrent_requests" }).clase], ["cuota", "limite"]);
  ok("ElevenLabs: el mensaje de llave inválida no repite lo que el servicio devolvió (puede traer la llave)", !mensajeHttp(401, JSON.stringify({ detail: { status: "invalid_api_key", message: `Invalid API key: ${ENMASCARADA}` } }), LLAVE).includes("91fa4"));

  // ---------------------------------------------------------------- conexiones reales contra servidores locales
  let modo = "ok";
  const fakeEleven = await servidor((req, res) => {
    if (modo === "401") return json(res, 401, { detail: { status: "invalid_api_key", message: `Invalid API key: ${req.headers["xi-api-key"]}` } });
    if (modo === "permiso") return json(res, 401, { detail: { status: "missing_permissions", message: "The API key you used is missing the permission models_read to execute this operation." } });
    if (modo === "cuota") return json(res, 401, { detail: { status: "quota_exceeded", message: "This request exceeds your quota of 10000. You have 3 credits remaining." } });
    if (req.url === "/v1/models") return json(res, 200, [{ model_id: "eleven_multilingual_v2" }]);
    if (req.url?.startsWith("/v1/text-to-speech/")) { res.writeHead(200, { "content-type": "audio/mpeg" }); return void res.end(Buffer.from([0xff, 0xfb, 0x90, 0, 0, 0, 0, 0])); }
    json(res, 404, { detail: "no" });
  });
  const fakeOpenAI = await servidor((req, res) => {
    // el formato REAL del error de OpenAI con la llave enmascarada
    json(res, 401, { error: { message: `Incorrect API key provided: ${(req.headers.authorization ?? "").replace("Bearer ", "").slice(0, 8)}${"*".repeat(37)}${(req.headers.authorization ?? "").slice(-4)}. You can find your API key at https://platform.openai.com/account/api-keys.`, type: "invalid_request_error", code: "invalid_api_key" } });
  });
  const salidas: string[] = [], fetchReal = globalThis.fetch;
  globalThis.fetch = ((url: unknown, init?: unknown) => { const u = String(url); if (!/^https?:\/\/(127\.0\.0\.1|localhost)/.test(u)) { salidas.push(u); return Promise.reject(new Error("fetch bloqueado en la prueba: " + u.replace(/^(https?:\/\/[^/]+).*/, "$1"))); } return fetchReal(url as never, init as never); }) as typeof fetch;
  try {
    const mem = new Map<string, unknown>(), secretos = new Map<string, string>();
    const ctx = { globalState: { get: (k: string, d: unknown) => mem.get(k) ?? d, update: async (k: string, v: unknown) => { mem.set(k, v); } }, secrets: { get: async (k: string) => secretos.get(k), store: async (k: string, v: string) => { secretos.set(k, v); }, delete: async (k: string) => { secretos.delete(k); } }, globalStorageUri: { fsPath: path.join(tmp, "probar-gs") } };
    const conns = new Connections(ctx as never);
    const eleven = await conns.add({ name: "elebenlabs", type: "cloud", provider: "elevenlabs", kind: "elevenlabs", voice: "z3kTTwYbQrmL7ckdGcJi", model: "eleven_multilingual_v2", baseUrl: fakeEleven.base }, { sesion: "global" });
    await conns.guardarClave(eleven.id, LLAVE);

    // «Probar» de ElevenLabs: va a SU API, solo lectura, con xi-api-key, y a ningún otro lado
    let r = await conns.probarEstado(eleven.id);
    ok("«Probar» ElevenLabs: conectada, vía lectura sin costo", r.estado === "conectada" && r.via === "lectura", JSON.stringify(r));
    const h = fakeEleven.hits.at(-1)!;
    ok("…con GET /v1/models y la cabecera xi-api-key (nunca Authorization: Bearer)", h.method === "GET" && h.url === "/v1/models" && h.headers["xi-api-key"] === LLAVE && !h.headers.authorization, JSON.stringify(h));
    ok("…y no gastó nada: ninguna llamada a text-to-speech ni a otro servicio", fakeEleven.hits.every(x => x.method === "GET") && fakeOpenAI.hits.length === 0 && salidas.length === 0);
    ok("«Probar con un mensaje» (conn:testMsg) en ElevenLabs hace la misma prueba propia, no una llamada de texto", (await conns.probar(eleven.id)).via === "lectura" && fakeOpenAI.hits.length === 0 && salidas.length === 0);
    const antes = fakeEleven.hits.length;
    ok("probarModelo en ElevenLabs no aplica y no sale a ninguna red", (await conns.probarModelo(eleven.id, "eleven_multilingual_v2")).ok === false && fakeEleven.hits.length === antes);
    ok("runDetailed (texto) con ElevenLabs se rechaza sin tocar la red", /no de texto/.test(String(await conns.run(eleven.id, "hola").then(() => "", e => (e as Error).message))) && salidas.length === 0 && fakeOpenAI.hits.length === 0);

    modo = "401"; r = await conns.probar(eleven.id);
    ok("ElevenLabs con llave inválida: «sesion» clase llave, mensaje en español y SIN la llave (ni un fragmento)", r.estado === "sesion" && r.clase === "llave" && !(r.mensaje ?? "").includes("91fa4") && !(r.mensaje ?? "").includes("5e68") && /rechazó la llave/.test(r.mensaje ?? ""), JSON.stringify(r));
    modo = "permiso"; r = await conns.probar(eleven.id);
    ok("ElevenLabs con llave válida pero sin permiso: clase «permiso», nombra models_read y NO dice que la llave esté mal", r.clase === "permiso" && /models_read/.test(r.mensaje ?? "") && !/rechaz/.test(r.mensaje ?? ""), JSON.stringify(r));
    modo = "cuota"; r = await conns.probar(eleven.id);
    ok("ElevenLabs con cuota agotada: clase «cuota», dice que la llave está bien", r.clase === "cuota" && /cuota/.test(r.mensaje ?? "") && /llave está bien/.test(r.mensaje ?? ""), JSON.stringify(r));
    modo = "ok";
    const caida = await servidor(() => { /* nunca responde */ }); const puerto = caida.base; await caida.cerrar();
    await conns.patch(eleven.id, { baseUrl: puerto }); r = await conns.probar(eleven.id);
    ok("ElevenLabs sin red: clase «red» con un mensaje claro", r.clase === "red" && /Sin conexión/.test(r.mensaje ?? ""), JSON.stringify(r));
    await conns.patch(eleven.id, { baseUrl: fakeEleven.base });
    ok("lo guardado en la conexión (prueba) nunca lleva la llave", !JSON.stringify(mem.get("connections")).includes("91fa4"));

    // la barrera: una conexión ElevenLabs con la base de OpenAI NO manda la llave (ni «Probar» ni narrar)
    await conns.patch(eleven.id, { baseUrl: "https://api.openai.com/v1" });
    r = await conns.probar(eleven.id);
    ok("barrera: ElevenLabs con la base de OpenAI → error de barrera y NINGUNA petición sale", /Barrera de llaves/.test(r.mensaje ?? "") && salidas.length === 0, JSON.stringify(r) + salidas.join());
    ok("barrera: narrar con esa conexión tampoco sale", /Barrera de llaves/.test(String(await conns.speech(eleven.id, "hola").then(() => "", e => (e as Error).message))) && salidas.length === 0);
    await conns.patch(eleven.id, { baseUrl: fakeEleven.base });
    const oa = await conns.add({ name: "openai-malo", type: "cloud", provider: "openai", baseUrl: "https://api.elevenlabs.io" }, { sesion: "global" });
    await conns.guardarClave(oa.id, LLAVE);
    ok("barrera: una conexión OpenAI apuntada a elevenlabs.io no envía su llave (texto, modelos y Probar)", /Barrera/.test(String(await conns.run(oa.id, "hola").then(() => "", e => (e as Error).message))) && /Barrera/.test(String(await conns.cargarModelos(oa.id).then(() => "", e => (e as Error).message))) && salidas.length === 0);

    // OpenAI de texto: el error con la llave enmascarada sale sin ningún fragmento (la captura del dueño)
    const txt = await conns.add({ name: "openai-local", type: "cloud", provider: "openai", baseUrl: fakeOpenAI.base + "/v1", model: "gpt-x" }, { sesion: "global" });
    await conns.guardarClave(txt.id, LLAVE);
    r = await conns.probar(txt.id);
    ok("OpenAI-compatible con la llave rechazada: el mensaje NO trae «91fa4», «5e68» ni asteriscos", r.estado === "sesion" && r.clase === "llave" && !/91fa4|5e68|\*\*\*/.test(r.mensaje ?? ""), r.mensaje);
    ok("…tampoco el aviso que ve la persona (textoPrueba)", !/91fa4|5e68|\*\*\*/.test(textoPrueba(r)));
    const msgModelos = String(await conns.cargarModelos(txt.id).then(() => "", e => (e as Error).message));
    ok("…ni el error al cargar modelos", msgModelos.length > 0 && !/91fa4|5e68|\*\*\*/.test(msgModelos), msgModelos);
    // lo que una versión anterior dejó guardado se tapa al leerlo
    await conns.patch(txt.id, { prueba: { estado: "sesion", at: "2026-11-17T10:00:00Z", mensaje: `HTTP 401 Incorrect API key provided: ${ENMASCARADA}. You can find your API key at…`, via: "mensaje" } });
    ok("una prueba guardada por la 0.23.1 con la llave a medias se tapa al leer la conexión", !/91fa4|5e68/.test(conns.get(txt.id)!.prueba!.mensaje!));

    // imagen y voz compatibles: su Probar es una lectura de /models, no un mensaje
    const img = await conns.add({ name: "imagenes", type: "cloud", provider: "openai", kind: "image", baseUrl: fakeOpenAI.base + "/v1" }, { sesion: "global" });
    await conns.guardarClave(img.id, LLAVE);
    const n0 = fakeOpenAI.hits.length; r = await conns.probarEstado(img.id);
    ok("«Probar» de imágenes: GET /v1/models (lectura), llave rechazada sin fragmentos, ninguna generación", fakeOpenAI.hits.length === n0 + 1 && fakeOpenAI.hits.at(-1)!.method === "GET" && fakeOpenAI.hits.at(-1)!.url === "/v1/models" && r.clase === "llave" && !/91fa4|5e68/.test(r.mensaje ?? ""), JSON.stringify(r) + JSON.stringify(fakeOpenAI.hits.at(-1)));
    ok("ninguna llave viajó a un host que no fuera local en toda la prueba", salidas.length === 0, salidas.join(","));

    // «Probar la voz» solo a pedido: sintetiza una frase mínima
    const v = await conns.probarVoz(eleven.id);
    ok("probarVoz (ElevenLabs): sintetiza una frase mínima de ≤ 30 caracteres y devuelve audio", v.bytes.length > 0 && v.caracteres <= 30 && fakeEleven.hits.at(-1)!.url.startsWith("/v1/text-to-speech/"));
  } finally { globalThis.fetch = fetchReal; await fakeEleven.cerrar(); await fakeOpenAI.cerrar(); }

  // ---------------------------------------------------------------- una sola verdad por conexión (etiqueta de Claude)
  const cli = (extra: Partial<ConnectionInfo>): ConnectionInfo => ({ id: "claude", name: "Claude Code", type: "cli", cli: "claude", builtin: true, ...extra } as ConnectionInfo);
  const contradice = (c: ConnectionInfo) => { const t = etiquetaEstado(c) + " " + (programaInstalado(c) ? "" : "no instalado"); return /no instalado/.test(t) && /conectada|sesi/.test(etiquetaEstado(c)); };
  const casos: Array<[string, ConnectionInfo, string]> = [
    ["sondeo falló pero la sesión está conectada", cli({ found: false, prueba: { estado: "conectada", at: "2026-11-17T10:00:00Z", via: "estado" } }), "conectada"],
    ["sondeo falló y la prueba dijo «no encontrado»", cli({ found: false, prueba: { estado: "noEncontrado", at: "2026-11-17T10:00:00Z" } }), "no instalado"],
    ["sondeo bien y la prueba dijo «no encontrado» (gana la prueba)", cli({ found: true, prueba: { estado: "noEncontrado", at: "2026-11-17T10:00:00Z" } }), "no instalado"],
    ["sondeo falló y sin prueba", cli({ found: false }), "no instalado"],
    ["sesión vencida pero el programa respondió", cli({ found: false, prueba: { estado: "sesion", at: "2026-11-17T10:00:00Z", via: "estado" } }), "sesión"],
  ];
  for (const [n, c, esp] of casos) ok(`etiqueta coherente: ${n} → «${etiquetaEstado(c)}»`, etiquetaEstado(c).includes(esp) && !contradice(c));
  ok("la fila de una conexión ElevenLabs muestra «Probar», «Probar la voz» y ningún «Probar con un mensaje»", (() => { const h = estadoHtml({ id: "e", name: "e", type: "cloud", provider: "elevenlabs", kind: "elevenlabs", hasKey: true } as ConnectionInfo); return /data-cvoz/.test(h) && !/data-ctestmsg/.test(h) && /lectura sin costo|Sin probar/.test(h); })());
}
