import { compilarEscenaHistoria, sinRotuloDeHablante, ID as ID_HISTORIA, type Accion, type Personaje, type Escenario } from "../historia";
import { type MetricasVideo } from "../hoja";
/** el animatic es un borrador: conserva el tope viejo de quietud (40 %); el 10 % (sin subtítulo) es del video final y solo OBSERVA. */
const QUIETO_MAX_PCT = 40;
import type { Guion, Escena } from "../guion";
import { aparienciaVector, type PersonajeBib } from "./biblioteca";
import { NOMBRE_DIRECTOR, PALABRAS_SEG_ESCENA, ESCENAS_POR_MINUTO_MAX, LOCUCION_MIN_RITMO, locucionEstimada, maxEscenasPorLocucion, palabras, type Biblia, type Director, type Secciones, type CamaraEscena } from "./biblia";
import type { NivelDirector } from "../director";
import { specsDeEscenas, specAnimador, escenaDeAnimacion, enParalelo, CONCURRENCIA_ESCENAS, type AnimarEscena } from "./produccion";
import { produccionDeBiblia, recortarEnPalabra } from "./reparto";

/** Números escritos que la locución dice con palabras (para mostrar la cifra como dato). */
const NUMEROS: Record<string, number> = { uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, quince: 15, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, mil: 1000 };
/**
 * DATO de una escena para el títere de respaldo (2026-11-28: el respaldo salía sin el dato y la escena no decía nada): la cifra de la locución («50 %»,
 * «12 a 18»), si no la sigla o nombre propio que la escena nombra (HBM, CXMT, 4F2), y si no las primeras palabras de la línea. Determinista.
 */
/** Palabras que siguen a un número sin ser su unidad («de 3 a 5», «2 y 3»). */
const NO_UNIDAD = new Set(["a", "al", "de", "del", "el", "la", "los", "las", "lo", "y", "e", "o", "u", "en", "con", "que", "se", "es", "son", "fue", "para", "por", "sin", "su", "sus", "un", "una", "más", "menos"]);
/**
 * (Rin, T5): nunca una cifra sin unidad ni referente. Antes «Es una pista» daba el cartel «1» y salían «90 %», «3», «40» sueltos. Ahora la cifra va con su unidad
 * («90 %», «5000 agentes», «7200 push»); «un», «una» y «uno» nunca son cifra; sin cifra con unidad, la sigla; sin sigla, `titulo` vacío (no hay cartel).
 */
export function datoDeEscena(voz: string): { titulo: string; texto: string } {
  const v = String(voz ?? "").replace(/\*/g, "").replace(/\s+/g, " ").trim(), texto = recortarEnPalabra(v, 110);
  const conUnidad = (n: string, resto: string): string | undefined => {
    const r = resto.trimStart();
    if (/^(%|por\s+ciento)/iu.test(r)) return `${n} %`;
    const w = /^(\p{L}[\p{L}/-]*)/u.exec(r)?.[1];
    return w && w.length >= 2 && !NO_UNIDAD.has(w.toLowerCase()) ? `${n} ${w}` : undefined;
  };
  for (const m of v.matchAll(/(?<![\p{L}\d])(\d+(?:[.,\s]\d{3})*(?:[.,]\d+)?)(?![\p{L}\d])/gu)) {       // «4F2» es una sigla, no la cifra 4
    const t = conUnidad(m[1].replace(/\s/g, " "), v.slice((m.index ?? 0) + m[0].length)); if (t) return { titulo: t, texto };
  }
  for (const m of v.matchAll(/(?<![\p{L}])(dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|mil)(?![\p{L}])/giu)) {
    const t = conUnidad(String(NUMEROS[m[1].toLowerCase()]), v.slice((m.index ?? 0) + m[0].length)); if (t) return { titulo: t, texto };
  }
  const sigla = v.match(/\b(?=[A-Z0-9]*[A-Z])[A-Z0-9]{2,8}\b/g);
  if (sigla?.length) return { titulo: sigla.slice(0, 2).join(" · "), texto };
  return { titulo: "", texto };
}

