/**
 * Pruebas entrada→salida del motor, sin IDE: `npm test`.
 * Cubre: validación de plantillas de fábrica, parseo de respuestas del agente, skills, memoria SQLite,
 * módulos (fs/excel/word/web/correo), y el runner de punta a punta con trigger de carpeta, arrastre y bot dormido.
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as os from "node:os";
import { validateFlow, parseReply, buildContract, MODULE_CATALOG, catalogoTarjeta } from "../src/agent/contract";
import { loadSkills, matchSkills } from "../src/agent/skills";
import { AgentDb } from "../src/db";
import { runFs, runExcel, runTable, parseNumber, runFilter, type ModuleEnv } from "../src/runner/modules";
import { buildWhatsApp, linkedinHeaders, buildLinkedInPost } from "../src/runner/notify";
import { Databases } from "../src/runner/db";
import { runPick, runSplit } from "../src/runner/modules";
import { extractArticles, feedLink, looksBlocked } from "../src/runner/office";
import { runWord, scrapeHtml, buildRawMail, asUids, asMails, type ProductRow } from "../src/runner/office";
import { FlowRunner, globToRegex, interpolate, buildPayload, truthy, preview } from "../src/runner/engine";
import type { RunRecord } from "../src/types";
import { EventEmitter, shown } from "./vscode-stub";
import type { Bot, FlowTemplate, RunEvent } from "../src/types";
import { renderVideo, renderVideoDetailed, findBrowser, VIDEO_SCENES } from "../src/runner/video";
import { CARDS } from "../src/catalog";
import { pathToFileURL } from "node:url";
import { runPdf } from "../src/runner/modules";
import { runKb, chunkText, normalize, cosine, packVector, unpackVector, KB_NADA, type KbEnv, type KbDoc, type KbChunk, type IngestResult } from "../src/runner/kb";
import { Connections } from "../src/runner/llm";
import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";

import type { Ok, Eq } from "./medidor";



/** Las tres partes del cuerpo largo que antes vivían sueltas en el arranque: motor/módulos, video por código y base de conocimiento. */
export async function baseTests(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  const env: ModuleEnv = { storageDir: path.join(tmp, "storage"), workspaceDir: tmp, log: () => {}, llm: async () => "[]" };

  console.log("plantillas de fábrica");
  for (const f of await fs.readdir(path.join(root, "templates"))) eq(`valida ${f}`, validateFlow(JSON.parse(await fs.readFile(path.join(root, "templates", f), "utf8"))), null);
  eq("rechaza trigger folder sin path", validateFlow({ schema: "pradera.flow/1", id: "x", name: "X", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "folder" }] }), 'trigger folder necesita "path"');
  ok("rechaza paso email sin host", /le falta "host"/.test(validateFlow({ schema: "pradera.flow/1", id: "x", name: "X", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "s", kind: "email", title: "e", op: "list" }] }) ?? ""));

  console.log("respuesta del agente");
  const reply = parseReply('Listo.\n```flow\n{"schema":"pradera.flow/1","id":"a-b","name":"A","version":1,"steps":[{"id":"t","kind":"trigger","title":"m","trigger":"drop"},{"id":"s1","kind":"notify","title":"ok","message":"{{trigger.name}}"}]}\n```\n```memory\n- las facturas están en D:/Finanzas\n- prefiere borradores\n```\n```mcp\n{"name":"navegador","config":{"command":"npx","args":["-y","@playwright/mcp@latest"]}}\n```');
  ok("extrae flow válido", reply.flow?.id === "a-b" && !reply.error);
  eq("extrae memoria", reply.memory, ["las facturas están en D:/Finanzas", "prefiere borradores"]);
  eq("extrae mcp", reply.mcp?.name, "navegador");
  eq("prosa sin bloques", reply.prose, "Listo.");
  ok("reporta flow inválido", !!parseReply("```flow\n{\"schema\":\"pradera.flow/1\",\"id\":\"x\",\"name\":\"X\",\"version\":1,\"steps\":[{\"id\":\"s1\",\"kind\":\"notify\",\"title\":\"ok\",\"message\":\"hi\"}]}\n```").error);

  console.log("skills");
  const skills = await loadSkills(path.join(root, "skills"), path.join(tmp, "no-existe"));
  ok("carga las de fábrica", skills.length >= 5, String(skills.length));
  eq("correo calza con el pedido", matchSkills(skills, "lee mi correo y responde")[0]?.id, "correo");
  ok("carpeta calza", matchSkills(skills, "cuando llegue un archivo a la carpeta").some(s => s.id === "carpetas"));
  eq("nada calza con un saludo", matchSkills(skills, "hola").length, 0);
  const contract = buildContract({ mcpLines: [], skills: skills.map(s => ({ name: s.name, description: s.description, body: s.id === "correo" ? s.body : undefined })), facts: ["usa Gmail"], context: {}, templates: [], bots: [] });
  ok("contrato incluye skill activa, memoria y payload", contract.includes("EMAIL_PASS") && contract.includes("- usa Gmail") && contract.includes("{{trigger.file}}"));

  console.log("memoria SQLite");
  const dbFile = path.join(tmp, "mem.sqlite");
  let db = await AgentDb.open(dbFile, path.join(root, "node_modules", "sql.js", "dist"));
  const conv = db.newConversation();
  db.addMessage(conv, { role: "user", text: "automatiza mis facturas" });
  const mid = db.addMessage(conv, { role: "agent", text: "va", flow: { id: "f1" } });
  ok("recuerda un hecho", db.remember("las facturas están en D:/Finanzas")); ok("no duplica el hecho", !db.remember("las facturas están en D:/Finanzas"));
  db.setContext("última plantilla", "f1"); await db.dispose();
  db = await AgentDb.open(dbFile, path.join(root, "node_modules", "sql.js", "dist"));      // reabrir = persistió a disco
  eq("persisten los mensajes", db.messages(conv).map(m => m.role), ["user", "agent"]);
  eq("el hilo toma título del primer mensaje", db.conversations()[0].title, "automatiza mis facturas");
  eq("persiste la plantilla del mensaje", (db.message(mid)?.flow as { id: string }).id, "f1");
  eq("persisten hechos y contexto", [db.facts().map(f => f.text), db.context()], [["las facturas están en D:/Finanzas"], { "última plantilla": "f1" }]);
  db.forget(db.facts()[0].id); eq("olvida", db.facts().length, 0); await db.dispose();

  console.log("módulos");
  await fs.mkdir(path.join(tmp, "in"), { recursive: true }); await fs.writeFile(path.join(tmp, "in", "a.txt"), "hola");
  eq("fs.copy a carpeta conserva nombre", path.basename(await runFs({ id: "c", kind: "fs", title: "", op: "copy", path: "in/a.txt", to: "out/" } as never, env) as string), "a.txt");
  eq("fs.move renombra", path.basename(await runFs({ id: "m", kind: "fs", title: "", op: "move", path: "in/a.txt", to: "out/b.txt" } as never, env) as string), "b.txt");
  ok("fs.move sacó el original", await fs.access(path.join(tmp, "in", "a.txt")).then(() => false, () => true));
  const docx = await runWord({ id: "w", kind: "word", title: "", op: "create", path: "doc/r.docx", heading: "Informe", text: "# Uno\n- punto\n| a | b |\n| - | - |\n| 1 | 2 |\nfin" } as never, env);
  const text = await runWord({ id: "r", kind: "word", title: "", op: "read", path: docx } as never, env);
  ok("word create→read", /Informe/.test(text) && /punto/.test(text) && /fin/.test(text), text);
  const html = '<html><body><nav>menu</nav><main><h1>Precio</h1><p class="p">$ 9.990</p><a href="/x">ver</a><table><tr><th>sku</th><th>stock</th></tr><tr><td>A1</td><td>3</td></tr></table></main></body></html>';
  eq("web.table", await scrapeHtml(html, { op: "table", url: "https://e.cl/p" }), [{ sku: "A1", stock: "3" }]);
  eq("web.select", (await scrapeHtml(html, { op: "select", selector: ".p", url: "https://e.cl/p" }) as Array<{ text: string }>)[0].text, "$ 9.990");
  eq("web.links absolutos", await scrapeHtml(html, { op: "links", url: "https://e.cl/p" }), [{ text: "ver", href: "https://e.cl/x" }]);
  const wt = await scrapeHtml(html, { op: "text", url: "https://e.cl/p" }) as string;
  ok("web.text sin navegación", wt.includes("Precio") && !wt.includes("menu"), wt);
  const raw = (await buildRawMail("yo@e.cl", { to: "a@b.cl", subject: "Re: hola", text: "gracias", inReplyTo: "<id1@x>" })).toString();
  ok("correo: borrador RFC822 con In-Reply-To", /To: a@b\.cl/.test(raw) && /In-Reply-To: <id1@x>/.test(raw) && /Subject: Re: hola/.test(raw));
  eq("correo: uids desde la lista de correos", asUids(JSON.stringify([{ uid: 7 }, { uid: 9 }])), [7, 9]);
  eq("correo: descarta respuestas sin destinatario", asMails('[{"to":"a@b.cl","subject":"s","text":"t"},{"subject":"x"}]').length, 1);
  await runTable({ id: "t", kind: "table", title: "", op: "upsert", table: "precios", key: "sku", rows: '[{"sku":"A1","p":1}]' } as never, env);
  await runTable({ id: "t", kind: "table", title: "", op: "upsert", table: "precios", key: "sku", rows: '[{"sku":"A1","p":2}]' } as never, env);
  eq("table.upsert actualiza por clave", (await runTable({ id: "q", kind: "table", title: "", op: "query", table: "precios" } as never, env) as Array<{ p: number }>).map(r => r.p), [2]);

  console.log("motor: payload e interpolación");
  ok("glob *.pdf", globToRegex("*.pdf").test("Factura 1.PDF") && !globToRegex("*.pdf").test("a.pdf.tmp"));
  ok("glob con alternativas", globToRegex("*.{xlsx,xls}").test("a.xls") && !globToRegex("*.{xlsx,xls}").test("a.csv"));
  const pl = buildPayload("drop", path.join(tmp, "out", "b.txt"));
  eq("payload del archivo", [pl.name, pl.stem, pl.ext, pl.size], ["b.txt", "b", "txt", 4]);
  eq("interpola trigger/vars/steps", interpolate("{{trigger.stem}}-{{vars.X}}-{{steps.r.n}}", { vars: { X: "v" }, steps: { r: { n: 3 } }, trigger: pl as never }), "b-v-3");
  ok("truthy trata [] y false como vacío", !truthy("[]") && !truthy("false") && truthy('[{"a":1}]'));

  console.log("productos de una tienda");
  const ld = '<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Detergente Ultra 3 L","sku":"779","brand":{"@type":"Brand","name":"Ultra"},"offers":{"@type":"Offer","price":"8990","priceCurrency":"CLP","availability":"https://schema.org/InStock"}}</script></head><body></body></html>';
  eq("JSON-LD de una ficha", (await scrapeHtml(ld, { op: "products", url: "https://t.cl/p/1" }) as ProductRow[]).map(p => [p.nombre, p.precio, p.moneda, p.disponible, p.marca, p.sku, p.fuente]), [["Detergente Ultra 3 L", 8990, "CLP", true, "Ultra", "779", "json-ld"]]);
  const list = '<script type="application/ld+json">{"@type":"ItemList","itemListElement":[{"@type":"ListItem","item":{"@type":"Product","name":"A","offers":{"price":0,"priceCurrency":"CLP"}}},{"@type":"ListItem","item":{"@type":"Product","name":"B","offers":[{"price":"1.990"}]}}]}</script>';
  eq("JSON-LD de un listado", (await scrapeHtml(list, { op: "products", url: "https://t.cl/l" }) as ProductRow[]).map(p => [p.nombre, p.precio]), [["A", 0], ["B", 1990]]);
  const next = '<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"product":{"displayName":"Suavizante 1 L","brand":"Soft","priceInfo":{"currentPrice":{"price":2490}},"availabilityStatus":"IN_STOCK"},"menu":[{"name":"Inicio"}]}}}</script>';
  eq("estado embebido de la app", (await scrapeHtml(next, { op: "products", url: "https://t.cl/p/2" }) as ProductRow[]).map(p => [p.nombre, p.precio, p.disponible, p.fuente]), [["Suavizante 1 L", 2490, true, "datos de la página"]]);
  eq("metadatos de producto", (await scrapeHtml('<meta property="og:title" content="Cloro 2 L"><meta property="product:price:amount" content="1290">', { op: "products", url: "https://t.cl/p/3" }) as ProductRow[]).map(p => [p.nombre, p.precio, p.fuente]), [["Cloro 2 L", 1290, "metadatos"]]);
  eq("página sin datos de producto → lista vacía", await scrapeHtml("<h1>Hola</h1><p>nada</p>", { op: "products", url: "https://t.cl" }), []);
  {
    const tpl: FlowTemplate = { schema: "pradera.flow/1", id: "pp", name: "P", version: 1, vars: { UMBRAL: { default: "1" } }, steps: [
      { id: "t", kind: "trigger", title: "t", trigger: "manual" },
      { id: "s1", kind: "logic", title: "productos", op: "set", value: [{ nombre: "A", precio: 0 }, { nombre: "B", precio: 1990 }], saveAs: "productos" },
      { id: "s2", kind: "logic", title: "bajos", op: "filter", rows: "{{steps.productos}}", field: "precio", cmp: "<", value: "{{vars.UMBRAL}}" },
      { id: "s3", kind: "fs", title: "escribir", op: "write", path: path.join(tmp, "no-debe-existir.txt"), content: "x" },
      { id: "s4", kind: "notify", title: "avisar", message: "{{steps.s2.0.nombre}} a {{steps.s2.0.precio}} · {{steps.productos.length}} productos" },
    ] };
    const ch = new EventEmitter<void>();
    const st = { get bots() { return []; }, bot: () => undefined, template: () => tpl, onChange: ch.event, plainVars: () => ({ UMBRAL: "1" }), resolveVars: async () => ({ UMBRAL: "1" }), setLastRun: async () => {} };
    const r3 = new FlowRunner(st as never, { run: async () => "[]" } as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(tmp, "storage"));
    const res = await r3.test(tpl);
    eq("prueba desde el editor: todas ok y la que escribe se salta", [res.ok, res.steps.map(s => (s.skipped ? "omitida" : s.status)).join(",")], [true, "ok,ok,ok,omitida,ok"]);
    ok("la prueba no escribió nada", await fs.access(path.join(tmp, "no-debe-existir.txt")).then(() => false, () => true));
    eq("salida de una tarjeta sin saveAs se usa por su id, con índice y length", res.steps[4].output, "A a 0 · 2 productos");
    eq("probar hasta una tarjeta corta ahí", (await r3.test(tpl, undefined, "s2")).steps.length, 3);
    r3.dispose();
  }

  console.log("bases de datos, ciclos y noticias");
  {
    const mem = new Map<string, unknown>(), sec = new Map<string, string>();
    const fakeCtx = { globalStorageUri: { fsPath: path.join(tmp, "dbstore") }, globalState: { get: (k: string, d: unknown) => (mem.has(k) ? mem.get(k) : d), update: async (k: string, v: unknown) => void mem.set(k, v) }, secrets: { get: async (k: string) => sec.get(k), store: async (k: string, v: string) => void sec.set(k, v), delete: async (k: string) => void sec.delete(k) } };
    const dbs = new Databases(fakeCtx as never, path.join(root, "node_modules", "sql.js", "dist"));
    const noticias = [{ titulo: "Modelo \"nuevo\" de O'Brien; DROP TABLE x", url: "https://a.cl/1", fecha: "2026-11-16", extra: { n: 1 } }, { titulo: "Otra", url: "https://a.cl/2", fecha: "2026-11-15" }];
    eq("insert crea la tabla y guarda", await dbs.step({ id: "i", kind: "db", title: "", op: "insert", table: "noticias", rows: JSON.stringify(noticias), key: "url", extra: { fecha_ingesta: "2026-11-16" } } as never), { insertadas: 2, recibidas: 2, tabla: "noticias" });
    eq("repetir con ignore no duplica", (await dbs.step({ id: "i", kind: "db", title: "", op: "insert", table: "noticias", rows: JSON.stringify(noticias), key: "url" } as never) as { insertadas: number }).insertadas, 0);
    await dbs.step({ id: "u", kind: "db", title: "", op: "insert", table: "noticias", rows: '[{"url":"https://a.cl/2","titulo":"Otra (editada)","autor":"Ana"}]', key: "url", mode: "upsert" } as never);
    const sel = await dbs.step({ id: "s", kind: "db", title: "", op: "select", table: "noticias", orderBy: "url" } as never) as Array<Record<string, unknown>>;
    eq("select: texto con comillas intacto, upsert aplicado, columna nueva agregada", sel.map(r => [r.titulo, r.autor ?? null, r.fecha_ingesta ?? null]), [["Modelo \"nuevo\" de O'Brien; DROP TABLE x", null, "2026-11-16"], ["Otra (editada)", "Ana", "2026-11-16"]]);
    eq("select con filtro", (await dbs.step({ id: "s", kind: "db", title: "", op: "select", table: "noticias", where: '{"fecha":"2026-11-16"}' } as never) as unknown[]).length, 1);
    eq("query con parámetros", await dbs.step({ id: "q", kind: "db", title: "", op: "query", sql: "SELECT COUNT(*) AS n FROM noticias WHERE fecha >= ?", params: '["2026-11-16"]' } as never), [{ n: 1 }]);
    eq("exec devuelve cambios", await dbs.step({ id: "e", kind: "db", title: "", op: "exec", sql: "UPDATE noticias SET autor = ? WHERE url = ?", params: ["Luis", "https://a.cl/1"] } as never), { cambios: 1 });
    ok("nombre de tabla inválido se rechaza", await dbs.step({ id: "x", kind: "db", title: "", op: "select", table: "noticias; DROP TABLE noticias" } as never).then(() => false, e => /inválido/.test(String(e))));
    eq("la base persiste en disco y lista sus tablas", await new Databases(fakeCtx as never, path.join(root, "node_modules", "sql.js", "dist")).tables("pradera"), ["noticias"]);
    const extra = await dbs.add({ name: "Mi base", type: "sqlite", file: path.join(tmp, "otra", "mia.sqlite") });
    await dbs.step({ id: "i", kind: "db", title: "", op: "insert", connection: extra.id, table: "t", rows: '[{"a":1}]' } as never);
    ok("conexión SQLite propia: crea el archivo", (await fs.stat(path.join(tmp, "otra", "mia.sqlite"))).size > 0 && extra.id === "mi-base");

    eq("pick", [runPick({ rows: '[{"a":1},{"a":2},{"a":3}]', how: "last" } as never), runPick({ rows: '[{"a":1},{"a":2}]' } as never, () => 0.99), runPick({ rows: "[]" } as never)], [{ a: 3 }, { a: 2 }, null]);
    eq("split", runSplit({ value: "https://a.cl, https://b.cl\nhttps://a.cl", field: "url" } as never), [{ url: "https://a.cl" }, { url: "https://b.cl" }]);
    eq("filter por fecha de hoy", runFilter({ rows: JSON.stringify(noticias), field: "fecha", cmp: ">=", value: "2026-11-16" } as never).length, 1);

    const rss = '<?xml version="1.0"?><rss version="2.0"><channel><title>Blog</title><item><title><![CDATA[Nuevo modelo & más]]></title><link>https://b.cl/p/1</link><pubDate>Mon, 16 Nov 2026 08:00:00 GMT</pubDate><description><![CDATA[<p>Un <b>resumen</b></p>]]></description><dc:creator>Ana</dc:creator></item><item><title>Viejo</title><link>https://b.cl/p/0</link><pubDate>Sun, 01 Nov 2026 08:00:00 GMT</pubDate></item></channel></rss>';
    eq("noticias desde RSS", extractArticles(rss, "https://b.cl/feed").map(a => [a.titulo, a.url, a.fecha, a.resumen, a.autor ?? "", a.fuente]), [["Nuevo modelo & más", "https://b.cl/p/1", "2026-11-16", "Un resumen", "Ana", "b.cl"], ["Viejo", "https://b.cl/p/0", "2026-11-01", "", "", "b.cl"]]);
    const rssImage = rss.replace("<dc:creator>Ana</dc:creator>", '<dc:creator>Ana</dc:creator><media:thumbnail url="../img/nuevo.jpg"/>');
    eq("noticia RSS con imagen absoluta", extractArticles(rssImage, "https://b.cl/feed")[0].imagen, "https://b.cl/img/nuevo.jpg");
    const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Atom uno</title><link rel="alternate" href="/a/1"/><updated>2026-11-16T10:00:00Z</updated><summary>s</summary></entry></feed>';
    eq("noticias desde Atom", extractArticles(atom, "https://c.cl/atom.xml").map(a => [a.titulo, a.url, a.fecha]), [["Atom uno", "https://c.cl/a/1", "2026-11-16"]]);
    const page = '<html><head><link rel="alternate" type="application/rss+xml" href="/feed.xml"></head><body><article><h2><a href="/n/1">Titular uno</a></h2><time datetime="2026-11-16">hoy</time><p>Bajada</p></article><article><h2><a href="/n/2">Titular dos</a></h2></article></body></html>';
    eq("noticias desde lo visible", extractArticles(page, "https://d.cl/").map(a => [a.titulo, a.url, a.fecha, a.resumen]), [["Titular uno", "https://d.cl/n/1", "2026-11-16", "Bajada"], ["Titular dos", "https://d.cl/n/2", "", ""]]);
    eq("noticia HTML con imagen absoluta", extractArticles(page.replace("<p>Bajada</p>", '<p>Bajada</p><img src="/img/a.jpg">'), "https://d.cl/")[0].imagen, "https://d.cl/img/a.jpg");
    eq("mención periodística de CAPTCHA no es muro", looksBlocked("<article><h1>CAPTCHA under review</h1><p>Un artículo informativo amplio sobre estas páginas y cómo afectan a lectores y editores.</p></article>"), false);
    eq("página corta con aviso explícito de verificación se detiene", looksBlocked("<html><body>Verify that you are human</body></html>"), true);
    eq("shell largo con widget de desafío se detecta", looksBlocked(`<html><body><div id="cf-chl-widget"></div>${"texto ".repeat(400)}</body></html>`), true);
    eq("el subtítulo challenges de un artículo RSS no solicita una pestaña", looksBlocked('<?xml version="1.0"?><rss><channel><item><description><![CDATA[<h2 id="two-distinct-challenges-in-mcp-client-registration">Challenges</h2>]]></description></item></channel></rss>'), false);
    eq("un ejemplo RSS en una página de verificación no oculta su widget", looksBlocked('<html><pre><rss></rss></pre><form id="challenge-form"></form></html>'), true);
    eq("artículo sobre 2FA sigue siendo contenido", looksBlocked("<article><h1>2FA and account security</h1><p>Este artículo analiza los métodos de seguridad y su impacto para usuarios de aplicaciones.</p></article>"), false);
    eq("descubre el canal RSS de una página", feedLink(page, "https://d.cl/"), "https://d.cl/feed.xml");

    // ciclo de punta a punta: por cada fuente → set (simula noticias) → guardar → fin; una fila falla y se salta
    const tplL: FlowTemplate = { schema: "pradera.flow/1", id: "ciclo", name: "Ciclo", version: 1, steps: [
      { id: "t", kind: "trigger", title: "t", trigger: "manual" },
      { id: "s1", kind: "logic", title: "fuentes", op: "set", value: [{ url: "u1" }, { url: "MALA" }, { url: "u3" }], saveAs: "fuentes" },
      { id: "s2", kind: "logic", title: "Por cada fuente", op: "each", rows: "{{steps.fuentes}}", saveAs: "fuente", ms: 0 },
      { id: "s3", kind: "fs", title: "leer", op: "read", path: path.join(tmp, "f-{{steps.fuente.url}}.txt"), saveAs: "leido" },
      { id: "s4", kind: "logic", title: "noticia", op: "set", value: [{ url: "{{steps.fuente.url}}/n", titulo: "{{steps.leido}} #{{steps.ciclo.numero}}" }], saveAs: "noticias" },
      { id: "s5", kind: "db", title: "guardar", op: "insert", table: "ciclo_noticias", rows: "{{steps.noticias}}", key: "url" },
      { id: "s6", kind: "logic", title: "Fin del ciclo", op: "endEach", value: "{{steps.noticias}}", saveAs: "todas" },
      { id: "s7", kind: "logic", title: "una", op: "pick", rows: "{{steps.todas}}", how: "first", saveAs: "elegida" },
      { id: "s8", kind: "notify", title: "fin", message: "{{steps.todas.length}} noticias · primera {{steps.elegida.titulo}}" },
    ] };
    eq("la plantilla con ciclo valida", validateFlow(tplL), null);
    ok("ciclo sin fin no valida", /sin su «Fin del ciclo»/.test(validateFlow({ ...tplL, steps: tplL.steps.filter(s => s.id !== "s6") }) ?? ""));
    await fs.writeFile(path.join(tmp, "f-u1.txt"), "uno"); await fs.writeFile(path.join(tmp, "f-u3.txt"), "tres");
    const ch = new EventEmitter<void>(), recsL: RunRecord[] = [];
    const botL: Bot = { schema: "pradera.bot/1", id: "L", name: "Lazo", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "fake", vars: {}, template: { id: "ciclo", version: 1 } };
    const stL = { get bots() { return [botL]; }, bot: () => botL, template: () => tplL, onChange: ch.event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async (r: RunRecord) => { recsL.push(r); } };
    const rL = new FlowRunner(stL as never, { run: async () => "[]" } as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(tmp, "storage"), undefined, dbs);
    const b4 = shown.length;
    await rL.run("L", { type: "manual" });
    ok("ciclo: recorre las 3 filas, salta la que falla y junta el resto", shown.slice(b4).some(x => x.includes("2 noticias · primera uno #1")), shown.slice(b4).join("|"));
    eq("ciclo: lo guardado en la base", (await dbs.query("pradera", 'SELECT titulo FROM "ciclo_noticias" ORDER BY url')).map(r => r.titulo), ["uno #1", "tres #3"]);
    ok("ciclo: el historial anota la fila que falló y el resumen", recsL[0].ok && recsL[0].steps.some(s => s.status === "error" && /\(fila 2\)/.test(s.error ?? "")) && recsL[0].steps.some(s => /1 de 3 filas fallaron/.test(s.output ?? "")), JSON.stringify(recsL[0].steps.map(s => [s.id, s.status, (s.output ?? s.error ?? "").slice(0, 40)])));
    const tr = await rL.test(tplL);
    ok("prueba del editor: el ciclo corre solo 2 vueltas y no escribe", tr.ok && tr.steps.filter(s => s.id === "s2").length === 2 && tr.steps.filter(s => s.id === "s5").every(s => s.skipped), JSON.stringify(tr.steps.map(s => [s.id, s.skipped ? "omitida" : s.status])));
    rL.dispose();

    const lh = linkedinHeaders("TOK", undefined, new Date(Date.UTC(2026, 10, 16)));
    eq("LinkedIn: versión del mes anterior y cabeceras", [lh["linkedin-version"], lh["x-restli-protocol-version"], lh.authorization], ["202610", "2.0.0", "Bearer TOK"]);
    const lp = buildLinkedInPost("urn:li:person:abc", "hola", "urn:li:image:1");
    eq("LinkedIn: cuerpo de la publicación", [lp.author, lp.commentary, lp.visibility, lp.lifecycleState, lp.distribution.feedDistribution, lp.content?.media.id], ["urn:li:person:abc", "hola", "PUBLIC", "PUBLISHED", "MAIN_FEED", "urn:li:image:1"]);
    ok("LinkedIn sin imagen no lleva content", !("content" in buildLinkedInPost("urn:li:person:abc", "x".repeat(4000))) && buildLinkedInPost("a", "x".repeat(4000)).commentary.length === 3000);
  }

  console.log("filtro numérico y avisos");
  eq("parseNumber formatos", ["$ 9.990", "1.234,50", "0,99", "1,299.00", "0", "Gratis", "12.5"].map(parseNumber).map(n => (isNaN(n) ? "NaN" : n)), [9990, 1234.5, 0.99, 1299, 0, "NaN", 12.5]);
  const prods = JSON.stringify([{ producto: "A", precio: "$ 9.990" }, { producto: "B", precio: "$ 0" }, { producto: "C", precio: "0,50" }, { producto: "D", precio: "Agotado" }]);
  eq("filter precio < 1", runFilter({ id: "f", kind: "logic", title: "", op: "filter", rows: prods, field: "precio", cmp: "<", value: "1" } as never).map(r => r.producto), ["B", "C"]);
  eq("filter contains", runFilter({ id: "f", kind: "logic", title: "", op: "filter", rows: prods, field: "precio", cmp: "contains", value: "agot" } as never).map(r => r.producto), ["D"]);
  const wa = buildWhatsApp({ mode: "cloud", phoneId: "123" }, "TOK", "+56 9 1234 5678", "hola");
  eq("WhatsApp Cloud: url, número y cuerpo", [wa.url, wa.to, JSON.parse(wa.init.body).text.body, wa.init.headers.authorization], ["https://graph.facebook.com/v21.0/123/messages", "56912345678", "hola", "Bearer TOK"]);
  eq("WhatsApp webhook: cuerpo {to, message}", JSON.parse(buildWhatsApp({ mode: "webhook", url: "http://x/y" }, undefined, "56912345678", "hola").init.body), { to: "56912345678", message: "hola" });
  ok("WhatsApp rechaza número inválido", (() => { try { buildWhatsApp({ mode: "webhook", url: "http://x" }, undefined, "123", "x"); return false; } catch { return true; } })());
  ok("aviso por WhatsApp sin destinatario no valida", /le falta "to"/.test(validateFlow({ schema: "pradera.flow/1", id: "x", name: "X", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "s", kind: "notify", title: "n", message: "m", channel: "whatsapp" }] }) ?? ""));

  console.log("plantilla con varios flujos");
  const multi: FlowTemplate = { schema: "pradera.flow/1", id: "multi", name: "Multi", version: 1, vars: { WHATSAPP: { description: "A quién avisar" } }, steps: [], flows: [
    { id: "a", name: "Por horario", steps: [{ id: "t", kind: "trigger", title: "cada hora", trigger: "cron", cron: "0 * * * *" }, { id: "s1", kind: "logic", title: "dato", op: "set", value: [{ p: "0" }, { p: "5" }], saveAs: "filas" },
      { id: "s2", kind: "logic", title: "filtrar", op: "filter", rows: "{{steps.filas}}", field: "p", cmp: "<", value: "1", saveAs: "bajos" }, { id: "s3", kind: "notify", title: "wsp", message: "bajos {{steps.bajos}}", channel: "whatsapp", to: "{{vars.WHATSAPP}}", next: null },
      { id: "s4", kind: "notify", title: "no debe correr", message: "NUNCA" }] },
    { id: "b", name: "Al soltar", steps: [{ id: "t", kind: "trigger", title: "drop", trigger: "drop" }, { id: "s1", kind: "notify", title: "ok", message: "soltaron {{trigger.name}}" }] },
  ] };
  multi.steps = multi.flows![0].steps;
  eq("valida plantilla multi-flujo", validateFlow(multi), null);
  ok("rechaza flujo sin disparador", /flujo "B"/.test(validateFlow({ ...multi, flows: [multi.flows![0], { id: "b", name: "B", steps: [{ id: "s", kind: "notify", title: "x", message: "y" }] }] }) ?? ""));
  {
    const mb: Bot[] = [{ schema: "pradera.bot/1", id: "m1", name: "Tako", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "fake", vars: { WHATSAPP: "56911112222" }, template: { id: "multi", version: 1 } }];
    const sent: string[] = [], ev: RunEvent[] = [], ch = new EventEmitter<void>();
    const st = { get bots() { return mb; }, bot: (id: string) => mb.find(b => b.id === id), template: () => multi, onChange: ch.event, plainVars: () => ({ WHATSAPP: "56911112222" }), resolveVars: async () => ({ WHATSAPP: "56911112222" }), setLastRun: async () => {} };
    const fakeNotifier = { whatsapp: async (to: string, msg: string) => { sent.push(`${to}|${msg}`); return "ok"; }, email: async () => "ok" };
    const r2 = new FlowRunner(st as never, { run: async () => "[]" } as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(tmp, "storage"), fakeNotifier as never);
    r2.onEvent(e => ev.push(e));
    const before = shown.length;
    await r2.run("m1", { type: "manual" }, "a");
    eq("flujo A: filtra y avisa por WhatsApp al número de la entrada", sent, ['56911112222|Tako: bajos [{"p":"0"}]']);
    ok("next:null corta el flujo", !shown.slice(before).some(x => x.includes("NUNCA")));
    eq("run:start nombra el flujo", (ev.find(e => e.type === "run:start") as { flow?: string }).flow, "Por horario");
    const lf = path.join(tmp, "x.txt"); await fs.writeFile(lf, "x");
    await r2.run("m1", { type: "drop", file: lf });
    ok("un archivo soltado elige el flujo que espera archivos", shown.some(x => x.includes("soltaron x.txt")));
    r2.dispose();
  }

  console.log("motor: flujo completo");
  const inbox = path.join(tmp, "entrada"), done = path.join(tmp, "procesados") + path.sep, xlsx = path.join(tmp, "datos.xlsx");
  const tpl: FlowTemplate = { schema: "pradera.flow/1", id: "e2e", name: "E2E", version: 1, vars: { ENTRADA: { default: inbox } }, steps: [
    { id: "t", kind: "trigger", title: "llega", trigger: "folder", path: "{{vars.ENTRADA}}", pattern: "*.txt" },
    { id: "s1", kind: "fs", title: "leer", op: "read", path: "{{trigger.file}}", saveAs: "texto" },
    { id: "s2", kind: "ai", title: "extraer", prompt: "extrae: {{steps.texto}}", memory: { name: "e2e", mode: "use" }, saveAs: "datos" },
    { id: "s3", kind: "excel", title: "anotar", op: "append", path: xlsx, sheet: "H", rows: "{{steps.datos}}" },
    { id: "s4", kind: "logic", title: "¿hay datos?", op: "if", expr: "{{steps.datos}}", then: "s5", else: null },
    { id: "s5", kind: "fs", title: "archivar", op: "move", path: "{{trigger.file}}", to: done },
    { id: "s6", kind: "notify", title: "avisar", message: "listo {{trigger.name}}" },
  ] };
  eq("la plantilla e2e valida", validateFlow(tpl), null);
  const bots: Bot[] = [{ schema: "pradera.bot/1", id: "b1", name: "Bolt", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "fake", vars: {}, template: { id: "e2e", version: 1 } }];
  const change = new EventEmitter<void>(); const lastRuns: Record<string, unknown> = {}; const prompts: string[] = [];
  const store = { get bots() { return bots; }, bot: (id: string) => bots.find(b => b.id === id), template: () => tpl, onChange: change.event,
    plainVars: () => ({ ENTRADA: inbox }), resolveVars: async () => ({ ENTRADA: inbox, CLAVE: "pedido 42" }), setLastRun: async (id: string, r: unknown) => { lastRuns[id] = r; },
    addRun: async (r: RunRecord) => { recs.push(r); }, secretValues: () => ["pedido 42"] };
  const recs: RunRecord[] = [];
  const conns = { run: async (_id: string, prompt: string) => { prompts.push(prompt); return JSON.stringify([{ archivo: "x", total: 1200 }]); } };
  const runner = new FlowRunner(store as never, conns as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(tmp, "storage"));
  const events: RunEvent[] = []; runner.onEvent(e => events.push(e));
  const ended = () => new Promise<RunEvent>(res => { const d = runner.onEvent(e => { if (e.type === "run:end") { d.dispose(); res(e); } }); });

  let end = ended();
  await fs.writeFile(path.join(inbox, "pedido.txt"), "pedido 42");           // llega un archivo a la carpeta vigilada
  let e = await Promise.race([end, new Promise<null>(r => setTimeout(() => r(null), 15000))]);
  ok("trigger de carpeta dispara y termina bien", e && e.type === "run:end" && e.ok, JSON.stringify(e) + shown.join("|"));
  const start = events.find(x => x.type === "run:start") as Extract<RunEvent, { type: "run:start" }>;
  eq("run:start trae trigger y archivo", [start?.trigger, start?.file], ["folder", "pedido.txt"]);
  ok("la IA recibió el contenido del archivo (payload)", prompts[0]?.includes("pedido 42"), prompts[0]);
  ok("el archivo quedó archivado", await fs.access(path.join(done, "pedido.txt")).then(() => true, () => false));
  eq("Excel con la fila extraída", (await runExcel({ id: "x", kind: "excel", title: "", op: "read", path: xlsx, sheet: "H" } as never, env) as Array<{ total: number }>).map(r => r.total), [1200]);
  ok("notify interpoló el payload", shown.some(s => s.includes("listo pedido.txt")), shown.join("|"));
  eq("queda registro de última ejecución", [(lastRuns.b1 as { ok: boolean }).ok, (lastRuns.b1 as { trigger: string }).trigger], [true, "folder"]);

  const r0 = recs[0];
  eq("historial: una fila por tarjeta ejecutada, todas ok", [r0?.ok, r0?.trigger, r0?.file, r0?.steps.map(s => s.status).join(",")], [true, "folder", "pedido.txt", "ok,ok,ok,ok,ok,ok,ok"]);
  ok("historial: guarda lo que trajo cada tarjeta", r0?.steps[2].output?.includes('"total": 1200') && r0.steps[2].saveAs === "datos", JSON.stringify(r0?.steps[2]));
  ok("historial: el si anota por dónde siguió", /sigue en "archivar"/.test(r0?.steps[4].output ?? ""), r0?.steps[4].output);
  ok("historial: los valores secretos se ocultan", r0?.steps[1].output === "••••" && !JSON.stringify(r0).includes("pedido 42"), r0?.steps[1].output);
  eq("preview recorta salidas largas", [preview("x".repeat(7000), []).truncated, preview("x".repeat(7000), []).output?.length], [true, 6000]);

  const loose = path.join(tmp, "suelto.txt"); await fs.writeFile(loose, "arrastrado");
  end = ended(); await runner.run("b1", { type: "drop", file: loose }); e = await end;
  ok("archivo arrastrado corre con su payload", e.type === "run:end" && e.ok && prompts.at(-1)!.includes("arrastrado"));

  bots[0] = { ...bots[0], asleep: true }; change.fire();                    // dormir = deja de vigilar
  const before = events.length;
  await fs.writeFile(path.join(inbox, "otro.txt"), "no debería correr");
  await new Promise(r => setTimeout(r, 2500));
  eq("bot dormido ignora la carpeta", events.length, before);
  end = ended(); await runner.run("b1", { type: "manual" }); e = await end;
  ok("bot dormido sí corre a mano (y falla limpio sin archivo)", e.type === "run:end" && !e.ok);
  runner.dispose();


}

