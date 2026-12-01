import type { MetricasVideo } from "../hoja";
import { DIRECTORES, NOMBRE_DIRECTOR, jsonTolerante, type Director } from "./biblia";
import type { ReglaRitmo } from "./animatic";
import { CAMPOS_FALLA, validarFallas, validarConfirmaciones, verificar, notaDeFallas, enrutar, esDirector, type Falla, type Confirmacion } from "./veredicto";

/**
 * CRÍTICO CIEGO (2026-11-21). Recibe SOLO la hoja de contacto del animatic (una imagen con cuadros en orden) y una rúbrica fija: no ve la biblia, ni el
 * tema, ni el plan — juzga lo que se ve, como un espectador. Devuelve puntaje 1-10 por criterio y el director culpable del peor. Si la conexión no
 * puede ver imágenes, lo dice y puntúa con las MÉTRICAS medidas (reglas de ritmo + hoja de contacto). Puerta: bajo el umbral → nota al culpable.
 */
export const CRITERIOS = ["claridad", "actua", "variedad", "legibilidad", "gancho"] as const;
export type Criterio = (typeof CRITERIOS)[number];
export const RUBRICA: Record<Criterio, string> = {
  claridad: "¿Se entiende qué cuenta la historia solo mirando los cuadros en orden?",
  actua: "¿En cada cuadro hay algo (personaje u objeto) que ACTÚA, no una lámina quieta?",
  variedad: "¿Cambian los planos, encuadres, lugares y la luz entre cuadros?",
  legibilidad: "¿Se distinguen las siluetas y se lee el texto (contraste, tamaño, nada cortado)?",
  gancho: "¿Los primeros cuadros atrapan (contraste, pregunta, algo que pasa)?",
};
/** Director que corrige cada criterio (si el crítico no nombra un culpable válido, se usa el del peor criterio). */
export const CULPABLE_DE: Record<Criterio, Director> = { claridad: "historia", actua: "escenas", variedad: "camara", legibilidad: "arte", gancho: "historia" };
export const UMBRAL_CRITICO = 6, MINIMO_CRITERIO = 4;
/** El crítico puede culpar al ANIMATIC mismo (el dibujo borrador, no una decisión de un director): eso no gasta la vuelta de la puerta (2026-11-22). */
export const CULPA_ANIMATIC = "animatic" as const;
export type Culpable = Director | typeof CULPA_ANIMATIC;

export type VisionCritico = { ve: true; nombre: string; /** r7: una o varias imágenes (hojas por escena del juez). */ llamar: (sistema: string, prompt: string, imagen: string | readonly string[]) => Promise<string> } | { ve: false; motivo: string };
export interface Critica {
  fuente: "vision" | "metricas"; puntajes: Record<Criterio, number>; promedio: number; pasa: boolean; culpable: Culpable; nota: string;
  /** Fallas LOCALIZADAS (escena, campo, qué, cómo corregir, responsable): la `nota` se deriva de ellas. Bajo el umbral con visión siempre hay al menos una. */
  fallas: Falla[];
  /** Solo en la vuelta: qué dijo el crítico de cada falla previa. `NotaVuelta.atendida` = «el crítico confirmó que se corrigió». */
  verificacion?: { resueltas: Falla[]; abiertas: Falla[]; surgidas: Falla[] };
  avisos: string[]; llamadas: number; modelo?: string;
}
type ValorCritica = Pick<Critica, "puntajes" | "culpable" | "nota" | "fallas"> & { confirmaciones?: Confirmacion[] };
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const prom = (p: Record<Criterio, number>) => Math.round((CRITERIOS.reduce((a, c) => a + p[c], 0) / CRITERIOS.length) * 10) / 10;
const peor = (p: Record<Criterio, number>): Criterio => [...CRITERIOS].sort((a, b) => p[a] - p[b] || CRITERIOS.indexOf(a) - CRITERIOS.indexOf(b))[0];
export const pasaPuerta = (p: Record<Criterio, number>, umbral = UMBRAL_CRITICO): boolean => prom(p) >= umbral && CRITERIOS.every(c => p[c] >= MINIMO_CRITERIO);

