import type { Bot } from "./types";

/**
 * Posición de salida de los bots en la pradera (x, z). Dos bots encimados se confunden al hacer clic y al leer las etiquetas:
 * un bot nuevo recibe un punto libre y los que ya estén encimados se separan (por id, sin tocar nada más del bot).
 */
export const DISTANCIA_MIN = 1.4;
export type Punto = [number, number];

const cerca = (a: Punto, b: Punto, d: number) => Math.hypot(a[0] - b[0], a[1] - b[1]) < d;

/** Un punto a `DISTANCIA_MIN` o más de todos los `ocupados`. Prueba primero `preferida` (si viene), después puntos al azar cada vez más lejos y al final una espiral sin azar. */
export function posicionLibre(ocupados: readonly Punto[], azar: () => number = Math.random, preferida?: Punto): Punto {
  const libre = (p: Punto) => !ocupados.some(o => cerca(o, p, DISTANCIA_MIN));
  if (preferida && libre(preferida)) return preferida;
  for (let i = 0; i < 60; i++) {
    const r = 3 + Math.floor(i / 12) * 1.5, p: Punto = [(azar() - 0.5) * 2 * r, (azar() - 0.5) * 2 * r];
    if (libre(p)) return p;
  }
  for (let k = 1; k < 400; k++) {            // espiral: siempre termina
    const ang = k * 2.399963, r = 0.8 * Math.sqrt(k) * 1.2, p: Punto = [Math.cos(ang) * r, Math.sin(ang) * r];
    if (libre(p)) return p;
  }
  return [ocupados.length * DISTANCIA_MIN, 0];
}

/** Separa los bots de una misma pradera que quedaron a menos de `DISTANCIA_MIN` (o sin posición, todos en [0,0]). El primero se queda; los demás reciben un punto libre. Misma lista si no hay nada que separar. */
export function separarEncimados(bots: Bot[], azar: () => number = Math.random): { bots: Bot[]; cambios: Array<{ id: string; nombre: string; a: Punto }> } {
  const porPradera = new Map<string, Punto[]>(), cambios: Array<{ id: string; nombre: string; a: Punto }> = [];
  const out = bots.map(b => {
    const k = b.pradera ?? "", fijos = porPradera.get(k) ?? porPradera.set(k, []).get(k)!;
    const p: Punto = b.position ?? [0, 0];
    if (!fijos.some(o => cerca(o, p, DISTANCIA_MIN))) { fijos.push(p); return b; }
    const a = posicionLibre(fijos, azar); fijos.push(a); cambios.push({ id: b.id, nombre: b.name, a });
    return { ...b, position: a };
  });
  return cambios.length ? { bots: out, cambios } : { bots, cambios };
}
