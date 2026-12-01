import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { registerGuionHooks } from "../agent/contract";
import { HISTORIA_MAX_ESCENAS, docHistoria, HISTORIA_MUESTRA, validarHistoria, validarApVector, type ApVector, validarDatosHistoria, compilarEscenaHistoria, lineasDeEscena, sinRotuloDeHablante, type Historia, type HistoriaCompilada, type DatosEscena, type VozPersonaje } from "./historia";
import { validarSonido, validarSecciones, type EfectoPlan, type SeccionMusica } from "./sonido";
import * as cam3d from "../../media/video/pradera-camara3d.js";
import * as simCaja from "../../media/video/pradera-simulacion.js";
import { recortarEnPalabra, type ProduccionCaja } from "./produccion/reparto";
import { validarDireccion, validarAtmosfera, tipografiasDisponibles, tipoTransicion, PD, CAMARAS, ENCUADRES, CAMARAS_NUEVAS, DOC_CAMARAS, DOC_ENCUADRES, TRANSICIONES_DIRECCION, TRANSICIONES_CANON, CASAS, HORAS_ATM, CLIMAS_ATM, validarMundo, MUNDOS, DOC_MUNDOS, PLANOS_SIN, semillaNum, type Direccion, type Atmosfera, type Mundo, type PlanoEscena } from "./direccion";

/**
 * GUION DE VIDEO — estilo ≠ formato ≠ guion.
 *
 *  · Estilo (piel): media/video/estilos/<id>.json — paleta, fuentes, textura, caja, movimiento, transición, audio.
 *  · Formato: la estructura de UNA escena (gancho, dato, oferta, lista…), definida en media/video/formatos.json (límites, ejemplo) e implementada
 *    en media/video/pradera-formatos.js. Cualquier formato sirve con cualquier estilo.
 *  · Guion: JSON con la lista de escenas, el estilo, el aspecto (9:16, 1:1, 4:5, 16:9), la red (zonas seguras), subtítulos, audio y marca.
 *  · Anuncio: plantillas de guion (media/video/anuncios.json) con variantes de 6, 15 y 30 s: gancho, oferta, antes/después, beneficios, cierre.
 *
 * Este archivo valida y corrige el guion (mensajes en español, accionables), calcula la línea de tiempo (duraciones, transiciones, voz, subtítulos
 * por frase) y arma anuncios. El dibujo ocurre en la página del video (escenas/guion.html). Nada aquí usa red.
 */
// eslint-disable-next-line @typescript-eslint/no-var-requires
const CAPT = require("../../media/video/pradera-capt.js") as {
  limpiar(s: string): string; palabras(s: string): string[]; pesos(p: string[]): number[]; partir(t: string, max?: number): string[];
  frases(texto: string, vozSeg: number, inicio?: number, max?: number): Array<{ texto: string; at: number; dur: number; palabras: Array<{ palabra: string; at: number; dur: number; w0: number; w1: number }> }>;
  srt(f: Array<{ texto: string; at: number; dur: number }>): string; timeline(frase: string, voz: number): Array<{ palabra: string; at: number; dur: number; w0: number; w1: number }>;
};
export const subtitulosSrt = CAPT.srt;

export const ASPECTOS = ["9:16", "1:1", "4:5", "16:9"] as const;
export const REDES = ["reels", "tiktok", "shorts", "linkedin", "generico"] as const;
export const GENEROS_MUSICA = ["chiptune", "lofi", "corporativo", "percusion-anuncio"] as const;
/** Las mismas que dibuja la página (pradera-anim.js) y que acepta la dirección: una sola lista (direccion.ts). */
export const TRANSICIONES = TRANSICIONES_CANON;
export const POSICIONES_PRESENTADOR = ["izq", "der", "centro", "esquina"] as const;
export const MARCOS_PRESENTADOR = ["circulo", "tarjeta", "sin-marco"] as const;
export const GUION_MAX_ESCENAS = 24;
export const GUION_MAX_SEGUNDOS = 120;
export const IMAGEN_EXT = [".png", ".jpg", ".jpeg", ".webp"] as const;
export const IMAGEN_MAX_BYTES = 12 * 1024 * 1024;   // un PNG de 720x1280 o una captura de pantalla pasan de 5 MB con facilidad
export const AUDIO_EXT_GUION = [".wav", ".mp3", ".m4a", ".ogg", ".oga", ".opus", ".aac", ".flac"] as const;
export const EFECTOS_MAX = 40;
/** Política del Director: lo mecánico se corrige solo. Con acotar = true, un número fuera de rango se acota al rango válido (con aviso) en vez de rechazar el guion. */
export const AJUSTE = { acotar: false };
/** cinetico = palabra a palabra con la voz y la palabra clave GRANDE tipo sticker (contorno grueso, entra con golpe). tarjetas = cada palabra en su tarjetita de papel girada (estilo «limpio»), la clave en tarjeta de acento. */
export const SUBTITULO_ESTILOS = ["caja", "contorno", "sombra", "cinetico", "tarjetas"] as const;
/** Estilos visuales GLOBALES que el animador sabe hacer con el kit PK (el Director de arte los elige con el estilo del guion del mismo nombre; la producción, con «arte.visual»). */
export const ESTILOS_VISUALES = ["limpio"] as const;
export type EstiloVisual = (typeof ESTILOS_VISUALES)[number];
/** Tarjetas: hasta 3 por renglón y 2 renglones por frase. */
export const TARJETAS_MAX_PALABRAS = 6;
export const GOLPES_MAX = 24;
/** Un golpe de una escena: de cuadro a cuadro (los tiempos están en segundos desde que empieza la escena, ya ajustados a la grilla de cuadros). */
export interface Golpe { de: number; a: number; que: string; cuadroDe: number; cuadroA: number; dur: number }
export type Aspecto = (typeof ASPECTOS)[number];
export type Red = (typeof REDES)[number];
export type Uso = "anuncio" | "noticia" | "dato" | "explicativo" | "codigo" | "producto" | "narrativo" | "marca";

export interface Transicion { tipo: (typeof TRANSICIONES)[number]; dur?: number; dir?: string }
export interface Escena {
  formato: string; datos: Record<string, unknown>; dur?: number | "auto"; estilo?: string; transicion?: Transicion;
  /** Texto a narrar: con voz se sintetiza antes del render y la escena dura lo que dure; también sirve de subtítulo. */
  voz?: string;
  /** Cámara de la escena (cualquier formato): acercar, alejar, izquierda, derecha, arriba, abajo, orbita, sacudida o, con capas, paralaje, foco, empuje-dato, dolly-zoom, paneo-inercia, seguimiento, temblor-mano. */
  camara?: string;
  /** Encuadre inicial de la escena: general (sin recorte), medio o detalle (recorte hacia el elemento destacado). */
  encuadre?: string;
  /** Golpes por cuadro: [{de, a, que}] en segundos (o en cuadros: «22f» o "en":"cuadros"). El motor los respeta al cuadro; con «impacto», «flash» o «pulso» en «que» la cámara da un golpe. */
  golpes?: Golpe[];
  /** Atmósfera de esta escena (pisa a la del guion): hora, clima, luna, luz. */
  atmosfera?: Atmosfera;
  /** Sub-planos: una escena de más de 3 s se parte sola en planos de ~2–3 s (general → detalle → ángulo → revelado). false = una sola toma. */
  planos?: boolean;
  /** Mundo de la escena (metáfora visual): hud-juego, pelea, noir, wireframe o ascii-glitch (ver DOC_MUNDOS). */
  mundo?: Mundo;
}
/** Música de fondo: sintetizada (`genero`) o un archivo del usuario (`archivo`, p. ej. un mp3 hecho con ElevenLabs). Con archivo, `genero` sobra. */
export interface Musica { genero?: (typeof GENEROS_MUSICA)[number]; archivo?: string; energia?: "baja" | "media" | "alta"; bpm?: number; tono?: number; semilla?: number | string; ganancia?: number; /** Plan de la música por sección (bpm y energía), ver sonido.ts. Opcional. */ secciones?: SeccionMusica[] }
/** Un efecto de sonido que viene de un archivo (p. ej. creado con ElevenLabs) y suena en el segundo global `at`. */
export interface EfectoArchivo { archivo: string; at: number; ganancia?: number }
export interface Guion {
  version?: 1; titulo?: string; aspecto?: Aspecto; estilo: string; red?: Red; fps?: number; escenas: Escena[];
  zonas?: { top?: number; bottom?: number; left?: number; right?: number };
  subtitulos?: { modo: "palabra" | "frase" | "off"; posicion?: "seguro-inferior" | "centro"; estilo?: (typeof SUBTITULO_ESTILOS)[number]; palabras?: number; adelanto?: number };
  /** Atmósfera 2D de todo el video: hora del día, clima, luna, luz y bucle exacto (también en direccion.atmosfera). */
  atmosfera?: Atmosfera;
  audio?: { musica?: Musica | false; sfx?: "auto" | "off"; efectos?: EfectoArchivo[]; /** Plan de sonido por escena (lo planifica el Director; ver sonido.ts). Opcional: los guiones viejos no lo traen. */ sonido?: EfectoPlan[] };
  /** Las escenas narradas cortan sobre la locución medida, con un respiro entre frases. */
  montajePorVoz?: boolean;
  marca?: { firma?: string; logo?: string };
  /** Producción (tarjeta «produccion»): dirección de arte, reparto por id, franja del subtítulo y cortes que el host fija en la caja de cada escena animada (produccion/reparto.ts). */
  produccion?: ProduccionCaja;
  /** Dirección dinámica: paleta, tipografía, ritmo, luz, fondo y semilla (ver direccion.ts). Sobreescribe al estilo. */
  direccion?: Direccion;
  /** Presentador animado (por amplitud del audio, NO sincroniza labios) que aparece en todas las escenas narradas. */
  presentador?: Presentador;
  /** Historias con personajes: el elenco y los lugares; las escenas con formato «historia» lo usan. */
  historia?: Historia;
  /** Mascota que atraviesa todas las escenas (títere vector): camina de esquina en esquina, salta en la palabra clave y habla con la voz. */
  mascota?: Mascota;
}
export interface Mascota extends ApVector { tamano?: number }
export interface Presentador { imagen: string; posicion?: (typeof POSICIONES_PRESENTADOR)[number]; marco?: (typeof MARCOS_PRESENTADOR)[number]; tamano?: number }

// ---------------------------------------------------------------- catálogo (archivos de media/video)
export interface Campo {
  clave: string; tipo: "texto" | "numero" | "opciones" | "lista" | "objeto" | "imagen" | "booleano" | "json"; requerido?: boolean; maxCaracteres?: number; maxPalabras?: number;
  min?: number; max?: number; minItems?: number; maxItems?: number; opciones?: string[]; ayuda?: string; ejemplo?: unknown;
  /** Texto que conserva sus saltos de línea y su sangría (código). */
  crudo?: boolean;
  items?: { tipo: "texto" | "numero" | "numero-o-objeto" | "objeto"; maxCaracteres?: number; campos?: Campo[] }; campos?: Campo[];
}
export interface FormatoDef { id: string; nombre: string; descripcion: string; usos: Uso[]; redes: Red[]; durMin: number; durTipica: number | "auto"; campos: Campo[]; ejemplo: Record<string, unknown> }
export interface EstiloDef {
  id: string; nombre: string; descripcion: string; usos: Uso[]; redes: Red[]; formatoNativo: string; miniaturaT: number; costo: "bajo" | "medio" | "alto"; version: number;
  paleta: Record<string, string>; fuentes: Record<string, string>; pesos?: Record<string, number>; fondo?: Record<string, unknown>; textura?: Array<{ tipo: string; cantidad?: number }>;
  caja?: Record<string, unknown>; textoSombra?: Record<string, unknown>; movimiento?: Record<string, unknown>; transicion: { tipo: string; dur: number };
  audio: { genero: string; energia?: string; kit: string }; aspectos: Aspecto[]; formatos?: string[] | "*"; mayusculas?: boolean; datosMuestra: Record<string, unknown>;
  /** Estilo de subtítulo propio del estilo (p. ej. «limpio» → tarjetas): se usa cuando el guion pide subtítulos sin decir su estilo. */ subtitulos?: (typeof SUBTITULO_ESTILOS)[number];
}
export interface AnuncioDef {
  id: string; nombre: string; descripcion: string; usos: Uso[]; estilo: string; musica: string; campos: Campo[];
  variantes: Record<string, Array<{ formato: string; w: number; si?: string[]; datos: Record<string, unknown> }>>;
}
export interface FuenteDef { archivos: Array<{ file: string; weight: string }>; licencia: string; origen: string }
export interface Catalogo {
  dir: string; estilos: Record<string, EstiloDef>; formatos: Record<string, FormatoDef>; anuncios: Record<string, AnuncioDef>; variantes: number[];
  zonas: Record<string, unknown>; fuentes: Record<string, FuenteDef>; licencias: Record<string, string>;
}

