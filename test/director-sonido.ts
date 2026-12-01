/**
 * Plan de sonido del Director (fase 1, 2026-11-20): el Director planifica el sonido por escena, la hoja mide el audio del render final,
 * cada falla dice qué rol la corrige y elevenSfx usa el modelo vigente. Todo con dobles: nada llama a ElevenLabs ni a ningún servicio pagado.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { catalogo, compilarGuion, type Guion } from "../src/runner/guion";
import { validarPlan, promptSistemaDirector, corregirPorMetricas, rolDeFalla, ROL_DE_FALLA, type DirectorResultado, type PlanDireccion } from "../src/runner/director";
import { armarMetricas, AUDIO_CALIBRADO, SYNC_MIN_PCT, type MetricasVideo } from "../src/runner/hoja";
import { fallasDe, GUIA } from "../src/runner/leccionesDirector";
import { promptSfx, escenasConAccion, type EfectoPlan } from "../src/runner/sonido";
import { elevenSfx, ELEVEN_SFX_MODELO } from "../src/runner/eleven";
import type { Medida } from "../src/runner/oido";
import type { AnalisisPagina } from "../src/runner/video";
import "./director-sonido-fase2";      // fase 2: efectos generados, caché, tope, duck de pistas y lecciones de aviso

const cat = catalogo();
const efecto = (o: Partial<EfectoPlan> = {}): EfectoPlan => ({ escena: 2, capa: "SFX", fuente: "heavy metal door", material: "steel", accion: "slams shut", espacio: "concrete hallway", distancia: "close", intensidad: "hard", nivel_voz_db: -8, ...o });
const planBase = (audio?: unknown, voz2 = "Planifican, usan herramientas y se corrigen.") => ({
  titulo: "Agentes", guion: { aspecto: "9:16", estilo: "neon", direccion: { paleta: { fondo: "#0a1020", texto: "#eef2ff", acento: "#4cc9f0", acento2: "#f72585" }, ritmo: "rapido", transicion: "zoom", tipografia: { titular: "Anton", cuerpo: "Space Grotesk" }, fondo: { tipo: "malla" }, luz: { velo: "abajo", "viñeta": 0.3 }, semilla: 11 }, subtitulos: { modo: "frase" },
    escenas: [{ formato: "imagen-fondo", datos: { texto: "Los agentes *ya trabajan*", sub: "Agentes" }, voz: "Los agentes de inteligencia artificial ya trabajan solos.", camara: "orbita" }, { formato: "lista", datos: { titulo: "Lo clave", items: ["Planifican", "Usan herramientas", "Se corrigen"] }, voz: voz2, camara: "izquierda" }, { formato: "cta", datos: { texto: "Pruébalo hoy", accion: "Sigue leyendo" }, voz: "Pruébalo hoy mismo." }],
    ...(audio !== undefined ? { audio } : {}) },
  imagenes: [], musica: { genero: "percusion-anuncio", energia: "alta", descripcion: "driving electronic pulse, no vocals" },
});
const validar = (p: unknown) => validarPlan(p, { cat, reglas: false });

test("plan con sonido válido: efectos por escena y secciones de música se conservan", () => {
  const v = validar(planBase({ sfx: "auto", musica: { genero: "percusion-anuncio", energia: "alta", bpm: 120, secciones: [{ de: 0, a: 4, energia: "baja", bpm: 110 }, { de: 4, a: 9, energia: "alta" }] }, sonido: [efecto(), efecto({ escena: 1, capa: "AMB", fuente: "city street at night", material: "wet asphalt", accion: "distant traffic hum", espacio: "open street", distancia: "far", intensidad: "soft", nivel_voz_db: -24, loop: true })] }));
  assert.deepEqual(v.errores, []); assert.ok(v.ok);
  const a = v.plan!.guion.audio!;
  assert.equal(a.sonido!.length, 2); assert.equal(a.sonido![0].capa, "SFX"); assert.equal(a.sonido![1].loop, true);
  assert.deepEqual((a.musica as { secciones: unknown[] }).secciones.length, 2);
  assert.match(promptSfx(a.sonido![0]), /^heavy metal door slams shut on steel, in concrete hallway, close distance, hard intensity$/);
});

test("plan con sonido inválido: cada campo malo da un error para reintentar (no se ignora)", () => {
  const casos: Array<[Partial<EfectoPlan> | Record<string, unknown>, RegExp]> = [
    [{ escena: 9 }, /escena.*que exista \(1 a 3\)/], [{ capa: "RT" }, /«capa» debe ser AMB, FOL, SFX/],
    [{ fuente: "puerta de metal" }, /«fuente» debe estar en INGLÉS/], [{ accion: "sounds like a Hans Zimmer drum" }, /no puede nombrar artistas/],
    [{ material: "" }, /«material» es obligatorio/], [{ distancia: "lejos" }, /«distancia» debe ser close, mid, far/],
    [{ intensidad: "loud" }, /«intensidad» debe ser soft, medium, hard/], [{ nivel_voz_db: 5 }, /«nivel_voz_db».*-36 y 0/],
    [{ nivel_voz_db: "alto" }, /«nivel_voz_db»/], [{ at: -1 }, /«at»/], [{ loop: "si" }, /«loop» debe ser true o false/],
  ];
  for (const [mal, re] of casos) {
    const v = validar(planBase({ sonido: [efecto(mal as Partial<EfectoPlan>)] }));
    assert.equal(v.ok, false, JSON.stringify(mal)); assert.ok(v.errores.some(e => re.test(e)), `${JSON.stringify(mal)} → ${v.errores.join(" | ")}`);
  }
  assert.ok(validar(planBase({ sonido: "mucho ruido" })).errores.some(e => /«audio.sonido» debe ser una lista/.test(e)));
  assert.ok(validar(planBase({ musica: { genero: "lofi", secciones: [{ de: 0, a: 5, energia: "alta" }, { de: 3, a: 6, energia: "baja" }] } })).errores.some(e => /antes de que termine la anterior/.test(e)));
  assert.ok(validar(planBase({ musica: { genero: "lofi", secciones: [{ de: 0, a: 5, energia: "fuerte", bpm: 400 }] } })).errores.some(e => /«energia»/.test(e)));
});

test("plan viejo sin sonido sigue validando (y con reglas solo avisa)", () => {
  const v = validar(planBase()); assert.ok(v.ok, v.errores.join(" | ")); assert.equal(v.plan!.guion.audio?.sonido, undefined);
  const w = validarPlan(planBase(), { cat, reglas: true });
  assert.ok(![...w.errores].some(e => /audio\.sonido/.test(e)), "la falta de sonido nunca es un error");
  assert.ok(w.avisos.some(a => /no trae audio\.sonido/.test(a)));
});

test("el prompt del Director pide el plan de sonido, generado del código", () => {
  const s = promptSistemaDirector(cat);
  assert.match(s, /PLAN DE SONIDO/); assert.match(s, /capa: AMB\|FOL\|SFX/); assert.match(s, /nivel_voz_db: -36 a 0/); assert.match(s, /fuente \+ material \+ acción \+ espacio \+ distancia \+ intensidad/); assert.match(s, /audio\.musica\.secciones/); assert.match(s, /sfx-faltante/);
});

// ---------------------------------------------------------------- métricas de audio con datos falsos
const pagina: AnalisisPagina = { quieto: { pct: 5, pares: 10, intervalo: 0.2, cambioMedio: 3 }, escenas: [] };
const medidaCon = (golpes: number[], duracion: number, extra: Partial<Medida["volumen"]> = {}): Medida => ({ duracion, canales: 2, frecuencia: 44100, frecuenciaAnalisis: 11025, volumen: { integrado: -15, unidad: "LUFS", pico: -2, picoUnidad: "dBTP", ...extra }, silencios: [], energia: [], brillo: [], tempo: { bpm: 120, confianza: 0.8, fiable: true }, golpes, golpesFuerza: golpes.map(() => 1), secciones: [] });
const guionDe = (audio?: unknown, voz2?: string): Guion => validar(planBase(audio, voz2)).plan!.guion;
const regla = (m: MetricasVideo, id: string) => m.reglas.find(r => r.id === id);

test("hoja: borrador sin audio no trae reglas ni métricas de audio", () => {
  const m = armarMetricas(guionDe(), pagina, { cat });
  assert.equal(m.audio, undefined);
  assert.deepEqual(m.reglas.filter(r => ["sync", "sfx-faltante", "duck", "lufs"].includes(r.id)), []);
});

test("hoja: sync con los cortes sobre los golpes (dentro) y lejos de ellos (fuera); sin calibrar es aviso y no frena", () => {
  const g = guionDe(), comp = compilarGuion(g, { cat }), cortes = comp.escenas.slice(1).map(e => e.ini);
  assert.equal(AUDIO_CALIBRADO, false, "los umbrales de investigación no están calibrados");
  const dentro = armarMetricas(g, pagina, { cat, audio: { medida: medidaCon(cortes.map(t => t + 0.03), comp.total) } });
  assert.equal(dentro.audio!.sync.dentro80, 100); assert.equal(regla(dentro, "sync")!.ok, true);
  const fuera = armarMetricas(g, pagina, { cat, audio: { medida: medidaCon(cortes.map(t => t + 0.5), comp.total) } });
  assert.equal(fuera.audio!.sync.dentro80, 0); assert.ok(0 < SYNC_MIN_PCT);
  const rf = regla(fuera, "sync")!; assert.equal(rf.ok, false); assert.equal(rf.aviso, true, "sin calibrar: aviso");
  assert.ok(!fallasDe(fuera).some(r => r.id === "sync"), "un aviso no cuenta como falla");
  assert.match(fuera.resumen, /- AVISO sync: 0 % de 2 corte\(s\)/); assert.equal(fuera.ok, armarMetricas(g, pagina, { cat }).ok, "el aviso de audio no cambia el veredicto del video");
  const sinGolpes = armarMetricas(g, pagina, { cat, audio: { medida: medidaCon([], comp.total) } });
  assert.equal(regla(sinGolpes, "sync")!.aviso, true); assert.match(regla(sinGolpes, "sync")!.detalle, /sin golpes detectados/);
});

test("hoja: sfx-faltante marca la escena con acción física sin efecto planificado", () => {
  const voz2 = "El agente golpea la puerta y corre por el pasillo.";
  assert.deepEqual(escenasConAccion([{ voz: "Hola a todos" }, { voz: voz2 }, { golpes: [{ que: "impacto" }] }]), [2, 3]);
  const medida = medidaCon([1, 2], 9);
  const sin = armarMetricas(guionDe(undefined, voz2), pagina, { cat, audio: { medida } });
  assert.deepEqual(sin.audio!.sfxFaltantes, [2]); assert.equal(regla(sin, "sfx-faltante")!.ok, false); assert.match(regla(sin, "sfx-faltante")!.detalle, /escena\(s\) 2 con acción física/);
  const con = armarMetricas(guionDe({ sonido: [efecto({ escena: 2 })] }, voz2), pagina, { cat, audio: { medida } });
  assert.deepEqual(con.audio!.sfxFaltantes, []); assert.equal(regla(con, "sfx-faltante")!.ok, true); assert.equal(con.audio!.sfxPlanificados, 1);
  const otraEscena = armarMetricas(guionDe({ sonido: [efecto({ escena: 1 })] }, voz2), pagina, { cat, audio: { medida } });
  assert.deepEqual(otraEscena.audio!.sfxFaltantes, [2], "un efecto en otra escena no cubre la escena con acción");
});

test("hoja: duck mide la voz contra la música solo si se midieron por separado; lufs contra -14", () => {
  const g = guionDe(), comp = compilarGuion(g, { cat });
  const sin = armarMetricas(g, pagina, { cat, audio: { medida: medidaCon([1], comp.total) } });
  assert.equal(regla(sin, "duck"), undefined); assert.ok(sin.audio!.avisos.some(a => /duck no medido/.test(a)));
  const mal = armarMetricas(g, pagina, { cat, audio: { medida: medidaCon([1], comp.total, { integrado: -22 }), voz: medidaCon([], 9, { integrado: -18 }), musica: medidaCon([], 9, { integrado: -16 }) } });
  assert.equal(mal.audio!.vozSobreMusicaDb, -2); assert.equal(regla(mal, "duck")!.ok, false); assert.equal(regla(mal, "lufs")!.ok, false);
  const bien = armarMetricas(g, pagina, { cat, audio: { medida: medidaCon([1], comp.total), voz: medidaCon([], 9, { integrado: -16 }), musica: medidaCon([], 9, { integrado: -28 }) } });
  assert.equal(bien.audio!.vozSobreMusicaDb, 12); assert.equal(regla(bien, "duck")!.ok, true); assert.equal(regla(bien, "lufs")!.ok, true);
});

// ---------------------------------------------------------------- mapa falla → rol en el prompt de corrección
test("corregirPorMetricas: cada falla dice su rol y se le pide tocar solo su parte", async () => {
  const mapa: Record<string, string> = { sync: "montaje", "sfx-faltante": "sonido", duck: "sonido", quieto: "camara", golpes: "camara", "texto-cortado": "arte", contraste: "arte", duracion: "guion" };
  for (const [id, rol] of Object.entries(mapa)) assert.equal(rolDeFalla(id), rol, id);
  assert.equal(ROL_DE_FALLA.sync, "montaje");
  const v = validar(planBase()), plan = v.plan as PlanDireccion;
  const res: DirectorResultado = { ...plan, avisos: [], segura: false, intentos: 1, errores: [] };
  const reglas = Object.keys(mapa).map(id => ({ id, ok: false, detalle: `detalle de ${id}` }));
  const m = { duracion: 9, escenas: 3, reglas, ok: false, resumen: "FALLAN" } as unknown as MetricasVideo;
  let prompt = "";
  const out = await corregirPorMetricas({ tema: "agentes", duracion: 30 }, res, m, async (_s, p) => { prompt = p; return JSON.stringify(plan); }, { cat });
  for (const [id, rol] of Object.entries(mapa)) assert.ok(prompt.includes(`- ${id} → rol ${rol}: detalle de ${id}`), id);
  assert.match(prompt, /Rol sonido toca únicamente: guion\.audio/); assert.match(prompt, /Rol montaje toca únicamente/); assert.match(prompt, /todo lo demás queda idéntico/);
  assert.equal(out.revisiones, 1);
  // un aviso (audio sin calibrar) se lista aparte y no se cuenta como falla
  const a = { ...m, reglas: [{ id: "sync", ok: false, aviso: true, detalle: "0 %" }, { id: "quieto", ok: false, detalle: "40 %" }] } as unknown as MetricasVideo;
  await corregirPorMetricas({ tema: "agentes" }, res, a, async (_s, p) => { prompt = p; return JSON.stringify(plan); }, { cat });
  assert.match(prompt, /- sync → rol montaje \(AVISO, aún sin calibrar/); assert.match(prompt, /Corrige SOLO lo que falla \(quieto\)/);
});

test("las reglas nuevas tienen su guía fija para que el Director las aprenda", () => {
  for (const id of ["sync", "sfx-faltante", "duck", "lufs"]) assert.ok(GUIA[id] && GUIA[id].length > 30, id);
});

// ---------------------------------------------------------------- elevenSfx: body con fetch falso
test("elevenSfx arma el body con model (vigente por defecto), prompt_influence y loop, sin red", async () => {
  const real = globalThis.fetch, hits: Array<{ url: string; body: Record<string, unknown>; key: string | null }> = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => { hits.push({ url: String(url), body: JSON.parse(String(init?.body)), key: new Headers(init?.headers).get("xi-api-key") }); return new Response(Buffer.from("ID3audio"), { status: 200, headers: { "content-type": "audio/mpeg" } }); }) as typeof fetch;
  try {
    const cfg = { key: "clave-de-prueba-falsa" };   // sin forma de llave real: el barrido de higiene no acepta «sk_…» ni en tests
    await elevenSfx(cfg, { text: "door slams", seconds: 2, model: "eleven_text_to_sound_v3", prompt_influence: 0.6, loop: true });
    assert.deepEqual(hits[0].body, { text: "door slams", model_id: "eleven_text_to_sound_v3", prompt_influence: 0.6, loop: true, duration_seconds: 2 });
    assert.match(hits[0].url, /^https:\/\/api\.elevenlabs\.io\/v1\/sound-generation\?/); assert.equal(hits[0].key, cfg.key);
    await elevenSfx(cfg, { text: "rain" });                     // quien lo llamaba así sigue funcionando y sale con el modelo vigente
    assert.deepEqual(hits[1].body, { text: "rain", model_id: ELEVEN_SFX_MODELO }); assert.equal(ELEVEN_SFX_MODELO, "eleven_text_to_sound_v3");
    await elevenSfx(cfg, { text: "wind", loop: false, prompt_influence: 0 });
    assert.deepEqual(hits[2].body, { text: "wind", model_id: ELEVEN_SFX_MODELO, prompt_influence: 0, loop: false });
    await assert.rejects(elevenSfx(cfg, { text: "x", prompt_influence: 2 }), /entre 0 y 1/);
    assert.equal(hits.length, 3, "la validación falla antes de llamar");
  } finally { globalThis.fetch = real; }
});
