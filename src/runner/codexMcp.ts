import { spawn as nodeSpawn, type ChildProcessWithoutNullStreams, type SpawnOptions } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

type RpcMessage = { jsonrpc?: string; id?: string | number; method?: string; params?: unknown; result?: unknown; error?: { code?: number; message?: string; data?: unknown } };
type RpcResponse = { jsonrpc: "2.0"; id: string | number; result?: unknown; error?: { code: number; message: string } };
type CodexTool = { name: string; title?: string; description?: string; inputSchema: unknown; outputSchema?: unknown; annotations?: unknown; icons?: unknown[]; _meta?: unknown };
export type CodexCommand = { command: string; args: string[] };
type StreamLike = { on(event: string, handler: (...args: any[]) => void): unknown; write(data: string): boolean; end?(): void };
type CodexChild = { stdin: StreamLike; stdout: StreamLike; stderr: StreamLike; on(event: string, handler: (...args: any[]) => void): unknown; kill(): boolean };
type RpcTransport = { request(method: string, params?: unknown, timeoutMs?: number): Promise<unknown>; notify(method: string, params?: unknown): void; close(): void };
export type CodexMcpOptions = {
  /** Nombre exacto del servidor MCP configurado en el estado oficial de Codex. */
  server: string;
  /** URL esperada del servidor. Se compara por origen con el endpoint que reporta Codex; nunca se usa como destino directo. */
  url: string;
  cwd?: string;
  /** Override útil para instalaciones administradas y pruebas; el default resuelve el ejecutable oficial Codex. */
  command?: string;
  /** Argumentos extra del app-server, como configuración aislada. Se pasan como argv, sin shell. */
  args?: string[];
  timeoutMs?: number;
  log?: (message: string) => void;
  spawn?: (command: string, args: string[], options: SpawnOptions) => CodexChild;
  rpc?: RpcTransport;
  resolveCommand?: () => CodexCommand;
  wait?: (ms: number) => Promise<void>;
};

const DECISION_APPROVAL_METHODS = new Set(["item/commandExecution/requestApproval", "item/fileChange/requestApproval"]);
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const MAX_LINE = 8 * 1024 * 1024;

export class CodexMcpUncertainError extends Error {
  readonly uncertain = true;
  constructor(method: string) {
    super(method === "mcpServer/tool/call"
      ? "La llamada MCP superó el tiempo y su resultado es incierto; Codex cerró el transporte y no reintentó la operación."
      : `Codex app-server excedió el tiempo al solicitar ${method}; el transporte se cerró.`);
    this.name = "CodexMcpUncertainError";
  }
}

function errorText(code: unknown) {
  return typeof code === "number" && Number.isFinite(code) ? `Codex app-server RPC error (${code}).` : "Codex app-server RPC error.";
}

function response(id: string | number, result: unknown): RpcResponse { return { jsonrpc: "2.0", id, result }; }
function rpcError(id: string | number, code: number, message: string): RpcResponse { return { jsonrpc: "2.0", id, error: { code, message } }; }

