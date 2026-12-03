/**
 * PRUEBA DEL CAMINO REAL DEL HOST con el estado del autor (2026-11-30, 0.37.3: «Aceptar y publicar» no dejaba rastro).
 * Se parte de una COPIA de publicaciones.json + retomar/ (respaldo del estado instalado) y de las plantillas/bots reales (Canelo v8, punto de control v7: la plantilla cambió).
 * Corre las MISMAS funciones del panel que usa el botón (publicarEnTodos → decidirPublicacion → planRetomar → publicarPiezaGuardada → runner.publicarEnRed → exec) contra un
 * FlowRunner real; solo la red es un doble (`runConn` devuelve «publicada» sin salir a internet). Límite declarado: no corre dentro de VS Code (vscode-stub) ni dibuja la webview.
 */
import { test } from "node:test";
import { strict as a } from "node:assert";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { createHash } from "node:crypto";
import { Store } from "../src/store";
import { FlowRunner } from "../src/runner/engine";
import { RevisionPendiente } from "../src/runner/publicaciones";
import { PraderaPanel } from "../src/panel";
import { estadoDeRed, type Publicacion } from "../src/publicaciones";
import { agruparPublicaciones, estadoFicha, canalesPublicados } from "../webview/fichaPublicacion";
import { canalesDeFicha, planPublicarTodos, fichaHtml } from "../webview/publicaciones";
import { llamadasConn } from "./doble-conectores";

const RESPALDO = process.env.PRADERA_RESPALDO ?? "__sin_respaldo__";
const ESTADO_MIN = process.env.PRADERA_ESTADO_MIN ?? "";
const hay = fs.existsSync(path.join(RESPALDO, "publicaciones.json")) && !!ESTADO_MIN && fs.existsSync(ESTADO_MIN);
const CANELO = { bot: "61c19220", run: "ordenmx3ioc186uls" };

function montar() {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-host-")), pub = path.join(T, "publicaciones");
  fs.mkdirSync(pub, { recursive: true });
  const datos = JSON.parse(fs.readFileSync(path.join(RESPALDO, "publicaciones.json"), "utf8")) as Publicacion[];
  for (const p of datos) {   // la copia usa archivos de mentira dentro de la carpeta temporal (mismo id, mismo hash): nada del disco instalado
    const dir = path.join(pub, p.id); fs.mkdirSync(dir, { recursive: true });
    p.medios.forEach((m, i) => { if (m.tipo !== "video") return; const f = path.join(dir, `${i}.mp4`); fs.writeFileSync(f, "video-de-mentira-" + p.runId); m.archivo = f; m.hash = createHash("sha256").update("video-de-mentira-" + p.runId).digest("hex"); if (i === 0 && p.carga) (p.carga as Record<string, unknown>).video = f; });
  }
  fs.writeFileSync(path.join(pub, "publicaciones.json"), JSON.stringify(datos));
  for (const f of ["cadencia.json", "ciclos-juez.json", "confianza-publicacion.json"]) if (fs.existsSync(path.join(RESPALDO, f))) fs.copyFileSync(path.join(RESPALDO, f), path.join(f === "ciclos-juez.json" ? pub : T, f));
  fs.cpSync(path.join(RESPALDO, "retomar"), path.join(T, "retomar"), { recursive: true });
  const est = JSON.parse(fs.readFileSync(ESTADO_MIN, "utf8")) as { templates: unknown[]; bots: Array<Record<string, unknown>>; gruposCuentas?: unknown[] };
  const gs: Record<string, unknown> = { gruposCuentas: est.gruposCuentas ?? [], templates: est.templates, bots: est.bots.map(b => ({ schema: "pradera.bot/1", model: { file: "x.glb", anims: [] }, engine: "fake", vars: {}, position: [0, 0], ...b })) };
  const ctx = { globalState: { get: (k: string, d?: unknown) => (gs[k] === undefined ? d : structuredClone(gs[k])), update: async (k: string, v: unknown) => { gs[k] = structuredClone(v); }, keys: () => Object.keys(gs) }, secrets: { get: async () => undefined, store: async () => undefined }, globalStorageUri: { fsPath: T }, extensionPath: T };
  const store = new Store(ctx as never), log: string[] = [];
  const cuentas = ["tiktok", "instagram", "youtube", "threads", "linkedin"].map(s => ({ id: `${s}-tucanal`, service: s, name: `${s}-tucanal`, ready: true, fields: { username: "tucanal", userId: "1", channelId: "UC1", channelName: "TuCanal", pageId: "" } }));
  const accounts = { list: async () => cuentas, get: (ref: string) => cuentas.find(c => c.id === ref), resolve: async () => ({ account: cuentas[0], secrets: {} }) };
  const runner = new FlowRunner(store as never, { run: async () => "[]", get: () => undefined, all: [] } as never, { appendLine: (l: string) => { log.push(l); }, append: () => {}, show: () => {} } as never, T, undefined, undefined, { autoPoll: false, reaplicarPlantillas: async () => {} }, accounts as never);
  const posts: Array<Record<string, unknown>> = [], panel = Object.create(PraderaPanel.prototype) as Record<string, unknown>;
  panel.s = { runner, store, goals: undefined, ctx: { extensionPath: T } }; panel.post = (m: Record<string, unknown>) => { posts.push(m); }; panel.toast = () => {}; panel.racha = () => {};
  return { T, runner, store, log, posts, panel: panel as unknown as { publicarEnTodos(p: unknown[], f?: unknown[], l?: unknown, enFicha?: boolean): Promise<unknown>; decidirPublicacion(id: string, ap: boolean, red?: string): Promise<void> } };
}
const pend = (r: FlowRunner, run: string) => r.publicaciones.lista().filter(p => p.runId === run && p.estado === "pendiente");
const estadosRedes = (r: FlowRunner, run: string) => Object.fromEntries((["instagram", "tiktok", "threads", "youtube"] as const).map(red => [red, estadoDeRed(r.publicaciones.lista().filter(p => p.runId === run), red).estado]));

