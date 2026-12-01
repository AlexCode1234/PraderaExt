import { juzgarMontaje, fallaDeHallazgo, type Dictamen, type Observacion, type ContextoJuez } from "./juezMontaje";
import { createHash } from "node:crypto";
import { esDirector, fallaDeRegla, redactarAbiertas, redactarFalla, verificar, MAX_CORRECCIONES_JUEZ, motivoCorreccionesAgotadas, type Confirmacion, type Falla } from "./veredicto";
import type { VisionCritico } from "./critico";
import type { Guion, Escena } from "../guion";
import { duracionLocucion, pautasLocucion } from "../guion";
import type { NivelDirector } from "../director";
import type { Biblia, Director, NotaVuelta, Secciones, CamaraEscena, ElementoTecnica, EscenaBiblia } from "./biblia";
import type { PersonajeBib } from "./biblioteca";
import { vozSegAnimatic, datoDeEscena, type MotorVideo } from "./animatic";
import { prepararAudio, prepararLocucion, lineasDeVoz, type AudioProduccion, type MemoMusica, type RespuestaVoz } from "./audio";
import type { MetricasVideo } from "../hoja";
import { produccionDeBiblia, llamadaReparto, recortarEnPalabra, sinPersonajes, type ProduccionCaja } from "./reparto";
import { respaldoDeConcepto } from "./respaldoConcepto";

/**
 * PRODUCCIÓN (fase 1: la interfaz y el cableado; el animador por escena lo construye otra rama). Por cada escena de la biblia se arma un SPEC
 * autosuficiente (`pradera.specEscena/1`: acción, sujetos con su diseño, lugar, técnica por elemento, cámara/luz, sonido, reglas y la escena del
 * animatic como bloqueo de referencia) y se lanza `animarEscena(spec, {modelo, ojo})` en paralelo con tope de concurrencia. Lo que el animador no
 * entrega cae a la escena del animatic (el montaje nunca queda con huecos) y se avisa. El montaje usa el renderer actual.
 */
export const FORMATO_SPEC_ESCENA = "pradera.specEscena/1";
export const CONCURRENCIA_ESCENAS = 3;
/** Ancho (px) del montaje de la producción en la extensión: el video final Y los clips de escenas «remotion» se renderizan a este ancho (alto por el aspecto). */
export const ANCHO_MONTAJE = 1080;
/** Reglas que el animador debe cumplir (las mide su ojo): «movimiento-real» = algo se mueve de verdad en cuadro, no solo la cámara. */
export const REGLAS_ESCENA = ["movimiento-real", "sujeto-visible", "silueta-ancla", "texto-legible"] as const;

export interface SujetoSpec { id: string; nombre: string; tipo: "personaje" | "objeto"; rol: string; diseno: string; ancla: string[]; color: string; biblioteca?: string; rig?: PersonajeBib["rig"]; /** Diseño del rig 2D del kit que trae la pieza de biblioteca: manda sobre los monito-a..d por orden. */ kit?: PersonajeBib["kit"]; voz?: string }
export interface SpecEscena {
  formato: typeof FORMATO_SPEC_ESCENA; episodio: string; escena: number; de: number; beat: EscenaBiblia["beat"]; duracion: number; aspecto: string;
  accion: string; interaccion: string; voz: { quien: string; nombre: string; texto: string; casting?: string };
  sujetos: SujetoSpec[]; lugar: { texto: string; fondo: string }; mundo: { nombre: string; descripcion: string };
  estilo: Secciones["arte"]["estilo"]; visual?: Secciones["arte"]["visual"]; paleta: string[]; tecnicas: ElementoTecnica[];
  camara: CamaraEscena; sonido: { genero: string; energia: string; sfx: Array<{ accion: string; sonido: string }> };
  reglas: string[];
  /** Contexto narrativo mínimo para la continuidad (qué pasa antes y después). */
  contexto: { logline: string; anterior?: string; siguiente?: string; continuidad?: string };
  /** La escena del animatic (formato «historia»): bloqueo, tiempos y cámara de referencia; también el respaldo si el animador falla. */
  animatic: Escena;
  /** Dirección de producción de la corrida (reparto por id, paleta, escenario, franja del subtítulo, cortes): la MISMA en todas las escenas (reparto.ts). */
  produccion?: ProduccionCaja;
}
/**
 * CONTRATO CON EL ANIMADOR (rama animador-escena, aa9b9e0, src/runner/simulacion.ts:493 `animarEscena(spec, {modelo, validador, ojo})`).
 * Estos tipos son el espejo ESTRUCTURAL de `SpecEscenaAnimada`, `OjoAnimador` y `ResultadoEscenaAnimada` de esa rama (los campos que usa la cadena):
 * al unir ramas, `registrarAnimador((spec, o) => animarEscena(spec, { ...o, validador }))` calza sin adaptar nada. El `validador` (la caja con
 * navegador) lo pone quien registra, no la cadena.
 */
export interface CajaZonaAnimador { x: number; y: number; w: number; h: number }
export interface SpecEscenaAnimada {
  previo?: string; corregir?: string[];
  escena?: number; sujetos: string | string[]; accion: string; momento_clave?: string; interaccion?: string; estilo?: "2d" | "3d";
  paleta?: Record<string, string>; camara?: string; luz?: string; cajaTexto?: CajaZonaAnimador;
  dur?: number; aspecto?: string; red?: string; contexto?: string; semilla?: number; trazo?: number;
  /** 2026-11-22: zona útil real + regla «composicion» + cortes de plano internos; técnica por elemento en instrucciones; bloqueo = código del animatic; gancho = escena 1. */
  zonaUtil?: boolean; tecnica?: string; bloqueo?: string; gancho?: boolean;
  /** Técnica por elemento del Director de arte: el animador la recibe en su pedido y el motor le carga las skills animacion-* de esa técnica. */
  tecnicas?: Array<{ tecnica: string; elemento: string }>;
  visual?: Secciones["arte"]["visual"];
  /** Producción de la corrida e ids del reparto que actúan (el host fija la continuidad y valida el código: reparto.ts). */
  produccion?: ProduccionCaja; sujetosIds?: string[];
}
/** Ojo del animador: `ver(sistema, prompt, rutaImagen)` = el mismo modelo mira la hoja de SU escena; sin `ver`, recibe la descripción medida. */
export interface OjoAnimador { ver?: (sistema: string, prompt: string, rutaImagen: string) => Promise<string>; vueltas?: number; carpeta?: string; cuadros?: number }
/** Lo que devuelve el animador: el código de la escena (formato «simulacion» del motor) ya validado en la caja, y lo que vio su ojo. */
/** Regla «composicion» medida por el animador sobre su código (espejo de `ComposicionEscena` de simulacion.ts). */
export interface ComposicionAnimada { ok: boolean; detalle: string; fallas: string[]; medida: { tercios: number[]; cortados: Array<{ borde: string; cuadros: number }>; cortes: number[]; movimiento: number; movimientoInicio: number } }
export interface ResultadoAnimarEscena { ok: boolean; codigo?: string; errores: string[]; llamadas: number; nivel?: string; rechazos?: string[]; /** r8: lo que la caja midió y no rechaza (dibujo bajo la franja, que el host recorta). */ avisos?: string[]; /** r9: entregado como MEJOR intento (ejecuta, no pasó todo el estilo): lo pendiente va al informe y al juez. */ estiloPendiente?: string[]; ojo?: { modo: "imagen" | "medida"; vueltas: number; corrigio: boolean; notas: string[]; hojas: string[] }; composicion?: ComposicionAnimada }
/** `barato`: animatic (1 intento, sin ojo, sin validación estricta de movimiento). */
export type AnimarEscena = (spec: SpecEscenaAnimada, o: { modelo: NivelDirector[]; ojo?: OjoAnimador | false; aviso?: (s: string) => void; barato?: boolean }) => Promise<ResultadoAnimarEscena>;
/** Alias histórico del ojo en esta rama. */
export type OjoEscena = OjoAnimador;

