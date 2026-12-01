/**
 * Matemática pura del motor de render de los temas (sin three ni DOM): paleta cerrada, tramado ordenado y rampa suave.
 * El shader del modo «pixel» (webview/pixel.ts) calcula lo mismo; aquí queda la versión que se prueba entrada → salida.
 */
import { parseColor } from "./theme";

export type RGB = [number, number, number];
/** Colores CSS → [r,g,b] 0–255 (lo inválido se salta). */
export function paletteRgb(colors: string[]): RGB[] {
  const out: RGB[] = [];
  for (const c of colors) { const p = parseColor(c); if (p) out.push([p.r, p.g, p.b]); }
  return out;
}
/** Matriz de tramado ordenado 4×4 (Bayer), normalizada a (−0.5, 0.5). */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const bayer4 = (x: number, y: number) => (BAYER[((y & 3) << 2) | (x & 3)] + 0.5) / 16 - 0.5;
/** Distancia de color con pesos de percepción (el verde pesa más que el azul). */
const dist = (a: RGB, b: RGB) => { const r = a[0] - b[0], g = a[1] - b[1], bl = a[2] - b[2]; return r * r * 0.3 + g * g * 0.59 + bl * bl * 0.11; };
/** Índice del color de la paleta más cercano (−1 si la paleta está vacía). */
export function nearestIndex(c: RGB, palette: RGB[]): number {
  let best = -1, bd = Infinity;
  for (let i = 0; i < palette.length; i++) { const d = dist(c, palette[i]); if (d < bd) { bd = d; best = i; } }
  return best;
}
/** Lleva un color a la paleta cerrada; `dither` (0–1) lo mueve un poco según la posición del píxel de arte antes de elegir. */
export function quantize(c: RGB, palette: RGB[], dither = 0, x = 0, y = 0): RGB {
  if (!palette.length) return c;
  const o = bayer4(x, y) * dither * 64;
  const i = nearestIndex([c[0] + o, c[1] + o, c[2] + o], palette);
  return palette[i];
}
/** Rampa suave: interpola los tonos (0–255) a `n` pasos para un sombreado continuo. */
export function smoothRamp(tones: number[], n = 32): number[] {
  if (tones.length < 2) return Array.from({ length: n }, () => tones[0] ?? 255);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const f = (i / (n - 1)) * (tones.length - 1), k = Math.min(tones.length - 2, Math.floor(f)), t = f - k;
    out.push(Math.round(tones[k] + (tones[k + 1] - tones[k]) * t));
  }
  return out;
}
/** Resolución del lienzo bajo para un tamaño de píxel de arte (en píxeles CSS). */
export function lowRes(w: number, h: number, pixel: number): { w: number; h: number } {
  const p = Math.max(1, pixel);
  return { w: Math.max(1, Math.round(w / p)), h: Math.max(1, Math.round(h / p)) };
}
