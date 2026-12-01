import * as path from "node:path";
import { PD } from "./direccion";

/**
 * HISTORIAS CON PERSONAJES — personajes que conversan y se mueven entre escenarios, con cámara, luz, expresiones y gestos. Todo dibujado por código.
 *
 * Un guion de historia es un guion normal (estilo, aspecto, dirección, subtítulos, música) con:
 *   · `historia: { personajes, escenarios, globos?, narrador? }`  el elenco y los lugares
 *   · escenas con `formato: "historia"` y `datos: { escenario, camara?, luz?, acciones: [...] }`
 * Aquí se validan (mensajes en español) y se calcula la línea de tiempo de cada escena: cada línea de diálogo dura lo que dura su audio.
 *
 * Tipos de personaje: «vector» (títere 2D paramétrico, boca por amplitud del audio) e «imagen» (tus imágenes, una por expresión; sin sincronía de labios).
 * Tipo «3d»: los modelos GLB que ya trae Pradera (samoyedo, gata, robot) con sus clips, dibujados con three.js en el Chrome sin cabeza (WebGL por software, sin GPU).
 */
export const EXPRESIONES = ["neutral", "feliz", "sorprendido", "triste", "enojado", "pensando", "guiño"] as const;
export const GESTOS = ["saludar", "señalar", "asentir", "saltar", "encogerse", "lanzar", "golpear", "atrapar", "esquivar", "festejar"] as const;
/** Gestos de ACCIÓN con reglas de animación (anticipación, arco, solape, detención en el contacto, estela): duración y segundo del contacto dentro del gesto. */
export const GESTOS_ACCION: Record<string, { dur: number; contacto: number }> = { lanzar: { dur: 1.35, contacto: 0.95 }, golpear: { dur: 1.1, contacto: 0.5 }, atrapar: { dur: 1.1, contacto: 0.6 }, esquivar: { dur: 0.95, contacto: 0.4 }, festejar: { dur: 1.5, contacto: 0.55 } };
export const REACCIONES = ["atrapar", "esquivar"] as const;
/** Cuadros que se congela la acción en el contacto (el golpe «pega» antes de seguir). */
export const DETENCION_CUADROS = 5;
/**
 * Separación mínima (fracción del ancho de la escena) entre dos personajes del mismo plano; con menos, el motor reubica al que llegó después.
 * El cuerpo de un títere mide ~0,23 del ancho en vertical y ~0,11 en horizontal: con menos separación se encimarían.
 */
export const SEPARACION_VERTICAL = 0.3, SEPARACION_HORIZONTAL = 0.16;
export const separacionMin = (aspecto?: string): number => (aspecto === "16:9" ? SEPARACION_HORIZONTAL : SEPARACION_VERTICAL);
export const CAMARAS_HISTORIA = ["plano-general", "plano-medio", "primer-plano", "acercar", "alejar", "paneo", "seguimiento", "sacudida"] as const;
export const ESCENARIOS_CODIGO = ["interior", "calle", "campo", "espacio", "escritorio", "bosque", "playa", "aula", "azotea", "bosque-pixel", "rio-pixel"] as const;
export const FONDOS_ESCENARIO = [...ESCENARIOS_CODIGO, "degradado", "patron", "imagen"] as const;
export const LUCES = ["dia", "atardecer", "noche", "tenso", "calido", "amanecer", "penumbra"] as const;
export const TIPOS_PERSONAJE = ["vector", "imagen", "3d"] as const;
/** Los modelos 3D que ya trae Pradera (media/models, los mismos de la pradera): samoyedo, gata y robot. Clips: idle, walk, wave, celebrate. */
export const MODELOS_3D = ["samoyedo", "gata", "robot"] as const;
export const CUERPOS = ["redondo", "anguloso", "pixel"] as const;
export const ACCESORIOS = ["ninguno", "sombrero", "gafas", "corbata", "lazo", "capa", "antenas"] as const;
export const PELOS = ["ninguno", "corto", "largo", "punta"] as const;
export const POSICIONES: Record<string, number> = { izq: 0.18, "centro-izq": 0.34, centro: 0.5, "centro-der": 0.66, der: 0.82, "fondo-izq": 0.3, fondo: 0.5, "fondo-der": 0.7 };
/** Un puesto «fondo…» pone al personaje en un plano de atrás (más chico y más arriba): no choca con los del frente. */
export const esFondo = (v: unknown): boolean => typeof v === "string" && v.startsWith("fondo");
export const HISTORIA_MAX_PERSONAJES = 6;
export const HISTORIA_MAX_ESCENARIOS = 6;
export const HISTORIA_MAX_ACCIONES = 30;
export const HISTORIA_MAX_ESCENAS = 12;
export const MOVER_SEG = 0.9, PAUSA_VOZ_INICIO = 0.2, COLA_ACCION = 0.35, TITULO_SEG = 2.4, REACCION_SEG = 1.1, SALIDA_SEG = 0.4;

export interface VozPersonaje { conexion?: string; voz?: string; velocidad?: number }
export interface ApVector { cuerpo?: (typeof CUERPOS)[number]; color?: string; piel?: string; pelo?: (typeof PELOS)[number]; colorPelo?: string; accesorio?: (typeof ACCESORIOS)[number]; colorAccesorio?: string; altura?: number; ancho?: number }
export interface Personaje { id: string; nombre: string; tipo: (typeof TIPOS_PERSONAJE)[number]; modelo?: (typeof MODELOS_3D)[number]; apariencia?: ApVector | string; imagenes?: Record<string, string>; fondoClave?: string; tolerancia?: number; voz?: VozPersonaje;
  /** Luz propia del personaje (color): ilumina el suelo a su alrededor y le da luz de contorno. */
  luz?: string;
  /** Silueta ancla: 2 o 3 rasgos fijos e inconfundibles (por ejemplo «trenzas bicolor», «chaqueta negra») que no cambian entre planos ni entre imágenes. */
  ancla?: string[] }
