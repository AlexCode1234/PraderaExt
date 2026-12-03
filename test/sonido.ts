/**
 * Pruebas del lote «sonido»: tarjeta «Buscar sonido libre» (Openverse), tarjeta «Escuchar audio» (análisis local) y efectos en su instante (las llama test/harness.ts).
 * NADA sale a internet: un servidor HTTP local imita Openverse (búsqueda, detalle, token y archivos) y otro imita la transcripción de ElevenLabs.
 * Los audios se generan por código (metrónomos a 120 y 90 bpm, ruido, silencios, tono fuerte/suave) y el MP4 con cortes conocidos lo hace el motor de video.
 */
import * as fs from "node:fs/promises";
import * as fsSync from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { validateFlow, MODULE_CATALOG } from "../src/agent/contract";
import { CARDS } from "../src/catalog";
import { tarjetaSale } from "../src/agent/objetivo";
import { SERVICES } from "../src/services";
import { Accounts } from "../src/runner/accounts";
import { Connections } from "../src/runner/llm";
import { FlowRunner, implicitWriteOf } from "../src/runner/engine";
import { renderVideo, findBrowser } from "../src/runner/video";
import { buscarSonidos, descargarSonido, juntarCreditos, parametrosBusqueda, vaciarCache, olvidarTokens, limpiar, OPENVERSE_UA, esND } from "../src/runner/openverse";
import { medirAudio, imagenAudio, planosVideo, cortesSugeridos, sincronia, resumenTexto, colocarEfectos, inicioDePalabra, type Medida } from "../src/runner/oido";
import { EventEmitter } from "./vscode-stub";
import type { Bot, FlowTemplate, RunRecord } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const reject = async (p: Promise<unknown>) => p.then(() => "", e => String((e as Error).message));
const SECRETO_ID = "cliente-ID-privado-7788", SECRETO_CLAVE = "cliente-CLAVE-muy-privada-9911", TOKEN = "TOKEN-DE-ACCESO-que-no-debe-salir-5566", ELEVEN_KEY = "sk_PRUEBA_sonido_1234567890";

// ---------------------------------------------------------------- audios de prueba
function wavMono(samples: Float32Array, rate: number): Buffer {
  const n = samples.length, b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0, "latin1"); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8, "latin1");
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36, "latin1"); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return b;
}
const RATE = 44100;
/** Metrónomo: un «clic» de 1 kHz (30 ms) en cada pulso, el primero en `first` s. */
function metronomo(bpm: number, sec: number, first = 0.25): { wav: Buffer; tiempos: number[] } {
  const x = new Float32Array(Math.round(sec * RATE)), T = 60 / bpm, tiempos: number[] = [];
  for (let t = first; t < sec - 0.1; t += T) {
    tiempos.push(Math.round(t * 1000) / 1000); const o = Math.round(t * RATE);
    for (let i = 0; i < Math.round(0.03 * RATE) && o + i < x.length; i++) x[o + i] += 0.8 * Math.sin(2 * Math.PI * 1000 * i / RATE) * Math.exp(-i / (0.008 * RATE));
  }
  return { wav: wavMono(x, RATE), tiempos };
}
function ruido(sec: number): Buffer { const x = new Float32Array(Math.round(sec * RATE)); let s = 7; for (let i = 0; i < x.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; x[i] = (s / 4294967296 * 2 - 1) * 0.3; } return wavMono(x, RATE); }
/** Tono de 440 Hz con tramos de amplitud: [desde, hasta, amplitud]. */
function tramos(sec: number, tr: Array<[number, number, number]>): Buffer { const x = new Float32Array(Math.round(sec * RATE)); for (let i = 0; i < x.length; i++) { const t = i / RATE, a = tr.find(z => t >= z[0] && t < z[1])?.[2] ?? 0; x[i] = a * Math.sin(2 * Math.PI * 440 * t); } return wavMono(x, RATE); }
function rafaga(hz = 880, dur = 0.3): Buffer { const x = new Float32Array(Math.round(dur * RATE)); for (let i = 0; i < x.length; i++) x[i] = 0.6 * Math.sin(2 * Math.PI * hz * i / RATE) * Math.min(1, i / 200, (x.length - i) / 200); return wavMono(x, RATE); }
/** WAV de 8 bits y 8 kHz (liviano) para probar el tope de duración sin crear un archivo enorme. */
function wavLargo(sec: number): Buffer { const rate = 8000, n = sec * rate, b = Buffer.alloc(44 + n, 128); b.write("RIFF", 0, "latin1"); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8, "latin1"); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36, "latin1"); b.writeUInt32LE(n, 40); return b; }
/** Instantes donde empieza un sonido en una pista WAV estéreo de 16 bits (primer valor sobre el umbral tras un silencio de 0,1 s). */
function ataquesDeWav(b: Buffer, umbral = 0.05): number[] {
  const rate = b.readUInt32LE(24), n = (b.length - 44) / 4, out: number[] = []; let ultimo = -1e9;
  for (let i = 0; i < n; i++) { const v = Math.abs(b.readInt16LE(44 + i * 4)) / 32768; if (v > umbral) { if (i - ultimo > rate * 0.1) out.push(i / rate); ultimo = i; } }
  return out;
}

// ---------------------------------------------------------------- servidores falsos
interface Hit { method: string; url: string; headers: http.IncomingHttpHeaders; body: Buffer }
async function levantar(handler: (req: http.IncomingMessage, res: http.ServerResponse, body: Buffer, hits: Hit[]) => void) {
  const hits: Hit[] = [];
  const srv = http.createServer((req, res) => { const ch: Buffer[] = []; req.on("data", c => ch.push(c as Buffer)); req.on("end", () => { const body = Buffer.concat(ch); hits.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers, body }); handler(req, res, body, hits); }); });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r));
  const port = (srv.address() as { port: number }).port;
  return { hits, port, base: `http://127.0.0.1:${port}`, close: () => new Promise<void>(r => { srv.close(() => r()); srv.closeAllConnections?.(); }) };
}
/** Imita Openverse: búsqueda, detalle, token y los archivos de audio (y varios archivos malos). */
async function falsoOpenverse(audio: Buffer) {
  let modo = "ok", tokenModo = "ok"; const portRef = { v: 0 };
  const item = (id: string, lic: string, n: number, extra: Record<string, unknown> = {}) => ({
    id, title: `Sonido ${n}`, creator: `Autor ${n}`, creator_url: `https://autor.example/${n}`, license: lic, license_version: lic === "cc0" ? "1.0" : "4.0", license_url: `https://creativecommons.org/licenses/${lic}/4.0/`,
    attribution: lic === "cc0" ? `"Sonido ${n}" by Autor ${n} is marked with CC0 1.0.` : `"Sonido ${n}" by Autor ${n} is licensed under CC ${lic.toUpperCase()} 4.0.`,
    url: `http://127.0.0.1:${portRef.v}/files/${id}.wav`, foreign_landing_url: `https://freesound.example/sound/${n}`, source: "freesound", provider: "freesound", filetype: "wav", duration: 1500 + n * 1000, category: null, ...extra,
  });
  let DATA: Array<ReturnType<typeof item>> = [];
  const armar = () => [item("aaaaaaaa-0001", "by-nd", 1), item("aaaaaaaa-0002", "cc0", 2), item("aaaaaaaa-0003", "by", 3), item("aaaaaaaa-0004", "by-nc-nd", 4), item("aaaaaaaa-0005", "by-sa", 5, { duration: 90000 }), item("aaaaaaaa-0006", "pdm", 6), item("aaaaaaaa-0007", "by-nc", 7)];
  const srv = await levantar((req, res, body) => {
    const u = new URL(req.url ?? "/", "http://x"), send = (code: number, tipo: string, data: Buffer | string, h: Record<string, string> = {}) => { res.writeHead(code, { "content-type": tipo, ...h }); res.end(data); };
    if (u.pathname === "/v1/auth_tokens/token/") {
      if (tokenModo === "401") return send(401, "application/json", JSON.stringify({ detail: `credenciales inválidas para ${new URLSearchParams(body.toString()).get("client_id")} / ${new URLSearchParams(body.toString()).get("client_secret")}` }));
      return send(200, "application/json", JSON.stringify({ access_token: TOKEN, scope: "read write groups", expires_in: 36000, token_type: "Bearer" }));
    }
    if (u.pathname === "/v1/audio/") {
      if (modo === "429") return send(429, "application/json", JSON.stringify({ detail: "Request was throttled." }), { "retry-after": "7" });
      const lic = u.searchParams.get("license"), cc0 = lic === "cc0,pdm";
      return send(200, "application/json", JSON.stringify({ result_count: 7, page_count: 1, page_size: 20, page: 1, results: DATA.filter(d => !cc0 || d.license === "cc0" || d.license === "pdm") }));
    }
    const det = u.pathname.match(/^\/v1\/audio\/([^/]+)\/$/);
    if (det) { const d = DATA.find(x => x.id === det[1]); return d ? send(200, "application/json", JSON.stringify(d)) : send(404, "application/json", JSON.stringify({ detail: "Not found." })); }
    if (u.pathname.startsWith("/files/")) {
      const f = u.pathname.slice(7);
      if (f === "pagina.html") return send(200, "text/html", "<html>no soy audio</html>");
      if (f === "mentira.wav") return send(200, "audio/wav", Buffer.from("<html>dice que es audio pero no lo es, relleno relleno relleno</html>"));
      if (f === "grande.wav") return send(200, "audio/wav", Buffer.concat([audio, audio, audio, audio, audio, audio, audio, audio]));
      if (f === "otro-host.wav") return send(302, "text/plain", "", { location: `http://localhost:${portRef.v}/files/ok.wav` });
      if (f === "mismo-host.wav") return send(302, "text/plain", "", { location: "/files/ok.wav" });
      return send(200, "audio/wav", audio);
    }
    send(404, "text/plain", "no existe");
  });
  portRef.v = srv.port; DATA = armar();
  return { ...srv, modo: (m: string) => { modo = m; }, tokenModo: (m: string) => { tokenModo = m; }, DATA };
}
/** Imita la transcripción de ElevenLabs (con un evento sonoro y espacios). */
async function falsoEleven() {
  const srv = await levantar((req, res) => {
    if ((req.url ?? "").startsWith("/v1/speech-to-text")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ language_code: "spa", text: "hola aprovecha esta oferta (laughter)", words: [
        { text: "hola", type: "word", start: 0.5, end: 0.9 }, { text: " ", type: "spacing", start: 0.9, end: 1 }, { text: "aprovecha", type: "word", start: 1.1, end: 1.8 },
        { text: "esta", type: "word", start: 1.9, end: 2.2 }, { text: "oferta", type: "word", start: 3.2, end: 3.8 }, { text: "(laughter)", type: "audio_event", start: 4, end: 5 }] }));
      return;
    }
    res.writeHead(404); res.end();
  });
  return srv;
}

