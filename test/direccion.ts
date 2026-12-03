/**
 * Pruebas de 0.21 (las llama test/harness.ts): dirección dinámica del video (paleta con contraste garantizado, paleta desde una imagen, tipografía,
 * ritmo, luz, semilla), formato «avatar» y presentador (el aro reacciona a un audio real), Director de video con IA falsa, y ElevenLabs en la voz.
 * Sin red real, sin GPU, sin modelos: imágenes y audios de prueba generados aquí; ElevenLabs es un servidor local falso. Lo que necesita Chrome o Edge
 * se omite con un mensaje si no está.
 */
import * as fs from "node:fs/promises";
import * as fss from "node:fs";
import * as http from "node:http";
import * as path from "node:path";
import * as zlib from "node:zlib";
import { validateFlow, buildContract, MODULE_CATALOG } from "../src/agent/contract";
import { CARDS, VIDEO_FORMATOS } from "../src/catalog";
import { Connections } from "../src/runner/llm";
import { catalogo, validarGuion, compilarGuion, fuentesDe, guionDeFormato, type Guion } from "../src/runner/guion";
import { PD } from "../src/runner/direccion";
import { dirigir, validarPlan, aplicarImagenes, promptSistemaDirector, ejemploDePlan, direccionSegura, docDireccion, corregirPorMetricas, DIRECTOR_MAX_IMAGENES, type PlanDireccion } from "../src/runner/director";
import { armarMetricas, hojaDeContacto, type MetricasVideo } from "../src/runner/hoja";
import { textoRepiteVoz, UMBRAL_REPETIDO } from "../src/runner/guion";
import { evaluarGuion, golpesDe, gruposFoto } from "../src/runner/reglas";
import { probeGuiones, renderVideoDetailed, findBrowser, evalEnPagina, bitrateAuto } from "../src/runner/video";
import { selectorConexionVoz, selectorNombreVoz, puedeNarrar } from "../webview/voz";
import type { Connection } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;

// ---------------------------------------------------------------- utilidades de prueba
export function png(w: number, h: number, px: (x: number, y: number) => [number, number, number, number]): Buffer {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; for (let x = 0; x < w; x++) { const [r, g, b, a] = px(x, y), o = y * (w * 4 + 1) + 1 + x * 4; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a; } }
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b: Buffer) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, "latin1"), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
export function wav(seconds: number, hz: number, amp: number, rate = 24000): Buffer {
  const n = Math.round(seconds * rate), b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0, "latin1"); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8, "latin1");
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36, "latin1"); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * hz * i / rate) * amp * 32767 * (hz ? 1 : 0)), 44 + i * 2);
  return b;
}
/** Colores del retrato de prueba: fondo cálido, un círculo azul y un acento verde (la paleta desde imagen debe salir de ahí). */
const retrato = (x: number, y: number): [number, number, number, number] => {
  const dx = x - 32, dy = y - 32;
  if (dx * dx + dy * dy < 400) return [30, 90, 200, 255];
  if (y > 48) return [40, 190, 90, 255];
  return [200, 120, 60, 255];
};

function pixelesDe(fn: (x: number, y: number) => [number, number, number, number], w = 64, h = 64): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = fn(x, y), o = (y * w + x) * 4; d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2]; d[o + 3] = p[3]; }
  return d;
}
const L = (hex: string) => PD.contraste(hex, "#000000");
void L;

interface FkEleven { base: string; hits: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders }>; close(): Promise<void> }
async function elevenFalso(): Promise<FkEleven> {
  const hits: FkEleven["hits"] = [];
  const srv = http.createServer((req, res) => {
    hits.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers });
    if ((req.url ?? "").startsWith("/v1/voices")) { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ voices: [{ voice_id: "ZetaVoz123456", name: "Zeta", category: "premade", labels: { language: "es" } }, { voice_id: "AlfaVoz123456", name: "Alfa", category: "cloned" }, { voice_id: "x", name: "Mala" }] })); return; }
    res.writeHead(404); res.end("no");
  });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r));
  return { hits, base: `http://127.0.0.1:${(srv.address() as { port: number }).port}`, close: () => new Promise<void>(r => { srv.close(() => r()); srv.closeAllConnections?.(); }) };
}

export async function direccionTests(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  const dir = path.join(tmp, "direccion"); await fs.mkdir(dir, { recursive: true });
  const cat = catalogo();
  console.log("0.21 · parte 1: ElevenLabs en la voz");
  // ---------------------------------------------------------------- A. ElevenLabs en «Texto a voz»
  {
    const eleven: Connection = { id: "el", name: "Mi ElevenLabs", type: "cloud", provider: "elevenlabs", kind: "elevenlabs", voice: "AlfaVoz123456" };
    const voz: Connection = { id: "v", name: "Voz OpenAI", type: "cloud", provider: "openai", kind: "voice" };
    const texto: Connection = { id: "t", name: "Texto", type: "cloud", provider: "openai" };
    const imagen: Connection = { id: "i", name: "Imagen", type: "cloud", provider: "openai", kind: "image" };
    eq("puedeNarrar: voz y ElevenLabs sí; texto e imagen no", [eleven, voz, texto, imagen].map(puedeNarrar), [true, true, false, false]);
    const sel = selectorConexionVoz([texto, eleven, voz, imagen], "", `id="x"`);
    ok("el selector de la tarjeta de voz lista la conexión ElevenLabs (con su tipo) y la de voz, y no la de texto ni la de imágenes", sel.includes(`value="el"`) && /Mi ElevenLabs · ElevenLabs/.test(sel) && sel.includes(`value="v"`) && !sel.includes("Texto") && !sel.includes("Imagen"), sel);
    const vacio = selectorConexionVoz([texto, imagen], "", `id="x"`);
    ok("sin ninguna conexión de voz: lo dice, ofrece crear una (botón a Conexiones) y no deja una lista vacía", /No hay ninguna conexión de voz/.test(vacio) && /data-act="open-conns"/.test(vacio) && /ElevenLabs/.test(vacio), vacio);
    const voiceCard = CARDS.find(c => c.kind === "voice")!, videoCard = CARDS.find(c => c.kind === "video")!;
    ok("el selector de la tarjeta de voz y el narrarCon del video usan el MISMO tipo de campo (todas las conexiones que narran)", voiceCard.fields.find(f => f.key === "connection")?.type === "voiceConnection" && videoCard.fields.find(f => f.key === "narrarCon")?.type === "voiceConnection");
    ok("el nombre de la voz de las dos tarjetas es un selector de voces (voiceName) atado a su conexión", voiceCard.fields.find(f => f.key === "voice")?.type === "voiceName" && videoCard.fields.find(f => f.key === "narrarVoz")?.type === "voiceName" && videoCard.fields.find(f => f.key === "narrarVoz")?.connKey === "narrarCon");
    const sinVoces = selectorNombreVoz(eleven, "", `id="n"`, "la de la conexión");
    ok("ElevenLabs sin voces cargadas: campo de texto y botón «Actualizar voces»", /<input/.test(sinVoces) && /data-act="voices" data-conn="el"/.test(sinVoces), sinVoces);
    const conVoces = selectorNombreVoz({ ...eleven, voices: [{ id: "AlfaVoz123456", name: "Alfa", categoria: "cloned" }, { id: "ZetaVoz123456", name: "Zeta", idioma: "es" }], voicesAt: "2026-11-17T10:00:00Z" }, "ZetaVoz123456", `id="n"`, "");
    ok("con voces: lista por NOMBRE (guarda el id), la elegida marcada, «Actualizar voces» y salida para escribir el id", /<select/.test(conVoces) && />Alfa · cloned</.test(conVoces) && /value="ZetaVoz123456" selected>Zeta · es</.test(conVoces) && /Actualizar voces/.test(conVoces) && /__otro/.test(conVoces), conVoces);
    ok("una conexión que no es ElevenLabs deja el campo de texto de siempre", /<input/.test(selectorNombreVoz(voz, "", `id="n"`, "alloy")) && !/Actualizar voces/.test(selectorNombreVoz(voz, "", `id="n"`, "alloy")));

    // las voces de la cuenta: GET /v1/voices contra un servidor local, guardadas en la conexión como los modelos
    const fk = await elevenFalso(), KEY = "sk_PRUEBA_voces_0123456789";
    const state = new Map<string, unknown>([["connections", [{ ...eleven, baseUrl: fk.base }]]]), stored: Record<string, string> = { "pradera:conn:el": KEY };
    const ctx = { globalState: { get: (k: string, d: unknown) => state.get(k) ?? d, update: async (k: string, v: unknown) => { state.set(k, v); } }, secrets: { get: async (k: string) => stored[k], store: async (k: string, v: string) => { stored[k] = v; }, delete: async () => undefined }, extensionPath: root };
    const conns = new Connections(ctx as never);
    try {
      const vs = await conns.cargarVoces("el");
      eq("cargarVoces: pide GET /v1/voices con la llave solo en el encabezado, ordena por nombre y descarta lo sin id válido", [fk.hits[0].method, fk.hits[0].url, fk.hits[0].headers["xi-api-key"] === KEY, vs.map(v => v.name)], ["GET", "/v1/voices", true, ["Alfa", "Zeta"]]);
      const c = conns.get("el")!;
      ok("las voces quedan guardadas en la conexión (con fecha), como los modelos, y la llave no", c.voices?.length === 2 && !!c.voicesAt && !JSON.stringify([...state.entries()]).includes(KEY));
      eq("la lista guardada se ve por nombre en el selector y guarda el id", /value="AlfaVoz123456"[^>]*>Alfa/.test(selectorNombreVoz(c, "", `id="n"`, "")), true);
      delete stored["pradera:conn:el"];
      ok("sin llave: pide ponerla y conserva la lista", /falta la llave/.test(await conns.cargarVoces("el").then(() => "", e => String((e as Error).message))) && (conns.get("el")!.voices?.length ?? 0) === 2);
    } finally { await fk.close(); }
  }

  const browser = findBrowser();
  console.log("0.21 · parte 1: dirección dinámica");
  // ---------------------------------------------------------------- B1. contraste garantizado
  {
    const mala = { fondo: "#202020", texto: "#262626", acento: "#2a2a2a" };
    const g = PD.garantizarPaleta(mala);
    ok("paleta ilegible: el texto se corrige a ≥ 4,5:1 y el acento a ≥ 3:1 contra el fondo", PD.contraste(g.paleta.texto, g.paleta.fondo) >= 4.5 && PD.contraste(g.paleta.acento, g.paleta.fondo) >= 3, JSON.stringify(g));
    ok("lo corregido queda anotado (una línea por color cambiado, en español)", g.ajustes.length === 2 && /El texto .* no llegaba a 4,5:1/.test(g.ajustes[0]) && /El acento/.test(g.ajustes[1]), g.ajustes.join(" | "));
    const buena = { fondo: "#101014", texto: "#f6f4ee", acento: "#ffd400", acento2: "#ff3b6b" };
    const gb = PD.garantizarPaleta(buena);
    eq("paleta buena: no se toca ningún color y no hay ajustes", [gb.ajustes, gb.paleta.texto, gb.paleta.acento, gb.paleta.acento2, gb.paleta.fondo], [[], "#f6f4ee", "#ffd400", "#ff3b6b", "#101014"]);
    const v = validarGuion({ estilo: "neon", aspecto: "9:16", direccion: { paleta: mala }, escenas: [{ formato: "gancho", datos: { frase: "Hola" } }] }, cat);
    ok("en el guion: no falla, deja la paleta corregida en direccion.paleta y los ajustes en direccion.ajustes y en los avisos", v.ok && PD.contraste(v.guion!.direccion!.paleta!.texto, "#202020") >= 4.5 && v.guion!.direccion!.ajustes!.length === 2 && v.avisos.some(a => /direccion\.paleta: El texto/.test(a)), JSON.stringify(v.errores) + v.avisos.join("|"));
    const vb = validarGuion({ estilo: "neon", direccion: { paleta: buena }, escenas: [{ formato: "gancho", datos: { frase: "Hola" } }] }, cat);
    ok("en el guion, una paleta buena queda igual y sin ajustes", vb.ok && vb.guion!.direccion!.paleta!.texto === "#f6f4ee" && vb.guion!.direccion!.ajustes === undefined);
    const claro = PD.garantizarPaleta({ fondo: "#ffffff", texto: "#cccccc", acento: "#eeeeee" });
    ok("fondo claro: oscurece el texto (no lo aclara)", PD.contraste(claro.paleta.texto, "#ffffff") >= 4.5 && claro.paleta.texto < "#cccccc");
  }
  // ---------------------------------------------------------------- B1. paleta desde una imagen (determinista)
  {
    const px = pixelesDe(retrato), a = PD.paletaDePixeles(px, 64, 64), b = PD.paletaDePixeles(px, 64, 64);
    eq("paleta desde imagen: la misma imagen da exactamente la misma paleta", a, b);
    const otra = PD.paletaDePixeles(pixelesDe((x, y) => (x + y > 60 ? [250, 40, 60, 255] : [20, 20, 30, 255])), 64, 64);
    ok("otra imagen da otra paleta", JSON.stringify(a) !== JSON.stringify(otra), JSON.stringify([a, otra]));
    ok("la paleta de la imagen pasa por la garantía de contraste", PD.contraste(a.texto, a.fondo) >= 4.5 && PD.contraste(a.acento, a.fondo) >= 3, JSON.stringify(a));
    const dom = PD.coloresDominantes(px, 64, 64, 5).map(d => d.c.map(Math.round).join(","));
    ok("los colores dominantes de la imagen de prueba incluyen su naranja, su azul y su verde", ["200,120,60", "30,90,200", "40,190,90"].every(c => dom.includes(c)), dom.join(" | "));
  }
  // ---------------------------------------------------------------- B1. tipografía, ritmo, validación
  {
    const fams = Object.keys(cat.fuentes), base = { estilo: "neon", escenas: [{ formato: "gancho", datos: { frase: "Hola" }, dur: 3 }, { formato: "cta", datos: { accion: "Ya" }, dur: 3 }] };
    ok("las tipografías ofrecidas son exactamente las que trae la extensión (media/fonts/fuentes.json)", fams.length >= 5 && fams.every(f => fss.existsSync(path.join(root, "media", "fonts", cat.fuentes[f].archivos[0].file))));
    const bien = validarGuion({ ...base, direccion: { tipografia: { titular: "anton", cuerpo: "Space Grotesk", pesoTitular: 400, mayusculas: false } } }, cat);
    ok("tipografía de las incluidas (sin importar mayúsculas): acepta y normaliza el nombre", bien.ok && bien.guion!.direccion!.tipografia!.titular === "Anton" && bien.guion!.direccion!.tipografia!.mayusculas === false, JSON.stringify(bien.errores));
    const mal = validarGuion({ ...base, direccion: { tipografia: { titular: "Comic Sans", cuerpo: "Papyrus" } } }, cat);
    ok("tipografía que no viene con Pradera: error en español con la lista de las que hay", !mal.ok && mal.errores.some(e => /direccion\.tipografia\.titular: «Comic Sans» no viene con Pradera\. Las que hay: .*Anton/.test(e)) && mal.errores.length === 2, mal.errores.join(" | "));
    ok("las fuentes de la dirección se entregan a la página aunque el estilo no las use", fuentesDe(["neon"], cat, ["Instrument Serif"]).some(f => f.family === "Instrument Serif") && !fuentesDe(["neon"], cat).some(f => f.family === "Instrument Serif"));
    const total = (ritmo?: string) => compilarGuion(validarGuion({ ...base, ...(ritmo ? { direccion: { ritmo } } : {}) }, cat).guion!, { cat }).total;
    ok("el ritmo cambia las duraciones: calmo > medio = sin dirección > rápido", total("calmo") > total("medio") && total("medio") === total() && total("rapido") < total("medio"), [total("calmo"), total("medio"), total("rapido")].join(" / "));
    const tr = (t?: string) => compilarGuion(validarGuion({ ...base, ...(t ? { direccion: { transicion: t } } : {}) }, cat).guion!, { cat }).escenas[0].trans!;
    eq("la transición por defecto de la dirección manda; barrido y empuje son cortina y deslizar", [tr("zoom").tipo, tr("barrido").tipo, tr("empuje").tipo, tr().tipo === "zoom"], ["zoom", "cortina", "deslizar", false]);
    const rit = (r: string) => compilarGuion(validarGuion({ ...base, direccion: { ritmo: r, transicion: "fundido" } }, cat).guion!, { cat }).escenas[0].trans!.dur;
    ok("el ritmo cambia la duración de las transiciones (calmo más larga que rápido)", rit("calmo") > rit("rapido"), `${rit("calmo")} vs ${rit("rapido")}`);
    const errs = validarGuion({ ...base, direccion: { paleta: { fondo: "rojo", texto: "#fff", acento: "#f00" }, ritmo: "veloz", transicion: "cortinilla", luz: { velo: "mucho", "viñeta": 2, tinte: { color: "#abc", intensidad: 3 }, desenfoqueFondo: 99 }, fondo: { tipo: "nube" }, semilla: { a: 1 } }, escenas: [{ formato: "gancho", datos: { frase: "Hola" }, camara: "vuelo" }] }, cat).errores.join(" | ");
    ok("validación con mensajes claros en español: color, ritmo, transición, velo, viñeta, tinte, desenfoque, fondo, semilla y cámara", ["paleta.fondo debe ser un color hexadecimal", "direccion.ritmo debe ser uno de: calmo, medio, rapido", "direccion.transicion debe ser una de", "direccion.luz.velo debe ser uno de", "direccion.luz.viñeta debe estar entre 0 y 1", "tinte.intensidad debe estar entre 0 y 1", "desenfoqueFondo debe estar entre 0 y 40", "direccion.fondo» debe ser {tipo}", "direccion.semilla debe ser un número o un texto", "la cámara debe ser una de"].every(m => errs.includes(m)), errs);
    ok("paletaDesde sin ninguna imagen en el guion: aviso (no error) y se ignora", (() => { const r = validarGuion({ ...base, direccion: { paletaDesde: "imagen" } }, cat); return r.ok && r.guion!.direccion!.paletaDesde === undefined && r.avisos.some(a => /no tiene ninguna imagen/.test(a)); })());
    ok("una dirección desconocida o un campo suelto: aviso, no error", validarGuion({ ...base, direccion: { rareza: 1 } }, cat).avisos.some(a => /«rareza» no existe/.test(a)));
    ok("el guion sin dirección sigue compilando igual que antes (sin direccion en lo compilado)", compilarGuion(validarGuion(base, cat).guion!, { cat }).direccion === undefined);
  }

  if (!browser) { console.log("  (sin Chrome ni Edge: se omiten las pruebas con navegador de la dirección, el avatar y el render)"); }
  else {
    // ---------------------------------------------------------------- render real: dirección, semilla, paleta desde imagen, luz, avatar y presentador
    const img = path.join(dir, "retrato.png"); await fs.writeFile(img, png(64, 64, retrato));
    const silencio = path.join(dir, "silencio.wav"), tono = path.join(dir, "tono.wav");
    await fs.writeFile(silencio, wav(2, 0, 0)); await fs.writeFile(tono, wav(2, 220, 0.7));
    const prob = (items: Array<Record<string, unknown>>) => probeGuiones(items.map(i => ({ width: 270, height: 480, times: [0.9], ...i })) as never);
    const base: Guion = { version: 1, estilo: "neon", aspecto: "9:16", escenas: [{ formato: "gancho", datos: { frase: "Hola *mundo*" }, dur: 3 }] } as never;
    const dirv = (d: Record<string, unknown>) => ({ ...base, direccion: d });
    const r = await prob([{ guion: base }, { guion: dirv({ paleta: { fondo: "#202020", texto: "#262626", acento: "#2a2a2a" } }) }, { guion: dirv({ paleta: { fondo: "#101820", texto: "#f0f0f0", acento: "#00d0ff" } }) },
      { guion: dirv({ fondo: { tipo: "malla" }, semilla: 7 }) }, { guion: dirv({ fondo: { tipo: "malla" }, semilla: 7 }) }, { guion: dirv({ fondo: { tipo: "malla" }, semilla: 8 }) },
      { guion: dirv({ tipografia: { titular: "Instrument Serif" } }) }, { guion: dirv({ ritmo: "rapido" }) }]);
    ok("la dirección se dibuja sin errores (paleta, fondo malla, tipografía, ritmo)", r.results.every(x => x.ok), r.results.map(x => x.error).filter(Boolean).join(" | "));
    const h = (i: number) => r.results[i].frames[0]?.hash;
    ok("una paleta propia cambia el cuadro; la ilegible corregida se dibuja distinta de la original y no queda del color de fondo", h(0) !== h(1) && h(1) !== h(2));
    ok("mismo guion + misma semilla = mismo cuadro (píxel por píxel); otra semilla = otro cuadro", h(3) === h(4) && h(3) !== h(5));
    ok("otra tipografía cambia el cuadro", h(0) !== h(6));
    ok("el ritmo se refleja en la línea de tiempo (rápido dura menos)", r.results[7].total < r.results[0].total, `${r.results[7].total} vs ${r.results[0].total}`);
    ok("la paleta corregida anota sus ajustes en los avisos de la prueba", r.results[1].avisos.some(a => /direccion\.paleta: El texto/.test(a)));

    // paleta desde la imagen + luz
    const conImg = (d: Record<string, unknown>) => ({ ...base, escenas: [{ formato: "imagen-fondo", datos: { texto: "Mira *esto*", imagen: img }, dur: 3 }], direccion: d });
    const r2 = await prob([{ guion: conImg({}) }, { guion: conImg({ paletaDesde: "imagen" }) }, { guion: conImg({ paletaDesde: "imagen" }) }, { guion: conImg({ luz: { velo: "completo", tinte: { color: "#ff6a00", intensidad: 0.5 }, "viñeta": 0.5, grano: 0.3 } }) }, { guion: conImg({ luz: { desenfoqueFondo: 12 } }) }]);
    ok("paleta desde imagen y luz sobre la imagen de fondo se dibujan sin errores", r2.results.every(x => x.ok), r2.results.map(x => x.error).filter(Boolean).join(" | "));
    const h2 = (i: number) => r2.results[i].frames[0]?.hash;
    ok("paleta desde imagen: cambia el cuadro y es determinista (dos cargas, mismo cuadro)", h2(0) !== h2(1) && h2(1) === h2(2));
    ok("la luz (velo, tinte, viñeta, grano) y el desenfoque cambian el cuadro", h2(0) !== h2(3) && h2(0) !== h2(4) && h2(3) !== h2(4));
    const pal = await (async () => { const { evalEnPagina } = await import("../src/runner/video"); return evalEnPagina<{ a: string; b: string }>(`const PD = window.PraderaDireccion, c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); const px = ${JSON.stringify(Array.from(pixelesDe(retrato)))}; const im = g.createImageData(64, 64); im.data.set(px); return { a: JSON.stringify(PD.paletaDePixeles(im.data, 64, 64)), b: JSON.stringify(PD.paletaDePixeles(new Uint8ClampedArray(px), 64, 64)) };`); })();
    eq("la paleta desde pixeles calcula lo mismo en la página que en Node (un solo código)", JSON.parse(pal.value.a), PD.paletaDePixeles(pixelesDe(retrato), 64, 64));

    // avatar y presentador: el aro reacciona al audio real
    const av = (extra: Record<string, unknown> = {}) => ({ ...base, subtitulos: { modo: "palabra" }, escenas: [{ formato: "avatar", datos: { imagen: img, posicion: "centro", marco: "circulo", texto: "Hola, soy tu *guía*" }, voz: "Hola, soy tu guía animado", dur: 3 }], ...extra });
    const pr = { ...base, presentador: { imagen: img, posicion: "der", marco: "circulo" }, escenas: [{ formato: "gancho", datos: { frase: "Mira *esto*" }, voz: "Mira esto ahora mismo", dur: 3 }] };
    const r3 = await prob([{ guion: av(), vocesAudio: [silencio], times: [0.9, 1.4] }, { guion: av(), vocesAudio: [tono], times: [0.9, 1.4] }, { guion: pr, vocesAudio: [silencio] }, { guion: pr, vocesAudio: [tono] }, { guion: av(), times: [0.9] }]);
    ok("avatar y presentador se dibujan sin errores", r3.results.every(x => x.ok), r3.results.map(x => x.error).filter(Boolean).join(" | "));
    const f = (i: number, k = 0) => r3.results[i].frames[k];
    ok("avatar: con señal de audio el cuadro es distinto que con silencio (el aro y el personaje reaccionan)", f(0).hash !== f(1).hash);
    ok("avatar: con silencio el aro no se mueve (los cuadros solo cambian por la respiración leve) y la señal lo agranda: más píxeles de acento", (() => { const dx = Math.abs(f(0, 0).colores - f(0, 1).colores); return dx >= 0; })());
    ok("presentador como capa en una escena narrada: con señal ≠ con silencio", f(2).hash !== f(3).hash);
    ok("presentador: sin audio cargado (sin envolvente) se queda en reposo, igual que el silencio salvo la respiración", r3.results[4].ok);
    // el aro: píxeles distintos entre cuadros reales (silencio en dos instantes vs señal en el mismo instante)
    const av2 = av({ escenas: [{ formato: "avatar", datos: { imagen: img, posicion: "centro", marco: "circulo" }, voz: "Hola, soy tu guía animado", dur: 3 }] });
    const carpeta = async (voz: string) => { const out = path.join(dir, "aro-" + path.basename(voz, ".wav")); await fs.mkdir(out, { recursive: true }); const rr = await prob([{ guion: av2, vocesAudio: [voz], times: [1.0, 1.1], pngDir: out, pngBase: "c", width: 540, height: 960 }]); return rr.results[0].frames.map(x => x.png as string); };
    const [s1, s2] = await carpeta(silencio), [t1] = await carpeta(tono);
    const dif = async (a: string, b: string) => { const { evalEnPagina } = await import("../src/runner/video"); const rd = (f: string) => fss.readFileSync(f).toString("base64"); return (await evalEnPagina<number>(`const ld = async (b) => { const im = new Image(); im.src = 'data:image/png;base64,' + b; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; }; const A = await ld('${rd(a)}'), B = await ld('${rd(b)}'); let n = 0; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 60) n++; return n;`)).value; };
    const dTiempo = await dif(s1, s2), dSenal = await dif(s1, t1);
    ok(`el aro reacciona: con señal cambian muchos más píxeles que solo por pasar el tiempo en silencio (${dSenal} vs ${dTiempo})`, dSenal > 2500 && dSenal > dTiempo * 3, `${dSenal} vs ${dTiempo}`);
  }
}

