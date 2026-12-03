import { catalogo, validarGuion, compilarGuion, docGuionVideo, parseGuion, GENEROS_MUSICA, ASPECTOS, POSICIONES_PRESENTADOR, MARCOS_PRESENTADOR, type Catalogo, type Guion, type Aspecto } from "./guion";
import { EXPRESIONES, ESCENARIOS_CODIGO, LUCES, docHistoria, type DatosEscena } from "./historia";
import { PD, RITMOS, VELOS, FONDOS_DIR, PATRONES, CAMARAS, TRANSICIONES_DIRECCION, CASAS, HORAS_ATM, CLIMAS_ATM, semillaNum, tipografiasDisponibles } from "./direccion";
import { evaluarGuion, gruposFoto, lisoDe, acotarCrudo, corregirMecanico, FORMATOS_CAMARA_PROPIA, FORMATOS_GANCHO, FORMATOS_VISUALES, GOLPE_MIN, GOLPE_MAX } from "./reglas";
import type { MetricasVideo } from "./hoja";
import { aplicarPlanDia, formatosQueFaltan, type PlanDia } from "./rotacion";
import { REGLAS_NARRATIVAS, materialNarrativo, rotuloEntero, golpesNarrativos, normalizarAfirmacionesVisuales } from "./guionEditorial";
import { segundosDeVoz, PALABRAS_POR_SEG, fallasDe, marcaDe } from "./leccionesDirector";
import { docSonido } from "./sonido";
import { enrutar, type CampoFalla, type Falla, type Responsable } from "./veredicto";

/**
 * DIRECTOR DE VIDEO — la IA arma la pieza completa a partir de un tema o de datos (una noticia), en vez de rellenar una plantilla fija.
 *
 * Pide un «plan de dirección» JSON: (a) guion narrado escena a escena, (b) guion artístico (formato por escena, paleta, tipografía, ritmo, transiciones,
 * cámara, luz), (c) la descripción en inglés de la imagen de cada escena que la pida, (d) la música. El plan se VALIDA contra el mismo código que dibuja
 * el video; si no valida, el error vuelve a la IA y reintenta hasta 2 veces; si aun así falla, cae a una dirección segura derivada del tema (paleta por
 * semilla) y lo avisa. El catálogo que ve la IA se genera del código (formatos, campos, límites, dirección), nunca escrito a mano.
 */
/** Campos internos (no se dibujan ni se narran): si pasan del largo se recortan y se avisa, sin rechazar el plan. */
const RECORTE_TOLERADO: ReadonlyArray<readonly [string, string]> = [["simulacion", "idea"]];
export const DIRECTOR_REINTENTOS = 2;
export const DIRECTOR_MAX_IMAGENES = 3;
export const OBJETIVOS = ["informar", "vender", "explicar"] as const;
export type Objetivo = (typeof OBJETIVOS)[number];

/** `animarImagen` + `movimiento`: el Director de arte pide que esta imagen se anime con el video local (clip de ~3,4 s). Solo con `maxClips` > 0 en la tarjeta. */
export interface PlanImagen { escena: number; prompt: string; animarImagen?: boolean; movimiento?: string }
export interface PlanMusica { genero: (typeof GENEROS_MUSICA)[number]; energia: "baja" | "media" | "alta"; descripcion: string }
export interface PlanDireccion { titulo: string; guion: Guion; imagenes: PlanImagen[]; musica: PlanMusica }
export interface PlanValidado { ok: boolean; errores: string[]; avisos: string[]; plan?: PlanDireccion; /** true = el plan está bien armado y solo incumple reglas de dirección. */ soloReglas?: boolean; /** true = lo único que incumple son las reglas del plan del día (formatos o duración): sirve como último recurso antes de la dirección segura. */ soloPlanDia?: boolean }
export interface DirectorEntrada {
  tema?: string; datos?: unknown; objetivo?: Objetivo | string; duracion?: number; aspecto?: Aspecto | string; tono?: string;
  /** Ruta de la imagen del presentador (opcional): se agrega como capa a todas las escenas narradas. */
  presentador?: string; presentadorPosicion?: string;
  semilla?: number | string; maxImagenes?: number;
  /** Cuántas imágenes puede pedir animar (`animarImagen`), de 0 (apagado) a DIRECTOR_MAX_CLIPS. Solo se enciende si el video local está configurado. */
  maxClips?: number;
  /** true = hay generación local de imágenes configurada (el Director DEBE pedir 1 a 3 imágenes); false = no la hay (compensa con piezas por código). Sin dato: no se exige ni se descarta. */
  imagenesLocales?: boolean;
  /** Correcciones tras medir el video dibujado (0 o 1; por defecto 1 si el host sabe medir). */
  revisiones?: number;
  /** Plan del día (rotación diaria, ver rotacion.ts): se le entrega a la IA como restricciones, se exigen sus formatos y el motor lo impone sobre el guion. */
  plan?: PlanDia;
  /** Lecciones aprendidas de videos anteriores (leccionesDirector.ts) y, al subir de modelo, lo que falló en el nivel anterior. */
  lecciones?: string;
}
export interface DirectorResultado {
  titulo: string; guion: Guion; imagenes: PlanImagen[]; musica: PlanMusica; avisos: string[];
  /** true = la IA no entregó un plan válido y se usó la dirección segura. */
  segura: boolean; intentos: number; errores: string[];
  /** true = la IA incumplió reglas de dirección tras los reintentos y el motor corrigió el plan por código. */
  corregida?: boolean;
  /** Correcciones hechas tras medir el video (0 o 1). */
  revisiones?: number;
  /** Resumen en texto de la última medición (hoja de contacto). */
  metricas?: string;
  /** Motivo de rechazo de cada intento que no validó (para saber por qué el Director tardó: cada llamada a la IA son ~1 minuto). */
  rechazos?: string[];
  /** Llamadas a la IA que hizo el Director (planes + la corrección tras medir). */
  llamadas?: number;
  /** Última medición del plan (tras la corrección): true = pasa todas las reglas, incluida la duración con voz; undefined = no se pudo medir. */
  aprobado?: boolean;
  /** Reglas que siguen fallando en la última medición. */
  fallas?: Array<{ id: string; detalle: string }>;
  /** Peldaño de la escalera de modelos que dejó el plan (nombre del modelo) y los que se probaron antes. */
  nivel?: string; escalado?: string[];
}
export type LlamarIA = (system: string, prompt: string) => Promise<string>;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

// ---------------------------------------------------------------- catálogo para el prompt (todo sale del código)
/** Texto de la dirección dinámica generado de las constantes y validadores reales. */
export function docDireccion(cat: Catalogo = catalogo()): string {
  const fam = tipografiasDisponibles(cat.fuentes);
  return [
    "## DIRECCIÓN (guion.direccion, todo opcional; sobreescribe al estilo)",
    `paleta {fondo, texto, acento, fondo2?, acento2?, tenue?} en #hex (el motor GARANTIZA contraste: texto ≥ 4,5:1 y acentos ≥ 3:1 contra el fondo; igual elige colores que ya contrasten) · paletaDesde "imagen" (la paleta sale de la imagen principal)`,
    `tipografia {titular, cuerpo: SOLO ${fam.join(" | ")}, pesoTitular?, pesoCuerpo? (100-900), mayusculas?} · ritmo ${RITMOS.join("|")} (calmo = más lento y más aire; rapido = cortes cortos)`,
    `transicion (por defecto y por escena): ${TRANSICIONES_DIRECCION.join("|")} · camara por escena: ${CAMARAS.join("|")}`,
    `luz {velo: ${VELOS.join("|")}, viñeta 0-1, grano 0-1, tinte {color, intensidad 0-1}, desenfoqueFondo 0-40} (se aplica a las imágenes de fondo)`,
    `fondo {tipo: ${FONDOS_DIR.join("|")}, colores?:[#hex…], angulo?, patron?: ${PATRONES.join("|")}, escala?, imagen?} · semilla (número o texto: misma semilla = mismo video)`,
    `presentador {imagen, posicion: ${POSICIONES_PRESENTADOR.join("|")}, marco: ${MARCOS_PRESENTADOR.join("|")}, tamano?}: personaje que «habla» en las escenas con voz. Se mueve según la amplitud del audio; NO sincroniza labios: no lo prometas.`,
    "Formato «avatar» {imagen*, posicion, marco, texto, sub}: un personaje guía en grande (usa su campo «voz» de la escena).",
    `casa (estilo de casa): ${CASAS.join(" | ")} — brutalista = sombra dura sin desenfoque y bordes gruesos; brillo = brillo de acento en el borde; collage = papel recortado con sombra suave; vector = formas planas sin sombra.`,
    `atmosfera (en direccion o por escena) {hora: ${HORAS_ATM.join("|")}, clima: ${CLIMAS_ATM.join("|")}, luz: izq|der, luna?, bucle?, cambios:[{t, hora?, clima?}]}: tinte por hora del día con transición de ~1 s, lluvia, niebla con paralaje, halo de luna; con bucle:true el último cuadro iguala al primero.`,
    "Por escena: \"golpes\":[{de, a, que}] (segundos, o cuadros con \"22f\" o \"en\":\"cuadros\"): cada idea en pantalla; con «impacto», «flash» o «pulso» en «que» la cámara da un golpe en ese cuadro exacto. En una «lamina», la zona j llega justo en el golpe j. Subtítulos: {modo, estilo: caja|contorno|sombra, palabras: 2-4, adelanto: 0.15-0.25}: caja grande con la palabra *clave* resaltada.",
  ].join("\n");
}

/** Las reglas de dirección tal como las ve la IA (las mismas que el código comprueba). */
/** Un plan completo y válido, GENERADO por el motor (no escrito a mano): así el ejemplo nunca se desactualiza respecto de las reglas. */
export function ejemploDePlan(cat: Catalogo = catalogo()): string {
  const p = direccionSegura({ tema: "¿Tu planta necesita más agua?", datos: "¿Tu planta se marchita aunque la riegas todos los días? El exceso de agua puede pudrir sus raíces. Comprueba la humedad de la tierra antes de volver a regar.", objetivo: "explicar", semilla: 5 }, cat);
  const g = JSON.parse(JSON.stringify(p.guion)) as Record<string, unknown>; delete g.version; delete g.red;
  const d = g.direccion as Record<string, unknown> | undefined; if (d) delete d.ajustes;
  return JSON.stringify({ titulo: p.titulo, guion: g, imagenes: [], musica: p.musica });
}
/** Los límites reales que la IA debe respetar, sacados del código y del catálogo (no escritos a mano). */
export function limitesReales(cat: Catalogo = catalogo()): string {
  const pg = cat.formatos.subtitulo?.campos.find(c => c.clave === "palabrasPorGrupo");
  return `LÍMITES REALES (los comprueba el código): «prompt» de imagen de 20 a ${PROMPT_IMAGEN_MAX} caracteres (más largo se recorta en la última frase; más corto se rechaza)${pg ? `; formato subtitulo: palabrasPorGrupo de ${pg.min ?? 1} a ${pg.max ?? 3}` : ""}; subtitulos.palabras 2 a 4; transicion.dur 0,1 a 1 s; luz.viñeta/grano/tinte.intensidad 0 a 1. Los números fuera de rango se acotan solos, y si falta «camara» en una escena de más de 3 s o el cierre o el fondo, el motor los pone: pero TÚ elígelos con intención (la cámara y el fondo por defecto son genéricos).`;
}

