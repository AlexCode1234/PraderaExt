/**
 * Navegación de la pradera: lógica PURA (sin three.js ni DOM), para poder probarla sin navegador.
 *  1. Mapa de obstáculos: las mallas de la escena se parten en piezas (vértices soldados → componentes conexos), se agrupan por
 *     solapamiento en el plano y cada grupo se clasifica con su caja envolvente real (huella circular u orientada, altura, tipo).
 *  2. Rejilla por perfil de bot (radio + cuánto salta): libre / bloqueado / saltable, con distancia al bloqueo y regiones conexas.
 *  3. Planificador A* con saltos como aristas, suavizado por línea de vista y tope de nodos (un destino imposible no cuelga).
 *  4. `Marcha`: el caminante de un bot (giro suave, separación, ceder el paso, salto con impulso, detector de atasco, desatasco).
 * world.ts solo aplica lo que decide esto (posición, giro, altura, estiramiento) y elige QUÉ hacer; nada de lo de aquí corre cada cuadro salvo `Marcha.update`.
 */

// ================================================================ tipos
export type Tipo = "saltable" | "rodeable" | "pisable" | "interactivo";
/** Cómo estorba físicamente: un `interactivo` (el escritorio, un arbolito) también estorba como saltable o rodeable. */
export type Fisico = "saltable" | "rodeable" | "ninguno";
export type Uso = "regar" | "trabajar" | "olfatear";
export interface Circulo { k: "c"; x: number; z: number; r: number }
/** Caja orientada: centro, medias dimensiones y el giro (coseno y seno) de su eje largo. */
export interface Caja { k: "b"; x: number; z: number; hx: number; hz: number; c: number; s: number }
export type Huella = Circulo | Caja;
export interface Obstaculo {
  id: string; nombre: string; tipo: Tipo; fisico: Fisico; huella: Huella;
  /** Altura sobre el suelo (m) de lo que importa para saltarlo (sin contar adornos como las laptops). */
  alto: number;
  usos: Uso[]; mats: string[];
}
export interface Perfil { radio: number; saltoAlto: number; saltoLargo: number; /** Hasta dónde llega por delante (hocico, brazos): a esta distancia se para frente a un escritorio para no meterse en él. */ alcance: number }
/** Radio = cuerpo en el plano; saltoAlto = el obstáculo más alto que franquea (m); saltoLargo = distancia máxima de un salto (m). El robot salta poco; el perro y la gata, bastante. */
export const PERFILES: Record<string, Perfil> = {
  samoyedo: { radio: 0.38, saltoAlto: 0.85, saltoLargo: 2.6, alcance: 0.62 },
  gata: { radio: 0.3, saltoAlto: 0.95, saltoLargo: 2.4, alcance: 0.45 },
  zorro: { radio: 0.35, saltoAlto: 0.83, saltoLargo: 2.4, alcance: 0.54 },
  mapache: { radio: 0.34, saltoAlto: 0.65, saltoLargo: 1.9, alcance: 0.48 },
  robot: { radio: 0.36, saltoAlto: 0.35, saltoLargo: 1.4, alcance: 0.42 },
};
export const perfilDe = (kind: string): Perfil => PERFILES[kind] ?? PERFILES.robot;

export type Rng = () => number;
/** Generador determinista (mulberry32): misma semilla, misma secuencia. */
export function rngSemilla(seed: number): Rng {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ================================================================ geometría de huellas
/** Distancia con signo al borde de la huella: negativa adentro. */
export function sdf(h: Huella, x: number, z: number): number {
  if (h.k === "c") return Math.hypot(x - h.x, z - h.z) - h.r;
  const dx = x - h.x, dz = z - h.z, lx = Math.abs(dx * h.c + dz * h.s) - h.hx, lz = Math.abs(-dx * h.s + dz * h.c) - h.hz;
  return Math.hypot(Math.max(lx, 0), Math.max(lz, 0)) + Math.min(Math.max(lx, lz), 0);
}
export const centroDe = (h: Huella) => ({ x: h.x, z: h.z });
/** Radio que contiene toda la huella. */
export const radioDe = (h: Huella) => (h.k === "c" ? h.r : Math.hypot(h.hx, h.hz));
export const caja = (x: number, z: number, hx: number, hz: number, giro = 0): Caja => ({ k: "b", x, z, hx, hz, c: Math.cos(giro), s: Math.sin(giro) });
export const circulo = (x: number, z: number, r: number): Circulo => ({ k: "c", x, z, r });

/** Rectángulo orientado de menor área que contiene los puntos (x,z intercalados). Barrido de ángulos y afinado. */
export function cajaMinima(pts: ArrayLike<number>): Caja {
  const n = pts.length >> 1;
  const eval_ = (a: number) => {
    const c = Math.cos(a), s = Math.sin(a); let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) { const x = pts[2 * i], z = pts[2 * i + 1], u = x * c + z * s, v = -x * s + z * c; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < z0) z0 = v; if (v > z1) z1 = v; }
    return { area: (x1 - x0) * (z1 - z0), x0, x1, z0, z1, c, s };
  };
  let best = eval_(0), ba = 0;
  for (let d = 1; d < 90; d++) { const e = eval_((d * Math.PI) / 180); if (e.area < best.area - 1e-9) { best = e; ba = (d * Math.PI) / 180; } }
  for (let d = -10; d <= 10; d++) { const a = ba + (d * Math.PI) / 1800, e = eval_(a); if (e.area < best.area - 1e-9) { best = e; ba = a; } }
  const mu = (best.x0 + best.x1) / 2, mv = (best.z0 + best.z1) / 2;
  let hx = (best.x1 - best.x0) / 2, hz = (best.z1 - best.z0) / 2, c = best.c, s = best.s;
  if (hz > hx) { [hx, hz] = [hz, hx]; const nc = -s, ns = c; c = nc; s = ns; }       // eje largo primero
  // el centro vuelve al plano real: (mu, mv) están en el marco girado de `ba`
  const cb = Math.cos(ba), sb = Math.sin(ba);
  return { k: "b", x: mu * cb - mv * sb, z: mu * sb + mv * cb, hx: Math.max(hx, 0.02), hz: Math.max(hz, 0.02), c, s };
}

// ================================================================ piezas de las mallas
/** Una primitiva de malla ya en coordenadas del mundo. */
export interface Prim { mat: string; pos: ArrayLike<number>; index?: ArrayLike<number> }
export interface Parte { mats: string[]; min: [number, number, number]; max: [number, number, number]; xz: number[]; tris: number }

