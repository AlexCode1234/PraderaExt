/**
 * Pruebas 0.23.3 «plantillas: entradas obligatorias, guardia de contenido vacío y etiquetas» (las llama test/harness.ts).
 * Caso real: «Noticia → video con titular y cinta» corrió con NOTICIA vacía y entregó un video con «noticia sin contenido disponible» como titular.
 * Sin IA, sin Chrome para dibujar (la guardia corta ANTES de renderizar), sin red.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { validateFlow } from "../src/agent/contract";
import { FlowRunner } from "../src/runner/engine";
import { Store } from "../src/store";
import { entradasFaltantes, avisoFalta } from "../src/runner/entradas";
import { entradasVaciasQueAlimentan, veredictoVideo, textosDe, FRASES_VACIO } from "../src/runner/vacio";
import { modoDe, armarItems, filtrar, agrupar, MODO_TXT, SUGERENCIA_VARIEDAD } from "../webview/plantillas";
import { entradasTiposTests } from "./entradas-tipos";
import type { FlowTemplate, RunEvent, RunRecord } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const out = { appendLine: () => {}, append: () => {}, show: () => {} };

export async function entradasTests(ok: Ok, eq: Eq, tmp: string, root: string) {
  console.log("entradas obligatorias, contenido vacío y etiquetas");
  const dir = path.join(root, "templates"), fab: FlowTemplate[] = fs.readdirSync(dir).filter(f => f.endsWith(".flow.json")).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
  const por = (id: string) => fab.find(t => t.id === id)!;
  const trig = { id: "t", kind: "trigger", title: "inicio", trigger: "manual" };
  const T = (id: string, steps: unknown[], more: Record<string, unknown> = {}): FlowTemplate => ({ schema: "pradera.flow/1", id, name: id, version: 1, steps, ...more }) as unknown as FlowTemplate;

  // ---------------------------------------------------------------- esquema y validación
  const base = T("v", [trig, { id: "n", kind: "notify", title: "n", message: "x" }], { vars: { NOTICIA: { description: "d", required: true } } });
  ok("validateFlow acepta `required: true/false` y lo rechaza si no es booleano", validateFlow(base) === null && validateFlow({ ...base, vars: { A: { required: false } } }) === null && validateFlow({ ...base, vars: { A: { required: "si" as never } } }) !== null);
  const esquema = JSON.parse(fs.readFileSync(path.join(root, "schemas", "flow.schema.json"), "utf8"));
  eq("el esquema JSON declara `required` (booleano) en las entradas", esquema.properties.vars.additionalProperties.properties.required.type, "boolean");
  const obl = (id: string) => Object.entries(por(id).vars ?? {}).filter(([, d]) => d.required).map(([k]) => k);
  eq("las plantillas de fábrica marcan como obligatorias las entradas sin las que no tienen sentido (NOTICIA, TEMA, URL, PREGUNTA, PLANILLA…)",
    [obl("video-noticia-titular"), obl("video-noticia"), obl("video-narrado"), obl("video-terminal"), obl("vigia-web"), obl("precios-anomalos"), obl("conocimiento-preguntar"), obl("sheets-registro"), obl("promo-redes"), obl("correo-responder")],
    [["NOTICIA"], ["TEMA"], ["TEMA"], ["TEMA"], ["URL"], ["URL"], ["PREGUNTA"], ["PLANILLA"], ["TEMA"], ["EMAIL_USER"]]);
  ok("todas las de fábrica siguen validando y ninguna obligatoria trae un valor por defecto que la deje «llena» sin querer", fab.every(t => validateFlow(t) === null) && fab.every(t => Object.values(t.vars ?? {}).every(d => !d.required || !(d.default ?? "").trim())));
  ok("video-diario-tecnologia: sin entradas obligatorias (todas tienen comportamiento definido estando vacías)", obl("video-diario-tecnologia").length === 0);

  // ---------------------------------------------------------------- puras
  const tv = { vars: { NOTICIA: { required: true, description: "La noticia" }, TONO: { description: "x", default: "humor" }, TOKEN: { required: true, secret: true } } };
  eq("entradasFaltantes: vacía, solo espacios o ausente cuentan; con valor no; las secretas las pide el motor", [entradasFaltantes(tv, { NOTICIA: "" }).map(f => f.nombre), entradasFaltantes(tv, { NOTICIA: "   " }).map(f => f.nombre), entradasFaltantes(tv, {}).map(f => f.nombre), entradasFaltantes(tv, { NOTICIA: "hay noticia" }).map(f => f.nombre)], [["NOTICIA"], ["NOTICIA"], ["NOTICIA"], []]);
  ok("el aviso nombra la entrada, dónde escribirla y que no se gastó nada", /«NOTICIA»/.test(avisoFalta({ nombre: "NOTICIA", descripcion: "La noticia" }, "Lia")) && /panel de Lia/.test(avisoFalta({ nombre: "N" }, "Lia")) && /no se gastó/.test(avisoFalta({ nombre: "N" }, "Lia")));
  eq("entradasVaciasQueAlimentan: las propias, las que vienen de tarjetas anteriores y nunca las que tienen valor", [
    entradasVaciasQueAlimentan({ prompt: "Escribe sobre {{vars.NOTICIA}} con tono {{vars.TONO}}" }, { NOTICIA: "", TONO: "humor" }, {}),
    entradasVaciasQueAlimentan({ params: "{{steps.ia.titular}}" }, { NOTICIA: "" }, { ia: ["NOTICIA"] }),
    entradasVaciasQueAlimentan({ params: "{{steps.ia.titular}}" }, { NOTICIA: "algo" }, {}),
  ], [["NOTICIA"], ["NOTICIA"], []]);
  const vacio = veredictoVideo(textosDe({ titular: "IA: noticia sin contenido disponible", bajada: "No se proporcionó ninguna noticia" }), ["NOTICIA"]);
  ok("guardia: un rechazo de la IA con una entrada vacía detrás FALLA con «la IA no recibió contenido para el video: revisa la entrada X»", vacio.falla && /la IA no recibió contenido para el video: revisa la entrada «NOTICIA»/.test(vacio.motivo ?? ""), vacio.motivo);
  ok("guardia: textos todos vacíos con una entrada vacía detrás también falla", veredictoVideo(textosDe({ titular: "", bajada: " " }), ["NOTICIA"]).falla);
  ok("guardia: por ESTRUCTURA primero — sin entrada vacía detrás NO falla aunque el texto diga «no disponible» (noticias reales)", !veredictoVideo(textosDe({ titular: "El servicio no estará disponible el lunes", bajada: "Sin contenido nuevo hasta marzo" }), []).falla);
  const reales = ["OpenAI presenta un nuevo modelo", "La nueva GPU llega disponible en marzo", "Sin precedentes: la IA gana un premio", "Google no ha proporcionado cifras oficiales todavía", "El contenido de la actualización incluye mejoras", "Meta lanza una herramienta sin costo para creadores", "Disponible desde hoy: el nuevo editor de video"];
  ok("guardia: con una entrada vacía de por medio, noticias reales NO dan falso positivo por palabras", reales.every(t => !veredictoVideo([t], ["FUENTE"]).falla), reales.filter(t => veredictoVideo([t], ["FUENTE"]).falla).join(" | "));
  ok("guardia: las frases de rechazo comunes se reconocen", ["Sin contenido disponible", "No se proporcionó ninguna noticia", "no hay noticia disponible", "Contenido no disponible", "no content provided", "The news was not provided"].every(f => FRASES_VACIO.test(f)));

  // ---------------------------------------------------------------- el motor: una obligatoria vacía → el flujo no parte
  let n = 0;
  async function world(tpl: FlowTemplate, vars: Record<string, string | null> = {}) {
    const d = path.join(tmp, `entradas-${++n}`), mem = new Map<string, unknown>(), sec = new Map<string, string>();
    const ctx = { globalStorageUri: { fsPath: d }, globalState: { get: (k: string, dd: unknown) => (mem.has(k) ? mem.get(k) : dd), update: async (k: string, v: unknown) => void mem.set(k, v) }, secrets: { get: async (k: string) => sec.get(k), store: async (k: string, v: string) => void sec.set(k, v), delete: async (k: string) => void sec.delete(k) } };
    const store = new Store(ctx as never); await store.saveTemplates([tpl]);
    const bot = await store.addBot({ kind: "robot", name: "Lia", template: { id: tpl.id, version: tpl.version }, vars });
    const runner = new FlowRunner(store, { run: async () => "[]" } as never, out as never, d, undefined, undefined, { autoPoll: false });
    await runner.hooksReady;
    const eventos: RunEvent[] = []; runner.onEvent(e => eventos.push(e));
    return { store, bot, runner, eventos, ultima: async (): Promise<RunRecord> => (await store.runs(bot.id))[0] };
  }
  const conObligatoria = T("noticia", [trig, { id: "n", kind: "logic", title: "usa la noticia", op: "set", value: "Noticia: {{vars.NOTICIA}}", saveAs: "x" }], { vars: { NOTICIA: { description: "La noticia o el tema", required: true }, FUENTE: { description: "Quién la publicó" } } });
  const w = await world(conObligatoria, { FUENTE: "https://feed.ejemplo/rss" });          // el caso del dueño: puso la dirección del RSS en FUENTE y dejó NOTICIA vacía
  await w.runner.run(w.bot.id, { type: "manual" });
  const r = await w.ultima();
  ok("NOTICIA vacía: el flujo NO parte (ninguna tarjeta corrió) y el aviso nombra la entrada", r.ok === false && r.steps.length === 0 && /Falta la entrada «NOTICIA»/.test(r.error ?? ""), JSON.stringify({ ok: r.ok, steps: r.steps.length, error: r.error }));
  ok("el evento de fin trae la entrada que faltó (el panel abre el del bot en ese campo)", w.eventos.some(e => e.type === "run:end" && e.entrada === "NOTICIA"));
  ok("una entrada obligatoria vacía no deja punto de control (no hay nada que retomar)", (await w.runner.puntos(w.bot.id)).length === 0);
  await w.store.updateBot({ id: w.bot.id, vars: { FUENTE: "x", NOTICIA: "El modelo nuevo sale hoy" } });
  await w.runner.run(w.bot.id, { type: "manual" });
  const r2 = await w.ultima();
  ok("con la entrada escrita, el flujo corre normal", r2.ok === true && r2.steps.length >= 2, JSON.stringify({ ok: r2.ok, error: r2.error }));
  await w.store.updateBot({ id: w.bot.id, vars: { NOTICIA: "   " } });
  await w.runner.run(w.bot.id, { type: "manual" });
  ok("solo espacios cuenta como vacía", (await w.ultima()).ok === false);
  w.runner.dispose();

  // ---------------------------------------------------------------- el motor: la tarjeta de video no dibuja un vacío
  const video = (conValor: boolean) => T("vid", [trig,
    { id: "ia", kind: "logic", title: "la IA responde", op: "set", value: conValor ? "Hay noticia: {{vars.NOTICIA}}" : "no se proporcionó ninguna noticia ({{vars.NOTICIA}})", saveAs: "ia" },
    { id: "v", kind: "video", title: "Dibujar el video", scene: "titular", path: "{{home}}/pradera-prueba-vacio.mp4", params: '{"titular":"{{steps.ia}}","bajada":"x"}' }], { vars: { NOTICIA: { description: "d", default: "" } } });
  const wv = await world(video(false), {});          // NOTICIA sin valor (no obligatoria en esta plantilla: la guardia es el segundo escudo)
  await wv.runner.run(wv.bot.id, { type: "manual" });
  const rv = await wv.ultima();
  ok("video con rechazo de la IA y NOTICIA vacía: falla con «la IA no recibió contenido para el video: revisa la entrada «NOTICIA»» y NO renderiza", rv.ok === false && /la IA no recibió contenido para el video: revisa la entrada «NOTICIA»/.test(rv.error ?? "") && rv.steps.some(s => s.id === "v" && s.status === "error") && !rv.steps.some(s => s.id === "v" && s.status === "ok"), rv.error);
  wv.runner.dispose();

  // ---------------------------------------------------------------- etiquetas «Dirigida por IA» / «Formato fijo»
  eq("modoDe se deduce por código: director → dirigida; video sin director → fija; sin video → sin etiqueta", [modoDe(por("video-desde-una-idea")), modoDe(por("noticia-ia-dirigida")), modoDe(por("video-diario-tecnologia")), modoDe(por("video-noticia-titular")), modoDe(por("video-anuncio-oferta")), modoDe(por("vigia-web"))], ["dirigida", "dirigida", "dirigida", "fija", "fija", undefined]);
  const items = armarItems(fab, {}, Object.fromEntries(fab.map(t => [t.id, t.version])), () => "A mano");
  const dirigidas = filtrar(items, { filtros: ["dirigida"], kindTxt: {} }), fijas = filtrar(items, { filtros: ["fija"], kindTxt: {} });
  ok(`filtro por etiqueta: dirigidas (${dirigidas.length}) y fijas (${fijas.length}) se reparten sin cruzarse`, dirigidas.length >= 3 && fijas.length >= 8 && dirigidas.every(i => i.modo === "dirigida") && fijas.every(i => i.modo === "fija"));
  const video0 = agrupar(items).find(g => g.nombre === "Video")!;
  const planas = video0.subs.flatMap(s => s.items);
  const primeraFija = planas.findIndex(i => i.modo === "fija"), ultimaDirigida = planas.map(i => i.modo).lastIndexOf("dirigida");
  ok("en la categoría Video las dirigidas van primero (la primera subcategoría trae dirigidas y dentro de cada una van antes)", video0.subs[0].items.some(i => i.modo === "dirigida") && video0.subs.every(s => s.items.findIndex(i => i.modo !== "dirigida") === -1 || s.items.slice(0, s.items.findIndex(i => i.modo !== "dirigida")).every(i => i.modo === "dirigida")) && primeraFija >= 0 && ultimaDirigida >= 0);
  ok("las etiquetas y la sugerencia dicen lo pedido", MODO_TXT.dirigida === "Dirigida por IA" && MODO_TXT.fija === "Formato fijo" && /¿Buscas variedad\?/.test(SUGERENCIA_VARIEDAD) && /Video diario de tecnología e IA/.test(SUGERENCIA_VARIEDAD) && /Video dirigido desde una idea/.test(SUGERENCIA_VARIEDAD));
  const primeras = (id: string) => (por(id).description ?? "").split(/(?<=[.:])\s/)[0];
  ok("las descripciones de las de video dicen en la primera frase si leen RSS solas o si esperan que la persona escriba (noticia, tema, idea…)", /no lee ningún RSS/.test(primeras("video-noticia-titular")) && /NOTICIA/.test(primeras("video-noticia-titular")) && /Lee SOLA/.test(primeras("noticia-ia-dirigida")) && /entrada IDEA/.test(primeras("video-desde-una-idea")) && /entrada TEMA/.test(primeras("video-narrado")) && /lee canales RSS/i.test(primeras("video-diario-tecnologia")), [primeras("video-noticia-titular"), primeras("noticia-ia-dirigida")].join(" || "));

  await entradasTiposTests(ok, eq, tmp, root);          // 0.24.1: entradas con tipo
}
