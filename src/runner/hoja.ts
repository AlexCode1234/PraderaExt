import * as fs from "node:fs";
import * as path from "node:path";
import { catalogo, compilarGuion, imagenesDe, type Catalogo, type Guion } from "./guion";
import { probeGuiones, type AnalisisPagina, type MovimientoReal } from "./video";
import * as ANALISIS from "../../media/video/pradera-analisis.js";
import { recursoEscenaDe } from "./huellaVisual";
import { reglasRevisionKit } from "./revisionKit";
import { golpesDe, cortesMedidos, FORMATOS_VISUALES, GOLPE_MIN, GOLPE_MAX, GOLPE_RAPIDO_MIN } from "./reglas";
import { sincronia, type Medida } from "./oido";
import { escenasConAccion } from "./sonido";
import { fallasDe, marcaDe } from "./leccionesDirector";
import { TOMA_MAX_SEG } from "./direccion";

/**
 * HOJA DE CONTACTO Y AUTOCRÍTICA — tras dibujar el video, el motor reparte N cuadros en una hoja (un JPG) y mide, por código y sobre los cuadros
 * reales: duración de cada golpe, porcentaje de cuadros casi idénticos al anterior (video «quieto»), variedad de formatos, presencia de imagen o
 * personaje, contraste del texto, texto fuera de la zona segura, personajes superpuestos o cortados por el borde, y peso por segundo.
 * El resultado trae un resumen en TEXTO (para que el Director lo lea, sin imágenes) y la lista de reglas con su veredicto.
 */
/** (Rin G2, 2026-11-29): 40 → 10 y medido SIN la franja del subtítulo (pradera-analisis.js `altoMedido`): el subtítulo que siempre se mueve escondía escenas quietas. Es OBSERVACIÓN para el juez, no bloquea. */
export const QUIETO_MAX_PCT = 10;
/** «variedad-recursos»: recursos de escena distintos (sin el cta) y escenas de texto como máximo (las mismas cifras que la receta del plan del día). */
export const VARIEDAD_MIN = 3, TEXTO_MAX = 1;
/** Ninguna toma (imagen sin subtítulos) quieta más de esto, en segundos (ritmo de reel, 2026-11-21): misma constante que cumplen los sub-planos. */
export const TOMA_MAX = TOMA_MAX_SEG;
/** Peso razonable de un MP4 de 1080x1920: de 3 a 9 Mbit/s (el codificador apunta a ~6,5). */
export const MBIT_MIN = 3, MBIT_MAX = 9;

/**
 * UMBRALES DE AUDIO (propuestos por investigación, 2026-11-20): NO están calibrados con videos buenos de Pradera. Mientras AUDIO_CALIBRADO sea false, las reglas
 * de audio salen como AVISO (`aviso: true`): se muestran y se anotan, pero no cuentan como falla ni frenan el video. Medir ~5 piezas buenas, ajustar y
 * recién ahí poner AUDIO_CALIBRADO = true.
 */
