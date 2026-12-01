/**
 * «En paralelo» (2026-11-21): una tarjeta `logic` op `paralelo` corre 2 o más RAMAS a la vez y sigue en `luego` cuando terminan todas.
 * Módulo sin VS Code: lo usan el motor (engine.ts), el validador del contrato (contract.ts) y las baterías.
 *
 * Forma: `{ op:"paralelo", ramas:[{label, desde}], luego, max?, alFallar?:"detener"|"seguir" }`.
 *  - Una rama empieza en `desde` y sigue sus saltos (next/then/else, casos, ciclos, «si falla, ir a») hasta llegar a `luego` o al fin del flujo.
 *  - El «siguiente por posición» que cae en el comienzo de OTRA rama (o en `luego`) cierra la rama: así las ramas se escriben una debajo de otra
 *    (`P, A1, A2, B1, B2, L`) sin `next` en la última tarjeta de cada una.
 *  - Una rama no puede saltar a otra rama, volver a la tarjeta «En paralelo», ni salir a tarjetas de antes del paralelo o de después de `luego`.
 *  - Las ramas no pueden leer lo que produce otra rama (corren a la vez: sería una dependencia oculta) ni guardar con el mismo nombre.
 *  - Paralelos dentro de una rama: hasta 2 niveles.
 * La lectura de saltos es la MISMA que hace el motor (`walk` en engine.ts) y el lienzo (`stepEdges` en webview/lienzo.ts).
 */
import type { Step } from "../types";

export interface Rama { label: string; desde: string }
export const CONCURRENCIA_POR_DEFECTO = 4, MAX_CONCURRENCIA = 8, MAX_ANIDADO = 2;
type R = Record<string, unknown>;

const opDe = (s: unknown) => (s && (s as R).kind === "logic" ? String((s as R).op ?? "") : "");
export const esParalelo = (s: unknown): boolean => opDe(s) === "paralelo";
const lista = (v: unknown): unknown => { if (typeof v !== "string") return v; const t = v.trim(); if (!t.startsWith("[")) return v; try { return JSON.parse(t); } catch { return v; } };
/** Las ramas de la tarjeta (acepta la lista o su texto JSON, como la deja el editor). */
export function ramasDe(s: unknown): Rama[] {
  const v = lista((s as R | undefined)?.ramas);
  if (!Array.isArray(v)) return [];
  return v.map((r, i) => ({ label: String((r as R | null)?.label ?? "").trim() || `Rama ${i + 1}`, desde: String((r as R | null)?.desde ?? "").trim() }));
}
export const luegoDe = (s: unknown): string => String((s as R | undefined)?.luego ?? "").trim();
/** Cuántas ramas a la vez: `max` (1 a 8), por defecto 4. */
export function concurrencia(s: unknown): number { const n = Math.floor(Number((s as R | undefined)?.max)); return Number.isFinite(n) && n >= 1 ? Math.min(MAX_CONCURRENCIA, n) : CONCURRENCIA_POR_DEFECTO; }
export const alFallarDe = (s: unknown): "detener" | "seguir" => ((s as R | undefined)?.alFallar === "seguir" ? "seguir" : "detener");

interface Salida { id: string; implicita: boolean }
/** A dónde puede seguir la tarjeta `i` (misma lectura que el motor). Una lista vacía = termina el flujo. */
export function salidas(steps: Step[], i: number): Salida[] {
  const s = steps[i] as unknown as R, op = opDe(s), sig = steps[i + 1]?.id, out: Salida[] = [];
  const porDefecto = () => { if (s.next === null) return; if (typeof s.next === "string" && s.next) out.push({ id: s.next, implicita: false }); else if (sig) out.push({ id: sig, implicita: true }); };
  // destino de un salto: texto = esa tarjeta · null = termina · vacío/ausente = `vacio` (la siguiente o terminar)
  const salto = (v: unknown, vacio: "siguiente" | "fin") => { if (typeof v === "string" && v) out.push({ id: v, implicita: false }); else if (v !== null && vacio === "siguiente") porDefecto(); };
  if (op === "if") { salto(s.then, "siguiente"); salto(s.else, "siguiente"); }
  else if (op === "approve") { salto(s.then, "siguiente"); salto(s.else, "fin"); }
  else if (op === "switch") { for (const c of Array.isArray(s.cases) ? s.cases as R[] : []) salto(c?.to, "siguiente"); salto(s.default, "siguiente"); }
  else if (op === "return") { /* termina */ }
  else if (op === "paralelo") { const l = luegoDe(s); if (l) out.push({ id: l, implicita: false }); for (const r of ramasDe(s)) if (r.desde) out.push({ id: r.desde, implicita: false }); }
  else porDefecto();
  if (s.onError === "goto" && typeof s.onErrorTo === "string" && s.onErrorTo) out.push({ id: s.onErrorTo, implicita: false });
  return out;
}

