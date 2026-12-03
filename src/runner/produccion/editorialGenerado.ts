/**
 * EDITORIAL · material GENERADO con IA (Higgsfield por su herramienta de terminal, ver ../higgsCli.ts): el director puede pedir como máximo 2 escenas «generado» por video
 * (el gancho y un momento clave) describiendo la toma en una línea. El host arma el prompt EN INGLÉS con el estilo del canal (paleta e identidad de la plantilla), genera la
 * imagen (barata) y, si la escena pide clip, el clip DESDE ESA IMAGEN (`--start-image`) para mantener al sujeto; luego baja los cuadros (el render dibuja cuadro a cuadro).
 * Lo que sale mal (sin herramienta, tope de créditos, rechazo del contenido, falla de ffmpeg) NO bloquea: la escena pasa a un panel de texto y queda dicho en las observaciones.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { HiggsCliError, perfilGen, type HiggsCli, type Params, type ResultadoGen, type TipoGen } from "../higgsCli";
import { CAMARA_GENERADA, type PlanEditorial, type PlanEscena, type TemaCanal } from "./editorialGuion";
import type { Clip } from "./editorialMaterial";

export const MAX_GENERADOS = 2;
/** Marca de contenido generado con IA (las redes la exigen): va en el texto de cada red, en la ficha y en los metadatos del archivo. */
export const ETIQUETA_IA = "Contenido generado con IA: parte de las imágenes de este video fue creada con inteligencia artificial.";
export type ModoGenerado = "normal" | "publicar";
/** `HIGGSFIELD` de la plantilla: apagado por defecto («no», vacío, 0, false); «si» = modelos baratos; «publicar» = modelos de pieza final. */
export function modoGenerado(v: unknown): ModoGenerado | undefined {
  const t = String(v ?? "").trim().toLowerCase();
  if (!t || /^(no|0|false|off|apagado|nunca)$/.test(t)) return undefined;
  return t === "publicar" ? "publicar" : "normal";
}

// ---------- estilo del canal en inglés (desde su paleta)
export function nombreColor(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? "").trim()); if (!m) return "";
  const n = parseInt(m[1], 16), r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn, s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0; if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
  if (s < 0.12) return l > 0.8 ? "off-white" : l > 0.5 ? "light grey" : l > 0.2 ? "charcoal" : "near-black";
  const tono = h < 15 || h >= 345 ? "red" : h < 40 ? "orange" : h < 65 ? "amber" : h < 95 ? "lime green" : h < 150 ? "green" : h < 200 ? "teal" : h < 220 ? "cyan" : h < 255 ? "blue" : h < 290 ? "violet" : "magenta";
  return (l < 0.22 ? "deep dark " : l > 0.75 ? "pale " : "") + tono;
}
export function estiloDelCanal(t: Pick<TemaCanal, "colores" | "nombre">): string {
  const c = t.colores, a = [nombreColor(c.bg2 ?? c.bg), nombreColor(c.acento), nombreColor(c.acento2)];
  return `Channel look (${t.nombre}): ${a[0]} dominant tones and shadows, ${a[1]} as the single accent light${a[2] ? `, ${a[2]} as the secondary accent` : ""}, clean cinematic editorial style, restrained palette, soft film grain`;
}
const limpiarToma = (t: unknown): string => String(t ?? "").replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 400);
export const promptImagen = (toma: string, t: Pick<TemaCanal, "colores" | "nombre">): string => `${limpiarToma(toma)}. ${estiloDelCanal(t)}. Vertical 9:16 frame, one clear subject, shallow depth of field. No text, no letters, no numbers, no logos, no watermark, no captions.`;
export const promptClip = (toma: string, t: Pick<TemaCanal, "colores" | "nombre">, camara?: unknown): string => {
  const c = typeof camara === "string" && Object.prototype.hasOwnProperty.call(CAMARA_GENERADA, camara)
    ? CAMARA_GENERADA[camara as keyof typeof CAMARA_GENERADA] : CAMARA_GENERADA.fija;
  return `${limpiarToma(toma)}. ${c} A single continuous shot; preserve the subject identity and natural motion. ${estiloDelCanal(t)}. No text, no subtitles, no logos, no watermark.`;
};

