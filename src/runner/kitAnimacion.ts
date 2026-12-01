/**
 * Kit de animación PK (media/video/pradera-kit.js) del lado del motor: la fuente que se inyecta en la caja de la simulación y los ACTIVOS que el código
 * nombra (modelos de media/models/{quaternius,kaykit} y fotos del usuario). La caja no tiene red: todo llega como bytes por postMessage.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import * as PKN from "../../media/video/pradera-kit.js";
import { leerImagenUsuario } from "./guion";

export const KIT_ARCHIVO = "pradera-kit.js";
/** Un activo para la caja: GLB o imagen, en base64. */
export interface ActivoKit { tipo: "glb" | "imagen"; b64: string }
export type ActivosKit = Record<string, ActivoKit>;

const ID_MODELO = /^(quaternius|kaykit)\/[a-z0-9][a-z0-9_-]*$/;
/** Tope de bytes de activos por caja (los modelos del kit suman ~25 MB; una foto, hasta lo que admite leerImagenUsuario). */
export const ACTIVOS_MAX_BYTES = 48 * 1048576;

/** Lo que nombra el código (literales): {modelos, imagenes}. Misma función que usa la caja (PK.activosDe). */
export function activosDelCodigo(codigo: string): { modelos: string[]; imagenes: string[] } { return (PKN as unknown as { activosDe(c: string): { modelos: string[]; imagenes: string[] } }).activosDe(codigo); }

/** Fuente del kit para la caja. */
export function fuenteKit(dirVideo: string): string { return fs.readFileSync(path.join(dirVideo, KIT_ARCHIVO), "utf8"); }

/**
 * Lee del disco los activos que nombra el código. dirVideo = media/video (los modelos están en media/models). Un modelo que no existe o una foto fuera
 * de la carpeta personal es un ERROR claro (no un video con un hueco).
 */
export function activosKit(codigo: string, dirVideo: string): ActivosKit {
  const { modelos, imagenes } = activosDelCodigo(codigo), out: ActivosKit = {};
  let total = 0;
  for (const id of modelos) {
    if (!ID_MODELO.test(id)) throw new Error(`Nombre de modelo del kit no válido: «${id}» (usa quaternius/<nombre> o kaykit/<nombre>).`);
    const f = path.join(dirVideo, "..", "models", ...id.split("/")) + ".glb";
    if (!fs.existsSync(f)) throw new Error(`El kit no trae el modelo «${id}» (${f}). Modelos: ${modelosKit(dirVideo).join(", ")}.`);
    const b = fs.readFileSync(f); total += b.length; out[id] = { tipo: "glb", b64: b.toString("base64") };
  }
  for (const img of imagenes) { const d = leerImagenUsuario(img); total += d.length * 0.75; out[img] = { tipo: "imagen", b64: d.slice(d.indexOf(",") + 1) }; }
  if (total > ACTIVOS_MAX_BYTES) throw new Error(`Los activos del kit pesan ${Math.round(total / 1048576)} MB y el tope es ${ACTIVOS_MAX_BYTES / 1048576} MB: usa menos modelos.`);
  return out;
}

/** Los modelos que trae el kit (ids para el código). */
export function modelosKit(dirVideo: string): string[] {
  const out: string[] = [];
  for (const fam of ["quaternius", "kaykit"]) { const d = path.join(dirVideo, "..", "models", fam); if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (f.endsWith(".glb")) out.push(`${fam}/${f.slice(0, -4)}`); }
  return out.sort();
}
