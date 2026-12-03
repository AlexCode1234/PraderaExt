import * as vscode from "vscode";
import type { Saber, VistaSaber } from "./runner/saber";

/**
 * «Pradera: Lo aprendido» (0.37.14, E1): la lista de solo lectura de lo que los bots aprendieron entre sí, con el buscador de la lista rápida del editor.
 * La persona puede MARCAR OBSOLETA (deja de entregarse; se puede reactivar) o BORRAR (definitivo, pide confirmación). Nadie más edita ni borra: la IA solo agrega y reporta.
 * Si no hay nada, dice cómo se llena en vez de mostrar una lista vacía.
 */
export const VACIO = "Aún no hay nada aprendido. Se llena solo cuando un bot con objetivo arregla un error o descarta un camino que no sirvió.";
const ICONO: Record<string, string> = { arreglo: "$(tools)", callejon: "$(circle-slash)" };
export interface ItemSaber { label: string; description: string; detail: string; id: string }
/** Una fila de la lista por entrada (las obsoletas al final y marcadas). Pura: se prueba sin editor. */
export function itemsSaber(vs: VistaSaber[]): ItemSaber[] {
  const fila = (v: VistaSaber): ItemSaber => {
    const o = v.procedencia[0], m = v.metricas;
    return {
      label: `${ICONO[v.tipo] ?? "$(book)"} ${v.tipo === "arreglo" ? "Arreglo" : "Callejón"} · ${v.confianzaVigente}${v.estado === "obsoleta" ? " · OBSOLETA" : ""}`,
      description: `${o ? `de «${o.bot}»${o.praderaNombre ? ` en «${o.praderaNombre}»` : ""}` : ""}${m.usos ? ` · sirvió ${m.exitos} de ${m.usos}` : ""}`.trim(),
      detail: v.ficha, id: v.id,
    };
  };
  return [...vs.filter(v => v.estado === "vigente"), ...vs.filter(v => v.estado === "obsoleta")].map(fila);
}

export async function mostrarLoAprendido(saber: Saber | undefined): Promise<void> {
  if (!saber) { void vscode.window.showInformationMessage(VACIO); return; }
  for (;;) {
    const vs = saber.vistas({ estado: "todos" });
    if (!vs.length) { void vscode.window.showInformationMessage(VACIO); return; }
    const items = itemsSaber(vs);
    const pick = await vscode.window.showQuickPick(items, { placeHolder: "Lo aprendido por los bots (escribe para buscar) · elige una entrada para marcarla obsoleta o borrarla", matchOnDescription: true, matchOnDetail: true });
    if (!pick) return;
    const v = vs.find(x => x.id === pick.id); if (!v) return;
    const acciones = [v.estado === "vigente" ? { label: "$(circle-slash) Marcar obsoleta (deja de entregarse a los bots)", k: "obsoleta" } : { label: "$(history) Reactivar", k: "revivir" }, { label: "$(trash) Borrar definitivo", k: "borrar" }, { label: "$(arrow-left) Volver a la lista", k: "volver" }];
    const a = await vscode.window.showQuickPick(acciones, { placeHolder: `${v.ficha.slice(0, 200)} (id ${v.id})` });
    if (!a) return;
    if (a.k === "obsoleta") saber.marcarObsoleta(v.id);
    else if (a.k === "revivir") saber.revivir(v.id);
    else if (a.k === "borrar") { const ok = await vscode.window.showWarningMessage(`¿Borrar definitivamente esta entrada? Los bots dejarán de verla y no se vuelve a capturar sola.`, { modal: true, detail: v.ficha }, "Borrar"); if (ok === "Borrar") saber.borrar(v.id); }
  }
}
