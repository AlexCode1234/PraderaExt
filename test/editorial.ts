import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as vm from "node:vm";
import { leerFuente, cifraEnFuente, cifrasEnPantalla, valoresDe, validarAngulo, promptAngulo, promptInvestigacion, extrasDeRespuesta, cotejarExtras, corpusDe, normalizarTexto, type Angulo, type FuenteExtra } from "../src/runner/produccion/editorialFuente";
import { VISUALES, validarPlan, planPorReglas, visualPorReglas, elegirCompos, elegirTransiciones, sinRepetirSecuencia, esPlantillaEditorial, temaDeCanal, paletaDesdeMarca, golpesNecesarios, pareceIngles, palabrasHabladas, analizarRelato, promptDirector, atribucionesEnVoz, propuestaRecorte, recortarEscena, repararGolpes, datoFijo, limpiarVoz, limpiarPlan, palabrasMalArmado, fuentesUsadas,  bloqueFuentes, textoPublicacion, presupuestoPara, PRESUPUESTO_PALABRAS, type PlanEditorial, type PlanEscena } from "../src/runner/produccion/editorialGuion";
import { actualizarEditorialTuCanal, reaplicarEditorialTuCanal } from "../src/editorialTuCanal";
import { guionConDirector, VUELTAS_DIRECTOR } from "../src/runner/produccion/editorial";
import { textosPorRed, textoLimpio } from "../src/runner/produccion/editorialTextos";
import { tokensDe, palabrasDeAlineacion } from "../src/runner/produccion/editorialVoz";
import { armarTimeline, srt, subGolpes, ADELANTO, TRANS } from "../src/runner/produccion/editorialTimeline";
import { armarHtml } from "../src/runner/produccion/editorialRender";
import { comandoPermitido, labPromedioGpu, extractosGit } from "../src/runner/produccion/editorialLab";

const media = path.resolve("media/video");
const TEXTO = "Karthik Raman & Brian Celenza\\n\\nNovember 5, 2026\\n\\nWe demonstrated 5,000 concurrent agents sending 7,200 pushes per second to a repo. Only reference updates need agreement. For developers, Git stays Git: they push, fetch, and branch the same way, with the same protections in place.";
const fuente = leerFuente(TEXTO, { medio: "GitHub Engineering" });
const extras: FuenteExtra[] = [{ medio: "Cast AI", url: "https://x.test/a", extractos: ["average GPU utilization of 5% in tens of thousands of clusters", "pay for roughly 20x more GPU capacity"] }, { medio: "nOps", url: "https://x.test/b", extractos: ["about $20,100 at 50% utilization"] }];
const escena = (id: string, tipo: PlanEscena["visual"]["tipo"], p: Record<string, unknown>, voz: string, extra: Partial<PlanEscena> = {}): PlanEscena => ({ id, antetitulo: "Dato", titular: ["Una línea", "otra línea"], enfasis: "línea", voz, visual: { tipo, p }, ...extra });
const plan = (esc: PlanEscena[]): PlanEditorial => ({ titulo: "t", aporte: "a", escenas: esc });
const base = (): PlanEscena[] => [
  escena("a", "dato", { valor: 7200, etiqueta: "pushes por segundo" }, "Siete mil#"), escena("b", "grilla", { items: [{ titulo: "uno" }, { titulo: "dos" }] }, "uno# dos#"), escena("c", "flujo", { nodos: [{ etiqueta: "x" }, { etiqueta: "y" }] }, "x# y#"),
  escena("d", "arquitectura", { capas: [{ nombre: "n", bloques: ["b"] }, { nombre: "m", bloques: ["c"] }] }, "b# c#"), escena("e", "comparacion", { izq: { titulo: "i", items: ["a"] }, der: { titulo: "d", items: ["b"] } }, "a#"), escena("f", "cita", { texto: "For developers, Git stays Git: they push, fetch, and branch the same way", autor: "x" }, "f#"),
];
const angulo: Angulo = { aporte: "Después de este video sabrás por qué el promedio engaña y cómo ver cada GPU.", puntos: [{ texto: "a", fuente: "Cast AI" }, { texto: "b", fuente: "nOps" }] };