export function promptSistemaCritico(): string {
  return ["Eres un crítico de video ciego: solo ves una HOJA DE CONTACTO (cuadros de un animatic en orden, de izquierda a derecha y de arriba abajo). Es un BORRADOR animado barato (formas simples, siluetas o títeres): no juzgues el acabado, juzga la puesta en escena.",
    "Puntúa de 1 a 10 cada criterio:", ...CRITERIOS.map(c => `- ${c}: ${RUBRICA[c]}`),
    `Si el animatic no pasaría (promedio menor que ${UMBRAL_CRITICO} o algún criterio menor que ${MINIMO_CRITERIO}) NO basta con puntuar: di DÓNDE falló. Lista cada falla con su escena (la hoja va en orden), el campo (${CAMPOS_FALLA.join(", ")}), qué falla, cómo corregirla y a quién le toca: un director (${DIRECTORES.map(d => `«${d}» (${NOMBRE_DIRECTOR[d]})`).join(", ")}) o «animador» si el problema es del DIBUJO borrador (títeres que no actúan, subtítulos a medias, formas toscas) y no de lo que decidió un director.`,
    "Si el animatic pasa, «fallas» va vacía. Si se te entregan fallas PREVIAS, mira de nuevo la hoja y di para cada una si quedó resuelta (no des por buena una corrección que no se ve).",
    `Responde SOLO JSON: {"puntajes":{"claridad":1-10,"actua":1-10,"variedad":1-10,"legibilidad":1-10,"gancho":1-10},"fallas":[{"id":"f1","donde":{"escena":1,"t":2.5,"campo":"${CAMPOS_FALLA.join("|")}"},"que":"qué falla, concreto","como_corregir":"qué cambiarías","responsable":"<director>|animador"}],"previas":[{"id":"f1","resuelta":true,"motivo":"qué se ve ahora"}]}`].join("\n");
}
export const promptUsuarioCritico = (o: { escenas?: number; previas?: readonly Falla[] } = {}): string => [
  "Mira la hoja de contacto adjunta y puntúala con la rúbrica. No sabes de qué trata: juzga solo lo que se ve.",
  ...(o.escenas ? [`El animatic tiene ${o.escenas} escena(s), en orden.`] : []),
  ...(o.previas?.length ? [`FALLAS PREVIAS que se mandaron a corregir (responde en «previas» si quedó resuelta cada una, y repítela en «fallas» si sigue):\n${o.previas.map(f => `- [${f.id}] escena ${f.donde.escena ?? "?"} · ${f.donde.campo}: ${f.que} (se pidió: ${f.como_corregir})`).join("\n")}`] : []),
].join("\n\n");

/**
 * Valida la respuesta del crítico. Bajo el umbral EXIGE fallas localizadas (escena, campo, qué, cómo corregir); la `nota` se deriva de ellas (una nota
 * suelta de 4+ palabras se acepta como complemento). Con `previas`, debe contestar «resuelta sí/no» por cada una. El culpable sale del responsable
 * dominante de las fallas («animador» = el dibujo del animatic); sin fallas, del que nombre el crítico o del peor criterio.
 */
export function validarCritica(raw: unknown, o: { escenas?: number; previas?: readonly Falla[] } = {}): { ok: boolean; errores: string[]; valor?: ValorCritica } {
  let p: unknown;
  try { p = jsonTolerante(raw); } catch { return { ok: false, errores: ["La respuesta no es JSON: {puntajes, fallas}."] }; }
  if (!isObj(p) || !isObj(p.puntajes)) return { ok: false, errores: ["Falta «puntajes» con los cinco criterios."] };
  const er: string[] = [], puntajes = {} as Record<Criterio, number>;
  for (const c of CRITERIOS) { const n = Number((p.puntajes as Record<string, unknown>)[c]); if (!(Number.isFinite(n) && n >= 1 && n <= 10)) er.push(`«puntajes.${c}» debe ser un número de 1 a 10.`); else puntajes[c] = Math.round(n * 10) / 10; }
  if (er.length) return { ok: false, errores: er };
  const pasa = pasaPuerta(puntajes), f = validarFallas(p.fallas ?? [], { escenas: o.escenas, exigirEscena: !pasa });
  if (!f.ok) return { ok: false, errores: f.errores };
  if (!pasa && !f.fallas.length) return { ok: false, errores: ["El animatic no pasa: «fallas» debe traer al menos una falla localizada (escena, campo, qué falla y cómo corregirla)."] };
  let confirmaciones: Confirmacion[] | undefined;
  if (o.previas?.length) { const c = validarConfirmaciones(p.previas, o.previas); if (!c.ok) return { ok: false, errores: c.errores }; confirmaciones = c.valor; }
  const cuenta = new Map<string, number>(); for (const x of f.fallas) cuenta.set(x.responsable, (cuenta.get(x.responsable) ?? 0) + 1);
  const dominante = [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];             // el orden de inserción desempata (Array.sort es estable)
  const c = String(p.culpable ?? "").trim(), declarado: Culpable = c === CULPA_ANIMATIC ? CULPA_ANIMATIC : (DIRECTORES as readonly string[]).includes(c) ? (c as Director) : CULPABLE_DE[peor(puntajes)];
  const culpable: Culpable = dominante ? (dominante === "animador" ? CULPA_ANIMATIC : (dominante as Director)) : declarado;
  const dicha = typeof p.nota === "string" ? p.nota.trim() : "", nota = dicha.split(/\s+/).filter(Boolean).length >= 4 && !f.fallas.length ? dicha : f.fallas.length ? notaDeFallas(f.fallas) : "Sin fallas localizadas en el animatic.";
  return { ok: true, errores: [], valor: { puntajes, culpable, nota, fallas: f.fallas, ...(confirmaciones ? { confirmaciones } : {}) } };
}

