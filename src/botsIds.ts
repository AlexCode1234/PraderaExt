import type { Bot } from "./types";

/**
 * Ids de bots estables y únicos. Todo en Pradera (la escena 3D, la ficha, el borrado, las corridas) identifica al bot por `id`:
 * con dos bots del mismo id la escena dibuja UNO solo y un clic abre el primero de la lista aunque la etiqueta diga otro.
 */
export function idsRepetidos(bots: readonly Pick<Bot, "id">[]): string[] {
  const visto = new Set<string>(), rep = new Set<string>();
  for (const b of bots) { const id = typeof b?.id === "string" ? b.id : ""; if (!id || visto.has(id)) rep.add(id); visto.add(id); }
  return [...rep];
}

/** Un id corto libre (`gen` produce candidatos; por defecto 8 caracteres al azar). */
export function idLibre(usados: ReadonlySet<string>, gen: () => string): string {
  for (let i = 0; i < 50; i++) { const id = gen(); if (id && !usados.has(id)) return id; }
  for (let n = 1; ; n++) { const id = `${gen() || "bot"}${n}`; if (!usados.has(id)) return id; }
}

/** Repara una lista con ids vacíos o repetidos: el primero de cada id lo conserva; los demás reciben un id nuevo. Devuelve la misma lista si no hay nada que reparar. */
export function repararIds(bots: Bot[], gen: () => string): { bots: Bot[]; cambios: Array<{ de: string; a: string; nombre: string }> } {
  if (!idsRepetidos(bots).length) return { bots, cambios: [] };
  const usados = new Set(bots.map(b => b.id).filter(Boolean)), visto = new Set<string>(), cambios: Array<{ de: string; a: string; nombre: string }> = [];
  const out = bots.map(b => {
    if (b.id && !visto.has(b.id)) { visto.add(b.id); return b; }
    const a = idLibre(usados, gen); usados.add(a); visto.add(a); cambios.push({ de: b.id ?? "", a, nombre: b.name });
    return { ...b, id: a };
  });
  return { bots: out, cambios };
}