/** Recorre desde `desde`. `corta(id, implícita)`: true = no entra a esa tarjeta. `tope`: tarjetas a las que se entra pero desde las que no se sigue. */
function recorrer(steps: Step[], desde: string[], corta: (s: Salida) => boolean, tope: Set<string> = new Set()): Set<string> {
  const idx = new Map(steps.map((s, i) => [s.id, i] as const)), vistos = new Set<string>(), cola = [...desde];
  while (cola.length) {
    const id = cola.shift()!; if (vistos.has(id) || !idx.has(id)) continue;
    vistos.add(id); if (tope.has(id)) continue;
    for (const x of salidas(steps, idx.get(id)!)) if (!vistos.has(x.id) && !corta(x)) cola.push(x.id);
  }
  return vistos;
}

export interface AlcanceRama { ids: Set<string>; cortes: Set<string>; problema?: string }
/** Las tarjetas de una rama y, si la hay, la primera forma en que se escapa (a otra rama o de vuelta al paralelo). */
export function alcanceRama(steps: Step[], p: Step, rama: Rama): AlcanceRama {
  const luego = luegoDe(p), cortes = new Set(ramasDe(p).map(r => r.desde).filter(d => d && d !== rama.desde));
  let problema: string | undefined;
  const ids = recorrer(steps, [rama.desde], x => {
    if (x.id === luego) return true;
    if (cortes.has(x.id)) { if (!x.implicita && !problema) problema = `salta a «${x.id}», que es el comienzo de otra rama`; return true; }
    if (x.id === p.id) { if (!problema) problema = `vuelve a la tarjeta «En paralelo» (${p.id})`; return true; }
    return false;
  });
  return { ids, cortes, ...(problema ? { problema } : {}) };
}

/** Id del paralelo MÁS EXTERNO cuya rama contiene la tarjeta `id` (para retomar desde una tarjeta de una rama: se retoma el paralelo entero). */
export function paraleloQueContiene(steps: Step[], id: string): string | undefined {
  let dentro: string | undefined;
  for (const p of steps) if (esParalelo(p) && ramasDe(p).some(r => r.desde && alcanceRama(steps, p, r).ids.has(id))) { dentro = p.id; break; }
  if (!dentro) return undefined;
  return paraleloQueContiene(steps, dentro) ?? dentro;
}

