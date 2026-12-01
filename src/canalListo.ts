import type { RedVideo, ConexionRed } from "./publicaciones";

/**
 * UNA sola regla de «canal listo». La usan el envío (`publicarVideoElegido`) y la ficha/panel: lo que la ficha marca «Listo» es lo que el envío acepta.
 * Es pura: recibe datos planos (nada de vscode, ni de la red) y devuelve por canal {listo, motivo accionable}.
 */
export interface CuentaCanal { id: string; service: string; name: string; ready: boolean; fields?: Record<string, string | undefined> }
export interface MarcaCanal { nombre: string; cuentas: Partial<Record<string, string>>; archivada?: boolean }
/** Campos de la tarjeta de destino ya interpolados (texto plano). Ausente = no se conoce la tarjeta del bot. */
export interface TarjetaCanal {
  cuentaInstagram?: string; paginaInstagram?: string; cuentaThreads?: string; cuentaTiktok?: string; cuentaYoutube?: string;
  cuentaFacebook?: string; paginaFacebook?: string; videoUrl?: string; privacidadTiktok?: string;
}
/** Estado de LinkedIn en el notificador: `null` = sin conexión configurada; `undefined` = no se sabe (se mira solo la cuenta). */
export interface LinkedinCanal { author?: string; mode?: string; nombre?: string }
export interface EntradaCanal<C extends CuentaCanal = CuentaCanal> { marca?: MarcaCanal; cuentas: readonly C[]; tarjeta?: TarjetaCanal; linkedin?: LinkedinCanal | null }
export interface CanalListo<C extends CuentaCanal = CuentaCanal> {
  red: RedVideo; listo: boolean; motivo?: string;
  /** Nombre visible de la cuenta con que saldría (si hay una). */
  cuenta?: string;
  /** La cuenta resuelta (la misma que usará el envío) y por qué servicio sale Instagram. */
  cuentaRef?: C; via?: "instagram" | "meta";
}

const NOMBRES: Record<RedVideo, string> = { linkedin: "LinkedIn", instagram: "Instagram", tiktok: "TikTok", threads: "Threads", youtube: "YouTube", facebook: "Facebook" };
const SERVICIOS: Record<RedVideo, readonly string[]> = { linkedin: ["linkedin"], instagram: ["instagram", "meta"], facebook: ["meta"], threads: ["threads"], tiktok: ["tiktok"], youtube: ["youtube"] };
export const REDES_CANAL = Object.keys(NOMBRES) as RedVideo[];
export const nombreDeCanal = (red: RedVideo): string => NOMBRES[red];
const t = (v?: string) => (v ?? "").trim();
const visible = (c: CuentaCanal) => c.fields?.channelName || (c.fields?.username ? `${c.name} · @${c.fields.username}` : c.name);

/** Id de la cuenta que usará el envío en esa red: la de la marca (si hay), si no la que nombra la tarjeta. `undefined` = no se sabe cuál (rige cualquiera lista del servicio). */
function cuentaElegida(red: RedVideo, e: EntradaCanal): string | undefined {
  const m = e.marca, tj = e.tarjeta;
  switch (red) {
    case "instagram": return m ? (m.cuentas.instagram ?? m.cuentas.meta ?? "") : tj ? t(tj.cuentaInstagram) : undefined;
    case "threads": return m ? (m.cuentas.threads ?? "") : tj ? t(tj.cuentaThreads) : undefined;
    case "tiktok": return m ? (m.cuentas.tiktok ?? "") : tj ? t(tj.cuentaTiktok) : undefined;
    case "youtube": return m ? (m.cuentas.youtube ?? "") : tj ? t(tj.cuentaYoutube) : undefined;
    case "facebook": return m ? (t(tj?.cuentaFacebook) || m.cuentas.meta || "") : tj ? t(tj.cuentaFacebook) : undefined;
    case "linkedin": return m ? (m.cuentas.linkedin ?? "") : undefined;
  }
}

