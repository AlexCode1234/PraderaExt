/**
 * Director de video en tres roles + huella visual anti-repetición (2026-11-21). Sin red, sin IA real, sin navegador: IA falsa entrada → salida.
 * Caso real: Homura corrida 2 veces el mismo día → videos iguales (gancho → lámina → comparador → cta; cámara «acercar» en las 5 escenas).
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as path from "node:path";
import { catalogo } from "../src/runner/guion";
import type { NivelDirector } from "../src/runner/director";
import { huellaDe, similitud, bigramas, jaccard, coincidenciaCamaras, compararConHistorial, recursoDeFormato, normalizarHuellas, agregarHuella, vaciasHuellas, MAX_HUELLAS, type Huella } from "../src/runner/huellaVisual";
import { validarGuionista, validarArte, validarCamara, ensamblarPlan, numerosDe, dirigirPorRoles, correrRol, rolDeErrorPlan, rolVideoDeFalla, promptSistemaArte, tablaRecursos, type PlanGuionista, type EscalerasRoles } from "../src/runner/directorRoles";
import { loadSkills } from "../src/agent/skills";
import { skillsDeDirector, skillsParaPaso } from "../src/agent/contextoCapacidades";

const cat = catalogo();
const FUENTE = "Google dice que Neon corre hasta 3 veces más rápido que Carbon. En su prueba, Neon tardó 12 segundos y Carbon 36 segundos.";
const guionista = (o: { datos?: unknown; extra?: Record<string, unknown> } = {}) => JSON.stringify({
  titulo: "Neon contra Carbon",
  beats: [
    { rol: "gancho", voz: "Google promete un lenguaje hasta tres veces más rápido que el anterior.", intencion: "Un objeto concreto bajo luz fría que sugiere velocidad", ...o.extra },
    { rol: "desarrollo", voz: "Según Google, Neon tardó 12 segundos donde Carbon tardó 36 segundos.", intencion: "Dos barras que comparan los tiempos anunciados por el proveedor" },
    { rol: "desarrollo", voz: "Es una promesa del proveedor, no una medición independiente de terceros.", intencion: "Una frase clave en grande sobre fondo oscuro" },
    { rol: "cierre", voz: "Prueba la misma tarea con los dos y compara tú mismo el resultado.", intencion: "Una llamada a la acción simple y clara" },
  ],
  datosDuros: o.datos ?? [{ etiqueta: "Carbon", valor: 36, unidad: "s" }, { etiqueta: "Neon", valor: 12, unidad: "s" }],
  musica: { genero: "percusion-anuncio", energia: "alta", descripcion: "driving electronic pulse, no vocals" },
});
const direccion = { paleta: { fondo: "#0a1020", texto: "#eef2ff", acento: "#4cc9f0", acento2: "#f72585" }, ritmo: "rapido", transicion: "zoom", tipografia: { titular: "Anton", cuerpo: "Space Grotesk" }, fondo: { tipo: "malla" }, luz: { velo: "abajo", "viñeta": 0.3 }, semilla: 11 };
const PROMPT_IMG = "wide cinematic shot of a glowing robotic hand placing a chess piece, 35mm lens, cold blue rim light, tense calm mood, cyan and magenta palette";
const escA = [
  { beat: 1, recurso: "imagen", formato: "imagen-fondo", datos: { texto: "Neon *vs* Carbon", sub: "según Google" }, prompt: PROMPT_IMG },
  { beat: 2, recurso: "grafico", formato: "grafico-barras", datos: { titulo: "Tiempo de la prueba", etiquetas: ["Carbon", "Neon"], valores: [36, 12], unidad: "s" } },
  { beat: 3, recurso: "tipografia", formato: "bloque", datos: { texto: "Una promesa, no una medición" } },
  { beat: 4, recurso: "tipografia", formato: "cta", datos: { texto: "Pruébalo tú", accion: "Compara el resultado" } },
];
const escB = [
  { beat: 1, recurso: "tipografia", formato: "gancho", datos: { frase: "¿Tres veces más *rápido*?" } },
  { beat: 2, recurso: "grafico", formato: "contador", datos: { valor: 12, sufijo: " s", etiqueta: "Neon en la prueba" } },
  { beat: 3, recurso: "tipografia", formato: "lista", datos: { titulo: "Qué falta", items: ["Misma tarea", "Mismo criterio", "Medición libre"] } },
  { beat: 4, recurso: "tipografia", formato: "cta", datos: { texto: "Pruébalo tú", accion: "Compara el resultado" } },
];
const arte = (escenas: unknown[]) => JSON.stringify({ estilo: "neon", direccion, subtitulos: { modo: "frase" }, escenas });
const SONIDO_OK = [
  { escena: 1, capa: "AMB", fuente: "server room hum", material: "metal racks", accion: "steady low drone", espacio: "large data hall", distancia: "far", intensidad: "soft", nivel_voz_db: -22, loop: true },
  { escena: 4, capa: "SFX", fuente: "soft ui button", material: "plastic", accion: "clicks once", espacio: "quiet room", distancia: "close", intensidad: "soft", nivel_voz_db: -14 },
];
const camaraOk = JSON.stringify({ sonido: SONIDO_OK, escenas: [
  { beat: 1, encuadre: "general", camara: "orbita", transicion: "zoom", corteAlGolpe: true },
  { beat: 2, encuadre: "detalle", camara: "izquierda", transicion: "deslizar", corteAlGolpe: false },
  { beat: 3, encuadre: "medio", camara: "acercar", transicion: "fundido", corteAlGolpe: false },
  { beat: 4, encuadre: "medio", camara: "alejar", transicion: "corte", corteAlGolpe: true },
] });
const gOk = validarGuionista(guionista(), { fuente: FUENTE, duracion: 30 }).valor!;
const FECHA = "2026-11-21T10:00:00.000Z", HOY = new Date(FECHA);

// ---------------------------------------------------------------- huella
test("huella: bigramas, Jaccard y cámaras posición a posición (solo cuentan movimientos reales)", () => {
  assert.deepEqual([...bigramas(["gancho", "lamina", "cta"])], ["gancho>lamina", "lamina>cta"]);
  assert.deepEqual([...bigramas(["solo"])], ["solo"]);
  assert.equal(jaccard(bigramas(["a", "b", "c"]), bigramas(["a", "b", "d"])), 1 / 3);
  assert.equal(jaccard(new Set(), new Set()), 0);
  assert.equal(coincidenciaCamaras(["acercar", "acercar", "ninguna"], ["acercar", "alejar", "ninguna"]), 0.5);
  assert.equal(coincidenciaCamaras(["ninguna", "ninguna"], ["ninguna", "ninguna"]), 0, "ninguna contra ninguna no es repetir");
  assert.equal(recursoDeFormato("imagen-fondo"), "imagen"); assert.equal(recursoDeFormato("grafico-barras"), "grafico"); assert.equal(recursoDeFormato("captura"), "captura");
  assert.equal(recursoDeFormato("lamina"), "pieza"); assert.equal(recursoDeFormato("cta"), "tipografia");
});

const mk = (formatos: string[], camaras: string[], acento = "#4cc9f0", fecha = "2026-11-20T10:00:00Z"): Huella => huellaDe({ escenas: formatos.map((formato, i) => ({ formato, camara: camaras[i] })), direccion: { paleta: { fondo: "#0a1020", acento } } }, fecha);

test("similitud: igual = 100 %, distinta de verdad < 60 %, y la mezcla pesa 45/25/20/10", () => {
  const ayer = mk(["gancho", "lamina", "comparador", "cta"], ["acercar", "acercar", "acercar", "acercar"]);
  assert.equal(similitud(ayer, ayer).total, 1);
  const otro = mk(["imagen-fondo", "grafico-barras", "captura", "lista"], ["orbita", "izquierda", "ninguna", "alejar"], "#f72585");
  assert.ok(similitud(ayer, otro).total < 0.2, String(similitud(ayer, otro).total));
  const camaraOtra = mk(["gancho", "lamina", "comparador", "cta"], ["orbita", "izquierda", "derecha", "alejar"], "#f72585");
  const s = similitud(ayer, camaraOtra);
  assert.deepEqual([s.formatos, s.camaras, s.recursos, s.paleta, s.total], [1, 0, 1, 0, 0.65]);
  assert.equal(similitud(ayer, mk(["imagen-fondo", "grafico-barras", "captura", "lista"], ["acercar", "acercar", "acercar", "acercar"], "#f72585")).total, 0.25);
});

test("repetición: el motivo es concreto («repite gancho→lámina→comparador→cta de ayer»), con id estable y apunta al rol", () => {
  const ayer = mk(["gancho", "lamina", "comparador", "cta"], ["acercar", "acercar", "acercar", "acercar"]);
  const hoy = mk(["gancho", "lamina", "comparador", "cta"], ["orbita", "izquierda", "derecha", "alejar"], "#f72585", FECHA);
  const r = compararConHistorial(hoy, [ayer], { hoy: HOY });
  assert.equal(r.repite, true); assert.equal(r.similitud, 0.65); assert.deepEqual(r.culpables, ["arte"]); assert.deepEqual(r.ids, ["tecnica-repetida"]);
  assert.match(r.motivo, /repite gancho→lámina→comparador→cta de ayer/); assert.match(r.motivo, /65 %/); assert.match(r.motivo, /^\[tecnica-repetida\]/);
  const casi = compararConHistorial(mk(["gancho", "lamina", "comparador", "cta"], ["acercar", "acercar", "acercar", "acercar"], "#4cc9f0", FECHA), [ayer], { hoy: HOY });
  assert.deepEqual(casi.culpables, ["arte", "camara"]); assert.deepEqual(casi.ids, ["tecnica-repetida", "camara-monotona"]); assert.match(casi.motivo, /movimientos de cámara «acercar, acercar, acercar, acercar» de ayer/);
  const distinto = compararConHistorial(mk(["imagen-fondo", "grafico-barras", "captura", "lista"], ["orbita", "izquierda", "ninguna", "alejar"], "#f72585", FECHA), [ayer], { hoy: HOY });
  assert.equal(distinto.repite, false); assert.deepEqual(distinto.ids, ["huella-distinta"]);
  const viejo = [ayer, ...Array.from({ length: 5 }, (_, i) => mk(["titular", "carrusel", "oferta", "cta"], ["arriba", "abajo", "derecha", "orbita"], "#111111", `2026-11-1${i}T10:00:00Z`))];
  assert.equal(compararConHistorial(hoy, viejo, { hoy: HOY }).repite, false, "la de ayer quedó fuera de las últimas 5");
  assert.equal(compararConHistorial(hoy, [], { hoy: HOY }).repite, false);
});

test("persistencia de huellas: normaliza lo ilegible y guarda solo las últimas 5", () => {
  assert.deepEqual(normalizarHuellas("basura"), vaciasHuellas()); assert.deepEqual(normalizarHuellas({ huellas: [null, { formatos: [] }] }).huellas, []);
  let l = vaciasHuellas(); for (let i = 0; i < 8; i++) l = agregarHuella(l, mk(["gancho", "cta"], ["acercar", "ninguna"], "#4cc9f0", `2026-11-0${i + 1}T00:00:00Z`));
  assert.equal(l.huellas.length, MAX_HUELLAS); assert.equal(l.huellas[0].fecha.slice(0, 10), "2026-11-04");
  assert.deepEqual(normalizarHuellas(JSON.parse(JSON.stringify(l))).huellas[0].recursos, ["tipografia", "tipografia"]);
});

// ---------------------------------------------------------------- validadores
test("Guionista: acepta beats con cifras reales y rechaza formatos, cifras inventadas y beats mal ordenados", () => {
  const ok = validarGuionista(guionista(), { fuente: FUENTE, duracion: 30 });
  assert.equal(ok.ok, true, ok.errores.join("|")); assert.equal(ok.valor!.beats.length, 4); assert.deepEqual(ok.valor!.beats.map(b => b.rol), ["gancho", "desarrollo", "desarrollo", "cierre"]);
  assert.deepEqual(ok.valor!.datosDuros.map(d => d.valor), [36, 12]);
  const conFormato = validarGuionista(guionista({ extra: { formato: "lamina" } }), { fuente: FUENTE });
  assert.equal(conFormato.ok, false); assert.match(conFormato.errores.join(" "), /no elige formatos/);
  const inventada = validarGuionista(guionista({ datos: [{ etiqueta: "Neon", valor: 47, unidad: "s" }] }), { fuente: FUENTE });
  assert.equal(inventada.ok, false); assert.match(inventada.errores.join(" "), /cifra 47 no aparece en la noticia/);
  assert.equal(validarGuionista(guionista({ datos: [] }), { fuente: FUENTE }).ok, true, "sin cifras es válido: mejor vacío que inventado");
  const mal = JSON.parse(guionista()); mal.beats[0].rol = "desarrollo";
  assert.match(validarGuionista(JSON.stringify(mal), { fuente: FUENTE }).errores.join(" "), /primer beat debe ser el «gancho»/);
  mal.beats = mal.beats.slice(0, 2); assert.match(validarGuionista(JSON.stringify(mal), { fuente: FUENTE }).errores.join(" "), /de 3 a 7 beats/);
  assert.equal(validarGuionista("no es json", {}).ok, false);
  const largo = JSON.parse(guionista()); largo.beats[1].voz = Array(120).fill("palabra").join(" ");
  assert.match(validarGuionista(JSON.stringify(largo), { fuente: FUENTE, duracion: 30 }).errores.join(" "), /La narración dura cerca de/);
  assert.deepEqual(numerosDe("1.200 y 1,5 y 12%"), [1200, 1.5, 12]);
});

test("Director de arte: ≥2 tipos de recurso, imagen si hay generador local, máximo de imágenes y gráficos solo con cifras del Guionista", () => {
  const v = (escenas: unknown[], o: { maxImagenes?: number; imagenesLocales?: boolean; g?: PlanGuionista } = {}) => validarArte(arte(escenas), { cat, guionista: o.g ?? gOk, maxImagenes: o.maxImagenes ?? 3, imagenesLocales: o.imagenesLocales });
  const ok = v(escA, { imagenesLocales: true }); assert.equal(ok.ok, true, ok.errores.join("|")); assert.deepEqual(ok.valor!.escenas.map(e => e.recurso), ["imagen", "grafico", "tipografia", "tipografia"]);
  const mismo = v(escB.map(e => ({ ...e, recurso: "tipografia", formato: e.beat === 2 ? "lista" : e.formato, datos: e.beat === 2 ? { titulo: "x", items: ["a", "b"] } : e.datos })));
  assert.equal(mismo.ok, false); assert.match(mismo.errores.join(" "), /mismo tipo de recurso/);
  const sinImg = v(escB, { imagenesLocales: true }); assert.equal(sinImg.ok, false); assert.match(sinImg.errores.join(" "), /al menos un beat debe usar una imagen generada/);
  assert.equal(v(escB, { imagenesLocales: false }).ok, true, "sin generador no se exige imagen");
  assert.match(v(escA, { imagenesLocales: false }).errores.join(" "), /No hay generación de imágenes disponible/);
  assert.match(v(escA, { maxImagenes: 0 }).errores.join(" "), /máximo 0/);
  const dos = escA.map(e => (e.beat === 3 ? { ...e, recurso: "imagen", formato: "imagen-fondo", datos: { texto: "x" }, prompt: PROMPT_IMG } : e));
  assert.match(v(dos, { maxImagenes: 1 }).errores.join(" "), /Pediste 2 imágenes y el máximo es 1/);
  const ajenas = escA.map(e => (e.beat === 2 ? { ...e, datos: { ...e.datos, valores: [36, 99] } } : e));
  assert.match(v(ajenas).errores.join(" "), /cifras que no son datos duros del Guionista \(99\)/);
  assert.match(v(escA, { g: { ...gOk, datosDuros: [] } }).errores.join(" "), /no entregó datos duros/);
  assert.match(v(escA.map(e => (e.beat === 3 ? { ...e, recurso: "grafico" } : e))).errores.join(" "), /es de recurso «tipografia», no «grafico»/);
  assert.match(v(escA.map(e => (e.beat === 3 ? { ...e, recurso: "modelo3d" } : e))).errores.join(" "), /modelo 3D|es de recurso/);
  assert.match(v(escA.slice(0, 3)).errores.join(" "), /una escena por beat: 4 \(trae 3\)/);
  assert.match(v(escA.map(e => (e.beat === 1 ? { ...e, prompt: "corto" } : e))).errores.join(" "), /necesita «prompt»/);
  assert.match(tablaRecursos(cat), /imagen: imagen-fondo, avatar/);
});

test("Director de cámara: sin repetir movimiento en escenas consecutivas y ≥3 distintos desde 4 escenas", () => {
  const mkc = (cams: string[]) => JSON.stringify({ sonido: SONIDO_OK, escenas: cams.map((c, i) => ({ beat: i + 1, encuadre: "medio", camara: c, transicion: "fundido", corteAlGolpe: false })) });
  assert.equal(validarCamara(camaraOk, { n: 4, beats: gOk.beats }).ok, true);
  const rep = validarCamara(mkc(["acercar", "acercar", "izquierda", "orbita"]), { n: 4, beats: gOk.beats }); assert.equal(rep.ok, false); assert.match(rep.errores.join(" "), /Las escenas 1 y 2 repiten el movimiento «acercar»/);
  const pocos = validarCamara(mkc(["acercar", "alejar", "acercar", "alejar"]), { n: 4, beats: gOk.beats }); assert.equal(pocos.ok, false); assert.match(pocos.errores.join(" "), /al menos 3 movimientos de cámara distintos \(hoy: acercar, alejar\)/);
  assert.equal(validarCamara(mkc(["acercar", "alejar", "acercar"]), { n: 3, sonido: false }).ok, true, "con menos de 4 escenas basta con no repetir seguidas");
  assert.equal(validarCamara(mkc(["ninguna", "ninguna", "acercar", "alejar", "izquierda"]), { n: 5, sonido: false }).ok, true, "«ninguna» no es un movimiento: puede repetirse");
  assert.match(validarCamara(mkc(["volar", "alejar", "izquierda", "orbita"]), { n: 4, beats: gOk.beats }).errores.join(" "), /«camara» debe ser uno de/);
  assert.match(validarCamara(camaraOk, { n: 5, sonido: false }).errores.join(" "), /una entrada por escena: 5 \(trae 4\)/);
});

test("ensamblado: el plan final es el MISMO PlanDireccion de siempre (voz del beat, formato del arte, cámara y transición del montaje)", () => {
  const a = validarArte(arte(escA), { cat, guionista: gOk, maxImagenes: 3 }).valor!, c = validarCamara(camaraOk, { n: 4, beats: gOk.beats }).valor!;
  const p = ensamblarPlan(gOk, a, c, { aspecto: "9:16" }, cat);
  const g = p.guion as { escenas: Array<Record<string, unknown>> };
  assert.deepEqual(g.escenas.map(e => e.formato), ["imagen-fondo", "grafico-barras", "bloque", "cta"]); assert.equal(g.escenas[1].voz, gOk.beats[1].voz);
  assert.deepEqual(g.escenas.map(e => e.camara), ["orbita", "izquierda", "acercar", "alejar"]);
  assert.deepEqual(g.escenas[0].transicion, { tipo: "zoom", dur: 0.15 }); assert.deepEqual(g.escenas[3].transicion, { tipo: "corte" });
  assert.match(p.imagenes[0].prompt, /^wide cinematic shot/, "el prompt ya trae encuadre: no se antepone otro");
  const sinEnc = { ...a, escenas: a.escenas.map(e => (e.prompt ? { ...e, prompt: "a glowing robotic hand placing a chess piece, 35mm lens, cold blue rim light" } : e)) };
  assert.match(ensamblarPlan(gOk, sinEnc, { ...c, escenas: c.escenas.map(x => ({ ...x, encuadre: "detalle" as const })) }, {}, cat).imagenes[0].prompt, /^extreme close-up detail shot, a glowing/);
});

test("a qué rol vuelve cada rechazo", () => {
  assert.equal(rolDeErrorPlan("Falta una cámara en la escena 2"), "camara"); assert.equal(rolDeErrorPlan("El plan dura 57 s y el plan del día exige…"), "guionista"); assert.equal(rolDeErrorPlan("El PLAN DEL DÍA exige estos formatos"), "arte");
  assert.equal(rolVideoDeFalla("quieto"), "camara"); assert.equal(rolVideoDeFalla("sync"), "camara"); assert.equal(rolVideoDeFalla("contraste"), "arte"); assert.equal(rolVideoDeFalla("duracion"), "guionista"); assert.equal(rolVideoDeFalla("duck"), "camara"); assert.equal(rolVideoDeFalla("sfx-faltante"), "camara"); assert.equal(rolVideoDeFalla("tecnica-repetida"), "arte"); assert.equal(rolVideoDeFalla("camara-monotona"), "camara");
});

// ---------------------------------------------------------------- escalera por rol y orquestación con IA falsa
interface Registro { guionista: string[]; arte: string[]; camara: string[] }
/** IA falsa por nivel: reconoce el rol por su prompt de sistema y responde con `resp(rol, nivel, prompt, n)`. */
function escaleras(reg: Registro, resp: (rol: keyof Registro, nivel: string, prompt: string, n: number) => string): EscalerasRoles {
  const nivel = (nombre: string): NivelDirector => ({ nombre, ia: async (sistema, prompt) => {
    const rol: keyof Registro = /GUIONISTA/.test(sistema) ? "guionista" : /DIRECTOR DE ARTE/.test(sistema) ? "arte" : "camara";
    reg[rol].push(`${nombre}|${prompt}`); return resp(rol, nombre, prompt, reg[rol].length);
  } });
  return { guionista: [nivel("luna"), nivel("sol")], arte: [nivel("luna"), nivel("sol")], camara: [nivel("luna"), nivel("sol")] };
}
const entrada = { tema: "Neon contra Carbon", datos: FUENTE, duracion: 30, objetivo: "informar" as const, aspecto: "9:16", imagenesLocales: true };
const base = (rol: keyof Registro) => (rol === "guionista" ? guionista() : rol === "arte" ? arte(escA) : camaraOk);
const huellaAyer = () => huellaDe({ escenas: escA.map((e, i) => ({ formato: e.formato, camara: ["orbita", "izquierda", "acercar", "alejar"][i] })), direccion }, "2026-11-20T10:00:00.000Z");

