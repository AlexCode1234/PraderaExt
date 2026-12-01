/**
 * RECORTE DEL SUJETO PARA COLLAGE (2026-11-22): una foto de FLUX local se pide con el sujeto sobre un fondo PLANO de color y aquí se quita ese fondo
 * por clave de color, con borde suavizado y sin el reflejo del color en el contorno. Determinista, sin dependencias (PNG con node:zlib).
 * El resultado es un PNG con alfa: el kit lo recorta por su silueta (`PK.collage.recorte(..., { forma: "alfa" })`) con borde blanco de sticker.
 * Una segmentación «de verdad» (BiRefNet u otro modelo) queda propuesta, no instalada: este camino solo necesita que el fondo sea plano.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

export const CLAVE_COLLAGE = "#00ff00";
/** Lo que se agrega al pedido de imagen para que el sujeto salga aislado sobre un fondo plano (inglés: así lo entiende FLUX). */
export function promptRecortable(prompt: string, clave = CLAVE_COLLAGE): string {
  const nombre = clave.toLowerCase() === "#00ff00" ? "pure chroma green" : clave.toLowerCase() === "#0000ff" ? "pure chroma blue" : `solid ${clave}`;
  return `${String(prompt ?? "").trim().replace(/[.\s]+$/, "")}. Single subject, centered, whole subject visible with margin, isolated on a perfectly flat ${nombre} (${clave}) background, studio cutout, no shadow on the background, no floor, no gradient, no other objects, no text.`;
}

