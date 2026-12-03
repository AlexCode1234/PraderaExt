/**
 * PUBLICACIONES — PANTALLA ÚNICA (2026-11-28). Lógica pura, sin IDE: el adaptador que une la bandeja y la cola de cupos (src/publicacionesUnificada.ts),
 * el resumen por pradera, los filtros, la tarjeta y la ficha únicas (webview/publicaciones.ts) y la racha de confianza con la puerta del modo automático
 * (src/confianza.ts + src/runner/confianza.ts). La puerta dentro del motor real está en test/cadencia.ts («modo automático: …»).
 */
import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { PublicacionVista } from "../src/publicaciones";
import { registroDeCupo, unificarPublicaciones, textoCupo, estadoCupo, redesDeRegistros, tituloDePieza, pareceArchivo, primeraLinea, textoConfirmarLote, resumenLote, LOTE_MAXIMO, type PiezaDeCola } from "../src/publicacionesUnificada";
import { fixture200 } from "./fixtures/publicaciones-200-bots";
import { RACHA_MINIMA, activarAuto, aplicarEvento, confianzaVacia, decisionAuto, desactivarAuto, normalizarConfianza, ofreceAuto, rachaDe, textoActivarAuto, type EstadoConfianza } from "../src/confianza";
import { ConfianzaPublicacion, archivoConfianza } from "../src/runner/confianza";
import { agruparPublicaciones, estadoFicha, estadoTarjeta, filtrarFichas, pideAutorizacion, resumenPorPradera, fechaReferencia, origenTexto, fechaEspera, botsConPendientes, filasPorDia, quienSolto, edadTexto } from "../webview/fichaPublicacion";
import { canalesDeFicha, confianzaHtml, confianzaLinea, cuposHoyHtml, fichaHtml, filaHtml, filaPublicadaHtml, planPublicarTodos, alcanceLote, loteHtml, idsParaRechazar, resumenAgenda, MAX_CHIPS_BOT } from "../webview/publicaciones";
const AHORA2 = Date.parse("2026-11-29T15:00:00Z");
import { resumenPublicarTodos } from "../src/resumenPublicarTodos";

const AHORA = Date.parse("2026-11-28T15:00:00Z");
const hace = (h: number) => new Date(AHORA - h * 3_600_000).toISOString();
const cola = (o: Partial<PiezaDeCola> = {}): PiezaDeCola => ({ id: "c1", botId: "lunita", bot: "lunita", runId: "run-l", stepId: "principal/linkedin", tarjeta: "Publicar en LinkedIn", red: "linkedin",
  titulo: "¿Qué es un token?", texto: "Texto para LinkedIn", tipo: "imagen", requierePersona: true, at: hace(2), estado: "espera",
  medios: [{ campo: "image", archivo: "lamina.png", tipo: "imagen", hash: "L".repeat(64), src: "lamina.png" }], ...o });
const reg = (id: string, o: Partial<PublicacionVista> = {}): PublicacionVista => ({ id, botId: "homura", bot: "Homura", runId: "run-h", stepId: id, tarjeta: id, red: "Instagram", destino: "Cuenta IG",
  texto: `Texto ${id}`, titulo: "La taza que habla", at: hace(1), estado: "publicada", medios: [{ campo: "video", archivo: `${id}.mp4`, tipo: "video", hash: "H".repeat(64), src: `${id}.mp4` }], ...o });
const cuando = { hora: "08:30", hasta: "10:00", manana: true };

// ---------------------------------------------------------------- 1. adaptador: una pieza de la cola es un registro más
test("adaptador: cada estado de la cola de cupos se vuelve un registro con su cupo; lo enviado o descartado ya no está en la cola", () => {
  const por = registroDeCupo(cola(), cuando)!;
  assert.equal(por.id, "cupo:c1"); assert.equal(por.estado, "pendiente"); assert.equal(por.red, "LinkedIn"); assert.equal(por.redElegida, "linkedin");
  assert.deepEqual(por.cupo, { id: "c1", red: "linkedin", estado: "por-aprobar", hora: "08:30", hasta: "10:00", manana: true });
  assert.equal(textoCupo(por.cupo!), "Espera tu aprobación · cupo de mañana 08:30");
  assert.equal(registroDeCupo(cola({ aprobadaPor: "persona", aprobadaEn: hace(1) }))!.estado, "aprobada");
  assert.equal(registroDeCupo(cola({ requierePersona: false, aprobadaPor: "auto" }))!.cupo!.estado, "aprobada");
  assert.match(textoCupo(registroDeCupo(cola({ requierePersona: false, aprobadaPor: "auto" }), cuando)!.cupo!), /Aprobada por el modo automático · sale en su cupo de mañana 08:30/);
  assert.equal(registroDeCupo(cola({ estado: "fallida", motivo: "Falta la conexión" }))!.estado, "error");
  assert.equal(registroDeCupo(cola({ estado: "enviando" }))!.estado, "publicando");
  assert.equal(registroDeCupo(cola({ estado: "enviada" })), undefined);
  assert.equal(registroDeCupo(cola({ estado: "descartada" })), undefined);
  assert.equal(estadoCupo({ estado: "espera", requierePersona: true, aprobadaPor: "juez" }), "por-aprobar", "una aprobación del juez no basta donde se exige la tuya");
  assert.match(textoCupo(registroDeCupo(cola({ sinCupo: true }))!.cupo!), /sin cupo: sale al aprobarla/);
});

