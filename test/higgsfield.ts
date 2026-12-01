/**
 * HIGGSFIELD (2026-11-28): cliente + tarjeta con un servidor FALSO (sin red, sin llave real, sin gastar). Forma de la API según docs.higgsfield.ai:
 * POST /<modelo>/<flujo> → {request_id,status_url,cancel_url}; GET status_url → queued|in_progress|completed(video.url)|failed|nsfw|canceled.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { HiggsError, HIGGS_BASE, motivoDestinoNoPublico, armarPedido, costoEstimado, crearClip, descargarClip, esperarClip, generarClip, motivoTope, type HiggsFetch, type HiggsRespuesta } from "../src/runner/higgsfield";
import { pasoHiggsfield, type DepsHiggs } from "../src/runner/higgsfieldPaso";
import { GastoDiario } from "../src/runner/higgsfieldDia";
import { FlowRunner } from "../src/runner/engine";
import { EventEmitter, config } from "./vscode-stub";
import type { Bot, FlowTemplate, RunRecord } from "../src/types";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const KEY = { keyId: "hf_id_AAAA1111BBBB", secret: ["hf", "secret", "CCCC2222DDDD3333"].join("_") };
type Llamada = { url: string; method: string; headers: Record<string, string>; body?: string };
const res = (status: number, cuerpo: unknown, h: Record<string, string> = {}): HiggsRespuesta => ({ status, text: async () => typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo), arrayBuffer: async () => new TextEncoder().encode(String(cuerpo)).buffer as ArrayBuffer, headers: { get: n => h[n.toLowerCase()] ?? null } });
const VIDEO_TXT = "VIDEO-MP4-FALSO";

/** Servidor falso: `estados` = lo que va diciendo el status_url, uno por consulta (el último se repite). */
function servidor(o: { estados?: unknown[]; submit?: HiggsRespuesta } = {}) {
  const llamadas: Llamada[] = []; let n = 0;
  const f: HiggsFetch = async (url, init) => {
    llamadas.push({ url, method: init.method, headers: init.headers, body: typeof init.body === "string" ? init.body : init.body ? "<bytes>" : undefined });
    if (url.endsWith("/files/generate-upload-url")) return res(200, { public_url: "https://cdn.hf.test/ref.png", upload_url: "https://s3.test/put?sig=1", upload_headers: { "Content-Type": "image/png" } });
    if (url.startsWith("https://s3.test/put")) return res(200, "");
    if (init.method === "POST" && url.includes("/cancel")) return res(202, "");
    if (init.method === "POST") return o.submit ?? res(200, { status: "queued", request_id: "req-1", status_url: `${HIGGS_BASE}/requests/req-1/status`, cancel_url: `${HIGGS_BASE}/requests/req-1/cancel` });
    if (url.includes("/requests/")) { const e = o.estados ?? [{ status: "completed", video: { url: "https://cdn.hf.test/out.mp4" } }]; return res(200, e[Math.min(n++, e.length - 1)]); }
    if (url === "https://cdn.hf.test/out.mp4") return res(200, VIDEO_TXT);
    return res(404, "");
  };
  return { f, llamadas };
}
const sinEsperar = { dormir: async () => {}, uuid: () => "idem-1" };
const texto = (b: Uint8Array) => new TextDecoder().decode(b);

