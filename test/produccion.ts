/**
 * Pipeline de producción de video, fase 1 (2026-11-21): biblia del episodio, cadena de 5 directores con nota de vuelta, biblioteca de personajes y
 * mundos, animatic, crítico ciego con umbral (y sin visión) y producción en paralelo con un animador doble. Sin red ni IA real: modelos simulados.
 */
import { MAX_CORRECCIONES_JUEZ } from "../src/runner/veredicto";
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { catalogo, validarGuion, compilarGuion } from "../src/runner/guion";
import type { NivelDirector } from "../src/runner/director";
import {
  DIRECTORES, jsonTolerante, parsearRespuesta, validarHistoria, validarEscenas, validarArte, validarCamara, validarSonidoBiblia, validarBiblia, fuentesDelDossier, nuevaBiblia, bibliaCompleta,
  preproducir, revisarDesde, nuevoPresupuesto, promptSistemaProduccion,
  BibliotecaProduccion, FORMATO_PERSONAJE, ofertaPara, guardarDeBiblia, type PersonajeBib,
  guionAnimatic, vozSegAnimatic, reglasRitmo, hacerAnimatic, criticar, validarCritica, pasaPuerta, promptSistemaCritico, promptUsuarioCritico,
  specsDeEscenas, specAnimador, producir, enParalelo, FORMATO_SPEC_ESCENA, producirEpisodio, decidirPuerta, tecnicaDeEscena, MODELOS_3D, TECNICAS, TECNICAS_POR_DEFECTO, MAX_REMOTION, escenaRemotion, escenaDeClip,
  type Falla, type Biblia, type Director, type EscalerasProduccion, type Secciones, type MotorVideo, type VisionCritico, type AnimarEscena, type AnimarRemotion, type SpecEscenaAnimada,
} from "../src/runner/produccion";
import { skillsDeDirector, idsSkillsAnimacion } from "../src/agent/contextoCapacidades";
import { promptUsuarioSimulacion, pedidoDeSpec } from "../src/runner/simulacion";
import { promptRemotion } from "../src/runner/remotion";
import { promptUsuarioProduccion } from "../src/runner/produccion/cadena";
import { resumenRun } from "../webview/lienzo";
import { detailHtml } from "../webview/inspector";
import type { RunRecord } from "../src/types";
import { validarVeredicto, validarFallas, validarConfirmaciones, enrutar, verificar, textoParaResponsable, textoReforzado, redactarFalla, fallaDeRegla } from "../src/runner/produccion/veredicto";

const cat = catalogo();
import { DOSSIER, ENTRADA, HISTORIA, ESCENAS, ARTE, LUZ, CAMARA, SONIDO, BUENAS, ctxV, sec, bibliaLista, wavMudo } from "./fixtures-produccion";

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

// ---------------------------------------------------------------- validadores
test("Homura comparte el estado del corte en Canvas y Remotion", () => {
  const b = bibliaLista(), entrada = { ...ENTRADA, serie: "homura-noticias" };
  b.serie = entrada.serie;
  assert.match(promptUsuarioProduccion("historia", b, entrada), /decisión concreta/);
  assert.match(promptUsuarioProduccion("escenas", b, entrada), /enlaceSalida/);
  const enlaceSalida = { sujeto: "carpeta", estado: "pestaña roja a la derecha, abriéndose" };
  const escenas = structuredClone(b.escenas);
  escenas.escenas[0].enlaceSalida = enlaceSalida;
  escenas.escenas[1].enlaceSalida = enlaceSalida; // El siguiente plano cambia de sujeto.
  b.escenas = validarEscenas(escenas, b.historia, ctxV).valor!;
  const specs = specsDeEscenas(b, guionAnimatic(b));
  assert.ok(specAnimador(specs[0]).contexto?.includes("Último cuadro, entrega el gesto aquí: Carpeta — " + enlaceSalida.estado));
  assert.ok(promptRemotion(specs[1]).includes("Primer cuadro, retoma el gesto aquí: Carpeta — " + enlaceSalida.estado));
  assert.doesNotMatch(promptRemotion(specs[1]), /Último cuadro, entrega/);
  assert.equal(specs[2].contexto.continuidad, undefined);
  delete b.serie;
  assert.equal(specsDeEscenas(b, guionAnimatic(b))[0].contexto.continuidad, undefined);
});
test("validadores: la biblia buena pasa sección por sección y la entera valida", () => {
  const b = bibliaLista();
  assert.deepEqual(fuentesDelDossier(DOSSIER), [1, 2, 4, 5]);
  assert.equal(validarBiblia(JSON.parse(JSON.stringify(b)), ctxV).ok, true);
  assert.equal(validarBiblia(JSON.parse(JSON.stringify(b)), ctxV).completa, true);
});

test("historia: rechaza cifras que no están en el dossier y fuentes que no existen", () => {
  const v = validarHistoria({ ...HISTORIA, afirmaciones: [{ texto: "La licencia cuesta 75 dólares", fuentes: [3] }] }, ctxV);
  assert.equal(v.ok, false);
  assert.ok(v.errores.some(e => /75/.test(e) && /no aparece en el dossier/.test(e)), v.errores.join("|"));
  assert.ok(v.errores.some(e => /\[3\] no existen/.test(e)), v.errores.join("|"));
  assert.ok(!validarHistoria({ ...HISTORIA, tesis: { texto: HISTORIA.tesis.texto, fuentes: [] } }, ctxV).ok, "la tesis sin fuente no pasa");
});

test("escenas: en cada escena actúa alguien del reparto; voz que no cabe; giro obligatorio", () => {
  const h = validarHistoria(HISTORIA, ctxV).valor!;
  const malas = JSON.parse(JSON.stringify(ESCENAS));
  malas.escenas[1].sujetos = []; malas.escenas[2].sujetos = ["robot"]; malas.escenas[0].voz.texto = "una dos tres cuatro cinco seis siete ocho nueve"; malas.escenas[2].beat = "desarrollo";
  const v = validarEscenas(malas, h, ctxV);
  assert.equal(v.ok, false);
  for (const re of [/no puede estar vacío/, /«robot» no está/, /necesita 4.7 s .*dura 3 s/, /Falta el «giro»/]) assert.ok(v.errores.some(e => re.test(e)), `${re} · ${v.errores.join("|")}`);
});

test("arte: técnica no disponible, personaje sin diseño y biblioteca no ofrecida", () => {
  const s = sec(), malo = JSON.parse(JSON.stringify(ARTE));
  malo.tecnicas[0].elementos[0].tecnica = "clip-local"; malo.personajes = malo.personajes.slice(1); malo.personajes[0] = { id: "lupa", biblioteca: "monito" };
  const v = validarArte(malo, s.historia, s.escenas, { tecnicas: ["codigo", "kit"] });
  assert.equal(v.ok, false);
  for (const re of [/«clip-local» no está disponible/, /Falta el diseño de «carpeta»/, /«monito» no está entre los personajes/]) assert.ok(v.errores.some(e => re.test(e)), `${re} · ${v.errores.join("|")}`);
  assert.equal(validarArte({ ...malo, personajes: ARTE.personajes, tecnicas: ARTE.tecnicas }, s.historia, s.escenas, { tecnicas: ["codigo", "kit"] }).ok, true);
});

test("cámara y sonido: variedad de planos, sacudida única, curva plana y acción física sin efecto", () => {
  const s = sec(), cam = JSON.parse(JSON.stringify(CAMARA));
  for (const e of cam.escenas) { e.plano = "medio"; e.movimiento = "sacudida"; }
  const vc = validarCamara(cam, s.escenas);
  assert.ok(vc.errores.some(e => /solo 1 plano/.test(e)) && vc.errores.some(e => /sacudida/.test(e)) && vc.errores.some(e => /repiten el mismo plano/.test(e)), vc.errores.join("|"));
  const son = JSON.parse(JSON.stringify(SONIDO)); son.musica.curva.forEach((c: { energia: string }) => { c.energia = "media"; }); son.sfx = son.sfx.filter((x: { escena: number }) => x.escena !== 1);
  const vs = validarSonidoBiblia(son, s.escenas);
  assert.ok(vs.errores.some(e => /curva musical es plana/.test(e)) && vs.errores.some(e => /escenas 1.*acción física/.test(e)), vs.errores.join("|"));
});

test("respuesta real de un modelo: JSON con texto alrededor, bloque cercado, comas colgantes, saltos crudos y sección envuelta en su nombre", () => {
  assert.deepEqual(jsonTolerante('Aquí va:\n```json\n{"a": [1, 2,], "b": "linea\nnueva"}\n```\nListo.'), { a: [1, 2], b: "linea\nnueva" });
  assert.throws(() => jsonTolerante("no hay nada"));
  const envuelta = parsearRespuesta(JSON.stringify({ historia: HISTORIA }), "historia");
  assert.equal(validarHistoria(envuelta.seccion, ctxV).ok, true, "{historia:{…}} se desenvuelve");
  assert.equal(validarHistoria(parsearRespuesta(JSON.stringify({ seccion: { historia: HISTORIA } }), "historia").seccion, ctxV).ok, true);
  assert.equal(validarEscenas(parsearRespuesta(JSON.stringify({ seccion: ESCENAS }), "escenas").seccion, validarHistoria(HISTORIA, ctxV).valor!, ctxV).ok, true, "{escenas:[…]} NO se confunde con un envoltorio");
  assert.equal(parsearRespuesta('{"nota": {"texto": "no se puede filmar esto porque falta un sujeto"}}', "escenas").nota, "no se puede filmar esto porque falta un sujeto");
});

// ---------------------------------------------------------------- cadena
test("cadena completa: cinco directores en orden, cada uno recibe la biblia acumulada y entrega SU sección", async () => {
  const ll: Llamada[] = [];
  const r = await preproducir(ENTRADA, escaleras(ll), { reintentos: 1 });
  assert.equal(r.ok, true, r.avisos.join("|"));
  assert.deepEqual(ll.map(l => l.director), [...DIRECTORES]);
  assert.ok(bibliaCompleta(r.biblia)); assert.equal(r.biblia.version, 5); assert.equal(r.biblia.registro.length, 5);
  assert.ok(ll[0].prompt.includes("DOSSIER DE INVESTIGACIÓN") && !ll[0].prompt.includes("BIBLIA ACUMULADA"), "historia lee el dossier y no hay biblia todavía");
  assert.ok(ll[2].prompt.includes("BIBLIA ACUMULADA (historia, escenas)") && ll[2].prompt.includes("Una carpeta, una lupa"), "arte recibe historia + escenas");
  assert.ok(ll[4].prompt.includes("BIBLIA ACUMULADA (historia, escenas, arte, camara)"));
  assert.ok(!ll[3].prompt.includes("DOSSIER DE INVESTIGACIÓN"), "cámara no necesita el dossier entero");
  assert.deepEqual(r.llamadas, { historia: 1, escenas: 1, arte: 1, camara: 1, sonido: 1 });
});

test("una sección inválida vuelve con su motivo y el director reintenta", async () => {
  const ll: Llamada[] = [];
  const r = await preproducir(ENTRADA, escaleras(ll, (d, n) => (d === "camara" && n === 1 ? { seccion: { escenas: [] } } : { seccion: BUENAS[d] })), { reintentos: 1 });
  assert.equal(r.ok, true);
  const cams = ll.filter(l => l.director === "camara");
  assert.equal(cams.length, 2); assert.match(cams[1].prompt, /TU ENTREGA ANTERIOR NO PASÓ[\s\S]*una entrada por escena/);
});

test("nota de vuelta: escenas devuelve UNA nota a historia, historia corrige con la nota y escenas vuelve a trabajar; no hay segunda nota", async () => {
  const ll: Llamada[] = [], NOTA = "el reparto no puede actuar: agrega un objeto que se mueva entre lugares";
  const r = await preproducir(ENTRADA, escaleras(ll, (d, n) => {
    if (d === "escenas" && n === 1) return { nota: { texto: NOTA } };
    if (d === "escenas" && n === 2) return { nota: { texto: "otra nota más que no corresponde ya" } };          // segunda nota: no se acepta
    return { seccion: BUENAS[d] };
  }), { reintentos: 2 });
  assert.equal(r.ok, true, r.avisos.join("|"));
  assert.deepEqual(ll.map(l => l.director).slice(0, 5), ["historia", "escenas", "historia", "escenas", "escenas"]);
  assert.ok(ll[2].prompt.includes(`NOTA DEL Director de escenas (storyboard) PARA TI`) && ll[2].prompt.includes(NOTA), "historia recibe la nota");
  assert.match(ll[4].prompt, /Ya no puedes mandar notas/);
  assert.equal(r.biblia.notas.length, 1); assert.equal(r.biblia.notas[0].de, "escenas"); assert.equal(r.biblia.notas[0].para, "historia"); assert.equal(r.biblia.notas[0].atendida, true);
  assert.ok(r.biblia.registro.some(x => x.director === "historia" && /corrigió por la nota/.test(x.motivo ?? "")));
  assert.ok(!promptSistemaProduccion("historia").includes("NOTA DE VUELTA") && promptSistemaProduccion("arte").includes("NOTA DE VUELTA"), "el primero no tiene a quién devolver");
});

