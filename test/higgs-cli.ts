/**
 * HIGGSFIELD POR TERMINAL (2026-11-30): adaptador `higgsCli` con ejecutor de procesos y red DOBLES (sin binario real, sin sesión, sin gastar un crédito).
 * Cubre: disponibilidad, costo, armado de argumentos (comillas, saltos de línea, &), generación y descarga, topes por corrida y por día, y el test de plata:
 * N ramas en paralelo y un subflujo en bucle NO superan el tope (el contador es uno por corrida y se reserva de forma síncrona).
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { HiggsCliError, MSG_INSTALAR, armarArgs, crearHiggsCli, gastoNuevo, perfilGen, precioPrevio, resolverBinario, sinSecretos, type Control, type DepsCli, type EntornoBin, type ResProc } from "../src/runner/higgsCli";
import { GastoDiario } from "../src/runner/higgsfieldDia";
import { pasoHiggsCli, type DepsPasoCli } from "../src/runner/higgsCliPaso";
import { FlowRunner } from "../src/runner/engine";
import { EventEmitter, config } from "./vscode-stub";
import type { Bot, FlowTemplate, RunRecord } from "../src/types";
import type { HiggsFetch } from "../src/runner/higgsfield";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "higgs-cli-"));
const ENV: EntornoBin = { plataforma: "win32", path: "C:\\npm;C:\\otra", existe: f => ["C:\\npm\\higgsfield.cmd", "C:\\npm\\node_modules\\@higgsfield\\cli\\vendor\\hf.exe"].includes(f), leer: () => undefined };
const COSTOS: Record<string, number> = { z_image: 0.15, seedance_2_0_mini: 2.5, nano_banana_pro: 2, kling3_0_turbo: 10, caro: 9, otro_modelo: 2 };

interface Escenario { saldo?: number; cuenta?: Partial<ResProc>; espacio?: Partial<ResProc>; costos?: Record<string, number>; create?: (args: string[], n: number) => Partial<ResProc> | Promise<Partial<ResProc>>; retardo?: number }
/** Ejecutor doble: responde como la herramienta real (formas medidas en CLI 1.2.2) y guarda cada llamada. */
function doble(e: Escenario = {}) {
  const llamadas: string[][] = []; let creados = 0, saldo = e.saldo ?? 1000;
  const ejecutar = async (_exe: string, args: string[]): Promise<ResProc> => {
    llamadas.push(args);
    if (e.retardo) await new Promise(r => setTimeout(r, e.retardo));
    const ok = (o: unknown): ResProc => ({ codigo: 0, salida: JSON.stringify(o, null, 2), error: "" });
    if (args[0] === "account") return e.cuenta ? { codigo: 0, salida: "", error: "", ...e.cuenta } : ok({ credits: saldo, email: "alguien@correo.cl", subscription_plan_type: "plus" });
    if (args[0] === "workspace") return e.espacio ? { codigo: 0, salida: "", error: "", ...e.espacio } : ok({ id: "w1", is_selected: true, plan_type: "plus", credits: saldo });
    if (args[1] === "cost") return ok({ credits: (e.costos ?? COSTOS)[args[2]] ?? 1 });
    if (args[1] === "create") {
      creados++; saldo -= (e.costos ?? COSTOS)[args[2]] ?? 1;
      const r = e.create ? await e.create(args, creados) : undefined;
      if (r) return { codigo: 0, salida: "", error: "", ...r };
      return ok([{ id: `job-${creados}`, job_type: args[2], status: "completed", result_url: `https://cdn.ejemplo.com/${creados}.${args[2].includes("seedance") || args[2].includes("kling") ? "mp4" : "png"}`, params: {} }]);
    }
    return { codigo: 4, salida: "", error: "Error: Unknown params: x" };
  };
  return { ejecutar, llamadas, creados: () => creados };
}
function entorno(e: Escenario = {}, extra: Partial<DepsCli> = {}) {
  const d = doble(e), escritos: Record<string, Uint8Array> = {}, logs: string[] = []; let relojes = 0;
  const fetchOk: HiggsFetch = async () => ({ status: 200, text: async () => "", arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer, headers: { get: () => null } });
  const deps: DepsCli = { ejecutar: d.ejecutar, entorno: ENV, fetch: fetchOk, escribir: async (r, b) => { escritos[r] = b; }, log: t => logs.push(t), ahora: () => (relojes += 59_000), dormir: async () => undefined, ...extra };
  return { cli: crearHiggsCli(deps), d, escritos, logs, deps };
}
const control = (porCorrida = 8, porDia = 30, dia?: Control["dia"]): Control => ({ gasto: gastoNuevo(), topes: { porCorrida, porDia }, ...(dia ? { dia } : {}) });
const sinCreate = (d: ReturnType<typeof doble>) => d.llamadas.filter(a => a[1] === "create").length;