export interface Escenario { id: string; fondo: (typeof FONDOS_ESCENARIO)[number]; colores?: string[]; imagen?: string; patron?: string; luz?: (typeof LUCES)[number] }
export interface Historia { personajes: Personaje[]; escenarios: Escenario[]; globos?: "si" | "no" | "auto"; narrador?: { voz?: VozPersonaje } }
export interface Accion {
  quien?: string; dice?: string; narrador?: boolean; expresion?: string; gesto?: string; entra?: string; desde?: string; sale?: string; mueve?: string; pausa?: number;
  titulo?: string; texto?: string; camara?: string; sfx?: string;
  /** Contra quién va el gesto de acción (lanzar, golpear): el objeto vuela hacia él y el golpe da en él. */
  hacia?: string;
  /** Lo que hace el otro personaje cuando le llega la acción: atrapar o esquivar. */
  reaccion?: string;
  /** Cuadros que se congela la acción en el contacto (0 a 12; por defecto 5 en lanzar y golpear). */
  detencion?: number;
}
export interface DatosEscena { escenario: string; camara?: string; luz?: string; musica?: unknown; acciones: Accion[] }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export const ID = /^[A-Za-z][A-Za-z0-9_-]{0,23}$/;
const palabras = (s: string) => s.replace(/\*/g, "").trim().split(/\s+/).filter(Boolean).length;
/** Lo que se tarda en leer o decir un texto sin audio real (el reparto de los globos y de los subtítulos). */
export const lecturaSeg = (t: string): number => Math.max(1.2, Math.round((palabras(t) * 0.36 + 0.6) * 100) / 100);
const IMG_EXT = [".png", ".jpg", ".jpeg", ".webp"];

function validarVoz(v: unknown, ruta: string, er: string[]): VozPersonaje | undefined {
  if (v === undefined) return undefined;
  if (!isObj(v)) { er.push(`${ruta}.voz debe ser {conexion?, voz?, velocidad?} (la conexión de voz, el nombre o id de la voz y la velocidad -10 a 10).`); return undefined; }
  const o: VozPersonaje = {};
  if (v.conexion !== undefined) o.conexion = String(v.conexion);
  if (v.voz !== undefined) o.voz = String(v.voz).slice(0, 80);
  if (v.velocidad !== undefined) { const n = Number(v.velocidad); if (!(n >= -10 && n <= 10)) er.push(`${ruta}.voz.velocidad debe estar entre -10 y 10.`); else o.velocidad = n; }
  return o;
}
const hex = (v: unknown, ruta: string, er: string[]): string | undefined => { const h = PD.hex(v); if (!h) { er.push(`${ruta} debe ser un color hexadecimal como #1a2b3c.`); return undefined; } return "#" + h.map(x => x.toString(16).padStart(2, "0")).join(""); };
/** Apariencia de un títere vector (PV.titere): la usan los personajes de una historia y la mascota del guion. `ruta` = prefijo de los mensajes. */
export function validarApVector(ap: Record<string, unknown>, ruta: string, er: string[]): ApVector {
  const a: ApVector = {};
  const op = (k: string, lista: readonly string[]) => { if (ap[k] === undefined) return undefined; if (!lista.includes(String(ap[k]))) { er.push(`${ruta}.${k} debe ser uno de: ${lista.join(", ")} (llegó «${String(ap[k])}»).`); return undefined; } return String(ap[k]); };
  const c = op("cuerpo", CUERPOS); if (c) a.cuerpo = c as "redondo";
  const pe = op("pelo", PELOS); if (pe) a.pelo = pe as "corto";
  const ac = op("accesorio", ACCESORIOS); if (ac) a.accesorio = ac as "gafas";
  for (const k of ["color", "piel", "colorPelo", "colorAccesorio"] as const) if (ap[k] !== undefined) { const x = hex(ap[k], `${ruta}.${k}`, er); if (x) a[k] = x; }
  for (const k of ["altura", "ancho"] as const) if (ap[k] !== undefined) { const n = Number(ap[k]); if (!(n >= 0.7 && n <= 1.4)) er.push(`${ruta}.${k} debe estar entre 0,7 y 1,4 (proporción).`); else a[k] = n; }
  return a;
}

