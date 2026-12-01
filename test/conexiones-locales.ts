/**
 * Pruebas «conexiones locales» (entrada → salida): Ollama (/api/tags + /api/ps), LM Studio (/api/v0/models), servidores compatibles con OpenAI (/v1/models),
 * detección en 127.0.0.1, plazos, orden (cargados primero), imagen local por conexión (y sin conexión = ajustes de siempre), seguridad y marcado del panel.
 * NADA sale a internet: servidores HTTP falsos en 127.0.0.1 y un `fetch` inyectado que anota cada dirección.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as http from "node:http";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { aModelosConexion, archivosImagenLocal, cargadosPrimero, detectarRuntimes, expiraTxt, listarCompatible, listarOllama, parseLmStudio, parseOllamaPs, parseOllamaTags, parseOpenAIModels, raizServidor, sugerirConexiones, type Fetcher } from "../src/runner/locales";
import { esLoopback, runtimeDe, ubicacionDe } from "../src/ubicacion";
import { cfgFromSettings, resolverCfgImagen } from "../src/runner/imagelocal";
import { Connections, imagenLocalLimpia } from "../src/runner/llm";
import { CARDS } from "../src/catalog";
import { archivosHtml, bytesTxt, conexionesHtml, expiraTexto, grupoUbicacion, insigniasLocales, modelosHtml, sugerenciasHtml, TIPOS } from "../webview/conexiones";
import type { Connection, ConnectionInfo } from "../src/types";

const TAGS = { models: [
  { name: "qwen3:8b", model: "qwen3:8b", size: 5225388164, details: { family: "qwen3", parameter_size: "8.2B", quantization_level: "Q4_K_M", context_length: 40960 } },
  { name: "bge-m3:latest", model: "bge-m3:latest", size: 1200000000, details: { family: "bert", quantization_level: "F16" } },
  { name: "deepseek-ocr:latest", model: "deepseek-ocr:latest", size: 6687240356, details: { family: "deepseek", quantization_level: "Q8_0" } },
  { name: "con espacio raro", size: 1 }, { size: 5 }, null,
] };
const PS = { models: [{ name: "bge-m3:latest", model: "bge-m3:latest", size: 689187061, size_vram: 689187061, expires_at: "2319-03-03T02:50:16.766517307-03:00", context_length: 8192, details: { family: "bert", quantization_level: "F16" } }] };

interface Srv { base: string; hits: string[]; cerrar: () => Promise<void> }
async function servidor(rutas: Record<string, (res: http.ServerResponse) => void>): Promise<Srv> {
  const hits: string[] = [];
  const srv = http.createServer((req, res) => { hits.push(`${req.method} ${req.url} auth=${req.headers.authorization ?? ""}`); const h = rutas[req.url ?? ""]; if (!h) { res.writeHead(404); res.end("{}"); return; } h(res); });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r));
  return { hits, base: `http://127.0.0.1:${(srv.address() as { port: number }).port}`, cerrar: () => new Promise<void>(r => { srv.closeAllConnections?.(); srv.close(() => r()); }) };
}
const json = (body: unknown, status = 200) => (res: http.ServerResponse) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };

test("parseo de /api/tags: solo modelos con nombre válido, con tamaño, cuantización y contexto", () => {
  const ms = parseOllamaTags(TAGS);
  assert.deepEqual(ms.map(m => m.id), ["qwen3:8b", "bge-m3:latest", "deepseek-ocr:latest"]);
  assert.deepEqual([ms[0].tamano, ms[0].cuant, ms[0].familia, ms[0].params, ms[0].contexto], [5225388164, "Q4_K_M", "qwen3", "8.2B", 40960]);
  assert.deepEqual(parseOllamaTags(undefined), []);
  assert.deepEqual(parseOllamaTags({ models: "no" }), []);
});

test("parseo de /api/ps: cargado, VRAM y «siempre» cuando expira en el año 2300", () => {
  const [m] = parseOllamaPs(PS);
  assert.deepEqual([m.id, m.cargado, m.vram, m.expira, m.contexto], ["bge-m3:latest", true, 689187061, "siempre", 8192]);
  const cerca = new Date(Date.now() + 5 * 60000).toISOString();
  assert.equal(expiraTxt(cerca), cerca);
  assert.equal(expiraTxt("no es fecha"), undefined);
  assert.equal(expiraTxt(undefined), undefined);
});

test("orden: los cargados primero y por nombre dentro de cada grupo", () => {
  const o = cargadosPrimero([{ id: "b" }, { id: "z", cargado: true }, { id: "a" }, { id: "c", cargado: true }]);
  assert.deepEqual(o.map(m => m.id), ["c", "z", "a", "b"]);
});

test("Ollama: instalados + cargados desde un servidor falso; el cargado va primero con su VRAM", async () => {
  const s = await servidor({ "/api/tags": json(TAGS), "/api/ps": json(PS) });
  try {
    const l = await listarOllama(`${s.base}/v1`);                 // una base con /v1 también sirve
    assert.deepEqual(l.todos.map(m => m.id), ["bge-m3:latest", "deepseek-ocr:latest", "qwen3:8b"]);
    assert.deepEqual(l.cargados.map(m => m.id), ["bge-m3:latest"]);
    assert.equal(l.instalados.length, 3);
    assert.equal(l.todos[0].vram, 689187061);
    assert.equal(l.todos[0].expira, "siempre");
    assert.equal(l.todos[1].cargado, false);
    assert.deepEqual(s.hits.map(h => h.split(" auth")[0]), ["GET /api/tags", "GET /api/ps"]);
    const cm = aModelosConexion(l);
    assert.deepEqual([cm[0].id, cm[0].cargado, cm[0].vram, cm[0].expira, cm[0].cuant, cm[0].tamano], ["bge-m3:latest", true, 689187061, "siempre", "F16", 1200000000]);
    assert.equal(cm[2].cargado, false);
  } finally { await s.cerrar(); }
});

test("Ollama: un cargado que no figura entre los instalados igual aparece; si /api/ps falla se entrega lo instalado sin marcar cargados", async () => {
  const fuera = { models: [{ name: "extra:1b", size_vram: 5, expires_at: "2319-01-01T00:00:00Z" }] };
  const a = await servidor({ "/api/tags": json(TAGS), "/api/ps": json(fuera) });
  const b = await servidor({ "/api/tags": json(TAGS), "/api/ps": json({ error: "x" }, 500) });
  try {
    assert.deepEqual((await listarOllama(a.base)).todos.map(m => m.id), ["extra:1b", "bge-m3:latest", "deepseek-ocr:latest", "qwen3:8b"]);
    const l = await listarOllama(b.base);
    assert.equal(l.cargados.length, 0);
    assert.equal(l.todos.length, 3);
  } finally { await a.cerrar(); await b.cerrar(); }
});

test("Ollama: /api/tags con error HTTP o servidor caído → error claro (sin colgarse)", async () => {
  const s = await servidor({ "/api/tags": json({ error: "boom" }, 500) });
  try { await assert.rejects(listarOllama(s.base), /HTTP 500/); } finally { await s.cerrar(); }
  await assert.rejects(listarOllama("http://127.0.0.1:1", { timeoutMs: 500 }), /no pude conectar con http:\/\/127\.0\.0\.1:1/);
});

test("plazo: un servidor que no responde se corta a tiempo", async () => {
  const s = await servidor({ "/api/tags": () => { /* nunca responde */ } });
  const t0 = Date.now();
  try { await assert.rejects(listarOllama(s.base, { timeoutMs: 200 }), /sin respuesta a tiempo/); } finally { await s.cerrar(); }
  assert.ok(Date.now() - t0 < 3000, `tardó ${Date.now() - t0} ms`);
});

