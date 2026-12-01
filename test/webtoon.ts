import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { planificarTira, verificarPlan, leerGuion, idSeguro, altoParaTramos, pedidosDeImagen, leerFichas, fichaDeBiblioteca, ajustarTexto, htmlTramo, htmlHojaContacto, ErrorTira, ANCHO_TIRA, ALTO_MAX_TRAMO, CANALETA, ANCHO_CHAR, PAD_GLOBO, MARGEN_TEXTO, type GuionTira } from "../src/runner/produccion/webtoon";
import { producirTira, resolverFichas, rutaDentro, type LecturaBiblioteca } from "../src/runner/produccion/webtoonTira";
import { validateSteps } from "../src/agent/contract";

const RAIZ = process.cwd();
// Capítulo de PRUEBA sintético (no es texto de la novela): solo ejercita medidas, globos y cortes.
const FICHAS = [
  { id: "ayla", nombre: "Ayla", rasgos: ["pelo negro corto", "cicatriz en la ceja izquierda", "capa gris"], paleta: ["#2b2d42", "#8d99ae"], semilla: 1234 },
  { id: "kern", nombre: "Kern", rasgos: ["armadura de cuero rojo", "barba blanca"], paleta: ["#7a1f1f"] },
];
const GUION: GuionTira = { episodio: "Prueba 1", titulo: "Capítulo de prueba", vinetas: [
  { descripcion: "wide shot of a ruined watchtower under black storm clouds", alto: 1.4, textos: [{ tipo: "narracion", texto: "La tormenta no había parado en tres días." }] },
  { descripcion: "Ayla climbs the broken stairs, rain on her cape", personajes: ["ayla"], textos: [{ tipo: "dialogo", quien: "Ayla", texto: "Falta poco para la cima." }], transicion: "corte" },
  { descripcion: "close-up of Kern's hand gripping a rusted sword", personajes: ["kern"], alto: 0.7, transicion: "impacto" },
  { descripcion: "Kern and Ayla face each other on the platform", personajes: ["ayla", "kern"], alto: 1.2, textos: [{ tipo: "dialogo", quien: "Kern", texto: "Llegas tarde." }, { tipo: "dialogo", quien: "Ayla", texto: "Llego cuando debo llegar." }], transicion: "pausa" },
  { descripcion: "lightning splits the sky behind the tower", alto: 3.5, textos: [{ tipo: "grito", quien: "Kern", texto: "¡Ahora!" }], transicion: "caida" },
  { descripcion: "Ayla draws a thin blade", personajes: ["ayla"], alto: 1, transicion: "corte" },
  { descripcion: "flashback: a burning village at dusk", alto: 1, textos: [{ tipo: "narracion", texto: "Antes de la tormenta, el pueblo aún tenía nombre." }], transicion: "flashback" },
  { descripcion: "Kern lowers his sword, rain running down his beard", personajes: ["kern"], alto: 1.1, textos: [{ tipo: "pensamiento", quien: "Kern", texto: "Quizá aún no sea tarde." }] },
  { descripcion: "both figures silhouetted against a lightning flash", personajes: ["ayla", "kern"], alto: 1.6, transicion: "pausa" },
] };
const plan = (g: unknown = GUION, o = {}) => planificarTira(g, o);

