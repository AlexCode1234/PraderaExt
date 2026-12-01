/**
 * EDITORIAL · material GENERADO con IA (2026-11-30): visual «generado» en el plan, prompt en inglés con el estilo del canal, tope de créditos, omitir sin romper,
 * etiqueta de IA en cada red y en la ficha. Herramienta de terminal y ffmpeg DOBLES: no se gasta ni un crédito.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { HiggsCliError, crearHiggsCli, gastoNuevo, type Control, type HiggsCli } from "../src/runner/higgsCli";
import { ETIQUETA_IA, MAX_GENERADOS, dimsJpeg, estiloDelCanal, modoGenerado, nombreColor, producirGenerados, promptClip, promptImagen, resolverGenerado, type ExtraerCuadros } from "../src/runner/produccion/editorialGenerado";
import { CANALES, LINEA_GENERADO, VISUALES, golpesNecesarios, elegirCompos, promptDirector, temaDeCanal, validarPlan, type PlanEditorial, type PlanEscena } from "../src/runner/produccion/editorialGuion";
import { armarTimeline } from "../src/runner/produccion/editorialTimeline";
import { armarHtml } from "../src/runner/produccion/editorialRender";
import { conEtiquetaIA, LIMITE_RED, textosPorRed } from "../src/runner/produccion/editorialTextos";
import { producirEditorial } from "../src/runner/produccion/editorial";
import { leerFuente, type Angulo } from "../src/runner/produccion/editorialFuente";

const media = path.resolve("media/video"), tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "edit-gen-"));
const tema = temaDeCanal("canelo-arquitectura");
const esc = (id: string, tipo: PlanEscena["visual"]["tipo"], p: Record<string, unknown>, voz = "Una frase# de ejemplo para la escena que sigue", extra: Partial<PlanEscena> = {}): PlanEscena => ({ id, antetitulo: "Idea", titular: ["Una línea"], enfasis: "Una", voz, visual: { tipo, p }, ...extra });
const pal = (id: string) => esc(id, "palabras", { frase: "una frase sin cambios", cambios: [] });
const gen = (id: string, toma: string | undefined, clip = false) => esc(id, "generado", { ...(toma !== undefined ? { toma } : {}), clip });
const plan = (e: PlanEscena[]): PlanEditorial => ({ titulo: "t", aporte: "a", escenas: e });
const cuadrosDoble: ExtraerCuadros = async (archivo, o) => ({ cuadros: o.fps === 1 ? ["data:image/jpeg;base64,AAAA"] : Array.from({ length: 75 }, () => "data:image/jpeg;base64,BBBB"), w: 480, h: 854, segundos: o.fps === 1 ? 5 : 5 });

test("HIGGSFIELD está apagado por defecto: vacío, no, 0 y false no activan; si = barato, publicar = calidad", () => {
  for (const v of [undefined, "", "no", "No", "0", "false", "off"]) assert.equal(modoGenerado(v), undefined, String(v));
  assert.equal(modoGenerado("si"), "normal"); assert.equal(modoGenerado("sí"), "normal"); assert.equal(modoGenerado("publicar"), "publicar");
});

test("el prompt va en inglés con el estilo del canal (su paleta), sin texto dentro de la imagen y con el movimiento solo en el clip", () => {
  assert.equal(nombreColor("#c8ff5a"), "lime green"); assert.equal(nombreColor("#12303a"), "deep dark teal"); assert.equal(nombreColor("#ff9a3c"), "orange"); assert.equal(nombreColor("zzz"), "");
  const e = estiloDelCanal(CANALES["canelo-arquitectura"]); assert.match(e, /Canelo/); assert.match(e, /orange as the single accent light/); assert.doesNotMatch(e, /#/);
  const toma = 'a lone engineer, close-up "from the side"\n& cold light';
  const pi = promptImagen(toma, tema); assert.match(pi, /^a lone engineer, close-up "from the side" & cold light\./); assert.match(pi, /9:16/); assert.match(pi, /No text, no letters/);
  const pc = promptClip(toma, tema); assert.match(pc, /push-in/); assert.match(pc, /No text, no subtitles/); assert.doesNotMatch(pi, /push-in/);
  assert.notEqual(estiloDelCanal(CANALES["video-diario-tecnologia"]), e, "cada canal desentona distinto: la paleta cambia el estilo");
});

test("el visual «generado» existe, pide 1 golpe y prefiere la composición completa; el catálogo para el director solo lo ofrece si HIGGSFIELD está listo", () => {
  assert.ok(VISUALES.includes("generado")); assert.equal(golpesNecesarios("generado", {}), 1);
  assert.equal(elegirCompos([gen("a", "x")], "s")[0] === "completa" || elegirCompos([gen("a", "x")], "s")[0] === "arriba", true);
  const f = leerFuente("Texto de ejemplo con una cifra de 12 por ciento.", { medio: "Blog" }), ang: Angulo = { aporte: "Después de este video sabrás algo concreto sobre el tema.", puntos: [{ texto: "a", fuente: "fuente principal" }, { texto: "b", fuente: "fuente principal" }] };
  const sin = promptDirector({ tema: "t", fuente: f, extras: [], angulo: ang, canal: tema }), con = promptDirector({ tema: "t", fuente: f, extras: [], angulo: ang, canal: tema, conGenerado: true });
  assert.doesNotMatch(sin.system, /generado/); assert.ok(con.system.includes(LINEA_GENERADO)); assert.match(con.system, /MÁXIMO 2/); assert.match(con.system, /EN INGLÉS/); assert.match(con.system, /contrapicado/);
});

test("validarPlan acepta «generado»: la «toma» en inglés no cuenta como texto de pantalla ni como cifra; sin «toma» es observación, no error", () => {
  const f = leerFuente("Texto de ejemplo.", { medio: "Blog" }), e = [pal("a"), gen("b", "a lone engineer at a dark desk, 9:16 close-up, 2 monitors"), pal("c"), pal("d"), pal("e"), pal("f")];
  const v = validarPlan(plan(e), f, []); assert.deepEqual(v.errores, []);
  assert.ok(!v.observaciones.some(o => /inglés en pantalla|cifra/.test(o)), v.observaciones.join(" | "));
  const v2 = validarPlan(plan([pal("a"), gen("b", undefined), pal("c"), pal("d"), pal("e"), pal("f")]), f, []); assert.deepEqual(v2.errores, []); assert.ok(v2.observaciones.some(o => /no trae «toma»/.test(o)));
});

test("resolverGenerado: máximo 2 por video; lo demás, sin toma o con HIGGSFIELD apagado pasa a un panel de texto con la frase y queda anotado", () => {
  const p = plan([gen("a", "t1", true), pal("b"), gen("c", "t2"), gen("d", "t3"), gen("e", undefined), pal("f")]);
  const r = resolverGenerado(p, { habilitado: true }); assert.deepEqual(r.pedidas, [0, 2]); assert.equal(MAX_GENERADOS, 2);
  assert.deepEqual(r.plan.escenas.map(e => e.visual.tipo), ["generado", "palabras", "generado", "palabras", "palabras", "palabras"]);
  assert.equal(r.plan.escenas[0].visual.p.clip, true); assert.equal(r.plan.escenas[2].visual.p.clip, false);
  assert.equal(r.plan.escenas[3].visual.p.frase, "Una frase de ejemplo para la escena que sigue", "el panel de texto lleva la voz de la escena, sin marcas de golpe");
  assert.equal(r.observaciones.length, 2); assert.match(r.observaciones[0], /escena 4 \(d\).*máximo es 2/); assert.match(r.observaciones[1], /escena 5 \(e\).*sin|no traía la «toma»/);
  const off = resolverGenerado(p, { habilitado: false }); assert.deepEqual(off.pedidas, []); assert.ok(off.plan.escenas.every(e => e.visual.tipo !== "generado")); assert.match(off.observaciones[0], /HIGGSFIELD no está activado/);
  assert.equal(p.escenas[0].visual.tipo, "generado", "pura: no muta el plan");
});

/** Herramienta doble: cada generar devuelve un id y guarda lo que le pidieron. */
function cliDoble(opc: { falla?: (tipo: string, n: number) => Error | undefined } = {}) {
  const pedidos: Array<{ tipo: string; modelo: string; params: Record<string, unknown>; imagenInicio?: string }> = []; let n = 0;
  const cli: Pick<HiggsCli, "generar"> = { generar: async (tipo, modelo, params, o) => {
    pedidos.push({ tipo, modelo, params, imagenInicio: o.imagenInicio }); const k = ++n, f = opc.falla?.(tipo, k); if (f) throw f;
    return { archivo: path.join(o.carpeta, o.nombre + (tipo === "video" ? ".mp4" : ".png")), creditos: tipo === "video" ? 2.5 : 0.15, segundos: 10, modelo, id: `job-${k}` };
  } };
  return { cli, pedidos };
}

