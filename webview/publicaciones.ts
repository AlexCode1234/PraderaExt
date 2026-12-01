import { NOMBRES_REDES_VIDEO, esMotivoSinPunto, PREFIJO_CUPO, opcionesPrivacidadTikTok, MAX_TITULO_YOUTUBE, tituloYoutube, esIdCupo, faltaPrivacidadTikTok, estadoDeRed, puedeEliminar, textoDeCanal, type ConexionRed, type CupoVista, type DestinosBot, type EstadoRed, type PublicacionVista, type RedDeFicha, type RedVideo } from "../src/publicaciones";
import { LOTE_MAXIMO, redesDeRegistros, rotuloCupo, textoCupo } from "../src/publicacionesUnificada";
import { RACHA_MINIMA, autoDe, ofreceAuto, rachaDe, type EstadoConfianza } from "../src/confianza";
import type { AgendaVista, FilaAgenda } from "../src/cadencia";
import { agruparPublicaciones, botsConPendientes, canalesPublicados, edadTexto, enlacePublicacion, estadoFicha, estadoJuez, estados, estadoCorto, estadoPorRed, estadoRegistro, estadoTarjeta, fallasDelJuez, fechaEspera, fechaReferencia, filasPorDia, filtrarFichas, marcaYCuenta, origenTexto, pideAutorizacion, quienSolto, rotuloDia, type EstadoFicha, type EstadoPorRed, type FechaFiltro, type FichaPublicacion, type FiltroFichas, type VistaFichas } from "./fichaPublicacion";
import { esc } from "./praderas";
import { alcanceHtml, cablearAlcance } from "./alcance";
import type { Alcance } from "../src/praderas";

/**
 * PUBLICACIONES — PANTALLA ÚNICA (2026-11-28, el autor: «yo quiero poder entrar a publicaciones, ver qué praderas piden mi autorización o qué han publicado, revisar qué
 * publicaron y tener todas las opciones»). Una sola lista y una sola ficha para las piezas de la bandeja y las de la cola de cupos (el host las une en
 * src/publicacionesUnificada.ts). Arriba: pestañas «Por autorizar / Publicadas / Todas» y un solo juego de buscador y filtros, que se conservan al cambiar de pestaña.
 * Izquierda: resumen por pradera y por bot (con la racha de confianza y los cupos de hoy) y la lista. Derecha: la ficha. Un solo scroll por zona.
 * Sin alert(): las confirmaciones reales las pide el host con el cuadro modal del IDE.
 */
type Pista=Pick<HTMLMediaElement,"currentTime"|"playbackRate"|"paused"|"muted"|"play"|"pause"|"addEventListener"|"removeEventListener">;
/** El IDE no decodifica AAC: imagen y WAV de escucha comparten transporte y posición. */
export function sincronizarAudioRevision(v:Pista,a:Pista){
  v.muted=true;
  const seek=()=>{if(Math.abs(a.currentTime-v.currentTime)>.15)a.currentTime=v.currentTime;};
  const play=()=>{seek();a.playbackRate=v.playbackRate;void a.play().catch(()=>undefined);};
  const pause=()=>a.pause(),rate=()=>{a.playbackRate=v.playbackRate;};
  const audioPlay=()=>{if(v.paused)void v.play().catch(()=>undefined);},audioPause=()=>{if(!v.paused)v.pause();};
  const audioSeek=()=>{if(Math.abs(a.currentTime-v.currentTime)>.15)v.currentTime=a.currentTime;};
  const handlers:Array<[Pista,string,()=>void]>=[[v,"play",play],[v,"pause",pause],[v,"seeking",seek],[v,"ratechange",rate],[v,"ended",pause],[a,"play",audioPlay],[a,"pause",audioPause],[a,"seeking",audioSeek]];
  handlers.forEach(([e,k,f])=>e.addEventListener(k,f));if(!v.paused)play();
  return ()=>{a.pause();handlers.forEach(([e,k,f])=>e.removeEventListener(k,f));};
}

/** Medio grande de la pieza (video o imagen). Una pieza de la cola de cupos no tiene pista de escucha aparte: su video suena tal cual. */
function mediosHtml(p: PublicacionVista) {
  const conPista = !esIdCupo(p.id);
  const visibles = p.medios.filter(m => m.tipo !== "subtitulos").length, varios = visibles > 1;
  // una pieza puede traer N imágenes o N videos: se recorren de uno en uno (flechas y miniaturas); con un solo medio nada cambia
  let n = 0;
  const figuras = p.medios.map((m,i) => { const idx = m.tipo === "subtitulos" ? -1 : n++; return `<figure${varios && idx > 0 ? " hidden" : ""} data-pub-medio="${idx}">${m.tipo === "subtitulos"
    ? `<details class="pub-detail"><summary>Subtítulos del video</summary><pre>${esc(m.texto)}</pre></details>`
    : !m.src ? "<p class=\"pb-sin-media\">No se pudo cargar la vista previa.</p>"
    : m.tipo === "video" ? conPista ? `<video controls playsinline preload="metadata" data-pub-video="${i}" src="${esc(m.src)}" aria-label="Video de ${esc(p.bot)}"></video><div class="pub-audio"><span data-audio-status="${i}">Preparando la pista de escucha local…</span><audio data-pub-audio="${i}" controls preload="metadata" hidden aria-label="Audio del video de ${esc(p.bot)}"></audio></div>`
      : `<video controls playsinline preload="metadata" src="${esc(m.src)}" aria-label="Video de ${esc(p.bot)}"></video>`
    : `<img src="${esc(m.src)}" alt="Imagen ${i+1} de la publicación de ${esc(p.bot)}" loading="lazy">`}
    ${varios && m.tipo !== "subtitulos" ? `<figcaption>${m.tipo === "video" ? "Video" : "Imagen"} ${idx + 1} de ${visibles}</figcaption>` : ""}</figure>`; }).join("");
  const nav = varios ? `<div class="pub-medios-nav" role="group" aria-label="Medios de la pieza"><button type="button" class="btn sm" data-pub-medio-nav="-1" aria-label="Medio anterior">←</button><span role="status" aria-live="polite" data-pub-medio-pos>1 de ${visibles}</span><button type="button" class="btn sm" data-pub-medio-nav="1" aria-label="Medio siguiente">→</button></div>` : "";
  return `<div class="pub-media"${varios ? ` data-pub-medios="${visibles}"` : ""}>${figuras}${nav}</div>`;
}

// ---------------------------------------------------------------- logos de los canales (SVG inline, sin red externa)
const LOGOS: Record<RedVideo, string> = {
  linkedin: '<rect x="2" y="2" width="20" height="20" rx="4.5" fill="currentColor"/><rect x="5.6" y="9.6" width="2.9" height="8.6" fill="var(--logo-fondo)"/><circle cx="7.05" cy="6.6" r="1.7" fill="var(--logo-fondo)"/><path d="M10.6 9.6h2.8v1.3c.5-.9 1.6-1.5 3-1.5 2.5 0 3.4 1.6 3.4 4.2v4.6h-2.9v-4.1c0-1.2-.3-2.2-1.6-2.2s-1.8 1-1.8 2.2v4.1h-2.9z" fill="var(--logo-fondo)"/>',
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5.2" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="12" cy="12" r="4.1" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="17.3" cy="6.8" r="1.35" fill="currentColor"/>',
  tiktok: '<path d="M14.2 2.5h3.1c.3 2.2 1.7 3.7 3.9 4v3.1c-1.5 0-2.8-.4-3.9-1.1v6.6a5.8 5.8 0 1 1-5.8-5.8c.3 0 .6 0 .9.1v3.2a2.7 2.7 0 1 0 1.8 2.5z" fill="currentColor"/>',
  youtube: '<rect x="1.8" y="5" width="20.4" height="14" rx="4.2" fill="currentColor"/><path d="M10 8.7v6.6l5.6-3.3z" fill="var(--logo-fondo)"/>',
  threads: '<path d="M16.6 11.2c-.1-.1-.2-.1-.3-.2-.2-3-1.8-4.7-4.6-4.7-1.7 0-3.1.7-4 2l1.6 1.1c.6-1 1.6-1.2 2.4-1.2 1 0 1.7.3 2.2.9.3.4.6 1 .7 1.7-.8-.1-1.6-.2-2.5-.1-2.5.1-4.1 1.6-4 3.6.1 1 .6 1.9 1.4 2.4.7.5 1.6.7 2.6.6 1.3-.1 2.3-.6 3-1.4.5-.6.9-1.5 1-2.5.6.4 1.1.9 1.3 1.5.4 1 .4 2.7-1 4.1-1.2 1.2-2.7 1.8-4.9 1.8-2.5 0-4.3-.8-5.5-2.3-1.1-1.4-1.7-3.5-1.7-6.1s.6-4.7 1.7-6.1C7.1 4.8 8.9 4 11.4 4c2.5 0 4.4.8 5.6 2.3.6.8 1.1 1.7 1.4 2.8l1.9-.5c-.4-1.4-1-2.6-1.8-3.6C17 3 14.6 2 11.4 2c-3.1 0-5.5 1-7.1 3C2.8 6.8 2.1 9.3 2.1 12.4s.7 5.6 2.2 7.4c1.6 2 4 3 7.1 3 2.8 0 4.7-.7 6.3-2.3 2.1-2.1 2-4.7 1.3-6.3-.5-1.2-1.4-2.1-2.4-2.9zm-4.4 4.6c-1.1.1-2.2-.4-2.3-1.3 0-.7.5-1.5 2.2-1.6h.6c.6 0 1.2.1 1.8.2-.2 2.3-1.3 2.6-2.3 2.7z" fill="currentColor"/>',
  facebook: '<circle cx="12" cy="12" r="10.2" fill="currentColor"/><path d="M13.3 21.9v-7.2h2.4l.4-2.9h-2.8V10c0-.8.3-1.4 1.4-1.4h1.5V6c-.3 0-1.2-.1-2.2-.1-2.2 0-3.6 1.3-3.6 3.7v2.2H8v2.9h2.4v7.2z" fill="var(--logo-fondo)"/>',
};
export const logoCanal = (red: RedVideo, cls = "pub-logo") => `<svg class="${cls} pub-logo-${red}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${LOGOS[red]}</svg>`;

/** Orden de los canales (pedido del autor): LinkedIn, Instagram, TikTok, YouTube, Threads, Facebook. */
export const ORDEN_REDES: RedVideo[] = ["linkedin", "instagram", "tiktok", "youtube", "threads", "facebook"];
export interface ContextoFicha {
  apagadas?: DestinosBot;
  /** Redes con destino en la plantilla de este bot; sin dato no se filtra. */
  redesBot?: RedVideo[];
  marcas?: { botId: string; red: string; hashes: string[] }[];
  /** Conexión de HOY de cada red (host). Sin dato, un registro «sin-conexion» se muestra como antes. */
  conexiones?: Partial<Record<RedVideo, ConexionRed>>;
  /** Racha y modo automático por bot y canal (src/confianza.ts). */
  confianza?: EstadoConfianza;
  /** Estado del envío en curso o recién terminado de esta pieza (lo guarda la pantalla): pinta cada canal con «Enviando…», «Publicada» o «No salió». */
  envio?: EnvioFicha;
}
/** Marca corta de estado bajo cada logo (texto: el estado no se comunica solo con color). */
const MARCA: Record<EstadoRed, string> = { publicada: "Publicada", libre: "Listo", pendiente: "En revisión", enviando: "Enviando…", revisar: "Revisar", preparada: "Manual", "sin-conexion": "Falta conexión", apagada: "Apagado", "sin-destino": "Sin destino", eliminada: "Publicada" };
const MARCA_CUPO: Record<CupoVista["estado"], string> = { "por-aprobar": "Por aprobar", aprobada: "En cola", enviando: "Enviando", fallida: "Falló" };

export interface CanalFicha {
  red: RedVideo; nombre: string; e: RedDeFicha;
  /** Registro con el video que se envía a mano («Publicar en …»). */
  fuente?: PublicacionVista;
  /** La pieza espera en la cola de cupos de esta red (pantalla única): su estado y su registro («cupo:<id>»). */
  cupo?: CupoVista;
  /** Registro de esta red con decisión pendiente o resultado por comprobar (o el de la cola de cupos). */
  registro?: PublicacionVista;
  /** Entregas de esta red (una por cuenta). */
  entregas: PublicacionVista[];
  texto: string; editable: boolean;
  /** Por qué no se puede publicar a mano desde aquí: la pieza no tiene video (o imagen) que enviar. Una pieza con observaciones del juez SÍ se puede publicar (ver `observada`). */
  bloqueo?: string;
  /** La pieza espera ajustes del juez: se puede publicar «tal como está» por decisión de la persona (el juez aconseja, tú decides). */
  observada?: boolean;
}
const destinoApagadoEn = (d: DestinosBot | undefined, red: RedVideo) => d?.[red] === false;
const esDeRed = (p: PublicacionVista, red: RedVideo) => p.red === NOMBRES_REDES_VIDEO[red] || p.redElegida === red;
const motivoCupo = (c: CupoVista, nombre: string, tipo: string) => c.estado === "por-aprobar"
  ? c.sinCupo ? `Este bot ya no tiene cupos en ${nombre}: al aprobarla se publica de inmediato, con confirmación.` : `Sale solo lo que apruebes: revisa ${tipo} y el texto. Al aprobarla sale en su ${rotuloCupo(c)}${c.hasta ? ` (se envía hasta las ${c.hasta})` : ""}.`
  : c.estado === "aprobada" ? `${textoCupo(c)}. Hasta entonces puedes publicarla ahora o sacarla de la cola.`
  : c.estado === "fallida" ? `${c.motivo ?? "El envío falló"}. Revisa la red antes de volver a ponerla en la cola.` : "Se está enviando ahora.";

/** Los canales de difusión de la ficha con su estado de HOY. Fuente única de lo que pinta la ficha y de «Aceptar y publicar en todos». */
export function canalesDeFicha(f: FichaPublicacion, c: ContextoFicha = {}): CanalFicha[] {
  const rev = f.revisiones.at(-1);
  // el video que se envía a mano es el de la bandeja (las copias de la cola de cupos solo salen por la cola)
  const conVideo = (p: PublicacionVista) => p.medios.some(m => m.tipo === "video" && m.hash);
  const fuente = [...f.registros].reverse().find(p => !p.cupo && conVideo(p) && !["ajustes", "sin-conexion"].includes(p.estado))
    // 0.37.7: una pieza en ajustes también se publica «tal como está»: el video del dictamen es el que sale (el juez aconseja; la persona decide)
    ?? (rev?.estado === "ajustes" && conVideo(rev) ? rev : undefined);
  const hash = fuente?.medios.find(m => m.tipo === "video" && m.hash)?.hash;
  const observada = rev?.estado === "ajustes" && !!fuente;
  const bloqueo = !fuente ? "Esta pieza no tiene un video guardado para publicar desde aquí (es solo texto o su video no se guardó). Puedes rechazarla, o pedirle al bot que la rehaga con «Pedir un cambio»." : undefined;
  return ORDEN_REDES.map(red => {
    const nombre = NOMBRES_REDES_VIDEO[red];
    const e0 = estadoDeRed(f.registros, red, {
      apagada: destinoApagadoEn(c.apagadas, red), sinDestino: !!c.redesBot && !c.redesBot.includes(red) && !f.registros.some(p => p.cupo?.red === red), enlace: enlacePublicacion,
      marcaEliminada: !!hash && !!c.marcas?.some(m => m.botId === fuente!.botId && (m.red === red || m.red === nombre) && m.hashes.includes(hash)),
      conexion: c.conexiones?.[red],
    });
    // pantalla única: si la pieza espera en la cola de cupos de esta red, el canal dice su estado de cupo («Espera tu aprobación · cupo 08:30»)
    const cupoReg = ["publicada", "eliminada", "apagada"].includes(e0.estado) ? undefined : [...f.registros].reverse().find(p => p.cupo?.red === red);
    const cupo = cupoReg?.cupo;
    const tipo = cupoReg?.medios.some(m => m.tipo === "video") ? "el video" : cupoReg?.medios.some(m => m.tipo === "imagen") ? "la imagen" : "el post";
    const e: RedDeFicha = cupo ? { ...e0, estado: cupo.estado === "fallida" ? "revisar" : cupo.estado === "enviando" ? "enviando" : "pendiente", etiqueta: textoCupo(cupo), motivo: motivoCupo(cupo, nombre, tipo), registro: cupoReg!.id, puedePublicar: false } : e0;
    const registro = cupoReg ?? (e.registro ? f.registros.find(p => p.id === e.registro) : undefined);
    const entregas = f.entregas.filter(p => esDeRed(p, red) && p.estado !== "sin-conexion" && !p.cupo);
    const enRevision = registro && !registro.cupo && ["pendiente", "incompleta"].includes(registro.estado) ? registro : undefined;
    // UNA función para el texto de un canal (src/publicaciones.ts): la misma que usa el envío del motor y el cuadro de confirmación
    const texto = cupoReg ? cupoReg.texto : textoDeCanal(enRevision ?? fuente ?? { texto: "" }, red, f.registros.filter(p => esDeRed(p, red) && !p.cupo));
    // Se edita lo que sale por envío manual y el texto de una pieza de la cola que espera tu aprobación (sale con el texto que apruebes).
    const editable = cupo ? cupo.estado === "por-aprobar" : !!fuente && !bloqueo && (e.estado === "libre" || e.estado === "sin-conexion");
    return { red, nombre, e, fuente, registro, entregas, texto, editable, ...(bloqueo ? { bloqueo } : {}), ...(observada ? { observada } : {}), ...(cupo ? { cupo } : {}) };
  });
}

/** Qué pasa AHORA en un canal de la ficha, por red: se está enviando, ya salió (con su enlace) o no salió (con el motivo). Sin dato = el estado de siempre. */
export interface VivoRed { fase: "enviando" | "publicada" | "fallo"; motivo?: string; enlace?: string }
export function vivoDeCanal(k: Pick<CanalFicha, "red" | "e" | "registro" | "cupo">, envio?: EnvioFicha): VivoRed | undefined {
  if (k.e.estado === "publicada" || k.e.estado === "eliminada") return { fase: "publicada", ...(k.e.enlace ? { enlace: k.e.enlace } : {}) };
  const res = envio?.resultado?.resultados.find(x => x.red === k.red);
  const enCurso = k.e.estado === "enviando" || k.registro?.estado === "aprobada" || k.registro?.estado === "publicando" || k.cupo?.estado === "enviando"
    || (envio?.fase === "enviando" && envio.pasos.some(p => p.red === k.red && p.via !== "cupo"));
  if (enCurso) return { fase: "enviando" };
  if (res && (res.estado === "fallido" || res.estado === "omitido")) return { fase: "fallo", motivo: res.motivo || "No salió." };
  if (res?.estado === "publicado") return { fase: "publicada" };
  // tras recargar el panel: la revisión que volvió a «pendiente» con un motivo es un envío que no salió
  if (k.cupo?.estado === "fallida") return { fase: "fallo", motivo: k.cupo.motivo ?? "El envío falló." };
  if (k.registro?.estado === "pendiente" && !k.cupo && k.registro.motivo && !esMotivoSinPunto(k.registro.motivo)) return { fase: "fallo", motivo: k.registro.motivo };
  return undefined;
}
const MARCA_VIVA: Record<VivoRed["fase"], string> = { enviando: "Enviando…", publicada: "Publicada", fallo: "No salió" };

