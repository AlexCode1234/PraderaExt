import * as fs from "node:fs";
import * as path from "node:path";
import * as crypto from "node:crypto";
import { canonico, escribirAtomico } from "../bibliotecaVideo";
import { ID as ID_HISTORIA, ESCENARIOS_CODIGO, type ApVector } from "../historia";
import type { Biblia, Secciones } from "./biblia";

/**
 * BIBLIOTECA DE PRODUCCIÓN (2026-11-21): personajes, mundos y series que se REUTILIZAN entre episodios, como una biblioteca reutilizable de código.
 * Un archivo JSON por pieza en `<storageDir>/biblioteca-produccion/{personajes,mundos,series}/<id>.json`, con procedencia (quién la creó, en qué episodio,
 * fecha y hash del contenido) y apariciones. Sin red ni IA: búsqueda determinista por nombre y etiquetas. El Director de arte la consulta ANTES de
 * decidir (se le ofrecen los mejores aciertos) y, al terminar el episodio, lo nuevo se guarda y lo reutilizado suma una aparición.
 */
export const FORMATO_PERSONAJE = "pradera.personaje/1", FORMATO_MUNDO = "pradera.mundo/1", FORMATO_SERIE = "pradera.serie/1";
export const TIPOS_BIBLIOTECA = ["personajes", "mundos", "series"] as const;
export type TipoBiblioteca = (typeof TIPOS_BIBLIOTECA)[number];
export const ORIGENES_BIB = ["director", "manual", "importada"] as const;

export interface ProcedenciaBib { origen: (typeof ORIGENES_BIB)[number]; detalle: string; fecha: string; hash: string; episodio?: string }
export interface Aparicion { episodio: string; fecha: string }
export interface PersonajeBib {
  formato: typeof FORMATO_PERSONAJE; id: string; nombre: string; etiquetas: string[]; tipo: "personaje" | "objeto";
  diseno: string; ancla: string[]; color: string;
  /** Rig para dibujarlo: hoy el títere vector del motor (apariencia) o uno de los modelos 3D de fábrica. */
  rig?: { tipo: "vector" | "3d" | "imagen"; apariencia?: ApVector; modelo?: string };
  voz?: { casting: string; conexion?: string; voz?: string };
  /** Diseño del rig 2D del kit PK (`pradera.rig2d/2`, ver `PK.PERSONAJES`): con él el animador dibuja al personaje sin inventar otro. `proporciones` y `paleta` retocan el diseño base. */
  kit?: { formato: "pradera.rig2d/2"; diseno: string; proporciones?: { cabeza?: number; piernas?: number; brazos?: number; torso?: number; ancho?: number }; paleta?: Record<string, string> };
  poses?: string[]; apariciones: Aparicion[]; procedencia: ProcedenciaBib;
}
export interface MundoBib { formato: typeof FORMATO_MUNDO; id: string; nombre: string; etiquetas: string[]; descripcion: string; paleta: string[]; fondo?: (typeof ESCENARIOS_CODIGO)[number]; luz?: string; /** Fondo ilustrado (imagen local) del mundo, ruta con «~». */ imagen?: string; piezas: string[]; apariciones: Aparicion[]; procedencia: ProcedenciaBib }
export interface SerieBib { formato: typeof FORMATO_SERIE; id: string; nombre: string; tono: string; reparto: string[]; mundos: string[]; episodios: Array<{ id: string; titulo: string; fecha: string }>; procedencia: ProcedenciaBib }
export type PiezaBib = PersonajeBib | MundoBib | SerieBib;
export interface HitBib<T> { pieza: T; puntaje: number }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const txt = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.map(txt).filter(Boolean) : []);
const FORMATO_DE: Record<TipoBiblioteca, string> = { personajes: FORMATO_PERSONAJE, mundos: FORMATO_MUNDO, series: FORMATO_SERIE };
export const tipoDeFormato = (f: unknown): TipoBiblioteca | undefined => TIPOS_BIBLIOTECA.find(t => FORMATO_DE[t] === f);

