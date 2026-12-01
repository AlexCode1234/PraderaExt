import type { ConnectionInfo, FromWebview } from "../src/types";
import { vocesDisponibles } from "../src/voces";
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const abiertas = new Map<string, boolean>();

export function vocesGuardadasHtml(c: ConnectionInfo): string {
  if (c.kind !== "elevenlabs") return "";
  const propias = c.savedVoices ?? [], lista = vocesDisponibles(c);
  return `<details class="voice-library" data-voice-library="${esc(c.id)}" ${(abiertas.get(c.id) ?? propias.length === 0) ? "open" : ""}><summary>Mis voces guardadas · ${propias.length}</summary>
    <p class="help">Guarda un nombre y el ID una vez. Puedes elegirla por nombre en tus bots; actualizar el catálogo conserva tus nombres.</p>
    ${propias.map(v => `<div class="voice-saved"><div><b>${esc(v.name)}</b>${v.idioma ? `<span class="help"> · ${esc(v.idioma)}</span>` : ""}<details><summary>Ver ID</summary><code>${esc(v.id)}</code></details></div><button type="button" class="btn sm" data-voice-remove="${esc(v.id)}" data-voice-conn="${esc(c.id)}" aria-label="Quitar ${esc(v.name)} de mis voces guardadas">Quitar de guardadas</button></div>`).join("")}
    <form data-voice-save="${esc(c.id)}" class="voice-save-form">
      <label>Nombre para reutilizarla<input name="nombre" required placeholder="Valeria" autocomplete="off"></label>
      <label>ID de ElevenLabs<input name="idVoz" required placeholder="ID de la voz" spellcheck="false" autocomplete="off"></label>
      <label>Idioma o acento<input name="idioma" placeholder="Español de México" autocomplete="off"></label>
      <button type="submit" class="btn pri">Guardar voz</button>
    </form>
    <label>Voz predeterminada de esta conexión<select data-voice-default="${esc(c.id)}"><option value="" ${!c.voice ? "selected" : ""}>Elegir en cada bot</option>${lista.map(v => `<option value="${esc(v.id)}" ${v.id === c.voice ? "selected" : ""}>${esc(v.name)}${v.idioma ? ` · ${esc(v.idioma)}` : ""}</option>`).join("")}${c.voice && !lista.some(v => v.id === c.voice) ? `<option selected value="${esc(c.voice)}">${esc(c.voice)} · actual</option>` : ""}</select></label>
  </details>`;
}

export function bindVocesGuardadas(root: HTMLElement, o: { post(m: FromWebview): void; toast(m: string, level?: "info" | "warn" | "error"): void }) {
  root.querySelectorAll<HTMLDetailsElement>("[data-voice-library]").forEach(d => { d.ontoggle = () => abiertas.set(d.dataset.voiceLibrary!, d.open); });
  root.querySelectorAll<HTMLFormElement>("form[data-voice-save]").forEach(form => { form.onsubmit = e => {
    e.preventDefault();
    const valor = (name: string) => (form.elements.namedItem(name) as HTMLInputElement).value.trim();
    const name = valor("nombre"), id = valor("idVoz");
    if (!name || !id) { o.toast("Escribe el nombre y el ID de la voz.", "warn"); return; }
    abiertas.set(form.dataset.voiceSave!, true);
    o.post({ type: "conn:voiceSave", id: form.dataset.voiceSave!, voice: { id, name, idioma: valor("idioma") } });
  }; });
  root.querySelectorAll<HTMLButtonElement>("[data-voice-remove]").forEach(b => { b.onclick = () => o.post({ type: "conn:voiceRemove", id: b.dataset.voiceConn!, voice: b.dataset.voiceRemove! }); });
  root.querySelectorAll<HTMLSelectElement>("[data-voice-default]").forEach(s => { s.onchange = () => o.post({ type: "conn:voiceDefault", id: s.dataset.voiceDefault!, voice: s.value }); });
}