test("producirGenerados: imagen barata y clip DESDE esa imagen (--start-image = id del trabajo), cuadros por recurso, prompts en inglés con el estilo y costos anotados", async () => {
  const d = cliDoble(), r = await producirGenerados(plan([gen("a", "a lone engineer at a dark desk", true), pal("b"), gen("c", "a glowing server rack, wide shot")]), { cli: d.cli, calidad: "normal", carpeta: tmp(), tema, cuadros: cuadrosDoble });
  assert.deepEqual(d.pedidos.map(p => [p.tipo, p.modelo]), [["imagen", "z_image"], ["imagen", "z_image"], ["video", "seedance_2_0_mini"]].sort((a, b) => 0));
  const clip = d.pedidos.find(p => p.tipo === "video")!; assert.equal(clip.imagenInicio, "job-1", "el clip parte de la imagen de la misma escena"); assert.deepEqual({ r: clip.params.resolution, d: clip.params.duration, a: clip.params.aspect_ratio }, { r: "480p", d: 5, a: "9:16" });
  assert.match(String(d.pedidos[0].params.prompt), /a lone engineer at a dark desk\. Channel look \(Canelo\)/); assert.equal(d.pedidos[0].params.aspect_ratio, "9:16");
  assert.deepEqual(Object.keys(r.clips).sort(), ["gen-a", "gen-c"]); assert.equal(r.clips["gen-a"].fps, 15); assert.equal(r.clips["gen-a"].cuadros.length, 75); assert.equal(r.clips["gen-c"].fps, 1); assert.equal(r.clips["gen-c"].cuadros.length, 1);
  assert.deepEqual(r.plan.escenas[0].visual.p, { toma: "a lone engineer at a dark desk", clip: true, recurso: "gen-a", movimiento: "clip", ia: true });
  assert.equal(r.plan.escenas[2].visual.p.movimiento, "camara"); assert.equal(r.usos.reduce((s, u) => s + u.creditos, 0), 0.15 * 2 + 2.5); assert.deepEqual(r.omitidas, []);
  const pub = producirGenerados(plan([gen("a", "x", true)]), { cli: d.cli, calidad: "publicar", carpeta: tmp(), tema, cuadros: cuadrosDoble }); await pub;
  assert.deepEqual(d.pedidos.slice(-2).map(p => [p.modelo, p.params.resolution]), [["nano_banana_pro", "2k"], ["kling3_0_turbo", "1080p"]]);
});

