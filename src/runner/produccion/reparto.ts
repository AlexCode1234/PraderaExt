import type { Biblia, Secciones } from "./biblia";
import type { PersonajeBib } from "./biblioteca";

/**
 * CONTINUIDAD DE LA PRODUCCIÓN (2026-11-28: el mismo reparto salía con 6 diseños distintos y el fondo cambiaba de color en cada escena).
 * Causa: cada escena la escribe una llamada independiente del modelo y cada una elegía su monito, su color y su fondo (L.ORDEN[n]).
 * Arreglo en el host, determinista: la dirección de arte de la corrida (paleta, fondo, franja del subtítulo y el REPARTO con diseño y color por id)
 * se calcula UNA vez desde la biblia y viaja a la caja de cada escena (PK.__produccion). El animador instancia por id (PK.reparto("id")) y solo coloca
 * y anima; la validación estática de su código rechaza los personajes dibujados por su cuenta y pide corrección dentro del presupuesto.
 */

/** Diseños humanos/no humanos del rig 2D del kit (PK.PERSONAJES) que el reparto puede tomar. */
export const DISENOS_KIT = ["monito-e", "monito-a", "monito-c", "monito-d", "monito-b"] as const;
/** Palabras del diseño (Director de arte) → diseño del rig: lo que se parece manda; el resto, por orden sin repetir. */
const PISTAS_KIT: Array<[RegExp, (typeof DISENOS_KIT)[number]]> = [
  [/robot|m[áa]quina|f[áa]brica|angulos|mec[áa]nic|androide|chip|servidor/i, "monito-c"],
  [/gat[oa]|felin/i, "monito-b"],
  [/os[oa]\b|oso |peluch/i, "monito-d"],
  [/ni[ñn][oa]|chic[oa]|joven|estudiante/i, "monito-a"],
  [/human|persona|mujer|hombre|adult|compradora|comprador|cliente|usuaria|usuario|responsable|gerente|reportera|periodista/i, "monito-e"],
];
/** Forma de un objeto del reparto (PK.reparto de tipo objeto): la deduce del diseño; sin pista, tarjeta. */
const PISTAS_FORMA: Array<[RegExp, ObjetoForma]> = [[/oblea|disco|moneda|plato|c[íi]rculo|redond/i, "disco"], [/bandeja|caja de fichas|tray/i, "bandeja"], [/rack|servidor|torre|estante/i, "rack"], [/caja|paquete/i, "caja"]];
export type ObjetoForma = "disco" | "bandeja" | "rack" | "tarjeta" | "caja";

export interface MiembroCaja { tipo: "personaje" | "objeto"; nombre: string; color: string; kit?: string; paleta?: Record<string, string>; forma?: ObjetoForma }
/** Lo que el host fija en la caja de cada escena de una producción (contrato con media/video/pradera-kit.js → PK.__produccion). */
export interface ProduccionCaja {
  fondo: string; paleta: string[]; paletaSim: Record<string, string>; visual?: string;
  reparto: Record<string, MiembroCaja>;
  /** y lógica (1080 x 1920) donde empieza la franja del subtítulo: el host recorta ahí lo del animador. */ banda?: number;
  /** y lógica del piso de la escena (centro de los cortes de plano del host). */ suelo?: number;
  /** El host corta de plano (encuadre de lo que ya existe) cada ~2,5 s. */ cortes?: boolean;
}

/** Layout del estilo «limpio» (espejo de PK.limpio.FRANJAS en pradera-kit.js): escena hasta 0,5625 H, piso 0,05 H, zócalo del subtítulo debajo. */
export const FRANJAS_LIMPIO = { escena: 0.5625, piso: 0.05 } as const;
export function bandaLimpio(alto = 1920): { banda: number; suelo: number } {
  const e = Math.round(alto * FRANJAS_LIMPIO.escena), p = Math.round(alto * (FRANJAS_LIMPIO.escena + FRANJAS_LIMPIO.piso));
  return { banda: p, suelo: e + Math.round((p - e) * 0.55) };
}

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (c: unknown, def: string) => (typeof c === "string" && HEX.test(c.trim()) ? c.trim().toUpperCase() : def);
const lum = (c: string) => { const n = parseInt(c.slice(1), 16); return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
const mezcla = (a: string, b: string, k: number) => { const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), c = (s: number) => Math.round(((x >> s) & 255) * (1 - k) + ((y >> s) & 255) * k); return "#" + [16, 8, 0].map(s => c(s).toString(16).padStart(2, "0")).join("").toUpperCase(); };

