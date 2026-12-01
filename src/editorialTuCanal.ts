import type { Bot, FlowTemplate } from "./types";
import { TOPE_LEGADO_PRODUCCION } from "./runner/produccion/episodio";
import { VOZ_FIRME, RELATO_CORRIDO, ENTENDER_ANTES, PERSISTENCIA_VISUAL, NO_META, conNoMeta } from "./runner/guionEditorial";

const laboratorio = 'Para demostrar una reserva, escritura condicional o carrera por un asiento, existe {"tipo":"reserva-condicional"}: cien solicitudes locales compiten por una única reserva. Elígelo solo cuando pruebe el mecanismo del episodio.';
const guia = "Cuenta la historia desde la acción y el resultado. Los nombres del equipo son internos. Si hay un cuaderno ejecutado, toma sus entradas, código, salida y alcance como evidencia. Si no hay una prueba aplicable, explica un ejemplo de la fuente. Mantén los pasos de despliegue, costos y limpieza en la guía escrita cuando sean relevantes.";
const pantalla = "La voz y los rótulos siguen un ejemplo de principio a fin. Enseña qué entrada cambia, dónde se toma la decisión y qué ve el usuario. En la locución no leas el checklist del tutorial. Usa los nombres de quienes compran, reservan o programan en el ejemplo. Reserva los nombres internos de los bots para los créditos de producción.";

/**
 * Frases de las plantillas que llevaban la duda a la locución («falta saber…», «es una recreación…»).
 * El rigor se conserva en el dossier como «Notas de rigor» y en el texto escrito; la voz cuenta la historia.
 */
export const DUDAS_A_LA_VOZ: Array<[string, string]> = [
  ["Cuando falte evidencia identifica el paso concreto que quedó pendiente; no inventes", "Cuando no haya prueba cuenta lo que afirma la fuente y nómbrala una vez; no inventes"],
  ["Recorre la promesa inicial, la evidencia encontrada y el límite más importante.", "Recorre la promesa inicial y la evidencia encontrada."],
  ["qué cambia para alguien que lo usaría y qué dato o prueba podría cambiar esa opinión.", "qué cambia para alguien que lo usaría."],
  ["configuración relevante, quién la obtuvo y qué generalización no permite.", "configuración relevante y quién la obtuvo."],
  ["Si solo puedes diseñar la prueba, márcala como propuesta; nunca la describas como ejecutada.", "Una prueba que solo está diseñada va en «Notas de rigor» como propuesta; nunca la describas como ejecutada."],
  ["las cifras concretas, y qué limitaciones o dudas reconocen las fuentes.", "y las cifras concretas."],
  ["atribuye cada hecho a su origen y expresa los límites con precisión.", "atribuye cada hecho a su origen."],
  ['"alcance":"qué enseña y qué queda por comprobar"', '"alcance":"qué demuestra este ejemplo"'],
  ["Separa la condición, lo que ocurrió y lo que todavía no está confirmado.", "Separa la condición y lo que ocurrió."],
  ["Expresa en primera persona una conclusión sustentada en algo que se vio en el video, una consecuencia práctica y la incertidumbre más relevante.", "Responde la pregunta en primera persona con la idea central dicha en una frase afirmativa, sustentada en algo que se vio en el video, y agrega una consecuencia práctica."],
  ["Rotula claramente prueba local o ejemplo documentado; usa una comparación observable.", "Usa una comparación observable."],
  [" Identifica las recreaciones.", ""],
];

/**
 * Inductores de la locución que nombran al bot o a la marca (2026-11-27): «Eres Bruno, responsable de …», «Episodio de Canelo para TuCanal», «Lectura de Homura»,
 * «La voz explica qué hace cada paso». Antes → después, idempotente (lo reescrito ya no calza). Los textos ESCRITOS para redes (post, firma, hashtag) no se tocan.
 */
