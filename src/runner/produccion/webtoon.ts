import { jsonTolerante, txt } from "./biblia";
import type { PersonajeBib } from "./biblioteca";

/**
 * TIRA VERTICAL (webtoon): de un guion de episodio (viñetas con descripción visual, textos y alto relativo) arma el PLAN de la tira, sin tocar modelos ni navegador.
 * Ancho fijo 800 px; viñetas apiladas con canaleta según el ritmo; globos y cajas de narración con el texto ya partido en líneas; y CORTE en tramos de
 * alto máximo (1280 px por defecto) sin partir una viñeta ni un globo (una viñeta más alta que el máximo se corta en un punto sin texto). Determinista:
 * mismo guion y mismas opciones = mismo plan, byte a byte. Los globos viven SIEMPRE en una banda reservada de la viñeta; los rostros se piden en la zona contraria.
 */
export const FORMATO_TIRA = "pradera.tira/1";
export const ANCHO_TIRA = 800, ALTO_MAX_TRAMO = 1280;
export const ALTO_REL_UNIDAD = 520, ALTO_REL_MIN = 0.5, ALTO_REL_MAX = 3.5, ALTO_VINETA_MIN = 256, ALTO_VINETA_MAX = 2048;
export const MARGEN_TEXTO = 24, PAD_GLOBO = 18, SEP_GLOBO = 12, COLA_GLOBO = 14, FS_DIALOGO = 28, FS_NARRACION = 26, INTERLINEA = 1.25, ANCHO_CHAR = 0.62;
export const MAX_GLOBO_ANCHO = 520, MAX_CAJA_ANCHO = ANCHO_TIRA - 2 * MARGEN_TEXTO;
export const FRACCION_BANDA_MAX = 0.45, TRAMO_MIN = 240, RESTO_VINETA_MIN = 160, HOLGURA_GLOBO = 8;
export const TIPOS_GLOBO = ["dialogo", "narracion", "pensamiento", "grito"] as const;
export const TRANSICIONES = ["impacto", "corte", "flashback", "pausa", "caida"] as const;
/** Canaleta (px de fondo vacío) ANTES de la viñeta, según cómo entra: lo rápido pega las viñetas, la pausa y la caída dejan respirar. */
export const CANALETA: Record<Transicion, number> = { impacto: 8, corte: 24, flashback: 48, pausa: 160, caida: 260 };
export type TipoGlobo = (typeof TIPOS_GLOBO)[number];
export type Transicion = (typeof TRANSICIONES)[number];

export interface TextoVineta { tipo?: TipoGlobo | string; quien?: string; texto: string }
export interface VinetaGuion { id?: string; descripcion: string; personajes?: string[]; textos?: TextoVineta[]; alto?: number; transicion?: Transicion | string; zonaTexto?: "arriba" | "abajo" }
export interface GuionTira { episodio?: string; titulo?: string; vinetas: VinetaGuion[] }
export interface Rect { x: number; y: number; ancho: number; alto: number }
export interface GloboPlan { tipo: TipoGlobo; quien?: string; lineas: string[]; fs: number; lado: "izq" | "der" | "centro"; x: number; y: number; ancho: number; alto: number; cola: boolean }
export interface VinetaPlan { n: number; id: string; y: number; alto: number; descripcion: string; personajes: string[]; transicion: Transicion; canaletaAntes: number; zonaTexto: Rect; zonaRostro: Rect; globos: GloboPlan[] }
export interface TramoPlan { n: number; y0: number; y1: number; alto: number; /** n de las viñetas que tocan el tramo. */ vinetas: number[]; /** n de la viñeta que este tramo corta por dentro al final (solo si no cabe entera). */ cortaVineta?: number }
export interface OpcionesTira { altoMaxTramo?: number; canaleta?: "oscura" | "clara" }
export interface PlanTira { formato: typeof FORMATO_TIRA; episodio: string; titulo: string; ancho: number; alto: number; altoMaxTramo: number; canaleta: "oscura" | "clara"; vinetas: VinetaPlan[]; tramos: TramoPlan[] }

/** Error con motivo en español: lo que la persona tiene que arreglar en el guion o en las opciones. */
export class ErrorTira extends Error { constructor(m: string) { super(m); this.name = "ErrorTira"; } }

const mult16 = (v: number) => Math.round(v / 16) * 16, techo16 = (v: number) => Math.ceil(v / 16) * 16;
const limpiar = (s: unknown) => txt(s);

