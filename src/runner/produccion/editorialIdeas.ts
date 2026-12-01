/**
 * EDITORIAL · idea del día para los canales que NO viven de noticias (Código Arcade, TuCanalDev).
 * El insumo es una IDEA (un minijuego o mecánica; un tema de construcción), no un artículo de un RSS. La persona edita la lista en la plantilla (variable IDEAS / TEMAS),
 * el modelo puede proponer una nueva y el host garantiza que no se repita lo ya hecho (el historial es el mismo `historial_video` que usan las demás plantillas: campo `tema`).
 * Todo aquí es puro: entrada → salida.
 */
export const IDEAS_ARCADE_SEMILLA: readonly string[] = [
  "Pong donde la pelota rebota y acelera con cada golpe de pala",
  "Serpiente que crece al comer y muere si se muerde la cola",
  "Salto con gravedad: un cuadrado que salta plataformas",
  "Lluvia de asteroides que hay que esquivar moviendo una nave",
  "Fondo con parallax: tres capas de montañas que se mueven a distinta velocidad",
  "Partículas que explotan al chocar una bola contra la pared",
  "Enemigo que persigue al jugador y lo alcanza si se queda quieto",
  "Rompe ladrillos: la bola rompe bloques y rebota según dónde pega en la pala",
  "Nave que dispara balas con enfriamiento entre disparo y disparo",
  "Péndulo con física: una bola colgada de un hilo que oscila y se amortigua",
  "Plataforma con doble salto y coyote time",
  "Laberinto que se genera solo con un algoritmo y un jugador que lo recorre",
  "Pájaro que salta entre tuberías al estilo Flappy",
  "Cámara que sigue al jugador con suavizado sobre un mapa grande",
  "Gravedad entre planetas: una nave curva su trayectoria cerca de un planeta",
  "Pelotas que rebotan unas con otras dentro de una caja",
  "Corredor infinito con obstáculos que aparecen cada vez más rápido",
  "Tablero de 15 bloques que se acomodan solos con un movimiento animado",
  "Disparo con puntería asistida: un cañón apunta al objetivo que se mueve",
  "Estela luminosa que sigue al jugador y se desvanece",
  "Space Invaders: filas de enemigos que bajan y se aceleran al quedar pocos",
  "Ola de enemigos que aparecen en círculo y el jugador los esquiva",
];
export const TEMAS_CONSTRUCCION_SEMILLA: readonly string[] = [
  "Aislar los datos de cada empresa en un sistema multi-tenant",
  "Cola offline de un punto de venta que se sincroniza al volver la conexión",
  "Permisos por perfil y no por rol",
  "Migraciones de base de datos sin tiempo caído",
  "Idempotencia en cobros: que un reintento no cobre dos veces",
  "Folios de boleta electrónica sin huecos ni repeticiones",
];