test("presupuesto de llamadas: al agotarse la cadena se detiene y dice qué faltó", async () => {
  const ll: Llamada[] = [], p = nuevoPresupuesto(2);
  const r = await preproducir(ENTRADA, escaleras(ll), { reintentos: 1, presupuesto: p });
  assert.equal(r.ok, false); assert.deepEqual(r.faltan, ["arte", "camara", "sonido"]); assert.equal(r.presupuestoAgotado, true);
  assert.equal(ll.length, 2, "no llamó más allá del tope"); assert.ok(r.avisos.some(a => /presupuesto/.test(a)));
});

test("retomar: una biblia cortada por presupuesto sigue desde la primera sección que falta (no repite llamadas)", async () => {
  const ll: Llamada[] = [];
  const corte = await preproducir(ENTRADA, escaleras(ll), { reintentos: 0, presupuesto: nuevoPresupuesto(3) });
  assert.deepEqual(corte.faltan, ["camara", "sonido"]);
  const ll2: Llamada[] = [];
  const r = await producirEpisodio(ENTRADA, { esc: escaleras(ll2), vision: { ve: false, motivo: "doble" }, retomar: JSON.parse(JSON.stringify(corte.biblia)), reintentos: 0 });
  assert.equal(r.ok, true, r.avisos.join("|")); assert.deepEqual(ll2.map(l => l.director), ["camara", "sonido"]); assert.equal(r.biblia.id, "ep-prueba");
  assert.ok(r.avisos.some(a => /Retomé la biblia «ep-prueba»/.test(a)));
});

// ---------------------------------------------------------------- biblioteca
test("biblioteca: el arte recibe la oferta, reutiliza un personaje existente y al terminar no lo duplica (suma aparición) y guarda lo nuevo", async () => {
  const dir = tmp(), bib = new BibliotecaProduccion(dir, () => new Date("2026-11-21T12:00:00Z"));
  bib.guardar<PersonajeBib>({ formato: FORMATO_PERSONAJE, id: "lupa-curiosa", nombre: "Lupa", etiquetas: ["objeto", "busca", "cita"], tipo: "objeto", diseno: "lupa de aro dorado con un ojo", ancla: ["aro dorado", "ojo grande"], color: "#ffb703", rig: { tipo: "vector", apariencia: { cuerpo: "pixel", color: "#ffb703", accesorio: "gafas" } }, apariciones: [{ episodio: "ep-0", fecha: "2026-11-01" }], procedencia: { origen: "manual", detalle: "semilla de prueba", fecha: "2026-11-01", hash: "" } });
  const ll: Llamada[] = [];
  const r = await preproducir(ENTRADA, escaleras(ll, (d, _n, prompt) => {
    if (d !== "arte") return { seccion: BUENAS[d] };
    assert.match(prompt, /personaje «lupa-curiosa» — Lupa/, "el arte ve la biblioteca ANTES de decidir");
    return { seccion: { ...ARTE, personajes: [ARTE.personajes[0], { id: "lupa", biblioteca: "lupa-curiosa" }, ARTE.personajes[2]] } };
  }), { reintentos: 1, oferta: b => ofertaPara(bib, b) });
  assert.equal(r.ok, true, r.avisos.join("|"));
  const b = r.biblia as Biblia & Secciones;
  assert.equal(b.arte.personajes.find(p => p.id === "lupa")!.biblioteca, "lupa-curiosa");
  const g = guionAnimatic(b, { biblioteca: new Map([["lupa-curiosa", bib.leer<PersonajeBib>("personajes", "lupa-curiosa")!]]) });
  assert.equal((g.historia!.personajes.find(p => p.id === "lupa")!.apariencia as { cuerpo: string }).cuerpo, "pixel", "el animatic dibuja el rig guardado");
  const gd = guardarDeBiblia(bib, b, { ahora: new Date("2026-11-21T12:00:00Z") });
  assert.deepEqual(gd.reutilizados, ["personaje:lupa-curiosa"]); assert.deepEqual(gd.nuevos.sort(), ["mundo:escritorio-nocturno", "personaje:carpeta", "personaje:interruptor"]);
  const lupas = bib.listar<PersonajeBib>("personajes").filter(p => /lupa/.test(p.id));
  assert.equal(lupas.length, 1, "no se duplicó"); assert.equal(lupas[0].apariciones.length, 2);
  const carpeta = bib.leer<PersonajeBib>("personajes", "carpeta")!;
  assert.equal(carpeta.procedencia.origen, "director"); assert.equal(carpeta.procedencia.episodio, "ep-prueba"); assert.equal(carpeta.procedencia.hash.length, 64); assert.equal(carpeta.voz, undefined, "la carpeta no habla"); assert.equal(bib.leer<PersonajeBib>("personajes", "interruptor")!.voz?.casting, "voz grave mecánica seca", "el casting queda con el personaje");
  // segunda corrida idéntica: lo diseñado ya existe (mismo hash) → no se duplica, suma aparición
  const gd2 = guardarDeBiblia(bib, { ...b, id: "ep-2" }); assert.deepEqual(gd2.nuevos, []);
  assert.equal(bib.leer<PersonajeBib>("personajes", "carpeta")!.apariciones.length, 2);
  assert.deepEqual(bib.buscar("personajes", { texto: "lupa que busca" }).map(h => h.pieza.id)[0], "lupa-curiosa");
});

// ---------------------------------------------------------------- animatic
test("animatic: el guion del animatic valida con el validador real del motor, es determinista y cada escena tiene quien actúa", () => {
  const b = bibliaLista(), g = guionAnimatic(b), v = validarGuion(g, cat);
  assert.equal(v.ok, true, v.errores.join("|"));
  assert.deepEqual(guionAnimatic(b), g);
  // el animatic dibujado dura lo planificado: cada escena compilada por el MISMO compilador del motor, con la voz provisional, cae a ±0,5 s del plan
  const comp = compilarGuion(v.guion!, { cat, vozSeg: vozSegAnimatic(b) });
  comp.escenas.forEach((e, i) => assert.ok(Math.abs(e.dur - b.escenas.escenas[i].duracion) <= 0.5, `escena ${i + 1}: plan ${b.escenas.escenas[i].duracion} s, dibujada ${e.dur} s`));
  assert.equal(g.escenas.length, 5); assert.equal(g.historia!.globos, "no", "r9: sin globos (el narrador no es rótulo)"); assert.equal(g.audio!.musica, false);
  for (const e of g.escenas) assert.ok((e.datos.acciones as Array<{ quien?: string }>).some(a => a.quien), "alguien del reparto en cada escena");
  // r7 (2026-11-28): el títere es RESPALDO y va siempre en plano general (los planos del Director de cámara recortaban cabezas); la cámara la actúa el animador
  assert.equal(g.escenas[1].datos.camara, "plano-general"); assert.equal(g.escenas[3].datos.camara, "plano-general");
  // r9: la línea va SIN «Nombre:» (el prefijo salía en el globo y en el subtítulo); quién habla lo dice `quien`
  assert.ok((g.escenas[1].datos.acciones as Array<{ dice?: string; quien?: string }>).some(a => a.dice && a.quien === "lupa" && !/^Lupa:/.test(a.dice)), "la línea va sin el nombre de quien habla");
  const r = reglasRitmo(b);
  assert.ok(r.every(x => x.ok), r.filter(x => !x.ok).map(x => x.detalle).join("|"));
  const lenta = { ...b, escenas: { escenas: b.escenas.escenas.map(e => ({ ...e, duracion: 4 })) } };
  assert.equal(reglasRitmo(lenta).find(x => x.id === "ritmo-variado")!.ok, false);
  assert.equal(reglasRitmo(lenta).find(x => x.id === "gancho-corto")!.ok, false);
});

// ---------------------------------------------------------------- crítico ciego
test("crítico ciego: solo recibe la imagen y la rúbrica (nada de la biblia), y valida su JSON", async () => {
  const vistos: Array<{ s: string; p: string; img: string }> = [];
  const vision: VisionCritico = { ve: true, nombre: "sonnet-simulado", llamar: async (s, p, img) => { vistos.push({ s, p, img }); return JSON.stringify({ puntajes: { claridad: 8, actua: 7, variedad: 7, legibilidad: 8, gancho: 7 }, culpable: "camara", nota: "más cambios de plano en el medio" }); } };
  const b = bibliaLista(), c = await criticar({ hoja: "C:/x/animatic-hoja.jpg", ritmo: reglasRitmo(b) }, vision);
  assert.equal(c.fuente, "vision"); assert.equal(c.pasa, true); assert.equal(c.promedio, 7.4); assert.equal(c.llamadas, 1);
  assert.equal(vistos[0].img, "C:/x/animatic-hoja.jpg");
  for (const t of [b.historia.logline, "carpeta", "SurfSense", "lupa"]) assert.ok(!vistos[0].s.includes(t) && !vistos[0].p.includes(t), `el crítico NO debe ver «${t}»`);
  assert.equal(validarCritica('{"puntajes":{"claridad":11}}').ok, false);
  const FALLA = (o: Record<string, unknown> = {}) => ({ id: "f1", donde: { escena: 2, campo: "visual" }, que: "nadie actúa en la escena", como_corregir: "dales acciones visibles con verbo", responsable: "escenas", ...o });
  const MALOS = { claridad: 3, actua: 7, variedad: 7, legibilidad: 8, gancho: 7 };
  assert.equal(validarCritica(JSON.stringify({ puntajes: MALOS, culpable: "nadie", nota: "no se entiende qué pasa" })).ok, false, "bajo el umbral sin fallas localizadas no vale: hay que decir dónde");
  assert.equal(validarCritica(JSON.stringify({ puntajes: MALOS, fallas: [FALLA({ donde: { campo: "visual" } })] }), { escenas: 5 }).ok, false, "falla sin escena no vale");
  assert.equal(validarCritica(JSON.stringify({ puntajes: MALOS, fallas: [FALLA({ donde: { escena: 9, campo: "visual" } })] }), { escenas: 5 }).ok, false, "escena inexistente no vale");
  const bueno = validarCritica(JSON.stringify({ puntajes: MALOS, culpable: "nadie", fallas: [FALLA()] }), { escenas: 5 }).valor!;
  assert.equal(bueno.culpable, "escenas", "culpable = responsable dominante de las fallas"); assert.match(bueno.nota, /escena 2 \(visual\): nadie actúa en la escena → dales acciones visibles/, "la nota se deriva de las fallas");
  assert.equal(pasaPuerta({ claridad: 9, actua: 9, variedad: 9, legibilidad: 9, gancho: 3 }), false, "un criterio bajo 4 no pasa aunque el promedio sí");
  assert.ok(promptSistemaCritico().includes("claridad") && promptUsuarioCritico().includes("No sabes de qué trata") && /fallas/.test(promptSistemaCritico()));
});

test("sin visión: el crítico lo dice y puntúa con métricas (sin gastar llamadas)", async () => {
  const b = bibliaLista(), c = await criticar({ hoja: "x.jpg", ritmo: reglasRitmo(b, METRICAS({ quieto: 80 })), metricas: METRICAS({ quieto: 80 }) }, { ve: false, motivo: "«Ollama» (http) no recibe imágenes en Pradera" });
  assert.equal(c.fuente, "metricas"); assert.equal(c.llamadas, 0);
  assert.match(c.avisos[0], /no puede ver imágenes.*Ollama/);
  assert.equal(c.puntajes.actua, 4); assert.equal(c.culpable, "escenas"); assert.match(c.nota, /animatic-quieto/);
  const roto = await criticar({ hoja: "x.jpg", ritmo: reglasRitmo(b) }, { ve: true, nombre: "v", llamar: async () => "no sé" }, { reintentos: 1 });
  assert.equal(roto.fuente, "metricas"); assert.equal(roto.llamadas, 2); assert.match(roto.avisos[0], /no entregó una crítica válida/);
});