/** Puntaje con las métricas medidas (sin visión): reglas de ritmo y lo que midió la hoja de contacto del animatic. Determinista. */
export function criticaPorMetricas(ritmo: ReglaRitmo[], m?: MetricasVideo, umbral = UMBRAL_CRITICO): Omit<Critica, "avisos" | "llamadas" | "verificacion"> {
  const ok = (id: string) => ritmo.find(r => r.id === id)?.ok !== false;
  const texto = m ? m.texto.cortado.length + m.texto.bajoContraste.length + m.texto.fueraZonaSegura.length + m.personajes.superpuestos.length : 0;
  const puntajes: Record<Criterio, number> = {
    claridad: ok("duracion-objetivo") && ok("animatic-dura") ? 7 : 5,
    actua: ok("alguien-actua") && ok("animatic-quieto") ? 8 : 4,
    variedad: (ok("planos-variados") ? 4 : 1) + (ok("ritmo-variado") ? 4 : 2),
    legibilidad: !m ? 6 : texto === 0 ? 8 : texto <= 2 ? 5 : 3,
    gancho: ok("gancho-corto") ? 7 : 4,
  };
  const falla = ritmo.find(r => !r.ok), pc = peor(puntajes);
  // cada regla medida que falla es una falla sin escena (lo medido no sabe de cuadros) cuyo responsable es el director de esa regla
  const fallas: Falla[] = ritmo.filter(r => !r.ok).map(r => { const donde = { campo: r.culpable === "camara" ? "visual" as const : r.culpable === "sonido" ? "audio" as const : "guion" as const }; return { id: `regla-${r.id}`, donde, que: `La regla medida «${r.id}» falla: ${r.detalle}`, como_corregir: `Corrige la regla «${r.id}»: ${r.detalle}`, responsable: enrutar({ donde, responsable: r.culpable }) }; });
  return { fuente: "metricas", puntajes, promedio: prom(puntajes), pasa: pasaPuerta(puntajes, umbral), fallas, culpable: falla?.culpable ?? CULPABLE_DE[pc], nota: falla ? `Regla medida «${falla.id}»: ${falla.detalle}.` : `El criterio más bajo es «${pc}»: ${RUBRICA[pc]}` };
}

/**
 * Corre el crítico: con visión (1 llamada + reintentos) o, si no la hay o falla, con métricas. Nunca lanza. En la VUELTA recibe las fallas previas con sus
 * ids y responde «resuelta» sí/no por cada una (`verificacion`); sin visión no puede confirmarlo y las deja abiertas.
 */