test("tres roles: cada uno con su prompt y su validador entregan un PlanDireccion que valida (v1 no cambia)", async () => {
  const reg: Registro = { guionista: [], arte: [], camara: [] }, vistos: string[] = [];
  const r = await dirigirPorRoles(entrada, escaleras(reg, rol => base(rol)), { cat, hoy: HOY, historial: [], onRol: (rol, n) => vistos.push(`${rol}:${n.nombre}`) });
  assert.equal(r.segura, false, r.avisos.join("|") + " || " + (r.rechazos ?? []).join(" ## ")); assert.deepEqual([reg.guionista.length, reg.arte.length, reg.camara.length], [1, 1, 1]);
  assert.deepEqual(r.guion.escenas.map(e => e.formato), ["imagen-fondo", "grafico-barras", "bloque", "cta"]);
  assert.deepEqual(r.guion.escenas.map(e => e.voz), gOk.beats.map(b => b.voz)); assert.equal(r.imagenes.length, 1); assert.equal(r.imagenes[0].escena, 1); assert.match(r.imagenes[0].prompt, /No text, no logos/);
  assert.equal(r.musica.genero, "percusion-anuncio"); assert.equal(r.titulo, "Neon contra Carbon");
  assert.equal(r.roles.similitud, 0); assert.equal(r.roles.repitio, false); assert.deepEqual(r.roles.huella.formatos, ["imagen-fondo", "grafico-barras", "bloque", "cta"]);
  assert.match(r.nivel!, /guionista:luna · arte:luna · camara:luna/); assert.deepEqual(vistos, ["guionista:luna", "arte:luna", "camara:luna"]);
  assert.match(reg.arte[0], /BEATS DEL GUIONISTA/); assert.match(reg.arte[0], /DATOS DUROS.*36/); assert.match(reg.camara[0], /"formato":"grafico-barras"/); assert.doesNotMatch(reg.guionista[0], /grafico-barras/);
  assert.match(promptSistemaArte(cat, 3, { imagenesLocales: true }), /HAY generación local de imágenes: usa AL MENOS 1 imagen/);
});

