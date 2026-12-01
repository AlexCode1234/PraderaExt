import * as fs from "node:fs";
import * as path from "node:path";
import * as crypto from "node:crypto";
import { escribirAtomico } from "../bibliotecaVideo";

/**
 * BIBLIOTECA DE MÚSICA (2026-11-28): pistas de fondo con procedencia y licencia, elegidas por el Director de sonido. Índice local `<storageDir>/musica/indice.json`.
 * No es `biblioteca.ts` (personajes, mundos y series): esto es solo música. Fuentes aprobadas tras la investigación: generación local ACE-Step, Pixabay Music e Incompetech
 * (CC BY 4.0, exige atribución); SoundCloud quedó descartado. Una fuente o licencia fuera de la lista = pista inutilizable (no se importa ni se elige).
 * Módulo puro: sin `vscode`, sin red, sin `Math.random` ni fecha en la elección (mismo pedido + mismo índice = misma pista; la variedad viene de una semilla explícita, p. ej. runId).
 */
export const FORMATO_INDICE_MUSICA = "pradera.musica/1";
export const FUENTES_MUSICA = ["ace-step-local", "pixabay", "incompetech", "propia"] as const;
export const LICENCIAS_MUSICA = ["propia", "pixabay-content", "cc-by-4.0", "cc0"] as const;
export type FuenteMusica = (typeof FUENTES_MUSICA)[number];
export type LicenciaMusica = (typeof LICENCIAS_MUSICA)[number];
/** Qué licencias son válidas para cada fuente: una pista de Pixabay con licencia «propia» (o al revés) es una procedencia inconsistente. */
export const LICENCIAS_DE_FUENTE: Readonly<Record<FuenteMusica, readonly LicenciaMusica[]>> = {
  "ace-step-local": ["propia"], pixabay: ["pixabay-content"], incompetech: ["cc-by-4.0", "cc0"], propia: ["propia", "cc0"],
};
const NOMBRE_LICENCIA: Readonly<Record<LicenciaMusica, string>> = { propia: "propia", "pixabay-content": "Pixabay Content License", "cc-by-4.0": "CC BY 4.0", cc0: "CC0" };
/** Vocabulario FIJO de ánimos : una sola constante; importar una pista con otro ánimo se rechaza. La energía de la curva del Director se traduce a estos mismos términos (audio.ts `pedidoDeMusica`). */
export const ANIMOS_MUSICA = ["tranquilo", "calma", "suave", "neutro", "alegre", "calido", "epico", "energico"] as const;
export type AnimoMusica = (typeof ANIMOS_MUSICA)[number];
/** Duración mínima de una pista para repetirla en bucle bajo un video más largo (más corta sería un tartamudeo, no un fondo). */
export const DURACION_MIN_BUCLE_S = 10;
export const EXTENSIONES_AUDIO = [".mp3", ".wav", ".ogg", ".m4a", ".flac"] as const;

export interface PistaMusica {
  id: string; archivo: string; titulo: string; autor: string; fuente: FuenteMusica; licencia: LicenciaMusica; urlOrigen: string; fechaAlta: string;
  animo: string[]; /** bpm; ausente = desconocido (no pasa un filtro de tempo). */ tempo?: number; /** segundos; ausente = desconocida (no pasa `duracionMin`). */ duracion?: number;
  requiereAtribucion: boolean; textoAtribucion: string;
}
/** `descartadas`: entradas del archivo que no se pudieron leer como pista (no-objeto, sin id/archivo). No se usan, se listan en la revisión y se conservan al guardar. */
export interface IndiceMusica { formato: typeof FORMATO_INDICE_MUSICA; pistas: PistaMusica[]; descartadas?: Array<{ posicion: number; valor: unknown }> }
export interface DatosPista {
  id?: string; archivo: string; titulo: string; autor?: string; fuente: string; licencia: string; urlOrigen?: string; animo?: string[]; tempo?: number; duracion?: number;
}
export interface PedidoMusica { animo?: string[]; tempoMin?: number; tempoMax?: number; duracionMin?: number; /** Duración del video: a igual puntaje de ánimo, las pistas que lo cubren enteras van antes que las que habría que repetir en bucle. */ duracionObjetivo?: number; /** Desempate reproducible (p. ej. el runId); sin él manda el id. */ semilla?: string }