/**
 * ANIMATIC (puerta barata antes de producir): la biblia se dibuja con el renderer actual usando el formato «historia» — cada miembro del reparto es una
 * silueta (títere vector del color de su diseño), cada escena su lugar con la luz de la cámara, el plano y movimiento traducidos a las cámaras del motor,
 * la línea de voz en un globo con el nombre de quien habla (silencio con subtítulos: no se gasta voz) y una pausa hasta la duración planificada.
 * Después, la hoja de contacto del animatic mide el ritmo con reglas deterministas; cada regla nombra al director responsable.
 * ANIMATIC ANIMADO (2026-11-22): los títeres «historia» no mostraban la acción (el crítico ciego dio 4,4 dos veces y la nota al Director de escenas no
 * cambió nada). Con `animar` + `modelo`, cada escena la dibuja el ANIMADOR en modo barato (el peldaño más barato, 1 intento, sin ojo y sin validación
 * estricta de movimiento) con el kit PK: se ve la acción y el bloqueo. La escena «historia» queda solo como respaldo de la que el animador no entrega.
 */
export const GANCHO_MAX_SEG = 3.5, ESCENA_RITMO_MAX = 8, VARIACION_MIN = 0.15;

/** Plano + movimiento de la biblia → cámara del formato «historia». El movimiento manda; si es fijo, el plano. */
export function camaraHistoria(c: Pick<CamaraEscena, "plano" | "movimiento">): string {
  if (c.movimiento && c.movimiento !== "fijo") return c.movimiento;
  return c.plano === "general" || c.plano === "cenital" ? "plano-general" : c.plano === "medio" || c.plano === "contrapicado" ? "plano-medio" : "primer-plano";
}
/** Verbo de la acción → gesto del títere (para que en el animatic algo ACTÚE, no solo hable). */
const GESTO_DE: Array<[RegExp, string]> = [[/lanz|arroj|tira\b/i, "lanzar"], [/golpe|empuj|choc/i, "golpear"], [/atrap|agarr|recog/i, "atrapar"], [/esquiv|evit/i, "esquivar"], [/salt|brinc/i, "saltar"], [/señal|apunt|muestr|indic/i, "señalar"], [/salud/i, "saludar"], [/celebr|festej|triunf/i, "festejar"], [/dud|encog|confund/i, "encogerse"], [/asient|confirm|acept/i, "asentir"]];
export const gestoDeAccion = (accion: string): string | undefined => GESTO_DE.find(([re]) => re.test(accion))?.[1];
const MUEVE = /camin|avanz|cruz|recorr|se acerc|entr[aóe]|lleg|sub[eió]|baj[aóe]/i;
const PUESTOS = ["izq", "der", "centro", "centro-izq", "centro-der", "fondo"];

