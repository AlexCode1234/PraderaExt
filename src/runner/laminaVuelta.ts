/**
 * 0.37.11: la comprobación de la lámina no frena la corrida. Lo que observa vuelve al paso que arma la lámina con la indicación concreta (hasta 4 vueltas);
 * si persiste, la lámina se dibuja igual y la observación viaja con la pieza (visible en la revisión). Pura: recibe lo que hay que hacer.
 */
import type { Flow, LlmStep } from "../types";

export function buscarRedactorLamina(flujos: readonly Flow[], flujoId: string | undefined, referencia: unknown): LlmStep | undefined {
  const clave = /\{\{\s*steps\.([\w-]+)/.exec(String(referencia ?? ""))?.[1];
  if (!clave) return;
  return flujos.find(f => f.id === flujoId)?.steps.find((s): s is LlmStep =>
    s.kind === "llm" && (s.saveAs === clave || s.id === clave));
}

export const MAX_VUELTAS_LAMINA = 4;
export interface VueltaLamina<R> {
  /** Dibuja la lámina; con `sinComprobar` no observa nada (último recurso). */ intentar(sinComprobar: boolean): Promise<R>;
  /** Vuelve al paso que arma la lámina con la observación y la indicación. */ rehacer(observacion: string, vuelta: number): Promise<void>;
  /** ¿El error es una observación de la comprobación (y no una falla real)? */ esObservacion(e: unknown): boolean;
  maxVueltas?: number; aviso?(linea: string): void;
}
export async function conVueltasDeLamina<R>(o: VueltaLamina<R>): Promise<{ resultado: R; observacion?: string; vueltas: number }> {
  const max = o.maxVueltas ?? MAX_VUELTAS_LAMINA;
  for (let v = 0; ; v++) {
    try { return { resultado: await o.intentar(false), vueltas: v }; }
    catch (e) {
      if (!o.esObservacion(e)) throw e;
      const obs = (e as Error).message;
      if (v >= max) { o.aviso?.(`la comprobación sigue observando tras ${max} vueltas; la lámina sale igual y la observación queda con la pieza: ${obs}`); return { resultado: await o.intentar(true), observacion: obs, vueltas: v }; }
      o.aviso?.(`observación (vuelta ${v + 1} de ${max}): ${obs}`);
      await o.rehacer(obs, v + 1);
    }
  }
}
/** La indicación que se le agrega al paso que arma la lámina. */
export const indicacionLamina = (observacion: string, vuelta: number, max = MAX_VUELTAS_LAMINA) =>
  `\n\nOBSERVACIÓN DE LA COMPROBACIÓN DE LA LÁMINA (vuelta ${vuelta} de ${max}): ${observacion}\nCorrige el campo señalado entre temaVisual, preguntaVisual, origenVisual, relacionVisual, destinoVisual, muestraVisual, resultadoVisual y contextoVisual. Conserva la fuente y el tema de esta lección. Devuelve el JSON editorial completo con la lámina corregida.`;
