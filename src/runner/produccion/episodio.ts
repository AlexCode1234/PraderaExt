import * as fs from "node:fs";
import * as path from "node:path";
import * as crypto from "node:crypto";
import type { NivelDirector, LlamarIA } from "../director";
import type { Guion } from "../guion";
import { bibliaCompleta, validarBiblia, DIRECTORES, BEATS_ESCENA, NOMBRE_DIRECTOR, nuevaBiblia, type Biblia, type Secciones } from "./biblia";
import { preproducir, revisarDesde, nuevoPresupuesto, conPresupuesto, reservarLlamada, gastoPorRol, PresupuestoAgotado, type EntradaProduccion, type EscalerasProduccion, type Presupuesto } from "./cadena";
import { BibliotecaProduccion, ofertaPara, guardarDeBiblia, type PersonajeBib } from "./biblioteca";
import { hacerAnimatic, resumenRitmo, type Animatic, type MotorVideo } from "./animatic";
import { criticar, resumenCritica, decidirPuerta, UMBRAL_CRITICO, type Critica, type VisionCritico } from "./critico";
import { producir, type CorreccionesPieza, type MontajePrevio, type CorregirSeccion, type AnimarEscena, type AnimarRemotion, type ImagenLocal, type OjoAnimador, type ResultadoProduccion, type VozMontaje } from "./produccion";
import type { AudioProduccion } from "./audio";
import { MAX_CORRECCIONES_MONTAJE, type juzgarMontaje } from "./juezMontaje";
import { textoParaResponsable, redactarAbiertas, esDirector, type Falla } from "../veredicto";
import { juzgarLocucion } from "./juezLocucion";
import { fallasDeNombres, fallasDeBeatEnVoz, nombresPorVigilar } from "./sinMeta";
import { escribirAtomico } from "../bibliotecaVideo";

/**
 * EPISODIO de punta a punta (fase 1): preproducción en cadena → animatic → crítico ciego (puerta: bajo el umbral, UNA nota al director culpable y se
 * vuelve a dibujar el animatic; luego se sigue) → biblioteca (lo nuevo se guarda, lo reutilizado suma aparición) → producción opcional (animador por
 * escena en paralelo + montaje). Todo lo externo se inyecta (modelos, visión, renderer, animador): la misma función corre en la tarjeta y en pruebas.
 */
