/**
 * Dónde corre una conexión (módulo puro, sin Node ni VS Code: lo usan el host y el panel web).
 * Local = en este equipo (Ollama, servidor compatible con OpenAI en loopback o marcado como local, imagen local). Cloud = el resto (APIs por internet y los CLI de proveedores).
 */
import type { Connection } from "./types";
export type Ubicacion = "local" | "cloud";
/** ¿La dirección apunta a este mismo equipo? */
export function esLoopback(url: string | undefined): boolean {
  try { const h = new URL(url ?? "").hostname.toLowerCase(); return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1" || h.endsWith(".localhost") || /^127\.\d+\.\d+\.\d+$/.test(h); } catch { return false; }
}
/** Local = corre en este equipo (imagen local, Ollama, servidor compatible en loopback o marcado como local). Cloud = el resto (APIs por internet y los CLI de proveedores). */
export function ubicacionDe(c: Pick<Connection, "type" | "kind" | "ollama" | "baseUrl" | "local">): Ubicacion {
  if (c.kind === "imagelocal" || c.ollama || c.local) return "local";
  return c.type === "cloud" && esLoopback(c.baseUrl) ? "local" : "cloud";
}
/** Qué clase de runtime local es una conexión (para saber cómo listar sus modelos). */
export function runtimeDe(c: Pick<Connection, "kind" | "ollama" | "baseUrl" | "local" | "type">): "ollama" | "openai" | "imagen" | undefined {
  if (c.kind === "imagelocal") return "imagen";
  if (c.type !== "cloud" || (c.kind && c.kind !== "text")) return undefined;
  if (c.ollama || /:11434\b/.test(c.baseUrl ?? "")) return "ollama";
  return ubicacionDe(c) === "local" ? "openai" : undefined;
}
