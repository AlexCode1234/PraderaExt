import { NOMBRES_REDES_VIDEO, PREFIJO_CUPO, type CupoVista, type MedioPublicacion, type PublicacionVista, type RedVideo } from "./publicaciones";
import type { PiezaAgenda } from "./cadencia";

/**
 * PANTALLA ÚNICA DE PUBLICACIONES (2026-11-28, el autor: «el diseño lo dividiste en dos pantallas»). Adaptador PURO del host: cada pieza de la cola de cupos
 * (src/runner/cadencia.ts) se vuelve un registro más de la bandeja, con su estado de cupo en `cupo`. Así la lámina de lunita que espera su cupo de las 08:30 y el
 * video de Homura con ajustes del juez son el MISMO tipo de tarjeta y la MISMA ficha (webview/publicaciones.ts). Las acciones de un registro de cupo siguen
 * yendo por el camino de la cola (cadencia:aprobar / descartar / reencolar): aquí no se envía nada.
 */
export type PiezaDeCola = Pick<PiezaAgenda, "id" | "botId" | "red" | "titulo" | "texto" | "tipo" | "alt" | "sinCupo" | "requierePersona" | "aprobadaPor" | "at" | "aprobadaEn" | "estado" | "motivo">
  & { bot: string; runId: string; stepId: string; tarjeta: string; medios: MedioPublicacion[]; marcaId?: string; marcaNombre?: string; cuentaId?: string };
export interface CuandoCupo { hora: string; hasta: string; manana: boolean }

/** Estado del cupo de la pieza: lo que la ficha y la tarjeta dicen («Espera tu aprobación · cupo 08:30»). */
export function estadoCupo(p: Pick<PiezaAgenda, "estado" | "requierePersona" | "aprobadaPor">): CupoVista["estado"] | undefined {
  if (p.estado === "enviando") return "enviando";
  if (p.estado === "fallida") return "fallida";
  if (p.estado !== "espera") return undefined;                                  // enviada o descartada: ya no es de la cola (lo enviado quedó en la bandeja como publicada)
  return (p.requierePersona ? p.aprobadaPor === "persona" : !!p.aprobadaPor) ? "aprobada" : "por-aprobar";
}
/** Una pieza de la cola como registro de la bandeja. undefined = ya no está en la cola (enviada o descartada). */
export function registroDeCupo(p: PiezaDeCola, cuando?: CuandoCupo): PublicacionVista | undefined {
  const estado = estadoCupo(p);
  if (!estado) return undefined;
  const cupo: CupoVista = { id: p.id, red: p.red, estado, ...(cuando ? { hora: cuando.hora, hasta: cuando.hasta, manana: cuando.manana } : {}), ...(p.sinCupo ? { sinCupo: true } : {}),
    ...(p.aprobadaPor ? { aprobadaPor: p.aprobadaPor } : {}), ...(p.motivo ? { motivo: p.motivo } : {}) };
  return {
    id: PREFIJO_CUPO + p.id, botId: p.botId, bot: p.bot, runId: p.runId, stepId: p.stepId, tarjeta: p.tarjeta,
    red: NOMBRES_REDES_VIDEO[p.red], redElegida: p.red, destino: `Cola de cupos de ${NOMBRES_REDES_VIDEO[p.red]}`, texto: p.texto, ...(p.titulo ? { titulo: p.titulo } : {}),
    // «pendiente» solo lo que espera a la persona; una aprobada que espera su hora es «aprobada» (no pide nada y no abre la pantalla sola)
    medios: p.medios, at: p.at, estado: estado === "fallida" ? "error" : estado === "enviando" ? "publicando" : estado === "aprobada" ? "aprobada" : "pendiente",
    ...(p.motivo ? { motivo: p.motivo } : {}), ...(p.marcaId ? { marcaId: p.marcaId, marcaNombre: p.marcaNombre } : {}), ...(p.cuentaId ? { cuentaId: p.cuentaId } : {}), cupo,
  };
}
/** La lista única que recibe Publicaciones: la bandeja tal cual + las piezas vivas de la cola de cupos. */
export function unificarPublicaciones(bandeja: readonly PublicacionVista[], cola: readonly PiezaDeCola[], cuandoDe: (p: PiezaDeCola) => CuandoCupo | undefined = () => undefined): PublicacionVista[] {
  return [...bandeja, ...cola.flatMap(p => { const r = registroDeCupo(p, cuandoDe(p)); return r ? [r] : []; })];
}
/** «cupo 08:30» / «cupo de mañana 08:30» / «sin cupo»: el rótulo corto de cuándo sale. */
export function rotuloCupo(c: Pick<CupoVista, "hora" | "manana" | "sinCupo">): string {
  if (c.sinCupo) return "sin cupo: sale al aprobarla";
  return c.hora ? `cupo ${c.manana ? "de mañana " : ""}${c.hora}` : "sin cupo calculado hoy";
}
/** El texto de estado de una pieza de cupo («Espera tu aprobación · cupo 08:30»). Lo usan la tarjeta, el logo del canal y la ficha. */
export function textoCupo(c: CupoVista): string {
  const cuando = rotuloCupo(c);
  if (c.estado === "por-aprobar") return `Espera tu aprobación · ${cuando}`;
  if (c.estado === "aprobada") return `${c.aprobadaPor === "auto" ? "Aprobada por el modo automático" : c.aprobadaPor === "juez" ? "Aprobada por el juez" : c.aprobadaPor === "directo" ? "Aprobada por el bot" : "Aprobada por ti"} · sale en su ${cuando}`;
  if (c.estado === "enviando") return "Enviando ahora";
  return `Falló el envío${c.motivo ? `: ${c.motivo}` : ""}`;
}
/** Canales que toca una pieza (sus registros de la bandeja y de la cola): los que reinicia un rechazo o una devolución al juez. */
export function redesDeRegistros(regs: ReadonlyArray<{ red: string; redElegida?: RedVideo; destinos?: ReadonlyArray<{ id: RedVideo }> }>): RedVideo[] {
  const nombres = Object.entries(NOMBRES_REDES_VIDEO) as Array<[RedVideo, string]>, out = new Set<RedVideo>();
  for (const x of regs) {
    if (x.redElegida) out.add(x.redElegida);
    for (const [k, n] of nombres) if (x.red === n || x.red === k) out.add(k);
    for (const d of x.destinos ?? []) out.add(d.id);
  }
  return nombres.map(([k]) => k).filter(k => out.has(k));
}
/** Clave de la pieza para la racha (bot + corrida): la misma pieza no suma dos veces en un canal. */
export const clavePiezaRacha = (botId: string, runId: string) => `${botId}|${runId}`;

