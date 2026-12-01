/**
 * AUDIO DE LA PRODUCCIÓN (2026-11-22): el montaje de `producir()` usa lo MISMO que ya usan las tarjetas de Homura (ElevenLabs música y SFX, plan de sonido `audio.sonido`,
 * mezcla con duck y loudnorm), pero alimentado por el Director de sonido de la biblia (`b.sonido`): partitura (descripción + curva de energía por escena), un efecto por acción
 * y el casting de voces. Módulo PURO y con dependencias inyectadas (`AudioProduccion`): el motor (engine.ts) pone las reales (conexión de ElevenLabs, caché, disco) y las
 * pruebas ponen dobles. Nunca frena el video: lo que falla queda como aviso y el montaje sigue sin eso (sin voz = subtítulos; sin música = la procedural de la página).
 */
import type { Guion, Musica } from "../guion";
import { compilarGuion } from "../guion";
import { sinRotuloDeHablante } from "../historia";
import { ACCION_FISICA, esInglesSonido, type EfectoPlan, type SeccionMusica } from "../sonido";
import type { SeccionMusical } from "../partitura";
import type { Biblia, EscenaBiblia, Secciones } from "./biblia";
import type { PersonajeBib } from "./biblioteca";
import { archivoDePista, atribucionPara, DURACION_MIN_BUCLE_S, elegirPista, type IndiceMusica, type PistaMusica } from "./bibliotecaMusica";
import * as fs from "node:fs";

/** Una línea de voz con el personaje que la dice y SU voz (id de la voz de ElevenLabs guardado en la pieza de biblioteca; vacío = la voz por defecto de la conexión). */
export interface LineaVoz { escena: number; beat: EscenaBiblia["beat"]; quien: string; nombre: string; texto: string; voz?: string; casting?: string }
const actuacionLiz: Readonly<Record<EscenaBiblia["beat"], string>> = {
  gancho: "excited", desarrollo: "curious", giro: "excited", cierre: "thoughtful",
};
export function vozLiz(texto: string, beat: EscenaBiblia["beat"]): string {
  return `[${actuacionLiz[beat] ?? actuacionLiz.desarrollo}] ${texto}`;
}
/** `sintetizadas`/`reutilizadas`: con caché por línea (voice.ts), cuántas líneas se pagaron y cuántas se reutilizaron en esta llamada. */
export interface RespuestaVoz { archivos: string[]; duraciones: number[]; sintetizadas?: number; reutilizadas?: number }
export interface EfectoMezcla { archivo: string; at: number; ganancia?: number }
export interface SfxUsadoAudio { prompt: string; archivo: string; escena: number; at: number; capa?: string; licencia?: string; reutilizado?: boolean }
export interface PartituraProduccion { chunks: SeccionMusical[]; segundos: number }
export interface AudioProduccion {
  omitirMusicaProcedural?: boolean;
  /** Biblioteca de música con licencia (bibliotecaMusica.ts): si está, la música de fondo se ELIGE de ahí; sin pista usable (índice vacío, ninguna calza, archivo ausente) sigue el comportamiento de antes y queda un aviso. `semilla` (p. ej. runId) solo varía el desempate. */
  bibliotecaMusica?: { indice: IndiceMusica; dir: string; semilla?: string; /** El mismo medidor de la música generada: la pista de biblioteca queda `DUCK_OBJETIVO_DB` bajo la voz medida (`gananciaMusicaMedida`); sin él, `GANANCIA_MUSICA`. */ medidor?: MedidorAudio };
  /** Una línea por escena, cada una con la voz de su personaje. Sin esto (ni `voz` clásica) el video va mudo con subtítulos. */
  voz?(lineas: LineaVoz[]): Promise<RespuestaVoz | undefined>;
  /** Compone la música instrumental según la partitura (una sección por tramo de energía) y devuelve el archivo. */
  /** `voz`: los audios de las voces ya sintetizadas (para medir su nivel). Si devuelve `ganancia`, esa es la de la música en la mezcla; si no, GANANCIA_MUSICA. */
  musica?(p: { partitura: PartituraProduccion; descripcion: string; voz: string[] }): Promise<{ archivo: string; reutilizada?: boolean; ganancia?: number } | undefined>;
  /** Genera (o reutiliza de la caché) los efectos del plan, uno por acción, ubicados en su momento. */
  /** `voz`: los audios de las voces ya sintetizadas (para dejar cada efecto a su nivel respecto de la voz). */
  sfx?(p: { sonido: EfectoPlan[]; escenas: Array<{ ini: number; dur: number }>; voz: string[] }): Promise<{ efectos: EfectoMezcla[]; usados: SfxUsadoAudio[]; avisos: string[] } | undefined>;
}
export interface ResultadoAudio {
  /** Lo que se le suma a `guion.audio` (música con archivo y secciones, plan de sonido, efectos con su `at`). */
  audio: NonNullable<Guion["audio"]>;
  voz?: RespuestaVoz; pistas: { voz: string[]; musica?: string }; /** La pista de la biblioteca de música que se usó (sin ella: música compuesta o procedural). */ pistaBiblioteca?: { id: string; titulo: string; atribucion: string };
  usados: SfxUsadoAudio[]; creditos: string[]; avisos: string[];
}

