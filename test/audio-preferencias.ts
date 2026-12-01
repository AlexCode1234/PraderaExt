import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import type { Connection, FlowTemplate } from "../src/types";
import { guardarVozNombrada, resolverIdVoz, vocesDisponibles } from "../src/voces";
import { vocesGuardadasHtml } from "../webview/vocesGuardadas";
import { selectorNombreVoz, selectorVocesMultiples } from "../webview/voz";
import { controlEntrada } from "../webview/entradas";
import { Connections } from "../src/runner/llm";
import { cuerpoMusica, elevenMusica, ELEVEN_MUSICA_MODELO } from "../src/runner/eleven";
import { huellaMusica, musicaConCache } from "../src/runner/musicaGenerada";
import { perfilMultimedia, TONO_TECNICO } from "../src/perfilMultimedia";
import { validateFlow } from "../src/agent/contract";
import { Store } from "../src/store";
import { revisionAntesDePublicar } from "../src/publicaciones";
import { flowsOf } from "../src/types";

const valeria = { id: "Aa11Bb22Cc33Dd44Ee55", name: "Valeria", idioma: "es-MX" };
const olivia = { id: "Ff66Gg77Hh88Ii99Jj00", name: "Olivia Pro", idioma: "es-CL" };
const cuenta: Connection = { id: "eleven", name: "ElevenLabs", type: "cloud", kind: "elevenlabs", voice: valeria.id, savedVoices: [valeria, olivia] };
function host() {
  const mem = new Map<string, unknown>([["connections", [structuredClone(cuenta)]]]);
  const ctx: any = { globalStorageUri: { fsPath: "C:/pradera-unitario" }, globalState: { get: (k: string, v: unknown) => mem.get(k) ?? v, update: async (k: string, v: unknown) => { mem.set(k, v); } }, secrets: { get: async () => "clave-falsa-unitaria" } };
  return { conns: new Connections(ctx), mem };
}

test("voces guardadas sobreviven al catálogo remoto y un nombre renombrado no crea otro ID", () => {
  const remoto = [{ ...valeria, name: "Nombre del proveedor", preview: "https://storage.googleapis.com/voz.mp3" }];
  const c = { ...cuenta, voices: remoto };
  assert.equal(vocesDisponibles(c)[0].name, "Valeria");
  assert.equal(vocesDisponibles(c)[0].preview, remoto[0].preview);
  const guardadas = guardarVozNombrada(c.savedVoices!, { ...valeria, name: "Valeria mexicana" });
  assert.equal(guardadas.length, 2);
  assert.equal(guardadas.find(v => v.id === valeria.id)?.name, "Valeria mexicana");
  assert.equal(resolverIdVoz(cuenta, "vALERIA"), valeria.id);
  assert.equal(resolverIdVoz(cuenta, "Olivia Pro"), olivia.id);
  assert.equal(resolverIdVoz(cuenta, olivia.id), olivia.id);
  assert.throws(() => resolverIdVoz({ ...cuenta, savedVoices: [valeria, { ...olivia, name: "Valeria" }] }, "Valeria"), /varias voces/);
});

test("biblioteca y selectores muestran nombres guardados incluso sin cargar la lista remota", () => {
  const html = vocesGuardadasHtml(cuenta);
  assert.match(html, /Valeria/); assert.match(html, /Olivia Pro/); assert.match(html, /Guardar voz/);
  assert.ok(!html.includes("[object Object]"));
  const select = selectorNombreVoz(cuenta, "Valeria", "data-test", "Voz");
  assert.match(select, new RegExp(`value="${valeria.id}" selected`));
  const multiple = selectorVocesMultiples(cuenta, "Valeria,Olivia Pro", "data-test");
  assert.match(multiple, new RegExp(`value="${olivia.id}" selected`));
  const mal = vocesGuardadasHtml({ ...cuenta, savedVoices: [{ ...valeria, name: "<script>alert(1)</script>" }] });
  assert.ok(!mal.includes("<script>")); assert.match(mal, /&lt;script&gt;/);
  const c: any = { conexiones: [cuenta], valores: { VOZ: cuenta.id, VOCES: "Valeria,Olivia Pro" }, vars: { VOZ: { tipo: "conexion", clase: "voz" }, VOCES: { tipo: "voces", de: "VOZ" } }, cuentas: [], perfiles: [], bases: [] };
  assert.match(controlEntrada("VOCES", c.vars.VOCES, c), /select multiple/);
  assert.match(controlEntrada("VOCES", c.vars.VOCES, c), /Olivia Pro/);
});

