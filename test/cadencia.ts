/**
 * CADENCIA POR BOT Y CANAL (2026-11-28, pedido del autor): LinkedIn 2 cupos al día (mañana y noche) que se llenan SOLO con piezas que aprueba la persona;
 * otras redes con sus cupos. Reloj simulado y dobles de envío; la cola de cupos es la REAL (src/runner/cadencia.ts) sobre una carpeta temporal y se relee
 * desde OTRA instancia para probar que un reinicio no duplica ni pierde.
 */
import { strict as a } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { ColaCupos, archivoCadencia, motivoNoProducir, type BotCadencia, type DepsTick, type PiezaEnEspera } from "../src/runner/cadencia";
import { actualizarLeccionesLunita, actualizarDireccionLunita, actualizarSuministroLunita, CRON_NOTICIAS_LUNITA, PASO_LECCION_DEL_DIA } from "../src/leccionesLunita";
import { validateFlow } from "../src/agent/contract";
import { Store } from "../src/store";
import { EventEmitter, hooks, shown } from "./vscode-stub";
import { HORAS_CEDIDO, HORAS_VENCE_APROBACION, cuposDeCuentas, cuentaDeBot, agendaDeHoy, cadenciaBot, canalEnCola, revisionHumanaDeCanal, conEnlaceDestino, cuposDelDia, fechaLocal, instanteLocal, migracionCadencia, planMigracionCadencia, MIGRACION_CADENCIA_HECHA, MIGRACION_CADENCIA_REPARADA, MIGRACION_CADENCIA_REPARADA_V2, modoDeCanal, planProduccion, requierePersona, topeEnEspera, type CadenciaBot } from "../src/cadencia";
import { cadenciaHtml, horasSugeridas, leerHoras } from "../webview/cadencia";
import { canalesDeFicha, cuposHoyHtml, fichaHtml } from "../webview/publicaciones";
import { agruparPublicaciones, pideAutorizacion } from "../webview/fichaPublicacion";
import { unificarPublicaciones } from "../src/publicacionesUnificada";
import { ConfianzaPublicacion, archivoConfianza } from "../src/runner/confianza";
import { copiarBotAMarca } from "../src/copiarBot";
import { FlowRunner } from "../src/runner/engine";
import { PraderaPanel } from "../src/panel";
import { RevisionesPublicacion, RevisionPendiente, type ArchivoRevisiones } from "../src/runner/publicaciones";
import type { RedVideo } from "../src/publicaciones";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "pradera-cadencia-"));
const MIN = 60_000;
const LI2: CadenciaBot = { canales: { linkedin: { horas: ["08:30", "20:30"], modo: "revision" } } };
const horaChile = (t: number) => new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(t));

function video(dir: string, nombre: string, contenido = nombre): string { const f = path.join(dir, `${nombre}.mp4`); fs.writeFileSync(f, contenido); return f; }
/** Reloj simulado de las aprobaciones (H7: vencen a las 48 h): avanza con cada tick de los dobles. */
const RELOJ = { t: Date.UTC(2026, 10, 30, 3) };
async function cola(dir: string) { const c = new ColaCupos(archivoCadencia(dir), undefined, () => new Date(RELOJ.t)); await c.cargar(); return c; }
async function pieza(c: ColaCupos, dir: string, o: { botId?: string; red?: RedVideo; nombre: string; persona?: boolean; aprobadaPor?: "juez" | "directo"; tope?: number }) {
  const r = await c.guardarEnEspera({ botId: o.botId ?? "lunita", bot: "Lunita", runId: `run-${o.nombre}`, stepId: "principal/publicar", tarjeta: "Publicar", red: o.red ?? "linkedin", titulo: o.nombre, texto: `Texto de ${o.nombre}`,
    medios: [{ campo: "video", archivo: video(dir, o.nombre), tipo: "video" }], requierePersona: o.persona ?? true, ...(o.aprobadaPor ? { aprobadaPor: o.aprobadaPor } : {}), ...(o.tope !== undefined ? { tope: o.tope } : {}) });
  return r;
}
/** Dobles: cada envío queda anotado; el canal está listo salvo que se diga otra cosa. */
function deps(bots: BotCadencia[], enviados: Array<{ id: string; red: RedVideo; t: number }>, extra: Partial<DepsTick> = {}) {
  let t = 0;
  const d = (ahora: number): DepsTick => (RELOJ.t = ahora, { ahora: new Date(ahora), bots, canalListo: async () => ({ listo: true }), enviar: async (p: PiezaEnEspera, red) => { enviados.push({ id: p.id, red, t: ahora }); return `Publicada en LinkedIn. https://www.linkedin.com/feed/update/${p.id}`; }, ...extra });
  return { d, set t(v: number) { t = v; }, get t() { return t; } };
}
/** Avanza el reloj de minuto en minuto entre dos instantes, como el temporizador del motor. */
async function correr(c: ColaCupos, desde: number, hasta: number, d: (t: number) => DepsTick) { for (let t = desde; t <= hasta; t += MIN) await c.tick(d(t)); }