/** Valida `guion.historia` (el elenco y los lugares). */
export function validarHistoria(raw: unknown, er: string[], av: string[]): Historia | undefined {
  if (raw === undefined) return undefined;
  if (!isObj(raw)) { er.push("«historia» debe ser un objeto {personajes, escenarios}."); return undefined; }
  const h: Historia = { personajes: [], escenarios: [] };
  if (!Array.isArray(raw.personajes) || !raw.personajes.length) er.push("historia.personajes: hace falta al menos un personaje {id, nombre, tipo, apariencia}.");
  else {
    if (raw.personajes.length > HISTORIA_MAX_PERSONAJES) er.push(`historia.personajes: hay ${raw.personajes.length} y el máximo es ${HISTORIA_MAX_PERSONAJES}.`);
    raw.personajes.slice(0, HISTORIA_MAX_PERSONAJES).forEach((p, i) => {
      const r = `historia.personajes[${i + 1}]`;
      if (!isObj(p)) { er.push(`${r}: debe ser un objeto {id, nombre, tipo, apariencia}.`); return; }
      const id = String(p.id ?? "");
      if (!ID.test(id)) { er.push(`${r}: «id» debe ser una palabra corta sin espacios (letras, números, - o _), por ejemplo "lola".`); return; }
      if (h.personajes.some(x => x.id === id)) { er.push(`${r}: el id «${id}» está repetido.`); return; }
      const tipo = String(p.tipo ?? "vector");
      if (!(TIPOS_PERSONAJE as readonly string[]).includes(tipo)) { er.push(`${r} («${id}»): «tipo» debe ser uno de: ${TIPOS_PERSONAJE.join(", ")} (llegó «${tipo}»).`); return; }
      const pj: Personaje = { id, nombre: String(p.nombre ?? id).slice(0, 30), tipo: tipo as "vector" };
      if (tipo === "3d") {
        const m = String(p.modelo ?? "");
        if (!(MODELOS_3D as readonly string[]).includes(m)) { er.push(`${r} («${id}»): un personaje 3d necesita «modelo» uno de: ${MODELOS_3D.join(", ")} (llegó «${m}»).`); return; }
        pj.modelo = m as "robot";
      } else if (tipo === "vector") {
        if (p.apariencia !== undefined && !isObj(p.apariencia)) er.push(`${r} («${id}»): «apariencia» de un personaje vector debe ser un objeto {cuerpo, color, piel, pelo, accesorio, altura, ancho}.`);
        const a = validarApVector(isObj(p.apariencia) ? p.apariencia : {}, `${r} («${id}»): apariencia`, er);
        pj.apariencia = a;
      } else {
        const im = p.imagenes;
        if (!isObj(im) || !Object.keys(im).length) er.push(`${r} («${id}»): un personaje de tipo imagen necesita «imagenes»: {neutral: "ruta.png", feliz?: …} (una imagen por expresión; con una sola se usa para todas).`);
        else {
          const m: Record<string, string> = {};
          for (const [k, v] of Object.entries(im)) {
            if (!(EXPRESIONES as readonly string[]).includes(k)) { er.push(`${r} («${id}»): la expresión «${k}» de «imagenes» no existe. Las que hay: ${EXPRESIONES.join(", ")}.`); continue; }
            if (typeof v !== "string" || !IMG_EXT.includes(path.extname(v).toLowerCase())) { er.push(`${r} («${id}»): imagenes.${k} debe ser la ruta de una imagen tuya (png, jpg, jpeg o webp).`); continue; }
            m[k] = v;
          }
          if (Object.keys(m).length && !m.neutral) m.neutral = Object.values(m)[0];
          pj.imagenes = m;
        }
        if (p.fondoClave !== undefined) { const x = hex(p.fondoClave, `${r} («${id}»): fondoClave`, er); if (x) pj.fondoClave = x; }
        if (p.tolerancia !== undefined) { const n = Number(p.tolerancia); if (!(n >= 0 && n <= 150)) er.push(`${r} («${id}»): tolerancia debe estar entre 0 y 150.`); else pj.tolerancia = n; }
        if (typeof p.apariencia === "string") pj.apariencia = p.apariencia.slice(0, 200);
      }
      const voz = validarVoz(p.voz, `${r} («${id}»)`, er); if (voz) pj.voz = voz;
      if (p.luz !== undefined) { const lx = hex(p.luz, `${r} («${id}»): luz`, er); if (lx) pj.luz = lx; }
      if (p.ancla !== undefined) { if (!Array.isArray(p.ancla) || p.ancla.length < 2 || p.ancla.length > 3 || p.ancla.some(x => typeof x !== "string" || !x.trim())) er.push(`${r} («${id}»): «ancla» es la silueta del personaje: una lista de 2 o 3 rasgos fijos (por ejemplo ["trenzas bicolor", "chaqueta negra"]).`); else pj.ancla = p.ancla.map(x => String(x).trim().slice(0, 40)); }
      h.personajes.push(pj);
    });
  }
  if (!Array.isArray(raw.escenarios) || !raw.escenarios.length) er.push("historia.escenarios: hace falta al menos un escenario {id, fondo, luz?}.");
  else {
    if (raw.escenarios.length > HISTORIA_MAX_ESCENARIOS) er.push(`historia.escenarios: hay ${raw.escenarios.length} y el máximo es ${HISTORIA_MAX_ESCENARIOS}.`);
    raw.escenarios.slice(0, HISTORIA_MAX_ESCENARIOS).forEach((e, i) => {
      const r = `historia.escenarios[${i + 1}]`;
      if (!isObj(e)) { er.push(`${r}: debe ser un objeto {id, fondo, luz?}.`); return; }
      const id = String(e.id ?? "");
      if (!ID.test(id)) { er.push(`${r}: «id» debe ser una palabra corta sin espacios, por ejemplo "cafe".`); return; }
      if (h.escenarios.some(x => x.id === id)) { er.push(`${r}: el id «${id}» está repetido.`); return; }
      const fondo = typeof e.fondo === "string" ? e.fondo : isObj(e.fondo) ? String(e.fondo.tipo ?? "") : "";
      if (!(FONDOS_ESCENARIO as readonly string[]).includes(fondo)) { er.push(`${r} («${id}»): «fondo» debe ser uno de: ${FONDOS_ESCENARIO.join(", ")} (llegó «${fondo}»).`); return; }
      const es: Escenario = { id, fondo: fondo as "interior" }, src = isObj(e.fondo) ? e.fondo : e;
      if (src.colores !== undefined) { if (!Array.isArray(src.colores) || src.colores.length < 1 || src.colores.length > 3) er.push(`${r} («${id}»): «colores» debe ser una lista de 1 a 3 colores hexadecimales.`); else { const cs = src.colores.map((c, k) => hex(c, `${r} («${id}»): colores[${k + 1}]`, er)).filter((c): c is string => !!c); if (cs.length === src.colores.length) es.colores = cs; } }
      if (fondo === "imagen") { if (typeof src.imagen !== "string" || !IMG_EXT.includes(path.extname(src.imagen).toLowerCase())) er.push(`${r} («${id}»): un fondo de tipo imagen necesita «imagen» (la ruta de una imagen tuya).`); else es.imagen = src.imagen; }
      if (src.patron !== undefined) es.patron = String(src.patron);
      if (e.luz !== undefined) { if (!(LUCES as readonly string[]).includes(String(e.luz))) er.push(`${r} («${id}»): «luz» debe ser una de: ${LUCES.join(", ")}.`); else es.luz = e.luz as "dia"; }
      h.escenarios.push(es);
    });
  }
  if (raw.globos !== undefined) { if (!["si", "no", "auto"].includes(String(raw.globos))) er.push("historia.globos debe ser si, no o auto (auto = globos solo cuando no hay voz)."); else h.globos = raw.globos as "si"; }
  if (raw.narrador !== undefined) { if (!isObj(raw.narrador)) er.push("historia.narrador debe ser {voz?}."); else { const v = validarVoz(raw.narrador.voz, "historia.narrador", er); h.narrador = v ? { voz: v } : {}; } }
  void av;
  return h;
}

