/**
 * Runner de la suite (`npm test`): compila una vez y reparte las baterías entre N procesos trabajadores.
 *   node test/correr.mjs                      → suite completa en paralelo (con tope de tiempo)
 *   node test/correr.mjs <bat> [<bat>…]       → solo esas baterías (nombre de batería o de archivo: «chat», «editor», «elevenlabs»…)
 *   node test/correr.mjs --cambios            → solo las baterías afectadas por lo tocado desde la última corrida completa verde (test/mapa-baterias.mjs)
 *   node test/correr.mjs --lista              → nombres de las baterías
 *   --jobs=N  (o PRADERA_TEST_JOBS)           → trabajadores; por defecto el elegido midiendo en este equipo (JOBS_POR_DEFECTO)
 *   --limite=MIN (o PRADERA_TEST_LIMITE_MIN)  → tope de reloj de la corrida COMPLETA (por defecto 15); al pasarse falla y muestra dónde se fue el tiempo
 *   --sin-compilar / --forzar                 → no compilar / recompilar todo
 * Cada trabajador es un proceso `node harness.cjs --worker` con su carpeta temporal propia; las baterías se reparten por duración medida (las más largas primero)
 * y la salida de cada una se imprime junta, sin líneas mezcladas. Mismo formato final: «N ok · M fallas»; código de salida ≠ 0 si algo falla.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fork, execFileSync } from "node:child_process";
import { compilar, RAIZ } from "./compilar.mjs";
import { tablaTiempos, minseg, seg } from "./tiempos.mjs";
import { bateriasPara } from "./mapa-baterias.mjs";

/** Elegido midiendo en este equipo (12 hilos, antivirus activo): ver README «Pruebas». */
export const JOBS_POR_DEFECTO = 4;
/** En un equipo con menos de 8 hilos no se ponen más trabajadores que la mitad de los hilos (cada render de video usa varios). */
const JOBS_EQUIPO = Math.max(1, Math.min(JOBS_POR_DEFECTO, Math.floor(os.cpus().length / 2)));
const LIMITE_MIN_POR_DEFECTO = 15;
const J = (...p) => path.join(RAIZ, ...p);
const HARNESS = J("test/.out/harness.cjs");

const args = process.argv.slice(2);
const flag = n => args.find(a => a.startsWith(`--${n}=`))?.split("=")[1];
/** «chatTests», «eleven-labs», «test/chat.ts», «elevenlabs» → forma canónica para comparar con el nombre de la batería o el de su archivo. */
const canon = p => p.split(/[\\/]/).pop().replace(/\.ts$/, "").replace(/Tests$/, "").replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
const pedidas = args.filter(a => !a.startsWith("--"));
const coincide = (b, p) => canon(p) === b.nombre || canon(p) === path.basename(b.archivo, ".ts") || canon(p).replace(/-/g, "") === b.nombre.replace(/-/g, "");
const jobs = Math.max(1, Number(flag("jobs") ?? process.env.PRADERA_TEST_JOBS ?? JOBS_EQUIPO) || JOBS_EQUIPO);
const limiteMin = Number(flag("limite") ?? process.env.PRADERA_TEST_LIMITE_MIN ?? LIMITE_MIN_POR_DEFECTO) || LIMITE_MIN_POR_DEFECTO;
const leer = f => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };

async function main() {
  const t0 = Date.now();
  if (!args.includes("--sin-compilar")) await compilar({ forzar: args.includes("--forzar") });
  const todas = JSON.parse(execFileSync(process.execPath, [HARNESS, "--lista"], { encoding: "utf8", cwd: RAIZ, maxBuffer: 1 << 24 }).trim().split("\n").pop());
  if (args.includes("--lista")) { console.log(todas.map(b => `${b.nombre}  (${b.archivo})`).join("\n")); return 0; }

  // ---- qué baterías
  let elegidas = todas, completa = true, motivo = "";
  if (pedidas.length) {
    const desconocidas = pedidas.filter(p => !todas.some(b => coincide(b, p)));
    if (desconocidas.length) { console.error(`baterías desconocidas: ${desconocidas.join(", ")}\ndisponibles: ${todas.map(b => b.nombre).join(", ")}`); return 2; }
    elegidas = todas.filter(b => pedidas.some(p => coincide(b, p)));
    completa = false; motivo = `solo ${elegidas.map(b => b.nombre).join(", ")}`;
  } else if (args.includes("--cambios")) {
    const r = bateriasPara(todas);
    console.log(r.nota);
    if (r.baterias) { elegidas = todas.filter(b => r.baterias.includes(b.nombre)); completa = false; motivo = `por cambios: ${elegidas.map(b => b.nombre).join(", ") || "(ninguna)"}`; }
    if (!elegidas.length) { console.log("\n0 ok · 0 fallas   (nada que correr)"); return 0; }
  }

  // ---- duraciones medidas (las más largas primero)
  const dur = { ...(leer(J("test/duraciones.json")) ?? {}), ...(leer(J("test/.out/duraciones.json")) ?? {}) };
  const orden = [...elegidas].sort((a, b) => (dur[b.nombre] ?? 60_000) - (dur[a.nombre] ?? 60_000));
  const n = Math.min(jobs, orden.length);
  console.log(`corriendo ${orden.length} batería${orden.length === 1 ? "" : "s"} con ${n} trabajador${n === 1 ? "" : "es"}${motivo ? " · " + motivo : ""}${completa ? ` · tope ${limiteMin} min` : ""}\n`);

  const pendientes = [...orden], enCurso = new Map(), resultados = [];
  const exclusivasEnUso = new Set(), reintentadas = new Map();
  const INFRA_NAVEGADOR = /No pude abrir el navegador|de avanzar \(\d+ s sin progreso al abrir el navegador|no respondió en \d+ s/;
  let abortado = false, terminadas = 0;
  const raizTmp = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-test-"));
  const workers = [];

  const imprimir = r => {
    terminadas++;
    console.log(`== ${r.nombre} · ${seg(r.ms).trim()} · ${r.pass} ok · ${r.fail} fallas   [${terminadas}/${orden.length}]`);
    for (const l of r.lineas) console.log(l);
    console.log("");
  };

  await new Promise(resolveTodo => {
    let timer = null;
    const fin = () => { if (timer) clearTimeout(timer); resolveTodo(); };
    if (completa) timer = setTimeout(() => { abortado = true; for (const w of workers) w.proc.kill(); fin(); }, limiteMin * 60_000);

    const siguiente = w => {
      if (abortado) return;
      const i = pendientes.findIndex(b => !b.exclusiva || !exclusivasEnUso.has(b.exclusiva));
      if (i < 0) { w.idle = true; if (!pendientes.length) { w.fin = true; w.proc.send({ fin: true }); } return; }
      const b = pendientes.splice(i, 1)[0];
      if (b.exclusiva) exclusivasEnUso.add(b.exclusiva);
      w.idle = false; w.actual = b; enCurso.set(b.nombre, { desde: Date.now(), worker: w.id });
      w.proc.send({ run: b.nombre });
    };
    const despertar = () => { for (const w of workers) if (w.idle && !w.fin && pendientes.length) siguiente(w); };
    const revisarFin = () => { if (!pendientes.length && !enCurso.size) fin(); };

    for (let id = 0; id < n; id++) {
      const proc = fork(HARNESS, ["--worker"], { cwd: RAIZ, env: { ...process.env, PRADERA_TEST_TMP: path.join(raizTmp, `t${id}`), PRADERA_TEST_WORKER: String(id) }, stdio: ["ignore", "pipe", "pipe", "ipc"] });
      const w = { id, proc, idle: false, actual: null, fin: false, extra: [] };
      workers.push(w);
      const acumula = d => w.extra.push(...String(d).split("\n").filter(Boolean));
      proc.stdout.on("data", acumula); proc.stderr.on("data", acumula);
      proc.on("message", m => {
        if (m.listo) return siguiente(w);
        if (m.resultado) {
          const r = m.resultado, b = w.actual;
          if (w.extra.length) { r.lineas.push(...w.extra.map(l => `  (salida suelta del proceso) ${l}`)); w.extra = []; }
          enCurso.delete(r.nombre); if (b?.exclusiva) exclusivasEnUso.delete(b.exclusiva);
          // Una batería que MURIÓ porque el navegador no abrió (equipo saturado) se repite UNA vez completa y su primer intento se descarta; queda a la vista.
          const muerte = r.lineas.find(l => /^\s+FAIL la batería «.*» terminó con una excepción/.test(l) && INFRA_NAVEGADOR.test(l));
          if (muerte && b && !reintentadas.has(b.nombre) && !abortado) {
            reintentadas.set(b.nombre, r.ms);
            console.log(`== ${r.nombre} · ↻ reintento: el navegador no abrió (equipo saturado) tras ${seg(r.ms).trim()}; se descartan sus ${r.pass + r.fail} pruebas y se repite entera\n   ${muerte.trim().slice(0, 220)}\n`);
            pendientes.unshift(b); w.actual = null; siguiente(w); despertar(); return;
          }
          r.ms += reintentadas.get(r.nombre) ?? 0;
          if (reintentadas.has(r.nombre)) r.lineas.unshift(`  (esta batería se repitió una vez: el primer intento murió porque el navegador no abrió; sus ${seg(reintentadas.get(r.nombre)).trim()} están sumados al tiempo)`);
          resultados.push(r);
          imprimir(r); w.actual = null; siguiente(w); despertar(); revisarFin();
        }
      });
      proc.on("exit", code => {
        const normal = w.fin; w.fin = true;
        if (abortado || normal) return;
        // caída inesperada del trabajador: la batería en curso falla y el resto sigue en los demás
        const b = w.actual;
        if (b) {
          const r = { nombre: b.nombre, ms: Date.now() - (enCurso.get(b.nombre)?.desde ?? Date.now()), pass: 0, fail: 1, lentas: [], secciones: [], lineas: [`  FAIL el proceso trabajador murió (código ${code}) mientras corría la batería «${b.nombre}»`, ...w.extra.slice(-20)] };
          resultados.push(r); enCurso.delete(b.nombre); if (b.exclusiva) exclusivasEnUso.delete(b.exclusiva); imprimir(r); w.actual = null;
        }
        if (workers.every(x => x.fin)) for (const rest of pendientes.splice(0)) resultados.push({ nombre: rest.nombre, ms: 0, pass: 0, fail: 1, lentas: [], secciones: [], lineas: ["  FAIL no corrió: no quedan trabajadores vivos"] });
        else despertar();
        revisarFin();
      });
    }
  });

  for (const w of workers) { try { w.proc.kill(); } catch { /* ya terminó */ } }
  fs.promises.rm(raizTmp, { recursive: true, force: true }).catch(() => {});

  // ---- resumen
  const total = Date.now() - t0;
  const tabla = tablaTiempos(resultados, total, { top: 30, trabajadores: n });
  const pass = resultados.reduce((a, r) => a + r.pass, 0), fail = resultados.reduce((a, r) => a + r.fail, 0);
  const fallas = resultados.flatMap(r => r.lineas.filter(l => /^\s+FAIL/.test(l)).map(l => `  [${r.nombre}] ${l.trim()}`));
  console.log(tabla);
  if (fallas.length) console.log(`\nFALLAS (${fallas.length})\n${fallas.join("\n")}`);
  if (abortado) {
    const corriendo = [...enCurso.entries()].map(([nom, v]) => `  ${nom.padEnd(18)} sigue corriendo, ya van ${minseg(Date.now() - v.desde)}`);
    const sin = pendientes.map(b => `  ${b.nombre} (sin empezar)`);
    console.log(`\nTOPE DE TIEMPO: la suite pasó de ${limiteMin} min de reloj y se cortó (PRADERA_TEST_LIMITE_MIN cambia el umbral en un equipo lento).\nel tiempo se fue en lo de arriba (baterías terminadas, de la más lenta a la más rápida) y estas no alcanzaron a terminar:\n${[...corriendo, ...sin].join("\n") || "  (ninguna)"}`);
    console.log(`\n${pass} ok · ${fail + 1} fallas`);
    return 1;
  }
  try {
    fs.mkdirSync(J("test/.out"), { recursive: true });
    fs.writeFileSync(J("test/.out/tiempos-paralelo.txt"), `${new Date().toISOString()} · ${completa ? "completa" : motivo} · ${n} trabajadores · reloj ${minseg(total)} · ${pass} ok · ${fail} fallas\n\n${tabla}\n`);
    if (completa && resultados.length === todas.length) {
      fs.writeFileSync(J("test/.out/duraciones.json"), JSON.stringify(Object.fromEntries(resultados.map(r => [r.nombre, r.ms])), null, 1));
      if (!fail) fs.writeFileSync(J("test/.out/ultima-verde.json"), JSON.stringify({ at: t0, pass }));
    }
  } catch { /* no es crítico */ }
  if (completa && total > limiteMin * 60_000) { console.log(`\nTOPE DE TIEMPO: terminó, pero tardó ${minseg(total)} (más de ${limiteMin} min).`); console.log(`\n${pass} ok · ${fail + 1} fallas`); return 1; }
  console.log(`\n${pass} ok · ${fail} fallas   (reloj ${minseg(total)})`);
  return fail ? 1 : 0;
}

main().then(c => process.exit(c), e => { console.error(e); process.exit(1); });