/** Ganancia de la música sin medir: corrida real (2026-11-22) con 0,3 dejó la voz solo 3,7 dB sobre la música (la regla `duck` pide 8): 0,16 deja ~9 dB. El motor la afina midiendo la voz y la música. */
export const GANANCIA_MUSICA = 0.16, DUCK_OBJETIVO_DB = 10;
/** Ganancia lineal que deja la música `objetivoDb` por debajo de la voz, dados los niveles integrados de ambas (LUFS) y la música a ganancia 1. Acotada a 0,04–0,5. */
export function gananciaDeMusica(vozLufs: number | null | undefined, musicaLufs: number | null | undefined, objetivoDb = DUCK_OBJETIVO_DB): number {
  if (typeof vozLufs !== "number" || typeof musicaLufs !== "number" || !Number.isFinite(vozLufs) || !Number.isFinite(musicaLufs)) return GANANCIA_MUSICA;
  return Math.min(0.5, Math.max(0.04, Math.round(10 ** ((vozLufs - objetivoDb - musicaLufs) / 20) * 1000) / 1000));
}
const redondeo = (n: number, d = 1000) => Math.round(n * d) / d;
const SIN_ACENTOS = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** La voz de cada línea: la de la pieza de biblioteca del personaje que la dice (`voz.voz`); sin pieza o sin voz asignada queda vacía (la voz por defecto de la conexión). */
export function lineasDeVoz(b: Biblia & Secciones, biblioteca?: Map<string, PersonajeBib>): LineaVoz[] {
  const nombre = (id: string) => (id === "narrador" ? "Narrador" : b.historia.reparto.find(m => m.id === id)?.nombre ?? id);
  return b.escenas.escenas.map(e => {
    const pa = b.arte.personajes.find(p => p.id === e.voz.quien), pieza = pa?.biblioteca ? biblioteca?.get(pa.biblioteca) : undefined, casting = b.sonido.voces.find(v => v.quien === e.voz.quien)?.casting;
    return { escena: e.n, beat: e.beat, quien: e.voz.quien, nombre: nombre(e.voz.quien), texto: sinRotuloDeHablante(e.voz.texto, [nombre(e.voz.quien)]), ...(pieza?.voz?.voz ? { voz: pieza.voz.voz } : {}), ...(casting ? { casting } : {}) };
  });
}

