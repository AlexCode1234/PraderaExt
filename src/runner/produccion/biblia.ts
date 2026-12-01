import { erroresDeVoz } from "./guionVeraz";
import { GENEROS_MUSICA, ESTILOS_VISUALES, type EstiloVisual } from "../guion";
import { PALABRAS_POR_SEG } from "../leccionesDirector";
import { ESCENARIOS_CODIGO, LUCES, ID as ID_HISTORIA, HISTORIA_MAX_PERSONAJES, sinRotuloDeHablante } from "../historia";
import { numerosDe } from "../directorRoles";
import { fallasDeNombres, fallasDeBeatEnVoz } from "./sinMeta";
import { redactarFalla, type Falla } from "../veredicto";
import { ACCION_FISICA, CAMPO_SONIDO_MAX, esInglesSonido } from "../sonido";

/**
 * BIBLIA DEL EPISODIO (`pradera.biblia/1`, 2026-11-21). Un JSON versionado que cinco directores llenan EN CADENA: cada uno lee la biblia acumulada y
 * entrega SU sección (historia → escenas → arte → cámara → sonido). Cada sección tiene un validador determinista con mensajes en español: el motor
 * nunca deja pasar una sección que no se puede filmar (sujetos que no están en el reparto, cifras que no están en el dossier, técnicas no disponibles…).
 * Diseño: ver docs/ (pipeline de producción de video, fase 1).
 */
export const FORMATO_BIBLIA = "pradera.biblia/1";
export const DIRECTORES = ["historia", "escenas", "arte", "camara", "sonido"] as const;
export type Director = (typeof DIRECTORES)[number];
export const NOMBRE_DIRECTOR: Record<Director, string> = { historia: "Director de historia", escenas: "Director de escenas (storyboard)", arte: "Director de arte", camara: "Director de cámara e iluminación", sonido: "Director de sonido y música" };

export const BEATS_ESCENA = ["gancho", "desarrollo", "giro", "cierre"] as const;
export const TIPOS_REPARTO = ["personaje", "objeto"] as const;
export const ESTILOS_ARTE = ["2d", "3d", "mezcla"] as const;
/** Técnica por elemento: código (motor de Pradera), kit (piezas/rigs de la biblioteca), imagen local (FLUX), clip local (Wan), modelo 3D, collage (recortes de papel y fotos en stop-motion, PK.collage) y
 *  remotion (2026-11-22): la escena ENTERA la dibuja el estudio Remotion (React) y entra al montaje como clip; gana en tipografía cinética, UI y datos. */
export const TECNICAS = ["codigo", "kit", "imagen-local", "clip-local", "3d", "collage", "remotion"] as const;
export type Tecnica = (typeof TECNICAS)[number];
/** Topes por episodio de lo que gasta GPU (cola única): cada imagen ~1 min, cada clip varios. */
export const MAX_IMAGEN_LOCAL = 3, MAX_CLIP_LOCAL = 2;
/** Escenas Remotion por episodio: cada una es un render de CPU (~30-90 s) en una cola única. */
export const MAX_REMOTION = 4;
export const PLANOS = ["general", "medio", "primer-plano", "detalle", "cenital", "contrapicado"] as const;
export const LENTES = ["gran-angular", "normal", "tele"] as const;
export const MOVIMIENTOS = ["fijo", "acercar", "alejar", "paneo", "seguimiento", "sacudida"] as const;
export const DIRECCIONES_LUZ = ["frontal", "lateral", "contraluz", "cenital", "abajo"] as const;
export const SOMBRAS = ["duras", "suaves", "sin"] as const;
export const TEMPERATURAS = ["calida", "fria", "neutra"] as const;
export const ENERGIAS = ["baja", "media", "alta"] as const;
export const ESCENAS_MIN = 3, ESCENAS_MAX = 10, ESCENA_DUR_MIN = 1.5, ESCENA_DUR_MAX = 12;
/** Ritmo del autor: de 7 a 10 escenas por MINUTO de locución real (2026-11-28: 8 escenas en 35 s = 13,6 por minuto, porque se planificó para 42 s). */
export const ESCENAS_POR_MINUTO_MAX = 10;
/** Respiro entre líneas de locución que deja el montaje (guion.ts: ENTRADA_LOCUCION + RESPIRO_LOCUCION). */
export const RESPIRO_ENTRE_LINEAS = 0.4;
/** Desde cuántos segundos de locución estimada se exige el ritmo por minuto (las piezas muy cortas no son un reel). */
export const LOCUCION_MIN_RITMO = 24;
/** Palabras por segundo que caben en la voz de una escena (2,4 de lectura + holgura). */
/** Ritmo de la voz provisional (el mismo del Director de video) y lo que el motor suma por escena al dibujar una línea (entrada 0,2 + cola 0,35 + salida 0,4 s). */
export const PALABRAS_SEG_ESCENA = PALABRAS_POR_SEG, MARGEN_VOZ_ESCENA = 0.95;
/** Segundos que necesita la voz de una escena (voz provisional + margen del motor). */
/** Segundos de locución REAL estimados (palabras al ritmo de la voz + respiro entre líneas, sin el margen de planificación): con eso se cuentan las escenas por minuto. */
export const locucionEstimada = (textos: string[], ritmo = PALABRAS_SEG_ESCENA): number => Math.round(textos.reduce((a, t) => a + palabras(t) / ritmo + RESPIRO_ENTRE_LINEAS, 0) * 10) / 10;
/** Máximo de escenas para una locución de «seg» segundos (nunca menos que ESCENAS_MIN). */
export const maxEscenasPorLocucion = (seg: number): number => Math.max(ESCENAS_MIN, Math.floor(ESCENAS_POR_MINUTO_MAX * seg / 60 + 1e-9));
export const segundosNecesarios = (texto: string, ritmo = PALABRAS_SEG_ESCENA): number => Math.round((palabras(texto) / ritmo + MARGEN_VOZ_ESCENA) * 10) / 10;
/** Tolerancia del validador sobre la duración de la escena (s). */
export const HOLGURA_VOZ_ESCENA = 0.3;
/**
 * (Bruno 2026-11-28: el Director de escenas fue rechazado 7 veces por «la voz necesita X s y la escena dura Y s»): el validador mide la serie TuCanal a
 * 2,1 palabras por segundo, pero la regla de sistema le decía 2,4 y nadie le daba el tope por duración. UNA sola fuente para el ritmo y el tope de palabras,
 * que usan el validador y el pedido del director.
 */