/** Parte un texto en líneas que caben en `anchoPx` (medida conservadora por carácter); palabras más largas que la línea se parten. Nunca devuelve una línea más ancha. */
export function ajustarTexto(texto: string, anchoPx: number, fs: number): string[] {
  const max = Math.max(4, Math.floor(anchoPx / (fs * ANCHO_CHAR))), lineas: string[] = [];
  let actual = "";
  for (let palabra of limpiar(texto).split(" ").filter(Boolean)) {
    while (palabra.length > max) { if (actual) { lineas.push(actual); actual = ""; } lineas.push(palabra.slice(0, max)); palabra = palabra.slice(max); }
    if (!actual) actual = palabra; else if ((actual + " " + palabra).length <= max) actual += " " + palabra; else { lineas.push(actual); actual = palabra; }
  }
  if (actual) lineas.push(actual);
  return lineas;
}

function medirGlobo(t: TextoVineta, i: number): { tipo: TipoGlobo; lineas: string[]; fs: number; ancho: number; alto: number; cola: boolean } {
  const tipo = (TIPOS_GLOBO as readonly string[]).includes(String(t.tipo)) ? String(t.tipo) as TipoGlobo : "dialogo";
  const narracion = tipo === "narracion", fs = narracion ? FS_NARRACION : FS_DIALOGO, maxAncho = narracion ? MAX_CAJA_ANCHO : MAX_GLOBO_ANCHO;
  const lineas = ajustarTexto(t.texto, maxAncho - 2 * PAD_GLOBO, fs);
  if (!lineas.length) throw new ErrorTira(`El texto ${i + 1} de la viñeta está vacío.`);
  const mayor = Math.max(...lineas.map(l => l.length)), cola = !narracion;
  const ancho = narracion ? maxAncho : Math.min(maxAncho, Math.ceil(mayor * fs * ANCHO_CHAR) + 2 * PAD_GLOBO);
  return { tipo, lineas, fs, ancho, alto: Math.ceil(lineas.length * fs * INTERLINEA) + 2 * PAD_GLOBO + (cola ? COLA_GLOBO : 0), cola };
}

/** El id de la viñeta viene del modelo y acaba en un NOMBRE DE ARCHIVO: solo letras, números, «_» y «-» (nada de «/», «\» ni «..»); si no queda nada, el número de la viñeta. */
export const idSeguro = (v: unknown, n: number): string => limpiar(v).replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || `v${String(n).padStart(2, "0")}`;
/** JSON de una tarjeta llm o de una entrada: acepta lista u objeto, con o sin ```; si no es JSON, error con motivo. */
function leerJson(raw: unknown, que: string): unknown {
  if (typeof raw !== "string") return raw;
  try { return JSON.parse(raw.trim().replace(/^```(?:json)?\s*\n?/i, "").replace(/\n?```\s*$/, "")); } catch { /* el lector tolerante */ }
  try { return jsonTolerante(raw); } catch { throw new ErrorTira(`${que} no es JSON válido.`); }
}
/** Convierte lo que llegue (objeto, JSON, JSON entre ``` o texto de una tarjeta llm) a un guion válido; si no sirve, error con motivo. */
export function leerGuion(raw: unknown): GuionTira {
  if (typeof raw === "string" && !raw.trim()) throw new ErrorTira("El episodio no trae viñetas: el guion está vacío.");
  const v = leerJson(raw, "El guion") as Record<string, unknown> | unknown[] | null | undefined;
  const objeto = Array.isArray(v) ? { vinetas: v } : v;
  const lista = (objeto as { vinetas?: unknown } | null | undefined)?.vinetas;
  if (!Array.isArray(lista) || !lista.length) throw new ErrorTira("El episodio no trae viñetas: el guion está vacío o no es una lista de viñetas.");
  const vinetas = lista.map((x, i): VinetaGuion => {
    const o = (x ?? {}) as Record<string, unknown>, descripcion = limpiar(o.descripcion);
    if (!descripcion) throw new ErrorTira(`La viñeta ${i + 1} no tiene descripción visual.`);
    const textos = (Array.isArray(o.textos) ? o.textos : []).map(t => typeof t === "string" ? { texto: limpiar(t) } : { tipo: limpiar((t as TextoVineta)?.tipo) || undefined, quien: limpiar((t as TextoVineta)?.quien) || undefined, texto: limpiar((t as TextoVineta)?.texto) }).filter(t => t.texto);
    return { id: idSeguro(o.id, i + 1), descripcion, personajes: (Array.isArray(o.personajes) ? o.personajes : []).map(limpiar).filter(Boolean), textos, alto: Number(o.alto) || undefined, transicion: limpiar(o.transicion) || undefined, zonaTexto: o.zonaTexto === "abajo" ? "abajo" : "arriba" };
  });
  const vistos = new Set<string>();   // dos viñetas con el mismo id escribirían el mismo archivo
  for (const v of vinetas) { let id = v.id!, k = 2; while (vistos.has(id)) id = `${v.id}-${k++}`; vistos.add(id); v.id = id; }
  const o = objeto as Record<string, unknown>;
  return { episodio: limpiar(o.episodio) || undefined, titulo: limpiar(o.titulo) || undefined, vinetas };
}

