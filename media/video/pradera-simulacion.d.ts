/** Tipos de la caja de la simulación (media/video/pradera-simulacion.js). */
export const LIMITES: { msCuadro: number; msEspera: number; msArranque: number; msTotal: number; cuadrosPrueba: number; varianzaMin: number; cambioMin: number; maxCaracteres: number; previasPorSeg: number; maxPrevias: number; anchoPrevia: number; zonaMax: number; movDt: number; movMin: number; movPares: number };
export const PROHIBIDOS: Array<[RegExp, string]>;
/** Errores del pre-chequeo de tokens (lista vacía = pasa). */
export function prechequeo(codigo: unknown): string[];
export function semillaDe(x: unknown): number;
/** PRNG con semilla: mismo (semilla) = misma secuencia. */
export function azarDe(semilla: unknown): () => number;
/** Fuente del Worker de la caja (preludio + función del usuario + despachador). */
export function fuenteWorker(codigo: string, o?: { estilo?: "2d" | "3d"; three?: string; /** fuente del kit PK (pradera-kit.js) */ kit?: string }): string;
/** srcdoc del iframe de la caja (CSP sin red ni eval). */
export function htmlCaja(): string;
export function tiemposPrueba(len: number, n: number): number[];
export interface CajaZona { x: number; y: number; w: number; h: number; nombre?: string }
/** Zonas libres de una escena animada: arriba la capa de texto, abajo el subtítulo (unidades lógicas). */
export function zonasLibres(L: { W: number; H: number; seguro: { x: number; y: number; w: number; h: number } }): { texto: CajaZona; subtitulos: CajaZona };
export function lumHex(c: unknown): number | null;
export function ocupacion(v: ArrayLike<number>, mw: number, w: number, h: number, caja: CajaZona, fondo: number): number;