export function mediaDir(explicit?: string): string {
  const cands = [explicit, path.join(__dirname, "..", "media", "video"), path.join(__dirname, "..", "..", "media", "video"), path.join(process.cwd(), "media", "video")].filter((x): x is string => !!x);
  const hit = cands.find(d => fs.existsSync(path.join(d, "formatos.json")));
  if (!hit) throw new Error("No encuentro los archivos del motor de video (media/video). Reinstala la extensión.");
  return hit;
}
const cache = new Map<string, Catalogo>();
export function catalogo(dir?: string): Catalogo {
  const d = mediaDir(dir), hit = cache.get(d);
  if (hit) return hit;
  const rd = (f: string) => JSON.parse(fs.readFileSync(path.join(d, f), "utf8"));
  const estilos: Record<string, EstiloDef> = {};
  for (const f of fs.readdirSync(path.join(d, "estilos")).filter(x => x.endsWith(".json")).sort()) { const e = rd(path.join("estilos", f)) as EstiloDef; estilos[e.id] = e; }
  const formatos: Record<string, FormatoDef> = {}; for (const f of rd("formatos.json").formatos as FormatoDef[]) formatos[f.id] = f;
  const an = rd("anuncios.json"), anuncios: Record<string, AnuncioDef> = {}; for (const a of an.anuncios as AnuncioDef[]) anuncios[a.id] = a;
  const fu = JSON.parse(fs.readFileSync(path.join(d, "..", "fonts", "fuentes.json"), "utf8"));
  const cat: Catalogo = { dir: d, estilos, formatos, anuncios, variantes: an.variantes, zonas: rd("zonas.json"), fuentes: fu.familias, licencias: fu.licencias };
  cache.set(d, cat);
  return cat;
}

// ---------------------------------------------------------------- lectura tolerante
/** Acepta un objeto o un texto con JSON (aunque venga envuelto en ``` o con prosa alrededor). */
export function parseGuion(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const s = v.trim(), a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("El guion no es un JSON: debe ser un objeto con «estilo» y «escenas».");
  try { return JSON.parse(s.slice(a, b + 1)); } catch { throw new Error("El guion no es JSON válido."); }
}

// ---------------------------------------------------------------- validación y autocorrección
export interface Validacion { ok: boolean; errores: string[]; avisos: string[]; guion?: Guion }
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const plain = (s: string) => s.replace(/\*/g, "");
function cut(s: string, max: number): string {
  if (plain(s).length <= max) return s;
  let out = ""; for (const w of s.split(/(\s+)/)) { if (plain(out + w).trimEnd().length > max) break; out += w; }
  out = out.trim() || s.slice(0, max);
  return ((out.match(/\*/g) || []).length % 2 ? out.replace(/\*[^*]*$/, m => m.slice(1)) : out).replace(/[\s,;:]+$/, "") + "…";
}
function checkCampo(c: Campo, v: unknown, ruta: string, er: string[], av: string[]): unknown {
  const empty = v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length && !!c.requerido);
  if (empty) { if (c.requerido) er.push(`${ruta}: falta «${c.clave}»${c.ayuda ? ` (${c.ayuda})` : ""}.`); return undefined; }
  switch (c.tipo) {
    case "texto": {
      if (typeof v !== "string" && typeof v !== "number") { er.push(`${ruta}: «${c.clave}» debe ser texto.`); return undefined; }
      let s = c.crudo ? String(v).replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/^\n+|\n+$/g, "") : String(v).replace(/\s+/g, " ").trim();
      if (c.maxPalabras && plain(s).split(" ").length > c.maxPalabras) { s = plain(s).split(" ").slice(0, c.maxPalabras).join(" ") + "…"; av.push(`${ruta}: «${c.clave}» tenía más de ${c.maxPalabras} palabras y se recortó.`); }
      if (c.maxCaracteres && plain(s).length > c.maxCaracteres) { s = cut(s, c.maxCaracteres); av.push(`${ruta}: «${c.clave}» pasaba de ${c.maxCaracteres} caracteres y se recortó.`); }
      return s;
    }
    case "numero": {
      if (c.clave === "barrido" && v === true && ruta.includes("«comparador»")) {
        av.push(`${ruta}: «barrido» true activa el barrido con su duración automática; se omitió el booleano.`);
        return undefined;
      }
      const n = typeof v === "number" ? v : Number(String(v).replace(/[$\s]/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", "."));
      if (!Number.isFinite(n)) { er.push(`${ruta}: «${c.clave}» debe ser un número (llegó ${JSON.stringify(v)}).`); return undefined; }
      if (c.min !== undefined && n < c.min) { if (AJUSTE.acotar) { av.push(`${ruta}: «${c.clave}» era ${n}, menos que el mínimo (${c.min}); se acotó.`); return c.min; } er.push(`${ruta}: «${c.clave}» no puede ser menor que ${c.min}.`); return undefined; }
      if (c.max !== undefined && n > c.max) { if (AJUSTE.acotar) { av.push(`${ruta}: «${c.clave}» era ${n}, más que el máximo (${c.max}); se acotó.`); return c.max; } er.push(`${ruta}: «${c.clave}» no puede ser mayor que ${c.max}.`); return undefined; }
      return n;
    }
    case "booleano": return v === true || v === "true" || v === "si" || v === "sí";
    case "json": { if (!isObj(v)) { er.push(`${ruta}: «${c.clave}» debe ser un objeto.`); return undefined; } return JSON.parse(JSON.stringify(v)); }
    case "opciones": {
      const sv = String(v), ops = c.opciones ?? [], nz = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
      const hit = ops.includes(sv) ? sv : ops.find(o => nz(o) === nz(sv));       // mayúsculas y acentos no importan
      if (!hit) { er.push(`${ruta}: «${c.clave}» debe ser uno de: ${ops.join(", ")} (llegó «${sv}»).`); return undefined; }
      if (hit !== sv) av.push(`${ruta}: «${c.clave}» «${sv}» se leyó como «${hit}».`);
      return hit;
    }
    case "imagen": {
      if (typeof v !== "string" || !IMAGEN_EXT.includes(path.extname(v).toLowerCase() as never)) { er.push(`${ruta}: «${c.clave}» debe ser la ruta de una imagen tuya (${IMAGEN_EXT.join(", ")}).`); return undefined; }
      return v;
    }
    case "objeto": {
      if (!isObj(v)) { er.push(`${ruta}: «${c.clave}» debe ser un objeto.`); return undefined; }
      return checkCampos(c.campos ?? [], v, `${ruta}.${c.clave}`, er, av);
    }
    case "lista": {
      let arr: unknown[] = Array.isArray(v) ? v : [];
      if (!Array.isArray(v)) { if (typeof v === "string" && v.includes("\n")) arr = v.split(/\r?\n/).map(x => x.trim()).filter(Boolean); else { er.push(`${ruta}: «${c.clave}» debe ser una lista.`); return undefined; } }
      if (c.minItems && arr.length < c.minItems) { er.push(`${ruta}: «${c.clave}» necesita al menos ${c.minItems} elemento(s).`); return undefined; }
      if (c.maxItems && arr.length > c.maxItems) { arr = arr.slice(0, c.maxItems); av.push(`${ruta}: «${c.clave}» pasaba de ${c.maxItems} elementos y se recortó.`); }
      const it = c.items ?? { tipo: "texto" as const };
      return arr.map((x, i) => {
        const r = `${ruta}.${c.clave}[${i + 1}]`;
        if (it.tipo === "texto") return checkCampo({ clave: c.clave, tipo: "texto", maxCaracteres: it.maxCaracteres, requerido: true }, x, r, er, av);
        if (it.tipo === "numero") return checkCampo({ clave: c.clave, tipo: "numero", requerido: true }, x, r, er, av);
        if (it.tipo === "objeto") return isObj(x) ? checkCampos(it.campos ?? [], x, r, er, av) : (er.push(`${r}: debe ser un objeto.`), undefined);
        if (typeof x === "number") return x;
        if (isObj(x)) return { etiqueta: x.etiqueta === undefined ? undefined : String(x.etiqueta).slice(0, 14), valor: Number(x.valor) || 0 };
        const n = Number(x); if (!Number.isFinite(n)) { er.push(`${r}: debe ser un número o {etiqueta, valor}.`); return undefined; } return n;
      });
    }
  }
}
function checkCampos(campos: Campo[], datos: Record<string, unknown>, ruta: string, er: string[], av: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const c of campos) { const r = checkCampo(c, datos[c.clave], ruta, er, av); if (r !== undefined) out[c.clave] = r; }
  for (const k of Object.keys(datos)) if (!campos.some(c => c.clave === k)) av.push(`${ruta}: el campo «${k}» no existe en este formato y se ignoró.`);
  return out;
}
/**
 * Revisión cruzada de los gráficos (lo que un esquema por campo no ve): las etiquetas y los valores deben ser del mismo largo, las barras no
 * llevan valores negativos y en la carrera cada serie trae un valor por periodo. Mensajes en español que dicen qué arreglar.
 */
export function revisarDatosGrafico(formato: string, d: Record<string, unknown>, ruta: string, er: string[]): void {
  const arr = (k: string): unknown[] => (Array.isArray(d[k]) ? (d[k] as unknown[]) : []);
  if (formato === "grafico-barras" || formato === "grafico-linea") {
    const et = arr("etiquetas"), va = arr("valores");
    if (et.length && va.length && et.length !== va.length) er.push(`${ruta}: «etiquetas» tiene ${et.length} elemento(s) y «valores» tiene ${va.length}: deben ser el mismo número, una etiqueta por valor.`);
    if (formato === "grafico-barras" && va.some(v => typeof v === "number" && v < 0)) er.push(`${ruta}: las barras no admiten valores negativos (usa el gráfico de línea si los necesitas).`);
    if (formato === "grafico-barras" && va.length && va.every(v => v === 0)) er.push(`${ruta}: todos los «valores» son 0: no habría nada que dibujar.`);
  }
  if (formato === "carrera-barras") {
    const pe = arr("periodos"), se = arr("series");
    se.forEach((s, i) => {
      const o = s as { nombre?: unknown; valores?: unknown[] }, n = Array.isArray(o.valores) ? o.valores.length : 0;
      if (n && pe.length && n !== pe.length) er.push(`${ruta}: la serie ${i + 1} («${String(o.nombre ?? "")}») trae ${n} valor(es) pero hay ${pe.length} periodo(s): cada serie necesita un valor por periodo.`);
      if (Array.isArray(o.valores) && o.valores.some(v => typeof v === "number" && v < 0)) er.push(`${ruta}: la serie ${i + 1} («${String(o.nombre ?? "")}») tiene valores negativos; la carrera solo admite 0 o más.`);
    });
    const nombres = se.map(s => String((s as { nombre?: unknown }).nombre ?? "").toLowerCase());
    if (new Set(nombres).size !== nombres.length) er.push(`${ruta}: hay dos series con el mismo nombre; cada barra necesita un nombre distinto.`);
  }
}
/** Duración sugerida de una escena cuando dice "auto" (o falta). */
export function duracionAuto(f: FormatoDef, datos: Record<string, unknown>): number {
  if (f.id === "lamina") return Math.round((1.4 + ((datos.zonas as unknown[])?.length ?? 2) * 2.6) * 10) / 10;
  if (f.id === "tira-film") return Math.round((0.6 + ((datos.cuadros as unknown[])?.length ?? 3) * (Number(datos.cada) || 1.4)) * 10) / 10;
  if (f.id === "terminal") return Math.max(f.durMin, Math.round((1.4 + (datos.lineas as Array<{ texto?: string }> | undefined ?? []).reduce((a, l) => a + String(l.texto ?? "").length, 0) / 28) * 10) / 10);
  if (f.id === "tarjeta-codigo") return Math.max(f.durMin, Math.round((1.8 + String(datos.codigo ?? "").split("\n").length * 0.55) * 10) / 10);
  if (f.durTipica !== "auto") return f.durTipica;
  if (f.id === "subtitulo") return Math.max(f.durMin, Math.round((0.6 + CAPT.palabras(String(datos.texto ?? "")).length * 0.4) * 10) / 10);
  if (f.id === "carrusel") return Math.round((0.8 + ((datos.puntos as unknown[])?.length ?? 1) * 2.4) * 10) / 10;
  if (f.id === "lista") return Math.round((1.6 + ((datos.items as unknown[])?.length ?? 1) * 1) * 10) / 10;
  return f.durMin;
}
const num = (v: unknown) => (typeof v === "number" ? v : Number(v));