/** Palabras normalizadas (minúsculas, sin tildes, ≥3 letras, sin las vacías más comunes). */
const VACIAS = new Set(["del", "los", "las", "una", "uno", "con", "por", "para", "que", "como", "sus", "the", "and", "este", "esta", "entre", "sobre", "cada"]);
export const tokens = (t: string): string[] => [...new Set(t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[^a-z0-9ñ]+/).filter(w => w.length >= 3 && !VACIAS.has(w)))];
/** Huella del contenido que define la pieza (no las apariciones, la procedencia ni el id). */
export function hashPieza(p: PiezaBib): string {
  const { apariciones: _a, procedencia: _p, id: _i, ...resto } = p as unknown as Record<string, unknown>;
  void _a; void _p; void _i;
  if (p.formato === FORMATO_SERIE) delete (resto as Record<string, unknown>).episodios;
  return crypto.createHash("sha256").update(canonico(resto)).digest("hex");
}
/** Id corto y estable desde un nombre: «Lupa Curiosa» → «lupa-curiosa». */
export const idDeNombre = (n: string): string => (n.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/^(\d)/, "p$1").slice(0, 24) || "pieza");

/** Valida una pieza leída de disco o recibida (nunca lanza). */
export function validarPieza(x: unknown): { ok: boolean; errores: string[]; pieza?: PiezaBib } {
  const er: string[] = [];
  if (!isObj(x)) return { ok: false, errores: ["la pieza debe ser un objeto JSON"] };
  const tipo = tipoDeFormato(x.formato);
  if (!tipo) return { ok: false, errores: [`formato desconocido «${String(x.formato)}» (${Object.values(FORMATO_DE).join(", ")})`] };
  const id = txt(x.id), nombre = txt(x.nombre);
  if (!ID_HISTORIA.test(id)) er.push("«id» debe ser una palabra corta sin espacios (letras, números, - o _).");
  if (!nombre) er.push("falta «nombre».");
  const pr = isObj(x.procedencia) ? x.procedencia : {};
  if (!(ORIGENES_BIB as readonly string[]).includes(String(pr.origen)) || !txt(pr.fecha)) er.push("«procedencia» necesita {origen: director|manual|importada, detalle, fecha, hash}.");
  if (tipo === "personajes" && !["personaje", "objeto"].includes(String(x.tipo))) er.push("«tipo» del personaje debe ser personaje u objeto.");
  if (tipo === "personajes" && x.kit !== undefined) {
    const k = isObj(x.kit) ? x.kit : {};
    if (k.formato !== "pradera.rig2d/2" || !txt(k.diseno)) er.push("«kit» necesita {formato: \"pradera.rig2d/2\", diseno}.");
    else if (k.proporciones !== undefined && (!isObj(k.proporciones) || Object.values(k.proporciones).some(v => typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > 3))) er.push("«kit.proporciones» son multiplicadores numéricos (> 0 y ≤ 3).");
    else if (k.paleta !== undefined && (!isObj(k.paleta) || Object.values(k.paleta).some(v => typeof v !== "string"))) er.push("«kit.paleta» es {clave: color en texto}.");
  }
  if (tipo === "mundos" && !txt(x.descripcion)) er.push("el mundo necesita «descripcion».");
  if (er.length) return { ok: false, errores: er };
  return { ok: true, errores: [], pieza: x as unknown as PiezaBib };
}

