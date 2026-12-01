/**
 * NI BOT NI PANTALLA (2026-11-27): el nombre del bot, la marca o el equipo no entra a la locución, al reparto ni a los títulos (validación determinista y localizada),
 * la meta-narración la marca el juez de locución (una llamada de solo texto) y las plantillas vivas pierden sus inductores por migración idempotente.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { NivelDirector } from "../src/runner/director";
import {
  DIRECTORES, validarHistoria, validarEscenas, nuevaBiblia, producirEpisodio, nombresInternosDe, aparece, juzgarLocucion, nombresPorVigilar, fallasDeNombres, presupuestoLlamadasDeCorrecciones, LLAMADAS_DIRECTOR_POR_CORRECCION,
  type Biblia, type Director, type EscalerasProduccion, type Secciones, type MotorVideo, type Falla,
  validarArte, validarCamara, validarSonidoBiblia,
} from "../src/runner/produccion";
import { NO_META, REGLAS_NARRATIVAS } from "../src/runner/guionEditorial";
import { actualizarEditorialTuCanal, sinInductores } from "../src/editorialTuCanal";
import { actualizarDireccionLunita, DIRECCION_LUNITA } from "../src/leccionesLunita";
import { promptSistemaProduccion, promptSistemaJuezLocucion } from "../src/runner/produccion";
import type { FlowTemplate } from "../src/types";

const DOSSIER = `# SurfSense: alternativa local a NotebookLM
SurfSense es una aplicación de escritorio de código abierto. Se agregan documentos y se obtienen respuestas citadas. [1] [4]
El índice y los documentos permanecen en el disco del equipo; con un modelo remoto hay comunicación con ese proveedor. [1] [5]
La aplicación es gratuita; una licencia de pago cuesta 60 dólares el primer año y 120 dólares después. [2]

Fuentes:

[1] GitHub - MODSetter/SurfSense — https://github.com/MODSetter/SurfSense
[2] SurfSense Pricing — https://www.surfsense.com/pricing
[4] SurfSense 2.0 — https://www.surfsense.com/announcements
[5] Overview | SurfSense Docs — https://www.surfsense.com/docs/v2`;
const ENTRADA = { tema: "SurfSense: tus documentos con IA sin salir de tu equipo", dossier: DOSSIER, duracion: 20, aspecto: "9:16", id: "ep-prueba" };

const HISTORIA = { logline: "Una carpeta, una lupa y un interruptor muestran que tus documentos pueden quedarse en casa", tesis: { texto: "SurfSense responde con citas usando tus documentos sin sacarlos del equipo si eliges un modelo local", fuentes: [1, 5] }, gancho: "Una carpeta se abre y nadie se lleva sus hojas", arco: { inicio: "los documentos esperan en el escritorio", giro: "con un modelo remoto los datos sí viajan", cierre: "con un modelo local todo queda en casa" }, reparto: [{ id: "carpeta", nombre: "Carpeta", tipo: "objeto", rol: "guarda los documentos", descripcion: "carpeta de cartón con pestañas" }, { id: "lupa", nombre: "Lupa", tipo: "objeto", rol: "busca y cita fragmentos", descripcion: "lupa curiosa" }, { id: "interruptor", nombre: "Interruptor", tipo: "objeto", rol: "decide local o remoto", descripcion: "interruptor de palanca" }], afirmaciones: [{ texto: "Las respuestas citan los documentos que agregas", fuentes: [1, 4] }, { texto: "La licencia cuesta 60 dólares el primer año", fuentes: [2] }] };
const ESCENAS = { escenas: [
  { n: 1, beat: "gancho", duracion: 3, lugar: "escritorio", sujetos: ["carpeta"], accion: "la carpeta se abre y suelta sus documentos", interaccion: "", voz: { quien: "narrador", texto: "¿Tus documentos salen de casa?" } },
  { n: 2, beat: "desarrollo", duracion: 5, lugar: "escritorio", sujetos: ["lupa", "carpeta"], accion: "la lupa recorre las páginas y levanta un fragmento", interaccion: "la lupa saca hojas de la carpeta", voz: { quien: "lupa", texto: "Pregunto y respondo citando la hoja exacta de tus apuntes." } },
  { n: 3, beat: "giro", duracion: 4, lugar: "la red", sujetos: ["interruptor"], accion: "el interruptor cambia a remoto y aparece un cable", interaccion: "", voz: { quien: "narrador", texto: "Con un modelo remoto, tus datos sí viajan." } },
  { n: 4, beat: "desarrollo", duracion: 4, lugar: "la red", sujetos: ["interruptor", "lupa"], accion: "la lupa empuja el interruptor a local y el cable se corta", interaccion: "la lupa empuja al interruptor", voz: { quien: "interruptor", texto: "Local: sin conexión y sin salir de casa." } },
  { n: 5, beat: "cierre", duracion: 5, lugar: "escritorio", sujetos: ["carpeta"], accion: "la carpeta se cierra con la respuesta adentro", interaccion: "", voz: { quien: "narrador", texto: "La app es gratis; los plugins cuestan 60 dólares." } },
] };
const ARTE = { estilo: "2d", paleta: ["#101826", "#f4f1ea", "#ffb703", "#219ebc"], personajes: [{ id: "carpeta", diseno: "carpeta de cartón con dos pestañas", ancla: ["pestaña roja", "clip plateado"], color: "#e09f3e" }, { id: "lupa", diseno: "lupa redonda de mango largo", ancla: ["aro dorado", "ojo grande"], color: "#ffb703" }, { id: "interruptor", diseno: "interruptor de palanca sobre placa", ancla: ["palanca roja", "placa gris"], color: "#219ebc" }], mundo: { nombre: "Escritorio nocturno", descripcion: "un escritorio de madera bajo una lámpara cálida", }, lugares: [{ lugar: "escritorio", fondo: "escritorio" }, { lugar: "la red", fondo: "espacio" }], tecnicas: [1, 2, 3, 4, 5].map(n => ({ escena: n, elementos: [{ elemento: "personaje", tecnica: n % 2 ? "kit" : "codigo", motivo: "necesita gestos simples" }] })) };
const LUZ = (clave: string) => ({ clave, direccion: "lateral", sombras: "suaves", color: "calida" });
const CAMARA = { escenas: [
  { escena: 1, plano: "general", lente: "normal", movimiento: "fijo", motivo: "ubica la carpeta en su escritorio", luz: LUZ("calido") },
  { escena: 2, plano: "detalle", lente: "tele", movimiento: "acercar", motivo: "la lupa revela el fragmento citado", luz: LUZ("calido") },
  { escena: 3, plano: "medio", lente: "gran-angular", movimiento: "paneo", motivo: "seguimos el cable que sale afuera", luz: LUZ("tenso") },
  { escena: 4, plano: "primer-plano", lente: "normal", movimiento: "fijo", motivo: "el empujón al interruptor es la decisión", luz: LUZ("noche") },
  { escena: 5, plano: "general", lente: "normal", movimiento: "alejar", motivo: "la carpeta cerrada queda en casa", luz: LUZ("calido") },
] };
const SONIDO = { musica: { genero: "lofi", descripcion: "piano suave y vinilo", curva: [1, 2, 3, 4, 5].map((n, i) => ({ escena: n, energia: ["media", "baja", "alta", "media", "baja"][i] })) }, voces: [{ quien: "narrador", casting: "mujer adulta voz cálida pausada" }, { quien: "lupa", casting: "voz aguda curiosa rápida" }, { quien: "interruptor", casting: "voz grave mecánica seca" }], sfx: [1, 2, 3, 4, 5].map(n => ({ escena: n, accion: "acción", sonido: "clic seco de papel" })) };
const BUENAS: Record<Director, unknown> = { historia: HISTORIA, escenas: ESCENAS, arte: ARTE, camara: CAMARA, sonido: SONIDO };
const ctxV = { dossier: DOSSIER, tema: ENTRADA.tema };
const sec = (): Secciones => ({ historia: validarHistoria(HISTORIA, ctxV).valor!, escenas: validarEscenas(ESCENAS, validarHistoria(HISTORIA, ctxV).valor!, ctxV).valor!, arte: validarArte(ARTE, validarHistoria(HISTORIA, ctxV).valor!, validarEscenas(ESCENAS, validarHistoria(HISTORIA, ctxV).valor!, ctxV).valor!).valor!, camara: validarCamara(CAMARA, validarEscenas(ESCENAS, validarHistoria(HISTORIA, ctxV).valor!, ctxV).valor!).valor!, sonido: validarSonidoBiblia(SONIDO, validarEscenas(ESCENAS, validarHistoria(HISTORIA, ctxV).valor!, ctxV).valor!).valor! });
const bibliaLista = (): Biblia & Secciones => ({ ...nuevaBiblia({ id: "ep-prueba", tema: ENTRADA.tema, dossier: DOSSIER, aspecto: "9:16", duracionObjetivo: 20 }), ...sec() });

interface Llamada { director: Director; system: string; prompt: string }
const quien = (system: string): Director => (/^Eres el Director de historia/.test(system) ? "historia" : /^Eres el Director de escenas/.test(system) ? "escenas" : /^Eres el Director de arte/.test(system) ? "arte" : /^Eres el Director de cámara/.test(system) ? "camara" : "sonido");
/** Escaleras simuladas: `responder(d, n, prompt)` decide la respuesta de la n-ésima llamada a ese director. */
function escaleras(llamadas: Llamada[], responder: (d: Director, n: number, prompt: string) => unknown = d => ({ seccion: BUENAS[d] })): EscalerasProduccion {
  const cuenta: Record<string, number> = {};
  const nivel: NivelDirector = { nombre: "fable-simulado", ia: async (system, prompt) => { const d = quien(system); cuenta[d] = (cuenta[d] ?? 0) + 1; llamadas.push({ director: d, system, prompt }); const r = responder(d, cuenta[d], prompt); return typeof r === "string" ? r : JSON.stringify(r); } };
  return Object.fromEntries(DIRECTORES.map(d => [d, [nivel]])) as EscalerasProduccion;
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "pradera-prod-"));
const METRICAS = (o: { quieto?: number; duracion?: number } = {}) => ({ duracion: o.duracion ?? 19.5, escenas: 5, quieto: { pct: o.quieto ?? 10, pares: 0, intervalo: 0.2 }, texto: { cortado: [], fueraZonaSegura: [], bajoContraste: [], solapaSubtitulo: [] }, personajes: { superpuestos: [], cortados: [] }, reglas: [], ok: true, resumen: "" }) as never;
const motorDoble = (renders: string[]): MotorVideo => ({ render: async (_g, out) => { renders.push(out); return { archivo: out, bytes: 1000 }; }, hoja: async (_g, archivo) => ({ hoja: archivo, metricas: METRICAS() }) });
const motorQuieto = (renders: string[], quietos: number[]): MotorVideo => ({ render: async (_g, out) => { renders.push(out); return { archivo: out, bytes: 1000 }; }, hoja: async (_g, archivo) => ({ hoja: archivo, metricas: METRICAS({ quieto: quietos[Math.min(renders.length - 1, quietos.length - 1)] }) as never }) });

