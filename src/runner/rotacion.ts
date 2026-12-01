import { catalogo, validarGuion, compilarGuion, type Catalogo, type Guion } from "./guion";
import { semillaNum, tipografiasDisponibles } from "./direccion";

/**
 * ROTACIÓN DIARIA DE DIRECCIÓN — «el plan del día», una operación PURA (sin red, sin IA, sin reloj salvo la fecha que se le pase).
 *
 * El dueño quiere un video nuevo cada día sin que el público se aburra de siempre lo mismo. Dejarlo a la suerte de la IA no sirve (tiende a repetirse),
 * así que el plan de rotación lo fija el CÓDIGO según la fecha: el tipo de pieza sale del día de la semana y la semana del año; el estilo de casa, la
 * familia de paleta, el ritmo, la transición, la música y la atmósfera salen de una semilla de la fecha; y lo ya usado en los últimos 14 días se evita.
 * El Director recibe el plan como restricciones (texto + formatos obligatorios) y, tras su respuesta, `aplicarPlanDia` lo impone sobre el guion
 * validado: aunque la IA lo ignore, el video sale con la combinación del día.
 */
export type Casa = "brutalista" | "brillo" | "collage" | "vector";
export type Ritmo = "calmo" | "medio" | "rapido";
export const VENTANA_COMBOS_DIAS = 14;
export const VENTANA_TEMAS_DIAS = 7;
export const VENTANA_TIPO_DIAS = 2;
/** Duración del video diario: entre 30 y 45 s (la entrada DURACION fija el objetivo dentro de ese rango). */
export const DURACION_MIN = 30, DURACION_MAX = 45, DURACION_DEFECTO = 38;

export interface FamiliaPaleta { id: string; nombre: string; paleta: { fondo: string; fondo2?: string; texto: string; acento: string; acento2: string }; titular: string; cuerpo: string }
/** Familias de paleta observadas en las referencias (docs/direccion-video-referencias.md). El motor GARANTIZA luego el contraste de cada paleta. */
export const FAMILIAS: Record<string, FamiliaPaleta> = {
  "sistema-oscuro": { id: "sistema-oscuro", nombre: "Sistema oscuro", paleta: { fondo: "#0B0E14", fondo2: "#12161F", texto: "#FFFFFF", acento: "#4FD1C5", acento2: "#F28C38" }, titular: "Space Grotesk", cuerpo: "Space Grotesk" },
  "brutalista-claro": { id: "brutalista-claro", nombre: "Brutalista claro", paleta: { fondo: "#EFEEEA", texto: "#111111", acento: "#D93A2B", acento2: "#1F4FD8" }, titular: "Archivo Black", cuerpo: "Space Grotesk" },
  "editorial-calida": { id: "editorial-calida", nombre: "Editorial cálida", paleta: { fondo: "#F5EFE6", texto: "#111111", acento: "#F26B1D", acento2: "#2F6F5E" }, titular: "Instrument Serif", cuerpo: "Space Grotesk" },
  "noche-neon": { id: "noche-neon", nombre: "Noche neón", paleta: { fondo: "#0B1226", texto: "#E8EEF8", acento: "#B070FF", acento2: "#3DE8C8" }, titular: "Anton", cuerpo: "Space Grotesk" },
  "bosque-pixel": { id: "bosque-pixel", nombre: "Bosque pixel", paleta: { fondo: "#1F3D33", fondo2: "#3F6B2A", texto: "#F4F1DE", acento: "#E6C34A", acento2: "#6B8E23" }, titular: "Space Mono", cuerpo: "Space Mono" },
};

