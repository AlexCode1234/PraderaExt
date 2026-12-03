import { catalogo, docGuionVideo, parseGuion, GENEROS_MUSICA, ASPECTOS, type Catalogo, type Guion } from "./guion";
import { CAMARAS, CAMARAS_NUEVAS, DOC_CAMARAS, DOC_ENCUADRES, ENCUADRES, TRANSICIONES_DIRECCION, TRANSICIONES_CANON, TRANSICIONES_MOTIVADAS, DOC_TRANSICIONES, MUNDOS, DOC_MUNDOS, validarMundo, tipoTransicion as canonTransicion, type Mundo } from "./direccion";
import { validarSonido, validarSecciones, docSonido, escenasConAccion, type EfectoPlan, type SeccionMusica } from "./sonido";
import { instanciarEscena, MOTOR_PRADERA, type Hit, type PedidoBusqueda, type PlantillaVideo } from "./bibliotecaVideo";
import { FORMATOS_CAMARA_PROPIA } from "./reglas";
import { REGLAS_NARRATIVAS, golpesNarrativos } from "./guionEditorial";
import { segundosDeVoz, PALABRAS_POR_SEG, fallasDe } from "./leccionesDirector";
import { aplicarPlanDia, type PlanDia } from "./rotacion";
import { dirigir, validarPlan, errorDuracion, conDuracionDeVoz, aplicarImagenes, docDireccion, limitesReales, fallaDeMedicion, DIRECTOR_MAX_IMAGENES, PROMPT_IMAGEN_MAX, esSi, reglaAnimar, clipsPermitidos, type PlanImagen, type DirectorEntrada, type DirectorResultado, type NivelDirector, type PlanDireccion, type PlanMusica, type Medir } from "./director";
import { enrutar, verificar, textoParaResponsable, redactarAbiertas, type Falla, type Responsable } from "./veredicto";
import { createHash } from "node:crypto";
import { huellaDe, compararConHistorial, recursoDeFormato, recursoEscenaDe, RECURSOS, type Huella, type Recurso, type Repeticion } from "./huellaVisual";
import { MOVIMIENTO, VARIEDAD_MIN, TEXTO_MAX, type MetricasVideo } from "./hoja";
import { ideaDeRecreacion, completarSimulaciones, animarEscenas, validarAccion, accionesRequeridas, FORMATOS_NO_ANIMABLES, ANIMADOR_CONCURRENCIA, MAX_SIMULACIONES, type AccionEscena, type PedidoSimulacion, type ResultadoSimulacion } from "./simulacion";

/**
 * DIRECTOR DE VIDEO EN TRES ROLES (2026-11-21). Antes un solo llamado `dirigir()` decidía guion + formatos + cámara y el modelo convergía a gancho → lámina →
 * comparador → cta (y a «acercar» en las 5 escenas). Ahora son tres llamadas con su propio prompt, su skill y su validador determinista:
 *   1. GUIONISTA: beats (gancho, desarrollo, cierre), narración por beat, datos duros (cifras reales de la noticia) e intención visual. No elige formatos.
 *   2. DIRECTOR DE ARTE: por beat, el recurso (imagen generada, gráfico, modelo 3D, captura o pieza tipográfica), el formato del catálogo y el estilo.
 *   3. DIRECTOR DE CÁMARA Y MONTAJE: por escena, encuadre, movimiento, transición y corte al golpe.
 * Se ensamblan en el MISMO `PlanDireccion` que consume el motor (el render no cambia) y pasan por el mismo `validarPlan`. Cada rol sube de modelo por su
 * cuenta si no da la talla. Después, el control anti-repetición compara la huella visual con las últimas 5 y devuelve el plan al rol responsable.
 */
export { ENCUADRES };
export type Encuadre = (typeof ENCUADRES)[number];
export const ROLES_VIDEO = ["guionista", "arte", "camara"] as const;
export type RolVideo = (typeof ROLES_VIDEO)[number];
export const ROLES_BEAT = ["gancho", "desarrollo", "cierre"] as const;
export const MAX_VUELTAS = 3;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const texto = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const palabras = (t: string): number => t.split(/\s+/).filter(Boolean).length;

// ---------------------------------------------------------------- tipos de lo que entrega cada rol
export interface Beat { n: number; rol: (typeof ROLES_BEAT)[number]; voz: string; intencion: string }
export interface DatoDuro { etiqueta: string; valor: string | number; unidad?: string; fuente?: string }
export interface PlanGuionista { titulo: string; beats: Beat[]; datosDuros: DatoDuro[]; musica: PlanMusica }
export interface EscenaArte { beat: number; recurso: Recurso; formato: string; datos: Record<string, unknown>; prompt?: string; /** Clip animado de la imagen (video local): el movimiento va en inglés; lo valida y topa `validarPlan`. */ animarImagen?: boolean; movimiento?: string; /** Id de la plantilla de la biblioteca en que se apoya la escena (si usó una). */ plantilla?: string; /** Mundo de la escena (metáfora visual: hud-juego, pelea, noir, wireframe, ascii-glitch). */ mundo?: Mundo; /** Storyboard de acción: qué se MUEVE en la escena (lo anima el animador; el texto de «datos» va como capa encima). */ accion?: AccionEscena }
export interface PlanArte { estilo: string; aspecto?: string; direccion?: Record<string, unknown>; subtitulos?: Record<string, unknown>; escenas: EscenaArte[] }
export interface EscenaCamara { beat: number; encuadre: Encuadre; camara: string; transicion: string; corteAlGolpe: boolean }
export interface PlanCamara { escenas: EscenaCamara[]; /** Plan de sonido por escena (guion.audio.sonido). */ sonido: EfectoPlan[]; /** Secciones de la música (guion.audio.musica.secciones), opcional. */ secciones?: SeccionMusica[] }
export interface ValidacionRol<T> { ok: boolean; errores: string[]; avisos: string[]; valor?: T }

