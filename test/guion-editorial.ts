import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { catalogo, validarGuion, lineasDeVoz, compilarGuion } from "../src/runner/guion";
import { direccionSegura, historiaSegura, dirigir, validarPlan, promptSistemaDirector, promptSistemaGuionista } from "../src/runner/director";
import { materialNarrativo, rotuloEntero, golpesNarrativos, normalizarAfirmacionesVisuales } from "../src/runner/guionEditorial";
import { parseSkill } from "../src/agent/skills";
import { armarMetricas } from "../src/runner/hoja";
import * as vm from "node:vm";
import { skillsParaPaso, skillsDeDirector } from "../src/agent/contextoCapacidades";

const cat = catalogo(path.resolve("media/video"));
const datos = "Título: Una noticia con un titular mucho más largo que el espacio disponible para un rótulo de pantalla\nResumen: El modelo permite resolver tareas de programación sin cambiar de aplicación. La empresa anuncia una respuesta más rápida, pero falta contrastar ese resultado. Esta es una cola que acaba a mitad de\nFuente: ejemplo.test\nEnlace: https://ejemplo.test/noticia";
const entrada = { datos, duracion: 40, aspecto: "16:9", semilla: 48254 };

test("el respaldo conserva cada frase completa del resumen y excluye metadatos y la cola rota de Homura", () => {
  const p = direccionSegura(entrada, cat), voces = lineasDeVoz(p.guion);
  assert.equal(voces[0], "El modelo permite resolver tareas de programación sin cambiar de aplicación.");
  assert.equal(voces[1], "La empresa anuncia una respuesta más rápida, pero falta contrastar ese resultado.");
  assert.ok(voces.every(s => !/…|\.\.\.|Título:|Resumen:|Fuente:|https?:|mitad de/.test(s)));
  assert.ok(!/…/.test(JSON.stringify(p.guion)));
  assert.ok(p.guion.escenas.every(e => e.camara && e.transicion && e.golpes?.length));
  assert.ok(compilarGuion(p.guion, { cat }).escenas.every(e => e.dur >= (e.vozSeg ?? 0)));
});

test("selecciona menos ideas enteras según duración sin fabricar ni cortar la siguiente", () => {
  const frases = Array.from({ length: 6 }, (_, i) => `El dato ${i + 1} explica una consecuencia concreta para quien usa esta herramienta a diario.`);
  const p = direccionSegura({ datos: frases.join(" "), duracion: 15 }, cat);
  const v = lineasDeVoz(p.guion).slice(0, -1);
  assert.ok(v.length < frases.length && v.length > 0);
  assert.ok(v.every(s => frases.includes(s)));
});

test("texto estructurado y decimales conservan sentido; rótulos largos usan una alternativa completa", () => {
  assert.deepEqual(materialNarrativo({ titulo: "Una prueba", resumen: "El valor es 2.4 segundos. La segunda idea está completa. La tercera quedó" }).frases,
    ["El valor es 2.4 segundos.", "La segunda idea está completa."]);
  assert.equal(rotuloEntero("Una palabraextraordinariamentelarga que no cabe", 10, "El dato"), "El dato");
  const cola = "El modelo permite resolver tareas, pero la actualización aún no";
  assert.deepEqual(materialNarrativo({ resumen: cola }).frases, []);
  assert.ok(lineasDeVoz(direccionSegura({ datos: { resumen: cola } }, cat).guion).every(s => !s.includes(cola)));
});

test("una voz larga válida no se reduce a los antiguos 46 caracteres", () => {
  const p = direccionSegura(entrada, cat), voz = "Esta frase explica con claridad el cambio completo y conserva la consecuencia que necesita entender quien mira el video.";
  p.guion.escenas[0].voz = voz;
  const r = validarGuion(p.guion, cat);
  assert.equal(r.ok, true, r.errores.join(" "));
  assert.equal(r.guion?.escenas[0].voz, voz);
  p.guion.escenas[0].voz = "Una idea completa. ".repeat(40);
  const largo = validarGuion(p.guion, cat);
  assert.equal(largo.ok, false);
  assert.ok(largo.errores.some(s => /no se recorta/.test(s)));
});