test("resolverBinario: Windows va al ejecutable nativo del paquete (nunca el .cmd), o a node + su script; no busca «hf»", () => {
  assert.deepEqual(resolverBinario(ENV), { exe: "C:\\npm\\node_modules\\@higgsfield\\cli\\vendor\\hf.exe", prefijo: [] });
  const shim = '"%_prog%"  "%dp0%\\node_modules\\@higgsfield\\cli\\bin\\higgsfield.js" %*';
  const sinNativo: EntornoBin = { plataforma: "win32", path: "C:\\npm;C:\\node", existe: f => ["C:\\npm\\higgsfield.cmd", "C:\\npm\\node_modules\\@higgsfield\\cli\\bin\\higgsfield.js", "C:\\node\\node.exe"].includes(f), leer: () => shim };
  assert.deepEqual(resolverBinario(sinNativo), { exe: "C:\\node\\node.exe", prefijo: ["C:\\npm\\node_modules\\@higgsfield\\cli\\bin\\higgsfield.js"] });
  assert.equal(resolverBinario({ ...ENV, existe: f => f === "C:\\otra\\hf.cmd" }), undefined, "«hf» choca con la CLI de Hugging Face: no se usa");
  assert.deepEqual(resolverBinario({ plataforma: "linux", path: "/usr/bin:/opt/x", existe: f => f === "/opt/x/higgsfield", leer: () => undefined }), { exe: "/opt/x/higgsfield", prefijo: [] });
  assert.equal(resolverBinario({ ...ENV, path: "" }), undefined);
});

test("disponible: sin binario, sin sesión y sin espacio de trabajo dicen qué hacer; con todo sale saldo y plan SIN el correo", async () => {
  const sin = entorno({}, { entorno: { ...ENV, existe: () => false } }); const a = await sin.cli.disponible();
  assert.equal(a.ok, false); assert.equal(a.motivo, MSG_INSTALAR); assert.match(a.motivo!, /instala @higgsfield\/cli e inicia sesión con `higgsfield auth login`/);
  const caida = await entorno({ cuenta: { codigo: 1, error: "Error: not logged in. Run higgsfield auth login" } }).cli.disponible();
  assert.equal(caida.ok, false); assert.match(caida.motivo!, /higgsfield auth login/);
  const ws = await entorno({ espacio: { codigo: 1, error: "no workspace selected" } }).cli.disponible();
  assert.equal(ws.ok, false); assert.match(ws.motivo!, /workspace set/);
  const ws2 = await entorno({ espacio: { salida: JSON.stringify({ is_selected: false }) } }).cli.disponible(); assert.equal(ws2.ok, false);
  const ok = await entorno({ saldo: 1007.35 }).cli.disponible();
  assert.deepEqual(ok, { ok: true, saldo: 1007.35, plan: "plus" }); assert.equal(JSON.stringify(ok).includes("@"), false);
});

test("saldo y costo: arman el comando como arreglo y leen {credits}", async () => {
  const { cli, d } = entorno({ saldo: 12.5 });
  assert.equal(await cli.saldo(), 12.5);
  assert.equal(await cli.costo("video", "seedance_2_0_mini", { prompt: "x", aspect_ratio: "9:16", resolution: "480p", duration: 5 }), 2.5);
  assert.deepEqual(d.llamadas.at(-1), ["generate", "cost", "seedance_2_0_mini", "--prompt", "x", "--aspect_ratio", "9:16", "--resolution", "480p", "--duration", "5", "--json"]);
  await assert.rejects(cli.costo("imagen", "z_image; rm -rf /", {}), (e: unknown) => e instanceof HiggsCliError && e.codigo === "parametros");
});

