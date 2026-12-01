/**
 * Pruebas del lote 0.21 «conexiones»: sesión propia por conexión CLI (carpeta de cuenta + entorno), «Iniciar sesión», «Probar», error de sesión vencida
 * y modelos cargados al crear la conexión (servicio / de fábrica / escritos a mano). Las llama test/harness.ts.
 * Inicio de sesión SIN terminal (secciones 13-15): extracción y validación de la dirección y del código, guion de BROWSER, flujos de Claude y Codex, cancelar, tiempo agotado, host no permitido,
 * código pegado, versiones sin opciones, estado por `auth status` / `login status` y el panel del webview. Los CLI falsos de ese bloque son test/falsos/claude-login.js y codex-login.js.
 * CLI FALSOS por script (nunca se ejecuta un claude, codex ni kiro de verdad), servidores HTTP locales en 127.0.0.1, sin iniciar sesión en nada,
 * sin gastar cupo y sin tocar ~/.claude, ~/.codex: toda carpeta de cuenta vive bajo el tmp de la prueba.
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as http from "node:http";
import { spawnSync } from "node:child_process";
import { Connections, ConnError, envParaCli, envTerminal, esErrorDeSesion, BUILTIN } from "../src/runner/llm";
import { FlowRunner } from "../src/runner/engine";
import { Store } from "../src/store";
import { cajonesTests } from "./cajones";
import { conexionesHtml, origenLista, modelosHtml, newWiz, estadoHtml, ingresoHtml, ingresoDe, conexionIngreso, cerrarIngreso, olvidarIngresos } from "../webview/conexiones";
import { extraerUrlAuth, extraerCodigoDispositivo, guionNavegador, hostPermitido, hayDirecciones, codigoPegadoValido, pideCodigoPegado, HOSTS_AUTH } from "../src/runner/ingreso";
import { EventEmitter, config, hooks, shown, terminales, workspace, externos, portapapeles, entorno } from "./vscode-stub";
import type { Bot, ConnectionInfo, FlowTemplate, IngresoVista, RunRecord } from "../src/types";
import { modeloBotHtml, kiroNecesitaLista } from "../webview/modeloBot";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const rej = async (p: Promise<unknown>) => { try { await p; return undefined; } catch (e) { return e; } };
const existe = (f: string) => fs.stat(f).then(() => true, () => false);
const win = process.platform === "win32";
// un valor que parece credencial, armado por partes (el barrido de secretos no debe ver un valor escrito)
const CANARIO = ["CANARIO", "credencial", "9f3a"].join("-");

export async function conexionesCliTests(ok: Ok, eq: Eq, tmp: string, root: string) {
  const dir = path.join(tmp, "conexiones-cli"); await fs.mkdir(dir, { recursive: true });

  /** Un CLI falso: un script de node con su envoltorio (.cmd en Windows). */
  const falso = async (nombre: string, js: string) => {
    const f = path.join(dir, `${nombre}.js`); await fs.writeFile(f, `if(process.argv[2]==="--version"){console.log("falso 1.0");process.exit(0);}\n` + js);
    const w = path.join(dir, nombre + (win ? ".cmd" : ".sh"));
    await fs.writeFile(w, win ? `@echo off\r\nnode "${f}" %*\r\n` : `#!/bin/sh\nexec node "${f}" "$@"\n`);
    if (!win) await fs.chmod(w, 0o755);
    return w;
  };
  // imprime, dentro del JSON de `claude -p --output-format json`, el entorno y los argumentos que recibió
  const ECO = `let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const e=process.env,a=process.argv.slice(2);const info={args:a,cfg:e.CLAUDE_CONFIG_DIR??null,codex:e.CODEX_HOME??null,key:e.ANTHROPIC_API_KEY??null,tok:e.ANTHROPIC_AUTH_TOKEN??null,url:e.ANTHROPIC_BASE_URL??null,oauth:e.CLAUDE_CODE_OAUTH_TOKEN??null,openai:e.OPENAI_API_KEY??null,prompt:s.trim()};process.stdout.write(JSON.stringify({type:"result",result:JSON.stringify(info),usage:{input_tokens:1,output_tokens:1}}));});`;
  const EXPIRADO = `process.stdin.resume();process.stdin.on("end",()=>{process.stdout.write(JSON.stringify({type:"result",is_error:true,result:"OAuth session expired · Please run /login"}));process.exit(1);});`;
  const EXPIRADO0 = EXPIRADO.replace("process.exit(1)", "process.exit(0)");
  const CODEX = `const a=process.argv.slice(2);if(a[0]==="debug"&&a[1]==="models"){process.stdout.write("aviso sin llaves\\n"+JSON.stringify({models:[{slug:"gpt-falso-1",display_name:"GPT Falso 1",visibility:"list"},{slug:"gpt-oculto",visibility:"hide"},{slug:"gpt-falso-2",visibility:"list"}]}));process.exit(0);}let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{process.stdout.write("codex:"+JSON.stringify({home:process.env.CODEX_HOME??null,openai:process.env.OPENAI_API_KEY??null,cfg:process.env.CLAUDE_CONFIG_DIR??null,args:a}));});`;
  const claudeBin = await falso("claude-eco", ECO), vencida = await falso("claude-vencida", EXPIRADO), vencida0 = await falso("claude-vencida0", EXPIRADO0), codexBin = await falso("codex-falso", CODEX);
  const kiroBin = await falso("kiro-falso", `
    const args = process.argv.slice(2);
    if (args.includes("--list-models")) {
      if (args.includes("--format")) { console.error("unexpected argument '--format'"); process.exit(2); }
      console.log("* auto          1.00x credits\\n  gpt-prueba    0.60x credits");
    } else console.log(JSON.stringify(args));
  `);

  // el «equipo» de la prueba: almacenamiento global, espacio de trabajo y un entorno heredado con variables de autenticación de mentira
  const gdir = path.join(dir, "global-storage"), wsdir = path.join(dir, "espacio");
  await fs.mkdir(wsdir, { recursive: true });
  const mk = (gd = gdir, seed: Record<string, unknown> = {}) => {
    const mem = new Map<string, unknown>(Object.entries(seed)), sec = new Map<string, string>([["pradera:conn:__clave", "clave-de-prueba"]]);
    const ctx = { globalState: { get: (k: string, d: unknown) => mem.get(k) ?? d, update: async (k: string, v: unknown) => { mem.set(k, v); } }, secrets: { get: async (k: string) => sec.get(k) ?? sec.get("pradera:conn:__clave"), store: async () => {}, delete: async () => {} }, globalStorageUri: { fsPath: gd } };
    return { conns: new Connections(ctx as never), ctx, mem };
  };
  const VARS: Record<string, string> = { ANTHROPIC_API_KEY: "heredada-key", ANTHROPIC_AUTH_TOKEN: "heredado-token", ANTHROPIC_BASE_URL: "http://heredada.invalida", CLAUDE_CODE_OAUTH_TOKEN: "heredado-oauth", CLAUDE_CONFIG_DIR: path.join(dir, "ajena-claude"), CODEX_HOME: path.join(dir, "ajena-codex"), OPENAI_API_KEY: "heredada-openai" };
  const guardado: Record<string, string | undefined> = {};
  const poner = () => { for (const k of [...Object.keys(VARS), "claude", "codex", "kiro"]) guardado[k] = process.env[k]; Object.assign(process.env, VARS); };
  const quitar = () => { for (const [k, v] of Object.entries(guardado)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
  // los programas «de fábrica» (claude, codex, kiro-cli) salen de los ajustes pradera.engines: se apuntan a los falsos
  config["claude"] = claudeBin; config["codex"] = codexBin; config["kiro"] = kiroBin;
  const { conns, ctx } = mk();
  poner();
  try {
    // ================================================================ 1. envParaCli: la función pura que decide el entorno
    console.log("conexiones: entorno del CLI (envParaCli)");
    {
      const base: NodeJS.ProcessEnv = { PATH: "/bin", HOME: "/h", ...VARS, anthropic_model_x: "se-queda" };
      const antes = JSON.stringify(base);
      const c = envParaCli({ cli: "claude", configDir: "/cuentas/uno" }, base);
      eq("claude con carpeta propia: CLAUDE_CONFIG_DIR = la carpeta de la conexión", c.CLAUDE_CONFIG_DIR, "/cuentas/uno");
      ok("claude: se quitan clave, token, URL base, token OAuth y la carpeta ajena de Codex", c.ANTHROPIC_API_KEY === undefined && c.ANTHROPIC_AUTH_TOKEN === undefined && c.ANTHROPIC_BASE_URL === undefined && c.CLAUDE_CODE_OAUTH_TOKEN === undefined && c.CODEX_HOME === undefined);
      ok("claude: lo que no cambia la autenticación se conserva (PATH, HOME, OPENAI_API_KEY de otra herramienta)", c.PATH === "/bin" && c.HOME === "/h" && c.OPENAI_API_KEY === "heredada-openai" && c.anthropic_model_x === "se-queda");
      eq("el entorno base no se modifica", JSON.stringify(base), antes);
      const x = envParaCli({ cli: "codex", configDir: "/cuentas/dos" }, base);
      eq("codex con carpeta propia: CODEX_HOME = la carpeta", x.CODEX_HOME, "/cuentas/dos");
      ok("codex: se quita OPENAI_API_KEY y la carpeta ajena de Claude; sus variables de Anthropic no son suyas y quedan", x.OPENAI_API_KEY === undefined && x.CLAUDE_CONFIG_DIR === undefined && x.ANTHROPIC_API_KEY === "heredada-key");
      const m = envParaCli({ cli: "claude", configDir: "/c" }, { anthropic_api_key: "minuscula", Claude_Config_Dir: "otra" });
      ok("en Windows los nombres no distinguen mayúsculas: también se quitan las escritas distinto", Object.keys(m).join() === "CLAUDE_CONFIG_DIR");
      eq("sin carpeta propia: el entorno queda exactamente como hoy", envParaCli({ cli: "claude" }, base), base);
      eq("kiro (sin variable de carpeta conocida): intacto aunque traiga carpeta", envParaCli({ cli: "kiro", configDir: "/x" }, base), base);
      eq("envTerminal: lo quitado va como null y lo puesto con su valor", envTerminal({ cli: "claude", configDir: "/cuentas/uno" }, { PATH: "/bin", ANTHROPIC_API_KEY: "k", CLAUDE_CONFIG_DIR: "/vieja" }), { ANTHROPIC_API_KEY: null, CLAUDE_CONFIG_DIR: "/cuentas/uno" });
      ok("detección de sesión vencida: los mensajes conocidos, y un error cualquiera no", ["OAuth session expired", "Not logged in", "Failed to authenticate", "API Error: 401", "invalid api key", "Invalid x-api-key"].every(esErrorDeSesion) && !esErrorDeSesion("el modelo no existe") && !esErrorDeSesion("sin respuesta tras 180 s"));
    }

    // ================================================================ 2. carpeta de cuenta: bajo el almacenamiento global, nunca en el espacio de trabajo
    console.log("conexiones: carpeta de cuenta propia");
    let carpetaClaude = "";
    {
      eq("las conexiones de fábrica siguen ahí y sin carpeta (sesión global, como hoy)", [BUILTIN.map(b => b.id), conns.get("claude")?.configDir], [["claude", "codex", "kiro"], undefined]);
      carpetaClaude = await conns.usarCuentaPropia("claude");
      eq("la carpeta se crea bajo <almacenamiento global>/cuentas/<id>", carpetaClaude, path.join(gdir, "cuentas", "claude"));
      ok("existe, y la conexión de fábrica la recuerda", await existe(carpetaClaude) && conns.get("claude")?.configDir === carpetaClaude);
      workspace.workspaceFolders = [{ uri: { fsPath: wsdir } }] as never;
      ok("la carpeta de cuenta nunca queda dentro del espacio de trabajo", !path.resolve(carpetaClaude).toLowerCase().startsWith(path.resolve(wsdir).toLowerCase()));
      const dentro = await rej(conns.usarCarpeta("claude", path.join(wsdir, "mi-cuenta")));
      ok("elegir una carpeta DENTRO del espacio de trabajo se rechaza y no se crea", dentro instanceof Error && /espacio de trabajo/.test(dentro.message) && !(await existe(path.join(wsdir, "mi-cuenta"))));
      const m2 = mk(path.join(wsdir, "gs-dentro"));
      ok("si el almacenamiento global cayera dentro del espacio de trabajo, tampoco se crea la cuenta", (await rej(m2.conns.usarCuentaPropia("claude"))) instanceof Error && !(await existe(path.join(wsdir, "gs-dentro", "cuentas"))));
      ok("una ruta relativa se rechaza", (await rej(conns.usarCarpeta("claude", "relativa/x"))) instanceof Error);
      workspace.workspaceFolders = undefined as never;
      ok("kiro (sin carpeta de cuenta conocida) no admite sesión propia", (await rej(conns.usarCuentaPropia("kiro"))) instanceof Error);
      const nueva = await conns.add({ name: "Claude cuenta 2", type: "cli", cli: "claude", bin: claudeBin, configDir: path.join(wsdir, "intento-de-colarla") } as never, { sesion: "propia" });
      eq("una conexión nueva con sesión propia obtiene su carpeta (y no acepta la que traiga quien llama)", nueva.configDir, path.join(gdir, "cuentas", nueva.id));
      // el contenido de una cuenta es del CLI: Pradera no lo lee ni lo toca
      await fs.writeFile(path.join(carpetaClaude, ".credentials.json"), JSON.stringify({ token: CANARIO }));
    }

    // ================================================================ 3. el CLI recibe la sesión de la conexión (ejecución real contra un CLI falso)
    console.log("conexiones: ejecución con la sesión propia");
    {
      const r = await conns.runDetailed("claude", "hola", { model: "sonnet" });
      const e = JSON.parse(r.text);
      eq("el proceso hijo recibe CLAUDE_CONFIG_DIR = la carpeta de la conexión", e.cfg, carpetaClaude);
      ok("…sin las variables de autenticación heredadas ni la carpeta ajena de Codex", e.key === null && e.tok === null && e.url === null && e.oauth === null && e.codex === null);
      ok("…y el modelo de la tarjeta llega como --model", e.args.join(" ") === "-p --output-format json --model sonnet");
      const g = mk(), gl = await g.conns.runDetailed("claude", "hola");
      const eg = JSON.parse(gl.text);
      ok("sin carpeta propia (conexión vieja o «sesión global»): el entorno heredado pasa tal cual, como hoy", eg.cfg === VARS.CLAUDE_CONFIG_DIR && eg.key === "heredada-key" && eg.tok === "heredado-token" && eg.codex === VARS.CODEX_HOME && eg.oauth === "heredado-oauth");
      await conns.usarCuentaPropia("codex");
      const cx = (await conns.runDetailed("codex", "x", { model: "gpt-falso-1" })).text;
      const ex = JSON.parse(cx.replace(/^codex:/, ""));
      ok("codex: CODEX_HOME de su carpeta, sin OPENAI_API_KEY ni CLAUDE_CONFIG_DIR heredados, y -m", ex.home === path.join(gdir, "cuentas", "codex") && ex.openai === null && ex.cfg === null && ex.args.join(" ") === "exec --skip-git-repo-check -m gpt-falso-1 -");
      await conns.dejarCuenta("codex");
      ok("volver a la sesión global no borra la carpeta", conns.get("codex")?.configDir === undefined && await existe(path.join(gdir, "cuentas", "codex")));
    }

    // ================================================================ 4. «Probar»: conectada / sesión vencida / programa no encontrado
    console.log("conexiones: Probar");
    {
      terminales.length = 0; shown.length = 0;
      const a = await conns.probar("claude");
      ok("conectada: estado y fecha ISO guardados en la conexión", a.estado === "conectada" && !Number.isNaN(Date.parse(a.at)) && conns.get("claude")?.prueba?.estado === "conectada" && conns.get("claude")?.prueba?.at === a.at);
      const v = await conns.add({ name: "Cuenta vencida", type: "cli", cli: "claude", bin: vencida });
      const b = await conns.probar(v.id);
      ok("sesión vencida (el CLI sale con código 1 e is_error): estado «sesion» con el motivo", b.estado === "sesion" && /OAuth session expired/.test(b.mensaje ?? "") && conns.get(v.id)?.prueba?.estado === "sesion");
      const v0 = await conns.add({ name: "Vencida con código 0", type: "cli", cli: "claude", bin: vencida0 });
      eq("sesión vencida aunque el CLI termine en 0 con is_error: también se detecta", (await conns.probar(v0.id)).estado, "sesion");
      const n = await conns.add({ name: "No existe", type: "cli", cli: "claude", bin: "pradera-programa-que-no-existe-xyz" });
      const c = await conns.probar(n.id);
      ok("programa no encontrado: estado «noEncontrado» con un mensaje en español", c.estado === "noEncontrado" && /no encontré el programa|no se pudo ejecutar/.test(c.mensaje ?? ""), JSON.stringify(c));
      const boom = path.join(dir, "boom.js"); await fs.writeFile(boom, `process.stderr.write("boom");process.exit(3);`);
      const k = await conns.add({ name: "Error cualquiera", type: "cli", cli: "custom", bin: "node", args: [boom] });
      const d = await conns.probar(k.id);
      ok("otro fallo: estado «error» con el mensaje corto", d.estado === "error" && /boom/.test(d.mensaje ?? "") && (d.mensaje ?? "").length <= 200);
      ok("«Probar» no abre terminales ni avisos (ya muestra el estado)", terminales.length === 0 && !shown.some(x => /necesita iniciar sesión/.test(x)));
      const info = await conns.detect();
      ok("la lista que ve el webview trae el estado y la fecha de cada una", info.find(x => x.id === v.id)?.prueba?.estado === "sesion" && info.find(x => x.id === "claude")?.prueba?.at === a.at);
    }

    // ================================================================ 5. un error de sesión vencida en una ejecución real del motor
    console.log("conexiones: sesión vencida durante una ejecución");
    {
      const c = await conns.add({ name: "Claude del trabajo", type: "cli", cli: "claude", bin: vencida }, { sesion: "propia" });
      terminales.length = 0; shown.length = 0;
      hooks.answer = (lv, _m, items) => (lv === "warn" && items.includes("Iniciar sesión") ? "Iniciar sesión" : undefined);
      const bot: Bot = { schema: "pradera.bot/1", id: "b1", name: "B", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: c.id, vars: {} };
      const tpl = { schema: "pradera.flow/1", id: "t", name: "t", version: 1, vars: {}, steps: [{ id: "t", kind: "trigger", title: "A mano", trigger: "manual" }, { id: "s1", kind: "llm", title: "Pregunta", prompt: "hola", saveAs: "r" }] } as unknown as FlowTemplate;
      bot.template = { id: tpl.id, version: 1 };
      const ch = new EventEmitter<void>(), recs: RunRecord[] = [];
      const store = { get bots() { return [bot]; }, bot: (id: string) => (id === bot.id ? bot : undefined), template: () => tpl, onChange: ch.event, plainVars: () => ({}), resolveVars: async () => ({}), quietVars: async () => ({}), setLastRun: async () => {}, addRun: async (r: RunRecord) => { recs.push(r); }, secretValues: () => [], webhookToken: async () => undefined, codeApproved: () => false };
      const runner = new FlowRunner(store as never, conns as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(dir, "st-motor"), undefined, undefined, { autoPoll: false });
      const r = await runner.runOnce(bot.id) as RunRecord;
      await new Promise(res => setTimeout(res, 30));
      ok("la ejecución falla con el mensaje nuevo: nombra la conexión y dice que inicie sesión desde Pradera", !r.ok && /La conexión «Claude del trabajo» no tiene la sesión iniciada o ya venció/.test(r.error ?? "") && /Iniciar sesión/.test(r.error ?? ""), r.error);
      ok("ya no manda a «abrir una terminal a mano»", !/abre una terminal, ejecuta/.test(r.error ?? ""));
      ok("el IDE ofrece «Iniciar sesión» (aviso con el botón)", shown.some(x => /warn: La conexión «Claude del trabajo» necesita iniciar sesión/.test(x)));
      ok("al pulsarlo se abre la terminal de esa conexión con su carpeta", terminales.length === 1 && terminales[0].env?.CLAUDE_CONFIG_DIR === c.configDir && terminales[0].sent.length === 1);
      hooks.answer = undefined; runner.dispose();
      const e = await rej(conns.run(c.id, "otra vez"));
      ok("el error es un ConnError de clase «sesion»", e instanceof ConnError && e.kind === "sesion" && e.conexion === c.id);
      terminales.length = 0;
    }

    // ================================================================ 6. «Iniciar sesión»: la terminal con el entorno correcto y el comando esperado, y nada más
    console.log("conexiones: Iniciar sesión (terminal del IDE)");
    {
      terminales.length = 0; shown.length = 0;
      const r = conns.login("claude");
      const t = terminales[0];
      ok("claude: una terminal con CLAUDE_CONFIG_DIR de la conexión y las variables de autenticación quitadas (null)", terminales.length === 1 && t.env?.CLAUDE_CONFIG_DIR === carpetaClaude && t.env?.ANTHROPIC_API_KEY === null && t.env?.CLAUDE_CODE_OAUTH_TOKEN === null && t.env?.CODEX_HOME === null && t.shown);
      ok("…y se lanza SOLO «claude auth login» (el subcomando de inicio de sesión del CLI); no se escribe nada más", t.sent.length === 1 && t.sent[0].endsWith(" auth login") && t.sent[0].includes("claude-eco") && r.comando === t.sent[0]);
      ok("el aviso explica que la persona completa el inicio de sesión (Pradera no escribe usuario, contraseña ni códigos)", shown.some(x => /termina el inicio de sesión en la terminal/.test(x)));
      terminales.length = 0;
      await conns.usarCuentaPropia("codex");
      conns.login("codex");
      ok("codex: terminal con CODEX_HOME de su carpeta y «codex login»", terminales.length === 1 && terminales[0].env?.CODEX_HOME === path.join(gdir, "cuentas", "codex") && terminales[0].env?.OPENAI_API_KEY === null && terminales[0].sent.length === 1 && terminales[0].sent[0].endsWith(" login") && !/auth/.test(terminales[0].sent[0]));
      terminales.length = 0;
      conns.login("kiro");
      ok("kiro: Iniciar sesión abre la terminal y ejecuta el ingreso oficial", terminales.length === 1 && terminales[0].sent[0]?.endsWith(" login"));
      ok("un proveedor por API no tiene «Iniciar sesión»", /Clave/.test(String(await rej((async () => { const a = await conns.add({ name: "API x", type: "cloud", provider: "openai", baseUrl: "http://127.0.0.1:1/v1" }); conns.login(a.id); })())).replace(/^Error: /, "")));
      const raro = await conns.add({ name: "Ruta rara", type: "cli", cli: "claude", bin: `${claudeBin}; calc.exe` });
      terminales.length = 0;
      ok("un ejecutable con caracteres de shell no llega a una terminal", (await rej((async () => conns.login(raro.id))())) instanceof Error && terminales.length === 0);
      await conns.dejarCuenta("codex");
      terminales.length = 0;
      conns.login("codex");
      ok("sin carpeta propia la terminal no cambia el entorno de la sesión (como hoy)", terminales[0].env && Object.keys(terminales[0].env).length === 0);
      terminales.length = 0;
    }

    // ================================================================ 7. modelos: del servicio (API), de fábrica y del programa (CLI), a mano
    console.log("conexiones: modelos");
    {
      const seen: Array<{ url: string; key?: string; ver?: string; auth?: string }> = [];
      let caido = false;
      const api = http.createServer((req, res) => {
        seen.push({ url: req.url ?? "", key: req.headers["x-api-key"] as string | undefined, ver: req.headers["anthropic-version"] as string | undefined, auth: req.headers.authorization });
        res.setHeader("content-type", "application/json");
        if (caido) { res.statusCode = 503; return res.end("{}"); }
        if (req.url?.startsWith("/v1/models")) res.end(JSON.stringify({ data: [{ id: "claude-falso-1", display_name: "Claude Falso 1" }, { id: "claude-falso-2" }] }));
        else if (req.url === "/o/models") res.end(JSON.stringify({ data: [{ id: "gpt-b" }, { id: "gpt-a" }] }));
        else if (req.url === "/api/tags") res.end(JSON.stringify({ models: [{ name: "llama3.1:8b" }, { name: "nomic-embed-text:latest" }] }));
        else if (req.url === "/bad/models") { res.statusCode = 401; res.end(JSON.stringify({ error: { message: "Incorrect API key" } })); }
        else { res.statusCode = 404; res.end("{}"); }
      });
      await new Promise<void>(r => api.listen(0, "127.0.0.1", () => r()));
      const abase = `http://127.0.0.1:${(api.address() as { port: number }).port}`;
      try {
        const an = await conns.add({ name: "Anthropic local", type: "cloud", provider: "anthropic", baseUrl: abase, model: "claude-falso-1" });
        const ms = await conns.cargarModelos(an.id);
        eq("Anthropic: GET /v1/models con la clave del SecretStorage; los modelos vienen «del servicio»", [ms.map(m => [m.id, m.label, m.origin]), seen[0].url.startsWith("/v1/models"), seen[0].key, seen[0].ver], [[["claude-falso-1", "Claude Falso 1", "servicio"], ["claude-falso-2", undefined, "servicio"]], true, "clave-de-prueba", "2023-06-01"]);
        ok("queda guardado cuándo se cargaron", !Number.isNaN(Date.parse(conns.get(an.id)?.modelsAt ?? "")));
        const oa = await conns.add({ name: "OpenAI local", type: "cloud", provider: "openai", baseUrl: `${abase}/o` });
        const mo = await conns.cargarModelos(oa.id);
        eq("OpenAI y compatibles: GET {base}/models con Bearer; ordenados", [mo.map(m => m.id), mo[0].origin, seen.at(-1)?.auth], [["gpt-a", "gpt-b"], "servicio", "Bearer clave-de-prueba"]);
        const ol = await conns.add({ name: "Ollama local", type: "cloud", provider: "openai", baseUrl: `${abase}/v1`, ollama: true });
        const mol = await conns.cargarModelos(ol.id);
        eq("Ollama: GET /api/tags en la raíz del servidor (sin /v1) y, para saber qué está cargado, GET /api/ps", [mol.map(m => m.id).sort(), seen.slice(-2).map(x => x.url)], [["llama3.1:8b", "nomic-embed-text:latest"], ["/api/tags", "/api/ps"]]);
        // CLI: de fábrica (claude), del programa (codex), nada (kiro)
        const mc = await conns.cargarModelos("claude");
        eq("Claude Code: lista de fábrica corta (alias del CLI + ids completos de la tripulación), marcada «de fábrica»", mc.map(m => [m.id, m.origin]), [["opus", "fabrica"], ["sonnet", "fabrica"], ["haiku", "fabrica"], ["claude-fable-5-2", "fabrica"], ["claude-opus-5-5", "fabrica"], ["claude-sonnet-5-5", "fabrica"]]);
        ok("…y ninguno aparece como verificado", mc.every(m => !m.probado) && /de fábrica/.test(origenLista(mc, conns.get("claude")?.modelsAt)) && /ninguno probado/.test(origenLista(mc)));
        const mx = await conns.cargarModelos("codex");
        eq("Codex: el catálogo que entrega el propio programa (`debug models --bundled`), sin los ocultos, marcado «del programa»", mx.map(m => [m.id, m.label, m.origin]), [["gpt-falso-1", "GPT Falso 1", "programa"], ["gpt-falso-2", undefined, "programa"]]);
        eq("Kiro: lee el catálogo de texto si el programa no admite JSON", (await conns.cargarModelos("kiro")).map(m => [m.id, m.origin]), [["auto", "programa"], ["gpt-prueba", "programa"]]);
        eq("Kiro: la ejecución envía el modelo elegido", JSON.parse((await conns.runDetailed("kiro", "hola", { model: "gpt-prueba" })).text), ["chat", "--no-interactive", "--model", "gpt-prueba"]);
        // Kiro sin CLI: el motivo queda en la conexión (la ficha del bot lo muestra), la caché corta no repite el intento y se puede escribir el id a mano
        const kn = await conns.add({ name: "Kiro sin CLI", type: "cli", cli: "kiro", bin: path.join(dir, "no-existe", "kiro-cli") });
        const ek = await rej(conns.cargarModelos(kn.id));
        eq("Kiro sin CLI: «no se pudo listar» con su clase y motivo guardados en la conexión", [ek instanceof Error, conns.get(kn.id)?.modelsError?.kind, /no encontré kiro-cli/.test(conns.get(kn.id)?.modelsError?.mensaje ?? ""), conns.get(kn.id)?.models], [true, "noEncontrado", true, undefined]);
        eq("…con la caché corta no vuelve a ejecutar nada ni lanza (la ficha lo pide sola al abrirse)", await conns.cargarModelos(kn.id, { cache: true }), []);
        await conns.agregarModelo(kn.id, "mi-modelo-kiro");
        eq("…y el id escrito a mano queda en la lista como «escrito por ti»", conns.get(kn.id)?.models?.map(m => [m.id, m.origin]), [["mi-modelo-kiro", "manual"]]);
        const kb = await conns.add({ name: "Kiro bueno", type: "cli", cli: "kiro", bin: kiroBin });
        await conns.cargarModelos(kb.id);
        eq("Kiro: un id escrito a mano se envía tal cual como --model", JSON.parse((await conns.runDetailed(kb.id, "hola", { model: "mi-modelo-kiro" })).text), ["chat", "--no-interactive", "--model", "mi-modelo-kiro"]);
        eq("Kiro: sin modelo elegido (Automático) no se envía --model", JSON.parse((await conns.runDetailed(kb.id, "hola")).text), ["chat", "--no-interactive"]);
        eq("Kiro con CLI: lista leída, sin error y la caché corta devuelve lo mismo", [conns.get(kb.id)?.modelsError, (await conns.cargarModelos(kb.id, { cache: true })).map(m => m.id)], [undefined, ["auto", "gpt-prueba"]]);
        // selector de modelo del bot (webview/modeloBot.ts)
        const kv = (p: Record<string, unknown> = {}) => ({ id: "kiro", name: "Kiro", type: "cli", cli: "kiro", ...p }) as never;
        const hl = modeloBotHtml(kv({ models: [{ id: "auto", origin: "programa" }, { id: "claude-sonnet-4", origin: "programa" }], modelsAt: "2026-12-01T10:00:00Z" }), "claude-sonnet-4");
        ok("ficha del bot, Kiro con lista: Automático + modelos del CLI + elegido marcado + Actualizar lista + id a mano", /<option value="">Automático \(el que elija Kiro\)<\/option>/.test(hl) && /<option value="auto" >auto<\/option>/.test(hl) && /<option value="claude-sonnet-4" selected>/.test(hl) && /id="pModelRefresh"[^>]*>Actualizar lista/.test(hl) && /id="pModelManual"/.test(hl) && /2 modelos que ofrece Kiro CLI/.test(hl));
        const he = modeloBotHtml(kv({ modelsError: { mensaje: "Kiro: no encontré kiro-cli.", kind: "noEncontrado", at: "2026-12-01T10:00:00Z" } }), undefined);
        ok("ficha del bot, Kiro sin lista: el selector no desaparece, dice el motivo y deja escribir el id", /<select id="pModel">/.test(he) && /No pude listar los modelos de Kiro: Kiro: no encontré kiro-cli\./.test(he) && /id="pModelManual"/.test(he));
        ok("ficha del bot, Kiro aún sin intento: dice que carga; un modelo escrito antes sigue seleccionado", /Cargando la lista de modelos de Kiro/.test(modeloBotHtml(kv(), undefined)) && /<option value="mi-modelo" selected>mi-modelo \(escrito\)<\/option>/.test(modeloBotHtml(kv(), "mi-modelo")));
        eq("kiroNecesitaLista: solo sin lista ni intento previo", [kiroNecesitaLista(kv()), kiroNecesitaLista(kv({ modelsAt: "x" })), kiroNecesitaLista(kv({ modelsError: { mensaje: "x", kind: "error", at: "x" } })), kiroNecesitaLista({ cli: "claude" } as never)], [true, false, false, false]);
        const clh = { id: "claude", name: "Claude Code", type: "cli", cli: "claude" };
        ok("ficha del bot, Claude/Codex sin cambios: sin lista ni modelo no hay selector; con lista, «El de la conexión» y sin Actualizar lista", modeloBotHtml(clh as never, undefined) === "" && /El de la conexión<\/option><option value="opus" selected>opus · de fábrica/.test(modeloBotHtml({ ...clh, models: [{ id: "opus", origin: "fabrica" }] } as never, "opus")) && !/pModelRefresh/.test(modeloBotHtml({ ...clh, models: [{ id: "opus" }] } as never, "")));
        // a mano
        const ag = await conns.agregarModelo("claude", "claude-opus-5-1");
        ok("«Agregar modelo»: queda «escrito por ti» y sin verificar", ag.find(m => m.id === "claude-opus-5-1")?.origin === "manual" && !ag.find(m => m.id === "claude-opus-5-1")?.probado);
        ok("un nombre con caracteres raros se rechaza", (await rej(conns.agregarModelo("claude", "a; calc.exe"))) instanceof Error);
        await conns.cargarModelos("claude");
        ok("«Actualizar modelos» conserva los que escribió la persona", conns.get("claude")?.models?.some(m => m.id === "claude-opus-5-1" && m.origin === "manual"));
        // probar modelo
        const p = await conns.probarModelo("claude", "haiku");
        const h = conns.get("claude")!.models!.find(m => m.id === "haiku")!;
        ok("«Probar modelo»: la llamada mínima con ESE modelo y queda marcado como probado con fecha", p.ok && !Number.isNaN(Date.parse(h.probado ?? "")) && !conns.get("claude")!.models!.find(m => m.id === "sonnet")?.probado);
        const v = await conns.add({ name: "Sin sesión", type: "cli", cli: "claude", bin: vencida });
        await conns.agregarModelo(v.id, "opus");
        const pf = await conns.probarModelo(v.id, "opus");
        ok("si no responde, NO queda probado: queda el motivo y el estado de la conexión pasa a «sesión»", !pf.ok && !conns.get(v.id)!.models![0].probado && !!conns.get(v.id)!.models![0].fallo && conns.get(v.id)!.prueba?.estado === "sesion");
        const mh = modelosHtml(conns.get("claude")! as ConnectionInfo);
        ok("la interfaz dice de dónde salió cada modelo y no presenta como verificado lo que no se probó", /de fábrica/.test(mh) && /escrito por ti/.test(mh) && /sin verificar/.test(mh) && /probado /.test(mh) && /Actualizar modelos/.test(mh) && /Agregar modelo/.test(mh));
        // servicio caído / clave rechazada
        caido = true;
        const antes = JSON.stringify(conns.get(oa.id)!.models);
        const e1 = await rej(conns.cargarModelos(oa.id));
        ok("si el servicio no responde, error claro y la lista que había se conserva", e1 instanceof Error && JSON.stringify(conns.get(oa.id)!.models) === antes);
        caido = false;
        const mal = await conns.add({ name: "Clave mala", type: "cloud", provider: "openai", baseUrl: `${abase}/bad` });
        const e2 = await rej(conns.cargarModelos(mal.id));
        ok("clave rechazada (401): error de clase «sesion» que manda a «Clave»", e2 instanceof ConnError && e2.kind === "sesion" && /Clave/.test(e2.message));
        // el modelo de la conexión se usa si la tarjeta no trae uno; el de la tarjeta manda
        await conns.modeloPorDefecto("claude", "haiku");
        const sinM = JSON.parse((await conns.runDetailed("claude", "x")).text), conM = JSON.parse((await conns.runDetailed("claude", "x", { model: "opus" })).text);
        ok("sin modelo en la tarjeta: se usa el de la conexión (--model haiku); con modelo en la tarjeta manda la tarjeta (--model opus)", sinM.args.join(" ").endsWith("--model haiku") && conM.args.join(" ").endsWith("--model opus") && !conM.args.includes("haiku"));
        await conns.modeloPorDefecto("claude", "");
        ok("sin modelo en ninguna parte: no se manda --model (el del programa)", !JSON.parse((await conns.runDetailed("claude", "x")).text).args.includes("--model"));
        await conns.modeloPorDefecto(an.id, "claude-falso-2");
        const peticiones: Array<Record<string, unknown>> = [];
        const api2 = http.createServer((req, res) => { let b = ""; req.on("data", d => (b += d)); req.on("end", () => { peticiones.push(JSON.parse(b)); res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ model: "m", content: [{ type: "text", text: "ok" }] })); }); });
        await new Promise<void>(r => api2.listen(0, "127.0.0.1", () => r()));
        try {
          await conns.patch(an.id, { baseUrl: `http://127.0.0.1:${(api2.address() as { port: number }).port}` });
          await conns.runDetailed(an.id, "x"); await conns.runDetailed(an.id, "x", { model: "de-la-tarjeta" });
          eq("API: el modelo por defecto de la conexión se usa si la tarjeta no trae uno; el de la tarjeta manda", peticiones.map(p => p.model), ["claude-falso-2", "de-la-tarjeta"]);
        } finally { api2.close(); }
      } finally { api.close(); }
    }

    // ================================================================ 8. el modelo del bot y de la tarjeta llegan al lanzador único
    console.log("conexiones: el modelo en las rutas de uso");
    {
      const bot: Bot = { schema: "pradera.bot/1", id: "b1", name: "B", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "fake", engineModel: "m-bot", vars: {} };
      const tpl = { schema: "pradera.flow/1", id: "t2", name: "t2", version: 1, vars: {}, steps: [{ id: "t", kind: "trigger", title: "A mano", trigger: "manual" },
        { id: "s1", kind: "llm", title: "sin modelo", prompt: "p", saveAs: "a" }, { id: "s2", kind: "llm", title: "con modelo", prompt: "p", model: "m-tarjeta", saveAs: "b" }, { id: "s3", kind: "llm", title: "otra conexión", prompt: "p", engine: "otra", saveAs: "c" }] } as unknown as FlowTemplate;
      bot.template = { id: tpl.id, version: 1 };
      const ch = new EventEmitter<void>(), calls: Array<{ id: string; model?: string }> = [];
      const store = { get bots() { return [bot]; }, bot: (id: string) => (id === bot.id ? bot : undefined), template: () => tpl, onChange: ch.event, plainVars: () => ({}), resolveVars: async () => ({}), quietVars: async () => ({}), setLastRun: async () => {}, addRun: async () => {}, secretValues: () => [], webhookToken: async () => undefined, codeApproved: () => false };
      const fake = { run: async () => "x", runDetailed: async (id: string, _p: string, o: { model?: string }) => { calls.push({ id, model: o.model }); return { text: "x", connection: id, ms: 1 }; }, get: () => undefined, embed: async () => [] };
      const runner = new FlowRunner(store as never, fake as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(dir, "st-modelo"), undefined, undefined, { autoPoll: false });
      const r = await runner.runOnce(bot.id) as RunRecord; runner.dispose();
      ok("el flujo corrió", r.ok, r.error);
      eq("tarjeta sin modelo → el del bot; con modelo → el de la tarjeta; otra conexión → no hereda el del bot", calls.map(c => [c.id, c.model]), [["fake", "m-bot"], ["fake", "m-tarjeta"], ["otra", undefined]]);
    }

    // ================================================================ 9. conexiones guardadas antes (sin los campos nuevos) siguen igual
    console.log("conexiones: migración");
    {
      const plano = path.join(dir, "plano.js"); await fs.writeFile(plano, `let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write("plano:"+s.trim()));`);
      const viejas = [{ id: "mi-cli", name: "Mi CLI", type: "cli", cli: "custom", bin: "node", args: [plano], builtin: false }, { id: "api-vieja", name: "API vieja", type: "cloud", provider: "openai", baseUrl: "http://127.0.0.1:1/v1", model: "gpt-x", builtin: false }];
      const m = mk(path.join(dir, "gs-viejo"), { connections: viejas });
      ok("las guardadas antes se leen sin campos nuevos", m.conns.get("mi-cli")?.configDir === undefined && m.conns.get("mi-cli")?.models === undefined && m.conns.get("api-vieja")?.model === "gpt-x");
      eq("y funcionan igual (sesión global, sin --model)", (await m.conns.runDetailed("mi-cli", "hola")).text, "plano:hola");
      eq("las de fábrica sin carpeta propia usan el entorno heredado tal cual", m.conns.env(m.conns.get("claude")!), process.env);
      ok("sin carpeta no se creó nada en el almacenamiento", !(await existe(path.join(dir, "gs-viejo", "cuentas"))));
    }

    // ================================================================ 10. exportar nunca lleva la carpeta de cuenta; eliminar conserva la carpeta salvo que se pida
    console.log("conexiones: exportar y eliminar");
    {
      const st = new Store(ctx as never);
      const bot = { schema: "pradera.bot/1", id: "bx", name: "Bot X", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "claude", engineModel: "haiku", vars: {}, configDir: carpetaClaude } as unknown as Bot;
      await st.saveBots([bot]);
      const out = path.join(dir, "export.json");
      await st.exportBundle({ fsPath: out } as never, undefined, undefined, true);
      const txt = await fs.readFile(out, "utf8");
      ok("el paquete exportado no lleva configDir ni la ruta de la carpeta de cuenta", !/configDir/.test(txt) && !txt.includes(carpetaClaude.replace(/\\/g, "\\\\")) && !txt.includes("cuentas") && JSON.parse(txt).bots[0].engineModel === "haiku");
      const out2 = path.join(dir, "plantilla.json");
      await st.exportTemplate({ schema: "pradera.flow/1", id: "pl", name: "pl", version: 1, steps: [], configDir: carpetaClaude } as never, { fsPath: out2 } as never);
      ok("la plantilla exportada tampoco", !/configDir|cuentas/.test(await fs.readFile(out2, "utf8")));

      const a = await conns.add({ name: "Para quitar", type: "cli", cli: "claude", bin: claudeBin }, { sesion: "propia" });
      const dirA = a.configDir!;
      await conns.remove(a.id);
      ok("eliminar la conexión conserva la carpeta de cuenta por defecto", !conns.get(a.id) && await existe(dirA));
      const b = await conns.add({ name: "Para borrar", type: "cli", cli: "claude", bin: claudeBin }, { sesion: "propia" });
      const dirB = b.configDir!; await fs.writeFile(path.join(dirB, "x"), "x");
      await conns.remove(b.id, { borrarCuenta: true });
      ok("pidiéndolo, también se borra la carpeta", !conns.get(b.id) && !(await existe(dirB)));
      const ext = path.join(dir, "cuenta-externa"), c = await conns.add({ name: "Externa", type: "cli", cli: "codex", bin: codexBin });
      await conns.usarCarpeta(c.id, ext); await fs.writeFile(path.join(ext, "mia.txt"), "mia");
      await conns.remove(c.id, { borrarCuenta: true });
      ok("una carpeta que eligió la persona (no creada por Pradera) NUNCA se borra desde aquí", await existe(path.join(ext, "mia.txt")));
      await conns.dejarCuenta("claude", true);
      ok("una conexión de fábrica puede volver a la sesión global y, si se pide, borrar su carpeta", conns.get("claude")?.configDir === undefined && !(await existe(carpetaClaude)));
    }

    // ================================================================ 11. ningún contenido de credenciales aparece en estado, registros ni HTML
    console.log("conexiones: credenciales");
    {
      const m = mk(path.join(dir, "gs-cred")), d = await m.conns.usarCuentaPropia("claude");
      const cred = path.join(d, ".credentials.json"); await fs.writeFile(cred, JSON.stringify({ accessToken: CANARIO }));
      const antes = await fs.readFile(cred, "utf8"), stat0 = (await fs.stat(cred)).mtimeMs;
      terminales.length = 0; shown.length = 0;
      await m.conns.probar("claude"); await m.conns.cargarModelos("claude"); m.conns.login("claude"); await m.conns.probarModelo("claude", "opus");
      const e = await rej(m.conns.runDetailed("claude", "x", { model: "a; b" }));
      const estado = JSON.stringify([m.conns.all, await m.conns.detect(), shown, terminales, String(e)]);
      ok("el estado que va al webview, los avisos y las terminales no traen el contenido de las credenciales", !estado.includes(CANARIO));
      const html = conexionesHtml(await m.conns.detect() as ConnectionInfo[], newWiz());
      ok("el HTML de la lista y del asistente tampoco; muestra la carpeta (una ruta), no su contenido", !html.includes(CANARIO) && html.includes("sesión propia") && /Crear conexión/.test(html));
      ok("Pradera no leyó ni cambió el archivo de credenciales (contenido y fecha intactos)", (await fs.readFile(cred, "utf8")) === antes && (await fs.stat(cred)).mtimeMs === stat0);
      eq("la carpeta de cuenta solo tiene lo que puso la prueba (nada se copió entre carpetas)", (await fs.readdir(d)).sort(), [".credentials.json"]);
      const todo = await fs.readdir(path.join(dir, "gs-cred", "cuentas"));
      eq("y no se crearon otras cuentas", todo, ["claude"]);
    }

    // ================================================================ 12. el asistente: sus cinco pasos y sus textos
    console.log("conexiones: asistente");
    {
      const info = await conns.detect() as ConnectionInfo[];
      const w = newWiz();
      const paso = (n: 1 | 2 | 3 | 4 | 5, extra: Record<string, unknown> = {}) => conexionesHtml(info, { ...w, step: n, ...extra });
      ok("paso 1: tipos CLI en este equipo (Claude Code, Codex, Kiro, otro) y proveedores por API", /CLI en este equipo/.test(paso(1)) && /Claude Code/.test(paso(1)) && /Otro ejecutable/.test(paso(1)) && /Proveedor por API/.test(paso(1)) && /Ollama/.test(paso(1)));
      ok("paso 2: nombre", /id="wName"/.test(paso(2)) && /Crear y seguir/.test(paso(2)));
      ok("paso 3 (CLI): «Iniciar sesión» sin terminal; Pradera nunca pide ni guarda usuario, contraseña ni claves", /data-wlogin/.test(paso(3, { id: "claude" })) && /nunca pide ni guarda usuario, contraseña ni claves/.test(paso(3, { id: "claude" })) && /No se abre ninguna terminal/.test(paso(3, { id: "claude" })));
      ok("paso 3 (API): botón de clave; Ollama no la necesita", /data-wkey/.test(paso(3, { tipo: "anthropic", id: "claude" })) && !/data-wkey/.test(paso(3, { tipo: "ollama", id: "claude" })));
      ok("paso 4: «Probar»", /data-wtest/.test(paso(4, { id: "claude" })));
      ok("paso 5: modelos con «Agregar» y «Actualizar»", /data-madd=/.test(paso(5, { id: "claude" })) && /data-mrefresh=/.test(paso(5, { id: "claude" })));
      ok("la lista muestra «Iniciar sesión» y «Probar» en cada CLI y el estado de la última prueba", /data-clogin="claude"/.test(conexionesHtml(info, null)) && /data-ctest="claude"/.test(conexionesHtml(info, null)) && /Última prueba/.test(conexionesHtml(info, null)));
    }

    // ================================================================ 13. «Iniciar sesión» SIN terminal: extracción y validación (funciones puras)
    console.log("conexiones: inicio de sesión sin terminal — funciones puras");
    {
      const CL = HOSTS_AUTH.claude, CX = HOSTS_AUTH.codex;
      eq("dirección válida: https y host exacto (claude.ai, claude.com, console.anthropic.com); se quita la puntuación final", [extraerUrlAuth("abre https://claude.ai/oauth/authorize?a=1&b=2 ahora", CL), extraerUrlAuth("https://claude.com/cai/oauth/authorize", CL), extraerUrlAuth("ve a https://console.anthropic.com/oauth/authorize?x=1.", CL)], ["https://claude.ai/oauth/authorize?a=1&b=2", "https://claude.com/cai/oauth/authorize", "https://console.anthropic.com/oauth/authorize?x=1"]);
      eq("un subdominio de un host permitido sirve; las mayúsculas del host se normalizan", [extraerUrlAuth("https://platform.claude.com/x", CL), extraerUrlAuth("HTTPS://CLAUDE.AI/Oauth", CL)], ["https://platform.claude.com/x", "https://claude.ai/Oauth"]);
      const malas = ["http://claude.ai/oauth", "https://claude.ai.evil.com/oauth", "https://evilclaude.ai/oauth", "https://claude.ai@evil.com/oauth", "https://claude.ai:8443/oauth", "https://usuario" + ":" + "clave@claude.ai/oauth", "https://evil.com/?r=https://claude.ai", "javascript:alert(1)", "data:text/html,https", "ftp://claude.ai/x", "claude.ai/oauth", "", "   "];
      ok("rechaza http, hosts parecidos (claude.ai.evil.com, evilclaude.ai, claude.ai@evil.com), puerto raro, usuario:clave@, javascript:, otros esquemas y texto sin dirección", malas.every(t => extraerUrlAuth(t, CL) === undefined), malas.filter(t => extraerUrlAuth(t, CL) !== undefined).join(" | "));
      eq("una barra invertida no esconde otro host: solo queda lo que hay antes de ella", extraerUrlAuth("https://claude.ai\\@evil.com/", CL), "https://claude.ai/");
      eq("toma la PRIMERA válida aunque antes haya una http o de otro sitio", extraerUrlAuth("http://claude.ai/a https://evil.com/b https://claude.ai/c https://claude.com/d", CL), "https://claude.ai/c");
      eq("entiende la salida con colores (ANSI), comillas y paréntesis", [extraerUrlAuth("\u001b[94mhttps://auth.openai.com/codex/device\u001b[0m", CX), extraerUrlAuth('visit "https://claude.ai/x?y=1"', CL), extraerUrlAuth("(https://claude.ai/z)", CL)], ["https://auth.openai.com/codex/device", "https://claude.ai/x?y=1", "https://claude.ai/z"]);
      ok("Codex: solo auth.openai.com (ni openai.com, ni auth.openai.com.evil.com, ni los hosts de Claude)", extraerUrlAuth("https://auth.openai.com/codex/device", CX) === "https://auth.openai.com/codex/device" && ["https://openai.com/x", "https://auth.openai.com.evil.com/codex/device", "https://claude.ai/x"].every(t => extraerUrlAuth(t, CX) === undefined));
      ok("hostPermitido: exacto o subdominio, sin importar mayúsculas ni el punto final", hostPermitido("CLAUDE.AI.", CL) && hostPermitido("a.b.claude.com", CL) && !hostPermitido("claude.ai.evil.com", CL) && !hostPermitido("xclaude.ai", CL) && !hostPermitido("", CL));
      ok("hayDirecciones distingue «no hubo ninguna» de «hubo pero ajenas»", hayDirecciones("visita http://x.y/z") && !hayDirecciones("sin enlaces aquí"));
      eq("código de dispositivo de Codex (con colores y texto alrededor); no confunde versiones ni minúsculas", [extraerCodigoDispositivo("2. Enter this one-time code\n   \u001b[94mABCD-12345\u001b[0m"), extraerCodigoDispositivo("code: WXYZ-9K2P ok"), extraerCodigoDispositivo("sin código aquí v0.158.0-alpha.2"), extraerCodigoDispositivo("abcd-1234 minúsculas no")], ["ABCD-12345", "WXYZ-9K2P", undefined, undefined]);

      const wg = guionNavegador("win32", "C:\\Temp\\pradera-nav-ab12\\a1b2.url"), pg = guionNavegador("linux", "/tmp/pradera-nav-ab12/a1b2.url");
      ok("guion de Windows: un .cmd que escribe SOLO su primer argumento (%~1) en el archivo; no abre nada", wg.extension === ".cmd" && !wg.ejecutable && /%~1/.test(wg.contenido) && !/%~2|%\*|%2/.test(wg.contenido) && wg.contenido.includes('"C:\\Temp\\pradera-nav-ab12\\a1b2.url"') && !/\bstart\b|explorer|rundll32|curl|powershell/i.test(wg.contenido));
      ok("guion POSIX: un sh ejecutable que escribe solo \"$1\" en el archivo; no abre nada", pg.extension === ".sh" && pg.ejecutable && pg.contenido.startsWith("#!/bin/sh") && pg.contenido.includes(`printf '%s\\n' "$1" > '/tmp/pradera-nav-ab12/a1b2.url'`) && !/\$2|\$@|\$\*/.test(pg.contenido) && !/xdg-open|curl|\bopen\b/.test(pg.contenido));
      ok("rutas con comilla simple (POSIX) o con % (Windows) se escapan; las que no se pueden escribir con seguridad se rechazan", guionNavegador("linux", "/tmp/o'neil/x").contenido.includes(`'/tmp/o'\\''neil/x'`) && guionNavegador("win32", "C:\\T%P%\\x").contenido.includes("C:\\T%%P%%\\x") && ["C:\\a!b\\x", 'C:\\a"b\\x', "C:\\a^b\\x", "", "C:\\a\nb"].every(r => { try { guionNavegador("win32", r); return false; } catch { return true; } }) && (() => { try { guionNavegador("linux", "/tmp/a\nb"); return false; } catch { return true; } })());
      const gr = path.join(dir, "guion-real"); await fs.mkdir(gr, { recursive: true });
      const destino = path.join(gr, "destino.url"), gg = guionNavegador(process.platform, destino), prog = path.join(gr, "nav" + gg.extension), U1 = "https://claude.ai/oauth/authorize?client=x&state=a|b&scope=a%20b";
      await fs.writeFile(prog, gg.contenido, { mode: 0o700 });
      if (win) spawnSync("cmd.exe", ["/d", "/s", "/c", `""${prog}" "${U1}" otro"`], { windowsVerbatimArguments: true }); else spawnSync(prog, [U1, "otro"]);
      eq("el guion REAL de esta plataforma escribe solo el primer argumento, con & | % intactos (y no el segundo)", (await fs.readFile(destino, "utf8")).trim(), U1);
      ok("código pegado: solo caracteres de un código; rechaza espacios, comillas, ; y saltos de línea", ["abc123", "Zk3_9q-x#st4te.~%+=/"].every(codigoPegadoValido) && ["", "a b", "a;b", "a\nb", 'a"b', "$(x)", "x".repeat(513)].every(t => !codigoPegadoValido(t)));
      ok("detecta cuándo el programa pide un código pegado", pideCodigoPegado("Paste code here if prompted >") && pideCodigoPegado("Pega el código aquí") && !pideCodigoPegado("Opening browser…"));
    }

    // ================================================================ 14. «Iniciar sesión» sin terminal: flujos completos contra CLI falsos
    console.log("conexiones: inicio de sesión sin terminal — flujos (CLI falsos)");
    {
      const fdBase = path.join(dir, "ingreso"), tmpNav = path.join(fdBase, "tmp-nav");
      await fs.mkdir(tmpNav, { recursive: true });
      const envolver = async (nombre: string, js: string) => { const w = path.join(dir, nombre + (win ? ".cmd" : ".sh")); await fs.writeFile(w, win ? `@echo off\r\nnode "${js}" %*\r\n` : `#!/bin/sh\nexec node "${js}" "$@"\n`); if (!win) await fs.chmod(w, 0o755); return w; };
      const jsC = path.join(root, "test", "falsos", "claude-login.js"), jsX = path.join(root, "test", "falsos", "codex-login.js");
      // un envoltorio por escenario de «capacidades»: lo que el CLI sabe hacer se mira una vez por programa (por ruta), así que cada variante necesita su propia ruta
      const loginBin = await envolver("claude-login", jsC), xloginBin = await envolver("codex-login", jsX), binSinClaudeai = await envolver("claude-login-sin-claudeai", jsC), binSinLogin = await envolver("claude-login-sin-login", jsC), binSinDevice = await envolver("codex-login-sin-device", jsX), binSinEstado = await envolver("claude-login-sin-estado", jsC);
      const prevEnv: Record<string, string | undefined> = {}; for (const k of ["FALSO_DIR", "FALSO_MODO", "FALSO_CANARIO"]) prevEnv[k] = process.env[k];
      const vistas: IngresoVista[] = [], lineas: string[] = [], fds: string[] = [];
      conns.onLog = l => lineas.push(l);
      const sub = conns.onIngreso(v => vistas.push(JSON.parse(JSON.stringify(v))));
      externos.length = 0; portapapeles.length = 0; terminales.length = 0; shown.length = 0; entorno.abrirExternoOk = true;
      let n = 0;
      const esperar = async (cond: () => unknown, ms = 20_000, que = "") => { const t0 = Date.now(); while (!cond()) { if (Date.now() - t0 > ms) throw new Error("tiempo agotado esperando " + (que || cond.toString().slice(0, 90))); await new Promise(r => setTimeout(r, 25)); } };
      const arrancar = async (cli: "claude" | "codex", bin: string, modo: string, opts: Record<string, number> = {}) => {
        const fd = await fs.mkdtemp(path.join(fdBase, "fd-")); fds.push(fd);
        process.env.FALSO_DIR = fd; process.env.FALSO_MODO = modo; process.env.FALSO_CANARIO = CANARIO;
        conns.opcionesIngreso = { tmpDir: tmpNav, sondeoMs: 40, esperaUrlMs: 20_000, topeMs: 60_000, ...opts };
        const c = await conns.add({ name: `${cli} ${modo} ${++n}`, type: "cli", cli, bin }, { sesion: "propia" });
        const desde = vistas.length, fin = conns.ingresar(c.id);
        fin.catch(() => {});
        return { fd, c, fin, vs: () => vistas.slice(desde).filter(v => v.id === c.id) };
      };
      const go = (fd: string) => fs.writeFile(path.join(fd, "go"), "1");
      const vivo = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
      // ¿murió el proceso del CLI falso? Si ni alcanzó a escribir su pid (lo mataron antes de arrancar), tampoco queda vivo.
      const murio = async (fd: string) => { const f = path.join(fd, "pid.txt"); for (let i = 0; i < 120 && !(await existe(f)); i++) await new Promise(r => setTimeout(r, 25)); if (!(await existe(f))) return true; const pid = Number(await fs.readFile(f, "utf8")); await esperar(() => !vivo(pid), 8000, "que muriera el proceso"); return !vivo(pid); };
      const leerJson = async (f: string) => JSON.parse(await fs.readFile(f, "utf8"));
      const llamadas = async (fd: string) => (await fs.readFile(path.join(fd, "llamadas.log"), "utf8")).split("\n").filter(Boolean).map(l => JSON.parse(l) as { args?: string[]; modelo?: boolean });
      const htmlDe = (v: IngresoVista) => { conexionIngreso(v, null); const h = ingresoHtml(v.id); cerrarIngreso(v.id); return h; };
      try {
        // ---------------- Claude: flujo completo (BROWSER propio → dirección → «Abrir» → el programa termina → estado y modelos)
        const A = await arrancar("claude", loginBin, "ok");
        await esperar(() => A.vs().some(v => v.fase === "abrir"), 20_000, "claude: la fase «abrir»");
        const vA = A.vs().find(v => v.fase === "abrir")!;
        ok("claude: primero «preparando»; luego el panel dice solo el SITIO al que irá (claude.ai) y todavía no se abrió nada", A.vs()[0].fase === "preparando" && vA.host === "claude.ai" && externos.length === 0 && conns.ingresosActivos().some(v => v.id === A.c.id));
        ok("…el webview no recibe la dirección completa (ni ruta, ni parámetros, ni https://)", !/oauth|state=|client=|https?:|scope/i.test(JSON.stringify(A.vs())));
        const url1 = "https://claude.ai/oauth/authorize?client=x&state=abc&scope=a%20b";
        ok("«Abrir» abre exactamente la dirección que entregó el programa (por el guion de BROWSER, con & y %20 intactos) y pasa a «esperando»", (await conns.abrirIngreso(A.c.id)) === true && JSON.stringify(externos) === JSON.stringify([url1]) && A.vs().at(-1)?.fase === "esperando");
        ok("«Copiar enlace» lo pone en el portapapeles", (await conns.copiarIngreso(A.c.id, "enlace")) === true && portapapeles.at(-1) === url1);
        await go(A.fd);
        const finA = await A.fin;
        ok("el programa termina con 0 y la vista final es «ok»", finA.fase === "ok" && A.vs().at(-1)?.fase === "ok" && conns.ingresosActivos().length === 0);
        const eA = await leerJson(path.join(A.fd, "entorno.json"));
        ok("el entorno del hijo trae CLAUDE_CONFIG_DIR = la carpeta de la conexión y BROWSER, y no las variables de autenticación heredadas ni la carpeta de Codex", eA.cfg === A.c.configDir && !!A.c.configDir && !!eA.browser && eA.key === null && eA.oauth === null && eA.codex === null);
        ok("BROWSER es un guion propio, de nombre aleatorio, en una carpeta temporal nueva; al terminar se borró (la carpeta temporal queda vacía)", eA.browser.startsWith(tmpNav) && /pradera-nav-/.test(eA.browser) && !(await existe(eA.browser)) && (await fs.readdir(tmpNav)).length === 0);
        eq("lanzamiento con lista de argumentos fija: `auth login --claudeai`", eA.args, ["auth", "login", "--claudeai"]);
        const cA = conns.get(A.c.id)!;
        ok("al terminar se refrescó el estado con `auth status` (conectada, vía «estado») y se cargaron los modelos", cA.prueba?.estado === "conectada" && cA.prueba?.via === "estado" && (cA.models?.length ?? 0) > 0);
        ok("no se abrió ninguna terminal ni hubo llamada al modelo", terminales.length === 0 && !(await llamadas(A.fd)).some(x => x.modelo));
        const lA = lineas.filter(l => l.includes(A.c.name));
        ok("el canal de salida solo recibe líneas propias («preparando», «abrí el navegador», «esperando», «sesión iniciada»)", lA.every(l => l.startsWith("[inicio de sesión · ")) && ["preparando", "abrí el navegador", "esperando", "sesión iniciada"].every(t => lA.some(l => l.includes(t))), lA.join(" || "));

        // ---------------- Claude: la dirección solo en la salida estándar (sin llamar a BROWSER)
        const S = await arrancar("claude", loginBin, "stdout");
        await esperar(() => S.vs().some(v => v.fase === "abrir"), 20_000, "claude stdout: abrir");
        ok("claude: si la dirección sale por la salida estándar (sin BROWSER) también sirve; host claude.com", S.vs().find(v => v.fase === "abrir")?.host === "claude.com");
        await conns.abrirIngreso(S.c.id); await go(S.fd);
        ok("…y termina bien", (await S.fin).fase === "ok" && externos.at(-1) === "https://claude.com/cai/oauth/authorize?x=1");

        // ---------------- Claude: el programa pide pegar un código
        const CODIGO = ["Zk3", "pegado", "9q", "st4te"].join("-");
        const P = await arrancar("claude", loginBin, "pega");
        await esperar(() => P.vs().some(v => v.pegar), 20_000, "claude pega: pegar");
        ok("si el programa pide un código pegado, el panel muestra su cuadro (pegar) además de la dirección", P.vs().some(v => v.fase === "abrir" && v.pegar) || P.vs().at(-1)?.pegar === true);
        ok("un texto que no parece un código no se envía", conns.codigoIngreso(P.c.id, "a b; calc") === false && !(await existe(path.join(P.fd, "recibido.txt"))));
        ok("el código pegado llega al programa por su entrada estándar y el ingreso termina bien", conns.codigoIngreso(P.c.id, ` ${CODIGO} `) === true && (await P.fin).fase === "ok" && (await fs.readFile(path.join(P.fd, "recibido.txt"), "utf8")) === CODIGO);
        ok("…y el cuadro desaparece tras enviarlo (pegar:false)", P.vs().some(v => v.pegar === false));
        ok("el código pegado no aparece en ningún registro: ni vistas, ni canal de salida, ni avisos, ni terminales, ni portapapeles, ni conexiones guardadas", !JSON.stringify([vistas, lineas, shown, terminales, externos, portapapeles, conns.all]).includes(CODIGO));

        // ---------------- Codex: flujo completo con código de dispositivo
        const K = await arrancar("codex", xloginBin, "ok");
        await esperar(() => K.vs().some(v => v.fase === "abrir"), 20_000, "codex: abrir");
        const vK = K.vs().find(v => v.fase === "abrir")!, antesK = externos.length;
        ok("codex: el panel dice el sitio (auth.openai.com) y trae el código de un solo uso; todavía no se abrió el navegador", vK.host === "auth.openai.com" && vK.codigo === "ABCD-12345" && externos.length === antesK);
        ok("…el código se copió solo al portapapeles", portapapeles.includes("ABCD-12345"));
        ok("«Abrir» abre la dirección de Codex; «Copiar enlace» y «Copiar» (código) copian lo suyo", (await conns.abrirIngreso(K.c.id)) && externos.at(-1) === "https://auth.openai.com/codex/device" && (await conns.copiarIngreso(K.c.id, "enlace")) && portapapeles.at(-1) === "https://auth.openai.com/codex/device" && (await conns.copiarIngreso(K.c.id, "codigo")) && portapapeles.at(-1) === "ABCD-12345");
        await go(K.fd);
        ok("el proceso termina con 0 → «ok»", (await K.fin).fase === "ok");
        const eK = await leerJson(path.join(K.fd, "entorno.json"));
        ok("el entorno del hijo: CODEX_HOME = la carpeta de la conexión, sin OPENAI_API_KEY ni la carpeta de Claude; argumentos `login --device-auth`", eK.home === K.c.configDir && !!K.c.configDir && eK.openai === null && eK.cfg === null && JSON.stringify(eK.args) === JSON.stringify(["login", "--device-auth"]));
        const cK = conns.get(K.c.id)!;
        ok("estado por `codex login status` (vía «estado») y modelos del programa", cK.prueba?.estado === "conectada" && cK.prueba?.via === "estado" && cK.models?.[0]?.id === "gpt-falso-1");

        // ---------------- host NO permitido: no se abre y se ofrece la terminal
        const antesH = externos.length;
        for (const [cli, bin] of [["claude", loginBin], ["codex", xloginBin]] as const) {
          const H = await arrancar(cli, bin, "ajena", { esperaUrlMs: 6000 });
          const fH = await H.fin;
          ok(`${cli}: un host que no está en la lista no se abre; termina en error con motivo propio y ofrece «Abrir en una terminal»`, fH.fase === "error" && /no reconozco/.test(fH.motivo ?? "") && !H.vs().some(v => v.fase === "abrir") && externos.length === antesH && /Abrir en una terminal/.test(htmlDe(fH)));
          ok(`${cli}: …«Abrir» no hace nada sin una dirección válida, y el proceso del CLI se mató`, (await conns.abrirIngreso(H.c.id)) === false && (await murio(H.fd)));
        }
        // ---------------- tiempo agotado (tope corto inyectable) y error del programa
        const M = await arrancar("claude", loginBin, "mudo", { esperaUrlMs: 3500 }), fM = await M.fin;
        ok("tiempo agotado sin dirección: error con motivo propio, ofrece la terminal y el proceso se mató", fM.fase === "error" && /no entregó una dirección/.test(fM.motivo ?? "") && /Abrir en una terminal/.test(htmlDe(fM)) && (await murio(M.fd)));
        const MX = await arrancar("codex", xloginBin, "mudo", { esperaUrlMs: 3500 });
        ok("codex sin dirección ni código a tiempo: lo mismo", (await MX.fin).fase === "error" && (await murio(MX.fd)));
        const T = await arrancar("claude", loginBin, "espera", { topeMs: 1500 }), fT = await T.fin;
        ok("tope total de tiempo: el ingreso termina en error aunque la persona no haga nada (y se mata el proceso)", fT.fase === "error" && /tiempo máximo|minutos/.test(fT.motivo ?? "") && (await murio(T.fd)));
        const E = await arrancar("claude", loginBin, "falla"), fE = await E.fin;
        ok("el programa sale con error: «No se pudo» con el código y la terminal de respaldo", fE.fase === "error" && /código 3/.test(fE.motivo ?? "") && /No se pudo: /.test(htmlDe(fE)) && /Abrir en una terminal/.test(htmlDe(fE)));
        ok("el respaldo es el flujo de siempre: la terminal con el entorno de la conexión", (() => { terminales.length = 0; conns.login(E.c.id); return terminales.length === 1 && terminales[0].env?.CLAUDE_CONFIG_DIR === E.c.configDir && terminales[0].sent.length === 1; })());
        terminales.length = 0;
        const NF = await conns.add({ name: "Sin programa", type: "cli", cli: "claude", bin: "pradera-programa-que-no-existe-xyz" }, { sesion: "propia" }), fNF = await conns.ingresar(NF.id);
        ok("programa no encontrado: error claro y la terminal de respaldo (no se lanza nada)", fNF.fase === "error" && /No encontré el programa/.test(fNF.motivo ?? ""));
        eq("«Probar» de un programa que no existe → noEncontrado (sin llamada al modelo)", (await conns.probarEstado(NF.id)).estado, "noEncontrado");

        // ---------------- «Abrir» cuando el IDE no puede abrir el navegador; cancelar mata el proceso y limpia
        const X = await arrancar("claude", loginBin, "espera");
        await esperar(() => X.vs().some(v => v.fase === "abrir"), 20_000, "cancelar: abrir");
        entorno.abrirExternoOk = false; const nExt = externos.length;
        ok("si el IDE no logra abrir el navegador, «Abrir» devuelve false y el panel sigue en «abrir» (para copiar el enlace)", (await conns.abrirIngreso(X.c.id)) === false && X.vs().at(-1)?.fase === "abrir" && externos.length === nExt);
        entorno.abrirExternoOk = true; await conns.abrirIngreso(X.c.id);
        conns.cancelarIngreso(X.c.id);
        const fX = await X.fin;
        ok("cancelar: la vista final es «cancelado», el proceso del CLI murió y el guion temporal se borró (la carpeta temporal queda vacía)", fX.fase === "cancelado" && (await murio(X.fd)) && (await fs.readdir(tmpNav)).length === 0);
        ok("…ya no hay ingreso activo, «Abrir» no abre nada y se puede empezar otro", conns.ingresosActivos().length === 0 && (await conns.abrirIngreso(X.c.id)) === false);

        // ---------------- dos ingresos a la vez en la misma conexión
        const D = await arrancar("claude", loginBin, "espera");
        const e2 = await rej(conns.ingresar(D.c.id));
        ok("con un ingreso en curso, un segundo en la misma conexión se rechaza con un mensaje", e2 instanceof Error && /Ya hay un inicio de sesión/.test(e2.message));
        await esperar(() => D.vs().some(v => v.fase === "abrir"), 20_000, "simultáneo: abrir"); conns.cancelarIngreso(D.c.id); await D.fin;
        process.env.FALSO_DIR = (await fs.mkdtemp(path.join(fdBase, "fd-"))); fds.push(process.env.FALSO_DIR);
        const Dc = await conns.add({ name: "Dos clics", type: "cli", cli: "claude", bin: loginBin }, { sesion: "propia" });
        const dos = [conns.ingresar(Dc.id), conns.ingresar(Dc.id)].map(p => p.then(v => ({ v }), (e: unknown) => ({ e })));
        await esperar(() => vistas.some(v => v.id === Dc.id && v.fase === "abrir"), 20_000, "dos clics: abrir"); conns.cancelarIngreso(Dc.id);
        const rs = await Promise.all(dos);
        ok("dos clics en el mismo instante: uno corre y el otro se rechaza (nunca dos procesos)", rs.filter(r => "e" in r).length === 1 && rs.filter(r => "v" in r).length === 1);

        // ---------------- versiones del programa que no tienen alguna opción
        const SD = await arrancar("codex", binSinDevice, "sin-device"), fSD = await SD.fin;
        ok("codex sin --device-auth: se detecta con la ayuda, no se lanza el ingreso y se ofrece la terminal", fSD.fase === "error" && /device-auth/.test(fSD.motivo ?? "") && !(await llamadas(SD.fd)).some(x => x.args?.includes("--device-auth") && !x.args.includes("--help")) && !(await existe(path.join(SD.fd, "pid.txt"))) && /Abrir en una terminal/.test(htmlDe(fSD)));
        const SC = await arrancar("claude", binSinClaudeai, "sin-claudeai");
        await esperar(() => SC.vs().some(v => v.fase === "abrir"), 20_000, "sin claudeai: abrir"); await go(SC.fd);
        ok("claude sin --claudeai: sigue por `claude auth login` a secas (es el valor por defecto) y termina bien", (await SC.fin).fase === "ok" && JSON.stringify((await leerJson(path.join(SC.fd, "entorno.json"))).args) === JSON.stringify(["auth", "login"]));
        const SL = await arrancar("claude", binSinLogin, "sin-login"), fSL = await SL.fin;
        ok("claude sin `auth login`: error con motivo y terminal, sin lanzar nada", fSL.fase === "error" && /claude auth login/.test(fSL.motivo ?? "") && !(await existe(path.join(SL.fd, "pid.txt"))));

        // ---------------- estado por el propio programa (sin llamada al modelo) y «Probar con un mensaje» aparte
        const fdS = await fs.mkdtemp(path.join(fdBase, "fd-")); fds.push(fdS);
        process.env.FALSO_DIR = fdS; process.env.FALSO_MODO = "ok";
        const cs = await conns.add({ name: "Estado claude", type: "cli", cli: "claude", bin: loginBin }, { sesion: "propia" });
        const s1 = await conns.probarEstado(cs.id);
        ok("claude sin sesión: «Probar» usa `auth status` → «sesion» (vía estado), con mensaje propio y SIN llamar al modelo", s1.estado === "sesion" && s1.via === "estado" && /no hay una sesión/.test(s1.mensaje ?? "") && conns.get(cs.id)?.prueba?.estado === "sesion" && !(await llamadas(fdS)).some(x => x.modelo));
        await fs.writeFile(path.join(conns.get(cs.id)!.configDir!, "sesion.ok"), "1");
        const s2 = await conns.probarEstado(cs.id);
        ok("claude con sesión: «conectada» (vía estado), todavía sin llamar al modelo", s2.estado === "conectada" && s2.via === "estado" && !(await llamadas(fdS)).some(x => x.modelo));
        const s3 = await conns.probar(cs.id);
        ok("«Probar con un mensaje» sí hace la llamada mínima (vía «mensaje»)", s3.estado === "conectada" && s3.via === "mensaje" && (await llamadas(fdS)).some(x => x.modelo));
        const fdX = await fs.mkdtemp(path.join(fdBase, "fd-")); fds.push(fdX); process.env.FALSO_DIR = fdX;
        const cx = await conns.add({ name: "Estado codex", type: "cli", cli: "codex", bin: xloginBin }, { sesion: "propia" });
        const x1 = await conns.probarEstado(cx.id);
        await fs.writeFile(path.join(conns.get(cx.id)!.configDir!, "sesion.ok"), "1");
        const x2 = await conns.probarEstado(cx.id);
        ok("codex: `login status` → sin sesión / con sesión, sin llamar al modelo", x1.estado === "sesion" && x1.via === "estado" && x2.estado === "conectada" && !(await llamadas(fdX)).some(x => x.modelo));
        process.env.FALSO_MODO = "sin-estado"; process.env.FALSO_DIR = fdS;
        const cn = await conns.add({ name: "Sin estado", type: "cli", cli: "claude", bin: binSinEstado }, { sesion: "propia" });
        const sn = await conns.probarEstado(cn.id);
        ok("versión sin `auth status`: «Probar» cae a la llamada mínima de siempre", sn.estado === "conectada" && sn.via === "mensaje" && (await llamadas(fdS)).filter(x => x.modelo).length >= 2);

        // ---------------- nada de la salida cruda llega al canal, al webview, a los avisos ni a las terminales
        const impresos = await Promise.all(fds.map(f => fs.readFile(path.join(f, "impreso.txt"), "utf8").catch(() => "")));
        ok("los CLI falsos SÍ imprimieron su marcador (stdout y stderr) …", impresos.filter(t => t.includes(CANARIO)).length >= 10, String(impresos.filter(t => t.includes(CANARIO)).length));
        ok("… y NADA de lo que imprimieron llegó al canal de salida, a las vistas del webview, a los avisos, a las terminales, al portapapeles ni al estado guardado", !JSON.stringify([vistas, lineas, shown, terminales, portapapeles, externos, conns.all]).includes("SALIDA-CRUDA") && lineas.length > 0 && lineas.every(l => l.startsWith("[inicio de sesión · ")));
        ok("las vistas que viajan al webview solo traen id, fase, host, código de un solo uso, pegar y motivo propio", vistas.every(v => Object.keys(v).every(k => ["id", "fase", "host", "codigo", "pegar", "motivo"].includes(k))));
      } finally {
        sub.dispose(); conns.onLog = undefined; conns.opcionesIngreso = {}; entorno.abrirExternoOk = true; conns.cancelarTodos();
        for (const [k, v] of Object.entries(prevEnv)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
      }
    }

    // ================================================================ 15. el panel de pasos (HTML del webview)
    console.log("conexiones: panel de pasos de «Iniciar sesión»");
    {
      olvidarIngresos();
      const info = await conns.detect() as ConnectionInfo[], w = newWiz();
      const html = (v: IngresoVista) => { conexionIngreso(v, null); return ingresoHtml(v.id); };
      ok("preparando: «Preparando…» y Cancelar", /Preparando…/.test(html({ id: "claude", fase: "preparando" })) && /data-ing-cancelar="claude"/.test(ingresoHtml("claude")));
      const h2 = html({ id: "claude", fase: "abrir", host: "claude.ai" });
      ok("abrir: «Abre esta página para autorizar: <sitio>» con [Abrir] y [Copiar enlace]; sin código ni dirección completa", /Abre esta página para autorizar: <b class="ing-host">claude\.ai<\/b>/.test(h2) && /data-ing-abrir="claude"/.test(h2) && /Copiar enlace/.test(h2) && !/Tu código/.test(h2) && !/https?:/.test(h2));
      const h3 = html({ id: "codex", fase: "abrir", host: "auth.openai.com", codigo: "ABCD-12345" });
      ok("Codex: «Tu código: XXXX-XXXXX» con [Copiar]", /Tu código: <code class="ing-code">ABCD-12345<\/code>/.test(h3) && /data-ing-copiar-codigo="codex"/.test(h3));
      const h4 = html({ id: "claude", fase: "esperando", host: "claude.ai" });
      ok("esperando: «Esperando que termines en el navegador…» y Cancelar", /Esperando que termines en el navegador…/.test(h4) && /data-ing-cancelar/.test(h4) && !/data-ing-codigo=/.test(h4));
      const h5 = html({ id: "claude", fase: "esperando", host: "claude.ai", pegar: true });
      ok("si el programa pide un código: campo «Pega aquí el código que te dio la página» y [Enviar]", /Pega aquí el código que te dio la página/.test(h5) && /data-ing-codigo="claude"/.test(h5) && /data-ing-enviar="claude"/.test(h5) && /autocomplete="off"/.test(h5));
      ok("ok: «Sesión iniciada»", /Sesión iniciada/.test(html({ id: "claude", fase: "ok" })));
      const h7 = html({ id: "claude", fase: "error", motivo: "El programa terminó con error (código 3)." });
      ok("error: «No se pudo: <motivo>» con [Abrir en una terminal]", /No se pudo: El programa terminó con error \(código 3\)\./.test(h7) && /data-ing-terminal="claude"/.test(h7) && /Abrir en una terminal/.test(h7));
      const h8 = html({ id: "claude", fase: "error", host: "<img src=x onerror=alert(1)>", motivo: '"><script>alert(1)</script>' }) + html({ id: "codex", fase: "abrir", host: "<img src=x onerror=alert(1)>", codigo: "<b>x</b>" });
      ok("todo texto va escapado (motivo, sitio y código)", !/<img|<script|<b>x/.test(h8) && /&lt;script&gt;/.test(h8));
      cerrarIngreso("codex"); conexionIngreso({ id: "claude", fase: "abrir", host: "claude.ai" }, null);
      const lista = conexionesHtml(info, null), paso3 = conexionesHtml(info, { ...w, step: 3, id: "claude" });
      ok("la lista pone el panel dentro de la conexión que inicia sesión y deshabilita su «Iniciar sesión» mientras corre", /data-conn="claude"[\s\S]*?data-ingreso="claude"/.test(lista) && /data-clogin="claude" disabled/.test(lista) && /data-clogin="codex" >/.test(lista));
      ok("el asistente (paso 3) muestra el mismo panel y ya no manda a abrir una terminal ni nombra el comando", /data-ingreso="claude"/.test(paso3) && /No se abre ninguna terminal/.test(paso3) && !/claude auth login/.test(paso3) && /data-wlogin/.test(paso3));
      ok("el paso 3 de Kiro sigue con la terminal", /Se abre una terminal del IDE/.test(conexionesHtml(info, { ...w, tipo: "kiro", step: 3, id: "kiro" })));
      eq("al terminar bien, el asistente que esperaba esa conexión pasa a «Probar»; otra conexión no lo mueve", [conexionIngreso({ id: "claude", fase: "ok" }, { ...w, step: 3, id: "claude" })?.step, conexionIngreso({ id: "codex", fase: "ok" }, { ...w, step: 3, id: "claude" })?.step], [4, 3]);
      conexionIngreso({ id: "claude", fase: "cancelado" }, null);
      ok("cancelado: el panel desaparece", ingresoDe("claude") === undefined && ingresoHtml("claude") === "");
      const st = (p: ConnectionInfo["prueba"]) => estadoHtml({ ...(info.find(x => x.id === "claude")!), prueba: p });
      ok("«Última prueba» dice si fue según el propio programa (sin gastar cupo) o con un mensaje, y ofrece «Probar con un mensaje» (solo en Claude y Codex)", /según el propio programa \(sin gastar cupo\)/.test(st({ estado: "conectada", at: "2026-11-17T10:00:00Z", via: "estado" })) && /con un mensaje/.test(st({ estado: "conectada", at: "2026-11-17T10:00:00Z", via: "mensaje" })) && /data-ctestmsg="claude"/.test(st(undefined)) && !/data-ctestmsg/.test(estadoHtml({ id: "api", name: "API", type: "cloud", provider: "openai" } as ConnectionInfo)));
      const css = await fs.readFile(path.join(root, "media", "webview.css"), "utf8");
      ok("el panel usa solo tokens del tema: esquinas con var(--rk), sin px fijos en border-radius, sin colores sueltos ni desenfoque", /\.ingreso\{[^}]*calc\(10px \* var\(--rk\)\)/.test(css) && !/\.ingreso[^{]*\{[^}]*(#[0-9a-fA-F]{3,8}\b|rgba?\(|blur\(|border-radius:\d)/.test(css));
      olvidarIngresos();
    }
  } finally {
    quitar(); hooks.answer = undefined; delete config["claude"]; delete config["codex"]; delete config["kiro"]; workspace.workspaceFolders = undefined as never;
  }
  await cajonesTests(ok, eq, tmp, root);     // 0.23.1: clave dentro del asistente, acordeón, plantillas y contraste en Chrome
}