export const ritmoVozDe = (serie?: string): number => (serie === "homura-noticias" ? 2.1 : PALABRAS_SEG_ESCENA);
/** Máximo de palabras de voz que caben en una escena de `duracion` segundos (la misma cuenta que valida `segundosNecesarios`). */
export const palabrasMaximas = (duracion: number, ritmo: number): number => { let n = 1; while (n < 400 && Math.round(((n + 1) / ritmo + MARGEN_VOZ_ESCENA) * 10) / 10 <= duracion + HOLGURA_VOZ_ESCENA) n++; return n; };
/** La tabla que recibe el Director de escenas: «3 s → 5 palabras · 4 s → …». */
export const tablaTopesDeVoz = (ritmo: number): string => Array.from({ length: ESCENA_DUR_MAX - 1 }, (_, i) => i + 2).map(d => `${d} s → ${palabrasMaximas(d, ritmo)} palabras`).join(" · ");

// ---------------------------------------------------------------- tipos
export interface Afirmacion { texto: string; fuentes: number[] }
export interface MiembroReparto { id: string; nombre: string; tipo: (typeof TIPOS_REPARTO)[number]; rol: string; descripcion: string }
export interface SeccionHistoria { logline: string; tesis: { texto: string; fuentes: number[] }; gancho: string; arco: { inicio: string; giro: string; cierre: string }; reparto: MiembroReparto[]; afirmaciones: Afirmacion[] }
export interface EscenaBiblia { n: number; beat: (typeof BEATS_ESCENA)[number]; duracion: number; lugar: string; sujetos: string[]; accion: string; interaccion: string; enlaceSalida?: { sujeto: string; estado: string }; voz: { quien: string; texto: string } }
export interface SeccionEscenas { escenas: EscenaBiblia[] }
export interface PersonajeArte { id: string; diseno: string; ancla: string[]; color: string; /** Id de un personaje de la biblioteca (`pradera.personaje/1`) que se reutiliza. */ biblioteca?: string }
export interface ElementoTecnica { elemento: string; tecnica: Tecnica; motivo: string }
export interface SeccionArte { estilo: (typeof ESTILOS_ARTE)[number]; /** Estilo visual global (opcional): «limpio» = diorama de cartulina del kit (PK.limpio) con subtítulos en tarjetas. */ visual?: EstiloVisual; paleta: string[]; personajes: PersonajeArte[]; mundo: { nombre: string; descripcion: string; biblioteca?: string }; lugares: Array<{ lugar: string; fondo: (typeof ESCENARIOS_CODIGO)[number] }>; tecnicas: Array<{ escena: number; elementos: ElementoTecnica[] }> }
export interface LuzEscena { clave: (typeof LUCES)[number]; direccion: (typeof DIRECCIONES_LUZ)[number]; sombras: (typeof SOMBRAS)[number]; color: string }
export interface CamaraEscena { escena: number; plano: (typeof PLANOS)[number]; lente: (typeof LENTES)[number]; movimiento: (typeof MOVIMIENTOS)[number]; motivo: string; luz: LuzEscena }
export interface SeccionCamara { escenas: CamaraEscena[] }
export interface SeccionSonido { musica: { genero: (typeof GENEROS_MUSICA)[number]; descripcion: string; curva: Array<{ escena: number; energia: (typeof ENERGIAS)[number] }> }; voces: Array<{ quien: string; casting: string; tono?: string }>; sfx: Array<{ escena: number; accion: string; sonido: string; /** Descripción corta en INGLÉS (fuente + material + acción) para pedir el efecto a ElevenLabs; opcional (sin ella el motor traduce con un diccionario). */ en?: string }> }
export interface Secciones { historia: SeccionHistoria; escenas: SeccionEscenas; arte: SeccionArte; camara: SeccionCamara; sonido: SeccionSonido }
export interface NotaVuelta { de: Director | "critico" | "juez"; para: Director | "animador"; texto: string; fecha: string; atendida: boolean; resultado?: string; /** Fallas del juez que esta nota lleva (ids): si quedó abierta, `resultado` dice cuáles. */ fallas?: string[] }
export interface RegistroDirector { director: Director; modelo: string; llamadas: number; ok: boolean; fecha: string; motivo?: string }
export interface Biblia extends Partial<Secciones> {
  tipo: typeof FORMATO_BIBLIA; id: string; version: number; tema: string; creada: string; actualizada: string;
  dossier?: { hash: string; fuentes: number[] };
  serie?: string; aspecto?: string; duracionObjetivo?: number;
  notas: NotaVuelta[]; registro: RegistroDirector[];
  /** Puerta del animatic: dónde quedó, sus reglas de ritmo y la crítica ciega. */
  animatic?: { archivo?: string; hoja?: string; ritmo: Array<{ id: string; ok: boolean; detalle: string }>; critica?: { fuente: string; puntajes: Record<string, number>; promedio: number; pasa: boolean; /** Un director o «animatic» (el dibujo borrador). */ culpable: Director | "animatic"; nota: string; /** Fallas localizadas que dejó el crítico (id, dónde, qué, cómo corregir, responsable). */ fallas?: Array<{ id: string; donde: { escena?: number; t?: number; campo: string }; que: string; como_corregir: string; responsable: string }> } };
}
export interface ValidacionSeccion<T> { ok: boolean; errores: string[]; avisos: string[]; valor?: T; /** Fallas LOCALIZADAS (escena, campo) de nombres internos y meta-narración: los `errores` ya las llevan redactadas. */ fallas?: Falla[] }

/** Lo que el validador sabe del mundo exterior: el dossier, lo disponible (técnicas) y lo que se ofreció de la biblioteca. */
export interface ContextoValidacion {
  /** Texto del dossier de investigación (las cifras y las fuentes [n] se verifican contra él). */
  dossier?: string; tema?: string; duracionObjetivo?: number; serie?: string;
  /** Nombres internos (el bot, su marca, su equipo) que la locución, el reparto y los títulos no pueden decir; el dossier que los cita como persona o producto del tema los exime. */
  nombresInternos?: string[];
  /** Técnicas que este equipo puede usar hoy (por defecto: código, kit y 3d). */
  tecnicas?: readonly Tecnica[];
  /** Ids de la biblioteca que se le ofrecieron al Director de arte. */
  ofrecidos?: { personajes: string[]; mundos: string[] };
}
export const TECNICAS_POR_DEFECTO: readonly Tecnica[] = ["codigo", "kit", "3d", "collage"];

