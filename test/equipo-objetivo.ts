/**
 * 0.37.19 · Bots con objetivo que se detenían pidiendo una «conexión» cuando el equipo ya tenía la herramienta.
 * IA falsa + `aws` FALSO en un directorio temporal del PATH de la prueba (nunca se toca una cuenta de nube real). Cubre:
 *  (i) con aws falso (perfiles sandbox y prod) el objetivo NO se detiene: el prompt siguiente trae el inventario y la indicación y el plan usa `--profile sandbox`;
 *  (ii) sin CLI que cubra el servicio sí pregunta, la tarjeta trae opciones del equipo y respuesta libre, y responder reanuda sin segundo clic con el texto en el prompt;
 *  (iii) ningún secreto de un `credentials` falso llega al inventario, al prompt, al guardado ni a «Lo aprendido»;
 *  (iv) una CLI que cuelga no frena (tiempo límite) y se anota;  (v) tope de vueltas del chequeo;  (vi) el texto de la tarjeta sale una sola vez, sin «..» ni «.)».
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { cumplirObjetivo, metaNueva, construirPrompt, seccionPerfil, TOPE_REBOTE_CONEXION, type ObjetivoDeps, type PerfilBot } from "../src/agent/objetivo";
import { limpiarPara, textoCuenta } from "../src/agent/objetivoRutas";
import { inventarioEquipo, reiniciarCacheEquipo, resolverConEquipo, textoEquipo, nombreSeguro, cuentasDeGh, CATALOGO_CLI, type InventarioEquipo } from "../src/runner/equipo";
import { Saber } from "../src/runner/saber";
import { cuentaHtml, objetivoHtml } from "../webview/objetivo";
import type { Bot, Goal } from "../src/types";
import { GoalManager } from "../src/agent/objetivoHost";

const win = process.platform === "win32";
const SECRETOS = ["wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", "AKIAIOSFODNN7EXAMPLE", "SUPERSECRETOSANDBOX0123456789"];
const AWS = CATALOGO_CLI.filter(c => c.cli === "aws");

/** Un directorio con un `aws` falso: --version y `configure list-profiles` (lee los encabezados de un `credentials` falso); registra cada llamada en calls.log. */
function awsFalso(opts: { perfiles?: string[]; hang?: boolean; leaky?: boolean } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-aws-falso-"));
  const cred = path.join(dir, "credentials");
  fs.writeFileSync(cred, (opts.perfiles ?? ["sandbox", "prod"]).map((p, i) => `[${p}]\naws_access_key_id = ${SECRETOS[1]}\naws_secret_access_key = ${SECRETOS[0]}\naws_session_token = ${SECRETOS[2]}${i}\n`).join("\n"));
  fs.writeFileSync(path.join(dir, "fake-aws.js"), `const fs=require("fs"),path=require("path"),d=__dirname,a=process.argv.slice(2).join(" ");
fs.appendFileSync(path.join(d,"calls.log"),a+"\\n");
if(fs.existsSync(path.join(d,"hang.flag"))){setTimeout(()=>{},60000);}
else if(a==="--version")console.log("aws-cli/2.99.1 Python/3.11.0 Fake");
else if(a==="configure list-profiles"){const t=fs.readFileSync(process.env.AWS_SHARED_CREDENTIALS_FILE,"utf8");
  for(const m of t.matchAll(/^\\[([^\\]]+)\\]/gm))console.log(m[1]);
  if(fs.existsSync(path.join(d,"leaky.flag")))console.log(t+"\\n"+${JSON.stringify(SECRETOS[0])});}
else process.exit(3);
`);
  const node = process.execPath;
  if (win) fs.writeFileSync(path.join(dir, "aws.cmd"), `@echo off\r\n"${node}" "${path.join(dir, "fake-aws.js")}" %*\r\n`);
  else { fs.writeFileSync(path.join(dir, "aws"), `#!/bin/sh\nexec "${node}" "${path.join(dir, "fake-aws.js")}" "$@"\n`); fs.chmodSync(path.join(dir, "aws"), 0o755); }
  if (opts.hang) fs.writeFileSync(path.join(dir, "hang.flag"), "");
  if (opts.leaky) fs.writeFileSync(path.join(dir, "leaky.flag"), "");
  return { dir, cred, llamadas: () => (fs.existsSync(path.join(dir, "calls.log")) ? fs.readFileSync(path.join(dir, "calls.log"), "utf8").split(/\r?\n/).filter(Boolean) : []) };
}
/** PATH de la prueba = SOLO el directorio falso + lo mínimo del sistema (no se llega a ninguna CLI real). */
async function conPath<T>(dir: string, cred: string, f: () => Promise<T>): Promise<T> {
  const antes = { PATH: process.env.PATH, cred: process.env.AWS_SHARED_CREDENTIALS_FILE };
  const sys = win ? [path.join(process.env.SystemRoot ?? "C:\\Windows", "System32")] : ["/usr/bin", "/bin"];
  process.env.PATH = [dir, ...sys].join(path.delimiter); process.env.AWS_SHARED_CREDENTIALS_FILE = cred;
  reiniciarCacheEquipo();
  try { return await f(); } finally { process.env.PATH = antes.PATH; if (antes.cred === undefined) delete process.env.AWS_SHARED_CREDENTIALS_FILE; else process.env.AWS_SHARED_CREDENTIALS_FILE = antes.cred; reiniciarCacheEquipo(); }
}
const sinSecretos = (t: string, donde: string) => { for (const s of SECRETOS) assert.ok(!t.includes(s), `${donde} contiene un secreto del credentials falso`); assert.ok(!/aws_secret_access_key|aws_access_key_id|aws_session_token/i.test(t), `${donde} contiene claves del credentials`); };

