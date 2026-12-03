import type { Step } from "./types";
import { YOUTUBE_WRITES, REDES_VIDEO_WRITES } from "./services";
import type { GrupoCuentas } from "./gruposCuentas";
import { canalListo, aConexionRed, type CuentaCanal, type TarjetaCanal, type LinkedinCanal } from "./canalListo";

export type ModoPublicacion = "revision" | "directo" | "juez";
export type EstadoPublicacion = "pendiente" | "aprobada" | "publicando" | "publicada" | "preparada" | "incompleta" | "rechazada" | "error" | "ajustes" | "corregida" | "sin-conexion";
export const NOMBRES_REDES_VIDEO = {linkedin:"LinkedIn", instagram:"Instagram", tiktok:"TikTok", threads:"Threads", youtube:"YouTube", facebook:"Facebook"} as const;
export type RedVideo = keyof typeof NOMBRES_REDES_VIDEO;
/** Destinos que el bot tiene apagados. Solo se guarda `false`; una red sin entrada publica. */
export type DestinosBot = Partial<Record<RedVideo, boolean>>;
export interface DestinoVideo { id: RedVideo; destino: string; texto: string; manual: boolean; cuentaId?: string; cuentaNombre?: string }
export interface MedioPublicacion { campo: string; archivo: string; tipo: "imagen" | "video" | "subtitulos"; nombre?: string; hash?: string; src?: string; texto?: string }
export interface BorradorPublicacion {
  botId: string; bot: string; runId: string; stepId: string; tarjeta: string;
  red: string; destino: string; texto: string; titulo?: string;
  carga: Record<string, unknown>; medios: MedioPublicacion[];
  /** Línea de atribución de la música (licencia CC BY) que debe salir en el texto de cada canal; el envío real la suma (también al texto editado en la ficha). */
  atribucionMusica?: string;
  enlace?: string;
  destinos?: DestinoVideo[];
  /**
   * Con qué cuenta y de qué marca (grupo de cuentas) sale: solo ids y nombres visibles, jamás un token ni un campo de secreto.
   * Un registro sin `cuentaId` (anterior a esto, o un canal sin cuenta propia) bloquea el doble envío a CUALQUIER cuenta de su red.
   */
  cuentaId?: string; cuentaNombre?: string; marcaId?: string; marcaNombre?: string;
}
export interface Publicacion extends BorradorPublicacion {
  id: string; huella: string; estado: EstadoPublicacion; at: string;
  /** El envío falló y SEGURO no salió (la red rechazó la cuenta o faltó un dato antes de subir): no es «resultado incierto». `reconectar` = 401/403, hay que volver a conectar la cuenta. */ sinSalida?: boolean; reconectar?: boolean;
  /** Último cambio (r5, fusión entre ventanas de VS Code): gana el más reciente. */ mod?: string;
  publicadaEn?: string;
  contenido?: string;
  retomable?: boolean; motivo?: string; resultado?: string; /** Aprobada por el camino directo (video y texto guardados) mientras dura el envío. */ enEnvioDirecto?: boolean;
  puntoId?: string;
  redElegida?: RedVideo;
  hashAprobado?: string;
  /** Marca mínima que deja una publicación `publicada` al eliminarla: conserva la huella del video y la red para no reenviarla sola. */
  eliminada?: boolean;
  /** 0.37.7: revisión duplicada y sin video ni título (la creó el bug de Threads de la 0.37.5) que se retiró al cargar. No cuenta para el estado de ninguna red; queda en el historial de la pieza. */
  retirada?: boolean;
  /** Texto editado a mano por canal en la ficha: rige el envío manual a esa red («Publicar en …»). No cambia la huella ni el contenido revisado. */
  textos?: Partial<Record<RedVideo, string>>;
  /**
   * Quién hizo salir la pieza (2026-11-28, «lo que cada pieza publicada hizo queda revisable»): `persona` = el autor la aprobó o la envió a mano; `auto` = el modo
   * automático del canal (src/confianza.ts); `bot` = el modo del bot (directo o juez). Sin dato = registro anterior.
   */
  origen?: OrigenEnvio;
  /** La persona devolvió la pieza al juez (con lo que quiere que evalúe o lo que vio) o reenvió las fallas del juez al ciclo de corrección. */
  devuelta?: { at: string; texto: string; origen: "persona" | "juez"; /** La nota es POR BOT y queda pendiente hasta que un juez la recibe; al entregarla en una producción se marca leída (corrida y fecha) y no se repite. */ leida?: { runId: string; at: string } };
}
export type OrigenEnvio = "persona" | "auto" | "bot";
/**
 * Una pieza de la COLA DE CUPOS vista como un registro más de la bandeja (2026-11-28, pantalla única): la arma el host (src/publicacionesUnificada.ts).
 * Su id es «cupo:<id de la cola>» y sus acciones van por el camino de la cola (cadencia:aprobar / descartar / reencolar), nunca por la bandeja.
 */
