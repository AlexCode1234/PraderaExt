#!/usr/bin/env node
/**
 * Verificación REAL del arranque limpio y de los procesos vivos (0.23.0). Se corre UNA vez con la sesión de Claude Code ya iniciada (`claude auth status` → loggedIn).
 * Hace llamadas mínimas («Responde solo: ok»): en total 3 de un solo mensaje (una por modo de aislamiento), 2 turnos en un proceso vivo y 1 con las herramientas de Pradera, o sea ~6 llamadas chicas. Gasta un poco de cupo.
 *
 *   node scripts/verificar-cli-limpio.mjs                 → los tres modos + proceso vivo
 *   node scripts/verificar-cli-limpio.mjs --solo-limpio   → solo «limpio» (1 llamada) + vivo
 *   node scripts/verificar-cli-limpio.mjs --sin-vivo      → sin la parte de proceso vivo
 *   node scripts/verificar-cli-limpio.mjs --sin-herramientas → sin la parte del servidor de herramientas de Pradera
 *   node scripts/verificar-cli-limpio.mjs --bin "C:\ruta\claude.cmd" --modelo haiku --salida informe.json
 *
 * Qué mide, por modo:
 *   · hooks de usuario que SE EJECUTARON (eventos hook_started/hook_response del flujo, con --include-hook-events; solo el nombre del evento y la cantidad),
 *   · servidores MCP que vio el modelo (nombre y estado, del evento system/init), plugins y herramientas cargadas (cantidad),
 *   · tokens de entrada que costó la llamada (entrada + caché leída + caché escrita) y de salida, costo informado y milisegundos hasta el primer evento y totales.
 * Parte «vivo»: lanza UN proceso con la entrada en flujo, manda dos mensajes y mide el tiempo del primer evento de cada uno (el segundo ya no paga el arranque) y la memoria residente del proceso.
 * Parte «herramientas»: levanta el servidor MCP de Pradera con datos de mentira (127.0.0.1, token por proceso) y le pide al modelo que llame `listar_plantillas`: confirma que el archivo `--mcp-config`
 * con `Bearer ${PRADERA_MCP_TOKEN}` funciona de verdad (el token llega por el entorno, no por el archivo), que el servidor aparece conectado y que el modelo usó la herramienta.
 * Reglas: no imprime ni guarda el texto de las respuestas, ni variables de entorno, ni rutas del usuario, ni credenciales; la salida es solo números y nombres de herramientas/servidores/eventos.
 * Los argumentos de cada modo salen de la MISMA función que usa la extensión (src/runner/perfilAgente.ts `argsCli`), compilada al vuelo con esbuild: no hay copia que se desincronice.
 */
import { spawn, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";
import { randomUUID } from "node:crypto";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; };
const flag = n => process.argv.includes(n);

/** Compila perfilAgente.ts + cliVivo.ts a un módulo temporal y lo importa (así el guion usa el código real). */
async function cargarModulos() {
  const esbuild = await import("esbuild");
  const r = await esbuild.build({ stdin: { contents: 'export * from "./runner/perfilAgente"; export * from "./runner/cliVivo"; export { matarArbolPid } from "./runner/ingreso"; export { ServidorHerramientas } from "./mcpPradera";', resolveDir: path.join(raiz, "src"), loader: "ts" }, bundle: true, platform: "node", format: "esm", write: false, logLevel: "silent" });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-verif-")), f = path.join(dir, "mods.mjs");
  fs.writeFileSync(f, r.outputFiles[0].text);
  return { mods: await import(pathToFileURL(f).href), dir };
}

const nuevaEntrada = (texto, sid) => JSON.stringify({ type: "user", message: { role: "user", content: texto }, parent_tool_use_id: null, session_id: sid }) + "\n";

