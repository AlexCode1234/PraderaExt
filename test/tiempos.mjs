/** Formato de la tabla de tiempos por batería y de las pruebas más lentas (lo usan test/medidor.ts —corrida en serie— y test/correr.mjs —en paralelo—). */
export const seg = ms => (ms / 1000).toFixed(1).padStart(7) + " s";
export const minseg = ms => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`; };

/** resultados: [{ nombre, ms, pass, fail, lentas: [{ bateria, nombre, ms }] }]; totalMs = reloj de la corrida; sumaMs = suma de las baterías (trabajo total). */
export function tablaTiempos(resultados, totalMs, { top = 30, trabajadores = 1 } = {}) {
  const L = [];
  const orden = [...resultados].sort((a, b) => b.ms - a.ms);
  const suma = resultados.reduce((a, r) => a + r.ms, 0);
  L.push("tiempo por batería (de la más lenta a la más rápida)");
  L.push(`  ${"batería".padEnd(18)} ${"tiempo".padStart(9)} ${"pruebas".padStart(8)} ${"fallas".padStart(7)}  % del trabajo`);
  for (const r of orden) L.push(`  ${r.nombre.padEnd(18)} ${seg(r.ms)} ${String(r.pass + r.fail).padStart(8)} ${String(r.fail).padStart(7)}  ${suma ? ((r.ms / suma) * 100).toFixed(1).padStart(5) : "0.0"} %`);
  L.push(`  ${"suma de baterías".padEnd(18)} ${seg(suma)}   (reloj ${minseg(totalMs)} con ${trabajadores} trabajador${trabajadores === 1 ? "" : "es"})`);
  const lentas = resultados.flatMap(r => r.lentas ?? []).sort((a, b) => b.ms - a.ms).slice(0, top);
  L.push("", `las ${lentas.length} pruebas más lentas (tiempo desde la prueba anterior)`);
  lentas.forEach((l, i) => L.push(`  ${String(i + 1).padStart(2)}. ${seg(l.ms)}  [${l.bateria}] ${l.nombre.slice(0, 110)}`));
  const secs = resultados.flatMap(r => r.secciones ?? []).sort((a, b) => b.ms - a.ms).slice(0, 15);
  if (secs.length) { L.push("", `las ${secs.length} secciones más lentas (entre dos títulos de una batería)`); secs.forEach((s, i) => L.push(`  ${String(i + 1).padStart(2)}. ${seg(s.ms)}  [${s.bateria}] ${s.nombre}`)); }
  return L.join("\n");
}