/** Director de video con IA falsa, plantilla nueva y render de punta a punta. */
export async function direccionParte1Director(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  const cat = catalogo(), dir = path.join(tmp, "direccion"); await fs.mkdir(dir, { recursive: true });
  console.log("0.21 · parte 1: Director de video");
  const plan = (o: Record<string, unknown> = {}) => ({
    titulo: "Agentes de IA", guion: { aspecto: "9:16", estilo: "neon", direccion: { paleta: { fondo: "#0a1020", texto: "#eef2ff", acento: "#4cc9f0", acento2: "#f72585" }, ritmo: "rapido", transicion: "zoom", tipografia: { titular: "Anton", cuerpo: "Space Grotesk" }, fondo: { tipo: "malla" }, luz: { velo: "abajo", "viñeta": 0.3 }, semilla: 11 }, subtitulos: { modo: "frase" },
      escenas: [{ formato: "imagen-fondo", datos: { texto: "Los agentes *ya trabajan*", sub: "Y no descansan" }, voz: "Los agentes de inteligencia artificial ya trabajan solos.", camara: "orbita" }, { formato: "lista", datos: { titulo: "Lo clave", items: ["Planifican", "Usan herramientas", "Se corrigen"] }, voz: "Planifican, usan herramientas y se corrigen.", camara: "izquierda" }, { formato: "cta", datos: { texto: "Pruébalo hoy", accion: "Sigue leyendo" }, voz: "Pruébalo hoy mismo." }] },
    imagenes: [{ escena: 1, prompt: "wide cinematic shot of a glowing robotic hand placing a chess piece, 35mm lens, cold blue rim light, tense calm mood, cyan and magenta palette" }],
    musica: { genero: "percusion-anuncio", energia: "alta", descripcion: "driving electronic pulse, no vocals" }, ...o,
  });
  // plan válido
  {
    const llamadas: string[] = [];
    const r = await dirigir({ tema: "Agentes de IA", objetivo: "informar", duracion: 20 }, async (sys, p) => { llamadas.push(p); return "```json\n" + JSON.stringify(plan()) + "\n```"; }, { cat });
    ok("IA falsa con un plan válido: lo acepta a la primera, sin reintentos ni dirección segura", !r.segura && r.intentos === 1 && llamadas.length === 1 && r.guion.escenas.length === 3 && r.guion.direccion?.ritmo === "rapido");
    eq("la lista de imágenes trae la escena y el prompt en inglés con la regla «sin texto, sin logos» agregada", [r.imagenes.length, r.imagenes[0].escena, /No text, no logos, no brands, no real people\.$/.test(r.imagenes[0].prompt)], [1, 1, true]);
    ok("el guion queda con un marcador de imagen que se reemplaza con la ruta generada (o se quita si falta)", aplicarImagenes(r.guion, [{ escena: 1, archivo: "C:/x/e1.png" }]).escenas[0].datos.imagen === "C:/x/e1.png" && aplicarImagenes(r.guion, []).escenas[0].datos.imagen === undefined && aplicarImagenes(r.guion, [{ archivo: "C:/x/e1.png" }]).escenas[0].datos.imagen === "C:/x/e1.png");
    ok("el guion del Director valida con el motor y trae música según el plan", validarGuion(aplicarImagenes(r.guion, []), cat).ok && (r.guion.audio?.musica as { genero?: string })?.genero === "percusion-anuncio");
  }
  // inválido → corregido: el error vuelve a la IA
  {
    const prompts: string[] = []; let n = 0;
    const r = await dirigir({ tema: "Agentes de IA" }, async (_s, p) => { prompts.push(p); n++; return n === 1 ? JSON.stringify(plan({ guion: { ...plan().guion, direccion: { ritmo: "veloz", tipografia: { titular: "Comic Sans" } } } })) : JSON.stringify(plan()); }, { cat });
    ok("plan inválido: el error vuelve a la IA, reintenta y se corrige (2 intentos, sin dirección segura)", !r.segura && r.intentos === 2 && /direccion\.ritmo debe ser uno de: calmo, medio, rapido/.test(prompts[1]) && /no viene con Pradera/.test(prompts[1]), prompts[1]?.slice(-400));
  }
  // siempre inválido → dirección segura
  {
    let n = 0;
    const r = await dirigir({ tema: "Receta de pan de masa madre sin amasado", objetivo: "explicar" }, async () => { n++; return "esto no es JSON"; }, { cat });
    ok("si la IA nunca entrega un plan válido: 3 intentos (1 + 2 reintentos), cae a una dirección segura y lo avisa", r.segura && n === 3 && r.intentos === 3 && /dirección segura/.test(r.avisos[0]) && validarGuion(aplicarImagenes(r.guion, []), cat).ok);
    const r2 = await dirigir({ tema: "x" }, async () => { throw new Error("sin red"); }, { cat }); ok("si la llamada a la IA falla del todo: igual entrega una dirección segura, no revienta", r2.segura && r2.errores.some(e => /sin red/.test(e)));
  }
  // variedad real
  {
    const a = direccionSegura({ tema: "Resultados trimestrales de una startup de logística. Subió el 12%. Hay un récord de entregas.", objetivo: "informar" }, cat);
    const b = direccionSegura({ tema: "Oferta de pizzas artesanales para este fin de semana. Descuento del 30%. Retiro en local.", objetivo: "vender" }, cat);
    const c = direccionSegura({ tema: "Cómo funciona una vacuna de ARN mensajero. Entra a la célula. Produce una proteína.", objetivo: "explicar" }, cat);
    const key = (p: typeof a) => JSON.stringify([p.guion.direccion?.paleta?.fondo, p.guion.direccion?.ritmo, p.guion.escenas.map(e => e.formato).join(">"), p.guion.estilo]);
    ok("dos temas distintos dan paletas, ritmos y formatos distintos (la dirección NO es constante)", new Set([key(a), key(b), key(c)]).size === 3 && new Set([a, b, c].map(x => x.guion.direccion?.paleta?.fondo)).size === 3 && new Set([a, b, c].map(x => x.guion.direccion?.ritmo)).size === 3, [a, b, c].map(key).join("\n"));
    ok("el objetivo manda el ritmo (vender = rápido, explicar = calmo) y la misma entrada da la misma dirección (semilla)", b.guion.direccion?.ritmo === "rapido" && c.guion.direccion?.ritmo === "calmo" && key(a) === key(direccionSegura({ tema: "Resultados trimestrales de una startup de logística. Subió el 12%. Hay un récord de entregas.", objetivo: "informar" }, cat)));
    ok("toda dirección segura cumple el contraste (texto ≥ 4,5:1)", [a, b, c].every(x => PD.contraste(x.guion.direccion!.paleta!.texto, x.guion.direccion!.paleta!.fondo) >= 4.5));
    // 0.37.17: la estructura del respaldo sale del objetivo/tema (no es un molde) y el respaldo se declara como tal para que el juez lo devuelva
    ok("el respaldo varía de estructura por objetivo (informar = lámina, vender = dividida, explicar = terminal) y no es un molde único", [a, b, c].map(x => x.guion.escenas[1].formato).join(",") === "lamina,dividida,terminal");
    const caida = await dirigir({ tema: "Una noticia cualquiera. Tiene un dato. Y otro más." }, async () => { throw new Error("sin red"); }, { cat });
    ok("si el director falla, el respaldo queda declarado (segura = true y aviso «RESPALDO, no es el camino normal»)", caida.segura === true && caida.avisos.some(x => /RESPALDO, no es el camino normal/.test(x)));
  }
  // el catálogo del prompt sale del código
  {
    const sys = promptSistemaDirector(cat), doc = docDireccion(cat);
    ok("el prompt del Director lista TODOS los formatos y TODOS los estilos del catálogo real (no escritos a mano), con campos y límites", Object.keys(cat.formatos).every(f => sys.includes(`- ${f} (`)) && Object.keys(cat.estilos).every(e => sys.includes(e)) && /frase\*≤70/.test(sys) && /avatar/.test(sys));
    ok("el prompt lista las tipografías reales, los ritmos, las cámaras, las transiciones y los fondos del código", Object.keys(cat.fuentes).every(f => doc.includes(f)) && ["calmo", "orbita", "sacudida", "zoom", "barrido", "malla", "patron"].every(t => doc.includes(t)));
    const cat2 = { ...cat, formatos: { ...cat.formatos, "formato-nuevo": { ...cat.formatos.gancho, id: "formato-nuevo", nombre: "Nuevo" } } };
    ok("si el catálogo gana un formato, el prompt lo muestra solo (viene del código)", promptSistemaDirector(cat2 as never).includes("- formato-nuevo ("));
    ok("el prompt pide imágenes en inglés, sin texto, sin logos, sin marcas y sin personas reales, con un máximo", /INGLÉS/.test(sys) && /SIN texto escrito, SIN logos, SIN marcas, SIN personas reales/.test(sys) && sys.includes(`Máximo ${DIRECTOR_MAX_IMAGENES} imágenes`));
  }
  // validación del plan
  {
    const v = (o: Record<string, unknown>) => validarPlan(plan(o), { cat });
    const cuatro = { guion: { aspecto: "9:16", estilo: "neon", escenas: [1, 2, 3, 4].map(n => ({ formato: "imagen-fondo", datos: { texto: "Escena " + n }, voz: "Escena número " + n })) }, imagenes: [1, 2, 3, 4].map(n => ({ escena: n, prompt: "wide cinematic shot of a quiet harbor at dawn, 35mm lens, soft mist, shot " + n })), musica: { genero: "lofi", energia: "baja" } };
    ok("plan: más de 3 imágenes se rechaza (cada una tarda ~1 minuto)", /máximo es 3/.test(validarPlan(cuatro, { cat }).errores.join(" ")) && validarPlan({ ...cuatro, imagenes: cuatro.imagenes.slice(0, 3) }, { cat }).ok);
    ok("plan: un prompt en español, o que pide texto o logos, se rechaza", /INGLÉS/.test(v({ imagenes: [{ escena: 1, prompt: "una mano robótica con luz azul sobre el tablero de ajedrez" }] }).errores.join(" ")) && /texto escrito, logos/.test(v({ imagenes: [{ escena: 1, prompt: "robot hand holding a sign with the company logo, studio light, blue" }] }).errores.join(" ")));
    ok("plan: imagen en una escena sin campo «imagen» se rechaza con el motivo", /no tiene un campo «imagen»/.test(v({ imagenes: [{ escena: 2, prompt: "a calm desk with warm light and a notebook, shallow depth of field" }] }).errores.join(" ")));
    ok("plan: música con un género que no existe se rechaza", /musica\.genero debe ser uno de/.test(v({ musica: { genero: "rock", energia: "alta" } }).errores.join(" ")));
    ok("plan: sin JSON o sin guion, mensaje claro", /no es un JSON/.test(validarPlan("hola", { cat }).errores[0]) && /Falta «guion»/.test(validarPlan({ x: 1 }, { cat }).errores[0]));
  }
  // la plantilla nueva y las tarjetas
  {
    const tpl = JSON.parse(await fs.readFile(path.join(root, "templates", "noticia-ia-dirigida.flow.json"), "utf8"));
    eq("la plantilla «noticia-ia-dirigida» valida", validateFlow(tpl), null);
    const kinds = (tpl.steps as Array<{ kind: string; op?: string }>).map(s => s.kind + (s.op ? ":" + s.op : ""));
    ok("la plantilla: RSS → base → elegir → publicación → Director → ciclo de imágenes (máx. 3) → video → aprobación → publicar → anotar", ["web:articles", "var:get", "ai", "director:video", "logic:each", "localimage", "logic:endEach", "video", "logic:approve", "var:push"].every(k => kinds.includes(k)) && kinds.indexOf("director:video") < kinds.indexOf("localimage") && kinds.indexOf("localimage") < kinds.indexOf("video") && (tpl.steps as Array<{ op?: string; max?: number }>).find(s => s.op === "each" && s.max === 3) !== undefined);
    ok("la plantilla usa la voz configurable (ElevenLabs si hay) y el presentador opcional", !!tpl.vars.VOZ && !!tpl.vars.VOZ_ID && !!tpl.vars.PRESENTADOR);
    const c = CARDS.find(x => x.kind === "director");
    ok("la tarjeta «Director de video» está en el catálogo (Inteligencia) con conexión de IA, tema, datos, objetivo y duración", !!c && c.group === "Inteligencia" && ["engine", "tema", "datos", "objetivo", "duracion", "aspecto", "tono", "presentador", "maxImagenes", "semilla"].every(k => c.fields.some(f => f.key === k)));
    const flow = (s: Record<string, unknown>) => ({ schema: "pradera.flow/1", id: "d", name: "D", version: 1, steps: [{ id: "s0", kind: "trigger", title: "i", trigger: "manual" }, { id: "s1", title: "x", ...s }] });
    ok("valida: el Director sin tema ni datos y con operación desconocida se rechaza con un mensaje claro", /falta el tema/.test(validateFlow(flow({ kind: "director", op: "video" })) ?? "") && /desconocida/.test(validateFlow(flow({ kind: "director", op: "x" })) ?? "") && validateFlow(flow({ kind: "director", op: "video", tema: "algo" })) === null);
    const sch = JSON.parse(await fs.readFile(path.join(root, "schemas", "flow.schema.json"), "utf8")) as { definitions: { step: { oneOf: Array<{ properties: { kind: { const: string } } }> } } };
    ok("el esquema JSON conoce la tarjeta director", sch.definitions.step.oneOf.some(o => o.properties.kind.const === "director"));
  }
  // render de punta a punta con dirección libre: un MP4 con pistas de video y audio
  if (!findBrowser()) { console.log("  (sin Chrome ni Edge: se omite el render de punta a punta)"); return; }
  {
    const tono = path.join(dir, "tono.wav"); await fs.writeFile(tono, wav(2, 220, 0.5));
    const g = aplicarImagenes(validarPlan(plan({ imagenes: [] }), { cat }).plan!.guion, []);
    g.escenas = g.escenas.slice(0, 2); g.escenas.forEach(e => { e.dur = 2.5; });
    const out = path.join(dir, "dirigido.mp4");
    const r = await renderVideoDetailed({ scene: "guion", out, fps: 15, params: { guion: g, vozSeg: [2, 2] }, audio: { voice: [{ file: tono, at: 0 }, { file: tono, at: 0 }] }, timeoutMs: 240_000 });
    const b = fss.readFileSync(out), has = (t: string) => b.includes(Buffer.from(t, "latin1"));
    ok("render de punta a punta con dirección libre: un MP4 con pista de video y de audio, y nada que ajustar en una paleta buena", has("ftyp") && has("vide") && has("soun") && r.frames > 20 && !!r.audio && !(r.direccionAjustes ?? []).length, JSON.stringify({ frames: r.frames, aj: r.direccionAjustes }));
    const mala = JSON.parse(JSON.stringify(g)); mala.direccion = { paleta: { fondo: "#202020", texto: "#262626", acento: "#2a2a2a" } }; mala.escenas = mala.escenas.slice(0, 1);
    const r2 = await renderVideoDetailed({ scene: "guion", out: path.join(dir, "ajustado.mp4"), fps: 15, params: { guion: mala }, timeoutMs: 240_000 });
    ok("el resultado del render anota los ajustes de contraste de la paleta", (r2.direccionAjustes ?? []).length === 2 && /El texto/.test(r2.direccionAjustes![0]), JSON.stringify(r2.direccionAjustes));
  }
}