test("armarArgs: un prompt con comillas, saltos de línea y & llega ENTERO como un solo argumento (arreglo, sin shell)", () => {
  const prompt = 'Una "frase" con comillas\ny salto de línea & más | $(whoami) `x` %PATH% ^ ; --no-es-bandera';
  const a = armarArgs(["generate", "create", "z_image"], { prompt, aspect_ratio: "9:16", generate_audio: false, omitido: undefined }, "id-123", ["--wait", "--json"]);
  assert.deepEqual(a, ["generate", "create", "z_image", "--prompt", prompt, "--aspect_ratio", "9:16", "--generate_audio", "false", "--start-image", "id-123", "--wait", "--json"]);
  assert.equal(a.filter(x => x === prompt).length, 1);
  assert.throws(() => armarArgs([], { "no valido --x": "1" }), (e: unknown) => e instanceof HiggsCliError && e.codigo === "parametros");
  assert.throws(() => armarArgs([], { "--prompt": "1" }), HiggsCliError);
});

test("generar imagen y clip: espera, baja el archivo a la carpeta, devuelve {archivo, creditos, segundos, modelo, id} y deja la línea del gasto sin correo ni token", async () => {
  const carpeta = tmp(), c = control(), { cli, d, escritos, logs } = entorno({ saldo: 1000 }, { control: c });
  const im = await cli.generar("imagen", "z_image", { prompt: "a fox", aspect_ratio: "9:16" }, { carpeta, nombre: "g1" });
  assert.deepEqual(Object.keys(im).sort(), ["archivo", "creditos", "id", "modelo", "segundos"]);
  assert.equal(im.archivo, path.join(carpeta, "g1.png")); assert.equal(im.creditos, 0.15); assert.equal(im.modelo, "z_image"); assert.equal(im.id, "job-1");
  assert.deepEqual([...escritos[im.archivo]], [1, 2, 3]);
  const vi = await cli.generar("video", "seedance_2_0_mini", { prompt: "move", aspect_ratio: "9:16", resolution: "480p", duration: 5 }, { carpeta, nombre: "g1-clip", imagenInicio: im.id });
  assert.equal(vi.archivo, path.join(carpeta, "g1-clip.mp4")); assert.equal(vi.creditos, 2.5); assert.equal(vi.segundos, 59);
  const crear = d.llamadas.find(a => a[1] === "create" && a[2] === "seedance_2_0_mini")!;
  assert.ok(crear.includes("--wait") && crear.includes("--json") && crear[crear.indexOf("--start-image") + 1] === "job-1");
  assert.equal(logs.at(-1), "video seedance_2_0_mini 2.5 créditos · 59 s · saldo 997.35");
  assert.equal(logs.join("\n").includes("@"), false);
  assert.equal(c.gasto.creditos, 2.65); assert.equal(c.gasto.gastos.length, 2); assert.deepEqual(c.gasto.gastos.map(g => [g.tipo, g.modelo, g.creditos]), [["imagen", "z_image", 0.15], ["video", "seedance_2_0_mini", 2.5]]);
});

test("voz y música: mismo contrato (preparado), extensión .mp3", async () => {
  const { cli } = entorno({ costos: { text2speech_v2: 0.45, sonilo_music: 1.88 } }, { control: control() }), carpeta = tmp();
  const v = await cli.generar("voz", "text2speech_v2", { text: "hola", variant: "elevenlabs" }, { carpeta, nombre: "voz" }); assert.equal(v.archivo, path.join(carpeta, "voz.mp3")); assert.equal(v.creditos, 0.45);
  const m = await cli.generar("musica", "sonilo_music", { prompt: "calma", duration: 30 }, { carpeta, nombre: "mus" }); assert.equal(m.archivo, path.join(carpeta, "mus.mp3"));
});

test("perfiles y precio previo: baratos por defecto, «publicar» = nano_banana_pro 2k y kling3_0_turbo 1080p", () => {
  assert.deepEqual(perfilGen("imagen", ""), { modelo: "z_image", params: { aspect_ratio: "9:16" } });
  assert.deepEqual(perfilGen("video", undefined), { modelo: "seedance_2_0_mini", params: { aspect_ratio: "9:16", resolution: "480p", duration: 5 } });
  assert.deepEqual(perfilGen("imagen", "publicar"), { modelo: "nano_banana_pro", params: { aspect_ratio: "9:16", resolution: "2k" } });
  assert.deepEqual(perfilGen("video", "Publicar"), { modelo: "kling3_0_turbo", params: { aspect_ratio: "9:16", resolution: "1080p", duration: 5 } });
  assert.equal(precioPrevio("video", "seedance_2_0_mini", { duration: 10 }), 5); assert.equal(precioPrevio("video", "modelo_nuevo"), 10, "lo desconocido reserva alto");
});