/** Monitos del kit PK (rig «pradera.rig2d»): un personaje del reparto sin rig propio toma uno por orden, recoloreado con su color. */
export const MONITOS_PK = ["monito-a", "monito-b", "monito-c", "monito-d"] as const;
/** Personajes 3D: KayKit VESTIDOS primero; Quaternius (cuerpo base en ropa interior) solo con tinte de ropa y si no alcanzan. */
export const MODELOS_3D = ["kaykit/caballero", "kaykit/maga", "kaykit/picara", "quaternius/hombre", "quaternius/mujer"] as const;
export interface ImagenesEscena { [elemento: string]: string }
const escRe = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * TÉCNICA POR ELEMENTO → instrucciones del animador (2026-11-22: la primera producción salió con 6 «simulación» genéricas aunque el Director de arte
 * eligió técnica por elemento). `estilo` = 3d si algún elemento es «3d» (la caja dibuja 2D o 3D, no ambos); en 3D lo que pidió «kit» va con mallas simples.
 *  codigo → canvas propio · kit → monitos PK.personaje (rig2d) y PK.prop / PK.papel · 3d → PK.q3d con KayKit vestido · collage → PK.collage (2D) · imagen-local/clip-local → la imagen
 *  (FLUX) o el cuadro del clip (Wan) a sangre con PK.dibujarImagen y papel recortado encima; sin imagen generada, papel recortado a sangre.
 */
/** «con el dato de la escena» del respaldo (el títere del animatic lleva un cartel con la cifra, la sigla o las primeras palabras de la locución). */
export function respaldoConDato(b: { escenas: { escenas: Array<{ voz: { texto: string } }> } }, i: number): string {
  const v = b.escenas.escenas[i]?.voz.texto; if (!v) return "";
  const t = datoDeEscena(v).titulo;
  return t ? ` (concepto con el dato «${t}»)` : " (concepto sin cifra: la línea no trae cifra con unidad)";
}
export function tecnicaDeEscena(s: Pick<SpecEscena, "tecnicas" | "sujetos" | "estilo"> & { produccion?: ProduccionCaja }, o: { imagenes?: ImagenesEscena } = {}): { estilo: "2d" | "3d"; texto: string; remotion: boolean } {
  // «collage» es 2D (recortes de papel y fotos): con collage en la escena, el estilo 3d del video no la vuelve 3D (validarArte no deja mezclarlo con «3d»).
  const remotion = escenaRemotion(s), tres = !remotion && (s.tecnicas.some(t => t.tecnica === "3d") || (s.estilo === "3d" && !s.tecnicas.some(t => t.tecnica === "collage")));
  const personajes = s.sujetos.filter(x => x.tipo === "personaje");
  const monito = (id: string) => { const i = personajes.findIndex(x => x.id === id); return MONITOS_PK[(i < 0 ? 0 : i) % MONITOS_PK.length]; };
  /** Llamada PK.personaje de un personaje del kit: con `kit` en la biblioteca, SU diseño (y retoques); sin él, un monito por orden recoloreado con su color. */
  const llamadaPersonaje = (x: SujetoSpec) => s.produccion?.reparto[x.id] ? llamadaReparto(x.id, s.produccion.reparto[x.id]) : x.kit
    ? `PK.personaje("${x.kit.diseno}"${x.kit.proporciones || x.kit.paleta ? `, ${JSON.stringify({ ...(x.kit.proporciones ? { proporciones: x.kit.proporciones } : {}), ...(x.kit.paleta ? { paleta: x.kit.paleta } : {}) })}` : ""})`
    : `PK.personaje("${monito(x.id)}", { paleta: { cuerpo: "${x.color}" } })`;
  const modelo3d = (id: string) => { const x = s.sujetos.find(y => y.id === id), i = personajes.findIndex(y => y.id === id); return x?.rig?.tipo === "3d" && x.rig.modelo ? x.rig.modelo : MODELOS_3D[(i < 0 ? 0 : i) % 3]; };
  const sujetoDe = (el: string) => s.sujetos.find(x => new RegExp(`(^|[^\\p{L}])(${[x.id, x.nombre].map(escRe).join("|")})(?![\\p{L}])`, "iu").test(el));
  const L = s.tecnicas.map(t => {
    const x = sujetoDe(t.elemento), q = `«${t.elemento}»`;
    switch (t.tecnica) {
      case "kit":
        if (tres) return `${q} (kit) — en esta escena 3D: mallas simples de THREE con su color${x ? ` ${x.color}` : ""}.`;
        return x?.tipo === "personaje"
          ? (s.produccion?.reparto[x.id] && !tres ? `${q} (kit) — personaje del REPARTO (diseño y color fijos en todo el video): ${llamadaPersonaje(x)}; grande (tam ≥ 420 px).`
            : `${q} (kit) — ${x.kit ? `personaje de la serie con SU diseño del rig 2D (no lo cambies por otro monito ni lo recolorees)` : "monito del kit"}: ${llamadaPersonaje(x)}.en(x, y).tam(px).mira(1|-1).accion("caminar|correr|apuntar|celebrar|hablar|sorpresa|empujar|tomar|saludar|pensar|triste", t).expresion(e).dibujar(); grande (tam ≥ 420 px).`)
          : x && s.produccion?.reparto[x.id] ? `${q} (kit) — pieza del REPARTO (diseño y color fijos en todo el video, sin cara): ${llamadaReparto(x.id, s.produccion.reparto[x.id])}; grande y actuando al ritmo de la frase (gira, se abre, se llena, viaja).`
          : `${q} (kit) — objeto del kit: PK.prop.{pelota, caja, regalo, globo, cartel} o un recorte PK.papel.recorte(...)${x ? ` en ${x.color}` : ""}; con PK.fisica / PK.aplastar para el peso del gesto.`;
      case "3d":
        return x?.tipo === "personaje"
          ? `${q} (3d) — PK.q3d.personaje(THREE, escena, "${modelo3d(x.id)}", { clip, t }) (KayKit vestido; Quaternius solo con tinte de ropa), PK.q3d.luces (proyecta sombras), PK.q3d.suelo, PK.q3d.acabado (contorno, resplandor) y cámara con PK.q3d.camara / seguir.`
          : `${q} (3d) — PK.q3d.malla(THREE, escena, geometría simple, color${x ? ` ${x.color}` : ""}) (toon con sombra proyectada) con PK.q3d.luces, PK.q3d.suelo y PK.q3d.acabado.`;
      case "imagen-local": case "clip-local": {
        const img = o.imagenes?.[t.elemento];
        if (tres) return `${q} (${t.tecnica}) — en una escena 3D no va imagen plana: hazlo con mallas y luz.`;
        return img
          ? `${q} (${t.tecnica}) — imagen generada para esta escena: PK.dibujarImagen("${img}", ...) a sangre con paneo o empuje (ruta LITERAL), velo suave y ENCIMA piezas de papel recortado (PK.papel.recorte) que actúan.`
          : `${q} (${t.tecnica}) — no hay ${t.tecnica === "clip-local" ? "clip" : "imagen"} generada en esta corrida: hazlo en papel recortado a sangre (PK.papel.fondo + recortes con patrón) con la misma intención, y piezas de papel que actúan encima.`;
      }
      case "collage":
        return `${q} (collage) — PK.collage (skill animacion-collage): recorte estático${x ? ` en ${x.color}` : ""} con borde de sticker y sombra, papel rasgado, cinta o letras recortadas; se mueve en stop-motion a 12 fps (PK.collage.tq / jitter, entradas que caen o se pegan con cinta, paralaje por capa).`;
      case "remotion":
        return `${q} (remotion) — la escena ENTERA va al estudio Remotion (tipografía cinética, UI o datos con las plantillas titular, lista, grafico, ui-mock, contador). Si llegó al animador de canvas es porque Remotion no la entregó: hazla con texto grande y legible y sub-movimiento continuo (nada quieto).`;
      default: return `${q} (codigo) — dibújalo con canvas (formas propias, el trazo del video).`;
    }
  });
  return { estilo: tres ? "3d" : "2d", texto: L.length ? L.map(l => `- ${l}`).join("\n") : "", remotion };
}
/** La escena la dibuja Remotion entera si el Director de arte eligió «remotion» para alguno de sus elementos. */
export const escenaRemotion = (s: Pick<SpecEscena, "tecnicas">): boolean => s.tecnicas.some(t => t.tecnica === "remotion");

/** El rótulo secundario se dibuja en el mismo lienzo que el sujeto que actúa. */
export function priorizarAccionHomura<T extends Pick<SpecEscena, "tecnicas">>(escena: T): T {
  const principal = escena.tecnicas[0]?.tecnica;
  if (principal === undefined || principal === "remotion" || !escenaRemotion(escena)) return escena;
  return {
    ...escena,
    tecnicas: escena.tecnicas.map(t => t.tecnica === "remotion" ? { ...t, tecnica: "codigo" } : t),
  };
}