export interface PasoPublicarTodos { id: string; red: RedVideo; via: "aprobar" | "directo" | "cupo" }
/**
 * «Aceptar y publicar en todos»: los canales listos y sin publicar. Una revisión pendiente lista se aprueba (el bot sigue desde donde iba); una pieza de la cola de cupos
 * se aprueba para su cupo (la cadencia se respeta); un canal libre sale por envío manual. Lo demás se informa y no bloquea.
 */
export function planPublicarTodos(canales: readonly CanalFicha[]): { pasos: PasoPublicarTodos[]; fuera: { red: RedVideo; motivo: string }[] } {
  const pasos: PasoPublicarTodos[] = [], fuera: { red: RedVideo; motivo: string }[] = [];
  for (const k of canales) {
    if (k.e.estado === "publicada" || k.e.estado === "eliminada" || k.e.estado === "sin-destino") continue;
    if (k.cupo) {
      if (k.cupo.estado === "por-aprobar") pasos.push({ id: k.registro!.id, red: k.red, via: "cupo" });
      else if (k.cupo.estado === "fallida") fuera.push({ red: k.red, motivo: k.e.motivo ?? k.e.etiqueta });
      continue;                                                                // aprobada o enviando: ya sale por su cupo
    }
    // Una revisión pendiente lista se aprueba aunque no lleve video (post con enlace o imágenes); el envío manual sí exige el video de la pieza.
    if (k.e.estado === "pendiente" && k.registro?.estado === "pendiente" && k.registro.retomable) pasos.push({ id: k.registro.id, red: k.red, via: "aprobar" });
    else if (k.bloqueo) fuera.push({ red: k.red, motivo: k.bloqueo });
    else if (k.observada) fuera.push({ red: k.red, motivo: "El juez dejó observaciones: decide pieza por pieza (abre el canal y usa «Publicar en " + k.nombre + "»)." });
    else if (k.e.estado === "libre" && k.fuente) pasos.push({ id: k.fuente.id, red: k.red, via: "directo" });
    else fuera.push({ red: k.red, motivo: k.e.motivo ?? k.e.etiqueta });
  }
  // Primero las aprobaciones (retoman el bot); luego las de la cola y los envíos manuales.
  const orden = { aprobar: 0, cupo: 1, directo: 2 } as const;
  pasos.sort((a, b) => orden[a.via] - orden[b.via]);
  return { pasos, fuera };
}

// ---------------------------------------------------------------- envío desde la ficha (confirmar dentro, enviando, resultado por canal)
export interface EnvioFicha { fase: "confirmar" | "enviando" | "listo"; pasos: PasoPublicarTodos[]; fuera: { red: RedVideo; motivo: string }[]; resultado?: { titulo?: string; mensaje: string; nivel: "info" | "warn" | "error"; resultados: Array<{ red: RedVideo; estado: "publicado" | "en-cupo" | "fallido" | "omitido"; motivo?: string }> } }
const nombresDe = (rs: readonly RedVideo[]) => rs.map(r => NOMBRES_REDES_VIDEO[r]).join(", ");
/**
 * Lo que la ficha muestra ENCIMA de todo mientras se publica: la confirmación (con cancelación visible), «Enviando a …» con indicador y, al terminar, qué pasó en CADA canal
 * (con el motivo exacto y qué hacer). Nunca un botón que no dice qué pasó. `enlaces` = enlace de lo publicado por red (de los registros ya actualizados).
 */
export function envioHtml(e: EnvioFicha, enlaces: Partial<Record<RedVideo, string>> = {}): string {
  const redes = e.pasos.filter(p => p.via !== "cupo").map(p => p.red);
  if (e.fase === "confirmar") return `<section class="pub-envio pub-envio-confirma" role="alertdialog" aria-labelledby="pubEnvTit" aria-describedby="pubEnvTxt">
    <h3 id="pubEnvTit">Confirma antes de publicar</h3>
    <p id="pubEnvTxt">Esto publica de verdad ${redes.length ? `en ${esc(nombresDe(redes))}` : "esta pieza"} y sale a las redes de inmediato.${e.pasos.some(p => p.via === "cupo") ? " Lo que espera su cupo queda aprobado para su hora." : ""}</p>
    <div class="pub-botones"><button class="btn pri" data-envio-ok>Confirmar: publicar de verdad ${redes.length ? `en ${esc(nombresDe(redes))}` : ""}</button><button class="btn" data-envio-cancel>Cancelar</button></div></section>`;
  if (e.fase === "enviando") return `<section class="pub-envio pub-envio-curso pub-envio-compacto" role="status" aria-live="polite"><div class="pub-envio-fila"><h3><span class="pub-spin" aria-hidden="true"></span> Enviando…</h3>
    <ul class="pub-envio-lista">${e.pasos.map(p => `<li>${p.via === "cupo" ? `Aprobando ${esc(NOMBRES_REDES_VIDEO[p.red])} para su cupo` : esc(NOMBRES_REDES_VIDEO[p.red])}</li>`).join("")}</ul></div>
    <p class="pub-red-motivo">Subir el video puede tardar un minuto. Aquí aparece qué pasó en cada canal.</p></section>`;
  const r = e.resultado, malo = r?.nivel === "error" || r?.resultados.some(x => x.estado === "fallido" || x.estado === "omitido");
  const linea = (x: NonNullable<EnvioFicha["resultado"]>["resultados"][number]) => {
    const n = esc(NOMBRES_REDES_VIDEO[x.red]), m = esc((x.motivo ?? "").replace(/\.$/, ""));
    if (x.estado === "publicado") return `<li class="pub-ok">Publicada en ${n}${enlaces[x.red] ? ` · <a href="${esc(enlaces[x.red]!)}">ver publicación</a>` : ""}</li>`;
    if (x.estado === "en-cupo") return `<li class="pub-ok">${n}: aprobada para su cupo${m ? ` (${m})` : ""}</li>`;
    return `<li class="pub-mal">No salió en ${n}${m ? `: ${m}` : ""}</li>`;
  };
  // Compacta (2026-12-01): una fila con el resultado por canal y «Entendido»; lo que no salió agrega UNA línea de qué hacer. No repite el mensaje del host cuando todo salió.
  return `<section class="pub-envio pub-envio-compacto ${malo ? "pub-envio-mal" : "pub-envio-ok"}" role="${malo ? "alert" : "status"}"><div class="pub-envio-fila"><h3>${malo ? "No todo salió" : "Listo"}</h3>
    ${r?.resultados.length ? `<ul class="pub-envio-lista">${r.resultados.map(linea).join("")}</ul>` : ""}<button class="btn sm" data-envio-cerrar aria-label="Cerrar este aviso">Entendido</button></div>
    ${malo ? `<p>${r?.resultados.length ? "Qué hacer: abre ese canal en la ficha y usa «Publicar igual». El detalle también queda en el registro de Pradera (líneas [publicaciones])." : esc(r?.mensaje ?? "")}</p>` : ""}</section>`;
}

// ---------------------------------------------------------------- ficha
/** Resultado incierto sin camino para continuar: la persona mira la red y dice qué pasó. */
function revisadaBotones(p: PublicacionVista) {
  const id = esc(p.id), red = esc(p.red);
  return `<button class="btn" data-pub-was-sent="${id}" aria-label="Revisé la red: sí se publicó en ${red}">Revisé la red: sí se publicó</button>
    <button class="btn" data-pub-not-sent="${id}" aria-label="Revisé la red: no se publicó en ${red}">Revisé la red: no se publicó</button>`;
}
/** 0.37.7: quitar un registro es lo menos frecuente y lo más confuso al lado de «Aprobar»: vive en un menú «⋯», con lo que hace dicho en claro. El host pide confirmación antes de borrar. */
const eliminarBoton = (p: PublicacionVista) => !p.cupo && puedeEliminar(p).ok ? `<details class="pub-mas"><summary aria-label="Más opciones del registro de ${esc(p.red)}${marcaYCuenta(p) ? ` (${esc(marcaYCuenta(p))})` : ""}" title="Más opciones">⋯</summary>
    <div class="pub-mas-cuerpo"><small id="pubDelNota-${esc(p.id)}">Quita esta revisión de la bandeja. No borra el video ni lo ya publicado; pide confirmación.</small>
    <button class="btn sm danger" data-pub-del="${esc(p.id)}" aria-describedby="pubDelNota-${esc(p.id)}" aria-label="Quitar de la bandeja el registro de ${esc(p.red)}${marcaYCuenta(p) ? ` (${esc(marcaYCuenta(p))})` : ""}">Quitar de la bandeja…</button></div></details>` : "";

/** Contador de correcciones del juez de la pieza (lo calcula el host): el del registro más reciente que lo traiga. */
export const cicloDeFicha = (f: FichaPublicacion): NonNullable<PublicacionVista["ciclo"]> | undefined => [...f.registros].reverse().find(p => p.ciclo)?.ciclo;
const ESTADO_CICLO: Record<NonNullable<PublicacionVista["ciclo"]>["estado"], string> = { corrigiendo: "en corrección", limpia: "sin observaciones del juez", "necesita-revision": "necesita tu revisión", aceptada: "aceptada por ti con observaciones", rechazada: "rechazada por ti" };
/** «Vuelta 2 de 4 del juez · necesita tu revisión · gasto US$ 0,12»: el indicador de la ficha (texto, no solo color). */
export function indicadorCorreccion(c: NonNullable<PublicacionVista["ciclo"]> | undefined): string {
  if (!c || (!c.usadas && c.estado !== "necesita-revision")) return "";
  const extra = [c.corriendo ? "corrección en curso" : c.enCola ? "en cola: parte cuando el bot termine" : ESTADO_CICLO[c.estado], c.gastoUsd !== undefined ? `gasto de correcciones US$ ${c.gastoUsd.toFixed(2).replace(".", ",")}` : ""].filter(Boolean);
  return `<p class="pub-correccion${c.estado === "necesita-revision" ? " pub-correccion-agotada" : ""}" role="status" data-pub-correccion>Vuelta ${c.usadas} de ${c.max} del juez · ${esc(extra.join(" · "))}</p>`;
}
/** «Sin revisión visual»: el juez no pudo ver el video. Va destacado: sus observaciones no cubren lo que se ve en pantalla. */
const SIN_VISION = /sin revisi[oó]n visual/i;
const sinVisionHtml = (textos: ReadonlyArray<string | undefined>) => textos.some(t => SIN_VISION.test(t ?? ""))
  ? `<p class="pub-sin-vision" role="alert"><b>Sin revisión visual.</b> El juez no pudo ver el video (ninguna conexión con visión respondió): sus observaciones no cubren lo que se ve en pantalla. Míralo tú antes de aprobar; en modo automático esta pieza no sale sola.</p>` : "";

/** Ids de la pieza que «Rechazar» deja sin publicar: revisiones pendientes de la bandeja y lo que espera en la cola de cupos. */
const idsRechazables = (f: FichaPublicacion) => f.registros.filter(p => p.cupo ? p.cupo.estado !== "enviando" : p.estado === "pendiente").map(p => p.id);
/** Lo que manda «Rechazar» (el de la ficha y el del lote): lo rechazable o, si la pieza agotó sus vueltas con el juez, su revisión. Vacío = no hay qué rechazar. */
export function idsParaRechazar(f: FichaPublicacion): string[] {
  const r = idsRechazables(f), rev = f.revisiones.at(-1);
  return r.length ? r : rev?.estado === "ajustes" ? [rev.id] : [];   // 2026-11-30: una pieza en ajustes SIEMPRE se puede rechazar (antes solo si el juez agotó sus vueltas)
}
/** Dictamen del juez en claro (2026-11-30): qué salió mal, qué hizo en cada vuelta y qué quedó pendiente. El juez aconseja; la decisión es siempre de la persona. */
export function dictamenJuezHtml(f: FichaPublicacion): string {
  const rev = f.revisiones.at(-1), ciclo = cicloDeFicha(f);
  if (!rev || (rev.estado !== "ajustes" && !ciclo?.fallas.length)) return "";
  const fallas = ciclo?.fallas.length ? ciclo.fallas : rev.estado === "ajustes" ? fallasDelJuez(rev.motivo) : [];
  const ORIGEN: Record<string, string> = { auto: "automática", persona: "pedida por ti", juez: "con los ajustes del juez" }, ESTADO: Record<string, string> = { hecha: "terminó", corriendo: "en curso", "en-cola": "en cola", interrumpida: "interrumpida" };
  const vueltas = (ciclo?.vueltas ?? []).map(v => `vuelta ${v.n} (${ORIGEN[v.origen] ?? v.origen}, ${ESTADO[v.estado] ?? v.estado})`);
  const cuenta = !ciclo?.usadas ? "El juez todavía no corrigió esta pieza." : `El juez corrigió ${ciclo.usadas} ${ciclo.usadas === 1 ? "vez" : "veces"}${vueltas.length ? `: ${vueltas.join("; ")}` : ""}.`;
  const motivo = rev.estado === "ajustes" && !fallas.length && rev.motivo ? `<p>${esc(rev.motivo.slice(0, 600))}</p>` : "";
  return `<div class="pub-observaciones pub-dictamen" role="group" aria-label="Dictamen del juez">
    <p><b>Dictamen del juez.</b> ${esc(cuenta)} ${fallas.length ? "Lo que quedó pendiente:" : "No dejó observaciones localizadas."}</p>${fallas.length ? `<ol>${fallas.map(x => `<li>${esc(x)}</li>`).join("")}</ol>` : motivo}
    <p class="pub-sr">El juez aconseja; tú decides: puedes publicarla igual, rechazarla o devolvérsela.</p>${rev.estado === "ajustes" ? `<div class="pub-botones"><button class="btn" data-pub-ciclo="editar" data-ids="${esc(f.registros.map(p => p.id).join(" "))}">Editar el video</button></div>` : ""}</div>`;
}
/** Lo que el juez observa y el estado de su ciclo. Va en el cuerpo de la ficha; las decisiones están siempre en la barra de abajo. */
function avisosJuezHtml(f: FichaPublicacion) {
  const ciclo = cicloDeFicha(f), rev = f.revisiones.at(-1);
  return `${indicadorCorreccion(ciclo)}${sinVisionHtml([rev?.motivo, ...(ciclo?.fallas ?? [])])}${dictamenJuezHtml(f)}`;
}

function barraAcciones(f: FichaPublicacion, canales: CanalFicha[]) {
  const id = esc(f.id), rev = f.revisiones.at(-1);
  const plan = planPublicarTodos(canales);
  const nombres = (rs: RedVideo[]) => rs.map(r => NOMBRES_REDES_VIDEO[r]).join(", ");
  const ciclo = cicloDeFicha(f);
  // las fallas que el juez sigue observando: las localizadas del contador (escena y campo) y, sin contador, las del motivo de la vista previa
  const fallas = rev?.estado === "ajustes" ? (ciclo?.fallas.length ? ciclo.fallas : fallasDelJuez(rev.motivo)) : [];
  const todosIds = esc(f.registros.map(p => p.id).join(" "));
  const sinDevolver = ciclo?.bloqueo;
  const enAjustes = rev?.estado === "ajustes";
  // ¿La pieza pasó por el juez? Con dictamen o contador de correcciones hay a quién devolverla; sin él, el cambio se pide por el chat del agente (0.37.7: nunca un botón gris mudo)
  const tieneJuez = f.revisiones.length > 0 || !!ciclo;
  const avisos: string[] = [];
  const pri = enAjustes ? `<button class="btn pri" data-pub-ciclo="aceptar" data-ids="${todosIds}">Aceptar y publicar igual</button>`
    : plan.pasos.length
    ? `<button class="btn pri" data-pub-todos="${id}" aria-describedby="pubTodos-${id}">Aceptar y publicar en todos los canales (${plan.pasos.length})</button>`
    : `<button class="btn pri" disabled aria-describedby="pubTodos-${id}">Aceptar y publicar en todos los canales</button>`;
  const ya = plan.pasos.filter(p => p.via !== "cupo").map(p => p.red), enCupo = plan.pasos.filter(p => p.via === "cupo");
  const cupoTxt = enCupo.map(p => { const k = canales.find(x => x.red === p.red)!; return `${NOMBRES_REDES_VIDEO[p.red]} queda aprobada para su ${rotuloCupo(k.cupo!)}`; }).join("; ");
  // texto completo (lectores de pantalla y aria-describedby); a la vista van fichas cortas por red con el motivo al pasar el cursor o enfocar
  const resumenPlan = plan.pasos.length
    ? `${ya.length ? `Sale en ${nombres(ya)}.` : ""}${cupoTxt ? ` ${cupoTxt}.` : ""}${plan.fuera.length ? ` No sale en ${plan.fuera.map(x => `${NOMBRES_REDES_VIDEO[x.red]} (${x.motivo.replace(/\.$/, "")})`).join("; ")}.` : ""}`.trim()
    : plan.fuera[0]?.motivo && canales.every(k => k.bloqueo) ? plan.fuera[0].motivo : `No hay canales listos sin publicar.${plan.fuera.length ? ` ${plan.fuera.map(x => `${NOMBRES_REDES_VIDEO[x.red]}: ${x.motivo.replace(/\.$/, "")}`).join("; ")}.` : ""}`;
  const fichasPlan = [...plan.pasos.map(x => ({ red: x.red, sale: true, motivo: x.via === "cupo" ? `${NOMBRES_REDES_VIDEO[x.red]} queda aprobada para su ${rotuloCupo(canales.find(k => k.red === x.red)!.cupo!)}.` : `Sale en ${NOMBRES_REDES_VIDEO[x.red]} al confirmar.` })),
    ...plan.fuera.map(x => ({ red: x.red, sale: false, motivo: x.motivo }))];
  const chips = fichasPlan.length ? `<ul class="pub-resumen" aria-label="Qué canales salen con «Aceptar y publicar en todos»">${fichasPlan.map(x => `<li class="pub-rchip ${x.sale ? "pub-rchip-ok" : "pub-rchip-no"}" tabindex="0" title="${esc(x.motivo)}" aria-label="${esc(`${NOMBRES_REDES_VIDEO[x.red]}: ${x.sale ? "sale" : "no sale"}. ${x.motivo}`)}">${logoCanal(x.red, "pub-logo xs")}<span>${esc(NOMBRES_REDES_VIDEO[x.red])} · ${x.sale ? "sale" : "no sale"}</span></li>`).join("")}</ul>` : "";
  const resumenVisible = enAjustes ? `<p class="pub-barra-nota" title="${esc("Aceptar y publicar igual envía esta pieza tal como está a cada canal, aceptando las observaciones del juez. Si el bot dejó guardado dónde iba, sigue desde ahí; si no, produce una pieza nueva (unos 5 min) que vuelve a pasar por aquí. Devolver al juez no publica nada.")}">Publica tal como está, con las observaciones del juez. Devolver al juez no publica nada.</p>`
    : plan.pasos.length ? chips : `<p class="pub-barra-nota">${canales.every(k => ["publicada", "eliminada", "sin-destino", "apagada"].includes(k.e.estado)) ? "Ya salió en todos los canales disponibles." : "Ningún canal está listo para salir junto: abre cada canal para ver qué le falta."}</p>${chips}`;
  const paraRechazar = idsParaRechazar(f);
  const rechazar = paraRechazar.length
    ? `<button class="btn danger" data-pub-reject-ficha="${esc(paraRechazar.join(" "))}">Rechazar</button>`
    : (avisos.push("No hay revisiones pendientes que rechazar: si un canal falló, ábrelo y revisa el resultado."), "");
  // «Devolver al juez»: con dictamen o contador abre el cuadro para escribir qué cambiar; sin él se pide el cambio por el chat del agente, enfocado en esta pieza. Nunca un botón apagado sin explicación.
  const juez = tieneJuez
    ? sinDevolver
      ? (avisos.push(`Devolver al juez: ${sinDevolver.replace(/\.$/, "")}.`), `<button class="btn" disabled aria-describedby="pubJuezNo-${id}">Devolver al juez</button>`)
      : `<button class="btn" data-pub-juez-abrir="${id}" aria-expanded="false" aria-controls="pubJuez-${id}">Devolver al juez</button>`
    : `<button class="btn" data-pub-pedir-cambio="${id}" title="Abre el chat con el agente, enfocado en esta pieza">Pedir un cambio</button>`;
  const ajustes = fallas.length
    ? sinDevolver
      ? `<button class="btn" disabled aria-describedby="pubJuezNo-${id}">Enviar ajustes propuestos por el juez (${fallas.length})</button>`
      : `<button class="btn" data-pub-ajustes-abrir="${id}" aria-expanded="false" aria-controls="pubAjustes-${id}">Enviar ajustes propuestos por el juez (${fallas.length})</button>`
    : "";
  if (!fallas.length) avisos.push(tieneJuez ? "Sin observaciones del juez." : "Esta pieza no pasó por el juez: si quieres algo distinto, pídelo con «Pedir un cambio».");
  // respaldo: la corrida no se pudo retomar y la nota quedó pendiente POR BOT; la persona puede correr el bot ya (gasta una corrida completa)
  const respaldo = f.registros.some(p => p.devuelta && !p.devuelta.leida) ? `<button class="btn" data-pub-ciclo="correr" data-ids="${todosIds}">Correr el bot ahora</button>` : "";
  // barra FIJA al pie de la ficha (2026-11-29): las decisiones siempre a la vista; los formularios del juez se abren encima, sin mover la página
  return `<section class="pub-barra" aria-label="Decisión sobre la pieza">
    <div class="pub-botones pub-cuatro">${pri}${rechazar}${juez}${ajustes}${respaldo}</div>
    <p id="pubTodos-${id}" class="pub-sr">${esc(enAjustes ? "Aceptar y publicar igual: envía esta pieza TAL COMO ESTÁ a cada canal, aceptando las observaciones del juez. Si el bot dejó guardado dónde iba, sigue desde ahí; si no, produce una pieza nueva (unos 5 min) que vuelve a pasar por aquí. Devolver al juez no publica nada." : resumenPlan)}</p>
    ${resumenVisible}
    <p id="pubJuezNo-${id}" class="pub-barra-aviso" role="status">${esc(avisos.join(" "))}</p>
    ${tieneJuez ? `<form class="pub-juez" id="pubJuez-${id}" data-pub-juez-form="${todosIds}" hidden>
      <label for="pubJuezTxt-${id}">¿Qué viste o qué quieres que evalúe el juez?</label>
      <textarea id="pubJuezTxt-${id}" rows="3" maxlength="2000" required data-crece placeholder="Ej.: en la escena 3 el subtítulo tapa la cara; revisa el ritmo del final"></textarea>
      <p class="pub-error" role="alert" hidden></p>
      <div class="pub-botones"><button class="btn pri" type="submit">Devolver al juez ahora</button><button class="btn" type="button" data-pub-cancelar>Cancelar</button></div>
    </form>` : ""}
    ${fallas.length ? `<div class="pub-juez" id="pubAjustes-${id}" hidden><p>Se envían las ${fallas.length} ${fallas.length === 1 ? "observación" : "observaciones"} del juez de arriba al ciclo de corrección (descuenta una vuelta).</p>
      <div class="pub-botones"><button class="btn pri" data-pub-ajustes="${todosIds}" data-texto="${esc(fallas.join(" "))}">Corregir ahora con estos ajustes</button><button class="btn" type="button" data-pub-cancelar>Cancelar</button></div></div>` : ""}
  </section>`;
}

