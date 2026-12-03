import type { LlmToolCall, LlmUsage } from "../types";

const contador = (v: unknown): number | undefined => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : undefined;

/** Solo herramientas públicas. Se usa tanto en el historial como durante el trabajo. */
export function herramientaCodex(item: { type?: string; command?: unknown; exit_code?: unknown; status?: string; server?: unknown; tool?: unknown; error?: unknown } | undefined): LlmToolCall | undefined {
  if (item?.type === "command_execution") return { name: "Comando", type: "comando", ok: typeof item.exit_code === "number" ? item.exit_code === 0 : item.status === "completed", ...(typeof item.command === "string" ? { args: item.command.slice(0, 500) } : {}) };
  if (item?.type === "mcp_tool_call" && typeof item.server === "string" && typeof item.tool === "string") return { name: (item.server + "." + item.tool).slice(0, 140), type: "MCP", ok: item.status === "completed" && !item.error };
  if (item?.type === "web_search") return { name: "Búsqueda web", type: "web", ok: true };
}

/** Lee JSONL de codex exec. Los estados internos y el razonamiento nunca son salida ni telemetría de herramientas. */
export function parsearCodex(texto: string): { text: string; tokens?: LlmUsage; tools?: LlmToolCall[] } {
  let recognized = false, respuesta = "", tokens: LlmUsage | undefined;
  const tools: LlmToolCall[] = [];
  for (const linea of texto.split(/\r?\n/)) {
    let evento;
    try { evento = JSON.parse(linea); } catch { continue; }
    if (!evento || typeof evento !== "object" || typeof evento.type !== "string") continue;
    if (evento.type === "thread.started") recognized = true;
    if (evento.type === "turn.completed") {
      recognized = true;
      const u = evento.usage, total = contador(u?.input_tokens), cacheRead = contador(u?.cached_input_tokens), output = contador(u?.output_tokens);
      if (total !== undefined || cacheRead !== undefined || output !== undefined) tokens = { ...(total !== undefined ? { input: Math.max(0, total - (cacheRead ?? 0)) } : {}), ...(cacheRead !== undefined ? { cacheRead } : {}), ...(output !== undefined ? { output } : {}) };
    }
    if (evento.type !== "item.completed") continue;
    const item = evento.item;
    if (item?.type === "agent_message" && typeof item.text === "string") { recognized = true; respuesta = item.text; }
    if (tools.length >= 40 || !item) continue;
    const herramienta = herramientaCodex(item);
    if (herramienta) tools.push(herramienta);
  }
  return { text: recognized ? respuesta : texto, ...(tokens ? { tokens } : {}), ...(tools.length ? { tools } : {}) };
}