test("el estado real tiene lo esperado: Canelo con punto de control v7 y plantilla de hoy v8 (el plan ya no calza)", { skip: !hay }, async () => {
  const m = montar(); await m.runner.publicacionesReady; await new Promise(r => setTimeout(r, 300));   // la reparación corre tras cargar
  a.deepEqual(pend(m.runner, CANELO.run).map(p => p.red).sort(), ["Instagram", "Threads", "TikTok", "YouTube"]);
  a.ok(pend(m.runner, CANELO.run).every(p => p.retomable), "la reparación al cargar las enlazó");
  a.ok(m.log.some(l => /enlazadas de nuevo/.test(l)), m.log.join("|"));
  const plan = await m.runner.planRetomar(CANELO.bot, pend(m.runner, CANELO.run)[0].puntoId!);
  console.log("plan de retomar con la plantilla de hoy:", plan.plan?.tipo, "| punto v" + plan.punto?.tplVersion, "| hoy v" + m.store.bot(CANELO.bot)?.template?.version);
  a.notEqual(plan.plan?.tipo, "ok", "el punto ya no calza con la plantilla de hoy: antes esto cortaba todo en silencio");
});
test("aprobar TikTok (camino del botón «Aceptar y publicar»): se publica SOLO TikTok con lo guardado, no se reenvía nada más, no hay corrida nueva y quedan líneas en el registro", { skip: !hay }, async () => {
  const m = montar(); await m.runner.publicacionesReady;
  const antesRuns = m.runner.lastRecs?.size ?? 0, tt = pend(m.runner, CANELO.run).find(p => p.red === "TikTok")!;
  const r = await m.panel.publicarEnTodos([{ id: tt.id, red: "tiktok", via: "aprobar" }], [], undefined, true) as Array<{ red: string; estado: string; motivo?: string }>;
  console.log("resultado por canal:", JSON.stringify(r)); console.log("estados:", JSON.stringify(estadosRedes(m.runner, CANELO.run)));
  console.log("log:\n  " + m.log.filter(l => /\[publicaciones\]/.test(l)).join("\n  "));
  a.deepEqual(r.map(x => [x.red, x.estado]), [["tiktok", "publicado"]], JSON.stringify(r));
  a.deepEqual(estadosRedes(m.runner, CANELO.run), { instagram: "pendiente", tiktok: "publicada", threads: "pendiente", youtube: "pendiente" });
  a.deepEqual(llamadasConn.map(x => x.op), ["tiktok.publicar"], "la red doble recibió SOLO la publicación de TikTok (Instagram, Threads y YouTube no se reenvían)");
  a.equal(m.runner.lastRecs?.size ?? 0, antesRuns, "no hubo corrida nueva del flujo: el video no se volvió a dibujar");
  const lineas = m.log.filter(l => /\[publicaciones\]/.test(l)).join("\n");
  a.match(lineas, /publicar-en-todos pieza [0-9a-f]{8} red tiktok: inicio/); a.match(lineas, /aprobar pieza [0-9a-f]{8} red tiktok: inicio/); a.match(lineas, /publicar-en-todos .*: ok/);
  const res = m.posts.filter(p => p.type === "publicaciones:resultado").at(-1) as { resultados: Array<{ red: string; estado: string }>; mensaje: string; nivel: string };
  a.ok(res && res.resultados.some(x => x.red === "tiktok" && x.estado === "publicado") && res.nivel !== "error", JSON.stringify(res));
  // luego YouTube
  const yt = pend(m.runner, CANELO.run).find(p => p.red === "YouTube")!;
  const r2 = await m.panel.publicarEnTodos([{ id: yt.id, red: "youtube", via: "aprobar" }], [], undefined, true) as Array<{ red: string; estado: string }>;
  a.deepEqual(r2.map(x => [x.red, x.estado]), [["youtube", "publicado"]]); console.log("estados tras YouTube:", JSON.stringify(estadosRedes(m.runner, CANELO.run)));
  a.deepEqual(estadosRedes(m.runner, CANELO.run), { instagram: "pendiente", tiktok: "publicada", threads: "pendiente", youtube: "publicada" });
  a.deepEqual(llamadasConn.map(x => x.op), ["tiktok.publicar", "youtube.publicar"]);
});
test("0.37.12 · casillas por red: con TikTok y YouTube marcados (Instagram y Threads desmarcadas) el host envía SOLO esos dos pasos; las desmarcadas siguen pendientes, sin rechazar ni reenviar", { skip: !hay }, async () => {
  const m = montar(); await m.runner.publicacionesReady; llamadasConn.length = 0;
  const por = (red: string) => pend(m.runner, CANELO.run).find(p => p.red === red)!;
  const pasos = [{ id: por("TikTok").id, red: "tiktok", via: "aprobar" }, { id: por("YouTube").id, red: "youtube", via: "aprobar" }];
  const r = await m.panel.publicarEnTodos(pasos, [], undefined, true) as Array<{ red: string; estado: string }>;
  a.deepEqual(r.map(x => [x.red, x.estado]), [["tiktok", "publicado"], ["youtube", "publicado"]], "el resultado no inventa canales que la persona saltó");
  a.deepEqual(llamadasConn.map(x => x.op), ["tiktok.publicar", "youtube.publicar"], "la red doble no recibió nada de Instagram ni de Threads");
  a.deepEqual(estadosRedes(m.runner, CANELO.run), { instagram: "pendiente", tiktok: "publicada", threads: "pendiente", youtube: "publicada" }, "las desmarcadas quedan pendientes (ni rechazadas ni eliminadas)");
  a.ok(pend(m.runner, CANELO.run).every(p => p.estado === "pendiente" && p.retomable), "su revisión sigue viva y retomable");
});
test("si la red falla, la revisión vuelve a pendiente con el motivo exacto, el error llega a la ficha y queda en el registro", { skip: !hay }, async () => {
  const m = montar(); await m.runner.publicacionesReady; llamadasConn.length = 0; (globalThis as { __dobleFalla?: string }).__dobleFalla = "tiktok.publicar";
  try {
    const th = pend(m.runner, CANELO.run).find(p => p.red === "TikTok")!;
    const r = await m.panel.publicarEnTodos([{ id: th.id, red: "tiktok", via: "aprobar" }], [], undefined, true) as Array<{ red: string; estado: string; motivo?: string }>;
    a.equal(r[0].estado, "fallido"); a.match(r[0].motivo!, /TikTok rechazó la subida \(doble\)/);
    const p = m.runner.publicaciones.lista().find(x => x.id === th.id)!; a.equal(p.estado, "pendiente"); a.match(p.motivo!, /No se publicó en TikTok: .*TikTok rechazó la subida/);
    const res = m.posts.filter(x => x.type === "publicaciones:resultado").at(-1) as { nivel: string; mensaje: string }; a.equal(res.nivel, "error"); a.match(res.mensaje, /Falló: TikTok/);
    a.match(m.log.filter(l => /\[publicaciones\]/.test(l)).join("\n"), /publicar pieza [0-9a-f]{8} red tiktok: error · .*TikTok rechazó la subida/);
  } finally { delete (globalThis as { __dobleFalla?: string }).__dobleFalla; }
});
test("pieza en «ajustes» sin punto de control: la ficha dice ANTES de pulsar qué hará cada botón y no ofrece un botón mudo", { skip: !hay }, async () => {
  const m = montar(); await m.runner.publicacionesReady;
  const aj = m.runner.publicaciones.lista().filter(p => p.estado === "ajustes"); console.log("piezas en ajustes:", aj.map(p => `${p.titulo} (${p.id.slice(0, 8)})`).join(" · "));
  a.ok(aj.length >= 1, "el respaldo trae piezas en ajustes");
  const f = agruparPublicaciones(m.runner.publicaciones.lista() as never).find(x => x.registros.some(p => p.id === aj[0].id))!, html = fichaHtml(f);
  a.match(html, /Aceptar y publicar igual: envía esta pieza TAL COMO ESTÁ/); a.match(html, /produce una pieza nueva \(unos 5 min\)/); a.match(html, /Devolver al juez no publica nada/);
  a.doesNotMatch(html, /Esperando el punto de control/);
  console.log("plan «todos» de esa ficha:", JSON.stringify(planPublicarTodos(canalesDeFicha(f)).pasos), JSON.stringify(planPublicarTodos(canalesDeFicha(f)).fuera.map(x => x.motivo.slice(0, 80))));
});