/** Revisa un guion. Devuelve errores (el guion no sirve), avisos (se corrigió algo) y el guion ya corregido. Nunca lanza. */
export function validarGuion(input: unknown, cat: Catalogo = catalogo(), opts: { acotar?: boolean } = {}): Validacion {
  const antes = AJUSTE.acotar; AJUSTE.acotar = !!opts.acotar;
  try { return validarGuionInt(input, cat); } finally { AJUSTE.acotar = antes; }
}
function validarGuionInt(input: unknown, cat: Catalogo): Validacion {
  const er: string[] = [], av: string[] = [];
  let g: unknown = input;
  try { g = parseGuion(input); } catch (e) { return { ok: false, errores: [(e as Error).message], avisos: [] }; }
  if (!isObj(g)) return { ok: false, errores: ["El guion debe ser un objeto JSON con «estilo» y «escenas»."], avisos: [] };
  if (g.version !== undefined && g.version !== 1) er.push(`Versión de guion no soportada: ${String(g.version)} (usa 1).`);
  const aspecto = (g.aspecto ?? "9:16") as string; if (!ASPECTOS.includes(aspecto as Aspecto)) er.push(`El aspecto debe ser uno de: ${ASPECTOS.join(", ")} (llegó «${aspecto}»).`);
  const red = (g.red ?? "generico") as string; if (!REDES.includes(red as Red)) er.push(`La red debe ser una de: ${REDES.join(", ")} (llegó «${red}»).`);
  const ids = Object.keys(cat.estilos).join(", ");
  if (g.estilo === undefined || g.estilo === "") er.push(`Falta el estilo del guion. Los que hay: ${ids}.`);
  else if (!cat.estilos[String(g.estilo)]) er.push(`Estilo desconocido «${String(g.estilo)}». Los que hay: ${ids}.`);
  const estilo = cat.estilos[String(g.estilo)];
  if (estilo && ASPECTOS.includes(aspecto as Aspecto) && !estilo.aspectos.includes(aspecto as Aspecto)) er.push(`El estilo «${estilo.id}» no admite el aspecto ${aspecto} (admite ${estilo.aspectos.join(", ")}).`);
  if (g.fps !== undefined && !(Number(g.fps) >= 24 && Number(g.fps) <= 60)) er.push("Los cuadros por segundo del guion deben estar entre 24 y 60.");
  const out: Guion = { version: 1, aspecto: aspecto as Aspecto, red: red as Red, estilo: String(g.estilo ?? ""), escenas: [] };
  if (g.montajePorVoz === true) out.montajePorVoz = true;
  if (g.titulo !== undefined) out.titulo = recortarEnPalabra(String(g.titulo), 80);       // nunca a mitad de palabra
  if (g.fps !== undefined) out.fps = Number(g.fps);
  if (g.zonas !== undefined) {
    if (!isObj(g.zonas)) er.push("«zonas» debe ser un objeto {top, bottom, left, right} en píxeles."); else {
      const z: Record<string, number> = {};
      for (const k of ["top", "bottom", "left", "right"]) if (g.zonas[k] !== undefined) { const n = num(g.zonas[k]); if (!(n >= 0 && n <= 600)) er.push(`zonas.${k} debe estar entre 0 y 600 px.`); else z[k] = n; }
      out.zonas = z;
    }
  }
  if (g.subtitulos !== undefined) {
    const s = g.subtitulos; if (!isObj(s) || !["palabra", "frase", "off"].includes(String(s.modo))) er.push("«subtitulos.modo» debe ser palabra, frase u off.");
    else {
      if (s.posicion !== undefined && !["seguro-inferior", "centro"].includes(String(s.posicion))) er.push("«subtitulos.posicion» debe ser seguro-inferior o centro.");
      else if (s.estilo !== undefined && !(SUBTITULO_ESTILOS as readonly string[]).includes(String(s.estilo))) er.push(`«subtitulos.estilo» debe ser uno de: ${SUBTITULO_ESTILOS.join(", ")} (caja con la palabra clave resaltada, contorno, sombra dura, cinetico: palabra a palabra con la clave grande tipo sticker, o tarjetas: cada palabra en su tarjetita de papel con la clave en color).`);
      else if (s.palabras !== undefined && !(num(s.palabras) >= 2 && num(s.palabras) <= (s.estilo === "tarjetas" ? TARJETAS_MAX_PALABRAS : 4))) er.push(`«subtitulos.palabras» (palabras por vez) debe ser de 2 a ${s.estilo === "tarjetas" ? TARJETAS_MAX_PALABRAS : 4}.`);
      else if (s.adelanto !== undefined && !((num(s.adelanto) >= 0 && num(s.adelanto) <= 0.5) || (num(s.adelanto) >= 10 && num(s.adelanto) <= 500))) er.push("«subtitulos.adelanto» es cuánto antes que la voz aparece el subtítulo: 0,15 a 0,25 s (o 150 a 250 ms).");
      else out.subtitulos = { modo: s.modo as "off", ...(s.posicion ? { posicion: s.posicion as "centro" } : {}), ...(s.estilo ? { estilo: s.estilo as "caja" } : {}), ...(s.palabras !== undefined ? { palabras: Math.round(num(s.palabras)) } : {}), ...(s.adelanto !== undefined ? { adelanto: num(s.adelanto) >= 10 ? num(s.adelanto) / 1000 : num(s.adelanto) } : {}) };
    }
  }
  if (g.audio !== undefined) {
    if (!isObj(g.audio)) er.push("«audio» debe ser un objeto.");
    else {
      const a: NonNullable<Guion["audio"]> = {};
      if (g.audio.sfx !== undefined) { if (!["auto", "off"].includes(String(g.audio.sfx))) er.push("«audio.sfx» debe ser auto u off."); else a.sfx = g.audio.sfx as "auto"; }
      const m = g.audio.musica;
      if (m === false) a.musica = false;
      else if (m !== undefined && m !== null) {
        if (!isObj(m)) er.push("«audio.musica» debe ser un objeto {genero | archivo, energia?, bpm?, tono?, semilla?, ganancia?}.");
        else if (m.archivo !== undefined) {
          if (typeof m.archivo !== "string" || !(AUDIO_EXT_GUION as readonly string[]).includes(path.extname(m.archivo).toLowerCase())) er.push(`«audio.musica.archivo» debe ser la ruta de un audio tuyo (${AUDIO_EXT_GUION.join(", ")}).`);
          else if (m.ganancia !== undefined && !(num(m.ganancia) >= 0 && num(m.ganancia) <= 1)) er.push("«audio.musica.ganancia» debe estar entre 0 y 1.");
          else a.musica = { archivo: m.archivo, ...(m.ganancia !== undefined ? { ganancia: num(m.ganancia) } : {}) };
        } else {
          const gen = String(m.genero ?? "");
          if (!(GENEROS_MUSICA as readonly string[]).includes(gen)) er.push(`El género de música debe ser uno de: ${GENEROS_MUSICA.join(", ")} (llegó «${gen}»).`);
          else if (m.energia !== undefined && !["baja", "media", "alta"].includes(String(m.energia))) er.push("«audio.musica.energia» debe ser baja, media o alta.");
          else if (m.bpm !== undefined && !(num(m.bpm) >= 50 && num(m.bpm) <= 200)) er.push("«audio.musica.bpm» debe estar entre 50 y 200.");
          else if (m.tono !== undefined && !(num(m.tono) >= 0 && num(m.tono) <= 11)) er.push("«audio.musica.tono» debe estar entre 0 y 11.");
          else if (m.ganancia !== undefined && !(num(m.ganancia) >= 0 && num(m.ganancia) <= 1)) er.push("«audio.musica.ganancia» debe estar entre 0 y 1.");
          else a.musica = { genero: gen as "lofi", ...(m.energia ? { energia: m.energia as "baja" } : {}), ...(m.bpm !== undefined ? { bpm: num(m.bpm) } : {}), ...(m.tono !== undefined ? { tono: num(m.tono) } : {}), ...(m.semilla !== undefined ? { semilla: m.semilla as number } : {}), ...(m.ganancia !== undefined ? { ganancia: num(m.ganancia) } : {}) };
        }
      }
      if (isObj(m) && m.secciones !== undefined) {
        const rs = validarSecciones(m.secciones); er.push(...rs.errores);
        if (isObj(a.musica) && rs.lista.length) a.musica = { ...a.musica, secciones: rs.lista };
      }
      if (g.audio.sonido !== undefined) {
        const rs = validarSonido(g.audio.sonido, Array.isArray(g.escenas) ? g.escenas.length : 0); er.push(...rs.errores);
        if (rs.lista.length) a.sonido = rs.lista;
      }
      const ef = g.audio.efectos;
      if (ef !== undefined) {
        if (!Array.isArray(ef)) er.push("«audio.efectos» debe ser una lista de {archivo, at, ganancia?}.");
        else {
          const lista: EfectoArchivo[] = [];
          ef.slice(0, EFECTOS_MAX).forEach((x, i) => {
            const r = `audio.efectos[${i + 1}]`;
            if (!isObj(x)) er.push(`${r}: debe ser un objeto {archivo, at, ganancia?}.`);
            else if (typeof x.archivo !== "string" || !(AUDIO_EXT_GUION as readonly string[]).includes(path.extname(x.archivo).toLowerCase())) er.push(`${r}: «archivo» debe ser la ruta de un audio tuyo (${AUDIO_EXT_GUION.join(", ")}).`);
            else if (!(num(x.at) >= 0)) er.push(`${r}: «at» es el segundo del video en que suena (0 o más).`);
            else if (x.ganancia !== undefined && !(num(x.ganancia) >= 0 && num(x.ganancia) <= 4)) er.push(`${r}: «ganancia» debe estar entre 0 y 4.`);
            else lista.push({ archivo: x.archivo, at: num(x.at), ...(x.ganancia !== undefined ? { ganancia: num(x.ganancia) } : {}) });
          });
          if (ef.length > EFECTOS_MAX) av.push(`«audio.efectos» pasaba de ${EFECTOS_MAX} y se recortó.`);
          if (lista.length) a.efectos = lista;
        }
      }
      out.audio = a;
    }
  }
  if (g.marca !== undefined) {
    if (!isObj(g.marca)) er.push("«marca» debe ser un objeto {firma?, logo?}.");
    else {
      const m: NonNullable<Guion["marca"]> = {};
      if (g.marca.firma !== undefined) m.firma = cut(String(g.marca.firma), 40);
      if (g.marca.logo !== undefined) { if (!IMAGEN_EXT.includes(path.extname(String(g.marca.logo)).toLowerCase() as never)) er.push(`«marca.logo» debe ser la ruta de una imagen tuya (${IMAGEN_EXT.join(", ")}).`); else m.logo = String(g.marca.logo); }
      out.marca = m;
    }
  }
  if (g.historia !== undefined) { const hh = validarHistoria(g.historia, er, av); if (hh) out.historia = hh; }
  if (!Array.isArray(g.escenas) || !g.escenas.length) er.push("El guion necesita al menos una escena en «escenas».");
  else {
    let esc = g.escenas as unknown[];
    if (esc.length > GUION_MAX_ESCENAS) { er.push(`El guion tiene ${esc.length} escenas y el máximo es ${GUION_MAX_ESCENAS}.`); esc = esc.slice(0, GUION_MAX_ESCENAS); }
    let total = 0;
    esc.forEach((raw, i) => {
      const r = `Escena ${i + 1}`;
      if (!isObj(raw)) { er.push(`${r}: debe ser un objeto {formato, datos, dur?}.`); return; }
      const f = cat.formatos[String(raw.formato)];
      if (!f) { er.push(`${r}: formato desconocido «${String(raw.formato)}». Los que hay: ${Object.keys(cat.formatos).join(", ")}.`); return; }
      const s: Escena = { formato: f.id, datos: {} };
      if (raw.estilo !== undefined) {
        const e2 = cat.estilos[String(raw.estilo)];
        if (!e2) er.push(`${r}: estilo desconocido «${String(raw.estilo)}».`);
        else if (Array.isArray(e2.formatos) && !e2.formatos.includes(f.id)) er.push(`${r}: el estilo «${e2.id}» no soporta el formato «${f.id}».`);
        else s.estilo = e2.id;
      }
      if (estilo && Array.isArray(estilo.formatos) && !estilo.formatos.includes(f.id) && !s.estilo) er.push(`${r}: el estilo «${estilo.id}» no soporta el formato «${f.id}».`);
      if (f.id === "historia") {
        const dh = validarDatosHistoria(raw.datos, out.historia, r, er, av); s.datos = (dh ?? {}) as unknown as Record<string, unknown>;
        if (raw.voz !== undefined && raw.voz !== "") av.push(`${r}: en una historia la voz va en cada acción («dice»); el campo «voz» de la escena se ignoró.`);
      } else if (!isObj(raw.datos)) er.push(`${r} («${f.id}»): faltan los «datos».`);
      else { s.datos = checkCampos(f.campos, raw.datos, `${r} («${f.id}»)`, er, av); revisarDatosGrafico(f.id, s.datos, `${r} («${f.id}»)`, er); revisarCompuestos(f.id, s.datos, `${r} («${f.id}»)`, er, av, cat); if (f.id === "capa3d") revisarCapa3d(s.datos, `${r} («capa3d»)`, er, av); if (f.id === "simulacion") revisarSimulacion(s.datos, `${r} («simulacion»)`, er, av); }
      if (raw.voz !== undefined && raw.voz !== "" && f.id !== "historia") {
        s.voz = String(raw.voz).replace(/\s+/g, " ").trim();
        if (s.voz.length > 600) er.push(`${r}: la voz supera 600 caracteres. Reescribe o divide la idea entre escenas con frases completas; la narración no se recorta.`);
      }
      if (raw.dur !== undefined && raw.dur !== "auto") {
        let d = num(raw.dur);
        if (!(d > 0)) er.push(`${r}: «dur» debe ser un número de segundos o "auto".`);
        else { if (d < f.durMin) { av.push(`${r}: «dur» ${d} s era menos que lo mínimo del formato «${f.id}» (${f.durMin} s) y se subió.`); d = f.durMin; } s.dur = d; }
      } else s.dur = "auto";
      if (raw.transicion !== undefined) {
        const t = raw.transicion;
        if (!isObj(t) || !tipoTransicion(t.tipo)) er.push(`${r}: la transición debe ser {tipo} con tipo uno de: ${TRANSICIONES_DIRECCION.join(", ")}.`);
        else if (t.dur !== undefined && !(num(t.dur) >= 0.1 && num(t.dur) <= 1)) er.push(`${r}: la duración de la transición debe estar entre 0,1 y 1 s.`);
        else s.transicion = { tipo: tipoTransicion(t.tipo) as "corte", ...(t.dur !== undefined ? { dur: num(t.dur) } : {}), ...(t.dir ? { dir: String(t.dir) } : {}) };
      }
      if (raw.camara !== undefined) {
        const cm = String(raw.camara), es3d = f.id === "capa3d";
        if ((CAMARAS as readonly string[]).includes(cm)) { if (cm !== "ninguna" || es3d) s.camara = cm; }
        else if (CAMARAS_3D.includes(cm)) {
          // una cámara que solo existe en 3D: en una escena capa3d es la cámara real; en una 2D se usa su equivalente más cercano (y se avisa)
          const eq = es3d ? cm : cam3d.a2D(cm);
          if (eq && eq !== "ninguna") s.camara = eq; if (!es3d) av.push(`${r}: «${cm}» es una cámara 3D (solo existe en el formato «capa3d»); en esta escena 2D se usó su equivalente «${eq ?? "ninguna"}».`);
        } else er.push(`${r}: la cámara debe ser una de: ${CAMARAS.join(", ")} (y, en el formato capa3d, también: ${CAMARAS_3D.filter(c => !(CAMARAS as readonly string[]).includes(c)).join(", ")}; llegó «${cm}»).`);
      }
      if (raw.encuadre !== undefined) { if (!(ENCUADRES as readonly string[]).includes(String(raw.encuadre))) er.push(`${r}: el encuadre debe ser uno de: ${ENCUADRES.join(", ")} (llegó «${String(raw.encuadre)}»).`); else s.encuadre = String(raw.encuadre); }
      if (raw.golpes !== undefined) { const gl = normalizarGolpes(raw.golpes, Number(g.fps) || 30, r, er); if (gl.length) s.golpes = gl; }
      if (raw.atmosfera !== undefined) { const at = validarAtmosfera(raw.atmosfera, r, er); if (at) s.atmosfera = at; }
      if (raw.planos !== undefined) { if (raw.planos === false || raw.planos === "no" || raw.planos === "false") s.planos = false; else if (!(raw.planos === true || raw.planos === "auto" || raw.planos === "si" || raw.planos === "true")) er.push(`${r}: «planos» es true o "auto" (sub-planos automáticos cada ~2–3 s) o false (una sola toma).`); }
      if (raw.mundo !== undefined) { const mu = validarMundo(raw.mundo, r, er, av); if (mu) { if (["capa3d", "simulacion", "historia"].includes(f.id)) av.push(`${r}: el formato «${f.id}» dibuja su propio cuadro: el mundo «${mu.tipo}» se ignoró.`); else s.mundo = mu; } }
      let durEsc: number;
      if (f.id === "historia" && out.historia) { const hcv = compilarEscenaHistoria(s.datos as unknown as DatosEscena, out.historia, { aspecto }); for (const nota of hcv.notas) av.push(`${r}: ${nota}`); durEsc = Math.max(typeof s.dur === "number" ? s.dur : 0, hcv.dur); }
      else durEsc = typeof s.dur === "number" ? s.dur : duracionAuto(f, s.datos);
      if (s.golpes?.length) durEsc = Math.max(durEsc, s.golpes[s.golpes.length - 1].a);
      total += durEsc;
      out.escenas.push(s);
    });
    // la simulación que pide el Director de arte (idea, sin código) va a lo más UNA por video; las que ya traen código (el animador del Director, una por escena con acción) hasta MAX_ESCENAS_ANIMADAS
    const sims = out.escenas.filter(e => e.formato === "simulacion"), sinCodigo = sims.filter(e => !(typeof e.datos?.codigo === "string" && String(e.datos.codigo).trim()));
    if (sinCodigo.length > 1) er.push("Hay más de una escena «simulacion» sin código: el Director de arte pide a lo más UNA por video (es el gancho); las demás escenas con acción las anima el animador (con su código), o cambia las otras por otro formato.");
    if (sims.length > MAX_ESCENAS_ANIMADAS) er.push(`Hay ${sims.length} escenas «simulacion» y el máximo es ${MAX_ESCENAS_ANIMADAS} por video.`);
    if (out.escenas.filter(e => e.formato === "historia").length > HISTORIA_MAX_ESCENAS) er.push(`La historia tiene más de ${HISTORIA_MAX_ESCENAS} escenas de formato «historia»: junta algunas o parte la historia en dos videos.`);
    if (total > GUION_MAX_SEGUNDOS + 1e-6) er.push(`El guion dura ${Math.round(total * 10) / 10} s y el máximo es ${GUION_MAX_SEGUNDOS} s.`);
  }
  if (g.presentador !== undefined) {
    if (!isObj(g.presentador)) er.push("«presentador» debe ser un objeto {imagen, posicion?, marco?, tamano?}.");
    else {
      const p = g.presentador, pr: Presentador = { imagen: "" };
      if (typeof p.imagen !== "string" || !IMAGEN_EXT.includes(path.extname(p.imagen).toLowerCase() as never)) er.push(`presentador.imagen debe ser la ruta de una imagen tuya (${IMAGEN_EXT.join(", ")}).`); else pr.imagen = p.imagen;
      if (p.posicion !== undefined) { if (!(POSICIONES_PRESENTADOR as readonly string[]).includes(String(p.posicion))) er.push(`presentador.posicion debe ser una de: ${POSICIONES_PRESENTADOR.join(", ")}.`); else pr.posicion = p.posicion as "izq"; }
      if (p.marco !== undefined) { if (!(MARCOS_PRESENTADOR as readonly string[]).includes(String(p.marco))) er.push(`presentador.marco debe ser uno de: ${MARCOS_PRESENTADOR.join(", ")}.`); else pr.marco = p.marco as "circulo"; }
      if (p.tamano !== undefined) { const n = num(p.tamano); if (!(n >= 0.12 && n <= 0.6)) er.push("presentador.tamano debe estar entre 0,12 y 0,6 (fracción del ancho)."); else pr.tamano = n; }
      if (pr.imagen) out.presentador = pr;
    }
  }
  if (g.mascota !== undefined && g.mascota !== null && g.mascota !== false) {
    if (!isObj(g.mascota)) er.push("«mascota» debe ser un objeto {cuerpo?, color?, piel?, pelo?, accesorio?, colorAccesorio?, tamano?} (un títere vector que atraviesa todas las escenas).");
    else {
      const m: Mascota = validarApVector(g.mascota, "mascota", er);
      if (g.mascota.tamano !== undefined) { const n = num(g.mascota.tamano); if (!(n >= 0.08 && n <= 0.2)) er.push("mascota.tamano debe estar entre 0,08 y 0,2 (fracción del alto del video)."); else m.tamano = n; }
      if (g.historia !== undefined) av.push("mascota: el guion ya tiene una historia con personajes; la mascota se ignoró (no se mezclan elencos).");
      else out.mascota = m;
    }
  }
  if (g.atmosfera !== undefined) { const at = validarAtmosfera(g.atmosfera, "guion", er); if (at) out.atmosfera = at; }
  if (g.produccion !== undefined) {
    const pr = g.produccion as unknown as Record<string, unknown>;
    if (!isObj(pr) || typeof pr.fondo !== "string" || !isObj(pr.reparto)) er.push("«produccion» debe ser la dirección de producción {fondo, paleta, reparto, …} que arma la tarjeta «produccion».");
    else out.produccion = JSON.parse(JSON.stringify(pr)) as ProduccionCaja;
  }
  if (g.direccion !== undefined) {
    const dir = validarDireccion(g.direccion, tipografiasDisponibles(cat.fuentes), er, av, imagenesFondo(out, cat).length > 0);
    if (dir) out.direccion = dir;
  }
  return { ok: !er.length, errores: er, avisos: av, ...(er.length ? {} : { guion: out }) };
}