/** Parte las mallas en componentes conexos (vértices soldados a `weld` m): cada árbol, piedra, tabla… sale como una o varias piezas. */
export function partesDe(prims: Prim[], weld = 0.01): Parte[] {
  const ids = new Map<number, number>(), gx: number[] = [], gy: number[] = [], gz: number[] = [], par: number[] = [];
  const find = (a: number) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const vmaps: Int32Array[] = [];
  for (const p of prims) {
    const nv = p.pos.length / 3, vm = new Int32Array(nv);
    for (let i = 0; i < nv; i++) {
      const x = p.pos[3 * i], y = p.pos[3 * i + 1], z = p.pos[3 * i + 2];
      const key = ((Math.round(x / weld) + 16384) * 32768 + (Math.round(y / weld) + 16384)) * 32768 + (Math.round(z / weld) + 16384);
      let id = ids.get(key);
      if (id === undefined) { id = gx.length; ids.set(key, id); gx.push(x); gy.push(y); gz.push(z); par.push(id); }
      vm[i] = id;
    }
    vmaps.push(vm);
    const nt = p.index ? p.index.length / 3 : nv / 3;
    for (let t = 0; t < nt; t++) {
      const a = vm[p.index ? p.index[3 * t] : 3 * t], b = vm[p.index ? p.index[3 * t + 1] : 3 * t + 1], c = vm[p.index ? p.index[3 * t + 2] : 3 * t + 2];
      const ra = find(a), rb = find(b), rc = find(c); if (rb !== ra) par[rb] = ra; if (rc !== find(ra)) par[rc] = find(ra);
    }
  }
  const comps = new Map<number, { mats: Set<string>; tris: number; ids: number[] }>();
  prims.forEach((p, pi) => {
    const vm = vmaps[pi], nt = p.index ? p.index.length / 3 : p.pos.length / 9;
    for (let t = 0; t < nt; t++) {
      const root = find(vm[p.index ? p.index[3 * t] : 3 * t]); let c = comps.get(root);
      if (!c) comps.set(root, (c = { mats: new Set(), tris: 0, ids: [] }));
      c.mats.add(p.mat); c.tris++;
    }
  });
  const used = new Uint8Array(gx.length);
  prims.forEach((p, pi) => {
    const vm = vmaps[pi], n = p.index ? p.index.length : p.pos.length / 3;
    for (let k = 0; k < n; k++) { const id = vm[p.index ? p.index[k] : k]; if (used[id]) continue; used[id] = 1; comps.get(find(id))!.ids.push(id); }
  });
  const out: Parte[] = [];
  for (const c of comps.values()) {
    const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity], xz: number[] = [];
    for (const id of c.ids) {
      const v = [gx[id], gy[id], gz[id]]; for (let a = 0; a < 3; a++) { if (v[a] < min[a]) min[a] = v[a]; if (v[a] > max[a]) max[a] = v[a]; }
      xz.push(v[0], v[2]);
    }
    out.push({ mats: [...c.mats].sort(), min, max, xz, tris: c.tris });
  }
  return out;
}

// ================================================================ clasificación
export interface OpcionesObs {
  /** Altura del terreno en (x,z). */
  sueloY: (x: number, z: number) => number;
  /** Una pieza cuyo borde inferior queda más arriba que esto (copas, techos) no estorba: se camina por debajo. */
  libre?: number;
  /** Más bajo que esto se pisa (escalones, tablones). */
  escalon?: number;
  /** Hasta esta altura un objeto es saltable; más alto, se rodea. */
  saltableMax?: number;
}
const SUELO = /^(grass|path|petal|lilypad|water|dirt|sand|smoke)/i;
const ADORNO = /^(laptop|glow_|petal|smoke)/i;

/** Convierte las piezas en obstáculos con tipo, huella (círculo u orientada) y altura. Todo sale de la geometría; solo los NOMBRES de material dicen qué es cada cosa. */
export function obstaculosDe(partes: Parte[], o: OpcionesObs): Obstaculo[] {
  const libre = o.libre ?? 1.15, escalon = o.escalon ?? 0.27, saltableMax = o.saltableMax ?? 0.95;
  const out: Obstaculo[] = []; let nId = 0;
  const cand: Array<{ p: Parte; base: number; top: number; fam: string; caja?: Caja }> = [];
  const fam = (p: Parte) => p.mats.some(m => /^rock_/i.test(m)) ? "roca" : "otro";
  for (const p of partes) {
    const cx = (p.min[0] + p.max[0]) / 2, cz = (p.min[2] + p.max[2]) / 2, base = o.sueloY(cx, cz);
    const bot = p.min[1] - base, top = p.max[1] - base;
    if (p.mats.every(m => SUELO.test(m))) {
      if (!p.mats.every(m => /^(smoke|water)/i.test(m))) out.push({ id: `pisable-${nId++}`, nombre: p.mats[0].replace(/_.*$/, ""), tipo: "pisable", fisico: "ninguno", huella: circulo(cx, cz, Math.max(0.05, Math.hypot(p.max[0] - p.min[0], p.max[2] - p.min[2]) / 2)), alto: Math.max(0, top), usos: [], mats: p.mats });
      continue;
    }
    if (bot > libre) continue;                                               // copas y techos
    if (top < 0.5 && p.mats.every(m => /^cabin_deck$/i.test(m))) { out.push({ id: `pisable-${nId++}`, nombre: "porche", tipo: "pisable", fisico: "ninguno", huella: circulo(cx, cz, Math.hypot(p.max[0] - p.min[0], p.max[2] - p.min[2]) / 2), alto: Math.max(0, top), usos: [], mats: p.mats }); continue; }
    if (top < escalon) { out.push({ id: `pisable-${nId++}`, nombre: "escalón", tipo: "pisable", fisico: "ninguno", huella: circulo(cx, cz, Math.max(0.05, Math.hypot(p.max[0] - p.min[0], p.max[2] - p.min[2]) / 2)), alto: Math.max(0, top), usos: [], mats: p.mats }); continue; }
    cand.push({ p, base, top, fam: fam(p) });
  }
  // grupos por solapamiento en el plano (las piedras no se pegan entre sí: cada una es su piedra)
  const par = cand.map((_, i) => i), find = (a: number): number => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const eps = 0.06;
  for (const c of cand) c.caja = cajaMinima(c.p.xz);
  for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) {
    const a = cand[i].p, b = cand[j].p;
    if (cand[i].fam === "roca" && cand[j].fam === "roca") continue;
    if (a.min[0] <= b.max[0] + eps && b.min[0] <= a.max[0] + eps && a.min[2] <= b.max[2] + eps && b.min[2] <= a.max[2] + eps && cajasSolapan(cand[i].caja!, cand[j].caja!, eps)) { const ra = find(i), rb = find(j); if (ra !== rb) par[rb] = ra; }
  }
  const groups = new Map<number, number[]>();
  cand.forEach((_, i) => { const r = find(i); (groups.get(r) ?? groups.set(r, []).get(r)!).push(i); });
  for (const idx of groups.values()) {
    const ps = idx.map(i => cand[i]), mats = [...new Set(ps.flatMap(c => c.p.mats))].sort();
    const min = [Infinity, Infinity], max = [-Infinity, -Infinity]; let n = 0; for (const c of ps) n += c.p.xz.length;
    const pts = new Float64Array(n); let k = 0;
    for (const c of ps) for (let i = 0; i < c.p.xz.length; i += 2) { const x = c.p.xz[i], z = c.p.xz[i + 1]; pts[k++] = x; pts[k++] = z; if (x < min[0]) min[0] = x; if (x > max[0]) max[0] = x; if (z < min[1]) min[1] = z; if (z > max[1]) max[1] = z; }
    const w = max[0] - min[0], d = max[1] - min[1], cx = (min[0] + max[0]) / 2, cz = (min[1] + max[1]) / 2;
    const base = o.sueloY(cx, cz);
    let alto = 0; for (const c of ps) if (!c.p.mats.every(m => ADORNO.test(m))) alto = Math.max(alto, c.p.max[1] - base);
    if (alto <= 0) alto = Math.max(...ps.map(c => c.p.max[1] - base));
    const huella = elegirHuella(pts, cx, cz);
    const area = huella.k === "c" ? Math.PI * huella.r ** 2 : 4 * huella.hx * huella.hz;
    const has = (re: RegExp) => mats.some(m => re.test(m));
    const cab = has(/^cabin_stone$/) || (area > 6 && has(/^cabin_/)), mesa = has(/^table_top$/), arbol = has(/^bark/) && has(/^(leaf|cherry)/), arbusto = !has(/^bark/) && has(/^(leaf|cherry)/), roca = has(/^rock_/);
    if (!cab && !mesa && ((Math.max(w, d) < 0.45 && alto < 0.5) || (alto < escalon))) { out.push({ id: `pisable-${nId++}`, nombre: "brizna", tipo: "pisable", fisico: "ninguno", huella, alto, usos: [], mats }); continue; }
    let nombre: string, fisico: Fisico = alto <= saltableMax ? "saltable" : "rodeable"; const usos: Uso[] = [];
    if (cab) { nombre = "cabaña"; fisico = "rodeable"; }
    else if (mesa) { nombre = "escritorio"; usos.push("trabajar"); }
    else if (arbol) { nombre = alto < 1.6 ? "arbolito" : "árbol"; fisico = "rodeable"; usos.push("olfatear"); if (alto < 1.6) usos.push("regar"); }
    else if (has(/^bark/) && alto > 1.2) { nombre = "árbol"; fisico = "rodeable"; usos.push("olfatear"); }
    else if (arbusto) { nombre = "arbusto"; fisico = "rodeable"; usos.push("regar", "olfatear"); }
    else if (roca) { nombre = "piedra"; usos.push("olfatear"); }
    else if (has(/^cabin_wood/) && alto <= saltableMax) nombre = "cerco";
    else nombre = fisico === "saltable" ? "objeto bajo" : "objeto";
    const tipo: Tipo = usos.includes("trabajar") || usos.includes("regar") ? "interactivo" : fisico;
    out.push({ id: `${nombre.replace(/\s/g, "-")}-${nId++}`, nombre, tipo, fisico, huella, alto, usos, mats });
  }
  return out;
}
/** ¿Se tocan (o quedan a menos de `eps`) dos cajas orientadas? Separación por ejes. */
export function cajasSolapan(a: Caja, b: Caja, eps = 0): boolean {
  const ax = [[a.c, a.s], [-a.s, a.c], [b.c, b.s], [-b.s, b.c]];
  const rad = (q: Caja, ux: number, uz: number) => q.hx * Math.abs(q.c * ux + q.s * uz) + q.hz * Math.abs(-q.s * ux + q.c * uz);
  for (const [ux, uz] of ax) { const d = Math.abs((b.x - a.x) * ux + (b.z - a.z) * uz); if (d > rad(a, ux, uz) + rad(b, ux, uz) + eps) return false; }
  return true;
}
/** Círculo si el grupo es redondeado; caja orientada si es largo y delgado (mesa, cerco, cabaña girada). */
function elegirHuella(pts: ArrayLike<number>, cx: number, cz: number): Huella {
  let r = 0; for (let i = 0; i < pts.length; i += 2) r = Math.max(r, Math.hypot(pts[i] - cx, pts[i + 1] - cz));
  const c = circulo(cx, cz, Math.max(r, 0.05)), b = cajaMinima(pts);
  return 4 * b.hx * b.hz < 0.72 * Math.PI * c.r * c.r ? b : c;
}

