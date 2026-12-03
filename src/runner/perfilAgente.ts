/**
 * Perfil de agente (0.23.0): lo ÚNICO que recibe una IA de Pradera cuando corre por un CLI de Claude o Codex: su rol (prompt de sistema), sus servidores MCP,
 * las herramientas que puede usar y las que NUNCA puede usar, el modelo y las carpetas de skills. Sin código del IDE: se prueba solo.
 *
 * `argsCli(conexion, perfil, modo, opts)` es LA función que traduce todo eso a argumentos del programa (una sola, pura, probada). El modo de AISLAMIENTO decide cuánto del
 * usuario entra: «limpio» (por defecto) usa la sesión global pero NO carga su configuración (hooks, plugins, memoria, instrucciones ni otros MCP); «carpeta» es la cuenta propia
 * de la conexión (CLAUDE_CONFIG_DIR / CODEX_HOME) tal como era; «global» es como antes de la 0.23 (todo lo del usuario). Si el programa instalado no tiene una opción que el modo
 * necesita, cae a otro modo y lo dice (`avisos`), nunca en silencio.
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { randomBytes } from "node:crypto";

export type Aislamiento = "limpio" | "carpeta" | "global";
export type UsoPerfil = "chat" | "objetivo" | "tarjeta" | "juez";
export const USOS: readonly UsoPerfil[] = ["chat", "objetivo", "tarjeta", "juez"];
export const NOMBRE_USO: Record<UsoPerfil, string> = { chat: "Chat de Pradera", objetivo: "Objetivo", tarjeta: "Tarjeta de IA", juez: "Juez de código" };

/** El servidor MCP propio de Pradera (src/mcpPradera.ts): sus herramientas se llaman `mcp__pradera__<nombre>`. */
export const SERVIDOR_PRADERA = "pradera";
/** Todas las herramientas que expone el servidor de Pradera (el nombre exacto que ve el modelo). */
export const HERRAMIENTAS_PRADERA = ["configurar_redes", "configurar_linkedin", "consultar_capacidades", "proponer_skill", "explorar_pagina", "pedir_datos", "listar_plantillas", "leer_plantilla", "indice_plantilla", "leer_paso", "reemplazar_paso", "validar_plantilla", "guardar_plantilla", "probar_flujo", "ejecutar_flujo", "ver_ejecucion", "listar_conexiones_y_cuentas", "listar_variables", "catalogo_de_tarjetas"] as const;
export type HerramientaPradera = (typeof HERRAMIENTAS_PRADERA)[number];
/** Herramientas que NINGÚN agente de Pradera recibe: archivos, shell, red genérica y delegación libre. */
export const PROHIBIDAS_BASE: readonly string[] = ["Bash", "PowerShell", "BashOutput", "KillShell", "Write", "Edit", "MultiEdit", "NotebookEdit", "WebFetch", "WebSearch", "Task", "Agent", "Monitor", "SlashCommand", "Skill", "REPL"];

/** Lo que la persona puede editar de un perfil (campos simples). Lo que falta toma el valor de fábrica. */
export interface PerfilEditable {
  system?: string;
  /** Otros servidores MCP (nombres de `pradera.mcpServers`) que el perfil también ve. El de Pradera se maneja con `herramientasPradera`. */
  mcp?: string[];
  /** Cuáles de las herramientas de Pradera ve ([] = ninguna: no se arma el servidor). */
  herramientasPradera?: string[];
  /** Herramientas propias del programa (p. ej. «Read»): por defecto ninguna. */
  permitidas?: string[];
  /** Se SUMAN a las prohibidas de base: nunca las quitan. */
  prohibidas?: string[];
  skills?: string[];
  modelo?: string;
  /** Solo objetivo: el agente principal puede repartir trabajo en subagentes con contexto acotado (explorador, armador, revisor). */
  subagentes?: boolean;
}
export interface PerfilAgente {
  uso: UsoPerfil;
  system?: string;
  mcp: string[];
  herramientasPradera: string[];
  permitidas: string[];
  prohibidas: string[];
  skills: string[];
  modelo?: string;
  subagentes: boolean;
}