export interface DependenciasEpisodio {
  esc: EscalerasProduccion; vision: VisionCritico; juezFinal?: VisionCritico; /** Dictamen del montaje (por defecto `juzgarMontaje`; las pruebas inyectan un doble sin ffmpeg). */ juzgar?: typeof juzgarMontaje;
  /** Notas de la persona para el juez del montaje (Publicaciones → «Devolver al juez»): entran como observaciones a evaluar. */
  observacionesPersona?: readonly string[];
  /** Fallas que dejó el juez y la persona reenvió («Enviar ajustes del juez»): el juez del montaje las verifica y se enrutan al responsable. */
  fallasPendientes?: readonly Falla[];
  motor?: MotorVideo; biblioteca?: BibliotecaProduccion;
  /** Marca del bot (sello PNG; la misma que firma las láminas): capa discreta en el video y tarjeta de cierre. */
  marca?: { logo?: string; nombre?: string };
  /** Carpeta donde quedan biblia.json, animatic.mp4, su hoja y (si se produce) el video final. */
  carpeta?: string;
  /** Tope de llamadas a la IA de TODA la corrida (directores, locución, animatic animado, notas, crítico). Por defecto MAX_LLAMADAS_TARJETA; un valor explícito manda. */
  maxLlamadas?: number; reintentos?: number; umbral?: number;
  /** «produccion»: tras la puerta, anima cada escena (necesita `animar`). Por defecto solo preproducción + animatic. */
  producir?: boolean; animar?: AnimarEscena; modeloAnimacion?: NivelDirector[]; ojo?: OjoAnimador | false; /** Voz del montaje (una sola voz para todo; laboratorios): sin ella ni `audio.voz`, mudo con subtítulos. */ voz?: VozMontaje; /** Audio real del montaje: voces por personaje, música según la partitura y efectos por acción (audio.ts). Manda sobre `voz`. */ audio?: AudioProduccion;
  /** Animatic animado: con `animar`, cada escena la dibuja el animador en modo barato con este modelo (por defecto la escalera del Director de sonido, la más barata de la cadena) y gasta del mismo presupuesto. `false` = títeres «historia». */
  modeloAnimatic?: NivelDirector[] | false;
  /** Animatic animado de una corrida anterior (su animatic-guion.json): al retomar, las escenas ya animadas no se vuelven a pedir. */ animaticPrevio?: Guion;
  /** Imagen/clip local (FLUX/Wan) para los elementos con técnica imagen-local o clip-local; sin ella van en papel recortado. */ imagenLocal?: ImagenLocal;
  /** Estudio Remotion (src/runner/remotion.ts): las escenas con técnica «remotion» se renderizan ahí y entran como clip; sin él, las anima el animador de canvas. */ remotion?: AnimarRemotion;
  log?: (s: string) => void; ahora?: () => Date;
  /** Juez de locución (solo texto, el modelo más barato): UNA llamada por guion, tras la preproducción y antes del animatic; sus fallas «voz» vuelven al director responsable con el presupuesto de correcciones. Su gasto lo anota quien lo inyecta (anotarLlm del motor). Sin él no hay revisión de locución. */
  juezLocucion?: LlamarIA;
  /** Biblia a medio hacer (p. ej. la biblia.json de una corrida que se cortó por presupuesto o cupo): se retoma desde la primera sección que falta. */
  retomar?: Biblia;
  /**
   * Relanzar la corrección de UNA pieza retomando su corrida (ficha de Publicaciones): con la biblia completa (`retomar`) y el animatic previo, NO se repiten
   * locución, animatic ni crítico; la producción reutiliza las escenas del montaje anterior que no cambiaron (`montajePrevio`) y la voz y la música salen de su caché.
   */
  soloCorreccion?: { montajePrevio?: MontajePrevio; /** Las `fallasPendientes` son el dictamen del corte anterior: se corrigen sin volver a juzgar ese mismo montaje. */ saltarPrimerJuicio?: boolean };
  /** Contador de vueltas de la pieza (cicloJuez.ts): usadas antes de esta corrida, tope y cómo persistir cada vuelta. */
  correcciones?: CorreccionesPieza;
}
export interface ResultadoEpisodio {
  ok: boolean; etapa: "preproduccion" | "animatic" | "produccion"; biblia: Biblia; archivoBiblia?: string;
  animatic?: Animatic; critica?: Critica; /** Vueltas del crítico del animatic (tope MAX_VUELTAS_CRITICO_ANIMATIC) y lo que sigue observando al agotarlas: pasa al juez del montaje como fallas previas. */ critico?: { vueltas: number; abiertas: Falla[] }; locucion?: { fallas: Falla[]; llamadas: number; corregidas: string[]; /** Fallas de nombre o de beat que SIGUEN tras la corrección (comprobación determinista, sin otra llamada). */ abiertas?: Falla[]; /** Frases meta corregidas que solo el juez ve: nadie las volvió a leer. */ sinVerificar?: string[] }; revision?: { director: string; cambio: boolean; critica?: Critica };
  biblioteca?: { nuevos: string[]; reutilizados: string[] }; produccion?: ResultadoProduccion;
  llamadas: number; /** r8: el tope de la tarjeta que rigió y lo que gastó cada rol dentro de él (las reservas propias del juez, el crítico y las correcciones van aparte en `reservas`). */ topeLlamadas?: number; llamadasPorRol?: Record<string, number>; reservas?: { juez: string; critico: string; correcciones: string }; avisos: string[];
  /** Se agotó el tope de llamadas de la tarjeta antes de terminar: la pieza no sigue sola, queda «necesita tu revisión» con este motivo. */ presupuestoAgotado?: string;
}

/**
 * Vueltas del CRÍTICO del animatic (antes de producir): como máximo 2. No es el tope de la pieza (MAX_CORRECCIONES_JUEZ, 4 del juez del montaje, automáticas + manuales).
 * Lo que el crítico deja abierto tras estas vueltas NO se pierde: entra como falla previa obligatoria al primer juicio del montaje (`fallasPendientes` de `producir`),
 * que debe darla por resuelta o mantenerla; si la mantiene corre en el ciclo de 4 de la pieza y, agotado, la pieza queda «necesita tu revisión» con esas fallas.
 */