/** Valida los datos de una escena de historia contra el elenco y los lugares del guion. */
export function validarDatosHistoria(raw: unknown, h: Historia | undefined, ruta: string, er: string[], av: string[]): DatosEscena | undefined {
  if (!h) { er.push(`${ruta}: el formato «historia» necesita «historia» en el guion ({personajes, escenarios}).`); return undefined; }
  if (!isObj(raw)) { er.push(`${ruta} («historia»): faltan los «datos» {escenario, camara?, luz?, acciones}.`); return undefined; }
  const d: DatosEscena = { escenario: "", acciones: [] };
  const es = String(raw.escenario ?? "");
  if (!h.escenarios.some(x => x.id === es)) er.push(`${ruta}: el escenario «${es}» no existe. Los que hay: ${h.escenarios.map(x => x.id).join(", ")}.`); else d.escenario = es;
  if (raw.camara !== undefined) { if (!(CAMARAS_HISTORIA as readonly string[]).includes(String(raw.camara))) er.push(`${ruta}: la cámara debe ser una de: ${CAMARAS_HISTORIA.join(", ")} (llegó «${String(raw.camara)}»).`); else d.camara = String(raw.camara); }
  if (raw.luz !== undefined) { if (!(LUCES as readonly string[]).includes(String(raw.luz))) er.push(`${ruta}: la luz debe ser una de: ${LUCES.join(", ")}.`); else d.luz = String(raw.luz); }
  if (raw.musica !== undefined) av.push(`${ruta}: la música por escena no se usa; suena la música del guion (audio.musica).`);
  if (!Array.isArray(raw.acciones) || !raw.acciones.length) { er.push(`${ruta}: «acciones» debe ser una lista con al menos una acción (por ejemplo {quien:"lola", dice:"Hola"}).`); return d; }
  if (raw.acciones.length > HISTORIA_MAX_ACCIONES) { er.push(`${ruta}: hay ${raw.acciones.length} acciones y el máximo por escena es ${HISTORIA_MAX_ACCIONES}.`); }
  const ids = h.personajes.map(p => p.id), enEscena = new Set<string>();
  raw.acciones.slice(0, HISTORIA_MAX_ACCIONES).forEach((a, i) => {
    const r = `${ruta}, acción ${i + 1}`;
    if (!isObj(a)) { er.push(`${r}: debe ser un objeto como {quien, dice} o {pausa}.`); return; }
    const x: Accion = {};
    if (a.narrador !== undefined && a.narrador !== false) x.narrador = true;
    if (a.quien !== undefined) {
      if (!ids.includes(String(a.quien))) { er.push(`${r}: «quien» («${String(a.quien)}») no está en el elenco. Los que hay: ${ids.join(", ")}.`); return; }
      x.quien = String(a.quien);
    }
    const llaves = ["dice", "expresion", "gesto", "entra", "sale", "mueve", "pausa", "titulo", "sfx", "camara"].filter(k => a[k] !== undefined);
    if (a.hacia !== undefined) { if (!ids.includes(String(a.hacia)) || String(a.hacia) === String(a.quien)) { er.push(`${r}: «hacia» debe ser OTRO personaje del elenco (${ids.join(", ")}).`); return; } x.hacia = String(a.hacia); }
    if (a.reaccion !== undefined) { if (!(REACCIONES as readonly string[]).includes(String(a.reaccion))) { er.push(`${r}: la reacción debe ser una de: ${REACCIONES.join(", ")}.`); return; } if (!x.hacia) { er.push(`${r}: «reaccion» necesita «hacia» (quién reacciona).`); return; } x.reaccion = String(a.reaccion); }
    if (a.detencion !== undefined) { const n = Number(a.detencion); if (!(n >= 0 && n <= 12)) { er.push(`${r}: «detencion» son cuadros, de 0 a 12.`); return; } x.detencion = Math.round(n); }
    if (!x.quien && !x.narrador && a.pausa === undefined && a.titulo === undefined) { er.push(`${r}: dime quién actúa («quien») o usa «narrador», «pausa» o «titulo».`); return; }
    if (a.dice !== undefined) {
      const t = sinRotuloDeHablante(String(a.dice).replace(/\s+/g, " ").trim());
      if (!t) { er.push(`${r}: «dice» está vacío.`); return; }
      if (t.length > 300) er.push(`${r}: el diálogo supera 300 caracteres. Reescribe o divide la intervención con frases completas; no se recorta.`);
      x.dice = t;
      if (!x.quien && !x.narrador) { er.push(`${r}: «dice» necesita «quien» o «narrador».`); return; }
    }
    if (a.expresion !== undefined) { if (!(EXPRESIONES as readonly string[]).includes(String(a.expresion))) { er.push(`${r}: la expresión debe ser una de: ${EXPRESIONES.join(", ")} (llegó «${String(a.expresion)}»).`); return; } x.expresion = String(a.expresion); if (!x.quien) { er.push(`${r}: «expresion» necesita «quien».`); return; } }
    if (a.gesto !== undefined) { if (!(GESTOS as readonly string[]).includes(String(a.gesto))) { er.push(`${r}: el gesto debe ser uno de: ${GESTOS.join(", ")} (llegó «${String(a.gesto)}»).`); return; } x.gesto = String(a.gesto); if (!x.quien) { er.push(`${r}: «gesto» necesita «quien».`); return; } }
    const pos = (k: "entra" | "mueve" | "desde" | "sale", v: unknown, extra: string[] = []): string | undefined => {
      const s = typeof v === "number" ? String(v) : String(v);
      if (v === true && k === "entra") return "auto";
      if (Object.keys(POSICIONES).includes(s) || extra.includes(s) || (typeof v === "number" && v >= 0 && v <= 1) || (/^\d*\.?\d+$/.test(s) && +s >= 0 && +s <= 1)) return s;
      er.push(`${r}: «${k}» debe ser una de: ${[...Object.keys(POSICIONES), ...extra].join(", ")} o un número de 0 a 1 (llegó «${s}»).`); return undefined;
    };
    if (a.entra !== undefined) { const p = pos("entra", a.entra); if (!p) return; x.entra = p; if (!x.quien) { er.push(`${r}: «entra» necesita «quien».`); return; } if (enEscena.has(x.quien)) av.push(`${r}: «${x.quien}» ya estaba en escena.`); enEscena.add(x.quien); if (a.desde !== undefined) { const dd = pos("desde", a.desde, ["izq", "der"]); if (dd) x.desde = dd; } }
    if (a.sale !== undefined) { const p = a.sale === true ? "auto" : pos("sale", a.sale, ["izq", "der"]); if (!p) return; x.sale = p; if (!x.quien) { er.push(`${r}: «sale» necesita «quien».`); return; } }
    if (a.mueve !== undefined) { const p = pos("mueve", a.mueve); if (!p) return; x.mueve = p; if (!x.quien) { er.push(`${r}: «mueve» necesita «quien».`); return; } }
    if (x.quien && !enEscena.has(x.quien)) enEscena.add(x.quien);
    if (a.pausa !== undefined) { const n = Number(a.pausa); if (!(n >= 0.2 && n <= 10)) { er.push(`${r}: «pausa» debe estar entre 0,2 y 10 segundos.`); return; } x.pausa = n; }
    if (a.titulo !== undefined) { x.titulo = String(a.titulo).slice(0, 60); if (a.texto !== undefined) x.texto = String(a.texto).slice(0, 120); }
    if (a.camara !== undefined) { if (!(CAMARAS_HISTORIA as readonly string[]).includes(String(a.camara))) { er.push(`${r}: la cámara debe ser una de: ${CAMARAS_HISTORIA.join(", ")} (llegó «${String(a.camara)}»).`); return; } x.camara = String(a.camara); }
    if (a.sfx !== undefined) { if (typeof a.sfx !== "string" || ![".wav", ".mp3", ".m4a", ".ogg", ".opus", ".aac", ".flac"].includes(path.extname(a.sfx).toLowerCase())) { er.push(`${r}: «sfx» debe ser la ruta de un audio tuyo (wav, mp3, m4a, ogg…).`); return; } x.sfx = a.sfx; }
    if (!llaves.length && !x.narrador) { er.push(`${r}: la acción no hace nada. Usa dice, expresion, gesto, entra, sale, mueve, pausa o titulo.`); return; }
    d.acciones.push(x);
  });
  return d;
}

