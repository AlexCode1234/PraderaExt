/** Tipos mínimos del kit de animación PK (media/video/pradera-kit.js) para el lado del motor (Node). En la caja el código lo usa como `PK`. */
export const version: string;
export const RIG: string;
export const ACCIONES: string[];
export const EXPRESIONES: string[];
export const PERSONAJES: Record<string, { nombre: string; forma: string; paleta: Record<string, string> }>;
/** Activos que nombra el código (literales). */
export function activosDe(codigo: string): { modelos: string[]; imagenes: string[] };
export function ik2(o: [number, number], t: [number, number], L1: number, L2: number, flex?: number): { codo: [number, number]; fin: [number, number]; alcanza: boolean };
export function resorte(t: number, k?: number, d?: number): number;
export function bocaTexto(texto: string, t: number, cps?: number): number | string;
export function cuadro(ctx: unknown, t: number, w: number, h: number, paleta?: Record<string, string>): unknown;
export function personaje(id: string, o?: { paleta?: Record<string, string>; estilo?: "plano" | "papel"; clave?: string }): any;
export const fisica: { caida(t: number, t0: number, y0: number, suelo: number, o?: { g?: number; rebote?: number; v0?: number }): { y: number; golpes: number[]; enSuelo: boolean } };
/** Estilo collage «pradera.collage/1»: recortes estáticos superpuestos en stop-motion (tiempo cuantizado + jitter por semilla). Ver skills/animacion-collage.md. */
export const collage: {
  version: string; PAL: Record<string, string>;
  tq(o?: { fps?: number }, t?: number): number; cuadro(o?: { fps?: number }): number; config(o: { fps?: number; semilla?: unknown }): { fps: number; semilla: unknown };
  jitter(clave: string, o?: { amp?: number; giro?: number; fps?: number }): { x: number; y: number; r: number };
  entrada(e: unknown, clave: string, o?: { fps?: number }): { dx: number; dy: number; rot: number; s: number; sy: number; vis: boolean; cinta: number };
  escena(def: Record<string, unknown>): Record<string, { x: number; y: number; w: number; h: number; rot: number }>;
  [k: string]: any;
};