export const MAX_VUELTAS_CRITICO_ANIMATIC = 2;

/**
 * Tope por defecto de llamadas a la IA de la tarjeta de producción (antes sin tope: una pieza terca no tenía techo). Una corrida normal gasta ~28 llamadas
 * (video de prueba del 2026-11-27); 80 ≈ 3× eso: alcanza para los 5 directores con reintentos (≤15), la locución, el animatic animado y las 2 vueltas del crítico
 * (cada una: nota + reanimar + volver a mirar), y queda bajo la suma de las reservas propias del juez del montaje (10) y de las correcciones de los directores (32) × 2.
 * Al agotarlo la pieza queda «necesita tu revisión» con el motivo (`presupuestoAgotado`); nunca error ni publicación.
 */
export const MAX_LLAMADAS_TARJETA = 80;
/**
 * (Canelo 2026-11-28, «Se agotó el tope de 16 llamadas» con 0.36.34 ya instalada): `scripts/homura-produccion.mjs` escribía `maxLlamadas: 16` en la tarjeta «producir» de Homura,
 * Canelo y Bruno. La actualización de plantillas (editorialTuCanal) lo quita al activar, pero un bot fijado a la versión vieja, o una ventana con código viejo que reescribe
 * el estado compartido, lo devuelve. Defensa en el PUNTO DE USO: el 16 de fábrica no manda; rige MAX_LLAMADAS_TARJETA. Cualquier otro número que puso la persona se respeta.
 */
export const TOPE_LEGADO_PRODUCCION = 16;
export function topeDeTarjeta(valor: number | undefined): number | undefined { return valor === undefined || valor === TOPE_LEGADO_PRODUCCION ? undefined : valor; }

/** El crítico gasta del mismo presupuesto que los directores. */
const visionConPresupuesto = (v: VisionCritico, p: Presupuesto, rol: string): VisionCritico => (v.ve ? { ...v, llamar: async (s, pr, img) => { reservarLlamada(p, rol); return v.llamar(s, pr, img); } } : v);

/** El juez del montaje tiene reserva propia: el primer dictamen y uno por corrección, cada uno con su reintento por dictamen inconsistente.
 * El tope de la tarjeta gobierna la preproducción y el animatic; nunca corta las correcciones antes de MAX_CORRECCIONES_MONTAJE. */
export const presupuestoDelJuez = (): Presupuesto => nuevoPresupuesto(2 * (1 + MAX_CORRECCIONES_MONTAJE));
/** el crítico del animatic MIRA con visión real y, como el juez, tiene reserva propia (no compite con los directores ni el animatic por el tope de la
 * tarjeta): la primera crítica y una por vuelta (MAX_VUELTAS_CRITICO_ANIMATIC), cada una con su reintento. */
export const presupuestoDelCritico = (): Presupuesto => nuevoPresupuesto(2 * (1 + MAX_VUELTAS_CRITICO_ANIMATIC));

/** Reserva propia para que los directores atiendan las fallas de voz, guion y subtítulo del juez del montaje (como `presupuestoDelJuez`, no depende del tope de la tarjeta): hasta 8 llamadas por corrección, ya incluido el reintento reforzado y rehacer lo posterior. */
export const LLAMADAS_DIRECTOR_POR_CORRECCION = 8;
/** LLAMADAS de los directores (no vueltas): 8 por corrección × MAX_CORRECCIONES_MONTAJE = 32. Las VUELTAS de la pieza las cuenta cicloJuez.ts. */
export const presupuestoLlamadasDeCorrecciones = (): Presupuesto => nuevoPresupuesto(LLAMADAS_DIRECTOR_POR_CORRECCION * MAX_CORRECCIONES_MONTAJE);