test("sin llave (o a medias): HiggsError sin_llave y NO se llama a la red", async () => {
  for (const llave of [{}, { keyId: KEY.keyId }, { secret: KEY.secret }, { keyId: " ", secret: " " }]) {
    const s = servidor();
    await assert.rejects(crearClip({ llave, fetch: s.f, ...sinEsperar }, { prompt: "x" }), (e: unknown) => e instanceof HiggsError && e.codigo === "sin_llave" && /no se llamó a la red/i.test(e.message));
    assert.equal(s.llamadas.length, 0);
  }
});
test("flujo feliz texto→video: POST al modelo, Authorization con la llave, sondeo, descarga SIN Authorization", async () => {
  const s = servidor({ estados: [{ status: "queued" }, { status: "in_progress" }, { status: "completed", video: { url: "https://cdn.hf.test/out.mp4" }, expires_at: "2026-12-05T00:00:00Z" }] });
  const r = await generarClip({ llave: KEY, fetch: s.f, ...sinEsperar }, { prompt: "un faro bajo la tormenta", duracion: 5, aspecto: "9:16", sonido: false });
  assert.equal(texto(r.bytes), VIDEO_TXT); assert.equal(r.requestId, "req-1");
  const post = s.llamadas[0]; assert.equal(post.method, "POST"); assert.equal(post.url, `${HIGGS_BASE}/kling-video/v2.6/pro/text-to-video`);
  assert.equal(post.headers.authorization, `Key ${KEY.keyId}:${KEY.secret}`); assert.equal(post.headers["idempotency-key"], "idem-1");
  assert.deepEqual(JSON.parse(post.body!), { prompt: "un faro bajo la tormenta", duration: 5, aspect_ratio: "9:16", sound: "off" });
  assert.equal(s.llamadas.filter(l => l.url.includes("/status")).length, 3);
  const bajada = s.llamadas.at(-1)!; assert.equal(bajada.url, "https://cdn.hf.test/out.mp4"); assert.equal(bajada.headers.authorization, undefined);
});
test("imagen→video: imagen local se sube (PUT sin credenciales) y su public_url va como image_url; URL https va directa", async () => {
  const s = servidor();
  await crearClip({ llave: KEY, fetch: s.f, ...sinEsperar }, { prompt: "p", imagen: { bytes: new Uint8Array([1, 2]), tipo: "image/png" } });
  const put = s.llamadas.find(l => l.method === "PUT")!; assert.equal(put.headers.authorization, undefined);
  const post = s.llamadas.find(l => l.url.endsWith("/image-to-video"))!; assert.equal(JSON.parse(post.body!).image_url, "https://cdn.hf.test/ref.png");
  const s2 = servidor(); await crearClip({ llave: KEY, fetch: s2.f, ...sinEsperar }, { prompt: "p", imagen: "https://ejemplo.cl/a.png" });
  assert.equal(JSON.parse(s2.llamadas[0].body!).image_url, "https://ejemplo.cl/a.png"); assert.equal(s2.llamadas.length, 1);
  await assert.rejects(crearClip({ llave: KEY, fetch: s2.f }, { prompt: "p", imagen: "http://inseguro/a.png" }), /https/);
});
test("parámetros inválidos se rechazan antes de la red", () => {
  assert.throws(() => armarPedido({ prompt: "" }), /Falta el prompt/);
  assert.throws(() => armarPedido({ prompt: "x", duracion: 7 }), /5 o 10/);
  assert.throws(() => armarPedido({ prompt: "x", aspecto: "4:3" }), /16:9/);
  assert.throws(() => armarPedido({ prompt: "x", modelo: "../etc" }), /no es válido/);
});
test("tiempo agotado: HiggsError tiempo, intenta cancelar y menciona el id", async () => {
  let t = 0; const s = servidor({ estados: [{ status: "in_progress" }] });
  const cfg = { llave: KEY, fetch: s.f, dormir: async (ms: number) => { t += ms; }, ahora: () => t, uuid: () => "i" };
  const tr = await crearClip(cfg, { prompt: "x" });
  await assert.rejects(esperarClip(cfg, tr, { esperaMs: 30_000 }), (e: unknown) => e instanceof HiggsError && e.codigo === "tiempo" && /req-1/.test(e.message));
  assert.ok(s.llamadas.some(l => l.url.endsWith("/cancel")));
  assert.ok(t <= 30_000);
});
test("estados terminales y errores HTTP, con motivo en español", async () => {
  const caso = async (estado: unknown) => { const s = servidor({ estados: [estado] }); return generarClip({ llave: KEY, fetch: s.f, ...sinEsperar }, { prompt: "x" }).catch(e => e as HiggsError); };
  assert.equal(((await caso({ status: "nsfw" })) as HiggsError).codigo, "contenido");
  assert.match(((await caso({ status: "failed", error: "boom" })) as HiggsError).message, /no pudo generar el clip: boom/);
  assert.equal(((await caso({ status: "canceled" })) as HiggsError).codigo, "fallo");
  const http = async (st: number, b: unknown, h = {}) => crearClip({ llave: KEY, fetch: servidor({ submit: res(st, b, h) }).f, ...sinEsperar }, { prompt: "x" }).catch(e => e as HiggsError);
  assert.equal((await http(401, { detail: "Invalid credentials" })).codigo, "llave_invalida");
  assert.equal((await http(403, { detail: "Insufficient balance" })).codigo, "sin_saldo");
  assert.match((await http(403, { detail: "Insufficient balance" })).message, /saldo/);
  assert.equal((await http(422, { detail: [{ msg: "bad" }] })).codigo, "parametros");
  const l = await http(429, { detail: "account_queue_full" }, { "retry-after": "7" }); assert.equal(l.codigo, "limite"); assert.match(l.message, /7 s/);
});
test("5xx al crear se reintenta con la MISMA Idempotency-Key; una falla de red también", async () => {
  const llamadas: Llamada[] = []; let n = 0;
  const f: HiggsFetch = async (url, init) => { llamadas.push({ url, method: init.method, headers: init.headers }); if (++n === 1) return res(503, "x"); if (n === 2) throw new Error("ECONNRESET"); return res(200, { request_id: "r", status_url: `${HIGGS_BASE}/requests/r/status` }); };
  const t = await crearClip({ llave: KEY, fetch: f, ...sinEsperar }, { prompt: "x" });
  assert.equal(t.requestId, "r"); assert.equal(llamadas.length, 3); assert.deepEqual([...new Set(llamadas.map(l => l.headers["idempotency-key"]))], ["idem-1"]);
});
test("la llave nunca viaja a una status_url de otro servidor", async () => {
  const s = servidor({ submit: res(200, { request_id: "r", status_url: "https://malo.example/requests/r/status" }) });
  await assert.rejects(crearClip({ llave: KEY, fetch: s.f, ...sinEsperar }, { prompt: "x" }), /otro servidor/);
});
test("la llave no aparece en el error aunque el servicio la repita", async () => {
  const e = await crearClip({ llave: KEY, fetch: servidor({ submit: res(401, { detail: `bad ${KEY.keyId}:${KEY.secret} y ${KEY.secret}` }) }).f, ...sinEsperar }, { prompt: "x" }).catch(x => x as HiggsError);
  assert.ok(!e.message.includes(KEY.secret) && !e.message.includes(KEY.keyId), e.message);
  const e2 = await crearClip({ llave: KEY, fetch: async () => { throw new Error(`fallo con ${KEY.secret}`); }, ...sinEsperar }, { prompt: "x" }).catch(x => x as HiggsError);
  assert.ok(!e2.message.includes(KEY.secret), e2.message);
});
test("descarga: vacía o con error HTTP falla con motivo", async () => {
  await assert.rejects(descargarClip({ llave: KEY, fetch: async () => res(404, ""), ...sinEsperar }, "https://cdn.hf.test/x.mp4"), /7 días/);
  await assert.rejects(descargarClip({ llave: KEY, fetch: async () => res(200, ""), ...sinEsperar }, "https://cdn.hf.test/x.mp4"), /vacío/);
  await assert.rejects(descargarClip({ llave: KEY, fetch: async () => res(200, "x"), ...sinEsperar }, "ftp://x"), /https/);
});
test("costo estimado y topes (módulo puro)", () => {
  assert.equal(costoEstimado(5), 0.67); assert.equal(costoEstimado(10), 1.34); assert.equal(costoEstimado(undefined, 1), 1);
  assert.equal(motivoTope({ clips: 2, usd: 1.34 }, { maxClips: 3, maxUsd: 3 }, 0.67), undefined);
  assert.match(motivoTope({ clips: 3, usd: 2 }, { maxClips: 3, maxUsd: 99 }, 0.67)!, /Tope de clips/);
  assert.match(motivoTope({ clips: 1, usd: 2.5 }, { maxClips: 9, maxUsd: 3 }, 0.67)!, /Tope de gasto/);
  assert.match(motivoTope({ clips: 0, usd: 0 }, { maxClips: 0, maxUsd: 3 }, 0.67)!, /Tope de clips/);
});

