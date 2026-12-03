import test from "node:test";
import assert from "node:assert/strict";
import { buildLinkedInPost } from "../src/runner/linkedin";
import { coincideMedio, huellaImagenes } from "../src/publicaciones";
import { laminasEditoriales } from "../src/runner/fichaDidactica";
import { compararMembresia, elegirLaboratorio } from "../src/runner/produccion/editorialLab";
import { cotejarExtras, promptInvestigacion } from "../src/runner/produccion/editorialFuente";
import { actualizarLaminasLunita } from "../src/leccionesLunita";
import type { FlowTemplate } from "../src/types";

test("LinkedIn conserva las imágenes en orden y mantiene el envío de una sola", () => {
  const urls = ["urn:li:image:A", "urn:li:image:B"];
  assert.deepEqual(buildLinkedInPost("autor", "texto", urls).content, { multiImage: { images: urls.map(id => ({ id })) } });
  assert.deepEqual(buildLinkedInPost("autor", "texto", urls[0]).content, { media: { id: urls[0] } });
});

test("dos publicaciones con la misma portada se distinguen por sus páginas y orden", () => {
  const portada = { campo: "images.0", archivo: "a", hash: "a", tipo: "imagen" as const };
  const resto = { ...portada, campo: "images.1", archivo: "b", hash: "b" };
  const hash = huellaImagenes([portada, resto])!;
  assert.equal(coincideMedio([portada, resto], hash), true);
  assert.equal(coincideMedio([resto, portada], hash), false);
  assert.equal(coincideMedio([portada], hash), false);
});

test("Lunita admite láminas en orden y prescinde de las duplicadas", () => {
  const a = { tipo: "codigo", titulo: "Consulta", contenido: "SELECT persona FROM registro" };
  const b = { tipo: "resultado", titulo: "Salida", contenido: "Ana" };
  assert.deepEqual(laminasEditoriales({ laminasVisuales: [a,b] }), [a,b]);
  assert.deepEqual(laminasEditoriales({ laminasVisuales: [a,a] }), []);
});

test("la migración conecta las salidas múltiples y preserva la aprobación del post", () => {
  const flujo = { id: "lecciones", steps: [
    { id: "redactar", kind: "llm", prompt: "Describe el caso" },
    { id: "ilustrar", kind: "localimage", fichaDidactica: "{{steps.editorial}}" },
    { id: "revisar", kind: "notify", channel: "linkedin", image: "{{steps.imagen.archivo}}", revisionObligatoria: true },
  ] };
  const anterior = { id: "lunita-ia-explicada", version: 20, steps: flujo.steps, flows: [flujo] } as unknown as FlowTemplate;
  const nueva = actualizarLaminasLunita(anterior)!;
  const publicar = nueva.flows?.[0].steps[2];
  assert.equal(publicar?.kind === "notify" && publicar.images, "{{steps.imagen.archivos}}");
  assert.equal(publicar?.revisionObligatoria, true);
  assert.equal(actualizarLaminasLunita(nueva), undefined);
});

test("el laboratorio compara las mismas consultas y solo elige un caso soportado", () => {
  const m = compararMembresia(5, [0, 3, 6, -1, 4]);
  assert.equal(m.lista(), 3);
  assert.equal(m.indice(), 3);
  assert.equal(elegirLaboratorio("Array.includes vs Set.has", "")?.id, "js-includes-vs-set");
  assert.equal(elegirLaboratorio("Modelo de un billón de parámetros", ""), undefined);
});

test("el investigador exige pruebas con método y coteja los extractos publicados", async () => {
  const fuente = { titulo: "Comparación", texto: "nota", cifras: [], nombres: [], contraste: [] };
  assert.match(promptInvestigacion(fuente, "prueba").system, /metodología/);
  const medio = { medio: "Laboratorio externo", url: "https://example.com", extractos: ["Usamos el mismo conjunto de 20 tareas.", "Vendieron 12.000 unidades en una semana."] };
  const { extras } = await cotejarExtras([medio], async () => "<p>Usamos el mismo conjunto de 20 tareas.</p>");
  assert.deepEqual(extras[0].verificado, [true,false]);
});

