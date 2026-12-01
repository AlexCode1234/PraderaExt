/**
 * Humo del bundle real: carga dist/extension.js con un doble de `vscode`, corre activate() y revisa
 * que registre comandos, siembre bots/plantillas y abra la base SQLite. `node test/activate.cjs [--llm]`
 * Con --llm hace UNA llamada real a la conexión "claude" (CLI) para probar el canal del chat.
 */
const Module = require("node:module");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");

const root = path.resolve(__dirname, "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-act-"));
class EventEmitter { constructor() { this.ls = []; this.event = l => { this.ls.push(l); return { dispose() {} }; }; } fire(e) { this.ls.forEach(l => l(e)); } }
const commands = new Map(), shown = [];
const say = l => (m, ...r) => { shown.push(`${l}: ${m}`); return Promise.resolve(undefined); };
const vscode = {
  EventEmitter, TreeItem: class { constructor(l) { this.label = l; } }, ThemeIcon: class {}, TreeItemCollapsibleState: { None: 0 }, ViewColumn: { One: 1, Beside: 2 }, ConfigurationTarget: { Global: 1 },
  Uri: { file: p => ({ fsPath: p, toString: () => p }), joinPath: (u, ...s) => ({ fsPath: path.join(u.fsPath, ...s) }), parse: s => ({ fsPath: s }) },
  window: { createOutputChannel: () => ({ appendLine() {}, append() {}, show() {}, dispose() {} }), registerTreeDataProvider: () => ({ dispose() {} }), showInformationMessage: say("info"), showWarningMessage: say("warn"), showErrorMessage: say("error"),
    setStatusBarMessage() {}, state: { focused: false }, createWebviewPanel: () => { throw new Error("sin UI en esta prueba"); } },
  workspace: { workspaceFolders: undefined, getConfiguration: () => ({ get: (k, d) => d, update: async () => {} }), onDidSaveTextDocument: () => ({ dispose() {} }), onDidChangeConfiguration: () => ({ dispose() {} }) },
  commands: { registerCommand: (id, fn) => { commands.set(id, fn); return { dispose() {} }; }, executeCommand: (id, ...a) => commands.get(id)?.(...a) },
  languages: { match: () => 0 },
};
const orig = Module._load;
Module._load = function (req, ...rest) { return req === "vscode" ? vscode : orig.call(this, req, ...rest); };

const mem = new Map([["welcomed", true]]), secrets = new Map();
const ctx = {
  extensionPath: root, extensionUri: vscode.Uri.file(root), globalStorageUri: vscode.Uri.file(path.join(tmp, "storage")), subscriptions: [],
  globalState: { get: (k, d) => (mem.has(k) ? mem.get(k) : d), update: async (k, v) => void mem.set(k, v) },
  secrets: { get: async k => secrets.get(k), store: async (k, v) => void secrets.set(k, v), delete: async k => void secrets.delete(k) },
};

let fails = 0;
const ok = (n, c, x = "") => { console.log(`  ${c ? "ok  " : "FAIL"} ${n} ${c ? "" : x}`); if (!c) fails++; };
(async () => {
  const ext = require(path.join(root, "dist", "extension.js"));
  await ext.activate(ctx);
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const declared = pkg.contributes.commands.map(c => c.command);
  ok("activate() termina", true);
  ok("todos los comandos declarados están registrados", declared.every(c => commands.has(c)), declared.filter(c => !commands.has(c)).join(","));
  ok("siembra a Lia y Homura", JSON.stringify(mem.get("bots").map(b => [b.name, b.kind])) === '[["Lia","samoyedo"],["Homura","gata"]]', JSON.stringify(mem.get("bots")));
  ok("siembra las plantillas de fábrica", mem.get("templates").length === fs.readdirSync(path.join(root, "templates")).length, String(mem.get("templates").length));
  ok("los modelos de los 3 tipos existen en el paquete", ["samoyedo", "gata", "robot", "scene"].every(m => fs.existsSync(path.join(root, "media", "models", m + ".glb"))));
  ok("sql-wasm.wasm está junto al bundle", fs.existsSync(path.join(root, "dist", "sql-wasm.wasm")));
  await ext.deactivate();
  ok("la memoria SQLite quedó en disco", fs.existsSync(path.join(tmp, "storage", "pradera.sqlite")) && fs.statSync(path.join(tmp, "storage", "pradera.sqlite")).size > 1000);
  await commands.get("pradera.detectEngines")();
  const det = shown.at(-1) ?? "";
  console.log("  conexiones:", det.replace(/^info: /, ""));
  ok("detecta conexiones CLI", /Claude Code/.test(det) && /Codex/.test(det));
  if (process.argv.includes("--llm")) {
    // el runner/conexiones no se exportan del bundle: se prueba el mismo canal que usa el chat
    const { spawn } = require("node:child_process");
    const out = await new Promise((res, rej) => {
      const c = spawn("claude", ["-p", "--output-format", "json"], { shell: process.platform === "win32", windowsHide: true });
      let o = "", e = ""; c.stdout.on("data", d => (o += d)); c.stderr.on("data", d => (e += d));
      c.on("close", code => (code === 0 ? res(o) : rej(new Error(e || o)))); c.on("error", rej);
      c.stdin.end('Responde exactamente con este bloque y nada más:\n```memory\n- prueba ok\n```');
    });
    const text = JSON.parse(out).result ?? "";
    ok("claude CLI responde por stdin (canal del chat)", /prueba ok/.test(text), text.slice(0, 200));
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? `\n${fails} fallas` : "\ntodo ok");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