const fence = (tipo: string, d: unknown) => "```" + tipo + "\n" + JSON.stringify(d) + "\n```";
const codigoAws = (perfil: string) => ({ schema: "pradera.flow/1", id: "x", version: 1, name: "Leer logs", steps: [{ id: "t", kind: "trigger", title: "A mano", trigger: "manual" },
  { id: "logs", kind: "code", title: "Leer grupos de logs", lang: "bash", code: `aws logs describe-log-groups --profile ${perfil} --region us-east-1`, saveAs: "grupos" }] });
const perfilBase = (equipo?: InventarioEquipo): PerfilBot => ({ nombre: "Gol", tipo: "robot", entradas: [], cuentas: [], conexiones: [], mcp: [], skills: [], equipo });

interface Mundo { equipo?: InventarioEquipo; script: Array<string | ((p: string) => string)>; texto?: string; saberDir?: string; juez?: (p: string) => string; maxVueltas?: number }
function mundo(o: Mundo) {
  const prompts: string[] = [], guardados: string[] = [], ejecutados: string[] = [], script = [...o.script];
  let plantilla: unknown;
  const deps = {
    contrato: async () => "", secretos: () => [], guardar: (g: Goal) => { guardados.push(JSON.stringify(g)); }, cancelarEjecucion: () => {},
    perfil: async () => perfilBase(o.equipo), cuentaLista: async () => false,
    guardarPlantilla: async (fl: unknown) => { plantilla = fl; }, plantillaActual: () => plantilla, siguienteVersion: () => 1, codigoSinAprobar: () => [], pedirAprobacion: async () => true, dormir: async () => {},
    juzgar: o.juez ? async (_s: string, p: string) => o.juez!(p) : undefined, juezMs: 2000,
    preguntar: async (_s: string, p: string) => { prompts.push(p); const n = script.shift(); if (n === undefined) throw new Error("la IA falsa se quedó sin respuestas"); return typeof n === "function" ? n(p) : n; },
    ejecutar: async () => { ejecutados.push(JSON.stringify(plantilla)); return { id: "r", ok: true, ms: 1, steps: [{ id: "logs", kind: "code", title: "Leer grupos de logs", status: "ok" }] }; },
    saber: o.saberDir ? { almacen: new Saber(o.saberDir) } : undefined,
  } as unknown as ObjetivoDeps;
  const goal = (extra: Partial<Goal> = {}): Goal => ({ ...metaNueva({ text: o.texto ?? "Leer grupos de logs y resultados de CloudWatch Logs Insights de la cuenta sandbox, sin realizar cambios", modo: "autonomo", maxVueltas: o.maxVueltas ?? 10, ...(o.juez ? { revisionCodigo: "juez", juez: { connection: "barato" } } : {}) }), ...extra });
  return { prompts, guardados, ejecutados, deps, goal, ultimo: (): Goal => JSON.parse(guardados.at(-1)!) };
}
const pideAws = fence("objetivo", { estado: "seguir", motivo: "necesito acceso", necesito: [{ tipo: "cuenta", servicio: "aws", para: "Leer grupos de logs y resultados de CloudWatch Logs Insights sin realizar cambios." }] });
const cumple = fence("objetivo", { estado: "cumplido", motivo: "listo", evidencia: "se leyeron los grupos" });

