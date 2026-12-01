import { NOMBRES_REDES_VIDEO, type RedVideo } from "./publicaciones";

/**
 * CONFIANZA POR BOT Y CANAL (2026-11-28, pedido del autor: «ya he revisado 3 veces y aprobado directo sin problemas, el bot anda bien, darle que publique solo»).
 * Módulo PURO (sin vscode ni disco): lo usan el motor (la puerta del modo automático), el panel (la racha) y el webview (el botón y el interruptor).
 *
 *  - RACHA: por bot y canal, piezas que el autor aprobó «directo» (sin editar el texto, sin devolver al juez, sin rechazar entre medio). Un rechazo, una devolución,
 *    una edición o aceptar con observaciones la reinicia a 0. La misma pieza no suma dos veces en el mismo canal.
 *  - MODO AUTOMÁTICO: con racha ≥ RACHA_MINIMA el autor puede dejar el canal en automático (confirmación modal en el IDE). Por defecto TODO sigue con aprobación.
 *    Persistido y auditable: quién, cuándo y con qué racha. Volver a «con mi aprobación» siempre es posible y no pide nada.
 *  - PUERTA (`decisionAuto`): aun en automático, una pieza solo sale sola si el juez la aprobó sin observaciones y CON revisión visual. Si no, espera al autor y avisa.
 */
export const RACHA_MINIMA = 3;
/** Tope del registro de auditoría (los más recientes). */
export const MAX_AUDITORIA = 200;

export interface RachaCanal {
  /** Piezas seguidas aprobadas directo por el autor en este canal. */ seguidas: number;
  /** Clave de la última pieza contada (bot + corrida): la misma pieza no suma dos veces. */ ultimaPieza?: string;
  ultima?: string;
  /** Último reinicio: cuándo y por qué (se muestra «se reinició porque…»). */ reinicio?: { at: string; motivo: string };
}
export interface AutoCanal { /** Desde cuándo publica solo. */ desde: string; /** Quién lo activó. */ por: string; /** Racha con que se activó. */ racha: number }
export interface ConfianzaBot { canales: Partial<Record<RedVideo, RachaCanal>>; auto: Partial<Record<RedVideo, AutoCanal>> }
export type AccionAuditoria = "activar" | "desactivar" | "auto-publicada" | "auto-retenida";
export interface EventoAuditoria { at: string; botId: string; red: RedVideo; accion: AccionAuditoria; por: string; racha?: number; motivo?: string; pieza?: string }
export interface EstadoConfianza { bots: Record<string, ConfianzaBot>; auditoria: EventoAuditoria[] }
export const confianzaVacia = (): EstadoConfianza => ({ bots: {}, auditoria: [] });

export type EventoRacha =
  | { tipo: "aprobada"; /** false = la aprobó con el texto editado: no es «directo» y reinicia. */ directo: boolean }
  | { tipo: "rechazada" | "devuelta" | "editada" | "aceptada-con-observaciones" };
