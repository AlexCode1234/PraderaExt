import type { FlowTemplate } from "./types";
import { conNoMeta } from "./runner/guionEditorial";

const campos = [
  "temaVisual (hasta 32 caracteres, nombre de la técnica)",
  "preguntaVisual (hasta 75, una pregunta concreta que resuelve el ejemplo)",
  "origenVisual (hasta 26, entidad o entrada)", "relacionVisual (hasta 22, relación o acción)",
  "destinoVisual (hasta 26, entidad o salida)", "muestraVisual (hasta 200, fragmento legible del ejemplo; usa ↵ para separar líneas)",
  "resultadoVisual (hasta 95, respuesta concreta a la pregunta)",
].join(", ");

export function actualizarLeccionesLunita(actual: FlowTemplate): FlowTemplate | undefined {
  if (actual.id !== "lunita-ia-explicada") return;
  const plantilla = structuredClone(actual);
  const flujo = plantilla.flows?.find(f => f.id === "lecciones");
  const imagen = flujo?.steps.find(s => s.id === "ilustrar" && s.kind === "localimage");
  const redactar = flujo?.steps.find(s => s.id === "redactar" && s.kind === "llm");
  if (imagen?.kind !== "localimage" || redactar?.kind !== "llm" || imagen.fichaDidactica) return;
  imagen.fichaDidactica = "{{steps.editorial}}";
  imagen.title = "Dibujar el ejemplo con rótulos legibles";
  redactar.prompt += "\nEn el mismo JSON editorial incluye estos campos adicionales de texto para una lámina: " + campos +
    ". La flecha se lee como origen → relación → destino. Usa los mismos nombres y datos en la pregunta, el esquema, el ejemplo y la respuesta. Describe esta misma lámina en el texto alternativo. Copia código y resultados con precisión. Distingue un ejemplo ilustrativo de una medición.";
  plantilla.version++;
  return plantilla;
}

/**
 * Dirección editorial de Lunita (2026-11-27): el mismo criterio que rige los videos de Homura, Canelo y Bruno, llevado a un post escrito con lámina.
 * Entender antes de contar, relato corrido entre los campos y voz firme: lo que la fuente sustenta se afirma, lo que nadie sabe queda fuera.
 */
export const DIRECCION_LUNITA = "DIRECCIÓN EDITORIAL. Antes de escribir entiende el tema: quién lo hizo y qué hace, qué problema resuelve, por qué importa ahora y qué le cambia a quien lee (su plata, su tiempo o lo que puede construir). Ve más allá del anuncio: cuenta la consecuencia, no solo la novedad. Escribe gancho, explicacion, ejemplo y cierre como UN relato corrido: cada campo continúa el anterior con un conector o un pronombre y ninguno vuelve a presentar el tema. El gancho dice la noticia de golpe o una pregunta cotidiana. Afirma lo que la fuente sustenta, nombrándola una vez; lo que nadie sabe queda fuera del post (el detalle y los pendientes van en fuentes). El cierre da tu lectura en primera persona en una frase afirmativa y termina con una pregunta concreta para quien lee.";

export function actualizarDireccionLunita(actual: FlowTemplate): FlowTemplate | undefined {
  if (actual.id !== "lunita-ia-explicada") return;
  const plantilla = structuredClone(actual);
  let cambios = false;
  for (const flujo of plantilla.flows ?? []) {
    for (const s of flujo.steps) {
      if (s.kind !== "llm" || s.id !== "redactar") continue;
      // el post escrito puede firmar con la marca: NO_META (solo para la locución) se retira si una migración anterior lo dejó
      const limpio = conNoMeta(s.prompt, "");
      if (limpio !== s.prompt) { s.prompt = limpio; cambios = true; }
      if (!s.prompt.includes(DIRECCION_LUNITA)) { s.prompt += "\n" + DIRECCION_LUNITA; cambios = true; }
    }
  }
  if (!cambios) return;
  const principal = plantilla.flows?.find(f => f.id === "principal");
  if (principal) plantilla.steps = principal.steps;
  plantilla.version++;
  return plantilla;
}

