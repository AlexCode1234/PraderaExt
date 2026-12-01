import type { LlamarIA } from "../director";
import { NO_META } from "../guionEditorial";
import { validarFallas, type Falla } from "../veredicto";
import { jsonTolerante, type Biblia, type Secciones } from "./biblia";

/**
 * JUEZ DE LOCUCIÓN (2026-11-27): lee SOLO el texto de las voces, en orden, y marca las frases que describen el video en vez de contar su contenido
 * (anuncian lo que viene, vuelven a la pregunta, nombran el giro o el cierre, dicen que algo es recreación o que no se ejecutó). Sin lista de palabras:
 * es un juicio de lectura, por eso va a un modelo. UNA llamada por guion con el modelo más barato de la cadena (más un reintento solo si la respuesta
 * no es un JSON válido). Devuelve `Falla[]` localizadas (escena, campo «voz») que el motor enruta con `revisarDesde` (nota de tipo «juez»).
 * Los nombres del bot y de la marca NO se juzgan aquí: los atrapa `fallasDeNombres`, determinista.
 */
export const MAX_FALLAS_LOCUCION = 8;

export function promptSistemaJuezLocucion(nombres: readonly string[] = []): string {
  return ["Eres el juez de locución de un video corto. Lees SOLO el texto de las voces, escena por escena, y señalas las frases META: las que hablan del video en lugar de contar su contenido.",
    NO_META,
    "Marca una frase solo si es meta de verdad (anuncia lo que viene, vuelve a la pregunta, nombra el giro, el cierre o la estructura, habla de la pantalla o de lo que se ve, dice que algo es una recreación o que no se ejecutó, comenta el proceso de producción). Una frase que cuenta un hecho, una causa o una consecuencia NO es meta, aunque sea dramática. Si ninguna lo es, la lista va vacía.",
    `Responde SOLO JSON: {"fallas":[{"id":"f1","donde":{"escena":3,"campo":"voz"},"que":"la frase y por qué describe el video","como_corregir":"el hecho que quería señalar, dicho directo","responsable":"escenas"}]}. Máximo ${MAX_FALLAS_LOCUCION} fallas.`,
    ...(nombres.length ? [`Nombres del equipo a vigilar: ${nombres.join(", ")}. Abren una oración con mayúscula y la revisión automática no puede saber si son el nombre de un bot o una palabra común: marca la frase solo si ahí nombran a un bot o al equipo que produce el video (no si son una palabra corriente del idioma).`] : [])].join("\n\n");
}
export const promptUsuarioJuezLocucion = (b: Pick<Secciones, "escenas">, errores: readonly string[] = []): string => [
  "Voces del video, en orden (la escena y su momento entre paréntesis):",
  ...b.escenas.escenas.map(e => `Escena ${e.n} (${e.beat}) — ${e.voz.quien}: ${e.voz.texto}`),
  ...(errores.length ? [`Tu respuesta anterior no sirvió: ${errores.join(" ")}`] : []),
].join("\n");

export interface ResultadoJuezLocucion { fallas: Falla[]; avisos: string[]; llamadas: number }
/** Nunca lanza: una llamada caída o una respuesta inválida (tras un reintento) dejan `fallas` vacías y un aviso. */
export async function juzgarLocucion(b: Pick<Biblia & Secciones, "escenas">, llamar: LlamarIA, o: { reintentos?: number; nombres?: readonly string[] } = {}): Promise<ResultadoJuezLocucion> {
  const avisos: string[] = [], n = b.escenas.escenas.length;
  let llamadas = 0, errores: string[] = [];
  for (let k = 0; k <= (o.reintentos ?? 1); k++) {
    llamadas++;
    let texto = "";
    try { texto = await llamar(promptSistemaJuezLocucion(o.nombres), promptUsuarioJuezLocucion(b, errores)); }
    catch (e) { avisos.push(`El juez de locución no pudo mirar las voces: ${(e as Error).message}`.slice(0, 240)); return { fallas: [], avisos, llamadas }; }
    let crudo: unknown;
    try { crudo = (jsonTolerante(texto) as { fallas?: unknown }).fallas ?? []; } catch { errores = ["La respuesta no es JSON: {\"fallas\":[…]}."]; continue; }
    const lista = Array.isArray(crudo) ? crudo.slice(0, MAX_FALLAS_LOCUCION).map(x => (x && typeof x === "object" ? { ...(x as object), donde: { ...((x as { donde?: object }).donde ?? {}), campo: "voz" } } : x)) : crudo;
    const v = validarFallas(lista, { escenas: n, exigirEscena: true });
    if (!v.ok) { errores = v.errores; continue; }
    return { fallas: v.fallas.map(f => ({ ...f, id: `loc-${f.id}` })), avisos, llamadas };
  }
  avisos.push(`El juez de locución no entregó un veredicto válido (${errores.join(" ").slice(0, 160)}): la locución sigue sin revisar.`);
  return { fallas: [], avisos, llamadas };
}
