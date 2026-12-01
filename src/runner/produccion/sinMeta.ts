import { enrutar, type Falla } from "../veredicto";

/**
 * NI BOT NI PANTALLA (2026-11-27): comprobaciones DETERMINISTAS de lo que la locución, el reparto y los títulos no pueden decir. Sin listas de verbos:
 * (1) el nombre interno (el bot; la marca y los presentadores solo en la serie propia «homura-noticias») no aparece como nombre propio (regla abajo), con límite de palabra y sin tildes, salvo que el dossier lo cite
 * como persona o producto del tema; (2) una voz que empieza con el nombre de su propio beat y dos puntos («Giro: …») describe la estructura del video.
 * Cada hallazgo sale como `Falla` LOCALIZADA (escena y campo; el responsable lo decide `enrutar`), nunca como rechazo global. La meta-narración que
 * no se deja atrapar así la revisa el juez de locución (`juezLocucion.ts`). Este archivo no importa nada de la biblia: la biblia lo usa a él.
 */
export const normalizar = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** ¿Aparece `nombre` como palabra (o frase) entera en `texto`? Sin distinguir mayúsculas ni tildes; «Bruno» no calza dentro de «Brunoxx» ni «Homura» dentro de «TuCanal». */
export function aparece(nombre: string, texto: string): boolean {
  const n = normalizar(nombre).trim();
  if (n.length < 3 || !texto) return false;
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapar(n).replace(/\s+/g, "\\s+")}(?![\\p{L}\\p{N}])`, "u").test(normalizar(texto));
}

/**
 * Nombres internos: los de los BOTS (el propio y los demás del store) en toda serie, porque la locución nunca habla del bot. La marca o el equipo (grupo de
 * cuentas) solo se prohíben en la serie editorial propia «homura-noticias», junto con sus presentadores fijos: el video de un cliente SÍ puede nombrar su marca.
 */
export const PRESENTADORES_NOTICIAS = ["Homura", "Canelo", "Bruno", "Timón", "TuCanal"] as const;
export function nombresInternosDe(o: { bot: { name: string; grupoCuentas?: string }; bots?: ReadonlyArray<{ name: string; grupoCuentas?: string }>; grupos?: ReadonlyArray<{ id: string; nombre: string }>; serie?: string }): string[] {
  const out = new Map<string, string>();
  const sumar = (n: unknown) => { const t = typeof n === "string" ? n.trim() : ""; if (t.length >= 3 && !out.has(normalizar(t))) out.set(normalizar(t), t); };
  // «Bruno · TuCanal» (copia a otra marca): el nombre del bot es lo anterior al punto medio
  const delBot = (name: string) => { const [primero] = name.split(/\s[·|–—-]\s/); sumar(primero); if (primero.trim() !== name.trim() && name.trim().split(/\s+/).length <= 3) sumar(name); };
  delBot(o.bot.name);
  for (const b of o.bots ?? []) delBot(b.name);
  if (o.serie === "homura-noticias") {
    if (o.bot.grupoCuentas) sumar(o.grupos?.find(g => g.id === o.bot.grupoCuentas)?.nombre);
    for (const n of PRESENTADORES_NOTICIAS) sumar(n);
  }
  return [...out.values()];
}

/**
 * Cómo se decide si un nombre interno ES un nombre propio en la locución (sin diccionario ni lista de palabras; un bot puede llamarse «Noticias»):
 * DETERMINISTA: (a) con mayúscula inicial y NO al inicio de oración → falla («Para cambiarlo, Bruno usa…», «¿Cómo encuentra Bruno…?»); (b) en minúscula dentro de la
 * frase → nunca falla («las noticias de hoy»); (c) al inicio de oración con mayúscula → falla solo si el mismo nombre es propio con certeza: aparece con mayúscula
 * en otra posición del guion, lo dice el reparto, o es un presentador fijo de la serie de noticias.
 * AL JUEZ: el resto de (c) (p. ej. «Canelo elegiría Raft…» o «Noticias de hoy…» abriendo oración, sin otra señal): no es comprobable sin saber el idioma de la palabra,
 * así que `nombresPorVigilar` los lista y el juez de locución los lee como «nombres del equipo a vigilar».
 */
interface Ocurrencia { capital: boolean; inicio: boolean }
const INICIO_ORACION = /[.!?…:;\n\r]/, ABRE = /[\s¿¡"“”«»'‘’(\[—–-]/;
function ocurrencias(nombre: string, texto: string): Ocurrencia[] {
  const n = normalizar(nombre).trim();
  if (n.length < 3 || !texto) return [];
  let norm = ""; const mapa: number[] = [];
  [...texto].forEach((ch, i) => { const t = normalizar(ch); for (let k = 0; k < t.length; k++) mapa.push(i); norm += t; });
  const orig = [...texto];
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapar(n).replace(/\s+/g, "\\s+")}(?![\\p{L}\\p{N}])`, "gu");
  const out: Ocurrencia[] = [];
  for (const m of norm.matchAll(re)) {
    const i = mapa[m.index!], ch = orig[i];
    let j = i - 1; while (j >= 0 && ABRE.test(orig[j]) && !INICIO_ORACION.test(orig[j])) j--;
    out.push({ capital: ch !== ch.toLowerCase(), inicio: j < 0 || INICIO_ORACION.test(orig[j]) });
  }
  return out;
}