test("(i) con aws falso (perfiles sandbox y prod) el bot NO se detiene pidiendo conexión: usa la CLI con --profile sandbox", async () => {
  const f = awsFalso();
  await conPath(f.dir, f.cred, async () => {
    const eq = await inventarioEquipo({ catalogo: AWS, force: true, timeoutMs: 20000 });
    const m = mundo({ equipo: eq, script: [pideAws,
      p => { assert.match(p, /Equipo \(CLIs ya instaladas/); assert.match(p, /aws 2\.99\.1/); assert.match(p, /perfiles: sandbox, prod/); assert.match(p, /ya está la CLI aws/);
        const perfil = /usa ese perfil/.test(p) && /«sandbox»/.test(p) ? "sandbox" : "prod";
        return fence("objetivo", { estado: "seguir", enfoque: "CLI aws con el perfil de la meta" }) + "\n" + fence("flow", codigoAws(perfil)); },
      cumple] });
    const g = await cumplirObjetivo({ botId: "equipo-i", goal: m.goal() }, m.deps);
    assert.equal(g.estado, "cumplido");
    assert.ok(!m.guardados.some(x => JSON.parse(x).esperaTipo === "cuenta"), "nunca quedó esperando una cuenta");
    assert.equal(m.prompts.length, 3);
    assert.match(m.prompts[1], /solo comandos de lectura/);                  // la meta dice «sin realizar cambios»
    assert.equal(m.ejecutados.length, 1);
    assert.match(m.ejecutados[0], /--profile sandbox/); assert.doesNotMatch(m.ejecutados[0], /--profile prod/);
    assert.ok(g.memoria?.some(x => /CLI aws/.test(x)) && !g.memoria?.some(x => /sandbox/.test(x)), "la memoria anota la decisión sin nombres de perfil");
    // inventario: solo comandos de lectura del catálogo
    assert.deepEqual([...new Set(f.llamadas())].sort(), ["--version", "configure list-profiles"]);
  });
});

test("(i-b) el inventario trae versión y SOLO nombres, y marca los .cmd de Windows", async () => {
  const f = awsFalso();
  await conPath(f.dir, f.cred, async () => {
    const eq = await inventarioEquipo({ catalogo: AWS, force: true, timeoutMs: 20000 });
    assert.equal(eq.clis.length, 1); assert.equal(eq.clis[0].cli, "aws"); assert.equal(eq.clis[0].version, "2.99.1"); assert.deepEqual(eq.clis[0].perfiles, ["sandbox", "prod"]);
    assert.equal(eq.clis[0].esCmd, win);
    const t = textoEquipo(eq).join("\n");
    if (win) assert.match(t, /es \.cmd: úsala en una tarjeta de código «cmd» o «powershell», NO en «Ejecutar programa»/);
    assert.match(seccionPerfil(perfilBase(eq), {} as never), /aws 2\.99\.1 · perfiles: sandbox, prod/);
  });
});

test("(ii) sin CLI que cubra el servicio SÍ pregunta; la tarjeta trae lo del equipo y respuesta libre; responder reanuda sin segundo clic", async () => {
  const f = awsFalso();
  await conPath(f.dir, f.cred, async () => {
    const eq = await inventarioEquipo({ catalogo: AWS, force: true, timeoutMs: 20000 });
    const pideTelegram = fence("objetivo", { estado: "seguir", necesito: [{ tipo: "cuenta", servicio: "telegram", para: "avisar el resultado" }] });
    const m = mundo({ equipo: eq, texto: "Avisar por Telegram el resultado", script: [pideTelegram,
      p => { assert.match(p, /RESPUESTA DE LA PERSONA/); assert.match(p, /usa el bot que ya tengo en el equipo/); return fence("objetivo", { estado: "seguir" }) + "\n" + fence("flow", codigoAws("sandbox")); }, cumple] });
    const g1 = await cumplirObjetivo({ botId: "equipo-ii", goal: m.goal() }, m.deps);
    assert.equal(g1.estado, "esperando"); assert.equal(g1.esperaTipo, "cuenta");
    assert.equal(g1.necesidad?.servicio, "telegram");
    assert.deepEqual(g1.necesidad?.opciones?.map(o => `${o.cli}/${o.perfil}`), ["aws/sandbox", "aws/prod"]);      // lo que ya hay, elegible
    const html = cuentaHtml(g1, "");
    assert.match(html, /id="gEquipo"/); assert.match(html, /Usar esto y seguir/); assert.match(html, /placeholder="Responder al bot…/); assert.match(html, /id="gAnswer"/);
    assert.match(html, /Ir a Tools y MCP/); assert.match(html, /Ya la creé, seguir/);                                  // los botones de antes siguen
    // responder texto: reanuda SIN segundo clic (una sola llamada) y el texto llega al planificador
    const g2 = await cumplirObjetivo({ botId: "equipo-ii", goal: { ...g1 }, respuesta: "usa el bot que ya tengo en el equipo" }, m.deps);
    assert.equal(g2.estado, "cumplido");
    assert.equal(g2.necesidad, undefined);
    assert.ok(g2.memoria?.some(x => /respondió cómo seguir sin crearla/.test(x)), "la respuesta queda en la memoria del objetivo");
  });
});

test("(ii-b) sin ninguna CLI instalada también pregunta, y la tarjeta igual deja responder (callejón cerrado)", async () => {
  const m = mundo({ equipo: { cuando: 0, plataforma: process.platform, clis: [], sinResponder: [] }, script: [pideAws] });
  const g = await cumplirObjetivo({ botId: "equipo-iib", goal: m.goal() }, m.deps);
  assert.equal(g.esperaTipo, "cuenta"); assert.equal(g.necesidad?.opciones, undefined);
  const html = cuentaHtml(g); assert.doesNotMatch(html, /gEquipo/); assert.match(html, /id="gAns"/); assert.match(html, /Responder al bot/);
});

test("(iii) ningún secreto del credentials falso llega al inventario, al prompt, al guardado ni a «Lo aprendido»", async () => {
  const f = awsFalso({ leaky: true });                                                 // aun si la CLI IMPRIME las llaves en list-profiles, se descartan
  const saberDir = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-saber-eq-"));
  await conPath(f.dir, f.cred, async () => {
    const eq = await inventarioEquipo({ catalogo: AWS, force: true, timeoutMs: 20000 });
    assert.deepEqual(eq.clis[0].perfiles, ["sandbox", "prod"]);
    sinSecretos(JSON.stringify(eq), "el inventario"); sinSecretos(textoEquipo(eq).join("\n"), "el texto del equipo");
    const m = mundo({ equipo: eq, saberDir, script: [pideAws, p => { sinSecretos(p, "el prompt"); return fence("objetivo", { estado: "seguir" }) + "\n" + fence("flow", codigoAws("sandbox")); }, cumple] });
    const g = await cumplirObjetivo({ botId: "equipo-iii", goal: m.goal() }, m.deps);
    assert.equal(g.estado, "cumplido");
    for (const p of m.prompts) sinSecretos(p, "un prompt"); for (const x of m.guardados) sinSecretos(x, "el guardado");
    // «Lo aprendido»: se capturó el arreglo, sin llaves ni nombres de perfil
    const leidos: string[] = []; const rec = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) rec(p); else leidos.push(fs.readFileSync(p, "utf8")); } };
    rec(saberDir);
    const todo = leidos.join("\n");
    assert.match(todo, /pidió una cuenta o conexión de aws/); assert.ok(todo.includes('"tipo": "arreglo"'));
    sinSecretos(todo, "Lo aprendido"); assert.doesNotMatch(todo, /sandbox|\bprod\b/);
  });
});