export interface TipoPieza {
  id: string; nombre: string; operacion: "video" | "historia";
  /** Qué debe llevar el video (lo comprueba el código sobre el plan del Director). «a|b» = cualquiera de los dos. */
  exigir: string[]; /** Solo si hay generación local de imágenes. */ exigirConImagenes: string[];
  idea: string; casas: Casa[]; paletas: string[]; ritmos: Ritmo[]; estilos: string[]; transiciones: string[]; subtitulos: Array<"caja" | "contorno" | "sombra">;
  musica: Array<{ genero: "chiptune" | "lofi" | "corporativo" | "percusion-anuncio"; energia: "baja" | "media" | "alta" }>;
  camara: string; presentador: boolean; personajes: boolean; atmosfera: boolean;
}
export const TIPOS: TipoPieza[] = [
  { id: "noticia-imagenes", nombre: "Noticia con imágenes y lámina", operacion: "video", exigir: ["lamina"], exigirConImagenes: ["imagen-fondo"],
    idea: "Una noticia contada con imágenes cinematográficas de fondo (distintas en cada escena), una lámina grande con cámara virtual que recorre las ideas y titulares con cinta.",
    casas: ["brillo", "collage", "vector"], paletas: ["noche-neon", "sistema-oscuro", "editorial-calida"], ritmos: ["medio", "calmo", "rapido"], estilos: ["neon", "titular-cinta", "vidrio"], transiciones: ["fundido", "zoom", "deslizar"], subtitulos: ["caja", "sombra"],
    musica: [{ genero: "corporativo", energia: "media" }, { genero: "lofi", energia: "media" }], camara: "acercar lento y paneo suave sobre las imágenes", presentador: false, personajes: false, atmosfera: false },
  { id: "explicacion-terminal", nombre: "Explicación con pantalla dividida y terminal", operacion: "video", exigir: ["dividida", "terminal"], exigirConImagenes: [],
    idea: "Una explicación técnica: pantalla dividida (arriba la prueba, abajo quien explica o el titular) y una terminal que se teclea con lo que hace la tecnología de la noticia.",
    casas: ["brutalista", "brillo", "vector"], paletas: ["sistema-oscuro", "brutalista-claro", "noche-neon"], ritmos: ["medio", "rapido", "calmo"], estilos: ["suizo", "neobrutalista", "bloque-grande"], transiciones: ["corte", "whip-pan", "flash"], subtitulos: ["caja", "contorno"],
    musica: [{ genero: "percusion-anuncio", energia: "media" }, { genero: "corporativo", energia: "alta" }], camara: "cortes secos y zoom corto en cada golpe", presentador: true, personajes: false, atmosfera: false },
  { id: "antes-despues", nombre: "Antes y después con comparador", operacion: "video", exigir: ["comparador|antes-despues"], exigirConImagenes: [],
    idea: "La noticia como contraste: cómo era antes y cómo es ahora, con un divisor que barre de lado a lado, y una tabla de barras que lo cuantifica solo si la noticia trae cifras reales.",
    casas: ["brutalista", "vector", "collage"], paletas: ["brutalista-claro", "editorial-calida", "sistema-oscuro"], ritmos: ["rapido", "medio", "calmo"], estilos: ["antes-despues", "editorial", "periodico"], transiciones: ["cortina", "deslizar", "whip-pan"], subtitulos: ["caja", "contorno"],
    musica: [{ genero: "percusion-anuncio", energia: "alta" }, { genero: "corporativo", energia: "media" }], camara: "zoom hacia el divisor y paneo en la comparación", presentador: false, personajes: false, atmosfera: false },
  { id: "historia-personajes", nombre: "Historia corta con personajes animados", operacion: "historia", exigir: [], exigirConImagenes: [],
    idea: "Dos o tres personajes originales cuentan la noticia conversando, con expresiones y gestos, en al menos dos escenarios donde la hora del día marca el arco; cada uno con su voz.",
    casas: ["vector", "collage", "brillo"], paletas: ["editorial-calida", "noche-neon", "sistema-oscuro"], ritmos: ["medio", "calmo", "rapido"], estilos: ["vidrio", "editorial", "suizo"], transiciones: ["fundido", "deslizar", "zoom"], subtitulos: ["caja", "sombra"],
    musica: [{ genero: "lofi", energia: "baja" }, { genero: "corporativo", energia: "baja" }], camara: "primer plano en lo importante y plano general para ubicar", presentador: false, personajes: true, atmosfera: true },
  { id: "dato-atmosfera", nombre: "Dato grande con atmósfera", operacion: "video", exigir: ["dato|contador"], exigirConImagenes: [],
    idea: "Una cifra o un hecho enorme en pantalla (solo si la noticia lo trae) sobre una atmósfera que cambia de hora y clima; pocas palabras, mucho aire y un solo acento.",
    casas: ["brillo", "vector", "brutalista"], paletas: ["noche-neon", "sistema-oscuro", "editorial-calida"], ritmos: ["calmo", "medio", "rapido"], estilos: ["dato-grande", "neon", "bloque-grande"], transiciones: ["fundido", "zoom", "flash"], subtitulos: ["contorno", "caja"],
    musica: [{ genero: "lofi", energia: "media" }, { genero: "corporativo", energia: "baja" }], camara: "acercar lentísimo; la atmósfera se mueve, el dato no", presentador: false, personajes: false, atmosfera: true },
  { id: "pixel-art", nombre: "Pixel art", operacion: "video", exigir: ["paisaje"], exigirConImagenes: [],
    idea: "La noticia contada en pixel art: un paisaje en rejilla de píxeles con clima y hora cambiantes, textos cortos tipo juego retro y música de chiptune.",
    casas: ["vector", "brutalista", "collage"], paletas: ["bosque-pixel", "noche-neon", "sistema-oscuro"], ritmos: ["medio", "rapido", "calmo"], estilos: ["vhs-retro", "bloque-grande", "neon"], transiciones: ["corte", "flash", "deslizar"], subtitulos: ["caja", "contorno"],
    musica: [{ genero: "chiptune", energia: "media" }, { genero: "chiptune", energia: "alta" }], camara: "paneo lento por el paisaje y zoom corto al dato", presentador: false, personajes: false, atmosfera: true },
];
export const ELENCOS = [
  "Un robot de cocina perfeccionista y una gata curiosa que no se calla",
  "Una astronauta nerviosa y su asistente de IA sarcástico pero cariñoso",
  "Dos hermanos de caricatura: ella impulsiva y optimista, él metódico y tímido",
  "Una abuela muy conectada y su nieto escéptico con los aparatos",
  "Un pulpo programador con ocho pantallas y un pez analista que duda de todo",
  "Una linterna filósofa y un enchufe ansioso que cree que todo es urgente",
];
const NOMBRES_DIA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