test("comparador barrido:true usa el movimiento automático en vez de invalidar el plan; otros números siguen siendo números", () => {
  const p = direccionSegura(entrada, cat);
  p.guion.escenas.splice(1, 0, { formato: "comparador", datos: { antes: { texto: "Estado anterior" }, despues: { texto: "Estado nuevo" }, barrido: true }, dur: 7 });
  const r = validarPlan(p, { cat });
  assert.equal(r.ok, true, r.errores.join(" "));
  assert.equal(r.plan?.guion.escenas[1].datos.barrido, undefined);
  assert.ok(r.avisos.some(s => /barrido.*automática/.test(s)));
  p.guion.escenas[1].datos.barrido = 3.5;
  assert.equal(validarPlan(p, { cat }).plan?.guion.escenas[1].datos.barrido, 3.5);
  p.guion.escenas[1].datos.barrido = false;
  assert.equal(validarPlan(p, { cat }).ok, false);
});

test("el Director pide reescribir texto que el catálogo recortaría, sin aprobar una frase mutilada", async () => {
  const p = direccionSegura(entrada, cat);
  const malo = structuredClone(p); malo.guion.escenas[0].datos.frase = "una palabra ".repeat(20);
  const r = validarPlan(malo, { cat });
  assert.equal(r.ok, false);
  assert.ok(r.errores.some(s => /Reescribe.*sentido completo/.test(s)));
  let llamadas = 0;
  const salida = await dirigir(entrada, async (_s, prompt) => {
    llamadas++;
    if (llamadas === 2) assert.match(prompt, /Reescribe.*sentido completo/);
    return JSON.stringify(llamadas === 1 ? malo : p);
  }, { cat, reintentos: 1 });
  assert.equal(llamadas, 2);
  assert.equal(salida.segura, false);
  assert.equal(salida.guion.escenas[0].voz, p.guion.escenas[0].voz);
});

test("si falla la IA, la ruta real del Director entrega un respaldo sin elipsis", async () => {
  const r = await dirigir(entrada, async () => { throw new Error("proveedor sin conexión"); }, { cat, reintentos: 0 });
  assert.equal(r.segura, true);
  assert.equal(r.llamadas, 1);
  assert.equal(lineasDeVoz(r.guion)[0], materialNarrativo(datos).frases[0]);
});

test("el diálogo del respaldo de historias tampoco se corta a 140 caracteres ni el validador a 300", () => {
  const frase = "El personaje explica el motivo de su decisión con una oración completa que supera los antiguos ciento cuarenta caracteres y termina con una consecuencia comprensible para el público.";
  const p = historiaSegura({ premisa: frase + " La otra persona escucha y pregunta por qué." }, cat);
  assert.equal(lineasDeVoz(p.guion)[0], frase);
  const acciones = p.guion.escenas[0].datos.acciones as Array<Record<string, unknown>>;
  acciones.find(a => a.dice)!.dice = "Un diálogo completo. ".repeat(20);
  const r = validarGuion(p.guion, cat);
  assert.equal(r.ok, false);
  assert.ok(r.errores.some(s => /diálogo.*no se recorta/.test(s)));
});

test("el Director carga las dos skills de su etapa aunque el artículo active otras, dentro del presupuesto", () => {
  const cargar = (id: string) => parseSkill(id, fs.readFileSync(path.resolve("skills", id + ".md"), "utf8"), "pradera");
  const skills = [cargar("direccion-guion"), cargar("direccion-de-video"), parseSkill("noticias", "---\nname: Noticias\ntriggers: noticia, tecnología, modelo\n---\nLee noticias", "pradera")];
  const elegidas = skillsParaPaso(skills, "noticia de tecnología y nuevo modelo", "", 12000, skillsDeDirector("video"));
  assert.deepEqual(elegidas.map(s => s.id), ["direccion-guion", "direccion-de-video"]);
  assert.ok(elegidas[0].body.includes("gancho concreto"));
  assert.ok(elegidas.reduce((n, s) => n + s.body.length, 0) <= 12000);
  for (const prompt of [promptSistemaDirector(cat), promptSistemaGuionista(cat)]) {
    assert.match(prompt, /gancho → explicación → ejemplo visible/);
    assert.match(prompt, /frase natural y COMPLETA/);
    assert.doesNotMatch(prompt, /Cada «voz» de unas 7 palabras/);
  }
});

