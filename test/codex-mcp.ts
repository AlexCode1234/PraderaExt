import { strict as a } from "node:assert";
import { test } from "node:test";
import { EventEmitter } from "node:events";
import { PassThrough, Writable } from "node:stream";
import { CodexMcpClient, CodexMcpUncertainError, resolverCodexCli } from "../src/runner/codexMcp";

type Handler = (message: Record<string, any>, child: FakeChild) => void;
class FakeChild extends EventEmitter {
  readonly stdout = new PassThrough();
  readonly stderr = new PassThrough();
  readonly stdin: Writable;
  killed = false;
  constructor(handler: Handler) {
    super();
    this.stdin = new Writable({ write: (chunk, _encoding, done) => {
      for (const line of String(chunk).split("\n").filter(Boolean)) handler(JSON.parse(line), this);
      done();
    } });
  }
  reply(id: string | number, result: unknown) { this.stdout.write(`${JSON.stringify({ id, result })}\n`); }
  serverRequest(id: string, method: string, params: unknown = {}) { this.stdout.write(`${JSON.stringify({ id, method, params })}\n`); }
  kill() { this.killed = true; this.emit("exit", 0, null); return true; }
}

const tool = {
  name: "devtools_list_apps", title: "List apps", description: "Read apps", inputSchema: { type: "object", properties: { query: { type: "string" } } },
  outputSchema: { type: "object", properties: { apps: { type: "array" } } },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};

function fixture(options: { noCallReply?: boolean; server?: string; onInit?: (child: FakeChild) => void } = {}) {
  const methods: Record<string, Record<string, any>[]> = {}, callBodies: Record<string, any>[] = [], approvals: Record<string, any>[] = [];
  const httpOrigin = "https://meta.example";
  const child = new FakeChild((message, self) => {
    if (message.method) {
      (methods[message.method] ??= []).push(message.params ?? {});
      if (message.method === "initialize") { options.onInit?.(self); self.reply(message.id, { userAgent: "codex-test" }); }
      else if (message.method === "thread/start") self.reply(message.id, { thread: { id: "thread-ephemeral", ephemeral: true } });
      else if (message.method === "mcpServerStatus/list") {
        const page = message.params?.cursor ? { data: [{ name: options.server ?? "meta", httpOrigin, runtimeStatus: "connected", authStatus: "oAuth", tools: { [tool.name]: tool } }], nextCursor: null }
          : { data: [{ name: "other", httpOrigin: "https://other.example", tools: {} }], nextCursor: "page-2" };
        self.reply(message.id, page);
      } else if (message.method === "mcpServer/tool/call") {
        callBodies.push(message.params);
        if (!options.noCallReply) self.reply(message.id, { content: [{ type: "text", text: "private tool output" }], structuredContent: { ok: true } });
      }
    } else if (message.id !== undefined) approvals.push(message);
  });
  const logs: string[] = [];
  const client = new CodexMcpClient({
    server: options.server ?? "meta", url: "https://meta.example/mcp", command: "C:\\Program Files\\Codex\\codex.exe", args: ["--config", "mcp_servers.meta=true"],
    timeoutMs: options.noCallReply ? 100 : 5_000, log: message => logs.push(message),
    spawn: (() => child) as any,
  });
  return { client, child, methods, callBodies, approvals, logs };
}

