import { aceptaImagen } from "./vision";
import * as vscode from "vscode";
import * as fs from "node:fs/promises";
import { accessSync, constants } from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { herramientaCodex, parsearCodex } from "./telemetriaCodex";
import type { LlmToolCall } from "../types";
import { costoImagenOpenAI, costoMedio, costoTarifado, type TarifaIA, type TarifaMedio } from "../tarifasIA";
import type { AgenteVista, ClaseFallo, Connection, ConnectionInfo, ConnModel, EngineId, EstadoConexion, IngresoVista, LlmUsage, PruebaConexion } from "../types";
import { IngresoCli, type DepsIngreso } from "./ingreso";
import { USOS, NOMBRE_USO, HERRAMIENTAS_PRADERA, argsCli, capsDeAyuda, escribirConfigMcp, escribirTemporal, modoDeConexion, necesitaMcp, perfilEfectivo, ENV_LIMPIO, CODEX_SIN_VIVO, type Aislamiento, type CapsAyuda, type PerfilAgente, type PerfilEditable, type ProveedorHerramientas, type ServidorMcpExterno, type UsoPerfil } from "./perfilAgente";
import { GestorVivos, ErrorTurno, lanzarCli, imagenDeProceso, memoriaDeProcesos, type EspecVivo, type VistaVivo } from "./cliVivo";
import { createHash } from "node:crypto";
import { ELEVEN_BASE, ELEVEN_MODELO, elevenVoz, elevenVoces, elevenSfx, elevenMusica, elevenPartitura, elevenTranscribir, elevenProbar, limpiar, type ElevenCfg, type InterpretacionEleven, type Transcripcion } from "./eleven";
import { tapar, comprobarDestino, tipoDeLlave } from "./llaves";
import { aModelosConexion, archivosImagenLocal, detectarRuntimes, ErrorHttpLocal, listarCompatible, listarOllama, runtimeDe, sugerirConexiones, type RuntimeDetectado } from "./locales";
import { guardarVozNombrada, resolverIdVoz, vocesDisponibles } from "../voces";

/**
 * Conexiones de IA. Un "motor" es una conexión:
 *  - CLI: claude code, codex, kiro-cli (de fábrica) o cualquier ejecutable que reciba el prompt por stdin.
 *  - Cloud: API de Anthropic o cualquier API compatible con OpenAI (OpenAI, OpenRouter, Ollama, LM Studio…).
 * Las claves viven en SecretStorage (`pradera:conn:<id>`), nunca en settings ni en exportaciones.
 */
export const BUILTIN: Connection[] = [
  { id: "claude", name: "Claude Code", type: "cli", cli: "claude", builtin: true },
  { id: "codex", name: "Codex", type: "cli", cli: "codex", builtin: true },
  { id: "kiro", name: "Kiro", type: "cli", cli: "kiro", builtin: true },
];
const DEFAULT_BIN: Record<string, string> = { claude: "claude", codex: "codex", kiro: "kiro-cli" };

// ---------------------------------------------------------------- sesión propia por conexión CLI (0.21)
/** Variables que cambian CÓMO se autentica cada CLI. Con una carpeta de cuenta propia se quitan del entorno heredado para que mande la sesión de la conexión. */
const AUTH_CLAUDE = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CONFIG_DIR", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY"];
const AUTH_CODEX = ["OPENAI_API_KEY", "OPENAI_BASE_URL", "CODEX_API_KEY", "CODEX_ACCESS_TOKEN", "CODEX_HOME"];
/** Qué variable apunta cada CLI a su carpeta de cuenta. Kiro y los ejecutables propios no tienen una conocida: usan la sesión que traiga el programa. */
const DIR_VAR: Record<string, string> = { claude: "CLAUDE_CONFIG_DIR", codex: "CODEX_HOME" };

/**
 * El entorno con el que corre el CLI de una conexión (función pura; la ÚNICA que lo decide: la ejecución, «Probar», la carga de modelos y la terminal de «Iniciar sesión» pasan por aquí).
 *  - Sin `configDir`: el entorno heredado tal cual (la sesión global del CLI, como siempre).
 *  - Con `configDir` (claude/codex): CLAUDE_CONFIG_DIR / CODEX_HOME = la carpeta de la conexión y sin las variables de autenticación heredadas
 *    (claves, tokens, URL base, y la carpeta de la OTRA herramienta). En Windows los nombres no distinguen mayúsculas.
 */
export function envParaCli(c: Pick<Connection, "cli" | "configDir">, envBase: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...envBase };
  const v = c.cli ? DIR_VAR[c.cli] : undefined;
  if (!c.configDir || !v) return env;
  const drop = new Set((c.cli === "claude" ? [...AUTH_CLAUDE, "CODEX_HOME"] : [...AUTH_CODEX, "CLAUDE_CONFIG_DIR"]).map(x => x.toUpperCase()));
  for (const k of Object.keys(env)) if (drop.has(k.toUpperCase())) delete env[k];
  env[v] = c.configDir;
  return env;
}
/** Lo mismo para `createTerminal({ env })` de VS Code: lo que cambia con su valor y lo que se quita como null. */
export function envTerminal(c: Pick<Connection, "cli" | "configDir">, envBase: NodeJS.ProcessEnv = process.env): Record<string, string | null> {
  const nuevo = envParaCli(c, envBase), out: Record<string, string | null> = {};
  for (const k of Object.keys(envBase)) if (!(k in nuevo)) out[k] = null;
  for (const [k, val] of Object.entries(nuevo)) if (val !== undefined && envBase[k] !== val) out[k] = val;
  return out;
}
/** El texto de un fallo que dice «no hay sesión» (vencida o sin iniciar) o «la clave no sirve». */
export const esErrorDeSesion = (t: string) => /session expired|oauth|not logged in|not authenticated|please (run )?\/?login|run \/login|log ?in|login|failed to authenticate|authentication[_ ](error|failed|required)|\b401\b|unauthorized|invalid[ _-]?(api[ _-]?key|x-api-key)|incorrect api key/i.test(t);
/** El sistema no encontró el programa (cmd.exe, PowerShell y sh lo dicen distinto). */
const esProgramaFaltante = (t: string) => /no se reconoce|no puede encontrar (la ruta|el archivo)|ruta de acceso especificada no se encuentra|is not recognized|command not found|no such file or directory|cannot find the (path|file)|ENOENT/i.test(t);
/** Lo que el CLI instalado sabe hacer (se mira su ayuda una vez). */
export interface Capacidades { noEncontrado: boolean; ingreso: boolean; claudeai: boolean; deviceAuth: boolean; estado: boolean }
/** Error de una conexión con su clase, para que la interfaz sepa si ofrecer «Iniciar sesión». */
export class ConnError extends Error { constructor(msg: string, readonly kind: Exclude<EstadoConexion, "conectada"> = "error", readonly conexion?: string) { super(msg); this.name = "ConnError"; } }
const BIN_OK = /^[\w .:\\/()~@+-]{1,260}$/;
const MODELOS_FABRICA: Record<string, ConnModel[]> = {
  claude: [{ id: "opus", label: "Opus (alias del CLI)", origin: "fabrica" }, { id: "sonnet", label: "Sonnet (alias del CLI)", origin: "fabrica" }, { id: "haiku", label: "Haiku (alias del CLI)", origin: "fabrica" },
    // ids completos (el CLI acepta `--model <alias | id completo>`): lo que usa la tripulación del Director, que no depende de a qué versión apunte el alias
    { id: "claude-fable-5-2", label: "Fable 5.2", origin: "fabrica" }, { id: "claude-opus-5-5", label: "Opus 5.5", origin: "fabrica" }, { id: "claude-sonnet-5-5", label: "Sonnet 5.5", origin: "fabrica" }],
};

// ---------------------------------------------------------------- medición (0.20.0): tokens y costo que el proveedor INFORMA; lo que no informa queda ausente
const nn = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);
const usageOf = (u: LlmUsage): LlmUsage | undefined => { const o: LlmUsage = {}; for (const k of ["input", "output", "cacheRead", "cacheWrite"] as const) if (u[k] !== undefined) o[k] = u[k]; return Object.keys(o).length ? o : undefined; };
/** Respuesta de `claude -p --output-format json`: el texto, los tokens (entrada, salida, caché leída y escrita), el costo y el modelo. Si no es ese JSON, el texto tal cual y sin números. */
export function parseClaudeResult(s: string): Pick<LlmResult, "text" | "tokens" | "costUsd" | "model" | "modelos"> {
  let j: Record<string, unknown>;
  try { const p = JSON.parse(s); if (!p || typeof p !== "object" || Array.isArray(p)) return { text: s }; j = p as Record<string, unknown>; } catch { return { text: s }; }
  const text = String(j.result ?? j.content ?? s);
  const u = (j.usage ?? {}) as Record<string, unknown>, mu = (j.modelUsage ?? {}) as Record<string, Record<string, unknown>>, models = Object.keys(mu);
  let tokens = usageOf({ input: nn(u.input_tokens), output: nn(u.output_tokens), cacheRead: nn(u.cache_read_input_tokens), cacheWrite: nn(u.cache_creation_input_tokens) });
  if (models.length) {
    // `modelUsage` suma TODOS los modelos que trabajaron (también los subagentes del modo Objetivo): si trae más que `usage`, el presupuesto cuenta lo mayor
    const sum = (k: string) => { const xs = models.map(m => nn(mu[m]?.[k])).filter((x): x is number => x !== undefined); return xs.length ? xs.reduce((a, b) => a + b, 0) : undefined; };
    const alt = usageOf({ input: sum("inputTokens"), output: sum("outputTokens"), cacheRead: sum("cacheReadInputTokens"), cacheWrite: sum("cacheCreationInputTokens") });
    if (!tokens) tokens = alt;
    else if (alt) { const mx = (a?: number, b?: number) => (a === undefined ? b : b === undefined ? a : Math.max(a, b)); tokens = usageOf({ input: mx(tokens.input, alt.input), output: mx(tokens.output, alt.output), cacheRead: mx(tokens.cacheRead, alt.cacheRead), cacheWrite: mx(tokens.cacheWrite, alt.cacheWrite) }); }
  }
  const modelos = models.length > 1 ? models.map(model => {
    const m = mu[model];
    return { model, tokens: usageOf({ input: nn(m?.inputTokens), output: nn(m?.outputTokens),
      cacheRead: nn(m?.cacheReadInputTokens), cacheWrite: nn(m?.cacheCreationInputTokens) }), costUsd: nn(m?.costUSD) };
  }) : undefined;
  const modelCosts = models.map(m => nn(mu[m]?.costUSD)).filter((x): x is number => x !== undefined);
  const costUsd = nn(j.total_cost_usd) ?? nn(j.cost_usd) ?? (modelCosts.length ? modelCosts.reduce((a, b) => a + b, 0) : undefined);
  return { text, ...(tokens ? { tokens } : {}), ...(costUsd !== undefined ? { costUsd } : {}), ...(modelos ? { modelos } : models.length ? { model: models[0] } : typeof j.model === "string" ? { model: j.model } : {}) };
}
/** `usage` de la API de Anthropic (el input NO incluye la caché). */
export const usageFromAnthropic = (u: unknown): LlmUsage | undefined => { const x = (u ?? {}) as Record<string, unknown>; return usageOf({ input: nn(x.input_tokens), output: nn(x.output_tokens), cacheRead: nn(x.cache_read_input_tokens), cacheWrite: nn(x.cache_creation_input_tokens) }); };
/**
 * `usage` de una API compatible con OpenAI (OpenAI, OpenRouter, Ollama, LM Studio): prompt_tokens / completion_tokens y, si viene, los tokens de caché.
 * El «input» queda SIN la parte que vino de caché (igual que Anthropic), para que las dos se lean igual. También entiende el formato propio de Ollama (prompt_eval_count / eval_count).
 */
export function usageFromOpenAI(u: unknown, top?: Record<string, unknown>): LlmUsage | undefined {
  const x = (u ?? {}) as Record<string, unknown>, d = (x.prompt_tokens_details ?? {}) as Record<string, unknown>;
  const prompt = nn(x.prompt_tokens) ?? nn(top?.prompt_eval_count), cached = nn(d.cached_tokens);
  return usageOf({ input: prompt !== undefined && cached !== undefined ? Math.max(0, prompt - cached) : prompt, output: nn(x.completion_tokens) ?? nn(top?.eval_count), cacheRead: cached });
}

/** Lo que devuelve una llamada a la IA, con su medición. `tokens` y `costUsd` solo existen si el proveedor los informó. */
export interface LlmResult { text: string; connection: string; connectionName?: string; model?: string; tokens?: LlmUsage; costUsd?: number; costoEstimado?: boolean; modelos?: import("../types").UsoModeloIA[]; skills?: string[]; tools?: LlmToolCall[]; ms: number; /** 0.23.0: la llamada tuvo las herramientas de Pradera (si no, el agente usa los bloques de texto). */ herramientas?: boolean; /** Modo de aislamiento con el que corrió (puede ser otro que el elegido si al programa le faltaba una opción). */ modo?: Aislamiento; /** Origen del proceso: uno por llamada, uno vivo, la reserva… */ proceso?: string; avisos?: string[] }
type Raw = Omit<LlmResult, "connection" | "ms">;
const RUTA_MCP = "@@MCP@@", RUTA_SIS = "@@SIS@@", RUTA_AGE = "@@AGE@@";
const MODEL_OK = /^[\w.:/@+-]{1,100}$/;
/** Kiro: cuánto vale la lista ya pedida (o el error ya visto) antes de volver a ejecutar el CLI sin que la persona lo pida. */
export const CACHE_MODELOS_KIRO_MS = 5 * 60_000;