/**
 * Golpes por cuadro: [{de, a, que}]. Los tiempos van en segundos (por defecto) o en cuadros («22f», o "en":"cuadros"); salen ajustados a la grilla de
 * cuadros (lo que se declara en el cuadro 22 ocurre EN el cuadro 22). Deben ir en orden y sin pisarse.
 */
export function normalizarGolpes(raw: unknown, fps: number, ruta: string, er: string[]): Golpe[] {
  if (!Array.isArray(raw)) { er.push(`${ruta}: «golpes» debe ser una lista de {de, a, que}.`); return []; }
  const out: Golpe[] = [];
  raw.slice(0, GOLPES_MAX).forEach((x, i) => {
    const r = `${ruta}, golpes[${i + 1}]`;
    if (!isObj(x)) { er.push(`${r}: debe ser {de, a, que}.`); return; }
    const cv = (v: unknown): number => { const m = /^(-?\d*\.?\d+)\s*(f|s)?$/i.exec(String(v).trim().replace(",", ".")); if (!m) return NaN; const n = parseFloat(m[1]), u = (m[2] ?? (x.en === "cuadros" || x.en === "f" ? "f" : "s")).toLowerCase(); return u === "f" ? Math.round(n) : Math.round(n * fps); };
    const a = cv(x.de), b = cv(x.a);
    if (!(a >= 0) || !(b > a)) { er.push(`${r}: «de» y «a» son el cuadro o el segundo de inicio y de fin (en segundos por defecto; en cuadros con «22f» o "en":"cuadros"), y «a» debe ser mayor que «de».`); return; }
    if (out.length && a < out[out.length - 1].cuadroA) { er.push(`${r}: se pisa con el golpe anterior (los golpes van en orden y sin cruzarse).`); return; }
    out.push({ de: a / fps, a: b / fps, que: String(x.que ?? "").slice(0, 80), cuadroDe: a, cuadroA: b, dur: (b - a) / fps });
  });
  return out;
}
/** Movimientos de la cámara real de la capa 3D (media/video/pradera-camara3d.js). */
export const CAMARAS_3D: string[] = cam3d.LISTA.map(m => m.id);
export const ESTILOS_CAPA3D = ["anime", "papel", "neutro"] as const;
/**
 * Revisión cruzada de la escena 3D (lo que el esquema por campo no ve): cada plano trae lo que su tipo necesita, el movimiento de cámara existe,
 * los impact frames y las líneas de velocidad solo valen en anime y neutro, y la escena no queda vacía.
 */
export function revisarCapa3d(d: Record<string, unknown>, ruta: string, er: string[], av: string[]): void {
  const estilo = String(d.estilo ?? "neutro"), planos = (Array.isArray(d.planos) ? d.planos : []) as Array<Record<string, unknown>>;
  planos.forEach((p, i) => {
    const r = `${ruta}, plano ${i + 1}`;
    if (p.tipo === "imagen" && !p.imagen) er.push(`${r}: un plano de tipo imagen necesita «imagen» (la ruta de una imagen tuya).`);
    if (p.tipo === "texto" && !String(p.texto ?? "").trim()) er.push(`${r}: un plano de tipo texto necesita «texto».`);
    if (p.tipo === "forma" && !p.forma) er.push(`${r}: un plano de tipo forma necesita «forma» (rect, blob, colina, circulo o nube).`);
    if (p.tipo !== "texto" && p.alto === undefined && !p.cubrir) er.push(`${r}: falta «alto» (o «cubrir»: true para que llene el cuadro).`);
    if (p.tipo === "texto" && p.alto === undefined) er.push(`${r}: un texto necesita «alto» (de 1 a 4 se lee bien).`);
  });
  if (!planos.length && !d.modelo) er.push(`${ruta}: la escena está vacía: pon «planos» (fondo, medio, frente) o un «modelo».`);
  const cam = d.camara3d;
  if (cam !== undefined) {
    const mv = isObj(cam) ? String(cam.movimiento ?? "") : "";
    if (!isObj(cam) || !mv) er.push(`${ruta}: «camara3d» debe ser un objeto con «movimiento» (uno de: ${CAMARAS_3D.join(", ")}).`);
    else if (!CAMARAS_3D.includes(mv) && !cam3d.MAPA_2D[mv]) er.push(`${ruta}: el movimiento de cámara 3D «${mv}» no existe. Los que hay: ${CAMARAS_3D.join(", ")}.`);
  }
  if (d.impactos !== undefined && estilo === "papel") av.push(`${ruta}: los impact frames solo funcionan en los estilos anime y neutro; en «papel» se ignoraron.`);
  if (d.velocidad !== undefined) {
    if (estilo === "papel") av.push(`${ruta}: las líneas de velocidad solo funcionan en los estilos anime y neutro; en «papel» se ignoraron.`);
    else if (!isObj(d.velocidad)) er.push(`${ruta}: «velocidad» debe ser un objeto {modo, at, dur, intensidad}.`);
    else { const mo = d.velocidad.modo; if (mo !== undefined && mo !== "radial" && mo !== "lineal") er.push(`${ruta}: las líneas de velocidad solo son «radial» o «lineal» (llegó «${String(mo)}»).`); }
  }
  if (d.modelo !== undefined && estilo === "papel") av.push(`${ruta}: el modelo 3D se dibuja con su material de origen en «papel» (no se vuelve recorte); mejor en anime o neutro.`);
}
/**
 * Revisión de la escena «simulacion» (lo que el esquema no ve): el código pasa el pre-chequeo de tokens de la caja (fetch, eval, import, document.…) y a lo más
 * hay UNA sin código por video (lo cuenta validarGuion; con código, las del animador, hasta MAX_ESCENAS_ANIMADAS). Sin «codigo» la escena es válida: el código lo escribe el paso de simulación del Director y, si no llega, se dibuja
 * el respaldo (el rótulo o la idea en grande).
 */
