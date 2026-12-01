import { VOZ_FIRME, RELATO_CORRIDO, ENTENDER_ANTES, PERSISTENCIA_VISUAL, NO_META } from "../guionEditorial";
import { correrRol, type ResultadoRol } from "../directorRoles";
import type { NivelDirector } from "../director";
import { GENEROS_MUSICA, ESTILOS_VISUALES } from "../guion";
import { ESCENARIOS_CODIGO, LUCES } from "../historia";
import {
  DIRECTORES, NOMBRE_DIRECTOR, BEATS_ESCENA, TIPOS_REPARTO, ESTILOS_ARTE, TECNICAS, PLANOS, LENTES, MOVIMIENTOS, DIRECCIONES_LUZ, SOMBRAS, TEMPERATURAS, ENERGIAS,
  ESCENAS_MIN, ESCENAS_MAX, ESCENA_DUR_MIN, ESCENA_DUR_MAX, PALABRAS_SEG_ESCENA, MAX_IMAGEN_LOCAL, MAX_CLIP_LOCAL, MAX_REMOTION, TECNICAS_POR_DEFECTO,
  validarSeccion, parsearRespuesta, palabras, nuevaBiblia, type Biblia, type Director, type Secciones, type Tecnica, type ContextoValidacion, type NotaVuelta, type ValidacionSeccion,
} from "./biblia";
import { ritmoVozDe, tablaTopesDeVoz } from "./biblia";
import { textoOferta, idsOfrecidos, type OfertaBiblioteca } from "./biblioteca";
import { textoReforzado, redactarAbiertas, type Falla } from "./veredicto";

/**
 * CADENA DE CINCO DIRECTORES (preproducción, fase 1). Cada director recibe la biblia ACUMULADA y entrega SU sección; su validador determinista la
 * acepta o le devuelve el motivo (reintenta con su escalera, como los roles del Director de video: `correrRol`). NOTA DE VUELTA: un director puede,
 * en vez de su sección, devolver UNA nota al director anterior («esto no se puede filmar porque…»); el anterior corrige con la nota y el que la mandó
 * vuelve a trabajar sobre la biblia corregida. Máximo una nota por director, todo queda en `biblia.notas` y `biblia.registro`.
 * PRESUPUESTO: tope de llamadas a la IA para toda la corrida (la corrida real corta usa 8); al agotarse, la cadena se detiene y dice qué faltó.
 */