export const indiceVacio = (): IndiceMusica => ({ formato: FORMATO_INDICE_MUSICA, pistas: [] });
const txt = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);
export const idDePista = (s: string): string => sinTildes(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "pista";

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** Una pista leída de disco o recibida, con todos los campos en su tipo (texto de una línea, números válidos, listas). `undefined` = no es una pista (no-objeto, sin id o sin archivo): se salta SOLA. */
export function normalizarPista(x: unknown): PistaMusica | undefined {
  if (!isObj(x) || typeof x.id !== "string" || !txt(x.id) || typeof x.archivo !== "string") return undefined;
  const licencia = txt(x.licencia) as LicenciaMusica;
  return { id: txt(x.id), archivo: txt(x.archivo), titulo: txt(x.titulo) || txt(x.id), autor: txt(x.autor), fuente: txt(x.fuente) as FuenteMusica, licencia, urlOrigen: txt(x.urlOrigen), fechaAlta: txt(x.fechaAlta),
    animo: Array.isArray(x.animo) ? [...new Set(x.animo.filter((a): a is string => typeof a === "string").map(sinTildes).filter(Boolean))] : [],
    ...(num(x.tempo) ? { tempo: num(x.tempo) } : {}), ...(num(x.duracion) ? { duracion: num(x.duracion) } : {}),
    requiereAtribucion: licencia === "cc-by-4.0", textoAtribucion: txt(x.textoAtribucion) };
}
/** Pistas normalizadas de un índice (aunque el índice venga roto: sin `pistas` o con basura dentro). */
const pistasDe = (indice: unknown): PistaMusica[] => (isObj(indice) && Array.isArray(indice.pistas) ? indice.pistas : []).map(normalizarPista).filter((p): p is PistaMusica => !!p);

/** Formato de la línea de crédito: «Música: «Título» de Autor (licencia CC BY 4.0) — url». SIEMPRE una sola línea (campos normalizados: sin saltos). */
export function textoDeAtribucion(p: Pick<PistaMusica, "titulo" | "autor" | "licencia" | "urlOrigen">): string {
  const lic = NOMBRE_LICENCIA[txt(p.licencia) as LicenciaMusica] ?? txt(p.licencia), url = txt(p.urlOrigen);
  return `Música: «${txt(p.titulo)}» de ${txt(p.autor)} (licencia ${lic})${url ? ` — ${url}` : ""}`;
}
/** Forma corta, sin url, para canales con poco espacio: «Música: «Título» de Autor, CC BY 4.0». */
export function atribucionCorta(larga: string): string {
  const m = /^(Música: «.+?» de .+?) \(licencia (.+?)\)(?: — .*)?$/.exec(txt(larga));
  return m ? `${m[1]}, ${m[2]}` : txt(larga);
}
/** Límite de caracteres del texto de cada canal (Threads 500 e Instagram 2200 son los de `redesVideo.ts`; LinkedIn, TikTok y YouTube, los de cada plataforma). */
export const LIMITE_TEXTO_RED: Readonly<Record<string, number>> = { threads: 500, instagram: 2200, tiktok: 2200, linkedin: 3000, youtube: 5000, facebook: 63206 };
const largo = (t: string) => [...t].length;
/**
 * Suma la atribución al texto de UN canal respetando su límite: la línea completa si cabe; si no, la forma corta sin url; si ni así cabe, el texto queda INTACTO (nunca se recorta lo de la persona)
 * y vuelve un `aviso` para mostrarlo en la revisión de ese canal antes de enviar. Idempotente: si ya trae la línea (larga o corta) no cambia nada.
 */
export function conAtribucion(texto: string, linea: string, limite?: number, canal = "este canal"): { texto: string; aviso?: string; forma?: "larga" | "corta" } {
  const larga = txt(linea);
  if (!larga) return { texto };
  const corta = atribucionCorta(larga);
  if (texto.includes(larga) || texto.includes(corta)) return { texto };
  const cabe = (l: string) => { const t = agregarLinea(texto, l); return limite === undefined || largo(t) <= limite ? t : undefined; };
  const a = cabe(larga); if (a !== undefined) return { texto: a, forma: "larga" };
  const b = corta !== larga ? cabe(corta) : undefined; if (b !== undefined) return { texto: b, forma: "corta" };
  return { texto, aviso: `La atribución de la música (licencia CC BY, obligatoria) no cabe en el límite de ${limite} caracteres de ${canal}. Acorta el texto de ese canal para agregar «${corta}»; no se recortó nada.` };
}

/** ¿Se puede usar? Devuelve el motivo (en español) de por qué no, o undefined si la procedencia y la licencia están en regla. */
export function motivoInutilizable(p: { fuente?: unknown; licencia?: unknown; autor?: unknown; archivo?: unknown } | null | undefined): string | undefined {
  if (!isObj(p)) return "la entrada del índice no es una pista (se esperaba un objeto).";
  const fuente = txt(p.fuente), licencia = txt(p.licencia);
  if (!(FUENTES_MUSICA as readonly string[]).includes(fuente)) return `la fuente «${fuente || "(vacía)"}» no está aprobada (${FUENTES_MUSICA.join(", ")}).`;
  if (!licencia) return "falta la licencia: sin licencia válida la pista no se puede usar.";
  if (!(LICENCIAS_MUSICA as readonly string[]).includes(licencia)) return `la licencia «${licencia}» no está aprobada (${LICENCIAS_MUSICA.join(", ")}).`;
  if (!LICENCIAS_DE_FUENTE[fuente as FuenteMusica].includes(licencia as LicenciaMusica)) return `la licencia «${licencia}» no corresponde a la fuente «${fuente}» (admite: ${LICENCIAS_DE_FUENTE[fuente as FuenteMusica].join(", ")}).`;
  if (licencia === "cc-by-4.0" && !txt(p.autor)) return "una pista CC BY 4.0 exige el autor (es parte de la atribución).";
  return motivoArchivo(p.archivo);
}
/** El archivo de una pista es un nombre RELATIVO dentro de `<dir>/musica/`: sin ruta absoluta (ni unidad, ni UNC) y sin `..`. */
export function motivoArchivo(archivo: unknown): string | undefined {
  const a = txt(archivo).replace(/\\/g, "/");
  if (!a) return "falta el archivo de la pista.";
  if (path.isAbsolute(a) || path.win32.isAbsolute(a) || /^[a-zA-Z]:/.test(a) || a.startsWith("//")) return `el archivo «${a}» debe ser un nombre dentro de la carpeta de música, no una ruta absoluta.`;
  if (a.split("/").some(s => s === "..")) return `el archivo «${a}» no puede salir de la carpeta de música.`;
  return undefined;
}

/** Importa una pista al índice (devuelve un índice nuevo; no toca el recibido). Lanza con el motivo en español si la procedencia o la licencia no valen. */
export function importarPista(indice: IndiceMusica, datos: DatosPista, ahora: () => Date = () => new Date()): { indice: IndiceMusica; pista: PistaMusica } {
  const m = motivoInutilizable(datos);
  if (m) throw new Error(`No se puede importar «${txt(datos.titulo) || txt(datos.archivo)}»: ${m}`);
  const titulo = txt(datos.titulo);
  if (!titulo) throw new Error("No se puede importar la pista: falta el título.");
  const fuera = (datos.animo ?? []).map(sinTildes).filter(a => a && !(ANIMOS_MUSICA as readonly string[]).includes(a));
  if (fuera.length) throw new Error(`No se puede importar «${titulo}»: ánimo fuera del vocabulario (${fuera.map(a => `«${a}»`).join(", ")}); usa: ${ANIMOS_MUSICA.join(", ")}.`);
  const archivo = txt(datos.archivo), id = txt(datos.id) || idDePista(titulo);
  if (pistasDe(indice).some(p => p.id === id)) throw new Error(`No se puede importar «${titulo}»: ya existe una pista con el id «${id}».`);
  if (pistasDe(indice).some(p => p.archivo === archivo)) throw new Error(`No se puede importar «${titulo}»: el archivo «${archivo}» ya está en el índice.`);
  const licencia = txt(datos.licencia) as LicenciaMusica, fuente = txt(datos.fuente) as FuenteMusica, requiereAtribucion = licencia === "cc-by-4.0";
  const base = { id, archivo, titulo, autor: txt(datos.autor), fuente, licencia, urlOrigen: txt(datos.urlOrigen), fechaAlta: ahora().toISOString().slice(0, 10),
    animo: [...new Set((datos.animo ?? []).map(sinTildes).filter(Boolean))], ...(num(datos.tempo) ? { tempo: num(datos.tempo) } : {}), ...(num(datos.duracion) ? { duracion: num(datos.duracion) } : {}) };
  const pista: PistaMusica = { ...base, requiereAtribucion, textoAtribucion: requiereAtribucion ? textoDeAtribucion(base) : "" };
  return { indice: { formato: FORMATO_INDICE_MUSICA, pistas: [...pistasDe(indice), pista], ...(indice.descartadas?.length ? { descartadas: indice.descartadas } : {}) }, pista };
}

/** Pistas que cumplen el pedido (solo las utilizables), con su puntaje: cada ánimo pedido que la pista tiene suma 1. Orden estable: puntaje desc, desempate por semilla/id. */
export function buscarPistas(indice: IndiceMusica, pedido: PedidoMusica = {}): Array<{ pista: PistaMusica; puntaje: number }> {
  const pidenAnimo = [...new Set((pedido.animo ?? []).map(sinTildes).filter(Boolean))];
  const cubre = (p: PistaMusica) => (pedido.duracionObjetivo !== undefined && (p.duracion ?? 0) >= pedido.duracionObjetivo ? 1 : 0);
  const clave = (p: PistaMusica) => (pedido.semilla ? crypto.createHash("sha256").update(`${pedido.semilla}|${p.id}`).digest("hex") : p.id);
  return pistasDe(indice)
    .filter(p => !motivoInutilizable(p))
    .filter(p => pedido.tempoMin === undefined || (p.tempo !== undefined && p.tempo >= pedido.tempoMin))
    .filter(p => pedido.tempoMax === undefined || (p.tempo !== undefined && p.tempo <= pedido.tempoMax))
    .filter(p => pedido.duracionMin === undefined || (p.duracion !== undefined && p.duracion >= pedido.duracionMin))
    .map(pista => ({ pista, puntaje: pidenAnimo.filter(a => pista.animo.includes(a)).length }))
    .sort((a, b) => b.puntaje - a.puntaje || cubre(b.pista) - cubre(a.pista) || (clave(a.pista) < clave(b.pista) ? -1 : clave(a.pista) > clave(b.pista) ? 1 : 0));
}
/** La mejor pista para el pedido, o undefined (índice vacío o nada que cumpla): nunca lanza. Si se pidió ánimo y ninguna lo comparte, cae a la mejor que cumpla los demás filtros. */
export function elegirPista(indice: IndiceMusica, pedido: PedidoMusica = {}): PistaMusica | undefined {
  return buscarPistas(indice, pedido)[0]?.pista;
}

/** La línea de atribución de una pista, o "" si su licencia no la exige. */
export function atribucionPara(p: PistaMusica): string {
  const n = normalizarPista(p);
  return n && n.licencia === "cc-by-4.0" ? textoDeAtribucion(n) : "";      // se regenera SIEMPRE desde los campos normalizados: el `textoAtribucion` del índice (editable a mano) no se usa
}
/** Suma la línea de atribución al texto de publicación SOLO si la licencia la exige y sin duplicarla si ya está. */
export function agregarAtribucion(texto: string, p: PistaMusica): string {
  return agregarLinea(texto, atribucionPara(p));
}

// ---- disco (módulo `fs` solo aquí: lo de arriba es entrada → salida)
export const rutaIndiceMusica = (dir: string): string => path.join(dir, "musica", "indice.json");
/** Lee el índice; archivo ausente o roto = índice vacío (nunca lanza: sin índice se sigue sin música). */
export function leerIndiceMusica(dir: string): IndiceMusica {
  try {
    const x = JSON.parse(fs.readFileSync(rutaIndiceMusica(dir), "utf8")) as Partial<IndiceMusica>;
    if (!(x && x.formato === FORMATO_INDICE_MUSICA && Array.isArray(x.pistas))) return indiceVacio();
    const pistas: PistaMusica[] = [], descartadas: NonNullable<IndiceMusica["descartadas"]> = [];
    (x.pistas as unknown[]).forEach((v, posicion) => { const n = normalizarPista(v); if (n) pistas.push(n); else descartadas.push({ posicion, valor: v }); });
    return { formato: FORMATO_INDICE_MUSICA, pistas, ...(descartadas.length ? { descartadas } : {}) };
  } catch { return indiceVacio(); }
}
export function guardarIndiceMusica(dir: string, indice: IndiceMusica): void {
  fs.mkdirSync(path.join(dir, "musica"), { recursive: true });
  // lo que no se pudo leer se conserva tal cual (alguien lo editó a mano): guardar no borra nada
  escribirAtomico(rutaIndiceMusica(dir), JSON.stringify({ formato: FORMATO_INDICE_MUSICA, pistas: [...indice.pistas, ...(indice.descartadas ?? []).map(d => d.valor)] }, null, 2));
}
/** Ruta absoluta del archivo de una pista: SIEMPRE dentro de `<dir>/musica/` (resuelta y con prefijo comprobado); si escapa, lanza. */
export function archivoDePista(dir: string, p: Pick<PistaMusica, "archivo">): string {
  const base = path.resolve(dir, "musica"), r = path.resolve(base, txt(p.archivo));
  const m = motivoArchivo(p.archivo);
  if (m || !r.startsWith(base + path.sep)) throw new Error(m ?? `el archivo «${p.archivo}» sale de la carpeta de música.`);
  return r;
}

export interface AusenciasMusica {
  /** Pistas del índice cuyo archivo ya no está en disco (no se eligen: se listan para que alguien decida). */
  sinArchivo: string[];
  /** Audios en `<dir>/musica/` que el índice no conoce. */
  sinRegistrar: string[];
  /** Pistas del índice a las que les falta ánimo, tempo o duración (quedan fuera de los filtros que los usan). */
  incompletas: Array<{ id: string; falta: string[] }>;
  /** Pistas que no se pueden usar (fuente o licencia fuera de lista, ruta que escapa…), con su motivo: se saltan solas, las demás siguen. */
  inutilizables: Array<{ id: string; motivo: string }>;
  /** Posiciones del índice cuya entrada no es una pista legible (no-objeto, sin id o sin archivo). */
  ilegibles: number[];
}
function audiosDe(carpeta: string): string[] {
  try { return fs.readdirSync(carpeta, { withFileTypes: true }).filter(e => e.isFile() && (EXTENSIONES_AUDIO as readonly string[]).includes(path.extname(e.name).toLowerCase())).map(e => e.name).sort(); } catch { return []; }
}
/** DETECTOR DE AUSENCIAS: cruza el índice con la carpeta `<dir>/musica/`. Solo lee. */
export function detectarAusencias(dir: string, indice: IndiceMusica): AusenciasMusica {
  const crudas: unknown[] = isObj(indice) && Array.isArray(indice.pistas) ? indice.pistas : [], pistas = pistasDe(indice);
  const existe = (p: PistaMusica) => { try { return fs.existsSync(archivoDePista(dir, p)); } catch { return false; } };
  const conocidos = new Set(pistas.map(p => p.archivo));
  return {
    sinArchivo: pistas.filter(p => !motivoArchivo(p.archivo) && !existe(p)).map(p => p.id),
    sinRegistrar: audiosDe(path.join(dir, "musica")).filter(f => !conocidos.has(f)),
    inutilizables: pistas.flatMap(p => { const motivo = motivoInutilizable(p); return motivo ? [{ id: p.id, motivo }] : []; }),
    ilegibles: [...crudas.flatMap((v, i) => (normalizarPista(v) ? [] : [i])), ...(indice.descartadas ?? []).map(d => d.posicion)],
    incompletas: pistas.map(p => ({ id: p.id, falta: [...(p.animo.length ? [] : ["animo"]), ...(p.tempo === undefined ? ["tempo"] : []), ...(p.duracion === undefined ? ["duracion"] : [])] })).filter(x => x.falta.length),
  };
}

/**
 * Agrega UNA pista que alguien ya descargó (Pixabay, Incompetech…) o generó: valida fuente, licencia, autor, ánimo y archivo ANTES de tocar el disco y recién entonces copia el audio
 * a `<dir>/musica/`. Sin red. Lanza con el motivo en español; no sobrescribe un archivo que ya está en la carpeta.
 */
export function agregarPistaLocal(dir: string, indice: IndiceMusica, origen: string, datos: Omit<DatosPista, "archivo">, ahora: () => Date = () => new Date()): { indice: IndiceMusica; pista: PistaMusica } {
  const nombre = path.basename(origen);
  if (!(EXTENSIONES_AUDIO as readonly string[]).includes(path.extname(nombre).toLowerCase())) throw new Error(`«${nombre}» no es un audio admitido (${EXTENSIONES_AUDIO.join(", ")}).`);
  if (!fs.existsSync(origen) || !fs.statSync(origen).isFile()) throw new Error(`No existe el archivo «${origen}».`);
  const r = importarPista(indice, { ...datos, archivo: nombre }, ahora);
  const destino = path.join(dir, "musica", nombre);
  if (fs.existsSync(destino)) throw new Error(`Ya hay un archivo «${nombre}» en la carpeta de música que el índice no conoce: renómbralo o bórralo y vuelve a intentar.`);
  fs.mkdirSync(path.join(dir, "musica"), { recursive: true });
  fs.copyFileSync(origen, destino);
  return r;
}

export interface ResultadoImportacion { indice: IndiceMusica; importadas: string[]; omitidas: Array<{ archivo: string; motivo: string }>; /** Lo que necesita decisión humana (ánimo, tempo, duración que ni la carpeta ni su `.json` dicen). */ pendientes: Array<{ id: string; falta: string[] }> }
/**
 * Importa una carpeta local de pistas GENERADAS (ACE-Step) como fuente `ace-step-local` / licencia `propia`. Cada audio puede traer un `<nombre>.json` al lado
 * con {titulo, animo, tempo, duracion}; lo que no traiga NO se inventa: queda importada igual y la ausencia se lista en `pendientes`. Los archivos se copian a `<dir>/musica/`.
 * Solo disco local: sin red ni llaves.
 */
export function importarCarpeta(dir: string, carpeta: string, indice: IndiceMusica, ahora: () => Date = () => new Date()): ResultadoImportacion {
  const importadas: string[] = [], omitidas: ResultadoImportacion["omitidas"] = [], pendientes: ResultadoImportacion["pendientes"] = [];
  let ind = indice;
  for (const nombre of audiosDe(carpeta)) {
    if (ind.pistas.some(p => p.archivo === nombre)) { omitidas.push({ archivo: nombre, motivo: "ya está en el índice" }); continue; }
    let meta: Record<string, unknown> = {};
    try { const j = JSON.parse(fs.readFileSync(path.join(carpeta, `${path.basename(nombre, path.extname(nombre))}.json`), "utf8")); if (j && typeof j === "object" && !Array.isArray(j)) meta = j as Record<string, unknown>; } catch { /* sin ficha al lado */ }
    const pedidos = (Array.isArray(meta.animo) ? meta.animo.map(txt) : []).filter(Boolean), validos = pedidos.filter(a => (ANIMOS_MUSICA as readonly string[]).includes(sinTildes(a))), fuera = pedidos.filter(a => !validos.includes(a));
    try {
      const titulo = txt(meta.titulo) || path.basename(nombre, path.extname(nombre)).replace(/[_-]+/g, " ").trim();
      const r = importarPista(ind, { archivo: nombre, titulo, autor: txt(meta.autor) || "ACE-Step (generación local)", fuente: "ace-step-local", licencia: "propia", urlOrigen: "",
        animo: validos, tempo: num(meta.tempo), duracion: num(meta.duracion) }, ahora);
      if (!fs.existsSync(path.join(dir, "musica", nombre))) { fs.mkdirSync(path.join(dir, "musica"), { recursive: true }); fs.copyFileSync(path.join(carpeta, nombre), path.join(dir, "musica", nombre)); }
      ind = r.indice; importadas.push(r.pista.id);
      const falta = [...(r.pista.animo.length ? [] : ["animo"]), ...(r.pista.tempo === undefined ? ["tempo"] : []), ...(r.pista.duracion === undefined ? ["duracion"] : []), ...fuera.map(a => `animo «${a}» fuera del vocabulario`)];
      if (falta.length) pendientes.push({ id: r.pista.id, falta });
    } catch (e) { omitidas.push({ archivo: nombre, motivo: (e as Error).message }); }
  }
  return { indice: ind, importadas, omitidas, pendientes };
}

// ---- uso por defecto, resúmenes (comandos) y atribución que viaja con el video
/** La biblioteca se usa SOLA cuando el índice tiene al menos una pista utilizable; `musicaBiblioteca: "no"` la apaga. Índice vacío (o sin pistas válidas) = undefined: comportamiento de siempre, sin avisos. */
export function bibliotecaMusicaActiva<M>(indice: IndiceMusica, dir: string, opcion: unknown, semilla?: string, medidor?: M): { indice: IndiceMusica; dir: string; semilla?: string; medidor?: M } | undefined {
  if (["no", "false", "0", "off"].includes(txt(opcion).toLowerCase())) return undefined;
  if (!pistasDe(indice).some(p => !motivoInutilizable(p))) return undefined;
  return { indice, dir, ...(semilla ? { semilla } : {}), ...(medidor ? { medidor } : {}) };
}
/** La tarjeta apaga la biblioteca con `musicaBiblioteca: "no"` o con `musica: "no"` (sin música de fondo de ningún tipo). Devuelve la opción efectiva para `bibliotecaMusicaActiva`. */
export function opcionMusicaBiblioteca(s: { musica?: unknown; musicaBiblioteca?: unknown }): string {
  const no = (v: unknown) => ["no", "false", "0", "off"].includes(txt(v).toLowerCase());
  return no(s.musica) || no(s.musicaBiblioteca) ? "no" : txt(s.musicaBiblioteca);
}
export function resumenImportacion(r: Pick<ResultadoImportacion, "importadas" | "omitidas" | "pendientes">): string {
  const l = [`Importadas: ${r.importadas.length}${r.importadas.length ? ` (${r.importadas.join(", ")})` : ""}.`];
  if (r.omitidas.length) l.push(`Omitidas: ${r.omitidas.map(o => `${o.archivo} (${o.motivo})`).join("; ")}.`);
  l.push(r.pendientes.length ? `Pendientes de decisión humana: ${r.pendientes.map(x => `${x.id} → falta ${x.falta.join(", ")}`).join("; ")}. Completa la ficha .json junto al audio o edita el índice.` : "Sin pendientes.");
  return l.join("\n");
}
export function resumenAusencias(a: AusenciasMusica, total: number): string {
  const l = [`Pistas en el índice: ${total}.`];
  l.push(a.sinArchivo.length ? `Sin archivo en disco: ${a.sinArchivo.join(", ")}.` : "Todas las pistas tienen su archivo.");
  if (a.sinRegistrar.length) l.push(`Audios sin registrar: ${a.sinRegistrar.join(", ")}.`);
  if (a.incompletas.length) l.push(`Incompletas: ${a.incompletas.map(x => `${x.id} (falta ${x.falta.join(", ")})`).join("; ")}.`);
  if (a.inutilizables.length) l.push(`Inutilizables (no se eligen): ${a.inutilizables.map(x => `${x.id} (${x.motivo})`).join("; ")}`);
  if (a.ilegibles.length) l.push(`Entradas ilegibles del índice (posición): ${a.ilegibles.join(", ")}.`);
  return l.join("\n");
}
/** La atribución viaja junto al video en `<video>.atribucion.txt` (la escribe la producción; la lee el punto común donde se arma el texto de cada canal). */
export const rutaAtribucionVideo = (video: string): string => `${video}.atribucion.txt`;
export function guardarAtribucionVideo(video: string, linea: string): void {
  if (linea) escribirAtomico(rutaAtribucionVideo(video), linea); else fs.rmSync(rutaAtribucionVideo(video), { force: true });
}
/** La línea de atribución guardada junto al video ("" si no hay). */
export function lineaDeAtribucionDeVideo(video: string): string {
  try { return txt(fs.readFileSync(rutaAtribucionVideo(video), "utf8")); } catch { return ""; }
}
/** Suma al texto la atribución guardada junto al video (si hay), con la forma que quepa en `limite`; sin duplicarla. Sin archivo = el texto intacto. */
export function agregarAtribucionDeVideo(texto: string, video: string, limite?: number): string {
  return conAtribucion(texto, lineaDeAtribucionDeVideo(video), limite).texto;
}
function agregarLinea(texto: string, linea: string): string {
  if (!linea || texto.includes(linea)) return texto;
  return texto.trim() ? `${texto.replace(/\s+$/, "")}\n\n${linea}` : linea;
}
