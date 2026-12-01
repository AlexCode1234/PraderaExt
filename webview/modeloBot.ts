/**
 * Selector «Modelo» de la ficha del bot (funciones puras que devuelven HTML: las pruebas comprueban qué se ofrece sin abrir un navegador).
 *  - Claude, Codex y las conexiones cloud: como siempre (el selector aparece cuando la conexión tiene lista o el bot ya trae un modelo).
 *  - Kiro: el selector SIEMPRE está. «Automático (el que elija Kiro)» + la lista que entrega Kiro CLI + «Actualizar lista» + escribir el id a mano.
 *    Si la lista no se pudo cargar (sin CLI, sin sesión), lo dice con el motivo y deja escribir el id: nunca queda un selector mudo o ausente.
 */
import type { Connection } from "../src/types";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
export const esKiro = (c: Pick<Connection, "cli"> | undefined) => c?.cli === "kiro";
/** La ficha pide sola la lista de Kiro una vez (con caché corta en el servicio) si la conexión aún no tiene lista ni intento. */
export const kiroNecesitaLista = (c: Pick<Connection, "cli" | "models" | "modelsAt" | "modelsError"> | undefined) => esKiro(c) && !(c?.models?.length) && !c?.modelsAt && !c?.modelsError;

const sufijo = (m: NonNullable<Connection["models"]>[number]) => `${m.cargado ? " ● cargado" : ""}${m.probado ? " ✓ probado" : m.origin === "fabrica" ? " · de fábrica" : m.origin === "manual" ? " · escrito por ti" : ""}`;

/** El HTML del selector de modelo (vacío si no corresponde mostrarlo). */
export function modeloBotHtml(ec: Connection | undefined, engineModel: string | undefined): string {
  const ms = ec?.models ?? [];
  const opciones = (vacio: string) => `<option value="">${vacio}</option>${ms.map(m => `<option value="${esc(m.id)}" ${m.id === engineModel ? "selected" : ""}>${esc(m.label || m.id)}${sufijo(m)}</option>`).join("")}${engineModel && !ms.some(m => m.id === engineModel) ? `<option value="${esc(engineModel)}" selected>${esc(engineModel)} (escrito)</option>` : ""}`;
  if (!esKiro(ec)) return ms.length || engineModel ? `<label>Modelo<select id="pModel">${opciones(`El de la conexión${ec?.model ? ` (${esc(ec.model)})` : ""}`)}</select></label>` : "";
  const err = ec!.modelsError;
  const estado = err
    ? `<p class="iwarn" id="pModelEstado" role="status">No pude listar los modelos de Kiro: ${esc(err.mensaje)} Escribe el id a mano aquí abajo, o pulsa «Actualizar lista» cuando esté resuelto.</p>`
    : ms.length
      ? `<p class="help" id="pModelEstado" role="status">${ms.length} ${ms.length === 1 ? "modelo" : "modelos"} que ofrece Kiro CLI${ec!.modelsAt ? `, leídos ${esc(new Date(ec!.modelsAt).toLocaleString("es-CL", { hour12: false }))}` : ""}.</p>`
      : `<p class="help" id="pModelEstado" role="status">${ec!.modelsAt ? "Kiro CLI no devolvió modelos. Escribe el id a mano o pulsa «Actualizar lista»." : "Cargando la lista de modelos de Kiro…"}</p>`;
  return `<label>Modelo<select id="pModel">${opciones(`Automático (el que elija ${esc(ec!.name || "Kiro")})`)}</select></label>
    <div class="irow" id="pModelExtra"><button class="btn sm" id="pModelRefresh" title="Vuelve a pedirle los modelos a Kiro CLI">Actualizar lista</button>
      <input id="pModelManual" placeholder="¿Otro? escribe su id" aria-label="Id del modelo de Kiro" spellcheck="false" maxlength="100"><button class="btn sm" id="pModelManualOk">Usar</button></div>${estado}`;
}
