import { randomBytes } from "node:crypto";
import * as path from "node:path";

/** Dónde queda el video mientras la red lo descarga: el almacenamiento S3/R2 que la persona ya tiene en Cuentas. */
export interface AlmacenTemporal {
  subir(archivo: string, clave: string): Promise<void>;
  firmar(clave: string, segundos: number): string;
  borrar(clave: string): Promise<void>;
}
export const PREFIJO_VIDEO_TEMPORAL = "pradera-video/";
const UNA_HORA = 3600;

/**
 * Instagram Login y Threads no reciben el archivo: descargan el video desde una dirección HTTPS.
 * Deja el MP4 aprobado con una dirección firmada de una hora, publica y lo borra.
 * Si la red todavía procesa el video (envío incompleto) el objeto se conserva: la continuación usa el mismo envío y la firma vence sola.
 */
export async function conVideoTemporal<T>(archivo: string, almacen: AlmacenTemporal, publicar: (url: string) => Promise<T>,
  o: { log?: (s: string) => void; ahora?: () => number; azar?: () => string } = {}): Promise<T> {
  const clave = `${PREFIJO_VIDEO_TEMPORAL}${(o.ahora ?? Date.now)()}-${(o.azar ?? (() => randomBytes(6).toString("hex")))()}${path.extname(archivo).toLowerCase() || ".mp4"}`;
  await almacen.subir(archivo, clave);
  const borrar = async () => { try { await almacen.borrar(clave); } catch (e) { o.log?.(`[video temporal] no pude borrar «${clave}»: ${(e as Error).message}. Su dirección firmada vence en una hora.`); } };
  let resultado: T;
  try { resultado = await publicar(almacen.firmar(clave, UNA_HORA)); }
  catch (e) { await borrar(); throw e; }
  const r = resultado as { publicado?: unknown; estado?: unknown } | null;
  if (r && typeof r === "object" && (r.publicado === false || r.estado === "parcial")) o.log?.(`[video temporal] la red sigue procesando: «${clave}» se conserva hasta que venza su firma.`);
  else await borrar();
  return resultado;
}