test("LM Studio: /api/v0/models trae el estado (loaded / not-loaded), cuantización y contexto", async () => {
  const lm = { data: [
    { id: "qwen2.5-7b-instruct", type: "llm", state: "not-loaded", quantization: "Q4_K_M", arch: "qwen2", max_context_length: 32768 },
    { id: "gemma-3-4b", type: "vlm", state: "loaded", quantization: "Q8_0", loaded_context_length: 4096, max_context_length: 131072 },
    { id: "nomic-embed", type: "embeddings", state: "not-loaded" },
  ] };
  assert.deepEqual(parseLmStudio(lm).map(m => [m.id, m.cargado, m.cuant, m.contexto]), [["qwen2.5-7b-instruct", false, "Q4_K_M", 32768], ["gemma-3-4b", true, "Q8_0", 4096], ["nomic-embed", false, undefined, undefined]]);
  const s = await servidor({ "/api/v0/models": json(lm) });
  try {
    const l = await listarCompatible(`${s.base}/v1`);
    assert.equal(l.origen, "lmstudio");
    assert.deepEqual(l.todos.map(m => m.id), ["gemma-3-4b", "nomic-embed", "qwen2.5-7b-instruct"]);
    assert.deepEqual(l.cargados.map(m => m.id), ["gemma-3-4b"]);
  } finally { await s.cerrar(); }
});