export interface CupoVista {
  id: string; red: RedVideo;
  estado: "por-aprobar" | "aprobada" | "enviando" | "fallida";
  /** Próximo cupo «HH:MM» y hasta cuándo se envía; `manana` = es el de mañana. */ hora?: string; hasta?: string; manana?: boolean;
  /** Su bot ya no tiene cupos en ese canal: aprobarla = publicarla ya (con confirmación del IDE). */ sinCupo?: boolean;
  aprobadaPor?: "persona" | "juez" | "directo" | "auto";
  motivo?: string;
}
/** El webview recibe contenido y recursos de vista; nunca la carga interna del conector. */
export type PublicacionVista = Omit<Publicacion, "carga" | "huella"> & { /** Contador de correcciones del juez de la pieza (lo calcula el host, cicloJuez.ts). */ ciclo?: import("./runner/cicloJuez").ResumenCiclo;
  /** Pieza de la cola de cupos (src/publicacionesUnificada.ts). */ cupo?: CupoVista };
export const PREFIJO_CUPO = "cupo:";
export const esIdCupo = (id: unknown): id is string => typeof id === "string" && id.startsWith(PREFIJO_CUPO);
/** «cupo:<id>» → id de la pieza en la cola de cupos. */
export const idDeCola = (id: string) => id.slice(PREFIJO_CUPO.length);
export const modoPublicacion = (v: unknown): ModoPublicacion => v === "directo" || v === "juez" ? v : "revision";
export function esPublicacion(s: Step): boolean {
  return s.kind === "notify" && s.channel === "linkedin"
    || s.kind === "web" && s.op === "compose" && String(s.publicar).toLowerCase() === "si"
    || s.kind === "conn" && ["facebook.publicar", "facebook.reel", "instagram.publicar", ...YOUTUBE_WRITES, ...REDES_VIDEO_WRITES].includes(s.op);
}
/** Una aprobación inmediatamente anterior a publicar se resuelve sobre la pieza final, en la bandeja. */
export function revisionAntesDePublicar(steps: Step[], id: string,tplId?:string): boolean {
  const i = steps.findIndex(s => s.id === id), s = steps[i];
  if(i<0||s.kind!=="logic"||s.op!=="approve")return false;
  if(s.revisionPublicacion!==undefined)return s.revisionPublicacion;
  // Las plantillas de fábrica anteriores ya tenían una aprobación de publicación con ramas de rechazo.
  const legadas:Record<string,string>={"video-diario-tecnologia":"a2","noticia-ia-dirigida":"s15","noticia-ia-video-linkedin":"s15","meta-publicar-video":"p6"};
  if(tplId&&legadas[tplId]===id)return true;
  return i >= 0 && s.kind === "logic" && s.op === "approve" && !s.then && !s.else && !!steps[i + 1] && esPublicacion(steps[i + 1]);
}
/** Red de una tarjeta de destino. Una tarjeta con `redesVideo` reparte a varias redes y se filtra en su propio envío. */
export function redDeTarjeta(s: Step): RedVideo | undefined {
  if (s.kind === "notify") return s.channel === "linkedin" && !s.redesVideo ? "linkedin" : undefined;
  if (s.kind !== "conn" || !esPublicacion(s)) return undefined;
  const servicio = s.op.split(".")[0];
  return Object.prototype.hasOwnProperty.call(NOMBRES_REDES_VIDEO, servicio) ? servicio as RedVideo : undefined;
}
export const destinoApagado = (destinos: DestinosBot | undefined, red: RedVideo | undefined): boolean => !!red && destinos?.[red] === false;
/** Las redes con tarjeta de destino en la plantilla, en el orden de la bandeja. */
export function redesDePlantilla(steps: readonly Step[]): RedVideo[] {
  const redes = new Set<RedVideo>();
  for (const s of steps) {
    const red = redDeTarjeta(s);
    if (red) redes.add(red);
    if (s.kind === "notify" && s.redesVideo) {
      for (const r of ["linkedin", "instagram", "tiktok"] as const) redes.add(r);
      if (s.redesVideo.threads !== undefined) redes.add("threads");
      if (s.redesVideo.youtube !== undefined) redes.add("youtube");
      if (s.redesVideo.facebook !== undefined) redes.add("facebook");
    }
  }
  return (Object.keys(NOMBRES_REDES_VIDEO) as RedVideo[]).filter(r => redes.has(r));
}
/** Normaliza lo que llega del panel o de un bot importado: solo redes conocidas y solo las apagadas. */
export function destinosBot(v: unknown): DestinosBot | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const apagados = (Object.keys(NOMBRES_REDES_VIDEO) as RedVideo[]).filter(r => (v as Record<string, unknown>)[r] === false);
  return apagados.length ? Object.fromEntries(apagados.map(r => [r, false])) : undefined;
}
/** Lo que rige al publicar: las redes apagadas para todos los bots (ajuste `pradera.publicaciones.destinosApagados`) más las de este bot. */
export function destinosEfectivos(delBot: DestinosBot | undefined, globales: unknown): DestinosBot {
  const lista = Array.isArray(globales) ? globales.map(String) : [];
  return { ...destinosBot(Object.fromEntries(lista.map(r => [r, false]))), ...destinosBot(delBot) };
}

