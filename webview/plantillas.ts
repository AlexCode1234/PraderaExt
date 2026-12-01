/**
 * Cajón «Plantillas» (0.23.1): clasificación, búsqueda, filtros y orden. Todo son funciones PURAS (se prueban sin navegador) más el HTML de las filas;
 * el acordeón (webview/acordeon.ts) las pliega y recuerda su estado.
 *  - `categoriaDe`: la categoría que eligió la persona (campo `categoria` / `subcategoria` de la plantilla, viaja al exportar) manda; si no hay, se DEDUCE de las tarjetas que usa.
 *  - `buscar`: sin mayúsculas ni tildes; por nombre, descripción, categoría, subcategoría, tipo de tarjeta (también su nombre visible en español), disparador y entradas.
 *  - `agrupar`: categorías → subcategorías → plantillas, con contadores; orden por nombre, recientes o más usadas.
 */
import type { FlowTemplate, Flow, Step } from "../src/types";
import { flowsOf } from "../src/types";

const MARCAS = /[̀-ͯ]/g;
/** Sin tildes ni mayúsculas (y sin espacios de los bordes). */
export const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(MARCAS, "").toLowerCase().trim();

export interface Clase { categoria: string; subcategoria: string; elegida: boolean }

/** Las tarjetas de una plantilla, aunque esté mal formada (sin pasos, con un flujo vacío o con un elemento nulo): nunca lanza. */
const tarjetas = (t: FlowTemplate): Step[] => { try { return flowsOf(t).flatMap((f: Flow) => (Array.isArray(f?.steps) ? f.steps : [])).filter((s): s is Step => !!s && typeof s === "object"); } catch { return []; } };
const txt = (v: unknown) => (typeof v === "string" ? v : v === undefined || v === null ? "" : String(v));
const tiene = (t: FlowTemplate, ...ks: string[]) => tarjetas(t).some(s => ks.includes(s.kind));
const triggers = (t: FlowTemplate) => tarjetas(t).filter(s => s.kind === "trigger").map(s => String((s as { trigger?: string }).trigger ?? ""));
const conn = (t: FlowTemplate, re: RegExp) => tarjetas(t).some(s => s.kind === "conn" && re.test(String((s as { op?: string }).op ?? "")));

/** La categoría y subcategoría que salen de lo que la plantilla HACE (sin campo explícito). Función pura. */
export function deducirCategoria(t: FlowTemplate): { categoria: string; subcategoria: string } {
  const nombre = norm(txt(t.name) + " " + txt(t.description)), trigs = triggers(t);
  if (tiene(t, "video")) {
    if (tiene(t, "excel", "table")) return { categoria: "Video", subcategoria: "Datos" };
    if (/histori|cuento|personaje/.test(nombre)) return { categoria: "Video", subcategoria: "Historias" };
    if (/anuncio|oferta|lanzamiento|testimonio|beneficio/.test(nombre)) return { categoria: "Video", subcategoria: "Anuncios" };
    if (/notici/.test(nombre)) return { categoria: "Video", subcategoria: "Noticias" };
    return { categoria: "Video", subcategoria: "Desde una idea" };
  }
  if (tiene(t, "sound", "listen")) return { categoria: "Sonido", subcategoria: "Efectos y música" };
  if (/linkedin|facebook|instagram|redes/.test(nombre)) return { categoria: "Redes", subcategoria: /promo/.test(nombre) ? "Promoción" : "LinkedIn" };
  if (tiene(t, "kb")) return { categoria: "Documentos", subcategoria: "Conocimiento" };
  if (tiene(t, "pdf", "word")) return { categoria: "Documentos", subcategoria: /factura/.test(nombre) ? "Facturas" : "PDF y Word" };
  if (tiene(t, "email") || trigs.includes("email")) return { categoria: "Correo y mensajería", subcategoria: "Correo" };
  if (trigs.includes("telegram") || conn(t, /^telegram/)) return { categoria: "Correo y mensajería", subcategoria: "Telegram" };
  if (tiene(t, "browser")) return { categoria: "Avisos y vigilancia", subcategoria: "Paneles" };
  if (trigs.includes("rss")) return { categoria: "Avisos y vigilancia", subcategoria: "RSS" };
  if (tiene(t, "web") && tiene(t, "notify")) return { categoria: "Avisos y vigilancia", subcategoria: /precio/.test(nombre) ? "Precios" : "Web" };
  if (trigs.includes("webhook")) return { categoria: "Datos", subcategoria: "Webhooks" };
  if (tiene(t, "excel") || conn(t, /^(sheets|google)/)) return { categoria: "Datos", subcategoria: "Planillas" };
  if (tiene(t, "table", "db", "http")) return { categoria: "Datos", subcategoria: "Tablas" };
  return { categoria: "Sin clasificar", subcategoria: "General" };
}
/** La clase de una plantilla: la que eligió la persona manda sobre la deducida. */
export function categoriaDe(t: FlowTemplate): Clase {
  const c = txt(t.categoria).trim(), s = txt(t.subcategoria).trim();
  if (c) return { categoria: c, subcategoria: s || "General", elegida: true };
  try { const d = deducirCategoria(t); return { ...d, elegida: false }; } catch { return { categoria: "Sin clasificar", subcategoria: "General", elegida: false }; }
}

