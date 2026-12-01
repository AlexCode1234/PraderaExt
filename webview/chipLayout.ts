/**
 * Reparto de las etiquetas de los bots para que no se encimen: función pura (sin DOM) que recibe dónde cae cada una en pantalla
 * y devuelve cuánto subirla (`dy`) y si conviene la versión compacta (sin la línea de la plantilla).
 * Prioridad: la más cercana a la cámara se queda donde está; las demás primero se compactan y, si aún chocan, se suben.
 */
export interface ChipBox {
  id: string;
  /** Centro horizontal y borde inferior de la etiqueta (donde se ancla), en píxeles de pantalla. */
  cx: number; bottom: number;
  /** Tamaño completo y compacto. */
  w: number; h: number; wMini?: number; hMini: number;
  /** Distancia a la cámara (menor = más prioridad). */
  depth: number;
  /** ¿Estaba compacta en el cuadro anterior? (evita el parpadeo entre las dos formas). */
  wasMini?: boolean;
}
export interface ChipPlace { dy: number; mini: boolean }
const GAP = 4, ARROW = 8, HYST = 12;
interface Rect { l: number; r: number; t: number; b: number }
const rectOf = (c: ChipBox, h: number, dy: number): Rect => { const w = h === c.hMini && c.hMini < c.h ? c.wMini ?? c.w : c.w; return { l: c.cx - w / 2, r: c.cx + w / 2, t: c.bottom + dy - h, b: c.bottom + dy + ARROW }; };
const hit = (a: Rect, b: Rect, m = 0) => a.l < b.r + m && b.l < a.r + m && a.t < b.b + m && b.t < a.b + m;

/** Omite etiquetas que no caben dentro de la distancia permitida al bot. */
export function layoutChips(boxes: ChipBox[], maxLift = Infinity): Map<string, ChipPlace> {
  const out = new Map<string, ChipPlace>(), placed: Rect[] = [];
  for (const c of [...boxes].sort((a, b) => a.depth - b.depth || (a.id < b.id ? -1 : 1))) {
    const free = (h: number, dy: number, margin = GAP) => !placed.some(p => hit(rectOf(c, h, dy), p, margin));
    let mini = false, dy = 0;
    if (!free(c.h, 0, c.wasMini ? GAP + HYST : GAP)) {
      mini = c.hMini < c.h;
      const h = mini ? c.hMini : c.h;
      for (let guard = 0; guard < 24; guard++) {
        const me = rectOf(c, h, dy), bad = placed.filter(p => hit(me, p, GAP));
        if (!bad.length) break;
        // si compactar basta no se mueve; si no, se sube hasta quedar sobre el estorbo más alto
        dy = Math.min(dy, Math.min(...bad.map(p => p.t - GAP - ARROW - c.bottom)));
      }
    }
    if (-dy > maxLift) continue;
    placed.push(rectOf(c, mini ? c.hMini : c.h, dy));
    out.set(c.id, { dy, mini });
  }
  return out;
}