export const AUDIO_CALIBRADO = false;
export const SYNC_TOL_MS = 80, SYNC_MIN_PCT = 70, SYNC_MEDIANA_MAX_MS = 60;
export const LUFS_OBJETIVO = -14, LUFS_TOL = 2, PICO_MAX_DB = -1;
/** Cuánto más fuerte que la música debe sonar la voz (LUFS de la voz menos LUFS de la música). Sin dato de investigación: valor provisional. */
export const DUCK_MIN_DB = 8;
/** `aviso` = la regla no está calibrada o el dato no es confiable: se informa pero no cuenta como falla. */
export interface ReglaMedida { id: string; ok: boolean; detalle: string; aviso?: boolean }
/** Audio medido sobre la pista del video final (solo existe con render: en el borrador sin audio no hay nada que medir). */
export interface MetricasAudio {
  /** Cortes entre escenas (segundos) contra los golpes del audio. */
  sync: { cortes: number; dentro80: number; mediana_ms: number | null; golpes: number; coincidenciaAlAzar: number };
  lufs: number | null; pico: number | null;
  /** LUFS de la voz menos LUFS de la música (solo si se midieron las pistas por separado). */
  vozSobreMusicaDb?: number;
  /** Escenas con acción física y sin efecto planificado (audio.sonido ni audio.efectos). */
  sfxFaltantes: number[]; sfxPlanificados: number;
  avisos: string[];
}
/** Lo que el motor entrega para medir el audio: la medida de la pista final y, si las tiene, de la voz y de la música por separado. */
export interface AudioEntrada { medida: Medida; voz?: { volumen: { integrado: number | null } }; musica?: { volumen: { integrado: number | null } } }
export interface MetricasVideo {
  duracion: number; escenas: number;
  golpes: { n: number; min: number; max: number; media: number; fueraDeRango: Array<{ escena: number; formato: string; dur: number }>; lista: number[] };
  formatos: { distintos: number; lista: string[] };
  /** Recurso de ESCENA de cada escena (personajes, 3d-anime, 3d-papel, simulacion, clip, mundo, texto, cta): regla «variedad-recursos». */
  recursos?: { lista: string[]; distintos: number; texto: number };
  presencia: { imagen: number; personaje: number; piezas: number; escenasVisuales: number };
  quieto: AnalisisPagina["quieto"];
  /** Tomas sostenidas medidas sobre los cuadros (null si la página no las midió). */
  tomas: NonNullable<AnalisisPagina["tomas"]> | null;
  /** Movimiento real por escena, descontada la cámara (null si la página no lo midió). */
  movimiento: MovimientoReal | null;
  texto: { cortado: string[]; fueraZonaSegura: string[]; bajoContraste: string[]; solapaSubtitulo: string[]; /** Tapado por algo dibujado después (escenas animadas; también entra en `cortado`). */ tapado?: string[]; sobreCara?: string[]; invadeSubtitulo?: string[] };
  personajes: { superpuestos: string[]; cortados: string[]; caraTapada?: string[]; enSubtitulo?: string[] };
  peso?: { bytes: number; mbitPorSeg: number; mbCada5s: number };
  /** Solo con pista de audio (render final). */
  audio?: MetricasAudio;
  reglas: ReglaMedida[];
  /** true = ninguna regla de las medidas falla. */
  ok: boolean;
  /** Texto para el Director (sin imágenes): qué se midió y qué falla. */
  resumen: string;
}

