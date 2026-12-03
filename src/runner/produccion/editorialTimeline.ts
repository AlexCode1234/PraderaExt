/**
 * EDITORIAL · timeline desde la voz: cada escena empieza donde empieza su primera palabra, cada golpe cae en su palabra
 * (50 ms antes de que se diga, para que ya se vea cuando suena), y los subtítulos salen de las marcas reales de la toma.
 */
import type { TemaCanal, PlanEditorial, PlanEscena } from "./editorialGuion";
import { camaraAuto, datoFijo, elegirCompos, elegirTransiciones, golpesNecesarios, type VisualId } from "./editorialGuion";
import type { PalabraT } from "./editorialVoz";

export const ADELANTO = 0.05, ANTES_ESCENA = 0.2, COLA = 1.4;
/** Transición entre planos: dura TRANS.dur y termina TRANS.pre... antes de que la escena nueva diga su primera palabra (queda quieta cuando suena el primer golpe). El motor y el verificador leen lo mismo desde `datos.trans`. */
export const TRANS = { dur: 0.36, pre: 0.22 };
/** Duración del arranque de cada movimiento de cámara; el movimiento EMPIEZA en el golpe (antes terminaba en él y la imagen se adelantaba ~0,4 s a la palabra). */
const CAMARA_D = 0.7;
export interface EscenaHtml {
  id: string; start: number; end: number; compo: string; antetitulo: string; titular: string[]; enfasis: string; enfasisT: number | null; rotulo?: string;
  visual: { tipo: VisualId; p: Record<string, unknown> }; G: number[]; /** Sub-golpes: palabras secundarias (y relleno por tiempo) donde el plano hace un gesto pequeño; ninguna pausa de imagen pasa de ~1 s. */ M: number[]; camara: Array<{ t: number; fx: number; fy: number; z: number; d?: number }>; transicion?: { tipo: string; dir?: string }; voz: string;
}
export interface DatosHtml { /** Capturas reales del laboratorio (cuadros JPEG en data URL por clip): solo viajan dentro del HTML del video, no en timeline.json. */ capturas?: Record<string, { fps: number; w: number; h: number; segundos: number; cuadros: string[] }>; duration: number; tema: TemaCanal; escenas: EscenaHtml[]; captions: Array<{ start: number; end: number; words: Array<{ w: string; t: number }> }>; fuente: { pie: string; fecha: string }; trans: { dur: number; pre: number }; beats: Array<{ escena: string; palabra: string; t_palabra: number; t: number }> }
/** Sub-golpes de una escena: palabras con peso (cifras, nombres propios, palabras largas) lejos de los golpes grandes; si queda un hueco de imagen > 1 s se llena con la palabra más cercana. */
export function subGolpes(ws: PalabraT[], G: number[], ini: number, fin: number): number[] {
  const M: number[] = [], todos = () => [...G, ...M].sort((a, b) => a - b), peso = (w: PalabraT) => (/\d/.test(w.texto) ? 3 : /^[A-ZÁÉÍÓÚÑ]/.test(w.texto) && !w.texto.endsWith(".") ? 2 : 0) + Math.min(3, Math.max(0, w.texto.replace(/[^\p{L}\p{N}]/gu, "").length - 4) / 2) + (/[,;:]$/.test(w.texto) ? .5 : 0);
  for (let vuelta = 0; vuelta < 40; vuelta++) {
    const pts = [ini + .3, ...todos().filter(t => t > ini + .3 && t < fin - .3), fin - .3]; let mejor: { a: number; b: number } | undefined;
    for (let i = 0; i + 1 < pts.length; i++) if (pts[i + 1] - pts[i] > 1.05 && (!mejor || pts[i + 1] - pts[i] > mejor.b - mejor.a)) mejor = { a: pts[i], b: pts[i + 1] };
    if (!mejor) break;
    const G2 = todos(), cand = (despues: number, antes: number) => ws.map(w => ({ w, t: Math.round((w.t - ADELANTO) * 1000) / 1000 })).filter(x => x.t > mejor!.a + .35 && x.t < mejor!.b - .35 && G2.every(g => (x.t >= g ? x.t - g >= despues : g - x.t >= antes)) && M.every(m => Math.abs(m - x.t) >= .45));
    const objetivo = (mejor.a + mejor.b) / 2, c = [cand(.5, .75), cand(.4, .45), cand(.3, .3)].find(l => l.length), mitad = Math.round(objetivo * 1000) / 1000;
    if (!c) { M.push(mitad); continue; }
    c.sort((x, y) => (peso(y.w) - Math.abs(y.t - objetivo) * 2) - (peso(x.w) - Math.abs(x.t - objetivo) * 2)); M.push(c[0].t);
  }
  return M.sort((a, b) => a - b);
}
const norm = (s: string) => s.toLowerCase().replace(/[.,;:!?¿¡«»"]/g, "");

export function armarTimeline(plan: PlanEditorial, tema: TemaCanal, palabras: PalabraT[], duracionVoz: number, o: { semilla: string; previa?: VisualId[]; pie: string; fecha: string; rotuloLab?: string; rotulosExternos?: ReadonlyMap<string, string> }): { datos: DatosHtml; observaciones: string[] } {
  const obs: string[] = [], fin = Math.max(duracionVoz + 0.3, palabras.at(-1)?.fin ?? 0) , duration = Math.round((fin + COLA) * 1000) / 1000;
  const compos = elegirCompos(plan.escenas, o.semilla), trans = elegirTransiciones(plan.escenas, o.semilla), beats: DatosHtml["beats"] = [];
  const escenas: EscenaHtml[] = plan.escenas.map((e: PlanEscena, i) => {
    const ws = palabras.filter(w => w.escena === i), start = i === 0 ? 0 : Math.round(Math.max(0.05, ws[0].t - ANTES_ESCENA) * 1000) / 1000;
    const next = plan.escenas[i + 1] ? palabras.find(w => w.escena === i + 1)!.t - ANTES_ESCENA : duration, end = Math.round(next * 1000) / 1000;
    const marcadas = ws.filter(w => w.golpe), need = golpesNecesarios(e.visual.tipo, e.visual.p);
    let G = marcadas.map(w => Math.round((w.t - ADELANTO) * 1000) / 1000);
    if (G.length < need) { // faltan palabras de golpe: se reparten en el tiempo de la escena, y queda anotado para el juez
      const a = start + 0.9, b = Math.max(a + 0.5, end - 0.9); const extra = Array.from({ length: need - G.length }, (_, k) => a + (b - a) * ((k + 1) / (need - G.length + 1)));
      G = [...G, ...extra].sort((x, y) => x - y).map(x => Math.round(x * 1000) / 1000); obs.push(`escena ${i + 1} (${e.id}): golpes repartidos por tiempo (la voz marcó ${marcadas.length} de ${need})`);
    }
    const M = subGolpes(ws, G, start, end);
    marcadas.forEach(w => beats.push({ escena: e.id, palabra: w.texto, t_palabra: w.t, t: Math.round((w.t - ADELANTO) * 1000) / 1000 }));
    const enf = norm(e.enfasis ?? ""), pw = enf ? ws.find(w => norm(w.texto) === enf || norm(w.habla) === enf) : undefined, enfasisT = pw ? Math.round((pw.t - ADELANTO) * 1000) / 1000 : (G[0] ?? null);
    const cam = e.camara?.length ? e.camara.map(k => ({ golpe: k.golpe, fx: k.fx, fy: k.fy, z: k.z })) : camaraAuto(e.visual.tipo, Math.max(need, G.length), o.semilla + e.id);
    // cada movimiento arranca en su golpe (t del paso = golpe − 50 ms + duración) y nunca se pisa con el siguiente
    const keys: EscenaHtml["camara"] = [{ t: start, fx: .5, fy: .5, z: 1 }];
    cam.forEach((k, j) => { const g0 = (G[Math.min(k.golpe, G.length - 1)] ?? start + 1) - ADELANTO, sig = cam[j + 1] ? (G[Math.min(cam[j + 1].golpe, G.length - 1)] ?? g0 + 3) - ADELANTO : end, d = Math.max(.25, Math.min(CAMARA_D, (sig - g0) * .85)), prev = keys.at(-1)!; keys.push({ t: Math.max(prev.t + .05, g0 + d), fx: k.fx, fy: k.fy, z: k.z, d }); });
    const last = keys.at(-1)!; keys.push({ t: end, fx: last.fx, fy: last.fy, z: Math.round((last.z + .01) * 1000) / 1000, d: Math.max(.6, end - last.t) });
    const rotulo = e.lab && o.rotuloLab ? o.rotuloLab : e.visual.tipo === "generado" ? "RECREACIÓN VISUAL" : o.rotulosExternos?.get(e.fuenteVisual ?? "");
    return { id: e.id, start, end, compo: compos[i], antetitulo: e.antetitulo, titular: e.titular.filter(Boolean), enfasis: e.enfasis ?? "", enfasisT, ...(rotulo ? { rotulo } : {}), visual: e.visual.tipo === "dato" && datoFijo(e.visual.p) !== undefined ? { ...e.visual, p: { ...e.visual.p, fijo: datoFijo(e.visual.p) } } : e.visual, G, M, camara: keys, transicion: trans[i], voz: ws.map(w => w.texto).join(" ") };
  });
  // subtítulos: trozos cortos de una línea (≤26 letras), palabra activa resaltada; cortan en puntuación y al cambiar de escena
  const chunks: PalabraT[][] = []; let cur: PalabraT[] = [];
  const flush = () => { if (cur.length) { chunks.push(cur); cur = []; } };
  for (const w of palabras) {
    if (cur.length && (cur[0].escena !== w.escena || (cur.map(x => x.texto).join(" ") + " " + w.texto).length > 26)) flush();
    cur.push(w); if (/[.?:;!]$/.test(w.texto)) flush();
  }
  flush();
  const captions = chunks.map((c, i) => { const st = c[0].t, en = chunks[i + 1] ? chunks[i + 1][0].t : fin + 0.15; return { start: Math.round((st - 0.04) * 1000) / 1000, end: Math.round(Math.min(en, c.at(-1)!.fin + 0.45) * 1000) / 1000, words: c.map(w => ({ w: w.texto, t: w.t })) }; });
  return { datos: { duration, tema, escenas, captions, fuente: { pie: o.pie, fecha: o.fecha }, trans: { ...TRANS }, beats }, observaciones: obs };
}
export function srt(captions: DatosHtml["captions"]): string {
  const f = (n: number) => { let ms = Math.round(n * 1000); const h = Math.floor(ms / 3600000); ms -= h * 3600000; const m = Math.floor(ms / 60000); ms -= m * 60000; const s = Math.floor(ms / 1000); ms -= s * 1000; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`; };
  return captions.map((c, i) => `${i + 1}\n${f(c.start)} --> ${f(c.end)}\n${c.words.map(w => w.w).join(" ")}`).join("\n\n") + "\n";
}
