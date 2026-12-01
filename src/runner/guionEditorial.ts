/**
 * La locución cuenta la historia; el rigor vive en el dossier y en el texto escrito.
 * Tres casos: se probó (se cuenta el resultado), lo afirma una fuente (se cuenta atribuido una vez), nadie lo sabe (no entra).
 */
export const VOZ_FIRME = "VOZ FIRME: la locución cuenta qué pasó, cómo funciona y qué cambia para quien mira. Si el cuaderno del laboratorio ejecutó una prueba, cuenta su resultado como propio y con sus números. Si no hubo prueba, cuenta lo que afirma la fuente como hecho de esa fuente, nombrándola una vez. Lo que nadie sabe queda fuera del video. La voz y los rótulos nunca narran el proceso de producción ni lo que no se probó, no se midió o falta por saber: esas notas van en el texto escrito de la publicación. La idea central se anuncia en el gancho y se repite, resuelta, en el cierre.";

/** Primero se entiende la historia completa (quién, por qué, qué pierde cada uno, qué le cambia al público); después se cuenta. */
export const ENTENDER_ANTES = "ENTENDER ANTES DE CONTAR: antes de escribir, contesta con el dossier estas preguntas: quién es cada involucrado y qué hace, en una frase; qué pasó; por qué lo hizo cada parte, qué gana y qué pierde; y qué le cambia a quien mira (su plata, su tiempo, lo que ve o lo que decide). El video cuenta esa cadena de causas, no el titular: presenta a cada involucrado la primera vez que aparece («Muse, el asistente de compras de Meta»), explica el motivo del conflicto con un ejemplo concreto y llega a la consecuencia para el público. Ve más allá de la noticia: cuando una pieza de la cadena no esté escrita en el dossier, razónala desde los hechos que sí están y dila como consecuencia razonada, en relato impersonal (sin primera persona).";

/** La imagen continúa igual que la voz: los elementos persisten y se transforman entre escenas. */
export const PERSISTENCIA_VISUAL = "PERSISTENCIA VISUAL: lo que se ve también avanza de escena en escena. Elige los elementos que cargan la idea (un flujo de partículas, un objeto, un personaje) y hazlos seguir vivos en la escena siguiente transformados por lo que se acaba de contar: se reordenan, se agrupan, cambian de color, son llevados a otro lugar o pasan de una mano a otra. La escena nueva parte del estado en que quedó la anterior (mismo id en «sujetos» y «enlaceSalida» con su aspecto, posición y dirección al cortar), no de un cuadro en blanco. Entran actores nuevos cuando el relato los nombra, y se corta en limpio solo cuando cambia de verdad el tema. Usa las escenas que el relato necesite: para un minuto, entre 7 y 10.";

/** La locución es un relato que avanza, no una idea suelta por escena. */
export const RELATO_CORRIDO = "RELATO CORRIDO: antes de repartir escenas escribe la locución completa de corrido, como la contaría una persona a otra: la noticia dicha de golpe o la pregunta que abre → «te cuento por qué» → la causa → la consecuencia → la decisión que queda para quien mira. Después córtala en las escenas por sus pausas naturales, sin reescribirla en frases sueltas. Una oración larga puede repartirse en dos o tres escenas seguidas, cortada en sus comas: la voz sigue mientras la imagen cambia. No acortes el relato para que cada escena tenga su propia frase completa. Cada línea continúa la anterior: empieza con un conector (porque, por eso, pero, entonces, y ahora) o retoma con un pronombre lo que se acaba de nombrar; no vuelve a presentar el tema ni repite el nombre completo del sujeto en cada escena. Leídas seguidas, las voces suenan como un solo relato y no como una lista de datos. El cierre le deja al público la decisión que plantea la historia, en una pregunta concreta con sus dos lados.";

/** La locución cuenta el contenido: ni el bot ni la marca ni el video como objeto de la frase (2026-11-27, reclamo del autor sobre Homura, Canelo y Bruno). */
export const NO_META = "NI BOT NI PANTALLA. La locución, los rótulos y los títulos nunca nombran al bot ni al equipo que produce el video, ni en tercera persona ni como personaje del reparto (la marca del cliente sí puede nombrarse cuando es parte del contenido): el protagonista es quien vive el ejemplo (la función, el servicio, quien compra o programa). La voz cuenta el contenido y nunca describe el video, la pantalla, el orden de la explicación ni el proceso de producción: no anuncia lo que viene, no vuelve a la pregunta, no nombra el giro ni el cierre, no dice que algo es recreación o que no se ejecutó. Prueba: si la frase pierde sentido sin el video delante, es meta y se reescribe como el hecho que quería señalar.";