/** Selecciona un ejecutable Codex real de PATH; en Windows también resuelve el shim npm a node + codex.js. */
export function resolverCodexCli(input: {
  platform?: string; pathValue?: string; exists?: (file: string) => boolean; readFile?: (file: string) => string;
} = {}): CodexCommand {
  const platform = input.platform ?? process.platform, windows = platform === "win32";
  const p = windows ? path.win32 : path.posix, delim = windows ? ";" : ":";
  const dirs = (input.pathValue ?? process.env.PATH ?? "").split(delim).map(x => x.trim().replace(/^"|"$/g, "")).filter(Boolean);
  const exists = input.exists ?? existsSync;
  const read = input.readFile ?? (file => readFileSync(file, "utf8"));
  for (const dir of dirs) {
    const candidates = windows ? [p.join(dir, "codex.exe"), p.join(dir, "codex")] : [p.join(dir, "codex")];
    for (const command of candidates) if (exists(command)) return { command, args: [] };
  }
  if (windows) {
    for (const dir of dirs) {
      const shim = p.join(dir, "codex.cmd");
      if (!exists(shim)) continue;
      const likely = [
        p.join(dir, "node_modules", "@openai", "codex", "bin", "codex.js"),
        p.join(dir, "node_modules", "@openai", "codex", "bin", "codex.mjs"),
      ];
      let script = likely.find(exists);
      if (!script) {
        const source = read(shim);
        const ref = /(?:%~dp0|%dp0%)([^"%\r\n]*?\.m?js)/i.exec(source)?.[1];
        if (ref) { const candidate = p.normalize(p.join(dir, ref.replace(/^[/\\]/, ""))); if (exists(candidate)) script = candidate; }
      }
      if (!script) continue;
      const node = dirs.map(d => p.join(d, "node.exe")).find(exists) ?? "node.exe";
      return { command: node, args: [script] };
    }
  }
  throw new Error("No encontré el ejecutable oficial Codex CLI en PATH. Instálalo o proporciona command explícitamente.");
}

class JsonLinesRpc implements RpcTransport {
  private buffer = "";
  private nextId = 0;
  private pending = new Map<string | number, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private closed = false;

  constructor(private child: CodexChild, private timeoutMs: number, private log?: (message: string) => void) {
    child.stdout.on("data", (chunk: Buffer | string) => this.consume(String(chunk)));
    child.on("error", () => this.failAll(new Error("No se pudo iniciar Codex app-server.")));
    child.on("exit", () => this.failAll(new Error("Codex app-server terminó la conexión.")));
    child.on("close", () => this.failAll(new Error("Codex app-server cerró la conexión.")));
  }

  private consume(chunk: string) {
    this.buffer += chunk;
    if (this.buffer.length > MAX_LINE && !this.buffer.includes("\n")) { this.failAll(new Error("Codex app-server envió una línea JSON demasiado grande.")); this.close(); return; }
    let end: number;
    while ((end = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, end).trim(); this.buffer = this.buffer.slice(end + 1);
      if (!line) continue;
      if (line.length > MAX_LINE) { this.failAll(new Error("Codex app-server envió una línea JSON demasiado grande.")); this.close(); return; }
      let msg: RpcMessage;
      try { msg = JSON.parse(line) as RpcMessage; }
      catch { this.failAll(new Error("Codex app-server envió JSON inválido.")); this.close(); return; }
      this.receive(msg);
    }
  }

  private receive(msg: RpcMessage) {
    // Codex app-server omite `jsonrpc` en sus mensajes JSONL nativos.
    if (msg.jsonrpc !== undefined && msg.jsonrpc !== "2.0") return;
    if (msg.method && msg.id !== undefined) { this.handleServerRequest(msg); return; }
    if (msg.id === undefined) return; // notificaciones: no contienen un resultado para el cliente
    const pending = this.pending.get(msg.id);
    if (!pending) return;
    clearTimeout(pending.timer); this.pending.delete(msg.id);
    if (msg.error) pending.reject(new Error(errorText(msg.error.code)));
    else pending.resolve(msg.result);
  }

  private handleServerRequest(msg: RpcMessage) {
    if (msg.id === undefined) return;
    // Codex can ask for approvals even though this client never starts a turn. Deny supported approval requests; reject all other unsupported requests.
    if (DECISION_APPROVAL_METHODS.has(msg.method ?? "")) {
      this.send(response(msg.id, { decision: "decline" }));
      this.log?.("Codex MCP rechazó una solicitud de aprobación no atendida.");
      return;
    }
    if (msg.method === "applyPatchApproval" || msg.method === "execCommandApproval") {
      this.send(response(msg.id, { decision: "abort" }));
      this.log?.("Codex MCP rechazó una solicitud de aprobación no atendida.");
      return;
    }
    if (msg.method === "mcpServer/elicitation/request") {
      this.send(response(msg.id, { action: "decline", content: null, _meta: null }));
      this.log?.("Codex MCP rechazó una solicitud de datos no atendida.");
      return;
    }
    this.send(rpcError(msg.id, -32000, "Pradera no puede autorizar esta solicitud entrante."));
    this.log?.("Codex MCP rechazó una solicitud entrante no soportada.");
  }

  private send(msg: RpcResponse | Record<string, unknown>) {
    if (this.closed) throw new Error("Codex app-server ya está cerrado.");
    this.child.stdin.write(`${JSON.stringify(msg)}\n`);
  }

  request(method: string, params?: unknown, timeoutMs = this.timeoutMs): Promise<unknown> {
    if (this.closed) return Promise.reject(new Error("Codex app-server ya está cerrado."));
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new CodexMcpUncertainError(method));
        this.close();
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try { this.send({ jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) }); }
      catch (error) { clearTimeout(timer); this.pending.delete(id); reject(error); }
    });
  }

  notify(method: string, params?: unknown) {
    this.send({ jsonrpc: "2.0", method, ...(params === undefined ? {} : { params }) });
  }

  private failAll(error: Error) {
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(error); }
    this.pending.clear();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.failAll(new Error("Codex app-server se cerró."));
    try { this.child.stdin.end?.(); } catch { /* el proceso ya terminó */ }
    try { this.child.kill(); } catch { /* el proceso ya terminó */ }
  }
}

