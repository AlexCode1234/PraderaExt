/**
 * Pruebas del lote 0.21 «LinkedIn»: video por la API oficial, «Probar» del canal, elección automática y el compositor web con el preajuste red:"linkedin".
 * Las llama test/harness.ts. NUNCA toca LinkedIn real: la API es un servidor HTTP local en 127.0.0.1 que imita la de LinkedIn (la base se inyecta)
 * y el compositor es una página local de mentira. Ningún token real: el valor de prueba se arma por partes y se busca en todo lo que salga.
 */
import * as fs from "node:fs/promises";
import * as fss from "node:fs";
import * as path from "node:path";
import * as http from "node:http";
import { Notifier } from "../src/runner/notify";
import { publishLinkedInVideo, validateLinkedInVideo, linkedinHeaders, buildLinkedInPost, LI_LIMITS } from "../src/runner/linkedin";
import { composeOnPage, REDES } from "../src/runner/social";
import { findBrowser } from "../src/runner/video";
import { FlowRunner } from "../src/runner/engine";
import { validateFlow, buildContract } from "../src/agent/contract";
import { tarjetaSale } from "../src/agent/objetivo";
import { CARDS } from "../src/catalog";
import { EventEmitter } from "./vscode-stub";
import type { Bot, FlowTemplate, RunEvent, RunRecord, Step } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const TOKEN = ["TOKEN", "de", "prueba", "7f3c9a"].join("-");
const AUTOR = "urn:li:person:abc123";
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const fallo = async (p: Promise<unknown>) => p.then(() => "", e => String((e as Error).message));

interface Hit { method: string; url: string; headers: http.IncomingHttpHeaders; body: Buffer }
interface Modo { init?: number; part2Fallas?: number; partSiempre?: boolean; estados?: string[]; fallaProc?: boolean; post?: number; userinfo?: number; versionRetirada?: boolean; captionsFalla?: boolean }