// 2026-11-22: la nota del crítico ya no gasta la vuelta sola: hace falta además una regla MEDIDA que falle, y si el crítico culpa al dibujo del animatic, no hay vuelta
const motorQuieto = (renders: string[], quietos: number[]): MotorVideo => ({ render: async (_g, out) => { renders.push(out); return { archivo: out, bytes: 1000 }; }, hoja: async (_g, archivo) => ({ hoja: archivo, metricas: METRICAS({ quieto: quietos[Math.min(renders.length - 1, quietos.length - 1)] }) as never }) });
test("puerta del crítico: bajo el umbral Y con una regla medida que falla, vuelve UNA nota al director de esa regla, se re-dibuja el animatic y se sigue", async () => {
  const ll: Llamada[] = [], renders: string[] = [], dir = tmp(), notas: string[] = [];
  let k = 0;
  const F1 = { id: "f1", donde: { escena: 2, campo: "visual" }, que: "nadie actúa en la escena 2", como_corregir: "dales acciones visibles con verbo", responsable: "escenas" };
  const vistoPorCritico: string[] = [];
  const vision: VisionCritico = { ve: true, nombre: "sonnet-simulado", llamar: async (_s, p) => { vistoPorCritico.push(p); return JSON.stringify(k++ === 0 ? { puntajes: { claridad: 6, actua: 3, variedad: 6, legibilidad: 7, gancho: 6 }, culpable: "escenas", fallas: [F1] } : { puntajes: { claridad: 7, actua: 7, variedad: 7, legibilidad: 7, gancho: 7 }, fallas: [], previas: [{ id: "f1", resuelta: true, motivo: "ahora la lupa se mueve" }] }); } };
  const corregida = { escenas: ESCENAS.escenas.map(e => (e.n === 2 ? { ...e, accion: `${e.accion} y salta de la mesa` } : e)) };
  const esc = escaleras(ll, (d, n, prompt) => { if (d === "escenas" && n === 2) { notas.push(prompt); return { seccion: corregida }; } return { seccion: BUENAS[d] }; });
  const r = await producirEpisodio(ENTRADA, { esc, vision, motor: motorQuieto(renders, [70, 10]), carpeta: dir, biblioteca: new BibliotecaProduccion(path.join(dir, "bib")), reintentos: 1 });
  assert.equal(r.ok, true, r.avisos.join("|")); assert.equal(r.etapa, "animatic");
  assert.equal(r.revision?.director, "escenas"); assert.equal(r.revision?.cambio, true); assert.equal(r.critica?.pasa, true);
  // el responsable recibe EXACTAMENTE la falla localizada (escena, campo, qué, cómo) y su trabajo anterior; el crítico recibe las fallas previas con su id y confirma
  assert.match(notas[0], /NOTA DEL CRÍTICO PARA TI[\s\S]*\[f1\] escena 2 · visual — Qué falló: nadie actúa en la escena 2 — Cómo corregirla: dales acciones visibles con verbo[\s\S]*Reglas medidas que también fallan — «animatic-quieto»[\s\S]*TU ENTREGA ANTERIOR:\n\{"seccion"/);
  assert.match(vistoPorCritico[1], /FALLAS PREVIAS[\s\S]*\[f1\] escena 2 · visual: nadie actúa en la escena 2/);
  assert.deepEqual(r.revision?.critica?.verificacion?.resueltas.map(f => f.id), ["f1"]); assert.deepEqual(r.revision?.critica?.verificacion?.abiertas, []);
  assert.deepEqual(renders.map(x => path.basename(x)), ["animatic.mp4", "animatic-v2.mp4"]);
  assert.equal(r.llamadas, 5 + 1 + 1 + 1, "5 directores + crítico + escenas corrige + crítico de nuevo");
  const guardada = JSON.parse(fs.readFileSync(r.archivoBiblia!, "utf8"));
  assert.equal(guardada.tipo, "pradera.biblia/1"); assert.equal(guardada.animatic.critica.pasa, true);
  assert.ok(guardada.notas.some((n: { de: string; para: string; atendida: boolean; resultado: string }) => n.de === "critico" && n.para === "escenas" && n.atendida && /confirmada por el crítico/.test(n.resultado)), "atendida = el crítico confirmó");
  assert.equal(guardada.animatic.critica.fallas, undefined, "la crítica final (aprobada) ya no trae fallas");
  assert.ok(r.biblioteca!.nuevos.length >= 3);
});

test("puerta del crítico: si todas las fallas son del dibujo del animatic no gasta vuelta; con fallas de un director sí, aunque ninguna regla medida falle", async () => {
  const MALOS = { claridad: 5, actua: 3, variedad: 4, legibilidad: 6, gancho: 4 };
  const falla = (responsable: string) => ({ id: "f1", donde: { escena: 3, campo: "visual" }, que: "los títeres están de frente y quietos", como_corregir: "que giren hacia el otro personaje", responsable });
  {
    const ll: Llamada[] = [], renders: string[] = [], dir = tmp();
    const vision: VisionCritico = { ve: true, nombre: "sonnet-simulado", llamar: async () => JSON.stringify({ puntajes: MALOS, fallas: [falla("animador")] }) };
    const r = await producirEpisodio(ENTRADA, { esc: escaleras(ll), vision, motor: motorQuieto(renders, [70]), carpeta: dir, reintentos: 1 });
    assert.equal(r.ok, true); assert.equal(r.revision, undefined); assert.equal(r.critica?.pasa, false); assert.equal(r.critica?.culpable, "animatic");
    assert.deepEqual(renders.map(x => path.basename(x)), ["animatic.mp4"]); assert.equal(r.llamadas, 5 + 1);
    assert.ok(r.avisos.some(a => /fallas son del dibujo del animatic/.test(a)), r.avisos.join("|"));
  }
  {
    // fallas de la cámara y NINGUNA regla medida falla (quieto 10 %): antes solo quedaba de aviso; ahora vuelve al director de cámara con la falla concreta
    const ll: Llamada[] = [], renders: string[] = [], dir = tmp(), notas: string[] = [];
    let k = 0;
    const vision: VisionCritico = { ve: true, nombre: "sonnet-simulado", llamar: async () => JSON.stringify(k++ === 0 ? { puntajes: MALOS, fallas: [falla("camara")] } : { puntajes: { claridad: 7, actua: 7, variedad: 7, legibilidad: 7, gancho: 7 }, fallas: [], previas: [{ id: "f1", resuelta: true }] }) };
    const cambiada = { escenas: CAMARA.escenas.map(c => (c.escena === 3 ? { ...c, movimiento: "acercar", motivo: "los títeres se encaran y la cámara se acerca" } : c)) };
    const esc = escaleras(ll, (d, n, prompt) => { if (d === "camara" && n === 2) { notas.push(prompt); return { seccion: cambiada }; } return { seccion: BUENAS[d] }; });
    const r = await producirEpisodio(ENTRADA, { esc, vision, motor: motorQuieto(renders, [10]), carpeta: dir, reintentos: 1 });
    assert.equal(r.revision?.director, "camara"); assert.equal(r.revision?.cambio, true); assert.equal(r.critica?.pasa, true);
    assert.match(notas[0], /\[f1\] escena 3 · visual — Qué falló: los títeres están de frente y quietos/);
    assert.deepEqual(renders.map(x => path.basename(x)), ["animatic.mp4", "animatic-v2.mp4"]);
  }
  // la decisión pura
  const ritmoMalo = [{ id: "planos-variados", ok: false, detalle: "1 plano", culpable: "camara" as const }, { id: "animatic-quieto", ok: false, detalle: "70 %", culpable: "escenas" as const }];
  const c = { pasa: false, promedio: 4.4, nota: "x", culpable: "camara" as const };
  const fl = (responsable: Falla["responsable"], id = "f1"): Falla => ({ id, donde: { escena: 1, campo: "visual" }, que: "algo falla aquí", como_corregir: "cámbialo por otra cosa", responsable });
  assert.deepEqual(decidirPuerta({ ...c, fallas: [fl("arte"), fl("arte", "f2"), fl("camara", "f3")] }, []), { vuelta: true, director: "camara", reglas: [], fallas: [fl("camara", "f3")] }, "si el crítico culpa a un director con fallas, es ese");
  const gana = decidirPuerta({ ...c, culpable: "historia", fallas: [fl("arte"), fl("arte", "f2"), fl("camara", "f3")] }, []);
  assert.equal(gana.vuelta && gana.director, "arte", "gana el que acumula más fallas");
  assert.equal(decidirPuerta({ ...c, fallas: [fl("animador")] }, ritmoMalo).vuelta, false, "todo del animador: sin vuelta aunque falle una regla");
  assert.deepEqual(decidirPuerta(c, ritmoMalo), { vuelta: true, director: "camara", reglas: [ritmoMalo[0]] });
  assert.deepEqual(decidirPuerta({ ...c, culpable: "historia" }, ritmoMalo), { vuelta: true, director: "camara", reglas: [ritmoMalo[0]] }, "el crítico culpa a quien no falla: manda la regla medida");
  assert.equal(decidirPuerta({ ...c, pasa: true }, ritmoMalo).vuelta, false);
  assert.equal(validarCritica(JSON.stringify({ puntajes: { claridad: 5, actua: 3, variedad: 4, legibilidad: 6, gancho: 4 }, culpable: "animatic", nota: "los títeres no actúan nada", fallas: [{ id: "f1", donde: { escena: 1, campo: "visual" }, que: "los títeres no actúan nada", como_corregir: "dales gestos visibles", responsable: "animador" }] })).valor?.culpable, "animatic");
  assert.match(promptSistemaCritico(), /«animador»/);
});

test("animatic ANIMADO: cada escena por el animador barato (1 intento, sin ojo) con su bloqueo; la que falla queda de títere; producción recibe el código del animatic como bloqueo", async () => {
  const b = bibliaLista(), vistos: Array<{ s: Parameters<AnimarEscena>[0]; o: Parameters<AnimarEscena>[1] }> = [];
  const animar: AnimarEscena = async (s, o) => { vistos.push({ s, o }); return s.escena === 4 ? { ok: false, errores: ["no corrió"], llamadas: 1 } : { ok: true, codigo: `PK.cuadro(ctx,t,w,h,paleta);/*${s.escena}*/`, errores: [], llamadas: 1 }; };
  const renders: string[] = [];
  const an = await hacerAnimatic(b, motorDoble(renders), "animatic.mp4", { animar, modelo: [{ nombre: "sonnet-simulado", ia: async () => "" }] });
  assert.deepEqual(an.animadas, [1, 2, 3, 5]); assert.equal(an.llamadas, 5);
  assert.ok(vistos.every(v => v.o.barato === true && v.o.ojo === false), "modo barato y sin ojo");
  assert.ok(vistos.every(v => v.s.zonaUtil === true && !v.s.bloqueo));
  assert.equal(vistos.find(v => v.s.escena === 1)!.s.gancho, true);
  assert.deepEqual(an.guion.escenas.map(e => e.formato), ["simulacion", "simulacion", "simulacion", "historia", "simulacion"]);
  assert.equal(an.guion.subtitulos?.modo, "frase"); assert.ok(an.avisos.some(a => /escena 4: el animador barato no la entregó/.test(a)));
  assert.equal(validarGuion(an.guion, cat).ok, true, validarGuion(an.guion, cat).errores.join(" | "));
  assert.equal((an.guion as unknown as { historia: { globos?: string } }).historia.globos, "no", "títere de respaldo sin globo: la línea sale una vez (subtítulo)");
  // reanudar: con el animatic previo, solo se pide la escena que faltó
  vistos.length = 0;
  const an2 = await hacerAnimatic(b, motorDoble([]), "animatic.mp4", { animar, modelo: [{ nombre: "sonnet-simulado", ia: async () => "" }], previo: an.guion });
  assert.deepEqual(vistos.map(v => v.s.escena), [4]); assert.equal(an2.llamadas, 1); assert.ok(an2.avisos.some(a => /reutilicé las escenas 1, 2, 3, 5/.test(a)));
  // producción: el código del animatic viaja como BLOQUEO de la escena
  const specs = specsDeEscenas(b, an.guion);
  assert.match(String(specAnimador(specs[1]).bloqueo), /\/\*2\*\//); assert.equal(specAnimador(specs[3]).bloqueo, undefined);
});

test("técnica por elemento → instrucciones del animador: kit = monitos PK / props, 3d = KayKit vestido, imagen-local = imagen + papel (o papel si no hay)", () => {
  const sujetos = [{ id: "nia", nombre: "Nia", tipo: "personaje" as const, rol: "", diseno: "", ancla: [], color: "#ff0000" }, { id: "caja", nombre: "Caja", tipo: "objeto" as const, rol: "", diseno: "", ancla: [], color: "#00ff00" }];
  const k = tecnicaDeEscena({ estilo: "2d", sujetos, tecnicas: [{ elemento: "Nia que corre", tecnica: "kit", motivo: "" }, { elemento: "la caja que cae", tecnica: "kit", motivo: "" }, { elemento: "el fondo", tecnica: "imagen-local", motivo: "" }] });
  assert.equal(k.estilo, "2d"); assert.match(k.texto, /PK\.personaje\("monito-a", \{ paleta: \{ cuerpo: "#ff0000" \} \}\)/); assert.match(k.texto, /PK\.prop\.[\s\S]*#00ff00/);
  assert.match(k.texto, /«el fondo» \(imagen-local\) — no hay imagen generada[\s\S]*papel recortado/);
  const conImg = tecnicaDeEscena({ estilo: "2d", sujetos, tecnicas: [{ elemento: "el fondo", tecnica: "imagen-local", motivo: "" }] }, { imagenes: { "el fondo": "~/Pradera/img/f.png" } });
  assert.match(conImg.texto, /PK\.dibujarImagen\("~\/Pradera\/img\/f\.png"[\s\S]*PK\.papel\.recorte/);
  const t3 = tecnicaDeEscena({ estilo: "2d", sujetos, tecnicas: [{ elemento: "Nia saluda", tecnica: "3d", motivo: "" }] });
  assert.equal(t3.estilo, "3d"); assert.match(t3.texto, /"kaykit\/caballero"/); assert.ok(MODELOS_3D.indexOf("kaykit/picara") < MODELOS_3D.indexOf("quaternius/hombre"), "KayKit vestido antes que Quaternius base");
  const b = bibliaLista(), s = specAnimador(specsDeEscenas(b, guionAnimatic(b))[0]);
  assert.equal(s.zonaUtil, true); assert.equal(s.gancho, true); assert.match(String(s.tecnica), /«personaje» \(kit\) — objeto del kit/, "escena 1: técnica kit del Director de arte");
});

test("revisión transaccional: si la corrección del culpable obliga a rehacer lo posterior y no se puede, la biblia queda como estaba", async () => {
  const b = bibliaLista(), ll: Llamada[] = [];
  const otraHistoria = { ...HISTORIA, reparto: HISTORIA.reparto.slice(0, 1) };          // quita a la lupa y al interruptor: las escenas ya no calzan
  const esc = escaleras(ll, d => (d === "historia" ? { seccion: otraHistoria } : d === "escenas" ? { seccion: { escenas: [] } } : { seccion: BUENAS[d] }));
  const r = await revisarDesde(b, "historia", { de: "critico", texto: "simplifica el reparto" }, ENTRADA, esc, { reintentos: 0 });
  assert.equal(r.cambio, false); assert.deepEqual(r.faltan, ["escenas"]);
  assert.equal(r.biblia.historia!.reparto.length, 3, "la biblia original no cambió");
  assert.match(ll.find(l => l.director === "escenas")!.prompt, /cambió su sección; la tuya ya no calza/);
});

// ---------------------------------------------------------------- producción
test("rondas editoriales del MP4: corrige, renderiza y juzga el corte nuevo hasta cuatro veces", async () => {
  const casos = [
    { modo: "persistente", cortes: 5, verificadas: 4, motivo: /4 correcciones/ },
    { modo: "aprueba", cortes: 2, verificadas: 1, motivo: undefined },
    { modo: "aprueba-inicial", cortes: 1, verificadas: 0, motivo: undefined },
    { modo: "sin-evidencia", cortes: 2, verificadas: 0, motivo: /fotogramas/ },
    { modo: "presupuesto", cortes: 1, verificadas: 0, motivo: /presupuesto/ },
    { modo: "sin-cambio", cortes: 1, verificadas: 0, motivo: /mismo código/ },
    { modo: "render-falla", cortes: 1, verificadas: 0, motivo: /renderizar/ },
    { modo: "sin-medicion", cortes: 1, verificadas: 0, motivo: /movimiento/ },
  ];
  for (const c of casos) {
    const b = bibliaLista(), orden: string[] = [], codigos: string[] = [];
    b.serie = "homura-noticias";
    const resultado = await producir(b, guionAnimatic(b), {
      out: "video.mp4", modelo: [], juez: { ve: true, nombre: "doble", llamar: async () => "" },
      puedeJuzgar: () => c.modo !== "presupuesto",
      animar: async spec => {
        const edicion = spec.contexto?.includes("Corrección del montaje final");
        if (edicion) {
          assert.equal(spec.escena, 1);
          const pedido = pedidoDeSpec(spec);
          assert.deepEqual(pedido.corregir, ["Mueve el sujeto al centro"]);
          assert.equal(pedido.previo, codigos.at(-1)); orden.push("editar");
        }
        return { ok: true, llamadas: 1, errores: [], codigo: c.modo === "sin-cambio" && edicion ? spec.previo : `// escena ${spec.escena} edición ${codigos.length}` };
      },
      motor: {
        render: async (g, archivo) => {
          if (codigos.length && c.modo === "render-falla") throw Error("interrumpido");
          codigos.push(String(g.escenas[0].datos?.codigo)); orden.push("render");
          return { archivo, bytes: 100 };
        },
        hoja: async (_g, archivo) => ({ hoja: archivo, metricas: { movimiento: c.modo === "sin-medicion" ? undefined : { ok: true }, reglas: [{ id: "composicion", ok: true }] } as never }),
      },
      juzgar: async (archivo, _duraciones, notas, _vision, anteriores = []) => {
        assert.equal(anteriores.length, codigos.length - 1);
        assert.equal(archivo, codigos.length === 1 ? "video.mp4" : `video-v${codigos.length}.mp4`);
        if (anteriores.length) assert.match(notas.map(n => (typeof n === "string" ? n : n.texto)).join(" "), /Revisar corrección de escena 1/);
        orden.push("juzgar");
        const base = { archivo, sha256: String(codigos.length) };
        if (c.modo === "sin-evidencia" && anteriores.length) return { ...base, estado: "pendiente", motivo: "faltan fotogramas", hallazgos: [] };
        const aplica = !["aprueba-inicial", "sin-medicion"].includes(c.modo) && !(c.modo === "aprueba" && anteriores.length);
        // el juez contesta TODAS las observaciones (también la «Revisar corrección…» de la falla previa): una previa que no nombra queda abierta
        const previas = aplica ? [] : notas.flatMap(n => (typeof n !== "string" && n.id.startsWith("rev-") ? [{ id: n.id, escena: 1, aplica: false, edicion: "", evidencia: "ya se ve bien" }] : []));
        return { ...base, estado: aplica ? "editar" : "apto", hallazgos: [{ id: "obs-1", escena: 1, aplica, edicion: aplica ? "Mueve el sujeto al centro" : "", evidencia: "Sujeto en el borde" }, ...previas] };
      },
    });
    assert.equal(resultado.dictamenes?.length, c.cortes, c.modo);
    assert.equal(resultado.correccionesVerificadas, c.verificadas, c.modo);
    assert.equal(resultado.guion.escenas[0].datos?.codigo, codigos.at(-1), c.modo);
    assert.equal(resultado.archivo, resultado.dictamenes?.at(-1)?.archivo, c.modo);
    assert.equal(new Set(codigos).size, c.cortes, c.modo);
    if (c.motivo) assert.match(resultado.ajustesPendientes ?? "", c.motivo, c.modo);
    else assert.equal(resultado.ajustesPendientes, undefined);
    if (c.modo === "persistente") assert.deepEqual(orden, ["render", "juzgar", ...Array.from({ length: 4 }, () => ["editar", "render", "juzgar"]).flat()]);
  }
});
test("rondas editoriales del MP4: el historial muestra el motivo aunque todas las tarjetas terminen", () => {
  const run: RunRecord = { id: "r", botId: "b", at: "2026-11-26T00:00:00Z", template: "t", templateName: "Noticias", version: 1,
    trigger: "manual", ms: 10, ok: false, ajusteEditorial: "Falta evidencia del corte 3", steps: [{ id: "aviso", title: "Avisar", kind: "notify", status: "ok", ms: 10 }] };
  assert.match(resumenRun(run, Date.parse(run.at)).texto, /montaje pendiente de ajustes/);
  const html = detailHtml(run, { runId: run.id, onlyErrors: false, lap: {}, tab: "json" });
  assert.match(html, /Montaje pendiente de ajustes/);
  assert.match(html, /Falta evidencia del corte 3/);
  assert.doesNotMatch(html, /Terminó bien/);
});

test("producción: spec por escena para animarEscena, en paralelo con tope, respaldo del animatic si una falla, y montaje", async () => {
  const b = bibliaLista(), g = guionAnimatic(b), specs = specsDeEscenas(b, g);
  assert.equal(specs.length, 5); assert.equal(specs[0].formato, FORMATO_SPEC_ESCENA);
  assert.deepEqual(specs[1].sujetos.map(x => x.id), ["lupa", "carpeta"]); assert.equal(specs[1].sujetos[0].diseno, "lupa redonda de mango largo");
  assert.equal(specs[1].camara.movimiento, "acercar"); assert.ok(specs[1].reglas.includes("movimiento-real")); assert.equal(specs[1].contexto.anterior, ESCENAS.escenas[0].accion);
  let vivas = 0, max = 0; const vistos: unknown[] = [];
  // doble con la FIRMA de la rama del animador (simulacion.ts:493): spec {sujetos, accion, interaccion, estilo, paleta, camara, luz, dur…} → {ok, codigo, errores, llamadas, ojo}
  const animar: AnimarEscena = async (s, o) => {
    vivas++; max = Math.max(max, vivas); await new Promise(r => setTimeout(r, 5)); vivas--; vistos.push(s);
    assert.ok(o.modelo.length, "recibe el modelo de animación"); assert.equal((o.ojo as { cuadros?: number }).cuadros, 5);
    if (s.escena === 3) return { ok: false, errores: ["el ojo vio la escena quieta"], llamadas: 3 };
    return { ok: true, codigo: `ctx.fillRect(0,0,${s.escena},1)`, errores: [], llamadas: 2, ojo: { modo: "medida", vueltas: 1, corrigio: false, notas: ["vuelta 1: se ve la lupa"], hojas: [] } };
  };
  const renders: string[] = [];
  const p = await producir(b, g, { animar, modelo: [{ nombre: "opus-simulado", ia: async () => "" }], ojo: { cuadros: 5 }, motor: motorDoble(renders), out: "final.mp4", concurrencia: 2 });
  assert.equal(max, 2, "respeta la concurrencia");
  const s2 = vistos.find(x => (x as { escena: number }).escena === 2) as ReturnType<typeof specAnimador>;
  assert.deepEqual(s2, specAnimador(specs[1]));
  assert.match(String((s2.sujetos as string[])[0]), /^Lupa \(objeto: lupa redonda de mango largo; rasgos fijos: aro dorado, ojo grande; color #ffb703\)/);
  assert.equal(s2.estilo, "2d"); assert.equal(s2.paleta!.acento, "#ffb703"); assert.match(s2.camara!, /detalle, lente tele, acercar/); assert.match(s2.luz!, /^calido, luz lateral/); assert.equal(s2.dur, 5); assert.equal(s2.interaccion, "la lupa saca hojas de la carpeta");
  assert.deepEqual(p.escenas.map(e => e.respaldo), [false, false, true, false, false]); assert.equal(p.llamadas, 11);
  assert.notEqual(p.guion.escenas[2].formato, "historia", "r9: la escena que falló NO usa el títere del animatic"); assert.equal((p.guion.escenas[2] as unknown as { respaldo?: string }).respaldo, "concepto");
  assert.equal(p.guion.escenas[1].formato, "simulacion"); assert.equal(p.guion.escenas[1].datos.codigo, "ctx.fillRect(0,0,2,1)"); assert.equal(p.guion.escenas[1].dur, 5);
  assert.deepEqual(renders, ["final.mp4"]); assert.equal(p.archivo, "final.mp4");
  assert.ok(p.avisos.some(a => /Escena 3 con respaldo: ningún intento del animador ejecutó.*quieta.*concepto sin personajes/.test(a)));
  const par = await enParalelo([1, 2, 3], 8, async x => { if (x === 2) throw new Error("x"); return x * 2; });
  assert.deepEqual(par.map(x => (x.ok ? x.valor : x.error)), [2, "x", 6]);
});

test("episodio sin animador: «producir» avisa que falta el animador y deja biblia + animatic", async () => {
  const ll: Llamada[] = [], dir = tmp();
  const r = await producirEpisodio(ENTRADA, { esc: escaleras(ll), vision: { ve: false, motivo: "doble" }, motor: motorDoble([]), carpeta: dir, producir: true });
  assert.equal(r.ok, true); assert.equal(r.etapa, "animatic"); assert.ok(r.avisos.some(a => /no hay animador por escena/.test(a)));
  assert.ok(fs.existsSync(path.join(dir, "biblia.json")));
});

// ---------------------------------------------------------------- técnica «remotion» (2026-11-22)
test("remotion: el Director de arte la elige por escena solo si está disponible; tope por episodio y nunca con 3d en la misma escena", () => {
  const s = sec(), conRem = JSON.parse(JSON.stringify(ARTE));
  conRem.tecnicas[0].elementos = [{ elemento: "titular cinético", tecnica: "remotion", motivo: "tipografía legible" }];
  assert.equal(validarArte(conRem, s.historia, s.escenas, { tecnicas: ["codigo", "kit", "3d"] }).ok, false, "sin estudio no se ofrece");
  assert.match(validarArte(conRem, s.historia, s.escenas, { tecnicas: ["codigo", "kit", "3d"] }).errores.join("|"), /«remotion» no está disponible/);
  const ok = validarArte(conRem, s.historia, s.escenas, { tecnicas: ["codigo", "kit", "3d", "remotion"] });
  assert.equal(ok.ok, true, ok.errores.join("|")); assert.equal(ok.valor!.tecnicas[0].elementos[0].tecnica, "remotion");
  const mezcla = JSON.parse(JSON.stringify(conRem)); mezcla.estilo = "mezcla"; mezcla.tecnicas[0].elementos.push({ elemento: "la carpeta", tecnica: "3d", motivo: "volumen real" });
  assert.match(validarArte(mezcla, s.historia, s.escenas, { tecnicas: ["codigo", "kit", "3d", "remotion"] }).errores.join("|"), /escena 1.*no la mezcles con «3d»/);
  const todas = JSON.parse(JSON.stringify(ARTE)); for (const t of todas.tecnicas) t.elementos = [{ elemento: "texto", tecnica: "remotion", motivo: "ui legible" }];
  assert.ok(ESCENAS.escenas.length > MAX_REMOTION);
  assert.match(validarArte(todas, s.historia, s.escenas, { tecnicas: ["codigo", "kit", "3d", "remotion"] }).errores.join("|"), new RegExp(`Remotion en ${ESCENAS.escenas.length} escenas y el tope es ${MAX_REMOTION}`));
  // el prompt del Director de arte la explica solo cuando está disponible
  assert.match(promptSistemaProduccion("arte", ["codigo", "kit", "3d", "remotion"]), /«remotion» = la escena ENTERA la anima el estudio Remotion/);
  assert.doesNotMatch(promptSistemaProduccion("arte", ["codigo", "kit", "3d"]), /«remotion» =/);
});

test("remotion: técnica de escena → la escena entera es Remotion (2d aunque el estilo sea 3d) y el animador de canvas recibe el respaldo", () => {
  const sujetos = specsDeEscenas(bibliaLista(), guionAnimatic(bibliaLista()))[1].sujetos;
  const r = tecnicaDeEscena({ estilo: "3d", sujetos, tecnicas: [{ elemento: "la UI de la app", tecnica: "remotion", motivo: "" }] });
  assert.equal(r.remotion, true); assert.equal(r.estilo, "2d");
  assert.match(r.texto, /«la UI de la app» \(remotion\) — la escena ENTERA va al estudio Remotion[\s\S]*sub-movimiento continuo/);
  const k = tecnicaDeEscena({ estilo: "2d", sujetos, tecnicas: [{ elemento: "Lupa", tecnica: "kit", motivo: "" }] });
  assert.equal(k.remotion, false);
  assert.equal(escenaRemotion({ tecnicas: [{ elemento: "a", tecnica: "codigo", motivo: "" }, { elemento: "b", tecnica: "remotion", motivo: "" }] }), true);
});

test("Homura conserva el motor del sujeto si Remotion estaba previsto solo para el rótulo", async () => {
  const b = bibliaLista();
  b.serie = "homura-noticias";
  b.arte.tecnicas[0].elementos = [
    { elemento: "objeto principal", tecnica: "3d", motivo: "mover el objeto con profundidad" },
    { elemento: "rótulo", tecnica: "remotion", motivo: "mostrar la cifra" },
  ];
  b.arte.tecnicas[1].elementos = [
    { elemento: "gráfico principal", tecnica: "remotion", motivo: "animar los datos" },
  ];
  const remotion: number[] = [];
  const canvas = new Map<number, SpecEscenaAnimada>();
  const g = guionAnimatic(b);
  await producir(b, g, {
    modelo: [],
    animar: async spec => {
      canvas.set(spec.escena!, spec);
      return { ok: true, codigo: "ctx.fillRect(0,0,1,1)", errores: [], llamadas: 0 };
    },
    remotion: async spec => {
      remotion.push(spec.escena);
      return { ok: true, errores: [], llamadas: 0, clip: { archivo: "render.mp4", poster: "poster.jpg", fps: 30, frames: ["frame.jpg"] } };
    },
  });
  assert.deepEqual(remotion, [2]);
  assert.equal(canvas.get(1)?.estilo, "3d");
  assert.deepEqual(canvas.get(1)?.tecnicas?.map(t => t.tecnica), ["3d", "codigo"]);
  assert.equal(b.arte.tecnicas[0].elementos[1].tecnica, "remotion");
});

test("remotion en producción: la escena va al estudio y entra al montaje como clip (render y hoja reciben los cuadros); si falla o no hay estudio, la anima el canvas", async () => {
  const b = bibliaLista(); b.arte.tecnicas[1].elementos = [{ elemento: "la respuesta con citas", tecnica: "remotion", motivo: "UI legible" }];
  const g = guionAnimatic(b), pedidas: number[] = [], canvas: number[] = [];
  const animar: AnimarEscena = async s => { canvas.push(s.escena!); return { ok: true, codigo: `ctx.fillRect(0,0,${s.escena},1)`, errores: [], llamadas: 1 }; };
  const remotion: AnimarRemotion = async (s, o) => {
    pedidas.push(s.escena); assert.ok(o.modelo.length);
    return { ok: true, llamadas: 2, errores: [], clip: { archivo: "e2.mp4", poster: "/tmp/e2/c0001.jpg", fps: 30, frames: ["/tmp/e2/c0001.jpg", "/tmp/e2/c0002.jpg"] } };
  };
  const vistos: Array<{ que: string; clips?: unknown }> = [];
  const motor: MotorVideo = { render: async (_g, out, o) => { vistos.push({ que: "render", clips: o?.clips }); return { archivo: out, bytes: 1000 }; }, hoja: async (_g, archivo, o) => { vistos.push({ que: "hoja", clips: o.clips }); return { hoja: archivo, metricas: METRICAS() }; } };
  const p = await producir(b, g, { animar, remotion, modelo: [{ nombre: "opus-simulado", ia: async () => "" }], motor, out: "final.mp4" });
  assert.deepEqual(pedidas, [2]); assert.deepEqual(canvas.sort(), [1, 3, 4, 5], "la escena Remotion no pasa por el animador de canvas");
  assert.deepEqual(p.guion.escenas[1], escenaDeClip(specsDeEscenas(b, g)[1], { archivo: "e2.mp4", poster: "/tmp/e2/c0001.jpg", fps: 30, frames: [] }));
  assert.equal(p.guion.escenas[1].formato, "clip"); assert.equal(p.guion.escenas[1].datos.imagen, "/tmp/e2/c0001.jpg"); assert.equal(p.guion.escenas[1].dur, b.escenas.escenas[1].duracion);
  assert.equal(p.escenas[1].tecnica, "remotion"); assert.equal(p.llamadas, 4 + 2);
  const clips = { "/tmp/e2/c0001.jpg": { fps: 30, frames: ["/tmp/e2/c0001.jpg", "/tmp/e2/c0002.jpg"] } };
  assert.deepEqual(vistos, [{ que: "render", clips }, { que: "hoja", clips }]);
  // el guion del montaje con el clip valida con el validador real del motor (formato «clip» del catálogo)
  const v = validarGuion(JSON.parse(JSON.stringify(p.guion)), cat); assert.equal(v.ok, true, v.errores.join("|"));
  // Remotion falla → la escena la anima el canvas (con aviso); sin estudio → igual, con aviso
  const falla: AnimarRemotion = async () => ({ ok: false, errores: ["Remotion terminó con error (código 1): TS2304"], llamadas: 3 });
  const p2 = await producir(b, g, { animar, remotion: falla, modelo: [{ nombre: "x", ia: async () => "" }] });
  assert.equal(p2.guion.escenas[1].formato, "simulacion"); assert.ok(p2.avisos.some(a => /Escena 2: Remotion no la entregó \(Remotion terminó con error/.test(a)));
  const p3 = await producir(b, g, { animar, modelo: [{ nombre: "x", ia: async () => "" }] });
  assert.equal(p3.guion.escenas[1].formato, "simulacion"); assert.ok(p3.avisos.some(a => /Escena 2: pide Remotion y el estudio no está configurado/.test(a)));
});

test("skills de oficio de cada director y del crítico existen con frontmatter", () => {
  const apoyo: Record<string, string[]> = {
    arte: ["direccion-de-arte", "continuidad-visual", "manga-luz-compartida"],
    camara: ["direccion-camara-montaje", "continuidad-visual", "direccion-foto"],
    sonido: ["diseno-de-sonido", "montaje-musical", "sonido-mezcla"],
  };
  for (const d of [...DIRECTORES, "critico"]) {
    const ids = skillsDeDirector(`produccion-${d}`); assert.deepEqual(ids, [`produccion-${d}`, ...(apoyo[d] ?? [])]);
    const md = fs.readFileSync(path.join(process.cwd(), "skills", `${ids[0]}.md`), "utf8");
    assert.match(md, /^---\r?\nname: .+\r?\ndescription: .{20,}\r?\ntriggers: .+,.+,.+\r?\n---/); assert.ok(md.length < 2600, `${ids[0]} debe ser concisa (${md.length})`);
  }
});

test("técnica collage (2026-11-22): disponible por defecto, el animador recibe la instrucción y dibuja en 2D; no se mezcla con 3d en la misma escena", () => {
  assert.ok(TECNICAS.includes("collage") && TECNICAS_POR_DEFECTO.includes("collage"));
  const s = sec(), bueno = JSON.parse(JSON.stringify(ARTE));
  bueno.tecnicas[1].elementos.push({ elemento: "fotos de la noticia", tecnica: "collage", motivo: "recortes de fotos reales con letras" });
  assert.equal(validarArte(bueno, s.historia, s.escenas, {}).ok, true, validarArte(bueno, s.historia, s.escenas, {}).errores.join("|"));
  assert.match(validarArte(bueno, s.historia, s.escenas, { tecnicas: ["codigo", "kit"] }).errores.join("|"), /«collage» no está disponible/);
  const mezcla = JSON.parse(JSON.stringify(bueno)); mezcla.estilo = "mezcla"; mezcla.tecnicas[1].elementos.push({ elemento: "planeta", tecnica: "3d", motivo: "modelo con volumen real" });
  assert.match(validarArte(mezcla, s.historia, s.escenas, {}).errores.join("|"), /La escena 2 mezcla «collage»/);
  const b = { ...bibliaLista(), arte: { ...bibliaLista().arte, estilo: "3d" as const, tecnicas: bueno.tecnicas } }, specs = specsDeEscenas(b, guionAnimatic(bibliaLista()));
  const sa = specAnimador(specs[1]); assert.equal(sa.estilo, "2d", "una escena con collage se anima en 2D aunque el estilo general sea 3d");
  assert.deepEqual(sa.tecnicas?.map(t => t.tecnica), ["codigo", "collage"], "la técnica viaja al animador como dato (no como prosa en el contexto)"); assert.doesNotMatch(sa.contexto ?? "", /collage/);
  const prompt = promptUsuarioSimulacion(pedidoDeSpec(sa)); assert.match(prompt, /TÉCNICA DE LA ESCENA: codigo \(personaje\), collage \(fotos de la noticia\)\./);
  assert.deepEqual(idsSkillsAnimacion(prompt), ["animacion-principios", "animacion-actuacion", "animacion-interaccion", "animacion-collage"]);
});

// ---------------------------------------------------------------- veredicto único (2026-11-27): dónde falló, a quién, y verificar que se corrigió
test("veredicto: contrato validado, enrutamiento estructural, verificación y textos para el responsable y para una persona", () => {
  const f = (o: Record<string, unknown> = {}) => ({ id: "f1", donde: { escena: 3, t: 4.2, campo: "composicion" }, que: "la taza queda cortada contra el borde izquierdo", como_corregir: "mueve la taza hacia el centro del cuadro", ...o });
  const v = validarVeredicto({ estado: "corregir", fallas: [f()] }, { escenas: 5 });
  assert.equal(v.ok, true, v.errores.join("|")); assert.equal(v.valor!.fallas[0].responsable, "animador", "composición → animador de esa escena");
  assert.equal(validarVeredicto({ estado: "corregir", fallas: [] }).ok, false, "«corregir» sin fallas no vale");
  assert.equal(validarVeredicto({ estado: "apto", fallas: [f()] }).ok, false, "«apto» no lleva fallas");
  assert.equal(validarVeredicto({ fallas: [] }).valor!.estado, "apto");
  assert.equal(validarVeredicto({ fallas: [f({ como_corregir: "arréglalo" })] }).ok, false, "«cómo corregir» de una palabra no sirve");
  assert.equal(validarVeredicto({ fallas: [f({ donde: { escena: 9, campo: "visual" } })] }, { escenas: 5 }).ok, false);
  assert.equal(validarVeredicto({ fallas: [f({ donde: { campo: "inventado" } })] }).ok, false, "campo fuera del contrato");
  assert.equal(validarVeredicto({ fallas: [f(), f()] }).ok, false, "ids repetidos");
  assert.equal(validarVeredicto({ fallas: [f({ id: undefined })] }).valor!.fallas[0].id, "f1", "id faltante se asigna");
  // enrutar: lo declarado solo vale si ese responsable puede corregir ese campo
  assert.equal(enrutar({ donde: { campo: "voz", escena: 2 } }), "escenas");
  assert.equal(enrutar({ donde: { campo: "voz", escena: 2 }, responsable: "sonido" }), "sonido");
  assert.equal(enrutar({ donde: { campo: "audio" }, responsable: "arte" }), "sonido", "arte no corrige audio");
  assert.equal(enrutar({ donde: { campo: "visual", escena: 1 }, responsable: "historia" }), "animador");
  assert.equal(enrutar({ donde: { campo: "guion" } }), "historia"); assert.equal(enrutar({ donde: { campo: "guion", escena: 2 } }), "escenas"); assert.equal(enrutar({ donde: { campo: "subtitulo", escena: 2 } }), "escenas");
  // verificar: por la palabra del juez, o por reaparición (id o escena+campo)
  const [a, b2] = validarFallas([f(), f({ id: "f2", donde: { escena: 1, campo: "voz" }, que: "la voz dice otra cifra", como_corregir: "usa la cifra del dossier" })]).fallas;
  const sola = verificar([a, b2], [{ ...a, id: "otro" }]);
  assert.deepEqual([sola.resueltas.map(x => x.id), sola.abiertas.map(x => x.id), sola.surgidas.length], [["f2"], ["f1"], 0], "misma escena y campo = sigue abierta");
  const dicha = verificar([a, b2], [a], [{ id: "f1", resuelta: true }]);
  assert.deepEqual([dicha.resueltas.map(x => x.id), dicha.abiertas.map(x => x.id)], [["f1"], ["f2"]], "manda lo que confirmó el juez; la que no contestó sigue abierta");
  assert.equal(verificar([a], [{ ...b2 }]).surgidas.length, 1);
  assert.equal(validarConfirmaciones([{ id: "f1", resuelta: true }], [a, b2]).ok, false, "debe contestar todas las previas");
  // textos
  const t = textoParaResponsable([a, b2], '{"seccion":{"x":1}}');
  assert.match(t, /1\. \[f1\] escena 3 · composición · 4,2 s — Qué falló: la taza queda cortada[\s\S]*Cómo corregirla: mueve la taza[\s\S]*2\. \[f2\] escena 1 · voz[\s\S]*TU TRABAJO ANTERIOR[\s\S]*"seccion"/);
  assert.match(textoReforzado(t, '{"seccion":{"x":1}}', "devolviste lo mismo"), /TU RESPUESTA ANTERIOR NO SIRVIÓ: devolviste lo mismo[\s\S]*Lo que entregaste:\n\{"seccion"/);
  assert.equal(redactarFalla(a), "Escena 3 (composición, 4,2 s): la taza queda cortada contra el borde izquierdo. Corrección pedida: mueve la taza hacia el centro del cuadro.");
  const r = fallaDeRegla({ id: "composicion", detalle: "x", fallas: ["pieza cortada contra el borde izquierdo"] }, 3);
  assert.deepEqual([r.donde, r.responsable], [{ campo: "composicion", escena: 3 }, "animador"]);
});

test("director responsable que no atiende la nota (idéntica a la previa): reintenta UNA vez con la nota reforzada y, si no, deja la falla abierta en biblia.notas", async () => {
  const MALOS = { claridad: 5, actua: 3, variedad: 4, legibilidad: 6, gancho: 4 };
  const F1 = { id: "f1", donde: { escena: 2, campo: "visual" }, que: "nadie actúa en la escena 2", como_corregir: "dales acciones visibles con verbo", responsable: "escenas" };
  for (const reintentoSirve of [false, true]) {
    const ll: Llamada[] = [], renders: string[] = [], dir = tmp();
    const vision: VisionCritico = { ve: true, nombre: "sonnet-simulado", llamar: async () => JSON.stringify({ puntajes: MALOS, fallas: [F1], previas: [{ id: "f1", resuelta: false }] }) };
    const cambiada = { escenas: ESCENAS.escenas.map(e => (e.n === 2 ? { ...e, accion: `${e.accion} y salta de la mesa` } : e)) };
    const esc = escaleras(ll, (d, n) => (d === "escenas" && n >= 3 && reintentoSirve ? { seccion: cambiada } : { seccion: BUENAS[d] }));
    const r = await producirEpisodio(ENTRADA, { esc, vision, motor: motorQuieto(renders, [70]), carpeta: dir, reintentos: 1 });
    const delDirector = ll.filter(l => l.director === "escenas");
    // 2026-11-28 (regla del autor): mientras el crítico deje la falla abierta y el director cambie algo, vuelve hasta MAX_CORRECCIONES_JUEZ veces; la PRIMERA vuelta sigue siendo nota + UN reintento reforzado
    if (!reintentoSirve) assert.equal(delDirector.length, 3, "1 de la cadena + la nota + UN reintento reforzado");
    else { assert.ok(delDirector.length > 3, "con la falla abierta, el crítico vuelve a devolver"); assert.ok((r.critico?.vueltas ?? 0) > 1 && (r.critico?.vueltas ?? 0) <= MAX_CORRECCIONES_JUEZ, "más de una vuelta, nunca sobre el tope de la pieza"); assert.equal(delDirector.length, 5, "vuelta 1: nota + reforzado (cambia) · vuelta 2: entrega lo mismo + reforzado igual → para"); }
    assert.match(delDirector[2].prompt, /\[f1\] escena 2 · visual — Qué falló: nadie actúa[\s\S]*TU RESPUESTA ANTERIOR NO SIRVIÓ: devolviste la misma sección que antes[\s\S]*Lo que entregaste:/);
    assert.ok(r.avisos.some(a => /no atendió la nota a la primera[\s\S]*reintento con la nota reforzada/.test(a)));
    const nota = r.biblia.notas.find(n => n.de === "critico" && n.para === "escenas")!;
    if (!reintentoSirve) {
      assert.equal(r.revision?.cambio, false); assert.equal(nota.atendida, false);
      assert.match(nota.resultado ?? "", /falla abierta — Escena 2 \(visual\): nadie actúa en la escena 2\. Corrección pedida: dales acciones visibles con verbo/);
      assert.ok(r.avisos.some(a => /no pudo atender la nota; la biblia quedó como estaba/.test(a)));
      assert.deepEqual(r.biblia.escenas!.escenas[1].accion, ESCENAS.escenas[1].accion, "la biblia quedó como estaba");
    } else {
      assert.equal(r.revision?.cambio, true); assert.match(r.biblia.escenas!.escenas[1].accion, /salta de la mesa/);
      assert.equal(nota.atendida, false, "el crítico (doble) dijo que seguía sin resolverse: atendida = confirmada por el juez, no que la sección validó");
      assert.match(nota.resultado ?? "", /abierta tras la corrección — Escena 2/);
    }
  }
});

// ---------------------------------------------------------------- juez del montaje: enrutamiento, verificación y fallas abiertas
/** El juez real antepone la observación genérica obs-1; las que le pasa la producción llevan SU id explícito (J5: ya no dependen del orden). */
const GENERICA = { id: "obs-1", escena: 1, aplica: false, evidencia: "todo legible", edicion: "" };
const MOTOR_OK = (): MotorVideo => ({ render: async (_g, archivo) => ({ archivo, bytes: 100 }), hoja: async (_g, archivo) => ({ hoja: archivo, metricas: { movimiento: { ok: true }, reglas: [{ id: "composicion", ok: true }] } as never }) });
test("juez del montaje: la falla de voz va al director responsable (con su falla) y la visual al animador con su código previo; el juez confirma y aprueba", async () => {
  const b = bibliaLista(); b.serie = "homura-noticias";
  const aDirector: Array<{ director: string; fallas: Falla[] }> = [], animados: Array<{ escena?: number; corregir?: string[]; previo?: string }> = [];
  let corte = 0;
  const r = await producir(b, guionAnimatic(b), {
    out: "video.mp4", modelo: [], juez: { ve: true, nombre: "doble", llamar: async () => "" }, motor: MOTOR_OK(),
    corregirSeccion: async (director, fallas) => {
      aDirector.push({ director, fallas });
      b.escenas = { escenas: b.escenas.escenas.map(e => (e.n === 2 ? { ...e, voz: { ...e.voz, texto: "Respondo citando la hoja exacta de tus apuntes, sin salir de casa." } } : e)) };
      return { cambio: true, biblia: b, avisos: ["director corrigió"] };
    },
    animar: async spec => { animados.push({ escena: spec.escena, corregir: spec.corregir, previo: spec.previo }); return { ok: true, llamadas: 1, errores: [], codigo: `// escena ${spec.escena} v${animados.length}` }; },
    juzgar: async (archivo, _d, notas) => {
      corte++; const base = { archivo, sha256: String(corte) };
      if (corte === 1) return { ...base, estado: "editar", hallazgos: [
        GENERICA,
        { id: "nuevo-1", escena: 2, aplica: true, campo: "voz", responsable: "escenas", evidencia: "la lupa dice una cifra distinta a la del subtítulo", que: "la voz de la lupa dice una cifra distinta a la del subtítulo", como_corregir: "haz que la línea diga la cifra del dossier", edicion: "haz que la línea diga la cifra del dossier" },
        { id: "nuevo-2", escena: 3, aplica: true, evidencia: "el cable sale del cuadro a los 9 s", edicion: "Mete el cable dentro del cuadro" }] };
      return { ...base, estado: "apto", hallazgos: [GENERICA, ...notas.map((x, i) => ({ id: typeof x === "string" ? `obs-${i + 2}` : x.id, escena: 1, aplica: false, evidencia: "ya se ve bien", edicion: "" }))] };
    },
  });
  assert.deepEqual(aDirector.map(x => [x.director, x.fallas.map(f => f.id)]), [["escenas", ["nuevo-1"]]], "solo lo que no es del animador va al director, con SU falla");
  const reAnimadas = animados.slice(5);                    // las 5 primeras son la animación inicial
  assert.deepEqual(reAnimadas.map(x => x.escena), [2, 3]);
  assert.deepEqual(reAnimadas[1].corregir, ["Mete el cable dentro del cuadro"]); assert.match(String(reAnimadas[1].previo), /escena 3 v/);
  assert.match(reAnimadas[0].corregir![0], /cifra del dossier/); assert.ok(reAnimadas[0].previo, "el animador recibe su código previo");
  assert.equal(r.dictamenes?.length, 2); assert.equal(r.ajustesPendientes, undefined); assert.equal(r.fallasResueltas, 2); assert.equal(r.fallasAbiertas, undefined);
  assert.deepEqual(b.notas.filter(n => n.de === "juez").map(n => [n.para, n.atendida]), [["escenas", true], ["animador", true]]);
  assert.ok(r.avisos.includes("director corrigió"));
});

test("juez del montaje: al agotar las vueltas las fallas abiertas quedan redactadas para una persona en ajustesPendientes y en biblia.notas", async () => {
  const b = bibliaLista(); b.serie = "homura-noticias";
  let corte = 0;
  const r = await producir(b, guionAnimatic(b), {
    out: "video.mp4", modelo: [], juez: { ve: true, nombre: "doble", llamar: async () => "" }, motor: MOTOR_OK(),
    animar: async spec => ({ ok: true, llamadas: 1, errores: [], codigo: `// escena ${spec.escena} v${++corte}` }),
    juzgar: async (archivo, _d, notas) => ({ archivo, sha256: String(++corte), estado: "editar", hallazgos: [
      GENERICA, ...notas.map((x, i) => ({ id: typeof x === "string" ? `obs-${i + 2}` : x.id, escena: 1, aplica: true, campo: "composicion" as const, evidencia: "la taza queda cortada contra el borde izquierdo", que: "la taza queda cortada contra el borde izquierdo", como_corregir: "mueve la taza al centro", edicion: "mueve la taza al centro" })),
      ...(notas.length === 0 ? [{ id: "nuevo-1", escena: 1, aplica: true, campo: "composicion" as const, evidencia: "la taza queda cortada contra el borde izquierdo", edicion: "mueve la taza al centro" }] : [])] }),
  });
  assert.match(r.ajustesPendientes ?? "", /Persisten observaciones tras 4 correcciones verificadas\. Fallas abiertas — Escena 1 \(composición\): la taza queda cortada contra el borde izquierdo\. Corrección pedida: mueve la taza al centro\./);
  assert.equal(r.fallasAbiertas?.length, 1);
  const n = b.notas.filter(x => x.de === "juez");
  assert.deepEqual(n.map(x => [x.para, x.atendida]), [["animador", false]]); assert.match(n[0].texto, /^Escena 1 \(composición\): la taza queda cortada/); assert.match(n[0].resultado ?? "", /abierta tras 4/);
});

test("composición medida que no pasa tras el ojo: el animador da UNA vuelta más con esa falla y su código previo; si sigue sin pasar queda como falla abierta", async () => {
  const COMP = (ok: boolean) => ({ ok, detalle: "pieza cortada", fallas: ok ? [] : ["la taza queda cortada contra el borde izquierdo"], medida: { tercios: [1, 0, 1], cortados: ok ? [] : [{ borde: "izquierdo", cuadros: 3 }], cortes: [], movimiento: 1, movimientoInicio: 1 } });
  for (const sigue of [false, true]) {
    const b = bibliaLista(), vistos: Array<{ escena?: number; corregir?: string[]; previo?: string; contexto?: string }> = [];
    const r = await producir(b, guionAnimatic(b), { modelo: [], animar: async spec => {
      vistos.push({ escena: spec.escena, corregir: spec.corregir, previo: spec.previo, contexto: spec.contexto });
      return { ok: true, llamadas: 1, errores: [], codigo: `// escena ${spec.escena} v${vistos.length}`, composicion: COMP(spec.escena !== 3 || (!!spec.previo && !sigue)) };
    } });
    const extra = vistos.filter(v => v.previo);
    assert.equal(vistos.length, 6, "5 escenas + UNA vuelta extra"); assert.deepEqual(extra.map(v => v.escena), [3]);
    assert.match(extra[0].corregir![0], /la taza queda cortada contra el borde izquierdo\. Reencuadra/); assert.match(String(extra[0].previo), /escena 3 v\d/); assert.match(extra[0].contexto ?? "", /Corrección de composición/);
    assert.equal(r.llamadas, 6);
    if (!sigue) { assert.equal(r.fallasAbiertas, undefined); assert.ok(r.avisos.some(a => /Escena 3: «composicion» corregida en la vuelta extra/.test(a))); }
    else {
      assert.equal(r.fallasAbiertas?.length, 1); assert.deepEqual(r.fallasAbiertas![0].donde, { campo: "composicion", escena: 3 });
      assert.ok(r.avisos.some(a => /Fallas abiertas: Escena 3 \(composición\): La medición de «composicion» falla: la taza queda cortada/.test(a)), r.avisos.join("|"));
      assert.deepEqual(b.notas.filter(n => n.de === "juez").map(n => [n.para, n.atendida]), [["animador", false]]);
    }
  }
});

// ---------------------------------------------------------------- ronda de correcciones del juez (2026-11-27): J1 plata (caché de voz y música), J3 responsable inventado, J4 un solo esDirector, J5 ids explícitos
import { synthesizeVoice } from "../src/runner/voice";
import { esDirector } from "../src/runner/veredicto";

const textoDe = (x: string | { texto: string }) => (typeof x === "string" ? x : x.texto);
const idDe = (x: string | { id: string }, i: number) => (typeof x === "string" ? `obs-${i + 2}` : x.id);

test("J1: synthesizeVoice con caché por línea: una corrección de UNA línea sintetiza 1 y reutiliza 8 (antes: 9 y 9)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-cache-voz-")), pedidos: string[] = [], logs: string[] = [];
  const lineas = Array.from({ length: 9 }, (_, i) => `Esta es la línea número ${i + 1} de la narración del episodio.`);
  const llamar = (ls: string[], voz = "voz-A") => synthesizeVoice({ lines: ls, out: path.join(dir, "voz", "v1"), provider: "cloud", providerName: "ElevenLabs", cache: { dir: path.join(dir, "voz", "cache"), huella: voz }, log: l => logs.push(l),
    speak: async t => { pedidos.push(`${voz}|${t}`); return { bytes: wavMudo(1 + t.length / 100), ext: ".wav" }; } });
  try {
    const a = await llamar(lineas);
    assert.equal(pedidos.length, 9); assert.deepEqual([a.sintetizadas, a.reutilizadas], [9, 0]);
    // corrección de una sola línea (la 4): solo esa se paga; las otras 8 conservan archivo y duración
    pedidos.length = 0;
    const cambiadas = lineas.map((l, i) => (i === 3 ? "Esta línea la corrigió un director y ahora dice otra cosa distinta." : l));
    const b = await llamar(cambiadas);
    assert.equal(pedidos.length, 1); assert.match(pedidos[0], /corrigió un director/); assert.deepEqual([b.sintetizadas, b.reutilizadas], [1, 8]);
    assert.deepEqual(b.archivos.filter((_, i) => i !== 3), a.archivos.filter((_, i) => i !== 3), "las líneas intactas conservan su archivo"); assert.notEqual(b.archivos[3], a.archivos[3]);
    assert.deepEqual(b.duraciones.filter((_, i) => i !== 3), a.duraciones.filter((_, i) => i !== 3)); assert.ok(b.duraciones[3] > 0 && b.total > 0);
    assert.ok(logs.includes("caché por línea: 1 nueva(s) sintetizada(s), 8 reutilizada(s)"), logs.join("|"));
    // la misma corrección otra vez, y espacios de más en el texto (misma toma): nada se paga
    pedidos.length = 0;
    const c = await llamar(cambiadas.map(l => `  ${l.replace(/ /g, "  ")}  `));
    assert.equal(pedidos.length, 0); assert.deepEqual([c.sintetizadas, c.reutilizadas], [0, 9]);
    // otra voz (o modelo, o actuación) = otra huella: se vuelve a pagar
    const d = await llamar(cambiadas, "voz-B"); assert.equal(d.sintetizadas, 9); assert.equal(pedidos.length, 9);
    // archivo vacío o borrado: no se reutiliza (se valida antes de usar)
    pedidos.length = 0;
    fs.writeFileSync(c.archivos[0], Buffer.alloc(0)); fs.rmSync(c.archivos[5], { force: true });
    const e = await llamar(cambiadas); assert.deepEqual([e.sintetizadas, e.reutilizadas], [2, 7]); assert.equal(pedidos.length, 2); assert.ok(fs.statSync(e.archivos[0]).size > 0 && fs.existsSync(e.archivos[5]));
    // sin `cache` todo funciona como antes (sin contadores)
    const f = await synthesizeVoice({ lines: lineas.slice(0, 2), out: path.join(dir, "sin"), provider: "cloud", speak: async () => ({ bytes: wavMudo(1), ext: ".wav" }) });
    assert.equal(f.sintetizadas, undefined); assert.match(f.archivos[0], /linea-01\.wav$/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

/** Producción editorial con dobles de voz (synthesizeVoice real con speak falso y caché) y de música; el juez rechaza una línea de voz en el corte 1 y aprueba en el 2. */
async function corregirUnaLinea(cambiaPartitura: boolean) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-prod-cache-")), musica = path.join(dir, "musica.mp3"); fs.writeFileSync(musica, "mp3");
  const b = bibliaLista(); b.serie = "homura-noticias";
  const pedidos: string[] = [], logs: string[] = []; let musicaLlamadas = 0, corte = 0;
  const audio = {
    voz: async (lineas: Array<{ texto: string; voz?: string }>) => {
      const r = await synthesizeVoice({ lines: lineas.map(l => l.texto), out: path.join(dir, "voz", "v1"), provider: "cloud", providerName: "EL", cache: { dir: path.join(dir, "voz", "cache"), huella: i => lineas[i].voz ?? "" },
        speak: async t => { pedidos.push(t); return { bytes: wavMudo(1 + t.length / 80), ext: ".wav" }; } });
      return { archivos: r.archivos, duraciones: r.duraciones, sintetizadas: r.sintetizadas, reutilizadas: r.reutilizadas };
    },
    musica: async () => { musicaLlamadas++; return { archivo: musica }; },
  };
  try {
    const r = await producir(b, guionAnimatic(b), {
      out: path.join(dir, "video.mp4"), modelo: [], audio, aviso: l => logs.push(l), juez: { ve: true, nombre: "doble", llamar: async () => "" }, motor: MOTOR_OK(),
      corregirSeccion: async () => {
        if (cambiaPartitura) b.sonido = { ...b.sonido, musica: { ...b.sonido.musica, descripcion: "percusión seca y urgente" } };
        b.escenas = { escenas: b.escenas.escenas.map(e => (e.n === 2 ? { ...e, voz: { ...e.voz, texto: "Respondo citando la hoja exacta de tus apuntes, sin salir de casa." } } : e)) };
        return { cambio: true, biblia: b, avisos: [] };
      },
      animar: async spec => ({ ok: true, llamadas: 1, errores: [], codigo: `// escena ${spec.escena} v${corte}` }),
      juzgar: async (archivo, _d, notas) => {
        corte++; const base = { archivo, sha256: String(corte) };
        if (corte === 1) return { ...base, estado: "editar", hallazgos: [GENERICA, { id: "nuevo-1", escena: 2, aplica: true, campo: "voz", responsable: "escenas", evidencia: "la voz dice otra cifra", que: "la voz de la lupa dice otra cifra distinta", como_corregir: "haz que la línea diga la cifra del dossier", edicion: "haz que la línea diga la cifra del dossier" }] };
        return { ...base, estado: "apto", hallazgos: [GENERICA, ...notas.map((x, i) => ({ id: idDe(x, i), escena: 1, aplica: false, evidencia: "ya se ve bien", edicion: "" }))] };
      },
    });
    return { r, b, pedidos, logs, musicaLlamadas };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test("J1: producir() con una corrección de voz del juez: sintetiza solo la línea cambiada (N+1, no 2N) y no recompone la música; contadores y un log por corrección", async () => {
  const { r, b, pedidos, logs, musicaLlamadas } = await corregirUnaLinea(false), N = b.escenas.escenas.length;
  assert.equal(r.dictamenes?.length, 2); assert.equal(r.ajustesPendientes, undefined);
  assert.equal(pedidos.length, N + 1, `${N} líneas del montaje inicial + 1 corregida (antes: ${2 * N})`);
  assert.deepEqual(r.audio.cache, { voz: { sintetizadas: N + 1, reutilizadas: N - 1 }, musica: { compuestas: 1, reutilizadas: 1 } });
  assert.equal(musicaLlamadas, 1, "la partitura no cambió (solo unas décimas de duración): no se vuelve a pagar la música");
  assert.ok(logs.includes(`  voz: ${N} líneas nuevas, 0 reutilizadas (montaje inicial)`), logs.join("|"));
  assert.ok(logs.includes(`  voz: 1 línea nueva, ${N - 1} reutilizadas (corrección 1)`), logs.join("|"));
  assert.ok(logs.includes("  [música] corrección 1: partitura sin cambios: reutilizada"), logs.join("|"));
});

test("J1: si la partitura SÍ cambia (otra descripción) la música se compone de nuevo y se cuenta", async () => {
  const { r, musicaLlamadas, logs } = await corregirUnaLinea(true);
  assert.equal(musicaLlamadas, 2); assert.deepEqual(r.audio.cache?.musica, { compuestas: 2, reutilizadas: 0 });
  assert.ok(logs.includes("  [música] corrección 1: partitura nueva: compuesta de nuevo"), logs.join("|"));
});

test("J3: un responsable inventado («root») o incompatible con el campo no invalida el veredicto: se asigna por enrutar(campo)", () => {
  const f = (responsable: unknown, campo = "voz") => ({ id: "f1", donde: { escena: 2, campo }, que: "la voz dice otra cifra distinta", como_corregir: "haz que diga la cifra del dossier", ...(responsable !== undefined ? { responsable } : {}) });
  for (const [r, esperado] of [["root", "escenas"], ["", "escenas"], [42, "escenas"], ["animador", "escenas"], ["sonido", "sonido"], [undefined, "escenas"]] as const) {
    const v = validarVeredicto({ estado: "corregir", fallas: [f(r)] }, { escenas: 5, exigirEscena: true });
    assert.equal(v.ok, true, `${String(r)}: ${v.errores.join(" ")}`); assert.equal(v.valor!.fallas[0].responsable, esperado, String(r));
  }
  const g = validarFallas([f("root", "audio"), { ...f("sudo", "composicion"), id: "f2" }, { ...f("camara", "visual"), id: "f3" }]);
  assert.deepEqual(g.fallas.map(x => x.responsable), ["sonido", "animador", "camara"]); assert.equal(g.ok, true);
  assert.equal(validarVeredicto({ estado: "corregir", fallas: [{ ...f("root"), que: "mal" }] }).ok, false, "lo demás sigue validándose");
  assert.equal(enrutar({ donde: { campo: "voz" }, responsable: "root" }), "escenas");
});

test("J4: hay un solo esDirector (el crítico lo usa del veredicto)", () => {
  assert.deepEqual(["historia", "escenas", "arte", "camara", "sonido"].map(esDirector), [true, true, true, true, true]);
  assert.deepEqual(["animador", "root", 3, undefined].map(esDirector), [false, false, false, false]);
  const fuente = fs.readFileSync(path.join(process.cwd(), "src", "runner", "produccion", "critico.ts"), "utf8");
  assert.ok(!/esDirectorCritico/.test(fuente) && /esDirector/.test(fuente));
});

test("J5: las observaciones del juez llevan su id explícito y la confirmación se hace por id, no por orden", async () => {
  const b = bibliaLista(); b.serie = "homura-noticias";
  let corte = 0; const vistas: Array<Array<{ id: string; texto: string } | string>> = [];
  const motor: MotorVideo = { ...MOTOR_OK(), hoja: async (_g, archivo) => ({ hoja: archivo, metricas: { movimiento: { ok: true }, reglas: [{ id: "composicion", ok: false, detalle: "la taza queda cortada" }] } as never }) };
  const r = await producir(b, guionAnimatic(b), {
    out: "video.mp4", modelo: [], juez: { ve: true, nombre: "doble", llamar: async () => "" }, motor,
    animar: async spec => ({ ok: true, llamadas: 1, errores: [], codigo: `// escena ${spec.escena} v${++corte}` }),
    juzgar: async (archivo, _d, notas) => {
      vistas.push(notas.slice()); const base = { archivo, sha256: String(vistas.length) };
      const ajenas = notas.filter(x => typeof x === "string" || !x.id.startsWith("rev-")).map((x, i) => ({ id: idDe(x, i), escena: 1, aplica: false, evidencia: "bien", edicion: "" }));
      if (vistas.length === 1) return { ...base, estado: "editar", hallazgos: [GENERICA, ...ajenas,
        { id: "nuevo-1", escena: 2, aplica: true, campo: "composicion" as const, evidencia: "cortada a la izquierda", que: "la taza queda cortada a la izquierda", como_corregir: "mueve la taza al centro", edicion: "mueve la taza al centro" },
        { id: "nuevo-2", escena: 3, aplica: true, campo: "composicion" as const, evidencia: "cortada abajo", que: "el cable queda cortado abajo", como_corregir: "sube el cable al centro", edicion: "sube el cable al centro" }] };
      // el juez contesta las revisiones en orden INVERSO: nuevo-2 sigue mal, nuevo-1 quedó bien
      const rev = notas.filter(x => typeof x !== "string" && x.id.startsWith("rev-")) as Array<{ id: string }>;
      return { ...base, estado: "editar", hallazgos: [GENERICA, ...ajenas, ...rev.slice().reverse().map(x => ({ id: x.id, escena: x.id === "rev-nuevo-1" ? 2 : 3, aplica: x.id === "rev-nuevo-2", evidencia: "visto", edicion: x.id === "rev-nuevo-2" ? "sube el cable al centro" : "" }))] };
    },
  });
  assert.deepEqual((vistas[0] as Array<{ id: string }>).map(x => x.id), ["medida-1"], "la regla medida lleva id propio");
  assert.deepEqual((vistas[1] as Array<{ id: string }>).map(x => x.id), ["medida-1", "rev-nuevo-1", "rev-nuevo-2"]);
  assert.match(textoDe((vistas[1] as Array<{ texto: string }>)[1]), /^Revisar corrección de escena 2: mueve la taza al centro \(antes: la taza queda cortada a la izquierda\)$/);
  assert.ok(!r.fallasAbiertas?.some(f => f.id === "nuevo-1"), "nuevo-1 quedó resuelta por su id aunque el juez contestó en otro orden");
  assert.ok((r.fallasResueltas ?? 0) >= 1);
  assert.ok(r.fallasAbiertas?.some(f => f.id === "nuevo-2"), "nuevo-2 sigue abierta");
});

test("rondas editoriales del MP4: una falla que el juez repite junto a su revisión cuenta una sola vez y el ciclo llega a su tope", async () => {
  const b = bibliaLista(), codigos: string[] = [], idsPorRonda: string[][] = [];
  b.serie = "homura-noticias";
  const resultado = await producir(b, guionAnimatic(b), {
    out: "video.mp4", modelo: [], juez: { ve: true, nombre: "doble", llamar: async () => "" }, puedeJuzgar: () => true,
    animar: async spec => ({ ok: true, llamadas: 1, errores: [], codigo: `// escena ${spec.escena} edición ${codigos.length}` }),
    motor: {
      render: async (g, archivo) => { codigos.push(String(g.escenas[0].datos?.codigo)); return { archivo, bytes: 100 }; },
      hoja: async (_g, archivo) => ({ hoja: archivo, metricas: { movimiento: { ok: true }, reglas: [{ id: "composicion", ok: true }] } as never }),
    },
    juzgar: async (archivo, _duraciones, notas) => {
      const ids = notas.map(n => (typeof n === "string" ? "" : n.id)).filter(Boolean);
      assert.equal(new Set(ids).size, ids.length, `ids de observaciones repetidos: ${ids.join(", ")}`);
      idsPorRonda.push(ids);
      const h = (id: string) => ({ id, escena: 1, aplica: true, edicion: "Mueve el sujeto al centro", evidencia: "Sujeto en el borde" });
      // el juez marca la falla original Y su revisión: las dos son la misma falla
      return { archivo, sha256: String(codigos.length), estado: "editar", hallazgos: [h("obs-1"), ...ids.filter(i => i.startsWith("rev-")).map(h)] };
    },
  });
  assert.equal(resultado.dictamenes?.length, 5, "no se corta antes de las cuatro correcciones");
  assert.match(resultado.ajustesPendientes ?? "", /4 correcciones/);
  assert.deepEqual(idsPorRonda.slice(1).map(x => x.filter(i => i.startsWith("rev-"))), [["rev-obs-1"], ["rev-obs-1"], ["rev-obs-1"], ["rev-obs-1"]]);
});

// ---------------------------------------------------------------- 2026-11-28 ronda 2 (N2): el crítico del animatic no deja fallas sin que la persona las vea
test("N2: el crítico deja 1 falla abierta tras sus 2 vueltas y el juez del montaje la deja pasar «apto»: NO se publica sola; la falla llega como previa obligatoria y queda en el veredicto", async () => {
  const MALOS = { claridad: 5, actua: 3, variedad: 4, legibilidad: 6, gancho: 4 };
  const F1 = { id: "f1", donde: { escena: 2, campo: "visual" }, que: "nadie actúa en la escena 2", como_corregir: "dales acciones visibles con verbo", responsable: "escenas" };
  const ll: Llamada[] = [], dir = tmp(), vistas: Array<ReadonlyArray<string | { id: string; texto: string }>> = [];
  const vision: VisionCritico = { ve: true, nombre: "sonnet-simulado", llamar: async () => JSON.stringify({ puntajes: MALOS, fallas: [F1], previas: [{ id: "f1", resuelta: false }] }) };
  let n = 0;
  const cambiada = (k: number) => ({ escenas: ESCENAS.escenas.map(e => (e.n === 2 ? { ...e, accion: `${e.accion} y salta de la mesa ${k}` } : e)) });
  const esc = escaleras(ll, (d, c) => (d === "escenas" ? { seccion: cambiada(c) } : { seccion: BUENAS[d] }));
  const b0 = bibliaLista(); b0.serie = "homura-noticias";
  const GEN = { id: "obs-1", escena: 1, aplica: false, evidencia: "todo legible", edicion: "" };
  const r = await producirEpisodio(ENTRADA, {
    esc, vision, retomar: b0, motor: { render: async (_g, out) => ({ archivo: out, bytes: 100 }), hoja: async (_g, archivo) => ({ hoja: archivo, metricas: { ...METRICAS({ quieto: 70 }), movimiento: { ok: true }, reglas: [{ id: "composicion", ok: true }] } as never }) },
    carpeta: dir, reintentos: 1, producir: true, modeloAnimatic: false, modeloAnimacion: [{ nombre: "doble", ia: async () => "" }], juezFinal: { ve: true, nombre: "doble", llamar: async () => "" },
    animar: async spec => ({ ok: true, llamadas: 1, errores: [], codigo: `// escena ${spec.escena} v${++n}` }),
    // el juez «aprueba» y NO se pronuncia sobre la previa obligatoria
    juzgar: async (archivo, _d, notas) => { vistas.push(notas); return { archivo, sha256: `c${vistas.length}`, estado: "apto" as const, hallazgos: [GEN] }; },
  });
  assert.equal(r.critico?.vueltas, 2, "el crítico del animatic tiene 2 vueltas, no las 4 de la pieza");
  assert.deepEqual(r.critico?.abiertas.map(f => f.id), ["f1"], "lo que dejó abierto queda registrado");
  assert.ok(vistas.length >= 1 && vistas[0].some(o => typeof o !== "string" && o.id === "rev-f1" && /Revisar corrección de escena 2/.test(o.texto)), "la falla abierta llega al primer juicio del montaje como previa obligatoria");
  assert.ok(r.produccion?.ajustesPendientes, "no se publica sola: la producción queda con ajustes pendientes (el motor la marca «necesita tu revisión»)");
  assert.match(r.produccion?.ajustesPendientes ?? "", /necesita tu revisión[\s\S]*Fallas abiertas — Escena 2 \(visual\)/);
  assert.deepEqual(r.produccion?.fallasAbiertas?.map(f => f.id), ["f1"]);
  assert.equal(r.produccion?.correcciones?.agotadas, true); assert.ok((r.produccion?.correcciones?.usadas ?? 0) <= MAX_CORRECCIONES_JUEZ);
});

// ---------------------------------------------------------------- 2026-11-28 ronda 2 (costo): la tarjeta ya no es infinita
test("tope de llamadas de la tarjeta: por defecto 80 (no infinito), uno explícito manda y agotarlo deja la pieza para la persona con el motivo", async () => {
  const { MAX_LLAMADAS_TARJETA } = await import("../src/runner/produccion/episodio");
  assert.equal(MAX_LLAMADAS_TARJETA, 80);
  // sin maxLlamadas: una corrida terca (cada sección sale mal siempre) se corta sola en el tope por defecto, no gira sin fin
  const ll: Llamada[] = [];
  const mala = escaleras(ll, () => ({ seccion: { nada: true } }));
  const r = await producirEpisodio(ENTRADA, { esc: mala, vision: { ve: false, motivo: "doble" }, motor: motorDoble([]), reintentos: 200 });
  assert.equal(r.ok, false);
  assert.ok(r.llamadas <= MAX_LLAMADAS_TARJETA, `no pasa del tope por defecto (${r.llamadas})`);
  assert.ok(ll.length === MAX_LLAMADAS_TARJETA, `se cortó exactamente en el tope, no antes ni sin fin (${ll.length})`);
  assert.match(r.presupuestoAgotado ?? "", /Se agotó el tope de 80 llamadas[\s\S]*necesita tu revisión/);
  assert.ok(r.avisos.some(a => /necesita tu revisión/.test(a)));
  // un valor explícito de la plantilla sigue mandando
  const ll2: Llamada[] = [];
  const r2 = await producirEpisodio(ENTRADA, { esc: escaleras(ll2, () => ({ seccion: { nada: true } })), vision: { ve: false, motivo: "doble" }, motor: motorDoble([]), reintentos: 200, maxLlamadas: 7 });
  assert.equal(ll2.length, 7); assert.match(r2.presupuestoAgotado ?? "", /tope de 7 llamadas/);
  // una corrida normal NO queda marcada
  const ok = await producirEpisodio(ENTRADA, { esc: escaleras([]), vision: { ve: false, motivo: "doble" }, motor: motorDoble([]) });
  assert.equal(ok.presupuestoAgotado, undefined); assert.equal(ok.ok, true);
});
test("r8: el 16 heredado de fábrica no manda (rige 80) y el aviso de tope agotado dice el tope real y cuánto gastó cada rol", async () => {
  const { topeDeTarjeta, MAX_LLAMADAS_TARJETA } = await import("../src/runner/produccion/episodio");
  const ll: Llamada[] = [];
  const r = await producirEpisodio(ENTRADA, { esc: escaleras(ll, () => ({ seccion: { nada: true } })), vision: { ve: false, motivo: "doble" }, motor: motorDoble([]), reintentos: 200, maxLlamadas: topeDeTarjeta(16) });
  assert.equal(ll.length, MAX_LLAMADAS_TARJETA, "con el 16 de fábrica en la tarjeta se gastó el tope por defecto, no 16");
  assert.equal(r.topeLlamadas, 80);
  assert.match(r.presupuestoAgotado ?? "", /Se agotó el tope de 80 llamadas[\s\S]*el de fábrica[\s\S]*Gastó 80: historia 80[\s\S]*Reservas propias: juez 0\/10, crítico 0\/6, correcciones 0\/32/);
  assert.equal(Object.values(r.llamadasPorRol ?? {}).reduce((x, y) => x + y, 0), 80, "lo que gastó cada rol suma el tope");
  const ll2: Llamada[] = [];
  const r2 = await producirEpisodio(ENTRADA, { esc: escaleras(ll2, () => ({ seccion: { nada: true } })), vision: { ve: false, motivo: "doble" }, motor: motorDoble([]), reintentos: 200, maxLlamadas: topeDeTarjeta(7) });
  assert.equal(ll2.length, 7); assert.match(r2.presupuestoAgotado ?? "", /tope de 7 llamadas[\s\S]*el que fija la tarjeta/);
});