/** Junta lo que mide la página (cuadros reales) con lo que se sabe del guion compilado. */
export function armarMetricas(g: Guion, pagina: AnalisisPagina, o: { cat?: Catalogo; bytes?: number; vozSeg?: number[]; audio?: AudioEntrada } = {}): MetricasVideo {
  const cat = o.cat ?? catalogo(), comp = compilarGuion(g, { cat, vozSeg: o.vozSeg }), golpes = golpesDe(comp), fm = comp.escenas.map(e => e.formato);
  // variedad: cada escena animada (simulacion) con su propia idea cuenta como un recurso distinto (5 animaciones distintas no son «1 formato»)
  const variedad = comp.escenas.map(e => (e.formato === "simulacion" ? `simulacion:${String(e.datos?.idea ?? "").slice(0, 80)}` : e.formato));
  if (golpes.some(g => !Number.isFinite(g.dur))) throw new Error("Hay golpes sin duración válida: valida el guion después de ajustar sus tiempos antes de medirlo.");
  const rango = (x: (typeof golpes)[number]) => (x.galeria ? [GOLPE_RAPIDO_MIN - 0.25, GOLPE_MAX + 0.7] : [(g.direccion?.ritmo === "rapido" ? GOLPE_RAPIDO_MIN : GOLPE_MIN) - 0.3, GOLPE_MAX + 0.7]);
  const fueraDeRango = golpes.filter(x => { const [a, b] = rango(x); return x.dur < a || x.dur > b; }).map(x => ({ escena: x.escena, formato: x.formato, dur: Math.round(x.dur * 10) / 10 }));
  const solapa = [...new Set(pagina.escenas.flatMap(e => e.texto.solapaSubtitulo ?? []))], cortado = [...new Set(pagina.escenas.flatMap(e => e.texto.cortado))], fuera = [...new Set(pagina.escenas.flatMap(e => e.texto.fuera))], bajo = [...new Set(pagina.escenas.flatMap(e => e.texto.bajoContraste))];
  const sup = [...new Set(pagina.escenas.flatMap(e => e.personajes.superpuestos))], cor = [...new Set(pagina.escenas.flatMap(e => e.personajes.cortados))];
  // 2026-11-28: lo que el registro de las escenas animadas ve (texto tapado, texto sobre una cara, cara tapada, personaje o dibujo en la franja del subtítulo), con su escena
  const porEscena = (f: (e: AnalisisPagina["escenas"][number]) => string[] | undefined) => [...new Set(pagina.escenas.flatMap(e => (f(e) ?? []).map(x => `escena ${e.j + 1}: ${x}`)))];
  const tapado = porEscena(e => e.texto.tapado), sobreCara = porEscena(e => e.texto.sobreCara), invade = porEscena(e => e.texto.invadeSubtitulo), caraTapada = porEscena(e => e.personajes.caraTapada), enSub = porEscena(e => e.personajes.enSubtitulo);
  const imagen = imagenesDe(g, cat).length;
  const personaje = g.escenas.filter(e => e.formato === "historia" || e.formato === "avatar" || (e.formato === "dividida" && JSON.stringify(e.datos).includes("personaje"))).length;
  const visual = (f: string) => FORMATOS_VISUALES.includes(f) || f === "capa3d";       // la escena 3D es una pieza visual hecha por código (reglas.ts aún no la lista)
  const piezas = g.escenas.filter(e => visual(e.formato) && !["imagen-fondo", "historia", "avatar"].includes(e.formato)).length;
  const m: MetricasVideo = {
    duracion: comp.total, escenas: comp.escenas.length,
    golpes: { n: golpes.length, min: golpes.length ? Math.round(Math.min(...golpes.map(x => x.dur)) * 100) / 100 : 0, max: golpes.length ? Math.round(Math.max(...golpes.map(x => x.dur)) * 100) / 100 : 0, media: golpes.length ? Math.round(golpes.reduce((a, x) => a + x.dur, 0) / golpes.length * 100) / 100 : 0, fueraDeRango, lista: golpes.map(x => Math.round(x.dur * 10) / 10) },
    formatos: { distintos: new Set(variedad).size, lista: fm },
    presencia: { imagen, personaje, piezas, escenasVisuales: fm.filter(f => visual(f)).length },
    quieto: pagina.quieto, tomas: pagina.tomas ?? null, movimiento: pagina.movimiento ?? null, texto: { cortado, fueraZonaSegura: fuera, bajoContraste: bajo, solapaSubtitulo: solapa, ...(tapado.length ? { tapado } : {}), ...(sobreCara.length ? { sobreCara } : {}), ...(invade.length ? { invadeSubtitulo: invade } : {}) }, personajes: { superpuestos: sup, cortados: cor, ...(caraTapada.length ? { caraTapada } : {}), ...(enSub.length ? { enSubtitulo: enSub } : {}) },
    reglas: [], ok: true, resumen: "",
  };
  if (o.bytes !== undefined && comp.total > 0) { const mb = o.bytes * 8 / comp.total / 1e6; m.peso = { bytes: o.bytes, mbitPorSeg: Math.round(mb * 100) / 100, mbCada5s: Math.round(o.bytes / comp.total * 5 / 1048576 * 100) / 100 }; }
  const R = (id: string, ok: boolean, detalle: string, aviso?: boolean) => m.reglas.push({ id, ok, detalle, ...(aviso ? { aviso: true } : {}) });
  R("quieto", m.quieto.pct <= QUIETO_MAX_PCT, `${m.quieto.pct} % de los instantes se ven casi idénticos a 0,2 s antes (máximo ${QUIETO_MAX_PCT} %)`);
  if (m.tomas) {
    const larga = m.tomas.lista.slice().sort((a, b) => b.dur - a.dur)[0];
    R("toma-sostenida", m.tomas.max <= TOMA_MAX + 0.01, m.tomas.max <= TOMA_MAX + 0.01 ? `la toma más larga dura ${m.tomas.max} s (máximo ${TOMA_MAX} s)` : `${m.tomas.lista.length} toma(s) quieta(s) de más de ${TOMA_MAX} s; la más larga, ${larga ? `${larga.dur} s (de ${larga.de} a ${larga.a} s)` : `${m.tomas.max} s`}: corta de plano o mueve algo cada 2–3 s (sub-planos, golpes, cámara)`);
  }
  if (m.movimiento) R("movimiento-real", m.movimiento.ok, detalleMovimiento(m.movimiento));
  // variedad de RECURSOS (no de formatos: cinco tarjetas distintas siguen siendo «texto»): ≥ 3 distintos sin contar el cta y a lo más 1 escena de texto
  const clases = g.escenas.map(e => recursoEscenaDe(e)), sinCta = clases.filter(x => x !== "cta"), nTexto = sinCta.filter(x => x === "texto").length, nDist = new Set(sinCta).size;
  m.recursos = { lista: clases, distintos: nDist, texto: nTexto };
  if (sinCta.length >= 3 && !sinCta.every(x => x === "personajes")) R("variedad-recursos", nDist >= Math.min(VARIEDAD_MIN, sinCta.length) && nTexto <= TEXTO_MAX, `${nDist} recurso(s) distinto(s) (${clases.join(" → ")}); escenas de texto: ${nTexto} (mínimo ${VARIEDAD_MIN} recursos distintos y a lo más ${TEXTO_MAX} de texto además del cta)${nDist < VARIEDAD_MIN || nTexto > TEXTO_MAX ? ": el Director de arte cambia las de texto por personajes, 3D, simulación, clip o mundo" : ""}`, true);       // AVISO (restricción blanda): la técnica por escena la decide el Director de arte desde la historia (cadena de directores); un video todo animado por código es legítimo hoy
  R("golpes", fueraDeRango.length <= Math.floor(golpes.length * 0.25), `${golpes.length} golpes de ${m.golpes.min} a ${m.golpes.max} s (media ${m.golpes.media}); fuera de rango: ${fueraDeRango.length}`);
  // «formatos»: con escenas «historia» se cuentan sus encuadres + los planos MEDIDOS dentro de las escenas animadas por código (cada corte medido es un
  // encuadre más); sin escenas «historia» (aunque el guion arrastre la sección `historia`, como el montaje de la producción) rige la variedad de formatos
  const planosHistoria = new Set(comp.escenas.flatMap(e => e.h?.cam.map(c => c.tipo) ?? [])), hayHistoria = comp.escenas.some(e => e.formato === "historia");
  const planosSim = comp.escenas.reduce((a, e) => { const cs = e.formato === "simulacion" ? cortesMedidos(e.datos, e.dur) : []; return a + (cs.length ? cs.length + 1 : 0); }, 0);
  R("formatos", hayHistoria ? planosHistoria.size + planosSim >= 2 : m.formatos.distintos >= Math.min(3, m.escenas), hayHistoria ? `${planosHistoria.size} encuadres distintos en la historia${planosSim ? ` + ${planosSim} plano(s) medidos en escenas animadas` : ""} (mínimo 2); ${m.formatos.distintos} formato(s)` : `${m.formatos.distintos} formato(s) distinto(s)${planosSim ? `; ${planosSim} plano(s) medidos dentro de las escenas animadas` : ""}`);
  reglaComposicionHoja(g, m, R);
  R("presencia", imagen + personaje + piezas > 0 || m.escenas < 3, `imagen ${imagen} · personaje ${personaje} · piezas de prueba ${piezas}`);
  R("texto-cortado", cortado.length === 0, cortado.length ? `texto cortado por el borde u oculto tras otra pieza: ${cortado.slice(0, 4).join(" | ")}` : "ningún texto cortado ni tapado");
  R("texto-sobre-cara", sobreCara.length === 0, sobreCara.length ? `texto encima de la cara de un personaje: ${sobreCara.slice(0, 4).join(" | ")}` : "ningún texto sobre una cara");
  R("cara-tapada", caraTapada.length === 0, caraTapada.length ? `cara tapada por un objeto o pieza dibujada delante: ${caraTapada.slice(0, 4).join(" | ")}` : "ninguna cara tapada");
  // lo que el animador dibuja bajo la franja lo RECORTA el host (no se ve): se mide y se dice, pero no reprueba; sí reprueba un personaje que baja a la franja
  R("subtitulo-libre", enSub.length === 0, enSub.length ? `contenido de escena dentro de la franja del subtítulo: ${enSub.slice(0, 4).join(" | ")}` : invade.length ? `la franja del subtítulo queda libre de personajes y piezas (el motor recorta dibujo que baja a ella: ${invade.slice(0, 4).join(" | ")})` : "la franja del subtítulo queda libre (personajes y piezas sobre el piso)");
  R("zona-segura", fuera.length === 0, fuera.length ? `texto fuera de la zona segura: ${fuera.slice(0, 4).join(" | ")}` : "todo el texto dentro de la zona segura");
  R("subtitulo-solapado", solapa.length === 0, solapa.length ? `texto de la escena tapado por el subtítulo: ${solapa.slice(0, 4).join(" | ")} (el contenido debe componerse por encima de la franja de subtítulos: menos texto, o sin repetir lo que dice la voz)` : "ningún texto de escena bajo el subtítulo");
  R("contraste", bajo.length === 0, bajo.length ? `texto con poco contraste contra lo que tiene detrás: ${bajo.slice(0, 4).join(" | ")}` : "contraste de texto suficiente");
  R("personajes-superpuestos", sup.length === 0, sup.length ? `personajes encimados: ${sup.join(", ")}` : "ningún personaje encimado");
  R("personajes-cortados", cor.length === 0, cor.length ? `personajes cortados por el borde: ${cor.join(", ")}` : "ningún personaje cortado");
  if (m.peso) R("peso", m.peso.mbitPorSeg >= MBIT_MIN * 0.3 && m.peso.mbitPorSeg <= MBIT_MAX, `${m.peso.mbitPorSeg} Mbit/s (${m.peso.mbCada5s} MB cada 5 s)`);
  if (o.audio) reglasDeAudio(m, g, comp, o.audio, R);
  for (const r of reglasRevisionKit(g, comp.voces, o.audio?.medida)) R(r.id, r.ok, r.detalle, r.aviso);       // de animate/review.mjs: voz-densa y silencio-antes-del-golpe
  m.ok = fallasDe(m).length === 0;
  m.resumen = [`HOJA DE CONTACTO (${m.duracion} s, ${m.escenas} escenas): ${m.ok ? "todas las reglas medidas pasan" : "FALLAN: " + fallasDe(m).map(r => r.id).join(", ")}`, ...m.reglas.map(r => `- ${marcaDe(r)} ${r.id}: ${r.detalle}`)].join("\n");
  return m;
}

