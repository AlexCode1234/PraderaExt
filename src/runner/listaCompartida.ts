import { randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";

/**
 * LISTA COMPARTIDA ENTRE VENTANAS (2026-11-28). Varias ventanas de VS Code comparten `publicaciones.json` y `ciclos-juez.json`; cada una guardaba
 * su copia en memoria sin releer el disco, así que una ventana con copia vieja pisaba la bandeja de otra (y habría resucitado lo archivado).
 *
 * Regla de fusión, por id de elemento, antes de CADA escritura (y al refrescar antes de cada operación):
 *  - Lo que cambió esta ventana desde la última sincronía se sella con `mod` (ISO). En ambos lados → gana el `mod` más reciente (empate: esta ventana).
 *  - Borrar es una LÁPIDA con fecha (archivo hermano `<archivo>.lapidas.json`), no una ausencia: un elemento con lápida igual o posterior a su `mod` no vuelve.
 *  - Solo en disco → lo creó otra ventana: entra (salvo lápida). Solo en memoria y nuevo → entra.
 *  - Solo en memoria, que el disco TENÍA en la última sincronía y ya no tiene, con el disco modificado después por otro (p. ej. vaciado a mano):
 *    se adopta el disco y no se reescribe lo viejo, salvo que esta ventana lo haya cambiado DESPUÉS de ese vaciado.
 * La escritura es atómica (temporal único + rename) y va bajo un candado de archivo (`wx`) entre ventanas: leer → fusionar → escribir no se intercala.
 */
export interface Lapidas { [id: string]: string }
export interface EstadoDisco<T> { items: T[]; mtime: number; lapidas: Lapidas }
/** Las lápidas viven 60 días: lo bastante para que ninguna ventana abierta resucite algo; después el id (UUID) no vuelve a aparecer. */
export const DIAS_LAPIDA = 60;

const ms = (s: string | undefined) => { const t = s ? Date.parse(s) : NaN; return Number.isFinite(t) ? t : 0; };
const sinMod = (x: unknown) => { const { mod: _m, ...r } = x as Record<string, unknown>; return JSON.stringify(r); };

export class ListaCompartida<T extends object> {
  private base = new Map<string, string>();
  private baseMtime = 0;
  private lapidas: Lapidas = {};
  constructor(private idDe: (x: T) => string, private ahora: () => Date = () => new Date()) {}
  private modDe(x: T) { const o = x as { mod?: string; at?: string }; return ms(o.mod ?? o.at); }
  private muerto(id: string, x: T, l: Lapidas) { return l[id] !== undefined && ms(l[id]) >= this.modDe(x); }
  /** Punto de partida (al cargar): lo que hay en disco es la base. */
  adoptar(d: EstadoDisco<T>): T[] {
    this.lapidas = { ...d.lapidas };
    const vivos = d.items.filter(x => !this.muerto(this.idDe(x), x, this.lapidas));
    this.base = new Map(vivos.map(x => [this.idDe(x), sinMod(x)]));
    this.baseMtime = d.mtime;
    return vivos;
  }
  /** Sella con `mod` lo que esta ventana cambió desde la última sincronía y deja lápida de lo que quitó. Muta `mem`. */
  sellar(mem: T[]): void {
    const ahora = this.ahora().toISOString(), ids = new Set<string>();
    for (const x of mem) { const id = this.idDe(x); ids.add(id); if (this.base.get(id) !== sinMod(x)) (x as { mod?: string }).mod = ahora; }
    for (const id of this.base.keys()) if (!ids.has(id)) this.lapidas[id] = ahora;
  }
  /** Fusiona memoria (ya sellada) con el disco. Pura respecto del disco: devuelve la lista y las lápidas a escribir. */
  fusionar(mem: readonly T[], d: EstadoDisco<T>): { items: T[]; lapidas: Lapidas } {
    const lapidas: Lapidas = { ...d.lapidas };
    for (const [id, f] of Object.entries(this.lapidas)) if (ms(f) > ms(lapidas[id])) lapidas[id] = f;
    const limite = +this.ahora() - DIAS_LAPIDA * 86_400_000;
    for (const [id, f] of Object.entries(lapidas)) if (ms(f) < limite) delete lapidas[id];
    const enDisco = new Map(d.items.map(x => [this.idDe(x), x]));
    const externo = d.mtime > this.baseMtime;
    const out: T[] = [], vistos = new Set<string>();
    for (const m of mem) {
      const id = this.idDe(m); vistos.add(id);
      if (this.muerto(id, m, lapidas)) continue;
      const dd = enDisco.get(id);
      if (dd) { out.push(this.modDe(dd) > this.modDe(m) ? dd : m); continue; }
      // la tenía el disco en la última sincronía y ya no: otra ventana (o una persona) la quitó; solo sobrevive un cambio propio posterior
      if (this.base.has(id) && externo && this.modDe(m) <= d.mtime) continue;
      out.push(m);
    }
    for (const [id, dd] of enDisco) if (!vistos.has(id) && !this.muerto(id, dd, lapidas)) out.push(dd);
    return { items: out, lapidas };
  }
  /** Lo escrito (o leído) pasa a ser la nueva base. */
  confirmar(items: readonly T[], lapidas: Lapidas, mtime: number): void {
    this.base = new Map(items.map(x => [this.idDe(x), sinMod(x)]));
    this.lapidas = { ...lapidas }; this.baseMtime = mtime;
  }
  /** Lápidas a mano (p. ej. «archivar y partir de cero»): esos ids no vuelven aunque una ventana vieja los tenga. */
  enterrar(ids: Iterable<string>, fecha = this.ahora().toISOString()): void { for (const id of ids) this.lapidas[id] = fecha; }
}

// ---------------------------------------------------------------- archivo en disco (candado + atómico)
export interface ArchivoLista<T> {
  leerEstado(): Promise<EstadoDisco<T> | undefined>;
  /** Bajo candado: lee el disco, deja que `f` fusione y escribe lista y lápidas. Devuelve lo escrito y la fecha del archivo. */
  transaccion(f: (d: EstadoDisco<T>) => { items: T[]; lapidas: Lapidas } | Promise<{ items: T[]; lapidas: Lapidas }>): Promise<{ items: T[]; lapidas: Lapidas; mtime: number }>;
}
const pausa = (n: number) => new Promise(r => setTimeout(r, n));
async function escribirAtomico(file: string, texto: string) {
  const tmp = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
  await fs.writeFile(tmp, texto);
  // Windows: renombrar sobre un archivo que otra ventana está leyendo da EPERM/EBUSY por un instante
  for (let i = 0; ; i++) {
    try { await fs.rename(tmp, file); return; }
    catch (e) { const c = (e as NodeJS.ErrnoException).code ?? ""; if (i >= 20 || !["EPERM", "EBUSY", "EACCES"].includes(c)) { await fs.rm(tmp, { force: true }).catch(() => undefined); throw e; } await pausa(25 * (i + 1)); }
  }
}
/** Candado entre ventanas: archivo creado con «wx». Uno abandonado (ventana que murió) se considera vencido a los 15 s. */
export async function conCandado<R>(file: string, f: () => Promise<R>): Promise<R> {
  const lock = `${file}.lock`;
  for (let i = 0; ; i++) {
    try { await fs.writeFile(lock, String(process.pid), { flag: "wx" }); break; }
    catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      const st = await fs.stat(lock).catch(() => undefined);
      if (!st || Date.now() - st.mtimeMs > 15_000) { await fs.rm(lock, { force: true }).catch(() => undefined); continue; }
      if (i > 200) throw new Error(`Otra ventana de VS Code tiene ocupado ${path.basename(file)}. Vuelve a intentarlo.`);
      await pausa(20);
    }
  }
  try { return await f(); } finally { await fs.rm(lock, { force: true }).catch(() => undefined); }
}
/** `valido`: lo que no pasa (JSON a medias, otra forma) se trata como «no leíble ahora»: no se fusiona ni se pisa a ciegas. */
export function archivoLista<T>(file: string, valido: (x: unknown) => x is T[] = (x): x is T[] => Array.isArray(x)): ArchivoLista<T> {
  const fLap = file.replace(/\.json$/, "") + ".lapidas.json";
  const leer = async (): Promise<EstadoDisco<T> | undefined> => {
    let items: T[] = [], mtime = 0, lapidas: Lapidas = {};
    try { const st = await fs.stat(file); mtime = st.mtimeMs; const j = JSON.parse(await fs.readFile(file, "utf8")); if (!valido(j)) return undefined; items = j; }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") return undefined; }
    try { const j = JSON.parse(await fs.readFile(fLap, "utf8")); if (j && typeof j === "object" && !Array.isArray(j)) lapidas = Object.fromEntries(Object.entries(j).filter(([, v]) => typeof v === "string")) as Lapidas; } catch { /* sin lápidas */ }
    return { items, mtime, lapidas };
  };
  return {
    leerEstado: leer,
    async transaccion(f) {
      await fs.mkdir(path.dirname(file), { recursive: true });
      return conCandado(file, async () => {
        const d = await leer();
        if (!d) throw new Error(`No pude leer ${path.basename(file)} para fusionar: no se escribe encima.`);
        const r = await f(d);
        // con el candado tomado nadie más escribe este archivo: un temporal que quedó de un cierre a medias es basura
        const base = path.basename(file);
        for (const t of await fs.readdir(path.dirname(file)).catch(() => [] as string[])) if (t.startsWith(`${base}.`) && t.endsWith(".tmp")) await fs.rm(path.join(path.dirname(file), t), { force: true }).catch(() => undefined);
        // sin lápidas no se crea el archivo hermano (pero si existe, se mantiene al día)
        if (Object.keys(r.lapidas).length || await fs.stat(fLap).then(() => true, () => false)) await escribirAtomico(fLap, JSON.stringify(r.lapidas));
        await escribirAtomico(file, JSON.stringify(r.items));
        return { ...r, mtime: (await fs.stat(file)).mtimeMs };
      });
    },
  };
}
