/**
 * LECCIONES DEL DIRECTOR (2026-11-20). Módulo puro (sin VS Code ni disco: el motor lee y escribe el JSON).
 *
 * Caso real: Homura, 20-11 22:04. El Director (modelo base del bot) entregó un guion que, ya narrado, duró 57,5 s (el plan pide 30 a 45), con texto cortado
 * y poco contraste; el control de calidad lo frenó DESPUÉS de gastar voz, música y render. Al otro día habría partido de cero y repetido lo mismo.
 *
 * Aquí el Director acumula lo que le salió mal, medido por el motor (nunca por la opinión de la IA): qué regla falló, cuántas veces, el último detalle
 * medido y qué nivel de modelo lo resolvió. Eso vuelve al prompt de la próxima dirección como «lecciones», y decide en qué nivel de la escalera partir:
 * si el modelo base necesitó subir en 2 de las 3 últimas corridas parte un nivel arriba; cada 5 corridas vuelve a probar el base para ver si ya aprendió.
 */

export interface LeccionRegla { veces: number; ultima: string; detalle: string; origen: "borrador" | "render"; resueltaPor?: string; /** true = solo salió como aviso (regla aún sin calibrar, p. ej. el audio): se sugiere, no se cuenta como error. */ aviso?: boolean }
export interface CorridaDirector { fecha: string; inicio: number; final: number; aprobada: boolean; fallas: string[] }
export interface LeccionesDirector { version: 1; reglas: Record<string, LeccionRegla>; corridas: CorridaDirector[] }

export const MAX_CORRIDAS = 40, MAX_LECCIONES_PROMPT = 6, MAX_AVISOS_PROMPT = 3, REPROBAR_BASE_CADA = 5;

export const vacias = (): LeccionesDirector => ({ version: 1, reglas: {}, corridas: [] });
export function normalizar(x: unknown): LeccionesDirector {
  const o = x && typeof x === "object" ? (x as Partial<LeccionesDirector>) : {};
  return { version: 1, reglas: o.reglas && typeof o.reglas === "object" ? o.reglas : {}, corridas: Array.isArray(o.corridas) ? o.corridas.slice(-MAX_CORRIDAS) : [] };
}

/** Reglas de la hoja que de verdad fallan: los avisos (`aviso: true`, p. ej. el audio aún sin calibrar) se informan pero no cuentan ni frenan el video. */
export const fallasDe = <R extends { ok: boolean; aviso?: boolean }>(m: { reglas: R[] }): R[] => m.reglas.filter(r => !r.ok && !r.aviso);
/** Marca de una regla en el resumen de texto. */
export const marcaDe = (r: { ok: boolean; aviso?: boolean }): string => (r.ok ? "ok" : r.aviso ? "AVISO" : "FALLA");

/** Qué hacer ante cada regla medida (fijo, del motor). */
export const GUIA: Record<string, string> = {
  duracion: "la voz narrada se pasó del tiempo: cuenta 2,4 palabras por segundo de voz y quédate DEBAJO del máximo; menos escenas (4 a 5) y una idea por escena, sin ideas secundarias",
  "texto-cortado": "texto cortado por el borde: frases en pantalla de 3 a 7 palabras, sin palabras largas en titulares grandes; nunca pegues texto al borde",
  "zona-segura": "texto fuera de la zona segura: deja margen; nada de texto en el 10 % de cada borde",
  contraste: "texto con poco contraste: texto claro sobre fondo oscuro o al revés, nunca texto sobre imagen sin velo; usa la paleta con contraste alto",
  "subtitulo-solapado": "el subtítulo tapó texto de la escena: no repitas en pantalla lo que dice la voz y deja libre el tercio inferior",
  quieto: "el video se vio quieto: más movimiento de cámara, golpes y piezas animadas en cada escena",
  golpes: "golpes fuera de rango: cambios visuales cada 1,5 a 3 s",
  formatos: "pocos formatos: usa al menos 3 formatos distintos",
  presencia: "faltó presencia visual: agrega imagen, personaje o una pieza animada",
  "personajes-superpuestos": "personajes encimados: otros puestos o planos",
  "personajes-cortados": "personajes cortados por el borde: plano más abierto o centrado",
  peso: "peso del video fuera de rango: menos ruido visual y fondos más simples",
  sync: "los cortes no caen sobre los golpes del audio: cortes sobre golpe o compás (audio.musica.bpm y secciones), duraciones de escena múltiplos del compás; corrige el montaje, no la música",
  "sfx-faltante": "una escena con acción física quedó sin efecto: planifícalo en audio.sonido (capa FOL o SFX, fuente + material + acción + espacio + distancia + intensidad, en inglés) en esa escena",
  duck: "la voz no se oye sobre la música: baja la música bajo la voz (audio.musica.ganancia menor, energía baja en las secciones con voz) y sube nivel_voz_db solo en los efectos que lo necesiten",
  lufs: "volumen fuera de objetivo (-14 LUFS): ajusta ganancias relativas (musica.ganancia, nivel_voz_db de los efectos), no la voz",
};