export class BibliotecaProduccion {
  constructor(readonly dir: string, private ahora: () => Date = () => new Date()) {}
  private carpeta = (t: TipoBiblioteca) => path.join(this.dir, t);
  private ruta = (t: TipoBiblioteca, id: string) => path.join(this.carpeta(t), `${id}.json`);
  listar<T extends PiezaBib>(t: TipoBiblioteca): T[] {
    const c = this.carpeta(t);
    if (!fs.existsSync(c)) return [];
    const out: T[] = [];
    for (const f of fs.readdirSync(c).filter(x => x.endsWith(".json")).sort()) {
      try { const v = validarPieza(JSON.parse(fs.readFileSync(path.join(c, f), "utf8"))); if (v.ok && v.pieza!.id + ".json" === f && tipoDeFormato(v.pieza!.formato) === t) out.push(v.pieza as T); } catch { /* archivo dañado: se ignora */ }
    }
    return out;
  }
  leer<T extends PiezaBib>(t: TipoBiblioteca, id: string): T | undefined { return this.listar<T>(t).find(p => p.id === id); }
  /** Búsqueda determinista: nombre exacto (+10), palabras del pedido en nombre (+3), etiquetas (+2) y descripción/diseño (+1). Empates por id. */
  buscar<T extends PiezaBib>(t: TipoBiblioteca, pedido: { texto?: string; etiquetas?: string[]; limite?: number }): Array<HitBib<T>> {
    const q = tokens([pedido.texto ?? "", ...(pedido.etiquetas ?? [])].join(" ")), et = new Set((pedido.etiquetas ?? []).flatMap(tokens)), qtxt = txt(pedido.texto).toLowerCase();
    if (!q.length) return [];
    const hits = this.listar<T>(t).map(p => {
      const nom = tokens(p.nombre), etq = tokens((p as { etiquetas?: string[] }).etiquetas?.join(" ") ?? ""), desc = tokens(txt((p as MundoBib).descripcion) + " " + txt((p as PersonajeBib).diseno) + " " + txt((p as SerieBib).tono));
      let puntaje = p.nombre.toLowerCase() === qtxt ? 10 : 0;
      for (const w of q) puntaje += (nom.includes(w) ? 3 : 0) + (etq.includes(w) ? (et.has(w) ? 3 : 2) : 0) + (desc.includes(w) ? 1 : 0);
      return { pieza: p, puntaje };
    }).filter(h => h.puntaje > 0);
    return hits.sort((a, b) => b.puntaje - a.puntaje || a.pieza.id.localeCompare(b.pieza.id)).slice(0, pedido.limite ?? 5);
  }
  /**
   * Guarda una pieza. Si ya hay una con el MISMO contenido (hash) no duplica: devuelve esa. Si el id está tomado por otra distinta, usa «id-2», «id-3»…
   * La escritura es atómica (archivo temporal + rename).
   */
  guardar<T extends PiezaBib>(p: T): { pieza: T; nueva: boolean } {
    const t = tipoDeFormato(p.formato);
    if (!t) throw new Error(`formato desconocido «${String(p.formato)}»`);
    const hash = hashPieza(p), todas = this.listar<T>(t), igual = todas.find(x => x.procedencia.hash === hash);
    if (igual) return { pieza: igual, nueva: false };
    let id = p.id, k = 2;
    while (todas.some(x => x.id === id)) id = `${p.id.slice(0, 21)}-${k++}`;
    const final = { ...p, id, procedencia: { ...p.procedencia, hash } } as T;
    const v = validarPieza(final);
    if (!v.ok) throw new Error(`pieza de biblioteca no válida: ${v.errores.join(" ")}`);
    fs.mkdirSync(this.carpeta(t), { recursive: true });
    escribirAtomico(this.ruta(t, id), JSON.stringify(final, null, 2));
    return { pieza: final, nueva: true };
  }
  /** Suma una aparición (personaje o mundo) o un episodio (serie) sin cambiar el contenido ni el hash. */
  registrarAparicion(t: TipoBiblioteca, id: string, ep: { episodio: string; titulo?: string }): boolean {
    const p = this.leer<PiezaBib>(t, id);
    if (!p) return false;
    const fecha = this.ahora().toISOString();
    if (p.formato === FORMATO_SERIE) { if (!p.episodios.some(e => e.id === ep.episodio)) p.episodios.push({ id: ep.episodio, titulo: ep.titulo ?? ep.episodio, fecha }); }
    else if (!p.apariciones.some(a => a.episodio === ep.episodio)) p.apariciones.push({ episodio: ep.episodio, fecha });
    escribirAtomico(this.ruta(t, id), JSON.stringify(p, null, 2));
    return true;
  }
}