const SIN_ACENTO = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const VACIAS = new Set("de la el los las un una unos unas que con por para del al en y o a se su sus lo como entre sobre sin mas muy solo cada cuando donde and the of to".split(" "));
/** Palabras significativas de una idea (sin acentos, sin plural simple, sin conectores): base para decir si dos ideas son la misma. */
export function palabrasDeIdea(s: string): string[] {
  return SIN_ACENTO(String(s ?? "").toLowerCase()).replace(/[^a-z0-9ñ\s]/g, " ").split(/\s+/).filter(w => w.length >= 3 && !VACIAS.has(w)).map(w => w.replace(/(es|s)$/, ""));
}
/** ¿Es la misma idea (aunque cambie el orden o un par de palabras)? Iguales, una contenida en la otra o ≥ 60 % de palabras significativas en común. */
export function mismaIdea(a: string, b: string): boolean {
  const A = palabrasDeIdea(a), B = palabrasDeIdea(b); if (!A.length || !B.length) return false;
  const SA = new Set(A), SB = new Set(B), comunes = [...SA].filter(x => SB.has(x)).length, menor = Math.min(SA.size, SB.size);
  return comunes / menor >= 0.7 || comunes / new Set([...SA, ...SB]).size >= 0.6;
}
/** La variable editable llega como texto: una idea por línea (también vale `;` o `|`). */
export function listaDeIdeas(v: unknown): string[] {
  const t = Array.isArray(v) ? v.map(String).join("\n") : String(v ?? "");
  return [...new Set(t.split(/\r?\n|;|\|/).map(x => x.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim()).filter(x => x.length >= 6))];
}
/** Ideas ya hechas, sacadas del historial del bot (`historial_video`: filas con `tema`). Acepta el arreglo o su JSON. */
export function ideasUsadas(historial: unknown): string[] {
  let h = historial; if (typeof h === "string") { try { h = JSON.parse(h); } catch { return []; } }
  return Array.isArray(h) ? h.flatMap(f => (typeof f === "string" ? [f] : f && typeof f === "object" && typeof (f as { tema?: unknown }).tema === "string" ? [(f as { tema: string }).tema] : [])).filter(Boolean) : [];
}
const hashTxt = (s: string) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
export interface IdeaElegida { idea: string; /** propuesta = la que trajo el modelo; lista = una de la lista editable; repetida = ya no queda ninguna nueva (se elige la hecha hace más tiempo). */ origen: "propuesta" | "lista" | "repetida"; observaciones: string[] }
/**
 * Elige la idea del día SIN repetir lo ya hecho: la propuesta del modelo si es nueva y razonable; si no, una de la lista (la posición sale de la `semilla`, p. ej. la fecha, para que sea
 * estable en el mismo día); si todas están hechas, la usada hace más tiempo (el historial va de la más antigua a la más reciente) con una observación. Nunca devuelve vacío.
 */
export function elegirIdea(o: { lista: string[]; usadas: string[]; propuesta?: string; semilla: string; semillaPorDefecto?: readonly string[] }): IdeaElegida {
  const obs: string[] = [], usadas = o.usadas.filter(Boolean), nueva = (x: string) => !usadas.some(u => mismaIdea(u, x));
  const prop = String(o.propuesta ?? "").replace(/\s+/g, " ").trim();
  if (prop && prop.length >= 8 && prop.length <= 160) { if (nueva(prop)) return { idea: prop, origen: "propuesta", observaciones: obs }; obs.push(`la idea propuesta («${prop.slice(0, 60)}») ya se hizo: se eligió otra`); }
  else if (prop) obs.push("la idea propuesta no sirve (muy corta o muy larga): se eligió de la lista");
  const base = o.lista.length ? o.lista : [...(o.semillaPorDefecto ?? [])];
  if (!o.lista.length) obs.push("la lista de ideas de la plantilla está vacía: se usó la lista semilla");
  const libres = base.filter(nueva);
  if (libres.length) return { idea: libres[hashTxt(o.semilla) % libres.length], origen: "lista", observaciones: obs };
  obs.push("todas las ideas de la lista ya se hicieron: se repite la más antigua; agrega ideas nuevas a la variable de la plantilla");
  const masAntigua = base.map(x => ({ x, i: usadas.findIndex(u => mismaIdea(u, x)) })).sort((a, b) => a.i - b.i)[0]?.x ?? base[0] ?? "Una idea nueva";
  return { idea: masAntigua, origen: "repetida", observaciones: obs };
}
/** Canales que parten de una idea y un laboratorio propio, no de una noticia: el id de plantilla decide (nunca el nombre del bot). */
export type ModoIdea = "juego" | "construccion";
export const modoDeIdea = (plantillaId?: string): ModoIdea | undefined => (plantillaId === "codigo-arcade-un-minuto" ? "juego" : plantillaId === "software-construccion" ? "construccion" : undefined);
/** Lista semilla del canal (si la variable de la plantilla quedó vacía). */
export const ideasSemilla = (plantillaId?: string): readonly string[] => (modoDeIdea(plantillaId) === "construccion" ? TEMAS_CONSTRUCCION_SEMILLA : IDEAS_ARCADE_SEMILLA);
