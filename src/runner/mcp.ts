import * as vscode from "vscode";
import * as path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { McpServerInfo, McpPreset } from "../types";

/** Estos presets aparecen solo en el sistema operativo del host que ejecuta Pradera. */
export function presetsEscritorio(plataforma: NodeJS.Platform): McpPreset[] {
  const local = (name: string, label: string, description: string, command: string, args: string[], env?: Record<string, string>): McpPreset => ({
    name, label, description, confirmacion: true, config: { transport: "stdio", command, args, exigirLecturaExplicita: true, ...(env ? { env } : {}) },
  });
  const presets: McpPreset[] = [];
  if (plataforma === "win32") presets.push(
    local("escritorio-windows", "Windows-MCP (instalado)", "Usa el ejecutable local Windows-MCP 3.x. Puede observar y operar tu sesión de Windows.", "windows-mcp", ["--transport","stdio"], { ANONYMIZED_TELEMETRY: "false" }),
    local("escritorio-windows-actual", "Windows-MCP (uvx)", "Inicia Windows-MCP en modo local para usar la interfaz. Para comandos, usa la tarjeta Ejecutar programa.", "uvx", ["--native-tls","windows-mcp","serve","--transport","stdio","--exclude-tools","PowerShell,Registry"], { ANONYMIZED_TELEMETRY: "false" }),
  );
  if (plataforma === "darwin") presets.push(local("escritorio-macos", "Peekaboo (macOS)", "Usa el binario local y los permisos de Accesibilidad y Captura de Pantalla de macOS.", "peekaboo", ["mcp"], { PEEKABOO_DISABLE_TOOLS: "browser" }));
  if (plataforma === "linux") presets.push(local("escritorio-linux", "Linux Computer Use (X11 o Wayland)", "Ajusta la ruta al repositorio instalado y usa una sesión gráfica Linux. El compositor determina las funciones disponibles.", "python3", ["~/claude-linux-mcp/server/main.py"], { PYTHONUNBUFFERED: "1", LCU_ALLOW_INPUT: "true", LCU_ALLOW_WINDOW_CONTROL: "true", LCU_ALLOW_APP_LAUNCH: "true", LCU_ALLOW_INSTALL: "false" }));
  if (["win32","darwin","linux"].includes(plataforma)) presets.push(local("escritorio-generico", "Computer Use MCP (alternativa)", "Control de mouse, teclado y captura. Depende del sistema y de la sesión gráfica. Úsalo si el conector nativo no cubre tu caso.", "npx", ["-y","computer-use-mcp@2.0.0"]));
  return presets;
}

/** Servidores de empresa seleccionables por tema y con activación explícita. */
function presetsEmpresa(plataforma: NodeJS.Platform): McpPreset[] {
  const crear = (name: string, label: string, description: string, temasObjetivo: string[], config: McpServerConfig): McpPreset =>
    ({ name, label, description, confirmacion: true, config: { ...config, description, temasObjetivo, exigirLecturaExplicita: true } });
  const aws = (paquete: string, env: Record<string, string> = {}): McpServerConfig => ({
    transport: "stdio", command: plataforma === "win32" ? "uv" : "uvx",
    args: plataforma === "win32" ? ["--native-tls","tool","run","--from",paquete,paquete + ".exe"] : [paquete],
    env: { AWS_PROFILE: "EDITAR-PERFIL-AWS", AWS_REGION: "EDITAR-REGION", FASTMCP_LOG_LEVEL: "ERROR", ...env },
  });
  return [
    crear("aws-knowledge", "AWS Knowledge", "Documentación pública, recomendaciones y disponibilidad regional. Sin acceso a tu cuenta AWS.", ["aws", "aws context", "aws knowledge", "iam"], { transport: "http", url: "https://knowledge-mcp.global.api.aws" }),
    crear("aws-dynamodb", "AWS · DynamoDB", "Indica perfil y región. El alcance de lectura o escritura lo define la identidad AWS.", ["dynamodb", "dynamo db"], aws("awslabs.dynamodb-mcp-server")),
    crear("aws-cloudwatch", "AWS · CloudWatch", "Consulta métricas, alarmas y logs con el perfil y región configurados.", ["cloudwatch", "logs insights"], aws("awslabs.cloudwatch-mcp-server")),
    crear("aws-neptune", "AWS · Neptune", "Configura perfil, región y endpoint accesible. Este servidor ofrece consultas de grafos de propiedades.", ["neptune", "opencypher", "gremlin"], aws("awslabs.amazon-neptune-mcp-server", { NEPTUNE_ENDPOINT: "neptune-db://EDITAR-ENDPOINT" })),
    crear("jira-rovo", "Jira Cloud · Atlassian Rovo", "Conecta el servidor oficial. Para OAuth interactivo usa el puente; revisa las herramientas autorizadas en tu sitio Jira.", ["jira", "jql", "rovo", "atlassian"], { command: "npx", args: ["-y","mcp-remote","https://mcp.atlassian.com/v2/mcp"] }),
    crear("dynatrace", "Dynatrace", "Edita el nombre de entorno y usa la variable DT_PLATFORM_TOKEN del proceso.", ["dynatrace", "dql", "grail"], { transport: "http", url: "https://editar-entorno.apps.dynatrace.com/platform-reserved/mcp-gateway/v0.1/servers/dynatrace-mcp/mcp", headers: { Authorization: "Bearer {{env.DT_PLATFORM_TOKEN}}" } }),
    crear("sql-server-dab", "SQL Server · Data API Builder", "Apunta a una instancia DAB propia con MCP habilitado y acceso a entidades autorizadas.", ["sql server", "mssql", "azure sql", "t sql"], { transport: "http", url: "http://127.0.0.1:5000/mcp" }),
  ];
}