// ---------------------------------------------------------------- línea de tiempo de una escena de historia
export interface HabCompilada { t0: number; t1: number; quien: string | null; texto: string; vozIdx: number; vozAt: number; vozSeg: number }
export interface HistoriaCompilada {
  dur: number; escenario: string; camara: string; luz: string;
  /** Posición (0..1 del ancho de la escena) por personaje: tramos {t0, x0, t1, x1}; fuera de un tramo se queda en el último x. */
  tray: Record<string, Array<{ t0: number; t1: number; x0: number; x1: number; modo: "entra" | "sale" | "mueve" | "fija" }>>;
  vis: Record<string, Array<[number, number]>>;
  exp: Record<string, Array<{ t: number; e: string }>>;
  ges: Array<{ t0: number; t1: number; quien: string; g: string; hacia?: string; contacto?: number; detencion?: number }>;
  /** Plano de cada personaje (f = en el fondo), por cambios. */
  plano: Record<string, Array<{ t: number; f: boolean }>>;
  /** Lo que el motor corrigió solo (personajes encimados que se reubicaron, por ejemplo). */
  notas: string[];
  hab: HabCompilada[];
  cam: Array<{ t0: number; t1: number; tipo: string; quien: string | null }>;
  tit: Array<{ t0: number; t1: number; titulo: string; texto?: string; /** Cartel compacto arriba, sin velo (el dato de la escena en el títere de respaldo). */ cartel?: boolean }>;
  sfx: Array<{ t: number; archivo: string }>;
  /** Hacia dónde mira cada personaje en cada momento (+1 derecha, −1 izquierda), por cambios. */
  mira: Record<string, Array<{ t: number; d: 1 | -1 }>>;
  frases: Array<{ texto: string; at: number; dur: number; quien: string | null }>;
}
/** Lugar de la escena (0..1) o, con izq/der en `desde` y `sale`, fuera de pantalla por ese lado. */
const fuera = (v: string | undefined, def: number): number => (v === "izq" ? -0.25 : v === "der" ? 1.25 : posX(v, def));
const posX = (v: string | undefined, def: number): number => { if (v === undefined || v === "auto") return def; if (v in POSICIONES) return POSICIONES[v]; if (v === "izq") return -0.25; if (v === "der") return 1.25; const n = Number(v); return Number.isFinite(n) ? n : def; };
/**
 * (2026-11-29): «Narrador»/«Narración» nunca es personaje ni rótulo. El animatic armaba `dice = "Narrador: <línea>"` y ese prefijo salía en el globo y en el
 * subtítulo de las escenas de respaldo. Quita el rótulo de hablante al inicio de una línea (narrador, narradora, narración, voz en off, locutor/a) y,
 * si se pasan, los nombres del reparto. Se aplica en el origen (animatic, biblia) y en cada punto de uso (líneas de voz, subtítulos, TTS).
 */
