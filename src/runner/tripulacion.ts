import type { LlamarIA, NivelDirector } from "./director";

/**
 * TRIPULACIÓN del Director de video (2026-11-21): qué modelo (y por qué conexión) hace cada función. Vacío = la escalera de siempre (luna → … → astra de la
 * conexión del bot). Un modelo fijo NO sube por la escalera barata: si falla la validación se reintenta con el MISMO modelo (los reintentos de correrRol) y
 * recién después cae a la escalera de la conexión del bot como respaldo. Si su conexión responde «sin cupo» baja a esa escalera para toda la corrida.
 */
export const FUNCIONES_TRIPULACION = ["guionista", "arte", "camara", "animacion", "sonido", "texto", "critico"] as const;
export type FuncionTripulacion = (typeof FUNCIONES_TRIPULACION)[number];
export interface AsignacionTripulacion { conexion?: string; modelo?: string }
export type Tripulacion = Partial<Record<FuncionTripulacion, AsignacionTripulacion>>;

export const PRESET_LUNA_PRIMERO = "luna-primero", PRESET_TRIPULACION_CLAUDE = "tripulacion-claude";
/** Presets de fábrica. `luna-primero` = comportamiento de siempre (sin asignaciones). */
export const PRESETS_TRIPULACION: Record<string, { nombre: string; tripulacion: Tripulacion }> = {
  [PRESET_LUNA_PRIMERO]: { nombre: "luna primero (escalera de la conexión del bot)", tripulacion: {} },
  [PRESET_TRIPULACION_CLAUDE]: {
    nombre: "tripulación Claude (Fable dirige, Opus anima, Sonnet sonido/texto/crítico)",
    tripulacion: {
      guionista: { conexion: "claude", modelo: "claude-fable-5-2" }, arte: { conexion: "claude", modelo: "claude-fable-5-2" }, camara: { conexion: "claude", modelo: "claude-fable-5-2" },
      animacion: { conexion: "claude", modelo: "claude-opus-5-5" },
      sonido: { conexion: "claude", modelo: "claude-sonnet-5-5" }, texto: { conexion: "claude", modelo: "claude-sonnet-5-5" }, critico: { conexion: "claude", modelo: "claude-sonnet-5-5" },
    },
  },
};
const TXT: Record<string, string> = { guionista: "guionista", arte: "director de arte", camara: "director de cámara", animacion: "animador", sonido: "sonidista", texto: "redactor de textos", critico: "crítico" };
export const nombreFuncion = (f: string): string => TXT[f] ?? f;

const parse = (v: unknown): unknown => { if (typeof v !== "string") return v; const t = v.trim(); if (!t) return undefined; try { return JSON.parse(t); } catch { return undefined; } };
const limpio = (v: unknown): string | undefined => { const t = typeof v === "string" ? v.trim() : ""; return t || undefined; };
/**
 * Tripulación efectiva de una tarjeta: el preset (por defecto luna-primero) y, encima, lo que la tarjeta fije por función (`tripulacion`: objeto o JSON; campo a campo).
 * Un preset desconocido cae a luna-primero y lo avisa.
 */
export function resolverTripulacion(preset: unknown, propia?: unknown): { preset: string; tripulacion: Tripulacion; /** Funciones que fijó la propia tarjeta (no el preset). */ propias: FuncionTripulacion[]; avisos: string[] } {
  const avisos: string[] = [], pedido = (limpio(preset) ?? PRESET_LUNA_PRIMERO).toLowerCase();
  let nombre = pedido;
  if (!PRESETS_TRIPULACION[pedido]) { avisos.push(`La tripulación «${pedido}» no existe: uso «${PRESET_LUNA_PRIMERO}».`); nombre = PRESET_LUNA_PRIMERO; }
  const out: Tripulacion = {}, propias: FuncionTripulacion[] = [];
  for (const f of FUNCIONES_TRIPULACION) { const a = PRESETS_TRIPULACION[nombre].tripulacion[f]; if (a) out[f] = { ...a }; }
  const p = parse(propia);
  if (p && typeof p === "object" && !Array.isArray(p)) for (const f of FUNCIONES_TRIPULACION) {
    const x = (p as Record<string, unknown>)[f]; if (!x || typeof x !== "object") continue;
    const c = limpio((x as AsignacionTripulacion).conexion), m = limpio((x as AsignacionTripulacion).modelo);
    if (c || m) propias.push(f);
    if (c || m) out[f] = { ...(out[f] ?? {}), ...(c ? { conexion: c } : {}), ...(m ? { modelo: m } : {}) };
  }
  return { preset: nombre, tripulacion: out, propias, avisos };
}

/**
 * Tarjetas de IA sueltas del flujo (redactar el texto de la publicación, etc.) también son parte de la tripulación: con `tripulacionPreset` y `tripulacionFuncion` (por defecto «texto»)
 * la tarjeta usa la conexión y el modelo que el preset fija para esa función (tripulacion-claude: texto y sonido = Sonnet). Lo que la propia tarjeta ya fijó (`engine`, `model`) manda;
 * luna-primero o una conexión que no existe dejan la tarjeta como estaba (usa la del bot).
 */