export async function criticar(a: { hoja?: string | null; ritmo: ReglaRitmo[]; metricas?: MetricasVideo; escenas?: number; previas?: readonly Falla[] }, vision: VisionCritico, o: { reintentos?: number; umbral?: number } = {}): Promise<Critica> {
  const umbral = o.umbral ?? UMBRAL_CRITICO, avisos: string[] = [], previas = a.previas ?? [];
  const porMetricas = (motivo: string, llamadas = 0): Critica => { avisos.push(motivo); return { ...criticaPorMetricas(a.ritmo, a.metricas, umbral), avisos, llamadas, ...(previas.length ? { verificacion: { resueltas: [], abiertas: [...previas], surgidas: [] } } : {}) }; };
  if (!vision.ve) return porMetricas(`El crítico ciego no puede ver imágenes por esta conexión (${vision.motivo}): puntué con las métricas medidas.`);
  if (!a.hoja) return porMetricas("No hay hoja de contacto del animatic: el crítico ciego no tiene qué mirar; puntué con las métricas medidas.");
  let llamadas = 0, errores: string[] = [];
  for (let k = 0; k <= (o.reintentos ?? 1); k++) {
    llamadas++;
    let t = "";
    try { t = await vision.llamar(promptSistemaCritico(), promptUsuarioCritico({ escenas: a.escenas, previas }) + (errores.length ? `

Tu respuesta anterior no sirvió: ${errores.join(" ")}` : ""), a.hoja); }
    catch (e) { errores = [`la llamada falló: ${(e as Error).message}`]; if (/presupuesto/i.test((e as Error).message)) break; continue; }
    const v = validarCritica(t, { escenas: a.escenas, previas });
    if (v.ok && v.valor) { const { confirmaciones, ...resto } = v.valor; return { fuente: "vision", ...resto, promedio: prom(v.valor.puntajes), pasa: pasaPuerta(v.valor.puntajes, umbral), avisos, llamadas, modelo: vision.nombre, ...(previas.length ? { verificacion: verificar(previas, v.valor.fallas, confirmaciones) } : {}) }; }
    errores = v.errores;
  }
  return porMetricas(`El crítico ciego (${vision.nombre}) no entregó una crítica válida (${errores.join(" ").slice(0, 200)}): puntué con las métricas medidas.`, llamadas);
}
export const nombreCulpable = (c: Culpable): string => (c === CULPA_ANIMATIC ? "dibujo del animatic" : NOMBRE_DIRECTOR[c]);
export const resumenCritica = (c: Critica): string => `crítico ${c.fuente === "vision" ? `ciego (${c.modelo ?? "visión"})` : "por métricas"}: ${CRITERIOS.map(k => `${k} ${c.puntajes[k]}`).join(" · ")} → promedio ${c.promedio} ${c.pasa ? "PASA" : `NO PASA (culpable: ${nombreCulpable(c.culpable)})`} · ${c.nota}`;
/**
 * PUERTA del animatic. Con fallas LOCALIZADAS (2026-11-27): bajo el umbral, si alguna falla es de un director, vuelve UNA nota a ese director (el del crítico si
 * también tiene fallas; si no, el que acumula más) aunque ninguna regla medida falle; si todas son del dibujo del animatic, no se gasta la vuelta.
 * Sin fallas (crítico por métricas sin reglas, formato viejo) rige el criterio de 2026-11-22: hace falta una regla MEDIDA que falle y no culpar al animatic.
 */
export function decidirPuerta(c: Pick<Critica, "pasa" | "culpable" | "promedio" | "nota"> & { fallas?: readonly Falla[] }, ritmo: ReglaRitmo[]): { vuelta: false; aviso?: string } | { vuelta: true; director: Director; reglas: ReglaRitmo[]; fallas?: Falla[] } {
  if (c.pasa) return { vuelta: false };
  if (c.fallas?.length) {
    const dirs = c.fallas.map(f => f.responsable).filter(esDirector);
    if (!dirs.length) return { vuelta: false, aviso: `El crítico ciego dio ${c.promedio} y todas sus fallas son del dibujo del animatic, no de un director: no gasto la vuelta. Nota: ${c.nota}` };
    const cuenta = new Map<Director, number>(); for (const d of dirs) cuenta.set(d, (cuenta.get(d) ?? 0) + 1);
    const director = c.culpable !== CULPA_ANIMATIC && cuenta.has(c.culpable) ? c.culpable : [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0][0];
    return { vuelta: true, director, reglas: ritmo.filter(r => !r.ok && r.culpable === director), fallas: c.fallas.filter(f => f.responsable === director) };
  }
  if (c.culpable === CULPA_ANIMATIC) return { vuelta: false, aviso: `El crítico ciego culpa al dibujo del animatic (${c.promedio}), no a un director: no gasto la vuelta. Nota: ${c.nota}` };
  const fallan = ritmo.filter(r => !r.ok);
  if (!fallan.length) return { vuelta: false, aviso: `El crítico ciego dio ${c.promedio} (bajo el umbral) pero ninguna regla medida falla: sigo sin vuelta. Nota (aviso): ${c.nota}` };
  const dir = fallan.some(r => r.culpable === c.culpable) ? (c.culpable as Director) : fallan[0].culpable;
  return { vuelta: true, director: dir, reglas: fallan.filter(r => r.culpable === dir) };
}