const ESPECIALIDAD: Record<string, string> = { Canelo: "arquitectura en decisiones", Bruno: "taller de programación" };
const NOMBRES_BOT = "Canelo|Bruno|Homura|Timón";
export function sinInductores(texto: string): string {
  return texto
    .replace(new RegExp(`Eres (?:${NOMBRES_BOT}), responsable de (?:${NOMBRES_BOT}) · ([^.]+?) en TuCanal\\.`, "g"), (_m, esp: string) => `Eres responsable del formato «${esp}».`)
    .replace(new RegExp(`Episodio de (${NOMBRES_BOT}) para TuCanal\\.`, "g"), (_m, n: string) => `Episodio de ${ESPECIALIDAD[n] ?? "video editorial"}.`)
    .split("Lectura de Homura").join("Lectura editorial")
    .split("La voz explica qué hace cada paso.").join("Cada paso se cuenta como un hecho: qué entra, qué hace y qué sale.")
    .split("Noticia audiovisual de TuCanal").join("Noticia audiovisual")
    .split("CRITERIO EDITORIAL DE HOMURA.").join("CRITERIO EDITORIAL.")
    .split("taller propio de TuCanal").join("taller propio");
}
/** Aplica `sinInductores` a todo texto dentro de `v` (pasos anidados, `value`, `rows`…), en el lugar. Devuelve si cambió algo. */
function limpiarEn(v: unknown): boolean {
  let cambio = false;
  if (Array.isArray(v)) v.forEach((x, i) => { if (typeof x === "string") { const n = sinInductores(x); if (n !== x) { v[i] = n; cambio = true; } } else if (limpiarEn(x)) cambio = true; });
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) {
    if (typeof x === "string") { const n = sinInductores(x); if (n !== x) { (v as Record<string, unknown>)[k] = n; cambio = true; } }
    else if (limpiarEn(x)) cambio = true;
  }
  return cambio;
}
const dosCapas = "DOS CAPAS. «Para la voz»: la idea central en una frase y los hechos que la sostienen, afirmados sin rodeos. Lo que ejecutó el cuaderno se cuenta como resultado propio con sus números. Lo que afirma una fuente se cuenta como hecho de esa fuente, nombrándola una vez. Lo que nadie sabe queda fuera. «Notas de rigor»: límites, pendientes y pruebas propuestas; alimentan el texto escrito de la publicación y nunca la locución ni los rótulos.";
const quienYPorQue = "Abre el dossier con «Quién es quién y por qué»: cada involucrado y qué hace, en una frase; qué pasó; por qué lo hizo cada parte, qué gana y qué pierde, con el ejemplo concreto del conflicto; y qué le cambia a quien mira (su plata, su tiempo, lo que ve o lo que decide). Esa cadena de causas es la historia del video.";
const sinDudas = (texto: string) => DUDAS_A_LA_VOZ.reduce((t, [antes, despues]) => t.split(antes).join(despues), texto);

/**
 * (2026-11-28, Homura y Bruno cortados «Se agotó el tope de 16 llamadas»): `scripts/homura-produccion.mjs` (96b1413) escribía `maxLlamadas: 16` en la tarjeta
 * «producir»; cada versión posterior de Homura, y las plantillas de Canelo y Bruno copiadas de ella, lo heredaron. Un valor explícito manda sobre
 * MAX_LLAMADAS_TARJETA (80), así que la preproducción y el animatic (directores con reintentos + locución + 8 escenas animadas ≈ 17) ya no cabían.
 * Se quita SOLO ese valor de fábrica (16): la tarjeta vuelve al tope por defecto; un tope que puso la persona (otro número) se respeta.
 */
export { TOPE_LEGADO_PRODUCCION };       // definido junto al tope por defecto (episodio.ts): ahí también lo ignora el motor al leerlo
/**
 * (la voz cerraba con «Yo veo más opciones posibles…»): el tono del Director de producción pedía primera persona. La VOZ es relato impersonal
 * (lo valida `guionVeraz.ts`); el texto escrito de la publicación y el dossier no se tocan. Antes → después, idempotente.
 */
