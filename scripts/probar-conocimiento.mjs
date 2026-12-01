// Prueba real de la base de conocimiento, de punta a punta y fuera del IDE:
//   node scripts/probar-conocimiento.mjs <carpeta> [--demo] [--limpio] ["consulta 1" "consulta 2" …]
// Ingesta la carpeta en una SQLite propia (<carpeta>-db/datos.sqlite), repite la pasada (debe salir "sin cambios") y corre búsquedas.
//   --demo    crea antes en <carpeta> un juego de documentos variados (PDF de varias páginas, Word, Excel, CSV, PowerPoint, Markdown, HTML, un txt grande y un PDF sin texto)
//   --limpio  borra la base antes de empezar (para medir una ingesta completa)
import { build } from "esbuild";
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs/promises";

const args = process.argv.slice(2), flags = new Set(args.filter(a => a.startsWith("--"))), rest = args.filter(a => !a.startsWith("--"));
if (!rest.length) { console.error('uso: node scripts/probar-conocimiento.mjs <carpeta> [--demo] [--limpio] ["consulta"…]'); process.exit(1); }
const dir = path.resolve(rest[0]), queries = rest.slice(1), store = `${dir}-db`;
const out = path.resolve("test/.out/kb-probar.cjs");
await build({
  stdin: { contents: 'export * from "./src/runner/kb"; export { Databases } from "./src/runner/db"; export { runPdf, runExcel } from "./src/runner/modules"; export { runWord } from "./src/runner/office";', resolveDir: process.cwd(), loader: "ts" },
  bundle: true, platform: "node", format: "cjs", outfile: out, logLevel: "error", alias: { vscode: "./test/vscode-stub.ts" }, external: ["pg-native", "cloudflare:sockets"],
});
const { runKb, Databases, runPdf, runExcel, runWord } = createRequire(import.meta.url)(out);
const env = { storageDir: store, workspaceDir: process.cwd(), log: s => console.log(s), llm: async () => "" };

