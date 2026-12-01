import { validarGuion, type Escena } from "../guion";
import { datoDeEscena } from "./animatic";
import { recortarEnPalabra } from "./reparto";

/**
 * RESPALDO DE CONCEPTO (r9, 2026-11-29). el autor rechazó tres piezas: 13 de 19 escenas salieron con el títere del animatic (monitos rectangulares parados frente
 * a una ventana con un globo «Narrador: …» que acumulaba la locución). Política nueva del host: el títere NUNCA es salida final.
 *  1. Si el animador no pasa todo, se monta su MEJOR intento que ejecuta (simulacion.ts → aceptarMejorIntento), con lo pendiente como aviso.
 *  2. Solo si ningún intento ejecuta, esta escena: SIN personajes, el dato de la escena y una animación de partículas con sentido (formato «campo-puntos»
 *     del catálogo: los mismos puntos pasan de nube a grupos a ruta) o, en escenas cortas con cifra, el «contador». Si el catálogo la rechazara, un «bloque».
 * Determinista: misma voz y duración = misma escena. Los rótulos son palabras clave (no la frase dicha: la frase ya va en el subtítulo).
 */
const VACIAS = new Set(["como", "cada", "cuando", "donde", "desde", "entre", "hasta", "hacia", "para", "pero", "porque", "sobre", "sigue", "sin", "tras", "esta", "este", "estos", "estas", "otra", "otro", "otras", "otros", "puede", "pueden", "tiene", "tienen", "hace", "hacen", "solo", "también", "todo", "toda", "todos", "todas", "muchos", "muchas", "mismo", "misma", "según", "aunque", "entonces", "mientras", "luego", "donde", "cuál", "cómo", "qué", "quién", "dónde", "cuánto", "ellos", "ellas", "nuestro", "nuestra", "suyo", "suya", "algún", "alguna", "alguno", "ningún", "ninguna", "parte", "veces", "antes", "después", "ahora", "menos", "más", "muy", "bien", "sólo", "están", "estar", "estaba", "fueron", "sería", "había", "hacer", "decir", "dice", "dijo"]);
/** Palabras clave de una línea de voz (sin repetir, en orden, sin palabras vacías): de 5 letras o más, o siglas y cifras. */
export function palabrasClave(texto: string, max = 6): string[] {
  const out: string[] = [], vistos = new Set<string>();
  for (const w of String(texto ?? "").replace(/\*/g, "").split(/[^\p{L}\p{N}%/.-]+/u)) {
    const p = w.replace(/^[.\-/]+|[.\-/]+$/g, ""), k = p.toLowerCase();
    if (!p || vistos.has(k) || VACIAS.has(k)) continue;
    if (!(p.length >= 5 || /^[A-Z0-9]{2,}$/.test(p) || /\d/.test(p))) continue;
    vistos.add(k); out.push(p);
    if (out.length >= max) break;
  }
  return out;
}
const FORMAS = ["nube", "grupos", "ruta"] as const;
/** Escena de concepto sin personajes para la escena cuya voz es `voz` y dura `dur` s (ver el encabezado). Siempre válida para el catálogo. */
export function respaldoDeConcepto(voz: string, dur: number, o: { aspecto?: string; estilo?: string } = {}): Escena {
  const dato = datoDeEscena(voz), claves = palabrasClave(voz, 6), base = { planos: false, dur, voz, transicion: { tipo: "corte" }, respaldo: "concepto" };
  // el rótulo grande: la cifra CON unidad o la sigla (datoDeEscena); sin ellas, dos palabras clave. Nunca una cifra suelta.
  const titulo = recortarEnPalabra(dato.titulo || claves.slice(0, 2).join(" ") || "Así funciona", 40);
  const cm = /^(-?\d+(?:[.,]\d+)?)\s+(.+)$/.exec(dato.titulo.replace(/(\d)[\s.](?=\d{3}(?!\d))/g, "$1"));
  const candidatas: Array<Record<string, unknown>> = [];
  if (cm && dur < 4) {
    const unidad = cm[2] === "%" ? "%" : cm[2];
    candidatas.push({ ...base, formato: "contador", datos: { valor: Number(cm[1].replace(",", ".")), ...(unidad.length <= 8 ? { sufijo: unidad === "%" ? "%" : ` ${unidad}` } : { etiqueta: recortarEnPalabra(unidad, 60) }) } });
  }
  // tres estados de los MISMOS puntos (cada punto representa lo que nombra la línea): cada estado nombra una o dos palabras clave (lo que se agrupa, lo que se ordena, a dónde llega)
  const resto = claves.filter(c => !titulo.toLowerCase().includes(c.toLowerCase()));
  const fuente = resto.length >= 2 ? resto : claves;
  const estados = FORMAS.map((forma, i) => ({ forma, rotulo: recortarEnPalabra(fuente.slice(i * 2, i * 2 + 2).join(" "), 36) })).filter((x, i, xs) => x.rotulo && xs.findIndex(y => y.rotulo === x.rotulo) === i);
  if (estados.length < 2) estados.splice(0, estados.length, { forma: "nube", rotulo: recortarEnPalabra(fuente[0] ?? titulo, 36) }, { forma: "ruta", rotulo: "Así funciona" });
  if (dur >= 4) candidatas.push({ ...base, formato: "campo-puntos", datos: { titulo, puntos: 66, estados } });       // durMin del formato: 4 s
  candidatas.push({ ...base, formato: "bloque", datos: { texto: titulo } });
  for (const c of candidatas) {
    const v = validarGuion({ version: 1, aspecto: o.aspecto ?? "9:16", estilo: o.estilo ?? "neon", escenas: [c] });
    if (v.ok) return c as unknown as Escena;
  }
  return candidatas[candidatas.length - 1] as unknown as Escena;
}
/** ¿La escena es un respaldo de concepto del host (sin personajes)? */
export const esRespaldoConcepto = (e: unknown): boolean => !!e && typeof e === "object" && (e as { respaldo?: unknown }).respaldo === "concepto";
