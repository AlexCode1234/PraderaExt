import * as fs from "node:fs/promises";
import * as path from "node:path";

/**
 * «Pradera: archivar publicaciones y partir de cero» (2026-11-28): lo que el equipo hizo a mano, hecho dentro de la extensión.
 * Mueve a una carpeta de respaldo con fecha el registro de la bandeja, las carpetas de cada pieza y el contador del juez; la bandeja queda vacía y con
 * LÁPIDAS (`*.lapidas.json`, que se quedan) para que ninguna ventana abierta lo resucite. NO toca bots, marcas, cuentas, plantillas, la cola de cupos
 * (`cadencia.json`, `cadencia/`, `cadencia-reclamos/`) ni la memoria de temas (bases de datos de los bots).
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Lo que se queda sí o sí en la carpeta de publicaciones. */
export const CONSERVAR = ["cadencia.json", "cadencia", "cadencia-reclamos", "publicaciones.lapidas.json", "ciclos-juez.lapidas.json"];
export interface PlanArchivo {
  destino: string;
  /** Carpetas de piezas (copias de la bandeja) que se mueven. */ carpetas: string[];
  /** Archivos sueltos que se mueven (registros viejos o apartados del juez). El registro vivo y el contador los respalda su propia transacción. */ archivos: string[];
  conservar: string[];
}
/** Carpeta por defecto: junto al respaldo de videos publicados (su carpeta madre) o, sin él, dentro del almacenamiento de Pradera. */
export function destinoPorDefecto(respaldoVideos: string, storageDir: string, fecha: Date): string {
  const sello = `${fecha.getFullYear()}${String(fecha.getMonth() + 1).padStart(2, "0")}${String(fecha.getDate()).padStart(2, "0")}-${String(fecha.getHours()).padStart(2, "0")}${String(fecha.getMinutes()).padStart(2, "0")}`;
  const base = respaldoVideos.trim() && path.isAbsolute(respaldoVideos.trim()) ? path.dirname(path.resolve(respaldoVideos.trim())) : path.join(storageDir, "respaldos");
  return path.join(base, `respaldo-publicaciones-${sello}`);
}
/** Pura: con lo que hay en la carpeta de publicaciones, qué se mueve y qué se queda. */
export function planArchivarPublicaciones(entradas: ReadonlyArray<{ nombre: string; carpeta: boolean }>, destino: string): PlanArchivo {
  const carpetas: string[] = [], archivos: string[] = [], conservar: string[] = [];
  for (const e of entradas) {
    if (CONSERVAR.includes(e.nombre) || e.nombre.endsWith(".lock") || e.nombre.endsWith(".tmp")) { conservar.push(e.nombre); continue; }
    if (e.carpeta && UUID.test(e.nombre)) { carpetas.push(e.nombre); continue; }
    if (!e.carpeta && (/^publicaciones-.*\.json$/.test(e.nombre) || /^ciclos-juez\.corrupto-.*\.json$/.test(e.nombre))) { archivos.push(e.nombre); continue; }
    conservar.push(e.nombre);          // publicaciones.json y ciclos-juez.json: los vacía su transacción (respaldo + lápidas); lo desconocido no se toca
  }
  return { destino, carpetas: carpetas.sort(), archivos: archivos.sort(), conservar: conservar.sort() };
}
/** Mueve (rename y, entre discos, copia + borrado) una entrada al destino. */
export async function mover(de: string, a: string): Promise<void> {
  await fs.mkdir(path.dirname(a), { recursive: true });
  try { await fs.rename(de, a); }
  catch (e) {
    if (!["EXDEV", "EPERM"].includes((e as NodeJS.ErrnoException).code ?? "")) throw e;
    await fs.cp(de, a, { recursive: true, errorOnExist: true, force: false });
    await fs.rm(de, { recursive: true, force: true });
  }
}