test("(iii-b) nombreSeguro / cuentasDeGh: solo nombres; llaves, tokens y «clave = valor» se descartan", () => {
  for (const malo of ["aws_secret_access_key = abc", SECRETOS[0], SECRETOS[1], "ghp" + "_abcdefghijklmnopqrstuvwxyz0123456789", "x".repeat(81), "token: xyz", "a=b", ""]) assert.equal(nombreSeguro(malo), undefined, malo);
  for (const bueno of ["sandbox", "prod-eu", "mi.perfil", "Suscripción Pruebas (dev)"]) assert.equal(nombreSeguro(bueno), bueno);
  const gh = `github.com\n  ✓ Logged in to github.com account octocat (keyring)\n  - Active account: true\n  - Git operations protocol: https\n  - Token: ${"gho"}_************************************\n  - Token scopes: 'repo', 'read:org'`;
  assert.deepEqual(cuentasDeGh(gh), ["octocat"]);
  assert.deepEqual(cuentasDeGh("You are not logged into any GitHub hosts."), []);
});

test("(iv) una CLI que cuelga no frena: tiempo límite, se anota y el resto sigue", async () => {
  const f = awsFalso({ hang: true });
  await conPath(f.dir, f.cred, async () => {
    const t0 = Date.now();
    const eq = await inventarioEquipo({ catalogo: AWS, force: true, timeoutMs: 600 });
    const ms = Date.now() - t0;
    assert.ok(ms < 8000, `el inventario tardó ${ms} ms con una CLI colgada`);
    assert.deepEqual(eq.clis, []); assert.equal(eq.sinResponder.length, 1); assert.match(eq.sinResponder[0], /^aws/);
    assert.match(textoEquipo(eq).join("\n"), /No respondieron \(no cuentes con ellas\): aws/);
    // y el objetivo corre igual: pregunta (no hay con qué resolverlo) en vez de colgarse
    const m = mundo({ equipo: eq, script: [pideAws] });
    const g = await cumplirObjetivo({ botId: "equipo-iv", goal: m.goal() }, m.deps);
    assert.equal(g.esperaTipo, "cuenta");
  });
});

