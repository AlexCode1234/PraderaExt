// Prueba real del disparador «Webhook», de punta a punta y fuera del IDE:  node scripts/probar-webhook.mjs
// Levanta el motor con el doble de vscode, registra un bot con la plantilla de fábrica «webhook-a-tabla», hace POST reales
// a http://127.0.0.1:<puerto>/hook/<bot>/<flujo> y muestra las filas que quedaron en SQLite y el historial de ejecuciones.
import { build } from "esbuild";
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs/promises";
import os from "node:os";

const out = path.resolve("test/.out/webhook-probar.cjs");
await build({
  stdin: { contents: 'export { FlowRunner } from "./src/runner/engine"; export { Databases } from "./src/runner/db"; export { Store } from "./src/store"; export { validateFlow } from "./src/agent/contract"; export { config, shown } from "./test/vscode-stub";', resolveDir: process.cwd(), loader: "ts" },
  bundle: true, platform: "node", format: "cjs", outfile: out, logLevel: "error", alias: { vscode: "./test/vscode-stub.ts" }, external: ["pg-native", "cloudflare:sockets"],
});
const { FlowRunner, Databases, Store, validateFlow, config, shown } = createRequire(import.meta.url)(out);

const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pradera-webhook-"));
const mem = new Map(), sec = new Map();
const ctx = { globalStorageUri: { fsPath: dir }, globalState: { get: (k, d) => (mem.has(k) ? mem.get(k) : d), update: async (k, v) => void mem.set(k, v) }, secrets: { get: async k => sec.get(k), store: async (k, v) => void sec.set(k, v), delete: async k => void sec.delete(k) } };
config["webhook.port"] = Number(process.argv[2]) || 0;         // 0 = un puerto libre; pasa un número para probar uno fijo (p. ej. 5678)

const tpl = JSON.parse(await fs.readFile("templates/webhook-a-tabla.flow.json", "utf8"));
console.log("plantilla:", tpl.name, "· validación:", validateFlow(tpl) ?? "ok");
const store = new Store(ctx);
await store.saveTemplates([tpl]);
const bot = await store.addBot({ kind: "robot", name: "Bolt", template: { id: tpl.id, version: tpl.version } });
const dbs = new Databases(ctx, path.resolve("node_modules/sql.js/dist"));
const log = [];
const runner = new FlowRunner(store, { run: async () => "" }, { appendLine: l => log.push(l), append: () => {}, show: () => {} }, dir, undefined, dbs, { autoPoll: false });
await runner.hooksReady;

const info = runner.webhookInfo(), url = info.hooks[bot.id][0].url, token = await store.webhookToken(bot.id);
console.log(`servidor: escuchando=${info.listening} · ${url.replace(bot.id, "<bot>")} · token de ${token.length} caracteres (no se muestra)`);

const post = async (what, u, body, headers = {}) => { const r = await fetch(u, { method: "POST", body, headers }); const t = await r.text(); console.log(`  ${what} → HTTP ${r.status} ${t}`); return { status: r.status, json: JSON.parse(t) }; };
const idle = async n => { for (let i = 0; i < 400; i++) { if ((await store.runs(bot.id)).length >= n && !runner.isRunning(bot.id)) return; await new Promise(r => setTimeout(r, 25)); } };

console.log("\npeticiones:");
await post("sin token", url, '{"cliente":"no debe entrar"}', { "content-type": "application/json" });
await post("token equivocado", url, '{"cliente":"no debe entrar"}', { "content-type": "application/json", "x-pradera-token": "x".repeat(token.length) });
const a = await post("un objeto, token en la cabecera", url, JSON.stringify({ cliente: "Panadería Ñuñoa", total: 12500, pedido: "A-101" }), { "content-type": "application/json", "x-pradera-token": token });
await idle(1);
const b = await post("una lista, token en ?token=", `${url}?token=${encodeURIComponent(token)}`, JSON.stringify([{ cliente: "Doña Rosa", total: 990, pedido: "A-102" }, { cliente: "Almacén El Sol", total: 4500, pedido: "A-103", nota: "entregar antes de las 12" }]), { "content-type": "application/json" });
await idle(2);

console.log("\nfilas en SQLite (tabla webhook_recibidos de la base «pradera»):");
console.table(await dbs.step({ id: "q", kind: "db", title: "", op: "query", sql: "SELECT cliente, total, pedido, nota, recibido_el FROM webhook_recibidos ORDER BY pedido" }));

console.log("historial de ejecuciones del bot (lo más nuevo primero):");
for (const r of await store.runs(bot.id)) {
  console.log(`- ${r.id} · disparo: ${r.trigger} · ${r.ok ? "terminó bien" : "FALLÓ: " + r.error} · ${r.ms} ms`);
  for (const s of r.steps) console.log(`    ${s.status === "ok" ? "✓" : "✗"} ${s.title}${s.output ? " → " + s.output.replace(/\s+/g, " ").slice(0, 110) : ""}`);
}
const ids = (await store.runs(bot.id)).map(r => r.id);
console.log(`\nlos id que devolvió el 202 son los del historial: ${ids.includes(a.json.run) && ids.includes(b.json.run) ? "sí" : "NO"}`);
console.log(`el token aparece en el historial o en el registro: ${JSON.stringify(await store.runs(bot.id)).includes(token) || log.join("\n").includes(token) ? "SÍ (mal)" : "no"}`);
console.log("avisos mostrados:", shown.filter(x => /webhook/i.test(x)).map(x => x.replace(/^info: /, "")));

await store.updateBot({ id: bot.id, asleep: true }); await runner.hooksReady;
console.log(`\nbot dormido → servidor escuchando=${runner.hooks.listening} · POST: ${await fetch(url, { method: "POST", body: "{}", headers: { "x-pradera-token": token } }).then(r => "HTTP " + r.status, e => "sin conexión (" + (e.cause?.code ?? e.message) + ")")}`);
console.log("registro del motor:", log.filter(l => l.startsWith("[webhook]")).map(l => l.replace(bot.id, "<bot>")));
runner.dispose(); await runner.hooksReady;
await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