test("servidor compatible genérico (llama.cpp, vLLM, KoboldCpp…): /v1/models, sin inventar cuáles están cargados", async () => {
  assert.deepEqual(parseOpenAIModels({ data: [{ id: "colibri-7b" }, { id: "con espacios" }, {}, null] }).map(m => m.id), ["colibri-7b"]);
  const s = await servidor({ "/v1/models": json({ data: [{ id: "llama-3.2-3b" }, { id: "colibri-7b" }] }) });
  try {
    const l = await listarCompatible(`${s.base}/v1`);
    assert.equal(l.origen, "openai");
    assert.deepEqual(l.todos.map(m => m.id), ["colibri-7b", "llama-3.2-3b"]);      // ordenados, como siempre
    assert.equal(l.cargados.length, 0);
    assert.ok(l.todos.every(m => m.cargado === undefined), "no se afirma nada sobre «cargado»");
    assert.ok(s.hits.some(h => h.startsWith("GET /api/v0/models")) && s.hits.some(h => h.startsWith("GET /v1/models")));
  } finally { await s.cerrar(); }
  assert.equal(raizServidor("http://127.0.0.1:1234/v1/"), "http://127.0.0.1:1234");
});

test("detección: solo 127.0.0.1 en los puertos 11434 y 1234, con plazo corto; sugiere lo que aún no es conexión", async () => {
  const urls: string[] = []; let plazo = 0;
  const falso: Fetcher = async (url) => {
    urls.push(url);
    if (url.startsWith("http://127.0.0.1:11434/api/tags")) return { ok: true, status: 200, json: async () => TAGS };
    if (url.startsWith("http://127.0.0.1:11434/api/ps")) return { ok: true, status: 200, json: async () => PS };
    if (url.startsWith("http://127.0.0.1:1234/api/v0/models")) return { ok: false, status: 404, json: async () => ({}) };
    if (url.startsWith("http://127.0.0.1:1234/v1/models")) return { ok: true, status: 200, json: async () => ({ data: [{ id: "a" }, { id: "b" }] }) };
    throw new Error("ECONNREFUSED");
  };
  const t0 = Date.now();
  const d = await detectarRuntimes({ fetch: falso, timeoutMs: 50 }); plazo = Date.now() - t0;
  assert.ok(urls.length >= 3 && urls.every(u => u.startsWith("http://127.0.0.1:")), `solo loopback: ${urls.join(" ")}`);
  assert.deepEqual(d.map(x => [x.tipo, x.baseUrl, x.modelos, x.cargados]), [["ollama", "http://127.0.0.1:11434/v1", 3, 1], ["openai", "http://127.0.0.1:1234/v1", 2, 0]]);
  assert.ok(plazo < 2000);
  assert.deepEqual(sugerirConexiones(d, [{ baseUrl: "http://localhost:11434/v1" }]).map(x => x.tipo), ["openai"]);       // ya hay un Ollama (localhost = mismo puerto)
  assert.deepEqual(sugerirConexiones(d, [{ baseUrl: "https://api.openai.com/v1" }, {}]).map(x => x.tipo), ["ollama", "openai"]);
  // nada responde → lista vacía, sin error
  assert.deepEqual(await detectarRuntimes({ fetch: async () => { throw new Error("ECONNREFUSED"); }, timeoutMs: 50 }), []);
});