// ---------------------------------------------------------------- lo que ve el Director de arte y lo que se guarda al terminar
export interface OfertaBiblioteca { personajes: Array<HitBib<PersonajeBib>>; mundos: Array<HitBib<MundoBib>>; serie?: SerieBib }
/** Lo que se le ofrece al Director de arte: por cada miembro del reparto los mejores personajes, y los mejores mundos para los lugares; con serie, su reparto y mundos primero. */
export function ofertaPara(bib: BibliotecaProduccion, b: Pick<Biblia, "serie"> & Partial<Pick<Secciones, "historia" | "escenas">>, limite = 3): OfertaBiblioteca {
  const serie = b.serie ? bib.leer<SerieBib>("series", b.serie) : undefined, vistos = new Map<string, HitBib<PersonajeBib>>();
  for (const id of serie?.reparto ?? []) { const p = bib.leer<PersonajeBib>("personajes", id); if (p) vistos.set(p.id, { pieza: p, puntaje: 100 }); }
  for (const m of b.historia?.reparto ?? []) for (const h of bib.buscar<PersonajeBib>("personajes", { texto: `${m.nombre} ${m.descripcion} ${m.rol}`, etiquetas: [m.tipo], limite })) if (!vistos.has(h.pieza.id) || vistos.get(h.pieza.id)!.puntaje < h.puntaje) vistos.set(h.pieza.id, h);
  const mundos = new Map<string, HitBib<MundoBib>>();
  for (const id of serie?.mundos ?? []) { const p = bib.leer<MundoBib>("mundos", id); if (p) mundos.set(p.id, { pieza: p, puntaje: 100 }); }
  const lugares = [...new Set((b.escenas?.escenas ?? []).map(e => e.lugar))].join(" ");
  for (const h of bib.buscar<MundoBib>("mundos", { texto: `${b.historia?.logline ?? ""} ${lugares}`, limite })) if (!mundos.has(h.pieza.id)) mundos.set(h.pieza.id, h);
  const orden = <T extends PiezaBib>(m: Map<string, HitBib<T>>) => [...m.values()].sort((a, c) => c.puntaje - a.puntaje || a.pieza.id.localeCompare(c.pieza.id)).slice(0, Math.max(limite, 6));
  return { personajes: orden(vistos), mundos: orden(mundos), ...(serie ? { serie } : {}) };
}
/** Texto de la oferta para el prompt del Director de arte. */
export function textoOferta(o: OfertaBiblioteca): string {
  if (!o.personajes.length && !o.mundos.length) return "BIBLIOTECA: no hay personajes ni mundos guardados que calcen con esta historia; diseña los tuyos (se guardarán al terminar).";
  return [
    "BIBLIOTECA (consúltala ANTES de diseñar: si un personaje o mundo calza, reutilízalo con «biblioteca»: \"<id>\" y conserva su diseño; solo diseña lo que no esté):",
    ...(o.serie ? [`  Serie «${o.serie.nombre}» (tono: ${o.serie.tono}): mantén su reparto y su mundo si la historia lo permite.`] : []),
    ...o.personajes.map(h => `  personaje «${h.pieza.id}» — ${h.pieza.nombre} (${h.pieza.tipo}): ${h.pieza.diseno}; ancla: ${h.pieza.ancla.join(", ")}; color ${h.pieza.color}${h.pieza.voz ? `; voz: ${h.pieza.voz.casting}` : ""}${(h.pieza as PersonajeBib).kit ? `; rig 2D del kit «${(h.pieza as PersonajeBib).kit!.diseno}» (técnica «kit»: se dibuja con ese diseño)` : ""} · ${h.pieza.apariciones.length} aparición(es)`),
    ...o.mundos.map(h => `  mundo «${h.pieza.id}» — ${h.pieza.nombre}: ${h.pieza.descripcion}; paleta ${h.pieza.paleta.join(" ")}`),
  ].join("\n");
}
/** Ids que se ofrecieron (el validador del arte solo acepta estos). */
export const idsOfrecidos = (o: OfertaBiblioteca) => ({ personajes: o.personajes.map(h => h.pieza.id), mundos: o.mundos.map(h => h.pieza.id) });

/**
 * Al terminar: lo reutilizado suma una aparición; lo nuevo (personajes y mundo diseñados en este episodio) se guarda con procedencia. Con serie, el
 * episodio se agrega a la serie (y se crea la serie si no existía). Devuelve qué se guardó y qué se reutilizó.
 */
