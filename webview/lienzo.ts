/**
 * Lienzo libre del editor de plantillas: lógica PURA (sin DOM, sin VS Code), para poder probarla sin navegador.
 *  - posiciones visuales de las tarjetas (`pos` en cada tarjeta: solo se ve, NO cambia el orden de ejecución ni `next`)
 *  - conexiones entre tarjetas (incluidas las ramas) y su trazado en curva
 *  - disposición automática por capas, rejilla, zoom y ajuste a la vista
 *  - señales de problema por tarjeta a partir de las ejecuciones recientes (insignias, «falló N de las últimas M»)
 * El editor (webview/editor.ts) solo pinta lo que esto calcula.
 */
import type { Step } from "../src/types";
import { alcanceRama, esParalelo, luegoDe, ramasDe } from "../src/runner/paralelo";
import { resultadoPublicacionRun } from "./resultadoPublicacionRun";

type Rec = Record<string, unknown>;
export interface Pos { x: number; y: number }
export const NODE_W = 224, NODE_H = 142, GRID = 20, ZMIN = 0.25, ZMAX = 2;
/** Alto que se reserva por tarjeta al ordenar (deja sitio a la franja del resultado de una prueba). */
export const LAYOUT_H = NODE_H + 30;
export const MARGIN_X = 56, MARGIN_Y = 40;
/** Cuántas ejecuciones recientes cuentan en «falló N de las últimas M». */
export const VENTANA = 10;

// ================================================================ posiciones
const MAX_COORD = 100_000;
export const validPos = (p: unknown): p is Pos => !!p && typeof p === "object" && !Array.isArray(p)
  && typeof (p as Pos).x === "number" && typeof (p as Pos).y === "number"
  && Number.isFinite((p as Pos).x) && Number.isFinite((p as Pos).y) && Math.abs((p as Pos).x) <= MAX_COORD && Math.abs((p as Pos).y) <= MAX_COORD;
const posOf = (s: Step): unknown => (s as unknown as Rec).pos;
/** ¿Alguna tarjeta tiene posición propia? Entonces el flujo se pinta en modo libre; si ninguna, en línea recta como siempre. */
export const hasFree = (steps: Step[]) => steps.some(s => validPos(posOf(s)));
/** El lienzo se pinta con las posiciones por capas (modo libre) si alguna tarjeta tiene `pos` O si el flujo tiene un «En paralelo»: sus ramas son carriles y no caben en una línea recta. */
export const modoLibre = (steps: Step[]) => hasFree(steps) || steps.some(esParalelo);
/** Primer problema con las posiciones de un flujo (valores que no son números), o null. Es solo visual: nunca bloquea la ejecución. */
export function posProblem(steps: unknown): string | null {
  if (!Array.isArray(steps)) return null;
  for (const s of steps as Rec[]) {
    if (s?.pos === undefined) continue;
    if (!validPos(s.pos)) return `la posición de la tarjeta ${String(s.id ?? "?")} debe ser { x, y } con números (y no pasar de ±${MAX_COORD})`;
  }
  return null;
}
/** Copia de la tarjeta sin su posición (para comparar o firmar lo que SÍ se ejecuta). */
export function sinPos<T extends Step>(s: T): T { if (!("pos" in (s as object))) return s; const c = { ...(s as unknown as Rec) }; delete c.pos; return c as unknown as T; }
/** Redondea a la rejilla; `libre` (tecla Alt) deja el valor entero sin acomodarlo. */
export const snapV = (v: number, libre = false, grid = GRID) => (libre ? Math.round(v) : Math.round(v / grid) * grid);
export const snapPos = (p: Pos, libre = false): Pos => ({ x: snapV(p.x, libre), y: snapV(p.y, libre) });
/** Mantiene la posición dentro del lienzo (nada de coordenadas negativas: el mundo empieza en 0,0). */
export const clampPos = (p: Pos): Pos => ({ x: Math.max(0, Math.min(MAX_COORD, p.x)), y: Math.max(0, Math.min(MAX_COORD, p.y)) });