/** Lista de Kiro CLI. En texto solo acepta filas de modelos, no avisos del programa. */
export function modelosDeKiro(out: string): ConnModel[] {
  const limpio = out.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").trim();
  const models = new Map<string, ConnModel>();
  const add = (id: unknown, label?: unknown) => {
    if (typeof id !== "string" || !MODEL_OK.test(id) || models.has(id)) return;
    models.set(id, { id, ...(typeof label === "string" && label !== id ? { label } : {}), origin: "programa" });
  };
  try {
    const json = JSON.parse(limpio);
    const entries: unknown = Array.isArray(json) ? json : json?.models;
    if (Array.isArray(entries)) for (const entry of entries) {
      if (typeof entry === "string") add(entry);
      else if (entry && typeof entry === "object") {
        const m = entry as Record<string, unknown>;
        add(m.id ?? m.modelId ?? m.model_id ?? m.name, m.displayName ?? m.display_name ?? m.label);
      }
    }
  } catch {
    for (const row of limpio.split(/\r?\n/)) {
      const m = /^\s*(?:\*\s+)?([\w.:/@+-]{1,100})\s{2,}(?:\d+(?:\.\d+)?x\s+credits?\b|variable\b)/i.exec(row);
      if (m) add(m[1]);
    }
  }
  return [...models.values()];
}

/** Lo que una llamada puede pedir además del prompt (0.23.0). */
export interface LlmOptsAgente {
  lecturaEditorial?: boolean;
  /** Para qué es la llamada: define el perfil de agente (por defecto «tarjeta»: sin herramientas ni MCP). */
  uso?: UsoPerfil;
  /** Lo que el bot cambia del perfil de su conexión. */
  perfil?: PerfilEditable;
  /** El `cwd` lo pidió quien llama de verdad (una tarjeta con carpeta propia). En el modo «limpio» sin esto la carpeta de trabajo es una carpeta neutra de Pradera, no el proyecto abierto. */
  cwdPedido?: boolean;
  /** Quiere las herramientas de Pradera (servidor MCP propio) en esta llamada; si no se puede, la llamada sigue sin ellas y `herramientas` queda en false. */
  herramientas?: { botId?: string; conv?: number; quien?: string; servidores?: string[] };
  /** Solo objetivo: subagentes con contexto acotado (`--agents`, src/agent/subagentes.ts). Se usan si el perfil los permite y el programa acepta `--agents` con archivo. */
  subagentes?: Record<string, { description: string; prompt: string; tools: string[]; model?: string }>;
  /** Servidores MCP del usuario que el perfil también ve (nombre → configuración de `pradera.mcpServers`). */
  mcpExternos?: Record<string, ServidorMcpExterno>;
  /** Proceso vivo por conversación/bot: `clave` identifica la conversación; `mensaje` es solo lo NUEVO (el prompt completo va a un proceso nuevo); `reciclarCada` cierra el proceso tras N turnos. */
  vivo?: { clave: string; mensaje?: string; historial?: () => string; reciclarCada?: number; /** Cada llamada es un encargo independiente (tarjetas de IA dentro de un ciclo): se le avisa al modelo que ignore lo anterior. */ independiente?: boolean };
  /** Una línea para la persona (modo cambiado, proceso relanzado…). */
  onAviso?: (linea: string) => void;
  /** Se llama con «vivo» si el turno usó un proceso ya arrancado o «arrancando» si hubo que lanzar uno (para el indicador del chat). */
  onProceso?: (estado: "vivo" | "arrancando") => void;
}
/** las imágenes de un pedido (una o varias). */
export const imagenesDe = (x: string | readonly string[] | undefined): string[] => (x === undefined ? [] : typeof x === "string" ? [x] : [...x]).filter(Boolean);
/** el contenido del mensaje con las imágenes como bloques (Anthropic: base64; OpenAI: data URL). Sin imágenes, el texto tal cual. */
export async function contenidoConImagenes(prompt: string, imagenes: string | readonly string[] | undefined, api: "anthropic" | "openai"): Promise<unknown> {
  const lista = imagenesDe(imagenes); if (!lista.length) return prompt;
  const { readFile } = await import("node:fs/promises");
  const tipo = (f: string) => (/\.png$/i.test(f) ? "image/png" : /\.webp$/i.test(f) ? "image/webp" : "image/jpeg");
  const bloques = await Promise.all(lista.map(async f => { const b64 = (await readFile(f)).toString("base64");
    return api === "anthropic" ? { type: "image", source: { type: "base64", media_type: tipo(f), data: b64 } } : { type: "image_url", image_url: { url: `data:${tipo(f)};base64,${b64}` } }; }));
  return [...bloques, { type: "text", text: prompt }];
}
export interface LlmOpts extends LlmOptsAgente { /** Imagen(es) que viajan en el pedido (solo motores con visión «adjunto»: API Anthropic/OpenAI y CLI de Codex). */ imagenAdjunta?: string | readonly string[]; cwd?: string; timeoutMs?: number; onLog?: (s: string) => void; onHerramienta?: (h: LlmToolCall) => void; system?: string; signal?: AbortSignal; model?: string; /** No avisar al IDE si la sesión venció (lo usan «Probar» y la carga de modelos, que ya muestran el estado). */ silencioso?: boolean }

const EMBED_HELP = "Para activarla: Tools y MCP → Conexiones de IA → Agregar conexión → «Local · Ollama» (dirección http://localhost:11434/v1) y en Ollama baja el modelo con «ollama pull nomic-embed-text»; también sirve cualquier API compatible con OpenAI. Sin eso, apaga «Buscar también por significado»: la búsqueda por palabras funciona igual.";