/**
 * 2026-12-02 (decisión del proyecto): la cuenta de Instagram fue bloqueada y Instagram queda fuera. Los bots PARTEN con ese destino apagado (el mismo `destinos` de «Destinos activos»);
 * se enciende a mano y no se vuelve a apagar solo. No se toca el ajuste global `destinosApagados` (la persona puede tenerlo en otro valor) ni se mira el nombre de ningún bot.
 */
export const DESTINOS_APAGADOS_DE_FABRICA: readonly RedVideo[] = ["instagram"];
/** Apaga los destinos de fábrica en los bots que no tienen decisión propia sobre ellos. Elige por `id`; devuelve la lista nueva y los ids que cambió (sin tocar los demás campos). */
export function apagarDestinosDeFabrica<T extends { id: string; destinos?: DestinosBot }>(bots: readonly T[]): { bots: T[]; ids: string[] } {
  const ids: string[] = [];
  const salida = bots.map(b => {
    const falta = DESTINOS_APAGADOS_DE_FABRICA.filter(r => b.destinos?.[r] === undefined);
    if (!falta.length) return b;
    ids.push(b.id);
    return { ...b, destinos: { ...b.destinos, ...Object.fromEntries(falta.map(r => [r, false])) } as DestinosBot };
  });
  return { bots: salida, ids };
}
/** `destinos` con los que nace un bot nuevo: los que traiga, más los de fábrica apagados si no dijo nada de ellos. */
export const destinosDeBotNuevo = (destinos?: DestinosBot): DestinosBot | undefined => apagarDestinosDeFabrica([{ id: "", destinos }]).bots[0].destinos;
/** ¿Este bot publica en alguna red de su plantilla? Con redes conocidas, «sin redes activas» = TODAS apagadas (no basta con que una lo esté). Sin plantilla conocida: el criterio de siempre (hay destinos y todos apagados). */
export function sinRedesActivas(destinos: DestinosBot | undefined, redesPlantilla: readonly RedVideo[]): boolean {
  if (!destinos || !Object.keys(destinos).length) return false;
  return redesPlantilla.length ? redesPlantilla.every(r => destinos[r] === false) : Object.values(destinos).every(v => v === false);
}
const ESTADOS_QUE_DEJAN_DE_VERSE: readonly EstadoPublicacion[] = ["pendiente", "error", "sin-conexion", "incompleta"];
/**
 * Lo que la bandeja NO muestra de una red apagada para ese bot: sus registros pendientes / con error / sin conexión (ni pendiente, ni pregunta, ni error de una red que la persona dejó fuera),
 * y esa red dentro de los `destinos` de una revisión que la ofrecía. Lo publicado, rechazado o en curso no se toca. Se calcula al mostrar: al encender la red vuelve todo, sin migrar datos.
 */
export function sinRedesApagadas<T extends Pick<Publicacion, "botId" | "red" | "estado"> & { redElegida?: RedVideo; destinos?: DestinoVideo[]; cupo?: unknown }>(items: readonly T[], apagadasDe: (botId: string) => DestinosBot | undefined): T[] {
  const porNombre = Object.fromEntries((Object.keys(NOMBRES_REDES_VIDEO) as RedVideo[]).map(r => [NOMBRES_REDES_VIDEO[r], r])) as Record<string, RedVideo>;
  const salida: T[] = [];
  for (const p of items) {
    const ap = apagadasDe(p.botId);
    if (!ap || !Object.values(ap).some(v => v === false) || p.cupo) { salida.push(p); continue; }
    const red = p.redElegida ?? porNombre[p.red];
    if (red && destinoApagado(ap, red) && ESTADOS_QUE_DEJAN_DE_VERSE.includes(p.estado)) continue;
    if (p.estado === "pendiente" && p.destinos?.some(d => destinoApagado(ap, d.id))) {
      const quedan = p.destinos.filter(d => !destinoApagado(ap, d.id));
      if (!quedan.length) continue;
      salida.push({ ...p, destinos: quedan, destino: quedan.map(d => NOMBRES_REDES_VIDEO[d.id]).join(" · ") } as T); continue;
    }
    salida.push(p);
  }
  return salida;
}