/** Capa de un efecto según lo que dice el Director: pasos y roces = FOL, ambientes continuos = AMB, el resto golpes puntuales (SFX). */
export function capaDeSonido(accion: string, sonido: string): EfectoPlan["capa"] {
  const t = SIN_ACENTOS(`${accion} ${sonido}`).toLowerCase();
  return /\b(paso|pasos|camin\w*|corr\w*|roce\w*|arrastr\w*|pisad\w*)\b/.test(t) ? "FOL" : /\b(ambient\w*|fondo|zumbido|murmullo|fluorescente|ruido de fondo|lluvia)\b/.test(t) ? "AMB" : "SFX";
}
/** Segundo (global) de la acción de una escena: el primer golpe del animatic que nombra una acción física; si no hay, un respiro después de que empieza. */
function momentoDeAccion(esc: { ini: number; dur: number; golpes?: Array<{ de: number; que?: unknown }> }): number {
  const g = (esc.golpes ?? []).find(x => ACCION_FISICA.test(String(x.que ?? "")));
  return redondeo(Math.min(esc.ini + esc.dur - 0.2, esc.ini + (g ? g.de : 0.3)));
}
/** Diccionario de respaldo (español → inglés) para los efectos que el Director no describió en inglés: el plan `audio.sonido` EXIGE inglés corto (lo valida el guion). */
const FUENTES_EN: Array<[RegExp, string, string]> = [
  [/registradora|caja registradora/, "cash register", "metal"], [/cajon/, "wooden drawer", "wood"], [/puerta/, "door", "wood"], [/cuaderno|libro|hoja|papel|boleta/, "paper notebook", "paper"], [/caja|cajas|carton/, "cardboard box", "cardboard"],
  [/lata|latas|conserva/, "tin cans", "metal"], [/botella|vidrio|frasco/, "glass bottle", "glass"], [/bolsa/, "plastic bag", "plastic"], [/moneda|monedas|vuelto/, "coins", "metal"], [/celular|telefono|notificacion|mensaje|pantalla/, "phone", "plastic"],
  [/campan/, "shop doorbell", "metal"], [/fluoresc|zumb|ampolleta/, "fluorescent light", "air"], [/aplaus|palma/, "hands", "air"], [/risa|rie|carcaj/, "laughter", "air"], [/zapatill|pasos|paso|camin|pisad/, "shoes", "wood floor"],
  [/estante|repisa/, "wooden shelf", "wood"], [/mostrador/, "wooden counter", "wood"], [/balanza|pesa/, "scale", "metal"], [/refrigerador|vitrina/, "fridge", "metal"], [/cinta|rollo|impresora|ticket/, "receipt printer", "paper"],
];
const ACCIONES_EN: Array<[RegExp, string]> = [[/abre|abri|desliza/, "opening"], [/cierra|cerr/, "closing"], [/cae|caen|cay|tira|lanza/, "falling"], [/camin|paso|pisa/, "walking"], [/salta|rebot|brinc/, "jumping"], [/golpe|choc|impact|patea|rompe/, "hitting"], [/suena|timbr|tintine|pita/, "ringing"], [/aplaud|celebr/, "clapping"], [/ri[eé]|risa/, "laughing"], [/imprim|sale/, "printing"], [/arrastr/, "dragging"]];
/** Descripción en inglés de un efecto: la que dio el Director (`en`) o, si no, la que sale del diccionario con lo que dicen su acción y su sonido; siempre pasa la validación de `audio.sonido`. */
export function efectoEnIngles(x: { accion: string; sonido: string; en?: string }, capa: EfectoPlan["capa"]): { fuente: string; material: string; accion: string } {
  if (x.en && esInglesSonido(x.en)) return { fuente: x.en.slice(0, 60), material: "everyday objects", accion: capa === "AMB" ? "steady loop" : capa === "FOL" ? "movement" : "single hit" };
  const t = SIN_ACENTOS(`${x.sonido} ${x.accion}`).toLowerCase(), f = FUENTES_EN.find(([re]) => re.test(t)), a = ACCIONES_EN.find(([re]) => re.test(t));
  return { fuente: f?.[1] ?? "small object", material: f?.[2] ?? "everyday objects", accion: a?.[1] ?? (capa === "FOL" ? "walking" : capa === "AMB" ? "humming" : "hitting") };
}
/** El plan de sonido (`audio.sonido`) que sale de los efectos del Director de sonido: uno por acción, con `at` en el momento de la acción de SU escena. */
export function planSonido(b: Biblia & Secciones, escenas: Array<{ ini: number; dur: number; golpes?: Array<{ de: number; que?: unknown }> }>): EfectoPlan[] {
  return b.sonido.sfx.filter(x => escenas[x.escena - 1]).map(x => {
    const capa = capaDeSonido(x.accion, x.sonido), esc = escenas[x.escena - 1];
    const en = efectoEnIngles(x, capa);
    return { escena: x.escena, capa, fuente: en.fuente, material: en.material, accion: en.accion, espacio: "small grocery store", distancia: "mid", intensidad: capa === "SFX" ? "medium" : "soft",
      nivel_voz_db: capa === "AMB" ? -22 : capa === "FOL" ? -14 : -8, at: capa === "AMB" ? esc.ini : momentoDeAccion(esc), ...(capa === "AMB" ? { loop: true } : {}) } as EfectoPlan;
  });
}

