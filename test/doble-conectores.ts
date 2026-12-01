/** Doble de la RED para las pruebas del camino de publicación: `runConn` responde «publicada» sin salir a internet. Todo lo demás de connectors.ts es el real. */
export * from "../src/runner/connectors.ts";
import type { ConnStep } from "../src/types";
export const llamadasConn: Array<{ op: string; cuenta?: string; texto?: string; video?: string; titulo?: string; privacidad?: string }> = [];
export async function runConn(s: ConnStep): Promise<unknown> {
  const op = String(s.op ?? "");
  const x = s as unknown as Record<string, unknown>;
  llamadasConn.push({ op, cuenta: String(x.account ?? ""), texto: String(x.texto ?? ""), video: String(x.video ?? ""), titulo: String(x.titulo ?? ""), privacidad: String(x.privacidad ?? "") });
  if ((globalThis as { __dobleFalla?: string }).__dobleFalla === op) throw new Error("TikTok rechazó la subida (doble)");
  return { id: "doble-" + op, url: `https://doble.invalid/${op}/1`, estado: "publicada" };
}