/** Movimiento mínimo del gancho (escena 1 animada por código): fracción de instantes que se mueven de verdad. */
export const GANCHO_MOV_MIN = 0.6;
/**
 * «composicion» (2026-11-22) para escenas animadas por código: la caja midió su código (función pura de t) — tercios, piezas cortadas contra el borde
 * fuera de las franjas de texto — y la página mide el movimiento real del gancho (escena 1 ≥ 60 %). Las tarjetas y las «historia» no entran.
 */
function reglaComposicionHoja(g: Guion, m: MetricasVideo, R: (id: string, ok: boolean, detalle: string, aviso?: boolean) => void): void {
  type Med = { fuente?: string; ok?: boolean; detalle?: string; movimientoInicio?: number };
  const sims = g.escenas.map((e, i) => ({ n: i + 1, e, md: (e.datos as { medida?: Med } | undefined)?.medida })).filter(x => x.e.formato === "simulacion" && x.md?.fuente === "caja");
  if (!sims.length) return;
  const malas = sims.filter(x => x.md!.ok === false).map(x => `escena ${x.n}: ${String(x.md!.detalle ?? "").slice(0, 220)}`);
  const s1 = g.escenas[0]?.formato === "simulacion" ? sims.find(x => x.n === 1) : undefined;
  const pag = m.movimiento?.escenas.find(e => e.escena === 1)?.real, gancho = s1 ? (typeof pag === "number" ? pag : s1.md!.movimientoInicio) : undefined;
  const ganchoMal = typeof gancho === "number" && gancho < GANCHO_MOV_MIN;
  R("composicion", !malas.length && !ganchoMal, [`${sims.length} escena(s) animada(s) medidas`, ...(typeof gancho === "number" ? [`gancho con movimiento real ${Math.round(gancho * 100)} % (mínimo ${Math.round(GANCHO_MOV_MIN * 100)} %)`] : []), ...(malas.length ? [`FALLAN ${malas.join(" | ")}`] : ["reparto por tercios y sin piezas cortadas contra el borde"])].join(" · ") + (malas.length || ganchoMal ? ": el animador recompone (llena los tercios, mete las piezas enteras, mueve el gancho desde el primer cuadro)" : ""));
}