test("adaptador: la lámina que espera su cupo y el video con canales en la bandeja son el MISMO tipo de ficha; una pieza con canal en la cola y en la bandeja es UNA ficha", () => {
  const video = cola({ id: "c2", botId: "homura", bot: "Homura", runId: "run-h", tipo: "video", medios: [{ campo: "video", archivo: "copia.mp4", tipo: "video", hash: "H".repeat(64), src: "copia.mp4" }] });
  const lista = unificarPublicaciones([reg("ig"), reg("tt", { red: "TikTok", estado: "pendiente", retomable: true })], [cola(), video, cola({ id: "c3", estado: "enviada" })], p => p.id === "c1" ? cuando : undefined);
  assert.deepEqual(lista.map(p => p.id), ["ig", "tt", "cupo:c1", "cupo:c2"]);
  const fichas = agruparPublicaciones(lista);
  assert.equal(fichas.length, 2, "lámina de lunita + video de Homura (bandeja y cola juntos)");
  const homura = fichas.find(f => f.bot === "Homura")!, lunita = fichas.find(f => f.bot === "lunita")!;
  assert.deepEqual(homura.registros.map(r => r.id).sort(), ["cupo:c2", "ig", "tt"]);
  assert.equal(lunita.previa?.medios[0].tipo, "imagen", "la ficha muestra la lámina grande");
  assert.ok(pideAutorizacion(lunita) && pideAutorizacion(homura));
  // la MISMA tarjeta para las dos
  for (const f of [homura, lunita]) assert.match(filaHtml(f, ""), /^<button class="pub-row pub-row-revision /);
  assert.match(filaHtml(lunita, ""), /LinkedIn: Espera tu aprobación · cupo de mañana 08:30/);
  assert.deepEqual(redesDeRegistros(homura.registros), ["linkedin", "instagram", "tiktok"]);
});

// ---------------------------------------------------------------- 2. ficha única: canales, cuatro acciones, juez
test("ficha: el canal de la cola dice «Espera tu aprobación · cupo», su texto se edita y se aprueba por el camino de la cola; «Aceptar y publicar en todos» lo aprueba para su cupo", () => {
  const video = cola({ id: "c2", botId: "homura", bot: "Homura", runId: "run-h", tipo: "video", medios: [{ campo: "video", archivo: "copia.mp4", tipo: "video", hash: "H".repeat(64), src: "copia.mp4" }] });
  const [f] = agruparPublicaciones(unificarPublicaciones([reg("ig"), reg("tt", { red: "TikTok", estado: "pendiente", retomable: true })], [video], () => ({ hora: "20:30", hasta: "22:00", manana: false })));
  const ctx = { redesBot: ["linkedin", "instagram", "tiktok"] as const };
  const canales = canalesDeFicha(f, { redesBot: [...ctx.redesBot] });
  const li = canales.find(k => k.red === "linkedin")!;
  assert.equal(li.e.etiqueta, "Espera tu aprobación · cupo 20:30"); assert.equal(li.cupo?.estado, "por-aprobar"); assert.equal(li.editable, true); assert.equal(li.texto, "Texto para LinkedIn");
  const plan = planPublicarTodos(canales);
  assert.deepEqual(plan.pasos.map(p => [p.red, p.via, p.id]), [["tiktok", "aprobar", "tt"], ["linkedin", "cupo", "cupo:c2"]], "Instagram ya salió; LinkedIn queda aprobada para su cupo");
  const html = fichaHtml(f, { redesBot: [...ctx.redesBot] });
  assert.match(html, /data-cad-aprobar="c2" data-texto-de="pubCanal-ig-linkedin-txt">Aprobar para el cupo 20:30/);
  assert.match(html, /<textarea id="pubCanal-ig-linkedin-txt" rows="4" maxlength="5000" data-crece>Texto para LinkedIn<\/textarea>/);
  assert.match(html, /data-cad-descartar="c2">No publicar en LinkedIn/);
  assert.match(html, /data-pub-en="tt" data-red="linkedin"[^>]*>Publicar ahora en LinkedIn/, "sin esperar el cupo, por el envío de la ficha (consume su lugar en la cola)");
  assert.match(html, />Publicar en 2 canales</); assert.match(html, /Sale en TikTok\. LinkedIn queda aprobada para su cupo 20:30\./);
  // «Rechazar» deja sin publicar la revisión pendiente Y lo que espera en la cola
  assert.match(html, /data-pub-reject-ficha="tt cupo:c2">Rechazar/);
  // lo publicado: qué salió, cuándo, quién y con qué texto
  assert.match(html, /Texto publicado en Instagram:<\/p><div class="pub-text">Texto ig<\/div>/);
  // una pieza aprobada que espera su cupo no se vuelve a meter en «todos»; una fallida se informa
  const [fa] = agruparPublicaciones(unificarPublicaciones([], [cola({ aprobadaPor: "persona", aprobadaEn: hace(1) })], () => cuando));
  assert.deepEqual(planPublicarTodos(canalesDeFicha(fa)).pasos, []);
  assert.match(fichaHtml(fa), /No publicar en LinkedIn/);
  const [ff] = agruparPublicaciones(unificarPublicaciones([], [cola({ estado: "fallida", motivo: "La API devolvió 500" })]));
  assert.equal(planPublicarTodos(canalesDeFicha(ff)).fuera[0].red, "linkedin");
  assert.match(fichaHtml(ff), /data-cad-reencolar="c1">Revisé la red: volver a la cola/);
  assert.match(fichaHtml(ff), /data-pub-del-ficha="[^"]*"[^>]*>Eliminar<\/button>/, "0.37.10: lo de la cola también se elimina de Publicaciones (el anfitrión retira su entrada)");
});

test("ficha: cuatro acciones, observaciones del juez visibles con «vuelta N de 4» y «sin revisión visual» destacado", () => {
  const ciclo = { usadas: 2, max: 4, estado: "corrigiendo" as const, siguiente: 3, enCola: false, corriendo: false, fallas: ["Escena 2 (visual): el subtítulo tapa la cara."] };
  const aj = reg("aj", { red: "Producción", estado: "ajustes", runId: "run-v", motivo: "Sin revisión visual: ninguna conexión recibe imágenes.", ciclo, medios: [{ campo: "video", archivo: "v.mp4", tipo: "video", hash: "V".repeat(64), src: "v.mp4" }] });
  const [f] = agruparPublicaciones([aj]);
  assert.equal(estadoFicha(f), "ajustes");
  assert.equal(estadoTarjeta(f).texto, "Requiere ajustes del juez · vuelta 2 de 4");
  const html = fichaHtml(f);
  for (const b of ["Aceptar y publicar igual", ">Rechazar<", "data-pub-juez-abrir=\"aj\"", "Enviar ajustes propuestos por el juez (1)"]) assert.ok(html.includes(b), b);
  assert.match(html, /Vuelta 2 de 4 del juez · en corrección/);
  assert.match(html, /class="pub-observaciones[^"]*"[^]*<li>Escena 2 \(visual\): el subtítulo tapa la cara\.<\/li>/, "las observaciones se ven sin abrir nada");
  assert.match(html, /class="pub-sin-vision" role="alert"><b>Sin revisión visual\.<\/b>/);
  assert.match(html, /¿Qué viste o qué quieres que evalúe el juez\?/);
  assert.doesNotMatch(html, /alert\(|confirm\(|prompt\(/);
});

test("ficha publicada: en qué canales salió, el texto de cada canal, el enlace y si salió por tu aprobación o por el modo automático", () => {
  const li = reg("li", { red: "LinkedIn", publicadaEn: hace(3), origen: "auto", resultado: '{"url":"https://www.linkedin.com/feed/update/1"}', texto: "Post de LinkedIn" });
  const ig = reg("ig", { origen: "persona", publicadaEn: hace(2), resultado: '{"url":"https://www.instagram.com/p/x"}' });
  const [f] = agruparPublicaciones([li, ig]);
  assert.equal(f.pendiente, false);
  const html = fichaHtml(f);
  assert.match(html, /Histórico · publicada en LinkedIn, Instagram/);
  assert.match(html, /Salió por el modo automático \(sin tu revisión\)/); assert.match(html, /Salió con tu aprobación/);
  assert.match(html, /Texto publicado en LinkedIn:<\/p><div class="pub-text">Post de LinkedIn<\/div>/);
  assert.match(html, /href="https:\/\/www\.linkedin\.com\/feed\/update\/1"/);
  assert.equal(origenTexto({ estado: "pendiente", origen: "auto" }), "");
  assert.equal(fechaReferencia(f), Date.parse(hace(2)));
});

// ---------------------------------------------------------------- 3. resumen por pradera y filtros
test("resumen por pradera y bot: primero lo que espera al autor; contadores de autorización, ajustes, error y publicadas hoy / esta semana", () => {
  const items = unificarPublicaciones([
    reg("pub-hoy", { botId: "canelo", bot: "Canelo", runId: "r1", publicadaEn: hace(1) }),
    reg("pub-sem", { botId: "canelo", bot: "Canelo", runId: "r2", publicadaEn: hace(24 * 3), at: hace(24 * 3) }),
    reg("aj", { botId: "homura", bot: "Homura", runId: "r3", red: "Producción", estado: "ajustes", medios: [] }),
    reg("err", { botId: "homura", bot: "Homura", runId: "r4", estado: "error" }),
  ], [cola()]);
  const prad: Record<string, { id: string; nombre: string }> = { lunita: { id: "p1", nombre: "Educación" }, homura: { id: "p2", nombre: "Noticias" }, canelo: { id: "p2", nombre: "Noticias" } };
  const res = resumenPorPradera(agruparPublicaciones(items), b => prad[b], AHORA);
  assert.deepEqual(res.map(p => [p.nombre, p.autorizar, p.ajustes, p.error, p.hoy, p.semana]), [["Educación", 1, 0, 0, 0, 0], ["Noticias", 0, 1, 1, 1, 2]]);
  assert.deepEqual(res[1].bots.map(b => [b.bot, b.ajustes, b.error, b.hoy, b.semana]), [["Homura", 1, 1, 0, 0], ["Canelo", 0, 0, 1, 2]]);
});

test("filtros únicos: pestaña, pradera, bot, estado, canal y fecha; la lista pone primero lo que pide tu autorización", () => {
  const fichas = agruparPublicaciones(unificarPublicaciones([
    reg("pub", { botId: "canelo", bot: "Canelo", runId: "r1", publicadaEn: hace(1), titulo: "Publicada hoy" }),
    reg("vieja", { botId: "canelo", bot: "Canelo", runId: "r2", publicadaEn: hace(24 * 20), at: hace(24 * 20), titulo: "Publicada hace 20 días" }),
    reg("rech", { botId: "homura", bot: "Homura", runId: "r3", estado: "rechazada", titulo: "Rechazada" }),
    reg("aj", { botId: "homura", bot: "Homura", runId: "r4", red: "Producción", estado: "ajustes", medios: [], titulo: "Con ajustes", at: hace(0.5) }),
  ], [cola({ titulo: "Lámina por aprobar", at: hace(5) })]));
  const pr = (b: string) => b === "lunita" ? "p1" : "p2";
  const t = (o: Parameters<typeof filtrarFichas>[1]) => filtrarFichas(fichas, o, pr, AHORA).map(f => f.titulo);
  assert.deepEqual(t({ vista: "pendientes" }), ["Lámina por aprobar", "Con ajustes"], "primero lo que espera al autor aunque sea más vieja");
  assert.deepEqual(t({ vista: "publicadas" }), ["Publicada hoy", "Publicada hace 20 días"]);
  assert.equal(t({ vista: "todas" }).length, 5);
  assert.deepEqual(t({ vista: "publicadas", fecha: "semana" }), ["Publicada hoy"]);
  assert.deepEqual(t({ vista: "todas", pradera: "p1" }), ["Lámina por aprobar"]);
  assert.deepEqual(t({ vista: "todas", estado: "rechazada" }), ["Rechazada"]);
  assert.deepEqual(t({ vista: "todas", estado: "revision", canal: "linkedin" }), ["Lámina por aprobar"]);
  assert.deepEqual(t({ vista: "todas", bot: "canelo", texto: "hace 20" }), ["Publicada hace 20 días"]);
  // los cupos de hoy del bot (lo que era la «Agenda de hoy»): hora, canal, estado, motivo y enlace
  const h = cuposHoyHtml([{ clave: "k", botId: "lunita", bot: "lunita", red: "linkedin", hora: "08:30", estado: "hueco", texto: "Hueco: sin pieza aprobada." }, { clave: "k2", botId: "lunita", bot: "lunita", red: "linkedin", hora: "20:30", estado: "enviado", texto: "Enviado.", enlace: "https://x.test/p" }]);
  assert.match(h, /<li class="cad-hueco"[^>]*><b>08:30<\/b> LinkedIn · <em>Hueco<\/em><small>Hueco: sin pieza aprobada\.<\/small>/);
  assert.match(h, /<a href="https:\/\/x\.test\/p">ver<\/a>/);
  assert.equal(cuposHoyHtml([]), "");
});

// ---------------------------------------------------------------- 4. racha de confianza y modo automático
test("racha: aprobar directo suma (una vez por pieza); rechazar, devolver al juez, editar o aceptar con observaciones la reinicia", () => {
  let e = confianzaVacia();
  const at = "2026-11-28T10:00:00Z";
  e = aplicarEvento(e, "homura", ["linkedin"], { tipo: "aprobada", directo: true }, at, "homura|r1");
  e = aplicarEvento(e, "homura", ["linkedin"], { tipo: "aprobada", directo: true }, at, "homura|r1");
  assert.equal(rachaDe(e, "homura", "linkedin"), 1, "la misma pieza no suma dos veces");
  e = aplicarEvento(e, "homura", ["linkedin", "instagram"], { tipo: "aprobada", directo: true }, at, "homura|r2");
  assert.deepEqual([rachaDe(e, "homura", "linkedin"), rachaDe(e, "homura", "instagram")], [2, 1]);
  for (const [ev, motivo] of [[{ tipo: "rechazada" }, /rechazaste/], [{ tipo: "devuelta" }, /devolviste/], [{ tipo: "editada" }, /editaste/], [{ tipo: "aceptada-con-observaciones" }, /observaciones/], [{ tipo: "aprobada", directo: false }, /editaste/]] as const) {
    let x = aplicarEvento(e, "homura", ["linkedin"], { tipo: "aprobada", directo: true }, at, "homura|r3");
    assert.equal(rachaDe(x, "homura", "linkedin"), 3);
    x = aplicarEvento(x, "homura", ["linkedin"], ev, at, "homura|r4");
    assert.equal(rachaDe(x, "homura", "linkedin"), 0, JSON.stringify(ev));
    assert.match(x.bots.homura.canales.linkedin!.reinicio!.motivo, motivo);
    assert.equal(rachaDe(x, "homura", "instagram"), 1, "solo se reinicia el canal tocado");
  }
  assert.equal(rachaDe(e, "otro", "linkedin"), 0);
});

test("modo automático: se ofrece con racha ≥ 3, se activa por canal con auditoría (quién, cuándo, racha) y se puede volver a «con mi aprobación»", () => {
  let e: EstadoConfianza = confianzaVacia();
  for (let i = 0; i < 2; i++) e = aplicarEvento(e, "homura", ["linkedin"], { tipo: "aprobada", directo: true }, "2026-11-28T10:00:00Z", `homura|r${i}`);
  assert.equal(ofreceAuto(e, "homura", "linkedin"), false);
  const pronto = activarAuto(e, "homura", ["linkedin"], "persona", "2026-11-28T11:00:00Z");
  assert.deepEqual(pronto.activadas, []); assert.match(pronto.rechazadas[0].motivo, new RegExp(`hacen falta ${RACHA_MINIMA}`));
  e = aplicarEvento(e, "homura", ["linkedin", "instagram"], { tipo: "aprobada", directo: true }, "2026-11-28T10:00:00Z", "homura|r9");
  assert.equal(ofreceAuto(e, "homura", "linkedin"), true); assert.equal(ofreceAuto(e, "homura", "instagram"), false);
  const html = confianzaHtml("homura", "Homura", ["linkedin", "instagram"], e);
  assert.match(html, /data-conf-activar="linkedin" data-bot="homura">Este bot anda bien: dejar que publique solo en LinkedIn/);
  assert.match(html, /Instagram:<\/b> 1 seguida sin cambios · faltan 2/, "el contador se ve desde la primera");
  const r = activarAuto(e, "homura", ["linkedin", "instagram"], "persona", "2026-11-28T11:00:00Z");
  assert.deepEqual(r.activadas, ["linkedin"]); assert.equal(r.rechazadas[0].red, "instagram", "solo el canal con racha");
  assert.deepEqual(r.estado.bots.homura.auto.linkedin, { desde: "2026-11-28T11:00:00Z", por: "persona", racha: 3 });
  assert.deepEqual(r.estado.auditoria.map(x => [x.accion, x.red, x.por, x.racha]), [["activar", "linkedin", "persona", 3]]);
  assert.match(confianzaHtml("homura", "Homura", ["linkedin"], r.estado), /LinkedIn: publica solo<\/b>[^]*data-conf-desactivar="linkedin"[^>]*>Volver a «con mi aprobación»/, "el interruptor siempre visible");
  const off = desactivarAuto(r.estado, "homura", "linkedin", "persona", "2026-11-28T12:00:00Z");
  assert.equal(off.bots.homura.auto.linkedin, undefined); assert.equal(rachaDe(off, "homura", "linkedin"), 3, "volver a aprobar no castiga la racha");
  assert.equal(off.auditoria.at(-1)!.accion, "desactivar");
  // el cuadro modal dice claramente que publicará sin revisión
  const t = textoActivarAuto("Homura", ["linkedin"], { linkedin: 3 });
  assert.match(t.detalle, /publicará sin tu revisión en LinkedIn \(LinkedIn: 3 seguidas sin cambios\)/); assert.match(t.detalle, /2 al día por cuenta de LinkedIn/); assert.equal(t.boton, "Publicar sin mi revisión");
  // lo leído de disco se normaliza: redes desconocidas y basura fuera
  assert.deepEqual(normalizarConfianza({ bots: { x: { canales: { linkedin: { seguidas: "3" }, myspace: { seguidas: 9 } }, auto: { linkedin: { desde: "d", por: "p", racha: 3 }, foo: {} } } }, auditoria: [{ botId: "x", red: "nope" }] }),
    { bots: { x: { canales: { linkedin: { seguidas: 3 } }, auto: { linkedin: { desde: "d", por: "p", racha: 3 } } } }, auditoria: [] });
});

test("puerta del modo automático: sale sola SOLO con el canal en automático y el juez aprobando sin observaciones y con revisión visual", () => {
  const auto = { desde: "x", por: "persona", racha: 3 }, ok = { aprobo: true, visual: true, observaciones: 0, agotada: false };
  assert.deepEqual(decisionAuto(undefined, ok), { publicaSolo: false }, "por defecto todo sigue con aprobación");
  assert.deepEqual(decisionAuto(auto, ok), { publicaSolo: true });
  for (const [d, motivo] of [[undefined, /no aprobó/], [{ ...ok, aprobo: false }, /no aprobó/], [{ ...ok, visual: false }, /revisión visual/], [{ ...ok, observaciones: 2 }, /observaciones/], [{ ...ok, agotada: true }, /agotó/], [{ ...ok, aceptadaPorPersona: true }, /aceptó con observaciones/]] as const) {
    const r = decisionAuto(auto, d);
    assert.equal(r.publicaSolo, false); assert.match((r as { motivo: string }).motivo, motivo);
  }
});

test("confianza persistida: otra ventana que vuelve el canal a «con mi aprobación» cierra la puerta en la siguiente consulta", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-confianza-"));
  const a = new ConfianzaPublicacion(archivoConfianza(dir)), b = new ConfianzaPublicacion(archivoConfianza(dir));
  await a.cargar(); await b.cargar();
  for (let i = 0; i < 3; i++) await a.registrar("homura", ["linkedin"], { tipo: "aprobada", directo: true }, `homura|r${i}`);
  assert.deepEqual(await a.activar("homura", ["linkedin"], "persona"), { activadas: ["linkedin"], rechazadas: [] });
  const ok = { aprobo: true, visual: true, observaciones: 0, agotada: false };
  assert.equal((await b.decision("homura", "linkedin", ok)).publicaSolo, true, "la otra ventana lo lee de disco");
  await b.desactivar("homura", "linkedin", "persona");
  assert.equal((await a.decision("homura", "linkedin", ok)).publicaSolo, false);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "confianza-publicacion.json"), "utf8")).auditoria.map((x: { accion: string }) => x.accion), ["activar", "desactivar"]);
  assert.equal(fs.readdirSync(dir).filter(f => f.endsWith(".tmp")).length, 0, "sin temporales sueltos");
});

