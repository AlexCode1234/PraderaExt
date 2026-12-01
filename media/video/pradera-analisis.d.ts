/** Lo que media/video/pradera-analisis.js exporta en Node (la parte pura de la regla «movimiento-real»). */
export const MOV: { paso: number; dt: number; ancho: number; fuerte: number; umbral: number; activoMin: number; escalas: number[]; desp: number; borde: number; maxSoloCamara: number; maxPctTiempo: number };
/** Fracción de la miniatura que cambia fuerte entre a y b después de descontar la mejor traslación + escala global (lo que hace una cámara). */
export function residualAlineado(a: ArrayLike<number>, b: ArrayLike<number>, w: number, h: number, o?: Partial<{ escalas: number[]; desp: number; fuerte: number; borde: number }>): { residual: number; bruto: number; escala: number; dx: number; dy: number };
/** Qué escenas solo tienen cámara/fondo (real < activoMin) y qué parte del tiempo suman; ok = a lo más maxSoloCamara escenas y maxPctTiempo %. */
export function juicioMovimiento(escenas: Array<{ escena: number; dur?: number; pares: number; real: number }>, total: number, o?: Partial<{ activoMin: number; maxSoloCamara: number; maxPctTiempo: number }>): { soloCamara: number[]; pctTiempo: number; ok: boolean };
