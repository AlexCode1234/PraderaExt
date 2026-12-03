/**
 * HIGGSFIELD por terminal: las piezas REALES que se inyectan al módulo puro (`higgsCli.ts`): proceso sin shell, entorno del equipo (PATH), escritura de archivos.
 * Nada de rutas fijas: el binario se busca por PATH.
 */
import { execFile, spawn } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import type { Ejecutor, EntornoBin } from "./higgsCli";
import type { HiggsFetch } from "./higgsfield";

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

/** El Node de la extensión puede no traer la CA del equipo. curl usa Schannel y recibe la URL firmada por stdin. */
export const fetchDescargaHiggs: HiggsFetch = async (url, init) => {
  try { return await fetch(url, init as RequestInit); } catch (error) {
    if (process.platform !== "win32" || init.method !== "GET" || Object.keys(init.headers).length || /[\r\n\x00]/.test(url) || new URL(url).protocol !== "https:") throw error;
    const args = ["--disable", "--silent", "--show-error", "--max-time", "45", "--max-filesize", "134217728",
      "--proto", "=https", "--output", "-", "--write-out", "\\n%{response_code}\\n%{redirect_url}", "--config", "-"];
    const exe = path.join(process.env.SystemRoot || "C:/Windows", "System32", "curl.exe");
    const datos = await new Promise<Buffer>((resolve, reject) => {
      const p = execFile(exe, args, { windowsHide: true, encoding: "buffer", timeout: 50000, maxBuffer: 135000000 },
        (e, stdout) => e ? reject(new Error("Falló la descarga con la confianza TLS de Windows.")) : resolve(stdout));
      p.stdin?.on("error", () => undefined);
      const segura = JSON.stringify(url);
      p.stdin?.end("url = " + segura + "\n");
    });
    const salto = datos.lastIndexOf(10), previo = datos.lastIndexOf(10, salto - 1);
    const status = Number(datos.subarray(previo + 1, salto).toString("ascii"));
    if (salto < 0 || previo < 0 || !Number.isInteger(status) || status < 100) throw new Error("La descarga de Higgsfield no devolvió un estado HTTP.");
    const cuerpo = datos.subarray(0, previo), location = datos.subarray(salto + 1).toString("utf8");
    return { status, text: async () => cuerpo.toString("utf8"), arrayBuffer: async () => Uint8Array.from(cuerpo).buffer,
      headers: { get: n => n.toLowerCase() === "location" && location ? location : null } };
  }
};