test("dónde corre una conexión: local o cloud, y qué runtime es", () => {
  const c = (x: Partial<Connection>): Connection => ({ id: "x", name: "x", type: "cloud", ...x });
  assert.equal(ubicacionDe(c({ provider: "openai", baseUrl: "http://localhost:11434/v1", ollama: true })), "local");
  assert.equal(ubicacionDe(c({ provider: "openai", baseUrl: "http://127.0.0.1:1234/v1" })), "local");
  assert.equal(ubicacionDe(c({ provider: "openai", baseUrl: "http://192.168.1.50:8080/v1", local: true })), "local");
  assert.equal(ubicacionDe(c({ provider: "openai", baseUrl: "http://192.168.1.50:8080/v1" })), "cloud");
  assert.equal(ubicacionDe(c({ kind: "imagelocal" })), "local");
  assert.equal(ubicacionDe(c({ provider: "openai", baseUrl: "https://api.openai.com/v1" })), "cloud");
  assert.equal(ubicacionDe({ id: "claude", name: "Claude", type: "cli" }), "cloud");
  assert.equal(ubicacionDe(c({ provider: "openai", baseUrl: "https://localhost.evil.com/v1" })), "cloud");
  assert.equal(esLoopback("http://localhost.evil.com"), false);
  assert.deepEqual([runtimeDe(c({ ollama: true })), runtimeDe(c({ baseUrl: "http://127.0.0.1:1234/v1" })), runtimeDe(c({ kind: "imagelocal" })), runtimeDe(c({ baseUrl: "https://api.openai.com/v1" })), runtimeDe(c({ kind: "voice", baseUrl: "http://127.0.0.1:5000/v1" }))], ["ollama", "openai", "imagen", undefined, undefined]);
});

// ---------------------------------------------------------------- Connections (host)
function ctxDe(seed: Record<string, unknown> = {}, claves: Record<string, string> = {}) {
  const mem = new Map<string, unknown>(Object.entries(seed)), sec = new Map<string, string>(Object.entries(claves));
  const ctx = { globalState: { get: (k: string, d: unknown) => mem.get(k) ?? d, update: async (k: string, v: unknown) => { mem.set(k, v); } }, secrets: { get: async (k: string) => sec.get(k), store: async (k: string, v: string) => { sec.set(k, v); }, delete: async (k: string) => { sec.delete(k); } }, globalStorageUri: { fsPath: fs.mkdtempSync(path.join(os.tmpdir(), "pradera-loc-")) } };
  return { conns: new Connections(ctx as never), mem };
}

test("una conexión Ollama carga sus modelos (cargados primero) y refrescar los actualiza; el cargado aparece primero para elegirlo", async () => {
  const s = await servidor({ "/api/tags": json(TAGS), "/api/ps": json(PS) });
  try {
    const { conns } = ctxDe();
    const c = await conns.add({ name: "Ollama local", type: "cloud", provider: "openai", baseUrl: `${s.base}/v1`, ollama: true });
    const ms = await conns.cargarModelos(c.id);
    assert.equal(ms[0].id, "bge-m3:latest"); assert.equal(ms[0].cargado, true); assert.equal(ms[0].vram, 689187061);
    assert.equal(conns.get(c.id)!.models![0].id, "bge-m3:latest");
    // el servidor descarga el modelo: al refrescar deja de figurar como cargado
    const s2 = await servidor({ "/api/tags": json(TAGS), "/api/ps": json({ models: [] }) });
    await conns.patch(c.id, { baseUrl: `${s2.base}/v1` });
    const ms2 = await conns.cargarModelos(c.id);
    assert.ok(ms2.every(m => m.cargado === false));
    await s2.cerrar();
  } finally { await s.cerrar(); }
});

test("refrescarLocales: actualiza las conexiones locales, deja la lista vieja si el servidor está caído y sugiere lo detectado que aún no existe", async () => {
  const s = await servidor({ "/api/tags": json(TAGS), "/api/ps": json(PS) });
  try {
    const { conns } = ctxDe();
    const viva = await conns.add({ name: "Viva", type: "cloud", provider: "openai", baseUrl: `${s.base}/v1`, ollama: true });
    const caida = await conns.add({ name: "Caída", type: "cloud", provider: "openai", baseUrl: "http://127.0.0.1:1/v1", ollama: true, models: [{ id: "vieja:1b", origin: "servicio" }] });
    const r = await conns.refrescarLocales({ detectar: async () => [{ tipo: "ollama", nombre: "Ollama local", baseUrl: "http://127.0.0.1:11434/v1", modelos: 3, cargados: 1 }, { tipo: "openai", nombre: "LM Studio local", baseUrl: "http://127.0.0.1:1234/v1", modelos: 2, cargados: 0 }] });
    assert.deepEqual(r.actualizadas, [viva.id]);
    assert.equal(conns.get(viva.id)!.models!.length, 3);
    assert.deepEqual(conns.get(caida.id)!.models!.map(m => m.id), ["vieja:1b"]);
    assert.deepEqual(r.sugerencias.map(x => x.tipo), ["ollama", "openai"]);
  } finally { await s.cerrar(); }
}, { timeout: 20000 });

