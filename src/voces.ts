import type { Connection, ConnVoice } from "./types";

const nombreNormal = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLowerCase();

/** El catálogo remoto puede cambiar; los nombres elegidos por la persona se conservan por separado. */
export function vocesDisponibles(c: Pick<Connection, "voices" | "savedVoices">): ConnVoice[] {
  const remotas = new Map((c.voices ?? []).map(v => [v.id, v]));
  const propias = (c.savedVoices ?? []).map(v => ({ ...remotas.get(v.id), ...v }));
  const ids = new Set(propias.map(v => v.id));
  return [...propias, ...(c.voices ?? []).filter(v => !ids.has(v.id))];
}

export function guardarVozNombrada(anteriores: readonly ConnVoice[], voz: { id: string; name: string; idioma?: string }): ConnVoice[] {
  const id = String(voz.id ?? "").trim(), name = String(voz.name ?? "").trim().replace(/\s+/g, " ");
  if (!/^[A-Za-z0-9]{6,40}$/.test(id)) throw new Error("Escribe el ID de la voz de ElevenLabs, no el ID de la conexión.");
  if (!name) throw new Error("Dale un nombre a la voz para poder reutilizarla.");
  const nueva: ConnVoice = { id, name, ...(voz.idioma?.trim() ? { idioma: voz.idioma.trim() } : {}) };
  return [...anteriores.filter(v => v.id !== id), nueva];
}

/** Un nombre se resuelve antes de validar como ID: «Valeria» también tiene forma alfanumérica. */
export function resolverIdVoz(c: Pick<Connection, "voice" | "voices" | "savedVoices">, referencia?: string): string {
  const r = String(referencia || c.voice || "").trim();
  const catalogo = vocesDisponibles(c);
  const porId = catalogo.find(v => v.id === r); if (porId) return porId.id;
  const porNombre = catalogo.filter(v => nombreNormal(v.name) === nombreNormal(r));
  if (porNombre.length === 1) return porNombre[0].id;
  if (porNombre.length > 1) throw new Error(`Hay varias voces llamadas «${r}»: elige la voz por su ID.`);
  if (/^[A-Za-z0-9]{6,40}$/.test(r)) return r;
  throw new Error(r ? `No hay una voz guardada llamada «${r}». Guárdala con su nombre e ID o elígela de la lista.` : "Elige una voz guardada o escribe su ID de ElevenLabs.");
}