export interface Uso { fecha?: string; combo?: string; tipo?: string; tema?: string; url?: string; estado?: string }
export interface PlanDia {
  fecha: string; diaSemana: number; nombreDia: string; semana: number; indice: number; semilla: number;
  tipo: string; tipoNombre: string; operacion: "video" | "historia"; idea: string;
  casa: Casa; familia: string; familiaNombre: string; paleta: FamiliaPaleta["paleta"]; titular: string; cuerpo: string;
  ritmo: Ritmo; estilo: string; transicion: string; subtitulos: { estilo: "caja" | "contorno" | "sombra"; palabras: number; adelanto: number };
  musica: { genero: string; energia: "baja" | "media" | "alta" }; camara: string;
  atmosfera?: { hora: string; clima: string; luz: "izq" | "der"; luna?: boolean; cambios?: Array<{ t: number; hora?: string; clima?: string }> };
  /** Objetivo y límites de duración (segundos): el plan de la IA se rechaza si cae fuera de [duracionMin, duracionMax]. */ duracion: number; duracionMin: number; duracionMax: number;
  presentador: boolean; /** Ruta de la imagen del presentador de HOY ("" si el tipo de pieza no lleva o no hay imagen). */ presentadorImagen: string; personajes: boolean; elenco?: string; voces: string[]; conexionVoces?: string;
  exigir: string[]; exigirConImagenes: string[];
  combo: string; combosUsados: string[]; tiposRecientes: string[]; temasRecientes: string[];
  /** Texto para el Director/Guionista: lo que el motor ya fijó y lo que no debe repetir. */
  restricciones: string;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** Lista de usos desde una lista, un JSON o vacío (lo que guarda la tarjeta «Variable guardada»). */
export function parseUsos(v: unknown): Uso[] {
  let x: unknown = v;
  if (typeof x === "string") { const t = x.trim(); if (!t) return []; try { x = JSON.parse(t); } catch { return []; } }
  if (!Array.isArray(x)) return [];
  return x.filter(isObj).map(o => ({ fecha: typeof o.fecha === "string" ? o.fecha.slice(0, 10) : undefined, combo: typeof o.combo === "string" ? o.combo : undefined, tipo: typeof o.tipo === "string" ? o.tipo : undefined, tema: typeof o.tema === "string" ? o.tema : undefined, url: typeof o.url === "string" ? o.url : undefined, estado: typeof o.estado === "string" ? o.estado : undefined }));
}

const FECHA_RE = /^(\d{4})-(\d{2})-(\d{2})/;
/** Fecha AAAA-MM-DD (o ISO) → día UTC en milisegundos; null si no es una fecha real. */
function diaMs(f: string): number | null {
  const m = FECHA_RE.exec(String(f ?? "").trim()); if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]), d = new Date(t);
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? t : null;
}
/** Semana ISO 8601 y su año: la semana 1 es la que trae el primer jueves del año. Lunes = 1 … domingo = 7. */
export function semanaIso(f: string): { anio: number; semana: number; dia: number } {
  const t = diaMs(f); if (t === null) throw new Error(`Plan del día: «${f}» no es una fecha AAAA-MM-DD.`);
  const d = new Date(t), dia = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dia);
  const ini = Date.UTC(d.getUTCFullYear(), 0, 1);
  return { anio: d.getUTCFullYear(), semana: Math.ceil(((d.getTime() - ini) / 86_400_000 + 1) / 7), dia };
}
const localDia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * El plan de rotación del día. `fecha` vacía = hoy (local). `usados` = lo anotado en días anteriores ({fecha, tipo, combo, tema}); solo se miran las
 * fechas ANTERIORES a `fecha` (repetir la misma fecha da el mismo plan). Determinista: mismos datos, mismo plan.
 * `enfoque:"tecnico"` rota solo entre noticia-imagenes, explicacion-terminal, antes-despues y dato-atmosfera; sin enfoque mantiene el orden histórico completo.
 */