// ---------------------------------------------------------------- utilidades
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export const txt = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : typeof v === "number" ? String(v) : "");
export const palabras = (t: string): number => t.split(/\s+/).filter(Boolean).length;
const HEX = /^#[0-9a-fA-F]{6}$/;
const en = <T extends string>(lista: readonly T[], v: unknown): v is T => (lista as readonly string[]).includes(String(v));
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const nums = (v: unknown): number[] => lista(v).map(Number).filter(n => Number.isInteger(n) && n > 0);
const igual = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/** Las fuentes numeradas del dossier («[1] …» al comienzo de una línea, en la sección «Fuentes»). */
export function fuentesDelDossier(dossier: string): number[] {
  const out = new Set<number>();
  for (const m of String(dossier ?? "").matchAll(/^\s*\[(\d{1,3})\]\s+\S/gm)) out.add(Number(m[1]));
  return [...out].sort((a, b) => a - b);
}
/** Cifras que se pueden afirmar: las del dossier y las del tema (los años y números chicos ≤ 3 se toleran, como en el Guionista). */
const cifrasFalsas = (t: string, c: ContextoValidacion): number[] => {
  const base = numerosDe(`${c.tema ?? ""}\n${c.dossier ?? ""}`);
  return [...new Set(numerosDe(t).filter(n => n > 3 && !base.some(b => igual(b, n))))];
};
/** Parsea lo que devolvió un director: `{seccion, nota?}` o la sección sola. */
/**
 * JSON tolerante a lo que escriben los modelos de verdad (corrida real 2026-11-22): bloque ```json, texto antes o después, comas colgantes y saltos de
 * línea crudos dentro de los textos. Prueba el bloque cercado, luego del primer «{» al último «}»; cada uno tal cual y reparado. Lanza si nada sirve.
 */
export function jsonTolerante(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  const s = raw.trim(), cands: string[] = [];
  for (const m of s.matchAll(/```(?:json)?\s*\n([\s\S]*?)```/g)) cands.push(m[1]);
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a >= 0 && b > a) cands.push(s.slice(a, b + 1));
  const reparar = (t: string) => {
    let out = "", enTexto = false, esc = false;
    for (const ch of t) {                                     // saltos de línea y tabs crudos dentro de un texto → escapados
      if (enTexto && !esc && (ch === "\n" || ch === "\r" || ch === "\t")) { out += ch === "\n" ? "\\n" : ch === "\t" ? "\\t" : ""; continue; }
      if (ch === '"' && !esc) enTexto = !enTexto;
      esc = ch === "\\" && !esc; out += ch;
    }
    return out.replace(/,\s*([}\]])/g, "$1");                   // comas colgantes
  };
  for (const c of cands) for (const t of [c, reparar(c)]) { try { return JSON.parse(t); } catch { /* el siguiente */ } }
  throw new Error("no es JSON");
}
/** Parsea lo que devolvió el director `d`: `{seccion, nota?}`, la sección sola, o la sección envuelta en su nombre (`{"historia": {...}}`). */
export function parsearRespuesta(raw: unknown, d?: Director): { seccion?: Record<string, unknown>; nota?: string; error?: string } {
  let p: unknown;
  try { p = jsonTolerante(raw); } catch { return { error: "La respuesta no es un JSON: responde SOLO el objeto {\"seccion\": {...}} (o {\"nota\": {\"texto\": \"...\"}} si algo anterior no se puede filmar), sin texto antes ni después." }; }
  if (!isObj(p)) return { error: "La respuesta debe ser un objeto JSON {\"seccion\": {...}}." };
  const nota = isObj(p.nota) ? txt(p.nota.texto) : txt(p.nota);
  let seccion = isObj(p.seccion) ? p.seccion : Object.keys(p).some(k => k !== "nota") ? Object.fromEntries(Object.entries(p).filter(([k]) => k !== "nota")) : undefined;
  // envuelta en su nombre: {"historia": {...}} o {"seccion": {"historia": {...}}}
  const nombre = d ?? (seccion && Object.keys(seccion).length === 1 ? (DIRECTORES as readonly string[]).find(x => x === Object.keys(seccion!)[0]) : undefined);
  if (seccion && nombre && isObj(seccion[nombre]) && Object.keys(seccion).length === 1) seccion = seccion[nombre] as Record<string, unknown>;
  return { ...(seccion ? { seccion } : {}), ...(nota ? { nota } : {}) };
}