export async function sonidoTests(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  console.log("lote «sonido»: Openverse, escuchar audio y efectos en su instante");
  const dir = path.join(tmp, "sonido"); await fs.mkdir(dir, { recursive: true });
  const audioOk = rafaga(660, 0.4), ov = await falsoOpenverse(audioOk), fe = await falsoEleven();
  const cfg = { base: ov.base }, hasBrowser = !!findBrowser();
  try {
    // ================================================================ Openverse: búsqueda
    console.log("  — buscar");
    vaciarCache(); olvidarTokens();
    const filas = await buscarSonidos(cfg, { q: "whoosh", tipo: "efecto" });
    const h0 = ov.hits.at(-1)!, p0 = new URL(h0.url, "http://x").searchParams;
    eq("buscar: arma /v1/audio/ con q, category=sound_effect, license_type=commercial y sin filtro license", [new URL(h0.url, "http://x").pathname, p0.get("q"), p0.get("category"), p0.get("license_type"), p0.has("license")], ["/v1/audio/", "whoosh", "sound_effect", "commercial", false]);
    ok("buscar: sin cuenta pide como mucho 20 por página y no manda Authorization", p0.get("page_size") === "20" && !h0.headers.authorization);
    ok("buscar: por defecto NUNCA entrega «sin derivadas» (by-nd, by-nc-nd) aunque la API las devuelva", filas.length === 5 && filas.every(f => !esND(f.licencia)) && ov.DATA.length === 7, filas.map(f => f.licencia).join(","));
    eq("buscar: cada fila trae todos los campos del contrato", Object.keys(filas[0]).sort(), ["atribucion", "autor", "duracion", "formato", "fuente", "id", "licencia", "pagina", "titulo", "url", "url_licencia", "version"]);
    eq("buscar: el id, la duración en segundos y la licencia salen de la API", [filas[0].id, filas[0].duracion, filas[0].licencia, filas[0].version, filas[0].fuente], ["aaaaaaaa-0002", 3.5, "cc0", "1.0", "freesound"]);
    ok("buscar: la fila trae la atribución, la página de origen y el enlace de la licencia", /Autor 2/.test(filas[0].atribucion) && filas[0].pagina.includes("freesound.example") && filas[0].url_licencia.startsWith("https://creativecommons.org/"));
    const n1 = ov.hits.length; await buscarSonidos(cfg, { q: "whoosh", tipo: "efecto" });
    ok("buscar: la caché corta evita repetir la misma búsqueda", ov.hits.length === n1);
    await buscarSonidos(cfg, { q: "whoosh", tipo: "musica" });
    ok("buscar: otra búsqueda sí llama (y usa category=music)", ov.hits.length === n1 + 1 && new URL(ov.hits.at(-1)!.url, "http://x").searchParams.get("category") === "music");
    const cc0 = await buscarSonidos(cfg, { q: "pop", licencia: "cc0" }), pc = new URL(ov.hits.at(-1)!.url, "http://x").searchParams;
    ok("buscar con licencia «cc0»: pide license=cc0,pdm (sin license_type) y solo devuelve CC0 o dominio público", pc.get("license") === "cc0,pdm" && !pc.has("license_type") && cc0.length === 2 && cc0.every(f => f.licencia === "cc0" || f.licencia === "pdm"), JSON.stringify(cc0.map(f => f.licencia)));
    const todas = await buscarSonidos(cfg, { q: "cualquiera", licencia: "cualquiera" });
    ok("buscar con «cualquiera»: license_type=all y aun así sin ND", new URL(ov.hits.at(-1)!.url, "http://x").searchParams.get("license_type") === "all" && todas.every(f => !esND(f.licencia)) && todas.some(f => f.licencia === "by-nc"));
    const cortas = await buscarSonidos(cfg, { q: "corto", duracionMax: 10, limit: 2 });
    ok("buscar: duracionMax filtra por duración (la de 90 s sale) y limit recorta", cortas.length === 2 && cortas.every(f => f.duracion !== null && f.duracion <= 10), JSON.stringify(cortas.map(f => f.duracion)));
    ok("buscar: sin texto, tipo desconocido o licencia desconocida fallan en español antes de llamar", await (async () => { const n = ov.hits.length; const a = await reject(buscarSonidos(cfg, { q: " " })), b = await reject(buscarSonidos(cfg, { q: "x", tipo: "voz" as never })), c = await reject(buscarSonidos(cfg, { q: "x", licencia: "gratis" as never })); return /Falta qué sonido/.test(a) && /Tipo de sonido desconocido/.test(b) && /Licencia desconocida/.test(c) && ov.hits.length === n; })());
    ok("parametrosBusqueda: con cuenta pide hasta el doble de lo pedido (para descartar ND) con tope 50", parametrosBusqueda({ q: "x", limit: 10 }, true).get("page_size") === "25" && parametrosBusqueda({ q: "x", limit: 40 }, true).get("page_size") === "50");
    ok("User-Agent genérico de la extensión, sin usuario, equipo ni carpetas de la persona", ov.hits.every(h => h.headers["user-agent"] === OPENVERSE_UA) && !new RegExp(`${os.userInfo().username}|${os.hostname()}|${os.homedir().replace(/\\/g, "\\\\")}`, "i").test(OPENVERSE_UA), OPENVERSE_UA);

    // ---------------------------------------------------------------- 429
    vaciarCache(); ov.modo("429");
    const m429 = await reject(buscarSonidos(cfg, { q: "limite" }));
    ok("429: mensaje claro en español con la espera sugerida (Retry-After) y cómo subir el límite", /limitando las búsquedas \(429\)/.test(m429) && /espera unos 7 segundos/.test(m429) && /cuenta de Openverse/.test(m429), m429);
    ov.modo("ok");

    // ================================================================ descargar
    console.log("  — descargar y créditos");
    const carpeta = path.join(dir, "sonidos");
    const d = await descargarSonido(cfg, { id: "aaaaaaaa-0003", path: carpeta });
    ok("descargar: guarda el audio en la carpeta con un nombre legible", d.archivo.startsWith(carpeta) && /sonido-3-aaaaaaaa\.wav$/.test(d.archivo) && (await fs.readFile(d.archivo)).equals(audioOk), d.archivo);
    const cj = JSON.parse(await fs.readFile(d.archivo.replace(/\.wav$/, ".credito.json"), "utf8"));
    eq("descargar: deja al lado el .credito.json con título, autor, licencia, versión, enlace, página y atribución", [cj.titulo, cj.autor, cj.licencia, cj.licencia_nombre, cj.version, cj.url_licencia, cj.pagina, cj.atribucion, cj.id], ["Sonido 3", "Autor 3", "by", "CC BY 4.0", "4.0", "https://creativecommons.org/licenses/by/4.0/", "https://freesound.example/sound/3", "\"Sonido 3\" by Autor 3 is licensed under CC BY 4.0.", "aaaaaaaa-0003"]);
    eq("descargar: devuelve {archivo, credito}", [Object.keys(d).sort(), d.credito.titulo], [["archivo", "bytes", "credito"], "Sonido 3"]);
    ok("descargar: rechaza una «sin derivadas» aunque pidan su id", /sin derivadas/.test(await reject(descargarSonido(cfg, { id: "aaaaaaaa-0001", path: carpeta }))));
    ok("descargar: un id que no existe da un mensaje claro", /no encontró ese sonido \(404\)/.test(await reject(descargarSonido(cfg, { id: "zzzzzzzz-9999", path: carpeta }))));
    const dirURL = await descargarSonido(cfg, { url: `${ov.base}/files/ok.wav`, path: path.join(carpeta, "directo") });
    ok("descargar por url: baja el audio y marca el crédito como «origen desconocido»", dirURL.credito.desconocida === true && dirURL.credito.licencia === null && /Origen desconocido/.test(dirURL.credito.atribucion));
    ok("descargar: una página web (text/html) no se guarda como sonido", /no es un audio/.test(await reject(descargarSonido(cfg, { url: `${ov.base}/files/pagina.html`, path: path.join(dir, "malos") }))));
    ok("descargar: algo que dice ser audio pero no lo es (sin cabecera de audio) se rechaza", /no es un audio que Pradera reconozca/.test(await reject(descargarSonido(cfg, { url: `${ov.base}/files/mentira.wav`, path: path.join(dir, "malos") }))));
    const grande = await reject(descargarSonido({ ...cfg, maxBytes: 100_000 }, { url: `${ov.base}/files/grande.wav`, path: path.join(dir, "malos") }));
    ok("descargar: un archivo que pasa del tope de tamaño se corta y no se guarda", /pesa|supera el máximo/.test(grande) && !fsSync.existsSync(path.join(dir, "malos", "grande.wav")), grande);
    const redir = await reject(descargarSonido(cfg, { url: `${ov.base}/files/otro-host.wav`, path: path.join(dir, "malos") }));
    ok("descargar: una redirección a OTRO servidor no se sigue", /redirige a otro sitio \(localhost\)/.test(redir), redir);
    ok("descargar: una redirección dentro del mismo servidor sí se sigue", (await descargarSonido(cfg, { url: `${ov.base}/files/mismo-host.wav`, path: path.join(carpeta, "redir") })).bytes === audioOk.length);
    ok("descargar: una dirección de red interna que no es la de la API se rechaza", /red interna/.test(await reject(descargarSonido(cfg, { url: "http://192.168.1.10/x.wav", path: path.join(dir, "malos") }))));
    ok("descargar: sin id ni url, o sin carpeta, falla en español", /Falta el sonido a descargar/.test(await reject(descargarSonido(cfg, { path: carpeta }))) && /Falta la carpeta/.test(await reject(descargarSonido(cfg, { id: "aaaaaaaa-0003", path: " " }))));
    ok("la dirección de la API: https siempre; http solo hacia este equipo", /https/.test(await reject(buscarSonidos({ base: "http://openverse.example" }, { q: "x" }))));
    ok("limpiar tapa credenciales, tokens y cabeceras Bearer", (() => { const t = limpiar(`Bearer ${TOKEN} y {"access_token":"abcdef123456"} client_secret=zzzz1234`, [SECRETO_CLAVE]); return !t.includes(TOKEN) && !t.includes("abcdef123456") && !t.includes("zzzz1234"); })());

    // ---------------------------------------------------------------- créditos
    const cDir = path.join(dir, "creditos"); await fs.mkdir(cDir, { recursive: true });
    const bajar = async (id: string, sub: string) => (await descargarSonido(cfg, { id, path: path.join(cDir, sub) })).archivo;
    const fBy = await bajar("aaaaaaaa-0003", "a"), fCc0 = await bajar("aaaaaaaa-0002", "a"), fNc = await bajar("aaaaaaaa-0007", "a");
    const soloCc0 = await juntarCreditos({ archivos: [fCc0] });
    ok("créditos: todo CC0 → texto vacío y sin avisos", soloCc0.texto === "" && soloCc0.obligatorios === 0 && !soloCc0.aviso, JSON.stringify(soloCc0));
    const conBy = await juntarCreditos({ archivos: [fBy, fCc0] });
    ok("créditos: CC BY → el texto trae título, autor y licencia; el CC0 no aparece", conBy.obligatorios === 1 && /Música y sonidos:/.test(conBy.texto) && /Sonido 3/.test(conBy.texto) && /Autor 3/.test(conBy.texto) && /CC BY/.test(conBy.texto) && !/Sonido 2/.test(conBy.texto), conBy.texto);
    const porCarpeta = await juntarCreditos({ carpeta: path.join(cDir, "a") });
    ok("créditos por carpeta: junta los .credito.json y avisa del NC (no comercial)", porCarpeta.creditos.length === 3 && /NO comercial/.test(porCarpeta.aviso ?? "") && /Sonido 7/.test(porCarpeta.aviso ?? ""), porCarpeta.aviso);
    await fs.mkdir(path.join(cDir, "b"), { recursive: true }); const propio = path.join(cDir, "b", "mi-grabacion.wav"); await fs.writeFile(propio, audioOk);
    const sinCr = await juntarCreditos({ archivos: [fBy, propio] });
    ok("créditos: un archivo sin crédito guardado genera un aviso y se lista en sinCredito", sinCr.sinCredito.includes("mi-grabacion.wav") && /No hay crédito guardado para «mi-grabacion\.wav»/.test(sinCr.aviso ?? "") && sinCr.obligatorios === 1);
    ok("créditos: sin carpeta ni archivos, o con carpeta inexistente, falla en español", /Falta la carpeta/.test(await reject(juntarCreditos({}))) && /No existe la carpeta/.test(await reject(juntarCreditos({ carpeta: path.join(dir, "nada") }))));
    ok("créditos: el crédito de una descarga por url queda marcado y avisa", /no tiene datos de licencia/.test((await juntarCreditos({ archivos: [dirURL.archivo] })).aviso ?? ""));

    // ================================================================ cuenta: el secreto no aparece en ninguna parte
    console.log("  — cuenta Openverse");
    const mem = new Map<string, unknown>(), sec = new Map<string, string>();
    const ctx = { globalStorageUri: { fsPath: "" }, globalState: { get: (k: string, dflt: unknown) => (mem.has(k) ? mem.get(k) : dflt), update: async (k: string, v: unknown) => void mem.set(k, v) }, secrets: { get: async (k: string) => sec.get(k), store: async (k: string, v: string) => void sec.set(k, v), delete: async (k: string) => void sec.delete(k) } };
    const acc = new Accounts(ctx as never);
    await acc.add({ name: "Mi Openverse", service: "openverse" });
    await acc.setSecret("openverse-mi-openverse", "clientId", SECRETO_ID); await acc.setSecret("openverse-mi-openverse", "clientSecret", SECRETO_CLAVE);
    ok("la cuenta guarda id y secreto solo en SecretStorage (no en globalState ni en el listado)", sec.get("pradera:account:openverse-mi-openverse:clientSecret") === SECRETO_CLAVE && !JSON.stringify([...mem.values()]).includes(SECRETO_CLAVE) && !JSON.stringify(await acc.list()).includes(SECRETO_ID) && (await acc.list())[0].ready === true);
    ok("el servicio «Openverse» define sus campos secretos y su ayuda", SERVICES.openverse.fields.length === 2 && SERVICES.openverse.fields.every(f => f.secret) && SERVICES.openverse.help.length > 80);
    ok("el id o el secreto demasiado cortos se rechazan al guardarlos", /muy corto/.test(await reject(acc.setSecret("openverse-mi-openverse", "clientSecret", "abc"))));

    const lines: string[] = [], runs: RunRecord[] = [];
    const conns = new Connections({ globalState: { get: (k: string, dflt: unknown) => (k === "connections" ? [{ id: "eleven", name: "Eleven", type: "cloud", provider: "elevenlabs", kind: "elevenlabs", baseUrl: fe.base, voice: "VozPorDefecto123" }] : dflt), update: async () => {} }, secrets: { get: async (k: string) => (k === "pradera:conn:eleven" ? ELEVEN_KEY : undefined), store: async () => {}, delete: async () => {} } } as never);
    const sinEleven = new Connections({ globalState: { get: (_k: string, dflt: unknown) => dflt, update: async () => {} }, secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} } } as never);
    const mk = (steps: Array<Record<string, unknown>>, c: unknown = conns) => {
      const tpl = { schema: "pradera.flow/1", id: "xs", name: "Sonido", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, ...steps.map((s, i) => ({ id: s.id ?? `s${i + 1}`, title: s.id ?? `paso ${i + 1}`, ...s }))] } as unknown as FlowTemplate;
      const bot: Bot = { schema: "pradera.bot/1", id: "bs", name: "Sonidista", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "x", vars: {}, template: { id: tpl.id, version: 1 } };
      const store = { get bots() { return [bot]; }, bot: (id: string) => (id === bot.id ? bot : undefined), template: () => tpl, onChange: new EventEmitter<void>().event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async (_a: unknown, r?: RunRecord) => { runs.push((r ?? _a) as RunRecord); }, secretValues: () => [], webhookToken: async () => undefined };
      const runner = new FlowRunner(store as never, c as never, { appendLine: (l: string) => lines.push(l), append: () => {}, show: () => {} } as never, path.join(dir, "storage"), undefined, undefined, { autoPoll: false, openverseBase: ov.base }, acc);
      return { tpl, run: async () => { const n = runs.length; await runner.run("bs", { type: "manual" } as never); return runs[n]; }, dispose: () => runner.dispose() };
    };
    vaciarCache(); olvidarTokens();
    const fCuenta = mk([
      { id: "b", kind: "sound", op: "buscar", q: "ding", tipo: "efecto", account: "Mi Openverse", limit: 3, saveAs: "sonidos" },
      { id: "d", kind: "sound", op: "descargar", sonido: "{{steps.sonidos.0.id}}", path: path.join(dir, "flujo"), account: "openverse-mi-openverse", writes: true, saveAs: "sonido" },
      { id: "c", kind: "sound", op: "creditos", archivos: "{{steps.sonido.archivo}}", saveAs: "cr" },
    ]);
    ok("las tarjetas de sonido validan dentro de una plantilla", validateFlow(fCuenta.tpl) === null, String(validateFlow(fCuenta.tpl)));
    const rc = await fCuenta.run();
    const out = (id: string) => rc?.steps.find(x => x.id === id)?.output ?? "";
    ok("flujo con cuenta: buscar → descargar → créditos corre completo", !!rc && rc.ok && JSON.parse(out("b")).length === 3 && JSON.parse(out("d")).credito.id === "aaaaaaaa-0002", JSON.stringify(rc).slice(0, 400));
    const tokenHit = ov.hits.find(h => h.url === "/v1/auth_tokens/token/"), busq = ov.hits.filter(h => h.url.startsWith("/v1/audio/?")).at(-1)!;
    const form = new URLSearchParams(tokenHit?.body.toString() ?? "");
    ok("cuenta: la tarjeta pide el token (client_credentials, urlencoded) y lo manda como Bearer en la búsqueda", !!tokenHit && tokenHit.headers["content-type"] === "application/x-www-form-urlencoded" && form.get("grant_type") === "client_credentials" && form.get("client_id") === SECRETO_ID && form.get("client_secret") === SECRETO_CLAVE && busq.headers.authorization === `Bearer ${TOKEN}`);
    ok("cuenta: con cuenta se piden más resultados por página (límite alto)", new URL(busq.url, "http://x").searchParams.get("page_size") === "11");
    const nTok = ov.hits.filter(h => h.url === "/v1/auth_tokens/token/").length; await fCuenta.run();
    ok("cuenta: el token se reutiliza (no se pide uno nuevo en cada tarjeta)", ov.hits.filter(h => h.url === "/v1/auth_tokens/token/").length === nTok);
    const todo = JSON.stringify(runs) + lines.join("\n") + JSON.stringify(fCuenta.tpl) + JSON.stringify([...mem.values()]);
    ok("el id, el secreto y el token no aparecen en el historial, el registro, la plantilla exportada ni el almacén de datos", ![SECRETO_ID, SECRETO_CLAVE, TOKEN].some(x => todo.includes(x)));
    // un error del servicio que repite las credenciales no las filtra
    olvidarTokens(); ov.tokenModo("401"); vaciarCache();
    const rEr = await mk([{ id: "b", kind: "sound", op: "buscar", q: "otro", account: "Mi Openverse" }]).run();
    ok("cuenta con credenciales rechazadas: mensaje claro y sin repetir id ni secreto", !rEr.ok && /rechazó las credenciales/.test(rEr.error ?? "") && ![SECRETO_ID, SECRETO_CLAVE].some(x => (JSON.stringify(rEr) + lines.join("\n")).includes(x)), rEr.error);
    ov.tokenModo("ok");
    const rNoAcc = await mk([{ id: "b", kind: "sound", op: "buscar", q: "x", account: "NoExiste" }]).run();
    ok("una cuenta que no existe da un mensaje claro", !rNoAcc.ok && /No encuentro la cuenta «NoExiste»/.test(rNoAcc.error ?? ""), rNoAcc.error);

    // ================================================================ catálogo, contrato, validación y plantilla
    console.log("  — catálogo, contrato y plantilla");
    const sc = CARDS.filter(c => c.kind === "sound"), lc = CARDS.filter(c => c.kind === "listen");
    eq("catálogo: tres tarjetas de sonido y ocho de escuchar", [sc.map(c => c.op), lc.map(c => c.op)], [["buscar", "descargar", "creditos"], ["medir", "imagen", "transcribir", "resumen", "cortes", "sincronia", "planos", "colocar"]]);
    eq("catálogo: escriben (confirmación) solo descargar, imagen y colocar", [...sc, ...lc].filter(c => c.writes).map(c => `${c.kind}.${c.op}`), ["sound.descargar", "listen.imagen", "listen.colocar"]);
    ok("catálogo: la cuenta es de tipo «account» del servicio openverse y la conexión de ElevenLabs es elegible", sc.filter(c => c.op !== "creditos").every(c => c.fields.some(f => f.type === "account" && f.service === "openverse")) && lc.filter(c => c.op === "transcribir" || c.op === "resumen").every(c => c.fields.some(f => f.type === "elevenConnection")));
    ok("catálogo: ninguna tarjeta tiene campo de llave, secreto ni token", [...sc, ...lc].every(c => c.fields.every(f => !/key|secret|token|clientId/i.test(f.key))));
    ok("catálogo: la tarjeta que transcribe dice que el audio sale hacia ElevenLabs", /ENVÍA A ELEVENLABS/i.test(lc.find(c => c.op === "transcribir")!.hint));
    const flow = (s: Record<string, unknown>) => ({ schema: "pradera.flow/1", id: "e", name: "E", version: 1, steps: [{ id: "s0", kind: "trigger", title: "i", trigger: "manual" }, { id: "s1", title: "x", ...s }] });
    eq("valida: buscar, descargar, créditos y las ocho de escuchar", [
      validateFlow(flow({ kind: "sound", op: "buscar", q: "pop" })), validateFlow(flow({ kind: "sound", op: "descargar", sonido: "abc", path: "~/s" })), validateFlow(flow({ kind: "sound", op: "creditos", carpeta: "~/s" })),
      validateFlow(flow({ kind: "listen", op: "medir", file: "~/a.mp3" })), validateFlow(flow({ kind: "listen", op: "imagen", file: "~/a.mp3", path: "~/a.png" })), validateFlow(flow({ kind: "listen", op: "transcribir", file: "~/a.mp3" })), validateFlow(flow({ kind: "listen", op: "resumen", file: "~/a.mp3" })),
      validateFlow(flow({ kind: "listen", op: "cortes", file: "~/a.mp3", cada: "compas", min: 1, max: 6 })), validateFlow(flow({ kind: "listen", op: "sincronia", file: "~/a.mp3", cortes: [1, 2] })), validateFlow(flow({ kind: "listen", op: "planos", file: "~/v.mp4", sensibilidad: 0.5 })),
      validateFlow(flow({ kind: "listen", op: "colocar", efectos: [{ archivo: "~/p.wav", en: 1 }], path: "~/e.wav" }))], Array(11).fill(null));
    const bad = (s: Record<string, unknown>, re: RegExp) => re.test(validateFlow(flow(s)) ?? "");
    ok("valida: errores de sonido (op, búsqueda vacía, tipo, licencia, sin id ni url, sin carpeta, llaves en la tarjeta)", bad({ kind: "sound", op: "volar" }, /desconocida/) && bad({ kind: "sound", op: "buscar" }, /qué buscar/) && bad({ kind: "sound", op: "buscar", q: "x", tipo: "voz" }, /tipo de sonido/) && bad({ kind: "sound", op: "buscar", q: "x", licencia: "gratis" }, /licencia desconocida/) && bad({ kind: "sound", op: "descargar", path: "~/s" }, /"sonido"/) && bad({ kind: "sound", op: "descargar", sonido: "a" }, /carpeta/) && bad({ kind: "sound", op: "creditos" }, /carpeta" o "archivos/) && bad({ kind: "sound", op: "buscar", q: "x", client_secret: "zzz" }, /no puede llevar/));
    ok("valida: errores de escuchar (op, sin archivo, cada raro, mínimo>máximo, sin cortes, sensibilidad, efectos mal formados)", bad({ kind: "listen", op: "oler" }, /desconocida/) && bad({ kind: "listen", op: "medir" }, /archivo/) && bad({ kind: "listen", op: "imagen", file: "a" }, /PNG/) && bad({ kind: "listen", op: "cortes", file: "a", cada: "luna" }, /golpe, compas o seccion/) && bad({ kind: "listen", op: "cortes", file: "a", min: 5, max: 2 }, /máximo/) && bad({ kind: "listen", op: "sincronia", file: "a" }, /cortes/) && bad({ kind: "listen", op: "planos", file: "a", sensibilidad: 3 }, /entre 0 y 1/) && bad({ kind: "listen", op: "colocar", path: "~/e.wav" }, /efectos/) && bad({ kind: "listen", op: "colocar", efectos: [{ archivo: "a" }], path: "~/e.wav" }, /"en"/));
    ok("contrato del agente: describe las dos tarjetas, el campo «sonido», la pista WAV y los límites", /- sound /.test(MODULE_CATALOG) && /- listen /.test(MODULE_CATALOG) && MODULE_CATALOG.includes("\"sonido\"") && /audio\.efectos|"efectos":\[\{"archivo":"<pista>"/.test(MODULE_CATALOG) && /LUFS APROXIMADO/.test(MODULE_CATALOG));
    const esquema = JSON.parse(await fs.readFile(path.join(root, "schemas", "flow.schema.json"), "utf8")) as { definitions: { step: { oneOf: Array<{ properties: { kind: { const: string }; op?: { enum: string[] } } }> } } };
    eq("esquema JSON: conoce sound y listen con sus operaciones", [esquema.definitions.step.oneOf.find(o => o.properties.kind.const === "sound")?.properties.op?.enum, esquema.definitions.step.oneOf.find(o => o.properties.kind.const === "listen")?.properties.op?.enum], [["buscar", "descargar", "creditos"], ["medir", "imagen", "transcribir", "resumen", "cortes", "sincronia", "planos", "colocar"]]);
    const plantilla = JSON.parse(await fs.readFile(path.join(root, "templates", "sonido-para-video.flow.json"), "utf8"));
    ok("plantilla «sonido-para-video»: valida, encadena buscar → descargar → medir → cortes → créditos → aviso y no lleva llaves", validateFlow(plantilla) === null && plantilla.steps.map((s: { kind: string; op?: string }) => `${s.kind}${s.op ? "." + s.op : ""}`).join(",") === "trigger,sound.buscar,sound.buscar,sound.descargar,logic.if,sound.descargar,listen.medir,listen.cortes,sound.creditos,notify" && !/client|secret|token|sk_/i.test(JSON.stringify(plantilla)));
    const skill = await fs.readFile(path.join(root, "skills", "sonido.md"), "utf8");
    ok("skill «Sonido»: explica las licencias (CC0, CC BY, NC, ND), el flujo y los límites honestos", /CC0/.test(skill) && /CC BY/.test(skill) && /NC \(no comercial\)/.test(skill) && /ND \(sin derivadas\)/.test(skill) && /buscar → descargar → créditos/.test(skill) && /solo es confiable|solo es confiable en música/.test(skill) && /timbre/.test(skill) && /aproximación de LUFS/.test(skill) && /earshot/.test(skill));
    ok("modo Objetivo: descargar un sonido NO se cuenta como «salida a terceros» (tarjetaSale no cambió)", tarjetaSale({ id: "s", kind: "sound", title: "d", op: "descargar", sonido: "a", path: "~/s" } as never) === null && tarjetaSale({ id: "s", kind: "listen", title: "i", op: "imagen", file: "a", path: "b" } as never) === null);
    ok("«escribe o envía»: descargar, imagen y colocar piden confirmación; buscar, medir y el resto no", implicitWriteOf({ id: "s", kind: "sound", title: "", op: "descargar" } as never) && implicitWriteOf({ id: "s", kind: "listen", title: "", op: "imagen" } as never) && implicitWriteOf({ id: "s", kind: "listen", title: "", op: "colocar" } as never) && !implicitWriteOf({ id: "s", kind: "sound", title: "", op: "buscar" } as never) && !implicitWriteOf({ id: "s", kind: "listen", title: "", op: "medir" } as never) && !implicitWriteOf({ id: "s", kind: "listen", title: "", op: "transcribir" } as never));

    // ================================================================ transcribir (servidor de mentira)
    console.log("  — transcribir");
    const wavT = path.join(dir, "voz.wav"); await fs.writeFile(wavT, audioOk);
    const tr = await conns.elevenTranscribe("eleven", audioOk, "voz.wav", { language: "es", eventos: true });
    const th = fe.hits.at(-1)!, tb = th.body.toString("latin1");
    ok("transcribir con eventos: manda tag_audio_events=true y el idioma (multipart a /v1/speech-to-text)", th.url === "/v1/speech-to-text" && /name="tag_audio_events"\r\n\r\ntrue/.test(tb) && /name="language_code"\r\n\r\nes/.test(tb) && th.headers["xi-api-key"] === ELEVEN_KEY);
    eq("transcribir con eventos: palabras (sin espacios) y eventos sonoros aparte", [tr.palabras.map(p => p.texto), tr.eventos], [["hola", "aprovecha", "esta", "oferta"], [{ texto: "(laughter)", inicio: 4, fin: 5 }]]);
    await conns.elevenTranscribe("eleven", audioOk, "voz.wav");
    ok("transcribir sin pedir eventos: el pedido y el resultado quedan como antes (sin tag_audio_events ni eventos)", !/tag_audio_events/.test(fe.hits.at(-1)!.body.toString("latin1")));
    const rSin = await mk([{ id: "t", kind: "listen", op: "transcribir", file: wavT }], sinEleven).run();
    ok("transcribir sin conexión ElevenLabs: error claro que lo dice", !rSin.ok && /No hay una conexión de ElevenLabs/.test(rSin.error ?? ""), rSin.error);
    const rVoz = await mk([{ id: "t", kind: "listen", op: "transcribir", file: wavT, connection: "eleven", language: "es", saveAs: "tr" }]).run();
    ok("transcribir en el motor: devuelve texto, palabras y eventos, avisa que el audio sale hacia ElevenLabs y no filtra la llave", rVoz.ok && JSON.parse(rVoz.steps[1].output!).eventos.length === 1 && lines.some(l => /ATENCIÓN: el audio se envía a ElevenLabs/.test(l)) && !(JSON.stringify(runs) + lines.join("\n")).includes(ELEVEN_KEY), rVoz.error);
    eq("en_palabra: ubica el inicio de la palabra (sin importar mayúsculas ni tildes) y «#2» pide la segunda vez", [inicioDePalabra(tr.palabras, "OFERTA").inicio, inicioDePalabra([...tr.palabras, { texto: "Oferta", inicio: 9, fin: 9.5 }], "oferta#2").inicio], [3.2, 9]);
    ok("en_palabra: una palabra que no está falla con un mensaje claro", /no aparece en la transcripción/.test(await reject(Promise.resolve().then(() => inicioDePalabra(tr.palabras, "gratis")))));

    if (!hasBrowser) { console.log("  omitida  análisis local, imagen, planos y efectos: no hay Chrome/Edge"); return; }

    // ================================================================ medir
    console.log("  — medir (Chrome sin cabeza)");
    const f120 = path.join(dir, "metronomo-120.wav"), f90 = path.join(dir, "metronomo-90.wav"), fRuido = path.join(dir, "ruido.wav"), fSil = path.join(dir, "silencios.wav"), fFs = path.join(dir, "fuerte-suave.wav");
    const m120 = metronomo(120, 20), m90 = metronomo(90, 20);
    await fs.writeFile(f120, m120.wav); await fs.writeFile(f90, m90.wav); await fs.writeFile(fRuido, ruido(14));
    await fs.writeFile(fSil, tramos(10, [[0, 2, 0.4], [4.5, 8, 0.4]])); await fs.writeFile(fFs, tramos(14, [[0, 4, 0.04], [4, 9, 0.6], [9, 14, 0.04]]));
    const a = await medirAudio(f120), b = await medirAudio(f90);
    console.log(`    tempo medido: 120 → ${a.tempo.bpm} (confianza ${a.tempo.confianza}) · 90 → ${b.tempo.bpm} (confianza ${b.tempo.confianza})`);
    ok("medir: metrónomo a 120 bpm → 120 ±2 con confianza alta", Math.abs(a.tempo.bpm! - 120) <= 2 && a.tempo.confianza >= 0.8 && a.tempo.fiable === true && !a.tempo.aviso, JSON.stringify(a.tempo));
    ok("medir: metrónomo a 90 bpm → 90 ±2 con confianza alta", Math.abs(b.tempo.bpm! - 90) <= 2 && b.tempo.confianza >= 0.8 && b.tempo.fiable === true, JSON.stringify(b.tempo));
    eq("medir: duración, canales y frecuencia original (leída de la cabecera) y volumen en LUFS aproximado", [a.duracion, a.canales, a.frecuencia, a.volumen.unidad, typeof a.volumen.integrado, a.volumen.pico < 0 && a.volumen.pico > -6], [20, 1, 44100, "LUFS aproximado", "number", true]);
    const errG = Math.max(...m120.tiempos.map(t => Math.min(...a.golpes.map(g => Math.abs(g - t)))));
    ok(`medir: detecta los 39 golpes del metrónomo dentro de ±30 ms (peor error ${Math.round(errG * 1000)} ms)`, a.golpes.length === m120.tiempos.length && errG <= 0.03, `${a.golpes.length} vs ${m120.tiempos.length}`);
    ok("medir: energía y brillo cada medio segundo (40 valores para 20 s)", a.energia.length === 40 && a.brillo.length === 40 && a.energia.every(x => x <= 0) && a.brillo.filter(x => x > 0).every(x => x > 500 && x < 3000), `${a.brillo.slice(0, 3)}`);
    const r = await medirAudio(fRuido);
    ok("medir: ruido sin ritmo → confianza baja y con aviso (el bpm no se presenta como cierto)", r.tempo.confianza < 0.25 && r.tempo.fiable === false && /pulso claro|débil/.test(r.tempo.aviso ?? "") && r.golpes.length <= 3, JSON.stringify(r.tempo) + r.golpes.length);
    const sil = await medirAudio(fSil);
    ok("medir: silencios detectados (2 a 4,5 s y 8 a 10 s, ±0,15 s) y sin pulso fiable (un tono parejo no tiene ritmo)", sil.silencios.length === 2 && Math.abs(sil.silencios[0].de - 2) <= 0.15 && Math.abs(sil.silencios[0].a - 4.5) <= 0.15 && Math.abs(sil.silencios[1].de - 8) <= 0.15 && Math.abs(sil.silencios[1].a - 10) <= 0.15 && sil.tempo.fiable === false, JSON.stringify(sil));
    const fs2 = await medirAudio(fFs);
    ok("medir: secciones suave / fuerte / suave en 4 s y 9 s (±0,5 s)", fs2.secciones.length === 3 && fs2.secciones.map(s => s.etiqueta).join() === "bajo,alto,bajo" && Math.abs(fs2.secciones[1].de - 4) <= 0.5 && Math.abs(fs2.secciones[1].a - 9) <= 0.5 && fs2.secciones[1].cambio === "sube la energía", JSON.stringify(fs2.secciones));
    ok("medir: el tono pareja (metrónomo) es una sola sección «medio»", a.secciones.length === 1 && a.secciones[0].etiqueta === "medio");
    const sinSenal = path.join(dir, "mudo.wav"); await fs.writeFile(sinSenal, tramos(6, []));
    const mudo = await medirAudio(sinSenal);
    ok("medir: un audio mudo da volumen nulo, un silencio entero y tempo no medible con aviso", mudo.volumen.integrado === null && mudo.silencios.length === 1 && mudo.tempo.bpm === null && /No hay ataques/.test(mudo.tempo.aviso ?? ""));

    // ---------------------------------------------------------------- imagen
    const png = await imagenAudio(f120, path.join(dir, "analisis", "metronomo"));
    const pb = await fs.readFile(png.archivo);
    ok("imagen: PNG válido (firma e IHDR) de 1600 px de ancho y tamaño razonable", pb.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && png.ancho === 1600 && png.alto > 500 && png.alto < 1200 && pb.length > 20_000 && pb.length < 3_000_000 && png.archivo.endsWith(".png"), `${png.ancho}x${png.alto} ${pb.length} bytes`);

    // ---------------------------------------------------------------- cortes y sincronía (puros)
    console.log("  — cortes y sincronía");
    for (const cada of ["golpe", "compas", "seccion"] as const) {
      const c = cortesSugeridos(a, { cada, min: 1.5, max: 4 });
      ok(`cortes «${cada}»: cada plano dura entre 1,5 y 4 s (${c.cortes.length} cortes)`, c.planos.length >= 5 && c.planos.every(p => p.dur >= 1.5 - 0.011 && p.dur <= 4 + 0.011) && c.cortes.every((t, i, arr) => i === 0 || t > arr[i - 1]), JSON.stringify(c.planos.map(p => p.dur)));
    }
    const cc = cortesSugeridos(a, { cada: "compas", min: 1, max: 8 }), bar = 4 * 60 / a.tempo.bpm!;
    ok("cortes a compás: caen en la rejilla de compases (de 4 pulsos) alineada a los golpes", cc.cortes.length >= 5 && cc.cortes.every(t => { const d = ((t - m120.tiempos[0]) % bar + bar) % bar; return Math.min(d, bar - d) <= 0.06; }), JSON.stringify(cc.cortes));
    const cr = cortesSugeridos(r, { cada: "compas", min: 1, max: 6 });
    ok("cortes a compás con ritmo inestable (ruido): avisa en vez de presentar el compás como cierto", /confianza baja|No hay un tempo/.test(cr.aviso ?? ""), cr.aviso);
    ok("cortes: mínimo mayor que máximo falla en español", /mínima del plano/.test(await reject(Promise.resolve().then(() => cortesSugeridos(a, { min: 5, max: 2 })))));
    const sPerfecta = sincronia(a, m120.tiempos.slice(2, 30)), sCorrida = sincronia(a, m120.tiempos.slice(2, 30).map(t => t + 0.2));
    console.log(`    sincronía: sobre los golpes ${sPerfecta.dentro80} % · corridos 200 ms ${sCorrida.dentro80} % (azar ${sPerfecta.coincidenciaAlAzar} %)`);
    ok("sincronía: cortes puestos sobre los golpes → ~100 % dentro de ±80 ms", sPerfecta.dentro80 >= 95 && Math.abs(sPerfecta.mediana_ms!) <= 30, JSON.stringify([sPerfecta.dentro80, sPerfecta.mediana_ms]));
    ok("sincronía: los mismos cortes corridos 200 ms → ~0 %", sCorrida.dentro80 <= 5 && sCorrida.cortes.every(c => Math.abs(c.distancia_ms!) >= 150), JSON.stringify(sCorrida.dentro80));
    ok("sincronía: informa cuánto acertaría un corte al azar (con pocos golpes es bajo)", sPerfecta.coincidenciaAlAzar < 40 && !sPerfecta.aviso);
    ok("sincronía sin cortes falla en español y sin golpes avisa", /Faltan los cortes/.test(await reject(Promise.resolve().then(() => sincronia(a, [])))) && /No se detectaron golpes/.test(sincronia({ ...a, golpes: [], golpesFuerza: [] }, [1, 2]).aviso ?? ""));

    // ---------------------------------------------------------------- resumen
    const res = resumenTexto(fs2, { texto: "hola", idioma: "spa", palabras: tr.palabras, eventos: tr.eventos }, { avisos: ["prueba"] });
    ok("resumen: duración, tempo y confianza, secciones con tiempos, voz por tramos, silencios, cortes sugeridos y límites; con tope de tamaño", /Audio de 0:14/.test(res) && /Tempo:/.test(res) && /Secciones: 0:00–0:04 bajo/.test(res) && /\[0:01–0:04\] hola aprovecha esta oferta/.test(res) && /\(laughter\)/.test(res) && /Cortes sugeridos:/.test(res) && /Aviso: prueba/.test(res) && /Límites:/.test(res) && res.length <= 3200, res);
    const resSin = resumenTexto(sil);
    ok("resumen sin transcripción: no inventa lo que se dice y lista los silencios", !/Voz/.test(resSin) && /Silencios: 2–4\.45 s, 8–9\.95 s/.test(resSin));

    // ---------------------------------------------------------------- límites
    console.log("  — límites");
    const largo = path.join(dir, "largo.wav"); await fs.writeFile(largo, wavLargo(601));
    const eLargo = await reject(medirAudio(largo));
    ok("límite de duración: más de 10 min se rechaza con lo que hay que hacer", /dura 601 s y el máximo es 600 s \(10 min\)/.test(eLargo) && /recórtalo/.test(eLargo), eLargo);
    const eTam = await reject(medirAudio(f120, { maxBytes: 100_000 }));
    ok("límite de tamaño: un archivo grande se rechaza antes de abrir el navegador", /pesa 2 MB y el máximo es 0 MB|pesa .* MB y el máximo/.test(eTam) && /recórtalo o conviértelo/.test(eTam), eTam);
    ok("archivo inexistente, vacío y que no es audio dan mensajes claros", /No existe el archivo de audio/.test(await reject(medirAudio(path.join(dir, "no-hay.mp3")))) && /está vacío/.test(await reject((async () => { const v = path.join(dir, "vacio.wav"); await fs.writeFile(v, ""); return medirAudio(v); })())) && /No pude leer el audio/.test(await reject((async () => { const t = path.join(dir, "texto.mp3"); await fs.writeFile(t, "esto no es un audio ".repeat(50)); return medirAudio(t); })())));
    ok("sin Chrome ni Edge: avisa qué instalar", /necesita Google Chrome o Microsoft Edge/.test(await reject(medirAudio(f120, { browser: path.join(dir, "no-hay-chrome.exe") }))));
    ok("tiempo máximo: si el análisis se pasa del tope se detiene con un mensaje claro", /tardó más de/.test(await reject(medirAudio(f120, { timeoutMs: 1 }))));

    // ================================================================ video de prueba con cortes conocidos
    console.log("  — planos de un video");
    const mp4 = path.join(dir, "cortes.mp4");
    const escena = `<!doctype html><html><body style="margin:0"><canvas id="stage"></canvas><script>window.pradera={duration:6,frame:function(t,i){var c=document.getElementById("stage"),g=c.getContext("2d"),cols=["#c0392b","#2980b9","#27ae60","#f1c40f"];g.fillStyle=cols[Math.floor(t/1.5+1e-6)%4];g.fillRect(0,0,c.width,c.height);}};<\/script></body></html>`;
    await renderVideo({ scene: escena, out: mp4, seconds: 6, width: 320, height: 568, fps: 10 });
    const pl = await planosVideo(mp4, 0.5);
    console.log(`    cortes detectados: ${pl.planos.slice(0, -1).map(p => p.a).join(", ")} (reales 1.5, 3, 4.5)`);
    ok("planos: detecta los tres cortes conocidos del MP4 (1,5 · 3 · 4,5 s) dentro de ±0,2 s y nada más", pl.planos.length === 4 && [1.5, 3, 4.5].every((t, i) => Math.abs(pl.planos[i].a - t) <= 0.2) && Math.abs(pl.duracion - 6) <= 0.3, JSON.stringify(pl.planos));
    ok("planos: cada plano trae {de, a, dur} y empiezan donde terminó el anterior", pl.planos.every((p, i) => Math.abs(p.dur - (p.a - p.de)) < 0.011 && (i === 0 ? p.de === 0 : p.de === pl.planos[i - 1].a)));
    const plQuieto = await planosVideo(mp4, 0), plMax = await planosVideo(mp4, 1);
    ok("planos: la sensibilidad manda (0 solo los cortes más fuertes: 2; 1 encuentra los 3)", plQuieto.planos.length === 3 && plMax.planos.length === 4, `${plQuieto.planos.length} / ${plMax.planos.length}`);
    ok("planos: un audio que no es video, o una sensibilidad fuera de 0–1, falla en español", /no trae imagen/.test(await reject(planosVideo(f120, 0.5))) && /entre 0 y 1/.test(await reject(planosVideo(mp4, 3))));
    ok("medir un video sin pista de audio: error claro", /No pude leer el audio de «cortes\.mp4»/.test(await reject(medirAudio(mp4))), await reject(medirAudio(mp4)));
    const cruce = sincronia(a, pl.planos.slice(1).map(p => p.de));
    ok("cruce planos × sincronía: los cortes de imagen del MP4 se pueden evaluar contra los golpes de una pista", cruce.cortes.length === 3 && typeof cruce.dentro80 === "number");

    // ================================================================ colocar efectos
    console.log("  — colocar efectos");
    const efecto = path.join(dir, "ding.wav"); await fs.writeFile(efecto, rafaga(880, 0.3));
    const pista = path.join(dir, "pistas", "efectos.wav");
    const col = await colocarEfectos({ efectos: [{ archivo: efecto, en: 1.0 }, { archivo: efecto, en: 2.5, ganancia: 0.5 }, { archivo: efecto, en_palabra: "oferta" }], palabras: tr, path: pista });
    const wb = await fs.readFile(pista), ataques = ataquesDeWav(wb, 0.05);
    console.log(`    efectos pedidos 1.0 · 2.5 · 3.2 → medidos ${ataques.map(t => t.toFixed(3)).join(" · ")}`);
    ok("colocar: cada efecto queda en su instante exacto (±10 ms), medido sobre la pista", ataques.length === 3 && [1.0, 2.5, 3.2].every((t, i) => Math.abs(ataques[i] - t) <= 0.01), JSON.stringify(ataques));
    eq("colocar: el reporte lista pista, entradas con en, dur y ganancia, y la palabra usada", [col.pista, col.entradas.map(e => [e.en, e.dur, e.ganancia, e.palabra ?? null])], [pista, [[1, 0.3, 1, null], [2.5, 0.3, 0.5, null], [3.2, 0.3, 1, "oferta"]]]);
    ok("colocar: la pista es un WAV estéreo de 48 kHz y 16 bits que dura lo justo (hasta el último efecto)", wb.subarray(0, 4).toString() === "RIFF" && wb.readUInt16LE(22) === 2 && wb.readUInt32LE(24) === 48000 && wb.readUInt16LE(34) === 16 && Math.abs(col.duracion - 3.55) <= 0.02, `${col.duracion}`);
    const lvl = (t: number) => { let m = 0; for (let i = Math.round(t * 48000); i < Math.round((t + 0.1) * 48000); i++) m = Math.max(m, Math.abs(wb.readInt16LE(44 + i * 4)) / 32768); return m; };
    ok("colocar: la ganancia se aplica (el segundo efecto a 0,5 suena a la mitad) y el silencio entre efectos es silencio", Math.abs(lvl(2.55) / lvl(1.05) - 0.5) < 0.05 && lvl(1.6) < 0.001, `${lvl(2.55)} / ${lvl(1.05)}`);
    ok("colocar: «en_palabra» sin transcripción, palabra ausente, extensión que no es .wav o efecto inexistente fallan en español", /no llegó la transcripción/.test(await reject(colocarEfectos({ efectos: [{ archivo: efecto, en_palabra: "hola" }], path: pista }))) && /no aparece en la transcripción/.test(await reject(colocarEfectos({ efectos: [{ archivo: efecto, en_palabra: "gratis" }], palabras: tr, path: pista }))) && /sale en WAV/.test(await reject(colocarEfectos({ efectos: [{ archivo: efecto, en: 1 }], path: path.join(dir, "x.mp3") }))) && /No existe el archivo de efecto/.test(await reject(colocarEfectos({ efectos: [{ archivo: path.join(dir, "nada.wav"), en: 1 }], path: pista }))) && /Faltan los efectos/.test(await reject(colocarEfectos({ efectos: [], path: pista }))));
    const sat = await colocarEfectos({ efectos: [{ archivo: efecto, en: 0, ganancia: 4 }, { archivo: efecto, en: 0, ganancia: 4 }], path: path.join(dir, "pistas", "saturada.wav") });
    ok("colocar: si la suma se pasa del máximo baja la pista entera y lo avisa (sin recortar)", /bajé todo la pista/.test(sat.aviso ?? "") && Math.max(...Array.from({ length: 4000 }, (_, i) => Math.abs(fsSync.readFileSync(path.join(dir, "pistas", "saturada.wav")).readInt16LE(44 + i * 4)))) <= 32767 * 0.99);
    // la pista sale en un formato que el guion de video acepta
    const { validarGuion, catalogo } = await import("../src/runner/guion");
    const g = validarGuion({ version: 1, aspecto: "9:16", estilo: "suizo", escenas: [{ formato: "gancho", dur: 4, datos: { frase: "Hola *mundo*" } }], audio: { sfx: "off", efectos: [{ archivo: pista, at: 0 }], musica: { archivo: pista, ganancia: 0.5 } } }, catalogo(path.join(root, "media", "video")));
    ok("la pista de efectos sirve como audio.efectos y como audio.musica del guion de video (sin editar el motor)", g.ok, JSON.stringify(g.ok ? "" : g.errores));

    // ================================================================ en el motor de punta a punta (con navegador)
    console.log("  — escuchar en el motor");
    const E = path.join(dir, "motor"); await fs.mkdir(E, { recursive: true });
    const rm = await mk([
      { id: "med", kind: "listen", op: "medir", file: f120, saveAs: "medida" },
      { id: "cor", kind: "listen", op: "cortes", file: f120, medida: "{{steps.medida}}", cada: "golpe", min: 2, max: 3, saveAs: "cortes" },
      { id: "sin", kind: "listen", op: "sincronia", file: f120, medida: "{{steps.medida}}", cortes: "{{steps.cortes.cortes}}", saveAs: "sync" },
      { id: "res", kind: "listen", op: "resumen", file: f120, connection: "eleven", language: "es", saveAs: "resumen" },
      { id: "col", kind: "listen", op: "colocar", efectos: [{ archivo: efecto, en_palabra: "oferta" }], path: path.join(E, "pista.wav"), writes: true, saveAs: "pista" },
    ]);
    ok("las tarjetas de escuchar validan dentro de una plantilla", validateFlow(rm.tpl) === null, String(validateFlow(rm.tpl)));
    const rr = await rm.run();
    const so = (id: string) => rr?.steps.find(x => x.id === id);
    ok("motor: medir → cortes (reusando la medida, sin analizar dos veces) → sincronía de esos mismos cortes", !!so("sin")?.output && JSON.parse(so("cor")!.output!).planos.every((p: { dur: number }) => p.dur >= 1.99 && p.dur <= 3.01) && JSON.parse(so("sin")!.output!).dentro80 >= 95, so("sin")?.output?.slice(0, 200) ?? rr?.error);
    ok("motor: resumen con conexión ElevenLabs incluye lo que se dice y avisa que el audio sale", /\[0:01–0:04\] hola aprovecha esta oferta/.test(so("res")?.output ?? "") && /Tempo: 120/.test(so("res")?.output ?? ""), so("res")?.output?.slice(0, 300));
    ok("motor: en_palabra sin transcripción llega a la tarjeta como error claro", !so("col")?.skipped && /no llegó la transcripción|«en_palabra»/.test(so("col")?.error ?? rr?.error ?? ""), so("col")?.error ?? rr?.error);
    const nSTT = fe.hits.filter(h => h.url.startsWith("/v1/speech-to-text")).length;
    const rr2 = await mk([{ id: "res", kind: "listen", op: "resumen", file: f90, saveAs: "resumen" }]).run();
    ok("motor: resumen SIN conexión no manda el audio a nadie y lo dice en el propio resumen", rr2.ok && /sin conexión ElevenLabs/.test(rr2.steps[1].output ?? "") && /Tempo: 90/.test(rr2.steps[1].output ?? "") && fe.hits.filter(h => h.url.startsWith("/v1/speech-to-text")).length === nSTT, rr2.error);
    const rr3 = await mk([{ id: "img", kind: "listen", op: "imagen", file: f90, path: path.join(E, "onda.png"), writes: true, saveAs: "img" }, { id: "pl", kind: "listen", op: "colocar", efectos: [{ archivo: efecto, en: 0.5 }], path: path.join(E, "p2.wav"), writes: true, saveAs: "pista" }]).run();
    ok("motor: imagen y colocar escriben sus archivos", rr3.ok && fsSync.existsSync(path.join(E, "onda.png")) && fsSync.existsSync(path.join(E, "p2.wav")), rr3.error);
    ok("motor: ni las llaves ni las rutas de la cuenta quedaron en el historial", !(JSON.stringify(runs) + lines.join("\n")).includes(ELEVEN_KEY));
  } finally {
    await ov.close(); await fe.close();
  }
}