test("escalera por rol: si el Director de arte no da la talla sube SOLO el arte; guionista y cámara se quedan en luna", async () => {
  const reg: Registro = { guionista: [], arte: [], camara: [] };
  const r = await dirigirPorRoles(entrada, escaleras(reg, (rol, nivel) => (rol === "arte" && nivel === "luna" ? "no sé qué hacer" : base(rol))), { cat, hoy: HOY, historial: [] });
  assert.equal(r.segura, false); assert.deepEqual(r.roles.nivel, { guionista: "luna", arte: "sol", camara: "luna" });
  assert.deepEqual([reg.guionista.length, reg.arte.length, reg.camara.length], [1, 4, 1], "arte: 3 intentos en luna (plan + 2 reintentos) y 1 en sol");
  assert.deepEqual(r.escalado, ["arte:luna"]); assert.match(reg.arte[3], /^sol\|[\s\S]*EL MODELO ANTERIOR \(luna\) NO DIO LA TALLA/);
  assert.match(reg.arte[1], /Tu respuesta anterior NO cumplió/); assert.equal(r.roles.llamadas.arte, 4);
});

test("correrRol: sin peldaño que valide devuelve ok=false con el último motivo (nunca lanza)", async () => {
  const r = await correrRol({ rol: "camara", niveles: [{ nombre: "luna", ia: async () => "{}" }], sistema: "s", prompt: () => "p", validar: t => validarCamara(t, { n: 4, beats: gOk.beats }), reintentos: 1 });
  assert.equal(r.ok, false); assert.equal(r.llamadas, 2); assert.match(r.errores.join(" "), /una entrada por escena/);
  const lanza = await correrRol({ rol: "camara", niveles: [{ nombre: "luna", ia: async () => { throw new Error("sin red"); } }], sistema: "s", prompt: () => "p", validar: t => validarCamara(t, { n: 4, beats: gOk.beats }), reintentos: 0 });
  assert.equal(lanza.ok, false); assert.match(lanza.errores[0], /la llamada a la IA falló: sin red/);
});