const fecha = (iso?: string) => { const t = Date.parse(iso ?? ""); return Number.isFinite(t) ? new Date(t).toLocaleString() : ""; };
/** Lo que salió en una cuenta de un canal: fecha, cuenta, quién la hizo salir, enlace y el TEXTO publicado completo (sin scroll interno). */
function entregaHtml(p: PublicacionVista, red: RedVideo) {
  const enlace = enlacePublicacion(p), quien = origenTexto(p), texto = p.textos?.[red] ?? p.texto;
  return `<li><div><b>${esc(marcaYCuenta(p) || p.destino)}</b>${marcaYCuenta(p) && p.destino ? `<small>${esc(p.destino)}</small>` : ""}<span class="pill">${esc(estados[p.estado])}</span></div>
    ${p.estado === "publicada" ? `<small>${esc([fecha(p.publicadaEn ?? p.at) ? `Publicada el ${fecha(p.publicadaEn ?? p.at)}` : "", quien].filter(Boolean).join(" · "))}</small>` : ""}
    ${p.motivo && p.estado !== "publicada" ? `<small>${esc(p.motivo)}</small>` : ""}
    ${p.estado === "publicada" && texto ? `<p class="pub-red-motivo">Texto publicado en ${NOMBRES_REDES_VIDEO[red]}:</p><div class="pub-text">${esc(texto)}</div>` : ""}
    <div class="pub-botones">${enlace ? `<a class="btn" href="${esc(enlace)}">Ver publicación</a>` : ""}${eliminarBoton(p)}</div></li>`;
}

/** TikTok exige que la persona elija la privacidad del video. Si es lo que falta, se elige AQUÍ (queda guardada para ese bot), en vez de dejar la pieza sin salida. */
/** Opciones de privacidad que TikTok devolvió para la cuenta de cada bot (creator_info). Se piden al abrir el canal y se guardan: el selector NUNCA ofrece valores fijos. */
export const opcionesTt = new Map<string, { estado: "cargando" | "ok" | "error"; opciones?: string[]; error?: string }>();
let pedirOpcionesTt: ((botId: string) => void) | undefined;
function privacidadTiktokHtml(k: CanalFicha, botId: string, idp: string, soloLectura: boolean): string {
  if (k.red !== "tiktok" || soloLectura || k.e.estado === "publicada" || !faltaPrivacidadTikTok([k.e.motivo, k.registro?.motivo, ...k.entregas.map(p => p.motivo)].join(" "))) return "";
  let o = opcionesTt.get(botId);
  if (!o) { o = { estado: "cargando" }; opcionesTt.set(botId, o); queueMicrotask(() => pedirOpcionesTt?.(botId)); }
  const cuerpo = o.estado === "cargando" ? `<p class="pub-red-motivo" role="status">Consultando a TikTok qué opciones admite tu cuenta…</p>`
    : o.estado === "error" ? `<p class="pub-red-motivo" role="alert">${esc(o.error ?? "No pude consultar a TikTok.")}</p><button class="btn" type="button" data-pub-tt-reintentar="${esc(botId)}">Volver a consultar</button>`
    : `<div class="pub-botones"><select id="${idp}-tts"><option value="">Elige una opción…</option>${opcionesPrivacidadTikTok(o.opciones ?? []).map(x => `<option value="${esc(x.id)}">${esc(x.etiqueta)}</option>`).join("")}</select>
    <button class="btn pri" type="button" data-pub-tt-guardar="${esc(botId)}" data-sel="${idp}-tts">Guardar y usar siempre en este bot</button></div>
    <small class="pub-red-motivo">Estas son las opciones que TikTok admite para tu cuenta. TikTok pide que lo decidas tú. Después pulsa «Publicar en TikTok».</small>`;
  return `<div class="pub-tt-priv" role="group" aria-labelledby="${idp}-ttl"><label id="${idp}-ttl" for="${idp}-tts">¿Quién puede ver este video en TikTok?</label>${cuerpo}</div>`;
}
function canalesHtml(f: FichaPublicacion, canales: CanalFicha[], soloLectura: boolean, envio?: EnvioFicha) {
  const fid = esc(f.id);
  // Un canal libre de una pieza que no se puede publicar (no tiene video que enviar) no se marca «Listo»: queda «Sin video».
  const espera = (k: CanalFicha) => !k.cupo && !!k.bloqueo && (k.e.estado === "libre" || k.e.estado === "sin-conexion");
  const marca = (k: CanalFicha) => k.cupo ? MARCA_CUPO[k.cupo.estado] : espera(k) ? "Sin video" : MARCA[k.e.estado];
  const vivos = new Map(canales.map(k => [k.red, vivoDeCanal(k, envio)] as const));
  const logos = canales.map(k => {
    const v = vivos.get(k.red), texto = v ? MARCA_VIVA[v.fase] : marca(k);
    const logo = v?.fase === "enviando" ? `<span class="pub-logo-vivo" aria-hidden="true">${logoCanal(k.red)}<span class="pub-anillo"></span></span>` : logoCanal(k.red);
    const aria = `${k.nombre}: ${v ? (v.fase === "fallo" ? `No salió. ${v.motivo ?? ""}` : MARCA_VIVA[v.fase]) : espera(k) ? `Sin video. ${k.bloqueo}` : k.e.etiqueta}`;
    return `<li class="pub-canal-item"><button type="button" class="pub-canal pub-canal-${k.e.estado}${espera(k) ? " pub-canal-espera" : ""}${k.cupo ? ` pub-canal-cupo-${k.cupo.estado}` : ""}${v ? ` pub-canal-v-${v.fase}` : ""}" data-pub-canal="${k.red}" aria-expanded="false" aria-controls="pubCanal-${fid}-${k.red}" aria-label="${esc(aria)}"${v?.fase === "fallo" ? ` title="${esc(v.motivo ?? "")}"` : ""}${v?.fase === "enviando" ? ' aria-busy="true"' : ""}>${logo}<span class="pub-canal-nombre">${esc(k.nombre)}</span><span class="pub-canal-marca">${esc(texto)}</span></button>${v?.fase === "publicada" && v.enlace ? `<a class="pub-canal-ver" href="${esc(v.enlace)}" aria-label="Ver la publicación en ${esc(k.nombre)}">ver</a>` : ""}</li>`;
  }).join("");
  const fallos = canales.flatMap(k => { const v = vivos.get(k.red); return v?.fase === "fallo" ? [`<li><b>No salió en ${esc(k.nombre)}:</b> ${esc((v.motivo ?? "").replace(/\.$/, ""))}. Abre el canal para reintentar.</li>`] : []; });
  const enviando = canales.filter(k => vivos.get(k.red)?.fase === "enviando").map(k => k.nombre);
  const vivoAviso = `<p class="pub-sr" role="status" aria-live="polite">${enviando.length ? `Enviando a ${esc(enviando.join(", "))}…` : ""}</p>${fallos.length ? `<ul class="pub-canal-fallos" role="alert">${fallos.join("")}</ul>` : ""}`;
  const paneles = canales.map(k => {
    const idp = `pubCanal-${fid}-${k.red}`, motivoId = `pubRed-${fid}-${k.red}`;
    const motivo = k.e.motivo && k.e.estado !== "libre" ? `<p id="${motivoId}" class="pub-red-motivo">${esc(k.e.motivo)}</p>` : "";
    const otraEnviando = canales.find(o => o.red !== k.red && vivos.get(o.red)?.fase === "enviando");
    const cuentas = k.entregas.length
      ? `<ul class="pub-cuentas">${k.entregas.map(p => entregaHtml(p, k.red)).join("")}</ul>`
      : k.cupo ? "" : `<p class="pub-dest">${esc(k.e.cuenta ? `Sale por ${k.e.cuenta}` : k.registro?.destino ? k.registro.destino : k.fuente?.marcaNombre ? `Marca ${k.fuente.marcaNombre}` : "Sin envíos todavía a este canal.")}</p>`;
    // El enlace que va dentro del texto (artículo) no es el comprobante de la red: se muestra aparte.
    const conEnlace = [k.registro, ...k.entregas].find(p => p?.enlace && p.enlace !== enlacePublicacion(p));
    const enlaceTexto = conEnlace ? `<p class="pub-red-motivo">Enlace incluido en el texto · ${esc(conEnlace.enlace)}</p>` : "";
    const acciones: string[] = [];
    const r = k.registro;
    const publicarAhora = k.fuente && !k.bloqueo ? `<button class="btn" data-pub-en="${esc(k.fuente.id)}" data-red="${k.red}" aria-label="Publicar ahora en ${esc(k.nombre)}, sin esperar el cupo">Publicar ahora en ${esc(k.nombre)}</button>` : "";
    const sacar = (c: CupoVista) => `<button class="btn" data-cad-descartar="${esc(c.id)}">No publicar en ${esc(k.nombre)}</button>`;
    if (k.cupo && !soloLectura) {
      // pieza de la cola de cupos: sus acciones van por la cola (el mismo camino que la antigua «Agenda de hoy»)
      const c = k.cupo;
      if (c.estado === "por-aprobar") acciones.push(`<button class="btn pri" data-cad-aprobar="${esc(c.id)}" data-texto-de="${idp}-txt">${esc(c.sinCupo ? `Aprobar y publicar ahora en ${k.nombre}` : `Aprobar para el ${rotuloCupo(c)}`)}</button>${publicarAhora}${sacar(c)}`);
      else if (c.estado === "aprobada") acciones.push(`${publicarAhora}${sacar(c)}`);
      else if (c.estado === "fallida") acciones.push(`<button class="btn" data-cad-reencolar="${esc(c.id)}">Revisé la red: volver a la cola</button>${sacar(c)}`);
    }
    else if (k.e.estado === "pendiente" && r?.estado === "pendiente" && !soloLectura) {
      // 0.37.7: estado y botón PRIMERO. Mientras otra red de la misma pieza se está enviando, el botón espera y lo dice (no se aprueban dos retomas a la vez).
      const espera = !r.retomable ? "El bot está preparando esta aprobación: el botón se habilita en unos segundos. Si no se habilita, cierra y abre Publicaciones."
        : otraEnviando ? `Se habilita cuando termine el envío a ${otraEnviando.nombre}.` : "";
      acciones.push(`<button class="btn pri" data-pub-approve="${esc(r.id)}"${r.destinos?.length ? ` data-red="${k.red}"` : ""} ${espera ? `disabled aria-describedby="${motivoId}-pc"` : ""}>Aprobar y publicar en ${esc(k.nombre)}</button>${espera ? `<small id="${motivoId}-pc" role="status">${esc(espera)}</small>` : ""}`);
    }
    else if (r?.estado === "incompleta" && r.retomable) acciones.push(`<button class="btn pri" data-pub-approve="${esc(r.id)}">Continuar publicación</button>`);
    else if (r && (r.estado === "error" || r.estado === "incompleta")) acciones.push(revisadaBotones(r));
    else if (k.e.estado === "preparada" && r) acciones.push(`<button class="btn" data-pub-copy="${esc(r.id)}" data-copy="ruta">Copiar ruta del video</button><button class="btn" data-pub-copy="${esc(r.id)}" data-copy="texto">Copiar texto</button>`);
    if (!k.cupo) {
      if (k.e.puedePublicar && k.fuente && !k.bloqueo) acciones.push(`<button class="btn${k.e.estado === "libre" ? " pri" : ""}" data-pub-en="${esc(k.fuente.id)}" data-red="${k.red}" aria-label="${k.e.sinPunto ? "Publicar igual" : "Publicar"} en ${esc(k.nombre)}">${k.e.sinPunto ? "Publicar igual" : "Publicar"} en ${esc(k.nombre)}</button>${k.e.sinPunto ? `<small class="pub-red-motivo" role="status">${esc(k.e.motivo ?? "")}</small>` : ""}`);
      // un canal con motivo a la vista (apagada, sin destino…) deja el botón apagado JUNTO a su explicación; una pieza sin video no pinta botón: el porqué y qué hacer van en su lugar
      else if (!["publicada", "eliminada"].includes(k.e.estado) && !acciones.length && k.e.estado !== "libre") acciones.push(`<button class="btn" disabled aria-describedby="${motivoId}">Publicar en ${esc(k.nombre)}</button>`);
      if (k.e.estado === "sin-conexion") acciones.push(`<button class="btn${k.e.reconectar ? " pri" : ""}" data-pub-conexiones="${k.red}">${k.e.reconectar ? "Reconectar " + esc(k.nombre) : "Configurar conexión"}</button>`);
    }
    // el texto del canal se EXPANDE (sin scroll interno): los cuadros de texto crecen con su contenido (data-crece)
    const texto = k.editable && k.cupo && !soloLectura
      ? `<label for="${idp}-txt">Texto para ${esc(k.nombre)} (sale con el texto que apruebes)</label><textarea id="${idp}-txt" rows="4" maxlength="5000" data-crece>${esc(k.texto)}</textarea>`
      : k.editable && !k.cupo
      ? `<label for="${idp}-txt">Texto para ${esc(k.nombre)}</label><textarea id="${idp}-txt" rows="4" maxlength="5000" data-crece data-pub-texto="${esc(k.fuente!.id)}" data-red="${k.red}">${esc(k.texto)}</textarea>
         <div class="pub-botones"><button class="btn sm" data-pub-guardar="${idp}-txt">Guardar texto</button>${k.fuente!.textos?.[k.red] ? `<button class="btn sm" data-pub-restaurar="${idp}-txt">Volver al de la plantilla</button>` : ""}</div>`
      : k.texto && !k.entregas.some(p => p.estado === "publicada") ? `<details class="pub-texto-det"${k.texto.length > 280 || k.texto.split("\n").length > 6 ? "" : " open"}><summary>Texto para ${esc(k.nombre)}${k.texto.length > 280 ? ` · ${k.texto.length} caracteres` : ""}</summary><div class="pub-text">${esc(k.texto)}</div>${k.e.estado === "pendiente" && !k.cupo ? '<p class="pub-red-motivo">Se publica con el texto revisado. Para cambiarlo, rechaza la revisión y publica desde este canal.</p>' : ""}</details>` : "";
    const aviso = k.observada && !["publicada", "eliminada"].includes(k.e.estado) && !k.cupo
      ? `<p class="pub-red-motivo pub-aviso-juez">El juez dejó observaciones: tú decides. «Publicar en ${esc(k.nombre)}» envía esta pieza tal como está (el IDE te pide confirmar); también puedes usar «Aceptar y publicar igual» abajo o devolvérsela al juez.</p>` : "";
    const sinTexto = k.fuente && !k.texto.trim() && !k.cupo && k.editable && !soloLectura
      ? `<p class="pub-red-motivo" role="status">Esta pieza no trae texto para ${esc(k.nombre)}: saldría sin texto. Escríbelo abajo y pulsa «Guardar texto» si lo quieres.</p>` : "";
    return `<section class="pub-canal-panel pub-red pub-red-${k.e.estado}" id="${idp}" data-pub-panel="${k.red}" aria-label="Canal ${esc(k.nombre)}" hidden>
      <header>${logoCanal(k.red, "pub-logo sm")}<b>${esc(k.nombre)}</b><span class="pill">${esc(k.e.etiqueta)}</span></header>
      ${motivo}
      ${k.cupo?.estado === "aprobada" ? `<p class="pub-red-motivo pub-cupo-aviso" role="status"><b>Aún no salió.</b> Está aprobada y ${k.cupo.sinCupo || !k.cupo.hora ? "espera su cupo" : `sale ${k.cupo.manana ? "mañana" : "hoy"} a las ${esc(k.cupo.hora)}`} (con el IDE abierto). Si no quieres esperar, pulsa «Publicar ahora en ${esc(k.nombre)}».</p>` : ""}
      ${privacidadTiktokHtml(k, f.registros[0].botId, idp, soloLectura)}
      ${k.red === "youtube" && !soloLectura && k.e.estado !== "publicada" && f.titulo.length > MAX_TITULO_YOUTUBE ? `<p class="pub-red-motivo" role="status">El título de la pieza pasa de ${MAX_TITULO_YOUTUBE} caracteres: a YouTube irá <b>${esc(tituloYoutube(f.titulo))}</b></p>` : ""}
      ${acciones.length ? `<div class="pub-botones pub-canal-acciones">${acciones.join("")}</div>` : ""}
      ${k.bloqueo && !k.cupo && ["libre", "sin-conexion"].includes(k.e.estado) ? `<p id="${motivoId}-b" class="pub-red-motivo">${esc(k.bloqueo)}</p>` : ""}
      ${aviso}${sinTexto}
      ${texto}
      ${enlaceTexto}${cuentas}
    </section>`;
  }).join("");
  return `<section class="pub-canales" aria-label="Canales de difusión"><h4>Canales de difusión <small>elige un canal para ver su contenido</small></h4><ul class="pub-logos">${logos}</ul>${vivoAviso}${paneles}</section>`;
}

