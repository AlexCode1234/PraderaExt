import * as fs from "node:fs";
import * as path from "node:path";
import { renderVideoDetailed, launchBrowser, closeBrowser, findBrowser, rmProfile, type VideoOptions, type VideoResult, type Launched } from "./video";
import * as camara from "../../media/video/pradera-camara3d.js";
import * as estilos from "../../media/video/pradera-estilos3d.js";

/**
 * CAPA 3D de Pradera (2026-11-21): escena 2.5D/3D con cámara real (three.js) y dos estilos, «anime» y «papel recortado».
 * Archivo NUEVO: no toca video.ts. La matemática (rig de cámara, estilos, impact frame) vive en media/video/pradera-camara3d.js y
 * pradera-estilos3d.js (puras, probadas en Node) y el dibujo en media/video/pradera-escena3d.js (página de render).
 *
 * CONECTADA AL MOTOR (2026-11-21):
 *   1) DENTRO DE UN GUION (lo normal): una escena con formato "capa3d" y sus `datos` (ver DatosCapa3d / escenaCapa3d). Se dibuja en el mismo video que las
 *      escenas 2D, con sus transiciones, subtítulos y sonido; validada por guion.ts (revisarCapa3d) y documentada al Director en docGuionVideo (docCapa3d).
 *   2) Escena 3D sola (varias tomas, sin guion): renderCapa3d({ spec, out, width, height, fps }) o la escena de fábrica "capa3d" (VIDEO_SCENES).
 *   3) Cámaras 2D → 3D: en una escena capa3d la «camara» 2D se traduce (camara3dDe2d); una cámara 3D pedida en una escena 2D se cambia por su equivalente (cam3d.a2D).
 *   4) Golpes del plan de sonido → impact frames: impactosDeSfx(plan.sfx) (los «hit» y «thud» se vuelven 3 cuadros de impacto).
 *   5) PC sin GPU: launchBrowser pasa siempre --enable-unsafe-swiftshader (Chrome ≥137 ya no cae solo al WebGL por software); con GPU no cambia nada, la GPU se usa igual.
 */

/** Archivos de la capa 3D que la página puede pedir (para sumarlos a VIDEO_LIBS si se carga por ruta). */
export const CAPA3D_LIBS = ["vendor/pradera-three.js", "pradera-camara3d.js", "pradera-estilos3d.js", "pradera-escena3d.js", "pradera-capa3d.js"] as const;
/** Escena de fábrica (ruta relativa a media/video). */
export const CAPA3D_ESCENA = "escenas/capa3d.html";
/** Definición del «formato» para el catálogo (se registra aquí y no en formatos.json). */
export const FORMATO_CAPA3D = {
  id: "capa3d", nombre: "Capa 3D", tecnica: "three3d", escena: CAPA3D_ESCENA, libs: CAPA3D_LIBS, estilos: Object.keys(estilos.ESTILOS),
  requiere: { webgl: true, gpu: "recomendada (hay respaldo por software, más lento)", modelos3d: "opcional (media/models/*.glb)" },
  cuandoUsar: "Tomas con profundidad real: paralaje, dolly zoom, órbitas, anime con golpes, collage de papel. Cuando se necesite cámara de cine.",
  cuandoNo: "Texto cinético puro, gráficos de datos o cualquier toma plana donde el movimiento 2D alcanza.",
} as const;

export const ESTILOS_3D = Object.keys(estilos.ESTILOS) as Array<"anime" | "papel" | "neutro">;
export const MOVIMIENTOS_3D = camara.LISTA;
export const FORMAS_PAPEL = estilos.FORMAS;