// ---------------------------------------------------------------- 1. HISTORIA
export function validarHistoria(raw: unknown, c: ContextoValidacion = {}): ValidacionSeccion<SeccionHistoria> {
  const er: string[] = [], av: string[] = [];
  if (!isObj(raw)) return { ok: false, errores: ["La sección «historia» debe ser un objeto {logline, tesis, gancho, arco, reparto, afirmaciones}."], avisos: [] };
  const fuentes = c.dossier ? fuentesDelDossier(c.dossier) : [];
  const revisarFuentes = (fs: number[], r: string) => {
    if (!fuentes.length) return;
    if (!fs.length) er.push(`${r}: cita al menos una fuente del dossier por su número ([1], [2]…): «fuentes»: [1].`);
    const malas = fs.filter(n => !fuentes.includes(n));
    if (malas.length) er.push(`${r}: la(s) fuente(s) ${malas.map(n => `[${n}]`).join(", ")} no existen en el dossier (hay ${fuentes.map(n => `[${n}]`).join(", ")}).`);
  };
  const logline = txt(raw.logline);
  if (palabras(logline) < 6 || palabras(logline) > 40) er.push("«logline» debe contar el episodio en una frase de 6 a 40 palabras.");
  const tesisRaw = isObj(raw.tesis) ? raw.tesis : { texto: raw.tesis, fuentes: [] };
  const tesis = { texto: txt(tesisRaw.texto), fuentes: nums(tesisRaw.fuentes) };
  if (palabras(tesis.texto) < 6) er.push("«tesis.texto» debe decir en 6 palabras o más qué afirma el episodio y por qué importa.");
  revisarFuentes(tesis.fuentes, "«tesis»");
  const gancho = txt(raw.gancho);
  if (palabras(gancho) < 4) er.push("«gancho» debe describir en 4 palabras o más lo que atrapa en los primeros 2 segundos.");
  const arcoRaw = isObj(raw.arco) ? raw.arco : {}, arco = { inicio: txt(arcoRaw.inicio), giro: txt(arcoRaw.giro), cierre: txt(arcoRaw.cierre) };
  for (const k of ["inicio", "giro", "cierre"] as const) if (palabras(arco[k]) < 4) er.push(`«arco.${k}» debe tener 4 palabras o más (inicio → giro → cierre).`);
  const reparto: MiembroReparto[] = [], ids = new Set<string>();
  const rl = lista(raw.reparto);
  if (rl.length < 1 || rl.length > HISTORIA_MAX_PERSONAJES) er.push(`«reparto» debe tener de 1 a ${HISTORIA_MAX_PERSONAJES} protagonistas (personaje u objeto que actúa).`);
  rl.forEach((x, i) => {
    const r = `reparto[${i + 1}]`;
    if (!isObj(x)) { er.push(`${r}: debe ser {id, nombre, tipo, rol, descripcion}.`); return; }
    const id = txt(x.id), tipo = txt(x.tipo) || "personaje";
    if (!ID_HISTORIA.test(id)) { er.push(`${r}: «id» debe ser una palabra corta sin espacios (letras, números, - o _), por ejemplo "lupa".`); return; }
    if (ids.has(id)) { er.push(`${r}: el id «${id}» se repite.`); return; }
    if (id === "narrador") { er.push(`${r}: «narrador» está reservado para la voz en off; usa otro id.`); return; }
    if (!en(TIPOS_REPARTO, tipo)) er.push(`${r}: «tipo» debe ser ${TIPOS_REPARTO.join(" u ")}.`);
    const m: MiembroReparto = { id, nombre: txt(x.nombre) || id, tipo: tipo as MiembroReparto["tipo"], rol: txt(x.rol), descripcion: txt(x.descripcion) };
    if (palabras(m.rol) < 2) er.push(`${r} («${id}»): «rol» debe decir qué función cumple en la historia (2 palabras o más).`);
    ids.add(id); reparto.push(m);
  });
  const afirmaciones: Afirmacion[] = [];
  const al = lista(raw.afirmaciones);
  if (!al.length) er.push("«afirmaciones» debe listar cada afirmación de hecho que hará el episodio con sus fuentes: [{texto, fuentes:[1]}].");
  al.forEach((x, i) => {
    const r = `afirmaciones[${i + 1}]`;
    if (!isObj(x)) { er.push(`${r}: debe ser {texto, fuentes}.`); return; }
    const a = { texto: txt(x.texto), fuentes: nums(x.fuentes) };
    if (palabras(a.texto) < 3) { er.push(`${r}: «texto» vacío o demasiado corto.`); return; }
    revisarFuentes(a.fuentes, r);
    const falsas = cifrasFalsas(a.texto, c);
    if (falsas.length) er.push(`${r}: la cifra ${falsas.join(", ")} no aparece en el dossier; no inventes cifras.`);
    afirmaciones.push(a);
  });
  for (const t of [logline, tesis.texto, gancho, arco.inicio, arco.giro, arco.cierre]) { const f = cifrasFalsas(t, c); if (f.length) er.push(`La historia menciona la cifra ${f.join(", ")}, que no está en el dossier: quítala o cítala bien.`); }
  if (!fuentes.length && c.dossier) av.push("El dossier no trae fuentes numeradas ([1] …): no pude verificar las citas.");
  const fallasNombres = fallasDeNombres({ historia: { logline, tesis, gancho, reparto } }, c);
  er.push(...fallasNombres.map(redactarFalla));
  if (er.length) return { ok: false, errores: [...new Set(er)], avisos: av, ...(fallasNombres.length ? { fallas: fallasNombres } : {}) };
  return { ok: true, errores: [], avisos: av, valor: { logline, tesis, gancho, arco, reparto, afirmaciones } };
}