function object(value: unknown): Record<string, any> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : undefined;
}

function safeUrlOrigin(value: string): string {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("La URL MCP esperada no es válida."); }
  if (url.protocol !== "https:" || url.username || url.password || url.hash) throw new Error("La URL MCP esperada debe ser HTTPS y no llevar credenciales ni fragmento.");
  return url.origin;
}

function safeArguments(value: unknown): Record<string, unknown> {
  if (value === undefined) return {};
  const record = object(value);
  if (!record || Object.getPrototypeOf(record) !== Object.prototype) throw new Error("Los argumentos MCP deben ser un objeto JSON.");
  let cloned: unknown;
  try { cloned = JSON.parse(JSON.stringify(record)); } catch { throw new Error("Los argumentos MCP deben contener solo valores JSON."); }
  if (!object(cloned)) throw new Error("Los argumentos MCP deben ser un objeto JSON.");
  return cloned as Record<string, unknown>;
}

export class CodexMcpClient {
  private rpc: RpcTransport;
  private threadId?: string;
  private tools = new Map<string, CodexTool>();
  private closed = false;
  private starting?: Promise<void>;
  private readonly server: string;
  private readonly timeoutMs: number;
  private readonly expectedOrigin?: string;

  constructor(private options: CodexMcpOptions) {
    this.server = (options.server ?? "").trim();
    if (!SAFE_NAME.test(this.server)) throw new Error("El nombre del servidor MCP no es válido.");
    this.timeoutMs = Math.max(100, Math.min(120_000, Math.floor(options.timeoutMs ?? 30_000)));
    this.expectedOrigin = safeUrlOrigin(options.url);
    if (options.rpc) this.rpc = options.rpc;
    else {
      const resolved = options.command ? { command: options.command, args: [] } : (options.resolveCommand ?? (() => resolverCodexCli()))();
      const commandArgs = [...resolved.args, "app-server", ...(options.args ?? [])];
      const spawn = options.spawn ?? ((command, args, config) => nodeSpawn(command, args, config) as unknown as CodexChild);
      const child = spawn(resolved.command, commandArgs, {
        cwd: options.cwd ?? process.cwd(), shell: false, windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
      });
      // stderr is consumed but never retained or printed: it may include endpoint or auth diagnostics.
      child.stderr.on("data", () => undefined);
      this.rpc = new JsonLinesRpc(child, this.timeoutMs, options.log);
    }
  }

  async start(): Promise<{ threadId: string }> {
    if (this.closed) throw new Error("Codex MCP ya está cerrado.");
    if (this.threadId) return { threadId: this.threadId };
    if (!this.starting) this.starting = this.startOnce().catch(error => { this.close(); throw error; });
    await this.starting;
    return { threadId: this.threadId! };
  }

  private async startOnce() {
    await this.rpc.request("initialize", {
      clientInfo: { name: "pradera", title: "Pradera", version: "0.35.2" },
      capabilities: { experimentalApi: false, requestAttestation: false },
    }, this.timeoutMs);
    this.rpc.notify("initialized");
    const started = object(await this.rpc.request("thread/start", {
      cwd: this.options.cwd ?? process.cwd(), ephemeral: true, sandbox: "read-only",
    }, this.timeoutMs));
    const thread = object(started?.thread);
    if (thread?.ephemeral !== true || typeof thread.id !== "string" || !thread.id) throw new Error("Codex no confirmó un hilo MCP efímero válido.");
    this.threadId = thread.id;
    this.options.log?.("Codex app-server listo con hilo efímero y sandbox local de solo lectura.");
  }

