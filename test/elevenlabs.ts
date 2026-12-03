/**
 * Pruebas del lote «ElevenLabs» (las llama test/harness.ts): conexión, voz, efectos, música, transcripción, errores y secretos.
 * NADA sale a internet ni se llama a ElevenLabs: un servidor HTTP falso en 127.0.0.1 hace de ElevenLabs y registra cada petición.
 */
import * as fs from "node:fs/promises";
import * as http from "node:http";
import * as path from "node:path";
import * as zlib from "node:zlib";
import { validateFlow } from "../src/agent/contract";
import { CARDS } from "../src/catalog";
import { Connections } from "../src/runner/llm";
import { baseSegura, mensajeHttp, limpiar, ELEVEN_BASE } from "../src/runner/eleven";
import { validarGuion, compilarGuion, catalogo, leerImagenUsuario, IMAGEN_MAX_BYTES } from "../src/runner/guion";
import { renderVideoDetailed, findBrowser, evalEnPagina, probeGuiones } from "../src/runner/video";
import { FlowRunner } from "../src/runner/engine";
import { medirAudio } from "../src/runner/oido";
import { composeOnPage } from "../src/runner/social";
import { EventEmitter } from "./vscode-stub";
import type { Bot, FlowTemplate, RunEvent } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const reject = async (p: Promise<unknown>) => p.then(() => "", e => String((e as Error).message));
const KEY = "sk_PRUEBA_llave_que_no_debe_salir_1234567890";

function fakeMp3(frames: number): Buffer {
  const one = Buffer.alloc(417); one[0] = 0xff; one[1] = 0xfb; one[2] = 0x90; one[3] = 0x00;
  return Buffer.concat(Array.from({ length: frames }, () => one));
}
function wav(seconds: number, hz = 440, amp = 0.5, rate = 24000): Buffer {
  const n = Math.round(seconds * rate), b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0, "latin1"); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8, "latin1");
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36, "latin1"); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * hz * i / rate) * amp * 32767 * Math.min(1, i / 200, (n - i) / 200)), 44 + i * 2);
  return b;
}

interface Hit { method: string; url: string; headers: http.IncomingHttpHeaders; body: Buffer }
async function fakeEleven() {
  const hits: Hit[] = []; let mode = "ok";
  const mp3 = fakeMp3(80);
  const srv = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", c => chunks.push(c as Buffer));
    req.on("end", () => {
      hits.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers, body: Buffer.concat(chunks) });
      if (mode === "401") { res.writeHead(401, { "content-type": "application/json" }); res.end(JSON.stringify({ detail: { status: "invalid_api_key", message: `Invalid API key: ${req.headers["xi-api-key"]}` } })); return; }
      if (mode === "429") { res.writeHead(429, { "content-type": "application/json" }); res.end(JSON.stringify({ detail: { message: "too_many_concurrent_requests" } })); return; }
      if (mode === "422") { res.writeHead(422, { "content-type": "application/json" }); res.end(JSON.stringify({ detail: [{ msg: "voice_id inválido", loc: ["path"] }] })); return; }
      if (mode === "402") { res.writeHead(402, { "content-type": "application/json" }); res.end(JSON.stringify({ detail: { message: "paid_plan_required" } })); return; }
      if (mode === "500") { res.writeHead(500); res.end("boom"); return; }
      if (mode === "wav") { res.writeHead(200, { "content-type": "audio/mpeg" }); res.end(wav(0.5, 880, 0.6)); return; }   // efecto audible (un tono), para comprobar que entra a la mezcla
      if ((req.url ?? "").startsWith("/v1/speech-to-text")) { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ language_code: "spa", text: "hola mundo", words: [{ text: "hola", type: "word", start: 0, end: 0.4 }, { text: " ", type: "spacing", start: 0.4, end: 0.5 }, { text: "mundo", type: "word", start: 0.5, end: 1 }] })); return; }
      res.writeHead(200, { "content-type": "audio/mpeg" }); res.end(mp3);
    });
  });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r));
  const port = (srv.address() as { port: number }).port;
  return { hits, base: `http://127.0.0.1:${port}`, mp3, mode: (m: string) => { mode = m; }, close: () => new Promise<void>(r => { srv.close(() => r()); srv.closeAllConnections?.(); }) };
}