/** Un fallo HTTP de un proveedor por API: 401/403 = la clave no sirve (se arregla con «Clave»). */
function httpError(c: Connection, status: number, msg?: string, key?: string): ConnError {
  const m = tapar(typeof msg === "string" ? msg : "", key);          // el proveedor a veces devuelve la llave (a medias): jamás sale ni un fragmento
  return status === 401 || status === 403
    ? new ConnError(`La conexión «${c.name}»: el proveedor rechazó la clave (HTTP ${status}${m ? " " + m.slice(0, 120) : ""}). Cámbiala con «Clave».`, "sesion", c.id)
    : new ConnError(`${c.name}: HTTP ${status} ${m}`.trim(), "error", c.id);
}
/** Corre un programa corto (sin prompt) y devuelve lo que imprimió. Sirve para pedirle su catálogo de modelos al CLI. */
function correr(bin: string, args: string[], env: NodeJS.ProcessEnv, timeoutMs = 20_000): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise(resolve => {
    let out = "", err = "", done = false;
    const fin = (code: number | null) => { if (done) return; done = true; clearTimeout(t); resolve({ code, out, err }); };
    let child: ReturnType<typeof lanzarCli>;
    try { child = lanzarCli(bin, args, { env, stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { return resolve({ code: null, out: "", err: (e as Error).message }); }
    const t = setTimeout(() => { child.kill(); fin(null); }, timeoutMs);
    child.stdout?.on("data", d => { out += d; if (out.length > 2_000_000) child.kill(); });
    child.stderr?.on("data", d => { err += d; });
    child.on("error", e => { err += e.message; fin(null); });
    child.on("close", code => fin(code));
  });
}
/** Los ajustes de los procesos vivos (con valores por defecto si el IDE no los tiene). */
function vscodeCfg(): { maxVivos: number; reserva: boolean; inactividadMin: number } {
  try {
    const c = vscode.workspace.getConfiguration("pradera.cli"), n = (k: string, d: number) => { const v = Number(c.get(k, d)); return Number.isFinite(v) ? v : d; };
    return { maxVivos: Math.max(1, Math.min(16, n("maxVivos", 3))), reserva: c.get<boolean>("reserva", true) !== false, inactividadMin: Math.max(1, Math.min(240, n("inactividadMin", 10))) };
  } catch { return { maxVivos: 3, reserva: true, inactividadMin: 10 }; }
}
/** Una huella barata del programa (tamaño y fecha del archivo que se ejecuta) para saber si su `--help` guardado sigue valiendo. */
async function huellaBin(bin: string): Promise<string | undefined> {
  const exts = process.platform === "win32" ? ["", ".exe", ".cmd", ".bat"] : [""];
  const dirs = path.isAbsolute(bin) ? [""] : (process.env.PATH ?? "").split(path.delimiter);
  for (const d of dirs) for (const e of exts) { try { const f = d ? path.join(d, bin + e) : bin + e, st = await fs.stat(f); if (st.isFile()) return `${st.size}-${Math.round(st.mtimeMs)}`; } catch { /* sigue */ } }
  return undefined;
}
/** Una prueba guardada por una versión anterior pudo traer un trozo de la llave en su mensaje: se tapa al leerla. */
const limpioDeLlaves = (c: Connection): Connection => (c.prueba?.mensaje && tapar(c.prueba.mensaje) !== c.prueba.mensaje ? { ...c, prueba: { ...c.prueba, mensaje: tapar(c.prueba.mensaje) } } : c);
const cortoMsg = (e: unknown) => tapar(String(e instanceof Error ? e.message : e)).replace(/\s+/g, " ").slice(0, 200);

/** Imágenes, voz y ElevenLabs: conexiones por API que no responden texto. */
const esNoTexto = (c: Connection) => c.type === "cloud" && !!c.kind && c.kind !== "text";
/** La clase de un fallo de una conexión de texto por API, deducida de su mensaje. */
const claseDeMensaje = (kind: string, m: string): ClaseFallo => kind === "sesion" ? "llave" : /quota|HTTP 429|insufficient/i.test(m) ? "cuota" : /no pude conectar|fetch failed|ECONN|ENOTFOUND|timeout|sin respuesta/i.test(m) ? "red" : "otro";

/** Lo que se guarda de una conexión «Local · Imagen»: solo los campos conocidos y como texto recortado (nada más viaja desde el panel a una ruta ejecutable). */
export function imagenLocalLimpia(x: unknown): NonNullable<Connection["imagenLocal"]> {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>, t = (k: string) => (typeof o[k] === "string" ? (o[k] as string).trim().slice(0, 1000) : ""), n = Number(o.timeoutS);
  const server = t("server");
  return { exe: t("exe"), model: t("model"), llm: t("llm"), vae: t("vae"), ...(server ? { server } : {}), ...(Array.isArray(o.extraArgs) ? { extraArgs: o.extraArgs.filter((a): a is string => typeof a === "string").slice(0, 40) } : {}), ...(Number.isFinite(n) && n > 0 ? { timeoutS: n } : {}) };
}
export class Connections {
  private readonly _onChange = new vscode.EventEmitter<void>();
  readonly onChange = this._onChange.event;
  private readonly _onIngreso = new vscode.EventEmitter<IngresoVista>();
  /** El avance de cada «Iniciar sesión» sin terminal (el panel lo pasa al webview). */
  readonly onIngreso = this._onIngreso.event;
  /** Canal de salida de Pradera: solo líneas propias del inicio de sesión, nunca lo que escribe el programa. */
  onLog?: (linea: string) => void;
  /** Canal de registro de Pradera para lo del arranque limpio y los procesos vivos (avisos de modo, relanzados, medidas). Aparte de `onLog`, que es solo del inicio de sesión. */
  onRegistro?: (linea: string) => void;
  /** Plazos y carpeta temporal del inicio de sesión (las pruebas los acortan). */
  opcionesIngreso: Partial<Pick<DepsIngreso, "esperaUrlMs" | "topeMs" | "sondeoMs" | "tmpDir">> = {};
  constructor(private ctx: vscode.ExtensionContext) {
    this.vivos = new GestorVivos({
      registro: l => this.onRegistro?.(l), imagenDe: imagenDeProceso, memoria: memoriaDeProcesos,
      pids: { leer: () => this.ctx.globalState.get("pidsVivos", []), guardar: v => this.ctx.globalState.update("pidsVivos", v) },
    });
  }

  get custom(): Connection[] { return this.ctx.globalState.get<Connection[]>("connections", []); }
  /** Lo que la persona fijó en una conexión de fábrica (carpeta de cuenta, modelos, última prueba): las de fábrica viven en el código, esto va encima. */
  private get patches(): Record<string, Partial<Connection>> { return this.ctx.globalState.get<Record<string, Partial<Connection>>>("connectionPatch", {}); }
  get all(): Connection[] { const p = this.patches; return [...BUILTIN.map(b => ({ ...b, ...(p[b.id] ?? {}) })), ...this.custom].map(limpioDeLlaves); }
  get(id: EngineId): Connection | undefined { return this.all.find(c => c.id === id); }
  secretKey(id: string) { return `pradera:conn:${id}`; }

  /** Guarda cambios en una conexión (de fábrica o propia) y avisa a las pantallas. */
  async patch(id: string, p: Partial<Connection>) {
    if (BUILTIN.some(b => b.id === id)) { const all = { ...this.patches }; all[id] = { ...(all[id] ?? {}), ...p }; await this.ctx.globalState.update("connectionPatch", all); }
    else await this.ctx.globalState.update("connections", this.custom.map(c => (c.id === id ? { ...c, ...p } : c)));
    this._onChange.fire();
  }

  async add(c: Omit<Connection, "id">, o: { sesion?: "propia" | "global" } = {}): Promise<Connection> {
    const base = (c.name || c.provider || c.cli || "ia").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "ia";
    let id = base, n = 2; while (this.get(id)) id = `${base}-${n++}`;
    const conn: Connection = { ...c, id, builtin: false };
    delete conn.configDir;                                   // la carpeta de cuenta la decide este módulo, no quien llama
    if (conn.kind === "imagelocal") conn.imagenLocal = imagenLocalLimpia(conn.imagenLocal);
    else delete conn.imagenLocal;                            // solo «Local · Imagen» guarda rutas de programas
    await this.ctx.globalState.update("connections", [...this.custom, conn]);
    if (o.sesion === "propia" && this.usaCarpeta(conn)) await this.usarCuentaPropia(id);
    this._onChange.fire();
    return this.get(id) ?? conn;
  }
  /** Quita la conexión. La carpeta de cuenta SOLO se borra si se pide, y solo si la creó Pradera (nunca una carpeta que la persona eligió). */
  async remove(id: string, o: { borrarCuenta?: boolean } = {}) {
    this.cancelarIngreso(id);
    const c = this.get(id);
    await this.ctx.globalState.update("connections", this.custom.filter(x => x.id !== id));
    await this.ctx.secrets.delete(this.secretKey(id));
    if (o.borrarCuenta && c) await this.borrarCarpetaPropia(c);
    this._onChange.fire();
  }
  /** Pide la clave en un input enmascarado del IDE (nunca pasa por el webview). */
  async askKey(id: string): Promise<boolean> {
    const c = this.get(id); if (!c) return false;
    const key = await vscode.window.showInputBox({ prompt: `API key para ${c.name} (se guarda cifrada en el IDE)`, password: true, ignoreFocusOut: true });
    if (!key) return false;
    await this.ctx.secrets.store(this.secretKey(id), key.trim()); this._onChange.fire();
    return true;
  }

  /**
   * 0.23.1: guarda la clave que la persona escribió DENTRO del panel. Se recorta (espacios y saltos de línea alrededor); vacía o con saltos en medio se rechaza con un motivo claro.
   * Va directo a SecretStorage: no se registra, no se devuelve y no entra a ningún prompt. Nunca lanza: el panel recibe siempre una respuesta (`respuestaClave`).
   */
  async guardarClave(id: string, valor: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
    const c = this.get(id); if (!c) return { ok: false, error: "Esa conexión ya no existe." };
    if (c.type !== "cloud") return { ok: false, error: "Esta conexión no usa clave: inicia sesión con su programa." };
    const v = typeof valor === "string" ? valor.trim() : "";
    if (!v) return { ok: false, error: "Escribe la clave antes de guardar (estaba vacía)." };
    if (/[\r\n\t]/.test(v) || v.length > 4096) return { ok: false, error: "La clave tiene saltos de línea o es demasiado larga: cópiala de nuevo, sin lo que sobre." };
    try { await this.ctx.secrets.store(this.secretKey(id), v); } catch { return { ok: false, error: "El IDE no pudo guardar la clave cifrada." }; }
    this._onChange.fire();
    return { ok: true };
  }
  /** El mensaje que va al panel tras guardar: solo si la conexión quedó con clave, jamás la clave. */
  async respuestaClave(id: string, r: { ok: true } | { ok: false; error: string }): Promise<{ type: "conn:keyDone"; id: string; ok: boolean; hasKey: boolean; error?: string }> {
    const hasKey = !!(await this.ctx.secrets.get(this.secretKey(id)));
    return { type: "conn:keyDone", id, ok: r.ok, hasKey, ...(r.ok ? {} : { error: r.error }) };
  }

  bin(c: Connection): string {
    if (c.bin) return c.bin;
    if (c.cli && c.cli !== "custom") {
      const bin = vscode.workspace.getConfiguration("pradera.engines").get<string>(c.cli, DEFAULT_BIN[c.cli]);
      if (c.cli === "kiro" && bin === DEFAULT_BIN.kiro && process.platform === "darwin") {
        // El IDE abierto desde el Dock puede no heredar el PATH de la terminal.
        const dirs = (process.env.PATH ?? "").split(path.delimiter).filter(path.isAbsolute);
        for (const dir of [...dirs, path.join(os.homedir(), ".local", "bin"), "/opt/homebrew/bin", "/usr/local/bin"]) {
          const candidate = path.join(dir, bin);
          try { accessSync(candidate, constants.X_OK); return candidate; } catch { /* probar el siguiente directorio */ }
        }
      }
      return bin;
    }
    return "";
  }

  // ---------------------------------------------------------------- carpeta de cuenta propia
  /** ¿Este CLI sabe usar una carpeta de cuenta? (claude y codex; kiro y los ejecutables propios usan la sesión que traiga el programa) */
  usaCarpeta(c: Connection): boolean { return c.type === "cli" && (c.cli === "claude" || c.cli === "codex"); }
  private cuentasRoot() { return path.join(this.ctx.globalStorageUri.fsPath, "cuentas"); }
  cuentaDir(id: string) { return path.join(this.cuentasRoot(), id.replace(/[^\w.-]/g, "_")); }
  /** ¿Esa carpeta cae dentro del espacio de trabajo abierto? Una cuenta nunca puede vivir ahí (iría a git, a una copia de seguridad o a un zip). */
  private enElEspacio(dir: string): boolean {
    const norm = (p: string) => path.resolve(p).replace(/[\\/]+$/, "").toLowerCase();
    const d = norm(dir);
    return (vscode.workspace.workspaceFolders ?? []).some(f => { const w = norm(f.uri.fsPath); return d === w || d.startsWith(w + path.sep); });
  }
  /** La conexión usa una carpeta de cuenta creada por Pradera bajo el almacenamiento global de la extensión. */
  async usarCuentaPropia(id: string): Promise<string> {
    const c = this.get(id); if (!c || !this.usaCarpeta(c)) throw new Error("Esta conexión no admite una sesión propia: usa la que trae el programa.");
    const dir = this.cuentaDir(id);
    if (this.enElEspacio(dir)) throw new Error("La carpeta de cuenta no puede estar dentro del espacio de trabajo.");
    await fs.mkdir(dir, { recursive: true });
    await this.patch(id, { configDir: dir });
    return dir;
  }
  /** La conexión vuelve a la sesión global del CLI (como antes). No toca ninguna carpeta. */
  async usarSesionGlobal(id: string) { await this.patch(id, { configDir: undefined }); }
  /** La conexión usa otra carpeta que la persona eligió (debe ser absoluta y fuera del espacio de trabajo). */
  async usarCarpeta(id: string, dir: string): Promise<string> {
    const c = this.get(id); if (!c || !this.usaCarpeta(c)) throw new Error("Esta conexión no admite una carpeta de cuenta.");
    if (!path.isAbsolute(dir)) throw new Error("La carpeta de cuenta tiene que ser una ruta completa.");
    if (this.enElEspacio(dir)) throw new Error("La carpeta de cuenta no puede estar dentro del espacio de trabajo.");
    await fs.mkdir(dir, { recursive: true });
    await this.patch(id, { configDir: path.resolve(dir) });
    return path.resolve(dir);
  }
  /** ¿La carpeta de cuenta de esta conexión la creó Pradera (bajo su almacenamiento global)? Solo esas se pueden borrar desde aquí. */
  cuentaEsDePradera(c: Connection): boolean {
    if (!c.configDir) return false;
    const root = path.resolve(this.cuentasRoot()).toLowerCase();
    return path.resolve(c.configDir).toLowerCase().startsWith(root + path.sep);
  }
  private async borrarCarpetaPropia(c: Connection) {
    if (!c.configDir) return;
    if (this.cuentaEsDePradera(c)) await fs.rm(path.resolve(c.configDir), { recursive: true, force: true });      // solo lo que creó Pradera
  }
  /** Quita la sesión propia de una conexión (vuelve a la global); con `borrar`, también borra la carpeta si la creó Pradera. */
  async dejarCuenta(id: string, borrar = false) { const c = this.get(id); await this.usarSesionGlobal(id); if (borrar && c) await this.borrarCarpetaPropia(c); }
  /** El entorno con el que corre el CLI de esta conexión. */
  env(c: Connection): NodeJS.ProcessEnv { return envParaCli(c, process.env); }

  // ---------------------------------------------------------------- iniciar sesión en una TERMINAL del IDE (respaldo de claude/codex y camino de Kiro y ejecutables propios; la persona escribe todo ahí)
  private avisoSesion = new Map<string, number>();
  /** El comando de inicio de sesión de cada CLI (verificado con `--help`): claude → `claude auth login`; codex → `codex login`. Kiro y otros: ninguno (se abre la terminal con el entorno y un texto). */
  comandoLogin(c: Connection): string | undefined {
    const bin = this.bin(c); if (!bin) return undefined;
    const q = /\s/.test(bin) ? (process.platform === "win32" ? `& "${bin}"` : `"${bin}"`) : bin;
    return c.cli === "claude" ? `${q} auth login` : c.cli === "codex" || c.cli === "kiro" ? `${q} login` : undefined;
  }
  /**
   * «Iniciar sesión»: abre una terminal del IDE con el entorno de la conexión ya puesto y lanza el comando de inicio de sesión del CLI.
   * Pradera NO escribe usuario, contraseña ni códigos: la persona termina el inicio de sesión en la terminal o en el navegador.
   */
  login(id: string): { comando?: string } {
    const c = this.get(id); if (!c) throw new Error(`Conexión de IA "${id}" no existe.`);
    if (c.type !== "cli") throw new Error(`«${c.name}» es un proveedor por API: no tiene inicio de sesión, usa «Clave».`);
    const bin = this.bin(c);
    if (!bin) throw new Error(`${c.name}: falta el ejecutable`);
    if (!BIN_OK.test(bin)) throw new Error(`${c.name}: el ejecutable tiene caracteres que no se pueden usar en una terminal.`);
    const comando = this.comandoLogin(c);
    const term = vscode.window.createTerminal({ name: `Pradera · ${c.name}`, env: envTerminal(c, process.env) });
    term.show();
    if (comando) {
      term.sendText(comando);
      void vscode.window.showInformationMessage(`${c.name}: termina el inicio de sesión en la terminal y en el navegador que se abre; después pulsa «Probar».`);
    } else {
      void vscode.window.showInformationMessage(`${c.name}: se abrió una terminal. Escribe ahí «${path.basename(bin)}» y sigue los pasos de inicio de sesión de ese programa; después pulsa «Probar».`);
    }
    return { comando };
  }
  // ---------------------------------------------------------------- iniciar sesión SIN terminal (claude y codex)
  private ingresos = new Map<string, IngresoCli | { cancelado: boolean }>();
  private caps = new Map<string, Capacidades>();
  /** ¿Esta conexión puede iniciar sesión sin terminal? (claude y codex; Kiro y los ejecutables propios siguen con la terminal) */
  admiteIngreso(c: Connection): boolean { return this.usaCarpeta(c); }
  /**
   * Lo que sabe hacer el CLI instalado, mirando su ayuda UNA vez (por programa): `claude auth login` (y `--claudeai`), `claude auth status`, `codex login --device-auth`, `codex login status`.
   * Sin iniciar sesión, sin red y sin gastar cupo. Si el programa no responde no se guarda (se vuelve a mirar la próxima vez).
   */
  async capacidades(c: Connection): Promise<Capacidades> {
    const bin = this.bin(c), key = `${c.cli}|${bin}`, hit = this.caps.get(key);
    if (hit) return hit;
    const env = this.env(c), todo = (r: { out: string; err: string }) => r.out + "\n" + r.err;
    let cap: Capacidades, vivo = true;
    if (c.cli === "claude") {
      const l = await correr(bin, ["auth", "login", "--help"], env, 15_000), st = await correr(bin, ["auth", "status", "--help"], env, 15_000);
      vivo = l.code !== null && !(l.code !== 0 && esProgramaFaltante(l.err));
      cap = { noEncontrado: !vivo, ingreso: l.code === 0 && /login/i.test(todo(l)), claudeai: /--claudeai\b/.test(todo(l)), deviceAuth: false, estado: st.code === 0 };
    } else {
      const l = await correr(bin, ["login", "--help"], env, 15_000);
      vivo = l.code !== null && !(l.code !== 0 && esProgramaFaltante(l.err));
      cap = { noEncontrado: !vivo, ingreso: l.code === 0, claudeai: false, deviceAuth: /--device-auth\b/.test(todo(l)), estado: /^\s+status\b/m.test(l.out) };
    }
    if (vivo) this.caps.set(key, cap);
    return cap;
  }
  /**
   * El estado de la sesión según el PROPIO programa, sin llamar al modelo y sin gastar cupo: `claude auth status` (JSON; código 0 = con sesión) y `codex login status` (código 0 = con sesión),
   * con el entorno de la conexión. De la respuesta solo se mira el código de salida y, en Claude, el booleano `loggedIn`: nada más se lee ni se guarda.
   * `undefined` = este programa no tiene ese comando (versión vieja, Kiro u otro ejecutable).
   */
  async estadoPorPrograma(c: Connection): Promise<PruebaConexion | undefined> {
    if (!this.admiteIngreso(c)) return undefined;
    const bin = this.bin(c); if (!bin || !BIN_OK.test(bin)) return undefined;
    const cap = await this.capacidades(c);
    if (cap.noEncontrado) return { estado: "noEncontrado", at: new Date().toISOString(), mensaje: `No encontré el programa «${bin}».`, via: "estado" };
    if (!cap.estado) return undefined;
    const r = await correr(bin, c.cli === "claude" ? ["auth", "status"] : ["login", "status"], this.env(c), 20_000), at = new Date().toISOString();
    if (r.code === null) return { estado: "error", at, mensaje: "El programa no respondió a tiempo.", via: "estado" };
    if (r.code !== 0 && !r.out.trim() && esProgramaFaltante(r.err)) return { estado: "noEncontrado", at, mensaje: `No encontré el programa «${bin}».`, via: "estado" };
    let dentro: boolean | undefined;
    if (c.cli === "claude") { try { const j = JSON.parse(r.out); if (j && typeof j.loggedIn === "boolean") dentro = j.loggedIn; } catch { /* no es JSON: vale el código */ } }
    return r.code === 0 && dentro !== false ? { estado: "conectada", at, via: "estado" } : { estado: "sesion", at, mensaje: "El programa dice que no hay una sesión iniciada.", via: "estado" };
  }
  /** «Probar»: el estado del propio programa (sin gastar cupo). Si el programa no lo tiene, la llamada mínima de siempre. La llamada mínima queda aparte: «Probar con un mensaje» (`probar`). */
  async probarEstado(id: EngineId): Promise<PruebaConexion> {
    this.invalidarDeteccion(id);
    const c = this.get(id); if (!c) throw new Error(`Conexión de IA "${id}" no existe.`);
    if (esNoTexto(c)) return this.probar(id);                      // imágenes, voz y ElevenLabs: su propia prueba de lectura, nunca la del modelo de texto
    const r = await this.estadoPorPrograma(c);
    if (!r) return this.probar(id);
    await this.patch(id, { prueba: r });
    return r;
  }
  /**
   * «Iniciar sesión» sin terminal: lanza el CLI oculto con el entorno de la conexión, saca la dirección de autorización (y el código de Codex), espera que la persona pulse «Abrir» y que el programa termine.
   * Devuelve la vista final (ok · error · cancelado); el avance sale por `onIngreso`. Un solo ingreso a la vez por conexión (el segundo se rechaza).
   * Si esta versión del programa no puede (sin `auth login` / sin `--device-auth`), termina en «error» y la interfaz ofrece la terminal.
   */
  async ingresar(id: string): Promise<IngresoVista> {
    const c = this.get(id); if (!c) throw new Error(`Conexión de IA "${id}" no existe.`);
    if (!this.admiteIngreso(c)) throw new Error(`«${c.name}» no inicia sesión desde Pradera: usa la terminal.`);
    if (this.ingresos.has(id)) throw new Error(`Ya hay un inicio de sesión en curso para «${c.name}»: termínalo o cancélalo.`);
    const marca = { cancelado: false };
    this.ingresos.set(id, marca);                              // se reserva ANTES de cualquier espera: dos clics seguidos no abren dos ingresos
    const emitir = (v: IngresoVista) => this._onIngreso.fire(v);
    const error = (motivo: string): IngresoVista => { const v: IngresoVista = { id, fase: "error", motivo }; emitir(v); this.onLog?.(`[inicio de sesión · ${c.name}] falló: ${motivo}`); return v; };
    try {
      const bin = this.bin(c);
      if (!bin) return error("Falta el ejecutable.");
      if (!BIN_OK.test(bin)) return error("El ejecutable tiene caracteres que no se pueden usar sin una terminal.");
      emitir({ id, fase: "preparando" });
      const cap = await this.capacidades(c);
      if (marca.cancelado) { const v: IngresoVista = { id, fase: "cancelado" }; emitir(v); return v; }
      if (cap.noEncontrado) return error(`No encontré el programa «${bin}»: ¿está instalado?`);
      if (c.cli === "claude" && !cap.ingreso) return error("Esta versión de Claude Code no tiene «claude auth login».");
      if (c.cli === "codex" && !cap.deviceAuth) return error("Esta versión de Codex no tiene el ingreso con código (--device-auth).");
      const eng = new IngresoCli({
        id, cli: c.cli as "claude" | "codex", bin, nombre: c.name, env: this.env(c), claudeai: cap.claudeai,
        emitir, log: l => this.onLog?.(l),
        abrirExterno: url => vscode.env.openExternal(vscode.Uri.parse(url, true)),
        copiar: t => vscode.env.clipboard.writeText(t),
        verificarFinal: async () => {
          const cur = this.get(id), r = cur ? await this.estadoPorPrograma(cur).catch(() => undefined) : undefined;
          if (r) await this.patch(id, { prueba: r });
          if (r?.estado === "sesion") return { ok: false, motivo: "El programa terminó, pero no quedó una sesión iniciada." };
          await this.cargarModelos(id).catch(() => { /* la lista se recarga con «Actualizar modelos» */ });
          return { ok: true };
        },
        ...this.opcionesIngreso,
      });
      this.ingresos.set(id, eng);
      if (marca.cancelado) eng.cancelar();
      return await eng.iniciar();
    } finally { this.ingresos.delete(id); }
  }
  private ingresoDe(id: string) { const e = this.ingresos.get(id); return e instanceof IngresoCli ? e : undefined; }
  /** «Abrir»: abre en el navegador la dirección que el motor ya validó (https y de un sitio permitido). El webview solo pide abrirla; no la conoce. */
  abrirIngreso(id: string): Promise<boolean> { return this.ingresoDe(id)?.abrir() ?? Promise.resolve(false); }
  copiarIngreso(id: string, que: "enlace" | "codigo"): Promise<boolean> { return this.ingresoDe(id)?.copiar(que) ?? Promise.resolve(false); }
  /** El código que la persona pegó: va al programa por su entrada estándar y se olvida. */
  codigoIngreso(id: string, codigo: string): boolean { return this.ingresoDe(id)?.enviarCodigo(codigo) ?? false; }
  cancelarIngreso(id: string) { const e = this.ingresos.get(id); if (e instanceof IngresoCli) e.cancelar(); else if (e) e.cancelado = true; }
  cancelarTodos() { for (const id of [...this.ingresos.keys()]) this.cancelarIngreso(id); }
  /** Lo que se está haciendo ahora (para repintar un panel que se abrió a medias). */
  ingresosActivos(): IngresoVista[] { return [...this.ingresos.values()].flatMap(e => (e instanceof IngresoCli && e.activo ? [e.vista] : [])); }

  /** La sesión venció: un aviso con el botón «Iniciar sesión» (una vez por minuto por conexión, para no saturar). */
  private avisarSesion(c: Connection) {
    const now = Date.now(); if (now - (this.avisoSesion.get(c.id) ?? 0) < 60_000) return; this.avisoSesion.set(c.id, now);
    try {
      void Promise.resolve(vscode.window.showWarningMessage(`La conexión «${c.name}» necesita iniciar sesión.`, "Iniciar sesión"))
        .then(a => { if (a === "Iniciar sesión") { try { this.login(c.id); } catch (e) { void vscode.window.showErrorMessage((e as Error).message); } } }, () => {});
    } catch { /* sin IDE (pruebas) */ }
  }

  /** Ejecuta un prompt en la conexión pedida y devuelve el texto de respuesta. */
  async run(id: EngineId, prompt: string, opts: LlmOpts = {}): Promise<string> { return (await this.runDetailed(id, prompt, opts)).text; }

  /** Igual que `run`, pero con la medición: conexión, modelo, tokens (entrada, salida, caché), costo y milisegundos. */
  async runDetailed(id: EngineId, prompt: string, opts: LlmOpts = {}): Promise<LlmResult> {
    const c = this.get(id);
    if (!c) throw new Error(`Conexión de IA "${id}" no existe. Créala en Tools y MCP → Conexiones.`);
    if (opts.model && !MODEL_OK.test(opts.model)) throw new Error(`El modelo «${opts.model.slice(0, 40)}» no es válido (letras, números y . : / @ + - _).`);
    if (c.type === "cloud" && c.kind && c.kind !== "text") throw new ConnError(`«${c.name}» es una conexión de ${c.kind === "image" ? "imágenes" : c.kind === "imagelocal" ? "imagen local (stable-diffusion.cpp)" : c.kind === "elevenlabs" ? "ElevenLabs (voz y sonido)" : "voz"}, no de texto: no responde mensajes.`, "error", c.id);
    const t0 = Date.now();
    try {
      const r = c.type === "cloud" ? await this.runCloud(c, prompt, opts) : await this.runCli(c, prompt, opts);
      const modelo = r.model ?? opts.model ?? c.model;
      const tarifas = vscode.workspace.getConfiguration("pradera").get<TarifaIA[]>("llm.tarifas", []);
      const estimado = r.costUsd === undefined && !r.modelos?.length && Array.isArray(tarifas) ? costoTarifado(tarifas, c.id, modelo, r.tokens, new Date(t0).toISOString()) : undefined;
      return { ...r, ...(modelo ? { model: modelo } : {}), ...(estimado !== undefined ? { costUsd: estimado, costoEstimado: true } : {}), connection: c.id, connectionName: c.name, ms: Date.now() - t0 };
    } catch (e) {
      if (e instanceof ConnError && e.kind === "sesion" && !opts.silencioso) this.avisarSesion(c);
      throw e;
    }
  }

  /** Clasifica un fallo del CLI para decirle a la persona qué hacer. */
  private falloCli(c: Connection, code: number | null, out: string, err: string): ConnError {
    let why = (err || out).trim();
    try { const j = JSON.parse(out); if (typeof j.result === "string" && j.result) why = j.result; } catch { /* no era JSON */ }
    if (!out.trim() && (code === 127 || code === 9009 || code === 1) && esProgramaFaltante(err)) return new ConnError(`${c.name}: no encontré el programa «${this.bin(c)}». Instálalo o indica su ruta en los ajustes (pradera.engines).`, "noEncontrado", c.id);
    if (esErrorDeSesion(why)) return new ConnError(`La conexión «${c.name}» no tiene la sesión iniciada o ya venció (${why.slice(0, 160)}). Usa «Iniciar sesión» en Tools y MCP → Conexiones de IA.`, "sesion", c.id);
    return new ConnError(`${c.name} no respondió (código ${code}): ${why.slice(0, 300)}`, "error", c.id);
  }

  private runCliClasico(c: Connection, prompt: string, opts: LlmOpts): Promise<Raw> {
    const bin = this.bin(c);
    if (!bin) return Promise.reject(new ConnError(`${c.name}: falta el ejecutable`, "noEncontrado", c.id));
    const full = opts.system ? `${opts.system}\n\n${prompt}` : prompt;
    // El prompt va SIEMPRE por stdin: sin límites de largo ni problemas de comillas en Windows.
    const model = opts.model || c.model || undefined;
    const spec: { args: string[]; parse?: (s: string) => Raw } =
      c.cli === "claude" ? { args: ["-p", "--output-format", "json", ...(model ? ["--model", model] : [])], parse: parseClaudeResult }
      : c.cli === "codex" ? { args: ["exec", "--skip-git-repo-check", ...(model ? ["-m", model] : []), "-"] }
      : c.cli === "kiro" ? { args: ["chat", "--no-interactive", ...(model ? ["--model", model] : [])] }
      : { args: c.args ?? [] };
    return new Promise((resolve, reject) => {
      const child = lanzarCli(bin, spec.args, { cwd: opts.cwd, env: this.env(c) });
      let out = "", err = "";
      const timer = setTimeout(() => { child.kill(); reject(new Error(`${c.name}: sin respuesta tras ${Math.round((opts.timeoutMs ?? 180_000) / 1000)} s`)); }, opts.timeoutMs ?? 180_000);
      const onAbort = () => { clearTimeout(timer); child.kill(); reject(new Error(`${c.name}: cancelado`)); };
      if (opts.signal) { if (opts.signal.aborted) onAbort(); else opts.signal.addEventListener("abort", onAbort, { once: true }); }
      child.stdout?.on("data", d => { out += d; opts.onLog?.(String(d)); });
      child.stderr?.on("data", d => { err += d; });
      child.on("error", e => { clearTimeout(timer); reject(new ConnError(`${c.name}: no se pudo ejecutar "${bin}" (${e.message})`, "noEncontrado", c.id)); });
      child.on("close", code => {
        clearTimeout(timer);
        // claude -p puede terminar en 0 con {"is_error":true,"result":"OAuth session expired…"}: también es un fallo
        let isErr = false;
        if (code === 0 && c.cli === "claude") { try { isErr = JSON.parse(out)?.is_error === true; } catch { /* texto plano */ } }
        if (code === 0 && !isErr) resolve(spec.parse ? spec.parse(out.trim()) : { text: out.trim() });
        else reject(this.falloCli(c, code, out, err));
      });
      child.stdin?.on("error", () => { /* el proceso cerró antes de leer */ });
      child.stdin?.end(full);
    });
  }

  // ---------------------------------------------------------------- 0.23.0: perfil de agente, arranque limpio, herramientas de Pradera y procesos vivos
  /** Servidor de herramientas de Pradera (src/mcpPradera.ts); la extensión lo asigna al activarse. Sin él, el agente usa los bloques de texto. */
  herramientas?: ProveedorHerramientas;
  /** Procesos vivos del CLI de Claude: uno por conversación o bot, más una reserva ya arrancada. */
  readonly vivos: GestorVivos;
  private caps2 = new Map<string, Promise<CapsAyuda>>();
  private avisadas = new Set<string>();
  private ultimoContrato = new Map<string, string>();
  private storageRoot() { return path.resolve(this.ctx.globalStorageUri.fsPath); }   // absoluta: el CLI corre con cwd «neutro» y resolvería mal una ruta relativa
  private tmpDir() { return path.join(this.storageRoot(), "tmp"); }
  /** Carpeta de trabajo neutra (vacía y propia de Pradera): el CLI no ve el proyecto abierto ni su configuración. */
  private async neutro(): Promise<string> { const d = path.join(this.storageRoot(), "neutro"); await fs.mkdir(d, { recursive: true }); return d; }

  /** El modo de aislamiento efectivo de la conexión (lo elegido; por defecto «limpio», o «carpeta» si ya tenía cuenta propia). */
  aislamientoDe(c: Connection): Aislamiento { return modoDeConexion(c); }
  async fijarAislamiento(id: EngineId, modo: Aislamiento) {
    const c = this.get(id); if (!c || !this.usaCarpeta(c)) throw new Error("Esta conexión no tiene modos de aislamiento.");
    if (!["limpio", "carpeta", "global"].includes(modo)) throw new Error("Modo de aislamiento no válido.");
    await this.patch(id, { aislamiento: modo }); await this.vivos.descartarReserva();
  }
  /** El perfil de agente que recibe una llamada de esta conexión para un uso: fábrica + conexión + bot. */
  perfilDe(c: Connection, uso: UsoPerfil, delBot?: PerfilEditable): PerfilAgente { return perfilEfectivo(uso, c.perfiles?.[uso], delBot); }
  async fijarPerfil(id: EngineId, uso: UsoPerfil, p: PerfilEditable | undefined) {
    const c = this.get(id); if (!c) throw new Error(`Conexión de IA "${id}" no existe.`);
    const perfiles = { ...(c.perfiles ?? {}) }; if (p) perfiles[uso] = p; else delete perfiles[uso];
    await this.patch(id, { perfiles }); await this.vivos.descartarReserva();
  }

  /** Las opciones que el programa instalado tiene, leídas de su `--help` UNA vez (en Windows tarda ~10 s) y guardadas por programa y versión de archivo. */
  async capsAyuda(c: Connection): Promise<CapsAyuda> {
    if (c.cli !== "claude" && c.cli !== "codex") return { cli: "otro" };
    const bin = this.bin(c), key = `${c.cli}|${bin}`, hit = this.caps2.get(key);
    if (hit) return hit;
    const p = (async (): Promise<CapsAyuda> => {
      const huella = await huellaBin(bin), memo = this.ctx.globalState.get<Record<string, CapsAyuda>>("capsAyuda", {}), k2 = huella ? `${key}|${huella}` : "";
      if (k2 && memo[k2]) return memo[k2];
      const r = await correr(bin, c.cli === "claude" ? ["--help"] : ["exec", "--help"], this.env(c), 60_000);
      const texto = r.out + "\n" + r.err;
      if (r.code === null || (r.code !== 0 && esProgramaFaltante(r.err)) || !texto.trim()) { this.caps2.delete(key); return { cli: "otro" }; }
      const caps = capsDeAyuda(c.cli as "claude" | "codex", texto);
      if (k2) await Promise.resolve(this.ctx.globalState.update("capsAyuda", { ...memo, [k2]: caps })).then(() => undefined, () => undefined);
      return caps;
    })();
    this.caps2.set(key, p);
    return p;
  }
  /** ¿Esta llamada puede usar las herramientas de Pradera? (Claude con MCP, servidor de herramientas activo y un perfil que las tenga.) Si no, el agente sigue con los bloques de texto. */
  async puedeUsarHerramientas(id: EngineId, uso: UsoPerfil = "chat", delBot?: PerfilEditable): Promise<boolean> {
    const c = this.get(id); if (!c || c.type !== "cli" || c.cli !== "claude" || !this.herramientas) return false;
    if (!this.perfilDe(c, uso, delBot).herramientasPradera.length) return false;
    const cap = await this.capsAyuda(c);
    return cap.cli === "claude" && cap.c.mcpConfig && cap.c.allowedTools;
  }
  /** ¿Esta conexión usa procesos vivos? (solo Claude con entrada en flujo y `--session-id`; Codex no tiene un modo persistente documentado.) */
  async admiteVivo(id: EngineId): Promise<boolean> {
    const c = this.get(id); if (!c || c.type !== "cli" || c.cli !== "claude") return false;
    const cap = await this.capsAyuda(c); return cap.cli === "claude" && cap.c.inputStream && cap.c.sessionId;
  }
  procesosVivos(medir = false): Promise<VistaVivo[]> { return this.vivos.estado(medir); }
  /** Lo que la interfaz muestra de una conexión Claude/Codex: modo de aislamiento, procesos vivos y los perfiles por uso (con lo que viene de fábrica y lo que la persona cambió). */
  async agenteVista(c: Connection): Promise<AgenteVista | undefined> {
    if (c.type !== "cli" || (c.cli !== "claude" && c.cli !== "codex")) return undefined;
    const mios = (await this.vivos.estado()).filter(x => x.conexion === c.id), mem = mios.reduce((a, x) => a + (x.memoriaBytes ?? 0), 0);
    return {
      modo: modoDeConexion(c),
      vivos: { n: mios.filter(x => !x.esReserva).length, reserva: mios.some(x => x.esReserva), pids: mios.flatMap(x => (x.pid ? [x.pid] : [])), ...(mem ? { memoriaMb: Math.round(mem / 1048576) } : {}), ...(mios.length ? { edadMin: Math.round(Math.max(...mios.map(x => x.edadMs)) / 60_000) } : {}) },
      usos: USOS.map(uso => { const p = this.perfilDe(c, uso), e = c.perfiles?.[uso]; return { uso, nombre: NOMBRE_USO[uso], system: p.system ?? "", herramientas: p.herramientasPradera, posibles: uso === "juez" || uso === "tarjeta" ? [] : [...HERRAMIENTAS_PRADERA], mcp: p.mcp, permitidas: p.permitidas, prohibidas: p.prohibidas, ...(p.modelo ? { modelo: p.modelo } : {}), subagentes: p.subagentes, editado: !!e && Object.keys(e).length > 0 }; }),
    };
  }
  cerrarProcesos(): Promise<number> { return this.vivos.cerrarTodo(); }
  /** Al activar la extensión: mata los procesos que una sesión anterior dejó vivos (solo los nuestros) y pone en marcha el reloj de inactividad. */
  async activarVivos(): Promise<number[]> { const m = await this.vivos.limpiarHuerfanos(); this.vivos.iniciarReloj(); return m; }

  private avisar(opts: LlmOpts, avisos: string[], c: Connection) {
    for (const a of avisos) {                                    // cada aviso se dice UNA vez por conexión y sesión del IDE (no en cada mensaje)
      const k = `${c.id}|${a}`; if (this.avisadas.has(k)) continue;
      this.avisadas.add(k); opts.onAviso?.(a); this.onRegistro?.(`[${c.name}] ${a}`);
    }
  }

  /** Arma todo lo que un proceso necesita (argumentos, entorno, carpeta, archivos temporales). Una sola ruta para el proceso por llamada y para el vivo. */
  private async preparar(c: Connection, opts: LlmOpts, o: { sistema?: string; flujo?: boolean; sessionId?: string; reanudar?: string; marca?: string }): Promise<{ bin: string; args: string[]; env: NodeJS.ProcessEnv; cwd?: string; modo: Aislamiento; avisos: string[]; sistemaEnPrompt: boolean; sistemaTexto?: string; herramientas: boolean; perfil: PerfilAgente; limpiar: () => Promise<void> }> {
    const bin = this.bin(c), uso = opts.uso ?? "tarjeta", p: PerfilAgente = { ...this.perfilDe(c, uso, opts.perfil) };
    const caps = await this.capsAyuda(c);
    const conHerr = !!opts.herramientas && !!this.herramientas && c.cli === "claude" && p.herramientasPradera.length > 0 && (caps.cli !== "claude" || (caps.c.mcpConfig && caps.c.allowedTools));
    if (!conHerr) p.herramientasPradera = [];
    p.mcp = opts.mcpExternos ? p.mcp.filter(n => opts.mcpExternos![n]) : [];
    if (c.cli === "codex") { p.herramientasPradera = []; p.mcp = []; }
    if (opts.lecturaEditorial && caps.cli === "claude" && (!caps.c.strictMcp || !caps.c.tools || !caps.c.settingSources)) throw new Error("Actualiza Claude Code para aislar la lectura editorial.");
    const r = argsCli(c, p, opts.lecturaEditorial ? "limpio" : modoDeConexion(c), { caps, modelo: opts.model, archivoMcp: necesitaMcp(p) ? RUTA_MCP : undefined, archivoSistema: c.cli === "claude" && (o.sistema ?? p.system) ? RUTA_SIS : undefined, archivoAgentes: c.cli === "claude" && p.subagentes && opts.subagentes && Object.keys(opts.subagentes).length ? RUTA_AGE : undefined, flujo: o.flujo, sessionId: o.sessionId, reanudar: o.reanudar, nombreSesion: o.marca });
    const limpiezas: Array<() => Promise<void>> = [];
    let args = r.args, envExtra: Record<string, string> = {};
    const reemplazar = (marca: string, v: string) => { args = args.map(a => (a === marca ? v : a)); };
    if (args.includes(RUTA_MCP)) {
      const sesion = this.herramientas && conHerr ? this.herramientas.abrirSesion({ uso, botId: opts.herramientas?.botId, conv: opts.herramientas?.conv, permitidas: p.herramientasPradera, servidores: opts.herramientas?.servidores ?? p.mcp, quien: opts.herramientas?.quien }) : undefined;
      if (sesion) limpiezas.push(async () => sesion.cerrar());
      const cfg = await escribirConfigMcp(this.tmpDir(), { praderaUrl: sesion ? this.herramientas!.url : undefined, token: sesion?.token, externos: Object.fromEntries(p.mcp.map(n => [n, opts.mcpExternos![n]])) });
      reemplazar(RUTA_MCP, cfg.archivo); envExtra = { ...envExtra, ...cfg.env }; limpiezas.push(cfg.borrar);
    }
    if (args.includes(RUTA_AGE)) { const t = await escribirTemporal(this.tmpDir(), "agentes", ".json", JSON.stringify(opts.subagentes)); reemplazar(RUTA_AGE, t.archivo); limpiezas.push(t.borrar); }
    if (args.includes(RUTA_SIS)) {
      const t = await escribirTemporal(this.tmpDir(), "sistema", ".txt", [p.system, o.sistema ?? ""].filter(Boolean).join("\n\n"));
      reemplazar(RUTA_SIS, t.archivo); limpiezas.push(t.borrar);
    }
    const sistemaTexto = r.sistemaEnPrompt ? [p.system, o.sistema].filter(Boolean).join("\n\n") || undefined : undefined;
    const env = { ...this.env(c), ...(r.modo === "limpio" && c.cli === "claude" ? ENV_LIMPIO : {}), ...envExtra };
    const cwd = r.modo === "limpio" && !(opts.cwdPedido && opts.cwd) ? await this.neutro() : opts.cwd;
    return { bin, args, env, cwd, modo: r.modo, avisos: r.avisos, sistemaEnPrompt: r.sistemaEnPrompt, sistemaTexto, herramientas: conHerr, perfil: p, limpiar: async () => { for (const l of limpiezas) await l().catch(() => undefined); } };
  }

  private async runCli(c: Connection, prompt: string, opts: LlmOpts): Promise<Raw> {
    const bin = this.bin(c);
    if (!bin) throw new ConnError(`${c.name}: falta el ejecutable`, "noEncontrado", c.id);
    if (c.cli !== "claude" && c.cli !== "codex") return this.runCliClasico(c, prompt, opts);
    if (opts.vivo && c.cli === "claude" && (await this.admiteVivo(c.id))) {
      try { return await this.runVivo(c, prompt, opts); }
      catch (e) { if (!(e instanceof ErrorTurno) || (e.causa !== "sincupo" && e.causa !== "arranque")) throw e; this.onRegistro?.(`[${c.name}] proceso vivo no disponible (${e.message}): uso un proceso por llamada.`); }
    }
    const pr = await this.preparar(c, opts, { sistema: opts.system });
    this.avisar(opts, pr.avisos, c);
    const full = pr.sistemaEnPrompt && pr.sistemaTexto ? `${pr.sistemaTexto}\n\n${prompt}` : prompt;       // el prompt va SIEMPRE por stdin: sin límites de largo ni problemas de comillas en Windows
    try {
      const raw = await new Promise<string>((resolve, reject) => {
        const imgs = imagenesDe(opts.imagenAdjunta);
        const args = c.cli === "codex" && imgs.length ? [...pr.args.slice(0, -1), ...imgs.flatMap(f => ["--image", f]), "-"] : pr.args;
        const child = lanzarCli(pr.bin, args, { cwd: pr.cwd, env: pr.env });
        const jsonCodex = c.cli === "codex" && args.includes("--json");
        let out = "", err = "", lineaPendiente = "";
        if (jsonCodex) child.stdout!.setEncoding("utf8");
        const timer = setTimeout(() => { child.kill(); reject(new Error(`${c.name}: sin respuesta tras ${Math.round((opts.timeoutMs ?? 180_000) / 1000)} s`)); }, opts.timeoutMs ?? 180_000);
        const onAbort = () => { clearTimeout(timer); child.kill(); reject(new Error(`${c.name}: cancelado`)); };
        if (opts.signal) { if (opts.signal.aborted) onAbort(); else opts.signal.addEventListener("abort", onAbort, { once: true }); }
        child.stdout!.on("data", d => {
          out += d;
          if (!jsonCodex) { opts.onLog?.(String(d)); return; }
          if (!opts.onHerramienta) return;
          const lineas = (lineaPendiente + d).split(String.fromCharCode(10));
          lineaPendiente = lineas.pop() ?? "";
          for (const linea of lineas) {
            try {
              const evento = JSON.parse(linea);
              const h = evento?.type === "item.started" ? herramientaCodex(evento.item) : undefined;
              if (h) opts.onHerramienta(h);
            } catch { /* Una línea incompleta o un diagnóstico no es una herramienta. */ }
          }
        });
        child.stderr!.on("data", d => { err += d; });
        child.on("error", e => { clearTimeout(timer); reject(new ConnError(`${c.name}: no se pudo ejecutar "${pr.bin}" (${e.message})`, "noEncontrado", c.id)); });
        child.on("close", code => {
          clearTimeout(timer);
          // claude -p puede terminar en 0 con {"is_error":true,"result":"OAuth session expired…"}: también es un fallo
          let isErr = false;
          if (code === 0 && c.cli === "claude") { try { isErr = JSON.parse(out)?.is_error === true; } catch { /* texto plano */ } }
          if (code === 0 && !isErr) resolve(out.trim()); else reject(this.falloCli(c, code, out, err));
        });
        child.stdin!.on("error", () => { /* el proceso cerró antes de leer */ });
        child.stdin!.end(full);
      });
      const base: Raw = c.cli === "claude" ? parseClaudeResult(raw) : pr.args.includes("--json") ? parsearCodex(raw) : { text: raw };
      if (c.cli === "codex" && pr.args.includes("--json") && base.text) opts.onLog?.(base.text);
      return { ...base, ...(pr.herramientas ? { herramientas: true } : {}), modo: pr.modo, proceso: "por llamada", ...(pr.avisos.length ? { avisos: pr.avisos } : {}) };
    } finally { await pr.limpiar(); }
  }

  /** Un turno en el proceso vivo de la conversación (src/runner/cliVivo.ts). */
  private async runVivo(c: Connection, prompt: string, opts: LlmOpts): Promise<Raw> {
    const v = opts.vivo!, clave = `${c.id}|${v.clave}`;
    const cfg = vscodeCfg(); this.vivos.opciones = { maxVivos: cfg.maxVivos, reserva: cfg.reserva, inactividadMs: cfg.inactividadMin * 60_000 };
    const uso = opts.uso ?? "chat", perfilTxt = JSON.stringify([c.id, this.perfilDe(c, uso, opts.perfil), opts.model ?? "", modoDeConexion(c), !!opts.herramientas, Object.keys(opts.mcpExternos ?? {}), uso === "chat" ? "" : opts.herramientas?.botId ?? ""]);
    const claveReserva = createHash("sha1").update(perfilTxt).digest("hex").slice(0, 16);
    const esp: EspecVivo = {
      claveReserva, conexion: c.id, historial: v.historial, reserva: uso === "chat",
      armar: async (sessionId, reanudar, marca) => {
        const pr = await this.preparar(c, opts, { sistema: undefined, flujo: true, sessionId, reanudar, marca });
        return { bin: pr.bin, args: pr.args, env: pr.env, cwd: pr.cwd, sessionId, limpiar: pr.limpiar, info: { modo: pr.modo, avisos: pr.avisos, herramientas: pr.herramientas } };
      },
    };
    if (v.reciclarCada && v.reciclarCada > 0) { const x = (await this.vivos.estado()).find(z => z.clave === clave); if (x && x.turnos >= v.reciclarCada) await this.vivos.cerrar(clave); }
    const sistema = opts.system ?? "", hash = createHash("sha1").update(sistema).digest("hex");
    const texto = (nuevo: boolean) => {
      const cambio = this.ultimoContrato.get(clave) !== hash;
      const msg0 = nuevo || v.mensaje === undefined ? prompt : v.mensaje, msg = v.independiente ? `[Encargo independiente: no uses nada de lo conversado antes; trata solo lo que sigue.]
${msg0}` : msg0;
      this.ultimoContrato.set(clave, hash);
      return nuevo || cambio ? `${sistema ? `[Pradera · contrato vigente para esta conversación; reemplaza al anterior]\n${sistema}\n[fin del contrato]\n\n` : ""}${msg}` : msg;
    };
    opts.onProceso?.(this.vivos.tiene(clave) ? "vivo" : "arrancando");
    let res;
    try { res = await this.vivos.turno(clave, esp, texto, { signal: opts.signal, timeoutMs: opts.timeoutMs ?? 180_000 }); }
    catch (e) {
      if (e instanceof ErrorTurno) {
        if (e.causa === "cancelado") throw new Error(`${c.name}: cancelado`);
        if (e.causa === "timeout") throw new Error(`${c.name}: ${e.message}`);
        if (e.causa === "resultado") throw this.falloCli(c, 0, JSON.stringify(e.evento ?? {}), "");
        if (e.causa === "muerte") throw new ConnError(`${c.name} no respondió: ${e.message}`, "error", c.id);
      }
      throw e;
    }
    if (res.origen === "reserva" || res.origen === "vivo") opts.onProceso?.("vivo");
    const inf = (res.info ?? {}) as { modo?: Aislamiento; avisos?: string[]; herramientas?: boolean };
    const avisos = [...(inf.avisos ?? []), ...res.avisos]; this.avisar(opts, avisos, c);
    const base = parseClaudeResult(JSON.stringify(res.evento));
    return { ...base, ...(inf.herramientas ? { herramientas: true } : {}), modo: inf.modo, proceso: `vivo:${res.origen}`, ...(avisos.length ? { avisos } : {}) };
  }

  private async runCloud(c: Connection, prompt: string, opts: LlmOpts): Promise<Raw> {
    if (imagenesDe(opts.imagenAdjunta).length && !aceptaImagen(c)) throw new ConnError(`«${c.name}» no recibe imágenes: elige una conexión con visión.`, "error", c.id);
    const key = await this.ctx.secrets.get(this.secretKey(c.id));
    comprobarDestino(tipoDeLlave(c), c.baseUrl || (c.provider === "anthropic" ? "https://api.anthropic.com" : "https://api.openai.com/v1"));
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 180_000);
    if (opts.signal) { if (opts.signal.aborted) ctl.abort(); else opts.signal.addEventListener("abort", () => ctl.abort(), { once: true }); }
    try {
      if (c.provider === "anthropic") {
        if (!key) throw new ConnError(`${c.name}: falta la API key (Tools y MCP → Conexiones → Clave)`, "sesion", c.id);
        const res = await fetch(`${(c.baseUrl || "https://api.anthropic.com").replace(/\/$/, "")}/v1/messages`, {
          method: "POST", signal: ctl.signal,
          headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
          body: JSON.stringify({ model: opts.model || c.model || "claude-sonnet-5-5", max_tokens: 8000, ...(opts.system ? { system: opts.system } : {}), messages: [{ role: "user", content: await contenidoConImagenes(prompt, opts.imagenAdjunta, "anthropic") }] }),
        });
        const j = await res.json() as { content?: Array<{ type: string; text?: string }>; error?: { message?: string }; usage?: unknown; model?: string };
        if (!res.ok) throw httpError(c, res.status, j.error?.message, key);
        const tokens = usageFromAnthropic(j.usage);
        return { text: (j.content ?? []).filter(b => b.type === "text").map(b => b.text ?? "").join("").trim(), model: j.model || opts.model || c.model, ...(tokens ? { tokens } : {}) };
      }
      const base = (c.baseUrl || "https://api.openai.com/v1").replace(/\/$/, "");
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST", signal: ctl.signal,
        headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({ model: opts.model || c.model || "gpt-4o-mini", messages: [...(opts.system ? [{ role: "system", content: opts.system }] : []), { role: "user", content: await contenidoConImagenes(prompt, opts.imagenAdjunta, "openai") }] }),
      });
      const j = await res.json() as { choices?: Array<{ message?: { content?: string } }>; error?: { message?: string }; usage?: { cost?: unknown }; model?: string } & Record<string, unknown>;
      if (!res.ok) throw httpError(c, res.status, j.error?.message, key);
      const tokens = usageFromOpenAI(j.usage, j), cost = nn(j.usage?.cost);
      return { text: (j.choices?.[0]?.message?.content ?? "").trim(), model: j.model || opts.model || c.model, ...(tokens ? { tokens } : {}), ...(cost !== undefined ? { costUsd: cost } : {}) };
    } catch (e) {
      if ((e as Error).name === "AbortError") throw new Error(`${c.name}: sin respuesta (timeout)`);
      throw e;
    } finally { clearTimeout(timer); }
  }

  /**
   * Genera una imagen con una conexión de tipo "image" (API de imágenes compatible con OpenAI: POST {base}/images/generations).
   * Devuelve los bytes de la imagen (PNG salvo que el proveedor diga otra cosa).
   */
  usoMedio(c: Pick<Connection, "id" | "name">, model: string, unidad: TarifaMedio["unidad"], unidades: number, inicio: number, cobro?: number, referencia?: number) {
    const tarifas = vscode.workspace.getConfiguration("pradera").get<TarifaMedio[]>("llm.tarifasMedios", []);
    const estimado = cobro === undefined ? costoMedio(Array.isArray(tarifas) ? tarifas : [], c.id, model, unidad, unidades) ?? referencia : undefined;
    return { connection: c.id, connectionName: c.name, model, ms: Date.now() - inicio,
      costUsd: cobro ?? estimado, costoEstimado: estimado !== undefined };
  }

  async image(id: EngineId | undefined, prompt: string, size?: string, anotar?: (uso: ReturnType<Connections["usoMedio"]>) => void): Promise<Buffer> {
    const c = id ? this.get(id) : this.all.find(x => x.kind === "image");
    if (!c) throw new Error("No hay una conexión de imágenes. Créala en Tools y MCP → Conexiones de IA → Agregar conexión → Imágenes.");
    if (c.kind !== "image") throw new Error(`"${c.name}" no es una conexión de imágenes`);
    const key = await this.ctx.secrets.get(this.secretKey(c.id));
    const base = (c.baseUrl || "https://api.openai.com/v1").replace(/\/$/, "");
    comprobarDestino(tipoDeLlave(c), base);
    const openai = base === "https://api.openai.com/v1";
    const inicio = Date.now(), model = c.model || (openai ? "gpt-image-2.5-sunburst" : "gpt-image-1");
    const res = await fetch(`${base}/images/generations`, {
      method: "POST", headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ model, prompt: prompt.slice(0, 4000), n: 1, ...(size ? { size } : {}) }),
    });
    const j = await res.json().catch(() => ({})) as { model?: string; data?: Array<{ b64_json?: string; url?: string }>; usage?: NonNullable<Parameters<typeof costoImagenOpenAI>[1]> & { cost?: unknown }; error?: { message?: string } };
    if (!res.ok) throw new Error(tapar(`${c.name}: HTTP ${res.status} ${j.error?.message ?? ""}`, key));
    const d = j.data?.[0];
    const generado = j.model || model;
    if (d?.b64_json || d?.url) anotar?.(this.usoMedio(c, generado, "imagen", 1, inicio, nn(j.usage?.cost), openai ? costoImagenOpenAI(generado, j.usage) : undefined));
    if (d?.b64_json) return Buffer.from(d.b64_json, "base64");
    if (d?.url) { const img = await fetch(d.url); if (!img.ok) throw new Error(`${c.name}: no se pudo bajar la imagen (${img.status})`); return Buffer.from(await img.arrayBuffer()); }
    throw new Error(`${c.name}: la respuesta no trae imagen`);
  }

  /**
   * Narra un texto con una conexión de tipo "voice" (API de voz compatible con OpenAI: POST {base}/audio/speech con model, voice, input y response_format).
   * Devuelve los bytes del audio y su extensión. El formato por defecto es mp3 (el que entienden todos los proveedores compatibles).
   */
  async speech(id: EngineId | undefined, text: string, o: { voice?: string; format?: string; model?: string; interpretacion?: InterpretacionEleven; anotar?: (uso: ReturnType<Connections["usoMedio"]>) => void } = {}): Promise<{ bytes: Buffer; ext: string; voice: string; name: string }> {
    const c = id ? this.get(id) : this.all.find(x => x.kind === "voice");
    if (!c) throw new Error(id ? `La conexión de voz "${id}" no existe. Créala en Tools y MCP → Conexiones de IA.` : "No hay una conexión de voz. Créala en Tools y MCP → Conexiones de IA → Agregar conexión → «Cloud · Voz».");
    if (c.kind === "elevenlabs") {
      const { cfg } = await this.eleven(c.id);
      const voiceId = resolverIdVoz(c, o.voice);
      const inicio = Date.now(), model = (o.model || c.model || "").trim() || ELEVEN_MODELO;
      const r = await elevenVoz(cfg, { voiceId, text, model, interpretacion: o.interpretacion }).catch(e => { throw new Error(limpiar((e as Error).message, cfg.key)); });
      o.anotar?.(this.usoMedio(c, model, "carácter", Array.from(text).length, inicio));
      return { bytes: r.bytes, ext: r.ext, voice: voiceId, name: c.name };
    }
    if (c.kind !== "voice") throw new Error(`"${c.name}" no es una conexión de voz`);
    const key = await this.ctx.secrets.get(this.secretKey(c.id));
    const base = (c.baseUrl || "https://api.openai.com/v1").replace(/\/$/, "");
    comprobarDestino(tipoDeLlave(c), base);
    const format = ["mp3", "wav", "opus", "aac", "flac"].includes(String(o.format)) ? String(o.format) : "mp3", voice = (o.voice || c.voice || "alloy").trim();
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 120_000);
    const inicio = Date.now(), model = c.model || "gpt-4o-mini-tts", input = text.slice(0, 4096);
    try {
      const res = await fetch(`${base}/audio/speech`, {
        method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({ model, voice, input, response_format: format }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({})) as { error?: { message?: string } };
        throw new Error(tapar(`${c.name}: HTTP ${res.status} ${j.error?.message ?? ""}`.trim(), key));
      }
      const bytes = Buffer.from(await res.arrayBuffer());
      if (!bytes.length) throw new Error(`${c.name}: la respuesta no trae audio`);
      o.anotar?.(this.usoMedio(c, model, "carácter", Array.from(input).length, inicio));
      return { bytes, ext: format === "opus" ? ".ogg" : "." + format, voice, name: c.name };
    } catch (e) {
      if ((e as Error).name === "AbortError") throw new Error(`${c.name}: sin respuesta (timeout)`);
      throw e;
    } finally { clearTimeout(timer); }
  }

  /** La conexión ElevenLabs pedida (o la primera) con su llave leída de SecretStorage. La llave no sale de este objeto hacia nada que no sea el encabezado `xi-api-key`. */
  async eleven(id?: EngineId): Promise<{ c: Connection; cfg: ElevenCfg }> {
    const c = id ? this.get(id) : this.all.find(x => x.kind === "elevenlabs");
    if (!c) throw new Error(id ? `La conexión de ElevenLabs "${id}" no existe. Créala en Tools y MCP → Conexiones de IA → Agregar conexión → «ElevenLabs».` : "No hay una conexión de ElevenLabs. Créala en Tools y MCP → Conexiones de IA → Agregar conexión → «ElevenLabs».");
    if (c.kind !== "elevenlabs") throw new Error(`"${c.name}" no es una conexión de ElevenLabs`);
    const key = await this.ctx.secrets.get(this.secretKey(c.id));
    if (!key) throw new Error(`${c.name}: falta la llave de ElevenLabs (Tools y MCP → Conexiones → «Clave»).`);
    return { c, cfg: { key, base: c.baseUrl || ELEVEN_BASE } };
  }
  async elevenSfx(id: EngineId | undefined, text: string, seconds?: number, extra: { model?: string; prompt_influence?: number; loop?: boolean } = {}): Promise<Buffer> { const { cfg } = await this.eleven(id); return (await elevenSfx(cfg, { text, seconds, ...extra })).bytes; }
  async componerPorEscenas(id: EngineId | undefined, plan: Parameters<typeof elevenPartitura>[1]): Promise<Buffer> {
    const { cfg } = await this.eleven(id);
    return elevenPartitura(cfg, plan);
  }
  async elevenMusic(id: EngineId | undefined, prompt: string, seconds: number, instrumental = true, model?: string): Promise<Buffer> { const { cfg } = await this.eleven(id); return (await elevenMusica(cfg, { prompt, seconds, instrumental, model })).bytes; }
  async elevenTranscribe(id: EngineId | undefined, bytes: Buffer, nombre: string, o: { language?: string; model?: string; eventos?: boolean } = {}): Promise<Transcripcion> { const { cfg, c } = await this.eleven(id); return elevenTranscribir(cfg, { bytes, nombre, language: o.language, model: o.model, eventos: o.eventos }); }

  /**
   * Vectores ("embeddings") de una lista de textos, para la búsqueda por significado de la base de conocimiento.
   * Usa una conexión cloud compatible con OpenAI (POST {base}/embeddings): la pedida, o la primera que sirva (las locales primero).
   * `model` por defecto: "nomic-embed-text" en un servidor local (Ollama) y "text-embedding-3-small" en la nube.
   */
  async embed(id: EngineId | undefined, texts: string[], model?: string): Promise<number[][]> {
    const local = (c: Connection) => /localhost|127\.0\.0\.1|\[::1\]/.test(c.baseUrl ?? "");
    const usable = (c: Connection) => c.type === "cloud" && c.provider === "openai" && c.kind !== "image" && c.kind !== "voice" && c.kind !== "elevenlabs" && c.kind !== "imagelocal";
    const c = id ? this.get(id) : this.all.filter(usable).sort((a, b) => Number(local(b)) - Number(local(a)))[0];
    if (id && !c) throw new Error(`La conexión de IA "${id}" no existe. ${EMBED_HELP}`);
    if (!c) throw new Error(`La búsqueda por significado necesita una conexión de IA que entregue embeddings y no hay ninguna. ${EMBED_HELP}`);
    if (!usable(c)) throw new Error(`"${c.name}" no sirve para la búsqueda por significado (tiene que ser una conexión de tipo «API compatible con OpenAI» u «Ollama»). ${EMBED_HELP}`);
    const key = await this.ctx.secrets.get(this.secretKey(c.id));
    const base = (c.baseUrl || "https://api.openai.com/v1").replace(/\/$/, ""), m = model || (local(c) ? "nomic-embed-text" : "text-embedding-3-small");
    comprobarDestino(tipoDeLlave(c), base);
    let res: Response;
    try { res = await fetch(`${base}/embeddings`, { method: "POST", headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify({ model: m, input: texts }) }); }
    catch (e) { throw new Error(`${c.name}: no pude conectar con ${base} (${(e as Error).message}).${local(c) ? " ¿Está abierto Ollama?" : ""}`); }
    const j = await res.json().catch(() => ({})) as { data?: Array<{ index?: number; embedding?: number[] }>; error?: { message?: string } | string };
    if (!res.ok) throw new Error(tapar(`${c.name}: el servicio de embeddings respondió HTTP ${res.status} ${typeof j.error === "string" ? j.error : j.error?.message ?? ""}`.trim(), key) + (local(c) ? ` — si falta el modelo, bájalo con: ollama pull ${m}` : ""));
    const data = [...(j.data ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).map(d => d.embedding ?? []);
    if (data.length !== texts.length || data.some(v => !v.length)) throw new Error(`${c.name}: la respuesta no trae un vector por cada texto (modelo "${m}")`);
    return data;
  }

  // ---------------------------------------------------------------- probar la conexión
  /**
   * «Probar»: una llamada mínima («responde solo: ok») y el estado queda guardado con su fecha.
   * conectada · sesión vencida o sin iniciar (o clave rechazada) · programa no encontrado · error (mensaje corto).
   */
  async probar(id: EngineId, opts: { model?: string; guardar?: boolean } = {}): Promise<PruebaConexion> {
    this.invalidarDeteccion(id);
    const c = this.get(id); if (!c) throw new Error(`Conexión de IA "${id}" no existe.`);
    let r: PruebaConexion;
    if (esNoTexto(c)) r = await this.probarNoTexto(c);              // 0.23.3: la prueba depende del TIPO de la conexión
    else try {
      await this.runDetailed(id, "Responde solo: ok", { timeoutMs: 90_000, silencioso: true, model: opts.model });
      r = { estado: "conectada", at: new Date().toISOString(), via: "mensaje" };
    } catch (e) {
      const kind = e instanceof ConnError ? e.kind : "error", m = cortoMsg(e);
      r = { estado: kind, at: new Date().toISOString(), mensaje: m, via: "mensaje", ...(c.type === "cloud" ? { clase: claseDeMensaje(kind, m) } : {}) };
    }
    if (opts.guardar !== false) await this.patch(id, { prueba: r });
    return r;
  }

  /**
   * «Probar» de una conexión que NO es de texto (0.23.3). Una llamada de SOLO LECTURA y sin costo a la API del propio proveedor:
   *  - ElevenLabs → GET /v1/models con `xi-api-key` (src/runner/eleven.ts → `elevenProbar`);
   *  - imágenes y voz (compatibles con OpenAI) → GET {base}/models con `Authorization: Bearer`.
   * Antes pasaba por el camino de texto (`runDetailed`), que trataba a ElevenLabs como OpenAI y le mandaba su llave a api.openai.com.
   */
  async probarNoTexto(c: Connection): Promise<PruebaConexion> {
    const at = new Date().toISOString();
    if (c.kind === "imagelocal") {                                   // solo mira que los archivos existan: NO ejecuta el programa
      const falta = archivosImagenLocal(c).filter(a => a.rol !== "server" && !a.existe);   // sd-server es opcional: que falte no rompe la conexión
      return falta.length ? { estado: "error", at, via: "lectura", mensaje: `Falta o no existe: ${falta.map(a => `${a.etiqueta}${a.ruta ? ` («${a.ruta}»)` : " (sin configurar)"}`).join("; ")}.` } : { estado: "conectada", at, via: "lectura" };
    }
    const key = await this.ctx.secrets.get(this.secretKey(c.id)), tipo = tipoDeLlave(c);
    const falla = (mensaje: string, clase: ClaseFallo, estado: PruebaConexion["estado"] = "error"): PruebaConexion => ({ estado, at, mensaje: tapar(mensaje, key), via: "lectura", clase });
    if (!key && !/localhost|127\.0\.0\.1|\[::1\]/.test(c.baseUrl ?? "")) return falla(tipo === "elevenlabs" ? "Falta la llave de ElevenLabs: ponla con «Clave»." : `Falta la clave de «${c.name}»: ponla con «Clave».`, "llave", "sesion");
    try {
      if (tipo === "elevenlabs") {
        const r = await elevenProbar({ key: key ?? "", base: c.baseUrl || ELEVEN_BASE });
        if (r.ok) return { estado: "conectada", at, via: "lectura" };
        return falla(r.mensaje ?? "ElevenLabs no respondió.", r.clase === "llave" ? "llave" : r.clase === "permiso" ? "permiso" : r.clase === "cuota" ? "cuota" : r.clase === "limite" ? "limite" : r.clase === "red" ? "red" : "otro", r.clase === "llave" ? "sesion" : "error");
      }
      const base = (c.baseUrl || "https://api.openai.com/v1").replace(/\/$/, "");
      comprobarDestino(tipo, base);
      const g = await this.getJson(`${base}/models`, key ? { authorization: `Bearer ${key}` } : {}) as { ok: boolean; status: number; j: { error?: { message?: string; code?: string } | string } };
      if (g.ok) return { estado: "conectada", at, via: "lectura" };
      const msg = typeof g.j.error === "string" ? g.j.error : g.j.error?.message ?? "", code = typeof g.j.error === "object" ? g.j.error?.code ?? "" : "";
      if (g.status === 401) return falla(`La clave de «${c.name}» fue rechazada (HTTP 401): no existe, está mal copiada o fue desactivada. Cámbiala con «Clave».`, "llave", "sesion");
      if (g.status === 403) return falla(`La clave de «${c.name}» es válida pero no tiene permiso para leer ${base.replace(/^https?:\/\//, "")}/models (HTTP 403). ${tapar(msg, key).slice(0, 120)}`.trim(), "permiso");
      if (g.status === 429 || /quota/i.test(code + msg)) return falla(`Se agotó la cuota o el límite de uso de «${c.name}» (HTTP ${g.status}): la clave está bien.`, /quota/i.test(code + msg) ? "cuota" : "limite");
      return falla(`${c.name}: HTTP ${g.status} ${tapar(msg, key).slice(0, 120)}`.trim(), "otro");
    } catch (e) {
      const m = cortoMsg(e);
      return falla(/no pude conectar|fetch failed|timeout|sin respuesta/i.test(m) ? `Sin conexión con el servicio de «${c.name}»: ${m}` : m, /no pude conectar|fetch failed|timeout|sin respuesta/i.test(m) ? "red" : "otro");
    }
  }
  /**
   * ElevenLabs, SOLO si la persona lo pide: sintetiza una frase mínima con la voz de la conexión para oírla. Gasta unos 20 caracteres de su cupo (el aviso lo da la interfaz).
   * Devuelve los bytes del audio para reproducirlos; el estado de la conexión no cambia.
   */
  async probarVoz(id: EngineId): Promise<{ bytes: Buffer; ext: string; caracteres: number }> {
    const c = this.get(id); if (!c || tipoDeLlave(c) !== "elevenlabs") throw new Error("Esta conexión no es de ElevenLabs.");
    const frase = "Hola, esta es una prueba."; const r = await this.speech(id, frase);
    return { bytes: r.bytes, ext: r.ext, caracteres: frase.length };
  }

  // ---------------------------------------------------------------- modelos
  /** Lo que ya se sabe de cada modelo (probado, fallo) se conserva al volver a cargar la lista; los escritos a mano también. */
  private mezclar(prev: ConnModel[] | undefined, nuevos: ConnModel[]): ConnModel[] {
    const viejos = new Map((prev ?? []).map(m => [m.id, m]));
    const ids = new Set(nuevos.map(m => m.id));
    const out = nuevos.map(m => { const o = viejos.get(m.id); return o?.probado || o?.fallo ? { ...m, ...(o.probado ? { probado: o.probado } : {}), ...(o.fallo ? { fallo: o.fallo } : {}) } : m; });
    for (const m of prev ?? []) if (m.origin === "manual" && !ids.has(m.id)) out.push(m);
    return out;
  }
  private async getJson(url: string, headers: Record<string, string>): Promise<unknown> {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15_000);
    try { return await fetch(url, { headers, signal: ctl.signal }).then(async r => ({ ok: r.ok, status: r.status, j: await r.json().catch(() => ({})) })); }
    catch (e) { throw new Error(`no pude conectar con ${url.replace(/^(https?:\/\/[^/]+).*$/, "$1")} (${(e as Error).name === "AbortError" ? "sin respuesta" : cortoMsg(e)})`); }
    finally { clearTimeout(t); }
  }
  private async consultarModelosKiro(c: Connection, bin: string): Promise<ConnModel[]> {
    if (!bin) throw new ConnError(`${c.name}: falta el ejecutable kiro-cli.`, "noEncontrado", c.id);
    const args = ["chat", "--list-models"], env = this.env(c);
    let r = await correr(bin, [...args, "--format", "json"], env);
    let modelos = r.code === 0 ? modelosDeKiro(r.out) : [];
    // Las versiones que solo imprimen texto pueden rechazar --format o devolver un formato distinto.
    if (!modelos.length && (r.code === 0 || /(?:unexpected|unknown|unrecognized|invalid|unsupported)[^\n]*\bformat\b/i.test(r.err + "\n" + r.out))) {
      r = await correr(bin, args, env);
      modelos = r.code === 0 ? modelosDeKiro(r.out) : [];
    }
    if (modelos.length) return modelos;
    const detalle = r.err + "\n" + r.out;
    if (esProgramaFaltante(detalle)) throw new ConnError(`${c.name}: no encontré kiro-cli (el comando «kiro» de este equipo suele ser el editor, no el CLI y no lista modelos). Instala Kiro CLI o indica su ruta en pradera.engines.kiro.`, "noEncontrado", c.id);
    if (/(unexpected|unknown|unrecognized|unsupported)[^\n]*(list-models|chat)/i.test(detalle)) throw new ConnError(`${c.name}: este ejecutable no admite «chat --list-models». Verifica que sea kiro-cli y actualízalo si hace falta.`, "error", c.id);
    if (esErrorDeSesion(detalle)) throw new ConnError(`${c.name}: inicia sesión en Kiro CLI y luego pulsa «Actualizar modelos».`, "sesion", c.id);
    throw new ConnError(`${c.name}: no pude cargar los modelos. Comprueba «kiro-cli chat --list-models» en la terminal.`, "error", c.id);
  }

  /** Lo que ofrece el servicio (API) o el programa (CLI). Claude usa los alias de fábrica. */
  async consultarModelos(c: Connection): Promise<ConnModel[]> {
    if (c.type === "cloud") {
      if (c.kind && c.kind !== "text") return [];                              // imágenes, voz y ElevenLabs: el modelo se escribe en la conexión
      const key = await this.ctx.secrets.get(this.secretKey(c.id));
      const ollama = runtimeDe(c) === "ollama", compatibleLocal = runtimeDe(c) === "openai";
      if (c.provider === "anthropic") {
        if (!key) throw new ConnError(`${c.name}: para pedirle los modelos al servicio falta la clave («Clave»).`, "sesion", c.id);
        const base = (c.baseUrl || "https://api.anthropic.com").replace(/\/$/, "");
        comprobarDestino(tipoDeLlave(c), base);
        const r = await this.getJson(`${base}/v1/models?limit=1000`, { "x-api-key": key, "anthropic-version": "2023-06-01" }) as { ok: boolean; status: number; j: { data?: Array<{ id?: string; display_name?: string }>; error?: { message?: string } } };
        if (!r.ok) throw httpError(c, r.status, r.j.error?.message, key);
        return (r.j.data ?? []).filter(m => m.id && MODEL_OK.test(m.id)).map(m => ({ id: m.id!, ...(m.display_name ? { label: m.display_name } : {}), origin: "servicio" as const }));
      }
      const base = (c.baseUrl || "https://api.openai.com/v1").replace(/\/$/, "");
      const auth: Record<string, string> = key ? { authorization: `Bearer ${key}` } : {};
      comprobarDestino(tipoDeLlave(c), base);
      if (ollama || compatibleLocal) {                                         // runtimes locales: instalados + cargados ahora (los cargados primero)
        try { return aModelosConexion(ollama ? await listarOllama(base, { headers: auth, timeoutMs: 8000 }) : await listarCompatible(base, { headers: auth, timeoutMs: 8000 })); }
        catch (e) { if (e instanceof ErrorHttpLocal) throw httpError(c, e.status, e.detalle, key); throw new Error(tapar(`${c.name}: ${cortoMsg(e)}`, key)); }
      }
      const r = await this.getJson(`${base}/models`, auth) as { ok: boolean; status: number; j: { data?: Array<{ id?: string }>; error?: { message?: string } } };
      if (!r.ok) throw httpError(c, r.status, r.j.error?.message, key);
      return (r.j.data ?? []).map(m => m.id || "").filter(x => x && MODEL_OK.test(x)).sort().slice(0, 300).map(id => ({ id, origin: "servicio" as const }));
    }
    if (c.cli === "claude") return MODELOS_FABRICA.claude.map(m => ({ ...m }));
    if (c.cli === "kiro") return this.consultarModelosKiro(c, this.bin(c));
    if (c.cli === "codex") {
      const bin = this.bin(c);
      if (bin) {
        const r = await correr(bin, ["debug", "models", "--bundled"], this.env(c));
        try {
          const j = JSON.parse(r.out.slice(r.out.indexOf("{"))) as { models?: Array<{ slug?: string; display_name?: string; visibility?: string }> };
          const ms = (j.models ?? []).filter(m => m.slug && MODEL_OK.test(m.slug) && (m.visibility ?? "list") === "list").map(m => ({ id: m.slug!, ...(m.display_name ? { label: m.display_name } : {}), origin: "programa" as const }));
          if (ms.length) return ms;
        } catch { /* el programa no entrega catálogo: se mira su configuración */ }
      }
      // la configuración de la cuenta de ESTA conexión (config.toml: modelo por defecto). Nunca se lee la carpeta global ni ningún archivo de credenciales.
      if (c.configDir) {
        try {
          const m = /^\s*model\s*=\s*"([^"\n]+)"/m.exec(await fs.readFile(path.join(c.configDir, "config.toml"), "utf8"));
          if (m && MODEL_OK.test(m[1])) return [{ id: m[1], origin: "programa" }];
        } catch { /* no hay config.toml */ }
      }
    }
    return [];
  }
  /** Carga (o recarga) los modelos de la conexión. Si el servicio no responde, la lista que había se conserva y el error sube. */
  async cargarModelos(id: EngineId, o: { cache?: boolean } = {}): Promise<ConnModel[]> {
    const c = this.get(id); if (!c) throw new Error(`Conexión de IA "${id}" no existe.`);
    // Kiro: la lista sale de ejecutar el CLI. La ficha del bot la pide sola al abrirse (`cache`): dentro de la caché corta, con éxito o con error, no se vuelve a ejecutar.
    if (o.cache && c.cli === "kiro") {
      const ultimo = Math.max(Date.parse(c.modelsAt ?? "") || 0, Date.parse(c.modelsError?.at ?? "") || 0);
      if (ultimo && Date.now() - ultimo < CACHE_MODELOS_KIRO_MS && ((c.models ?? []).length || c.modelsError)) return c.models ?? [];
    }
    let nuevos: ConnModel[];
    try { nuevos = await this.consultarModelos(c); }
    catch (e) {
      if (c.cli === "kiro") {
        const kind = e instanceof ConnError ? e.kind : "error";
        await this.patch(id, { modelsError: { mensaje: cortoMsg(e), kind, at: new Date().toISOString() } });
      }
      throw e;
    }
    const models = this.mezclar(c.models, nuevos);
    await this.patch(id, { models, modelsAt: new Date().toISOString(), ...(c.modelsError ? { modelsError: undefined } : {}) });
    return models;
  }
  /** ElevenLabs: pide las voces de la cuenta (GET /v1/voices) y las guarda en la conexión, como los modelos. Sin red o sin llave el error sube y la lista previa se conserva. */
  async cargarVoces(id: EngineId): Promise<NonNullable<Connection["voices"]>> {
    const { c, cfg } = await this.eleven(id);
    const voices = await elevenVoces(cfg).catch(e => { throw new Error(limpiar((e as Error).message, cfg.key)); });
    await this.patch(c.id, { voices, voicesAt: new Date().toISOString() });
    return vocesDisponibles({ ...c, voices });
  }

  async guardarVoz(id: EngineId, voz: { id: string; name: string; idioma?: string }) {
    const c = this.get(id); if (!c || c.kind !== "elevenlabs") throw new Error("Elige la conexión ElevenLabs donde quieres guardar la voz.");
    await this.patch(id, { savedVoices: guardarVozNombrada(c.savedVoices ?? [], voz) });
  }

  async quitarVozGuardada(id: EngineId, voz: string) {
    const c = this.get(id); if (!c || c.kind !== "elevenlabs") throw new Error("Esa conexión ElevenLabs ya no existe.");
    await this.patch(id, { savedVoices: (c.savedVoices ?? []).filter(v => v.id !== voz) });
  }

  async vozPorDefecto(id: EngineId, voz: string) {
    const c = this.get(id); if (!c || c.kind !== "elevenlabs") throw new Error("Elige una conexión ElevenLabs.");
    await this.patch(id, { voice: voz ? resolverIdVoz(c, voz) : "" });
  }
  /** «Agregar modelo» a mano. Queda marcado como escrito por la persona y sin verificar. */
  async agregarModelo(id: EngineId, modelo: string): Promise<ConnModel[]> {
    const c = this.get(id); if (!c) throw new Error(`Conexión de IA "${id}" no existe.`);
    const m = modelo.trim();
    if (!MODEL_OK.test(m)) throw new Error(`El modelo «${m.slice(0, 40)}» no es válido (letras, números y . : / @ + - _).`);
    const models = (c.models ?? []).some(x => x.id === m) ? c.models! : [...(c.models ?? []), { id: m, origin: "manual" as const }];
    await this.patch(id, { models, modelsAt: c.modelsAt ?? new Date().toISOString() });
    return models;
  }
  async quitarModelo(id: EngineId, modelo: string) {
    const c = this.get(id); if (!c) return;
    await this.patch(id, { models: (c.models ?? []).filter(x => x.id !== modelo), ...(c.model === modelo ? { model: undefined } : {}) });
  }
  /** El modelo por defecto de la conexión ("" = el que traiga el programa o el servicio). */
  async modeloPorDefecto(id: EngineId, modelo: string) {
    if (modelo && !MODEL_OK.test(modelo)) throw new Error(`El modelo «${modelo.slice(0, 40)}» no es válido.`);
    await this.patch(id, { model: modelo || undefined });
  }
  /** «Probar modelo»: la llamada mínima con ESE modelo. Si funciona queda marcado como probado (con fecha); si no, queda el motivo. Un fallo de sesión o de programa también actualiza el estado de la conexión. */
  async probarModelo(id: EngineId, modelo: string): Promise<{ ok: boolean; mensaje?: string }> {
    const c = this.get(id); if (!c) throw new Error(`Conexión de IA "${id}" no existe.`);
    if (esNoTexto(c)) return { ok: false, mensaje: "Esta conexión no es de texto: no tiene modelos que probar con un mensaje." };
    const r = await this.probar(id, { model: modelo, guardar: false });
    const cur = this.get(id)!, existe = (cur.models ?? []).some(x => x.id === modelo);
    const base = existe ? cur.models! : [...(cur.models ?? []), { id: modelo, origin: "manual" as const }];
    const models = base.map(x => {
      if (x.id !== modelo) return x;
      const { probado: _p, fallo: _f, ...rest } = x;
      return r.estado === "conectada" ? { ...rest, probado: r.at } : { ...rest, fallo: r.mensaje ?? "no respondió" };
    });
    await this.patch(id, { models, ...(r.estado === "sesion" || r.estado === "noEncontrado" ? { prueba: r } : r.estado === "conectada" ? { prueba: r } : {}) });
    return r.estado === "conectada" ? { ok: true } : { ok: false, mensaje: r.mensaje };
  }

  /**
   * Refresca lo LOCAL a pedido: mira en este equipo (127.0.0.1, plazo corto, nada a internet) si hay Ollama o LM Studio, vuelve a pedir los modelos (instalados y cargados) de cada conexión local de texto,
   * y devuelve lo detectado que todavía no es una conexión (para sugerir agregarlo). Un runtime caído no es un error: su lista anterior se conserva.
   */
  async refrescarLocales(o: { detectar?: typeof detectarRuntimes } = {}): Promise<{ sugerencias: RuntimeDetectado[]; actualizadas: string[] }> {
    const actualizadas: string[] = [];
    await Promise.all(this.all.filter(c => { const r = runtimeDe(c); return r === "ollama" || r === "openai"; }).map(async c => { try { await this.cargarModelos(c.id); actualizadas.push(c.id); } catch { /* apagado: se conserva la lista que había */ } }));
    const sugerencias = sugerirConexiones(await (o.detectar ?? detectarRuntimes)(), this.all);
    return { sugerencias, actualizadas };
  }

  /** Sondeos de programas ya hechos (`--version` tarda segundos en Windows): por ejecutable, con vigencia. Sin ellos cada panel y cada acción volvía a lanzar todos los programas. */
  private sondeos = new Map<string, { at: number; p: Promise<{ found: boolean; version?: string }> }>();
  /** Cuánto vale un sondeo (las pruebas lo acortan). */
  vigenciaSondeoMs = 5 * 60_000;
  /** Cuántas veces se lanzó de verdad un programa para sondearlo (para las pruebas y el diagnóstico). */
  sondeosLanzados = 0;
  /** Olvida los sondeos (todos, o los de una conexión): el botón «Probar», un cambio de ejecutable o un inicio de sesión nuevo. */
  invalidarDeteccion(id?: string) { if (!id) { this.sondeos.clear(); return; } const c = this.get(id); if (c) this.sondeos.delete(this.bin(c)); }
  private sondear(bin: string, force: boolean): Promise<{ found: boolean; version?: string }> {
    const hit = this.sondeos.get(bin);
    if (!force && hit && Date.now() - hit.at < this.vigenciaSondeoMs) return hit.p;
    this.sondeosLanzados++;
    const p = new Promise<{ found: boolean; version?: string }>(res => {
      const done = (found: boolean, version?: string) => res({ found, version });
      try {
        const q = lanzarCli(bin, ["--version"], {});
        let out = ""; const t = setTimeout(() => { q.kill(); done(false); }, 20_000);
        q.stdout?.on("data", d => (out += d)); q.on("error", () => { clearTimeout(t); done(false); });
        q.on("close", code => { clearTimeout(t); done(code === 0, out.trim().split("\n")[0]?.slice(0, 60)); });
      } catch { done(false); }
    });
    this.sondeos.set(bin, { at: Date.now(), p });
    return p;
  }
  /** Lo que ya se sabe de cada conexión SIN lanzar nada: las de nube con su llave, los programas ya sondeados con su resultado y los demás como «sin confirmar» (found = true, para no mostrar un «no disponible» falso). */
  async detectado(): Promise<Array<ConnectionInfo & { sinConfirmar?: boolean }>> {
    return Promise.all(this.all.map(async c => {
      if (c.type === "cloud") { const hasKey = !!(await this.ctx.secrets.get(this.secretKey(c.id))); return { ...c, hasKey, found: c.kind === "imagelocal" ? archivosImagenLocal(c).every(a => a.rol === "server" || a.existe) : hasKey || /localhost|127\.0\.0\.1/.test(c.baseUrl ?? ""), ...(c.kind === "imagelocal" ? { archivos: archivosImagenLocal(c) } : {}) }; }
      const bin = this.bin(c), hit = this.sondeos.get(bin);
      const agente = await this.agenteVista(c);
      if (hit && Date.now() - hit.at < this.vigenciaSondeoMs) { const r = await hit.p; return { ...c, bin, found: r.found, version: r.version, ...(agente ? { agente } : {}) }; }
      return { ...c, bin, found: true, sinConfirmar: true, ...(agente ? { agente } : {}) };
    }));
  }
  /** Estado de cada conexión: CLI instalado y versión, o clave presente en las cloud. Los programas se sondean una vez por vigencia (en paralelo); `force` vuelve a lanzarlos. */
  async detect(force = false): Promise<ConnectionInfo[]> {
    return Promise.all(this.all.map(async (c): Promise<ConnectionInfo> => {
      if (c.type === "cloud") {
        const hasKey = !!(await this.ctx.secrets.get(this.secretKey(c.id)));
        const local = /localhost|127\.0\.0\.1/.test(c.baseUrl ?? "");
        return { ...c, hasKey, found: c.kind === "imagelocal" ? archivosImagenLocal(c).every(a => a.rol === "server" || a.existe) : hasKey || local, ...(c.kind === "imagelocal" ? { archivos: archivosImagenLocal(c) } : {}) };
      }
      const bin = this.bin(c), r = await this.sondear(bin, force), agente = await this.agenteVista(c);
      return { ...c, bin, found: r.found, version: r.version, ...(agente ? { agente } : {}) };
    }));
  }
}