// ---------------------------------------------------------------- 2. ESCENAS (storyboard)
export function validarEscenas(raw: unknown, h: SeccionHistoria, c: ContextoValidacion = {}): ValidacionSeccion<SeccionEscenas> {
  const er: string[] = [], av: string[] = [];
  if (!isObj(raw)) return { ok: false, errores: ["La sección «escenas» debe ser un objeto {escenas: [...]}."], avisos: [] };
  const ids = h.reparto.map(m => m.id), el = lista(raw.escenas);
  if (el.length < ESCENAS_MIN || el.length > ESCENAS_MAX) er.push(`«escenas» debe tener de ${ESCENAS_MIN} a ${ESCENAS_MAX} escenas (trae ${el.length}).`);
  const escenas: EscenaBiblia[] = [];
  const ritmo = ritmoVozDe(c.serie);
  el.forEach((x, i) => {
    const r = `escenas[${i + 1}]`;
    if (!isObj(x)) { er.push(`${r}: debe ser {n, beat, duracion, lugar, sujetos, accion, interaccion, voz}.`); return; }
    const n = Number(x.n ?? i + 1), beat = txt(x.beat), duracion = Number(x.duracion), lugar = txt(x.lugar), accion = txt(x.accion), interaccion = txt(x.interaccion);
    if (n !== i + 1) er.push(`${r}: «n» debe ser ${i + 1} (en orden).`);
    if (!en(BEATS_ESCENA, beat)) er.push(`${r}: «beat» debe ser ${BEATS_ESCENA.join(", ")} (llegó «${beat}»).`);
    if (!(duracion >= ESCENA_DUR_MIN && duracion <= ESCENA_DUR_MAX)) er.push(`${r}: «duracion» debe ser de ${ESCENA_DUR_MIN} a ${ESCENA_DUR_MAX} segundos.`);
    if (lugar.length < 3) er.push(`${r}: «lugar» debe decir dónde pasa (3 letras o más).`);
    const sujetos = lista(x.sujetos).map(txt).filter(Boolean);
    if (!sujetos.length) er.push(`${r}: «sujetos» no puede estar vacío: en cada escena algo o alguien del reparto ACTÚA (${ids.join(", ")}).`);
    const fuera = sujetos.filter(s => !ids.includes(s));
    if (fuera.length) er.push(`${r}: ${fuera.map(s => `«${s}»`).join(", ")} no está(n) en el reparto de la historia (${ids.join(", ")}).`);
    if (palabras(accion) < 4) er.push(`${r}: «accion» debe describir con un verbo lo que se VE hacer (4 palabras o más).`);
    if (sujetos.length > 1 && palabras(interaccion) < 3) er.push(`${r}: con ${sujetos.length} sujetos, «interaccion» debe decir cómo se relacionan (3 palabras o más).`);
    const vz = isObj(x.voz) ? x.voz : { quien: "narrador", texto: x.voz }, quien = txt(vz.quien) || "narrador", texto = sinRotuloDeHablante(txt(vz.texto), h.reparto.map(m => m.nombre));       // «Narrador: …» no entra a la biblia
    if (quien !== "narrador" && !ids.includes(quien)) er.push(`${r}: la voz la dice «${quien}», que no está en el reparto (usa un id o "narrador").`);
    if (c.serie === "homura-noticias") {
      if (/\bno (?:es una prueba de carga|prueba (?:la )?carga)\b|\bestima (?:los )?costos y limpia (?:los )?recursos\b/iu.test(texto) && !/cost[oe]s?|pruebas? de carga|load test|cost optim/i.test(c.tema ?? ""))
        er.push(`${r}: sustituye la nota operativa por la entrada, la acción o el resultado que ayuda a resolver la pregunta.`);
    }
    const tiempoDeVoz = segundosNecesarios(texto, ritmo);
    if (palabras(texto) < 2) er.push(`${r}: «voz.texto» debe tener la línea que se dice (2 palabras o más).`);
    else if (duracion > 0 && tiempoDeVoz > duracion + HOLGURA_VOZ_ESCENA) er.push(`${r}: la voz tiene ${palabras(texto)} palabras y necesita ${tiempoDeVoz} s (a ${ritmo} palabras por segundo, más ~1 s de entrada y salida), pero la escena dura ${duracion} s: en ${duracion} s caben a lo más ${palabrasMaximas(duracion, ritmo)} palabras; acórtala o alarga la escena (${palabras(texto)} palabras necesitan una escena de ${Math.min(ESCENA_DUR_MAX, Math.ceil(palabras(texto) / ritmo + MARGEN_VOZ_ESCENA - HOLGURA_VOZ_ESCENA))} s).`);
    // (V12 de Rin): oración completa, cifras con sus calificadores de la investigación, relato impersonal
    if (c.serie === "homura-noticias") for (const m of erroresDeVoz(texto, c.dossier)) er.push(`${r}: la voz ${m}.`);
    const falsas = cifrasFalsas(texto, c);
    if (falsas.length) er.push(`${r}: la voz menciona ${falsas.join(", ")}, que no está en el dossier.`);
    const enlace = x.enlaceSalida;
    const enlaceSalida = isObj(enlace) && sujetos.includes(txt(enlace.sujeto)) && txt(enlace.estado)
      ? { sujeto: txt(enlace.sujeto), estado: txt(enlace.estado) } : undefined;
    escenas.push({ ...(enlaceSalida ? { enlaceSalida } : {}), n: i + 1, beat: beat as EscenaBiblia["beat"], duracion, lugar, sujetos, accion, interaccion, voz: { quien, texto } });
  });
  if (escenas.length) {
    const gancho = escenas[0];
    if (gancho.beat !== "gancho") er.push("La primera escena debe ser el «gancho».");
    if (c.serie === "homura-noticias") {
      if (palabras(gancho.voz.texto) < 6) er.push("Abre la locución con una frase de al menos seis palabras: la noticia dicha de golpe o una pregunta que identifique qué se va a descubrir. Coloca las cifras después de su contexto.");
      if (gancho.duracion < 5) er.push("Reserva al menos cinco segundos para la frase de apertura. La acción visual puede empezar desde el primer segundo.");
    }
    if (escenas[escenas.length - 1].beat !== "cierre") er.push("La última escena debe ser el «cierre».");
    if (!escenas.some(e => e.beat === "giro")) er.push("Falta el «giro»: al menos una escena debe cambiar lo que el público creía (el giro del arco).");
    const total = escenas.reduce((a, e) => a + (e.duracion || 0), 0);
    if (c.duracionObjetivo && (total > c.duracionObjetivo * 1.35 || total < c.duracionObjetivo * 0.65)) er.push(`Las escenas suman ${Math.round(total)} s y se pidieron ${c.duracionObjetivo} s: ajusta las duraciones (±35 %).`);
    // ritmo: se cuenta contra la LOCUCIÓN estimada (lo que de verdad dura el video), no contra la duración planificada con márgenes
    const seg = locucionEstimada(escenas.map(e => e.voz.texto), ritmo), maxN = maxEscenasPorLocucion(seg);
    if (seg >= LOCUCION_MIN_RITMO && escenas.length > maxN) (c.serie === "homura-noticias" ? er : av).push(`Son ${escenas.length} escenas para ~${seg} s de locución real (${Math.round(escenas.length * 60 / Math.max(1, seg) * 10) / 10} por minuto; el ritmo pide de 7 a ${ESCENAS_POR_MINUTO_MAX}): junta escenas hasta dejar a lo más ${maxN}, cada una con una idea y su línea de voz completa.`);
    const sinAparecer = ids.filter(id => !escenas.some(e => e.sujetos.includes(id)));
    if (sinAparecer.length) av.push(`Del reparto no aparece(n) en ninguna escena: ${sinAparecer.join(", ")}.`);
  }
  const fallas = [...fallasDeNombres({ escenas }, { ...c, reparto: h.reparto.map(m => m.nombre) }), ...fallasDeBeatEnVoz(escenas, BEATS_ESCENA)];
  er.push(...fallas.map(redactarFalla));
  if (er.length) return { ok: false, errores: [...new Set(er)], avisos: av, ...(fallas.length ? { fallas } : {}) };
  return { ok: true, errores: [], avisos: av, valor: { escenas } };
}

