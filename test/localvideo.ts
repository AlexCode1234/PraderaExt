/**
 * «Video local» (imagen → clip, Wan 2.2 con sd-cli): con un sd-cli y un ffmpeg FALSOS (guiones de Node). Entrada → salida, sin GPU ni modelos reales.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { buildArgs, ffmpegArgs, cuadrosDe, normalizeLocalVideo, promptMovimiento, missingLocalVideo, cfgFromSettings, generateLocalVideo, animarEscenas, extraerCuadros, dimensionesPng, MAX_CLIPS_VIDEO, NEGATIVO, type LocalVideoCfg } from "../src/runner/videolocal";
import { generateLocalImage, type LocalImageCfg } from "../src/runner/imagelocal";
import { sdStats } from "../src/runner/sdcola";
import { recursoDe } from "../src/runner/paralelo";
import { validarPlan, validarMovimiento, clipsPermitidos, promptSistemaDirector, DIRECTOR_MAX_CLIPS } from "../src/runner/director";
import { promptSistemaArte, ensamblarPlan } from "../src/runner/directorRoles";
import { catalogo } from "../src/runner/guion";
import { CARDS } from "../src/catalog";
import { validateFlow } from "../src/agent/contract";
import type { Step } from "../src/types";

const D = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-localvideo-"));
const touch = (n: string, b: Buffer | string = "x") => { const f = path.join(D, n); fs.writeFileSync(f, b); return f; };
const PNG = (w: number, h: number) => { const b = Buffer.alloc(80, 1); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b); b.writeUInt32BE(13, 8); b.write("IHDR", 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };

// sd-cli falso: guarda los argumentos, anota inicio/fin (para ver que NUNCA corren dos a la vez) y escribe un webm (o un png si pides imagen)
const FAKE_SD = [
  'const fs = require("node:fs"), path = require("node:path");',
  'const a = process.argv.slice(2), get = k => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };',
  'const out = get("-o"), prompt = get("-p") || "", dir = path.dirname(out), orden = path.join(dir, "orden.log"), vid = a.includes("vid_gen");',
  'fs.writeFileSync(path.join(dir, (vid ? "sd-video" : "sd-imagen") + "-argv.json"), JSON.stringify(a));',
  'fs.appendFileSync(orden, "inicio " + (vid ? "video" : "imagen") + " " + Date.now() + "\\n");',
  'setTimeout(() => {',
  '  if (prompt.includes("FALLA")) { console.error("CUDA out of memory"); process.exit(3); }',
  '  if (vid) fs.writeFileSync(out, Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(120, 7)]));',
  '  else fs.writeFileSync(out, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(120, 7)]));',
  '  fs.appendFileSync(orden, "fin " + (vid ? "video" : "imagen") + " " + Date.now() + "\\n");',
  '}, __DEMORA__);',
].join("\n");
// ffmpeg falso: webm -> mp4 (ftyp) o, con el patrón c%04d.jpg, tres cuadros
const FAKE_FFMPEG = [
  'const fs = require("node:fs"), path = require("node:path");',
  'const a = process.argv.slice(2), out = a[a.length - 1];',
  'fs.appendFileSync(path.join(path.dirname(out), "ffmpeg-argv.log"), JSON.stringify(a) + "\\n");',
  'if (a.includes("MALO")) { console.error("boom"); process.exit(1); }',
  'if (out.includes("%04d")) { for (let i = 1; i <= 3; i++) fs.writeFileSync(out.replace("%04d", String(i).padStart(4, "0")), Buffer.from([0xff, 0xd8, 0xff, 0xd9])); }',
  'else fs.writeFileSync(out, Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom"), Buffer.alloc(80, 3)]));',
].join("\n");

function mundo(demora = 5) {
  const dir = fs.mkdtempSync(path.join(D, "m-")), sd = path.join(dir, "fake-sd.js"), ff = path.join(dir, "fake-ffmpeg.js");
  fs.writeFileSync(sd, FAKE_SD.replace("__DEMORA__", String(demora))); fs.writeFileSync(ff, FAKE_FFMPEG);
  const f = (n: string) => { const p = path.join(dir, n); fs.writeFileSync(p, "x"); return p; };
  const img = path.join(dir, "escena.png"); fs.writeFileSync(img, PNG(1280, 720));
  const cfg: LocalVideoCfg = { exe: process.execPath, model: f("wan.gguf"), t5: f("umt5.gguf"), vae: f("vae.safetensors"), tae: f("tae.safetensors"), ffmpeg: process.execPath, prefixArgs: [sd], ffmpegPrefixArgs: [ff], timeoutS: 30 };
  return { dir, cfg, img, argv: (n: string) => JSON.parse(fs.readFileSync(path.join(dir, n), "utf8")) as string[] };
}
const MOV = "very slow subtle camera push-in, the scene stays the same, soft warm sunlight shifting gently";

test("argumentos de sd-cli: el comando de la prueba 3 del laboratorio (Wan 2.2 5B, TAE, 81 cuadros)", () => {
  const w = mundo(), n = normalizeLocalVideo({ image: w.img, prompt: MOV, seed: 7 });
  const a = buildArgs({ ...w.cfg, prefixArgs: [] }, { ...n, out: "salida.webm" });
  assert.deepEqual(a, ["-M", "vid_gen", "--diffusion-model", w.cfg.model, "--taesd", w.cfg.tae, "--t5xxl", w.cfg.t5, "-i", w.img, "-p", MOV, "-n", NEGATIVO,
    "--cfg-scale", "6.0", "--sampling-method", "euler", "--flow-shift", "3.0", "-W", "832", "-H", "480", "--video-frames", "81", "--steps", "20", "--fps", "24", "-s", "7", "--offload-to-cpu", "--diffusion-fa", "-o", "salida.webm"]);
  // sin TAE usa el VAE completo; una opción extra que Pradera ya pone se rechaza
  assert.ok(buildArgs({ ...w.cfg, prefixArgs: [], tae: "" }, { ...n, out: "x.webm" }).join(" ").includes(`--vae ${w.cfg.vae}`));
  assert.throws(() => buildArgs({ ...w.cfg, extraArgs: ["--steps=30"] }, { ...n, out: "x.webm" }), /ya la pone Pradera/);
  assert.deepEqual(ffmpegArgs({ ...w.cfg, ffmpegPrefixArgs: [] }, "a.webm", "b.mp4"), ["-y", "-hide_banner", "-loglevel", "error", "-i", "a.webm", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-preset", "medium", "-movflags", "+faststart", "-an", "b.mp4"]);
});

test("segundos, cuadros 4n+1, resolución por aspecto y movimiento conservador", () => {
  assert.deepEqual([2, 3.4, 5].map(cuadrosDe), [49, 81, 121]);
  const w = mundo(), vert = path.join(w.dir, "v.png"); fs.writeFileSync(vert, PNG(720, 1280));
  assert.deepEqual(dimensionesPng(vert), [720, 1280]);
  const dim = (o: Record<string, unknown>) => { const n = normalizeLocalVideo({ prompt: MOV, ...o } as never); return [n.width, n.height, n.frames, n.seconds]; };
  assert.deepEqual(dim({ image: w.img }), [832, 480, 81, 3.4]);                      // por defecto 3,4 s; auto = horizontal (imagen 1280x720)
  assert.deepEqual(dim({ image: vert }), [480, 832, 81, 3.4]);                       // auto = vertical por la cabecera del PNG
  assert.deepEqual(dim({ image: w.img, preset: "9:16", seconds: "5" }), [480, 832, 121, 5]);
  assert.deepEqual(dim({ image: vert, preset: "16:9", seconds: "2,0" }), [832, 480, 49, 2]);
  assert.throws(() => normalizeLocalVideo({ image: w.img, prompt: MOV, seconds: 6 }), /entre 2 y 5/);
  assert.throws(() => normalizeLocalVideo({ image: w.img, prompt: MOV, seconds: 1 }), /entre 2 y 5/);
  assert.throws(() => normalizeLocalVideo({ image: "", prompt: MOV }), /Falta la imagen/);
  assert.throws(() => normalizeLocalVideo({ image: w.img, prompt: " " }), /Falta describir el movimiento/);
  assert.throws(() => normalizeLocalVideo({ image: w.img, prompt: MOV, preset: "cuadrado raro" }), /Resolución desconocida/);
  assert.equal(promptMovimiento("slow push-in."), "slow push-in, the scene stays the same");
  assert.equal(promptMovimiento(MOV), MOV);
});

test("configuración: lo de los ajustes manda; lo vacío se auto-detecta; faltantes en español", () => {
  const w = mundo(), get = (o: Record<string, unknown>) => (k: string) => o[k];
  const c = cfgFromSettings(get({}), { dirs: [w.dir], exes: [w.cfg.exe], ffmpeg: () => w.cfg.ffmpeg });
  assert.equal(c.exe, w.cfg.exe); assert.equal(c.model, ""); assert.ok(missingLocalVideo(c).some(m => /pradera\.localVideo\.model/.test(m)));
  fs.writeFileSync(path.join(w.dir, "Wan2.2-TI2V-5B-Q5_K_M.gguf"), "x"); fs.writeFileSync(path.join(w.dir, "umt5-xxl-encoder-Q5_K_M.gguf"), "x"); fs.writeFileSync(path.join(w.dir, "taew2_2.safetensors"), "x");
  const auto = cfgFromSettings(get({ "localVideo.vae": "" }), { dirs: [w.dir], exes: [w.cfg.exe], ffmpeg: () => w.cfg.ffmpeg });
  assert.deepEqual(missingLocalVideo(auto), []);
  assert.equal(cfgFromSettings(get({ "localVideo.model": "C:/otro.gguf" }), { dirs: [w.dir], exes: [], ffmpeg: () => "" }).model, "C:/otro.gguf");
  assert.ok(missingLocalVideo({ ...auto, ffmpeg: "" }).some(m => /ffmpeg/.test(m)));
});

test("genera el clip: sd-cli → webm → ffmpeg → MP4 H.264, con bitácora y sin temporales", async () => {
  const w = mundo(), n = normalizeLocalVideo({ image: w.img, prompt: MOV, seed: 11 }), out = path.join(w.dir, "sub", "clip.mp4"), logs: string[] = [];
  const r = await generateLocalVideo(w.cfg, { ...n, out }, { onLog: l => logs.push(l) });
  assert.equal(r.archivo, out); assert.deepEqual([r.ancho, r.alto, r.cuadros, r.fps, r.segundos, r.semilla], [832, 480, 81, 24, 3.4, 11]);
  assert.equal(fs.readFileSync(out).subarray(4, 8).toString("latin1"), "ftyp");
  const sd = w.argv("sub/sd-video-argv.json"); assert.ok(sd.includes("vid_gen") && sd.includes("81") && sd.includes("--taesd"));
  const ff = JSON.parse(fs.readFileSync(path.join(w.dir, "sub", "ffmpeg-argv.log"), "utf8").trim().split("\n")[0]) as string[];
  assert.ok(ff.includes("libx264") && ff.includes("yuv420p") && ff[ff.indexOf("-crf") + 1] === "20");
  assert.deepEqual(fs.readdirSync(path.join(w.dir, "sub")).filter(f => f.startsWith(".")), []);          // ningún .tmp
  const bit = fs.readFileSync(r.bitacora, "utf8"); assert.match(bit, /resultado: ok/); assert.match(bit, /generación: \d+ s · conversión: \d+ s · total: \d+ s/);
  assert.ok(r.ms >= r.msGeneracion && r.msGeneracion > 0);
});

test("fallos: sd-cli con error, falta la imagen y ffmpeg roto dejan error claro, bitácora y nada a medias", async () => {
  const w = mundo(), n = (p: string) => normalizeLocalVideo({ image: w.img, prompt: p });
  const out = path.join(w.dir, "f", "clip.mp4");
  await assert.rejects(generateLocalVideo(w.cfg, { ...n("FALLA " + MOV), out }), /sd-cli terminó con error \(código 3\): CUDA out of memory/);
  assert.match(fs.readFileSync(out.replace(/\.mp4$/, ".log"), "utf8"), /resultado: error/); assert.ok(!fs.existsSync(out));
  await assert.rejects(generateLocalVideo(w.cfg, { ...n(MOV), image: path.join(w.dir, "no-existe.png"), out }), /No existe la imagen/);
  await assert.rejects(generateLocalVideo({ ...w.cfg, ffmpegPrefixArgs: [path.join(w.dir, "fake-ffmpeg.js"), "MALO"], ffmpeg: process.execPath }, { ...n(MOV), out }), /ffmpeg no pudo convertir/);
  assert.ok(!fs.existsSync(out)); assert.deepEqual(fs.readdirSync(path.dirname(out)).filter(f => f.endsWith(".tmp.webm") || f.endsWith(".tmp.mp4")), []);
  await assert.rejects(generateLocalVideo({ ...w.cfg, model: "" }, { ...n(MOV), out }), /El video local no está listo: falta el modelo de video/);
});

test("candado de GPU: video e imagen locales nunca corren sd-cli a la vez (cola compartida) y el paralelo les da el recurso «gpu»", async () => {
  const w = mundo(150), n = normalizeLocalVideo({ image: w.img, prompt: MOV });
  const cfgImg: LocalImageCfg = { exe: process.execPath, model: w.cfg.model, llm: w.cfg.t5, vae: w.cfg.vae, prefixArgs: [w.cfg.prefixArgs![0]], timeoutS: 30 };
  const pico0 = sdStats.peak; sdStats.peak = 0;
  const reqImg = { prompt: "una taza", width: 256, height: 256, seed: 1, steps: 4, cfg: 1, out: path.join(w.dir, "img", "taza.png") };
  await Promise.all([generateLocalVideo(w.cfg, { ...n, out: path.join(w.dir, "img", "clip.mp4") }), generateLocalImage(cfgImg, reqImg), generateLocalVideo(w.cfg, { ...n, out: path.join(w.dir, "img", "clip2.mp4") })]);
  assert.equal(sdStats.peak, 1, "nunca dos sd-cli vivos a la vez"); sdStats.peak = Math.max(pico0, sdStats.peak);
  const ev = fs.readFileSync(path.join(w.dir, "img", "orden.log"), "utf8").trim().split("\n").map(l => l.split(" "));
  assert.equal(ev.length, 6); ev.forEach((e, i) => assert.equal(e[0], i % 2 === 0 ? "inicio" : "fin", "cada inicio va seguido de su fin: no se solapan"));
  const paso = (t: string, extra: Record<string, unknown> = {}) => ({ id: "x", kind: t, title: "x", ...extra }) as unknown as Step;
  assert.equal(recursoDe(paso("localvideo")), "gpu"); assert.equal(recursoDe(paso("localimage")), "gpu");
  assert.equal(recursoDe(paso("video", { scene: "guion", animar: "{{steps.dir.imagenes}}" })), "gpu");
  assert.equal(recursoDe(paso("video", { scene: "guion" })), undefined); assert.equal(recursoDe(paso("video", { scene: "guion", animar: "" })), undefined);
});

test("animar escenas: el clip falla → esa escena sigue con la imagen fija + aviso; el máximo es 2 clips", async () => {
  const w = mundo(), esc = [1, 2, 3, 4].map(n => ({ datos: { imagen: path.join(w.dir, `e${n}.png`) } }));
  esc.forEach(e => fs.writeFileSync(e.datos.imagen, PNG(1280, 720)));
  const filas = [1, 2, 3, 4].map(n => ({ escena: n, prompt: "x", animarImagen: true, movimiento: n === 2 ? "FALLA " + MOV : MOV }));
  const lanzados: number[] = [];
  const generar = (async (cfg: LocalVideoCfg, req: { image: string; prompt: string; out: string }) => {
    lanzados.push(Number(/-escena-(\d)/.exec(req.out)![1]));
    if (req.prompt.includes("FALLA")) throw new Error("sd-cli terminó con error (código 3): CUDA out of memory\nmás");
    return generateLocalVideo(cfg, req as never);
  }) as typeof generateLocalVideo;
  const r = await animarEscenas(w.cfg, esc, filas, { salida: path.join(w.dir, "video.mp4"), validar: validarMovimiento, generar });
  assert.deepEqual(Object.keys(r.clips), [esc[0].datos.imagen, esc[2].datos.imagen]);       // 1 ok, 2 falló, 3 ok → 2 clips: el 4 ya no entra
  assert.deepEqual(lanzados, [1, 2, 3]);
  assert.equal(r.clips[esc[0].datos.imagen].frames.length, 3); assert.equal(r.clips[esc[0].datos.imagen].fps, 24);
  assert.ok(r.avisos.some(a => /escena 2: el clip animado falló y la escena sigue con la imagen fija: sd-cli terminó con error/.test(a)));
  assert.ok(r.avisos.some(a => /escena 4: ya hay 2 clips animados \(el máximo por video\)/.test(a)));
  assert.equal(MAX_CLIPS_VIDEO, DIRECTOR_MAX_CLIPS);
  assert.ok(fs.existsSync(path.join(w.dir, "video-clip-escena-1.mp4")));                     // el MP4 del clip queda junto al video
  fs.rmSync(r.tmp, { recursive: true, force: true });
  // sin imagen en la escena, movimiento inválido o video local sin configurar: la escena queda como está, sin tumbar nada
  const r2 = await animarEscenas(w.cfg, [{ datos: {} }, esc[0]], [{ escena: 1, animarImagen: true, movimiento: MOV }, { escena: 2, animarImagen: true, movimiento: "a new person appears and waves hello" }], { salida: path.join(w.dir, "v2.mp4"), validar: validarMovimiento });
  assert.deepEqual(r2.clips, {}); assert.match(r2.avisos.join("|"), /escena 1: no tiene imagen para animar.*escena 2: no se animó la imagen: «movimiento» agrega algo nuevo/);
  const r3 = await animarEscenas({ ...w.cfg, model: "" }, esc, filas, { salida: path.join(w.dir, "v3.mp4"), validar: validarMovimiento });
  assert.deepEqual(r3.clips, {}); assert.match(r3.avisos[0], /No animé 4 imagen\(es\): el video local no está listo/);
  assert.deepEqual((await animarEscenas(w.cfg, esc, [{ escena: 1, prompt: "x" }], { salida: "x.mp4", validar: validarMovimiento })).clips, {});     // nadie pidió animar
});

test("extraer cuadros: devuelve las rutas en orden y falla claro si ffmpeg falla", async () => {
  const w = mundo(), mp4 = touch("c.mp4");
  const l = await extraerCuadros(w.cfg, mp4, path.join(w.dir, "cuadros"));
  assert.deepEqual(l.map(f => path.basename(f)), ["c0001.jpg", "c0002.jpg", "c0003.jpg"]);
  await assert.rejects(extraerCuadros({ ...w.cfg, ffmpegPrefixArgs: [path.join(w.dir, "fake-ffmpeg.js"), "MALO"] }, mp4, path.join(w.dir, "x")), /No pude sacar los cuadros del clip/);
});

test("Director: maxClips topa los clips (0 = apagado, máx. 2), valida el movimiento y lo pide en el prompt solo si hay cupo", () => {
  const cat = catalogo(), PR = "wide cinematic shot of a glowing robotic hand placing a chess piece, 35mm lens, cold blue rim light, tense calm mood, cyan and magenta palette";
  const plan = (imagenes: unknown[]) => ({ titulo: "t", guion: { aspecto: "9:16", estilo: "neon", escenas: [1, 2, 3].map(n => ({ formato: "imagen-fondo", datos: { texto: "Escena " + n }, voz: "Escena número " + n })) }, imagenes, musica: { genero: "lofi", energia: "media", descripcion: "calm, no vocals" } });
  const im = (n: number, extra: Record<string, unknown> = {}) => ({ escena: n, prompt: PR, animarImagen: true, movimiento: MOV, ...extra });
  const v = (imgs: unknown[], maxClips?: number) => validarPlan(plan(imgs), { cat, maxClips });
  const clips = (r: ReturnType<typeof validarPlan>) => r.plan!.imagenes.filter(i => i.animarImagen).map(i => i.escena);
  assert.deepEqual(clips(v([im(1), im(2), im(3)], 2)), [1, 2]);                                   // tope 2
  assert.ok(v([im(1), im(2), im(3)], 2).avisos.some(a => /escena 3: ya hay 2 clip\(s\) animado\(s\)/.test(a)));
  assert.deepEqual(clips(v([im(1), im(2)], 1)), [1]);
  assert.deepEqual(clips(v([im(1), im(2)], 0)), []); assert.ok(v([im(1)], 0).avisos.some(a => /clips animados están apagados/.test(a)));
  assert.deepEqual(clips(v([im(1)])), []);                                                         // sin maxClips = apagado
  assert.deepEqual(clips(v([im(1), im(2), im(3)], 9)), [1, 2]);                                    // nunca más de 2
  assert.equal(v([im(1, { movimiento: "a new object appears on the table suddenly" })], 2).ok, true);   // un movimiento malo NO rechaza el plan…
  assert.deepEqual(clips(v([im(1, { movimiento: "a new object appears on the table suddenly" })], 2)), []);   // …esa imagen queda fija
  assert.deepEqual(clips(v([im(1, { movimiento: "una cámara lenta con luz suave" })], 2)), []);
  assert.deepEqual(clips(v([im(1, { movimiento: "" })], 2)), []);
  assert.equal(v([{ escena: 1, prompt: PR }, im(2)], 2).plan!.imagenes[0].movimiento, undefined);
  assert.deepEqual([clipsPermitidos("1"), clipsPermitidos(-3), clipsPermitidos(7), clipsPermitidos("x")], [1, 0, 2, 0]);
  assert.equal(validarMovimiento("very slow push-in, soft light shifting").ok, true);
  const con = promptSistemaDirector(cat, 3, { imagenesLocales: true, maxClips: 2 }), sin = promptSistemaDirector(cat, 3, { imagenesLocales: true, maxClips: 0 });
  assert.ok(/animarImagen/.test(con) && /máximo 2 imagen/.test(con) && !/animarImagen/.test(sin));
  assert.ok(!/animarImagen/.test(promptSistemaDirector(cat, 3, { imagenesLocales: false, maxClips: 2 })));
  const arte = promptSistemaArte(cat, 3, { imagenesLocales: true, maxClips: 1 }), arte0 = promptSistemaArte(cat, 3, { imagenesLocales: true });
  assert.ok(/"animarImagen"\?:true,"movimiento"/.test(arte) && /máximo 1 imagen/.test(arte) && !/animarImagen/.test(arte0));
});

test("Director de arte: animarImagen + movimiento viajan de la escena al plan (solo en escenas de imagen)", () => {
  const cat = catalogo();
  const g = { titulo: "t", musica: { genero: "lofi", energia: "media", descripcion: "x" }, beats: [{ voz: "Uno dos tres cuatro cinco.", dato: "", duros: [] }, { voz: "Seis siete ocho nueve diez.", dato: "", duros: [] }] };
  const arte = { estilo: "neon", escenas: [{ beat: 1, recurso: "imagen", formato: "imagen-fondo", datos: { texto: "A" }, prompt: "wide cinematic shot of a harbor at blue hour, 35mm lens, soft side light, teal and amber palette, film grain", animarImagen: true, movimiento: MOV }, { beat: 2, recurso: "imagen", formato: "imagen-fondo", datos: { texto: "B" }, prompt: "close-up of a rusty hand on a table, 85mm lens, hard rim light, golden hour, grey palette, matte" }] };
  const cam = { escenas: [{ beat: 1, encuadre: "general", camara: "acercar", transicion: "corte", corteAlGolpe: false }, { beat: 2, encuadre: "general", camara: "acercar", transicion: "corte", corteAlGolpe: false }], sonido: [] };
  const p = ensamblarPlan(g as never, arte as never, cam as never, { aspecto: "9:16" }, cat);
  assert.deepEqual(p.imagenes.map(i => [i.escena, i.animarImagen ?? false, i.movimiento ?? ""]), [[1, true, MOV], [2, false, ""]]);
});

test("tarjeta «localvideo»: catálogo sin rutas de programa/modelos, valida, y el contrato la conoce", () => {
  const c = CARDS.find(x => x.kind === "localvideo")!;
  assert.ok(c && c.writes === true); assert.deepEqual(c.fields.map(f => f.key), ["image", "prompt", "seconds", "preset", "seed", "path", "saveAs"]);
  assert.ok(!c.fields.some(f => /exe|model|t5|vae|tae/.test(f.key)));
  const flow = (s: Record<string, unknown>) => ({ schema: "pradera.flow/1", id: "x", name: "X", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "v", title: "v", kind: "localvideo", ...s }] });
  const ok = { image: "a.png", prompt: MOV, path: "~/a.mp4" };
  assert.equal(validateFlow(flow(ok)), null, JSON.stringify(validateFlow(flow(ok))));
  assert.match(JSON.stringify(validateFlow(flow({ ...ok, seconds: 9 }))), /segundos/);
  assert.match(JSON.stringify(validateFlow(flow({ ...ok, preset: "raro" }))), /resolución desconocida/);
  assert.match(JSON.stringify(validateFlow(flow({ image: "a.png", path: "a.mp4" }))), /prompt/);
  const dir = CARDS.find(x => x.kind === "director" && (x as { op?: string }).op === "video")!;
  assert.ok(dir.fields.some(f => f.key === "maxClips") && (dir.defaults as Record<string, unknown>).maxClips === 0);
  assert.ok(CARDS.find(x => x.kind === "video")!.fields.some(f => f.key === "animar"));
});