/** Cercos de respaldo si la escena no trae mallas que clasificar (escenas ajenas): círculos de los `block_*` de siempre. */
export function obstaculosDeBloques(bloques: Array<{ x: number; z: number; r: number }>): Obstaculo[] {
  return bloques.map((b, i) => ({ id: `bloque-${i}`, nombre: "bloque", tipo: "rodeable" as Tipo, fisico: "rodeable" as Fisico, huella: circulo(b.x, b.z, b.r), alto: 2, usos: [], mats: [] }));
}

// ================================================================ rejilla por perfil
export const LIBRE = 0, DURO = 1, SALTABLE = 2;
export interface Grilla {
  v: Uint8Array;            // LIBRE | DURO | SALTABLE
  dt: Float32Array;         // distancia (en celdas) al bloqueo más cercano
  reg: Int32Array;          // región conexa de las celdas libres (−1 si no es libre)
  tam: number[];            // tamaño de cada región
  main: number;             // la región más grande
  perfil: Perfil; salta: boolean;
}
export interface OpcionesMapa { radio?: number; lado?: number; seco?: (x: number, z: number) => boolean; margenAgua?: number }

export class MapaNav {
  readonly obs: Obstaculo[]; readonly solidos: Obstaculo[]; readonly radio: number; readonly lado: number; readonly n: number; readonly o: number;
  private mojado: Uint8Array; private cache = new Map<string, Grilla>();
  constructor(obs: Obstaculo[], opt: OpcionesMapa = {}) {
    this.obs = obs; this.solidos = obs.filter(x => x.fisico !== "ninguno");
    this.radio = opt.radio ?? 8.5; this.lado = opt.lado ?? 0.25;
    this.n = Math.ceil(((this.radio + 1.5) * 2) / this.lado); this.o = -(this.n * this.lado) / 2;
    const m = opt.margenAgua ?? 0.35, seco = opt.seco ?? (() => true);
    this.mojado = new Uint8Array(this.n * this.n);
    for (let j = 0; j < this.n; j++) for (let i = 0; i < this.n; i++) {
      const x = this.o + (i + 0.5) * this.lado, z = this.o + (j + 0.5) * this.lado;
      this.mojado[j * this.n + i] = Math.hypot(x, z) >= this.radio || !(seco(x, z) && seco(x + m, z) && seco(x - m, z) && seco(x, z + m) && seco(x, z - m)) ? 1 : 0;
    }
  }
  cx(x: number) { return Math.floor((x - this.o) / this.lado); }
  cz(z: number) { return Math.floor((z - this.o) / this.lado); }
  idx(x: number, z: number) { const i = this.cx(x), j = this.cz(z); return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i; }
  px(i: number) { return this.o + (i + 0.5) * this.lado; }
  /** Fuera del prado o en el agua (con margen). */
  fuera(x: number, z: number) { const k = this.idx(x, z); return k < 0 || this.mojado[k] === 1; }
  /** Menor distancia con signo del punto a una huella sólida. */
  holgura(x: number, z: number, soloDuros?: (o: Obstaculo) => boolean): number {
    let m = Infinity;
    for (const o of this.solidos) { if (soloDuros && !soloDuros(o)) continue; const h = o.huella, rr = radioDe(h) + 0.01; if (Math.abs(x - h.x) > rr + m && m < Infinity) continue; const d = sdf(h, x, z); if (d < m) m = d; }
    return m;
  }
  /** El punto cae dentro de una huella sólida (o fuera del terreno). */
  dentro(x: number, z: number) { return this.fuera(x, z) || this.solidos.some(o => sdf(o.huella, x, z) < 0); }
  grilla(p: Perfil, salta: boolean): Grilla {
    const key = `${p.radio}|${p.saltoAlto}|${salta ? 1 : 0}`; let g = this.cache.get(key); if (g) return g;
    const n = this.n, v = new Uint8Array(n * n); v.set(this.mojado);
    for (const o of this.solidos) {
      const h = o.huella, rr = radioDe(h) + p.radio + 0.05, i0 = Math.max(0, this.cx(h.x - rr)), i1 = Math.min(n - 1, this.cx(h.x + rr)), j0 = Math.max(0, this.cz(h.z - rr)), j1 = Math.min(n - 1, this.cz(h.z + rr));
      const duro = o.fisico === "rodeable" || !salta || o.alto > p.saltoAlto;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        if (sdf(h, this.px(i), this.o + (j + 0.5) * this.lado) >= p.radio) continue;
        const k = j * n + i; if (duro) v[k] = DURO; else if (v[k] === LIBRE) v[k] = SALTABLE;
      }
    }
    // distancia en celdas al bloqueo (chamfer 3-4, dos pasadas)
    const dt = new Float32Array(n * n), BIG = 1e6; for (let k = 0; k < n * n; k++) dt[k] = v[k] !== LIBRE ? 0 : BIG;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; if (!dt[k]) continue; let d = dt[k]; if (i === 0 || j === 0 || i === n - 1 || j === n - 1) d = 1; if (i > 0) d = Math.min(d, dt[k - 1] + 1); if (j > 0) { d = Math.min(d, dt[k - n] + 1); if (i > 0) d = Math.min(d, dt[k - n - 1] + 1.414); if (i < n - 1) d = Math.min(d, dt[k - n + 1] + 1.414); } dt[k] = d; }
    for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) { const k = j * n + i; if (!dt[k]) continue; let d = dt[k]; if (i < n - 1) d = Math.min(d, dt[k + 1] + 1); if (j < n - 1) { d = Math.min(d, dt[k + n] + 1); if (i < n - 1) d = Math.min(d, dt[k + n + 1] + 1.414); if (i > 0) d = Math.min(d, dt[k + n - 1] + 1.414); } dt[k] = d; }
    // regiones conexas de celdas libres
    const reg = new Int32Array(n * n).fill(-1), tam: number[] = [], stack: number[] = [];
    for (let s = 0; s < n * n; s++) {
      if (v[s] !== LIBRE || reg[s] >= 0) continue;
      const id = tam.length; let c = 0; reg[s] = id; stack.push(s);
      while (stack.length) {
        const k = stack.pop()!, i = k % n, j = (k / n) | 0; c++;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n) continue; const q = b * n + a; if (v[q] === LIBRE && reg[q] < 0) { reg[q] = id; stack.push(q); } }
      }
      tam.push(c);
    }
    let main = 0; tam.forEach((t, i) => { if (t > tam[main]) main = i; });
    g = { v, dt, reg, tam, main, perfil: p, salta }; this.cache.set(key, g); return g;
  }
  /** Libre para este perfil (con el cuerpo entero). */
  libre(g: Grilla, x: number, z: number) { const k = this.idx(x, z); return k >= 0 && g.v[k] === LIBRE; }
  /** Destino válido: libre, en la región grande (alcanzable andando) y sin pegarse a un obstáculo. */
  destinoValido(g: Grilla, x: number, z: number, margenCeldas = 1) { const k = this.idx(x, z); return k >= 0 && g.v[k] === LIBRE && g.reg[k] === g.main && g.dt[k] >= margenCeldas; }
  /** La celda libre más cercana (de la región grande, si se pide). */
  libreCercano(g: Grilla, x: number, z: number, soloMain = true): { x: number; z: number } | null {
    let best = -1, bd = Infinity;
    for (let k = 0; k < g.v.length; k++) {
      if (g.v[k] !== LIBRE || (soloMain && g.reg[k] !== g.main)) continue;
      const cx = this.px(k % this.n), cz = this.o + (((k / this.n) | 0) + 0.5) * this.lado, d = (cx - x) ** 2 + (cz - z) ** 2;
      if (d < bd) { bd = d; best = k; }
    }
    return best < 0 ? null : { x: this.px(best % this.n), z: this.o + (((best / this.n) | 0) + 0.5) * this.lado };
  }
  /** Un destino de paseo al azar: dentro del prado, libre, alcanzable andando desde `desde` y a más de `min` de él. */
  destinoAlAzar(g: Grilla, rng: Rng, desde: { x: number; z: number }, o: { min?: number; max?: number; rMundo?: number; evitar?: Array<{ x: number; z: number; r: number }>; intentos?: number } = {}): { x: number; z: number } | null {
    const min = o.min ?? 1.5, max = o.max ?? 99, rM = Math.min(o.rMundo ?? 6.8, this.radio - 1), kd = this.idx(desde.x, desde.z), reg = kd >= 0 && g.v[kd] === LIBRE ? g.reg[kd] : g.main;
    for (let t = 0; t < (o.intentos ?? 40); t++) {
      const ang = rng() * 6.283, r = 1.2 + rng() * (rM - 1.2), x = Math.cos(ang) * r, z = Math.sin(ang) * r, d = Math.hypot(x - desde.x, z - desde.z);
      if (d < min || d > max) continue;
      const k = this.idx(x, z); if (k < 0 || g.v[k] !== LIBRE || g.reg[k] !== reg || g.dt[k] < 2) continue;
      if (o.evitar?.some(e => Math.hypot(e.x - x, e.z - z) < e.r)) continue;
      return { x, z };
    }
    return null;
  }
  /** El punto libre más lejano entre varias muestras (para cuando un bot se atasca varias veces). */
  puntoLejano(g: Grilla, rng: Rng, desde: { x: number; z: number }): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null, bd = -1;
    for (let t = 0; t < 30; t++) { const p = this.destinoAlAzar(g, rng, desde, { min: 0, intentos: 3 }); if (!p) continue; const d = Math.hypot(p.x - desde.x, p.z - desde.z); if (d > bd) { bd = d; best = p; } }
    return best;
  }
  /** Línea de vista libre para el perfil de la rejilla (muestreo cada 10 cm). */
  linea(g: Grilla, ax: number, az: number, bx: number, bz: number) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 0.1));
    for (let i = 0; i <= n; i++) { const t = i / n, k = this.idx(ax + (bx - ax) * t, az + (bz - az) * t); if (k < 0 || g.v[k] !== LIBRE) return false; }
    return true;
  }
  /** Los obstáculos que sirven para una acción, ordenados por cercanía a un punto. */
  conUso(uso: Uso, cerca?: { x: number; z: number }) {
    const l = this.solidos.filter(o => o.usos.includes(uso));
    return cerca ? l.sort((a, b) => Math.hypot(a.huella.x - cerca.x, a.huella.z - cerca.z) - Math.hypot(b.huella.x - cerca.x, b.huella.z - cerca.z)) : l;
  }
}