const ROTULO_NARRADOR = /^\s*(?:\*+\s*)?(?:el\s+|la\s+)?(?:narrador[ae]?|narraci[oó]n|voz\s+en\s+off|voz\s+off|locutor[ae]?|narrator|voiceover|voice-over)\s*(?:\*+\s*)?[:：]\s*(?:\*+\s*)?/iu;
export function sinRotuloDeHablante(texto: string, nombres: readonly string[] = []): string {
  let t = String(texto ?? "");
  for (let i = 0; i < 3; i++) {
    const antes = t;
    t = t.replace(ROTULO_NARRADOR, "");
    for (const n of nombres) if (n && n.trim()) t = t.replace(new RegExp(`^\\s*${n.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[:：]\\s*`, "iu"), "");
    if (t === antes) break;
  }
  return t.trim();
}
/** Cuántas líneas con voz tiene la escena (en orden de aparición: las que se narran). */
export const lineasDeEscena = (d: DatosEscena): Array<{ texto: string; quien: string | null }> => d.acciones.filter(a => a.dice).map(a => ({ texto: sinRotuloDeHablante(a.dice as string), quien: a.narrador && !a.quien ? null : (a.quien ?? null) }));

/**
 * Calcula cuándo ocurre cada acción. `vozSeg`: duración real del audio de cada línea (en orden); sin él se estima lo que se tarda en leer.
 * `vozBase`: índice de la primera línea de esta escena entre todas las del guion (para ligar cada línea con su audio).
 */