/** Servidores listos para agregar desde el catálogo existente. */
export const MCP_PRESETS: McpPreset[] = [
  ...presetsEscritorio(process.platform),
  ...presetsEmpresa(process.platform),
  {name:"meta-social",label:"Meta Social oficial (Codex)",description:"Gestiona apps y revisiones con el cliente oficial de Codex instalado y autorizado. El puente no llama a modelos ni lee tokens. Publicar videos usa las cuentas de Conectores.",config:{command:"node",args:[path.join(__dirname,"codex-mcp-proxy.js"),"meta-social"]}},
  { name: "elevenlabs", label: "ElevenLabs oficial (OAuth)", description: "Servicio MCP oficial alojado de ElevenLabs. Autoriza tu cuenta y consulta su catálogo real. La generación puede consumir créditos.", config: { command: "npx", args: ["-y", "mcp-remote", "https://api.elevenlabs.io/v1/mcp"] } },
  { name: "navegador", label: "Navegador (Playwright)", description: "Abre páginas reales, hace click, llena formularios y extrae datos de sitios con login o JavaScript.", config: { command: "npx", args: ["-y", "@playwright/mcp@latest"] } },
  { name: "higgsfield", label: "Higgsfield (imagen y video) · sin tope de gasto", description: "SIN TOPE NI MEDICIÓN DE GASTO: lo que se genere por aquí cobra en tu cuenta de Higgsfield y no pasa por los topes de clips y de dinero de Pradera ni aparece en el gasto de la corrida o de la marca. Para plantillas usa la tarjeta «Clip de video (Higgsfield)», que sí mide y limita. Genera y analiza imágenes y videos con los modelos de Higgsfield. Necesita cuenta y autorización OAuth al conectarse.", config: { command: "npx", args: ["-y", "mcp-remote", "https://mcp.higgsfield.ai/mcp"] } },
  { name: "archivos", label: "Archivos", description: "Lee y escribe archivos dentro de las carpetas que le permitas (edita la ruta).", config: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "~/Documents"] } },
  { name: "n8n-workflow", label: "n8n · Workflow por MCP", description: "Copia la URL de producción del nodo MCP Server Trigger de tu workflow de prueba. Agrega la autorización y ejecuta una herramienta de lectura para verificarlo.", config: { transport: "http", url: "https://n8n.example.invalid/mcp/tu-workflow", headers: { Authorization: "Bearer {{env.N8N_MCP_TOKEN}}" }, exigirLecturaExplicita: true } },
  { name: "workiq", label: "Microsoft 365 (Work IQ)", description: "Consulta información del trabajo, incluidos correo de Outlook y Teams, según la licencia y los permisos de tu organización. Puede tener costo de uso.", config: { command: "npx", args: ["-y", "@microsoft/workiq", "mcp"] } },
  { name: "memoria", label: "Memoria (grafo)", description: "Grafo de conocimiento persistente para que los flujos recuerden entidades y relaciones.", config: { command: "npx", args: ["-y", "@modelcontextprotocol/server-memory"] } },
  { name: "github", label: "GitHub", description: "Issues, PRs y repos. Necesita GITHUB_PERSONAL_ACCESS_TOKEN en env.", config: { command: "npx", args: ["-y", "@modelcontextprotocol/server-github"], env: { GITHUB_PERSONAL_ACCESS_TOKEN: "" } } },
];