export function planDelDia(o: { fecha?: string; usados?: unknown; voces?: unknown; conexionVoces?: unknown; presentador?: unknown; duracion?: unknown; enfoque?: string; cat?: Catalogo } = {}, ahora: Date = new Date()): PlanDia {
  const fecha = String(o.fecha ?? "").trim().slice(0, 10) || localDia(ahora), iso = semanaIso(fecha), t0 = diaMs(fecha)!;
  const usos = parseUsos(o.usados).filter(u => { const t = u.fecha ? diaMs(u.fecha) : null; return t !== null && t < t0; });
  const dentro = (u: Uso, dias: number) => (t0 - diaMs(u.fecha!)!) / 86_400_000 <= dias;
  const indice = iso.semana * 7 + (iso.dia - 1), sem = semillaNum(`${iso.anio}-${String(iso.semana).padStart(2, "0")}-${iso.dia}`);
  // 1) tipo de pieza: rota por día + semana; nunca el mismo de los últimos 2 días (si lo hay anotado)
  const tiposRecientes = usos.filter(u => u.tipo && dentro(u, VENTANA_TIPO_DIAS)).map(u => u.tipo!);
  const idsTecnicos = new Set(["noticia-imagenes", "explicacion-terminal", "antes-despues", "dato-atmosfera"]);
  const tiposElegibles = o.enfoque === "tecnico" ? TIPOS.filter(t => idsTecnicos.has(t.id)) : TIPOS;
  let tipo = tiposElegibles[indice % tiposElegibles.length];
  for (let k = 0; k < tiposElegibles.length; k++) { const c = tiposElegibles[(indice + k) % tiposElegibles.length]; if (!tiposRecientes.includes(c.id)) { tipo = c; break; } }
  // 2) casa × paleta × ritmo: se parte de la semilla y se salta lo usado en los últimos 14 días
  const combosUsados = usos.filter(u => u.combo && dentro(u, VENTANA_COMBOS_DIAS)).map(u => u.combo!);
  const N = tipo.casas.length * tipo.paletas.length * tipo.ritmos.length, ini = sem % N;
  const comboDe = (k: number) => { const a = tipo.casas.length, b = tipo.paletas.length; return { casa: tipo.casas[k % a], fam: tipo.paletas[Math.floor(k / a) % b], ritmo: tipo.ritmos[Math.floor(k / (a * b)) % tipo.ritmos.length] }; };
  let elegido = comboDe(ini);
  for (let k = 0; k < N; k++) { const c = comboDe((ini + k) % N); if (!combosUsados.includes(`${tipo.id}|${c.casa}|${c.fam}|${c.ritmo}`)) { elegido = c; break; } }
  const combo = `${tipo.id}|${elegido.casa}|${elegido.fam}|${elegido.ritmo}`, fam = FAMILIAS[elegido.fam];
  const pick = <T>(l: T[], sh: number) => l[(sem >>> sh) % l.length];
  const musica = pick(tipo.musica, 4), sub = pick(tipo.subtitulos, 6);
  const HORAS = ["amanecer", "dia", "atardecer", "penumbra", "noche"], h0 = (sem >>> 8) % HORAS.length;
  const atmosfera = tipo.atmosfera ? { hora: HORAS[h0], clima: (["ninguno", "niebla", "lluvia", "lluvia-niebla"])[(sem >>> 10) % 4], luz: (sem >>> 12) % 2 ? "der" as const : "izq" as const, ...((HORAS[h0] === "noche" || HORAS[h0] === "penumbra") ? { luna: true } : {}),
    cambios: [{ t: 12, hora: HORAS[(h0 + 1) % HORAS.length] }, { t: 24, hora: HORAS[(h0 + 2) % HORAS.length] }] } : undefined;
  const voces = String(typeof o.voces === "string" ? o.voces : Array.isArray(o.voces) ? o.voces.join(",") : "").split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
  const conPresentador = tipo.presentador && String(o.presentador ?? "").trim() !== "";
  const temasRecientes = usos.filter(u => u.tema && dentro(u, VENTANA_TEMAS_DIAS)).map(u => u.tema!);
  const p: PlanDia = {
    fecha, diaSemana: iso.dia, nombreDia: NOMBRES_DIA[iso.dia - 1], semana: iso.semana, indice, semilla: sem % 100000,
    tipo: tipo.id, tipoNombre: tipo.nombre, operacion: tipo.operacion, idea: tipo.idea,
    casa: elegido.casa, familia: fam.id, familiaNombre: fam.nombre, paleta: fam.paleta, titular: fam.titular, cuerpo: fam.cuerpo,
    ritmo: elegido.ritmo, estilo: pick(tipo.estilos, 2), transicion: pick(tipo.transiciones, 3), subtitulos: { estilo: sub, palabras: 3, adelanto: 0.2 },
    duracion: Math.min(DURACION_MAX, Math.max(DURACION_MIN, Math.round(Number(o.duracion) || DURACION_DEFECTO))), duracionMin: DURACION_MIN, duracionMax: DURACION_MAX,
    musica, camara: tipo.camara, ...(atmosfera ? { atmosfera } : {}), presentador: conPresentador, presentadorImagen: conPresentador ? String(o.presentador).trim() : "", personajes: tipo.personajes,
    ...(tipo.personajes ? { elenco: ELENCOS[(sem >>> 5) % ELENCOS.length] } : {}), voces, ...(typeof o.conexionVoces === "string" && o.conexionVoces.trim() ? {conexionVoces:o.conexionVoces.trim()} : {}),
    exigir: tipo.exigir, exigirConImagenes: tipo.exigirConImagenes, combo, combosUsados, tiposRecientes, temasRecientes, restricciones: "",
  };
  p.restricciones = textoRestricciones(p);
  return p;
}