// ================================================================ puntos de acercamiento
/** Punto a `margen` m del borde del obstáculo, del lado de `desde`, y hacia dónde mirar (su centro). */
export function acercamiento(o: Obstaculo, desde: { x: number; z: number }, margen: number): { x: number; z: number; mx: number; mz: number } {
  const h = o.huella; let dx = desde.x - h.x, dz = desde.z - h.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
  let lo = 0, hi = radioDe(h) + margen + 1;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (sdf(h, h.x + dx * m, h.z + dz * m) < margen) lo = m; else hi = m; }
  return { x: h.x + dx * hi, z: h.z + dz * hi, mx: h.x, mz: h.z };
}
/** `k` puestos alrededor de un obstáculo (la mesa de trabajo): en fila a lo largo de su lado largo, primero del lado de la pista; si son más, del otro lado y en una segunda fila. */
export function puestosAlrededor(o: Obstaculo, k: number, pista: { x: number; z: number } | null, margen: number, sep = 0.85): Array<{ x: number; z: number; mx: number; mz: number }> {
  const h = o.huella, out: Array<{ x: number; z: number; mx: number; mz: number }> = [];
  if (h.k === "c") {
    const a0 = pista ? Math.atan2(pista.z - h.z, pista.x - h.x) : 0, R = h.r + margen, da = sep / R;
    for (let i = 0; i < k; i++) { const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * da; out.push({ x: h.x + Math.cos(a) * R, z: h.z + Math.sin(a) * R, mx: h.x, mz: h.z }); }
    return out;
  }
  const ux = h.c, uz = h.s, nx = -h.s, nz = h.c, side = pista && (pista.x - h.x) * nx + (pista.z - h.z) * nz < 0 ? -1 : 1;
  for (let i = 0; i < k; i++) {
    const lado = side * ((Math.floor(i / 3) % 2) ? -1 : 1), fila = Math.floor(i / 6), a = ((i % 3) - 1) * sep, d = h.hz + margen + fila * 0.9;
    out.push({ x: h.x + ux * a + nx * lado * d, z: h.z + uz * a + nz * lado * d, mx: h.x + ux * a, mz: h.z + uz * a });
  }
  return out;
}

