// CLI FALSO de Claude Code para test/cli-vivo.ts: habla el formato de flujo documentado (`-p --input-format stream-json --output-format stream-json`) y también el modo
// de un solo mensaje (`-p --output-format json`) y `--help` / `--version`. NO es el programa real: no usa red, no inicia sesión y no gasta cupo.
// FALSO_DIR = carpeta donde deja registro (arranques.log, sesiones/<id>.json, mensajes). FALSO_AYUDA = "completa" (por defecto), "vieja" (sin opciones nuevas).
// Mensajes especiales dentro de un turno: MUERE (el proceso muere a mitad), MUERE-UNA-VEZ (muere la primera vez en cada carpeta FALSO_DIR), LENTO (tarda 3 s; se puede interrumpir),
// PARTIDO (escribe el resultado en trozos con líneas partidas y un evento desconocido), RUIDO (imprime basura que no es JSON).
const fs = require("fs"), path = require("path");
const a = process.argv.slice(2), e = process.env, fd = e.FALSO_DIR || ".", marcaAyuda = e.FALSO_AYUDA || "completa";
const reg = x => { try { fs.appendFileSync(path.join(fd, "arranques.log"), JSON.stringify(x) + "\n"); } catch { /* sin carpeta */ } };
const val = n => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : undefined; };
if (a[0] === "--version") { console.log("claude falso 2.1.296"); process.exit(0); }
if (a.includes("--help")) {
  const base = ["  -p, --print", "  --output-format <format>", "  --model <model>"];
  const nuevas = ["  --mcp-config <configs...>", "  --allowedTools, --allowed-tools <tools...>", "  --disallowedTools, --disallowed-tools <tools...>", "  --setting-sources <sources>", "  --strict-mcp-config", "  --tools <tools...>", "  --append-system-prompt-file", "  --system-prompt-file", "  --input-format <format>   (choices: \"text\", \"stream-json\")", "  --session-id <uuid>", "  -r, --resume [value]", "  --agents <json-or-file>   JSON object defining custom agents, or with --print the path to a file that holds one", "  --permission-mode <mode>  (choices: \"acceptEdits\", \"dontAsk\", \"plan\")", "  --disable-slash-commands", "  -n, --name <name>", "  --verbose", "  --max-budget-usd <amount>", "  --settings <file-or-json>"];
  console.log("Usage: claude [options]\nOptions:\n" + (marcaAyuda === "vieja" ? base : [...base, ...nuevas]).join("\n")); process.exit(0);
}
const flujo = a.includes("--input-format") && val("--input-format") === "stream-json";
const sid = val("--session-id") || val("--resume") || "sin-sesion";
const dirS = path.join(fd, "sesiones"); try { fs.mkdirSync(dirS, { recursive: true }); } catch { /* ya existe */ }
const archivoS = path.join(dirS, sid.replace(/[^\w-]/g, "_") + ".json");
const entorno = { args: a, cwd: process.cwd(), cfg: e.CLAUDE_CONFIG_DIR || null, token: e.PRADERA_MCP_TOKEN || null, memoria: e.CLAUDE_CODE_DISABLE_AUTO_MEMORY || null, conectores: e.ENABLE_CLAUDEAI_MCP_SERVERS || null };
let mcp = null; try { const f = val("--mcp-config"); if (f) mcp = fs.readFileSync(f, "utf8"); } catch { /* sin archivo */ }
let sistema = null; try { const f = val("--system-prompt-file") || val("--append-system-prompt-file"); if (f) sistema = fs.readFileSync(f, "utf8"); } catch { /* sin archivo */ }
reg({ ev: "arranque", pid: process.pid, flujo, sid, entorno, mcp, sistema });
if (a.includes("--resume") && (e.FALSO_RESUME_FALLA === "1" || !fs.existsSync(archivoS))) { process.stderr.write("No conversation found with session ID: " + sid + "\n"); process.exit(1); }
let historial = []; try { historial = JSON.parse(fs.readFileSync(archivoS, "utf8")); } catch { /* conversación nueva */ }
const guardar = () => { try { fs.writeFileSync(archivoS, JSON.stringify(historial)); } catch { /* sin carpeta */ } };
const out = o => process.stdout.write(JSON.stringify(o) + "\n");
const resultado = texto => ({ type: "result", subtype: "success", is_error: false, result: texto, session_id: sid, total_cost_usd: 0.001, usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, modelUsage: { "claude-falso": { inputTokens: 10, outputTokens: 5, costUSD: 0.001 } } });
const init = () => out({ type: "system", subtype: "init", session_id: sid, tools: [], mcp_servers: mcp ? [{ name: "pradera", status: "connected" }] : [], model: "claude-falso", plugins: [], claude_code_version: "2.1.296" });

