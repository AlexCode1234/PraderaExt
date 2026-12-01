/**
 * HUELLA VISUAL (2026-11-21). Módulo puro (sin VS Code ni disco: el motor lee y escribe `globalStorage/director/huellas-video.json`, mismo patrón que las lecciones).
 *
 * Caso real (Homura, 2 corridas el mismo día): los videos salían iguales (gancho → lámina → comparador → cta; cámara «acercar» en las 5 escenas) y el control
 * medía cada video solo, nunca contra los anteriores. La huella resume cómo SE VE un video: secuencia de formatos, de cámaras, de tipos de recurso y la paleta.
 * Si la huella de un plan se parece más de 60 % a una de las últimas 5, el motor lo rechaza y lo devuelve al rol que corresponde con el motivo concreto.
 */

export const RECURSOS = ["imagen", "grafico", "modelo3d", "captura", "tipografia", "pieza", "simulacion"] as const;
export type Recurso = (typeof RECURSOS)[number];

export interface Huella { fecha: string; titulo?: string; formatos: string[]; camaras: string[]; recursos: Recurso[]; paleta: { fondo: string; acento: string }; /** Recurso de ESCENA (personajes, 3d-anime, 3d-papel, simulacion, clip, mundo, texto, cta): lo que rota la receta del plan del día. */ recursosEscena?: string[] }

/**
 * RECURSOS DE ESCENA (2026-11-21, queja «salen casi todos iguales»: los planes repetían simulacion + imagen + tarjetas + cta y nunca usaban personajes, 3D ni
 * mundos; la regla de formatos pasaba porque contaba formatos, no recursos). El plan del día asigna uno por escena (receta rotativa); el Director de arte solo
 * rellena el contenido y la hoja mide «variedad-recursos».
 *   personajes = títeres 2D actuando en un escenario (formato «historia») · 3d-anime / 3d-papel = capa 3D (estilo anime o papel maché recortado sobre imagen) ·
 *   simulacion = el animador por escena (código) · clip = imagen generada que se anima (si no hay clip, imagen con cámara) · mundo = hud-juego/pelea/noir/
 *   wireframe/ascii sobre una escena con sujeto · texto = lámina, dato, terminal… · cta = el cierre.
 */
export const RECURSOS_ESCENA = ["personajes", "3d-anime", "3d-papel", "simulacion", "clip", "mundo", "texto"] as const;
export type RecursoEscena = (typeof RECURSOS_ESCENA)[number];
/** Recurso de escena de una escena ya armada (lo decide el código). Lo animado por el animador cuenta como «simulacion». */
export function recursoEscenaDe(e: { formato: string; datos?: Record<string, unknown>; mundo?: unknown }): RecursoEscena | "cta" {
  if (e.formato === "cta") return "cta";
  if (e.formato === "historia") return "personajes";
  if (e.formato === "capa3d") return String(e.datos?.estilo ?? "") === "papel" ? "3d-papel" : "3d-anime";
  if (e.formato === "simulacion") return "simulacion";
  if (e.formato === "imagen-fondo" || e.formato === "clip") return "clip";
  if (e.mundo && typeof e.mundo === "object") return "mundo";
  return "texto";
}
/** Clave de la COMBINACIÓN de recursos (sin orden, sin el cta): dos videos con los mismos recursos repiten aunque cambie el orden. */
export const combinacionRecursos = (seq: readonly string[]): string => [...new Set(seq.filter(x => x !== "cta"))].sort().join("+");
export const MAX_HUELLAS = 5, UMBRAL_SIMILITUD = 0.6;
/** Pesos de la similitud (suman 1): lo que más delata «el mismo video» es la secuencia de formatos. */
export const PESOS = { formatos: 0.45, camaras: 0.25, recursos: 0.2, paleta: 0.1 } as const;

const GRAFICOS = ["grafico-barras", "grafico-linea", "carrera-barras", "tabla-barras", "contador", "progreso", "dato"];
const CAPTURAS = ["captura", "ventana-app"];
const IMAGENES = ["imagen-fondo", "avatar", "clip"];
const PIEZAS = ["lamina", "dividida", "comparador", "antes-despues", "terminal", "tarjeta-codigo", "tira-film", "historia", "paisaje", "bento", "problema-solucion"];