/**
 * Suministro diario de lunita (2026-11-28, decisión del autor: «lunita todas las mañanas en LinkedIn, con mi aprobación»).
 *  - «Noticias y modelos» corre a las 07:00 (antes 10:20): la pieza queda esperando tu aprobación ANTES del cupo de las 08:30 (ventana hasta las 10:00).
 *    Solo se mueve si el horario sigue siendo el de fábrica (`20 10 * * *`); un horario que cambiaste tú se respeta.
 *  - Sin novedad (no llegó un lanzamiento fechado, la novedad ya tenía borrador o no hubo evidencia): en vez de terminar, corre «Lecciones prácticas»
 *    (`lecciones`, la misma producción del jueves; su tema sale del temario sin repetir según `lunita_borradores`).
 * Nada sale sin ti: la tarjeta de LinkedIn de las lecciones tiene revisión obligatoria y la pieza espera tu aprobación y su cupo.
 * Se reconoce por id de plantilla y de tarjetas (nunca por nombre) y es idempotente: la tarjeta `leccion-del-dia` marca que ya se aplicó.
 */
export const CRON_NOTICIAS_FABRICA = "20 10 * * *";
export const CRON_NOTICIAS_LUNITA = "0 7 * * *";
export const PASO_LECCION_DEL_DIA = "leccion-del-dia";
export function actualizarSuministroLunita(actual: FlowTemplate): FlowTemplate | undefined {
  if (actual.id !== "lunita-ia-explicada") return;
  const plantilla = structuredClone(actual);
  const noticias = plantilla.flows?.find(f => f.id === "noticias"), lecciones = plantilla.flows?.find(f => f.id === "lecciones");
  if (!noticias || !lecciones || noticias.steps.some(s => s.id === PASO_LECCION_DEL_DIA)) return;
  const paso = (id: string) => noticias.steps.find(s => s.id === id);
  const hayRss = paso("hay-rss"), nueva = paso("nueva"), sinEvidencia = paso("sin-evidencia"), disparo = noticias.steps[0];
  // la forma que se conoce (fábrica v8 en adelante); si la plantilla ya no la tiene (la editaste), no se toca
  if (hayRss?.kind !== "logic" || hayRss.op !== "if" || nueva?.kind !== "logic" || nueva.op !== "if" || sinEvidencia?.kind !== "notify" || noticias.steps.at(-1) !== sinEvidencia) return;
  if (hayRss.else == null) hayRss.else = PASO_LECCION_DEL_DIA;           // no llegó un lanzamiento fechado
  if (nueva.then == null) nueva.then = PASO_LECCION_DEL_DIA;             // la novedad ya tenía borrador
  // «sin evidencia» es la última tarjeta: sigue a la lección, que queda al final
  noticias.steps.push({ id: PASO_LECCION_DEL_DIA, kind: "logic", op: "call", title: "Sin novedad: preparar una lección práctica", flow: "lecciones", saveAs: "leccion" } as FlowTemplate["steps"][number]);
  if (disparo?.kind === "trigger" && disparo.trigger === "cron" && disparo.cron === CRON_NOTICIAS_FABRICA) {
    disparo.cron = CRON_NOTICIAS_LUNITA; disparo.title = "Revisar a las 07:00 (lista antes del cupo de las 08:30)";
  }
  if (plantilla.flows?.[0]) plantilla.steps = plantilla.flows[0].steps;
  plantilla.version++;
  return plantilla;
}

/**
 * (2026-11-28, el autor sobre la pieza bd62df9a): el post terminaba con la ficha interna de verificación («Técnica: … dato: … fecha: no indicada …; fuente: <url>.
 * Ejemplo ilustrativo, no medición.»), que en LinkedIn se lee como formulario. El texto PUBLICADO cierra con una sola línea «Fuente: <url>» (la fuente que
 * se consultó: `steps.candidata.url`); la verificación completa (`steps.editorial.fuentes`) se conserva en el .md de la corrida («Guardar texto…») y en su
 * salida. Solo cambia las tarjetas de LinkedIn que tenían esa línea, por id de plantilla; idempotente.
 */