test("seguridad: el error de un runtime nunca trae la llave y la llave solo viaja en el encabezado al servidor propio", async () => {
  const LLAVE = ["sk", "local0123456789abcdef0123456789"].join("-");
  const s = await servidor({ "/api/tags": json({ error: `Bearer ${LLAVE} rechazada` }, 401) });
  try {
    const { conns } = ctxDe({}, { "pradera:conn:ollama-seguro": LLAVE });
    const c = await conns.add({ name: "ollama seguro", type: "cloud", provider: "openai", baseUrl: `${s.base}/v1`, ollama: true });
    assert.equal(c.id, "ollama-seguro");
    const e = await conns.cargarModelos(c.id).then(() => "", (x: Error) => x.message);
    assert.match(e, /HTTP 401/);
    assert.ok(!e.includes(LLAVE) && !e.includes(LLAVE.slice(0, 12)), e);
    assert.ok(s.hits[0].includes(`auth=Bearer ${LLAVE}`), "la llave va solo como encabezado al servidor configurado");
    assert.ok(!JSON.stringify([conns.all, await conns.detect()]).includes(LLAVE), "ni el estado que va al panel");
  } finally { await s.cerrar(); }
});

// ---------------------------------------------------------------- imagen local
function carpetaSd() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-sd-")), marca = path.join(d, "se-ejecuto.txt");
  const w = (n: string, t = "x") => { const f = path.join(d, n); fs.writeFileSync(f, t); return f; };
  const exe = w("sd-cli.js", `require("fs").writeFileSync(${JSON.stringify(marca)}, "ejecutado")`);
  return { d, marca, exe, model: w("difusion.gguf"), llm: w("texto.gguf"), vae: w("vae.safetensors"), server: path.join(d, "sd-server.exe") };
}

test("imagen local por conexión: «Probar» solo mira los archivos y NUNCA ejecuta el programa", async () => {
  const sd = carpetaSd();
  const { conns } = ctxDe();
  const c = await conns.add({ name: "SD local", type: "cloud", kind: "imagelocal", imagenLocal: { exe: sd.exe, model: sd.model, llm: sd.llm, vae: sd.vae, server: sd.server } });
  const r = await conns.probar(c.id);
  assert.equal(r.estado, "conectada"); assert.equal(r.via, "lectura");
  assert.equal(fs.existsSync(sd.marca), false, "el programa no se ejecutó");
  const info = (await conns.detect()).find(x => x.id === c.id)!;
  assert.deepEqual(info.archivos!.map(a => [a.rol, a.existe]), [["exe", true], ["modelo", true], ["llm", true], ["vae", true], ["server", false]]);
  assert.equal(info.found, true, "sd-server es opcional: que falte no rompe");
  fs.rmSync(sd.vae);
  const r2 = await conns.probar(c.id);
  assert.equal(r2.estado, "error"); assert.match(r2.mensaje!, /VAE/);
  assert.equal((await conns.detect()).find(x => x.id === c.id)!.found, false);
  await assert.rejects(conns.run(c.id, "hola"), /imagen local/);
});

test("al crear una conexión solo se guardan los campos conocidos de imagenLocal; en otra clase de conexión se descartan", async () => {
  assert.deepEqual(imagenLocalLimpia({ exe: " a.exe ", model: "m", llm: "l", vae: "v", server: "", extra: "x", extraArgs: ["--a", 3, "--b"], timeoutS: "90" }), { exe: "a.exe", model: "m", llm: "l", vae: "v", extraArgs: ["--a", "--b"], timeoutS: 90 });
  assert.deepEqual(imagenLocalLimpia(undefined), { exe: "", model: "", llm: "", vae: "" });
  const { conns } = ctxDe();
  const c = await conns.add({ name: "otra", type: "cloud", provider: "openai", baseUrl: "http://127.0.0.1:1234/v1", imagenLocal: { exe: "calc.exe", model: "", llm: "", vae: "" } });
  assert.equal(c.imagenLocal, undefined);
});