// ---------------------------------------------------------------- reloj y zona horaria
test("dos ventanas al día con reloj simulado: exactamente dos envíos, a las 08:30 y 20:30 de Chile", async () => {
  const dir = tmp(), c = await cola(dir), enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
  for (const n of ["p1", "p2", "p3"]) { const r = await pieza(c, dir, { nombre: n }); await c.aprobar(r.pieza!.id); RELOJ.t += MIN; }
  const bots: BotCadencia[] = [{ id: "lunita", name: "Lunita", cadencia: LI2, conHorario: true }];
  const dia = "2026-11-30", ini = instanteLocal(dia, "00:00"), fin = instanteLocal(dia, "23:59");
  await correr(c, ini, fin, deps(bots, enviados).d);
  a.equal(enviados.length, 2, "un cupo = un envío");
  a.deepEqual(enviados.map(e => horaChile(e.t)), ["08:30", "20:30"]);
  a.deepEqual(enviados.map(e => e.id), c.estado.espera.filter(p => p.titulo !== "p3").map(p => p.id), "sale la aprobada más antigua primero");
  a.equal(c.estado.espera.find(p => p.titulo === "p3")!.estado, "espera", "la tercera espera el cupo de mañana: no se adelanta");
  const e = c.estado.cupos;
  a.equal(e[`linkedin|bot:lunita|${dia}|08:30`].estado, "enviado"); a.match(e[`linkedin|bot:lunita|${dia}|08:30`].enlace ?? "", /^https:\/\/www\.linkedin\.com\//);
});

test("cambio de hora de Chile: días de 25 y 23 horas mantienen las horas locales y siguen siendo dos envíos", async () => {
  // 2026-04-05 00:00 se vuelve a 23:00 del 04 (día de 25 h); 2026-09-06 00:00 salta a 01:00 (día de 23 h)
  a.equal((instanteLocal("2026-04-05", "00:00") - instanteLocal("2026-04-04", "00:00")) / 3_600_000, 25);
  a.equal((instanteLocal("2026-09-07", "00:00") - instanteLocal("2026-09-06", "00:00")) / 3_600_000, 23);
  for (const [dia, sig, horasEntre] of [["2026-04-04", "2026-04-05", 13], ["2026-09-05", "2026-09-06", 11]] as const) {
    RELOJ.t = instanteLocal(dia, "00:00");
    const cs = [...cuposDelDia("b", LI2, dia), ...cuposDelDia("b", LI2, sig)];
    a.deepEqual(cs.map(x => horaChile(x.inicio)), ["08:30", "20:30", "08:30", "20:30"], `horas locales ${dia}`);
    a.equal((cs[2].inicio - cs[1].inicio) / 3_600_000, horasEntre, "la noche de cambio dura una hora más o menos; los cupos no se corren");
    const dir = tmp(), c = await cola(dir), enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
    for (const n of ["a", "b", "c", "d", "e"]) { const r = await pieza(c, dir, { nombre: n }); await c.aprobar(r.pieza!.id); }
    await correr(c, instanteLocal(dia, "00:00"), instanteLocal(sig, "23:59"), deps([{ id: "lunita", name: "Lunita", cadencia: LI2, conHorario: true }], enviados).d);
    a.deepEqual(enviados.map(e => `${fechaLocal(e.t)} ${horaChile(e.t)}`), [`${dia} 08:30`, `${dia} 20:30`, `${sig} 08:30`, `${sig} 20:30`]);
  }
});

// ---------------------------------------------------------------- huecos
test("sin pieza aprobada: el cupo queda HUECO con motivo, no se inventa ni se adelanta otra", async () => {
  const dir = tmp(), c = await cola(dir), enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
  const bots: BotCadencia[] = [{ id: "lunita", name: "Lunita", cadencia: LI2, conHorario: true }];
  await correr(c, instanteLocal("2026-11-30", "08:00"), instanteLocal("2026-11-30", "10:00"), deps(bots, enviados).d);
  a.equal(enviados.length, 0);
  a.equal(c.estado.cupos["linkedin|bot:lunita|2026-11-30|08:30"], undefined, "con la ventana abierta el cupo espera, no es hueco todavía");
  await c.tick(deps(bots, enviados).d(instanteLocal("2026-11-30", "10:01")));
  a.deepEqual(c.estado.cupos["linkedin|bot:lunita|2026-11-30|08:30"], { ...c.estado.cupos["linkedin|bot:lunita|2026-11-30|08:30"], estado: "hueco", motivo: "sin pieza aprobada" }, "al vencer la ventana: hueco con motivo");
  // una pieza que llega DESPUÉS de vencer la ventana no se manda tarde en ese cupo: espera el siguiente
  const r = await pieza(c, dir, { nombre: "tarde" }); await c.aprobar(r.pieza!.id);
  await correr(c, instanteLocal("2026-11-30", "10:02"), instanteLocal("2026-11-30", "20:29"), deps(bots, enviados).d);
  a.equal(enviados.length, 0, "no se adelanta al cupo de la noche");
  await c.tick(deps(bots, enviados).d(instanteLocal("2026-11-30", "20:30")));
  a.equal(enviados.length, 1);
});

test("ventana vencida más de 90 minutos (IDE cerrado en la mañana): hueco, no envío tardío", async () => {
  const dir = tmp(), c = await cola(dir), enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
  const r = await pieza(c, dir, { nombre: "lista" }); await c.aprobar(r.pieza!.id);
  const bots: BotCadencia[] = [{ id: "lunita", name: "Lunita", cadencia: LI2, conHorario: true }];
  await c.tick(deps(bots, enviados).d(instanteLocal("2026-11-30", "10:01")));      // 08:30 + 91 min
  a.equal(enviados.length, 0);
  a.equal(c.estado.cupos["linkedin|bot:lunita|2026-11-30|08:30"].estado, "hueco"); a.match(c.estado.cupos["linkedin|bot:lunita|2026-11-30|08:30"].motivo!, /ventana vencida/);
  // dentro de la tolerancia (igual a 90) sí sale; la tolerancia se configura
  const c2 = await cola(tmp()), d2 = tmp(), r2 = await pieza(c2, d2, { nombre: "x" }); await c2.aprobar(r2.pieza!.id);
  await c2.tick(deps(bots, enviados).d(instanteLocal("2026-11-30", "10:00"))); a.equal(enviados.length, 1);
  const c3 = await cola(tmp()), d3 = tmp(), r3 = await pieza(c3, d3, { nombre: "y" }); await c3.aprobar(r3.pieza!.id);
  await c3.tick(deps([{ ...bots[0], cadencia: { ...LI2, toleranciaMin: 15 } }], enviados).d(instanteLocal("2026-11-30", "08:50")));
  a.equal(enviados.length, 1, "con 15 minutos de tolerancia, 08:50 ya es hueco"); a.equal(c3.estado.cupos["linkedin|bot:lunita|2026-11-30|08:30"].estado, "hueco");
});

// ---------------------------------------------------------------- LinkedIn: sale solo lo que aprueba la persona
test("LinkedIn con pieza aprobada solo por el juez NO sale; tras aprobarla la persona, sí", async () => {
  const bot = { publicacion: "juez", cadencia: LI2 };
  a.equal(modoDeCanal(bot, "linkedin"), "revision"); a.equal(modoDeCanal(bot, "instagram"), "juez", "el resto hereda el modo del bot");
  a.equal(modoDeCanal({ publicacion: "juez" }, "linkedin"), "revision", "bot por juez: LinkedIn es revisión humana aunque no tenga cadencia");
  a.equal(modoDeCanal({ publicacion: "directo" }, "linkedin"), "directo", "«Publicar directamente» elegido por la persona y sin cadencia: se respeta");
  a.equal(modoDeCanal({ publicacion: "directo", cadencia: { canales: {} } }, "linkedin"), "revision", "con cadencia, LinkedIn vuelve a revisión humana por defecto");
  a.equal(requierePersona(bot, "linkedin", true), true, "el dictamen del juez no basta en LinkedIn");
  a.equal(requierePersona(bot, "instagram", true), false);
  a.equal(canalEnCola({ publicacion: "juez" }, "linkedin"), false, "sin cadencia no hay cola de cupos (QA M2)");
  a.equal(revisionHumanaDeCanal({ publicacion: "juez" }, "linkedin"), true, "bot por juez sin cadencia: LinkedIn va a la revisión de la bandeja");
  a.equal(canalEnCola(bot, "linkedin"), true, "con cadencia en LinkedIn, sí");
  a.equal(canalEnCola({ publicacion: "juez" }, "instagram"), false);
  const dir = tmp(), c = await cola(dir), enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
  const r = await pieza(c, dir, { nombre: "juzgada", persona: requierePersona(bot, "linkedin", true), aprobadaPor: "juez" });
  a.equal(r.pieza!.aprobadaPor, undefined, "una pieza que requiere persona no queda aprobada por el juez");
  const bots: BotCadencia[] = [{ id: "lunita", name: "Lunita", cadencia: LI2, conHorario: true }];
  await c.tick(deps(bots, enviados).d(instanteLocal("2026-11-30", "08:30")));
  a.equal(enviados.length, 0); await c.tick(deps(bots, enviados).d(instanteLocal("2026-11-30", "10:01")));
  a.match(c.estado.cupos["linkedin|bot:lunita|2026-11-30|08:30"].motivo!, /1 esperando tu aprobación/);
  await c.aprobar(r.pieza!.id, "Texto refinado por el autor");
  await c.tick(deps(bots, enviados).d(instanteLocal("2026-11-30", "20:31")));
  a.equal(enviados.length, 1); a.equal(c.estado.espera[0].texto, "Texto refinado por el autor"); a.equal(c.estado.espera[0].estado, "enviada");
  // en un canal por juez, el dictamen sí alcanza
  const c2 = await cola(tmp()), d2 = tmp();
  await pieza(c2, d2, { red: "instagram", nombre: "ig", persona: false, aprobadaPor: "juez" });
  await c2.tick(deps([{ id: "lunita", name: "Lunita", cadencia: { canales: { instagram: { horas: ["12:00"] } } }, conHorario: true }], enviados).d(instanteLocal("2026-11-30", "12:00")));
  a.equal(enviados.length, 2); a.equal(enviados[1].red, "instagram");
});

test("motor: bot por juez con montaje aprobado envía las demás redes y deja LinkedIn esperando tu aprobación (no lo envía)", async () => {
  const dir = tmp(), archivo = video(dir, "montaje", "corte aprobado");
  let guardado: unknown[] = [];
  const io: ArchivoRevisiones = { leer: async () => [], guardar: async x => { guardado = JSON.parse(JSON.stringify(x)); }, hash: f => archivoCadencia(dir).hash(f), copiar: async (m, id, i) => { const d = path.join(dir, "rev", id); fs.mkdirSync(d, { recursive: true }); const p = path.join(d, `${i}.mp4`); fs.copyFileSync(m.archivo, p); return p; } };
  const bot: any = { id: "homura", name: "Homura", publicacion: "juez", vars: {}, cadencia: LI2 }, li: string[] = [];
  const r: any = Object.create(FlowRunner.prototype);
  const cupos = await cola(dir), sha = await archivoCadencia(dir).hash(archivo);
  Object.assign(r, { storageDir: dir, deps: {}, store: { bot: () => bot, gruposCuentas: [] }, publicaciones: new RevisionesPublicacion(io), publicacionesReady: Promise.resolve(), cupos, cuposReady: Promise.resolve(), cancelled: new Set(), out: { appendLine: () => {} },
    accounts: { list: async () => [], get: () => undefined }, notifier: { config: { linkedin: { author: "urn:li:person:yo", nombre: "Perfil" } }, linkedinPublish: async (t: string) => { li.push(t); return { id: "x", mensaje: "ok" }; } } });
  const ctx: any = { vars: {}, steps: {}, trigger: {}, publicacionRunId: "run-1", stack: ["principal"], montajeJuzgado: { archivo, sha256: sha }, secrets: [] };
  const step: any = { id: "redes", kind: "notify", channel: "linkedin", title: "Redes", message: "Post", redesVideo: { instagram: "Reel", tiktok: "TikTok" } };
  const res = await r.publicarVideoElegido(bot, step, ctx, { message: "Post de Homura", video: archivo, videoTitle: "Episodio 1" }, [{ campo: "video", archivo, tipo: "video" }]);
  a.equal(li.length, 0, "LinkedIn no sale solo aunque el juez aprobó");
  a.deepEqual(res.resultados.map((x: any) => x.red), ["Instagram", "TikTok"], "las demás redes siguen por el juez (aquí sin cuenta: quedan con su bloqueo)");
  const e = cupos.estado.espera;
  a.equal(e.length, 1); a.deepEqual([e[0].red, e[0].requierePersona, e[0].aprobadaPor, e[0].hash], ["linkedin", true, undefined, sha]);
  // retomar la corrida no duplica la pieza en espera
  await r.publicarVideoElegido(bot, step, ctx, { message: "Post de Homura", video: archivo, videoTitle: "Episodio 1" }, [{ campo: "video", archivo, tipo: "video" }]);
  a.equal(cupos.estado.espera.length, 1);
  a.ok(Array.isArray(guardado));
});

// ---------------------------------------------------------------- reinicio a mitad de día
test("reinicio de VS Code a mitad de día: lo releído desde OTRA instancia no duplica ni pierde; un envío cortado queda incierto", async () => {
  const dir = tmp(), c = await cola(dir), enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
  for (const n of ["m", "n"]) { const r = await pieza(c, dir, { nombre: n }); await c.aprobar(r.pieza!.id); }
  const bots: BotCadencia[] = [{ id: "lunita", name: "Lunita", cadencia: LI2, conHorario: true }];
  await correr(c, instanteLocal("2026-11-30", "08:00"), instanteLocal("2026-11-30", "12:00"), deps(bots, enviados).d);
  a.equal(enviados.length, 1);
  // «reinicio»: otra instancia lee el mismo archivo y vuelve a pasar por la mañana
  const otra = await cola(dir);
  a.equal(otra.estado.cupos["linkedin|bot:lunita|2026-11-30|08:30"].estado, "enviado", "el envío de la mañana se relee desde disco");
  await correr(otra, instanteLocal("2026-11-30", "08:30"), instanteLocal("2026-11-30", "09:30"), deps(bots, enviados).d);
  a.equal(enviados.length, 1, "no se duplica el cupo de la mañana");
  await correr(otra, instanteLocal("2026-11-30", "20:00"), instanteLocal("2026-11-30", "21:00"), deps(bots, enviados).d);
  a.equal(enviados.length, 2, "ni se pierde el de la noche");
  // envío cortado: el cupo se anotó «enviando» ANTES de enviar (se ve desde otra instancia); al recargar queda incierto y no se reenvía
  const dir2 = tmp(), c2 = await cola(dir2), r = await pieza(c2, dir2, { nombre: "cortada" }); await c2.aprobar(r.pieza!.id);
  let empezo!: () => void; const enCurso = new Promise<void>(r => { empezo = r; });
  // el IDE «se cierra» durante el envío: la promesa nunca termina
  void c2.tick(deps(bots, enviados, { enviar: () => { empezo(); return new Promise<string>(() => {}); } }).d(instanteLocal("2026-11-30", "08:30")));
  await enCurso;
  const crudo = JSON.parse(fs.readFileSync(path.join(dir2, "cadencia.json"), "utf8"));
  a.equal(crudo.cupos["linkedin|bot:lunita|2026-11-30|08:30"].estado, "enviando", "write-ahead: el cupo está anotado en disco ANTES del envío");
  const tras = await cola(dir2);     // el IDE vuelve a abrir
  a.equal(tras.estado.cupos["linkedin|bot:lunita|2026-11-30|08:30"].estado, "incierto");
  await correr(tras, instanteLocal("2026-11-30", "08:31"), instanteLocal("2026-11-30", "09:00"), deps(bots, enviados).d);
  a.equal(enviados.length, 2, "la pieza cortada no se reenvía sola");
  a.equal(tras.estado.espera[0].estado, "fallida");
  // dos ventanas a la vez sobre el mismo archivo: solo una envía el cupo
  const dir3 = tmp(), v1 = await cola(dir3), v2 = await cola(dir3), r3 = await pieza(v1, dir3, { nombre: "dos-ventanas" }); await v1.aprobar(r3.pieza!.id);
  const n = enviados.length, t = instanteLocal("2026-11-30", "08:30");
  await Promise.all([v1.tick(deps(bots, enviados).d(t)), v2.tick(deps(bots, enviados).d(t))]);
  a.equal(enviados.length - n, 1, "el reclamo atómico del cupo evita el doble envío entre ventanas");
});

// ---------------------------------------------------------------- producción con anticipación y tope
test("tope de piezas en espera (2 días de cupos) frena la producción y la cola; sin tope lleno, produce antes del cupo", async () => {
  a.equal(topeEnEspera(LI2), 4);
  a.deepEqual(planProduccion(LI2, 3), { cuposDiarios: 2, corridasDiarias: 2, tope: 4, enEspera: 3, producir: true });
  a.equal(planProduccion(LI2, 4).producir, false); a.match(planProduccion(LI2, 4).motivo!, /tope 4/);
  const dir = tmp(), c = await cola(dir), producidas: number[] = [], enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
  const bots: BotCadencia[] = [{ id: "lunita", name: "Lunita", cadencia: LI2, tarjetaPara: ["linkedin"], cuentasMarca: { linkedin: "linkedin:canal" } }];
  const d = deps(bots, enviados, { producir: async () => { producidas.push(1); } }).d;
  await correr(c, instanteLocal("2026-11-30", "05:00"), instanteLocal("2026-11-30", "06:00"), d);
  a.equal(producidas.length, 1, "produce 3 horas antes del cupo de las 08:30 (una vez)");
  for (const n of ["1", "2", "3", "4"]) await pieza(c, dir, { nombre: `t${n}`, tope: topeEnEspera(LI2) });
  a.match((await pieza(c, dir, { nombre: "t5", tope: topeEnEspera(LI2) })).motivo!, /ya hay 4 piezas/, "la cola no suma más que el tope");
  a.equal(c.enEspera("lunita"), 4); a.match(c.frenaProduccion({ id: "lunita", cadencia: LI2 })!, /tope 4/);
  await correr(c, instanteLocal("2026-11-30", "17:00"), instanteLocal("2026-11-30", "18:00"), d);
  a.equal(producidas.length, 1, "con el tope lleno no produce (no se gasta IA en lo que nadie aprobó)");
  a.equal(Object.values(c.estado.producciones).filter(p => p.estado === "omitida").length, 1);
});

test("marca archivada: ningún cupo corre (ni envío ni producción ni registro)", async () => {
  const dir = tmp(), c = await cola(dir), enviados: Array<{ id: string; red: RedVideo; t: number }> = [], producidas: number[] = [];
  const r = await pieza(c, dir, { nombre: "a" }); await c.aprobar(r.pieza!.id);
  const bots: BotCadencia[] = [{ id: "lunita", name: "Lunita", cadencia: LI2, archivada: "Lunita IA" }];
  await correr(c, instanteLocal("2026-11-30", "05:00"), instanteLocal("2026-11-30", "23:00"), deps(bots, enviados, { producir: async () => { producidas.push(1); } }).d);
  a.deepEqual([enviados.length, producidas.length, Object.keys(c.estado.cupos).length], [0, 0, 0]);
  const ag = agendaDeHoy({ ahora: new Date(instanteLocal("2026-11-30", "09:00")), bots: [{ id: "lunita", name: "Lunita", cadencia: LI2, archivada: "Lunita IA" }], cupos: {}, espera: [] });
  a.match(ag.archivadas[0], /archivada; ningún cupo corre/);
  // canal no listo (regla canalListo): hueco con su motivo, la pieza sigue esperando
  const c2 = await cola(tmp()), d2 = tmp(), r2 = await pieza(c2, d2, { nombre: "b" }); await c2.aprobar(r2.pieza!.id);
  await c2.tick(deps([{ id: "lunita", name: "Lunita", cadencia: LI2, conHorario: true }], enviados, { canalListo: async () => ({ listo: false, motivo: "LinkedIn no está conectado por API" }) }).d(instanteLocal("2026-11-30", "08:30")));
  a.equal(enviados.length, 0); a.equal(c2.estado.cupos["linkedin|bot:lunita|2026-11-30|08:30"], undefined, "el cupo espera: la conexión puede llegar dentro de la ventana");
  await c2.tick(deps([{ id: "lunita", name: "Lunita", cadencia: LI2, conHorario: true }], enviados, { canalListo: async () => ({ listo: false, motivo: "LinkedIn no está conectado por API" }) }).d(instanteLocal("2026-11-30", "10:01")));
  a.match(c2.estado.cupos["linkedin|bot:lunita|2026-11-30|08:30"].motivo!, /no está conectado/); a.equal(c2.estado.espera[0].estado, "espera");
});

// ---------------------------------------------------------------- enlace de destino medible
test("UTM: se agrega una vez, no en Instagram ni TikTok, no duplica si el texto ya trae el enlace", () => {
  const destino = { url: "https://example.com/tienda", campana: "Lunita Explica" };
  const t = conEnlaceDestino("Post de hoy", "linkedin", destino, "Lunita");
  a.equal(t, "Post de hoy\n\nhttps://example.com/tienda?utm_source=linkedin&utm_medium=social&utm_campaign=lunita-explica");
  a.equal(conEnlaceDestino(t, "linkedin", destino), t, "idempotente: no se agrega dos veces");
  a.equal(conEnlaceDestino("Mira https://example.com/tienda/ ya", "threads", destino), "Mira https://example.com/tienda/ ya", "el texto ya trae ese enlace");
  a.equal(conEnlaceDestino("Reel", "instagram", destino), "Reel"); a.equal(conEnlaceDestino("Clip", "tiktok", destino), "Clip");
  a.match(conEnlaceDestino("Hilo", "threads", { url: "https://example.com" }, "Homura"), /utm_source=threads&utm_medium=social&utm_campaign=homura$/);
  a.equal(conEnlaceDestino("Sin destino", "linkedin", undefined), "Sin destino");
});

// ---------------------------------------------------------------- configuración, migración y pantalla
test("configuración: normaliza horas y modos, conserva la cadencia vacía; migración solo para lunita y Homura sin cadencia", () => {
  a.deepEqual(cadenciaBot({ canales: { linkedin: { horas: ["20:30", "08:30", "08:30", "25:00", "x"], modo: "revision" }, tiktok: { horas: [], modo: "raro" }, otra: { horas: ["10:00"] } }, toleranciaMin: "abc", destino: { url: "javascript:alert(1)" } }),
    { canales: { linkedin: { horas: ["08:30", "20:30"], modo: "revision" } }, toleranciaMin: 90 });
  a.deepEqual(cadenciaBot({ canales: {} }), { canales: {} });
  a.deepEqual(leerHoras("8:30, 20.30 2030 9h 25:00 x"), { horas: ["08:30", "09:00", "20:30"], malas: ["25:00", "x"] });
  a.deepEqual(horasSugeridas(2), ["08:30", "20:30"]); a.equal(horasSugeridas(4).length, 4);
  const mig = migracionCadencia([{ id: "1", name: "lunita", template: { id: "lunita-ia-explicada" } }, { id: "2", name: "Homura", template: { id: "video-diario-tecnologia" } }, { id: "3", name: "Homura", template: { id: "video-diario-tecnologia" }, cadencia: { canales: {} } }, { id: "4", name: "Lia" }]);
  a.deepEqual(mig.map(m => m.id), ["1", "2"]);
  a.deepEqual(mig[0].cadencia, { canales: { linkedin: { horas: ["08:30", "20:30"], modo: "revision", preferidas: ["08:30"], compartida: "linkedin-personal" } } }, "solo LinkedIn: no activa otras redes; mañana = lunita");
  a.deepEqual(mig[1].cadencia.canales.linkedin!.preferidas, ["20:30"], "noche = Homura");
});

test("pantalla: sección Cadencia por canal y Agenda de hoy con estado por cupo; LinkedIn dice «sale solo lo que apruebes»", () => {
  const html = cadenciaHtml({ id: "l", name: "Lunita", publicacion: "juez", cadencia: LI2 }, ["linkedin", "instagram"]);
  a.match(html, /<legend>Cadencia<\/legend>/); a.match(html, /En LinkedIn sale solo lo que apruebes/); a.match(html, /data-cad-red="instagram"/);
  a.match(html, /modo juez/); a.doesNotMatch(html, /alert\(/);
  const espera = [{ id: "p1", botId: "l", red: "linkedin" as const, titulo: "Qué es un token", texto: "T", requierePersona: true, at: "2026-11-30T05:00:00Z", estado: "espera" as const, src: "vscode-resource:/v.mp4" }];
  const ag = agendaDeHoy({ ahora: new Date(instanteLocal("2026-11-30", "12:00")), bots: [{ id: "l", name: "Lunita", cadencia: LI2 }], espera,
    cupos: { "linkedin|bot:l|2026-11-30|08:30": { estado: "enviado", at: "x", titulo: "Ayer", enlace: "https://www.linkedin.com/feed/update/1" } } });
  a.deepEqual(ag.filas.map(f => [f.hora, f.estado]), [["08:30", "enviado"], ["20:30", "esperando-aprobacion"]]);
  // pantalla única: los cupos de hoy se ven en el resumen del bot; la pieza, en la MISMA ficha que la bandeja, con sus acciones por la cola
  const h = cuposHoyHtml(ag.filas);
  a.match(h, /08:30<\/b> LinkedIn · <em>Enviado<\/em> · <a href="https:\/\/www\.linkedin\.com\/feed\/update\/1">ver<\/a>/); a.match(h, /Esperando tu aprobación/); a.match(h, /Sale solo lo que apruebes/);
  const [f] = agruparPublicaciones(unificarPublicaciones([], [{ ...espera[0], bot: "Lunita", runId: "r1", stepId: "s", tarjeta: "Publicar", tipo: "video", medios: [{ campo: "video", archivo: "v.mp4", tipo: "video", hash: "h", src: "vscode-resource:/v.mp4" }] }], () => ({ hora: "20:30", hasta: "22:00", manana: false })));
  const ficha = fichaHtml(f, { redesBot: ["linkedin"] });
  a.match(ficha, /data-cad-aprobar="p1"[^>]*>Aprobar para el cupo 20:30/); a.match(ficha, /<textarea id="pubCanal-cupo:p1-linkedin-txt"[^>]*data-crece/); a.match(ficha, /<video controls playsinline preload="metadata" src="vscode-resource:\/v\.mp4"/);
  a.match(ficha, /Sale solo lo que apruebes: revisa el video y el texto/);
  a.doesNotMatch(h + ficha, /alert\(/);
  const hueco = agendaDeHoy({ ahora: new Date(instanteLocal("2026-11-30", "21:00")), bots: [{ id: "l", name: "Lunita", cadencia: LI2 }], espera: [], cupos: { "linkedin|bot:l|2026-11-30|20:30": { estado: "hueco", at: "x", motivo: "sin pieza aprobada" } } });
  a.match(cuposHoyHtml(hueco.filas), /<em>Hueco<\/em>[^]*Hueco: sin pieza aprobada/);
});

// ---------------------------------------------------------------- láminas de lunita: post con IMAGEN por la tarjeta de LinkedIn suelta
function motorLamina(dir: string, bot: any) {
  const li: Array<{ text: string; media: any }> = [];
  const io: ArchivoRevisiones = { leer: async () => [], guardar: async () => {}, hash: f => archivoCadencia(dir).hash(f), copiar: async (m, id, i) => { const d = path.join(dir, "rev", id); fs.mkdirSync(d, { recursive: true }); const p = path.join(d, `${i}${path.extname(m.archivo)}`); fs.copyFileSync(m.archivo, p); return p; } };
  const tarjeta: any = { id: "li", kind: "notify", channel: "linkedin", title: "Publicar lámina", message: "{{vars.TEXTO}}", image: "{{vars.IMAGEN}}" };
  const tpl = { id: "lunita-ia-explicada", name: "Lunita", steps: [tarjeta] };
  const r: any = Object.create(FlowRunner.prototype);
  Object.assign(r, { storageDir: dir, deps: {}, store: { bot: () => bot, bots: [bot], gruposCuentas: [], resolveVars: async () => ({}), plainVars: () => ({}) }, tplOf: () => tpl, publicaciones: new RevisionesPublicacion(io), publicacionesReady: Promise.resolve(), cancelled: new Set(), out: { appendLine: () => {} },
    guardarSitios: () => {}, env: () => ({ storageDir: dir }), objetivosEjecutando: new Set(), accounts: { list: async () => [], get: () => undefined },
    notifier: { config: { linkedin: { author: "urn:li:person:ejemplo", nombre: "el autor" } }, linkedinPublish: async (text: string, media: any) => { li.push({ text, media }); return { id: "post-1", url: "https://www.linkedin.com/feed/update/post-1", mensaje: "enviado" }; } } });
  const producir = async (nombre: string, contenido = nombre) => {
    const img = path.join(dir, `${nombre}.png`); fs.writeFileSync(img, contenido);
    const ctx: any = { vars: { TEXTO: `Lámina ${nombre}: qué es un token`, IMAGEN: img }, steps: {}, trigger: {}, publicacionRunId: `run-${nombre}`, stack: ["noticias"] };
    return r.exec(bot, tarjeta, ctx);
  };
  return { r, li, producir };
}
test("lámina de lunita (imagen por tarjeta de LinkedIn): sin aprobar espera; aprobada sale en su cupo por el envío real; doble envío por huella de la imagen", async () => {
  const dir = tmp(), bot: any = { id: "lunita", name: "Lunita", publicacion: "juez", vars: {}, cadencia: LI2 };
  const w = motorLamina(dir, bot), cupos = await cola(dir); Object.assign(w.r, { cupos, cuposReady: Promise.resolve() });
  const res = await w.producir("token");
  a.equal(w.li.length, 0, "LinkedIn no sale solo: la lámina va a la cola");
  a.deepEqual(res.enCola.map((x: any) => [x.red, x.estado, x.requierePersona]), [["LinkedIn", "en-cola", true]]);
  const [p] = cupos.estado.espera;
  a.deepEqual([p.tipo, p.red, p.titulo, p.medios[0].tipo], ["imagen", "linkedin", "Lámina token: qué es un token", "imagen"]);
  await w.r.tickCadencia(new Date(instanteLocal("2026-11-30", "08:30")));
  await w.r.tickCadencia(new Date(instanteLocal("2026-11-30", "10:01")));
  // r4: sin marca, el bot no toma la cuenta del notificador para la cadencia: sus cupos son solo suyos («bot:lunita»)
  a.equal(w.li.length, 0, "sin tu aprobación no sale"); a.match(cupos.estado.cupos["linkedin|bot:lunita|2026-11-30|08:30"].motivo!, /esperando tu aprobación/);
  await cupos.aprobar(p.id, "Lámina refinada por el autor");
  await w.r.tickCadencia(new Date(instanteLocal("2026-11-30", "20:30")));
  a.equal(w.li.length, 1, "aprobada: sale en el cupo de la noche");
  a.equal(w.li[0].text, "Lámina refinada por el autor"); a.ok(w.li[0].media.image, "sale con su imagen"); a.equal(w.li[0].media.video, undefined);
  a.equal(cupos.estado.cupos["linkedin|bot:lunita|2026-11-30|20:30"].estado, "enviado");
  const hecha = w.r.publicaciones.lista().find((x: any) => x.red === "LinkedIn");
  a.equal(hecha.estado, "publicada"); a.equal(hecha.medios[0].hash, p.hash, "la huella de la imagen queda en el registro");
  // doble envío: la misma imagen no vuelve a la cola ni sale otra vez por el envío directo
  await w.producir("token-bis", "token");
  a.equal(cupos.estado.espera.filter(x => x.estado === "espera").length, 0, "misma huella = no se vuelve a encolar");
  await a.rejects(w.r.enviarPiezaEnRed({ ...p, estado: "pendiente" }, "linkedin"), /ya se publicó en LinkedIn/);
  a.equal(w.li.length, 1);
});
test("láminas: dos aprobadas → una por cupo, la más antigua primero", async () => {
  const dir = tmp(), bot: any = { id: "lunita", name: "Lunita", publicacion: "revision", vars: {}, cadencia: LI2 };
  const w = motorLamina(dir, bot), cupos = await cola(dir); Object.assign(w.r, { cupos, cuposReady: Promise.resolve() });
  await w.producir("primera"); await w.producir("segunda");
  a.equal(w.li.length, 0); a.equal(w.r.publicaciones.lista().length, 0, "con cupos, ni siquiera en revisión queda en la bandeja: espera en la agenda");
  const [p1, p2] = cupos.estado.espera; await cupos.aprobar(p2.id); RELOJ.t += MIN; await cupos.aprobar(p1.id);
  for (let t = instanteLocal("2026-11-30", "08:00"); t <= instanteLocal("2026-11-30", "21:30"); t += 15 * MIN) await w.r.tickCadencia(new Date(t));
  a.deepEqual(w.li.map(x => x.text), ["Lámina segunda: qué es un token", "Lámina primera: qué es un token"], "sale primero la aprobada antes (la más antigua en aprobarse)");
});

// ---------------------------------------------------------------- cuenta compartida: lunita y Homura en el mismo LinkedIn
test("dos bots sobre la misma cuenta de LinkedIn: exactamente 2 envíos al día, mañana lunita y noche Homura; si a una le falta pieza, la otra toma el cupo (registrado)", async () => {
  const [mL, mH] = migracionCadencia([{ id: "lunita", name: "lunita", template: { id: "lunita-ia-explicada" } }, { id: "homura", name: "Homura", template: { id: "video-diario-tecnologia" } }]);
  const dir = tmp(), c = await cola(dir), enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
  const bots: BotCadencia[] = [{ id: "lunita", name: "Lunita", cadencia: mL.cadencia, conHorario: true }, { id: "homura", name: "Homura", cadencia: mH.cadencia, conHorario: true }];
  for (const [botId, n] of [["lunita", "L1"], ["lunita", "L2"], ["homura", "H1"], ["homura", "H2"]]) { const r = await pieza(c, dir, { botId, nombre: n }); await c.aprobar(r.pieza!.id); }
  await correr(c, instanteLocal("2026-11-30", "00:00"), instanteLocal("2026-11-30", "23:59"), deps(bots, enviados).d);
  a.equal(enviados.length, 2, "la cuenta tiene 2 cupos al día, no 4");
  a.deepEqual(enviados.map(e => [horaChile(e.t), c.estado.espera.find(p => p.id === e.id)!.botId]), [["08:30", "lunita"], ["20:30", "homura"]]);
  // día siguiente: lunita no tiene más aprobadas tras L2 → mañana L2; noche H2. Luego un día sin piezas de lunita: Homura toma la mañana
  await correr(c, instanteLocal("2026-12-01", "00:00"), instanteLocal("2026-12-01", "23:59"), deps(bots, enviados).d);
  a.equal(enviados.length, 4);
  const r = await pieza(c, dir, { botId: "homura", nombre: "H3" }); await c.aprobar(r.pieza!.id);
  await correr(c, instanteLocal("2026-12-02", "08:00"), instanteLocal("2026-12-02", "09:00"), deps(bots, enviados).d);
  a.equal(enviados.length, 5);
  const k = "linkedin|compartida:linkedin-personal|2026-12-02|08:30", reg = c.estado.cupos[k];
  a.deepEqual([reg.estado, reg.botId, reg.titular, reg.cedido], ["enviado", "homura", "lunita", "lunita"], "el cupo de lunita lo tomó Homura y quedó registrado");
  const ag = agendaDeHoy({ ahora: new Date(instanteLocal("2026-12-02", "10:00")), bots, cupos: c.estado.cupos, espera: c.estado.espera });
  a.equal(ag.filas.length, 2); a.match(ag.filas[0].texto, /Lunita no tenía pieza aprobada: lo tomó Homura/); a.match(ag.filas[1].texto, /Cuenta compartida: turno de Homura/);
  // sin nombre de cuenta compartida y sin cuenta común, cada bot conserva sus cupos
  a.equal(cuposDelDia("x", LI2, "2026-12-02").length, 2);
});

// ---------------------------------------------------------------- correcciones de QA (QA 2026-11-28)
test("M1: con la ventana abierta el cupo ESPERA tu aprobación (no es hueco); aprobada a las 08:45 sale en el tick siguiente, una sola vez", async () => {
  const dir = tmp(), c = await cola(dir), enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
  const bots: BotCadencia[] = [{ id: "lunita", name: "Lunita", cadencia: LI2, conHorario: true }];
  const r = await pieza(c, dir, { nombre: "por-aprobar" });
  await c.tick(deps(bots, enviados).d(instanteLocal("2026-11-30", "08:30")));
  a.equal(c.estado.cupos["linkedin|bot:lunita|2026-11-30|08:30"], undefined, "no se registra hueco al primer tick");
  const ag = agendaDeHoy({ ahora: new Date(instanteLocal("2026-11-30", "08:40")), bots, cupos: c.estado.cupos, espera: c.estado.espera });
  a.match(ag.filas[0].texto, /Esperando tu aprobación hasta las 10:00/);
  await c.aprobar(r.pieza!.id);
  const otra = await cola(dir);     // otra ventana de VS Code sobre el mismo archivo
  await Promise.all([c.tick(deps(bots, enviados).d(instanteLocal("2026-11-30", "08:46"))), otra.tick(deps(bots, enviados).d(instanteLocal("2026-11-30", "08:46")))]);
  a.equal(enviados.length, 1, "sale en el tick siguiente y una sola vez entre instancias");
  a.equal((await cola(dir)).estado.cupos["linkedin|bot:lunita|2026-11-30|08:30"].estado, "enviado");
  const sin = agendaDeHoy({ ahora: new Date(instanteLocal("2026-11-30", "20:40")), bots, cupos: {}, espera: [] });
  a.match(sin.filas[1].texto, /Sin pieza todavía: el cupo espera hasta las 22:00/);
});

test("M2: bot por juez SIN cadencia con LinkedIn: la pieza queda pendiente en la bandeja de Publicaciones (visible), no en la cola de cupos", async () => {
  const dir = tmp(), archivo = video(dir, "montaje-bruno", "corte de bruno");
  const io: ArchivoRevisiones = { leer: async () => [], guardar: async () => {}, hash: f => archivoCadencia(dir).hash(f), copiar: async (m, id, i) => { const d = path.join(dir, "rev", id); fs.mkdirSync(d, { recursive: true }); const p = path.join(d, `${i}.mp4`); fs.copyFileSync(m.archivo, p); return p; } };
  const bot: any = { id: "bruno", name: "Bruno", publicacion: "juez", vars: {} }, li: string[] = [];
  const r: any = Object.create(FlowRunner.prototype), cupos = await cola(dir), sha = await archivoCadencia(dir).hash(archivo);
  Object.assign(r, { storageDir: dir, deps: {}, store: { bot: () => bot, gruposCuentas: [] }, publicaciones: new RevisionesPublicacion(io), publicacionesReady: Promise.resolve(), cupos, cuposReady: Promise.resolve(), cancelled: new Set(), out: { appendLine: () => {} },
    accounts: { list: async () => [], get: () => undefined }, notifier: { config: { linkedin: { author: "urn:li:person:yo", nombre: "Perfil" } }, linkedinPublish: async (t: string) => { li.push(t); return { id: "x", mensaje: "ok" }; } } });
  const ctx: any = { vars: {}, steps: {}, trigger: {}, publicacionRunId: "run-b", stack: ["principal"], montajeJuzgado: { archivo, sha256: sha }, secrets: [] };
  const step: any = { id: "redes", kind: "notify", channel: "linkedin", title: "Redes", message: "Post", redesVideo: { instagram: "Reel", tiktok: "TikTok" } };
  await a.rejects(r.publicarVideoElegido(bot, step, ctx, { message: "Post de Bruno", video: archivo, videoTitle: "Taller 1" }, [{ campo: "video", archivo, tipo: "video" }]), RevisionPendiente, "la corrida se pausa por la revisión de LinkedIn");
  a.equal(li.length, 0, "LinkedIn no sale solo");
  a.equal(cupos.estado.espera.length, 0, "nada a la cola invisible");
  const pend = r.publicaciones.lista().filter((p: any) => p.estado === "pendiente");
  a.deepEqual(pend.map((p: any) => p.red), ["LinkedIn"], "queda pendiente en la bandeja, visible y aprobable");
});

test("M2: migración suma a Bruno y Canelo a la cuenta compartida sin turno: 2 envíos al día y, sin pieza del titular, la aprobada más antigua de la cuenta", async () => {
  const mig = migracionCadencia([{ id: "lunita", name: "lunita", template: { id: "lunita-ia-explicada" } }, { id: "homura", name: "Homura", template: { id: "video-diario-tecnologia" } }, { id: "bruno", name: "Bruno", template: { id: "bruno-taller" } }, { id: "canelo", name: "x", template: { id: "canelo-arquitectura" } }, { id: "ya", name: "Bruno", template: { id: "bruno-taller" }, cadencia: { canales: { linkedin: { horas: ["12:00"] } } } }]);
  a.deepEqual(mig.map(m => m.id), ["lunita", "homura", "bruno", "canelo"], "idempotente: no pisa una cadencia que ya existe");
  a.deepEqual(mig.find(m => m.id === "bruno")!.cadencia, { canales: { linkedin: { horas: ["08:30", "20:30"], modo: "revision", compartida: "linkedin-personal" } } }, "sin turno preferido");
  const dir = tmp(), c = await cola(dir), enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
  const bots: BotCadencia[] = mig.map(m => ({ id: m.id, name: m.id, cadencia: m.cadencia, conHorario: true }));
  for (const [botId, n] of [["canelo", "C1"], ["bruno", "B1"], ["homura", "H1"]]) { const r = await pieza(c, dir, { botId, nombre: n }); await c.aprobar(r.pieza!.id); RELOJ.t += MIN; }
  await correr(c, instanteLocal("2026-11-30", "00:00"), instanteLocal("2026-11-30", "23:59"), deps(bots, enviados).d);
  a.equal(enviados.length, 2, "la cuenta sigue en 2 al día con 4 bots");
  const quien = enviados.map(e => c.estado.espera.find(p => p.id === e.id)!.botId);
  a.deepEqual(quien, ["canelo", "homura"], "mañana: lunita sin pieza → la aprobada más antigua de la cuenta (Canelo); noche: titular Homura");
  const k = c.estado.cupos["linkedin|compartida:linkedin-personal|2026-11-30|08:30"];
  a.deepEqual([k.botId, k.titular, k.cedido], ["canelo", "lunita", "lunita"]);
});

test("titular con LinkedIn sin conexión: el cupo pasa a otro bot de la cuenta con pieza aprobada (registrado)", async () => {
  const [mL, mH] = migracionCadencia([{ id: "lunita", name: "lunita", template: { id: "lunita-ia-explicada" } }, { id: "homura", name: "Homura", template: { id: "video-diario-tecnologia" } }]);
  const dir = tmp(), c = await cola(dir), enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
  const bots: BotCadencia[] = [{ id: "lunita", name: "Lunita", cadencia: mL.cadencia, conHorario: true }, { id: "homura", name: "Homura", cadencia: mH.cadencia, conHorario: true }];
  for (const [botId, n] of [["lunita", "L1"], ["homura", "H1"]]) { const r = await pieza(c, dir, { botId, nombre: n }); await c.aprobar(r.pieza!.id); }
  await c.tick(deps(bots, enviados, { canalListo: async (botId: string) => botId === "lunita" ? { listo: false, motivo: "LinkedIn de lunita sin conexión" } : { listo: true } }).d(instanteLocal("2026-11-30", "08:30")));
  a.equal(enviados.length, 1);
  const k = c.estado.cupos["linkedin|compartida:linkedin-personal|2026-11-30|08:30"];
  a.deepEqual([k.estado, k.botId, k.cedido], ["enviado", "homura", "lunita"]);
});

test("M2: pieza que quedó en la cola sin cupo (0.36.24) se ve esperando aprobación, no sale sola y se publica UNA vez al aprobarla", async () => {
  const dir = tmp(), bot: any = { id: "canelo", name: "Canelo", publicacion: "juez", vars: {} };      // sin cadencia
  const w = motorLamina(dir, bot), cupos = await cola(dir); Object.assign(w.r, { cupos, cuposReady: Promise.resolve() });
  const img = path.join(dir, "atrapada.png"); fs.writeFileSync(img, "lamina atrapada");
  const { pieza: p } = await cupos.guardarEnEspera({ botId: "canelo", bot: "Canelo", runId: "run-vieja", stepId: "x", tarjeta: "x", red: "linkedin", titulo: "Atrapada", texto: "Texto atrapado", medios: [{ campo: "image", archivo: img, tipo: "imagen" }], requierePersona: true });
  w.r.store.bots = [{ ...bot, cadencia: undefined }];
  for (let t = instanteLocal("2026-11-30", "08:00"); t <= instanteLocal("2026-11-30", "21:00"); t += 30 * MIN) await w.r.tickCadencia(new Date(t));
  a.equal(w.li.length, 0, "no sale sola");
  const ag = await w.r.agendaCadencia(new Date(instanteLocal("2026-11-30", "21:00")));
  const vista = ag.piezas.find((x: any) => x.id === p!.id);
  a.equal(vista.sinCupo, true);
  const fichaM2 = fichaHtml(agruparPublicaciones(unificarPublicaciones([], ag.piezas))[0]);
  a.match(fichaM2, /Este bot ya no tiene cupos en LinkedIn: al aprobarla se publica de inmediato, con confirmación/); a.match(fichaM2, /Aprobar y publicar ahora en LinkedIn/);
  await w.r.publicarEsperaAhora(p!.id, "Texto revisado");
  a.deepEqual(w.li.map(x => x.text), ["Texto revisado"]);
  await a.rejects(w.r.publicarEsperaAhora(p!.id), /ya no está esperando|ya se está enviando/);
  a.equal(w.li.length, 1);
});

test("B1: bot en directo con cadencia en LinkedIn: un post de solo texto también espera aprobación y cupo", async () => {
  const dir = tmp(), bot: any = { id: "lia", name: "Lia", publicacion: "directo", vars: {}, cadencia: LI2 };
  const w = motorLamina(dir, bot), cupos = await cola(dir); Object.assign(w.r, { cupos, cuposReady: Promise.resolve() });
  const tarjeta: any = { id: "li", kind: "notify", channel: "linkedin", title: "Post", message: "Solo texto de Lia" };
  w.r.tplOf = () => ({ id: "t", name: "t", steps: [tarjeta] });
  const res = await w.r.exec(bot, tarjeta, { vars: {}, steps: {}, trigger: {}, publicacionRunId: "run-t", stack: ["principal"] });
  a.equal(w.li.length, 0, "no sale directo"); a.deepEqual(res.enCola.map((x: any) => x.estado), ["en-cola"]);
  const [p] = cupos.estado.espera; a.equal(p.tipo, "texto");
  await cupos.aprobar(p.id);
  await w.r.tickCadencia(new Date(instanteLocal("2026-11-30", "08:31")));
  a.deepEqual(w.li.map(x => x.text), ["Solo texto de Lia"]); a.equal(w.li[0].media.image, undefined);
});

test("N1: la migración reconoce por plantilla, no por nombre, y le quita la cadencia intacta al bot que entró por llamarse igual", () => {
  const deMigracion = { canales: { linkedin: { horas: ["08:30", "20:30"], modo: "revision", compartida: "linkedin-personal" } } };
  const mig = migracionCadencia([
    { id: "obj", name: "bruno", template: { id: "objetivo-b5f48b2b" } },                                  // bot objetivo, manual: nunca debe recibir cadencia
    { id: "obj-ya", name: "bruno", template: { id: "objetivo-b5f48b2b" }, cadencia: deMigracion },         // la recibió en 0.36.25: se le quita
    { id: "obj-editada", name: "Canelo", template: { id: "otra" }, cadencia: { canales: { linkedin: { horas: ["12:00"], modo: "revision", compartida: "linkedin-personal" } } } },   // la editó la persona: se respeta
    { id: "real", name: "Bruno", template: { id: "bruno-taller" } },
    { id: "real-ya", name: "Homura", template: { id: "video-diario-tecnologia" }, cadencia: deMigracion },  // titular real ya migrado: no se toca
  ]);
  a.deepEqual(mig.map(m => [m.id, m.cadencia === undefined ? "quitar" : "dar"]), [["real", "dar"], ["obj-ya", "quitar"]]);
});

// ---------------------------------------------------------------- devolución de Homura (2026-11-28): H1-H7 y defensa N1
/** Motor con un bot de video (Homura) y una cola real: `producir` simula la tarjeta de redes con un montaje aprobado por el juez. */
async function motorVideo(dir: string, bot: any, avisos: string[] = []) {
  const io: ArchivoRevisiones = { leer: async () => [], guardar: async () => {}, hash: f => archivoCadencia(dir).hash(f), copiar: async (m, id, i) => { const d = path.join(dir, "rev", id); fs.mkdirSync(d, { recursive: true }); const p = path.join(d, `${i}.mp4`); fs.copyFileSync(m.archivo, p); return p; } };
  const r: any = Object.create(FlowRunner.prototype), cupos = await cola(dir);
  Object.assign(r, { storageDir: dir, deps: { avisoCupo: (m: string) => avisos.push(m) }, store: { bot: () => bot, bots: [bot], gruposCuentas: [] }, publicaciones: new RevisionesPublicacion(io), publicacionesReady: Promise.resolve(), cupos, cuposReady: Promise.resolve(), cancelled: new Set(), out: { appendLine: () => {} },
    accounts: { list: async () => [], get: () => undefined }, notifier: { config: { linkedin: { author: "urn:li:person:ejemplo", nombre: "el autor" } }, linkedinPublish: async () => ({ id: "x", mensaje: "ok" }) } });
  const producir = async (nombre: string, runId = "run-1", extra: Record<string, unknown> = {}) => {
    const archivo = video(dir, nombre), sha = await archivoCadencia(dir).hash(archivo);
    const ctx: any = { vars: {}, steps: {}, trigger: {}, publicacionRunId: runId, stack: ["principal"], montajeJuzgado: { archivo, sha256: sha }, secrets: [], ...extra };
    const step: any = { id: "redes", kind: "notify", channel: "linkedin", title: "Redes", message: "Post", redesVideo: { instagram: "Reel", tiktok: "TikTok" } };
    try { return await r.publicarVideoElegido(bot, step, ctx, { message: `Post ${nombre}`, video: archivo, videoTitle: nombre }, [{ campo: "video", archivo, tipo: "video" }]); } catch (e) { if (e instanceof RevisionPendiente) return { pendiente: e.id }; throw e; }
  };
  return { r, cupos, producir, avisos };
}
const IG12: CadenciaBot = { canales: { instagram: { horas: ["12:00"] } } };

test("H1: pieza aprobada por el juez en un canal con cadencia, devuelta al juez → 0 envíos en su cupo; tras la corrección sale solo la corregida", async () => {
  RELOJ.t = instanteLocal("2026-11-30", "09:00");
  const dir = tmp(), bot: any = { id: "homura", name: "Homura", publicacion: "juez", vars: {}, cadencia: IG12 }, w = await motorVideo(dir, bot);
  await w.producir("observada");
  a.deepEqual(w.cupos.estado.espera.map(p => [p.red, p.aprobadaPor, p.estado]), [["instagram", "juez", "espera"]], "entra ya aprobada por el juez");
  Object.assign(w.r, { running: new Set(), puntoDePieza: async () => undefined });      // la relanzada falla después: lo que importa es que la cola se limpió antes
  await w.r.lanzarCorreccion({ botId: "homura", runId: "run-1", n: 1, origen: "persona", texto: "la taza tapa el texto" }).catch(() => undefined);
  a.equal(w.cupos.estado.espera[0].estado, "descartada"); a.match(w.cupos.estado.espera[0].motivo!, /corrige esta pieza/);
  const enviados: Array<{ id: string; red: RedVideo; t: number }> = [], bots: BotCadencia[] = [{ id: "homura", name: "Homura", cadencia: IG12, conHorario: true }];
  await w.cupos.tick(deps(bots, enviados).d(instanteLocal("2026-11-30", "12:00")));
  a.equal(enviados.length, 0, "la versión observada no sale");
  await w.producir("corregida");
  await w.cupos.tick(deps(bots, enviados).d(instanteLocal("2026-11-30", "12:05")));
  a.deepEqual(enviados.map(e => w.cupos.estado.espera.find(p => p.id === e.id)!.titulo), ["corregida"], "sale solo la corregida, como pieza nueva");
  // rechazar (también la pieza con observaciones del juez) y «necesita tu revisión» usan el mismo descarte
  await w.producir("otra", "run-2");
  a.equal(await w.r.descartarDeCupos("homura", "run-2", "Rechazada por ti: no se publica."), 1);
});

test("H2: «Aceptar y publicar igual» (revisión por canal) en un canal con cadencia y modo directo: la pieza entra a la cola exigiendo tu aprobación", async () => {
  RELOJ.t = instanteLocal("2026-11-30", "09:00");
  const dir = tmp(), bot: any = { id: "homura", name: "Homura", publicacion: "directo", vars: {}, cadencia: IG12 }, w = await motorVideo(dir, bot);
  await w.producir("aceptada", "run-1", { revisionPorCanal: true, montajeJuzgado: undefined });
  const [p] = w.cupos.estado.espera;
  a.deepEqual([p.red, p.requierePersona, p.aprobadaPor], ["instagram", true, undefined]);
  const enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
  await w.cupos.tick(deps([{ id: "homura", name: "Homura", cadencia: IG12, conHorario: true }], enviados).d(instanteLocal("2026-11-30", "12:00")));
  a.equal(enviados.length, 0, "sin tu aprobación no sale");
});

test("H3: aviso del IDE UNA vez cuando entra una pieza que necesita tu aprobación, con su cupo; el contador suma la cola sin contar dos veces", async () => {
  RELOJ.t = instanteLocal("2026-11-30", "09:00");
  const dir = tmp(), bot: any = { id: "homura", name: "Homura", publicacion: "juez", vars: {}, cadencia: { canales: { linkedin: { horas: ["20:30"], modo: "revision" } } } }, w = await motorVideo(dir, bot);
  await w.producir("noche"); await w.producir("noche");      // retomar la corrida: la misma pieza no avisa dos veces
  a.equal(w.avisos.length, 1);
  a.match(w.avisos[0], /^Homura dejó una pieza para LinkedIn: apruébala antes de las (22:00|.*mañana)/);
  const p = w.cupos.estado.espera[0];
  // pantalla única: el contador cuenta PIEZAS que piden tu autorización; una pieza con canal en la cola y otro en la bandeja es UNA
  const cola2 = [{ ...p, runId: "run-1" }, { ...p, id: "otra", runId: "run-2" }];
  a.equal(agruparPublicaciones(unificarPublicaciones([], cola2)).filter(pideAutorizacion).length, 2);
  const bandeja: any = { id: "b1", botId: "homura", bot: "Homura", runId: "run-1", stepId: "x", tarjeta: "x", red: "Instagram", destino: "", texto: "t", estado: "pendiente", retomable: true, at: p.at, medios: p.medios };
  a.equal(agruparPublicaciones(unificarPublicaciones([bandeja], cola2)).filter(pideAutorizacion).length, 2, "la que ya está pendiente en la bandeja no se cuenta dos veces");
});

test("H4: la ficha dice «Espera tu aprobación para el cupo HH:MM» y publicar a mano desde la ficha consume la cola (no falla después)", async () => {
  RELOJ.t = instanteLocal("2026-11-30", "09:00");
  const dir = tmp(), bot: any = { id: "lunita", name: "Lunita", publicacion: "juez", vars: {}, cadencia: LI2 };
  const w = motorLamina(dir, bot), cupos = await cola(dir); Object.assign(w.r, { cupos, cuposReady: Promise.resolve() });
  await w.producir("ficha");
  const cuando = w.r.cuposParaFicha(instanteLocal("2026-11-30", "09:00"));
  const enCola = cupos.estado.espera[0];
  a.deepEqual([enCola.runId, enCola.red, cuando[enCola.id]?.hora], ["run-ficha", "linkedin", "08:30"]);
  // la MISMA ficha: la pieza de la cola es un registro más, con su estado de cupo en el canal
  const fCola = agruparPublicaciones(unificarPublicaciones([], cupos.estado.espera as any, (x: any) => cuando[x.id])).find(f => f.registros.some(r => r.cupo))!;
  const canal = canalesDeFicha(fCola).find(k => k.red === "linkedin")!;
  a.equal(canal.e.etiqueta, "Espera tu aprobación · cupo 08:30"); a.equal(canal.cupo?.estado, "por-aprobar"); a.equal(canal.registro?.id, `cupo:${enCola.id}`);
  await w.r.publicarDesdeFicha("lunita", "run-ficha", "linkedin");
  a.equal(w.li.length, 1); a.equal(cupos.estado.espera[0].estado, "enviada", "salió de la cola");
  await w.r.tickCadencia(new Date(instanteLocal("2026-11-30", "20:31")));
  a.equal(w.li.length, 1, "su cupo no la vuelve a enviar"); a.notEqual(cupos.estado.cupos["linkedin|autor:urn:li:person:ejemplo|2026-11-30|20:30"]?.estado, "fallido");
});

test("H5: los cupos se agrupan por la cuenta REAL de LinkedIn (mismo autor), no por la etiqueta; un cupo ya usado con la etiqueta de 0.36.25 no se repite", async () => {
  const autor = { linkedin: "autor:urn:li:person:ejemplo" };
  const lunita = { id: "lunita", name: "Lunita", cadencia: { canales: { linkedin: { horas: ["08:30", "20:30"], preferidas: ["08:30"], compartida: "linkedin-personal" } } }, cuentas: autor };
  const homura = { id: "homura", name: "Homura", cadencia: { canales: { linkedin: { horas: ["08:30", "20:30"], preferidas: ["20:30"] } } }, cuentas: autor };      // sin etiqueta: igual comparte
  const cs = cuposDeCuentas([lunita, homura], "2026-11-30");
  a.deepEqual(cs.map(c => [c.cuenta, c.hora, c.orden[0]]), [["autor:urn:li:person:ejemplo", "08:30", "lunita"], ["autor:urn:li:person:ejemplo", "20:30", "homura"]], "2 cupos de la cuenta real, turnos conservados");
  a.equal(cuentaDeBot({ id: "x", name: "x", cadencia: { canales: { linkedin: { horas: ["08:30"], compartida: "linkedin-personal" } } } }, "linkedin"), "compartida:linkedin-personal", "sin cuenta real, la etiqueta es solo respaldo");
  const dir = tmp(), c = await cola(dir), enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
  const r = await pieza(c, dir, { nombre: "L1" }); await c.aprobar(r.pieza!.id);
  await fs.promises.writeFile(path.join(dir, "cadencia.json"), JSON.stringify({ ...c.estado, cupos: { "linkedin|compartida:linkedin-personal|2026-11-30|08:30": { estado: "enviado", at: "x", botId: "lunita" } } }));
  const c2 = await cola(dir);
  await c2.tick(deps([{ ...lunita, conHorario: true }, { ...homura, conHorario: true }], enviados).d(instanteLocal("2026-11-30", "08:31")));
  a.equal(enviados.length, 0, "el cupo de las 08:30 ya se usó con la clave vieja: no se repite al pasar a la cuenta real");
});

test("H6: la copia a otra marca nace sin cupos; la migración elige por la cuenta real de LinkedIn, no por el nombre", () => {
  const bot: any = { schema: "pradera.bot/1", id: "b1", name: "Homura", kind: "gata", model: { file: "g.glb", anims: [] }, engine: "claude", vars: {}, grupoCuentas: "m1", cadencia: { canales: { linkedin: { horas: ["08:30", "20:30"], preferidas: ["20:30"], compartida: "linkedin-personal" } }, destino: { url: "https://a.cl" } } };
  const grupos: any[] = [{ id: "m1", nombre: "A", cuentas: { linkedin: "li1" } }, { id: "m2", nombre: "B", cuentas: { linkedin: "li2" } }];
  a.deepEqual(copiarBotAMarca(bot, "m2", grupos, "b2").bot.cadencia, { canales: {} });
  // r4 (reincidencia del «bruno»): compartir la cuenta de LinkedIn ya NO da cadencia; solo las plantillas titulares por id
  const mig = migracionCadencia([{ id: "lunita", name: "lunita", template: { id: "lunita-ia-explicada" } }, { id: "zorro", name: "Zorro", template: { id: "otra" } }, { id: "bruno", name: "Bruno", template: { id: "objetivo-x" } }]);
  a.deepEqual(mig.map(m => m.id), ["lunita"], "ni Zorro (misma cuenta) ni «Bruno» por nombre");
});

test("H7: una aprobación de más de 48 h vuelve a esperar tu aprobación con motivo; un cupo cedido solo toma aprobadas en las últimas 24 h", async () => {
  const [mL, mH] = migracionCadencia([{ id: "lunita", name: "lunita", template: { id: "lunita-ia-explicada" } }, { id: "homura", name: "Homura", template: { id: "video-diario-tecnologia" } }]);
  const bots: BotCadencia[] = [{ id: "lunita", name: "Lunita", cadencia: mL.cadencia, conHorario: true }, { id: "homura", name: "Homura", cadencia: mH.cadencia, conHorario: true }];
  RELOJ.t = instanteLocal("2026-11-27", "08:00");
  const dir = tmp(), c = await cola(dir), enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
  const vieja = await pieza(c, dir, { botId: "lunita", nombre: "vieja" }); await c.aprobar(vieja.pieza!.id);
  RELOJ.t = instanteLocal("2026-11-29", "02:00");
  const h30 = await pieza(c, dir, { botId: "homura", nombre: "h30" }); await c.aprobar(h30.pieza!.id);      // 30 h antes del cupo de las 08:30 del 30
  await c.tick(deps(bots, enviados).d(instanteLocal("2026-11-30", "08:30")));
  a.equal(enviados.length, 0, "ni la vencida de lunita ni la de Homura de hace 30 h (cupo cedido) salen");
  const v = c.estado.espera.find(p => p.id === vieja.pieza!.id)!;
  a.deepEqual([v.aprobadaPor, v.requierePersona], [undefined, true]); a.match(v.motivo!, /venció: pasaron más de 48 horas/);
  await c.tick(deps(bots, enviados).d(instanteLocal("2026-11-30", "20:30")));
  a.deepEqual(enviados.map(e => e.id), [h30.pieza!.id], "en SU turno, Homura sí publica su pieza de 42 h (aún vigente)");
  a.equal(HORAS_CEDIDO, 24); a.equal(HORAS_VENCE_APROBACION, 48);
});

test("N1 defensa: un bot sin horario propio y sin tarjeta de publicación para el canal nunca es producido por el tick, aunque tenga cadencia", async () => {
  const dir = tmp(), c = await cola(dir), producidas: string[] = [], enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
  const bots: BotCadencia[] = [{ id: "obj", name: "bruno", cadencia: LI2, tarjetaPara: [], cuentasMarca: { linkedin: "linkedin:canal" } }, { id: "lunita", name: "Lunita", cadencia: LI2, tarjetaPara: ["linkedin"], cuentasMarca: { linkedin: "linkedin:canal" } }];
  await correr(c, instanteLocal("2026-11-30", "05:00"), instanteLocal("2026-11-30", "06:00"), deps(bots, enviados, { producir: async id => { producidas.push(id); } }).d);
  a.deepEqual(producidas, ["lunita"]);
});

test("baja: si al aprobar quitaste el enlace de destino del texto, el envío no lo vuelve a agregar", async () => {
  RELOJ.t = instanteLocal("2026-11-30", "09:00");
  const dir = tmp(), bot: any = { id: "lunita", name: "Lunita", publicacion: "juez", vars: {}, cadencia: { ...LI2, destino: { url: "https://example.com" } } };
  const w = motorLamina(dir, bot), cupos = await cola(dir); Object.assign(w.r, { cupos, cuposReady: Promise.resolve() });
  await w.producir("enlace");
  const [p] = cupos.estado.espera; a.match(p.texto, /example\.com\/\?utm_source=linkedin/);
  await cupos.aprobar(p.id, "Lámina sin enlace, como la quiero");
  await w.r.tickCadencia(new Date(instanteLocal("2026-11-30", "20:31")));
  a.deepEqual(w.li.map(x => x.text), ["Lámina sin enlace, como la quiero"]);
});

test("N-A: si solo un bot resuelve la cuenta real de LinkedIn, el otro con la misma etiqueta la adopta: 2 cupos al día, no 4", () => {
  const canal = (pref: string) => ({ canales: { linkedin: { horas: ["08:30", "20:30"], modo: "revision" as const, preferidas: [pref], compartida: "linkedin-personal" } } });
  const lunita = { id: "lunita", name: "lunita", cadencia: canal("08:30") };                                             // notificador sin autor: no resolvió su cuenta
  const homura = { id: "homura", name: "Homura", cadencia: canal("20:30"), cuentas: { linkedin: "urn:li:person:abc" } };   // resolvió la cuenta real
  for (const bots of [[lunita, homura], [homura, lunita]]) {
    const cs = cuposDeCuentas(bots, "2026-11-30").filter(c => c.red === "linkedin");
    a.equal(cs.length, 2, "un solo perfil = 2 cupos");
    a.deepEqual(cs.map(c => [c.hora, c.cuenta, c.orden[0]]), [["08:30", "urn:li:person:abc", "lunita"], ["20:30", "urn:li:person:abc", "homura"]]);
  }
  // etiquetas distintas no se mezclan, y sin ninguna cuenta resuelta se agrupa por la etiqueta como antes
  const otra = { id: "cliente", name: "c", cadencia: { canales: { linkedin: { horas: ["08:30"], modo: "revision" as const, compartida: "otra" } } } };
  a.equal(cuposDeCuentas([lunita, homura, otra], "2026-11-30").length, 3);
  a.equal(cuposDeCuentas([lunita, { ...homura, cuentas: undefined }], "2026-11-30").length, 2);
});

// ---------------------------------------------------------------- ronda 3 (Homura, 2026-11-28): N-B, N-C y las pruebas que faltaban
test("N-B: autorizar la cuenta a mitad de día no cambia el cupo: el que ya salió con la clave anterior no se repite, ni en el tick ni en la agenda", async () => {
  RELOJ.t = instanteLocal("2026-11-30", "07:00");
  const dir = tmp(), c = await cola(dir), enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
  const sinCuenta: BotCadencia[] = [{ id: "lunita", name: "Lunita", cadencia: LI2, conHorario: true }];                       // todavía sin autorizar: la cuenta es «bot:lunita»
  const [c0] = cuposDeCuentas(sinCuenta, "2026-11-30");
  a.match(c0.clave, /^linkedin\|bot:lunita\|2026-11-30\|08:30$/);
  const p1 = await pieza(c, dir, { nombre: "manana" }); await c.aprobar(p1.pieza!.id);
  await c.tick(deps(sinCuenta, enviados).d(instanteLocal("2026-11-30", "08:31")));
  a.equal(enviados.length, 1, "salió con la clave anterior");
  // 08:45: se autoriza LinkedIn → la cuenta real pasa a ser la identidad del cupo y la clave cambia
  const conCuenta: BotCadencia[] = [{ id: "lunita", name: "Lunita", cadencia: LI2, conHorario: true, cuentas: { linkedin: "urn:li:person:abc" } }];
  const [c1] = cuposDeCuentas(conCuenta, "2026-11-30");
  a.match(c1.clave, /^linkedin\|urn:li:person:abc\|2026-11-30\|08:30$/);
  a.ok(c1.legadas?.includes(c0.clave), "la clave de la mañana sigue contando como el mismo cupo");
  const p2 = await pieza(c, dir, { nombre: "otra" }); await c.aprobar(p2.pieza!.id);
  await c.tick(deps(conCuenta, enviados).d(instanteLocal("2026-11-30", "08:45")));
  a.equal(enviados.length, 1, "el cupo de las 08:30 no se duplica con la clave nueva");
  const ag = agendaDeHoy({ ahora: new Date(instanteLocal("2026-11-30", "08:50")), bots: conCuenta, cupos: c.estado.cupos, espera: c.estado.espera });
  a.equal(ag.filas.find(f => f.hora === "08:30")!.estado, "enviado", "la agenda lo ve como enviado, no como pendiente");
  // y el de las 20:30 sigue disponible con la clave nueva: no se perdió
  await c.tick(deps(conCuenta, enviados).d(instanteLocal("2026-11-30", "20:31")));
  a.equal(enviados.length, 2, "la segunda pieza sale en el cupo de la noche");
});

test("N-B: un perfil que un bot ya resolvió (los otros lo adoptan) tampoco cambia la clave de un cupo anotado antes con «bot:id» de cada uno", () => {
  const canal = { canales: { linkedin: { horas: ["08:30"], modo: "revision" as const } } };
  const a1 = { id: "a1", name: "A1", cadencia: canal }, a2 = { id: "a2", name: "A2", cadencia: canal };
  const antes = cuposDeCuentas([a1, a2], "2026-11-30").filter(x => x.red === "linkedin");
  a.equal(antes.length, 2, "sin cuenta resuelta cada bot es su propio destino");
  const despues = cuposDeCuentas([{ ...a1, cuentas: { linkedin: "urn:x" } }, { ...a2, cuentas: { linkedin: "urn:x" } }], "2026-11-30").filter(x => x.red === "linkedin");
  a.equal(despues.length, 1, "ya compartían la cuenta real: un solo cupo");
  a.deepEqual([...(despues[0].legadas ?? [])].sort(), antes.map(x => x.clave).sort(), "y cualquiera de las claves anteriores cuenta como ese cupo");
});

test("cadencia BAJO 8: dos grupos con cuentas reales distintas y la misma etiqueta no se disputan la clave legada «compartida:<etiqueta>»", () => {
  const canal = { canales: { linkedin: { horas: ["08:30"], modo: "revision" as const, compartida: "linkedin-personal" } } };
  const bots = [{ id: "a", name: "A", cadencia: canal, cuentas: { linkedin: "urn:li:person:X" } }, { id: "b", name: "B", cadencia: canal, cuentas: { linkedin: "urn:li:person:Y" } }];
  const cupos = cuposDeCuentas(bots, "2026-11-30").filter(x => x.red === "linkedin"), etiqueta = "linkedin|compartida:linkedin-personal|2026-11-30|08:30";
  a.equal(cupos.length, 2, "dos cuentas reales = dos cupos");
  const deX = cupos.find(x => x.cuenta === "urn:li:person:X")!, deY = cupos.find(x => x.cuenta === "urn:li:person:Y")!;
  a.ok(deX.legadas?.includes(etiqueta), "la etiqueta adoptada apunta a la cuenta X: la clave legada es de ese grupo");
  a.ok(!(deY.legadas ?? []).includes(etiqueta), "el otro grupo ya no la reclama (antes la compartía y perdía su cupo)");
  // el caso de siempre sigue igual: un bot sin cuenta real adopta la del que sí la tiene y ambos cuentan la clave por etiqueta
  const mismo = cuposDeCuentas([{ ...bots[0] }, { id: "c", name: "C", cadencia: canal }], "2026-11-30").filter(x => x.red === "linkedin");
  a.equal(mismo.length, 1); a.ok(mismo[0].legadas?.includes(etiqueta));
});

test("N-C: la reparación de la migración corre UNA sola vez (marca propia): después una cadencia idéntica a la de migración que la persona dejó no se borra", () => {
  const MIG = { canales: { linkedin: { horas: ["08:30", "20:30"], modo: "revision" as const, compartida: "linkedin-personal" } } };
  const bots = [
    { id: "lunita", name: "lunita", template: { id: "lunita-ia-explicada" } },                                  // sin cadencia: se da
    { id: "viejo", name: "Viejo", template: { id: "otra" }, cadencia: MIG },                                    // entró por error en 0.36.24/25: se repara una vez
  ];
  const primera = planMigracionCadencia(bots, {});
  a.deepEqual(primera.cambios.map(m => [m.id, m.cadencia === undefined ? "quitar" : "dar"]).sort(), [["lunita", "dar"], ["viejo", "quitar"]]);
  a.deepEqual([primera.dado, primera.reparado, primera.reparadoV2], [true, true, true], "las tres marcas quedan puestas");
  // quien ya había corrido «dar» en 0.36.25 (cadenciaInicialHecha) todavía recibe la reparación una vez
  a.deepEqual(planMigracionCadencia(bots, { dado: true }).cambios.map(m => [m.id, m.cadencia === undefined]), [["viejo", true]], "solo la reparación: lunita ya la recibió");
  a.deepEqual(planMigracionCadencia(bots, { dado: true, reparado: true }).cambios.map(m => [m.id, m.cadencia === undefined]), [["viejo", true]], "quien ya tenía la reparación de 0.36.25 recibe la de r4 una vez");
  // con la marca de reparación puesta, la cadencia que la persona dejó idéntica NO se toca, y lo que se da tampoco se repite
  a.deepEqual(planMigracionCadencia(bots, { dado: true, reparado: true, reparadoV2: true }).cambios, [], "nunca más");
  a.deepEqual(planMigracionCadencia(bots, { reparado: true, reparadoV2: true }).cambios.map(m => m.id), ["lunita"], "reparada pero no dada: solo se da, no se quita");
});

test("N-C: la migración elige por id estable de plantilla, jamás por nombre: un homónimo de «lunita», «Homura» o «bruno» con otra plantilla no se toca", () => {
  const homonimos = [
    { id: "h1", name: "lunita", template: { id: "plantilla-ajena" } }, { id: "h2", name: "Homura", template: { id: "otra-cosa" } },
    { id: "h3", name: "bruno", template: { id: "bruno-ajeno" } }, { id: "h4", name: "Canelo" },
  ];
  a.deepEqual(planMigracionCadencia(homonimos, {}).cambios, [], "ninguno recibe cadencia por llamarse igual");
  const plan = planMigracionCadencia([...homonimos, { id: "real", name: "cualquiera", template: { id: "lunita-ia-explicada" } }], {});
  a.deepEqual(plan.cambios.map(m => m.id), ["real"], "solo el de la plantilla de lunita, aunque se llame distinto");
});

test("marca persistida: las dos marcas de la migración tienen nombre propio y la extensión las guarda las dos", () => {
  a.equal(MIGRACION_CADENCIA_HECHA, "cadenciaInicialHecha");
  a.equal(MIGRACION_CADENCIA_REPARADA, "cadenciaReparadaHecha");
  const fuente = fs.readFileSync(path.join(__dirname, "..", "..", "src", "extension.ts"), "utf8");
  a.match(fuente, /planMigracionCadencia\(/); a.match(fuente, /globalState\.update\(MIGRACION_CADENCIA_HECHA, true\)/); a.match(fuente, /globalState\.update\(MIGRACION_CADENCIA_REPARADA, true\)/);
  a.equal(MIGRACION_CADENCIA_REPARADA_V2, "cadenciaReparadaV2"); a.match(fuente, /globalState\.update\(MIGRACION_CADENCIA_REPARADA_V2, true\)/);
});

test("revisionPorCanal («Aceptar y publicar igual») pasa a los DOS subflujos: «Ejecutar otro flujo» y la herramienta de flujo de la tarjeta de IA", async () => {
  const principal = { id: "principal", name: "P", steps: [] as any[] }, otro = { id: "sec", name: "S", steps: [] as any[] };
  const tpl: any = { name: "T", steps: [], flows: [principal, otro] };
  const r: any = Object.create(FlowRunner.prototype), vistos: any[] = [];
  r.walk = async (_b: unknown, _f: unknown, sub: any) => { vistos.push(sub); };
  for (const valor of [true, undefined]) {
    vistos.length = 0;
    const ctx: any = { vars: {}, steps: {}, trigger: {}, stack: ["principal"], revisionPorCanal: valor, walkOpts: { tpl } };
    await r.callFlow({ id: "b" }, { id: "c1", kind: "logic", title: "Otro", flow: "sec" }, ctx, { tpl }, principal);
    await r.runTool({ id: "b" }, ctx, { type: "flow", name: "herr", decl: { flow: "sec" } }, {});
    a.equal(vistos.length, 2, "los dos subflujos se ejecutaron");
    a.deepEqual(vistos.map(s => s.revisionPorCanal), [valor, valor]);
  }
});

/** El panel real (src/panel.ts) con un motor real detrás: solo se le da el doble mínimo de su webview y de lo que el IDE le pasa. */
function panelCon(w: { r: any }) {
  const avisos: any[] = [], p: any = Object.create(PraderaPanel.prototype);
  Object.assign(p, { s: { runner: w.r, store: w.r.store, goals: undefined, ctx: {} }, panel: { webview: { postMessage: (m: unknown) => { avisos.push(m); return Promise.resolve(true); } } } });
  return { p, avisos };
}
const enColaDe = (w: { cupos: ColaCupos }, runId: string) => w.cupos.estado.espera.filter(x => x.runId === runId).map(x => x.estado);

test("H1 desde el panel: «Rechazar» una pieza saca de la cola de cupos lo que esperaba su cupo (y rechaza la revisión pendiente)", async () => {
  RELOJ.t = instanteLocal("2026-11-30", "09:00");
  const dir = tmp(), bot: any = { id: "homura", name: "Homura", publicacion: "revision", vars: {}, cadencia: IG12 }, w = await motorVideo(dir, bot);
  const { p } = panelCon(w);
  await w.producir("uno", "run-1", { montajeJuzgado: undefined });
  const pend = w.r.publicaciones.lista().filter((x: any) => x.estado === "pendiente");
  a.equal(pend.length, 1, "TikTok queda en revisión en la bandeja");
  a.deepEqual(enColaDe(w, "run-1"), ["espera"], "Instagram espera su cupo");
  await p.rechazarPieza(pend.map((x: any) => x.id));
  a.deepEqual(enColaDe(w, "run-1"), ["descartada"], "tras rechazar, la pieza ya no espera su cupo");
  a.match(w.cupos.estado.espera[0].motivo!, /Rechazada por ti/);
  const enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
  await w.cupos.tick(deps([{ id: "homura", name: "Homura", cadencia: IG12, conHorario: true }], enviados).d(instanteLocal("2026-11-30", "12:00")));
  a.equal(enviados.length, 0, "y nada sale en su cupo");
  a.deepEqual(w.r.publicaciones.lista().filter((x: any) => x.estado === "pendiente"), [], "la revisión quedó rechazada");
});

test("lote desde el panel (2026-11-29): UN cuadro del IDE para varias piezas; cancelar no toca nada y aceptar rechaza cada una por su camino", async () => {
  RELOJ.t = instanteLocal("2026-11-30", "09:00");
  const dir = tmp(), bot: any = { id: "homura", name: "Homura", publicacion: "revision", vars: {}, cadencia: IG12 }, w = await motorVideo(dir, bot);
  const { p, avisos } = panelCon(w);
  await w.producir("uno", "run-1", { montajeJuzgado: undefined });
  await w.producir("dos", "run-2", { montajeJuzgado: undefined });
  const pend = (run: string) => w.r.publicaciones.lista().filter((x: any) => x.estado === "pendiente" && x.runId === run).map((x: any) => x.id);
  const piezas = [pend("run-1"), pend("run-2")];
  a.ok(piezas.every(x => x.length === 1));
  const antes = shown.length;
  hooks.answer = undefined;                                                    // la persona cierra el cuadro
  await p.publicarLote("rechazar", piezas);
  a.deepEqual(shown.slice(antes).filter(m => m.startsWith("warn: ")), ["warn: Vas a rechazar 2 piezas"], "un solo cuadro para las dos");
  a.deepEqual([pend("run-1").length, pend("run-2").length], [1, 1], "cancelar no rechaza nada");
  hooks.answer = (_l, msg, items) => msg === "Vas a rechazar 2 piezas" ? items.find(x => x === "Rechazar 2 piezas") : undefined;
  const antes2 = shown.length;
  await p.publicarLote("rechazar", piezas);
  hooks.answer = undefined;
  a.equal(shown.slice(antes2).filter(m => m.startsWith("warn: ")).length, 1, "aceptar tampoco pregunta pieza por pieza");
  a.deepEqual([pend("run-1").length, pend("run-2").length], [0, 0], "las dos quedaron rechazadas");
  a.deepEqual([enColaDe(w, "run-1"), enColaDe(w, "run-2")], [["descartada"], ["descartada"]], "y lo que esperaba su cupo tampoco sale");
  const toasts = avisos.filter((m: any) => m.type === "toast").map((m: any) => m.message);
  a.deepEqual(toasts, ["2 de 2 piezas rechazadas: no se publica nada."], "un solo aviso final (sin un toast por pieza)");
});

test("H1 desde el panel: «Devolver al juez» saca la versión observada de la cola de cupos antes de relanzar la corrección", async () => {
  RELOJ.t = instanteLocal("2026-11-30", "09:00");
  const dir = tmp(), bot: any = { id: "homura", name: "Homura", publicacion: "revision", vars: {}, cadencia: IG12 }, w = await motorVideo(dir, bot);
  const { p } = panelCon(w);
  await w.producir("uno", "run-1", { montajeJuzgado: undefined });
  const ids = w.r.publicaciones.lista().filter((x: any) => x.botId === "homura").map((x: any) => x.id);
  a.deepEqual(enColaDe(w, "run-1"), ["espera"]);
  w.r.pedirCorreccion = async () => { throw new Error("la corrección se relanza después: lo que importa es que la cola ya se limpió"); };
  await p.devolverAlJuez(ids, "la taza tapa el texto", "persona").catch(() => undefined);
  a.deepEqual(enColaDe(w, "run-1"), ["descartada"], "la observada ya no sale por su cupo");
  a.match(w.cupos.estado.espera[0].motivo!, /Devuelta al juez/);
});

// ---------------------------------------------------------------- ronda 4 (2026-11-28): reincidencia de la cadencia por la puerta de «misma cuenta»
/** Estado real del 2026-11-28, anonimizado (test/fixtures/cadencia-2026-11-28.json). */
const HOY = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "test", "fixtures", "cadencia-2026-11-28.json"), "utf8"));
const SIN_MARCA = ["4fd89542", "395be3df", "b5f48b2b", "audio2911"];          // Lia, Nieve, bruno, «Homura · muestra de audio»
const LEGITIMOS = ["de57b782", "a1fe93e2", "fb11491f", "61c19220"];           // Homura, lunita, Bruno (bruno-taller), Canelo
/** Lo que arma el motor (FlowRunner.tickCadencia) a partir de los bots: sin marca = `sinMarca`; con marca = sus cuentas por red. */
const comoMotor = (bots: any[]): BotCadencia[] => bots.filter(b => b.cadencia).map(b => {
  const g = HOY.gruposCuentas.find((x: any) => x.id === b.grupoCuentas);
  return { id: b.id, name: b.name, cadencia: b.cadencia, conHorario: b.conHorario, tarjetaPara: b.tarjetaPara, ...(g ? { cuentasMarca: g.cuentas, cuentas: { linkedin: `cuenta:${g.cuentas.linkedin}` } } : { sinMarca: true }) };
});

test("r4 (d): reparación V2 con el estado real: Lia, Nieve, bruno y la muestra de audio quedan sin cadencia; lunita, Homura, Bruno y Canelo intactos", () => {
  const plan = planMigracionCadencia(HOY.bots, { dado: HOY.marcas.cadenciaInicialHecha, reparado: HOY.marcas.cadenciaReparadaHecha });
  a.deepEqual(plan.cambios.map(c => [c.id, c.cadencia]).sort(), SIN_MARCA.map(id => [id, undefined]).sort(), "solo se quita a los cuatro sin plantilla titular; a nadie se le da");
  a.equal(plan.reparadoV2, true);
  const despues = HOY.bots.map((b: any) => { const c = plan.cambios.find(x => x.id === b.id); return c ? { ...b, cadencia: c.cadencia } : b; });
  for (const id of LEGITIMOS) a.deepEqual(despues.find((b: any) => b.id === id).cadencia, HOY.bots.find((b: any) => b.id === id).cadencia, `${id} conserva su cadencia`);
  for (const id of SIN_MARCA) a.equal(despues.find((b: any) => b.id === id).cadencia, undefined);
  // una sola vez: con la marca V2 puesta, nada vuelve a tocarse aunque alguien deje una cadencia idéntica a la de migración
  a.deepEqual(planMigracionCadencia(HOY.bots, { dado: true, reparado: true, reparadoV2: true }).cambios, []);
  // DAR tampoco entra por «misma cuenta»: un bot sin plantilla titular no recibe nada, ni con la marca de dar sin poner
  a.deepEqual(planMigracionCadencia([{ id: "nuevo", name: "Nuevo" }, { id: "obj", name: "bruno", template: { id: "objetivo-b5f48b2b" } }], {}).cambios, []);
});

test("r4 (c): la reparación V2 elige por id de plantilla: homónimos con otra plantilla pierden la cadencia de migración; una cadencia puesta a mano se respeta", () => {
  const MIG = HOY.bots.find((b: any) => b.id === "4fd89542").cadencia;
  const bots = [
    { id: "h-lunita", name: "lunita", template: { id: "plantilla-ajena" }, cadencia: MIG },          // se llama como la titular: igual se le quita
    { id: "h-lia", name: "Lia", template: { id: "bruno-taller" }, cadencia: MIG },                    // se llama Lia pero ES de una plantilla titular: se conserva
    { id: "mano", name: "Lia", template: { id: "historia-con-personajes" }, cadencia: { canales: { linkedin: { horas: ["12:00"], modo: "revision" as const } } } },   // puesta a mano
    { id: "mano-2", name: "Nieve", cadencia: { canales: { linkedin: { horas: ["08:30", "20:30"], modo: "revision" as const, compartida: "linkedin:canal" } } } },  // editada: eligió la cuenta en el selector
  ];
  a.deepEqual(planMigracionCadencia(bots, { dado: true, reparado: true }).cambios.map(c => c.id), ["h-lunita"]);
});

test("r4 (a): un bot SIN marca nunca comparte la cuenta de LinkedIn: sus cupos son solo suyos; los cuatro de la marca suman 2 cupos al día", () => {
  const cs = cuposDeCuentas(comoMotor(HOY.bots), "2026-11-28").filter(c => c.red === "linkedin");
  const deMarca = cs.filter(c => c.cuenta === "cuenta:linkedin:canal");
  a.deepEqual(deMarca.map(c => c.hora), ["08:30", "20:30"], "la cuenta de la marca: 2 cupos");
  a.deepEqual([...new Set(deMarca.flatMap(c => c.orden))].sort(), [...LEGITIMOS].sort(), "solo los cuatro de la marca reparten esos cupos");
  for (const id of SIN_MARCA) a.ok(cs.filter(c => c.orden.includes(id)).every(c => c.cuenta === `bot:${id}` && c.orden.length === 1), `${id} no entra a la cuenta de la marca`);
  a.ok(deMarca.every(c => !(c.legadas ?? []).some(k => SIN_MARCA.some(id => k.includes(id)))), "tampoco presta su clave");
  a.equal(cuentaDeBot({ id: "y", name: "Lia", sinMarca: true, cuentas: { linkedin: "autor:urn:li:person:x" }, cadencia: { canales: { linkedin: { horas: ["08:30"], compartida: "linkedin-personal" } } } }, "linkedin"), "bot:y", "ni por autor ni por etiqueta");
});

test("r4 (b): la cola de cupos no lanza producción de un bot sin marca, sin cuenta de LinkedIn en su marca o con plantilla que no publica en LinkedIn", async () => {
  // el estado real de hoy, ANTES de la reparación (con la cadencia todavía puesta), sin «horario propio» ni tarjetas, para probar solo el punto de lanzamiento
  const reales = comoMotor(HOY.bots).map(b => ({ ...b, conHorario: false, tarjetaPara: ["linkedin" as RedVideo] }));
  const control: BotCadencia = { id: "control", name: "Control", cadencia: LI2, tarjetaPara: ["linkedin"], cuentasMarca: { linkedin: "linkedin:canal" } };
  const sinCuenta: BotCadencia = { id: "sin-cuenta", name: "SinCuenta", cadencia: LI2, tarjetaPara: ["linkedin"], cuentasMarca: { instagram: "ig" } };
  const sinTarjeta: BotCadencia = { id: "sin-tarjeta", name: "SinTarjeta", cadencia: LI2, tarjetaPara: ["instagram"], cuentasMarca: { linkedin: "linkedin:canal" } };
  const dir = tmp(), c = await cola(dir), producidas: string[] = [];
  await correr(c, instanteLocal("2026-11-28", "17:00"), instanteLocal("2026-11-28", "18:00"), deps([...reales, control, sinCuenta, sinTarjeta], [], { producir: async id => { producidas.push(id); } }).d);
  a.ok(!producidas.some(id => SIN_MARCA.includes(id)), `ninguno de los sin marca se produce (se produjo: ${producidas.join(", ")})`);
  a.ok(producidas.includes("control"), "el control con marca, cuenta y tarjeta de LinkedIn sí: la prueba no es vacía");
  a.ok(!producidas.includes("sin-cuenta") && !producidas.includes("sin-tarjeta"));
  for (const id of SIN_MARCA) a.match(c.estado.producciones[`${id}|prod|2026-11-28|1`]?.motivo ?? "", /no tiene marca activa/, `${id}: queda registrado por qué no se produjo`);
  a.match(motivoNoProducir(sinCuenta)!, /su marca no tiene cuenta de LinkedIn/); a.match(motivoNoProducir(sinTarjeta)!, /su plantilla no publica en LinkedIn/);
  a.equal(motivoNoProducir({ ...control, archivada: "Marca" }), "la marca «Marca» está archivada");
});

test("r4: una producción larga ya no bloquea la cola: el tick termina y la pieza nueva entra a la espera", async () => {
  const dir = tmp(), c = await cola(dir), enviados: Array<{ id: string; red: RedVideo; t: number }> = [];
  let lanzadas = 0;
  const bots: BotCadencia[] = [{ id: "lunita", name: "Lunita", cadencia: LI2, tarjetaPara: ["linkedin"], cuentasMarca: { linkedin: "linkedin:canal" } }];
  const nunca = () => { lanzadas++; return new Promise<void>(() => {}); };        // una corrida de 30 min (o colgada)
  const fin = await Promise.race([c.tick(deps(bots, enviados, { producir: nunca }).d(instanteLocal("2026-11-30", "05:31"))).then(() => "terminó"), new Promise(r => setTimeout(() => r("colgado"), 2000))]);
  a.equal(fin, "terminó"); a.equal(lanzadas, 1);
  const r = await Promise.race([pieza(c, dir, { nombre: "durante" }).then(x => x.nueva ? "entró" : "no"), new Promise(r2 => setTimeout(() => r2("colgado"), 2000))]);
  a.equal(r, "entró", "la corrida que deja su pieza en espera no se espera a sí misma");
});

test("r4 (2): dos ventanas de VS Code con el mismo horario: una sola corrida por (bot, flujo, minuto); la otra lo deja en el log", async () => {
  const dir = tmp(), v1 = await cola(dir), v2 = await cola(dir);
  // corrida real del 2026-11-28: 13:20:00.769Z y 13:20:00.816Z (47 ms)
  const [g1, g2] = await Promise.all([v1.reclamarCorrida("a1fe93e2", "noticias", new Date("2026-11-28T13:20:00.769Z")), v2.reclamarCorrida("a1fe93e2", "noticias", new Date("2026-11-28T13:20:00.816Z"))]);
  a.deepEqual([g1, g2].sort(), [false, true], "solo una gana");
  a.equal(await v1.reclamarCorrida("a1fe93e2", "noticias", new Date("2026-11-29T13:20:00.500Z")), true, "otro día, otra corrida");
  a.equal(await v1.reclamarCorrida("a1fe93e2", "lecciones", new Date("2026-11-28T13:20:00.900Z")), true, "otro flujo del mismo bot a la misma hora sí corre");
  a.equal(await v2.reclamarCorrida("a1fe93e2", "noticias", new Date("2026-11-28T13:19:59.990Z")), false, "un reloj 10 ms antes del minuto es la misma corrida");
  // en el motor: dos «ventanas» (dos FlowRunner sobre el mismo almacenamiento) → una corre, la otra escribe por qué no
  const corridas: string[] = [], log: string[] = [];
  const ventana = async (nombre: string) => { const r: any = Object.create(FlowRunner.prototype); Object.assign(r, { cupos: await cola(dir), store: { bot: () => ({ id: "b", name: "lunita" }) }, out: { appendLine: (l: string) => log.push(`${nombre} ${l}`) }, run: async () => { corridas.push(nombre); } }); return r; };
  const [w1, w2] = [await ventana("v1"), await ventana("v2")];
  const res = await Promise.all([w1.correrPorHorario("b", "noticias", new Date("2026-11-30T13:20:00.769Z")), w2.correrPorHorario("b", "noticias", new Date("2026-11-30T13:20:00.816Z"))]);
  a.equal(corridas.length, 1, "una sola corrida"); a.deepEqual(res.sort(), [false, true]);
  a.ok(log.some(l => /otra ventana de VS Code ya tomó la corrida/.test(l)), "la que pierde lo deja escrito");
  // la carpeta vigilada (mismo .probe dos veces a 183 ms): una sola corrida por archivo y fecha de modificación
  const m = new Date("2026-11-28T21:14:39.000Z");
  const [f1, f2] = await Promise.all([v1.reclamarArchivo("a1fe93e2", "probar-archivo", "C:/x/cortana-v7.probe", m), v2.reclamarArchivo("a1fe93e2", "probar-archivo", "c:/X/cortana-v7.probe", m)]);
  a.deepEqual([f1, f2].sort(), [false, true]);
  a.equal(await v1.reclamarArchivo("a1fe93e2", "probar-archivo", "C:/x/cortana-v7.probe", new Date(+m + 5000)), true, "el mismo archivo reescrito después vuelve a correr");
});

test("r4 (2): limpieza de reclamos viejos: se borran los de más de 7 días; los de hoy y los de «Publicar ahora» quedan", async () => {
  const dir = tmp(), io = archivoCadencia(dir);
  for (const k of ["cron|b|noticias|2026-11-01T13:20", "linkedin|bot:x|2026-11-02|08:30", "b|prod|2026-11-03|0", "carpeta|b|f|2026-11-04T10:00:00.000Z|abc", "ahora|11111111-2222-3333-4444-555555555555", "cron|b|noticias|2026-11-28T13:20", "linkedin|bot:x|2026-11-27|20:30"]) a.equal(await io.reclamar(k), true);
  RELOJ.t = instanteLocal("2026-11-28", "12:00");
  await cola(dir);                                                                  // al cargar (arranque de la ventana) limpia lo de antes del 2026-11-21
  const quedan = fs.readdirSync(path.join(dir, "cadencia-reclamos")).map(f => fs.readFileSync(path.join(dir, "cadencia-reclamos", f), "utf8")).sort();
  a.deepEqual(quedan, ["ahora|11111111-2222-3333-4444-555555555555", "cron|b|noticias|2026-11-28T13:20", "linkedin|bot:x|2026-11-27|20:30"]);
  a.equal(await io.reclamar("cron|b|noticias|2026-11-28T13:20"), false, "lo de hoy sigue reclamado");
});

test("r4 (5): LinkedIn por juez en la cadencia ya no sale sin ti; la tarjeta con revisión obligatoria exige tu aprobación aunque el canal diga «directo»", async () => {
  a.equal(modoDeCanal({ publicacion: "juez", cadencia: { canales: { linkedin: { horas: ["08:30"], modo: "juez" } } } }, "linkedin"), "revision");
  a.equal(modoDeCanal({ cadencia: { canales: { instagram: { horas: ["08:30"], modo: "juez" } } } }, "instagram"), "juez", "en las demás redes el juez sigue valiendo");
  a.equal(requierePersona({ cadencia: { canales: { linkedin: { horas: ["08:30"], modo: "juez" } } } }, "linkedin", true), true);
  // lámina con revisión obligatoria en un bot con LinkedIn «directo» en su cadencia: espera tu aprobación, no sale en el cupo
  RELOJ.t = instanteLocal("2026-11-30", "07:00");
  const dir = tmp(), bot: any = { id: "lunita", name: "Lunita", vars: {}, cadencia: { canales: { linkedin: { horas: ["08:30"], modo: "directo" } } } };
  const w = motorLamina(dir, bot), cupos = await cola(dir); Object.assign(w.r, { cupos, cuposReady: Promise.resolve() });
  const tarjeta: any = { id: "revisar-tucanal", kind: "notify", channel: "linkedin", title: "Revisar", message: "{{vars.TEXTO}}", image: "{{vars.IMAGEN}}", revisionObligatoria: true };
  const img = path.join(dir, "l.png"); fs.writeFileSync(img, "l");
  const res = await w.r.exec(bot, tarjeta, { vars: { TEXTO: "Lección", IMAGEN: img }, steps: {}, trigger: {}, publicacionRunId: "run-l", stack: ["lecciones"] });
  a.deepEqual(res.enCola.map((x: any) => x.requierePersona), [true]);
  await w.r.tickCadencia(new Date(instanteLocal("2026-11-30", "08:31")));
  a.equal(w.li.length, 0, "no sale sin tu aprobación");
});

test("r4 (3): lunita v16: a las 07:00 (antes del cupo de las 08:30) y, sin novedad, produce una lección práctica; idempotente y por id de plantilla", async () => {
  // la plantilla de fábrica (instalación nueva) también se actualiza y valida
  const fabrica = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "templates", "lunita-ia-explicada.flow.json"), "utf8"));
  let f8 = fabrica; for (const f of [actualizarLeccionesLunita, actualizarDireccionLunita]) f8 = f(f8) ?? f8;      // lo que ya corre al arrancar
  const nf = actualizarSuministroLunita(f8)!; a.ok(nf); a.equal(validateFlow(nf), null, "fábrica actualizada valida");
  // la que tiene instalada el autor hoy (v15; estructura real sin textos: test/fixtures/lunita-v15-estructura.json)
  const t = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "test", "fixtures", "lunita-v15-estructura.json"), "utf8"));
  const v = t.version, n = actualizarSuministroLunita(t)!;
  a.equal(v, 15);
  a.ok(n, "se actualiza"); a.equal(n.version, v + 1);
  a.equal(n.version, 16); a.ok(!(validateFlow(n) ?? "").includes("dentro de sí mismo") && !/Ejecutar otro flujo/.test(validateFlow(n) ?? ""), `sin ciclos de «Ejecutar otro flujo» (${validateFlow(n)})`);
  const noticias = n.flows!.find(f => f.id === "noticias")!, paso = (id: string) => noticias.steps.find(s => s.id === id) as any;
  a.equal(paso("t").cron, CRON_NOTICIAS_LUNITA);
  a.ok(instanteLocal("2026-11-30", "07:00") + 90 * MIN <= instanteLocal("2026-11-30", "08:30"), "90 minutos de margen para producir y aprobar antes del cupo");
  a.deepEqual([paso("hay-rss").else, paso("nueva").then], [PASO_LECCION_DEL_DIA, PASO_LECCION_DEL_DIA], "sin lanzamiento fechado o ya cubierto → lección");
  a.deepEqual([noticias.steps.at(-2)!.id, noticias.steps.at(-1)!.id], ["sin-evidencia", PASO_LECCION_DEL_DIA], "sin evidencia también sigue a la lección");
  a.deepEqual([paso(PASO_LECCION_DEL_DIA).op, paso(PASO_LECCION_DEL_DIA).flow], ["call", "lecciones"]);
  a.equal((n.flows!.find(f => f.id === "lecciones")!.steps.find(s => s.id === "revisar-tucanal") as any).revisionObligatoria, true, "nada sale sin tu aprobación");
  a.deepEqual(n.steps, noticias.steps, "steps = el primer flujo (forma canónica)");
  a.equal(actualizarSuministroLunita(n), undefined, "idempotente");
  a.equal(actualizarSuministroLunita({ ...t, id: "otra-plantilla", name: "lunita-ia-explicada" }), undefined, "por id, nunca por nombre");
  const conMiHora = structuredClone(t); (conMiHora.flows!.find((f: any) => f.id === "noticias")!.steps[0] as any).cron = "15 9 * * *";
  a.equal((actualizarSuministroLunita(conMiHora)!.flows!.find(f => f.id === "noticias")!.steps[0] as any).cron, "15 9 * * *", "un horario que cambiaste tú se respeta");
});