/** El plan escrito para la IA: lo que ya está decidido por el motor (no se discute) y lo que no debe repetir. */
export function textoRestricciones(p: PlanDia): string {
  const L: string[] = [];
  L.push(`PLAN DEL DÍA (${p.fecha}, ${p.nombreDia}, semana ${p.semana}). Lo fija el motor para que cada día se vea distinto; cúmplelo, no lo cambies. Si lo ignoras, el motor lo impone igual.`);
  L.push(`- TIPO DE PIEZA: ${p.tipoNombre}. ${p.idea}`);
  L.push(`- ESTILO DE CASA (direccion.casa): ${p.casa}. RITMO (direccion.ritmo): ${p.ritmo}. TRANSICIÓN por defecto: ${p.transicion}. Estilo base: ${p.estilo}.`);
  const pl = p.paleta; L.push(`- PALETA «${p.familiaNombre}» (direccion.paleta): fondo ${pl.fondo}${pl.fondo2 ? `, fondo2 ${pl.fondo2}` : ""}, texto ${pl.texto}, acento ${pl.acento}, acento2 ${pl.acento2}. Tipografía: titular ${p.titular}, cuerpo ${p.cuerpo}. Usa esos colores por nombre en los prompts de imagen.`);
  L.push(`- DURACIÓN: unos ${p.duracion} s; el plan se rechaza si dura menos de ${p.duracionMin} s o más de ${p.duracionMax} s. PRESUPUESTO: unas ${Math.floor(p.duracion * 2.2)} palabras de narración o diálogo EN TOTAL, con frases completas y pausas de comprensión; los gestos y las pausas ya cuentan. ${p.operacion === "historia" ? "Reparte la historia por acciones y reacciones en 3 escenarios." : `Unos ${Math.round(p.duracion / 3.4)} cambios visuales; una frase puede continuar sobre varios golpes, sin cortarla.`} Apunta a ${p.duracion} s, no a más.`);
  L.push(`- SUBTÍTULOS: estilo ${p.subtitulos.estilo}, ${p.subtitulos.palabras} palabras por vez. MÚSICA: ${p.musica.genero}, energía ${p.musica.energia}. CÁMARA: ${p.camara}.`);
  if (p.atmosfera) L.push(`- ATMÓSFERA: hora ${p.atmosfera.hora}, clima ${p.atmosfera.clima}, luz desde la ${p.atmosfera.luz === "izq" ? "izquierda" : "derecha"}${p.atmosfera.luna ? ", con luna" : ""}; la hora cambia durante el video (cambios de ~1 s, no cortes).`);
  if (p.exigir.length) L.push(`- FORMATOS OBLIGATORIOS (el plan se rechaza si faltan): ${p.exigir.map(x => `«${x}»`).join(", ")}${p.exigirConImagenes.length ? `; y, como hay imágenes locales, también ${p.exigirConImagenes.map(x => `«${x}»`).join(", ")}` : ""}.`);
  if (p.presentador) L.push("- PRESENTADOR: lleva presentador (guion.presentador) en las escenas con voz.");
  if (p.personajes) L.push(`- PERSONAJES: sí. Elenco del día: ${p.elenco}. Cada personaje con silueta ancla, expresiones y gestos, y una voz distinta.`);
  L.push("- FONDOS: distintos entre escenas (cambia de imagen, de formato con fondo propio o de hora del día), pensados como piezas intercambiables.");
  if (p.combosUsados.length) L.push(`- NO repitas estas combinaciones usadas en los últimos ${VENTANA_COMBOS_DIAS} días (tipo|casa|paleta|ritmo): ${p.combosUsados.slice(-14).join(" · ")}.`);
  return L.join("\n");
}