test("«Aceptar y publicar en todos» con una pieza de la cola: el aviso dice que quedó aprobada para su cupo, no «Enviado»", () => {
  const r = resumenPublicarTodos([{ red: "instagram", estado: "publicado" }, { red: "linkedin", estado: "en-cupo", motivo: "20:30" }]);
  assert.equal(r.mensaje, "Enviado a Instagram. Aprobado para su cupo: LinkedIn (20:30).");
  assert.equal(r.nivel, undefined); assert.equal(r.todosSalieron, false);
  assert.equal(resumenPublicarTodos([{ red: "linkedin", estado: "en-cupo" }]).mensaje, "Aprobado para su cupo: LinkedIn.");
});

// ---------------------------------------------------------------- v2 a escala (2026-11-29): 200 bots, 40 praderas, 600 piezas
test("escala: el fixture de 200 bots arma la bandeja por PIEZA (no por bot), la que más espera primero, con títulos reales", () => {
  const fx = fixture200(AHORA2);
  const fichas = agruparPublicaciones(fx.items);
  assert.equal(new Set(fx.items.map(p => p.botId)).size <= 200, true);
  assert.equal(fx.bots.length, 200); assert.equal(new Set(Object.values(fx.praderaDe).map(p => p.id)).size, 40);
  assert.equal(fichas.length, 600, "600 piezas");
  const pr = (b: string) => fx.praderaDe[b].id;
  const bandeja = filtrarFichas(fichas, { vista: "pendientes", orden: "antiguas" }, pr, AHORA2);
  assert.equal(bandeja.filter(f => estadoFicha(f) === "revision").length, 180, "180 por autorizar");
  assert.equal(bandeja.filter(f => estadoFicha(f) === "ajustes").length, 30, "30 con ajustes del juez");
  assert.equal(filtrarFichas(fichas, { vista: "publicadas" }, pr, AHORA2).length, 390, "390 publicadas");
  // primero lo que pide autorización, la más antigua arriba
  const rev = bandeja.filter(f => estadoFicha(f) === "revision");
  assert.deepEqual(bandeja.slice(0, 180).map(f => estadoFicha(f)), rev.map(() => "revision"));
  for (let i = 1; i < rev.length; i++) assert.ok(fechaEspera(rev[i - 1]) <= fechaEspera(rev[i]), "más antigua primero");
  // una fila por pieza: 210 filas, aunque Homura tenga 14
  assert.equal(new Set(bandeja.map(f => f.id)).size, 210);
  assert.ok(bandeja.filter(f => f.bot === "Homura").length >= 14);
  // títulos: nunca un nombre de archivo («0.png»); sin título, la primera línea del texto
  for (const f of fichas) { assert.ok(!pareceArchivo(f.titulo), f.titulo); assert.doesNotMatch(filaHtml(f, "").match(/<span class="pub-row-tit">([^<]*)</)![1], /\.(png|mp4)$/); }
  const sinTitulo = fichas.find(f => f.registros.every(r => !r.titulo) && f.pendiente)!;
  assert.match(sinTitulo.titulo, /^(Cómo|Tres|¿Qué|Guía|El día|Recetas|Ruta|Por qué|Mantención|Cinco)/);
});