test("(iv-b) la caché evita volver a sondear en cada vuelta", async () => {
  const f = awsFalso();
  await conPath(f.dir, f.cred, async () => {
    await inventarioEquipo({ catalogo: AWS, force: true, timeoutMs: 20000 });
    const antes = f.llamadas().length;
    const a = await inventarioEquipo({ catalogo: AWS }), b = await inventarioEquipo({ catalogo: AWS });
    assert.equal(a, b); assert.equal(f.llamadas().length, antes);
  });
});

test("(v) tope de vueltas del chequeo: tras el tope sigue pidiendo conexión y entonces SÍ pregunta", async () => {
  const f = awsFalso();
  await conPath(f.dir, f.cred, async () => {
    const eq = await inventarioEquipo({ catalogo: AWS, force: true, timeoutMs: 20000 });
    const m = mundo({ equipo: eq, script: Array.from({ length: TOPE_REBOTE_CONEXION + 1 }, () => pideAws) });
    const g = await cumplirObjetivo({ botId: "equipo-v", goal: m.goal() }, m.deps);
    assert.equal(m.prompts.length, TOPE_REBOTE_CONEXION + 1);
    assert.equal(g.estado, "esperando"); assert.equal(g.esperaTipo, "cuenta");
    assert.deepEqual(g.necesidad?.opciones?.map(o => o.perfil), ["sandbox", "prod"]);      // y la tarjeta ofrece lo que hay
    assert.equal(g.rebotesConexion?.aws, TOPE_REBOTE_CONEXION);
  });
});

test("(v-b) chequeo determinista: aws instalado SIN perfiles no cubre (hay que configurarlo); «google» a secas no es gcloud", () => {
  const inv = (perfiles?: string[]): InventarioEquipo => ({ cuando: 0, plataforma: "linux", sinResponder: [], clis: [{ cli: "aws", version: "2", esCmd: false, perfiles }, { cli: "gcloud", version: "1", esCmd: false, perfiles: ["default"] }] });
  assert.ok(resolverConEquipo(inv(["sandbox"]), "aws"));
  assert.ok(resolverConEquipo(inv(["sandbox"]), "AWS CloudWatch Logs"));
  assert.equal(resolverConEquipo(inv([]), "aws"), undefined);
  assert.ok(resolverConEquipo(inv(undefined), "aws"), "si no se pudo saber los perfiles, se prueba (si falla, el flujo normal lo corrige)");
  assert.equal(resolverConEquipo(inv(["sandbox"]), "google"), undefined);
  assert.ok(resolverConEquipo(inv(["sandbox"]), "Google Cloud"));
  assert.equal(resolverConEquipo(inv(["sandbox"]), "telegram"), undefined);
  assert.equal(resolverConEquipo(undefined, "aws"), undefined);
});