test("tope por corrida: si pasa, NO se genera (no se llama a create), se anota «se omitió el clip: costaba X y quedaban Y» y la corrida sigue", async () => {
  const c = control(8), { cli, d } = entorno({}, { control: c }), carpeta = tmp();
  await cli.generar("video", "kling3_0_turbo", { prompt: "a", duration: 5 }, { carpeta, nombre: "a" }).then(() => assert.fail("10 créditos pasan el tope de 8"), (e: unknown) => {
    assert.ok(e instanceof HiggsCliError && e.codigo === "tope"); assert.match(e.message, /^se omitió el clip: costaba 10 créditos y quedaban 8 del tope por corrida \(8/);
  });
  assert.equal(sinCreate(d), 0); assert.equal(c.gasto.creditos, 0); assert.equal(c.gasto.omitidos.length, 1);
  // sigue sin ese material y lo barato sí pasa
  const im = await cli.generar("imagen", "z_image", { prompt: "a" }, { carpeta, nombre: "b" }); assert.equal(im.creditos, 0.15); assert.equal(c.gasto.creditos, 0.15);
});

test("TEST DE PLATA: 6 ramas en paralelo (2,5 créditos cada una) con tope de 8 no gastan más de 7,5; las demás se omiten SIN llamar a create", async () => {
  const c = control(8), { cli, d } = entorno({ retardo: 5 }, { control: c }), carpeta = tmp();
  const r = await Promise.allSettled(Array.from({ length: 6 }, (_, i) => cli.generar("video", "seedance_2_0_mini", { prompt: `rama ${i}`, aspect_ratio: "9:16", resolution: "480p", duration: 5 }, { carpeta, nombre: `r${i}` })));
  assert.equal(r.filter(x => x.status === "fulfilled").length, 3); assert.equal(r.filter(x => x.status === "rejected").length, 3);
  assert.ok(c.gasto.creditos <= 8 + 1e-9 && c.gasto.creditos === 7.5, `gastado ${c.gasto.creditos}`);
  assert.equal(sinCreate(d), 3, "las omitidas nunca llegaron a pedir el trabajo");
  assert.equal(c.gasto.gastos.reduce((s, g) => s + g.creditos, 0), 7.5);
});

test("TEST DE PLATA: un subflujo en bucle que recibe el MISMO contador por referencia no supera el tope, aunque cada vuelta arme su propio contexto", async () => {
  const c = control(8), { cli, d } = entorno({}, { control: c }), carpeta = tmp();
  const subflujo = async (n: number) => { const hijo = { ...{ higgs: { cli: c.gasto } } }; assert.strictEqual(hijo.higgs.cli, c.gasto); return cli.generar("video", "seedance_2_0_mini", { prompt: `v${n}`, aspect_ratio: "9:16", resolution: "480p", duration: 5 }, { carpeta, nombre: `s${n}` }).then(() => 1, () => 0); };
  let hechos = 0; for (let i = 0; i < 12; i++) hechos += await subflujo(i);
  assert.equal(hechos, 3); assert.equal(c.gasto.creditos, 7.5); assert.equal(sinCreate(d), 3); assert.equal(c.gasto.omitidos.length, 9);
});

test("tope por día: persistente entre instancias (como higgsfieldDia), reserva síncrona y mensaje claro", async () => {
  const dir = tmp(), dia = (g: GastoDiario): Control["dia"] => ({ reservar: n => g.reservar("cli", n, 30), ajustar: x => g.ajustar("cli", x, 30), devolver: n => g.devolver("cli", n) });
  const g1 = new GastoDiario(dir, () => "2026-11-30", path.join(dir, "higgsfield-creditos.json"), true); assert.equal(g1.reservar("cli", 28, 30), undefined);
  const c = control(100, 30, dia(new GastoDiario(dir, () => "2026-11-30", path.join(dir, "higgsfield-creditos.json"), true))), { cli, d } = entorno({}, { control: c });
  await assert.rejects(cli.generar("video", "seedance_2_0_mini", { prompt: "x", duration: 5 }, { carpeta: dir, nombre: "x" }), (e: unknown) => e instanceof HiggsCliError && e.codigo === "tope" && /^se omitió el clip: costaba 2,5 créditos y hoy ya se gastaron 28 de 30 del tope diario/.test(e.message));
  assert.equal(sinCreate(d), 0);
  const im = await cli.generar("imagen", "z_image", { prompt: "x" }, { carpeta: dir, nombre: "y" }); assert.equal(im.creditos, 0.15);
  assert.equal(new GastoDiario(dir, () => "2026-11-30", path.join(dir, "higgsfield-creditos.json"), true).gastadoHoy("cli"), 28.15);
  assert.equal(new GastoDiario(dir, () => "2026-12-01", path.join(dir, "higgsfield-creditos.json"), true).gastadoHoy("cli"), 0, "mañana el contador parte de cero");
});

test("el precio real ajusta la reserva: lo desconocido reserva alto y baja al costo real; si el real no cabe se libera todo y se omite", async () => {
  const c = control(8), { cli, d } = entorno({}, { control: c }), carpeta = tmp();
  const a = await cli.generar("imagen", "otro_modelo", { prompt: "x" }, { carpeta, nombre: "a" }); assert.equal(a.creditos, 2); assert.equal(c.gasto.creditos, 2, "la reserva de 2 (precio previo de una imagen) coincide con el real");
  const v = await cli.generar("video", "otro_modelo", { prompt: "x" }, { carpeta, nombre: "b" }); assert.equal(v.creditos, 2); assert.equal(c.gasto.creditos, 4, "reservó 10 y bajó a 2");
  const e = await cli.generar("imagen", "caro", { prompt: "x" }, { carpeta, nombre: "c" }).catch((x: unknown) => x as HiggsCliError);   // previo 2, real 9: 4 + 9 > 8
  assert.ok(e instanceof HiggsCliError && e.codigo === "tope"); assert.match(e.message, /costaba 9 créditos/);
  assert.equal(c.gasto.creditos, 4, "se liberó lo reservado de esa generación"); assert.equal(sinCreate(d), 2);
});

test("falla SIN cobro (parámetros inválidos) devuelve la reserva; falla ambigua (se cortó por tiempo) la conserva", async () => {
  const c = control(8), carpeta = tmp();
  const mal = entorno({ create: () => ({ codigo: 4, error: "Error: Unknown params: bogus" }) }, { control: c });
  await assert.rejects(mal.cli.generar("imagen", "z_image", { prompt: "x" }, { carpeta, nombre: "a" }), (e: unknown) => e instanceof HiggsCliError && e.codigo === "parametros");
  assert.equal(c.gasto.creditos, 0); assert.equal(c.gasto.trabajos, 0);
  const lento = entorno({ create: () => ({ codigo: null, agotado: true }) }, { control: c });
  await assert.rejects(lento.cli.generar("imagen", "z_image", { prompt: "x" }, { carpeta, nombre: "b" }), (e: unknown) => e instanceof HiggsCliError && e.codigo === "tiempo");
  assert.equal(c.gasto.creditos, 0.15, "puede haberse cobrado: no se devuelve");
  const sesion = entorno({ create: () => ({ codigo: 1, error: "not logged in" }) }, { control: control() });
  await assert.rejects(sesion.cli.generar("imagen", "z_image", { prompt: "x" }, { carpeta, nombre: "c" }), (e: unknown) => e instanceof HiggsCliError && e.codigo === "sin_sesion");
});

test("sin binario o con el costo caído no se cobra nada y la reserva se devuelve", async () => {
  const c = control(8), { cli } = entorno({}, { control: c, entorno: { ...ENV, existe: () => false } });
  await assert.rejects(cli.generar("imagen", "z_image", { prompt: "x" }, { carpeta: tmp(), nombre: "a" }), (e: unknown) => e instanceof HiggsCliError && e.codigo === "sin_binario" && /higgsfield auth login/.test(e.message));
  assert.equal(c.gasto.creditos, 0);
});

test("descarga: reintenta solo la descarga; si no baja, avisa que ya está cobrado y deja el id", async () => {
  let n = 0; const c = control(8), carpeta = tmp();
  const flojo: HiggsFetch = async () => { n++; if (n < 3) throw new Error("socket"); return { status: 200, text: async () => "", arrayBuffer: async () => new Uint8Array([9]).buffer, headers: { get: () => null } }; };
  const a = entorno({}, { control: c, fetch: flojo }); const r = await a.cli.generar("imagen", "z_image", { prompt: "x" }, { carpeta, nombre: "a" });
  assert.equal(n, 3); assert.equal(a.d.creados(), 1, "la generación no se repite"); assert.deepEqual([...a.escritos[r.archivo]], [9]);
  const muerto: HiggsFetch = async () => { throw new Error("sin red"); }, b = entorno({}, { control: c, fetch: muerto });
  const e = await b.cli.generar("imagen", "z_image", { prompt: "x" }, { carpeta, nombre: "b" }).catch((x: unknown) => x as HiggsCliError);
  assert.ok(e instanceof HiggsCliError && e.codigo === "descarga" && e.id === "job-1" && /ya está cobrado/.test(e.message)); assert.equal(c.gasto.creditos, 0.3);
});

test("contenido rechazado o trabajo fallido: error claro, sin correo, y el trabajo creado queda como gasto", async () => {
  const c = control(8), carpeta = tmp();
  const f = entorno({ create: () => ({ salida: JSON.stringify([{ id: "j9", status: "nsfw", result_url: null }]) }) }, { control: c });
  const e = await f.cli.generar("imagen", "z_image", { prompt: "x" }, { carpeta, nombre: "a" }).catch((x: unknown) => x as HiggsCliError);
  assert.ok(e instanceof HiggsCliError && e.codigo === "contenido" && e.id === "j9"); assert.equal(c.gasto.creditos, 0.15);
  assert.equal(sinSecretos("Error de yo@correo.cl con Bearer abc.def y https://cdn.x.com/user_123/a.png"), "Error de <correo> con Bearer <token> y <url>");
  const g = entorno({ create: () => ({ codigo: 1, error: "failed for yo@correo.cl" }) }, { control: control() });
  const e2 = await g.cli.generar("imagen", "z_image", { prompt: "x" }, { carpeta, nombre: "b" }).catch((x: unknown) => x as HiggsCliError); assert.equal(e2.message.includes("@"), false);
});

test("GastoDiario en créditos: ajustar sube o baja sin contar otro trabajo y no pasa del tope", () => {
  const dir = tmp(), g = new GastoDiario(dir, () => "2026-11-30", path.join(dir, "c.json"), true);
  assert.equal(g.reservar("cli", 10, 12), undefined); assert.equal(g.ajustar("cli", -7.5, 12), undefined); assert.equal(g.gastadoHoy("cli"), 2.5);
  assert.match(g.ajustar("cli", 10, 12)!, /créditos más de lo reservado/); assert.equal(g.gastadoHoy("cli"), 2.5, "no cambió");
  assert.equal(g.ajustar("cli", 9, 12), undefined); assert.equal(g.gastadoHoy("cli"), 11.5);
  const usd = new GastoDiario(dir, () => "2026-11-30", path.join(dir, "u.json")); assert.match(usd.reservar("a", 9, 5)!, /^Tope diario de Higgsfield alcanzado \(US\$ 0\.00/, "el contador en USD no cambió");
});

// ---------- paso de plantilla «Imagen generada» / «Clip generado»
function depsPaso(e: Escenario = {}, extra: Partial<DepsPasoCli> = {}, existentes: string[] = [], tope = 8) {
  const x = entorno(e, { control: control(tope) }), dp: DepsPasoCli = { cli: x.cli, resolverRuta: p => p.replace("~", "/home/u"), existeArchivo: f => existentes.includes(f), log: t => x.logs.push(t), gastoCorrida: () => x.deps.control!.gasto.creditos, ...extra };
  return { ...x, dp };
}
test("paso imagen-ia: modelo barato por defecto, guarda en la ruta pedida y marca el resultado como contenido de IA", async () => {
  const { dp, d } = depsPaso(), r = await pasoHiggsCli({ op: "imagen-ia", prompt: "a fox", path: "~/img/zorro.png" }, dp);
  assert.deepEqual({ ok: r.ok, generado: r.generado, archivo: r.archivo.replace(/\\/g, "/"), motivo: r.motivo, ia: r.ia, modelo: r.modelo, creditos: r.creditos, gastoCorrida: r.gastoCorrida }, { ok: true, generado: true, archivo: "/home/u/img/zorro.png", motivo: "", ia: true, modelo: "z_image", creditos: 0.15, gastoCorrida: 0.15 });
  const crear = d.llamadas.find(a => a[1] === "create")!; assert.deepEqual(crear.slice(0, 7), ["generate", "create", "z_image", "--prompt", "a fox", "--aspect_ratio", "9:16"]);
});
test("paso clip-ia: parte de una imagen (id de trabajo o archivo local), calidad publicar usa los modelos de pieza final, duración y relación se respetan", async () => {
  const a = depsPaso({}, {}, ["/home/u/img/x.png"], 20);
  const r = await pasoHiggsCli({ op: "clip-ia", prompt: "move", imagen: "~/img/x.png", path: "~/v/c.mp4", calidad: "publicar", duracion: "5" }, a.dp);
  assert.equal(r.generado, true); assert.equal(r.modelo, "kling3_0_turbo"); const crear = a.d.llamadas.find(x => x[1] === "create")!; assert.equal(crear[crear.indexOf("--start-image") + 1], "/home/u/img/x.png");
  assert.equal(crear[crear.indexOf("--resolution") + 1], "1080p");
  const b = depsPaso(); const id = "9ee69e6f-f8dd-46bd-bff1-3a58421b0a9c";
  await pasoHiggsCli({ op: "clip-ia", prompt: "move", imagen: id, path: "~/v/d.mp4", duracion: 10, aspecto: "1:1" }, b.dp);
  const c2 = b.d.llamadas.find(x => x[1] === "create")!; assert.equal(c2[c2.indexOf("--start-image") + 1], id); assert.equal(c2[c2.indexOf("--duration") + 1], "10"); assert.equal(c2[c2.indexOf("--aspect_ratio") + 1], "1:1");
  const c = depsPaso(); const m = await pasoHiggsCli({ op: "clip-ia", prompt: "move", imagen: "/no/existe.png", path: "~/v/e.mp4" }, c.dp);
  assert.equal(m.generado, false); assert.match(m.aviso, /No existe la imagen de inicio: existe\.png/); assert.equal(sinCreate(c.d), 0);
});
test("paso: sin herramienta o sin sesión NO cae al API y dice qué hacer; con tope alcanzado sigue sin material; en seco no llama a nada; tarjeta mal armada falla antes de gastar", async () => {
  const base = depsPaso(), s2 = entorno({}, { entorno: { ...ENV, existe: () => false }, control: control() });
  const r = await pasoHiggsCli({ op: "imagen-ia", prompt: "x", path: "~/a.png" }, { ...base.dp, cli: s2.cli }); assert.equal(r.generado, false); assert.equal(r.motivo, "no_disponible"); assert.match(r.aviso, /instala @higgsfield\/cli e inicia sesión con `higgsfield auth login`\. Se sigue sin material generado\./); assert.equal(r.ia, false);
  const tope = entorno({}, { control: control(0.1) }), t = await pasoHiggsCli({ op: "imagen-ia", prompt: "x", path: "~/a.png" }, { ...base.dp, cli: tope.cli });
  assert.equal(t.generado, false); assert.equal(t.motivo, "tope"); assert.match(t.aviso, /^Se omitió la imagen: costaba 0,15 créditos y quedaban 0,1 del tope por corrida/); assert.equal(sinCreate(tope.d), 0);
  const seco = depsPaso({}, { seco: true }), q = await pasoHiggsCli({ op: "clip-ia", prompt: "x", path: "~/a.mp4" }, seco.dp); assert.equal(q.motivo, "seco"); assert.equal(seco.d.llamadas.length, 0);
  await assert.rejects(pasoHiggsCli({ op: "imagen-ia", prompt: " ", path: "~/a.png" }, seco.dp), /Falta el prompt/); await assert.rejects(pasoHiggsCli({ op: "clip-ia", prompt: "x", path: "" }, seco.dp), /Falta dónde guardar/);
});

// ---------- por el MOTOR real: el contador de créditos de la corrida llega a los subflujos
function mundoMotor(o: { porCorrida: number; ejecutar: DepsCli["ejecutar"] }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-higgs-cli-"));
  const trig = { id: "t", kind: "trigger", title: "Iniciar", trigger: "manual" };
  const sub = { id: "sub", name: "Sub", steps: [trig, { id: "img", kind: "higgsfield", title: "Imagen", op: "imagen-ia", prompt: "faro {{trigger.body}}", path: path.join(dir, "i-{{trigger.body}}.png"), saveAs: "img" }, { id: "r", kind: "logic", title: "Devolver", op: "return", value: "{{steps.img.generado}}" }] };
  const principal = { id: "principal", name: "Principal", steps: [trig,
    { id: "e", kind: "logic", title: "Por cada fila", op: "each", rows: "[1,2,3,4]", saveAs: "fila" },
    { id: "f", kind: "logic", title: "Subflujo", op: "call", flow: "sub", input: "{{steps.fila}}", saveAs: "res" },
    { id: "fin", kind: "logic", title: "Fin", op: "endEach", value: "{{steps.res}}", saveAs: "todas" }] };
  const tpl = { schema: "pradera.flow/1", id: "hf", name: "HF", version: 1, steps: principal.steps, flows: [principal, sub] } as unknown as FlowTemplate;
  const bot: Bot = { schema: "pradera.bot/1", id: "bh", name: "hf", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "fake", vars: {}, template: { id: "hf", version: 1 } };
  const recs: RunRecord[] = [];
  const store = { get bots() { return [bot]; }, bot: (id: string) => (id === bot.id ? bot : undefined), template: () => tpl, onChange: new EventEmitter<void>().event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async (x: RunRecord) => { recs.push(x); }, secretValues: () => [], webhookToken: async () => undefined };
  config["higgsfield.creditosPorCorrida"] = o.porCorrida; config["higgsfield.creditosPorDia"] = 99;
  const fetchOk: HiggsFetch = async () => ({ status: 200, text: async () => "", arrayBuffer: async () => new Uint8Array([1, 2]).buffer, headers: { get: () => null } });
  const runner = new FlowRunner(store as never, { run: async () => "[]" } as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(dir, "motor"), undefined, undefined, { autoPoll: false, higgsfieldFetch: fetchOk, higgsCliEjecutar: o.ejecutar, higgsCliEntorno: ENV } as never, { resolve: async () => ({}), secretsOf: async () => [] } as never);
  return { dir, runner, tpl, recs, run: async () => { await runner.run("bh", { type: "manual" } as never); return recs[recs.length - 1]; } };
}
test("MOTOR: un subflujo dentro de «Por cada fila» comparte el tope de créditos de la corrida (no estrena el tope por vuelta) y deja el archivo y el contador diario", async () => {
  const d = doble(), m = mundoMotor({ porCorrida: 0.3, ejecutar: d.ejecutar });
  try {
    const rec = await m.run(); assert.equal(rec.ok, true, rec.error);
    assert.equal(sinCreate(d), 2, "solo 2 imágenes de 0,15 caben en 0,3");
    const fin = rec.steps.find(x => x.id === "fin")!; assert.deepEqual(JSON.parse(String(fin.output)).map(String), ["true", "true", "false", "false"]);
    assert.ok(fs.existsSync(path.join(m.dir, "i-1.png")) && fs.existsSync(path.join(m.dir, "i-2.png")) && !fs.existsSync(path.join(m.dir, "i-3.png")));
    assert.equal(JSON.parse(fs.readFileSync(path.join(m.dir, "motor", "higgsfield", "higgsfield-creditos.json"), "utf8")).cli.usd, 0.3);
  } finally { delete config["higgsfield.creditosPorCorrida"]; delete config["higgsfield.creditosPorDia"]; }
});
test("MOTOR: en una prueba (en seco) la tarjeta no llama a la herramienta", async () => {
  const d = doble(), m = mundoMotor({ porCorrida: 9, ejecutar: d.ejecutar });
  try { const r = await m.runner.test(m.tpl, "sub"); assert.equal(d.llamadas.length, 0, JSON.stringify(r.steps.map(x => x.output))); }
  finally { delete config["higgsfield.creditosPorCorrida"]; delete config["higgsfield.creditosPorDia"]; }
});