export function reglasDelDirector(imagenesLocales?: boolean, cat?: Catalogo): string {
  return [
    "## REGLAS DE DIRECCIÓN (el motor las comprueba; si no cumples te devuelve el motivo)",
    `1. GANCHO DE CONTRASTE en los primeros 2 s: nunca un título ni un logo quietos. Abre con uno de: ${FORMATOS_GANCHO.slice(0, 12).join(", ")}…`,
    `2. GOLPES VISUALES de ${GOLPE_MIN} a ${GOLPE_MAX} s (${1.2} a ${1.6} s en una galería rápida con «tira-film»). Una frase completa puede abarcar varios golpes: revela detalles, acciones o comparaciones sin mutilar la voz. Declara «golpes» dentro de una escena larga.`,
    "3. Al menos 3 formatos distintos y NINGUNO tres veces seguidas. Mezcla texto con piezas de prueba (lamina, dividida, comparador, terminal, contador, tabla-barras, tira-film, tarjeta-codigo, ventana-app).",
    "4. Fondo NO liso en la mayoría de las escenas (direccion.fondo malla, degradado o patron) o formatos con imagen, lámina, dividida o personajes.",
    "5. Al menos un movimiento de cámara en cada escena de más de 3 s («camara»: acercar, alejar, izquierda, derecha, arriba, abajo, orbita) salvo formatos que ya se mueven (lámina, comparador, tira-film, historia, paisaje…).",
    "6. Cierra con un llamado a la acción en caja grande: la última escena es «cta».",
    "7. Paleta corta: un fondo + un neutro + 1 o 2 acentos (direccion.paleta {fondo, texto, acento, acento2}). Saturación alta solo en el foco; el acento marca qué importa. Luz con intención: velo o viñeta sobre imágenes; sombra dura O brillo de acento (casa), nunca mezcladas.",
    imagenesLocales === true
      ? "8. HAY generación local de imágenes: PIDE de 1 a 3 («imagenes»: [{escena, prompt}]). Cada prompt en INGLÉS y CINEMATOGRÁFICO: encuadre (close-up, wide, low angle…), lente (35 mm, 85 mm, shallow depth of field), dirección y dureza de la luz (soft side light, hard rim light), hora (golden hour, blue hour, night), paleta coherente con la del video (nombra los colores) y textura (film grain, matte, concrete). Sin texto, logos, marcas ni personas reales. Úsalas en «imagen-fondo» con camara y con direccion.luz (velo/viñeta)."
      : imagenesLocales === false
        ? "8. NO hay generación local de imágenes: no pidas «imagenes». Compensa con piezas hechas por código (lamina, dividida, comparador, terminal, contador, tabla-barras, tira-film, personajes con «historia», atmosfera) y NUNCA armes el video con puras escenas de texto."
        : "8. Si pides imágenes, máximo 3, en inglés, cinematográficas (encuadre, lente, luz, hora, paleta, textura). Compensa también con piezas hechas por código; NUNCA armes el video con puras escenas de texto.",
    limitesReales(cat),
  ].join("\n");
}

/** Tope duro de clips animados por video (cada uno tarda ~3 minutos de GPU). */
export const DIRECTOR_MAX_CLIPS = 2;
const MOVIMIENTO_NUEVO = /\b(appear(s|ing)?|enters?|entering|walks? in|walking in|suddenly|transforms? (in)?to|turns? into|morphs? into|new (object|person|character|figure|element)s?|another (person|object|character))\b/i;
/** Cuánto vale `maxClips`: entero entre 0 y DIRECTOR_MAX_CLIPS. */
export const clipsPermitidos = (v: unknown): number => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.max(0, Math.min(DIRECTOR_MAX_CLIPS, n)) : 0; };
/** Valida el «movimiento» de un clip: inglés, de 15 a 300 caracteres y SIN objetos ni acciones nuevas (el modelo los inventa y deforma la escena). */
export function validarMovimiento(v: unknown): { ok: boolean; texto: string; motivo?: string } {
  const t = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  if (t.length < 15) return { ok: false, texto: t, motivo: "«movimiento» es obligatorio con animarImagen (inglés, de 15 caracteres o más: cámara lenta, luz o sombras)" };
  if (t.length > 300) return { ok: false, texto: t, motivo: "«movimiento» pasa de 300 caracteres" };
  if (ESPANOL.test(t)) return { ok: false, texto: t, motivo: "«movimiento» debe estar en INGLÉS" };
  if (MOVIMIENTO_NUEVO.test(t)) return { ok: false, texto: t, motivo: "«movimiento» agrega algo nuevo (aparece, entra, se transforma…); describe solo cómo se mueve lo que YA está en la imagen" };
  return { ok: true, texto: t };
}
export const esSi = (v: unknown) => v === true || ["si", "sí", "true", "1"].includes(String(v ?? "").trim().toLowerCase());
/** Texto que se agrega a los prompts del Director cuando se permiten clips. */
export function reglaAnimar(max: number): string {
  return max > 0 ? `ANIMAR (opcional, máximo ${max} imagen(es) en TODO el video): si una imagen gana con movimiento, márcala con "animarImagen": true y "movimiento": "<en INGLÉS>". El movimiento describe SOLO cómo se mueve lo que YA está en la imagen: cámara lenta (very slow subtle camera push-in), luz que cambia suave, sombras que se desplazan, un gesto leve de algo que ya aparece. NUNCA agregues objetos, personas ni acciones nuevas. Cada clip tarda ~3 minutos de GPU: elige las imágenes que más lo valen (el gancho o la escena clave).` : "";
}

export function promptSistemaDirector(cat: Catalogo = catalogo(), maxImagenes = DIRECTOR_MAX_IMAGENES, o: { imagenesLocales?: boolean; maxClips?: number } = {}): string {
  const animar = reglaAnimar(o.imagenesLocales === false ? 0 : clipsPermitidos(o.maxClips));
  return [
    "Eres el DIRECTOR de un video corto hecho por código. Recibes un tema o un dato y entregas SOLO un objeto JSON (sin texto fuera del JSON) con este plan:",
    `{"titulo":"…","guion":{"aspecto":"${ASPECTOS.join("|")}","estilo":"<id de estilo: punto de partida>","direccion":{…},"subtitulos":{"modo":"palabra|frase|off"},"escenas":[{"formato":"<id>","datos":{…},"voz":"texto a narrar","dur"?:n,"camara"?:"…","transicion"?:{"tipo":"…"}}]},"imagenes":[{"escena":<n desde 1>,"prompt":"<imagen en inglés>"}],"musica":{"genero":"${GENEROS_MUSICA.join("|")}","energia":"baja|media|alta","descripcion":"<ánimo, en inglés, para generar música>"}}`,
    `Reglas: la dirección debe salir del CONTENIDO (dos temas distintos no llevan la misma paleta, ritmo ni formatos); elige la paleta por el ánimo del tema, el ritmo por el objetivo (vender = rapido, explicar = calmo, informar = medio) y usa cámara y luz con intención. Máximo ${maxImagenes} imágenes y solo en escenas con campo «imagen». Cada «prompt» de imagen va en INGLÉS y describe encuadre, lente, iluminación, ánimo y paleta coherente con la dirección; SIN texto escrito, SIN logos, SIN marcas, SIN personas reales ni famosas. Escribe en español de Chile; no inventes cifras ni citas. En noticias, puedes explicar y contrastar con precisión las afirmaciones; atribuye las promesas y mediciones a quien corresponde. El crédito, nombre del medio o enlace puede estar en el texto del post, pero no se narra ni se pone como placa en el video.`,
    "Dirige cada cambio de plano desde una acción. Combina el espacio completo con un detalle que muestre qué causa el cambio y una reacción. Alterna una acción rápida con una pausa legible. Mantén una silueta, un objeto y la dirección de luz entre planos relacionados. En musica.descripcion especifica el motivo, los instrumentos, su entrada o retirada y dónde baja la densidad bajo una frase de voz.",
    REGLAS_NARRATIVAS, reglasDelDirector(o.imagenesLocales, cat), docGuionVideo(cat), docDireccion(cat), docSonido(),
    ...(animar ? [animar] : []),
    `EJEMPLO de plan completo y válido (generado por el motor; es solo un ejemplo de forma: no lo copies, dirige TU tema): ${ejemploDePlan(cat)}`,
  ].join("\n\n");
}

export function promptUsuarioDirector(e: DirectorEntrada, errores: string[] = [], previo?: string): string {
  const L: string[] = [];
  L.push(`Objetivo: ${e.objetivo || "informar"}. Duración aproximada: ${e.duracion || 30} s. Aspecto: ${e.aspecto || "9:16"}. Tono: ${e.tono || "cercano y claro"}.`);
  if (e.presentador) L.push(`Hay presentador (imagen del personaje): ponlo en guion.presentador {imagen: "${e.presentador}"}; las escenas llevan «voz».`);
  if (e.plan) L.push(e.plan.restricciones);
  if (e.tema) L.push(`TEMA: ${e.tema}`);
  if (e.datos !== undefined && e.datos !== "") L.push(`DATOS (úsalos tal cual, no inventes más):\n${typeof e.datos === "string" ? e.datos : JSON.stringify(e.datos)}`);
  if (e.lecciones) L.push(e.lecciones);
  if (errores.length) L.push(`Tu respuesta anterior NO validó. Corrige TODO esto y devuelve el JSON completo otra vez:\n- ${errores.slice(0, 12).join("\n- ")}${previo ? `\nTu respuesta anterior empezaba así: ${previo.slice(0, 300)}` : ""}`);
  return L.join("\n");
}

// ---------------------------------------------------------------- validación del plan
/**
 * Recorte mecánico de una historia que se pasa de la duración del plan del día (último recurso, cuando la IA no la acortó tras los reintentos):
 * quita líneas de diálogo, siempre la más larga de las que NO abren ni cierran su escena, hasta que la duración estimada cabe. No inventa texto.
 */