/** Una llamada de un solo mensaje con salida en flujo: se leen los eventos para contar hooks, servidores MCP y tokens. */
function llamada(mods, bin, args, env, cwd, texto) {
  return new Promise(resolve => {
    const t0 = performance.now(); let primero = null, buf = "", fin = false;
    const hooks = {}, info = { mcp: [], plugins: 0, herramientas: [], skills: 0 }; let result = null;
    const child = mods.lanzarCli(bin, args, { cwd, env, stdio: ["pipe", "pipe", "pipe"] });
    const t = setTimeout(() => { if (!fin) { fin = true; try { child.kill(); } catch { /* ya terminó */ } resolve({ error: "sin respuesta en 180 s" }); } }, 180_000);
    child.stdout.on("data", d => {
      buf += d; let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l) continue;
        let ev; try { ev = JSON.parse(l); } catch { continue; }
        if (primero === null && ev.type !== "system") primero = performance.now() - t0;
        if (ev.type === "system" && ev.subtype === "init") { info.mcp = (ev.mcp_servers ?? []).map(s => `${s.name}:${s.status}`); info.plugins = (ev.plugins ?? []).length; info.herramientas = (ev.tools ?? []).length; info.skills = (ev.skills ?? []).length; }
        if (ev.type === "system" && String(ev.subtype ?? "").startsWith("hook_")) { const k = String(ev.hook_event ?? ev.hook_name ?? ev.subtype); hooks[k] = (hooks[k] ?? 0) + 1; }
        if (ev.type === "result") result = ev;
      }
    });
    let err = ""; child.stderr.on("data", d => { err = (err + d).slice(-300); });
    child.on("close", code => {
      if (fin) return; fin = true; clearTimeout(t);
      const u = result?.usage ?? {};
      resolve({ codigo: code, ok: !!result && !result.is_error, error: result?.is_error ? "el modelo devolvió un error (¿sesión vencida?)" : !result ? `sin resultado (código ${code})${/login|auth/i.test(err) ? " · parece falta de sesión" : ""}` : undefined,
        msPrimerEvento: primero === null ? null : Math.round(primero), msTotal: Math.round(performance.now() - t0),
        tokensEntrada: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), tokensSalida: u.output_tokens ?? 0, costoUsd: result?.total_cost_usd ?? null,
        hooksEjecutados: hooks, totalHooks: Object.values(hooks).reduce((a, b) => a + b, 0), mcpVistos: info.mcp, plugins: info.plugins, herramientas: info.herramientas, skills: info.skills });
    });
    child.stdin.on("error", () => {});
    child.stdin.end(texto);
  });
}

/** Un proceso vivo: dos mensajes seguidos; el segundo no paga el arranque. */
function vivo(mods, bin, args, env, cwd, sid) {
  return new Promise(resolve => {
    const child = mods.lanzarCli(bin, args, { cwd, env, stdio: ["pipe", "pipe", "pipe"] });
    const medidas = []; let buf = "", enviado = 0, t0 = 0, primero = null, fin = false;
    const mandar = () => { enviado++; t0 = performance.now(); primero = null; child.stdin.write(nuevaEntrada("Responde solo: ok", sid)); };
    const t = setTimeout(() => cerrar({ error: "sin respuesta en 240 s" }), 240_000);
    const cerrar = async extra => { if (fin) return; fin = true; clearTimeout(t); const mem = await memoria(mods, child.pid); try { child.stdin.end(); } catch { /* ya cerró */ } await mods.matarArbolPid?.(child.pid); resolve({ turnos: medidas, memoriaBytes: mem, ...extra }); };
    const arrancado = performance.now();
    child.stdout.on("data", d => {
      buf += d; let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l) continue;
        let ev; try { ev = JSON.parse(l); } catch { continue; }
        if (ev.type === "system" && ev.subtype === "init" && enviado === 0) { medidas.arranqueHastaInit = Math.round(performance.now() - arrancado); }
        if (enviado > 0 && primero === null && ev.type !== "system") primero = performance.now() - t0;
        if (ev.type === "result") { medidas.push({ turno: enviado, ok: !ev.is_error, msPrimerEvento: primero === null ? null : Math.round(primero), msTotal: Math.round(performance.now() - t0) }); if (enviado < 2) mandar(); else void cerrar({}); }
      }
    });
    child.on("close", () => { if (!fin) void cerrar({ error: "el proceso se cerró antes de terminar" }); });
    child.stdin.on("error", () => {});
    mandar();
  });
}
/** Una llamada con las herramientas de Pradera: servidor MCP real con datos de mentira. */
async function herramientas(mods, bin, caps, modelo, neutro) {
  const plantilla = "plantilla-de-verificacion-" + randomUUID().slice(0, 6);
  const deps = new Proxy({ plantillas: () => [{ id: plantilla, name: "Plantilla de verificación", version: 1 }], secretos: async () => [], conexiones: () => [], variables: () => [], catalogo: () => "", cuentas: async () => [] }, { get: (t, k) => (k in t ? t[k] : async () => { throw new Error("no disponible en la verificación"); }) });
  const srv = new mods.ServidorHerramientas(deps); await srv.iniciar();
  const sesion = srv.abrirSesion({ uso: "chat", permitidas: ["listar_plantillas"] });
  const dirTmp = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-verif-mcp-"));
  const cfg = await mods.escribirConfigMcp(dirTmp, { praderaUrl: srv.url, token: sesion.token });
  const perfil = mods.perfilEfectivo("chat", { herramientasPradera: ["listar_plantillas"] });
  const r = mods.argsCli({ cli: "claude", model: modelo }, perfil, "limpio", { caps, modelo, archivoMcp: cfg.archivo });
  const args = r.args.flatMap((a, i, l) => (l[i - 1] === "--output-format" ? ["stream-json"] : [a])); args.push("--verbose");
  const env = { ...process.env, ...mods.ENV_LIMPIO, ...cfg.env };
  const t0 = performance.now();
  const out = await new Promise(resolve => {
    const child = mods.lanzarCli(bin, args, { cwd: neutro, env, stdio: ["pipe", "pipe", "pipe"] });
    let buf = "", mcp = [], usos = 0, texto = "", result = null;
    const t = setTimeout(() => { try { child.kill(); } catch { /* ya terminó */ } resolve({ error: "sin respuesta en 180 s" }); }, 180_000);
    child.stdout.on("data", d => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); let ev; try { ev = JSON.parse(l); } catch { continue; }
      if (ev.type === "system" && ev.subtype === "init") mcp = (ev.mcp_servers ?? []).map(x => `${x.name}:${x.status}`);
      if (ev.type === "assistant") for (const b of ev.message?.content ?? []) if (b.type === "tool_use" && /pradera/.test(String(b.name))) usos++;
      if (ev.type === "result") { result = ev; texto = String(ev.result ?? ""); } } });
    child.on("close", () => { clearTimeout(t); resolve({ ok: !!result && !result.is_error, mcp, llamadasAHerramienta: usos, usoLaHerramienta: usos > 0, respondioConLaPlantilla: texto.includes(plantilla), msTotal: Math.round(performance.now() - t0), tokensEntrada: (result?.usage?.input_tokens ?? 0) + (result?.usage?.cache_read_input_tokens ?? 0) + (result?.usage?.cache_creation_input_tokens ?? 0), error: result ? undefined : "sin resultado" }); });
    child.stdin.on("error", () => {});
    child.stdin.end(`Llama a la herramienta listar_plantillas del servidor MCP «pradera» y responde SOLO con el id de la primera plantilla.`);
  });
  sesion.cerrar(); await srv.cerrar(); await cfg.borrar(); fs.rmSync(dirTmp, { recursive: true, force: true });
  return out;
}
function memoria(mods, pid) {
  return mods.memoriaDeProcesos ? mods.memoriaDeProcesos([pid]).then(m => m[pid] ?? null).catch(() => null) : Promise.resolve(null);
}