test("rechazo por repetición: el plan igual al de ayer vuelve al rol con el motivo concreto y sale distinto; el Guionista no se repite", async () => {
  const reg: Registro = { guionista: [], arte: [], camara: [] };
  const r = await dirigirPorRoles({ ...entrada, imagenesLocales: undefined }, escaleras(reg, (rol, _n, p) => (rol === "arte" && /se parece \d+ %/.test(p) ? arte(escB) : base(rol))), { cat, hoy: HOY, historial: [huellaAyer()] });
  assert.equal(r.segura, false, r.avisos.join("|")); assert.deepEqual(r.guion.escenas.map(e => e.formato), ["gancho", "contador", "lista", "cta"], r.avisos.join(" | ") + " ## " + (r.rechazos ?? []).join(" ## "));
  assert.equal(reg.guionista.length, 1, "el Guionista no vuelve a correr: lo repetido era lo visual"); assert.equal(reg.arte.length, 2);
  assert.match(reg.arte[1], /repite imagen fondo→grafico barras→bloque→cta de ayer/); assert.match(reg.arte[1], /Tu respuesta anterior NO cumplió/); assert.match(reg.arte[1], /\[tecnica-repetida/);
  assert.match(reg.camara[1], /movimientos de cámara «orbita, izquierda, acercar, alejar» de ayer/); assert.match(reg.camara[1], /camara-monotona/);
  assert.ok(r.rechazos!.some(x => /^repetición 1: .*100 %/.test(x))); assert.equal(r.roles.repitio, false); assert.ok(r.roles.similitud <= 0.6, String(r.roles.similitud));
  assert.ok(r.avisos.some(a => /control anti-repetición devolvió el plan 1 vez/.test(a)));
});

test("si el rol no logra diferenciarlo queda el menos parecido y se avisa (no bloquea el video)", async () => {
  const reg: Registro = { guionista: [], arte: [], camara: [] };
  const r = await dirigirPorRoles(entrada, escaleras(reg, rol => base(rol)), { cat, hoy: HOY, historial: [huellaAyer()] });
  assert.equal(r.segura, false); assert.equal(r.roles.repitio, true); assert.equal(r.roles.similitud, 1);
  assert.ok(r.avisos.some(a => /No logré diferenciar el video de los anteriores tras 3 devolución/.test(a)));
  assert.equal(reg.guionista.length, 1);
});

test("respaldo: si el Guionista no da un plan en ningún modelo, cae al Director de un solo llamado y lo avisa", async () => {
  const reg: Registro = { guionista: [], arte: [], camara: [] };
  const r = await dirigirPorRoles(entrada, escaleras(reg, rol => (rol === "guionista" ? "no es json" : base(rol))), { cat, hoy: HOY, historial: [], respaldo: async motivo => { assert.match(motivo, /Guionista/); return { titulo: "x", guion: { escenas: [{ formato: "gancho", datos: {} }] } as never, imagenes: [], musica: { genero: "lofi", energia: "baja", descripcion: "x" }, avisos: [], segura: true, intentos: 1, errores: [] }; } });
  assert.equal(r.segura, true); assert.match(r.avisos[0], /Los tres roles del Director no entregaron un plan/); assert.equal(reg.arte.length, 0, "sin beats no se llama al arte");
  assert.equal(reg.guionista.length, 6, "3 intentos en luna + 3 en sol");
});

test("skills por rol: existen, caben en el presupuesto y las nuevas entran enteras", async () => {
  const raiz = process.cwd(), skills = await loadSkills(path.join(raiz, "skills"), path.join(raiz, "test", ".out", "sin-skills-de-usuario"));
  for (const op of ["video-guionista", "video-arte", "video-camara"]) {
    const ids = skillsDeDirector(op), cargadas = skillsParaPaso(skills, "dirigir un video", "", 12_000, ids);
    assert.deepEqual(cargadas.map(s => s.id), ids, `${op}: el motor no cargó la lista completa`);
    assert.ok(cargadas.reduce((n, s) => n + s.body.length, 0) <= 12_000, op);
    for (const id of ids.filter(x => ["guionista", "direccion-de-arte", "direccion-camara-montaje", "diseno-de-sonido", "qa-audiovisual"].includes(x))) assert.equal(cargadas.find(s => s.id === id)!.body.length, skills.find(s => s.id === id)!.body.replace(/\r\n/g, "\n").length, `${op}: ${id} se recortó`);
  }
  assert.deepEqual(skillsDeDirector("video"), ["qa-audiovisual", "diseno-de-sonido", "direccion-camara-montaje", "direccion-guion", "direccion-de-video"], "el modo de un solo llamado no cambia");
});

// ---------------------------------------------------------------- segunda vuelta: cámaras nuevas, encuadre, sonido, biblioteca, nivel por rol
import { camaraPorDefecto } from "../src/runner/reglas";
import { CAMARAS, CAMARAS_NUEVAS } from "../src/runner/direccion";
import { ROL_DE_FALLA } from "../src/runner/director";
import { promptSistemaCamara, textoPlantillas } from "../src/runner/directorRoles";
import type { Hit } from "../src/runner/bibliotecaVideo";
import type { MetricasVideo } from "../src/runner/hoja";

const camsDe = (cams: string[], extra: Record<string, unknown> = {}) => JSON.stringify({ sonido: SONIDO_OK, ...extra, escenas: cams.map((c, i) => ({ beat: i + 1, encuadre: ["general", "medio", "detalle"][i % 3], camara: c, transicion: "fundido", corteAlGolpe: false })) });

test("cámara: usa el vocabulario completo (paralaje, foco, empuje-dato…), dolly-zoom una sola vez y el prompt lo documenta", () => {
  const v = validarCamara(camsDe(["paralaje", "foco", "empuje-dato", "temblor-mano"]), { n: 4, beats: gOk.beats });
  assert.equal(v.ok, true, v.errores.join("|")); assert.deepEqual(v.valor!.escenas.map(e => e.camara), ["paralaje", "foco", "empuje-dato", "temblor-mano"]);
  assert.match(validarCamara(camsDe(["dolly-zoom", "foco", "dolly-zoom", "paralaje"]), { n: 4, beats: gOk.beats }).errores.join(" "), /a lo más una vez/);
  assert.match(validarCamara(camsDe(["paneo-inercia", "paneo-inercia", "foco", "paralaje"]), { n: 4, beats: gOk.beats }).errores.join(" "), /repiten el movimiento «paneo-inercia»/);
  assert.match(validarCamara(camsDe(["foco", "paralaje", "foco", "paralaje"]), { n: 4, beats: gOk.beats }).errores.join(" "), /al menos 3 movimientos de cámara distintos/);
  const sis = promptSistemaCamara(); for (const c of CAMARAS_NUEVAS) assert.ok(sis.includes(`«${c}»`), c); assert.match(sis, /PLAN DE SONIDO/);
  const noImg = [0, 1, 2, 3, 4, 5].map(i => camaraPorDefecto("lista", i, 0));
  assert.ok(noImg.includes("paralaje") && noImg.includes("paneo-inercia"), "los defaults ya no son solo los 4 clásicos");
  assert.ok([0, 1, 2, 3].map(i => camaraPorDefecto("imagen-fondo", i, 0)).includes("foco")); assert.ok((CAMARAS as readonly string[]).includes("foco"));
});

test("el encuadre del Director de cámara va al campo `encuadre` de la escena (no solo al prompt de imagen) y el plan de sonido a audio.sonido", () => {
  const a = validarArte(arte(escA), { cat, guionista: gOk, maxImagenes: 3 }).valor!, c = validarCamara(camaraOk, { n: 4, beats: gOk.beats }).valor!;
  const p = ensamblarPlan(gOk, a, c, { aspecto: "9:16" }, cat), g = p.guion as { escenas: Array<Record<string, unknown>>; audio: { sonido: unknown[]; sfx: string } };
  assert.deepEqual(g.escenas.map(e => e.encuadre), ["general", "detalle", "medio", "medio"]); assert.equal(g.audio.sonido.length, 2); assert.equal(g.audio.sfx, "auto");
});

test("sonido: sin plan de sonido o sin efecto en la escena con acción física, el rol lo rechaza con el motivo (sfx-faltante)", () => {
  const sin = JSON.parse(camaraOk); delete sin.sonido;
  assert.match(validarCamara(JSON.stringify(sin), { n: 4, beats: gOk.beats }).errores.join(" "), /Falta el plan de sonido/);
  const accion: PlanGuionista = { ...gOk, beats: gOk.beats.map(b => (b.n === 3 ? { ...b, voz: "La puerta se cierra de golpe y el motor arranca." } : b)) };
  const v = validarCamara(camaraOk, { n: 4, beats: accion.beats }); assert.equal(v.ok, false); assert.match(v.errores.join(" "), /La escena 3 tiene una acción física.*sfx-faltante/);
  const con = JSON.parse(camaraOk); con.sonido.push({ escena: 3, capa: "SFX", fuente: "heavy metal door", material: "steel", accion: "slams shut", espacio: "concrete hallway", distancia: "close", intensidad: "hard", nivel_voz_db: -8 });
  assert.equal(validarCamara(JSON.stringify(con), { n: 4, beats: accion.beats }).ok, true);
  const esp = JSON.parse(camaraOk); esp.sonido[0].fuente = "el ruido de la calle"; assert.match(validarCamara(JSON.stringify(esp), { n: 4, beats: gOk.beats }).errores.join(" "), /INGLÉS/);
  assert.equal(ROL_DE_FALLA["tecnica-repetida"], "arte"); assert.equal(ROL_DE_FALLA["camara-monotona"], "camara");
});

const metr = (ok: boolean, id = "sfx-faltante"): MetricasVideo => ({ duracion: 30, escenas: 4, reglas: [{ id, ok, detalle: ok ? "bien" : "falta efecto en escena 3" }], ok, resumen: ok ? "todas pasan" : `FALLAN: ${id}` } as unknown as MetricasVideo);

test("falla medida de sonido (sfx-faltante) vuelve al Director de cámara, un peldaño más arriba; arte y guionista no se tocan", async () => {
  const reg: Registro = { guionista: [], arte: [], camara: [] }; let medidas = 0;
  const r = await dirigirPorRoles(entrada, escaleras(reg, rol => base(rol)), { cat, hoy: HOY, historial: [], medir: async () => metr(++medidas > 1) });
  assert.equal(medidas, 2); assert.deepEqual([reg.guionista.length, reg.arte.length, reg.camara.length], [1, 1, 2]);
  assert.match(reg.camara[1], /^sol\|[\s\S]*La hoja de contacto midió «sfx-faltante»: falta efecto en escena 3/); assert.equal(r.aprobado, true); assert.equal(r.roles.nivel.camara, "sol"); assert.equal(r.roles.indice.camara, 1);
  assert.equal(r.revisiones, 1); assert.ok(r.avisos.some(a => /devolviéndolo a: camara/.test(a)));
});

test("nivelInicial por rol: cada rol parte en su propio peldaño", async () => {
  const reg: Registro = { guionista: [], arte: [], camara: [] };
  const r = await dirigirPorRoles(entrada, escaleras(reg, rol => base(rol)), { cat, hoy: HOY, historial: [], inicio: { arte: 1 } });
  assert.match(reg.guionista[0], /^luna\|/); assert.match(reg.arte[0], /^sol\|/); assert.match(reg.camara[0], /^luna\|/); assert.deepEqual(r.roles.indice, { guionista: 0, arte: 1, camara: 0 });
});

// biblioteca: el arte recibe las mejores plantillas por beat, puede apoyarse en una (solo de las ofrecidas) y el resultado dice cuáles usó
const tpl = { formato: "pradera.videoTpl/1", id: "grafico-barras-1234abcd", nombre: "Barras comparativas", descripcion: "dos barras", motor: "pradera-canvas", estilos: ["neon"], etiquetas: ["grafico-barras"], necesita: { datos: true }, durTipica: 5, aspectos: ["9:16"],
  parametros: [{ clave: "titulo", tipo: "texto", defecto: "Comparación" }, { clave: "etiquetas", tipo: "lista", defecto: ["A", "B"] }, { clave: "valores", tipo: "lista", defecto: [1, 2] }], cuerpo: { tipo: "escena-pradera", escena: { formato: "grafico-barras", datos: { titulo: "Comparación", etiquetas: ["A", "B"], valores: [1, 2] } } },
  procedencia: { origen: "manual", detalle: "t", fecha: FECHA, hash: "x" }, metricas: { usos: 0, pasoHoja: 0, ultimoUso: null } } as never;
const hitDe = (): Hit => ({ plantilla: tpl, puntaje: 5, razones: [] });

test("biblioteca: el arte ve las plantillas ofrecidas por beat, una escena puede apoyarse en una (datos = sus parámetros con tu contenido) y no en otra", async () => {
  const pedidos: unknown[] = [], reg: Registro = { guionista: [], arte: [], camara: [] };
  const conPlantilla = arte(escA.map(e => (e.beat === 2 ? { beat: 2, recurso: "grafico", plantilla: "grafico-barras-1234abcd", datos: { titulo: "Tiempo de la prueba", etiquetas: ["Carbon", "Neon"], valores: [36, 12] } } : e)));
  const r = await dirigirPorRoles(entrada, escaleras(reg, rol => (rol === "arte" ? conPlantilla : base(rol))), { cat, hoy: HOY, historial: [], biblioteca: { buscar: p => { pedidos.push(p); return [hitDe()]; } } });
  assert.equal(r.segura, false, r.avisos.join("|") + (r.rechazos ?? []).join("#")); assert.equal(pedidos.length, 4, "una búsqueda por beat"); assert.match(JSON.stringify(pedidos[1]), /pradera-canvas/);
  assert.match(reg.arte[0], /PLANTILLAS DE LA BIBLIOTECA[\s\S]*«grafico-barras-1234abcd» \(Barras comparativas; formato grafico-barras/); assert.deepEqual(r.roles.plantillas, ["grafico-barras-1234abcd"]);
  assert.deepEqual(r.guion.escenas[1].datos.valores, [36, 12]); assert.equal(r.guion.escenas[1].formato, "grafico-barras");
  // una plantilla que no se ofreció se rechaza
  const reg2: Registro = { guionista: [], arte: [], camara: [] };
  const r2 = await dirigirPorRoles(entrada, escaleras(reg2, rol => (rol === "arte" ? conPlantilla : base(rol))), { cat, hoy: HOY, historial: [] });
  assert.ok(r2.rechazos!.some(x => /plantilla «grafico-barras-1234abcd» no está entre las que se te ofrecieron/.test(x)) || r2.segura);
  assert.equal(textoPlantillas([{ beat: 1, hits: [] }]), "");
});

test("biblioteca caída: el Director sigue sin ella y lo avisa", async () => {
  const reg: Registro = { guionista: [], arte: [], camara: [] };
  const r = await dirigirPorRoles(entrada, escaleras(reg, rol => base(rol)), { cat, hoy: HOY, historial: [], biblioteca: { buscar: () => { throw new Error("disco lleno"); } } });
  assert.equal(r.segura, false); assert.ok(r.avisos.some(a => /No pude consultar la biblioteca de plantillas: disco lleno/.test(a)));
});

// ---------------------------------------------------------------- J2 (2026-11-27): el motor de tres roles devuelve FALLAS localizadas, no texto libre
import { ROL_DE_FALLA, CAMPO_DE_REGLA, rolDeResponsable, fallaDeMedicion } from "../src/runner/director";
import { rolVideoDeResponsable, fallaDeErrorPlan, fallasDeRepeticion } from "../src/runner/directorRoles";
import { enrutar } from "../src/runner/veredicto";

test("J2: ROL_DE_FALLA se deriva de enrutar (un solo mapa campo→responsable) y no cambia ningún valor de antes", () => {
  const ANTES: Record<string, string> = {
    sync: "montaje", "sfx-faltante": "sonido", duck: "sonido", lufs: "sonido",
    quieto: "camara", "toma-sostenida": "camara", golpes: "camara", "personajes-superpuestos": "camara", "personajes-cortados": "camara",
    "movimiento-real": "arte", composicion: "arte", "variedad-recursos": "arte", contraste: "arte", "zona-segura": "arte", "subtitulo-solapado": "arte", formatos: "arte", presencia: "arte", peso: "arte",
    duracion: "guion", "tecnica-repetida": "arte", "camara-monotona": "camara", "huella-distinta": "arte",
  };
  assert.deepEqual({ ...ROL_DE_FALLA }, ANTES);
  for (const [id, c] of Object.entries(CAMPO_DE_REGLA)) {
    if (id === "sync") continue;                                          // el rol de montaje no existe como responsable de una falla: su responsable es la cámara
    assert.equal(ROL_DE_FALLA[id], rolDeResponsable(enrutar({ donde: { campo: c.campo }, responsable: c.responsable })), id);
    assert.equal(fallaDeMedicion(id, "x").responsable, enrutar({ donde: { campo: c.campo }, responsable: c.responsable }), id);
  }
  // el rol de video sale del mismo responsable (antes salía de otra tabla): mismos resultados que rolVideoDeFalla de siempre
  assert.deepEqual(["sfx-faltante", "sync", "movimiento-real", "duracion", "texto-cortado", "desconocida", "camara-monotona"].map(rolVideoDeFalla), ["camara", "camara", "arte", "guionista", "arte", "guionista", "camara"]);
  assert.equal(rolVideoDeResponsable("escenas"), "guionista"); assert.equal(rolVideoDeResponsable("animador"), "arte");
});

test("J2: una falla medida es una Falla (dónde, qué, cómo corregir, responsable) y un error del plan nombra su escena si la trae", () => {
  const f = fallaDeMedicion("sfx-faltante", "falta efecto en escena 3", 3);
  assert.deepEqual([f.id, f.donde, f.responsable], ["medida-sfx-faltante-e3", { campo: "audio", escena: 3 }, "sonido"]); assert.match(f.que, /midió «sfx-faltante»: falta efecto/); assert.match(f.como_corregir, /Corrige lo medido/);
  const e = fallaDeErrorPlan("La escena 2 cambia de cámara sin transición"), e2 = fallaDeErrorPlan("La escena 7 cambia de cámara sin transición");
  assert.deepEqual([e.donde, e.responsable], [{ campo: "visual", escena: 2 }, "camara"]); assert.equal(e.id.replace(/\d/g, ""), e2.id.replace(/\d/g, ""));
  assert.equal(fallaDeErrorPlan("El plan dura 41 s y debe durar 30").responsable, "historia");
  assert.deepEqual(fallasDeRepeticion({ culpables: ["arte", "camara"], motivo: "se parece" }).map(x => [x.id, x.responsable]), [["repeticion-arte", "arte"], ["repeticion-camara", "camara"]]);
});

test("J2: la medición devuelve al rol textoParaResponsable(fallas, su trabajo anterior); al volver, verificar da la falla por resuelta", async () => {
  const reg: Registro = { guionista: [], arte: [], camara: [] };
  const r = await dirigirPorRoles(entrada, escaleras(reg, rol => base(rol)), { cat, hoy: HOY, historial: [], medir: async () => metr(false === (reg.camara.length < 2)) });
  assert.match(reg.camara[1], /El juez encontró esta falla en tu trabajo\. Corrige cada una y no cambies lo que no se menciona:/);
  assert.match(reg.camara[1], /1\. \[medida-sfx-faltante\] audio — Qué falló: La hoja de contacto midió «sfx-faltante»: falta efecto en escena 3 — Cómo corregirla: Corrige lo medido en «sfx-faltante»/);
  assert.match(reg.camara[1], /TU TRABAJO ANTERIOR \(corrígelo; no lo entregues igual\):\n\{"sonido"/, "va su propio JSON anterior");
  assert.equal(r.fallasResueltas, 1); assert.equal(r.fallasAbiertas, undefined); assert.equal(r.aprobado, true);
  assert.ok(r.avisos.some(a => /Verificación tras la hoja de contacto: resueltas medida-sfx-faltante · abiertas ninguna/.test(a)), r.avisos.join("|"));
});

test("J2: tras agotar las vueltas lo que sigue abierto queda redactado para una persona (medición que no mejora y repetición que no se diferencia)", async () => {
  const reg: Registro = { guionista: [], arte: [], camara: [] };
  const m = await dirigirPorRoles(entrada, escaleras(reg, rol => base(rol)), { cat, hoy: HOY, historial: [], medir: async () => metr(false) });
  assert.equal(m.aprobado, false); assert.equal(m.fallasAbiertas?.length, 1); assert.equal(m.fallasAbiertas![0].responsable, "sonido"); assert.equal(m.fallasResueltas, undefined);
  assert.ok(m.avisos.some(a => /^Fallas abiertas: General \(audio\): La hoja de contacto midió «sfx-faltante»: falta efecto en escena 3\. Corrección pedida: Corrige lo medido en «sfx-faltante»/.test(a)), m.avisos.join("|"));
  const reg2: Registro = { guionista: [], arte: [], camara: [] };
  const rp = await dirigirPorRoles(entrada, escaleras(reg2, rol => base(rol)), { cat, hoy: HOY, historial: [huellaAyer()] });
  assert.deepEqual(rp.fallasAbiertas?.map(x => x.id).sort(), ["repeticion-arte", "repeticion-camara"]);
  assert.ok(rp.avisos.some(a => /^Fallas abiertas: General \(visual\): \[tecnica-repetida/.test(a)), rp.avisos.join("|"));
  assert.match(reg2.arte[1], /\[repeticion-arte\] visual — Qué falló:/, "el rol recibe la falla con su lugar, no un motivo suelto");
});