/**
 * REMOTION (2026-11-22): el animador escribe UN componente TSX por escena (desde las plantillas del estudio), Pradera lo valida (lista blanca de
 * imports, sin fs/red/procesos), lo renderiza a MP4 con el tamaño y los fps del episodio (cola única, con tope de tiempo) y lo devuelve como clip:
 * `poster` = su primer cuadro (la «imagen» de la escena) y `frames` = sus cuadros JPEG en orden (los dibuja el render, como los clips de Wan).
 */
export interface ClipEscena { archivo: string; poster: string; fps: number; frames: string[]; tsx?: string }
export type AnimarRemotion = (spec: SpecEscena, o: { modelo: NivelDirector[]; aviso?: (s: string) => void; corte?: number; tsxPrevio?: string }) => Promise<{ ok: boolean; clip?: ClipEscena; errores: string[]; llamadas: number }>;
/** El clip Remotion como escena del guion (formato «clip»: a pantalla completa, sin texto encima), con la duración y la voz planificadas. */
export function escenaDeClip(s: SpecEscena, c: ClipEscena): Escena {
  return { formato: "clip", planos: false, dur: s.duracion, voz: s.voz.texto, datos: { imagen: c.poster }, transicion: { tipo: "corte" } } as unknown as Escena;
}

/** Traduce el spec completo de la biblia al spec del animador (sujetos con su diseño, acción, interacción, 2d/3d, paleta, cámara y luz en palabras). */
export function specAnimador(s: SpecEscena, o: { imagenes?: ImagenesEscena } = {}): SpecEscenaAnimada {
  const [fondo, texto, acento, acento2] = s.paleta, tec = tecnicaDeEscena(s, o), tres = tec.estilo === "3d";
  const an = s.animatic as unknown as { formato?: string; datos?: { codigo?: unknown } } | undefined, bloqueo = an?.formato === "simulacion" && typeof an.datos?.codigo === "string" ? an.datos.codigo : "";
  return {
    zonaUtil: true, ...(tec.texto ? { tecnica: tec.texto } : {}), ...(bloqueo ? { bloqueo } : {}), ...(s.escena === 1 || s.beat === "gancho" ? { gancho: true } : {}),
    escena: s.escena, sujetos: s.sujetos.map(x => `${x.nombre} (${x.tipo}: ${x.diseno}${x.ancla.length ? `; rasgos fijos: ${x.ancla.join(", ")}` : ""}; color ${x.color}${x.kit ? `; rig 2D del kit «${x.kit.diseno}»` : ""})`),
    accion: s.accion, momento_clave: s.accion, ...(s.interaccion ? { interaccion: s.interaccion } : {}), estilo: tres ? "3d" : "2d",
    paleta: { ...(fondo ? { fondo } : {}), ...(texto ? { texto } : {}), ...(acento ? { acento } : {}), ...(acento2 ? { acento2 } : {}) },
    camara: `${s.camara.plano}, lente ${s.camara.lente}, ${s.camara.movimiento} (${s.camara.motivo})`,
    luz: `${s.camara.luz.clave}, luz ${s.camara.luz.direccion}, sombras ${s.camara.luz.sombras}, color ${s.camara.luz.color}`,
    ...(s.visual ? { visual: s.visual } : {}), ...(s.produccion && !tres ? { produccion: s.produccion, sujetosIds: s.sujetos.map(x => x.id) } : {}), dur: s.duracion, aspecto: s.aspecto, ...(s.tecnicas.length ? { tecnicas: s.tecnicas.map(t => ({ tecnica: t.tecnica, elemento: t.elemento })) } : {}), contexto: [s.contexto.logline, s.contexto.anterior ? `antes: ${s.contexto.anterior}` : "", s.contexto.siguiente ? `después: ${s.contexto.siguiente}` : "", `lugar: ${s.lugar.texto}`, s.contexto.continuidad].filter(Boolean).join(" · "),
  };
}
/** El código del animador como escena del guion (formato «simulacion»), con la duración y la voz planificadas. */
export function escenaDeAnimacion(s: SpecEscena, r: ResultadoAnimarEscena): Escena {
  const idea = s.accion.split(/\s+/).length >= 5 ? s.accion : `${s.accion} en ${s.lugar.texto}`, c = r.composicion;
  // `medida`: lo que midió la caja sobre ESTE código (función pura de t: el video final dibuja lo mismo). La hoja cuenta sus cortes de plano como golpes.
  const medida = c ? { fuente: "caja", cortes: c.medida.cortes, tercios: c.medida.tercios, cortados: c.medida.cortados.map(x => x.borde), movimientoInicio: c.medida.movimientoInicio, ok: c.ok, detalle: c.detalle } : undefined;
  return { formato: "simulacion", planos: false, dur: s.duracion, voz: s.voz.texto, datos: { idea, codigo: r.codigo, estilo: tecnicaDeEscena(s).estilo, ...(medida ? { medida } : {}) }, transicion: { tipo: "corte" } } as unknown as Escena;
}

let animadorRegistrado: AnimarEscena | undefined;
/** Punto de enchufe: la rama del animador llama esto al cargarse; la tarjeta «produccion» lo usa si existe. */
export function registrarAnimador(f: AnimarEscena | undefined): void { animadorRegistrado = f; }
export const animadorActual = (): AnimarEscena | undefined => animadorRegistrado;

/** Spec de cada escena de la biblia (determinista). */
export function specsDeEscenas(b: Biblia & Secciones, animatic: Guion, o: { biblioteca?: Map<string, PersonajeBib> } = {}): SpecEscena[] {
  const es = b.escenas.escenas, nombre = (id: string) => (id === "narrador" ? "Narrador" : b.historia.reparto.find(m => m.id === id)?.nombre ?? id);
  const enlaceEntrePlanos = (i: number) => {
    const salida = es[i]?.enlaceSalida;
    if (b.serie !== "homura-noticias" || !salida || !es[i].sujetos.includes(salida.sujeto) || !es[i + 1]?.sujetos.includes(salida.sujeto)) return "";
    return `${nombre(salida.sujeto)} — ${salida.estado}`;
  };
  const produccion = produccionDeBiblia(b, { biblioteca: o.biblioteca });       // UNA dirección para todas las escenas (continuidad)
  return es.map((e, i) => {
    const entrada = enlaceEntrePlanos(i - 1), salida = enlaceEntrePlanos(i);
    const continuidad = [entrada && `Primer cuadro, retoma el gesto aquí: ${entrada}`, salida && `Último cuadro, entrega el gesto aquí: ${salida}`].filter(Boolean);
    const cam = b.camara.escenas.find(c => c.escena === e.n)!, voz = b.sonido.voces.find(v => v.quien === e.voz.quien);
    return {
      formato: FORMATO_SPEC_ESCENA, episodio: b.id, escena: e.n, de: es.length, beat: e.beat, duracion: e.duracion, aspecto: b.aspecto ?? "9:16",
      accion: e.accion, interaccion: e.interaccion, voz: { quien: e.voz.quien, nombre: nombre(e.voz.quien), texto: e.voz.texto, ...(voz ? { casting: voz.casting } : {}) },
      sujetos: e.sujetos.map(id => {
        const m = b.historia.reparto.find(x => x.id === id)!, pa = b.arte.personajes.find(p => p.id === id), bib = pa?.biblioteca ? o.biblioteca?.get(pa.biblioteca) : undefined, vz = b.sonido.voces.find(v => v.quien === id);
        // sin personajes en la producción editorial: todo sujeto se dibuja como OBJETO (reparto.ts sinPersonajes) — sin cara, piernas ni brazos
        return { id, nombre: m.nombre, tipo: sinPersonajes(b) ? "objeto" as typeof m.tipo : m.tipo, rol: m.rol, diseno: pa?.diseno || bib?.diseno || m.descripcion, ancla: pa?.ancla?.length ? pa.ancla : bib?.ancla ?? [], color: pa?.color || bib?.color || "#888888", ...(pa?.biblioteca ? { biblioteca: pa.biblioteca } : {}), ...(bib?.rig ? { rig: bib.rig } : {}), ...(bib?.kit ? { kit: bib.kit } : {}), ...(vz ? { voz: vz.casting } : {}) };
      }),
      lugar: { texto: e.lugar, fondo: b.arte.lugares.find(l => l.lugar === e.lugar)?.fondo ?? "interior" }, mundo: { nombre: b.arte.mundo.nombre, descripcion: b.arte.mundo.descripcion },
      estilo: b.arte.estilo, ...(b.arte.visual ? { visual: b.arte.visual } : {}), paleta: b.arte.paleta, tecnicas: b.arte.tecnicas.find(t => t.escena === e.n)?.elementos ?? [],
      camara: cam, sonido: { genero: b.sonido.musica.genero, energia: b.sonido.musica.curva.find(c => c.escena === e.n)?.energia ?? "media", sfx: b.sonido.sfx.filter(x => x.escena === e.n).map(x => ({ accion: x.accion, sonido: x.sonido })) },
      reglas: [...REGLAS_ESCENA], contexto: { logline: b.historia.logline, ...(continuidad.length ? { continuidad: continuidad.join("\n") } : {}), ...(es[i - 1] ? { anterior: es[i - 1].accion } : {}), ...(es[i + 1] ? { siguiente: es[i + 1].accion } : {}) },
      animatic: animatic.escenas[i], produccion,
    };
  });
}