async function main() {
  const bin = arg("--bin", "claude"), modelo = arg("--modelo", "haiku"), salida = arg("--salida");
  const { mods, dir } = await cargarModulos();
  const estado = spawnSync(process.platform === "win32" ? `${mods.citarArg(bin)} auth status` : `${bin} auth status`, { shell: true, encoding: "utf8", timeout: 60_000 });
  let dentro = null; try { dentro = JSON.parse(estado.stdout).loggedIn; } catch { /* sin JSON */ }
  if (dentro !== true) { console.error("No hay una sesión iniciada en Claude Code (`claude auth status` no dice loggedIn). Inicia sesión y vuelve a correr este guion."); process.exit(2); }
  const ayuda = spawnSync(process.platform === "win32" ? `${mods.citarArg(bin)} --help` : `${bin} --help`, { shell: true, encoding: "utf8", timeout: 120_000 }).stdout ?? "";
  const caps = mods.capsDeAyuda("claude", ayuda);
  const neutro = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-neutro-"));
  const perfil = mods.perfilEfectivo("tarjeta");
  const informe = { fecha: new Date().toISOString(), modelo, opcionesDelPrograma: caps.c, modos: {}, vivo: null, nota: "No se imprimen respuestas, variables de entorno ni rutas." };
  const modos = flag("--solo-limpio") ? ["limpio"] : ["limpio", "carpeta", "global"];
  for (const modo of modos) {
    const r = mods.argsCli({ cli: "claude", model: modelo }, perfil, modo, { caps, modelo });
    // la salida en flujo hace falta para contar hooks y MCP: se cambia `--output-format json` por stream-json + --verbose + --include-hook-events
    const args = r.args.flatMap((a, i, l) => (l[i - 1] === "--output-format" ? ["stream-json"] : a === "--output-format" ? [a] : [a])); args.push("--verbose", "--include-hook-events");
    const env = { ...process.env, ...(modo === "limpio" ? mods.ENV_LIMPIO : {}) };
    const cwd = modo === "limpio" ? neutro : process.cwd();
    process.stderr.write(`· modo ${modo}${r.modo !== modo ? ` (cayó a ${r.modo}: ${r.avisos.join(" ")})` : ""}…\n`);
    informe.modos[modo] = { modoEfectivo: r.modo, avisos: r.avisos, ...(await llamada(mods, bin, args, env, cwd, "Responde solo: ok")) };
  }
  if (!flag("--sin-vivo")) {
    const sid = randomUUID(), r = mods.argsCli({ cli: "claude", model: modelo }, perfil, "limpio", { caps, modelo, flujo: true, sessionId: sid, nombreSesion: "Pradera-vivo-verificacion" });
    process.stderr.write("· proceso vivo (2 mensajes)…\n");
    const mod = mods.argsCli({ cli: "claude", model: modelo }, perfil, "limpio", { caps, modelo });
    informe.vivo = { modoEfectivo: r.modo, ...(await vivo(mods, bin, r.args, { ...process.env, ...(r.modo === "limpio" ? mods.ENV_LIMPIO : {}) }, neutro, sid)), nuevoPorMensaje: { msPrimerEventoReferencia: informe.modos.limpio?.msPrimerEvento ?? null, nota: "tiempo hasta el primer evento de una llamada de un solo mensaje (proceso nuevo), para comparar con el turno 2 del vivo", argsEquivalentes: mod.args.length } };
  }
  if (!flag("--sin-herramientas")) { process.stderr.write("· herramientas de Pradera (servidor MCP local)…\n"); informe.herramientas = await herramientas(mods, bin, caps, modelo, neutro); }
  fs.rmSync(neutro, { recursive: true, force: true }); fs.rmSync(dir, { recursive: true, force: true });
  // ---- reporte
  const fila = (n, v) => console.log(`  ${n.padEnd(34)} ${v}`);
  console.log(`\nVerificación del arranque limpio · ${informe.fecha} · modelo ${modelo}\n`);
  for (const [modo, m] of Object.entries(informe.modos)) {
    console.log(`MODO ${modo}${m.modoEfectivo !== modo ? ` → corrió como «${m.modoEfectivo}»` : ""}`);
    if (m.error) { fila("resultado", "ERROR: " + m.error); continue; }
    fila("hooks de usuario ejecutados", `${m.totalHooks}${m.totalHooks ? " · " + JSON.stringify(m.hooksEjecutados) : ""}`);
    fila("servidores MCP que vio el modelo", m.mcpVistos.length ? m.mcpVistos.join(", ") : "(ninguno)");
    fila("plugins / skills / herramientas", `${m.plugins} / ${m.skills} / ${m.herramientas}`);
    fila("tokens de entrada (con caché)", String(m.tokensEntrada));
    fila("tokens de salida", String(m.tokensSalida));
    fila("costo informado (USD)", m.costoUsd === null ? "no informado" : String(m.costoUsd));
    fila("ms hasta el primer evento / total", `${m.msPrimerEvento} / ${m.msTotal}`);
  }
  if (informe.vivo) {
    console.log("\nPROCESO VIVO (limpio)");
    if (informe.vivo.error) fila("resultado", "ERROR: " + informe.vivo.error);
    for (const t of informe.vivo.turnos) fila(`turno ${t.turno} · primer evento / total (ms)`, `${t.msPrimerEvento} / ${t.msTotal}`);
    if (informe.vivo.turnos.arranqueHastaInit !== undefined) fila("ms del arranque hasta system/init", String(informe.vivo.turnos.arranqueHastaInit));
    fila("memoria residente (MB)", informe.vivo.memoriaBytes ? String(Math.round(informe.vivo.memoriaBytes / 1048576)) : "no medida");
  }
  if (informe.herramientas) {
    const h = informe.herramientas;
    console.log("\nHERRAMIENTAS DE PRADERA (servidor MCP local con datos de mentira)");
    if (h.error) fila("resultado", "ERROR: " + h.error);
    else { fila("servidores MCP vistos", (h.mcp ?? []).join(", ") || "(ninguno)"); fila("el modelo llamó la herramienta", `${h.usoLaHerramienta ? "sí" : "NO"} (${h.llamadasAHerramienta} llamada/s)`); fila("la respuesta trae lo que devolvió el servidor", h.respondioConLaPlantilla ? "sí" : "NO"); fila("tokens de entrada / ms", `${h.tokensEntrada} / ${h.msTotal}`); }
  }
  const base = informe.modos.global, lim = informe.modos.limpio;
  if (base && lim && !base.error && !lim.error) console.log(`\nResumen: limpio vs global → hooks ${lim.totalHooks} vs ${base.totalHooks} · MCP ${lim.mcpVistos.length} vs ${base.mcpVistos.length} · tokens de entrada ${lim.tokensEntrada} vs ${base.tokensEntrada}.`);
  if (salida) { fs.writeFileSync(salida, JSON.stringify(informe, null, 2)); console.log(`\nInforme guardado en ${salida}`); }
}
main().catch(e => { console.error("Error del guion:", e instanceof Error ? e.message : e); process.exit(1); });
