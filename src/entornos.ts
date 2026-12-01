export const ENTORNOS = {
  pradera: "Pradera cordillerana", playa: "La Serena",
  desierto: "Atacama", chiloe: "Isla Aucar · Chiloé",
} as const;
export type Entorno = keyof typeof ENTORNOS;
export const MAREA_HORAS = 6, MAREA_ALTA = 0.36;
export const FLORACION_MINUTOS = 6;
export function minutosFloracion(value: unknown) {
  const n = typeof value === "number" || typeof value === "string" ? Number(String(value).replace(",", ".")) : NaN;
  return Number.isFinite(n) && n >= 1 && n <= 60 ? n : FLORACION_MINUTOS;
}
const smooth = (x: number) => { const u = Math.min(1,Math.max(0,x)); return u*u*(3-2*u); };
export function intensidadFloracion(seconds: number, minutes: number) {
  const period = minutosFloracion(minutes)*60;
  const phase = ((seconds-14) % period + period) % period;
  const bloom = Math.min(110,period*.35);
  return smooth(phase/6) * (1-smooth((phase-bloom+8)/8));
}
/** Apariciones separadas. Primero un soplido; luego alternan saltos y soplidos. */
export function avistamiento(seconds: number) {
  if (seconds < 18) return null;
  const elapsed=seconds-18, cycle=Math.floor(elapsed/74), t=elapsed%74;
  return t < 7.8 ? { t, jump: cycle % 2 === 1, side: cycle % 4 < 2 ? 1 : -1 } : null;
}
export const TRAVESIAS_AUCAR = {
  isla: [[-.4,-1.7],[-1.15,.55],[1.75,-2.35],[2.1,.2]],
  bosque: [[2.65,13.25],[4.5,14.3],[.5,15.2],[-1.7,14.65]],
} as const;
export function esEntorno(value: unknown): value is Entorno {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(ENTORNOS, value);
}
export function horasMarea(value: unknown): number {
  const n = typeof value === "number" || typeof value === "string" ? Number(String(value).replace(",", ".")) : NaN;
  return Number.isFinite(n) && n >= 0.25 && n <= 24 ? n : MAREA_HORAS;
}
export function alturaMarea(at: number, hours: number) {
  const turn = horasMarea(hours) * 3_600_000;
  return MAREA_ALTA * Math.cos(Math.PI * ((at % (turn * 2)) / turn));
}
export const PASARELA = [[-0.5, 2.25], [1.35, 6.4], [2.35, 11.1]] as const;
export const PUENTE_Y = 0.98, PUENTE_ANCHO = 1.68;
export function distanciaPasarela(x: number, z: number) {
  let best = Infinity;
  for (let i = 1; i < PASARELA.length; i++) {
    const [ax, az] = PASARELA[i - 1], [bx, bz] = PASARELA[i];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}
export function alturaTierra(entorno: Exclude<Entorno, "pradera">, x: number, z: number) {
  const ripples = Math.sin(x * 0.48 + z * 0.34) * Math.cos(z * 0.6 - x * 0.15);
  if (entorno === "playa") {
    const shore = -4.5 + 0.67 * Math.sin(x * 0.15) + x * 0.085;
    return Math.max(-2, Math.min(1.05, (z - shore) * 0.22)) + 0.07 * ripples;
  }
  if (entorno === "desierto") {
    const outer = Math.max(0, Math.hypot(x, z) - 7);
    return 0.17 * ripples + Math.min(3, outer * 0.22) * (0.6 + 0.4 * Math.sin(x * 0.25 - z * .18));
  }
  const r = Math.hypot(x / 6.4, (z + 0.9) / 4.55) + 0.026 * ripples;
  const island = Math.min(1.33, (1.23 - r) * 3.25) + 0.035 * ripples;
  const mainland = Math.min(1.42, (z - 9.65 + Math.sin(x * .19) * .32) * .7);
  return Math.max(-2, island, mainland);
}
export function sueloEntorno(entorno: Exclude<Entorno, "pradera">, x: number, z: number) {
  const ground = alturaTierra(entorno, x, z);
  return entorno === "chiloe" && distanciaPasarela(x, z) <= PUENTE_ANCHO / 2 ? Math.max(ground, PUENTE_Y) : ground;
}
export const limiteAgua = (entorno: Entorno) => entorno === "chiloe" ? MAREA_ALTA : entorno === "playa" ? MAREA_ALTA + .14 : -Infinity;