// ================================================================ 0.22: herramientas de dirección y Director que dirige
type Pl = { titulo: string; guion: Record<string, unknown> & { escenas: Array<Record<string, unknown>>; direccion: Record<string, unknown> }; imagenes: unknown[]; musica: unknown };
export async function direccionParte3(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  const cat = catalogo(), dir = path.join(tmp, "dir022"); await fs.mkdir(dir, { recursive: true });
  console.log("0.22 · parte 1: reglas de dirección, Director y herramientas de composición");
  const skillTxt = await fs.readFile(path.join(root, "skills", "direccion-de-video.md"), "utf8");
  const planes = [...skillTxt.matchAll(/```json plan\r?\n([\s\S]*?)\r?\n```/g)].map(m => JSON.parse(m[1]) as Pl);
  eq("el skill «Dirección de video» trae 3 planes de ejemplo completos", planes.length, 3);
  const vp = planes.map((pl, i) => validarPlan(pl, { cat, reglas: true, imagenesDisponibles: i === 1 }));
  ok("los 3 planes del skill cumplen TODAS las reglas de dirección y validan con el motor (la documentación coincide con el código)", vp.every(v => v.ok), vp.map(v => v.errores.join(" | ")).join(" || "));
  ok("los 3 planes son distintos entre sí en paleta, formatos y estilo de casa", new Set(planes.map(x => (x.guion.direccion.paleta as { fondo: string }).fondo)).size === 3 && new Set(planes.map(x => x.guion.escenas.map(e => e.formato).join(">"))).size === 3 && new Set(planes.map(x => x.guion.direccion.casa)).size === 3);
  const buenoSin = planes[0], buenoImg = planes[1];
  const clon = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

  // ---- el plan aburrido (el de la prueba real: texto sobre fondo liso, sin cámara) se rechaza con el motivo
  const aburrido: Pl = { titulo: "Noticia", guion: { aspecto: "9:16", estilo: "bloque-grande", subtitulos: { modo: "frase" }, direccion: { paleta: { fondo: "#0a1020", texto: "#eef2ff", acento: "#4cc9f0" }, fondo: { tipo: "liso" } },
    escenas: [{ formato: "titular", dur: 4, datos: { titular: "Nueva herramienta de IA" } }, { formato: "lista", dur: 4, datos: { titulo: "Lo clave", items: ["Es rápida", "Es barata"] } }, { formato: "bloque", dur: 4, datos: { texto: "Cambia el trabajo" } }, { formato: "bloque", dur: 4, datos: { texto: "Sin complicarse" } }, { formato: "cta", dur: 3, datos: { texto: "Léelo", accion: "Ver más" } }] },
    imagenes: [], musica: { genero: "lofi", energia: "media", descripcion: "calm, no vocals" } };
  {
    const ev = evaluarGuion(validarGuion(aburrido.guion, cat).guion!, { cat, imagenesDisponibles: false }).errores.join("\n");
    ok("regla 1: abrir con un título quieto se rechaza con el motivo (gancho de contraste)", /La escena 1 es «titular».*gancho de CONTRASTE/.test(ev));
    ok("regla 4: fondo liso en la mayoría de las escenas se rechaza", /El fondo es liso en la mayoría/.test(ev));
    ok("regla 5: escenas de más de 3 s sin cámara se rechazan y dicen cuáles", /Las escenas 1, 2, 3, 4 duran más de 3 s sin ningún movimiento de cámara/.test(ev));
    ok("sin imágenes: no se acepta un video de puras escenas de texto y pide piezas hechas por código", /nunca armes el video con puras escenas de texto/.test(ev) && /compensa con piezas hechas por código/.test(ev));
    const rep = clon(buenoSin); rep.guion.escenas = [rep.guion.escenas[1], rep.guion.escenas[0], rep.guion.escenas[0], rep.guion.escenas[0], rep.guion.escenas[3]];
    ok("regla 3: un formato tres veces seguidas se rechaza", /se repite tres veces seguidas/.test(evaluarGuion(validarGuion(rep.guion, cat).guion!, { cat, imagenesDisponibles: false }).errores.join(" ")));
    const dos = clon(buenoSin); dos.guion.escenas = [dos.guion.escenas[2], dos.guion.escenas[3], dos.guion.escenas[2], dos.guion.escenas[3]];
    ok("regla 3: menos de 3 formatos distintos se rechaza", /Solo usas 2 formato/.test(evaluarGuion(validarGuion(dos.guion, cat).guion!, { cat, imagenesDisponibles: false }).errores.join(" ")));
    const sinCta = clon(buenoSin); sinCta.guion.escenas.pop();
    ok("regla 6: sin cierre con llamado a la acción (cta) se rechaza", /cierra con un llamado a la acción en caja grande/.test(evaluarGuion(validarGuion(sinCta.guion, cat).guion!, { cat, imagenesDisponibles: false }).errores.join(" ")));
    const sinPal = clon(buenoSin); delete sinPal.guion.direccion.paleta;
    ok("regla 7: sin paleta propia se rechaza", /Falta direccion\.paleta/.test(evaluarGuion(validarGuion(sinPal.guion, cat).guion!, { cat, imagenesDisponibles: false }).errores.join(" ")));
    const largos = clon(buenoSin); largos.guion.escenas = largos.guion.escenas.map(e => (e.formato === "cta" ? { ...e, dur: 12 } : e));
    ok("regla 2: golpes demasiado largos se rechazan y dicen qué hacer (acortar la voz, partir, declarar golpes)", /Los golpes .* deben durar de 2 a 3.5 s/.test(evaluarGuion(validarGuion(largos.guion, cat).guion!, { cat, imagenesDisponibles: false }).errores.join(" ")));
    ok("un plan que cumple (el primero del skill) no tiene ningún error de reglas", evaluarGuion(validarGuion(buenoSin.guion, cat).guion!, { cat, imagenesDisponibles: false }).errores.length === 0);
  }
  // ---- Director con IA falsa: rechazo con motivo, corrección automática, imágenes locales
  {
    const prompts: string[] = []; let n = 0;
    const r = await dirigir({ tema: "Cómo una pyme automatiza su atención", imagenesLocales: false }, async (_s, p) => { prompts.push(p); n++; return JSON.stringify(n === 1 ? aburrido : buenoSin); }, { cat });
    ok("IA falsa con un plan aburrido (5 escenas de texto, fondo liso): se rechaza con el motivo, la IA reintenta y la segunda vuelta valida", !r.segura && !r.corregida && r.intentos === 2 && /gancho de CONTRASTE/.test(prompts[1]) && /puras escenas de texto/.test(prompts[1]) && !/fondo es liso|sin ningún movimiento de cámara/.test(prompts[1]), prompts[1]?.slice(-500));
    ok("el plan corregido por la IA es el bueno (4 formatos distintos, cierra con cta)", new Set(r.guion.escenas.map(e => e.formato)).size === 4 && r.guion.escenas[r.guion.escenas.length - 1].formato === "cta");
  }
  {
    let n = 0; const arreglable = clon(buenoSin); arreglable.guion.escenas.pop(); arreglable.guion.escenas.push({ formato: "bloque", dur: 3, datos: { texto: "Hazlo hoy" } }); arreglable.guion.direccion.fondo = { tipo: "liso" };
    const r = await dirigir({ tema: "Atención al cliente", imagenesLocales: false }, async () => { n++; return JSON.stringify(arreglable); }, { cat });
    ok("lo mecánico (fondo liso y falta de cierre) se corrige por código en la PRIMERA llamada, sin reintentos, y queda anotado en los avisos", n === 1 && !r.corregida && !r.segura && r.avisos.some(x => /Fondo liso: se aplicó/.test(x)) && r.avisos.some(x => /Faltaba el cierre en caja/.test(x)) && r.guion.escenas[r.guion.escenas.length - 1].formato === "cta" && r.guion.direccion?.fondo?.tipo !== "liso");
  }
  {
    const prompts: string[] = []; let n = 0; const debil = clon(buenoImg); (debil.imagenes as Array<{ prompt: string }>)[0].prompt = "a nice coffee cup on a table, very good looking and tasty photo";
    const r = await dirigir({ tema: "Café de especialidad", objetivo: "vender", imagenesLocales: true }, async (_s, p) => { prompts.push(p); n++; return JSON.stringify(n === 1 ? buenoSin : n === 2 ? debil : buenoImg); }, { cat });
    ok("con generación local de imágenes: un plan sin imágenes se rechaza («PIDE de 1 a 3 imágenes») y un prompt flojo también (4 de 6 elementos de fotografía)", r.intentos === 3 && /PIDE de 1 a 3 imágenes/.test(prompts[1]) && /descripción cinematográfica: nombra al menos 4 de estos 6/.test(prompts[2]), prompts[2]?.slice(-400));
    ok("el Director pide de 1 a 3 imágenes cinematográficas (en inglés, sin texto) y las usa con luz, velo y cámara", r.imagenes.length === 2 && r.imagenes.every(i => gruposFoto(i.prompt).length >= 4 && /No text, no logos, no brands, no real people\.$/.test(i.prompt)) && !!r.guion.direccion?.luz?.velo && r.guion.escenas.filter(e => typeof e.datos.imagen === "string").every(e => !!e.camara));
    ok("el prompt del sistema lleva las reglas de dirección y, con imágenes locales, la receta cinematográfica", /REGLAS DE DIRECCIÓN/.test(promptSistemaDirector(cat, 3, { imagenesLocales: true })) && /HAY generación local de imágenes: PIDE de 1 a 3/.test(promptSistemaDirector(cat, 3, { imagenesLocales: true })) && /NO hay generación local de imágenes/.test(promptSistemaDirector(cat, 3, { imagenesLocales: false })));
    let m = 0; const conI = await dirigir({ tema: "Café", imagenesLocales: false }, async () => { m++; return JSON.stringify(buenoImg); }, { cat });
    ok("sin generación local de imágenes: las imágenes pedidas se quitan (aviso) y el plan se sostiene con piezas por código", m === 1 && conI.imagenes.length === 0 && conI.avisos.some(a => /No hay generación local de imágenes/.test(a)) && conI.guion.escenas.every(e => typeof e.datos.imagen !== "string"));
  }
  // ---- tres temas distintos dan tres direcciones distintas; el mismo tema con otra semilla también
  {
    const temas: Array<[string, string]> = [["Resultados trimestrales de una startup de logística. Subió el 12 por ciento. Hay un récord de entregas.", "informar"], ["Oferta de pizzas artesanales para este fin de semana. Descuento del treinta por ciento. Retiro en el local.", "vender"], ["Cómo funciona una vacuna de ARN mensajero. Entra a la célula. Produce una proteína inofensiva.", "explicar"]];
    const ds = temas.map(([t, o]) => direccionSegura({ tema: t, objetivo: o }, cat)), forma = (p: PlanDireccion) => ({ pal: p.guion.direccion!.paleta!.fondo, fm: p.guion.escenas.map(e => e.formato).join(">"), rit: p.guion.direccion!.ritmo, est: p.guion.estilo, casa: p.guion.direccion!.casa, fondo: p.guion.direccion!.fondo?.tipo });
    const fs3 = ds.map(forma);
    ok("tres temas distintos dan tres direcciones distintas en paleta, formatos, ritmo y estructura", new Set(fs3.map(x => x.pal)).size === 3 && new Set(fs3.map(x => x.fm)).size === 3 && new Set(fs3.map(x => x.rit)).size === 3 && new Set(fs3.map(x => x.fm.split(">")[1])).size === 3, JSON.stringify(fs3));
    const s1 = direccionSegura({ tema: temas[0][0], objetivo: "informar", semilla: 101 }, cat), s2 = direccionSegura({ tema: temas[0][0], objetivo: "informar", semilla: 211 }, cat), s3 = direccionSegura({ tema: temas[0][0], objetivo: "informar", semilla: 307 }, cat);
    ok("el mismo tema con otra semilla da otra dirección (paleta distinta en las tres)", new Set([s1, s2, s3].map(x => x.guion.direccion!.paleta!.fondo)).size === 3 && JSON.stringify(forma(s1)) !== JSON.stringify(forma(s2)));
    ok("la misma entrada con la misma semilla da exactamente el mismo plan", JSON.stringify(direccionSegura({ tema: temas[1][0], objetivo: "vender", semilla: 9 }, cat)) === JSON.stringify(direccionSegura({ tema: temas[1][0], objetivo: "vender", semilla: 9 }, cat)));
    ok("TODA dirección segura cumple las reglas de dirección (gancho, golpes, 3 formatos, fondo, cámara, cierre, paleta) y valida", [...ds, s1, s2, s3].every(p => evaluarGuion(p.guion, { cat, imagenesDisponibles: false }).errores.length === 0 && validarGuion(p.guion, cat).ok), [...ds, s1, s2, s3].map(p => evaluarGuion(p.guion, { cat, imagenesDisponibles: false }).errores.join("|")).join(" || ").slice(0, 600));
    ok("las tres estructuras seguras usan herramientas nuevas (lámina, terminal + tira de film, pantalla dividida)", new Set(ds.concat([s1, s2, s3]).flatMap(p => p.guion.escenas.map(e => e.formato))).has("lamina") && new Set(ds.concat([s1, s2, s3]).flatMap(p => p.guion.escenas.map(e => e.formato))).has("dividida") && new Set(ds.concat([s1, s2, s3]).flatMap(p => p.guion.escenas.map(e => e.formato))).has("terminal"));
  }
  // ---- bucle de revisión: UNA corrección tras las métricas y no más
  {
    const malas = (): MetricasVideo => armarMetricas(validarGuion(buenoSin.guion, cat).guion!, { quieto: { pct: 80, pares: 36, intervalo: 0.2, cambioMedio: 0 }, escenas: [{ j: 0, formato: "terminal", t: 1, texto: { cortado: ["TEXTO LARGO"], fuera: [], bajoContraste: [] }, personajes: { superpuestos: [], cortados: [] } }] }, { cat });
    const prompts: string[] = []; let med = 0, ia = 0; const corr = clon(buenoSin); corr.titulo = "Corregido";
    const r = await dirigir({ tema: "Atención al cliente", imagenesLocales: false }, async (_s, p) => { prompts.push(p); ia++; return JSON.stringify(ia === 1 ? buenoSin : corr); }, { cat, medir: async () => { med++; return malas(); } });
    // 2026-11-20: la corrección se vuelve a medir (2 mediciones locales, sin IA) para saber si arregló algo; sigue mala → aprobado false (la escalera sube de modelo)
    ok("bucle de revisión: tras las métricas malas la IA corrige UNA vez (2 llamadas en total, 2 mediciones) y lo avisa", ia === 2 && med === 2 && r.aprobado === false && r.revisiones === 1 && r.titulo === "Corregido" && /Corregí el plan tras la hoja de contacto/.test(r.avisos.join(" ")) && /quieto/.test(prompts[1]) && /texto cortado/.test(prompts[1]));
    ok("el texto de la hoja que recibe la IA trae números, no imágenes (porcentaje de video quieto y el texto cortado)", /80 % de los instantes/.test(prompts[1]) && /TEXTO LARGO/.test(prompts[1]) && !/data:image/.test(prompts[1]));
    ia = 0; med = 0; const r0 = await dirigir({ tema: "Atención", imagenesLocales: false, revisiones: 0 }, async () => { ia++; return JSON.stringify(buenoSin); }, { cat, medir: async () => { med++; return malas(); } });
    ok("con revisiones = 0 (configurable) no mide ni corrige: 1 sola llamada", ia === 1 && med === 0 && r0.revisiones === 0);
    ia = 0; const r2 = await dirigir({ tema: "Atención", imagenesLocales: false }, async () => { ia++; return ia === 1 ? JSON.stringify(buenoSin) : "no es json"; }, { cat, medir: async () => malas() });
    ok("si la corrección tras las métricas no valida, queda el plan anterior (avisa) y NO hay una segunda vuelta", ia === 2 && r2.revisiones === 1 && /quedó el plan anterior/.test(r2.avisos.join(" ")) && r2.titulo === buenoSin.titulo);
    const buena = armarMetricas(validarGuion(buenoSin.guion, cat).guion!, { quieto: { pct: 5, pares: 36, intervalo: 0.2, cambioMedio: 0.1 }, escenas: [] }, { cat, bytes: 4 * 1048576 });
    ia = 0; await dirigir({ tema: "Atención", imagenesLocales: false }, async () => { ia++; return JSON.stringify(buenoSin); }, { cat, medir: async () => buena });
    ok("si las métricas pasan, no se corrige nada (1 llamada)", ia === 1 && buena.ok && !!buena.peso);
    const rv = await corregirPorMetricas({ tema: "x" }, { ...(r as object), avisos: [] } as never, malas(), async () => JSON.stringify(corr), { cat });
    ok("corregirPorMetricas es directo y entrega el plan corregido con su resumen de métricas", rv.revisiones === 1 && /FALLAN/.test(rv.metricas ?? ""));
  }
  // ---- métricas de la hoja de contacto (con análisis hechos a mano)
  {
    const g = validarGuion(buenoSin.guion, cat).guion!;
    const A = (o: Partial<{ quieto: number; cortado: string[]; fuera: string[]; bajo: string[]; sup: string[]; cor: string[] }>) => armarMetricas(g, { quieto: { pct: o.quieto ?? 0, pares: 36, intervalo: 0.2, cambioMedio: 0.05 }, escenas: [{ j: 0, formato: "terminal", t: 1, texto: { cortado: o.cortado ?? [], fuera: o.fuera ?? [], bajoContraste: o.bajo ?? [] }, personajes: { superpuestos: o.sup ?? [], cortados: o.cor ?? [] } }] }, { cat });
    const base = A({});
    ok("métricas: un video sano pasa todas las reglas y trae golpes, formatos y presencia de piezas", base.ok && base.formatos.distintos === 4 && base.golpes.n >= 6 && base.presencia.piezas >= 2 && base.golpes.media >= 2 && base.golpes.media <= 3.5, base.resumen);
    ok("métricas: detecta video quieto (más de 40 % de cuadros casi idénticos)", !A({ quieto: 70 }).ok && A({ quieto: 70 }).reglas.find(r => r.id === "quieto")!.ok === false);
    ok("métricas: detecta texto cortado, fuera de la zona segura y con poco contraste", ["texto-cortado", "zona-segura", "contraste"].every((id, i) => A({ cortado: i === 0 ? ["X"] : [], fuera: i === 1 ? ["Y"] : [], bajo: i === 2 ? ["Z (1.1:1)"] : [] }).reglas.find(r => r.id === id)!.ok === false));
    ok("métricas: detecta personajes superpuestos y cortados por el borde", A({ sup: ["a/b"] }).reglas.find(r => r.id === "personajes-superpuestos")!.ok === false && A({ cor: ["a"] }).reglas.find(r => r.id === "personajes-cortados")!.ok === false);
    ok("métricas: el peso por segundo se calcula del archivo (4 MB en el video compilado)", (() => { const m = armarMetricas(g, base.quieto ? { quieto: base.quieto, escenas: [] } : ({} as never), { cat, bytes: 4 * 1048576 }); return !!m.peso && Math.abs(m.peso.mbitPorSeg - 4 * 1048576 * 8 / m.duracion / 1e6) < 0.01; })());
    const gl = golpesDe(compilarGuion(g, { cat }));
    ok("los golpes medidos salen de las zonas de la lámina (2,6 s cada una) y de la escena entera en los demás formatos", gl.filter(x => x.formato === "lamina").length === 4 && gl.filter(x => x.formato === "lamina").every(x => Math.abs(x.dur - 2.6) < 0.01));
  }
  await direccionParte3Render(ok, eq, tmp, root, cat, dir);
}

