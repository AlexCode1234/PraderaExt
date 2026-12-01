/**
 * EDITORIAL · corredor de laboratorio en el navegador sin cabeza (el mismo Chrome/Edge que dibuja el video).
 * Lo usan los laboratorios que escribe el modelo: el minijuego de Código Arcade y el script de medición de TuCanalDev.
 * Aislamiento: el navegador de `launchBrowser` ya resuelve todos los dominios a NOTFOUND (sin red); aquí además se corta cualquier petición que no sea la propia página,
 * y el código del modelo nunca toca el sistema de archivos del equipo ni el disco más allá de la carpeta del laboratorio.
 * Los fragmentos de código que el video muestra se sacan del código REAL entre marcas `// >>> PASO n | título | ventana | explicación` y `// <<<` (nada se reescribe).
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { closeBrowser, findBrowser, launchBrowser } from "../video";

export interface Fragmento { n: number; titulo: string; /** Segundos de la corrida donde se ve el efecto de este paso (juego). */ ventana?: [number, number]; explicacion: string; lineas: string[] }
export const MAX_LINEA = 44, MAX_LINEAS_FRAGMENTO = 8;
const MARCA = /^\s*\/\/\s*>>>\s*PASO\s*(\d+)\s*\|([^|\n]*)(?:\|([^|\n]*))?(?:\|(.*))?$/i, FIN = /^\s*\/\/\s*<<<\s*$/;
/** Fragmentos reales entre marcas. Las líneas son las del código tal cual (solo se quita la sangría común). Devuelve también lo que sale mal, para dárselo al modelo. */
export function fragmentosDe(codigo: string): { fragmentos: Fragmento[]; avisos: string[] } {
  const L = codigo.replace(/\r/g, "").split("\n"), out: Fragmento[] = [], avisos: string[] = []; let cur: Fragmento | undefined;
  for (const l of L) {
    const m = MARCA.exec(l);
    if (m) { if (cur) avisos.push(`el paso ${cur.n} no se cerró con «// <<<» antes del siguiente`); const v = /^\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*$/.exec(m[3] ?? ""); cur = { n: Number(m[1]), titulo: m[2].trim(), ...(v ? { ventana: [Number(v[1]), Number(v[2])] as [number, number] } : {}), explicacion: (m[4] ?? "").trim(), lineas: [] }; out.push(cur); continue; }
    if (FIN.test(l)) { cur = undefined; continue; }
    if (cur) cur.lineas.push(l);
  }
  if (cur) avisos.push(`el paso ${cur.n} no se cerró con «// <<<»`);
  for (const f of out) {
    while (f.lineas.length && !f.lineas[0].trim()) f.lineas.shift(); while (f.lineas.length && !f.lineas.at(-1)!.trim()) f.lineas.pop();
    f.lineas = f.lineas.filter(x => x.trim());
    const sang = Math.min(...f.lineas.filter(x => x.trim()).map(x => /^\s*/.exec(x)![0].length), 99); if (Number.isFinite(sang) && sang > 0 && sang < 99) f.lineas = f.lineas.map(x => x.slice(sang));
    if (!f.lineas.length) avisos.push(`el paso ${f.n} («${f.titulo}») no tiene líneas de código entre sus marcas`);
    if (f.lineas.length > MAX_LINEAS_FRAGMENTO) avisos.push(`el paso ${f.n} tiene ${f.lineas.length} líneas: se leen mal en un teléfono, deja ${MAX_LINEAS_FRAGMENTO} como máximo`);
    const largas = f.lineas.filter(x => x.length > MAX_LINEA); if (largas.length) avisos.push(`el paso ${f.n} tiene ${largas.length} línea(s) de más de ${MAX_LINEA} caracteres («${largas[0].trim().slice(0, 40)}…»): se cortan en pantalla; pártelas`);
    if (!f.explicacion) avisos.push(`el paso ${f.n} no trae su explicación (cuarto campo de la marca)`);
  }
  if (out.length < 3) avisos.push(`hay ${out.length} paso(s) marcado(s): pon 3 o 4 con «// >>> PASO n | título | ventana | explicación» y «// <<<»`);
  return { fragmentos: out.sort((a, b) => a.n - b.n), avisos };
}
/** Primer bloque de código ``` de una respuesta del modelo (o el texto entero si no hay vallas). */
export function bloqueDeCodigo(txt: string): string {
  const m = /```(?:javascript|js|html)?[ \t]*\r?\n([\s\S]*?)```/i.exec(txt); if (m) return m[1].trim();
  const abierto = /```(?:javascript|js|html)?[ \t]*\r?\n([\s\S]*)$/i.exec(txt); return (abierto ? abierto[1] : txt).trim();
}
/** Campo «CLAVE: texto» de una respuesta del modelo (una línea). */
export const campoDe = (txt: string, clave: string): string => new RegExp(`^\\s*${clave}\\s*:\\s*(.+)$`, "im").exec(txt)?.[1].trim() ?? "";

export interface ResultadoPagina<T> { ok: boolean; errores: string[]; valor?: T }
/**
 * Abre `html` (archivo dentro de `dir`) sin red, corre `fn` en la página y devuelve su valor. Un bucle infinito o un código que tarda más de `limiteMs` se corta con un error claro.
 * `fn` es el TEXTO de una función `async () => …` evaluada en la página.
 */
export async function correrEnPagina<T>(o: { html: string; fn: string; limiteMs?: number; navegador?: string; anchoVista?: number; altoVista?: number }): Promise<ResultadoPagina<T>> {
  const exe = findBrowser(o.navegador); if (!exe) return { ok: false, errores: ["no encuentro Chrome ni Edge para correr el laboratorio"] };
  const live: { browser?: Awaited<ReturnType<typeof launchBrowser>>; profile?: string } = {}, errores: string[] = [], limite = o.limiteMs ?? 45_000;
  const browser = await launchBrowser(exe, live, () => false, 60_000, "correr el laboratorio", false);
  try {
    const page = await browser.newPage(); await page.setViewport({ width: o.anchoVista ?? 480, height: o.altoVista ?? 360, deviceScaleFactor: 1 });
    const propia = pathToFileURL(path.resolve(o.html)).href;
    await page.setRequestInterception(true);
    page.on("request", r => { const u = r.url(); if (u === propia || u.startsWith("data:") || u.startsWith("blob:") || u === "about:blank") void r.continue(); else { errores.push(`el código pidió un recurso externo (${u.slice(0, 60)}): el laboratorio no tiene red ni lee archivos`); void r.abort(); } });
    page.on("pageerror", e => errores.push(String((e as Error).message ?? e).slice(0, 300)));
    page.on("console", m => { if (m.type() === "error") errores.push(m.text().slice(0, 300)); });
    await page.goto(propia);
    const previos = await page.evaluate(() => ((window as unknown as { __errores?: string[] }).__errores ?? []).slice());
    errores.push(...previos);
    let colgado = false, valor: T | undefined;
    const corre = page.evaluate(`(${o.fn})()`).then(v => { valor = v as T; }, (e: unknown) => { errores.push(String((e as Error).message ?? e).slice(0, 300)); });
    await Promise.race([corre, new Promise<void>(r => setTimeout(() => { colgado = true; r(); }, limite))]);
    if (colgado) { errores.push(`el código no terminó en ${Math.round(limite / 1000)} s (¿un bucle infinito?)`); return { ok: false, errores: [...new Set(errores)] }; }
    const tarde = await page.evaluate(() => ((window as unknown as { __errores?: string[] }).__errores ?? []).slice()).catch(() => [] as string[]); errores.push(...tarde);
    const unicos = [...new Set(errores)];
    return { ok: unicos.length === 0, errores: unicos, valor };
  } catch (x) { return { ok: false, errores: [...new Set([...errores, String((x as Error).message ?? x).slice(0, 300)])] }; }
  finally { await Promise.race([closeBrowser(browser), new Promise(r => setTimeout(r, 15_000))]).catch(() => undefined); }
}
export const escribirArchivo = (dir: string, f: string, txt: string): string => { fs.mkdirSync(dir, { recursive: true }); const p = path.join(dir, f); fs.writeFileSync(p, txt, "utf8"); return p; };
