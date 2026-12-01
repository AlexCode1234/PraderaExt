import type { AnimName } from "./types";

export const PERSONAJES = {
  samoyedo: { nombre: "Lia", especie: "Samoyedo esponjoso" },
  gata: { nombre: "Homura", especie: "Gata negra curiosa" },
  robot: { nombre: "Tuerca", especie: "Robot barril" },
  zorro: { nombre: "Timón", especie: "Zorro rojo" },
  mapache: { nombre: "Kawaii", especie: "Mapache de cola anillada" },
} as const;
export const PERSONA_IDS = Object.keys(PERSONAJES) as Array<keyof typeof PERSONAJES>;
export const ANIM_FAUNA: Record<string, AnimName[]> = {
  zorro: ["hide"], mapache: ["upright", "carry", "scan", "lift", "place", "pet"],
};
/** Marcha mira a +Z. Los GLB nuevos usan ese eje; los modelos originales apuntan a -Z. */
export const giroModelo = (file: string) => /^(zorro|mapache)\.glb$/i.test(file) ? 0 : Math.PI;
