/**
 * Ronda 3 de arreglos (Homura, 2026-11-28): resumen honesto de «Aceptar y publicar en todos», copiar un bot a una marca que solo tiene cuenta Meta,
 * gasto por marca con la marca que tenía cada corrida. Entrada → salida; el panel real corre con dobles mínimos (vscode-stub).
 * La cadencia (N-B, N-C, descartarDeCupos desde el panel, revisionPorCanal en subflujos) está en test/cadencia.ts.
 */
import { strict as a } from "node:assert";
import { test } from "node:test";
import { PraderaPanel } from "../src/panel";
import { hooks } from "./vscode-stub";
import { resumenPublicarTodos, resultadoTrasAprobar, type ResultadoCanalTodos } from "../src/resumenPublicarTodos";
import { copiarBotAMarca } from "../src/copiarBot";
import { marcaDeCorrida, resumenPorMarca, SIN_MARCA_ID } from "../src/tableroMarcas";
import type { GrupoCuentas } from "../src/gruposCuentas";
import type { Bot, RunRecord, RunStepRecord } from "../src/types";
import type { Publicacion } from "../src/publicaciones";

// ---------------------------------------------------------------- 1. «Aceptar y publicar en todos»: qué salió de verdad
const r = (red: ResultadoCanalTodos["red"], estado: ResultadoCanalTodos["estado"], motivo?: string): ResultadoCanalTodos => ({ red, estado, ...(motivo ? { motivo } : {}) });

test("resumen: «Enviado» solo si TODOS los canales salieron", () => {
  const t = resumenPublicarTodos([r("instagram", "publicado"), r("linkedin", "publicado")]);
  a.deepEqual([t.mensaje, t.nivel, t.todosSalieron], ["Enviado a Instagram, LinkedIn.", undefined, true]);
});

test("resumen: con un fallo y un omitido informa por canal, con motivo, y no dice «Enviado»", () => {
  const t = resumenPublicarTodos([r("instagram", "publicado"), r("tiktok", "fallido", "Falta la conexión de TikTok."), r("youtube", "omitido", "La marca no tiene cuenta de YouTube.")]);
  a.equal(t.nivel, "warn"); a.equal(t.todosSalieron, false);
  a.equal(t.mensaje, "Publicado en Instagram. Falló: TikTok (Falta la conexión de TikTok). Omitido: YouTube (La marca no tiene cuenta de YouTube).");
  a.doesNotMatch(t.mensaje, /Enviado/);
});

test("resumen: si nada salió lo dice, y sin canales no inventa un «Enviado»", () => {
  const t = resumenPublicarTodos([r("instagram", "fallido", "sin red")]);
  a.equal(t.mensaje, "No se publicó en ningún canal. Falló: Instagram (sin red)."); a.equal(t.nivel, "warn");
  const v = resumenPublicarTodos([]); a.equal(v.todosSalieron, false); a.doesNotMatch(v.mensaje, /Enviado/);
});

const reg = (estado: Publicacion["estado"], extra: Partial<Publicacion> = {}): Publicacion => ({ id: "p" + Math.random(), botId: "b", estado, red: "Instagram", at: "2026-11-28T10:00:00.000Z", medios: [], ...extra }) as unknown as Publicacion;

test("tras aprobar se lee el registro de la red: publicada = salió; en revisión = omitida; incierto = falló", () => {
  a.deepEqual(resultadoTrasAprobar([reg("publicada")], "instagram"), { red: "instagram", estado: "publicado" });
  const aun = resultadoTrasAprobar([reg("pendiente", { destinos: [{ id: "instagram" }] as never })], "instagram");
  a.equal(aun.estado, "omitido"); a.match(aun.motivo!, /revisión/);
  const inc = resultadoTrasAprobar([reg("error")], "instagram");
  a.equal(inc.estado, "fallido"); a.match(inc.motivo!, /incierto/);
  a.equal(resultadoTrasAprobar([], "instagram").estado, "omitido", "sin registro no se da por enviado");
});

/** El panel real con un motor de mentira: cada red responde lo que diga `salida`. */
function panelTodos(registros: Publicacion[], salida: Record<string, "ok" | string>, tras?: (id: string) => void) {
  const avisos: any[] = [], llamadas: string[] = [], p: any = Object.create(PraderaPanel.prototype);
  const runner: any = {
    publicacionesReady: Promise.resolve(), publicaciones: { lista: () => registros },
    publicarEnRed: async (id: string, red: string) => { llamadas.push("directo:" + red); if (salida[red] !== "ok") throw new Error(salida[red]); return `Publicada en ${red}.`; },
  };
  Object.assign(p, { s: { runner, store: { bot: () => ({ id: "b", name: "Homura" }) }, goals: undefined, ctx: {} }, panel: { webview: { postMessage: (m: unknown) => { avisos.push(m); return Promise.resolve(true); } } } });
  p.decidirPublicacion = async (id: string, _si: boolean, red: string) => { llamadas.push("aprobar:" + red); tras?.(id); };
  const toast = () => avisos.filter(m => m.type === "toast").map(m => ({ msg: m.text ?? m.msg ?? m.message, kind: m.kind ?? m.level }));
  return { p, llamadas, avisos, toast };
}
const piezaB = (id: string, red: string): Publicacion => reg("pendiente", { id, runId: "run-1", red, medios: [{ campo: "video", archivo: "v.mp4", tipo: "video", hash: "H" }] as never });