test("escala: chips SOLO de bots con pendientes (8 a la vista + «más…»), praderas como filtro y cualquier pieza a ≤ 2 acciones", () => {
  const fx = fixture200(AHORA2), fichas = agruparPublicaciones(fx.items), pr = (b: string) => fx.praderaDe[b].id, nom = (b: string) => fx.praderaDe[b].nombre;
  const chips = botsConPendientes(fichas);
  assert.ok(chips.length > MAX_CHIPS_BOT, "hay más bots con pendientes que chips visibles");
  assert.deepEqual(chips.slice(0, 3).map(c => [c.bot, c.n]), [["Homura", 15], ["Canelo", 9], ["Bruno", 8]], "el que más espera primero (cuenta lo por autorizar y lo que el juez corrige)");
  assert.ok(chips.every(c => c.n > 0), "un bot sin pendientes no ocupa espacio");
  assert.ok(chips.length < 200);
  // ≤ 2 acciones: «/» y escribir bot + título deja la pieza entre las 5 primeras (los títulos se repiten entre bots: el bot desempata)
  const pend = filtrarFichas(fichas, { vista: "pendientes", orden: "antiguas" }, pr, AHORA2);
  for (const f of pend) {
    const r = filtrarFichas(fichas, { vista: "pendientes", texto: `${f.bot} ${f.titulo}`, orden: "antiguas" }, pr, AHORA2, nom);
    assert.ok(r.slice(0, 5).includes(f), `${f.bot} · ${f.titulo} quedó en la posición ${r.indexOf(f)}`);
  }
  // la pradera es filtro (con su nombre en el buscador también)
  const costa = filtrarFichas(fichas, { vista: "pendientes", pradera: "pr01" }, pr, AHORA2);
  assert.ok(costa.length > 0 && costa.every(f => pr(f.registros[0].botId) === "pr01"));
  assert.equal(filtrarFichas(fichas, { vista: "pendientes", texto: "Costa Norte" }, pr, AHORA2, nom).length, costa.length);
  // «Bots en automático» es un filtro
  const auto = new Set(Object.entries(fx.confianza.bots).filter(([, b]) => Object.keys(b.auto).length).map(([id]) => id));
  assert.ok(filtrarFichas(fichas, { vista: "todas", bots: auto }, pr, AHORA2).every(f => auto.has(f.registros[0].botId)));
});