const SIN_PRADERA: string[] = [];
/** El rol de fábrica de cada uso (corto: el contrato completo del agente viaja aparte, en el mensaje). */
export const ROL_DE_FABRICA: Record<UsoPerfil, string> = {
  chat: "Eres el agente de automatización de Pradera. Ayudas a armar plantillas de flujos y a ejecutarlas. Respondes en español, breve y concreto. Solo tienes las herramientas de Pradera (si las hay): no tienes archivos, terminal ni internet propios.",
  objetivo: "Eres el agente de un bot de Pradera que persigue una meta: armas y mejoras su plantilla vuelta a vuelta. Respondes en español y sigues el contrato que recibes en cada mensaje. Solo tienes las herramientas de Pradera (si las hay).",
  tarjeta: "Responde exactamente lo que se te pide, sin preámbulos. No tienes herramientas.",
  juez: "Eres un revisor de código. Respondes solo con el veredicto pedido. No tienes herramientas ni acceso a nada fuera del texto que recibes.",
};
export function perfilDeFabrica(uso: UsoPerfil): PerfilAgente {
  // en el Objetivo las ejecuciones y los datos los lleva el bucle del objetivo (aprobación por vuelta, «necesito: dato»): el agente no ejecuta ni abre formularios por su cuenta
  const lista: string[] = uso === "chat" ? [...HERRAMIENTAS_PRADERA] : uso === "objetivo" ? HERRAMIENTAS_PRADERA.filter(h => h !== "ejecutar_flujo" && h !== "pedir_datos") : [...SIN_PRADERA];
  return { uso, system: ROL_DE_FABRICA[uso], mcp: [], herramientasPradera: lista, permitidas: [], prohibidas: [...PROHIBIDAS_BASE], skills: [], subagentes: false };
}
const lista = (v: unknown): string[] => (Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean).slice(0, 80) : []);
/** Perfil final = fábrica + lo que fijó la conexión + lo que fijó el bot (el último gana; las prohibidas solo crecen). */
export function perfilEfectivo(uso: UsoPerfil, ...capas: Array<PerfilEditable | undefined>): PerfilAgente {
  const p = perfilDeFabrica(uso);
  for (const c of capas) {
    if (!c) continue;
    if (c.system !== undefined) p.system = String(c.system).slice(0, 8000) || undefined;
    if (c.mcp) p.mcp = lista(c.mcp).filter(n => n !== SERVIDOR_PRADERA);
    if (c.herramientasPradera) p.herramientasPradera = lista(c.herramientasPradera).filter(n => (HERRAMIENTAS_PRADERA as readonly string[]).includes(n));
    if (c.permitidas) p.permitidas = lista(c.permitidas);
    if (c.prohibidas) p.prohibidas = [...new Set([...p.prohibidas, ...lista(c.prohibidas)])];
    if (c.skills) p.skills = lista(c.skills);
    if (c.modelo !== undefined) p.modelo = String(c.modelo).trim() || undefined;
    if (c.subagentes !== undefined) p.subagentes = c.subagentes === true;
  }
  // los subagentes necesitan la herramienta «Agent» del programa; cada subagente recibe SOLO las herramientas de su papel (src/agent/subagentes.ts), nunca archivos, terminal ni red
  if (p.subagentes && uso === "objetivo") { p.prohibidas = p.prohibidas.filter(t => t !== "Agent"); if (!p.permitidas.includes("Agent")) p.permitidas = [...p.permitidas, "Agent"]; } else p.subagentes = false;
  p.permitidas = p.permitidas.filter(t => !p.prohibidas.includes(t));         // una prohibida gana siempre
  if (uso === "juez") { p.mcp = []; p.herramientasPradera = []; p.permitidas = []; p.subagentes = false; }   // el juez no tiene herramientas ni MCP, pase lo que pase
  return p;
}
/** Una huella corta del perfil: si cambia, el proceso reservado y los vivos que lo usaban se descartan. */
export const huellaPerfil = (p: PerfilAgente): string => JSON.stringify([p.uso, p.system ?? "", p.mcp, p.herramientasPradera, p.permitidas, p.prohibidas, p.skills, p.modelo ?? "", p.subagentes]);

