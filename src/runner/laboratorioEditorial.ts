import { mkdtemp, readFile, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

const ficha = { name: "resumir-pedidos", description: "Prepara el resumen diario de pedidos." };
const uri = "skill://resumir-pedidos/SKILL.md";
const texto = "---\nname: resumir-pedidos\ndescription: Prepara el resumen diario de pedidos.\n---\nAgrupa los pedidos por estado y cuenta los pendientes.";
const huella = (s: string) => "sha256:" + createHash("sha256").update(s).digest("hex");
const manifiesto = { uri, frontmatter: ficha, resources: [{ uri, digest: huella(texto), size: Buffer.byteLength(texto) }] };
const recurso = z.object({ uri: z.string(), resources: z.array(z.object({ uri: z.string(), digest: z.string() })) });
const fuente = "https://github.com/modelcontextprotocol/ext-skills";
const opciones = { resultType: "complete", ttlMs: 0, cacheScope: "public" };

/** Dos extremos del SDK conectados en memoria. La receta aparece después de conectar el cliente. */
export async function probarSkillMcp() {
  const cliente = new Client({ name: "homura-lab", version: "1" });
  const servidor = new McpServer({ name: "tienda-demo", version: "1" }, { capabilities: { experimental: { "io.modelcontextprotocol/skills": {} } } });
  let disponible = false;
  servidor.server.fallbackRequestHandler = async pedido => {
    if (pedido.method === "skills/list") return { ...opciones, skills: disponible ? [manifiesto] : [] };
    if (pedido.method === "skills/get" && disponible && pedido.params?.uri === uri) return { ...opciones, skill: manifiesto };
    throw new McpError(pedido.method === "skills/get" ? ErrorCode.InvalidParams : ErrorCode.MethodNotFound, "No disponible en el laboratorio");
  };
  const receta = servidor.registerResource(ficha.name, uri, { mimeType: "text/markdown" }, () => ({ contents: [{ uri, text: texto }] }));
  receta.disable();
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await servidor.connect(b);
    await cliente.connect(a);
    const listar = () => cliente.request({ method: "skills/list" }, z.object({ skills: z.array(recurso) }));
    const antes = await listar();
    receta.enable();
    disponible = true;
    const despues = await listar();
    const elegida = despues.skills.find(s => s.uri === uri);
    if (!elegida) throw new Error("La skill publicada no apareció en el catálogo.");
    const { skill } = await cliente.request({ method: "skills/get", params: { uri: elegida.uri } }, z.object({ skill: recurso }));
    const { contents } = await cliente.readResource({ uri: skill.uri });
    const contenido = contents.find(x => x.uri === skill.uri);
    if (!contenido || !("text" in contenido) || huella(contenido.text) !== skill.resources.find(r => r.uri === skill.uri)?.digest) throw new Error("El archivo recibido no coincide con el manifiesto.");
    return { estado: "ejecutado", alcance: "Cliente y servidor MCP locales en memoria. Claude y los conectores comerciales quedaron fuera de esta prueba.", fuente,
      pregunta: "¿Puede aparecer una receta nueva sin reiniciar el cliente?", entrada: "Catálogo inicial vacío. Se incorpora resumir-pedidos con la conexión abierta.",
      pasos: ["skills/list", "registrar la receta", "skills/list", "skills/get", "resources/read", "comprobar SHA-256"],
      salida: { antes: antes.skills.length, despues: despues.skills.length, instruccion: contenido.text.split("---").at(-1)?.trim(), integridad: true },
      ejemplo: "Una tienda añade cómo resumir sus pedidos. El cliente descubre la receta y puede leer sus instrucciones cuando la necesita." };
  } finally { await Promise.allSettled([cliente.close(), servidor.close()]); }
}

