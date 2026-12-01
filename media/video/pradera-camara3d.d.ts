/** Tipos del rig de cámara 3D (media/video/pradera-camara3d.js). */
export type Vec3 = [number, number, number];
export interface Pose { pos: Vec3; target: Vec3; fov: number; roll: number; foco: number; apertura: number }
export interface OpcionesCamara {
  movimiento?: string; duracion: number; semilla?: number | string; easing?: string; intensidad?: number;
  base?: { pos?: Vec3; target?: Vec3; fov?: number };
  mano?: number; grados?: number; punto?: Vec3; cierre?: number; direccion?: "in" | "out"; foco?: [number, number]; apertura?: number;
  puntos?: Vec3[]; objetivo?: (t: number) => Vec3; retraso?: number;
}
export interface Camara { id: string; duracion: number; semilla: number; easing: string; en(t: number): Pose }
export const LISTA: Array<{ id: string; nombre: string; easing: string; descripcion: string }>;
export const EASINGS: Record<string, (u: number) => number>;
export const MAPA_2D: Record<string, { movimiento: string; intensidad?: number }>;
export const MAPA_3D_A_2D: Record<string, string>;
/** Equivalente de la dirección 2D de un movimiento (3D o 2D); null si no se reconoce. */
export function a2D(nombre: string): string | null;
export function crear(o: OpcionesCamara): Camara;
export function muestrear(o: OpcionesCamara, n: number): Pose[];
export function desde2D(nombre2d: string, extra?: Partial<OpcionesCamara>): { movimiento: string; intensidad?: number } & Partial<OpcionesCamara>;
export function ruido(seed: number, x: number): number;
export function semillaDe(s: unknown): number;
export function hash(seed: number, n: number): number;
export function orbitar(pos0: Vec3, tgt: Vec3, az: number, el: number, r: number): Vec3;
export function yaw(d: Vec3, ang: number): Vec3;
export function pitch(d: Vec3, ang: number): Vec3;