/** Arma el plan de la tira completa (viñetas + globos + tramos). Lanza ErrorTira con el motivo si el guion o las opciones no alcanzan. */
export function planificarTira(guionRaw: unknown, op: OpcionesTira = {}): PlanTira {
  const guion = leerGuion(guionRaw), altoMax = op.altoMaxTramo ?? ALTO_MAX_TRAMO;
  if (!Number.isFinite(altoMax) || altoMax < 640 || altoMax > 4096) throw new ErrorTira(`El alto máximo de tramo debe estar entre 640 y 4096 px (llegó ${op.altoMaxTramo}).`);
  const vinetas: VinetaPlan[] = [];
  let y = 0;
  guion.vinetas.forEach((g, i) => {
    const n = i + 1, trans: Transicion = (TRANSICIONES as readonly string[]).includes(String(g.transicion)) ? g.transicion as Transicion : "corte";
    const gap = i === 0 ? 0 : CANALETA[trans];
    y += gap;
    const rel = Math.min(ALTO_REL_MAX, Math.max(ALTO_REL_MIN, g.alto ?? 1)), medidos = (g.textos ?? []).map((t, k) => medirGlobo(t, k));
    const altoTexto = medidos.reduce((a, m) => a + m.alto, 0) + Math.max(0, medidos.length - 1) * SEP_GLOBO, banda = medidos.length ? altoTexto + 2 * MARGEN_TEXTO : 0;
    // el alto pedido manda salvo que la banda de texto pase del 45 % de la viñeta: entonces la viñeta crece (no se aprieta el texto ni se tapa la escena)
    const alto = Math.min(ALTO_VINETA_MAX, Math.max(ALTO_VINETA_MIN, mult16(rel * ALTO_REL_UNIDAD), banda ? techo16(banda / FRACCION_BANDA_MAX) : 0));
    if (banda && banda > alto * FRACCION_BANDA_MAX + 0.5) throw new ErrorTira(`La viñeta ${n} lleva demasiado texto (${altoTexto} px de globos): no cabe en el 45 % de una viñeta de ${ALTO_VINETA_MAX} px. Divídela en dos.`);
    const abajo = g.zonaTexto === "abajo", yBanda = abajo ? y + alto - banda : y;
    const zonaTexto: Rect = { x: 0, y: yBanda, ancho: ANCHO_TIRA, alto: banda };
    const zonaRostro: Rect = { x: 0, y: abajo ? y : y + banda, ancho: ANCHO_TIRA, alto: alto - banda };
    const lados = new Map<string, "izq" | "der">();
    let cy = yBanda + (banda ? MARGEN_TEXTO : 0);
    const globos = medidos.map((m, k): GloboPlan => {
      const t = g.textos![k], clave = m.tipo === "narracion" ? "" : t.quien || "?";
      let lado: GloboPlan["lado"] = "centro";
      if (m.tipo !== "narracion") { if (!lados.has(clave)) lados.set(clave, lados.size % 2 === 0 ? "izq" : "der"); lado = lados.get(clave)!; }
      const x = lado === "centro" ? MARGEN_TEXTO : lado === "izq" ? MARGEN_TEXTO : ANCHO_TIRA - MARGEN_TEXTO - m.ancho;
      const gl: GloboPlan = { tipo: m.tipo, ...(t.quien ? { quien: t.quien } : {}), lineas: m.lineas, fs: m.fs, lado, x, y: cy, ancho: m.ancho, alto: m.alto, cola: m.cola };
      cy += m.alto + SEP_GLOBO;
      return gl;
    });
    vinetas.push({ n, id: g.id || `v${String(n).padStart(2, "0")}`, y, alto, descripcion: g.descripcion, personajes: g.personajes ?? [], transicion: trans, canaletaAntes: gap, zonaTexto, zonaRostro, globos });
    y += alto;
  });
  const plan: PlanTira = { formato: FORMATO_TIRA, episodio: guion.episodio ?? "", titulo: guion.titulo ?? "", ancho: ANCHO_TIRA, alto: y, altoMaxTramo: altoMax, canaleta: op.canaleta === "clara" ? "clara" : "oscura", vinetas, tramos: [] };
  plan.tramos = cortarTramos(plan);
  const fallas = verificarPlan(plan);
  if (fallas.length) throw new ErrorTira(`El plan de la tira no pasó su verificación: ${fallas.join("; ")}`);
  return plan;
}

