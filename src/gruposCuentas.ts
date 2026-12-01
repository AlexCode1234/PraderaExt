import type { AccountService, AccountInfo } from "./services";

export const REDES_MARCA = ["instagram", "threads", "tiktok", "youtube", "linkedin", "meta"] as const;
export type RedMarca = typeof REDES_MARCA[number];
export interface GrupoCuentas {
  id: string;
  nombre: string;
  cuentas: Partial<Record<RedMarca | "s3", string>>;
  /** Marca archivada: conserva sus bots y cuentas, pero no publica. Ausente en datos viejos = activa. */
  archivada?: boolean;
  /** Motivo o apunte libre (p. ej. por qué se archivó). */
  nota?: string;
}

export function esRedMarca(s?: string): s is RedMarca {
  return REDES_MARCA.some(red => red === s);
}

export function cuentaDeMarca(grupos: readonly GrupoCuentas[], id: string, servicio: AccountService): string {
  const g = grupos.find(x => x.id === id);
  if (!g) throw new Error("Selecciona una marca disponible en la configuración del bot.");
  if (!esRedMarca(servicio) || !g.cuentas[servicio]) throw new Error("La marca «" + g.nombre + "» no tiene cuenta de " + servicio + ".");
  return g.cuentas[servicio]!;
}

/** Las cuentas de la marca que valen para una red de publicación (Instagram puede salir por su cuenta propia o por la cuenta Meta; Facebook, por Meta). */
export function cuentasDeMarcaEnRed(g: GrupoCuentas, red: string): string[] {
  const ranuras: Record<string, readonly RedMarca[]> = { instagram: ["instagram", "meta"], meta: ["meta", "instagram"], facebook: ["meta"], linkedin: ["linkedin"], threads: ["threads"], tiktok: ["tiktok"], youtube: ["youtube"] };
  return (ranuras[red] ?? []).flatMap(r => g.cuentas[r] ? [g.cuentas[r]!] : []);
}

/**
 * Aislamiento entre marcas: si una tarjeta nombra una cuenta, debe ser una de las de la marca del bot para esa red.
 * Otra cuenta se rechaza con el motivo, ANTES de llamar al subidor. Sin cuenta nombrada no hay nada que rechazar (rige la de la marca).
 */
export function verificarCuentaDeMarca(g: GrupoCuentas, red: string, pedida: string | undefined, tarjeta: string): void {
  if (!pedida || cuentasDeMarcaEnRed(g, red).includes(pedida)) return;
  throw new Error("«" + tarjeta + "» nombra una cuenta de " + red + " que no es de la marca «" + g.nombre + "». Un bot solo publica con las cuentas de su marca: quita esa cuenta de la tarjeta o cambia la marca del bot.");
}