/**
 * Un golpe suave en cada corte de escena (desde la 2.ª): la regla `sync` de la hoja mide qué parte de los cortes cae dentro de ±80 ms de un golpe del audio, y los efectos por acción
 * no caen en los cortes (corrida real 2026-11-22: 0 % de 2 cortes, mediana 280 ms). Es el recurso de montaje de siempre: se corta sobre el sonido.
 */
export function transicionesDeSonido(escenas: Array<{ ini: number; dur: number }>): EfectoPlan[] {
  return escenas.slice(1).map((e, i) => ({ escena: i + 2, capa: "SFX" as const, fuente: "soft thud", material: "wooden counter", accion: "scene change", espacio: "small grocery store", distancia: "close" as const, intensidad: "soft" as const, nivel_voz_db: -6, at: redondeo(e.ini + 0.04) }));      // el golpe un pelo DESPUÉS del corte, como se monta (la medición del golpe en la mezcla cae ~70 ms antes de su posición teórica)
}
/**
 * Mezcla real de los efectos: (1) el GOLPE del efecto (su primer transitorio fuerte, no el inicio del archivo) cae en el momento de la acción o del corte (los efectos de ElevenLabs traen
 * ~0,3-0,9 s antes del golpe; la regla `sync` lo medía lejos del corte) y (2) la ganancia se calcula con la sonoridad MEDIDA del archivo para dejarlo a `nivel_voz_db` de la voz
 * (los archivos de efectos llegan entre −20 y −32 LUFS: con una ganancia fija «−12 dB» quedaban inaudibles y sin golpe detectable). `medir(archivo)` la pone el motor.
 */
export interface MedidaEfecto { golpe?: number; lufs?: number | null }
/** El primer golpe FUERTE de un efecto medido (≥ 60 % del más fuerte): ignora el chasquido previo; undefined si no hay golpes. */
export function primerGolpeFuerte(m: { golpes: number[]; golpesFuerza?: number[] }): number | undefined {
  if (!m.golpes.length) return undefined;
  const f = m.golpesFuerza ?? [], max = Math.max(...m.golpes.map((_, i) => f[i] ?? 0.5)), i = m.golpes.findIndex((_, k) => (f[k] ?? 0.5) >= 0.6 * max);
  return m.golpes[Math.max(0, i)];
}
export async function mezclarEfectos(efectos: EfectoMezcla[], niveles: Array<number | undefined>, medir: (archivo: string) => Promise<MedidaEfecto | undefined>, vozLufs: number | null | undefined, tope = 1): Promise<EfectoMezcla[]> {
  const out: EfectoMezcla[] = [];
  for (let i = 0; i < efectos.length; i++) {
    const e = efectos[i]; let m: MedidaEfecto | undefined; try { m = await medir(e.archivo); } catch { m = undefined; }
    let r = e; const nivel = niveles[i];
    if (typeof m?.golpe === "number" && m.golpe > 0.03) r = { ...r, at: redondeo(Math.max(0, r.at - Math.min(tope, m.golpe))) };
    if (typeof m?.lufs === "number" && typeof vozLufs === "number" && typeof nivel === "number" && Number.isFinite(m.lufs) && Number.isFinite(vozLufs)) r = { ...r, ganancia: Math.min(4, Math.max(0.02, redondeo(10 ** ((vozLufs + nivel - m.lufs) / 20)))) };
    out.push(r);
  }
  return out;
}
/**
 * MEZCLA MEDIDA, una sola pieza (2026-11-22): la usan la producción (`producir`) y la tarjeta «video» (v1 del flujo de Homura). `nivel` = sonoridad integrada (LUFS) de las pistas
 * juntas (cada una con su ganancia); `efecto` = golpe y sonoridad de un archivo de efecto. Las pone el motor (oído real) y las pruebas ponen dobles.
 */