// ---------------------------------------------------------------- 3. ARTE
export function validarArte(raw: unknown, h: SeccionHistoria, s: SeccionEscenas, c: ContextoValidacion = {}): ValidacionSeccion<SeccionArte> {
  const er: string[] = [], av: string[] = [];
  if (!isObj(raw)) return { ok: false, errores: ["La sección «arte» debe ser un objeto {estilo, paleta, personajes, mundo, lugares, tecnicas}."], avisos: [] };
  const disp = c.tecnicas ?? TECNICAS_POR_DEFECTO, of = c.ofrecidos ?? { personajes: [], mundos: [] };
  const estilo = txt(raw.estilo);
  if (!en(ESTILOS_ARTE, estilo)) er.push(`«estilo» debe ser ${ESTILOS_ARTE.join(", ")} (llegó «${estilo}»).`);
  const visual = raw.visual === undefined || raw.visual === null || raw.visual === "" ? undefined : txt(raw.visual);
  if (visual !== undefined && !en(ESTILOS_VISUALES, visual)) er.push(`«visual» (opcional) debe ser ${ESTILOS_VISUALES.join(", ")} (llegó «${visual}»).`);
  if (visual === "limpio" && estilo === "3d") er.push("El visual «limpio» es un diorama 2D de cartulina: usa «estilo» 2d o mezcla.");
  const paleta = lista(raw.paleta).map(txt);
  if (paleta.length < 3 || paleta.length > 6 || paleta.some(p => !HEX.test(p))) er.push("«paleta» debe tener de 3 a 6 colores #rrggbb.");
  const personajes: PersonajeArte[] = [], pl = lista(raw.personajes);
  for (const m of h.reparto) {
    const x = pl.find(p => isObj(p) && txt(p.id) === m.id) as Record<string, unknown> | undefined, r = `personajes[«${m.id}»]`;
    if (!x) { er.push(`Falta el diseño de «${m.id}» (${m.nombre}) en «personajes»: cada miembro del reparto necesita {id, diseno, ancla, color} o {id, biblioteca}.`); continue; }
    const bib = txt(x.biblioteca);
    if (bib && !of.personajes.includes(bib)) { er.push(`${r}: «biblioteca»: «${bib}» no está entre los personajes de la biblioteca que se te ofrecieron (${of.personajes.join(", ") || "ninguno"}).`); continue; }
    const diseno = txt(x.diseno), ancla = lista(x.ancla).map(txt).filter(Boolean), color = txt(x.color);
    if (!bib) {
      if (palabras(diseno) < 4) er.push(`${r}: «diseno» debe describir forma, proporción y material (4 palabras o más).`);
      if (ancla.length < 2 || ancla.length > 3) er.push(`${r}: «ancla» debe tener 2 o 3 rasgos fijos inconfundibles (silueta ancla).`);
      if (!HEX.test(color)) er.push(`${r}: «color» debe ser #rrggbb.`);
    } else if (color && !HEX.test(color)) er.push(`${r}: «color» debe ser #rrggbb.`);
    personajes.push({ id: m.id, diseno, ancla, color, ...(bib ? { biblioteca: bib } : {}) });
  }
  const extra = pl.filter(p => isObj(p) && !h.reparto.some(m => m.id === txt(p.id))).map(p => txt((p as Record<string, unknown>).id));
  if (extra.length) av.push(`«personajes» trae diseños fuera del reparto (${extra.join(", ")}): se ignoraron.`);
  const mr = isObj(raw.mundo) ? raw.mundo : {}, mundo = { nombre: txt(mr.nombre), descripcion: txt(mr.descripcion), ...(txt(mr.biblioteca) ? { biblioteca: txt(mr.biblioteca) } : {}) };
  if (mundo.biblioteca && !of.mundos.includes(mundo.biblioteca)) er.push(`«mundo.biblioteca»: «${mundo.biblioteca}» no está entre los mundos que se te ofrecieron (${of.mundos.join(", ") || "ninguno"}).`);
  if (!mundo.biblioteca && (!mundo.nombre || palabras(mundo.descripcion) < 4)) er.push("«mundo» debe tener «nombre» y una «descripcion» de 4 palabras o más (o «biblioteca» con un mundo ofrecido).");
  const lugares: SeccionArte["lugares"] = [], ll = lista(raw.lugares);
  for (const lugar of [...new Set(s.escenas.map(e => e.lugar))]) {
    const x = ll.find(l => isObj(l) && txt(l.lugar) === lugar) as Record<string, unknown> | undefined;
    if (!x) { er.push(`«lugares»: falta «${lugar}» (cada lugar de las escenas necesita su fondo: ${ESCENARIOS_CODIGO.join(", ")}).`); continue; }
    if (!en(ESCENARIOS_CODIGO, x.fondo)) { er.push(`«lugares» «${lugar}»: «fondo» debe ser ${ESCENARIOS_CODIGO.join(", ")}.`); continue; }
    lugares.push({ lugar, fondo: x.fondo as SeccionArte["lugares"][number]["fondo"] });
  }
  const tecnicas: SeccionArte["tecnicas"] = [], tl = lista(raw.tecnicas);
  for (const e of s.escenas) {
    const x = tl.find(t => isObj(t) && Number(t.escena) === e.n) as Record<string, unknown> | undefined, r = `tecnicas[escena ${e.n}]`;
    if (!x) { er.push(`${r}: falta la técnica por elemento de la escena ${e.n}.`); continue; }
    const elementos: ElementoTecnica[] = [];
    lista(x.elementos).forEach((y, k) => {
      if (!isObj(y)) { er.push(`${r}, elemento ${k + 1}: debe ser {elemento, tecnica, motivo}.`); return; }
      const t = txt(y.tecnica), el = txt(y.elemento), mo = txt(y.motivo);
      if (!el) { er.push(`${r}, elemento ${k + 1}: falta «elemento» (qué pieza: un personaje, el fondo, un objeto…).`); return; }
      if (!en(TECNICAS, t)) { er.push(`${r} «${el}»: «tecnica» debe ser ${TECNICAS.join(", ")}.`); return; }
      if (!disp.includes(t)) { er.push(`${r} «${el}»: la técnica «${t}» no está disponible en este equipo (hay: ${disp.join(", ")}).`); return; }
      if (palabras(mo) < 2) er.push(`${r} «${el}»: «motivo» debe decir por qué esa técnica (2 palabras o más).`);
      elementos.push({ elemento: el, tecnica: t, motivo: mo });
    });
    if (!elementos.length) er.push(`${r}: necesita al menos un elemento con su técnica.`);
    tecnicas.push({ escena: e.n, elementos });
  }
  const todas = tecnicas.flatMap(t => t.elementos.map(x => x.tecnica)), cuenta = (t: Tecnica) => todas.filter(x => x === t).length;
  if (cuenta("imagen-local") > MAX_IMAGEN_LOCAL) er.push(`Pediste ${cuenta("imagen-local")} imágenes locales y el tope es ${MAX_IMAGEN_LOCAL} por episodio (cola única de GPU).`);
  if (cuenta("clip-local") > MAX_CLIP_LOCAL) er.push(`Pediste ${cuenta("clip-local")} clips locales y el tope es ${MAX_CLIP_LOCAL} por episodio (cola única de GPU).`);
  const conRemotion = tecnicas.filter(t => t.elementos.some(x => x.tecnica === "remotion"));
  if (conRemotion.length > MAX_REMOTION) er.push(`Pediste Remotion en ${conRemotion.length} escenas y el tope es ${MAX_REMOTION} por episodio (cada una es un render en cola única).`);
  for (const t of conRemotion) if (t.elementos.some(x => x.tecnica === "3d")) er.push(`tecnicas[escena ${t.escena}]: «remotion» dibuja la escena entera en 2D (React); no la mezcles con «3d» en la misma escena.`);
  if (estilo === "2d" && cuenta("3d")) er.push("El estilo es «2d» pero hay elementos con técnica «3d»: usa «mezcla» o cambia la técnica.");
  for (const t of tecnicas) if (t.elementos.some(x => x.tecnica === "collage") && t.elementos.some(x => x.tecnica === "3d")) er.push(`La escena ${t.escena} mezcla «collage» (2D, recortes) con «3d»: el animador dibuja cada escena en 2D o en 3D; separa esos elementos en escenas distintas o cambia la técnica.`);
  if (estilo === "3d" && !cuenta("3d") && !cuenta("kit")) er.push("El estilo es «3d» pero ningún elemento usa «3d» ni «kit».");
  if (er.length) return { ok: false, errores: [...new Set(er)], avisos: av };
  return { ok: true, errores: [], avisos: av, valor: { estilo: estilo as SeccionArte["estilo"], ...(visual ? { visual: visual as EstiloVisual } : {}), paleta, personajes, mundo, lugares, tecnicas } };
}