export async function producirEpisodio(e: EntradaProduccion, d: DependenciasEpisodio): Promise<ResultadoEpisodio> {
  const log = d.log ?? (() => undefined), p = nuevoPresupuesto(d.maxLlamadas ?? MAX_LLAMADAS_TARJETA), avisos: string[] = [], umbral = d.umbral ?? UMBRAL_CRITICO;
  const pj = presupuestoDelJuez(), pc = presupuestoLlamadasDeCorrecciones(), pcr = presupuestoDelCritico();
  const bib = d.biblioteca, oferta = bib ? (b: Biblia) => ofertaPara(bib, b) : undefined;
  const id = d.retomar?.id ?? e.id ?? `ep-${(d.ahora?.() ?? new Date()).toISOString().slice(0, 10)}-${crypto.createHash("sha1").update(e.tema).digest("hex").slice(0, 6)}`;
  const entrada = { ...e, id }, opts = { reintentos: d.reintentos, presupuesto: p, ...(oferta ? { oferta } : {}), ...(d.ahora ? { ahora: d.ahora } : {}), onDirector: (x: string, n: NivelDirector) => log(`  [produccion] ${NOMBRE_DIRECTOR[x as keyof typeof NOMBRE_DIRECTOR]}: ${n.nombre} (${n.razon ?? "escalera"})`) };
  const guardarBiblia = (b: Biblia): string | undefined => {
    if (!d.carpeta) return undefined;
    fs.mkdirSync(d.carpeta, { recursive: true }); const f = path.join(d.carpeta, "biblia.json"); escribirAtomico(f, JSON.stringify(b, null, 2)); return f;
  };
  /** ¿Se cortó algo por el tope de llamadas de la tarjeta? (lo dicen los avisos de la cadena, del crítico y de la locución). */
  const motivoPresupuesto = (rechazos: readonly string[]): string | undefined => Number.isFinite(p.max) && p.usadas >= p.max && [...avisos, ...rechazos].some(a => /presupuesto de llamadas agotado|se agotó el presupuesto|Se agotaron las llamadas de la tarjeta/.test(a))
    ? `Se agotó el tope de ${p.max} llamadas a la IA de la tarjeta de producción (${d.maxLlamadas === undefined ? "el de fábrica" : "el que fija la tarjeta"}) antes de terminar la pieza: necesita tu revisión (puedes subir el tope en la tarjeta). Gastó ${p.usadas}: ${gastoPorRol(p) || "sin detalle"}. Reservas propias: juez ${pj.usadas}/${pj.max}, crítico ${pcr.usadas}/${pcr.max}, correcciones ${pc.usadas}/${pc.max}.` : undefined;
  // 1. preproducción
  // retomar: se valida lo guardado sección por sección; desde la primera que no valida (dossier distinto, versión vieja) se rehace
  let retomada: Biblia | undefined;
  if (d.retomar) {
    retomada = JSON.parse(JSON.stringify(d.retomar)) as Biblia;
    const v = validarBiblia(retomada, { dossier: e.dossier, tema: e.tema, duracionObjetivo: e.duracion, ...(e.nombresInternos?.length ? { nombresInternos: [...e.nombresInternos] } : {}) });
    if (!v.ok && v.primeraMala) { for (const x of DIRECTORES.slice(DIRECTORES.indexOf(v.primeraMala))) delete (retomada as unknown as Record<string, unknown>)[x]; avisos.push(`Retomé la biblia «${retomada.id}», pero desde «${v.primeraMala}» no validaba y se rehace: ${v.errores[0] ?? ""}`.slice(0, 300)); }
    else avisos.push(`Retomé la biblia «${retomada.id}» (versión ${retomada.version}).`);
  }
  const cad = await preproducir(entrada, d.esc, opts, retomada ?? nuevaBiblia({ id, tema: e.tema, dossier: e.dossier, serie: e.serie, aspecto: e.aspecto, duracionObjetivo: e.duracion, ahora: d.ahora?.(), hash: s => crypto.createHash("sha256").update(s).digest("hex") }));
  avisos.push(...cad.avisos);
  let b = cad.biblia;
  for (const r of cad.rechazos) log(`  [produccion] rechazado · ${r.slice(0, 300)}`);
  if (!cad.ok || !bibliaCompleta(b)) { const f = guardarBiblia(b), agotado = motivoPresupuesto(cad.rechazos); return { ok: false, etapa: "preproduccion", biblia: b, ...(f ? { archivoBiblia: f } : {}), llamadas: p.usadas, topeLlamadas: p.max, llamadasPorRol: { ...p.porRol }, avisos: [...avisos, `Faltan: ${cad.faltan.join(", ")}.`, ...(agotado ? [agotado] : [])], ...(agotado ? { presupuestoAgotado: agotado } : {}) }; }
  // 2. animatic + crítico ciego
  const rigs = (bb: Biblia & Secciones) => new Map<string, PersonajeBib>((bib ? bb.arte.personajes.flatMap(x => (x.biblioteca ? [[x.biblioteca, bib.leer<PersonajeBib>("personajes", x.biblioteca)] as const] : [])) : []).filter((x): x is readonly [string, PersonajeBib] => !!x[1]).map(x => [x[0], x[1]]));
  const salida = (n: string) => (d.carpeta ? path.join(d.carpeta, n) : undefined);
  let bc = b as Biblia & Secciones;
  const modAn = d.modeloAnimatic === false || !d.animar ? undefined : conPresupuesto(d.modeloAnimatic ?? d.esc.sonido, p, "animador");
  const opAn = (bb: Biblia & Secciones, previo?: Guion) => ({ biblioteca: rigs(bb), ...(modAn?.length && d.animar ? { animar: d.animar, modelo: modAn, aviso: log, ...(previo ? { previo } : {}) } : {}) });
  // el guion del animatic queda en la carpeta: si la corrida se corta (cupo, sesión), la siguiente lo reutiliza sin volver a animar
  const guardarAnimatic = (g: Guion, n: string) => { if (d.carpeta) try { escribirAtomico(path.join(d.carpeta, n), JSON.stringify(g)); } catch { /* opcional */ } };
  // 1b. locución: UNA llamada de solo texto con el modelo barato; las frases meta vuelven al director responsable (revisarDesde, nota «juez») con el presupuesto de correcciones
  let locucion: ResultadoEpisodio["locucion"];
  const solo = !!d.soloCorreccion && !!d.retomar && !!d.animaticPrevio;
  if (d.soloCorreccion && !solo) avisos.push("No pude retomar solo la corrección (falta la biblia o el animatic previo): rehago la producción completa.");
  if (d.juezLocucion && !solo) {
    const llamar: LlamarIA = async (sis, pr) => { reservarLlamada(p, "locución"); return d.juezLocucion!(sis, pr); };
    // comprobaciones deterministas (nombres y beat en voz) sobre la biblia vigente; el juez solo lee lo que ellas no pueden (meta-narración, nombres ambiguos al abrir oración)
    const ctxNombres = (bb: Biblia & Secciones) => ({ ...(e.nombresInternos?.length ? { nombresInternos: e.nombresInternos } : {}), ...(e.dossier ? { dossier: e.dossier } : {}), ...(e.serie ? { serie: e.serie } : {}), reparto: bb.historia.reparto.map(m => m.nombre) });
    const vigilar = nombresPorVigilar({ historia: bc.historia, escenas: bc.escenas.escenas }, ctxNombres(bc));
    const j = await juzgarLocucion(bc, llamar, { nombres: vigilar });
    avisos.push(...j.avisos); locucion = { fallas: j.fallas, llamadas: j.llamadas, corregidas: [] };
    log(`  [produccion] juez de locución: ${j.fallas.length ? `${j.fallas.length} frase(s) meta` : "sin frases meta"} (${j.llamadas} llamada(s))`);
    for (const dir of DIRECTORES) {
      const suyas = j.fallas.filter(f => esDirector(f.responsable) && f.responsable === dir);
      if (!suyas.length) continue;
      const rv = await revisarDesde(bc, dir, { de: "juez", texto: textoParaResponsable(suyas), fallas: suyas }, entrada, d.esc, { ...opts, presupuesto: pc });
      avisos.push(...rv.avisos);
      if (rv.cambio && bibliaCompleta(rv.biblia)) {
        b = rv.biblia; bc = b as Biblia & Secciones; locucion.corregidas.push(...suyas.map(f => f.id));
        // verificación SIN otra llamada de modelo: lo determinista se vuelve a pasar sobre las escenas corregidas; lo que siga fallando queda abierto y localizado
        const tocadas = new Set(suyas.map(f => f.donde.escena));
        const abiertas = [...fallasDeNombres({ escenas: bc.escenas.escenas }, ctxNombres(bc)), ...fallasDeBeatEnVoz(bc.escenas.escenas, BEATS_ESCENA)].filter(f => f.donde.escena !== undefined && tocadas.has(f.donde.escena));
        const sinVer = suyas.map(f => f.id);
        locucion.sinVerificar = [...(locucion.sinVerificar ?? []), ...sinVer];
        if (abiertas.length) { locucion.abiertas = [...(locucion.abiertas ?? []), ...abiertas]; avisos.push(`Sigue abierta tras la corrección de la locución: ${redactarAbiertas(abiertas)}`.slice(0, 700)); }
        const nota = [...b.notas].reverse().find(n => n.de === "juez" && n.para === dir);
        if (nota) {
          nota.atendida = false;
          nota.resultado = `corregida sin verificar: el juez de locución no vuelve a leer la voz${abiertas.length ? `; además sigue abierta — ${redactarAbiertas(abiertas)}` : "; las comprobaciones de nombres y de momento en la voz pasan"}`;
        }
      }
    }
  }
  let an: Animatic, critica: Critica | undefined, revision: ResultadoEpisodio["revision"], critico: ResultadoEpisodio["critico"];
  if (solo) {
    // retomar la corrección: el animatic y su crítica ya pasaron en la corrida original; solo se reusa su guion (bloqueo y respaldo de cada escena)
    an = { guion: d.animaticPrevio!, vozSeg: [], ritmo: [], avisos: [], ...(b.animatic?.archivo ? { archivo: b.animatic.archivo } : {}), ...(b.animatic?.hoja ? { hoja: b.animatic.hoja } : {}) };
    log(`  [produccion] retomo la corrección de la pieza: sin locución, animatic ni crítico (ya pasaron en la corrida original)`);
  } else {
  an = await hacerAnimatic(bc, d.motor, salida("animatic.mp4"), opAn(bc, d.animaticPrevio));
  guardarAnimatic(an.guion, "animatic-guion.json");
  if (an.animadas) log(`  [produccion] animatic animado: ${an.animadas.length}/${bc.escenas.escenas.length} escena(s) por el animador barato (${an.llamadas ?? 0} llamada(s))`);
  avisos.push(...an.avisos); log(`  [produccion] animatic: ${an.archivo ?? "(no dibujado)"} · hoja ${an.hoja ?? "-"}\n${resumenRitmo(an.ritmo)}`);
  const vision = visionConPresupuesto(d.vision, pcr, "crítico");
  let crit = await criticar({ ...an, escenas: bc.escenas.escenas.length }, vision, { umbral });
  avisos.push(...crit.avisos); log(`  [produccion] ${resumenCritica(crit)}`);
  // puerta del crítico: mientras deje observaciones que un director puede atender, vuelve al culpable (hasta MAX_VUELTAS_CRITICO_ANIMATIC = 2, antes y aparte de las 4 correcciones del juez del montaje por pieza); lo que siga abierto pasa al juez del montaje como fallas previas obligatorias (nunca se publica sin que la persona lo vea)
  let vueltas = 0, puerta = decidirPuerta(crit, an.ritmo);
  if (!puerta.vuelta && puerta.aviso) { avisos.push(puerta.aviso); log(`  [produccion] ${puerta.aviso}`); }
  while (puerta.vuelta && vueltas < MAX_VUELTAS_CRITICO_ANIMATIC) {
    if (p.usadas >= p.max) { avisos.push(`Se agotaron las llamadas de la tarjeta antes de otra vuelta del crítico (${vueltas} hecha(s)).`); break; }
    vueltas++;
    const reglas = puerta.reglas.map(r => `«${r.id}»: ${r.detalle}`).join("; "), fallas = puerta.fallas ?? [];
    const puntajes = Object.entries(crit.puntajes).map(([k, v]) => `${k} ${v}`).join(", ");
    // con fallas localizadas la nota ES la lista concreta (escena, campo, qué, cómo); sin ellas (crítico por métricas, formato viejo) rige el texto de 2026-11-22
    const texto = fallas.length ? `${textoParaResponsable(fallas)}${reglas ? `
Reglas medidas que también fallan — ${reglas}.` : ""}
(Puntajes del crítico: ${puntajes})` : `${reglas ? `Regla medida que falla — ${reglas}. ` : ""}Crítico ciego: ${crit.nota} (puntajes: ${puntajes})`;
    const director = puerta.director;
    let rv: Awaited<ReturnType<typeof revisarDesde>>;
    try { rv = await revisarDesde(bc, director, { de: "critico", texto, ...(fallas.length ? { fallas } : {}) }, entrada, d.esc, opts); }
    catch (err) { if (!(err instanceof PresupuestoAgotado)) throw err; avisos.push(`Se agotaron las llamadas de la tarjeta en la vuelta ${vueltas} del crítico.`); break; }
    avisos.push(...rv.avisos); revision = { director, cambio: !!revision?.cambio || rv.cambio, ...(revision?.critica ? { critica: revision.critica } : {}) };      // «cambio» = alguna vuelta corrigió la biblia
    if (!(rv.cambio && bibliaCompleta(rv.biblia))) { b = rv.biblia; break; }
    b = rv.biblia; bc = b as Biblia & Secciones;
    an = await hacerAnimatic(bc, d.motor, salida(`animatic-v${vueltas + 1}.mp4`), opAn(bc)); avisos.push(...an.avisos); guardarAnimatic(an.guion, "animatic-guion.json");
    const c2 = await criticar({ ...an, escenas: bc.escenas.escenas.length, ...(fallas.length ? { previas: fallas } : {}) }, vision, { umbral }); revision.critica = c2; avisos.push(...c2.avisos); log(`  [produccion] tras la nota ${vueltas}/${MAX_VUELTAS_CRITICO_ANIMATIC}: ${resumenCritica(c2)}`);
    crit = c2;
    // «atendida» = el crítico CONFIRMÓ que se corrigió (no que la sección validó); lo que sigue abierto queda en las notas de la biblia, redactado para una persona
    const nota = [...b.notas].reverse().find(n => n.de === "critico" && n.para === director);
    if (nota && fallas.length) {
      const v = c2.verificacion;
      nota.atendida = !!v && !v.abiertas.length;
      nota.resultado = !v ? `corregida, sin confirmación del crítico (no pudo ver la hoja): ${redactarAbiertas(fallas)}` : nota.atendida ? "corregida y confirmada por el crítico" : `abierta tras la corrección — ${redactarAbiertas(v.abiertas)}`;
      if (v && !nota.atendida) avisos.push(`Sigue abierta tras la vuelta al ${NOMBRE_DIRECTOR[director]}: ${redactarAbiertas(v.abiertas)}`.slice(0, 700));
    }
    puerta = decidirPuerta(crit, an.ritmo);
  }
  critica = crit;
  {
    const abiertas = !crit.pasa && puerta.vuelta ? (puerta.fallas ?? []) : [];
    if (vueltas || abiertas.length) critico = { vueltas, abiertas };
    if (vueltas && !crit.pasa) avisos.push(`El animatic sigue bajo el umbral (${crit.promedio} < ${umbral}) tras ${vueltas} vuelta(s) del crítico (tope ${MAX_VUELTAS_CRITICO_ANIMATIC}): sigo; el juez del montaje las recibe como fallas previas y decide la pieza.${abiertas.length ? ` Abiertas: ${redactarAbiertas(abiertas)}` : ""}`.slice(0, 900));
  }
  }
  if (critica) b.animatic = { ...(an.archivo ? { archivo: an.archivo } : {}), ...(an.hoja ? { hoja: an.hoja } : {}), ritmo: an.ritmo.map(r => ({ id: r.id, ok: r.ok, detalle: r.detalle })), critica: { fuente: critica.fuente, puntajes: critica.puntajes, promedio: critica.promedio, pasa: critica.pasa, culpable: critica.culpable, nota: critica.nota, ...(critica.fallas.length ? { fallas: critica.fallas } : {}) } };
  // 3. biblioteca: guardar lo nuevo, sumar apariciones de lo reutilizado
  let bibRes: ResultadoEpisodio["biblioteca"];
  if (bib && !solo) try { bibRes = guardarDeBiblia(bib, bc, { ahora: d.ahora?.() }); log(`  [produccion] biblioteca: nuevos ${bibRes.nuevos.join(", ") || "-"} · reutilizados ${bibRes.reutilizados.join(", ") || "-"}`); } catch (err) { avisos.push(`No pude guardar en la biblioteca: ${(err as Error).message}`); }
  // 4. producción (opcional)
  // voz, guion y subtítulo que objeta el juez del montaje vuelven al director responsable (revisarDesde, mismo presupuesto de la corrida) con la falla y su sección anterior; la biblia se corrige EN el mismo objeto
  const corregirSeccionJuez: CorregirSeccion = async (director, fallas) => {
    const rv = await revisarDesde(bc, director, { de: "juez", texto: textoParaResponsable(fallas), fallas }, entrada, d.esc, { ...opts, presupuesto: pc });
    if (rv.cambio && bibliaCompleta(rv.biblia)) { Object.assign(bc, rv.biblia); b = bc; return { cambio: true, biblia: bc, avisos: rv.avisos }; }
    return { cambio: false, avisos: rv.avisos };
  };
  // fallas previas OBLIGATORIAS del primer juicio del montaje: las que reenvió la persona + lo que el crítico del animatic dejó abierto (sin repetir ids)
  const fallasPrevias = [...(d.fallasPendientes ?? []), ...(critico?.abiertas ?? [])].filter((f, i, todas) => todas.findIndex(x => x.id === f.id) === i);
  let prod: ResultadoProduccion | undefined;
  if (d.producir) {
    if (!d.animar || !d.modeloAnimacion?.length) avisos.push(`Producción pedida, pero ${!d.animar ? "no hay animador por escena instalado (animarEscena)" : "el animador no tiene modelo"}: quedan la biblia y el animatic.`);
    else { prod = await producir(bc, an.guion, { corregirSeccion: corregirSeccionJuez, juez: d.juezFinal && visionConPresupuesto(d.juezFinal,pj,"juez"), ...(d.juzgar ? { juzgar: d.juzgar } : {}), puedeJuzgar: () => pj.usadas < pj.max, ...(d.observacionesPersona?.length ? { observacionesPersona: d.observacionesPersona } : {}), ...(fallasPrevias.length ? { fallasPendientes: fallasPrevias } : {}), ...(solo && d.soloCorreccion?.montajePrevio ? { previo: d.soloCorreccion.montajePrevio } : {}), ...(solo && d.soloCorreccion?.saltarPrimerJuicio ? { saltarPrimerJuicio: true } : {}), ...(d.correcciones ? { correcciones: d.correcciones } : {}), animar: d.animar, modelo: d.modeloAnimacion, ...(d.marca?.logo ? { marca: d.marca } : {}), ...(d.imagenLocal ? { imagenLocal: d.imagenLocal } : {}), ...(d.remotion ? { remotion: d.remotion } : {}), ...(d.ojo !== undefined ? { ojo: d.ojo } : {}), ...(d.voz ? { voz: d.voz } : {}), ...(d.audio ? { audio: d.audio } : {}), aviso: log, ...(d.motor ? { motor: d.motor } : {}), ...(salida("video.mp4") ? { out: salida("video.mp4")! } : {}), biblioteca: rigs(bc) }); avisos.push(...prod.avisos); }
  }
  const f = guardarBiblia(b);
  const ok = !(d.producir && e.serie === "homura-noticias") || (!!prod && !prod.ajustesPendientes);
  const presupuestoAgotado = motivoPresupuesto(cad.rechazos);
  if (presupuestoAgotado) avisos.push(presupuestoAgotado);
  return { ok: ok && !presupuestoAgotado, etapa: prod ? "produccion" : "animatic", biblia: b, ...(f ? { archivoBiblia: f } : {}), animatic: an, ...(critica ? { critica } : {}), ...(critico ? { critico } : {}), ...(revision ? { revision } : {}), ...(locucion ? { locucion } : {}), ...(bibRes ? { biblioteca: bibRes } : {}), ...(prod ? { produccion: prod } : {}), llamadas: p.usadas + pj.usadas + pc.usadas + pcr.usadas, topeLlamadas: p.max, llamadasPorRol: { ...p.porRol }, reservas: { juez: `${pj.usadas}/${pj.max}`, critico: `${pcr.usadas}/${pcr.max}`, correcciones: `${pc.usadas}/${pc.max}` }, avisos, ...(presupuestoAgotado ? { presupuestoAgotado } : {}) };
}