export interface ImagenRGBA { ancho: number; alto: number; datos: Buffer }
const FIRMA = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const TABLA_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b: Buffer): number { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLA_CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

/** Decodifica un PNG de 8 bits por canal (escala de grises, RGB, gris+alfa o RGBA; sin entrelazado) a RGBA. */
export function leerPng(buf: Buffer): ImagenRGBA {
  if (buf.length < 8 || !buf.subarray(0, 8).equals(FIRMA)) throw new Error("No es un PNG.");
  let p = 8, ancho = 0, alto = 0, prof = 0, tipo = 0, entrelazado = 0; const idat: Buffer[] = [];
  while (p + 8 <= buf.length) {
    const largo = buf.readUInt32BE(p), t = buf.toString("latin1", p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + largo); p += 12 + largo;
    if (t === "IHDR") { ancho = d.readUInt32BE(0); alto = d.readUInt32BE(4); prof = d[8]; tipo = d[9]; entrelazado = d[12]; }
    else if (t === "IDAT") idat.push(d); else if (t === "IEND") break;
  }
  if (prof !== 8 || ![0, 2, 4, 6].includes(tipo) || entrelazado) throw new Error(`PNG no admitido (profundidad ${prof}, tipo ${tipo}${entrelazado ? ", entrelazado" : ""}): usa 8 bits RGB o RGBA.`);
  const canales = { 0: 1, 2: 3, 4: 2, 6: 4 }[tipo as 0 | 2 | 4 | 6], bpp = canales, fila = ancho * bpp, crudo = zlib.inflateSync(Buffer.concat(idat)), px = Buffer.alloc(fila * alto);
  for (let y = 0; y < alto; y++) {
    const f = crudo[y * (fila + 1)], src = y * (fila + 1) + 1, dst = y * fila;
    for (let x = 0; x < fila; x++) {
      const a = x >= bpp ? px[dst + x - bpp] : 0, b = y ? px[dst - fila + x] : 0, c = y && x >= bpp ? px[dst - fila + x - bpp] : 0, v = crudo[src + x];
      let r = v;
      if (f === 1) r = v + a; else if (f === 2) r = v + b; else if (f === 3) r = v + ((a + b) >> 1);
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
      px[dst + x] = r & 255;
    }
  }
  const datos = Buffer.alloc(ancho * alto * 4);
  for (let i = 0, j = 0; i < ancho * alto; i++, j += bpp) {
    const o = i * 4;
    if (canales === 4) { datos[o] = px[j]; datos[o + 1] = px[j + 1]; datos[o + 2] = px[j + 2]; datos[o + 3] = px[j + 3]; }
    else if (canales === 3) { datos[o] = px[j]; datos[o + 1] = px[j + 1]; datos[o + 2] = px[j + 2]; datos[o + 3] = 255; }
    else if (canales === 2) { datos[o] = datos[o + 1] = datos[o + 2] = px[j]; datos[o + 3] = px[j + 1]; }
    else { datos[o] = datos[o + 1] = datos[o + 2] = px[j]; datos[o + 3] = 255; }
  }
  return { ancho, alto, datos };
}
/** Codifica RGBA a PNG (filtro «arriba» por fila, deflate 9). */
export function escribirPng(img: ImagenRGBA): Buffer {
  const { ancho, alto, datos } = img, fila = ancho * 4, crudo = Buffer.alloc((fila + 1) * alto);
  for (let y = 0; y < alto; y++) { const o = y * (fila + 1); crudo[o] = 2; for (let x = 0; x < fila; x++) crudo[o + 1 + x] = (datos[y * fila + x] - (y ? datos[(y - 1) * fila + x] : 0)) & 255; }
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, "latin1"), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(ancho, 0); ihdr.writeUInt32BE(alto, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([FIRMA, chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(crudo, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

const hexRgb = (h: string): [number, number, number] => { const m = /^#?([0-9a-f]{6})$/i.exec(h.trim()); if (!m) throw new Error(`Color de clave no válido: «${h}» (usa #rrggbb).`); const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
/** Color del fondo: la mediana por canal del marco de 4 px de la imagen (FLUX nunca da el verde exacto). */
export function colorDeFondo(img: ImagenRGBA): [number, number, number] {
  const { ancho, alto, datos } = img, r: number[] = [], g: number[] = [], b: number[] = [], m = Math.max(1, Math.min(4, Math.floor(Math.min(ancho, alto) / 8)));
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) { if (x >= m && x < ancho - m && y >= m && y < alto - m) continue; const o = (y * ancho + x) * 4; r.push(datos[o]); g.push(datos[o + 1]); b.push(datos[o + 2]); }
  const med = (v: number[]) => v.sort((p, q) => p - q)[v.length >> 1];
  return [med(r), med(g), med(b)];
}
export interface OpcionesRecorte { /** #rrggbb o «auto» (el marco de la imagen). */ clave?: string; /** Distancia (0–441) bajo la cual es fondo seguro. */ tolerancia?: number; /** Rampa de la distancia hasta opaco. */ suavizado?: number; /** Radio (px) del desenfoque del alfa (borde suave). */ pluma?: number; /** Recorta al sujeto con este margen (px); -1 = no recorta. */ margen?: number }
export interface ResultadoRecorte { imagen: ImagenRGBA; clave: [number, number, number]; transparente: number; caja: { x: number; y: number; w: number; h: number } }
/**
 * Quita el fondo plano: alfa por distancia al color clave (rampa tolerancia → tolerancia + suavizado), pluma de 1 px, y el reflejo del color de la clave
 * en los semitransparentes se neutraliza (el canal dominante de la clave se limita al máximo de los otros dos). Recorta a la caja del sujeto.
 */
export function recortarPorClave(img: ImagenRGBA, o: OpcionesRecorte = {}): ResultadoRecorte {
  const { ancho, alto, datos } = img, clave = !o.clave || o.clave === "auto" ? colorDeFondo(img) : hexRgb(o.clave), tol = o.tolerancia ?? 70, suave = Math.max(1, o.suavizado ?? 60), pluma = o.pluma ?? 1;
  const dom = clave.indexOf(Math.max(...clave)), otros = [0, 1, 2].filter(i => i !== dom), a = new Float32Array(ancho * alto);
  for (let i = 0; i < ancho * alto; i++) { const o4 = i * 4, d = Math.hypot(datos[o4] - clave[0], datos[o4 + 1] - clave[1], datos[o4 + 2] - clave[2]); a[i] = Math.min(1, Math.max(0, (d - tol) / suave)) * (datos[o4 + 3] / 255); }
  let al = a;
  for (let k = 0; k < pluma; k++) {
    const b = new Float32Array(ancho * alto);
    for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) { let s = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= ancho || yy >= alto) continue; s += al[yy * ancho + xx]; n++; } b[y * ancho + x] = s / n; }
    al = b;
  }
  const out = Buffer.alloc(ancho * alto * 4); let transp = 0, x0 = ancho, y0 = alto, x1 = -1, y1 = -1;
  for (let i = 0; i < ancho * alto; i++) {
    const o4 = i * 4, v = al[i]; out[o4] = datos[o4]; out[o4 + 1] = datos[o4 + 1]; out[o4 + 2] = datos[o4 + 2];
    if (v < 1) { const tope = Math.max(datos[o4 + otros[0]], datos[o4 + otros[1]]); if (out[o4 + dom] > tope) out[o4 + dom] = tope; }
    out[o4 + 3] = Math.round(v * 255);
    if (v < 0.5) transp++; else { const x = i % ancho, y = (i / ancho) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  let caja = { x: 0, y: 0, w: ancho, h: alto }, imagen: ImagenRGBA = { ancho, alto, datos: out };
  const m = o.margen ?? 8;
  if (m >= 0 && x1 >= x0 && y1 >= y0) {
    const cx = Math.max(0, x0 - m), cy = Math.max(0, y0 - m), cw = Math.min(ancho, x1 + m + 1) - cx, ch = Math.min(alto, y1 + m + 1) - cy, rec = Buffer.alloc(cw * ch * 4);
    for (let y = 0; y < ch; y++) out.copy(rec, y * cw * 4, ((cy + y) * ancho + cx) * 4, ((cy + y) * ancho + cx + cw) * 4);
    caja = { x: cx, y: cy, w: cw, h: ch }; imagen = { ancho: cw, alto: ch, datos: rec };
  }
  return { imagen, clave, transparente: Math.round(transp / (ancho * alto) * 1000) / 1000, caja };
}
/** Archivo → archivo: lee el PNG, quita el fondo y escribe `<nombre>-recorte.png` (o `destino`). Error claro si casi nada es fondo (la foto no vino sobre un fondo plano). */
export function recortarArchivo(origen: string, o: OpcionesRecorte & { destino?: string } = {}): { archivo: string; transparente: number; caja: ResultadoRecorte["caja"]; clave: string } {
  const r = recortarPorClave(leerPng(fs.readFileSync(origen)), o);
  if (r.transparente < 0.05) throw new Error(`No encontré un fondo plano que quitar en «${path.basename(origen)}» (solo ${Math.round(r.transparente * 100)} % del cuadro es del color ${r.clave.join(",")}): pide la imagen con el sujeto aislado sobre un fondo de un color.`);
  const destino = o.destino || origen.replace(/\.png$/i, "") + "-recorte.png", tmp = destino + ".tmp";
  fs.writeFileSync(tmp, escribirPng(r.imagen)); fs.renameSync(tmp, destino);
  return { archivo: destino, transparente: r.transparente, caja: r.caja, clave: "#" + r.clave.map(v => v.toString(16).padStart(2, "0")).join("") };
}

/**
 * PUNTO DE ENCHUFE — segmentación real (rembg + BiRefNet en ~/ia-local). Para fotos SIN fondo plano. YA ENCHUFADO (2026-11-22) por imagenCapas.ts (`instalarSegmentadorRembg`): lo usa «imagen-fondo»
 * para animar el sujeto en parallax; la opción `recorte: "segmentar"` de la tarjeta «Imagen local» (collage) sigue pendiente.
 * Contrato: `(origen PNG/JPG, destino PNG) → { archivo }`, PNG con alfa del mismo tamaño o recortado al sujeto; error claro si el modelo no está.
 * Cómo se integra cuando exista: (1) un módulo que lance el proceso local (sin shell, con tope de tiempo y en la cola única de GPU, como imagelocal.ts)
 * y llame `registrarSegmentador(f)` al cargar; (2) la tarjeta «Imagen local» suma la opción `recorte: "segmentar"` (catalog.ts, contract.ts y
 * schemas/flow.schema.json) que usa `segmentadorActual()` en vez de `recortarArchivo`; (3) el kit no cambia: recibe un PNG con alfa (`forma: "alfa"`).
 * Revisar pelo fino y desenfoque al 100 % en 3 cuadros (punto débil conocido de BiRefNet).
 */
export type Segmentador = (origen: string, destino: string) => Promise<{ archivo: string }>;
let segmentador: Segmentador | undefined;
export function registrarSegmentador(f: Segmentador | undefined): void { segmentador = f; }
export const segmentadorActual = (): Segmentador | undefined => segmentador;