export type EscalerasProduccion = Record<Director, NivelDirector[]>;
export interface EntradaProduccion {
  tema: string; dossier?: string; duracion?: number; aspecto?: string; tono?: string;
  /** Serie a la que pertenece el episodio (`pradera.serie/1`): el arte prioriza su reparto y su mundo. */
  serie?: string; id?: string;
  /** Técnicas disponibles hoy en este equipo (por defecto código, kit y 3d; imagen-local y clip-local solo si hay GPU configurada). */
  tecnicas?: readonly Tecnica[];
  /** Nombres que NO pueden aparecer en la locución, el reparto ni los títulos: el bot, su marca y su equipo (`nombresInternosDe`). El dossier que los cita como persona o producto del tema los exime. */
  nombresInternos?: readonly string[];
}
/** `porRol`: cuántas llamadas gastó cada rol (director, animador, locución, crítico, juez…): el mensaje de «tope agotado» las dice. */
export interface Presupuesto { max: number; usadas: number; porRol?: Record<string, number> }
export class PresupuestoAgotado extends Error { constructor(max: number) { super(`se agotó el presupuesto de ${max} llamada(s) a la IA de esta corrida`); this.name = "PresupuestoAgotado"; } }
export const nuevoPresupuesto = (max = Infinity): Presupuesto => ({ max, usadas: 0, porRol: {} });
/** RESERVA una llamada de forma síncrona (antes de cualquier await) y la anota al rol: sin saldo lanza sin llamar. Un solo contador por corrida, por referencia. */
export function reservarLlamada(p: Presupuesto, rol: string): void {
  if (p.usadas >= p.max) throw new PresupuestoAgotado(p.max);
  p.usadas++; const r = (p.porRol ??= {}); r[rol] = (r[rol] ?? 0) + 1;
}
/** «historia 3 · escenas 4 · animador 9»: lo que gastó cada rol, de mayor a menor. */
export const gastoPorRol = (p: Presupuesto): string => Object.entries(p.porRol ?? {}).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k} ${n}`).join(" · ");
/** Envuelve una escalera: cada llamada real descuenta del presupuesto; sin saldo, lanza sin llamar. */
export function conPresupuesto(niveles: NivelDirector[], p: Presupuesto, rol = "director"): NivelDirector[] {
  return niveles.map(n => ({ ...n, ia: async (s: string, pr: string) => { reservarLlamada(p, rol); return n.ia(s, pr); } }));
}
export interface OpcionesCadena {
  reintentos?: number; presupuesto?: Presupuesto; ahora?: () => Date;
  /** Biblioteca: lo que se le ofrece al Director de arte (se calcula cuando ya existen historia y escenas). */
  oferta?: (b: Biblia) => OfertaBiblioteca;
  onDirector?: (d: Director, n: NivelDirector) => void;
}
export interface ResultadoCadena { ok: boolean; biblia: Biblia; avisos: string[]; rechazos: string[]; llamadas: Record<Director, number>; faltan: Director[]; oferta?: OfertaBiblioteca; presupuestoAgotado: boolean }

const ceroLlamadas = (): Record<Director, number> => ({ historia: 0, escenas: 0, arte: 0, camara: 0, sonido: 0 });
const anterior = (d: Director): Director | undefined => DIRECTORES[DIRECTORES.indexOf(d) - 1];
const seccionesDe = (b: Biblia): Partial<Secciones> => Object.fromEntries(DIRECTORES.filter(d => b[d] !== undefined).map(d => [d, b[d]])) as Partial<Secciones>;

// ---------------------------------------------------------------- prompts (las reglas salen de las constantes del validador)
const NOTA_PROTOCOLO = (d: Director) => {
  const a = anterior(d);
  return a ? `NOTA DE VUELTA (una sola vez): si lo que entregó el ${NOMBRE_DIRECTOR[a]} NO se puede filmar o contradice al dossier, en vez de tu sección responde SOLO {"nota": {"texto": "qué no se puede y qué propones (5 palabras o más)"}}. Úsala solo si es imprescindible.` : "";
};
const CONTRATO: Record<Director, string> = {
  historia: `{"seccion":{"logline":"una frase (6-40 palabras)","tesis":{"texto":"qué afirma el episodio y por qué importa","fuentes":[1]},"gancho":"lo que atrapa en 2 s","arco":{"inicio":"...","giro":"...","cierre":"..."},"reparto":[{"id":"lupa","nombre":"Lupa","tipo":"${TIPOS_REPARTO.join("|")}","rol":"función en la historia","descripcion":"cómo es"}],"afirmaciones":[{"texto":"afirmación de hecho","fuentes":[1,4]}]}}`,
  escenas: `{"seccion":{"escenas":[{"n":1,"beat":"${BEATS_ESCENA.join("|")}","duracion":3,"lugar":"dónde (texto corto, reutilízalo igual si se repite)","sujetos":["<ids del reparto>"],"accion":"qué se VE hacer (verbo)","interaccion":"cómo se relacionan los sujetos","voz":{"quien":"<id del reparto>|narrador","texto":"la línea que se dice"}}]}}`,
  arte: `{"seccion":{"estilo":"${ESTILOS_ARTE.join("|")}","visual"?:"${ESTILOS_VISUALES.join("|")} (opcional: diorama de cartulina con cartel de capítulo, contador y subtítulos en tarjetas)","paleta":["#rrggbb", "... (3 a 6)"],"personajes":[{"id":"<id del reparto>","diseno":"forma, proporción, material","ancla":["rasgo fijo 1","rasgo fijo 2"],"color":"#rrggbb"} , {"id":"<id>","biblioteca":"<id de la biblioteca>"}],"mundo":{"nombre":"...","descripcion":"...","biblioteca"?:"<id>"},"lugares":[{"lugar":"<texto exacto del lugar de las escenas>","fondo":"${ESCENARIOS_CODIGO.join("|")}"}],"tecnicas":[{"escena":1,"elementos":[{"elemento":"qué pieza","tecnica":"${TECNICAS.join("|")}","motivo":"por qué esa técnica"}]}]}}`,
  camara: `{"seccion":{"escenas":[{"escena":1,"plano":"${PLANOS.join("|")}","lente":"${LENTES.join("|")}","movimiento":"${MOVIMIENTOS.join("|")}","motivo":"qué de la acción lo motiva","luz":{"clave":"${LUCES.join("|")}","direccion":"${DIRECCIONES_LUZ.join("|")}","sombras":"${SOMBRAS.join("|")}","color":"${TEMPERATURAS.join("|")}|#rrggbb"}}]}}`,
  sonido: `{"seccion":{"musica":{"genero":"${GENEROS_MUSICA.join("|")}","descripcion":"instrumentación y carácter","curva":[{"escena":1,"energia":"${ENERGIAS.join("|")}"}]},"voces":[{"quien":"<id que habla>|narrador","casting":"edad, timbre, ritmo","tono":"..."}],"sfx":[{"escena":1,"accion":"qué acción suena","sonido":"qué se oye","en":"short ENGLISH sound description: source, material, action (e.g. wooden drawer sliding open)"}]}}`,
};
const REGLAS: Record<Director, (tec: readonly Tecnica[]) => string[]> = {
  historia: () => ["La TESIS debe estar verificada en el dossier: cita sus fuentes por número ([n] del final del dossier). Cada afirmación de hecho va en «afirmaciones» con sus fuentes; no inventes cifras ni nombres.", "Gancho concreto (contraste, pregunta o consecuencia), arco inicio → giro → cierre, y un reparto de 1 a 6 protagonistas que ACTÚAN: personajes u objetos (una lupa, una carpeta, un interruptor) que hacen visible la idea."],
  escenas: () => [`De ${ESCENAS_MIN} a ${ESCENAS_MAX} escenas, la primera «gancho», la última «cierre» y al menos un «giro». Cada escena dura ${ESCENA_DUR_MIN} a ${ESCENA_DUR_MAX} s y su voz cabe: a ${PALABRAS_SEG_ESCENA} palabras por segundo más ~1 s de entrada y salida (si el pedido trae un TOPE DE VOZ POR ESCENA, ese ritmo y esa tabla mandan) (un gancho de 3 s lleva 4 o 5 palabras).`, "En CADA escena algo del reparto actúa (sujetos no vacío): una acción visible con verbo, no una lámina. Con dos o más sujetos, di cómo interactúan. Las cifras de la voz salen del dossier."],
  arte: tec => [`Técnicas disponibles hoy: ${tec.join(", ")} (las demás no). Topes por episodio: ${MAX_IMAGEN_LOCAL} imágenes locales y ${MAX_CLIP_LOCAL} clips locales. «codigo» = piezas dibujadas por el motor; «kit» = rigs y props de la biblioteca; «3d» = modelo 3D; «collage» = recortes ESTÁTICOS de papel y de fotos superpuestos que se mueven en stop-motion (borde de sticker, papel rasgado, cinta, letras recortadas tipo nota de rescate): ideal para explicar con fotos reales de la noticia, titulares y flechas de papel.`,
    ...(tec.includes("remotion") ? [`«remotion» = la escena ENTERA la anima el estudio Remotion (React, 2D) y entra como clip: elígela donde manda la LECTURA (tipografía cinética, un titular limpio, una UI o pantalla de app, una lista, un gráfico o una cifra que cuenta); no para personajes que actúan. A lo más ${MAX_REMOTION} escenas, nunca con «3d» en la misma escena; los demás elementos de esa escena los dibuja Remotion.`] : []), "Un diseño por miembro del reparto (o su id de biblioteca), un fondo por lugar y la técnica de cada elemento de cada escena con su motivo. Paleta corta y coherente con el tono."],
  camara: () => ["Cada plano, lente y movimiento lo MOTIVA la acción de la escena (escríbelo en «motivo»). Alterna al menos 3 planos en 4+ escenas; nunca 3 escenas seguidas con el mismo plano y movimiento; «sacudida» a lo más una vez.", "La luz cuenta la historia: clave, dirección, sombras y color por escena (cambia en el giro)."],
  sonido: () => ["Curva musical por escena que no sea plana (sube hacia el giro, resuelve en el cierre). Casting de voz para cada quien que habla (también «narrador»).", "Un efecto por cada acción física y al menos en la mitad de las escenas: cada cosa que se ve moverse suena. En cada efecto, «en» describe en INGLÉS (hasta 60 caracteres) qué suena: fuente, material y acción; es lo que se le pide al generador de efectos."],
};
export function promptSistemaProduccion(d: Director, tec: readonly Tecnica[] = TECNICAS_POR_DEFECTO): string {
  return [`Eres el ${NOMBRE_DIRECTOR[d]} de un episodio de video corto. Trabajas en CADENA: lees la biblia del episodio (lo que ya decidieron los directores anteriores, en ese orden: ${DIRECTORES.join(" → ")}) y entregas SOLO tu sección.`,
    ...REGLAS[d](tec), ...(d === "historia" || d === "escenas" ? [NO_META] : []), NOTA_PROTOCOLO(d), `Responde SOLO un objeto JSON válido (sin texto antes ni después; la clave de primer nivel es «seccion», o «nota»), con esta forma:\n${CONTRATO[d]}`].filter(Boolean).join("\n\n");
}
export function promptUsuarioProduccion(d: Director, b: Biblia, e: EntradaProduccion, o: { errores?: string[]; previo?: string; leccion?: string; oferta?: OfertaBiblioteca; nota?: NotaVuelta } = {}): string {
  const L = [`TEMA: ${e.tema}`, ...(e.duracion ? [`DURACIÓN OBJETIVO: ${e.duracion} s`] : []), ...(e.aspecto ? [`ASPECTO: ${e.aspecto}`] : []), ...(e.tono ? [`TONO: ${e.tono}`] : [])];
  if ((d === "historia" || d === "escenas") && e.dossier) L.push(`DOSSIER DE INVESTIGACIÓN (la única fuente de hechos y cifras):\n${e.dossier.slice(0, 9000)}`);
  if (e.serie === "homura-noticias") {
    L.push("Eres el equipo de producción. Ante el público habla directamente de los protagonistas del ejemplo y de la tecnología. Reserva los nombres de los bots, el proceso de producción y las notas de validación para la ficha interna. Si hay un laboratorio, muestra su entrada, la operación que decide y su salida observada. Si hay solo documentación, enseña el mecanismo atribuido a la fuente. Costos, limpieza y requisitos del tutorial quedan en la guía escrita salvo que sean el tema central.", VOZ_FIRME, NO_META);
    if (d === "historia" || d === "escenas") L.push(ENTENDER_ANTES, RELATO_CORRIDO);
    if (d !== "historia" && d !== "sonido") L.push(PERSISTENCIA_VISUAL);
    if (d === "historia") L.push("Abre con la noticia dicha de golpe o con una pregunta cotidiana. Identifica pronto quién hizo qué y por qué importa. Sigue un ejemplo desde la decisión inicial hasta su consecuencia. Cuenta como propio solo lo que el laboratorio ejecutó; lo demás es de la fuente, nombrada una vez. El cierre resuelve la pregunta inicial con la idea central en una frase afirmativa y termina invitando a comentar una decisión concreta.");
    if (d === "escenas") L.push(`TOPE DE VOZ POR ESCENA (a ${ritmoVozDe(e.serie)} palabras por segundo más ~1 s de entrada y salida; manda sobre cualquier otro ritmo): ${tablaTopesDeVoz(ritmoVozDe(e.serie))}. Cuenta las palabras de cada «voz.texto» y elige la duración con esta tabla antes de entregar. Cada escena es UNA oración completa (no empieza con «porque», «que», «ya que»… ni termina en coma); las cifras conservan sus calificadores de la investigación («al menos», «hasta», «cerca de») y su base de comparación; relato impersonal, sin primera persona.`);
    if (d === "escenas") L.push('Divide una explicación en más planos cuando un paso técnico, una comparación o una consecuencia merezcan verse por separado. Ajusta el número de planos a la duración y a una voz de 2,1 palabras por segundo. Muestra qué cambia y explica qué lo causa. Para continuar un gesto entre dos planos usa el mismo id en sujetos de ambos y añade al primero "enlaceSalida":{"sujeto":"id del reparto","estado":"aspecto, posición y dirección del movimiento al cortar"}. Omite el enlace cuando cambie el tema, necesites un corte expresivo o comience la despedida. La última voz invita a comentar una decisión que ahora se pueda tomar con lo aprendido.');
  }
  const sec = seccionesDe(b); delete (sec as Record<string, unknown>)[d];
  if (Object.keys(sec).length) L.push(`BIBLIA ACUMULADA (${FORMATO_SECCIONES(sec)}):\n${JSON.stringify(sec)}`);
  if (d === "arte" && o.oferta) L.push(textoOferta(o.oferta));
  if (o.nota) L.push(`NOTA DEL ${o.nota.de === "juez" ? "JUEZ" : NOMBRE_DIRECTOR[o.nota.de as Director] ?? "CRÍTICO"} PARA TI (atiéndela y entrega tu sección corregida): ${o.nota.texto}`);
  if (o.leccion) L.push(o.leccion);
  if (o.errores?.length) L.push(`TU ENTREGA ANTERIOR NO PASÓ. Corrige esto:\n- ${o.errores.join("\n- ")}`);
  if (o.previo) L.push(`TU ENTREGA ANTERIOR:\n${o.previo.slice(0, 6000)}`);
  // el contrato también al FINAL del mensaje: en la corrida real (2026-11-22) un modelo que no recibió el prompt de sistema escribió un guion en markdown
  L.push(`Entrega la sección «${d}» respondiendo SOLO este JSON (sin texto antes ni después, sin markdown):\n${CONTRATO[d]}`);
  return L.join("\n\n");
}
const FORMATO_SECCIONES = (s: Partial<Secciones>) => Object.keys(s).join(", ");

// ---------------------------------------------------------------- correr un director
interface Entrega { seccion?: unknown; nota?: string }
interface Pedido { nota?: NotaVuelta; puedeNota: boolean; errores?: string[]; previo?: string; reintentos?: number }
interface Motor {
  e: EntradaProduccion; esc: EscalerasProduccion; o: OpcionesCadena; p: Presupuesto; llamadas: Record<Director, number>; rechazos: string[]; avisos: string[];
  oferta?: OfertaBiblioteca;
}
const contexto = (m: Motor): ContextoValidacion => ({ dossier: m.e.dossier, tema: m.e.tema, duracionObjetivo: m.e.duracion, serie: m.e.serie, ...(m.e.nombresInternos?.length ? { nombresInternos: [...m.e.nombresInternos] } : {}), tecnicas: m.e.tecnicas ?? TECNICAS_POR_DEFECTO, ...(m.oferta ? { ofrecidos: idsOfrecidos(m.oferta) } : {}) });
async function correrDirector(m: Motor, d: Director, b: Biblia, pd: Pedido): Promise<ResultadoRol<Entrega>> {
  const ctx = contexto(m), antes = m.p.usadas, acum = seccionesDe(b);
  const validar = (t: string): ValidacionSeccion<Entrega> => {
    const r = parsearRespuesta(t, d);
    if (r.error) return { ok: false, errores: [r.error], avisos: [] };
    if (r.nota && pd.puedeNota && !r.seccion) return palabras(r.nota) >= 5 ? { ok: true, errores: [], avisos: [], valor: { nota: r.nota } } : { ok: false, errores: ["La nota debe explicar en 5 palabras o más qué no se puede filmar y qué propones."], avisos: [] };
    if (r.nota && pd.puedeNota && r.seccion) return { ok: true, errores: [], avisos: [], valor: { nota: r.nota } };          // mandó nota y sección: manda la nota (la sección se rehará sobre la biblia corregida)
    if (!r.seccion) return { ok: false, errores: [r.nota ? "Ya no puedes mandar notas en esta vuelta: entrega tu sección." : "Falta «seccion»."], avisos: [] };
    const v = validarSeccion(d, r.seccion, acum, ctx);
    return v.ok ? { ok: true, errores: [], avisos: v.avisos, valor: { seccion: v.valor } } : { ok: false, errores: v.errores, avisos: v.avisos };
  };
  const r = await correrRol<Entrega>({
    rol: d, niveles: m.esc[d], sistema: promptSistemaProduccion(d, ctx.tecnicas), reintentos: pd.reintentos ?? m.o.reintentos ?? 2, rechazos: m.rechazos, validar,
    prompt: (errores, previo, leccion) => promptUsuarioProduccion(d, b, m.e, { errores: errores.length ? errores : undefined, previo: previo || undefined, leccion: leccion || undefined, oferta: m.oferta, ...(pd.nota ? { nota: pd.nota } : {}) }),
    ...(pd.errores ? { errores: pd.errores } : {}), ...(pd.previo ? { previo: pd.previo } : {}),
  });
  m.llamadas[d] += m.p.usadas - antes;
  if (r.ok) m.o.onDirector?.(d, m.esc[d][r.nivel]);
  return r;
}
const registrar = (m: Motor, b: Biblia, d: Director, r: ResultadoRol<Entrega>, ahora: string, motivo?: string) =>
  b.registro.push({ director: d, modelo: m.esc[d][r.nivel]?.nombre ?? "-", llamadas: r.llamadas, ok: r.ok, fecha: ahora, ...(motivo ? { motivo } : !r.ok ? { motivo: r.errores.join(" · ").slice(0, 300) } : {}) });
const poner = (b: Biblia, d: Director, v: unknown, ahora: string) => { (b as unknown as Record<string, unknown>)[d] = v; b.version++; b.actualizada = ahora; };

/** Preproducción completa: los cinco directores en orden, con notas de vuelta y presupuesto. Nunca lanza por la IA: si un director no entrega, `ok:false` y `faltan`. */
export async function preproducir(e: EntradaProduccion, esc: EscalerasProduccion, o: OpcionesCadena = {}, biblia?: Biblia): Promise<ResultadoCadena> {
  for (const d of DIRECTORES) if (!esc[d]?.length) throw new Error(`El ${NOMBRE_DIRECTOR[d]} no tiene un modelo con que trabajar.`);
  if (!String(e.tema ?? "").trim()) throw new Error("A la producción le falta el tema (por ejemplo el titular de la noticia).");
  const ahora = () => (o.ahora ? o.ahora() : new Date()).toISOString(), p = o.presupuesto ?? nuevoPresupuesto();
  const m: Motor = { e, esc: Object.fromEntries(DIRECTORES.map(d => [d, conPresupuesto(esc[d], p, d)])) as EscalerasProduccion, o, p, llamadas: ceroLlamadas(), rechazos: [], avisos: [] };
  const b = biblia ?? nuevaBiblia({ id: e.id ?? `ep-${ahora().slice(0, 10)}`, tema: e.tema, dossier: e.dossier, serie: e.serie, aspecto: e.aspecto, duracionObjetivo: e.duracion, ahora: o.ahora?.() });
  const notaUsada = new Set<Director>(b.notas.map(n => n.de).filter((x): x is Director => x !== "critico" && x !== "juez"));
  const fin = (faltan: Director[]): ResultadoCadena => ({ ok: !faltan.length, biblia: b, avisos: m.avisos, rechazos: m.rechazos, llamadas: m.llamadas, faltan, ...(m.oferta ? { oferta: m.oferta } : {}), presupuestoAgotado: p.usadas >= p.max && !!faltan.length });
  for (let i = 0; i < DIRECTORES.length; i++) {
    const d = DIRECTORES[i];
    if (b[d] !== undefined) continue;                                  // biblia a medio hacer: se retoma donde quedó
    if (d === "arte" && o.oferta) try { m.oferta = o.oferta(b); } catch (err) { m.avisos.push(`No pude consultar la biblioteca: ${(err as Error).message}`); }
    let r = await correrDirector(m, d, b, { puedeNota: i > 0 && !notaUsada.has(d) });
    if (r.ok && r.valor?.nota) {
      const prev = anterior(d)!, nota: NotaVuelta = { de: d, para: prev, texto: r.valor.nota, fecha: ahora(), atendida: false };
      notaUsada.add(d); b.notas.push(nota); registrar(m, b, d, r, ahora(), `nota de vuelta al ${NOMBRE_DIRECTOR[prev]}`);
      const rp = await correrDirector(m, prev, { ...b, [prev]: undefined } as Biblia, { nota, puedeNota: false, previo: JSON.stringify({ seccion: b[prev] }) });
      registrar(m, b, prev, rp, ahora(), rp.ok ? `corrigió por la nota del ${NOMBRE_DIRECTOR[d]}` : undefined);
      if (rp.ok && rp.valor?.seccion) { poner(b, prev, rp.valor.seccion, ahora()); nota.atendida = true; nota.resultado = "corregida"; }
      else { nota.resultado = `no pudo corregir: ${rp.errores.join(" · ").slice(0, 200)}`; m.avisos.push(`El ${NOMBRE_DIRECTOR[prev]} no pudo atender la nota del ${NOMBRE_DIRECTOR[d]}; sigo con su versión anterior.`); }
      r = await correrDirector(m, d, b, { puedeNota: false });
    }
    if (!r.ok || !r.valor?.seccion) { registrar(m, b, d, r, ahora()); m.avisos.push(`El ${NOMBRE_DIRECTOR[d]} no entregó una sección válida${p.usadas >= p.max ? " (presupuesto de llamadas agotado)" : ""}: ${r.errores.join(" · ").slice(0, 240)}`); return fin(DIRECTORES.slice(i)); }
    registrar(m, b, d, r, ahora()); poner(b, d, r.valor.seccion, ahora());
    for (const a of r.avisos) m.avisos.push(`${d}: ${a}`);
  }
  return fin([]);
}

const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [c]) => (a < c ? -1 : 1)).map(([k, x]) => [k, canon(x)])) : v);
const mismoContenido = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/**
 * Devuelve la biblia al director `d` con una nota (del crítico ciego, del juez del montaje o de una regla medida) y re-valida lo que viene después: cada
 * sección posterior que ya no calza con la corregida se rehace con su motivo. Es transaccional: si algo no se puede rehacer, la biblia queda como estaba.
 * Si el director no pudo atender la nota (respuesta inválida o IDÉNTICA a su sección anterior) reintenta UNA vez con la nota reforzada (falla + su salida
 * anterior + por qué no sirvió); si tampoco, la nota queda en `biblia.notas` como abierta, con sus fallas redactadas para una persona.
 * `nota.fallas` = fallas localizadas del juez (opcional): `texto` ya debería traerlas (`textoParaResponsable`).
 */
export async function revisarDesde(b: Biblia, d: Director, nota: { de: NotaVuelta["de"]; texto: string; fallas?: readonly Falla[] }, e: EntradaProduccion, esc: EscalerasProduccion, o: OpcionesCadena = {}): Promise<ResultadoCadena & { cambio: boolean }> {
  const ahora = () => (o.ahora ? o.ahora() : new Date()).toISOString(), p = o.presupuesto ?? nuevoPresupuesto();
  const m: Motor = { e, esc: Object.fromEntries(DIRECTORES.map(x => [x, conPresupuesto(esc[x], p, x)])) as EscalerasProduccion, o, p, llamadas: ceroLlamadas(), rechazos: [], avisos: [] };
  const copia: Biblia = JSON.parse(JSON.stringify(b)), registro: NotaVuelta = { de: nota.de, para: d, texto: nota.texto, fecha: ahora(), atendida: false, ...(nota.fallas?.length ? { fallas: nota.fallas.map(f => f.id) } : {}) };
  const fin = (cambio: boolean, faltan: Director[] = []) => ({ ok: !faltan.length, cambio, biblia: cambio ? copia : b, avisos: m.avisos, rechazos: m.rechazos, llamadas: m.llamadas, faltan, ...(m.oferta ? { oferta: m.oferta } : {}), presupuestoAgotado: p.usadas >= p.max });
  if (d === "arte" && o.oferta) try { m.oferta = o.oferta(copia); } catch { /* sin biblioteca */ }
  const seccionPrevia = copia[d];
  const intento = (texto: string, reintentos?: number) => correrDirector(m, d, { ...copia, [d]: undefined } as Biblia, { nota: { ...registro, texto }, puedeNota: false, previo: JSON.stringify({ seccion: seccionPrevia }), ...(reintentos !== undefined ? { reintentos } : {}) });
  const malo = (x: ResultadoRol<Entrega>): string | undefined => (!x.ok || !x.valor?.seccion ? `la respuesta no fue válida: ${x.errores.join(" · ").slice(0, 300) || "sin sección"}` : mismoContenido(x.valor.seccion, seccionPrevia) ? "devolviste la misma sección que antes: no atendiste ninguna de las fallas" : undefined);
  const quien = nota.de === "critico" ? "crítico ciego" : nota.de === "juez" ? "juez" : NOMBRE_DIRECTOR[nota.de];
  let r = await intento(nota.texto), porQue = malo(r);
  if (porQue) {
    registrar(m, copia, d, r, ahora(), `no atendió la nota del ${quien} (${porQue.slice(0, 120)}); reintento con la nota reforzada`);
    m.avisos.push(`El ${NOMBRE_DIRECTOR[d]} no atendió la nota a la primera (${porQue.slice(0, 120)}): reintento con la nota reforzada.`);
    r = await intento(textoReforzado(nota.texto, r.texto, porQue), 0); porQue = malo(r);
  }
  registrar(m, copia, d, r, ahora(), !porQue ? `corrigió por la nota del ${quien}` : undefined);
  if (porQue || !r.valor?.seccion) {
    registro.resultado = `no pudo corregir: ${porQue ?? ""}${nota.fallas?.length ? ` · falla abierta — ${redactarAbiertas(nota.fallas)}` : ""}`.slice(0, 700); b.notas.push(registro); b.registro.push(...copia.registro.slice(b.registro.length));
    m.avisos.push(`El ${NOMBRE_DIRECTOR[d]} no pudo atender la nota; la biblia quedó como estaba.`); return fin(false, [d]);
  }
  poner(copia, d, r.valor.seccion, ahora());
  for (const x of DIRECTORES.slice(DIRECTORES.indexOf(d) + 1)) {
    if (copia[x] === undefined) continue;
    if (x === "arte" && o.oferta) try { m.oferta = o.oferta(copia); } catch { /* sin biblioteca */ }
    const v = validarSeccion(x, copia[x], seccionesDe({ ...copia, [x]: undefined } as Biblia), contexto(m));
    if (v.ok) continue;
    const rx = await correrDirector(m, x, { ...copia, [x]: undefined } as Biblia, { puedeNota: false, errores: [`El ${NOMBRE_DIRECTOR[d]} cambió su sección; la tuya ya no calza:`, ...v.errores], previo: JSON.stringify({ seccion: copia[x] }) });
    registrar(m, copia, x, rx, ahora(), rx.ok ? `rehecha tras la corrección del ${NOMBRE_DIRECTOR[d]}` : undefined);
    if (!rx.ok || !rx.valor?.seccion) { registro.resultado = `la corrección no calzó con «${x}»: ${rx.errores.join(" · ").slice(0, 200)}`; b.notas.push(registro); b.registro.push(...copia.registro.slice(b.registro.length)); m.avisos.push(`La corrección del ${NOMBRE_DIRECTOR[d]} obligaba a rehacer «${x}» y no se pudo; la biblia quedó como estaba.`); return fin(false, [x]); }
    poner(copia, x, rx.valor.seccion, ahora());
  }
  registro.atendida = true; registro.resultado = "corregida"; copia.notas.push(registro);
  return fin(true);
}
