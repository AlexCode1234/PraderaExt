/**
 * Reglas de revisión portadas de cth9191/animate (tools/review.mjs, MIT, @7e5eb56) que la hoja de contacto aún no medía.
 * Las otras de review.mjs ya existen en la hoja: cortes contra el ritmo = «sync», planos muertos > 3 s = «toma-sostenida», texto cortado = «texto-cortado»,
 * volumen = «lufs». Aquí solo:
 *   · voz-densa: palabras por segundo de cada línea de voz (con su duración real); más de 3,5 no se alcanzan a leer ni a entender en un teléfono.
 *   · silencio-antes-del-golpe (aviso): el golpe más fuerte del audio llega después de un silencio de al menos 0,4 s en los 2 s previos («silencio antes
 *     del remate, lo más fuerte en el remate»). Es criterio de oficio, no un error: solo avisa.
 */
import { lineasDeVoz, type Guion } from "./guion";
import type { Medida } from "./oido";

export const VOZ_PPS_MAX = 3.5, SILENCIO_MIN_S = 0.4, SILENCIO_VENTANA_S = 2;
export interface ReglaKit { id: string; ok: boolean; detalle: string; aviso?: boolean }

/** voces = duración real de cada línea (comp.voces, en el orden de lineasDeVoz). */
export function reglasRevisionKit(g: Guion, voces: Array<{ at: number; seg: number }> | undefined, medida?: Medida): ReglaKit[] {
  const out: ReglaKit[] = [], lineas = lineasDeVoz(g);
  if (voces?.length && lineas.length) {
    const densas = voces.map((v, i) => ({ i, pps: v.seg > 0 ? (lineas[i] ?? "").replace(/\*/g, "").trim().split(/\s+/).filter(Boolean).length / v.seg : 0, txt: lineas[i] ?? "" })).filter(x => x.pps > VOZ_PPS_MAX);
    out.push({ id: "voz-densa", ok: !densas.length, detalle: densas.length ? `${densas.length} línea(s) de voz con más de ${VOZ_PPS_MAX} palabras/s: ${densas.slice(0, 3).map(d => `«${d.txt.slice(0, 40)}» ${d.pps.toFixed(1)}`).join(" | ")} (menos palabras o más tiempo para esa línea)` : `todas las líneas de voz a ${VOZ_PPS_MAX} palabras/s o menos` });
  }
  if (medida?.golpes?.length) {
    const f = medida.golpesFuerza ?? [], k = f.length === medida.golpes.length ? f.indexOf(Math.max(...f)) : 0, tg = medida.golpes[k];
    const sil = (medida.silencios ?? []).filter(s => s.a <= tg + 0.05 && s.a >= tg - SILENCIO_VENTANA_S && s.a - Math.max(s.de, tg - SILENCIO_VENTANA_S) >= SILENCIO_MIN_S);
    out.push({ id: "silencio-antes-del-golpe", ok: sil.length > 0, aviso: true, detalle: sil.length ? `el golpe más fuerte (${tg.toFixed(1)} s) llega tras ${(sil[0].a - sil[0].de).toFixed(1)} s de silencio` : `el golpe más fuerte (${tg.toFixed(1)} s) no tiene un silencio de ${SILENCIO_MIN_S} s en los ${SILENCIO_VENTANA_S} s previos: si la historia tiene un giro, deja caer la música justo antes (oficio, no error)` });
  }
  return out;
}
