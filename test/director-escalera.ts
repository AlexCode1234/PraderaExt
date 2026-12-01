/**
 * Director que aprende y sube de modelo (2026-11-20). Caso real: Homura 20-11 22:04: el guion de gpt-2-luna, ya narrado, duró 57,5 s (plan 30 a 45)
 * con texto cortado y poco contraste; la medición previa no veía la voz y el control lo frenó recién tras el render.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { catalogo } from "../src/runner/guion";
import { dirigirConEscalera, conDuracionDeVoz, type NivelDirector } from "../src/runner/director";
import { vacias, anotarFallas, anotarCorrida, seccionLecciones, nivelInicial, segundosDeVoz, REPROBAR_BASE_CADA } from "../src/runner/leccionesDirector";
import type { MetricasVideo } from "../src/runner/hoja";

const cat = catalogo();
const plan = (titulo: string, voz = "Los agentes de inteligencia artificial ya trabajan solos.") => ({
  titulo, guion: { aspecto: "9:16", estilo: "neon", direccion: { paleta: { fondo: "#0a1020", texto: "#eef2ff", acento: "#4cc9f0", acento2: "#f72585" }, ritmo: "rapido", transicion: "zoom", tipografia: { titular: "Anton", cuerpo: "Space Grotesk" }, fondo: { tipo: "malla" }, luz: { velo: "abajo", "viñeta": 0.3 }, semilla: 11 }, subtitulos: { modo: "frase" },
    escenas: [{ formato: "imagen-fondo", datos: { texto: "Los agentes *ya trabajan*", sub: titulo }, voz, camara: "orbita" }, { formato: "lista", datos: { titulo: "Lo clave", items: ["Planifican", "Usan herramientas", "Se corrigen"] }, voz: "Planifican, usan herramientas y se corrigen.", camara: "izquierda" }, { formato: "cta", datos: { texto: "Pruébalo hoy", accion: "Sigue leyendo" }, voz: "Pruébalo hoy mismo." }] },
  imagenes: [{ escena: 1, prompt: "wide cinematic shot of a glowing robotic hand placing a chess piece, 35mm lens, cold blue rim light, tense calm mood, cyan and magenta palette" }],
  musica: { genero: "percusion-anuncio", energia: "alta", descripcion: "driving electronic pulse, no vocals" },
});
// medición falsa: el contraste falla salvo en los planes cuyo título dice «bien»
const metricas = (ok: boolean, duracion = 20): MetricasVideo => ({ duracion, escenas: 3, reglas: [{ id: "contraste", ok, detalle: ok ? "contraste de texto suficiente" : "texto con poco contraste: «Lo clave»" }], ok, resumen: ok ? "todas pasan" : "FALLAN: contraste" } as unknown as MetricasVideo);
const medir = async (g: { escenas: Array<{ datos?: unknown }> } & Record<string, unknown>) => metricas(JSON.stringify(g).includes("bien"));

test("lecciones: anota, arma la sección del prompt y decide dónde partir", () => {
  let l = anotarFallas(vacias(), [{ id: "duracion", detalle: "57 s, el plan pide 30 a 45" }, { id: "contraste", detalle: "poco contraste" }], "render", "2026-11-20T22:09:00Z");
  l = anotarFallas(l, [{ id: "duracion", detalle: "52 s" }], "borrador", "2026-11-21T09:00:00Z", "gpt-2-sol");
  assert.equal(l.reglas.duracion.veces, 2); assert.equal(l.reglas.duracion.resueltaPor, "gpt-2-sol");
  const sec = seccionLecciones(l);
  assert.match(sec, /LECCIONES APRENDIDAS/); assert.match(sec, /duracion \(2 veces\).*2,4 palabras por segundo.*52 s/); assert.match(sec, /contraste \(1 vez, en el video final\)/);
  assert.equal(seccionLecciones(vacias()), "");
  // sin historia parte en el base; si el base necesitó subir en 2 de las 3 últimas, parte donde se resolvió la última
  assert.equal(nivelInicial(vacias(), 4), 0);
  let c = vacias(); for (const f of [2, 0, 2]) c = anotarCorrida(c, { fecha: "x", inicio: 0, final: f, aprobada: true, fallas: [] });
  assert.equal(nivelInicial(c, 4), 2);
  let d = vacias(); for (const f of [2, 0, 0]) d = anotarCorrida(d, { fecha: "x", inicio: 0, final: f, aprobada: true, fallas: [] });
  assert.equal(nivelInicial(d, 4), 0);
  let e = c; while (e.corridas.length % REPROBAR_BASE_CADA) e = anotarCorrida(e, { fecha: "x", inicio: 2, final: 2, aprobada: true, fallas: [] });
  assert.equal(nivelInicial(e, 4), 0, "cada 5 corridas vuelve a probar el modelo barato");
  assert.equal(nivelInicial(c, 1), 0, "sin escalera no hay peldaño que subir");
});

test("duración con voz: el borrador de 20 s dibujados que narrado dura ~57 s ya no pasa", () => {
  const voz = Array(137).fill("palabra").join(" ");          // 137 palabras / 2,4 = 57 s
  assert.equal(segundosDeVoz([{ voz }]), 57.1);
  const g = plan("x", voz).guion as never;
  const m = conDuracionDeVoz(metricas(true), g, { plan: { duracion: 38, duracionMin: 30, duracionMax: 45 } as never });
  assert.equal(m.ok, false); assert.match(m.reglas.find(r => r.id === "duracion")!.detalle, /dura 6[01] s.*entre 30 y 45 s.*voz estimada/);
  assert.equal(conDuracionDeVoz(metricas(true), plan("x").guion as never, { plan: { duracion: 38, duracionMin: 10, duracionMax: 45 } as never }).ok, true);
  assert.equal(conDuracionDeVoz(metricas(true), g, {}).ok, true, "sin plan ni duración pedida no inventa un límite");
});

test("escalera: luna no da la talla (ni tras corregir), sube a sol con lo que falló y se queda con ese", async () => {
  const prompts: Record<string, string[]> = { luna: [], sol: [] }, vistos: Array<[number, boolean | undefined]> = [];
  const nivel = (nombre: string, bien: boolean): NivelDirector => ({ nombre, ia: async (_s, p) => { prompts[nombre].push(p); return JSON.stringify(plan(bien ? "Agentes bien" : "Agentes")); } });
  const r = await dirigirConEscalera({ tema: "Agentes de IA", lecciones: "LECCIONES APRENDIDAS: contraste" }, [nivel("luna", false), nivel("sol", true)], { cat, medir: medir as never, onResultado: (i, x) => vistos.push([i, x.aprobado]) });
  assert.equal(r.nivel, "sol"); assert.equal(r.aprobado, true); assert.deepEqual(r.escalado, ["luna"]);
  assert.deepEqual(vistos, [[0, false], [1, true]]);
  assert.equal(prompts.luna.length, 2, "luna: plan + su corrección tras medir");
  assert.match(prompts.luna[0], /LECCIONES APRENDIDAS: contraste/);
  assert.match(prompts.sol[0], /EL MODELO ANTERIOR \(luna\) NO DIO LA TALLA.*contraste/s);
  assert.ok(r.avisos.some(a => /Subí de modelo: luna .* lo resolvió sol/.test(a)));
});

test("escalera: si el base aprueba no sube; sin medición no escala; si nadie aprueba queda el que menos falla", async () => {
  let solLlamado = false;
  const bien: NivelDirector = { nombre: "luna", ia: async () => JSON.stringify(plan("Agentes bien")) }, sol: NivelDirector = { nombre: "sol", ia: async () => { solLlamado = true; return JSON.stringify(plan("Agentes bien")); } };
  const a = await dirigirConEscalera({ tema: "x" }, [bien, sol], { cat, medir: medir as never });
  assert.equal(a.nivel, "luna"); assert.equal(solLlamado, false);
  const mal: NivelDirector = { nombre: "luna", ia: async () => JSON.stringify(plan("Agentes")) };
  const b = await dirigirConEscalera({ tema: "x" }, [mal, sol], { cat });
  assert.equal(b.nivel, "luna"); assert.equal(solLlamado, false, "sin medir no hay con qué juzgar: no gasta el modelo caro");
  const mal2: NivelDirector = { nombre: "sol", ia: async () => JSON.stringify(plan("Agentes")) };
  const c = await dirigirConEscalera({ tema: "x" }, [mal, mal2], { cat, medir: medir as never });
  assert.equal(c.aprobado, false); assert.ok(c.avisos.some(x => /Probé luna → sol y ninguno pasó/.test(x)));
});