test("(v-c) juez barato solo si hace falta: un servicio que el chequeo no reconoce lo decide el juez, y solo vale una CLI del inventario", async () => {
  const f = awsFalso();
  await conPath(f.dir, f.cred, async () => {
    const eq = await inventarioEquipo({ catalogo: AWS, force: true, timeoutMs: 20000 });
    const pideNube = fence("objetivo", { estado: "seguir", necesito: [{ tipo: "conexion", servicio: "registros centralizados", para: "leer logs" }] });
    const m = mundo({ equipo: eq, juez: p => { assert.match(p, /CLIs instaladas: aws/); return '{"cli":"aws"}'; }, script: [pideNube, fence("objetivo", { estado: "seguir" }) + "\n" + fence("flow", codigoAws("sandbox")), cumple] });
    assert.equal((await cumplirObjetivo({ botId: "equipo-vc", goal: m.goal() }, m.deps)).estado, "cumplido");
    const m2 = mundo({ equipo: eq, juez: () => '{"cli":"git"}', script: [pideNube] });                                   // un nombre fuera del inventario no vale
    assert.equal((await cumplirObjetivo({ botId: "equipo-vc2", goal: m2.goal() }, m2.deps)).esperaTipo, "cuenta");
    const m3 = mundo({ equipo: eq, juez: () => { throw new Error("juez caído"); }, script: [pideNube] });                  // un juez caído no frena: se pregunta
    assert.equal((await cumplirObjetivo({ botId: "equipo-vc3", goal: m3.goal() }, m3.deps)).esperaTipo, "cuenta");
  });
});

test("(vi) el texto de la tarjeta sale UNA vez, sin «..» ni «.)»", async () => {
  const para = "Leer grupos de logs y resultados de CloudWatch Logs Insights de la cuenta sandbox, MARCA-UNICA.";
  assert.equal(limpiarPara("  algo.  \n"), "algo"); assert.equal(limpiarPara(undefined), "");
  const motivo = textoCuenta({ tipo: "cuenta", servicio: "telegram", para });
  assert.doesNotMatch(motivo, /\.\.|\.\)/); assert.equal(motivo.split("MARCA-UNICA").length - 1, 1);
  const m = mundo({ equipo: undefined, script: [fence("objetivo", { estado: "seguir", necesito: [{ tipo: "cuenta", servicio: "telegram", para }] })] });
  const g = await cumplirObjetivo({ botId: "equipo-vi", goal: m.goal() }, m.deps);
  assert.doesNotMatch(g.motivo ?? "", /\.\.|\.\)/);
  const bot = { schema: "pradera.bot/1", id: "equipo-vi", name: "Gol", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "fake", vars: {}, goal: g } as unknown as Bot;
  const html = objetivoHtml(bot);
  const arriba = html.slice(0, html.indexOf(`<div class="gvb">`)); // cabecera + tarjeta (la bitácora de vueltas es otra sección)
  assert.equal(arriba.split("MARCA-UNICA").length - 1, 1, "el motivo aparece una sola vez en la cabecera y la tarjeta");
  assert.doesNotMatch(html, /\.\.[ <]|\.\)/);
});

test("(vii) el inventario no corre CLIs reales en pruebas ni frena el arranque: sin sondeo no hay inventario; uno colgado vence por plazo; uno que falla se ignora", async () => {
  const gm = new GoalManager({ store: { bots: [] }, runner: {}, conns: { onChange: () => ({ dispose() {} }) } } as never) as unknown as { sondeoEquipo?: () => Promise<InventarioEquipo | undefined>; esperaEquipoMs: number; equipoParaPlanificar(): Promise<InventarioEquipo | undefined> };
  assert.equal(gm.sondeoEquipo, undefined, "sin carpeta de almacenamiento (pruebas) no se instala el sondeo real");
  assert.equal(await gm.equipoParaPlanificar(), undefined);
  gm.esperaEquipoMs = 150; gm.sondeoEquipo = () => new Promise(() => {});
  const t0 = Date.now(); assert.equal(await gm.equipoParaPlanificar(), undefined); assert.ok(Date.now() - t0 < 2000);
  gm.sondeoEquipo = async () => { throw new Error("boom"); }; assert.equal(await gm.equipoParaPlanificar(), undefined);
  const inv: InventarioEquipo = { cuando: 1, plataforma: "linux", clis: [], sinResponder: [] };
  gm.sondeoEquipo = async () => inv; assert.equal(await gm.equipoParaPlanificar(), inv);
});
