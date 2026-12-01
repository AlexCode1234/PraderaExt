/**
 * Selector de voz de las tarjetas (Texto a voz, Renderizar video, Director/Guionista) y del estudio de videos. Funciones puras que devuelven HTML,
 * para que las pruebas comprueben qué se ofrece sin abrir un navegador.
 *
 * Regla única de «qué conexión puede narrar»: `puedeNarrar` (voz compatible con OpenAI o ElevenLabs). Todo selector de voz la usa; así una conexión nueva
 * de otro tipo capaz de narrar se agrega en UN lugar.
 */
import type { Connection, ConnVoice } from "../src/types";
import { vocesDisponibles, resolverIdVoz } from "../src/voces";

export const puedeNarrar = (c: Pick<Connection, "kind">): boolean => c.kind === "voice" || c.kind === "elevenlabs";
export const conexionesDeVoz = (cs: Connection[]): Connection[] => cs.filter(puedeNarrar);

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const opt = (v: string, l: string, cur: string) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`;
export const tipoDe = (c: Connection) => (c.kind === "elevenlabs" ? "ElevenLabs" : "voz");

/** El selector de conexión de voz: la del equipo + TODA conexión que narre. Sin ninguna, lo dice y ofrece crear una. */
export function selectorConexionVoz(cs: Connection[], sv: string, attrs: string): string {
  const vcs = conexionesDeVoz(cs);
  const sel = `<select ${attrs}>${opt("", "La voz de este equipo (sin configurar nada)", sv)}${vcs.map(c => opt(c.id, `${c.name} · ${tipoDe(c)}`, sv)).join("")}${sv && !vcs.some(c => c.id === sv) ? opt(sv, `${sv} (no disponible)`, sv) : ""}</select>`;
  if (vcs.length) return `${sel}<p class="fm-help">La voz del equipo es gratis y funciona sin internet; ElevenLabs o una conexión de voz suenan más natural.</p>`;
  return `${sel}<p class="fm-help fm-novoz">No hay ninguna conexión de voz: se usa la del equipo. Para una voz más natural, crea una conexión «ElevenLabs» (o de tipo «Voz»). <button type="button" class="btn sm" data-act="open-conns">Ir a Conexiones</button></p>`;
}

/**
 * El nombre de la voz. Con una conexión ElevenLabs que ya trajo las voces de la cuenta: lista por nombre (guarda el id) y «Actualizar voces».
 * Sin conexión ElevenLabs o sin voces: campo de texto como siempre.
 */
export function selectorNombreVoz(conn: Connection | undefined, sv: string, attrs: string, placeholder: string, escribir = false): string {
  const texto = `<input type="text" ${attrs} value="${esc(sv)}" placeholder="${esc(placeholder)}" spellcheck="false" autocomplete="off">`;
  if (!conn || conn.kind !== "elevenlabs") return texto;
  if (escribir) return `${texto}<p class="fm-help">Escribe el id de la voz (ElevenLabs → Voces → ID). <button type="button" class="btn sm" data-act="voice-list">Elegir de la lista</button></p>`;
  const vs: ConnVoice[] = vocesDisponibles(conn);
  const boton = `<button type="button" class="btn sm" data-act="voices" data-conn="${esc(conn.id)}">Actualizar voces</button>`;
  if (!vs.length) return `${texto}<p class="fm-help">Aún no traje las voces de tu cuenta ElevenLabs. ${boton} (o escribe el id de una voz).</p>`;
  let efectiva = sv; try { if (sv) efectiva = resolverIdVoz(conn, sv); } catch { /* conserva la referencia escrita */ }
  sv = efectiva;
  const conocida = !sv || vs.some(v => v.id === sv);
  const lista = `<select ${attrs}>${opt("", `La de la conexión${conn.voice ? ` (${vs.find(v => v.id === conn.voice)?.name ?? conn.voice})` : ""}`, sv)}${vs.map(v => opt(v.id, `${v.name}${v.idioma ? ` · ${v.idioma}` : ""}${v.categoria ? ` · ${v.categoria}` : ""}`, sv)).join("")}${conocida ? "" : opt(sv, `${sv} (escrita)`, sv)}<option value="__otro">Otra… (escribir el id)</option></select>`;
  return `${lista}<p class="fm-help">${esc(conn.name)} · ${vs.length} voces${conn.voicesAt ? ` · ${esc(conn.voicesAt.slice(0, 10))}` : ""}. ${boton}</p>${sv ? `<p class="fm-help">ID de voz seleccionado <code>${esc(sv)}</code></p>` : ""}`;
}

/** Guarda el formato de IDs que recibe planDelDia. */
export function selectorVocesMultiples(conn: Connection | undefined, sv: string, attrs: string): string {
  if (!conn || conn.kind !== "elevenlabs" || sv.includes("{{")) return `<input type="text" ${attrs} value="${esc(sv)}" placeholder="{{vars.VOCES}}" spellcheck="false"><p class="fm-help">Elige una conexión ElevenLabs para seleccionar varias voces por nombre. También puedes usar una referencia del flujo.</p>`;
  const ids = sv.split(",").map(x=>x.trim()).filter(Boolean).map(id => { try { return resolverIdVoz(conn, id); } catch { return id; } }), voices = vocesDisponibles(conn);
  const unknown = ids.filter(id=>!voices.some(v=>v.id===id));
  return `<select multiple size="${Math.min(6, Math.max(3, voices.length))}" ${attrs} aria-label="Voces de los personajes">${voices.map(v=>`<option value="${esc(v.id)}" ${ids.includes(v.id)?"selected":""}>${esc(v.name)}${v.idioma?" · "+esc(v.idioma):""}</option>`).join("")}${unknown.map(id=>`<option value="${esc(id)}" selected>${esc(id)} · guardada fuera del catálogo</option>`).join("")}</select><p class="fm-help">${esc(conn.name)} · usa Ctrl o Cmd para elegir varias. Se guardan sus IDs y se reutilizan en el flujo.</p><button type="button" class="btn sm" data-act="voices" data-conn="${esc(conn.id)}">Actualizar voces</button>${ids.length?`<details><summary>IDs seleccionados (${ids.length})</summary><code>${ids.map(esc).join(", ")}</code></details>`:""}`;
}