/** 0.37.10: toda pieza se puede eliminar de Publicaciones, también las de resultado incierto (error / a medias): nunca un botón apagado sin salida. Solo espera la que se está enviando o aprobando AHORA. */
const ESTADOS_ELIMINABLES: readonly EstadoPublicacion[] = ["pendiente", "rechazada", "publicada", "preparada", "ajustes", "corregida", "sin-conexion", "error", "incompleta"];
/** ¿Se puede eliminar este registro? Solo no se puede mientras el envío está en curso: hay que esperar a que termine. */
export function puedeEliminar(p: Pick<Publicacion, "estado"> & { retomable?: boolean }): { ok: true } | { ok: false; motivo: string } {
  if (ESTADOS_ELIMINABLES.includes(p.estado)) return { ok: true };
  const motivo: Partial<Record<EstadoPublicacion, string>> = {
    error: "No sé si esta publicación llegó a salir. Revisa la red y pulsa «Revisé la red: sí se publicó» o «Revisé la red: no se publicó» antes de eliminarla.",
    incompleta: p.retomable
      ? "El envío quedó a medias y el video puede estar ya subido en la red. Continúa la publicación antes de eliminarla."
      : "El envío quedó a medias y el video puede estar ya subido en la red. Revisa la red y pulsa «Revisé la red: sí se publicó» o «Revisé la red: no se publicó» antes de eliminarla.",
    publicando: "Se está enviando ahora mismo. Espera a que termine para eliminarla.",
    aprobada: "Se está procesando la aprobación. Espera unos segundos para eliminarla.",
  };
  return { ok: false, motivo: motivo[p.estado] ?? "Esta publicación no se puede eliminar en este estado." };
}
/** Texto del cuadro de confirmación del host: qué se borra, qué queda en las redes y qué no se toca. */
export function textoEliminar(piezas: readonly Pick<Publicacion, "red" | "estado" | "medios">[], titulo: string): { mensaje: string; detalle: string } {
  const enRedes = piezas.filter(p => p.estado === "publicada").map(p => p.red);
  const copias = piezas.reduce((n, p) => n + p.medios.length, 0);
  return {
    mensaje: `¿Eliminar «${titulo}» de Publicaciones?`,
    detalle: [
      `Se borran ${piezas.length} ${piezas.length === 1 ? "registro" : "registros"} de la bandeja${copias ? ` y ${copias} ${copias === 1 ? "copia" : "copias"} del video o la imagen` : ""} (con su pista de audio de escucha).`,
      piezas.some(p => p.estado === "error" || p.estado === "incompleta") ? "Hay envíos de resultado incierto: si alguno llegó a salir en su red, eso NO se borra de la red." : "",
      enRedes.length ? `Lo ya publicado en ${[...new Set(enRedes)].join(", ")} NO se borra de allí. Pradera recordará que se envió para no volver a publicarlo sola en esa red.` : "",
      "El respaldo de videos no se toca.",
    ].filter(Boolean).join(String.fromCharCode(10)),
  };
}