test("el Guionista conserva sus skills de personajes y animación sin cargar herramientas de la noticia", () => {
  const skills = skillsDeDirector("historia").map(id => parseSkill(id, fs.readFileSync(path.resolve("skills", id + ".md"), "utf8"), "pradera"));
  const seleccion = skillsParaPaso(skills, "nuevo modelo de tecnología", "", 12000, skillsDeDirector("historia"));
  assert.deepEqual(seleccion.map(s => s.id), ["direccion-guion", "historias", "continuidad-de-personajes", "animacion-de-personajes"]);
  assert.ok(seleccion.every(s => s.body.length > 200), JSON.stringify(seleccion.map(s => [s.id, s.body.length, s.body.slice(0, 70)])));
});

test("no convierte unidades incomparables del plan de Homura en cifras de barras inventadas", () => {
  const e: Array<Record<string, unknown>> = [{ formato: "tabla-barras", datos: { titulo: "Lo que promete", filas: [{ etiqueta: "Velocidad", valor: "3×" }, { etiqueta: "Coste por tarea", valor: "Menor" }, { etiqueta: "Contexto", valor: "1 millón" }], destacar: "Velocidad" }, voz: "La empresa presenta estas promesas, que debemos contrastar." }];
  assert.equal(normalizarAfirmacionesVisuales(e).length, 1);
  assert.equal(e[0].formato, "lamina");
  const zonas = (e[0].datos as { zonas: Array<{ texto: string }> }).zonas;
  assert.deepEqual(zonas.map(z => z.texto), ["3×", "Menor", "1 millón"]);
  assert.equal(e[0].voz, "La empresa presenta estas promesas, que debemos contrastar.");
});

test("golpes visuales cubren toda la frase sin huecos ni acelerar o cortar su texto", () => {
  const golpes = golpesNarrativos(11.2);
  assert.equal(golpes[0].de, 0);
  assert.equal(golpes.at(-1)!.a, 11.2);
  assert.ok(golpes.every((g, i) => g.a > g.de && g.a - g.de <= 3.4 && (!i || golpes[i - 1].a === g.de)));
});

test("la muestra editorial tiene narración continua, comparación atribuida y una imagen con ejemplo en movimiento", () => {
  const muestra = JSON.parse(fs.readFileSync("examples/guion-editorial/noticia-clara.json", "utf8"));
  const v = validarGuion(muestra.guion, cat);
  assert.equal(v.ok, true, v.errores.join(" "));
  assert.ok(!v.avisos.some(s => /se recortó/.test(s)), v.avisos.join(" "));
  const voces = lineasDeVoz(v.guion!);
  const relato = voces.join(" ");
  assert.match(relato, /Laboratorio Ficticio/);
  assert.match(relato, /contexto|tokens/);
  assert.match(relato, /calidad|correct|pruebas/);
  assert.doesNotMatch(relato, /Xataka|https?:|la fuente/);
  assert.ok(voces.every(s => !/…|\.\.\./.test(s)));
  assert.ok(v.guion!.escenas.some(e => e.formato === "dividida"));
  assert.ok(v.guion!.escenas.every(e => !e.camara), "los rótulos conservan su encuadre; se anima el contenido");
  const metricas = armarMetricas(v.guion!, { quieto: { pct: 0, pares: 1, intervalo: .2, cambioMedio: 1 }, escenas: [] }, { cat });
  assert.equal(metricas.presencia.imagen, 1, "la imagen dentro de la pantalla dividida también cuenta");
});

