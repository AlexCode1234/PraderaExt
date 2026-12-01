import { promises as fs } from "node:fs";

/**
 * Reemplazo atómico (temporal → destino) que aguanta a Windows: si justo en ese instante otro lector tiene abierto el destino
 * (el panel leyendo el historial, un antivirus revisando el archivo), `rename` falla con EPERM / EBUSY / EACCES aunque todo esté bien.
 * Se reintenta unas veces con esperas cortas en vez de perder lo que se iba a guardar.
 */
export async function renameSeguro(tmp: string, destino: string, intentos = 12): Promise<void> {
  for (let i = 0; ; i++) {
    try { await fs.rename(tmp, destino); return; }
    catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (i >= intentos - 1 || (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES")) throw e;
      await new Promise(r => setTimeout(r, 15 + i * 25));
    }
  }
}