/** Segundos de la tarjeta de cierre de marca (1,5-2 s: el formato «cta» pide 2 como mínimo). */
export const CIERRE_MARCA_SEG = 2;
/**
 * Montaje final (2026-11-28): la dirección de producción viaja con el guion (la caja de cada escena la recibe), la marca va como capa discreta todo el
 * video y una tarjeta de cierre la remata; el título se corta en límite de palabra.
 */
export function montajeFinal(b: Biblia & Secciones, guion: Guion, o: { marca?: { logo?: string; nombre?: string }; biblioteca?: Map<string, PersonajeBib> } = {}): Guion {
  const produccion = produccionDeBiblia(b, { biblioteca: o.biblioteca }), logo = o.marca?.logo?.trim();
  const sinCierre = guion.escenas.filter(e => !(e as { cierre?: boolean }).cierre);
  const cierre = logo ? [{ formato: "cta", dur: CIERRE_MARCA_SEG, planos: false, datos: { accion: "Síguenos", ...(o.marca?.nombre ? { texto: recortarEnPalabra(o.marca.nombre, 60) } : {}) }, transicion: { tipo: "corte" }, cierre: true } as unknown as Escena] : [];
  // el montaje final nunca lleva globos (el texto dinámico es UNO: el subtítulo)
  const hist = (guion as { historia?: Record<string, unknown> }).historia;
  return { ...guion, ...(hist ? { historia: { ...hist, globos: "no" } } : {}), titulo: recortarEnPalabra(b.historia.logline, 80), escenas: [...sinCierre, ...cierre], produccion, ...(logo ? { marca: { ...(guion.marca ?? {}), logo } } : {}) } as Guion;
}

/** Corre `f` sobre la lista con a lo más `n` a la vez, conservando el orden. Un error de un elemento no frena a los demás. */
export async function enParalelo<T, R>(xs: T[], n: number, f: (x: T, i: number) => Promise<R>): Promise<Array<{ ok: true; valor: R } | { ok: false; error: string }>> {
  const out: Array<{ ok: true; valor: R } | { ok: false; error: string }> = new Array(xs.length);
  let sig = 0;
  const trabajador = async () => { for (let i = sig++; i < xs.length; i = sig++) { try { out[i] = { ok: true, valor: await f(xs[i], i) }; } catch (e) { out[i] = { ok: false, error: (e as Error).message }; } } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, xs.length)) }, trabajador));
  return out;
}

/** Tope de escenas a las que se les da la vuelta extra por «composicion» medida que no pasa tras el ojo (acota el costo: una llamada de animador por escena). */
export const MAX_ESCENAS_COMPOSICION = 4;
/** Corrige la sección del director responsable con fallas del juez (en el episodio: `revisarDesde` sobre la misma biblia, con presupuesto). `cambio` = la biblia (`biblia`, la misma que se pasó a producir) quedó corregida. */
/**
 * Montaje anterior de la MISMA pieza (al retomar una corrida para corregirla): por escena, lo que se montó y la firma del spec con que se animó.
 * Una escena cuyo spec no cambió se reutiliza tal cual (no se vuelve a pedir al animador ni a Remotion); solo se rehace lo que el juez señaló.
 */
export interface MontajePrevio { escenas: Escena[]; firmas: string[]; clips?: Array<ClipEscena | null>; recursos?: Record<string, { fps: number; frames: string[] }> }
/** Firma de lo que decide el dibujo de una escena (lo mismo que mira `rearmar`: duración, voz y acción). */
export const firmaEscena = (s: Pick<SpecEscena, "duracion" | "voz" | "accion">): string => createHash("sha256").update(JSON.stringify([s.duracion, s.voz.texto, s.accion])).digest("hex").slice(0, 16);
/**
 * Contador de vueltas de la pieza (src/runner/cicloJuez.ts): `usadas` = vueltas ya gastadas antes de esta corrida (automáticas + manuales), `max` = el tope
 * único (MAX_CORRECCIONES_JUEZ). `alCorregir` persiste cada vuelta ANTES de corregir; si devuelve false no se corrige. `primeraPagada` = la primera corrección de
 * esta corrida ya la descontó el clic de la persona («Devolver al juez» / «Enviar ajustes del juez»).
 */
export interface CorreccionesPieza { usadas?: number; max?: number; primeraPagada?: boolean; alCorregir?: () => Promise<boolean> | boolean }
export type CorregirSeccion = (director: Director, fallas: Falla[]) => Promise<{ cambio: boolean; biblia?: Biblia & Secciones; avisos: string[] }>;
export interface ResultadoProduccion { dictamenes?: Dictamen[]; correccionesVerificadas?: number; ajustesPendientes?: string; /** Vueltas de la pieza al terminar (las previas + las de esta corrida) y si se agotaron con observaciones. */ correcciones?: { usadas: number; max: number; agotadas: boolean }; /** Lo montado en el último corte, para retomar la corrida sin rehacer lo que no cambió. */ montajePrevio?: MontajePrevio; /** Fallas localizadas que NO se resolvieron (con su responsable): están también en `biblia.notas` y en `ajustesPendientes`, redactadas para una persona. */ fallasAbiertas?: Falla[]; /** Cuántas fallas confirmó resueltas el juez del montaje. */ fallasResueltas?: number; escenas: Array<{ escena: number; ok: boolean; respaldo: boolean; avisos: string[]; llamadas: number; ojo?: ResultadoAnimarEscena["ojo"]; tecnica?: "remotion" }>; guion: Guion; /** Clips Remotion por imagen de escena (poster → cuadros): van al render y a la hoja. */ clips?: Record<string, { fps: number; frames: string[] }>; archivo?: string; hoja?: string | null; metricas?: MetricasVideo; conVoz: boolean; /** Audio del montaje: voz de cada línea (id de voz de su personaje), música compuesta, efectos y plan de sonido, créditos para el texto de publicación. */ audio: { voces: Array<{ escena: number; quien: string; voz: string }>; musica?: string; efectos: number; plan: number; creditos: string[]; /** Lo que costó (y lo que se ahorró) el audio en toda la producción: líneas de voz sintetizadas vs reutilizadas de la caché, y música compuesta vs reutilizada. */ cache?: { voz: { sintetizadas: number; reutilizadas: number }; musica: { compuestas: number; reutilizadas: number } } }; avisos: string[]; llamadas: number }
/** Voz del montaje: un audio por línea (en orden) y su duración; undefined = sin voz (mudo con subtítulos). */
export type VozMontaje = (lineas: string[]) => Promise<{ archivos: string[]; duraciones: number[] } | undefined>;
/** Lanza el animador en paralelo (spec del animador por escena) y monta el video final con el renderer (las escenas que fallan usan el bloqueo del animatic). */
/** Imagen (FLUX) o clip (Wan) local de un elemento con técnica imagen-local/clip-local: devuelve la ruta (en la carpeta personal) o undefined si no hay GPU. */
export type ImagenLocal = (pedido: { escena: number; elemento: string; tecnica: "imagen-local" | "clip-local"; prompt: string }) => Promise<string | undefined>;
/** Genera las imágenes locales que pidió el arte para una escena (de a una; un fallo deja ese elemento en papel recortado). */
async function imagenesDeEscena(s: SpecEscena, f: ImagenLocal | undefined, avisos: string[]): Promise<ImagenesEscena> {
  const out: ImagenesEscena = {};
  for (const t of s.tecnicas) {
    if (t.tecnica !== "imagen-local" && t.tecnica !== "clip-local") continue;
    if (!f) { avisos.push(`Escena ${s.escena}: «${t.elemento}» pide ${t.tecnica} y no hay generación local configurada: va en papel recortado.`); continue; }
    const prompt = `${t.elemento}. ${s.lugar.texto}; ${s.mundo.descripcion}. Estilo ${s.estilo}, paleta ${s.paleta.join(" ")}. ${s.camara.plano}, luz ${s.camara.luz.clave}. Sin texto ni logos.`;
    try { const r = await f({ escena: s.escena, elemento: t.elemento, tecnica: t.tecnica, prompt }); if (r) out[t.elemento] = r; else avisos.push(`Escena ${s.escena}: no se generó «${t.elemento}» (${t.tecnica}): va en papel recortado.`); }
    catch (e) { avisos.push(`Escena ${s.escena}: falló ${t.tecnica} de «${t.elemento}» (${(e as Error).message.slice(0, 120)}): va en papel recortado.`); }
  }
  return out;
}
/** El editor recibe también el movimiento medido que impide pasar a publicación. */
export function edicionesDeMovimiento(movimiento: MetricasVideo["movimiento"] | undefined) {
  if (!movimiento || movimiento.ok) return [];
  return movimiento.escenas.filter(e => movimiento.soloCamara.includes(e.escena)).map(e => ({
    escena: e.escena,
    edicion: `El sujeto tiene movimiento real en ${Math.round(e.real * 100)} % de los instantes. Anima la acción que narra la voz durante el plano, con cambios de posición o estado visibles. Vuelve a medir el resultado.`,
  }));
}