export function solapan(a: Pos, b: Pos, w = NODE_W, h = LAYOUT_H, gap = 0) {
  return a.x < b.x + w + gap && b.x < a.x + w + gap && a.y < b.y + h + gap && b.y < a.y + h + gap;
}
/** Pares de tarjetas que se pisan (para probar una disposición). */
export function solapes(ps: Pos[], w = NODE_W, h = LAYOUT_H): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) if (solapan(ps[i], ps[j], w, h)) out.push([i, j]);
  return out;
}
/** Un sitio libre para una tarjeta nueva: parte de `want` y baja (o avanza) hasta no pisar a nadie. */
export function freeSpot(taken: Pos[], want: Pos, dir: "v" | "h" = "v", w = NODE_W, h = LAYOUT_H): Pos {
  let p = clampPos(snapPos(want));
  for (let n = 0; n < 400 && taken.some(t => solapan(p, t, w, h, 20)); n++) p = dir === "v" ? { x: p.x, y: p.y + GRID * 2 } : { x: p.x + GRID * 2, y: p.y };
  return p;
}

// ================================================================ conexiones
export type EdgeKind = "seq" | "yes" | "no" | "go" | "err" | "loop";
export interface Edge { from: number; to: number; kind: EdgeKind; label?: string }
const opOf = (s: Step) => (s.kind === "logic" ? String((s as unknown as Rec).op ?? "") : "");
/**
 * TODAS las conexiones de un flujo (la normal a la siguiente tarjeta incluida), con la misma lectura que hace el motor:
 * «Si…» (Sí/No), «Según el valor» (casos y «Si no»), «Esperar aprobación» (Aprobada/Rechazada), «Después de esta tarjeta» (next),
 * «Si falla: ir a…», y el regreso de «Fin del ciclo» a su «Por cada fila». Una tarjeta que termina el flujo no tiene salida.
 */
export function stepEdges(steps: Step[]): Edge[] {
  const n = steps.length, idx = new Map(steps.map((s, i) => [s.id, i] as const)), edges: Edge[] = [];
  const nextOf = (i: number) => (i + 1 < n ? i + 1 : undefined);
  const dest = (i: number, v: unknown): number | undefined => (typeof v === "string" && v ? idx.get(v) : v === null ? undefined : nextOf(i));
  const eachStack: number[] = [];
  const push = (e: Edge) => { if (e.to !== undefined && e.to !== e.from && !edges.some(x => x.from === e.from && x.to === e.to && x.kind === e.kind)) edges.push(e); };
  // «En paralelo» (2026-11-21): la última tarjeta de cada rama se junta en «luego» (no sigue con la rama de abajo)
  const finRama = new Map<number, number>();
  for (const p of steps) if (esParalelo(p)) { const l = idx.get(luegoDe(p)); if (l === undefined) continue;
    for (const r of ramasDe(p)) { const a = alcanceRama(steps, p, r); for (const id of a.ids) { const i = idx.get(id)!, sig = steps[i + 1]?.id; if (steps[i].next === undefined && sig && (sig === luegoDe(p) || a.cortes.has(sig))) finRama.set(i, l); } } }
  steps.forEach((s, i) => {
    const r = s as unknown as Rec, op = opOf(s);
    if (op === "if") {
      const t = dest(i, r.then), e = dest(i, r.else);
      if (t !== undefined && t === e) push({ from: i, to: t, kind: "yes", label: "Sí / No" });
      else { if (t !== undefined) push({ from: i, to: t, kind: "yes", label: "Sí" }); if (e !== undefined) push({ from: i, to: e, kind: "no", label: "No" }); }
    } else if (op === "switch") {
      (Array.isArray(r.cases) ? r.cases as Rec[] : []).forEach((c, k) => { const t = dest(i, c?.to); if (t !== undefined) push({ from: i, to: t, kind: "go", label: String(c?.label || `Caso ${k + 1}`) }); });
      const d = dest(i, r.default); if (d !== undefined) push({ from: i, to: d, kind: "no", label: "Si no" });
    } else if (op === "approve") {
      const t = dest(i, r.then), e = typeof r.else === "string" && r.else ? idx.get(r.else) : undefined;
      if (t !== undefined) push({ from: i, to: t, kind: "yes", label: "Aprobada" });
      if (e !== undefined) push({ from: i, to: e, kind: "no", label: "Rechazada" });
    } else if (op === "paralelo") {
      for (const rm of ramasDe(s)) { const t = idx.get(rm.desde); if (t !== undefined) push({ from: i, to: t, kind: "go", label: rm.label }); }
    } else if (op === "return") { /* termina el flujo */ }
    else if (s.next === null) { /* termina */ }
    else if (typeof s.next === "string") { const t = idx.get(s.next); if (t !== undefined) push({ from: i, to: t, kind: t === i + 1 ? "seq" : "go" }); }
    else if (finRama.has(i)) push({ from: i, to: finRama.get(i)!, kind: "go", label: "se junta" });
    else if (nextOf(i) !== undefined) push({ from: i, to: i + 1, kind: "seq" });
    if (op === "each") eachStack.push(i);
    if (op === "endEach") { const st = eachStack.pop(); if (st !== undefined) push({ from: i, to: st, kind: "loop", label: "siguiente fila" }); }
    if (r.onError === "goto" && typeof r.onErrorTo === "string") { const t = idx.get(r.onErrorTo); if (t !== undefined) push({ from: i, to: t, kind: "err", label: "Si falla" }); }
  });
  return edges;
}