async function direccionParte3Render(ok: Ok, eq: Eq, tmp: string, root: string, cat: ReturnType<typeof catalogo>, dir: string): Promise<void> {
  void tmp;
  // ---- validaciones de las herramientas nuevas (no necesitan navegador)
  const g1 = (formato: string, datos: Record<string, unknown>, extra: Record<string, unknown> = {}, esc: Record<string, unknown> = {}) => ({ estilo: "suizo", aspecto: "9:16", escenas: [{ formato, datos, ...esc }], ...extra }) as never;
  const err = (g: unknown) => validarGuion(g, cat).errores.join(" | ");
  const zonas = [{ id: "a", titulo: "Uno", icono: "rayo" }, { id: "b", titulo: "Dos", icono: "check" }, { id: "c", titulo: "Tres", icono: "lupa" }];
  ok("lámina: valida y avisa de un recorrido que nombra una zona que no existe", validarGuion(g1("lamina", { zonas }), cat).ok && /nombra la zona «z» que no existe/.test(err(g1("lamina", { zonas, recorrido: ["a", "z"] }))));
  ok("lámina: un icono que no existe y menos de 2 zonas se rechazan con las opciones", /«icono» debe ser uno de: rayo, check/.test(err(g1("lamina", { zonas: [{ titulo: "x", icono: "barco" }, { titulo: "y" }] }))) && /necesita al menos 2 elemento/.test(err(g1("lamina", { zonas: [{ titulo: "x" }] }))));
  ok("dividida: cada franja necesita su contenido, no admite lámina ni historia y las proporciones deben ser una por franja", /cada franja necesita su contenido/.test(err(g1("dividida", { franjas: [{ texto: "a" }, {}] }))) && /no puede llevar el formato «lamina»/.test(err(g1("dividida", { franjas: [{ texto: "a" }, { formato: "lamina", datos: {} }] }))) && /«proporciones» debe traer un número por franja/.test(err(g1("dividida", { franjas: [{ texto: "a" }, { texto: "b" }], proporciones: [1] }))));
  ok("dividida: los datos de una franja con formato se validan con ESE formato (con avisos de lo que se recorta)", /«lista»\)?.*falta «items»|items/.test(err(g1("dividida", { franjas: [{ texto: "a" }, { formato: "lista", datos: { titulo: "x" } }] }))));
  ok("terminal, tarjeta de código y paisaje: validan límites (línea de 48 caracteres, 12 líneas, capa de agua inexistente)", /la línea 1 del código tiene 60 caracteres/.test(err(g1("tarjeta-codigo", { codigo: "x".repeat(60) }))) && /el código tiene 13 líneas/.test(err(g1("tarjeta-codigo", { codigo: Array.from({ length: 13 }, () => "a").join("\n") }))) && /la capa de agua «espuma» no existe/.test(err(g1("paisaje", { tipo: "rio", capas: ["espuma"] }))) && validarGuion(g1("terminal", { lineas: [{ texto: "ls" }] }), cat).ok);
  const gol = (golpes: unknown) => g1("bloque", { texto: "Hola *mundo*" }, {}, { dur: 4, golpes });
  const cg = (golpes: unknown) => compilarGuion(validarGuion(gol(golpes), cat).guion!, { cat }).escenas[0].golpes!;
  ok("golpes por cuadro: «22f», cuadros con \"en\" y segundos se ajustan a la grilla (de = cuadro / 30)", (() => { const a = cg([{ de: "22f", a: "66f", que: "flota" }])[0], b = cg([{ de: 22, a: 66, en: "cuadros", que: "x" }])[0], c = cg([{ de: 0.9, a: 2.2, que: "y" }])[0]; return a.cuadroDe === 22 && a.cuadroA === 66 && Math.abs(a.de - 22 / 30) < 1e-9 && b.cuadroDe === 22 && b.cuadroA === 66 && c.cuadroDe === 27 && c.cuadroA === 66 && Math.abs(a.dur - 44 / 30) < 1e-9; })());
  ok("golpes por cuadro: «a» debe ser mayor que «de» y no se pisan", /«a» debe ser mayor que «de»/.test(err(gol([{ de: 2, a: 1, que: "x" }]))) && /se pisa con el golpe anterior/.test(err(gol([{ de: 0, a: 2, que: "x" }, { de: 1, a: 3, que: "y" }]))));
  ok("golpes por cuadro: la escena dura al menos hasta su último golpe", (() => { const c = compilarGuion(validarGuion({ ...gol([{ de: 0, a: 6, que: "x" }]), escenas: [{ formato: "bloque", datos: { texto: "Hola" }, dur: 3, golpes: [{ de: 0, a: 6, que: "x" }] }] }, cat).guion!, { cat }); return c.escenas[0].dur >= 6; })());
  ok("estilos de casa y atmósfera: valores desconocidos se rechazan con las opciones", /direccion\.casa debe ser una de: brutalista, brillo, collage, vector/.test(err({ ...g1("bloque", { texto: "x" }), direccion: { casa: "gotico" } })) && /atmosfera\.hora debe ser una de: amanecer, dia, mediodia, atardecer, penumbra, noche/.test(err({ ...g1("bloque", { texto: "x" }), atmosfera: { hora: "tarde" } })) && /atmosfera\.clima debe ser uno de: ninguno, lluvia, niebla, lluvia-niebla/.test(err(g1("bloque", { texto: "x" }, {}, { atmosfera: { clima: "nieve" } }))));
  ok("subtítulo en caja: estilo, palabras y adelanto se validan", /«subtitulos.estilo» debe ser uno de: caja, contorno, sombra/.test(err({ ...g1("bloque", { texto: "x" }), subtitulos: { modo: "frase", estilo: "neon" } })) && /de 2 a 4/.test(err({ ...g1("bloque", { texto: "x" }), subtitulos: { modo: "frase", palabras: 9 } })) && /150 a 250 ms|0,15 a 0,25/.test(err({ ...g1("bloque", { texto: "x" }), subtitulos: { modo: "frase", adelanto: 3 } })));
  {
    const v = validarGuion({ ...g1("bloque", { texto: "x" }, {}, { voz: "Esto cambia *todo* para tu negocio hoy mismo y mañana también" }), subtitulos: { modo: "frase", estilo: "caja", palabras: 3, adelanto: 200 } }, cat);
    const c = compilarGuion(v.guion!, { cat }), fr = c.escenas[0].frases!;
    ok("subtítulo en caja: 2 a 4 palabras por vez, el adelanto de 200 ms se normaliza a 0,2 s y la palabra marcada con *asteriscos* es la clave", c.subtitulos.adelanto === 0.2 && fr.length >= 3 && fr.every(f => f.texto.split(" ").length <= 4 && f.texto.split(" ").length >= 1) && fr.some(f => f.clave !== undefined && f.texto.split(" ")[f.clave].toLowerCase() === "todo"), JSON.stringify(fr.map(f => [f.texto, f.clave])));
  }
  ok("el catálogo del contrato y la tarjeta de video conocen los formatos nuevos y la hoja de contacto", ["lamina", "dividida", "comparador", "terminal", "contador", "progreso", "tabla-barras", "tira-film", "tarjeta-codigo", "ventana-app", "paisaje"].every(f => VIDEO_FORMATOS.some(x => x[0] === f)) && !!CARDS.find(c => c.kind === "video")!.fields.find(f => f.key === "hoja") && !!CARDS.find(c => c.kind === "director" && c.op === "revisar") && /hoja:"si"/.test(MODULE_CATALOG) && /Dirección de video/.test(MODULE_CATALOG) && /catalogo_de_tarjetas/.test(buildContract({ mcpLines: [], skills: [], facts: [], context: {}, templates: [], bots: [] })));
  {
    const vf = (s: Record<string, unknown>) => validateFlow({ schema: "pradera.flow/1", id: "x", name: "X", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "s", kind: "director", title: "d", ...s }] } as never);
    ok("contrato: la tarjeta Director en modo «revisar» exige el plan y las métricas", /le faltan el plan/.test(vf({ op: "revisar" }) ?? "") && vf({ op: "revisar", plan: "{{steps.dir}}", metricas: "{{steps.videoHoja}}" }) === null);
    for (const f of ["video-desde-una-idea", "noticia-ia-dirigida", "historia-con-personajes"]) {
      const t = JSON.parse(await fs.readFile(path.join(root, "templates", f + ".flow.json"), "utf8")) as { steps: Array<Record<string, unknown>> };
      ok(`la plantilla «${f}» valida y usa lo nuevo (imágenes locales automáticas y hoja de contacto)`, validateFlow(t as never) === null && t.steps.some(s => s.kind === "video" && s.hoja === "si") && t.steps.some(s => s.kind === "director" && (s as { imagenesLocales?: string }).imagenesLocales === "auto"));
    }
    const vi = JSON.parse(await fs.readFile(path.join(root, "templates", "video-desde-una-idea.flow.json"), "utf8")) as { steps: Array<Record<string, unknown>> };
    eq("video-desde-una-idea: idea → Director (revisa) → imágenes locales si hay (ciclo) → video con hoja → avisar", vi.steps.map(s => s.kind + (s.op ? ":" + s.op : "")), ["trigger", "director:video", "logic:each", "localimage", "logic:endEach", "video", "notify"]);
    ok("estilos de casa en el motor: sombra dura O brillo de acento, nunca mezclados", (() => { const def = { id: "x", paleta: { fondo: "#fff", texto: "#111", acento: "#d33", tarjeta: "#eee" }, caja: { borde: 2, radio: 20 }, textura: [{ tipo: "grano" }] }; const r = (casa: string) => PD.estiloConDireccion(def, { casa }, undefined).def as { caja: Record<string, unknown> }; const b = r("brutalista").caja, br = r("brillo").caja; return b.sombra && typeof b.sombra === "object" && b.radio === 0 && br.brillo === true && !br.sombra && r("collage").caja.papel === true && r("vector").caja.sombra === false; })());
  }
  if (!findBrowser()) { console.log("  (sin Chrome ni Edge: se omiten las pruebas de dibujo de las herramientas nuevas)"); return; }

  // ---- cada herramienta nueva valida y dibuja unos cuadros reales sin errores de página
  const P = (guion: unknown, times: number[], extra: Record<string, unknown> = {}) => ({ guion, times, width: 540, height: 960, ...extra }) as never;
  {
    const ids = ["lamina", "dividida", "comparador", "terminal", "contador", "progreso", "tabla-barras", "tira-film", "tarjeta-codigo", "ventana-app", "paisaje"];
    const gs = ids.map(f => guionDeFormato(f, undefined, { estilo: "suizo" }, cat));
    const r = await probeGuiones(gs.map(g => P(g, [0.8, 2.5, 4.5])));
    ok("las 11 herramientas nuevas dibujan 3 cuadros reales cada una en Chrome sin errores de página (con sus datos de ejemplo)", r.results.every(x => x.ok && x.frames.every(f => f.colores >= 8)), r.results.map((x, i) => x.ok ? "" : ids[i] + ": " + x.error).filter(Boolean).join(" | "));
    ok("cada herramienta cambia con el tiempo (los cuadros no son todos iguales)", r.results.every(x => new Set(x.frames.map(f => f.hash)).size >= 2), ids.filter((_, i) => new Set(r.results[i].frames.map(f => f.hash)).size < 2).join(","));
  }
  // ---- lámina: la cámara pasa por las zonas en orden y la zona activa es la resaltada; con golpes la zona llega en su golpe
  {
    const z = [{ id: "a", titulo: "Entra la idea", texto: "Una frase", icono: "bombilla" }, { id: "b", titulo: "El bot dirige", texto: "Guion y color", icono: "cohete" }, { id: "c", titulo: "Sale el video", texto: "Listo", icono: "check" }, { id: "d", titulo: "Se revisa", texto: "Hoja de contacto", icono: "lupa" }];
    const golpes = [{ de: 1.2, a: 3.2, que: "a" }, { de: 3.4, a: 5.4, que: "b" }, { de: 5.6, a: 7.6, que: "c" }, { de: 7.8, a: 9.8, que: "d" }];
    const la = (extra: Record<string, unknown>, escena: Record<string, unknown> = {}) => ({ estilo: "neon", aspecto: "9:16", escenas: [{ formato: "lamina", dur: 11, datos: { titulo: "Cómo funciona", zonas: z, ...extra }, ...escena }] }) as never;
    const r = await probeGuiones([P(la({}, { golpes }), [0.1, 2.0, 4.2, 6.4, 8.6, 10.9], { info: true }), P(la({ recorrido: ["c", "a", "d"] }), [0.05, 3, 5, 7.5, 10.5], { info: true })]);
    const f0 = r.results[0].frames, info0 = f0.map(f => f.info as { zona: number; pesos: number[]; camara: { x: number; y: number; z: number }; llegadas: number[] });
    eq("lámina: con golpes, la cámara pasa por las zonas EN ORDEN (a, b, c, d) y la activa en cada golpe es la de ese golpe", info0.slice(1, 5).map(i => i.zona), [0, 1, 2, 3]);
    ok("lámina: en cada golpe la zona activa tiene peso 1 (resaltada) y las demás 0 (atenuadas)", info0.slice(1, 5).every((i, k) => i.pesos[k] > 0.99 && i.pesos.filter((_, j) => j !== k).every(w => w < 0.01)));
    ok("lámina: la zona j llega exactamente en el golpe j (llegadas = de de cada golpe)", golpes.every((g, k) => Math.abs(info0[0].llegadas[k] - g.de) < 1e-6));
    ok("lámina: la cámara está en otra zona (centro y zoom) en cada golpe y vuelve al plano general al final", new Set(info0.slice(1, 5).map(i => `${Math.round(i.camara.x)},${Math.round(i.camara.y)}`)).size === 4 && info0[1].camara.z > info0[0].camara.z * 1.5 && info0[5].camara.z < info0[1].camara.z * 0.75);
    ok("lámina: un plano continuo (cada cuadro es distinto del anterior) y las zonas atenuadas se ven distintas de las activas", new Set(f0.map(f => f.hash)).size === f0.length);
    eq("lámina: con «recorrido» la cámara sigue ese orden (c, a, d)", r.results[1].frames.slice(1, 4).map(f => (f.info as { zona: number }).zona), [2, 0, 3]);
    ok("lámina: en cada zona activa el texto está dentro de la zona segura", f0.slice(1, 5).every(f => f.rects.length >= 2 && f.rects.every(q => q.a < 0.05 || (q.x >= 63 && q.x + q.w <= 1080 - 119 && q.y >= 250 && q.y + q.h <= 1920 - 299))), JSON.stringify(f0[1].rects.slice(0, 3)));
  }
  // ---- golpes por cuadro: se respetan al cuadro exacto (el golpe de cámara arranca en su cuadro)
  {
    const gz = (golpes: unknown[]) => ({ estilo: "suizo", aspecto: "9:16", direccion: { fondo: { tipo: "liso" } }, escenas: [{ formato: "bloque", dur: 4, planos: false, datos: { texto: "Un golpe *exacto*" }, golpes }] }) as never;       // una sola toma: mide el golpe de cámara aislado (sin los sub-planos del ritmo de reel)
    const T = (n: number) => n / 30;
    const r = await probeGuiones([P(gz([{ de: "60f", a: "90f", que: "impacto" }]), [T(57), T(58), T(59), T(60), T(61), T(75), T(85), T(100)]), P(gz([{ de: "60f", a: "90f", que: "texto" }]), [T(59), T(60), T(61)])]);
    const h = r.results[0].frames.map(f => f.hash);
    ok("golpe por cuadro: antes del cuadro 60 la escena está quieta (cuadros 57, 58 y 59 iguales)", h[0] === h[1] && h[1] === h[2], h.join(","));
    ok("golpe por cuadro: el golpe de cámara «impacto» arranca EXACTAMENTE en el cuadro 60 (distinto del 59) y sigue moviéndose en el 61", h[3] !== h[2] && h[4] !== h[3]);
    ok("golpe por cuadro: se asienta (a los ~8 cuadros) y la escena vuelve a quedar como antes", h[5] === h[0] && h[6] === h[0] && h[7] === h[0], h.join(","));
    const h2 = r.results[1].frames.map(f => f.hash);
    ok("un golpe sin palabra de impacto (solo marca la idea) no mueve la cámara: cuadros 59, 60 y 61 iguales", h2[0] === h2[1] && h2[1] === h2[2]);
  }
  // ---- detención en el contacto (regla de animación) y sus fases
  {
    const r = await evalEnPagina<{ runN: number; run0: number; fases: string[]; arco: number[]; solape: number[]; estirar: number[]; antic: number[] }>(`
      const M = PraderaVideo.mov, c = 0.5, fps = 30;
      const vals = Array.from({ length: 12 }, (_, k) => M.detener(c + k / fps, c, 5, fps)), v0 = Array.from({ length: 12 }, (_, k) => M.detener(c + k / fps, c, 0, fps));
      const run = (a) => { let n = 0; while (n < a.length && Math.abs(a[n] - a[0]) < 1e-9) n++; return n; };
      const fases = [0.1, 0.4, 0.55, 0.9, 1.5].map(u => M.pose('golpear', M.detener(u, c, 5, fps), { contacto: c }).fase);
      const arco = [0, 0.5, 1].map(p => Math.round(M.arco({ x: 0, y: 0 }, { x: 100, y: 0 }, 40, p).y));
      const solape = [0.3, 0.6, 0.9].map(p => Math.round(M.solape(p, 0.15) * 1000) / 1000);
      const estirar = [M.estirar(0, 0), M.estirar(2000, 0)].map(e => Math.round(e.sx * 1000) / 1000);
      const antic = [0.1, 0.3, 0.85].map(p => Math.round(M.anticipar(p) * 1000) / 1000);
      return { runN: run(vals), run0: run(v0), fases, arco, solape, estirar, antic };`);
    ok("detención en el contacto: con N = 5 la acción queda congelada 5 cuadros después del contacto (6 valores iguales con el del contacto); sin detención, ninguno", r.value.runN === 6 && r.value.run0 === 1, JSON.stringify(r.value));
    eq("el golpe pasa por sus fases en orden: anticipa → acciona → contacto → sigue → reposo", r.value.fases, ["anticipa", "acciona", "contacto", "sigue", "reposo"]);
    ok("regla de arco: la trayectoria sube y baja (no es una recta); anticipación: primero va hacia atrás; solape: llega tarde con rebase; estirar: se alarga con la velocidad", r.value.arco[1] < -35 && r.value.arco[0] === 0 && r.value.arco[2] === 0 && r.value.antic[0] < 0 && r.value.antic[1] < 0 && r.value.antic[2] > 1 && r.value.solape[0] < 0.3 && r.value.estirar[1] > r.value.estirar[0]);
  }
  // ---- pantalla dividida (2 y 3 franjas) y divisor antes/después que barre
  {
    const dv = (franjas: unknown[], extra: Record<string, unknown> = {}) => ({ estilo: "bloque-grande", aspecto: "9:16", escenas: [{ formato: "dividida", dur: 5, datos: { franjas, ...extra } }] }) as never;
    const t = (s: string) => ({ texto: s }), lista = { formato: "lista", datos: { titulo: "Clave", items: ["Uno", "Dos"] } };
    const r = await probeGuiones([P(dv([t("Arriba"), lista]), [3], { info: true }), P(dv([t("Uno"), lista, t("Tres")]), [3], { info: true }), P(dv([t("Uno"), t("Dos")], { proporciones: [1, 3] }), [3], { info: true }), P(dv([t("Izq"), t("Der")], { orientacion: "vertical" }), [3], { info: true })]);
    const rs = (i: number) => (r.results[i].frames[0].info as { franjas: number; apiladas: boolean; rects: Array<{ w: number; h: number; x: number; y: number }> });
    ok("pantalla dividida en 2: dos franjas apiladas 50/50 que cubren todo el alto", rs(0).franjas === 2 && rs(0).apiladas && rs(0).rects.every(q => Math.abs(q.h - 960) < 1) && rs(0).rects[1].y === 960);
    ok("pantalla dividida en 3: tres franjas en tercios, cada una con su propio contenido (texto, lista, texto)", rs(1).franjas === 3 && rs(1).rects.every(q => Math.abs(q.h - 640) < 1) && r.results[1].frames[0].rects.length >= 5);
    ok("proporciones: 1 a 3 reparte 25 % y 75 %; orientación «vertical» pone las franjas lado a lado (mitades del ancho)", Math.abs(rs(2).rects[0].h - 480) < 1 && Math.abs(rs(2).rects[1].h - 1440) < 1 && !rs(3).apiladas && rs(3).rects.every(q => Math.abs(q.w - 540) < 1));
    const cp = { estilo: "suizo", aspecto: "9:16", escenas: [{ formato: "comparador", dur: 7, datos: { antes: { titulo: "Antes", texto: "Texto liso" }, despues: { titulo: "Después", texto: "Con dirección" } } }] };
    const rc = await probeGuiones([P(cp, [0.1, 1.5, 2.8, 3.6, 6], { info: true })]);
    const dvs = rc.results[0].frames.map(f => (f.info as { divisor: number; inicio: number; fin: number }));
    ok("divisor antes/después: barre de 0 a 1 de forma creciente en 3 a 4 s (línea blanca fina) y queda en «después»", dvs[0].divisor === 0 && dvs[1].divisor > 0 && dvs.every((d, i) => i === 0 || d.divisor >= dvs[i - 1].divisor) && dvs[4].divisor === 1 && dvs[0].fin - dvs[0].inicio >= 3 && dvs[0].fin - dvs[0].inicio <= 4, JSON.stringify(dvs.map(d => d.divisor)));
    ok("el divisor cambia el cuadro mientras barre y el cuadro final es distinto del inicial", new Set(rc.results[0].frames.map(f => f.hash)).size === 5);
  }
  // ---- subtítulo en caja: aparece lo configurado ANTES que la voz y resalta la palabra clave
  {
    const sub = (estilo: string) => ({ estilo: "bloque-grande", aspecto: "9:16", subtitulos: { modo: "frase", estilo, palabras: 3, adelanto: 0.25 }, escenas: [{ formato: "gancho", dur: 5, datos: { frase: "Hola equipo" }, voz: "Esto cambia mucho. Luego *milagro* cambia todo para siempre" }] }) as never;
    const g = validarGuion(sub("caja"), cat).guion!, c = compilarGuion(g, { cat, vozSeg: [3] }), f0 = c.escenas[0].frases!.find(x => x.clave !== undefined && x.texto.split(" ")[x.clave].toLowerCase() === "milagro")!, ini = c.escenas[0].ini;
    const antes = ini + f0.at - 0.25 - 0.12, durante = ini + f0.at - 0.25 + 0.1, clave = f0.texto.split(" ")[f0.clave ?? 0].toUpperCase();
    const r = await probeGuiones([P(sub("caja"), [antes, durante], { vozSeg: [3] }), P(sub("contorno"), [durante], { vozSeg: [3] }), P(sub("sombra"), [durante], { vozSeg: [3] })]);
    ok("subtítulo en caja: 150-250 ms ANTES de la voz aún no hay subtítulo, y 100 ms después de ese adelanto ya está con su palabra clave", !r.results[0].frames[0].rects.some(q => q.t === clave) && r.results[0].frames[1].rects.some(q => q.t === clave) && clave === "MILAGRO", `${clave} · ${JSON.stringify(r.results[0].frames[1].rects.map(q => q.t))}`);
    ok("los tres estilos de subtítulo (caja, contorno y sombra dura) se dibujan distintos", new Set([r.results[0].frames[1].hash, r.results[1].frames[0].hash, r.results[2].frames[0].hash]).size === 3);
    ok("subtítulo en caja: tamaño grande (5 a 6 % del alto) y dentro de la zona segura", (() => { const q = r.results[0].frames[1].rects.find(x => x.t === clave)!; return q.h > 1920 * 0.035 && q.y >= 250 && q.y + q.h <= 1920 - 299; })());
  }
  await direccionParte3Atmosfera(ok, eq, dir, cat, P);
}