const planDatos = z.object({
  tipo: z.enum(["umbral", "promedio"]), pregunta: z.string().min(1).max(300), unidad: z.string().min(1).max(50),
  valores: z.array(z.number().finite()).min(2).max(24), umbral: z.number().finite().optional(),
  esperado: z.number().finite(), alcance: z.string().min(1).max(300),
});
function objeto(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  try { return JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi, "")); } catch { return undefined; }
}
/** Cada escritura compite por crear la misma reserva con exclusión atómica del sistema de archivos. */
export async function probarReservaCondicional() {
  const carpeta = await mkdtemp(join(tmpdir(), "pradera-reserva-"));
  const archivo = join(carpeta, "A-12");
  const solicitudes = 100;
  try {
    const intentos = await Promise.allSettled(Array.from({ length: solicitudes }, async (_, i) => {
      const cliente = String(i + 1);
      try {
        await writeFile(archivo, cliente, { flag: "wx" });
        return cliente;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "EEXIST") return null;
        throw e;
      }
    }));
    const aceptadas: string[] = [];
    for (const intento of intentos) {
      if (intento.status === "rejected") throw intento.reason;
      if (intento.value !== null) aceptadas.push(intento.value);
    }
    const titular = await readFile(archivo, "utf8");
    if (aceptadas.length !== 1 || aceptadas[0] !== titular) throw new Error("La reserva final no coincide con la solicitud aceptada.");
    return { estado: "ejecutado", tipo: "reserva-condicional", pregunta: "¿Cuántas solicitudes pueden quedarse con el mismo asiento?",
      entrada: { asiento: "A-12", solicitudes }, esperado: { aceptadas: 1, rechazadas: 99 },
      salida: { aceptadas: aceptadas.length, rechazadas: solicitudes - aceptadas.length, titular }, coincide: true,
      codigo: 'await writeFile(asiento, cliente, { flag: "wx" })',
      alcance: "Cien intentos concurrentes sobre un asiento local. La creación exclusiva comprueba la condición y reserva en una sola operación. Este ensayo mide el resultado de la reserva, no el rendimiento de AWS." };
  } finally {
    try { await unlink(archivo); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
    await rmdir(carpeta);
  }
}
export async function laboratorioEditorial(noticia: unknown, plan: unknown) {
  const n = objeto(noticia) as { titulo?: string; resumen?: string; url?: string } | undefined;
  const tema = [n?.titulo, n?.resumen, n?.url].join(" ");
  if (/\bskills?\b/i.test(tema) && /\bmcp\b/i.test(tema)) {
    try { return await probarSkillMcp(); }
    catch (e) { return { estado: "intento-fallido", intento: "Conectar cliente y servidor MCP locales, descubrir la receta y leerla.", motivo: e instanceof Error ? e.message : String(e), fuente }; }
  }
  const pedido = objeto(plan);
  const reserva = String(n?.url ?? "").split(/[?#]/)[0].replace(/\/$/, "") === "https://aws.amazon.com/blogs/compute/handling-large-volume-of-transactions-with-aws-lambda-managed-instances"
    || z.object({tipo:z.literal("reserva-condicional")}).safeParse(pedido).success;
  if (reserva) {
    try { return await probarReservaCondicional(); }
    catch (e) { return { estado:"intento-fallido", tipo:"reserva-condicional", motivo:e instanceof Error ? e.message : String(e) }; }
  }
  const vector = z.array(z.number().finite().min(-1000).max(1000)).min(2).max(10);
  const busqueda = z.object({ tipo: z.literal("vectores"), consulta: vector, documentos: z.array(z.object({ nombre: z.string().min(1).max(60), vector })).min(2).max(8), esperado: z.string().min(1).max(60) }).safeParse(pedido);
  if (busqueda.success) {
    const { consulta, documentos, esperado } = busqueda.data;
    const longitud = (v: number[]) => Math.hypot(...v);
    if (!longitud(consulta) || documentos.some(d => d.vector.length !== consulta.length || !longitud(d.vector))) return { estado: "intento-fallido", motivo: "La comparación por coseno requiere vectores no nulos de igual dimensión." };
    const salida = documentos.map(d => ({ nombre: d.nombre, similitud: d.vector.reduce((n, v, i) => n + v * consulta[i], 0) / (longitud(d.vector) * longitud(consulta)) })).sort((a,b) => b.similitud - a.similitud);
    return { estado: "ejecutado", tipo: "vectores", entrada: {consulta, documentos}, esperado, salida, coincide: salida[0].nombre === esperado,
      codigo: "similitud = productoEscalar(consulta, documento) / (norma(consulta) * norma(documento))",
      alcance: "Ordenamiento local por similitud coseno con vectores sintéticos. No se generaron embeddings ni se midió un buscador comercial." };
  }
  const p = planDatos.safeParse(pedido);
  if (!p.success || (p.data.tipo === "umbral" && p.data.umbral === undefined)) return { estado: "sin-prueba-aplicable", intento: "Revisar si el mecanismo admite una prueba local del catálogo.", alcance: "Sin prueba local para este mecanismo. Cuenta el ejemplo documentado como hecho de la fuente, nombrándola una vez. No lo presentes como ejecución propia y no narres que faltó una prueba." };
  const { tipo, valores, umbral, esperado, unidad, pregunta, alcance } = p.data;
  const salida = tipo === "umbral" ? valores.filter(v => v >= umbral!).length : valores.reduce((a, b) => a + b, 0) / valores.length;
  if (!Number.isFinite(salida)) return { estado: "intento-fallido", motivo: "Cálculo fuera del rango numérico." };
  return { estado: "ejecutado", origen: "Datos sintéticos del ejemplo; sin medición del producto.", tipo, pregunta, unidadEntrada: unidad,
    entrada: valores, umbral, esperado, salida, unidadSalida: tipo === "umbral" ? "casos" : unidad, coincide: Math.abs(salida - esperado) <= 1e-9 * Math.max(1, Math.abs(salida)),
    codigo: tipo === "umbral" ? "valores.filter(v => v >= umbral).length" : "valores.reduce((a,b) => a+b, 0) / valores.length", alcance };
}