// ---------------------------------------------------------------- imponer el plan sobre un guion validado
/** ¿El guion trae este formato? Admite «a|b». */
const trae = (g: Guion, f: string) => f.split("|").some(x => g.escenas.some(e => e.formato === x));
/** Formatos del plan del día que le faltan al guion (para devolverle el motivo a la IA). */
export function formatosQueFaltan(g: Guion, p: Pick<PlanDia, "exigir" | "exigirConImagenes">, conImagenes: boolean): string[] {
  return [...p.exigir, ...(conImagenes ? p.exigirConImagenes : [])].filter(f => !trae(g, f));
}

/**
 * Impone sobre el guion lo que el plan del día fijó por código: estilo de casa, ritmo, transición, paleta y tipografía, estilo de subtítulos, música,
 * atmósfera (en los tipos que la llevan) y una voz distinta por personaje. Devuelve una copia validada; si la copia no validara, deja el guion intacto.
 */
export function aplicarPlanDia(guion: Guion, plan: PlanDia, cat: Catalogo = catalogo()): { guion: Guion; cambios: string[] } {
  const g = JSON.parse(JSON.stringify(guion)) as Guion, cambios: string[] = [];
  if (cat.estilos[plan.estilo] && g.estilo !== plan.estilo) { g.estilo = plan.estilo; cambios.push(`estilo ${plan.estilo}`); }
  const dir = (g.direccion = g.direccion ?? ({} as never)) as NonNullable<Guion["direccion"]>;
  const fams = tipografiasDisponibles(cat.fuentes), tit = fams.find(f => f.toLowerCase() === plan.titular.toLowerCase()), cue = fams.find(f => f.toLowerCase() === plan.cuerpo.toLowerCase());
  if (dir.casa !== plan.casa) { dir.casa = plan.casa; cambios.push(`casa ${plan.casa}`); }
  if (dir.ritmo !== plan.ritmo) { dir.ritmo = plan.ritmo; cambios.push(`ritmo ${plan.ritmo}`); }
  if (dir.transicion !== plan.transicion) { dir.transicion = plan.transicion; cambios.push(`transición ${plan.transicion}`); }
  const pal = dir.paleta; if (!pal || pal.fondo?.toLowerCase() !== plan.paleta.fondo.toLowerCase() || pal.acento?.toLowerCase() !== plan.paleta.acento.toLowerCase()) { dir.paleta = { ...plan.paleta } as never; delete dir.paletaDesde; cambios.push(`paleta ${plan.familia}`); }
  if (tit || cue) { dir.tipografia = { ...(dir.tipografia ?? {}), ...(tit ? { titular: tit } : {}), ...(cue ? { cuerpo: cue } : {}) }; }
  dir.semilla = plan.semilla;
  if (plan.atmosfera) { dir.atmosfera = { ...plan.atmosfera } as never; cambios.push(`atmósfera ${plan.atmosfera.hora}/${plan.atmosfera.clima}`); }
  g.subtitulos = { ...(g.subtitulos && g.subtitulos.modo !== "off" ? g.subtitulos : { modo: "frase" as const }), estilo: plan.subtitulos.estilo, palabras: plan.subtitulos.palabras, adelanto: plan.subtitulos.adelanto } as never;
  const m = g.audio?.musica;
  if (!(m && typeof m === "object" && "archivo" in m)) { g.audio = { ...(g.audio ?? {}), sfx: g.audio?.sfx ?? "auto", musica: { genero: plan.musica.genero as "lofi", energia: plan.musica.energia, semilla: plan.semilla % 997 } }; cambios.push(`música ${plan.musica.genero}`); }
  if (g.historia?.personajes?.length) {
    const n = g.historia.personajes.length;
    g.historia.personajes.forEach((p, i) => {
      const vel = n === 1 ? 0 : Math.round((-2 + (4 * i) / (n - 1)) * 10) / 10, v = { ...(p.voz ?? {}) };
      if (plan.voces[i]) {
        v.voz = plan.voces[i];
        if (plan.conexionVoces) v.conexion = plan.conexionVoces;
      }
      if (v.velocidad === undefined || g.historia!.personajes.some((q, j) => j < i && q.voz?.velocidad === v.velocidad && !v.voz)) v.velocidad = vel;
      p.voz = v;
    });
    cambios.push(`voz distinta por personaje (${n})`);
  }
  const v = validarGuion(g, cat);
  if (!v.ok || !v.guion) return { guion, cambios: [`no se pudo imponer el plan del día: ${v.errores.slice(0, 2).join(" ")}`] };
  return { guion: v.guion, cambios };
}