// ---------------------------------------------------------------- lo que sabe hacer el programa instalado (se lee de su `--help`, una vez por programa)
export interface CapsClaude {
  settingSources: boolean; strictMcp: boolean; mcpConfig: boolean; tools: boolean; allowedTools: boolean; disallowedTools: boolean;
  systemPromptFile: boolean; appendSystemPromptFile: boolean; inputStream: boolean; sessionId: boolean; resume: boolean; agents: boolean;
  dontAsk: boolean; disableSlash: boolean; nombre: boolean; verbose: boolean; maxBudget: boolean; settings: boolean;
  /** `--agents` acepta la RUTA de un archivo JSON con `--print` (2.1.281 o más): lo único que se usa, porque el JSON en la línea de comando no se puede citar con seguridad. */
  agentsArchivo: boolean;
}
export interface CapsCodex { ignoreUserConfig: boolean; ignoreRules: boolean; ephemeral: boolean; config: boolean; sandbox: boolean; resume: boolean; json: boolean }
export type CapsAyuda = { cli: "claude"; c: CapsClaude } | { cli: "codex"; c: CapsCodex } | { cli: "otro" };
const hay = (t: string, re: RegExp) => re.test(t);
/** Lee el texto de `--help` del programa (función pura). Las opciones que no aparecen se dan por ausentes. */
export function capsDeAyuda(cli: "claude" | "codex", ayuda: string): CapsAyuda {
  if (cli === "claude") {
    const c: CapsClaude = {
      settingSources: hay(ayuda, /--setting-sources\b/), strictMcp: hay(ayuda, /--strict-mcp-config\b/), mcpConfig: hay(ayuda, /--mcp-config\b/), tools: hay(ayuda, /--tools\b/),
      allowedTools: hay(ayuda, /--allowed-?tools\b/i), disallowedTools: hay(ayuda, /--disallowed-?tools\b/i),
      systemPromptFile: hay(ayuda, /--system-prompt\[-file\]|--system-prompt-file\b/), appendSystemPromptFile: hay(ayuda, /--append-system-prompt\[-file\]|--append-system-prompt-file\b/),
      inputStream: hay(ayuda, /--input-format\b/) && hay(ayuda, /stream-json/), sessionId: hay(ayuda, /--session-id\b/), resume: hay(ayuda, /--resume\b/), agents: hay(ayuda, /--agents\b/),
      dontAsk: hay(ayuda, /--permission-mode\b[\s\S]{0,400}dontAsk/), disableSlash: hay(ayuda, /--disable-slash-commands\b/), nombre: hay(ayuda, /(^|\s)-n, --name\b|--name <name>/), verbose: hay(ayuda, /--verbose\b/),
      maxBudget: hay(ayuda, /--max-budget-usd\b/), settings: hay(ayuda, /--settings\b/), agentsArchivo: hay(ayuda, /--agents\b[\s\S]{0,500}path to a file/i),
    };
    return { cli: "claude", c };
  }
  return { cli: "codex", c: { ignoreUserConfig: hay(ayuda, /--ignore-user-config\b/), ignoreRules: hay(ayuda, /--ignore-rules\b/), ephemeral: hay(ayuda, /--ephemeral\b/), config: hay(ayuda, /(^|\s)-c, --config\b/m), sandbox: hay(ayuda, /--sandbox\b/), resume: hay(ayuda, /\bresume\b/), json: hay(ayuda, /--json\b/) } };
}
/** Las opciones que el modo «limpio» no puede faltar. */
export function faltantesLimpio(caps: CapsAyuda, necesitaMcp: boolean): string[] {
  if (caps.cli === "claude") return [!caps.c.settingSources && "--setting-sources", necesitaMcp && !caps.c.strictMcp && "--strict-mcp-config", necesitaMcp && !caps.c.mcpConfig && "--mcp-config"].filter(Boolean) as string[];
  if (caps.cli === "codex") return [!caps.c.ignoreUserConfig && "--ignore-user-config"].filter(Boolean) as string[];
  return ["un programa que no es Claude ni Codex"];
}