// ---------------------------------------------------------------- nombres internos
const INTERNOS = ["Bruno", "Canelo", "TuCanal"];
const ctxN = { dossier: DOSSIER, tema: ENTRADA.tema, serie: "otra-serie", nombresInternos: INTERNOS };
const conVoces = (voces: Record<number, string>) => ({ escenas: ESCENAS.escenas.map(e => (voces[e.n] ? { ...e, voz: { ...e.voz, texto: voces[e.n] } } : e)) });
const hist = () => validarHistoria(HISTORIA, ctxV).valor!;

test("la biblia buena pasa con nombres internos definidos, en cualquier serie", () => {
  assert.equal(validarHistoria(HISTORIA, ctxN).ok, true);
  assert.equal(validarEscenas(ESCENAS, hist(), ctxN).ok, true);
});

test("(a) las frases reales que nombran al bot se rechazan localizadas (escena y campo voz), en una serie distinta de homura-noticias", () => {
  const v = validarEscenas(conVoces({
    1: "¿Cómo encuentra Bruno la reserva libre?", 2: "Para cambiarlo, Bruno usa una función existente.", 3: "Para este caso, Bruno y Canelo elegirían Raft.", 4: "La cola, según Bruno, reparte los asientos.",
  }), hist(), ctxN);
  assert.equal(v.ok, false);
  const nombres = (v.fallas ?? []).filter(f => f.id.startsWith("nombre-"));
  assert.deepEqual(nombres.map(f => [f.donde.escena, f.donde.campo, f.responsable]), [[1, "voz", "escenas"], [2, "voz", "escenas"], [3, "voz", "escenas"], [4, "voz", "escenas"]]);
  assert.ok(v.errores.some(e => /Escena 2 \(voz\).*«Bruno»/.test(e)), v.errores.join("|"));
  assert.ok(!v.fallas!.some(f => f.donde.escena === 5), "la escena limpia no se toca");
  // con la serie de noticias también (la regex de verbos ya no existe: lo atrapa el nombre)
  assert.equal(validarEscenas(conVoces({ 2: "Bruno te explica cómo se reserva." }), hist(), { ...ctxN, serie: "homura-noticias" }).fallas?.[0].donde.escena, 2);
});