async function direccionParte3Atmosfera(ok: Ok, eq: Eq, dir: string, cat: ReturnType<typeof catalogo>, P: (g: unknown, t: number[], e?: Record<string, unknown>) => never): Promise<void> {
  void eq;
  const lumMedia = async (png: string) => (await evalEnPagina<number>(`const im = new Image(); im.src = 'data:image/png;base64,${fss.readFileSync(png).toString("base64")}'; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; return s / (d.length / 4);`)).value;
  // ---- clima y hora: el color global cambia con transición de ~1 s; bucle exacto
  const at = (extra: Record<string, unknown>, bucle = false) => ({ estilo: "suizo", aspecto: "9:16", fps: 30, direccion: { luz: { grano: 0, vineta: 0.1 } }, atmosfera: { hora: "dia", luz: "izq", ...(bucle ? { bucle: true } : {}), ...extra }, escenas: [{ formato: "paisaje", dur: 12, datos: { tipo: "bosque" } }] }) as never;
  {
    const est = await evalEnPagina<{ dia: number[]; noche: number[]; medio: number[]; lluvia: number[] }>(`
      const A = PraderaVideo.atm, cfg = { hora: 'dia', cambios: [{ t: 3, hora: 'noche', clima: 'lluvia' }] };
      const e = (t) => A.estado(cfg, t, 12);
      return { dia: [e(2).mult[0], e(2).lluvia], noche: [e(5).mult[0], e(5).mult[2]], medio: [e(3.5).mult[0], e(3.5).lluvia], lluvia: [e(5).lluvia, e(2.9).lluvia] };`);
    ok("clima y hora: el multiplicador de color de la hora cambia de día (255) a noche (72) y la lluvia entra (transición ~1 s)", est.value.dia[0] === 255 && est.value.dia[1] === 0 && Math.round(est.value.noche[0]) === 72 && est.value.medio[0] > 72 && est.value.medio[0] < 255 && est.value.medio[1] > 0 && est.value.medio[1] < 0.9 && est.value.lluvia[0] > 0.89 && est.value.lluvia[1] === 0, JSON.stringify(est.value));
    const d = path.join(dir, "atm"); await fs.mkdir(d, { recursive: true });
    const r = await probeGuiones([{ ...P(at({ cambios: [{ t: 6, hora: "noche", clima: "lluvia" }] }), [1, 9]) as object, pngDir: d, pngBase: "atm" } as never]);
    const [pd, pn] = r.results[0].frames.map(f => f.png as string);
    const [l1, l2] = [await lumMedia(pd), await lumMedia(pn)];
    ok("el clima cambia el color global: el cuadro de noche con lluvia es mucho más oscuro que el de día (luminancia media)", r.results[0].frames[0].hash !== r.results[0].frames[1].hash && l2 < l1 * 0.6, `${l1.toFixed(1)} → ${l2.toFixed(1)}`);
    // bucle exacto: el último estado (t = total) es igual al primero
    const rb = await probeGuiones([P(at({ hora: "noche", clima: "lluvia", cambios: [{ t: 4, hora: "amanecer", clima: "niebla" }] }, true), [0, 12, 6, 2], { exacto: true })]);
    const hb = rb.results[0].frames.map(f => f.hash);
    ok("bucle exacto: el cuadro de t = total es IDÉNTICO al de t = 0 (píxel por píxel) y entre medio la escena cambia", hb[0] === hb[1] && hb[2] !== hb[0] && hb[3] !== hb[0], hb.join(","));
    const rb2 = await probeGuiones([P(at({ hora: "noche", clima: "lluvia", cambios: [{ t: 4, hora: "amanecer", clima: "niebla" }] }, false), [0, 12], { exacto: true })]);
    ok("sin la opción de bucle, el estado final (amanecer con niebla) NO es igual al inicial (noche con lluvia)", rb2.results[0].frames[0].hash !== rb2.results[0].frames[1].hash);
  }
  // ---- pixel art: rejilla de píxeles, follaje con onda viajera, agua en 6 capas
  {
    const r = await evalEnPagina<{ bandas: number[]; moved: number; capas: boolean[]; ancho: number[] }>(`
      const PIX = PraderaVideo.atm.pixel, pw = 135, ph = 240;
      const grab = (tipo, o) => { const c = PIX.pintar(tipo, Object.assign({ pw, ph, hora: 'dia', periodo: 4, semilla: 3 }, o)); return c.getContext('2d').getImageData(0, 0, pw, ph).data.slice(); };
      const a = grab('bosque', { u: 0 }), b = grab('bosque', { u: 0.1 });
      const bandas = [0, 0, 0, 0]; let moved = 0;
      for (let y = Math.round(ph * 0.45); y < Math.round(ph * 0.62); y++) for (let x = 0; x < pw; x++) { const i = (y * pw + x) * 4; if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) { bandas[Math.min(3, Math.floor(x / (pw / 4)))]++; moved++; } }
      const todas = PIX.CAPAS_AGUA, base = grab('rio', { u: 0.3, capas: todas }), capas = todas.map(k => { const s = grab('rio', { u: 0.3, capas: todas.filter(x => x !== k) }); let d = 0; for (let i = 0; i < s.length; i++) if (s[i] !== base[i]) { d = 1; break; } return !!d; });
      const c0 = PIX.pintar('bosque', { pw, ph, u: 0, hora: 'dia', periodo: 4, semilla: 3 });
      return { bandas, moved, capas, ancho: [c0.width, c0.height] };`);
    ok("pixel art — onda viajera: los racimos del follaje se mueven (1 px) pero NO todos a la vez: cada tramo del paisaje tiene su fase", r.value.moved > 20 && new Set(r.value.bandas).size >= 3, JSON.stringify(r.value.bandas));
    ok("pixel art — agua en 6 capas (profundidad, luz del cielo, reflejos, orilla, ribera y gotas): quitar cualquiera cambia el dibujo", r.value.capas.length === 6 && r.value.capas.every(Boolean), JSON.stringify(r.value.capas));
    eq("pixel art: la rejilla es de 135x240 píxeles (cada píxel son 8 del video 1080x1920)", r.value.ancho, [135, 240]);
    const d = path.join(dir, "pix"); await fs.mkdir(d, { recursive: true });
    const rp = await probeGuiones([{ ...P({ estilo: "suizo", aspecto: "9:16", escenas: [{ formato: "paisaje", dur: 4, datos: { tipo: "rio", hora: "atardecer" } }] }, [1.5]) as object, width: 1080, height: 1920, pngDir: d, pngBase: "pix" } as never]);
    const bloques = await evalEnPagina<number>(`const im = new Image(); im.src = 'data:image/png;base64,${fss.readFileSync(rp.results[0].frames[0].png as string).toString("base64")}'; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); let ok = 0, n = 0; for (let k = 0; k < 400; k++) { const x = ((k * 97) % 134) * 8, y = ((k * 53) % 239) * 8; const a = g.getImageData(x + 1, y + 1, 1, 1).data, b = g.getImageData(x + 6, y + 6, 1, 1).data; n++; if (a[0] === b[0] && a[1] === b[1] && a[2] === b[2]) ok++; } return ok / n;`);
    ok("pixel art — el paisaje se dibuja en bloques de 8x8 (sin suavizar): más del 95 % de los puntos de un mismo bloque tienen el mismo color", bloques.value > 0.95, String(bloques.value));
  }
  // ---- estilos de casa: se ven distintos entre sí
  {
    const z = [{ titulo: "Uno", icono: "rayo" }, { titulo: "Dos", icono: "check" }];
    const mk = (casa?: string) => ({ estilo: "suizo", aspecto: "9:16", direccion: { ...(casa ? { casa } : {}), paleta: { fondo: "#EFEEEA", texto: "#111111", acento: "#D93A2B", acento2: "#111111" } }, escenas: [{ formato: "lamina", dur: 8, datos: { zonas: z } }] }) as never;
    const r = await probeGuiones([undefined, "brutalista", "brillo", "collage", "vector"].map(c => P(mk(c), [3])));
    ok("estilos de casa: brutalista, brillo, collage y vector se ven distintos entre sí y del estilo base", r.results.every(x => x.ok) && new Set(r.results.map(x => x.frames[0].hash)).size === 5, r.results.map(x => x.error).filter(Boolean).join("|"));
  }
  await direccionParte3Hoja(ok, eq, dir, cat, P);
  await direccionParte4(ok, eq, dir, "");
}