test("la tarjeta «Imagen local» elige conexión; vacía = los ajustes pradera.localImage.* de siempre", () => {
  const ajustes: Record<string, unknown> = { "localImage.exe": " E:/sd/sd-cli.exe ", "localImage.model": "E:/m/d.gguf", "localImage.llm": "E:/m/q.gguf", "localImage.vae": "E:/m/v.safetensors", "localImage.extraArgs": ["--vae-tiling"], "localImage.timeoutSeconds": 120 };
  const get = (k: string) => ajustes[k];
  const buscar = (id: string) => (id === "sd1" ? { name: "SD", kind: "imagelocal", imagenLocal: { exe: "C:/otro/sd-cli.exe", model: "C:/otro/d.gguf", llm: "C:/otro/q.gguf", vae: "C:/otro/v.safetensors", timeoutS: 30 } } : id === "txt" ? { name: "Texto", kind: "text" } : undefined);
  const base = cfgFromSettings(get);
  assert.deepEqual(resolverCfgImagen("", get, buscar), base);
  assert.deepEqual(resolverCfgImagen(undefined, get, buscar), base);
  assert.deepEqual(resolverCfgImagen("   ", get, buscar), base);
  assert.equal(base.exe, "E:/sd/sd-cli.exe");
  const c = resolverCfgImagen("sd1", get, buscar);
  assert.deepEqual([c.exe, c.model, c.llm, c.vae, c.timeoutS, c.extraArgs], ["C:/otro/sd-cli.exe", "C:/otro/d.gguf", "C:/otro/q.gguf", "C:/otro/v.safetensors", 30, undefined]);
  assert.throws(() => resolverCfgImagen("nada", get, buscar), /no existe/);
  assert.throws(() => resolverCfgImagen("txt", get, buscar), /no es una conexión «Local · Imagen/);
  const card = CARDS.find(x => x.kind === "localimage")!;
  assert.equal(card.fields.find(f => f.key === "connection")?.type, "localImageConnection");
  assert.equal(card.fields.find(f => f.key === "prompt")?.required, true);
});

test("archivosImagenLocal: cuáles existen; sd-server solo aparece si se configuró", () => {
  const sd = carpetaSd();
  assert.deepEqual(archivosImagenLocal({ imagenLocal: { exe: sd.exe, model: "no-existe.gguf", llm: "", vae: sd.vae } }).map(a => [a.rol, a.existe]), [["exe", true], ["modelo", false], ["llm", false], ["vae", true]]);
  assert.equal(archivosImagenLocal({}).length, 4);
});

// ---------------------------------------------------------------- panel
const info = (x: Partial<ConnectionInfo>): ConnectionInfo => ({ id: "x", name: "x", type: "cloud", ...x });
const OLLAMA = info({ id: "ollama", name: "Ollama local", provider: "openai", baseUrl: "http://127.0.0.1:11434/v1", ollama: true, found: true, modelsAt: "2026-11-21T12:00:00Z",
  models: [{ id: "bge-m3:latest", origin: "servicio", cargado: true, vram: 689187061, expira: "siempre", tamano: 1200000000, cuant: "F16" }, { id: "qwen3:8b", origin: "servicio", cargado: false, tamano: 5225388164, cuant: "Q4_K_M" }] });

test("panel: grupos Local y Cloud, con insignia «cargado» y VRAM, y botón para refrescar", () => {
  const html = conexionesHtml([OLLAMA, info({ id: "claude", name: "Claude Code", type: "cli", cli: "claude", builtin: true }), info({ id: "eleven", name: "ElevenLabs", provider: "elevenlabs", kind: "elevenlabs" })], null);
  const iLocal = html.indexOf('id="cgLocal"'), iCloud = html.indexOf('id="cgCloud"');
  assert.ok(iLocal > 0 && iCloud > iLocal);
  const local = html.slice(iLocal, iCloud), cloud = html.slice(iCloud);
  assert.ok(local.includes("Ollama local") && !local.includes("Claude Code") && cloud.includes("Claude Code") && cloud.includes("ElevenLabs") && !cloud.includes("Ollama local"));
  assert.match(local, /<span class="mbadge ok"[^>]*>cargado · 689 MB VRAM · se queda en memoria<\/span>/);
  assert.match(local, /no cargado/);
  assert.match(local, /1 cargado ahora \(bge-m3:latest\)/);
  assert.match(local, /Local · Ollama · 2 instalados · 1 cargados/);
  assert.match(local, /data-mrefresh="ollama"[^>]*>Actualizar \(instalados y cargados\)/);
  assert.ok(!/data-key="ollama"/.test(local), "Ollama no pide clave");
  assert.match(html, /aria-labelledby="cgLocal"/);
  assert.deepEqual([grupoUbicacion([OLLAMA]).local.length, grupoUbicacion([OLLAMA]).cloud.length], [1, 0]);
});

