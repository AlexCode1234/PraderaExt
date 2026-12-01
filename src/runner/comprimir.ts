/**
 * COMPRIMIR / DESCOMPRIMIR (zip) con `jszip` (ya viaja en el bundle).
 * Al DESCOMPRIMIR un zip de terceros se asume hostil:
 *  - Rutas que escapan («../», absolutas, «C:», UNC, «\», nombres reservados de Windows, «:» de flujos alternos): se rechaza TODO el archivo antes de escribir nada.
 *  - Bombas de descompresión: tope de entradas, de tamaño por archivo y de tamaño total, medido sobre los BYTES REALES que salen al descomprimir
 *    (el tamaño que declara el zip puede mentir). Si se pasa un tope se detiene y se borra lo que ya se había escrito.
 *  - La carpeta destino se verifica con `realpath`: un enlace o unión que apunte afuera no sirve para escapar.
 *  - Nunca se crean enlaces simbólicos ni se restauran permisos; no se sobrescribe sin pedirlo.
 * Al COMPRIMIR: no sigue enlaces simbólicos, no se mete a sí mismo y tiene sus propios topes.
 * Sin VS Code: se prueba solo.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import JSZip from "jszip";

export const LIMITS = { entries: 1000, totalMb: 200, entryMb: 100, archiveMb: 512 };
export const HARD = { entries: 20_000, totalMb: 2048, entryMb: 1024, archiveMb: 1024 };
export interface ZipLimits { maxEntries?: number; maxMb?: number }
export interface UnzipOpts extends ZipLimits { overwrite?: boolean; maxEntryMb?: number }
export interface UnzipResult { carpeta: string; entradas: number; archivos: string[]; bytes: number; truncadoLista?: boolean }
export interface ZipResult { archivo: string; entradas: number; bytes: number; tamano: number }

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
const clamp = (v: number | undefined, def: number, hard: number) => (v !== undefined && Number.isFinite(v) && v > 0 ? Math.min(v, hard) : def);

/** Motivo por el que el nombre de una entrada es peligroso (cadena vacía = sirve). */
export function unsafeEntryName(raw: string): string {
  if (!raw) return "tiene un nombre vacío";
  if (raw.includes("\0")) return "trae un carácter nulo en el nombre";
  if (/^[\\/]/.test(raw)) return "es una ruta absoluta";
  if (/^[A-Za-z]:/.test(raw)) return "trae una letra de unidad (C:)";
  if (raw.includes(":")) return "trae «:» (flujos alternos de Windows)";
  const parts = raw.split(/[\/]/).filter(Boolean);
  if (parts.includes("..")) return "sube de carpeta con «..»";
  if (!parts.length) return "es la carpeta raíz";
  for (const p of parts) { if (RESERVED.test(p)) return `usa el nombre reservado de Windows «${p}»`; if (/[<>"|?*\x00-\x1f]/.test(p)) return "trae caracteres que Windows no permite"; if (/[. ]$/.test(p) && p !== ".") return "termina en punto o espacio"; }
  return "";
}
const within = (root: string, p: string) => { const r = path.resolve(root), t = path.resolve(p); return t === r || t.startsWith(r.endsWith(path.sep) ? r : r + path.sep); };

class LimitStream extends Transform {
  n = 0;
  constructor(private cap: number, private onBytes: (k: number) => string | null) { super(); }
  _transform(chunk: Buffer, _e: BufferEncoding, cb: (e?: Error | null, d?: Buffer) => void) {
    this.n += chunk.length;
    if (this.n > this.cap) return cb(new Error("ENTRY_LIMIT"));
    const bad = this.onBytes(chunk.length); if (bad) return cb(new Error(bad));
    cb(null, chunk);
  }
}

export async function unzip(file: string, dest: string, o: UnzipOpts = {}): Promise<UnzipResult> {
  const maxEntries = clamp(o.maxEntries, LIMITS.entries, HARD.entries), maxTotal = clamp(o.maxMb, LIMITS.totalMb, HARD.totalMb) * 1048576, maxEntry = Math.min(maxTotal, clamp(o.maxEntryMb, LIMITS.entryMb, HARD.entryMb) * 1048576);
  let st: fs.Stats; try { st = await fs.promises.stat(file); } catch { throw new Error(`No existe el archivo zip: ${file}`); }
  if (!st.isFile()) throw new Error(`«${file}» no es un archivo.`);
  if (st.size > LIMITS.archiveMb * 1048576) throw new Error(`El zip pesa ${Math.round(st.size / 1048576)} MB: el máximo que Pradera abre es ${LIMITS.archiveMb} MB.`);
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(await fs.promises.readFile(file)); } catch { throw new Error("Ese archivo no es un zip válido (o está dañado)."); }
  const entries = Object.values(zip.files);
  if (entries.length > maxEntries) throw new Error(`El zip trae ${entries.length} entradas: el máximo permitido es ${maxEntries} (puedes subir el tope, hasta ${HARD.entries}, pero un zip con tantas entradas suele ser un ataque).`);
  // 1) validar TODOS los nombres antes de escribir nada
  const plan: Array<{ e: JSZip.JSZipObject; rel: string }> = [];
  const seen = new Set<string>();
  for (const e of entries) {
    const raw = (e as JSZip.JSZipObject & { unsafeOriginalName?: string }).unsafeOriginalName ?? e.name;
    const why = unsafeEntryName(raw);
    if (why) throw new Error(`El zip no se descomprimió: la entrada «${raw.slice(0, 80)}» ${why}. Nada se escribió.`);
    const rel = raw.replace(/\\/g, "/").replace(/\/+$/, "");
    const key = rel.toLowerCase();
    if (!e.dir && seen.has(key)) throw new Error(`El zip no se descomprimió: «${rel}» aparece dos veces. Nada se escribió.`);
    seen.add(key);
    plan.push({ e, rel });
  }
  await fs.promises.mkdir(dest, { recursive: true });
  const root = await fs.promises.realpath(dest);
  // 2) escribir contando los bytes reales
  const made: string[] = [], madeDirs: string[] = [], listed: string[] = []; let total = 0, files = 0;
  const safeDir = async (dir: string) => {
    if (!within(root, dir)) throw new Error("El zip no se descomprimió: una entrada apunta fuera de la carpeta destino. Nada se escribió.");
    const created = await fs.promises.mkdir(dir, { recursive: true }); if (created) madeDirs.push(created);
    const real = await fs.promises.realpath(dir);
    if (!within(root, real)) throw new Error("El zip no se descomprimió: la carpeta destino contiene un enlace que sale de ella. Nada se escribió.");
  };
  try {
    for (const { e, rel } of plan) {
      const target = path.join(root, ...rel.split("/"));
      if (e.dir) { await safeDir(target); continue; }
      await safeDir(path.dirname(target));
      let exists = false; try { exists = (await fs.promises.lstat(target)) !== null; } catch { /* no existe */ }
      if (exists && !o.overwrite) throw new Error(`Ya existe «${rel}» en la carpeta destino. Activa «Sobrescribir» si quieres reemplazarlo. Nada más se escribió.`);
      if (exists) { const l = await fs.promises.lstat(target); if (l.isSymbolicLink() || l.isDirectory()) throw new Error(`«${rel}» ya existe como enlace o carpeta: no se reemplaza.`); }
      files++;
      const lim = new LimitStream(maxEntry, k => { total += k; return total > maxTotal ? "TOTAL_LIMIT" : null; });
      made.push(target);
      try { await pipeline(e.nodeStream("nodebuffer") as unknown as NodeJS.ReadableStream, lim, fs.createWriteStream(target, { flags: o.overwrite ? "w" : "wx" })); }
      catch (err) {
        const m = (err as Error).message;
        if (m === "ENTRY_LIMIT") throw new Error(`«${rel}» se pasa de ${Math.round(maxEntry / 1048576)} MB al descomprimirse: parece una bomba de descompresión. Se detuvo y se borró lo escrito.`);
        if (m === "TOTAL_LIMIT") throw new Error(`El zip se pasa de ${Math.round(maxTotal / 1048576)} MB descomprimido: parece una bomba de descompresión. Se detuvo y se borró lo escrito.`);
        if (/encrypt|password|Corrupted|CRC|invalid|unsupported|compression/i.test(m)) throw new Error(`No pude leer «${rel}»: el zip está cifrado con clave, dañado o usa un método no soportado.`);
        throw err;
      }
      if (listed.length < 200) listed.push(rel);
    }
  } catch (err) {
    for (const f of made) await fs.promises.rm(f, { force: true }).catch(() => undefined);
    for (const d of madeDirs.reverse()) await fs.promises.rm(d, { recursive: true, force: true }).catch(() => undefined);
    throw err;
  }
  return { carpeta: root, entradas: entries.length, archivos: listed, bytes: total, ...(files > listed.length ? { truncadoLista: true } : {}) };
}

// ---------------------------------------------------------------- comprimir
async function walk(src: string, base: string, out: Array<{ abs: string; name: string; size: number }>, cap: { entries: number }): Promise<void> {
  const st = await fs.promises.lstat(src);
  if (st.isSymbolicLink()) return;                       // nunca se siguen enlaces: podrían apuntar a todo el disco
  if (st.isDirectory()) { for (const n of (await fs.promises.readdir(src)).sort()) await walk(path.join(src, n), base ? `${base}/${n}` : n, out, cap); return; }
  if (!st.isFile()) return;
  if (out.length >= cap.entries) throw new Error(`Hay más de ${cap.entries} archivos para comprimir: sube el tope o comprime por partes.`);
  out.push({ abs: src, name: base, size: st.size });
}

export async function zipFiles(sources: string[], dest: string, o: ZipLimits = {}): Promise<ZipResult> {
  const cap = { entries: clamp(o.maxEntries, LIMITS.entries, HARD.entries) }, maxTotal = clamp(o.maxMb, LIMITS.totalMb, HARD.totalMb) * 1048576;
  if (!sources.length) throw new Error("Falta qué comprimir (una ruta o una lista de rutas).");
  const out = path.resolve(dest.endsWith(".zip") ? dest : dest + ".zip");
  const items: Array<{ abs: string; name: string; size: number }> = [];
  for (const s of sources) {
    const abs = path.resolve(s);
    let st: fs.Stats; try { st = await fs.promises.lstat(abs); } catch { throw new Error(`No existe lo que hay que comprimir: ${s}`); }
    if (st.isSymbolicLink()) throw new Error(`«${s}» es un enlace simbólico: no se comprime (apunta a otro lugar).`);
    await walk(abs, st.isDirectory() ? path.basename(abs) : path.basename(abs), items, cap);
  }
  const mine = items.filter(i => path.resolve(i.abs).toLowerCase() !== out.toLowerCase());
  if (!mine.length) throw new Error("No hay archivos para comprimir (las carpetas están vacías).");
  const names = new Set<string>();
  for (const i of mine) { const k = i.name.toLowerCase(); if (names.has(k)) throw new Error(`Dos archivos quedarían con el mismo nombre dentro del zip: «${i.name}». Renombra uno.`); names.add(k); }
  const total = mine.reduce((a, i) => a + i.size, 0);
  if (total > maxTotal) throw new Error(`Lo que hay que comprimir pesa ${Math.round(total / 1048576)} MB: el máximo es ${Math.round(maxTotal / 1048576)} MB (puedes subirlo hasta ${HARD.totalMb}).`);
  const zip = new JSZip();
  for (const i of mine) zip.file(i.name, fs.createReadStream(i.abs), { date: new Date(), binary: true });
  await fs.promises.mkdir(path.dirname(out), { recursive: true });
  const tmp = `${out}.${process.pid}.tmp`;
  try {
    await pipeline(zip.generateNodeStream({ type: "nodebuffer", streamFiles: true, compression: "DEFLATE", compressionOptions: { level: 6 } }) as unknown as NodeJS.ReadableStream, fs.createWriteStream(tmp));
    await fs.promises.rename(tmp, out);
  } finally { await fs.promises.rm(tmp, { force: true }).catch(() => undefined); }
  return { archivo: out, entradas: mine.length, bytes: total, tamano: (await fs.promises.stat(out)).size };
}