test("la hoja no marca golpes ok si alguien le entrega tiempos sin normalizar", () => {
  const p = direccionSegura(entrada, cat);
  p.guion.escenas[0].golpes = [{ de: 0, a: 3, que: "idea" }] as never;
  assert.throws(() => armarMetricas(p.guion, {} as never, { cat }), /sin duración válida/);
});

test("el comparador mide el texto del panel visible y excluye el tapado por el barrido", () => {
  const PV: any = { formatos: {}, fmt: { EV: () => ({ l: [], add() {} }) }, anim: {}, ease: {}, clamp: (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp: (a: number, b: number, t: number) => a + (b - a) * t };
  vm.runInNewContext(fs.readFileSync("media/video/pradera-composicion.js", "utf8"), { PraderaVideo: PV });
  let marcas: Array<{ texto: string; visible: boolean }> = [];
  const g = new Proxy({}, { get: () => () => {}, set: () => true });
  const S = { color: (x: string) => x, flujo: () => ({ words: [], h: 0, size: 20 }), medir: () => 80, caja() {}, txt(_g: unknown, texto: string, o: any) {
    marcas.push({ texto, visible: o.crit(o.x, o.y - o.size, 80, o.size) });
  } };
  for (const sentido of ["izq-der", "der-izq", "arriba-abajo"]) {
    const f = PV.formatos.comparador(g, { antes: { etiqueta: "antes" }, despues: { etiqueta: "después" }, barrido: 3.5, sentido }, S, { W: 1280, H: 720, seguro: { x: 70, y: 60, w: 1140, h: 540 } }, 7, { img() {} });
    marcas = []; f.draw(g, 0);
    assert.equal(marcas.find(m => m.texto === "ANTES")!.visible, true, sentido);
    assert.equal(marcas.find(m => m.texto === "DESPUÉS")!.visible, false, sentido);
    marcas = []; f.draw(g, 6);
    assert.equal(marcas.find(m => m.texto === "ANTES")!.visible, false, sentido);
    assert.equal(marcas.find(m => m.texto === "DESPUÉS")!.visible, true, sentido);
  }
});

test("el dibujante real respeta la función de visibilidad sin dejar de pintar el texto", () => {
  const PV: any = { clamp: (n: number) => n, hash2: () => 0 };
  vm.runInNewContext(fs.readFileSync("media/video/pradera-estilos.js", "utf8"), { PraderaVideo: PV });
  const S = PV.estilo({ id: "editorial" }); PV.recording = true;
  let dibujados = 0;
  const g: any = { globalAlpha: 1, measureText: () => ({ width: 80, actualBoundingBoxAscent: 20, actualBoundingBoxDescent: 4 }), fillText() { dibujados++; }, getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) };
  S.txt(g, "ANTES", { x: 20, y: 50, size: 24, crit: () => false });
  assert.equal(dibujados, 1); assert.equal(PV.rects.length, 0);
  S.txt(g, "DESPUÉS", { x: 20, y: 50, size: 24, crit: (x: number, y: number, w: number, h: number) => x === 20 && y === 30 && w === 80 && h === 24 });
  assert.equal(dibujados, 2); assert.equal(PV.rects.length, 1); assert.equal(PV.rects[0].t, "DESPUÉS");
});