// ---------------------------------------------------------------- confianza por bot y canal (botón «el bot anda bien»)
const fechaCorta = (iso: string) => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t).toLocaleDateString() : ""; };
/**
 * Racha y modo automático del bot en sus canales. El contador «N seguidas sin cambios» se ve desde la primera; con racha ≥ 3 se ofrece «Este bot anda bien:
 * dejar que publique solo en <canal>» (o en todos los de la racha); en automático, el interruptor para volver a «con mi aprobación» está siempre visible.
 */
export function confianzaHtml(botId: string, bot: string, redes: readonly RedVideo[], e: EstadoConfianza | undefined, compacto = false): string {
  const listas = redes.filter(r => ofreceAuto(e, botId, r));
  const filas = redes.map(red => {
    const n = rachaDe(e, botId, red), a = autoDe(e, botId, red), nombre = NOMBRES_REDES_VIDEO[red], reinicio = e?.bots[botId]?.canales[red]?.reinicio;
    const volver = `<button type="button" class="btn sm" data-conf-desactivar="${red}" data-bot="${esc(botId)}" aria-label="Volver a publicar en ${nombre} con mi aprobación">Volver a «con mi aprobación»</button>`;
    const activar = `<button type="button" class="btn sm pub-conf-ofrece" data-conf-activar="${red}" data-bot="${esc(botId)}">Este bot anda bien: dejar que publique solo en ${nombre}</button>`;
    if (compacto) {
      // resumen del bot: una línea por canal (el detalle y el motivo de un reinicio están en la ficha)
      if (a) return `<li class="pub-conf pub-conf-auto"><span>${logoCanal(red, "pub-logo xs")}<b>${nombre} publica solo</b></span>${volver}</li>`;
      if (!n) return "";
      return `<li class="pub-conf${listas.includes(red) ? " pub-conf-lista" : ""}"><span>${logoCanal(red, "pub-logo xs")}${nombre}: ${n} ${n === 1 ? "seguida" : "seguidas"} sin cambios</span>${listas.includes(red) ? activar : ""}</li>`;
    }
    if (a) return `<li class="pub-conf pub-conf-auto"><span>${logoCanal(red, "pub-logo xs")}<b>${nombre}: publica solo</b> desde el ${esc(fechaCorta(a.desde))} (lo activó ${esc(a.por || "la persona")} con ${a.racha} seguidas)</span>${volver}</li>`;
    const ofrece = listas.includes(red);
    return `<li class="pub-conf${ofrece ? " pub-conf-lista" : ""}"><span>${logoCanal(red, "pub-logo xs")}<b>${nombre}:</b> ${n} ${n === 1 ? "seguida" : "seguidas"} sin cambios${ofrece ? "" : ` · faltan ${RACHA_MINIMA - n} para poder dejarlo publicar solo`}${!n && reinicio ? ` · se reinició el ${esc(fechaCorta(reinicio.at))}: ${esc(reinicio.motivo)}` : ""}</span>${ofrece ? activar : ""}</li>`;
  }).filter(Boolean);
  if (!filas.length) return compacto ? "" : `<p class="pub-conf-nota">${esc(bot)} todavía no tiene aprobaciones seguidas sin cambios. Tras ${RACHA_MINIMA} seguidas en un canal podrás dejar que publique solo allí.</p>`;
  const todos = listas.length > 1 ? `<button type="button" class="btn sm pub-conf-ofrece" data-conf-activar="${listas.join(" ")}" data-bot="${esc(botId)}">Este bot anda bien: dejar que publique solo en todos (${listas.map(r => NOMBRES_REDES_VIDEO[r]).join(", ")})</button>` : "";
  return `<div class="pub-confianza${compacto ? " compacto" : ""}" aria-label="Confianza de ${esc(bot)} por canal">${compacto ? "" : `<h4>Confianza de ${esc(bot)}</h4><p class="pub-conf-nota">Cuenta las piezas que aprobaste tal cual (sin editar, sin devolver al juez y sin rechazar entre medio). En automático solo sale sola una pieza que el juez aprobó sin observaciones y con revisión visual; todo lo demás te sigue esperando.</p>`}
    <ul>${filas.join("")}</ul>${todos}</div>`;
}

/** Eliminar la pieza entera: todos sus registros de la bandeja. Si alguno está por comprobar, se explica en vez de ofrecerlo. Lo de la cola se rechaza, no se elimina. */
function eliminarFicha(f: FichaPublicacion) {
  const propios = f.registros.filter(p => !p.cupo);
  if (!propios.length) return "";
  const bloqueo = propios.map(p => ({ p, v: puedeEliminar(p) })).find(x => !x.v.ok);
  const ids = propios.map(p => p.id).join(" ");
  return bloqueo
    ? `<p class="pub-note" role="status">No se puede eliminar la pieza todavía: ${esc((bloqueo.v as { motivo: string }).motivo)}</p>`
    : `<button class="btn danger" data-pub-del-ficha="${esc(ids)}" aria-label="Eliminar la pieza «${esc(f.titulo)}» con todos sus registros">Eliminar pieza</button>`;
}

/**
 * Confianza DONDE SE DECIDE (2026-11-29): una línea en la ficha. «Homura · 3 de 3 aprobadas directo en Instagram → Dejar que publique solo»; en automático,
 * «Homura publica solo en LinkedIn» con «Revocar» por canal. El detalle completo (por canal, reinicios) queda en confianzaHtml.
 */
export function confianzaLinea(botId: string, bot: string, redes: readonly RedVideo[], e: EstadoConfianza | undefined): string {
  if (!redes.length) return "";
  const nombres = (rs: readonly RedVideo[]) => rs.map(r => NOMBRES_REDES_VIDEO[r]).join(", ");
  const auto = redes.filter(r => autoDe(e, botId, r)), listas = redes.filter(r => ofreceAuto(e, botId, r));
  const resto = redes.filter(r => !auto.includes(r) && !listas.includes(r));
  const partes: string[] = [];
  if (auto.length) partes.push(`<span class="pb-conf-txt"><b>${esc(bot)} publica solo</b> en ${nombres(auto)}</span>${auto.map(r => `<button type="button" class="btn sm" data-conf-desactivar="${r}" data-bot="${esc(botId)}" aria-label="Revocar: volver a publicar en ${NOMBRES_REDES_VIDEO[r]} con mi aprobación">Revocar ${NOMBRES_REDES_VIDEO[r]}</button>`).join("")}`);
  if (listas.length) {
    const n = Math.max(...listas.map(r => rachaDe(e, botId, r)));
    partes.push(`<span class="pb-conf-txt"><b>${esc(bot)}</b> · ${n} de ${RACHA_MINIMA} aprobadas directo en ${nombres(listas)} →</span><button type="button" class="btn sm pub-conf-ofrece" data-conf-activar="${listas.join(" ")}" data-bot="${esc(botId)}">Dejar que publique solo</button>`);
  } else if (!auto.length || resto.length) {
    const mejor = [...resto].sort((a, b) => rachaDe(e, botId, b) - rachaDe(e, botId, a))[0], n = mejor ? rachaDe(e, botId, mejor) : 0;
    if (!auto.length) partes.push(`<span class="pb-conf-txt"><b>${esc(bot)}</b> · ${n} de ${RACHA_MINIMA} aprobadas directo${n && mejor ? ` en ${NOMBRES_REDES_VIDEO[mejor]}` : ""} · ${RACHA_MINIMA - n === 1 ? "falta 1" : `faltan ${RACHA_MINIMA - n}`} para dejarlo publicar solo</span>`);
  }
  return `<div class="pb-conf" role="group" aria-label="Confianza de ${esc(bot)}">${partes.join("")}</div>`;
}

/** Fichas cortas por red en la cabecera de la ficha: «Instagram · espera», «YouTube · publicada». Con una sola red no hace falta: el estado ya lo dice. */
export function fichasRedHtml(f: Pick<FichaPublicacion, "registros">): string {
  const x = estadoPorRed(f);
  return x.length < 2 ? "" : x.map(e => `<span class="pb-red-ficha pb-red-${e.fase}" title="${esc(e.detalle)}">${logoCanal(e.red, "pub-logo xs")}<span>${esc(NOMBRES_REDES_VIDEO[e.red])} · ${esc(e.texto)}</span></span>`).join("");
}
export interface NavFicha { pos: number; total: number; pradera?: string; /** Piezas por autorizar del mismo bot en la lista (≥ 2 ofrece «Seleccionar las N de …»). */ delBot?: number }
export function fichaHtml(f: FichaPublicacion, c: ContextoFicha = {}, nav?: NavFicha): string {
  const rev = f.revisiones.at(-1), soloLectura = !f.pendiente;
  const canales = canalesDeFicha(f, c);
  const devuelta = [...f.registros].filter(p => p.devuelta).sort((a, b) => Date.parse(b.devuelta!.at) - Date.parse(a.devuelta!.at))[0]?.devuelta;
  // Registros que no son de un canal (producción, revisión de varias redes, otros destinos): su borrado vive en el historial.
  const sueltos = f.registros.filter(p => !ORDEN_REDES.some(r => esDeRed(p, r)));
  const marca = f.registros.find(p => p.marcaNombre)?.marcaNombre;
  const pendientes = new Set(f.registros.filter(p => p.devuelta && !p.devuelta.leida).map(p => p.devuelta!.origen + p.devuelta!.texto)).size;
  const estado = estadoTarjeta(f), publicadas = canalesPublicados(f), juez = estadoJuez(f), botId = f.registros[0].botId;
  // la confianza se muestra en los canales que el bot usa (plantilla, cola o lo ya enviado)
  const redesConf = canales.filter(k => k.e.estado !== "sin-destino").map(k => k.red);
  const media = f.previa ? mediosHtml(f.previa) : rev?.estado === "corregida" ? "<p class=\"pub-muted\">La copia del corte aprobado no está disponible en esta revisión.</p>" : `<div class="pb-sin-media" aria-hidden="true">${f.registros.some(p => p.medios.some(m => m.tipo === "video")) ? "Video sin vista previa" : "Solo texto"}</div>`;
  const selBot = nav?.delBot && nav.delBot > 1 && !soloLectura ? `<button type="button" class="btn sm" data-pub-sel-bot="${esc(botId)}">Seleccionar las ${Math.min(nav.delBot, LOTE_MAXIMO)} de ${esc(f.bot)}</button>` : "";
  const navHtml = nav ? `<div class="pb-nav" role="group" aria-label="Moverse entre piezas"><button type="button" class="btn sm" data-pub-nav="-1" aria-label="Pieza anterior (K)"${nav.pos <= 1 ? " disabled" : ""}>↑</button><span>${nav.pos} de ${nav.total}</span><button type="button" class="btn sm" data-pub-nav="1" aria-label="Pieza siguiente (J)"${nav.pos >= nav.total ? " disabled" : ""}>↓</button></div>` : "";
  return `<article class="pub-piece${soloLectura ? " pub-historica" : ""}" data-ficha-v2>
    <header class="pb-ficha-cab"><div class="pb-ficha-tit">
      <p class="pb-meta"><span class="pub-network">${esc(f.bot)}${marca ? ` · ${esc(marca)}` : ""}</span>${nav?.pradera ? `<span>${esc(nav.pradera)}</span>` : ""}<span>${esc(edadTexto(fechaEspera(f)))}</span></p>
      <h3 title="${esc(f.titulo)}">${esc(f.titulo)}</h3>
      <p class="pb-meta"><span class="pill pub-estado-${estado.clase}" title="${esc(estado.texto)}">${esc(estadoCorto(f))}</span>${fichasRedHtml(f)}${juez.texto && estado.clase !== "ajustes" ? `<span class="pb-juez pb-juez-${juez.clase}">${esc(juez.texto)}</span>` : ""}${selBot}</p>
    </div>${navHtml}</header>
    <div class="pb-ficha-cuerpo">
      <div class="pb-ficha-media">${media}</div>
      <div class="pb-ficha-lado">
        ${redesConf.length ? confianzaLinea(botId, f.bot, redesConf, c.confianza) : ""}
        ${soloLectura ? `<p class="pub-barra-nota">Histórico · ${publicadas.length ? `publicada en ${publicadas.map(r => NOMBRES_REDES_VIDEO[r]).join(", ")}. Elige un canal para ver qué salió, cuándo, con qué texto y quién la hizo salir` : "sin publicar en ningún canal"}.</p>${sinVisionHtml([rev?.motivo])}` : avisosJuezHtml(f)}
        ${canalesHtml(f, canales, soloLectura, c.envio)}
        ${rev ? `<p class="pub-juicio">${esc(estados[rev.estado])}</p>` : ""}
        ${devuelta ? `<p class="pub-note" role="status">${devuelta.origen === "juez" ? "Ajustes del juez guardados" : "Devuelta al juez"} el ${esc(new Date(devuelta.at).toLocaleString())}: «${esc(devuelta.texto)}». ${devuelta.leida ? `Entregada al juez en la corrida ${esc(devuelta.leida.runId)}.` : "Se aplicará en la próxima corrida de este bot."}</p>` : ""}
        ${pendientes ? `<p class="pub-note" role="status">${pendientes} ${pendientes === 1 ? "nota pendiente" : "notas pendientes"} para el juez</p>` : ""}
        ${redesConf.length ? `<details class="pub-detail pb-conf-detalle"><summary>Confianza de ${esc(f.bot)} por canal</summary>${confianzaHtml(botId, f.bot, redesConf, c.confianza)}</details>` : ""}
        <details class="pub-detail"><summary>Historial de la pieza · ${f.registros.length} registros</summary>${f.registros.map(p =>
           `<section><h4>${esc(p.red)} · ${esc(estadoRegistro(p))}</h4><p>${esc(p.tarjeta)} · ${esc(new Date(p.at).toLocaleString())}${marcaYCuenta(p) ? ` · ${esc(marcaYCuenta(p))}` : ""}${origenTexto(p) ? ` · ${esc(origenTexto(p))}` : ""}</p>
           ${p.motivo ? `<p>${esc(p.motivo)}</p>` : ""}${p.hashAprobado ? `<p>Corte aprobado SHA-256 ${esc(p.hashAprobado)}</p>` : ""}${p.medios.map(m => `<p>${esc(m.archivo)}</p>`).join("")}
           ${p.resultado ? `<pre>${esc(p.resultado)}</pre>` : ""}${sueltos.includes(p) ? `<div class="pub-botones">${p.estado === "error" || p.estado === "incompleta" && !p.retomable ? revisadaBotones(p) : ""}${eliminarBoton(p)}</div>` : ""}</section>`).join("")}
          <div class="pub-botones pub-eliminar">${eliminarFicha(f)}</div></details>
      </div>
    </div>
    ${soloLectura ? "" : barraAcciones(f, canales)}</article>`;
}

/** Vista aislada que usan los unitarios de cada conector. */
export function piezaHtml(p: PublicacionVista): string { return fichaHtml(agruparPublicaciones([p])[0]); }