// ---------------------------------------------------------------- el plan de dirección, legible
const CLAVES_VOZ = new Set(["imagen", "icono", "id", "acento", "etiqueta"]);
const textos = (v: unknown, out: string[] = [], clave = ""): string[] => {
  if (typeof v === "string") { if (!CLAVES_VOZ.has(clave) && v.trim() && !/^(#|__|~|\/)/.test(v)) out.push(v.replace(/\s+/g, " ").trim()); }
  else if (Array.isArray(v)) v.forEach(x => textos(x, out, clave));
  else if (isObj(v)) for (const [k, x] of Object.entries(v)) textos(x, out, k);
  return out;
};
const r1 = (n: number) => Math.round(n * 10) / 10;
export interface NoticiaPlan { titulo?: string; url?: string; fuente?: string }

/**
 * El plan de dirección del día como texto legible (para que el dueño lea qué se decidió): tipo de pieza y combinación, y escena a escena el encuadre,
 * la cámara, la luz, el fondo, el ritmo, el texto en pantalla y la voz; en una historia, el elenco, los escenarios y cada línea con su gesto.
 */
export function planLegible(plan: PlanDia, dir: { titulo?: string; guion?: Guion; imagenes?: Array<{ escena: number; prompt: string }>; musica?: { descripcion?: string } }, noticia: NoticiaPlan = {}, extra: { hoja?: string; resumen?: string; avisos?: string[] } = {}, cat: Catalogo = catalogo()): string {
  const L: string[] = [];
  L.push(`VIDEO DIARIO — ${plan.fecha} (${plan.nombreDia}, semana ${plan.semana})`, "=".repeat(60));
  if (noticia.titulo) L.push(`Noticia: ${noticia.titulo}`);
  if (noticia.fuente) L.push(`Fuente: ${noticia.fuente}`);
  if (noticia.url) L.push(`Enlace: ${noticia.url}`);
  L.push("", `TIPO DE PIEZA: ${plan.tipoNombre}`, `  ${plan.idea}`);
  L.push(`COMBINACIÓN DEL DÍA: casa ${plan.casa} · paleta ${plan.familiaNombre} · ritmo ${plan.ritmo} · transición ${plan.transicion} · estilo ${plan.estilo}`);
  L.push(`  clave de rotación: ${plan.combo}`);
  const pl = plan.paleta; L.push(`  colores: fondo ${pl.fondo} · texto ${pl.texto} · acento ${pl.acento} · acento2 ${pl.acento2} · tipografía ${plan.titular}/${plan.cuerpo}`);
  L.push(`  subtítulos: ${plan.subtitulos.estilo}, ${plan.subtitulos.palabras} palabras por vez · música: ${plan.musica.genero} (${plan.musica.energia})${dir.musica?.descripcion ? ` — «${dir.musica.descripcion}»` : ""}`);
  if (plan.atmosfera) L.push(`  atmósfera: hora ${plan.atmosfera.hora}, clima ${plan.atmosfera.clima}, luz desde ${plan.atmosfera.luz === "izq" ? "la izquierda" : "la derecha"}`);
  const g = dir.guion; if (!g) return L.join("\n");
  const comp = compilarGuion(g, { cat });
  L.push("", `DIRECCIÓN: «${dir.titulo ?? g.titulo ?? ""}» — ${g.aspecto}, ${r1(comp.total)} s, ${comp.escenas.length} escenas${g.direccion?.casa ? `, casa ${g.direccion.casa}` : ""}.`, "");
  if (g.historia) {
    L.push("ELENCO");
    for (const p of g.historia.personajes) L.push(`  - ${p.nombre} (${p.id}): rasgos fijos ${(p.ancla ?? []).join(", ") || "—"}${p.voz ? ` · voz ${p.voz.voz ? p.voz.voz : "del equipo"}, velocidad ${p.voz.velocidad ?? 0}` : ""}`);
    L.push("ESCENARIOS");
    for (const e of g.historia.escenarios) L.push(`  - ${e.id}: fondo ${e.fondo}, luz ${e.luz ?? "dia"}${e.imagen && !/^__/.test(String(e.imagen)) ? " (imagen generada)" : ""}`);
    L.push("");
  }
  comp.escenas.forEach((e, i) => {
    const ori = g.escenas[i], ini = r1(e.ini);
    L.push(`ESCENA ${i + 1} — ${e.formato} · ${r1(e.dur)} s (desde ${ini} s)`);
    const enc = e.camara ?? ori.camara; L.push(`  Encuadre y movimiento: ${enc ? "cámara «" + enc + "»" : e.formato === "lamina" ? "cámara virtual que recorre la lámina zona por zona" : "plano fijo del formato (se mueve por dentro)"}`);
    if (e.trans) L.push(`  Transición de entrada: ${e.trans.tipo} (${e.trans.dur} s)`);
    const at = e.atmosfera ?? g.direccion?.atmosfera; if (at) L.push(`  Luz y atmósfera: hora ${at.hora ?? "—"}, clima ${at.clima ?? "ninguno"}`);
    else L.push(`  Luz: ${g.direccion?.luz?.velo && g.direccion.luz.velo !== "ninguno" ? "velo " + g.direccion.luz.velo : "la del estilo"}${g.direccion?.luz?.vineta ? `, viñeta ${g.direccion.luz.vineta}` : ""}${g.direccion?.casa === "brutalista" ? ", sombra dura" : g.direccion?.casa === "brillo" ? ", brillo de acento" : ""}`);
    const im = dir.imagenes?.find(x => x.escena === i + 1);
    if (typeof ori.datos.imagen === "string" || im) L.push(`  Fondo: imagen generada en este equipo${im ? ` — «${im.prompt}»` : ""}`);
    else L.push(`  Fondo: ${ori.estilo ?? g.direccion?.fondo?.tipo ?? "el del estilo"}${["lamina", "dividida", "comparador", "paisaje", "terminal"].includes(e.formato) ? " (el formato dibuja el suyo)" : ""}`);
    if (e.h) {
      const d = ori.datos as unknown as { escenario?: string; luz?: string };
      L.push(`  Escenario: ${d.escenario ?? "—"} · luz ${d.luz ?? "la del escenario"}`);
      for (const a of ((ori.datos as unknown as { acciones?: Array<Record<string, unknown>> }).acciones ?? [])) {
        const p = [a.quien ? String(a.quien) : "", a.dice ? `dice «${String(a.dice)}»` : "", a.titulo ? `título «${String(a.titulo)}»` : "", a.expresion ? `expresión ${String(a.expresion)}` : "", a.gesto ? `gesto ${String(a.gesto)}` : "", a.reaccion ? `reacciona: ${String(a.reaccion)}` : "", a.camara ? `plano ${String(a.camara)}` : ""].filter(Boolean);
        if (p.length) L.push(`    · ${p.join(" · ")}`);
      }
    } else {
      const t = [...new Set(textos(ori.datos))].slice(0, 8).join(" · "); if (t) L.push(`  Texto en pantalla: ${t.length > 360 ? t.slice(0, 357) + "…" : t}`);
      if (ori.golpes?.length) L.push(`  Golpes: ${ori.golpes.map(x => `${x.de}–${x.a} ${x.que}`).join(" | ")}`);
      if (ori.voz) L.push(`  Voz: «${ori.voz}»`);
    }
    L.push(`  Ritmo: ${g.direccion?.ritmo ?? "medio"}${e.vozSeg ? `, voz de ${r1(e.vozSeg)} s` : ""}`, "");
  });
  if (extra.resumen) L.push("CONTROL DE CALIDAD (hoja de contacto)", extra.resumen, "");
  if (extra.hoja) L.push(`Hoja de contacto: ${extra.hoja}`);
  if (extra.avisos?.length) L.push("AVISOS DEL DIRECTOR", ...extra.avisos.map(a => "  - " + a));
  return L.join("\n").trimEnd() + "\n";
}