// ---------- la tarjeta (respaldo, topes, costo anotado)
function deps(o: { llave?: () => Promise<{ keyId?: string; secret?: string }>; maxClips?: number; maxUsd?: number } = {}) {
  const s = servidor(), disco = new Map<string, Uint8Array>(), anotaciones: Array<{ costUsd: number; model: string }> = [], logs: string[] = [];
  const d: DepsHiggs = { llave: o.llave ?? (async () => KEY), http: { fetch: s.f, ...sinEsperar }, topes: { maxClips: o.maxClips ?? 3, maxUsd: o.maxUsd ?? 3 }, usdPorClip: 0.67, gasto: { clips: 0, usd: 0 },
    leerArchivo: async f => { const b = disco.get(f); if (!b) throw new Error("no existe"); return b; }, escribirArchivo: async (f, b) => { disco.set(f, b); }, resolverRuta: p => p,
    anotar: a => anotaciones.push({ costUsd: a.costUsd, model: a.model }), log: l => logs.push(l) };
  return { d, s, disco, anotaciones, logs };
}
const paso = { prompt: "faro", path: "salida/clip" };

test("tarjeta: sin cuenta o sin llave → generado=false con aviso claro, cero llamadas, cero gasto, no lanza", async () => {
  for (const llave of [async () => { throw new Error("No tienes ninguna cuenta de Higgsfield."); }, async () => ({})]) {
    const t = deps({ llave }); const r = await pasoHiggsfield(paso, t.d);
    assert.equal(r.generado, false); assert.equal(r.motivo, "sin_llave"); assert.match(r.aviso, /sigue con el motor de la plantilla/); assert.match(r.aviso, /se gastó nada/i);
    assert.equal(t.s.llamadas.length, 0); assert.equal(t.anotaciones.length, 0); assert.equal(t.d.gasto.clips, 0);
  }
});
test("tarjeta: flujo feliz guarda el .mp4, anota el costo y cuenta el clip", async () => {
  const t = deps(); const r = await pasoHiggsfield({ ...paso, duracion: "10", aspecto: "16:9" }, t.d);
  assert.equal(r.ok, true); assert.equal(r.generado, true); assert.equal(r.archivo, "salida/clip.mp4"); assert.equal(texto(t.disco.get("salida/clip.mp4")!), VIDEO_TXT);
  assert.equal(r.costoUsd, 1.34); assert.deepEqual(t.anotaciones, [{ costUsd: 1.34, model: "higgsfield/kling-video/v2.6/pro" }]);
  assert.equal(r.clips, 1); assert.equal(r.gastoUsd, 1.34);
});
test("tarjeta: imagen local → image-to-video; imagen inexistente avisa sin gastar", async () => {
  const t = deps(); t.disco.set("ref.png", new Uint8Array([9]));
  assert.equal((await pasoHiggsfield({ ...paso, imagen: "ref.png" }, t.d)).generado, true);
  assert.ok(t.s.llamadas.some(l => l.url.endsWith("/image-to-video")));
  const t2 = deps(); const r = await pasoHiggsfield({ ...paso, imagen: "falta.png" }, t2.d); assert.equal(r.generado, false); assert.match(r.aviso, /No existe la imagen/); assert.equal(t2.s.llamadas.length, 0);
});
test("tarjeta: tope de clips por corrida — el 4.º no llama a la API", async () => {
  const t = deps(); const rs = [];
  for (let i = 0; i < 4; i++) rs.push(await pasoHiggsfield({ ...paso, path: `s/c${i}` }, t.d));
  assert.deepEqual(rs.map(r => r.generado), [true, true, true, false]); assert.equal(rs[3].motivo, "tope"); assert.match(rs[3].aviso, /Tope de clips/);
  assert.equal(t.s.llamadas.filter(l => l.method === "POST" && l.url.endsWith("text-to-video")).length, 3);
  assert.equal(t.anotaciones.length, 3); assert.equal(t.d.gasto.clips, 3);
});
test("tarjeta: tope de gasto — un clip de 10 s que lo superaría no se pide", async () => {
  const t = deps({ maxUsd: 1 }); const r = await pasoHiggsfield({ ...paso, duracion: 10 }, t.d);
  assert.equal(r.generado, false); assert.equal(r.motivo, "tope"); assert.match(r.aviso, /Tope de gasto/); assert.equal(t.s.llamadas.length, 0); assert.equal(t.d.gasto.usd, 0);
  assert.equal((await pasoHiggsfield({ ...paso, duracion: 5 }, t.d)).generado, true);
});
test("tarjeta: contenido rechazado / sin saldo / tiempo agotado → aviso y sigue; lo ya creado sí cuenta como gasto", async () => {
  const nsfw = deps(); nsfw.d.http = { fetch: servidor({ estados: [{ status: "nsfw" }] }).f, ...sinEsperar };
  const r1 = await pasoHiggsfield(paso, nsfw.d); assert.equal(r1.generado, false); assert.equal(r1.motivo, "contenido"); assert.equal(r1.costoUsd, 0.67); assert.equal(nsfw.d.gasto.clips, 1);
  const saldo = deps(); saldo.d.http = { fetch: servidor({ submit: res(403, { detail: "Insufficient balance" }) }).f, ...sinEsperar };
  const r2 = await pasoHiggsfield(paso, saldo.d); assert.equal(r2.motivo, "sin_saldo"); assert.equal(r2.costoUsd, 0); assert.equal(saldo.d.gasto.clips, 0); assert.equal(saldo.anotaciones.length, 0);
  let tt = 0; const lento = deps(); lento.d.http = { fetch: servidor({ estados: [{ status: "in_progress" }] }).f, dormir: async ms => { tt += ms; }, ahora: () => tt, uuid: () => "i" };
  const r3 = await pasoHiggsfield({ ...paso, espera: 20 }, lento.d); assert.equal(r3.motivo, "tiempo"); assert.match(r3.aviso, /sigue con el motor/); assert.equal(lento.d.gasto.clips, 1);
});
test("tarjeta: la llave nunca aparece en el aviso, el registro ni lo anotado", async () => {
  const t = deps(); t.d.http = { fetch: servidor({ submit: res(401, { detail: `llave ${KEY.keyId}:${KEY.secret}` }) }).f, ...sinEsperar };
  const r = await pasoHiggsfield(paso, t.d);
  const todo = JSON.stringify([r, t.logs, t.anotaciones]); assert.ok(!todo.includes(KEY.secret) && !todo.includes(KEY.keyId), todo);
});
test("tarjeta mal armada (sin prompt o sin destino) sí es error de configuración y no toca la red", async () => {
  const t = deps();
  await assert.rejects(pasoHiggsfield({ path: "x" }, t.d), /Falta el prompt/); await assert.rejects(pasoHiggsfield({ prompt: "x" }, t.d), /Falta dónde guardar/); assert.equal(t.s.llamadas.length, 0);
});