const MOTIVO_REINICIO: Record<Exclude<EventoRacha["tipo"], "aprobada">, string> = {
  rechazada: "rechazaste una pieza", devuelta: "devolviste una pieza al juez", editada: "editaste el texto", "aceptada-con-observaciones": "aceptaste una pieza con observaciones del juez",
};
const esRed = (r: unknown): r is RedVideo => typeof r === "string" && Object.prototype.hasOwnProperty.call(NOMBRES_REDES_VIDEO, r);
const clonar = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** Normaliza lo leído de disco (otra versión, archivo editado a mano): solo redes conocidas, números enteros ≥ 0. */
export function normalizarConfianza(v: unknown): EstadoConfianza {
  const out = confianzaVacia();
  if (!v || typeof v !== "object") return out;
  const o = v as { bots?: unknown; auditoria?: unknown };
  for (const [botId, b] of Object.entries(o.bots && typeof o.bots === "object" ? o.bots as Record<string, unknown> : {})) {
    if (!b || typeof b !== "object") continue;
    const bb = b as { canales?: Record<string, unknown>; auto?: Record<string, unknown> }, cb: ConfianzaBot = { canales: {}, auto: {} };
    for (const [r, c] of Object.entries(bb.canales ?? {})) if (esRed(r) && c && typeof c === "object") {
      const cc = c as RachaCanal; cb.canales[r] = { seguidas: Math.max(0, Math.floor(Number(cc.seguidas) || 0)), ...(cc.ultimaPieza ? { ultimaPieza: String(cc.ultimaPieza) } : {}), ...(cc.ultima ? { ultima: String(cc.ultima) } : {}), ...(cc.reinicio?.at ? { reinicio: { at: String(cc.reinicio.at), motivo: String(cc.reinicio.motivo ?? "") } } : {}) };
    }
    for (const [r, a] of Object.entries(bb.auto ?? {})) if (esRed(r) && a && typeof a === "object" && (a as AutoCanal).desde) {
      const aa = a as AutoCanal; cb.auto[r] = { desde: String(aa.desde), por: String(aa.por ?? ""), racha: Math.max(0, Math.floor(Number(aa.racha) || 0)) };
    }
    out.bots[botId] = cb;
  }
  out.auditoria = (Array.isArray(o.auditoria) ? o.auditoria : []).filter((e): e is EventoAuditoria => !!e && typeof e === "object" && esRed((e as EventoAuditoria).red) && typeof (e as EventoAuditoria).botId === "string").slice(-MAX_AUDITORIA);
  return out;
}

/** Aplica un evento a la racha de esos canales del bot. Devuelve un estado NUEVO (no muta). */
export function aplicarEvento(e: EstadoConfianza, botId: string, redes: readonly RedVideo[], ev: EventoRacha, at: string, pieza?: string): EstadoConfianza {
  const s = clonar(e), b = s.bots[botId] ??= { canales: {}, auto: {} };
  for (const red of new Set(redes.filter(esRed))) {
    const c = b.canales[red] ?? { seguidas: 0 };
    if (ev.tipo === "aprobada" && ev.directo) {
      if (pieza && c.ultimaPieza === pieza) { b.canales[red] = c; continue; }      // la misma pieza no suma dos veces
      b.canales[red] = { ...c, seguidas: c.seguidas + 1, ultima: at, ...(pieza ? { ultimaPieza: pieza } : {}) };
    } else {
      const motivo = ev.tipo === "aprobada" ? MOTIVO_REINICIO.editada : MOTIVO_REINICIO[ev.tipo];
      b.canales[red] = { seguidas: 0, ...(pieza ? { ultimaPieza: pieza } : {}), reinicio: { at, motivo } };
    }
  }
  return s;
}

export const rachaDe = (e: EstadoConfianza | undefined, botId: string, red: RedVideo): number => e?.bots[botId]?.canales[red]?.seguidas ?? 0;
export const autoDe = (e: EstadoConfianza | undefined, botId: string, red: RedVideo): AutoCanal | undefined => e?.bots[botId]?.auto[red];
/** ¿Se ofrece «dejar que publique solo» en este canal? Racha ≥ 3 y todavía con aprobación. */
export const ofreceAuto = (e: EstadoConfianza | undefined, botId: string, red: RedVideo): boolean => !autoDe(e, botId, red) && rachaDe(e, botId, red) >= RACHA_MINIMA;