export interface McpServerConfig {
  description?: string;
  transport?: "stdio" | "http";
  command?: string; args?: string[]; env?: Record<string, string>;
  url?: string; headers?: Record<string, string>;
  exigirLecturaExplicita?: boolean;
  temasObjetivo?: string[];
}
/** Los MCP generales conservan su comportamiento. Los de empresa se adjuntan al CLI solo si el paso los necesita. */
export function servidoresParaObjetivo(configs: Record<string, McpServerConfig>, texto: string): string[] {
  const normalizar = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const pedido = " " + normalizar(texto) + " ";
  return Object.entries(configs).filter(([nombre, cfg]) => {
    const temas = cfg.temasObjetivo;
    if (!Array.isArray(temas) || !temas.length) return true;
    return [nombre, ...temas].some(t => typeof t === "string" && normalizar(t) && pedido.includes(" " + normalizar(t) + " "));
  }).map(([nombre]) => nombre);
}
export function resolverCabecerasMcp(headers: Record<string, string> | undefined, env: NodeJS.ProcessEnv = process.env): Record<string, string> | undefined {
  if (!headers) return undefined;
  return Object.fromEntries(Object.entries(headers).map(([clave, valor]) => [clave, valor.replace(/\{\{env\.([A-Z_][A-Z0-9_]*)\}\}/g, (_, nombre: string) => {
    const secreto = env[nombre];
    if (!secreto) throw new Error("Falta la variable de entorno " + nombre + " para autenticar el servidor MCP.");
    return secreto;
  })]));
}
export function escrituraHerramientaMcp(annotations:unknown,exigirLecturaExplicita=false):boolean{
  const a=annotations&&typeof annotations==="object"?annotations as {readOnlyHint?:boolean;destructiveHint?:boolean}:undefined;
  return a?.destructiveHint===true||a?.readOnlyHint===false||exigirLecturaExplicita&&a?.readOnlyHint!==true;
}
const RUTA_PUENTE=/(^|[\\/])codex-mcp-proxy\.js$/;
/** Apunta el puente de Codex al de la extensión en ejecución, sin tocar el resto de la configuración. */
export const puenteVigente=(cfg:McpServerConfig,dir:string=__dirname):McpServerConfig=>cfg?.args?.some(a=>RUTA_PUENTE.test(a))?{...cfg,args:cfg.args!.map(a=>RUTA_PUENTE.test(a)?path.join(dir,"codex-mcp-proxy.js"):a)}:cfg;
const esPuenteCodex=(cfg?:McpServerConfig)=>cfg?.args?.some(a=>/(^|[\\/])codex-mcp-proxy\.js$/.test(a))??false;

/** El contenido binario de MCP se guarda solo cuando la tarjeta pide un destino explícito. */
export function imagenDeRespuestaMcp(respuesta: unknown): { bytes: Buffer; extension: string } | undefined {
  const contenido = (respuesta as { content?: unknown[] } | null)?.content;
  if (!Array.isArray(contenido)) return;
  const tipos = { "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp" } as const;
  for (const entrada of contenido) {
    const c = entrada as { type?: string; mimeType?: keyof typeof tipos; data?: unknown } | null;
    const ext = c?.mimeType && Object.hasOwn(tipos, c.mimeType) ? tipos[c.mimeType] : undefined;
    if (c?.type !== "image" || !ext || typeof c.data !== "string" || c.data.length > 28_000_000) continue;
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(c.data)) continue;
    const bytes = Buffer.from(c.data, "base64");
    const cabecera = ext === ".png" ? bytes.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
      : ext === ".jpg" ? bytes.subarray(0,3).equals(Buffer.from("ffd8ff", "hex"))
      : bytes.toString("ascii",0,4) === "RIFF" && bytes.toString("ascii",8,12) === "WEBP";
    if (cabecera) return { bytes, extension: ext };
  }
}

/**
 * Mantiene una conexión viva por servidor MCP (lazy). Lee `pradera.mcpServers`
 * con el mismo formato que usan Kiro / Claude Desktop, así se puede pegar la config.
 */
export class McpManager implements vscode.Disposable {
  private clients = new Map<string, Promise<Client>>();
  constructor(private out: vscode.OutputChannel) {}

  configs(): Record<string, McpServerConfig> {
    const guardados = vscode.workspace.getConfiguration("pradera").get<Record<string, McpServerConfig>>("mcpServers", {});
    // El puente de Codex viaja dentro de la extensión: la ruta guardada queda atada a la versión que lo agregó y deja de existir al actualizar.
    return Object.fromEntries(Object.entries(guardados).map(([nombre, cfg]) => [nombre, puenteVigente(cfg)]));
  }