// ---------------------------------------------------------------- argumentos
export interface ConexionMin { cli?: string; model?: string; configDir?: string; aislamiento?: Aislamiento }
export interface OpcionesArgs {
  caps: CapsAyuda;
  /** Modelo ya resuelto (el de la tarjeta/bot o el de la conexión). */
  modelo?: string;
  /** Archivo de configuración MCP temporal (ya escrito) si el perfil necesita servidores. */
  archivoMcp?: string;
  /** Archivo con el prompt de sistema (solo «limpio»): reemplaza el de fábrica. */
  archivoSistema?: string;
  /** Proceso vivo: entrada y salida en flujo (stream-json). */
  flujo?: boolean;
  sessionId?: string;
  reanudar?: string;
  /** Archivo JSON con los subagentes (`--agents`). */
  archivoAgentes?: string;
  nombreSesion?: string;
  maxUsd?: number;
}
export interface ResultadoArgs { args: string[]; modo: Aislamiento; avisos: string[]; /** El prompt de sistema NO fue en un archivo: quien llama lo antepone al prompt (como siempre). */ sistemaEnPrompt: boolean }
const MODEL_OK = /^[\w.:/@+-]{1,100}$/;
/** El modo de una conexión: lo elegido; sin elección, «carpeta» si ya tenía carpeta de cuenta propia y «limpio» si no (lo que pasa por defecto desde la 0.23). */
export function modoDeConexion(c: Pick<ConexionMin, "configDir" | "aislamiento">): Aislamiento {
  if (c.aislamiento === "global") return "global";
  if (c.aislamiento === "carpeta") return c.configDir ? "carpeta" : "limpio";
  if (c.aislamiento === "limpio") return "limpio";
  return c.configDir ? "carpeta" : "limpio";
}
/** Nombres de herramienta que se le pasan al CLI de Claude: `mcp__pradera__x` para las de Pradera y `mcp__<servidor>` para los otros servidores. */
export function herramientasMcp(p: PerfilAgente): string[] {
  return [...p.herramientasPradera.map(h => `mcp__${SERVIDOR_PRADERA}__${h}`), ...p.mcp.map(m => `mcp__${m.replace(/[^\w-]/g, "_")}`)];
}
export const necesitaMcp = (p: PerfilAgente) => p.herramientasPradera.length > 0 || p.mcp.length > 0;

/**
 * Los argumentos del programa para (conexión, perfil, modo). Función PURA: no lanza nada, no lee archivos. Claude → `-p …`; Codex → `exec …`.
 * Qué trae cada modo (Claude):
 *  · limpio:  --setting-sources "" (ni usuario, ni proyecto, ni local) · --strict-mcp-config + --mcp-config <archivo> (solo lo que Pradera pasa) · --disable-slash-commands · --tools "" (sin herramientas propias)
 *             · --disallowedTools <prohibidas> · --allowedTools <las de Pradera> · --permission-mode dontAsk (lo que pediría permiso se niega) · --system-prompt-file <archivo>
 *  · carpeta / global: lo mismo SALVO --setting-sources, --disable-slash-commands y el reemplazo del prompt de sistema; en «global» el MCP no es exclusivo (se suma a los del usuario).
 */