test("el conector sube las cuatro láminas y crea un solo post, en el orden revisado", async t => {
  const { Notifier } = await import("../src/runner/notify");
  const fs = await import("node:fs/promises"), os = await import("node:os"), path = await import("node:path");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pradera-li-"));
  const archivos = await Promise.all([1,2,3,4].map(async n => { const f = path.join(dir, n + ".png"); await fs.writeFile(f, "lamina-"+n); return f; }));
  const visto: string[] = [], posts: unknown[] = [];
  let n = 0;
  t.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    const u = new URL(url);
    if (u.pathname === "/rest/images") { n++; return Response.json({value:{uploadUrl:"https://api.example.invalid/subida/"+n,image:"urn:li:image:"+n}}); }
    if (u.pathname.startsWith("/subida/")) { visto.push(Buffer.from(init?.body as Uint8Array).toString()); return new Response(null,{status:201}); }
    if (u.pathname === "/rest/posts") { posts.push(JSON.parse(String(init?.body))); return new Response(null,{status:201,headers:{"x-restli-id":"urn:li:share:1"}}); }
    throw new Error("Llamada no esperada");
  });
  const ctx = { globalState: { get: () => ({linkedin:{mode:"api",author:"urn:li:person:prueba"}}) }, secrets:{get: async () => "token-ficticio"} };
  const notifier = new Notifier(ctx as never); notifier.linkedinBase = "https://api.example.invalid";
  try {
    const r = await notifier.linkedinPublish("Clase de Lunita", {images:archivos});
    assert.equal(r.id,"urn:li:share:1");
    assert.deepEqual(visto, ["lamina-1","lamina-2","lamina-3","lamina-4"]);
    assert.equal(posts.length,1);
    assert.deepEqual((posts[0] as {content:unknown}).content, { multiImage:{ images:[1,2,3,4].map(id=>({id:"urn:li:image:"+id})) } });
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});

test("el flujo de n8n se valida y el token queda fuera de la plantilla", async () => {
  const { validateFlow } = await import("../src/agent/contract");
  const { MCP_PRESETS, resolverCabecerasMcp, escrituraHerramientaMcp } = await import("../src/runner/mcp");
  const fs = await import("node:fs/promises");
  const plantilla = JSON.parse(await fs.readFile("templates/n8n-resumen-operativo.flow.json","utf8"));
  assert.equal(validateFlow(plantilla),null);
  const preset = MCP_PRESETS.find(p=>p.name==="n8n-workflow")!;
  const headers = preset.config.headers as Record<string,string>;
  assert.deepEqual(resolverCabecerasMcp(headers,{N8N_MCP_TOKEN:"ficticio"}),{Authorization:"Bearer ficticio"});
  assert.throws(()=>resolverCabecerasMcp(headers,{}),/N8N_MCP_TOKEN/);
  assert.equal(escrituraHerramientaMcp(undefined, true), true);
  assert.equal(escrituraHerramientaMcp({readOnlyHint:true}, true), false);
});

test("la tarjeta de voz usa la CLI con un preset y la prueba en seco no llama al proveedor", async () => {
  const { pasoHiggsCli } = await import("../src/runner/higgsCliPaso");
  const entrada = { op:"voz-ia", prompt:"Una muestra", path:"voz.mp3", vozId:"preset-id", vozTipo:"preset" };
  let llamadas = 0;
  const deps = { cli: {
    disponible: async () => ({ok:true}),
    generar: async (tipo: string, modelo: string, params: Record<string, unknown>) => {
      llamadas++;
      assert.deepEqual({tipo, modelo, params}, {tipo:"voz", modelo:"seed_audio", params:{prompt:"Una muestra", format:"mp3", voice_id:"preset-id", voice_type:"preset"}});
      return {archivo:"voz.mp3",creditos:.7,segundos:1,modelo,id:"trabajo"};
    },
  }, resolverRuta:(r:string)=>r, existeArchivo:()=>false, log:()=>{} };
  assert.equal((await pasoHiggsCli(entrada,{...deps,seco:true})).generado,false);
  assert.equal(llamadas,0);
  assert.equal((await pasoHiggsCli(entrada,deps)).archivo,"voz.mp3");
  assert.equal(llamadas,1);
});

test("tarifa fechada incluye caché e informa cuándo falta un dato", async () => {
  const { costoTarifado } = await import("../src/tarifasIA");
  const base = { conexion: "api", modelo: "x", entradaUsdPorMillon: 2, salidaUsdPorMillon: 4 };
  const lista = [base, { ...base, desde: "2026-12-01", entradaUsdPorMillon: 3, lecturaCacheUsdPorMillon: 1 }];
  assert.equal(costoTarifado(lista, "api", "x", { input: 100, output: 20, cacheRead: 50 }, "2026-12-02"), 0.00043);
  assert.equal(costoTarifado(lista, "api", "x", { input: 100, output: 20, cacheRead: 50 }, "2026-11-30"), undefined);
  assert.equal(costoTarifado(lista, "api", "x", { input: 0, output: 0 }, "2026-12-02"), 0);
});

