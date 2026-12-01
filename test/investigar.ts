/**
 * Tarjeta «Investigar a fondo» (web · investigar): clasificación, orden, dedupe, arXiv abs→pdf, topes, fuentes caídas y consultas. Sin red (fetch simulado).
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { investigar, clasificar, normalizarUrl, arxivPdf, empresasNombradas, dominiosProbables, resolverGoogleNews, type LectorHtml } from "../src/runner/investigar";
import { CARDS } from "../src/catalog";
import { implicitWriteOf } from "../src/runner/engine";
import type { Step } from "../src/types";

const ART = "https://noticias.cl/minicerebros";
const pagina = (cuerpo: string, titulo = "Minicerebros conectados") => `<html><head><title>${titulo}</title></head><body><nav><a href="/etiqueta/ciencia">Ciencia</a></nav><article><h1>${titulo}</h1><p>${"Neuronas conectadas en red. ".repeat(20)}</p>${cuerpo}</article></body></html>`;
const html = (t: string) => ({ body: t, type: "text/html" });
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2, 3]);
type Resp = { body: string | Uint8Array; type?: string; status?: number } | Error;
function simulado(mapa: Record<string, Resp>, vistos: string[] = []) {
  const f = (async (u: string) => {
    vistos.push(u);
    const k = Object.keys(mapa).find(x => u === x || u.startsWith(x));
    const r = k ? mapa[k] : { body: "", status: 404 };
    if (r instanceof Error) throw r;
    return new Response(r.body as BodyInit, { status: r.status ?? 200, headers: { "content-type": r.type ?? "text/html" } });
  }) as unknown as typeof fetch;
  return f;
}
const GN = "https://news.google.com/rss/search?";
const AX = "http://export.arxiv.org/api/query?";
const rss = (items: Array<[string, string]>) => `<rss><channel>${items.map(([t, l]) => `<item><title>${t}</title><link>${l}</link></item>`).join("")}</channel></rss>`;
const atom = (ids: string[]) => `<feed>${ids.map(i => `<entry><id>${i}</id><title>Paper ${i}</title></entry>`).join("")}</feed>`;
const pdfTexto = async () => "Texto extraído del PDF del paper con suficiente largo para ser legible.";
const larga = (t: string) => pagina(`<p>${t} ${"contenido relevante ".repeat(15)}</p>`, "Fuente " + t);

test("clasifica: paper, primaria, enlace y descarta redes, mismo sitio y anuncios", () => {
  const ctx = { titulo: "Anthropic publica un estudio", dominioArticulo: "noticias.cl" };
  const c = (href: string, texto = "") => clasificar({ href, texto }, ctx);
  assert.equal(c("https://arxiv.org/abs/2401.00001"), "paper");
  assert.equal(c("https://www.nature.com/articles/x"), "paper");
  assert.equal(c("https://otro.org/doc/informe.pdf"), "paper");
  assert.equal(c("https://www.anthropic.com/research/x", "el post"), "primaria");   // «Anthropic» está en el título
  assert.equal(c("https://openai.com/blog/y", "el post"), "enlace");                 // OpenAI no se nombra
  assert.equal(c("https://openai.com/blog/y", "comunicado de OpenAI"), "primaria");
  assert.equal(c("https://github.com/org/repo"), "primaria");
  assert.equal(c("https://web.mit.edu/x"), "primaria");
  assert.equal(c("https://www.ox.ac.uk/x"), "primaria");
  assert.equal(c("https://blog.cualquiera.com/a", "el estudio completo"), "primaria");
  assert.equal(c("https://blog.cualquiera.com/a", "mira esto"), "enlace");
  assert.equal(c("https://twitter.com/x/status/1"), null);
  assert.equal(c("https://noticias.cl/etiqueta/ia", "IA"), null);
  assert.equal(c("https://tienda.com/p?aff=123"), null);
  assert.equal(c("mailto:a@b.cl"), null);
});

test("normaliza: sin utm ni #, y arXiv abs→pdf", () => {
  assert.equal(normalizarUrl("https://Ej.com/a/?utm_source=x&id=3#frag"), "https://ej.com/a?id=3");
  assert.equal(normalizarUrl("https://ej.com/a/?utm_medium=y"), "https://ej.com/a");
  assert.equal(arxivPdf("http://arxiv.org/abs/2401.00001v2"), "http://arxiv.org/pdf/2401.00001v2");
  assert.equal(arxivPdf("https://ej.com/abs/1"), "https://ej.com/abs/1");
});

test("orden paper > primaria > relacionada > enlace, dedupe por URL normalizada, abs→pdf y consultas registradas", async () => {
  const visto: string[] = [];
  const cuerpo = `<a href="https://blog.ejemplo.org/cosa?utm_source=a">mira esto</a>
    <a href="https://arxiv.org/abs/2401.00001">paper</a>
    <a href="https://www.anthropic.com/research/z">Anthropic</a>
    <a href="https://blog.ejemplo.org/cosa#otro">repetido</a>
    <a href="https://twitter.com/yo">tw</a>`;
  const f = simulado({
    [ART]: html(pagina(cuerpo)),
    [GN]: { body: rss([["Noticia relacionada", "https://diario.cl/rel?utm_campaign=z"]]), type: "application/rss+xml" },
    [AX]: { body: atom(["http://arxiv.org/abs/2401.00001"]), type: "application/atom+xml" },
    "https://arxiv.org/pdf/2401.00001": { body: PDF, type: "application/pdf" },
    "https://www.anthropic.com/research/z": html(larga("anthropic")),
    "https://diario.cl/rel": html(larga("relacionada")),
    "https://blog.ejemplo.org/cosa": html(larga("enlace")),
  }, visto);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "inv-"));
  const r = await investigar({ url: ART, tema: "minicerebros neuronas", carpeta: dir }, { fetch: f, pdfTexto });
  assert.deepEqual(r.fuentes.map(x => x.tipo), ["paper", "primaria", "relacionada", "enlace"]);
  assert.deepEqual(r.fuentes.map(x => x.n), [1, 2, 3, 4]);
  assert.equal(r.fuentes[0].url, "https://arxiv.org/pdf/2401.00001");          // abs → pdf; la de arXiv API (http) y la del cuerpo no se repiten
  assert.ok(r.fuentes[0].archivo && fs.existsSync(r.fuentes[0].archivo), "guardó el PDF en la carpeta");
  assert.match(r.fuentes[0].texto, /Texto extraído/);
  assert.equal(r.fuentes[3].url, "https://blog.ejemplo.org/cosa");                    // utm y # no duplican
  assert.equal(r.fuentes[2].url, "https://diario.cl/rel");
  assert.equal(r.fuentes[1].dominio, "anthropic.com");
  assert.equal(r.articulo.titulo, "Minicerebros conectados");
  assert.equal(r.consultas.length, 2);
  assert.match(r.consultas[0], /^https:\/\/news\.google\.com\/rss\/search\?q=minicerebros/);
  assert.match(r.consultas[0], /hl=es-419&gl=CL&ceid=CL:es-419$/);
  assert.equal(r.consultas[1], "http://export.arxiv.org/api/query?search_query=all:minicerebros+neuronas&max_results=3");
  assert.equal(visto.filter(u => u.includes("twitter.com")).length, 0);
});

test("maxFuentes y tope de caracteres por fuente y total", async () => {
  const enlaces = Array.from({ length: 8 }, (_, i) => `<a href="https://p${i}.org/doc.pdf">p${i}</a>`).join("");
  const mapa: Record<string, Resp> = { [ART]: html(pagina(enlaces)) };
  for (let i = 0; i < 8; i++) mapa[`https://p${i}.org/doc.pdf`] = { body: PDF, type: "application/pdf" };
  const grande = async () => "palabra ".repeat(3000);
  const a = await investigar({ url: ART, buscar: "no", pdf: "si", maxFuentes: 3 }, { fetch: simulado(mapa), pdfTexto: grande });
  assert.equal(a.fuentes.length, 3);
  assert.ok(a.fuentes.every(x => x.texto.length <= 6000));
  const b = await investigar({ url: ART, buscar: "no", maxFuentes: 12 }, { fetch: simulado(mapa), pdfTexto: grande });
  assert.ok(b.fuentes.reduce((s, x) => s + x.texto.length, 0) <= 30_000);
  assert.ok(b.avisos.some(x => /30\.000/.test(x)));
  const largo = await investigar({ url: ART, buscar: "no", maxFuentes: 1 }, { fetch: simulado({ [ART]: html(pagina("<p>" + "x ".repeat(9000) + "</p>")) }), pdfTexto });
  assert.ok(largo.articulo.texto.length <= 8000);
});

test("una fuente caída avisa en español y sigue", async () => {
  const f = simulado({
    [ART]: html(pagina(`<a href="https://malo.org/a.pdf">estudio</a><a href="https://bueno.org/x">estudio completo</a>`)),
    "https://malo.org/a.pdf": new Error("ECONNRESET"),
    "https://bueno.org/x": html(larga("bueno")),
  });
  const r = await investigar({ url: ART, buscar: "no" }, { fetch: f, pdfTexto });
  assert.equal(r.fuentes.length, 1);
  assert.equal(r.fuentes[0].dominio, "bueno.org");
  assert.ok(r.avisos.some(a => /No pude leer https:\/\/malo\.org\/a\.pdf/.test(a)));
});

test("pdf:no no guarda archivos ni baja PDF", async () => {
  const dir = path.join(os.tmpdir(), "inv-no-" + Date.now());
  const r = await investigar({ url: ART, buscar: "no", pdf: "no", carpeta: dir }, { fetch: simulado({ [ART]: html(pagina(`<a href="https://p.org/d.pdf">p</a>`)), "https://p.org/d.pdf": { body: PDF, type: "application/pdf" } }), pdfTexto });
  assert.equal(r.fuentes.length, 0);
  assert.equal(fs.existsSync(dir), false);
  assert.ok(r.avisos.some(a => /PDF/.test(a)));
});

test("artículo caído pero con fuentes de búsqueda: sigue; todo caído: error en español", async () => {
  const f = simulado({
    [ART]: new Error("ENOTFOUND"),
    [GN]: { body: rss([["Otra nota", "https://diario.cl/otra"]]) },
    "https://diario.cl/otra": html(larga("otra")),
  });
  const r = await investigar({ url: ART, tema: "minicerebros" }, { fetch: f, pdfTexto });
  assert.equal(r.fuentes.length, 1);
  assert.ok(r.avisos.some(a => /artículo principal/.test(a)));
  await assert.rejects(investigar({ url: ART, tema: "minicerebros" }, { fetch: simulado({ [ART]: new Error("ENOTFOUND"), [GN]: new Error("sin red") }), pdfTexto }), /no pude leer el artículo ni encontrar ninguna fuente/);
  await assert.rejects(investigar({ url: "no-es-url" }, { fetch: simulado({}) }), /falta la dirección/);
});

test("buscar:no no consulta; consultas vacías", async () => {
  const visto: string[] = [];
  const r = await investigar({ url: ART, buscar: "no" }, { fetch: simulado({ [ART]: html(pagina("")) }, visto), pdfTexto });
  assert.deepEqual(r.consultas, []);
  assert.deepEqual(visto, [ART]);
});

test("catálogo y escritura: aparece «Investigar a fondo»; escribe solo con pdf distinto de «no»", () => {
  const c = CARDS.find(x => x.kind === "web" && x.op === "investigar");
  assert.ok(c); assert.equal(c.label, "Investigar a fondo"); assert.equal(c.group, "Web y correo");
  const paso = (pdf?: string) => ({ id: "i", kind: "web", op: "investigar", url: "x", pdf }) as unknown as Step;
  assert.equal(implicitWriteOf(paso()), true);
  assert.equal(implicitWriteOf(paso("si")), true);
  assert.equal(implicitWriteOf(paso("no")), false);
});

// ---- regresiones de la corrida real (xataka · minicerebros)
async function pdfMinimo(texto: string) {
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  const doc = await PDFDocument.create(); const fuente = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([595, 842]).drawText(texto, { x: 40, y: 780, size: 12, font: fuente });
  return await doc.save();
}
const noticiaEn = (titulo: string, cuerpo: string) => `<html><head><title>${titulo}</title><meta property="og:type" content="article"></head><body><article><h1>${titulo}</h1><p>${cuerpo}</p></article></body></html>`;
const ARTICULO_REAL = `<p>Un equipo de Cortical Labs en Melbourne conectó quince organoides, y según FinalSpark los minicerebros aprendieron a jugar Pong con Wetware y DishBrain. Los investigadores de Cortical Labs publicaron el resultado en bioRxiv.</p>`;

test("regresión 1: los PDF se leen con unpdf REAL (el ArrayBuffer ya no queda detachado) y el archivo guardado queda íntegro", async () => {
  const bytes = await pdfMinimo("Las neuronas coordinan la red mediante estimulacion electrica");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "inv-pdf-"));
  const f = simulado({ [ART]: html(pagina(`<a href="https://p.org/real.pdf">paper</a>`)), "https://p.org/real.pdf": { body: bytes, type: "application/pdf" } });
  const r = await investigar({ url: ART, buscar: "no", carpeta: dir }, { fetch: f });   // sin pdfTexto simulado: usa unpdf
  assert.deepEqual(r.avisos.filter(a => /detached/.test(a)), []);
  assert.equal(r.fuentes.length, 1);
  assert.match(r.fuentes[0].texto, /neuronas coordinan la red/);
  assert.deepEqual(new Uint8Array(fs.readFileSync(r.fuentes[0].archivo!)), bytes);
});

test("regresión 2: noticia del mismo hecho = relacionada, organización nombrada en el artículo = primaria, página de ruido (<500) se descarta y sigue", async () => {
  const f = simulado({
    [ART]: html(pagina(`${ARTICULO_REAL}<a href="https://www.ruido.org/patrocinio">patrocinios</a><a href="https://www.corticallabs.com/cl1">CL1</a><a href="https://www.diarioen.com/hive">New</a><a href="https://otro-sitio.net/robot">robot</a>`, "Minicerebros conectados")),
    "https://www.ruido.org/": html(`<html><head><title>Patrocinio</title></head><body><main><p>Apoya nuestra causa.</p></main></body></html>`),
    "https://www.corticallabs.com/cl1": html(`<html><head><title>Cortical Labs - CL1</title><meta property="og:type" content="website"></head><body><main><p>${"El CL1 es un computador biologico. ".repeat(30)}</p></main></body></html>`),
    "https://www.diarioen.com/hive": html(noticiaEn("Living computers forge a 'hive mind' and work together to outsmart AI", "Researchers at Cortical Labs connected organoids; FinalSpark and Wetware and DishBrain appear. ".repeat(10))),
    "https://otro-sitio.net/robot": html(noticiaEn("Robot dog", "Un perro robot cualquiera sin relacion alguna con nada. ".repeat(15))),
  });
  const r = await investigar({ url: ART, buscar: "no" }, { fetch: f, pdfTexto });
  const tipos = Object.fromEntries(r.fuentes.map(x => [x.dominio, x.tipo]));
  assert.equal(tipos["corticallabs.com"], "primaria");
  assert.equal(tipos["diarioen.com"], "relacionada");
  assert.equal(tipos["otro-sitio.net"], "enlace");
  assert.ok(!("ruido.org" in tipos), "la página de 274 chars no entra");
  assert.ok(r.avisos.some(a => /ruido\.org.*poco texto/.test(a)));
  assert.deepEqual(r.fuentes.map(x => x.tipo), ["primaria", "relacionada", "enlace"]);
});

test("regresión 3: bioRxiv — baja .full.pdf; si el PDF está bloqueado, usa el resumen de su API; el paper no queda fuera", async () => {
  const bytes = await pdfMinimo("Texto completo del preprint de bioRxiv sobre neuronas que juegan");
  const pag = pagina(`<a href="https://www.biorxiv.org/content/10.1101/2021.12.02.471005v2.full">preprint</a>`);
  const ok = await investigar({ url: ART, buscar: "no" }, { fetch: simulado({ [ART]: html(pag), "https://www.biorxiv.org/content/10.1101/2021.12.02.471005v2.full.pdf": { body: bytes, type: "application/pdf" } }) });
  assert.equal(ok.fuentes[0].tipo, "paper");
  assert.equal(ok.fuentes[0].url, "https://www.biorxiv.org/content/10.1101/2021.12.02.471005v2.full.pdf");
  assert.match(ok.fuentes[0].texto, /preprint de bioRxiv/);
  const visto: string[] = [];
  const api = JSON.stringify({ collection: [{ title: "In vitro neurons learn", authors: "Kagan, B.", abstract: "Integrating neurons into digital systems to leverage their adaptive computation.", date: "2021-12-03", author_corresponding_institution: "Cortical Labs" }] });
  const caido = await investigar({ url: ART, buscar: "no" }, { fetch: simulado({ [ART]: html(pag), "https://www.biorxiv.org/content/": { body: "<html>Just a moment... verify you are human captcha</html>", status: 403 }, "https://api.biorxiv.org/details/biorxiv/10.1101/2021.12.02.471005": { body: api, type: "application/json" } }, visto) });
  assert.equal(caido.fuentes.length, 1);
  assert.equal(caido.fuentes[0].tipo, "paper");
  assert.match(caido.fuentes[0].texto, /Resumen \(API de biorxiv.*Integrating neurons/s);
  assert.ok(caido.avisos.some(a => /solo el resumen oficial/.test(a)));
  assert.ok(caido.consultas.some(c => c.startsWith("https://api.biorxiv.org/details/biorxiv/10.1101/2021.12.02.471005")));
});

test("regresión 4: arXiv se consulta con términos de un título en inglés y solo entran resultados que comparten ≥2 términos con el tema", async () => {
  const visto: string[] = [];
  const bytes = await pdfMinimo("Paper sobre living computers y hive mind con organoides conectados en red");
  const f = simulado({
    [ART]: html(pagina(`<a href="https://www.diarioen.com/hive">New</a>`, "Minicerebros conectados")),
    "https://www.diarioen.com/hive": html(noticiaEn("Living computers forge a hive mind and work together to outsmart AI", "Cortical Labs connected organoids and neurons into a hive. ".repeat(15))),
    [AX]: { body: atom([]).replace("</feed>", `<entry><id>http://arxiv.org/abs/2501.11111</id><title>Living computers: organoids forge a hive mind</title></entry><entry><id>http://arxiv.org/abs/2501.22222</id><title>Quantum chromodynamics on a lattice</title></entry></feed>`), type: "application/atom+xml" },
    "http://arxiv.org/pdf/2501.11111": { body: bytes, type: "application/pdf" },
  }, visto);
  const r = await investigar({ url: ART, tema: "minicerebros organoides conectados mente colmena superan IA", carpeta: fs.mkdtempSync(path.join(os.tmpdir(), "inv-ax-")) }, { fetch: f });
  const ax = r.consultas.find(c => c.startsWith("http://export.arxiv.org"))!;
  assert.match(ax, /search_query=all:Living\+computers\+forge\+hive\+mind/);
  assert.ok(!/minicerebros/.test(ax), "la consulta no usa términos en español");
  assert.deepEqual(r.fuentes.map(x => x.url), ["http://arxiv.org/pdf/2501.11111", "https://www.diarioen.com/hive"]);   // el irrelevante (QCD) no entra y el paper va primero
  assert.ok(!visto.some(u => u.includes("2501.22222")));
});

// ---- fuentes bloqueadas (401/403/verificación): respaldo con navegador sin cabeza, alternativas del mismo hecho y fuente primaria
const lectorSim = (mapa: Record<string, string | Error>, leidas: string[] = [], estado = { cerrado: 0 }): () => Promise<LectorHtml> => async () => ({
  async leer(u) { leidas.push(u); const r = mapa[u]; if (r === undefined) throw new Error("HTTP 404"); if (r instanceof Error) throw r; return r; },
  async cerrar() { estado.cerrado++; },
});
const bloqueada = (status = 403) => ({ body: "<html>forbidden</html>", status });

test("fuente 401/403 se lee con el navegador sin cabeza; si pide verificación se salta con aviso; tope de usos y cierre del lector", async () => {
  const links = ["a", "b", "c", "d"].map(x => `<a href="https://${x}-medio.com/n">${x}</a>`).join("");
  const mapa: Record<string, Resp> = { [ART]: html(pagina(links)) };
  for (const x of ["a", "b", "c", "d"]) mapa[`https://${x}-medio.com/n`] = bloqueada(x === "a" ? 401 : 403);
  const leidas: string[] = [], est = { cerrado: 0 };
  const r = await investigar({ url: ART, buscar: "no", maxFuentes: 5 }, {
    fetch: simulado(mapa),
    lectorNavegador: lectorSim({ "https://a-medio.com/n": larga("a"), "https://b-medio.com/n": new Error("pide verificación humana"), "https://c-medio.com/n": larga("c"), "https://d-medio.com/n": larga("d") }, leidas, est),
  });
  assert.deepEqual(r.fuentes.map(x => x.dominio), ["a-medio.com"]);
  assert.ok(r.avisos.some(a => /a-medio\.com bloquea la lectura automática \(HTTP 401\): la leí con el navegador sin cabeza/.test(a)));
  assert.ok(r.avisos.some(a => /b-medio\.com bloquea la lectura automática \(HTTP 403\); con el navegador sin cabeza sigue pidiendo verificación humana \(no la resuelvo\): la salté/.test(a)));
  for (const d of ["c", "d"]) assert.ok(r.avisos.some(a => new RegExp(`${d}-medio\\.com.*ya usé el navegador sin cabeza en 2 fuentes.*la salté`).test(a)), r.avisos.join("|"));
  assert.deepEqual(leidas, ["https://a-medio.com/n", "https://b-medio.com/n"]);   // c y d no llegan al navegador: el tercer cupo queda para el sitio de la empresa
  assert.equal(est.cerrado, 1);
});

test("sin lector de navegador: 401/403 se salta con aviso claro y no se insiste con otra página del mismo sitio", async () => {
  const f = simulado({
    [ART]: html(pagina(`<a href="https://bloquea.com/1">uno</a><a href="https://bloquea.com/2">dos</a><a href="https://bueno.org/x">bueno</a>`)),
    "https://bloquea.com/": bloqueada(403),
    "https://bueno.org/x": html(larga("bueno")),
  });
  const r = await investigar({ url: ART, buscar: "no" }, { fetch: f });
  assert.deepEqual(r.fuentes.map(x => x.dominio), ["bueno.org"]);
  assert.equal(r.avisos.filter(a => /bloquea\.com/.test(a)).length, 1);
  assert.ok(r.avisos.some(a => /bloquea\.com bloquea la lectura automática \(HTTP 403\): la salté\./.test(a)));
});

test("resolverGoogleNews: enlace opaco → dirección real; sin firma → null; no toca otros dominios", async () => {
  const pag = `<html><c-wiz><div data-n-a-sg="SIG123" data-n-a-ts="1700000000" data-n-a-id="X"></div></c-wiz></html>`;
  const batch = `)]}'\n\n99\n[["wrb.fr","Fbv4je","[\\"garturlres\\",\\"https://medio.com/a?x=1\\\\u0026y=2\\",1]",null,null,null,"generic"]]`;
  const f = simulado({ "https://news.google.com/rss/articles/ID1": html(pag), "https://news.google.com/_/DotsSplashUi/data/batchexecute": { body: batch, type: "text/plain" }, "https://news.google.com/rss/articles/SINFIRMA": html("<html></html>") });
  assert.equal(await resolverGoogleNews(f, "https://news.google.com/rss/articles/ID1?oc=5"), "https://medio.com/a?x=1&y=2");
  assert.equal(await resolverGoogleNews(f, "https://news.google.com/rss/articles/SINFIRMA"), null);
  assert.equal(await resolverGoogleNews(f, "https://otro.com/rss/articles/ID1"), null);
});

test("empresas nombradas y dominios probables", () => {
  const t = "Genesis AI recauda 500 millones";
  const x = "La startup Genesis AI cerró la ronda. Los robots de Genesis AI usan guantes. Según Genesis AI, Europa quiere liderar. Mejores equipos llegan.";
  assert.deepEqual(empresasNombradas(t, x, "xataka.com"), ["Genesis AI"]);   // ni «Genesis» suelto, ni «Europa», ni «Mejores» (inicio de frase)
  assert.deepEqual(empresasNombradas("Nada", "sin nombres propios aquí", ""), []);
  assert.deepEqual(dominiosProbables("Genesis AI").slice(0, 3), ["https://www.genesis.ai/", "https://www.genesis.com/", "https://www.genesisai.com/"]);
});

test("caso Genesis AI: todo bloqueado → candidatas de Google News resueltas, fuente primaria de la empresa vía navegador, avisos claros", async () => {
  const cuerpo = `<p>La startup Genesis AI cerró una ronda de 500 millones. Los robots de Genesis AI usan guantes con sensores. Según Genesis AI, los robots llegarán a fábricas.</p><a href="https://thenext.com/genesis">TNW</a><a href="https://reuters.com/genesis">Reuters</a>`;
  const rssGn = rss([["Genesis AI raises $500M for robots - Medio", "https://news.google.com/rss/articles/AAA"], ["Otra cosa sin relación - Otro", "https://news.google.com/rss/articles/BBB"]]);
  const firma = `<html><div data-n-a-sg="S" data-n-a-ts="1"></div></html>`;
  const batch = (u: string) => `)]}'\n\n9\n[["wrb.fr","Fbv4je","[\\"garturlres\\",\\"${u}\\",1]",null,null,null,"generic"]]`;
  const f = simulado({
    [ART]: html(pagina(cuerpo, "Genesis AI recauda 500 millones")),
    "https://thenext.com/": html("<html>Just a moment... verify you are human captcha</html>"),
    "https://reuters.com/": bloqueada(401),
    [GN]: { body: rssGn, type: "application/rss+xml" },
    "https://news.google.com/rss/articles/AAA": html(firma), "https://news.google.com/rss/articles/BBB": html(firma),
    "https://news.google.com/_/DotsSplashUi/data/batchexecute": { body: batch("https://medio.com/genesis-raises"), type: "text/plain" },
    "https://medio.com/genesis-raises": html(noticiaEn("Genesis AI raises $500M for robots", "Genesis AI raised money for robots with sensors in factories. ".repeat(12))),
    "https://www.genesis.ai/": html("<html><head><title>Genesis</title></head><body><div id=root></div></body></html>"),
  });
  const leidas: string[] = [], est = { cerrado: 0 };
  const pagEmpresa = `<html><head><title>Genesis AI</title></head><body><main><p>${"Genesis AI builds robots for factories with sensors and gloves. ".repeat(12)}</p></main></body></html>`;
  const r = await investigar({ url: ART, tema: "Genesis AI robots guantes", maxFuentes: 5 }, {
    fetch: f,
    lectorNavegador: lectorSim({ "https://thenext.com/genesis": new Error("pide verificación humana"), "https://reuters.com/genesis": new Error("HTTP 401"), "https://www.genesis.ai/": pagEmpresa }, leidas, est),
  });
  assert.equal(r.fuentes[0].tipo, "primaria");
  assert.equal(r.fuentes[0].dominio, "genesis.ai");           // la empresa nombrada, leída con navegador sin cabeza (se pinta con script)
  assert.ok(r.fuentes.some(x => x.dominio === "medio.com" && x.tipo === "relacionada"));
  assert.ok(r.avisos.some(a => /thenext\.com pide verificación humana; con el navegador sin cabeza sigue pidiendo verificación humana/.test(a)));
  assert.ok(r.avisos.some(a => /reuters\.com bloquea la lectura automática \(HTTP 401\)/.test(a)));
  assert.ok(r.avisos.some(a => /2 fuente\(s\) no se pudieron leer: busqué alternativas/.test(a)));
  assert.ok(r.avisos.some(a => /genesis\.ai se pinta con script.*la leí con el navegador sin cabeza/.test(a)));
  assert.ok(r.consultas.some(c => /%22Genesis%20AI%22%20announces/.test(c)) && r.consultas.some(c => /hl=en-US/.test(c)));
  assert.ok(!r.fuentes.some(x => /news\.google\.com/.test(x.url)));
  assert.equal(est.cerrado, 1);
  assert.ok(leidas.length <= 3);
});

test("artículo principal 403/verificación: lo lee el navegador sin cabeza (cuenta contra el tope); si falla sigue con alternativas y aviso, sin esperar a nadie", async () => {
  const ok = await investigar({ url: ART, buscar: "no" }, { fetch: simulado({ [ART]: bloqueada(403) }), lectorNavegador: lectorSim({ [ART]: pagina("<p>Cuerpo del artículo.</p>") }) });
  assert.equal(ok.articulo.titulo, "Minicerebros conectados");
  assert.ok(ok.avisos.some(a => /el artículo principal bloquea la lectura automática \(HTTP 403\): la leí con el navegador sin cabeza/.test(a)));
  // el principal gasta 1 de los 2 usos de fuentes: la segunda bloqueada entra, la tercera no
  const leidas: string[] = [];
  const mapa: Record<string, Resp> = { [ART]: bloqueada(403), "https://x1.com/n": bloqueada(403), "https://x2.com/n": bloqueada(403) };
  const r1 = await investigar({ url: ART, buscar: "no" }, { fetch: simulado({ ...mapa, [ART]: html("<html>Just a moment... verify you are human captcha</html>") }), lectorNavegador: lectorSim({ [ART]: pagina(`<a href="https://x1.com/n">x</a><a href="https://x2.com/n">y</a>`), "https://x1.com/n": larga("x1"), "https://x2.com/n": larga("x2") }, leidas) });
  assert.deepEqual(leidas, [ART, "https://x1.com/n"]);
  assert.deepEqual(r1.fuentes.map(x => x.dominio), ["x1.com"]);
  assert.ok(r1.avisos.some(a => /x2\.com.*ya usé el navegador sin cabeza en 2 fuentes/.test(a)));
  // navegador también bloqueado: sigue con búsqueda de noticias del mismo hecho y avisa
  const vistos: string[] = [];
  const f = simulado({ [ART]: bloqueada(401), [GN]: { body: rss([["Otra nota", "https://diario.cl/otra"]]) }, "https://diario.cl/otra": html(larga("otra")) }, vistos);
  const r = await investigar({ url: ART, tema: "minicerebros conectados" }, { fetch: f, lectorNavegador: lectorSim({ [ART]: new Error("pide verificación humana") }) });
  assert.equal(r.fuentes.length, 1);
  assert.equal(r.fuentes[0].dominio, "diario.cl");
  assert.ok(r.avisos.some(a => /No pude leer el artículo principal.*sigo con otras fuentes del mismo hecho, sin esperar a nadie/.test(a)));
  assert.ok(r.avisos.some(a => /el artículo principal.*sigue pidiendo verificación humana \(no la resuelvo\)/.test(a)));
});