test("Codex app-server inicia sin turn y lista/calla solo tools del servidor elegido preservando schema", async () => {
  const f = fixture();
  const launch: Record<string, unknown>[] = [];
  // Read-only fixture checks the command is invoked as argv, with shell disabled and hidden on Windows.
  const child = f.child;
  const client = new CodexMcpClient({
    server: "meta", url: "https://meta.example/mcp", command: "C:\\Program Files\\Codex\\codex.exe", args: ["--config", "mcp_servers.meta=true"], cwd: "C:\\proyecto",
    spawn: ((command: string, args: string[], opts: Record<string, unknown>) => { launch.push({ command, args, opts }); return child; }) as any,
  });
  const started = await client.start();
  a.deepEqual(started, { threadId: "thread-ephemeral" });
  const listed = await client.listTools();
  a.deepEqual(listed, { tools: [tool] });
  const called = await client.callTool({ name: tool.name, arguments: { query: "top-secret-input" } });
  a.deepEqual(called, { content: [{ type: "text", text: "private tool output" }], structuredContent: { ok: true } });
  a.equal(launch[0].command, "C:\\Program Files\\Codex\\codex.exe");
  a.deepEqual(launch[0].args, ["app-server", "--config", "mcp_servers.meta=true"]);
  a.equal((launch[0].opts as any).shell, false); a.equal((launch[0].opts as any).windowsHide, true);
  a.deepEqual(Object.keys(f.methods), ["initialize", "initialized", "thread/start", "mcpServerStatus/list", "mcpServer/tool/call"]);
  a.equal(f.methods["thread/start"][0].ephemeral, true);
  a.equal(f.methods["thread/start"][0].sandbox, "read-only");
  a.equal(f.methods["thread/start"][0].cwd, "C:\\proyecto");
  a.equal(f.methods["turn/start"], undefined);
  a.deepEqual(listed.tools[0].annotations, tool.annotations);
  a.deepEqual(listed.tools[0].outputSchema, tool.outputSchema);
  a.equal(child.killed, false);
  await client.close();
  a.equal(child.killed, true);
});

test("callTool manda threadId, servidor, herramienta y argumentos al RPC oficial", async () => {
  let call: Record<string, any> | undefined;
  const child = new FakeChild((message, self) => {
    if (!message.method) return;
    if (message.method === "initialize") self.reply(message.id, {});
    if (message.method === "thread/start") self.reply(message.id, { thread: { id: "thread-1", ephemeral: true } });
    if (message.method === "mcpServerStatus/list") self.reply(message.id, { data: [{ name: "meta", httpOrigin: "https://meta.example", runtimeStatus: "connected", authStatus: "oAuth", tools: { [tool.name]: tool } }], nextCursor: null });
    if (message.method === "mcpServer/tool/call") { call = message.params; self.reply(message.id, { content: [] }); }
  });
  const client = new CodexMcpClient({ server: "meta", url: "https://meta.example/mcp", command: "codex", spawn: (() => child) as any });
  await client.callTool({ name: tool.name, arguments: { app_id: "123" } });
  a.deepEqual(call, { threadId: "thread-1", server: "meta", tool: tool.name, arguments: { app_id: "123" } });
  await client.close();
});

test("rechaza tool fuera del catálogo y nombre de servidor inválido sin llamar herramientas", async () => {
  const f = fixture();
  await f.client.start();
  await a.rejects(f.client.callTool({ name: "devtools_delete_all" }), /no pertenece al servidor/);
  a.equal(f.callBodies.length, 0);
  await f.client.close();
  let spawn = 0;
  a.throws(() => new CodexMcpClient({ server: "../arbitrary", command: "codex", spawn: (() => { spawn++; return f.child; }) as any }), /nombre.*no es válido/);
  a.equal(spawn, 0);
});

test("verifica el origen HTTPS configurado y no acepta URL fuera de scope", async () => {
  const child = new FakeChild((message, self) => {
    if (message.method === "initialize") self.reply(message.id, {});
    if (message.method === "thread/start") self.reply(message.id, { thread: { id: "thread-1", ephemeral: true } });
    if (message.method === "mcpServerStatus/list") self.reply(message.id, { data: [{ name: "meta", httpOrigin: "https://meta.example", runtimeStatus: "connected", authStatus: "oAuth", tools: { [tool.name]: tool } }], nextCursor: null });
  });
  const client = new CodexMcpClient({ server: "meta", url: "https://attacker.example/mcp", command: "codex", spawn: (() => child) as any });
  await a.rejects(client.listTools(), /no coincide/);
  await client.close();
  a.throws(() => new CodexMcpClient({ server: "meta", url: "http://meta.example/mcp", command: "codex", spawn: (() => child) as any }), /debe ser HTTPS/);
  a.throws(() => new CodexMcpClient({ server: "meta", command: "codex", spawn: (() => child) as any } as any), /URL MCP esperada no es válida/);
});