/** Encabezado con que se reconoce el párrafo NO_META en plantillas vivas; `conNoMeta` lo reemplaza (o lo retira con `""`) de forma idempotente. */
export const ENCABEZADO_NO_META = "NI BOT NI PANTALLA.";
export const conNoMeta = (texto: string, nuevo: string): string => texto.replace(/(\n?)NI BOT NI PANTALLA\.[^\n]*/, (_m, nl: string) => (nuevo ? nl + nuevo : ""));

/** Contrato editorial del Director, también cuando el tema selecciona otra skill. */
export const REGLAS_NARRATIVAS = [
  "## GUION QUE SE ENTIENDE ANTES DE ANIMARLO",
  "Escribe para que una persona pueda explicar la idea central después de escucharte UNA vez. Una sola promesa por video: gancho → explicación → ejemplo visible → consecuencia o remate que responde al gancho → acción relacionada.",
  "GANCHO en los primeros 2 segundos: una pregunta concreta, un contraste verificable o una consecuencia sorprendente. Nombra pronto de qué hablas. No leas el título de una noticia ni abras con introducciones vacías. Humor: preparación y remate comprensibles, sin deformar el hecho.",
  "Cada escena explica UNA idea con una frase natural y COMPLETA; conecta causa y consecuencia. La voz puede continuar mientras cambian detalles del plano. Los golpes son cambios VISUALES, no órdenes de cortar frases cada siete palabras. Calcula unas 2,4 palabras por segundo y deja aire para entenderlas.",
  "Separa voz y pantalla: la voz explica; el rótulo resume en pocas palabras completas. No pegues artículos ni metadatos (Título:, Resumen:, Fuente:) en la narración. No cortes palabras ni termines frases con puntos suspensivos para hacerlas caber. Si falta tiempo, elige menos ideas o reescribe; conserva el significado.",
  "Muestra el ejemplo que narras: objeto que cambia, detalle que revela una causa, comparación legible o reacción del personaje. Describe ese cambio con los campos reales de cada formato. Usa golpes, cámara y transiciones para revelar información en ese momento; no encadenes títulos animados ni muevas todo sin propósito. En imágenes, combina encuadre general, acercamiento al detalle y transición motivada manteniendo continuidad.",
  "CONTINUIDAD VISUAL: elige un elemento que la vista pueda seguir, por ejemplo un punto, una foto o una línea. Haz que cambie de función cuando cambia la idea. Para mostrar agrupaciones o recorridos usa campo-puntos en un solo plano y deja tiempo para leer cada estado. Si la pieza usa cantidades, declara la unidad o muestra una escala verificable.",
  "El cierre responde la pregunta del gancho con la idea central dicha en una frase afirmativa, y agrega qué cambia o qué puede hacer quien mira. Atribuye las afirmaciones a su fuente; no inventes cifras, citas, beneficios ni resultados para lograr un gancho. Antes del JSON relee mentalmente SOLO las voces: deben entenderse sin las imágenes y la última debe contestar a la primera. Después comprueba que cada imagen muestra lo que la voz anuncia.",
  VOZ_FIRME,
  ENTENDER_ANTES,
  RELATO_CORRIDO,
  PERSISTENCIA_VISUAL,
  NO_META,
  "En noticias, puedes contrastar los datos y explicar el contexto técnico. Atribuye con precisión promesas, anuncios y mediciones. El crédito, el nombre del medio y el enlace de origen quedan en el texto del post, nunca narrados ni en una placa del video. El código o flujo que no viene de una ejecución real se muestra como ejemplo de la fuente, sin presentarlo como resultado propio.",
  "Para contenido técnico, explica el mecanismo en pasos observables (entrada → proceso → salida). Atribuye al proveedor las promesas, capacidades y cifras que anuncia, nombrándolo una vez; no las presentes como mediciones independientes. Compara gráficamente solo magnitudes con la misma unidad, condiciones y base; si no son comparables, usa tarjetas o una lámina cualitativa, nunca una barra numérica inventada.",
].join("\n");

const limpiar = (s: string) => s.replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();