test("r4 (3): el bot de lunita pasa a v16 por id de plantilla conservando variables, cadencia y marca; un homónimo con otra plantilla no se toca", async () => {
  const mem = new Map<string, unknown>(), ctx: any = { globalState: { get: (k: string, d: unknown) => mem.get(k) ?? d, update: async (k: string, v: unknown) => { mem.set(k, v); } } };
  const fabrica = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "templates", "lunita-ia-explicada.flow.json"), "utf8"));
  const v15 = { ...fabrica, version: 15 };
  const lunita = { schema: "pradera.bot/1", id: "a1fe93e2", name: "lunita", kind: "gata", model: { file: "g.glb", anims: [] }, engine: "claude", vars: { TEMARIO: "mi temario", TONO: "cercano" }, template: { id: "lunita-ia-explicada", version: 15 }, grupoCuentas: "marca-1", cadencia: HOY.bots.find((b: any) => b.id === "a1fe93e2").cadencia };
  const homonimo = { ...lunita, id: "otro", name: "lunita", template: { id: "otra-plantilla", version: 3 } };
  mem.set("templates", [v15, { ...fabrica, id: "otra-plantilla", version: 3 }]); mem.set("bots", [lunita, homonimo]); mem.set("gruposCuentas", HOY.gruposCuentas);
  const store = new Store(ctx);
  const n = actualizarSuministroLunita(store.template("lunita-ia-explicada")!)!; await store.upsertTemplate(n);
  const b = store.bot("a1fe93e2")!;
  a.deepEqual(b.template, { id: "lunita-ia-explicada", version: 16 });
  a.deepEqual([b.vars, b.cadencia, b.grupoCuentas], [lunita.vars, lunita.cadencia, "marca-1"], "variables, cadencia y marca del bot intactas");
  a.deepEqual(store.bot("otro")!.template, { id: "otra-plantilla", version: 3 }, "el homónimo no cambia");
  a.equal((store.template("lunita-ia-explicada", 16)!.flows!.find(f => f.id === "noticias")!.steps[0] as any).cron, CRON_NOTICIAS_LUNITA);
});