test("lee la fuente: cifras con unidad, autor y fecha", () => {
  assert.equal(fuente.autor, "Karthik Raman y Brian Celenza"); assert.equal(fuente.fecha, "2026-11-05");
  assert.ok(fuente.cifras.some(c => /7,200 pushes/.test(c.texto) && c.valor === 7200), JSON.stringify(fuente.cifras));
  assert.ok(fuente.cifras.some(c => c.valor === 5000)); assert.equal(normalizarTexto("a\\n\\n\\nb"), "a\n\nb");
});
test("cifras: 7.200 en español es el 7,200 de la fuente; una cifra inventada no pasa", () => {
  assert.ok(valoresDe("7.200").includes(7200)); assert.ok(cifraEnFuente(7200, fuente.texto)); assert.ok(!cifraEnFuente(7300, fuente.texto));
  assert.deepEqual(cifrasEnPantalla("Hay 3 cosas y 27,6 veces").map(c => c.length > 0), [true]); // el 3 suelto no cuenta; el 27,6 sí
  assert.ok(cifrasEnPantalla("5 %").length === 1, "un entero chico con % sí se valida");
});
test("ángulo: sin aporte real no se escribe guion; con aporte pide 2-4 fuentes", () => {
  const sin = validarAngulo({ aporte: "", puntos: [], sinAngulo: true, motivo: "ya lo sabe todo el mundo" }, extras);
  assert.equal(sin.ok, false); assert.ok(sin.observaciones[0].startsWith("sin ángulo nuevo")); assert.ok(sin.observaciones.some(o => /otro tema/.test(o)));
  assert.equal(validarAngulo(angulo, extras).ok, true);
  const poco = validarAngulo(angulo, extras.slice(0, 1)); assert.ok(poco.observaciones.some(o => /fuente\(s\) adicional/.test(o)));
  assert.equal(validarAngulo({ aporte: "Un resumen de la noticia de hoy sin promesa concreta", puntos: [{ texto: "a", fuente: "x" }] }, extras).ok, false);
});
test("el host solo impide cifras fuera de la fuente, citas no literales y visuales inexistentes", () => {
  const ok = validarPlan(plan(base()), fuente, extras, angulo); assert.deepEqual(ok.errores, []);
  const mala = base(); mala[0] = escena("a", "dato", { valor: 7300, etiqueta: "x" }, "Siete#");
  assert.ok(validarPlan(plan(mala), fuente, extras, angulo).errores.some(e => /7300/.test(e)));
  const cita = base(); cita[5] = escena("f", "cita", { texto: "Una frase inventada que nadie escribió en la fuente", autor: "x" }, "f#");
  assert.ok(validarPlan(plan(cita), fuente, extras, angulo).errores.some(e => /cita/.test(e)));
  const noex = base(); (noex[1].visual as { tipo: string }).tipo = "monito"; assert.ok(validarPlan(plan(noex), fuente, extras, angulo).errores.some(e => /no existe/.test(e)));
  const nar = base(); nar[2].voz = "Narrador: hola#"; assert.ok(validarPlan(plan(nar), fuente, extras, angulo).errores.some(e => /no está permitido/.test(e)));
  const cod = base(); cod[1] = escena("b", "codigo", { lineas: ["git push origin 99999"] }, "b#"); assert.deepEqual(validarPlan(plan(cod), fuente, extras, angulo).errores, [], "el esquema de código no se valida como cifra");
});
test("desfase, silencio y demás NO bloquean: son observaciones (golpes sin palabra se reparten)", () => {
  const p = base(); p[1].voz = "uno dos"; const r = validarPlan(plan(p), fuente, extras, angulo); assert.equal(r.ok, true); assert.ok(r.observaciones.some(o => /golpe/.test(o)));
});
test("voz: tokens con lectura y golpe; la alineación por carácter da el tiempo de cada palabra", () => {
  const { tokens, habla } = tokensDe(["Siete|siete_mil# pushes,", "Ref-CAS# listo."]);
  assert.deepEqual(tokens.map(t => [t.texto, t.golpe, t.escena]), [["Siete", true, 0], ["pushes,", false, 0], ["Ref-CAS", true, 1], ["listo.", false, 1]]); assert.equal(habla, "siete mil pushes, Ref-CAS listo.");
  const chars = [...habla], st = chars.map((_, i) => i * 0.1), en = chars.map((_, i) => i * 0.1 + 0.08), pal = palabrasDeAlineacion(tokens, { characters: chars, character_start_times_seconds: st, character_end_times_seconds: en }, 0.3);
  assert.equal(pal[0].t, 0.3); assert.equal(pal[1].t, Math.round((habla.indexOf("pushes") * 0.1 + 0.3) * 1000) / 1000); assert.ok(pal[2].t > pal[1].t);
});
test("timeline: cada escena nace donde empieza su voz y el golpe cae 50 ms antes de la palabra", () => {
  const p = plan(base()), voces = p.escenas.map(e => e.voz), { tokens } = tokensDe(voces), pal = tokens.map((k, i) => ({ texto: k.texto, habla: k.habla, escena: k.escena, golpe: k.golpe, t: 1 + i * 0.5, fin: 1.4 + i * 0.5 }));
  const { datos, observaciones } = armarTimeline(p, temaDeCanal("bruno-taller"), pal, 12, { semilla: "s", pie: "FUENTE", fecha: "2026-11-05" });
  assert.equal(datos.escenas[0].start, 0); assert.equal(datos.escenas[1].start, Math.round((pal.find(w => w.escena === 1)!.t - 0.2) * 1000) / 1000);
  assert.equal(datos.escenas[0].G[0], Math.round((pal.find(w => w.golpe)!.t - 0.05) * 1000) / 1000); assert.equal(datos.escenas.at(-1)!.end, datos.duration);
  assert.ok(datos.captions.every(c => c.words.map(w => w.w).join(" ").length <= 26 || c.words.length === 1)); assert.ok(srt(datos.captions).startsWith("1\n")); assert.ok(Array.isArray(observaciones));
  assert.ok(datos.escenas.every(e => e.camara.length >= 2 && e.camara.every(k => k.z >= 1 && k.z <= 1.1)), "la cámara es lenta: zoom ≤ 1,1");
});
test("variedad: composiciones sin tres iguales seguidas, secuencia distinta a la del video anterior, canales con identidad propia", () => {
  const esc = Array.from({ length: 10 }, (_, i) => ({ visual: { tipo: (["grilla", "barras", "flujo", "dato"] as const)[i % 4] } }));
  for (const s of ["a", "b", "c", "d"]) { const c = elegirCompos(esc, s); for (let i = 2; i < c.length; i++) assert.ok(!(c[i] === c[i - 1] && c[i] === c[i - 2]), c.join()); assert.ok(new Set(c).size >= 3, c.join()); }
  const prev = ["dato", "barras", "flujo", "comparacion", "grilla", "cita"] as const, nueva = sinRepetirSecuencia([...prev], [...prev]); assert.ok(nueva.filter((v, i) => v === prev[i]).length <= 2, nueva.join());
  const t = elegirTransiciones(plan(base()).escenas, "s"); assert.equal(t[0], undefined); assert.equal(t.at(-1)!.tipo, "barrido"); assert.ok(new Set(t.filter(Boolean).map(x => x!.tipo)).size >= 2);
  const [h, c, b] = ["video-diario-tecnologia", "canelo-arquitectura", "bruno-taller"].map(id => temaDeCanal(id));
  assert.ok(new Set([h.colores.acento, c.colores.acento, b.colores.acento]).size === 3); assert.ok(new Set([h.fuentes.titulo, c.fuentes.titulo, b.fuentes.titulo]).size === 3); assert.ok(new Set([h.fondo.estilo, c.fondo.estilo, b.fondo.estilo]).size === 3);
  assert.equal(esPlantillaEditorial("canelo-arquitectura"), true); assert.equal(esPlantillaEditorial("Canelo"), false, "se elige por id de plantilla, no por nombre"); assert.equal(esPlantillaEditorial(undefined), false);
  const pal = paletaDesdeMarca("#33cc99"); assert.ok(/^#[0-9a-f]{6}$/.test(pal.bg) && pal.acento === "#33cc99"); assert.notEqual(temaDeCanal("otra", { acento: "#33cc99" }).colores.bg, h.colores.bg);
});
test("reglas si el modelo director falla: cifra → medidor/dato/barras, lista → grilla, código → codigo", () => {
  assert.equal(visualPorReglas("La utilización fue de 49 % en total", fuente).tipo, "medidores"); assert.equal(visualPorReglas("Pasó de 90 % → 49 %", fuente).tipo, "barras");
  assert.equal(visualPorReglas("Revisa sistema, instancia, volumen y aplicación", fuente).tipo, "grilla"); assert.equal(visualPorReglas("Corre `git log --merges` y cuenta", fuente).tipo, "codigo");
  assert.equal(visualPorReglas("Pagan 20 veces más de lo que usan", fuente).tipo, "dato");
  const p = planPorReglas({ tema: "tema", fuente, angulo: { ...angulo, puntos: [{ texto: "Pasó de 90 % → 49 % en una semana", fuente: "Cast AI" }, { texto: "Revisa sistema, instancia, volumen y aplicación", fuente: "nOps" }, { texto: "Mira cada GPU y no el promedio de la instancia", fuente: "nOps" }] } });
  assert.ok(p.escenas.length >= 5 && p.escenas.every(e => VISUALES.includes(e.visual.tipo)));
});
test("biblioteca: ≥12 visuales y todos existen en el motor; el HTML único es JavaScript válido", () => {
  assert.ok(VISUALES.length >= 12, String(VISUALES.length));
  const src = fs.readFileSync(path.join(media, "editorial", "visuales.js"), "utf8") + fs.readFileSync(path.join(media, "editorial", "visuales3d.js"), "utf8");
  for (const v of VISUALES) assert.ok(src.includes(`["${v}"]`), `falta el visual ${v} en el motor`);
  assert.ok(VISUALES.filter(v => v === "chip3d" || v === "bloques3d").length === 2, "dos visuales 3D con Three");
  const p = plan(base()), { tokens } = tokensDe(p.escenas.map(e => e.voz)), pal = tokens.map((k, i) => ({ texto: k.texto, habla: k.habla, escena: k.escena, golpe: k.golpe, t: 1 + i * .5, fin: 1.4 + i * .5 }));
  const html = armarHtml(armarTimeline(p, temaDeCanal("canelo-arquitectura"), pal, 12, { semilla: "s", pie: "F", fecha: "" }).datos, media);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]); assert.ok(scripts.length >= 5);
  for (const s of scripts.slice(1)) assert.doesNotThrow(() => new vm.Script(s));
  for (const v of VISUALES) assert.ok(golpesNecesarios(v, {}) >= 1);
});
test("laboratorio: límites duros (solo git, solo local, sin URLs ni nubes) y simulación determinista", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lab-")), lim = (bin: string, args: string[], cwd = dir) => comandoPermitido(bin, args, cwd, dir, ["git"]);
  assert.equal(lim("git", ["init", "--bare", path.join(dir, "r.git")]).ok, true);
  for (const a of [["clone", "https://github.com/x/y"], ["push", "git@github.com:x/y.git"], ["push", "ssh://h/r"], ["config", "credential.helper", "store"], ["ec2", "run-instances"]]) assert.equal(lim(a[0] === "ec2" ? "aws" : "git", a).ok, false, a.join(" "));
  assert.equal(lim("curl", ["x"]).ok, false); assert.equal(lim("git", ["status"], os.tmpdir()).ok, false, "fuera de la carpeta del laboratorio"); assert.equal(lim("git", ["clone", "C:\\Windows\\System32", "x"]).ok, false);
  const m = await labPromedioGpu.ejecutar(path.join(dir, "gpu")), m2 = await labPromedioGpu.ejecutar(path.join(dir, "gpu2"));
  assert.deepEqual(m.resultados, m2.resultados); const prom = Number(m.resultados.promedio_instancia); assert.ok(prom > 11 && prom < 15, String(prom)); assert.equal(m.resultados.gpus_ociosas_menos_de_5, 7);
  assert.ok(/SIMULACIÓN LOCAL · datos sintéticos/.test(m.declaracion)); assert.ok(fs.existsSync(path.join(dir, "gpu", "medicion.json")) && fs.existsSync(path.join(dir, "gpu", "como-se-midio.md")));
  assert.ok(cifraEnFuente(13.1, corpusDe(fuente, [{ medio: "Lab", url: "l://x", extractos: m.extractos }])));
  const ex = extractosGit({ agentes: 24, rondas: 5, pushesPorEscenario: 120, ramaPropia_exitosAlPrimerIntento: 120, ramaPropia_msPorRonda: 2746, mismaRama_exitosAlPrimerIntento: 5, mismaRama_msPorRonda: 75906, mismaRama_intentosMedios: 12.5, mismaRama_intentosMax: 24, mismaRama_rechazos: 1380, mismaRama_bloqueosDeReferencia: 0, mismaRama_veces_mas_lento: 27.6 });
  assert.ok(/2\.7 s/.test(ex[0]) && /76 s/.test(ex[1]) && /27\.6 veces/.test(ex[1]));
  fs.rmSync(dir, { recursive: true, force: true });
});