// ================= RONDA DE CORRECCIÓN (QA/Homura): topes reservados en sincronía, subflujos, tope diario, destinos, seco
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
/** Servidor falso con latencia real (cada llamada cede el turno): así 6 ramas a la vez SÍ se entrelazan. */
function servidorLento() {
  const s = servidor(); const f: HiggsFetch = async (u, i) => { await sleep(2); return s.f(u, i); };
  return { f, llamadas: s.llamadas, posts: () => s.llamadas.filter(l => l.method === "POST" && /\/(text|image)-to-video$/.test(l.url)).length };
}
function depsCon(f: HiggsFetch, o: { maxClips?: number; maxUsd?: number; dia?: GastoDiario; maxDia?: number; gasto?: DepsHiggs["gasto"]; seco?: boolean } = {}): DepsHiggs {
  return { llave: async () => ({ ...KEY, cuenta: "cta1" }), http: { fetch: f, ...sinEsperar }, topes: { maxClips: o.maxClips ?? 3, maxUsd: o.maxUsd ?? 3 }, usdPorClip: 0.67, gasto: o.gasto ?? { clips: 0, usd: 0 },
    ...(o.dia ? { dia: { reservar: (c: string, u: number) => o.dia!.reservar(c, u, o.maxDia ?? 5), devolver: (c: string, u: number) => o.dia!.devolver(c, u) } } : {}), ...(o.seco ? { seco: true } : {}),
    leerArchivo: async () => new Uint8Array([1]), escribirArchivo: async () => {}, resolverRuta: p => p, anotar: () => {}, log: () => {} };
}