/** Selecciona unidades enteras del material, sin fingir una reescritura editorial por IA. */
export function materialNarrativo(datos: unknown, tema = ""): { titulo: string; frases: string[] } {
  let titulo = limpiar(tema), cuerpo = "";
  if (datos && typeof datos === "object" && !Array.isArray(datos)) {
    const d = datos as Record<string, unknown>;
    titulo = limpiar(String(d.titulo ?? d.title ?? tema));
    cuerpo = [d.resumen ?? d.summary, d.texto ?? d.body ?? d.contenido].filter(x => typeof x === "string").join("\n");
  } else if (typeof datos === "string") {
    const lineas = datos.split(/\r?\n/);
    const t = lineas.find(l => /^\s*t[ií]tulo\s*:/i.test(l));
    if (t) titulo = limpiar(t.replace(/^\s*t[ií]tulo\s*:\s*/i, ""));
    cuerpo = lineas.filter(l => !/^\s*(t[ií]tulo|fuente|enlace|url)\s*:/i.test(l))
      .map(l => l.replace(/^\s*(resumen|texto|contenido)\s*:\s*/i, "")).join("\n");
  }
  if (!limpiar(cuerpo)) cuerpo = titulo || "Conoce la idea y revisa sus detalles.";
  const texto = limpiar(cuerpo);
  // Un resumen extraído de una web puede terminar a mitad de una oración: no narrar esa cola.
  const partes = texto.split(/(?<=[.!?])\s+|(?<=[.!?][”"»])\s+/).map(limpiar).filter(Boolean);
  const completas = partes.filter(s => /[.!?][”"»]?$/.test(s));
  const frases = completas.filter(s => s.length <= 600 && !/…|\.\.\./.test(s));
  return { titulo: titulo || "La idea en contexto", frases: [...new Set(frases)].slice(0, 8) };
}

/** El rótulo debe caber como unidad de sentido; nunca añade una elipsis ni devuelve media palabra. */
export function rotuloEntero(texto: string, max: number, alternativa: string): string {
  const t = limpiar(texto).replace(/\*/g, "");
  if (t.length <= max) return t;
  const frase = t.split(/(?<=[.!?;:])\s+/)[0];
  return frase.length <= max ? frase : alternativa;
}

/** Cambios visuales dentro de una frase, sin segmentar ni recortar la narración. */
export function golpesNarrativos(segundos: number): Array<{ de: number; a: number; que: string }> {
  const n = Math.max(1, Math.ceil(segundos / 3.4)), r = (x: number) => Math.round(x * 1000) / 1000;
  return Array.from({ length: n }, (_, i) => ({ de: r(i * segundos / n), a: r((i + 1) * segundos / n), que: i ? "revelar detalle" : "presentar idea" }));
}

/** Una lista de afirmaciones no numéricas no es una escala cuantitativa: se conserva como tarjetas. */
export function normalizarAfirmacionesVisuales(escenas: Array<Record<string, unknown>>): string[] {
  const avisos: string[] = [];
  for (const [i, escena] of escenas.entries()) {
    if (!escena || typeof escena !== "object" || Array.isArray(escena)) continue;
    if (escena.formato !== "tabla-barras" || !escena.datos || typeof escena.datos !== "object") continue;
    const datos = escena.datos as Record<string, unknown>, filas = datos.filas;
    if (!Array.isArray(filas) || !filas.length || filas.length > 4 || !filas.every(f => f && typeof f === "object" && typeof f.etiqueta === "string" && ["string", "number"].includes(typeof f.valor))) continue;
    const noNumericas = filas.some(f => typeof f.valor === "string" && (!f.valor.trim() || !Number.isFinite(Number(f.valor.replace(",", ".")))));
    if (noNumericas) {
      escena.formato = "lamina";
      escena.datos = { titulo: datos.titulo ?? "Qué dice la fuente", zonas: filas.map((f, j) => ({ id: "dato" + j, titulo: f.etiqueta, texto: String(f.valor) + String(datos.unidad ?? ""), icono: "lupa" })) };
      avisos.push(`Escena ${i + 1}: las afirmaciones sin escala numérica se conservaron en una lámina; no se inventaron valores para un gráfico de barras.`);
    } else if (typeof datos.destacar === "string" && !Number.isFinite(Number(datos.destacar))) {
      const j = filas.findIndex(f => f.etiqueta === datos.destacar);
      if (j >= 0) { datos.destacar = j + 1; avisos.push(`Escena ${i + 1}: «destacar» se resolvió por su etiqueta a la fila ${j + 1}.`); }
    }
  }
  return avisos;
}
