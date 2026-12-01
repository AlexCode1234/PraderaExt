import type { Goal } from "../types";

/** Solo una vuelta pendiente y nunca ejecutada puede retomarse sin riesgo de repetir efectos. */
export function goalTieneCheckpoint(g?: Goal): boolean {
  const v = g?.vueltas.at(-1);
  return !!g && v?.veredicto === "pendiente" && (v.ejecutada === false || !!g.puntoLectura);
}

/** La vista del encabezado se deriva del estado persistido, sin estado duplicado en webview. */
export function goalHeaderActions(g?: Goal): { pausa: boolean; detener: boolean; retomar: boolean; empezarDeCero: boolean } {
  const visible = g?.estado === "trabajando" || g?.estado === "esperando";
  return { pausa: !!visible, detener: !!visible || g?.estado === "pausado", retomar: g?.estado === "detenido" && goalCanResume(g), empezarDeCero: g?.estado === "detenido" };
}

/** Renderer puro compartido con la cabecera real del bot para mantener la prueba alineada con la UI. */
export function goalHeaderHtml(g?: Goal): string {
  const a = goalHeaderActions(g);
  return `${a.pausa ? `<button class="btn sm" id="pGoalPause" title="Pausa el objetivo y conserva el checkpoint">Pausar</button>` : ""}`
    + `${a.detener ? `<button class="btn sm danger" id="pGoalStop" title="Detiene el objetivo">Detener</button>` : ""}`
    + `${a.retomar ? `<button class="btn sm pri" id="pGoalResume">Retomar</button>` : ""}`
    + `${a.empezarDeCero ? `<button class="btn sm" id="pGoalRestart">Empezar de cero</button>` : ""}`;
}

export function goalCanResume(g?: Goal): boolean {
  if (!g) return false;
  if (g.estado === "pausado" || g.estado === "agotado" || g.estado === "imposible") return true;
  if (g.estado === "esperando") return g.esperaTipo !== "pregunta";
  return g.estado === "detenido" && goalTieneCheckpoint(g);
}

export function goalShouldAutoResume(g?: Goal): boolean {
  return g?.estado === "trabajando" && g.seguirAlAbrir === true;
}

/** Revalida el objetivo del timer contra la foto al arrancar y los cambios de estado ocurridos mientras esperaba. */
export function goalTimerCanStart(g: Goal | undefined, expected: string | undefined, active: boolean): boolean {
  return !!expected && !!g && g.estado === "trabajando" && JSON.stringify(g) === expected && !active;
}

/** Al empezar de cero, el formulario parte de la misma meta y criterio para editar o repetir. */
export function goalDraftSeed(g?: Goal): { text: string; crit: string } {
  return { text: g?.text ?? "", crit: g?.criterio ?? "" };
}

/** Detener conserva una vuelta no ejecutada o una lectura con checkpoint; cualquier acción en vuelo se cierra. */
export function detenerGoal(g: Goal, motivo = "La persona detuvo el objetivo.", at = new Date().toISOString()): Goal {
  const conservar = goalTieneCheckpoint(g);
  return { ...g,
    vueltas: conservar ? g.vueltas : g.vueltas.map(v => v.veredicto === "pendiente" ? { ...v, veredicto: "detenido" as const } : v),
    estado: "detenido", motivo, esperaTipo: undefined, necesidad: undefined, pregunta: undefined,
    actual: undefined, proximaEn: undefined, endedAt: at };
}