// ---------------------------------------------------------------- pantalla Marcas (lógica pura; el host y el webview la comparten)
export const ETIQUETA_RED: Record<RedMarca, string> = { linkedin: "LinkedIn", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", threads: "Threads", meta: "Facebook" };
/** Orden en que se muestran las filas del detalle. */
export const REDES_PANTALLA: readonly RedMarca[] = ["linkedin", "instagram", "tiktok", "youtube", "threads", "meta"];
/** Ranura de almacenamiento de la marca (S3/R2): entrega el video a Instagram y Threads, que lo piden por enlace. */
export type RanuraMarca = RedMarca | "s3";
export const ETIQUETA_S3 = "Almacenamiento (S3/R2)";
export const AYUDA_S3 = "Sirve para entregar el video a Instagram y Threads: ambas lo descargan desde un enlace temporal.";
export const RANURAS_PANTALLA: readonly RanuraMarca[] = [...REDES_PANTALLA, "s3"];
export const esRanuraMarca = (s?: string): s is RanuraMarca => s === "s3" || esRedMarca(s);
export const etiquetaRanura = (r: RanuraMarca): string => r === "s3" ? ETIQUETA_S3 : ETIQUETA_RED[r];
export const AVISO_ARCHIVADA = "marca archivada: no publica";
export const MAX_NOMBRE_MARCA = 60;

export const esArchivada = (g?: Pick<GrupoCuentas, "archivada">): boolean => g?.archivada === true;
/** Una marca archivada no publica. El bloqueo real vive en el motor de publicación; aquí solo la regla. */
export const puedePublicar = (g?: Pick<GrupoCuentas, "archivada">): boolean => !esArchivada(g);

/** Texto de error si el nombre no sirve (vacío, largo o repetido sin distinguir mayúsculas), o null. */
export function problemaNombre(grupos: readonly GrupoCuentas[], nombre: string, idPropio?: string): string | null {
  const n = nombre.trim();
  if (!n) return "Escribe un nombre para la marca.";
  if (n.length > MAX_NOMBRE_MARCA) return "El nombre admite hasta " + MAX_NOMBRE_MARCA + " caracteres.";
  if (grupos.some(g => g.id !== idPropio && g.nombre.trim().toLowerCase() === n.toLowerCase())) return "Ya existe una marca llamada «" + n + "».";
  return null;
}
function buscar(grupos: readonly GrupoCuentas[], id: string): GrupoCuentas {
  const g = grupos.find(x => x.id === id);
  if (!g) throw new Error("La marca ya no existe.");
  return g;
}
const reemplazar = (grupos: readonly GrupoCuentas[], g: GrupoCuentas): GrupoCuentas[] => grupos.map(x => x.id === g.id ? g : x);

export function crearMarca(grupos: readonly GrupoCuentas[], nombre: string, id: string): GrupoCuentas[] {
  const p = problemaNombre(grupos, nombre); if (p) throw new Error(p);
  return [...grupos, { id, nombre: nombre.trim(), cuentas: {} }];
}
export function renombrarMarca(grupos: readonly GrupoCuentas[], id: string, nombre: string): GrupoCuentas[] {
  const g = buscar(grupos, id);
  const p = problemaNombre(grupos, nombre, id); if (p) throw new Error(p);
  return reemplazar(grupos, { ...g, nombre: nombre.trim() });
}
/** La marca que ya tiene esta cuenta (en cualquier ranura), distinta de `exceptoId`; o undefined. */
export function marcaDeCuenta(grupos: readonly GrupoCuentas[], cuentaId: string, exceptoId?: string): GrupoCuentas | undefined {
  return grupos.find(g => g.id !== exceptoId && Object.values(g.cuentas).includes(cuentaId));
}
/** Cuentas de esta marca que otra marca también tiene (datos viejos): no se rompe la lectura, se avisa en ambas. */
export interface CuentaCompartida { ranura: RanuraMarca; cuentaId: string; conMarcas: string[] }
export function cuentasCompartidas(grupos: readonly GrupoCuentas[], id: string): CuentaCompartida[] {
  const g = grupos.find(x => x.id === id);
  if (!g) return [];
  return RANURAS_PANTALLA.flatMap(ranura => {
    const cuentaId = g.cuentas[ranura];
    if (!cuentaId) return [];
    const conMarcas = grupos.filter(o => o.id !== id && Object.values(o.cuentas).includes(cuentaId)).map(o => o.nombre);
    return conMarcas.length ? [{ ranura, cuentaId, conMarcas }] : [];
  });
}
/** Asigna (o quita con `null`) la cuenta de una red o del almacenamiento S3/R2. La cuenta debe existir, ser de esa ranura y no ser de otra marca. */
export function asignarCuenta(grupos: readonly GrupoCuentas[], id: string, red: RanuraMarca, cuentaId: string | null, disponibles: readonly AccountInfo[]): GrupoCuentas[] {
  const g = buscar(grupos, id);
  const cuentas = { ...g.cuentas };
  if (!cuentaId) delete cuentas[red];
  else {
    const c = disponibles.find(a => a.id === cuentaId);
    if (!c || c.service !== red) throw new Error("La cuenta seleccionada ya no está disponible para " + etiquetaRanura(red) + ".");
    const dueña = marcaDeCuenta(grupos, cuentaId, id);
    if (dueña) throw new Error("Esa cuenta ya es de la marca «" + dueña.nombre + "».");
    cuentas[red] = cuentaId;
  }
  return reemplazar(grupos, { ...g, cuentas });
}
export function archivarMarca(grupos: readonly GrupoCuentas[], id: string, archivar: boolean, nota?: string): GrupoCuentas[] {
  const { archivada: _a, ...resto } = buscar(grupos, id);
  const sig: GrupoCuentas = archivar ? { ...resto, archivada: true } : resto;
  if (nota !== undefined) { const t = nota.trim().slice(0, 200); if (t) sig.nota = t; else delete sig.nota; }
  return reemplazar(grupos, sig);
}

export type VeredictoBorrado = { ok: true } | { ok: false; motivo: string; ofrecerArchivar: boolean };
type BotDeMarca = { id: string; grupoCuentas?: string };
/** Borrar solo si la marca no tiene bots ni publicaciones; si los tiene, se ofrece archivar (con el motivo). */
export function evaluarBorrado(id: string, bots: readonly BotDeMarca[], publicaciones: readonly { botId: string }[]): VeredictoBorrado {
  const mios = bots.filter(b => b.grupoCuentas === id);
  const pubs = publicaciones.filter(p => mios.some(b => b.id === p.botId)).length;
  if (!mios.length && !pubs) return { ok: true };
  const partes = [mios.length ? mios.length + (mios.length === 1 ? " bot" : " bots") : "", pubs ? pubs + (pubs === 1 ? " publicación" : " publicaciones") : ""].filter(Boolean).join(" y ");
  return { ok: false, ofrecerArchivar: true, motivo: "No se puede borrar: la marca tiene " + partes + ". Archívala para que deje de publicar sin perder nada." };
}
export function borrarMarca(grupos: readonly GrupoCuentas[], id: string, bots: readonly BotDeMarca[], publicaciones: readonly { botId: string }[]): GrupoCuentas[] {
  buscar(grupos, id);
  const v = evaluarBorrado(id, bots, publicaciones);
  if (!v.ok) throw new Error(v.motivo);
  return grupos.filter(g => g.id !== id);
}

export interface ResumenMarca { id: string; nombre: string; archivada: boolean; nota?: string; redes: RedMarca[]; bots: number; publicaciones: number }
export function resumenMarcas(grupos: readonly GrupoCuentas[], bots: readonly BotDeMarca[], publicaciones: readonly { botId: string }[] = []): ResumenMarca[] {
  return grupos.map(g => {
    const mios = bots.filter(b => b.grupoCuentas === g.id);
    return { id: g.id, nombre: g.nombre, archivada: esArchivada(g), ...(g.nota ? { nota: g.nota } : {}),
      redes: REDES_PANTALLA.filter(r => !!g.cuentas[r]), bots: mios.length, publicaciones: publicaciones.filter(p => mios.some(b => b.id === p.botId)).length };
  });
}

/** Bots que se pueden agregar a la marca: los sin marca y los de otra marca (no los que ya son de ella). */
export function botsAgregables<B extends BotDeMarca>(bots: readonly B[], marcaId: string): B[] {
  return bots.filter(b => b.grupoCuentas !== marcaId);
}
/** Aviso previo a mover un bot que hoy es de otra marca; null si no tiene marca (no hay nada que avisar). */
export function avisoMoverBot(bot: { name: string; grupoCuentas?: string }, grupos: readonly GrupoCuentas[], destinoId: string): string | null {
  const origen = bot.grupoCuentas ? grupos.find(g => g.id === bot.grupoCuentas) : undefined;
  if (!origen || origen.id === destinoId) return null;
  const destino = grupos.find(g => g.id === destinoId);
  return "«" + bot.name + "» hoy es de la marca «" + origen.nombre + "». Las piezas ya preparadas para «" + origen.nombre + "» no se publicarán con «" + (destino?.nombre ?? "la marca nueva") + "».";
}