// ---------------------------------------------------------------- selección múltiple: UN helper de alcance para todas las acciones del lote
export interface AlcanceLote {
  total: number;
  /** Piezas que «Aprobar y publicar» manda (con los pasos de su «publicar en todos»), hasta LOTE_MAXIMO. */ publicar: Array<{ f: FichaPublicacion; pasos: PasoPublicarTodos[]; fuera: { red: RedVideo; motivo: string }[] }>;
  /** Las que no tienen nada listo para publicar, con el motivo. */ noPublica: Array<{ f: FichaPublicacion; motivo: string }>;
  /** Las que «Rechazar» manda (sus ids), hasta LOTE_MAXIMO. */ rechazar: Array<{ f: FichaPublicacion; ids: string[] }>;
  /** Cuántas quedaron fuera por el tope por vez. */ sobran: number;
}
/** Qué hace cada botón del lote con la selección: la MISMA regla que el botón de la ficha (planPublicarTodos, idsParaRechazar). */
export function alcanceLote(sel: readonly FichaPublicacion[], contexto: (f: FichaPublicacion) => ContextoFicha = () => ({})): AlcanceLote {
  const publicar: AlcanceLote["publicar"] = [], noPublica: AlcanceLote["noPublica"] = [], rechazar: AlcanceLote["rechazar"] = [];
  for (const f of sel.slice(0, LOTE_MAXIMO)) {
    const plan = planPublicarTodos(canalesDeFicha(f, contexto(f)));
    if (plan.pasos.length) publicar.push({ f, pasos: plan.pasos, fuera: plan.fuera });
    else noPublica.push({ f, motivo: plan.fuera[0]?.motivo ?? "No tiene canales listos sin publicar." });
    const ids = idsParaRechazar(f);
    if (ids.length) rechazar.push({ f, ids });
  }
  return { total: sel.length, publicar, noPublica, rechazar, sobran: Math.max(0, sel.length - LOTE_MAXIMO) };
}
/** El panel del lote (reemplaza la ficha mientras hay piezas elegidas): cuántas, de qué bots, qué no sale y los dos botones con su cuenta exacta. */
export function loteHtml(a: AlcanceLote): string {
  const porBot = new Map<string, number>();
  for (const x of [...a.publicar.map(p => p.f), ...a.noPublica.map(p => p.f)]) porBot.set(x.bot, (porBot.get(x.bot) ?? 0) + 1);
  const n = Math.min(a.total, LOTE_MAXIMO);
  const pub = a.publicar.length, rech = a.rechazar.length;
  const textoPub = pub === n ? `Aprobar y publicar ${pub === 1 ? "la pieza" : `las ${pub}`}` : `Aprobar y publicar ${pub} de ${n}`;
  return `<section class="pb-lote" aria-label="Piezas elegidas">
    <header class="pb-ficha-cab"><div class="pb-ficha-tit"><p class="pb-meta"><span>Selección múltiple</span></p><h3>${a.total} ${a.total === 1 ? "pieza elegida" : "piezas elegidas"}</h3>
      <p class="pb-meta">${[...porBot.entries()].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([b, k]) => `<span class="pill">${esc(b)} · ${k}</span>`).join("")}${porBot.size > 6 ? `<span>y ${porBot.size - 6} bots más</span>` : ""}</p></div>
      <div class="pb-nav"><button type="button" class="btn sm" data-lote-limpiar>Quitar selección</button></div></header>
    <div class="pb-ficha-cuerpo pb-lote-cuerpo">
      ${a.sobran ? `<p class="pub-note" role="status">Se procesan ${LOTE_MAXIMO} por vez: quedan ${a.sobran} elegidas para el siguiente lote.</p>` : ""}
      ${a.noPublica.length ? `<div class="pub-observaciones" role="group" aria-label="No se publican"><p><b>${a.noPublica.length} ${a.noPublica.length === 1 ? "no se publica" : "no se publican"} desde el lote</b> (siguen esperando):</p><ul>${a.noPublica.slice(0, 8).map(x => `<li>«${esc(x.f.titulo)}» · ${esc(x.motivo)}</li>`).join("")}${a.noPublica.length > 8 ? `<li>y ${a.noPublica.length - 8} más</li>` : ""}</ul></div>` : ""}
      <ol class="pb-lote-lista">${a.publicar.map(x => `<li><b>${esc(x.f.titulo)}</b><small>${esc(x.f.bot)} · ${x.pasos.map(p => NOMBRES_REDES_VIDEO[p.red]).join(", ")}</small></li>`).join("")}</ol>
    </div>
    <section class="pub-barra" aria-label="Decisión sobre las piezas elegidas"><div class="pub-botones pub-cuatro">
      ${pub ? `<button class="btn pri" data-lote-publicar>${textoPub}</button>` : `<button class="btn pri" disabled>Aprobar y publicar</button>`}
      ${rech ? `<button class="btn danger" data-lote-rechazar>Rechazar ${rech === 1 ? "la pieza" : `las ${rech}`}</button>` : `<button class="btn danger" disabled>Rechazar</button>`}
      <button class="btn" data-lote-limpiar>Quitar selección</button></div>
      <p class="pub-barra-nota">Un solo cuadro de confirmación para todo el lote. Cada pieza sale por sus canales listos; lo que espera cupo queda aprobado para su cupo.</p></section>
  </section>`;
}

// ---------------------------------------------------------------- filas de la lista (virtualizada: solo se pintan las que se ven)
/** Tope histórico de la tanda de la lista. La lista ahora es virtual (pinta solo lo visible), pero ninguna ventana pinta más que esto. */
export const TANDA_LISTA = 60;
export const ALTO_FILA = 68, ALTO_DIA = 34, ALTO_PUB = 54, ALTO_AGENDA = 50;
const miniLogos = (f: FichaPublicacion) => { const rs = canalesPublicados(f); return rs.length ? `<span class="pub-mini" aria-label="Publicada en ${esc(rs.map(r => NOMBRES_REDES_VIDEO[r]).join(", "))}">${rs.map(r => logoCanal(r, "pub-logo xs")).join("")}</span>` : ""; };
const ICONO_VIDEO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7.5v9l7.5-4.5z" fill="currentColor"/></svg>';
/** Miniatura de la fila: la imagen de la pieza; un video o un post sin imagen llevan su glifo (texto, no un recuadro vacío). */
export function miniaturaHtml(f: Pick<FichaPublicacion, "previa" | "registros">): string {
  const medios = [f.previa, ...f.registros].flatMap(p => p?.medios ?? []);
  const img = medios.find(m => m.tipo === "imagen" && m.src);
  if (img) return `<span class="pb-mini"><img src="${esc(img.src)}" alt="" loading="lazy" decoding="async"></span>`;
  const video = medios.some(m => m.tipo === "video");
  return `<span class="pb-mini pb-mini-${video ? "video" : "texto"}" aria-hidden="true">${video ? ICONO_VIDEO : "Aa"}</span>`;
}
/** El logo de una red con su estado encima: visto (publicada), anillo (enviando) o signo de alerta (no salió o por revisar). El detalle va en el tooltip y en el nombre accesible. */
export function logoEstadoHtml(red: RedVideo, st?: Pick<EstadoPorRed, "fase" | "detalle">): string {
  if (!st || st.fase === "espera" || st.fase === "cupo") return `<span class="pub-logo-st"${st ? ` title="${esc(st.detalle)}"` : ""}>${logoCanal(red, "pub-logo xs")}</span>`;
  const marca = st.fase === "ok" ? '<i class="pub-st-ok" aria-hidden="true">✓</i>' : st.fase === "error" ? '<i class="pub-st-mal" aria-hidden="true">!</i>' : '<i class="pub-st-curso" aria-hidden="true"></i>';
  return `<span class="pub-logo-st pub-logo-st-${st.fase}" title="${esc(st.detalle)}">${logoCanal(red, "pub-logo xs")}${marca}</span>`;
}
/** Tarjeta de la lista: la MISMA para una pieza de la bandeja y una de la cola de cupos. Compacta: miniatura, título real, bot · pradera · edad, estado, canales y juez. */
export function filaHtml(f: FichaPublicacion, sel: string, pradera = "", edad = "") {
  const e = estadoTarjeta(f), juez = estadoJuez(f);
  const redes = redesDeRegistros(f.registros);
  const porRed = estadoPorRed(f), logos = f.pendiente && redes.length ? `<span class="pub-mini pb-canales" aria-label="Canales: ${esc(porRed.map(x => x.detalle).join("; ") || redes.map(r => NOMBRES_REDES_VIDEO[r]).join(", "))}">${redes.map(r => logoEstadoHtml(r, porRed.find(x => x.red === r))).join("")}</span>` : miniLogos(f);
  return `<button class="pub-row pub-row-${e.clase} ${f.id===sel?"selected":""}" data-pub-select="${esc(f.id)}" aria-pressed="${f.id===sel}" title="${esc(f.titulo)}">${miniaturaHtml(f)}<span class="pb-row-txt"><span class="pub-row-tit">${esc(f.titulo)}</span><span class="pub-row-top"><b>${esc(f.bot)}</b>${pradera ? `<small>${esc(pradera)}</small>` : ""}${edad ? `<small>${esc(edad)}</small>` : ""}</span><small class="pub-row-estado" title="${esc(e.texto)}">${esc(estadoCorto(f))}</small></span><span class="pb-row-der">${logos}${juez.corto ? `<span class="pb-juez pb-juez-${juez.clase}" title="${esc(juez.texto)}">${esc(juez.corto)}</span>` : ""}</span></button>`;
}
/** Fila de la tabla de publicadas: hora, miniatura, título (abre la ficha), bot · pradera, un logo con enlace por canal y quién la soltó. */
export function filaPublicadaHtml(f: FichaPublicacion, sel: string, pradera = ""): string {
  const t = fechaReferencia(f), hora = Number.isFinite(t) ? new Date(t).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false }) : "";
  const canales = canalesPublicados(f).map(r => {
    const p = f.registros.find(x => x.estado === "publicada" && (x.redElegida === r || x.red === NOMBRES_REDES_VIDEO[r])), url = p ? enlacePublicacion(p) : undefined;
    return url ? `<a href="${esc(url)}" class="pb-canal-link" title="Ver en ${NOMBRES_REDES_VIDEO[r]}" aria-label="Ver «${esc(f.titulo)}» en ${NOMBRES_REDES_VIDEO[r]}">${logoCanal(r, "pub-logo xs")}</a>` : `<span class="pb-canal-link sin" title="${NOMBRES_REDES_VIDEO[r]} (sin enlace)">${logoCanal(r, "pub-logo xs")}</span>`;
  }).join("");
  const quien = quienSolto(f);
  return `<div class="pb-pubfila${f.id === sel ? " selected" : ""}"><span class="pb-hora">${esc(hora)}</span>${miniaturaHtml(f)}<button type="button" class="pb-pub-tit" data-pub-select="${esc(f.id)}" aria-pressed="${f.id === sel}" title="${esc(f.titulo)}"><b>${esc(f.titulo)}</b><small>${esc(f.bot)}${pradera ? ` · ${esc(pradera)}` : ""}</small></button><span class="pb-pub-canales">${canales}</span><span class="pb-quien pb-quien-${quien === "Automático" ? "auto" : quien === "Tú" ? "tu" : "otro"}">${esc(quien)}</span></div>`;
}
const ETIQUETA_CUPO: Record<FilaAgenda["estado"], string> = { enviado: "Enviado", pendiente: "Pendiente", hueco: "Hueco", "esperando-aprobacion": "Esperando tu aprobación", enviando: "Enviando", fallido: "Falló", incierto: "Incierto" };
/** Los cupos de hoy de un bot (lo que era la «Agenda de hoy»): hora, canal y estado, con el motivo y el enlace. Solo informa: las piezas se deciden en su ficha. */
export function cuposHoyHtml(filas: readonly FilaAgenda[]): string {
  if (!filas.length) return "";
  return `<ul class="pub-cupos-hoy" aria-label="Cupos de hoy">${filas.map(x => `<li class="cad-${x.estado}"><b>${esc(x.hora)}</b> ${NOMBRES_REDES_VIDEO[x.red]} · <em>${ETIQUETA_CUPO[x.estado]}</em>${x.enlace ? ` · <a href="${esc(x.enlace)}">ver</a>` : ""}<small>${esc(x.texto)}</small></li>`).join("")}</ul>`;
}
/** «3 huecos hoy · 12 enviados · 2 esperan tu aprobación»: el resumen de la agenda (pestaña y cabecera). */
export function resumenAgenda(filas: readonly FilaAgenda[]): { huecos: number; texto: string } {
  const n = (e: FilaAgenda["estado"]) => filas.filter(x => x.estado === e).length;
  const partes: Array<[number, string, string]> = [[n("hueco"), "hueco", "huecos"], [n("esperando-aprobacion"), "espera tu aprobación", "esperan tu aprobación"], [n("pendiente"), "pendiente", "pendientes"], [n("enviado"), "enviado", "enviados"], [n("fallido") + n("incierto"), "con problema", "con problemas"]];
  const texto = partes.filter(([k]) => k > 0).map(([k, uno, varios], i) => `${k} ${k === 1 ? uno : varios}${i === 0 ? " hoy" : ""}`).join(" · ");
  return { huecos: n("hueco"), texto: texto || (filas.length ? "" : "Sin cupos hoy") };
}
/** Fila de la agenda: hora, canal, bot, estado (texto) y lo que pasó; la pieza se abre en su ficha. */
export function filaAgendaHtml(x: FilaAgenda, pradera = ""): string {
  return `<div class="pb-agfila cad-${x.estado}"><b class="pb-hora">${esc(x.hora)}</b><span class="pb-ag-canal">${logoCanal(x.red, "pub-logo xs")}${NOMBRES_REDES_VIDEO[x.red]}</span><span class="pb-ag-bot"><b>${esc(x.bot)}</b>${pradera ? `<small>${esc(pradera)}</small>` : ""}</span><em class="pb-ag-estado">${ETIQUETA_CUPO[x.estado]}</em><small class="pb-ag-txt" title="${esc(x.texto)}">${esc(x.titulo ? `${x.titulo} · ${x.texto}` : x.texto)}</small><span class="pb-ag-acc">${x.enlace ? `<a class="btn sm" href="${esc(x.enlace)}">Ver</a>` : ""}${x.piezaId ? `<button type="button" class="btn sm" data-ag-pieza="${esc(x.piezaId)}">Abrir pieza</button>` : ""}</span></div>`;
}

export interface AccionesExtra {
  /** «Pedir un cambio» de una pieza que no pasó por el juez: abre el chat del agente enfocado en esa pieza. */
  pedirCambio?:(pieza:{botId:string;bot:string;titulo:string;runId:string},button:HTMLButtonElement)=>void;
  eliminar?:(ids:string[],button:HTMLButtonElement)=>void; sePublico?:(id:string,button:HTMLButtonElement)=>void;
  redesDe?:(botId:string)=>RedVideo[]|undefined; publicarEn?:(id:string,red:RedVideo,button:HTMLButtonElement)=>void; apagadasDe?:(botId:string)=>DestinosBot|undefined;
  conexionesDe?:(botId:string)=>Partial<Record<RedVideo,ConexionRed>>|undefined;
  publicarTodos?:(pasos:PasoPublicarTodos[],button:HTMLButtonElement,fuera:{red:RedVideo;motivo:string}[],confirmado?:boolean)=>void; rastro?:(accion:string,detalle:string)=>void; rechazarPieza?:(ids:string[],button:HTMLButtonElement)=>void;
  devolverJuez?:(ids:string[],texto:string,origen:"persona"|"juez"|"aceptar"|"editar"|"correr",button:HTMLButtonElement)=>void; guardarTexto?:(id:string,red:RedVideo,texto:string,button:HTMLButtonElement)=>void; pedirOpcionesTiktok?:(botId:string)=>void; privacidadTiktok?:(botId:string,privacidad:string,button:HTMLButtonElement)=>void;
  /** Alcance por pradera (solo de vista): `ids()` = bots que se muestran (null = todos); el resto de piezas pendientes se avisa y se puede ver con «Todas». */
  alcance?:{ids:()=>ReadonlySet<string>|null;modo:()=>Alcance;pradera:()=>string;hayVarias:()=>boolean;cambiar:(m:Alcance)=>void};
  /** Pradera de un bot (id y nombre): alimenta el selector de pradera y la columna de la fila. */
  praderaDe?:(botId:string)=>{id:string;nombre:string}|undefined;
  /** Piezas de la cola de cupos: aprobar (con el texto), sacar de la cola o volver a ponerla tras revisar la red. El MISMO camino de la cola. */
  cadencia?:(m:{type:"cadencia:aprobar";id:string;texto?:string}|{type:"cadencia:descartar"|"cadencia:reencolar";id:string},button:HTMLButtonElement)=>void;
  /** Modo automático por bot y canal: activar (el host pide el cuadro modal) o volver a «con mi aprobación». */
  confianza?:(m:{type:"confianza:activar";botId:string;redes:RedVideo[]}|{type:"confianza:desactivar";botId:string;red:RedVideo},button:HTMLButtonElement)=>void;
  /** Lote de la selección múltiple: UN cuadro del IDE y cada pieza por su camino de siempre (src/panel.ts publicarLote). */
  lote?:(m:{type:"publicaciones:lote";accion:"publicar";piezas:{pasos:PasoPublicarTodos[];fuera:{red:RedVideo;motivo:string}[]}[]}|{type:"publicaciones:lote";accion:"rechazar";piezas:string[][]},button:HTMLButtonElement)=>void;
}
type Vista = VistaFichas | "agenda";
const VISTAS: Array<[Vista, string]> = [["pendientes", "Por autorizar"], ["publicadas", "Publicadas"], ["agenda", "Agenda"], ["todas", "Todas"]];
type Filtro = { vista: Vista; texto: string; estado: EstadoFicha | ""; canal: RedVideo | ""; bot: string; pradera: string; fecha: FechaFiltro };
const FILTRO_VACIO = (): Filtro => ({ vista: "pendientes", texto: "", estado: "", canal: "", bot: "", pradera: "", fecha: "" });
/** Chips rápidos de estado de cada pestaña (con su contador): llegar a cualquier pieza en ≤ 2 acciones. */
const CHIPS_ESTADO: Record<Vista, Array<[EstadoFicha | "", string]>> = {
  pendientes: [["", "Todo"], ["revision", "Piden tu autorización"], ["ajustes", "Ajustes del juez"], ["error", "Con error"], ["cola", "En cola de cupo"]],
  todas: [["", "Todo"], ["revision", "Piden tu autorización"], ["ajustes", "Ajustes del juez"], ["publicadas", "Publicadas"], ["rechazada", "Rechazadas"], ["error", "Con error"]],
  publicadas: [], agenda: [],
};
/** Chips de la agenda: llegar a los huecos o a lo que falló sin recorrer el día. */
const CHIPS_AGENDA: Array<[FilaAgenda["estado"] | "problema" | "", string]> = [["", "Todo"], ["hueco", "Huecos"], ["esperando-aprobacion", "Esperan tu aprobación"], ["problema", "Con problemas"], ["pendiente", "Pendientes"], ["enviado", "Enviados"]];
const CHIPS_FECHA: Array<[FechaFiltro, string]> = [["", "Todo"], ["hoy", "Hoy"], ["semana", "7 días"], ["mes", "30 días"]];
/** Chips de bot visibles a la vez: el resto va a «más…» con buscador. */
export const MAX_CHIPS_BOT = 8;
/** Sin respuesta del host en este tiempo, la lista dice que no llegó y ofrece reintentar. */
const ESPERA_CARGA_MS = 10_000;
const esCampo = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