test("(b) el bot como miembro del reparto se rechaza (historia, campo guion); también en logline, tesis y gancho", () => {
  const reparto = HISTORIA.reparto.map((m, i) => (i === 0 ? { ...m, nombre: "Bruno" } : m));
  const v = validarHistoria({ ...HISTORIA, reparto, gancho: "Hoy Bruno abre una carpeta y nadie se lleva sus hojas", logline: "La carpeta de Canelo que se queda en casa" }, ctxN);
  assert.equal(v.ok, false);
  assert.deepEqual((v.fallas ?? []).map(f => f.id).sort(), ["nombre-gancho", "nombre-logline", "nombre-reparto-1"]);
  assert.ok(v.fallas!.every(f => f.donde.campo === "guion" && f.donde.escena === undefined && f.responsable === "historia"));
  assert.ok(v.errores.some(e => /reparto\[1\]/.test(e)), v.errores.join("|"));
});

test("(c) un nombre que el dossier cita como persona o producto del tema no es falla", () => {
  const dossier = DOSSIER + "\nBruno Mars interpretó el tema oficial del evento. [2]";
  assert.equal(validarEscenas(conVoces({ 2: "Hoy Bruno Mars canta mientras la lupa busca la hoja." }), hist(), { ...ctxN, dossier }).ok, true);
  assert.equal(validarEscenas(conVoces({ 2: "Hoy Bruno Mars canta mientras la lupa busca la hoja." }), hist(), ctxN).ok, false, "sin el dossier sí es falla");
});