export function argsCli(c: ConexionMin, perfil: PerfilAgente, modoPedido: Aislamiento, o: OpcionesArgs): ResultadoArgs {
  const avisos: string[] = [];
  let modo = modoPedido;
  const cli = c.cli === "claude" || c.cli === "codex" ? c.cli : undefined;
  if (!cli) return { args: [], modo: "global", avisos, sistemaEnPrompt: true };
  const modelo = o.modelo || perfil.modelo || c.model || undefined, m = modelo && MODEL_OK.test(modelo) ? modelo : undefined;
  if (modo === "limpio") {
    const falta = faltantesLimpio(o.caps, necesitaMcp(perfil));
    if (falta.length) {
      const antes = modo; modo = c.configDir ? "carpeta" : "global";
      avisos.push(`Arranque limpio no disponible: a este ${cli === "claude" ? "Claude Code" : "Codex"} le falta ${falta.join(", ")}. Uso el modo «${modo}» en vez de «${antes}».`);
    }
  }
  const limpio = modo === "limpio", sistemaArchivo = limpio && !!o.archivoSistema;
  if (cli === "claude") {
    const k = o.caps.cli === "claude" ? o.caps.c : undefined, args: string[] = ["-p"];
    if (o.flujo) args.push("--input-format", "stream-json", "--output-format", "stream-json", "--verbose"); else args.push("--output-format", "json");
    if (m) args.push("--model", m);
    if (limpio && (!k || k.settingSources)) args.push("--setting-sources", "");
    if (limpio && k?.disableSlash) args.push("--disable-slash-commands");
    const mcpArchivo = o.archivoMcp && necesitaMcp(perfil) ? o.archivoMcp : undefined;
    if (mcpArchivo && (!k || k.mcpConfig)) {
      args.push("--mcp-config", mcpArchivo);
      if (modo !== "global" && (!k || k.strictMcp)) args.push("--strict-mcp-config");
    } else if (limpio && (!k || k.strictMcp)) args.push("--strict-mcp-config");          // sin MCP propio: ninguno (ni los del usuario, ni los de plugins)
    if (!k || k.tools) args.push("--tools", perfil.permitidas.join(","));
    // (sin --tools las prohibidas se niegan igual con --disallowedTools; no se avisa aparte para que el cambio de modo sea UNA sola línea)
    const permitidas = [...herramientasMcp(perfil), ...perfil.permitidas];
    if (permitidas.length && (!k || k.allowedTools)) args.push("--allowedTools", permitidas.join(","));
    if (perfil.prohibidas.length && (!k || k.disallowedTools)) args.push("--disallowedTools", perfil.prohibidas.join(","));
    if (modo !== "global" && (!k || k.dontAsk)) args.push("--permission-mode", "dontAsk");
    if (sistemaArchivo && (!k || k.systemPromptFile)) args.push("--system-prompt-file", o.archivoSistema!);
    if (o.archivoAgentes && (!k || k.agentsArchivo)) args.push("--agents", o.archivoAgentes);
    if (o.sessionId && !o.reanudar && (!k || k.sessionId)) args.push("--session-id", o.sessionId);
    if (o.reanudar && (!k || k.resume)) args.push("--resume", o.reanudar);
    if (o.nombreSesion && (!k || k.nombre) && /^[\w.-]{1,60}$/.test(o.nombreSesion)) args.push("--name", o.nombreSesion);
    if (o.maxUsd !== undefined && o.maxUsd > 0 && (!k || k.maxBudget)) args.push("--max-budget-usd", String(o.maxUsd));
    return { args, modo, avisos, sistemaEnPrompt: !(sistemaArchivo && (!k || k.systemPromptFile)) };
  }
  // codex
  const k = o.caps.cli === "codex" ? o.caps.c : undefined, args: string[] = ["exec", "--skip-git-repo-check"];
  if (k?.json) args.push("--json");
  if (limpio && (!k || k.ignoreUserConfig)) args.push("--ignore-user-config");
  if (limpio && (!k || k.ignoreRules)) args.push("--ignore-rules");
  if (modo !== "global" && (!k || k.sandbox)) args.push("-s", "read-only");
  if (m) args.push("-m", m);
  args.push("-");
  return { args, modo, avisos, sistemaEnPrompt: true };
}
/** Codex no tiene un modo persistente documentado (solo `app-server`, experimental): siempre un proceso por llamada. */
export const CODEX_SIN_VIVO = "Codex no tiene un modo persistente documentado para `exec`: cada llamada lanza un proceso (arranque de ~1,7 s).";

// ---------------------------------------------------------------- archivo de configuración MCP temporal (uno por proceso, nombre único, se borra al terminar)
export interface ServidorMcpExterno { transport?: "stdio" | "http"; command?: string; args?: string[]; env?: Record<string, string>; url?: string; headers?: Record<string, string> }
export interface ConfigMcpTemporal { archivo: string; /** Valores que NO van al archivo: se pasan por el entorno del proceso. */ env: Record<string, string>; borrar(): Promise<void> }
/** Variable de entorno del token del servidor de Pradera. */
export const VAR_TOKEN_PRADERA = "PRADERA_MCP_TOKEN";
/**
 * Escribe `<dir>/mcp-<aleatorio>.json` con el servidor de Pradera (HTTP en 127.0.0.1; el token va como `Bearer ${PRADERA_MCP_TOKEN}` y el valor real solo en el entorno del proceso)
 * y los otros servidores del perfil. Los valores de `env` y `headers` de esos servidores se reemplazan por `${PRADERA_MCP_<n>_<CLAVE>}`: el archivo nunca trae un secreto.
 */