// ---------------------------------------------------------------- 4. CÁMARA E ILUMINACIÓN
export function validarCamara(raw: unknown, s: SeccionEscenas): ValidacionSeccion<SeccionCamara> {
  const er: string[] = [], av: string[] = [];
  if (!isObj(raw)) return { ok: false, errores: ["La sección «camara» debe ser un objeto {escenas: [...]}."], avisos: [] };
  const cl = lista(raw.escenas), escenas: CamaraEscena[] = [];
  if (cl.length !== s.escenas.length) er.push(`«escenas» debe tener una entrada por escena: ${s.escenas.length} (trae ${cl.length}).`);
  cl.forEach((x, i) => {
    const r = `camara.escenas[${i + 1}]`;
    if (!isObj(x)) { er.push(`${r}: debe ser {escena, plano, lente, movimiento, motivo, luz}.`); return; }
    const n = Number(x.escena ?? i + 1), plano = txt(x.plano), lente = txt(x.lente), mov = txt(x.movimiento) || "fijo", motivo = txt(x.motivo);
    if (n !== i + 1) er.push(`${r}: «escena» debe ser ${i + 1}.`);
    if (!en(PLANOS, plano)) er.push(`${r}: «plano» debe ser ${PLANOS.join(", ")}.`);
    if (!en(LENTES, lente)) er.push(`${r}: «lente» debe ser ${LENTES.join(", ")}.`);
    if (!en(MOVIMIENTOS, mov)) er.push(`${r}: «movimiento» debe ser ${MOVIMIENTOS.join(", ")}.`);
    if (palabras(motivo) < 4) er.push(`${r}: «motivo» debe decir qué de la ACCIÓN motiva el plano y el movimiento (4 palabras o más).`);
    const lz = isObj(x.luz) ? x.luz : {}, luz = { clave: txt(lz.clave), direccion: txt(lz.direccion), sombras: txt(lz.sombras), color: txt(lz.color) };
    if (!en(LUCES, luz.clave)) er.push(`${r}: «luz.clave» debe ser ${LUCES.join(", ")}.`);
    if (!en(DIRECCIONES_LUZ, luz.direccion)) er.push(`${r}: «luz.direccion» debe ser ${DIRECCIONES_LUZ.join(", ")}.`);
    if (!en(SOMBRAS, luz.sombras)) er.push(`${r}: «luz.sombras» debe ser ${SOMBRAS.join(", ")}.`);
    if (!en(TEMPERATURAS, luz.color) && !HEX.test(luz.color)) er.push(`${r}: «luz.color» debe ser ${TEMPERATURAS.join(", ")} o un #rrggbb.`);
    escenas.push({ escena: i + 1, plano: plano as CamaraEscena["plano"], lente: lente as CamaraEscena["lente"], movimiento: mov as CamaraEscena["movimiento"], motivo, luz: luz as LuzEscena });
  });
  if (escenas.length === s.escenas.length) {
    const planos = new Set(escenas.map(e => e.plano));
    if (escenas.length >= 4 && planos.size < 3) er.push(`Usaste solo ${planos.size} plano(s) distinto(s) en ${escenas.length} escenas: alterna al menos 3 (general para ubicar, medio para interactuar, detalle para la consecuencia).`);
    for (let i = 2; i < escenas.length; i++) if ([0, 1, 2].every(k => escenas[i - k].plano === escenas[i].plano && escenas[i - k].movimiento === escenas[i].movimiento)) er.push(`Las escenas ${i - 1} a ${i + 1} repiten el mismo plano y movimiento («${escenas[i].plano}», «${escenas[i].movimiento}»): cambia uno.`);
    if (escenas.filter(e => e.movimiento === "sacudida").length > 1) er.push("«sacudida» va a lo más una vez por episodio (el impacto principal).");
    if (escenas.every(e => e.luz.clave === escenas[0].luz.clave) && escenas.length >= 4) av.push("Toda la luz es la misma clave: considera un cambio en el giro.");
  }
  if (er.length) return { ok: false, errores: [...new Set(er)], avisos: av };
  return { ok: true, errores: [], avisos: av, valor: { escenas } };
}