/** Segundos de la voz provisional de una línea (mismo ritmo que el Director de video). */
export const vozProvisional = (texto: string): number => Math.max(0.8, Math.round((palabras(texto) / PALABRAS_SEG_ESCENA) * 100) / 100);
/** Una voz por escena, en orden (cada escena del animatic tiene exactamente una línea). */
export const vozSegAnimatic = (b: Biblia & Secciones): number[] => b.escenas.escenas.map(e => vozProvisional(e.voz.texto));
export interface OpcionesAnimatic {
  /** Personajes de la biblioteca ya resueltos por id (los reutilizados se dibujan con su rig). */ biblioteca?: Map<string, PersonajeBib>;
  /** Animador en modo barato (animatic animado). Sin él, el animatic es de títeres «historia» como antes. */ animar?: AnimarEscena; modelo?: NivelDirector[];
  concurrencia?: number; aviso?: (s: string) => void;
  /** Animatic animado de una corrida anterior de ESTA biblia (animatic-guion.json): sus escenas ya animadas se reutilizan y solo se animan las que faltan. */
  previo?: Guion;
}
/** Guion del animatic (formato «historia»). Determinista: misma biblia = mismo guion. */
export function guionAnimatic(b: Biblia & Secciones, o: OpcionesAnimatic = {}): Guion {
  const personajes: Personaje[] = b.historia.reparto.map(m => {
    const pa = b.arte.personajes.find(p => p.id === m.id), bib = pa?.biblioteca ? o.biblioteca?.get(pa.biblioteca) : undefined;
    const color = pa?.color || bib?.color || "#888888", ancla = pa?.ancla?.length ? pa.ancla : bib?.ancla ?? [];
    const ap = bib?.rig?.tipo === "vector" && bib.rig.apariencia ? bib.rig.apariencia : aparienciaVector(color, m.tipo, ancla);
    return { id: m.id, nombre: m.nombre, tipo: "vector", apariencia: ap, ...(ancla.length ? { ancla: ancla.slice(0, 3) } : {}) };
  });
  const lugares = [...new Set(b.escenas.escenas.map(e => e.lugar))];
  const idLugar = (l: string) => `l${lugares.indexOf(l) + 1}`;
  // el títere es RESPALDO: fondo sobrio (el «escritorio» dejaba cajas flotando detrás de las cabezas) y la luz de la cámara
  const escenarios: Escenario[] = lugares.map(l => { const n = b.escenas.escenas.find(e => e.lugar === l)!.n, cam = b.camara.escenas.find(c => c.escena === n), f = b.arte.lugares.find(x => x.lugar === l)?.fondo ?? "interior"; return { id: idLugar(l), fondo: f === "escritorio" ? "interior" : f, ...(cam ? { luz: cam.luz.clave } : {}) }; });
  const nombre = (id: string) => (id === "narrador" ? "Narrador" : b.historia.reparto.find(m => m.id === id)?.nombre ?? id);
  // sin globos nunca (el narrador no es personaje ni rótulo): la línea se lee en el subtítulo por frase, como en el montaje
  const historia = { personajes, escenarios, globos: "no" as const };
  const escenas: Escena[] = b.escenas.escenas.map(e => {
    const cam = b.camara.escenas.find(c => c.escena === e.n), vz = [vozProvisional(e.voz.texto)];
    const [actor, ...otros] = e.sujetos.filter(s => ID_HISTORIA.test(s));
    const gesto = actor ? gestoDeAccion(e.accion) : undefined, hacia = gesto && ["lanzar", "golpear"].includes(gesto) ? otros[0] : undefined, conGesto = !!gesto && (!["lanzar", "golpear"].includes(gesto) || !!hacia);
    // la línea va SIN «Nombre:» (antes «Narrador: …» salía en el globo y en el subtítulo de los respaldos); quién habla ya lo dice `quien`
    const quien = e.voz.quien === "narrador" ? undefined : e.voz.quien, dice = sinRotuloDeHablante(e.voz.texto, [nombre(e.voz.quien)]);
    // el actor entra si la acción es de desplazamiento (y si cabe en la duración); los demás ya están. Presencias y gesto duran 0,2 s en la línea de
    // tiempo (el gesto se anima encima de la voz): el animatic dura lo que planificó el Director de escenas, no lo que sumarían acciones en fila.
    const armar = (entrada: boolean, conDato: boolean) => {
      // el dato de la escena primero (cartel con la cifra o la sigla): el respaldo también informa
      const dato = datoDeEscena(e.voz.texto), acciones: Accion[] = conDato && dato.titulo ? [{ titulo: dato.titulo, texto: dato.texto, pausa: 0.2 }] : [];       // en paralelo: no alarga la escena
      if (entrada) acciones.push({ quien: actor, entra: PUESTOS[0], desde: "izq" });
      else if (actor && quien && quien !== actor) acciones.push({ quien: actor, expresion: "neutral", pausa: 0.2 });
      for (const q of otros) if (q !== quien || !quien) acciones.push({ quien: q, expresion: "neutral", pausa: 0.2 });
      if (quien) acciones.push({ quien, dice, expresion: e.beat === "giro" ? "sorprendido" : e.beat === "cierre" ? "feliz" : "neutral", ...(conGesto && quien === actor ? { gesto, ...(hacia ? { hacia } : {}) } : {}) });
      else {
        if (actor) acciones.push({ quien: actor, ...(conGesto ? { gesto, ...(hacia ? { hacia } : {}) } : { expresion: e.beat === "giro" ? "sorprendido" : "pensando" }), pausa: 0.2 });
        acciones.push({ narrador: true, dice });
      }
      // plano general fijo: el primer plano y los movimientos del Director de cámara recortaban cabezas y apilaban los títeres (respaldo digno = se ve a todos enteros)
      const datos = { escenario: idLugar(e.lugar), camara: "plano-general", ...(cam ? { luz: cam.luz.clave } : {}), acciones };
      return { datos, real: compilarEscenaHistoria(datos as never, historia as never, { aspecto: b.aspecto ?? "9:16", vozSeg: vz }).dur };
    };
    let x = armar(!!actor && MUEVE.test(e.accion), true);
    if (x.real > e.duracion + 0.3 && x.datos.acciones.some(a => a.entra)) x = armar(false, true);
    // relleno hasta la duración planificada, medido con el MISMO compilador del motor
    const resto = Math.round((e.duracion - x.real) * 10) / 10;
    if (resto >= 0.2) x.datos.acciones.push({ pausa: Math.min(10, resto) });
    return { formato: "historia", datos: x.datos, transicion: { tipo: "corte" } } as unknown as Escena;
  });
  const [fondo, texto, acento, acento2] = [b.arte.paleta[0], b.arte.paleta[1] ?? "#f5f5f5", b.arte.paleta[2] ?? "#ffcc00", b.arte.paleta[3]];
  return {
    version: 1, titulo: recortarEnPalabra(`Animatic · ${b.historia.logline}`, 80), aspecto: (b.aspecto as Guion["aspecto"]) ?? "9:16", estilo: "neon", red: "generico", fps: 30, escenas,
    historia,
    direccion: { paleta: { fondo, texto, acento, ...(acento2 ? { acento2 } : {}) } } as Guion["direccion"],
    subtitulos: { modo: "frase" }, audio: { musica: false, sfx: "off" },
  };
}