test("panel: «Publicar en todos» con un canal que falla y otro omitido avisa por canal y NO dice «Enviado»", async () => {
  hooks.answer = () => "Publicar en todos";
  const regs = [piezaB("i1", "Instagram"), piezaB("t1", "TikTok")];
  const w = panelTodos(regs, { instagram: "ok", tiktok: "Falta la conexión de TikTok." });
  await w.p.publicarEnTodos([{ id: "i1", red: "instagram", via: "directo" }, { id: "t1", red: "tiktok", via: "directo" }], [{ red: "youtube", motivo: "Esta marca no tiene cuenta de YouTube." }]);
  a.deepEqual(w.llamadas, ["directo:instagram", "directo:tiktok"], "un canal que falla no frena a los demás");
  const msg = w.avisos.find(m => m.type === "toast");
  const txt = JSON.stringify(msg);
  a.match(txt, /Publicado en Instagram/); a.match(txt, /Falló: TikTok \(Falta la conexión de TikTok\)/); a.match(txt, /Omitido: YouTube/);
  a.doesNotMatch(txt, /Enviado/); a.match(txt, /warn/);
  hooks.answer = undefined;
});

test("panel: si todos salieron dice «Enviado a …»; si aprobar no dejó la red publicada, NO se da por enviado", async () => {
  hooks.answer = () => "Publicar en todos";
  const ok = panelTodos([piezaB("i1", "Instagram"), piezaB("l1", "LinkedIn")], { instagram: "ok", linkedin: "ok" });
  await ok.p.publicarEnTodos([{ id: "i1", red: "instagram", via: "directo" }, { id: "l1", red: "linkedin", via: "directo" }]);
  a.match(JSON.stringify(ok.avisos.find(m => m.type === "toast")), /Enviado a Instagram, LinkedIn\./);
  // aprobar retoma al bot, que no dejó publicada la red (el registro sigue «pendiente»): no es «Enviado»
  const sinSalir = panelTodos([piezaB("i2", "Instagram")], {});
  await sinSalir.p.publicarEnTodos([{ id: "i2", red: "instagram", via: "aprobar" }]);
  const txt = JSON.stringify(sinSalir.avisos.find(m => m.type === "toast"));
  a.deepEqual(sinSalir.llamadas, ["aprobar:instagram"]); a.match(txt, /Omitido: Instagram/); a.doesNotMatch(txt, /Enviado/);
  // y si el registro quedó publicado tras aprobar, sí
  const regs = [piezaB("i3", "Instagram")];
  const salio = panelTodos(regs, {}, () => { regs[0].estado = "publicada"; });
  await salio.p.publicarEnTodos([{ id: "i3", red: "instagram", via: "aprobar" }]);
  a.match(JSON.stringify(salio.avisos.find(m => m.type === "toast")), /Enviado a Instagram\./);
  hooks.answer = undefined;
});

// ---------------------------------------------------------------- 3. copiar un bot a una marca que solo tiene cuenta Meta
const grupos: GrupoCuentas[] = [
  { id: "a", nombre: "Marca A", cuentas: { instagram: "ig-a", youtube: "yt-a", linkedin: "li-a" } },
  { id: "solometa", nombre: "Solo Meta", cuentas: { meta: "fb-m" } },
  { id: "solo-ig", nombre: "Solo IG", cuentas: { instagram: "ig-x" } },
  { id: "vacia", nombre: "Vacía", cuentas: {} },
];
const original = (): Bot => ({ schema: "pradera.bot/1", id: "orig", name: "Lia", kind: "samoyedo", model: { file: "s.glb", anims: [] }, template: { id: "t", version: 1 }, vars: {}, grupoCuentas: "a" } as unknown as Bot);

test("copiar a una marca con solo cuenta Meta: Instagram y Facebook salen por Meta (siguen encendidos); YouTube se apaga", () => {
  const { bot, apagadas } = copiarBotAMarca(original(), "solometa", grupos, "n1", ["instagram", "facebook", "youtube"]);
  a.deepEqual(apagadas.map(x => x.red), ["youtube"]);
  a.equal(bot.destinos?.instagram, undefined, "Instagram no se apaga");
  a.equal(bot.destinos?.facebook, undefined, "Facebook tampoco");
  a.equal(bot.destinos?.youtube, false);
});