export const VOZ_IMPERSONAL: Array<[string, string]> = [
  ["dila como lectura propia en primera persona.", "dila como consecuencia razonada, en relato impersonal (sin primera persona)."],
  ["Responde la pregunta en primera persona con la idea central", "Responde la pregunta en relato impersonal con la idea central"],
  ["Expresa en primera persona una conclusión sustentada", "Expresa una conclusión sustentada, en relato impersonal,"],
];
function vozImpersonal(plantilla: FlowTemplate): boolean {
  let cambio = false;
  for (const flujo of plantilla.flows ?? []) for (const s of flujo.steps) {
    if (s.kind !== "director" || s.op !== "produccion" || !s.tono) continue;
    const t = VOZ_IMPERSONAL.reduce((x, [a, b]) => x.split(a).join(b), s.tono);
    if (t !== s.tono) { s.tono = t; cambio = true; }
  }
  return cambio;
}
function sinTopeLegado(plantilla: FlowTemplate): boolean {
  let cambio = false;
  for (const flujo of plantilla.flows ?? []) for (const s of flujo.steps) {
    if (s.kind !== "director" || s.op !== "produccion") continue;
    const r = s as unknown as Record<string, unknown>;
    if (r.maxLlamadas !== undefined && Number(r.maxLlamadas) === TOPE_LEGADO_PRODUCCION) { delete r.maxLlamadas; cambio = true; }
  }
  return cambio;
}
/**
 * (Canelo 2026-11-28, corrida ordenmx0zr4ua7rou, 10 s y «Sin tema adecuado»): la IA de «Elegir una lección» devolvió {} con 20+ artículos nuevos en la lista
 * y la rama «no coincide con el feed» iba directo a «Sin tema adecuado». Homura ya tiene el respaldo «Usar la primera noticia disponible»: si la sugerencia
 * no calza, se usa la primera fila de la lista filtrada (sin repetidas ni cubiertas). Con la lista vacía «¿Hay noticia?» sigue terminando en «Sin tema».
 * Solo toca flujos con la forma conocida (`url-valida` → `z1` y `e2` existente) y es idempotente (la tarjeta `primera-disponible` marca que ya se aplicó).
 */
export const PASO_TEMA_DE_RESPALDO = "primera-disponible";
function conTemaDeRespaldo(plantilla: FlowTemplate): boolean {
  let cambio = false;
  for (const flujo of plantilla.flows ?? []) {
    const i = flujo.steps.findIndex(s => s.id === "url-valida"), valida = flujo.steps[i];
    if (!valida || valida.kind !== "logic" || valida.op !== "if" || valida.else !== "z1") continue;
    if (flujo.steps.some(s => s.id === PASO_TEMA_DE_RESPALDO) || !flujo.steps.some(s => s.id === "e2") || !flujo.steps.some(s => s.id === "n9")) continue;
    valida.else = PASO_TEMA_DE_RESPALDO;
    const fila = flujo.steps.findIndex(s => s.id === "fila-origen");
    flujo.steps.splice((fila >= 0 ? fila : i) + 1, 0, { id: PASO_TEMA_DE_RESPALDO, title: "Usar la primera noticia disponible", kind: "logic", op: "pick", rows: "{{steps.lista}}", how: "first", saveAs: "elegida", next: "e2" } as FlowTemplate["steps"][number]);
    cambio = true;
  }
  return cambio;
}

/**
 * 2026-11-30: las fuentes van en el TEXTO de publicación (la voz ya no atribuye): `producir` entrega `fuentes` («Fuentes:» con nombre y URL, armado por el host) y el texto de cada red lo cierra.
 * Por id de paso dentro de las plantillas editoriales: `t1` (el texto lo escribe el modelo: se le pide pegar el bloque tal cual) y los `texto-ig`/`texto-tt` de contenido fijo (se le suma el bloque).
 * Idempotente: la marca `{{steps.produccion.fuentes?}}` indica que ya está. Vacía (producción por el camino anterior) no agrega nada.
 */
