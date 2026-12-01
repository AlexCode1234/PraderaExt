import { createHash } from "node:crypto";
import * as path from "node:path";
import { baseSegura, cuerpoMusica, ELEVEN_MUSICA_FORMATO, type PedidoMusicaEleven } from "./eleven";

export interface MusicaCacheIO {
  leer(file: string): Promise<Buffer | undefined>;
  escribir(file: string, bytes: Buffer): Promise<void>;
}
const sha = (b: string | Buffer) => createHash("sha256").update(b).digest("hex");
export function huellaMusica(p: PedidoMusicaEleven, conexion: string, base = ""): string {
  return sha(JSON.stringify({ ...cuerpoMusica(p), conexion, base: baseSegura(base), output_format: ELEVEN_MUSICA_FORMATO }));
}

interface OpcionesMusica { file: string; pedido: PedidoMusicaEleven; conexion: string; base?: string; io: MusicaCacheIO; generar(): Promise<Buffer>; ahora?: () => string }
const bloqueos = new Map<string, Promise<void>>();

/** Dos bots con el mismo destino vuelven a comprobar la caché después de adquirir el turno. */
export async function musicaConCache(o: OpcionesMusica) {
  const absoluta = path.resolve(o.file), clave = process.platform === "win32" ? absoluta.toLowerCase() : absoluta;
  const anterior = bloqueos.get(clave) ?? Promise.resolve();
  let liberar!: () => void; const turno = new Promise<void>(r => { liberar = r; });
  bloqueos.set(clave, turno);
  await anterior;
  try { return await generarDentroDelTurno(o); }
  finally { liberar(); if (bloqueos.get(clave) === turno) bloqueos.delete(clave); }
}

/** El resultado usa un archivo propio por petición; el destino pedido sigue siendo un alias compatible. */
async function generarDentroDelTurno(o: OpcionesMusica) {
  const huella = huellaMusica(o.pedido, o.conexion, o.base);
  const archivo = /\.mp3$/i.test(o.file) ? o.file.replace(/\.mp3$/i, "." + huella.slice(0, 16) + ".mp3") : o.file + "." + huella.slice(0, 16) + ".mp3";
  const metadata = archivo + ".pradera-music.json";
  const [anterior, bytes] = await Promise.all([o.io.leer(metadata), o.io.leer(archivo)]);
  if (anterior && bytes?.length) {
    let dato: { huella?: string; audio?: string } | undefined;
    try { dato = JSON.parse(anterior.toString("utf8")); } catch { /* caché incompleta */ }
    if (dato?.huella === huella && dato.audio === sha(bytes)) {
      await o.io.escribir(o.file, bytes);
      return { archivo, solicitado: o.file, proveedor: "elevenlabs" as const, modelo: cuerpoMusica(o.pedido).model_id, reutilizada: true };
    }
  }
  const audio = await o.generar();
  if (!audio.length) throw new Error("ElevenLabs no entregó música: no se sustituirá por el sintetizador local.");
  await o.io.escribir(archivo, audio);
  await o.io.escribir(metadata, Buffer.from(JSON.stringify({ proveedor: "elevenlabs", modelo: cuerpoMusica(o.pedido).model_id, conexion: o.conexion, huella, audio: sha(audio), creada: o.ahora?.() ?? new Date().toISOString() }), "utf8"));
  await o.io.escribir(o.file, audio);
  return { archivo, solicitado: o.file, proveedor: "elevenlabs" as const, modelo: cuerpoMusica(o.pedido).model_id, reutilizada: false };
}