/** lo que el juez visual necesita de la biblia para su lista de chequeo (reparto con su diseño, sujetos y voz por escena, paleta) y el medidor aparte. */
export function contextoDelJuez(b: Biblia & Secciones, reglas?: ReadonlyArray<{ id: string; ok: boolean; detalle: string }>): ContextoJuez {
  const arte = new Map((b.arte?.personajes ?? []).map(p => [p.id, p]));
  return {
    reparto: (b.historia?.reparto ?? []).map(m => ({ id: m.id, nombre: m.nombre, descripcion: m.descripcion, ...(arte.get(m.id)?.diseno ? { diseno: [arte.get(m.id)!.diseno, ...(arte.get(m.id)!.ancla ?? [])].join(", ") } : {}), ...(arte.get(m.id)?.color ? { color: arte.get(m.id)!.color } : {}) })),
    escenas: (b.escenas?.escenas ?? []).map(e => ({ sujetos: e.sujetos, voz: e.voz?.texto })),
    ...(b.arte?.paleta?.length ? { paleta: b.arte.paleta } : {}),
    ...(b.duracionObjetivo ? { duracionObjetivo: b.duracionObjetivo } : {}),
    ...(reglas?.length ? { medidor: reglas.map(r => ({ id: r.id, ok: r.ok, detalle: r.detalle })) } : {}),
  };
}
export async function producir(b: Biblia & Secciones, animatic: Guion, o: { /** Responsable de lo que no es del animador (voz, guion, subtítulo…): sin él, esas fallas van también al animador como antes. */ corregirSeccion?: CorregirSeccion; juez?: VisionCritico; juzgar?: typeof juzgarMontaje; puedeJuzgar?: () => boolean; /** Lo que la persona pidió evaluar o vio (Publicaciones → «Devolver al juez»). */ observacionesPersona?: readonly string[]; /** Fallas del juez que la persona reenvió al ciclo: arrancan como las «fallas previas» del primer corte (el juez las verifica y se enrutan al responsable). */ fallasPendientes?: readonly Falla[]; /** Retomar: las `fallasPendientes` ya son el dictamen del corte anterior; no se vuelve a juzgar el mismo montaje antes de corregir. */ saltarPrimerJuicio?: boolean; /** Montaje anterior de esta pieza (retomar): las escenas cuyo spec no cambió se reutilizan. */ previo?: MontajePrevio; correcciones?: CorreccionesPieza; /** Audio real del montaje (voces por personaje, música según la partitura, efectos por acción); ver audio.ts. */ audio?: AudioProduccion; animar: AnimarEscena; modelo: NivelDirector[]; ojo?: OjoAnimador | false; motor?: MotorVideo; out?: string; concurrencia?: number; biblioteca?: Map<string, PersonajeBib>; aviso?: (s: string) => void; voz?: VozMontaje; /** Marca del bot (sello PNG): capa discreta en todo el video y tarjeta de cierre. */ marca?: { logo?: string; nombre?: string }; imagenLocal?: ImagenLocal; /** Estudio Remotion: las escenas con técnica «remotion» van aquí; sin él (o si falla) van al animador de canvas. */ remotion?: AnimarRemotion }): Promise<ResultadoProduccion> {
  const editorial = b.serie === "homura-noticias";
  const memoMusica: MemoMusica = { compuestas: 0, reutilizadas: 0 };
  const opcionesVoz = { audio: o.audio, voces: o.voz, biblioteca: o.biblioteca, memoMusica };
  // costo del audio de pago: líneas de voz sintetizadas vs reutilizadas (caché por línea de voice.ts) y música compuesta vs reutilizada; un log por pasada («voz: 1 línea nueva, 8 reutilizadas»)
  const cacheVoz = { sintetizadas: 0, reutilizadas: 0 };
  const contarVoz = (v: RespuestaVoz | undefined, cuando: string) => {
    if (typeof v?.sintetizadas !== "number" || typeof v.reutilizadas !== "number") return;
    cacheVoz.sintetizadas += v.sintetizadas; cacheVoz.reutilizadas += v.reutilizadas;
    const n = v.sintetizadas, m = v.reutilizadas;
    o.aviso?.(`  voz: ${n} línea${n === 1 ? "" : "s"} nueva${n === 1 ? "" : "s"}, ${m} reutilizada${m === 1 ? "" : "s"} (${cuando})`);
  };
  let locucion = editorial ? await prepararLocucion(b, opcionesVoz) : undefined;
  contarVoz(locucion?.voz, "montaje inicial");
  const armarSpecs = (bb: Biblia & Secciones, dv: number[] | undefined): SpecEscena[] => {
    const plan = specsDeEscenas(bb, animatic, { biblioteca: o.biblioteca });
    return editorial ? plan.map((escena, i) => priorizarAccionHomura({
      ...escena,
      ...(dv ? {
        duracion: duracionLocucion(dv[i], i === plan.length - 1, animatic.fps ?? 30),
        contexto: {
          ...escena.contexto,
          logline: `${escena.contexto.logline} · Locución real de ${dv[i]} s. Haz avanzar la misma acción con cada idea, cambia foco o encuadre cuando reveles un dato y deja que un objeto lleve la mirada de un plano al siguiente. Guía aproximada de frases: ${pautasLocucion(escena.voz.texto, dv[i])}`,
        },
      } : {}),
    })) : plan;
  };
  let duracionesVoz = locucion?.voz?.duraciones, specs = armarSpecs(b, duracionesVoz);
  const avisos: string[] = [], clipsDe: Array<ClipEscena | undefined> = new Array(specs.length);
  let llamadas = 0;
  const porComposicion: Array<{ i: number; falla: Falla }> = [], abiertasComposicion: Falla[] = [];
  // retomar: la escena cuyo spec no cambió desde el montaje anterior se reutiliza (ni animador ni Remotion); el resto se anima como siempre
  const reusar = (i: number): Escena | undefined => (o.previo && o.previo.firmas[i] === firmaEscena(specs[i]) ? o.previo.escenas[i] : undefined);
  const reusadas: number[] = [];
  const res = await enParalelo(specs, o.concurrencia ?? CONCURRENCIA_ESCENAS, async (s, i) => {
    if (reusar(i)) return { ok: true, errores: [], llamadas: 0 } as ResultadoAnimarEscena;
    if (escenaRemotion(s)) {
      if (!o.remotion) avisos.push(`Escena ${s.escena}: pide Remotion y el estudio no está configurado: la anima el animador de canvas.`);
      else {
        const rr = await o.remotion(s, { modelo: o.modelo, ...(o.aviso ? { aviso: o.aviso } : {}) }).catch((e: Error) => ({ ok: false, errores: [e.message], llamadas: 0 } as Awaited<ReturnType<AnimarRemotion>>));
        llamadas += rr.llamadas;
        if (rr.ok && rr.clip) { clipsDe[i] = rr.clip; return { ok: true, errores: [], llamadas: 0 } as ResultadoAnimarEscena; }
        avisos.push(`Escena ${s.escena}: Remotion no la entregó (${rr.errores.join(" · ").slice(0, 200) || "sin detalle"}); la anima el animador de canvas.`);
      }
    }
    return o.animar(specAnimador(s, { imagenes: await imagenesDeEscena(s, o.imagenLocal, avisos) }), { modelo: o.modelo, ...(o.ojo !== undefined ? { ojo: o.ojo } : {}), ...(o.aviso ? { aviso: o.aviso } : {}) });
  });
  const escenas: Escena[] = [], informe: ResultadoProduccion["escenas"] = [], clips: NonNullable<ResultadoProduccion["clips"]> = {};
  res.forEach((r, i) => {
    const previa = reusar(i);
    if (previa) {
      const clipPrevio = o.previo?.clips?.[i] ?? undefined;
      if (clipPrevio) { clipsDe[i] = clipPrevio; clips[clipPrevio.poster] = o.previo?.recursos?.[clipPrevio.poster] ?? { fps: clipPrevio.fps, frames: clipPrevio.frames }; }
      escenas.push(previa); reusadas.push(i + 1);
      informe.push({ escena: i + 1, ok: true, respaldo: false, avisos: [], llamadas: 0, ...(clipPrevio ? { tecnica: "remotion" as const } : {}) });
      return;
    }
    const clip = clipsDe[i];
    if (clip) { escenas.push(escenaDeClip(specs[i], clip)); clips[clip.poster] = { fps: clip.fps, frames: clip.frames }; informe.push({ escena: i + 1, ok: true, respaldo: false, avisos: [], llamadas: 0, tecnica: "remotion" }); return; }
    const bien = r.ok && r.valor.ok && !!r.valor.codigo, av = r.ok ? (r.valor.ok ? [...(r.valor.ojo?.notas ?? []), ...(r.valor.avisos ?? [])] : r.valor.errores) : [r.error];
    if (r.ok) llamadas += r.valor.llamadas;
    // el títere del animatic NUNCA es salida final. Sin ningún intento que ejecute, va una escena de concepto sin personajes (dato + partículas del catálogo)
    escenas.push(bien ? escenaDeAnimacion(specs[i], (r as { valor: ResultadoAnimarEscena }).valor) : respaldoDeConcepto(specs[i].voz.texto, specs[i].duracion, { aspecto: animatic.aspecto, estilo: b.arte.visual ?? animatic.estilo }));
    if (!bien) avisos.push(`Escena ${i + 1} con respaldo: ningún intento del animador ejecutó (${av.join(" · ").slice(0, 300) || "sin detalle"}); va una escena de concepto sin personajes${respaldoConDato(b, i)}.`);
    else if (r.ok && r.valor.estiloPendiente?.length) avisos.push(`Escena ${i + 1}: va el MEJOR intento del animador (ejecuta; estilo pendiente para el juez): ${r.valor.estiloPendiente.join(" · ").slice(0, 300)}`);
    else if (r.ok && r.valor.avisos?.length) avisos.push(`Escena ${i + 1}: ${r.valor.avisos.join(" · ").slice(0, 300)}`);
    const comp = r.ok ? r.valor.composicion : undefined;
    if (bien && comp && !comp.ok) { avisos.push(`Escena ${i + 1}: «composicion» no pasa tras el ojo (${comp.fallas.join("; ").slice(0, 200)}).`); porComposicion.push({ i, falla: fallaDeRegla({ id: "composicion", detalle: comp.detalle, fallas: comp.fallas }, i + 1) }); }
    informe.push({ escena: i + 1, ok: bien, respaldo: !bien, avisos: av, llamadas: r.ok ? r.valor.llamadas : 0, ...(r.ok && r.valor.ojo ? { ojo: r.valor.ojo } : {}) });
  });
  // «composicion» medida que no pasa tras el ojo: UNA vuelta más del animador con esa falla concreta y su código previo; si sigue sin pasar, queda como falla abierta
  for (const { i, falla } of porComposicion.slice(0, MAX_ESCENAS_COMPOSICION)) {
    const codigo = escenas[i].datos?.codigo;
    if (typeof codigo !== "string") { abiertasComposicion.push(falla); continue; }
    try {
      const spec = specAnimador(specs[i], { imagenes: await imagenesDeEscena(specs[i], o.imagenLocal, avisos) });
      const ajuste = await o.animar({ ...spec, bloqueo: undefined, corregir: [`${falla.que}. ${falla.como_corregir}`], previo: codigo,
        contexto: [spec.contexto, `Corrección de composición (medida): ${falla.que}. ${falla.como_corregir}`].filter(Boolean).join("\n") }, { modelo: o.modelo, ojo: o.ojo, aviso: o.aviso });
      llamadas += ajuste.llamadas;
      if (!ajuste.ok || !ajuste.codigo || ajuste.codigo.trim() === codigo.trim()) { abiertasComposicion.push(falla); avisos.push(`Escena ${i + 1}: el animador no corrigió la composición (${ajuste.errores.join(" · ").slice(0, 120) || "devolvió el mismo código"}): queda abierta.`); continue; }
      escenas[i] = escenaDeAnimacion(specs[i], ajuste); informe[i] = { escena: i + 1, ok: true, respaldo: false, llamadas: informe[i].llamadas + ajuste.llamadas, avisos: ajuste.errores, ...(ajuste.ojo ? { ojo: ajuste.ojo } : {}) };
      if (ajuste.composicion && !ajuste.composicion.ok) { abiertasComposicion.push(fallaDeRegla({ id: "composicion", detalle: ajuste.composicion.detalle, fallas: ajuste.composicion.fallas }, i + 1)); avisos.push(`Escena ${i + 1}: «composicion» sigue sin pasar tras la vuelta extra (${ajuste.composicion.fallas.join("; ").slice(0, 200)}).`); }
      else avisos.push(`Escena ${i + 1}: «composicion» corregida en la vuelta extra.`);
    } catch (err) { abiertasComposicion.push(falla); avisos.push(`Escena ${i + 1}: la vuelta extra de composición falló (${(err as Error).message.slice(0, 120)}): queda abierta.`); }
  }
  for (const x of porComposicion.slice(MAX_ESCENAS_COMPOSICION)) abiertasComposicion.push(x.falla);
  if (reusadas.length) o.aviso?.(`  [retomar] ${reusadas.length} escena(s) del montaje anterior sin cambios: no se vuelven a animar (${reusadas.join(", ")})`);
  const energia = (["alta", "media", "baja"] as const).find(x => b.sonido.musica.curva.filter(c => c.energia === x).length * 2 >= b.sonido.musica.curva.length) ?? "media";
  // visual «limpio»: el video final usa el estilo del mismo nombre (diorama + subtítulos en tarjetas, que trae su definición)
  let guion: Guion = montajeFinal(b, { ...animatic, ...(b.arte.visual ? { estilo: b.arte.visual } : {}), escenas, ...(duracionesVoz ? { montajePorVoz: true } : {}), subtitulos: { modo: "frase" }, audio: { musica: { genero: b.sonido.musica.genero, energia }, sfx: "auto" } }, { marca: o.marca, biblioteca: o.biblioteca });
  // voz: una línea por escena (la de la biblia, sin el «Nombre:» del globo del animatic); sin voz, mudo con subtítulos y la duración de la voz provisional
  // audio (audio.ts): voces POR PERSONAJE → tiempos reales → música según la partitura del Director de sonido + un efecto por acción, con el plan `audio.sonido` y los créditos
  let au = await prepararAudio(b, guion, { ...opcionesVoz, locucion, vozSegProvisional: vozSegAnimatic(b) });
  if (!editorial) contarVoz(au.voz, "montaje inicial");
  avisos.push(...au.avisos); guion = { ...guion, audio: au.audio };
  let voz = au.voz, vozSeg = voz ? voz.duraciones : vozSegAnimatic(b);
  let archivo: string | undefined, bytes: number | undefined, hoja: string | null | undefined, metricas: MetricasVideo | undefined;
  const dictamenes: Dictamen[] = [];
  let ajustesPendientes: string | undefined, correccionesVerificadas = 0;
  let fallasPrevias: Falla[] = [...(o.fallasPendientes ?? [])], abiertasJuez: Falla[] = [];
  const resueltasJuez: Falla[] = [];
  /** Tras corregir la biblia: locución, specs y audio nuevos; devuelve las escenas cuyo spec cambió (duración, voz o acción) y hay que volver a animar. */
  let rearmes = 0;
  const rearmar = async (): Promise<number[]> => {
    const viejos = specs; rearmes++;
    locucion = editorial ? await prepararLocucion(b, opcionesVoz) : undefined; duracionesVoz = locucion?.voz?.duraciones; specs = armarSpecs(b, duracionesVoz);
    const musicaAntes = memoMusica.compuestas;
    au = await prepararAudio(b, guion, { ...opcionesVoz, locucion, vozSegProvisional: vozSegAnimatic(b) });
    contarVoz(editorial ? locucion?.voz : au.voz, `corrección ${rearmes}`);
    if (o.audio?.musica) o.aviso?.(`  [música] corrección ${rearmes}: ${memoMusica.compuestas > musicaAntes ? "partitura nueva: compuesta de nuevo" : "partitura sin cambios: reutilizada"}`);
    avisos.push(...au.avisos); guion = { ...guion, audio: au.audio }; voz = au.voz; vozSeg = voz ? voz.duraciones : vozSegAnimatic(b);
    return specs.flatMap((x, i) => (!viejos[i] || viejos[i].duracion !== x.duracion || viejos[i].voz.texto !== x.voz.texto || viejos[i].accion !== x.accion ? [i + 1] : []));
  };
  const PREFIJO_REVISION = "rev-", idRevision = (idFalla: string) => `${PREFIJO_REVISION}${idFalla}`;
  const abiertasTexto = (fs: readonly Falla[]) => (fs.length ? ` Fallas abiertas — ${redactarAbiertas(fs)}`.slice(0, 900) : "");
  let informeCorte = informe, clipsCorte = clips;
  let guionSiguiente = guion, informeSiguiente = informe, clipsSiguientes = clips;
  // tope ÚNICO de la pieza: las vueltas que ya gastó (corridas anteriores, clics de la persona) se descuentan de MAX_CORRECCIONES_JUEZ
  const maxPieza = o.correcciones?.max ?? MAX_CORRECCIONES_JUEZ, usadasAntes = Math.max(0, o.correcciones?.usadas ?? 0), restantes = Math.max(0, maxPieza - usadasAntes);
  let corregidasAqui = 0, agotadas = false, firmasCorte = specs.map(firmaEscena);
  const saltar = !!o.saltarPrimerJuicio && !!o.fallasPendientes?.length;
  for (let vuelta = 0; o.out && vuelta <= restantes; vuelta++) {
    // el corte N de la PIEZA (no de esta corrida): retomar no pisa los MP4 de los cortes anteriores
    const corte = usadasAntes + vuelta;
    const destino = corte ? o.out.replace(/\.mp4$/i, `-v${corte + 1}.mp4`) : o.out;
    if (!o.motor) break;
    const saltarEste = saltar && vuelta === 0;
    let fallas: Falla[];
    if (saltarEste) {
      // retomar con los ajustes del juez: ESAS fallas son el dictamen del corte anterior; se corrigen directo y el juez verifica el corte nuevo
      fallas = [...o.fallasPendientes!]; fallasPrevias = fallas; abiertasJuez = fallas;
      o.aviso?.(`  [juez] retomo la pieza con ${fallas.length} ajuste(s) del juez: no vuelvo a juzgar el mismo montaje`);
    } else {
    const recursos = Object.keys(clipsSiguientes).length ? { clips: clipsSiguientes } : {};
    try {
      const r = await o.motor.render(guionSiguiente, destino, { vozSeg, ...(voz ? { voces: voz.archivos } : {}), ...recursos });
      archivo = r.archivo; bytes = r.bytes; guion = guionSiguiente; informeCorte = informeSiguiente; clipsCorte = clipsSiguientes; firmasCorte = specs.map(firmaEscena);
    } catch (err) {
      ajustesPendientes = `No se pudo renderizar el corte ${vuelta + 1}: ${(err as Error).message}`;
      avisos.push(ajustesPendientes); break;
    }
    hoja = undefined; metricas = undefined;
    try {
      const h = await o.motor.hoja(guion, archivo.replace(/\.mp4$/i, "") + "-hoja.jpg", { bytes, vozSeg, pistas: au.pistas, ...recursos });
      hoja = h.hoja; metricas = h.metricas;
    } catch (err) { avisos.push(`No pude hacer la hoja del video final: ${(err as Error).message}`); }
    if (!editorial) break;
    if (!o.juez) { ajustesPendientes = "Falta el juez del montaje final."; break; }
    const reglas = (metricas?.reglas ?? []).filter(r => !r.ok && ["composicion", "toma-sostenida"].includes(r.id)).map(r => r.detalle);
    const movimiento = edicionesDeMovimiento(metricas?.movimiento);
    // ids EXPLÍCITOS de cada observación (el juez vuelve con ellos): nada depende del orden en que se listen
    const previos: Observacion[] = fallasPrevias.map(f => ({ id: idRevision(f.id), texto: `Revisar corrección${f.donde.escena !== undefined ? ` de escena ${f.donde.escena}` : ""}: ${f.como_corregir}${f.que ? ` (antes: ${f.que})` : ""}` }));
    const observaciones: Observacion[] = [...reglas.map((r, i) => ({ id: `medida-${i + 1}`, texto: r })), ...movimiento.map(m => ({ id: `mov-e${m.escena}`, texto: `Escena ${m.escena}: ${m.edicion}` })), ...previos, ...(o.observacionesPersona ?? []).map((t, i) => ({ id: `persona-${i + 1}`, texto: `Pedido de la persona: ${t}` }))];
    const juez = await (o.juzgar ?? juzgarMontaje)(archivo, specs.map(s => s.duracion), observaciones, o.juez, dictamenes.map(d => d.sha256), contextoDelJuez(b, metricas?.reglas));
    dictamenes.push(juez);
    o.aviso?.(`  [juez] corte ${vuelta + 1}: ${juez.estado} · ${juez.motivo ?? juez.hallazgos.filter(h => h.aplica).map(h => h.evidencia).join(" · ")}`);
    if (juez.estado === "pendiente") { ajustesPendientes = juez.motivo || "Falta evidencia del montaje."; break; }
    correccionesVerificadas = vuelta;
    // verificación: cada «Revisar corrección…» que se le dio al juez es una falla previa; su palabra (aplica=false) la da por resuelta
    // una revisión que sigue aplicando es la MISMA falla de antes: conserva su id (sin «rev-rev-…» a cada corte)
    const fallasJuez = juez.hallazgos.filter(h => h.aplica).map(h => { const f = fallaDeHallazgo(h); return h.id.startsWith(PREFIJO_REVISION) ? { ...f, id: h.id.slice(PREFIJO_REVISION.length) } : f; })
      // una regla medida que sigue fallando llega dos veces (como «medida-N» y como su revisión «rev-medida-N»): es UNA falla; sin esto la vuelta siguiente repetía el id y el juez cortaba el ciclo
      .filter((f, i, todas) => todas.findIndex(x => x.id === f.id) === i);
    // una falla previa que el juez no dio por resuelta (la mantuvo o ni la nombró) sigue ABIERTA: nunca se pierde por silencio, ni deja pasar el montaje como «apto»
    let previasSinResolver: Falla[] = [];
    if (fallasPrevias.length) {
      const confirmadas: Confirmacion[] = [];
      for (const f of fallasPrevias) { const h = juez.hallazgos.find(x => x.id === idRevision(f.id)); if (h) confirmadas.push({ id: f.id, resuelta: !h.aplica }); }
      const v = verificar(fallasPrevias, fallasJuez, confirmadas);
      resueltasJuez.push(...v.resueltas);
      previasSinResolver = v.abiertas.filter(f => !fallasJuez.some(x => x.id === f.id));
      o.aviso?.(`  [juez] verificación del corte ${vuelta + 1}: resueltas ${v.resueltas.map(f => `escena ${f.donde.escena}`).join(", ") || "ninguna"} · abiertas ${v.abiertas.map(f => `escena ${f.donde.escena}`).join(", ") || "ninguna"}`);
    }
    const fallasMov: Falla[] = movimiento.map(m => ({ id: `movimiento-e${m.escena}`, donde: { escena: m.escena, campo: "visual" as const }, que: `El sujeto casi no se mueve en la escena ${m.escena}`, como_corregir: m.edicion, responsable: "animador" as const }));
    fallas = [...fallasJuez, ...previasSinResolver, ...fallasMov];
    fallasPrevias = [...fallasJuez, ...previasSinResolver]; abiertasJuez = fallas;
    if (!fallas.length) {
      if (metricas?.movimiento?.ok !== true) ajustesPendientes = "El movimiento del contenido no pasó la medición.";
      else if (!metricas.reglas?.some(r => r.id === "composicion")) ajustesPendientes = "Falta la medición de composición.";
      break;
    }
    }
    // agotadas: la pieza queda para la persona con lo que el juez sigue observando (nunca se publica sola)
    if (vuelta === restantes) { agotadas = true; ajustesPendientes = `${motivoCorreccionesAgotadas(maxPieza)}: necesita tu revisión. Persisten observaciones tras ${usadasAntes + vuelta} correcciones verificadas.${abiertasTexto(fallas)}`; break; }
    if (!saltarEste && o.puedeJuzgar && !o.puedeJuzgar()) { ajustesPendientes = `Se agotó el presupuesto para juzgar otra corrección.${abiertasTexto(fallas)}`; break; }
    // cada vuelta se persiste ANTES de corregir (la primera de una relanzada ya la descontó el clic de la persona)
    if (!(vuelta === 0 && o.correcciones?.primeraPagada) && o.correcciones?.alCorregir && !(await o.correcciones.alCorregir())) { agotadas = true; ajustesPendientes = `${motivoCorreccionesAgotadas(maxPieza)}: necesita tu revisión.${abiertasTexto(fallas)}`; break; }
    corregidasAqui++;
    o.aviso?.(`  [director] corrección ${usadasAntes + vuelta + 1}/${maxPieza}: escenas ${[...new Set(fallas.map(f => f.donde.escena))].join(", ")}`);
    // enrutamiento: lo visual y la composición, al animador de esa escena; voz, guion y subtítulo, al director responsable (su sección, con la falla y su trabajo anterior)
    const sinAtender = new Set<string>(), aRehacer = new Set<number>();
    const aDirector = o.corregirSeccion ? fallas.filter(f => esDirector(f.responsable)) : [];
    if (aDirector.length) {
      let cambioBiblia = false;
      for (const dir of new Set(aDirector.map(f => f.responsable as Director))) {
        const fs = aDirector.filter(f => f.responsable === dir);
        o.aviso?.(`  [director] ${dir}: ${fs.length} falla(s) del juez (${fs.map(f => `escena ${f.donde.escena} · ${f.donde.campo}`).join(", ")})`);
        const rr = await o.corregirSeccion!(dir, fs).catch((e: Error) => ({ cambio: false, avisos: [`No pude corregir la sección «${dir}»: ${e.message}`] } as Awaited<ReturnType<CorregirSeccion>>));
        avisos.push(...rr.avisos);
        if (rr.cambio && rr.biblia) { b = rr.biblia; cambioBiblia = true; } else for (const f of fs) sinAtender.add(f.id);
      }
      if (cambioBiblia) for (const n of await rearmar()) aRehacer.add(n);
    }
    for (const f of fallas) if (f.donde.escena !== undefined && !sinAtender.has(f.id)) aRehacer.add(f.donde.escena);
    guionSiguiente = { ...guion, escenas: guion.escenas.slice() };
    informeSiguiente = informeCorte.slice(); clipsSiguientes = { ...clipsCorte };
    try {
      for (const n of [...aRehacer].sort((x, y) => x - y)) {
        const s = specs[n - 1], propias = fallas.filter(f => f.donde.escena === n && !sinAtender.has(f.id)), soloSpec = !propias.length;
        const indicaciones = soloSpec ? "Actualiza la escena a la versión corregida de la biblia: la voz, la duración o la acción cambiaron." : propias.map(f => f.como_corregir).join(" ");
        const queSeVio = propias.map(f => f.que).join(" ");
        const clipAnterior = clipsDe[n - 1];
        if (clipAnterior && o.remotion) {
          const ajuste = await o.remotion({ ...s, accion: s.accion + " " + indicaciones },
            { modelo: o.modelo, aviso: o.aviso, corte: vuelta + 2, tsxPrevio: clipAnterior.tsx });
          llamadas += ajuste.llamadas;
          if (!ajuste.ok || !ajuste.clip) throw Error(`Escena ${n}: ${ajuste.errores.join(" · ") || "Remotion no entregó un clip."}`);
          if (!soloSpec && clipAnterior.tsx && ajuste.clip.tsx === clipAnterior.tsx) throw Error(`Escena ${n}: Remotion devolvió la misma animación.`);
          guionSiguiente.escenas[n - 1] = escenaDeClip(s, ajuste.clip);
          delete clipsSiguientes[clipAnterior.poster];
          clipsSiguientes[ajuste.clip.poster] = { fps: ajuste.clip.fps, frames: ajuste.clip.frames };
          informeSiguiente[n - 1] = { ...informeCorte[n - 1], llamadas: informeCorte[n - 1].llamadas + ajuste.llamadas };
          clipsDe[n - 1] = ajuste.clip;
          continue;
        }
        const spec = specAnimador(s, { imagenes: await imagenesDeEscena(s, o.imagenLocal, avisos) });
        const codigo = guion.escenas[n - 1].datos?.codigo;
        const ajuste = await o.animar({ ...spec, bloqueo: undefined, corregir: [indicaciones], ...(typeof codigo === "string" ? { previo: codigo } : {}),
          contexto: [spec.contexto, "Corrección del montaje final: " + indicaciones, queSeVio && "Lo que vio el juez: " + queSeVio].filter(Boolean).join("\n") },
          { modelo: o.modelo, ojo: o.ojo, aviso: o.aviso });
        llamadas += ajuste.llamadas;
        if (!ajuste.ok || !ajuste.codigo) throw Error(`Escena ${n}: ${ajuste.errores.join(" · ") || "el animador no entregó la corrección."}`);
        if (!soloSpec && typeof codigo === "string" && ajuste.codigo.trim() === codigo.trim()) throw Error(`Escena ${n}: el animador devolvió el mismo código.`);
        guionSiguiente.escenas[n - 1] = escenaDeAnimacion(s, ajuste);
        informeSiguiente[n - 1] = { escena: n, ok: true, respaldo: false, llamadas: informeCorte[n - 1].llamadas + ajuste.llamadas, avisos: ajuste.errores, ojo: ajuste.ojo };
      }
    } catch (err) {
      ajustesPendientes = `El editor no pudo completar la corrección ${vuelta + 1}: ${(err as Error).message}.${abiertasTexto(fallas)}`;
      break;
    }
  }
  if (editorial && !archivo && !ajustesPendientes) ajustesPendientes = "Falta el montaje final.";
  if (ajustesPendientes && !avisos.includes(ajustesPendientes)) avisos.push(ajustesPendientes);
  // fallas que quedaron abiertas (y las que el juez confirmó resueltas): a las notas de la biblia, redactadas para una persona
  const fallasAbiertas = [...(editorial ? [] : abiertasComposicion), ...(ajustesPendientes || !editorial ? abiertasJuez : [])];
  const ahoraNota = new Date().toISOString(), paraNota = (f: Falla): NotaVuelta["para"] => f.responsable;
  for (const f of resueltasJuez) b.notas.push({ de: "juez", para: paraNota(f), texto: redactarFalla(f), fecha: ahoraNota, atendida: true, resultado: "corregida y confirmada por el juez del montaje", fallas: [f.id] });
  for (const f of fallasAbiertas) b.notas.push({ de: "juez", para: paraNota(f), texto: redactarFalla(f), fecha: ahoraNota, atendida: false, resultado: `abierta tras ${correccionesVerificadas} corrección(es) verificada(s)`, fallas: [f.id] });
  if (fallasAbiertas.length) avisos.push(`Fallas abiertas: ${redactarAbiertas(fallasAbiertas)}`.slice(0, 900));
  const conClips = Object.keys(clipsCorte).length ? { clips: clipsCorte } : {};
  const montajePrevio: MontajePrevio = { escenas: guion.escenas, firmas: firmasCorte, clips: clipsDe.map(c => c ?? null), recursos: clipsCorte };
  return { dictamenes, ...(editorial ? { correccionesVerificadas, ajustesPendientes, correcciones: { usadas: usadasAntes + corregidasAqui, max: maxPieza, agotadas } } : {}), montajePrevio, ...(fallasAbiertas.length ? { fallasAbiertas } : {}), ...(resueltasJuez.length ? { fallasResueltas: resueltasJuez.length } : {}), escenas: informeCorte, guion, ...conClips, ...(archivo ? { archivo } : {}), ...(hoja !== undefined ? { hoja } : {}), ...(metricas ? { metricas } : {}), conVoz: !!voz, audio: { voces: voz ? lineasDeVoz(b, o.biblioteca).map(l => ({ escena: l.escena, quien: l.quien, voz: l.voz ?? "" })) : [], ...(au.pistas.musica ? { musica: au.pistas.musica } : {}), efectos: au.audio.efectos?.length ?? 0, plan: au.audio.sonido?.length ?? 0, creditos: au.creditos, ...(au.pistaBiblioteca?.atribucion ? { atribucion: au.pistaBiblioteca.atribucion } : {}), ...(cacheVoz.sintetizadas + cacheVoz.reutilizadas > 0 || memoMusica.compuestas + memoMusica.reutilizadas > 0 ? { cache: { voz: { ...cacheVoz }, musica: { compuestas: memoMusica.compuestas, reutilizadas: memoMusica.reutilizadas } } } : {}) }, avisos, llamadas };
}