// ---------------------------------------------------------------- lote (selección múltiple de Publicaciones, 2026-11-29)
/** Tope de piezas por lote: un clic no puede soltar cientos de envíos reales de una vez. La pantalla lo dice antes de pedir la confirmación. */
export const LOTE_MAXIMO = 50;
export type AccionLote = "publicar" | "rechazar";
/** Lo que pasó con una pieza del lote: sus canales (mismo resumen que «publicar en todos») o el error que la frenó. */
export interface ResultadoLote { titulo: string; canales: ReadonlyArray<{ estado: "publicado" | "en-cupo" | "fallido" | "omitido" }>; error?: string }
const salto = String.fromCharCode(10);
/** El ÚNICO cuadro del IDE de un lote: cuántas piezas, cuáles (hasta 12 títulos) y qué hace el botón. */
export function textoConfirmarLote(accion: AccionLote, titulos: readonly string[]): { mensaje: string; detalle: string; boton: string } {
  const n = titulos.length, piezas = `${n} ${n === 1 ? "pieza" : "piezas"}`;
  const lista = titulos.slice(0, 12).map(t => `• ${t}`).join(salto) + (n > 12 ? `${salto}… y ${n - 12} más` : "");
  return accion === "publicar"
    ? { mensaje: `Vas a aprobar y publicar ${piezas}`, detalle: `Cada pieza sale en sus canales listos (lo que espera cupo queda aprobado para su cupo).${salto}${salto}${lista}`, boton: `Publicar ${piezas}` }
    : { mensaje: `Vas a rechazar ${piezas}`, detalle: `No se publica nada de estas piezas.${salto}${salto}${lista}`, boton: `Rechazar ${piezas}` };
}
/** Aviso final del lote: cuántas salieron bien y cuáles tuvieron problemas (con su título). */
export function resumenLote(accion: AccionLote, r: readonly ResultadoLote[]): { mensaje: string; nivel: "warn" | undefined } {
  const mal = r.filter(x => x.error || x.canales.some(c => c.estado === "fallido"));
  const bien = r.length - mal.length;
  const hecho = accion === "publicar" ? `${bien} de ${r.length} ${r.length === 1 ? "pieza aprobada y publicada" : "piezas aprobadas y publicadas"} (o en su cupo).` : `${bien} de ${r.length} ${r.length === 1 ? "pieza rechazada" : "piezas rechazadas"}: no se publica nada.`;
  if (!mal.length) return { mensaje: hecho, nivel: undefined };
  return { mensaje: `${hecho} Con problemas: ${mal.slice(0, 5).map(x => `«${x.titulo}»${x.error ? ` (${x.error.replace(/[.\s]+$/, "")})` : ""}`).join(" · ")}${mal.length > 5 ? ` y ${mal.length - 5} más` : ""}.`, nivel: "warn" };
}

// ---------------------------------------------------------------- título de la pieza (nunca un nombre de archivo)
/** «0.png», «video_final.mp4»: un nombre de archivo no es un título. */
export const pareceArchivo = (t: string) => /^[^\s\\/]*\.(png|jpe?g|webp|gif|svg|mp4|mov|webm|mkv|wav|mp3|srt|vtt|json|txt)$/i.test(t.trim()) || /^[a-z]:[\\/]|^[\\/]/i.test(t.trim());
/** Primera línea con contenido del texto (sin hashtags sueltos), recortada a `max` caracteres en una palabra. */
export function primeraLinea(texto: string | undefined, max = 110): string {
  const l = (texto ?? "").split(/\r?\n/).map(x => x.trim()).find(x => x && !/^(#\S+\s*)+$/.test(x) && !/^https?:\/\/\S+$/.test(x)) ?? "";
  if (l.length <= max) return l;
  const corte = l.slice(0, max), esp = corte.lastIndexOf(" ");
  return `${(esp > max * 0.6 ? corte.slice(0, esp) : corte).replace(/[\s,.;:–-]+$/, "")}…`;
}
/** Título de una pieza: el que trae algún registro; si no, la primera línea de su texto; si no, la tarjeta. Nunca un nombre de archivo. */
export function tituloDePieza(regs: ReadonlyArray<{ titulo?: string; texto?: string; tarjeta?: string; bot?: string }>, preferido?: string): string {
  const ok = (t: string | undefined) => !!t?.trim() && !pareceArchivo(t);
  if (ok(preferido)) return preferido!.trim();
  const conTitulo = regs.find(r => ok(r.titulo));
  if (conTitulo) return conTitulo.titulo!.trim();
  for (const r of regs) { const l = primeraLinea(r.texto); if (l && !pareceArchivo(l)) return l; }
  const tarjeta = regs.find(r => ok(r.tarjeta))?.tarjeta;
  return tarjeta?.trim() || `Pieza de ${regs[0]?.bot ?? "un bot"}`;
}