// ================================================================ ruta (A*)
/** Nodo de la ruta. `salta` = el tramo desde el nodo anterior hasta éste es un salto. */
export interface Nodo { x: number; z: number; salta?: boolean }
export interface OpcionesRuta { tope?: number; costoSalto?: number; saltos?: boolean }
const DIRS: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

class Monton {
  private k: number[] = []; private id: number[] = [];
  get n() { return this.k.length; }
  push(key: number, id: number) { const a = this.k, b = this.id; let i = a.length; a.push(key); b.push(id); while (i > 0) { const p = (i - 1) >> 1; if (a[p] <= key) break; a[i] = a[p]; b[i] = b[p]; i = p; } a[i] = key; b[i] = id; }
  pop() {
    const a = this.k, b = this.id, top = b[0], lk = a.pop()!, li = b.pop()!; const n = a.length;
    if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && a[c + 1] < a[c]) c++; if (a[c] >= lk) break; a[i] = a[c]; b[i] = b[c]; i = c; } a[i] = lk; b[i] = li; }
    return top;
  }
}

/** Ruta de (ax,az) a (bx,bz) sobre la rejilla. Null si no hay camino (o se pasó el tope de nodos). Ambos extremos deben caer en celdas libres. */
export function ruta(m: MapaNav, g: Grilla, ax: number, az: number, bx: number, bz: number, opt: OpcionesRuta = {}): Nodo[] | null {
  const n = m.n, s = m.idx(ax, az), t = m.idx(bx, bz);
  if (s < 0 || t < 0 || g.v[s] !== LIBRE || g.v[t] !== LIBRE) return null;
  const tope = opt.tope ?? 8000, costoSalto = opt.costoSalto ?? 2.0, saltos = (opt.saltos ?? true) && g.salta;
  const K = Math.max(2, Math.round(g.perfil.saltoLargo / m.lado));
  const gs = new Float32Array(n * n).fill(Infinity), from = new Int32Array(n * n).fill(-1), jump = new Uint8Array(n * n), cerrado = new Uint8Array(n * n);
  const h = (k: number) => { const dx = Math.abs((k % n) - (t % n)), dz = Math.abs(((k / n) | 0) - ((t / n) | 0)); return (Math.max(dx, dz) + 0.414 * Math.min(dx, dz)) * m.lado; };
  const pen = (k: number) => Math.max(0, 2 - g.dt[k]) * 0.1;
  const open = new Monton(); gs[s] = 0; open.push(h(s), s);
  let exp = 0, ok = false;
  const espacio = (k: number) => { const i = k % n, j = (k / n) | 0; for (const [di, dj] of DIRS) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n || g.v[b * n + a] === DURO) return false; } return true; };
  while (open.n) {
    const k = open.pop(); if (cerrado[k]) continue; cerrado[k] = 1;
    if (k === t) { ok = true; break; }
    if (++exp > tope) return null;
    const i = k % n, j = (k / n) | 0;
    for (const [di, dj] of DIRS) {
      const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n) continue;
      const q = b * n + a;
      if (g.v[q] === LIBRE) {
        if (di && dj && (g.v[j * n + a] !== LIBRE || g.v[b * n + i] !== LIBRE)) continue;       // sin cortar esquinas
        const c = gs[k] + (di && dj ? 1.414 : 1) * m.lado + pen(q);
        if (c < gs[q]) { gs[q] = c; from[q] = k; jump[q] = 0; open.push(c + h(q), q); }
      } else if (saltos && g.v[q] === SALTABLE) {
        let L = 1, aa = a, bb = b, land = -1;
        while (L <= K) { const kk = bb * n + aa; if (aa < 0 || bb < 0 || aa >= n || bb >= n || g.v[kk] === DURO) break; if (g.v[kk] === LIBRE) { land = kk; break; } L++; aa += di; bb += dj; }
        if (land < 0 || L > K || !espacio(land)) continue;
        const c = gs[k] + L * (di && dj ? 1.414 : 1) * m.lado + costoSalto + pen(land);
        if (c < gs[land]) { gs[land] = c; from[land] = k; jump[land] = 1; open.push(c + h(land), land); }
      }
    }
  }
  if (!ok) return null;
  const cells: number[] = []; for (let k = t; k >= 0; k = from[k]) { cells.push(k); if (k === s) break; }
  cells.reverse();
  const nodes: Nodo[] = cells.map((k, i) => ({ x: i === 0 ? ax : i === cells.length - 1 ? bx : m.px(k % n), z: i === 0 ? az : i === cells.length - 1 ? bz : m.o + (((k / n) | 0) + 0.5) * m.lado, ...(jump[k] && i > 0 ? { salta: true } : {}) }));
  return alisar(m, g, nodes);
}
/** Quita nodos intermedios mientras haya línea de vista libre; los saltos se conservan enteros (despegue y aterrizaje). */
export function alisar(m: MapaNav, g: Grilla, nodes: Nodo[]): Nodo[] {
  if (nodes.length < 3) return nodes;
  const out: Nodo[] = [nodes[0]]; let i = 0;
  while (i < nodes.length - 1) {
    if (nodes[i + 1].salta) { out.push(nodes[i + 1]); i++; continue; }
    let j = i + 1;
    for (let q = i + 2; q < nodes.length; q++) { if (nodes[q].salta) break; if (m.linea(g, nodes[i].x, nodes[i].z, nodes[q].x, nodes[q].z)) j = q; }
    out.push(nodes[j]); i = j;
  }
  return out;
}
export const largoRuta = (r: Nodo[]) => { let L = 0; for (let i = 1; i < r.length; i++) L += Math.hypot(r[i].x - r[i - 1].x, r[i].z - r[i - 1].z); return L; };

// ================================================================ el caminante
export interface Vecino { id: string; x: number; z: number; vx: number; vz: number; r: number }
export type EstadoMarcha = "quieto" | "andando" | "prep" | "salto" | "aterriza" | "gesto" | "rescate" | "posado";
export type EventoMarcha = "llegada" | "atasco" | "desvio" | "rescate" | "rescatado" | "salto" | "aterrizaje";
export interface DatosEvento { n?: number; x?: number; z?: number; lejos?: boolean }

const norm = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
/** Constantes del caminante (también las usan las pruebas). */
export const MARCHA = { ventanaAtasco: 1.5, umbralAtasco: 0.3, gesto: 0.9, prep: 0.22, aterriza: 0.16, giro: 7, vision: 0.9, tolPaso: 0.3, tolFinal: 0.12, tolDespegue: 0.1, cedeMax: 1.0 };