// ---------------------------------------------------------------- 0.37.7 sobre el estado REAL copiado (respaldo 2026-12-01a)
const BRUNO = { bot: "fb11491f", run: "mx3kpcocuccg" };
test("0.37.7 · estado real: las 3 piezas fantasma de Bruno («Publicar en Instagram/Threads/TikTok», solo texto) se reparan al cargar y la pieza queda completa", { skip: !hay }, async () => {
  const m = montar(); await m.runner.publicacionesReady; await new Promise(r => setTimeout(r, 300));
  const lista = m.runner.publicaciones.lista(), de = (id: string) => lista.find(p => p.id.startsWith(id))!;
  const fantasmas = lista.filter(p => p.botId === BRUNO.bot && p.runId === BRUNO.run && p.at >= "2026-12-01");
  console.log("registros de la corrida de Bruno creados hoy:", fantasmas.map(p => `${p.id.slice(0, 8)} ${p.red} ${p.estado}${p.retirada ? " (retirada)" : ""} medios=${p.medios.length} titulo=${p.titulo ? "sí" : "no"}`).join(" · "));
  a.deepEqual([de("159229a3").medios.length, de("159229a3").titulo, de("159229a3").estado], [1, "Exploring File Uploads and Downloads in MCP", "pendiente"], "Instagram: la única de su red se re-enlazó al video y título");
  a.deepEqual([de("9031008d").medios.length, de("9031008d").titulo, de("9031008d").estado], [1, "Exploring File Uploads and Downloads in MCP", "pendiente"], "Threads igual");
  a.ok(de("159229a3").texto.startsWith("¿Falló la herramienta") && de("9031008d").texto.startsWith("¿Falló la herramienta"), "con el texto de SU red");
  a.deepEqual([de("1bde1094").retirada, de("1bde1094").estado], [true, "rechazada"], "TikTok: el bloqueo duplicado se retiró (ya hay otro de la misma corrida)");
  a.match(m.log.join("\n"), /revisiones sin video ni título: 2 enlazada\(s\).* 1 duplicada\(s\) retirada\(s\)/);
  // la bandeja: UNA pieza de Bruno (antes, dos fichas más tituladas con el nombre de la tarjeta)
  const fichas = agruparPublicaciones(lista as never).filter(f => f.registros[0].botId === BRUNO.bot && f.registros[0].runId === BRUNO.run);
  a.equal(fichas.length, 1, fichas.map(f => f.titulo).join(" | ")); a.equal(fichas[0].titulo, "Exploring File Uploads and Downloads in MCP");
  const html = fichaHtml(fichas[0]); a.match(html, /data-pub-approve="159229a3[^"]*"[^>]*>Aprobar y publicar en Instagram/); a.match(html, /data-pub-approve="9031008d[^"]*"[^>]*>Aprobar y publicar en Threads/); a.doesNotMatch(html, /Solo texto|<h3[^>]*>Publicar en /);
  // idempotente: otra carga no vuelve a tocar nada
  a.deepEqual(await m.runner.publicaciones.repararHuerfanas(), { retiradas: [], enlazadas: [] });
  // lo que hace el bot al retomar tras aprobar (preparar con la tarjeta de Threads cuyo video llega vacío): retoma ESA revisión y publica SU video y SU texto; no nace otra
  const th = de("9031008d"), vacio = { botId: th.botId, bot: th.bot, runId: th.runId, stepId: th.stepId, tarjeta: th.tarjeta, red: th.red, destino: th.destino, texto: "", titulo: "", carga: { kind: "conn", video: "", titulo: "", texto: "" }, medios: [] };
  const antes = m.runner.publicaciones.lista().length;
  await a.rejects(m.runner.publicaciones.preparar(vacio), (e: unknown) => e instanceof RevisionPendiente && e.id === th.id);
  await m.runner.publicaciones.decidir(th.id, true);
  const salida = await m.runner.publicaciones.preparar(vacio);
  console.log("retomar Threads de Bruno con el video vacío →", JSON.stringify({ id: salida.id.slice(0, 8), video: path.basename(String(salida.carga.video)), existe: fs.existsSync(String(salida.carga.video)), titulo: salida.carga.titulo, texto: String(salida.carga.texto).slice(0, 36) }));
  a.equal(salida.id, th.id); a.ok(fs.existsSync(String(salida.carga.video)), "su video existe"); a.ok(String(salida.carga.texto).startsWith("¿Falló la herramienta"), "con su texto");
  a.equal(m.runner.publicaciones.lista().length, antes, "no nació ninguna revisión nueva");
});
test("0.37.7 · estado real: Canelo «Probing DNS at Cloudflare» (en ajustes, con video): «Publicar en TikTok» publica ese video con su texto por el camino manual; la pieza sigue en ajustes", { skip: !hay }, async () => {
  const m = montar(); await m.runner.publicacionesReady; await new Promise(r => setTimeout(r, 300)); llamadasConn.length = 0;
  const aj = m.runner.publicaciones.lista().find(p => p.titulo === "Probing DNS at Cloudflare" && p.estado === "ajustes")!;
  a.ok(aj && aj.medios.some(x => x.tipo === "video"), "la pieza en ajustes trae su video");
  const f = agruparPublicaciones(m.runner.publicaciones.lista() as never).find(x => x.registros.some(p => p.id === aj.id))!;
  const canales = canalesDeFicha(f, { conexiones: { tiktok: { estado: "lista", cuenta: "TuCanal" } } }), tt = canales.find(k => k.red === "tiktok")!;
  console.log("canal TikTok:", JSON.stringify({ etiqueta: tt.e.etiqueta, puedePublicar: tt.e.puedePublicar, bloqueo: tt.bloqueo ?? null, observada: tt.observada, fuente: tt.fuente?.id.slice(0, 8), editable: tt.editable, texto: tt.texto }));
  a.deepEqual([tt.e.etiqueta, tt.e.puedePublicar, tt.bloqueo, tt.fuente?.id], ["Listo para publicar", true, undefined, aj.id], "antes: «Listo para publicar» con el botón apagado (bloqueo del juez)");
  const html = fichaHtml(f, { conexiones: { tiktok: { estado: "lista", cuenta: "TuCanal" } } }), p = html.match(/<section class="pub-canal-panel[^"]*"[^>]*data-pub-panel="tiktok"[^]*?<\/section>/)![0];
  a.match(p, /data-pub-en="[^"]+" data-red="tiktok"[^>]*>Publicar en TikTok<\/button>/); a.doesNotMatch(p, /<button[^>]*disabled/);
  // la persona escribe el texto en la ficha («Guardar texto») y publica
  await m.runner.publicaciones.guardarTexto(aj.id, "tiktok", "Probando el DNS de Cloudflare, paso a paso.");
  const r = await m.panel.publicarEnTodos([{ id: aj.id, red: "tiktok", via: "directo" }], [], undefined, true) as Array<{ red: string; estado: string; motivo?: string }>;
  console.log("«Publicar en TikTok» desde la pieza en ajustes →", JSON.stringify(r), "| red doble recibió:", JSON.stringify(llamadasConn.map(x => ({ op: x.op, cuenta: x.cuenta, titulo: x.titulo, video: path.basename(x.video ?? ""), privacidad: x.privacidad, texto: x.texto }))));
  if (r[0].estado !== "publicado") console.log("MOTIVO exacto que vería la persona:", r[0].motivo);
  a.deepEqual(r.map(x => [x.red, x.estado]), [["tiktok", "publicado"]], JSON.stringify(r));
  a.deepEqual(llamadasConn.map(x => x.op), ["tiktok.publicar"], "sale SOLO TikTok");
  a.equal(llamadasConn[0].texto, "Probando el DNS de Cloudflare, paso a paso."); a.equal(llamadasConn[0].titulo, "Probing DNS at Cloudflare"); a.match(llamadasConn[0].video!, /\.mp4$/);
  const despues = agruparPublicaciones(m.runner.publicaciones.lista() as never).filter(x => x.registros.some(q => q.runId === aj.runId && q.botId === aj.botId));
  a.equal(despues.length, 1, "una sola pieza: el video del dictamen es el de lo publicado"); a.equal(estadoFicha(despues[0]), "ajustes"); a.deepEqual(canalesPublicados(despues[0]), ["tiktok"]);
  a.equal(m.runner.publicaciones.lista().find(x => x.id === aj.id)!.estado, "ajustes", "publicar una red no resuelve el dictamen del juez");
});

