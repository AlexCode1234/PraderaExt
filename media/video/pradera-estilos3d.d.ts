/** Tipos de los estilos de la capa 3D (media/video/pradera-estilos3d.js). */
export interface Impacto { at: number; cuadros: number }
export interface FaseImpacto { activa: boolean; k: number; n: number; modo: "umbral" | "lineas-negras" | "lineas-blancas" | "flash" | null }
export interface Velocidad { modo: "radial" | "lineal"; at: number; dur: number; intensidad: number; centro: [number, number]; angulo: number; densidad: number; tinta: "blanco" | "negro" }
export const ESTILOS: Record<string, { id: string; nombre: string; descripcion: string; defecto: Record<string, unknown> }>;
export const CAPAS: { fondo: number; medio: number; frente: number };
export const FORMAS: string[];
export const TIPOS_CAPA: string[];
export const MODOS_IMPACTO: string[];
export function normalizarEstilo(id: string, p?: unknown): { ok: boolean; errores: string[]; valor: Record<string, any> | null };
export function normalizarImpactos(lista: unknown, er?: string[]): Impacto[];
export function normalizarVelocidad(v: unknown, er?: string[]): Velocidad | null;
export function faseImpacto(t: number, fps: number, impactos?: Impacto[]): FaseImpacto;
export function impactosDeSfx(sfx: Array<{ at: number; type: string }>, o?: { tipos?: string[]; cuadros?: number }): Impacto[];
export function envolventeVelocidad(t: number, v: Velocidad | null): number;
export function contornoPapel(forma: string, ancho: number, alto: number, semilla: number, irreg?: number): Array<[number, number]>;
export function planosAuto(items: Array<Record<string, any>>): Array<Record<string, any>>;
export function validarEscena(spec: unknown, camara?: { LISTA: Array<{ id: string }>; MAPA_2D: Record<string, unknown> }): string[];
export function mulberry(seed: number): () => number;
