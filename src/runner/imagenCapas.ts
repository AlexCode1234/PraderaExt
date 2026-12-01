/**
 * CAPAS PARA «imagen-fondo» (2026-11-22): el formato anima la imagen en parallax 2.5D (sujeto recortado delante, fondo desenfocado detrás, a otra velocidad) y para eso
 * necesita el MISMO cuadro con el sujeto recortado (`datos.sujeto`, PNG con alfa). Este módulo lo deja listo ANTES de renderizar:
 *   1. segmentación real con rembg + BiRefNet (`~/ia-local/herramientas/rembg`, la que instaló otra tarea), enchufada en `registrarSegmentador` de collageRecorte.ts;
 *   2. el PNG queda junto a la imagen (`<imagen>-sujeto.png`) y se reutiliza mientras la imagen no cambie (en CPU tarda ~45 s por imagen);
 *   3. si el modelo no está o falla, la escena NO se rompe: el formato separa primer plano y fondo con una máscara suave («capas») y el aviso queda en el registro;
 *   4. sin imagen no hay nada que animar: la escena queda estática y también avisa.
 * El render no cambia: solo ve `datos.sujeto` o no.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { spawn } from "node:child_process";
import { leerPng, registrarSegmentador, segmentadorActual, type Segmentador } from "./collageRecorte";
import type { Guion } from "./guion";

/** Carpeta de la herramienta (venv de Python + modelos). `PRADERA_REMBG_DIR` la cambia sin tocar código. */
export function carpetaRembg(): string { return process.env.PRADERA_REMBG_DIR?.trim() || path.join(os.homedir(), "ia-local", "herramientas", "rembg"); }
const MODELO = "birefnet-general";
export interface RutasRembg { python: string; modelos: string; onnx: string }
export function rutasRembg(dir = carpetaRembg()): RutasRembg {
  const python = process.platform === "win32" ? path.join(dir, "venv", "Scripts", "python.exe") : path.join(dir, "venv", "bin", "python");
  const modelos = path.join(dir, "modelos", "models", MODELO);
  return { python, modelos, onnx: path.join(modelos, `${MODELO}.onnx`) };
}
/** Lo que falta para segmentar (vacío = listo). */
export function faltaRembg(dir = carpetaRembg()): string[] {
  const r = rutasRembg(dir), f: string[] = [];
  if (!fs.existsSync(r.python)) f.push(`Python de rembg (${r.python})`);
  if (!fs.existsSync(r.onnx)) f.push(`modelo BiRefNet (${r.onnx})`);
  return f;
}

// El programa corre en un proceso aparte (sin shell, con tope de tiempo): carga el modelo local y escribe el PNG con alfa del mismo tamaño que la imagen.
const PROGRAMA = [
  "import sys, os",
  "os.environ['U2NET_HOME'] = sys.argv[3]",
  "from PIL import Image",
  "import onnxruntime as ort",
  "from rembg import new_session, remove",
  "prov = [p for p in ('CUDAExecutionProvider', 'CPUExecutionProvider') if p in ort.get_available_providers()]",
  `sesion = new_session('${MODELO}', providers=prov)`,
  "remove(Image.open(sys.argv[1]).convert('RGB'), session=sesion).save(sys.argv[2])",
].join("\n");
export const TOPE_SEGMENTAR_MS = 300_000;