export function aplicarTripulacionAPaso<T extends { engine?: string; model?: string }>(paso: T, preset: unknown, funcion: unknown, existe: (conexion: string) => boolean): { paso: T; aviso?: string } {
  if (!limpio(preset) && !limpio(funcion)) return { paso };
  const t = resolverTripulacion(preset), f = (limpio(funcion)?.toLowerCase() ?? "texto") as FuncionTripulacion;
  if (!(FUNCIONES_TRIPULACION as readonly string[]).includes(f)) return { paso, aviso: `La función de tripulación «${f}» no existe: la tarjeta usa la conexión del bot.` };
  const a = t.tripulacion[f];
  if (!a) return { paso };
  if (a.conexion && !existe(a.conexion)) return { paso, aviso: `La conexión «${a.conexion}» de la tripulación (${nombreFuncion(f)}) no existe: la tarjeta usa la del bot.` };
  const nuevo = { ...paso, ...(a.conexion && !limpio(paso.engine) ? { engine: a.conexion } : {}), ...(a.modelo && !limpio(paso.model) ? { model: a.modelo } : {}) };
  return { paso: nuevo, aviso: `${nombreFuncion(f)}: ${nuevo.model || nuevo.engine || "conexión del bot"} (preset ${t.preset})` };
}

/** ¿El error de una conexión es «sin cupo» (límite de uso, 429, rate limit)? */
export const esErrorDeCupo = (e: unknown): boolean => /usage limit|rate[ _-]?limit|too many requests|\b429\b|l[ií]mite de uso|hit your limit|cuota|quota|limit reached/i.test(e instanceof Error ? e.message : String(e ?? ""));
export class CupoAgotadoError extends Error { constructor(m: string) { super(m); this.name = "CupoAgotadoError"; } }

/** Conexiones sin cupo EN ESTA CORRIDA (una por ejecución del Director): una vez marcada no se vuelve a llamar. */
export interface EstadoCupo { sinCupo: Set<string> }
export const nuevoCupo = (): EstadoCupo => ({ sinCupo: new Set() });

export interface OpcionesAsignacion {
  funcion: FuncionTripulacion;
  /** Crea la llamada a (conexión, modelo); undefined si esa conexión no existe. */
  fabricar: (conexion: string | undefined, modelo: string | undefined) => LlamarIA | undefined;
  cupo: EstadoCupo;
  aviso: (s: string) => void;
  /** Por qué el modelo fijo está ahí: «preset tripulacion-claude» o «fijo en la tarjeta». */
  origen: string;
  /** "delegar" = sin cupo, la misma llamada sigue por la escalera (roles); "lanzar" = lanza CupoAgotadoError y quien llama pasa al siguiente peldaño (animación). */
  modo?: "delegar" | "lanzar";
}
/**
 * Escalera de una función. Sin asignación = la misma `base` (idéntica a hoy). Con asignación = [modelo fijo, ...base]: el fijo reintenta consigo mismo
 * (correrRol) y la base es el respaldo; si su conexión no tiene cupo el fijo se quita de la lista y la corrida sigue por la base sin volver a llamarla.
 */
export function asignarEscalera(base: NivelDirector[], a: AsignacionTripulacion | undefined, o: OpcionesAsignacion): NivelDirector[] {
  if (!a || (!a.conexion && !a.modelo)) { for (const n of base) n.razon ??= "escalera"; return base; }
  const directa = o.fabricar(a.conexion, a.modelo), cuando = nombreFuncion(o.funcion);
  if (!directa) { o.aviso(`  [director] la conexión «${a.conexion}» de ${cuando} no existe: sigue con la escalera de la conexión del bot`); for (const n of base) n.razon ??= "escalera"; return base; }
  const clave = a.conexion || "(bot)", etiqueta = a.modelo || a.conexion || "modelo fijo";
  const respaldo = base.map(n => ({ ...n, razon: "escalera (respaldo del modelo fijo)" }));
  const out: NivelDirector[] = [];
  let avisado = false;
  const baja = (): void => {
    const i = out.indexOf(fijo); if (i >= 0) out.splice(i, 1);
    if (!avisado) { avisado = true; o.aviso(`  [director] ${etiqueta} sin cupo: el ${cuando} sigue con ${respaldo[0]?.nombre ?? "la escalera del bot"}`); }
    if (respaldo[0]) respaldo[0].razon = "respaldo por cupo";
  };
  const fijo: NivelDirector = {
    nombre: etiqueta, razon: o.origen, fijo: true, agotado: () => o.cupo.sinCupo.has(clave),
    ia: async (s, p) => {
      const sigue = (): Promise<string> => o.modo === "lanzar" || !respaldo[0] ? Promise.reject(new CupoAgotadoError(`${etiqueta} sin cupo`)) : respaldo[0].ia(s, p);
      if (o.cupo.sinCupo.has(clave)) { baja(); return sigue(); }
      try { return await directa(s, p); }
      catch (e) { if (!esErrorDeCupo(e)) throw e; o.cupo.sinCupo.add(clave); baja(); return sigue(); }
    },
  };
  out.push(fijo, ...respaldo);
  return out;
}