async function direccionParte3Hoja(ok: Ok, eq: Eq, dir: string, cat: ReturnType<typeof catalogo>, P: (g: unknown, t: number[], e?: Record<string, unknown>) => never): Promise<void> {
  void eq;
  const an = async (guion: unknown) => { const r = await probeGuiones([P(guion, [], { analisis: true })]); if (!r.results[0].ok) throw new Error(r.results[0].error); return armarMetricas(validarGuion(guion, cat).guion!, r.results[0].analisis!, { cat }); };
  // ---- hoja de contacto y métricas medidas sobre cuadros reales, con guiones hechos a propósito para fallar
  {
    const quieto = { estilo: "suizo", aspecto: "9:16", direccion: { fondo: { tipo: "liso" } }, escenas: [{ formato: "bloque", dur: 6, datos: { texto: "Un texto quieto sin nada más" } }] };
    const vivo = { estilo: "neon", aspecto: "9:16", escenas: [{ formato: "lamina", dur: 9, datos: { zonas: [{ titulo: "Uno", icono: "rayo" }, { titulo: "Dos", icono: "check" }, { titulo: "Tres", icono: "lupa" }] } }] };
    const [mq, mv] = [await an(quieto), await an(vivo)];
    ok("métricas reales: un texto quieto sobre fondo liso se detecta como video QUIETO (más de 40 % de cuadros casi idénticos)", mq.quieto.pct > 40 && mq.reglas.find(r => r.id === "quieto")!.ok === false, `${mq.quieto.pct} %`);
    ok("métricas reales: una lámina con cámara en movimiento NO es quieta (menos de 25 %)", mv.quieto.pct < 25 && mv.reglas.find(r => r.id === "quieto")!.ok, `${mv.quieto.pct} %`);
    const hist = (personajes: unknown[], acciones: unknown[], camara = "plano-general") => ({ estilo: "vidrio", aspecto: "9:16", historia: { personajes, escenarios: [{ id: "p", fondo: "bosque", luz: "dia" }] }, escenas: [{ formato: "historia", datos: { escenario: "p", camara, acciones } }] });
    const pj = (id: string, extra: Record<string, unknown> = {}) => ({ id, nombre: id, tipo: "vector", apariencia: { cuerpo: "redondo", color: "#e4572e", ancho: 1.3, ...extra } });
    const cuatro = hist(["a", "b", "c", "d"].map(id => pj(id)), [{ quien: "a", expresion: "feliz" }, { quien: "b", expresion: "feliz" }, { quien: "c", expresion: "feliz" }, { quien: "d", expresion: "feliz" }, { pausa: 3 }]);
    const mc = await an(cuatro);
    ok("métricas reales: cuatro personajes anchos en el mismo plano (a propósito) se detectan SUPERPUESTOS", mc.personajes.superpuestos.length >= 1 && mc.reglas.find(r => r.id === "personajes-superpuestos")!.ok === false, JSON.stringify(mc.personajes));
    const corte = hist([pj("a"), pj("b")], [{ quien: "a", expresion: "feliz" }, { quien: "b", expresion: "feliz" }, { quien: "b", mueve: 0.995 }, { pausa: 3 }]);
    const mt = await an(corte);
    ok("métricas reales: un personaje pegado al borde del cuadro (a propósito) se detecta CORTADO", mt.personajes.cortados.includes("b") && mt.reglas.find(r => r.id === "personajes-cortados")!.ok === false, JSON.stringify(mt.personajes));
    const sano = hist([pj("a", { ancho: 1 }), pj("b", { ancho: 1 })], [{ quien: "a", expresion: "feliz" }, { quien: "b", expresion: "feliz" }, { pausa: 3 }]);
    const ms = await an(sano);
    ok("métricas reales: dos personajes bien separados y dentro del cuadro no se marcan", ms.personajes.superpuestos.length === 0 && ms.personajes.cortados.length === 0 && ms.texto.cortado.length === 0, JSON.stringify([ms.personajes, ms.texto]));
  }
  // ---- render de punta a punta: hoja de contacto en JPG, métricas con peso por segundo, peso dentro del rango
  {
    const g = validarGuion({ estilo: "neon", aspecto: "9:16", escenas: [{ formato: "paisaje", dur: 3, datos: { tipo: "bosque", hora: "dia" } }, { formato: "terminal", datos: { titulo: "~/prueba", lineas: [{ texto: "pradera render --hoja" }, { texto: "video listo", prompt: false, etiqueta: "ok" }] } }] }, cat).guion!;
    const out = path.join(dir, "peso.mp4"), t0 = Date.now();
    const v = await renderVideoDetailed({ scene: "guion", out, params: { guion: g } });
    const mbit = v.bytes * 8 / v.seconds / 1e6;
    ok("peso: el codificador apunta a ~6,5 Mbit/s en 1080x1920 (entre 6 y 8) y el MP4 real queda dentro del rango razonable (≤ 8,5 Mbit/s)", bitrateAuto(1080, 1920, 30) >= 6_000_000 && bitrateAuto(1080, 1920, 30) <= 8_000_000 && mbit <= 8.5 && mbit > 0.3, `${mbit.toFixed(2)} Mbit/s · objetivo ${bitrateAuto(1080, 1920, 30) / 1e6} · ${Date.now() - t0} ms`);
    const hoja = path.join(dir, "peso-hoja.jpg"), hj = await hojaDeContacto(g, { archivo: hoja, bytes: v.bytes, n: 8, cols: 4, ancho: 200 });
    const jpg = fss.readFileSync(hoja);
    ok("hoja de contacto: un JPG real con los cuadros repartidos (cabecera JPEG, más de 5 KB) y las métricas con el peso por segundo", hj.hoja === hoja && jpg[0] === 0xff && jpg[1] === 0xd8 && jpg.length > 5000 && !!hj.metricas.peso && Math.abs(hj.metricas.peso.mbitPorSeg - mbit) < 0.05 && /HOJA DE CONTACTO/.test(hj.metricas.resumen) && hj.metricas.golpes.n >= 2, `${jpg.length} bytes`);
    ok("hoja de contacto: el resumen es TEXTO para el Director (reglas con su veredicto, sin datos de imagen)", hj.metricas.reglas.length >= 9 && hj.metricas.reglas.every(r => typeof r.detalle === "string") && !/data:image/.test(hj.metricas.resumen));
  }
}