// ---------------------------------------------------------------- reglas de ritmo del animatic
export interface ReglaRitmo { id: string; ok: boolean; detalle: string; culpable: Director }
/** Reglas de ritmo sobre la biblia y (si la hay) la medición del animatic dibujado. Cada una nombra al director que la corrige. */
export function reglasRitmo(b: Biblia & Secciones, m?: Pick<MetricasVideo, "quieto" | "duracion" | "escenas">): ReglaRitmo[] {
  const es = b.escenas.escenas, dur = es.map(e => e.duracion), total = dur.reduce((a, x) => a + x, 0), media = total / Math.max(1, dur.length);
  const desv = Math.sqrt(dur.reduce((a, x) => a + (x - media) ** 2, 0) / Math.max(1, dur.length)) / Math.max(0.1, media);
  const largas = es.filter(e => e.duracion > ESCENA_RITMO_MAX).map(e => e.n);
  const R: ReglaRitmo[] = [
    { id: "gancho-corto", ok: (es[0]?.duracion ?? 0) <= GANCHO_MAX_SEG, detalle: `el gancho dura ${es[0]?.duracion ?? 0} s (máximo ${GANCHO_MAX_SEG} s: se juega en los primeros segundos)`, culpable: "escenas" },
    { id: "escena-larga", ok: !largas.length, detalle: largas.length ? `las escenas ${largas.join(", ")} pasan de ${ESCENA_RITMO_MAX} s sin corte` : `ninguna escena pasa de ${ESCENA_RITMO_MAX} s`, culpable: "escenas" },
    { id: "ritmo-variado", ok: dur.length < 3 || desv >= VARIACION_MIN, detalle: `variación de duraciones ${Math.round(desv * 100)} % (mínimo ${Math.round(VARIACION_MIN * 100)} %: si todas duran lo mismo, el ritmo es un metrónomo)`, culpable: "escenas" },
    { id: "planos-variados", ok: new Set(b.camara.escenas.map(c => c.plano)).size >= Math.min(3, es.length), detalle: `${new Set(b.camara.escenas.map(c => c.plano)).size} plano(s) distinto(s)`, culpable: "camara" },
    { id: "alguien-actua", ok: es.every(e => e.sujetos.length > 0), detalle: "en cada escena actúa alguien del reparto", culpable: "escenas" },
    porMinuto(b),
  ];
  if (b.duracionObjetivo) R.push({ id: "duracion-objetivo", ok: Math.abs(total - b.duracionObjetivo) <= b.duracionObjetivo * 0.25, detalle: `el plan suma ${Math.round(total)} s y el objetivo es ${b.duracionObjetivo} s (±25 %)`, culpable: "escenas" });
  if (m) {
    R.push({ id: "animatic-quieto", ok: m.quieto.pct <= QUIETO_MAX_PCT, detalle: `${m.quieto.pct} % del animatic está quieto (máximo ${QUIETO_MAX_PCT} %)`, culpable: "escenas" });
    R.push({ id: "animatic-dura", ok: Math.abs(m.duracion - total) <= Math.max(2, total * 0.3), detalle: `el animatic dibujado dura ${Math.round(m.duracion * 10) / 10} s y el plan ${Math.round(total)} s`, culpable: "escenas" });
  }
  return R;
}
/** Regla «escenas-por-minuto» (7-10 por minuto de locución real estimada): la corrige el Director de escenas juntando escenas. */
function porMinuto(b: Biblia & Secciones): ReglaRitmo {
  const es = b.escenas.escenas, seg = locucionEstimada(es.map(e => e.voz.texto), b.serie === "homura-noticias" ? 2.1 : PALABRAS_SEG_ESCENA), max = maxEscenasPorLocucion(seg);
  return { id: "escenas-por-minuto", ok: seg < LOCUCION_MIN_RITMO || es.length <= max, detalle: `${es.length} escenas para ~${seg} s de locución (${Math.round(es.length * 60 / Math.max(1, seg) * 10) / 10} por minuto; máximo ${ESCENAS_POR_MINUTO_MAX}: ${max} escenas)`, culpable: "escenas" };
}
export const resumenRitmo = (r: ReglaRitmo[]): string => r.map(x => `${x.ok ? "[OK]" : "[FALLA]"} ${x.id}: ${x.detalle}${x.ok ? "" : ` (lo corrige el ${NOMBRE_DIRECTOR[x.culpable]})`}`).join("\n");