export interface CamposGuion {
  historia?: { logline?: string; tesis?: { texto?: string }; gancho?: string; reparto?: ReadonlyArray<{ id?: string; nombre?: string }> };
  escenas?: ReadonlyArray<{ n: number; voz: { texto: string } }>;
}
export interface OpcionesNombres { nombresInternos?: readonly string[]; dossier?: string; serie?: string; /** Nombres del reparto de la historia (un nombre del reparto que abre una oración es propio con certeza). */ reparto?: readonly string[] }
interface CampoTexto { texto: string; id: string; donde: Falla["donde"]; etiqueta: string; como: string; esReparto?: boolean }
const sujeto = "Reescribe la frase con quien vive el ejemplo (la función, el servicio, quien compra o programa) como sujeto, sin nombrar al bot ni al equipo que produce el video.";
function camposDe(c: CamposGuion): CampoTexto[] {
  const out: CampoTexto[] = [];
  for (const e of c.escenas ?? []) out.push({ texto: e.voz.texto, id: `nombre-e${e.n}-voz`, donde: { escena: e.n, campo: "voz" }, etiqueta: `La voz de la escena ${e.n}`, como: sujeto });
  const h = c.historia;
  if (h) {
    out.push({ texto: h.logline ?? "", id: "nombre-logline", donde: { campo: "guion" }, etiqueta: "El «logline» (el título del video)", como: "Escribe el título con el tema y su protagonista, sin nombrar al bot ni al equipo que produce el video." });
    out.push({ texto: h.tesis?.texto ?? "", id: "nombre-tesis", donde: { campo: "guion" }, etiqueta: "La «tesis»", como: sujeto });
    out.push({ texto: h.gancho ?? "", id: "nombre-gancho", donde: { campo: "guion" }, etiqueta: "El «gancho»", como: sujeto });
    (h.reparto ?? []).forEach((m, i) => out.push({ texto: `${m.nombre ?? ""} ${m.id ?? ""}`, id: `nombre-reparto-${i + 1}`, donde: { campo: "guion" }, etiqueta: `El reparto[${i + 1}] («${m.nombre ?? m.id ?? ""}»)`, como: "El bot no es un personaje: quita este miembro del reparto o reemplázalo por quien vive el ejemplo (un objeto, la función, el servicio, quien compra o programa).", esReparto: true }));
  }
  return out;
}
const prohibidosDe = (o: OpcionesNombres) => (o.nombresInternos ?? []).filter(n => n.trim() && !(o.dossier && aparece(n, o.dossier)));
/** Nombres propios con certeza: con mayúscula dentro de una frase en cualquier campo, del reparto, o presentador fijo de la serie de noticias. */
function confirmadosDe(campos: CampoTexto[], prohibidos: string[], o: OpcionesNombres): Set<string> {
  const fijos = new Set([...(o.reparto ?? []), ...(o.serie === "homura-noticias" ? PRESENTADORES_NOTICIAS : [])].map(normalizar));
  return new Set(prohibidos.filter(n => fijos.has(normalizar(n)) || campos.some(k => !k.esReparto && ocurrencias(n, k.texto).some(x => x.capital && !x.inicio))));
}
/** Nombres internos presentes en cada campo que el público escucha o lee. Una falla por campo (con todos los nombres que lo ensucian). La regla está en el comentario de `ocurrencias`. */
export function fallasDeNombres(c: CamposGuion, o: OpcionesNombres): Falla[] {
  const prohibidos = prohibidosDe(o);
  if (!prohibidos.length) return [];
  const campos = camposDe(c), confirmados = confirmadosDe(campos, prohibidos, o);
  const out: Falla[] = [];
  for (const k of campos) {
    const hallados = prohibidos.filter(n => (k.esReparto ? aparece(n, k.texto) : ocurrencias(n, k.texto).some(x => x.capital && (!x.inicio || confirmados.has(n)))));
    if (!hallados.length) continue;
    const lista = hallados.map(n => `«${n}»`).join(", ");
    out.push({ id: k.id, donde: k.donde, que: `${k.etiqueta} nombra ${lista}, un nombre interno (el bot o el equipo que produce el video): el público nunca lo oye ni lo lee.`, como_corregir: k.como, responsable: enrutar({ donde: k.donde }) });
  }
  return out;
}
/** Nombres que abren una oración con mayúscula sin otra señal de ser propios: la regla determinista no los rechaza y se los deja leer al juez de locución. */
export function nombresPorVigilar(c: CamposGuion, o: OpcionesNombres): string[] {
  const prohibidos = prohibidosDe(o), campos = camposDe(c), confirmados = confirmadosDe(campos, prohibidos, o);
  return prohibidos.filter(n => !confirmados.has(n) && campos.some(k => !k.esReparto && ocurrencias(n, k.texto).some(x => x.capital && x.inicio)));
}

/** Una voz que empieza con el nombre de un beat y dos puntos («Giro: …», «Cierre: …») describe la estructura del video, no su contenido. */
export function fallasDeBeatEnVoz(escenas: ReadonlyArray<{ n: number; beat: string; voz: { texto: string } }>, beats: readonly string[]): Falla[] {
  const out: Falla[] = [];
  for (const e of escenas) {
    const t = normalizar(e.voz.texto).trimStart();
    const b = [e.beat, ...beats].find(x => x && t.startsWith(normalizar(x)) && /^\s*:/.test(t.slice(normalizar(x).length)));
    if (!b) continue;
    const donde = { escena: e.n, campo: "voz" as const };
    out.push({ id: `beat-e${e.n}-voz`, donde, que: `La voz de la escena ${e.n} empieza con «${e.voz.texto.trim().split(":")[0]}:», el nombre de un momento del video: nombra la estructura en vez de contar el contenido.`, como_corregir: "Quita el rótulo del momento y di directamente el hecho que querías señalar.", responsable: enrutar({ donde }) });
  }
  return out;
}