export class Marcha {
  x: number; z: number; yaw = 0;
  estado: EstadoMarcha = "quieto";
  /** Altura sobre el suelo (salto o posado sobre algo) y deformación del cuerpo (estirar/encoger) para world.ts. */
  alto = 0; sy = 1; sxz = 1; cabeceo = 0; ladeo = 0;
  vx = 0; vz = 0;
  ruta: Nodo[] = []; i = 0; destino: { x: number; z: number } | null = null; exacto = false;
  atascos = 0; salta = true; vel: number; cede = 0;
  /** Quieto a propósito (el bot está ocupado con otra cosa): conserva la ruta sin avanzar. */
  pausa = false;
  /** Quién da otro destino cuando se atasca (null = uno al azar). */
  elegirOtro: (() => { x: number; z: number } | null) | null = null;
  onEvento: (e: EventoMarcha, d?: DatosEvento) => void = () => {};
  private vistos: Vecino[] = []; private g!: Grilla; private yawMeta: number | null = null;
  private v0 = { x: 0, z: 0, t: 0 }; private recorrido = 0;
  private tEstado = 0; private sal = { x0: 0, z0: 0, x1: 0, z1: 0, y0: 0, y1: 0, dur: 1, apex: 0.5, luego: "andando" as EstadoMarcha };
  private gestoYaw = 0; private rescateA: { x: number; z: number } | null = null; private t = 0; private planT = -9;
  rng: Rng;

  constructor(public mapa: MapaNav, public perfil: Perfil, x: number, z: number, vel = 1.5, semilla = 1, public id = "") {
    this.x = x; this.z = z; this.vel = vel; this.rng = rngSemilla(semilla); this.v0 = { x, z, t: 0 }; this.refrescar();
  }
  private refrescar() { this.g = this.mapa.grilla(this.perfil, this.salta); }
  setMapa(m: MapaNav) {
    this.mapa = m; this.refrescar();
    if (this.destino && this.estado === "andando") { const d = this.destino; if (!this.irA(d.x, d.z, this.exacto)) { this.detener(); this.onEvento("desvio", {}); } }
  }
  setSalta(on: boolean) { if (this.salta === on) return; this.salta = on; this.refrescar(); }
  get grilla() { return this.g; }
  get activo() { return this.estado !== "quieto" && this.estado !== "posado"; }
  get enAire() { return this.estado === "salto" || this.estado === "prep" || this.estado === "aterriza"; }

  /** Pone al bot en otro lugar (soltarlo con el ratón, cambiar de pradera): se detiene y el desatasco decide si hay que sacarlo. */
  teleport(x: number, z: number) { this.x = x; this.z = z; this.estado = "quieto"; this.detener(); this.alto = 0; this.v0 = { x, z, t: this.t }; this.recorrido = 0; }
  detener() { this.ruta = []; this.i = 0; this.destino = null; if (this.estado !== "posado") this.estado = "quieto"; this.vx = this.vz = 0; this.cede = 0; this.sy = this.sxz = 1; }
  mirarA(x: number, z: number) { this.yawMeta = Math.atan2(x - this.x, z - this.z); }

  /** Planifica hacia (x,z). `exacto` = es un puesto de tarea: si cae en celda bloqueada se corre a la libre más cercana. Falso si no hay camino. */
  irA(x: number, z: number, exacto = false): boolean {
    this.planT = this.t;
    let tx = x, tz = z; const k = this.mapa.idx(tx, tz);
    if (k < 0 || this.g.v[k] !== LIBRE || this.g.reg[k] !== this.g.main) { if (!exacto) { const s = this.mapa.libreCercano(this.g, tx, tz); if (!s) return false; if (Math.hypot(s.x - tx, s.z - tz) > 1.2) return false; tx = s.x; tz = s.z; } else { const s = this.mapa.libreCercano(this.g, tx, tz); if (!s) return false; tx = s.x; tz = s.z; } }
    let sx = this.x, sz = this.z; const ks = this.mapa.idx(sx, sz);
    if (ks < 0 || this.g.v[ks] !== LIBRE) { const s = this.mapa.libreCercano(this.g, sx, sz, false); if (!s) return false; sx = s.x; sz = s.z; }
    const r = this.planear(sx, sz, tx, tz);
    if (!r) return false;
    if (sx !== this.x || sz !== this.z) r.unshift({ x: this.x, z: this.z });
    this.ruta = r; this.i = 1; this.destino = { x: tx, z: tz }; this.exacto = exacto;
    if (this.estado !== "gesto" && this.estado !== "rescate" && !this.enAire) this.estado = "andando";
    this.v0 = { x: this.x, z: this.z, t: this.t }; this.yawMeta = null;
    return true;
  }
  /** Ruta de (sx,sz) a (tx,tz) para este bot. Los bots quietos (en su puesto) cuentan como obstáculo: no se les cruza por el medio ni se queda atascado detrás de ellos. */
  private planear(sx: number, sz: number, tx: number, tz: number): Nodo[] | null {
    const fijos = this.vistos.filter(o => o.id !== this.id && Math.hypot(o.vx, o.vz) < 0.1 && Math.hypot(o.x - tx, o.z - tz) > o.r + this.perfil.radio + 0.15 && Math.hypot(o.x - sx, o.z - sz) > o.r + this.perfil.radio + 0.1);
    let r: Nodo[] | null = null;
    if (fijos.length) {
      const m = this.mapa, v = this.g.v.slice();
      for (const o of fijos) { const rr = o.r + this.perfil.radio + 0.05, i0 = Math.max(0, m.cx(o.x - rr)), i1 = Math.min(m.n - 1, m.cx(o.x + rr)), j0 = Math.max(0, m.cz(o.z - rr)), j1 = Math.min(m.n - 1, m.cz(o.z + rr)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot(m.px(i) - o.x, m.o + (j + 0.5) * m.lado - o.z) < rr) v[j * m.n + i] = DURO; }
      r = ruta(m, { ...this.g, v }, sx, sz, tx, tz, {});
    }
    r ??= ruta(this.mapa, this.g, sx, sz, tx, tz, {});
    return r ?? ruta(this.mapa, this.g, sx, sz, tx, tz, {});
  }
  /** Largo del camino hasta (x,z) (Infinity si no hay): sirve para elegir el puesto más fácil de alcanzar sin comprometerse con él. */
  largoA(x: number, z: number): number {
    const k = this.mapa.idx(this.x, this.z), sx = k >= 0 && this.g.v[k] === LIBRE ? this.x : (this.mapa.libreCercano(this.g, this.x, this.z, false)?.x ?? this.x), sz = k >= 0 && this.g.v[k] === LIBRE ? this.z : (this.mapa.libreCercano(this.g, this.x, this.z, false)?.z ?? this.z);
    const r = this.planear(sx, sz, x, z); return r ? largoRuta(r) : Infinity;
  }
  /** Agrega puntos al final de la ruta actual (el arco con que el perro rodea un árbol). */
  extender(puntos: Array<{ x: number; z: number }>) { for (const p of puntos) this.ruta.push({ x: p.x, z: p.z }); if (puntos.length) this.destino = puntos[puntos.length - 1]; }
  /** Sigue una ruta ya armada (rodear un árbol en arco). Cada punto debe ser libre. */
  seguir(puntos: Array<{ x: number; z: number }>, exacto = true) {
    this.ruta = [{ x: this.x, z: this.z }, ...puntos]; this.i = 1; this.destino = puntos[puntos.length - 1]; this.exacto = exacto; this.estado = "andando"; this.v0 = { x: this.x, z: this.z, t: this.t }; this.yawMeta = null;
  }
  /** Salta hacia (x,z) con altura final `y1` (subirse a una piedra) desde donde está. */
  saltarA(x: number, z: number, y1: number, luego: EstadoMarcha = "quieto", conservar = false) {
    const d = Math.hypot(x - this.x, z - this.z);
    this.sal = { x0: this.x, z0: this.z, x1: x, z1: z, y0: this.alto, y1, dur: Math.min(0.95, Math.max(0.45, 0.34 + d * 0.16)), apex: Math.max(0.35, Math.abs(y1 - this.alto) * 0.6 + 0.35 + d * 0.06), luego };
    this.yaw = this.yawMeta = Math.atan2(x - this.x, z - this.z); this.estado = "prep"; this.tEstado = 0; if (!conservar) { this.ruta = []; this.destino = null; }
  }
  /** Quedarse posado (sobre una piedra) hasta que se pida bajar. */
  posar(alto: number) { this.alto = alto; this.estado = "posado"; this.ruta = []; this.destino = null; }