test("copiar: Instagram directo sigue valiendo; una marca sin cuentas apaga las dos; mismas cuentas que el envío (cuentasDeMarcaEnRed)", () => {
  a.deepEqual(copiarBotAMarca(original(), "solo-ig", grupos, "n2", ["instagram", "facebook"]).apagadas.map(x => x.red), ["facebook"], "Facebook solo sale por Meta");
  a.deepEqual(copiarBotAMarca(original(), "vacia", grupos, "n3", ["instagram", "facebook"]).apagadas.map(x => x.red), ["instagram", "facebook"]);
});

// ---------------------------------------------------------------- 4. gasto por marca: la marca que tenía la corrida
const bot = (id: string, grupoCuentas?: string): Bot => ({ id, name: id, ...(grupoCuentas ? { grupoCuentas } : {}) } as unknown as Bot);
const paso = (costUsd: number): RunStepRecord => ({ id: "s", title: "s", kind: "ai", status: "ok", ms: 1, llm: { connection: "c", model: "m", ms: 1, costUsd, tokens: { input: 1, output: 1 } } }) as unknown as RunStepRecord;
const corrida = (botId: string, n: number, costUsd: number, marcaId?: string): RunRecord =>
  ({ id: `${botId}-${n}`, botId, template: "t", templateName: "T", version: 1, trigger: "manual", at: new Date(Date.UTC(2026, 10, 28, 10, n)).toISOString(), ms: 1, ok: true, steps: [paso(costUsd)], ...(marcaId !== undefined ? { marcaId } : {}) }) as RunRecord;
const marcas = [{ id: "m1", nombre: "Uno", cuentas: {} }, { id: "m2", nombre: "Dos", cuentas: {} }] as GrupoCuentas[];

test("gasto por marca: el bot se movió de Uno a Dos; su corrida vieja cuenta en Uno, la nueva en Dos, y la sin dato en la actual", () => {
  const runs = { lia: [corrida("lia", 1, 1, "m1"), corrida("lia", 2, 2, "m2"), corrida("lia", 3, 4)] };      // la 3 es anterior al dato: va a la marca actual (Dos)
  const t = resumenPorMarca([bot("lia", "m2")], marcas, runs, {}, []);
  const f = (id: string) => t.filas.find(x => x.marcaId === id)!;
  a.deepEqual([f("m1").gasto, f("m1").corridas], [1, 1], "la corrida vieja se queda en la marca que tenía");
  a.deepEqual([f("m2").gasto, f("m2").corridas], [6, 2], "la nueva y la sin dato, en la actual");
  a.deepEqual(f("m1").bots.map(b => b.id), ["lia"]);
  a.equal(t.total.gasto, 7, "el total no cambia: nada se cuenta dos veces ni se pierde");
  a.equal(t.total.bots, 1, "un bot movido es UN bot");
});

test("gasto por marca: marca guardada «» = sin marca al correr; marca que ya no existe cae en «Sin marca»; el gasto del chat sigue a la marca actual", () => {
  a.equal(marcaDeCorrida({ marcaId: "" }, "m2", new Map([["m2", "Dos"]])), SIN_MARCA_ID);
  a.equal(marcaDeCorrida({ marcaId: "borrada" }, "m2", new Map([["m2", "Dos"]])), SIN_MARCA_ID);
  a.equal(marcaDeCorrida({}, "m2", new Map([["m2", "Dos"]])), "m2", "sin dato: la actual");
  const t = resumenPorMarca([bot("lia", "m2")], marcas, { lia: [corrida("lia", 1, 1, "")] }, { lia: { llamadas: 1, sinCosto: 0, ms: 0, costUsd: 0.5 } }, []);
  a.equal(t.filas.find(x => x.marcaId === SIN_MARCA_ID)!.gasto, 1);
  a.equal(t.filas.find(x => x.marcaId === "m2")!.gasto, 0.5);
});

test("gasto por marca: la publicación cuenta en la marca para la que se preparó; sin dato, en la actual del bot", () => {
  const pub = (marcaId?: string) => ({ id: Math.random() + "", botId: "lia", estado: "publicada", ...(marcaId ? { marcaId } : {}) }) as never;
  const t = resumenPorMarca([bot("lia", "m2")], marcas, {}, {}, [pub("m1"), pub(), pub("borrada")]);
  a.equal(t.filas.find(x => x.marcaId === "m1")!.publicacionesPorEstado.publicada, 1);
  a.equal(t.filas.find(x => x.marcaId === "m2")!.publicacionesPorEstado.publicada, 2);
});