export const MARCA_FUENTES = "{{steps.produccion.fuentes?}}";
/**
 * 2026-11-30 (corrida real de Canelo 0.37.0: el texto de Instagram era el largo de LinkedIn con markdown, flechas y una frase de proceso interno): cada red lleva su texto propio,
 * armado por el host en `producir` (`textos.<red>`: gancho de una línea, 2-3 líneas simples, pregunta, hashtags y «Fuentes:»; src/runner/produccion/editorialTextos.ts).
 * Por id de paso dentro de las plantillas editoriales: `li-instagram`, `li-tiktok`, `li-threads`, `li-youtube` (tarjetas de publicación) y `texto-ig`, `texto-tt` (los .txt que se guardan).
 * LinkedIn sigue siendo el texto largo del modelo (`t1`, que además recibe el bloque de fuentes y la orden de no usar markdown ni frases de proceso interno).
 * Idempotente: lo que ya apunta a `textos.` no se toca. Vacío (producción por el camino anterior, `editorial: "no"`) = sin texto: se completa a mano en la revisión.
 */
export const MARCA_TEXTOS = "{{steps.produccion.textos.";
const RED_DE_PASO: Record<string, string> = { "li-instagram": "instagram", "li-tiktok": "tiktok", "li-threads": "threads", "li-youtube": "youtube", "texto-ig": "instagram", "texto-tt": "tiktok" };
const FORMATO_LINKEDIN = "FORMATO: texto plano, sin markdown (nada de comillas invertidas, asteriscos, listas numeradas, flechas ni diagramas) y sin frases de proceso interno («no hubo prueba», «no se midió», «según el dossier»).";
function conFuentesEnTexto(plantilla: FlowTemplate): boolean {
  let cambio = false;
  for (const flujo of plantilla.flows ?? []) {
    if (!flujo.steps.some(s => s.kind === "director" && s.serie === "homura-noticias")) continue;
    for (const s of flujo.steps as unknown as Array<Record<string, unknown>>) {
      if (s.kind === "ai" && s.id === "t1" && typeof s.prompt === "string") {
        if (!s.prompt.includes(MARCA_FUENTES)) { s.prompt += "\nFUENTES: al final del texto, en líneas aparte y tal cual (sin resumir ni cambiar nada), agrega este bloque; si viene vacío no agregues nada:\n" + MARCA_FUENTES; cambio = true; }
        if (!s.prompt.includes(FORMATO_LINKEDIN)) { s.prompt += "\n" + FORMATO_LINKEDIN; cambio = true; }
      }
      const red = typeof s.id === "string" ? RED_DE_PASO[s.id] : undefined; if (!red) continue;
      const campo = s.kind === "fs" && s.op === "write" ? "content" : s.kind === "conn" ? "texto" : undefined;
      if (campo && typeof s[campo] === "string" && !(s[campo] as string).includes(MARCA_TEXTOS)) { s[campo] = `${MARCA_TEXTOS}${red}?}}`; cambio = true; }
    }
  }
  return cambio;
}