test("escala: la ficha dice la confianza donde se decide y la tabla de publicadas va por día con enlace por canal y quién la soltó", () => {
  const fx = fixture200(AHORA2), fichas = agruparPublicaciones(fx.items);
  const homura = fichas.find(f => f.bot === "Homura" && f.pendiente && estadoFicha(f) === "revision")!;
  const html = fichaHtml(homura, { confianza: fx.confianza, redesBot: fx.redesDe[homura.registros[0].botId] }, { pos: 1, total: 210, pradera: "Costa Norte", delBot: 14 });
  assert.match(html, /<b>Homura<\/b> · 3 de 3 aprobadas directo en [^→]*→<\/span><button[^>]*data-conf-activar="[^"]+"[^>]*>Dejar que publique solo</);
  assert.match(html, /data-pub-sel-bot="bot001">Seleccionar las 14 de Homura</);
  assert.match(html, /<span>1 de 210<\/span>/);
  assert.match(html, /<section class="pub-barra"[^]*data-pub-todos/, "la barra de acciones va al pie");
  const canelo = fichas.find(f => f.bot === "Canelo")!;
  assert.match(confianzaLinea(canelo.registros[0].botId, "Canelo", ["linkedin", "instagram"], fx.confianza), /<b>Canelo publica solo<\/b> en LinkedIn[^]*data-conf-desactivar="linkedin"[^>]*>Revocar LinkedIn</);
  const pubs = filtrarFichas(fichas, { vista: "publicadas" });
  const tabla = filasPorDia(pubs);
  assert.equal(tabla.filter(x => x.tipo === "pieza").length, 390);
  const dias = tabla.filter((x): x is Extract<typeof x, { tipo: "dia" }> => x.tipo === "dia");
  assert.equal(dias.reduce((s, d) => s + d.n, 0), 390); assert.ok(dias.length >= 9 && dias.length <= 12);
  const fila = filaPublicadaHtml(pubs[0], "");
  assert.match(fila, /href="https:\/\/example\.test\/[a-z]+\/\d+"/); assert.match(fila, /pb-quien-(auto|tu|otro)">(Automático|Tú|El bot)</);
  assert.equal(quienSolto({ registros: [{ ...pubs[0].registros[0], origen: "auto" }] }), "Automático");
});

test("escala: selección múltiple — cada botón del lote respeta la selección y dice cuántas afecta", () => {
  const fx = fixture200(AHORA2), fichas = agruparPublicaciones(fx.items);
  const pend = filtrarFichas(fichas, { vista: "pendientes", orden: "antiguas" });
  const aj = pend.find(f => estadoFicha(f) === "ajustes")!, rev = pend.filter(f => estadoFicha(f) === "revision").slice(0, 4);
  const a = alcanceLote([...rev, aj], f => ({ redesBot: fx.redesDe[f.registros[0].botId] }));
  assert.equal(a.total, 5); assert.equal(a.publicar.length, 4); assert.deepEqual(a.noPublica.map(x => x.f.id), [aj.id]);
  assert.equal(a.rechazar.length, 5, "una pieza en ajustes SIEMPRE se puede rechazar (2026-11-30)");
  assert.ok(a.publicar.every(x => x.pasos.length > 0 && rev.includes(x.f)), "solo lo elegido");
  const html = loteHtml(a);
  assert.match(html, /data-lote-publicar>Aprobar y publicar 4 de 5</); assert.match(html, /data-lote-rechazar>Rechazar las 5</);
  assert.match(html, /<h3>5 piezas elegidas<\/h3>/); assert.match(html, /1 no se publica desde el lote/);
  // tope por vez: 70 elegidas → se procesan 50 y se avisa
  const grande = alcanceLote(pend.filter(f => estadoFicha(f) === "revision").slice(0, 70));
  assert.equal(grande.publicar.length + grande.noPublica.length, LOTE_MAXIMO); assert.equal(grande.sobran, 20);
  assert.match(loteHtml(grande), /Se procesan 50 por vez: quedan 20/);
  // el mismo criterio que el botón de la ficha
  for (const f of rev) assert.deepEqual(a.rechazar.find(x => x.f === f)!.ids, idsParaRechazar(f));
  // el cuadro único del lote y su aviso final
  const t = textoConfirmarLote("publicar", rev.map(f => f.titulo));
  assert.equal(t.boton, "Publicar 4 piezas"); assert.match(t.detalle, new RegExp(`• ${rev[0].titulo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  assert.deepEqual(resumenLote("publicar", [{ titulo: "A", canales: [{ estado: "publicado" }] }, { titulo: "B", canales: [], error: "sin conexión." }]), { mensaje: "1 de 2 piezas aprobadas y publicadas (o en su cupo). Con problemas: «B» (sin conexión).", nivel: "warn" });
  assert.equal(resumenLote("rechazar", [{ titulo: "A", canales: [] }]).mensaje, "1 de 1 pieza rechazada: no se publica nada.");
});

test("título de la pieza: nunca un nombre de archivo; primera línea del texto sin hashtags ni enlaces", () => {
  assert.equal(tituloDePieza([{ titulo: "0.png", texto: "#ia #pyme\nhttps://x.test/a\nLa taza que habla y otras historias\nresto" }]), "La taza que habla y otras historias");
  assert.equal(tituloDePieza([{ texto: "" , tarjeta: "Publicar en LinkedIn" }]), "Publicar en LinkedIn");
  assert.equal(tituloDePieza([{ texto: "", tarjeta: "final.mp4", bot: "lunita" }]), "Pieza de lunita");
  assert.ok(primeraLinea("a ".repeat(100), 20).endsWith("…"));
  assert.ok(pareceArchivo("0.png") && pareceArchivo("C:/x/y") && !pareceArchivo("La lámina 0"));
  assert.equal(edadTexto(AHORA2 - 5 * 60_000, AHORA2), "hace 5 min"); assert.equal(edadTexto(AHORA2 - 50 * 3_600_000, AHORA2), "hace 2 d");
  assert.deepEqual(resumenAgenda([{ clave: "a", botId: "b", bot: "B", red: "linkedin", hora: "08:30", estado: "hueco", texto: "" }, { clave: "b", botId: "b", bot: "B", red: "linkedin", hora: "20:30", estado: "enviado", texto: "" }]), { huecos: 1, texto: "1 hueco hoy · 1 enviado" });
});