export function compilarEscenaHistoria(d: DatosEscena, h: Historia, o: { vozSeg?: number[]; vozBase?: number; escenaIni?: number; aspecto?: string } = {}): HistoriaCompilada {
  const SEP = separacionMin(o.aspecto);
  const esc = h.escenarios.find(x => x.id === d.escenario);
  const c: HistoriaCompilada = { dur: 0, escenario: d.escenario, camara: d.camara ?? "plano-general", luz: d.luz ?? esc?.luz ?? "dia", tray: {}, vis: {}, exp: {}, ges: [], hab: [], cam: [], tit: [], sfx: [], mira: {}, frases: [], plano: {}, notas: [] };
  const primera = new Map<string, Accion>();
  for (const a of d.acciones) if (a.quien && !primera.has(a.quien)) primera.set(a.quien, a);
  const iniciales = [...primera.entries()].filter(([, a]) => a.entra === undefined).map(([q]) => q);
  const slot = (i: number, n: number) => (n === 1 ? 0.5 : 0.2 + (0.6 * i) / (n - 1));
  const x: Record<string, number> = {}, visDesde: Record<string, number | null> = {};
  iniciales.forEach((q, i) => { x[q] = slot(i, iniciales.length); visDesde[q] = 0; c.tray[q] = [{ t0: 0, t1: 0, x0: x[q], x1: x[q], modo: "fija" }]; c.vis[q] = []; c.mira[q] = [{ t: 0, d: x[q] < 0.5 ? 1 : -1 }]; });
  for (const q of primera.keys()) { if (!c.tray[q]) { c.tray[q] = []; c.vis[q] = []; visDesde[q] = null; c.mira[q] = []; } c.exp[q] = []; c.plano[q] = []; }
  const fondoDe: Record<string, boolean> = {};
  /** Un personaje nunca queda encima de otro: si el puesto pedido está a menos de SEPARACION_MIN de alguien del mismo plano, va al puesto libre más cercano (y se anota). */
  const colocar = (q: string, dest: number, fondo: boolean): number => {
    if (dest < 0 || dest > 1) return dest;
    const otros = Object.keys(x).filter(o => o !== q && visDesde[o] !== null && visDesde[o] !== undefined && !!fondoDe[o] === fondo);
    const libre = (v: number) => otros.every(o => Math.abs(x[o] - v) >= SEP - 1e-9);
    if (libre(dest)) return dest;
    const quien = otros.find(o => Math.abs(x[o] - dest) < SEP - 1e-9) as string;
    const lado = dest > x[quien] ? 1 : dest < x[quien] ? -1 : x[quien] < 0.5 ? 1 : -1;          // se aparta hacia el lado en que ya iba (o hacia donde hay más lugar)
    const cand = Array.from({ length: 41 }, (_, i) => 0.1 + i * 0.02).filter(libre).sort((a, b) => Math.abs(a - dest) - Math.abs(b - dest) || lado * (b - a))[0];
    if (cand === undefined) { c.notas.push(`«${q}» queda muy cerca de «${quien}» y no hay un puesto libre: usa un plano de fondo («fondo-izq», «fondo», «fondo-der») o saca a alguien de la escena.`); return dest; }
    c.notas.push(`«${q}» iba a quedar encima de «${quien}» (puesto ${Math.round(dest * 100)} %); el motor lo movió al puesto ${Math.round(cand * 100)} %.`);
    return cand;
  };
  let t = 0, vi = o.vozBase ?? 0, voz = 0, ultimo: string | null = null;
  const mira = (q: string, tt: number, dir: 1 | -1) => { const m = c.mira[q]; if (!m.length || m[m.length - 1].d !== dir) m.push({ t: tt, d: dir }); };
  for (const a of d.acciones) {
    const q = a.quien, ini = t;
    let mov = 0;
    if (q && a.entra !== undefined) {
      const fd = esFondo(a.entra); fondoDe[q] = fd; c.plano[q].push({ t, f: fd });
      const dest = colocar(q, posX(a.entra, x[q] ?? 0.5), fd), desde = a.desde !== undefined ? fuera(a.desde, dest < 0.5 ? -0.25 : 1.25) : dest < 0.5 ? -0.25 : 1.25;
      mov = Math.max(0.6, Math.abs(dest - desde) * 1.6); c.tray[q].push({ t0: t, t1: t + mov, x0: desde, x1: dest, modo: "entra" }); x[q] = dest; visDesde[q] = t; mira(q, t, dest >= desde ? 1 : -1);
    } else if (q && a.sale !== undefined) {
      const dest = a.sale === "auto" ? ((x[q] ?? 0.5) < 0.5 ? -0.25 : 1.25) : fuera(a.sale, 1.25), ex = x[q] ?? 0.5;
      mov = Math.max(0.6, Math.abs(dest - ex) * 1.6); c.tray[q].push({ t0: t, t1: t + mov, x0: ex, x1: dest, modo: "sale" }); mira(q, t, dest >= ex ? 1 : -1);
      if (visDesde[q] !== null && visDesde[q] !== undefined) c.vis[q].push([visDesde[q] as number, t + mov]); visDesde[q] = null; x[q] = dest;
    } else if (q && a.mueve !== undefined) {
      const fd2 = esFondo(a.mueve); fondoDe[q] = fd2; c.plano[q].push({ t, f: fd2 });
      const dest = colocar(q, posX(a.mueve, x[q] ?? 0.5), fd2), ex = x[q] ?? 0.5;
      mov = Math.max(0.5, Math.abs(dest - ex) * 1.6); c.tray[q].push({ t0: t, t1: t + mov, x0: ex, x1: dest, modo: "mueve" }); mira(q, t, dest >= ex ? 1 : -1); x[q] = dest;
    }
    let cuerpo = 0;
    const tHab = t + mov;
    if (q && a.expresion) c.exp[q].push({ t: tHab, e: a.expresion });
    if (a.dice) {
      const k = voz++, vz = o.vozSeg?.[k] ?? lecturaSeg(a.dice), vi0 = vi++;
      const ini2 = tHab + PAUSA_VOZ_INICIO;
      c.hab.push({ t0: ini2, t1: ini2 + vz, quien: a.narrador && !q ? null : (q ?? null), texto: sinRotuloDeHablante(a.dice), vozIdx: vi0, vozAt: (o.escenaIni ?? 0) + ini2, vozSeg: vz });
      cuerpo = PAUSA_VOZ_INICIO + vz + COLA_ACCION;
      if (q) { ultimo = q; for (const otro of Object.keys(c.mira)) if (otro !== q && (x[otro] !== undefined) && x[q] !== undefined) mira(otro, ini2, x[q] >= x[otro] ? 1 : -1); if (x[q] !== undefined) { const m = c.mira[q]; if (!m.length) m.push({ t: ini2, d: 1 }); } }
    } else if (a.titulo !== undefined) {
      // cartel: TITULO_SEG en la línea de tiempo; con «pausa» ≥ 0,8 dura eso; con «pausa» < 0,8 va EN PARALELO (no consume tiempo: lo que sigue ocurre mientras se lee)
      const paralelo = a.pausa !== undefined && a.pausa < 0.8, d = a.pausa !== undefined && !paralelo ? Math.min(TITULO_SEG, a.pausa) : TITULO_SEG;
      // en paralelo queda como cartel compacto ARRIBA toda la escena (sin velo: no tapa a los personajes); el cartel normal es la tarjeta a pantalla completa
      cuerpo = paralelo ? 0 : d; c.tit.push({ t0: tHab, t1: paralelo ? tHab + 600 : tHab + d, titulo: a.titulo, ...(a.texto ? { texto: a.texto } : {}), ...(paralelo ? { cartel: true } : {}) });
    }
    else if (a.pausa !== undefined) cuerpo = a.pausa;
    else if (!mov) cuerpo = a.gesto || a.expresion ? REACCION_SEG : 0.6;
    const ga = a.gesto ? GESTOS_ACCION[a.gesto] : undefined;
    if (q && a.gesto && ga) {
      const hold = a.detencion !== undefined ? a.detencion : a.gesto === "lanzar" || a.gesto === "golpear" ? DETENCION_CUADROS : 0, extraT = hold / 30;
      if (!a.dice && !a.titulo && a.pausa === undefined) cuerpo = Math.max(cuerpo, ga.dur + extraT);
      const g0 = tHab, ct = g0 + ga.contacto;
      c.ges.push({ t0: g0, t1: g0 + Math.max(ga.dur + extraT, cuerpo), quien: q, g: a.gesto, ...(a.hacia ? { hacia: a.hacia } : {}), contacto: ct, detencion: hold });
      if (a.hacia && x[a.hacia] !== undefined && visDesde[a.hacia] !== null && visDesde[a.hacia] !== undefined) {
        mira(q, g0, x[a.hacia] >= (x[q] ?? 0.5) ? 1 : -1); mira(a.hacia, g0, (x[q] ?? 0.5) >= x[a.hacia] ? 1 : -1);
        if (a.reaccion) { const gr = GESTOS_ACCION[a.reaccion], r0 = ct - gr.contacto; c.ges.push({ t0: r0, t1: r0 + gr.dur, quien: a.hacia, g: a.reaccion, hacia: q, contacto: ct, detencion: 0 }); }
      }
    }
    else if (q && a.gesto) c.ges.push({ t0: tHab, t1: tHab + Math.max(1.0, cuerpo || 1.0), quien: q, g: a.gesto });
    const fin = t + mov + cuerpo;
    c.cam.push({ t0: ini, t1: fin, tipo: a.camara ?? c.camara, quien: a.dice && q ? q : (a.dice ? null : (q ?? ultimo)) });
    if (a.sfx) c.sfx.push({ t: ini, archivo: a.sfx });
    t = fin;
  }
  for (const q of Object.keys(visDesde)) if (visDesde[q] !== null && visDesde[q] !== undefined) c.vis[q].push([visDesde[q] as number, t + SALIDA_SEG]);
  c.dur = Math.round((t + SALIDA_SEG) * 1000) / 1000;
  c.hab.forEach(hb => { hb.t0 = Math.round(hb.t0 * 1000) / 1000; hb.t1 = Math.round(hb.t1 * 1000) / 1000; hb.vozAt = Math.round(hb.vozAt * 1000) / 1000; });
  void esc;
  return c;
}