// ---------------------------------------------------------------- números (para que las cifras no se inventen)
/** Números de un texto o valor, tolerante a «1.200», «1,5» y «12%»: miles con separador de 3 cifras, coma o punto decimal. */
export function numerosDe(v: unknown): number[] {
  if (typeof v === "number") return Number.isFinite(v) ? [v] : [];
  const out: number[] = [];
  for (const m of String(v ?? "").matchAll(/\d+(?:[.,]\d+)*/g)) {
    const t = m[0], miles = /^\d{1,3}(?:[.,]\d{3})+$/.test(t), n = Number(miles ? t.replace(/[.,]/g, "") : t.replace(",", "."));
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}
const igual = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
const estaEn = (n: number, xs: number[]) => xs.some(x => igual(n, x));
/** Fuente verificable de las cifras: el tema y los datos que recibió el Director. */
export const textoFuente = (e: Pick<DirectorEntrada, "tema" | "datos">): string => [e.tema, e.datos === undefined || e.datos === null ? "" : typeof e.datos === "string" ? e.datos : JSON.stringify(e.datos)].filter(Boolean).join("\n");
/** Números que cuelgan de claves de valor en los datos de una escena de gráfico (valores, valor, series, filas…). */
export function numerosDeGrafico(datos: unknown, clave = ""): number[] {
  if (Array.isArray(datos)) return datos.flatMap(x => numerosDeGrafico(x, clave));
  if (isObj(datos)) return Object.entries(datos).flatMap(([k, v]) => numerosDeGrafico(v, k));
  return /^(valor|valores|serie|series|filas|items|pct|porcentaje)$/i.test(clave) && (typeof datos === "number" || (typeof datos === "string" && /^\s*-?\d+(?:[.,]\d+)?\s*%?\s*$/.test(datos))) ? numerosDe(datos) : [];
}

// ---------------------------------------------------------------- 1. GUIONISTA
export interface OpcionesGuionista { fuente?: string; duracion?: number; plan?: Pick<PlanDia, "duracion" | "duracionMin" | "duracionMax"> }
/** Valida lo que entrega el Guionista: beats ordenados, narración, intención visual, cifras que existen en la fuente y SIN formatos. Nunca lanza. */
export function validarGuionista(raw: unknown, o: OpcionesGuionista = {}): ValidacionRol<PlanGuionista> {
  const er: string[] = [], av: string[] = [];
  let p: unknown = raw;
  try { p = parseGuion(raw); } catch { return { ok: false, errores: ["La respuesta no es un JSON: debe ser un objeto con «titulo», «beats», «datosDuros» y «musica»."], avisos: [] }; }
  if (!isObj(p)) return { ok: false, errores: ["La respuesta debe ser un objeto JSON con «titulo», «beats», «datosDuros» y «musica»."], avisos: [] };
  const lista = Array.isArray(p.beats) ? p.beats : [];
  if (lista.length < 3 || lista.length > 7) er.push(`«beats» debe tener de 3 a 7 beats (gancho, desarrollo…, cierre); trae ${lista.length}.`);
  const beats: Beat[] = [];
  lista.forEach((x, i) => {
    const r = `beats[${i + 1}]`;
    if (!isObj(x)) { er.push(`${r}: debe ser {rol, voz, intencion}.`); return; }
    if ("formato" in x || "camara" in x || "recurso" in x) er.push(`${r}: el Guionista no elige formatos, recursos ni cámara: quita «formato», «recurso» y «camara» y cuéntalo en «intencion» con palabras.`);
    const rol = texto(x.rol) as Beat["rol"], voz = texto(x.voz), intencion = texto(x.intencion);
    if (!(ROLES_BEAT as readonly string[]).includes(rol)) er.push(`${r}: «rol» debe ser ${ROLES_BEAT.join(", ")} (llegó «${texto(x.rol)}»).`);
    if (palabras(voz) < 3) er.push(`${r}: «voz» (la narración del beat) debe tener al menos 3 palabras.`);
    if (palabras(intencion) < 4) er.push(`${r}: «intencion» debe decir con palabras (4 o más) qué ve el público en este beat.`);
    beats.push({ n: i + 1, rol, voz, intencion });
  });
  if (beats.length && beats[0].rol !== "gancho") er.push("El primer beat debe ser el «gancho».");
  if (beats.length && beats[beats.length - 1].rol !== "cierre") er.push("El último beat debe ser el «cierre».");
  if (beats.slice(1, -1).some(b => b.rol !== "desarrollo" && ROLES_BEAT.includes(b.rol))) er.push("Los beats del medio deben ser «desarrollo»: «gancho» solo abre y «cierre» solo cierra.");
  if (!er.length) {
    const total = segundosDeVoz(beats), fuera = o.plan ? errorDuracion(total, o.plan) : null;
    if (fuera) er.push(`La narración dura cerca de ${Math.round(total)} s (a ${PALABRAS_POR_SEG} palabras por segundo). ${fuera}`);
    else if (!o.plan && o.duracion && (total > o.duracion * 1.35 || total < o.duracion * 0.5)) er.push(`La narración dura cerca de ${Math.round(total)} s (a ${PALABRAS_POR_SEG} palabras por segundo) y se pidieron ${o.duracion} s: ajusta la cantidad de palabras.`);
  }
  // cifras: solo las que existen en la fuente (tema + datos)
  const fuenteN = numerosDe(o.fuente ?? ""), duros: DatoDuro[] = [];
  if (p.datosDuros !== undefined && !Array.isArray(p.datosDuros)) er.push("«datosDuros» debe ser una lista de {etiqueta, valor, unidad?, fuente?} (vacía si la noticia no trae cifras).");
  (Array.isArray(p.datosDuros) ? p.datosDuros : []).forEach((x, i) => {
    const r = `datosDuros[${i + 1}]`;
    if (!isObj(x)) { er.push(`${r}: debe ser {etiqueta, valor}.`); return; }
    const etiqueta = texto(x.etiqueta), valor = typeof x.valor === "number" ? x.valor : texto(x.valor), nums = numerosDe(valor);
    if (!etiqueta || valor === "" || !nums.length) { er.push(`${r}: necesita «etiqueta» y un «valor» con una cifra.`); return; }
    const falsas = nums.filter(n => !estaEn(n, fuenteN));
    if (falsas.length) { er.push(`${r} («${etiqueta}»): la cifra ${falsas.join(", ")} no aparece en la noticia ni en los datos; no inventes cifras: quita ese dato duro.`); return; }
    duros.push({ etiqueta, valor, ...(texto(x.unidad) ? { unidad: texto(x.unidad) } : {}), ...(texto(x.fuente) ? { fuente: texto(x.fuente) } : {}) });
  });
  const sueltas = [...new Set(beats.flatMap(b => numerosDe(b.voz)).filter(n => n > 3 && !estaEn(n, fuenteN)))];
  if (sueltas.length) av.push(`La narración menciona cifras que no están en la fuente (${sueltas.join(", ")}): revísalas.`);
  const m = isObj(p.musica) ? p.musica : {}, gen = texto(m.genero) || "corporativo", ene = texto(m.energia) || "media";
  if (!(GENEROS_MUSICA as readonly string[]).includes(gen)) er.push(`musica.genero debe ser uno de: ${GENEROS_MUSICA.join(", ")}.`);
  if (!["baja", "media", "alta"].includes(ene)) er.push("musica.energia debe ser baja, media o alta.");
  if (er.length) return { ok: false, errores: er, avisos: av };
  return { ok: true, errores: [], avisos: av, valor: { titulo: texto(p.titulo).slice(0, 80), beats, datosDuros: duros, musica: { genero: gen as "lofi", energia: ene as "media", descripcion: texto(m.descripcion).slice(0, 300) || `${gen}, ${ene} energy, instrumental, no vocals` } } };
}

// ---------------------------------------------------------------- 2. DIRECTOR DE ARTE
/**
 * Recurso de ESCENA (el que mide la hoja en «variedad-recursos») que tendrá cada escena DESPUÉS del animador: toda escena con acción cuyo formato se anima pasa a «simulacion»
 * (un solo recurso aunque sean cuatro animaciones distintas), y las que no se animan (3D, personajes, cta) conservan el suyo. Lo usa `validarArte` para exigir la variedad
 * en el PLAN (corrida real 2026-11-22: cuatro escenas de texto con acción → cuatro «simulacion» → 1 recurso y la hoja devolvía el plan).
 */
export function recursosTrasAnimar(escenas: Array<{ formato: string; datos?: Record<string, unknown>; mundo?: unknown; accion?: unknown }>): string[] {
  return escenas.map(e => (e.accion && !(FORMATOS_NO_ANIMABLES as readonly string[]).includes(e.formato) ? "simulacion" : recursoEscenaDe(e)));
}
export interface OpcionesArte { cat?: Catalogo; guionista: PlanGuionista; maxImagenes?: number; imagenesLocales?: boolean; /** Plantillas de la biblioteca que se le ofrecieron (por id): solo estas se pueden usar. */ plantillas?: Map<string, PlantillaVideo>; /** Sección «Idea de recreación» del dossier: solo con ella se puede pedir UNA escena «simulacion». */ ideaRecreacion?: string; /** Hay animador: exige el storyboard de acción (≥ 80 % de las escenas, todas menos el cta, con «accion» y un sujeto concreto). */ storyboard?: boolean }
/** Valida al Director de arte: una escena por beat, formato del catálogo coherente con el recurso, ≥2 tipos de recurso, imágenes según el máximo y gráficos solo con cifras del Guionista. */
export function validarArte(raw: unknown, o: OpcionesArte): ValidacionRol<PlanArte> {
  const cat = o.cat ?? catalogo(), er: string[] = [], av: string[] = [], max = Math.max(0, o.maxImagenes ?? DIRECTOR_MAX_IMAGENES), n = o.guionista.beats.length;
  let p: unknown = raw;
  try { p = parseGuion(raw); } catch { return { ok: false, errores: ["La respuesta no es un JSON: debe ser un objeto con «estilo», «direccion» y «escenas»."], avisos: [] }; }
  if (!isObj(p)) return { ok: false, errores: ["La respuesta debe ser un objeto JSON con «estilo», «direccion» y «escenas»."], avisos: [] };
  const estilo = texto(p.estilo);
  if (!estilo || !cat.estilos[estilo]) er.push(`«estilo» debe ser uno de: ${Object.keys(cat.estilos).join(", ")} (llegó «${estilo}»).`);
  const lista = Array.isArray(p.escenas) ? p.escenas : [];
  if (lista.length !== n) er.push(`«escenas» debe tener una escena por beat: ${n} (trae ${lista.length}).`);
  const hay3d = Object.keys(cat.formatos).some(f => recursoDeFormato(f) === "modelo3d"), duros = o.guionista.datosDuros.flatMap(d => numerosDe(d.valor));
  const escenas: EscenaArte[] = [];
  lista.forEach((x, i) => {
    const r = `escenas[${i + 1}]`;
    if (!isObj(x)) { er.push(`${r}: debe ser {beat, recurso, formato, datos}.`); return; }
    const tplId = texto(x.plantilla), tpl = tplId ? o.plantillas?.get(tplId) : undefined;
    if (tplId && (!tpl || tpl.cuerpo.tipo !== "escena-pradera")) { er.push(`${r}: la plantilla «${tplId}» no está entre las que se te ofrecieron (o no es una escena de Pradera); elige una de la lista o quita «plantilla».`); return; }
    const formatoTpl = tpl && tpl.cuerpo.tipo === "escena-pradera" ? texto(tpl.cuerpo.escena.formato) : "";
    if (tpl && x.formato !== undefined && texto(x.formato) !== formatoTpl) er.push(`${r}: la plantilla «${tplId}» es del formato «${formatoTpl}», no «${texto(x.formato)}».`);
    const formato = formatoTpl || texto(x.formato), recurso = texto(x.recurso) as Recurso, beat = Number(x.beat ?? i + 1);
    if (beat !== i + 1) er.push(`${r}: «beat» debe ser ${i + 1} (una escena por beat, en orden).`);
    if (!cat.formatos[formato]) { er.push(`${r}: formato desconocido «${formato}». Los que hay: ${Object.keys(cat.formatos).join(", ")}.`); return; }
    if (!(RECURSOS as readonly string[]).includes(recurso)) { er.push(`${r}: «recurso» debe ser ${RECURSOS.join(", ")} (llegó «${texto(x.recurso)}»).`); return; }
    const real = recursoDeFormato(formato);
    if (real !== recurso) er.push(`${r}: el formato «${formato}» es de recurso «${real}», no «${recurso}». Ajusta uno de los dos.`);
    if (recurso === "simulacion") {
      if (!o.ideaRecreacion) er.push(`${r}: una «simulacion» solo va cuando los datos traen una «Idea de recreación»; elige otro recurso para este beat.`);
      if (isObj(x.datos) && String(x.datos.idea ?? "").trim().split(/\s+/).length < 5) er.push(`${r}: la simulación necesita «idea» (qué se ve y el momento atrapante, 5 palabras o más).`);
      if (isObj(x.datos) && x.datos.codigo !== undefined) av.push(`${r}: el código de la simulación lo escribe el paso de simulación; se ignoró el «codigo» del Director de arte.`);
    }
    if (recurso === "modelo3d" && !hay3d) er.push(`${r}: este catálogo no tiene un formato de modelo 3D; elige imagen, gráfico, captura o una pieza.`);
    if (!isObj(x.datos) && !tpl) { er.push(`${r}: «datos» debe ser un objeto con los campos del formato «${formato}».`); return; }
    const datos: Record<string, unknown> = tpl ? instanciarEscena(tpl, isObj(x.datos) ? x.datos : {}).datos : (x.datos as Record<string, unknown>);
    if (recurso === "simulacion" && !tpl) delete datos.codigo;
    const prompt = texto(x.prompt);
    if (recurso === "imagen" && prompt.length < 20) er.push(`${r}: una escena de imagen necesita «prompt» (en inglés, de 20 a ${PROMPT_IMAGEN_MAX} caracteres: encuadre, lente, luz, hora, paleta, textura).`);
    if (recurso !== "imagen" && prompt) av.push(`${r}: solo las escenas de imagen llevan «prompt»; se ignoró.`);
    const animar = recurso === "imagen" && esSi(x.animarImagen);
    if (recurso !== "imagen" && esSi(x.animarImagen)) av.push(`${r}: solo las escenas de imagen se animan («animarImagen»); se ignoró.`);
    if (recurso === "grafico") {
      if (!duros.length) er.push(`${r}: el Guionista no entregó datos duros: no armes un gráfico con cifras propias; usa otro recurso para este beat.`);
      else { const ajenas = [...new Set(numerosDeGrafico(datos).filter(v => !estaEn(v, duros)))]; if (ajenas.length) er.push(`${r}: el gráfico usa cifras que no son datos duros del Guionista (${ajenas.join(", ")}); usa solo ${[...new Set(duros)].join(", ")}.`); }
    }
    let mundo: Mundo | undefined;
    if (x.mundo !== undefined) {
      mundo = validarMundo(x.mundo, r, er, av);
      if (mundo && ["capa3d", "simulacion", "historia"].includes(formato)) { av.push(`${r}: el formato «${formato}» dibuja su propio cuadro; el mundo «${mundo.tipo}» se quitó.`); mundo = undefined; }
      if (mundo?.tipo === "pelea" && (!mundo.a || !mundo.b)) er.push(`${r}: el mundo «pelea» necesita «a» y «b» (quién contra quién, rótulos cortos): la metáfora es A vence a B.`);
    }
    const accion = validarAccion(x.accion, r, er);
    escenas.push({ beat: i + 1, recurso, formato, datos, ...(tpl ? { plantilla: tplId } : {}), ...(recurso === "imagen" && prompt ? { prompt } : {}), ...(animar ? { animarImagen: true, movimiento: texto(x.movimiento) } : {}), ...(mundo ? { mundo } : {}), ...(accion ? { accion } : {}) });
  });
  if (escenas.filter(e => e.recurso === "simulacion").length > MAX_SIMULACIONES) er.push(`Pediste ${escenas.filter(e => e.recurso === "simulacion").length} simulaciones y va a lo más ${MAX_SIMULACIONES} por video (es el gancho): cambia las otras por otro recurso.`);
  // storyboard de acción (con animador): ≥ 60 % de las escenas (las imágenes y los mundos cuentan), sin contar el cierre, traen un sujeto que actúa; el resto reparte otros recursos (variedad)
  if (o.storyboard && escenas.length === lista.length) {
    const ctas = escenas.filter(e => e.formato === "cta").length, req = accionesRequeridas(escenas.length, ctas), con = escenas.filter(e => e.accion || e.recurso === "imagen" || e.mundo).length;
    const trasAnimar = recursosTrasAnimar(escenas), sinCta = trasAnimar.filter(x => x !== "cta"), distintos = new Set(sinCta).size, nTexto = sinCta.filter(x => x === "texto").length;
    if (sinCta.length >= 3 && !sinCta.every(x => x === "personajes") && (distintos < Math.min(VARIEDAD_MIN, sinCta.length) || nTexto > TEXTO_MAX)) er.push(`Variedad de recursos: tras animar, tus escenas quedan como ${trasAnimar.join(" → ")} (${distintos} recurso(s) distinto(s) sin contar el cta; la hoja exige al menos ${Math.min(VARIEDAD_MIN, sinCta.length)} y a lo más ${TEXTO_MAX} escena de texto). TODA escena con acción cuyo formato es de texto, gráfico, captura o pieza se anima y cuenta como el MISMO recurso «simulacion»: anima solo 2 o 3 y reparte las demás en otros recursos QUE SE MUEVAN: un «mundo» (hud-juego, pelea, noir, wireframe, ascii-glitch), personajes o 1 escena de texto cinético.`);
    // la hoja también mide «movimiento-real»: el cta ya usa el único cuadro quieto permitido; una escena 3D (movimiento medido 36 %, corrida 2026-11-22) lo hace fallar. La imagen-fondo y el cta ya NO cuentan como quietas: el formato lleva su propia «vida» (pradera-formatos.js) y la receta del día EXIGE imagen-fondo
    const quietas = escenas.map((e, i) => ({ e, r: trasAnimar[i] })).filter(x => (x.r === "3d-anime" || x.r === "3d-papel")).map(x => x.e.beat);
    if (quietas.length && escenas.some(e => e.formato === "cta")) er.push(`Movimiento real: la escena ${quietas.join(", ")} (3D) casi no se mueve y la hoja solo tolera una escena quieta, que ya es el cta: dale a esa escena un «mundo», una animación (con «accion») o personajes.`);
    if (con < req) er.push(`Storyboard de acción: ${con} de ${escenas.length} escenas traen «accion» con un sujeto que actúa y hacen falta ${req} (el 60 %, sin contar el cta). Agrega en cada escena "accion":{"sujeto":"qué se mueve (objeto, personaje, máquina, diagrama que se arma, partículas, mundo)","que_hace":"…","momento_clave":"…","estilo":"2d|3d"}: escenas sin acción ${escenas.filter(e => !e.accion && e.formato !== "cta").map(e => e.beat).join(", ")}.`);
  }
  // mundos: la metáfora se usa donde calza, no en todo el video; nunca el mismo mundo en escenas seguidas
  const conMundo = escenas.filter(e => e.mundo).length;
  if (conMundo > Math.ceil(escenas.length / 2)) er.push(`Usaste un «mundo» en ${conMundo} de ${escenas.length} escenas: va solo donde la metáfora calza (a lo más ${Math.ceil(escenas.length / 2)}); quita los que no cuentan nada.`);
  escenas.forEach((e, i) => { if (i && e.mundo && e.mundo.tipo === escenas[i - 1].mundo?.tipo) er.push(`Las escenas ${i} y ${i + 1} repiten el mundo «${e.mundo.tipo}»: cambia uno o quítalo.`); });
  const tipos = new Set(escenas.map(e => e.recurso)), imgs = escenas.filter(e => e.recurso === "imagen").length;
  if (escenas.length === lista.length && tipos.size < 2) er.push(`Todas las escenas usan el mismo tipo de recurso («${[...tipos][0] ?? ""}»): combina al menos 2 tipos distintos (${RECURSOS.join(", ")}).`);
  if (o.imagenesLocales === false || max === 0) { if (imgs) er.push(`No hay generación de imágenes disponible (${o.imagenesLocales === false ? "sin Imagen local" : "máximo 0"}): quita las escenas de recurso «imagen» y compensa con gráficos, capturas o piezas por código.`); }
  else {
    if (imgs > max) er.push(`Pediste ${imgs} imágenes y el máximo es ${max} (cada una tarda cerca de 1 minuto en este equipo).`);
    if (o.imagenesLocales === true && escenas.length === lista.length && imgs < 1) er.push("Hay generación local de imágenes: al menos un beat debe usar una imagen generada del tema (recurso «imagen», formato «imagen-fondo»).");
  }
  if (er.length) return { ok: false, errores: er, avisos: av };
  return { ok: true, errores: [], avisos: av, valor: { estilo, ...(texto(p.aspecto) ? { aspecto: texto(p.aspecto) } : {}), ...(isObj(p.direccion) ? { direccion: p.direccion } : {}), ...(isObj(p.subtitulos) ? { subtitulos: p.subtitulos } : {}), escenas } };
}


// ---------------------------------------------------------------- 3. DIRECTOR DE CÁMARA Y MONTAJE (cámara + transición + plan de sonido)
const tipoTransicion = (v: unknown): string => texto(isObj(v) ? v.tipo : v);
/**
 * Valida al Director de cámara y montaje: un movimiento del vocabulario COMPLETO de `CAMARAS` por escena (clásicos y con capas), sin repetir en escenas consecutivas,
 * ≥3 distintos desde 4 escenas, «dolly-zoom» a lo más una vez, un `encuadre` por escena y el plan de sonido (`audio.sonido`) con un FOL o SFX en cada escena con acción física.
 * `beats` (opcional) permite comprobar la regla de sonido; `sonido: false` la omite (solo para pruebas del montaje).
 */
export function validarCamara(raw: unknown, o: { n: number; beats?: Beat[]; arte?: PlanArte; sonido?: boolean }): ValidacionRol<PlanCamara> {
  const er: string[] = [], av: string[] = [];
  let p: unknown = raw;
  try { p = parseGuion(raw); } catch { return { ok: false, errores: ["La respuesta no es un JSON: debe ser un objeto con «escenas»: [{beat, encuadre, camara, transicion, corteAlGolpe}] y «sonido»: [...]."], avisos: [] }; }
  if (!isObj(p)) return { ok: false, errores: ["La respuesta debe ser un objeto JSON con «escenas» y «sonido»."], avisos: [] };
  const lista = Array.isArray(p.escenas) ? p.escenas : [];
  if (lista.length !== o.n) er.push(`«escenas» debe tener una entrada por escena: ${o.n} (trae ${lista.length}).`);
  const escenas: EscenaCamara[] = [];
  lista.forEach((x, i) => {
    const r = `escenas[${i + 1}]`;
    if (!isObj(x)) { er.push(`${r}: debe ser {beat, encuadre, camara, transicion, corteAlGolpe}.`); return; }
    const encuadre = texto(x.encuadre) as Encuadre, camara = texto(x.camara), transicion = tipoTransicion(x.transicion), beat = Number(x.beat ?? i + 1);
    if (beat !== i + 1) er.push(`${r}: «beat» debe ser ${i + 1} (una entrada por escena, en orden).`);
    const arte = o.arte?.escenas[i];
    if (arte && camara === "giro-cenital" && (arte.formato !== "capa3d" || !arte.datos.modelo || arte.datos.camara3d)) {
      er.push(`${r}: «giro-cenital» necesita «capa3d» con un modelo y sin cámara 3D preasignada; elige otra cámara para esta escena.`);
    }
    if (!(ENCUADRES as readonly string[]).includes(encuadre)) er.push(`${r}: «encuadre» debe ser ${ENCUADRES.join(", ")} (llegó «${texto(x.encuadre)}»).`);
    if (!(CAMARAS as readonly string[]).includes(camara)) er.push(`${r}: «camara» debe ser uno de: ${CAMARAS.join(", ")} (llegó «${camara}»).`);
    if (!(TRANSICIONES_DIRECCION as readonly string[]).includes(transicion)) er.push(`${r}: «transicion» debe ser una de: ${TRANSICIONES_DIRECCION.join(", ")} (llegó «${transicion}»).`);
    if (x.corteAlGolpe !== undefined && typeof x.corteAlGolpe !== "boolean") er.push(`${r}: «corteAlGolpe» debe ser true o false.`);
    escenas.push({ beat: i + 1, encuadre, camara, transicion, corteAlGolpe: x.corteAlGolpe === true });
  });
  if (!er.length) {
    escenas.forEach((e, i) => { if (i && e.camara !== "ninguna" && e.camara === escenas[i - 1].camara) er.push(`Las escenas ${i} y ${i + 1} repiten el movimiento «${e.camara}»: el mismo movimiento no va en escenas consecutivas; cambia el de una.`); });
    const distintos = [...new Set(escenas.map(e => e.camara).filter(c => c !== "ninguna"))];
    if (escenas.length >= 4 && distintos.length < 3) er.push(`Con ${escenas.length} escenas usa al menos 3 movimientos de cámara distintos (hoy: ${distintos.join(", ") || "ninguno"}). Movimientos: ${CAMARAS.filter(c => c !== "ninguna").join(", ")}.`);
    if (escenas.filter(e => e.camara === "dolly-zoom").length > 1) er.push("«dolly-zoom» es un vértigo para UNA revelación: úsalo a lo más una vez por video.");
    // transiciones (la de la última escena no se ve: no hay a qué pasar)
    const tr = escenas.slice(0, -1).map(e => canonTransicion(e.transicion) ?? e.transicion);
    if (tr.filter(t => t === "portal").length > 1) er.push("«portal» es un cambio de mundo: úsalo a lo más una vez por video.");
    if (tr.filter(t => t === "glitch").length > 2) er.push("«glitch» a lo más dos veces por video (si no, deja de contar algo y se vuelve ruido).");
    tr.forEach((t, i) => { if (i && (TRANSICIONES_MOTIVADAS as readonly string[]).includes(t) && t === tr[i - 1]) er.push(`Las transiciones ${i} y ${i + 1} repiten «${t}» seguidas: una transición motivada no se repite al lado.`); });
    if (tr.length >= 3 && !tr.some(t => (TRANSICIONES_MOTIVADAS as readonly string[]).includes(t))) av.push(`Ninguna transición motivada (${TRANSICIONES_MOTIVADAS.join(", ")}): en un video de ${escenas.length} escenas usa al menos una donde la idea cambia de mundo, de causa a efecto o algo falla.`);
    if (tr.length >= 3 && new Set(tr).size === 1) av.push(`Todas las transiciones son «${tr[0]}»: varía según lo que cuenta cada cambio.`);
  }
  // plan de sonido por escena (lo que antes armaba el Director de un solo llamado)
  let sonido: EfectoPlan[] = [], secciones: SeccionMusica[] | undefined;
  if (o.sonido !== false) {
    const vs = validarSonido(p.sonido ?? [], o.n);
    er.push(...vs.errores); sonido = vs.lista;
    if (!vs.errores.length && !sonido.length) er.push("Falta el plan de sonido: «sonido» debe traer al menos un efecto (un AMB con loop para el ambiente y un FOL o SFX en cada escena con acción física).");
    if (p.secciones !== undefined) { const sc = validarSecciones(p.secciones); er.push(...sc.errores); secciones = sc.lista; }
    if (o.beats && !vs.errores.length) for (const n of escenasConAccion(o.beats.map(b => ({ voz: b.voz })))) if (!sonido.some(f => f.escena === n && (f.capa === "FOL" || f.capa === "SFX"))) er.push(`La escena ${n} tiene una acción física en la narración y ningún efecto FOL o SFX planificado en «sonido»: agrégalo (si no, la hoja lo reporta como «sfx-faltante»).`);
  }
  if (er.length) return { ok: false, errores: er, avisos: av };
  return { ok: true, errores: [], avisos: av, valor: { escenas, sonido, ...(secciones?.length ? { secciones } : {}) } };
}

// ---------------------------------------------------------------- ensamblado en el MISMO PlanDireccion que consume el motor
/** Las transiciones motivadas necesitan su tiempo para leerse (el portal gira, el glitch dura unas ráfagas): no se acortan con «corteAlGolpe». */
const DUR_TRANSICION: Record<string, number> = { portal: 0.6, "barrido-desenfoque": 0.35, glitch: 0.3 };
const ENCUADRE_PROMPT: Record<Encuadre, string> = { general: "wide establishing shot", medio: "medium shot", detalle: "extreme close-up detail shot" };
const TIENE_ENCUADRE = /\b(close-?up|wide|medium shot|establishing|low angle|high angle|over-the-shoulder|macro|aerial|overhead|extreme)\b/i;
/** Junta los tres roles en el plan crudo que recibe `validarPlan` (el mismo contrato que entregaba el Director de un solo llamado). */
export function ensamblarPlan(g: PlanGuionista, a: PlanArte, c: PlanCamara, e: Pick<DirectorEntrada, "aspecto">, cat: Catalogo = catalogo()): { titulo: string; guion: Record<string, unknown>; imagenes: PlanImagen[]; musica: PlanMusica } {
  const aspecto = (ASPECTOS as readonly string[]).includes(String(e.aspecto)) ? String(e.aspecto) : (ASPECTOS as readonly string[]).includes(String(a.aspecto)) ? String(a.aspecto) : "9:16";
  const imagenes: PlanImagen[] = [];
  const escenas = g.beats.map((b, i) => {
    const art = a.escenas[i], cam = c.escenas[i];
    if (art.recurso === "imagen" && art.prompt) imagenes.push({ escena: i + 1, prompt: TIENE_ENCUADRE.test(art.prompt) ? art.prompt : `${ENCUADRE_PROMPT[cam.encuadre]}, ${art.prompt}`, ...(art.animarImagen ? { animarImagen: true, movimiento: art.movimiento ?? "" } : {}) });
    // golpes visuales (2 a 3,5 s) repartidos por código sobre la duración estimada de la voz: la regla de golpes de la hoja no depende de que la IA los declare
    // «corte al golpe» = transición corta (0,15 s): el cambio cae sobre el golpe en vez de arrastrarse
    const transicion = cam.transicion === "corte" ? { tipo: "corte" } : { tipo: cam.transicion, dur: DUR_TRANSICION[canonTransicion(cam.transicion) ?? ""] ?? (cam.corteAlGolpe ? 0.15 : 0.35) };
    return { formato: art.formato, datos: JSON.parse(JSON.stringify(art.datos)) as Record<string, unknown>, voz: b.voz, golpes: golpesNarrativos(Math.max(3, palabras(b.voz) / PALABRAS_POR_SEG + 0.8)), ...(cam.camara !== "ninguna" ? { camara: cam.camara } : {}), encuadre: cam.encuadre, transicion, ...(art.mundo ? { mundo: JSON.parse(JSON.stringify(art.mundo)) } : {}) };
  });
  void cat;
  const guion: Record<string, unknown> = { aspecto, estilo: a.estilo, titulo: g.titulo, ...(a.direccion ? { direccion: JSON.parse(JSON.stringify(a.direccion)) } : {}), subtitulos: a.subtitulos ?? { modo: "frase" }, escenas };
  // plan de sonido del Director de cámara y montaje: efectos por escena y secciones de la música (si no trae secciones, `validarPlan` completa la música como siempre)
  guion.audio = { sfx: "auto", ...(c.sonido.length ? { sonido: JSON.parse(JSON.stringify(c.sonido)) } : {}), ...(c.secciones?.length ? { musica: { genero: g.musica.genero, energia: g.musica.energia, secciones: JSON.parse(JSON.stringify(c.secciones)) } } : {}) };
  return { titulo: g.titulo, guion, imagenes, musica: g.musica };
}

// ---------------------------------------------------------------- prompts (cada rol, su sistema; las skills las agrega el motor por rol)
const SISTEMA_COMUN = "Escribe en español de Chile; no inventes cifras ni citas. En noticias puedes explicar y contrastar con precisión; atribuye las promesas y mediciones a quien corresponde. El crédito, nombre del medio o enlace no se narra ni se pone como placa en el video. Respondes SOLO con un objeto JSON, sin texto fuera del JSON.";

export function promptSistemaGuionistaVideo(): string {
  return [
    "Eres el GUIONISTA de un video corto hecho por código. Decides QUÉ se cuenta y en qué orden. NO eliges formatos, cámaras, colores ni recursos: eso lo deciden el Director de arte y el Director de cámara después de ti.",
    `Entregas: {"titulo":"…","beats":[{"rol":"gancho|desarrollo|cierre","voz":"narración de este beat","intencion":"qué ve el público, en palabras"}],"datosDuros":[{"etiqueta":"…","valor":<número o texto con la cifra>,"unidad"?:"…","fuente"?:"quién lo afirma"}],"musica":{"genero":"${GENEROS_MUSICA.join("|")}","energia":"baja|media|alta","descripcion":"<ánimo, en inglés, para generar música>"}}`,
    `Reglas: de 3 a 6 beats; el primero es «gancho» (un contraste, una pregunta o una consecuencia verificable en las primeras palabras), los del medio «desarrollo» y el último «cierre». Una idea por beat. La narración suma ${PALABRAS_POR_SEG} palabras por segundo del video. «datosDuros»: SOLO cifras que aparecen en la noticia o los datos, copiadas tal cual (nada de redondear ni calcular); lista vacía si no hay. «intencion»: 6 a 15 palabras sobre qué debe VER el público, variando entre cosa concreta, número, texto y diagrama; nunca nombres de formatos ni de cámara; sin logos, marcas ni personas reales.`,
    SISTEMA_COMUN, REGLAS_NARRATIVAS,
  ].join("\n\n");
}
export function promptUsuarioGuionistaVideo(e: DirectorEntrada, errores: string[] = [], previo = "", leccion = ""): string {
  const L: string[] = [`Objetivo: ${e.objetivo || "informar"}. Duración aproximada: ${e.duracion || e.plan?.duracion || 30} s. Tono: ${e.tono || "cercano y claro"}.`];
  if (e.plan) L.push(`Duración exigida: entre ${e.plan.duracionMin} y ${e.plan.duracionMax} s con voz (objetivo ${e.plan.duracion} s).`);
  if (e.tema) L.push(`TEMA: ${e.tema}`);
  if (e.datos !== undefined && e.datos !== "") L.push(`DATOS (úsalos tal cual, no inventes más):\n${typeof e.datos === "string" ? e.datos : JSON.stringify(e.datos)}`);
  if (e.lecciones) L.push(e.lecciones);
  return cierrePrompt(L, errores, previo, leccion);
}
function cierrePrompt(L: string[], errores: string[], previo: string, leccion: string): string {
  if (leccion) L.push(leccion);
  if (errores.length) L.push(`Tu respuesta anterior NO cumplió. Corrige TODO esto y devuelve el JSON completo otra vez:\n- ${errores.slice(0, 12).join("\n- ")}${previo ? `\nTu respuesta anterior: ${previo.slice(0, 4000)}` : ""}`);
  return L.join("\n\n");
}

/** Qué formatos son de cada tipo de recurso en este catálogo (sale del código, no escrito a mano). */
export function tablaRecursos(cat: Catalogo = catalogo()): string {
  return RECURSOS.map(r => `${r}: ${Object.keys(cat.formatos).filter(f => recursoDeFormato(f) === r).join(", ") || "(ninguno en este catálogo)"}`).join("\n");
}
export function promptSistemaArte(cat: Catalogo = catalogo(), maxImagenes = DIRECTOR_MAX_IMAGENES, o: { imagenesLocales?: boolean; storyboard?: boolean; maxClips?: number } = {}): string {
  const animar = o.imagenesLocales === false || maxImagenes === 0 ? "" : reglaAnimar(clipsPermitidos(o.maxClips));
  const imagen = o.imagenesLocales === false || maxImagenes === 0
    ? "No hay generación de imágenes: no uses el recurso «imagen»; compensa con gráficos, capturas y piezas por código."
    : `${o.imagenesLocales === true ? "HAY generación local de imágenes: usa AL MENOS 1 imagen generada del tema" : "Puedes pedir imágenes generadas del tema"} (máximo ${maxImagenes}, recurso «imagen», formato «imagen-fondo»). Cada «prompt» va en INGLÉS y es cinematográfico: encuadre, lente, dirección y dureza de la luz, hora, paleta coherente con la del video y textura; sin texto escrito, logos, marcas ni personas reales.`;
  return [
    "Eres el DIRECTOR DE ARTE de un video corto hecho por código. Recibes los beats del Guionista y eliges CON QUÉ se ve cada uno. NO cambias la narración ni las cifras; NO decides cámara ni transiciones (lo hace el Director de cámara y montaje).",
    `Entregas: {"estilo":"<id de estilo>","aspecto"?:"${ASPECTOS.join("|")}","direccion":{…},"subtitulos"?:{"modo":"palabra|frase|off"},"escenas":[{"beat":<n>,"recurso":"${RECURSOS.join("|")}","formato":"<id del catálogo>","datos":{…campos del formato…},"prompt"?:"<solo recurso imagen>",${animar ? '"animarImagen"?:true,"movimiento"?:"<inglés, solo recurso imagen>",' : ""}"mundo"?:{"tipo":"${MUNDOS.join("|")}",…}}]}. Una escena por beat, en orden.`,
    `Tipos de recurso y sus formatos en este catálogo (el recurso debe coincidir con el formato):\n${tablaRecursos(cat)}`,
    `MUNDOS (opcional, "mundo":{"tipo":…} en la escena): cambian el género visual de la escena SIN cambiar su formato, como metáfora de la idea. Úsalos solo donde la metáfora calza (a lo más la mitad de las escenas, nunca el mismo dos veces seguidas): ${MUNDOS.map(m => `«${m}» ${DOC_MUNDOS[m]}`).join(" · ")}.`,
    `Reglas: usa al menos 2 tipos de recurso distintos. ${imagen} Un gráfico (grafico-barras, grafico-linea, tabla-barras, contador, dato…) usa SOLO las cifras de «datosDuros» del Guionista, tal cual; sin datos duros no hay gráfico. Ningún formato tres veces seguidas; el último beat cierra con «cta»; el primero engancha con contraste (nunca un título quieto). Elige el estilo, la paleta y el fondo por el ánimo del tema; fondo no liso; 3 a 7 palabras por pantalla. No copies la receta de otros videos: si el motor te avisa que repites, cambia el tipo de recurso y el formato de los beats del medio.`,
    cat.formatos.capa3d ? "Composición de perfil con titular detrás: si expresa el beat, usa capa3d con planos fondo, medio y frente. Titular real de 1–4 palabras en el plano medio; sujeto de perfil en el frente, hacia un tercio y mirando al espacio libre. Se puede ocultar una parte decorativa del titular; conserva cada palabra imprescindible legible. La imagen del sujeto debe ser original, sin letras y recortada si es un plano de imagen. Un modelo en frente admite pose y giro; deja camara3d al director de cámara." : "",
    ...(o.storyboard ? [docStoryboard()] : []),
    ...(animar ? [animar] : []),
    SISTEMA_COMUN, docGuionVideo(cat), docDireccion(cat), limitesReales(cat),
  ].join("\n\n");
}
/** Contrato del STORYBOARD DE ACCIÓN para el Director de arte (cuando hay animador). */
export function docStoryboard(): string {
  return [
    `STORYBOARD DE ACCIÓN (obligatorio): cada escena lleva "accion":{"sujeto":"…","que_hace":"…","momento_clave":"…","estilo":"2d|3d"} = qué se MUEVE en pantalla, no qué texto va. Sujeto = un objeto, personaje, máquina, diagrama que se arma, partículas o un mundo (nunca «texto», «titular», «fondo» ni «cámara»); que_hace = el movimiento con un verbo (cae, se arma, choca, crece, se divide); momento_clave = el instante que el público tiene que ver sí o sí (el cambio). Al menos el 60 % de las escenas con acción (una imagen generada o un «mundo» cuentan como acción cubierta).`,
    "Un animador escribe en paralelo una animación por código por cada escena con acción (misma paleta y mismo grosor de trazo en todo el video) y el texto de «datos» (titular, dato o rótulo) va ENCIMA como capa, en una franja arriba: deja ese texto corto (3 a 7 palabras, o una cifra con su etiqueta). REPARTE LOS RECURSOS (la hoja lo mide: al menos 3 recursos distintos sin contar el cta): toda escena con acción que se anima cuenta como UN solo recurso «simulacion»; anima solo 2 o 3 y haz las demás con otros recursos que SE MUEVAN y no se animan: un «mundo» (cuenta como acción cubierta), personajes o 1 escena de texto cinético. Un 3D sin movimiento propio hace fallar «movimiento-real»; la imagen generada (imagen-fondo) sí lleva movimiento propio. Si una animación no pasa la prueba, esa escena queda con su formato de texto: elige igual un formato coherente para cada escena. Varía los sujetos entre escenas (no el mismo objeto cinco veces) y usa 3d solo si la idea gana con volumen.",
  ].join("\n");
}
/** Lo que la biblioteca ofrece por beat (las 3 a 5 mejores), como texto para el Director de arte. */
export interface OpcionBiblioteca { beat: number; hits: Hit[] }
export function textoPlantillas(ops: OpcionBiblioteca[]): string {
  const filas = ops.filter(o => o.hits.length).map(o => `beat ${o.beat}: ` + o.hits.map(h => {
    const t = h.plantilla, f = t.cuerpo.tipo === "escena-pradera" ? String(t.cuerpo.escena.formato) : "?";
    return `«${t.id}» (${t.nombre}; formato ${f}; parámetros: ${t.parametros.map(x => `${x.clave}=${JSON.stringify(x.defecto ?? null).slice(0, 40)}`).join(", ") || "ninguno"})`;
  }).join(" | "));
  return filas.length ? ["PLANTILLAS DE LA BIBLIOTECA (opciones por beat, sin obligación: sirven de punto de partida si encajan con la intención del beat; si usas una, pon «plantilla»: «<id>» y el formato de la plantilla, y en «datos» solo sus parámetros con TU contenido):", ...filas].join("\n") : "";
}
export function promptUsuarioArte(e: DirectorEntrada, g: PlanGuionista, errores: string[] = [], previo = "", leccion = "", plantillas: OpcionBiblioteca[] = []): string {
  const L: string[] = [`Aspecto: ${e.aspecto || "9:16"}. Objetivo: ${e.objetivo || "informar"}.`];
  if (e.plan) L.push(e.plan.restricciones);
  L.push(`BEATS DEL GUIONISTA (no los cambies):\n${JSON.stringify(g.beats)}`);
  L.push(`DATOS DUROS (únicas cifras permitidas en gráficos): ${g.datosDuros.length ? JSON.stringify(g.datosDuros) : "ninguno"}`);
  const tp = textoPlantillas(plantillas); if (tp) L.push(tp);
  const idea = ideaDeRecreacion(e.datos) || ideaDeRecreacion(e.tema);
  if (idea) L.push(`IDEA DE RECREACIÓN (del dossier): ${idea.slice(0, 900)}
Puedes pedir UNA escena «simulacion» (recurso «simulacion») que recree ese mecanismo como gancho (beat 1 o 2): en «datos» solo {"idea","rotulo"?,"estilo"?}; el código lo escribe otro paso.`);
  if (e.lecciones) L.push(e.lecciones);
  return cierrePrompt(L, errores, previo, leccion);
}

export function promptSistemaCamara(): string {
  return [
    "Eres el DIRECTOR DE CÁMARA Y MONTAJE de un video corto hecho por código. Recibes las escenas ya armadas (beat, formato, intención, narración) y decides por escena: encuadre, movimiento de cámara, transición, si el corte cae sobre el golpe del audio y el PLAN DE SONIDO. NO cambias formatos, textos ni narración.",
    `Entregas: {"escenas":[{"beat":<n>,"encuadre":"${ENCUADRES.join("|")}","camara":"${CAMARAS.join("|")}","transicion":"${TRANSICIONES_DIRECCION.join("|")}","corteAlGolpe":true|false}],"sonido":[{efecto de audio.sonido}…],"secciones"?:[{de,a,energia,bpm?}]}. Una entrada de «escenas» por escena, en orden.`,
    `Vocabulario de cámara COMPLETO. Clásicos: acercar tensa, alejar revela, izquierda y derecha acompañan, arriba y abajo dan escala, orbita glorifica, sacudida solo sobre un impacto, ninguna = quieta. Con capas (el texto siempre queda en la zona segura): ${CAMARAS_NUEVAS.map(c => `«${c}» ${DOC_CAMARAS[c]}`).join(" · ")}. Encuadre: ${DOC_ENCUADRES}.`,
    `Transiciones (la transición de una escena es el paso a la siguiente; elígela por lo que CUENTA ese cambio): ${TRANSICIONES_CANON.map(t => `«${t}» ${DOC_TRANSICIONES[t]}`).join(" · ")}. Las motivadas (${TRANSICIONES_MOTIVADAS.join(", ")}) no se repiten seguidas; «portal» a lo más una vez y «glitch» a lo más dos. Si la escena siguiente tiene otro «mundo», el paso ideal es «portal» o «glitch». Ritmo: el motor corta solo de plano cada ~2–3 s dentro de cada escena (sub-planos); tú eliges el plano de arranque (encuadre y movimiento).`,
    `Reglas: el MISMO movimiento no se repite en escenas consecutivas; desde 4 escenas usa al menos 3 movimientos distintos (aprovecha el vocabulario con capas, no solo los clásicos); «dolly-zoom» a lo más una vez. Cada escena de más de 3 s lleva un movimiento, salvo los formatos que ya se mueven (${FORMATOS_CAMARA_PROPIA.join(", ")}: para esos puedes dejar «ninguna»). Alterna encuadres general, medio y detalle. Transiciones: no la misma en todas; «corteAlGolpe» true en los cambios de más energía (el cambio cae sobre el golpe del audio). Si la hoja midió que los cortes no caen sobre golpes (sync), ajusta transiciones y secciones de la música, no la narración.`,
    "Decide por lo que descubre el plano. Usa seguimiento si un personaje camina; revelado-lateral si un objeto de primer término despeja el encuadre; órbita o arco si importa el volumen. Giro-cenital solo para capa3d con modelo y sin cámara 3D preasignada, cuando mirar desde arriba explica una relación espacial. Si el material es plano y necesita mostrar una vista desde arriba, parte de una referencia ya cenital y usa un movimiento 2D suave.",
    docSonido(4), SISTEMA_COMUN,
  ].join("\n\n");
}
export function promptUsuarioCamara(e: DirectorEntrada, g: PlanGuionista, a: PlanArte, errores: string[] = [], previo = "", leccion = ""): string {
  const L: string[] = [`Ritmo/objetivo: ${e.objetivo || "informar"}. Escenas: ${a.escenas.length}.`];
  if (e.plan) L.push(e.plan.restricciones);
  L.push(`ESCENAS:
${JSON.stringify(g.beats.map((b, i) => ({ beat: b.n, rol: b.rol, formato: a.escenas[i]?.formato, recurso: a.escenas[i]?.recurso, modelo3d: Boolean(a.escenas[i]?.datos.modelo), camaraPreasignada: Boolean(a.escenas[i]?.datos.camara3d), ...(a.escenas[i]?.mundo ? { mundo: a.escenas[i].mundo!.tipo } : {}), intencion: b.intencion, voz: b.voz })))}`);
  if (e.lecciones) L.push(e.lecciones);
  return cierrePrompt(L, errores, previo, leccion);
}

// ---------------------------------------------------------------- correr un rol con su propia escalera
export interface ResultadoRol<T> { ok: boolean; valor?: T; texto: string; nivel: number; llamadas: number; errores: string[]; avisos: string[]; /** Peldaños que no dieron la talla antes de este. */ escalado: string[] }
export interface EntradaRol<T> { rol: string; niveles: NivelDirector[]; sistema: string; prompt: (errores: string[], previo: string, leccion: string) => string; validar: (t: string) => ValidacionRol<T>; reintentos: number; inicio?: number; errores?: string[]; previo?: string; rechazos?: string[] }
/**
 * Corre UN rol: llama, valida con SU validador y reintenta con el motivo; si en un peldaño no valida tras los reintentos, sube de modelo SOLO ese rol
 * (los otros dos no se tocan). `errores`/`previo` iniciales permiten devolverle al rol un plan que otro control rechazó (repetición, medición).
 */
export async function correrRol<T>(c: EntradaRol<T>): Promise<ResultadoRol<T>> {
  let errores = c.errores ?? [], previo = c.previo ?? "", llamadas = 0, leccion = ""; const escalado: string[] = [];
  const ini = Math.max(0, Math.min(c.niveles.length - 1, c.inicio ?? 0));
  for (let i = ini; i < c.niveles.length; i++) {
    for (let k = 0; k <= c.reintentos; k++) {
      llamadas++;
      let t = "";
      try { t = await c.niveles[i].ia(c.sistema, c.prompt(errores, previo, leccion)); } catch (err) { errores = [`la llamada a la IA falló: ${(err as Error).message}`]; c.rechazos?.push(`${c.rol}/${c.niveles[i].nombre}: ${errores[0]}`); continue; }
      const v = c.validar(t);
      if (v.ok && v.valor) return { ok: true, valor: v.valor, texto: t.trim(), nivel: i, llamadas, errores: [], avisos: v.avisos, escalado };
      errores = v.errores; previo = t.trim(); c.rechazos?.push(`${c.rol}/${c.niveles[i].nombre} intento ${k + 1}: ${v.errores.join(" | ").slice(0, 400)}`);
    }
    escalado.push(c.niveles[i].nombre);
    leccion = `EL MODELO ANTERIOR (${c.niveles[i].nombre}) NO DIO LA TALLA en este rol. Lo que rechazó el motor: ${errores.join(" · ").slice(0, 900)}. Hazlo bien a la primera.`;
  }
  return { ok: false, texto: previo, nivel: c.niveles.length - 1, llamadas, errores, avisos: [], escalado };
}

// ---------------------------------------------------------------- a qué rol se devuelve cada rechazo
/** Rol al que corresponde un error del plan ensamblado (las reglas de dirección y la validación de guion). */
export function rolDeErrorPlan(msg: string): RolVideo {
  if (/c[áa]mara|movimiento|transici[óo]n|golpe|quieto/i.test(msg)) return "camara";
  if (/\bvoz\b|narraci[óo]n|El plan dura|palabras por segundo/i.test(msg)) return "guionista";
  return "arte";
}
/** Rol de los tres que corresponde a un responsable de `Falla`: historia y escenas escriben (guionista), el animador dibuja con el arte, cámara y sonido son del Director de cámara y montaje. */
export const rolVideoDeResponsable = (r: Responsable): RolVideo => (r === "historia" || r === "escenas" ? "guionista" : r === "arte" || r === "animador" ? "arte" : "camara");
/** Rol de los tres que corrige una regla medida en la hoja de contacto: el sonido también es del Director de cámara y montaje (sale de `fallaDeMedicion`, el mismo mapa de `enrutar`). */
export const rolVideoDeFalla = (id: string): RolVideo => rolVideoDeResponsable(fallaDeMedicion(id, "").responsable);
/** Un error del plan ensamblado (reglas de dirección, validación del guion) como falla: dónde (la escena que nombre, si la nombra), qué y cómo corregir; el responsable sale del texto (`rolDeErrorPlan`) y de `enrutar`. */
export function fallaDeErrorPlan(msg: string): Falla {
  const rol = rolDeErrorPlan(msg), n = /\bescena\s+(\d+)/i.exec(msg)?.[1];
  const donde = { campo: (rol === "guionista" ? "guion" : "visual") as "guion" | "visual", ...(n ? { escena: Number(n) } : {}) };
  const id = `plan-${rol}-${createHash("sha1").update(msg.replace(/\d+/g, "#")).digest("hex").slice(0, 8)}`;
  return { id, donde, que: msg.slice(0, 400), como_corregir: `Corrige el plan para que cumpla la regla: ${msg}`.slice(0, 400), responsable: enrutar({ donde, responsable: rol === "guionista" ? "historia" : rol }) };
}
/** El control anti-repetición como fallas: una por rol culpable, con el motivo concreto del motor. */
export function fallasDeRepeticion(rep: Pick<Repeticion, "culpables" | "motivo">): Falla[] {
  return rep.culpables.map(r => ({ id: `repeticion-${r}`, donde: { campo: "visual" as const }, que: rep.motivo.slice(0, 400), como_corregir: r === "arte" ? "Cambia los formatos y el tipo de recurso de los beats del medio (no solo los textos)." : "Usa otros movimientos de cámara y otra distribución.", responsable: enrutar({ donde: { campo: "visual" }, responsable: r }) }));
}

// ---------------------------------------------------------------- el director de tres roles
export interface EscalerasRoles { guionista: NivelDirector[]; arte: NivelDirector[]; camara: NivelDirector[] }
export interface DirectorRolesResultado extends DirectorResultado {
  roles: { nivel: Record<RolVideo, string>; /** Peldaño (0 = modelo base) en que quedó cada rol: alimenta `nivelInicial` por rol. */ indice: Record<RolVideo, number>; /** Ids de las plantillas de la biblioteca que usó el Director de arte. */ plantillas: string[]; llamadas: Record<RolVideo, number>; similitud: number; repitio: boolean; huella: Huella; vueltas: number };
  /** Fallas localizadas que NO se resolvieron tras agotar las vueltas (con su responsable): también redactadas para una persona en `avisos`. */
  fallasAbiertas?: Falla[];
  /** Cuántas fallas devueltas a un rol quedaron resueltas al volver (`verificar`). */
  fallasResueltas?: number;
}
interface Estado { g: ResultadoRol<PlanGuionista>; a: ResultadoRol<PlanArte>; c: ResultadoRol<PlanCamara> }

export async function dirigirPorRoles(e: DirectorEntrada, esc: EscalerasRoles, o: {
  cat?: Catalogo; reintentos?: number; medir?: Medir; historial?: Huella[]; hoy?: Date;
  /** Qué hacer si los roles no entregan un plan (por defecto, el Director de un solo llamado con el primer peldaño del Guionista). */
  respaldo?: (motivo: string) => Promise<DirectorResultado>;
  onRol?: (rol: RolVideo, nivel: NivelDirector) => void;
  /** Peldaño en que parte cada rol (`nivelInicial` por historial de ese rol); por defecto el primero. */
  inicio?: Partial<Record<RolVideo, number>>;
  /** Biblioteca de plantillas (`buscarPlantillas` del módulo bibliotecaVideo): se ofrecen las mejores por beat al Director de arte. Sin ella, el arte elige solo. */
  biblioteca?: { buscar: (p: PedidoBusqueda) => Hit[] };
  /** Paso que escribe el código de la escena «simulacion» (modelo fuerte + validación en la caja). Sin él, una simulación cae a su respaldo. */
  simulacion?: { escribir: (p: PedidoSimulacion) => Promise<ResultadoSimulacion> };
  /** Animador por escena: con él, el Director de arte entrega el storyboard de acción y cada escena con acción se anima en paralelo (tope `concurrencia`, 4). */
  animar?: { escribir: (p: PedidoSimulacion) => Promise<ResultadoSimulacion>; concurrencia?: number };
} = {}): Promise<DirectorRolesResultado> {
  const cat = o.cat ?? catalogo(), max = Math.max(0, Math.min(DIRECTOR_MAX_IMAGENES, e.maxImagenes ?? DIRECTOR_MAX_IMAGENES)), reintentos = o.reintentos ?? 2;
  if (!String(e.tema ?? "").trim() && (e.datos === undefined || e.datos === "" || e.datos === null)) throw new Error("Al Director de video le falta el tema o los datos (por ejemplo la noticia).");
  for (const r of ROLES_VIDEO) if (!esc[r]?.length) throw new Error(`El rol «${r}» del Director no tiene un modelo con que trabajar.`);
  const hoy = o.hoy ?? new Date(), rechazos: string[] = [], avisos: string[] = [], escalado: string[] = [], llamadas: Record<RolVideo, number> = { guionista: 0, arte: 0, camara: 0 };
  const fuente = textoFuente(e), ideaRec = ideaDeRecreacion(e.datos) || ideaDeRecreacion(e.tema), cacheSim = new Map<string, ResultadoSimulacion>(), cacheAnim = new Map<string, ResultadoSimulacion>();
  /** Con animador se exige el storyboard; si el Director de arte no logra entregarlo en toda su escalera, se le pide UNA vez sin él (el video sale con tarjetas, no se pierde el plan). */
  let storyboard = !!o.animar;
  /** Completa (o hace caer a su respaldo) la escena «simulacion» del plan elegido; el código se pide una sola vez por idea. */
  const conSimulacion = async (p: PlanDireccion): Promise<void> => {
    if (!p.guion.escenas.some(x => x.formato === "simulacion")) return;
    const sinPaso = async (): Promise<ResultadoSimulacion> => ({ ok: false, errores: ["no hay paso de simulación configurado"], llamadas: 0, rechazos: [] });
    const av = await completarSimulaciones(p, o.simulacion?.escribir ?? sinPaso, { imagenesLocales: e.imagenesLocales, maxImagenes: max, contexto: ideaRec, cat, cache: cacheSim });
    avisos.push(...av); for (const v of cacheSim.values()) rechazos.push(...v.rechazos.filter(x => !rechazos.includes(x)));
  };
  const opts = { cat, maxImagenes: max, maxClips: e.maxClips, duracion: e.duracion, reglas: true, ...(e.plan ? { plan: e.plan } : {}), ...(e.imagenesLocales !== undefined ? { imagenesDisponibles: e.imagenesLocales } : {}) };
  const sistema = { guionista: promptSistemaGuionistaVideo(), arte: promptSistemaArte(cat, max, { imagenesLocales: e.imagenesLocales, maxClips: e.maxClips, storyboard }), camara: promptSistemaCamara() };
  const respaldo = async (motivo: string, abiertas: Falla[] = []): Promise<DirectorRolesResultado> => {
    const r = o.respaldo ? await o.respaldo(motivo) : await dirigir(e, esc.guionista[0].ia, { cat, ...(o.medir ? { medir: o.medir } : {}) });
    const total = Object.values(llamadas).reduce((a, b) => a + b, 0);
    return { ...r, ...(abiertas.length ? { fallasAbiertas: abiertas } : {}), avisos: [`Los tres roles del Director no entregaron un plan (${motivo.slice(0, 220)}); usé el Director de un solo llamado.`, ...(abiertas.length ? [`Fallas abiertas: ${redactarAbiertas(abiertas)}`.slice(0, 900)] : []), ...r.avisos], llamadas: (r.llamadas ?? 0) + total, roles: { nivel: { guionista: "-", arte: "-", camara: "-" }, indice: { guionista: -1, arte: -1, camara: -1 }, plantillas: [], llamadas, similitud: 0, repitio: false, huella: huellaDe(r.guion, hoy.toISOString(), r.titulo), vueltas: 0 } };
  };
  const cuenta = <T>(rol: RolVideo, r: ResultadoRol<T>): ResultadoRol<T> => { llamadas[rol] += r.llamadas; escalado.push(...r.escalado.map(n => `${rol}:${n}`)); return r; };
  let opcionesBib: OpcionBiblioteca[] = [];
  const plantillasOfrecidas = () => new Map(opcionesBib.flatMap(x => x.hits.map(h => [h.plantilla.id, h.plantilla] as [string, PlantillaVideo])));
  const corre = {
    guionista: (extra: Partial<EntradaRol<PlanGuionista>> = {}) => correrRol<PlanGuionista>({ rol: "guionista", niveles: esc.guionista, sistema: sistema.guionista, prompt: (er, pv, le) => promptUsuarioGuionistaVideo(e, er, pv, le), validar: t => validarGuionista(t, { fuente, duracion: e.duracion, ...(e.plan ? { plan: e.plan } : {}) }), reintentos, rechazos, ...extra }).then(r => cuenta("guionista", r)),
    arte: (g: PlanGuionista, extra: Partial<EntradaRol<PlanArte>> = {}) => correrRol<PlanArte>({ rol: "arte", niveles: esc.arte, sistema: sistema.arte, prompt: (er, pv, le) => promptUsuarioArte(e, g, er, pv, le, opcionesBib), validar: t => validarArte(t, { cat, guionista: g, maxImagenes: max, imagenesLocales: e.imagenesLocales, plantillas: plantillasOfrecidas(), ...(ideaRec ? { ideaRecreacion: ideaRec } : {}), storyboard }), reintentos, rechazos, ...extra }).then(r => cuenta("arte", r)),
    camara: (g: PlanGuionista, a: PlanArte, extra: Partial<EntradaRol<PlanCamara>> = {}) => correrRol<PlanCamara>({ rol: "camara", niveles: esc.camara, sistema: sistema.camara, prompt: (er, pv, le) => promptUsuarioCamara(e, g, a, er, pv, le), validar: t => validarCamara(t, { n: g.beats.length, beats: g.beats, arte: a }), reintentos, rechazos, ...extra }).then(r => cuenta("camara", r)),
  };
  const nombreDe = (r: RolVideo, st: Estado) => esc[r][(r === "guionista" ? st.g : r === "arte" ? st.a : st.c).nivel].nombre;
  const avisarRol = (rol: RolVideo, st: Estado) => o.onRol?.(rol, esc[rol][(rol === "guionista" ? st.g : rol === "arte" ? st.a : st.c).nivel]);

  // 1-3. los tres roles en orden (cada uno ve lo que entregó el anterior)
  const g = await corre.guionista({ inicio: o.inicio?.guionista }); if (!g.ok) return respaldo(`Guionista: ${g.errores.join(" ").slice(0, 200)}`);
  // biblioteca: las 3 a 5 mejores plantillas por beat (determinista; si falla, el arte elige solo)
  if (o.biblioteca) try {
    opcionesBib = g.valor!.beats.map(b => ({ beat: b.n, hits: o.biblioteca!.buscar({ texto: `${b.intencion} ${b.voz}`, ...(e.plan?.estilo ? { estilos: [e.plan.estilo] } : {}), aspecto: String(e.aspecto || "9:16"), tiene: { ...(e.imagenesLocales === false || max === 0 ? { imagenes: false } : {}), ...(g.valor!.datosDuros.length ? {} : { datos: false }) }, motor: MOTOR_PRADERA, limite: 4 }).slice(0, 4) }));
  } catch (err) { avisos.push(`No pude consultar la biblioteca de plantillas: ${(err as Error).message}`); opcionesBib = []; }
  let a = await corre.arte(g.valor!, { inicio: o.inicio?.arte });
  if (!a.ok && storyboard && a.errores.some(x => /Storyboard de acción|«accion/.test(x))) {
    avisos.push(`El Director de arte no entregó el storyboard de acción (${a.errores.join(" ").slice(0, 160)}): sigo sin animador, con las escenas de texto.`);
    storyboard = false; a = await corre.arte(g.valor!, { inicio: o.inicio?.arte, errores: a.errores.filter(x => !/Storyboard de acción|«accion/.test(x)), previo: a.texto });
  }
  if (!a.ok) return respaldo(`Director de arte: ${a.errores.join(" ").slice(0, 200)}`);
  const c = await corre.camara(g.valor!, a.valor!, { inicio: o.inicio?.camara }); if (!c.ok) return respaldo(`Director de cámara: ${c.errores.join(" ").slice(0, 200)}`);
  const st: Estado = { g, a, c };
  /** Completa el plan elegido: la simulación del arte (si la pidió) y, con animador, una animación por escena con acción, en paralelo. */
  const completar = async (p: PlanDireccion, corregir?: Map<number, string[]>): Promise<void> => {
    await conSimulacion(p);
    if (!o.animar || !storyboard || !st.a.valor) return;
    const acciones = p.guion.escenas.length === st.a.valor.escenas.length ? st.a.valor.escenas.map(x => x.accion) : [];
    const an = await animarEscenas(p, acciones, o.animar.escribir, { cat, contexto: ideaRec, concurrencia: o.animar.concurrencia ?? ANIMADOR_CONCURRENCIA, cache: cacheAnim, ...(corregir?.size ? { corregir } : {}) });
    avisos.push(...an.avisos); rechazos.push(...an.rechazos.filter(x => !rechazos.includes(x)));
  };
  for (const r of ROLES_VIDEO) avisarRol(r, st);

  /** Ensambla, valida con el mismo `validarPlan` de siempre, completa el presentador e impone el plan del día. */
  const armar = (): { ok: boolean; errores: string[]; plan?: PlanDireccion; avisos: string[] } => {
    const v = validarPlan(ensamblarPlan(st.g.valor!, st.a.valor!, st.c.valor!, e, cat), opts);
    if (!v.ok || !v.plan) return { ok: false, errores: v.errores, avisos: v.avisos };
    const plan = v.plan, av = [...v.avisos];
    if (e.presentador && !plan.guion.presentador) plan.guion.presentador = { imagen: e.presentador, posicion: "der", marco: "circulo" };
    if (e.plan) { const ap = aplicarPlanDia(plan.guion, e.plan, cat); plan.guion = ap.guion; av.push(`Plan del día impuesto por el motor: ${ap.cambios.join(", ") || "ya lo cumplía"}.`); }
    return { ok: true, errores: [], plan, avisos: av };
  };
  /**
   * Devuelve el plan a los roles responsables con FALLAS localizadas (dónde, qué, cómo corregir; responsable por `enrutar`): cada rol recibe `textoParaResponsable(sus fallas, su trabajo anterior)`.
   * `subir`: arranca un peldaño más arriba (la medición ya mostró que no daba la talla).
   */
  const devolver = async (fallas: Falla[], subir = false): Promise<void> => {
    // un rol con modelo FIJO (tripulación) no «sube»: su peldaño siguiente es la escalera barata del bot (sería bajar); reintenta con el mismo modelo y el motivo medido
    const peldano = (r: RolVideo, s: ResultadoRol<unknown>) => Math.min(esc[r].length - 1, s.nivel + (subir && !esc[r][s.nivel]?.fijo ? 1 : 0));
    const de = (rol: RolVideo) => fallas.filter(f => rolVideoDeResponsable(f.responsable) === rol);
    const gf = de("guionista"), af = de("arte"), cf = de("camara");
    if (gf.length) {
      const previo = JSON.stringify({ titulo: st.g.valor!.titulo, beats: st.g.valor!.beats, datosDuros: st.g.valor!.datosDuros, musica: st.g.valor!.musica });
      const r = await corre.guionista({ errores: [textoParaResponsable(gf, previo)], inicio: peldano("guionista", st.g) });
      if (r.ok) { st.g = r; af.push({ id: "guionista-cambio-beats", donde: { campo: "visual" }, que: "El Guionista cambió los beats", como_corregir: "Rehaz las escenas para los beats nuevos.", responsable: "arte" }); } else avisos.push(`El Guionista no pudo corregir (${r.errores.join(" ").slice(0, 160)}); quedó su versión anterior.`);
    }
    if (af.length) {
      const r = await corre.arte(st.g.valor!, { errores: [textoParaResponsable(af, st.a.texto)], inicio: peldano("arte", st.a) });
      if (r.ok) st.a = r; else avisos.push(`El Director de arte no pudo corregir (${r.errores.join(" ").slice(0, 160)}); quedó su versión anterior.`);
    }
    const sigue = validarCamara(st.c.texto, { n: st.g.valor!.beats.length, beats: st.g.valor!.beats });      // si cambiaron los beats o el arte, ¿la cámara anterior aún vale?
    if (cf.length || !sigue.ok) {
      const fs = cf.length ? cf : sigue.errores.map(er => ({ ...fallaDeErrorPlan(er), responsable: "camara" as const }));
      const r = await corre.camara(st.g.valor!, st.a.valor!, { errores: [textoParaResponsable(fs, st.c.texto)], inicio: peldano("camara", st.c) });
      if (r.ok) st.c = r; else avisos.push(`El Director de cámara no pudo corregir (${r.errores.join(" ").slice(0, 160)}); quedó su versión anterior.`);
    }
    for (const r of ROLES_VIDEO) avisarRol(r, st);
  };
  /** Fallas devueltas vs lo que el control dice al volver: `verificar` separa las resueltas de las que siguen abiertas. */
  let previas: Falla[] = [], resueltas = 0;
  const revisar = (nuevas: Falla[]): void => { const v = verificar(previas, nuevas); resueltas += v.resueltas.length; previas = nuevas; };

  // 4. ensamblar → validar → control anti-repetición (devuelve el plan al rol responsable, con el motivo)
  let mejor: { plan: PlanDireccion; avisos: string[]; rep: Repeticion; huella: Huella } | undefined, vueltas = 0;
  for (let v = 0; v <= MAX_VUELTAS; v++) {
    vueltas = v;
    const arm = armar();
    if (!arm.ok) {
      rechazos.push(`ensamblado ${v + 1}: ${arm.errores.join(" | ").slice(0, 500)}`);
      const fs = arm.errores.map(fallaDeErrorPlan); revisar(fs);
      if (v === MAX_VUELTAS) break;
      await devolver(fs); continue;
    }
    const huella = huellaDe(arm.plan!.guion, hoy.toISOString(), arm.plan!.titulo), rep = compararConHistorial(huella, o.historial ?? [], { hoy });
    if (!mejor || rep.similitud < mejor.rep.similitud) mejor = { plan: arm.plan!, avisos: arm.avisos, rep, huella };
    if (!rep.repite) { revisar([]); break; }
    rechazos.push(`repetición ${v + 1}: ${rep.motivo}`);
    const fr = fallasDeRepeticion(rep); revisar(fr);
    if (v === MAX_VUELTAS) break;
    await devolver(fr);
  }
  if (!mejor) return respaldo(`el plan ensamblado no validó: ${rechazos.at(-1) ?? "sin detalle"}`, previas);
  let abiertas: Falla[] = mejor.rep.repite ? fallasDeRepeticion(mejor.rep) : [];
  if (mejor.rep.repite) avisos.push(`No logré diferenciar el video de los anteriores tras ${vueltas} devolución(es): quedó el menos parecido (${Math.round(mejor.rep.similitud * 100)} % de similitud).`);
  else if (vueltas > 0 && rechazos.some(x => x.startsWith("repetición"))) avisos.push(`El control anti-repetición devolvió el plan ${rechazos.filter(x => x.startsWith("repetición")).length} vez/veces y quedó distinto de los últimos videos (${Math.round(mejor.rep.similitud * 100)} % de similitud).`);
  let plan = mejor.plan, rep = mejor.rep; avisos.push(...mejor.avisos);
  await completar(plan);

  // 5. medición del video dibujado: lo que falla vuelve al rol dueño de esa regla, un peldaño más arriba (una sola vez, como siempre)
  let r: DirectorResultado = { ...plan, avisos, segura: false, intentos: 0, errores: [], corregida: false, revisiones: 0, rechazos: rechazos.slice(), llamadas: 0 };
  const maxRev = e.revisiones === undefined ? 1 : Math.max(0, Math.min(1, Number(e.revisiones) || 0));
  if (o.medir && maxRev > 0) {
    const medirBien = async (gu: Guion): Promise<MetricasVideo | null> => {
      try { const m = await o.medir!(aplicarImagenes(gu, [])); return m ? conDuracionDeVoz(m, gu, e) : null; }
      catch (err) { avisos.push(`No pude medir el video para revisarlo: ${(err as Error).message}`); return null; }
    };
    const m = await medirBien(plan.guion);
    if (m) {
      r.metricas = m.resumen; r.aprobado = m.ok; r.fallas = fallasDe(m).map(x => ({ id: x.id, detalle: x.detalle }));
      if (!m.ok) {
        const medidas = fallasDe(m).map(f => fallaDeMedicion(f.id, f.detalle));
        abiertas = [...abiertas, ...medidas];
        if (medidas.length) {
          // «movimiento-real» en una escena YA animada vuelve al animador (su código se mueve poco); en una de texto, al Director de arte (que le dé una acción)
          const reanimar = new Map<number, string[]>();
          if (m.movimiento && !m.movimiento.ok) for (const n of m.movimiento.soloCamara) if (plan.guion.escenas[n - 1]?.formato === "simulacion") { const me = m.movimiento.escenas.find(x => x.escena === n); reanimar.set(n - 1, [`La hoja de contacto midió tu animación dentro del video: algo se mueve de verdad solo el ${Math.round((me?.real ?? 0) * 100)} % del tiempo (cambia menos del ${Math.round(MOVIMIENTO.umbral * 100)} % del cuadro en 0,2 s). Haz el sujeto más GRANDE y que se mueva todo el tiempo.`]); }
          await devolver(medidas, true);
          const arm = armar();
          if (arm.ok) { plan = arm.plan!; await completar(plan, reanimar); rep = compararConHistorial(huellaDe(plan.guion, hoy.toISOString(), plan.titulo), o.historial ?? [], { hoy }); avisos.push(`Corregí el plan tras la hoja de contacto devolviéndolo a: ${[...new Set(medidas.map(f => rolVideoDeResponsable(f.responsable)))].join(", ")} (falló: ${medidas.length} regla(s)).`, ...arm.avisos); r = { ...r, ...plan, revisiones: 1, corregida: false }; }
          else avisos.push(`La corrección tras la hoja de contacto no validó (${(arm.errores[0] ?? "").slice(0, 140)}); quedó el plan anterior.`);
          const m2 = r.revisiones ? await medirBien(r.guion) : null;
          if (m2) {
            r.metricas = m2.resumen; r.aprobado = m2.ok; r.fallas = fallasDe(m2).map(x => ({ id: x.id, detalle: x.detalle }));
            // al volver, el control dice cuáles de las fallas medidas quedaron resueltas; las demás (y las que surgieron) quedan abiertas
            const nuevas = fallasDe(m2).map(x => fallaDeMedicion(x.id, x.detalle)), v = verificar(medidas, nuevas);
            resueltas += v.resueltas.length; abiertas = [...abiertas.filter(a => !medidas.some(x => x.id === a.id)), ...nuevas];
            avisos.push(`Verificación tras la hoja de contacto: resueltas ${v.resueltas.map(f => f.id).join(", ") || "ninguna"} · abiertas ${v.abiertas.map(f => f.id).join(", ") || "ninguna"}.`);
          }
        }
      }
    }
  }
  // lo que sigue abierto tras agotar las vueltas queda redactado para una persona (dónde, qué falló, qué se pidió)
  if (abiertas.length) avisos.push(`Fallas abiertas: ${redactarAbiertas(abiertas)}`.slice(0, 900));
  const total = Object.values(llamadas).reduce((x, y) => x + y, 0), nivel = Object.fromEntries(ROLES_VIDEO.map(x => [x, nombreDe(x, st)])) as Record<RolVideo, string>;
  return { ...r, avisos: r.avisos, intentos: total, llamadas: total, rechazos: rechazos.slice(), nivel: ROLES_VIDEO.map(x => `${x}:${nivel[x]}`).join(" · "), escalado, roles: { nivel, indice: { guionista: st.g.nivel, arte: st.a.nivel, camara: st.c.nivel }, plantillas: [...new Set(st.a.valor!.escenas.flatMap(x => (x.plantilla ? [x.plantilla] : [])))], llamadas, similitud: rep.similitud, repitio: rep.repite, huella: huellaDe(r.guion, hoy.toISOString(), r.titulo), vueltas }, ...(abiertas.length ? { fallasAbiertas: abiertas } : {}), ...(resueltas ? { fallasResueltas: resueltas } : {}) };
}
