/**
 * HIGGSFIELD por terminal: las piezas REALES que se inyectan al módulo puro (`higgsCli.ts`): proceso sin shell, entorno del equipo (PATH), escritura de archivos.
 * Nada de rutas fijas: el binario se busca por PATH.
 */
import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import type { Ejecutor, EntornoBin } from "./higgsCli";

/** Corre el binario con un ARREGLO de argumentos (shell:false): el prompt viaja tal cual, sin pasar por ningún intérprete. Corta el proceso si pasa el tiempo. */
export const ejecutarProceso: Ejecutor = (exe, args, o) => new Promise(resolve => {
  let salida = "", error = "", agotado = false, listo = false;
  const fin = (codigo: number | null) => { if (listo) return; listo = true; clearTimeout(timer); resolve({ codigo, salida, error, ...(agotado ? { agotado } : {}) }); };
  let p: ReturnType<typeof spawn>;
  try { p = spawn(exe, args, { shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }); }
  catch (e) { resolve({ codigo: null, salida: "", error: (e as Error).message }); return; }
  const timer = setTimeout(() => { agotado = true; try { p.kill(); } catch { /* ya terminó */ } fin(null); }, o.timeoutMs);
  p.stdout?.on("data", d => { salida += d; }); p.stderr?.on("data", d => { error += d; });
  p.on("error", e => { error += (e as Error).message; fin(null); }); p.on("close", c => fin(c));
});
export const entornoReal = (): EntornoBin => ({
  plataforma: process.platform, path: process.env.PATH ?? process.env.Path ?? "",
  existe: f => { try { return fs.statSync(f).isFile(); } catch { return false; } },
  leer: f => { try { return fs.readFileSync(f, "utf8"); } catch { return undefined; } },
});
export const escribirArchivo = async (ruta: string, bytes: Uint8Array): Promise<void> => { await fs.promises.mkdir(path.dirname(ruta), { recursive: true }); await fs.promises.writeFile(ruta, bytes); };