/** Umbrales de la regla «movimiento-real» (los mismos que usa la página: media/video/pradera-analisis.js). */
export const MOVIMIENTO = (ANALISIS as unknown as { MOV: { umbral: number; activoMin: number; maxSoloCamara: number; maxPctTiempo: number } }).MOV;
/** Texto de la regla: por escena, qué parte del tiempo algo se mueve de verdad; si falla, cuáles solo tienen cámara o fondo y quién lo corrige. */
export function detalleMovimiento(mv: MovimientoReal): string {
  const por = mv.escenas.map(e => `${e.escena} ${e.formato} ${Math.round(e.real * 100)} %`).join(" · ");
  if (mv.ok) return `algo se mueve de verdad (descontada la cámara) en cada escena: ${por}`;
  const solo = mv.escenas.filter(e => mv.soloCamara.includes(e.escena)).map(e => `${e.escena} (${e.formato}, ${Math.round(e.real * 100)} %)`).join(", ");
  return `escena(s) ${solo} solo tienen movimiento de cámara o fondo: ${mv.pctTiempo} % del video (máximo ${MOVIMIENTO.maxSoloCamara} escena y ${MOVIMIENTO.maxPctTiempo} %). Director de arte: dale a cada una un sujeto que actúe («accion») para que el animador la anime · por escena: ${por}`;
}