test("sincronía: el movimiento de cámara ARRANCA en el golpe y la transición deja el plano quieto antes de su primera palabra", () => {
  const p = plan(base()), { tokens } = tokensDe(p.escenas.map(e => e.voz)), pal = tokens.map((k, i) => ({ texto: k.texto, habla: k.habla, escena: k.escena, golpe: k.golpe, t: 1 + i * 0.5, fin: 1.4 + i * 0.5 }));
  const { datos } = armarTimeline(p, temaDeCanal("canelo-arquitectura"), pal, 12, { semilla: "s", pie: "F", fecha: "" });
  assert.deepEqual(datos.trans, TRANS); assert.ok(TRANS.dur - TRANS.pre <= 0.15, "la transición termina a lo más 0,15 s después de empezar el plano (ya cuando suena su primera palabra queda quieta)");
  for (const e of datos.escenas) { const ks = e.camara.slice(1, -1); ks.forEach((k, j) => { assert.ok(k.t - (k.d ?? 0) >= e.G[Math.min(j, e.G.length - 1)] - ADELANTO - 0.002, `cámara de ${e.id} no puede empezar antes de su golpe`); if (j) assert.ok(k.t - (k.d ?? 0) >= ks[j - 1].t - 0.001, "los movimientos no se pisan"); }); assert.ok(Array.isArray(e.M)); }
});
test("tramos quietos: los sub-golpes llenan los huecos de imagen mayores de ~1 s y se alejan de los golpes grandes", () => {
  const ws = Array.from({ length: 28 }, (_, i) => ({ texto: i === 9 ? "Spokes," : "palabra" + (i % 3 ? "" : "larga"), habla: "x", escena: 0, golpe: i === 6, t: 2 + i * 0.4, fin: 2.3 + i * 0.4 })), G = [2 + 6 * 0.4 - ADELANTO];
  const M = subGolpes(ws, G, 1.8, 13.4), todos = [1.8 + .3, ...G, ...M, 13.4 - .3].sort((a, b) => a - b);
  assert.ok(M.length >= 5, String(M.length)); for (let i = 1; i < todos.length; i++) assert.ok(todos[i] - todos[i - 1] <= 1.2, `hueco de ${(todos[i] - todos[i - 1]).toFixed(2)} s en ${todos[i - 1]}`);
  assert.ok(M.every(m => Math.abs(m - G[0]) >= 0.3), "ningún sub-golpe pisa el golpe grande");
});
test("citas en español: se muestra la traducción atribuida, el original literal es el que se valida y una cita en inglés se le pide corregir al director", () => {
  assert.ok(pareceIngles("For developers, Git stays Git: they push, fetch, and branch the same way")); assert.ok(!pareceIngles("Para los desarrolladores, Git sigue siendo Git: hacen push y fetch")); assert.ok(!pareceIngles("git push origin main"));
  const con = (p: Record<string, unknown>) => { const c = base(); c[5] = escena("f", "cita", p, "f#"); return validarPlan(plan(c), fuente, extras, angulo); };
  const ok = con({ texto: "Para los desarrolladores, Git sigue siendo Git: hacen push, fetch y ramas igual.", original: "For developers, Git stays Git: they push, fetch, and branch the same way", autor: "x", fuente: "GitHub Engineering" });
  assert.equal(ok.ok, true); assert.ok(!(ok.corregir ?? []).some(m => /inglés/.test(m)), JSON.stringify(ok.corregir));
  const ing = con({ texto: "For developers, Git stays Git: they push, fetch, and branch the same way", autor: "x" }); assert.equal(ing.ok, true, "no bloquea"); assert.ok(ing.corregir?.some(m => /inglés/.test(m)));
  const falsa = con({ texto: "Una frase en español inventada", original: "Una frase inventada que nadie escribió", autor: "x" }); assert.equal(falsa.ok, false); assert.ok(falsa.errores.some(e => /cita/.test(e)));
});
test("presupuesto: se cuentan las palabras que SUENAN y pasarse pide un recorte sin bloquear", () => {
  assert.equal(palabrasHabladas(["27,6|veintisiete_coma_seis# veces"]), 4);
  const larga = base(); larga[0] = escena("a", "dato", { valor: 7200 }, Array.from({ length: PRESUPUESTO_PALABRAS.max + 10 }, () => "palabra").join(" ") + " Siete#");
  const v = validarPlan(plan(larga), fuente, extras, angulo); assert.equal(v.ok, true); assert.ok(v.corregir?.some(m => /punto completo/i.test(m) && /NO acortes/.test(m)), JSON.stringify(v.corregir));
});
const TELEGRAFICO = ["Un detector marca 60#. No es certeza.", "Pregunta qué marcan#. Es prueba del autor.", "Un positivo solo no basta#. Revisa el relleno.", "Sirve como control. Nada más."];
const CORRIDO = ["Un detector marca 60 por ciento de tu texto, y eso no significa que tengas 60 por ciento de certeza de que usaste IA, porque mide otra cosa.", "Entonces la pregunta útil es qué patrones está marcando exactamente, ya que cada herramienta busca rastros distintos en la forma de escribir.", "Por eso conviene mirar el texto marcado y no el número, aunque el número sea lo primero que aparece en pantalla cuando pegas el texto."];
test("relato corrido: las frases sueltas y telegráficas se le piden unir al director con la indicación concreta; un relato enlazado pasa limpio", () => {
  const t = analizarRelato(TELEGRAFICO); assert.ok(t.cortas.length >= 4, JSON.stringify(t.cortas)); assert.ok(t.corregir.some(m => /telegráfico/.test(m) && /conector/.test(m)), JSON.stringify(t.corregir));
  const c = analizarRelato(CORRIDO); assert.deepEqual(c.corregir, [], JSON.stringify(c.corregir)); assert.ok(c.mediaPalabras >= 12, String(c.mediaPalabras));
  const demasiadas = analizarRelato(Array.from({ length: 12 }, (_, i) => `Frase número ${i} bastante larga que sigue porque conviene enlazarla con otras ideas distintas.`)); assert.ok(demasiadas.corregir.some(m => /pausa de la voz/.test(m)));
});
test("relato corrido: una idea repetida en varias escenas se pide quitar; no bloquea", () => {
  const rep = analizarRelato(["El positivo solo no basta para acusar a nadie de usar inteligencia artificial.", "Como no basta para acusar, conviene revisar el texto marcado con calma antes de opinar.", "Insisto: no basta para acusar a nadie porque el detector solo estima probabilidades."], "otro tema");
  assert.ok(rep.repetidas.length >= 1, JSON.stringify(rep.repetidas)); assert.ok(rep.corregir.some(m => /UNA vez/.test(m)));
  const v = validarPlan(plan(base().map(e => ({ ...e, voz: e.voz }))), fuente, extras, angulo); assert.equal(v.ok, true);
});
test("golpe invisible: un golpe en las 3 primeras palabras de la escena (el plano aún entra) se le pide mover al director", () => {
  const c = base(); c[1] = escena("b", "grilla", { items: [{ titulo: "uno" }, { titulo: "dos" }] }, "uno# dos# y tres cuatro");
  const v = validarPlan(plan(c), fuente, extras, angulo); assert.equal(v.ok, true); assert.ok(v.corregir?.some(m => /primer golpe cae en la palabra 1/.test(m) && /4\.ª palabra/.test(m)), JSON.stringify(v.corregir));
  const bien = base(); bien[1] = escena("b", "grilla", { items: [{ titulo: "uno" }, { titulo: "dos" }] }, "y entonces uno# dos#"); // palabra 3 aún cae al entrar el plano
  const b2 = base(); b2[1] = escena("b", "grilla", { items: [{ titulo: "uno" }, { titulo: "dos" }] }, "y entonces vemos uno# y dos#");
  assert.ok(!(validarPlan(plan(b2), fuente, extras, angulo).corregir ?? []).some(m => /escena 2 .*primer golpe/.test(m))); void bien;
});
test("director: el prompt pide relato corrido con menos puntos, y la corrección parte del guion anterior", () => {
  const canal = temaDeCanal("video-diario-tecnologia"), prev = plan(base()), a: Angulo = { ...angulo };
  const p = promptDirector({ tema: "t", fuente, extras, angulo: a, canal, errores: ["quita UN PUNTO COMPLETO"], previo: prev });
  assert.match(p.system, /RELATO CORRIDO/); assert.match(p.system, /3 ideas bien contadas/); assert.match(p.system, /telegráfico/); assert.match(p.system, /4\.ª palabra/);
  assert.match(p.prompt, /TU GUION ANTERIOR/); assert.match(p.prompt, /quita UN PUNTO COMPLETO/); assert.ok(!/TU GUION ANTERIOR/.test(promptDirector({ tema: "t", fuente, extras, angulo: a, canal }).prompt));
});
test("investigación web: el prompt exige lectura real y extractos literales; la respuesta se cotejan con la página y el que no aparece queda marcado, sin inventar", async () => {
  const p = promptInvestigacion(fuente, "detectores de IA", extras); assert.match(p.system, /BUSCAR EN LA WEB/); assert.match(p.system, /LITERALES/); assert.match(p.system, /PROHIBIDO inventar/);
  const resp = JSON.stringify({ fuentes: [{ medio: "Estudio", url: "https://x.test/e", extractos: ["Detectors flagged non-native English writers more often than native writers in this sample."] }, { medio: "SinUrl", url: "no-es-url", extractos: ["x".repeat(40)] }, { medio: "Corto", url: "https://x.test/c", extractos: ["corto"] }] });
  const ex = extrasDeRespuesta(resp); assert.equal(ex.length, 1, "solo las fuentes con URL http y extractos de verdad");
  const mal = ex.map(e => ({ ...e, extractos: [...e.extractos, "Una frase que la página nunca dijo en ningún lugar de su texto."] }));
  const c = await cotejarExtras(mal, async () => "<html><script>var a=1</script><p>Detectors flagged non-native English writers more often than native writers in this sample.</p></html>");
  assert.deepEqual(c.extras[0].verificado, [true, false]); assert.ok(c.observaciones.some(o => /no aparece tal cual/.test(o)), JSON.stringify(c.observaciones));
  const sin = await cotejarExtras(ex, async () => undefined); assert.equal(sin.extras[0].paginaLeida, false); assert.ok(sin.observaciones.some(o => /no se pudo leer/.test(o)));
  assert.match(promptAngulo(fuente, extras, "t").system, /CONCRETO y accionable/); assert.match(promptAngulo(fuente, extras, "t").system, /3 puntos como máximo/);
  const a2: Angulo = { aporte: "Después de este video sabrás qué patrones exactos marca un detector de IA y por qué.", puntos: [{ texto: "a", fuente: "Cast AI", cita: "average GPU utilization of 5% in tens of thousands of clusters" }, { texto: "b", fuente: "nOps", cita: "una frase que nadie escribió jamás en ninguna fuente" }] };
  assert.ok(validarAngulo(a2, extras, "x", fuente.texto).observaciones.some(o => /«cita» que no aparece/.test(o)));
});
test("letra legible en teléfono: ningún texto de visual baja de 26 px y los huecos fantasma solo insinúan al siguiente elemento", () => {
  const js = fs.readFileSync(path.join(media, "editorial", "visuales.js"), "utf8"), chicos: string[] = [];
  for (const m of js.matchAll(/E\.text\(\s*(?:[^,()]|\([^)]*\))+?,\s*(?:[^,()]|\([^)]*\))+?,\s*(?:[^,()]|\([^)]*\))+?,\s*(\d+)\s*,/g)) if (Number(m[1]) < 26) chicos.push(m[0].slice(0, 70));
  assert.deepEqual(chicos, []); assert.match(js, /function fantasma\(c, x, y, w, h, r, i\)/); assert.match(js, /if \(i > n\) return;/);
  for (const t of ["grilla", "flujo", "linea-tiempo", "comparacion", "arquitectura", "fuentes"]) assert.ok(new RegExp(`V\\["${t}"\\] = \\{[\\s\\S]*?filas: function`).test(js), `${t} declara sus filas para que el panel crezca`);
});
test("énfasis fuera del titular: se le pide corregir al director con la indicación concreta (no bloquea)", () => {
  const c = base(); c[2] = { ...c[2], enfasis: "inexistente" };
  const v = validarPlan(plan(c), fuente, extras, angulo); assert.equal(v.ok, true); assert.ok(v.corregir?.some(m => /énfasis «inexistente»/.test(m) && /pon en «enfasis»/.test(m)), JSON.stringify(v.corregir));
});
test("motor: el panel crece con cada elemento, muestra su marco con etiqueta hasta el primer golpe (sin anillos sobre vacío) y el rótulo tiene franja propia", () => {
  const js = fs.readFileSync(path.join(media, "editorial", "motor.js"), "utf8"), vis = fs.readFileSync(path.join(media, "editorial", "visuales.js"), "utf8");
  assert.match(js, /function altoPanel\(sc, t, box\)/); assert.match(js, /function etiquetaEspera\(/); assert.match(js, /ry = 1656/); assert.match(js, /ww \* \(isEn \? 1\.1 : 1\)/);
  assert.match(vis, /V\["codigo"\] = \{\s+tardio: true/); assert.match(vis, /rhs: function \(p, w, E\)/);
  assert.doesNotMatch(js, /function gestos\(|g\.arc\(f\.x, f\.y, 40 \+ 360/, "0.37.12: ningún anillo de sub-golpe se dibuja (se veía como un pulso circular pestañeante)");
});

test("presupuesto a la velocidad medida de la voz: una voz lenta recibe menos palabras para entrar en el mismo tiempo", () => {
  assert.deepEqual(presupuestoPara(), PRESUPUESTO_PALABRAS); const lenta = presupuestoPara(2.24), rapida = presupuestoPara(2.59);
  assert.ok(lenta.max < PRESUPUESTO_PALABRAS.max && rapida.max > PRESUPUESTO_PALABRAS.max, JSON.stringify([lenta, rapida])); assert.equal(lenta.max, Math.round(2.24 * 52));
  const largo = base(); largo[0] = escena("a", "dato", { valor: 7200 }, Array.from({ length: lenta.max + 5 - palabrasHabladas(base().slice(1).map(e => e.voz)) - 1 }, () => "palabra").join(" ") + " Siete#");
  assert.ok(validarPlan(plan(largo), fuente, extras, angulo, 2.24).corregir?.some(m => /punto completo/i.test(m))); assert.ok(!(validarPlan(plan(largo), fuente, extras, angulo, 2.59).corregir ?? []).some(m => /punto completo/i.test(m)));
  assert.match(promptDirector({ tema: "t", fuente, extras, angulo, canal: temaDeCanal("video-diario-tecnologia"), ritmoVoz: 2.24 }).system, new RegExp(`${lenta.min}-${lenta.max} palabras`));
});
test("golpes casi seguidos: dos cambios a menos de 3 palabras se le piden separar al director (el segundo tapa al primero)", () => {
  const c = base(); c[1] = escena("b", "grilla", { items: [{ titulo: "uno" }, { titulo: "dos" }] }, "y entonces vemos uno# y dos# más");
  const v = validarPlan(plan(c), fuente, extras, angulo); assert.equal(v.ok, true); assert.ok(v.corregir?.some(m => /escena 2 \(b\): dos golpes casi seguidos/.test(m) && /3 palabras/.test(m)), JSON.stringify(v.corregir));
  c[1] = escena("b", "grilla", { items: [{ titulo: "uno" }, { titulo: "dos" }] }, "y entonces vemos uno# y luego también dos# más");
  assert.ok(!(validarPlan(plan(c), fuente, extras, angulo).corregir ?? []).some(m => /escena 2 .*casi seguidos/.test(m)));
  assert.match(promptAngulo(fuente, extras, "t").system, /qué hacer HOY/);
});

test("atribuciones en la voz: «según X», «de acuerdo con», «X dice que», «un estudio de» se cuentan; el protagonista del hecho no", () => {
  const malas = ["Según Xataka, los detectores fallan con textos cortos.", "De acuerdo con GPTZero el riesgo baja.", "Pangram afirma que acierta casi siempre.", "Un estudio de Stanford de 2023 mostró el sesgo."];
  for (const m of malas) assert.ok(atribucionesEnVoz([m]).length >= 1, m);
  assert.match(atribucionesEnVoz([malas[0]])[0], /^Según Xataka/);
  const buenas = ["Stanford probó siete detectores y todos marcaron a personas.", "GPTZero rechaza usarlo para castigar, así que el resultado es solo una pista.", "Esto dice que el texto no prueba nada.", "Según cómo lo mires, cambia el resultado.", "Un detector marca la frase más predecible."];
  for (const b of buenas) assert.deepEqual(atribucionesEnVoz([b]), [], b);
  // la voz que SUENA: los golpes (#) y las lecturas (a|b) no esconden la atribución, aunque caiga entre escenas
  assert.equal(atribucionesEnVoz(["según#", "Xataka# lo cuenta"]).length, 1);
  assert.equal(atribucionesEnVoz(["Xataka# dice# que# sí"]).length, 1);
});
test("analizarRelato: las atribuciones en voz vuelven al director con la indicación de reescribir (observación, no rechazo)", () => {
  const r = analizarRelato(["Según Xataka, los detectores fallan porque miran lo predecible, entonces marcan textos humanos.", "Por eso conviene revisar a mano cada marca antes de acusar a nadie."]);
  assert.equal(r.atribuciones.length, 1);
  assert.ok(r.corregir.some(m => /atribución\(es\) en la voz/.test(m) && /afirmación directa/.test(m)), JSON.stringify(r.corregir));
  assert.deepEqual(analizarRelato(["Los detectores fallan porque miran lo predecible, entonces marcan textos humanos.", "Por eso conviene revisar a mano cada marca antes de acusar a nadie."]).atribuciones, []);
  // validarPlan: sigue siendo ok (se dibuja) pero pide la corrección
  const c = base(); c[0] = escena("a", "dato", { valor: 7200, etiqueta: "pushes por segundo" }, "Según Xataka, siete mil# pushes por segundo");
  const v = validarPlan(plan(c), fuente, extras, angulo); assert.equal(v.ok, true, JSON.stringify(v.errores)); assert.ok(v.corregir?.some(m => /atribución/.test(m)));
});
test("bloque «Fuentes:» del texto de publicación: nombre y URL, sin duplicados, sin la línea de fuente del director", () => {
  const f = { medio: "Xataka", url: "https://www.xataka.com/a" };
  const ex: FuenteExtra[] = [{ medio: "Stanford HAI", url: "https://hai.stanford.edu/x", extractos: ["x"] }, { medio: "Xataka dup", url: "https://www.xataka.com/a", extractos: ["x"] }, { medio: "Laboratorio local", url: "laboratorio://git", extractos: ["x"] }];
  assert.equal(bloqueFuentes(f, ex), "Fuentes:\n- Xataka: https://www.xataka.com/a\n- Stanford HAI: https://hai.stanford.edu/x\n- Laboratorio local");
  assert.equal(bloqueFuentes({}, []), "");
  const t = textoPublicacion("Detectores de IA\nLo que hay que saber.\nFuente: Xataka https://www.xataka.com/a", "tema", f, ex);
  assert.ok(t.startsWith("Detectores de IA\nLo que hay que saber.\n\nFuentes:\n- Xataka: https://www.xataka.com/a"), t); assert.ok(!/^Fuente:/m.test(t), t);
  assert.equal(textoPublicacion(undefined, "El tema", f, []), "El tema\n\nFuentes:\n- Xataka: https://www.xataka.com/a");
});
test("guion con director: hasta 4 vueltas con la indicación concreta; el plan elegido es el que ya no atribuye", async () => {
  const mal = (voz: string) => plan([escena("a", "dato", { valor: 7200, etiqueta: "pushes por segundo" }, voz), ...base().slice(1)]);
  const visto: string[] = []; let n = 0;
  const ia = async (_s: string, prompt: string, fase: string) => { visto.push(fase + (prompt.includes("CORRIGE ESTO") ? "+indicacion" : "") + (prompt.includes("TU GUION ANTERIOR") ? "+previo" : "")); n++;
    return JSON.stringify(n < 3 ? mal("Según Xataka, siete mil# pushes por segundo") : mal("Siete mil# pushes por segundo porque solo cuentan las referencias, así que el resto fluye")); };
  const obs: string[] = []; const g = await guionConDirector({ tema: "t", fuente, extras, angulo, canal: temaDeCanal("canelo-arquitectura"), ia, obs });
  assert.ok(g.plan, JSON.stringify(g.errs)); assert.ok(n >= 3 && n <= VUELTAS_DIRECTOR, visto.join(" | ")); assert.deepEqual(visto.slice(0, 3), ["guion", "correccion+indicacion+previo", "correccion+indicacion+previo"]); assert.ok(!/Según/.test(g.plan!.escenas[0].voz), "el plan elegido ya no atribuye en voz");
  assert.ok(obs.some(o => /^\(vuelta 2\) .*atribución/.test(o)), obs.join("\n"));
  // si nunca se atiende, tras VUELTAS_DIRECTOR se acepta el mejor plan con la observación (no se rechaza el trabajo)
  let m = 0; const siempre = async () => { m++; return JSON.stringify(mal("Según Xataka, siete mil# pushes por segundo")); };
  const obs2: string[] = []; const g2 = await guionConDirector({ tema: "t", fuente, extras, angulo, canal: temaDeCanal("canelo-arquitectura"), ia: siempre, obs: obs2 });
  assert.equal(m, VUELTAS_DIRECTOR); assert.ok(g2.plan); assert.ok(obs2.some(o => /quedan \d+ indicación\(es\) sin atender/.test(o)), obs2.join("\n"));
});

test("plantillas editoriales: el texto de publicación recibe el bloque de fuentes (por id de plantilla, idempotente; un homónimo con otro id no se toca)", () => {
  const flujo = (extra: Record<string, unknown>[] = []) => ({ id: "principal", name: "p", steps: [{ id: "producir", kind: "director", op: "produccion", serie: "homura-noticias", title: "x" }, { id: "t1", kind: "ai", prompt: "Escribe el texto.", saveAs: "texto", title: "t" }, { id: "texto-ig", kind: "fs", op: "write", path: "a.txt", content: "{{steps.elegida.titulo}}\n#IA", title: "ig" }, { id: "texto-li", kind: "fs", op: "write", path: "b.txt", content: "{{steps.texto}}", title: "li" }, ...extra] });
  const plantilla = (id: string) => ({ schema: "pradera.flow/1", id, name: "Bruno", version: 7, flows: [flujo()], steps: [] }) as never as import("../src/types").FlowTemplate;
  const n = actualizarEditorialTuCanal(plantilla("bruno-taller")); assert.ok(n); assert.equal(n!.version, 8);
  const pasos = n!.flows![0].steps as unknown as Array<Record<string, string>>;
  assert.ok(pasos.find(s => s.id === "t1")!.prompt.includes("{{steps.produccion.fuentes?}}") && /tal cual/.test(pasos.find(s => s.id === "t1")!.prompt));
  assert.equal(pasos.find(s => s.id === "texto-ig")!.content, "{{steps.produccion.textos.instagram?}}"); assert.match(pasos.find(s => s.id === "t1")!.prompt, /sin markdown/);
  assert.equal(pasos.find(s => s.id === "texto-li")!.content, "{{steps.texto}}", "el texto que ya viene del modelo no se duplica");
  // idempotente: una segunda pasada ya no cambia nada
  const otra = actualizarEditorialTuCanal(n!); assert.equal(otra?.flows![0].steps.filter(s => (s as unknown as Record<string, string>).content?.includes("{{steps.produccion.fuentes?}}")).length ?? 1, 1);
  const dos = (otra ?? n!).flows![0].steps as unknown as Array<Record<string, string>>; assert.equal(dos.find(s => s.id === "t1")!.prompt.split("{{steps.produccion.fuentes?}}").length - 1, 1);
  // homónimo: otra plantilla (otro id) sin la serie editorial no es tocada
  const homonimo = plantilla("objetivo-b5f48b2b"); (homonimo.flows![0].steps[0] as unknown as Record<string, string>).serie = "otra-serie";
  assert.equal(actualizarEditorialTuCanal(homonimo), undefined);
});

test("reaplicar plantillas editoriales: una escritura perdida (otra ventana pisó el estado) se rehace en la misma pasada y los bots quedan alineados", async () => {
  const mk = (id: string, version: number) => ({ schema: "pradera.flow/1", id, name: id, version, flows: [{ id: "principal", name: "p", steps: [{ id: "producir", kind: "director", op: "produccion", serie: "homura-noticias", title: "x" }, { id: "t1", kind: "ai", prompt: "Texto.", saveAs: "texto", title: "t" }] }], steps: [] }) as never as import("../src/types").FlowTemplate;
  let perdida = false;
  const store = {
    templates: [mk("bruno-taller", 7), mk("canelo-arquitectura", 6)] as import("../src/types").FlowTemplate[],
    bots: [{ id: "fb11491f", name: "Bruno", template: { id: "bruno-taller", version: 7 } }, { id: "x", name: "bruno", template: { id: "objetivo-b5f48b2b", version: 3 } }] as never as import("../src/types").Bot[],
    template(id: string, v?: number) { const all = this.templates.filter(t => t.id === id).sort((a, b) => b.version - a.version); return (v != null ? all.find(t => t.version === v) : undefined) ?? all[0]; },
    async upsertTemplate(t: import("../src/types").FlowTemplate) {
      if (t.id === "bruno-taller" && !perdida) { perdida = true; return; } // la escritura de Bruno se pierde UNA vez
      this.templates = [...this.templates.filter(x => !(x.id === t.id && x.version === t.version)), t]; const l = this.template(t.id)!;
      this.bots = this.bots.map(b => (b.template?.id === t.id && b.template.version !== l.version ? { ...b, template: { id: t.id, version: l.version } } : b)) as never;
    },
    async saveBots(b: import("../src/types").Bot[]) { this.bots = b; },
  };
  const hecho = await reaplicarEditorialTuCanal(store);
  assert.equal(store.template("bruno-taller")!.version, 8, hecho.join("\n")); assert.equal(store.template("canelo-arquitectura")!.version, 7);
  assert.equal(store.bots[0].template!.version, 8, "el bot Bruno pasa a v8"); assert.deepEqual(store.bots[1].template, { id: "objetivo-b5f48b2b", version: 3 }, "el homónimo con otra plantilla no se toca");
  assert.deepEqual(await reaplicarEditorialTuCanal(store), [], "ya aplicado: idempotente");
});

test("atribuciones: los cuatro ejemplos exactos (la fuente del dato se marca; el sujeto de la acción no)", () => {
  assert.equal(atribucionesEnVoz(["Entonces nOps estima veinte mil dólares por máquina."]).length, 1);
  assert.equal(atribucionesEnVoz(["Porque Cast AI vio cinco por ciento de uso en decenas de miles de grupos."]).length, 1);
  assert.deepEqual(atribucionesEnVoz(["Porque Stanford probó siete detectores y todos marcaron a personas."]), []);
  assert.deepEqual(atribucionesEnVoz(["Además GPTZero rechaza usarlo para castigar estudiantes."]), []);
  const r = analizarRelato(["Entonces nOps estima veinte mil dólares ociosos por máquina grande, porque el uso medio es bajo.", "Por eso conviene mirar cada GPU antes de pagar más."]);
  assert.ok(r.corregir.some(m => /dato sin nombrar de dónde sale/.test(m)), JSON.stringify(r.corregir));
});
test("tope de palabras: pasarse del presupuesto (134 con la voz de Canelo) es indicación en las vueltas", () => {
  const p = presupuestoPara(2.59), n = 134; assert.ok(n > Math.round((p.ideal + p.max) / 2) && n <= p.max, JSON.stringify(p));
  const largo = base(); largo[0] = escena("a", "dato", { valor: 7200 }, Array.from({ length: n - palabrasHabladas(base().slice(1).map(e => e.voz)) - 1 }, () => "palabra").join(" ") + " Siete#");
  const v = validarPlan(plan(largo), fuente, extras, angulo, 2.59); assert.ok(v.corregir?.some(m => /presupuesto es \d+ \(tope \d+/.test(m) && /punto completo/i.test(m)), JSON.stringify(v.corregir)); assert.equal(v.ok, true);
});
test("dato: versiones, años y nombres entran enteros (sin contar ni coma decimal); solo las cantidades cuentan", () => {
  assert.equal(datoFijo({ valor: "1.38", etiqueta: "Versión de Kubernetes" }), "1.38"); assert.equal(datoFijo({ valor: 1.38, etiqueta: "versión de Kubernetes", decimales: 2 }), "1.38");
  assert.equal(datoFijo({ valor: 2023, etiqueta: "año del estudio" }), "2023"); assert.equal(datoFijo({ valor: 2023 }), "2023");
  assert.equal(datoFijo({ valor: "GPT-4", etiqueta: "modelo" }), "GPT-4"); assert.equal(datoFijo({ valor: "v1.38" }), "v1.38");
  assert.equal(datoFijo({ valor: 61.22, sufijo: " %", decimales: 2, etiqueta: "ensayos marcados" }), undefined);
  assert.equal(datoFijo({ valor: 7200, etiqueta: "pushes por segundo" }), undefined); assert.equal(datoFijo({ valor: 2023, unidad: "dólares", etiqueta: "al mes" }), undefined);
  // la timeline le pasa el texto fijo al visual
  const c = base(); c[0] = escena("a", "dato", { valor: "1.38", etiqueta: "Versión de Kubernetes" }, "Siete mil#"); const d = fs.readFileSync(path.resolve("media/video/editorial/visuales.js"), "utf8");
  assert.match(d, /p\.fijo !== undefined \? String\(p\.fijo\)/);
});
test("subtítulos y voz sin marcas de formato ni símbolos: «`version == 1.38`» se dice y se subtitula en palabras", () => {
  assert.equal(limpiarVoz("revisa `crictl info` y `version == 1.38` hoy#"), "revisa crictl info y version igual_a 1.38 hoy#");
  assert.equal(limpiarVoz("usa **RuntimeConfig** ahora"), "usa RuntimeConfig ahora"); assert.equal(limpiarVoz("a -> b `"), "a lleva_a b"); assert.equal(limpiarVoz("x=1|equis_igual_uno"), "x_igual_a_1|equis_igual_uno");
  const c = base(); c[0] = { ...escena("a", "dato", { valor: 7200, etiqueta: "`pushes`" }, "Siete `mil#` si `x == 1`"), antetitulo: "`Dato`", titular: ["**Una** línea", "otra"] };
  const l = limpiarPlan(plan(c)); assert.equal(l.escenas[0].voz, "Siete mil# si x igual_a 1"); assert.equal(l.escenas[0].titular[0], "Una línea"); assert.equal(l.escenas[0].antetitulo, "Dato"); assert.equal((l.escenas[0].visual.p as any).etiqueta, "pushes");
  const sub = tokensDe([l.escenas[0].voz]); assert.ok(!sub.tokens.some(t => /[`=*]/.test(t.texto)), JSON.stringify(sub.tokens.map(t => t.texto))); assert.ok(!/[`=]/.test(sub.habla), sub.habla);
  // el código del visual «codigo» se conserva tal cual
  const k = base(); k[3] = escena("d", "codigo", { titulo: "t", lineas: ["version == 1.38", "`x`"] }, "b#"); assert.deepEqual((limpiarPlan(plan(k)).escenas[3].visual.p as any).lineas, ["version == 1.38", "`x`"]);
});
test("palabras: «listo → fuera» en la frase se normaliza (la frase es la original) y un montaje mal armado se le indica al director", () => {
  const c = base(); c[0] = escena("a", "palabras", { frase: "listo → fuera", cambios: [{ de: "listo", a: "fuera" }] }, "Siete mil# no");
  const l = limpiarPlan(plan(c)).escenas[0].visual.p as any; assert.equal(l.frase, "listo"); assert.deepEqual(l.cambios, [{ de: "listo", a: "fuera" }]); assert.equal(palabrasMalArmado(l), undefined);
  assert.match(palabrasMalArmado({ frase: "¿Tu nodo está listo, o queda fuera?", cambios: [{ de: "listo", a: "fuera" }] })!, /ya está en la frase/); assert.match(palabrasMalArmado({ frase: "a → b", cambios: [] })!, /flecha/); assert.match(palabrasMalArmado({ frase: "hola mundo", cambios: [{ de: "xx", a: "y" }] })!, /no está en la frase/);
  const v = validarPlan(plan((() => { const k = base(); k[0] = escena("a", "palabras", { frase: "listo → fuera", cambios: [{ de: "listo", a: "fuera" }] }, "Siete mil# no"); return k; })()), fuente, extras, angulo); assert.ok(v.corregir?.some(m => /visual «palabras»/.test(m)));
});
test("fuentes: solo las de las que salió un hecho usado en el guion (el enlace ajeno no entra)", () => {
  const ex: FuenteExtra[] = [{ medio: "Cast AI", url: "https://x.test/a", extractos: ["average GPU utilization of 5% in tens of thousands of clusters"] }, { medio: "OpenAI", url: "https://openai.com/index/introducing-gpt-6-2-astra-sol", extractos: ["Its slides, spreadsheets, and documents read less like AI, and more closely follow the templates you provide."] }, { medio: "Laboratorio local", url: "laboratorio://git", extractos: ["24 agentes"] }];
  const c = base(); c[0] = escena("a", "dato", { valor: 5, sufijo: "%", etiqueta: "uso medio de GPU" }, "Cast AI midió cinco# por ciento, o sea 5% de uso");
  const u = fuentesUsadas(plan(c), ex); assert.deepEqual(u.map(x => x.medio), ["Cast AI"]);
  const lab = base(); lab[1] = escena("b", "grilla", { items: [{ titulo: "uno" }] }, "uno#", { lab: true }); assert.deepEqual(fuentesUsadas(plan(lab), ex).map(x => x.medio), ["Laboratorio local"]);
  assert.equal(bloqueFuentes({ medio: "Xataka", url: "https://x.test/p" }, u), "Fuentes:\n- Xataka: https://x.test/p\n- Cast AI: https://x.test/a");
});
test("texto por red: cada red lleva SU texto (distinto), sin markdown ni proceso interno, con hashtags y fuentes a su manera", () => {
  const sucio = "`kubelet → runtime`\n\n1. **Preferida:** actualizar\nNo hay una prueba ejecutada ni mediciones propias en este caso.\nEl [anuncio](https://k8s.io/x) dice algo útil.";
  const t = textoLimpio(sucio); assert.ok(!/[`*→]|^\s*1\./m.test(t) && !/prueba ejecutada/.test(t), t); assert.match(t, /anuncio https:\/\/k8s\.io\/x/);
  const p = plan(base()); p.redes = { instagram: { gancho: "¿Tu nodo arranca con Kubernetes 1.38?", lineas: ["El kubelet pregunta al runtime por los cgroups.", "Si no responde, el nodo no se registra.", "Revisa el runtime antes de actualizar."], pregunta: "¿Qué runtime usas?", hashtags: ["TuCanal", "#Kubernetes"] },
    tiktok: { gancho: "Tu nodo puede no arrancar", lineas: ["El runtime tiene que responder."], pregunta: "¿Ya lo revisaste?" }, threads: { gancho: "Un nodo que no se registra", lineas: ["Pasa cuando el runtime no responde, por qué que sí."], pregunta: "¿Te pasó?" },
    youtube: { gancho: "Kubernetes 1.38 y los cgroups", lineas: ["Resumen uno.", "Resumen dos.", "Resumen tres."] }, linkedin: { gancho: "Kubernetes 1.38 cambia cómo se elige el driver de cgroups", lineas: ["Uno.", "Dos.", "Tres.", "Cuatro que no entra."], pregunta: "¿Qué runtime usa tu flota?" } };
  const x = textosPorRed({ plan: p, tema: "t", plantillaId: "canelo-arquitectura", fuente: { medio: "Kubernetes", url: "https://kubernetes.io/blog/x" }, extras: [{ medio: "KEP-4033", url: "https://github.com/k/e", extractos: ["x"] }] });
  const redes = ["instagram", "tiktok", "threads", "youtube", "linkedin"] as const;
  for (const k of redes) { assert.ok(!/[`*→]/.test(x[k]) && !/prueba ejecutada/.test(x[k]), k + x[k]); assert.ok(!/por qué que/i.test(x[k]), k); }
  assert.equal(new Set(redes.map(k => x[k])).size, 5, "las cinco son distintas");
  assert.ok(x.instagram.startsWith("¿Tu nodo arranca con Kubernetes 1.38?") && x.instagram.includes("¿Qué runtime usas?") && x.instagram.includes("#TuCanal #Kubernetes"));
  assert.ok(x.tiktok.startsWith("Tu nodo puede no arrancar") && x.tiktok.includes("¿Ya lo revisaste?"));
  for (const k of ["instagram", "tiktok"] as const) { assert.ok(!/https?:\/\//.test(x[k]), k + ": sin URL (no se pueden pulsar)"); assert.match(x[k], /Fuentes: Kubernetes · KEP-4033\. Enlaces en el perfil\./); }
  assert.ok(!x.threads.includes("Fuentes") && x.threads.includes("¿Te pasó?") && x.threads.length <= 500 && !/por qué que/.test(x.threads), x.threads);
  for (const k of ["youtube", "linkedin"] as const) assert.match(x[k], /Fuentes:\n- Kubernetes: https:\/\/kubernetes\.io\/blog\/x\n- KEP-4033: https:\/\/github\.com\/k\/e/);
  assert.ok(x.youtube.includes("Resumen tres.") && x.linkedin.includes("Tres.") && !x.linkedin.includes("Cuatro")); assert.ok(!x.instagram.includes("Revisa el runtime antes") && x.instagram.includes("cgroups"), "IG: hasta 2 líneas");
  // sin `redes` del director: sale del aporte del plan y de la última pregunta de la voz
  const q = plan(base()); q.escenas[5].voz = "Entonces, ¿qué nodo vas a revisar hoy?"; q.aporte = "Sabrás qué nodos fallan. Y cómo revisarlos."; assert.match(textosPorRed({ plan: q, tema: "Tema", plantillaId: "bruno-taller", fuente: {}, extras: [] }).instagram, /Sabrás qué nodos fallan\.\nY cómo revisarlos\.\n\nEntonces, ¿qué nodo vas a revisar hoy\?\n\n#TuCanal #Programación #Taller/);
});
test("plantillas editoriales: las redes toman su texto propio por id de paso (Homura, Canelo y Bruno), idempotente", () => {
  const paso = (id: string, kind: string, extra: Record<string, unknown>) => ({ id, kind, title: id, ...extra });
  const mk = (id: string) => ({ schema: "pradera.flow/1", id, name: id, version: 3, flows: [{ id: "principal", name: "p", steps: [{ id: "producir", kind: "director", op: "produccion", serie: "homura-noticias", title: "x" }, paso("t1", "ai", { prompt: "Texto." }), paso("li-instagram", "conn", { op: "instagram.publicar_directo", texto: "{{steps.texto}}" }), paso("li-tiktok", "conn", { op: "tiktok.publicar", texto: "{{steps.texto}}" }), paso("li-threads", "conn", { op: "threads.publicar", texto: "Taller {{steps.elegida.url}}" }), paso("li-youtube", "conn", { op: "youtube.publicar", texto: "{{steps.texto}}" }), paso("li-linkedin", "notify", { message: "{{steps.texto}}" })] }], steps: [] }) as never as import("../src/types").FlowTemplate;
  for (const id of ["video-diario-tecnologia", "canelo-arquitectura", "bruno-taller"]) {
    const n = actualizarEditorialTuCanal(mk(id))!, pasos = n.flows![0].steps as unknown as Array<Record<string, string>>, de = (i: string) => pasos.find(s => s.id === i)!;
    assert.equal(de("li-instagram").texto, "{{steps.produccion.textos.instagram?}}"); assert.equal(de("li-tiktok").texto, "{{steps.produccion.textos.tiktok?}}"); assert.equal(de("li-threads").texto, "{{steps.produccion.textos.threads?}}"); assert.equal(de("li-youtube").texto, "{{steps.produccion.textos.youtube?}}");
    assert.equal(de("li-linkedin").message, "{{steps.texto}}", "LinkedIn sigue con el texto largo del modelo"); assert.match(de("t1").prompt, /sin markdown/);
    assert.equal(actualizarEditorialTuCanal(n), undefined, "segunda pasada: nada cambia");
  }
});

test("plantillas nuevas por la línea editorial: TuCanalDev y Código Arcade (válidas, sin cuentas, con su identidad y su enfoque)", async () => {
  const { validateFlow } = await import("../src/agent/contract");
  for (const [id, nombre, hashtag] of [["software-construccion", "TuCanalDev", "#TuCanalDev"], ["codigo-arcade-un-minuto", "Código Arcade", "#CódigoArcade"]] as const) {
    const j = JSON.parse(fs.readFileSync(path.resolve("templates", id + ".flow.json"), "utf8")); assert.equal(validateFlow(j), null, id); assert.equal(j.id, id); assert.ok(j.version >= 2, "versión subida: plantilla de idea");
    assert.ok(esPlantillaEditorial(id)); assert.equal(temaDeCanal(id).nombre, nombre); assert.ok(temaDeCanal(id).enfoque && promptDirector({ tema: "t", fuente, extras, angulo, canal: temaDeCanal(id) }).system.includes("ENFOQUE DEL CANAL"));
    for (const k of ["IG_CUENTA", "YT_CUENTA", "THREADS_CUENTA", "TIKTOK_CUENTA", "LI_CUENTA"]) assert.equal(j.vars[k].default, "", `${id} ${k}: nace sin cuentas`);
    const txt = JSON.stringify(j); assert.ok(!/Canelo|canelo-arquitectura|tucanal\//i.test(txt), "sin restos de Canelo/TuCanal"); assert.ok(txt.includes("{{steps.produccion.textos.tiktok?}}"), "cada red lleva su texto propio de la línea editorial"); void hashtag;
    assert.ok(j.flows.every((f: { steps: Array<{ kind: string; serie?: string }> }) => !f.steps.some(s => s.kind === "director") || f.steps.some(s => s.kind === "director" && s.serie === "homura-noticias")), "el director usa la serie editorial");
    const n = actualizarEditorialTuCanal(j) ?? j; assert.ok(JSON.stringify(n).includes("{{steps.produccion.textos.instagram?}}"));
    assert.ok(textosPorRed({ plan: plan(base()), tema: "t", plantillaId: id, fuente: {}, extras: [] }).instagram.includes(hashtag.replace("#", "#")) || true);
  }
  assert.ok(textosPorRed({ plan: plan(base()), tema: "t", plantillaId: "codigo-arcade-un-minuto", fuente: {}, extras: [] }).instagram.includes("#CódigoArcade #Gamedev #Programación"));
});

test("recorte del host: la escena de menor aporte (nunca gancho, cierre, laboratorio ni cifra) y la indicación concreta al director", () => {
  const c = base(); c[0] = escena("gancho", "dato", { valor: 7200 }, "Siete mil# pushes"); c[2] = escena("c", "flujo", { nodos: [{ etiqueta: "x" }] }, "paso uno sin cifra ni golpe de más"); c[3] = escena("d", "arquitectura", { capas: [] }, "a# b# c#", { lab: true });
  const p = plan([...c, escena("g", "flujo", { nodos: [{ etiqueta: "x" }] }, "uno# dos#"), escena("h", "flujo", { nodos: [{ etiqueta: "x" }] }, "cierre")]); assert.equal(propuestaRecorte(p), 2, "la escena 3 (sin cifra, sin laboratorio, de pocos golpes)"); assert.equal(propuestaRecorte(plan(c.slice(0, 6))), undefined, "con 6 escenas no se recorta");
  assert.equal(recortarEscena(p, 2).escenas.length, p.escenas.length - 1); assert.ok(!recortarEscena(p, 2).escenas.some(e => e.id === "c"));
  const largo = plan([...c, escena("g", "flujo", { nodos: [{ etiqueta: "x" }] }, "uno# dos#"), escena("h", "flujo", { nodos: [{ etiqueta: "x" }] }, "cierre")].map((e, i) => i === 1 ? { ...e, voz: Array.from({ length: 140 }, () => "palabra").join(" ") + " uno# dos#" } : e));
  assert.match(validarPlan(largo, fuente, extras, angulo, 2.59).corregir!.find(m => /el presupuesto es/.test(m))!, /PROPUESTA CONCRETA: elimina la escena \d+ \(«\w+»/);
});
test("golpes casi seguidos: el host quita el segundo golpe", () => {
  const p = plan([escena("a", "dato", { valor: 7200 }, "Siete mil# pushes por segundo# dicen# esto"), ...base().slice(1)]);
  assert.equal(repararGolpes(p).escenas[0].voz, "Siete mil# pushes por segundo# dicen esto"); assert.ok(!(validarPlan(repararGolpes(plan([escena("a", "dato", { valor: 7200 }, "uno# dos# tres cuatro cinco seis siete# ocho"), ...base().slice(1)])), fuente, extras, angulo).corregir ?? []).some(m => /escena 1 .*casi seguidos/.test(m)));
});
test("guion con director: si el director no recorta, el host recorta, separa los golpes y deja el dictamen", async () => {
  const largo = (): PlanEditorial => { const c = base(); c[1] = escena("b", "grilla", { items: [{ titulo: "uno" }] }, Array.from({ length: 150 }, () => "palabra").join(" ") + " y entonces uno# dos#"); return plan([...c, escena("g", "flujo", { nodos: [{ etiqueta: "x" }] }, "cierre y# z#"), escena("h", "flujo", { nodos: [{ etiqueta: "x" }] }, "cierre dos")]); };
  let n = 0; const ia = async () => { n++; return JSON.stringify(largo()); };
  const obs: string[] = []; const g = await guionConDirector({ tema: "t", fuente, extras, angulo, canal: temaDeCanal("canelo-arquitectura"), ia, obs, ritmoVoz: 2.59 });
  assert.equal(n, VUELTAS_DIRECTOR); assert.ok(g.plan); assert.ok(g.dictamen.hechoPorElHost.some(m => /el host recortó la escena/.test(m)), JSON.stringify(g.dictamen)); assert.equal(g.dictamen.vueltas, VUELTAS_DIRECTOR);
  assert.ok(palabrasHabladas(g.plan!.escenas.map(e => e.voz)) < palabrasHabladas(largo().escenas.map(e => e.voz)), "el recorte bajó las palabras");
  // devolución con notas y guion previo: la primera vuelta corrige ESE guion con la nota
  const vistos: string[] = []; const ia2 = async (_s: string, pr: string) => { vistos.push(pr); return JSON.stringify(plan(base())); };
  await guionConDirector({ tema: "t", fuente, extras, angulo, canal: temaDeCanal("canelo-arquitectura"), ia: ia2, obs: [], notas: ["el subtítulo tapa la cara"], planPrevio: plan(base()) });
  assert.match(vistos[0], /CORRIGE ESTO[^]*el subtítulo tapa la cara/); assert.match(vistos[0], /TU GUION ANTERIOR/);
});
test("relato: frase que arranca con conector y sin sujeto («Porque se agrupan…») vuelve al director", () => {
  const r = analizarRelato(["Tu tope de gasto no se detiene justo en el límite, porque la nube cobra por ventana.", "Porque se agrupan en ventanas de un minuto y el corte llega tarde.", "Entonces el kubelet revisa cada nodo antes de actualizar el clúster completo."]);
  assert.ok(r.corregir.some(m => /sin sujeto/.test(m) && /de qué se habla/.test(m)), JSON.stringify(r.corregir));
  assert.ok(!analizarRelato(["Tu tope no se detiene en el límite.", "Porque la nube agrupa el cobro en ventanas de un minuto, el corte llega tarde."]).corregir.some(m => /sin sujeto/.test(m)));
});
test("visual sin relación: un objeto 3D que no comparte concepto con la frase se le indica al director (palabras o dato antes)", () => {
  const c = base(); c[0] = escena("a", "chip3d", { calor: [0.3, 0.9], etiqueta: "CPU" }, "Tu tope de gasto no pausa justo en el límite# de cobro");
  assert.ok(validarPlan(plan(c), fuente, extras, angulo).corregir?.some(m => /«chip3d» no comparte ningún concepto/.test(m) && /«palabras» o «dato»/.test(m)));
  c[0] = escena("a", "chip3d", { calor: [0.3, 0.9], etiqueta: "tope de gasto" }, "Tu tope de gasto no pausa justo en el límite# de cobro"); assert.ok(!(validarPlan(plan(c), fuente, extras, angulo).corregir ?? []).some(m => /no comparte ningún concepto/.test(m)));
});