  update(dt: number, otros: Vecino[] = []) {
    this.vistos = otros; this.t += dt; this.tEstado += dt;
    this.sy += (1 - this.sy) * Math.min(1, dt * 14); this.sxz += (1 - this.sxz) * Math.min(1, dt * 14);
    this.cabeceo *= Math.max(0, 1 - dt * 10); this.ladeo *= Math.max(0, 1 - dt * 8);
    const e = this.estado;
    if (e === "posado") { this.mirarYaw(dt); return; }
    if (e === "prep") { this.sy = 0.84; this.sxz = 1.1; this.mirarYaw(dt, 14); if (this.tEstado >= MARCHA.prep) { this.estado = "salto"; this.tEstado = 0; this.onEvento("salto", { x: this.sal.x1, z: this.sal.z1 }); } return; }
    if (e === "salto") {
      const s = this.sal, u = Math.min(1, this.tEstado / s.dur); this.x = s.x0 + (s.x1 - s.x0) * u; this.z = s.z0 + (s.z1 - s.z0) * u;
      this.alto = s.y0 + (s.y1 - s.y0) * u + 4 * s.apex * u * (1 - u);
      const vy = (s.y1 - s.y0) + 4 * s.apex * (1 - 2 * u); this.cabeceo = Math.max(-0.5, Math.min(0.5, vy * 0.35));
      this.sy = 1 + 0.1 * Math.sin(Math.PI * u) * (vy > 0 ? 1 : -0.5); this.sxz = 1 / Math.sqrt(this.sy);
      if (u >= 1) { this.alto = s.y1; this.estado = "aterriza"; this.tEstado = 0; this.sy = 0.86; this.sxz = 1.08; this.onEvento("aterrizaje", { x: this.x, z: this.z }); }
      return;
    }
    if (e === "aterriza") { if (this.tEstado >= MARCHA.aterriza) { this.estado = this.sal.luego === "posado" ? "posado" : this.ruta.length > this.i ? "andando" : this.sal.luego; this.v0 = { x: this.x, z: this.z, t: this.t }; } return; }
    if (e === "rescate") { this.moverRescate(dt); return; }
    // fuera de lugar (dentro de una huella o en el agua): sale caminando al punto libre más cercano
    if (this.mapa.dentro(this.x, this.z)) { const s = this.mapa.libreCercano(this.g, this.x, this.z); if (s) { this.rescateA = s; this.estado = "rescate"; this.ruta = []; this.destino = null; this.onEvento("rescate", { x: s.x, z: s.z }); this.moverRescate(dt); return; } }
    if (e === "gesto") { this.gesto(dt, otros); return; }
    if (e === "quieto") { this.mirarYaw(dt); return; }
    if (this.pausa) { this.v0 = { x: this.x, z: this.z, t: this.t }; this.vx = this.vz = 0; return; }
    this.andar(dt, otros);
  }

  private mirarYaw(dt: number, k = MARCHA.giro) { if (this.yawMeta === null) return; const d = norm(this.yawMeta - this.yaw); this.yaw = norm(this.yaw + Math.sign(d) * Math.min(Math.abs(d), k * dt)); }

  private moverRescate(dt: number) {
    const a = this.rescateA; if (!a) { this.estado = "quieto"; return; }
    const dx = a.x - this.x, dz = a.z - this.z, d = Math.hypot(dx, dz), sp = Math.max(2.4, d / 0.9);
    if (d < 0.06) { this.x = a.x; this.z = a.z; this.rescateA = null; this.estado = "quieto"; this.vx = this.vz = 0; this.v0 = { x: this.x, z: this.z, t: this.t }; this.onEvento("rescatado", { x: this.x, z: this.z }); return; }
    const st = Math.min(d, sp * dt); this.x += (dx / d) * st; this.z += (dz / d) * st; this.vx = (dx / d) * sp; this.vz = (dz / d) * sp;
    const w = Math.atan2(dx, dz); this.yaw = norm(this.yaw + norm(w - this.yaw) * Math.min(1, dt * 12));
  }

  /** Tras atascarse: mira a los lados y retrocede un paso; luego replanifica hacia OTRO destino (o uno lejano al tercer atasco seguido). */
  private gesto(dt: number, otros: Vecino[]) {
    const u = Math.min(1, this.tEstado / MARCHA.gesto);
    this.yaw = norm(this.gestoYaw + Math.sin(u * Math.PI * 2) * 0.9);
    const bx = -Math.sin(this.gestoYaw) * 0.5 * dt, bz = -Math.cos(this.gestoYaw) * 0.5 * dt;                  // retrocede un pasito
    if (u < 0.6 && this.puedeIr(this.x + bx, this.z + bz, otros)) { this.x += bx; this.z += bz; }
    if (u >= 1) {
      this.yaw = this.gestoYaw; const lejos = this.atascos >= 3; let d: { x: number; z: number } | null = null;
      if (lejos) { d = this.mapa.puntoLejano(this.g, this.rng, this); this.atascos = 0; }
      else d = (this.elegirOtro && this.elegirOtro()) ?? this.mapa.destinoAlAzar(this.g, this.rng, this, { min: 1.5, evitar: this.destino ? [{ x: this.destino.x, z: this.destino.z, r: 2 }] : [] });
      this.estado = "quieto";
      if (d && this.irA(d.x, d.z, false)) { this.onEvento("desvio", { x: d.x, z: d.z, lejos }); }
      else { this.v0 = { x: this.x, z: this.z, t: this.t }; this.destino = null; this.ruta = []; this.onEvento("desvio", { lejos }); }
    }
  }

  /** ¿Puede estar el cuerpo ahí? Nunca peor de lo que está (así un bot apretado puede salir). */
  private puedeIr(nx: number, nz: number, otros: Vecino[]): boolean {
    if (this.mapa.fuera(nx, nz)) return this.mapa.fuera(this.x, this.z);
    const lim = this.perfil.radio - 0.2, nuevo = this.mapa.holgura(nx, nz), viejo = this.mapa.holgura(this.x, this.z);
    if (nuevo < lim && nuevo < viejo - 1e-6) return false;
    for (const o of otros) { const dn = Math.hypot(nx - o.x, nz - o.z), dv = Math.hypot(this.x - o.x, this.z - o.z), min = (this.perfil.radio + o.r) * 0.8; if (dn < min && dn < dv) return false; }
    return true;
  }