export async function baseVideoTests(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  const env: ModuleEnv = { storageDir: path.join(tmp, "storage"), workspaceDir: tmp, log: () => {}, llm: async () => "[]" };
  // (estas dos las armaba la parte del motor; el video por código las usa para el contrato del agente)
  const skills = await loadSkills(path.join(root, "skills"), path.join(tmp, "no-existe"));
  const contract = buildContract({ mcpLines: [], skills: skills.map(s => ({ name: s.name, description: s.description, body: s.id === "correo" ? s.body : undefined })), facts: ["usa Gmail"], context: {}, templates: [], bots: [] });
  console.log("video por código");
  {
    const vtpl = JSON.parse(await fs.readFile(path.join(root, "templates", "video-noticia.flow.json"), "utf8")) as FlowTemplate;
    eq("la plantilla video-noticia valida", validateFlow(vtpl), null);
    ok("video-noticia: guion por IA → video texto-cinetico → aviso", vtpl.steps.map(s => s.kind).join(">") === "trigger>llm>video>notify" && (vtpl.steps[2] as unknown as { scene: string }).scene === "texto-cinetico" && !!vtpl.vars?.TEMA);
    ok("tarjeta video sin path no valida", /le falta "path"/.test(validateFlow({ schema: "pradera.flow/1", id: "x", name: "X", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "s", kind: "video", title: "v", scene: "texto-cinetico" }] }) ?? ""));
    ok("el contrato manda a consultar las tarjetas bajo demanda y catalogoTarjeta(kind) responde para CADA tipo de tarjeta del catálogo (sustituye a los textos inline que ya no están en el contrato)", /catalogo_de_tarjetas/.test(contract) && [...new Set(CARDS.map(c => c.kind))].every(k => catalogoTarjeta(k).startsWith(`[{"kind":"${k}"`)), [...new Set(CARDS.map(c => c.kind))].filter(k => !catalogoTarjeta(k).startsWith(`[{"kind":"${k}"`)).join(","));
    ok("el contrato del agente explica la tarjeta video", /- video\s+\{scene/.test(MODULE_CATALOG) && MODULE_CATALOG.includes("texto-cinetico") && /scene/.test(catalogoTarjeta("video")));
    ok("la skill de video calza con el pedido", matchSkills(skills, "hazme un video corto con este guion").some(s => s.id === "video"));
    const vcard = CARDS.find(c => c.kind === "video");
    ok("catálogo: tarjeta Renderizar video en Inteligencia, marcada como escritura", vcard?.label === "Renderizar video" && vcard.group === "Inteligencia" && vcard.writes === true && vcard.fields.some(f => f.key === "scene" && f.type === "select" && f.options?.length === 6));
    for (const n of VIDEO_SCENES) ok("existe la escena de fábrica " + n, await fs.stat(path.join(root, "media", "video", "escenas", n + ".html")).then(() => true, () => false));

    const vdir = path.join(tmp, "video");
    const reject = async (p: Promise<unknown>) => p.then(() => "", e => String((e as Error).message));
    ok("tope de duración: más de 120 s se rechaza", /120 s/.test(await reject(renderVideo({ scene: "texto-cinetico", out: path.join(vdir, "x.mp4"), seconds: 121 }))));
    ok("tope de cadencia: más de 60 fps se rechaza", /entre 1 y 60/.test(await reject(renderVideo({ scene: "texto-cinetico", out: path.join(vdir, "x.mp4"), fps: 90 }))));
    ok("navegador inexistente: error claro", /No existe el navegador indicado/.test(await reject(renderVideo({ scene: "texto-cinetico", out: path.join(vdir, "x.mp4"), browser: path.join(tmp, "no-hay-chrome.exe") }))));

    if (!findBrowser()) console.log("  omitida  render de video: no hay Chrome ni Edge en este equipo");
    else {
      const mini = (flag: string) => '<!doctype html><html><body style="margin:0"><canvas id="stage"></canvas><script>var c=document.getElementById("stage"),g,R=PraderaVideo.rng(11),pts=[];for(var i=0;i<40;i++)pts.push([R(),R(),R()]);var NET="' + flag + '";'
        + 'window.pradera={duration:1,setup:async function(){g=c.getContext("2d");if(NET==="probar"){NET="bloqueada";try{await fetch("https://example.com/");NET="abierta"}catch(e){}await new Promise(function(r){var im=new Image();im.onload=function(){NET="abierta";r()};im.onerror=r;im.src="' + probeUrl + '";setTimeout(r,1500)})}},'
        + 'frame:function(t,i){g.fillStyle=NET==="bloqueada"?"#102030":"#ff0000";g.fillRect(0,0,c.width,c.height);for(var k=0;k<pts.length;k++){g.fillStyle=k%2?"#ffcf4a":"#7ad7ff";g.fillRect(pts[k][0]*c.width,((pts[k][1]+t*pts[k][2])%1)*c.height,14,14)}}};<\/script></body></html>';
      const probe = path.join(tmp, "secreto.png"); await fs.writeFile(probe, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
      const probeUrl = pathToFileURL(probe).href;
      const sizes: Array<[number, number]> = [];
      const a = await renderVideoDetailed({ scene: mini("bloqueada"), out: path.join(vdir, "a.mp4"), width: 320, height: 568, onProgress: (i, n) => sizes.push([i, n]) });
      const bytesA = await fs.readFile(a.path);
      ok("render: MP4 con cabecera ftyp y más de 2 KB", bytesA.subarray(4, 8).toString("latin1") === "ftyp" && bytesA.length > 2048 && a.bytes === bytesA.length, a.codec + " " + bytesA.length);
      eq("render: 30 cuadros de 320x568 por el camino de lienzo", [a.frames, a.width, a.height, a.mode, a.container], [30, 320, 568, "canvas", "mp4"]);
      ok("render: códec H.264 o VP9", /^(avc1|vp09)\./.test(a.codec), a.codec);
      ok("render: avisa el progreso hasta el último cuadro", sizes.length > 0 && sizes.at(-1)![0] === 30 && sizes.at(-1)![1] === 30, JSON.stringify(sizes.at(-1)));
      const b = await renderVideoDetailed({ scene: mini("bloqueada"), out: path.join(vdir, "b.mp4"), width: 320, height: 568 });
      eq("determinista: mismos píxeles crudos en 3 instantes", b.hashes, a.hashes);
      ok("determinista: huellas de 3 cuadros distintos", Object.keys(a.hashes).length === 3 && new Set(Object.values(a.hashes)).size === 3, JSON.stringify(a.hashes));
      console.log("  info  dos renders iguales byte a byte: " + (Buffer.compare(bytesA, await fs.readFile(b.path)) === 0 ? "sí" : "no"));
      const net = await renderVideoDetailed({ scene: mini("probar"), out: path.join(vdir, "net.mp4"), width: 320, height: 568 });
      eq("aislada: la escena no llega a la red ni a otros archivos del disco", net.hashes, a.hashes);
      ok("no deja archivos temporales junto al video", (await fs.readdir(vdir)).every(f => f.endsWith(".mp4")), (await fs.readdir(vdir)).join(","));

      const noFrame = await reject(renderVideo({ scene: "<!doctype html><html><body><canvas id=stage></canvas><script>window.pradera={duration:1}<\/script></body></html>", out: path.join(vdir, "malo.mp4"), width: 320, height: 568 }));
      ok("error claro si la escena no define window.pradera.frame", /no define window\.pradera\.frame/.test(noFrame), noFrame);
      const boom = await reject(renderVideo({ scene: "<!doctype html><html><body><canvas id=stage></canvas><script>noExiste()<\/script></body></html>", out: path.join(vdir, "malo.mp4"), width: 320, height: 568 }));
      ok("si el script de la escena revienta, el error lo dice", /noExiste/.test(boom), boom);
      ok("un render fallido no deja archivo", !(await fs.readdir(vdir)).some(f => f.startsWith("malo")));

      const dom = await renderVideoDetailed({ scene: '<!doctype html><html><body style="margin:0;background:#123"><div id="d" style="position:absolute;top:20px;width:30px;height:30px;background:#fc4"></div><script>window.pradera={duration:0.4,frame:function(t){document.getElementById("d").style.left=(t*200)+"px"}}<\/script></body></html>', out: path.join(vdir, "dom.mp4"), width: 160, height: 284, fps: 10 });
      eq("escena en DOM: camino lento por capturas", [dom.mode, dom.frames], ["dom", 4]);

      const skill = skills.find(s => s.id === "video")?.body.match(/```html\r?\n([\s\S]*?)```/)?.[1] ?? "";
      const ex = skill ? await renderVideoDetailed({ scene: skill, out: path.join(vdir, "ejemplo.mp4"), width: 270, height: 480, fps: 10 }) : undefined;
      ok("el ejemplo de la skill de video se renderiza tal cual", ex?.frames === 90 && ex.seconds === 9, JSON.stringify(ex ?? "sin ejemplo"));
      for (const n of VIDEO_SCENES) {
        if (n === "guion") {      // el guion trae su propia duración y tamaño: se prueba con un guion de muestra
          const r = await renderVideoDetailed({ scene: n, out: path.join(vdir, n + ".mp4"), width: 270, fps: 10, params: { guion: { estilo: "bloque-grande", escenas: [{ formato: "bloque", dur: 2.5, datos: { texto: "Hola *mundo*" } }] } } });
          ok("plantilla " + n + " se renderiza", r.frames === 25 && r.bytes > 2048 && r.mode === "canvas" && r.height === 480, JSON.stringify(r));
          continue;
        }
        const r = await renderVideoDetailed({ scene: n, out: path.join(vdir, n + ".mp4"), width: 270, height: 480, fps: 10, seconds: 2 });
        ok("plantilla " + n + " se renderiza", r.frames === 20 && r.bytes > 2048, JSON.stringify(r));
      }
      {   // la tarjeta dentro de un flujo real: guion de la IA → video → aviso; y la prueba del editor se la salta
        const vout = path.join(vdir, "flujo.mp4");
        const vt: FlowTemplate = { schema: "pradera.flow/1", id: "vid", name: "Vid", version: 1, steps: [
          { id: "t", kind: "trigger", title: "a mano", trigger: "manual" },
          { id: "s1", kind: "llm", title: "guion", prompt: "guion", saveAs: "guion" },
          { id: "s2", kind: "video", title: "video", scene: "texto-cinetico", params: { lineas: "{{steps.guion}}" }, seconds: 1, fps: 10, width: 270, height: 480, path: vout, saveAs: "video" },
          { id: "s3", kind: "notify", title: "avisar", message: "Video listo: {{steps.video}}" },
        ] };
        eq("la plantilla con video valida", validateFlow(vt), null);
        const vbots: Bot[] = [{ schema: "pradera.bot/1", id: "v1", name: "Cine", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "fake", vars: {}, template: { id: "vid", version: 1 } }];
        const vstore = { get bots() { return vbots; }, bot: (id: string) => vbots.find(x => x.id === id), template: () => vt, onChange: new EventEmitter<void>().event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async () => {}, secretValues: () => [] };
        const vr = new FlowRunner(vstore as never, { run: async () => '["Hola *mundo*", "Esto es una *prueba*"]' } as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(tmp, "storage"));
        const dry = await vr.test(vt);
        ok("prueba del editor: la tarjeta video se salta y no escribe nada", dry.ok && !(await fs.stat(vout).then(() => true, () => false)), JSON.stringify(dry).slice(0, 300));
        const fin = new Promise<RunEvent>(res => { const d = vr.onEvent(ev => { if (ev.type === "run:end") { d.dispose(); res(ev); } }); });
        await vr.run("v1", { type: "manual" }); const ve = await fin;
        const made = await fs.readFile(vout).catch(() => Buffer.alloc(0));
        ok("flujo real: la tarjeta video deja el MP4 y pasa la ruta al aviso", ve.type === "run:end" && ve.ok && made.subarray(4, 8).toString("latin1") === "ftyp" && shown.some(x => x.includes("Video listo: " + vout)), JSON.stringify(ve) + " " + made.length);
        vr.dispose();
      }
      const s1 = await renderVideoDetailed({ scene: "camara-pixel", out: path.join(vdir, "s1.mp4"), width: 270, height: 480, fps: 5, seconds: 2, params: { semilla: 21 } });
      const s2 = await renderVideoDetailed({ scene: "camara-pixel", out: path.join(vdir, "s2.mp4"), width: 270, height: 480, fps: 5, seconds: 2, params: '{"semilla":21}' });
      const s3 = await renderVideoDetailed({ scene: "camara-pixel", out: path.join(vdir, "s3.mp4"), width: 270, height: 480, fps: 5, seconds: 2, params: { semilla: 22 } });
      ok("camara-pixel: misma semilla = mismos píxeles; otra semilla = otro dibujo", JSON.stringify(s1.hashes) === JSON.stringify(s2.hashes) && JSON.stringify(s1.hashes) !== JSON.stringify(s3.hashes), JSON.stringify([s1.hashes, s3.hashes]));
    }
  }

}