  private async serverStatus() {
    await this.start();
    const wait = this.options.wait ?? (ms => new Promise(resolve => setTimeout(resolve, ms)));
    for (let attempt = 0; attempt < 8; attempt++) {
      let cursor: string | undefined, pages = 0;
      const found: Record<string, any>[] = [];
      do {
        const page = object(await this.rpc.request("mcpServerStatus/list", {
          threadId: this.threadId, limit: 100, detail: "full", ...(cursor ? { cursor } : {}),
        }, this.timeoutMs));
        if (!Array.isArray(page?.data)) throw new Error("Codex no devolvió el catálogo MCP esperado.");
        for (const server of page.data) { const value = object(server); if (value?.name === this.server) found.push(value); }
        cursor = typeof page.nextCursor === "string" && page.nextCursor ? page.nextCursor : undefined;
        pages++;
        if (pages > 20) throw new Error("El catálogo MCP de Codex excedió el límite de páginas.");
      } while (cursor);
      if (found.length > 1) throw new Error("El nombre del servidor MCP no identifica una única configuración de Codex.");
      const selected = found[0];
      if (!selected) throw new Error("El servidor MCP solicitado no está configurado en Codex.");
      if (selected.httpOrigin !== this.expectedOrigin) throw new Error("El origen HTTPS del servidor MCP no coincide con el esperado.");
      if (selected.runtimeStatus === "starting" || selected.runtimeStatus === "notStarted") {
        if (attempt < 7) { await wait(250); continue; }
        throw new Error("El servidor MCP sigue iniciándose; espera y vuelve a intentar.");
      }
      if (selected.runtimeStatus !== "connected") {
        if (selected.runtimeStatus === "authenticationRequired" || selected.authStatus === "notLoggedIn") throw new Error("El servidor MCP requiere iniciar sesión en Codex.");
        throw new Error("El servidor MCP no está conectado en Codex.");
      }
      if (selected.toolsError) throw new Error("Codex no pudo listar las herramientas del servidor MCP; revisa la configuración y autenticación.");
      if (!object(selected.tools) || Object.keys(selected.tools).length === 0) throw new Error("Codex devolvió un catálogo vacío; no se puede confirmar que el servidor MCP esté listo.");
      return selected;
    }
    throw new Error("El servidor MCP no quedó listo en Codex.");
  }

  async listTools(): Promise<{ tools: CodexTool[] }> {
    const selected = await this.serverStatus();
    const raw = object(selected.tools) ?? {};
    const tools: CodexTool[] = Object.values(raw).map(value => object(value)).filter((value): value is Record<string, any> => !!value && typeof value.name === "string" && !!object(value.inputSchema))
      .map(value => ({ ...value, name: value.name, inputSchema: value.inputSchema } as CodexTool))
      .sort((a, b) => a.name.localeCompare(b.name));
    this.tools = new Map(tools.map(tool => [tool.name, tool]));
    return { tools };
  }

  async callTool(input: { name: string; arguments?: Record<string, unknown> }): Promise<unknown> {
    await this.start();
    if (typeof input?.name !== "string" || !input.name || input.name.length > 256) throw new Error("El nombre de la herramienta MCP no es válido.");
    if (!this.tools.has(input.name)) await this.listTools();
    if (!this.tools.has(input.name)) throw new Error("La herramienta MCP no pertenece al servidor seleccionado.");
    const args = safeArguments(input.arguments);
    try {
      return await this.rpc.request("mcpServer/tool/call", {
        threadId: this.threadId, server: this.server, tool: input.name, arguments: args,
      }, this.timeoutMs);
    } catch (error) {
      if (error instanceof CodexMcpUncertainError) this.close();
      throw error;
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.rpc.close();
    this.threadId = undefined;
    this.tools.clear();
    this.options.log?.("Codex app-server cerrado.");
  }
}

export function crearClienteCodex(options: CodexMcpOptions): CodexMcpClient {
  return new CodexMcpClient(options);
}