export function canalListo<C extends CuentaCanal>(red: RedVideo, e: EntradaCanal<C>): CanalListo<C> {
  const nombre = NOMBRES[red], m = e.marca, tj = e.tarjeta;
  const falta = (motivo: string, extra: Partial<CanalListo<C>> = {}): CanalListo<C> => ({ red, listo: false, motivo, ...extra });
  if (m?.archivada === true) return falta(`La marca «${m.nombre}» está archivada y no publica. Restáurala en Marcas o cambia la marca del bot.`);
  const id = cuentaElegida(red, e);
  const candidatas = e.cuentas.filter(c => SERVICIOS[red].includes(c.service) && (id === undefined || c.id === id));
  const linkedinSinCuentas = red === "linkedin" && !m && e.linkedin !== undefined;   // sin marca, LinkedIn sale por el notificador y no por una cuenta de la lista
  if (!candidatas.length && !linkedinSinCuentas) {
    if (m) return falta(`La marca «${m.nombre}» no tiene una cuenta de ${nombre}. Asígnala en Marcas.`);
    if (id) return falta(`La cuenta que nombra la tarjeta de ${nombre} no existe en Conexiones.`);
    if (id === "") return falta(`La tarjeta de ${nombre} no indica la cuenta. Elígela en la tarjeta o en las variables del bot.`);
    return falta(`No hay una cuenta de ${nombre} en Conexiones.`);
  }
  const cuenta = candidatas.find(c => c.ready);
  if (!cuenta && !linkedinSinCuentas) return falta(`La cuenta «${candidatas[0].name}» de ${nombre} no está lista: autorízala en Conexiones.`, { cuenta: visible(candidatas[0]) });
  const ok = (extra: Partial<CanalListo<C>> = {}): CanalListo<C> => ({ red, listo: true, ...(cuenta ? { cuenta: visible(cuenta), cuentaRef: cuenta } : {}), ...extra });
  const con = (extra: Partial<CanalListo<C>> = {}) => ({ ...(cuenta ? { cuenta: visible(cuenta), cuentaRef: cuenta } : {}), ...extra });

  if (red === "linkedin") {
    if (e.linkedin !== undefined && (!e.linkedin?.author || e.linkedin.mode === "webhook"))
      return falta("LinkedIn no está conectado por API (falta el autor o la conexión es un webhook): autoriza la cuenta de LinkedIn en Conexiones.", con());
    return ok(e.linkedin?.nombre && !cuenta ? { cuenta: e.linkedin.nombre } : {});
  }
  if (red === "tiktok" && tj && !t(tj.privacidadTiktok)) return falta("Falta la privacidad de TikTok en la tarjeta: elige una de las opciones que devuelve TikTok.", con());
  // Instagram directo y Threads suben el MP4 desde una URL pública: la URL de la tarjeta o el almacenamiento S3/R2 de la marca.
  const directa = (red === "instagram" && cuenta!.service === "instagram") || red === "threads";
  if (directa && (m || tj) && !t(tj?.videoUrl) && !m?.cuentas.s3)
    return falta(m ? `La marca «${m.nombre}» no tiene almacenamiento S3 para entregar el video a ${nombre}. Asigna almacenamiento S3 a la marca en Marcas.`
      : `Falta la URL pública del video en la tarjeta de ${nombre} (o una marca con almacenamiento S3) para entregárselo.`, con());
  if (red === "instagram" && cuenta!.service === "meta") {
    if (tj && !t(tj.paginaInstagram)) return falta("Instagram por Meta necesita la página de Facebook: indícala en la tarjeta de Instagram.", con({ via: "meta" }));
    return ok({ via: "meta" });
  }
  return ok(red === "instagram" ? { via: "instagram" } : {});
}

/** Los seis canales con la misma regla. */
export function canalesListos<C extends CuentaCanal>(e: EntradaCanal<C>): Record<RedVideo, CanalListo<C>> {
  return Object.fromEntries(REDES_CANAL.map(r => [r, canalListo(r, e)])) as Record<RedVideo, CanalListo<C>>;
}
/** Forma que usa la ficha (`ConexionRed`). */
export const aConexionRed = (c: CanalListo): ConexionRed => ({ estado: c.listo ? "lista" : "falta", ...(c.cuenta ? { cuenta: c.cuenta } : {}), ...(c.motivo ? { motivo: c.motivo } : {}) });