export interface MedidorAudio { nivel(pistas: Array<{ file: string; gain?: number }>): Promise<number | undefined>; efecto(archivo: string): Promise<MedidaEfecto | undefined> }
/** Ganancia de la música que la deja `DUCK_OBJETIVO_DB` bajo la voz según lo MEDIDO; `undefined` si no se pudo medir nada (quien llama usa su ganancia por defecto). Sin voz no hay contra qué medir. */
export async function gananciaMusicaMedida(m: MedidorAudio, voz: string[], musica: string, objetivoDb = DUCK_OBJETIVO_DB): Promise<number | undefined> {
  if (!voz.length) return undefined;
  try { return gananciaDeMusica(await m.nivel(voz.map(file => ({ file }))), await m.nivel([{ file: musica }]), objetivoDb); } catch { return undefined; }
}
/** Efectos a su nivel respecto de la voz y con el GOLPE (no el inicio del archivo) en la acción o el corte: `mezclarEfectos` con la voz medida. */
export async function efectosMedidos(m: MedidorAudio, efectos: EfectoMezcla[], niveles: Array<number | undefined>, voz: string[]): Promise<EfectoMezcla[]> {
  const vz = voz.length ? await m.nivel(voz.map(file => ({ file }))).catch(() => undefined) : undefined;
  return mezclarEfectos(efectos, niveles, f => m.efecto(f), vz);
}
const ESTILO_ENERGIA: Record<"baja" | "media" | "alta", string[]> = { baja: ["sparse", "gentle", "slow", "calm"], media: ["steady groove", "warm", "mid-tempo"], alta: ["driving", "bright", "building", "uptempo"] };
/** Secciones de música por tramos de energía: escenas seguidas con la misma energía son UNA sección (la curva del Director, con sus tiempos reales). */
export function seccionesDeMusica(b: Biblia & Secciones, escenas: Array<{ ini: number; dur: number }>): SeccionMusica[] {
  const out: SeccionMusica[] = [];
  b.sonido.musica.curva.slice().sort((x, y) => x.escena - y.escena).forEach(c => {
    const e = escenas[c.escena - 1]; if (!e) return;
    const ult = out[out.length - 1];
    if (ult && ult.energia === c.energia && Math.abs(ult.a - e.ini) < 0.05) ult.a = redondeo(e.ini + e.dur); else out.push({ de: redondeo(e.ini), a: redondeo(e.ini + e.dur), energia: c.energia });
  });
  return out;
}
/** La partitura para ElevenLabs Music v2: una sección por tramo de energía (3-120 s), instrumental y sin voces; la última se alarga para cubrir todo el video. */
/** Milisegundos de música compuesta de más tras el último cuadro (la cola se funde en la mezcla: pradera-audio.js, PA.COLA_MUSICA). */
export const MARGEN_COLA_MUSICA_MS = 800;
export function partituraDeBiblia(b: Biblia & Secciones, escenas: Array<{ ini: number; dur: number }>, total: number): PartituraProduccion {
  const secs = seccionesDeMusica(b, escenas), genero = String(b.sonido.musica.genero);
  const descripcion = b.sonido.musica.descripcion.trim().slice(0, 300);
  const indicaciones = descripcion.match(/.{1,180}(?:\s+|$)|.{1,180}/gu)?.map(texto => texto.trim()).filter(Boolean) ?? [];
  const trozos = (secs.length ? secs : [{ de: 0, a: total, energia: "media" as const }]).map(s => ({ ms: Math.round((s.a - s.de) * 1000), energia: s.energia }));
  const fusion: Array<{ ms: number; energia: "baja" | "media" | "alta" }> = [];
  for (const t of trozos) { if (t.ms < 3000 && fusion.length) fusion[fusion.length - 1].ms += t.ms; else fusion.push({ ...t }); }
  if (fusion.length && fusion[0].ms < 3000) fusion[0].ms = 3000;
  // la pista se compone un poco MÁS larga que el video (MARGEN_COLA_MUSICA_MS): su final propio nunca cae antes del último cuadro; el fundido lo hace la mezcla
  const suma = fusion.reduce((a, x) => a + x.ms, 0), falta = Math.round(total * 1000) + MARGEN_COLA_MUSICA_MS - suma;
  if (fusion.length && falta > 0) fusion[fusion.length - 1].ms += falta;
  const editorial = b.serie === "homura-noticias";
  const gancho = editorial ? "Immediate instrumental motif; keep a steady cinematic pulse under narration, vary texture at reveals, keep the midrange open." : "";
  const chunks: SeccionMusical[] = fusion.flatMap(f => {
    const partes = Math.max(1, Math.ceil(f.ms / 120000));
    return Array.from({ length: partes }, () => ({
      text: "[Instrumental]",
      duration_ms: Math.max(3000, Math.round(f.ms / partes)),
      positive_styles: [genero, "instrumental", ...indicaciones, ...(gancho ? [gancho] : []), ...ESTILO_ENERGIA[f.energia]],
      negative_styles: ["vocals", "lyrics", "spoken word", ...(editorial ? ["chiptune", "long intro", "abrupt breaks"] : [])],
      context_adherence: "high" as const,
    }));
  });
  return { chunks, segundos: redondeo(chunks.reduce((a, c) => a + c.duration_ms, 0) / 1000, 10) };
}