export function recortarHistoria(g: Guion, max: number, cat: Catalogo = catalogo()): { guion: Guion; quitadas: number } {
  const c = JSON.parse(JSON.stringify(g)) as Guion; let quitadas = 0;
  const palabrasDe = (t: string) => t.replace(/\*/g, "").trim().split(/\s+/).filter(Boolean).length;
  for (let vuelta = 0; vuelta < 24 && compilarGuion(c, { cat }).total > max; vuelta++) {
    let mejor: { e: number; a: number; w: number } | null = null;
    c.escenas.forEach((es, ie) => {
      if (es.formato !== "historia") return;
      const acc = (es.datos as unknown as DatosEscena).acciones, idx = acc.map((a, i) => (a.dice && !a.titulo ? i : -1)).filter(i => i >= 0);
      idx.slice(1, -1).forEach(i => { const w = palabrasDe(acc[i].dice!); if (!mejor || w > mejor.w) mejor = { e: ie, a: i, w }; });
    });
    if (!mejor) break;
    const m = mejor as { e: number; a: number; w: number };
    (c.escenas[m.e].datos as unknown as DatosEscena).acciones.splice(m.a, 1); quitadas++;
  }
  const v = validarGuion(c, cat);
  return v.ok && v.guion && quitadas ? { guion: v.guion, quitadas } : { guion: g, quitadas: 0 };
}
/** El video del plan del día debe durar entre `duracionMin` y `duracionMax` (30 a 45 s): el motivo para la IA, o null si cabe. */
export function errorDuracion(total: number, p: Pick<PlanDia, "duracion" | "duracionMin" | "duracionMax">): string | null {
  if (total <= p.duracionMax && total >= p.duracionMin) return null;
  return `El plan dura ${Math.round(total)} s y el plan del día exige entre ${p.duracionMin} y ${p.duracionMax} s (objetivo ${p.duracion} s): ${total > p.duracionMax ? "reescribe con menos ideas secundarias y frases completas; reduce las pausas sobrantes sin cortar palabras ni acelerar la comprensión" : "agrega un ejemplo o consecuencia relevante, sin rellenar repitiendo el título"}.`;
}
const PLACEHOLDER = (n: number) => `__imagen-escena-${n}.png`;
/** Marcador de la imagen generada de la escena n (lo reemplaza aplicarImagenes con la ruta real). */
export const placeholderImagen = PLACEHOLDER;
const TEXTO_EN_IMAGEN = /\b(logo|logotype|watermark|brand name|caption|subtitles?|text (saying|reading)|the words?)\b/i;
const ESPANOL = /[áéíóúñ¿¡]|\b(el|los|las|una|para|con|sin|que|del)\b/i;
/** Tope del prompt de imagen que acepta el Director (imagelocal.ts acepta hasta 4000): lo más largo se recorta en la última frase o coma. */
export const PROMPT_IMAGEN_MAX = 1200;
/** Recorta un prompt largo en el último límite de frase (o coma) antes del tope, dejando lugar al sufijo «sin texto». */
export function ajustarPrompt(pr: string, ruta: string, av: string[]): string {
  const tope = PROMPT_IMAGEN_MAX - 60;
  if (pr.length <= tope) return pr;
  const t = pr.slice(0, tope), fin = Math.max(t.lastIndexOf(". "), t.lastIndexOf("! ")), coma = t.lastIndexOf(", ");
  const corte = fin > tope * 0.5 ? fin + 1 : coma > tope * 0.5 ? coma : tope;
  av.push(`${ruta}: el prompt tenía ${pr.length} caracteres (tope ${PROMPT_IMAGEN_MAX}); se recortó.`);
  return pr.slice(0, corte).trim().replace(/[,;\s]+$/, "");
}
export const SUFIJO_IMAGEN = "No text, no logos, no brands, no real people.";