test("Connections guarda por cuenta, refresca voces sin perder alias y manda el ID correcto al narrar", async () => {
  const { conns } = host(), fetchAnterior = globalThis.fetch;
  const llamadas: Array<{ url: string; body?: any }> = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input); llamadas.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return url.endsWith("/v1/voices")
      ? new Response(JSON.stringify({ voices: [{ voice_id: valeria.id, name: "Remoto", labels: { language: "es" } }] }), { headers: { "content-type": "application/json" } })
      : new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/mpeg" } });
  };
  try {
    await conns.guardarVoz(cuenta.id, { ...valeria, name: "Valeria mexicana" });
    await conns.cargarVoces(cuenta.id);
    assert.equal(conns.get(cuenta.id)?.savedVoices?.find(v => v.id === valeria.id)?.name, "Valeria mexicana");
    const r = await conns.speech(cuenta.id, "Una explicación completa, sin cortar palabras.", { voice: "Valeria mexicana" });
    assert.equal(r.voice, valeria.id);
    assert.match(llamadas.at(-1)!.url, new RegExp(`/text-to-speech/${valeria.id}`));
    assert.equal(llamadas.at(-1)!.body.text, "Una explicación completa, sin cortar palabras.");
  } finally { globalThis.fetch = fetchAnterior; }
});

test("Music usa modelo explícito actual y no mezcla contratos de prompt y partitura", async () => {
  const cuerpo = cuerpoMusica({ prompt: "  Música instrumental original  ", seconds: 43, instrumental: true });
  assert.equal(cuerpo.model_id, "music_v2_5");
  assert.equal(cuerpo.music_length_ms, 43000); assert.equal(cuerpo.force_instrumental, true);
  assert.equal(cuerpo.prompt, "Música instrumental original"); assert.ok(!("composition_plan" in cuerpo));
  const anterior = globalThis.fetch; let cantidad = 0;
  globalThis.fetch = async (url, init) => { cantidad++; assert.match(String(url), /music\?output_format=auto$/); assert.equal(JSON.parse(String(init?.body)).model_id, ELEVEN_MUSICA_MODELO); return new Response(new Uint8Array([1]), { headers: { "content-type": "audio/mpeg" } }); };
  try { await elevenMusica({ key: "clave-falsa" }, { prompt: "Instrumental", seconds: 43 }); assert.equal(cantidad, 1); }
  finally { globalThis.fetch = anterior; }
  assert.throws(() => cuerpoMusica({ prompt: "x".repeat(4101), seconds: 43 }), /4100/);
});

test("música reanudada reutiliza bytes verificados y cambios efectivos invalidan la caché", async () => {
  const archivos = new Map<string, Buffer>(); let generaciones = 0;
  const pedido = { prompt: "Instrumental original, inicio y cierre", seconds: 43, instrumental: true };
  const o = { file: "muestra.mp3", pedido, conexion: cuenta.id, io: { leer: async (f: string) => archivos.get(f), escribir: async (f: string, b: Buffer) => { archivos.set(f, b); } }, generar: async () => Buffer.from("audio" + ++generaciones), ahora: () => "2026-11-20T00:00:00Z" };
  const primera = await musicaConCache(o); assert.equal(primera.reutilizada, false);
  assert.equal((await musicaConCache(o)).reutilizada, true); assert.equal(generaciones, 1);
  assert.equal(huellaMusica(pedido, cuenta.id), huellaMusica({ ...pedido, prompt: "  " + pedido.prompt + " " }, cuenta.id, "https://api.elevenlabs.io/"));
  for (const cambio of [{ seconds: 44 }, { instrumental: false }, { model: "music_v2" }, { prompt: "Otro motivo" }]) assert.notEqual(huellaMusica(pedido, cuenta.id), huellaMusica({ ...pedido, ...cambio }, cuenta.id));
  archivos.set(primera.archivo, Buffer.from("archivo cambiado")); await musicaConCache(o); assert.equal(generaciones, 2);
  assert.ok(!archivos.get(primera.archivo + ".pradera-music.json")!.toString().includes("clave"));
});

test("fallo de música conserva el error sin generar o escribir un reemplazo local", async () => {
  let escrituras = 0;
  await assert.rejects(musicaConCache({ file: "fallo.mp3", pedido: { prompt: "Instrumental", seconds: 43 }, conexion: cuenta.id,
    io: { leer: async () => undefined, escribir: async () => { escrituras++; } }, generar: async () => { throw new Error("permiso music_generation faltante"); } }), /music_generation/);
  assert.equal(escrituras, 0);
});

test("el perfil configura voces y ElevenLabs en plantilla y bot sin ejecutar ni pisar otras preferencias", () => {
  const t = JSON.parse(fs.readFileSync("templates/video-diario-tecnologia.flow.json", "utf8")) as FlowTemplate;
  const r = perfilMultimedia(t, { VOZ: cuenta.id, VOZ_ID: "Valeria", VOCES: "Valeria,Olivia Pro", FUENTES: "https://ejemplo.test/rss", PUBLICAR: "ninguno" }, [cuenta], { botId: "homura", botName: "Homura", version: 1 });
  assert.equal(r.vars.VOZ_ID, valeria.id); assert.equal(r.vars.VOCES, [valeria.id, olivia.id].join(","));
  assert.equal(r.vars.ELEVEN, cuenta.id); assert.equal(r.vars.TONO, TONO_TECNICO);
  assert.ok(!("PUBLICAR" in r.vars)); assert.ok(!("FUENTES" in r.vars));
  assert.equal(r.template.version, 1);
  assert.notEqual(r.template.id, t.id);
  assert.equal(r.template.vars!.VOZ_ID.default, valeria.id);
  assert.equal(validateFlow(r.template), null);
  assert.equal(t.vars!.VOZ_ID.default, "");
});