/** Créditos de audio para el texto de publicación: lo generado con IA y lo de bibliotecas con licencia que pida atribución. */
export function creditosDeAudio(o: { musica?: boolean; pistaBiblioteca?: PistaMusica; usados: SfxUsadoAudio[]; voces: string[] }): string[] {
  const c: string[] = [];
  if (o.voces.length) c.push(`Voces: ${[...new Set(o.voces)].join(", ")} (ElevenLabs, voces sintéticas).`);
  if (o.pistaBiblioteca) { const a = atribucionPara(o.pistaBiblioteca); c.push(a ? `${a}.` : `Música: «${o.pistaBiblioteca.titulo}» (biblioteca de música con licencia ${o.pistaBiblioteca.licencia}).`); }
  else if (o.musica) c.push("Música instrumental compuesta con ElevenLabs Music.");
  const prop = o.usados.filter(u => !u.licencia || /elevenlabs/i.test(u.licencia)).length, ajenos = o.usados.filter(u => u.licencia && !/elevenlabs/i.test(u.licencia));
  if (prop) c.push(`${prop} efecto(s) de sonido generados con ElevenLabs.`);
  for (const a of ajenos) c.push(`Efecto «${a.prompt.slice(0, 50)}»: ${a.licencia}.`);
  return c;
}

/**
 * Prepara el audio del video final: voces por personaje → tiempos reales → música según la partitura y efectos por acción. Devuelve lo que se suma a `guion.audio`.
 * `voces` (clásica, una voz para todo) solo se usa si no hay `audio.voz`; los laboratorios y las pruebas viejas la siguen usando.
 */
/**
 * Memoria de la música entre las llamadas de una misma producción (cada corrección de un director vuelve a pasar por `prepararAudio`): la música se compone de nuevo SOLO si la
 * partitura cambió de verdad (otro texto, estilos o cantidad de secciones, o un video más de 1 s más largo que la música ya compuesta); un ajuste de unas décimas por una línea de voz corregida
 * reutiliza el archivo. `compuestas`/`reutilizadas` cuentan lo que se pagó y lo que no.
 */
