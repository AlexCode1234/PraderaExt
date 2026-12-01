/**
 * Versión visible y aviso de «hay una versión más nueva instalada» (0.22.2), común al panel de la pradera y al chat del agente.
 * La versión es la del `package.json` de la extensión EN EJECUCIÓN; la comparación con lo instalado en disco está en src/versiones.ts (pura).
 */
import * as vscode from "vscode";
import type { Services } from "./agent/chatPanel";
import { versionNuevaInstalada } from "./versiones";

export const versionEnEjecucion = (ctx: vscode.ExtensionContext): string => String((ctx as { extension?: { packageJSON?: { version?: string } } }).extension?.packageJSON?.version ?? "?");
/** Cada cuánto se vuelve a mirar la carpeta de extensiones (además de al activar y al enfocar el panel). */
export const REVISAR_VERSION_CADA_MS = 5 * 60_000;

/** ¿Hay un bot ejecutándose o un objetivo trabajando? Recargar la ventana lo cortaría. */
export function hayTrabajo(s: Services): boolean {
  try { return s.runner.runningIds.length > 0 || s.store.bots.some(b => s.goals?.active(b.id)); } catch { return false; }
}
/** «Recargar ahora»: con confirmación si hay trabajo en curso. */
export async function recargarVentana(s: Services): Promise<void> {
  if (hayTrabajo(s)) {
    const r = await vscode.window.showWarningMessage("Hay un bot ejecutándose o un objetivo trabajando. Si recargas la ventana, se corta.", { modal: true, detail: "Los objetivos que seguían al abrir VS Code se retoman solos; lo demás hay que volver a lanzarlo." }, "Recargar igual");
    if (r !== "Recargar igual") return;
  }
  await vscode.commands.executeCommand("workbench.action.reloadWindow");
}

/** Manda `{type:"version", actual, nueva?}` al panel: al abrir, cada 5 minutos y cuando lo pida (al enfocar). */
export class VersionAviso {
  private timer: NodeJS.Timeout | undefined;
  readonly actual: string;
  constructor(private ctx: vscode.ExtensionContext, private post: (m: { type: "version"; actual: string; nueva?: string }) => void) { this.actual = versionEnEjecucion(ctx); }
  async nueva(): Promise<string | undefined> { return versionNuevaInstalada(this.ctx.extensionPath, this.actual); }
  async enviar() { this.post({ type: "version", actual: this.actual, nueva: await this.nueva() }); }
  iniciar() { void this.enviar(); this.timer = setInterval(() => void this.enviar(), REVISAR_VERSION_CADA_MS); this.timer.unref?.(); }
  dispose() { clearInterval(this.timer); }
}