test("Codex informa solo la respuesta pública, uso y herramientas ejecutadas", async () => {
  const { parsearCodex } = await import("../src/runner/telemetriaCodex");
  const jsonl = [
    { type: "item.completed", item: { type: "reasoning", text: "interno" } },
    { type: "item.completed", item: { type: "command_execution", command: "git status", exit_code: 1 } },
    { type: "item.completed", item: { type: "mcp_tool_call", server: "docs", tool: "buscar", status: "completed" } },
    { type: "item.completed", item: { type: "agent_message", text: "respuesta" } },
    { type: "turn.completed", usage: { input_tokens: 60, cached_input_tokens: 20, output_tokens: 8 } },
  ].map(x => JSON.stringify(x)).join(String.fromCharCode(13, 10));
  const salida = parsearCodex(jsonl);
  assert.equal(salida.text, "respuesta");
  assert.deepEqual(salida.tokens, { input: 40, cacheRead: 20, output: 8 });
  assert.deepEqual(salida.tools?.map(h => [h.name, h.ok]), [["Comando", false], ["docs.buscar", true]]);
});

test("las métricas guardan vueltas repetidas, modelos efectivos y costo parcial", async () => {
  const { medirTarjeta } = await import("../src/metricasTarjetas");
  const mapa = new Map();
  const paso = { id: "explicar", title: "Explicar", kind: "llm", status: "ok", ms: 18,
    llm: { connection: "api", ms: 15, turns: [
      { connection: "api", model: "a", ms: 7, costUsd: 0.00004, costoEstimado: true, tokens: { input: 4, cacheRead: 8 } },
      { connection: "cli", model: "b", ms: 8 },
    ] } } as const;
  const entrada = { ...paso, llm: { ...paso.llm, turns: [...paso.llm.turns] } };
  medirTarjeta(mapa, "main", entrada);
  medirTarjeta(mapa, "main", entrada);
  const m = [...mapa.values()][0];
  assert.equal(m.veces, 2);
  assert.equal(m.ms, 36);
  assert.equal(m.llmTotal.sinCosto, 2);
  assert.equal(m.llmTotal.cacheRead, 16);
  assert.equal(m.llmTotal.estimadoUsd, 0.00008);
  assert.deepEqual(m.llmPorModelo.map((x: {model: string}) => x.model), ["a", "b"]);
});

test("la noticia de Lunita compone título verificable y escapa texto", async () => {
  const { componerNoticia } = await import("../src/runner/fichaDidactica");
  assert.match(componerNoticia({ titulo: "IA & ciencia", gancho: "Aprende hoy" }), /IA &amp; ciencia/);
});

test("giro cenital conserva objetivo y rota ópticamente desde arriba", async () => {
  const { crear } = await import("../media/video/pradera-camara3d.js");
  const cenital = crear({ movimiento: "giro-cenital", duracion: 4 });
  const inicio = cenital.en(0);
  const fin = cenital.en(4);
  assert.ok(inicio.pos[1] > 9.8);
  assert.deepEqual(inicio.target, fin.target);
  assert.ok(fin.roll > inicio.roll);
  const revelar = crear({ movimiento: "revelado-lateral", duracion: 4 });
  assert.ok(revelar.en(0).pos[0] < revelar.en(4).pos[0]);
});

test("Claude atribuye el cargo del subagente al modelo efectivo sin duplicar el total", async () => {
  const { parseClaudeResult } = await import("../src/runner/llm");
  const { acumularLlm } = await import("../src/llmAcum");
  const r = parseClaudeResult(JSON.stringify({ result: "ok", total_cost_usd: 0.5,
    modelUsage: { director: { inputTokens: 12, costUSD: 0.2 }, subagente: { inputTokens: 7, costUSD: 0.3 } } }));
  const a = acumularLlm(undefined, { ...r, connection: "claude", ms: 20 });
  assert.equal(a.total.llamadas, 1);
  assert.equal(a.total.costUsd, 0.5);
  assert.deepEqual(a.porModelo.map(m => [m.model, m.tokensIn, m.costUsd]), [["director", 12, 0.2], ["subagente", 7, 0.3]]);
});

