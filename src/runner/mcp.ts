import * as vscode from "vscode";
import * as path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { McpServerInfo, McpPreset } from "../types";

/** Servidores listos para agregar con un click (paquetes públicos; se descargan con npx la primera vez). */
export const MCP_PRESETS: McpPreset[] = [
  {name:"meta-social",label:"Meta Social oficial (Codex)",description:"Gestiona apps y revisiones con el cliente oficial de Codex instalado y autorizado. El puente no llama a modelos ni lee tokens. Publicar videos usa las cuentas de Conectores.",config:{command:"node",args:[path.join(__dirname,"codex-mcp-proxy.js"),"meta-social"]}},
  { name: "elevenlabs", label: "ElevenLabs oficial (OAuth)", description: "Servicio MCP oficial alojado de ElevenLabs. Autoriza tu cuenta y consulta su catálogo real. La generación puede consumir créditos.", config: { command: "npx", args: ["-y", "mcp-remote", "https://api.elevenlabs.io/v1/mcp"] } },
  { name: "navegador", label: "Navegador (Playwright)", description: "Abre páginas reales, hace click, llena formularios y extrae datos de sitios con login o JavaScript.", config: { command: "npx", args: ["-y", "@playwright/mcp@latest"] } },
  { name: "higgsfield", label: "Higgsfield (imagen y video) · sin tope de gasto", description: "SIN TOPE NI MEDICIÓN DE GASTO: lo que se genere por aquí cobra en tu cuenta de Higgsfield y no pasa por los topes de clips y de dinero de Pradera ni aparece en el gasto de la corrida o de la marca. Para plantillas usa la tarjeta «Clip de video (Higgsfield)», que sí mide y limita. Genera y analiza imágenes y videos con los modelos de Higgsfield. Necesita cuenta y autorización OAuth al conectarse.", config: { command: "npx", args: ["-y", "mcp-remote", "https://mcp.higgsfield.ai/mcp"] } },
  { name: "archivos", label: "Archivos", description: "Lee y escribe archivos dentro de las carpetas que le permitas (edita la ruta).", config: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "~/Documents"] } },
  { name: "workiq", label: "Microsoft 365 (Work IQ)", description: "Consulta información del trabajo, incluidos correo de Outlook y Teams, según la licencia y los permisos de tu organización. Puede tener costo de uso.", config: { command: "npx", args: ["-y", "@microsoft/workiq", "mcp"] } },
  { name: "memoria", label: "Memoria (grafo)", description: "Grafo de conocimiento persistente para que los flujos recuerden entidades y relaciones.", config: { command: "npx", args: ["-y", "@modelcontextprotocol/server-memory"] } },
  { name: "github", label: "GitHub", description: "Issues, PRs y repos. Necesita GITHUB_PERSONAL_ACCESS_TOKEN en env.", config: { command: "npx", args: ["-y", "@modelcontextprotocol/server-github"], env: { GITHUB_PERSONAL_ACCESS_TOKEN: "" } } },
];

export interface McpServerConfig {
  description?: string;
  transport?: "stdio" | "http";
  command?: string; args?: string[]; env?: Record<string, string>;
  url?: string; headers?: Record<string, string>;
}
export function escrituraHerramientaMcp(annotations:unknown,exigirLecturaExplicita=false):boolean{
  const a=annotations&&typeof annotations==="object"?annotations as {readOnlyHint?:boolean;destructiveHint?:boolean}:undefined;
  return a?.destructiveHint===true||a?.readOnlyHint===false||exigirLecturaExplicita&&a?.readOnlyHint!==true;
}
const RUTA_PUENTE=/(^|[\\/])codex-mcp-proxy\.js$/;
/** Apunta el puente de Codex al de la extensión en ejecución, sin tocar el resto de la configuración. */
export const puenteVigente=(cfg:McpServerConfig,dir:string=__dirname):McpServerConfig=>cfg?.args?.some(a=>RUTA_PUENTE.test(a))?{...cfg,args:cfg.args!.map(a=>RUTA_PUENTE.test(a)?path.join(dir,"codex-mcp-proxy.js"):a)}:cfg;
const esPuenteCodex=(cfg?:McpServerConfig)=>cfg?.args?.some(a=>/(^|[\\/])codex-mcp-proxy\.js$/.test(a))??false;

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
      await client.connect(new StreamableHTTPClientTransport(new URL(cfg.url!), { requestInit: { headers: cfg.headers } }));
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
    const gestionMeta=esPuenteCodex(this.configs()[server]);
    // La gestión de Meta exige lectura explícita; un catálogo sin anotaciones puede contener mutaciones.
    return (await c.listTools(undefined,gestionMeta?{timeout:120_000}:undefined)).tools.map(t => ({name:t.name,description:t.description,inputSchema:t.inputSchema,writes:escrituraHerramientaMcp(t.annotations,gestionMeta)}));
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