test("6 ramas EN PARALELO con maxClips=3 y un solo contador: ≤ 3 POST y ≤ US$ 3 (la reserva es síncrona)", async () => {
  const sv = servidorLento(), gasto = { clips: 0, usd: 0 };
  const rs = await Promise.all(Array.from({ length: 6 }, (_, i) => pasoHiggsfield({ prompt: "p", path: `s/c${i}` }, depsCon(sv.f, { gasto, maxClips: 3, maxUsd: 3 }))));
  assert.equal(sv.posts(), 3); assert.equal(rs.filter(r => r.generado).length, 3); assert.equal(rs.filter(r => r.motivo === "tope").length, 3);
  assert.ok(gasto.usd <= 3 && gasto.clips === 3, JSON.stringify(gasto));
  // y por dinero: 6 clips de 10 s (US$ 1,34) con tope de US$ 3 → solo 2
  const sv2 = servidorLento(), g2 = { clips: 0, usd: 0 };
  await Promise.all(Array.from({ length: 6 }, (_, i) => pasoHiggsfield({ prompt: "p", path: `s/d${i}`, duracion: 10 }, depsCon(sv2.f, { gasto: g2, maxClips: 99, maxUsd: 3 }))));
  assert.equal(sv2.posts(), 2); assert.ok(g2.usd <= 3);
});
test("la reserva se devuelve si la creación falla sin cobro posible (403) y se conserva si es ambigua (red)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hf-dia-")), dia = new GastoDiario(dir, () => "2026-11-28");
  const g = { clips: 0, usd: 0 };
  const saldo = depsCon(servidor({ submit: res(403, { detail: "Insufficient balance" }) }).f, { gasto: g, dia });
  assert.equal((await pasoHiggsfield({ prompt: "p", path: "s/a" }, saldo)).motivo, "sin_saldo"); assert.deepEqual(g, { clips: 0, usd: 0 }); assert.equal(dia.gastadoHoy("cta1"), 0);
  const caida = depsCon(async () => { throw new Error("ECONNRESET"); }, { gasto: g, dia }); caida.http = { fetch: caida.http.fetch, dormir: async () => {}, uuid: () => "i" };
  assert.equal((await pasoHiggsfield({ prompt: "p", path: "s/b" }, caida)).motivo, "red"); assert.equal(g.clips, 1); assert.equal(dia.gastadoHoy("cta1"), 0.67);
});
test("tope DIARIO por cuenta: persistido en disco por fecha, reinicia al cambiar de día, falla cerrado si el archivo está dañado", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hf-dia-")); let hoy = "2026-11-28";
  const dia = () => new GastoDiario(dir, () => hoy), sv = servidor();
  const corre = (d: GastoDiario) => pasoHiggsfield({ prompt: "p", path: "s/x" }, depsCon(sv.f, { dia: d, maxDia: 1.5, maxClips: 99, maxUsd: 99 }));
  assert.equal((await corre(dia())).generado, true); assert.equal((await corre(dia())).generado, true);      // 1,34 ≤ 1,5 — OTRA instancia lee el disco
  const r3 = await corre(dia()); assert.equal(r3.generado, false); assert.equal(r3.motivo, "tope"); assert.match(r3.aviso, /Tope diario/); assert.equal(sv.llamadas.filter(l => l.method === "POST" && l.url.endsWith("text-to-video")).length, 2);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "higgsfield-gasto.json"), "utf8")).cta1.usd, 1.34);
  hoy = "2026-11-29"; assert.equal((await corre(dia())).generado, true);                                           // otro día: cupo nuevo
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "higgsfield-gasto.json"), "utf8")).cta1.fecha, "2026-11-29");
  assert.deepEqual(fs.readdirSync(dir).filter(f => f.endsWith(".tmp")), []);                                      // escritura atómica: sin temporales
  // dos cuentas no se mezclan
  const d = dia(); assert.equal(d.reservar("otra", 0.67, 1.5), undefined); assert.equal(d.gastadoHoy("otra"), 0.67);
  // archivo dañado: no se regala un día nuevo
  fs.writeFileSync(path.join(dir, "higgsfield-gasto.json"), "{no es json"); const antes = sv.llamadas.length;
  const rd = await corre(dia()); assert.equal(rd.generado, false); assert.match(rd.aviso, /archivo dañado/); assert.equal(sv.llamadas.length, antes);
});
test("tope diario con 6 ramas a la vez: reserva síncrona también en el día", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hf-dia-")), dia = new GastoDiario(dir, () => "2026-11-28"), sv = servidorLento();
  await Promise.all(Array.from({ length: 6 }, (_, i) => pasoHiggsfield({ prompt: "p", path: `s/c${i}` }, depsCon(sv.f, { dia, maxDia: 2, maxClips: 99, maxUsd: 99 }))));
  assert.equal(sv.posts(), 2); assert.ok(dia.gastadoHoy("cta1") <= 2);
});
test("seguridad de destinos: solo https público; la llave no va a http ni a otro host; redirecciones a mano", async () => {
  for (const u of ["http://cdn.hf.test/a.mp4", "https://localhost/a", "https://127.0.0.1/a", "https://10.0.0.5/a", "https://192.168.1.2/a", "https://172.20.0.1/a", "https://169.254.169.254/latest", "https://[::1]/a", "https://[fd00::1]/a", "https://[::ffff:10.0.0.1]/a", "https://intranet/a", "https://srv.internal/a", "ftp://x.test/a", "no-url"]) assert.ok(motivoDestinoNoPublico(u), u);
  for (const u of ["https://cdn.hf.test/a.mp4", "https://d1.cloudfront.net/x", "https://172.32.0.1/a"]) assert.equal(motivoDestinoNoPublico(u), undefined, u);
  // status_url por http (mismo host) → rechazada, y no se le manda la llave
  const s1 = servidor({ submit: res(200, { request_id: "r", status_url: "http://api.higgsfield.ai/requests/r/status" }) });
  await assert.rejects(crearClip({ llave: KEY, fetch: s1.f, ...sinEsperar }, { prompt: "x" }), /no es https/); assert.equal(s1.llamadas.length, 1);
  // upload_url hacia una IP privada: no se sube nada
  const s2 = servidor(); const f2: HiggsFetch = async (u, i) => u.endsWith("/files/generate-upload-url") ? res(200, { public_url: "https://cdn.hf.test/r.png", upload_url: "https://10.0.0.7/put" }) : s2.f(u, i);
  await assert.rejects(crearClip({ llave: KEY, fetch: f2, ...sinEsperar }, { prompt: "x", imagen: { bytes: new Uint8Array([1]), tipo: "image/png" } }), /subida que es una dirección privada/); assert.equal(s2.llamadas.filter(l => l.method === "PUT").length, 0);
  // video hacia localhost / http: no se descarga
  const nunca: HiggsFetch = async () => { throw new Error("no debía llamar"); };
  for (const u of ["https://localhost/v.mp4", "http://cdn.hf.test/v.mp4", "https://192.168.0.9/v.mp4"]) await assert.rejects(descargarClip({ llave: KEY, fetch: nunca, ...sinEsperar }, u), /no se descarga/);
  // redirección: a mano, revalidada; a un destino interno se corta, a uno público se sigue; todas las llamadas llevan redirect:manual
  const vistos: Array<{ u: string; r?: string }> = [];
  const redir: HiggsFetch = async (u, i) => { vistos.push({ u, r: i.redirect }); if (u === "https://cdn.hf.test/a.mp4") return res(302, "", { location: "https://cdn2.hf.test/b.mp4" }); if (u === "https://cdn2.hf.test/b.mp4") return res(200, "OK-VIDEO"); if (u === "https://cdn.hf.test/evil.mp4") return res(302, "", { location: "https://169.254.169.254/latest" }); return res(404, ""); };
  assert.equal(texto(await descargarClip({ llave: KEY, fetch: redir, ...sinEsperar }, "https://cdn.hf.test/a.mp4")), "OK-VIDEO");
  await assert.rejects(descargarClip({ llave: KEY, fetch: redir, ...sinEsperar }, "https://cdn.hf.test/evil.mp4"), /no se descarga/);
  assert.ok(vistos.every(v => v.r === "manual") && !vistos.some(v => v.u.includes("169.254")));
  const s3 = servidor(); await generarClip({ llave: KEY, fetch: s3.f, ...sinEsperar }, { prompt: "x" });
  // (el servidor falso no guarda `redirect`: se comprueba con uno que sí)
  const todos: string[] = []; const f3: HiggsFetch = async (u, i) => { todos.push(String(i.redirect)); return s3.f(u, i); };
  await generarClip({ llave: KEY, fetch: f3, ...sinEsperar }, { prompt: "x" }); assert.ok(todos.length >= 3 && todos.every(x => x === "manual"), todos.join());
});
test("prueba en seco: la tarjeta jamás llama a la API ni reserva, esté o no marcada como «escribe»", async () => {
  const sv = servidor(), gasto = { clips: 0, usd: 0 };
  const r = await pasoHiggsfield({ prompt: "p", path: "s/x" }, depsCon(sv.f, { seco: true, gasto }));
  assert.equal(r.generado, false); assert.equal(r.motivo, "seco"); assert.match(r.aviso, /Prueba en seco/); assert.equal(sv.llamadas.length, 0); assert.deepEqual(gasto, { clips: 0, usd: 0 });
});