export async function linkedinTests(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  console.log("LinkedIn: video por la API (servidor local), Probar, elección automática y compositor web (página local)");
  const dir = path.join(tmp, "linkedin"); await fs.mkdir(dir, { recursive: true });

  // ------------------------------------------------------------------ la API de mentira
  const hits: Hit[] = []; let modo: Modo = {}; let polls = 0, parte2 = 0;
  const srv = http.createServer((req, res) => {
    const ch: Buffer[] = []; req.on("data", d => ch.push(d)); req.on("end", () => {
      const body = Buffer.concat(ch), u = new URL(req.url ?? "/", "http://x"), h: Hit = { method: req.method ?? "", url: req.url ?? "", headers: req.headers, body }; hits.push(h);
      const j = (code: number, o: unknown, hd: Record<string, string> = {}) => { res.writeHead(code, { "content-type": "application/json", ...hd }); res.end(JSON.stringify(o)); };
      const restCall = u.pathname.startsWith("/rest/");
      if (restCall && modo.versionRetirada && req.headers["linkedin-version"] === "200001") return j(426, { status: 426, code: "NONEXISTENT_VERSION", message: "Requested version 200001 is not active" });
      if (u.pathname === "/v2/userinfo") { if (modo.userinfo) return j(modo.userinfo, { message: "x" }); return j(200, { sub: "abc123", name: "Ana Prueba" }); }
      if (u.pathname === "/rest/videos" && u.searchParams.get("action") === "initializeUpload") {
        if (modo.init) return j(modo.init, modo.init === 403 ? { status: 403, message: "Accessing this video resource is forbidden. Please check your permissions for this resource" } : { status: modo.init, code: "X", message: "no" });
        const r = JSON.parse(body.toString()).initializeUploadRequest as { fileSizeBytes: number; uploadCaptions: boolean }; const port = (srv.address() as { port: number }).port, n = Math.ceil(r.fileSizeBytes / LI_LIMITS.part);
        return j(200, { value: { video: "urn:li:video:VID1", uploadToken: "", uploadUrlsExpireAt: Date.now() + 1e6,
          uploadInstructions: Array.from({ length: n }, (_, i) => ({ firstByte: i * LI_LIMITS.part, lastByte: Math.min((i + 1) * LI_LIMITS.part, r.fileSizeBytes) - 1, uploadUrl: `http://127.0.0.1:${port}/up/${i + 1}?sau=firmada` })),
          ...(r.uploadCaptions ? { captionsUploadUrl: `http://127.0.0.1:${port}/cap?ut=1` } : {}) } });
      }
      const up = /^\/up\/(\d+)$/.exec(u.pathname);
      if (up) {
        if (modo.partSiempre && up[1] === "2") return j(503, {});
        if (up[1] === "2" && parte2++ < (modo.part2Fallas ?? 0)) return j(503, {});
        res.writeHead(200, { etag: `"etag-${up[1]}"`, "content-length": "0" }); return void res.end();
      }
      if (u.pathname === "/cap") { if (modo.captionsFalla) return j(500, {}); res.writeHead(201); return void res.end(); }
      if (u.pathname === "/rest/videos" && u.searchParams.get("action") === "finalizeUpload") return j(200, {});
      if (u.pathname === "/rest/videos/urn%3Ali%3Avideo%3AVID1" || u.pathname === "/rest/videos/urn:li:video:VID1") {
        const est = modo.estados ?? ["AVAILABLE"], e = est[Math.min(polls++, est.length - 1)];
        return j(200, { id: "urn:li:video:VID1", status: e, ...(e === "PROCESSING_FAILED" ? { processingFailureReason: "formato no válido" } : {}) });
      }
      if (u.pathname.startsWith("/rest/videos/")) return j(404, { status: 404, message: "Could not find entity" });
      if (u.pathname === "/rest/posts" && req.method === "POST") { if (modo.post) return j(modo.post, { status: modo.post, message: "no" }); return j(201, {}, { "x-restli-id": "urn:li:share:777" }); }
      j(404, {});
    });
  });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  const reset = (m: Modo = {}) => { hits.length = 0; modo = m; polls = 0; parte2 = 0; };
  const rest = () => hits.filter(h => h.url.startsWith("/rest/") || h.url.startsWith("/v2/"));
  const mp4 = async (name: string, bytes: number) => { const f = path.join(dir, name); await fs.writeFile(f, Buffer.alloc(bytes, 7)); return f; };
  const big = await mp4("grande.mp4", 9_500_000);           // 3 partes: 4194304 + 4194304 + 1111392
  const sub = path.join(dir, "grande.srt"); await fs.writeFile(sub, "1\n00:00:00,000 --> 00:00:02,000\nHola\n");
  const rapido = { base, pollMs: 15, retryMs: 10 };
  const lines: string[] = [];
  const pub = (o: Partial<Parameters<typeof publishLinkedInVideo>[0]> = {}) => publishLinkedInVideo({ token: TOKEN, author: AUTOR, text: "Mira este video", video: big, version: "202610", log: l => lines.push(l), ...rapido, ...o });

  try {
    // ---- validación previa: sin red
    reset();
    const vacio = await mp4("vacio.mp4", 10);
    const mov = path.join(dir, "v.mov"); await fs.writeFile(mov, Buffer.alloc(200_000));
    const errs = [
      await fallo(pub({ video: path.join(dir, "no-existe.mp4") })), await fallo(pub({ video: mov })), await fallo(pub({ maxBytes: 1_000_000 })), await fallo(pub({ video: vacio })),
      await fallo(pub({ text: "x".repeat(3001) })), await fallo(pub({ author: "persona:123" })), await fallo(pub({ token: "" })),
    ];
    ok("validación: archivo inexistente, extensión no admitida, muy grande, muy chico, texto de más de 3.000, autor mal escrito y falta de token — cada uno con su mensaje", /No existe el video/.test(errs[0]) && /solo admite video MP4/.test(errs[1]) && /admite hasta 1 MB/.test(errs[2]) && /pide al menos 75 KB/.test(errs[3]) && /3001 caracteres.*3000/.test(errs[4]) && /no está bien escrito/.test(errs[5]) && /Falta el token/.test(errs[6]), errs.join(" | "));
    eq("validación: nada de eso tocó la red", hits.length, 0);
    ok("validación: texto de exactamente 3.000 caracteres pasa", validateLinkedInVideo(big, "x".repeat(3000)) === 9_500_000);

    // ---- el camino feliz: partes con ETag, subtítulos, finalizar, esperar disponible y publicar
    reset({ estados: ["PROCESSING", "PROCESSING", "AVAILABLE"] }); lines.length = 0;
    const r = await pub({ title: "Titular del video" });
    const init = JSON.parse(hits.find(h => h.url.startsWith("/rest/videos?action=initializeUpload"))!.body.toString()).initializeUploadRequest;
    eq("initializeUpload: owner, tamaño real, subtítulos sí (hay .srt) y miniatura no", [init.owner, init.fileSizeBytes, init.uploadCaptions, init.uploadThumbnail], [AUTOR, 9_500_000, true, false]);
    const puts = hits.filter(h => h.method === "PUT");
    eq("subida por partes: 3 trozos con los bytes que indicó LinkedIn (4 MB, 4 MB y el resto)", puts.map(p => p.body.length), [4194304, 4194304, 9_500_000 - 2 * 4194304]);
    ok("subida: application/octet-stream y SIN el token (la dirección firmada basta)", puts.every(p => p.headers["content-type"] === "application/octet-stream" && !p.headers.authorization));
    const fin = JSON.parse(hits.find(h => h.url.startsWith("/rest/videos?action=finalizeUpload"))!.body.toString()).finalizeUploadRequest;
    eq("finalizeUpload: el video, el uploadToken y los ETag de cada parte (sin comillas) en el orden de las instrucciones", [fin.video, fin.uploadToken, fin.uploadedPartIds], ["urn:li:video:VID1", "", ["etag-1", "etag-2", "etag-3"]]);
    ok("subtítulos: el .srt de al lado se subió (multipart con metadata y file)", hits.some(h => h.url.startsWith("/cap") && /name="metadata"/.test(h.body.toString("latin1")) && /name="file"/.test(h.body.toString("latin1")) && /Hola/.test(h.body.toString("latin1"))) && r.subtitulos === true);
    eq("espera: consultó el estado hasta AVAILABLE (3 veces) y solo entonces publicó", [hits.filter(h => h.url.includes("urn%3Ali%3Avideo%3AVID1") && h.method === "GET").length, hits.findIndex(h => h.url === "/rest/posts") > hits.findIndex(h => h.method === "GET" && h.url.includes("VID1"))], [3, true]);
    const post = JSON.parse(hits.find(h => h.url === "/rest/posts")!.body.toString());
    eq("publicación: autor, texto, PUBLIC y el video en content.media.id con su título", [post.author, post.commentary, post.visibility, post.lifecycleState, post.content.media.id, post.content.media.title], [AUTOR, "Mira este video", "PUBLIC", "PUBLISHED", "urn:li:video:VID1", "Titular del video"]);
    ok("cabeceras de /rest: Bearer, Linkedin-Version (la pedida) y X-Restli-Protocol-Version 2.0.0", rest().filter(h => h.url.startsWith("/rest/")).every(h => h.headers.authorization === `Bearer ${TOKEN}` && h.headers["linkedin-version"] === "202610" && h.headers["x-restli-protocol-version"] === "2.0.0"));
    eq("resultado: id y enlace del post", [r.id, r.url], ["urn:li:share:777", "https://www.linkedin.com/feed/update/urn:li:share:777/"]);
    ok("el registro cuenta los 5 pasos y NO contiene el token", lines.length >= 7 && lines.some(l => /paso 5\/5/.test(l)) && !lines.concat(r.mensaje).join("\n").includes(TOKEN));

    // ---- sin .srt, o si los subtítulos fallan: sigue
    const solo = await mp4("solo.mp4", 200_000);
    reset(); const r2 = await pub({ video: solo });
    eq("sin .srt: uploadCaptions false, una sola parte y publica", [JSON.parse(hits.find(h => h.url.includes("initializeUpload"))!.body.toString()).initializeUploadRequest.uploadCaptions, hits.filter(h => h.method === "PUT").length, !!r2.id], [false, 1, true]);
    await fs.copyFile(sub, path.join(dir, "solo.srt")); reset({ captionsFalla: true }); lines.length = 0;
    const r3 = await pub({ video: solo });
    ok("subtítulos que fallan: el video se publica igual, sin ellos, y lo dice", !!r3.id && r3.subtitulos === false && lines.some(l => /subtítulos no se pudieron subir/.test(l)));

    // ---- reintento por parte y tope
    reset({ part2Fallas: 2 });
    const r4 = await pub();
    eq("reintento: la parte 2 falló dos veces (503) y a la tercera pasó; el resto del flujo siguió", [hits.filter(h => h.url.startsWith("/up/2")).length, !!r4.id], [3, true]);
    reset({ partSiempre: true });
    const e5 = await fallo(pub());
    ok("reintento agotado: dice qué parte (2 de 3), que fueron 3 intentos y qué hacer; no cerró ni publicó nada", /parte 2 de 3.*3 intentos.*vuelve a ejecutar/.test(e5) && hits.filter(h => h.url.startsWith("/up/2")).length === 3 && !hits.some(h => h.url.includes("finalizeUpload") || h.url === "/rest/posts"), e5);

    // ---- espera del procesamiento: tope y falla de LinkedIn
    reset({ estados: ["PROCESSING"] });
    const t0 = Date.now(), e6 = await fallo(pub({ video: solo, maxWaitMs: 150 }));
    ok("tope de espera: dice que sigue procesando, que el video quedó subido y que NO se publicó", /sigue procesando/.test(e6) && /urn:li:video:VID1/.test(e6) && /no se publicó/.test(e6) && !hits.some(h => h.url === "/rest/posts") && Date.now() - t0 < 3000, e6);
    reset({ estados: ["PROCESSING", "PROCESSING_FAILED"] });
    const e7 = await fallo(pub({ video: solo }));
    ok("LinkedIn no pudo procesar el video: lo dice con su motivo y no publica", /no pudo procesar el video \(formato no válido\)/.test(e7) && !hits.some(h => h.url === "/rest/posts"), e7);

    // ---- errores de la API, dichos en español y sin el token
    reset({ init: 401 }); const e8 = await fallo(pub({ video: solo }));
    reset({ init: 403 }); const e9 = await fallo(pub({ video: solo }));
    reset({ versionRetirada: true }); const e10 = await fallo(pub({ video: solo, version: "200001" }));
    reset({ post: 403 }); const e11 = await fallo(pub({ video: solo }));
    reset({ init: 400 }); const e12 = await fallo(pub({ video: solo }));
    ok("401: el token venció o se revocó y dónde guardar uno nuevo", /401/.test(e8) && /venció|revocó/.test(e8) && /Canales de aviso/.test(e8), e8);
    ok("403: habla del permiso (w_member_social / w_organization_social, administrador y dueño del URN)", /403/.test(e9) && /w_member_social/.test(e9) && /w_organization_social/.test(e9) && /administrador/.test(e9), e9);
    ok("versión de API retirada (426): dice cuál era y dónde cambiarla", /426/.test(e10) && /200001/.test(e10) && /retiró/.test(e10) && /Versión de la API/.test(e10), e10);
    ok("falla al publicar tras subir: el video ya quedó procesado y el mensaje lo dice", /403/.test(e11) && /ya quedó subido y procesado \(urn:li:video:VID1\)/.test(e11), e11);
    ok("400: video no admitido, con los límites (MP4, 3 s a 30 min, 75 KB a 500 MB)", /400/.test(e12) && /MP4/.test(e12) && /500 MB/.test(e12), e12);
    ok("ningún error contiene el token", [e5, e6, e7, e8, e9, e10, e11, e12].every(e => !e.includes(TOKEN)));
    ok("la versión por defecto sigue siendo la del mes anterior y el cuerpo sin media no lleva content", linkedinHeaders(TOKEN, undefined, new Date(Date.UTC(2026, 10, 16)))["linkedin-version"] === "202610" && !("content" in buildLinkedInPost(AUTOR, "x")));

    // ================================================================== el canal (Notifier): elección automática, Probar, registros
    const gs = new Map<string, unknown>(), sec = new Map<string, string>();
    const ctx = { globalState: { get: (k: string, d?: unknown) => gs.get(k) ?? d, update: async (k: string, v: unknown) => { gs.set(k, v); } }, secrets: { get: async (k: string) => sec.get(k), store: async (k: string, v: string) => { sec.set(k, v); }, delete: async (k: string) => { sec.delete(k); } } };
    const nf = new Notifier(ctx as never); nf.linkedinBase = base; nf.linkedinTiming = { pollMs: 15, retryMs: 10 };
    reset();
    const sinCanal = await fallo(nf.linkedinPublish("hola", { video: solo }));
    ok("canal sin configurar: indica Conectar LinkedIn, conserva el video y no inicia la subida", /canal no está configurado/i.test(sinCanal) && /Conectar LinkedIn/.test(sinCanal) && /conserva el video/.test(sinCanal) && hits.length === 0, sinCanal);
    await nf.save({ linkedin: { mode: "webhook", url: "http://127.0.0.1:9/x" } });
    ok("elección automática, canal por webhook: tampoco sirve para video y lo explica", /webhook \(el webhook no recibe videos\)/.test(await fallo(nf.linkedinPublish("hola", { video: solo }))));
    await nf.save({ linkedin: { mode: "api", author: AUTOR, version: "202610" } });
    ok("elección automática, sin token: dice que falta el token", /falta el token/.test(await fallo(nf.linkedinPublish("hola", { video: solo }))));
    sec.set("pradera:channel:linkedin", TOKEN);
    ok("video e imagen a la vez: se rechaza sin tocar la red", /video o una imagen, no los dos/.test(await fallo(nf.linkedinPublish("hola", { video: solo, image: solo }))) && hits.length === 0);
    ok("«lista por API» según info()", (await nf.info()).linkedinReady === true);
    // «Probar»: lee, no publica
    reset();
    const probado = await nf.linkedinProbar();
    ok("Probar: muestra el nombre de la cuenta y que no publicó; solo hizo lecturas (GET) y nada se subió ni publicó", /Ana Prueba/.test(probado) && /No se publicó nada/.test(probado) && hits.length > 0 && hits.every(h => h.method === "GET") && !hits.some(h => h.url === "/rest/posts" || h.method === "PUT"), probado + " | " + hits.map(h => h.method + h.url).join(","));
    ok("Probar: sin fecha guardada avisa que LinkedIn no informa el vencimiento; el token no aparece", /no informa cuándo vence/.test(probado) && !probado.includes(TOKEN));
    gs.set("pradera:channel:linkedin:savedAt", Date.now() - 10 * 86_400_000);
    ok("Probar: con la fecha en que guardaste el token, estima el vencimiento (≈60 días)", /vencería hacia el/.test(await nf.linkedinProbar()));
    reset({ userinfo: 403 }); const p403 = await nf.linkedinProbar();
    ok("Probar con token sin openid/profile: sigue válido y avisa que no puede leer el nombre", /openid\/profile/.test(p403) && /funciona/.test(p403));
    reset({ userinfo: 401 }); const p401 = await fallo(nf.linkedinProbar());
    ok("Probar con token vencido: error claro, sin el token", /401/.test(p401) && /venció|revocó/.test(p401) && !p401.includes(TOKEN), p401);
    await nf.save({ linkedin: { mode: "api", author: "urn:li:person:abc123", version: "200001" } }); reset({ versionRetirada: true });
    ok("Probar con versión retirada: lo dice", /retiró/.test(await fallo(nf.linkedinProbar())));
    await nf.save({ linkedin: { mode: "api", author: "ana", version: "202610" } });
    ok("Probar con el autor mal escrito: lo dice antes de llamar a nada", /no está bien escrito/.test(await fallo(nf.linkedinProbar())));
    await nf.save({ linkedin: { mode: "api", author: AUTOR, version: "202610" } });
    // con el canal listo, el video sale por la API
    reset(); const viaNf = await nf.linkedinPublish("hola canal", { video: solo, videoTitle: "T" });
    ok("elección automática, canal listo: usa la API y devuelve {id, url}", viaNf.id === "urn:li:share:777" && /\/urn:li:share:777\/$/.test(viaNf.url ?? "") && hits.some(h => h.url === "/rest/posts"));
    // imagen por la API (camino de siempre) sigue andando contra la base inyectada
    reset();
    const img = path.join(dir, "i.png"); await fs.writeFile(img, Buffer.from("89504e470d0a1a0a", "hex"));
    const imgSrv = http.createServer((q, s) => { const c: Buffer[] = []; q.on("data", d => c.push(d)); q.on("end", () => { hits.push({ method: q.method ?? "", url: q.url ?? "", headers: q.headers, body: Buffer.concat(c) }); if (q.url?.startsWith("/rest/images")) { s.writeHead(200, { "content-type": "application/json" }); s.end(JSON.stringify({ value: { uploadUrl: `http://127.0.0.1:${(imgSrv.address() as { port: number }).port}/img-up`, image: "urn:li:image:I1" } })); } else if (q.url === "/rest/posts") { s.writeHead(201, { "x-restli-id": "urn:li:share:888" }); s.end(); } else { s.writeHead(200); s.end(); } }); });
    await new Promise<void>(r => imgSrv.listen(0, "127.0.0.1", r));
    const nfi = new Notifier(ctx as never); nfi.linkedinBase = `http://127.0.0.1:${(imgSrv.address() as { port: number }).port}`;
    const ri = await nfi.linkedinPublish("con imagen", { image: img }); imgSrv.closeAllConnections?.(); await new Promise<void>(r => imgSrv.close(() => r()));
    ok("imagen por la API: sigue funcionando (texto + imagen) y devuelve el id", ri.id === "urn:li:share:888" && JSON.parse(hits.find(h => h.url === "/rest/posts")!.body.toString()).content.media.id === "urn:li:image:I1");

    // ---- por el motor: el token no queda en registros, errores ni historial; y el aviso se clasifica como salida a terceros
    const recs: RunRecord[] = [], out: string[] = [];
    const tpl = (steps: unknown[]): FlowTemplate => ({ schema: "pradera.flow/1", id: "li", name: "LI", version: 1, steps: [{ id: "t", kind: "trigger", title: "i", trigger: "manual" }, ...steps] }) as never;
    const bots: Bot[] = [{ schema: "pradera.bot/1", id: "p1", name: "Publicista", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "x", vars: {}, template: { id: "li", version: 1 }, publicacion: "directo" }];
    const mk = (t: FlowTemplate) => {
      const store = { get bots() { return bots; }, bot: (id: string) => bots.find(x => x.id === id), template: () => t, onChange: new EventEmitter<void>().event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async (rr: RunRecord) => { recs.push(rr); }, secretValues: () => [TOKEN] };
      return new FlowRunner(store as never, { run: async () => "[]" } as never, { appendLine: (l: string) => { out.push(l); }, append: () => {}, show: () => {} } as never, path.join(tmp, "storage-li"), nf);
    };
    const correr = async (t: FlowTemplate) => { const r = mk(t); const f = new Promise<RunEvent>(res => { const d = r.onEvent(ev => { if (ev.type === "run:end") { d.dispose(); res(ev); } }); }); await r.run("p1", { type: "manual" }); const e = await f; r.dispose(); return e; };
    reset();
    const e1 = await correr(tpl([{ id: "n", kind: "notify", title: "Publicar", channel: "linkedin", message: "hola desde el flujo", video: solo, videoTitle: "T", writes: true, saveAs: "publicado" }]));
    ok("motor: notify linkedin con video publica por la API y el flujo termina bien", e1.type === "run:end" && e1.ok === true && hits.some(h => h.url === "/rest/posts"), JSON.stringify(e1).slice(0, 300));
    ok("motor: el id y el enlace del post quedan en el registro de la ejecución", JSON.stringify(recs).includes("urn:li:share:777"));
    reset({ init: 403 });
    const e2 = await correr(tpl([{ id: "n", kind: "notify", title: "Publicar", channel: "linkedin", message: "hola", video: solo, writes: true }]));
    ok("motor: con la API rechazando, el flujo falla con el motivo en español", e2.type === "run:end" && !e2.ok && /w_member_social/.test(JSON.stringify(e2)), JSON.stringify(e2).slice(0, 300));
    ok("el token no aparece en el registro de salida, en el historial ni en los errores del motor", ![out.join("\n"), JSON.stringify(recs), JSON.stringify(e1), JSON.stringify(e2)].some(t => t.includes(TOKEN)));
    const T = (extra: Record<string, unknown>) => tarjetaSale({ id: "x", title: "x", ...extra } as unknown as Step);
    ok("modo Objetivo: notify linkedin con video sigue clasificado como salida a terceros (y el aviso del IDE no)", !!T({ kind: "notify", channel: "linkedin", message: "m", video: "{{steps.video}}" }) && !T({ kind: "notify", message: "m" }));

    // ---- contrato, catálogo y plantilla
    const base0 = { schema: "pradera.flow/1", id: "x", name: "x", version: 1 };
    const trig = { id: "t", kind: "trigger", title: "i", trigger: "manual" };
    ok("contrato: notify linkedin con video SOLO es válido; con video e image juntos, no", validateFlow({ ...base0, steps: [trig, { id: "n", kind: "notify", title: "n", channel: "linkedin", message: "m", video: "{{steps.video}}", writes: true }] } as never) === null && /solo uno/.test(String(validateFlow({ ...base0, steps: [trig, { id: "n", kind: "notify", title: "n", channel: "linkedin", message: "m", video: "a.mp4", image: "b.png", writes: true }] } as never))));
    ok("contrato: web compose con red linkedin no necesita url ni selectores; sin red ni url falla; red desconocida falla; publicar:si con red no exige el selector", validateFlow({ ...base0, steps: [trig, { id: "w", kind: "web", op: "compose", title: "w", red: "linkedin", perfil: "~/p", archivo: "a.mp4", texto: "t", writes: true }] } as never) === null
      && /dirección|url/.test(String(validateFlow({ ...base0, steps: [trig, { id: "w", kind: "web", op: "compose", title: "w", perfil: "~/p" }] } as never))) && /no tiene preajuste/.test(String(validateFlow({ ...base0, steps: [trig, { id: "w", kind: "web", op: "compose", title: "w", red: "tiktok", perfil: "~/p" }] } as never)))
      && validateFlow({ ...base0, steps: [trig, { id: "w", kind: "web", op: "compose", title: "w", red: "linkedin", perfil: "~/p", publicar: "si", writes: true }] } as never) === null);
    const c = buildContract({ mcpLines: [], skills: [], facts: [], context: {}, templates: [], bots: [] });
    ok("contrato del agente: describe el campo video del aviso de LinkedIn y el preajuste red", /notify\s+\{channel:"linkedin", message, image\? \| video\?/.test(c) && /red:"linkedin"/.test(c));
    const cn = CARDS.find(x => x.kind === "notify" && x.op === "linkedin"), cw = CARDS.find(x => x.kind === "web" && x.op === "compose");
    ok("catálogo: «Publicar en LinkedIn» tiene video y título; «Preparar publicación (web)» tiene el preajuste «red» con LinkedIn", !!cn && ["message", "image", "video", "videoTitle"].every(k => cn.fields.some(f => f.key === k)) && !!cw && cw.fields.some(f => f.key === "red" && JSON.stringify(f.options).includes("linkedin")) && cw.defaults.red === "");
    const plantilla = JSON.parse(await fs.readFile(path.join(root, "templates", "noticia-ia-video-linkedin.flow.json"), "utf8")) as FlowTemplate & { vars: Record<string, { default: string }> };
    const st = (id: string) => plantilla.steps.find(s => s.id === id) as unknown as Record<string, unknown>;
    const sw = st("s16") as { cases: Array<{ equals: string; to: string }>; default: string };
    ok("plantilla: valida; PUBLICAR vale api por defecto; api → video por la API, navegador → compositor con red linkedin (sin selectores), imagen → texto + imagen", validateFlow(plantilla) === null && plantilla.vars.PUBLICAR.default === "api"
      && sw.default === "s17a" && sw.cases.some(x => x.equals === "navegador" && x.to === "s17") && sw.cases.some(x => x.equals === "imagen" && x.to === "s18")
      && st("s17a").kind === "notify" && st("s17a").channel === "linkedin" && st("s17a").video === "{{steps.video}}" && st("s17a").next === "s19"
      && st("s17").op === "compose" && st("s17").red === "linkedin" && !("selectorTexto" in st("s17")) && !("selectorArchivo" in st("s17")) && !("url" in st("s17")) && st("s17").publicar === ""
      && st("s18").image === "{{steps.imagen.archivo}}" && !("video" in st("s18"))
      && plantilla.steps.findIndex(s => s.id === "s15") < plantilla.steps.findIndex(s => s.id === "s17a"));
    ok("skill de avisos: explica el video por la API, el canal y la tarjeta web con red linkedin", /video/.test(await fs.readFile(path.join(root, "skills", "avisos.md"), "utf8")) && /"red":"linkedin"/.test(await fs.readFile(path.join(root, "skills", "avisos.md"), "utf8")));
    ok("preajuste linkedin: varias alternativas por paso (por rol/aria/texto), no solo clases", REDES.linkedin.abrir.length >= 4 && REDES.linkedin.texto.length >= 3 && REDES.linkedin.abrir.every(s => s.startsWith("::-p-")) && REDES.linkedin.publicar.length >= 3);
  } finally { srv.closeAllConnections?.(); await new Promise<void>(r => srv.close(() => r())); }

  // ================================================================== compositor web con el preajuste (página local de mentira)
  if (!findBrowser()) { console.log("  omitida  compositor con preajuste en el navegador: no hay Chrome/Edge"); return; }
  const ev: string[] = [];
  const pagina = (extra = "", modoSubida: "ok" | "eterna" = "ok") => `<!doctype html><title>feed</title><button aria-label="Start a post" id="b" type="button">Start a post</button>
<div role="dialog" id="d" style="display:none"><div contenteditable="true" role="textbox" id="t" style="min-height:40px;border:1px solid #888"></div><button aria-label="Add media" id="m" type="button">media</button><input type="file" id="f" style="display:none"><div id="pb"></div><button aria-label="Post" id="p" type="button">Post</button></div>${extra}
<script>
const E=(k,v)=>fetch("/evt?k="+k+"&v="+encodeURIComponent(v||""));
b.onclick=()=>{d.style.display="block";E("abrio")};
f.onchange=e=>{E("archivo",e.target.files[0].name);pb.innerHTML='<div role="progressbar" aria-label="Subiendo">45%</div>';${modoSubida === "ok" ? 'setTimeout(()=>{pb.innerHTML="";E("subida-fin");const n=document.createElement("button");n.setAttribute("aria-label","Next");n.textContent="Next";n.onclick=()=>{E("siguiente");n.remove()};d.appendChild(n)},1300)' : ""}};
t.oninput=e=>E("texto",t.innerText);
p.onclick=()=>E("publicar","1");
</script>`;
  const pages: Record<string, string> = {
    "/li": pagina(),
    "/li-abierto": pagina().replace('style="display:none"', ""),
    "/li-lenta": pagina("", "eterna"),
    "/li-sin-boton": pagina().replace(/<button aria-label="Start a post"[^>]*>[^<]*<\/button>/, ""),
    "/li-otro": '<!doctype html><title>x</title><div id="otro" contenteditable="true" style="min-height:30px;border:1px solid #888"></div><input type="file" id="f"><script>otro.oninput=e=>fetch("/evt?k=otro&v="+encodeURIComponent(otro.innerText))</script>',
    "/li-login": '<!doctype html><title>Sign in</title><input type="text" id="u"><input type="password" id="pw"><button>Sign in</button><script>u.oninput=e=>fetch("/evt?k=usuario&v="+e.target.value);pw.oninput=e=>fetch("/evt?k=clave&v="+e.target.value)</script>',
  };
  const psrv = http.createServer((req, res) => {
    const u = new URL(req.url ?? "/", "http://x");
    if (u.pathname === "/evt") { ev.push(`${u.searchParams.get("k")}${u.searchParams.get("v") ? "=" + u.searchParams.get("v") : ""}`); res.writeHead(204); res.end(); return; }
    const p = pages[u.pathname]; if (!p) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(p);
  });
  await new Promise<void>(r => psrv.listen(0, "127.0.0.1", r));
  const pbase = `http://127.0.0.1:${(psrv.address() as { port: number }).port}`;
  const video = path.join(dir, "promo.mp4"); await fs.writeFile(video, Buffer.from("00000018667479706d703432", "hex"));
  const shots = path.join(dir, "capturas");
  try {
    // lo normal: abre el cuadro, adjunta, ESPERA el fin de la subida, escribe y SE DETIENE
    ev.length = 0; const log: string[] = [];
    const r = await composeOnPage({ red: "linkedin", url: pbase + "/li", profile: path.join(dir, "perfil-li-1"), file: video, text: "Primera línea\nSegunda *línea* #ia", visible: false, shotsDir: shots, timeoutMs: 60000, log: l => log.push(l) });
    await wait(500);
    eq("preajuste linkedin: estado «listo» (se detuvo) con el video y el texto", [r.estado, path.basename(r.archivo)], ["listo", "promo.mp4"]);
    ok("recorrió los pasos en orden: abrir → sesión → cuadro → adjuntar → esperar la subida → texto → detenerse", /abrir.*comprobar la sesión.*abrir el cuadro.*adjuntar el video.*esperar a que termine.*escribir el texto.*detenerse/s.test((r.pasos ?? []).join(" ")) && log.filter(l => /^paso \d/.test(l)).length >= 7, (r.pasos ?? []).join(" | "));
    const iA = ev.indexOf("archivo=promo.mp4"), iF = ev.indexOf("subida-fin"), iS = ev.indexOf("siguiente"), iT = ev.findIndex(e => e.startsWith("texto="));
    ok("esperó a que terminara la subida (barra de progreso) ANTES de pulsar «Siguiente» y de escribir el texto", iA >= 0 && iF > iA && iS > iF && iT > iS, ev.join(" | "));
    ok("el texto llegó completo (con salto de línea) y NO se pulsó Publicar", ev.some(e => e.startsWith("texto=") && e.includes("Segunda") && e.includes("#ia")) && !ev.some(e => e.startsWith("publicar")));
    ok("sin ventana visible el compositor queda «preparado, sin publicar»", /sin publicar/.test(r.nota));

    // dirección que ya abre el cuadro: no hace falta pulsar «empezar una publicación»
    ev.length = 0; await composeOnPage({ red: "linkedin", url: pbase + "/li-abierto", profile: path.join(dir, "perfil-li-2"), text: "hola", visible: false, shotsDir: shots, timeoutMs: 60000 }); await wait(300);
    ok("cuadro ya abierto: escribe sin pulsar el botón de empezar", !ev.includes("abrio") && ev.some(e => e.startsWith("texto=hola")));

    // sobreescritura: selectorTexto manda sobre el preajuste
    ev.length = 0; await composeOnPage({ red: "linkedin", url: pbase + "/li-otro", profile: path.join(dir, "perfil-li-3"), text: "personalizado", selText: "#otro", visible: false, shotsDir: shots, timeoutMs: 60000 }).catch(() => undefined); await wait(300);
    ok("selectorTexto sobreescribe al preajuste (escribe donde la tarjeta dijo)", ev.includes("otro=personalizado"), ev.join("|"));

    // publicar:si solo pulsa el botón del preajuste cuando se pide
    ev.length = 0; const p2 = await composeOnPage({ red: "linkedin", url: pbase + "/li", profile: path.join(dir, "perfil-li-4"), file: video, text: "ok", publish: true, visible: false, shotsDir: shots, timeoutMs: 60000 }); await wait(400);
    ok("publicar:si con el preajuste pulsa «Post» (sin selector escrito) y lo dice", p2.estado === "publicado" && ev.includes("publicar=1"), ev.join("|"));

    // sesión no iniciada: se detiene, no escribe nada, dice que la persona inicie sesión
    ev.length = 0; const lg = await fallo(composeOnPage({ red: "linkedin", url: pbase + "/li-login", profile: path.join(dir, "perfil-li-5"), file: video, text: "no debe escribirse", visible: false, shotsDir: shots, timeoutMs: 60000 })); await wait(300);
    ok("sin sesión: pide iniciar sesión, explica que Pradera nunca escribe usuario ni contraseña, que queda guardada en el perfil, y no escribió ni subió nada", /pide iniciar sesión/.test(lg) && /nunca escribe usuarios ni contraseñas/.test(lg) && /perfil/.test(lg) && !ev.some(e => /^(usuario|clave|archivo|texto)/.test(e)), lg + "|" + ev.join("|"));

    // selector ausente: captura y nombra el paso
    await fs.rm(shots, { recursive: true, force: true }).catch(() => undefined);
    const sb = await fallo(composeOnPage({ red: "linkedin", url: pbase + "/li-sin-boton", profile: path.join(dir, "perfil-li-6"), text: "x", visible: false, shotsDir: shots, timeoutMs: 4000, navMs: 60000 }));
    const png = fss.existsSync(shots) ? fss.readdirSync(shots).filter(f => f.endsWith(".png")) : [];
    ok("selector ausente: dice QUÉ paso falló (abrir el cuadro de publicación) y dónde quedó la captura (un PNG real)", /abrir el cuadro de publicación/.test(sb) && /Dejé una captura/.test(sb) && png.length === 1 && fss.statSync(path.join(shots, png[0])).size > 500 && sb.includes(shots), sb + "|" + png.join(","));
    // subida que nunca termina: tope y paso
    const ln = await fallo(composeOnPage({ red: "linkedin", url: pbase + "/li-lenta", profile: path.join(dir, "perfil-li-7"), file: video, text: "x", visible: false, shotsDir: shots, timeoutMs: 60000, uploadMs: 2000 }));
    ok("subida que no termina: tope de espera, nombra el paso «esperar a que termine de subir» y deja captura", /sigue subiéndose/.test(ln) && /esperar a que termine de subir/.test(ln) && /Dejé una captura/.test(ln), ln);
    ok("red desconocida: lo dice con los preajustes que hay", /No conozco la red «myspace».*linkedin/.test(await fallo(composeOnPage({ red: "myspace", profile: path.join(dir, "p0") }))));
    ok("sin url y sin red: la dirección no es válida", /no es válida/.test(await fallo(composeOnPage({ profile: path.join(dir, "p0") }))));
  } finally { psrv.closeAllConnections?.(); await new Promise<void>(r => psrv.close(() => r())); }
}