if (flags.has("--demo")) {
  await fs.rm(dir, { recursive: true, force: true }); await fs.mkdir(path.join(dir, "contratos"), { recursive: true });
  const step = (kind, o) => ({ id: "x", kind, title: "", ...o });
  const temas = [
    ["Recepción de mercadería", "Cada pallet se pesa y se revisa contra la guía de despacho antes de ingresar a la bodega. Si faltan cajas se anota en la guía y se avisa al proveedor el mismo día."],
    ["Cadena de frío", "La cámara de frío se mantiene entre 2 y 5 grados. Los congelados van a menos 18 grados. Si la temperatura sube más de 30 minutos, el producto se aparta y se informa al jefe de turno."],
    ["Rotación de productos", "Se despacha primero lo que vence primero. Las etiquetas de vencimiento quedan hacia el pasillo. Una vez al mes se revisan los productos con menos de 30 días de vida útil."],
    ["Seguridad", "El uso de zapatos de seguridad y chaleco reflectante es obligatorio. La grúa horquilla solo la maneja personal con licencia clase D. Los pasillos deben quedar despejados al cierre."],
    ["Devoluciones", "Las devoluciones de clientes se reciben con boleta o factura hasta 10 días después de la compra. El producto abierto solo se acepta si viene con falla de origen."],
    ["Inventario", "El inventario general se hace el último sábado de cada trimestre. Las diferencias sobre el 2 por ciento se recuentan con otra persona antes de ajustar el sistema."],
  ];
  const largo = (n, seed) => Array.from({ length: n }, (_, i) => { const [t, p] = temas[(i + seed) % temas.length]; return `# ${i + 1}. ${t}\n${p}\nNota ${i + 1}: este punto se revisó en la auditoría interna número ${100 + i} y quedó sin observaciones.\n`; }).join("\n");
  await runPdf(step("pdf", { op: "create", path: path.join(dir, "manual-de-bodega.pdf"), heading: "Manual de operaciones de bodega", text: largo(60, 0) }), env);
  await runPdf(step("pdf", { op: "create", path: path.join(dir, "contratos", "contrato-arriendo-bodega.pdf"), heading: "Contrato de arriendo de bodega",
    text: `PRIMERO: El arrendador entrega en arriendo la bodega ubicada en Camino a Melipilla 1234, comuna de Maipú.\nSEGUNDO: La renta mensual es de 85 UF y se paga dentro de los primeros cinco días de cada mes.\nTERCERO: El contrato dura tres años y se renueva automáticamente por períodos de un año.\nCUARTO: La multa por atraso en el pago es de 0,5 UF por cada día de atraso.\nQUINTO: La garantía equivale a dos meses de renta y se devuelve dentro de 30 días desde la entrega de la bodega.\n${Array.from({ length: 90 }, (_, i) => `Cláusula adicional ${i + 1}: las partes revisarán el estado del inmueble el día ${1 + (i % 28)} de cada mes y dejarán constancia por escrito.`).join("\n")}\nÚLTIMO: Para todos los efectos legales las partes fijan su domicilio en la ciudad de Santiago.` }), env);
  await runPdf(step("pdf", { op: "create", path: path.join(dir, "contratos", "contrato-transporte.pdf"), heading: "Contrato de transporte refrigerado",
    text: `El transportista pone a disposición dos camiones refrigerados con capacidad de 12 toneladas cada uno.\nEl plazo de pago de cada factura es de 45 días corridos desde su recepción.\nLa garantía del equipo de frío del camión cubre 24 meses o 200.000 kilómetros.\n${Array.from({ length: 70 }, (_, i) => `Ruta ${i + 1}: salida desde la bodega central a las ${6 + (i % 10)}:00 con destino al local número ${i + 1}.`).join("\n")}` }), env);
  await runWord(step("word", { op: "create", path: path.join(dir, "politica-de-personal.docx"), heading: "Política de personal",
    text: "# Vacaciones\nCada trabajador tiene 15 días hábiles de vacaciones al año. Se piden con 30 días de anticipación al jefe directo.\n# Licencias médicas\nLa licencia médica se entrega dentro de los dos días hábiles siguientes a su emisión.\n# Horas extra\nLas horas extraordinarias se pagan con un recargo del 50 por ciento y requieren autorización previa por escrito.\n# Uniforme\n- Dos poleras y un polar por temporada\n- Zapatos de seguridad cada 12 meses" }), env);
  const productos = ["Harina integral", "Azúcar flor", "Arroz grado 1", "Aceite de maravilla", "Fideos espirales", "Lentejas", "Porotos negros", "Sal de mar", "Avena instantánea", "Leche en polvo"];
  await runExcel(step("excel", { op: "write", path: path.join(dir, "lista-de-precios.xlsx"), sheet: "Precios", rows: JSON.stringify(Array.from({ length: 400 }, (_, i) => ({ Código: `P-${1000 + i}`, Producto: `${productos[i % 10]} ${1 + (i % 5)} kg`, Proveedor: ["Molinos del Sur", "Dulce Ltda", "Granos Maule", "Distribuidora Ñuble"][i % 4], Precio: 990 + i * 37, Stock: (i * 13) % 250 }))) }), env);
  await fs.writeFile(path.join(dir, "clientes.csv"), "cliente;ciudad;contacto;deuda\n" + Array.from({ length: 150 }, (_, i) => `${["Panadería", "Almacén", "Minimarket", "Restaurante"][i % 4]} ${["Ñuñoa", "El Sol", "Los Aromos", "Doña Rosa", "San Pedro"][i % 5]} ${i + 1};${["Santiago", "Talca", "Rancagua", "Curicó"][i % 4]};contacto${i + 1}@ejemplo.cl;${(i * 7919) % 500000}`).join("\n") + "\n");
  await fs.writeFile(path.join(dir, "acta-reunion.md"), "# Acta de reunión de operaciones\n\n## Acuerdos\n\n- Se contratará un segundo turno de noche para la cámara de frío a partir de marzo.\n- El proveedor Granos Maule entregará los martes y jueves.\n- La entrega de pedidos urgentes saldrá antes del mediodía.\n\n## Pendientes\n\nCotizar un generador eléctrico de respaldo para la cámara de congelados. Responsable: jefatura de mantención.\n");
  await fs.writeFile(path.join(dir, "preguntas-frecuentes.html"), `<html><head><title>Preguntas frecuentes</title><style>body{font:14px sans-serif}</style></head><body><nav>Inicio | Catálogo | Contacto</nav><main><h1>Preguntas frecuentes</h1>${[["¿Cuál es el pedido mínimo?", "El pedido mínimo para despacho es de 50.000 pesos más IVA."], ["¿Despachan a regiones?", "Sí, despachamos entre Valparaíso y Ñuble con un recargo según la distancia."], ["¿Qué medios de pago aceptan?", "Transferencia, tarjeta de débito y crédito, y cheque al día para clientes con cuenta."]].map(([q, a]) => `<h2>${q}</h2><p>${a}</p>`).join("")}</main><script>console.log("esto no es contenido")</script></body></html>`);
  const frases = ["se recibió el camión del proveedor", "se despachó el pedido del cliente", "se ajustó el inventario del pasillo", "se registró la temperatura de la cámara", "se revisó el vencimiento del lote", "se reparó la grúa horquilla"];
  await fs.writeFile(path.join(dir, "bitacora-2026.txt"), Array.from({ length: 3200 }, (_, i) => `Día ${1 + (i % 365)}, turno ${1 + (i % 3)}: ${frases[i % 6]} número ${i + 1} sin novedades.${i % 40 === 0 ? "\n\nResumen semanal: operación normal, sin accidentes." : ""}${i === 1777 ? " Excepción: se cortó la luz durante 47 minutos y se activó el plan de contingencia de la cadena de frío." : ""}`).join("\n"));
  { const req = createRequire(import.meta.url), { PDFDocument, rgb } = req("pdf-lib"), JSZip = req("jszip");
    const d = await PDFDocument.create(); for (let i = 0; i < 3; i++) d.addPage([595, 842]).drawRectangle({ x: 60, y: 200, width: 470, height: 500, color: rgb(0.85, 0.85, 0.85) });   // "foto" de una hoja: sin texto
    await fs.writeFile(path.join(dir, "factura-escaneada.pdf"), await d.save());
    const z = new JSZip(); ["Resultados del año|Las ventas crecieron 18 por ciento respecto del año anterior", "Metas 2027|Abrir una segunda bodega en Rancagua|Bajar las mermas al 1 por ciento"].forEach((s, i) => z.file(`ppt/slides/slide${i + 1}.xml`, `<p:sld>${s.split("|").map(t => `<a:p><a:r><a:t>${t}</a:t></a:r></a:p>`).join("")}</p:sld>`));
    await fs.writeFile(path.join(dir, "presentacion-anual.pptx"), await z.generateAsync({ type: "nodebuffer" })); }
  console.log(`demo: documentos creados en ${dir}`);
}
if (flags.has("--limpio") || flags.has("--demo")) await fs.rm(store, { recursive: true, force: true });