test("el plan es determinista: mismo guion = mismo plan, también si llega como JSON entre ```", () => {
  assert.equal(JSON.stringify(plan()), JSON.stringify(plan()));
  assert.equal(JSON.stringify(plan()), JSON.stringify(plan("```json\n" + JSON.stringify(GUION) + "\n```")));
});
test("la tira tiene al menos 8 viñetas, ancho fijo de 800 px y ningún tramo pasa de 1280 px; los tramos cubren todo sin huecos", () => {
  const p = plan();
  assert.ok(p.vinetas.length >= 8, `viñetas: ${p.vinetas.length}`); assert.equal(p.ancho, ANCHO_TIRA); assert.equal(ANCHO_TIRA, 800);
  assert.ok(p.tramos.length >= 2);
  let y = 0; for (const t of p.tramos) { assert.equal(t.y0, y); assert.ok(t.alto > 0 && t.alto <= ALTO_MAX_TRAMO, `tramo ${t.n} mide ${t.alto}`); y = t.y1; }
  assert.equal(y, p.alto); assert.deepEqual(verificarPlan(p), []);
  for (const v of p.vinetas) assert.ok(v.alto % 16 === 0 && v.alto >= 256, "alto múltiplo de 16 para el motor de imagen");
  const corto = plan(GUION, { altoMaxTramo: 1000 }); assert.ok(corto.tramos.every(t => t.alto <= 1000)); assert.deepEqual(verificarPlan(corto), []);
});
test("ninguna viñeta ni globo queda partido: solo se corta por dentro la viñeta más alta que el máximo, y en un punto sin texto", () => {
  for (const alto of [1280, 1000, 800]) {
    const p = plan(GUION, { altoMaxTramo: alto }), cortes = p.tramos.slice(0, -1).map(t => t.y1);
    for (const c of cortes) {
      for (const v of p.vinetas) {
        if (c > v.y && c < v.y + v.alto) assert.ok(v.alto > alto, `viñeta ${v.n} (${v.alto}) partida con máximo ${alto}`);
        for (const g of v.globos) assert.ok(!(c > g.y && c < g.y + g.alto), `corte ${c} parte un globo de la viñeta ${v.n}`);
      }
    }
  }
  const p = plan(), grande = p.vinetas.find(v => v.alto > ALTO_MAX_TRAMO)!;
  assert.ok(grande, "hay una viñeta más alta que el máximo"); assert.ok(p.tramos.some(t => t.cortaVineta === grande.n), "esa viñeta se corta por dentro");
  const abajo = plan({ vinetas: [{ descripcion: "a", alto: 3.5, zonaTexto: "abajo", textos: [{ texto: "Hola" }] }, { descripcion: "b" }] });
  assert.deepEqual(verificarPlan(abajo), []); assert.ok(abajo.tramos.length >= 2);
});
test("la canaleta varía con el ritmo: impacto < corte < flashback < pausa < caída, y la primera viñeta no lleva", () => {
  const p = plan(); assert.equal(p.vinetas[0].canaletaAntes, 0);
  assert.equal(p.vinetas[2].canaletaAntes, CANALETA.impacto); assert.equal(p.vinetas[3].canaletaAntes, CANALETA.pausa); assert.equal(p.vinetas[4].canaletaAntes, CANALETA.caida); assert.equal(p.vinetas[6].canaletaAntes, CANALETA.flashback);
  assert.ok(CANALETA.impacto < CANALETA.corte && CANALETA.corte < CANALETA.flashback && CANALETA.flashback < CANALETA.pausa && CANALETA.pausa < CANALETA.caida);
  for (let i = 1; i < p.vinetas.length; i++) assert.equal(p.vinetas[i].y, p.vinetas[i - 1].y + p.vinetas[i - 1].alto + p.vinetas[i].canaletaAntes);
});
test("globos: dentro de márgenes, en su banda de texto y fuera de la zona de rostros; el texto largo se ajusta a líneas y la viñeta crece si hace falta", () => {
  const largo = "Esta es una frase muy larga que nadie debería poner en un solo globo pero que el ajuste tiene que partir en varias líneas sin salirse del margen. ".repeat(2).trim();
  const p = plan({ vinetas: [{ descripcion: "x", alto: 0.5, textos: [{ tipo: "dialogo", quien: "A", texto: largo }, { tipo: "narracion", texto: "palabra" + "a".repeat(80) + " fin" }, { tipo: "dialogo", quien: "B", texto: "ok" }] }] });
  const v = p.vinetas[0]; assert.ok(v.alto > 0.5 * 520, "la viñeta creció para alojar el texto"); assert.ok(v.zonaTexto.alto <= v.alto * 0.45 + 1);
  assert.equal(v.globos.length, 3); assert.ok(v.globos[0].lineas.length > 3);
  for (const g of v.globos) {
    assert.ok(g.x >= MARGEN_TEXTO && g.x + g.ancho <= ANCHO_TIRA - MARGEN_TEXTO, "dentro del margen");
    assert.ok(g.y >= v.zonaTexto.y && g.y + g.alto <= v.zonaTexto.y + v.zonaTexto.alto, "dentro de la banda");
    assert.ok(g.y + g.alto <= v.zonaRostro.y || g.y >= v.zonaRostro.y + v.zonaRostro.alto, "sin tapar la zona de rostros");
    for (const l of g.lineas) assert.ok(l.length * g.fs * ANCHO_CHAR <= g.ancho - 2 * PAD_GLOBO, `línea «${l.slice(0, 20)}…» cabe`);
  }
  assert.ok(v.globos[0].x !== v.globos[2].x, "dos hablantes distintos van a lados distintos");
  assert.deepEqual(ajustarTexto("a b c", 1000, 28), ["a b c"]); assert.ok(ajustarTexto("x".repeat(100), 200, 28).every(l => l.length * 28 * ANCHO_CHAR <= 200));
  assert.throws(() => plan({ vinetas: [{ descripcion: "x", textos: [{ texto: "palabra ".repeat(900) }] }] }), (e: unknown) => e instanceof ErrorTira && /demasiado texto/.test(e.message));
});
test("la ficha de cada personaje presente entra en el prompt de TODAS sus viñetas, con su semilla estable entre episodios", () => {
  const fichas = leerFichas(JSON.stringify(FICHAS)), p = plan(), pedidos = pedidosDeImagen(p, fichas);
  assert.equal(pedidos.length, p.vinetas.length);
  for (const [i, ped] of pedidos.entries()) {
    assert.ok(ped.prompt.includes("no text") && ped.prompt.includes("no speech bubbles"));
    for (const id of p.vinetas[i].personajes) { const f = fichas.find(x => x.id === id)!; for (const r of f.rasgos) assert.ok(ped.prompt.includes(r), `viñeta ${ped.n}: falta «${r}» de ${id}`); assert.ok(ped.prompt.includes(f.nombre)); }
    assert.equal(ped.ancho, 800); assert.equal(ped.alto, p.vinetas[i].alto);
  }
  assert.equal(pedidos[1].semilla, (1234 + 2 * 7919) % 2147483647);
  const otroEpisodio = pedidosDeImagen(plan({ vinetas: [{ descripcion: "otra", personajes: ["ayla"] }] }), fichas); assert.equal(otroEpisodio[0].semilla, (1234 + 7919) % 2147483647);
  assert.equal(leerFichas(FICHAS)[1].semilla, leerFichas(FICHAS)[1].semilla, "sin semilla explícita sale del id");
  assert.throws(() => pedidosDeImagen(plan({ vinetas: [{ descripcion: "x", personajes: ["fantasma"] }] }), fichas), /no hay ficha de ese personaje/);
  assert.throws(() => leerFichas([{ nombre: "Sin rasgos" }]), /sin ellos el personaje cambia de cara/);
  const b = fichaDeBiblioteca({ id: "mira", nombre: "Mira", diseno: "arquera joven", ancla: ["trenza larga", "ojo verde"], color: "#228833" });
  assert.deepEqual(b.rasgos, ["trenza larga", "ojo verde"]); assert.deepEqual(b.paleta, ["#228833"]);
});
test("un episodio vacío o roto da error con el motivo, no una tira vacía", () => {
  const motivo = (g: unknown, re: RegExp) => assert.throws(() => planificarTira(g), (e: unknown) => e instanceof ErrorTira && re.test(e.message), String(re));
  motivo({ vinetas: [] }, /no trae viñetas/); motivo([], /no trae viñetas/); motivo("", /no trae viñetas/); motivo("hola esto no es json", /no es JSON válido/); motivo(undefined, /no trae viñetas/);
  motivo({ vinetas: [{ descripcion: "  " }] }, /viñeta 1 no tiene descripción/); motivo({ vinetas: [{ descripcion: "ok" }, { textos: ["x"] }] }, /viñeta 2 no tiene descripción/);
  assert.throws(() => planificarTira(GUION, { altoMaxTramo: 100 }), /entre 640 y 4096/);
});
test("composición: cada tramo trae solo lo que lo toca, ningún globo cae fuera de su tramo y el texto sale escapado", () => {
  const p = plan({ vinetas: [...GUION.vinetas, { descripcion: "<script>alert(1)</script>", textos: [{ texto: "<b>hola</b> & chao" }] }] });
  for (const t of p.tramos) {
    const h = htmlTramo(p, t); assert.ok(!h.includes("<script") && !h.includes("<b>hola"));
    for (const m of h.matchAll(/class="g [a-z]+" style="left:(\d+)px;top:(-?\d+)px;width:(\d+)px;height:(\d+)px/g)) { const [x, top, w, alto] = m.slice(1).map(Number); assert.ok(x >= MARGEN_TEXTO && x + w <= ANCHO_TIRA - MARGEN_TEXTO && top >= 0 && top + alto <= t.alto, `globo fuera del tramo ${t.n}`); }
  }
  assert.ok(htmlTramo(p, p.tramos.at(-1)!).includes("&lt;b&gt;hola&lt;/b&gt; &amp; chao"));
  const hoja = htmlHojaContacto(p); assert.ok(hoja.includes("guia-t") && hoja.includes("guia-r")); assert.ok(hoja.includes(`${p.vinetas.length} viñetas · ${p.tramos.length} tramos`));
});
test("producirTira: una imagen por viñeta, un PNG por tramo, hoja de contacto, plan y lista lista para el carrusel (con dobles, sin modelos)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tira-")), PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
  const generadas: string[] = [], dibujadas: Array<{ ancho: number; alto: number; archivo: string; html: string }> = [];
  const r = await producirTira({ guion: GUION, fichas: FICHAS, carpeta: dir, prefijo: "ep1" }, {
    generar: async (p, archivo) => { generadas.push(p.prompt); fs.writeFileSync(archivo, PNG); return { archivo }; },
    rasterizar: async (html, ancho, alto, archivo) => { dibujadas.push({ ancho, alto, archivo, html }); fs.writeFileSync(archivo, PNG); },
  });
  assert.equal(generadas.length, GUION.vinetas.length); assert.ok(generadas[1].includes("cicatriz en la ceja izquierda"));
  assert.equal(r.tramos.length + 1, dibujadas.length); assert.ok(r.tramos.every(t => t.ancho === 800 && t.alto <= 1280 && fs.existsSync(t.archivo)));
  assert.equal(r.lista.split("\n").length, r.tramos.length); assert.ok(fs.existsSync(r.hoja) && fs.existsSync(r.plan)); assert.ok(r.vinetas >= 8);
  assert.ok(dibujadas[0].html.includes("data:image/png;base64,"), "las imágenes entran como data URI (el navegador no abre archivos sueltos)");
  assert.deepEqual(JSON.parse(fs.readFileSync(r.plan, "utf8")).plan.tramos.map((t: { alto: number }) => t.alto), r.tramos.map(t => t.alto));
  await assert.rejects(() => producirTira({ guion: { vinetas: [] }, carpeta: dir }, { generar: async () => { throw new Error("no debía generar"); }, rasterizar: async () => { throw new Error("no"); } }), /no trae viñetas/);
  fs.rmSync(dir, { recursive: true, force: true });
});
test("plantilla mi-historia-webtoon: manual (sin horario), capítulo como entrada, y nada se publica sin aprobación", () => {
  const t = JSON.parse(fs.readFileSync(path.join(RAIZ, "templates", "mi-historia-webtoon.flow.json"), "utf8")) as { id: string; vars: Record<string, { default?: string }>; steps: Array<Record<string, unknown>> };
  assert.equal(t.id, "mi-historia-webtoon"); assert.equal(t.steps[0].trigger, "manual"); assert.ok(!t.steps.some(s => s.cron || s.trigger === "cron"));
  assert.equal(t.vars.CAPITULO.default, "", "el texto lo pone el autor: la plantilla no trae trama");
  const ids = new Set(t.steps.map(s => s.id)); assert.equal(ids.size, t.steps.length);
  for (const s of t.steps) for (const k of ["then", "else", "next"]) if (typeof s[k] === "string") assert.ok(ids.has(s[k] as string), `${s.id}.${k} apunta a un paso que no existe`);
  const i = t.steps.findIndex(s => s.kind === "webtoon" && s.op === "tira"), a = t.steps.findIndex(s => s.op === "approve"), pub = t.steps.findIndex(s => s.op === "instagram.publicar");
  assert.ok(i >= 0 && i < a && a < pub, "guion → imágenes → aprobación → publicación"); assert.ok(!t.steps.some(s => s.kind === "localimage"), "ya no sobrecarga «Imagen local»");
  assert.equal(t.vars.FICHAS.default, "biblioteca:mi-historia"); assert.equal(t.steps[i].maxTramos, "{{vars.MAX_TRAMOS}}"); assert.equal(t.vars.MAX_TRAMOS.default, "10");
  assert.ok(String(t.steps[a].message).includes("{{steps.tira.aviso}}"), "la aprobación muestra los avisos de la tira");
  assert.ok(t.steps.findIndex(s => s.kind === "webtoon" && s.op === "fichas") < t.steps.findIndex(s => s.kind === "llm"), "las fichas se resuelven antes de gastar el guion");
  assert.equal(validateSteps(t.steps), null, "el contrato acepta la plantilla");
  assert.match(String(validateSteps([{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "w", kind: "webtoon", title: "w", op: "tira", guion: "x" }])), /falta la carpeta/); assert.match(String(validateSteps([{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "w", kind: "webtoon", title: "w", op: "otra" }])), /operación de tira desconocida/); assert.equal(t.steps[pub].revisionObligatoria, true); assert.equal(t.steps[a].then, t.steps[pub].id);
  assert.equal(t.steps[pub].tipo, "carrusel"); assert.equal(t.steps[pub].archivos, "{{steps.tira.lista}}");
  const sch = JSON.parse(fs.readFileSync(path.join(RAIZ, "schemas", "flow.schema.json"), "utf8")) as { definitions: { step: { oneOf: Array<{ properties: Record<string, { const?: string }> }> } } };
  const porKind = (k: string) => sch.definitions.step.oneOf.find(o => o.properties.kind?.const === k)!;
  assert.ok(porKind("webtoon") && porKind("webtoon").properties.maxTramos, "el esquema conoce la tarjeta"); assert.equal(porKind("localimage").properties.tiraWebtoon, undefined, "y «Imagen local» no lleva el campo viejo");
  const cat = fs.readFileSync(path.join(RAIZ, "src", "catalog.ts"), "utf8"); assert.ok(/kind: "webtoon", op: "tira", opKey: "op"/.test(cat) && !cat.includes("tiraWebtoon"));
});
test("seguridad CWE-22: el id de viñeta del modelo no escribe fuera de la carpeta de la tira", async () => {
  assert.equal(idSeguro("../../../victima", 1), "victima"); assert.equal(idSeguro("..", 3), "v03"); assert.equal(idSeguro("a/b\\c:d", 1), "a-b-c-d"); assert.equal(idSeguro("", 2), "v02");
  const g = leerGuion({ vinetas: [{ id: "../../../victima", descripcion: "x" }, { id: "..\\..\\otra", descripcion: "y" }, { id: "..", descripcion: "z" }, { id: "victima", descripcion: "w" }] });
  assert.deepEqual(g.vinetas.map(v => v.id), ["victima", "otra", "v03", "victima-2"], "saneados y sin repetirse");
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "tira-cwe-")), dir = path.join(base, "tira"), PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"), escritos: string[] = [];
  const r = await producirTira({ guion: { vinetas: [{ id: "../../../victima", descripcion: "a" }, { id: "../../fuera", descripcion: "b" }] }, carpeta: dir }, {
    generar: async (_p, archivo) => { escritos.push(archivo); fs.writeFileSync(archivo, PNG); return { archivo }; }, rasterizar: async (_h, _w, _a, archivo) => { escritos.push(archivo); fs.writeFileSync(archivo, PNG); } });
  assert.ok(escritos.length > 3 && escritos.every(f => path.resolve(f).startsWith(path.resolve(dir) + path.sep)), "todo quedó dentro de la carpeta de la tira");
  assert.deepEqual(fs.readdirSync(base), ["tira"], "nada apareció junto a la carpeta"); assert.ok(r.archivos.every(f => f.startsWith(path.resolve(dir))));
  assert.throws(() => rutaDentro(dir, "vinetas", "../../victima.png"), /sale de la carpeta/); assert.throws(() => rutaDentro(dir, "..", "x"), /sale de la carpeta/); assert.equal(rutaDentro(dir, "a", "b.png"), path.join(path.resolve(dir), "a", "b.png"));
  const p = plan(), h = htmlTramo(p, p.tramos[0]); assert.ok(!h.includes("file:"), "la CSP ya no abre archivos locales: solo data URIs"); assert.ok(htmlHojaContacto(p).includes("img-src data:;"));
  fs.rmSync(base, { recursive: true, force: true });
});
test("fichas «biblioteca:<serie>»: carga el reparto con fichaDeBiblioteca; sin serie, error que dice cómo crearla; el JSON sigue valiendo", () => {
  const pers = (id: string, nombre: string, tipo: "personaje" | "objeto" = "personaje") => ({ id, nombre, tipo, diseno: `diseño de ${nombre}`, ancla: [`rasgo de ${nombre}`], color: "#112233" });
  const bib: LecturaBiblioteca = { leer: ((t: string, id: string) => t === "series" && id === "mi-historia" ? { id, reparto: ["ayla", "espada", "ghost"] } : t === "personajes" ? ({ ayla: pers("ayla", "Ayla"), espada: pers("espada", "Espada", "objeto") } as Record<string, unknown>)[id] : undefined) as never };
  const f = resolverFichas("biblioteca:mi-historia", bib);
  assert.deepEqual(f.map(x => x.id), ["ayla"], "solo personajes (no objetos) y solo los que existen"); assert.deepEqual(f[0].rasgos, ["rasgo de Ayla"]); assert.equal(f[0].descripcion, "diseño de Ayla"); assert.deepEqual(f[0].paleta, ["#112233"]);
  assert.throws(() => resolverFichas("biblioteca:otra", bib), (e: unknown) => e instanceof ErrorTira && /serie «otra» no existe/.test(e.message) && /Producción de video/.test(e.message) && /FICHAS/.test(e.message));
  assert.throws(() => resolverFichas("biblioteca:x", undefined), /biblioteca de producción no está disponible/);
  assert.deepEqual(resolverFichas(JSON.stringify(FICHAS), bib).map(x => x.id), ["ayla", "kern"], "el JSON en variable sigue valiendo");
  assert.deepEqual(resolverFichas("", bib), []);
  const sinReparto: LecturaBiblioteca = { leer: ((t: string) => t === "series" ? { id: "s", reparto: [] } : undefined) as never }; assert.throws(() => resolverFichas("biblioteca:s", sinReparto), /no tiene personajes/);
});
test("más de 10 tramos: se detiene ANTES de dibujar con el motivo y el ALTO_TRAMO que sí cabe; el aviso llega al mensaje de aprobación", async () => {
  const largo = { vinetas: Array.from({ length: 12 }, (_, i) => ({ descripcion: `viñeta ${i + 1}`, alto: 1.5 })) };
  const p = plan(largo); assert.ok(p.tramos.length > 10, `tramos: ${p.tramos.length}`);
  const sug = altoParaTramos(p, 10)!; assert.ok(sug > 1280 && sug <= 4096); assert.ok(plan(largo, { altoMaxTramo: sug }).tramos.length <= 10, "con el alto sugerido sí cabe");
  let llamadas = 0; const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tira-max-"));
  await assert.rejects(() => producirTira({ guion: largo, carpeta: dir, maxTramos: 10 }, { generar: async () => { llamadas++; throw new Error("no debía generar"); }, rasterizar: async () => { llamadas++; } }),
    (e: unknown) => e instanceof ErrorTira && new RegExp(`${p.tramos.length} tramos`).test(e.message) && /ALTO_TRAMO\) a \d+ px/.test(e.message) && /No se dibujó nada/.test(e.message));
  assert.equal(llamadas, 0, "ni una imagen ni un tramo: no se gastó GPU"); assert.deepEqual(fs.readdirSync(dir), []);
  const ok = await producirTira({ guion: largo, carpeta: dir, maxTramos: 10, altoMaxTramo: sug }, { generar: async (_p, a) => { fs.writeFileSync(a, "x"); return { archivo: a }; }, rasterizar: async (_h, _w, _a, a) => { fs.writeFileSync(a, "x"); } });
  assert.ok(ok.archivos.length <= 10); assert.equal(ok.aviso, "");
  const sinTope = await producirTira({ guion: largo, carpeta: dir, prefijo: "libre" }, { generar: async (_p, a) => { fs.writeFileSync(a, "x"); return { archivo: a }; }, rasterizar: async (_h, _w, _a, a) => { fs.writeFileSync(a, "x"); } });
  assert.ok(sinTope.tramos.length > 10); assert.match(sinTope.aviso, /admite 10/); assert.deepEqual(sinTope.avisos, [sinTope.aviso]);
  fs.rmSync(dir, { recursive: true, force: true });
});