/** El elenco de muestra del formato «historia» (la galería y las pruebas dibujan el formato con esto, igual que los demás formatos usan sus datos de muestra). */
export const HISTORIA_MUESTRA: Historia = {
  personajes: [{ id: "lola", nombre: "Lola", tipo: "vector", apariencia: { cuerpo: "redondo", color: "#e4572e", pelo: "corto", colorPelo: "#3b2a20", accesorio: "gafas" } }, { id: "tomas", nombre: "Tomás", tipo: "vector", apariencia: { cuerpo: "anguloso", color: "#2e86ab", accesorio: "corbata" } }],
  escenarios: [{ id: "cafe", fondo: "interior", luz: "calido" }],
};

/** Texto del formato «historia» generado de las constantes y validadores reales (expresiones, gestos, cámaras, escenarios, luces, apariencia). */
export function docHistoria(): string {
  return [
    "## HISTORIA CON PERSONAJES (guion.historia + escenas con formato «historia»)",
    `guion.historia = {personajes:[{id, nombre, tipo:"${TIPOS_PERSONAJE.join("|")}", apariencia, voz?:{conexion?, voz?, velocidad? -10..10}}] (máx. ${HISTORIA_MAX_PERSONAJES}), escenarios:[{id, fondo, luz?}] (máx. ${HISTORIA_MAX_ESCENARIOS}), globos?:"si|no|auto"}. ids cortos sin espacios.`,
    `Personaje 3d: {tipo:"3d", modelo:"${MODELOS_3D.join("|")}"} (los modelos que ya trae Pradera; hablan con rebote y se animan con sus clips: camina, saluda = saludar, celebra = saltar; sin expresiones de cara). Personaje vector (títere 2D): apariencia {cuerpo:${CUERPOS.join("|")}, color #hex, piel #hex, pelo:${PELOS.join("|")}, colorPelo, accesorio:${ACCESORIOS.join("|")}, colorAccesorio, altura 0,7-1,4, ancho 0,7-1,4}. Personaje imagen: imagenes:{neutral:"ruta", ${EXPRESIONES.slice(1).join(", ")}?} con fondo liso (fondoClave?, tolerancia?). Sin sincronía de labios: la boca del vector se mueve por la amplitud del audio.`,
    `Escenario: fondo ${FONDOS_ESCENARIO.join("|")} (los de código: ${ESCENARIOS_CODIGO.join(", ")}; «imagen» pide una imagen que se genera aparte), luz ${LUCES.join("|")} (día/atardecer/noche/tenso/cálido: tinte, viñeta, sombra y luz de contorno).`,
    `Escena: {"formato":"historia","datos":{"escenario":"<id>","camara"?:"${CAMARAS_HISTORIA.join("|")}","luz"?,"acciones":[…]},"transicion"?:{"tipo":"…"}} (máx. ${HISTORIA_MAX_ESCENAS} escenas y ${HISTORIA_MAX_ACCIONES} acciones por escena). Acciones EN ORDEN:`,
    `  {quien, dice, expresion?:${EXPRESIONES.join("|")}, gesto?:${GESTOS.join("|")}, camara?} · {quien, entra:<pos>, desde?:izq|der} · {quien, sale:izq|der} · {quien, mueve:<pos>} · {narrador:true, dice} · {pausa:segundos} · {titulo, texto?}. <pos> = ${Object.keys(POSICIONES).join("|")} o un número 0-1.`,
    `Acciones de ACCIÓN (con reglas de animación: anticipación, trayectoria en arco, solape, estirar y encoger, detención de ${DETENCION_CUADROS} cuadros en el contacto, estela): gesto ${Object.keys(GESTOS_ACCION).join(" | ")}; {quien, gesto:"lanzar"|"golpear", hacia:"<otro personaje>", reaccion?:"atrapar"|"esquivar", detencion?: 0-12 cuadros}. El objeto, la chispa y la onda salen solos. Puestos extra: fondo-izq, fondo, fondo-der (plano de atrás). Si dos personajes quedan en el mismo lugar el motor los separa y lo anota. Personaje: luz? (color de su luz propia), ancla? (2 o 3 rasgos fijos).`,
    "Cada línea «dice» dura lo que dura su audio (o su lectura). Un personaje que no entra con «entra» ya está en escena desde el principio. Un buen diálogo es corto: 6 a 16 palabras por línea; alterna personajes, cambia la expresión con la emoción y usa la cámara con intención (primer-plano en lo importante, plano-general para ubicar).",
  ].join("\n");
}