const mem = new Map(), ctx = { globalStorageUri: { fsPath: store }, globalState: { get: (k, d) => (mem.has(k) ? mem.get(k) : d), update: async (k, v) => void mem.set(k, v) }, secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} } };
const dbs = new Databases(ctx, path.resolve("node_modules/sql.js/dist"));
const kenv = { ...env, dbs };
const kb = o => runKb({ id: "k", kind: "kb", title: "", ...o }, kenv);
const walk = async d => (await Promise.all((await fs.readdir(d, { withFileTypes: true })).map(e => (e.isDirectory() ? walk(path.join(d, e.name)) : fs.stat(path.join(d, e.name)).then(s => [{ f: path.relative(dir, path.join(d, e.name)), kb: s.size / 1024 }]))))).flat();
const files = await walk(dir);
console.log(`\ncarpeta: ${dir}\n${files.length} archivos · ${(files.reduce((a, f) => a + f.kb, 0) / 1024).toFixed(2)} MB`);
for (const f of files) console.log(`  ${f.f.padEnd(44)} ${f.kb.toFixed(0).padStart(7)} KB`);

{ const req = createRequire(import.meta.url), SQL = await req("sql.js")({ locateFile: f => path.resolve("node_modules/sql.js/dist", f) }), db = new SQL.Database();
  let fts = "sí"; try { db.run("CREATE VIRTUAL TABLE t USING fts5(x)"); } catch (e) { fts = `no (${e.message})`; }
  console.log(`\nFTS5 en sql.js: ${fts}`); db.close(); }

let t0 = Date.now();
const r1 = await kb({ op: "ingest", path: dir });
const ms1 = Date.now() - t0, dbFile = path.join(store, "datos.sqlite");
console.log(`\n1ª pasada: ${ms1} ms\n  ${r1.resumen}`);
console.log(`  nuevos ${r1.nuevos} · actualizados ${r1.actualizados} · sin cambios ${r1.sin_cambios} · quitados ${r1.quitados} · sin texto ${r1.sin_texto} · trozos ${r1.trozos} · errores ${JSON.stringify(r1.errores)}`);
console.log(`  base SQLite: ${dbFile} · ${((await fs.stat(dbFile)).size / 1024).toFixed(0)} KB`);
for (const d of await dbs.query("pradera", "SELECT nombre, tipo, paginas, caracteres, trozos, aviso FROM conocimiento_documentos ORDER BY nombre"))
  console.log(`  ${String(d.nombre).padEnd(34)} ${String(d.tipo).padEnd(5)} pág ${String(d.paginas ?? "-").padStart(3)} · ${String(d.caracteres).padStart(7)} car · ${String(d.trozos).padStart(4)} trozos${d.aviso ? " · " + d.aviso : ""}`);
t0 = Date.now();
const r2 = await kb({ op: "ingest", path: dir });
console.log(`\n2ª pasada (sin cambios): ${Date.now() - t0} ms · nuevos ${r2.nuevos} · actualizados ${r2.actualizados} · sin cambios ${r2.sin_cambios} · trozos escritos ${r2.trozos}`);

for (const q of queries.length ? queries : ["¿cuál es la multa por atraso en el pago?", "temperatura camara de frio", "corte de luz plan de contingencia"]) {
  t0 = Date.now();
  const hits = await kb({ op: "search", query: q, limit: 3 });
  console.log(`\nbuscar «${q}» → ${hits.length} resultados en ${Date.now() - t0} ms`);
  for (const h of hits) console.log(`  ${String(h.puntaje).padStart(7)} · ${h.documento}${h.pagina ? ` p.${h.pagina}` : ""} · trozo ${h.n} · ${h.texto.replace(/\s+/g, " ").slice(0, 110)}…`);
}