export interface Capa3dCapa {
  tipo: "imagen" | "texto" | "forma";
  /** fondo | medio | frente (z = -0,6 / 0 / +0,35 de la distancia de cámara); `z` explícito manda. */
  capa?: "fondo" | "medio" | "frente"; z?: number;
  /** Centro y alto en unidades de pantalla (la escena mide 10 de alto a la distancia del sujeto). */
  x?: number; y?: number; alto?: number; ancho?: number; proporcion?: number;
  /** El plano cubre toda la pantalla con margen para el paralaje. */
  cubrir?: boolean;
  forma?: "rect" | "blob" | "colina" | "circulo" | "nube"; color?: string; color2?: string; motivo?: "lunares" | "rayas"; colorMotivo?: string; bordeColor?: string;
  texto?: string; fuente?: string; peso?: number;
  /** Clave de `imagenes`. */
  imagen?: string;
  /** Multiplicador del balanceo del papel (0 = quieta). */
  balanceo?: number; flota?: number;
}
export interface Capa3dToma {
  dur: number; estilo: "anime" | "papel" | "neutro"; estiloParams?: Record<string, unknown>; fondo?: string;
  camara?: { movimiento?: string; intensidad?: number; easing?: string; objetivo?: [number, number, number]; base?: { fov?: number } } & Record<string, unknown>;
  capas?: Capa3dCapa[];
  /** Modelo GLB de media/models (robot, gata, samoyedo, scene) o uno de `modelos`. */
  modelo3d?: { id: string; clip?: string; alto?: number; pos?: [number, number, number]; giro?: number; velocidad?: number };
}
export interface Capa3dSpec {
  semilla?: number | string; tomas: Capa3dToma[];
  /** id → GLB en base64 (renderCapa3d carga solo los de media/models que pidan las tomas). */
  modelos?: Record<string, string>;
  /** clave → ruta de un archivo de imagen o data: URL. */
  imagenes?: Record<string, string>;
  /** Fuerza el WebGL por software (pruebas del respaldo). */
  software?: boolean;
}

/** `datos` de una escena de guion con formato "capa3d": la API con la que el Director de arte pide una escena 3D. */
export interface DatosCapa3d {
  estilo?: "anime" | "papel" | "neutro"; estiloParams?: Record<string, unknown>; fondo?: string; semilla?: number;
  planos?: Capa3dCapa[];
  modelo?: { id: "robot" | "gata" | "samoyedo"; clip?: string; alto?: number; pos?: [number, number, number]; giro?: number; velocidad?: number };
  camara3d?: { movimiento: string; intensidad?: number; easing?: string } & Record<string, unknown>;
  /** Impact frames: segundos desde el inicio de la escena. */
  impactos?: Array<{ at: number; cuadros?: number }>;
  velocidad?: { modo?: "radial" | "lineal"; at?: number; dur?: number; intensidad?: number; centro?: [number, number]; angulo?: number; densidad?: number; tinta?: "blanco" | "negro" };
}
/** Una escena de guion con la capa 3D lista para ponerla en `guion.escenas`. */
export function escenaCapa3d(datos: DatosCapa3d, o: { dur?: number; camara?: string; transicion?: { tipo: string; dur?: number }; voz?: string } = {}) {
  return { formato: "capa3d" as const, dur: o.dur ?? 4, datos: datos as Record<string, unknown>, ...(o.camara ? { camara: o.camara } : {}), ...(o.transicion ? { transicion: o.transicion } : {}), ...(o.voz ? { voz: o.voz } : {}) };
}

/** Opciones de cámara 3D para un movimiento 2D del motor actual. */
export function camara3dDe2d(nombre2d: string, extra?: Partial<camara.OpcionesCamara>) { return camara.desde2D(nombre2d, extra); }
export const impactosDeSfx = estilos.impactosDeSfx;
export const faseImpacto = estilos.faseImpacto;

/** Errores del especificador (lista vacía = válido). */
export function validarCapa3d(spec: unknown): string[] { return estilos.validarEscena(spec, camara); }

/** Segundos totales de la escena 3D. */
export function duracionCapa3d(spec: Capa3dSpec): number { return Math.round(spec.tomas.reduce((a, t) => a + Number(t.dur || 0), 0) * 1000) / 1000; }

function assetsDe(explicit?: string): string {
  const c = [explicit, path.join(__dirname, "..", "media", "video"), path.join(__dirname, "..", "..", "media", "video"), path.join(process.cwd(), "media", "video")].filter((x): x is string => !!x);
  const hit = c.find(d => fs.existsSync(path.join(d, "escenas", "capa3d.html")));
  if (!hit) throw new Error("No encuentro media/video/escenas/capa3d.html. Reinstala la extensión.");
  return hit;
}

/** HTML autosuficiente de la escena (las librerías van incrustadas: no hace falta sumarlas a VIDEO_LIBS). */
export function htmlCapa3d(assetsDir?: string): string {
  const dir = assetsDe(assetsDir), html = fs.readFileSync(path.join(dir, CAPA3D_ESCENA), "utf8");
  return html.replace(/<script src="\.\.\/([^"]+)"><\/script>/g, (_m, rel: string) => {
    if (!(CAPA3D_LIBS as readonly string[]).includes(rel)) throw new Error(`La escena capa3d pide un archivo que no es de la capa 3D: ${rel}`);
    return "<script>" + fs.readFileSync(path.join(dir, rel), "utf8").replace(/<\/script/gi, "<\\/script") + "</script>";
  });
}