test("espera la transición starting y no trata catálogo vacío como conexión lista", async () => {
  let listings = 0, waited = 0;
  const child = new FakeChild((message, self) => {
    if (!message.method) return;
    if (message.method === "initialize") self.reply(message.id, {});
    if (message.method === "thread/start") self.reply(message.id, { thread: { id: "thread-1", ephemeral: true } });
    if (message.method === "mcpServerStatus/list") {
      listings++;
      self.reply(message.id, { data: [{ name: "meta", httpOrigin: "https://meta.example", runtimeStatus: listings === 1 ? "starting" : "connected", authStatus: "oAuth", tools: listings === 1 ? {} : { [tool.name]: tool } }], nextCursor: null });
    }
  });
  const client = new CodexMcpClient({ server: "meta", url: "https://meta.example/mcp", command: "codex", wait: async ms => { waited += ms; }, spawn: (() => child) as any });
  a.deepEqual(await client.listTools(), { tools: [tool] });
  a.equal(listings, 2); a.equal(waited, 250);
  await client.close();

  const empty = new FakeChild((message, self) => {
    if (message.method === "initialize") self.reply(message.id, {});
    if (message.method === "thread/start") self.reply(message.id, { thread: { id: "thread-2", ephemeral: true } });
    if (message.method === "mcpServerStatus/list") self.reply(message.id, { data: [{ name: "meta", httpOrigin: "https://meta.example", runtimeStatus: "connected", authStatus: "oAuth", tools: {} }], nextCursor: null });
  });
  const emptyClient = new CodexMcpClient({ server: "meta", url: "https://meta.example/mcp", command: "codex", spawn: (() => empty) as any });
  await a.rejects(emptyClient.listTools(), /catálogo vacío/);
  await emptyClient.close();
});

test("niega aprobaciones compatibles y rechaza requests no implementados", async () => {
  const f = fixture({ onInit: child => {
    child.serverRequest("approval-1", "item/commandExecution/requestApproval", { command: "never echo args" });
    child.serverRequest("legacy-1", "applyPatchApproval", {});
    child.serverRequest("permissions-1", "item/permissions/requestApproval", {});
  } });
  await f.client.start();
  const byId = new Map(f.approvals.map(record => [record.id, record]));
  a.deepEqual(byId.get("approval-1")?.result, { decision: "decline" });
  a.deepEqual(byId.get("legacy-1")?.result, { decision: "abort" });
  a.equal(byId.get("permissions-1")?.error?.code, -32000);
  await f.client.close();
});

test("un timeout de tool cierra transporte y marca resultado incierto sin reintentar", async () => {
  const f = fixture({ noCallReply: true });
  await f.client.start();
  await a.rejects(f.client.callTool({ name: tool.name, arguments: { value: "write" } }), (error: any) => error instanceof CodexMcpUncertainError && error.uncertain === true);
  a.equal(f.callBodies.length, 1);
  a.equal(f.child.killed, true);
  await a.rejects(f.client.callTool({ name: tool.name }), /cerrado/);
});

test("resolver elige codex.exe o resuelve shim npm a node + entrypoint, sin shell", () => {
  const win = resolverCodexCli({ platform: "win32", pathValue: "C:\\npm;C:\\codex", exists: file => file === "C:\\codex\\codex.exe" });
  a.deepEqual(win, { command: "C:\\codex\\codex.exe", args: [] });
  const files = new Set(["C:\\npm\\codex.cmd", "C:\\npm\\node_modules\\@openai\\codex\\bin\\codex.js", "C:\\node\\node.exe"]);
  const shim = resolverCodexCli({ platform: "win32", pathValue: "C:\\npm;C:\\node", exists: file => files.has(file), readFile: () => '"%~dp0\\node_modules\\@openai\\codex\\bin\\codex.js" %*' });
  a.deepEqual(shim, { command: "C:\\node\\node.exe", args: ["C:\\npm\\node_modules\\@openai\\codex\\bin\\codex.js"] });
});
