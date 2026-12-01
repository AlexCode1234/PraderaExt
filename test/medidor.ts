/**
 * Corredor del harness: registra cada batería con su duración y sus pruebas más lentas, y la corre de tres maneras:
 *  - en serie, todas (o las que se pidan por nombre) en este proceso: `npm run test:serie`;
 *  - como trabajador de test/correr.mjs (`--worker`): recibe por IPC «corre la batería X» y devuelve su salida y sus tiempos;
 *  - `--lista`: imprime las baterías registradas (JSON), para el runner.
 * Cada batería tiene su carpeta temporal propia (nada compartido entre baterías) y puertos efímeros (listen(0)).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import * as util from "node:util";
import { tablaTiempos, minseg } from "./tiempos.mjs";

export type Ok = (name: string, cond: unknown, extra?: string) => void;
export type Eq = (name: string, a: unknown, b: unknown) => void;
export interface Bateria {
  nombre: string; archivo: string;
  fn: (ok: Ok, eq: Eq, tmp: string, root: string) => Promise<unknown>;
  /** Recurso exclusivo: dos baterías con el mismo valor no corren a la vez (ver test/correr.mjs). */
  exclusiva?: string;
}
export interface Lenta { bateria: string; nombre: string; ms: number }
/** Una sección = lo que hay entre dos títulos (las líneas sin sangría que imprime cada batería con console.log). */
export interface Seccion { bateria: string; nombre: string; ms: number }
export interface Resultado { nombre: string; ms: number; pass: number; fail: number; lineas: string[]; lentas: Lenta[]; secciones: Seccion[] }

const TOP_POR_BATERIA = 30;

/** Corre UNA batería con sus propios contadores. `capturar` = guarda la salida en `lineas` en vez de imprimirla (trabajadores). */
export async function correrBateria(b: Bateria, raizTmp: string, root: string, capturar: boolean): Promise<Resultado> {
  const r: Resultado = { nombre: b.nombre, ms: 0, pass: 0, fail: 0, lineas: [], lentas: [], secciones: [] };
  let marca = Date.now(), tituloActual = "(inicio)", tituloDesde = Date.now();
  const cerrarSeccion = () => { const t = Date.now(); if (t - tituloDesde > 0) r.secciones.push({ bateria: b.nombre, nombre: tituloActual, ms: t - tituloDesde }); tituloDesde = t; };
  const orig = { log: console.log, info: console.info, warn: console.warn, error: console.error };
  const emitir = (...a: unknown[]) => { const s = util.format(...a); if (s && !/^\s/.test(s)) { cerrarSeccion(); tituloActual = s.trim().slice(0, 90); } if (capturar) r.lineas.push(s); else orig.log(s); };
  if (capturar) { console.log = console.info = console.warn = console.error = emitir; }
  const ok: Ok = (name, cond, extra = "") => {
    const t = Date.now(); r.lentas.push({ bateria: b.nombre, nombre: name, ms: t - marca }); marca = t;
    if (r.lentas.length > TOP_POR_BATERIA * 4) { r.lentas.sort((x, y) => y.ms - x.ms); r.lentas.length = TOP_POR_BATERIA; }
    if (cond) { r.pass++; emitir(`  ok   ${name}`); } else { r.fail++; emitir(`  FAIL ${name} ${extra}`); }
  };
  const eq: Eq = (name, a, c) => ok(name, JSON.stringify(a) === JSON.stringify(c), `→ ${JSON.stringify(a)} ≠ ${JSON.stringify(c)}`);
  const tmp = path.join(raizTmp, b.nombre);
  fs.mkdirSync(tmp, { recursive: true });
  const t0 = Date.now(); marca = t0;
  try { await b.fn(ok, eq, tmp, root); }
  catch (e) { r.fail++; emitir(`  FAIL la batería «${b.nombre}» terminó con una excepción: ${(e as Error)?.stack ?? e}`); }
  finally { if (capturar) Object.assign(console, orig); }
  cerrarSeccion();
  r.ms = Date.now() - t0;
  r.lentas.sort((x, y) => y.ms - x.ms); r.lentas.length = Math.min(r.lentas.length, TOP_POR_BATERIA);
  fs.promises.rm(tmp, { recursive: true, force: true }).catch(() => {});
  return r;
}

export function correrHarness(todas: Bateria[], root: string): void {
  const args = process.argv.slice(2);
  if (args.includes("--lista")) { console.log(JSON.stringify(todas.map(b => ({ nombre: b.nombre, archivo: b.archivo, exclusiva: b.exclusiva })))); process.exit(0); }

  if (args.includes("--worker")) {
    const raiz = process.env.PRADERA_TEST_TMP || fs.mkdtempSync(path.join(os.tmpdir(), "pradera-test-"));
    process.on("disconnect", () => process.exit(1));
    process.on("message", async (m: { run?: string; fin?: boolean }) => {
      if (m.fin) { await fs.promises.rm(raiz, { recursive: true, force: true }).catch(() => {}); process.exit(0); }
      const b = todas.find(x => x.nombre === m.run);
      if (!b) { process.send!({ error: `no existe la batería «${m.run}»` }); return; }
      process.send!({ resultado: await correrBateria(b, raiz, root, true) });
    });
    process.send!({ listo: true });
    return;
  }

  // ---- serie (npm run test:serie): en este proceso, con la salida en vivo
  const pedidas = args.filter(a => !a.startsWith("--"));
  const canon = (p: string) => p.split(/[\\/]/).pop()!.replace(/\.ts$/, "").replace(/Tests$/, "").replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
  const elegidas = pedidas.length ? todas.filter(b => pedidas.some(p => canon(p) === b.nombre || canon(p) === path.basename(b.archivo, ".ts"))) : todas;
  (async () => {
    const t0 = Date.now();
    const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-test-"));
    const resultados: Resultado[] = [];
    for (const b of elegidas) resultados.push(await correrBateria(b, raiz, root, false));
    await fs.promises.rm(raiz, { recursive: true, force: true }).catch(() => {});
    const pass = resultados.reduce((a, r) => a + r.pass, 0), fail = resultados.reduce((a, r) => a + r.fail, 0), total = Date.now() - t0;
    const tabla = tablaTiempos(resultados, total, { top: 30, trabajadores: 1 });
    console.log(`\n${tabla}`);
    try { fs.mkdirSync(path.join(root, "test", ".out"), { recursive: true }); fs.writeFileSync(path.join(root, "test", ".out", "tiempos-serie.txt"), `${new Date().toISOString()} · serie · ${minseg(total)} · ${pass} ok · ${fail} fallas\n\n${tabla}\n`); } catch { /* no es crítico */ }
    console.log(`\n${pass} ok · ${fail} fallas`);
    process.exit(fail ? 1 : 0);
  })().catch(e => { console.error(e); process.exit(1); });
}