test("r4 (3): corrida real del flujo «Noticias y modelos» sin novedad: termina produciendo la lección (Ejecutar otro flujo), no en «termina aquí»", async () => {
  const tpl: any = { schema: "pradera.flow/1", id: "lunita-ia-explicada", name: "Lunita", version: 15, flows: [
    { id: "noticias", name: "Noticias y modelos", steps: [
      { id: "t", kind: "trigger", title: "Revisar a las 10:20", trigger: "cron", cron: "20 10 * * *" },
      { id: "elegir-rss", kind: "logic", title: "Elegir el primer lanzamiento nuevo", op: "pick", rows: "[]", how: "first", saveAs: "candidata" },
      { id: "hay-rss", kind: "logic", title: "¿Llegó un lanzamiento fechado?", op: "if", expr: "{{steps.candidata.url?}}", then: "nueva", else: null },
      { id: "nueva", kind: "logic", title: "¿Es un tema nuevo?", op: "if", expr: "{{steps.candidata.url?}}", then: null, else: "sin-evidencia" },
      { id: "sin-evidencia", kind: "notify", title: "Registrar falta de evidencia", message: "sin evidencia" },
    ] },
    { id: "lecciones", name: "Lecciones prácticas", steps: [
      { id: "t", kind: "trigger", title: "Jueves 16:30", trigger: "cron", cron: "30 16 * * 4" },
      { id: "redactar", kind: "notify", title: "Preparar un tutorial con ejemplo", message: "LECCION-PRODUCIDA" },
    ] },
  ] };
  tpl.steps = tpl.flows[0].steps;
  const n = actualizarSuministroLunita(tpl)!; a.equal(validateFlow(n), null);
  const bot: any = { schema: "pradera.bot/1", id: "a1fe93e2", name: "lunita", kind: "gata", model: { file: "g.glb", anims: [] }, engine: "fake", vars: {}, template: { id: n.id, version: n.version } };
  const recs: any[] = [], ch = new EventEmitter<void>();
  const st = { get bots() { return [bot]; }, bot: () => bot, template: () => n, onChange: ch.event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async (r: any) => { recs.push(r); }, gruposCuentas: [] };
  const r = new FlowRunner(st as never, { run: async () => "[]" } as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(tmp(), "storage"));
  const antes = shown.length;
  await r.run(bot.id, { type: "cron" }, "noticias");
  a.ok(shown.slice(antes).some(m => /LECCION-PRODUCIDA/.test(m)), `la lección corrió dentro de «Noticias y modelos» (avisos: ${shown.slice(antes).join(" | ")})`);
  const rec = recs.at(-1); a.ok(rec?.steps.some((s: any) => s.id === PASO_LECCION_DEL_DIA && s.status === "ok"), `la tarjeta «Sin novedad: preparar una lección práctica» corrió (${rec?.steps.map((s: any) => `${s.id}:${s.status}`).join(" ")})`);
  r.dispose();
});