/** ¿`y` cae dentro de un globo (con holgura)? Esos puntos nunca son de corte. */
const dentroDeGlobo = (v: VinetaPlan, y: number) => v.globos.some(g => y > g.y - HOLGURA_GLOBO && y < g.y + g.alto + HOLGURA_GLOBO);

/** Corte voraz: cada tramo llega lo más abajo que se pueda sin pasar el máximo, preferentemente por una canaleta; si una viñeta sola no cabe, corta en un punto sin texto. */
export function cortarTramos(plan: Pick<PlanTira, "alto" | "altoMaxTramo" | "vinetas">): TramoPlan[] {
  const tramos: TramoPlan[] = [], altoMax = plan.altoMaxTramo, total = plan.alto;
  let s = 0;
  const tocan = (a: number, b: number) => plan.vinetas.filter(v => v.y < b && v.y + v.alto > a).map(v => v.n);
  while (s < total) {
    const limite = Math.min(total, s + altoMax);
    let corte = limite, corta: number | undefined;
    if (limite < total) {
      // 1) por una canaleta: el punto más bajo ≤ límite dentro del hueco entre dos viñetas
      let mejor = -1;
      for (let i = 1; i < plan.vinetas.length; i++) {
        const a = plan.vinetas[i - 1].y + plan.vinetas[i - 1].alto, b = plan.vinetas[i].y, tope = Math.min(b, limite);
        if (tope >= a && tope > s && a < limite) mejor = Math.max(mejor, tope);
      }
      if (mejor > s) corte = mejor;
      else {
        // 2) viñeta más alta que el máximo: punto sin globos, dejando al menos RESTO_VINETA_MIN de viñeta para el tramo siguiente
        const v = plan.vinetas.find(x => x.y < limite && x.y + x.alto > limite);
        if (!v) throw new ErrorTira(`No hay dónde cortar la tira cerca de los ${limite} px.`);
        let hallado = -1;
        for (let yy = Math.min(limite, v.y + v.alto - RESTO_VINETA_MIN); yy >= Math.max(s + TRAMO_MIN, v.y + 1); yy--) if (!dentroDeGlobo(v, yy)) { hallado = yy; break; }
        if (hallado < 0) throw new ErrorTira(`La viñeta ${v.n} es más alta que ${altoMax} px y no tiene un punto sin texto donde cortarla.`);
        corte = hallado; corta = v.n;
      }
    }
    tramos.push({ n: tramos.length + 1, y0: s, y1: corte, alto: corte - s, vinetas: tocan(s, corte), ...(corta ? { cortaVineta: corta } : {}) });
    s = corte;
  }
  return tramos;
}

/** El menor alto máximo de tramo (de 64 en 64, hasta 4096) con el que la tira cabe en `maxTramos` tramos; undefined si ni a 4096 cabe. */
export function altoParaTramos(plan: Pick<PlanTira, "alto" | "altoMaxTramo" | "vinetas">, maxTramos: number): number | undefined {
  for (let a = Math.ceil(plan.altoMaxTramo / 64) * 64; a <= 4096; a += 64) {
    try { if (cortarTramos({ alto: plan.alto, vinetas: plan.vinetas, altoMaxTramo: a }).length <= maxTramos) return a; } catch { /* con ese alto no hay dónde cortar: se prueba el siguiente */ }
  }
  return undefined;
}