test("el mismo pedido en la misma carpeta no se vuelve a pagar (re-render de la misma pieza)", async () => {
  const carpeta = tmp(), p = plan([gen("a", "x", true), pal("b")]), d1 = cliDoble(), a1 = await producirGenerados(p, { cli: d1.cli, calidad: "normal", carpeta, tema, cuadros: cuadrosDoble });
  assert.equal(d1.pedidos.length, 2); assert.equal(a1.usos.reduce((s, u) => s + u.creditos, 0), 2.65);
  // los archivos del doble no existen en disco: se crean para que el caché los encuentre
  for (const u of a1.usos) fs.writeFileSync(u.archivo, "x");
  const d2 = cliDoble(), a2 = await producirGenerados(p, { cli: d2.cli, calidad: "normal", carpeta, tema, cuadros: cuadrosDoble });
  assert.equal(d2.pedidos.length, 0, "no se llamó a la herramienta"); assert.ok(a2.usos.every(u => u.reusado && u.creditos === 0)); assert.equal(a2.plan.escenas[0].visual.p.movimiento, "clip");
  const otra = await producirGenerados(plan([gen("a", "otra toma distinta", true)]), { cli: d2.cli, calidad: "normal", carpeta, tema, cuadros: cuadrosDoble }); assert.equal(d2.pedidos.length, 2, "otro prompt sí se genera");
});
test("omitir sin romper: si falla el clip queda la imagen con cámara; si falla la imagen, panel de texto; todo dicho con el motivo", async () => {
  const sinClip = cliDoble({ falla: tipo => (tipo === "video" ? new HiggsCliError("tope", "se omitió el clip: costaba 2,5 créditos y quedaban 1 del tope por corrida (8)") : undefined) });
  const a = await producirGenerados(plan([gen("a", "x", true), pal("b")]), { cli: sinClip.cli, calidad: "normal", carpeta: tmp(), tema, cuadros: cuadrosDoble });
  assert.equal(a.plan.escenas[0].visual.tipo, "generado"); assert.equal(a.plan.escenas[0].visual.p.movimiento, "camara"); assert.equal(a.plan.escenas[0].visual.p.clip, false);
  assert.match(a.omitidas[0], /escena 1 \(a\): el clip no se generó \(se omitió el clip: costaba 2,5 créditos y quedaban 1/); assert.equal(a.clips["gen-a"].cuadros.length, 1);
  const sinImg = cliDoble({ falla: () => new HiggsCliError("sin_sesion", "Higgsfield no está disponible: instala @higgsfield/cli e inicia sesión con `higgsfield auth login`.") });
  const b = await producirGenerados(plan([gen("a", "x", true), pal("b")]), { cli: sinImg.cli, calidad: "normal", carpeta: tmp(), tema, cuadros: cuadrosDoble });
  assert.equal(b.plan.escenas[0].visual.tipo, "palabras"); assert.deepEqual(b.clips, {}); assert.equal(sinImg.pedidos.length, 1, "sin imagen no se pide el clip"); assert.match(b.observaciones[0], /sin imagen generada.*higgsfield auth login.*panel de texto/);
  const sinFfmpeg = await producirGenerados(plan([gen("a", "x")]), { cli: cliDoble().cli, calidad: "normal", carpeta: tmp(), tema, cuadros: async () => { throw new Error("ffmpeg: no encontrado"); } });
  assert.equal(sinFfmpeg.plan.escenas[0].visual.tipo, "palabras"); assert.match(sinFfmpeg.omitidas[0], /no pude preparar la imagen generada/);
});

test("TEST DE PLATA con el adaptador real: 2 escenas en paralelo y un tope de 0,3 créditos por corrida: las dos imágenes caben, los clips se omiten diciendo cuánto costaban", async () => {
  const llamadas: string[][] = [], ejecutar = async (_e: string, args: string[]) => {
    llamadas.push(args); const ok = (o: unknown) => ({ codigo: 0, salida: JSON.stringify(o), error: "" });
    if (args[0] === "account") return ok({ credits: 100 }); if (args[0] === "workspace") return ok({ is_selected: true });
    if (args[1] === "cost") return ok({ credits: args[2] === "z_image" ? 0.15 : 2.5 });
    return ok([{ id: `j${llamadas.length}`, status: "completed", result_url: "https://cdn.ejemplo.com/a.bin" }]);
  };
  const control: Control = { gasto: gastoNuevo(), topes: { porCorrida: 0.3, porDia: 30 } };
  const cli = crearHiggsCli({ ejecutar, entorno: { plataforma: "linux", path: "/x", existe: f => f === "/x/higgsfield", leer: () => undefined }, fetch: async () => ({ status: 200, text: async () => "", arrayBuffer: async () => new Uint8Array([1]).buffer, headers: { get: () => null } }), escribir: async () => undefined, control, dormir: async () => undefined });
  const r = await producirGenerados(plan([gen("a", "x", true), gen("b", "y", true), pal("c")]), { cli, calidad: "normal", carpeta: tmp(), tema, cuadros: cuadrosDoble });
  assert.equal(control.gasto.creditos, 0.3); assert.equal(llamadas.filter(a => a[1] === "create").length, 2, "solo las dos imágenes llegaron a pedirse");
  assert.equal(r.omitidas.length, 2); assert.ok(r.omitidas.every(o => /se omitió el clip: costaba 2,5 créditos y quedaban 0 del tope por corrida \(0,3/.test(o)), r.omitidas.join(" | "));
  assert.deepEqual(r.plan.escenas.slice(0, 2).map(e => e.visual.p.movimiento), ["camara", "camara"]);
});

test("el plan con «generado» llega al timeline y al HTML: recurso en las capturas, a tiempo con la voz (1 golpe), sin tocar timeline.json", () => {
  const p = plan([pal("a"), gen("b", "x", true), pal("c"), pal("d"), pal("e"), pal("f")]), pals = p.escenas.flatMap((e, i) => ["Una#", "frase", "de", "ejemplo", "para", "la", "escena"].map((w, k) => ({ texto: w, habla: w, t: i * 4 + 0.5 + k * 0.4, fin: i * 4 + 0.5 + k * 0.4 + 0.3, escena: i, golpe: k === 0 })));
  const t = armarTimeline(p, tema, pals as never, 24, { semilla: "s", pie: "F", fecha: "" });
  const e = t.datos.escenas[1]; assert.equal(e.visual.tipo, "generado"); assert.ok(e.G.length >= 1);
  const html = armarHtml({ ...t.datos, capturas: { "gen-b": { fps: 15, w: 480, h: 854, segundos: 5, cuadros: ["data:image/jpeg;base64,AAAA"] } } }, media);
  assert.ok(html.includes('"gen-b"')); assert.ok(html.includes('V["generado"]')); assert.equal(JSON.stringify(t.datos).includes("data:image"), false);
});

test("etiqueta de IA: cada red y la ficha la llevan, sin pasarse del límite de cada red", () => {
  const f = leerFuente("Texto.", { medio: "Blog", url: "https://x.test/a" }), p = plan([pal("a"), pal("b")]);
  const t = textosPorRed({ plan: { ...p, redes: { instagram: { gancho: "G".repeat(90), lineas: ["l ".repeat(900)], pregunta: "¿Y tú?" } } }, tema: "T", plantillaId: "canelo-arquitectura", fuente: f, extras: [] }), c = conEtiquetaIA(t);
  for (const red of ["linkedin", "instagram", "tiktok", "threads", "youtube"] as const) { assert.ok(c[red].endsWith(ETIQUETA_IA), red); assert.ok(c[red].length <= LIMITE_RED[red], `${red} ${c[red].length}`); }
  assert.equal(c.titulo, t.titulo); assert.equal(conEtiquetaIA(c).threads, c.threads, "no se duplica");
});

test("producirEditorial con HIGGSFIELD: el director recibe el visual, se genera, y ficha, textos y metadatos llevan la etiqueta de IA; sin la herramienta se dice por qué y no cambia nada más", async () => {
  const carpeta = tmp(), fuente = "Un artículo de ejemplo sobre decisiones de arquitectura. ".repeat(40), angulo: Angulo = { aporte: "Después de este video sabrás cómo decidir con una señal concreta en vez de una intuición.", puntos: [{ texto: "una señal", fuente: "fuente principal" }, { texto: "un costo", fuente: "fuente principal" }] };
  const voz = "Primero entiende la decisión porque# todo depende de una señal concreta. Entonces mira la carga y compara las alternativas con calma. Pero antes de elegir revisa el costo real de cada una. Por eso conviene medir una vez y decidir con datos. Así que anota la señal y vuelve a mirarla mañana.";
  const escenas = ["a", "b", "c", "d", "e", "f", "g"].map(id => ({ id, antetitulo: "Idea", titular: ["Una línea"], enfasis: "Una", voz, visual: id === "a" ? { tipo: "generado", p: { toma: "a lone engineer at a dark desk, close-up, cold monitors", clip: true } } : id === "d" ? { tipo: "generado", p: { toma: "a server rack glowing in a dark room, wide shot" } } : { tipo: "palabras", p: { frase: "una frase sin cambios", cambios: [] } } }));
  const planJson = { titulo: "Decidir con una señal", aporte: angulo.aporte, post: "Decidir con una señal concreta.", escenas };
  const vistos: string[] = [], ia = async (system: string, _p: string, fase: string) => { vistos.push(system); return JSON.stringify(fase === "investigacion" ? { fuentes: [] } : fase === "angulo" ? angulo : planJson); };
  const d = cliDoble(), cliOk = { ...d.cli, disponible: async () => ({ ok: true, saldo: 100 }), saldo: async () => 100, costo: async () => 0 } as HiggsCli;
  const r = await producirEditorial({ tema: "Decidir con una señal", plantillaId: "canelo-arquitectura", texto: fuente, meta: { titulo: "Decidir", medio: "Blog X", url: "https://x.test/a" }, carpeta, extras: [], investigar: false, angulo }, { ia, voz: { permitirLocal: false }, mediaDir: media, generado: { cli: cliOk, calidad: "normal", cuadros: cuadrosDoble } });
  assert.ok(vistos.some(s => s.includes(LINEA_GENERADO)), "el director supo que podía pedir material generado");
  assert.equal(r.plan!.escenas.filter(e => e.visual.tipo === "generado").length, 2); assert.equal(r.ia!.generado, true); assert.equal(r.ia!.usos.length, 3); assert.equal(r.ia!.creditos, 2.8);
  assert.ok(r.publicacion!.endsWith(ETIQUETA_IA)); assert.ok(r.textos!.instagram.includes(ETIQUETA_IA) && r.textos!.threads.includes(ETIQUETA_IA));
  assert.ok(fs.readFileSync(path.join(carpeta, "publicacion.txt"), "utf8").includes(ETIQUETA_IA)); const meta = JSON.parse(fs.readFileSync(path.join(carpeta, "metadatos-ia.json"), "utf8")); assert.equal(meta.generado, true); assert.equal(meta.usos.length, 3);
  // sin la herramienta: se dice por qué, el director no recibe el visual y nada lleva etiqueta
  const vistos2: string[] = [], ia2 = async (s: string, p: string, f: string) => { vistos2.push(s); return ia(s, p, f); }, carpeta2 = tmp();
  const nada = { disponible: async () => ({ ok: false, motivo: "Higgsfield no está disponible: instala @higgsfield/cli e inicia sesión con `higgsfield auth login`." }) } as unknown as HiggsCli;
  const r2 = await producirEditorial({ tema: "Decidir con una señal", plantillaId: "canelo-arquitectura", texto: fuente, meta: { titulo: "Decidir", medio: "Blog X", url: "https://x.test/a" }, carpeta: carpeta2, extras: [], investigar: false, angulo }, { ia: ia2, voz: { permitirLocal: false }, mediaDir: media, generado: { cli: nada, calidad: "normal" } });
  assert.ok(r2.observaciones.some(o => /HIGGSFIELD está activado pero no se usó: .*higgsfield auth login/.test(o))); assert.ok(!vistos2.some(s => s.includes(LINEA_GENERADO)));
  assert.ok(r2.plan!.escenas.every(e => e.visual.tipo !== "generado")); assert.equal(r2.ia, undefined); assert.ok(!r2.publicacion!.includes(ETIQUETA_IA));
  // apagado (sin `generado`): comportamiento de siempre
  const planSin = { ...planJson, escenas: escenas.map(e => ({ ...e, visual: { tipo: "palabras", p: { frase: "una frase sin cambios", cambios: [] } } })) }, ia3 = async (s: string, p: string, f: string) => (f === "guion" ? JSON.stringify(planSin) : ia(s, p, f));
  const r3 = await producirEditorial({ tema: "Decidir con una señal", plantillaId: "canelo-arquitectura", texto: fuente, meta: { titulo: "Decidir", medio: "Blog X", url: "https://x.test/a" }, carpeta: tmp(), extras: [], investigar: false, angulo }, { ia: ia3, voz: { permitirLocal: false }, mediaDir: media });
  assert.equal(r3.ia, undefined); assert.ok(r3.plan!.escenas.every(e => e.visual.tipo !== "generado")); assert.ok(!r3.observaciones.some(o => /HIGGSFIELD/.test(o)), "apagado no deja ni una observación");
});

test("dimsJpeg lee el tamaño de un JPEG", () => {
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x03, 0x56, 0x01, 0xe0, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]);
  assert.deepEqual(dimsJpeg(jpg), { w: 480, h: 854 });
});