/** Tipo de recurso visual de un formato del catálogo (lo decide el código, no la IA). Lo que no es imagen, gráfico, captura, 3D ni pieza animada es tipografía. */
export function recursoDeFormato(formato: string): Recurso {
  if (formato === "simulacion") return "simulacion";       // recreación del mecanismo por código: su propio tipo (la huella la cuenta aparte de las piezas)
  if (/3d|modelo/i.test(formato)) return "modelo3d";
  if (IMAGENES.includes(formato)) return "imagen";
  if (GRAFICOS.includes(formato)) return "grafico";
  if (CAPTURAS.includes(formato)) return "captura";
  if (PIEZAS.includes(formato)) return "pieza";
  return "tipografia";
}

interface GuionMin { escenas: Array<{ formato: string; camara?: string; datos?: Record<string, unknown>; mundo?: unknown }>; direccion?: { paleta?: { fondo?: string; acento?: string } } }
/** La huella de un guion ya armado (con el plan del día impuesto). */
export function huellaDe(g: GuionMin, fecha: string, titulo?: string): Huella {
  const pal = g.direccion?.paleta;
  return {
    fecha, ...(titulo ? { titulo } : {}),
    formatos: g.escenas.map(e => e.formato), camaras: g.escenas.map(e => e.camara || "ninguna"),
    recursos: g.escenas.map(e => recursoDeFormato(e.formato)), paleta: { fondo: String(pal?.fondo ?? ""), acento: String(pal?.acento ?? "") },
    recursosEscena: g.escenas.map(e => recursoEscenaDe(e)),
  };
}

/** Bigramas de una secuencia («a>b»); una secuencia de un solo elemento aporta ese elemento. */
export const bigramas = (seq: string[]): Set<string> => new Set(seq.length < 2 ? seq : seq.slice(1).map((x, i) => `${seq[i]}>${x}`));
/** Jaccard de dos conjuntos: |A∩B| / |A∪B|; dos conjuntos vacíos = 0 (no hay nada que se repita). */
export function jaccard(a: Set<string>, b: Set<string>): number {
  const u = new Set([...a, ...b]); if (!u.size) return 0;
  let i = 0; for (const x of a) if (b.has(x)) i++;
  return i / u.size;
}
/** Coincidencia de cámaras posición a posición, solo donde alguna de las dos tiene un movimiento real («ninguna» contra «ninguna» no es repetir nada). */
export function coincidenciaCamaras(a: string[], b: string[]): number {
  let rel = 0, ig = 0;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? "ninguna", y = b[i] ?? "ninguna";
    if (x === "ninguna" && y === "ninguna") continue;
    rel++; if (x === y) ig++;
  }
  return rel ? ig / rel : 0;
}
const mismaPaleta = (a: Huella["paleta"], b: Huella["paleta"]): number => (a.fondo && a.acento && a.fondo.toLowerCase() === b.fondo.toLowerCase() && a.acento.toLowerCase() === b.acento.toLowerCase() ? 1 : 0);

export interface Similitud { total: number; formatos: number; camaras: number; recursos: number; paleta: number }
const r3 = (n: number) => Math.round(n * 1000) / 1000;
/** Similitud de dos huellas, de 0 a 1: 45 % bigramas de formato (Jaccard), 25 % cámaras (posición a posición), 20 % bigramas de tipo de recurso, 10 % paleta igual. */
export function similitud(a: Huella, b: Huella): Similitud {
  const formatos = jaccard(bigramas(a.formatos), bigramas(b.formatos)), camaras = coincidenciaCamaras(a.camaras, b.camaras), recursos = jaccard(bigramas(a.recursos), bigramas(b.recursos)), paleta = mismaPaleta(a.paleta, b.paleta);
  return { total: r3(PESOS.formatos * formatos + PESOS.camaras * camaras + PESOS.recursos * recursos + PESOS.paleta * paleta), formatos: r3(formatos), camaras: r3(camaras), recursos: r3(recursos), paleta };
}

const dia = (f: string) => Date.parse(String(f).slice(0, 10) + "T00:00:00Z");
/** «hoy», «ayer», «anteayer» o la fecha. */
export function cuando(fecha: string, hoy: Date = new Date()): string {
  const d = Math.round((Date.parse(hoy.toISOString().slice(0, 10) + "T00:00:00Z") - dia(fecha)) / 86_400_000);
  return d === 0 ? "hoy" : d === 1 ? "ayer" : d === 2 ? "anteayer" : Number.isFinite(d) ? String(fecha).slice(0, 10) : "antes";
}
const nombre = (f: string) => f.replace(/-/g, " ").replace(/^lamina$/, "lámina");