export const LINEA_FICHA_INTERNA = "{{steps.editorial.fuentes}}";
export const LINEA_FUENTE_PUBLICADA = "Fuente: {{steps.candidata.url}}";
export function actualizarFuenteLunita(actual: FlowTemplate): FlowTemplate | undefined {
  if (actual.id !== "lunita-ia-explicada") return;
  const plantilla = structuredClone(actual);
  let cambios = false;
  for (const flujo of plantilla.flows ?? []) {
    if (!flujo.steps.some(s => (s as { saveAs?: string }).saveAs === "candidata")) continue;            // sin la fuente consultada no hay URL que poner
    for (const s of flujo.steps) {
      if (s.kind !== "notify" || s.channel !== "linkedin" || typeof s.message !== "string" || !s.message.includes(LINEA_FICHA_INTERNA)) continue;
      s.message = s.message.split(LINEA_FICHA_INTERNA).join(LINEA_FUENTE_PUBLICADA);
      cambios = true;
    }
  }
  if (!cambios) return;
  if (plantilla.flows?.[0]) plantilla.steps = plantilla.flows[0].steps;
  plantilla.version++;
  return plantilla;
}

const LAMINAS_LUNITA = "Si para demostrar el ejemplo necesitas más espacio, devuelve laminasVisuales como un array de 2 a 5 objetos con tipo (explicacion, codigo o resultado), titulo (hasta 70 caracteres) y contenido (hasta 460). La portada ya introduce el tema. Usa láminas adicionales para entradas concretas, ejecución completa y salida observable, cada una con información distinta. En código incluye los fragmentos completos y en el resultado muestra filas o valores. Si el ejemplo es ficticio indícalo y distingue su salida esperada de una ejecución real. Para una noticia breve que se explica bien en la portada, omite laminasVisuales.";

export function actualizarLaminasLunita(actual: FlowTemplate): FlowTemplate | undefined {
  if (actual.id !== "lunita-ia-explicada") return;
  const plantilla = structuredClone(actual);
  let cambios = false;
  for (const flujo of plantilla.flows ?? []) {
    const imagen = flujo.steps.find(s => s.id === "ilustrar" && s.kind === "localimage");
    const redactar = flujo.steps.find(s => s.id === "redactar" && s.kind === "llm");
    if (imagen?.kind !== "localimage" || (!imagen.fichaDidactica && !imagen.fichaNoticia) || redactar?.kind !== "llm") continue;
    if (!redactar.prompt.includes(LAMINAS_LUNITA)) {
      redactar.prompt += "\n" + LAMINAS_LUNITA;
      cambios = true;
    }
    for (const tarjeta of flujo.steps) {
      if (tarjeta.kind !== "notify" || tarjeta.channel !== "linkedin" || tarjeta.image !== "{{steps.imagen.archivo}}") continue;
      delete tarjeta.image;
      tarjeta.images = "{{steps.imagen.archivos}}";
      cambios = true;
    }
  }
  if (!cambios) return;
  const primero = plantilla.flows?.[0];
  if (primero && plantilla.steps) plantilla.steps = primero.steps;
  plantilla.version++;
  return plantilla;
}

/** Los borradores de noticias de versiones anteriores usaban el modelo de imagen para escribir toda la infografía. */
export function actualizarNoticiasLunita(actual: FlowTemplate): FlowTemplate | undefined {
  if (actual.id !== "lunita-ia-explicada") return;
  const plantilla = structuredClone(actual);
  let cambios = false;
  const grupos = [plantilla.steps, ...(plantilla.flows?.filter(f => f.id === "noticias").map(f => f.steps) ?? [])];
  for (const steps of grupos) {
    const tarjeta = steps?.find(s => s.id === "ilustrar" && s.kind === "localimage");
    if (tarjeta?.kind !== "localimage" || tarjeta.fichaDidactica || tarjeta.fichaNoticia) continue;
    tarjeta.fichaNoticia = "{{steps.editorial}}";
    tarjeta.title = "Dibujar el texto comprobado de la noticia";
    cambios = true;
  }
  if (!cambios) return;
  plantilla.version++;
  return plantilla;
}