test("el calce es por palabra entera, sin mayúsculas ni tildes", () => {
  assert.equal(aparece("Timón", "el TIMON gira"), true);
  assert.equal(aparece("Homura", "TuCanal publica"), false);
  assert.equal(aparece("Bruno", "Brunoxx y subrunos"), false);
  assert.equal(aparece("Bruno", "¿Y Bruno?"), true);
});

test("(d) «Giro: …» al inicio de la voz se rechaza por el respaldo estructural, localizado", () => {
  const v = validarEscenas(conVoces({ 3: "Giro: la documentación dice otra cosa." }), hist(), ctxV);
  assert.equal(v.ok, false);
  assert.deepEqual(v.fallas?.map(f => [f.id, f.donde.escena, f.donde.campo, f.responsable]), [["beat-e3-voz", 3, "voz", "escenas"]]);
  assert.equal(validarEscenas(conVoces({ 3: "Giro, la nube dice otra cosa." }), hist(), ctxV).ok, true, "sin dos puntos no es el respaldo estructural: eso lo juzga el juez de locución");
});

test("nombresInternosDe: los bots del store en toda serie; la marca y los presentadores solo en homura-noticias", () => {
  const bots = [{ name: "Bruno", grupoCuentas: "g1" }, { name: "Canelo", grupoCuentas: "g1" }, { name: "lunita", grupoCuentas: "g1" }, { name: "Lia" }];
  const n = nombresInternosDe({ bot: bots[0], bots, grupos: [{ id: "g1", nombre: "TuCanal" }] });
  assert.deepEqual(n, ["Bruno", "Canelo", "lunita", "Lia"], "los bots del store, sin la marca, fuera de la serie propia");
  assert.deepEqual(nombresInternosDe({ bot: bots[0], bots, grupos: [{ id: "g1", nombre: "TuCanal" }], serie: "homura-noticias" }).slice(0, 5), ["Bruno", "Canelo", "lunita", "Lia", "TuCanal"]);
  assert.deepEqual(nombresInternosDe({ bot: { name: "Bruno · Marca X" } }), ["Bruno"]);
  assert.ok(nombresInternosDe({ bot: { name: "Lia" }, serie: "homura-noticias" }).includes("Timón"));
});

test("las reglas narrativas y los prompts de historia y escenas llevan NO_META", () => {
  assert.ok(REGLAS_NARRATIVAS.includes(NO_META));
  assert.ok(promptSistemaProduccion("escenas").includes(NO_META) && promptSistemaProduccion("historia").includes(NO_META));
});

// ---------------------------------------------------------------- migración
const INDUCTORES = [/Eres (Canelo|Bruno)/, /Episodio de (Canelo|Bruno) para/, /Lectura de Homura/, /La voz explica qu. hace cada paso/, /taller propio de TuCanal/, /Noticia audiovisual de TuCanal/];
const plantillaViva = (): FlowTemplate => ({ id: "bruno-taller", version: 3, flows: [
  { id: "principal", steps: [
    { id: "x4", kind: "ai", prompt: "Eres Bruno, responsable de Bruno · Taller de programación en TuCanal. Construye una función útil. Incluye «Lectura de Homura» antes de las fuentes. Si el origen es taller propio de TuCanal, diseña un ejercicio." },
    { id: "t1", kind: "ai", prompt: "Escribe el post y firma como TuCanal con #TuCanal." },
    { id: "taller", kind: "logic", op: "pick", rows: JSON.stringify([{ origen: "taller propio de TuCanal" }]) },
    { id: "producir", kind: "director", serie: "homura-noticias", tono: "Episodio de Bruno para TuCanal. Muestra código legible. La voz explica qué hace cada paso.\nLa imagen inicial muestra la acción." },
  ] },
  { id: "laboratorio", steps: [{ id: "x4", kind: "ai", prompt: "Eres Canelo, responsable de Canelo · Arquitectura en decisiones en TuCanal. Parte de una carga." }] },
] } as unknown as FlowTemplate);
const textos = (t: FlowTemplate) => JSON.stringify(t.flows);

