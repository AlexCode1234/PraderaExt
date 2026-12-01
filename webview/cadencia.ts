import { NOMBRES_REDES_VIDEO, type RedVideo } from "../src/publicaciones";
import { REDES_SIN_ENLACE, TOLERANCIA_MIN, modoDeCanal, type CadenciaBot } from "../src/cadencia";
import { esc } from "./inspector";

/**
 * Pantalla de la cadencia por canal (2026-11-28): sección «Cadencia» en la configuración del bot. Las piezas que esperan su cupo y los cupos de hoy se ven en
 * Publicaciones (pantalla única, webview/publicaciones.ts): la antigua «Agenda de hoy» con su propio panel se eliminó.
 * Sin alert(): los errores quedan en la misma sección (role=alert) y todo se maneja con teclado (inputs, selects y botones nativos).
 */
const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;
/** «8:30, 20:30» → horas válidas «HH:MM» (ordenadas, sin repetir) y las que no se entendieron. */
export function leerHoras(texto: string): { horas: string[]; malas: string[] } {
  const horas = new Set<string>(), malas: string[] = [];
  for (const x of texto.split(/[,;\s]+/).map(s => s.trim()).filter(Boolean)) {
    const m = x.match(/^(\d{1,2})(?::|h|\.)?(\d{2})?$/);
    const h = m ? `${m[1].padStart(2, "0")}:${m[2] ?? "00"}` : "";
    if (HORA.test(h)) horas.add(h); else malas.push(x);
  }
  return { horas: [...horas].sort(), malas };
}
/** N horas repartidas entre las 08:30 y las 20:30 (1 → 08:30; 2 → mañana y noche). Solo una propuesta: la persona las edita. */
export function horasSugeridas(n: number): string[] {
  if (n <= 0) return [];
  if (n === 1) return ["08:30"];
  const ini = 8 * 60 + 30, fin = 20 * 60 + 30;
  return Array.from({ length: n }, (_, i) => { const t = Math.round(ini + (fin - ini) * i / (n - 1)); return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; });
}
const MODOS: Array<[string, string]> = [["", "Por defecto"], ["revision", "Revisión humana"], ["juez", "Aprobado por el juez"], ["directo", "Directo"]];
const textoModo = (b: { publicacion?: unknown; cadencia?: CadenciaBot }, red: RedVideo) => ({ revision: "revisión humana", juez: "juez", directo: "directo" })[modoDeCanal(b, red)];