/** Revisa las garantías del plan; lista vacía = bien. Se usa en la propia planificación (si algo falla, no sale un plan) y en las pruebas. */
export function verificarPlan(plan: PlanTira): string[] {
  const f: string[] = [];
  let y = 0;
  for (const t of plan.tramos) {
    if (t.y0 !== y) f.push(`el tramo ${t.n} no empieza donde terminó el anterior`);
    if (t.alto > plan.altoMaxTramo || t.alto <= 0) f.push(`el tramo ${t.n} mide ${t.alto} px (máximo ${plan.altoMaxTramo})`);
    y = t.y1;
  }
  if (y !== plan.alto) f.push("los tramos no cubren toda la tira");
  const cortes = plan.tramos.slice(0, -1).map(t => t.y1);
  for (const c of cortes) {
    const v = plan.vinetas.find(x => c > x.y && c < x.y + x.alto);
    if (!v) continue;
    if (v.alto <= plan.altoMaxTramo) f.push(`la viñeta ${v.n} (${v.alto} px) se partió aunque cabía entera`);
    if (dentroDeGlobo(v, c)) f.push(`el corte en ${c} px parte un globo de la viñeta ${v.n}`);
  }
  for (const v of plan.vinetas) for (const g of v.globos) {
    if (g.x < MARGEN_TEXTO || g.x + g.ancho > plan.ancho - MARGEN_TEXTO) f.push(`un globo de la viñeta ${v.n} se sale del margen`);
    if (g.y < v.zonaTexto.y || g.y + g.alto > v.zonaTexto.y + v.zonaTexto.alto) f.push(`un globo de la viñeta ${v.n} se sale de su banda de texto`);
    if (g.y < v.zonaRostro.y + v.zonaRostro.alto && g.y + g.alto > v.zonaRostro.y) f.push(`un globo de la viñeta ${v.n} tapa la zona de rostros`);
    for (const l of g.lineas) if (l.length * g.fs * ANCHO_CHAR > g.ancho - 2 * PAD_GLOBO + 0.01) f.push(`una línea de la viñeta ${v.n} no cabe en su globo`);
  }
  return f;
}

// ───────── fichas de personaje (coherencia entre viñetas y episodios) ─────────