/** Mide el audio del video final y agrega las reglas `sync`, `sfx-faltante`, `lufs` y `duck`. Sin calibrar (AUDIO_CALIBRADO) fallan como aviso. */
function reglasDeAudio(m: MetricasVideo, g: Guion, comp: ReturnType<typeof compilarGuion>, a: AudioEntrada, R: (id: string, ok: boolean, detalle: string, aviso?: boolean) => void): void {
  const avisos: string[] = [], aviso = !AUDIO_CALIBRADO;
  const cortes = comp.escenas.slice(1).map(e => e.ini).filter(t => Number.isFinite(t) && t > 0);
  const sy = cortes.length && a.medida.golpes.length ? sincronia(a.medida, cortes, SYNC_TOL_MS) : null;
  if (sy?.aviso) avisos.push(sy.aviso);
  const poco = !!sy && sy.coincidenciaAlAzar >= 60;                 // con tantos golpes cualquier corte «acierta»: el porcentaje no dice nada
  const au: MetricasAudio = { sync: { cortes: cortes.length, dentro80: sy?.dentro80 ?? 0, mediana_ms: sy?.mediana_ms ?? null, golpes: a.medida.golpes.length, coincidenciaAlAzar: sy?.coincidenciaAlAzar ?? 0 }, lufs: a.medida.volumen.integrado, pico: a.medida.volumen.pico ?? null, sfxFaltantes: [], sfxPlanificados: 0, avisos };
  m.audio = au;
  if (!sy) R("sync", true, cortes.length ? "sin golpes detectados en el audio: no hay contra qué comparar los cortes" : "una sola escena: no hay cortes que comparar", true);
  else R("sync", sy.dentro80 >= SYNC_MIN_PCT && (sy.mediana_ms ?? 0) <= SYNC_MEDIANA_MAX_MS, `${sy.dentro80} % de ${cortes.length} corte(s) dentro de ±${SYNC_TOL_MS} ms de un golpe, mediana ${sy.mediana_ms} ms (mínimo ${SYNC_MIN_PCT} %, mediana máx ${SYNC_MEDIANA_MAX_MS} ms)${poco ? "; con tantos golpes el dato dice poco" : ""}`, aviso || poco);
  // sfx-faltante: escena con acción física (su voz o sus golpes nombran un impacto o movimiento) y sin efecto planificado en audio.sonido ni un audio.efectos dentro de la escena
  const planificadas = new Set((g.audio?.sonido ?? []).map(x => x.escena));
  comp.escenas.forEach((e, i) => { if ((g.audio?.efectos ?? []).some(x => x.at >= e.ini && x.at < e.ini + e.dur)) planificadas.add(i + 1); });
  const conAccion = escenasConAccion(comp.escenas), faltan = conAccion.filter(n => !planificadas.has(n));
  au.sfxFaltantes = faltan; au.sfxPlanificados = (g.audio?.sonido?.length ?? 0) + (g.audio?.efectos?.length ?? 0);
  R("sfx-faltante", faltan.length === 0, faltan.length ? `escena(s) ${faltan.join(", ")} con acción física y sin efecto planificado (audio.sonido)` : `${conAccion.length} escena(s) con acción física, todas con efecto planificado`, aviso);
  const lufs = a.medida.volumen.integrado;
  if (lufs !== null && /lufs/i.test(a.medida.volumen.unidad ?? "LUFS")) R("lufs", Math.abs(lufs - LUFS_OBJETIVO) <= LUFS_TOL && (au.pico === null || au.pico <= PICO_MAX_DB), `${lufs} LUFS integrado, pico ${au.pico ?? "?"} (objetivo ${LUFS_OBJETIVO} ±${LUFS_TOL} LUFS, pico ≤ ${PICO_MAX_DB}; estándar de streaming, no confirmado por TikTok ni Reels)`, aviso);
  const v = a.voz?.volumen.integrado, mu = a.musica?.volumen.integrado;
  if (typeof v === "number" && typeof mu === "number") { au.vozSobreMusicaDb = Math.round((v - mu) * 10) / 10; R("duck", au.vozSobreMusicaDb >= DUCK_MIN_DB, `la voz suena ${au.vozSobreMusicaDb} dB sobre la música (mínimo ${DUCK_MIN_DB} dB)`, aviso); }
  else avisos.push("duck no medido: hacen falta la voz y la música por separado.");
}