/** Estado de la conexión de un canal calculado HOY desde las cuentas de la marca (nunca desde un registro viejo «sin-conexion»). */
export interface ConexionRed { estado: "lista" | "falta"; cuenta?: string; motivo?: string }
export type CuentaViva = CuentaCanal;
/** Texto que sale a un canal: el editado en la ficha manda; si no, el de la revisión de esa red, el de otro registro de la pieza en esa red o el de la pieza. El motor, el cuadro de confirmación y la ficha usan ESTA función. */
export function textoDeCanal(pieza: Pick<Publicacion, "texto" | "textos" | "destinos">, red: RedVideo, mismas: readonly Pick<Publicacion, "red" | "texto">[] = []): string {
  // un texto de red que solo trae hashtags y «Fuentes:» (pieza de una corrida anterior a `textos.<red>`) NO es un texto: se sigue con el siguiente; nunca sale el cuerpo vacío
  const candidatos = [pieza.textos?.[red], pieza.destinos?.find(d => d.id === red)?.texto, mismas.find(p => p.red === NOMBRES_REDES_VIDEO[red] && p.texto)?.texto, pieza.texto];
  return candidatos.find(t => typeof t === "string" && tieneCuerpo(t)) ?? candidatos.find(t => typeof t === "string" && t.trim()) ?? "";
}
/** ¿El texto dice algo además de hashtags y del bloque «Fuentes:»? */
export function tieneCuerpo(t: string): boolean {
  const sinFuentes = t.split(/\n\s*Fuentes?\s*:/i)[0].replace(/^\s*Fuentes?\s*:[\s\S]*$/i, "");
  return sinFuentes.replace(/#[\p{L}\p{N}_]+/gu, "").replace(/\s+/g, " ").trim().length >= 4;
}
/** Una pieza preparada para la marca A no sale con las cuentas de la marca B a la que se movió el bot. Devuelve el motivo, o undefined si no hay conflicto. */
export function conflictoDeMarca(pieza: Pick<Publicacion, "marcaId" | "marcaNombre">, marcaActual?: Pick<GrupoCuentas, "id" | "nombre">): string | undefined {
  if (!pieza.marcaId || pieza.marcaId === marcaActual?.id) return undefined;
  return `Esta pieza se preparó para la marca «${pieza.marcaNombre || pieza.marcaId}»; el bot ${marcaActual ? `ahora es de la marca «${marcaActual.nombre}»` : "ahora no tiene marca"}. Vuelve a preparar la pieza con el bot actual o devuelve el bot a su marca.`;
}

/**
 * ¿Un envío fallido SEGURO no salió? Un 401/403 de la red, o un dato que faltaba ANTES de subir, es un NO cierto. «Incierto» queda solo para cortes de red o respuestas ambiguas tras subir.
 * `reconectar`: 401/403 = token vencido o sin permiso, hay que volver a conectar la cuenta.
 */
export function clasificarFalloEnvio(mensaje: string): { sinSalida: boolean; reconectar: boolean } {
  const m = mensaje ?? "";
  if (/\bHTTP (401|403)\b/.test(m) && !/subida|Comprueba YouTube Studio/i.test(m)) return { sinSalida: true, reconectar: true };
  if (/^(YouTube necesita|YouTube: |Falta elegir|Elige explícitamente|Falta el MP4|Falta el token)/.test(m)) return { sinSalida: true, reconectar: false };
  return { sinSalida: false, reconectar: false };
}
/**
 * 0.37.13 — PREGUNTAS DEL FLUJO (criterio: «cuando pasen problemas que pueden ser solucionados, que no se traten como problemas sino como partes del flujo»).
 * Lo que a una red le falta y la persona puede responder NO es un fallo: es una pregunta. Las demás redes salen igual; esa red espera la respuesta y, al responder,
 * su envío sigue solo. `privacidad` = TikTok necesita saber quién puede ver el video; `reconectar` = la red rechazó la cuenta (401/403: token vencido o sin permiso);
 * `conectar` = la cuenta de esa red no está conectada o autorizada. Todo lo demás (red caída, rechazo de la red, respuesta ambigua) sigue siendo un fallo real.
 */
export type TipoPregunta = "privacidad" | "reconectar" | "conectar";
export function preguntaDeMotivo(motivo: string | undefined, reconectar?: boolean): TipoPregunta | undefined {
  const m = motivo ?? "";
  if (faltaPrivacidadTikTok(m) || /^(No sali[óo][^:]*:\s*)?Falta elegir la privacidad de TikTok/i.test(m)) return "privacidad";
  if (reconectar || clasificarFalloEnvio(m).reconectar || /hay que reconectar la cuenta/i.test(m)) return "reconectar";
  if (/Falta la conexión|no está lista: autorízala|no tiene una cuenta de|No hay una cuenta de|Falta autorizar la cuenta|no está conectado por API/i.test(m)) return "conectar";
  return undefined;
}
/** ¿Este registro es una pregunta y no un fallo? Un envío que SEGURO no salió (o una revisión devuelta) por algo que la persona responde. */
export const esRegistroPregunta = (p: Pick<Publicacion, "estado" | "motivo"> & { sinSalida?: boolean; reconectar?: boolean }): boolean =>
  (p.estado === "error" && !!p.sinSalida || p.estado === "pendiente") && !!preguntaDeMotivo(p.motivo, p.reconectar);
/** Título de un video de YouTube: máximo 100 caracteres. Si el de la pieza es más largo, se corta en un límite de palabra y termina en «…» (nunca a media palabra). Un título corto propio de la pieza manda si cabe. */
export const MAX_TITULO_YOUTUBE = 100;
export function tituloYoutube(titulo: string, corto?: string, max = MAX_TITULO_YOUTUBE): string {
  const limpio = (v?: string) => String(v ?? "").replace(/\s+/g, " ").trim();
  const c = limpio(corto), t = limpio(titulo);
  if (c && c.length <= max) return c;
  const base = t || c;
  if (base.length <= max) return base;
  let corte = base.slice(0, max - 1);
  const ult = corte.charCodeAt(corte.length - 1);
  if (ult >= 0xd800 && ult <= 0xdbff) corte = corte.slice(0, -1);          // no partir un emoji por la mitad
  const sp = corte.lastIndexOf(" ");
  if (sp >= Math.floor(max / 2)) corte = corte.slice(0, sp);               // límite de palabra (si la última palabra no es gigante)
  return corte.replace(/[\s,;:.\-–—¿¡(]+$/u, "") + "…";
}
export type EstadoRed = "publicada" | "pendiente" | "enviando" | "revisar" | "preparada" | "sin-conexion" | "sin-destino" | "apagada" | "eliminada" | "libre";
export interface RedDeFicha { /** 401/403: el botón de la ficha dice «Reconectar <red>». */ reconectar?: boolean; red: RedVideo; estado: EstadoRed; etiqueta: string; enlace?: string; puedePublicar: boolean; motivo?: string; registro?: string; cuenta?: string; /** Revisión pendiente de una corrida antigua sin punto de control: se publica «igual» por el camino manual, con el video y el texto de la pieza. */ sinPunto?: boolean }
/** Una revisión pendiente sin punto de control que lleva más de esto guardada ya no lo está esperando: nadie lo va a enlazar. */
export const ESPERA_PUNTO_MS = 120_000;
const sinPuntoViejo = (p: Pick<Publicacion, "estado" | "at"> & { retomable?: boolean }, ahora: number): boolean => p.estado === "pendiente" && !p.retomable && ahora - Date.parse(p.at) > ESPERA_PUNTO_MS;
const EN_CURSO: readonly EstadoPublicacion[] = ["pendiente", "aprobada", "incompleta"];
const ETIQUETAS: Record<EstadoRed, string> = {
  publicada: "Publicada", pendiente: "Pendiente de tu revisión", enviando: "Enviando", revisar: "Revisar el resultado",
  preparada: "Lista para publicación manual", "sin-conexion": "Falta conexión", "sin-destino": "Sin destino en este bot", apagada: "Apagada", eliminada: "Publicada (registro eliminado)", libre: "Sin publicar",
};
/**
 * Estado de una red para una pieza. Un registro sin enviar a esa red deja el botón abierto; una publicación hecha,
 * en curso, incierta o recordada tras eliminarla lo cierra: así no hay doble envío.
 */
export function estadoDeRed<T extends Pick<Publicacion, "id" | "red" | "redElegida" | "estado" | "destinos" | "at"> & { retirada?: boolean; retomable?: boolean; cuentaNombre?: string }>(registros: readonly T[], red: RedVideo, o: { apagada?: boolean; sinDestino?: boolean; enlace?: (p: T) => string | undefined; marcaEliminada?: boolean; /** Reloj (pruebas). */ ahora?: number; /** Conexión de HOY (host). Con ella, un registro «sin-conexion» viejo no cuenta: manda la cuenta actual. */ conexion?: ConexionRed } = {}): RedDeFicha {
  const nombre = NOMBRES_REDES_VIDEO[red];
  const todos = registros.filter(p => !p.retirada && (p.red === nombre || p.redElegida === red)).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  // Un bloqueo «sin-conexion» es una foto de una corrida vieja: no tapa un envío incierto anterior ni dice nada de la cuenta de hoy.
  const propios = todos.filter(p => p.estado !== "sin-conexion");
  const legadoSinConexion = !o.conexion && todos.at(-1)?.estado === "sin-conexion" ? todos.at(-1) : undefined;
  const ahora = o.ahora ?? Date.now(), ofrecida = registros.find(p => !p.retirada && p.estado === "pendiente" && !sinPuntoViejo(p, ahora) && p.destinos?.some(d => d.id === red));
  const hecha = [...propios].reverse().find(p => p.estado === "publicada");
  const ultimo = propios.at(-1);
  const base = (estado: EstadoRed, puedePublicar: boolean, extra: Partial<RedDeFicha> = {}): RedDeFicha => ({ red, estado, etiqueta: ETIQUETAS[estado], puedePublicar, ...extra });
  if (hecha) return base("publicada", false, { registro: hecha.id, enlace: o.enlace?.(hecha), ...(hecha.cuentaNombre ? { etiqueta: `Publicada en ${hecha.cuentaNombre}`, cuenta: hecha.cuentaNombre, motivo: `Ya se publicó en ${nombre} (cuenta «${hecha.cuentaNombre}»).` } : { motivo: "Ya se publicó en esta red." }) });
  if (o.marcaEliminada) return base("eliminada", false, { motivo: "Esta pieza ya se publicó en esta red y se eliminó su registro: no se envía de nuevo." });
  if (o.apagada) return base("apagada", false, { motivo: `${nombre} está apagada para este bot (Destinos activos) o para todos los bots (ajustes de Pradera). Enciéndela para publicar.` });
  if (ofrecida) return base("pendiente", false, { registro: ofrecida.id, motivo: "Ya está en revisión: apruébala en esta ficha." });
  if (ultimo?.estado === "incompleta" && !ultimo.retomable) return base("revisar", false, { registro: ultimo.id, motivo: "El envío quedó a medias y no se puede continuar. Revisa la red y confirma en esta ficha si se publicó o no." });
  if (ultimo && sinPuntoViejo(ultimo, ahora)) return base("libre", true, { registro: ultimo.id, sinPunto: true, etiqueta: "Publicar igual", motivo: `Esta revisión viene de una ejecución antigua del bot que no dejó guardado dónde iba, así que no se puede aprobar aquí. Puedes publicarla igual en ${nombre} con el video y el texto de la pieza.` });
  if (ultimo && EN_CURSO.includes(ultimo.estado)) return base("pendiente", false, { registro: ultimo.id, motivo: ultimo.estado === "aprobada" ? "Se está procesando la aprobación." : ultimo.estado === "incompleta" ? "El envío quedó a medias: continúalo con el botón de abajo." : `Revisa el texto y apruébalo: sale en ${nombre} de inmediato.` });
  if (ultimo?.estado === "publicando") return base("enviando", false, { registro: ultimo.id, motivo: "Se está enviando." });
  if (ultimo?.estado === "error" && (ultimo as { sinSalida?: boolean }).sinSalida) { const rec = !!(ultimo as { reconectar?: boolean }).reconectar; return base("sin-conexion", true, { registro: ultimo.id, reconectar: rec, etiqueta: rec ? "No salió: reconecta la cuenta" : "No salió", motivo: `No salió${rec ? ": hay que reconectar la cuenta (token vencido o sin permiso)" : ""}. ${(ultimo as { motivo?: string }).motivo ?? ""}`.trim() }); }
  if (ultimo?.estado === "error") return base("revisar", false, { registro: ultimo.id, motivo: "El envío quedó con resultado incierto. Revisa la red y confirma en esta ficha si se publicó o no antes de reintentar." });
  if (ultimo?.estado === "preparada") return base("preparada", false, { registro: ultimo.id, motivo: "Ya está preparada para publicarla a mano." });
  if (o.sinDestino) return base("sin-destino", false, { motivo: `Este bot no tiene un destino de ${nombre}: agrégalo en su plantilla o en Destinos activos.` });
  if (o.conexion?.estado === "falta") return base("sin-conexion", true, { cuenta: o.conexion.cuenta, motivo: o.conexion.motivo ?? "Falta la conexión de esta red. Configúrala y vuelve a publicar." });
  if (legadoSinConexion) return base("sin-conexion", true, { registro: legadoSinConexion.id, motivo: "Falta la conexión de esta red. Configúrala y vuelve a publicar." });
  if (o.conexion?.estado === "lista") return base("libre", true, { etiqueta: "Listo para publicar", cuenta: o.conexion.cuenta });
  return base("libre", true);
}
/**
 * ¿Este registro cuenta para el doble envío a esa cuenta? Clave = bot + red + huella + cuenta. Comodín en ambos sentidos:
 * un registro sin cuenta (viejo) bloquea cualquier cuenta, y una consulta sin cuenta conocida mira todos los registros de la red.
 * Varias cuentas (las de la marca en esa red) = cualquiera de ellas.
 */
export const mismaCuenta = (p: Pick<Publicacion, "cuentaId">, cuenta?: string | readonly string[]): boolean => {
  const cuentas = typeof cuenta === "string" ? [cuenta] : cuenta ?? [];
  return !p.cuentaId || !cuentas.length || cuentas.includes(p.cuentaId);
};
/** Identidad del conjunto ordenado mostrado en la bandeja. */
export function huellaImagenes(medios: readonly MedioPublicacion[]): string | undefined {
  const imagenes = medios.filter(m => m.tipo === "imagen");
  if (imagenes.length < 2 || imagenes.some(m => !m.hash)) return undefined;
  return "imagenes:" + imagenes.map(m => m.hash).join(":");
}

export function coincideMedio(medios: readonly MedioPublicacion[], hash: string): boolean {
  const conjunto = huellaImagenes(medios);
  return conjunto ? conjunto === hash : medios.some(m => m.hash === hash);
}

/** ¿Esta pieza ya salió a esa red (y a esa cuenta)? Mira todos los registros del bot y las marcas de lo eliminado (huella del video + red + cuenta). */
export function yaPublicadaEn(items: readonly Pick<Publicacion, "botId" | "red" | "redElegida" | "estado" | "medios" | "eliminada" | "cuentaId">[], botId: string, red: RedVideo, hash: string, cuentaId?: string | readonly string[]): boolean {
  return items.some(p => p.botId === botId && (p.red === NOMBRES_REDES_VIDEO[red] || p.redElegida === red) && p.estado === "publicada" && coincideMedio(p.medios, hash) && mismaCuenta(p, cuentaId));
}
/** ¿Esta pieza ya salió a esa red (y a esa cuenta) y se eliminó su registro? Solo mira las marcas mínimas que deja una `publicada` eliminada. */
export const marcaEliminadaEn = (items: readonly Pick<Publicacion, "botId" | "red" | "redElegida" | "estado" | "medios" | "eliminada" | "cuentaId">[], botId: string, red: RedVideo, hash: string, cuentaId?: string | readonly string[]): boolean =>
  yaPublicadaEn(items.filter(p => p.eliminada), botId, red, hash, cuentaId);
/** Los ids de las publicaciones son UUID: es la única forma que se acepta para armar la ruta de su carpeta. */
export const esIdPublicacion = (id: unknown): id is string => typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
/** Cuadro de confirmación de «Publicar en una red»: dice qué se envía (el video de esta pieza, sin suponer que fue aprobado) y a qué cuenta. */
export function textoPublicarEn(o: { red: RedVideo; pieza: string; bot: string; cuenta?: string; texto?: string; /** La pieza espera ajustes del juez: se publica tal como está, por decisión de la persona. */ observada?: boolean; /** 0.37.13 «Publicar de nuevo»: la pieza YA está publicada en esa red; esto crea una segunda publicación. */ duplicado?: boolean }): { mensaje: string; detalle: string } {
  const nombre = NOMBRES_REDES_VIDEO[o.red], texto = o.texto?.trim();
  return {
    mensaje: o.duplicado ? `Vas a publicar OTRA VEZ en ${nombre}: queda duplicada` : `Vas a publicar de verdad en ${nombre}`,
    detalle: `Pieza: «${o.pieza}» (${o.bot}).${String.fromCharCode(10)}${o.duplicado ? `Esta pieza ya está publicada en ${nombre}: esto crea una SEGUNDA publicación (la primera no se toca).${String.fromCharCode(10)}` : ""}Se envía el video de esta pieza ${o.cuenta ? `a la cuenta «${o.cuenta}» de ${nombre}` : `a la cuenta de ${nombre} que tiene el bot en su plantilla`}. Esto sale a la red de inmediato.${o.observada ? `${String.fromCharCode(10)}El juez dejó observaciones sobre esta pieza; la publicas tal como está, por decisión tuya.` : ""}${texto ? `${String.fromCharCode(10, 10)}Texto: ${texto.length > 280 ? texto.slice(0, 280) + "…" : texto}` : ""}`,
  };
}

/** Cuadro de «Aceptar y publicar igual»: lo que promete es lo que hace el motor (ctx.revisionPorCanal): cada canal queda pendiente de aprobación por canal, sea cual sea el modo del bot. */
export const TEXTO_ACEPTAR_PIEZA = {
  mensaje: "¿Publicar esta pieza con las observaciones del juez?",
  detalle: "Se agotaron las correcciones automáticas. El flujo del bot sigue y cada canal queda pendiente de tu aprobación, uno por uno, aunque el bot esté en modo «directo»: nada sale sin que lo apruebes.",
  boton: "Aceptar y seguir",
} as const;

/** Privacidad de un video de TikTok: los valores que acepta la API (`privacy_level`). TikTok exige que la elija la persona; aquí se elige UNA vez por bot (variable TIKTOK_PRIVACIDAD) y el envío usa esa. */
export const PRIVACIDAD_TIKTOK = [
  { id: "PUBLIC_TO_EVERYONE", etiqueta: "Todos pueden verlo" },
  { id: "MUTUAL_FOLLOW_FRIENDS", etiqueta: "Solo amigos (se siguen entre sí)" },
  { id: "FOLLOWER_OF_CREATOR", etiqueta: "Solo mis seguidores" },
  { id: "SELF_ONLY", etiqueta: "Solo yo (privado)" },
] as const;
/** Las opciones de privacidad que TikTok devolvió para la cuenta (`privacy_level_options`), en su orden y con etiqueta en español; un valor que no conocemos se muestra tal cual. */
export const opcionesPrivacidadTikTok = (ids: readonly string[]): Array<{ id: string; etiqueta: string }> => [...new Set(ids)].map(id => ({ id, etiqueta: PRIVACIDAD_TIKTOK.find(x => x.id === id)?.etiqueta ?? id }));
export const esPrivacidadTikTok = (v: unknown): v is (typeof PRIVACIDAD_TIKTOK)[number]["id"] => PRIVACIDAD_TIKTOK.some(x => x.id === v);
/** ¿Este motivo de una red bloqueada es la falta de privacidad de TikTok? (la ficha ofrece elegirla ahí mismo). */
export const faltaPrivacidadTikTok = (motivo: string | undefined) => /privacidad de TikTok|quién puede ver el video en TikTok|privacidad devuelta por TikTok/i.test(motivo ?? "");
/** Lo que se le dice a la persona cuando el bot no pudo guardar dónde iba (antes: «punto de control»). Las revisiones ya guardadas pueden traer el texto viejo: `esMotivoSinPunto` reconoce los dos. */
export const MOTIVO_SIN_PUNTO = "El bot no pudo guardar dónde iba. Revisa su ejecución antes de continuar.";
export const esMotivoSinPunto = (m: string | undefined) => /^(No se pudo guardar el punto|El bot no pudo guardar dónde iba)/.test(m ?? "");