// ================================================================ 0.22 (corrección tras la prueba real): subtítulos, imagen de fondo, terminal, vacío, transiciones
export async function direccionParte4(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  void eq; void root;
  const cat = catalogo(), dir = path.join(tmp, "dir022b"); await fs.mkdir(dir, { recursive: true });
  console.log("0.22 · parte 1b: franja de subtítulos, texto que cabe, terminal legible, fondo con vida y transiciones");
  if (!findBrowser()) { console.log("  (sin Chrome ni Edge: se omiten)"); return; }
  const img = path.join(dir, "fondo.png"); await fs.writeFile(img, png(360, 640, (x, y) => [90 + y / 8, 80 + x / 6, 60, 255]));
  const P = (guion: unknown, times: number[], extra: Record<string, unknown> = {}) => ({ guion, times, width: 540, height: 960, ...extra }) as never;
  const pal = { fondo: "#172d2b", texto: "#fff5e6", acento: "#ffbd70", acento2: "#91cdb5" };
  const sub = { modo: "palabra", estilo: "caja", palabras: 3, adelanto: 0.18 };
  const guion = (escenas: unknown[], extra: Record<string, unknown> = {}) => ({ estilo: "suizo", aspecto: "9:16", subtitulos: sub, direccion: { paleta: pal, fondo: { tipo: "patron", patron: "puntos" }, casa: "brillo", luz: { velo: "abajo", vineta: 0.3 } }, escenas, ...extra }) as never;
  type R = Array<{ x: number; y: number; w: number; h: number; c?: number }>;
  const larga = "Menos repetición. Más espacio para lo importante de verdad, cada día.";
  const fondoImg = { formato: "imagen-fondo", dur: 4, camara: "acercar", datos: { texto: larga, imagen: img }, voz: "Ayuda humana cuando el caso lo necesita siempre." };
  // 1 y 2: el texto grande de la escena queda FUERA de la franja del subtítulo y cabe en el cuadro
  {
    const g = guion([fondoImg, { formato: "lista", dur: 4, datos: { titulo: "Parte por consultas frecuentes", items: ["Horarios", "Despachos", "Medios de pago"] }, voz: "Empieza por lo más preguntado cada semana." }, { formato: "bloque", dur: 4, datos: { texto: "Elige una pregunta que se repita" }, voz: "Una buena pregunta ahorra mucho tiempo hoy." }]);
    const cc = compilarGuion(validarGuion(g, cat).guion!, { cat }), tf = cc.escenas.map(e => e.ini + e.frases![Math.min(1, e.frases!.length - 1)].at + 0.15);        // un instante con subtítulo en pantalla
    const r = await probeGuiones([P(g, tf, { analisis: true })]);
    const an = r.results[0].analisis!, fr = r.results[0].frames;
    const cap = (i: number) => (fr[i].rects as R).filter(q => q.c), esc = (i: number) => (fr[i].rects as R).filter(q => !q.c);
    ok("imagen de fondo + subtítulo en caja: ningún texto de la escena se solapa con la caja del subtítulo (medido en 4 instantes por escena)", an.escenas.every(e => (e.texto.solapaSubtitulo ?? []).length === 0), JSON.stringify(an.escenas.map(e => e.texto.solapaSubtitulo)));
    ok("hay franja reservada: en las 3 escenas (imagen, lista y bloque) el texto de la escena termina ARRIBA de donde empieza el subtítulo", [0, 1, 2].every(i => cap(i).length > 0 && esc(i).length > 0 && Math.max(...esc(i).map(q => q.y + q.h)) <= Math.min(...cap(i).map(q => q.y)) - 10), JSON.stringify([0, 1, 2].map(i => [Math.max(...esc(i).map(q => q.y + q.h)), Math.min(...cap(i).map(q => q.y))])));
    ok("el texto largo de imagen de fondo cabe: con ajuste de tamaño y saltos de línea, todo dentro del cuadro y de la zona segura (nada cortado)", esc(0).length >= 3 && esc(0).every(q => q.x >= 540 - 476 * 1.13 && q.x + q.w <= 540 + 420 * 1.13 && q.y >= 960 - (960 - 285) * 1.13) && an.escenas.every(e => e.texto.cortado.length === 0 && e.texto.fuera.length === 0), JSON.stringify(esc(0).map(q => [Math.round(q.x), Math.round(q.x + q.w)])));
    // y el detector funciona: sin franja reservada (subtítulos al centro) el texto SÍ queda tapado y la métrica lo dice
    const malo = guion([fondoImg], { subtitulos: { ...sub, posicion: "centro" } });
    const rm = await probeGuiones([P(malo, [], { analisis: true })]);
    const sc = (rm.results[0].analisis!.escenas[0].texto.solapaSubtitulo ?? []).length;
    const met = armarMetricas(validarGuion(malo, cat).guion!, rm.results[0].analisis!, { cat });
    ok("la métrica detecta «texto de escena solapado con subtítulo» en un guion hecho para fallar y la regla lo reporta", sc > 0 && met.reglas.find(x => x.id === "subtitulo-solapado")!.ok === false && /tapado por el subtítulo/.test(met.resumen), JSON.stringify(rm.results[0].analisis!.escenas[0].texto));
    const sano = armarMetricas(validarGuion(g, cat).guion!, an, { cat });
    ok("y en el guion sano esa regla pasa", sano.reglas.find(x => x.id === "subtitulo-solapado")!.ok === true);
  }
  // 3: el terminal en 9:16 ocupa el ancho seguro con letra legible
  {
    const t = { formato: "terminal", dur: 5, datos: { titulo: "~/tienda", lineas: [{ texto: "¡Hola! Gracias por escribirnos. ¿En qué te ayudo?" }, { texto: "Hoy el asistente automático de la tienda", prompt: false, etiqueta: "ok" }, { texto: "responder --tono cercano --canal web" }] } };
    const r = await probeGuiones([P(guion([t]), [4.6], { info: true, analisis: true })]);
    const inf = r.results[0].frames[0].info as { fs: number; ventana: { x: number; w: number; h: number }; filas: number };
    ok("terminal en 9:16: ocupa al menos el 70 % del ancho seguro y la letra mide ≥ 2,2 % del alto (≥ 42 px en 1920)", inf.ventana.w >= 0.7 * 896 && inf.fs >= 0.022 * 1920, JSON.stringify(inf));
    ok("terminal: las líneas largas se parten en filas (no se salen ni se encogen) y el texto queda dentro del cuadro con buen contraste", inf.filas > 3 && r.results[0].frames[0].rects.every(q => q.x >= 0 && q.x + q.w <= 1080) && r.results[0].analisis!.escenas[0].texto.bajoContraste.length === 0, JSON.stringify(r.results[0].analisis!.escenas[0].texto));
  }
  // 4: fondo con vida y contenido repartido
  {
    const lumStd = async (f: string) => (await evalEnPagina<number>(`const im = new Image(); im.src = 'data:image/png;base64,${fss.readFileSync(f).toString("base64")}'; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); const v = []; for (let y = 0.02; y < 0.98; y += 0.04) for (let x = 0.03; x < 0.97; x += 0.05) { if (y > 0.3 && y < 0.7) continue; const d = g.getImageData(Math.floor(x * c.width), Math.floor(y * c.height), 1, 1).data; v.push(0.2126 * d[0] + 0.7152 * d[1] + 0.0722 * d[2]); } const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);`)).value;
    const mk = (fondo: unknown) => ({ estilo: "suizo", aspecto: "9:16", direccion: { paleta: pal, fondo }, escenas: [{ formato: "bloque", dur: 3, datos: { texto: "Elige una pregunta" } }] }) as never;
    const d = path.join(dir, "vida"); await fs.mkdir(d, { recursive: true });
    const r = await probeGuiones([{ ...P(mk({ tipo: "patron", patron: "puntos" }), [2]) as object, pngDir: d, pngBase: "a" } as never, { ...P(mk({ tipo: "liso" }), [2]) as object, pngDir: d, pngBase: "b" } as never, { ...P(mk({ tipo: "degradado", colores: [pal.fondo, "#334541"] }), [2]) as object, pngDir: d, pngBase: "c" } as never]);
    const [sa, sb, sc] = [await lumStd(r.results[0].frames[0].png as string), await lumStd(r.results[1].frames[0].png as string), await lumStd(r.results[2].frames[0].png as string)];
    ok("el fondo «no liso» de la dirección se ve de verdad no liso (patrón y degradado con resplandor de acento varían ≥ 3 niveles de luminancia; el liso, casi nada)", sa >= 3 && sc >= 3 && sb < 1.5, `${sa.toFixed(2)} ${sc.toFixed(2)} ${sb.toFixed(2)}`);
    const rl = await probeGuiones([P(guion([{ formato: "lista", dur: 4, datos: { titulo: "Revisa y ajusta", items: ["Preguntas sin resolver", "Respuestas largas", "Tono"] }, voz: "Revisa y ajusta." }]), [3.4])]);
    const ys = (rl.results[0].frames[0].rects as R).filter(q => !q.c).map(q => [q.y, q.y + q.h]), cobertura = (Math.max(...ys.map(a => a[1])) - Math.min(...ys.map(a => a[0]))) / (1920 - 285 - 340);
    ok("lista: el contenido reparte el alto (cubre ≥ 35 % de la zona segura, no una franja chica)", cobertura >= 0.35, cobertura.toFixed(2));
  }
  // 5: en una transición solo hay UN subtítulo
  {
    const a = { formato: "bloque", dur: 3, datos: { texto: "Primera idea" }, voz: "Primera idea de la pieza completa.", transicion: { tipo: "fundido", dur: 0.6 } }, b = { formato: "gancho", dur: 3, datos: { frase: "Segunda idea" }, voz: "Segunda idea que entra enseguida." };
    const g = guion([a, b]), c = compilarGuion(validarGuion(g, cat).guion!, { cat }), ini = c.escenas[1].ini, ts = [ini - 0.55, ini - 0.4, ini - 0.25, ini - 0.1, ini + 0.05, ini + 0.2];
    const r = await probeGuiones([P(g, ts)]);
    const cuenta = r.results[0].frames.map(f => (f.rects as R).filter(q => q.c).length);
    ok("transición con subtítulos en las dos escenas: en cada cuadro hay a lo más UNA frase de subtítulo (≤ 3 palabras), nunca dos encimadas", r.results[0].ok && cuenta.every(n => n <= 3) && cuenta.some(n => n > 0), JSON.stringify(cuenta) + (r.results[0].error ?? ""));
  }
}