// ---------------------------------------------------------------- 5. SONIDO Y MÚSICA
export function validarSonidoBiblia(raw: unknown, s: SeccionEscenas): ValidacionSeccion<SeccionSonido> {
  const er: string[] = [], av: string[] = [];
  if (!isObj(raw)) return { ok: false, errores: ["La sección «sonido» debe ser un objeto {musica, voces, sfx}."], avisos: [] };
  const mr = isObj(raw.musica) ? raw.musica : {}, genero = txt(mr.genero);
  if (!en(GENEROS_MUSICA, genero)) er.push(`«musica.genero» debe ser ${GENEROS_MUSICA.join(", ")}.`);
  const curva: SeccionSonido["musica"]["curva"] = [];
  for (const e of s.escenas) {
    const x = lista(mr.curva).find(c => isObj(c) && Number(c.escena) === e.n) as Record<string, unknown> | undefined;
    if (!x || !en(ENERGIAS, x.energia)) { er.push(`«musica.curva»: falta la energía (${ENERGIAS.join(", ")}) de la escena ${e.n}.`); continue; }
    curva.push({ escena: e.n, energia: x.energia as (typeof ENERGIAS)[number] });
  }
  if (curva.length >= 4 && new Set(curva.map(c => c.energia)).size < 2) er.push("La curva musical es plana: la energía debe cambiar al menos una vez (sube en el giro, baja o resuelve en el cierre).");
  const hablantes = [...new Set(s.escenas.map(e => e.voz.quien))], voces: SeccionSonido["voces"] = [];
  for (const q of hablantes) {
    const x = lista(raw.voces).find(v => isObj(v) && txt(v.quien) === q) as Record<string, unknown> | undefined;
    if (!x || palabras(txt(x.casting)) < 3) { er.push(`«voces»: falta el casting de «${q}» (edad, timbre, ritmo: 3 palabras o más).`); continue; }
    voces.push({ quien: q, casting: txt(x.casting), ...(txt(x.tono) ? { tono: txt(x.tono) } : {}) });
  }
  const sfx: SeccionSonido["sfx"] = [];
  lista(raw.sfx).forEach((x, i) => {
    const r = `sfx[${i + 1}]`;
    if (!isObj(x)) { er.push(`${r}: debe ser {escena, accion, sonido}.`); return; }
    const n = Number(x.escena), sonido = txt(x.sonido), accion = txt(x.accion);
    if (!s.escenas.some(e => e.n === n)) { er.push(`${r}: la escena ${x.escena} no existe.`); return; }
    if (palabras(sonido) < 2) { er.push(`${r}: «sonido» debe describir qué suena (2 palabras o más).`); return; }
    const en = txt(x.en);
    if (en && !esInglesSonido(en)) { er.push(`${r}: «en» debe ser una descripción corta en INGLÉS (hasta ${CAMPO_SONIDO_MAX} caracteres, sin palabras en español ni artistas): «${en.slice(0, 50)}».`); return; }
    sfx.push({ escena: n, accion, sonido, ...(en ? { en } : {}) });
  });
  const conAccion = s.escenas.filter(e => ACCION_FISICA.test(e.accion)).map(e => e.n), sin = conAccion.filter(n => !sfx.some(x => x.escena === n));
  if (sin.length) er.push(`Las escenas ${sin.join(", ")} tienen acción física y no tienen efecto de sonido: agrega uno por acción.`);
  if (sfx.length < Math.ceil(s.escenas.length / 2)) er.push(`Hay efectos en ${new Set(sfx.map(x => x.escena)).size} de ${s.escenas.length} escenas: cubre al menos la mitad (cada acción visible suena).`);
  if (er.length) return { ok: false, errores: [...new Set(er)], avisos: av };
  return { ok: true, errores: [], avisos: av, valor: { musica: { genero: genero as SeccionSonido["musica"]["genero"], descripcion: txt(mr.descripcion), curva }, voces, sfx } };
}

// ---------------------------------------------------------------- la biblia completa
/** Valida UNA sección contra la biblia acumulada (lo que ya entregaron los directores anteriores). */
export function validarSeccion(d: Director, raw: unknown, b: Partial<Secciones>, c: ContextoValidacion = {}): ValidacionSeccion<unknown> {
  const falta = (x: string): ValidacionSeccion<unknown> => ({ ok: false, errores: [`No puedo validar «${d}» sin la sección «${x}» de la biblia.`], avisos: [] });
  if (d === "historia") return validarHistoria(raw, c);
  if (!b.historia) return falta("historia");
  if (d === "escenas") return validarEscenas(raw, b.historia, c);
  if (!b.escenas) return falta("escenas");
  if (d === "arte") return validarArte(raw, b.historia, b.escenas, c);
  if (d === "camara") return validarCamara(raw, b.escenas);
  return validarSonidoBiblia(raw, b.escenas);
}
/** Valida la biblia entera en orden (al cargarla de disco o tras una revisión): la primera sección que no valida y todas sus razones. */
export function validarBiblia(raw: unknown, c: ContextoValidacion = {}): { ok: boolean; errores: string[]; completa: boolean; primeraMala?: Director } {
  if (!isObj(raw) || raw.tipo !== FORMATO_BIBLIA) return { ok: false, errores: [`No es una biblia «${FORMATO_BIBLIA}».`], completa: false };
  const acum: Partial<Secciones> = {};
  for (const d of DIRECTORES) {
    if (raw[d] === undefined) return { ok: true, errores: [], completa: false };
    // al cargar de disco no se sabe qué se ofreció: se aceptan los ids de biblioteca que la propia biblia ya usa (el arte los validó al entregarlos)
    const arte = isObj(raw.arte) ? raw.arte : {}, usados = { personajes: lista(arte.personajes).map(p => txt(isObj(p) ? p.biblioteca : "")).filter(Boolean), mundos: [txt(isObj(arte.mundo) ? arte.mundo.biblioteca : "")].filter(Boolean) };
    const v = validarSeccion(d, raw[d], acum, { ...c, ofrecidos: c.ofrecidos ?? usados });
    if (!v.ok) return { ok: false, errores: v.errores.map(e => `${d}: ${e}`), completa: false, primeraMala: d };
    (acum as Record<string, unknown>)[d] = v.valor;
  }
  return { ok: true, errores: [], completa: true };
}
export const bibliaCompleta = (b: Biblia): b is Biblia & Secciones => DIRECTORES.every(d => b[d] !== undefined);
export function nuevaBiblia(o: { id: string; tema: string; ahora?: Date; dossier?: string; serie?: string; aspecto?: string; duracionObjetivo?: number; hash?: (s: string) => string }): Biblia {
  const t = (o.ahora ?? new Date()).toISOString();
  return { tipo: FORMATO_BIBLIA, id: o.id, version: 0, tema: o.tema, creada: t, actualizada: t, ...(o.dossier ? { dossier: { hash: o.hash ? o.hash(o.dossier) : "", fuentes: fuentesDelDossier(o.dossier) } } : {}), ...(o.serie ? { serie: o.serie } : {}), ...(o.aspecto ? { aspecto: o.aspecto } : {}), ...(o.duracionObjetivo ? { duracionObjetivo: o.duracionObjetivo } : {}), notas: [], registro: [] };
}