// ================================================================ disposición automática
/**
 * Recalcula las posiciones por capas, siguiendo el orden y las ramas: cada tarjeta va una capa después de la última que llega a ella.
 * `dir` "v": las capas bajan (arriba→abajo) · "h": las capas avanzan (izquierda→derecha). Una tarjeta con varias salidas abre abanico.
 * Resultado sin solapes (mínimo 60 px entre tarjetas), en la rejilla de 20 px y con el origen en (MARGIN_X, MARGIN_Y).
 */
export function autoLayout(steps: Step[], dir: "v" | "h" = "v", w = NODE_W, h = LAYOUT_H): Pos[] {
  const n = steps.length; if (!n) return [];
  const edges = stepEdges(steps).filter(e => e.kind !== "loop" && e.to > e.from);
  const preds: number[][] = steps.map(() => []);
  for (const e of edges) preds[e.to].push(e.from);
  const layer: number[] = [];
  for (let i = 0; i < n; i++) layer[i] = i === 0 ? 0 : preds[i].length ? Math.max(...preds[i].map(p => layer[p])) + 1 : layer[i - 1] + 1;
  const mainStep = dir === "v" ? h + 70 : w + 80, crossSize = dir === "v" ? w : h, crossGap = (dir === "v" ? 60 : 40) + (steps.some(esParalelo) && dir === "h" ? 40 : 0);   // los carriles de un paralelo llevan nombre arriba: en horizontal piden más aire entre uno y otro
  const sep = crossSize + crossGap;
  /** Una pasada: la posición cruzada de cada tarjeta (promedio de las que llegan a ella, sin pisar a las de su capa). `fijas` = valores ya decididos. */
  const pasar = (fijas: Map<number, number>) => {
    const cross: number[] = [], lastOf = new Map<number, number>();
    for (let i = 0; i < n; i++) {
      const want = preds[i].length ? preds[i].reduce((a, p) => a + cross[p], 0) / preds[i].length : 0, last = lastOf.get(layer[i]);
      cross[i] = fijas.has(i) ? fijas.get(i)! : last === undefined ? Math.max(0, want) : Math.max(want, last + sep);
      lastOf.set(layer[i], Math.max(last ?? -Infinity, cross[i]));
    }
    return cross;
  };
  const sinChoque = (cross: number[]) => { const por = new Map<number, number[]>(); cross.forEach((c, i) => por.set(layer[i], [...(por.get(layer[i]) ?? []), c])); return [...por.values()].every(l => l.sort((a, b) => a - b).every((c, k) => !k || c - l[k - 1] >= sep - 1)); };
  let cross = pasar(new Map());
  // «En paralelo»: las ramas se centran bajo su tarjeta y «luego» queda centrada bajo ellas (si centrarlas pisara algo, se dejan como estaban)
  const fijas = new Map<number, number>(), pos = new Map(steps.map((s, i) => [s.id, i] as const));
  steps.forEach((p, pi) => {
    if (!esParalelo(p)) return;
    const grupos = ramasDe(p).filter(r => pos.has(r.desde)).map(r => ({ ini: pos.get(r.desde)!, ids: [...alcanceRama(steps, p, r).ids].map(id => pos.get(id)!) }));
    if (grupos.length < 2) return;
    const ini = grupos.map(g => cross[g.ini]), delta = cross[pi] - (Math.min(...ini) + Math.max(...ini)) / 2;
    if (Math.abs(delta) < 1) return;
    const prueba = new Map(fijas); for (const g of grupos) for (const i of g.ids) prueba.set(i, cross[i] + delta);
    const c2 = pasar(prueba); if (!sinChoque(c2)) return;
    for (const [k, v] of prueba) fijas.set(k, v);
    cross = c2;
  });
  if (fijas.size) { const m = Math.min(...cross); if (m < 0) cross = cross.map(c => c - m); }
  return steps.map((_, i) => snapPos(dir === "v" ? { x: MARGIN_X + cross[i], y: MARGIN_Y + layer[i] * mainStep } : { x: MARGIN_X + layer[i] * mainStep, y: MARGIN_Y + cross[i] }));
}
/** Un carril del lienzo: las tarjetas de UNA rama de un «En paralelo». `ids` van en el orden del flujo; `idx` es la posición de la rama dentro de la tarjeta. */
export interface Carril { paralelo: string; idx: number; label: string; ids: string[]; indices: number[] }
/** Los carriles de todos los paralelos del flujo (los de afuera primero, así los anidados quedan encima). Una rama sin tarjetas alcanzables no tiene carril. */
export function carriles(steps: Step[]): Carril[] {
  const pos = new Map(steps.map((s, i) => [s.id, i] as const)), out: Carril[] = [];
  for (const p of steps) {
    if (!esParalelo(p)) continue;
    ramasDe(p).forEach((r, idx) => {
      if (!r.desde || !pos.has(r.desde)) return;
      const indices = [...alcanceRama(steps, p, r).ids].map(id => pos.get(id)!).sort((a, b) => a - b);
      if (indices.length) out.push({ paralelo: p.id, idx, label: r.label, ids: indices.map(i => steps[i].id), indices });
    });
  }
  return out.sort((a, b) => b.indices.length - a.indices.length);
}
/** Posiciones a pintar en modo libre: la propia de cada tarjeta; la que no tiene va a un sitio libre de la disposición automática. */
export function posicionesLibres(steps: Step[], dir: "v" | "h" = "v"): Pos[] {
  const auto = autoLayout(steps, dir), out: Array<Pos | null> = steps.map(s => { const p = posOf(s); return validPos(p) ? clampPos(p) : null; });
  const taken = out.filter((p): p is Pos => !!p);
  return out.map((p, i) => { if (p) return p; const q = freeSpot(taken, auto[i], dir); taken.push(q); return q; });
}
/** Caja que envuelve a las tarjetas (en coordenadas del lienzo). */
export function cajaDe(ps: Pos[], w = NODE_W, h = NODE_H) {
  if (!ps.length) return { x: 0, y: 0, w: 0, h: 0 };
  const x0 = Math.min(...ps.map(p => p.x)), y0 = Math.min(...ps.map(p => p.y)), x1 = Math.max(...ps.map(p => p.x)) + w, y1 = Math.max(...ps.map(p => p.y)) + h;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// ================================================================ trazado de las flechas
export interface Trazo { d: string; mid: Pos; end: Pos }
/** Curva SVG desde la tarjeta A (en `a`) hasta la B (en `b`): sale y entra por el lado que mira al otro, con un pequeño desvío `off` para que las ramas no se pisen. */
export function edgePath(a: Pos, b: Pos, w = NODE_W, h = NODE_H, off = 0): Trazo {
  const dxn = Math.abs(b.x - a.x) / (w + 60), dyn = Math.abs(b.y - a.y) / (h + 60);
  let p0: Pos, p1: Pos, c0: Pos, c1: Pos;
  if (dxn >= dyn) {
    const right = b.x >= a.x, dx = Math.max(40, Math.abs(b.x - a.x) / 2) * (right ? 1 : -1);
    p0 = { x: a.x + (right ? w : 0), y: a.y + h / 2 + off }; p1 = { x: b.x + (right ? 0 : w), y: b.y + h / 2 };
    c0 = { x: p0.x + dx, y: p0.y }; c1 = { x: p1.x - dx, y: p1.y };
  } else {
    const down = b.y >= a.y, dy = Math.max(40, Math.abs(b.y - a.y) / 2) * (down ? 1 : -1);
    p0 = { x: a.x + w / 2 + off, y: a.y + (down ? h : 0) }; p1 = { x: b.x + w / 2, y: b.y + (down ? 0 : h) };
    c0 = { x: p0.x, y: p0.y + dy }; c1 = { x: p1.x, y: p1.y - dy };
  }
  const r = (v: number) => Math.round(v * 10) / 10;
  return { d: `M${r(p0.x)} ${r(p0.y)} C${r(c0.x)} ${r(c0.y)}, ${r(c1.x)} ${r(c1.y)}, ${r(p1.x)} ${r(p1.y)}`, mid: { x: (p0.x + 3 * c0.x + 3 * c1.x + p1.x) / 8, y: (p0.y + 3 * c0.y + 3 * c1.y + p1.y) / 8 }, end: p1 };
}
/** Desvío del punto de salida según el tipo de rama (Sí a un lado, No al otro). */
export const edgeOffset = (k: EdgeKind) => (k === "yes" ? -34 : k === "no" || k === "err" ? 34 : 0);

// ================================================================ zoom y desplazamiento
export interface Vista { z: number; sx: number; sy: number }
export const clampZ = (z: number) => Math.max(ZMIN, Math.min(ZMAX, Number.isFinite(z) ? z : 1));
export const vistaOk = (v: unknown): v is Vista => !!v && typeof v === "object" && ["z", "sx", "sy"].every(k => typeof (v as Rec)[k] === "number" && Number.isFinite((v as Rec)[k] as number));
/** Cambia el zoom dejando quieto el punto del lienzo que está bajo (cx, cy), medidos desde la esquina de la vista. */
export function zoomEn(v: Vista, nz: number, cx: number, cy: number): Vista {
  const z = clampZ(nz), wx = (v.sx + cx) / v.z, wy = (v.sy + cy) / v.z;
  return { z, sx: Math.max(0, wx * z - cx), sy: Math.max(0, wy * z - cy) };
}
/** «Ajustar a la vista»: el zoom que deja toda la caja dentro (nunca más de 100 %) y el desplazamiento que la centra. */
export function ajustar(caja: { x: number; y: number; w: number; h: number }, vw: number, vh: number, margen = 40): Vista {
  if (!caja.w || !caja.h) return { z: 1, sx: 0, sy: 0 };
  const z = clampZ(Math.min(1, (vw - 2 * margen) / caja.w, (vh - 2 * margen) / caja.h));
  return { z, sx: Math.max(0, (caja.x + caja.w / 2) * z - vw / 2), sy: Math.max(0, (caja.y + caja.h / 2) * z - vh / 2) };
}
export const pasoZoom = (z: number, dir: 1 | -1) => clampZ(Math.round(z * (dir > 0 ? 1.25 : 0.8) * 100) / 100);

// ================================================================ señales de problema (con lo que YA guarda cada ejecución)
export interface RunStepLike { id: string; title?: string; status: string; ms?: number; error?: string; skipped?: boolean }
export interface RunLike { ajusteEditorial?: string; id: string; at: string; ms?: number; ok?: boolean; error?: string; flow?: string; template?: string; botId?: string; steps: RunStepLike[] }
export interface Insignia {
  estado: "ok" | "error" | "nocorrio";
  /** milisegundos que tardó en la ejecución mirada (suma de sus vueltas si estaba en un ciclo) */
  ms: number;
  error?: string;
  /** de las últimas `total` ejecuciones en las que corrió esta tarjeta, en cuántas falló */
  fallas: number; total: number;
}
const tiempo = (r: RunLike) => Date.parse(r.at) || 0;
/**
 * Solo las ejecuciones de este flujo, de la más nueva a la más vieja. El motor anota el NOMBRE del flujo (y solo si la plantilla tiene varios);
 * `claves` son sus nombres posibles (nombre, id) y las ejecuciones que no dicen de cuál son se cuentan en el primero.
 */
export function runsDelFlujo(runs: RunLike[], claves: string[], esPrimero: boolean): RunLike[] {
  return runs.filter(r => (r.flow ? claves.includes(r.flow) : esPrimero)).sort((a, b) => tiempo(b) - tiempo(a));
}
/**
 * Insignia de cada tarjeta. `runs` ya viene del flujo y la plantilla correctos (ver runsDelFlujo). La ejecución que se mira es `runId` o, sin él, la más nueva.
 * Una tarjeta sin registro en esa ejecución es «nocorrio». «falló N de las últimas M» cuenta las últimas `ventana` ejecuciones donde la tarjeta corrió.
 * Sin ninguna ejecución no hay señales (mapa vacío).
 */
export function insigniasDe(stepIds: string[], runs: RunLike[], opts: { runId?: string; ventana?: number } = {}): Map<string, Insignia> {
  const out = new Map<string, Insignia>(); if (!runs.length) return out;
  const sorted = [...runs].sort((a, b) => tiempo(b) - tiempo(a)), ref = sorted.find(r => r.id === opts.runId) ?? sorted[0];
  const win = sorted.slice(0, Math.max(1, opts.ventana ?? VENTANA));
  for (const id of stepIds) {
    const mine = ref.steps.filter(x => x.id === id);
    const err = mine.find(x => x.status === "error");
    let fallas = 0, total = 0;
    for (const r of win) { const rs = r.steps.filter(x => x.id === id); if (!rs.length) continue; total++; if (rs.some(x => x.status === "error")) fallas++; }
    out.set(id, { estado: err ? "error" : mine.length ? "ok" : "nocorrio", ms: mine.reduce((a, x) => a + (x.ms ?? 0), 0), error: err?.error, fallas, total });
  }
  return out;
}
/** Conexiones que llevan hasta una tarjeta que falló (y venían de una que sí corrió): son las que se marcan en rojo. */
export function aristasConFalla(edges: Edge[], ids: string[], ins: Map<string, Insignia>): Set<number> {
  const out = new Set<number>();
  edges.forEach((e, k) => { if (e.kind === "loop") return; const a = ins.get(ids[e.from]), b = ins.get(ids[e.to]); if (b?.estado === "error" && a && a.estado !== "nocorrio") out.add(k); });
  return out;
}
/** «falló 2 de las últimas 5» / «nunca falló» / «sin historial». */
export function fallasTexto(i: Insignia | undefined) {
  if (!i || !i.total) return "";
  return i.fallas ? `falló ${i.fallas} de las últimas ${i.total}` : `${i.total === 1 ? "1 ejecución sin fallas" : `sin fallas en las últimas ${i.total}`}`;
}
export function duracionTexto(ms: number) {
  if (!(ms >= 0)) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
  return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
}
export function haceTexto(iso: string, ahora: number) {
  const t = Date.parse(iso); if (!Number.isFinite(t)) return "—";
  const s = Math.max(0, (ahora - t) / 1000);
  if (s < 45) return "hace un momento";
  if (s < 3600) return `hace ${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86_400) return `hace ${Math.round(s / 3600)} h`;
  return `hace ${Math.round(s / 86_400)} d`;
}
/** Resumen de una ejecución para el encabezado: «última ejecución hace 5 min · tardó 9,0 s · falló en «Guardar»». */
export function resumenRun(run: RunLike, ahora: number, esUltima = true): { texto: string; fallo?: { id: string; titulo: string; error?: string } } {
  const bad = run.steps.find(x => x.status === "error");
  const fallo = bad ? { id: bad.id, titulo: bad.title || bad.id, error: bad.error } : undefined;
  const editorial = resultadoPublicacionRun(run);
  const fin = run.ajusteEditorial ? "montaje pendiente de ajustes" : editorial?.etiqueta.toLowerCase() ?? (fallo ? `falló en «${fallo.titulo}»` : run.ok === false ? `falló${run.error ? `: ${run.error.slice(0, 80)}` : ""}` : "terminó bien");
  return { texto: `${esUltima ? "última ejecución" : "ejecución"} ${haceTexto(run.at, ahora)} · tardó ${duracionTexto(run.ms ?? run.steps.reduce((a, x) => a + (x.ms ?? 0), 0))} · ${fin}`, fallo };
}