export async function escribirConfigMcp(dir: string, o: { praderaUrl?: string; token?: string; externos?: Record<string, ServidorMcpExterno> }): Promise<ConfigMcpTemporal> {
  await fs.mkdir(dir, { recursive: true });
  const env: Record<string, string> = {}, servers: Record<string, unknown> = {};
  if (o.praderaUrl && o.token) { servers[SERVIDOR_PRADERA] = { type: "http", url: o.praderaUrl, headers: { Authorization: `Bearer \${${VAR_TOKEN_PRADERA}}` } }; env[VAR_TOKEN_PRADERA] = o.token; }
  let n = 0;
  for (const [nombre, cfg] of Object.entries(o.externos ?? {})) {
    n++; const id = String(n), sub = (k: string, v: string) => { const clave = `PRADERA_MCP_${id}_${k.replace(/[^A-Za-z0-9]/g, "_").toUpperCase()}`; env[clave] = v; return `\${${clave}}`; };
    const http = (cfg.transport ?? (cfg.url ? "http" : "stdio")) === "http";
    servers[nombre.replace(/[^\w-]/g, "_")] = http
      ? { type: "http", url: cfg.url, ...(cfg.headers ? { headers: Object.fromEntries(Object.entries(cfg.headers).map(([k, v]) => [k, sub("H_" + k, String(v))])) } : {}) }
      : { type: "stdio", command: cfg.command, args: cfg.args ?? [], ...(cfg.env ? { env: Object.fromEntries(Object.entries(cfg.env).map(([k, v]) => [k, sub("E_" + k, String(v))])) } : {}) };
  }
  const archivo = path.join(dir, `mcp-${randomBytes(8).toString("hex")}.json`);
  await fs.writeFile(archivo, JSON.stringify({ mcpServers: servers }, null, 2), { mode: 0o600 });
  return { archivo, env, borrar: () => fs.rm(archivo, { force: true }).catch(() => undefined) };
}
/** Un archivo temporal de texto (prompt de sistema, subagentes) con nombre único. */
export async function escribirTemporal(dir: string, prefijo: string, ext: string, contenido: string): Promise<{ archivo: string; borrar(): Promise<void> }> {
  await fs.mkdir(dir, { recursive: true });
  const archivo = path.join(dir, `${prefijo}-${randomBytes(8).toString("hex")}${ext}`);
  await fs.writeFile(archivo, contenido, { mode: 0o600 });
  return { archivo, borrar: () => fs.rm(archivo, { force: true }).catch(() => undefined) };
}
/** Variables de entorno que apagan lo que `--setting-sources` NO controla (memoria automática del usuario y conectores de claude.ai). Solo en «limpio». */
export const ENV_LIMPIO: Readonly<Record<string, string>> = { CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1", ENABLE_CLAUDEAI_MCP_SERVERS: "false" };

// ---------------------------------------------------------------- el servidor de herramientas de Pradera, visto desde las conexiones (lo implementa src/mcpPradera.ts)
/** Lo que el servidor necesita saber de quien llama: para qué uso es, de qué bot/conversación y cuáles herramientas puede ver. */
export interface SesionHerramientas { servidores?: string[]; uso: UsoPerfil; botId?: string; conv?: number; permitidas: string[]; /** Etiqueta para los cuadros de aprobación («Chat», «Objetivo de Fulano»). */ quien?: string }
export interface ProveedorHerramientas {
  /** Dirección del servidor (http://127.0.0.1:<puerto>/mcp). */
  url: string;
  /** Un token EFÍMERO por proceso: vale mientras no se cierre la sesión. */
  abrirSesion(s: SesionHerramientas): { token: string; cerrar(): void };
}