const REF = /\{\{\s*steps\.([\p{L}\p{N}_-]+)/gu;
/** Nombres de `steps` que lee una tarjeta (sin el texto de un código, que nunca se interpola). */
export function lecturas(s: Step): Set<string> {
  const { code: _c, ...resto } = s as unknown as R;
  let j = ""; try { j = JSON.stringify(resto) ?? ""; } catch { /* nada */ }
  return new Set([...j.matchAll(REF)].map(m => m[1]));
}
/** Nombres que deja una tarjeta para las siguientes (id y saveAs; la fila de un «Por cada fila» es local a su ciclo y no cuenta). */
export function nombresDe(s: Step): string[] {
  const sv = (s as unknown as R).saveAs;
  return [s.id, ...(typeof sv === "string" && sv && opDe(s) !== "each" ? [sv] : [])];
}

/** Pares «Por cada fila» ↔ «Fin del ciclo» (por id), respetando el anidado. */
function paresCiclo(steps: Step[]): Map<string, string> {
  const par = new Map<string, string>(), pila: string[] = [];
  for (const s of steps) { const op = opDe(s); if (op === "each") pila.push(s.id); else if (op === "endEach") { const e = pila.pop(); if (e) { par.set(e, s.id); par.set(s.id, e); } } }
  return par;
}

/** Problema de UNA tarjeta «En paralelo» dentro de su flujo, o null. Lo usan el validador del contrato y el motor (antes de correrla). */
export function problemaParalelo(steps: Step[], p: Step): string | null {
  const ids = new Set(steps.map(s => s.id)), ramas = ramasDe(p), luego = luegoDe(p), t = `«En paralelo» (${p.id})`;
  const crudas = lista((p as unknown as R).ramas);
  if (!Array.isArray(crudas)) return `a ${t} le falta la lista de ramas ("ramas": [{"label":"…","desde":"<id>"}])`;
  if (ramas.length < 2) return `${t} necesita al menos 2 ramas (con una sola, pon sus tarjetas en fila)`;
  if (!luego) return `a ${t} le falta dónde se juntan las ramas ("luego": id de la tarjeta que sigue cuando terminan todas)`;
  if (!ids.has(luego)) return `${t}: "luego" apunta a una tarjeta inexistente ("${luego}")`;
  if (luego === p.id) return `${t}: "luego" no puede ser la misma tarjeta «En paralelo»`;
  const m = (p as unknown as R).max;
  if (m != null && m !== "" && !(Number.isInteger(Number(m)) && Number(m) >= 1 && Number(m) <= MAX_CONCURRENCIA)) return `${t}: "max" debe ser un número entero de 1 a ${MAX_CONCURRENCIA}`;
  const af = (p as unknown as R).alFallar;
  if (af != null && af !== "" && af !== "detener" && af !== "seguir") return `${t}: "alFallar" debe ser "detener" o "seguir"`;
  const etiquetas = new Set<string>(), comienzos = new Set<string>();
  for (const r of ramas) {
    if (!r.desde) return `${t}: la rama «${r.label}» no dice en qué tarjeta empieza ("desde")`;
    if (!ids.has(r.desde)) return `${t}: la rama «${r.label}» empieza en una tarjeta inexistente ("${r.desde}")`;
    if (r.desde === p.id || r.desde === luego || r.desde === steps[0]?.id) return `${t}: la rama «${r.label}» no puede empezar en ${r.desde === luego ? '"luego"' : r.desde === p.id ? "el mismo paralelo" : "el disparador"}`;
    if (etiquetas.has(r.label)) return `${t}: hay dos ramas llamadas «${r.label}»`; etiquetas.add(r.label);
    if (comienzos.has(r.desde)) return `${t}: dos ramas empiezan en la misma tarjeta («${r.desde}»)`; comienzos.add(r.desde);
  }
  // lo que está FUERA de las ramas: lo que se alcanza desde el disparador sin pasar por el paralelo, y lo que sigue desde «luego»
  const fuera = new Set([...recorrer(steps, [steps[0].id], () => false, new Set([p.id])), ...recorrer(steps, [luego], () => false, new Set([p.id]))]);
  const alcances = ramas.map(r => ({ r, a: alcanceRama(steps, p, r) })), duena = new Map<string, string>(), par = paresCiclo(steps);
  const titulo = (id: string) => steps.find(s => s.id === id)?.title ?? id;
  for (const { r, a } of alcances) {
    for (const id of a.ids) if (id !== p.id && fuera.has(id)) return `${t}: la rama «${r.label}» sale a «${titulo(id)}» (${id}), que está fuera de la rama (antes del paralelo o después de «${luego}»); haz que termine en «${luego}»`;
    if (a.problema) return `${t}: la rama «${r.label}» ${a.problema}; cada rama debe terminar en «${luego}» ("luego") o en el fin del flujo`;
    for (const id of a.ids) {
      if (id !== p.id && fuera.has(id)) return `${t}: la rama «${r.label}» sale a «${titulo(id)}» (${id}), que está fuera de la rama (antes del paralelo o después de «luego»); haz que termine en «${luego}»`;
      const otra = duena.get(id); if (otra) return `${t}: la tarjeta «${titulo(id)}» (${id}) quedó en dos ramas («${otra}» y «${r.label}»); cada tarjeta va en una sola rama`;
      duena.set(id, r.label);
      const pareja = par.get(id); if (pareja && !a.ids.has(pareja)) return `${t}: el ciclo de «${titulo(id)}» (${id}) cruza el borde de la rama «${r.label}»: su «Por cada fila» y su «Fin del ciclo» van dentro de la misma rama`;
    }
  }
  // nombres: dos ramas no guardan lo mismo y ninguna lee lo que produce otra
  const nombres = alcances.map(({ r, a }) => ({ r, a, n: new Set(steps.filter(s => a.ids.has(s.id)).flatMap(nombresDe)) }));
  for (const [i, x] of nombres.entries()) for (const y of nombres.slice(i + 1)) {
    const comun = [...x.n].find(k => y.n.has(k)); if (comun) return `${t}: las ramas «${x.r.label}» y «${y.r.label}» guardan las dos «${comun}» y corren a la vez (se pisarían): ponle otro nombre en una de ellas`;
  }
  for (const x of nombres) for (const s of steps.filter(z => x.a.ids.has(z.id))) for (const k of lecturas(s)) {
    if (x.n.has(k)) continue;
    const y = nombres.find(z => z !== x && z.n.has(k));
    if (y) return `la tarjeta «${s.title}» (${s.id}, rama «${x.r.label}» de ${t}) lee {{steps.${k}}}, que produce la rama «${y.r.label}»: las ramas corren a la vez, así que esa lectura es una dependencia oculta. Muévela después de «${luego}» ("luego") o deja ambas tarjetas en la misma rama`;
  }
  return null;
}

/** Profundidad de paralelos (1 = un paralelo sin paralelos dentro de sus ramas). */
function profundidad(steps: Step[], p: Step, memo = new Map<string, number>()): number {
  if (memo.has(p.id)) return memo.get(p.id)!;
  memo.set(p.id, 1);
  let max = 0;
  for (const r of ramasDe(p)) for (const id of alcanceRama(steps, p, r).ids) { const q = steps.find(s => s.id === id); if (q && q.id !== p.id && esParalelo(q)) max = Math.max(max, profundidad(steps, q, memo)); }
  memo.set(p.id, 1 + max); return 1 + max;
}

/** Valida todas las tarjetas «En paralelo» de un flujo. Primer problema o null. */
export function validarParalelos(steps: Step[]): string | null {
  for (const p of steps) {
    if (!esParalelo(p)) continue;
    const e = problemaParalelo(steps, p); if (e) return e;
    if (profundidad(steps, p) > MAX_ANIDADO) return `«En paralelo» (${p.id}): hay paralelos dentro de paralelos más de ${MAX_ANIDADO} niveles; saca uno a su propio flujo («Ejecutar otro flujo»)`;
  }
  return null;
}

// ---------------------------------------------------------------- sugerencias (avisan; nunca reescriben el flujo)
/** Tarjetas lentas que vale la pena correr a la vez (red, IA, medios). Las rápidas (set, filtros) no ganan nada en paralelo. */
const LENTAS = new Set(["llm", "ai", "web", "http", "mcp", "image", "voice", "eleven", "higgsfield", "webtoon", "sound", "director", "kb", "pdf", "listen", "db", "browser"]);
const CONTROL = new Set(["if", "switch", "approve", "return", "call", "paralelo", "wait", "each", "endEach"]);
export interface Sugerencia { ids: string[]; titulos: string[] }
/**
 * Cadenas independientes en fila: 2 o más tarjetas lentas seguidas, fuera de ciclos y ramas, sin saltos propios, que no leen el resultado una de otra
 * (por las referencias {{steps.X}}). Solo sugiere: el flujo no cambia.
 */
export function sugerirParalelos(steps: Step[]): Sugerencia[] {
  const enRama = new Set<string>();
  for (const p of steps) if (esParalelo(p)) for (const r of ramasDe(p)) if (r.desde) for (const id of alcanceRama(steps, p, r).ids) enRama.add(id);
  const out: Sugerencia[] = [];
  let grupo: Step[] = [], tocados = new Set<string>(), ciclo = 0;
  const cerrar = () => { if (grupo.length >= 2) out.push({ ids: grupo.map(s => s.id), titulos: grupo.map(s => s.title) }); grupo = []; tocados = new Set(); };
  for (const [i, s] of steps.entries()) {
    if (i === 0) continue;
    const op = opDe(s);
    if (op === "each") { cerrar(); ciclo++; continue; }
    if (op === "endEach") { cerrar(); ciclo = Math.max(0, ciclo - 1); continue; }
    const r = s as unknown as R;
    if (ciclo || enRama.has(s.id) || CONTROL.has(op) || r.next !== undefined || r.onError === "goto" || s.writes === true) { cerrar(); continue; }
    const lee = [...lecturas(s)].some(k => tocados.has(k));
    if (LENTAS.has(s.kind)) { if (lee) cerrar(); grupo.push(s); for (const n of nombresDe(s)) tocados.add(n); }
    else if (lee) cerrar();                                   // una tarjeta rápida que usa lo del grupo: lo que viene después ya depende de él
  }
  cerrar();
  return out;
}
export function textoSugerencia(x: Sugerencia): string {
  const t = x.titulos.map(z => `«${z}»`), lista2 = t.length > 1 ? `${t.slice(0, -1).join(", ")} y ${t[t.length - 1]}` : t[0];
  return `${lista2} (${x.ids.join(", ")}) no leen el resultado una de otra: puedes ponerlas en una tarjeta «En paralelo» (logic op "paralelo") para que corran a la vez.`;
}

// ---------------------------------------------------------------- candados de recursos exclusivos
/**
 * Un candado por recurso (la GPU local, un perfil de navegador): quien llega espera su turno, en orden de llegada.
 * Lo usan las ramas de un paralelo para no pisarse aunque corran a la vez.
 */
export class Candados {
  private colas = new Map<string, Promise<void>>();
  ocupado(clave: string): boolean { return this.colas.has(clave); }
  async con<T>(clave: string, fn: () => Promise<T>): Promise<T> {
    const previo = this.colas.get(clave) ?? Promise.resolve();
    let soltar!: () => void;
    const mio = new Promise<void>(r => { soltar = r; }), cola = previo.then(() => mio);
    this.colas.set(clave, cola);
    try { await previo; return await fn(); }
    finally { soltar(); if (this.colas.get(clave) === cola) this.colas.delete(clave); }
  }
}
const local = (u: unknown) => /localhost|127\.0\.0\.1|\[::1\]/.test(String(u ?? ""));
/**
 * Recurso exclusivo de una tarjeta, o undefined. «gpu»: la imagen local, el video local (y el video que anima imágenes) y la IA de texto que corre en este equipo (Ollama, LM Studio: comparten la VRAM).
 * «navegador:<perfil>»: el navegador automatizado y la publicación web con un perfil (un perfil no se abre dos veces a la vez).
 * `conexion(id)`: la conexión de IA por su id (para saber si es local); `perfil`: el perfil ya resuelto.
 */
export function recursoDe(step: Step, o: { conexion?: (id: string) => { baseUrl?: string; kind?: string; type?: string } | undefined; motor?: string; perfil?: (v: unknown) => string } = {}): string | undefined {
  const s = step as unknown as R, op = String(s.op ?? "");
  if (step.kind === "localimage" || step.kind === "localvideo" || (step.kind === "webtoon" && op === "tira")) return "gpu";
  // el video con «animar» genera clips con el video local dentro del armado: también usa la GPU
  if (step.kind === "video" && String(s.scene ?? "") === "guion" && !["", "[]", "null"].includes(String(typeof s.animar === "string" ? s.animar : s.animar ? "x" : "").trim())) return "gpu";
  if (step.kind === "llm" || step.kind === "ai" || step.kind === "director") {
    const id = String(s.engine ?? "") || o.motor || "", c = id ? o.conexion?.(id) : undefined;
    return c && (c.kind === "imagelocal" || local(c.baseUrl)) ? "gpu" : undefined;
  }
  const perfil = (v: unknown) => (o.perfil ? o.perfil(v) : String(v ?? "")).trim();
  if (step.kind === "browser") return `navegador:${perfil(s.perfil) || "personal"}`;
  if (step.kind === "web" && op === "compose") return `navegador:${perfil(s.perfil) || "habitual"}`;
  return undefined;
}