/** Activa el modo automático. Solo canales con racha ≥ 3 (la puerta no se abre sin historial). */
export function activarAuto(e: EstadoConfianza, botId: string, redes: readonly RedVideo[], por: string, at: string): { estado: EstadoConfianza; activadas: RedVideo[]; rechazadas: Array<{ red: RedVideo; motivo: string }> } {
  const s = clonar(e), b = s.bots[botId] ??= { canales: {}, auto: {} }, activadas: RedVideo[] = [], rechazadas: Array<{ red: RedVideo; motivo: string }> = [];
  for (const red of new Set(redes.filter(esRed))) {
    if (b.auto[red]) continue;
    const racha = b.canales[red]?.seguidas ?? 0;
    if (racha < RACHA_MINIMA) { rechazadas.push({ red, motivo: `${NOMBRES_REDES_VIDEO[red]} lleva ${racha} ${racha === 1 ? "aprobación seguida" : "aprobaciones seguidas"} sin cambios: hacen falta ${RACHA_MINIMA}.` }); continue; }
    b.auto[red] = { desde: at, por, racha }; activadas.push(red);
    s.auditoria.push({ at, botId, red, accion: "activar", por, racha });
  }
  s.auditoria = s.auditoria.slice(-MAX_AUDITORIA);
  return { estado: s, activadas, rechazadas };
}
/** Vuelve a «con mi aprobación». La racha se conserva (no se castiga confiar). */
export function desactivarAuto(e: EstadoConfianza, botId: string, red: RedVideo, por: string, at: string, motivo?: string): EstadoConfianza {
  const s = clonar(e), b = s.bots[botId];
  if (!b?.auto[red]) return s;
  delete b.auto[red];
  s.auditoria.push({ at, botId, red, accion: "desactivar", por, ...(motivo ? { motivo } : {}) });
  s.auditoria = s.auditoria.slice(-MAX_AUDITORIA);
  return s;
}
export function anotarAuditoria(e: EstadoConfianza, ev: EventoAuditoria): EstadoConfianza {
  const s = clonar(e); s.auditoria.push(ev); s.auditoria = s.auditoria.slice(-MAX_AUDITORIA); return s;
}

/** Lo que el juez dijo de la pieza, tal como lo sabe el motor en el momento de publicar. */
export interface DictamenParaAuto { aprobo: boolean; visual: boolean; observaciones: number; agotada: boolean; aceptadaPorPersona?: boolean }
/**
 * LA PUERTA del modo automático (única que levanta la revisión humana de un canal). Pura. Sale sola SOLO si el canal está en automático y el juez aprobó
 * ESTE archivo sin observaciones, con revisión visual, sin agotar vueltas ni ser «aceptada con observaciones». Cualquier otra cosa: espera al autor, con motivo.
 * (Marca activa, destinos apagados, destinos del bot, cupos y aislamiento por marca NO se deciden aquí: los sigue aplicando el envío real, igual que siempre.)
 */
export function decisionAuto(auto: AutoCanal | undefined, d: DictamenParaAuto | undefined): { publicaSolo: true } | { publicaSolo: false; motivo?: string } {
  if (!auto) return { publicaSolo: false };
  if (!d || !d.aprobo) return { publicaSolo: false, motivo: "el juez no aprobó esta pieza" };
  if (d.aceptadaPorPersona) return { publicaSolo: false, motivo: "la pieza se aceptó con observaciones del juez" };
  if (d.agotada) return { publicaSolo: false, motivo: "la pieza agotó sus vueltas con el juez" };
  if (!d.visual) return { publicaSolo: false, motivo: "no hubo revisión visual del juez" };
  if (d.observaciones > 0) return { publicaSolo: false, motivo: "el juez dejó observaciones" };
  return { publicaSolo: true };
}

/** Texto del cuadro de confirmación (modal del IDE) al activar el modo automático. */
export function textoActivarAuto(bot: string, redes: readonly RedVideo[], rachas: Partial<Record<RedVideo, number>>): { mensaje: string; detalle: string; boton: string } {
  const nombres = redes.map(r => NOMBRES_REDES_VIDEO[r]), salto = String.fromCharCode(10);
  return {
    mensaje: `¿Dejar que ${bot} publique solo en ${nombres.join(", ")}?`,
    detalle: [
      `${bot} publicará sin tu revisión en ${nombres.join(", ")} (${redes.map(r => `${NOMBRES_REDES_VIDEO[r]}: ${rachas[r] ?? 0} seguidas sin cambios`).join("; ")}).`,
      "Solo sale sola una pieza que el juez aprobó sin observaciones y con revisión visual. Si el juez deja observaciones, agota sus vueltas o no pudo ver el video, la pieza vuelve a esperar tu aprobación y te aviso.",
      "Siguen valiendo la marca activa, los destinos apagados, los cupos de la cadencia (2 al día por cuenta de LinkedIn) y las cuentas de la marca.",
      "Puedes volver a «con mi aprobación» cuando quieras desde Publicaciones.",
    ].join(salto + salto),
    boton: "Publicar sin mi revisión",
  };
}