export function guardarDeBiblia(bib: BibliotecaProduccion, b: Biblia & Secciones, o: { ahora?: Date; detalle?: string; serieNombre?: string } = {}): { nuevos: string[]; reutilizados: string[] } {
  const fecha = (o.ahora ?? new Date()).toISOString(), nuevos: string[] = [], reutilizados: string[] = [];
  const proc = (detalle: string): ProcedenciaBib => ({ origen: "director", detalle, fecha, hash: "", episodio: b.id });
  const idsPersonaje: string[] = [];
  for (const pa of b.arte.personajes) {
    const m = b.historia.reparto.find(x => x.id === pa.id)!;
    if (pa.biblioteca) { bib.registrarAparicion("personajes", pa.biblioteca, { episodio: b.id }); reutilizados.push(`personaje:${pa.biblioteca}`); idsPersonaje.push(pa.biblioteca); continue; }
    const voz = b.sonido.voces.find(v => v.quien === pa.id);
    const r = bib.guardar<PersonajeBib>({
      formato: FORMATO_PERSONAJE, id: idDeNombre(m.nombre), nombre: m.nombre, etiquetas: [...new Set([m.tipo, ...m.rol.split(/\s+/).slice(0, 3).map(w => w.toLowerCase())])], tipo: m.tipo,
      diseno: pa.diseno, ancla: pa.ancla, color: pa.color, rig: { tipo: "vector", apariencia: aparienciaVector(pa.color, m.tipo, pa.ancla) },
      ...(voz ? { voz: { casting: voz.casting } } : {}), apariciones: [{ episodio: b.id, fecha }], procedencia: proc(o.detalle ?? `episodio ${b.id}: ${b.historia.logline}`.slice(0, 200)),
    });
    if (!r.nueva) bib.registrarAparicion("personajes", r.pieza.id, { episodio: b.id });
    (r.nueva ? nuevos : reutilizados).push(`personaje:${r.pieza.id}`); idsPersonaje.push(r.pieza.id);
  }
  let idMundo = b.arte.mundo.biblioteca;
  if (idMundo) { bib.registrarAparicion("mundos", idMundo, { episodio: b.id }); reutilizados.push(`mundo:${idMundo}`); }
  else {
    const luz = b.camara.escenas[0]?.luz.clave;
    const r = bib.guardar<MundoBib>({ formato: FORMATO_MUNDO, id: idDeNombre(b.arte.mundo.nombre), nombre: b.arte.mundo.nombre, etiquetas: [...new Set(b.arte.lugares.map(l => l.fondo))], descripcion: b.arte.mundo.descripcion, paleta: b.arte.paleta, ...(b.arte.lugares[0] ? { fondo: b.arte.lugares[0].fondo } : {}), ...(luz ? { luz } : {}), piezas: [...new Set(b.arte.tecnicas.flatMap(t => t.elementos.map(e => e.elemento)))].slice(0, 20), apariciones: [{ episodio: b.id, fecha }], procedencia: proc(o.detalle ?? `episodio ${b.id}`) });
    idMundo = r.pieza.id; if (!r.nueva) bib.registrarAparicion("mundos", r.pieza.id, { episodio: b.id });
    (r.nueva ? nuevos : reutilizados).push(`mundo:${r.pieza.id}`);
  }
  if (b.serie) {
    if (!bib.leer("series", b.serie)) bib.guardar<SerieBib>({ formato: FORMATO_SERIE, id: b.serie, nombre: o.serieNombre ?? b.serie, tono: b.historia.tesis.texto.slice(0, 120), reparto: idsPersonaje, mundos: [idMundo], episodios: [], procedencia: proc(`serie creada en el episodio ${b.id}`) });
    bib.registrarAparicion("series", b.serie, { episodio: b.id, titulo: b.historia.logline.slice(0, 80) });
  }
  return { nuevos, reutilizados };
}
/** Títere vector del motor para un diseño nuevo (lo que el animatic dibuja): objeto = anguloso, personaje = redondo; un accesorio si el ancla lo nombra. */
export function aparienciaVector(color: string, tipo: "personaje" | "objeto", ancla: string[] = []): ApVector {
  const a = ancla.join(" ").toLowerCase();
  const accesorio = /gafa|lente/.test(a) ? "gafas" : /sombrer|gorr/.test(a) ? "sombrero" : /corbat/.test(a) ? "corbata" : /lazo|mo[ñn]o/.test(a) ? "lazo" : /capa/.test(a) ? "capa" : /antena/.test(a) ? "antenas" : "ninguno";
  return { cuerpo: tipo === "objeto" ? (/pixel|píxel/.test(a) ? "pixel" : "anguloso") : "redondo", color: /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#888888", accesorio, pelo: tipo === "objeto" ? "ninguno" : "corto" };
}