test("panel: sin colores escritos a mano en el marcado nuevo (solo clases del tema)", () => {
  const sd = info({ id: "sd", name: "SD", kind: "imagelocal", found: false, archivos: [{ rol: "exe", etiqueta: "Programa sd-cli", ruta: "E:/sd/sd-cli.exe", existe: true }, { rol: "vae", etiqueta: "VAE", ruta: "", existe: false }] });
  const html = conexionesHtml([OLLAMA, sd], null, [{ tipo: "openai", nombre: "LM Studio local", baseUrl: "http://127.0.0.1:1234/v1", modelos: 2, cargados: 0 }], false);
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(html.replace(/&#39;/g, "")), "sin hex en el HTML");
  assert.ok(!/style="[^"]*color/i.test(html));
  assert.match(html, /Local · Imagen \(stable-diffusion\.cpp\) · faltan 1 archivo/);
  assert.match(html, /<span class="mbadge bad">falta<\/span>/);
  assert.match(html, /<span class="mbadge ok">existe<\/span>/);
});

test("panel: sugerencias de lo detectado con «Agregar» accesible; mientras busca el botón queda deshabilitado", () => {
  const h = sugerenciasHtml([{ tipo: "ollama", nombre: "Ollama local", baseUrl: "http://127.0.0.1:11434/v1", modelos: 3, cargados: 1 }]);
  assert.match(h, /data-sug-add="ollama\|http:\/\/127\.0\.0\.1:11434\/v1\|Ollama local"/);
  assert.match(h, /aria-label="Agregar Ollama local como conexión"/);
  assert.match(h, /3 modelos · 1 cargado/);
  assert.match(h, /aria-live="polite"/);
  assert.match(sugerenciasHtml([], true), /data-locales disabled/);
  assert.match(sugerenciasHtml([]), /No encontré runtimes nuevos/);
  assert.match(sugerenciasHtml(undefined), /nada sale a internet/);
});

test("panel: el asistente ofrece los tipos locales y pide las rutas de imagen local; todo texto va escapado", () => {
  const locales = TIPOS.filter(t => t[2] === "Local en este equipo").map(t => t[0]);
  assert.deepEqual(locales, ["ollama", "localopenai", "imagelocal"]);
  assert.ok(TIPOS.some(t => /LM Studio \/ llama\.cpp \/ servidor compatible con OpenAI/.test(t[1])));
  const w = { step: 2 as const, tipo: "imagelocal", name: "", url: "", bin: "", model: "", voice: "", sd: { exe: 'E:/<b>x</b>.exe', model: "", llm: "", vae: "", server: "" } };
  const h = conexionesHtml([], w);
  assert.match(h, /id="wSdExe"/); assert.match(h, /id="wSdServer"/);
  assert.ok(!h.includes("<b>x</b>") && h.includes("&lt;b&gt;x&lt;/b&gt;"));
  assert.match(conexionesHtml([], { ...w, tipo: "localopenai" }), /Colibrí/);
  assert.match(conexionesHtml([], { ...w, step: 3, tipo: "imagelocal", id: "sd" }, undefined), /Archivos de stable-diffusion\.cpp|data-wskip/);
  assert.equal(insigniasLocales({ id: "m", cuant: "<i>" }).includes("<i>"), false);
  assert.equal(bytesTxt(689187061), "689 MB"); assert.equal(bytesTxt(500e6), "500 MB"); assert.equal(bytesTxt(undefined), "");
  assert.equal(expiraTexto("2026-11-21T12:10:00Z", Date.parse("2026-11-21T12:00:00Z")), "se descarga en 10 min");
  assert.equal(expiraTexto("2026-11-21T11:00:00Z", Date.parse("2026-11-21T12:00:00Z")), "se descarga ya");
  assert.match(modelosHtml(OLLAMA), /cargado · 689 MB VRAM/);
  assert.match(archivosHtml(info({ id: "sd", kind: "imagelocal" })), /Sin datos todavía/);
});