/**
 * (2026-11-29, orden del autor: «no quiero volver a ver esos monitos con cara cuadrada»): las producciones editoriales (serie «homura-noticias»: Homura,
 * Canelo, Bruno) NO tienen personajes. Todo miembro del reparto (también los que la biblia trae como «personaje») es un OBJETO de diseño y color fijos por id;
 * el pedido al animador prohíbe figuras humanas o con cara. La continuidad se conserva. Las series con personaje propio (la tienda de ejemplo…) siguen con el rig.
 */
export const sinPersonajes = (b: { serie?: string }): boolean => b.serie === "homura-noticias";
function repartoSoloObjetos(b: Pick<Biblia & Secciones, "historia" | "arte">, o: { biblioteca?: Map<string, PersonajeBib> }): Record<string, MiembroCaja> {
  const out: Record<string, MiembroCaja> = {};
  for (const m of b.historia.reparto) {
    const pa = b.arte.personajes.find(p => p.id === m.id), bib = pa?.biblioteca ? o.biblioteca?.get(pa.biblioteca) : undefined, color = hex(pa?.color || bib?.color, "#888888");
    const t = `${pa?.diseno ?? ""} ${m.descripcion} ${m.nombre}`;
    out[m.id] = { tipo: "objeto", nombre: m.nombre, color, forma: PISTAS_FORMA.find(([re]) => re.test(t))?.[1] ?? "tarjeta" };
  }
  return out;
}

/** Reparto de la biblia → diseño del rig y color POR ID (estable entre escenas: el índice es el del reparto completo, no el de la escena). */
export function repartoDeBiblia(b: Pick<Biblia & Secciones, "historia" | "arte"> & { serie?: string }, o: { biblioteca?: Map<string, PersonajeBib> } = {}): Record<string, MiembroCaja> {
  if (sinPersonajes(b)) return repartoSoloObjetos(b, o);
  const out: Record<string, MiembroCaja> = {}, usados = new Set<string>();
  const pjs = b.historia.reparto.filter(m => m.tipo === "personaje");
  // primero los que traen su rig de la biblioteca y los que tienen una pista clara en su diseño; después el resto por orden, sin repetir
  const elegido = new Map<string, string>();
  for (const m of pjs) {
    const pa = b.arte.personajes.find(p => p.id === m.id), bib = pa?.biblioteca ? o.biblioteca?.get(pa.biblioteca) : undefined;
    if (bib?.kit?.diseno) { elegido.set(m.id, bib.kit.diseno); usados.add(bib.kit.diseno); }
  }
  for (const m of pjs) {
    if (elegido.has(m.id)) continue;
    const pa = b.arte.personajes.find(p => p.id === m.id), texto = `${pa?.diseno ?? ""} ${m.descripcion} ${m.nombre}`;
    const pista = PISTAS_KIT.find(([re, d]) => re.test(texto) && !usados.has(d));
    if (pista) { elegido.set(m.id, pista[1]); usados.add(pista[1]); }
  }
  for (const m of pjs) {
    if (elegido.has(m.id)) continue;
    const libre = DISENOS_KIT.find(d => !usados.has(d)) ?? DISENOS_KIT[pjs.indexOf(m) % DISENOS_KIT.length];
    elegido.set(m.id, libre); usados.add(libre);
  }
  for (const m of b.historia.reparto) {
    const pa = b.arte.personajes.find(p => p.id === m.id), bib = pa?.biblioteca ? o.biblioteca?.get(pa.biblioteca) : undefined, color = hex(pa?.color || bib?.color, "#888888");
    if (m.tipo === "personaje") out[m.id] = { tipo: "personaje", nombre: m.nombre, color, kit: elegido.get(m.id)!, ...(bib?.kit?.paleta ? { paleta: bib.kit.paleta } : {}) };
    else { const t = `${pa?.diseno ?? ""} ${m.descripcion} ${m.nombre}`; out[m.id] = { tipo: "objeto", nombre: m.nombre, color, forma: PISTAS_FORMA.find(([re]) => re.test(t))?.[1] ?? "tarjeta" }; }
  }
  return out;
}