if (!flujo) {                                    // un solo mensaje: el prompt viene por stdin
  let s = ""; process.stdin.on("data", d => (s += d)).on("end", () => { historial.push(s.trim()); guardar(); process.stdout.write(JSON.stringify(resultado("uno:" + s.trim().slice(0, 200))) + "\n"); });
  return;
}
// ---------------------------------------------------------------- flujo
if (e.FALSO_INIT !== "tarde") init();
let buf = "", enTurno = null;
const turno = async texto => {
  historial.push(texto); guardar();
  if (texto.includes("MUERE-UNA-VEZ")) { const m = path.join(fd, "ya-murio"); if (!fs.existsSync(m)) { fs.writeFileSync(m, "1"); out({ type: "assistant", session_id: sid, message: { content: [{ type: "text", text: "empiezo…" }] } }); process.exit(1); } }
  if (texto.includes("MUERE") && !texto.includes("MUERE-UNA-VEZ")) { out({ type: "assistant", session_id: sid, message: { content: [{ type: "text", text: "empiezo…" }] } }); process.exit(1); }
  if (texto.includes("RUIDO")) process.stdout.write("esto no es JSON {\n");
  out({ type: "assistant", session_id: sid, message: { content: [{ type: "text", text: "pensando" }] } });
  if (texto.includes("LENTO")) { await new Promise(r => { enTurno = { cancelar: () => { clearTimeout(t); r(); } }; const t = setTimeout(r, 3000); }); if (!enTurno) return; enTurno = null; }
  if (texto.includes("PARTIDO")) {
    const linea = JSON.stringify(resultado("partido:" + historial.length)) + "\n", extra = JSON.stringify({ type: "evento_que_no_conozco", x: 1 }) + "\n";
    process.stdout.write(extra.slice(0, 7)); await new Promise(r => setTimeout(r, 30)); process.stdout.write(extra.slice(7) + linea.slice(0, 20)); await new Promise(r => setTimeout(r, 30)); process.stdout.write(linea.slice(20)); return;
  }
  out(resultado("eco:" + historial.length + ":" + texto.slice(0, 300)));
};
process.stdin.on("data", d => {
  buf += d; let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l) continue;
    let m; try { m = JSON.parse(l); } catch { continue; }
    if (m.type === "control_request" && m.request && m.request.subtype === "interrupt") {
      reg({ ev: "interrupcion" });
      out({ type: "control_response", response: { subtype: "success", request_id: m.request_id, response: { still_queued: [] } } });
      if (enTurno) { const t = enTurno; enTurno = null; t.cancelar(); out({ type: "result", subtype: "error_during_execution", is_error: true, session_id: sid, result: "interrumpido", total_cost_usd: 0, usage: {}, modelUsage: {} }); }
      continue;
    }
    if (m.type === "user") {
      if (e.FALSO_INIT === "tarde") { init(); delete e.FALSO_INIT; }
      const c = m.message && m.message.content; reg({ ev: "mensaje", sid: m.session_id, texto: typeof c === "string" ? c.slice(0, 400) : "(no texto)" });
      void turno(typeof c === "string" ? c : JSON.stringify(c));
    }
  }
});
process.stdin.on("end", () => process.exit(0));