const MIME: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif" };
/** Deja en el spec los GLB de media/models que piden las tomas y las imágenes como data:. */
export function prepararRecursos(spec: Capa3dSpec, dir: string): Capa3dSpec {
  const out: Capa3dSpec = { ...spec, modelos: { ...(spec.modelos ?? {}) }, imagenes: {} };
  for (const t of spec.tomas) {
    const id = t.modelo3d?.id; if (!id || out.modelos![id]) continue;
    if (!/^[a-z0-9-]+$/i.test(id)) throw new Error(`Id de modelo 3D no válido: «${id}».`);
    const f = path.join(dir, "..", "models", id + ".glb");
    if (!fs.existsSync(f)) throw new Error(`No encuentro el modelo 3D «${id}» (${f}).`);
    out.modelos![id] = fs.readFileSync(f).toString("base64");
  }
  for (const [k, v] of Object.entries(spec.imagenes ?? {})) {
    if (v.startsWith("data:")) { out.imagenes![k] = v; continue; }
    const p = path.resolve(v), mime = MIME[path.extname(p).toLowerCase()];
    if (!mime) throw new Error(`La imagen «${k}» (${path.basename(p)}) no es PNG, JPG, WEBP ni GIF.`);
    if (!fs.existsSync(p)) throw new Error(`No existe la imagen «${k}»: ${p}`);
    out.imagenes![k] = `data:${mime};base64,` + fs.readFileSync(p).toString("base64");
  }
  return out;
}

export interface RenderCapa3dOptions extends Omit<VideoOptions, "scene" | "params" | "out"> { spec: Capa3dSpec; out: string }
/** Renderiza la escena 3D a MP4 con el motor de video (Chrome sin cabeza + WebCodecs), cuadro a cuadro y determinista. */
export async function renderCapa3d(o: RenderCapa3dOptions): Promise<VideoResult> {
  const errs = validarCapa3d(o.spec);
  if (errs.length) throw new Error("La escena 3D no es válida: " + errs.join(" "));
  const dir = assetsDe(o.assetsDir), { spec, ...rest } = o;
  return renderVideoDetailed({ ...rest, assetsDir: rest.assetsDir ?? dir, scene: htmlCapa3d(dir), params: prepararRecursos(spec, dir), seconds: rest.seconds ?? duracionCapa3d(spec), width: rest.width ?? 1080, height: rest.height ?? 1920 });
}

export interface SondaWebgl { ok: boolean; renderer: string; vendor: string; software: boolean; maxSamples: number; halfFloat: boolean; error?: string }
/** Abre el navegador del motor y mira qué WebGL da (GPU real o por software). */
export async function sondearWebgl(browser?: string): Promise<SondaWebgl> {
  const exe = findBrowser(browser);
  if (!exe) return { ok: false, renderer: "", vendor: "", software: false, maxSamples: 0, halfFloat: false, error: "No hay Chrome ni Edge instalado." };
  const live: { browser?: Launched; profile?: string } = {};
  try {
    const b = await launchBrowser(exe, live, () => false, undefined, "probar WebGL");
    const page = await b.newPage();
    const r = await page.evaluate(() => {
      const c = document.createElement("canvas"), gl = c.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) as WebGL2RenderingContext | null;
      if (!gl) return { ok: false, renderer: "", vendor: "", maxSamples: 0, halfFloat: false };
      const d = gl.getExtension("WEBGL_debug_renderer_info");
      return { ok: true, renderer: String(gl.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : gl.RENDERER)), vendor: String(gl.getParameter(d ? d.UNMASKED_VENDOR_WEBGL : gl.VENDOR)), maxSamples: Number(gl.getParameter(gl.MAX_SAMPLES)), halfFloat: !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float")) };
    });
    return { ...r, software: /swiftshader|llvmpipe|software|microsoft basic/i.test(r.renderer) };
  } catch (e) {
    return { ok: false, renderer: "", vendor: "", software: false, maxSamples: 0, halfFloat: false, error: String((e as Error)?.message ?? e) };
  } finally {
    if (live.browser) await closeBrowser(live.browser); if (live.profile) await rmProfile(live.profile);
  }
}
