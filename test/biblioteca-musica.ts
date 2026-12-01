/**
 * BIBLIOTECA DE MÚSICA (2026-11-28): índice con licencia, importación, elección determinista, atribución y uso real desde audio.ts (prepararAudio).
 * Sin red: carpetas temporales y dobles. Fallan sin el módulo (no hay nada que importar ni elegir) y pasan con él.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { agregarPistaLocal, archivoDePista, atribucionCorta, conAtribucion, LIMITE_TEXTO_RED, opcionMusicaBiblioteca, ANIMOS_MUSICA, agregarAtribucion, agregarAtribucionDeVideo, atribucionPara, bibliotecaMusicaActiva, guardarAtribucionVideo, resumenAusencias, resumenImportacion, buscarPistas, detectarAusencias, elegirPista, guardarIndiceMusica, importarCarpeta, importarPista, indiceVacio, leerIndiceMusica, motivoInutilizable, type DatosPista, type IndiceMusica, type PistaMusica } from "../src/runner/produccion/bibliotecaMusica";
import { prepararAudio, pedidoDeMusica, gananciaDeMusica, gananciaMusicaMedida, GANANCIA_MUSICA, type AudioProduccion, type MedidorAudio } from "../src/runner/produccion/audio";
import { textoDeCanal } from "../src/publicaciones";
import type { Guion } from "../src/runner/guion";
import type { Biblia, Secciones } from "../src/runner/produccion/biblia";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "pradera-musica-"));
const AHORA = () => new Date("2026-11-28T12:00:00Z");
const base = (o: Partial<DatosPista> = {}): DatosPista => ({ archivo: "a.mp3", titulo: "Amanecer", autor: "Kevin MacLeod", fuente: "incompetech", licencia: "cc-by-4.0", urlOrigen: "https://incompetech.com/a", animo: ["Tranquilo"], tempo: 80, duracion: 120, ...o });
function indiceCon(...datos: DatosPista[]): IndiceMusica { return datos.reduce((i, d) => importarPista(i, d, AHORA).indice, indiceVacio()); }

test("importar: sin licencia o con licencia/fuente fuera de la lista no entra (motivo en español) y el índice no cambia", () => {
  const i = indiceVacio();
  assert.throws(() => importarPista(i, base({ licencia: "" })), /falta la licencia/);
  assert.throws(() => importarPista(i, base({ licencia: "all-rights-reserved" })), /licencia «all-rights-reserved» no está aprobada/);
  assert.throws(() => importarPista(i, base({ fuente: "soundcloud", licencia: "cc0" })), /fuente «soundcloud» no está aprobada/);
  assert.throws(() => importarPista(i, base({ fuente: "pixabay", licencia: "propia" })), /no corresponde a la fuente/);
  assert.throws(() => importarPista(i, base({ autor: "" })), /exige el autor/);
  assert.equal(i.pistas.length, 0);
});
test("importar: cc-by genera el texto de atribución con el formato pedido; las demás no exigen nada", () => {
  const { pista } = importarPista(indiceVacio(), base(), AHORA);
  assert.equal(pista.requiereAtribucion, true);
  assert.equal(pista.textoAtribucion, "Música: «Amanecer» de Kevin MacLeod (licencia CC BY 4.0) — https://incompetech.com/a");
  assert.equal(pista.fechaAlta, "2026-11-28"); assert.deepEqual(pista.animo, ["tranquilo"]);
  const px = importarPista(indiceVacio(), base({ fuente: "pixabay", licencia: "pixabay-content", autor: "Alguien" }), AHORA).pista;
  assert.equal(px.requiereAtribucion, false); assert.equal(px.textoAtribucion, "");
  assert.throws(() => importarPista(indiceCon(base()), base({ id: "otro" })), /ya está en el índice/);
  assert.throws(() => importarPista(indiceCon(base()), base({ archivo: "b.mp3" })), /ya existe una pista con el id/);
});
test("una pista sin licencia válida ya metida a mano en el índice tampoco se elige", () => {
  const bueno = importarPista(indiceVacio(), base({ archivo: "ok.mp3", titulo: "Bueno" }), AHORA).pista;
  const malo = { ...bueno, id: "malo", archivo: "m.mp3", titulo: "Malo", licencia: "" } as unknown as PistaMusica, soundcloud = { ...bueno, id: "sc", archivo: "s.mp3", fuente: "soundcloud" } as unknown as PistaMusica;
  const ind: IndiceMusica = { ...indiceVacio(), pistas: [malo, soundcloud] };
  assert.equal(elegirPista(ind, { animo: ["tranquilo"] }), undefined); assert.ok(motivoInutilizable(malo)); assert.equal(buscarPistas(ind).length, 0);
  assert.equal(elegirPista({ ...ind, pistas: [malo, soundcloud, bueno] })?.id, bueno.id);
});
test("atribución: aparece una vez solo cuando la licencia la exige; sin obligación no agrega nada", () => {
  const cc = importarPista(indiceVacio(), base(), AHORA).pista, propia = importarPista(indiceVacio(), base({ fuente: "ace-step-local", licencia: "propia", autor: "" }), AHORA).pista;
  const t1 = agregarAtribucion("Mi video #pradera", cc);
  assert.equal(t1, `Mi video #pradera\n\n${cc.textoAtribucion}`);
  assert.equal(agregarAtribucion(t1, cc), t1, "sin duplicar");
  assert.equal(agregarAtribucion("Mi video", propia), "Mi video"); assert.equal(atribucionPara(propia), "");
  assert.equal(agregarAtribucion("", cc), cc.textoAtribucion);
});
test("elección: mismo pedido e índice = misma pista; la semilla explícita puede cambiarla; el orden del índice no importa", () => {
  const ind = indiceCon(...["a", "b", "c", "d", "e", "f"].map(x => base({ archivo: `${x}.mp3`, titulo: `Pista ${x}`, autor: "A", animo: ["tranquilo"] })));
  assert.equal(elegirPista(ind, { animo: ["tranquilo"] })?.id, "pista-a", "sin semilla manda el id");
  for (let k = 0; k < 5; k++) assert.equal(elegirPista(ind, { animo: ["tranquilo"], semilla: "run-1" })?.id, elegirPista(ind, { animo: ["tranquilo"], semilla: "run-1" })?.id);
  const elegidas = new Set(["run-1", "run-2", "run-3", "run-4", "run-5", "run-6"].map(s => elegirPista(ind, { animo: ["tranquilo"], semilla: s })?.id));
  assert.ok(elegidas.size > 1, `la semilla varía: ${[...elegidas].join(",")}`);
  const a = buscarPistas(ind, { semilla: "x" }).map(r => r.pista.id), b = buscarPistas({ ...ind, pistas: [...ind.pistas].reverse() }, { semilla: "x" }).map(r => r.pista.id);
  assert.deepEqual(a, b, "orden estable aunque cambie el orden del índice");
});
test("filtros por ánimo, tempo y duración; el ánimo ordena por puntaje", () => {
  const ind = indiceCon(base({ archivo: "1.mp3", titulo: "Uno", animo: ["tranquilo"], tempo: 70, duracion: 60 }), base({ archivo: "2.mp3", titulo: "Dos", animo: ["epico", "tranquilo"], tempo: 120, duracion: 200 }), base({ archivo: "3.mp3", titulo: "Tres", animo: ["epico"], tempo: 150, duracion: 300 }), base({ archivo: "4.mp3", titulo: "Cuatro", animo: [], tempo: undefined, duracion: undefined }));
  const ids = (p: Parameters<typeof buscarPistas>[1]) => buscarPistas(ind, p).map(r => r.pista.id);
  assert.deepEqual(ids({ animo: ["épico", "tranquilo"] }).slice(0, 1), ["dos"], "más ánimos coincidentes primero (con tildes y mayúsculas)");
  assert.deepEqual(ids({ tempoMin: 100 }), ["dos", "tres"]); assert.deepEqual(ids({ tempoMax: 100 }), ["uno"]); assert.deepEqual(ids({ tempoMin: 100, tempoMax: 130 }), ["dos"]);
  assert.deepEqual(ids({ duracionMin: 150 }), ["dos", "tres"]); assert.deepEqual(ids({ duracionMin: 999 }), []);
  assert.equal(ids({}).length, 4);
});
test("índice vacío (o ausente o roto en disco): sin música y sin excepción", () => {
  assert.equal(elegirPista(indiceVacio(), { animo: ["tranquilo"] }), undefined); assert.deepEqual(buscarPistas(indiceVacio()), []);
  const d = tmp(); assert.deepEqual(leerIndiceMusica(d).pistas, []);
  fs.mkdirSync(path.join(d, "musica")); fs.writeFileSync(path.join(d, "musica", "indice.json"), "{roto"); assert.deepEqual(leerIndiceMusica(d).pistas, []);
});
test("disco: el índice se guarda y se relee igual (musica/indice.json)", () => {
  const d = tmp(), ind = indiceCon(base()); guardarIndiceMusica(d, ind);
  assert.ok(fs.existsSync(path.join(d, "musica", "indice.json"))); assert.deepEqual(leerIndiceMusica(d), ind);
});
test("detector de ausencias e importación de una carpeta ACE-Step: entra como propia, lo que falta se lista y NO se inventa", () => {
  const d = tmp(), carpeta = tmp();
  fs.writeFileSync(path.join(carpeta, "brisa.mp3"), "x"); fs.writeFileSync(path.join(carpeta, "brisa.json"), JSON.stringify({ titulo: "Brisa", animo: ["Calma"], tempo: 90, duracion: 100 }));
  fs.writeFileSync(path.join(carpeta, "sin_ficha.wav"), "x"); fs.writeFileSync(path.join(carpeta, "notas.txt"), "no es audio");
  const r = importarCarpeta(d, carpeta, indiceVacio(), AHORA);
  assert.deepEqual(r.importadas, ["brisa", "sin-ficha"]);
  const sf = r.indice.pistas.find(p => p.id === "sin-ficha")!;
  assert.equal(sf.fuente, "ace-step-local"); assert.equal(sf.licencia, "propia"); assert.equal(sf.requiereAtribucion, false); assert.deepEqual(sf.animo, []); assert.equal(sf.tempo, undefined); assert.equal(sf.duracion, undefined);
  assert.deepEqual(r.pendientes, [{ id: "sin-ficha", falta: ["animo", "tempo", "duracion"] }]);
  assert.ok(fs.existsSync(path.join(d, "musica", "brisa.mp3")), "se copia a musica/");
  assert.equal(importarCarpeta(d, carpeta, r.indice, AHORA).importadas.length, 0, "reimportar no duplica");
  fs.rmSync(path.join(d, "musica", "sin_ficha.wav")); fs.writeFileSync(path.join(d, "musica", "huerfana.ogg"), "x");
  const au = detectarAusencias(d, r.indice);
  assert.deepEqual(au.sinArchivo, ["sin-ficha"]); assert.deepEqual(au.sinRegistrar, ["huerfana.ogg"]); assert.deepEqual(au.incompletas, [{ id: "sin-ficha", falta: ["animo", "tempo", "duracion"] }]);
});

// ---- uso real desde audio.ts
const b = { id: "t", aspecto: "9:16", serie: "don-mario",
  historia: { reparto: [{ id: "n", nombre: "N", tipo: "personaje", rol: "p", descripcion: "x" }] },
  escenas: { escenas: [1, 2].map(n => ({ n, beat: n === 1 ? "gancho" : "cierre", duracion: 4, lugar: "l", sujetos: ["n"], accion: "a", interaccion: "", voz: { quien: "n", texto: "hola" } })) },
  arte: { personajes: [] }, sonido: { voces: [], sfx: [], musica: { genero: "lofi", descripcion: "lofi suave", curva: [{ escena: 1, energia: "baja" }, { escena: 2, energia: "baja" }] } },
} as unknown as Biblia & Secciones;
const guion = { estilo: "neon", fps: 30, escenas: [1, 2].map(() => ({ formato: "simulacion", dur: 4, datos: { idea: "x", codigo: "ctx.fillRect(0,0,1,1)", estilo: "2d" } })) } as unknown as Guion;
const correr = (audio: AudioProduccion) => prepararAudio(b, guion, { audio, vozSegProvisional: [4, 4] });

test("audio.ts: con pista usable la música sale de la biblioteca, con su atribución en los créditos y sin pagar composición", async () => {
  const d = tmp(); fs.mkdirSync(path.join(d, "musica")); fs.writeFileSync(path.join(d, "musica", "a.mp3"), "x");
  const ind = indiceCon(base({ animo: ["tranquilo"], duracion: 120 }));
  let compuestas = 0;
  const r = await correr({ bibliotecaMusica: { indice: ind, dir: d, semilla: "run-1" }, musica: async () => { compuestas++; return { archivo: "eleven.mp3" }; } });
  assert.equal(r.pistas.musica, path.join(d, "musica", "a.mp3")); assert.equal(compuestas, 0);
  assert.equal(r.pistaBiblioteca?.id, "amanecer");
  assert.ok(r.creditos.some(c => c.includes("Música: «Amanecer» de Kevin MacLeod (licencia CC BY 4.0)")), r.creditos.join(" | "));
  assert.ok(!r.creditos.some(c => /ElevenLabs Music/.test(c)));
  assert.deepEqual(r.avisos, []);
  assert.deepEqual(pedidoDeMusica(b, [{ ini: 0, dur: 4 }, { ini: 4, dur: 4 }], 8, "s").animo.slice(0, 1), ["tranquilo"]);
});
test("audio.ts: índice vacío, pista corta o archivo ausente = aviso y sigue como antes (sin música de biblioteca, nunca falla)", async () => {
  const d = tmp();
  const vacio = await correr({ bibliotecaMusica: { indice: indiceVacio(), dir: d } });
  assert.equal(vacio.pistas.musica, undefined); assert.ok(vacio.avisos.some(a => /biblioteca de música no tiene una pista usable/.test(a)), vacio.avisos.join("|")); assert.equal(vacio.pistaBiblioteca, undefined);
  const corta = await correr({ bibliotecaMusica: { indice: indiceCon(base({ duracion: 2 })), dir: d } });
  assert.equal(corta.pistas.musica, undefined);
  const ausente = await correr({ bibliotecaMusica: { indice: indiceCon(base()), dir: d } });
  assert.equal(ausente.pistas.musica, undefined); assert.ok(ausente.avisos.some(a => /no está en disco/.test(a)));
  const cae = await correr({ bibliotecaMusica: { indice: indiceVacio(), dir: d }, musica: async () => ({ archivo: "eleven.mp3" }) });
  assert.equal(cae.pistas.musica, "eleven.mp3", "sin pista usable se compone como antes");
  assert.ok(cae.creditos.some(c => /ElevenLabs Music/.test(c)));
});

// ---- segunda vuelta: vocabulario fijo, bucle, nivel medido, activación por defecto, atribución de punta a punta
test("importar: el ánimo se valida contra el vocabulario fijo (ANIMOS_MUSICA); con tildes y mayúsculas entra", () => {
  assert.deepEqual([...ANIMOS_MUSICA], ["tranquilo", "calma", "suave", "neutro", "alegre", "calido", "epico", "energico"]);
  assert.throws(() => importarPista(indiceVacio(), base({ animo: ["melancólico"] })), /ánimo fuera del vocabulario \(«melancolico»\)/);
  assert.deepEqual(importarPista(indiceVacio(), base({ animo: ["Épico", "CÁLIDO"] }), AHORA).pista.animo, ["epico", "calido"]);
});
test("importar carpeta: un ánimo fuera del vocabulario no se inventa ni frena la importación: entra sin él y queda pendiente con su motivo", () => {
  const d = tmp(), carpeta = tmp();
  fs.writeFileSync(path.join(carpeta, "x.mp3"), "x"); fs.writeFileSync(path.join(carpeta, "x.json"), JSON.stringify({ animo: ["calma", "melancólico"], tempo: 90, duracion: 100 }));
  const r = importarCarpeta(d, carpeta, indiceVacio(), AHORA);
  assert.deepEqual(r.indice.pistas[0].animo, ["calma"]); assert.deepEqual(r.pendientes, [{ id: "x", falta: ["animo «melancólico» fuera del vocabulario"] }]);
  assert.match(resumenImportacion(r), /Importadas: 1 \(x\)\.[\s\S]*Pendientes de decisión humana: x → falta animo «melancólico» fuera del vocabulario/);
  const au = resumenAusencias(detectarAusencias(d, r.indice), r.indice.pistas.length);
  assert.match(au, /Pistas en el índice: 1\./); assert.match(au, /Todas las pistas tienen su archivo\./);
});

const bLargo = b, guionLargo = { estilo: "neon", fps: 30, escenas: [1, 2].map(() => ({ formato: "simulacion", dur: 10, datos: { idea: "x", codigo: "ctx.fillRect(0,0,1,1)", estilo: "2d" } })) } as unknown as Guion;
const voz = async (lineas: unknown[]) => ({ archivos: lineas.map((_, i) => `voz-${i + 1}.mp3`), duraciones: lineas.map(() => 10) });
function conPista(duracion: number, extra: Partial<DatosPista> = {}) { const d = tmp(); fs.mkdirSync(path.join(d, "musica")); fs.writeFileSync(path.join(d, "musica", "a.mp3"), "x"); return { d, ind: indiceCon(base({ duracion, ...extra })) }; }

test("pista más corta que el video: se usa y se repite en bucle (el montaje ya repite el archivo corto y apaga con fundido de salida); avisa; una de menos de 10 s no", async () => {
  const { d, ind } = conPista(12);
  const r = await prepararAudio(bLargo, guionLargo, { audio: { voz, bibliotecaMusica: { indice: ind, dir: d } }, vozSegProvisional: [10, 10] });
  assert.equal(r.pistas.musica, path.join(d, "musica", "a.mp3"));
  assert.ok(r.avisos.some(a => /dura 12 s y el video 20 s: se repite en bucle con fundido de salida/.test(a)), r.avisos.join("|"));
  const corta = conPista(6), r2 = await prepararAudio(bLargo, guionLargo, { audio: { voz, bibliotecaMusica: { indice: corta.ind, dir: corta.d } }, vozSegProvisional: [10, 10] });
  assert.equal(r2.pistas.musica, undefined);
  // a igual ánimo gana la que cubre el video entero
  const ind2 = indiceCon(base({ archivo: "a.mp3", titulo: "Corta", duracion: 12, animo: ["tranquilo"] }), base({ archivo: "b.mp3", titulo: "Larga", duracion: 60, animo: ["tranquilo"] }));
  assert.equal(elegirPista(ind2, { animo: ["tranquilo"], duracionMin: 10, duracionObjetivo: 17 })?.id, "larga");
});
test("nivel: la pista de biblioteca pasa por la MISMA medición contra la voz que la música generada (gananciaMusicaMedida), no por la ganancia fija", async () => {
  const { d, ind } = conPista(120);
  const medidor: MedidorAudio = { nivel: async p => (p.some(x => x.file.startsWith("voz-")) ? -16 : -14), efecto: async () => undefined };
  const r = await prepararAudio(bLargo, guionLargo, { audio: { voz, bibliotecaMusica: { indice: ind, dir: d, medidor } }, vozSegProvisional: [10, 10] });
  const esperada = gananciaDeMusica(-16, -14);
  assert.notEqual(esperada, GANANCIA_MUSICA);
  assert.equal((r.audio.musica as { ganancia: number }).ganancia, esperada);
  assert.equal((r.audio.musica as { ganancia: number }).ganancia, await gananciaMusicaMedida(medidor, ["voz-1.mp3"], "x.mp3"), "es el cálculo compartido");
  const sin = await prepararAudio(bLargo, guionLargo, { audio: { voz, bibliotecaMusica: { indice: ind, dir: d } }, vozSegProvisional: [10, 10] });
  assert.equal((sin.audio.musica as { ganancia: number }).ganancia, GANANCIA_MUSICA, "sin medidor, la de siempre");
});
test("activación por defecto: con alguna pista usable la biblioteca entra sola; musicaBiblioteca «no» la apaga; índice vacío = comportamiento actual exacto", async () => {
  const d = tmp(), ind = indiceCon(base());
  assert.ok(bibliotecaMusicaActiva(ind, d, undefined, "run"));
  assert.equal(bibliotecaMusicaActiva(ind, d, "no"), undefined); assert.equal(bibliotecaMusicaActiva(ind, d, "No"), undefined);
  assert.equal(bibliotecaMusicaActiva(indiceVacio(), d, undefined), undefined);
  assert.equal(bibliotecaMusicaActiva({ ...indiceVacio(), pistas: [{ ...ind.pistas[0], licencia: "" } as unknown as PistaMusica] }, d, undefined), undefined, "solo pistas inutilizables = como vacío");
  const gen = (): AudioProduccion => ({ musica: async () => ({ archivo: "eleven.mp3" }) });
  const antes = await prepararAudio(b, guion, { audio: gen(), vozSegProvisional: [4, 4] });
  const activa = bibliotecaMusicaActiva(indiceVacio(), d, undefined, "run");
  const despues = await prepararAudio(b, guion, { audio: { ...gen(), ...(activa ? { bibliotecaMusica: activa } : {}) }, vozSegProvisional: [4, 4] });
  assert.deepEqual(despues, antes, "idéntico, sin avisos ni pistas nuevas");
  assert.equal(despues.pistaBiblioteca, undefined);
});
test("atribución de punta a punta: pista CC BY elegida → créditos y texto del canal con la línea UNA sola vez; sin obligación no cambia nada", async () => {
  const { d, ind } = conPista(120), video = path.join(d, "final.mp4"); fs.writeFileSync(video, "mp4");
  const r = await prepararAudio(bLargo, guionLargo, { audio: { voz, bibliotecaMusica: { indice: ind, dir: d } }, vozSegProvisional: [10, 10] });
  const linea = "Música: «Amanecer» de Kevin MacLeod (licencia CC BY 4.0) — https://incompetech.com/a";
  assert.equal(r.pistaBiblioteca?.atribucion, linea); assert.ok(r.creditos.includes(`${linea}.`));
  guardarAtribucionVideo(video, r.pistaBiblioteca!.atribucion);
  const pieza = { texto: "Lunita explica una API #ia", textos: undefined, destinos: undefined };
  for (const red of ["linkedin", "instagram", "tiktok", "youtube"] as const) {
    const t = agregarAtribucionDeVideo(textoDeCanal(pieza, red), video);
    assert.equal(t.split(linea).length - 1, 1, `${red}: la línea una sola vez`); assert.ok(t.startsWith("Lunita explica una API #ia\n\n"));
    assert.equal(agregarAtribucionDeVideo(t, video), t, `${red}: reaplicar no duplica`);
  }
  assert.equal(agregarAtribucionDeVideo("texto", path.join(d, "otro.mp4")), "texto", "video sin atribución: intacto");
  guardarAtribucionVideo(video, ""); assert.equal(agregarAtribucionDeVideo("texto", video), "texto", "pista sin obligación (o sin biblioteca): se borra el archivo y no agrega nada");
  const propia = conPista(120, { fuente: "ace-step-local", licencia: "propia", autor: "", urlOrigen: "" }), r3 = await prepararAudio(bLargo, guionLargo, { audio: { voz, bibliotecaMusica: { indice: propia.ind, dir: propia.d } }, vozSegProvisional: [10, 10] });
  assert.equal(r3.pistaBiblioteca?.atribucion, "");
});

// ---- ronda de corrección (QA, Homura, seguridad)
const PISTA_OK = () => importarPista(indiceVacio(), base({ archivo: "ok.mp3", titulo: "Buena", animo: ["tranquilo"] }), AHORA).pista;
test("índice con entradas basura ([null,\"x\",5,{}]): ni leer, ni activar, ni elegir, ni revisar lanzan; la pista buena sigue sirviendo y la basura se lista y se conserva al guardar", () => {
  const d = tmp(), buena = PISTA_OK(), sinAnimo = { ...buena, id: "sin-animo", archivo: "s.mp3", titulo: "Sin ánimo", animo: undefined, tempo: "rápido" };
  fs.mkdirSync(path.join(d, "musica")); fs.writeFileSync(path.join(d, "musica", "indice.json"), JSON.stringify({ formato: "pradera.musica/1", pistas: [null, "x", 5, {}, buena, sinAnimo] }));
  const ind = leerIndiceMusica(d);
  assert.deepEqual(ind.pistas.map(p => p.id), ["buena", "sin-animo"]); assert.deepEqual(ind.descartadas?.map(x => x.posicion), [0, 1, 2, 3]);
  assert.ok(bibliotecaMusicaActiva(ind, d, undefined, "run"), "1 mala no apaga las buenas");
  assert.equal(elegirPista(ind, { animo: ["tranquilo"] })?.id, "buena");
  assert.equal(ind.pistas[1].animo.length, 0); assert.equal(ind.pistas[1].tempo, undefined, "campos mal tipados se normalizan");
  const au = detectarAusencias(d, ind);
  assert.deepEqual(au.ilegibles, [0, 1, 2, 3]); assert.ok(au.incompletas.some(x => x.id === "sin-animo" && x.falta.includes("animo")));
  assert.match(resumenAusencias(au, ind.pistas.length), /Entradas ilegibles del índice \(posición\): 0, 1, 2, 3\./);
  // los mismos objetos crudos, sin pasar por leerIndiceMusica (índice armado a mano en memoria)
  const crudo = { formato: "pradera.musica/1", pistas: [null, "x", 5, {}, buena] } as unknown as IndiceMusica;
  assert.equal(elegirPista(crudo)?.id, "buena"); assert.ok(bibliotecaMusicaActiva(crudo, d, undefined)); assert.deepEqual(detectarAusencias(d, crudo).ilegibles, [0, 1, 2, 3]);
  assert.equal(bibliotecaMusicaActiva({ formato: "pradera.musica/1", pistas: [null, 5] } as unknown as IndiceMusica, d, undefined), undefined, "solo basura = como vacío");
  guardarIndiceMusica(d, ind);
  const guardado = JSON.parse(fs.readFileSync(path.join(d, "musica", "indice.json"), "utf8")).pistas as unknown[];
  assert.equal(guardado.length, 6); assert.ok(guardado.includes("x") && guardado.includes(5) && guardado.includes(null), "guardar no borra lo que alguien editó a mano");
});
test("seguridad B4: el archivo de una pista debe quedar dentro de <dir>/musica/: ruta absoluta, unidad, UNC o «..» = pista inutilizable con motivo", () => {
  const d = tmp(), buena = PISTA_OK();
  for (const archivo of ["../secreto.mp3", "sub/../../x.mp3", "..\\x.mp3", "/etc/pasa.mp3", "C:\\Windows\\a.mp3", "c:a.mp3", "//srv/share/a.mp3"]) {
    assert.ok(motivoInutilizable({ ...buena, archivo }), archivo);
    assert.throws(() => importarPista(indiceVacio(), base({ archivo })), /No se puede importar/, archivo);
    assert.throws(() => archivoDePista(d, { archivo }), /carpeta de música/, archivo);
    assert.equal(elegirPista({ ...indiceVacio(), pistas: [{ ...buena, archivo }] }), undefined, `${archivo}: no se elige`);
  }
  assert.equal(archivoDePista(d, { archivo: "sub/a.mp3" }), path.join(path.resolve(d), "musica", "sub", "a.mp3"));
  const mezcla: IndiceMusica = { ...indiceVacio(), pistas: [{ ...buena, id: "mala", archivo: "../x.mp3" }, buena] };
  assert.equal(elegirPista(mezcla)?.id, "buena", "la mala se salta sola");
  assert.deepEqual(detectarAusencias(d, mezcla).inutilizables.map(x => x.id), ["mala"]);
});
test("seguridad B5: atribucionPara regenera SIEMPRE la línea desde los campos normalizados (una línea; nunca el textoAtribucion del índice)", () => {
  const buena = PISTA_OK();
  const hostil = { ...buena, titulo: "Ti\ntulo\r\n# inyectado", autor: "Au\ntor", urlOrigen: "https://x.test/\npaso", textoAtribucion: "TEXTO FALSO\nsegunda línea", requiereAtribucion: false } as PistaMusica;
  const a = atribucionPara(hostil);
  assert.ok(!/[\r\n]/.test(a), "una sola línea"); assert.ok(!a.includes("TEXTO FALSO"));
  assert.equal(a, "Música: «Ti tulo # inyectado» de Au tor (licencia CC BY 4.0) — https://x.test/ paso", "regenerada; la licencia manda, no el flag del índice");
  assert.equal(atribucionPara({ ...buena, licencia: "propia", fuente: "propia", requiereAtribucion: true, textoAtribucion: "algo" } as PistaMusica), "", "sin CC BY no hay línea aunque el índice diga que sí");
  assert.equal(agregarAtribucion("Hola", hostil), `Hola\n\n${a}`);
});
test("atribución por canal: línea completa si cabe; si no, la forma corta sin url; si ni así, el texto queda intacto y hay aviso (Threads 500, Instagram 2200, LinkedIn 3000)", () => {
  const cc = PISTA_OK(), larga = atribucionPara(cc), corta = atribucionCorta(larga);
  assert.equal(corta, "Música: «Buena» de Kevin MacLeod, CC BY 4.0"); assert.ok(larga.length > corta.length);
  assert.deepEqual(Object.entries(LIMITE_TEXTO_RED).filter(([r]) => ["threads", "instagram", "linkedin"].includes(r)).map(([, n]) => n).sort((x, y) => x - y), [500, 2200, 3000]);
  const largoDe = (t: string) => [...t].length;
  for (const red of ["linkedin", "instagram", "tiktok", "youtube", "facebook"]) {
    const r = conAtribucion("Texto corto de la pieza.", larga, LIMITE_TEXTO_RED[red], red);
    assert.equal(r.forma, "larga", red); assert.equal(r.texto, `Texto corto de la pieza.\n\n${larga}`); assert.equal(r.aviso, undefined);
  }
  // Threads con 440 caracteres: la completa (ya ~+100) no cabe, la corta sí
  const t440 = "a".repeat(440), rt = conAtribucion(t440, larga, LIMITE_TEXTO_RED.threads, "Threads");
  assert.equal(rt.forma, "corta"); assert.equal(rt.texto, `${t440}\n\n${corta}`); assert.ok(largoDe(rt.texto) <= 500); assert.ok(!rt.texto.includes(larga));
  assert.equal(conAtribucion(rt.texto, larga, 500, "Threads").texto, rt.texto, "idempotente también con la forma corta");
  // Threads con 495: ni la corta cabe → texto INTACTO + aviso en español (no se recorta nada)
  const t495 = "b".repeat(495), rn = conAtribucion(t495, larga, 500, "Threads");
  assert.equal(rn.texto, t495); assert.equal(rn.forma, undefined); assert.match(rn.aviso!, /no cabe en el límite de 500 caracteres de Threads.*no se recortó nada/);
  // el mismo texto largo sí cabe en Instagram y LinkedIn (límites mayores)
  assert.equal(conAtribucion(t495, larga, LIMITE_TEXTO_RED.instagram, "Instagram").forma, "larga");
  assert.equal(conAtribucion(t495, larga, LIMITE_TEXTO_RED.linkedin, "LinkedIn").forma, "larga");
  assert.equal(conAtribucion("sin límite", larga).forma, "larga"); assert.equal(conAtribucion("x", "").texto, "x");
});
test("Homura: texto editado en la ficha → el cuadro de confirmación (mismo código que el envío) lo muestra con la atribución UNA sola vez; Threads justo → aviso, no se recorta", async () => {
  const { FlowRunner } = await import("../src/runner/engine");
  const linea = atribucionPara(PISTA_OK());
  const bot = { id: "can", name: "Canelo" }, runner: any = Object.create(FlowRunner.prototype);
  Object.assign(runner, { store: { bot: () => bot, gruposCuentas: [] }, publicaciones: { lista: () => [] } });
  const pieza = (textos: Record<string, string>, extra: object = {}) => ({ botId: "can", texto: "texto de plantilla", textos, destinos: undefined, medios: [], atribucionMusica: linea, ...extra });
  for (const red of ["linkedin", "instagram", "tiktok", "youtube"]) {
    const d = runner.datosEnvioManual(pieza({ [red]: "TEXTO QUE EDITÉ EN LA FICHA" }), red);
    assert.equal(d.texto, `TEXTO QUE EDITÉ EN LA FICHA\n\n${linea}`, red); assert.equal(d.aviso, undefined);
    assert.equal(d.texto.split(linea).length - 1, 1, `${red}: una sola vez`);
    const otra = runner.datosEnvioManual(pieza({ [red]: d.texto }), red).texto;
    assert.equal(otra, d.texto, `${red}: reabrir el cuadro con el texto ya completo no duplica`);
  }
  const th = runner.datosEnvioManual(pieza({ threads: "c".repeat(440) }), "threads");
  assert.ok(th.texto.endsWith("CC BY 4.0") && !th.texto.includes(linea) && [...th.texto].length <= 500, "forma corta");
  const justo = runner.datosEnvioManual(pieza({ threads: "d".repeat(497) }), "threads");
  assert.equal(justo.texto, "d".repeat(497)); assert.match(justo.aviso, /Threads/);
  assert.equal(runner.datosEnvioManual({ ...pieza({}), atribucionMusica: undefined }, "linkedin").texto, "texto de plantilla", "sin atribución: nada cambia");
});
test("musica «no» en la tarjeta apaga también la biblioteca; musicaBiblioteca «no» también; sin ninguna, el índice con pistas la activa", () => {
  const d = tmp(), ind = indiceCon(base());
  assert.equal(opcionMusicaBiblioteca({ musica: "no" }), "no"); assert.equal(opcionMusicaBiblioteca({ musica: " No " }), "no"); assert.equal(opcionMusicaBiblioteca({ musicaBiblioteca: "no" }), "no");
  assert.equal(bibliotecaMusicaActiva(ind, d, opcionMusicaBiblioteca({ musica: "no" })), undefined);
  assert.equal(bibliotecaMusicaActiva(ind, d, opcionMusicaBiblioteca({ musica: "no", musicaBiblioteca: "si" })), undefined, "musica no manda");
  assert.ok(bibliotecaMusicaActiva(ind, d, opcionMusicaBiblioteca({ musica: "si" }))); assert.ok(bibliotecaMusicaActiva(ind, d, opcionMusicaBiblioteca({})));
});
test("agregar pista con licencia (comando): valida ANTES de copiar, copia a musica/, CC BY exige autor y genera la atribución; sin red", () => {
  const d = tmp(), origen = path.join(tmp(), "Mi Cancion.mp3"); fs.writeFileSync(origen, "audio");
  assert.throws(() => agregarPistaLocal(d, indiceVacio(), origen, { titulo: "X", autor: "", fuente: "incompetech", licencia: "cc-by-4.0" }), /exige el autor/);
  assert.throws(() => agregarPistaLocal(d, indiceVacio(), origen, { titulo: "X", autor: "A", fuente: "soundcloud", licencia: "cc0" }), /no está aprobada/);
  assert.throws(() => agregarPistaLocal(d, indiceVacio(), origen, { titulo: "X", autor: "A", fuente: "pixabay", licencia: "pixabay-content", animo: ["triste"] }), /fuera del vocabulario/);
  assert.ok(!fs.existsSync(path.join(d, "musica", "Mi Cancion.mp3")), "no se copió nada si no valida");
  assert.throws(() => agregarPistaLocal(d, indiceVacio(), path.join(d, "nada.mp3"), { titulo: "X", autor: "A", fuente: "pixabay", licencia: "pixabay-content" }), /No existe/);
  assert.throws(() => agregarPistaLocal(d, indiceVacio(), path.join(tmp(), "doc.txt"), { titulo: "X", autor: "A", fuente: "pixabay", licencia: "pixabay-content" }), /no es un audio admitido/);
  const r = agregarPistaLocal(d, indiceVacio(), origen, { titulo: "Mi canción", autor: "Alguien", fuente: "incompetech", licencia: "cc-by-4.0", urlOrigen: "https://incompetech.com/m", animo: ["Épico"], tempo: 100, duracion: 90 }, AHORA);
  assert.equal(r.pista.archivo, "Mi Cancion.mp3"); assert.ok(fs.existsSync(path.join(d, "musica", "Mi Cancion.mp3")));
  assert.equal(atribucionPara(r.pista), "Música: «Mi canción» de Alguien (licencia CC BY 4.0) — https://incompetech.com/m");
  assert.deepEqual(r.pista.animo, ["epico"]); assert.equal(elegirPista(r.indice, { animo: ["epico"], duracionMin: 60 })?.id, "mi-cancion");
  assert.throws(() => agregarPistaLocal(d, r.indice, origen, { titulo: "Otra", autor: "A", fuente: "pixabay", licencia: "pixabay-content" }), /ya está en el índice/);
  const huerfano = path.join(tmp(), "Hay.mp3"); fs.writeFileSync(huerfano, "x"); fs.writeFileSync(path.join(d, "musica", "Hay.mp3"), "otro");
  assert.throws(() => agregarPistaLocal(d, indiceVacio(), huerfano, { titulo: "Hay", autor: "A", fuente: "pixabay", licencia: "pixabay-content" }), /Ya hay un archivo/);
});
test("producción con índice basura: prepararAudio sigue (la pista buena suena; sin pista buena, como antes)", async () => {
  const d = tmp(); fs.mkdirSync(path.join(d, "musica")); fs.writeFileSync(path.join(d, "musica", "a.mp3"), "x");
  const buena = importarPista(indiceVacio(), base({ duracion: 120 }), AHORA).pista;
  const mezcla = { formato: "pradera.musica/1", pistas: [null, "x", 5, {}, buena] } as unknown as IndiceMusica;
  const r = await prepararAudio(bLargo, guionLargo, { audio: { voz, bibliotecaMusica: bibliotecaMusicaActiva(mezcla, d, undefined, "run")! }, vozSegProvisional: [10, 10] });
  assert.equal(r.pistaBiblioteca?.id, "amanecer");
});