export async function baseKbTests(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  const env: ModuleEnv = { storageDir: path.join(tmp, "storage"), workspaceDir: tmp, log: () => {}, llm: async () => "[]" };
  console.log("base de conocimiento");
  {
    const kdir = path.join(tmp, "kb"), wasm = path.join(root, "node_modules", "sql.js", "dist");
    await fs.mkdir(path.join(kdir, "sub"), { recursive: true });
    const mem = new Map<string, unknown>(), sec = new Map<string, string>();
    const kctx = { globalStorageUri: { fsPath: path.join(tmp, "kbstore") }, globalState: { get: (k: string, d: unknown) => (mem.has(k) ? mem.get(k) : d), update: async (k: string, v: unknown) => void mem.set(k, v) }, secrets: { get: async (k: string) => sec.get(k), store: async (k: string, v: string) => void sec.set(k, v), delete: async (k: string) => void sec.delete(k) } };
    const kdbs = new Databases(kctx as never, wasm);
    const prompts: string[] = [];
    // embeddings de mentira: una dimensión por tema, así el coseno ordena por tema y no por palabras
    const TEMAS = [/pago|plazo|multa|contrato|factura/g, /frio|temperatura|camara|grados|congelad|helad/g, /precio|harina|proveedor|producto/g, /inventario|pedido|bodega/g];
    const fakeEmbed = async (texts: string[]) => texts.map(t => { const n = normalize(t); return TEMAS.map(re => (n.match(re) ?? []).length + 0.01); });
    const kenv: KbEnv = { ...env, dbs: kdbs, llm: async (_e, p) => { prompts.push(p); return "El plazo de pago es de treinta días corridos [1]."; }, embed: fakeEmbed };
    const kb = (s: Record<string, unknown>, e: KbEnv = kenv) => runKb({ id: "k", kind: "kb", title: "", ocr: "never", ...s } as never, e);   // el OCR se prueba aparte (test/ocr.ts)
    const rejects = (p: Promise<unknown>) => p.then(() => "", e => String((e as Error).message ?? e));

    // ---- documentos reales de distinto tipo
    const clausulas = Array.from({ length: 70 }, (_, i) => `Cláusula ${i + 1}: las partes acuerdan revisar el punto ${i + 1} del anexo técnico cada trimestre.`).join("\n");
    await runPdf({ id: "p", kind: "pdf", title: "", op: "create", path: path.join(kdir, "contrato.pdf"), heading: "Contrato de suministro",
      text: `El plazo de pago es de treinta días corridos desde la recepción de la factura.\nLa garantía del camión refrigerado cubre 24 meses.\n${clausulas}\nLa multa por atraso en la entrega es de 2 UF por día.` } as never, env);
    await runWord({ id: "w", kind: "word", title: "", op: "create", path: path.join(kdir, "manual.docx"), heading: "Manual de bodega", text: "# Cámara de frío\nLa temperatura de la cámara de frío debe mantenerse entre 2 y 5 grados.\n- Revisar el termómetro cada mañana\n# Recepción\nTodo pallet se pesa antes de entrar." } as never, env);
    await runExcel({ id: "x", kind: "excel", title: "", op: "write", path: path.join(kdir, "precios.xlsx"), sheet: "Lista", rows: JSON.stringify([{ Producto: "Harina integral", Precio: 1290, Proveedor: "Molinos del Sur" }, { Producto: "Azúcar flor", Precio: 990, Proveedor: "Dulce Ltda" }]) } as never, env);
    const notas = (dia: string) => `## Inventario\n\nLa revisión del inventario se hace cada ${dia} a primera hora.\n\n## Despacho\n\nLa entrega de pedidos urgentes sale antes del mediodía.\n`;
    await fs.writeFile(path.join(kdir, "notas.md"), notas("lunes"));
    await fs.writeFile(path.join(kdir, "pagina.html"), '<html><head><style>p{color:red}</style></head><body><nav>menu principal</nav><main><h1>Política de devoluciones</h1><p>Las devoluciones se aceptan hasta 10 días después de la compra.</p></main><script>var x = "no debe aparecer";</script></body></html>');
    await fs.writeFile(path.join(kdir, "sub", "clientes.csv"), "cliente;ciudad;deuda\nPanadería Ñuñoa;Santiago;150000\n\"Almacén \"\"El Sol\"\"\";Talca;0\n");
    const raro = `Texto con "comillas dobles", 'simples' y esto: '; DROP TABLE conocimiento_trozos; -- fin. Los pedidos de entrega, urgentes o no, se anotan.`;
    await fs.writeFile(path.join(kdir, "raro.txt"), raro);
    await fs.writeFile(path.join(kdir, "roto.pdf"), "%PDF-1.4\nesto no es un pdf de verdad\n");
    { const d = await PDFDocument.create(); d.addPage([300, 300]); d.addPage([300, 300]); await fs.writeFile(path.join(kdir, "escaneado.pdf"), await d.save()); }

    // ---- leer documento
    const rPdf = await kb({ op: "read", path: path.join(kdir, "contrato.pdf") }) as KbDoc;
    ok("leer PDF: texto, páginas y dónde empieza cada una", rPdf.tipo === "pdf" && (rPdf.paginas ?? 0) >= 2 && rPdf.texto.includes("plazo de pago") && rPdf.texto.includes("2 UF") && rPdf.caracteres === rPdf.texto.length && rPdf.inicio_paginas?.length === rPdf.paginas, JSON.stringify([rPdf.paginas, rPdf.caracteres]));
    const rDocx = await kb({ op: "read", path: path.join(kdir, "manual.docx") }) as KbDoc;
    ok("leer Word", rDocx.tipo === "docx" && rDocx.texto.includes("cámara de frío debe mantenerse entre 2 y 5 grados"), rDocx.texto.slice(0, 80));
    const rXlsx = await kb({ op: "read", path: path.join(kdir, "precios.xlsx") }) as KbDoc;
    ok("leer Excel: cada fila con el nombre de sus columnas, por hoja", rXlsx.texto.includes("# Hoja: Lista") && rXlsx.texto.includes("Producto: Harina integral | Precio: 1290 | Proveedor: Molinos del Sur"), rXlsx.texto);
    const rCsv = await kb({ op: "read", path: path.join(kdir, "sub", "clientes.csv") }) as KbDoc;
    ok("leer CSV con ; y comillas", rCsv.texto.includes("cliente: Panadería Ñuñoa | ciudad: Santiago | deuda: 150000") && rCsv.texto.includes('cliente: Almacén "El Sol" | ciudad: Talca'), rCsv.texto);
    const rHtml = await kb({ op: "read", path: path.join(kdir, "pagina.html") }) as KbDoc;
    ok("leer HTML: texto legible, sin menú, estilos ni scripts", rHtml.texto.includes("Política de devoluciones") && rHtml.texto.includes("10 días") && !/no debe aparecer|menu principal|color:red/.test(rHtml.texto), rHtml.texto);
    ok("leer Markdown", ((await kb({ op: "read", path: path.join(kdir, "notas.md") })) as KbDoc).texto.includes("cada lunes"));
    const rScan = await kb({ op: "read", path: path.join(kdir, "escaneado.pdf") }) as KbDoc;
    eq("PDF sin texto no revienta: texto vacío y aviso", [rScan.texto, rScan.aviso, rScan.paginas], ["", "sin texto: parece escaneado (necesita OCR)", 2]);
    await fs.writeFile(path.join(tmp, "latin.txt"), Buffer.from("El camión llegó este año", "latin1"));
    eq("texto antiguo de Windows (Latin-1) conserva las tildes", ((await kb({ op: "read", path: path.join(tmp, "latin.txt") })) as KbDoc).texto, "El camión llegó este año");
    { const z = new JSZip(); z.file("ppt/slides/slide2.xml", "<p:sld><a:p><a:r><a:t>Metas 2027</a:t></a:r></a:p></p:sld>"); z.file("ppt/slides/slide1.xml", "<p:sld><a:p><a:r><a:t>Ventas &amp; </a:t></a:r><a:r><a:t>costos</a:t></a:r></a:p><a:p><a:r><a:t>Resumen del año</a:t></a:r></a:p></p:sld>");
      await fs.writeFile(path.join(tmp, "deck.pptx"), await z.generateAsync({ type: "nodebuffer" })); }
    const rPpt = await kb({ op: "read", path: path.join(tmp, "deck.pptx") }) as KbDoc;
    eq("leer PowerPoint: texto por lámina, en orden", [rPpt.paginas, rPpt.texto], [2, "Ventas & costos\nResumen del año\n\nMetas 2027"]);
    await fs.writeFile(path.join(tmp, "grande.txt"), "palabra ".repeat(160_000));
    ok("tope de tamaño con mensaje claro", /pesa 1\.2 MB y el tope es 1 MB/.test(await rejects(kb({ op: "read", path: path.join(tmp, "grande.txt"), maxMb: 1 }))));
    ok("archivo corrupto: error (no texto vacío)", (await rejects(kb({ op: "read", path: path.join(kdir, "roto.pdf") }))).length > 0);
    ok("archivo que no existe: error claro", /No encuentro el archivo/.test(await rejects(kb({ op: "read", path: path.join(kdir, "nada.pdf") }))));

    // ---- partir en trozos
    const parrafos = Array.from({ length: 40 }, (_, i) => Array.from({ length: 3 + (i % 5) }, (_, j) => `Esta es la oración número ${j + 1} del párrafo ${i + 1}, con información útil sobre la operación.`).join(" ")).join("\n\n");
    const cs = chunkText(parrafos, { size: 600, overlap: 80 });
    const wsAt = (t: string, i: number) => i < 0 || i >= t.length || /\s/.test(t[i]);
    const sane = (t: string, list: KbChunk[], size: number, overlap: number) => list.every((c, i) => c.n === i + 1 && c.texto.length <= size && c.texto === t.slice(c.inicio, c.fin) && wsAt(t, c.inicio - 1) && wsAt(t, c.fin)
      && (i === 0 || (list[i - 1].fin - c.inicio <= overlap && c.inicio > list[i - 1].inicio && c.inicio <= list[i - 1].fin + 2)));
    ok("trozos: tamaño tope, texto = texto[inicio..fin], sin cortar palabras, solape acotado y sin huecos", cs.length > 10 && sane(parrafos, cs, 600, 80), `${cs.length} trozos`);
    ok("trozos: con solapamiento, cada trozo repite el final del anterior", cs.slice(1).some((c, i) => c.inicio < cs[i].fin) && chunkText(parrafos, { size: 600, overlap: 0 }).every((c, i, a) => i === 0 || c.inicio >= a[i - 1].fin));
    eq("trozos: mismo texto → mismos trozos", chunkText(parrafos, { size: 600, overlap: 80 }), cs);
    ok("trozos: respeta párrafos (cuando caben, terminan en fin de párrafo u oración)", cs.every(c => /[.]$/.test(c.texto)));
    const enorme = Array.from({ length: 120 }, (_, i) => `Frase ${i + 1} de un párrafo sin saltos de línea que sigue y sigue.`).join(" ");
    const ce = chunkText(enorme, { size: 500, overlap: 60 });
    ok("trozos: un párrafo enorme se subdivide por oraciones", ce.length > 10 && sane(enorme, ce, 500, 60) && ce.every(c => c.texto.endsWith(".")), `${ce.length}`);
    const sinPuntos = Array.from({ length: 900 }, (_, i) => `palabra${i}`).join(" ");
    const cw = chunkText(sinPuntos, { size: 300, overlap: 40 });
    ok("trozos: texto sin puntuación se corta entre palabras", cw.length > 20 && sane(sinPuntos, cw, 300, 40) && cw.every(c => c.texto.split(" ").every(w => /^palabra\d+$/.test(w))));
    eq("trozos: por defecto ~1200 y texto corto = un trozo", [chunkText("x ".repeat(3000)).every(c => c.texto.length <= 1200), chunkText("Hola mundo."), chunkText("")], [true, [{ n: 1, texto: "Hola mundo.", inicio: 0, fin: 11 }], []]);
    const cPdf = await kb({ op: "chunk", text: JSON.stringify(rPdf), size: 700, overlap: 80 }) as KbChunk[];
    ok("trozos de un documento leído: llevan la página", cPdf.length > 3 && cPdf[0].pagina === 1 && (cPdf[cPdf.length - 1].pagina ?? 0) >= 2 && cPdf.some(c => c.texto.includes("2 UF") && (c.pagina ?? 0) >= 2), JSON.stringify(cPdf.map(c => c.pagina)));

    // ---- ingestar la carpeta
    const count = async (sql: string, p: unknown[] = []) => Number((await kdbs.query("pradera", sql, p))[0].n);
    const i1 = await kb({ op: "ingest", path: kdir, size: 400, overlap: 50 }) as IngestResult;
    eq("ingesta: 9 revisados, 8 nuevos, 1 sin texto, 1 con error", [i1.revisados, i1.nuevos, i1.actualizados, i1.sin_cambios, i1.quitados, i1.sin_texto, i1.errores.map(e => e.archivo), i1.total_documentos], [9, 8, 0, 0, 0, 1, ["roto.pdf"], 8]);
    ok("ingesta: el corrupto no detuvo al resto y trae su motivo", i1.errores[0].error.length > 3 && /no se pudo leer/.test(i1.resumen), i1.resumen);
    eq("ingesta: tablas creadas", (await kdbs.tables("pradera")).sort(), ["conocimiento_documentos", "conocimiento_trozos"]);
    eq("ingesta: conteos de las tablas calzan con el resumen", [await count("SELECT COUNT(*) AS n FROM conocimiento_documentos"), await count("SELECT COUNT(*) AS n FROM conocimiento_trozos"), await count("SELECT SUM(trozos) AS n FROM conocimiento_documentos")], [8, i1.trozos, i1.trozos]);
    ok("ingesta: trozos > documentos y total informado", i1.trozos > 12 && i1.total_trozos === i1.trozos, String(i1.trozos));
    const docs1 = await kdbs.query("pradera", "SELECT nombre, tipo, huella, caracteres, trozos, paginas, aviso, ruta, ingestado_el FROM conocimiento_documentos ORDER BY nombre");
    eq("ingesta: documentos con sus datos (subcarpeta incluida)", docs1.map(d => d.nombre), ["clientes.csv", "contrato.pdf", "escaneado.pdf", "manual.docx", "notas.md", "pagina.html", "precios.xlsx", "raro.txt"]);
    const scan = docs1.find(d => d.nombre === "escaneado.pdf")!, cont = docs1.find(d => d.nombre === "contrato.pdf")!;
    ok("ingesta: el escaneado queda registrado con aviso y 0 trozos; el PDF con páginas y huella", scan.trozos === 0 && /escaneado/.test(String(scan.aviso)) && Number(cont.paginas) >= 2 && /^[0-9a-f]{64}$/.test(String(cont.huella)) && cont.aviso === null && path.isAbsolute(String(cont.ruta)) && /^\d{4}-\d\d-\d\dT/.test(String(cont.ingestado_el)));
    eq("ingesta: texto con comillas y ; DROP TABLE se guarda intacto", (await kdbs.query("pradera", "SELECT t.texto FROM conocimiento_trozos t JOIN conocimiento_documentos d ON d.id = t.documento_id WHERE d.nombre = ? ORDER BY t.n", ["raro.txt"])).map(r => r.texto).join(" "), raro);
    ok("ingesta: los trozos del PDF guardan página, inicio y fin", (await kdbs.query("pradera", "SELECT pagina, inicio, fin, n FROM conocimiento_trozos WHERE texto LIKE ?", ["%2 UF%"])).every(r => Number(r.pagina) >= 2 && Number(r.fin) > Number(r.inicio)));
    const dbFile = path.join(tmp, "kbstore", "datos.sqlite"), m1 = (await fs.stat(dbFile)).mtimeMs;
    await new Promise(r => setTimeout(r, 30));
    const i2 = await kb({ op: "ingest", path: kdir, size: 400, overlap: 50 }) as IngestResult;
    eq("segunda pasada: 0 nuevos, todo sin cambios", [i2.nuevos, i2.actualizados, i2.sin_cambios, i2.quitados, i2.trozos, i2.total_documentos, i2.total_trozos], [0, 0, 8, 0, 0, 8, i1.trozos]);
    eq("segunda pasada: no reescribe el archivo de la base", (await fs.stat(dbFile)).mtimeMs, m1);
    await fs.writeFile(path.join(kdir, "notas.md"), notas("viernes") + "\n## Nuevo\n\nSe agregó un turno de noche para la cámara.\n");
    const i3 = await kb({ op: "ingest", path: kdir, size: 400, overlap: 50 }) as IngestResult;
    eq("archivo modificado: 1 actualizado", [i3.nuevos, i3.actualizados, i3.sin_cambios, i3.total_documentos], [0, 1, 7, 8]);
    const notasTxt = (await kdbs.query("pradera", "SELECT t.texto FROM conocimiento_trozos t JOIN conocimiento_documentos d ON d.id = t.documento_id WHERE d.nombre = ? ORDER BY t.n", ["notas.md"])).map(r => String(r.texto)).join("\n");
    ok("archivo modificado: sus trozos se reemplazan (no quedan los viejos)", notasTxt.includes("cada viernes") && notasTxt.includes("turno de noche") && !notasTxt.includes("lunes") && await count("SELECT COUNT(*) AS n FROM conocimiento_trozos WHERE busqueda LIKE ?", ["%lunes%"]) === 0);
    eq("archivo modificado: el total de trozos sigue calzando", await count("SELECT COUNT(*) AS n FROM conocimiento_trozos"), await count("SELECT SUM(trozos) AS n FROM conocimiento_documentos"));
    await fs.rm(path.join(kdir, "pagina.html"));
    const i4 = await kb({ op: "ingest", path: kdir, size: 400, overlap: 50 }) as IngestResult;
    eq("archivo borrado: 1 quitado, con sus trozos", [i4.quitados, i4.total_documentos, await count("SELECT COUNT(*) AS n FROM conocimiento_trozos WHERE busqueda LIKE ?", ["%devoluciones%"])], [1, 7, 0]);
    await fs.rm(path.join(kdir, "sub", "clientes.csv"));
    const i5 = await kb({ op: "ingest", path: kdir, size: 400, overlap: 50, purge: false }) as IngestResult;
    eq("archivo borrado con «no quitar»: queda marcado, no se borra", [i5.quitados, i5.total_documentos, (await kdbs.query("pradera", "SELECT aviso FROM conocimiento_documentos WHERE nombre = ?", ["clientes.csv"]))[0]?.aviso], [1, 7, "el archivo ya no está en la carpeta"]);
    const i6 = await kb({ op: "ingest", path: kdir, size: 400, overlap: 50, max: 1, base: "otra" }) as IngestResult;
    eq("tope por pasada: procesa 1 y deja el resto pendiente", [i6.nuevos, i6.pendientes, i6.total_documentos], [1, 6, 1]);
    ok("nombre de base inválido se rechaza", /inválido/.test(await rejects(kb({ op: "ingest", path: kdir, base: "x; DROP TABLE y" }))) && /inválido/.test(await rejects(kb({ op: "search", query: "a", base: "mi-base" }))));
    ok("carpeta que no existe: error claro", /No encuentro la carpeta/.test(await rejects(kb({ op: "ingest", path: path.join(tmp, "no-hay") }))));

    // ---- buscar
    type Hit = { documento: string; pagina: number | null; texto: string; puntaje: number; n: number; ruta: string };
    const find = async (query: string, extra: Record<string, unknown> = {}) => await kb({ op: "search", query, ...extra }) as Hit[];
    const h1 = await find("¿Cuál es el plazo de pago?");
    ok("buscar: el trozo correcto queda arriba, con documento, página y puntaje", h1[0]?.documento === "contrato.pdf" && h1[0].texto.includes("plazo de pago") && h1[0].pagina === 1 && h1[0].puntaje > 0 && h1.every((h, i) => i === 0 || h.puntaje <= h1[i - 1].puntaje), JSON.stringify(h1.slice(0, 2).map(h => [h.documento, h.puntaje])));
    const h2 = await find("garantia camion refrigerado");
    ok("buscar sin tildes encuentra texto con tildes", h2[0]?.documento === "contrato.pdf" && h2[0].texto.includes("garantía del camión"), JSON.stringify(h2[0]));
    const h3 = await find("CÁMARA DE FRÍO temperatura");
    ok("buscar con tildes y mayúsculas", h3[0]?.documento === "manual.docx" && /temperatura/.test(h3[0].texto), JSON.stringify(h3.map(h => h.documento)));
    const h4 = await find("entrega de pedidos urgentes");
    ok("buscar: la frase exacta gana a las mismas palabras desordenadas", h4.length >= 2 && h4[0].documento === "notas.md" && h4.some(h => h.documento === "raro.txt") && h4[0].puntaje > h4.find(h => h.documento === "raro.txt")!.puntaje, JSON.stringify(h4.map(h => [h.documento, h.puntaje])));
    ok("buscar: plural y singular", (await find("multas atrasos"))[0]?.texto.includes("multa por atraso"));
    ok("buscar en una planilla", (await find("precio harina integral"))[0]?.documento === "precios.xlsx");
    eq("buscar un término inexistente no devuelve nada", await find("xilofonista zzzqqq"), []);
    eq("buscar respeta el máximo", (await find("cláusula anexo técnico", { limit: 3 })).length, 3);
    ok("buscar texto con comillas y SQL dentro no rompe nada", (await find("'; DROP TABLE conocimiento_trozos; --"))[0]?.documento === "raro.txt" && (await kdbs.tables("pradera")).includes("conocimiento_trozos"));
    ok("buscar en una base que no existe: explica qué hacer", /Ingestar carpeta/.test(await rejects(kb({ op: "search", query: "x", base: "vacia" }))));

    // ---- preguntar
    const a1 = await kb({ op: "ask", question: "¿Cuál es el plazo de pago?" }) as { respuesta: string; fuentes: Array<{ n: number; documento: string; pagina: number | null; extracto: string }>; fuentes_texto: string };
    ok("preguntar: el prompt lleva los trozos correctos numerados y la regla de solo-documentos", prompts.length === 1 && prompts[0].includes("[1] contrato.pdf · página 1") && prompts[0].includes("plazo de pago es de treinta días") && /SOLO/.test(prompts[0]) && prompts[0].includes("Pregunta: ¿Cuál es el plazo de pago?"), prompts[0]?.slice(0, 300));
    ok("preguntar: respuesta con fuentes", a1.respuesta.includes("treinta días") && a1.fuentes[0].documento === "contrato.pdf" && a1.fuentes[0].n === 1 && a1.fuentes[0].pagina === 1 && a1.fuentes[0].extracto.includes("plazo de pago") && a1.fuentes_texto.startsWith("[1] contrato.pdf, página 1"), JSON.stringify(a1.fuentes[0]));
    const a2 = await kb({ op: "ask", question: "xilofonista zzzqqq" }) as { respuesta: string; fuentes: unknown[] };
    eq("preguntar sin resultados: no llama a la IA y lo dice", [prompts.length, a2.respuesta, a2.fuentes], [1, KB_NADA, []]);

    // ---- búsqueda por significado
    eq("coseno y empaquetado de vectores", [cosine([1, 0], [1, 0]), cosine([1, 0], [0, 1]), cosine([1, 2], [1, 2, 3]), Math.round(cosine([1, 1], [1, 0]) * 1000), [...unpackVector(packVector([0.5, -2, 3]))!]], [1, 0, 0, 707, [0.5, -2, 3]]);
    const s1 = await kb({ op: "ingest", path: kdir, size: 400, overlap: 50, base: "sem", embed: true }) as IngestResult;
    eq("ingesta con embeddings: cada trozo guarda su vector", [s1.nuevos, await count("SELECT COUNT(*) AS n FROM sem_trozos WHERE vector IS NULL"), await count("SELECT COUNT(*) AS n FROM sem_trozos") > 10], [6, 0, true]);
    eq("sin embeddings, una palabra que no está en los documentos no encuentra nada", await find("congelados helados", { base: "sem" }), []);
    const hs = await find("congelados helados", { base: "sem", embed: true }) as Array<Hit & { similitud: number }>;
    ok("con embeddings, el coseno trae y ordena por significado", hs[0]?.documento === "manual.docx" && hs[0].similitud > 0.9 && hs.every((h, i) => i === 0 || h.puntaje <= hs[i - 1].puntaje), JSON.stringify(hs.map(h => [h.documento, h.similitud])));
    const v1 = await kb({ op: "ingest", path: kdir, size: 400, overlap: 50, embed: true }) as IngestResult;
    eq("activar embeddings después: vectoriza lo ya ingestado sin releerlo", [v1.nuevos, v1.actualizados, v1.vectorizados > 10, await count("SELECT COUNT(*) AS n FROM conocimiento_trozos WHERE vector IS NULL")], [0, 0, true, 0]);
    {
      const realFetch = globalThis.fetch; const calls: Array<{ url: string; body: { model: string; input: string[] }; auth?: string }> = [];
      globalThis.fetch = (async (url: string, init: { body: string; headers: Record<string, string> }) => { calls.push({ url: String(url), body: JSON.parse(init.body), auth: init.headers.authorization });
        return new Response(JSON.stringify({ data: [{ index: 1, embedding: [0, 1] }, { index: 0, embedding: [1, 0] }] }), { status: 200 }); }) as never;
      try {
        mem.set("connections", [{ id: "ollama-local", name: "Ollama local", type: "cloud", provider: "openai", baseUrl: "http://localhost:11434/v1/", model: "llama3.1" }, { id: "fotos", name: "Fotos", type: "cloud", provider: "openai", kind: "image", model: "gpt-image-1" }]);
        const conns = new Connections(kctx as never);
        eq("embeddings: POST {base}/embeddings y vectores en el orden de los textos", [await conns.embed(undefined, ["a", "b"]), calls[0].url, calls[0].body, calls[0].auth], [[[1, 0], [0, 1]], "http://localhost:11434/v1/embeddings", { model: "nomic-embed-text", input: ["a", "b"] }, undefined]);
        ok("embeddings: una conexión de imágenes no sirve y se explica", /no sirve para la búsqueda por significado/.test(await rejects(conns.embed("fotos", ["a"]))));
        globalThis.fetch = (async () => new Response(JSON.stringify({ error: { message: "model not found" } }), { status: 404 })) as never;
        ok("embeddings: si falta el modelo en Ollama dice cómo bajarlo", /HTTP 404 model not found.*ollama pull nomic-embed-text/.test(await rejects(conns.embed(undefined, ["a"]))));
        mem.set("connections", []);
        const sinConn = await rejects(kb({ op: "ingest", path: kdir, base: "sinvec", embed: true }, { ...kenv, embed: (t, c, m) => new Connections(kctx as never).embed(c, t, m) }));
        ok("embeddings sin conexión: error claro que explica cómo activarla, y no se escribió nada", /necesita una conexión de IA/.test(sinConn) && /Tools y MCP/.test(sinConn) && /ollama pull nomic-embed-text/.test(sinConn) && !(await kdbs.tables("pradera")).includes("sinvec_documentos"), sinConn);
      } finally { globalThis.fetch = realFetch; }
    }

    // ---- la clase Databases: lote en una sola sesión
    const before = (await fs.stat(dbFile)).mtimeMs;
    eq("batch: varias lecturas en una sesión no reescriben el archivo", [await kdbs.batch("pradera", async db => (await db.query("SELECT COUNT(*) AS n FROM otra_documentos"))[0].n), (await fs.stat(dbFile)).mtimeMs], [1, before]);
    await kdbs.batch("pradera", async db => { await db.exec("CREATE TABLE lote (a INTEGER)"); await db.transaction(async () => { for (let i = 0; i < 50; i++) await db.exec("INSERT INTO lote (a) VALUES (?)", [i]); }); });
    ok("batch: una transacción que falla se deshace y no afecta lo anterior", /adrede/.test(await rejects(kdbs.batch("pradera", async db => { await db.exec("INSERT INTO lote (a) VALUES (?)", [100]); await db.transaction(async () => { await db.exec("DELETE FROM lote"); throw new Error("adrede"); }); }))) && await count("SELECT COUNT(*) AS n FROM lote") === 50);

    // ---- catálogo, contrato y motor
    const kcards = CARDS.filter(c => c.kind === "kb");
    eq("catálogo: 5 tarjetas de conocimiento; solo «Ingestar carpeta» escribe", [kcards.map(c => c.op).sort(), kcards.filter(c => c.writes).map(c => c.op), [...new Set(kcards.map(c => c.group))]], [["ask", "chunk", "ingest", "read", "search"], ["ingest"], ["Conocimiento"]]);
    const vf = (step: Record<string, unknown>) => validateFlow({ schema: "pradera.flow/1", id: "x", name: "X", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "s", kind: "kb", title: "k", ...step }] });
    eq("contrato: valida las tarjetas de conocimiento", [vf({ op: "ingest", path: "~/docs" }), /carpeta/.test(vf({ op: "ingest" }) ?? ""), /qué buscar/.test(vf({ op: "search" }) ?? ""), /pregunta/.test(vf({ op: "ask" }) ?? ""), /inválido/.test(vf({ op: "search", query: "a", base: "mi base" }) ?? ""), vf({ op: "ask", question: "a", base: "{{vars.BASE}}" }), /desconocida/.test(vf({ op: "borrar" }) ?? "")], [null, true, true, true, true, null, true]);
    const ktpl: FlowTemplate = { schema: "pradera.flow/1", id: "kk", name: "K", version: 1, steps: [
      { id: "t", kind: "trigger", title: "t", trigger: "manual" },
      { id: "s1", kind: "kb", title: "ingestar", op: "ingest", path: path.join(tmp, "kb-motor"), base: "motor", saveAs: "ingesta" },
      { id: "s2", kind: "kb", title: "buscar", op: "search", query: "{{vars.Q}}", base: "motor", limit: 2, saveAs: "hits" },
      { id: "s3", kind: "notify", title: "avisar", message: "{{steps.ingesta.nuevos}} nuevos · {{steps.hits.0.documento}}" },
    ] };
    await fs.mkdir(path.join(tmp, "kb-motor")); await fs.writeFile(path.join(tmp, "kb-motor", "uno.txt"), "El horario de atención es de nueve a seis.");
    const kch = new EventEmitter<void>();
    const kst = { get bots() { return []; }, bot: () => undefined, template: () => ktpl, onChange: kch.event, plainVars: () => ({ Q: "horario" }), resolveVars: async () => ({ Q: "horario" }), setLastRun: async () => {} };
    const kr = new FlowRunner(kst as never, { run: async () => "[]" } as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(tmp, "storage"), undefined, kdbs);
    const dry = await kr.test(ktpl, undefined, "s1");
    eq("prueba del editor: «Ingestar carpeta» se salta (escribe) y no crea tablas", [dry.steps.map(s => (s.skipped ? "omitida" : s.status)).join(","), (await kdbs.tables("pradera")).includes("motor_documentos")], ["ok,omitida", false]);
    await runKb({ id: "k", kind: "kb", title: "", op: "ingest", path: path.join(tmp, "kb-motor"), base: "motor" } as never, kenv);
    const dry2 = await kr.test(ktpl);
    eq("prueba del editor: buscar sí corre y entrega el documento", [dry2.ok, dry2.steps.map(s => (s.skipped ? "omitida" : s.status)).join(","), dry2.steps[3].output], [true, "ok,omitida,ok,ok", " nuevos · uno.txt"]);
    kr.dispose();
  }

}