export interface HojaResultado { hoja: string | null; metricas: MetricasVideo }
/**
 * Dibuja el guion en Chrome o Edge (sin red, sin GPU), escribe la hoja de contacto y mide el video. `archivo` = ruta del JPG de la hoja.
 * `bytes` = peso del MP4 ya renderizado (para el peso por segundo). Devuelve las métricas aunque no se pida hoja.
 */
export async function hojaDeContacto(g: Guion, o: { audio?: AudioEntrada; archivo?: string; bytes?: number; n?: number; cols?: number; ancho?: number; vozSeg?: number[]; browser?: string; assetsDir?: string; cat?: Catalogo; muestras?: number; /** Clips animados por imagen (p. ej. una escena Remotion): se miden moviéndose. */ clips?: Record<string, { fps?: number; frames?: string[] }> } = {}): Promise<HojaResultado> {
  const cat = o.cat ?? catalogo(o.assetsDir);
  const archivo = o.archivo ? path.resolve(o.archivo) : undefined;
  const r = await probeGuiones([{ guion: g, times: [], analisis: { muestras: o.muestras ?? 36 }, ...(archivo ? { hoja: { archivo, n: o.n ?? 12, cols: o.cols ?? 4, ancho: o.ancho ?? 270 } } : {}), ...(o.vozSeg ? { vozSeg: o.vozSeg } : {}), ...(o.clips ? { clips: o.clips } : {}) }], { browser: o.browser, assetsDir: o.assetsDir });
  const res = r.results[0];
  if (!res.ok || !res.analisis) throw new Error("No pude medir el video: " + (res.error ?? "sin resultado"));
  return { hoja: archivo && fs.existsSync(archivo) ? archivo : null, metricas: armarMetricas(g, res.analisis, { cat, vozSeg: o.vozSeg, ...(o.audio ? { audio: o.audio } : {}), ...(o.bytes !== undefined ? { bytes: o.bytes } : {}) }) };
}
