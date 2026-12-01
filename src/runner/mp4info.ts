import * as fs from "node:fs";

/**
 * Lee de un MP4/MOV (solo la cabecera «moov», sin ffprobe ni dependencias) cuánto dura y qué proporción tiene la imagen.
 * Sirve para revisar un video ANTES de subirlo (p. ej. un Reel exige 3 a 90 s y 9:16). Devuelve undefined si el archivo no es un MP4 legible.
 */
export interface Mp4Info { segundos: number; ancho: number; alto: number }

interface Box { tipo: string; ini: number; fin: number }
function cajas(b: Buffer, desde: number, hasta: number): Box[] {
  const out: Box[] = [];
  let o = desde;
  while (o + 8 <= hasta) {
    let size = b.readUInt32BE(o);
    const tipo = b.toString("latin1", o + 4, o + 8);
    let head = 8;
    if (size === 1) { if (o + 16 > hasta) break; size = Number(b.readBigUInt64BE(o + 8)); head = 16; }
    else if (size === 0) size = hasta - o;
    if (size < head || o + size > hasta) break;
    out.push({ tipo, ini: o + head, fin: o + size });
    o += size;
  }
  return out;
}
const hijo = (b: Buffer, p: Box, tipo: string) => cajas(b, p.ini, p.fin).find(c => c.tipo === tipo);

/** Cabecera del archivo: busca la caja «moov» recorriendo solo los encabezados de las cajas de primer nivel. */
function leerMoov(file: string): Buffer | undefined {
  let fd: number | undefined;
  try {
    fd = fs.openSync(file, "r");
    const size = fs.fstatSync(fd).size, hd = Buffer.alloc(16);
    let o = 0;
    while (o + 8 <= size) {
      fs.readSync(fd, hd, 0, 16, o);
      let box = hd.readUInt32BE(0), head = 8;
      const tipo = hd.toString("latin1", 4, 8);
      if (o === 0 && tipo !== "ftyp") return undefined;
      if (box === 1) { box = Number(hd.readBigUInt64BE(8)); head = 16; } else if (box === 0) box = size - o;
      if (box < head) return undefined;
      if (tipo === "moov") {
        const len = box - head;
        if (len <= 0 || len > 64 * 1024 * 1024) return undefined;
        const m = Buffer.alloc(len); fs.readSync(fd, m, 0, len, o + head); return m;
      }
      o += box;
    }
    return undefined;
  } catch { return undefined; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch { /* nada */ } }
}

export function mp4Info(file: string): Mp4Info | undefined {
  const b = leerMoov(file); if (!b) return undefined;
  try {
    const top = cajas(b, 0, b.length), mvhd = top.find(c => c.tipo === "mvhd"); if (!mvhd) return undefined;
    const v = b.readUInt8(mvhd.ini), escala = v === 1 ? b.readUInt32BE(mvhd.ini + 20) : b.readUInt32BE(mvhd.ini + 12), dur = v === 1 ? Number(b.readBigUInt64BE(mvhd.ini + 24)) : b.readUInt32BE(mvhd.ini + 16);
    if (!escala) return undefined;
    let ancho = 0, alto = 0;
    for (const trak of top.filter(c => c.tipo === "trak")) {
      const mdia = hijo(b, trak, "mdia"), hdlr = mdia && hijo(b, mdia, "hdlr");
      if (!hdlr || b.toString("latin1", hdlr.ini + 8, hdlr.ini + 12) !== "vide") continue;
      const tk = hijo(b, trak, "tkhd"); if (!tk) continue;
      const t1 = b.readUInt8(tk.ini) === 1, mat = tk.ini + (t1 ? 52 : 40), wi = tk.ini + (t1 ? 88 : 76);
      let w = b.readUInt32BE(wi) / 65536, h = b.readUInt32BE(wi + 4) / 65536;
      const a = b.readInt32BE(mat), bb = b.readInt32BE(mat + 4);
      if (a === 0 && bb !== 0) [w, h] = [h, w];                      // girado 90° o 270°
      ancho = Math.round(w); alto = Math.round(h); break;
    }
    return { segundos: Math.round((dur / escala) * 1000) / 1000, ancho, alto };
  } catch { return undefined; }
}