/** Sección «Cadencia» de la configuración del bot: una fila por canal activo (veces al día, horas, modo) y el enlace de destino. */
const SERVICIO_CUENTA: Partial<Record<RedVideo, string[]>> = { linkedin: ["linkedin"], instagram: ["instagram", "meta"], facebook: ["meta"], threads: ["threads"], tiktok: ["tiktok"], youtube: ["youtube"] };
/** Opciones del selector de cuenta compartida: ninguna, «mi perfil (notificador)» en LinkedIn, las cuentas de esa red y, si existe, la etiqueta heredada de 0.36.24/25. */
export function opcionesCuenta(red: RedVideo, actual: string | undefined, cuentas: readonly CuentaElegible[]): string {
  const ops: Array<[string, string]> = [["", "Ninguna: la cuenta real"], ...(red === "linkedin" ? [["notificador", "Mi perfil de LinkedIn (notificador)"] as [string, string]] : []),
    ...cuentas.filter(c => (SERVICIO_CUENTA[red] ?? []).includes(c.service)).map(c => [c.id, c.name] as [string, string])];
  if (actual && !ops.some(([v]) => v === actual)) ops.push([actual, `${actual} (de una versión anterior)`]);
  return ops.map(([v, t]) => `<option value="${esc(v)}"${(actual ?? "") === v ? " selected" : ""}>${esc(t)}</option>`).join("");
}
/** Cuentas que se pueden elegir como «cuenta compartida» (respaldo cuando Pradera no resuelve la cuenta real): las de Conexiones de esa red. Nunca texto libre (H5). */
export interface CuentaElegible { id: string; name: string; service: string }
export function cadenciaHtml(b: { id: string; name: string; publicacion?: unknown; cadencia?: CadenciaBot }, redes: readonly RedVideo[], cuentas: readonly CuentaElegible[] = []): string {
  if (!redes.length) return "";
  const c = b.cadencia;
  const filas = redes.map(r => {
    const cc = c?.canales[r], horas = cc?.horas ?? [];
    const id = `cad-${r}`;
    return `<div class="cad-fila" data-cad-red="${r}" role="group" aria-labelledby="${id}-n">
      <b id="${id}-n">${NOMBRES_REDES_VIDEO[r]}</b>
      <label>Veces al día<input type="number" min="0" max="12" step="1" data-cad-veces value="${horas.length}" aria-describedby="${id}-h"></label>
      <label>Horas (Chile)<input type="text" data-cad-horas value="${esc(horas.join(", "))}" placeholder="08:30, 20:30" inputmode="numeric" autocomplete="off"></label>
      <label>Modo<select data-cad-modo>${MODOS.map(([v, t]) => `<option value="${v}"${(cc?.modo ?? "") === v ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
      <label>Cuenta compartida (respaldo)<select data-cad-compartida aria-describedby="${id}-c">${opcionesCuenta(r, cc?.compartida, cuentas)}</select></label>
      <label>Sus turnos<input type="text" data-cad-pref value="${esc((cc?.preferidas ?? []).join(", "))}" placeholder="08:30" inputmode="numeric" autocomplete="off" aria-describedby="${id}-c"></label>
      <small id="${id}-c">Los bots que publican en la MISMA cuenta real (mismo perfil de LinkedIn) reparten sus cupos: las horas distintas suman el total del día. Elige una cuenta compartida solo si Pradera no logra reconocer la cuenta real. En «sus turnos» este bot publica primero; si no tiene pieza aprobada, el cupo lo toma otro bot de la cuenta y queda registrado.</small>
      <small id="${id}-h">${horas.length ? `${horas.length} ${horas.length === 1 ? "cupo" : "cupos"} al día · modo ${textoModo(b, r)}.` : `Sin cupos: publica como siempre · modo ${textoModo(b, r)}.`}${r === "linkedin" ? " En LinkedIn sale solo lo que apruebes." : ""}${REDES_SIN_ENLACE.includes(r) ? " Aquí no se agrega el enlace de destino (no es clicable)." : ""}</small>
    </div>`;
  }).join("");
  return `<fieldset class="pub-cadencia" id="pCadencia"><legend>Cadencia</legend>
    <p class="help">Cada cupo envía como máximo una pieza aprobada a esa hora de Chile; si no hay pieza aprobada queda un hueco registrado, nunca se adelanta otra.</p>
    ${filas}
    <label>Enlace de destino (opcional)<input type="url" id="cadUrl" value="${esc(c?.destino?.url ?? "")}" placeholder="https://example.com" autocomplete="off"></label>
    <label>Campaña<input type="text" id="cadCampana" value="${esc(c?.destino?.campana ?? "")}" placeholder="${esc(b.name)}" autocomplete="off"></label>
    <label>Minutos de tolerancia<input type="number" id="cadTol" min="5" max="720" value="${c?.toleranciaMin ?? TOLERANCIA_MIN}"></label>
    <p class="pub-error" id="cadError" role="alert" hidden></p>
    <button type="button" class="btn sm pri" id="cadGuardar">Guardar cadencia</button></fieldset>`;
}
/** Lee la sección y devuelve la cadencia a guardar, o el error a mostrar. Pura sobre el DOM de la sección. */
export function leerCadencia(root: ParentNode): { cadencia?: CadenciaBot; error?: string } {
  const canales: CadenciaBot["canales"] = {};
  for (const f of Array.from(root.querySelectorAll<HTMLElement>("[data-cad-red]"))) {
    const red = f.dataset.cadRed as RedVideo;
    const { horas, malas } = leerHoras(f.querySelector<HTMLInputElement>("[data-cad-horas]")?.value ?? "");
    if (malas.length) return { error: `${NOMBRES_REDES_VIDEO[red]}: no entiendo «${malas.join(", ")}». Escribe horas como 08:30, 20:30.` };
    const modo = f.querySelector<HTMLSelectElement>("[data-cad-modo]")?.value;
    const pref = leerHoras(f.querySelector<HTMLInputElement>("[data-cad-pref]")?.value ?? "");
    if (pref.malas.length || pref.horas.some(h => !horas.includes(h))) return { error: `${NOMBRES_REDES_VIDEO[red]}: «sus turnos» deben ser horas de la lista de horas (${horas.join(", ") || "sin horas"}).` };
    const compartida = (f.querySelector<HTMLSelectElement>("[data-cad-compartida]")?.value ?? "").trim();
    if (horas.length || modo) canales[red] = { horas, ...(modo === "revision" || modo === "juez" || modo === "directo" ? { modo } : {}), ...(pref.horas.length ? { preferidas: pref.horas } : {}), ...(compartida ? { compartida } : {}) };
  }
  const url = (root.querySelector<HTMLInputElement>("#cadUrl")?.value ?? "").trim();
  if (url) { try { const u = new URL(url); if (!["https:", "http:"].includes(u.protocol)) throw 0; } catch { return { error: "El enlace de destino debe empezar con https:// o http://." }; } }
  const campana = (root.querySelector<HTMLInputElement>("#cadCampana")?.value ?? "").trim();
  const tol = Number(root.querySelector<HTMLInputElement>("#cadTol")?.value);
  return { cadencia: { canales, ...(Number.isFinite(tol) && tol > 0 ? { toleranciaMin: tol } : {}), ...(url ? { destino: { url, ...(campana ? { campana } : {}) } } : {}) } };
}
export function montarCadencia(root: ParentNode, botId: string, post: (m: { type: "cadencia:guardar"; id: string; cadencia: CadenciaBot }) => void) {
  const sec = root.querySelector<HTMLElement>("#pCadencia"); if (!sec) return;
  sec.querySelectorAll<HTMLElement>("[data-cad-red]").forEach(f => {
    const veces = f.querySelector<HTMLInputElement>("[data-cad-veces]")!, horas = f.querySelector<HTMLInputElement>("[data-cad-horas]")!;
    veces.onchange = () => { const n = Math.max(0, Math.min(12, Math.round(Number(veces.value) || 0))); veces.value = String(n); if (leerHoras(horas.value).horas.length !== n) horas.value = horasSugeridas(n).join(", "); };
    horas.onchange = () => { veces.value = String(leerHoras(horas.value).horas.length); };
  });
  sec.querySelector<HTMLButtonElement>("#cadGuardar")!.onclick = () => {
    const err = sec.querySelector<HTMLElement>("#cadError")!, r = leerCadencia(sec);
    if (r.error) { err.textContent = r.error; err.hidden = false; return; }
    err.hidden = true; post({ type: "cadencia:guardar", id: botId, cadencia: r.cadencia! });
  };
}