export async function elevenLabsTests(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  console.log("ElevenLabs: conexión, voz, efectos, música y transcripción");
  const dir = path.join(tmp, "eleven"); await fs.mkdir(dir, { recursive: true });
  const fk = await fakeEleven();
  const state = new Map<string, unknown>([["connections", [{ id: "eleven", name: "Eleven", type: "cloud", provider: "elevenlabs", kind: "elevenlabs", baseUrl: fk.base, voice: "VozPorDefecto123", model: "eleven_flash_v2_5" }, { id: "texto", name: "Texto", type: "cloud", provider: "openai", model: "gpt" }]]]);
  const stored: Record<string, string> = { "pradera:conn:eleven": KEY };
  const secretsLog: string[] = [];
  const ctx = { globalState: { get: (k: string, d: unknown) => state.get(k) ?? d, update: async (k: string, v: unknown) => { state.set(k, v); } }, secrets: { get: async (k: string) => stored[k], store: async (k: string, v: string) => { stored[k] = v; secretsLog.push(k); }, delete: async () => {} } };
  const conns = new Connections(ctx as never);
  try {
    // ---------------------------------------------------------------- voz
    const v = await conns.speech("eleven", "Hola *mundo*");
    const h = fk.hits[0];
    eq("voz: POST /v1/text-to-speech/{voice_id}?output_format=mp3_44100_128", [h.method, h.url], ["POST", "/v1/text-to-speech/VozPorDefecto123?output_format=mp3_44100_128"]);
    eq("voz: cuerpo {text, model_id} (el modelo de la conexión)", JSON.parse(h.body.toString()), { text: "Hola *mundo*", model_id: "eleven_flash_v2_5" });
    ok("voz: la llave viaja SOLO en xi-api-key (ni Authorization, ni URL, ni cuerpo)", h.headers["xi-api-key"] === KEY && !h.headers.authorization && !h.url.includes(KEY) && !h.body.toString().includes(KEY));
    eq("voz: entrega mp3 con los bytes y el id de voz usado", [v.ext, v.bytes.length, v.voice], [".mp3", fk.mp3.length, "VozPorDefecto123"]);
    await conns.speech("eleven", "otra", { voice: "OtraVoz456789" });
    ok("voz: la tarjeta puede cambiar la voz (id) sin tocar la conexión", fk.hits[1].url.startsWith("/v1/text-to-speech/OtraVoz456789?"));
    ok("voz: sin id de voz falla antes de llamar, en español", await (async () => { const n = fk.hits.length; state.set("connections", [{ id: "sinvoz", name: "SV", type: "cloud", provider: "elevenlabs", kind: "elevenlabs", baseUrl: fk.base }]); stored["pradera:conn:sinvoz"] = KEY; const m = await reject(conns.speech("sinvoz", "hola")); state.set("connections", [{ id: "eleven", name: "Eleven", type: "cloud", provider: "elevenlabs", kind: "elevenlabs", baseUrl: fk.base, voice: "VozPorDefecto123", model: "eleven_flash_v2_5" }, { id: "texto", name: "Texto", type: "cloud", provider: "openai", model: "gpt" }]); return /Elige una voz guardada o escribe su ID/.test(m) && fk.hits.length === n; })());

    // ---------------------------------------------------------------- efectos, música, transcripción
    const sfx = await conns.elevenSfx("eleven", "caja registradora, seco y corto", 1.5);
    eq("efecto: POST /v1/sound-generation con {text, model_id vigente, duration_seconds}", [fk.hits.at(-1)!.url, JSON.parse(fk.hits.at(-1)!.body.toString()), sfx.length], ["/v1/sound-generation?output_format=mp3_44100_128", { text: "caja registradora, seco y corto", model_id: "eleven_text_to_sound_v3", duration_seconds: 1.5 }, fk.mp3.length]);
    await conns.elevenSfx(undefined, "pop");
    eq("efecto: sin duración va solo el texto y el modelo vigente (y sin id usa la primera conexión ElevenLabs)", JSON.parse(fk.hits.at(-1)!.body.toString()), { text: "pop", model_id: "eleven_text_to_sound_v3" });
    ok("efecto: duración fuera de 0,5–30 s o texto vacío fallan antes de llamar", await (async () => { const n = fk.hits.length; const a = await reject(conns.elevenSfx("eleven", "x", 99)), b = await reject(conns.elevenSfx("eleven", " ")); return /entre 0.5 y 30/.test(a) && /describir el efecto/.test(b) && fk.hits.length === n; })());
    const mus = await conns.elevenMusic("eleven", "lofi suave sin voz", 20);
    eq("música: POST /v1/music con {prompt, music_length_ms, force_instrumental}", [fk.hits.at(-1)!.url, JSON.parse(fk.hits.at(-1)!.body.toString()), mus.length], ["/v1/music?output_format=auto", { prompt: "lofi suave sin voz", music_length_ms: 20000, force_instrumental: true, model_id: "music_v2_5" }, fk.mp3.length]);
    ok("música: duración fuera de 3–600 s falla", /entre 3 y 600/.test(await reject(conns.elevenMusic("eleven", "x", 1))));
    const tr = await conns.elevenTranscribe("eleven", Buffer.from("RIFFxxxx"), "mi audio.mp3", { language: "es" });
    const th = fk.hits.at(-1)!, tb = th.body.toString("latin1");
    ok("transcribir: multipart a /v1/speech-to-text con model_id, language_code y el archivo", th.url === "/v1/speech-to-text" && /multipart\/form-data/.test(String(th.headers["content-type"])) && /name="model_id"\r\n\r\nscribe_v2/.test(tb) && /name="language_code"\r\n\r\nes/.test(tb) && /name="file"; filename="mi_audio.mp3"/.test(tb) && th.headers["xi-api-key"] === KEY);
    eq("transcribir: entrega texto, idioma y solo las palabras (sin los espacios)", tr, { texto: "hola mundo", idioma: "spa", palabras: [{ texto: "hola", inicio: 0, fin: 0.4 }, { texto: "mundo", inicio: 0.5, fin: 1 }] });

    // ---------------------------------------------------------------- errores con mensaje claro y sin filtrar la llave
    for (const [mode, re] of [["401", /rechazó la llave \(401\)/], ["429", /limitando las solicitudes o se agotó tu cupo \(429\)/], ["422", /no aceptó los datos \(422\).*voice_id inválido/], ["402", /plan de ElevenLabs no incluye/], ["500", /problema de su lado \(500\)/]] as Array<[string, RegExp]>) {
      fk.mode(mode);
      const ms = [await reject(conns.speech("eleven", "x")), await reject(conns.elevenSfx("eleven", "x")), await reject(conns.elevenMusic("eleven", "x", 5)), await reject(conns.elevenTranscribe("eleven", Buffer.from("a"), "a.mp3"))];
      ok(`error ${mode}: mensaje en español en voz, efecto, música y transcripción, sin la llave`, ms.every(m => re.test(m) && !m.includes(KEY) && !/sk_PRUEBA/.test(m)), ms[0]);
    }
    fk.mode("ok");
    ok("401: aunque el servicio repita la llave en su respuesta, el mensaje la tapa", (() => { const m = mensajeHttp(401, JSON.stringify({ detail: { message: `Invalid API key: ${KEY}` } }), KEY); return !m.includes(KEY) && !/PRUEBA/.test(m); })());
    ok("limpiar tapa llaves con forma sk_ / sk- y encabezados xi-api-key", !limpiar("x sk_abcdefghijk123 y").includes("abcdefghijk") && !limpiar("xi-api-key: ABCDEF123456").includes("ABCDEF"));
    ok("sin llave guardada: pide ponerla, sin llamar", await (async () => { const n = fk.hits.length; delete stored["pradera:conn:eleven"]; const m = await reject(conns.elevenSfx("eleven", "x")); stored["pradera:conn:eleven"] = KEY; return /falta la llave de ElevenLabs/.test(m) && fk.hits.length === n; })());
    ok("una conexión que no es ElevenLabs se rechaza; una que no existe también", /no es una conexión de ElevenLabs/.test(await reject(conns.elevenSfx("texto", "x"))) && /no existe/.test(await reject(conns.elevenSfx("nada", "x"))));
    eq("la dirección: https por defecto; http solo hacia este equipo", [baseSegura(undefined), baseSegura("http://localhost:9"), /https/.test(await reject(Promise.resolve().then(() => baseSegura("http://ejemplo.com"))))], [ELEVEN_BASE, "http://localhost:9", true]);

    // ---------------------------------------------------------------- la llave solo vive en SecretStorage
    ok("la llave no está en las conexiones guardadas (globalState) ni en las que ve el panel", !JSON.stringify([...state.entries()]).includes(KEY) && !JSON.stringify(await conns.detect()).includes(KEY));
    const detect = (await conns.detect()).find(c => c.id === "eleven");
    ok("detect: marca la conexión como con llave", detect?.hasKey === true && detect.kind === "elevenlabs");
    ok("la llave se guarda con la clave de SecretStorage de la conexión", conns.secretKey("eleven") === "pradera:conn:eleven");

    // ---------------------------------------------------------------- catálogo, contrato y validación
    const cards = CARDS.filter(c => c.kind === "eleven");
    eq("catálogo: cuatro tarjetas ElevenLabs (efecto, música, partitura, transcribir) con conexión elegible", [cards.map(c => c.op), cards.every(c => c.fields.some(f => f.type === "elevenConnection"))], [["sfx", "musica", "partitura", "transcribir"], true]);
    ok("catálogo: efecto, música y partitura escriben (confirmación); transcribir no", cards[0].writes === true && cards[1].writes === true && cards[2].writes === true && !cards[3].writes);
    const flow = (s: Record<string, unknown>) => ({ schema: "pradera.flow/1", id: "e", name: "E", version: 1, steps: [{ id: "s0", kind: "trigger", title: "i", trigger: "manual" }, { id: "s1", title: "x", ...s }] });
    eq("valida: efecto, música y transcribir correctos", [validateFlow(flow({ kind: "eleven", op: "sfx", text: "pop", seconds: 1, path: "~/a.mp3" })), validateFlow(flow({ kind: "eleven", op: "musica", text: "lofi", seconds: 20, path: "~/m.mp3" })), validateFlow(flow({ kind: "eleven", op: "transcribir", file: "~/a.mp3" }))], [null, null, null]);
    ok("valida: operación desconocida, sin texto, sin duración de música, duración fuera de rango, sin archivo", /desconocida/.test(validateFlow(flow({ kind: "eleven", op: "voz" })) ?? "") && /describir el sonido/.test(validateFlow(flow({ kind: "eleven", op: "sfx", path: "a" })) ?? "") && /falta la duración/.test(validateFlow(flow({ kind: "eleven", op: "musica", text: "x", path: "a" })) ?? "") && /entre 0.5 y 30/.test(validateFlow(flow({ kind: "eleven", op: "sfx", text: "x", seconds: 99, path: "a" })) ?? "") && /falta el archivo/.test(validateFlow(flow({ kind: "eleven", op: "transcribir" })) ?? ""));
    const voiceCard = CARDS.find(c => c.kind === "voice")!;
    ok("la tarjeta «Texto a voz» acepta una conexión ElevenLabs (el mismo campo de voz)", voiceCard.fields.some(f => f.type === "voiceConnection"));
    const schema = JSON.parse(await fs.readFile(path.join(root, "schemas", "flow.schema.json"), "utf8")) as { definitions: { step: { oneOf: Array<{ properties: { kind: { const: string } } }> } } };
    ok("el esquema JSON conoce la tarjeta eleven", schema.definitions.step.oneOf.some(o => o.properties.kind.const === "eleven"));

    // ---------------------------------------------------------------- un flujo de verdad: la llave no entra al historial
    {
      const out = path.join(dir, "flujo-efecto.mp3");
      const tpl: FlowTemplate = { schema: "pradera.flow/1", id: "fx", name: "Efecto", version: 1, steps: [
        { id: "s0", kind: "trigger", title: "inicio", trigger: "manual" },
        { id: "s1", kind: "eleven", title: "efecto", op: "sfx", connection: "eleven", text: "pop suave", seconds: 1, path: out, saveAs: "fx" },
        { id: "s2", kind: "notify", title: "aviso", message: "listo {{steps.fx.archivo}} ({{steps.fx.duracion}} s)" },
      ] } as never;
      eq("el flujo de efecto valida", validateFlow(tpl), null);
      const bots: Bot[] = [{ schema: "pradera.bot/1", id: "b1", name: "Sonidista", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "x", vars: {}, template: { id: "fx", version: 1 } }];
      const runs: unknown[] = [];
      const store = { get bots() { return bots; }, bot: (id: string) => bots.find(x => x.id === id), template: () => tpl, onChange: new EventEmitter<void>().event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async (_id: string, r: unknown) => { runs.push(r); }, secretValues: () => [] };
      const lines: string[] = [];
      const runner = new FlowRunner(store as never, conns as never, { appendLine: (l: string) => { lines.push(l); }, append: () => {}, show: () => {} } as never, path.join(tmp, "storage-eleven"));
      const dry = await runner.test(tpl);
      ok("prueba del editor: el efecto se salta (no llama ni escribe)", dry.ok && !(await fs.stat(out).then(() => true, () => false)), JSON.stringify(dry).slice(0, 200));
      const n0 = fk.hits.length;
      const fin = new Promise<RunEvent>(res => { const d = runner.onEvent(ev => { if (ev.type === "run:end") { d.dispose(); res(ev); } }); });
      await runner.run("b1", { type: "manual" }); const end = await fin;
      const made = await fs.readFile(out).catch(() => Buffer.alloc(0));
      ok("flujo real: la tarjeta crea el mp3, mide su duración y la siguiente la usa", end.type === "run:end" && end.ok && made.length === fk.mp3.length && fk.hits.length === n0 + 1 && lines.some(l => /\[elevenlabs\] efecto: flujo-efecto\.mp3 · 2\.09 s/.test(l)), JSON.stringify(end).slice(0, 200) + lines.join("|"));
      const everything = JSON.stringify(runs) + lines.join("\n") + JSON.stringify(end);
      ok("la llave no aparece en el historial, el registro ni los eventos del flujo", !everything.includes(KEY) && !/sk_PRUEBA/.test(everything));
      runner.dispose();
    }

    // ---------------------------------------------------------------- guion: música desde archivo y efectos desde archivo
    const cat = catalogo(path.join(root, "media", "video"));
    const base = (audio: unknown) => ({ version: 1, aspecto: "9:16", estilo: "suizo", escenas: [{ formato: "gancho", dur: 3, datos: { frase: "Hola *mundo*" } }], audio });
    const bad = (audio: unknown, re: RegExp) => { const r = validarGuion(base(audio), cat); return !r.ok && r.errores.some(e => re.test(e)); };
    const good = validarGuion(base({ sfx: "off", musica: { archivo: "~/m.mp3", ganancia: 0.3 }, efectos: [{ archivo: "~/e.mp3", at: 1.5, ganancia: 1.2 }, { archivo: "~/f.wav", at: 0 }] }), cat);
    ok("guion: audio.musica.archivo y audio.efectos válidos pasan y se compilan", good.ok && compilarGuion(good.guion!, { cat }).audio.efectos?.length === 2 && compilarGuion(good.guion!, { cat }).audio.musica?.archivo === "~/m.mp3");
    ok("guion: música con archivo que no es audio, efecto sin «at», con ganancia fuera de rango o con extensión rara fallan en español", bad({ musica: { archivo: "~/m.txt" } }, /audio.musica.archivo/) && bad({ efectos: [{ archivo: "~/e.mp3" }] }, /«at»/) && bad({ efectos: [{ archivo: "~/e.mp3", at: 1, ganancia: 9 }] }, /ganancia/) && bad({ efectos: [{ archivo: "~/e.exe", at: 1 }] }, /ruta de un audio/) && bad({ efectos: "x" }, /lista/));
    ok("guion: música sin género ni archivo sigue fallando", bad({ musica: {} }, /género de música/));

    if (!findBrowser()) console.log("  omitida  render con música y efectos desde archivo: no hay Chrome/Edge");
    else {
      const efx = path.join(dir, "efecto.wav"), mus2 = path.join(dir, "musica.wav");
      await fs.writeFile(efx, wav(0.5, 880, 0.6)); await fs.writeFile(mus2, wav(3, 220, 0.4));
      const g = { version: 1, aspecto: "9:16", estilo: "suizo", escenas: [{ formato: "gancho", dur: 3, datos: { frase: "Hola *mundo*" } }], audio: { sfx: "off", efectos: [{ archivo: efx, at: 1.5 }] } };
      const r = await renderVideoDetailed({ scene: "guion", params: { guion: g }, out: path.join(dir, "g-efecto.mp4"), width: 108, height: 192, fps: 10 });
      const env = r.audio?.envelope ?? [];
      ok("render: el efecto de archivo suena en su instante (silencio antes, sonido a los 1,5 s)", !!r.audio && env.slice(0, 5).every(x => x < 0.005) && Math.max(...env.slice(6, 8)) > 0.05, JSON.stringify(env));
      const g2 = { ...g, audio: { sfx: "off", musica: { archivo: mus2, ganancia: 0.8 } } };
      const r2 = await renderVideoDetailed({ scene: "guion", params: { guion: g2 }, out: path.join(dir, "g-musica.mp4"), width: 108, height: 192, fps: 10 });
      ok("render: la música desde archivo (mp3/wav del usuario) se mezcla", !!r2.audio && r2.audio.rms > 0.02 && /archivo/.test(r2.audio.music ?? ""), JSON.stringify(r2.audio && { rms: r2.audio.rms, music: r2.audio.music }));
      const r3 = await renderVideoDetailed({ scene: "guion", params: { guion: g }, out: path.join(dir, "g-efecto2.mp4"), width: 108, height: 192, fps: 10 });
      eq("render: determinista (mismo guion, misma mezcla de audio)", r3.audio?.hash, r.audio?.hash);

      // ---- e2e del motor (2026-11-21): el guion trae audio.sonido → el motor genera cada efecto con el ElevenLabs FALSO, lo guarda en la caché y lo mezcla
      {
        fk.mode("wav");
        const out = path.join(dir, "flujo-sonido.mp4"), ef = (o: Record<string, unknown>) => ({ escena: 1, capa: "SFX", fuente: "heavy metal door", material: "steel", accion: "slams shut", espacio: "concrete hallway", distancia: "close", intensidad: "hard", nivel_voz_db: -3, ...o });
        const guion = { version: 1, aspecto: "9:16", estilo: "suizo", escenas: [{ formato: "gancho", dur: 3, datos: { frase: "Hola *mundo*" } }], audio: { sfx: "off", sonido: [ef({ at: 1.5 }), ef({ capa: "FOL", fuente: "boots", material: "gravel", accion: "walking", at: 2.3, nivel_voz_db: -6 })] } };
        const tpl: FlowTemplate = { schema: "pradera.flow/1", id: "vs", name: "Video con sonido", version: 1, steps: [
          { id: "s0", kind: "trigger", title: "inicio", trigger: "manual" },
          { id: "s1", kind: "video", title: "video", scene: "guion", guion, sfx: "si", width: 108, height: 192, fps: 10, path: out, saveAs: "video" },   // opt-in: sin «sí» no se gastan créditos
        ] } as never;
        const bots: Bot[] = [{ schema: "pradera.bot/1", id: "b2", name: "Sonidista", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "x", vars: {}, template: { id: "vs", version: 1 } }];
        const store = { get bots() { return bots; }, bot: (id: string) => bots.find(x => x.id === id), template: () => tpl, onChange: new EventEmitter<void>().event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async () => {}, secretValues: () => [] };
        const lines: string[] = [];
        const runner = new FlowRunner(store as never, conns as never, { appendLine: (l: string) => { lines.push(l); }, append: () => {}, show: () => {} } as never, path.join(tmp, "storage-sonido"));
        const correr = async () => { const fin = new Promise<RunEvent>(res => { const d = runner.onEvent(ev => { if (ev.type === "run:end") { d.dispose(); res(ev); } }); }); await runner.run("b2", { type: "manual" }); return fin; };
        const gen = () => fk.hits.filter(h => h.url.startsWith("/v1/sound-generation"));
        const n0 = gen().length, end = await correr();
        const bodies = gen().slice(n0).map(h => JSON.parse(h.body.toString()) as Record<string, unknown>);
        ok("e2e: el motor genera los 2 efectos del plan con SFX v3 (FOL con duración, sin loop)", end.type === "run:end" && end.ok && bodies.length === 2 && bodies.every(b => b.model_id === "eleven_text_to_sound_v3" && b.loop === false) && /heavy metal door slams shut on steel/.test(String(bodies[0].text)), JSON.stringify({ end, bodies }).slice(0, 400) + lines.join("|"));
        ok("e2e: el motor avisa cuántos efectos entraron y de dónde salieron", lines.some(l => /\[video\] 2 efecto\(s\) del plan de sonido \(0 de la caché/.test(l)), lines.join("|"));
        const m = await medirAudio(out);
        ok("e2e: el MP4 sale con los efectos en la mezcla (hay sonido; el guion no trae voz ni música)", (await fs.stat(out)).size > 0 && m.energia[0] < -60 && Math.max(...m.energia) > -30 && (m.volumen.integrado ?? -99) > -30, JSON.stringify({ energia: m.energia.slice(0, 40), vol: m.volumen }));
        const n1 = gen().length; await correr();
        eq("e2e: la segunda corrida sale de la caché (0 llamadas nuevas a ElevenLabs)", gen().length, n1);
        ok("e2e: la caché quedó en el almacenamiento y la segunda corrida lo dice", lines.some(l => /\(2 de la caché/.test(l)) && (await fs.readdir(path.join(tmp, "storage-sonido", "sfx-cache"))).filter(f => f.endsWith(".mp3")).length === 2, lines.join("|"));
        // sin conexión ElevenLabs: aviso y el video sale igual, sin esos efectos
        const sinConn = state.get("connections"); state.set("connections", [{ id: "texto", name: "Texto", type: "cloud", provider: "openai", model: "gpt" }]);
        const nSin = gen().length; lines.length = 0; const finSin = await correr(); state.set("connections", sinConn);
        ok("e2e: sin conexión ElevenLabs no genera nada, avisa y el video sigue", finSin.type === "run:end" && finSin.ok && gen().length === nSin && lines.some(l => /aviso: Sin conexión de ElevenLabs/.test(l)), JSON.stringify(finSin).slice(0, 200) + lines.join("|"));
        // 2026-11-21: opt-in. Sin «Efectos de sonido: sí» (vacío, como lo muestra el panel) no se gasta: ni llamadas ni caché, solo el aviso
        const paso = (tpl as unknown as { steps: Array<Record<string, unknown>> }).steps[1]; delete paso.sfx;
        const nOff = gen().length; lines.length = 0; const finOff = await correr(); paso.sfx = "si";
        ok("e2e: sin activar los efectos no genera ninguno (no gasta créditos), avisa cómo activarlos y el video sale", finOff.type === "run:end" && finOff.ok && gen().length === nOff && lines.some(l => /Efectos de sonido sin activar.*«Efectos de sonido: sí»/.test(l)) && !lines.some(l => /de la caché/.test(l)), lines.join("|"));
        fk.mode("ok"); runner.dispose();
      }
    }
  } finally { await fk.close(); }
}

// =====================================================================================================================
// Formatos con imagen: «imagen-fondo» y «captura»
// =====================================================================================================================
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** PNG RGB de verdad (sin dependencias): degradado o color liso. */
function png(w: number, h: number, px: (x: number, y: number) => [number, number, number]): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const [r, g, b] = px(x, y); const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; } }
  const chunk = (t: string, d: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, "latin1"), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