// ---------- plan: qué escenas quedan como «generado»
const vozPlana = (voz: string): string => voz.split(/\s+/).filter(Boolean).map(w => w.replace(/#\w*/, "").split("|")[0].replace(/_/g, " ")).join(" ");
/** Panel de texto con la frase de la escena: lo que se dibuja si no hay material generado. */
const respaldo = (e: PlanEscena): PlanEscena["visual"] => ({ tipo: "palabras", p: { frase: vozPlana(e.voz).split(/\s+/).slice(0, 12).join(" "), cambios: [] } });
export interface ResolucionGenerado { plan: PlanEditorial; observaciones: string[]; /** Índices de las escenas que SÍ se generan. */ pedidas: number[] }
/** Deja como «generado» solo lo que se puede generar (activado, con «toma», dentro del máximo); el resto pasa a un panel de texto y queda anotado. Pura. */
export function resolverGenerado(plan: PlanEditorial, o: { habilitado: boolean; max?: number }): ResolucionGenerado {
  const obs: string[] = [], pedidas: number[] = [], max = o.max ?? MAX_GENERADOS;
  const escenas = plan.escenas.map((e, i): PlanEscena => {
    if (e.visual.tipo !== "generado") return e;
    const n = `escena ${i + 1} (${e.id})`, toma = limpiarToma(e.visual.p?.toma), clip = e.visual.p?.clip === true || /^(si|sí|true|1)$/i.test(String(e.visual.p?.clip ?? ""));
    const fuera = (m: string): PlanEscena => { obs.push(`${n}: ${m}`); return { ...e, visual: respaldo(e) }; };
    if (!o.habilitado) return fuera("el director pidió material generado y HIGGSFIELD no está activado o disponible: se dibuja un panel de texto");
    if (!toma) return fuera("el visual «generado» no traía la «toma»: se dibuja un panel de texto");
    if (pedidas.length >= max) return fuera(`el máximo es ${max} escenas generadas por video: esta se dibuja como panel de texto`);
    pedidas.push(i);
    return { ...e, visual: { tipo: "generado", p: { ...e.visual.p, toma, clip } } };
  });
  return { plan: { ...plan, escenas }, observaciones: obs, pedidas };
}

// ---------- cuadros (ffmpeg): el render dibuja cuadro a cuadro, así que el material viaja como imágenes
export type ExtraerCuadros = (archivo: string, o: { fps: number; ancho: number }) => Promise<{ cuadros: string[]; w: number; h: number; segundos: number }>;
/** Tamaño de un JPEG (marcador SOF). */
export function dimsJpeg(b: Buffer): { w: number; h: number } | undefined {
  for (let i = 2; i + 9 < b.length;) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }; i += 2 + b.readUInt16BE(i + 2); }
  return undefined;
}
const run = (args: string[]): Promise<void> => new Promise((res, rej) => execFile("ffmpeg", args, { windowsHide: true, maxBuffer: 1e7 }, (e, _o, err) => (e ? rej(new Error(`ffmpeg: ${String(err || e.message).slice(0, 300)}`)) : res())));
export const extraerCuadros: ExtraerCuadros = async (archivo, o) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-gen-"));
  try {
    const video = /\.mp4$/i.test(archivo);
    await run(["-hide_banner", "-loglevel", "error", "-y", "-i", archivo, "-vf", `${video ? `fps=${o.fps},` : ""}scale=${o.ancho}:-2:flags=lanczos`, ...(video ? [] : ["-frames:v", "1"]), "-q:v", "4", path.join(dir, "f%04d.jpg")]);
    const fs_ = fs.readdirSync(dir).filter(f => f.endsWith(".jpg")).sort(); if (!fs_.length) throw new Error("ffmpeg no sacó ningún cuadro");
    const bufs = fs_.map(f => fs.readFileSync(path.join(dir, f))), dim = dimsJpeg(bufs[0]) ?? { w: o.ancho, h: Math.round(o.ancho * 16 / 9) };
    return { cuadros: bufs.map(b => "data:image/jpeg;base64," + b.toString("base64")), w: dim.w, h: dim.h, segundos: video ? Math.round(fs_.length / o.fps * 100) / 100 : 5 };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
};

// ---------- generación
export interface UsoGenerado { escena: string; tipo: "imagen" | "video"; modelo: string; creditos: number; segundos: number; id: string; archivo: string; /** Ya estaba generado con el mismo pedido en esta carpeta: no se volvió a pagar. */ reusado?: boolean }
export interface DepsGenerado { cli: Pick<HiggsCli, "generar">; calidad: ModoGenerado; carpeta: string; tema: Pick<TemaCanal, "colores" | "nombre">; cuadros?: ExtraerCuadros; log?: (t: string) => void }
export interface ResultadoGenerado { plan: PlanEditorial; clips: Record<string, Clip>; observaciones: string[]; usos: UsoGenerado[]; /** Lo que se omitió o falló, con su motivo (ya redactado para la persona). */ omitidas: string[] }
export const FPS_CLIP = 15, ANCHO_CLIP = 540, ANCHO_IMAGEN = 720;