export function revisarSimulacion(d: Record<string, unknown>, ruta: string, er: string[], av: string[]): void {
  if (typeof d.codigo === "string" && d.codigo.trim()) for (const m of simCaja.prechequeo(d.codigo)) er.push(`${ruta}: ${m}`);
  else if (d.codigo !== undefined) av.push(`${ruta}: «codigo» vacío: se dibuja el respaldo (el rótulo o la idea en grande).`);
}
/** ¿El guion trae una simulación 3D? (la página necesita three.js para su caja). */
export function usaSimulacion3d(g: Pick<Guion, "escenas">): boolean { return g.escenas.some(e => e.formato === "simulacion" && e.datos?.estilo === "3d" && typeof e.datos.codigo === "string"); }
/** Tope de escenas «simulacion» con código en un video (el animador del Director convierte una por escena con acción). */
export const MAX_ESCENAS_ANIMADAS = 8;
/** Contrato de la escena «simulacion» para el Director (docGuionVideo). */
export function docSimulacion(): string {
  return [
    "SIMULACIÓN (formato \"simulacion\", la recreación por código del MECANISMO de la noticia; es el gancho más fuerte que hay): solo si los datos traen una «Idea de recreación» y a lo más UNA pedida por el Director de arte, ideal en la escena 1 o 2 (además, el animador convierte en simulación cada escena con «accion» del storyboard, con su texto como capa encima). Muestra el mecanismo funcionando (algo que falla y aprende, partículas que se ordenan, una cola que se atasca, un sistema que se adapta), no un texto.",
    "datos: {\"idea\":\"qué se ve, en una frase con el momento atrapante\",\"rotulo\"?:\"≤60 caracteres que explican lo que pasa, *palabra* resaltada\",\"estilo\"?:\"2d|3d\"}. NO escribas «codigo»: lo escribe después un paso especializado, que lo prueba en una caja aislada; si no pasa, la escena cae a una imagen o a un bloque con el rótulo. Dura de 4 a 7 s; la cámara la pone la propia simulación.",
  ].join(String.fromCharCode(10));
}
/** Revisión cruzada de los formatos de composición: la lámina recorre zonas que existen; la pantalla dividida valida el contenido de cada franja con SU formato. */
export function revisarCompuestos(formato: string, d: Record<string, unknown>, ruta: string, er: string[], av: string[], cat: Catalogo): void {
  if (formato === "lamina") {
    const zonas = (Array.isArray(d.zonas) ? d.zonas : []) as Array<Record<string, unknown>>, ids = zonas.map((z, i) => String(z.id ?? i + 1));
    if (new Set(ids).size !== ids.length) er.push(`${ruta}: hay dos zonas con el mismo «id».`);
    if (Array.isArray(d.recorrido)) for (const k of d.recorrido as unknown[]) { const ok = /^\d+$/.test(String(k)) ? Number(k) >= 1 && Number(k) <= zonas.length : zonas.some(z => z.id === k); if (!ok) er.push(`${ruta}: el recorrido nombra la zona «${String(k)}» que no existe (usa el «id» de una zona o su número, de 1 a ${zonas.length}).`); }
  }
  if (formato === "tarjeta-codigo") {
    const ls = String(d.codigo ?? "").split("\n");
    if (ls.length > 12) er.push(`${ruta}: el código tiene ${ls.length} líneas y el máximo es 12.`);
    ls.forEach((l, i) => { if (l.length > 48) er.push(`${ruta}: la línea ${i + 1} del código tiene ${l.length} caracteres y el máximo es 48.`); });
  }
  if (formato === "paisaje" && Array.isArray(d.capas)) {
    const ok = ["profundidad", "luzCielo", "reflejos", "orilla", "ribera", "gotas"];
    for (const c of d.capas as unknown[]) if (!ok.includes(String(c))) er.push(`${ruta}: la capa de agua «${String(c)}» no existe. Las que hay: ${ok.join(", ")}.`);
  }
  if (formato === "dividida") {
    const fr = (Array.isArray(d.franjas) ? d.franjas : []) as Array<Record<string, unknown>>;
    if (Array.isArray(d.proporciones) && d.proporciones.length !== fr.length) er.push(`${ruta}: «proporciones» debe traer un número por franja (${fr.length}).`);
    fr.forEach((f, i) => {
      const r = `${ruta}, franja ${i + 1}`;
      if (!f.formato && !f.imagen && !f.texto && !f.personaje) { er.push(`${r}: cada franja necesita su contenido: «formato» con «datos», «imagen», «personaje» o «texto».`); return; }
      if (f.formato !== undefined) {
        const fm = cat.formatos[String(f.formato)];
        if (!fm) { er.push(`${r}: formato desconocido «${String(f.formato)}».`); return; }
        if (["dividida", "lamina", "historia", "carrera-barras"].includes(fm.id)) { er.push(`${r}: una franja no puede llevar el formato «${fm.id}».`); return; }
        if (!isObj(f.datos)) { er.push(`${r} («${fm.id}»): faltan los «datos».`); return; }
        f.datos = checkCampos(fm.campos, f.datos, `${r} («${fm.id}»)`, er, av);
      }
    });
  }
}

// ---------------------------------------------------------------- línea de tiempo
export interface EscenaCompilada {
  formato: string; datos: Record<string, unknown>; dur: number; ini: number; estilo?: string; voz?: string; camara?: string; encuadre?: string; golpes?: Golpe[]; atmosfera?: Atmosfera;
  /** Sub-planos de la escena (cortes de plano cada ~2–3 s, segundos desde `ini`): PD.subPlanos. */
  planos?: PlanoEscena[];
  mundo?: Mundo;
  /** Escena de historia: acciones, trayectorias, expresiones, cámara y diálogos con sus tiempos (segundos desde el inicio de la escena). */
  h?: HistoriaCompilada;
  trans: { tipo: string; dur: number; dir?: string } | null;
  frases?: Array<{ texto: string; at: number; dur: number; palabras: Array<{ palabra: string; at: number; dur: number }>; clave?: number }>;
  /** Con voz: cuándo empieza a sonar (segundo global) y cuánto dura. */
  vozAt?: number; vozSeg?: number;
  /** true = el texto en pantalla de la escena dice casi lo mismo que su voz: no se dibuja el subtítulo (el espectador no lee lo mismo dos veces). Los tiempos del .srt se conservan. */
  sinSub?: boolean;
}
export interface Compilado {
  version: 1; titulo?: string; aspecto: Aspecto; red: Red; estilo: string; fps?: number; zonas?: Guion["zonas"]; subtitulos: NonNullable<Guion["subtitulos"]>; marca?: Guion["marca"]; produccion?: Guion["produccion"];
  audio: { musica?: Musica; sfx: "auto" | "off"; efectos?: EfectoArchivo[] }; escenas: EscenaCompilada[]; total: number;
  direccion?: Direccion; presentador?: Presentador; historia?: Historia; atmosfera?: Atmosfera; mascota?: Mascota;
  /** Cada voz a narrar (en el orden de `lineasDeVoz`): el segundo del video en que empieza y lo que dura. */ voces?: Array<{ at: number; seg: number }>;
  /** Imágenes que son fondo (reciben la luz de la dirección) e imagen de la que sale la paleta. */ imagenesFondo?: string[];
}
/** Segundos que se tarda en decir un texto (estimación para subtítulos y duraciones cuando aún no hay voz real). */
export const vozEstimada = (texto: string): number => Math.round(CAPT.palabras(texto).length * 0.38 * 100) / 100;
export const VOZ_INICIO = 0.2;     // la voz empieza 0,2 s después de que la escena se ve completa
export const VOZ_COLA = 0.6;       // y la escena sigue 0,6 s tras la última palabra
export const ENTRADA_LOCUCION = 0.1;
/** Silencio tras cada línea de locución: con la entrada de la siguiente deja un RESPIRO de ~0,4 s (0,35-0,5 s) entre líneas (antes 0,2 s: atropellado). */
export const RESPIRO_LOCUCION = 0.3;
/** Cola de la última línea antes del cierre (la música sigue y se funde en la tarjeta de cierre). */
export const COLA_LOCUCION = 0.5;
/** Duración de una escena que sigue a su locución medida: entrada + voz + respiro (cola en la última), redondeada hacia arriba al cuadro (no corta la última muestra). */
export function duracionLocucion(voz: number, ultima: boolean, fps = 30): number {
  return Math.ceil((ENTRADA_LOCUCION + voz + (ultima ? COLA_LOCUCION : RESPIRO_LOCUCION)) * fps) / fps;
}
export function pautasLocucion(texto: string, segundos: number): string {
  const frases = CAPT.frases(texto, segundos, ENTRADA_LOCUCION, 7);
  return frases.map(f => `${f.at.toFixed(2)} s: «${f.texto}»`).join(" · ");
}

/** Lo que hay que narrar: el texto `voz` de cada escena que lo trae, en orden. */
export function lineasDeVoz(g: Guion): string[] { return vocesDeGuion(g).map(v => v.texto); }
/** Cada línea que hay que narrar, en orden, con el personaje que la dice y su voz (en una historia cada personaje tiene la suya). */
export function vocesDeGuion(g: Guion): Array<{ texto: string; quien: string | null; voz?: VozPersonaje }> {
  const out: Array<{ texto: string; quien: string | null; voz?: VozPersonaje }> = [];
  for (const e of g.escenas) {
    if (e.formato === "historia") { for (const l of lineasDeEscena(e.datos as unknown as DatosEscena)) out.push({ ...l, voz: l.quien ? g.historia?.personajes.find(p => p.id === l.quien)?.voz : g.historia?.narrador?.voz }); }
    else if (e.voz) out.push({ texto: sinRotuloDeHablante(e.voz), quien: null });       // «Narrador:» nunca se lee ni se subtitula
  }
  return out;
}

/**
 * Calcula la línea de tiempo de un guion YA validado: duraciones ("auto" y voz), transiciones, inicio de cada escena y subtítulos por frase.
 * `vozSeg`: duración real de cada voz (en el orden de `lineasDeVoz`); si falta, se estima.
 */