/** 0.23.3: cómo se hace el video de una plantilla, deducido de sus tarjetas (función pura). «dirigida» = tiene la tarjeta `director` (la IA decide dirección, paleta y formatos en cada ejecución);
 *  «fija» = dibuja video pero el estilo y el formato están escritos en la plantilla. Sin tarjeta de video no hay etiqueta (`undefined`). */
export type Modo = "dirigida" | "fija";
export function modoDe(t: FlowTemplate): Modo | undefined {
  const ks = tarjetas(t).map(s => s.kind);
  if (ks.includes("director")) return "dirigida";
  return ks.includes("video") ? "fija" : undefined;
}
export const MODO_TXT: Record<Modo, string> = { dirigida: "Dirigida por IA", fija: "Formato fijo" };
export const MODO_AYUDA: Record<Modo, string> = { dirigida: "La IA dirige el video: la dirección, la paleta y los formatos cambian en cada ejecución.", fija: "El estilo y el formato están escritos en la plantilla: el video sale siempre con el mismo aspecto." };
export const MODO_LINEA = "«Dirigida por IA»: dirección, paleta y formatos cambian en cada ejecución · «Formato fijo»: estilo y formato escritos en la plantilla.";
/** La sugerencia discreta de las de formato fijo. */
export const SUGERENCIA_VARIEDAD = "¿Buscas variedad? Usa «Video diario de tecnología e IA» o «Video dirigido desde una idea».";

export interface Item { t: FlowTemplate; clase: Clase; usos: number; indice: number; fabrica: boolean; mia: boolean; disparador: string; modo?: Modo }
/** Arma los items con lo que hace falta para filtrar/ordenar. `fabrica`: id → versión de fábrica; `usos`: id de plantilla → cuántos bots la usan; `trigText`: el disparador en palabras. */
export function armarItems(ts: FlowTemplate[], usos: Record<string, number>, fabrica: Record<string, number>, trigText: (t: FlowTemplate) => string): Item[] {
  const out: Item[] = [];
  (Array.isArray(ts) ? ts : []).forEach((t, indice) => {
    if (!t || typeof t !== "object") return;                        // una entrada nula no puede dejar la lista en blanco
    const f = (fabrica ?? {})[t.id];
    let disparador = ""; try { disparador = trigText(t); } catch { /* sin disparador legible */ }
    out.push({ t, modo: modoDe(t), clase: categoriaDe(t), usos: (usos ?? {})[t.id] ?? 0, indice, fabrica: f !== undefined, mia: f === undefined || !(t.version <= f), disparador });
  });
  return out;
}