/** Segmentador de rembg + BiRefNet: `(origen, destino) → { archivo }`. Cola de una a la vez (el modelo pesa ~1 GB en memoria). */
export function crearSegmentadorRembg(dir = carpetaRembg(), topeMs = TOPE_SEGMENTAR_MS): Segmentador {
  let cola: Promise<unknown> = Promise.resolve();
  const uno: Segmentador = (origen, destino) => new Promise((resolve, reject) => {
    const falta = faltaRembg(dir); if (falta.length) return reject(new Error(`Falta ${falta.join(" y ")}.`));
    const r = rutasRembg(dir), tmp = destino + ".tmp.png";
    const p = spawn(r.python, ["-I", "-c", PROGRAMA, origen, tmp, r.modelos], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
    let err = "", fin = false;
    const t = setTimeout(() => { if (!fin) { fin = true; p.kill(); reject(new Error(`El recorte tardó más de ${Math.round(topeMs / 1000)} s y se cortó.`)); } }, topeMs);
    p.stderr.on("data", d => { err = (err + String(d)).slice(-1500); });
    p.on("error", e => { if (!fin) { fin = true; clearTimeout(t); reject(e); } });
    p.on("close", code => {
      if (fin) return; fin = true; clearTimeout(t);
      if (code !== 0 || !fs.existsSync(tmp)) { try { fs.rmSync(tmp, { force: true }); } catch { /* nada */ } return reject(new Error(`rembg terminó con código ${code}: ${err.trim().split("\n").slice(-2).join(" ")}`)); }
      fs.renameSync(tmp, destino); resolve({ archivo: destino });
    });
  });
  return (o, d) => { const n = cola.then(() => uno(o, d)); cola = n.catch(() => undefined); return n; };
}
/** Enchufa rembg + BiRefNet si están instalados y nadie registró otro segmentador. Devuelve si hay un segmentador disponible. */
export function instalarSegmentadorRembg(dir = carpetaRembg()): boolean {
  if (segmentadorActual()) return true;
  if (faltaRembg(dir).length) return false;
  registrarSegmentador(crearSegmentadorRembg(dir)); return true;
}

export interface SujetoMedido { cobertura: number; ok: boolean; motivo?: string }
/** ¿El PNG con alfa trae un sujeto de verdad? (ni vacío ni «todo es sujeto»). Pura: se prueba con PNG fabricados. */
export function medirSujeto(png: Buffer): SujetoMedido {
  let img; try { img = leerPng(png); } catch (e) { return { cobertura: 0, ok: false, motivo: (e as Error).message }; }
  let n = 0; for (let i = 3; i < img.datos.length; i += 4) if (img.datos[i] > 40) n++;
  const cobertura = Math.round(n / (img.ancho * img.alto) * 1000) / 1000;
  if (cobertura < 0.02) return { cobertura, ok: false, motivo: `casi no encontró sujeto (${Math.round(cobertura * 100)} % del cuadro)` };
  if (cobertura > 0.9) return { cobertura, ok: false, motivo: `todo el cuadro quedó como sujeto (${Math.round(cobertura * 100)} %): no hay fondo que separar` };
  return { cobertura, ok: true };
}
/** Con qué se animará una imagen-fondo: «sujeto» (recorte), «capas» (solo imagen) o «estatica» (sin imagen). Igual a PV.modoImagenFondo de la página. */
export function modoImagenFondo(d: Record<string, unknown>, sujetoValido = true): "sujeto" | "capas" | "estatica" {
  const img = typeof d.imagen === "string" && d.imagen, suj = typeof d.sujeto === "string" && d.sujeto && sujetoValido;
  return img && suj ? "sujeto" : img ? "capas" : "estatica";
}

const ruta = (p: string) => path.resolve(p.startsWith("~") ? path.join(os.homedir(), p.slice(1)) : p);
export const rutaSujeto = (imagen: string) => imagen.replace(/\.(png|jpe?g|webp)$/i, "") + "-sujeto.png";
export interface ResultadoSujetos { avisos: string[]; segmentadas: number; reutilizadas: number; modos: Array<{ escena: number; modo: "sujeto" | "capas" | "estatica" }> }

/**
 * Deja `datos.sujeto` en cada escena «imagen-fondo» que trae imagen (muta el guion, que ya viene validado). Nunca lanza: lo que no se pueda recortar queda en «capas»
 * y se dice en `avisos`. `segmentar` = otro segmentador (las pruebas); por defecto el registrado o rembg + BiRefNet si está instalado.
 */
export async function prepararSujetos(g: Guion, o: { onLog?: (l: string) => void; segmentar?: Segmentador } = {}): Promise<ResultadoSujetos> {
  const r: ResultadoSujetos = { avisos: [], segmentadas: 0, reutilizadas: 0, modos: [] }, hechas = new Map<string, string | null>();
  const seg = o.segmentar ?? (instalarSegmentadorRembg() ? segmentadorActual() : undefined);
  for (let i = 0; i < g.escenas.length; i++) {
    const e = g.escenas[i], d = e.datos as Record<string, unknown>;
    if (e.formato !== "imagen-fondo") continue;
    const n = i + 1;
    if (typeof d.imagen !== "string" || !d.imagen) { r.avisos.push(`escena ${n} (imagen-fondo): no tiene imagen; el fondo permanece estático.`); r.modos.push({ escena: n, modo: "estatica" }); continue; }
    if (typeof d.sujeto === "string" && d.sujeto) { r.modos.push({ escena: n, modo: "sujeto" }); continue; }
    const src = d.imagen;
    if (!hechas.has(src)) {
      let res: string | null = null;
      const dest = rutaSujeto(src), absSrc = ruta(src), absDest = ruta(dest);
      try {
        const fresco = fs.existsSync(absDest) && fs.statSync(absDest).mtimeMs >= fs.statSync(absSrc).mtimeMs;
        if (fresco && medirSujeto(fs.readFileSync(absDest)).ok) { res = dest; r.reutilizadas++; }
        else if (!seg) r.avisos.push(`escena ${n} (imagen-fondo): rembg + BiRefNet no están disponibles (${faltaRembg().join(" y ") || "sin segmentador registrado"}); la imagen se anima con primer plano y fondo por capas (máscara suave), sin recorte del sujeto.`);
        else {
          o.onLog?.(`escena ${n}: recortando el sujeto de ${path.basename(absSrc)} (rembg + BiRefNet, ~45 s en CPU)`);
          const t0 = Date.now(); await seg(absSrc, absDest);
          const m = medirSujeto(fs.readFileSync(absDest));
          if (m.ok) { res = dest; r.segmentadas++; o.onLog?.(`escena ${n}: sujeto recortado (${Math.round(m.cobertura * 100)} % del cuadro, ${Math.round((Date.now() - t0) / 1000)} s)`); }
          else { fs.rmSync(absDest, { force: true }); r.avisos.push(`escena ${n} (imagen-fondo): el recorte no sirvió (${m.motivo}); la imagen se anima por capas con máscara suave.`); }
        }
      } catch (err) { r.avisos.push(`escena ${n} (imagen-fondo): no pude recortar el sujeto (${(err as Error).message}); la imagen se anima por capas con máscara suave.`); }
      hechas.set(src, res);
    }
    const res = hechas.get(src) ?? null;
    if (res) d.sujeto = res;
    r.modos.push({ escena: n, modo: modoImagenFondo(d) });
  }
  return r;
}