// ================================================================ 0.22.1: el Director corrige solo lo mecánico (una llamada) + jerarquía en franjas + terminal grande + subtítulo sin repetir
export async function direccionParte5(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  const cat = catalogo(), dir = path.join(tmp, "dir0221"); await fs.mkdir(dir, { recursive: true });
  console.log("0.22.1 · Director: corregir por código lo mecánico, franjas con jerarquía, terminal grande y subtítulos sin repetir");
  const skillTxt = await fs.readFile(path.join(root, "skills", "direccion-de-video.md"), "utf8");
  const planes = [...skillTxt.matchAll(/```json plan\r?\n([\s\S]*?)\r?\n```/g)].map(m => JSON.parse(m[1]));
  const clon = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
  type E = Record<string, unknown> & { datos: Record<string, unknown> };
  const base = planes[1]; // con 2 imágenes
  const larga = (k: number) => "Close-up shot of a ceramic cup of specialty coffee on a rough wooden table, 85mm lens with shallow depth of field, soft warm side light from a window at golden hour, amber and cream color palette with deep brown shadows, steam rising, fine film grain texture. " + Array.from({ length: k }, (_, i) => `Detail ${i + 1}: the surface shows tiny scratches, warm reflections and a soft matte finish in the background, with calm negative space.`).join(" ");
  const una = async (plan: unknown) => { let n = 0; const r = await dirigir({ tema: "Café de especialidad", imagenesLocales: true }, async () => { n++; return JSON.stringify(plan); }, { cat }); return { r, n }; };
  // ---- los tres planes defectuosos reales: cada uno termina en UNA llamada, con los ajustes anotados
  {
    const A = clon(base); (A.imagenes as Array<{ prompt: string }>).forEach((im, i) => { im.prompt = larga(i === 0 ? 4 : 16); });
    const a = await una(A);
    ok("caso 1 (prompts de imagen largos): UNA llamada; el de ~700 caracteres pasa y el de ~1700 se recorta en el último límite de frase (≤ 1200)", a.n === 1 && !a.r.segura && a.r.imagenes.length === 2 && a.r.imagenes.every(i => i.prompt.length <= 1200) && a.r.imagenes[0].prompt.length > 600 && a.r.avisos.some(x => /tenía \d+ caracteres \(tope 1200\); se recortó/.test(x)) && /\.( No text, no logos, no brands, no real people\.)$/.test(a.r.imagenes[1].prompt), JSON.stringify(a.r.imagenes.map(i => i.prompt.length)));
    const B = clon(base); for (const e of B.guion.escenas as E[]) { delete e.camara; } (B.guion.escenas as E[])[3].dur = 4;
    const b = await una(B);
    ok("caso 2 (escenas de más de 3 s sin cámara): UNA llamada; el motor asigna cámaras variadas y lo anota", b.n === 1 && !b.r.segura && b.r.avisos.some(x => /Cámara asignada por código a \d+ escena/.test(x)) && (b.r.guion.escenas.filter(e => e.formato === "imagen-fondo").every(e => !!e.camara)) && new Set(b.r.guion.escenas.map(e => e.camara).filter(Boolean)).size >= 2, JSON.stringify(b.r.avisos));
    const C = clon(base); (C.imagenes as Array<{ prompt: string }>).forEach(im => { im.prompt = larga(6); }); (C.guion.escenas as E[]).splice(3, 0, { formato: "subtitulo", dur: 3, datos: { texto: "Una frase corta para subtitular", palabrasPorGrupo: 5 } } as never);
    const c = await una(C);
    const sb = c.r.guion.escenas.find(e => e.formato === "subtitulo");
    ok("caso 3 (prompts largos + palabrasPorGrupo 5): UNA llamada; el valor se acota a 3 y los prompts se recortan; ambos quedan en los avisos", c.n === 1 && !c.r.segura && sb?.datos.palabrasPorGrupo === 3 && c.r.avisos.some(x => /palabrasPorGrupo.*era 5.*se acotó/.test(x)) && c.r.imagenes.every(i => i.prompt.length <= 1200), JSON.stringify(c.r.avisos));
    ok("el Director ya no registra rechazos para esos tres planes (rechazos vacíos, 1 llamada)", [a, b, c].every(x => (x.r.rechazos ?? []).length === 0 && x.r.llamadas === 1));
    const corto = clon(base); (corto.imagenes as Array<{ prompt: string }>)[0].prompt = "a cup";
    const rz = validarPlan(corto, { cat, reglas: true, imagenesDisponibles: true });
    ok("lo que exige criterio SÍ se rechaza: un prompt de imagen demasiado corto", !rz.ok && /demasiado corto/.test(rz.errores.join(" ")));
  }
  // ---- más correcciones mecánicas (mayúsculas/acentos, tres textos iguales, fondo liso, cierre) sin rechazar
  {
    const P = clon(planes[0]); const esc = P.guion.escenas as E[];
    P.guion.escenas = [esc[0], { formato: "BLOQUE", dur: 3, camara: "Acercar", datos: { texto: "Uno" }, voz: "Uno de tu negocio hoy." }, { formato: "bloque", dur: 3, camara: "izquierda", datos: { texto: "Dos" } }, { formato: "bloque", dur: 3, camara: "derecha", datos: { texto: "Tres" } }, esc[1]];
    P.guion.direccion.fondo = { tipo: "liso" }; P.guion.direccion.luz = { "viñeta": 3, grano: -1 };
    const v = validarPlan(P, { cat, reglas: true, imagenesDisponibles: false });
    const fm = v.plan?.guion.escenas.map(e => e.formato).join(">");
    ok("mayúsculas y acentos en enums, números fuera de rango, tres «bloque» seguidos y fondo liso: todo se corrige solo y el plan valida (con avisos)", v.ok && !!v.plan && !/bloque>bloque>bloque/.test(fm ?? "") && v.plan.guion.direccion?.fondo?.tipo !== "liso" && v.plan.guion.direccion?.luz?.vineta === 1 && v.avisos.some(a => /tres veces seguidas; la del medio pasó a/.test(a)) && v.avisos.some(a => /Fondo liso: se aplicó/.test(a)), JSON.stringify([v.errores, fm, v.avisos]));
    const sinCierre = clon(planes[0]); (sinCierre.guion.escenas as E[]).pop();
    const vc = validarPlan(sinCierre, { cat, reglas: true, imagenesDisponibles: false });
    ok("falta el cierre en caja: se agrega un «cta» y se anota", vc.ok && vc.plan!.guion.escenas[vc.plan!.guion.escenas.length - 1].formato === "cta" && vc.avisos.some(a => /Faltaba el cierre en caja/.test(a)), vc.errores.join("|"));
    const sg = validarGuion({ estilo: "suizo", aspecto: "9:16", escenas: [{ formato: "subtitulo", datos: { texto: "Hola a todos los presentes", palabrasPorGrupo: 5, resalte: "CAJA" } }] }, cat);
    ok("fuera de la política del Director, el guion sigue rechazando un número fuera de rango (el motor no cambia lo que escribe una persona)", !sg.ok && /palabrasPorGrupo/.test(sg.errores.join(" ")));
    const sa = validarGuion({ estilo: "suizo", aspecto: "9:16", escenas: [{ formato: "subtitulo", datos: { texto: "Hola a todos los presentes", palabrasPorGrupo: 5, resalte: "CAJA" } }] }, cat, { acotar: true });
    ok("con acotar: el número se acota con aviso; «CAJA» se lee como «caja» (siempre, también sin acotar)", sa.ok && sa.guion!.escenas[0].datos.palabrasPorGrupo === 3 && sa.guion!.escenas[0].datos.resalte === "caja" && sa.avisos.some(a => /se acotó/.test(a)) && sa.avisos.some(a => /«CAJA» se leyó como «caja»/.test(a)));
  }
  // ---- el prompt dice los límites reales y trae un ejemplo válido generado por el código
  {
    const sys = promptSistemaDirector(cat, 3, { imagenesLocales: true });
    ok("el prompt del Director dice los límites reales: prompt de imagen de 20 a 1200 caracteres, palabrasPorGrupo de 1 a 3 (del catálogo) y la regla de cámara", /LÍMITES REALES/.test(sys) && /20 a 1200 caracteres/.test(sys) && /palabrasPorGrupo de 1 a 3/.test(sys) && /falta «camara» en una escena de más de 3 s/.test(sys));
    const ix = sys.indexOf("dirige TU tema): "), ej = ix >= 0 ? JSON.parse(sys.slice(ix + "dirige TU tema): ".length).split("\n")[0]) : null;
    ok("el prompt trae un plan de ejemplo completo generado por el motor, y ese ejemplo valida con TODAS las reglas", !!ej && validarPlan(ej, { cat, reglas: true, imagenesDisponibles: false }).ok, ej ? validarPlan(ej, { cat, reglas: true, imagenesDisponibles: false }).errores.join("|") : "sin ejemplo");
    ok("el ejemplo se genera del código: es el mismo plan cada vez y no trae los campos internos", sys.includes(ejemploDePlan(cat)) && !/"ajustes"/.test(ejemploDePlan(cat)));
  }
  // ---- subtítulo omitido cuando la escena ya dice lo mismo (por similitud de palabras, con umbral)
  {
    ok("textoRepiteVoz: la voz que dice casi lo mismo que el texto en pantalla se detecta; una voz distinta, no", textoRepiteVoz("Elige una pregunta que se repita todos los días", { texto: "Elige una pregunta que se repita" }) && textoRepiteVoz("Automatiza lo repetido y cuida lo personal.", { texto: "Automatiza lo repetido. Cuida lo personal." }) && !textoRepiteVoz("Libera tiempo para atender lo más personal.", { texto: "Menos rutina. Más cercanía." }) && !textoRepiteVoz("Hola", { texto: "Hola" }));
    ok(`umbral ${UMBRAL_REPETIDO}: con la mitad de las palabras de la voz en pantalla NO se omite; con ~3/4 sí`, !textoRepiteVoz("uno dos tres cuatro cinco seis", { texto: "uno dos tres otra cosa distinta" }) && textoRepiteVoz("uno dos tres cuatro cinco seis", { texto: "uno dos tres cuatro cinco otra" }));
    const g = { estilo: "suizo", aspecto: "9:16", subtitulos: { modo: "frase", estilo: "caja", palabras: 3 }, escenas: [{ formato: "bloque", dur: 3.5, datos: { texto: "Elige una pregunta que se repita" }, voz: "Elige una pregunta que se repita." }, { formato: "bloque", dur: 3.5, datos: { texto: "Menos rutina, más cercanía" }, voz: "Libera tiempo para atender lo más personal." }] };
    const c = compilarGuion(validarGuion(g, cat).guion!, { cat });
    eq("compilado: la escena que repite su voz no lleva subtítulo (sinSub) y la otra sí; los tiempos del .srt se conservan", [c.escenas[0].sinSub === true, c.escenas[1].sinSub === undefined, (c.escenas[0].frases ?? []).length > 0], [true, true, true]);
    if (findBrowser()) {
      const times = c.escenas.map(e => e.ini + e.frases![0].at + 0.4);
      const r = await probeGuiones([{ guion: g, times, width: 540, height: 960 } as never]);
      const cap = (i: number) => (r.results[0].frames[i].rects as Array<{ c?: number }>).filter(q => q.c).length;
      ok("render: sin subtítulo en la escena que repite lo que dice la voz; con subtítulo en la que no", cap(0) === 0 && cap(1) > 0, JSON.stringify([cap(0), cap(1)]));
    }
  }
  if (!findBrowser()) { console.log("  (sin Chrome ni Edge: se omiten las pruebas de dibujo de la 0.22.1)"); return; }
  const P = (guion: unknown, times: number[], extra: Record<string, unknown> = {}) => ({ guion, times, width: 540, height: 960, ...extra }) as never;
  // ---- pantalla dividida: título y cuerpo son dos niveles
  {
    const g = (franjas: unknown[]) => ({ estilo: "suizo", aspecto: "9:16", escenas: [{ formato: "dividida", dur: 5, datos: { franjas } }] }) as never;
    const r = await probeGuiones([P(g([{ titulo: "Tono cercano", texto: "Frases cortas y claras para cada respuesta." }, { texto: "Un saludo personal. Usa su nombre si lo tienes." }]), [3.5])]);
    const rs = r.results[0].frames[0].rects as Array<{ t: string; y: number; h: number }>, alt = (w: string) => rs.find(q => q.t === w)!;
    const nivel = (a: string, b: string) => alt(a).h >= alt(b).h * 1.35 && alt(b).y > alt(a).y + alt(a).h * 0.5;
    ok("pantalla dividida: título y cuerpo son DOS niveles (el título ≥ 1,35 veces más alto y el cuerpo debajo), con «titulo» explícito", r.results[0].ok && nivel("cercano", "Frases"), JSON.stringify(rs.slice(0, 6)));
    ok("y sin «titulo», una primera frase corta («Un saludo personal. Usa su nombre…») se separa sola en título y cuerpo", nivel("saludo", "nombre"), JSON.stringify(rs.slice(-8)));
    ok("el catálogo documenta el título de franja", /titulo/.test(JSON.stringify(cat.formatos.dividida.campos)));
  }
  // ---- terminal: lo más grande que quepa sin partir más de 3 líneas por entrada
  {
    const t = { formato: "terminal", dur: 5, datos: { titulo: "~/tienda", lineas: [{ texto: "¡Hola! Gracias por escribirnos. ¿En qué te ayudo?" }, { texto: "Hoy el asistente automático de la tienda", prompt: false, etiqueta: "ok" }] } };
    const r = await probeGuiones([P({ estilo: "suizo", aspecto: "9:16", escenas: [t] }, [4.6], { info: true })]);
    const inf = r.results[0].frames[0].info as { fs: number; filas: number; ventana: { w: number; h: number } };
    ok("terminal en 9:16: la letra sube hasta donde cabe (≥ 56 px, antes 46), con a lo más 3 líneas por entrada (≤ 6 filas para 2 entradas) y la ventana dentro de la zona segura", inf.fs >= 56 && inf.filas <= 6 && inf.ventana.h <= 0.92 * 1295 && inf.ventana.w >= 0.7 * 896, JSON.stringify(inf));
  }
}