export interface MemoMusica { clave?: string; segundos?: number; archivo?: string; ganancia?: number; compuestas: number; reutilizadas: number }
/** Cuánto puede quedar la música MÁS LARGA que el video (se recorta sola) y cuánto MÁS CORTA (el último segundo sin música) antes de pagar una composición nueva. */
export const TOLERANCIA_MUSICA_S = 3, TOLERANCIA_MAS_LARGO_S = 1;
const ANIMO_DE_ENERGIA: Record<"baja" | "media" | "alta", string[]> = { baja: ["tranquilo", "calma", "suave"], media: ["neutro", "alegre", "calido"], alta: ["epico", "energico", "alegre"] };
/** Pedido a la biblioteca desde la partitura del Director: ánimo de la energía que más dura (más el género) y una duración mínima que cubra el video (con la tolerancia de siempre). */
export function pedidoDeMusica(b: Biblia & Secciones, escenas: Array<{ ini: number; dur: number }>, total: number, semilla?: string) {
  const pesos = { baja: 0, media: 0, alta: 0 };
  for (const s of seccionesDeMusica(b, escenas)) pesos[s.energia] += s.a - s.de;
  const dom = (["alta", "media", "baja"] as const).reduce((m, k) => (pesos[k] > pesos[m] ? k : m), "media" as "baja" | "media" | "alta");
  // una pista más corta que el video se REPITE en bucle (el montaje ya lo hace, con fundido de salida al final): piso de DURACION_MIN_BUCLE_S, y a igual ánimo van antes las que cubren el video entero
  return { animo: [...ANIMO_DE_ENERGIA[dom]], duracionMin: DURACION_MIN_BUCLE_S, duracionObjetivo: Math.round((total - TOLERANCIA_MUSICA_S) * 10) / 10, ...(semilla ? { semilla } : {}) };
}
const claveDePartitura = (p: PartituraProduccion, descripcion: string) => JSON.stringify({ d: descripcion, c: p.chunks.map(({ duration_ms: _d, ...resto }) => resto) });
interface OpcionesVozProduccion {
  audio?: AudioProduccion;
  memoMusica?: MemoMusica;
  voces?: (lineas: string[]) => Promise<RespuestaVoz | undefined>;
  biblioteca?: Map<string, PersonajeBib>;
}
export async function prepararLocucion(b: Biblia & Secciones, o: OpcionesVozProduccion): Promise<{ voz?: RespuestaVoz; avisos: string[] }> {
  const avisos: string[] = [], lineas = lineasDeVoz(b, o.biblioteca);
  let voz: RespuestaVoz | undefined;
  try {
    voz = o.audio?.voz ? await o.audio.voz(lineas) : o.voces ? await o.voces(lineas.map(l => l.texto)) : undefined;
    if (voz && voz.archivos.length !== lineas.length) {
      avisos.push(`La voz devolvió ${voz.archivos.length} audio(s) para ${lineas.length} línea(s): monto sin voz.`);
      voz = undefined;
    }
    if (voz && (voz.duraciones.length !== lineas.length || voz.duraciones.some(d => !Number.isFinite(d) || d <= 0))) {
      avisos.push("La locución no trae una duración válida por cada línea. El montaje queda con subtítulos.");
      voz = undefined;
    }
  } catch (e) { avisos.push(`No pude generar la voz (${(e as Error).message.slice(0, 160)}): monto sin voz, con subtítulos.`); }
  return { voz, avisos };
}
export async function prepararAudio(b: Biblia & Secciones, guion: Guion, o: OpcionesVozProduccion & { vozSegProvisional: number[]; locucion?: Awaited<ReturnType<typeof prepararLocucion>> }): Promise<ResultadoAudio> {
  const { voz, avisos } = o.locucion ?? await prepararLocucion(b, o);
  const comp = compilarGuion(guion, { vozSeg: voz ? voz.duraciones : o.vozSegProvisional }), escenas = comp.escenas;
  const audio: NonNullable<Guion["audio"]> = { ...(guion.audio ?? {}) };
  if (o.audio?.omitirMusicaProcedural) audio.musica = false;
  const respaldo = o.audio?.omitirMusicaProcedural ? "queda solo la voz y los efectos" : "va la música procedural de la página";
  let archivoMusica: string | undefined, usados: SfxUsadoAudio[] = [], pistaBib: PistaMusica | undefined;
  const bm = o.audio?.bibliotecaMusica;
  if (bm) try {
    const pista = elegirPista(bm.indice, pedidoDeMusica(b, escenas, comp.total, bm.semilla)), archivo = pista ? archivoDePista(bm.dir, pista) : "";
    if (pista && fs.existsSync(archivo)) {
      pistaBib = pista; archivoMusica = archivo;
      const medida = bm.medidor ? await gananciaMusicaMedida(bm.medidor, voz?.archivos ?? [], archivo) : undefined;
      if (typeof pista.duracion === "number" && pista.duracion < comp.total - TOLERANCIA_MUSICA_S) avisos.push(`La pista «${pista.titulo}» dura ${Math.round(pista.duracion)} s y el video ${Math.round(comp.total)} s: se repite en bucle con fundido de salida.`);
      audio.musica = { ...(typeof audio.musica === "object" && audio.musica ? audio.musica : {}), archivo, ganancia: medida ?? GANANCIA_MUSICA, secciones: seccionesDeMusica(b, escenas).map(s => ({ ...s })) } as Musica;
    } else avisos.push(pista ? `La pista «${pista.titulo}» de la biblioteca de música no está en disco: ${respaldo}.` : `La biblioteca de música no tiene una pista usable para este video: ${respaldo}.`);
  } catch (e) { avisos.push(`No pude elegir música de la biblioteca (${(e as Error).message.slice(0, 160)}): ${respaldo}.`); }
  if (!archivoMusica && o.audio?.musica) try {
    const partitura = partituraDeBiblia(b, escenas, comp.total), clave = claveDePartitura(partitura, b.sonido.musica.descripcion), memo = o.memoMusica;
    const igual = !!memo && memo.clave === clave && !!memo.archivo && typeof memo.segundos === "number" && partitura.segundos - memo.segundos <= TOLERANCIA_MAS_LARGO_S && memo.segundos - partitura.segundos <= Math.max(TOLERANCIA_MUSICA_S, memo.segundos * 0.05) && fs.existsSync(memo.archivo);
    const r = igual ? { archivo: memo!.archivo!, reutilizada: true, ganancia: memo!.ganancia } : await o.audio.musica({ partitura, descripcion: b.sonido.musica.descripcion, voz: voz?.archivos ?? [] });
    if (memo && r?.archivo) { if (igual || r.reutilizada) memo.reutilizadas++; else memo.compuestas++; if (!igual) { memo.clave = clave; memo.segundos = partitura.segundos; memo.archivo = r.archivo; memo.ganancia = r.ganancia; } }
    if (r?.archivo) {
      archivoMusica = r.archivo;
      const m: Musica = { ...(typeof audio.musica === "object" && audio.musica ? audio.musica : {}), archivo: r.archivo, ganancia: r.ganancia ?? GANANCIA_MUSICA, secciones: seccionesDeMusica(b, escenas).map(s => ({ ...s })) };
      audio.musica = m;
    } else avisos.push(`La música compuesta no llegó: ${respaldo}.`);
  } catch (e) { avisos.push(`No pude componer la música (${(e as Error).message.slice(0, 160)}): ${respaldo}.`); }
  const sonido = [...planSonido(b, escenas as unknown as Array<{ ini: number; dur: number; golpes?: Array<{ de: number; que?: unknown }> }>), ...transicionesDeSonido(escenas)];
  if (sonido.length) {
    audio.sonido = sonido;
    if (o.audio?.sfx) try {
      const r = await o.audio.sfx({ sonido, escenas: escenas.map(e => ({ ini: e.ini, dur: e.dur })), voz: voz?.archivos ?? [] });
      if (r) { avisos.push(...r.avisos); usados = r.usados; if (r.efectos.length) audio.efectos = [...(audio.efectos ?? []), ...r.efectos]; }
    } catch (e) { avisos.push(`No pude generar los efectos (${(e as Error).message.slice(0, 160)}): el video sale sin ellos.`); }
  }
  const nombresVoz = voz ? [...new Set(lineasDeVoz(b, o.biblioteca).map(l => l.nombre))] : [];
  return { audio, ...(voz ? { voz } : {}), ...(pistaBib ? { pistaBiblioteca: { id: pistaBib.id, titulo: pistaBib.titulo, atribucion: atribucionPara(pistaBib) } } : {}), pistas: { voz: voz?.archivos ?? [], ...(archivoMusica ? { musica: archivoMusica } : {}) }, usados, creditos: creditosDeAudio({ musica: !!archivoMusica, ...(pistaBib ? { pistaBiblioteca: pistaBib } : {}), usados, voces: nombresVoz }), avisos };
}