export async function formatosImagenTests(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  console.log("formatos con imagen: imagen-fondo y captura");
  const assets = path.join(root, "media", "video"), cat = catalogo(assets), dir = path.join(tmp, "imagenes"); await fs.mkdir(dir, { recursive: true });
  const base = (esc: unknown[], extra: Record<string, unknown> = {}) => ({ version: 1, aspecto: "9:16", estilo: "suizo", escenas: esc, ...extra });
  const bad = (g: unknown, re: RegExp) => { const v = validarGuion(g, cat); return !v.ok && v.errores.some(e => re.test(e)); };
  ok("catálogo: imagen-fondo y captura existen con sus campos", ["imagen-fondo", "captura"].every(f => !!cat.formatos[f]) && cat.formatos["imagen-fondo"].campos.map(c => c.clave).join() === "texto,sub,imagen,sujeto,camara,velo" && cat.formatos.captura.campos.map(c => c.clave).join() === "titulo,imagen,region,foco,zoom,marco,pie");
  ok("validación: cámara desconocida, velo desconocido, foco fuera de 0–1, marco desconocido, zoom fuera de rango y texto vacío", bad(base([{ formato: "imagen-fondo", dur: 4, datos: { texto: "x", camara: "volar" } }]), /camara/) && bad(base([{ formato: "imagen-fondo", dur: 4, datos: { texto: "x", velo: "rojo" } }]), /velo/) && bad(base([{ formato: "captura", dur: 4, datos: { titulo: "x", foco: { x: 2, y: 0, w: 0.2, h: 0.2 } } }]), /«x»/) && bad(base([{ formato: "captura", dur: 4, datos: { titulo: "x", marco: "telefono" } }]), /marco/) && bad(base([{ formato: "captura", dur: 4, datos: { titulo: "x", zoom: 9 } }]), /zoom/) && bad(base([{ formato: "imagen-fondo", dur: 4, datos: {} }]), /falta «texto»/));
  ok("validación: la imagen debe ser png, jpg o webp", bad(base([{ formato: "imagen-fondo", dur: 4, datos: { texto: "x", imagen: "~/foto.bmp" } }]), /ruta de una imagen tuya/) && validarGuion(base([{ formato: "captura", dur: 4, datos: { titulo: "x", imagen: "~/captura.png" } }]), cat).ok);

  // el tope de tamaño: 5 MB ya no corta una captura o un PNG de 720x1280; 12 MB sí
  {
    const f6 = path.join(dir, "seis.png"), f13 = path.join(dir, "trece.png");
    await fs.writeFile(f6, Buffer.alloc(6 * 1048576, 1)); await fs.writeFile(f13, Buffer.alloc(13 * 1048576, 1));
    ok("tope de imagen 12 MB: una de 6 MB pasa; una de 13 MB falla con el tope en el mensaje", leerImagenUsuario(f6).startsWith("data:image/png;base64,") && IMAGEN_MAX_BYTES === 12 * 1048576 && /pesa más de 12 MB/.test(await reject(Promise.resolve().then(() => leerImagenUsuario(f13)))));
    ok("la imagen solo se lee de la carpeta personal, la temporal o el proyecto, y solo con extensión admitida", /no es de un formato/.test(await reject(Promise.resolve().then(() => leerImagenUsuario(path.join(dir, "a.bmp"))))) && /Solo se aceptan imágenes|No existe la imagen/.test(await reject(Promise.resolve().then(() => leerImagenUsuario("C:/Windows/Web/Wallpaper/Windows/img0.jpg", [dir])))));
  }

  if (!findBrowser()) { console.log("  omitida  formatos con imagen en el navegador: no hay Chrome/Edge"); return; }
  const fx = await fs.readFile(path.join(assets, "pradera-formatos.js"), "utf8");
  ok("la librería de formatos con imagen es determinista: sin Math.random, Date ni performance.now", !/Math\.random|Date\.now|new Date|performance\.now/.test(fx.slice(fx.indexOf("formatos con imagen del usuario"))));
  // contraste medido: con una imagen BLANCA el velo sube hasta que el píxel del velo contrasta ≥ 4,5:1 con el texto blanco; con una NEGRA queda en el mínimo
  const measure = async (rgb: string, extra = "") => (await evalEnPagina<{ velo: number; px: number[] }>(`
    var PV = window.PraderaVideo, def = ${JSON.stringify(cat.estilos.suizo)}, S = PV.estilo(def), L = PV.layout("9:16", "reels", {});
    var c = document.createElement("canvas"); c.width = 1080; c.height = 1920; var g = c.getContext("2d", { willReadFrequently: true });
    var im = document.createElement("canvas"); im.width = 200; im.height = 300; var ig = im.getContext("2d"); ig.fillStyle = "${rgb}"; ig.fillRect(0, 0, 200, 300);
    var o = PV.formatos["imagen-fondo"](g, { texto: "Hola *mundo* con texto largo para ocupar varias lineas", imagen: "x" ${extra} }, S, L, 4, { img: function () { return im; } });
    o.draw(g, 2); var px = g.getImageData(1070, 1910, 1, 1).data;
    return { velo: o.velo, px: [px[0], px[1], px[2]] };`, { assetsDir: assets })).value;
  const lum = (r: number, g: number, b: number) => { const f = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const blanca = await measure("#ffffff"), negra = await measure("#000000");
  ok("imagen-fondo: con una imagen blanca el velo sube y el píxel resultante contrasta ≥ 4,5:1 con el texto blanco", blanca.velo >= 0.5 && 1.05 / (lum(blanca.px[0], blanca.px[1], blanca.px[2]) + 0.05) >= 4.5, JSON.stringify(blanca));
  ok("imagen-fondo: con una imagen negra el velo queda en el mínimo (no oscurece de más)", negra.velo === 0.3 && negra.velo < blanca.velo, JSON.stringify(negra));
  const completo = await measure("#ffffff", ', velo: "completo"');
  ok("imagen-fondo: velo «completo» también cumple el contraste", completo.velo >= 0.5 && 1.05 / (lum(completo.px[0], completo.px[1], completo.px[2]) + 0.05) >= 4.5, JSON.stringify(completo));

  // render de verdad con PNG propios: sin errores, dentro de la zona segura, cámara que se mueve y captura con foco
  const foto = path.join(dir, "foto.png"), cap = path.join(dir, "captura.png");
  await fs.writeFile(foto, png(180, 320, (x, y) => [40 + Math.round(x * 0.9), 90 + Math.round(y * 0.4), 160]));
  await fs.writeFile(cap, png(320, 180, (x, y) => (x > 200 && y > 40 && y < 110 ? [250, 120, 20] : [235 - Math.round(y * 0.2), 235, 240])));
  const esc = (aspecto: string) => ({ version: 1, aspecto, estilo: "neobrutalista", escenas: [
    { formato: "imagen-fondo", dur: 4, datos: { imagen: foto, texto: "¿Tu almacén todavía se lleva en un *cuaderno*?", sub: "Una línea chica", camara: "izquierda" } },
    { formato: "captura", dur: 5, datos: { imagen: cap, titulo: "Todo en *una sola pantalla*", foco: { x: 0.62, y: 0.22, w: 0.3, h: 0.4 }, pie: "Captura de ejemplo" } },
    { formato: "captura", dur: 4, datos: { imagen: cap, titulo: "Solo una parte", region: { x: 0.5, y: 0, w: 0.5, h: 0.6 }, marco: "tableta" } },
  ] });
  const items = ["9:16", "1:1", "4:5", "16:9"].map(a => ({ guion: esc(a), times: [0.5, 3.5, 6, 11], width: a === "16:9" ? 480 : 270 }));
  const { results, blocked } = await probeGuiones(items, { assetsDir: assets });
  eq("formatos con imagen: la página no hizo peticiones fuera de las permitidas", blocked, []);
  results.forEach((r, i) => {
    const asp = ["9:16", "1:1", "4:5", "16:9"][i];
    if (!r.ok) { ok(`imagen-fondo y captura en ${asp}: se dibujan sin errores`, false, r.error); return; }
    const sg = r.layout!.seguro, fuera = r.frames.flatMap(f => f.rects.filter(q => q.a > 0.05 && q.w > 1).filter(q => q.x < sg.x - 3 || q.y < sg.y - 3 || q.x + q.w > sg.x + sg.w + 3 || q.y + q.h > sg.y + sg.h + 3).map(q => `${f.t}s «${q.t}»`));
    ok(`imagen-fondo y captura en ${asp}: se dibujan, con texto y sin salirse de la zona segura`, r.frames.every(f => f.colores >= 12 && f.rects.length > 0) && !fuera.length, fuera.slice(0, 3).join("; "));
  });
  const render = async (name: string) => renderVideoDetailed({ scene: "guion", params: { guion: esc("9:16") }, out: path.join(dir, name), width: 108, height: 192, fps: 10 });
  const a = await render("a.mp4"), b = await render("b.mp4");
  ok("render completo con imágenes del usuario: 13 s, mismos cuadros en dos renders (determinista)", Math.abs(a.seconds - 13) < 0.2 && JSON.stringify(a.hashes) === JSON.stringify(b.hashes) && a.bytes > 2000, JSON.stringify(a.hashes));
}

// =====================================================================================================================
// Preparar publicación por la web (plantilla «promo-redes»): SOLO contra una página local de mentira
// =====================================================================================================================
export async function publicacionWebTests(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  console.log("publicación web: compositor, sesión iniciada, aprobación humana (página local de mentira)");
  const dir = path.join(tmp, "social"); await fs.mkdir(dir, { recursive: true });
  const events: string[] = [];
  const pages: Record<string, string> = {
    "/compose": '<!doctype html><title>compositor</title><textarea id="t"></textarea><input type="file" id="f"><button id="p" type="button">Publicar</button><script>document.getElementById("f").onchange=function(e){fetch("/evt?k=archivo&v="+encodeURIComponent(e.target.files[0].name))};document.getElementById("t").oninput=function(e){fetch("/evt?k=texto&v="+encodeURIComponent(e.target.value))};document.getElementById("p").onclick=function(){fetch("/evt?k=publicar&v=1")}</script>',
    "/login": '<!doctype html><title>entrar</title><input type="text" id="u"><input type="password" id="pw"><button>Entrar</button><script>document.getElementById("u").oninput=function(e){fetch("/evt?k=usuario&v="+e.target.value)};document.getElementById("pw").oninput=function(e){fetch("/evt?k=clave&v="+e.target.value)}</script>',
    "/captcha": "<!doctype html><title>x</title><p>Please verify you are human to continue.</p>",
    "/oculta": '<!doctype html><title>x</title><input type="password" id="pw" style="display:none"><div style="height:1500px">texto largo '.concat("lorem ipsum ".repeat(200), '</div><input type="file" id="f">'),
  };
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url ?? "/", "http://x");
    if (u.pathname === "/evt") { events.push(`${u.searchParams.get("k")}=${u.searchParams.get("v")}`); res.writeHead(204); res.end(); return; }
    const p = pages[u.pathname]; if (!p) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(p);
  });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  const video = path.join(dir, "promo.mp4"); await fs.writeFile(video, Buffer.from("00000018667479706d703432", "hex"));
  const reject2 = async (p: Promise<unknown>) => p.then(() => "", e => String((e as Error).message));
  try {
    // ---- reglas que fallan antes de abrir nada
    ok("dirección: solo https (o http hacia este equipo)", /https:\/\//.test(await reject2(composeOnPage({ url: "http://ejemplo.com/", profile: path.join(dir, "p0") }))) && /no es válida/.test(await reject2(composeOnPage({ url: "esto no es una url", profile: path.join(dir, "p0") }))));
    ok("sin perfil: pide la carpeta del perfil y aclara que nunca escribe contraseñas", /perfil del navegador.*nunca escribe tu usuario ni tu contraseña/.test(await reject2(composeOnPage({ url: base + "/compose", profile: "" }))));
    ok("el archivo debe ser video o imagen y existir", /no es un video o imagen/.test(await reject2(composeOnPage({ url: base + "/compose", profile: path.join(dir, "p0"), file: path.join(dir, "x.exe") }))) && /No existe el archivo/.test(await reject2(composeOnPage({ url: base + "/compose", profile: path.join(dir, "p0"), file: path.join(dir, "no.mp4") }))));
    if (!findBrowser()) { console.log("  omitida  publicación web en el navegador: no hay Chrome/Edge"); return; }

    // ---- lo normal: sube el video, escribe el texto y SE DETIENE (no publica)
    const log: string[] = [];
    const r = await composeOnPage({ url: base + "/compose", profile: path.join(dir, "perfil-ok"), file: video, text: "Mira esto *nuevo* #hola", visible: false, log: l => log.push(l) });
    await new Promise(x => setTimeout(x, 400));
    eq("compositor: estado «listo», con el video y el texto", [r.estado, path.basename(r.archivo), r.texto], ["listo", "promo.mp4", "Mira esto *nuevo* #hola"]);
    ok("compositor: la página recibió el archivo y el texto, y NO se pulsó Publicar", events.includes("archivo=promo.mp4") && events.some(e => e.startsWith("texto=Mira esto") && e.includes("nuevo")) && !events.some(e => e.startsWith("publicar")), events.join(" | "));
    ok("compositor: el perfil de navegador es el que se indicó (la sesión vive ahí, no en Pradera)", (await fs.readdir(path.join(dir, "perfil-ok"))).length > 0);

    // ---- publicar: solo con el botón pedido (el motor además deja la pieza pendiente de revisión humana, salvo modo directo)
    events.length = 0;
    const p2 = await composeOnPage({ url: base + "/compose", profile: path.join(dir, "perfil-ok"), file: video, text: "hola", selPublish: "#p", publish: true, visible: false });
    await new Promise(x => setTimeout(x, 400));
    ok("publicar:si pulsa el botón indicado, y lo dice", p2.estado === "publicado" && events.includes("publicar=1"), events.join(" | "));
    const sinBoton = await reject2(composeOnPage({ url: base + "/compose", profile: path.join(dir, "perfil-sin-boton"), publish: true, visible: false }));
    ok("publicar:si sin selector del botón falla", /Falta el «Selector del botón Publicar»/.test(sinBoton), sinBoton);

    // ---- sesión no iniciada, verificación y selectores
    events.length = 0;
    const lg = await reject2(composeOnPage({ url: base + "/login", profile: path.join(dir, "perfil-login"), file: video, text: "no debe escribirse", visible: false }));
    await new Promise(x => setTimeout(x, 300));
    ok("sin sesión: se detiene, explica que Pradera nunca escribe usuarios ni contraseñas, y no escribió nada ni subió nada", /pide iniciar sesión/.test(lg) && /nunca escribe usuarios ni contraseñas/.test(lg) && !events.some(e => /^(usuario|clave|archivo|texto)=/.test(e)), lg + " | " + events.join(" | "));
    ok("verificación o CAPTCHA: se detiene y no la salta", /comprobar que eres una persona/.test(await reject2(composeOnPage({ url: base + "/captcha", profile: path.join(dir, "perfil-captcha"), text: "x", visible: false, timeoutMs: 8000, navMs: 60000 }))));
    const sinCuadro = await reject2(composeOnPage({ url: base + "/compose", profile: path.join(dir, "perfil-ok"), text: "x", selText: "#nada", visible: false, timeoutMs: 4000, navMs: 60000 })), sinCampo = await reject2(composeOnPage({ url: base + "/compose", profile: path.join(dir, "perfil-ok"), file: video, selFile: "#nada", visible: false, timeoutMs: 4000, navMs: 60000 }));
    ok("selector que no existe: mensaje que dice qué ajustar", /No encontré el cuadro de texto \(#nada\)/.test(sinCuadro) && /No encontré el campo para subir el archivo/.test(sinCampo), sinCuadro + " | " + sinCampo);
    ok("nunca escribe en un campo de contraseña, aunque el selector apunte a uno", /campo de contraseña/.test(await reject2(composeOnPage({ url: base + "/oculta", profile: path.join(dir, "perfil-pw"), text: "secreto", selText: "#pw", visible: false, timeoutMs: 8000, navMs: 60000 }))));

    // ---- la plantilla y el motor
    const tpl = JSON.parse(await fs.readFile(path.join(root, "templates", "promo-redes.flow.json"), "utf8")) as FlowTemplate;
    eq("la plantilla promo-redes valida", validateFlow(tpl), null);
    const kinds = tpl.steps.map(s => s.kind === "logic" ? "approve" : s.kind === "web" ? "web.compose" : s.kind).join(">");
    eq("promo-redes: guion IA → video narrado con ElevenLabs → texto → APROBACIÓN → Facebook → Instagram → aviso", kinds, "trigger>llm>video>llm>approve>web.compose>web.compose>notify");
    const idxApprove = tpl.steps.findIndex(s => s.kind === "logic"), composes = tpl.steps.filter(s => s.kind === "web") as unknown as Array<Record<string, unknown>>;
    ok("promo-redes: la aprobación va ANTES de abrir cualquier red, y las dos redes quedan en publicar «no» (se detiene)", idxApprove > 0 && tpl.steps.findIndex(s => s.kind === "web") > idxApprove && composes.every(c => !c.publicar) && (tpl.steps[idxApprove] as unknown as { else?: unknown }).else === undefined);
    ok("promo-redes: nunca pide ni guarda usuario ni contraseña (ninguna entrada ni campo de ese tipo) y la voz es ElevenLabs", !Object.keys(tpl.vars ?? {}).some(k => /pass|clave|token|usuario|user|contrase/i.test(k)) && !tpl.steps.some(st => Object.keys(st).some(k => /^(pass|password|user|usuario|token|clave)$/i.test(k))) && (tpl.steps[2] as unknown as { narrarCon: string }).narrarCon === "{{vars.CONEXION_ELEVEN}}");
    ok("contrato: publicar:si exige el selector del botón, y compose exige perfil", /selectorPublicar/.test(validateFlow({ schema: "pradera.flow/1", id: "x", name: "x", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "w", kind: "web", op: "compose", title: "w", url: "https://a.b/", perfil: "~/p", publicar: "si" }] } as never) ?? "") && /perfil/.test(validateFlow({ schema: "pradera.flow/1", id: "x", name: "x", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "w", kind: "web", op: "compose", title: "w", url: "https://a.b/" }] } as never) ?? ""));
    const card = CARDS.find(c => c.kind === "web" && c.op === "compose");
    ok("catálogo: «Preparar publicación (web)» marcada como escritura, con selectores y «publicar» en «no» por defecto", !!card && card.writes === true && card.defaults.publicar === "" && ["url", "perfil", "archivo", "texto", "selectorArchivo", "selectorTexto", "publicar", "selectorPublicar"].every(k => card.fields.some(f => f.key === k)));
    // el motor: publicar:"si" sin aprobación previa NO publica
    const tp2: FlowTemplate = { schema: "pradera.flow/1", id: "pub", name: "Pub", version: 1, steps: [{ id: "t", kind: "trigger", title: "i", trigger: "manual" }, { id: "w", kind: "web", op: "compose", title: "w", url: base + "/compose", perfil: path.join(dir, "perfil-ok"), texto: "hola", selectorPublicar: "#p", publicar: "si", visible: "no" }] } as never;
    const bots: Bot[] = [{ schema: "pradera.bot/1", id: "p1", name: "Publicista", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "x", vars: {}, template: { id: "pub", version: 1 } }];
    const store = { get bots() { return bots; }, bot: (id: string) => bots.find(x => x.id === id), template: () => tp2, onChange: new EventEmitter<void>().event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async () => {}, secretValues: () => [] };
    events.length = 0;
    const runner = new FlowRunner(store as never, { run: async () => "[]" } as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(tmp, "storage-social"));
    const fin = new Promise<RunEvent>(res => { const d = runner.onEvent(ev => { if (ev.type === "run:end") { d.dispose(); res(ev); } }); });
    await runner.run("p1", { type: "manual" }); const end = await fin;
    await new Promise(x => setTimeout(x, 300));
    ok("motor: «publicar: sí» sin una aprobación humana antes NO publica y el flujo falla con el motivo", end.type === "run:end" && !end.ok && !events.some(e => e.startsWith("publicar")) && /pendiente de revisión/.test(JSON.stringify(end)), JSON.stringify(end).slice(0, 300) + events.join("|"));
    runner.dispose();
  } finally { srv.closeAllConnections?.(); await new Promise<void>(r => srv.close(() => r())); }
}

