/**
 * COLA DE sd-cli (stable-diffusion.cpp): UN solo proceso sd-cli vivo a la vez en todo el motor.
 * La imagen local (FLUX) y el video local (Wan) comparten esta cola: con 8 GB de VRAM dos modelos a la vez revientan la GPU.
 * (Aparte, el candado «gpu» del paralelo (paralelo.ts) evita que dos RAMAS del flujo pidan la GPU a la vez.)
 */
let chain: Promise<unknown> = Promise.resolve();
export const sdStats = { live: 0, peak: 0, queued: 0, done: 0 };
export function enqueueSd<T>(fn: () => Promise<T>): Promise<T> {
  sdStats.queued++;
  const run = chain.then(async () => { sdStats.queued--; sdStats.live++; sdStats.peak = Math.max(sdStats.peak, sdStats.live); try { return await fn(); } finally { sdStats.live--; sdStats.done++; } });
  chain = run.catch(() => undefined);
  return run;
}