export type Filtro = "en-uso" | "sin-usar" | "mias" | "fabrica" | "dirigida" | "fija";
export type Orden = "nombre" | "recientes" | "usadas";
export const FILTROS: Array<[Filtro, string]> = [["en-uso", "En uso"], ["sin-usar", "Sin usar"], ["mias", "Mías"], ["fabrica", "De fábrica"], ["dirigida", "Dirigida por IA"], ["fija", "Formato fijo"]];

/** Los campos donde se busca (ya normalizados). `kindTxt`: nombre visible de cada tipo de tarjeta. */
export function campos(it: Item, kindTxt: Record<string, string>): Record<string, string> {
  const t = it.t, kinds = [...new Set(tarjetas(t).map(s => s.kind))];
  return {
    nombre: norm(txt(t.name)), descripcion: norm(txt(t.description)), categoria: norm(it.clase.categoria), subcategoria: norm(it.clase.subcategoria),
    tarjeta: norm(kinds.map(k => `${k} ${kindTxt[k] ?? ""}`).join(" ")), disparador: norm(it.disparador),
    entradas: norm(Object.entries(t.vars ?? {}).map(([k, v]) => `${k} ${txt(v?.description)}`).join(" ")),
  };
}
/** ¿Coincide con la búsqueda? Cada palabra debe aparecer en algún campo (sin tildes ni mayúsculas). Devuelve en qué campos, o null si no. */
export function coincide(it: Item, q: string, kindTxt: Record<string, string>): string[] | null {
  const ps = norm(q).split(/\s+/).filter(Boolean); if (!ps.length) return [];
  const c = campos(it, kindTxt), hit = new Set<string>();
  for (const p of ps) { const en = Object.keys(c).filter(k => c[k].includes(p)); if (!en.length) return null; en.forEach(k => hit.add(k)); }
  return [...hit];
}
export function filtrar(items: Item[], o: { q?: string; filtros?: Filtro[]; kindTxt: Record<string, string> }): Item[] {
  const fs = o.filtros ?? [];
  return items.filter(it => {
    if (fs.includes("en-uso") && it.usos === 0) return false;
    if (fs.includes("sin-usar") && it.usos > 0) return false;
    if (fs.includes("mias") && !it.mia) return false;
    if (fs.includes("fabrica") && !it.fabrica) return false;
    if (fs.includes("dirigida") && it.modo !== "dirigida") return false;
    if (fs.includes("fija") && it.modo !== "fija") return false;
    return !o.q || coincide(it, o.q, o.kindTxt) !== null;
  });
}
export function ordenar(items: Item[], orden: Orden): Item[] {
  const nom = (i: Item) => txt(i.t.name) || txt(i.t.id), cmp = (a: Item, b: Item) => nom(a).localeCompare(nom(b), "es", { sensitivity: "base" });
  return [...items].sort(orden === "recientes" ? (a, b) => b.indice - a.indice : orden === "usadas" ? (a, b) => b.usos - a.usos || cmp(a, b) : cmp);
}