/** Dirección de producción de la corrida (una sola para todas las escenas): fondo y paleta del Director de arte, franja del subtítulo y reparto. */
export function produccionDeBiblia(b: Pick<Biblia & Secciones, "historia" | "arte"> & { aspecto?: string; serie?: string }, o: { biblioteca?: Map<string, PersonajeBib> } = {}): ProduccionCaja {
  const pal = (b.arte.paleta ?? []).map(c => hex(c, "")).filter(Boolean), fondo = pal[0] || "#252A34", oscuro = lum(fondo) < 0.45;
  const texto = pal.find((c, i) => i > 0 && Math.abs(lum(c) - lum(fondo)) > 0.45) ?? (oscuro ? "#F2E8D5" : "#2B2230");
  const acentos = pal.filter(c => c !== fondo && c !== texto);
  const paletaSim: Record<string, string> = { fondo, texto, acento: acentos[0] ?? "#E8A23A", acento2: acentos[1] ?? acentos[0] ?? "#45A69A", tenue: mezcla(fondo, texto, 0.45), tarjeta: mezcla(fondo, texto, oscuro ? 0.12 : 0.06) };
  const vertical = (b.aspecto ?? "9:16") === "9:16", limpio = b.arte.visual === "limpio";
  return {
    fondo, paleta: pal, paletaSim, ...(b.arte.visual ? { visual: b.arte.visual } : {}), reparto: repartoDeBiblia(b, o),
    ...(limpio && vertical ? bandaLimpio(1920) : {}), cortes: true,
  };
}

/** Llamada del animador para instanciar a un miembro del reparto (la que se le enseña en el pedido). */
export const llamadaReparto = (id: string, m: MiembroCaja): string => m.tipo === "personaje"
  ? `PK.reparto(${JSON.stringify(id)}).en(x, F.suelo).tam(px).mira(1|-1).accion("caminar|apuntar|tomar|pensar|sorpresa|celebrar|hablar", t).expresion(e).dibujar()`
  : `PK.reparto(${JSON.stringify(id)}).en(cx, cy).tam(px).gira(rad).dibujar()`;

const sinComentarios = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:\\])\/\/[^\n]*/g, "$1 ");
/**
 * VALIDACIÓN ESTÁTICA del código de una escena de producción (antes de la caja): cada personaje del reparto que actúa en la escena se instancia por id con
 * PK.reparto("id"); nadie dibuja personajes con su propio diseño (PK.personaje, L.monito, PK.papel.persona, PK.q3d.personaje). Devuelve los errores
 * (vacío = pasa); van al animador como corrección dentro de su presupuesto de reintentos.
 */
export function revisarCodigoReparto(codigo: string, o: { sujetos: string[]; reparto: Record<string, MiembroCaja> }): string[] {
  const src = sinComentarios(String(codigo ?? "")), er: string[] = [];
  const usados = new Set([...src.matchAll(/PK\s*\.\s*reparto\s*\(\s*(["'`])([^"'`]+)\1/g)].map(m => m[2]));
  const desconocidos = [...usados].filter(id => !o.reparto[id]);
  if (desconocidos.length) er.push(`PK.reparto(${desconocidos.map(x => JSON.stringify(x)).join(", ")}) no existe: el reparto de esta producción es ${Object.keys(o.reparto).map(x => JSON.stringify(x)).join(", ")}.`);
  const faltan = o.sujetos.filter(id => o.reparto[id]?.tipo === "personaje" && !usados.has(id));
  if (faltan.length) er.push(`En esta escena actúa${faltan.length > 1 ? "n" : ""} ${faltan.map(id => `«${o.reparto[id].nombre}»`).join(" y ")}: instáncialo${faltan.length > 1 ? "s" : ""} con ${faltan.map(id => `PK.reparto(${JSON.stringify(id)})`).join(" y ")} (su diseño y su color los fija la biblia; tú lo colocas y lo animas).`);
  const propios = [[/\bPK\s*\.\s*personaje\s*\(/, "PK.personaje(...)"], [/\b\w+\s*\.\s*monito\s*\(/, "L.monito(...)"], [/\bPK\s*\.\s*papel\s*\.\s*persona\s*\(/, "PK.papel.persona(...)"], [/\bPK\s*\.\s*q3d\s*\.\s*personaje\s*\(/, "PK.q3d.personaje(...)"]] as const;
  const usa = propios.filter(([re]) => re.test(src)).map(([, n]) => n);
  if (usa.length) er.push(`Usas ${usa.join(", ")}: en una producción los personajes salen SOLO del reparto (PK.reparto("id")), con el mismo diseño en todas las escenas. No dibujes personajes propios ni testigos.`);
  if (/\.\s*paleta\s*\(/.test(src) && usados.size) er.push("No recolorees a un personaje del reparto (.paleta(...)): su color lo fija la biblia.");
  return er;
}

/** Corta un texto a `max` caracteres en un límite de palabra (con «…»); si cabe, lo deja entero. Nunca corta a mitad de palabra. */
export function recortarEnPalabra(texto: string, max: number): string {
  const t = String(texto ?? "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const corte = t.slice(0, Math.max(1, max - 1)), i = corte.lastIndexOf(" ");
  return (i > max * 0.4 ? corte.slice(0, i) : corte).replace(/[\s,;:.\-–—]+$/u, "") + "…";
}
