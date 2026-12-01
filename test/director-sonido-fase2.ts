/**
 * Plan de sonido del Director, fase 2 (2026-11-21): efectos generados con caché y tope, ganancia por nivel, duck con pistas medidas por separado y
 * lecciones de aviso. Todo con dobles: nada llama a ElevenLabs. (Se carga desde director-sonido.ts; el e2e del motor está en test/elevenlabs.ts.)
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { catalogo, compilarGuion, type Guion } from "../src/runner/guion";
import { validarPlan } from "../src/runner/director";
import { armarMetricas, type MetricasVideo } from "../src/runner/hoja";
import { vacias, anotarFallas, anotarAvisos, anotarCorrida, seccionLecciones, nivelInicial } from "../src/runner/leccionesDirector";
import { nivelDePistas, type EfectoPlan } from "../src/runner/sonido";
import { generarSfxDelPlan, gananciaDeNivel, planificarSfx, MAX_SFX_POR_VIDEO, LICENCIA_SFX, type SfxIO, type PedidoSfx } from "../src/runner/sfxGenerados";
import type { Medida } from "../src/runner/oido";
import type { AnalisisPagina } from "../src/runner/video";

const cat = catalogo();
const efecto = (o: Partial<EfectoPlan> = {}): EfectoPlan => ({ escena: 2, capa: "SFX", fuente: "heavy metal door", material: "steel", accion: "slams shut", espacio: "concrete hallway", distancia: "close", intensidad: "hard", nivel_voz_db: -8, ...o });
const escenas = [{ ini: 0, dur: 3 }, { ini: 3, dur: 4 }, { ini: 7, dur: 2 }];
const memoria = (): SfxIO & { archivos: Map<string, Buffer> } => { const archivos = new Map<string, Buffer>(); return { archivos, leer: async f => archivos.get(f), escribir: async (f, b) => { archivos.set(f, b); } }; };
const falsoGenerar = () => { const llamadas: PedidoSfx[] = []; return { llamadas, generar: async (p: PedidoSfx) => { llamadas.push(p); return Buffer.from("ID3-" + p.text); } }; };

test("efectos generados: la segunda corrida sale de la caché (sin llamada) y deja la lista con licencia", async () => {
  const io = memoria(), g = falsoGenerar(), sonido = [efecto({ escena: 1, at: 1.5 }), efecto({ escena: 2, capa: "FOL", fuente: "boots", material: "gravel", accion: "walking", nivel_voz_db: -14 })];
  const base = { sonido, escenas, conexion: "eleven", dir: "/cache", io, generar: g.generar };
  const a = await generarSfxDelPlan(base);
  assert.equal(g.llamadas.length, 2); assert.deepEqual(a.avisos, []); assert.equal(a.usados.every(u => !u.reutilizado && u.licencia === LICENCIA_SFX && u.modelo === "eleven_text_to_sound_v3"), true);
  assert.equal(a.efectos[0].at, 1.5, "usa su «at»"); assert.equal(a.efectos[1].at, 3, "sin «at» cae al inicio de su escena");
  assert.match(a.usados[0].prompt, /heavy metal door slams shut on steel/);
  const b = await generarSfxDelPlan(base);
  assert.equal(g.llamadas.length, 2, "segunda corrida: ninguna llamada nueva"); assert.equal(b.usados.every(u => u.reutilizado), true); assert.deepEqual(b.efectos, a.efectos);
  await generarSfxDelPlan({ ...base, sonido: [efecto({ escena: 1, at: 1.5, loop: true })] });        // otro loop = otra entrada de caché
  assert.equal(g.llamadas.length, 3); assert.equal(g.llamadas[2].loop, true);
  const k = [...io.archivos.keys()].find(f => f.endsWith(".mp3"))!; io.archivos.set(k, Buffer.from("corrupto"));          // caché adulterada: se regenera solo ese efecto
  await generarSfxDelPlan({ ...base, sonido: [sonido[0]] }); await generarSfxDelPlan({ ...base, sonido: [sonido[1]] });
  assert.equal(g.llamadas.length, 4, "solo se regenera el efecto cuya caché no coincide");
});

test("efectos generados: tope por video (SFX primero), AMB en loop sobre su escena", async () => {
  assert.equal(MAX_SFX_POR_VIDEO, 8);
  const muchos = [...Array.from({ length: 6 }, (_, i) => efecto({ escena: 1, capa: "FOL", fuente: `boots ${i}`, material: "gravel", accion: "walking" })), efecto({ escena: 2, capa: "AMB", fuente: "wind", material: "open field", accion: "blowing", espacio: "plains", loop: true }), ...Array.from({ length: 5 }, (_, i) => efecto({ escena: 3, fuente: `crash ${i}` }))];
  const g = falsoGenerar();
  const r = await generarSfxDelPlan({ sonido: muchos, escenas, conexion: "eleven", dir: "/c", io: memoria(), generar: g.generar });
  assert.equal(g.llamadas.length, 8); assert.equal(r.usados.length, 8); assert.ok(r.avisos.some(a => /Tope de efectos por video: 8; quedaron fuera 4/.test(a)));
  assert.equal(r.usados.filter(u => u.capa === "SFX").length, 5, "los golpes SFX entran primero"); assert.equal(r.usados.filter(u => u.capa === "AMB").length, 1);
  const amb = g.llamadas.find(p => /wind/.test(p.text))!; assert.equal(amb.loop, true); assert.equal(amb.seconds, 4, "el ambiente cubre la duración de su escena");
  const chico = await generarSfxDelPlan({ sonido: muchos, escenas, max: 2, conexion: "eleven", dir: "/c", io: memoria(), generar: g.generar });
  assert.equal(chico.usados.length, 2); const cero = planificarSfx(muchos, escenas, 0); assert.equal(cero.items.length, 0); assert.equal(cero.omitidos, 12);
});

test("efectos generados: sin conexión avisa y sigue; un efecto que falla no frena a los demás", async () => {
  const g = falsoGenerar(), sonido = [efecto({ escena: 1 }), efecto({ escena: 2, fuente: "glass bottle" }), efecto({ escena: 3, fuente: "wooden crate" })];
  const sin = await generarSfxDelPlan({ sonido, escenas, conexion: undefined, dir: "/c", io: memoria(), generar: g.generar });
  assert.deepEqual(sin.efectos, []); assert.equal(g.llamadas.length, 0); assert.match(sin.avisos[0], /Sin conexión de ElevenLabs: no generé los 3 efecto/);
  const r = await generarSfxDelPlan({ sonido, escenas, conexion: "eleven", dir: "/c", io: memoria(), generar: async p => { if (/glass/.test(p.text)) throw new Error("ElevenLabs respondió 500."); return Buffer.from("ok"); } });
  assert.equal(r.efectos.length, 2); assert.equal(r.avisos.length, 1); assert.match(r.avisos[0], /glass bottle.*escena 2.*500/);
  const fuera = await generarSfxDelPlan({ sonido: [efecto({ escena: 9 })], escenas, conexion: "eleven", dir: "/c", io: memoria(), generar: g.generar });
  assert.equal(fuera.efectos.length, 0); assert.match(fuera.avisos[0], /escena que no existe/);
});

test("ganancia según nivel_voz_db (la voz va a 1)", async () => {
  assert.equal(gananciaDeNivel(0), 1); assert.equal(gananciaDeNivel(-6), 0.501); assert.equal(gananciaDeNivel(-20), 0.1); assert.equal(gananciaDeNivel(-40), 0.01); assert.equal(gananciaDeNivel(20), 4, "acotada al rango del render (0 a 4)");
  const x = await generarSfxDelPlan({ sonido: [efecto({ nivel_voz_db: -20 }), efecto({ escena: 2, nivel_voz_db: -6, fuente: "tin can" })], escenas, conexion: "e", dir: "/c", io: memoria(), generar: async () => Buffer.from("x") });
  assert.deepEqual(x.efectos.map(e => e.ganancia), [0.1, 0.501]);
});

// ---------------------------------------------------------------- duck con pistas medidas por separado
const pagina: AnalisisPagina = { quieto: { pct: 5, pares: 10, intervalo: 0.2, cambioMedio: 3 }, escenas: [] };
const medidaCon = (duracion: number): Medida => ({ duracion, canales: 2, frecuencia: 44100, frecuenciaAnalisis: 11025, volumen: { integrado: -14, unidad: "LUFS", pico: -2, picoUnidad: "dBTP" }, silencios: [], energia: [], brillo: [], tempo: { bpm: 120, confianza: 0.8, fiable: true }, golpes: [1], golpesFuerza: [1], secciones: [] });
const plan = { titulo: "A", guion: { aspecto: "9:16", estilo: "neon", direccion: { paleta: { fondo: "#0a1020", texto: "#eef2ff", acento: "#4cc9f0", acento2: "#f72585" }, ritmo: "rapido", transicion: "zoom", tipografia: { titular: "Anton", cuerpo: "Space Grotesk" }, fondo: { tipo: "malla" }, semilla: 11 }, subtitulos: { modo: "frase" },
  escenas: [{ formato: "imagen-fondo", datos: { texto: "Hola *mundo*", sub: "x" }, voz: "Hola a todos.", camara: "orbita" }, { formato: "cta", datos: { texto: "Pruébalo", accion: "Sigue" }, voz: "Pruébalo hoy." }] }, imagenes: [], musica: { genero: "lofi", energia: "media", descripcion: "calm, no vocals" } };
const regla = (m: MetricasVideo, id: string) => m.reglas.find(r => r.id === id);

test("duck con niveles falsos de voz y música (medidos por pista, ponderados por duración y con su ganancia)", async () => {
  const niveles: Record<string, { duracion: number; lufs: number | null }> = { "v1.wav": { duracion: 2, lufs: -16 }, "v2.wav": { duracion: 2, lufs: -16 }, "m.mp3": { duracion: 9, lufs: -18 }, "roto.wav": { duracion: 1, lufs: null } };
  const medir = async (f: string) => { const n = niveles[f]; if (!n) throw new Error("no existe"); return { duracion: n.duracion, volumen: { integrado: n.lufs } }; };
  const voz = await nivelDePistas([{ file: "v1.wav" }, { file: "v2.wav" }, { file: "roto.wav" }, { file: "ausente.wav" }], medir);
  assert.equal(voz!.volumen.integrado, -16, "las pistas que no se miden se saltan");
  const musica = await nivelDePistas([{ file: "m.mp3", gain: 0.5 }], medir);
  assert.equal(musica!.volumen.integrado, -24, "ganancia 0,5 = -6 dB"); assert.equal(await nivelDePistas([{ file: "ausente.wav" }], medir), undefined);
  const v = validarPlan(plan, { cat, reglas: false }); assert.ok(v.ok, v.errores.join("|"));
  const g = v.plan!.guion as Guion, comp = compilarGuion(g, { cat });
  const m = armarMetricas(g, pagina, { cat, audio: { medida: medidaCon(comp.total), voz, musica } });
  assert.equal(m.audio!.vozSobreMusicaDb, 8); assert.equal(regla(m, "duck")!.ok, true);
  const mal = armarMetricas(g, pagina, { cat, audio: { medida: medidaCon(comp.total), voz: { volumen: { integrado: -20 } }, musica: { volumen: { integrado: -22 } } } });
  assert.equal(regla(mal, "duck")!.ok, false); assert.equal(regla(mal, "duck")!.aviso, true, "sigue siendo aviso mientras no esté calibrado");
});

test("lecciones: los avisos van en línea aparte, como sugerencia, y no cuentan como error ni mueven el nivel", () => {
  let l = anotarFallas(vacias(), [{ id: "contraste", detalle: "poco contraste" }], "render", "2026-11-21T10:00:00Z");
  l = anotarAvisos(l, [{ id: "sync", detalle: "0 % dentro de ±80 ms" }, { id: "duck", detalle: "voz 2 dB sobre la música" }], "render", "2026-11-21T10:00:00Z");
  assert.equal(l.reglas.sync.aviso, true); assert.equal(l.reglas.contraste.aviso, undefined);
  const sec = seccionLecciones(l);
  assert.match(sec, /LECCIONES APRENDIDAS[^\n]*\n- contraste \(1 vez, en el video final\)/);
  assert.match(sec, /SUGERENCIAS \(avisos[^\n]*no son errores/); assert.match(sec, /- sync \(aviso, 1 vez\): .*Última medición: 0 %/);
  assert.ok(!/sync|duck/.test(sec.split("SUGERENCIAS")[0]), "los avisos no aparecen entre los errores");
  const soloAv = seccionLecciones(anotarAvisos(vacias(), [{ id: "lufs", detalle: "-20 LUFS" }], "render", "2026-11-21T10:00:00Z"));
  assert.ok(!/LECCIONES APRENDIDAS/.test(soloAv)); assert.match(soloAv, /SUGERENCIAS/);
  const l2 = anotarAvisos(l, [{ id: "contraste", detalle: "aviso" }], "render", "x"); assert.equal(l2.reglas.contraste.veces, 1); assert.equal(l2.reglas.contraste.aviso, undefined);
  const l3 = anotarFallas(l, [{ id: "sync", detalle: "ahora sí falla" }], "render", "2026-11-22"); assert.equal(l3.reglas.sync.aviso, undefined); assert.equal(l3.reglas.sync.veces, 2);
  let c = vacias(); for (const f of [0, 0, 0]) c = anotarCorrida(c, { fecha: "x", inicio: 0, final: f, aprobada: true, fallas: [] });
  assert.equal(nivelInicial(anotarAvisos(c, [{ id: "sync", detalle: "x" }], "render", "x"), 4), nivelInicial(c, 4));
  assert.equal(seccionLecciones(vacias()), "");
});