export function compilarGuion(g: Guion, o: { vozSeg?: number[]; cat?: Catalogo; maxPalabras?: number } = {}): Compilado {
  const cat = o.cat ?? catalogo(), est = cat.estilos[g.estilo], sub0 = g.subtitulos ?? { modo: "off" as const };
  const sub: NonNullable<Guion["subtitulos"]> = sub0.modo !== "off" && !sub0.estilo && est?.subtitulos ? { ...sub0, estilo: est.subtitulos } : sub0;
  const rit = PD.RITMOS[g.direccion?.ritmo ?? "medio"], dirTrans = g.direccion?.transicion;
  const maxP = o.maxPalabras ?? (sub.estilo === "tarjetas" ? Math.min(TARJETAS_MAX_PALABRAS, sub.palabras ?? TARJETAS_MAX_PALABRAS) : sub.estilo ? (sub.palabras ?? 3) : 7);
  type FrC = NonNullable<EscenaCompilada["frases"]>[number];
  const r3x = (n: number) => Math.round(n * 1000) / 1000;
  /** Palabras que el texto original marcó con *asteriscos*, en minúscula y sin puntuación: son las palabras clave del subtítulo. */
  const mapFrases = (fr: ReturnType<typeof CAPT.frases>, original: string): FrC[] => {
    const marc = new Set([...String(original).matchAll(/\*([^*]+)\*/g)].flatMap(m => m[1].split(/\s+/)).map(w => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")).filter(Boolean));
    return fr.map(f => {
      const ws = CAPT.palabras(f.texto), norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
      let clave = ws.findIndex(w => marc.has(norm(w)));
      if (clave < 0) { let best = -1, bl = 4; ws.forEach((w, i) => { const l = norm(w).length; if (l > bl) { bl = l; best = i; } }); clave = best; }
      return { texto: f.texto, at: r3x(f.at), dur: r3x(f.dur), palabras: f.palabras.map(w => ({ palabra: w.palabra, at: r3x(w.at), dur: r3x(w.dur) })), ...(clave >= 0 && sub.estilo ? { clave } : {}) };
    });
  };
  let vi = 0;
  const base = g.escenas.map((e, indice) => {
    const f = cat.formatos[e.formato];
    if (e.formato === "historia" && g.historia) {
      const hc = compilarEscenaHistoria(e.datos as unknown as DatosEscena, g.historia, { ...(o.vozSeg ? { vozSeg: o.vozSeg.slice(vi) } : {}), vozBase: vi, aspecto: g.aspecto });
      vi += hc.hab.length;
      return { e, dur: Math.round(Math.max(typeof e.dur === "number" ? e.dur : 0, hc.dur) * 1000) / 1000, vz: 0, hc: hc as HistoriaCompilada | undefined };
    }
    const medida = e.voz ? o.vozSeg?.[vi++] : undefined;
    const vz = e.voz ? (medida ?? vozEstimada(e.voz)) : 0;
    const sigueVoz = g.montajePorVoz === true && medida !== undefined && Number.isFinite(medida) && medida > 0;
    let dur = (typeof e.dur === "number" ? e.dur : duracionAuto(f, e.datos)) * (e.voz ? 1 : rit.durK);
    if (!e.voz && dur < f.durMin) dur = f.durMin;
    if (e.golpes?.length && !e.voz) dur = Math.max(dur, e.golpes[e.golpes.length - 1].a);
    if (e.voz) dur = sigueVoz ? duracionLocucion(vz, indice === g.escenas.length - 1, g.fps ?? 30)
      : typeof e.dur === "number" ? Math.max(dur, vz + VOZ_INICIO + VOZ_COLA) : Math.max(f.durMin, vz + VOZ_INICIO + VOZ_COLA);
    return { e, dur: Math.round(dur * 1000) / 1000, vz, hc: undefined as HistoriaCompilada | undefined, sigueVoz };
  });
  const voces: Array<{ at: number; seg: number }> = [], efectosHist: EfectoArchivo[] = [];
  const escenas: EscenaCompilada[] = []; let ini = 0;
  base.forEach((b, j) => {
    const nx = base[j + 1], st = cat.estilos[b.e.estilo ?? g.estilo] ?? est;
    let trans: EscenaCompilada["trans"] = null;
    if (nx) {
      const cambiaLugar = b.e.formato === "historia" && nx.e.formato === "historia" && (b.e.datos as unknown as DatosEscena).escenario !== (nx.e.datos as unknown as DatosEscena).escenario;
      const t = b.e.transicion ?? (cambiaLugar ? { tipo: "whip-pan" as const, dur: 0.4 } : { tipo: (dirTrans ?? st.transicion.tipo) as "corte", dur: st.transicion.dur * rit.transK });       // entre lugares distintos la cámara sigue en movimiento
      const d = t.tipo === "corte" ? 0 : Math.max(0.1, Math.min(t.dur ?? st.transicion.dur, 0.4 * Math.min(b.dur, nx.dur)));
      trans = { tipo: t.tipo, dur: Math.round(d * 1000) / 1000, ...(t.dir ? { dir: t.dir } : {}) };
    }
    const c: EscenaCompilada = { formato: b.e.formato, datos: b.e.datos, dur: b.dur, ini: Math.round(ini * 1000) / 1000, trans, ...(b.e.estilo ? { estilo: b.e.estilo } : {}), ...(b.e.camara ? { camara: b.e.camara } : {}), ...(b.e.encuadre ? { encuadre: b.e.encuadre } : {}), ...(b.e.golpes?.length ? { golpes: b.e.golpes } : {}), ...(b.e.atmosfera ? { atmosfera: b.e.atmosfera } : {}), ...(b.e.mundo ? { mundo: b.e.mundo } : {}) };
    const bucle = !!(b.e.atmosfera?.bucle ?? (g.atmosfera ?? g.direccion?.atmosfera)?.bucle);       // un video en bucle exacto no corta de plano (el último cuadro debe ser el primero)
    if (b.e.planos !== false && !bucle && !(PLANOS_SIN as readonly string[]).includes(b.e.formato)) { const pl = PD.subPlanos(b.dur, { ritmo: g.direccion?.ritmo, encuadre: b.e.encuadre, camara: b.e.camara, semilla: j + semillaNum(g.direccion?.semilla ?? 0) }); if (pl) c.planos = pl; }
    if (b.hc) {
      const hc = { ...b.hc, hab: b.hc.hab.map(x => ({ ...x, vozAt: Math.round((ini + x.t0) * 1000) / 1000 })) };
      c.h = hc as HistoriaCompilada;
      hc.hab.forEach(x => voces.push({ at: x.vozAt, seg: x.vozSeg }));
      for (const sx of hc.sfx) efectosHist.push({ archivo: sx.archivo, at: Math.round((ini + sx.t) * 1000) / 1000 });
      if (sub.modo !== "off") c.frases = hc.hab.flatMap(x => mapFrases(CAPT.frases(x.texto, x.vozSeg, x.t0, maxP), x.texto));
    }
    if (b.e.voz) {
      const entrada = b.sigueVoz ? ENTRADA_LOCUCION : VOZ_INICIO;
      c.voz = b.e.voz; c.vozSeg = b.vz; c.vozAt = r3x(ini + entrada);
      voces.push({ at: c.vozAt, seg: b.vz });
      if (sub.modo !== "off" && b.e.formato !== "subtitulo" && b.e.formato !== "historia" && textoRepiteVoz(b.e.voz, b.e.datos)) c.sinSub = true;
      const vozSub = sinRotuloDeHablante(b.e.voz);       // el subtítulo nunca lleva «Narrador:»
      if (sub.modo !== "off") c.frases = mapFrases(CAPT.frases(vozSub, b.vz, entrada, maxP), vozSub);
    }
    escenas.push(c); ini += b.dur;
  });
  const total = Math.round(ini * 1000) / 1000;
  if (total > GUION_MAX_SEGUNDOS) throw new Error(`El guion dura ${total} s y el máximo es ${GUION_MAX_SEGUNDOS} s.`);
  const musica = g.audio?.musica ? g.audio.musica : undefined;
  return { version: 1, ...(g.titulo ? { titulo: g.titulo } : {}), aspecto: g.aspecto ?? "9:16", red: g.red ?? "generico", estilo: g.estilo, ...(g.fps ? { fps: g.fps } : {}), ...(g.zonas ? { zonas: g.zonas } : {}), subtitulos: sub, ...(g.marca ? { marca: g.marca } : {}), ...(g.produccion ? { produccion: g.produccion } : {}), audio: { ...(musica ? { musica } : {}), ...((g.audio?.efectos?.length || efectosHist.length) ? { efectos: [...(g.audio?.efectos ?? []), ...efectosHist] } : {}), sfx: g.audio?.sfx ?? "auto" }, escenas, total, ...(g.historia ? { historia: g.historia } : {}), voces, ...(g.direccion ? { direccion: g.direccion } : {}), ...(g.presentador ? { presentador: g.presentador } : {}), ...(g.mascota ? { mascota: g.mascota } : {}), ...((g.atmosfera ?? g.direccion?.atmosfera) ? { atmosfera: (g.atmosfera ?? g.direccion?.atmosfera) as Atmosfera } : {}), imagenesFondo: imagenesFondo(g, cat) };
}

const sinAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const tokens = (s: string) => sinAcento(s.replace(/\*/g, "")).split(/[^a-z0-9ñ]+/).filter(w => w.length >= 3);
/** Umbral de similitud de palabras entre la voz y el texto en pantalla de una escena para no repetir el subtítulo. */
export const UMBRAL_REPETIDO = 0.6;
/** ¿El texto visible de la escena (textos, títulos, items) dice casi lo mismo que su voz? Por palabras compartidas (≥ 3 letras, sin acentos). */
export function textoRepiteVoz(voz: string, datos: Record<string, unknown>): boolean {
  const vis: string[] = [], claves = ["texto", "frase", "titular", "titulo", "bajada", "promesa", "sub", "items", "cita", "valor", "pregunta", "respuesta"];
  const rec = (v: unknown, d: number) => { if (typeof v === "string") vis.push(v); else if (Array.isArray(v) && d < 3) v.forEach(x => rec(x, d + 1)); else if (isObj(v) && d < 3) for (const k of Object.keys(v)) if (claves.includes(k) || d > 0) rec(v[k], d + 1); };
  for (const k of claves) if (datos[k] !== undefined) rec(datos[k], 0);
  const tv = new Set(tokens(voz)), tt = new Set(tokens(vis.join(" ")));
  if (tv.size < 3 || tt.size < 3) return false;
  let comun = 0; for (const w of tt) if (tv.has(w)) comun++;
  return comun / tv.size >= UMBRAL_REPETIDO || comun / tt.size >= 0.8;
}

/** Archivo .srt de los subtítulos por frase de un guion compilado (tiempos globales). */
export function srtDeCompilado(c: Compilado): string {
  return CAPT.srt(c.escenas.flatMap(e => (e.frases ?? []).map(f => ({ texto: f.texto, at: e.ini + f.at, dur: f.dur }))));
}

/**
 * Escribe el .srt junto al MP4 (mismo nombre, extensión .srt) con los mismos tiempos que los subtítulos del video. Solo si el guion pide
 * subtítulos (modo palabra o frase) y alguna escena trae `voz`; devuelve la ruta escrita o null si no había nada que subtitular.
 */
export function escribirSrt(g: Guion, vozSeg: number[] | undefined, mp4: string, cat: Catalogo = catalogo()): string | null {
  if (!g.subtitulos || g.subtitulos.modo === "off") return null;
  const srt = srtDeCompilado(compilarGuion(g, { cat, ...(vozSeg?.length ? { vozSeg } : {}) }));
  if (!srt.trim()) return null;
  const dest = mp4.replace(/\.mp4$/i, "") + ".srt";
  fs.writeFileSync(dest, srt, "utf8");
  return dest;
}

/** Tamaño de píxeles nativo de un aspecto (por el lado corto, 1080). */
export function tamanoAspecto(a: Aspecto): { width: number; height: number } {
  return a === "9:16" ? { width: 1080, height: 1920 } : a === "1:1" ? { width: 1080, height: 1080 } : a === "4:5" ? { width: 1080, height: 1350 } : { width: 1920, height: 1080 };
}

// ---------------------------------------------------------------- anuncios (plantillas de guion de 6, 15 y 30 s)
const present = (v: unknown) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length);
function subst(t: unknown, datos: Record<string, unknown>): unknown {
  if (typeof t === "string") { const m = /^\$(\w+)$/.exec(t); return m ? datos[m[1]] : t; }
  if (Array.isArray(t)) return t.map(x => subst(x, datos));
  if (isObj(t)) { const out: Record<string, unknown> = {}; for (const [k, v] of Object.entries(t)) { const r = subst(v, datos); if (present(r)) out[k] = r; } return out; }
  return t;
}
export interface AnuncioOpts { estilo?: string; aspecto?: Aspecto; red?: Red; musica?: string | false; semilla?: number; energia?: "baja" | "media" | "alta"; subtitulos?: Guion["subtitulos"]; marca?: Guion["marca"] }
/** Arma el guion de un anuncio. Lanza con los problemas en español si faltan campos obligatorios (la oferta exige «hasta» y «condiciones»). */
export function construirAnuncio(id: string, variante: number, datos: Record<string, unknown>, o: AnuncioOpts = {}, cat: Catalogo = catalogo()): Guion {
  const a = cat.anuncios[id]; if (!a) throw new Error(`Anuncio desconocido «${id}». Los que hay: ${Object.keys(cat.anuncios).join(", ")}.`);
  const tpl = a.variantes[String(variante)]; if (!tpl) throw new Error(`El anuncio «${id}» solo tiene variantes de ${cat.variantes.join(", ")} s (llegó ${variante}).`);
  const falta = a.campos.filter(c => c.requerido && !present(datos[c.clave])).map(c => `«${c.clave}»${c.ayuda ? ` (${c.ayuda})` : ""}`);
  if (falta.length) throw new Error(`Al anuncio «${a.nombre}» le falta: ${falta.join(", ")}.`);
  const d: Record<string, unknown> = datos;
  const sel = tpl.filter(s => !s.si || s.si.every(k => present(d[k])));
  const sum = sel.reduce((x, s) => x + s.w, 0), durs = sel.map(s => Math.round(variante * s.w / sum * 10) / 10);
  durs[durs.length - 1] = Math.round((variante - durs.slice(0, -1).reduce((x, y) => x + y, 0)) * 10) / 10;
  for (let pass = 0; pass < 6; pass++) {          // respeta el mínimo de cada formato quitándole al más largo
    const i = sel.findIndex((s, k) => durs[k] < cat.formatos[s.formato].durMin - 1e-9); if (i < 0) break;
    const need = cat.formatos[sel[i].formato].durMin - durs[i], j = durs.indexOf(Math.max(...durs)); durs[i] += need; durs[j] -= need;
  }
  const escenas: Escena[] = sel.map((s, k) => ({ formato: s.formato, dur: Math.round(durs[k] * 10) / 10, datos: subst(s.datos, d) as Record<string, unknown> }));
  const gen = o.musica === false ? undefined : (o.musica ?? a.musica);
  const guion: Guion = {
    version: 1, titulo: a.nombre, aspecto: o.aspecto ?? "9:16", red: o.red ?? "reels", estilo: o.estilo ?? a.estilo, escenas,
    subtitulos: o.subtitulos ?? { modo: "off" }, audio: { sfx: "auto", ...(gen ? { musica: { genero: gen as "lofi", energia: o.energia ?? (cat.estilos[o.estilo ?? a.estilo]?.audio.energia as "media") ?? "media", semilla: o.semilla ?? 7 } } : {}) },
    ...(o.marca ? { marca: o.marca } : {}),
  };
  const v = validarGuion(guion, cat);
  if (!v.ok) throw new Error(`El anuncio «${a.nombre}» no es válido: ${v.errores.join(" ")}`);
  return v.guion as Guion;
}
/** Guion de una sola escena con los datos de muestra del formato (o los que se pasen). Sirve para probar un estilo o un formato. */
export function guionDeFormato(formato: string, datos: Record<string, unknown> | undefined, o: { estilo: string; aspecto?: Aspecto; red?: Red; dur?: number; musica?: string | false; semilla?: number }, cat: Catalogo = catalogo()): Guion {
  const f = cat.formatos[formato]; if (!f) throw new Error(`Formato desconocido «${formato}». Los que hay: ${Object.keys(cat.formatos).join(", ")}.`);
  const d = datos && Object.keys(datos).length ? datos : (cat.estilos[o.estilo]?.formatoNativo === formato ? cat.estilos[o.estilo].datosMuestra : f.ejemplo);
  const g: Guion = { version: 1, aspecto: o.aspecto ?? "9:16", red: "generico", estilo: o.estilo, escenas: [{ formato, datos: d, dur: o.dur ?? (f.durTipica === "auto" ? "auto" : Math.max(f.durMin, f.durTipica)) }], audio: { sfx: "auto", ...(o.musica ? { musica: { genero: o.musica as "lofi", semilla: o.semilla ?? 7 } } : {}) }, ...(o.red ? { red: o.red } : {}) };
  if (formato === "historia") g.historia = HISTORIA_MUESTRA;
  const v = validarGuion(g, cat); if (!v.ok) throw new Error(v.errores.join(" "));
  return v.guion as Guion;
}

// ---------------------------------------------------------------- fuentes e imágenes que hay que entregarle a la página
export interface FuenteArchivo { family: string; file: string; path: string; weight: string; licencia: string }
/** Fuentes empaquetadas que usan los estilos dados (con la ruta del archivo). Falla si un estilo pide una familia que no está empaquetada. */
export function fuentesDe(estilos: string[], cat: Catalogo = catalogo(), extra: string[] = []): FuenteArchivo[] {
  const fam = new Set<string>(extra);
  for (const id of estilos) for (const f of Object.values(cat.estilos[id]?.fuentes ?? {})) fam.add(f);
  const out: FuenteArchivo[] = [];
  for (const f of fam) {
    const d = cat.fuentes[f]; if (!d) throw new Error(`El estilo pide la fuente «${f}», que no está empaquetada con Pradera.`);
    for (const a of d.archivos) out.push({ family: f, file: a.file, path: path.join(cat.dir, "..", "fonts", a.file), weight: a.weight, licencia: d.licencia });
  }
  return out;
}
/** Rutas de imagen que usa el guion (datos con campo «imagen» y marca.logo). */
export function imagenesDe(g: Guion, cat: Catalogo = catalogo()): string[] {
  const out = new Set<string>();
  const walk = (campos: Campo[], d: unknown) => {
    if (!isObj(d)) return;
    for (const c of campos) {
      const v = d[c.clave];
      if (c.tipo === "imagen" && typeof v === "string") out.add(v);
      else if (c.tipo === "objeto") walk(c.campos ?? [], v);
      else if (c.tipo === "lista" && c.items?.tipo === "objeto" && Array.isArray(v)) for (const it of v) {
        walk(c.items.campos ?? [], it);
        if (isObj(it) && typeof it.formato === "string" && isObj(it.datos)) walk(cat.formatos[it.formato]?.campos ?? [], it.datos);      // franja de pantalla dividida con su propio formato
      }
    }
  };
  for (const e of g.escenas) walk(cat.formatos[e.formato]?.campos ?? [], e.datos);
  if (g.marca?.logo) out.add(g.marca.logo);
  if (g.presentador?.imagen) out.add(g.presentador.imagen);
  for (const p of g.historia?.personajes ?? []) for (const v of Object.values(p.imagenes ?? {})) out.add(v);
  for (const e of g.historia?.escenarios ?? []) if (e.imagen) out.add(e.imagen);
  if (g.direccion?.fondo?.tipo === "imagen" && g.direccion.fondo.imagen) out.add(g.direccion.fondo.imagen);
  return [...out];
}
/** Los modelos 3D que usa el guion (ids de media/models/<id>.glb). */
export function modelos3dDe(g: Guion): string[] {
  const hist = (g.historia?.personajes ?? []).filter(p => p.tipo === "3d" && p.modelo).map(p => p.modelo as string);
  const capa = g.escenas.filter(e => e.formato === "capa3d" && isObj(e.datos.modelo) && typeof e.datos.modelo.id === "string").map(e => (e.datos.modelo as { id: string }).id);
  return [...new Set([...hist, ...capa])];
}
/** ¿El guion trae alguna escena con la capa 3D? (el motor carga three.js solo entonces). */
export function usaCapa3d(g: Guion): boolean { return g.escenas.some(e => e.formato === "capa3d"); }
/** Las imágenes que son FONDO (reciben la luz de la dirección y dan la paleta): las de las escenas, sin el avatar, el presentador ni el logo. */
export function imagenesFondo(g: Guion, cat: Catalogo = catalogo()): string[] {
  const out = new Set<string>();
  for (const e of g.escenas) if (e.formato !== "avatar" && e.formato !== "historia") for (const k of imagenesDe({ ...g, escenas: [e], marca: undefined, presentador: undefined, direccion: undefined, historia: undefined }, cat)) if (k !== e.datos?.sujeto) out.add(k);       // el recorte del sujeto (imagen-fondo) es una capa propia: no se desenfoca ni tiñe con la luz del fondo
  for (const e of g.historia?.escenarios ?? []) if (e.imagen) out.add(e.imagen);
  return [...out];
}
/** Lee una imagen del usuario. Solo rutas bajo su carpeta personal, la temporal o la del proyecto; solo png, jpg o webp; hasta 5 MB. Devuelve un data: URL. */
export function leerImagenUsuario(p: string, roots: string[] = [os.homedir(), os.tmpdir(), process.cwd()]): string {
  const abs = path.resolve(p.startsWith("~") ? path.join(os.homedir(), p.slice(1)) : p), ext = path.extname(abs).toLowerCase();
  if (!(IMAGEN_EXT as readonly string[]).includes(ext)) throw new Error(`La imagen «${path.basename(abs)}» no es de un formato admitido (${IMAGEN_EXT.join(", ")}).`);
  const real = (() => { try { return fs.realpathSync(abs); } catch { throw new Error(`No existe la imagen: ${abs}`); } })();
  const inside = roots.some(r => { let rr = r; try { rr = fs.realpathSync(r); } catch { /* raíz inexistente */ } const rel = path.relative(rr, real); return !!rel && !rel.startsWith("..") && !path.isAbsolute(rel); });
  if (!inside) throw new Error("Solo se aceptan imágenes que estén en tu carpeta personal (o en la del proyecto): " + abs);
  const st = fs.statSync(real); if (!st.isFile()) throw new Error(`No es un archivo: ${abs}`);
  if (st.size > IMAGEN_MAX_BYTES) throw new Error(`La imagen «${path.basename(abs)}» pesa más de ${IMAGEN_MAX_BYTES / 1048576} MB.`);
  const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
  return `data:${mime};base64,${fs.readFileSync(real).toString("base64")}`;
}

/** Resumen del catálogo para el agente, la galería y los tests. */
export function resumenCatalogo(cat: Catalogo = catalogo()) {
  return {
    estilos: Object.values(cat.estilos).map(e => ({ id: e.id, nombre: e.nombre, descripcion: e.descripcion, usos: e.usos, redes: e.redes, formatoNativo: e.formatoNativo, aspectos: e.aspectos, costo: e.costo, genero: e.audio.genero, fuentes: [...new Set(Object.values(e.fuentes))] })),
    formatos: Object.values(cat.formatos).map(f => ({ id: f.id, nombre: f.nombre, usos: f.usos, durMin: f.durMin, campos: f.campos.map(c => c.clave + (c.requerido ? "*" : "")) })),
    anuncios: Object.values(cat.anuncios).map(a => ({ id: a.id, nombre: a.nombre, variantes: cat.variantes, campos: a.campos.map(c => c.clave + (c.requerido ? "*" : "")) })),
  };
}

/**
 * Lo que la tarjeta «Renderizar video» (scene «guion») sabe armar: un `guion` completo (objeto o texto JSON, en el campo `guion` o en `params.guion`),
 * o solo un `formato` (de escena o de anuncio) con sus datos. `estilo`, `aspecto` y `musica` de la tarjeta rellenan lo que el guion no trae.
 */
export function guionDeTarjeta(c: { guion?: unknown; params?: unknown; estilo?: string; formato?: string; aspecto?: string; musica?: string; red?: string; variante?: number | string; datos?: unknown }, cat: Catalogo = catalogo()): Guion {
  let p: unknown = c.params; if (typeof p === "string") { try { p = JSON.parse(p); } catch { p = {}; } }
  const prm = (isObj(p) ? p : {}) as Record<string, unknown>;
  const estilo = (c.estilo ?? "").trim() || undefined, aspecto = (c.aspecto ?? "").trim() || undefined, musica = (c.musica ?? "").trim() || undefined, red = (c.red ?? "").trim() || undefined;
  const raw = c.guion !== undefined && c.guion !== "" ? c.guion : prm.guion;
  if (raw !== undefined && raw !== null && raw !== "") {
    let g = parseGuion(raw);
    // Una tarjeta Director devuelve {titulo, guion, imagenes, ...}; también se puede conectar su salida completa.
    if (isObj(g) && !("escenas" in g) && g.guion !== undefined) g = parseGuion(g.guion);
    if (!isObj(g)) throw new Error("El guion debe ser un objeto JSON con «estilo» y «escenas».");
    const out: Record<string, unknown> = { ...g };
    if (out.estilo === undefined || out.estilo === "") out.estilo = estilo;
    if (out.aspecto === undefined && aspecto) out.aspecto = aspecto;
    if (out.red === undefined && red) out.red = red;
    if (musica && !(isObj(out.audio) && out.audio.musica !== undefined)) out.audio = { ...(isObj(out.audio) ? out.audio : {}), musica: { genero: musica } };
    const v = validarGuion(out, cat); if (!v.ok) throw new Error("El guion no es válido: " + v.errores.join(" "));
    return v.guion as Guion;
  }
  const formato = (c.formato ?? "").trim();
  if (!formato) throw new Error("La escena «guion» necesita un `guion` (JSON) o un `formato` con sus datos.");
  const dd = c.datos !== undefined ? c.datos : prm.datos, ddo = typeof dd === "string" ? parseGuion(dd) : dd;      // la IA puede entregar los datos como texto JSON
  const datos = (isObj(ddo) ? ddo : prm) as Record<string, unknown>;
  const es = estilo ?? (cat.anuncios[formato]?.estilo) ?? "bloque-grande";
  if (cat.anuncios[formato]) return construirAnuncio(formato, Number(c.variante ?? prm.variante ?? 15), datos, { estilo, aspecto: aspecto as Aspecto | undefined, red: red as Red | undefined, musica: musica ?? undefined });
  return guionDeFormato(formato, Object.keys(datos).length ? datos : undefined, { estilo: es, aspecto: aspecto as Aspecto | undefined, red: red as Red | undefined, musica });
}

/** Texto para el agente de chat (contrato) generado del catálogo: ids, usos, campos con límites y anuncios. Una sola fuente de verdad. */
export function docGuionVideo(cat: Catalogo = catalogo()): string {
  const campo = (c: Campo): string => c.clave + (c.requerido ? "*" : "") + (c.maxCaracteres ? `≤${c.maxCaracteres}` : "") + (c.maxItems ? `[≤${c.maxItems}]` : "") + (c.tipo === "opciones" ? `(${(c.opciones ?? []).join("|")})` : c.tipo === "objeto" ? `{${(c.campos ?? []).map(campo).join(",")}}` : c.tipo === "lista" && c.items?.tipo === "objeto" ? `[{${(c.items.campos ?? []).map(campo).join(",")}}]` : "");
  const L: string[] = [];
  L.push("## GUION DE VIDEO (tarjeta video con scene \"guion\": estilo + formato + aspecto + música; recomendado para anuncios, noticias y datos)");
  L.push(`Un guion es {"estilo":"<id>","aspecto":"9:16|1:1|4:5|16:9","red":"reels|tiktok|shorts|linkedin|generico","escenas":[{"formato":"<id>","dur":3,"datos":{…},"transicion"?:{"tipo":"${TRANSICIONES.join("|")}"},"voz"?:"texto a narrar"}],"subtitulos"?:{"modo":"palabra|frase|off"},"audio"?:{"musica":{"genero":"${GENEROS_MUSICA.join("|")}","energia"?:"baja|media|alta"} o {"archivo":"<ruta de un audio tuyo>","ganancia"?:0-1},"sfx":"auto|off","efectos"?:[{"archivo":"<ruta de un audio tuyo>","at":<segundo del video>,"ganancia"?:0-4}]},"marca"?:{"firma","logo"}}. Va en la tarjeta como "guion" (objeto) junto a "scene":"guion","path":… ; "estilo","aspecto" y "musica" de la tarjeta rellenan lo que el guion no diga; "narrar":"si" narra el texto "voz" de las escenas con la voz del equipo (los subtítulos quedan por frase). Máx. 24 escenas y 120 s. *palabra* = resaltada. Escribe los rótulos dentro de sus límites con sentido completo. La voz explica sin esos límites de pantalla: nunca la abrevies con elipsis. Si sobra contenido, reescribe o divide en frases completas. Imágenes: SOLO rutas de archivo del usuario (nunca inventes ni pidas imágenes de terceros).`);
  L.push("Estilos (id · usos · formato nativo): " + Object.values(cat.estilos).map(e => `${e.id} (${e.usos.join("/")}; ${e.formatoNativo})`).join(" · "));
  L.push("Formatos de escena (campos; * = obligatorio; ≤N = máx. caracteres; [≤N] = máx. elementos; dur mínima en s):");
  for (const f of Object.values(cat.formatos)) L.push(`- ${f.id} (${f.usos.join("/")}; ≥${f.durMin} s): ${f.campos.map(campo).join(", ")}`);
  L.push(`Anuncios listos (tarjeta con "formato":"<id>" y "params":{"variante":${cat.variantes.join("|")},"datos":{…}}, o escenas armadas a mano): ` + Object.values(cat.anuncios).map(a => `${a.id} (${a.campos.map(c => c.clave + (c.requerido ? "*" : "")).join(",")})`).join(" · "));
  L.push(docHistoria());
  L.push("CÁMARAS CON CAPAS (el texto siempre queda dentro de la zona segura; no repitas el mismo movimiento en escenas seguidas; en la duda, acercar o ninguna): " + CAMARAS_NUEVAS.map(c => `«${c}» ${DOC_CAMARAS[c]}`).join(" · ") + ". Además de la cámara, \"encuadre\" = " + DOC_ENCUADRES + ".");
  L.push(docCapa3d());
  L.push(docSimulacion());
  L.push(`RITMO DE REEL: toda escena de más de 3 s se parte SOLA en sub-planos de ~2–3 s (general → detalle → otro ángulo → revelado, corte seco); no hace falta pedir más escenas ("planos": false = una sola toma, solo si de verdad debe quedar quieta). Ninguna toma queda quieta más de 3 s (la hoja lo mide: «toma-sostenida»). Por escena "mundo":{"tipo":"${MUNDOS.join("|")}",…} cambia el género visual sin cambiar el formato: ${MUNDOS.map(m => `«${m}» ${DOC_MUNDOS[m]}`).join(" · ")}. Guion "mascota":{cuerpo, color, accesorio, tamano 0,08-0,2} = un personaje que atraviesa todas las escenas. subtitulos {"modo":"frase","estilo":"cinetico"} = palabra a palabra con la voz y la palabra *clave* grande tipo sticker; {"estilo":"tarjetas"} = cada palabra en su tarjetita de papel (la clave en color), va con el estilo «limpio».`);
  L.push("DIRECCIÓN (opcional, en el guion): \"direccion\":{paleta{fondo,texto,acento…}, paletaDesde:\"imagen\", tipografia{titular,cuerpo,pesoTitular,pesoCuerpo,mayusculas} (SOLO familias que trae Pradera: " + tipografiasDisponibles(cat.fuentes).join(", ") + "), ritmo:calmo|medio|rapido, transicion, luz{velo,viñeta,grano,tinte,desenfoqueFondo}, fondo{tipo,…}, semilla}; la paleta se corrige sola para que el texto tenga contraste (4,5:1). Por escena: \"camara\":\"" + CAMARAS.join("|") + "\", \"encuadre\":\"" + ENCUADRES.join("|") + "\". Formato \"avatar\" y \"presentador\":{imagen,posicion,marco}: un personaje animado por la amplitud del audio (NO sincroniza labios).");
  L.push(`HERRAMIENTAS DE DIRECCIÓN (para armar piezas dinámicas desde cero, no solo plantillas): campo-puntos (un mismo conjunto cambia de nube a grupos o ruta); lamina (una composición grande con cámara virtual 2D que la recorre zona por zona: la activa brilla y el resto se atenúa, en un solo plano), dividida (2 o 3 franjas, cada una con su formato, imagen, personaje o texto), comparador (antes/después con un divisor que barre 3-4 s), terminal (se teclea, con etiquetas de color), contador, progreso, tabla-barras, tira-film (galería de ${1.4} s por cuadro), tarjeta-codigo, ventana-app (captura con marco y fondo desenfocado) y paisaje (pixel art: follaje con onda viajera y agua en 6 capas). Por escena: "golpes":[{de, a, que}] en segundos o cuadros ("22f"): el motor los respeta al cuadro; "atmosfera":{hora: ${HORAS_ATM.join("|")}, clima: ${CLIMAS_ATM.join("|")}, luz, luna, bucle, cambios}; direccion.casa: ${CASAS.join("|")}; subtitulos {estilo: ${SUBTITULO_ESTILOS.join("|")}, palabras: 2-4, adelanto: 0.15-0.25 s} con la palabra *clave* resaltada.`);
  L.push("Reglas: el formato \"oferta\" EXIGE \"hasta\" (fecha de término) y \"condiciones\": son datos que da el usuario, NUNCA los inventes (ni textos legales); la cuenta regresiva es dibujada (ilustrativa). Gancho en los primeros 3 s; 6 s = una idea, 15 s = estándar, 30 s = explicación. Para una noticia: gancho verificable → explicación → ejemplo visible → consecuencia y cta; atribuye las afirmaciones a su fuente. No inventes una cita para rellenar la estructura. Gráficos (grafico-barras, grafico-linea, carrera-barras): «etiquetas» y «valores» son arreglos paralelos del MISMO largo (en la carrera, cada serie trae un valor por periodo; en barras y carrera los valores son 0 o más) y los números salen del usuario o de su archivo, NUNCA los inventes. Testimonio: solo citas reales que el usuario autorizó; no inventes personas, cargos ni cifras. Con subtítulos activos el video guarda también un .srt junto al MP4.");
  return L.join("\n");
}

/** Contrato de la escena 3D para el Director (formato «capa3d»): cuándo conviene, cómo se pide y cuánto cuesta. */
export function docCapa3d(): string {
  return [
    "ESCENA 3D (formato \"capa3d\", cámara real con profundidad; úsala en 1 o 2 escenas por video, no en todas): conviene para ACCIÓN y golpes (anime con impact frame), REVELADOS (revelado-lateral, grúa, dolly-in sobre un sujeto), paralaje de capas (fondo/medio/frente) y un plano de vértigo (dolly-zoom); NO para texto, cifras, gráficos ni listas (eso es 2D). Cuesta ~3-5× el render de una escena 2D: máx. 3 escenas capa3d de 4 s por video.",
    `datos: {"estilo":"anime|papel|neutro" (anime = cel shading + contorno + líneas de velocidad + impact frame; papel = recortes con borde irregular, sombra y textura de papel con paralaje; neutro = sin estilizar), "planos":[{"tipo":"forma|texto|imagen","capa":"fondo|medio|frente","x","y","alto",…}] (máx. 14; la escena mide 10 de alto; "cubrir":true = fondo que llena el cuadro; forma: ${["rect", "blob", "colina", "circulo", "nube"].join("|")}; color/color2 = token del estilo (fondo, texto, acento, acento2) o CSS), "modelo":{"id":"robot|gata|samoyedo","clip":"idle|walk|wave|celebrate","alto":5,"giro":150}, "camara3d":{"movimiento":"${CAMARAS_3D.join("|")}","intensidad":0-3,"easing"?}, "impactos":[{"at":1.6,"cuadros":3}] (el golpe: segundo desde el inicio de la escena; ponlo con un sfx "hit"), "velocidad":{"modo":"radial|lineal","at","dur","intensidad":0.8} (líneas de velocidad; solo anime y neutro)}.`,
    "Recetas: ACCIÓN = anime + modelo + camara3d push-in-overshoot o mano-alzada (intensidad 1-2) + velocidad radial 0,3 s antes del golpe + impactos en el golpe (+ efecto hit). REVELADO = neutro o papel + 3 planos (fondo/medio/frente) + camara3d revelado-lateral o truck-der. VÉRTIGO = dolly-zoom (intensidad 1-1,3, apertura 0,5) con el sujeto al centro y planos al fondo y al frente. COLLAGE = papel + planos de forma y texto + truck-der suave. TEXTO en 3D: poco y grande (alto 1-2 de los 10 de la escena), en capa medio (z ≈ 0) y con cámara suave: el paralaje mueve el frente más que el medio y el texto se sale del cuadro (la hoja de contacto lo mide: «texto-cortado» y «zona-segura»); en 9:16 el ancho visible es solo 5,6. Si no pones «camara3d», se usa la «camara» de la escena (acercar, orbita… se traducen a 3D); las cámaras 3D (arco, grua, rack-focus, revelado-lateral…) también valen en una escena 2D, donde se cambian por su equivalente 2D.",
  ].join(String.fromCharCode(10));
}

// ---------------------------------------------------------------- miniaturas al día
export const MINIATURA = { width: 270, height: 480, type: "image/webp" as const, ext: "webp", quality: 0.82, aspecto: "9:16" as Aspecto };
/**
 * Huella de TODO lo que cambia el dibujo de la miniatura de un estilo: su JSON, los datos de muestra, el código de la librería de escena, las fuentes
 * que usa, las zonas seguras y los parámetros de la miniatura. Si algo de eso cambia y no se regeneró la miniatura, la prueba falla.
 */
export function huellaEstilo(id: string, cat: Catalogo = catalogo()): string {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { createHash } = require("node:crypto") as typeof import("node:crypto");
  const e = cat.estilos[id]; if (!e) throw new Error(`Estilo desconocido «${id}».`);
  const h = createHash("sha256"), rd = (f: string) => fs.readFileSync(f);
  h.update(rd(path.join(cat.dir, "estilos", id + ".json")));
  h.update(JSON.stringify(cat.formatos[e.formatoNativo]?.campos ?? [])); h.update(JSON.stringify(MINIATURA)); h.update(JSON.stringify(cat.zonas));
  for (const f of ["pradera-video.js", "pradera-capt.js", "pradera-layout.js", "pradera-anim.js", "pradera-estilos.js", "pradera-formatos.js", "pradera-graficos.js", "pradera-direccion.js", "pradera-movimiento.js", "pradera-atmosfera.js", "pradera-personajes.js", "pradera-mundos.js", "pradera-composicion.js", "pradera-analisis.js"]) h.update(rd(path.join(cat.dir, f)));
  h.update(rd(path.join(cat.dir, "escenas", "guion.html")));
  for (const f of fuentesDe([id], cat)) h.update(rd(f.path));
  return h.digest("hex").slice(0, 16);
}
/** Datos de muestra de un anuncio (los `ejemplo` de sus campos). */
export function ejemploAnuncio(a: AnuncioDef): Record<string, unknown> {
  const o: Record<string, unknown> = {}; for (const c of a.campos) if (c.ejemplo !== undefined) o[c.clave] = c.ejemplo; return o;
}
/** Guion de la miniatura de un estilo: su formato nativo con sus datos de muestra, 9:16. */
export function guionMiniatura(id: string, cat: Catalogo = catalogo()): { guion: Guion; t: number } {
  const e = cat.estilos[id];
  return { guion: guionDeFormato(e.formatoNativo, e.datosMuestra, { estilo: id, aspecto: MINIATURA.aspecto }, cat), t: e.miniaturaT };
}

// ---------------------------------------------------------------- se registra en el contrato del agente (ver agent/contract.ts)
registerGuionHooks({
  doc: () => docGuionVideo(),
  check: (s, id) => {
    const tpl = (v: unknown) => JSON.stringify(v ?? "").includes("{{");
    if (s.musica != null && s.musica !== "" && !tpl(s.musica) && !(GENEROS_MUSICA as readonly string[]).includes(String(s.musica))) return `género de música desconocido "${String(s.musica)}" en ${id} (${GENEROS_MUSICA.join(", ")})`;
    if (s.aspecto && !tpl(s.aspecto) && !["9:16", "1:1", "4:5", "16:9"].includes(String(s.aspecto))) return `aspecto desconocido "${String(s.aspecto)}" en ${id} (9:16, 1:1, 4:5 o 16:9)`;
    const own = s.guion as unknown, prm = s.params as Record<string, unknown> | string | undefined;
    const hasContent = !!own || !!s.formato || (prm && typeof prm === "object" && !!(prm as Record<string, unknown>).guion);
    if (!hasContent) return tpl(own) || tpl(prm) ? null : `a la tarjeta ${id} (video «guion») le falta el guion ("guion") o un "formato" con sus datos`;
    if (tpl(own) || tpl(prm) || tpl(s.estilo) || tpl(s.formato)) return null;
    try { guionDeTarjeta({ guion: own, params: prm, estilo: s.estilo as string, formato: s.formato as string, aspecto: s.aspecto as string, musica: s.musica as string }); } catch (e) { return `el guion de ${id} no es válido: ${(e as Error).message}`; }
    return null;
  },
});