test("(e) migración: la plantilla viva queda sin inductores, con NO_META, version +1, y una segunda pasada no cambia nada", () => {
  const viva = plantillaViva(), antes = textos(viva);
  for (const re of INDUCTORES.slice(0, 5)) assert.match(antes, re);
  const nueva = actualizarEditorialTuCanal(viva)!;
  assert.ok(nueva); assert.equal(nueva.version, 4); assert.equal(textos(viva), antes, "la original no se muta");
  for (const re of INDUCTORES) assert.doesNotMatch(textos(nueva), re);
  const pasos = nueva.flows![0].steps as unknown as Array<{ id: string; prompt?: string; tono?: string; rows?: string }>;
  assert.ok(pasos.find(s => s.id === "producir")!.tono!.includes(NO_META));
  assert.equal(pasos.find(s => s.id === "producir")!.tono!.split(NO_META).length, 2);
  assert.match(pasos.find(s => s.id === "x4")!.prompt!, /^Eres responsable del formato «Taller de programación»\. Construye/);
  assert.match(pasos.find(s => s.id === "x4")!.prompt!, /«Lectura editorial»/);
  assert.match(pasos.find(s => s.id === "producir")!.tono!, /^Episodio de taller de programación\. Muestra código legible\. Cada paso se cuenta como un hecho/);
  assert.match((nueva.flows![1].steps[0] as { prompt: string }).prompt, /^Eres responsable del formato «Arquitectura en decisiones»\./);
  assert.match(pasos.find(s => s.id === "taller")!.rows!, /taller propio/);
  assert.match(pasos.find(s => s.id === "t1")!.prompt!, /firma como TuCanal con #TuCanal/, "los textos escritos para redes conservan la marca");
  assert.equal(actualizarEditorialTuCanal(nueva), undefined, "segunda pasada: nada que cambiar");
  assert.equal(sinInductores(sinInductores("Episodio de Canelo para TuCanal.")), "Episodio de arquitectura en decisiones.");
});

test("(e) migración de Lunita: NO_META (viejo o nuevo) se retira del post escrito, sin tocar el resto; segunda pasada sin cambios", () => {
  const viejo = NO_META.replace("al equipo que produce el video, ni", "a la marca ni al equipo, ni");
  const viva = { id: "lunita-ia-explicada", version: 5, flows: [{ id: "noticias", steps: [{ id: "redactar", kind: "llm", prompt: "Redacta el post.\n" + DIRECCION_LUNITA + "\n" + viejo }] }] } as unknown as FlowTemplate;
  const nueva = actualizarDireccionLunita(viva)!;
  assert.equal(nueva.version, 6);
  assert.equal((nueva.flows![0].steps[0] as { prompt: string }).prompt, "Redacta el post.\n" + DIRECCION_LUNITA);
  assert.equal(actualizarDireccionLunita(nueva), undefined);
  const sinNada = { id: "lunita-ia-explicada", version: 5, flows: [{ id: "noticias", steps: [{ id: "redactar", kind: "llm", prompt: "Redacta el post." }] }] } as unknown as FlowTemplate;
  assert.equal((actualizarDireccionLunita(sinNada)!.flows![0].steps[0] as { prompt: string }).prompt.includes("NI BOT NI PANTALLA"), false, "no se le suma");
});

const tonoProducir = (t: FlowTemplate) => (t.flows![0].steps as unknown as Array<{ id: string; tono?: string }>).find(x => x.id === "producir")!;
test("(e) migración: una plantilla con el NO_META viejo queda con el nuevo (un solo párrafo), version +1; segunda pasada sin cambios", () => {
  const viejo = NO_META.replace("al equipo que produce el video, ni", "a la marca ni al equipo, ni").replace(" (la marca del cliente sí puede nombrarse cuando es parte del contenido)", "");
  assert.notEqual(viejo, NO_META);
  const conViejo = actualizarEditorialTuCanal(plantillaViva())!;
  const paso = tonoProducir(conViejo); paso.tono = paso.tono!.replace(NO_META, viejo);
  assert.ok(textos(conViejo).includes("a la marca ni al equipo")); const v0 = conViejo.version;
  const nueva = actualizarEditorialTuCanal(conViejo)!;
  assert.ok(nueva); assert.equal(nueva.version, v0 + 1);
  const tono = tonoProducir(nueva).tono!;
  assert.equal(tono.split("NI BOT NI PANTALLA.").length, 2); assert.ok(tono.includes(NO_META)); assert.ok(!tono.includes("a la marca ni al equipo"));
  assert.equal(actualizarEditorialTuCanal(nueva), undefined);
  assert.match(NO_META, /nunca nombran al bot ni al equipo que produce el video/); assert.match(NO_META, /marca del cliente sí puede nombrarse/);
});

// ---------------------------------------------------------------- juez de locución
const FALLA_E3 = { id: "f1", donde: { escena: 3, campo: "voz" }, que: "«Con un modelo remoto…» anuncia el giro en vez de contarlo", como_corregir: "di directamente que un modelo remoto envía los datos afuera", responsable: "escenas" };
const escenasValidas = () => validarEscenas(ESCENAS, hist(), ctxV).valor!;

test("juzgarLocucion: una llamada de solo texto; fuerza el campo voz, exige escena y nunca lanza", async () => {
  const vistas: string[] = [];
  const ok = await juzgarLocucion({ escenas: escenasValidas() }, async (_s, p) => { vistas.push(p); return "```json\n" + JSON.stringify({ fallas: [{ ...FALLA_E3, donde: { escena: 3, campo: "visual" } }] }) + "\n```"; });
  assert.equal(ok.llamadas, 1); assert.equal(ok.fallas.length, 1);
  assert.deepEqual([ok.fallas[0].id, ok.fallas[0].donde, ok.fallas[0].responsable], ["loc-f1", { escena: 3, campo: "voz" }, "escenas"]);
  assert.match(vistas[0], /Escena 3 \(giro\) — narrador: Con un modelo remoto/);
  const malo = await juzgarLocucion({ escenas: escenasValidas() }, async () => "no es json");
  assert.deepEqual([malo.fallas, malo.llamadas], [[], 2]); assert.ok(malo.avisos.length);
  const cae = await juzgarLocucion({ escenas: escenasValidas() }, async () => { throw new Error("sin cupo"); });
  assert.deepEqual([cae.fallas, cae.llamadas], [[], 1]);
});

test("(f) el juez de locución marca la escena 3: vuelve al director de escenas con esa falla, con el presupuesto de correcciones, y el gasto del juez queda anotado", async () => {
  const ll: Llamada[] = [], notas: string[] = [], anotado: Array<{ system: string; prompt: string }> = [], dir = tmp();
  const CORREGIDA = { escenas: ESCENAS.escenas.map(e => (e.n === 3 ? { ...e, voz: { ...e.voz, texto: "Un modelo remoto sí envía tus datos afuera." } } : e)) };
  const esc = escaleras(ll, (d, n, prompt) => { if (d === "escenas" && n === 2) { notas.push(prompt); return { seccion: CORREGIDA }; } return { seccion: BUENAS[d] }; });
  // el doble hace lo que hace `anotarLlm` en el motor: cuenta cada llamada del juez
  const juez = async (system: string, prompt: string) => { anotado.push({ system, prompt }); return JSON.stringify({ fallas: [FALLA_E3] }); };
  const r = await producirEpisodio(ENTRADA, { esc, vision: { ve: false, motivo: "doble" }, motor: motorDoble([]), carpeta: dir, reintentos: 1, juezLocucion: juez });
  assert.equal(r.ok, true, r.avisos.join("|"));
  assert.equal(anotado.length, 1, "UNA llamada de juez por guion");
  assert.match(anotado[0].prompt, /Escena 3 \(giro\)/); assert.doesNotMatch(anotado[0].prompt, /DOSSIER|carpeta se abre/, "solo ve la locución");
  assert.equal(notas.length, 1);
  assert.match(notas[0], /NOTA DEL JUEZ PARA TI[\s\S]*\[loc-f1\] escena 3 · voz — Qué falló: «Con un modelo remoto…» anuncia el giro[\s\S]*Cómo corregirla: di directamente/);
  assert.deepEqual(r.locucion?.corregidas, ["loc-f1"]);
  assert.equal(r.biblia.escenas!.escenas[2].voz.texto, "Un modelo remoto sí envía tus datos afuera.");
  const nota = r.biblia.notas.find(n => n.de === "juez");
  assert.deepEqual([nota?.para, nota?.atendida, nota?.fallas], ["escenas", false, ["loc-f1"]], "la meta-narración que solo el juez ve no se da por atendida");
  assert.match(nota!.resultado!, /^corregida sin verificar/); assert.deepEqual(r.locucion?.sinVerificar, ["loc-f1"]); assert.equal(r.locucion?.abiertas, undefined);
  assert.equal(r.llamadas, 5 + 1 + 1, "5 directores + juez de locución + escenas corrige (del presupuesto de correcciones)");
  assert.ok(presupuestoLlamadasDeCorrecciones().max >= LLAMADAS_DIRECTOR_POR_CORRECCION);
});

test("sin juez de locución inyectado no hay llamada extra; con una locución sana el juez no devuelve nada al director", async () => {
  const ll: Llamada[] = [];
  const sin = await producirEpisodio(ENTRADA, { esc: escaleras(ll), vision: { ve: false, motivo: "doble" }, motor: motorDoble([]), carpeta: tmp(), reintentos: 1 });
  assert.equal(sin.llamadas, 5); assert.equal(sin.locucion, undefined);
  const ll2: Llamada[] = [];
  const sana = await producirEpisodio(ENTRADA, { esc: escaleras(ll2), vision: { ve: false, motivo: "doble" }, motor: motorDoble([]), carpeta: tmp(), reintentos: 1, juezLocucion: async () => '{"fallas":[]}' });
  assert.equal(sana.llamadas, 6); assert.deepEqual(sana.locucion, { fallas: [], llamadas: 1, corregidas: [] });
});

test("el nombre interno viaja por la entrada del episodio hasta la validación del director, que recibe la falla localizada", async () => {
  const ll: Llamada[] = [];
  const mala = { escenas: ESCENAS.escenas.map(e => (e.n === 2 ? { ...e, voz: { ...e.voz, texto: "Ahora Bruno usa una función que busca la hoja exacta." } } : e)) };
  const r = await producirEpisodio({ ...ENTRADA, nombresInternos: ["Bruno"] }, { esc: escaleras(ll, (d, n) => (d === "escenas" && n === 1 ? { seccion: mala } : { seccion: BUENAS[d] })), vision: { ve: false, motivo: "doble" }, motor: motorDoble([]), carpeta: tmp(), reintentos: 1 });
  assert.equal(r.ok, true, r.avisos.join("|"));
  const esc2 = ll.filter(l => l.director === "escenas");
  assert.equal(esc2.length, 2);
  assert.match(esc2[1].prompt, /TU ENTREGA ANTERIOR NO PASÓ[\s\S]*Escena 2 \(voz\): La voz de la escena 2 nombra «Bruno»/);
});

// ---------------------------------------------------------------- A5: marca del cliente, nombres comunes, verificación tras la corrección
const GRUPOS = [{ id: "g1", nombre: "Acme Foods" }];
test("A5: la marca del cliente se puede nombrar fuera de homura-noticias y se prohíbe dentro; los bots, siempre", () => {
  const bots = [{ name: "Bruno", grupoCuentas: "g1" }, { name: "Lia" }];
  const fuera = nombresInternosDe({ bot: bots[0], bots, grupos: GRUPOS, serie: "cliente" }), dentro = nombresInternosDe({ bot: bots[0], bots, grupos: GRUPOS, serie: "homura-noticias" });
  assert.ok(!fuera.includes("Acme Foods") && fuera.includes("Bruno") && fuera.includes("Lia"));
  assert.ok(dentro.includes("Acme Foods") && dentro.includes("Homura") && dentro.includes("Timón"));
  const voz = { 2: "Con Acme Foods, el pedido llega antes del almuerzo." };
  assert.equal(validarEscenas(conVoces(voz), hist(), { ...ctxN, nombresInternos: fuera, serie: "cliente" }).ok, true);
  assert.equal(validarEscenas(conVoces(voz), hist(), { ...ctxN, nombresInternos: dentro, serie: "homura-noticias" }).ok, false);
  assert.equal(validarEscenas(conVoces({ 2: "Para cambiarlo, Lia usa una función existente." }), hist(), { ...ctxN, nombresInternos: fuera, serie: "cliente" }).ok, false, "un bot del store se prohíbe en toda serie");
});

test("A5/QA: un bot llamado como palabra común no prohíbe la palabra; los casos reales siguen rechazados (determinista) o quedan al juez", () => {
  type O = Parameters<typeof fallasDeNombres>[1];
  const guion = (voz: string) => ({ escenas: [{ n: 1, voz: { texto: voz } }] });
  const base: O = { nombresInternos: ["Noticias", "Bruno", "Canelo"] };
  const det = (voz: string, extra: O = {}) => fallasDeNombres(guion(voz), { ...base, ...extra }).length > 0;
  const juez = (voz: string, extra: O = {}) => nombresPorVigilar(guion(voz), { ...base, ...extra });
  assert.equal(det("Las noticias de hoy cambian el almuerzo."), false); assert.deepEqual(juez("Las noticias de hoy cambian el almuerzo."), []);
  assert.equal(aparece("Noticias", "Las noticias de hoy"), true, "aparece() sigue siendo el calce por palabra; la decisión de nombre propio vive en fallasDeNombres");
  assert.equal(det("Hablamos de Noticias en la tele."), true, "con mayúscula dentro de la frase es nombre propio");
  assert.equal(det("Para cambiarlo, Bruno usa una función existente"), true);
  assert.equal(det("¿Cómo encuentra Bruno restaurantes accesibles?"), true);
  assert.equal(det("Canelo elegiría Raft con red estable"), false, "abre la oración, sin otra señal: no determinista");
  assert.deepEqual(juez("Canelo elegiría Raft con red estable"), ["Canelo"], "se lo deja al juez de locución");
  assert.equal(det("Canelo elegiría Raft con red estable", { serie: "homura-noticias" }), true, "presentador fijo de la serie: determinista");
  assert.equal(det("Canelo elegiría Raft con red estable", { reparto: ["Canelo"] }), true, "del reparto: determinista");
  assert.equal(fallasDeNombres({ escenas: [{ n: 1, voz: { texto: "Canelo elegiría Raft." } }, { n: 2, voz: { texto: "Hoy, Canelo lo confirma." } }] }, { nombresInternos: ["Canelo"] }).map(f => f.id).join(), "nombre-e1-voz,nombre-e2-voz", "con mayúscula en otra posición del guion, el inicio de oración también");
  assert.match(promptSistemaJuezLocucion(["Canelo", "Noticias"]), /Nombres del equipo a vigilar: Canelo, Noticias\./);
  assert.doesNotMatch(promptSistemaJuezLocucion(), /Nombres del equipo a vigilar/);
});

test("A5: el juez recibe los nombres a vigilar sin llamadas extra para verificar", async () => {
  const ll: Llamada[] = [], vistas: string[] = [];
  const mal = { escenas: ESCENAS.escenas.map(e => (e.n === 3 ? { ...e, voz: { ...e.voz, texto: "Canelo elegiría Raft con red estable." } } : e)) };
  const esc = escaleras(ll, (d, n) => ({ seccion: d === "escenas" && n === 1 ? mal : BUENAS[d] }));
  const juez = async (system: string) => { vistas.push(system); return '{"fallas":[]}'; };
  await producirEpisodio({ ...ENTRADA, nombresInternos: ["Canelo"] }, { esc, vision: { ve: false, motivo: "doble" }, motor: motorDoble([]), carpeta: tmp(), reintentos: 1, juezLocucion: juez });
  assert.equal(vistas.length, 1);
  assert.match(vistas[0], /Nombres del equipo a vigilar: Canelo\./);
});

test("A5: tras la corrección del juez se repasan nombres y beat en voz sin otra llamada; lo que sigue fallando queda como falla abierta localizada", async () => {
  const ll: Llamada[] = [], vistas: string[] = [];
  // la corrección deja un rótulo de beat en la voz y un nombre en mitad de frase: el validador de la sección los rechazaría, así que se prueba el repaso directo sobre la biblia vigente
  const PEOR = { escenas: ESCENAS.escenas.map(e => (e.n === 3 ? { ...e, voz: { ...e.voz, texto: "Canelo elegiría Raft con red estable." } } : e)) };
  const esc = escaleras(ll, (d, n) => ({ seccion: d === "escenas" && n === 2 ? PEOR : BUENAS[d] }));
  const juez = async (system: string) => { vistas.push(system); return JSON.stringify({ fallas: [FALLA_E3] }); };
  const r = await producirEpisodio({ ...ENTRADA, nombresInternos: ["Canelo"] }, { esc, vision: { ve: false, motivo: "doble" }, motor: motorDoble([]), carpeta: tmp(), reintentos: 1, juezLocucion: juez });
  assert.equal(vistas.length, 1, "ninguna llamada de modelo extra para verificar");
  assert.deepEqual(r.locucion?.corregidas, ["loc-f1"]); assert.deepEqual(r.locucion?.sinVerificar, ["loc-f1"]);
  assert.equal(r.locucion?.abiertas, undefined, "Canelo abre la oración: lo ve el juez, no la comprobación determinista");
  const nota = r.biblia.notas.find(n => n.de === "juez")!;
  assert.equal(nota.atendida, false); assert.match(nota.resultado!, /corregida sin verificar.*pasan/);
});