test("la plantilla diaria no oculta un fallo de Eleven usando música de PC", () => {
  const t = JSON.parse(fs.readFileSync("templates/video-diario-tecnologia.flow.json", "utf8"));
  const visitar = (x: any): any[] => Array.isArray(x) ? x.flatMap(visitar) : x && typeof x === "object" ? [x, ...Object.values(x).flatMap(visitar)] : [];
  const musica = visitar(t).find(s => s.kind === "eleven" && s.op === "musica");
  assert.equal(musica.model, "music_v2_5"); assert.equal(musica.onError, "stop"); assert.equal(musica.onErrorTo, undefined);
  assert.match(t.vars.TONO.default, /técnico.*explicativo/);
});

test("dos bots que comparten destino esperan una sola generación y los pedidos distintos conservan sus archivos", async () => {
  const archivos = new Map<string, Buffer>(); let n = 0, liberar!: () => void, comenzo!: () => void;
  const inicio = new Promise<void>(r => { comenzo = r; }), espera = new Promise<void>(r => { liberar = r; });
  const o = { file: "compartida.mp3", pedido: { prompt: "Instrumental", seconds: 43 }, conexion: cuenta.id,
    io: { leer: async (f: string) => archivos.get(f), escribir: async (f: string, b: Buffer) => { archivos.set(f, b); } },
    generar: async () => { n++; comenzo(); await espera; return Buffer.from("audio original"); } };
  const a = musicaConCache(o), b = musicaConCache(o);
  await inicio; assert.equal(n, 1); liberar();
  const [ra, rb] = await Promise.all([a, b]); assert.equal(n, 1); assert.equal(rb.reutilizada, true); assert.equal(ra.archivo, rb.archivo);
  const rc = await musicaConCache({ ...o, pedido: { ...o.pedido, prompt: "Otro motivo" }, generar: async () => Buffer.from("otra música") });
  assert.notEqual(ra.archivo, rc.archivo);
  assert.equal(archivos.get(ra.archivo)!.toString(), "audio original"); assert.equal(archivos.get(rc.archivo)!.toString(), "otra música");
});

test("un error al copiar una música ya guardada no vuelve a llamar al proveedor", async () => {
  const archivos = new Map<string, Buffer>(); let n = 0;
  const o = { file: "sin-permiso.mp3", pedido: { prompt: "Instrumental", seconds: 43 }, conexion: cuenta.id,
    io: { leer: async (f: string) => archivos.get(f), escribir: async (f: string, b: Buffer) => { archivos.set(f, b); } }, generar: async () => { n++; return Buffer.from("audio"); } };
  await musicaConCache(o);
  await assert.rejects(musicaConCache({ ...o, io: { ...o.io, escribir: async () => { throw new Error("sin permiso de escritura"); } } }), /sin permiso/);
  assert.equal(n, 1);
});

test("guardar el perfil propio no cambia otro bot ni la plantilla compartida", async () => {
  const t = JSON.parse(fs.readFileSync("templates/video-diario-tecnologia.flow.json", "utf8")) as FlowTemplate;
  const mem = new Map<string, unknown>([["templates", [t]], ["bots", [{ id: "homura", name: "Homura", template: { id: t.id, version: t.version }, vars: {} }, { id: "otro", name: "Otro", template: { id: t.id, version: t.version }, vars: {} }]]]);
  const ctx: any = { globalState: { get: (k: string, d: unknown) => mem.get(k) ?? d, update: async (k: string, v: unknown) => { mem.set(k, v); } } };
  const store = new Store(ctx);
  const p = perfilMultimedia(t, { VOZ: cuenta.id, VOZ_ID: "Valeria" }, [cuenta], { botId: "homura", botName: "Homura", version: 1 });
  await store.upsertTemplate(p.template, { actualizarBots: false });
  await store.updateBot({ id: "homura", template: { id: p.template.id, version: 1 }, vars: p.vars });
  assert.equal(store.bot("otro")!.template!.id, t.id); assert.deepEqual(store.bot("otro")!.vars, {});
  assert.equal(store.template(t.id)!.vars!.ELEVEN.default, t.vars!.ELEVEN.default);
  assert.equal(store.bot("homura")!.template!.id, p.template.id);
  const flow = flowsOf(p.template).find(f => f.steps.some(s => s.id === "a2"))!;
  assert.equal(revisionAntesDePublicar(flow.steps, "a2", p.template.id), true, "el perfil mantiene una sola revisión de la publicación final");
});