// ---------------------------------------------------------------- 0.37.13 · de qué cuenta salió y «Publicar de nuevo», sobre el estado real copiado
import { destinoDeCanal } from "../webview/publicaciones";
test("0.37.13 · al publicar queda en el registro la CUENTA y la MARCA, y la ficha las muestra en el canal; «Publicar de nuevo» es la única puerta a un segundo envío", { skip: !hay }, async () => {
  const m = montar(); await m.runner.publicacionesReady; await new Promise(r => setTimeout(r, 300)); llamadasConn.length = 0;
  const aj = m.runner.publicaciones.lista().find(p => p.titulo === "Probing DNS at Cloudflare" && p.estado === "ajustes")!;
  a.ok(aj, "el respaldo trae la pieza");
  const r = await m.panel.publicarEnTodos([{ id: aj.id, red: "tiktok", via: "directo" }], [], undefined, true) as Array<{ red: string; estado: string; motivo?: string }>;
  a.deepEqual(r.map(x => [x.red, x.estado]), [["tiktok", "publicado"]], JSON.stringify(r));
  const pub = m.runner.publicaciones.lista().filter(p => p.botId === aj.botId && p.runId === aj.runId && p.red === "TikTok" && p.estado === "publicada");
  console.log("registro publicado:", JSON.stringify(pub.map(p => ({ id: p.id.slice(0, 8), cuentaId: p.cuentaId, cuentaNombre: p.cuentaNombre, marcaNombre: p.marcaNombre }))));
  a.equal(pub.length, 1); a.ok(pub[0].cuentaId && pub[0].cuentaNombre, "el registro guarda la cuenta"); a.ok(pub[0].marcaNombre, "y la marca");
  const f = agruparPublicaciones(m.runner.publicaciones.lista() as never).find(x => x.registros.some(p => p.id === aj.id))!;
  const tt = canalesDeFicha(f).find(k => k.red === "tiktok")!;
  a.deepEqual(destinoDeCanal(tt), { cuenta: pub[0].cuentaNombre, marca: pub[0].marcaNombre });
  const html = fichaHtml(f), panel = html.match(/<section class="pub-canal-panel[^"]*"[^>]*data-pub-panel="tiktok"[^]*?<\/section>/)![0];
  a.match(panel, new RegExp(`class="pub-canal-dest"[^>]*>${pub[0].cuentaNombre}`)); a.match(panel, /data-duplicar[^>]*>Publicar de nuevo en TikTok…/);
  // sin «duplicar», el doble envío sigue cerrado
  const r2 = await m.panel.publicarEnTodos([{ id: aj.id, red: "tiktok", via: "directo" }], [], undefined, true) as Array<{ red: string; estado: string; motivo?: string }>;
  a.equal(r2[0].estado, "fallido"); a.match(r2[0].motivo ?? "", /ya se public/i); a.equal(llamadasConn.filter(x => x.op === "tiktok.publicar").length, 1, "no salió una segunda vez");
  // con «duplicar» (lo que manda «Publicar de nuevo» tras el cuadro del IDE) sale una SEGUNDA publicación, con su propio registro y su cuenta
  await m.runner.publicarEnRed(aj.id, "tiktok", { duplicar: true });
  a.equal(llamadasConn.filter(x => x.op === "tiktok.publicar").length, 2, "la red doble recibió el segundo envío");
  const dos = m.runner.publicaciones.lista().filter(p => p.botId === aj.botId && p.runId === aj.runId && p.red === "TikTok" && p.estado === "publicada");
  a.equal(dos.length, 2, "dos registros publicados (el primero intacto)"); a.ok(dos.every(p => p.cuentaNombre && p.marcaNombre));
});