export interface Subgrupo { nombre: string; items: Item[] }
export interface Grupo { nombre: string; n: number; subs: Subgrupo[] }
const PREFERIDAS = ["Video", "Avisos y vigilancia", "Documentos", "Correo y mensajería", "Datos", "Sonido", "Redes"];
/** Categorías → subcategorías → plantillas, con el orden ya aplicado; las categorías de fábrica primero (en un orden estable), luego las demás por nombre. */
export function agrupar(items: Item[], orden: Orden = "nombre"): Grupo[] {
  const cats = new Map<string, Map<string, Item[]>>();
  const dirFirst = (l: Item[]) => [...l.filter(i => i.modo === "dirigida"), ...l.filter(i => i.modo !== "dirigida")];       // en Video, las dirigidas primero
  for (const it of ordenar(items, orden)) {
    const m = cats.get(it.clase.categoria) ?? new Map<string, Item[]>(); cats.set(it.clase.categoria, m);
    (m.get(it.clase.subcategoria) ?? m.set(it.clase.subcategoria, []).get(it.clase.subcategoria)!).push(it);
  }
  const pos = (n: string) => { const i = PREFERIDAS.indexOf(n); return i < 0 ? 100 : i; };
  return [...cats.entries()].sort((a, b) => pos(a[0]) - pos(b[0]) || a[0].localeCompare(b[0], "es")).map(([nombre, m]) => ({
    nombre, n: [...m.values()].reduce((a, l) => a + l.length, 0),
    subs: [...m.entries()].map(([sn, list]) => ({ nombre: sn, items: nombre === "Video" ? dirFirst(list) : list })).sort((a, b) => (nombre === "Video" ? Number(b.items.some(i => i.modo === "dirigida")) - Number(a.items.some(i => i.modo === "dirigida")) : 0) || a.nombre.localeCompare(b.nombre, "es")),
  }));
}

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
/** Escapa y resalta (<mark>) las palabras buscadas, sin distinguir tildes ni mayúsculas (los índices se mapean al texto original). */
export function resaltar(texto: string, q: string): string {
  const ps = norm(q).split(/\s+/).filter(Boolean); if (!ps.length || !texto) return esc(texto);
  let n = "", mapa: number[] = [];
  for (let i = 0; i < texto.length; i++) { const c = norm(texto[i]); if (texto[i] === " " || c) { n += c || " "; for (let k = 0; k < (c || " ").length; k++) mapa.push(i); } }
  const marcas: Array<[number, number]> = [];
  for (const p of ps) { let at = 0; for (;;) { const i = n.indexOf(p, at); if (i < 0) break; marcas.push([mapa[i], mapa[i + p.length - 1] + 1]); at = i + p.length; } }
  marcas.sort((a, b) => a[0] - b[0]);
  const fus: Array<[number, number]> = []; for (const m of marcas) { const u = fus[fus.length - 1]; if (u && m[0] <= u[1]) u[1] = Math.max(u[1], m[1]); else fus.push([m[0], m[1]]); }
  let out = "", p0 = 0; for (const [a, b] of fus) { out += esc(texto.slice(p0, a)) + "<mark>" + esc(texto.slice(a, b)) + "</mark>"; p0 = b; }
  return out + esc(texto.slice(p0));
}

/** La fila compacta (summary) de una plantilla: nombre, versión, disparador en palabras, cuántos bots la usan, «Asignar a…» y «Editar». */
export function filaHtml(it: Item, o: { q?: string; bots: Array<{ id: string; name: string }> }): string {
  const t = it.t;
  return `<summary><span class="tr-nombre"><b>${resaltar(txt(t.name) || txt(t.id), o.q ?? "")}</b> <small>v${esc(t.version ?? "")}</small></span>
    ${it.modo ? `<span class="tr-modo m-${it.modo}" title="${esc(MODO_AYUDA[it.modo])}">${MODO_TXT[it.modo]}</span>` : ""}<span class="tr-trig">${resaltar(it.disparador, o.q ?? "")}</span><span class="tr-uso">${it.usos ? `${it.usos} ${it.usos === 1 ? "bot" : "bots"}` : "sin usar"}</span>
    <select data-act="assign" aria-label="Asignar «${esc(t.name ?? t.id)}» a un bot"><option value="">Asignar a…</option>${o.bots.map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join("")}</select>
    <button type="button" class="btn sm pri" data-act="edit">Editar</button></summary>`;
}

/** Los filtros activos en palabras («En uso, Mías»), para el contador y el mensaje de vacío. */
export const filtrosTxt = (fs: Iterable<Filtro>): string => [...fs].map(k => FILTROS.find(f => f[0] === k)?.[1] ?? k).join(", ");
/** El estado guardado del cajón por una versión anterior (o roto) → solo lo que se recuerda: el orden. Los filtros y la búsqueda NUNCA se recuerdan. */
export function ordenGuardado(st: unknown): Orden {
  const o = (st && typeof st === "object" ? (st as { plantillas?: { orden?: unknown } }).plantillas?.orden : undefined);
  return o === "recientes" || o === "usadas" || o === "nombre" ? o : "nombre";
}