/** Valida y sanea un plan (objeto o texto JSON). Nunca lanza. */
export function validarPlan(raw: unknown, o: { cat?: Catalogo; maxImagenes?: number; maxClips?: number; duracion?: number; reglas?: boolean; imagenesDisponibles?: boolean; plan?: PlanDia } = {}): PlanValidado {
  const cat = o.cat ?? catalogo(), er: string[] = [], av: string[] = [], max = o.maxImagenes ?? DIRECTOR_MAX_IMAGENES;
  let p: unknown = raw;
  try { p = parseGuion(raw); } catch { return { ok: false, errores: ["El plan no es un JSON: debe ser un objeto con «guion», «imagenes» y «musica»."], avisos: [] }; }
  if (!isObj(p)) return { ok: false, errores: ["El plan debe ser un objeto JSON con «guion», «imagenes» y «musica»."], avisos: [] };
  if (!isObj(p.guion)) return { ok: false, errores: ["Falta «guion»: {aspecto, estilo, direccion?, escenas:[{formato, datos, voz}]}."], avisos: [] };
  const imgs: PlanImagen[] = [];
  const lista = p.imagenes === undefined ? [] : Array.isArray(p.imagenes) ? p.imagenes : (er.push("«imagenes» debe ser una lista de {escena, prompt}."), []);
  const g = JSON.parse(JSON.stringify(p.guion)) as Record<string, unknown>, esc = Array.isArray(g.escenas) ? g.escenas as Array<Record<string, unknown>> : [];
  av.push(...normalizarAfirmacionesVisuales(esc));
  lista.forEach((x, i) => {
    const r = `imagenes[${i + 1}]`;
    if (!isObj(x)) { er.push(`${r}: debe ser {escena, prompt}.`); return; }
    const n = Number(x.escena), e = esc[n - 1];
    if (!Number.isInteger(n) || !e || !isObj(e)) { er.push(`${r}: «escena» debe ser un número de escena que exista (1 a ${esc.length}).`); return; }
    const f = cat.formatos[String(e.formato)];
    if (!f || !f.campos.some(c => c.clave === "imagen")) { er.push(`${r}: la escena ${n} (formato «${String(e.formato)}») no tiene un campo «imagen»; elige una escena de «imagen-fondo» o «avatar».`); return; }
    let pr = typeof x.prompt === "string" ? x.prompt.replace(/\s+/g, " ").trim() : "";
    if (pr.length < 20) { er.push(`${r}: «prompt» demasiado corto: describe la imagen con al menos 20 caracteres (encuadre, lente, luz, hora, paleta, textura).`); return; }
    if (ESPANOL.test(pr)) { er.push(`${r}: el «prompt» de imagen debe estar en INGLÉS (tiene letras o palabras en español).`); return; }
    if (TEXTO_EN_IMAGEN.test(pr)) { er.push(`${r}: el «prompt» no debe pedir texto escrito, logos ni marcas.`); return; }
    if (o.reglas && o.imagenesDisponibles !== false && (pr.length < 80 || gruposFoto(pr).length < 4)) { er.push(`${r}: el «prompt» debe ser una descripción cinematográfica: nombra al menos 4 de estos 6 elementos (ahora tiene ${gruposFoto(pr).length}): encuadre (close-up, wide, low angle), lente (35 mm, depth of field), luz (dirección y dureza: soft side light, hard rim light), hora (golden hour, blue hour, night), paleta (colores coherentes con la del video) y textura (film grain, matte, concrete).`); return; }
    pr = ajustarPrompt(pr, `${r}`, av);
    if (!/no text/i.test(pr)) { pr = `${pr.replace(/[.\s]+$/, "")}. ${SUFIJO_IMAGEN}`; av.push(`${r}: se agregó «${SUFIJO_IMAGEN}» al prompt.`); }
    if (imgs.some(y => y.escena === n)) { er.push(`${r}: la escena ${n} ya tiene su imagen.`); return; }
    // clip animado (opcional): un «movimiento» malo NO rechaza el plan; esa imagen se queda fija y queda el aviso
    const animar = esSi(x.animarImagen), mv = animar ? validarMovimiento(x.movimiento) : undefined;
    if (animar && !mv!.ok) av.push(`${r}: no se animó la imagen: ${mv!.motivo}.`);
    imgs.push({ escena: n, prompt: pr, ...(animar && mv!.ok ? { animarImagen: true, movimiento: mv!.texto } : {}) });
  });
  { // tope de clips: el de la tarjeta (0 = apagado), nunca más de DIRECTOR_MAX_CLIPS; lo que sobra queda con la imagen fija
    const tope = clipsPermitidos(o.maxClips), pedidos = imgs.filter(y => y.animarImagen);
    pedidos.forEach((y, k) => { if (k >= tope) { delete y.animarImagen; delete y.movimiento; av.push(tope === 0 ? `imagen de la escena ${y.escena}: los clips animados están apagados (maxClips 0); se queda la imagen fija.` : `imagen de la escena ${y.escena}: ya hay ${tope} clip(s) animado(s) (el máximo); se queda la imagen fija.`); } });
  }
  if (o.reglas && o.imagenesDisponibles === false && imgs.length) { imgs.length = 0; av.push("No hay generación local de imágenes: se quitaron las imágenes pedidas y esas escenas usan el fondo del estilo."); }
  if (imgs.length > max) { er.push(`Pediste ${imgs.length} imágenes y el máximo es ${max} (cada una tarda cerca de 1 minuto en este equipo).`); }
  imgs.forEach(im => { const e = esc[im.escena - 1]; if (isObj(e) && isObj(e.datos)) (e.datos as Record<string, unknown>).imagen = PLACEHOLDER(im.escena); });
  if (o.reglas && o.imagenesDisponibles === false) esc.forEach(e => { if (isObj(e) && isObj(e.datos) && typeof e.datos.imagen === "string") delete e.datos.imagen; });
  if (o.reglas) av.push(...acotarCrudo(g));
  const v = validarGuion(g, cat, { acotar: !!o.reglas });
  if (!v.ok) er.push(...v.errores); else {
    av.push(...v.avisos);
    // un recorte en un campo que NO se muestra (la «idea» de una simulación es la instrucción para el animador) queda como aviso: rechazar ahí botaba un plan entero (Homura 2026-11-27, Fable ×4 ensamblados)
    const cortes = v.avisos.filter(a => /se recortó/.test(a) && !RECORTE_TOLERADO.some(([f, c]) => a.includes(`(«${f}»)`) && a.includes(`«${c}»`)));
    if (cortes.length) er.push(...cortes.map(a => `${a} Reescribe ese contenido para que quepa con sentido completo; no uses puntos suspensivos ni cortes la narración.`));
  }
  if (o.reglas && v.ok && v.guion) av.push(...corregirMecanico(v.guion, cat, semillaNum(v.guion.direccion?.semilla ?? v.guion.titulo ?? "")));
  const m = isObj(p.musica) ? p.musica : {};
  const gen = String(m.genero ?? "corporativo"), ene = String(m.energia ?? "media");
  if (!(GENEROS_MUSICA as readonly string[]).includes(gen)) er.push(`musica.genero debe ser uno de: ${GENEROS_MUSICA.join(", ")}.`);
  if (!["baja", "media", "alta"].includes(ene)) er.push("musica.energia debe ser baja, media o alta.");
  const desc = String(m.descripcion ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (!er.length && v.guion && o.duracion) {
    const t = compilarGuion(v.guion, { cat }).total;
    if (t > o.duracion * 1.6 || t < o.duracion * 0.5) av.push(`El guion dura ${Math.round(t)} s y pediste cerca de ${o.duracion} s.`);
  }
  if (er.length || !v.guion) return { ok: false, errores: er, avisos: av };
  const guion = v.guion;
  if (o.reglas && !guion.audio?.sonido?.length) av.push("El plan no trae audio.sonido (plan de sonido por escena): el control no puede saber qué efectos van en cada escena.");
  if (guion.audio?.musica === undefined) guion.audio = { ...(guion.audio ?? {}), sfx: guion.audio?.sfx ?? "auto", musica: { genero: gen as "lofi", energia: ene as "media", semilla: semillaNum(guion.direccion?.semilla ?? guion.titulo ?? "") % 997 } };
  const plan: PlanDireccion = { titulo: String(p.titulo ?? guion.titulo ?? "").slice(0, 80), guion, imagenes: imgs, musica: { genero: gen as "lofi", energia: ene as "media", descripcion: desc || `${gen}, ${ene} energy, instrumental, no vocals` } };
  if (o.reglas) {
    const ev = evaluarGuion(guion, { cat, ...(o.imagenesDisponibles !== undefined ? { imagenesDisponibles: o.imagenesDisponibles } : {}), imagenes: imgs.length });
    const falta = o.plan ? formatosQueFaltan(guion, o.plan, o.imagenesDisponibles === true || (o.imagenesDisponibles === undefined && imgs.length > 0)) : [], dur = o.plan ? errorDuracion(compilarGuion(guion, { cat }).total, o.plan) : null;
    const delPlan = [...(falta.length ? [`El PLAN DEL DÍA exige estos formatos y no aparecen en tus escenas: ${falta.map(f => `«${f}»`).join(", ")}. Agrégalos (cambia otra escena si hace falta): son lo que hace distinto el video de hoy.`] : []), ...(dur ? [dur] : [])];
    const errs = [...ev.errores, ...delPlan];
    if (errs.length) return { ok: false, errores: errs, avisos: av, plan, soloReglas: true, ...(ev.errores.length === 0 ? { soloPlanDia: true } : {}) };
  }
  return { ok: true, errores: [], avisos: av, plan };
}

/**
 * Pone las rutas de las imágenes ya generadas en el guion. Cada item trae `escena` o `escenario` (número desde 1) o, si no trae ninguno (lo que junta un
 * ciclo), se asigna por orden a los marcadores que quedaron (primero las escenas, luego los escenarios de una historia). Lo que falta se quita: el formato
 * dibuja el fondo del estilo y el escenario pasa a un degradado.
 */
export function aplicarImagenes(g: Guion, imagenes: Array<{ escena?: number; escenario?: number; archivo?: string; path?: string }>): Guion {
  const copia = JSON.parse(JSON.stringify(g)) as Guion, porEscena = new Map<number, string>(), porEsc = new Map<number, string>();
  const RE = /^__imagen-escena-\d+\.png$/, RE2 = /^__imagen-escenario-\d+\.png$/;
  const marcas: Array<{ tipo: "escena" | "escenario"; n: number }> = [];
  copia.escenas.forEach((e, i) => { const im = (e.datos as Record<string, unknown>).imagen; if (typeof im === "string" && RE.test(im)) marcas.push({ tipo: "escena", n: i + 1 }); });
  (copia.historia?.escenarios ?? []).forEach((e, i) => { if (typeof e.imagen === "string" && RE2.test(e.imagen)) marcas.push({ tipo: "escenario", n: i + 1 }); });
  (imagenes ?? []).forEach((x, k) => {
    const f = x?.archivo ?? x?.path; if (!f) return;
    if (x.escenario !== undefined && x.escenario !== null && String(x.escenario) !== "") porEsc.set(Number(x.escenario), String(f));
    else if (x.escena !== undefined && x.escena !== null && String(x.escena) !== "") porEscena.set(Number(x.escena), String(f));
    else if (marcas[k]) (marcas[k].tipo === "escena" ? porEscena : porEsc).set(marcas[k].n, String(f));
  });
  copia.escenas.forEach((e, i) => {
    const d = e.datos as Record<string, unknown>;
    if (typeof d.imagen === "string" && RE.test(d.imagen)) { const f = porEscena.get(i + 1); if (f) d.imagen = f; else delete d.imagen; }
  });
  (copia.historia?.escenarios ?? []).forEach((e, i) => {
    if (typeof e.imagen === "string" && RE2.test(e.imagen)) { const f = porEsc.get(i + 1); if (f) e.imagen = f; else { delete e.imagen; e.fondo = "degradado"; } }
  });
  return copia;
}

// ---------------------------------------------------------------- dirección segura (sin IA, determinista por semilla)
const hsl = (h: number, s: number, l: number): string => {
  const a = s * Math.min(l, 1 - l), f = (n: number) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return "#" + [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
};

/**
 * Una dirección y un guion seguros derivados del tema (sin IA): paleta, tipografía, ritmo, transición, fondo, estilo de casa y ESTRUCTURA salen de la
 * semilla, así temas distintos se ven distintos. Cumple las reglas de dirección: gancho de contraste, golpes de 2 a 3,5 s, 3 formatos o más, fondo no
 * liso, cámara y cierre con llamado. Hay tres estructuras (lámina; terminal + tira de film; pantalla dividida) que salen del tema y del objetivo. El respaldo conserva frases completas de la fuente; no pretende sustituir la escritura editorial por IA.
 */
export function direccionSegura(e: DirectorEntrada, cat: Catalogo = catalogo()): PlanDireccion {
  const base = String(e.tema ?? (typeof e.datos === "string" ? e.datos : JSON.stringify(e.datos ?? "")) ?? "").trim() || "Video", sem = semillaNum(e.semilla ?? base), fam = tipografiasDisponibles(cat.fuentes);
  const h = sem % 360, claro = (sem >>> 9) % 5 === 0;
  const ritmo = e.objetivo === "vender" ? "rapido" : e.objetivo === "explicar" ? "calmo" : "medio";
  const display = fam.filter(f => f !== "Space Mono" && f !== "JetBrains Mono"), trans = ["fundido", "deslizar", "zoom", "cortina", "whip-pan"];
  const paleta = claro
    ? { fondo: hsl(h, 0.35, 0.93), texto: hsl(h, 0.3, 0.1), acento: hsl((h + 20) % 360, 0.8, 0.42), acento2: hsl((h + 170) % 360, 0.7, 0.4) }
    : { fondo: hsl(h, 0.4, 0.09), texto: "#f6f4ee", acento: hsl((h + 25) % 360, 0.85, 0.6), acento2: hsl((h + 165) % 360, 0.75, 0.6) };
  const g = PD.garantizarPaleta(paleta);
  const material = materialNarrativo(e.datos, base), presupuesto = Math.max(25, (e.duracion ?? 35) * 2.3 - 10);
  const partes: string[] = []; let palabras = 0;
  for (const p of material.frases) {
    const n = p.split(/\s+/).length;
    if (partes.length && palabras + n > presupuesto) break;
    partes.push(/[.!?][”"»]?$/.test(p) ? p : p + "."); palabras += n;
    if (partes.length >= 3) break;
  }
  if (!partes.length) partes.push("El texto del post no incluye detalles suficientes para explicar este tema.");
  const camaras = ["acercar", "paralaje", "izquierda", "alejar", "paneo-inercia", "derecha"], cam = (i: number) => camaras[(sem + i) % camaras.length];
  const conVoz = (formato: string, datos: Record<string, unknown>, voz: string, i: number, durMin = 3) => {
    const dur = Math.max(durMin, voz.split(/\s+/).length * 0.42 + 0.8);
    return { formato, datos, voz, dur, golpes: golpesNarrativos(dur), camara: cam(i), transicion: { tipo: i ? "deslizar" : "fundido", dur: 0.35 } };
  };
  // ESTRUCTURA (0.37.17): tres armados distintos que salen del tema (semilla) y del objetivo; la voz sigue siendo frases completas de la fuente en TODOS.
  //   0 lámina (gancho > lámina… > cta) · 1 terminal + tira de film (gancho > terminal > tira-film > cta) · 2 pantalla dividida (gancho > dividida > bloque… > cta)
  //   El objetivo manda el armado (informar = lámina, vender = dividida, explicar = terminal); sin objetivo lo decide el tema, y una semilla explícita lo rota.
  const objIdx = ({ informar: 0, vender: 2, explicar: 1 } as Record<string, number>)[String(e.objetivo)];
  const estructura = objIdx === undefined ? (sem >>> 3) % 3 : (objIdx + (e.semilla === undefined ? 0 : (sem >>> 3))) % 3, rot = (t: string, n: number, alt: string) => rotuloEntero(t, n, alt);
  const escenas: Array<Record<string, unknown>> = [];
  escenas.push(conVoz("gancho", { frase: rotuloEntero(material.titulo, 66, "¿Qué cambia con esta noticia?") }, partes[0], 0));
  const resto = partes.slice(1);
  if (estructura === 0) {
    resto.forEach((p, i) => escenas.push(conVoz("lamina", {
      titulo: i ? "Por qué importa" : "Qué cambia",
      zonas: [{ id: "hecho", titulo: "El dato", texto: rot(p, 100, "Escucha el dato completo"), icono: i ? "lupa" : "engranaje" },
        { id: "contexto", titulo: "En contexto", texto: "Contrasta los detalles disponibles", icono: "chat", acento: "acento2" }],
    }, p, i + 1)));
  } else if (estructura === 1) {
    resto.forEach((p, i) => escenas.push(i === 0
      ? conVoz("terminal", { titulo: "~/idea", lineas: [{ texto: `pensar "${rot(material.titulo, 34, "la idea")}"` }, { texto: rot(p, 52, "Escucha el dato completo"), prompt: false, etiqueta: "ok" }] }, p, 1)
      : conVoz("tira-film", { cuadros: partes.slice(0, 4).map((x, k) => ({ texto: rot(x, 28, `Idea ${k + 1}`), etiqueta: "0" + (k + 1) })), cada: 1.4 }, p, i + 1, 4.2)));
  } else {
    resto.forEach((p, i) => escenas.push(i === 0
      ? conVoz("dividida", { franjas: [{ texto: rot(p, 90, "Escucha el dato completo") }, { formato: "lista", datos: { titulo: "Lo clave", items: [...partes.map((x, k) => rot(x, 40, `Dato ${k + 1}`)), "Contrasta con el contexto"].slice(0, 3) } }] }, p, 1)
      : conVoz("bloque", { texto: rot(p, 88, "Escucha el dato completo") }, p, i + 1)));
  }
  escenas.push(conVoz("cta", { texto: "Conoce los detalles y sus límites", accion: e.objetivo === "vender" ? "Descúbrelo" : "Compara el resultado" }, "Compara el resultado con una tarea concreta.", partes.length));
  const estilo = ["neon", "editorial", "suizo", "vidrio", "bloque-grande", "periodico"][(sem >>> 5) % 6];
  const fondos = [{ tipo: "malla" }, { tipo: "patron", patron: (["puntos", "rejilla", "franjas"] as const)[(sem >>> 9) % 3], escala: 1 }, { tipo: "degradado", angulo: (sem >>> 5) % 360 }];
  const casas = ["brutalista", "brillo", "collage", "vector"], casa = (sem >>> 11) % 5 < 4 ? casas[(sem >>> 11) % 4] : undefined;
  const guion: Guion = {
    version: 1, aspecto: (ASPECTOS as readonly string[]).includes(String(e.aspecto)) ? e.aspecto as Aspecto : "9:16", red: "generico", estilo, titulo: rotuloEntero(material.titulo, 60, "La noticia en contexto"),
    escenas: escenas as unknown as Guion["escenas"], subtitulos: { modo: "frase", estilo: (["caja", "contorno", "sombra"] as const)[(sem >>> 13) % 3], palabras: 3, adelanto: 0.2 },
    direccion: { paleta: g.paleta as never, tipografia: { titular: display[sem % display.length], cuerpo: "Space Grotesk" }, ritmo, transicion: trans[(sem >>> 2) % trans.length], semilla: sem % 100000, fondo: fondos[(sem >>> 7) % 3] as never, luz: { vineta: 0.25, grano: 0.06 }, ...(casa ? { casa: casa as never } : {}), ...(g.ajustes.length ? { ajustes: g.ajustes } : {}) },
    audio: { sfx: "auto", musica: { genero: (["lofi", "corporativo", "chiptune", "percusion-anuncio"] as const)[(sem >>> 4) % 4], energia: ritmo === "rapido" ? "alta" : ritmo === "calmo" ? "baja" : "media", semilla: sem % 997 } },
  };
  if (e.presentador) guion.presentador = { imagen: e.presentador, posicion: (POSICIONES_PRESENTADOR as readonly string[]).includes(String(e.presentadorPosicion)) ? e.presentadorPosicion as "der" : "der", marco: "circulo" };
  const v = validarGuion(guion, cat);
  if (!v.ok || !v.guion) throw new Error("La dirección segura no validó: " + v.errores.join(" "));
  return { titulo: guion.titulo ?? "Video", guion: v.guion, imagenes: [], musica: { genero: (guion.audio!.musica as { genero: "lofi" }).genero, energia: (guion.audio!.musica as { energia: "media" }).energia, descripcion: "soft instrumental background music, no vocals" } };
}

/**
 * Corrección AUTOMÁTICA de un plan válido que incumple reglas de dirección (lo que se puede arreglar sin inventar contenido): paleta por el ánimo del tema,
 * fondo que no sea liso, cámara en las escenas de más de 3 s, luz para las imágenes y un cierre con llamado en caja grande.
 */
export function corregirAuto(plan: PlanDireccion, cat: Catalogo = catalogo(), o: { imagenesDisponibles?: boolean } = {}): { plan: PlanDireccion; cambios: string[] } {
  void o;
  const g = JSON.parse(JSON.stringify(plan.guion)) as Guion, cambios: string[] = [], sem = semillaNum(g.direccion?.semilla ?? g.titulo ?? "plan");
  const dir = (g.direccion = g.direccion ?? ({} as never)) as NonNullable<Guion["direccion"]>;
  if (!dir.paleta) { const hh = sem % 360, pg = PD.garantizarPaleta({ fondo: hsl(hh, 0.4, 0.09), texto: "#f6f4ee", acento: hsl((hh + 25) % 360, 0.85, 0.6), acento2: hsl((hh + 165) % 360, 0.75, 0.6) }); dir.paleta = pg.paleta as never; cambios.push("paleta propia (fondo, neutro y dos acentos)"); }
  if (lisoDe(g, cat)) { dir.fondo = ([{ tipo: "malla" }, { tipo: "patron", patron: "puntos", escala: 1 }, { tipo: "degradado", angulo: sem % 360 }] as never[])[sem % 3]; cambios.push("fondo no liso"); }
  const camaras = ["acercar", "izquierda", "orbita", "alejar", "derecha", "paralaje", "foco"], comp = compilarGuion(g, { cat });
  let nCam = 0;
  g.escenas.forEach((es, i) => { if (!es.camara && comp.escenas[i].dur > 3 && !FORMATOS_CAMARA_PROPIA.includes(es.formato)) { es.camara = camaras[(sem + i) % camaras.length]; nCam++; } else if (!es.camara && typeof es.datos.imagen === "string") { es.camara = camaras[(sem + i) % camaras.length]; nCam++; } });
  if (nCam) cambios.push(`cámara en ${nCam} escena(s)`);
  if (plan.imagenes.length && !(dir.luz && ((dir.luz.velo && dir.luz.velo !== "ninguno") || (dir.luz.vineta ?? 0) > 0 || dir.luz.tinte))) { dir.luz = { ...(dir.luz ?? {}), velo: "abajo", vineta: 0.3 }; cambios.push("luz y velo para las imágenes"); }
  const ult = g.escenas[g.escenas.length - 1];
  if (ult && ult.formato !== "cta") {
    const t = String(ult.datos.texto ?? ult.datos.frase ?? ult.datos.titular ?? ult.datos.titulo ?? g.titulo ?? "Sigue leyendo");
    g.escenas.push({ formato: "cta", datos: { texto: rotuloEntero(t, 58, "Conoce los detalles"), accion: "Descúbrelo" }, dur: "auto", camara: camaras[(sem + 4) % camaras.length] } as never); cambios.push("cierre con llamado a la acción");
  }
  const v = validarGuion(g, cat);
  return { plan: { ...plan, guion: v.ok && v.guion ? v.guion : plan.guion }, cambios };
}

// ---------------------------------------------------------------- el director
/** Mide un guion YA dibujado (sin imágenes aún): lo entrega el motor, que sabe abrir el navegador. null = no se pudo medir. */
export type Medir = (guion: Guion) => Promise<MetricasVideo | null>;

export async function dirigir(e: DirectorEntrada, ia: LlamarIA, o: { cat?: Catalogo; reintentos?: number; medir?: Medir } = {}): Promise<DirectorResultado> {
  const cat = o.cat ?? catalogo(), max = Math.max(0, Math.min(DIRECTOR_MAX_IMAGENES, e.maxImagenes ?? DIRECTOR_MAX_IMAGENES)), reintentos = o.reintentos ?? DIRECTOR_REINTENTOS;
  if (!String(e.tema ?? "").trim() && (e.datos === undefined || e.datos === "" || e.datos === null)) throw new Error("Al Director de video le falta el tema o los datos (por ejemplo la noticia).");
  const sistema = promptSistemaDirector(cat, max, { imagenesLocales: e.imagenesLocales, maxClips: e.maxClips });
  const opts = { cat, maxImagenes: max, maxClips: e.maxClips, duracion: e.duracion, reglas: true, ...(e.plan ? { plan: e.plan } : {}), ...(e.imagenesLocales !== undefined ? { imagenesDisponibles: e.imagenesLocales } : {}) };
  let errores: string[] = [], previo = "", intentos = 0, ultimo: PlanDireccion | undefined; const todos: string[] = [], rechazos: string[] = [];
  const cierra = async (plan: PlanDireccion, avisos: string[], extra: Partial<DirectorResultado> = {}): Promise<DirectorResultado> => {
    if (e.presentador && !plan.guion.presentador) plan.guion.presentador = { imagen: e.presentador, posicion: "der", marco: "circulo" };
    if (e.plan) { const ap = aplicarPlanDia(plan.guion, e.plan, cat); plan.guion = ap.guion; avisos = [...avisos, `Plan del día impuesto por el motor: ${ap.cambios.join(", ") || "ya lo cumplía"}.`]; }
    let r: DirectorResultado = { ...plan, avisos, segura: false, intentos, errores: [], corregida: false, revisiones: 0, rechazos: rechazos.slice(), llamadas: intentos, ...extra };
    const maxRev = e.revisiones === undefined ? 1 : Math.max(0, Math.min(1, Number(e.revisiones) || 0));
    if (o.medir && maxRev > 0) {
      const medirBien = async (g: Guion): Promise<MetricasVideo | null> => {
        try { const m = await o.medir!(aplicarImagenes(g, [])); return m ? conDuracionDeVoz(m, g, e) : null; }
        catch (err) { r.avisos.push(`No pude medir el video para revisarlo: ${(err as Error).message}`); return null; }
      };
      const m = await medirBien(plan.guion);
      if (m) {
        r.metricas = m.resumen; r.aprobado = m.ok; r.fallas = fallasDe(m).map(x => ({ id: x.id, detalle: x.detalle }));
        if (!m.ok) {
          r = await corregirPorMetricas(e, r, m, ia, { cat, maxImagenes: max });
          const m2 = r.revisiones ? await medirBien(r.guion) : null;      // 2026-11-20: la corrección se vuelve a medir; sin eso nadie sabía si arregló algo
          if (m2) { r.metricas = m2.resumen; r.aprobado = m2.ok; r.fallas = fallasDe(m2).map(x => ({ id: x.id, detalle: x.detalle })); }
        }
      }
    }
    return r;
  };
  for (let i = 0; i <= reintentos; i++) {
    intentos++;
    let texto = "";
    try { texto = await ia(sistema, promptUsuarioDirector(e, errores, previo)); } catch (err) { errores = [`la llamada a la IA falló: ${(err as Error).message}`]; todos.push(errores[0]); if (i === reintentos) break; continue; }
    const v = validarPlan(texto, opts);
    if (v.ok && v.plan) return cierra(v.plan, v.avisos);
    if (v.plan) ultimo = v.plan;          // el plan está bien armado pero incumple reglas de dirección: sirve para la corrección automática
    errores = v.errores; previo = String(texto).trim(); todos.push(...v.errores); rechazos.push(`intento ${intentos}: ${v.errores.join(" | ").slice(0, 600)}`);
  }
  if (ultimo) {
    const fix = corregirAuto(ultimo, cat, {}), v2 = validarPlan({ titulo: fix.plan.titulo, guion: fix.plan.guion, imagenes: fix.plan.imagenes, musica: fix.plan.musica }, opts);
    if (v2.ok && v2.plan) return cierra(v2.plan, [`La IA no cumplió las reglas de dirección tras ${intentos} intento(s) (${(errores[0] ?? "").slice(0, 120)}); corregí el plan automáticamente: ${fix.cambios.join(", ")}.`, ...v2.avisos], { corregida: true, errores: [...new Set(todos)].slice(0, 12) });
    // Solo incumple el plan del día (formatos o duración): mejor ese video, medido después por el control de calidad, que la dirección segura.
    if (v2.soloPlanDia && v2.plan) return cierra(v2.plan, [`La IA no cumplió del todo el plan del día tras ${intentos} intento(s): ${v2.errores.join(" ").slice(0, 300)} Quedó su último plan y el control de calidad lo mide.`, ...v2.avisos], { corregida: true, errores: [...new Set(todos)].slice(0, 12) });
  }
  let s: PlanDireccion;
  try { s = direccionSegura(e, cat); } catch (err) { throw new Error(`${(err as Error).message} · lo que rechazó el motor de los planes de la IA: ${(rechazos.join(" || ") || errores.join(" | ") || "sin respuesta").slice(0, 1200)}`); }
  return cierra(s, [`La IA no entregó un plan válido tras ${intentos} intento(s); RESPALDO, no es el camino normal: usé una dirección segura sin IA derivada del tema (el director falló; el juez debe devolver esto a quien arregla al Director). Último problema: ${(errores[0] ?? "sin respuesta").slice(0, 160)}`], { segura: true, errores: [...new Set(todos)].slice(0, 12) });
}

/** Qué rol corrige cada regla de la hoja (mapa fijo del motor; el plan es uno solo y cada rol toca solo su parte). */
export const ROLES = ["montaje", "sonido", "camara", "arte", "guion"] as const;
export type Rol = (typeof ROLES)[number];
/**
 * Dónde se ve cada regla medida (campo de `Falla`) y, si el campo no basta, quién la corrige. El ÚNICO mapa campo→responsable es `enrutar` (veredicto.ts): `ROL_DE_FALLA` se DERIVA de
 * esta tabla pasando por `enrutar`, y las fallas localizadas del Director de roles (`fallaDeMedicion`) salen de la misma tabla: no pueden divergir.
 */
export const CAMPO_DE_REGLA: Record<string, { campo: CampoFalla; responsable?: Responsable }> = {
  sync: { campo: "visual", responsable: "camara" }, "sfx-faltante": { campo: "audio" }, duck: { campo: "audio" }, lufs: { campo: "audio" },
  quieto: { campo: "visual", responsable: "camara" }, "toma-sostenida": { campo: "visual", responsable: "camara" }, golpes: { campo: "visual", responsable: "camara" },
  "personajes-superpuestos": { campo: "visual", responsable: "camara" }, "personajes-cortados": { campo: "visual", responsable: "camara" },
  "movimiento-real": { campo: "visual" }, composicion: { campo: "composicion" }, "variedad-recursos": { campo: "visual" }, contraste: { campo: "visual" }, "zona-segura": { campo: "composicion" },
  "subtitulo-solapado": { campo: "subtitulo", responsable: "arte" }, formatos: { campo: "visual" }, presencia: { campo: "visual" }, peso: { campo: "visual" },
  duracion: { campo: "guion" },
  // control anti-repetición contra los últimos videos (huellaVisual.ts): la técnica repetida es del arte, la cámara monótona de la cámara
  "tecnica-repetida": { campo: "visual" }, "camara-monotona": { campo: "visual", responsable: "camara" }, "huella-distinta": { campo: "visual" },
};
/** Rol de la hoja que corresponde a un responsable de `Falla`: el animador dibuja lo del arte; historia y escenas escriben el guion. */
export const rolDeResponsable = (r: Responsable): Rol => (r === "camara" ? "camara" : r === "sonido" ? "sonido" : r === "historia" || r === "escenas" ? "guion" : "arte");
/** `sync` (dónde cae cada corte sobre el sonido) es del rol de montaje; su responsable por campo es la cámara. */
const REGLAS_DE_MONTAJE = new Set(["sync"]);
export const ROL_DE_FALLA: Record<string, Rol> = Object.fromEntries(Object.entries(CAMPO_DE_REGLA).map(([id, c]) => [id, REGLAS_DE_MONTAJE.has(id) ? "montaje" : rolDeResponsable(enrutar({ donde: { campo: c.campo }, responsable: c.responsable }))]));
/** Una regla MEDIDA de la hoja de contacto como falla localizada (dónde: campo y, si se sabe, escena; qué; cómo corregir; responsable por `enrutar`). Una regla desconocida es del guion (`texto-*`, del arte). */
export function fallaDeMedicion(id: string, detalle: string, escena?: number): Falla {
  const c = CAMPO_DE_REGLA[id] ?? (id.startsWith("texto-") ? { campo: "composicion" as const, responsable: "arte" as const } : { campo: "guion" as const });
  const donde = { campo: c.campo, ...(escena !== undefined ? { escena } : {}) };
  return { id: `medida-${id}${escena !== undefined ? `-e${escena}` : ""}`, donde, que: `La hoja de contacto midió «${id}»: ${detalle}`.slice(0, 400), como_corregir: `Corrige lo medido en «${id}»: ${detalle}`.slice(0, 400), responsable: enrutar({ donde, responsable: c.responsable }) };
}
/** Rol responsable de una regla: el mapa; `texto-*` (cortado, etc.) es de arte; lo desconocido, del guion. */
export const rolDeFalla = (id: string): Rol => ROL_DE_FALLA[id] ?? (id.startsWith("texto-") ? "arte" : "guion");
/** Qué parte del plan puede tocar cada rol. */
export const PARTE_DEL_ROL: Record<Rol, string> = {
  montaje: "el orden, la duración, las transiciones y los «golpes» de las escenas (dónde cae cada corte)",
  sonido: "guion.audio (sonido, musica y sus secciones) y nada más",
  camara: "«camara», «golpes» y las piezas animadas de las escenas",
  arte: "guion.direccion (paleta, tipografía, luz, fondo) y el texto o los datos visibles de las escenas",
  guion: "la «voz» de las escenas y cuántas escenas hay",
};
/** Bloque del prompt de corrección: cada falla con el rol que la corrige y la parte que ese rol puede tocar. */
export function seccionRoles(fallas: Array<{ id: string; detalle: string }>, avisos: Array<{ id: string; detalle: string }> = []): string {
  if (!fallas.length && !avisos.length) return "";
  const L = fallas.map(f => `- ${f.id} → rol ${rolDeFalla(f.id)}: ${f.detalle}`);
  const A = avisos.map(f => `- ${f.id} → rol ${rolDeFalla(f.id)} (AVISO, aún sin calibrar: corrígelo solo si no rompe nada más): ${f.detalle}`);
  const roles = [...new Set([...fallas, ...avisos].map(f => rolDeFalla(f.id)))];
  return ["QUIÉN CORRIGE CADA FALLA (cada rol toca SOLO su parte del plan; todo lo demás queda idéntico, sin reescribirlo):", ...L, ...A, ...roles.map(r => `Rol ${r} toca únicamente: ${PARTE_DEL_ROL[r]}.`)].join("\n");
}

/**
 * Bucle de revisión: con las métricas de la hoja de contacto (TEXTO, no imágenes) la IA corrige el plan UNA vez (tope configurable, 1 por defecto, para no
 * duplicar el costo). Si la corrección no valida o sigue sin cumplir, queda el plan anterior y se avisa. Nunca hay una segunda vuelta.
 */
export async function corregirPorMetricas(e: DirectorEntrada, res: DirectorResultado, metricas: MetricasVideo, ia: LlamarIA, o: { cat?: Catalogo; maxImagenes?: number } = {}): Promise<DirectorResultado> {
  const cat = o.cat ?? catalogo(), max = o.maxImagenes ?? DIRECTOR_MAX_IMAGENES;
  const opts = { cat, maxImagenes: max, maxClips: e.maxClips, duracion: e.duracion, reglas: true, ...(e.plan ? { plan: e.plan } : {}), ...(e.imagenesLocales !== undefined ? { imagenesDisponibles: e.imagenesLocales } : {}) };
  const falla = fallasDe(metricas), avisos = metricas.reglas.filter(r => !r.ok && r.aviso);
  const prompt = [promptUsuarioDirector(e), `Tu plan anterior se dibujó y se midió (la hoja de contacto del motor, solo números):\n${metricas.resumen}`, seccionRoles(falla, avisos), `Corrige SOLO lo que falla (${falla.map(r => r.id).join(", ") || "nada"}):video quieto = más movimiento de cámara, golpes y piezas animadas; toma-sostenida = no pongas «planos»: false y reparte golpes o cámara para que algo cambie cada 2–3 s; texto cortado o fuera de zona = menos texto por escena; personajes superpuestos o cortados = otros puestos o planos; subtitulo-solapado = menos texto en la escena o no repitas en pantalla lo que dice la voz; movimiento-real = en esas escenas solo se mueve la cámara o el fondo: cámbialas por un formato donde algo actúe (simulación, gráfico que se arma, personaje) en vez de una tarjeta de texto; duracion = menos palabras de voz (2,4 por segundo) y menos escenas; contraste = texto claro sobre fondo oscuro o al revés. Devuelve el plan COMPLETO otra vez.`, `Tu plan anterior: ${JSON.stringify({ titulo: res.titulo, guion: res.guion, imagenes: res.imagenes, musica: res.musica })}`].join("\n\n");
  let texto = "";
  try { texto = await ia(promptSistemaDirector(cat, max, { imagenesLocales: e.imagenesLocales, maxClips: e.maxClips }), prompt); }
  catch (err) { return { ...res, metricas: metricas.resumen, avisos: [...res.avisos, `No pude pedir la corrección tras la hoja de contacto: ${(err as Error).message}`] }; }
  const v = validarPlan(texto, opts);
  if (v.ok && v.plan && e.plan) v.plan.guion = aplicarPlanDia(v.plan.guion, e.plan, cat).guion;
  if (v.ok && v.plan) return { ...res, ...v.plan, avisos: [...res.avisos, `Corregí el plan tras la hoja de contacto (falló: ${falla.map(r => r.id).join(", ")}).`, ...v.avisos], revisiones: 1, metricas: metricas.resumen, corregida: res.corregida };
  return { ...res, revisiones: 1, metricas: metricas.resumen, avisos: [...res.avisos, `La corrección tras la hoja de contacto no cumplió (${(v.errores[0] ?? "sin respuesta").slice(0, 140)}); quedó el plan anterior.`] };
}

/**
 * 2026-11-20 (Homura): el borrador se mide sin voz, así que un guion de 57 s narrados pasaba como «ok» y se descubría recién tras el render.
 * Suma la regla «duracion» con los segundos de voz estimados (2,4 palabras/s) contra el plan del día (o ±25 % de la duración pedida).
 */
export function conDuracionDeVoz(m: MetricasVideo, g: Guion, e: Pick<DirectorEntrada, "plan" | "duracion">): MetricasVideo {
  const voz = segundosDeVoz(g.escenas as Array<{ voz?: unknown }>), total = Math.max(m.duracion, voz);
  const lim = e.plan ? { duracion: e.plan.duracion, duracionMin: e.plan.duracionMin, duracionMax: e.plan.duracionMax } : e.duracion ? { duracion: e.duracion, duracionMin: Math.round(e.duracion * 0.75), duracionMax: Math.round(e.duracion * 1.25) } : undefined;
  if (!lim || m.reglas.some(r => r.id === "duracion")) return m;
  const err = errorDuracion(total, lim), reglas = [...m.reglas, { id: "duracion", ok: !err, detalle: err ? `${err} (voz estimada ${voz} s a ${PALABRAS_POR_SEG} palabras/s)` : `${Math.round(total)} s con voz estimada, dentro de ${lim.duracionMin} a ${lim.duracionMax} s` }];
  const ok = fallasDe({ reglas }).length === 0;
  const resumen = [`HOJA DE CONTACTO (${Math.round(total)} s con voz, ${m.escenas} escenas): ${ok ? "todas las reglas medidas pasan" : "FALLAN: " + fallasDe({ reglas }).map(r => r.id).join(", ")}`, ...reglas.map(r => `- ${marcaDe(r)} ${r.id}: ${r.detalle}`)].join("\n");
  return { ...m, reglas, ok, resumen };
}

/**
 * Peldaño del Director. `razon` = por qué se usa (preset, fijo en la tarjeta, escalera, respaldo por cupo; solo para el log).
 * `fijo` = modelo asignado a la función en la tripulación (no escala por la escalera barata); `agotado()` = su conexión respondió «sin cupo» en esta corrida.
 */
export interface NivelDirector { nombre: string; ia: LlamarIA; razon?: string; fijo?: boolean; agotado?: () => boolean }
/**
 * 2026-11-20 (el autor): «si el Director en Luna no da la talla, que suba de modelo». Corre la dirección en el peldaño `inicio` y, si la medición final
 * (tras su corrección) sigue fallando o cayó en dirección segura, la rehace en el siguiente peldaño con lo que falló como lección. Se queda con el
 * primero que aprueba o, si ninguno, con el que menos reglas falla. Sin medición (no hay navegador) no escala: no hay con qué juzgar.
 */
export async function dirigirConEscalera(e: DirectorEntrada, niveles: NivelDirector[], o: { cat?: Catalogo; reintentos?: number; medir?: Medir; inicio?: number; onNivel?: (n: NivelDirector, i: number) => void; onResultado?: (i: number, r: DirectorResultado) => void } = {}): Promise<DirectorResultado> {
  if (!niveles.length) throw new Error("El Director no tiene un modelo con que trabajar.");
  const inicio = Math.max(0, Math.min(niveles.length - 1, o.inicio ?? 0)), probados: string[] = [];
  let mejor: DirectorResultado | undefined, entrada = e;
  const puntaje = (r: DirectorResultado) => (r.segura ? 100 : 0) + (r.fallas?.length ?? 0);
  for (let i = inicio; i < niveles.length; i++) {
    o.onNivel?.(niveles[i], i);
    const r = await dirigir(entrada, niveles[i].ia, o);
    const res = { ...r, nivel: niveles[i].nombre, escalado: probados.slice() };
    o.onResultado?.(i, res);
    if (!mejor || puntaje(res) < puntaje(mejor)) mejor = res;
    if (res.aprobado === undefined || (res.aprobado && !res.segura) || !o.medir) return i > inicio ? { ...res, avisos: [...res.avisos, `Subí de modelo: ${probados.join(" → ")} no dieron la talla; lo resolvió ${niveles[i].nombre}.`] } : res;
    probados.push(niveles[i].nombre);
    const fallo = res.segura ? "no entregó un plan válido (cayó en dirección segura)" : (res.fallas ?? []).map(f => `${f.id}: ${f.detalle}`).join(" · ");
    entrada = { ...e, lecciones: [e.lecciones, `EL MODELO ANTERIOR (${niveles[i].nombre}) NO DIO LA TALLA en este mismo video. Lo que midió el motor: ${fallo.slice(0, 900)}. Hazlo bien a la primera.`].filter(Boolean).join("\n\n") };
  }
  return { ...mejor!, escalado: probados.filter(p => p !== mejor!.nivel), avisos: [...mejor!.avisos, `Probé ${probados.join(" → ")} y ninguno pasó todas las reglas; quedó el plan de ${mejor!.nivel} (falla: ${(mejor!.fallas ?? []).map(f => f.id).join(", ") || "dirección segura"}).`] };
}

// ================================================================ GUIONISTA — historias con personajes
export interface HistoriaEntrada { premisa: string; tono?: string; duracion?: number; aspecto?: string; elenco?: string; semilla?: number | string; maxImagenes?: number; /** Plan del día (rotación diaria): restricciones para la IA y lo que el motor impone sobre el guion. */ plan?: PlanDia }

export function promptSistemaGuionista(cat: Catalogo = catalogo(), maxImagenes = DIRECTOR_MAX_IMAGENES): string {
  return [
    REGLAS_NARRATIVAS,
    "Da a cada personaje un gesto reconocible. Anticipa el giro o el salto, muestra el contacto y deja que una prenda o el pelo termine de moverse después del cuerpo. Haz que una luz visible en el escenario motive los cambios de color. En una escena de diálogo deja un breve silencio de reacción antes de la respuesta.",
    "Eres el GUIONISTA y director de un video corto de historias con personajes hecho por código. Recibes una premisa y entregas SOLO un objeto JSON (sin texto fuera del JSON) con este plan:",
    `{"titulo":"…","guion":{"aspecto":"${ASPECTOS.join("|")}","estilo":"<id de estilo>","direccion"?:{…},"subtitulos":{"modo":"palabra|frase|off"},"historia":{…},"escenas":[{"formato":"historia","datos":{…}}]},"imagenes":[{"escenario":<n desde 1>,"prompt":"<imagen en inglés>"}],"musica":{"genero":"${GENEROS_MUSICA.join("|")}","energia":"baja|media|alta","descripcion":"<ánimo de la música, en inglés, para generarla>"}}`,
    `Reglas: personajes ORIGINALES (nunca de marcas, películas ni personas reales). Máximo ${maxImagenes} imágenes y solo para escenarios con fondo «imagen»; cada «prompt» va en INGLÉS y describe lugar, lente, iluminación y ánimo, SIN personajes ni gente, SIN texto escrito, SIN logos, SIN marcas. Español de Chile en los diálogos. Cada personaje con apariencia distinta (cuerpo, color, accesorio). Una historia corta tiene inicio, un giro y un cierre. Da a cada personaje una voz.velocidad distinta (entre -3 y 3) para distinguirlos con la voz del equipo; no inventes ids de conexión ni de voz.`,
    "## REGLAS DE LA HISTORIA (el motor las comprueba)\n1. AL MENOS 2 escenarios (lugares distintos) y la HORA DEL DÍA marca el arco (luz distinta por escena: dia → atardecer → noche).\n2. Cada personaje declara su SILUETA ANCLA: «ancla»: 2 o 3 rasgos fijos e inconfundibles; vestuario fijo; nunca de perfil mirándose en plano largo.\n3. La cámara cambia con quien habla (primer-plano en lo importante, plano-general para ubicar); primer plano de 1 a 1,5 s por línea corta; golpes de 2 a 3,5 s.\n4. El contacto físico (golpear, atrapar, abrazo) se reserva para el CLÍMAX; antes miran a cámara o al grupo.\n5. Máximo 3 personajes en el mismo plano; si hay más, los extra van en «fondo-izq|fondo|fondo-der».",
    docHistoria(), docDireccion(cat), `Estilos disponibles (punto de partida para la paleta y las fuentes): ${Object.keys(cat.estilos).join(", ")}.`,
  ].join("\n\n");
}

export function promptUsuarioGuionista(e: HistoriaEntrada, errores: string[] = [], previo?: string): string {
  const L = [`Duración aproximada: ${e.duracion || 40} s. Aspecto: ${e.aspecto || "9:16"}. Tono: ${e.tono || "cálido y con humor suave"}.`];
  if (e.elenco) L.push(`Elenco sugerido (puedes adaptarlo): ${e.elenco}`);
  if (e.plan) L.push(e.plan.restricciones);
  L.push(`PREMISA: ${e.premisa}`);
  if (errores.length) L.push(`Tu respuesta anterior NO validó. Corrige TODO esto y devuelve el JSON completo otra vez:\n- ${errores.slice(0, 12).join("\n- ")}${previo ? `\nTu respuesta anterior empezaba así: ${previo.slice(0, 300)}` : ""}`);
  return L.join("\n");
}

/** Valida y sanea el plan de una historia (objeto o texto JSON). Nunca lanza. */
/**
 * Reglas del Guionista (estudio del videoclip de referencia): al menos 2 escenarios con la hora del día marcando el arco, una silueta ancla por personaje,
 * la cámara cambia con quien habla y el contacto físico se reserva para el clímax (las últimas escenas).
 */
export function reglasHistoria(g: Guion): string[] {
  const er: string[] = [], his = g.historia, esc = g.escenas.filter(e => e.formato === "historia");
  if (!his || !esc.length) return er;
  const datos = esc.map(e => e.datos as unknown as DatosEscena), usados = new Set(datos.map(d => d.escenario));
  if (usados.size < 2) er.push("La historia usa un solo escenario: usa al menos 2 lugares distintos (por ejemplo interior, calle, bosque, azotea) y cambia de uno a otro entre escenas; la cámara sigue en movimiento al cortar.");
  const luces = datos.map(d => d.luz ?? his.escenarios.find(x => x.id === d.escenario)?.luz ?? "dia");
  if (new Set(luces).size < 2) er.push("La hora del día marca el arco emocional: cambia la luz entre escenas (por ejemplo dia → atardecer → noche, o amanecer → penumbra).");
  const sin = his.personajes.filter(p => p.tipo !== "imagen" || true).filter(p => !p.ancla || p.ancla.length < 2).map(p => p.id);
  if (sin.length) er.push(`Declara la silueta ancla de cada personaje (${sin.join(", ")}): «ancla»: 2 o 3 rasgos fijos e inconfundibles (por ejemplo ["trenzas bicolor", "gargantilla"]) que no cambian entre planos.`);
  datos.forEach((d, i) => {
    const dial = d.acciones.filter(a => a.dice && a.quien), hablan = new Set(dial.map(a => a.quien)), conCam = dial.filter(a => a.camara).length;
    if (hablan.size >= 2 && conCam < Math.ceil(dial.length / 2)) er.push(`Escena ${i + 1}: la cámara debe cambiar con quien habla: pon «camara» (primer-plano, plano-medio, plano-general) en al menos la mitad de las líneas de diálogo.`);
  });
  const n = datos.length;
  datos.forEach((d, i) => { if (n >= 3 && i < n - 2 && d.acciones.some(a => a.gesto === "golpear" || a.gesto === "atrapar" || a.reaccion === "atrapar")) er.push(`Escena ${i + 1}: el contacto físico (golpear, atrapar) se reserva para el clímax: déjalo para las últimas escenas.`); });
  return er;
}
/** Deriva la silueta ancla de la apariencia de cada personaje que no la declaró (por código; no inventa rasgos que no existan). */
export function anclaDeApariencia(g: Guion): void {
  for (const p of g.historia?.personajes ?? []) {
    if (p.ancla && p.ancla.length >= 2) continue;
    const ap = (typeof p.apariencia === "object" ? p.apariencia : {}) as Record<string, string>, r: string[] = [];
    if (ap.accesorio && ap.accesorio !== "ninguno") r.push(ap.accesorio);
    if (ap.pelo && ap.pelo !== "ninguno") r.push("pelo " + ap.pelo);
    r.push("cuerpo " + (ap.cuerpo ?? "redondo"));
    if (r.length < 3 && ap.color) r.push("ropa " + ap.color);
    p.ancla = r.slice(0, 3);
  }
}

export function validarPlanHistoria(raw: unknown, o: { cat?: Catalogo; maxImagenes?: number; duracion?: number; reglas?: boolean; plan?: PlanDia } = {}): PlanValidado {
  const cat = o.cat ?? catalogo(), er: string[] = [], av: string[] = [], max = o.maxImagenes ?? DIRECTOR_MAX_IMAGENES;
  let p: unknown = raw;
  try { p = parseGuion(raw); } catch { return { ok: false, errores: ["El plan no es un JSON: debe ser un objeto con «guion», «imagenes» y «musica»."], avisos: [] }; }
  if (!isObj(p) || !isObj(p.guion)) return { ok: false, errores: ["Falta «guion»: {aspecto, estilo, historia, escenas:[{formato:\"historia\", datos}]}."], avisos: [] };
  const g = JSON.parse(JSON.stringify(p.guion)) as Record<string, unknown>, hist = isObj(g.historia) ? g.historia as Record<string, unknown> : null;
  const escen = hist && Array.isArray(hist.escenarios) ? hist.escenarios as Array<Record<string, unknown>> : [];
  const imgs: PlanImagen[] = [];
  const lista = p.imagenes === undefined ? [] : Array.isArray(p.imagenes) ? p.imagenes : (er.push("«imagenes» debe ser una lista de {escenario, prompt}."), []);
  lista.forEach((x, i) => {
    const r = `imagenes[${i + 1}]`;
    if (!isObj(x)) { er.push(`${r}: debe ser {escenario, prompt}.`); return; }
    const n = typeof x.escenario === "string" && Number.isNaN(Number(x.escenario)) ? escen.findIndex(e => e.id === x.escenario) + 1 : Number(x.escenario), e = escen[n - 1];
    if (!Number.isInteger(n) || !e) { er.push(`${r}: «escenario» debe ser el número (desde 1) o el id de un escenario de la historia.`); return; }
    let pr = typeof x.prompt === "string" ? x.prompt.replace(/\s+/g, " ").trim() : "";
    if (pr.length < 20) { er.push(`${r}: «prompt» demasiado corto: describe la imagen con al menos 20 caracteres (encuadre, lente, luz, hora, paleta, textura).`); return; }
    if (ESPANOL.test(pr)) { er.push(`${r}: el «prompt» de imagen debe estar en INGLÉS.`); return; }
    if (TEXTO_EN_IMAGEN.test(pr)) { er.push(`${r}: el «prompt» no debe pedir texto escrito, logos ni marcas.`); return; }
    pr = ajustarPrompt(pr, `${r}`, av);
    if (!/no text/i.test(pr)) { pr = `${pr.replace(/[.\s]+$/, "")}. ${SUFIJO_IMAGEN}`; av.push(`${r}: se agregó «${SUFIJO_IMAGEN}» al prompt.`); }
    if (imgs.some(y => y.escena === n)) { er.push(`${r}: el escenario ${n} ya tiene su imagen.`); return; }
    e.fondo = "imagen"; e.imagen = `__imagen-escenario-${n}.png`; delete e.colores;
    imgs.push({ escena: n, prompt: pr });
  });
  if (imgs.length > max) er.push(`Pediste ${imgs.length} imágenes y el máximo es ${max} (cada una tarda cerca de 1 minuto en este equipo).`);
  escen.forEach((e, i) => { if (e.fondo === "imagen" && !imgs.some(y => y.escena === i + 1) && typeof e.imagen !== "string") er.push(`historia.escenarios[${i + 1}]: tiene fondo «imagen» pero no pediste su imagen en «imagenes» (usa un fondo de código: ${ESCENARIOS_CODIGO.join(", ")}).`); });
  const v = validarGuion(g, cat);
  if (!v.ok) er.push(...v.errores); else av.push(...v.avisos);
  if (v.guion && !v.guion.escenas.some(e => e.formato === "historia")) er.push("El guion de una historia necesita al menos una escena con formato «historia».");
  const m = isObj(p.musica) ? p.musica : {}, gen = String(m.genero ?? "lofi"), ene = String(m.energia ?? "baja");
  if (!(GENEROS_MUSICA as readonly string[]).includes(gen)) er.push(`musica.genero debe ser uno de: ${GENEROS_MUSICA.join(", ")}.`);
  if (!["baja", "media", "alta"].includes(ene)) er.push("musica.energia debe ser baja, media o alta.");
  if (!er.length && v.guion && o.duracion) { const t = compilarGuion(v.guion, { cat }).total; if (t > o.duracion * 1.7 || t < o.duracion * 0.45) av.push(`La historia dura ${Math.round(t)} s y pediste cerca de ${o.duracion} s.`); }
  if (er.length || !v.guion) return { ok: false, errores: er, avisos: av };
  const guion = v.guion;
  const errDur = o.plan && o.reglas ? errorDuracion(compilarGuion(guion, { cat }).total, o.plan) : null;
  if (o.reglas) {
    const sinAncla = (guion.historia?.personajes ?? []).some(p => !p.ancla || p.ancla.length < 2);
    const rh = reglasHistoria(guion);
    if (rh.length === 1 && sinAncla && /silueta ancla/.test(rh[0])) { anclaDeApariencia(guion); av.push("Faltaba la silueta ancla de algún personaje: se derivó de su apariencia."); }
    else if (rh.length) return { ok: false, errores: rh, avisos: av };
  }
  if (guion.audio?.musica === undefined) guion.audio = { ...(guion.audio ?? {}), sfx: guion.audio?.sfx ?? "auto", musica: { genero: gen as "lofi", energia: ene as "baja", semilla: semillaNum(guion.titulo ?? "") % 997 } };
  const planH: PlanDireccion = { titulo: String(p.titulo ?? guion.titulo ?? "").slice(0, 80), guion, imagenes: imgs, musica: { genero: gen as "lofi", energia: ene as "baja", descripcion: String(m.descripcion ?? "").replace(/\s+/g, " ").trim().slice(0, 300) || `${gen}, ${ene} energy, instrumental, gentle, no vocals` } };
  if (errDur) return { ok: false, errores: [errDur], avisos: av, plan: planH, soloReglas: true, soloPlanDia: true };
  return { ok: true, errores: [], avisos: av, plan: planH };
}

/** Historia segura sin IA: dos personajes con silueta ancla y DOS lugares sacados de la semilla (la hora del día marca el arco); el diálogo reparte las frases de la premisa y la cámara cambia con quien habla. */
export function historiaSegura(e: HistoriaEntrada, cat: Catalogo = catalogo()): PlanDireccion {
  const base = String(e.premisa ?? "").trim() || "Una conversación", sem = semillaNum(e.semilla ?? base), h = sem % 360;
  const ac = (["gafas", "sombrero", "corbata", "lazo", "antenas", "capa"] as const), cu = (["redondo", "anguloso", "pixel"] as const), pe = (["corto", "largo", "punta", "ninguno"] as const);
  const col = (k: number, l: number) => hsl((h + k) % 360, 0.65, l);
  const lugares = ESCENARIOS_CODIGO.filter(x => !x.endsWith("-pixel")), l1 = lugares[(sem >>> 3) % lugares.length], l2 = lugares[((sem >>> 3) + 3) % lugares.length];
  const arcos = [["dia", "atardecer"], ["amanecer", "noche"], ["atardecer", "penumbra"]] as const, arco = arcos[(sem >>> 6) % arcos.length];
  const partes = materialNarrativo(base).frases.filter(f => f.length <= 300).slice(0, 6);
  const frases = partes.length >= 2 ? partes : [...(partes.length ? partes : ["Veamos esta idea en contexto."]), "¿Qué opinas tú de esto?"];
  const pa = { cuerpo: cu[sem % 3], color: col(0, 0.5), pelo: pe[(sem >>> 2) % 4], colorPelo: "#3b2a20", accesorio: ac[(sem >>> 4) % 6] }, pb = { cuerpo: cu[(sem >>> 1) % 3], color: col(150, 0.45), pelo: pe[(sem >>> 5) % 4], colorPelo: "#222222", accesorio: ac[(sem >>> 7) % 6] };
  const personajes = [{ id: "ana", nombre: "Ana", tipo: "vector", apariencia: pa }, { id: "beto", nombre: "Beto", tipo: "vector", apariencia: pb }];
  const exp = ["feliz", "sorprendido", "pensando", "triste", "guiño", "neutral"], mitad = Math.ceil(frases.length / 2);
  const acc = (fs: string[], off: number): Array<Record<string, unknown>> => fs.map((f, i) => ({ quien: (i + off) % 2 ? "beto" : "ana", dice: f, expresion: exp[(sem + i + off) % exp.length], camara: (i + off) % 2 ? "primer-plano" : "plano-medio" }));
  const a1: Array<Record<string, unknown>> = [{ titulo: rotuloEntero(base, 50, "Una idea en contexto") }, ...acc(frases.slice(0, mitad), 0)], a2 = acc(frases.slice(mitad).length ? frases.slice(mitad) : [frases[frases.length - 1]], mitad);
  const guion: Guion = {
    version: 1, aspecto: (ASPECTOS as readonly string[]).includes(String(e.aspecto)) ? e.aspecto as Aspecto : "9:16", red: "generico", estilo: ["vidrio", "editorial", "suizo", "bloque-grande"][(sem >>> 8) % 4], titulo: rotuloEntero(base, 60, "Una idea en contexto"),
    historia: { personajes, escenarios: [{ id: "lugar1", fondo: l1, luz: arco[0] }, { id: "lugar2", fondo: l2, luz: arco[1] }] } as never,
    escenas: [{ formato: "historia", datos: { escenario: "lugar1", camara: "plano-general", acciones: a1 } as never, dur: "auto" }, { formato: "historia", datos: { escenario: "lugar2", camara: "plano-general", acciones: a2 } as never, dur: "auto" }] as never, subtitulos: { modo: "frase" },
    audio: { sfx: "auto", musica: { genero: (["lofi", "corporativo", "chiptune"] as const)[(sem >>> 9) % 3], energia: "baja", semilla: sem % 997 } },
  };
  anclaDeApariencia(guion as never);
  const v = validarGuion(guion, cat);
  if (!v.ok || !v.guion) throw new Error("La historia segura no validó: " + v.errores.join(" "));
  return { titulo: guion.titulo ?? "Historia", guion: v.guion, imagenes: [], musica: { genero: (guion.audio!.musica as { genero: "lofi" }).genero, energia: "baja", descripcion: "gentle instrumental background music, no vocals" } };
}

/** El Guionista: premisa → plan de historia validado (hasta 2 reintentos con el error; si falla, una historia segura). */
export async function escribirHistoria(e: HistoriaEntrada, ia: LlamarIA, o: { cat?: Catalogo; reintentos?: number } = {}): Promise<DirectorResultado> {
  const cat = o.cat ?? catalogo(), max = Math.max(0, Math.min(DIRECTOR_MAX_IMAGENES, e.maxImagenes ?? DIRECTOR_MAX_IMAGENES)), reintentos = o.reintentos ?? DIRECTOR_REINTENTOS;
  if (!String(e.premisa ?? "").trim()) throw new Error("Al Guionista le falta la premisa de la historia.");
  const sistema = promptSistemaGuionista(cat, max);
  let errores: string[] = [], previo = "", intentos = 0, ultimo: PlanValidado | undefined; const todos: string[] = [];
  for (let i = 0; i <= reintentos; i++) {
    intentos++;
    let texto = "";
    try { texto = await ia(sistema, promptUsuarioGuionista(e, errores, previo)); } catch (err) { errores = [`la llamada a la IA falló: ${(err as Error).message}`]; todos.push(errores[0]); if (i === reintentos) break; continue; }
    const v = validarPlanHistoria(texto, { cat, maxImagenes: max, duracion: e.duracion, reglas: true, ...(e.plan ? { plan: e.plan } : {}) });
    if (v.ok && v.plan) { const ap = e.plan ? aplicarPlanDia(v.plan.guion, e.plan, cat) : null; return { ...v.plan, ...(ap ? { guion: ap.guion } : {}), avisos: [...v.avisos, ...(ap ? [`Plan del día impuesto por el motor: ${ap.cambios.join(", ") || "ya lo cumplía"}.`] : [])], segura: false, intentos, errores: [] }; }
    if (v.soloPlanDia && v.plan) ultimo = v;
    errores = v.errores; previo = String(texto).trim(); todos.push(...v.errores);
  }
  if (ultimo?.plan) {
    let gu = ultimo.plan.guion; const extra: string[] = [];
    if (e.plan && compilarGuion(gu, { cat }).total > e.plan.duracionMax) { const rc = recortarHistoria(gu, e.plan.duracionMax - 1, cat); if (rc.quitadas) { gu = rc.guion; extra.push(`Recorté ${rc.quitadas} línea(s) de diálogo (las más largas que no abren ni cierran su escena) para que la historia quepa en ${e.plan.duracionMax} s.`); } }
    const ap = e.plan ? aplicarPlanDia(gu, e.plan, cat) : null;
    return { ...ultimo.plan, guion: ap ? ap.guion : gu, avisos: [`La IA no ajustó la duración de la historia tras ${intentos} intento(s): ${ultimo.errores.join(" ").slice(0, 260)} Quedó su último plan.`, ...extra, ...ultimo.avisos, ...(ap ? [`Plan del día impuesto por el motor: ${ap.cambios.join(", ") || "ya lo cumplía"}.`] : [])], segura: false, intentos, errores: [...new Set(todos)].slice(0, 12) };
  }
  const s = historiaSegura(e, cat);
  if (e.plan) s.guion = aplicarPlanDia(s.guion, e.plan, cat).guion;
  return { ...s, avisos: [`La IA no entregó una historia válida tras ${intentos} intento(s); usé una historia segura derivada de la premisa. Último problema: ${(errores[0] ?? "sin respuesta").slice(0, 160)}`], segura: true, intentos, errores: [...new Set(todos)].slice(0, 12) };
}