export function montarPublicaciones(el:HTMLElement,decidir:(id:string,si:boolean,button:HTMLButtonElement,red?:RedVideo)=>void,actualizar:()=>void,noPublicado:(id:string,button:HTMLButtonElement)=>void,pedirAudio:(id:string,index:number)=>void,copiar:(id:string,campo:"ruta"|"texto")=>void,abrirCuentas?:(botId?:string,red?:RedVideo)=>void,extra:AccionesExtra={}){
  let marcas: NonNullable<ContextoFicha["marcas"]> = [];
  let fichas: FichaPublicacion[] = [], sel = "", botFijo = "", keyFicha = "", previaId = "", focus: HTMLElement|null = null, canalAbierto: RedVideo | "" = "";
  let confianza: EstadoConfianza | undefined, cuposHoy: FilaAgenda[] = [], archivadas: string[] = [];
  const filtro: Filtro = FILTRO_VACIO();
  let armado = false, fijada = false, verFicha = false, soloAuto = false, cargado = false, sinRespuesta = false, tBusca: ReturnType<typeof setTimeout> | undefined, tCarga: ReturnType<typeof setTimeout> | undefined;
  const marcadas = new Set<string>(), enCurso = new Set<string>();
  /** Estado del envío por pieza (bot|corrida): confirmar → enviando → listo. La ficha NO avanza sola: se queda y muestra qué pasa. */
  const envios = new Map<string, EnvioFicha & { timer?: ReturnType<typeof setTimeout> }>(), claveDe = (f: FichaPublicacion) => `${f.registros[0].botId}|${f.registros[0].runId}`;
  /** Marca un envío en curso (aprobar o publicar en una red desde la ficha): el canal muestra «Enviando…» hasta que el host responde; si nunca responde, se dice a los 3 minutos. */
  const iniciarEnvio=(f:FichaPublicacion,pasos:PasoPublicarTodos[],fuera:{red:RedVideo;motivo:string}[]=[])=>{
    const cl=claveDe(f),prev=envios.get(cl);clearTimeout(prev?.timer);
    const e:EnvioFicha&{timer?:ReturnType<typeof setTimeout>}={fase:"enviando",pasos,fuera};
    e.timer=setTimeout(()=>{const x=envios.get(cl);if(x?.fase==="enviando"){x.fase="listo";x.resultado={mensaje:"El IDE no respondió en 3 minutos. Mira el registro de Pradera (líneas [publicaciones]) y la lista de Publicaciones: puede que haya salido y la pantalla no se enteró.",nivel:"error",resultados:[]};keyFicha="";renderDetalle();}},180000);
    envios.set(cl,e);
  };
  let agEstado: FilaAgenda["estado"] | "problema" | "" = "";
  const avisados = new Set<string>(), audios = new Map<string,{src?:string;error?:string}>(), pedidos = new Set<string>();
  let limpiarAudio: Array<()=>void> = [];
  /** La lista que se ve (virtual): alto de cada fila, su HTML y la pieza que abre. */
  let filas: Array<{ alto: number; html: () => string; id?: string }> = [], offs: number[] = [0], lista: FichaPublicacion[] = [];
  const audio=(id:string,index:number,r:{src?:string;error?:string})=>{
    audios.set(`${id}:${index}`,r);if(previaId!==id||el.hidden)return;
    const v=el.querySelector<HTMLVideoElement>(`[data-pub-video="${index}"]`),a=el.querySelector<HTMLAudioElement>(`[data-pub-audio="${index}"]`),st=el.querySelector<HTMLElement>(`[data-audio-status="${index}"]`);
    if(!v||!a||!st)return;st.textContent=r.error||"Audio del video · se reproduce junto con la imagen";
    if(r.src){a.src=r.src;a.hidden=false;v.classList.add("pub-synced");limpiarAudio.push(sincronizarAudioRevision(v,a));}
  };
  const cerrar=()=>{el.querySelectorAll("video").forEach(v=>v.pause());el.hidden=true;clearTimeout(tCarga);focus?.focus();};
  const $=<T extends HTMLElement=HTMLElement>(s:string)=>el.querySelector<T>(s)!;
  const botDe=(f:FichaPublicacion)=>f.registros[0].botId;
  const enAlcance=(f:FichaPublicacion)=>{const ids=extra.alcance?.ids();return !ids||ids.has(botDe(f));};
  const enAlcanceBot=(botId:string)=>{const ids=extra.alcance?.ids();return !ids||ids.has(botId);};
  const praderaDe=(botId:string)=>extra.praderaDe?.(botId)??{id:"",nombre:""};
  const botsAuto=()=>new Set(Object.entries(confianza?.bots??{}).filter(([,b])=>Object.keys(b.auto??{}).length).map(([id])=>id));
  const universo=()=>fichas.filter(f=>enAlcance(f)&&(!botFijo||botDe(f)===botFijo));
  const opcionesFiltro=(o:Partial<Filtro>={}):FiltroFichas=>{const x={...filtro,...o};return {vista:x.vista==="agenda"?"todas":x.vista,texto:x.texto,estado:x.estado,canal:x.canal,bot:botFijo||x.bot,pradera:x.pradera,fecha:x.fecha,orden:x.vista==="pendientes"?"antiguas":"recientes",...(soloAuto?{bots:botsAuto()}:{})};};
  const visibles=(o:Partial<Filtro>={})=>filtrarFichas(universo(),opcionesFiltro(o),b=>praderaDe(b).id,Date.now(),b=>praderaDe(b).nombre);
  const contexto=(f:FichaPublicacion):ContextoFicha=>{const b=botDe(f),e=envios.get(claveDe(f));return {apagadas:extra.apagadasDe?.(b),redesBot:extra.redesDe?.(b),marcas,conexiones:extra.conexionesDe?.(b),confianza,...(e?{envio:{fase:e.fase,pasos:e.pasos,fuera:e.fuera,resultado:e.resultado}}:{})};};
  const hayFiltro=()=>!!(filtro.texto||filtro.estado||filtro.canal||filtro.bot||filtro.pradera||filtro.fecha||soloAuto);
  const multiPradera=()=>new Set(universo().map(f=>praderaDe(botDe(f)).id)).size>1;
  const cambiarFiltro=(o:Partial<Filtro>)=>{Object.assign(filtro,o);fijada=false;render();const sc=el.querySelector<HTMLElement>("#pubScroll");if(sc)sc.scrollTop=0;};

  // ------------------------------------------------------------ esqueleto (una vez por apertura: no se pierde el foco al escribir)
  const armar=()=>{
    el.classList.add("pb-v2");
    el.innerHTML=`<div class="pub-head pb-head"><h2 id="pubTitle">Publicaciones</h2><p id="pubCuenta" class="pb-cuenta" aria-live="polite"></p><div class="pb-head-acc"><button class="btn sm" id="pubAtajos" aria-expanded="false" aria-controls="pubAyuda">Atajos</button><button class="btn sm" id="pubRefresh">Actualizar</button><button class="x" id="pubClose" aria-label="Cerrar publicaciones">×</button></div></div>
      <p class="pb-ayuda" id="pubAyuda" hidden><kbd>J</kbd>/<kbd>K</kbd> o flechas: moverse · <kbd>A</kbd> aprobar y publicar · <kbd>R</kbd> rechazar · <kbd>D</kbd> devolver al juez · <kbd>X</kbd> elegir para el lote · <kbd>/</kbd> buscar · <kbd>Esc</kbd> cerrar</p>
      <div class="pb-barra">
        <div class="pub-tabs" role="tablist" aria-label="Qué ver">${VISTAS.map(([v,t])=>`<button role="tab" id="pubTab-${v}" data-pub-vista="${v}" aria-controls="pubLayout" tabindex="-1">${t} <span data-pub-n="${v}"></span></button>`).join("")}</div>
        <div class="pb-busca"><label class="pub-sr" for="pubBuscar">Buscar publicación</label><input id="pubBuscar" type="search" placeholder="Buscar título, texto, bot o pradera   /" autocomplete="off"></div>
        <div class="pb-filtros" role="group" aria-label="Filtros">
          <div class="pb-pop"><button type="button" class="btn sm pb-pop-btn" id="pubPraderaBtn" aria-haspopup="dialog" aria-expanded="false" aria-controls="pubPraderaPop"></button>
            <div class="pb-pop-panel" id="pubPraderaPop" role="dialog" aria-label="Elegir pradera" hidden><label class="pub-sr" for="pubPraderaBusca">Buscar pradera</label><input id="pubPraderaBusca" type="search" placeholder="Buscar pradera" autocomplete="off"><div class="pb-pop-lista" id="pubPraderaLista"></div></div></div>
          <label class="pb-sel"><span class="pub-sr">Canal</span><select id="pubFCanal" aria-label="Canal"></select></label>
          <div id="pubAlcance" class="pb-alcance"></div>
          <button type="button" class="pb-chip pb-chip-auto" id="pubAuto" data-chips-auto aria-pressed="false" hidden></button><button type="button" class="btn sm" id="pubLimpiar" hidden>Quitar filtros</button>
        </div>
      </div>
      <div class="pb-chips" id="pubChips" role="group" aria-label="Bots con piezas por autorizar"></div>
      <div class="pub-layout pb-layout" id="pubLayout">
        <section class="pb-lista" aria-label="Lista de piezas"><div class="pb-lista-cab" id="pubListaCab"></div>
          <div class="pb-scroll" id="pubScroll" tabindex="-1"><div class="pb-espacio" id="pubLista" role="list" aria-live="off"></div></div></section>
        <main class="pub-main pb-detalle" id="pubMain"><button type="button" class="btn sm pub-volver" id="pubVolver">← Volver a la lista</button><div id="pubFicha" class="pb-ficha-caja"></div></main>
      </div>`;
    armado=true;
    $("#pubClose").onclick=cerrar;
    $("#pubRefresh").onclick=()=>{sinRespuesta=false;esperarCarga();actualizar();};
    $<HTMLButtonElement>("#pubAtajos").onclick=()=>{const a=$("#pubAyuda");a.hidden=!a.hidden;$("#pubAtajos").setAttribute("aria-expanded",String(!a.hidden));};
    const tabs=Array.from(el.querySelectorAll<HTMLButtonElement>("[data-pub-vista]"));
    tabs.forEach((b,i)=>{b.onclick=()=>{const v=b.dataset.pubVista as Vista;cambiarFiltro({vista:v,estado:"",fecha:""});};
      b.onkeydown=e=>{const j=e.key==="ArrowRight"?(i+1)%tabs.length:e.key==="ArrowLeft"?(i-1+tabs.length)%tabs.length:e.key==="Home"?0:e.key==="End"?tabs.length-1:-1;if(j<0)return;e.preventDefault();tabs[j].focus();tabs[j].click();};});
    const busca=$<HTMLInputElement>("#pubBuscar");busca.value=filtro.texto;
    busca.oninput=()=>{clearTimeout(tBusca);tBusca=setTimeout(()=>cambiarFiltro({texto:busca.value}),150);};
    const canal=$<HTMLSelectElement>("#pubFCanal");canal.onchange=()=>cambiarFiltro({canal:canal.value as RedVideo|""});
    $("#pubAuto").onclick=()=>{soloAuto=!soloAuto;cambiarFiltro({bot:""});};$("#pubLimpiar").onclick=()=>{soloAuto=false;busca.value="";cambiarFiltro({...FILTRO_VACIO(),vista:filtro.vista});busca.focus();};
    $("#pubVolver").onclick=()=>{verFicha=false;$("#pubLayout").classList.remove("pub-ver-ficha");enfocarFila();};
    // selector de pradera con buscador (50 praderas no se recorren: se escriben)
    const pb=$<HTMLButtonElement>("#pubPraderaBtn"),pop=$("#pubPraderaPop"),pq=$<HTMLInputElement>("#pubPraderaBusca");
    pb.onclick=()=>{const abrirPop=pop.hidden;cerrarPops();if(abrirPop){pop.hidden=false;pb.setAttribute("aria-expanded","true");pq.value="";pintarPraderas();pq.focus();}};
    pq.oninput=()=>pintarPraderas();
    pq.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();el.querySelector<HTMLButtonElement>("#pubPraderaLista [data-pradera]")?.click();}};
    $("#pubPraderaLista").onclick=e=>{const b=(e.target as HTMLElement).closest<HTMLButtonElement>("[data-pradera]");if(!b)return;cerrarPops();cambiarFiltro({pradera:b.dataset.pradera??"",bot:""});pb.focus();};
    // chips de bot y «más…»
    $("#pubChips").onclick=e=>{
      const t=e.target as HTMLElement,b=t.closest<HTMLButtonElement>("[data-chip-bot]"),mas=t.closest<HTMLButtonElement>("[data-chips-mas]"),auto=t.closest<HTMLButtonElement>("[data-chips-auto]"),fijo=t.closest<HTMLButtonElement>("[data-chips-todos]");
      if(b){cerrarPops();const id=b.dataset.chipBot!;cambiarFiltro({bot:filtro.bot===id?"":id});return;}
      if(auto){soloAuto=!soloAuto;cambiarFiltro({bot:""});return;}
      if(fijo){botFijo="";cambiarFiltro({});return;}
      if(mas){const p=$("#pubBotsPop"),abrirPop=p.hidden;cerrarPops();if(abrirPop){p.hidden=false;mas.setAttribute("aria-expanded","true");const q=$<HTMLInputElement>("#pubBotsBusca");q.value="";pintarBotsPop();q.focus();}}
    };
    // lista virtual: un solo manejador para filas, casillas y botones de fila
    const sc=$("#pubScroll");
    sc.onscroll=()=>pintarVentana();
    $("#pubLista").addEventListener("click",e=>{
      const t=e.target as HTMLElement;
      const ag=t.closest<HTMLButtonElement>("[data-ag-pieza]");if(ag){abrirDeAgenda(ag.dataset.agPieza!);return;}
      if(t.closest("a"))return;
      const b=t.closest<HTMLElement>("[data-pub-select]");if(b)elegir(b.dataset.pubSelect!,true);
    });
    $("#pubLista").addEventListener("change",e=>{const c=(e.target as HTMLElement).closest<HTMLInputElement>("[data-pub-marca]");if(c)marcar(c.dataset.pubMarca!,c.checked);});
    $("#pubListaCab").addEventListener("click",e=>{
      const t=e.target as HTMLElement,ch=t.closest<HTMLButtonElement>("[data-chip-estado]"),fe=t.closest<HTMLButtonElement>("[data-chip-fecha]");
      if(ch)cambiarFiltro({estado:ch.dataset.chipEstado as EstadoFicha|""});
      if(fe)cambiarFiltro({fecha:fe.dataset.chipFecha as FechaFiltro});
      const ag=t.closest<HTMLButtonElement>("[data-chip-agenda]");if(ag){agEstado=ag.dataset.chipAgenda as typeof agEstado;cambiarFiltro({});}
      if(t.closest("[data-pub-limpiar]"))$("#pubLimpiar").click();
    });
    $("#pubListaCab").addEventListener("change",e=>{const c=(e.target as HTMLElement).closest<HTMLInputElement>("[data-marcar-todas]");if(!c)return;if(c.checked)lista.slice(0,LOTE_MAXIMO).forEach(f=>marcadas.add(f.id));else marcadas.clear();keyFicha="";render();});
  };
  const cerrarPops=()=>{el.querySelectorAll<HTMLElement>(".pb-pop-panel").forEach(p=>p.hidden=true);el.querySelectorAll("[aria-controls='pubPraderaPop'],[data-chips-mas]").forEach(b=>b.setAttribute("aria-expanded","false"));};
  document.addEventListener("pointerdown",e=>{if(!el.hidden&&!(e.target as HTMLElement).closest?.(".pb-pop"))cerrarPops();},true);
  const pintarPraderas=()=>{
    const q=normalizar($<HTMLInputElement>("#pubPraderaBusca").value),base=universo(),m=new Map<string,{id:string;nombre:string;n:number;total:number}>();
    for(const f of base){const p=praderaDe(botDe(f)),x=m.get(p.id)??{id:p.id,nombre:p.nombre||"Sin pradera",n:0,total:0};x.total++;if(pideAutorizacion(f))x.n++;m.set(p.id,x);}
    const prs=[...m.values()].filter(p=>!q||normalizar(p.nombre).includes(q)).sort((a,b)=>b.n-a.n||a.nombre.localeCompare(b.nombre));
    $("#pubPraderaLista").innerHTML=(q?"":`<button type="button" data-pradera=""${!filtro.pradera?' aria-current="true"':""}><span>Todas las praderas</span><small>${m.size}</small></button>`)+prs.map(p=>`<button type="button" data-pradera="${esc(p.id)}"${filtro.pradera===p.id?' aria-current="true"':""}><span>${esc(p.nombre)}</span><small>${p.n?`${p.n} por autorizar`:`${p.total} ${p.total===1?"pieza":"piezas"}`}</small></button>`).join("")||`<p class="pub-muted">Ninguna pradera se llama así.</p>`;
  };
  const pintarBotsPop=()=>{
    const q=normalizar(el.querySelector<HTMLInputElement>("#pubBotsBusca")?.value??""),todos=chipsDeBots();
    const caja=el.querySelector<HTMLElement>("#pubBotsLista");if(!caja)return;
    caja.innerHTML=todos.filter(b=>!q||normalizar(b.bot).includes(q)).map(b=>`<button type="button" data-chip-bot="${esc(b.botId)}"${filtro.bot===b.botId?' aria-current="true"':""}><span>${esc(b.bot)}</span><small>${b.n?`${b.n} por autorizar`:"en automático"}</small></button>`).join("")||`<p class="pub-muted">Ningún bot se llama así.</p>`;
  };
  /** Bots de los chips: con algo por autorizar (o, con «En automático», los que publican solos), dentro de la pradera elegida. */
  const chipsDeBots=()=>{
    const base=universo().filter(f=>!filtro.pradera||praderaDe(botDe(f)).id===filtro.pradera);
    if(!soloAuto)return botsConPendientes(base);
    const auto=botsAuto(),pend=new Map(botsConPendientes(base).map(b=>[b.botId,b.n])),nombres=new Map(fichas.map(f=>[botDe(f),f.bot]));
    return [...auto].filter(id=>enAlcanceBot(id)&&(!filtro.pradera||praderaDe(id).id===filtro.pradera)).map(id=>({botId:id,bot:nombres.get(id)??id,n:pend.get(id)??0})).sort((a,b)=>b.n-a.n||a.bot.localeCompare(b.bot));
  };
  // ------------------------------------------------------------ barra y chips
  const renderBarra=()=>{
    const base=universo(),pedir=base.filter(pideAutorizacion).length,nPr=new Set(base.filter(pideAutorizacion).map(f=>praderaDe(botDe(f)).id)).size;
    $("#pubCuenta").textContent=!cargado?(sinRespuesta?"Sin respuesta de Pradera":"Cargando…"):pedir?`${pedir} ${pedir===1?"pide":"piden"} tu autorización${nPr>1?` en ${nPr} praderas`:""}`:"Nada espera tu autorización";
    const ag=resumenAgenda(cuposHoyFiltrados());
    for(const [v] of VISTAS){const t=$<HTMLButtonElement>(`#pubTab-${v}`),on=filtro.vista===v;t.setAttribute("aria-selected",String(on));t.tabIndex=on?0:-1;t.classList.toggle("on",on);
      el.querySelector(`[data-pub-n="${v}"]`)!.textContent=!cargado?"":v==="agenda"?(ag.huecos?`· ${ag.huecos} ${ag.huecos===1?"hueco":"huecos"} hoy`:cuposHoy.length?`(${cuposHoyFiltrados().length})`:""):`(${visibles({vista:v,estado:"",fecha:""}).length})`;}
    const pr=filtro.pradera?universo().map(f=>praderaDe(botDe(f))).find(p=>p.id===filtro.pradera):undefined;
    const prs=new Set(base.map(f=>praderaDe(botDe(f)).id));
    const pb=$<HTMLButtonElement>("#pubPraderaBtn");pb.closest<HTMLElement>(".pb-pop")!.hidden=prs.size<2;
    pb.innerHTML=`Pradera: <b>${esc(pr?(pr.nombre||"Sin pradera"):`Todas (${prs.size})`)}</b> ▾`;pb.classList.toggle("on",!!filtro.pradera);
    $<HTMLSelectElement>("#pubFCanal").innerHTML=[["","Todos los canales"],...ORDEN_REDES.map(r=>[r,NOMBRES_REDES_VIDEO[r]])].map(([v,t])=>`<option value="${v}"${v===filtro.canal?" selected":""}>${t}</option>`).join("");
    $("#pubLimpiar").hidden=!hayFiltro();const nAuto=[...botsAuto()].filter(enAlcanceBot).length,ba=$<HTMLButtonElement>("#pubAuto");ba.hidden=!nAuto&&!soloAuto;ba.classList.toggle("on",soloAuto);ba.setAttribute("aria-pressed",String(soloAuto));ba.innerHTML=`Bots en automático <span class="pb-n">${nAuto}</span>`;
    const al=extra.alcance,fuera=al&&al.ids()?fichas.filter(f=>pideAutorizacion(f)&&!enAlcance(f)).length:0,caja=$("#pubAlcance");
    caja.innerHTML=al?alcanceHtml({modo:al.modo(),pradera:al.pradera(),fuera,hayVarias:al.hayVarias()}):"";caja.hidden=!caja.innerHTML.trim();
    if(al)cablearAlcance(caja,al.cambiar);
  };
  const renderChips=()=>{
    const caja=$("#pubChips"),bots=filtro.vista==="agenda"?[]:chipsDeBots();
    if(filtro.vista==="agenda"){caja.hidden=true;caja.innerHTML="";return;}
    const fijo=botFijo?`<button type="button" class="pb-chip on" data-chips-todos aria-label="Quitar: solo ${esc(fichas.find(f=>botDe(f)===botFijo)?.bot??"este bot")}">Solo ${esc(fichas.find(f=>botDe(f)===botFijo)?.bot??"este bot")} ×</button>`:"";
    // cero pendientes y nadie en automático = la fila no ocupa espacio
    if(!fijo&&(botFijo||!bots.length)){caja.hidden=true;caja.innerHTML="";return;}
    caja.hidden=false;
    const vis=bots.slice(0,MAX_CHIPS_BOT),elegido=filtro.bot&&!vis.some(b=>b.botId===filtro.bot)?bots.find(b=>b.botId===filtro.bot):undefined;
    const chip=(b:{botId:string;bot:string;n:number})=>`<button type="button" class="pb-chip${filtro.bot===b.botId?" on":""}" data-chip-bot="${esc(b.botId)}" aria-pressed="${filtro.bot===b.botId}">${esc(b.bot)}${b.n?` <span class="pb-n">${b.n}</span>`:""}</button>`;
    caja.innerHTML=`${fijo}${botFijo?"":`<span class="pb-chips-tit">${soloAuto?"En automático":"Por autorizar"}</span>${[...vis,...(elegido?[elegido]:[])].map(chip).join("")}
      ${bots.length>MAX_CHIPS_BOT?`<div class="pb-pop"><button type="button" class="pb-chip pb-chip-mas" data-chips-mas aria-haspopup="dialog" aria-expanded="false" aria-controls="pubBotsPop">+ ${bots.length-vis.length} bots más…</button>
        <div class="pb-pop-panel" id="pubBotsPop" role="dialog" aria-label="Buscar bot" hidden><label class="pub-sr" for="pubBotsBusca">Buscar bot</label><input id="pubBotsBusca" type="search" placeholder="Buscar bot" autocomplete="off"><div class="pb-pop-lista" id="pubBotsLista"></div></div></div>`:""}
      `}`;
    const q=el.querySelector<HTMLInputElement>("#pubBotsBusca");
    if(q){q.oninput=()=>pintarBotsPop();q.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();el.querySelector<HTMLButtonElement>("#pubBotsLista [data-chip-bot]")?.click();}};}
  };
  // ------------------------------------------------------------ lista virtual
  const cuposHoyFiltrados=(conEstado=false)=>{const q=normalizar(filtro.texto);return cuposHoy.filter(x=>(!conEstado||!agEstado||(agEstado==="problema"?x.estado==="fallido"||x.estado==="incierto":x.estado===agEstado))&&enAlcanceBot(x.botId)&&(!botFijo||x.botId===botFijo)&&(!filtro.bot||x.botId===filtro.bot)&&(!filtro.pradera||praderaDe(x.botId).id===filtro.pradera)&&(!filtro.canal||x.red===filtro.canal)&&(!q||normalizar(`${x.bot} ${x.titulo??""} ${x.texto} ${praderaDe(x.botId).nombre}`).includes(q))).sort((a,b)=>a.hora.localeCompare(b.hora));};
  const armarFilas=()=>{
    const multi=multiPradera(),pr=(f:FichaPublicacion)=>multi?praderaDe(botDe(f)).nombre:"";
    if(filtro.vista==="agenda"){const ag=cuposHoyFiltrados(true);lista=[];filas=ag.map(x=>({alto:ALTO_AGENDA,html:()=>filaAgendaHtml(x,multi?praderaDe(x.botId).nombre:"")}));}
    else if(filtro.vista==="publicadas"){lista=visibles();const ahora=Date.now();filas=filasPorDia(lista).map(x=>x.tipo==="dia"?{alto:ALTO_DIA,html:()=>`<h4 class="pb-dia">${esc(rotuloDia(x.dia,ahora))} <small>${x.n} ${x.n===1?"publicada":"publicadas"}</small></h4>`}:{alto:ALTO_PUB,id:x.f.id,html:()=>filaPublicadaHtml(x.f,sel,pr(x.f))});lista=filas.filter(x=>x.id).map(x=>lista.find(f=>f.id===x.id)!);}
    else{lista=visibles();filas=lista.map(f=>({alto:ALTO_FILA,id:f.id,html:()=>{const m=marcadas.has(f.id),proc=enCurso.has(f.id);return `<div class="pb-fila${m?" marcada":""}${proc?" en-curso":""}"><label class="pb-check" title="Elegir para el lote (X)"><input type="checkbox" data-pub-marca="${esc(f.id)}"${m?" checked":""} aria-label="Elegir «${esc(f.titulo)}» para el lote"></label>${filaHtml(f,sel,pr(f),proc?"enviando tu decisión…":edadTexto(fechaEspera(f)))}</div>`;}}));}
    offs=[0];for(const x of filas)offs.push(offs[offs.length-1]+x.alto);
  };
  const pintarVentana=()=>{
    const sc=el.querySelector<HTMLElement>("#pubScroll"),caja=el.querySelector<HTMLElement>("#pubLista");if(!sc||!caja)return;
    caja.style.height=`${offs[offs.length-1]}px`;
    if(!filas.length){caja.style.height="";caja.innerHTML=vacioLista();caja.querySelector<HTMLButtonElement>("[data-pub-limpiar]")?.addEventListener("click",()=>$("#pubLimpiar").click());caja.querySelector<HTMLButtonElement>("[data-pub-reintentar]")?.addEventListener("click",()=>$("#pubRefresh").click());caja.querySelector<HTMLButtonElement>("[data-ir-vista]")?.addEventListener("click",e=>cambiarFiltro({vista:(e.currentTarget as HTMLElement).dataset.irVista as Vista}));return;}
    const top=sc.scrollTop,h=sc.clientHeight||600;
    let i0=0;while(i0<filas.length&&offs[i0+1]<top)i0++;
    let i1=i0;while(i1<filas.length&&offs[i1]<top+h)i1++;
    i0=Math.max(0,i0-6);i1=Math.min(filas.length,i1+6,i0+TANDA_LISTA);
    const foco=document.activeElement,enLista=!!foco&&caja.contains(foco),idFoco=(foco as HTMLElement|null)?.closest?.("[data-pub-select],[data-pub-marca]") as HTMLElement|null;
    caja.innerHTML=filas.slice(i0,i1).map((x,k)=>`<div class="pb-v" role="listitem" style="top:${offs[i0+k]}px;height:${x.alto}px">${x.html()}</div>`).join("");
    if(enLista&&idFoco){const s=idFoco.dataset.pubSelect?`[data-pub-select="${CSS.escape(idFoco.dataset.pubSelect)}"]`:`[data-pub-marca="${CSS.escape(idFoco.dataset.pubMarca!)}"]`;caja.querySelector<HTMLElement>(s)?.focus({preventScroll:true});}
  };
  const vacioLista=()=>{
    if(!cargado)return sinRespuesta?`<div class="pub-empty pb-error" role="alert"><h3>No llegaron las publicaciones</h3><p>Pradera no respondió a tiempo. Revisa que la extensión siga activa y vuelve a pedirlas.</p><button type="button" class="btn sm pri" data-pub-reintentar>Reintentar</button></div>`
      :`<div class="pb-cargando" role="status" aria-label="Cargando publicaciones">${Array.from({length:7},()=>`<div class="pb-esq"><span></span><span><i></i><i></i></span></div>`).join("")}</div>`;
    if(hayFiltro())return `<div class="pub-empty"><h3>Ninguna pieza coincide</h3><p>Prueba con otra búsqueda o quita los filtros.</p><button type="button" class="btn sm" data-pub-limpiar>Quitar filtros</button></div>`;
    if(filtro.vista==="pendientes")return `<div class="pub-empty pb-vacio-ok"><h3>Nada espera tu autorización</h3><p>Las piezas que preparen los bots aparecen aquí antes de publicarse, la que más espera primero.</p><button type="button" class="btn sm" data-ir-vista="publicadas">Ver lo publicado</button></div>`;
    if(filtro.vista==="publicadas")return `<div class="pub-empty"><h3>Todavía no hay piezas publicadas</h3><p>Lo que salga, con tu aprobación o en automático, queda aquí por día con su enlace a cada canal.</p></div>`;
    if(filtro.vista==="agenda")return `<div class="pub-empty"><h3>Sin cupos hoy</h3><p>Los bots con cadencia muestran aquí sus cupos del día: huecos, enviados y lo que espera tu aprobación.</p></div>`;
    return `<div class="pub-empty"><h3>Todavía no hay piezas</h3><p>Los videos, láminas y posts de los bots aparecen aquí.</p></div>`;
  };
  const renderCabLista=()=>{
    const caja=$("#pubListaCab"),v=filtro.vista;
    if(v==="agenda"){const todas=cuposHoyFiltrados(),ag=resumenAgenda(todas),nE=(k:string)=>k?todas.filter(x=>k==="problema"?x.estado==="fallido"||x.estado==="incierto":x.estado===k).length:todas.length;
      const chipsAg=CHIPS_AGENDA.map(([k,t])=>nE(k)||agEstado===k?`<button type="button" class="pb-chip${agEstado===k?" on":""}" data-chip-agenda="${k}" aria-pressed="${agEstado===k}">${t} <span class="pb-n">${nE(k)}</span></button>`:"").join("");
      caja.innerHTML=`<p class="pb-cab-txt"><b>Agenda de hoy</b> · ${esc(ag.texto||"sin cupos")}</p><div class="pb-chips-estado" role="group" aria-label="Filtrar la agenda">${chipsAg}</div><p class="pb-cab-nota">Solo informa: las piezas se deciden en su ficha («Abrir pieza»).</p>${archivadas.map(t=>`<p class="pub-note">${esc(t)}</p>`).join("")}`;return;}
    const base=visibles({estado:"",fecha:""});
    const chips=v==="publicadas"?CHIPS_FECHA.map(([k,t])=>{const n=k?visibles({fecha:k}).length:base.length;return `<button type="button" class="pb-chip${filtro.fecha===k?" on":""}" data-chip-fecha="${k}" aria-pressed="${filtro.fecha===k}">${t} <span class="pb-n">${n}</span></button>`;}).join("")
      :CHIPS_ESTADO[v].map(([k,t])=>{const n=k?base.filter(f=>estadoFicha(f)===k).length:base.length;return k&&!n&&filtro.estado!==k?"":`<button type="button" class="pb-chip${filtro.estado===k?" on":""}" data-chip-estado="${k}" aria-pressed="${filtro.estado===k}">${t} <span class="pb-n">${n}</span></button>`;}).join("");
    const todas=v!=="publicadas"&&lista.length?`<label class="pb-check pb-check-todas" title="Elegir las visibles para el lote"><input type="checkbox" data-marcar-todas${marcadas.size&&lista.slice(0,LOTE_MAXIMO).every(f=>marcadas.has(f.id))?" checked":""} aria-label="Elegir ${Math.min(lista.length,LOTE_MAXIMO)===lista.length?`las ${lista.length} piezas visibles`:`las primeras ${LOTE_MAXIMO} piezas visibles`} para el lote"></label>`:"";
    if(!base.length&&!filtro.estado&&!filtro.fecha){caja.innerHTML=`<p class="pb-cab-txt"><b>0 piezas</b></p>`;return;}caja.innerHTML=`<div class="pb-cab-fila">${todas}<p class="pb-cab-txt"><b>${lista.length} ${lista.length===1?"pieza":"piezas"}</b>${v==="pendientes"?" · la que más espera primero":v==="publicadas"?" · por día, lo más nuevo arriba":""}${marcadas.size?` · <b>${marcadas.size} elegidas</b>`:""}</p></div><div class="pb-chips-estado" role="group" aria-label="Filtrar por estado">${chips}</div>`;
  };
  // ------------------------------------------------------------ selección, movimiento y lote
  const posDe=(id:string)=>lista.findIndex(f=>f.id===id);
  const asegurarVisible=(id:string)=>{const i=filas.findIndex(x=>x.id===id),sc=el.querySelector<HTMLElement>("#pubScroll");if(i<0||!sc)return;const y0=offs[i],y1=offs[i+1];if(y0<sc.scrollTop)sc.scrollTop=y0;else if(y1>sc.scrollTop+sc.clientHeight)sc.scrollTop=y1-sc.clientHeight;};
  const enfocarFila=()=>el.querySelector<HTMLElement>(`#pubLista [data-pub-select="${CSS.escape(sel)}"]`)?.focus({preventScroll:true});
  const elegir=(id:string,porClic=false)=>{
    if(!lista.some(f=>f.id===id)&&!fichas.some(f=>f.id===id))return;
    sel=id;fijada=true;canalAbierto="";
    if(porClic){verFicha=true;$("#pubLayout").classList.add("pub-ver-ficha");}
    asegurarVisible(id);pintarVentana();renderDetalle();
    if(porClic&&window.matchMedia?.("(max-width:760px)").matches)$("#pubVolver").focus();
  };
  const mover=(d:number)=>{if(!lista.length)return;const i=posDe(sel),j=Math.max(0,Math.min(lista.length-1,(i<0?(d>0?-1:lista.length):i)+d));elegir(lista[j].id);enfocarFila();};
  /** Tras aprobar, rechazar o devolver: la siguiente pieza (la que se decidió queda marcada «enviando» hasta que el host responda). */
  const avanzar=(id:string)=>{enCurso.add(id);marcadas.delete(id);const i=posDe(id),sig=lista.filter(f=>!enCurso.has(f.id));const nueva=sig.find((f,k)=>posDe(f.id)>i)??sig.at(-1);if(nueva)elegir(nueva.id);else{sel=id;pintarVentana();}};
  const marcar=(id:string,on:boolean)=>{if(on){if(marcadas.size>=LOTE_MAXIMO&&!marcadas.has(id)){renderCabLista();return;}marcadas.add(id);}else marcadas.delete(id);keyFicha="";renderCabLista();pintarVentana();renderDetalle();};
  const marcadasVivas=()=>lista.filter(f=>marcadas.has(f.id));
  const abrirDeAgenda=(piezaId:string)=>{const f=fichas.find(x=>x.registros.some(r=>r.id===PREFIJO_CUPO+piezaId||r.id===piezaId));if(!f)return;Object.assign(filtro,{vista:"todas",estado:"",fecha:"",bot:"",texto:""});$<HTMLInputElement>("#pubBuscar").value="";sel=f.id;fijada=true;render();asegurarVisible(f.id);pintarVentana();};
  // ------------------------------------------------------------ detalle (ficha o lote)
  const abrirCanal=(red:RedVideo|"",enfocar=false)=>{
    canalAbierto=red;
    el.querySelectorAll<HTMLButtonElement>("[data-pub-canal]").forEach(b=>{const on=b.dataset.pubCanal===red;b.setAttribute("aria-expanded",String(on));b.classList.toggle("on",on);});
    el.querySelectorAll<HTMLElement>("[data-pub-panel]").forEach(p=>{p.hidden=p.dataset.pubPanel!==red;});
    el.querySelectorAll<HTMLTextAreaElement>("[data-pub-panel]:not([hidden]) textarea[data-crece]").forEach(crecer);
    if(enfocar&&red)el.querySelector<HTMLElement>(`[data-pub-panel="${red}"] header b`)?.scrollIntoView({block:"nearest"});
  };
  /** Un cuadro de texto crece con su contenido hasta su tope (CSS): el texto del canal se lee sin mover la barra de acciones. */
  const crecer=(t:HTMLTextAreaElement)=>{if(!t.getClientRects().length)return;t.style.height="auto";t.style.height=`${t.scrollHeight+2}px`;};
  const remedir=()=>el.querySelectorAll<HTMLTextAreaElement>("textarea[data-crece]").forEach(crecer);
  window.addEventListener("resize",()=>{if(!el.hidden){remedir();pintarVentana();}});
  const renderDetalle=()=>{
    const main=$("#pubFicha");
    if(filtro.vista==="agenda"){keyFicha="agenda";main.innerHTML="";return;}
    const elegidas=marcadasVivas();
    if(elegidas.length){
      const a=alcanceLote(elegidas,contexto),k=JSON.stringify(["lote",elegidas.map(f=>f.id),a.publicar.length,a.rechazar.length]);if(k===keyFicha)return;keyFicha=k;
      limpiarAudio.forEach(fn=>fn());limpiarAudio=[];previaId="";
      main.innerHTML=loteHtml(a);
      main.querySelectorAll<HTMLButtonElement>("[data-lote-limpiar]").forEach(b=>b.onclick=()=>{marcadas.clear();keyFicha="";render();});
      main.querySelector<HTMLButtonElement>("[data-lote-publicar]")?.addEventListener("click",e=>{const b=e.currentTarget as HTMLButtonElement;b.disabled=true;extra.lote?.({type:"publicaciones:lote",accion:"publicar",piezas:a.publicar.map(x=>({pasos:x.pasos,fuera:x.fuera}))},b);a.publicar.forEach(x=>{enCurso.add(x.f.id);marcadas.delete(x.f.id);});keyFicha="";render();});
      main.querySelector<HTMLButtonElement>("[data-lote-rechazar]")?.addEventListener("click",e=>{const b=e.currentTarget as HTMLButtonElement;b.disabled=true;extra.lote?.({type:"publicaciones:lote",accion:"rechazar",piezas:a.rechazar.map(x=>x.ids)},b);a.rechazar.forEach(x=>{enCurso.add(x.f.id);marcadas.delete(x.f.id);});keyFicha="";render();});
      return;
    }
    const f=fichas.find(x=>x.id===sel);
    const c=f?contexto(f):undefined,i=f?posDe(f.id):-1;
    const nav:NavFicha|undefined=f&&i>=0?{pos:i+1,total:lista.length,pradera:multiPradera()?praderaDe(botDe(f)).nombre:"",delBot:lista.filter(x=>botDe(x)===botDe(f)&&pideAutorizacion(x)).length}:undefined;
    const envio=f?envios.get(claveDe(f)):undefined,k=JSON.stringify([f,c,nav,cargado,sinRespuesta,envio?{fase:envio.fase,r:envio.resultado}:null]);if(k===keyFicha)return;keyFicha=k;
    limpiarAudio.forEach(fn=>fn());limpiarAudio=[];
    previaId=f?.previa?.id??"";
    main.innerHTML=f?fichaHtml(f,c,nav):!cargado?(sinRespuesta?"":`<div class="pub-empty pb-detalle-vacio"><h3>Cargando publicaciones…</h3><p>Primero lo que espera tu autorización.</p></div>`):fichas.length?`<div class="pub-empty pb-detalle-vacio"><h3>Elige una pieza</h3><p>Usa la lista de la izquierda, el buscador (<kbd>/</kbd>) o los filtros.</p></div>`:`<div class="pub-empty pb-detalle-vacio"><h3>Todavía no hay publicaciones</h3><p>Las piezas que preparen los bots (videos, láminas, posts) aparecen aquí: primero lo que espera tu autorización.</p></div>`;
    if(!f)return;
    if(envio){const enlaces:Partial<Record<RedVideo,string>>={};for(const k of canalesDeFicha(f,c)){if(k.e.estado==="publicada"&&k.e.enlace)enlaces[k.red]=k.e.enlace;}main.insertAdjacentHTML("afterbegin",envioHtml(envio,enlaces));
      main.querySelector<HTMLButtonElement>("[data-envio-ok]")?.addEventListener("click",e=>{const b=e.currentTarget as HTMLButtonElement;b.disabled=true;iniciarEnvio(f,envio.pasos,envio.fuera);
        extra.rastro?.("publicar-en-todos",`confirmada en la ficha: ${envio.pasos.map(p=>p.red).join(", ")}`);extra.publicarTodos?.(envio.pasos,b,envio.fuera,true);keyFicha="";renderDetalle();});
      main.querySelector<HTMLButtonElement>("[data-envio-cancel]")?.addEventListener("click",()=>{envios.delete(claveDe(f));extra.rastro?.("publicar-en-todos","la persona canceló la confirmación");keyFicha="";renderDetalle();});
      main.querySelector<HTMLButtonElement>("[data-envio-cerrar]")?.addEventListener("click",()=>{clearTimeout(envio.timer);envios.delete(claveDe(f));keyFicha="";renderDetalle();});}
    main.querySelectorAll<HTMLTextAreaElement>("textarea[data-crece]").forEach(t=>{t.addEventListener("input",()=>crecer(t));});
    main.querySelectorAll<HTMLButtonElement>("[data-pub-nav]").forEach(b=>b.onclick=()=>mover(Number(b.dataset.pubNav)));
    main.querySelectorAll<HTMLButtonElement>("[data-pub-sel-bot]").forEach(b=>b.onclick=()=>{const id=b.dataset.pubSelBot!;lista.filter(x=>botDe(x)===id&&pideAutorizacion(x)).slice(0,LOTE_MAXIMO).forEach(x=>marcadas.add(x.id));keyFicha="";render();});
    main.querySelectorAll<HTMLButtonElement>("[data-pub-not-sent]").forEach(b=>b.onclick=()=>noPublicado(b.dataset.pubNotSent!,b));
    main.querySelectorAll<HTMLButtonElement>("[data-pub-was-sent]").forEach(b=>b.onclick=()=>extra.sePublico?.(b.dataset.pubWasSent!,b));
    main.querySelectorAll<HTMLButtonElement>("[data-pub-copy]").forEach(b=>b.onclick=()=>copiar(b.dataset.pubCopy!,b.dataset.copy==="texto"?"texto":"ruta"));
    main.querySelectorAll<HTMLButtonElement>("[data-pub-approve]").forEach(b=>b.onclick=()=>{
      const id=b.dataset.pubApprove!;
      main.querySelectorAll<HTMLButtonElement>("[data-pub-approve]").forEach(v=>{if(v.dataset.pubApprove===id)v.disabled=true;});
      const red=(b.dataset.red as RedVideo|undefined)??canalesDeFicha(f,contexto(f)).find(x=>x.registro?.id===id)?.red;
      decidir(id,true,b,b.dataset.red as RedVideo|undefined);
      if(red){iniciarEnvio(f,[{id,red,via:"aprobar"}]);keyFicha="";renderDetalle();}
    });
    // pieza de la cola de cupos: el MISMO camino de la cola (aprobar con el texto del cuadro, sacar de la cola, volver a la cola)
    main.querySelectorAll<HTMLButtonElement>("[data-cad-aprobar]").forEach(b=>b.onclick=()=>{const t=main.querySelector<HTMLTextAreaElement>(`#${CSS.escape(b.dataset.textoDe??"")}`);extra.cadencia?.({type:"cadencia:aprobar",id:b.dataset.cadAprobar!,...(t?{texto:t.value}:{})},b);});
    main.querySelectorAll<HTMLButtonElement>("[data-cad-descartar]").forEach(b=>b.onclick=()=>extra.cadencia?.({type:"cadencia:descartar",id:b.dataset.cadDescartar!},b));
    main.querySelectorAll<HTMLButtonElement>("[data-cad-reencolar]").forEach(b=>b.onclick=()=>extra.cadencia?.({type:"cadencia:reencolar",id:b.dataset.cadReencolar!},b));
    // las cuatro decisiones de la pieza: tras pedirla, la ficha pasa sola a la siguiente (revisión en serie)
    main.querySelectorAll<HTMLButtonElement>("[data-pub-reject-ficha]").forEach(b=>b.onclick=()=>{b.disabled=true;const ids=b.dataset.pubRejectFicha!.split(" ").filter(Boolean);if(extra.rechazarPieza)extra.rechazarPieza(ids,b);else ids.filter(id=>!esIdCupo(id)).forEach(id=>decidir(id,false,b));avanzar(f.id);});
    main.querySelectorAll<HTMLButtonElement>("[data-pub-todos]").forEach(b=>b.onclick=()=>{const {pasos,fuera}=planPublicarTodos(canalesDeFicha(f,contexto(f)));if(!pasos.length)return;const cl=claveDe(f);if(envios.get(cl)?.fase==="enviando")return;envios.set(cl,{fase:"confirmar",pasos,fuera});keyFicha="";renderDetalle();});
    main.querySelectorAll<HTMLButtonElement>("[data-pub-del]").forEach(b=>b.onclick=()=>extra.eliminar?.([b.dataset.pubDel!],b));
    main.querySelectorAll<HTMLButtonElement>("[data-pub-del-ficha]").forEach(b=>b.onclick=()=>extra.eliminar?.(b.dataset.pubDelFicha!.split(" ").filter(Boolean),b));
    main.querySelectorAll<HTMLButtonElement>("[data-pub-en]").forEach(b=>b.onclick=()=>{const red=b.dataset.red as RedVideo;extra.publicarEn?.(b.dataset.pubEn!,red,b);iniciarEnvio(f,[{id:b.dataset.pubEn!,red,via:"directo"}]);keyFicha="";renderDetalle();});
    main.querySelectorAll<HTMLButtonElement>("[data-pub-conexiones]").forEach(b=>b.onclick=()=>{cerrar();abrirCuentas?.(botDe(f),b.dataset.pubConexiones as RedVideo);});
    main.querySelectorAll<HTMLButtonElement>("[data-pub-canal]").forEach(b=>b.onclick=()=>abrirCanal(canalAbierto===b.dataset.pubCanal?"":b.dataset.pubCanal as RedVideo,true));
    const guardar=(b:HTMLButtonElement,vaciar:boolean)=>{const t=main.querySelector<HTMLTextAreaElement>(`#${b.dataset.pubGuardar??b.dataset.pubRestaurar}`);if(!t)return;extra.guardarTexto?.(t.dataset.pubTexto!,t.dataset.red as RedVideo,vaciar?"":t.value,b);};
    main.querySelectorAll<HTMLButtonElement>("[data-pub-guardar]").forEach(b=>b.onclick=()=>guardar(b,false));
    pedirOpcionesTt=extra.pedirOpcionesTiktok;
    main.querySelectorAll<HTMLButtonElement>("[data-pub-tt-reintentar]").forEach(b=>b.onclick=()=>{opcionesTt.delete(b.dataset.pubTtReintentar!);keyFicha="";render();});
    main.querySelectorAll<HTMLButtonElement>("[data-pub-tt-guardar]").forEach(b=>b.onclick=()=>{const sl=main.querySelector<HTMLSelectElement>(`#${CSS.escape(b.dataset.sel??"")}`);if(!sl?.value){sl?.focus();sl?.setAttribute("aria-invalid","true");return;}extra.privacidadTiktok?.(b.dataset.pubTtGuardar!,sl.value,b);});
    main.querySelectorAll<HTMLButtonElement>("[data-pub-restaurar]").forEach(b=>b.onclick=()=>guardar(b,true));
    main.querySelectorAll<HTMLButtonElement>("[data-conf-activar]").forEach(b=>b.onclick=()=>extra.confianza?.({type:"confianza:activar",botId:b.dataset.bot!,redes:b.dataset.confActivar!.split(" ").filter(Boolean) as RedVideo[]},b));
    main.querySelectorAll<HTMLButtonElement>("[data-conf-desactivar]").forEach(b=>b.onclick=()=>extra.confianza?.({type:"confianza:desactivar",botId:b.dataset.bot!,red:b.dataset.confDesactivar as RedVideo},b));
    // «Devolver al juez» y «Enviar ajustes propuestos por el juez»: un solo formulario abierto a la vez, encima de la barra.
    const plegar=(abrir?:HTMLElement,boton?:HTMLButtonElement)=>{main.querySelectorAll<HTMLElement>(".pub-juez").forEach(x=>{x.hidden=x!==abrir;});main.querySelectorAll<HTMLButtonElement>("[data-pub-juez-abrir],[data-pub-ajustes-abrir]").forEach(x=>x.setAttribute("aria-expanded",String(x===boton&&!!abrir)));};
    main.querySelectorAll<HTMLButtonElement>("[data-pub-juez-abrir],[data-pub-ajustes-abrir]").forEach(b=>b.onclick=()=>{const p=main.querySelector<HTMLElement>(`#${b.getAttribute("aria-controls")}`)!;const abrir=p.hidden;plegar(abrir?p:undefined,b);if(abrir)p.querySelector<HTMLElement>("textarea,button")?.focus();});
    main.querySelectorAll<HTMLButtonElement>("[data-pub-cancelar]").forEach(b=>b.onclick=()=>plegar());
    main.querySelectorAll<HTMLFormElement>("[data-pub-juez-form]").forEach(fm=>fm.onsubmit=e=>{
      e.preventDefault();const t=fm.querySelector("textarea")!,err=fm.querySelector<HTMLElement>(".pub-error")!,btn=fm.querySelector<HTMLButtonElement>("[type=submit]")!;
      if(!t.value.trim()){err.textContent="Escribe qué viste o qué quieres que evalúe el juez.";err.hidden=false;t.focus();return;}
      err.hidden=true;btn.disabled=true;extra.devolverJuez?.(fm.dataset.pubJuezForm!.split(" ").filter(Boolean),t.value.trim(),"persona",btn);avanzar(f.id);
    });
    main.querySelectorAll<HTMLElement>("[data-pub-medios]").forEach(box=>{const total=Number(box.dataset.pubMedios);let i=0;const pintar=()=>{box.querySelectorAll<HTMLElement>("figure[data-pub-medio]").forEach(fg=>{const k=Number(fg.dataset.pubMedio);fg.hidden=k>=0&&k!==i;if(fg.hidden)fg.querySelector<HTMLMediaElement>("video,audio")?.pause();});const pos=box.querySelector<HTMLElement>("[data-pub-medio-pos]");if(pos)pos.textContent=`${i+1} de ${total}`;};
      box.querySelectorAll<HTMLButtonElement>("[data-pub-medio-nav]").forEach(b=>b.onclick=()=>{i=(i+Number(b.dataset.pubMedioNav)+total)%total;pintar();});});
    main.querySelectorAll<HTMLButtonElement>("[data-pub-pedir-cambio]").forEach(b=>b.onclick=()=>extra.pedirCambio?.({botId:botDe(f),bot:f.bot,titulo:f.titulo,runId:f.registros[0].runId},b));
    main.querySelectorAll<HTMLButtonElement>("[data-pub-ajustes]").forEach(b=>b.onclick=()=>{b.disabled=true;extra.devolverJuez?.(b.dataset.pubAjustes!.split(" ").filter(Boolean),b.dataset.texto!,"juez",b);avanzar(f.id);});
    // pieza que agotó sus correcciones: «Aceptar y publicar igual» / «Editar el video» (el host pide confirmación del IDE antes de seguir)
    main.querySelectorAll<HTMLButtonElement>("[data-pub-ciclo]").forEach(b=>b.onclick=()=>{b.disabled=true;extra.devolverJuez?.(b.dataset.ids!.split(" ").filter(Boolean),"",b.dataset.pubCiclo as "aceptar"|"editar"|"correr",b);});
    // por defecto se abre el canal que pide algo (o el primero publicado): el contenido de ese canal se ve sin un clic de más
    const canales=canalesDeFicha(f,c);
    if(!canalAbierto)canalAbierto=(canales.find(k=>k.cupo?.estado==="por-aprobar"||k.e.estado==="pendiente"||k.e.estado==="revisar")??canales.find(k=>k.e.estado==="publicada")??canales.find(k=>k.editable))?.red??"";
    if(canalAbierto)abrirCanal(canalAbierto);
    const p=f.previa;
    if(p&&!esIdCupo(p.id))p.medios.forEach((m,i)=>{if(m.tipo!=="video")return;const k=`${p.id}:${i}`,r=audios.get(k);if(r)audio(p.id,i,r);else if(!pedidos.has(k)){pedidos.add(k);pedirAudio(p.id,i);}});
  };
  const render=()=>{
    if(el.hidden)return;
    if(!armado)armar();
    
    $("#pubLayout").classList.toggle("pb-tabla",filtro.vista==="publicadas");
    armarFilas();
    $("#pubLayout").classList.toggle("pb-solo-lista",filtro.vista==="agenda"||!filas.length);   // agenda o lista vacía: una sola zona a todo el ancho
    // la selección vive solo sobre lo que se ve: una pieza elegida que dejó de verse no se manda en un lote
    for(const id of [...marcadas])if(!lista.some(f=>f.id===id))marcadas.delete(id);
    // La pieza que la persona eligió sigue abierta aunque cambie de pestaña al publicarse; si no eligió ninguna, la primera de la lista (lo que más espera al autor).
    const elegida=sel?fichas.find(x=>x.id===sel||x.registros.some(r=>r.id===sel)):undefined;
    const f=(elegida&&enAlcance(elegida)&&(lista.includes(elegida)||fijada)?elegida:undefined)??lista.find(x=>!enCurso.has(x.id))??lista[0];
    if(f?.id!==elegida?.id)canalAbierto="";
    sel=f?.id??"";
    $("#pubLayout").classList.toggle("pub-ver-ficha",verFicha&&!!f);
    renderBarra();renderChips();renderCabLista();pintarVentana();renderDetalle();remedir();
  };
  const esperarCarga=()=>{clearTimeout(tCarga);if(cargado)return;tCarga=setTimeout(()=>{if(!cargado){sinRespuesta=true;keyFicha="";render();}},ESPERA_CARGA_MS);};
  const abrir=(bot?:string)=>{if(el.hidden)focus=document.activeElement as HTMLElement;botFijo=bot??"";el.hidden=false;armado=false;keyFicha="";verFicha=false;render();esperarCarga();el.querySelector<HTMLElement>("#pubScroll")?.focus({preventScroll:true});};
  el.addEventListener("keydown",e=>{
    if(e.key==="Escape"){e.stopPropagation();const pop=el.querySelector<HTMLElement>(".pb-pop-panel:not([hidden])");if(pop){cerrarPops();return;}const form=el.querySelector<HTMLElement>(".pub-juez:not([hidden])");if(form){el.querySelector<HTMLButtonElement>(".pub-juez:not([hidden]) [data-pub-cancelar]")?.click();return;}cerrar();return;}
    if(e.key==="Tab"){const a=Array.from(el.querySelectorAll<HTMLElement>("button:not([disabled]),select:not([disabled]),input,textarea,video,audio,a[href],summary")).filter(x=>x.getClientRects().length&&x.tabIndex>=0);if(!a.length)return;const next=e.shiftKey?a.at(-1):a[0];if(document.activeElement===(e.shiftKey?a[0]:a.at(-1))){e.preventDefault();next?.focus();}return;}
    if(e.ctrlKey||e.metaKey||e.altKey||esCampo(e.target))return;
    const k=e.key.toLowerCase(),click=(s:string)=>{const b=el.querySelector<HTMLButtonElement>(`#pubFicha ${s}`);if(b&&!b.disabled){e.preventDefault();b.click();}};
    if(e.key==="/"){e.preventDefault();$("#pubBuscar").focus();return;}
    if(filtro.vista==="agenda")return;
    if(k==="j"||e.key==="ArrowDown"){if((e.target as HTMLElement).closest?.("[role=tablist]"))return;e.preventDefault();mover(1);return;}
    if(k==="k"||e.key==="ArrowUp"){if((e.target as HTMLElement).closest?.("[role=tablist]"))return;e.preventDefault();mover(-1);return;}
    if(k==="x"&&sel&&filtro.vista!=="publicadas"){e.preventDefault();marcar(sel,!marcadas.has(sel));return;}
    if(k==="a")click(marcadas.size?"[data-lote-publicar]":"[data-pub-todos]");
    else if(k==="r")click(marcadas.size?"[data-lote-rechazar]":"[data-pub-reject-ficha]");
    else if(k==="d"&&!marcadas.size)click("[data-pub-juez-abrir]");
  });
  return {abrir,cerrar,audio,repintar(){keyFicha="";render();},
    /** El host terminó (o falló) una acción de publicar: el resultado por canal queda en la ficha, que no se mueve. */
    resultado(r:{botId:string;runId:string;titulo?:string;resultados:NonNullable<EnvioFicha["resultado"]>["resultados"];mensaje:string;nivel:"info"|"warn"|"error"}){
      const cl=`${r.botId}|${r.runId}`,prev=envios.get(cl);clearTimeout(prev?.timer);
      envios.set(cl,{fase:"listo",pasos:prev?.pasos??[],fuera:prev?.fuera??[],resultado:{titulo:r.titulo,mensaje:r.mensaje,nivel:r.nivel,resultados:r.resultados}});keyFicha="";renderDetalle();},
    /** Lista unificada (bandeja + cola de cupos), cupos de hoy y racha de confianza. Devuelve cuántas piezas piden tu autorización (todas las praderas). */
    actualizar(n:PublicacionVista[],m:NonNullable<ContextoFicha["marcas"]>=[],agenda?:Pick<AgendaVista,"filas"|"archivadas">,conf?:EstadoConfianza){
    marcas=m;cuposHoy=agenda?.filas??[];archivadas=agenda?.archivadas??[];confianza=conf;fichas=agruparPublicaciones(n);cargado=true;sinRespuesta=false;clearTimeout(tCarga);
    // lo que se decidió deja de marcarse «enviando» cuando el host responde con la lista nueva
    enCurso.clear();
    // una pieza nueva que espera tu aprobación abre la pantalla (una sola vez); lo aprobado que espera su cupo no
    const esperan=n.filter(p=>p.estado==="pendiente"&&(!p.cupo||p.cupo.estado==="por-aprobar"));
    const nueva=esperan.find(p=>!avisados.has(p.id));
    esperan.forEach(p=>avisados.add(p.id));
    if(nueva&&el.hidden){sel=nueva.id;fijada=true;filtro.vista="pendientes";abrir();}else render();   // la ficha solo se repinta si cambió (no se pierde un texto a medio editar)
    return fichas.filter(pideAutorizacion).length;
  },fallo(){enCurso.clear();keyFicha="";render();},opcionesTiktok(m:{botId:string;opciones?:string[];error?:string}){opcionesTt.set(m.botId,m.opciones?{estado:"ok",opciones:m.opciones}:{estado:"error",error:m.error});keyFicha="";render();}};
}
const normalizar=(s:unknown)=>String(s??"").normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase().trim();
