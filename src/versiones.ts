/**
 * Versión en ejecución vs. versión instalada (0.22.2). VS Code sigue ejecutando la extensión vieja hasta recargar la ventana aunque ya haya otra más nueva en
 * `~/.vscode/extensions/`; aquí se compara (función pura) y se busca la más nueva instalada de ESTA misma extensión (carpetas hermanas con el mismo id).
 * Sin `vscode`: se prueba con carpetas de mentira.
 */
import { promises as fs } from "node:fs";
import * as path from "node:path";

/** «0.22.10» → [0,22,10]; null si no tiene forma de versión. Se ignora lo que sigue a un «-» o «+» (prerelease, plataforma). */
export function partesVersion(v: string): number[] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(v).trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
/** Compara versiones numéricamente (0.22.10 > 0.22.9). 1 si a > b, -1 si a < b, 0 si iguales o alguna no es versión. */
export function compararVersiones(a: string, b: string): number {
  const x = partesVersion(a), y = partesVersion(b); if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  return 0;
}
/** De la carpeta de una extensión («pradera.pradera-0.22.1» o «…-0.22.1-win32-x64») saca su id y su versión. */
export function nombreCarpetaExtension(dir: string): { id: string; version: string } | null {
  const m = /^(.+?)-(\d+\.\d+\.\d+)(?:-[\w.+-]+)?$/.exec(dir);
  return m ? { id: m[1].toLowerCase(), version: m[2] } : null;
}
/** Entre los nombres de carpeta de la carpeta de extensiones, la mayor versión del mismo id que `idPropio` (otras extensiones y carpetas raras se ignoran). */
export function mayorInstalada(nombres: string[], idPropio: string): string | undefined {
  let mejor: string | undefined;
  for (const n of nombres) {
    const p = nombreCarpetaExtension(n); if (!p || p.id !== idPropio.toLowerCase()) continue;
    if (!mejor || compararVersiones(p.version, mejor) > 0) mejor = p.version;
  }
  return mejor;
}
/** Si en disco hay una versión más nueva que la que corre, la devuelve; si no (o si la carpeta no se puede leer) undefined. Nunca lanza. */
export async function versionNuevaInstalada(extensionPath: string, enEjecucion: string, listar: (dir: string) => Promise<string[]> = d => fs.readdir(d)): Promise<string | undefined> {
  try {
    const propio = nombreCarpetaExtension(path.basename(extensionPath));
    if (!propio) return undefined;
    const mayor = mayorInstalada(await listar(path.dirname(extensionPath)), propio.id);
    return mayor && compararVersiones(mayor, enEjecucion) > 0 ? mayor : undefined;
  } catch { return undefined; }
}