  private andar(dt: number, otros: Vecino[]) {
    if (this.i >= this.ruta.length) { this.llegar(); return; }
    let w = this.ruta[this.i];
    // ¿hay que saltar? el nodo actual es el aterrizaje de un salto y ya estamos en el despegue
    if (w.salta) {
      const prev = this.ruta[this.i - 1], dd = Math.hypot(prev.x - this.x, prev.z - this.z);
      if (dd > MARCHA.tolDespegue) { w = prev; }
      else { this.saltarA(w.x, w.z, 0, "andando", true); this.i++; return; }
    }
    const ultimo = this.i === this.ruta.length - 1, sigueSalto = this.i + 1 < this.ruta.length && this.ruta[this.i + 1].salta;
    let d = Math.hypot(w.x - this.x, w.z - this.z);
    const tol = ultimo ? MARCHA.tolFinal : sigueSalto ? MARCHA.tolDespegue : MARCHA.tolPaso;
    const sg = this.ruta[this.i + 1];
    // ya pasó de largo el nodo (iba curvando): se da por alcanzado en vez de volver a buscarlo
    const pasado = !!sg && !sg.salta && !ultimo && !w.salta && d < MARCHA.vision * 0.7 && (this.x - w.x) * (sg.x - w.x) + (this.z - w.z) * (sg.z - w.z) > 0;
    // el destino lo ocupa otro bot (varios van al mismo puesto): llegar a su lado vale
    let ocupado = false;
    if (ultimo && d < 0.9) for (const o of otros) { const rr = this.perfil.radio + o.r; if (Math.hypot(o.vx, o.vz) < 0.1 && Math.hypot(o.x - w.x, o.z - w.z) < rr && Math.hypot(o.x - this.x, o.z - this.z) < rr + 0.3) ocupado = true; }
    if (ocupado) { this.llegar(); return; }
    if ((d < tol || pasado) && !w.salta) { this.i++; if (this.i >= this.ruta.length) { this.llegar(); return; } w = this.ruta[this.i]; d = Math.hypot(w.x - this.x, w.z - this.z); if (w.salta) return; }
    // punto de mira: antes de llegar al nodo, el cuerpo ya gira hacia el siguiente tramo (anticipa la curva)
    let ax = w.x, az = w.z;
    const sig = this.ruta[this.i + 1];
    if (sig && !sig.salta && !w.salta && !ultimo && d < MARCHA.vision) { const k = 0.7 * (1 - d / MARCHA.vision), ex = sig.x - w.x, ez = sig.z - w.z, el = Math.hypot(ex, ez) || 1, mx = Math.min(el, 0.9); ax += (ex / el) * mx * k; az += (ez / el) * mx * k; }
    let dx = ax - this.x, dz = az - this.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    // separación y ceder el paso
    let sx = 0, sz = 0, freno = 1, cede = false;
    for (const o of otros) {
      const ox = o.x - this.x, oz = o.z - this.z, od = Math.hypot(ox, oz), rr = this.perfil.radio + o.r;
      if (od < rr + 0.35 && od > 1e-4) { const k = (rr + 0.35 - od) / (rr + 0.35); sx -= (ox / od) * k; sz -= (oz / od) * k; }
      const front = (ox * dx + oz * dz) / (od || 1);
      if (front > 0.5 && od < rr + 0.9) {
        const venHaciaMi = (o.vx * -ox + o.vz * -oz) > 0.2 * od, miPrio = hash(this.id) < hash(o.id);
        if (venHaciaMi && !miPrio && this.cede < MARCHA.cedeMax) { cede = true; freno = Math.min(freno, 0.25); const dr = norm(Math.atan2(dx, dz) - 0.9); dx = Math.sin(dr); dz = Math.cos(dr); }
        else if (od < rr + 0.1) freno = Math.min(freno, 0.4);
      }
    }
    this.cede = cede ? this.cede + dt : Math.max(0, this.cede - dt * 2);
    const mx = dx + sx * 1.6, mz = dz + sz * 1.6, ml = Math.hypot(mx, mz) || 1, deseado = Math.atan2(mx, mz);
    const dy = norm(deseado - this.yaw), lim = MARCHA.giro * dt * (ultimo && d < 0.5 ? 3 : 1), paso = Math.abs(dy) <= lim ? dy : Math.sign(dy) * lim;
    this.yaw = norm(this.yaw + paso); this.ladeo = Math.max(-0.25, Math.min(0.25, -paso * 3));
    const alinea = Math.max(0, Math.cos(dy)) ** 2 * 0.85 + 0.15;                                                // frena en giros cerrados
    const sp = this.vel * freno * Math.min(1, alinea + 0.15), st = Math.min(sp * dt, d > tol ? d : sp * dt);
    let nx = this.x + Math.sin(this.yaw) * st, nz = this.z + Math.cos(this.yaw) * st, movio = false;
    if (this.puedeIr(nx, nz, otros)) movio = true;
    else if (this.puedeIr(this.x + Math.sin(this.yaw) * st, this.z, otros)) { nx = this.x + Math.sin(this.yaw) * st; nz = this.z; movio = true; }
    else if (this.puedeIr(this.x, this.z + Math.cos(this.yaw) * st, otros)) { nx = this.x; nz = this.z + Math.cos(this.yaw) * st; movio = true; }
    else {                                                                         // de frente contra algo (otro bot): se desliza hacia un lado, siempre el mismo (el suyo), en vez de empujar
      const lado = hash(this.id) < 0.5 ? 1 : -1;
      for (const off of [0.8, -0.8, 1.5, -1.5]) {
        const ang = this.yaw + off * lado, qx = this.x + Math.sin(ang) * st, qz = this.z + Math.cos(ang) * st;
        if (this.puedeIr(qx, qz, otros)) { nx = qx; nz = qz; movio = true; this.yaw = norm(this.yaw + norm(ang - this.yaw) * Math.min(1, dt * 6)); break; }
      }
    }
    if (movio) { this.recorrido += Math.hypot(nx - this.x, nz - this.z); this.vx = (nx - this.x) / dt; this.vz = (nz - this.z) / dt; this.x = nx; this.z = nz; } else { this.vx = this.vz = 0; }
    // detector de atasco: avanzar menos de un umbral durante ~1,5 s (sin contar las pausas por ceder el paso)
    if (cede) { this.v0 = { x: this.x, z: this.z, t: this.t }; return; }
    if (this.t - this.v0.t >= MARCHA.ventanaAtasco) {
      const prog = Math.hypot(this.x - this.v0.x, this.z - this.v0.z);
      if (prog < MARCHA.umbralAtasco) { this.atascar(); return; }
      if (this.recorrido > 3) { this.atascos = 0; this.recorrido = 0; }
      this.v0 = { x: this.x, z: this.z, t: this.t };
    }
  }
  private atascar() {
    this.atascos++; this.estado = "gesto"; this.tEstado = 0; this.gestoYaw = this.yaw; this.recorrido = 0; this.vx = this.vz = 0;
    this.onEvento("atasco", { n: this.atascos });
  }
  private llegar() {
    this.estado = "quieto"; this.ruta = []; this.i = 0; this.atascos = 0; this.vx = this.vz = 0; this.v0 = { x: this.x, z: this.z, t: this.t };
    const d = this.destino; this.destino = null; this.onEvento("llegada", d ? { x: d.x, z: d.z } : undefined);
  }
}
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