export type RolHuella = "arte" | "camara";
/** Ids estables de la regla (los mismos que usa la hoja de QA): técnica repetida (arte), cámara monótona (cámara) y huella distinta (pasa). */
export const ID_TECNICA_REPETIDA = "tecnica-repetida", ID_CAMARA_MONOTONA = "camara-monotona", ID_HUELLA_DISTINTA = "huella-distinta";
export const ID_DE_ROL: Record<RolHuella, string> = { arte: ID_TECNICA_REPETIDA, camara: ID_CAMARA_MONOTONA };
export interface Repeticion { /** Ids estables: los de las reglas que fallan, o `huella-distinta` si el plan pasó. */ ids: string[]; repite: boolean; similitud: number; contra?: Huella; detalle?: Similitud; /** Roles a los que se devuelve el plan. */ culpables: RolHuella[]; /** Motivo concreto para el rol. */ motivo: string }

/** Compara una huella con las últimas `ultimas` (5) guardadas: repite si la similitud con alguna supera el umbral (60 %). */
export function compararConHistorial(h: Huella, historial: Huella[], o: { umbral?: number; ultimas?: number; hoy?: Date } = {}): Repeticion {
  const umbral = o.umbral ?? UMBRAL_SIMILITUD, previas = historial.slice(-(o.ultimas ?? MAX_HUELLAS));
  let mejor: { h: Huella; s: Similitud } | undefined;
  for (const p of previas) { const s = similitud(h, p); if (!mejor || s.total > mejor.s.total) mejor = { h: p, s }; }
  if (!mejor || mejor.s.total <= umbral) return { ids: [ID_HUELLA_DISTINTA], repite: false, similitud: mejor?.s.total ?? 0, ...(mejor ? { contra: mejor.h, detalle: mejor.s } : {}), culpables: [], motivo: "" };
  const { s, h: p } = mejor, cuand = cuando(p.fecha, o.hoy), pct = (n: number) => `${Math.round(n * 100)} %`;
  const culpables: RolHuella[] = [];
  if (s.formatos >= 0.5 || s.recursos >= 0.5) culpables.push("arte");
  if (s.camaras >= 0.5) culpables.push("camara");
  if (!culpables.length) culpables.push("arte");
  const partes: string[] = [];
  if (culpables.includes("arte")) partes.push(`repite ${p.formatos.map(nombre).join("→")} de ${cuand}: cambia los formatos y el tipo de recurso de los beats del medio (no solo los textos)`);
  if (culpables.includes("camara")) partes.push(`repite los movimientos de cámara «${p.camaras.join(", ")}» de ${cuand}: usa otros movimientos y otra distribución`);
  return { ids: culpables.map(r => ID_DE_ROL[r]), repite: true, similitud: s.total, contra: p, detalle: s, culpables, motivo: `[${culpables.map(r => ID_DE_ROL[r]).join(", ")}] El plan se parece ${pct(s.total)} a uno de los últimos videos (formatos ${pct(s.formatos)}, cámaras ${pct(s.camaras)}, recursos ${pct(s.recursos)}, paleta ${s.paleta ? "igual" : "distinta"}; tope ${pct(umbral)}): ${partes.join("; y ")}.` };
}

// ---------------------------------------------------------------- persistencia (el motor lee y escribe el JSON)
export interface HuellasVideo { version: 1; huellas: Huella[] }
export const vaciasHuellas = (): HuellasVideo => ({ version: 1, huellas: [] });
const lista = (x: unknown): string[] => (Array.isArray(x) ? x.map(String) : []);
export function normalizarHuellas(x: unknown): HuellasVideo {
  const o = x && typeof x === "object" ? (x as Partial<HuellasVideo>) : {};
  const hs = (Array.isArray(o.huellas) ? o.huellas : []).filter(h => h && typeof h === "object").map(h => {
    const m = h as Partial<Huella>, f = lista(m.formatos);
    return { fecha: String(m.fecha ?? ""), ...(m.titulo ? { titulo: String(m.titulo) } : {}), formatos: f, camaras: lista(m.camaras), recursos: (m.recursos && lista(m.recursos).length ? lista(m.recursos) : f.map(recursoDeFormato)) as Recurso[], paleta: { fondo: String(m.paleta?.fondo ?? ""), acento: String(m.paleta?.acento ?? "") }, ...(m.recursosEscena && lista(m.recursosEscena).length ? { recursosEscena: lista(m.recursosEscena) } : {}) } satisfies Huella;
  }).filter(h => h.formatos.length);
  return { version: 1, huellas: hs.slice(-MAX_HUELLAS) };
}
export const agregarHuella = (l: HuellasVideo, h: Huella): HuellasVideo => ({ version: 1, huellas: [...l.huellas, h].slice(-MAX_HUELLAS) });