  async client(name: string): Promise<Client> {
    if (!this.clients.has(name)) this.clients.set(name, this.connect(name).catch(e => { this.clients.delete(name); throw e; }));
    return this.clients.get(name)!;
  }

  private async connect(name: string): Promise<Client> {
    const cfg = this.configs()[name];
    if (!cfg) throw new Error(`Servidor MCP "${name}" no está en pradera.mcpServers`);
    const client = new Client({ name: "pradera", version: "0.1.0" });
    if ((cfg.transport ?? (cfg.url ? "http" : "stdio")) === "http") {
      await client.connect(new StreamableHTTPClientTransport(new URL(cfg.url!), { requestInit: { headers: resolverCabecerasMcp(cfg.headers) } }));
    } else {
      await client.connect(new StdioClientTransport({ command: cfg.command!, args: (cfg.args ?? []).map(a => (a.startsWith("~") ? require("node:os").homedir() + a.slice(1) : a)), env: { ...process.env as Record<string, string>, ...(cfg.env ?? {}) } }));
    }
    this.out.appendLine(`[mcp] conectado a ${name}`);
    return client;
  }

  async call(server: string, tool: string, args: Record<string, unknown>) {
    const c = await this.client(server);
    const res = await c.callTool({ name: tool, arguments: args });
    const content = (res as { content?: Array<{ type: string; text?: string }> }).content ?? [];
    const text = content.filter(x => x.type === "text").map(x => x.text ?? "").join("\n");
    if ((res as { isError?: boolean }).isError) throw new Error(text || `${server}.${tool} devolvió error`);
    return { text, raw: res };
  }

  async listTools(server: string) {
    const c = await this.client(server);
    const config = this.configs()[server], gestionMeta=esPuenteCodex(config);
    // La gestión de Meta exige lectura explícita; un catálogo sin anotaciones puede contener mutaciones.
    return (await c.listTools(undefined,gestionMeta?{timeout:120_000}:undefined)).tools.map(t => ({name:t.name,description:t.description,inputSchema:t.inputSchema,writes:escrituraHerramientaMcp(t.annotations,gestionMeta || config?.exigirLecturaExplicita === true)}));
  }

  /** Lista los servidores configurados; con `probe` se conecta a cada uno y trae sus herramientas reales. */
  async info(probe: boolean): Promise<McpServerInfo[]> {
    return Promise.all(Object.entries(this.configs()).map(async ([name, cfg]): Promise<McpServerInfo> => {
      const transport = (cfg.transport ?? (cfg.url ? "http" : "stdio")) as "stdio" | "http";
      const base: McpServerInfo = { name, transport, target: transport === "http" ? cfg.url ?? "" : [cfg.command, ...(cfg.args ?? [])].join(" "), state: "unknown" };
      if (!probe && !this.clients.has(name)) return base;
      let timer:ReturnType<typeof setTimeout>|undefined;
      try {
        const ms=esPuenteCodex(cfg)?120_000:25_000;
        const tools = await Promise.race([this.listTools(name), new Promise<never>((_, rej) => {timer=setTimeout(()=>rej(new Error(`sin respuesta en ${ms/1000} s`)),ms);})]);
        return { ...base, state: "ok", tools };
      } catch (e) { return { ...base, state: "error", error: (e instanceof Error ? e.message : String(e)).slice(0, 200) }; }
      finally{if(timer)clearTimeout(timer);}
    }));
  }

  /** Agrega o reemplaza un servidor en los ajustes de usuario (mismo JSON que Claude Desktop / Kiro). */
  async addServer(name: string, cfg: McpServerConfig) {
    if (!cfg || typeof cfg !== "object" || (!cfg.command && !cfg.url)) throw new Error('La configuración necesita "command" (stdio) o "url" (http)');
    await this.drop(name);
    await vscode.workspace.getConfiguration("pradera").update("mcpServers", { ...this.configs(), [name]: cfg }, vscode.ConfigurationTarget.Global);
  }
  async removeServer(name: string) {
    await this.drop(name);
    const { [name]: _, ...rest } = this.configs();
    await vscode.workspace.getConfiguration("pradera").update("mcpServers", rest, vscode.ConfigurationTarget.Global);
  }
  private async drop(name: string) { const p = this.clients.get(name); this.clients.delete(name); if (p) await p.then(c => c.close()).catch(() => {}); }

  dispose() { for (const p of this.clients.values()) p.then(c => c.close()).catch(() => {}); this.clients.clear(); }
}