/** Anota lo que falló (y, si se resolvió subiendo de nivel, quién lo resolvió). */
export function anotarFallas(l: LeccionesDirector, fallas: Array<{ id: string; detalle: string }>, origen: "borrador" | "render", fecha: string, resueltaPor?: string): LeccionesDirector {
  const reglas = { ...l.reglas };
  for (const f of fallas) {
    const p = reglas[f.id];
    reglas[f.id] = { veces: (p?.veces ?? 0) + 1, ultima: fecha, detalle: String(f.detalle).slice(0, 220), origen, ...(resueltaPor ? { resueltaPor } : p?.resueltaPor ? { resueltaPor: p.resueltaPor } : {}) };   // un error real quita la marca de aviso
  }
  return { ...l, reglas };
}
/** Anota avisos (reglas sin calibrar que no frenan el video). Si la regla ya está anotada como error real, no se toca: sigue siendo error. */
export function anotarAvisos(l: LeccionesDirector, avisos: Array<{ id: string; detalle: string }>, origen: "borrador" | "render", fecha: string): LeccionesDirector {
  const reglas = { ...l.reglas };
  for (const f of avisos) {
    const p = reglas[f.id];
    if (p && !p.aviso) continue;
    reglas[f.id] = { veces: (p?.veces ?? 0) + 1, ultima: fecha, detalle: String(f.detalle).slice(0, 220), origen, aviso: true };
  }
  return { ...l, reglas };
}
export function anotarCorrida(l: LeccionesDirector, c: CorridaDirector): LeccionesDirector {
  return { ...l, corridas: [...l.corridas, c].slice(-MAX_CORRIDAS) };
}

/** Sección para el prompt: las reglas que más fallan (recientes primero), con la guía fija y el último dato medido. Vacío si no hay nada aprendido. */
export function seccionLecciones(l: LeccionesDirector): string {
  const orden = (a: [string, LeccionRegla], b: [string, LeccionRegla]) => (b[1].ultima.localeCompare(a[1].ultima)) || b[1].veces - a[1].veces;
  const todas = Object.entries(l.reglas), top = todas.filter(([, r]) => !r.aviso).sort(orden).slice(0, MAX_LECCIONES_PROMPT), avisos = todas.filter(([, r]) => r.aviso).sort(orden).slice(0, MAX_AVISOS_PROMPT);
  if (!top.length && !avisos.length) return "";
  return [
    ...(top.length ? ["LECCIONES APRENDIDAS (errores que el motor ya te midió en videos anteriores; NO los repitas):",
      ...top.map(([id, r]) => `- ${id} (${r.veces} ${r.veces === 1 ? "vez" : "veces"}${r.origen === "render" ? ", en el video final" : ""}): ${GUIA[id] ?? "corrígelo"}. Última medición: ${r.detalle}`)] : []),
    ...(avisos.length ? ["SUGERENCIAS (avisos del video final en reglas aún sin calibrar: no son errores ni frenan nada; si te cuesta poco, tenlos en cuenta):",
      ...avisos.map(([id, r]) => `- ${id} (aviso, ${r.veces} ${r.veces === 1 ? "vez" : "veces"}): ${GUIA[id] ?? "revísalo"}. Última medición: ${r.detalle}`)] : []),
  ].join("\n");
}

/**
 * En qué peldaño partir (0 = modelo base). Sube uno si el base necesitó escalar en 2 de las 3 últimas corridas; cada REPROBAR_BASE_CADA corridas vuelve
 * a probar el base (si ya aprendió con las lecciones, vuelve a ser el barato).
 */
export function nivelInicial(l: LeccionesDirector, peldanos: number): number {
  if (peldanos <= 1) return 0;
  const n = l.corridas.length;
  if (n && n % REPROBAR_BASE_CADA === 0) return 0;
  const ult = l.corridas.slice(-3);
  if (ult.filter(c => c.final > 0).length < 2) return 0;          // el base se las arregló en al menos 2 de las 3 últimas
  return Math.min(peldanos - 1, Math.max(1, ult.at(-1)!.final));  // parte donde se resolvió la última
}

/** Segundos de voz estimados (2,4 palabras por segundo, como pide la regla editorial). */
/** Ritmo único para todas las voces (no hay tabla por voz). Por medir con la voz por defecto; hasta medirlo se conserva 2,4. */
export const PALABRAS_POR_SEG = 2.4;
export function segundosDeVoz(escenas: Array<{ voz?: unknown }>): number {
  const palabras = escenas.reduce((a, e) => a + (typeof e.voz === "string" ? e.voz.trim().split(/\s+/).filter(Boolean).length : 0), 0);
  return Math.round(palabras / PALABRAS_POR_SEG * 10) / 10;
}