// ---------------------------------------------------------------- 2026-11-28 pantalla única: la puerta del modo automático en el motor REAL (desviarACupos)
async function conConfianza(w: { r: any }, dir: string, auto?: { racha: number }) {
  const c = new ConfianzaPublicacion(archivoConfianza(dir)); await c.cargar();
  if (auto) { for (let i = 0; i < auto.racha; i++) await c.registrar("homura", ["linkedin"], { tipo: "aprobada", directo: true }, `homura|r${i}`); await c.activar("homura", ["linkedin"], "prueba"); }
  Object.assign(w.r, { confianza: c, confianzaReady: Promise.resolve() });
  return c;
}
test("modo automático: LinkedIn en automático + juez aprobó con revisión visual → la pieza espera su cupo SIN tu aprobación (aprobadaPor «auto») y queda auditada", async () => {
  RELOJ.t = instanteLocal("2026-11-30", "09:00");
  const dir = tmp(), bot: any = { id: "homura", name: "Homura", publicacion: "juez", vars: {}, cadencia: LI2 }, w = await motorVideo(dir, bot);
  const c = await conConfianza(w, dir, { racha: 3 });
  const archivo = video(dir, "limpia"), sha = await archivoCadencia(dir).hash(archivo);
  await w.r.publicarVideoElegido(bot, { id: "redes", kind: "notify", channel: "linkedin", title: "Redes", message: "Post", redesVideo: { instagram: "Reel", tiktok: "TikTok" } }, { vars: {}, steps: {}, trigger: {}, publicacionRunId: "run-auto", stack: ["principal"], montajeJuzgado: { archivo, sha256: sha, visual: true }, secrets: [] }, { message: "Post limpia", video: archivo, videoTitle: "limpia" }, [{ campo: "video", archivo, tipo: "video" }]).catch(() => undefined);
  const li = w.cupos.estado.espera.find(p => p.red === "linkedin")!;
  a.deepEqual([li.requierePersona, li.aprobadaPor], [false, "auto"], "sale en su cupo sin tu aprobación");
  a.ok(c.estado.auditoria.some(x => x.accion === "auto-publicada" && x.red === "linkedin" && x.racha === 3), "queda auditado con la racha");
  // y el cupo de la cadencia se respeta: no sale antes de su hora
  const enviados: Array<{ id: string; red: RedVideo; t: number }> = [], bots: BotCadencia[] = [{ id: "homura", name: "Homura", cadencia: LI2, conHorario: true }];
  await w.cupos.tick(deps(bots, enviados).d(instanteLocal("2026-11-30", "10:05")));      // el cupo de las 08:30 ya cerró su ventana: no se envía tarde
  a.equal(enviados.length, 0, "fuera de un cupo no sale");
  await w.cupos.tick(deps(bots, enviados).d(instanteLocal("2026-11-30", "20:31")));
  a.equal(enviados.length, 1, "en su cupo sale sola");
});
test("modo automático: sin revisión visual, con observaciones aceptadas o sin automático, la pieza vuelve a esperar al autor y se avisa", async () => {
  RELOJ.t = instanteLocal("2026-11-30", "09:00");
  for (const caso of [{ nombre: "sin-vision", ctx: { visual: false }, motivo: /no hubo revisión visual/ }, { nombre: "aceptada", ctx: { visual: true, revisionPorCanal: true }, motivo: /se aceptó con observaciones/ }, { nombre: "sin-juez", ctx: { sinJuez: true }, motivo: /el juez no aprobó/ }]) {
    const dir = tmp(), bot: any = { id: "homura", name: "Homura", publicacion: "juez", vars: {}, cadencia: LI2 }, avisos: string[] = [], w = await motorVideo(dir, bot, avisos);
    const c = await conConfianza(w, dir, { racha: 3 });
    const archivo = video(dir, caso.nombre), sha = await archivoCadencia(dir).hash(archivo);
    const ctx: any = { vars: {}, steps: {}, trigger: {}, publicacionRunId: `run-${caso.nombre}`, stack: ["principal"], secrets: [], ...(caso.ctx.sinJuez ? {} : { montajeJuzgado: { archivo, sha256: sha, visual: caso.ctx.visual } }), ...(caso.ctx.revisionPorCanal ? { revisionPorCanal: true } : {}) };
    await w.r.publicarVideoElegido(bot, { id: "redes", kind: "notify", channel: "linkedin", title: "Redes", message: "Post", redesVideo: { instagram: "Reel", tiktok: "TikTok" } }, ctx, { message: "Post", video: archivo, videoTitle: caso.nombre }, [{ campo: "video", archivo, tipo: "video" }]).catch(() => undefined);
    const li = w.cupos.estado.espera.find(p => p.red === "linkedin")!;
    a.deepEqual([li.requierePersona, li.aprobadaPor], [true, undefined], `${caso.nombre}: espera tu aprobación`);
    a.ok(avisos.some(m => /está en automático, pero esta pieza espera tu aprobación/.test(m) && caso.motivo.test(m)), `${caso.nombre}: avisa con el motivo (${avisos.join(" | ")})`);
    a.ok(c.estado.auditoria.some(x => x.accion === "auto-retenida"), `${caso.nombre}: queda auditada la retención`);
  }
  // por defecto (sin automático) nada cambia: LinkedIn exige tu aprobación y no se avisa nada de automático
  const dir = tmp(), bot: any = { id: "homura", name: "Homura", publicacion: "juez", vars: {}, cadencia: LI2 }, avisos: string[] = [], w = await motorVideo(dir, bot, avisos);
  await conConfianza(w, dir);
  const archivo = video(dir, "normal"), sha = await archivoCadencia(dir).hash(archivo);
  await w.r.publicarVideoElegido(bot, { id: "redes", kind: "notify", channel: "linkedin", title: "Redes", message: "Post", redesVideo: { instagram: "Reel", tiktok: "TikTok" } }, { vars: {}, steps: {}, trigger: {}, publicacionRunId: "run-n", stack: ["principal"], montajeJuzgado: { archivo, sha256: sha, visual: true }, secrets: [] }, { message: "Post", video: archivo, videoTitle: "normal" }, [{ campo: "video", archivo, tipo: "video" }]).catch(() => undefined);
  a.equal(w.cupos.estado.espera.find(p => p.red === "linkedin")!.requierePersona, true);
  a.ok(!avisos.some(m => /automático/.test(m)));
});