test("la lámina atenúa los paneles de contexto sin volver ilegibles sus palabras", () => {
  const PV: any = { formatos: {}, fmt: { EV: () => ({ l: [], add() {} }) }, anim: {}, ease: {}, rrect() {}, mix: (a: unknown) => a,
    clamp: (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp: (a: number, b: number, t: number) => a + (b - a) * t };
  vm.runInNewContext(fs.readFileSync("media/video/pradera-composicion.js", "utf8"), { PraderaVideo: PV });
  const stack: number[] = [], props: any = { globalAlpha: 1 };
  const g: any = new Proxy(props, { get(o, k) {
    if (k === "save") return () => stack.push(o.globalAlpha);
    if (k === "restore") return () => { o.globalAlpha = stack.pop()!; };
    return k in o ? o[k] : () => {};
  } });
  const textos: number[] = [], paneles: number[] = [];
  const S: any = { c: { tarjeta: "#18212c" }, color: () => "#ffffff", contraste: () => 8, caja() { paneles.push(g.globalAlpha); },
    flujo: (_g: unknown, str: string) => ({ words: [{ t: str, x: 0, y: 20, w: 90 }], h: 20, size: 20 }), txt() { textos.push(g.globalAlpha); } };
  const f = PV.formatos.lamina(g, { zonas: [{ titulo: "Capacidad", texto: "Un millón" }, { titulo: "Límite", texto: "No mide calidad" }] }, S,
    { W: 1280, H: 720, seguro: { x: 70, y: 60, w: 1140, h: 540 } }, 10, { golpes: [] });
  for (const t of [3.2, 6.5]) f.draw(g, t);
  assert.ok(paneles.some(a => a < .8), "se conserva el foco visual entre paneles");
  assert.ok(textos.length >= 8 && textos.every(a => a >= .99), "las palabras conservan su opacidad al cambiar de foco");
  assert.equal(g.globalAlpha, 1, "se restaura el estado del canvas");
});

test("el contraste de una etiqueta en movimiento se mide sobre su propio cuadro y conserva los fallos reales", () => {
  function analizar(bajo: boolean) {
    let instante = 0;
    const pixeles = (legible: boolean) => new Uint8ClampedArray(Array.from({ length: 64 }, (_, i) => i % 4 === 3 ? 255 : legible ? (Math.floor(i / 16) % 2 ? 255 : 0) : 100));
    const canvas: any = { width: 200, height: 100, getContext: () => ({ getImageData: (x: number) => ({ data: pixeles(!bajo && x === Math.floor(instante * 10)) }) }) };
    const PV: any = {}, G = { total: () => 10, escenas: () => [{ ini: 0, dur: 10 }], layout: () => ({ W: 200, H: 100, seguro: { x: 0, y: 0, w: 200, h: 100 } }),
      frame(t: number) { instante = t; }, muestra(t: number) { instante = t; return [{ x: t * 10, y: 20, w: 20, h: 20, a: 1, t: "Etiqueta" }]; } };
    const document = { createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: () => ({ data: pixeles(true) }) }) }) };
    vm.runInNewContext(fs.readFileSync("media/video/pradera-analisis.js", "utf8"), { PraderaVideo: PV, __praderaGuion: G, document });
    return PV.analisis.analizar(canvas, { muestras: 4 }).escenas[0].texto.bajoContraste as string[];
  }
  assert.deepEqual(Array.from(analizar(false)), []);
  assert.match(analizar(true).join(" "), /Etiqueta.*1.0:1/);
});

test("la hoja usa la duración de la voz real y no vuelve a estimarla por palabras", () => {
  const valido = validarGuion({ estilo: "editorial", aspecto: "16:9", escenas: [{ formato: "gancho", datos: { frase: "Una idea" }, voz: "Una idea completa.", dur: 3 }] }, cat);
  assert.equal(valido.ok, true, valido.errores.join(" "));
  const g = valido.guion!;
  const pagina: any = { quieto: { pct: 0, pares: 1, intervalo: .2, cambioMedio: 1 }, escenas: [] };
  const corta = armarMetricas(g, pagina, { cat });
  const real = armarMetricas(g, pagina, { cat, vozSeg: [9] });
  assert.ok(corta.duracion < 9);
  assert.ok(real.duracion >= 9, "la hoja conserva la narración completa al calcular segundos y peso");
});

test("la revisión de historia mide variedad de encuadres, sin exigir tres formatos ajenos a su relato", () => {
  const p = historiaSegura({ premisa: "Ana propone revisar el resultado. Beto se acerca para mirar el detalle." }, cat);
  const m = armarMetricas(p.guion, { quieto: { pct: 0, pares: 1, intervalo: .2, cambioMedio: 1 }, escenas: [] }, { cat });
  assert.equal(m.formatos.distintos, 1);
  assert.equal(m.reglas.find(r => r.id === "formatos")?.ok, true);
  assert.match(m.reglas.find(r => r.id === "formatos")!.detalle, /encuadres distintos en la historia/);
});
