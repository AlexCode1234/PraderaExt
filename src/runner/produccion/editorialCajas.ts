/** Cajas de las composiciones de plano (las mismas que media/video/editorial/motor.js): el verificador mide el cambio visual dentro de la caja de cada escena. */
export const COMPOS_CAJA: Record<string, { x: number; y: number; w: number; h: number }> = {
  arriba: { x: 70, y: 220, w: 940, h: 880 }, abajo: { x: 70, y: 660, w: 940, h: 830 },
  completa: { x: 0, y: 190, w: 1080, h: 1300 }, flotante: { x: 110, y: 780, w: 860, h: 700 },
};