// =====================================================================================================================
// Higiene para subir a git: .gitignore y barrido de secretos
// =====================================================================================================================
export async function higieneTests(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  console.log("higiene: .gitignore y barrido de secretos");
  // @ts-ignore el barrido es un módulo .mjs sin tipos (también se ejecuta solo: node scripts/barrido-secretos.mjs)
  const { barrido } = await import("../scripts/barrido-secretos.mjs") as { barrido(root: string): Array<{ archivo: string; linea: number; tipo: string }> };
  const gi = (await fs.readFile(path.join(root, ".gitignore"), "utf8")).split(/\r?\n/).map(l => l.trim());
  ok(".gitignore: dependencias, compilado, vsix, salidas de pruebas y temporales", ["node_modules/", "dist/", "*.vsix", "test/.out/", "*.tmp"].every(l => gi.includes(l)));
  ok(".gitignore: .env y variantes (salvo .env.example), llaves, certificados y el maestro de llaves", [".env", ".env.*", "!.env.example", "*.pem", "*.key", "llaves*.txt"].every(l => gi.includes(l)));
  ok(".gitignore: perfiles de navegador con sesión y salidas de video, audio y subtítulos del usuario", ["perfiles/", "/videos/", "/salida/", "/audio/", "*.srt"].every(l => gi.includes(l)));
  const hallazgos = barrido(root);
  ok("barrido: ninguna llave, token ni contraseña escrita en los archivos versionables del proyecto (si falla, el mensaje dice archivo:línea, nunca el valor)", hallazgos.length === 0, hallazgos.map(h => `${h.archivo}:${h.linea} ${h.tipo}`).join(" | "));
  // la prueba del barrido: que de verdad detecta
  const dir = path.join(tmp, "barrido"); await fs.mkdir(path.join(dir, "src"), { recursive: true });
  const fake = { sk: "sk_" + "a1B2c3D4e5F6g7H8i9J0k1L2", tg: "123456789:" + "AAH" + "x".repeat(2) + "Zq9Lm3Np5Rt7Vw1Yb2Cd4Ef6Gh8Jk0M", pw: "S3cr3t0Larg0!", xi: "k9d83hf72jd9s8d7f6g5h4j3k2l1" };
  await fs.writeFile(path.join(dir, "src", "a.ts"), `const k = "${fake.sk}";\n`);
  await fs.writeFile(path.join(dir, "src", "b.ts"), `fetch(u, { headers: { "xi-api-key": "${fake.xi}" } });\n`);
  await fs.writeFile(path.join(dir, "src", "c.ts"), `const bot = "${fake.tg}";\nconst cfg = { password: "${fake.pw}" };\n`);
  await fs.writeFile(path.join(dir, "src", "limpio.ts"), 'const key = await secrets.get("pradera:conn:x"); const h = { "xi-api-key": key }; const t = "{{vars.TOKEN}}"; const p = { password: process.env.PASS };\n');
  await fs.writeFile(path.join(dir, ".env"), "ELEVENLABS_API_KEY=algo\n");
  await fs.writeFile(path.join(dir, ".env.example"), "ELEVENLABS_API_KEY=\n");
  await fs.mkdir(path.join(dir, "node_modules"), { recursive: true }); await fs.writeFile(path.join(dir, "node_modules", "z.js"), `const k = "${fake.sk}";\n`);
  const f = barrido(dir), por = (a: string) => f.filter(h => h.archivo === a).map(h => `${h.linea}:${h.tipo.split(" ")[0]}`);
  eq("barrido: detecta la llave sk_, el xi-api-key con valor, el token de Telegram, la contraseña escrita y el .env con valores", [por("src/a.ts"), por("src/b.ts"), por("src/c.ts"), por(".env").length], [["1:llave"], ["1:xi-api-key"], ["1:token", "2:contraseña,"], 1]);
  ok("barrido: no marca el código limpio, .env.example ni node_modules", !f.some(h => /limpio|\.env\.example|node_modules/.test(h.archivo)));
  ok("barrido: el informe lleva archivo, línea y tipo, pero JAMÁS el valor", !JSON.stringify(f).includes(fake.sk) && !JSON.stringify(f).includes(fake.pw) && !JSON.stringify(f).includes(fake.xi) && !JSON.stringify(f).includes(fake.tg));
  ok("el proyecto no usa variables de entorno propias: no hace falta .env.example", !(await fs.stat(path.join(root, ".env")).then(() => true, () => false)));
}