// ---------- por el MOTOR real (FlowRunner): el contador de la corrida llega a los subflujos
function mundoMotor(o: { maxClips: number; fetch: HiggsFetch }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-higgs-"));
  const trig = { id: "t", kind: "trigger", title: "Iniciar", trigger: "manual" };
  const sub = { id: "sub", name: "Sub", steps: [trig, { id: "clip", kind: "higgsfield", title: "Clip", op: "clip", prompt: "faro {{trigger.body}}", path: path.join(dir, "v-{{trigger.body}}.mp4"), saveAs: "clip" }, { id: "r", kind: "logic", title: "Devolver", op: "return", value: "{{steps.clip.generado}}" }] };
  const principal = { id: "principal", name: "Principal", steps: [trig,
    { id: "e", kind: "logic", title: "Por cada fila", op: "each", rows: "[1,2,3,4]", saveAs: "fila" },
    { id: "f", kind: "logic", title: "Subflujo", op: "call", flow: "sub", input: "{{steps.fila}}", saveAs: "res" },
    { id: "fin", kind: "logic", title: "Fin", op: "endEach", value: "{{steps.res}}", saveAs: "todas" }] };
  const tpl = { schema: "pradera.flow/1", id: "hf", name: "HF", version: 1, steps: principal.steps, flows: [principal, sub] } as unknown as FlowTemplate;
  const bot: Bot = { schema: "pradera.bot/1", id: "bh", name: "hf", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "fake", vars: {}, template: { id: "hf", version: 1 } };
  const recs: RunRecord[] = [];
  const store = { get bots() { return [bot]; }, bot: (id: string) => (id === bot.id ? bot : undefined), template: () => tpl, onChange: new EventEmitter<void>().event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async (x: RunRecord) => { recs.push(x); }, secretValues: () => [], webhookToken: async () => undefined };
  const cuentas = { resolve: async () => ({ account: { id: "cta1" }, secrets: { keyId: KEY.keyId, keySecret: KEY.secret } }), secretsOf: async () => [KEY.keyId, KEY.secret] };
  config["higgsfield.maxClips"] = o.maxClips; config["higgsfield.maxUsd"] = 99; config["higgsfield.maxUsdDia"] = 99;
  const runner = new FlowRunner(store as never, { run: async () => "[]" } as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(dir, "motor"), undefined, undefined, { autoPoll: false, higgsfieldFetch: o.fetch } as never, cuentas as never);
  return { dir, runner, tpl, recs, run: async () => { await runner.run("bh", { type: "manual" } as never); return recs[recs.length - 1]; } };
}
test("MOTOR: un subflujo dentro de «Por cada fila» comparte el tope de la corrida (no estrena 3 clips por vuelta)", async () => {
  const s = servidor(), m = mundoMotor({ maxClips: 2, fetch: s.f });
  try {
    const rec = await m.run(); assert.equal(rec.ok, true, rec.error);
    assert.equal(s.llamadas.filter(l => l.method === "POST" && l.url.endsWith("text-to-video")).length, 2);
    const fin = rec.steps.find(x => x.id === "fin")!; assert.deepEqual(JSON.parse(String(fin.output)).map(String), ["true", "true", "false", "false"]);
    // el costo estimado quedó medido en el registro de la corrida (gasto de la corrida y de la marca)
    const costo = rec.steps.reduce((a, x) => a + (x.llmTotal?.costUsd ?? 0), 0); assert.ok(Math.abs(costo - 1.34) < 1e-6, String(costo));
    assert.ok(!JSON.stringify(rec).includes(KEY.secret));
  } finally { delete config["higgsfield.maxClips"]; delete config["higgsfield.maxUsd"]; delete config["higgsfield.maxUsdDia"]; }
});
test("MOTOR: en una prueba (en seco) la tarjeta no llama a la API aunque se declare sin «escribe»", async () => {
  const s = servidor(), m = mundoMotor({ maxClips: 9, fetch: s.f });
  try {
    const clip = (m.tpl.flows![1].steps as unknown as Array<Record<string, unknown>>).find(x => x.id === "clip")!; clip.writes = false;
    const r = await m.runner.test(m.tpl, "sub"); assert.equal(s.llamadas.length, 0, JSON.stringify(r.steps.map(x => x.output)));
  } finally { delete config["higgsfield.maxClips"]; delete config["higgsfield.maxUsd"]; delete config["higgsfield.maxUsdDia"]; }
});