export interface FichaPersonaje { id: string; nombre: string; /** Rasgos que NO cambian de viñeta en viñeta (cara, pelo, cicatrices, ropa). */ rasgos: string[]; paleta: string[]; semilla: number; descripcion?: string }
export const hash32 = (s: string): number => { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0)!; h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; };
const idDe = (s: string) => limpiar(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Lee las fichas (JSON o lista); la semilla, si falta, sale del id: la misma ficha da la misma semilla en todos los episodios. */
export function leerFichas(raw: unknown): FichaPersonaje[] {
  if (raw === undefined || raw === null || (typeof raw === "string" && !raw.trim())) return [];
  const v = leerJson(raw, "Las fichas de personaje");
  const lista = Array.isArray(v) ? v : (v as { personajes?: unknown } | null)?.personajes;
  if (!Array.isArray(lista)) throw new ErrorTira("Las fichas de personaje deben ser una lista (o {personajes:[…]}).");
  return lista.map((x, i): FichaPersonaje => {
    const o = (x ?? {}) as Record<string, unknown>, nombre = limpiar(o.nombre), id = idDe(limpiar(o.id) || nombre);
    if (!id) throw new ErrorTira(`La ficha ${i + 1} no tiene nombre ni id.`);
    const rasgos = (Array.isArray(o.rasgos) ? o.rasgos : []).map(limpiar).filter(Boolean);
    if (!rasgos.length && !limpiar(o.descripcion)) throw new ErrorTira(`La ficha «${id}» no tiene rasgos fijos: sin ellos el personaje cambia de cara en cada viñeta.`);
    const sem = Number(o.semilla);
    return { id, nombre: nombre || id, rasgos, paleta: (Array.isArray(o.paleta) ? o.paleta : []).map(limpiar).filter(Boolean), semilla: Number.isInteger(sem) && sem >= 0 ? sem : hash32(id), ...(limpiar(o.descripcion) ? { descripcion: limpiar(o.descripcion) } : {}) };
  });
}
/** Una ficha desde un personaje de la biblioteca de producción (`pradera.personaje/1`): su diseño y anclas pasan a rasgos fijos y su color a la paleta. */
export const fichaDeBiblioteca = (p: Pick<PersonajeBib, "id" | "nombre" | "diseno" | "ancla" | "color">, semilla?: number): FichaPersonaje =>
  ({ id: p.id, nombre: p.nombre, rasgos: [...p.ancla], paleta: p.color ? [p.color] : [], semilla: semilla ?? hash32(p.id), descripcion: p.diseno });
export const bloqueFicha = (f: FichaPersonaje): string => `${f.nombre}: ${[f.descripcion, ...f.rasgos].filter(Boolean).join(", ")}${f.paleta.length ? `; palette ${f.paleta.join(" ")}` : ""}`;

export const ESTILO_POR_DEFECTO = "dark fantasy manhwa webtoon illustration, full color, painterly cel shading, dramatic lighting, detailed";
export interface PedidoImagen { n: number; id: string; ancho: number; alto: number; prompt: string; semilla: number; personajes: string[] }
/** Un pedido de imagen por viñeta: la ficha de CADA personaje presente entra completa en el prompt, el hueco de texto se reserva y se prohíbe el texto dibujado por el modelo. */
export function pedidosDeImagen(plan: PlanTira, fichas: readonly FichaPersonaje[], estilo = ESTILO_POR_DEFECTO): PedidoImagen[] {
  const porId = new Map(fichas.map(f => [f.id, f] as const)), porNombre = new Map(fichas.map(f => [f.nombre.toLowerCase(), f] as const));
  return plan.vinetas.map(v => {
    const presentes: FichaPersonaje[] = [];
    for (const p of v.personajes) { const f = porId.get(idDe(p)) ?? porNombre.get(p.toLowerCase()); if (!f) throw new ErrorTira(`La viñeta ${v.n} nombra a «${p}» y no hay ficha de ese personaje.`); if (!presentes.includes(f)) presentes.push(f); }
    const pct = Math.round(v.zonaTexto.alto / v.alto * 100), lugar = v.globos.length ? `keep the ${v.zonaTexto.y <= v.y ? "top" : "bottom"} ${pct}% of the frame calm and empty (sky, wall, shadow) for lettering; place faces and the action in the ${v.zonaTexto.y <= v.y ? "lower" : "upper"} part` : "faces and action centered";
    const prompt = [estilo, v.descripcion, ...(presentes.length ? ["Characters (keep them identical in every panel): " + presentes.map(bloqueFicha).join(" | ")] : []), lugar, "no text, no letters, no speech bubbles, no captions, no watermark"].join(". ");
    return { n: v.n, id: v.id, ancho: plan.ancho, alto: v.alto, prompt, semilla: ((presentes[0]?.semilla ?? hash32(v.id)) + v.n * 7919) % 2147483647, personajes: presentes.map(f => f.id) };
  });
}

// ───────── composición (HTML → el navegador local lo rasteriza) ─────────

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const CSS = (plan: PlanTira) => `*{box-sizing:border-box}html,body{margin:0;padding:0}.tira{position:relative;width:${plan.ancho}px;overflow:hidden;background:${plan.canaleta === "clara" ? "#f4f1ea" : "#0d0d12"};font-family:"Comic Sans MS","Segoe UI",Arial,sans-serif}`
  + `.v{position:absolute;left:0;width:${plan.ancho}px;overflow:hidden;background:#222}.v img{width:100%;height:100%;display:block;object-fit:cover}.ph{width:100%;height:100%;display:flex;align-items:center;justify-content:center;padding:0 40px;color:#e8e2d0;font:22px Arial,sans-serif;text-align:center}`
  + `.g{position:absolute;color:#111;background:#fffdf5;border:3px solid #111;padding:${PAD_GLOBO}px;white-space:nowrap;text-align:center;font-weight:700}.g.narracion{background:#e9dfc2;border-radius:4px;font-weight:600;font-style:italic;text-align:left}`
  + `.g.dialogo,.g.pensamiento,.g.grito{border-radius:28px}.g.pensamiento{border-style:dashed}.g.grito{border-radius:6px;border-width:5px}.g .l{display:block}.g .c{position:absolute;bottom:-${COLA_GLOBO + 2}px;width:0;height:0;border-left:10px solid transparent;border-right:10px solid transparent;border-top:${COLA_GLOBO}px solid #111}`
  + `.guia-t{position:absolute;left:0;width:100%;border:2px solid #2ecc71;background:rgba(46,204,113,.12)}.guia-r{position:absolute;left:0;width:100%;border:2px dashed #e74c3c;background:rgba(231,76,60,.10)}`;
function fragmentoVineta(v: VinetaPlan, y0: number, y1: number, imagen: string | undefined, guias: boolean): string {
  const g = v.globos.filter(b => b.y < y1 && b.y + b.alto > y0).map(b => `<div class="g ${b.tipo}" style="left:${b.x}px;top:${b.y - y0}px;width:${b.ancho}px;height:${b.alto - (b.cola ? COLA_GLOBO : 0)}px;font-size:${b.fs}px;line-height:${Math.round(b.fs * INTERLINEA)}px">${b.lineas.map(l => `<span class="l">${esc(l)}</span>`).join("")}${b.cola ? `<i class="c" style="${b.lado === "der" ? "right:44px" : "left:44px"}"></i>` : ""}</div>`).join("");
  const matiz = hash32(v.id) % 360, cuerpo = imagen ? `<img src="${esc(imagen)}" alt="">` : `<div class="ph" style="background:linear-gradient(160deg,hsl(${matiz} 35% 26%),hsl(${(matiz + 40) % 360} 30% 12%))">${v.n}. ${esc(v.descripcion.slice(0, 110))}</div>`;
  const gu = guias ? `<div class="guia-t" style="top:${v.zonaTexto.y - y0}px;height:${v.zonaTexto.alto}px"></div><div class="guia-r" style="top:${v.zonaRostro.y - y0}px;height:${v.zonaRostro.alto}px"></div>` : "";
  return `<div class="v" style="top:${v.y - y0}px;height:${v.alto}px">${cuerpo}</div>${gu}${g}`;
}
/** Cuerpo HTML de UN tramo (viñetas que lo tocan, desplazadas a su origen). `imagenes` = viñeta n → URL/data URI; sin imagen sale un marcador con la descripción. */
export function fragmentoTramo(plan: PlanTira, t: TramoPlan, imagenes: Readonly<Record<number, string>> = {}, guias = false): string {
  return `<div class="tira" style="height:${t.alto}px">${plan.vinetas.filter(v => v.y < t.y1 && v.y + v.alto > t.y0).map(v => fragmentoVineta(v, t.y0, t.y1, imagenes[v.n], guias)).join("")}</div>`;
}
export const htmlTramo = (plan: PlanTira, t: TramoPlan, imagenes: Readonly<Record<number, string>> = {}): string =>
  `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><style>${CSS(plan)}</style></head><body>${fragmentoTramo(plan, t, imagenes)}</body></html>`;
/** Hoja de contacto: todos los tramos lado a lado, a escala, con las guías (verde = banda de globos, rojo = zona de rostros) y las medidas de cada tramo. */
export function htmlHojaContacto(plan: PlanTira, imagenes: Readonly<Record<number, string>> = {}, escala = 0.32): string {
  const col = Math.round(plan.ancho * escala), sep = 16, ancho = plan.tramos.length * (col + sep) + sep, alto = Math.round(plan.altoMaxTramo * escala) + 110;
  const cols = plan.tramos.map((t, i) => `<div style="position:absolute;left:${sep + i * (col + sep)}px;top:64px"><div style="color:#ddd;font:12px Arial;height:34px;width:${col}px;overflow:hidden">tramo ${t.n} · ${plan.ancho}×${t.alto} px · viñetas ${t.vinetas.join(",")}${t.cortaVineta ? ` · corta la ${t.cortaVineta}` : ""}</div><div style="width:${col}px;height:${Math.round(t.alto * escala)}px;overflow:hidden;outline:1px solid #555"><div style="transform:scale(${escala});transform-origin:0 0;width:${plan.ancho}px">${fragmentoTramo(plan, t, imagenes, true)}</div></div></div>`).join("");
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><style>${CSS(plan)}body{background:#1b1b22;width:${ancho}px;height:${alto}px;position:relative}</style></head><body><div style="position:absolute;left:${sep}px;top:14px;color:#fff;font:bold 20px Arial">${esc(plan.titulo || plan.episodio || "Tira")} — ${plan.vinetas.length} viñetas · ${plan.tramos.length} tramos · ${plan.alto} px de alto total</div>${cols}</body></html>`;
}
export const medidasHoja = (plan: PlanTira, escala = 0.32) => ({ ancho: plan.tramos.length * (Math.round(plan.ancho * escala) + 16) + 16, alto: Math.round(plan.altoMaxTramo * escala) + 110 });