export function actualizarEditorialTuCanal(actual: FlowTemplate): FlowTemplate | undefined {
  if (!actual.flows?.some(f => f.steps.some(s => s.kind === "director" && s.serie === "homura-noticias"))) return;
  const plantilla = structuredClone(actual);
  let cambios = vozImpersonal(plantilla);           // antes de sumar ENTENDER_ANTES (su texto nuevo ya es impersonal: así no queda repetido)
  for (const flujo of plantilla.flows!) {
    if (!flujo.steps.some(s => s.kind === "director" && s.serie === "homura-noticias")) continue;
    for (const s of flujo.steps) {
      if (s.kind === "ai" && ["disenar-lab", "x4", "t1"].includes(s.id)) {
        const nota = s.id === "disenar-lab" ? laboratorio : guia;
        if (!s.prompt.includes(nota)) { s.prompt += "\n" + nota; cambios = true; }
        const firme = sinDudas(s.prompt) + (s.id === "x4" ? [dosCapas, quienYPorQue].filter(n => !s.prompt.includes(n)).map(n => "\n" + n).join("") : "");
        if (firme !== s.prompt) { s.prompt = firme; cambios = true; }
      }
      if (s.kind === "director" && s.serie === "homura-noticias" && !s.tono?.includes(pantalla)) {
        const tono = s.tono?.replace(/Expresa una opinión de (?:Homura|Bruno|Canelo|Timón) sustentada/g, "Expresa una conclusión sustentada")
          .replace("Si usa nube, menciona los recursos con costo y cómo retirarlos.", "Documenta los recursos y su limpieza en el tutorial escrito.");
        s.tono = [tono, pantalla].filter(Boolean).join("\n");
        cambios = true;
      }
      if (s.kind === "director" && s.serie === "homura-noticias" && s.tono) {
        // NO_META pudo migrarse con un texto anterior: se reemplaza el párrafo (por su encabezado) antes de sumar lo que falte
        const base = conNoMeta(s.tono, NO_META);
        const firme = sinDudas(base) + [VOZ_FIRME, ENTENDER_ANTES, RELATO_CORRIDO, PERSISTENCIA_VISUAL, NO_META].filter(n => !base.includes(n)).map(n => "\n" + n).join("");
        if (firme !== s.tono) { s.tono = firme; cambios = true; }
      }
    }
  }
  for (const flujo of plantilla.flows!) for (const s of flujo.steps) if (limpiarEn(s)) cambios = true;
  if (sinTopeLegado(plantilla)) cambios = true;
  if (conTemaDeRespaldo(plantilla)) cambios = true;
  if (conFuentesEnTexto(plantilla)) cambios = true;
  const voz = plantilla.vars?.VOZ_HOMURA;
  if (voz && ["video-diario-tecnologia", "canelo-arquitectura"].includes(plantilla.id) && voz.default === "F3pPb09f6SpwgQJHax6h") {
    voz.default = "VVBVYefvg7r5n2yHrobQ";
    voz.description = "Voz de ElevenLabs para la narración editorial. Puedes elegir otra en este bot.";
    cambios = true;
  }
  // Un relato corrido necesita aire: 38 s dejaban nueve palabras por escena.
  const duracion = plantilla.vars?.DURACION;
  if (duracion && plantilla.id === "video-diario-tecnologia" && duracion.default === "38") {
    duracion.default = "50";
    duracion.description = "Cuánto dura el video, aproximadamente, en segundos (de 40 a 60)";
    cambios = true;
  }
  if (!cambios) return;
  const principal = plantilla.flows!.find(f => f.id === "principal");
  if (principal) plantilla.steps = principal.steps;
  plantilla.version++;
  return plantilla;
}

/**
 * 2026-11-30: Código Arcade y TuCanalDev dejan de ser canales de NOTICIAS (el molde de Canelo): parten de una IDEA editable y de un laboratorio propio (ver editorialIdeas.ts).
 * La plantilla de fábrica nueva (templates/*.flow.json, ya convertida por scripts/plantilla-editorial-idea.mjs) reemplaza a la instalada POR ID (nunca por nombre de bot) con una
 * versión mayor: los bots con esa plantilla pasan a ella (upsertTemplate). De la instalada se respeta lo que la persona dejó en las variables que siguen existiendo (cuentas, voz,
 * tono, duración…); las variables nuevas (IDEAS / TEMAS, DONDE_VER_CODIGO) vienen de fábrica. Idempotente: una plantilla que ya tiene la tarjeta `idea-dia` no se toca.
 */