// ---------------------------------------------------------------- dibujar el animatic (el motor se inyecta: renderer real en el host, doble en pruebas)
export interface MotorVideo {
  /** `vozSeg`: duración de la voz provisional de cada línea (el animatic es mudo: la línea se muestra lo que duraría dicha). */
  render: (g: Guion, out: string, o?: { vozSeg?: number[]; /** Audios de la voz, uno por línea en orden (montaje con voz); sin ellos, mudo con subtítulos. */ voces?: string[]; /** Clips por imagen (escenas Remotion): cuadros JPEG que el render dibuja en orden. */ clips?: Record<string, { fps: number; frames: string[] }> }) => Promise<{ archivo: string; bytes?: number }>;
  hoja: (g: Guion, archivoHoja: string, o: { bytes?: number; vozSeg?: number[]; /** Archivos de audio que entraron a la mezcla (voces y música) para medir el duck por separado. */ pistas?: { voz: string[]; musica?: string }; clips?: Record<string, { fps: number; frames: string[] }> }) => Promise<{ hoja: string | null; metricas: MetricasVideo }>;
}
export interface Animatic { guion: Guion; vozSeg: number[]; archivo?: string; hoja?: string | null; metricas?: MetricasVideo; ritmo: ReglaRitmo[]; avisos: string[]; /** Escenas (desde 1) que dibujó el animador barato. */ animadas?: number[]; /** Llamadas del animador barato. */ llamadas?: number }
/** Animatic animado: cada escena por el animador barato, en paralelo; la que no entrega queda con su títere «historia». */
export async function animaticAnimado(b: Biblia & Secciones, historia: Guion, o: OpcionesAnimatic & { animar: AnimarEscena; modelo: NivelDirector[] }): Promise<{ guion: Guion; animadas: number[]; llamadas: number; avisos: string[] }> {
  const specs = specsDeEscenas(b, historia, { biblioteca: o.biblioteca }), avisos: string[] = [], animadas: number[] = [];
  // reanudar sin repetir: la escena que el animatic previo ya tenía animada (mismo número de escenas y misma duración) no se vuelve a pedir
  const reusa = (i: number) => { const e = o.previo?.escenas.length === specs.length ? (o.previo.escenas[i] as unknown as { formato?: string; dur?: number; datos?: { codigo?: unknown } }) : undefined; return e?.formato === "simulacion" && typeof e.datos?.codigo === "string" && e.dur === specs[i].duracion ? e : undefined; };
  const res = await enParalelo(specs, o.concurrencia ?? CONCURRENCIA_ESCENAS, (s, i) => { const e = reusa(i); return e ? Promise.resolve({ ok: true, codigo: String(e.datos!.codigo), errores: [], llamadas: 0 }) : o.animar(specAnimador(s), { modelo: o.modelo, ojo: false, barato: true, ...(o.aviso ? { aviso: o.aviso } : {}) }); });
  const reusadas = specs.map((_, i) => i + 1).filter(n => reusa(n - 1));
  if (reusadas.length) avisos.push(`Animatic: reutilicé las escenas ${reusadas.join(", ")} ya animadas en la corrida anterior (sin llamadas).`);
  let llamadas = 0;
  const escenas = res.map((r, i) => {
    if (r.ok) llamadas += r.valor.llamadas;
    if (r.ok && r.valor.ok && r.valor.codigo) { animadas.push(i + 1); return escenaDeAnimacion(specs[i], r.valor); }
    avisos.push(`Animatic, escena ${i + 1}: el animador barato no la entregó (${(r.ok ? r.valor.errores.join(" · ") : r.error).slice(0, 160) || "sin detalle"}); va el títere.`);
    return historia.escenas[i];
  });
  if (!animadas.length) return { guion: historia, animadas, llamadas, avisos };
  // mudo con subtítulos: la línea de cada escena se lee abajo; los títeres de respaldo sin globo (si no, el texto sale dos veces)
  const h = (historia as unknown as { historia?: Record<string, unknown> }).historia;
  // la producción de la corrida viaja con el guion: las escenas animadas usan PK.reparto y la caja necesita el mismo reparto, paleta y franja que en la validación
  return { guion: { ...historia, ...(h ? { historia: { ...h, globos: "no" } } : {}), escenas, subtitulos: { modo: "frase" }, produccion: produccionDeBiblia(b, { biblioteca: o.biblioteca }) } as Guion, animadas, llamadas, avisos };
}
export async function hacerAnimatic(b: Biblia & Secciones, motor: MotorVideo | undefined, out: string | undefined, o: OpcionesAnimatic = {}): Promise<Animatic> {
  const historia = guionAnimatic(b, o), vozSeg = vozSegAnimatic(b), avisos: string[] = [];
  let guion = historia, animadas: number[] | undefined, llamadasAn: number | undefined;
  if (o.animar && o.modelo?.length) {
    const a = await animaticAnimado(b, historia, { ...o, animar: o.animar, modelo: o.modelo });
    guion = a.guion; animadas = a.animadas; llamadasAn = a.llamadas; avisos.push(...a.avisos);
  }
  const extra = { ...(animadas ? { animadas } : {}), ...(llamadasAn !== undefined ? { llamadas: llamadasAn } : {}) };
  if (!motor || !out) return { guion, vozSeg, ritmo: reglasRitmo(b), avisos: [...avisos, "Sin motor de video: el animatic no se dibujó (solo reglas sobre la biblia)."], ...extra };
  let archivo: string | undefined, bytes: number | undefined, hoja: string | null | undefined, metricas: MetricasVideo | undefined;
  try { const r = await motor.render(guion, out, { vozSeg }); archivo = r.archivo; bytes = r.bytes; } catch (e) { avisos.push(`No pude dibujar el animatic: ${(e as Error).message}`); }
  if (archivo) try { const h = await motor.hoja(guion, archivo.replace(/\.mp4$/i, "") + "-hoja.jpg", { bytes, vozSeg }); hoja = h.hoja; metricas = h.metricas; } catch (e) { avisos.push(`No pude hacer la hoja de contacto del animatic: ${(e as Error).message}`); }
  return { guion, vozSeg, ...(archivo ? { archivo } : {}), ...(hoja !== undefined ? { hoja } : {}), ...(metricas ? { metricas } : {}), ritmo: reglasRitmo(b, metricas), avisos, ...extra };
}