/** Lo mismo con el mismo prompt, modelo y parámetros no se vuelve a pagar: el resultado queda junto al archivo (`<nombre>.json`) y un re-render de la misma pieza lo reutiliza. */
async function conCache(cli: Pick<HiggsCli, "generar">, tipo: TipoGen, modelo: string, params: Params, o: { carpeta: string; nombre: string; imagenInicio?: string }): Promise<ResultadoGen & { reusado?: boolean }> {
  const meta = path.join(o.carpeta, o.nombre + ".json"), huella = createHash("sha256").update(JSON.stringify([tipo, modelo, params, o.imagenInicio ?? ""])).digest("hex").slice(0, 24);
  try { const m = JSON.parse(fs.readFileSync(meta, "utf8")) as { huella: string; resultado: ResultadoGen }; if (m.huella === huella && fs.existsSync(m.resultado.archivo)) return { ...m.resultado, creditos: 0, reusado: true }; } catch { /* no hay nada que reutilizar */ }
  const r = await cli.generar(tipo, modelo, params, o);
  try { fs.mkdirSync(o.carpeta, { recursive: true }); fs.writeFileSync(meta, JSON.stringify({ huella, resultado: r })); } catch { /* sin caché: la próxima vez se paga de nuevo, nada se rompe */ }
  return r;
}
/** Genera el material de las escenas «generado» (en paralelo: el tope de créditos es un solo contador y se reserva antes de cada espera). Nunca lanza: lo que falla deja la escena como panel de texto. */
export async function producirGenerados(plan: PlanEditorial, d: DepsGenerado): Promise<ResultadoGenerado> {
  const obs: string[] = [], omitidas: string[] = [], usos: UsoGenerado[] = [], clips: Record<string, Clip> = {}, cuadros = d.cuadros ?? extraerCuadros, log = d.log ?? (() => undefined);
  const img = perfilGen("imagen", d.calidad), vid = perfilGen("video", d.calidad);
  const un = async (e: PlanEscena, i: number): Promise<PlanEscena> => {
    if (e.visual.tipo !== "generado") return e;
    const n = `escena ${i + 1} (${e.id})`, p = e.visual.p, toma = String(p.toma), quiereClip = p.clip === true, recurso = `gen-${e.id}`, base = `generado-${e.id}`;
    const sin = (m: string): PlanEscena => { omitidas.push(`${n}: ${m}`); obs.push(`${n}: ${m}; se dibuja un panel de texto`); return { ...e, visual: respaldo(e) }; };
    let imagen;
    try { imagen = await conCache(d.cli, "imagen", img.modelo, { prompt: promptImagen(toma, d.tema), ...img.params }, { carpeta: d.carpeta, nombre: `${base}-imagen` }); }
    catch (x) { return sin(`sin imagen generada (${x instanceof HiggsCliError ? x.message : (x as Error).message})`); }
    usos.push({ escena: e.id, tipo: "imagen", modelo: imagen.modelo, creditos: imagen.creditos, segundos: imagen.segundos, id: imagen.id, archivo: imagen.archivo, ...(imagen.reusado ? { reusado: true } : {}) });
    let movimiento: "clip" | "camara" = "camara", clip: Clip | undefined;
    if (quiereClip) {
      try {
        const v = await conCache(d.cli, "video", vid.modelo, { prompt: promptClip(toma, d.tema, e.visual.p?.camara), ...vid.params }, { carpeta: d.carpeta, nombre: `${base}-clip`, imagenInicio: imagen.id });
        usos.push({ escena: e.id, tipo: "video", modelo: v.modelo, creditos: v.creditos, segundos: v.segundos, id: v.id, archivo: v.archivo, ...(v.reusado ? { reusado: true } : {}) });
        const c = await cuadros(v.archivo, { fps: FPS_CLIP, ancho: ANCHO_CLIP }); clip = { fps: FPS_CLIP, w: c.w, h: c.h, segundos: c.segundos, cuadros: c.cuadros }; movimiento = "clip";
      } catch (x) { const m = `el clip no se generó (${x instanceof HiggsCliError ? x.message : (x as Error).message}); se usa la imagen con movimiento de cámara`; omitidas.push(`${n}: ${m}`); obs.push(`${n}: ${m}`); }
    }
    if (!clip) {
      try { const c = await cuadros(imagen.archivo, { fps: 1, ancho: ANCHO_IMAGEN }); clip = { fps: 1, w: c.w, h: c.h, segundos: 5, cuadros: c.cuadros.slice(0, 1) }; }
      catch (x) { return sin(`no pude preparar la imagen generada (${(x as Error).message.slice(0, 160)})`); }
    }
    clips[recurso] = clip;
    log(`  [editorial] ${n}: ${movimiento === "clip" ? "clip" : "imagen"} generado (${usos.filter(u => u.escena === e.id).map(u => `${u.modelo} ${u.reusado ? "reutilizado" : `${u.creditos} créditos`}`).join(" + ")})`);
    return { ...e, visual: { tipo: "generado", p: { ...p, recurso, clip: movimiento === "clip", movimiento, ia: true } } };
  };
  const escenas = await Promise.all(plan.escenas.map(un));
  return { plan: { ...plan, escenas }, clips, observaciones: obs, usos, omitidas };
}