export const PLANTILLAS_DE_IDEA = ["codigo-arcade-un-minuto", "software-construccion"] as const;
export const esPlantillaDeIdea = (t: FlowTemplate): boolean => !!t.flows?.some(f => f.steps.some(s => s.kind === "logic" && s.op === "idea-dia"));
export function plantillaDeIdea(actual: FlowTemplate, fabrica: FlowTemplate): FlowTemplate | undefined {
  if (actual.id !== fabrica.id || !(PLANTILLAS_DE_IDEA as readonly string[]).includes(actual.id) || esPlantillaDeIdea(actual) || !esPlantillaDeIdea(fabrica)) return undefined;
  const nueva = structuredClone(fabrica);
  const propias = new Set(["IDEAS", "TEMAS", "DONDE_VER_CODIGO"]);
  for (const [k, v] of Object.entries(actual.vars ?? {})) if (nueva.vars?.[k] && !propias.has(k) && v && typeof v === "object" && "default" in v) nueva.vars[k] = { ...nueva.vars[k], default: (v as { default?: string }).default };
  if (actual.categoria && !nueva.categoria) { nueva.categoria = actual.categoria; if (actual.subcategoria) nueva.subcategoria = actual.subcategoria; }
  nueva.version = Math.max(actual.version + 1, fabrica.version);
  return nueva;
}
/** Lo mínimo del Store que necesita la reaplicación (el Store real lo cumple; los unitarios usan el real con un globalState en memoria). */
export interface AlmacenEditorial {
  readonly templates: FlowTemplate[]; readonly bots: Bot[];
  template(id: string, version?: number): FlowTemplate | undefined;
  upsertTemplate(t: FlowTemplate): Promise<void>;
  saveBots(bots: Bot[]): Promise<void>;
}
async function unaVuelta(store: AlmacenEditorial, fabrica: FlowTemplate[] = []): Promise<string[]> {
  const hecho: string[] = [];
  for (const f of fabrica) {
    const actual = store.template(f.id), nueva = actual && plantillaDeIdea(actual, f);
    if (actual && nueva) { await store.upsertTemplate(nueva); hecho.push(`${f.id}: v${actual.version} → v${nueva.version} (de noticias a idea editable con laboratorio propio; los bots pasan a la versión nueva)`); }
  }
  for (const id of new Set(store.templates.map(t => t.id))) {
    const actual = store.template(id), nueva = actual && actualizarEditorialTuCanal(actual);
    if (actual && nueva) { await store.upsertTemplate(nueva); hecho.push(`${id}: v${actual.version} → v${nueva.version} (tope de producción de fábrica quitado, lo demás ya aplicado se respeta)`); }
  }
  const editoriales = new Map<string, number>();
  for (const id of new Set(store.templates.map(t => t.id))) { const t = store.template(id); if (t?.flows?.some(f => f.steps.some(s => s.kind === "director" && s.serie === "homura-noticias"))) editoriales.set(id, t.version); }
  const bots = store.bots, desfasados = bots.filter(b => b.template && (editoriales.get(b.template.id) ?? 0) > b.template.version);
  if (desfasados.length) {
    await store.saveBots(bots.map(b => (b.template && (editoriales.get(b.template.id) ?? 0) > b.template.version ? { ...b, template: { id: b.template.id, version: editoriales.get(b.template.id)! } } : b)));
    for (const b of desfasados) hecho.push(`bot ${b.name}: plantilla ${b.template!.id} v${b.template!.version} → v${editoriales.get(b.template!.id)}`);
  }
  return hecho;
}
let reaplicando: Promise<string[]> | undefined;
/**
 * (Canelo 2026-11-28, 0.36.34 instalada y la corrida seguía con «tope de 16»): la actualización del arranque DEJÓ de aplicarse a medias en el estado real
 * (Homura v27 y Bruno v7 quedaron, Canelo v6 no, y el bot de Homura siguió fijado a v26): globalState es UNO por usuario y lo reescribe entero cada ventana de VS Code.
 * Esta función es idempotente y se llama al activar Y antes de cada corrida: (1) sube de versión toda plantilla editorial que lo necesite; (2) alinea los bots de esas
 * plantillas con su última versión (un bot fijado a una versión vieja corre la vieja aunque la nueva exista). Devuelve lo que hizo, para el registro; sin cambios, `[]`.
 * Una sola pasada a la vez por proceso: si ya hay una en curso, quien llega espera esa misma.
 */
export function reaplicarEditorialTuCanal(store: AlmacenEditorial, fabrica: FlowTemplate[] = []): Promise<string[]> {
  if (reaplicando) return reaplicando;
  const pasada = (async () => {
    const hecho: string[] = [];
    // 2026-11-30 (Bruno quedó en v7 tras la recarga: su escritura se perdió y solo la reaplicación previa a la corrida la rehízo): el estado es UNO por usuario y otra ventana
    // puede pisar la escritura. Tras escribir se vuelve a leer y, si algo sigue pendiente, se repite (hasta 3 vueltas); lo que ya está aplicado no cambia nada.
    for (let vuelta = 0; vuelta < 3; vuelta++) { const n = await unaVuelta(store, fabrica); if (!n.length) break; hecho.push(...n); }
    return hecho;
  })().finally(() => { reaplicando = undefined; });
  return reaplicando = pasada;
}