test("el director acepta giro cenital con volumen y lo descarta con una imagen plana", async () => {
  const { validarCamara } = await import("../src/runner/directorRoles");
  const lista = { escenas: [{ beat: 1, encuadre: "general", camara: "giro-cenital", transicion: "corte" }], sonido: [] };
  const escena = { beat: 1, recurso: "3d" as const, formato: "capa3d", datos: { modelo: { id: "robot" } } };
  const arte = { estilo: "limpio", escenas: [escena] };
  assert.equal(validarCamara(lista, { n: 1, arte, sonido: false }).ok, true);
  assert.equal(validarCamara(lista, { n: 1, arte: { ...arte, escenas: [{ ...escena, formato: "imagen-fondo" }] }, sonido: false }).ok, false);
});

test("el clip de Higgsfield pasa las referencias por su rol y no llama al proveedor si falta un archivo", async () => {
  const { pasoHiggsCli } = await import("../src/runner/higgsCliPaso");
  const { armarArgs } = await import("../src/runner/higgsCli");
  const pedido = { op: "clip-ia", modelo: "seedance_2_0", prompt: "A person opens a door",
    path: "salida.mp4", imagen: "inicio.png", imagenFin: "fin.png", referenciasImagen: ["cara.png", "ropa.png"],
    referenciasVideo: "andar.mp4", referenciasAudio: "voz.wav" };
  let args: string[] = [];
  const cli = {
    disponible: async () => ({ ok: true }),
    generar: async (_tipo: unknown, modelo: string, params: Record<string, string | number | boolean | undefined>, o: import("../src/runner/higgsCli").OpcionesGen) => {
      args = armarArgs(["generate", "create", modelo], params, o.imagenInicio, [], o);
      return { archivo: "salida.mp4", creditos: 1, segundos: 1, id: "mock", modelo };
    },
  };
  const deps = { cli, resolverRuta: (p: string) => p, existeArchivo: (p: string) => p !== "ausente.png", log: () => {} };
  assert.equal((await pasoHiggsCli(pedido, deps)).generado, true);
  assert.deepEqual(args.slice(-12), ["--start-image", "inicio.png", "--end-image", "fin.png", "--image-references", "cara.png", "--image-references", "ropa.png", "--video-references", "andar.mp4", "--audio-references", "voz.wav"]);
  args = [];
  assert.equal((await pasoHiggsCli({ ...pedido, referenciasImagen: "ausente.png" }, deps)).motivo, "parametros");
  assert.deepEqual(args, []);
});

test("el clip editorial pide movimientos distintos de acuerdo al plano", async () => {
  const { promptClip } = await import("../src/runner/produccion/editorialGenerado");
  const { temaDeCanal } = await import("../src/runner/produccion/editorialGuion");
  const tema = temaDeCanal("lunita-ia-explicada");
  assert.match(promptClip("an engineer walks", tema, "lateral"), /parallel with the subject/);
  assert.match(promptClip("a table with objects", tema, "giro-cenital"), /optical axis/);
  assert.match(promptClip("an engineer gestures", tema), /Locked-off/);
});

test("los MCP de escritorio se recomiendan por host y requieren configuración explícita", async () => {
  const { presetsEscritorio } = await import("../src/runner/mcp");
  assert.deepEqual(presetsEscritorio("win32").map(p => p.name), ["escritorio-windows", "escritorio-windows-actual", "escritorio-generico"]);
  assert.deepEqual(presetsEscritorio("darwin").map(p => p.name), ["escritorio-macos", "escritorio-generico"]);
  assert.deepEqual(presetsEscritorio("linux").map(p => p.name), ["escritorio-linux", "escritorio-generico"]);
  assert.ok(["win32", "darwin", "linux"].flatMap(p => presetsEscritorio(p as NodeJS.Platform)).every(p => p.confirmacion && p.config.transport === "stdio"));
});

test("una captura MCP se entrega como binario y no confía solo en el tipo declarado", async () => {
  const { imagenDeRespuestaMcp } = await import("../src/runner/mcp");
  const bytes = Buffer.from("89504e470d0a1a0a", "hex");
  const entrada = { type: "image", mimeType: "image/png", data: bytes.toString("base64") };
  assert.deepEqual(imagenDeRespuestaMcp({ content: [entrada] }), { bytes, extension: ".png" });
  assert.equal(imagenDeRespuestaMcp({ content: [{ ...entrada, mimeType: "image/jpeg" }] }), undefined);
  assert.equal(imagenDeRespuestaMcp({ content: [{ ...entrada, data: "invalid!base64" }] }), undefined);
});
