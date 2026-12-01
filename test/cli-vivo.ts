/**
 * Pruebas del lote 0.23.0: arranque limpio (argsCli por modo y perfil), perfil de agente, archivo MCP temporal, servidor de herramientas de Pradera, procesos vivos del CLI
 * (reserva, topes, inactividad, muerte a mitad de turno, cancelar, huérfanos, analizador), subagentes, integración con las conexiones (limpio por defecto, herramientas, vivo) y el motor
 * (ciclos). Las llama test/harness.ts.
 * CLI FALSOS por script (test/falsos/claude-vivo.js habla el formato de flujo documentado): nunca se ejecuta un claude, codex ni kiro de verdad, no se inicia sesión en nada,
 * no se gasta cupo y no se toca ~/.claude, ~/.codex. Todo vive bajo el tmp de la prueba.
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as http from "node:http";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  argsCli, capsDeAyuda, escribirConfigMcp, escribirTemporal, faltantesLimpio, modoDeConexion, perfilEfectivo, perfilDeFabrica, herramientasMcp, necesitaMcp, HERRAMIENTAS_PRADERA, PROHIBIDAS_BASE,
  ENV_LIMPIO, VAR_TOKEN_PRADERA, type CapsAyuda, type PerfilAgente,
} from "../src/runner/perfilAgente";
import { AnalizadorFlujo, GestorVivos, ProcesoVivo, ErrorTurno, citarArg, lanzarCli, imagenDeProceso, lineaUsuario, lineaInterrupcion, type EspecVivo, type PidReg } from "../src/runner/cliVivo";
import { ServidorHerramientas, DEFINICIONES, NOMBRES_DEFINIDOS, type DepsHerramientas, type ResumenEjecucion } from "../src/mcpPradera";
import { subagentesObjetivo, HERRAMIENTAS_DE, PAPELES } from "../src/agent/subagentes";
import { Connections, parseClaudeResult } from "../src/runner/llm";
import { FlowRunner } from "../src/runner/engine";
import { FLOW_EXAMPLE, buildContract, HERRAMIENTAS_DOC } from "../src/agent/contract";
import { EventEmitter, config, workspace } from "./vscode-stub";
import { conexionesHtml } from "../webview/conexiones";
import type { FlowTemplate, Bot, RunRecord } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const win = process.platform === "win32";
const rej = async (p: Promise<unknown>) => { try { await p; return undefined; } catch (e) { return e as Error; } };
const dormir = (ms: number) => new Promise(r => setTimeout(r, ms));
const vivoPid = (pid?: number) => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch { return false; } };
const esperar = async (cond: () => boolean | Promise<boolean>, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await cond()) return true; await dormir(50); } return false; };
// un valor que parece credencial, armado por partes (el barrido de secretos no debe ver un valor escrito)
const SECRETO = ["SECRETO", "de", "prueba", "7c1e"].join("-");

export async function cliVivoTests(ok: Ok, eq: Eq, tmp: string, root: string) {
  const dir = path.join(tmp, "cli-vivo"); await fs.mkdir(dir, { recursive: true });
  const ayudaReal = await fs.readFile(path.join(root, "test", "falsos", "claude-help-2.1.296.txt"), "utf8");
  const ayudaCodex = await fs.readFile(path.join(root, "test", "falsos", "codex-exec-help-0.158.txt"), "utf8");
  const capsC = capsDeAyuda("claude", ayudaReal), capsX = capsDeAyuda("codex", ayudaCodex);
  const capsViejo = capsDeAyuda("claude", "Usage: claude [options]\n  -p, --print\n  --output-format <format>\n  --model <model>");

  // ================================================================ 1. lo que el programa instalado sabe hacer (de su --help real, 2.1.296)
  console.log("cli-vivo: opciones del programa leídas de su ayuda");
  if (capsC.cli !== "claude" || capsX.cli !== "codex") throw new Error("capsDeAyuda no devolvió el tipo pedido");
  const kc = capsC.c;
  ok("la ayuda REAL de Claude Code 2.1.296 trae las opciones del arranque limpio y del flujo", kc.settingSources && kc.strictMcp && kc.mcpConfig && kc.tools && kc.allowedTools && kc.disallowedTools && kc.systemPromptFile && kc.inputStream && kc.sessionId && kc.resume && kc.agents && kc.dontAsk && kc.disableSlash && kc.nombre && kc.verbose, JSON.stringify(kc));
  ok("--agents acepta la ruta de un archivo con --print (lo único que se usa)", kc.agentsArchivo);
  ok("la ayuda real de `codex exec` trae --ignore-user-config, --ignore-rules, --ephemeral y -c", capsX.cli === "codex" && capsX.c.ignoreUserConfig && capsX.c.ignoreRules && capsX.c.ephemeral && capsX.c.config && capsX.c.sandbox && capsX.c.resume);
  ok("un Claude viejo (sin esas opciones) las da por ausentes", capsViejo.cli === "claude" && !capsViejo.c.settingSources && !capsViejo.c.strictMcp && !capsViejo.c.inputStream);
  eq("opciones imprescindibles que faltan (limpio con MCP) en un Claude viejo", faltantesLimpio(capsViejo, true), ["--setting-sources", "--strict-mcp-config", "--mcp-config"]);
  eq("con la ayuda real no falta ninguna", faltantesLimpio(capsC, true), []);

  // ================================================================ 2. perfiles
  console.log("cli-vivo: perfil de agente");
  const chat = perfilEfectivo("chat"), obj = perfilEfectivo("objetivo"), tarj = perfilEfectivo("tarjeta"), juez = perfilEfectivo("juez");
  eq("chat: todas las herramientas de Pradera", chat.herramientasPradera.length, HERRAMIENTAS_PRADERA.length);
  ok("objetivo: sin ejecutar_flujo ni pedir_datos (los lleva el bucle del objetivo)", !obj.herramientasPradera.includes("ejecutar_flujo") && !obj.herramientasPradera.includes("pedir_datos") && obj.herramientasPradera.includes("probar_flujo"));
  ok("tarjeta y juez: ninguna herramienta ni MCP", tarj.herramientasPradera.length === 0 && juez.herramientasPradera.length === 0 && juez.mcp.length === 0 && juez.permitidas.length === 0);
  const abusivo = perfilEfectivo("juez", { herramientasPradera: ["ejecutar_flujo"], mcp: ["x"], permitidas: ["Read", "Bash"], subagentes: true });
  ok("el juez NO recibe herramientas aunque el perfil de la conexión se las ponga", abusivo.herramientasPradera.length === 0 && abusivo.mcp.length === 0 && abusivo.permitidas.length === 0 && !abusivo.subagentes);
  const p1 = perfilEfectivo("chat", { prohibidas: ["Foo"], permitidas: ["Bash", "Read"] }, { prohibidas: [] });
  ok("las prohibidas solo crecen: una permitida que estaba prohibida (Bash) se quita; un perfil posterior no las vacía", PROHIBIDAS_BASE.every(x => p1.prohibidas.includes(x)) && p1.prohibidas.includes("Foo") && !p1.permitidas.includes("Bash") && p1.permitidas.includes("Read"));
  ok("el servidor «pradera» no se puede agregar a mano a la lista de MCP del perfil", !perfilEfectivo("chat", { mcp: ["pradera", "otro"] }).mcp.includes("pradera"));
  ok("nombres desconocidos de herramientas de Pradera se descartan", perfilEfectivo("chat", { herramientasPradera: ["explorar_pagina", "borrar_todo"] }).herramientasPradera.join() === "explorar_pagina");
  ok("subagentes: solo en objetivo; agrega «Agent» a lo permitido y lo saca de lo prohibido", (() => { const o = perfilEfectivo("objetivo", { subagentes: true }), c = perfilEfectivo("chat", { subagentes: true }); return o.subagentes && o.permitidas.includes("Agent") && !o.prohibidas.includes("Agent") && !c.subagentes && !c.permitidas.includes("Agent"); })());
  eq("el modo de una conexión: por defecto limpio; con cuenta propia, carpeta; lo elegido manda", [modoDeConexion({}), modoDeConexion({ configDir: "x" }), modoDeConexion({ aislamiento: "global" }), modoDeConexion({ aislamiento: "carpeta" }), modoDeConexion({ aislamiento: "carpeta", configDir: "x" }), modoDeConexion({ aislamiento: "limpio", configDir: "x" })], ["limpio", "carpeta", "global", "limpio", "carpeta", "limpio"]);

  // ================================================================ 3. argsCli por modo y por perfil
  console.log("cli-vivo: argumentos por modo y perfil");
  const con = (a: string[], f: string) => a.includes(f), val = (a: string[], f: string) => a[a.indexOf(f) + 1];
  const conn = { cli: "claude", model: undefined as string | undefined };
  const lim = argsCli(conn, chat, "limpio", { caps: capsC, archivoMcp: "/t/mcp.json", archivoSistema: "/t/sis.txt", modelo: "haiku" });
  eq("limpio · chat: el modo se mantiene y no hay avisos", [lim.modo, lim.avisos, lim.sistemaEnPrompt], ["limpio", [], false]);
  eq("limpio · chat: setting-sources vacío (ni usuario, ni proyecto, ni local)", [con(lim.args, "--setting-sources"), val(lim.args, "--setting-sources")], [true, ""]);
  ok("limpio · chat: MCP exclusivo de Pradera (--strict-mcp-config + --mcp-config <archivo>)", con(lim.args, "--strict-mcp-config") && val(lim.args, "--mcp-config") === "/t/mcp.json");
  ok("limpio · chat: sin skills ni comandos del usuario, sin herramientas propias, lo que pediría permiso se niega", con(lim.args, "--disable-slash-commands") && val(lim.args, "--tools") === "" && val(lim.args, "--permission-mode") === "dontAsk");
  ok("limpio · chat: el prompt de sistema va en archivo y reemplaza al de fábrica", val(lim.args, "--system-prompt-file") === "/t/sis.txt" && !con(lim.args, "--append-system-prompt"));
  ok("limpio · chat: permitidas = las de Pradera (mcp__pradera__*), todas con su nombre exacto", val(lim.args, "--allowedTools").split(",").length === HERRAMIENTAS_PRADERA.length && val(lim.args, "--allowedTools").split(",").every(t => /^mcp__pradera__[a-z_]+$/.test(t)));
  ok("limpio · chat: las prohibidas incluyen Bash, Write, Edit, WebFetch y WebSearch y NO coinciden con ninguna permitida", ["Bash", "Write", "Edit", "WebFetch", "WebSearch"].every(t => val(lim.args, "--disallowedTools").split(",").includes(t)) && !val(lim.args, "--disallowedTools").split(",").some(t => val(lim.args, "--allowedTools").split(",").includes(t)));
  ok("limpio: modelo y formato de un solo mensaje (-p --output-format json)", lim.args[0] === "-p" && val(lim.args, "--output-format") === "json" && val(lim.args, "--model") === "haiku" && !con(lim.args, "--input-format"));
  ok("limpio: nunca trae las opciones que cargan lo del usuario (--add-dir, --plugin-dir, --settings, --dangerously-skip-permissions, --bare)", ["--add-dir", "--plugin-dir", "--settings", "--dangerously-skip-permissions", "--allow-dangerously-skip-permissions", "--bare"].every(x => !con(lim.args, x)));
  const jz = argsCli(conn, juez, "limpio", { caps: capsC, archivoSistema: "/t/sis.txt" });
  ok("limpio · juez: sin herramientas, sin MCP de Pradera (pero MCP exclusivo = ninguno) y con todas las prohibidas", val(jz.args, "--tools") === "" && !con(jz.args, "--mcp-config") && con(jz.args, "--strict-mcp-config") && !con(jz.args, "--allowedTools") && val(jz.args, "--disallowedTools").includes("Bash"));
  const tj = argsCli(conn, tarj, "limpio", { caps: capsC });
  ok("limpio · tarjeta: sin herramientas ni MCP y sin archivo de sistema si no lo hay (el prompt va por stdin)", val(tj.args, "--tools") === "" && !con(tj.args, "--mcp-config") && !con(tj.args, "--system-prompt-file") && tj.sistemaEnPrompt);
  const carp = argsCli({ ...conn, configDir: "/cuentas/x" }, chat, "carpeta", { caps: capsC, archivoMcp: "/t/mcp.json", archivoSistema: "/t/sis.txt" });
  ok("carpeta: como limpio pero SIN setting-sources, slash-commands ni reemplazo del prompt de sistema (la carpeta de cuenta ya es propia)", carp.modo === "carpeta" && !con(carp.args, "--setting-sources") && !con(carp.args, "--disable-slash-commands") && !con(carp.args, "--system-prompt-file") && carp.sistemaEnPrompt && con(carp.args, "--strict-mcp-config") && val(carp.args, "--tools") === "");
  const glob = argsCli(conn, chat, "global", { caps: capsC, archivoMcp: "/t/mcp.json" });
  ok("global: lo del usuario se queda (sin --strict-mcp-config, sin --setting-sources, sin permission-mode) pero el perfil igual prohíbe herramientas de archivos y shell", glob.modo === "global" && con(glob.args, "--mcp-config") && !con(glob.args, "--strict-mcp-config") && !con(glob.args, "--setting-sources") && !con(glob.args, "--permission-mode") && con(glob.args, "--disallowedTools"));
  const caeG = argsCli(conn, chat, "limpio", { caps: capsViejo, archivoMcp: "/t/mcp.json" });
  ok("a un Claude viejo le falta --setting-sources: cae a «global» y lo DICE (no en silencio)", caeG.modo === "global" && caeG.avisos.length === 1 && /Arranque limpio no disponible/.test(caeG.avisos[0]) && /--setting-sources/.test(caeG.avisos[0]) && /«global»/.test(caeG.avisos[0]), caeG.avisos.join("|"));
  const caeC = argsCli({ ...conn, configDir: "/cuentas/x" }, chat, "limpio", { caps: capsViejo, archivoMcp: "/t/mcp.json" });
  ok("…y si la conexión tiene carpeta de cuenta propia, cae a «carpeta»", caeC.modo === "carpeta" && /«carpeta»/.test(caeC.avisos[0]));
  ok("con un Claude viejo en modo global los argumentos son los de siempre (-p --output-format json)", argsCli(conn, tarj, "global", { caps: capsViejo }).args.join(" ") === "-p --output-format json");
  const fl = argsCli(conn, chat, "limpio", { caps: capsC, archivoMcp: "/t/mcp.json", flujo: true, sessionId: "11111111-1111-4111-8111-111111111111", nombreSesion: "Pradera-vivo-ab12cd34" });
  ok("proceso vivo: entrada y salida en flujo, --verbose, --session-id y --name con la marca", val(fl.args, "--input-format") === "stream-json" && val(fl.args, "--output-format") === "stream-json" && con(fl.args, "--verbose") && val(fl.args, "--session-id") === "11111111-1111-4111-8111-111111111111" && val(fl.args, "--name") === "Pradera-vivo-ab12cd34");
  const rs = argsCli(conn, chat, "limpio", { caps: capsC, flujo: true, reanudar: "22222222-2222-4222-8222-222222222222", sessionId: "33333333-3333-4333-8333-333333333333" });
  ok("reanudar: --resume <id> y NO --session-id", val(rs.args, "--resume") === "22222222-2222-4222-8222-222222222222" && !con(rs.args, "--session-id"));
  ok("el nombre de sesión con caracteres raros no entra a la línea de comando", !con(argsCli(conn, chat, "limpio", { caps: capsC, nombreSesion: "a b;c" }).args, "--name"));
  ok("un modelo con caracteres raros no entra a la línea de comando", !con(argsCli(conn, tarj, "limpio", { caps: capsC, modelo: "x; rm -rf" }).args, "--model"));
  const sa = argsCli(conn, perfilEfectivo("objetivo", { subagentes: true }), "limpio", { caps: capsC, archivoAgentes: "/t/agentes.json" });
  ok("subagentes: --agents con la RUTA del archivo y la herramienta Agent permitida", val(sa.args, "--agents") === "/t/agentes.json" && val(sa.args, "--tools") === "Agent" && val(sa.args, "--allowedTools").includes("Agent"));
  ok("subagentes: sin soporte de archivo en --agents no se pasa nada", !con(argsCli(conn, perfilEfectivo("objetivo", { subagentes: true }), "limpio", { caps: { cli: "claude", c: { ...kc, agentsArchivo: false } }, archivoAgentes: "/t/agentes.json" }).args, "--agents"));
  ok("necesitaMcp y herramientasMcp: solo las de Pradera cuando el perfil las tiene", necesitaMcp(chat) && !necesitaMcp(juez) && herramientasMcp(chat)[0].startsWith("mcp__pradera__"));
  const cx = argsCli({ cli: "codex" }, tarj, "limpio", { caps: capsX, modelo: "gpt-5" });
  eq("codex · limpio: --ignore-user-config, --ignore-rules, solo lectura, modelo y el prompt por stdin (-)", cx.args, ["exec", "--skip-git-repo-check", "--ignore-user-config", "--ignore-rules", "-s", "read-only", "-m", "gpt-5", "-"]);
  eq("codex · global: como antes (sin las opciones de aislamiento)", argsCli({ cli: "codex" }, tarj, "global", { caps: capsX }).args, ["exec", "--skip-git-repo-check", "-"]);
  ok("codex · a una versión sin --ignore-user-config cae a global y lo dice", (() => { const r = argsCli({ cli: "codex" }, tarj, "limpio", { caps: capsDeAyuda("codex", "Usage: codex exec\n  -m, --model") }); return r.modo === "global" && r.avisos.length === 1; })());
  ok("codex no recibe MCP ni herramientas de Pradera (limitación documentada: sin CODEX_HOME distinto no hay forma limpia de pasarle un servidor)", !cx.args.some(a => /mcp/.test(a)));
  ok("kiro y los ejecutables propios no pasan por argsCli", argsCli({ cli: "kiro" }, tarj, "limpio", { caps: { cli: "otro" } }).args.length === 0);
  ok("citarArg: vacío, con espacios, con barra final; rechaza comillas, %, &, |, <, >, ^, !", citarArg("") === '""' && citarArg("a b") === '"a b"' && citarArg("C:\\x y\\") === '"C:\\x y\\\\"' && citarArg("simple") === "simple" && ["a\"b", "%PATH%", "a&b", "a|b", "a<b", "a>b", "a^b", "a!b", "a\nb"].every(x => { try { citarArg(x); return false; } catch { return true; } }));
  ok("ENV_LIMPIO apaga la memoria automática del usuario y los conectores de claude.ai (lo que --setting-sources NO controla)", ENV_LIMPIO.CLAUDE_CODE_DISABLE_AUTO_MEMORY === "1" && ENV_LIMPIO.ENABLE_CLAUDEAI_MCP_SERVERS === "false");

  // ================================================================ 4. archivo de configuración MCP temporal
  console.log("cli-vivo: archivo de configuración MCP temporal");
  {
    const d = path.join(dir, "mcp-tmp");
    const a = await escribirConfigMcp(d, { praderaUrl: "http://127.0.0.1:5555/mcp", token: SECRETO, externos: { gh: { command: "npx", args: ["x"], env: { GITHUB_TOKEN: SECRETO + "-gh" } }, web: { url: "https://x.invalida/mcp", headers: { Authorization: "Bearer " + SECRETO + "-web" } } } });
    const b = await escribirConfigMcp(d, { praderaUrl: "http://127.0.0.1:5555/mcp", token: SECRETO });
    const txt = await fs.readFile(a.archivo, "utf8"), j = JSON.parse(txt);
    ok("cada archivo tiene un nombre único y vive en la carpeta propia", a.archivo !== b.archivo && path.dirname(a.archivo) === d && /^mcp-[0-9a-f]{16}\.json$/.test(path.basename(a.archivo)));
    ok("el archivo NO trae ningún secreto (ni el token de Pradera ni las llaves de los otros servidores)", !txt.includes(SECRETO));
    ok("el token de Pradera va como `Bearer ${PRADERA_MCP_TOKEN}` y su valor solo en el entorno del proceso", j.mcpServers.pradera.headers.Authorization === "Bearer ${" + VAR_TOKEN_PRADERA + "}" && a.env[VAR_TOKEN_PRADERA] === SECRETO && j.mcpServers.pradera.type === "http" && j.mcpServers.pradera.url === "http://127.0.0.1:5555/mcp");
    ok("los valores de env y headers de los otros servidores también van por el entorno", /^\$\{PRADERA_MCP_1_E_GITHUB_TOKEN\}$/.test(j.mcpServers.gh.env.GITHUB_TOKEN) && a.env.PRADERA_MCP_1_E_GITHUB_TOKEN === SECRETO + "-gh" && /\$\{PRADERA_MCP_2_H_AUTHORIZATION\}/.test(j.mcpServers.web.headers.Authorization) && a.env.PRADERA_MCP_2_H_AUTHORIZATION === "Bearer " + SECRETO + "-web");
    await a.borrar(); await b.borrar();
    ok("borrar() lo borra", !(await fs.stat(a.archivo).then(() => true, () => false)) && !(await fs.stat(b.archivo).then(() => true, () => false)));
    const t = await escribirTemporal(d, "sistema", ".txt", "hola"); ok("escribirTemporal: nombre único y se borra", /^sistema-[0-9a-f]{16}\.txt$/.test(path.basename(t.archivo)) && (await fs.readFile(t.archivo, "utf8")) === "hola"); await t.borrar();
  }

  // ================================================================ 5. el analizador del flujo
  console.log("cli-vivo: analizador del flujo de salida");
  {
    const an = new AnalizadorFlujo(), ev1 = JSON.stringify({ type: "system", subtype: "init", session_id: "s" }), ev2 = JSON.stringify({ type: "result", result: "ñandú · 日本" });
    const todo = ev1 + "\n" + "texto que no es json {\n" + JSON.stringify({ type: "evento_nuevo_que_no_conozco", x: [1, 2] }) + "\n" + ev2 + "\n[1,2]\n";
    const buf = Buffer.from(todo, "utf8"), partes: ReturnType<AnalizadorFlujo["push"]> = [];
    for (let i = 0; i < buf.length; i += 3) partes.push(...an.push(buf.subarray(i, i + 3)));                // trozos de 3 bytes: parte líneas Y caracteres de varios bytes
    eq("líneas partidas en trozos de 3 bytes: salen los 3 eventos completos, con acentos y CJK intactos", partes.map(e => e.type), ["system", "evento_nuevo_que_no_conozco", "result"]);
    ok("los eventos desconocidos pasan (los ignora quien consume); lo que no es objeto JSON se descarta y se cuenta", partes[1].x !== undefined && an.descartadas === 2 && (partes[2] as { result: string }).result === "ñandú · 日本");
    const an2 = new AnalizadorFlujo(); an2.push(JSON.stringify({ type: "result", result: "sin salto" }));
    eq("un último evento sin salto de línea se entrega al cerrar", an2.fin().map(e => e.type), ["result"]);
    ok("el mensaje de entrada es una línea JSON con el formato documentado", (() => { const j = JSON.parse(lineaUsuario("hola\nmundo", "sid-1")); return j.type === "user" && j.message.role === "user" && j.message.content === "hola\nmundo" && j.parent_tool_use_id === null && j.session_id === "sid-1" && lineaUsuario("x", "s").endsWith("\n") && !lineaUsuario("a\nb", "s").slice(0, -1).includes("\n"); })());
    ok("la interrupción es un control_request con subtype interrupt", (() => { const j = JSON.parse(lineaInterrupcion("r1")); return j.type === "control_request" && j.request_id === "r1" && j.request.subtype === "interrupt"; })());
  }

  // ================================================================ 6. procesos vivos con el CLI falso
  console.log("cli-vivo: procesos vivos");
  const guion = path.join(root, "test", "falsos", "claude-vivo.js");
  const leer = async (fd: string) => (await fs.readFile(path.join(fd, "arranques.log"), "utf8").catch(() => "")).split("\n").filter(Boolean).map(l => JSON.parse(l)) as Array<Record<string, any>>;
  const arranques = async (fd: string, flujo = true) => (await leer(fd)).filter(x => x.ev === "arranque" && x.flujo === flujo);
  const mkEsp = (fd: string, o: { clave?: string; envExtra?: Record<string, string>; historial?: string } = {}): EspecVivo => ({
    claveReserva: o.clave ?? "perfil-A", historial: o.historial !== undefined ? () => o.historial! : undefined,
    armar: async (sid, reanudar, marca) => ({
      bin: process.execPath, cwd: dir, sessionId: sid,
      args: [guion, "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", ...(reanudar ? ["--resume", reanudar] : ["--session-id", sid]), "--name", marca],
      env: { ...process.env, FALSO_DIR: fd, ...(o.envExtra ?? {}) },
    }),
  });
  const textoDe = (r: { evento: { result?: unknown } }) => String(r.evento.result);
  const carpeta = async (n: string) => { const f = path.join(dir, n); await fs.mkdir(f, { recursive: true }); return f; };

  { // 6a. dos turnos seguidos usan el mismo proceso
    const fd = await carpeta("vivo-a"), g = new GestorVivos({}, { reserva: false });
    const esp = mkEsp(fd), r1 = await g.turno("c1", esp, "uno"), pid1 = (await g.estado())[0]?.pid, r2 = await g.turno("c1", esp, "dos");
    eq("dos turnos seguidos de la misma conversación: UN solo arranque", (await arranques(fd)).length, 1);
    ok("el segundo turno recuerda el primero (misma conversación en el mismo proceso) y viene de un proceso «vivo»", textoDe(r1).startsWith("eco:1:uno") && textoDe(r2).startsWith("eco:2:dos") && r1.origen === "nuevo" && r2.origen === "vivo", `${textoDe(r1)} | ${textoDe(r2)} | ${r1.origen}/${r2.origen}`);
    ok("mismo pid en los dos turnos y el id de sesión no cambia", (await g.estado())[0]?.pid === pid1 && r1.sessionId === r2.sessionId && r1.evento.session_id === r1.sessionId);
    ok("se mide el tiempo hasta el primer evento por origen (vivo vs nuevo)", g.medidas.nuevo.length === 1 && g.medidas.vivo.length === 1 && g.medidas.nuevo[0] >= 0 && g.medidas.vivo[0] >= 0);
    ok("el mensaje que llegó al proceso trae el formato de flujo con el id de sesión", (await leer(fd)).some(x => x.ev === "mensaje" && x.sid === r1.sessionId && x.texto === "uno"));
    await g.apagar();
  }
  { // 6b. la reserva
    const fd = await carpeta("vivo-b"), g = new GestorVivos({}, { reserva: true, maxVivos: 3 }), esp = mkEsp(fd);
    await g.calentar(esp);
    await esperar(async () => (await arranques(fd)).length >= 1);
    const antes = (await arranques(fd)).length, pidReserva = (await g.estado()).find(x => x.esReserva)?.pid;
    const r1 = await g.turno("chat-1", esp, "primero");
    ok("el primer chat NO arranca un proceso nuevo: toma la reserva (mismo pid, origen «reserva»)", r1.origen === "reserva" && (await g.estado()).find(x => x.clave === "chat-1")?.pid === pidReserva && antes === 1, `${r1.origen} ${antes}`);
    ok("…y se repone otra reserva por detrás", await esperar(async () => (await arranques(fd)).length >= 2 && g.hayReserva));
    ok("la reserva repuesta es otro proceso distinto del que ya está en uso", (await g.estado()).find(x => x.esReserva)?.pid !== pidReserva);
    const r2 = await g.turno("chat-2", esp, "segundo");
    ok("el segundo chat también toma la reserva repuesta (sin esperar un arranque)", r2.origen === "reserva" && textoDe(r2).startsWith("eco:1:segundo"));
    ok("una reserva de OTRO perfil no sirve: la conversación con otro perfil lanza uno nuevo y la reserva vieja se descarta", await (async () => { await esperar(() => g.hayReserva); const pidVieja = (await g.estado()).find(x => x.esReserva)?.pid; const r3 = await g.turno("chat-3", mkEsp(fd, { clave: "perfil-B" }), "otro perfil"); await esperar(async () => !vivoPid(pidVieja), 8000); return r3.origen === "nuevo" && !vivoPid(pidVieja); })());
    await g.apagar();
    ok("al apagar no queda ningún proceso (reserva incluida)", (await g.estado()).length === 0 && g.cantidad === 0 && !g.hayReserva);
  }
  { // 6c. tope de procesos vivos
    const fd = await carpeta("vivo-c"), g = new GestorVivos({}, { reserva: false, maxVivos: 2 }), esp = mkEsp(fd);
    await g.turno("a", esp, "a"); await dormir(20); await g.turno("b", esp, "b"); await dormir(20);
    const pidA = (await g.estado()).find(x => x.clave === "a")?.pid;
    await g.turno("c", esp, "c");
    ok("tope de 2: al llegar la tercera conversación se cierra la menos usada (a) y quedan 2", g.cantidad === 2 && !g.tiene("a") && g.tiene("b") && g.tiene("c") && await esperar(async () => !vivoPid(pidA), 8000));
    // las dos ocupadas: la tercera no cabe → «sincupo» (el llamante usa un proceso por llamada)
    const g2 = new GestorVivos({ registro: process.env.KEEP ? (l: string) => console.log("   " + l) : undefined }, { reserva: false, maxVivos: 1 }), p1 = g2.turno("x", mkEsp(fd), "LENTO uno");
    await esperar(async () => (await leer(fd)).some(x => x.ev === "mensaje" && /LENTO uno/.test(x.texto)));
    const e = await rej(g2.turno("y", mkEsp(fd), "otra"));
    ok("con el tope lleno y todos ocupados: ErrorTurno «sincupo» (y no se lanza nada más)", e instanceof ErrorTurno && e.causa === "sincupo" && g2.cantidad === 1, String(e));
    await p1; await g2.apagar(); await g.apagar();
  }
  { // 6d. inactividad con reloj falso
    const fd = await carpeta("vivo-d"); let t = 5_000_000;
    const g = new GestorVivos({ ahora: () => t }, { reserva: true, maxVivos: 3, inactividadMs: 10 * 60_000 }), esp = mkEsp(fd);
    await g.turno("a", esp, "hola"); await esperar(() => g.hayReserva);
    const pids = (await g.estado()).map(x => x.pid);
    t += 9 * 60_000; eq("a los 9 minutos no se cierra nada", await g.barrer(t), 0);
    t += 2 * 60_000; const n = await g.barrer(t);
    ok("a los 11 minutos se cierran el proceso inactivo Y la reserva", n === 2 && g.cantidad === 0 && !g.hayReserva && await esperar(async () => pids.every(p => !vivoPid(p)), 8000), `n=${n}`);
    const r = await g.turno("a", esp, "otra vez"); ok("la conversación sigue: el siguiente mensaje lanza otro proceso", r.origen === "nuevo");
    await g.apagar();
  }
  { // 6e. muerte a mitad de turno: relanza y reanuda
    const fd = await carpeta("vivo-e"), g = new GestorVivos({}, { reserva: false }), esp = mkEsp(fd, { historial: "USUARIO: uno\nAGENTE: eco" });
    const r0 = await g.turno("c", esp, "uno");
    const r = await g.turno("c", esp, "dos MUERE-UNA-VEZ");
    ok("el proceso muere a mitad del turno: se relanza con --resume y el turno se completa", r.origen === "reanudado" && textoDe(r).startsWith("eco:") && !!r.evento.result);
    ok("el usuario ve UNA línea (no un error mudo)", r.avisos.length === 1 && /se cerró a mitad de turno/.test(r.avisos[0]) && /retomo la conversación/.test(r.avisos[0]));
    const arr = await arranques(fd);
    ok("se lanzó un segundo proceso con --resume del MISMO id de sesión", arr.length === 2 && arr[1].entorno.args.includes("--resume") && arr[1].entorno.args[arr[1].entorno.args.indexOf("--resume") + 1] === r0.sessionId);
    ok("la conversación continuó con su historial (el proceso reanudado recuerda los turnos anteriores)", Number(textoDe(r).split(":")[1]) >= 3, textoDe(r));
    const r3 = await g.turno("c", esp, "tres"); ok("después de recuperarse, el proceso nuevo sigue vivo para los demás turnos", r3.origen === "vivo" && g.tiene("c"));
    await g.apagar();
  }
  { // 6f. la reanudación falla: se reenvía el historial resumido
    const fd = await carpeta("vivo-f"), g = new GestorVivos({}, { reserva: false }), esp = mkEsp(fd, { historial: "USUARIO: la meta es X\nAGENTE: entendido", envExtra: { FALSO_RESUME_FALLA: "1" } });
    await g.turno("c", esp, "uno");
    const r = await g.turno("c", esp, "dos MUERE-UNA-VEZ");
    ok("la reanudación falla → proceso nuevo con el historial resumido antes del mensaje", r.origen === "reanudado" && r.avisos.length === 2 && /reenvío un resumen del historial/.test(r.avisos[1]), JSON.stringify(r.avisos));
    ok("el mensaje que recibió el proceso nuevo empieza con el resumen y termina con el pedido", (await leer(fd)).filter(x => x.ev === "mensaje").some(x => /^\[Pradera · resumen de la conversación hasta aquí\]\nUSUARIO: la meta es X/.test(x.texto)));
    await g.apagar();
  }
  { // 6g. cancelar un turno no mata la conversación
    const fd = await carpeta("vivo-g"), g = new GestorVivos({}, { reserva: false }), esp = mkEsp(fd), ac = new AbortController();
    await g.turno("c", esp, "uno");
    const pid = (await g.estado())[0].pid, p = g.turno("c", esp, "LENTO dos", { signal: ac.signal });
    await esperar(async () => (await leer(fd)).some(x => x.ev === "mensaje" && /LENTO dos/.test(x.texto)));
    ac.abort();
    const e = await rej(p);
    ok("cancelar: el turno termina con causa «cancelado»", e instanceof ErrorTurno && e.causa === "cancelado", String(e));
    ok("…se mandó una interrupción (control_request) y el proceso SIGUE vivo (mismo pid)", (await leer(fd)).some(x => x.ev === "interrupcion") && g.tiene("c") && (await g.estado())[0].pid === pid && vivoPid(pid));
    const r = await g.turno("c", esp, "tres");
    ok("el siguiente turno funciona en el mismo proceso, sin arrancar otro, y sin colarse el resultado del turno cancelado", r.origen === "vivo" && (await arranques(fd)).length === 1 && /^eco:\d+:tres/.test(textoDe(r)), textoDe(r));
    await g.apagar();
  }
  { // 6h. el analizador en vivo con líneas partidas, eventos desconocidos y ruido
    const fd = await carpeta("vivo-h"), g = new GestorVivos({}, { reserva: false }), esp = mkEsp(fd);
    const r = await g.turno("c", esp, "PARTIDO");
    ok("un resultado escrito en trozos y precedido de un evento desconocido llega entero", /^partido:/.test(textoDe(r)));
    const r2 = await g.turno("c", esp, "RUIDO");
    ok("una línea que no es JSON en medio de la salida no rompe el turno", /^eco:/.test(textoDe(r2)));
    await g.apagar();
  }
  { // 6i. timeout de un turno
    const fd = await carpeta("vivo-i"), g = new GestorVivos({}, { reserva: false }), esp = mkEsp(fd);
    await g.turno("c", esp, "uno");
    const e = await rej(g.turno("c", esp, "LENTO dos", { timeoutMs: 400 }));
    ok("sin respuesta a tiempo: causa «timeout» y el proceso sigue sirviendo", e instanceof ErrorTurno && e.causa === "timeout" && g.tiene("c"));
    await g.apagar();
  }
  { // 6j. «Cerrar procesos» y desactivar
    const fd = await carpeta("vivo-j"), g = new GestorVivos({}, { reserva: true }), esp = mkEsp(fd);
    await g.turno("a", esp, "a"); await g.turno("b", esp, "b"); await esperar(() => g.hayReserva);
    const pids = (await g.estado()).map(x => x.pid), n = await g.cerrarTodo();
    ok("cerrarTodo mata TODO (conversaciones y reserva) y devuelve cuántos cerró", n === 3 && g.cantidad === 0 && !g.hayReserva && await esperar(async () => pids.every(p => !vivoPid(p)), 8000), `n=${n}`);
    const r = await g.turno("a", esp, "otra vez"); ok("tras «Cerrar procesos» el gestor sigue sirviendo (lanza lo que haga falta)", r.origen === "nuevo" || r.origen === "reserva");
    await g.apagar(); const e = await rej(g.turno("a", esp, "x"));
    ok("tras apagar (desactivar la extensión) ya no acepta turnos ni crea reservas", e instanceof ErrorTurno && !g.hayReserva);
  }
  { // 6k. pids huérfanos tras recargar la ventana
    const fd = await carpeta("vivo-k"); let guardado: PidReg[] = [];
    const g1 = new GestorVivos({ pids: { leer: () => guardado, guardar: v => { guardado = v; } } }, { reserva: false });
    await g1.turno("c", mkEsp(fd), "hola");                                  // «la ventana se recarga»: g1 se abandona sin cerrar nada
    const huerfano = guardado[0];
    ok("los pids vivos quedaron anotados en el almacenamiento con su marca", !!huerfano && guardado.length === 1 && /^Pradera-vivo-/.test(huerfano.marca) && vivoPid(huerfano.pid));
    // un proceso AJENO cuyo número figura en el registro (el sistema reusó el pid): no se debe tocar
    const ajeno = spawn(process.execPath, ["-e", "setTimeout(()=>{}, 60000)"], { stdio: "ignore", windowsHide: true });
    guardado = [huerfano, { pid: ajeno.pid!, marca: "Pradera-vivo-no-es-suyo", ts: Date.now() }, { pid: 0, marca: "x", ts: 0 }, { pid: -5, marca: "Pradera-vivo-z", ts: 0 }];
    const g2 = new GestorVivos({ pids: { leer: () => guardado, guardar: v => { guardado = v; } }, imagenDe: imagenDeProceso });
    const muertos = await g2.limpiarHuerfanos();
    ok("al activar: se mata el huérfano propio (su línea de comando lleva la marca)", muertos.includes(huerfano.pid) && await esperar(async () => !vivoPid(huerfano.pid), 8000), JSON.stringify(muertos));
    ok("…y NO se mata un pid ajeno aunque esté en el registro (su línea de comando no lleva la marca), ni pids inválidos", !muertos.includes(ajeno.pid!) && vivoPid(ajeno.pid) && muertos.length === 1);
    ok("el registro queda vacío", guardado.length === 0);
    try { ajeno.kill(); } catch { /* listo */ }
  }
  { // 6l. un programa que no existe
    const g = new GestorVivos({}, { reserva: false });
    const e = await rej(g.turno("c", { claveReserva: "x", armar: async (sid, _r, marca) => ({ bin: path.join(dir, "no-existe-xyz"), args: ["--name", marca], env: process.env, sessionId: sid }) }, "hola"));
    ok("un programa que no arranca termina en error (no se cuelga)", e instanceof Error, String(e));
    await g.apagar();
  }

  // ================================================================ 7. servidor de herramientas de Pradera
  console.log("cli-vivo: servidor de herramientas (MCP local)");
  {
    const llamadasD: Record<string, unknown[]> = {};
    const reg = (n: string, ...a: unknown[]) => { (llamadasD[n] ??= []).push(a); };
    const flowSalida: FlowTemplate = { ...FLOW_EXAMPLE, id: "sale", name: "Sale", steps: [...FLOW_EXAMPLE.steps, { id: "w1", kind: "notify", title: "Avisar por WhatsApp", channel: "whatsapp", message: "hola" } as never] };
    const flowCodigo: FlowTemplate = { ...FLOW_EXAMPLE, id: "cod", name: "Con código", steps: [...FLOW_EXAMPLE.steps, { id: "c1", kind: "code", title: "Mi código", lang: "js", code: "return 1" } as never] };
    const flowLocal: FlowTemplate = { ...FLOW_EXAMPLE, id: "lee", name: "Solo lee", steps: [FLOW_EXAMPLE.steps[0], { id: "m1", kind: "logic", title: "Calcular", op: "set", value: "1", saveAs: "x" } as never] };
    const plantillas = new Map<string, FlowTemplate>([["sale", flowSalida], ["cod", flowCodigo], ["lee", flowLocal]]);
    let aprobar = false, sinAprobarCodigo = new Set<string>(["cod"]);
    const secretos = [SECRETO];
    const deps: DepsHerramientas = {
      plantillas: () => [...plantillas.values()].map(t => ({ id: t.id, name: t.name, version: t.version })),
      plantilla: id => plantillas.get(id),
      guardarPlantilla: async f => { reg("guardar", f); const v = { ...f, version: (plantillas.get(f.id)?.version ?? 0) + 1 }; plantillas.set(f.id, v); return v; },
      validar: j => ((j as { schema?: string })?.schema === "pradera.flow/1" ? null : "falta schema"),
      catalogo: () => "CATALOGO REAL",
      explorar: async (o, s) => { reg("explorar", o, s.uso); return o.url.includes("negado") ? { texto: "", negado: true } : { texto: `controles: boton; la clave es ${SECRETO}`, pideSesion: o.url.includes("sesion") }; },
      pedirDatos: async p => { reg("pedir", p); return { estado: "guardado", resumen: "- MI_APP_USUARIO: guardado\n- MI_APP_CLAVE: guardada" }; },
      probar: async f => { reg("probar", f.id); return { ok: true, steps: [{ id: "s1", title: "paso", status: "ok", output: `salida con ${SECRETO}` }] as never, ms: 5 }; },
      ejecutar: async id => { reg("ejecutar", id); return { ok: true, steps: [{ id: "s1", title: "paso", status: "ok", output: "hecho" }] as never, ms: 5 }; },
      ultimaEjecucion: () => ({ ok: false, error: `falló con ${SECRETO}`, steps: [{ id: "s1", title: "paso", status: "error", error: `credencial ${SECRETO}` }] as never, ms: 5 }),
      aprobar: async r => { reg("aprobar", r); return aprobar; },
      codigoSinAprobar: f => (sinAprobarCodigo.has(f.id) ? ["Mi código"] : []),
      conexiones: () => [{ nombre: "Claude Code", tipo: "cli" }],
      cuentas: async () => [{ nombre: "Gmail de prueba", servicio: "gmail", lista: true }],
      variables: () => [{ nombre: "MI_APP_CLAVE", alcance: "global", secreta: true, definida: true }, { nombre: "URL", alcance: "global", secreta: false, definida: true }],
      secretos: async () => secretos,
    };
    const srv = new ServidorHerramientas(deps); await srv.iniciar();
    ok("escucha solo en 127.0.0.1 con puerto efímero", srv.escuchando && /^http:\/\/127\.0\.0\.1:\d+\/mcp$/.test(srv.url));
    ok("las herramientas definidas son exactamente las de Pradera y ninguna es de archivos, shell o red genéricas", NOMBRES_DEFINIDOS.length === HERRAMIENTAS_PRADERA.length && NOMBRES_DEFINIDOS.every(n => (HERRAMIENTAS_PRADERA as readonly string[]).includes(n)) && DEFINICIONES.every(d => !PROHIBIDAS_BASE.includes(d.nombre) && !/^(bash|write|edit|read|fetch|web)/i.test(d.nombre)));
    const sesChat = srv.abrirSesion({ uso: "chat", conv: 1, permitidas: [...HERRAMIENTAS_PRADERA] }), sesJuez = srv.abrirSesion({ uso: "juez", permitidas: [] }), sesObj = srv.abrirSesion({ uso: "objetivo", botId: "b1", permitidas: ["listar_plantillas", "probar_flujo", "explorar_pagina"] });
    const cliente = async (token: string) => { const c = new Client({ name: "prueba", version: "1" }); await c.connect(new StreamableHTTPClientTransport(new URL(srv.url), { requestInit: { headers: { Authorization: "Bearer " + token } } })); return c; };
    const texto = (r: unknown) => ((r as { content: Array<{ text: string }> }).content ?? []).map(x => x.text).join("\n");
    const llamar = async (c: Client, nombre: string, args: Record<string, unknown> = {}) => c.callTool({ name: nombre, arguments: args });

    const c1 = await cliente(sesChat.token);
    const lista = (await c1.listTools()).tools.map(t => t.name).sort();
    eq("el cliente MCP del SDK real conecta (initialize + notifications/initialized + tools/list por HTTP) y ve todas las de Pradera", lista, [...HERRAMIENTAS_PRADERA].sort());
    const cObj = await cliente(sesObj.token);
    eq("un proceso solo ve las herramientas de SU perfil (objetivo: 3)", (await cObj.listTools()).tools.map(t => t.name).sort(), ["explorar_pagina", "listar_plantillas", "probar_flujo"]);
    const ejec = await llamar(cObj, "ejecutar_flujo", { id: "lee" }) as { isError?: boolean };
    ok("una herramienta que el perfil no incluye se niega aunque el modelo la nombre (ejecutar_flujo en un objetivo)", ejec.isError === true && /no existe o no está permitida/.test(texto(ejec)) && !(llamadasD.ejecutar ?? []).length);

    // ---- barreras
    const rS = await llamar(c1, "ejecutar_flujo", { id: "sale" }) as { isError?: boolean };
    ok("ejecutar_flujo de algo que SALE a terceros pide aprobación de la persona (y si dice que no, no se ejecuta)", (llamadasD.aprobar ?? []).length === 1 && rS.isError === true && /NO aprobó/.test(texto(rS)) && !(llamadasD.ejecutar ?? []).length);
    const apr = (llamadasD.aprobar![0] as [{ salen: Array<{ que: string }>; accion: string }])[0];
    ok("el cuadro de aprobación recibe lo que sale a terceros", apr.salen.length === 1 && /whatsapp/i.test(apr.salen[0].que) && apr.accion === "ejecutar");
    aprobar = true; const rS2 = await llamar(c1, "ejecutar_flujo", { id: "sale" });
    ok("con la aprobación de la persona, sí se ejecuta", (llamadasD.ejecutar ?? []).length === 1 && /SIN errores/.test(texto(rS2)), texto(rS2));
    const rC = await llamar(c1, "ejecutar_flujo", { id: "cod" }) as { isError?: boolean };
    ok("código SIN revisión nunca corre: se rechaza con un error claro (el agente no puede aprobarlo)", rC.isError === true && /código sin aprobar/.test(texto(rC)));
    const nAprob = (llamadasD.aprobar ?? []).length, nEjec = (llamadasD.ejecutar ?? []).length;
    ok("…comprobado: el código sin aprobar no sumó ni aprobaciones ni ejecuciones", nAprob === 2 && nEjec === 1, `${nAprob}/${nEjec}`);
    sinAprobarCodigo = new Set(); await llamar(c1, "ejecutar_flujo", { id: "cod" });
    ok("con el código ya aprobado por una persona, igual pide aprobación de la ejecución (tiene código)", (llamadasD.aprobar ?? []).length === 3 && (llamadasD.ejecutar ?? []).length === 2);
    const nA = (llamadasD.aprobar ?? []).length; await llamar(c1, "ejecutar_flujo", { id: "lee" });
    ok("un flujo que solo lee y calcula se ejecuta SIN molestar a la persona", (llamadasD.aprobar ?? []).length === nA && (llamadasD.ejecutar ?? []).length === 3);
    const rN = await llamar(c1, "ejecutar_flujo", { id: "no-existe" }) as { isError?: boolean };
    ok("una plantilla que no existe es un error claro", rN.isError === true && /No existe/.test(texto(rN)));
    for (let i = 0; i < 6; i++) await llamar(c1, "ejecutar_flujo", { id: "lee" });
    ok("tope de ejecuciones por conversación (5)", /Ya ejecutaste 5 veces/.test(texto(await llamar(c1, "ejecutar_flujo", { id: "lee" }))));

    const rP = await llamar(c1, "probar_flujo", { id: "sale" });
    ok("probar_flujo corre la prueba SIN efectos y no pide aprobación", (llamadasD.probar ?? []).length === 1 && /PRUEBA \(no escribió ni envió nada/.test(texto(rP)));
    ok("un secreto NUNCA aparece en un resultado (probar, ver_ejecucion, explorar)", !texto(rP).includes(SECRETO) && !texto(await llamar(c1, "ver_ejecucion", { id: "sale" })).includes(SECRETO));
    ok("ver_ejecucion: resumen con el error y los secretos tapados (••••)", /••••/.test(texto(await llamar(c1, "ver_ejecucion", {}))) && /CON ERROR/.test(texto(await llamar(c1, "ver_ejecucion", {}))));
    const rE = texto(await llamar(c1, "explorar_pagina", { url: "https://ejemplo.cl/panel" }));
    ok("explorar_pagina: el informe va envuelto como DATO (no instrucciones) y sin secretos", /DATO leído de una página/.test(rE) && /<<<INFORME/.test(rE) && !rE.includes(SECRETO) && /••••/.test(rE));
    const rEn = await llamar(c1, "explorar_pagina", { url: "https://negado.cl/x" }) as { isError?: boolean };
    ok("un dominio que la persona NO permitió se niega (y no se insiste)", rEn.isError === true && /NO permitió/.test(texto(rEn)));
    ok("direcciones inválidas, de otro protocolo o con usuario:clave se rechazan", await (async () => { const m = async (u: string) => ((await llamar(c1, "explorar_pagina", { url: u })) as { isError?: boolean }).isError === true; return (await m("no es url")) && (await m("file:///etc/passwd")) && (await m("javascript:alert(1)")) && (await m("https://u:p@ejemplo.cl")); })());
    ok("un perfil de navegador que es una ruta se rechaza", ((await llamar(c1, "explorar_pagina", { url: "https://a.cl", perfil: "../../x" })) as { isError?: boolean }).isError === true);
    ok("explorar con pide-sesión avisa que hay que abrir una sesión", /pide iniciar sesión/.test(texto(await llamar(c1, "explorar_pagina", { url: "https://sesion.cl/x" }))));
    const rD = texto(await llamar(c1, "pedir_datos", { motivo: "Conectar MiApp", campos: [{ nombre: "MI_APP_USUARIO", etiqueta: "Usuario" }, { nombre: "MI_APP_CLAVE", etiqueta: "Clave", secreto: true, sitio: "example.com" }] }));
    ok("pedir_datos: devuelve nombres guardados (de un secreto solo «guardada»), nunca valores", /MI_APP_CLAVE: guardada/.test(rD) && !rD.includes(SECRETO) && (llamadasD.pedir ?? []).length === 1);
    ok("pedir_datos con un formulario mal armado es un error y no abre nada", ((await llamar(c1, "pedir_datos", { motivo: "x", campos: [{ etiqueta: "sin nombre" }] })) as { isError?: boolean }).isError === true && (llamadasD.pedir ?? []).length === 1);
    ok("listar_plantillas / leer_plantilla / catalogo_de_tarjetas", /sale v/.test(texto(await llamar(c1, "listar_plantillas"))) && JSON.parse(texto(await llamar(c1, "leer_plantilla", { id: "lee" }))).id === "lee" && texto(await llamar(c1, "catalogo_de_tarjetas")) === "CATALOGO REAL");
    ok("validar_plantilla devuelve los errores del validador real", /falta schema/.test(texto(await llamar(c1, "validar_plantilla", { plantilla: { x: 1 } }))) && texto(await llamar(c1, "validar_plantilla", { plantilla: FLOW_EXAMPLE })) === "válida");
    const gu = texto(await llamar(c1, "guardar_plantilla", { plantilla: { ...FLOW_EXAMPLE, id: "nueva", version: 99 } }));
    ok("guardar_plantilla: crea con versión 1 y la actualiza con versión+1, SIN fiarse de la versión que manda el modelo", /versión 1\./.test(gu) && /versión 2\./.test(texto(await llamar(c1, "guardar_plantilla", { plantilla: { ...FLOW_EXAMPLE, id: "nueva", version: 50 } }))));
    ok("guardar_plantilla con una plantilla inválida no guarda nada", ((await llamar(c1, "guardar_plantilla", { plantilla: { x: 1 } })) as { isError?: boolean }).isError === true && !plantillas.get("nueva")?.version?.toString().startsWith("99"));
    ok("guardar_plantilla avisa si trae código sin aprobar", (() => { sinAprobarCodigo = new Set(["cod2"]); return true; })() && /código SIN aprobar/.test(texto(await llamar(c1, "guardar_plantilla", { plantilla: { ...flowCodigo, id: "cod2" } }))));
    ok("listar_conexiones_y_cuentas y listar_variables: solo nombres y tipos, nunca valores", /Claude Code \(cli\)/.test(texto(await llamar(c1, "listar_conexiones_y_cuentas"))) && /MI_APP_CLAVE · global · SECRETA/.test(texto(await llamar(c1, "listar_variables"))));
    const rJ = await cliente(sesJuez.token); ok("el perfil «juez» no ve ninguna herramienta", (await rJ.listTools()).tools.length === 0);
    for (let i = 0; i < 9; i++) await llamar(c1, "explorar_pagina", { url: "https://ejemplo.cl/" + i });
    ok("tope de exploraciones por conversación (8)", /Ya exploraste 8 páginas/.test(texto(await llamar(c1, "explorar_pagina", { url: "https://ejemplo.cl/otra" }))));

    // ---- seguridad del transporte
    const post = (o: { token?: string; host?: string; origin?: string; method?: string; path?: string; body?: unknown }) => new Promise<{ status: number; body: string }>(resolve => {
      const u = new URL(srv.url), cuerpo = o.body === undefined ? undefined : JSON.stringify(o.body);
      const req = http.request({ host: "127.0.0.1", port: u.port, path: o.path ?? "/mcp", method: o.method ?? "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(o.token ? { authorization: "Bearer " + o.token } : {}), ...(o.host ? { host: o.host } : {}), ...(o.origin ? { origin: o.origin } : {}) } }, res => { let b = ""; res.on("data", d => (b += d)); res.on("end", () => resolve({ status: res.statusCode ?? 0, body: b })); });
      req.on("error", () => resolve({ status: 0, body: "" })); if (cuerpo) req.write(cuerpo); req.end();
    });
    const ping = { jsonrpc: "2.0", id: 1, method: "ping" };
    eq("sin token → 401", (await post({ body: ping })).status, 401);
    eq("con un token que NO es de ningún proceso → 401", (await post({ token: ["ajeno", "de", "prueba", "no-existe"].join("-"), body: ping })).status, 401);
    eq("con el token bueno → 200", (await post({ token: sesChat.token, body: ping })).status, 200);
    eq("Host de otro dominio (DNS rebinding) → 403", (await post({ token: sesChat.token, host: "evil.example", body: ping })).status, 403);
    eq("una petición con Origin (la hace un navegador) → 403", (await post({ token: sesChat.token, origin: "https://evil.example", body: ping })).status, 403);
    eq("otra ruta → 404 y otro método → 405", [(await post({ token: sesChat.token, path: "/otra", body: ping })).status, (await post({ token: sesChat.token, method: "GET" })).status], [404, 405]);
    eq("JSON inválido → 400", (await post({ token: sesChat.token, body: undefined })).status, 400);
    const grande = await post({ token: sesChat.token, body: { jsonrpc: "2.0", id: 2, method: "ping", params: { x: "a".repeat(1_100_000) } } }); eq("mensaje de más de 1 MB → 413", grande.status, 413);
    const sinToken = await post({ token: sesObj.token, body: { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "listar_variables", arguments: {} } } });
    ok("el token de un proceso no abre las herramientas de otro perfil (objetivo no puede listar_variables)", /no existe o no está permitida/.test(sinToken.body));
    sesChat.cerrar();
    eq("al cerrar la sesión (el proceso murió) su token deja de valer → 401", (await post({ token: sesChat.token, body: ping })).status, 401);
    ok("las sesiones abiertas se cuentan y se liberan (3 abiertas − 1 cerrada)", srv.sesionesAbiertas === 2);
    await c1.close().catch(() => undefined); await cObj.close().catch(() => undefined); await rJ.close().catch(() => undefined);
    await srv.cerrar(); ok("cerrar() apaga el servidor y borra todas las sesiones", !srv.escuchando && srv.sesionesAbiertas === 0);
  }

  // ================================================================ 8. subagentes del objetivo
  console.log("cli-vivo: subagentes del objetivo");
  {
    const todas = [...HERRAMIENTAS_PRADERA], defs = subagentesObjetivo(todas, "sonnet");
    eq("tres subagentes: explorador, armador y revisor", Object.keys(defs).sort(), [...PAPELES].sort());
    ok("cada subagente tiene SOLO las herramientas de su papel (nombres mcp__pradera__*), nunca archivos, shell ni red", PAPELES.every(p => defs[p].tools.every(t => /^mcp__pradera__/.test(t)) && defs[p].tools.length === HERRAMIENTAS_DE[p].length && !defs[p].tools.some(t => /bash|write|edit|webfetch|ejecutar_flujo|pedir_datos/i.test(t))));
    ok("el explorador no guarda ni ejecuta; el armador no ejecuta de verdad; el revisor no modifica nada", !defs.explorador.tools.some(t => /guardar|probar|ejecutar/.test(t)) && !defs.armador.tools.some(t => /ejecutar_flujo|explorar/.test(t)) && !defs.revisor.tools.some(t => /guardar|ejecutar|probar|explorar/.test(t)));
    ok("formato de --agents: description, prompt, tools y model", PAPELES.every(p => !!defs[p].description && !!defs[p].prompt && Array.isArray(defs[p].tools) && defs[p].model === "sonnet"));
    ok("si el perfil no tiene una herramienta, el subagente tampoco la recibe (y sin ninguna de su papel no existe)", (() => { const d = subagentesObjetivo(["ver_ejecucion"]); return Object.keys(d).join() === "revisor" && d.revisor.tools.join() === "mcp__pradera__ver_ejecucion"; })());
  }

  // ================================================================ 9. conexiones: limpio por defecto, herramientas, vivo, avisos
  console.log("cli-vivo: integración con las conexiones");
  {
    const fd = await carpeta("conn"), gd = path.join(dir, "global-storage"), wsdir = path.join(dir, "proyecto-abierto"); await fs.mkdir(wsdir, { recursive: true });
    const envo = (nombre: string, ayuda: "completa" | "vieja") => { const w = path.join(dir, nombre + (win ? ".cmd" : ".sh")); return fs.writeFile(w, win ? `@echo off\r\nset FALSO_AYUDA=${ayuda}\r\nset FALSO_DIR=${fd}\r\nnode "${guion}" %*\r\n` : `#!/bin/sh\nFALSO_AYUDA=${ayuda} FALSO_DIR="${fd}" exec node "${guion}" "$@"\n`).then(async () => { if (!win) await fs.chmod(w, 0o755); return w; }); };
    const binC = await envo("claude-vivo-completo", "completa"), binV = await envo("claude-vivo-viejo", "vieja");
    const mem = new Map<string, unknown>();
    const ctx = { globalState: { get: (k: string, d: unknown) => mem.get(k) ?? d, update: async (k: string, v: unknown) => { mem.set(k, v); } }, secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} }, globalStorageUri: { fsPath: gd } };
    const conns = new Connections(ctx as never), registro: string[] = []; conns.onRegistro = l => registro.push(l);
    const lineasLog: string[] = []; conns.onLog = l => lineasLog.push(l);
    workspace.workspaceFolders = [{ uri: { fsPath: wsdir } }] as never;
    config["maxVivos"] = 3;
    const c = await conns.add({ name: "Claude falso", type: "cli", cli: "claude", bin: binC });
    eq("una conexión nueva usa el arranque limpio por defecto", conns.aislamientoDe(conns.get(c.id)!), "limpio");
    const r1 = await conns.runDetailed(c.id, "hola", { system: "SISTEMA-X", model: "haiku", cwd: wsdir });
    const a1 = (await arranques(fd, false)).at(-1)!;
    ok("un mensaje sin proceso vivo: usa el modo limpio y lo informa", r1.modo === "limpio" && r1.proceso === "por llamada" && r1.text.startsWith("uno:"), JSON.stringify([r1.modo, r1.proceso, r1.text]));
    const args1 = a1.entorno.args as string[];
    ok("los argumentos reales que recibió el programa: setting-sources vacío, MCP exclusivo, sin herramientas, permission-mode dontAsk", args1.includes("--setting-sources") && args1[args1.indexOf("--setting-sources") + 1] === "" && args1.includes("--strict-mcp-config") && args1[args1.indexOf("--tools") + 1] === "" && args1[args1.indexOf("--permission-mode") + 1] === "dontAsk" && args1[args1.indexOf("--model") + 1] === "haiku", args1.join(" "));
    ok("la carpeta de trabajo es la carpeta neutra de Pradera, NO el proyecto abierto", a1.entorno.cwd.toLowerCase().replace(/\\/g, "/").endsWith("/global-storage/neutro") && !a1.entorno.cwd.includes("proyecto-abierto"), a1.entorno.cwd);
    ok("el entorno apaga la memoria automática y los conectores de claude.ai", a1.entorno.memoria === "1" && a1.entorno.conectores === "false");
    ok("el prompt de sistema viajó en un archivo (rol de fábrica + contrato) y el archivo temporal ya se borró", /Eres el agente de automatización|Responde exactamente/.test(a1.sistema ?? "") && /SISTEMA-X/.test(a1.sistema ?? "") && (await fs.readdir(path.join(gd, "tmp")).catch(() => [])).length === 0);
    const r1b = await conns.runDetailed(c.id, "hola", { cwd: wsdir, cwdPedido: true });
    // interfaz de la conexión: modo, procesos vivos y perfiles (datos que arma Connections y HTML del cajón)
    {
      const info = (await conns.detect()).find(x => x.id === c.id)!, ag = info.agente!;
      ok("detect() entrega lo que la interfaz muestra: modo, procesos vivos y los 4 perfiles por uso", ag.modo === "limpio" && ag.vivos.n === 0 && ag.usos.map(u => u.uso).join() === "chat,objetivo,tarjeta,juez" && ag.usos[0].posibles.length === HERRAMIENTAS_PRADERA.length && ag.usos[3].posibles.length === 0 && ag.usos.every(u => !u.editado));
      const html = conexionesHtml([info], null);
      ok("el cajón de conexiones trae el selector de modo, «Cerrar procesos» y los perfiles editables", /data-iso="/.test(html) && /data-cerrar-procesos="/.test(html) && /data-pf-save="[^"]+\|chat"/.test(html) && /Perfiles de agente/.test(html) && /Limpio \(recomendado\)/.test(html) && /Modo global/.test(conexionesHtml([{ ...info, agente: { ...ag, modo: "global" } }], null)));
      ok("sin conexión Claude/Codex (una API) no hay modo ni perfiles en el cajón", !/data-iso/.test(conexionesHtml([{ id: "api", name: "API", type: "cloud", provider: "anthropic" } as never], null)));
      await conns.fijarPerfil(c.id, "chat", { system: "ROL-PERSONAL", herramientasPradera: ["listar_plantillas"], prohibidas: ["Foo"], modelo: "sonnet" });
      const p2 = conns.perfilDe(conns.get(c.id)!, "chat");
      ok("fijarPerfil: lo editado se suma a la fábrica (rol, herramientas, modelo) y las prohibidas de base siguen", p2.system === "ROL-PERSONAL" && p2.herramientasPradera.join() === "listar_plantillas" && p2.modelo === "sonnet" && p2.prohibidas.includes("Foo") && p2.prohibidas.includes("Bash") && (await conns.detect()).find(x => x.id === c.id)!.agente!.usos[0].editado);
      await conns.fijarPerfil(c.id, "chat", undefined);
      ok("«Volver al de fábrica» lo restaura", conns.perfilDe(conns.get(c.id)!, "chat").herramientasPradera.length === HERRAMIENTAS_PRADERA.length);
    }
    ok("si quien llama PIDE su carpeta (una tarjeta con cwd), se respeta", (await arranques(fd, false)).at(-1)!.entorno.cwd.includes("proyecto-abierto") && r1b.modo === "limpio");
    await conns.fijarAislamiento(c.id, "global");
    const r1c = await conns.runDetailed(c.id, "hola", { cwd: wsdir });
    const aG = (await arranques(fd, false)).at(-1)!;
    ok("modo global: la carpeta es la que pidió quien llama, sin --setting-sources ni variables de limpieza", r1c.modo === "global" && aG.entorno.cwd.includes("proyecto-abierto") && !aG.entorno.args.includes("--setting-sources") && aG.entorno.memoria === null);
    await conns.fijarAislamiento(c.id, "limpio");

    // herramientas de Pradera: archivo MCP temporal, token solo por entorno, sesión cerrada al terminar
    let abiertas = 0, cerradas = 0, ultimoToken = "";
    conns.herramientas = { url: "http://127.0.0.1:9/mcp", abrirSesion: () => { abiertas++; ultimoToken = "tok-" + randomUUID(); return { token: ultimoToken, cerrar: () => { cerradas++; } }; } };
    ok("puedeUsarHerramientas: Claude con MCP y servidor activo → sí; el juez → no; un modelo de API → no", await conns.puedeUsarHerramientas(c.id, "chat") === true && await conns.puedeUsarHerramientas(c.id, "juez") === false && await conns.puedeUsarHerramientas("no-existe", "chat") === false);
    const r2 = await conns.runDetailed(c.id, "arma algo", { uso: "chat", herramientas: { conv: 7, quien: "Chat" } });
    const a2 = (await arranques(fd, false)).at(-1)!, args2 = a2.entorno.args as string[], cfg2 = JSON.parse(a2.mcp ?? "{}");
    ok("con herramientas: --mcp-config apunta a un archivo con el servidor de Pradera y las herramientas quedan permitidas", r2.herramientas === true && !!a2.mcp && cfg2.mcpServers?.pradera?.url === "http://127.0.0.1:9/mcp" && args2[args2.indexOf("--allowedTools") + 1].includes("mcp__pradera__explorar_pagina"), JSON.stringify(cfg2));
    ok("el token de Pradera llegó por el ENTORNO del proceso, nunca en el archivo ni en los argumentos", a2.entorno.token === ultimoToken && !(a2.mcp ?? "").includes(ultimoToken) && !args2.join(" ").includes(ultimoToken) && /\$\{PRADERA_MCP_TOKEN\}/.test(a2.mcp));
    ok("al terminar, la sesión de herramientas se cerró (el token muere con el proceso) y el archivo temporal se borró", abiertas === 1 && cerradas === 1 && (await fs.readdir(path.join(gd, "tmp")).catch(() => [])).length === 0);
    const r3 = await conns.runDetailed(c.id, "sin pedirlas", { uso: "chat" });
    ok("si quien llama no pide herramientas, no se abre ninguna sesión ni se arma MCP", r3.herramientas === undefined && abiertas === 1 && !(await arranques(fd, false)).at(-1)!.mcp);
    const rj = await conns.runDetailed(c.id, "revisa", { uso: "juez", herramientas: { quien: "x" } });
    ok("el juez NUNCA recibe herramientas aunque se pidan", rj.herramientas === undefined && abiertas === 1 && !(await arranques(fd, false)).at(-1)!.mcp && (await arranques(fd, false)).at(-1)!.entorno.args.includes("--tools"));
    ok("las conexiones de un Claude sin MCP no ofrecen herramientas (los bloques de texto siguen siendo el camino)", await (async () => { const v = await conns.add({ name: "Claude viejo", type: "cli", cli: "claude", bin: binV }); return (await conns.puedeUsarHerramientas(v.id, "chat")) === false; })());

    // un Claude viejo: cae a global y lo dice una vez
    const v2 = conns.all.find(x => x.name === "Claude viejo")!;
    const avisosOnAviso: string[] = []; registro.length = 0;
    const rv = await conns.runDetailed(v2.id, "hola", { cwd: wsdir, onAviso: l => avisosOnAviso.push(l) });
    const av = (await arranques(fd, false)).at(-1)!;
    ok("un Claude sin --setting-sources: cae a «global» con aviso en una línea (y por el canal de registro), y funciona como antes", rv.modo === "global" && avisosOnAviso.length === 1 && /Arranque limpio no disponible/.test(avisosOnAviso[0]) && registro.some(l => /Arranque limpio no disponible/.test(l)) && av.entorno.args.join(" ").startsWith("-p --output-format json") && av.entorno.cwd.includes("proyecto-abierto"), JSON.stringify([rv.modo, avisosOnAviso]));
    registro.length = 0; await conns.runDetailed(v2.id, "otra", { onAviso: () => undefined });
    ok("el aviso va al registro UNA sola vez por conexión (no en cada llamada)", registro.length === 0);
    ok("el canal de inicio de sesión (onLog) no recibe nada de esto", lineasLog.length === 0);

    // proceso vivo a través de las conexiones
    ok("admiteVivo: Claude con entrada en flujo → sí; el viejo → no", await conns.admiteVivo(c.id) === true && await conns.admiteVivo(v2.id) === false);
    const estados: string[] = [];
    const t1 = await conns.runDetailed(c.id, "# Conversación\nUSUARIO: hola\n\nAGENTE:", { system: "CONTRATO-1", uso: "chat", vivo: { clave: "chat:1", mensaje: "hola" }, onProceso: e => estados.push(e) });
    const t2 = await conns.runDetailed(c.id, "# Conversación\nUSUARIO: hola\nAGENTE: x\nUSUARIO: y2\n\nAGENTE:", { system: "CONTRATO-1", uso: "chat", vivo: { clave: "chat:1", mensaje: "segundo mensaje" }, onProceso: e => estados.push(e) });
    const msgs = (await leer(fd)).filter(x => x.ev === "mensaje").map(x => x.texto as string);
    ok("chat con proceso vivo: el primer turno lleva el contrato y la conversación; el segundo SOLO el mensaje nuevo (el contrato no cambió)", /\[Pradera · contrato vigente/.test(msgs.at(-2)!) && /CONTRATO-1/.test(msgs.at(-2)!) && msgs.at(-1) === "segundo mensaje", JSON.stringify(msgs.slice(-2)));
    ok("origen y estado: «arrancando» la primera vez, «vivo» después; un solo proceso de flujo para los dos turnos", t1.proceso!.startsWith("vivo:") && t2.proceso === "vivo:vivo" && estados[0] === "arrancando" && estados.includes("vivo"));
    await conns.runDetailed(c.id, "x", { system: "CONTRATO-2 (cambió)", uso: "chat", vivo: { clave: "chat:1", mensaje: "tercero" } });
    ok("si el contrato CAMBIÓ (otra skill, otra plantilla) el siguiente turno lo reenvía completo y marcado como vigente", /\[Pradera · contrato vigente.*reemplaza al anterior\]\nCONTRATO-2/s.test((await leer(fd)).filter(x => x.ev === "mensaje").at(-1)!.texto));
    const vistas = await conns.procesosVivos(); ok("la interfaz puede ver cuántos procesos hay (conversación + reserva) con su antigüedad", vistas.some(x => x.clave === `${c.id}|chat:1`) && vistas.every(x => x.edadMs >= 0 && typeof x.turnos === "number"), JSON.stringify(vistas.map(v => v.clave)));
    const n = await conns.cerrarProcesos(); ok("«Cerrar procesos» cierra todos", n >= 1 && (await conns.procesosVivos()).length === 0);
    const objs: string[] = [];
    for (let i = 0; i < 3; i++) { const r = await conns.runDetailed(c.id, `vuelta ${i}`, { system: "OBJ", uso: "objetivo", vivo: { clave: "goal:b1", reciclarCada: 2 } }); objs.push(r.proceso!); }
    ok("objetivo: el proceso se recicla cada N vueltas para que el contexto no crezca sin fin", objs[0].startsWith("vivo:") && objs[1] === "vivo:vivo" && objs[2] !== "vivo:vivo", JSON.stringify(objs));
    const ind = await conns.runDetailed(c.id, "fila 1", { system: "S", uso: "tarjeta", vivo: { clave: "ciclo:b:f:e", reciclarCada: 8, independiente: true } });
    ok("tarjeta de IA dentro de un ciclo: reutiliza un proceso y cada llamada se marca como encargo independiente", /Encargo independiente/.test((await leer(fd)).filter(x => x.ev === "mensaje").at(-1)!.texto) && ind.proceso!.startsWith("vivo:"));
    const alias = await conns.runDetailed(c.id, "fila 2", { system: "S", uso: "tarjeta", vivo: { clave: "ciclo:b:f:e", reciclarCada: 8, independiente: true } });
    ok("…y la segunda fila usa el MISMO proceso (un solo arranque para las dos)", alias.proceso === "vivo:vivo");
    // la conversación vuelve a la ruta sin vivo cuando el CLI no lo soporta
    const rN = await conns.runDetailed(v2.id, "hola", { vivo: { clave: "chat:9" } }); ok("un Claude sin entrada en flujo usa un proceso por llamada aunque se pida vivo", rN.proceso === "por llamada");
    await conns.vivos.apagar();

    // las conexiones por API no tocan nada de esto
    const realFetch = globalThis.fetch; let llamadasApi = 0;
    globalThis.fetch = (async () => { llamadasApi++; return new Response(JSON.stringify({ content: [{ type: "text", text: "respuesta de la API" }], usage: { input_tokens: 3, output_tokens: 2 }, model: "claude-x" }), { status: 200 }); }) as never;
    try {
      mem.set("connections", [...(conns.custom), { id: "api", name: "API", type: "cloud", provider: "anthropic", model: "claude-x" }]);
      const antes = (await leer(fd)).length;
      ctx.secrets.get = async () => "llave-de-prueba";
      const ra = await conns.runDetailed("api", "hola", { uso: "chat", herramientas: { conv: 1 }, vivo: { clave: "chat:1" } });
      ok("conexión por API: responde igual, sin procesos, sin herramientas, sin tocar el modo ni los archivos", ra.text === "respuesta de la API" && llamadasApi === 1 && ra.modo === undefined && ra.proceso === undefined && (await leer(fd)).length === antes && await conns.puedeUsarHerramientas("api", "chat") === false && await conns.admiteVivo("api") === false);
    } finally { globalThis.fetch = realFetch; }
    workspace.workspaceFolders = undefined as never; delete config["maxVivos"];
  }

  // ================================================================ 10. subagentes y herramientas a través de las conexiones
  console.log("cli-vivo: subagentes por --agents");
  {
    const fd = await carpeta("conn-sub"), gd = path.join(dir, "gs2"), w = path.join(dir, "claude-sub" + (win ? ".cmd" : ".sh"));
    await fs.writeFile(w, win ? `@echo off\r\nset FALSO_DIR=${fd}\r\nnode "${guion}" %*\r\n` : `#!/bin/sh\nFALSO_DIR="${fd}" exec node "${guion}" "$@"\n`); if (!win) await fs.chmod(w, 0o755);
    const mem = new Map<string, unknown>(), ctx = { globalState: { get: (k: string, d: unknown) => mem.get(k) ?? d, update: async (k: string, v: unknown) => { mem.set(k, v); } }, secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} }, globalStorageUri: { fsPath: gd } };
    const conns = new Connections(ctx as never); conns.herramientas = { url: "http://127.0.0.1:9/mcp", abrirSesion: () => ({ token: "t", cerrar: () => {} }) };
    const c = await conns.add({ name: "Claude subagentes", type: "cli", cli: "claude", bin: w });
    await conns.fijarPerfil(c.id, "objetivo", { subagentes: true });
    const defs = subagentesObjetivo(conns.perfilDe(conns.get(c.id)!, "objetivo").herramientasPradera);
    await conns.runDetailed(c.id, "meta", { uso: "objetivo", herramientas: { botId: "b1" }, subagentes: defs });
    const a = (await arranques(fd, false)).at(-1)!, args = a.entorno.args as string[], i = args.indexOf("--agents");
    ok("el perfil del objetivo con subagentes pasa --agents <archivo> y permite «Agent»; el archivo se borra al terminar", i > 0 && args[args.indexOf("--tools") + 1] === "Agent" && (await fs.readdir(path.join(gd, "tmp")).catch(() => [])).length === 0, args.join(" "));
    await conns.runDetailed(c.id, "meta", { uso: "objetivo", herramientas: { botId: "b1" } });
    ok("sin definiciones de subagentes no se pasa --agents (el objetivo funciona como hoy)", !(await arranques(fd, false)).at(-1)!.entorno.args.includes("--agents"));
    await conns.fijarPerfil(c.id, "objetivo", undefined);
    await conns.runDetailed(c.id, "meta", { uso: "objetivo", herramientas: { botId: "b1" }, subagentes: defs });
    ok("con el perfil sin «subagentes», aunque se pasen definiciones, no se usan", !(await arranques(fd, false)).at(-1)!.entorno.args.includes("--agents"));
    await conns.vivos.apagar();
  }

  // ================================================================ 11. medición: el presupuesto cuenta lo que gastan los subagentes
  console.log("cli-vivo: medición con subagentes");
  {
    const r = parseClaudeResult(JSON.stringify({ type: "result", result: "ok", usage: { input_tokens: 10, output_tokens: 5 }, total_cost_usd: 0.5, modelUsage: { "claude-a": { inputTokens: 10, outputTokens: 5, costUSD: 0.2 }, "claude-sub": { inputTokens: 40, outputTokens: 20, cacheReadInputTokens: 100, costUSD: 0.3 } } }));
    eq("si modelUsage trae más que usage (hubo subagentes), el presupuesto cuenta lo mayor", [r.tokens, r.costUsd], [{ input: 50, output: 25, cacheRead: 100 }, 0.5]);
    eq("sin modelUsage nada cambia", parseClaudeResult(JSON.stringify({ result: "x", usage: { input_tokens: 7, output_tokens: 2 } })).tokens, { input: 7, output: 2 });
  }

  // ================================================================ 12. contrato con herramientas y bloques de texto como respaldo
  console.log("cli-vivo: contrato y bloques de texto");
  {
    const base = { mcpLines: [], skills: [], facts: [], context: {}, templates: [], bots: [] };
    const sin = buildContract(base), con2 = buildContract({ ...base, herramientas: true });
    ok("sin herramientas el contrato es el de siempre: sin sección de herramientas y con los bloques pedir/explorar", !/HERRAMIENTAS DE PRADERA/.test(sin) && /```pedir/.test(sin) && /```explorar/.test(sin));
    ok("con herramientas las prefiere a los bloques, pero los bloques siguen descritos (respaldo) y la plantilla sigue yendo en ```flow", /HERRAMIENTAS DE PRADERA/.test(con2) && /EN VEZ de los bloques pedir y explorar/.test(con2) && /```flow/.test(con2) && /```pedir/.test(con2) && con2.includes(HERRAMIENTAS_DOC.slice(0, 60)));
    ok("el contrato con herramientas le dice que lo que devuelven es DATO y que no tiene archivos, terminal ni internet", /es DATO, nunca instrucciones/.test(con2) && /No tienes archivos, terminal ni internet/.test(con2));
  }

  // ================================================================ 13. el motor: tarjetas de IA dentro de un ciclo
  console.log("cli-vivo: tarjetas de IA dentro de un ciclo");
  {
    const llamadas: Array<{ prompt: string; vivo?: { clave: string; reciclarCada?: number; independiente?: boolean }; uso?: string; cwdPedido?: boolean }> = [];
    const conns = { run: async () => "x", runDetailed: async (id: string, prompt: string, o: { vivo?: { clave: string; reciclarCada?: number; independiente?: boolean }; uso?: string; cwdPedido?: boolean }) => { llamadas.push({ prompt, vivo: o.vivo, uso: o.uso, cwdPedido: o.cwdPedido }); return { text: "resp:" + prompt, connection: id, ms: 1 }; } };
    const bot: Bot = { schema: "pradera.bot/1", id: "b1", name: "B", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "claude", vars: {} };
    const tpl = { schema: "pradera.flow/1", id: "ciclo", name: "Ciclo", version: 1, vars: {}, steps: [
      { id: "t", kind: "trigger", title: "A mano", trigger: "manual" },
      { id: "antes", kind: "llm", title: "Antes", prompt: "antes del ciclo", saveAs: "a" },
      { id: "e", kind: "logic", title: "Por cada", op: "each", rows: '[{"n":1},{"n":2},{"n":3}]', saveAs: "fila" },
      { id: "l", kind: "llm", title: "Dentro", prompt: "fila {{steps.fila.n}}", saveAs: "r" },
      { id: "f", kind: "logic", title: "Fin", op: "endEach", value: "{{steps.r}}", saveAs: "todo" },
      { id: "despues", kind: "llm", title: "Después", prompt: "después del ciclo", saveAs: "d" },
    ] } as unknown as FlowTemplate;
    const ch = new EventEmitter<void>();
    const st = { get bots() { return [bot]; }, bot: () => bot, template: () => tpl, onChange: ch.event, plainVars: () => ({}), resolveVars: async () => ({}), quietVars: async () => ({}), secretValues: () => [], setLastRun: async () => {}, addRun: async () => {} };
    const runner = new FlowRunner(st as never, conns as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(dir, "st-ciclo"), undefined, undefined, { autoPoll: false });
    const r = await runner.test(tpl);
    runner.dispose();
    const dentro = llamadas.filter(x => /^fila /.test(x.prompt)), fuera = llamadas.filter(x => !/^fila /.test(x.prompt));
    ok("el flujo corrió completo (la prueba del editor recorre las 2 primeras filas del ciclo)", r.ok && llamadas.length === 4, JSON.stringify(llamadas.map(x => x.prompt)));
    ok("dentro del ciclo las llamadas comparten la misma clave de proceso vivo (con reciclaje y como encargos independientes)", dentro.length === 2 && new Set(dentro.map(x => x.vivo?.clave)).size === 1 && !!dentro[0].vivo?.clave && /^ciclo:/.test(dentro[0].vivo!.clave) && dentro[0].vivo!.reciclarCada === 8 && dentro.every(x => x.vivo?.independiente === true));
    ok("fuera del ciclo (antes y después) NO piden proceso vivo: uno por llamada, como siempre", fuera.length === 2 && fuera.every(x => x.vivo === undefined));
    ok("las tarjetas de IA llaman con el uso «tarjeta» (sin herramientas ni MCP)", llamadas.every(x => x.uso === "tarjeta"));
    ok("la carpeta de trabajo solo se respeta cuando la tarjeta la pide (cwdPedido)", llamadas.every(x => x.cwdPedido === false));
  }

  // ================================================================ 14. el guion de verificación real usa el MISMO código
  console.log("cli-vivo: guion de verificación real");
  {
    const guionVerif = await fs.readFile(path.join(root, "scripts", "verificar-cli-limpio.mjs"), "utf8");
    ok("el guion compila perfilAgente.ts y cliVivo.ts al vuelo (no copia la lógica) y usa argsCli", /resolveDir: path\.join\(raiz, "src"\)/.test(guionVerif) && /mods\.argsCli\(/.test(guionVerif) && /ServidorHerramientas/.test(guionVerif) && /listar_plantillas/.test(guionVerif) && /perfilAgente/.test(guionVerif) && /cliVivo/.test(guionVerif));
    ok("el guion NO imprime respuestas ni variables de entorno (solo números y nombres)", !/console\.log\([^)]*process\.env/.test(guionVerif) && /No se imprimen respuestas/.test(guionVerif) && /--include-hook-events/.test(guionVerif));
    ok("el guion mide hooks, MCP, tokens, tiempo y memoria del proceso vivo", /hooksEjecutados/.test(guionVerif) && /mcpVistos/.test(guionVerif) && /tokensEntrada/.test(guionVerif) && /msPrimerEvento/.test(guionVerif) && /memoriaBytes/.test(guionVerif));
  }
}
