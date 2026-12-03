import { mismaFamilia } from "../plantillaBot";
import { producirEditorial, esPlantillaEditorial } from "./produccion/editorial";
import { elegirIdea, ideasUsadas, listaDeIdeas, ideasSemilla } from "./produccion/editorialIdeas";
import { elevenMusica as elevenMusicaEditorial } from "./eleven";
import { resolverIdVoz as resolverIdVozEditorial } from "../voces";
import { respaldarVideo } from "./respaldoVideos";
import { bibliotecaMusicaActiva, conAtribucion, guardarAtribucionVideo, leerIndiceMusica, lineaDeAtribucionDeVideo, LIMITE_TEXTO_RED, opcionMusicaBiblioteca } from "./produccion/bibliotecaMusica";
import { esDestinoSocialAPI } from "../redesSociales";
import {juzgarMontaje, huellaMontaje, verificarAudioEdicion, comprobarMovimientoEdicion, fallaDeHallazgo} from "./produccion/juezMontaje";
import * as vscode from "vscode";
import { leerPartitura } from "./partitura";
import { musicaConCache } from "./musicaGenerada";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import cron from "node-cron";
import { entradasFaltantes, avisoFalta, ErrorEntrada, revisarConexiones, avisoConexion } from "./entradas";
import { problemaAuthHttp, referenciaClaveHttp } from "./httpAuth";
import { entradasVaciasQueAlimentan, veredictoVideo, textosDe, datosFaltantes, mensajeFaltantes, revisaDatos, refsOpcionales, nombresDelFlujo } from "./vacio";
import { cardOf } from "../catalog";
import { evaluarCondicion } from "./condicion";
import { construirPunto, guardarPunto, leerPunto, listarPuntos, borrarPunto, planificar, restaurar, explicarFallo, esRetomaFallidaDeSubflujo, recuperarPuntoDeRetomaFallida, type FrameSnap, type ParaleloSnap, type Plan, type PuntoControl } from "./retomar";
import { Candados, alcanceRama, alFallarDe, concurrencia, luegoDe, nombresDe, paraleloQueContiene, problemaParalelo, ramasDe, recursoDe } from "./paralelo";
import type { BrowserStep, DirectorStep, LlmTrace, VarsStep, AiTool, LocalImageStep, LocalVideoStep, VarStep, ConvertStep, ZipStep, CryptoStep, SoundStep, HiggsfieldStep, WebtoonStep, ListenStep, Bot, FlowTemplate, Step, RunEvent, McpStep, LlmStep, LogicStep, NotifyStep, FsStep, ExcelStep, PdfStep, WordStep, WebStep, EmailStep, AiStep, TableStep, HttpStep, TriggerPayload, TriggerKind, TriggerStep, Flow, RunRecord, RunStepRecord, DbStep, ImageStep, VideoStep, VoiceStep, ElevenStep, KbStep, ConnStep, SwitchCase, WebhookInfo, CodeStep, ProgramStep } from "../types";
import type { Databases } from "./db";
import { flowsOf } from "../types";
import { esLecturaEditorial, prepararLecturaEditorial } from "./lecturaEditorial";
import type { GoalPersona, Connection } from "../types";
import type { Notifier } from "./notify";
import type { Store } from "../store";
import type { Connections } from "./llm";
import { loadSkills } from "../agent/skills";
import { skillsParaPaso, textoSkills, skillsDeDirector, skillsDeAnimacion } from "../agent/contextoCapacidades";
import { imagenDeRespuestaMcp, McpManager } from "./mcp";
import { runFs, runExcel, runPdf, runAi, runTable, runHttp, runAggregate, runFilter, runPick, runSplit, asRows, expandPath, matchCase, runSort, runUnique, runLimit, runFields, runMerge, runDate, type ModuleEnv } from "./modules";
import { WebhookServer, hookUrl, type HookRequest, type HookResult } from "./webhook";
import { runWord, runWeb, runEmail, VerificacionWeb, scrapeHtml, looksBlocked } from "./office";
import { laboratorioEditorial } from "./laboratorioEditorial";
import { investigar } from "./investigar";
import { huellaUrl, urlPersonal, destinoPersonal, leerPasosPersonales, type LecturaPersonal } from "./lecturaPersonal";
import { recibirPestana } from "./compartirPestana";
import { composeOnPage, type AvisoPersona } from "./social";
import { enviarPorCanal } from "./avisoCanal";
/** «Si pide iniciar sesión o un CAPTCHA» de la tarjeta: "" = 10 min, "0" = no esperar, otro número = esos minutos (tope 60). */
export const minutosEspera = (v: unknown): number => { const t = String(v ?? "").trim(); if (!t) return 10; const n = Number(t); return Number.isFinite(n) && n > 0 ? Math.min(60, Math.round(n)) : 0; };
import { runBrowser, pasosEscriben, validarBrowser, dominiosDe, lectorSinCabeza } from "./navegador";
import { referencias, hostCalza, hostDe, globalesFaltantes, globalesUsadas, mensajeFaltan, normalizarSitio } from "../variablesGlobales";
import { renderVideo, renderVideoDetailed, voiceTimeline, type VideoAudio } from "./video";
import { producirEpisodio, respaldoConDato, topeDeTarjeta, TOPE_LEGADO_PRODUCCION, MAX_LLAMADAS_TARJETA, nombresInternosDe, BibliotecaProduccion, animadorActual, DIRECTORES, ANCHO_MONTAJE, type Director, type Tecnica, type VisionCritico, type MotorVideo, type EscalerasProduccion, type AnimarEscena, type AudioProduccion, type MedidorAudio, gananciaMusicaMedida, efectosMedidos, DUCK_OBJETIVO_DB, primerGolpeFuerte, transicionesDeSonido, vozLiz } from "./produccion";
import type { PerfilEditable } from "./perfilAgente";
import { buscarSonidos, descargarSonido, juntarCreditos, type OvCfg } from "./openverse";
import { pasoHiggsfield } from "./higgsfieldPaso";
import { GastoDiario } from "./higgsfieldDia";
import { pasoHiggsCli } from "./higgsCliPaso";
import { CLI_CREDITOS_POR_CORRIDA, CLI_CREDITOS_POR_DIA, crearHiggsCli, gastoNuevo, type Ejecutor, type EntornoBin, type HiggsCli } from "./higgsCli";
import { ejecutarProceso, entornoReal, escribirArchivo, fetchDescargaHiggs } from "./higgsCliNodo";
import { modoGenerado } from "./produccion/editorialGenerado";
import { HIGGS_MAX_CLIPS, HIGGS_MAX_USD, HIGGS_MAX_USD_DIA, HIGGS_USD_POR_CLIP, type GastoHiggs, type HiggsFetch } from "./higgsfield";
import { medirAudio, imagenAudio, planosVideo, cortesSugeridos, sincronia, resumenTexto, colocarEfectos, type Medida, type Plano, type TranscripcionLite } from "./oido";
import { compilarGuion, escribirSrt, lineasDeVoz, vocesDeGuion, EFECTOS_MAX, type Guion } from "./guion";
import { generarSfxDelPlan, ioDisco, type SfxUsado } from "./sfxGenerados";
import { nivelDePistas } from "./sonido";
import { guionParaRender } from "./guionRender";
import { prepararSujetos } from "./imagenCapas";
import { withThemeColors, withThemePalette } from "../theme";
import { synthesizeVoice, toLines, voiceClips, audioDuration } from "./voice";
import { dirigir, dirigirConEscalera, escribirHistoria, corregirPorMetricas, clipsPermitidos, validarMovimiento, type LlamarIA, type NivelDirector, type DirectorResultado } from "./director";
import { dirigirPorRoles, ROLES_VIDEO, type DirectorRolesResultado, type RolVideo } from "./directorRoles";
import { escribirSimulacion, abrirValidador, animarEscena, type Validador } from "./simulacion";
import { normalizarHuellas, agregarHuella, huellaDe, compararConHistorial, type HuellasVideo } from "./huellaVisual";
import { normalizar as normalizarLecciones, anotarFallas, anotarCorrida, anotarAvisos, seccionLecciones, nivelInicial, fallasDe, type LeccionesDirector } from "./leccionesDirector";
import { escaleraAutomaticaGoal } from "../agent/objetivoRutas";
import { filaDeLlamada, resumirLlamadas, type LlamadaIA } from "./llamadas";
import { resolverTripulacion, aplicarTripulacionAPaso, asignarEscalera, nuevoCupo, type FuncionTripulacion } from "./tripulacion";

/** Lo aprendido por el Director, global por tipo de dirección (globalStorage/director/lecciones-<op>.json). Sin archivo o ilegible = parte de cero. */
async function leerLecciones(dir: string, op: string): Promise<LeccionesDirector> {
  try { return normalizarLecciones(JSON.parse(await fs.promises.readFile(path.join(dir, "director", `lecciones-${op}.json`), "utf8"))); } catch { return normalizarLecciones({}); }
}
async function guardarLecciones(dir: string, op: string, l: LeccionesDirector): Promise<void> {
  const f = path.join(dir, "director", `lecciones-${op}.json`), tmp = f + ".tmp";
  await fs.promises.mkdir(path.dirname(f), { recursive: true });
  await fs.promises.writeFile(tmp, JSON.stringify(l, null, 1)); await fs.promises.rename(tmp, f);
}
/** Huellas visuales de los últimos videos (globalStorage/director/huellas-video.json, mismo patrón que las lecciones): el control anti-repetición compara contra ellas. */
async function leerHuellas(dir: string): Promise<HuellasVideo> {
  try { return normalizarHuellas(JSON.parse(await fs.promises.readFile(path.join(dir, "director", "huellas-video.json"), "utf8"))); } catch { return normalizarHuellas({}); }
}
async function guardarHuellas(dir: string, h: HuellasVideo): Promise<void> {
  const f = path.join(dir, "director", "huellas-video.json"), tmp = f + ".tmp";
  await fs.promises.mkdir(path.dirname(f), { recursive: true });
  await fs.promises.writeFile(tmp, JSON.stringify(h, null, 1)); await fs.promises.rename(tmp, f);
}
import { planDelDia, planLegible, type PlanDia } from "./rotacion";
import { hojaDeContacto } from "./hoja";
import { runKb } from "./kb";
import type { Accounts } from "./accounts";
import { runConn, tgGetUpdates, telegramPayload, telegramMatches, telegramChatList } from "./connectors";
import { cuentaDeMarca, cuentasDeMarcaEnRed, esRedMarca, puedePublicar, verificarCuentaDeMarca } from "../gruposCuentas";
import { canalesListos, type CanalListo, type CuentaCanal } from "../canalListo";
import { fallasDeAjustes } from "./notasJuez";
import { escribirAtomico } from "./bibliotecaVideo";
import { CiclosJuez, CorrectorPiezas, archivoCiclos, type PedidoCorreccion, type RespuestaCorreccion } from "./cicloJuez";
import { MAX_CORRECCIONES_JUEZ } from "./veredicto";
import type { MontajePrevio } from "./produccion";
import { opService, CONN_WRITES } from "../services";
import { runCode, runProgram, CodeError } from "./code";
import { codeHash, codeProblem, isNodeLang, truthyFlag, maskDeep, maskSecrets, DEFAULT_TIMEOUT_S, MAX_TIMEOUT_S } from "./codeHash";
import { askCodeApproval } from "./codeApproval";
import { cfgFromSettings as cfgVideoSettings, generateLocalVideo, animarEscenas, missingLocalVideo, normalizeLocalVideo, type LocalVideoCfg } from "./videolocal";
import { cfgFromSettings, resolverCfgImagen, normalizeLocalImage, generateLocalImage, missingLocalImage, type LocalImageCfg } from "./imagelocal";
import { promptRecortable, recortarArchivo } from "./collageRecorte";
import { nombreDeMarca, renderizarFicha, renderizarLaminas, renderizarNoticia, ObservacionLamina } from "./fichaDidactica";
import { buscarRedactorLamina, conVueltasDeLamina, indicacionLamina } from "./laminaVuelta";
import { producirTira, resolverFichas, rasterizarAArchivo } from "./produccion/webtoonTira";
import { abrirRasterizador, type Rasterizador } from "./rasterizar";
import { cargarFirma, firmarArchivo } from "./firmaImagen";
import { animadorRemotion, faltaRemotion, SISTEMA_REMOTION, type RemotionCfg } from "./remotion";
import { recortarConComfy } from "./comfyCutout";
import { runVar } from "./almacen";
import { convertir, CONVERT_MAX_CHARS } from "./convertir";
import { zipFiles, unzip } from "./comprimir";
import { hashOf, hmacOf, sameSignature, b64enc, b64dec, encryptBytes, decryptBytes, CRYPTO_MAX_BYTES, HASH_ALGS, HMAC_ALGS } from "./cripto";
import { runVars } from "./variables";
import { acumularLlm, type LlmAcc } from "../llmAcum";
import { medirTarjeta } from "../metricasTarjetas";
import { traceLevel, inputsOf, lapWanted, lapsOmitted, llmForLevel, summarizeSteps, varsUsed, fitRun, LIMITS as TRACE_LIMITS, type TraceLevel } from "./traza";
import { memoryIsRemote } from "./memoria";
import { toolNeedsWrites, type ToolSpec, type ToolOutcome } from "./iaTools";
import type { LlmResult } from "./llm";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { modoPublicacion, esPublicacion, revisionAntesDePublicar, redDeTarjeta, redesDePlantilla, sinRedesActivas, destinoApagado, destinosEfectivos, estadoDeRed, mismaCuenta, huellaImagenes, coincideMedio, textoDeCanal, conflictoDeMarca, NOMBRES_REDES_VIDEO, type BorradorPublicacion, type DestinoVideo, type MedioPublicacion, type OrigenEnvio, type RedVideo } from "../publicaciones";
import { ConfianzaPublicacion, archivoConfianza } from "./confianza";
import type { CuandoCupo } from "../publicacionesUnificada";
import { RevisionesPublicacion, RevisionPendiente, archivoRevisiones, hashArchivoPublicacion } from "./publicaciones";
import { ColaCupos, archivoCadencia, type PiezaEnEspera } from "./cadencia";
import { planArchivarPublicaciones, mover as moverArchivo } from "../archivarPublicaciones";
import { elegirMotorVision, costoDeLlamada } from "./vision";
import { imagenesDe } from "./llm";
import { leerAlta, aplicarAlta } from "./ordenAlta";
import { OrdenesExternas, ESPERA_MS as ESPERA_ORDEN_MS, motivoSinPieza, type CorridaOrden } from "./ordenes";
import { canalEnCola, horasDe, revisionHumanaDeCanal, proximoCupo, conEnlaceDestino, requierePersona, topeEnEspera, agendaDeHoy, type AgendaVista } from "../cadencia";
import { enlacePublicacion } from "../../webview/fichaPublicacion";
import { cargaParaContinuar, publicacionIncompleta } from "./continuarPublicacion";

/** Huella de la URL de un webhook de LinkedIn: sirve para notar que cambió sin guardar la URL (puede llevar un token) en publicaciones.json. */
const huellaWebhook = (url?: string): string | undefined => url ? createHash("sha256").update(url).digest("hex").slice(0, 16) : undefined;

/**
 * FlowRunner: ejecuta una plantilla paso a paso para un bot.
 *  - Disparadores: cron (horario), folder (llega un archivo a una carpeta), drop (archivo arrastrado al bot),
 *    onSave (guardar en el IDE) y manual. El payload de la primera entrada queda en {{trigger.*}}.
 *  - Interpola {{vars.X}}, {{steps.<saveAs>}} y {{trigger.X}} en args/prompts.
 *  - Cada paso emite eventos (el webview los traduce a animaciones).
 *  - Un bot dormido (asleep) no corre por horario, carpeta, onSave, webhook, RSS ni correo; sí a mano.
 *  - Webhook: un servidor local único (ver webhook.ts) que se levanta solo si algún bot despierto tiene un flujo con ese disparador.
 *  - Telegram: un sondeo largo (getUpdates) por (bot, flujo) mientras el bot esté despierto; el offset queda en disco y cada mensaje corre una sola vez.
 *  - RSS y correo: una revisión cada N minutos por (bot, flujo); dispara una vez por entrada nueva y recuerda lo ya visto en disco.
 */
/** Dobles para pruebas y ajustes del motor. */
export interface RunnerDeps {
  /** Adaptador del compositor para pruebas puras o una página autorizada compartida. */
  compose?: typeof composeOnPage;
  skillsBuiltin?: string;
  firmarLectura?:(p:Record<string,unknown>)=>{contenido:string;firma:string};
  carpetaLector?: string;
  /** Pruebas: la configuración de «Imagen local» (si falta se lee de los ajustes pradera.localImage.*). */
  localImageCfg?(): LocalImageCfg;
  /** Pruebas: la configuración de «Video local» (si falta se lee de los ajustes pradera.localImage.exe y pradera.localVideo.*). */
  localVideoCfg?(): LocalVideoCfg;
  /** Pruebas: el estudio Remotion (si falta se lee de los ajustes pradera.remotion.*). */
  remotionCfg?(): RemotionCfg;
  /** Colores del tema activo para los videos cuyo flujo no define `colores` (ver theme.ts → withThemeColors). */
  videoColors?(): import("../types").VideoColors | undefined;
  /** Paleta del tema activo para la escena «camara-pixel» (ver theme.ts → withThemePalette). */
  videoPaleta?(): Record<string, string | string[]> | undefined;
  articles?(url: string, limit: number): Promise<Array<Record<string, unknown>>>;
  mail?(s: EmailStep): Promise<Array<Record<string, unknown>>>;
  /** false = no programa las revisiones de RSS/correo (las pruebas llaman a checkNow a mano). */
  autoPoll?: boolean;
  /** Aviso del IDE cuando entra a la cola una pieza que necesita tu aprobación (los unitarios lo capturan). */
  avisoCupo?: (mensaje: string) => void;
  /** Pruebas: dirección base de la API de Openverse (por defecto la pública). */
  openverseBase?: string;
  /** Pruebas: red y dirección base de Higgsfield (por defecto fetch real y la API pública). */
  higgsfieldFetch?: HiggsFetch; higgsfieldBase?: string;
  /** Pruebas: el proceso y el PATH de la herramienta de terminal de Higgsfield (por defecto el binario real encontrado por PATH). */
  higgsCliEjecutar?: Ejecutor; higgsCliEntorno?: EntornoBin;
  /** Pide a la persona que apruebe el código de una tarjeta (por defecto, el cuadro del IDE; ver codeApproval.ts). Solo se llama en ejecuciones con alguien delante. */
  approveCode?(step: Step, info: { bot: string; template?: string }): Promise<boolean>;
  /** Pruebas: la confirmación única de «iniciar sesión» (por defecto, un cuadro del IDE). */
  confirmarIngreso?(info: { bot: string; plantilla: string; sitio: string }): Promise<boolean>;
  /** Tarjeta Navegador: ruta del Chrome/Edge a usar y, en pruebas, ventana siempre oculta. */
  navegador?: { browser?: string; forzarOculto?: boolean };
  /** antes de cada corrida se vuelve a aplicar (idempotente) la actualización de plantillas editoriales: una ventana con código viejo pudo reescribir el estado compartido. */
  reaplicarPlantillas?(): Promise<void>;
}
const MAX_DEPTH = 5;                   // niveles de «Ejecutar otro flujo» anidados
const MAX_PER_POLL = 20;               // entradas nuevas que una sola revisión puede disparar
const HOOK_QUEUE = 50;                 // ejecuciones de webhook en espera por bot
export class FlowRunner implements vscode.Disposable {
  private readonly _onEvent = new vscode.EventEmitter<RunEvent>();
  readonly onEvent = this._onEvent.event;
  private running = new Set<string>();
  /** Último registro de ejecución de cada bot (lo lee el modo Objetivo) y bots a los que se les pidió detenerse. */
  private lastRec = new Map<string, RunRecord>();
  /**
   * (Bruno 2026-11-28, orden ext-bruno-1 «no-corrio» tras 9 min): la corrida de la orden falló y lanzó su flujo «Si algo falla», cuyo registro pisó
   * `lastRec` antes de que la orden lo leyera. Las corridas que espera una orden se guardan aquí por su id (y, si no parten, el motivo exacto).
   */
  private esperaOrden = new Map<string, { rec?: RunRecord; noCorrio?: string }>();
  /** identidad de ESTA ventana para la marca de corrida entre ventanas (cadencia.ts `marcarCorre`). */
  private readonly ventanaId = `${process.pid}-${Math.random().toString(36).slice(2, 10)}`;
  /** por qué el bot está ocupado: corriendo aquí, o en otra ventana de VS Code según su marca vigente. */
  async motivoOcupado(botId: string): Promise<string | undefined> {
    if (this.running.has(botId)) return "en esta ventana";
    const otra = await this.cupos.otraVentanaCorre(botId, this.ventanaId).catch(() => undefined);
    return otra ? `en otra ventana de VS Code (proceso ${otra.pid}, desde ${otra.desde.slice(11, 16)} UTC)` : undefined;
  }
  private personas = new Map<string, GoalPersona>();
  private objetivosEjecutando = new Set<string>();
  private pedidosPestana = new Map<string, { url: string; objetivo?: string }>();
  private lecturas = new Map<string, { lectura: LecturaPersonal; objetivo?: string; vence: number }>();
  private portales = new Map<string, AbortController>();

  cancelarLectura(id: string) { this.portales.get(id)?.abort(); }
  private lecturaGuardada(bot: Bot, url: string) {
    const guardada = this.lecturas.get(bot.id);
    if (!this.objetivosEjecutando.has(bot.id) || !guardada || guardada.objetivo !== bot.goal?.startedAt || guardada.vence <= Date.now()) return;
    if (guardada.lectura.url !== urlPersonal(url)) return;
    this.lecturas.delete(bot.id);
    return guardada.lectura;
  }
  async abrirPestanaPersonal(bot: Pick<Bot, "id" | "name">, url: string): Promise<LecturaPersonal> {
    if (this.portales.has(bot.id)) throw new Error("Hay una solicitud de lectura abierta para este bot.");
    const ac = new AbortController();
    this.portales.set(bot.id, ac);
    try {
      return await recibirPestana({ url, bot: bot.name, carpeta: this.deps.carpetaLector ?? path.join(this.storageDir, "lector-navegador"),
        abrir: uri => vscode.env.openExternal(vscode.Uri.parse(uri)), signal: ac.signal, firmar: this.deps.firmarLectura });
    } finally { if (this.portales.get(bot.id) === ac) this.portales.delete(bot.id); }
  }
  tieneLectura(id: string, p: GoalPersona) {
    const d = this.lecturas.get(id);
    return !!d && d.objetivo === this.store.bot(id)?.goal?.startedAt && d.vence > Date.now() && huellaUrl(d.lectura.url) === p.solicitud;
  }
  destinoPedido(bot: Bot, persona: GoalPersona) {
    const pedido = this.pedidosPestana.get(bot.id);
    if (pedido && pedido.objetivo === bot.goal?.startedAt && huellaUrl(pedido.url) === persona.solicitud) return pedido.url;
    if (persona.origen && huellaUrl(persona.origen) === persona.solicitud) return persona.origen;
    return undefined;
  }
  guardarLectura(bot: Bot, lectura: LecturaPersonal) {
    const vence = Date.now() + 15 * 60_000;
    this.lecturas.set(bot.id, { lectura, objetivo: bot.goal?.startedAt, vence });
    const id = bot.id;
    setTimeout(() => { if (this.lecturas.get(id)?.vence === vence) this.lecturas.delete(id); }, 15 * 60_000).unref();
    this.pedidosPestana.delete(bot.id);
  }
  private async pedirLectura(bot: Bot, destino: string, tarjeta: string) {
    const url = urlPersonal(destino), u = new URL(url);
    const lectura = this.lecturaGuardada(bot, url);
    if (lectura) return lectura;
    if (!this.objetivosEjecutando.has(bot.id)) return this.waitingOn(bot.id, this.abrirPestanaPersonal(bot, url));
    this.pedidosPestana.set(bot.id, { url, objetivo: bot.goal?.startedAt });
    this.personas.set(bot.id, { tipo: "pestana", solicitud: huellaUrl(url), perfil: "", origen: u.origin + u.pathname, host: u.hostname, dominios: [u.hostname], tarjeta });
    throw new Error("Esperando que compartas la página desde tu navegador.");
  }
  async explorarPersonal(o: {url:string; ancla?:string}, quien: Pick<Bot, "id" | "name">): Promise<import("./navegador").Informe> {
    const lectura = await this.abrirPestanaPersonal(quien, urlPersonal(o.url));
    const texto = await scrapeHtml(lectura.html, { op:"text", url:o.url, selector:o.ancla, maxChars:6000 });
    return { titulo:lectura.titulo, urlInicial:o.url, urlFinal:lectura.url, pideSesion:false, texto:String(texto),
      notas:["Lectura de la pestaña que compartió la persona."], bloqueos:[] };
  }
  private async leerWeb(bot: Bot, step: WebStep) {
    let lectura = this.lecturaGuardada(bot, step.url);
    if (!lectura) {
      try { return await runWeb(step); } catch (e) {
        if (!(e instanceof VerificacionWeb)) throw e;
        if (step.op === "articles" && step.alVerificar === "omitir") {
          this.out.appendLine("  [web] Fuente omitida: requiere verificación humana.");
          return [];
        }
        lectura = await this.pedirLectura(bot, step.url, step.title || step.id);
      }
    }
    return scrapeHtml(lectura.html, { ...step, url:lectura.url });
  }
  /** «Investigar a fondo»: el artículo principal que pide verificación o da 401/403 se lee con el navegador sin cabeza (dentro de investigar); NUNCA se pide a la persona (corrida desatendida). */
  private async investigarWeb(bot: Bot, step: WebStep, env: ModuleEnv) {
    const leerArticulo = async (url: string) => {
      const guardada = this.lecturaGuardada(bot, url);
      if (guardada) return guardada.html;
      const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; PraderaBot/0.3)", accept: "text/html,application/xhtml+xml,*/*;q=0.8", "accept-language": "es-CL,es;q=0.9" }, redirect: "follow", signal: AbortSignal.timeout(15_000) });
      const html = await res.text();
      if (looksBlocked(html)) throw new Error("la página pide una verificación humana");   // desatendido: no se espera a nadie; investigar() prueba el navegador sin cabeza y sigue sin el artículo
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return html;
    };
    const carpeta = String(step.pdf ?? "si").trim().toLowerCase() === "no" ? "" : expandPath(String(step.carpeta || "~/Pradera/investigacion"), env);
    return investigar({ ...step, carpeta }, { leerArticulo, lectorNavegador: async () => lectorSinCabeza({ perfilesBase: this.perfilesBase }), log: l => this.out.appendLine(`  ${l}`) });
  }
  /** Modo Objetivo: lo que la última ejecución necesita de la persona en el navegador (se entrega una vez). */
  personaPendiente(botId: string) { const p = this.personas.get(botId); this.personas.delete(botId); return p; }
  /** Carpeta donde viven los perfiles del navegador. */
  get perfilesBase() { return this.storageDir; }
  private higgsDia?: GastoDiario;      // tope diario de Higgsfield por cuenta (persistido en storageDir/higgsfield)
  private higgsCreditos?: GastoDiario; // tope diario de CRÉDITOS de la herramienta de terminal (storageDir/higgsfield/higgsfield-creditos.json)
  /**
   * Higgsfield por su herramienta de terminal, con los topes de créditos (por corrida y por día, `pradera.higgsfield.creditosPorCorrida` / `creditosPorDia`).
   * El contador de la corrida es UN objeto (`ctx.higgs.cli`) que viaja por referencia a todo subflujo y rama: las reservas son síncronas antes de cada espera.
   */
  private higgsCli(ctx: Ctx): HiggsCli {
    const cfg = vscode.workspace.getConfiguration("pradera"), cuenta = (v: unknown, def: number) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : def; };
    const g = (ctx.higgs ??= { clips: 0, usd: 0 }), gasto = (g.cli ??= gastoNuevo()), porCorrida = cuenta(cfg.get("higgsfield.creditosPorCorrida"), CLI_CREDITOS_POR_CORRIDA), porDia = cuenta(cfg.get("higgsfield.creditosPorDia"), CLI_CREDITOS_POR_DIA);
    const dir = path.join(this.storageDir, "higgsfield"), dia = (this.higgsCreditos ??= new GastoDiario(dir, undefined, path.join(dir, "higgsfield-creditos.json"), true));
    return crearHiggsCli({ ejecutar: this.deps.higgsCliEjecutar ?? ejecutarProceso, entorno: this.deps.higgsCliEntorno ?? entornoReal(), fetch: this.deps.higgsfieldFetch ?? fetchDescargaHiggs, escribir: escribirArchivo,
      control: { gasto, topes: { porCorrida, porDia }, dia: { reservar: n => dia.reservar("cli", n, porDia), ajustar: x => dia.ajustar("cli", x, porDia), devolver: n => dia.devolver("cli", n), gastadoHoy: () => dia.gastadoHoy("cli") } },
      anotarTrabajo: trabajo => { ctx.creditosHiggs = (ctx.creditosHiggs ?? 0) + trabajo.creditos; },
      log: l => this.out.appendLine(`  [higgsfield] ${l}`) });
  }
  /**
   * El compositor web necesita a la persona (sesión o CAPTCHA): aviso en el IDE (sin bloquear) y, si la tarjeta lo pide, por WhatsApp o correo.
   * Pradera no resuelve la verificación: solo avisa y el compositor espera con la ventana abierta.
   */
  private async avisarPersona(bot: Bot, a: AvisoPersona, avisarA: string): Promise<void> {
    const que = a.motivo === "sesion" ? "pide iniciar sesión" : "pide resolver una verificación (CAPTCHA)";
    const msg = `${bot.name}: ${a.red} ${que} en la ventana abierta (perfil «${path.basename(a.perfil)}»). Resuélvelo tú; sigo sola cuando termines (espero hasta ${a.minutos} min).`;
    this.out.appendLine(`  [publicación] aviso: ${msg}`);
    void vscode.window.showWarningMessage(msg);
    if (!avisarA || !this.notifier) return;
    await enviarPorCanal(this.notifier, avisarA, `${bot.name}: ${a.red} te necesita`, msg);
  }
  /** Bots con un aviso de aprobación abierto (código, «Esperar aprobación», confirmar escritura): para marcarlos aunque estén en otra pradera. */
  private waiting = new Map<string, number>();
  private readonly _onWaiting = new vscode.EventEmitter<void>();
  readonly onWaiting = this._onWaiting.event;
  get waitingIds(): string[] { return [...this.waiting.keys()]; }
  private async waitingOn<T>(botId: string, p: Promise<T>): Promise<T> {
    this.waiting.set(botId, (this.waiting.get(botId) ?? 0) + 1); this._onWaiting.fire();
    try { return await p; }
    finally { const n = (this.waiting.get(botId) ?? 1) - 1; if (n > 0) this.waiting.set(botId, n); else this.waiting.delete(botId); this._onWaiting.fire(); }
  }
  /** « (pradera «X»)» cuando hay varias praderas: así un aviso dice en cuál vive el bot. */
  private where(bot: Bot): string { return this.store.praderaLabel?.(bot) ?? ""; }
  private cancelled = new Set<string>();
  private queue = new Map<string, Array<{ input: Partial<TriggerPayload>; flow?: string }>>();
  private jobs = new Map<string, cron.ScheduledTask>();
  private watchers = new Map<string, fs.FSWatcher>();
  private seen = new Map<string, number>();
  private scheduleKey = "";
  readonly mcp: McpManager;
  private timers = new Map<string, Array<ReturnType<typeof setTimeout>>>();
  private polling = new Set<string>();
  private tgLoops = new Map<string, AbortController>();
  private lastMsg = new Map<string, Record<string, unknown>>();
  private lastHook = new Map<string, HookRequest>();
  private hooksWanted = false;
  private warnedPort = "";
  /** Sondeos de Telegram que ya avisaron «sin lista de chats permitidos» (una vez por bot y flujo mientras Pradera esté abierto). */
  private tgWarned = new Set<string>();
  private readonly _onHooks = new vscode.EventEmitter<void>();
  /** Cambió el estado del servidor de webhooks (se levantó, se apagó, puerto ocupado). */
  readonly onHooks = this._onHooks.event;
  readonly hooks: WebhookServer;
  /** Termina cuando el servidor de webhooks quedó como corresponde al estado actual. */
  hooksReady: Promise<void> = Promise.resolve();
  private subs: vscode.Disposable[] = [];
  readonly publicaciones: RevisionesPublicacion;
  readonly publicacionesReady: Promise<void>;
  /** Contador de correcciones del juez por pieza (bot + corrida), persistido junto a la bandeja: vueltas automáticas + manuales, tope MAX_CORRECCIONES_JUEZ. */
  readonly ciclos: CiclosJuez;
  readonly ciclosReady: Promise<void>;
  /** «Devolver al juez» / «Enviar ajustes del juez»: relanza la corrección de la pieza retomando su corrida; una en cola por bot. */
  readonly corrector: CorrectorPiezas;
  private readonly _onPublicaciones = new vscode.EventEmitter<void>();
  readonly onPublicaciones = this._onPublicaciones.event;
  /** Cola de cupos por bot y canal (src/runner/cadencia.ts). */
  readonly cupos: ColaCupos;
  readonly cuposReady: Promise<void>;
  /** Racha y modo automático por bot y canal (src/confianza.ts): la ÚNICA puerta que levanta la revisión humana de un canal. */
  readonly confianza: ConfianzaPublicacion;
  readonly confianzaReady: Promise<void>;
  private timerCadencia?: ReturnType<typeof setInterval>;
  /** órdenes externas de corrida (`<globalStorage>/ordenes/`, src/runner/ordenes.ts). */
  readonly ordenes: OrdenesExternas;
  private timerSincro?: ReturnType<typeof setInterval>;
  private vigiaOrdenes?: fs.FSWatcher;

  constructor(private store: Store, private conns: Connections, private out: vscode.OutputChannel, private storageDir: string, private notifier?: Notifier, private dbs?: Databases, private deps: RunnerDeps = {}, private accounts?: Accounts) {
    this.publicaciones=new RevisionesPublicacion(archivoRevisiones(path.join(storageDir,"publicaciones")),()=>this._onPublicaciones.fire(),m=>this.out.appendLine(m));
    this.publicacionesReady=this.publicaciones.cargar();
    this.ciclos=new CiclosJuez(archivoCiclos(path.join(storageDir,"publicaciones")),{cambio:()=>this._onPublicaciones.fire(),
      // si el contador se pierde, las piezas que ya tienen registro en la bandeja (veredictos previos) no reciben vueltas de regalo
      piezasConHistorial:async()=>{await this.publicacionesReady;return this.publicaciones.lista().filter(x=>x.botId&&x.runId).map(x=>({botId:x.botId,runId:x.runId,enAjustes:x.estado==="ajustes"}));},
      aviso:t=>{this.out.appendLine(`[juez] ${t}`);void vscode.window.showWarningMessage(t);}});
    this.ciclosReady=this.ciclos.cargar().catch(e=>this.out.appendLine(`[juez] ${(e as Error).message}`));
    this.corrector=new CorrectorPiezas(this.ciclos,{corriendo:id=>this.running.has(id),bloqueo:(b,r)=>this.bloqueoCorreccion(b,r),retomable:(b,r)=>this.motivoNoRetomable(b,r),lanzar:p=>this.lanzarCorreccion(p),aviso:t=>this.out.appendLine(t)});
    void this.publicacionesReady.then(async()=>{const h=await this.publicaciones.repararHuerfanas();if(h.retiradas.length||h.enlazadas.length)this.out.appendLine(`[publicaciones] revisiones sin video ni título: ${h.enlazadas.length} enlazada(s) de nuevo al video de su corrida y ${h.retiradas.length} duplicada(s) retirada(s) de la bandeja (siguen en el historial de la pieza).`);const r=await this.publicaciones.repararEnlaces(async(b,p)=>!!(await leerPunto(this.storageDir,b,p).catch(()=>undefined)));if(r.length)this.out.appendLine(`[publicaciones] ${r.length} revisión(es) pendiente(s) enlazadas de nuevo a su punto de control (las demás redes de la misma corrida).`);}).catch(e=>this.out.appendLine(`[publicaciones] no pude reparar enlaces: ${e instanceof Error?e.message:e}`));
    void this.publicacionesReady.then(()=>this.respaldarPublicadas()).catch(e=>this.out.appendLine(`[respaldo] ${e.message}`));
    void this.publicacionesReady.catch(e=>this.out.appendLine(`[publicaciones] ${e.message}`));
    // Cadencia por canal (src/cadencia.ts): cola de cupos persistida junto a la bandeja; el publicador revisa cada minuto.
    this.cupos=new ColaCupos(archivoCadencia(path.join(storageDir,"publicaciones")),()=>this._onPublicaciones.fire());
    this.cuposReady=this.cupos.cargar().catch(e=>this.out.appendLine(`[cadencia] ${(e as Error).message}`));
    this.confianza=new ConfianzaPublicacion(archivoConfianza(path.join(storageDir,"publicaciones")),()=>this._onPublicaciones.fire());
    this.confianzaReady=this.confianza.cargar().catch(e=>this.out.appendLine(`[confianza] ${(e as Error).message}`));
    if(this.deps.autoPoll!==false){const t=setInterval(()=>void this.tickCadencia(),60_000);(t as {unref?:()=>void}).unref?.();this.timerCadencia=t;}
    // órdenes externas (el equipo deja un JSON y la extensión lo corre como «Ejecutar bot ahora») y bandeja compartida entre ventanas
    this.ordenes=new OrdenesExternas({dir:(v=>v?path.join(storageDir,"ordenes","v"+v):path.join(storageDir,"ordenes"))((vscode as any).extensions?.getExtension?.("pradera.pradera")?.packageJSON?.version as string|undefined),/* carpeta por versión: una ventana con código viejo no toma órdenes escritas para el nuevo */reclamar:k=>this.cupos.reclamarClave(k),
      flujosDe:id=>{const b=this.store.bot(id);if(!b)return undefined;const tpl=this.tplOf(b);return tpl?flowsOf(tpl).map(f=>f.id):[];},
      ocupado:id=>this.motivoOcupado(id),correr:(b,f,r)=>this.correrOrden(b,f,r),alta:async o=>{const l=leerAlta(o);return l.alta?{...await aplicarAlta(this.store,l.alta)}:{estado:"invalida" as const,error:l.motivo};},log:l=>this.out.appendLine(l)});
    if(this.deps.autoPoll!==false){
      const activas=()=>vscode.workspace.getConfiguration("pradera").get<boolean>("ordenes.activas",true)!==false;
      const sondear=()=>{if(activas())void Promise.all([this.publicacionesReady,this.cuposReady]).then(()=>this.ordenes.sondear());};
      // cada 4 s: la bandeja y el contador del juez se releen (otras ventanas) y se revisan las órdenes; el vigía de carpeta solo adelanta la revisión
      const t=setInterval(()=>{void this.publicaciones.sincronizar().catch(()=>undefined);void this.ciclos.sincronizar().catch(()=>undefined);sondear();},4_000);(t as {unref?:()=>void}).unref?.();this.timerSincro=t;
      try{fs.mkdirSync(this.ordenes.carpeta,{recursive:true});this.vigiaOrdenes=fs.watch(this.ordenes.carpeta,()=>setTimeout(sondear,ESPERA_ORDEN_MS));this.vigiaOrdenes.on("error",()=>undefined);}catch{/* sin vigía: queda el sondeo */}
      sondear();          // órdenes que llegaron con VS Code cerrado
    }
    this.mcp = new McpManager(out);
    this.hooks = new WebhookServer({
      token: async id => this.store.webhookToken?.(id),
      accept: (b, fl, req) => this.acceptHook(b, fl, req),
      log: l => this.out.appendLine(l),
    });
    store.onChange(() => this.reschedule());
    const onCfg = (vscode.workspace as { onDidChangeConfiguration?: typeof vscode.workspace.onDidChangeConfiguration }).onDidChangeConfiguration;
    if (onCfg) this.subs.push(onCfg(e => { if (e.affectsConfiguration("pradera.webhook")) this.hooksReady = this.syncHooks(); }));
    this.reschedule();
  }

  // ---------------------------------------------------------------- webhooks
  private async respaldarPublicadas(id?: string) {
    const raiz = vscode.workspace.getConfiguration("pradera").get<string>("publicaciones.respaldoVideos","").trim();
    if (!raiz) return;
    for (const p of this.publicaciones.lista()) {
      if (id && p.id !== id || p.estado !== "publicada") continue;
      try { await respaldarVideo(raiz,p); }
      catch(e) { this.out.appendLine(`[respaldo] ${p.bot} · ${p.id}: ${(e as Error).message}. Se reintentará al abrir Pradera.`); }
    }
  }
  private hookPort(): number { const p = Number(vscode.workspace.getConfiguration("pradera").get("webhook.port", 5678)); return Number.isInteger(p) && p >= 0 && p <= 65535 ? p : 5678; }
  private async syncHooks(): Promise<void> {
    try {
      if (!this.hooksWanted) { await this.hooks.stop(); return; }
      for (const bot of this.store.bots) if (!bot.asleep && this.hookFlows(bot).length) await this.store.webhookToken?.(bot.id, true);
      const port = this.hookPort();
      await this.hooks.start(port);
      if (this.hooks.error && this.warnedPort !== `${port}:${this.hooks.error}`) {
        this.warnedPort = `${port}:${this.hooks.error}`;
        vscode.window.showWarningMessage(`Pradera no pudo recibir webhooks: ${this.hooks.error}. Cambia el puerto en Ajustes → pradera.webhook.port o cierra el otro programa. El resto de Pradera sigue funcionando.`);
      }
    } catch (e) { this.out.appendLine(`[webhook] ${e instanceof Error ? e.message : e}`); }
    finally { this._onHooks.fire(); }
  }
  private hookFlows(bot: Bot): Flow[] { const tpl = this.tplOf(bot); return tpl ? flowsOf(tpl).filter(fl => (fl.steps[0] as TriggerStep | undefined)?.trigger === "webhook") : []; }
  /** Direcciones de los webhooks de cada bot, para el panel. El token no va aquí. */
  webhookInfo(): WebhookInfo {
    const port = this.hooks.port || this.hookPort();
    const hooks: WebhookInfo["hooks"] = {};
    for (const bot of this.store.bots) { const fl = this.hookFlows(bot); if (fl.length) hooks[bot.id] = fl.map(x => ({ flow: x.id, name: x.name, url: hookUrl(port, bot.id, x.id) })); }
    return { port, listening: this.hooks.listening, error: this.hooks.error, hooks };
  }
  /** Llega un POST ya autenticado: lo deja corriendo (o en cola si el bot está ocupado) y devuelve el id de la ejecución. */
  private acceptHook(botId: string, flowId: string, req: HookRequest): HookResult {
    const bot = this.store.bot(botId);
    const flow = bot && !bot.asleep ? this.hookFlows(bot).find(x => x.id === flowId) : undefined;
    if (!bot || !flow) return { status: 404, error: bot?.asleep ? "El bot está dormido" : "Ese flujo no existe o no tiene disparador Webhook" };
    if ((this.queue.get(botId)?.length ?? 0) >= HOOK_QUEUE) return { status: 429, error: "El bot tiene demasiadas ejecuciones en espera; intenta más tarde" };
    const run = newRunId();
    this.lastHook.set(`${botId}:${flowId}`, req);
    this.out.appendLine(`[webhook] llegó un POST para ${bot.name} · ${flow.name}`);
    this.run(botId, { type: "webhook", body: req.body, ...(req.raw !== undefined ? { raw: req.raw } : {}), query: req.query, headers: req.headers, method: req.method, runId: run }, flowId).catch(() => {});
    return { status: 202, run };
  }

  // ---------------------------------------------------------------- RSS y correo
  /** Entradas actuales de la fuente de un disparador rss/email, de la más antigua a la más nueva, cada una con su clave única. */
  private async fetchItems(bot: Bot, trig: TriggerStep, vars: Record<string, string>): Promise<{ source: string; items: Array<{ key: string; data: Record<string, unknown> }> }> {
    const c: Ctx = { vars, steps: {}, trigger: {} };
    const limit = Math.min(200, Math.max(1, Number(interpolate(String(trig.limit ?? ""), c)) || (trig.trigger === "rss" ? 30 : 10)));
    if (trig.trigger === "rss") {
      const url = interpolate(trig.url ?? "", c).trim();
      if (!url) throw new Error("falta la dirección del RSS (revisa las entradas del bot)");
      const rows = this.deps.articles ? await this.deps.articles(url, limit) : await runWeb({ id: "rss", kind: "web", title: "RSS", op: "articles", url, limit }) as Array<Record<string, unknown>>;
      return { source: `rss:${url}`, items: (Array.isArray(rows) ? rows : []).map(r => ({ key: String(r.url || `${r.titulo}|${r.fecha}`), data: r })).filter(x => x.key && x.key !== "undefined|undefined").reverse() };
    }
    const s = interpolateDeep({ id: "correo", kind: "email", title: "Correo", op: "list", host: trig.host ?? "", user: trig.user ?? "", pass: trig.pass ?? "", port: trig.port, mailbox: trig.mailbox || undefined, unseen: true, limit }, c) as EmailStep;
    if (!s.host || !s.user) throw new Error("faltan el servidor o la cuenta de correo (revisa las entradas del bot)");
    if (!s.pass) throw new Error("falta la contraseña del correo: ejecuta el bot a mano una vez para guardarla");
    const rows = this.deps.mail ? await this.deps.mail(s) : await runEmail(s, this.env(bot)) as Array<Record<string, unknown>>;
    return { source: `email:${s.host}:${s.user}:${s.mailbox ?? "INBOX"}`, items: (Array.isArray(rows) ? rows : []).map(r => ({ key: String(r.messageId || `uid:${r.uid}`), data: r })) };
  }
  private seenFile(botId: string, flowId: string) { return path.join(this.storageDir, "vistos", `${botId.replace(/[^\w-]/g, "_")}-${flowId.replace(/[^\w-]/g, "_")}.json`); }
  /**
   * Revisa ahora la fuente de un flujo con disparador RSS o correo y lanza una ejecución por cada entrada nueva. Devuelve cuántas lanzó.
   * La primera revisión de una fuente solo toma nota de lo que ya hay (no dispara nada). Una revisión a la vez por bot.
   */
  async checkNow(botId: string, flowId: string): Promise<number> {
    const bot = this.store.bot(botId);
    if (!bot || bot.asleep || this.polling.has(botId)) return 0;
    this.polling.add(botId);
    try {
      const tpl = this.tplOf(bot), flow = tpl && flowsOf(tpl).find(x => x.id === flowId), trig = flow?.steps[0] as TriggerStep | undefined;
      if (!tpl || !flow || !trig || (trig.trigger !== "rss" && trig.trigger !== "email")) return 0;
      const vars = (await this.store.quietVars?.(bot, tpl)) ?? this.store.plainVars(bot, tpl);
      const { source, items } = await this.fetchItems(bot, trig, vars);
      const file = this.seenFile(botId, flowId);
      let state: { source?: string; keys?: string[] } = {};
      try { state = JSON.parse(await fs.promises.readFile(file, "utf8")); } catch { /* primera vez */ }
      const first = state.source !== source, seen = new Set(first ? [] : state.keys ?? []);
      const fresh = items.filter((x, i) => !seen.has(x.key) && items.findIndex(y => y.key === x.key) === i);
      const fire = first ? [] : fresh.slice(0, MAX_PER_POLL);
      for (const x of first ? fresh : fire) seen.add(x.key);
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      await fs.promises.writeFile(file, JSON.stringify({ source, keys: [...seen].slice(-3000) }));     // se anota ANTES de correr: nunca dos veces la misma entrada
      const what = trig.trigger === "rss" ? "entradas" : "correos";
      if (first) this.out.appendLine(`[${trig.trigger}] ${bot.name} · ${flow.name}: primera revisión, ${fresh.length} ${what} ya existentes quedan como vistos`);
      else if (fire.length) this.out.appendLine(`[${trig.trigger}] ${bot.name} · ${flow.name}: ${fire.length} ${what} nuevos`);
      // cada ventana de VS Code revisa el mismo RSS o correo y el archivo de vistos no es atómico entre ellas: reclamo por entrada (mismo mecanismo de la cola de cupos)
      let corridas = 0;
      for (const x of fire) {
        let gana = true;
        try { gana = await this.cupos.reclamarClave(`${trig.trigger}|${botId}|${flowId}|${new Date().toISOString().slice(0, 10)}|${createHash("sha1").update(String(x.key)).digest("hex")}`); } catch { gana = true; }
        if (!gana) { this.out.appendLine(`[${trig.trigger}] ${bot.name} · ${flow.name}: otra ventana de VS Code ya tomó esa entrada; esta no corre.`); continue; }
        corridas++;
        await this.run(botId, trig.trigger === "rss" ? { type: "rss", item: x.data } : { type: "email", mail: x.data }, flowId).catch(() => {});
      }
      return corridas;
    } catch (e) { this.out.appendLine(`[revisión] ${bot.name}: ${e instanceof Error ? e.message : e}`); return 0; }
    finally { this.polling.delete(botId); }
  }
  /** Para «Ejecutar ahora» y la prueba del editor: la entrada más reciente como muestra, sin tocar lo ya visto. */
  private async sample(bot: Bot, flow: Flow, vars: Record<string, string>): Promise<Partial<TriggerPayload>> {
    const trig = flow.steps[0] as TriggerStep | undefined;
    if (trig?.trigger === "webhook") { const h = this.lastHook.get(`${bot.id}:${flow.id}`); return h ? { body: h.body, ...(h.raw !== undefined ? { raw: h.raw } : {}), query: h.query, headers: h.headers, method: h.method } : {}; }
    if (trig?.trigger === "telegram") { const m = this.lastMsg.get(`${bot.id}:${flow.id}`); return m ? { message: m } : {}; }
    if (trig?.trigger !== "rss" && trig?.trigger !== "email") return {};
    try { const last = (await this.fetchItems(bot, trig, vars)).items.at(-1)?.data; return last ? (trig.trigger === "rss" ? { item: last } : { mail: last }) : {}; }
    catch (e) { this.out.appendLine(`[muestra] ${e instanceof Error ? e.message : e}`); return {}; }
  }

  // ---------------------------------------------------------------- Telegram
  private tgFile(botId: string, flowId: string) { return path.join(this.storageDir, "vistos", `tg-${botId.replace(/[^\w-]/g, "_")}-${flowId.replace(/[^\w-]/g, "_")}.json`); }
  /**
   * Una vuelta de sondeo de Telegram para un flujo con ese disparador: pide los mensajes nuevos (espera hasta `timeout` s), anota el offset en disco
   * ANTES de correr (nunca dos veces el mismo mensaje) y lanza una ejecución por cada mensaje que pase el filtro. La primera vez solo toma nota de lo pendiente.
   * Devuelve cuántas ejecuciones lanzó. Con `strict` los errores se propagan (el bucle los usa para esperar más); si no, se anotan en el registro.
   */
  async pollTelegram(botId: string, flowId: string, timeout = 0, strict = false, signal?: AbortSignal): Promise<number> {
    const bot = this.store.bot(botId), key = `tg:${botId}:${flowId}`;
    if (!bot || bot.asleep || this.polling.has(key)) return 0;
    this.polling.add(key);
    try {
      const tpl = this.tplOf(bot), flow = tpl && flowsOf(tpl).find(x => x.id === flowId), trig = flow?.steps[0] as TriggerStep | undefined;
      if (!tpl || !flow || trig?.trigger !== "telegram") return 0;
      if (!this.accounts) throw new Error("Cuentas no disponibles");
      const vars = (await this.store.quietVars?.(bot, tpl)) ?? this.store.plainVars(bot, tpl), c: Ctx = { vars, steps: {}, trigger: {} };
      const { account, secrets } = await this.accounts.resolve(interpolate(trig.account ?? "", c).trim(), "telegram");
      const chat = telegramChatList(interpolate(trig.chat ?? "", c), interpolate(trig.chats ?? "", c)).join(","), prefix = interpolate(trig.prefix ?? "", c), file = this.tgFile(botId, flowId);
      if (!chat && !this.tgWarned.has(key)) { this.tgWarned.add(key); this.out.appendLine(`[telegram] AVISO ${bot.name} · ${flow.name}: no hay lista de «Chats permitidos»; este bot le responde a CUALQUIER persona que le escriba por Telegram. Define los ids de chat permitidos en el disparador.`); }
      let state: { account?: string; offset?: number } = {};
      try { state = JSON.parse(await fs.promises.readFile(file, "utf8")); } catch { /* primera vez */ }
      const save = async (offset: number) => { await fs.promises.mkdir(path.dirname(file), { recursive: true }); await fs.promises.writeFile(file, JSON.stringify({ account: account.id, offset })); };
      if (state.account !== account.id || state.offset === undefined) {        // primera vez con esta cuenta: lo que ya estaba pendiente queda como visto
        let offset: number | undefined, n = 0;
        for (let i = 0; i < 10; i++) { const u = await tgGetUpdates(account, secrets, offset, 0); if (u.length) offset = u[u.length - 1].update_id + 1; n += u.length; if (u.length < 100) break; }
        await save(offset ?? 0);
        this.out.appendLine(`[telegram] ${bot.name} · ${flow.name}: primera revisión, ${n} mensajes pendientes quedan como vistos`);
        return 0;
      }
      const updates = await tgGetUpdates(account, secrets, state.offset, timeout);
      if (signal?.aborted || !updates.length) return 0;                          // si se canceló, nada se consume: el nuevo sondeo los recibirá
      const batch = updates.slice(0, MAX_PER_POLL);
      await save(batch[batch.length - 1].update_id + 1);
      const fire = batch.filter(u => u.message && telegramMatches(u.message, chat, prefix));
      if (chat) {                                                                      // mensajes de chats que no están en la lista: se descartan (y se deja constancia, sin su texto)
        const out = batch.filter(u => u.message && !u.message.from?.is_bot && !telegramMatches(u.message, chat, ""));
        if (out.length) this.out.appendLine(`[telegram] ${bot.name} · ${flow.name}: ${out.length} mensaje(s) de chats no permitidos descartados (chat ${[...new Set(out.map(u => u.message!.chat.id))].slice(0, 5).join(", ")})`);
      }
      if (fire.length) this.out.appendLine(`[telegram] ${bot.name} · ${flow.name}: ${fire.length} mensajes nuevos`);
      for (const u of fire) { const message = telegramPayload(u.message!); this.lastMsg.set(`${botId}:${flowId}`, message); await this.run(botId, { type: "telegram", message }, flowId).catch(e => this.out.appendLine(`[telegram] ${bot.name}: el mensaje no se pudo ejecutar: ${e instanceof Error ? e.message : e}`)); }
      return fire.length;
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      if (strict) throw e;
      this.out.appendLine(`[telegram] ${bot.name}: ${m}`); return 0;
    } finally { this.polling.delete(key); }
  }
  private startTelegram(botId: string, flowId: string, ac: AbortController) {
    const sleep = (ms: number) => new Promise<void>(r => { const t = setTimeout(r, ms); (t as { unref?: () => void }).unref?.(); ac.signal.addEventListener("abort", () => { clearTimeout(t); r(); }, { once: true }); });
    void (async () => {
      let wait = 0, lastErr = "";
      while (!ac.signal.aborted) {
        try { await this.pollTelegram(botId, flowId, 25, true, ac.signal); wait = 0; lastErr = ""; }
        catch (e) { const m = e instanceof Error ? e.message : String(e); if (m !== lastErr) this.out.appendLine(`[telegram] ${this.store.bot(botId)?.name ?? botId}: ${m} · reintenta solo`); lastErr = m; wait = Math.min(60_000, wait ? wait * 2 : 5000); }
        await sleep(wait || 400);
      }
    })();
  }
  /** Los valores secretos de todas las cuentas que usa la plantilla (tarjetas de conector y disparador de Telegram), para ocultarlos en el historial. */
  private async accountSecrets(tpl: FlowTemplate, vars: Record<string, string>): Promise<string[]> {
    if (!this.accounts) return [];
    const out = new Set<string>(), c: Ctx = { vars, steps: {}, trigger: {} };
    for (const fl of flowsOf(tpl)) for (const st of fl.steps) {
      const svc = st.kind === "conn" ? opService(String((st as ConnStep).op ?? "")) : st.kind === "trigger" && (st as TriggerStep).trigger === "telegram" ? "telegram" : st.kind === "crypto" ? "cifrado" : st.kind === "sound" && String((st as SoundStep).account ?? "").trim() ? "openverse" : st.kind === "higgsfield" ? "higgsfield" : "";
      if (svc) for (const v of await this.accounts.secretsOf(interpolate(String((st as { account?: string }).account ?? ""), c).trim(), svc)) out.add(v);
    }
    return [...out];
  }

  /** Modo Objetivo: ejecuta UNA vez a mano la plantilla del bot y devuelve su registro (undefined si no corrió). Falla si el bot ya está ocupado. */
  async runOnce(botId: string, puntoLectura?: string): Promise<RunRecord | undefined> {
    if (this.running.has(botId)) throw new Error("El bot está ocupado con otra ejecución: espera a que termine.");
    this.lastRec.delete(botId); this.cancelled.delete(botId); this.personas.delete(botId); this.llamadasIA.delete(botId);
    this.objetivosEjecutando.add(botId);
    try {
      if (puntoLectura) {
        const r = await this.retomar(botId, puntoLectura);
        // 0.37.11: si el punto de control no calza con la plantilla de hoy (otra plantilla, tarjeta que ya no está), el bot parte de cero y lo dice en una línea; no falla
        if (!r.ejecutada && (r.plan?.tipo === "estructura" || (r.error && !r.plan))) {
          this.out.appendLine(`[bots] ${this.store.bot(botId)?.name ?? botId}: el punto de control guardado no calza con la plantilla de hoy (${(r.plan?.mensaje ?? r.error ?? "").replace(/\s+/g, " ").slice(0, 200)}): ejecuto desde cero.`);
          await this.run(botId, { type: "manual" });
        } else if (!r.ejecutada) throw Object.assign(new Error(r.error || "El punto de control requiere revisión. Abre el historial de ejecuciones para retomarlo."), { code:"PUNTO_SIN_EJECUTAR" });
      } else await this.run(botId, { type: "manual" });
      return this.lastRec.get(botId);
    } finally { this.objetivosEjecutando.delete(botId); }
  }
  /** Pide detener la ejecución en curso del bot: se corta antes de la próxima tarjeta. */
  cancel(botId: string) { void this.corrector.cancelar(botId).then(c => { if (c) this.out.appendLine(`[juez] ${this.store.bot(botId)?.name ?? botId}: se canceló la corrección en cola (no gastó).`); }); this.cancelarLectura(botId); if (this.running.has(botId)) { this.cancelled.add(botId); for (const c of this.paralelosVivos.get(botId) ?? []) c.abort("Detenido por la persona"); } }   // 2026-11-21: corta también las ramas de un «En paralelo» (y sus aprobaciones abiertas)
  /** Valores secretos del bot (entradas secretas y llaves de las cuentas que usa), para ocultarlos en lo que sale hacia la IA. */
  async secretsFor(botId: string): Promise<string[]> {
    const bot = this.store.bot(botId), tpl = bot && this.tplOf(bot); if (!bot || !tpl) return [];
    const vars = (await this.store.quietVars?.(bot, tpl)) ?? this.store.plainVars(bot, tpl);
    return [...(this.store.secretValues?.(bot, tpl, vars) ?? []), ...await this.accountSecrets(tpl, vars), ...(await this.store.globals?.valoresSecretos().catch(() => []) ?? [])];
  }
  isRunning(botId: string) { return this.running.has(botId); }
  get runningIds() { return [...this.running]; }

  /**
   * 0.22.0: las variables globales de Pradera ({{global.X}}) entran al contexto de la ejecución. Una plantilla que usa una global que no existe falla AQUÍ, con su nombre exacto.
   * Devuelve los valores de las globales secretas para sumarlos a lo que se redacta (registros, historial, errores, lo que sale hacia la IA).
   */
  private async cargarGlobales(bot: Bot, tpl: FlowTemplate, ctx: Ctx): Promise<string[]> {
    const g = await this.store.globals?.resolve();
    const sitios: Record<string, string> = {};
    for (const [k, x] of Object.entries(bot.sitios ?? {})) { const d = normalizarSitio(x); if (d) sitios[`vars.${k}`] = d; }
    for (const [k, d] of Object.entries(tpl.vars ?? {})) { const x = d.sitio ? normalizarSitio(d.sitio) : ""; if (x) sitios[`vars.${k}`] = x; }
    ctx.globals = g?.valores ?? {}; ctx.globalSecretNames = g?.secretas ?? []; ctx.sitios = { ...sitios, ...(g?.sitios ?? {}) };
    const falta = globalesFaltantes(tpl, this.store.globals?.names() ?? []);
    if (falta.length) throw new Error(mensajeFaltan(falta));
    const sinValor = globalesUsadas(tpl).filter(n => (ctx.globalSecretNames ?? []).includes(n) && !(n in ctx.globals!));
    if (sinValor.length) throw new Error(`La variable global secreta «${sinValor[0]}» no tiene valor guardado: vuelve a escribirla en Tools y MCP → Variables.`);
    return g?.valoresSecretos ?? [];
  }

  /**
   * SECRETO ATADO A UN SITIO (0.22.0): una variable con «sitio» solo se entrega a tarjetas http, web o navegador cuyo destino es ese dominio o un subdominio. Cualquier otra tarjeta
   * (o un destino distinto) falla ANTES de ejecutarse, con el nombre de la variable. Así un bot que lee una página maliciosa no puede llevar la clave a otro lado.
   */
  private guardarSitios(step: Step, ctx: Ctx) {
    const sitios = ctx.sitios; if (!sitios || !Object.keys(sitios).length) return;
    const atadas = referencias(JSON.stringify(step)).filter(r => sitios[`${r.raiz}.${r.nombre}`]);
    if (!atadas.length) return;
    const title = step.title || step.id, k = step.kind;
    let hosts: string[] | null = null;
    if (k === "http" || k === "web") hosts = [hostDe(interpolate(String((step as { url?: unknown }).url ?? ""), ctx))];
    else if (k === "browser") { const s = interpolateDeep(step, ctx) as { pasos?: unknown; dominios?: unknown }; hosts = [...dominiosDe(s), ...(Array.isArray(s.pasos) ? (s.pasos as Array<{ url?: unknown }>).map(p => hostDe(String(p.url ?? ""))).filter(Boolean) : [])]; }
    for (const a of atadas) {
      const sitio = sitios[`${a.raiz}.${a.nombre}`], nombre = `${a.raiz === "global" ? "global." : ""}${a.nombre}`;
      if (!hosts) throw new Error(`«${title}»: la variable «${nombre}» está atada a ${sitio} y solo la reciben tarjetas http, web o navegador hacia ese sitio; esta tarjeta es de tipo «${k}».`);
      if (!hosts.length) throw new Error(`«${title}»: la variable «${nombre}» está atada a ${sitio}, pero la tarjeta no tiene un destino claro (revisa la dirección).`);
      const otro = hosts.find(h => !hostCalza(h, sitio));
      if (otro !== undefined) throw new Error(`«${title}»: la variable «${nombre}» está atada a ${sitio} y no se entrega a ${otro || "ese destino"}. Si de verdad es el mismo sitio, cambia el «sitio» de la variable.`);
    }
  }

  /** Confirmación ÚNICA (por plantilla + dominio) de que un bot escriba tu clave en un sitio. Solo se pregunta con alguien delante; los bots por horario esperan a que lo confirmes a mano una vez. */
  private async confirmarIngresos(bot: Bot, ctx: Ctx, title: string, sitios: string[]) {
    for (const sitio of new Set(sitios)) {
      if (this.store.loginApproved?.(ctx.tplId ?? "", sitio)) continue;
      if (!ctx.attended) throw new Error(`«${title}» escribirá tu clave en ${sitio} para iniciar sesión, y todavía no lo confirmaste: ejecuta el bot a mano una vez y acepta el aviso. Los bots por horario nunca piden permiso solos.`);
      const ask = this.deps.confirmarIngreso ?? (async (i: { bot: string; plantilla: string; sitio: string }) => (await vscode.window.showWarningMessage(`${i.bot} escribirá tu clave de este sitio en ${i.sitio} para iniciar sesión por ti. ¿Permitirlo?`, { modal: true, detail: `Se recuerda para la plantilla «${i.plantilla}» y el sitio ${i.sitio}. La clave no pasa por la IA ni queda en registros. Si prefieres no guardar claves, usa «Abrir para iniciar sesión» en Tools y MCP → Navegador.` }, "Permitir")) === "Permitir");
      if (!(await this.waitingOn(bot.id, ask({ bot: bot.name + this.where(bot), plantilla: this.tplOf(bot)?.name ?? ctx.tplId ?? "", sitio })))) throw new Error("Cancelado: no se escribió la clave.");
      await this.store.approveLogin?.(ctx.tplId ?? "", sitio);
    }
  }

  /** Nombre de la marca del bot si está archivada (una archivada no gasta ni publica); undefined si no tiene marca o está activa. */
  private marcaArchivada(bot: Bot): string | undefined {
    const grupo = bot.grupoCuentas ? this.store.gruposCuentas?.find(g => g.id === bot.grupoCuentas) : undefined;
    return grupo && !puedePublicar(grupo) ? grupo.nombre : undefined;
  }
  private tplOf(bot: Bot): FlowTemplate | undefined { return bot.template && this.store.template(bot.template.id, bot.template.version); }

  /** Reprograma crons y vigilancias de carpeta. Solo actúa si cambió algo relevante (el store cambia mucho: posiciones, colores…). */
  reschedule() {
    // una entrada por (bot, flujo): cada flujo de la plantilla tiene su propio disparador
    const plan = this.store.bots.flatMap(bot => {
      const tpl = this.tplOf(bot); if (!tpl) return [];
      const flows = flowsOf(tpl);
      const trigOf = (f: Flow) => f.steps[0] as TriggerStep | undefined;
      // el horario elegido en el panel del bot manda sobre el primer flujo "por horario" (o sobre el primero, si ninguno lo es)
      const sched = flows.find(f => trigOf(f)?.trigger === "cron") ?? flows[0];
      const vars = this.store.plainVars(bot, tpl);
      return flows.map(f => {
        const trig = trigOf(f);
        const folder = trig?.trigger === "folder" && trig.path ? expandHome(interpolate(trig.path, { vars, steps: {}, trigger: {} })) : "";
        const cronExpr = f === sched && bot.schedule ? bot.schedule : trig?.trigger === "cron" ? trig.cron ?? "" : "";
        const polls = trig?.trigger === "rss" || trig?.trigger === "email";
        const every = polls ? Math.min(1440, Math.max(1, Number(interpolate(String(trig!.every ?? ""), { vars, steps: {}, trigger: {} })) || 15)) : 0;
        // Una marca archivada no gasta: sus bots no arrancan por horario, carpeta ni disparador (la marca se lee al reprogramar).
        return { id: bot.id, flow: f.id, asleep: !!bot.asleep || this.marcaArchivada(bot), cron: cronExpr, tpl: `${tpl.id}@${tpl.version}`, folder, pattern: folder ? trig?.pattern ?? "*" : "", hook: trig?.trigger === "webhook", every, tg: trig?.trigger === "telegram" };
      });
    });
    const key = JSON.stringify(plan);
    if (key === this.scheduleKey) return;
    this.scheduleKey = key;

    for (const j of this.jobs.values()) j.stop();
    this.jobs.clear();
    for (const w of this.watchers.values()) w.close();
    this.watchers.clear();
    this.clearTimers();
    this.hooksWanted = plan.some(p => !p.asleep && p.hook);
    this.hooksReady = this.hooksReady.then(() => this.syncHooks());

    for (const p of plan) {
      if (p.asleep || !p.tpl) continue;
      const slot = `${p.id}:${p.flow}`;
      if (p.cron && cron.validate(p.cron)) {
        this.jobs.set(slot, cron.schedule(p.cron, () => {
          const cfg = vscode.workspace.getConfiguration("pradera");
          if (cfg.get("pauseWhenFocused") && vscode.window.state.focused) { this.out.appendLine(`[cron] ${p.id} pospuesto: IDE con foco`); return; }
          void this.correrPorHorario(p.id, p.flow, new Date());
        }));
      }
      if (p.folder) this.watchFolder(p.id, p.flow, p.folder, p.pattern);
      if (p.tg && this.deps.autoPoll !== false) { const ac = new AbortController(); this.tgLoops.set(slot, ac); this.startTelegram(p.id, p.flow, ac); }
      if (p.every) {
        const tick = () => void this.checkNow(p.id, p.flow);
        const ts = this.deps.autoPoll === false ? [] : [setTimeout(tick, 5000), setInterval(tick, p.every * 60_000)];
        for (const x of ts) (x as { unref?: () => void }).unref?.();
        this.timers.set(slot, ts);
      }
    }
    this.out.appendLine(`[agenda] ${this.jobs.size} por horario · ${this.watchers.size} vigilando carpeta · ${this.timers.size} revisando RSS o correo · ${this.tgLoops.size} escuchando Telegram · webhooks ${this.hooksWanted ? "activos" : "apagados"}`);
  }
  /**
   * dos ventanas de VS Code comparten el almacenamiento y cada una programa los mismos horarios (13:20 corrió dos veces, a 47 ms). Antes de correr se
   * reclama (bot, flujo, minuto programado) con el reclamo atómico de la cola de cupos: la ventana que pierde no corre y lo deja escrito.
   */
  async correrPorHorario(botId: string, flujo: string, cuando: Date): Promise<boolean> {
    const nombre = this.store.bot(botId)?.name ?? botId;
    let gana = true;
    try { gana = await this.cupos.reclamarCorrida(botId, flujo, cuando); }
    catch (e) { this.out.appendLine(`[cron] ${nombre}: no pude reclamar la corrida (${(e as Error).message}); corre igual.`); }
    if (!gana) { this.out.appendLine(`[cron] ${nombre}: otra ventana de VS Code ya tomó la corrida de las ${cuando.toTimeString().slice(0, 5)}; esta no corre.`); return false; }
    await this.run(botId, { type: "cron" }, flujo).catch(() => {});
    return true;
  }
  private clearTimers() { for (const ts of this.timers.values()) for (const x of ts) { clearTimeout(x); clearInterval(x); } this.timers.clear(); for (const ac of this.tgLoops.values()) ac.abort(); this.tgLoops.clear(); }
  /** Qué tiene programado el motor (para diagnóstico y pruebas). */
  get agenda() { return { cron: this.jobs.size, folders: this.watchers.size, polls: [...this.timers.keys()], telegram: [...this.tgLoops.keys()], webhooks: this.hooksWanted }; }

  private watchFolder(botId: string, flowId: string, dir: string, pattern: string) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const match = globToRegex(pattern);
      const w = fs.watch(dir, (_event, filename) => {
        if (!filename) return;
        const name = filename.toString(), file = path.join(dir, name);
        if (!match.test(name) || name.startsWith("~$") || name.endsWith(".tmp") || name.endsWith(".crdownload") || name.endsWith(".part")) return;
        const last = this.seen.get(file) ?? 0;
        if (Date.now() - last < 5000) return;          // el SO emite varios eventos por archivo
        this.seen.set(file, Date.now());
        void waitStable(file).then(async ok => {
          if (!ok) { this.seen.delete(file); return; }  // se borró o lo movió el propio flujo
          // cada ventana de VS Code vigila la misma carpeta (2026-11-28: el mismo .probe corrió dos veces a 183 ms); reclamo atómico por archivo y fecha
          let gana = true;
          try { gana = await this.cupos.reclamarArchivo(botId, flowId, file, fs.statSync(file).mtime); } catch { gana = true; }
          if (!gana) { this.out.appendLine(`[carpeta] ${name}: otra ventana de VS Code ya lo tomó; esta no corre.`); return; }
          this.out.appendLine(`[carpeta] ${name} llegó a ${dir}`);
          this.run(botId, { type: "folder", file }, flowId).catch(() => {});
        });
      });
      w.on("error", e => this.out.appendLine(`[carpeta] ${dir}: ${e.message}`));
      this.watchers.set(`${botId}:${flowId}`, w);
    } catch (e) { this.out.appendLine(`[carpeta] no se pudo vigilar ${dir}: ${e instanceof Error ? e.message : e}`); }
  }

  /** Ejecuta la plantilla del bot. `input` es la primera entrada del flujo (archivo que llegó, tipo de disparo…). */
  async run(botId: string, input: RunInput = {}, flowId?: string): Promise<void> {
    try { await this.deps.reaplicarPlantillas?.(); } catch (err) { this.out.appendLine(`[plantillas] no pude reaplicar las actualizaciones antes de correr: ${(err as Error).message}`); }
    const bot = this.store.bot(botId);
    if (!bot) throw new Error("Bot no encontrado");
    const kind: TriggerKind = input.type ?? "manual";
    const automatic = kind === "cron" || kind === "folder" || kind === "onSave";
    const external = kind === "webhook" || kind === "rss" || kind === "email" || kind === "telegram";          // llegan de afuera: cada una trae su propio dato, no se descartan por repetidas
    // Lo que llega de afuera (webhook, RSS, correo, Telegram) nunca se descarta en silencio: si no corre, queda escrito por qué.
    const why = (m: string) => { if (external) this.out.appendLine(`[run] ${bot.name}: no corre lo que llegó por ${kind}: ${m}`); };
    // una orden externa recibe el motivo exacto por el que no partió (no tres posibilidades juntas)
    const noCorre = (m: string) => { const e = input.runId ? this.esperaOrden.get(input.runId) : undefined; if (e) e.noCorrio = m; };
    if (bot.asleep && (automatic || external)) { why("el bot está dormido"); return; }
    { const archivada = this.marcaArchivada(bot);
      if (archivada) {
        const motivo = `La marca «${archivada}» está archivada: ${bot.name} no corre (gastaría IA sin poder publicar). Restáurala en Marcas o cambia la marca del bot.`;
        this.out.appendLine(`[run] ${bot.name}: no corre por ${kind}: ${motivo}`);
        if (!automatic && !external) vscode.window.showWarningMessage(motivo);
        noCorre(motivo);
        return;
      } }
    if (kind === "cron") { const freno = this.frenoCadencia(bot); if (freno) { this.out.appendLine(`[cadencia] ${bot.name}: no corre por horario: ${freno}`); return; } }
    if (!bot.template) { if (!automatic) vscode.window.showWarningMessage(`${bot.name} no tiene plantilla asignada.`); why("no tiene plantilla asignada"); noCorre(`${bot.name} no tiene plantilla asignada.`); return; }
    const tpl = this.tplOf(bot);
    if (!tpl) { vscode.window.showErrorMessage(`Plantilla ${bot.template.id} no encontrada.`); why(`plantilla ${bot.template.id} no encontrada`); noCorre(`La plantilla «${bot.template.id}» v${bot.template.version} del bot no existe.`); return; }
    // qué flujo de la plantilla: el pedido; si llega un archivo, el que espera archivos; si no, el primero
    const flows = flowsOf(tpl);
    const byTrig = (k: TriggerKind) => flows.find(f => (f.steps[0] as TriggerStep | undefined)?.trigger === k);
    const flow = flows.find(f => f.id === flowId) ?? (input.file ? byTrig("drop") ?? byTrig("folder") : undefined) ?? flows[0];
    if (!flow?.steps.length) { vscode.window.showErrorMessage(`${bot.name}: la plantilla no tiene tarjetas.`); noCorre(`El flujo «${flow?.name ?? flowId ?? "principal"}» de la plantilla «${tpl.id}» v${tpl.version} no tiene tarjetas.`); return; }
    if (this.running.has(botId)) {
      const q = this.queue.get(botId) ?? [];
      if (automatic && !input.file && q.some(x => x.flow === flow.id)) return;      // ya hay una pasada pendiente de este flujo
      if (input.file || automatic || external || kind === "error") { this.queue.set(botId, [...q, { input, flow: flow.id }]); this.out.appendLine(`[run] ${bot.name} ocupado: "${flow.name}" queda en cola`); }
      else this.out.appendLine(`[run] ${bot.name} ya está corriendo`);
      noCorre(`${bot.name} ya estaba corriendo en esta ventana cuando llegó la orden.`);
      return;
    }

    this.personas.delete(botId);
    this.running.add(botId);
    const marcaCorre = this.cupos.marcarCorre(botId, this.ventanaId).catch(() => false);          // las demás ventanas lo ven ocupado
    const started = Date.now();
    const marcaAlCorrer = this.store.bot(botId)?.grupoCuentas ?? "";      // el tablero de Marcas atribuye el gasto a la marca que tenía el bot al correr
    const { runId, type: _t, file: _f, at: _a, resume, ...extra } = input;
    const recordId=runId ?? newRunId(started);
    let publicacionPendiente: string | undefined, ajusteEditorial: string | undefined;
    const trigger: TriggerPayload = resume ? { ...(resume.trigger as unknown as TriggerPayload) } : { ...buildPayload(kind, input.file), ...extra };
    let ok = true, error: string | undefined, failedStep: string | undefined, entradaFalta: string | undefined, puntoFalla: { stepId: string; titulo: string; frames?: FrameSnap[]; vuelta?: number[]; paralelo?: ParaleloSnap } | undefined;
    const record: RunStepRecord[] = [];
    let secretValues: string[] = [], topCtx: Ctx | undefined;
    // pradera.trace.level: «completo» (por defecto) guarda entradas, prompts y mediciones · «basico» sin entradas ni prompts · «apagado» no guarda el historial
    const level = traceLevel(vscode.workspace.getConfiguration("pradera").get("trace.level", "completo"));
    const metricas = new Map<string, import("../types").MetricasTarjeta>();
    const steps = flow.steps, total = steps.length;
    this._onEvent.fire({ type: "run:start", botId, templateId: tpl.id, total, trigger: kind, file: trigger.name, flow: flows.length > 1 ? flow.name : undefined });
    this.out.appendLine(`\n[run] ${bot.name} ▶ ${tpl.name} v${tpl.version}${flows.length > 1 ? " · " + flow.name : ""} (${kind}${trigger.name ? ": " + trigger.name : ""})`);
    try {
      { const previas = entradasFaltantes(tpl, this.store.plainVars?.(bot, tpl) ?? {}).filter(f => this.store.plainVars);          // 0.23.3: antes de preguntar nada, una obligatoria sin valor frena el flujo
        if (previas.length) throw new ErrorEntrada(avisoFalta(previas[0], bot.name, previas.length - 1), previas[0].nombre); }
      // 0.24.1: una entrada de tipo «conexion» con algo que no es una conexión (p. ej. el id de una voz) frena el flujo con el motivo; si escribieron el NOMBRE de la conexión se usa su id
      const conexiones = (this.conns as unknown as { all?: Connection[] }).all;
      const revisarEntradas = (vals: Record<string, string>): Record<string, string> => {
        if (!conexiones) return vals;
        const r = revisarConexiones(tpl, vals, conexiones);
        if (r.problemas.length) throw new ErrorEntrada(avisoConexion(r.problemas[0], tpl.vars?.[r.problemas[0].nombre]?.etiqueta, bot.name, r.problemas.length - 1), r.problemas[0].nombre);
        return r.valores;
      };
      if (this.store.plainVars) revisarEntradas(this.store.plainVars(bot, tpl));
      const ctx: Ctx = { vars: revisarEntradas(await this.store.resolveVars(bot, tpl)), steps: {}, trigger: trigger as unknown as Record<string, unknown>, attended: kind === "manual" || kind === "drop", tplId: tpl.id, higgs: { clips: 0, usd: 0 } };
      ctx.observarAjuste = motivo => { ajusteEditorial = redact(motivo, secretValues); };
      ctx.enFlujo = nombresDelFlujo(flowsOf(tpl).flatMap(f => f.steps));   // 2026-11-21: tarjetas que existen (las de una rama no tomada se leen vacías, no frenan)
      await this.publicacionesReady;
      ctx.publicacionRunId=resume ? resume.correccion?.runIdPieza ?? this.publicaciones.lista().find(p=>p.botId===botId&&p.puntoId===resume.puntoId)?.runId ?? resume.puntoId : recordId;
      if (resume?.correccion) ctx.correccion = resume.correccion;
      const faltan = entradasFaltantes(tpl, ctx.vars);                    // 0.23.3: una entrada obligatoria vacía → el flujo no parte
      if (faltan.length) throw new ErrorEntrada(avisoFalta(faltan[0], bot.name, faltan.length - 1), faltan[0].nombre);
      ctx.secretNames = secretNamesOf(bot, tpl, ctx.vars); topCtx = ctx;
      secretValues = this.store.secretValues?.(bot, tpl, ctx.vars) ?? [];
      const hookToken = (flow.steps[0] as TriggerStep).trigger === "webhook" ? await this.store.webhookToken?.(botId) : undefined;
      if (hookToken) secretValues = [...secretValues, hookToken];
      secretValues = [...secretValues, ...await this.accountSecrets(tpl, ctx.vars)];
      ctx.secrets = secretValues;
      secretValues = ctx.secrets = [...secretValues, ...await this.cargarGlobales(bot, tpl, ctx)];
      if (resume) { Object.assign(ctx.steps, resume.steps); if (resume.last !== undefined) ctx.last = resume.last; }          // 0.23.3: lo que dejaron las tarjetas anteriores; no se vuelven a ejecutar
      else if (kind === "manual") Object.assign(ctx.trigger, await this.sample(bot, flow, ctx.vars));
      await this.walk(bot, flow, ctx, {
        tpl, secrets: secretValues, record, metricas, retry: true, ...(resume ? { resume: { desde: resume.desde, frames: resume.frames, paralelo: resume.paralelo } } : {}), ...(level === "apagado" ? {} : { trace: { level } }),
        onStart: (step, index, rama) => this._onEvent.fire({ type: "run:step", botId, index, total, step, status: "start", ...(rama ? { rama } : {}) }),
        onDone: (step, index, ms, err0, rama) => {
          const err = err0 === undefined ? undefined : redact(err0, secretValues);      // 0.22.0: ni el registro del IDE ni el evento del panel llevan un secreto que el servidor haya devuelto en un error
          this._onEvent.fire({ type: "run:step", botId, index, total, step, status: err ? "error" : "ok", detail: err ?? `${ms} ms`, ...(rama ? { rama } : {}) });
          this.out.appendLine(err ? `  ✗ ${index + 1}/${total} ${step.title}: ${err}` : `  ✓ ${index + 1}/${total} ${step.title} (${ms} ms)`);
        },
      });
      if (ajusteEditorial) ok = false;
    } catch (e) {
      if(e instanceof RevisionPendiente)publicacionPendiente=e.id;
      ok = false; error = e instanceof Error ? e.message : String(e);
      failedStep = (e as { praderaStep?: string } | undefined)?.praderaStep;
      if (e instanceof ErrorEntrada) entradaFalta = e.entrada;
      puntoFalla = (e as { praderaPunto?: typeof puntoFalla } | undefined)?.praderaPunto;
    } finally {
      if (tpl.views?.length || this.store.bot(botId)?.views?.length) await this.store.recordViews?.(botId, tpl, flow.id, new Date(started).toISOString(), ok, topCtx?.steps ?? {}, secretValues)
        .catch(() => this.out.appendLine("[vistas] no se pudo guardar la lectura."));
      this.running.delete(botId); this.cancelled.delete(botId);
      await marcaCorre; await this.cupos.soltarCorre(botId, this.ventanaId).catch(() => undefined);
      const rec: RunRecord = { id: recordId, botId, template: tpl.id, templateName: tpl.name, version: tpl.version, flow: flows.length > 1 ? flow.name : undefined,
        trigger: kind, file: trigger.name, at: new Date(started).toISOString(), ms: Date.now() - started, ok, error: error && redact(error, secretValues), steps: record, marcaId: marcaAlCorrer };
      if (ajusteEditorial && !error) rec.ajusteEditorial = ajusteEditorial;
      if(publicacionPendiente)rec.publicacionPendiente=publicacionPendiente;
      if (level !== "apagado") {
        rec.level = level;
        rec.metricasTarjetas = [...metricas.values()];
        rec.origen = this.objetivosEjecutando.has(botId) ? "objetivo" : "plantilla";
        if (rec.origen === "objetivo" && bot.goal?.startedAt) rec.objetivoDesde = bot.goal.startedAt;
        if (level === "completo" && topCtx) rec.vars = varsUsed(topCtx.vars, topCtx.secretNames ?? [], secretValues);
        if (topCtx) rec.stepsFinal = summarizeSteps(topCtx.steps, secretValues, 80, topCtx.stepIds);
        const trimmed = fitRun(rec); if (trimmed) rec.trimmed = trimmed;
      }
      // 2026-11-28: la producción terminó con ajustes del juez (sin error): el punto de control queda EN esa tarjeta para que la ficha retome la corrección de la pieza
      if (!ok && !error && ajusteEditorial && !puntoFalla && topCtx?.puntoAjuste) puntoFalla = topCtx.puntoAjuste;
      // 0.23.3: punto de control para «Retomar desde donde falló» (solo si el historial está encendido y la falla no fue una entrada obligatoria vacía)
      if (!ok && puntoFalla && !entradaFalta && (level !== "apagado" || this.personas.has(botId) || publicacionPendiente || topCtx?.publicacionTicket) && topCtx) {
        try {
          const hechas = [...new Set(record.filter(r => r.status === "ok" && !r.skipped).map(r => r.id))];
          const punto = await construirPunto({ runId: rec.id, botId, tpl, flow, trigger: trigger as unknown as Record<string, unknown>, vars: topCtx.vars, nombresSecretos: topCtx.secretNames ?? [], secretos: secretValues, steps: topCtx.steps, last: topCtx.last, hechas,
            fallo: { stepId: puntoFalla.stepId, titulo: puntoFalla.titulo, mensaje: error ?? "", vuelta: puntoFalla.vuelta }, frames: puntoFalla.frames, paralelo: puntoFalla.paralelo });
          await guardarPunto(this.storageDir, punto); rec.retomable = true;
          if (topCtx.puntoAjuste && topCtx.publicacionRunId) await this.ciclos.asociar(botId, topCtx.publicacionRunId, { puntoId: punto.id });
        } catch (e) { this.out.appendLine(`[retomar] no se pudo guardar el punto de control: ${e instanceof Error ? e.message : e}`); }
      }
      if(publicacionPendiente)await this.publicaciones.vincular(publicacionPendiente,!!rec.retomable,rec.id);
      // ramas en paralelo: cada red deja su propia revisión pendiente y TODAS van al mismo punto de control (antes solo la primera: las demás quedaban «esperando» para siempre)
      if(publicacionPendiente&&topCtx?.publicacionRunId)await this.publicaciones.vincularCorrida(botId,topCtx.publicacionRunId,!!rec.retomable,rec.id).catch(e=>this.out.appendLine(`[publicaciones] no pude enlazar las demás redes al punto de control: ${e instanceof Error?e.message:e}`));
      if(topCtx?.publicacionTicket&&!ok)await this.publicaciones.vincular(topCtx.publicacionTicket,!!rec.retomable,rec.id);
      if (resume && ok && !this.publicaciones.hayVivasConPunto(botId, resume.puntoId)) await borrarPunto(this.storageDir, botId, resume.puntoId).catch(() => undefined);      // la retomada terminó bien: ya no hace falta (salvo que otra red de la misma pieza siga pendiente de aprobar)
      this.lastRec.set(botId, rec);
      { const e = this.esperaOrden.get(recordId); if (e) e.rec = rec; }
      await this.escribirLlamadas(botId, rec.id);
      if (level !== "apagado") await this.store.addRun?.(rec).catch(e => this.out.appendLine(`[historial] no se pudo guardar: ${e}`));
      if (!ok && error !== undefined && !publicacionPendiente && !(this.objetivosEjecutando.has(botId) && this.personas.has(botId))) {
        const ex = entradaFalta ? undefined : explicarFallo(redact(error, secretValues), failedStep ?? puntoFalla?.titulo ?? "la tarjeta", puntoFalla?.stepId);
        const msg = entradaFalta ? redact(error, secretValues) : `${ex!.que} ${ex!.arreglo ?? ""}`.trim();
        const botones = [...(entradaFalta ? ["Completar la entrada"] : []), ...(rec.retomable ? ["Retomar desde donde falló"] : []), ...(ex?.ir?.destino === "conexiones" ? ["Abrir Conexiones"] : ex?.ir?.destino === "tarjeta" ? ["Abrir la plantilla"] : ex?.ir?.destino === "entrada" ? ["Completar la entrada"] : []), "Ver registro"];
        vscode.window.showErrorMessage(`${bot.name}: ${msg}`, ...[...new Set(botones)]).then(pick => {
          if (pick === "Ver registro") this.out.show();
          else if (pick === "Completar la entrada") this._onEvent.fire({ type: "run:input", botId, entrada: entradaFalta ?? ex?.ir?.id ?? "" });
          else if (pick === "Retomar desde donde falló") void this.retomarGuiado(botId, rec.id).catch(e => vscode.window.showErrorMessage(`${bot.name}: ${e instanceof Error ? e.message : e}`));
          else if (pick === "Abrir Conexiones") this._onEvent.fire({ type: "run:ir", botId, destino: "conexiones" });
          else if (pick === "Abrir la plantilla") this._onEvent.fire({ type: "run:ir", botId, destino: "plantilla", tarjeta: ex?.ir?.id });
        }, () => undefined);
      }
      await this.store.setLastRun(botId, { at: new Date().toISOString(), ok, error, ...(rec.ajusteEditorial ? { ajusteEditorial: rec.ajusteEditorial, runId: recordId } : {}), ms: Date.now() - started, trigger: kind });
      this._onEvent.fire({ type: "run:end", botId, ok, error, ...(rec.ajusteEditorial ? { ajusteEditorial: rec.ajusteEditorial } : {}), ...(entradaFalta ? { entrada: entradaFalta } : {}), ...(rec.retomable ? { retomable: rec.id } : {}) });
      // flujo de error: el del flujo manda sobre el de la plantilla; nunca se lanza por su propia falla
      const errId = !ok && !rec.ajusteEditorial && !publicacionPendiente && kind !== "error" && !entradaFalta && !this.personas.has(botId) ? (flow.onError ?? tpl.onError)?.flow : undefined;
      const errFlow = errId && errId !== flow.id ? flows.find(x => x.id === errId) : undefined;
      if (errFlow) await this.run(botId, { type: "error", error: redact(error ?? "", secretValues), step: failedStep ?? "", flow: flow.name, flowId: flow.id }, errFlow.id).catch(() => {});
      const next = this.queue.get(botId)?.shift();
      if (next) setTimeout(() => this.run(botId, next.input, next.flow).catch(() => {}), 300);
      setTimeout(() => this.corrector.alTerminar(botId), 350);          // una corrección de la ficha en cola parte cuando el bot queda libre
    }
  }

  // ---------------------------------------------------------------- 0.23.3: retomar una ejecución caída
  /** Una línea en el registro de Pradera (las acciones de publicar dejan rastro: inicio, ok o error con su motivo). */
  registrarLinea(linea: string): void { this.out.appendLine(linea); }
  /** Los puntos de control vigentes de un bot (el más nuevo primero). */
  puntos(botId: string): Promise<PuntoControl[]> { return listarPuntos(this.storageDir, botId); }
  /** Compara el punto de control con la plantilla de hoy y dice qué pasaría (sin ejecutar nada). */
  async planRetomar(botId: string, puntoId: string, o: { desde?: string; aceptarObsoletos?: boolean; confirmado?: boolean } = {}): Promise<{ punto?: PuntoControl; plan?: Plan; error?: string }> {
    const bot = this.store.bot(botId); if (!bot) return { error: "Bot no encontrado" };
    let punto = await leerPunto(this.storageDir, botId, puntoId);
    if (!punto) return { error: "No encontré el punto de control de esa ejecución (caducó, se borró o está dañado). Ejecuta el flujo completo." };
    if (esRetomaFallidaDeSubflujo(punto)) {
      const anterior = recuperarPuntoDeRetomaFallida(punto, await this.puntos(botId));
      if (anterior === punto) return { error: "Este reintento no conservó el contexto. Abre la ejecución original y retómala desde su registro." };
      punto = anterior;
    }
    const tpl = bot.template ? this.tplOf(bot) : undefined;
    // 0.37.11: el punto de control hecho con la plantilla original (o con su copia propia) sirve para la del bot si el paso existe igual: se compara por la huella de cada tarjeta
    return { punto, plan: planificar(punto, tpl && mismaFamilia(tpl, punto.tplId, botId) ? tpl : undefined, { ...o, saleATerceros: s => implicitWriteOf(s) }) };
  }
  /**
   * «Retomar desde donde falló» (o desde otra tarjeta con `desde`): vuelve a ejecutar desde ahí usando los resultados guardados de las anteriores.
   * Si el plan pide una decisión (resultados obsoletos, tarjetas que ya enviaron, estructura cambiada) NO ejecuta: devuelve el plan para que quien llama pregunte y vuelva a llamar con `aceptarObsoletos` / `confirmado`.
   */
  async retomar(botId: string, puntoId: string, o: { desde?: string; aceptarObsoletos?: boolean; confirmado?: boolean } = {}): Promise<{ ejecutada: boolean; plan?: Plan; error?: string }> {
    const r = await this.planRetomar(botId, puntoId, o);
    if (r.error || !r.punto || !r.plan) return { ejecutada: false, error: r.error };
    if (r.plan.tipo !== "ok") return { ejecutada: false, plan: r.plan };
    const rs = restaurar(r.punto, r.plan), kind = (typeof r.punto.trigger.type === "string" ? r.punto.trigger.type : "manual") as TriggerKind;
    await this.run(botId, { type: kind, resume: { desde: r.plan.desde, steps: rs.steps, last: rs.last, frames: rs.frames, paralelo: rs.paralelo, trigger: rs.trigger, puntoId: r.punto.id } }, r.punto.flowId);
    return { ejecutada: true, plan: r.plan };
  }
  /** Lo mismo con diálogos del IDE: avisa de lo obsoleto, pide confirmación antes de repetir lo que ya salió a terceros y ofrece ejecutar completo si la estructura cambió. `elegir` = «Retomar desde…». */
  async retomarGuiado(botId: string, puntoId: string, o: { elegir?: boolean; desde?: string; permitirCompleto?: boolean } = {}): Promise<void> {
    const bot = this.store.bot(botId); if (!bot) return;
    let desde = o.desde, aceptarObsoletos = false, confirmado = false;
    if (o.elegir) {
      const r0 = await this.planRetomar(botId, puntoId), tpl = bot.template ? this.tplOf(bot) : undefined, flow = r0.punto && tpl ? flowsOf(tpl).find(f => f.id === r0.punto!.flowId) : undefined;
      if (!r0.punto || !flow) { void vscode.window.showWarningMessage(r0.error ?? "La plantilla de esa ejecución ya no existe."); return; }
      const pick = await vscode.window.showQuickPick(flow.steps.filter(s => s.kind !== "trigger").map(s => ({ label: s.title, description: s.id === r0.punto!.fallo.stepId ? "donde falló" : r0.punto!.hechas.includes(s.id) ? "ya terminada: se volverá a ejecutar" : "", id: s.id })), { placeHolder: "¿Desde qué tarjeta retomas? (las anteriores conservan su resultado)" });
      if (!pick) return; desde = pick.id;
    }
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      const r = await this.retomar(botId, puntoId, { desde, aceptarObsoletos, confirmado });
      if (r.error) { void vscode.window.showWarningMessage(`${bot.name}: ${r.error}`); return; }
      if (r.ejecutada || !r.plan) return;
      const p = r.plan;
      if (p.tipo === "estructura") {
        if (o.permitirCompleto === false) throw new Error(p.mensaje ?? "La reparación no conserva el punto de control.");
        const a = await vscode.window.showWarningMessage(`${bot.name}: ${p.mensaje}`, { modal: true }, "Ejecutar completo");
        if (a === "Ejecutar completo") await this.run(botId, { type: "manual" }, undefined);
        return;
      }
      if (p.tipo === "obsoleto") {
        const a = await vscode.window.showWarningMessage(`${bot.name}: ${p.mensaje}`, { modal: true }, `Retomar desde «${p.obsoletos?.[0]?.titulo ?? "la primera que cambió"}»`, "Usar los resultados guardados de todos modos");
        if (!a) return;
        if (a.startsWith("Retomar desde")) { desde = p.primeraCambiada; aceptarObsoletos = false; } else aceptarObsoletos = true;
        continue;
      }
      if (p.tipo === "confirmar") {
        const a = await vscode.window.showWarningMessage(`${bot.name}: ${p.mensaje}`, { modal: true }, "Sí, volver a ejecutarlas");
        if (a !== "Sí, volver a ejecutarlas") return;
        confirmado = true;
      }
    }
  }

  /**
   * Prueba una plantilla (guardada o no) desde el editor: ejecuta DE VERDAD las tarjetas que leen (web, archivos, IA…)
   * y se salta las que escriben o envían. Los ciclos recorren solo las 2 primeras filas. Devuelve lo que dejó cada tarjeta.
   */
  async test(tpl: FlowTemplate, flowId?: string, upTo?: string, botId?: string): Promise<{ ok: boolean; error?: string; flow: string; steps: RunStepRecord[] }> {
    const real = botId ? this.store.bot(botId) : undefined;
    const bot: Bot = real ?? { schema: "pradera.bot/1", id: "__prueba", name: "Prueba", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: vscode.workspace.getConfiguration("pradera").get<string>("agent.connection", "claude"), vars: {} };
    const flows = flowsOf(tpl), flow = flows.find(f => f.id === flowId) ?? flows[0];
    const record: RunStepRecord[] = [];
    let secrets: string[] = [];
    try {
      const ctx: Ctx = { higgs: { clips: 0, usd: 0 }, vars: await this.store.resolveVars(bot, tpl), steps: {}, trigger: buildPayload("manual") as unknown as Record<string, unknown>, dry: true, attended: true, tplId: tpl.id };
      ctx.secretNames = secretNamesOf(bot, tpl, ctx.vars);
      secrets = [...(this.store.secretValues?.(bot, tpl, ctx.vars) ?? []), ...await this.accountSecrets(tpl, ctx.vars)];
      ctx.secrets = secrets;
      secrets = ctx.secrets = [...secrets, ...await this.cargarGlobales(bot, tpl, ctx)];
      Object.assign(ctx.trigger, await this.sample(bot, flow, ctx.vars));
      await this.walk(bot, flow, ctx, { tpl, secrets, record, retry: false, upTo, maxOut: 40_000, loopLimit: 2 });
      return { ok: true, flow: flow.id, steps: record };
    } catch (e) { return { ok: false, error: redact(e instanceof Error ? e.message : String(e), secrets), flow: flow.id, steps: record }; }
  }

  /**
   * Recorre un flujo tarjeta por tarjeta: saltos del «Si», ciclos «Por cada fila … Fin del ciclo» y registro de lo que dejó cada una.
   * Lo comparten la ejecución real y la prueba del editor, para que se comporten igual.
   */
  private async walk(bot: Bot, flow: Flow, ctx: Ctx, o: WalkOpts): Promise<void> {
    const steps = flow.steps, byId = new Map(steps.map(s => [s.id, s] as const));
    const frames: Frame[] = [];
    const maxRecords = o.trace ? TRACE_LIMITS.records : 400;
    ctx.stack ??= [flow.id]; ctx.stepIds = new Set(steps.map(s => s.id)); ctx.tpl = o.tpl; ctx.walkOpts = o;
    // vuelta de cada ciclo abierto (con las de los ciclos de afuera, si este flujo lo llamó un ciclo) → iter / iterPath de cada registro
    const lapPath = (): number[] => [...(o.lapBase ?? []), ...frames.map(f => f.i + 1)];
    // 2026-11-21 «En paralelo»: orden de inicio de cada tarjeta (compartido por las ramas) para ordenar el registro por hora de inicio
    const orden = (o.orden ??= { n: 0, de: new WeakMap() });
    let ordenPaso = 0, ramasPendientes: RunStepRecord[] | undefined;
    const log = (r: RunStepRecord) => {
      if (o.record.length >= maxRecords) return;
      let rec = r;
      if (o.trace) { const lp = lapPath(); if (lp.length) rec = { ...rec, iter: lp[lp.length - 1], ...(frames.length ? { iterTotal: frames[frames.length - 1].rows.length } : {}), ...(lp.length > 1 ? { iterPath: lp } : {}) }; }
      if (o.rama) rec = { ...rec, rama: o.rama.label };
      const final = o.prefix ? { ...rec, title: o.prefix + rec.title } : rec;
      o.record.push(final); orden.de.set(final, ordenPaso);
    };
    /** Lo que registraron las ramas del paralelo que acaba de terminar, justo después de su propia línea. */
    const volcarRamas = () => { for (const r of ramasPendientes ?? []) if (o.record.length < maxRecords) o.record.push(r); ramasPendientes = undefined; };
    const fotoCiclos = (): FrameSnap[] => frames.map(f => ({ eachId: f.eachId, endId: f.endId, rows: f.rows, total: f.total, i: f.i, acc: f.acc, failed: f.failed, errors: f.errors }));
    // retomar desde una tarjeta que está dentro de una rama (elegida a mano): se retoma el paralelo entero que la contiene
    const desdeResume = o.resume && !o.rama ? paraleloQueContiene(steps, o.resume.desde) ?? o.resume.desde : o.resume?.desde;
    let paraleloPrevio = o.resume && desdeResume === o.resume.desde ? o.resume.paralelo : undefined;
    let step: Step | undefined = o.resume ? byId.get(desdeResume!) : o.desde ? byId.get(o.desde) : steps[0], guard = 0;
    if (o.resume?.frames?.length && desdeResume === o.resume.desde) {    // 0.23.3: retoma en la vuelta del ciclo que falló, conservando las ya hechas
      for (const f of o.resume.frames) { frames.push({ ...f, rows: [...f.rows], acc: [...f.acc] }); const each = byId.get(f.eachId) as LogicStep | undefined; if (each) { ctx.steps[each.saveAs ?? "fila"] = f.rows[f.i]; ctx.steps[each.id] = f.rows[f.i]; } ctx.steps.ciclo = { numero: f.i + 1, total: f.rows.length }; }
    }
    if (!step) throw new Error("La tarjeta desde la que se quería retomar ya no está en el flujo");
    while (step) {
      if (++guard > 20_000) throw new Error("El flujo dio demasiados pasos: revisa los saltos y los ciclos");
      // dentro de una rama: «Detener» o la falla de otra rama la cortan antes de su próxima tarjeta (y queda anotado dónde, para retomar)
      const corte = this.cancelled.has(bot.id) ? "Detenido por la persona" : o.rama?.corte.aborted ? String(o.rama.corte.reason ?? "Detenida") : undefined;
      if (corte) throw o.rama ? Object.assign(new Error(corte), { praderaCorte: true, praderaPunto: { stepId: step.id, titulo: step.title, frames: fotoCiclos(), vuelta: lapPath() } }) : new Error(corte);
      const index = steps.indexOf(step), t0 = Date.now();
      ordenPaso = ++orden.n;
      let nextId: string | null | undefined = step.next === null ? null : step.next ?? steps[index + 1]?.id ?? null;
      const lop = step.kind === "logic" ? (step as LogicStep).op : "";
      if (lop === "paralelo") nextId = luegoDe(step) || null;        // «En paralelo»: sus ramas no se recorren en fila; al terminar (o si falla con «Si falla: seguir») va a «luego»
      const top = frames[frames.length - 1];
      // de un ciclo se guardan las primeras 50 vueltas y las últimas 10 (y todos los errores, hasta 20)
      const quiet = !!o.quietBase || (frames.length > 0 && !frames.every(f => lapWanted(f.i, f.rows.length)));
      o.onStart?.(step, index, o.rama?.label);
      ctx.lastLog = undefined; ctx.lastLlm = undefined; ctx.llmAcc = undefined; ctx.creditosHiggs = undefined; ctx.cur = step; ctx.lap = lapPath(); ctx.quiet = quiet;
      // traza: lo que la tarjeta recibe, ya interpolado (en «completo» y solo de las vueltas que se guardan)
      const startedAt = o.trace ? new Date(t0).toISOString() : undefined;
      let inputs: Record<string, string> | undefined;
      if (o.trace?.level === "completo" && !quiet) { try { inputs = this.traceInputs(step, ctx, o.secrets); } catch { /* sin entradas: no debe romper la tarjeta */ } }
      const pasoMedido = step;
      const medir = (status: "ok" | "error", ms: number, skipped = false) => {
        if (!o.trace || !o.metricas) return;
        medirTarjeta(o.metricas, (ctx.stack ?? [flow.id]).join("/"), {
          ...stepInfo(pasoMedido), status, ms, skipped, llm: ctx.lastLlm,
          llmTotal: ctx.llmAcc?.total, llmPorModelo: ctx.llmAcc?.porModelo,
        }, !skipped && pasoMedido.kind === "mcp" ? 1 : 0, ctx.creditosHiggs);
      };
      const traced = (): Partial<RunStepRecord> => (o.trace ? { startedAt, ...(inputs && Object.keys(inputs).length ? { inputs } : {}), ...(ctx.lastLlm ? { llm: llmForLevel(ctx.lastLlm, o.secrets, o.trace.level) } : {}), ...(ctx.llmAcc ? { llmTotal: ctx.llmAcc.total, llmPorModelo: ctx.llmAcc.porModelo } : {}) } : {});
      try {
        let shown: unknown, skipped = false;
        if (lop === "each") {
          const s = step as LogicStep;
          let fr = top && top.eachId === s.id ? top : undefined;
          if (!fr) {                                                   // entra al ciclo
            const endIdx = matchEnd(steps, index);
            if (endIdx < 0) throw new Error(`"${s.title}": le falta su tarjeta «Fin del ciclo»`);
            const all = asRows(interpolateDeep(s.rows ?? "", ctx)), limit = Math.min(o.loopLimit ?? Infinity, Number(s.max) || 500);
            const end = steps[endIdx] as LogicStep;
            if (!all.length) { ctx.steps[end.saveAs ?? end.id] = []; ctx.steps[end.id] = []; nextId = end.next === null ? null : end.next ?? steps[endIdx + 1]?.id ?? null; shown = "sin filas: el ciclo no corre"; }
            else { fr = { eachId: s.id, endId: end.id, rows: all.slice(0, limit), total: all.length, i: 0, acc: [], failed: false, errors: 0 }; frames.push(fr); }
          }
          if (fr) {
            ctx.steps[s.saveAs ?? "fila"] = fr.rows[fr.i]; ctx.steps[s.id] = fr.rows[fr.i];
            ctx.steps.ciclo = { numero: fr.i + 1, total: fr.rows.length };
            shown = fr.i === 0 ? { vuelta: `1 de ${fr.rows.length}${fr.total > fr.rows.length ? ` (hay ${fr.total}; ${o.loopLimit ? "en la prueba solo " + fr.rows.length : "tope " + fr.rows.length})` : ""}`, fila: fr.rows[0] } : `vuelta ${fr.i + 1} de ${fr.rows.length}`;
          }
        } else if (lop === "endEach") {
          const s = step as LogicStep, fr = top;
          if (!fr || fr.endId !== s.id) throw new Error(`"${s.title}": «Fin del ciclo» sin su «Por cada fila»`);
          if (!fr.failed) {
            const v = s.value !== undefined && s.value !== "" ? parseMaybe(interpolateDeep(s.value, ctx)) : ctx.last;
            if (Array.isArray(v)) fr.acc.push(...v); else if (v != null && v !== "" && typeof v !== "symbol") fr.acc.push(v);
          }
          fr.failed = false; fr.i++;
          if (fr.i < fr.rows.length) {
            const pause = Number((byId.get(fr.eachId) as LogicStep | undefined)?.ms) || 0;
            if (pause && !ctx.dry) await new Promise(r => setTimeout(r, Math.min(pause, 60_000)));
            nextId = fr.eachId; shown = undefined;
          } else {
            frames.pop();
            ctx.steps[s.saveAs ?? s.id] = fr.acc; ctx.steps[s.id] = fr.acc; ctx.last = fr.acc;
            shown = fr.acc;
            if (fr.errors) log({ ...stepInfo(step), status: "ok", ms: 0, output: `${fr.errors} de ${fr.rows.length} filas fallaron y se saltaron` });
          }
        } else {
          ctx.enCiclo = frames.length ? `${bot.id}:${flow.id}:${frames[0].eachId}` : undefined;         // 0.23.0: dentro de un ciclo, las tarjetas de IA reutilizan un proceso vivo durante esa ejecución
          const paso = step, ejecutar = () => (o.retry ? this.execWithRetry(bot, paso, ctx) : this.exec(bot, paso, ctx));
          const recurso = ctx.rama && lop !== "call" ? this.recursoPaso(bot, step, ctx) : undefined;   // 2026-11-21: GPU local / perfil de navegador: de a una aunque estén en ramas distintas
          const previo = lop === "paralelo" && paraleloPrevio?.stepId === step.id ? paraleloPrevio : undefined; paraleloPrevio = undefined;
          const res: unknown = lop === "call" ? await this.callFlow(bot, step as LogicStep, ctx, o, flow)
            : lop === "paralelo" ? await this.runParalelo(bot, step as LogicStep, ctx, o, flow, previo, r => { ramasPendientes = r; })
            : recurso ? await this.candados.con(recurso, async () => { this.cortarSiCorresponde(bot, ctx); return ejecutar(); })
            : await ejecutar();
          if (res instanceof Jump) {
            if (res.to !== undefined) nextId = res.to;
            if (res.value !== undefined) ctx.steps[step.id] = res.value;
            const where = nextId ? `sigue en "${byId.get(nextId)?.title ?? nextId}"` : "termina aquí";
            shown = res.show !== undefined ? res.show : res.note ? `${res.note} → ${where}` : where;
          }
          else if (res === SKIPPED) skipped = true;
          else { if (step.kind !== "trigger") { ctx.steps[step.id] = res; ctx.last = res; } shown = res; }
        }
        const ms = Date.now() - t0;
        medir("ok", ms, skipped);
        if (!quiet || (lop === "endEach" && shown !== undefined)) { if (!(lop === "endEach" && shown === undefined)) log({ ...stepInfo(step), status: "ok", ms, ...(skipped ? { skipped: true } : {}), ...preview(shown, o.secrets, o.maxOut), ...logOf(ctx.lastLog, o.secrets), ...traced(), ...(o.trace && lop === "each" && top === undefined && frames.length && lapsOmitted(frames[frames.length - 1].rows.length) ? { omitted: lapsOmitted(frames[frames.length - 1].rows.length) } : {}) }); }
        volcarRamas();
        o.onDone?.(step, index, ms, undefined, o.rama?.label);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        medir("error", Date.now() - t0);
        const fr = frames[frames.length - 1], each = fr ? byId.get(fr.eachId) as LogicStep | undefined : undefined;
        // «Si falla» de la propia tarjeta: anota el error y sigue (con la siguiente o con la que se eligió)
        const humana = e instanceof RevisionPendiente || this.personas.has(bot.id) || this.cancelled.has(bot.id);
        const own = !humana && lop !== "each" && lop !== "endEach" && (step.onError === "continue" || step.onError === "goto") ? step.onError : undefined;
        const skip = !humana && !own && !!fr && each?.onError !== "stop" && lop !== "each" && lop !== "endEach";
        if (!skip || fr!.errors < 20) log({ ...stepInfo(step), status: "error", ms: Date.now() - t0, error: redact(skip ? `(fila ${fr!.i + 1}) ${msg}` : own ? `${msg} · el flujo siguió` : msg, o.secrets), ...logOf(ctx.lastLog, o.secrets), ...traced() });
        volcarRamas();
        o.onDone?.(step, index, Date.now() - t0, msg, o.rama?.label);
        if (own) {
          ctx.steps[step.id] = { error: msg }; ctx.steps.error = { mensaje: msg, tarjeta: step.title };
          if (own === "goto" && step.onErrorTo && byId.has(step.onErrorTo)) nextId = step.onErrorTo;
        } else if (!skip) {
          if (e instanceof Error && !(e as { praderaStep?: string }).praderaStep) (e as { praderaStep?: string }).praderaStep = (o.prefix ?? "") + step.title;
          if (e instanceof Error && !o.prefix && !(e as { praderaPunto?: unknown }).praderaPunto) { const par = lop === "paralelo" ? (e as { praderaParalelo?: ParaleloSnap }).praderaParalelo : undefined; (e as { praderaPunto?: unknown }).praderaPunto = { stepId: step.id, titulo: step.title, frames: fotoCiclos(), vuelta: lapPath(), ...(par ? { paralelo: par } : {}) }; }   // 0.23.3: dónde quedó, para retomar (2026-11-21: en un paralelo, también qué ramas ya terminaron)
          throw e;
        } else { fr!.failed = true; fr!.errors++; nextId = fr!.endId; }           // esta fila falló: se salta y sigue con la siguiente
      }
      if (step.id === o.upTo) break;
      if (o.rama && nextId) {                                         // una rama termina al llegar a «luego» o al comienzo de otra rama; nunca se escapa
        if (nextId === o.rama.hasta || o.rama.cortes.has(nextId)) break;
        if (!o.rama.permitido.has(nextId)) throw new Error(`La rama «${o.rama.label}» quiso seguir en «${byId.get(nextId)?.title ?? nextId}», que está fuera de la rama: cada rama termina en la tarjeta «luego» de su «En paralelo».`);
      }
      step = nextId ? byId.get(nextId) : undefined;
    }
  }

  // ---------------------------------------------------------------- 2026-11-21: «En paralelo»
  private candados = new Candados();
  /** Por bot, los cortes de los paralelos en curso: «Detener» los dispara y corta todas las ramas (y sus aprobaciones abiertas). */
  private paralelosVivos = new Map<string, Set<AbortController>>();
  private recursoPaso(bot: Bot, step: Step, ctx: Ctx): string | undefined {
    return recursoDe(step, { motor: bot.engine, conexion: id => this.conns.get?.(id) as never, perfil: v => interpolate(String(v ?? ""), ctx) });
  }
  /** Al recibir su turno con un recurso exclusivo: si en la espera la detuvieron, la tarjeta no corre. */
  private cortarSiCorresponde(bot: Bot, ctx: Ctx) {
    const m = this.cancelled.has(bot.id) ? "Detenido por la persona" : ctx.rama?.corte.aborted ? String(ctx.rama.corte.reason ?? "Detenida") : undefined;
    if (m) throw Object.assign(new Error(m), { praderaCorte: true });
  }
  /**
   * Corre las ramas a la vez (hasta `max`), cada una con su propio contexto: lee lo que había antes del paralelo y escribe lo suyo; al terminar,
   * lo que guardó cada rama (saveAs, ids) pasa al flujo. «detener»: la primera que falla corta las demás y el paso falla con su motivo; «seguir»: las demás
   * terminan y el paso informa cuáles fallaron (las tarjetas de después que lean lo que no alcanzó a dejar una rama caída frenan con ese motivo).
   * `previo` (retomar): las ramas que ya habían terminado no se repiten; la que falló sigue desde su tarjeta. `entregar`: el registro de las ramas, por orden de inicio.
   */
  private async runParalelo(bot: Bot, s: LogicStep, ctx: Ctx, o: WalkOpts, flow: Flow, previo: ParaleloSnap | undefined, entregar: (r: RunStepRecord[]) => void): Promise<Jump> {
    const steps = flow.steps, mal = problemaParalelo(steps, s);
    if (mal) throw new Error(mal);
    const ramas = ramasDe(s), luego = luegoDe(s), modo = alFallarDe(s), max = concurrencia(s);
    const alcances = ramas.map(r => alcanceRama(steps, s, r));
    const nombres = alcances.map(a => new Set(steps.filter(x => a.ids.has(x.id)).flatMap(nombresDe)));
    if (ctx.bloqueadas) for (const n of nombres) for (const k of n) ctx.bloqueadas.delete(k);      // una vuelta anterior de este paralelo pudo dejar nombres frenados
    const base: Record<string, unknown> = { ...ctx.steps };
    const corte = new AbortController(), alCortarPadre = () => corte.abort(ctx.rama?.corte.reason);
    if (ctx.rama?.corte.aborted) alCortarPadre(); else ctx.rama?.corte.addEventListener("abort", alCortarPadre, { once: true });
    const vivos = this.paralelosVivos.get(bot.id) ?? new Set<AbortController>(); vivos.add(corte); this.paralelosVivos.set(bot.id, vivos);
    const registros: RunStepRecord[][] = ramas.map(() => []), escritos = ramas.map(() => new Set<string>());
    const resultados: Array<{ label: string; ok: boolean; ms: number; error?: string; retomada?: boolean }> = ramas.map(r => ({ label: r.label, ok: false, ms: 0, error: "no corrió" }));
    const snaps: ParaleloSnap["ramas"] = ramas.map(r => ({ label: r.label, hecha: false }));
    let primerError: unknown, primeraRama = "", revision: RevisionPendiente | undefined;
    const etiqueta = (label: string) => (ctx.rama ? `${ctx.rama.label} › ${label}` : label);
    const correr = async (i: number) => {
      const r = ramas[i], antes = previo?.ramas.find(x => x.label === r.label);
      if (antes?.hecha) { resultados[i] = { label: r.label, ok: true, ms: 0, retomada: true }; snaps[i] = { label: r.label, hecha: true }; return; }
      if (corte.signal.aborted) { resultados[i] = { label: r.label, ok: false, ms: 0, error: `no corrió: ${String(corte.signal.reason ?? "se detuvo")}` }; if (antes) snaps[i] = antes; return; }
      const bloqueadas = new Map(ctx.bloqueadas ?? []);
      nombres.forEach((n, j) => { if (j !== i) for (const k of n) bloqueadas.set(k, `que produce la rama «${ramas[j].label}» de «${s.title}», y las ramas corren a la vez: es una dependencia oculta. Mueve esta tarjeta después de «luego» (${luego}) o deja ambas en la misma rama`); });
      for (const k of nombres[i]) bloqueadas.delete(k);
      const label = etiqueta(r.label);
      const sub: Ctx = { ...ctx, steps: { ...base }, vacios: (ctx.vacios ??= {}), lastLog: undefined, lastLlm: undefined, llmAcc: undefined, cur: undefined, returned: undefined, bloqueadas, rama: { label, corte: corte.signal } };
      const t0 = Date.now();
      try {
        await this.walk(bot, flow, sub, { ...o, record: registros[i], desde: r.desde, resume: antes?.desde ? { desde: antes.desde, frames: antes.frames, paralelo: antes.paralelo } : undefined, upTo: undefined, lapBase: ctx.lap, quietBase: ctx.quiet || undefined,
          rama: { label, hasta: luego, cortes: alcances[i].cortes, permitido: alcances[i].ids, corte: corte.signal } });
        resultados[i] = { label: r.label, ok: true, ms: Date.now() - t0 }; snaps[i] = { label: r.label, hecha: true };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e), punto = (e as { praderaPunto?: { stepId: string; frames?: FrameSnap[]; paralelo?: ParaleloSnap } }).praderaPunto;
        resultados[i] = { label: r.label, ok: false, ms: Date.now() - t0, error: redact(msg, o.secrets) };
        snaps[i] = { label: r.label, hecha: false, ...(punto ? { desde: punto.stepId, ...(punto.frames?.length ? { frames: punto.frames } : {}), ...(punto.paralelo ? { paralelo: punto.paralelo } : {}) } : antes ?? {}) };
        if (e instanceof RevisionPendiente) revision ??= e;
        if (primerError === undefined && !(e as { praderaCorte?: boolean }).praderaCorte) {
          primerError = e; primeraRama = r.label;
          if (modo === "detener") corte.abort(`se detuvo porque falló la rama «${r.label}»`);
        }
      } finally {
        for (const [k, v] of Object.entries(sub.steps)) if (!(k in base) || base[k] !== v) { ctx.steps[k] = v; escritos[i].add(k); }      // lo que dejó la rama pasa al flujo (aunque haya fallado: retomar lo usa)
        for (const k of Object.keys(base)) if (!(k in sub.steps)) delete ctx.steps[k];
        if (sub.humanOk) ctx.humanOk = true;
        if (sub.publicacionTicket) ctx.publicacionTicket = sub.publicacionTicket;
      }
    };
    const cola = ramas.map((_, i) => i);
    const trabajador = async () => { for (let i = cola.shift(); i !== undefined; i = cola.shift()) await correr(i); };
    try { await Promise.all(Array.from({ length: Math.min(max, ramas.length) }, trabajador)); }
    finally {
      vivos.delete(corte); if (!vivos.size) this.paralelosVivos.delete(bot.id);
      ctx.rama?.corte.removeEventListener("abort", alCortarPadre);
      const de = o.orden!.de;
      entregar(registros.flat().sort((a, b) => (de.get(a) ?? 0) - (de.get(b) ?? 0)));
    }
    const salida = { ramas: resultados.map(x => ({ label: x.label, ok: x.ok, ms: x.ms, ...(x.error && !x.ok ? { error: x.error } : {}), ...(x.retomada ? { retomada: true } : {}) })) };
    const fallidas = resultados.filter(x => !x.ok);
    if (fallidas.length && (revision || modo === "detener" || corte.signal.aborted || fallidas.length === ramas.length)) {
      const e0 = revision ?? primerError ?? Object.assign(new Error(String(corte.signal.reason ?? "Detenida")), { praderaCorte: true });
      const e = e0 instanceof Error ? e0 : new Error(String(e0));
      if (primerError !== undefined && !(e instanceof RevisionPendiente)) e.message = `Rama «${primeraRama}»: ${e.message}`;
      delete (e as { praderaPunto?: unknown }).praderaPunto;
      Object.assign(e, { praderaParalelo: { stepId: s.id, ramas: snaps } satisfies ParaleloSnap });
      throw e;
    }
    if (fallidas.length) {                                            // «seguir»: lo que una rama caída no alcanzó a dejar frena a quien lo lea después
      ctx.bloqueadas = new Map(ctx.bloqueadas ?? []);
      resultados.forEach((x, i) => { if (!x.ok) for (const k of nombres[i]) if (!escritos[i].has(k)) ctx.bloqueadas!.set(k, `que debía dejar la rama «${x.label}» de «${s.title}», y esa rama falló (${x.error ?? "sin motivo"}); el paralelo siguió porque «Si una rama falla» dice «dejar terminar las demás»`); });
      this.out.appendLine(`  [en paralelo] ${s.title}: ${fallidas.length} de ${ramas.length} ramas fallaron (${fallidas.map(x => x.label).join(", ")}); siguió con las demás`);
    }
    if (s.saveAs) ctx.steps[s.saveAs] = salida;
    ctx.last = salida;
    return new Jump(luego, undefined, salida, salida);
  }

  /** «Ejecutar otro flujo»: corre otro flujo de la misma plantilla con su propio contexto y devuelve su resultado. */
  private async callFlow(bot: Bot, s: LogicStep, ctx: Ctx, o: WalkOpts, from: Flow): Promise<unknown> {
    const flows = flowsOf(o.tpl), id = interpolate(String(s.flow ?? ""), ctx).trim();
    if (!id) throw new Error(`"${s.title}": falta elegir qué flujo ejecutar`);
    const target = flows.find(x => x.id === id);
    if (!target) throw new Error(`"${s.title}": el flujo "${id}" no existe en esta plantilla`);
    const stack = ctx.stack ?? [from.id], name = (x: string) => `«${flows.find(y => y.id === x)?.name ?? x}»`;
    if (stack.includes(target.id)) throw new Error(`"${s.title}": el flujo ${name(target.id)} terminaría ejecutándose dentro de sí mismo (${[...stack, target.id].map(name).join(" → ")}). Quita esa llamada para que no dé vueltas sin fin.`);
    if (stack.length > MAX_DEPTH) throw new Error(`"${s.title}": hay demasiados flujos uno dentro de otro (máximo ${MAX_DEPTH} niveles)`);
    const input = s.input === undefined || s.input === "" ? undefined : parseMaybe(interpolateDeep(s.input, ctx));
    const sub: Ctx = { higgs: ctx.higgs, vars: ctx.vars, steps: {}, revisionPorCanal: ctx.revisionPorCanal, dry: ctx.dry, stack: [...stack, target.id], attended: ctx.attended, secrets: ctx.secrets, secretNames: ctx.secretNames, tplId: ctx.tplId, globals: ctx.globals, globalSecretNames: ctx.globalSecretNames, sitios: ctx.sitios,publicacionRunId:ctx.publicacionRunId, observarAjuste: ctx.observarAjuste,
      trigger: { type: "manual", at: new Date().toISOString(), body: input, flow: from.name, flowId: from.id } };
    await this.walk(bot, target, sub, { ...o, resume: undefined, desde: undefined, upTo: undefined, onStart: undefined, onDone: undefined, prefix: `${o.prefix ?? ""}${s.title} › `, lapBase: ctx.lap, quietBase: ctx.quiet });
    const out = sub.returned ? sub.returned.value : sub.last;
    if (s.saveAs) ctx.steps[s.saveAs] = out;
    return out;
  }

  // ---------------------------------------------------------------- herramientas de la tarjeta de IA
  /** Consulta el catálogo vigente antes de clasificar una herramienta; un error no acredita solo lectura. */
  private async mcpToolWrites(server: string, tool: string): Promise<boolean> {
    let tools:Array<{name:string;writes?:boolean}>;
    try{tools=await this.mcp.listTools(server);}catch{throw new Error(`No pude comprobar el catálogo de ${server}. No se ejecutó la herramienta; reconecta el MCP y vuelve a intentarlo.`);}
    const t=tools.find(t=>t.name===tool);
    if(!t)throw new Error(`La herramienta ${tool} no aparece en el catálogo de ${server}. Actualiza la conexión antes de ejecutarla.`);
    return t.writes===true;
  }
  /** ¿El flujo tiene tarjetas que escriben, envían o corren código? (una herramienta de IA que lo ejecute debe declararse con writes). */
  private flowWrites(f: Flow): boolean { return f.steps.some(st => st.kind === "code" || st.kind === "program" || st.kind === "mcp" || (st.writes ?? implicitWriteOf(st))); }

  /**
   * Ejecuta UNA herramienta de una tarjeta de IA. Solo llegan aquí las declaradas en la tarjeta (el bucle ya comparó el nombre exacto).
   * Una herramienta que escribe o envía exige `writes: true` en la tarjeta; en la prueba del editor no se ejecuta; no pregunta en cada uso (eso lo decide «Esperar aprobación»).
   * Las cabeceras de una API (con sus secretos) solo viajan en el pedido: nunca vuelven a la IA ni quedan en la traza.
   */
  private async runTool(bot: Bot, ctx: Ctx, spec: ToolSpec, args: Record<string, unknown>): Promise<ToolOutcome> {
    const d = spec.decl as AiTool, title = ctx.cur?.title ?? "IA";
    const mayWrite = spec.type === "http" ? toolNeedsWrites(d) : spec.type === "mcp" ? await this.mcpToolWrites(String(d.server), String(d.tool)) : false;
    if (mayWrite && !spec.writes) throw new Error(`La herramienta «${spec.name}» escribe o envía datos y la tarjeta no la declara con "writes": true: no se ejecutó.`);
    if (spec.writes && (spec.type === "http" || spec.type === "mcp")) {
      if (ctx.dry) return { text: "(omitida en la prueba: esta herramienta escribe o envía)", skipped: true };
    }
    const text = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v, null, 1) ?? "");
    switch (spec.type) {
      case "mcp": return { text: (await this.mcp.call(String(d.server), String(d.tool), args)).text };
      case "http": {
        const method = String(d.method ?? "GET").toUpperCase();
        let url: URL;
        try { url = new URL(String(d.url)); } catch { throw new Error(`La dirección de «${spec.name}» no es válida.`); }
        if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(`La dirección de «${spec.name}» debe ser http o https.`);
        const q = args.query;                      // la IA solo aporta la query y el cuerpo: la dirección (servidor y ruta) es la de la tarjeta
        if (q && typeof q === "object" && !Array.isArray(q)) { for (const [k, v] of Object.entries(q)) if (v !== null && v !== undefined) url.searchParams.set(k, typeof v === "object" ? JSON.stringify(v) : String(v)); }
        else if (typeof q === "string" && q.trim()) for (const [k, v] of new URLSearchParams(q.replace(/^\?/, ""))) url.searchParams.append(k, v);
        const headers: Record<string, string> = {};
        for (const [k, v] of Object.entries(d.headers ?? {})) if (typeof v === "string") headers[k] = v;
        let body: string | undefined;
        if (method !== "GET" && method !== "DELETE" && args.body !== undefined && args.body !== null) {
          body = typeof args.body === "string" ? args.body : JSON.stringify(args.body);
          if (typeof args.body !== "string" && !Object.keys(headers).some(k => k.toLowerCase() === "content-type")) headers["content-type"] = "application/json";
        }
        let res: Response;
        try { res = await globalThis.fetch(url, { method, headers, body, redirect: "manual", signal: AbortSignal.timeout(20_000) }); }
        catch (e) { throw new Error(`No pude llamar a «${spec.name}»: ${e instanceof Error ? e.message : String(e)}`); }
        const out = await res.text();
        return { text: `HTTP ${res.status}${res.status >= 300 && res.status < 400 ? ` (redirección a ${res.headers.get("location") ?? "?"}: no se sigue)` : ""}\n${out.slice(0, 100_000)}` };
      }
      case "flow": {
        const o = ctx.walkOpts; if (!o) throw new Error(`La herramienta «${spec.name}» no puede ejecutar flujos en este contexto.`);
        const flows = flowsOf(o.tpl), id = String(d.flow ?? "").trim(), target = flows.find(x => x.id === id);
        if (!target) throw new Error(`El flujo «${id}» no existe en esta plantilla.`);
        const stack = ctx.stack ?? [], name = (x: string) => `«${flows.find(y => y.id === x)?.name ?? x}»`;
        if (stack.includes(target.id)) throw new Error(`El flujo ${name(target.id)} terminaría ejecutándose dentro de sí mismo (${[...stack, target.id].map(name).join(" → ")}).`);
        if (stack.length > MAX_DEPTH) throw new Error(`Hay demasiados flujos uno dentro de otro (máximo ${MAX_DEPTH} niveles).`);
        if (this.flowWrites(target) && !spec.writes) throw new Error(`El flujo ${name(target.id)} tiene tarjetas que escriben, envían o corren código: la herramienta debe declararse con "writes": true. No se ejecutó.`);
        const sub: Ctx = { higgs: ctx.higgs, vars: ctx.vars, steps: {}, revisionPorCanal: ctx.revisionPorCanal, dry: ctx.dry, stack: [...stack, target.id], attended: ctx.attended, secrets: ctx.secrets, secretNames: ctx.secretNames, tplId: ctx.tplId, globals: ctx.globals, globalSecretNames: ctx.globalSecretNames, sitios: ctx.sitios,publicacionRunId:ctx.publicacionRunId, observarAjuste: ctx.observarAjuste,
          trigger: { type: "manual", at: new Date().toISOString(), body: args.input, flow: stack.length ? name(stack[stack.length - 1]) : "", flowId: stack[stack.length - 1] } };
        await this.walk(bot, target, sub, { ...o, resume: undefined, desde: undefined, upTo: undefined, onStart: undefined, onDone: undefined, prefix: `${o.prefix ?? ""}${title} › ${spec.name} › `, lapBase: ctx.lap, quietBase: ctx.quiet });
        return { text: text(sub.returned ? sub.returned.value : sub.last) };
      }
      case "kb": {
        if (!this.dbs) throw new Error("Bases de datos no disponibles");
        const query = String(args.query ?? "").trim(); if (!query) throw new Error("Falta «query» (qué buscar).");
        const limit = Math.min(10, Math.max(1, Math.floor(Number(args.limit)) || 5));
        const hits = await runKb({ id: "t", kind: "kb", title: "", op: "search", query, limit, ...(d.base ? { base: d.base } : {}) } as KbStep, { ...this.env(bot, ctx), dbs: this.dbs, embed: (texts, connection, model) => this.conns.embed(connection, texts, model) }) as Array<Record<string, unknown>>;
        return { text: text(hits.map(h => ({ ...h, texto: String(h.texto ?? "").slice(0, 1200) }))) };
      }
      case "table": {
        const where: Record<string, string> = {};
        if (args.where && typeof args.where === "object" && !Array.isArray(args.where)) for (const [k, v] of Object.entries(args.where)) where[k] = typeof v === "object" ? JSON.stringify(v) : String(v);
        const limit = Math.min(200, Math.max(1, Math.floor(Number(args.limit)) || 20));
        return { text: text(await runTable({ id: "t", kind: "table", title: "", op: "query", table: String(d.table), where, limit } as TableStep, this.env(bot, ctx))) };
      }
    }
  }

  private async execWithRetry(bot: Bot, step: Step, ctx: Ctx) {
    const tries = this.objetivosEjecutando.has(bot.id) ? 1 : (step.retries ?? 0) + 1;
    let last: unknown;
    for (let i = 0; i < tries; i++) {
      try { return await this.exec(bot, step, ctx); }
      catch (e) { if (e instanceof RevisionPendiente || esPublicacion(step) || this.cancelled.has(bot.id) || this.personas.has(bot.id)) throw e; last = e; if (i < tries - 1) await new Promise(r => setTimeout(r, 1000 * (i + 1))); }
    }
    throw last;
  }

  /** Tarjeta de IA con tripulación: el preset fija conexión y modelo de su función (ej. texto = Sonnet en tripulacion-claude). Sin preset ni función, la tarjeta queda igual. */
  private conTripulacion(s: AiStep): AiStep {
    const r = aplicarTripulacionAPaso(s, s.tripulacionPreset, s.tripulacionFuncion, c => !!this.conns.get?.(c));
    if (r.aviso) this.out.appendLine(`  [tripulación] ${r.aviso}`);
    return r.paso;
  }
  /** Medidor de audio real (oído de la página) para la mezcla medida de `produccion/audio.ts`: la usan la producción y la tarjeta «video». */
  private medidorAudio(): MedidorAudio {
    return { nivel: async pistas => (await nivelDePistas(pistas, f => medirAudio(f)))?.volumen.integrado, efecto: async f => { const m = await medirAudio(f); return { golpe: primerGolpeFuerte(m), lufs: m.volumen.integrado }; } };
  }

  /**
   * Tripulación del Director (2026-11-21): preset (luna-primero = como siempre) + lo que la tarjeta fije por función; un modelo fijo reintenta consigo y
   * luego cae a la escalera del bot; sin cupo baja a ella. Lo usan el Director de video (tres roles) y la producción (cinco directores + crítico).
   */
  private tripulacionDirector(bot: Bot, s: DirectorStep, ctx: Ctx) {
    const trip = resolverTripulacion(s.tripulacionPreset, s.tripulacion), cupo = nuevoCupo();
    for (const a of trip.avisos) this.out.appendLine(`  [director] ${a}`);
    const fabricar = (sk: string[] | undefined, animacion = false) => (conexion: string | undefined, modelo: string | undefined): LlamarIA | undefined => {
      if (conexion && !this.conns.get?.(conexion)) return undefined;
      return async (system, prompt) => { const rr = await this.llmCall(bot, conexion || s.engine, prompt, { system, skillsIds: sk, animacion, timeoutMs: 180_000, ...(modelo ? { model: modelo } : {}) }); this.anotarLlm(ctx, this.singleTrace(rr, prompt, system)); return rr.text; };
    };
    /** animacion = el que escribe código de escenas: además de sus skills de rol recibe las animacion-* de la técnica de cada escena (presupuesto propio). */
    const asignar = (f: FuncionTripulacion, base: NivelDirector[], sk: string[] | undefined, modo: "delegar" | "lanzar", animacion = false) => asignarEscalera(base, trip.tripulacion[f], { funcion: f, fabricar: fabricar(sk, animacion), cupo, aviso: l => this.out.appendLine(l), origen: trip.propias.includes(f) ? "fijo en la tarjeta" : `preset ${trip.preset}`, modo });
    return { trip, asignar };
  }

  /**
   * Director op «produccion» (pipeline de producción, fase 1): cinco directores en cadena (historia → escenas → arte → cámara → sonido) llenan la biblia
   * del episodio, se dibuja el animatic, el crítico ciego lo puntúa mirando SOLO la hoja de contacto (si la conexión ve imágenes) y, con «producir: si»
   * y un animador instalado, se anima cada escena en paralelo y se monta. Tripulación: historia/escenas = función guionista, arte = arte, cámara y
   * sonido = camara (el sonido del Director siempre fue del de cámara y montaje; la función «sonido» de la tripulación es la que EJECUTA voces y SFX).
   */
  /** Llamada que MIRA una imagen: hoy solo el CLI de Claude (abre el archivo con Read, única herramienta, con la carpeta de la imagen como carpeta de trabajo). Sin soporte: undefined. */
  private verImagen(bot: Bot, conexion: string, modelo: string | undefined, skill: string, ctx: Ctx, animacion = false): { ver: (system: string, prompt: string, imagen: string) => Promise<string> } | undefined {
    const c = this.conns.get?.(conexion) as { type?: string; cli?: string } | undefined;
    if (!(c?.type === "cli" && c.cli === "claude")) return undefined;
    return { ver: async (system, prompt, imagen) => { const rr = await this.llmCall(bot, conexion, `${prompt}\n\nLa imagen es el archivo «${path.basename(imagen)}» de tu carpeta de trabajo: ábrelo con la herramienta Read y mírala antes de responder.`, { system, skillsIds: skillsDeDirector(skill), animacion, cwd: path.dirname(imagen), cwdPedido: true, perfil: { permitidas: ["Read"] }, timeoutMs: 180_000, ...(modelo ? { model: modelo } : {}) }); this.anotarLlm(ctx, this.singleTrace(rr, prompt, system)); return rr.text; } };
  }
  /**
   * Línea editorial por defecto (media/video/editorial + src/runner/produccion/editorial*.ts) de Homura, Canelo y Bruno: se elige por id de plantilla.
   * Orden: fuente → fuentes adicionales (`fuentesExtra`, del paso web/investigar del flujo) → laboratorio local → ángulo → guion → voz ElevenLabs en una toma
   * → música bajo la voz → render → observaciones. Sin ángulo nuevo no se escribe guion. `editorial: "no"` en la tarjeta vuelve a la cadena anterior.
   */
  private async produccionEditorial(bot: Bot, s: DirectorStep, ctx: Ctx): Promise<unknown> {
    const raw = s as unknown as Record<string, unknown>, env = this.env(bot), plantillaId = bot.template!.id;
    const dossier = s.datos === undefined || s.datos === null || s.datos === "" ? "" : typeof s.datos === "string" ? s.datos : JSON.stringify(s.datos);
    const tema = String(s.tema ?? "").trim() || dossier.split("\n").map(l => l.replace(/^#+\s*/, "").trim()).find(Boolean) || "";
    const carpeta = expandPath(String(s.carpeta || "~/Pradera/produccion/{{date}}").replace("{{date}}", new Date().toISOString().slice(0, 10)), env);
    const ia: NonNullable<Parameters<typeof producirEditorial>[1]["ia"]> = async (system, prompt, fase) => {
      const direccion = fase === "guion" || fase === "correccion";
      const skillsIds = direccion ? ["direccion-evidencia", "direccion-de-arte", "direccion-luz-color", "direccion-ritmo-accion"] : undefined;
      const r = await this.llmCall(bot, s.engine, prompt, { system, ...(skillsIds ? { skillsIds } : {}), timeoutMs: 180_000 });
      this.anotarLlm(ctx, this.singleTrace(r, prompt, system)); return r.text;
    };
    const cn = this.conns.get(String(s.narrarCon ?? "").trim()) ?? this.conns.all.find(c => c.kind === "elevenlabs");
    let eleven: { cfg: { key: string; base?: string }; voiceId: string } | undefined;
    if (cn?.kind === "elevenlabs") { try { const { cfg } = await this.conns.eleven(cn.id); eleven = { cfg, voiceId: resolverIdVozEditorial(cn, String(s.narrarVoz ?? "").trim() || undefined) }; } catch (e) { this.out.appendLine(`  [editorial] sin ElevenLabs: ${(e as Error).message}`); } }
    let extras: Array<{ medio: string; url: string; fecha?: string; autor?: string; extractos: string[] }> = [];
    try { const x = typeof raw.fuentesExtra === "string" ? JSON.parse(raw.fuentesExtra) : raw.fuentesExtra; if (Array.isArray(x)) extras = x; } catch { /* sin fuentes adicionales */ }
    // «Devolver al juez» / «Enviar ajustes del juez» / «Aceptar y publicar igual» (2026-11-30): la corrida retoma ESTA pieza desde su tarjeta de producción
    const corr = ctx.correccion, archivoSalida = path.join(carpeta, "salida-editorial.json");
    if (corr?.aceptar) { try { const previaSalida = JSON.parse(fs.readFileSync(archivoSalida, "utf8")) as Record<string, unknown>; delete ctx.montajeJuzgado; ctx.revisionPorCanal = true; const o2 = { ...previaSalida, listoRevision: true, motivoRevision: "" }; if (s.saveAs) ctx.steps[s.saveAs] = o2; return o2; } catch { throw new Error("No quedó la salida de esta pieza en su carpeta: usa «Correr el bot ahora»."); } }
    const planPrevio = corr ? (() => { try { return JSON.parse(fs.readFileSync(path.join(carpeta, "plan.json"), "utf8")) as never; } catch { return undefined; } })() : undefined;
    // HIGGSFIELD (imagen o clip generados con IA dentro del video): apagado por defecto; la plantilla lo enciende con la variable HIGGSFIELD (campo «higgsfield» de la tarjeta o la variable del bot). En seco jamás se genera.
    const modoIA = ctx.dry ? undefined : modoGenerado(raw.higgsfield ?? ctx.vars?.HIGGSFIELD);
    const configHiggs = vscode.workspace.getConfiguration("pradera");
    const vozHiggsId = String(raw.higgsfieldVozId ?? ctx.vars?.HIGGSFIELD_VOZ_ID ?? configHiggs.get("higgsfield.vozId") ?? "").trim();
    const vozHiggsTipo = String(raw.higgsfieldVozTipo ?? ctx.vars?.HIGGSFIELD_VOZ_TIPO ?? configHiggs.get("higgsfield.vozTipo") ?? "preset");
    const higgs = !ctx.dry && vozHiggsId && (vozHiggsTipo === "preset" || vozHiggsTipo === "element")
      ? { cli: this.higgsCli(ctx), voiceId: vozHiggsId, voiceType: vozHiggsTipo as "preset" | "element", motor: raw.higgsfieldVozMotor ?? ctx.vars?.HIGGSFIELD_VOZ_MOTOR ?? configHiggs.get("higgsfield.vozMotor"), tope: configHiggs.get("higgsfield.creditosPorCorrida", CLI_CREDITOS_POR_CORRIDA) }
      : undefined;
    const histFile = path.join(this.storageDir, "editorial", `secuencia-${plantillaId}.json`);
    const previa = (() => { try { return JSON.parse(fs.readFileSync(histFile, "utf8")) as never[]; } catch { return undefined; } })();
    const r = await producirEditorial({ tema, plantillaId, texto: dossier, carpeta, extras, semilla: tema, ...(corr?.texto ? { notas: [corr.texto] } : {}), ...(planPrevio ? { planPrevio } : {}), ...(typeof raw.dondeCodigo === "string" && raw.dondeCodigo.trim() ? { dondeCodigo: raw.dondeCodigo.trim() } : {}), ...(raw.marca && typeof raw.marca === "object" ? { marca: raw.marca as { acento?: string; nombre?: string } } : {}) }, {
      ia, ...(modoIA ? { generado: { cli: this.higgsCli(ctx), calidad: modoIA } } : {}), voz: { eleven, higgs, permitirLocal: true }, mediaDir: path.join(__dirname, "..", "media", "video"), ...(previa ? { previa } : {}), log: l => this.out.appendLine(l),
      guardarSecuencia: v => { try { fs.mkdirSync(path.dirname(histFile), { recursive: true }); fs.writeFileSync(histFile, JSON.stringify(v)); } catch { /* el historial es una comodidad */ } },
      musica: async ({ segundos, prompt }) => {
        if (!cn || cn.kind !== "elevenlabs" || !eleven) return undefined;
        const huella = createHash("sha256").update(JSON.stringify([prompt, Math.ceil(segundos / 10), cn.id])).digest("hex").slice(0, 24), file = path.join(this.storageDir, "musica-cache", `editorial-${huella}.mp3`);
        if (fs.existsSync(file)) return file;
        const m = await elevenMusicaEditorial(eleven.cfg, { prompt, seconds: Math.min(120, Math.max(30, segundos)), instrumental: true }); await fs.promises.mkdir(path.dirname(file), { recursive: true }); await fs.promises.writeFile(file, m.bytes); return file;
      },
    });
    for (const o of r.observaciones) this.out.appendLine(`  [editorial] observación: ${o}`);
    const motivo = r.sinAngulo ? r.observaciones.filter(o => /ángulo|tema/i.test(o)).join(" ") : r.observaciones.slice(0, 8).join(" · ").slice(0, 700);
    const out = { ok: r.ok, etapa: r.sinAngulo ? "angulo" : r.sinLaboratorio ? "laboratorio" : "produccion", sinAngulo: !!r.sinAngulo, video: r.archivo ?? null, publicacion: r.publicacion ?? null, fuentes: r.fuentes ?? "", textos: r.textos ?? null, hojaFinal: r.hoja ?? null, hoja: r.hoja ?? null, carpeta: r.carpeta, aporte: r.angulo?.aporte ?? null, fuentesExtra: r.extras.map(x => ({ medio: x.medio, url: x.url })), medicion: r.medicion ? { laboratorio: r.medicion.laboratorio, declaracion: r.medicion.declaracion } : null,
      voz: r.voz?.motor ?? null, ia: r.ia ? { generado: r.ia.generado, etiqueta: r.ia.etiqueta, creditos: r.ia.creditos, omitidas: r.ia.omitidas } : null, musica: r.musica ?? null, planPor: r.planPor, verificacion: r.verificacion ? { desfaseMaxMs: r.verificacion.desfase_max_abs_ms, tramoQuietoMaxS: r.verificacion.tramo_quieto_max_s, silenciosVoz: r.verificacion.silencios_voz.cantidad, audio: r.verificacion.audio } : null,
      listoRevision: r.ok && !r.sinAngulo, motivoRevision: motivo, observaciones: r.observaciones, errores: r.errores, avisos: r.errores, llamadas: 0, creditos: "" };
    try { fs.writeFileSync(archivoSalida, JSON.stringify(out)); } catch { /* la salida guardada sirve para «Aceptar y publicar igual» */ }
    // JUEZ de la línea editorial (2026-11-30): el ciclo del guion (hasta 4 vueltas con el director) ES el ciclo autónomo; su dictamen (vueltas, lo corregido, lo pendiente) queda en el contador de la pieza y en la ficha
    if (r.dictamen && r.archivo && !ctx.dry && ctx.publicacionRunId) {
      const dict = r.dictamen, runId = ctx.publicacionRunId;
      try {
        await this.ciclosReady; await this.ciclos.asociar(bot.id, runId, { carpeta });
        if (!corr) for (let k = 1; k < dict.vueltas; k++) await this.ciclos.contarAutomatica(bot.id, runId);
        await this.ciclos.cerrar(bot.id, runId, dict.pendiente.length ? "necesita-revision" : "limpia", fallasDeAjustes(dict.pendiente));
        if (!(ctx.lap?.length) && (ctx.stack?.length ?? 1) <= 1) ctx.puntoAjuste = { stepId: s.id, titulo: s.title };   // desde aquí se retoma al devolverla al juez
      } catch (e) { this.out.appendLine(`  [juez] no pude registrar el dictamen de la pieza: ${(e as Error).message}`); }
    }
    // un bot que produce SIEMPRE deja su pieza en Publicaciones para revisión, aunque no tenga redes activas (sin destino, como «Producción»)
    if (r.archivo && !ctx.dry && ctx.publicacionRunId && sinRedesActivas(bot.destinos, (() => { const tpl = this.tplOf(bot); return tpl ? redesDePlantilla(flowsOf(tpl).flatMap(f => f.steps)) : []; })())) {   // 2026-12-02: «sin redes» = TODAS las de su plantilla apagadas (con Instagram apagado de fábrica, un bot de LinkedIn no queda sin redes)
      try {
        await this.publicacionesReady;
        await this.publicaciones.mostrarAjustes({ botId: bot.id, bot: bot.name, runId: ctx.publicacionRunId, stepId: [...(ctx.stack ?? []), s.id, ...(ctx.lap ?? [])].join("/"), tarjeta: s.title, titulo: tema }, r.archivo,
          `Pieza lista para tu revisión: este bot no tiene redes activas, así que no sale a ninguna. ${r.dictamen?.pendiente.length ? "El juez dejó observaciones; " : "El juez no dejó observaciones; "}tú decides: publicarla igual, rechazarla o devolvérsela.`);
        out.motivoRevision = out.motivoRevision || "pieza en Publicaciones para tu revisión (sin redes activas)";
      } catch (e) { this.out.appendLine(`  [publicaciones] no pude dejar la pieza para revisión: ${(e as Error).message}`); }
    }
    if (s.saveAs) ctx.steps[s.saveAs] = out;
    if (r.errores.length) throw new Error("La producción editorial se detuvo: " + r.errores[0]);
    return out;
  }

  private async produccionEpisodio(bot: Bot, s: DirectorStep, ctx: Ctx, imagenesLocales: boolean): Promise<unknown> {
    if (esPlantillaEditorial(bot.template?.id) && !/^(no|0|false)$/i.test(String((s as unknown as Record<string, unknown>).editorial ?? ""))) return this.produccionEditorial(bot, s, ctx);
    const { trip, asignar } = this.tripulacionDirector(bot, s, ctx), env = this.env(bot);
    const FUNCION: Record<Director, FuncionTripulacion> = { historia: "guionista", escenas: "guionista", arte: "arte", camara: "camara", sonido: "camara" };
    const esc = Object.fromEntries(DIRECTORES.map(d => { const sk = skillsDeDirector(`produccion-${d}`); return [d, asignar(FUNCION[d], this.escaleraDirector(bot, s, sk, ctx), sk, "delegar")]; })) as EscalerasProduccion;
    // crítico ciego: hoy solo el CLI de Claude recibe imágenes en Pradera (abre el JPG con su herramienta Read, sin ninguna otra herramienta)
    // crítico del animatic y juez del montaje con VISIÓN REAL, elegida por capacidad del motor (src/runner/vision.ts), no por nombre de CLI
    const ac = trip.tripulacion.critico, idC = ac?.conexion || s.engine || bot.engine;
    const vision: VisionCritico = this.motorConVision(bot, idC, ac?.modelo, "produccion-critico", ctx, "crítico del animatic");
    const juezFinal = this.visionJuezFinal(bot,idC,ac?.modelo,ctx);
    const motor: MotorVideo = {
      render: async (g, out, o) => { { const sj = await prepararSujetos(g, { onLog: l => this.out.appendLine(`  [produccion] ${l}`) }); for (const a of sj.avisos) this.out.appendLine(`  [produccion] aviso: ${a}`); } const r = await renderVideoDetailed({ scene: "guion", params: { guion: g, vozSeg: o?.vozSeg ?? [], ...(o?.clips ? { clips: o.clips } : {}) }, out, width: ANCHO_MONTAJE, ...(o?.voces?.length ? { audio: { voice: o.voces.map(file => ({ file, at: 0 })) } } : {}) });
        // .srt junto al MP4 (2026-11-28): los mismos tiempos y el mismo texto que los subtítulos quemados (la publicación lo adjunta si existe)
        try { const srt = escribirSrt(g, o?.vozSeg, r.path); if (srt) this.out.appendLine(`  [produccion] subtítulos: ${path.basename(srt)}`); } catch (e) { this.out.appendLine(`  [produccion] no pude escribir el .srt: ${(e as Error).message.slice(0, 160)}`); }
        return { archivo: r.path, bytes: r.bytes }; },
      // hoja del video final con las reglas de audio (sync, sfx-faltante, lufs, duck): se mide el MP4 y, por separado, el nivel de la voz y de la música que entraron a la mezcla
      hoja: async (g, archivo, o) => {
        const mp4 = archivo.replace(/-hoja\.jpg$/i, ".mp4"), medirLufs = (f: string) => medirAudio(f);
        const medida = o.pistas && fs.existsSync(mp4) ? await medirAudio(mp4).catch((err: Error) => { this.out.appendLine(`  [produccion] no pude medir el audio del video: ${err.message}`); return undefined; }) : undefined;
        const mus = typeof g.audio?.musica === "object" ? g.audio.musica : undefined;
        const voz = medida && o.pistas?.voz.length ? await nivelDePistas(o.pistas.voz.map(file => ({ file })), medirLufs) : undefined;
        const musica = medida && o.pistas?.musica ? await nivelDePistas([{ file: o.pistas.musica, gain: mus?.ganancia }], medirLufs) : undefined;
        return hojaDeContacto(g, { archivo, ...(o.bytes !== undefined ? { bytes: o.bytes } : {}), ...(o.vozSeg ? { vozSeg: o.vozSeg } : {}), ...(o.clips ? { clips: o.clips } : {}), ...(medida ? { audio: { medida, ...(voz ? { voz } : {}), ...(musica ? { musica } : {}) } } : {}), n: 12, cols: 4 });
      },
    };
    const dossier = s.datos === undefined || s.datos === null || s.datos === "" ? undefined : typeof s.datos === "string" ? s.datos : JSON.stringify(s.datos);
    const tema = String(s.tema ?? "").trim() || (dossier ?? "").split(/\r?\n/).map(l => l.replace(/^#+\s*/, "").trim()).find(Boolean) || "";
    // Remotion (estudio externo, como sd-cli): solo se ofrece al Director de arte si el estudio está instalado y tiene el kit de Pradera
    const remCfg = this.cfgRemotion(env), remFalta = faltaRemotion(remCfg);
    if (remFalta.length && remCfg.estudio) this.out.appendLine(`  [produccion] Remotion apagado: ${remFalta.join("; ")}`);
    const tecnicas: Tecnica[] = ["codigo", "kit", "3d", "collage", ...(imagenesLocales ? ["imagen-local" as const] : []), ...(["si", "sí"].includes(String(s.clipsLocales ?? "").trim().toLowerCase()) ? ["clip-local" as const] : []), ...(remFalta.length ? [] : ["remotion" as const])];
    const num = (v: unknown) => (v === undefined || v === null || v === "" ? undefined : Number(v));
    const carpeta = expandPath(String(s.carpeta || "~/Pradera/produccion/{{date}}").replace("{{date}}", new Date().toISOString().slice(0, 10)), env);
    const producir = ["si", "sí", "true", "1"].includes(String(s.producir ?? "").trim().toLowerCase());
    // AUDIO del montaje (audio.ts): voces POR PERSONAJE (cada pieza de biblioteca trae su voz de ElevenLabs), música compuesta según la partitura del Director de sonido y un efecto
    // por acción (los mismos ayudantes que las tarjetas «ElevenLabs · música» y el plan audio.sonido del video). Opt-in por tarjeta: «narrar», «musica» y «sfx» en «si».
    const si = (v: unknown) => ["si", "sí", "true", "1", "on"].includes(String(v ?? "").trim().toLowerCase());
    const narrar = si(s.narrar), nc = String(s.narrarCon ?? "").trim(), nv = String(s.narrarVoz ?? "").trim() || undefined, cn = this.conns.get(String(s.musicaCon ?? "").trim()) ?? this.conns.all.find(c => c.kind === "elevenlabs");
    const editorial = s.serie === "homura-noticias";
    const lizV4 = editorial && !!nc && this.conns.get(nc)?.kind === "elevenlabs";
    const musica = si(s.musica) || (editorial && !String(s.musica ?? "").trim());
    // música de la biblioteca con licencia (<storageDir>/musica/indice.json): se usa SOLA si el índice tiene alguna pista usable (`musicaBiblioteca: "no"` la apaga); índice vacío = nada cambia. Semilla = carpeta de la corrida: misma corrida, misma pista. Nivel: el medidor de la música generada
    // `musicaBiblioteca: "no"` o `musica: "no"` la apagan; un índice roto o ilegible NUNCA tumba la producción (se sigue sin biblioteca y queda el motivo en el registro)
    let bibMusica: ReturnType<typeof bibliotecaMusicaActiva<MedidorAudio>>;
    if (producir) { try { bibMusica = bibliotecaMusicaActiva(leerIndiceMusica(this.storageDir), this.storageDir, opcionMusicaBiblioteca(s), carpeta, this.medidorAudio()); } catch (e) { this.out.appendLine(`  [musica] no pude leer la biblioteca de música (${(e as Error).message.slice(0, 160)}): sigo sin ella`); } }
    const audio: AudioProduccion | undefined = producir && (editorial || narrar || musica || si(s.sfx) || bibMusica) ? {
      ...(editorial ? { omitirMusicaProcedural: true } : {}),
      ...(bibMusica ? { bibliotecaMusica: bibMusica } : {}),
      ...(narrar ? { voz: async lineas => {
        const grupos = new Map<string, number[]>(); lineas.forEach((l, i) => { const k = (editorial ? nv || l.voz : l.voz || nv) || ""; grupos.set(k, [...(grupos.get(k) ?? []), i]); });
        const archivos: string[] = [], duraciones: number[] = []; let n = 0, sintetizadas = 0, reutilizadas = 0;
        for (const [k, idx] of grupos) {
          // caché por línea (voice.ts) en la carpeta de voz de la corrida: una corrección de un director solo paga las líneas cuyo texto, voz, modelo o actuación cambiaron
          const r = await synthesizeVoice({ lines: idx.map(i => lineas[i].texto), out: path.join(carpeta, "voz", `v${++n}`), recortarBordes: editorial, cache: { dir: path.join(carpeta, "voz", "cache"), huella: j => JSON.stringify({ c: nc, v: k, m: lizV4 ? "eleven_v4" : "", b: lizV4 ? lineas[idx[j]].beat : "" }) }, log: l => this.out.appendLine(`  [voz] ${l}`), ...(nc ? { provider: "cloud" as const, providerName: this.conns.get(nc)?.name ?? nc, speak: async (t: string, i: number) => this.conns.speech(nc, lizV4 ? vozLiz(t, lineas[idx[i]].beat) : t, {
            voice: k || undefined, ...(lizV4 ? { model: "eleven_v4" } : {}), anotar: uso => this.anotarLlm(ctx, uso),
          }) } : {}) });
          idx.forEach((i, j) => { archivos[i] = r.archivos[j]; duraciones[i] = r.duraciones[j]; });
          sintetizadas += r.sintetizadas ?? idx.length; reutilizadas += r.reutilizadas ?? 0;
        }
        this.out.appendLine(`  [voz] ${archivos.length} audio(s), ${Math.round(duraciones.reduce((a, d) => a + d, 0) * 100) / 100} s · ${grupos.size} voz(ces) distinta(s): ${[...new Set(lineas.map(l => l.nombre))].join(", ")}`);
        return { archivos, duraciones, sintetizadas, reutilizadas };
      } } : {}),
      ...(musica ? { musica: async ({ partitura, voz }) => {
        if (!cn) throw new Error("no hay una conexión de ElevenLabs para componer la música");
        const huella = createHash("sha256").update(JSON.stringify({ c: partitura.chunks, id: cn.id })).digest("hex").slice(0, 24), file = path.join(this.storageDir, "musica-cache", `musica-${huella}.mp3`);
        // la música a una ganancia que la deja 10 dB bajo la voz (medidas de los archivos): sin medida, la ganancia por defecto
        const ganancia = () => gananciaMusicaMedida(this.medidorAudio(), voz, file);
        if (fs.existsSync(file)) { this.out.appendLine(`  [elevenlabs] música reutilizada de la caché: ${path.basename(file)}`); return { archivo: file, reutilizada: true, ganancia: await ganancia() }; }
        const bytes = await this.conns.componerPorEscenas(cn.id, { chunks: partitura.chunks });
        await fs.promises.mkdir(path.dirname(file), { recursive: true }); await fs.promises.writeFile(file, bytes);
        this.out.appendLine(`  [elevenlabs] música compuesta por ${partitura.chunks.length} sección(es), ${partitura.segundos} s: ${path.basename(file)}`);
        return { archivo: file, ganancia: await ganancia() };
      } } : {}),
      ...(si(s.sfx) ? { sfx: async ({ sonido, escenas, voz }) => {
        const tope = num(s.maxSfx), r = await generarSfxDelPlan({ sonido, escenas, ...(tope !== undefined && Number.isFinite(tope) ? { max: tope } : {}), conexion: cn?.id, base: cn?.baseUrl, dir: path.join(this.storageDir, "sfx-cache"), io: ioDisco,
          generar: p => this.conns.elevenSfx(cn?.id, p.text, p.seconds, { model: p.model, loop: p.loop }) });
        this.out.appendLine(`  [elevenlabs] ${r.usados.length} efecto(s) del plan de sonido (${r.usados.filter(u => u.reutilizado).length} de la caché)`);
        // mezcla real: el golpe del efecto cae en la acción y su ganancia sale de su sonoridad medida respecto de la voz
        const efectos = await efectosMedidos(this.medidorAudio(), r.efectos, r.usados.map(u => u.nivel_voz_db), voz);
        return { efectos, usados: r.usados.map(u => ({ prompt: u.prompt, archivo: u.archivo, escena: u.escena, at: u.at, capa: u.capa, licencia: "ElevenLabs", reutilizado: u.reutilizado })), avisos: r.avisos };
      } } : {}),
    } : undefined;
    // animador real (simulacion.ts): una caja con navegador por corrida, abierta solo si se produce; se cierra al terminar
    let validadorProd: Promise<Validador> | undefined;
    const dirCeldas = path.join(os.homedir(), "Pradera", "recursos", "homura-celdas");
    const fondoCel = path.join(dirCeldas, "estudio-andes.png"), locutoraCel = path.join(dirCeldas, "homura-locutora.png");
    // Notas PENDIENTES de este bot (no de la corrida): se entregan al juez de ESTA producción y quedan leídas; las fallas que dejó el juez van a corregir al responsable.
    // Relanzada desde la ficha («Devolver al juez» / «Enviar ajustes del juez» / «Aceptar y publicar igual»): retoma ESTA pieza; las notas por bot quedan para la próxima corrida normal.
    const corr = editorial && producir ? ctx.correccion : undefined, pieza = editorial && producir ? { botId: bot.id, runId: ctx.publicacionRunId ?? "manual" } : undefined;
    if (corr?.aceptar) return this.aceptarPieza(bot, s, ctx);
    const notas = editorial && !corr ? this.publicaciones.notasPendientes(bot.id) : undefined;
    if (notas?.ids.length) await this.publicaciones.marcarNotasLeidas(notas.ids, ctx.publicacionRunId ?? "manual");
    const leerJson = <T,>(n: string): T | undefined => { try { return JSON.parse(fs.readFileSync(path.join(carpeta, n), "utf8")) as T; } catch { return undefined; } };
    const retomarCorr = corr ? { biblia: leerJson<import("./produccion").Biblia>("biblia.json"), animatic: leerJson<Guion>("animatic-guion.json"), montaje: leerJson<MontajePrevio>("montaje-previo.json") } : undefined;
    if (corr && (!retomarCorr?.biblia || !retomarCorr.animatic || !retomarCorr.montaje)) throw new Error("No se puede retomar la corrección: faltan la biblia, el animatic o el montaje anterior en la carpeta de la corrida.");
    await this.ciclosReady;
    if (pieza) await this.ciclos.asociar(pieza.botId, pieza.runId, { carpeta });
    // contador ÚNICO de la pieza: las vueltas ya gastadas se descuentan; cada vuelta automática se persiste ANTES de corregir
    const correcciones = pieza ? { usadas: corr ? corr.n - 1 : this.ciclos.ver(pieza.botId, pieza.runId)?.usadas ?? 0, max: MAX_CORRECCIONES_JUEZ, primeraPagada: !!corr,
      alCorregir: async () => (await this.ciclos.contarAutomatica(pieza.botId, pieza.runId)) !== undefined } : undefined;
    const conCeldas = editorial && si(s.celdasExperimentales) && fs.existsSync(fondoCel) && fs.existsSync(locutoraCel);
    // MARCA del video (2026-11-28): el sello de la tarjeta («marcaLogo», la misma firma PNG de las láminas) o, en la serie editorial, el de TuCanal que ya firma sus láminas
    const selloEditorial = path.join(os.homedir(), "Pradera", "tucanal", "tucanal-sello.png"), marcaRuta = String((s as { marcaLogo?: unknown }).marcaLogo ?? "").trim();
    const logoMarca = marcaRuta ? expandPath(marcaRuta, env) : editorial && fs.existsSync(selloEditorial) ? selloEditorial : undefined;
    const animar: AnimarEscena = animadorActual() ?? (async (spec, o) => {
      const datosCel = conCeldas && !o.barato && spec.estilo === "2d"
        ? `Si el plano pide a Homura como reportera, dispones de un fondo GPT-Image sin personaje (${JSON.stringify(fondoCel.replaceAll(path.sep, "/"))}) y su celda PNG con alfa (${JSON.stringify(locutoraCel.replaceAll(path.sep, "/"))}). Usa PK.dibujarImagen con rutas literales, PK.multiplano para separar fondo, personaje y gráficos; PK.exposicion elige una pose activa por pista. Mantén el sujeto que explica la noticia.`
        : "";
      return animarEscena({ ...spec, ...(datosCel ? { contexto: [spec.contexto, datosCel].filter(Boolean).join("\n") } : {}) } as never, { ...o, validador: await (validadorProd ??= abrirValidador()) }) as never;
    });
    if (num(s.maxLlamadas) === TOPE_LEGADO_PRODUCCION) this.out.appendLine(`  [produccion] la tarjeta trae el tope de ${TOPE_LEGADO_PRODUCCION} llamadas de un script viejo: no manda; rige el de fábrica (${MAX_LLAMADAS_TARJETA}). Para fijar otro, pon un número distinto de ${TOPE_LEGADO_PRODUCCION}.`);
    const r = await producirEpisodio({ tema, ...(dossier ? { dossier } : {}), duracion: num(s.duracion), aspecto: s.aspecto || "9:16", ...(s.tono ? { tono: s.tono } : {}), ...(s.serie ? { serie: String(s.serie) } : {}), tecnicas, nombresInternos: nombresInternosDe({ bot, bots: this.store.bots, grupos: this.store.gruposCuentas, serie: s.serie ? String(s.serie) : undefined }) }, {
      esc, vision,
      // juez de locución: solo texto, UNA llamada con el modelo más barato de la cadena (la escalera del sonido); su gasto lo anota `anotarLlm` dentro de esa escalera
      ...(esc.sonido[0] ? { juezLocucion: esc.sonido[0].ia } : {}), ...(editorial ? {juezFinal, observacionesPersona: corr ? (corr.origen === "persona" ? [corr.texto] : []) : notas?.notas ?? [], ...(corr?.origen === "juez" ? { fallasPendientes: fallasDeAjustes([corr.texto]) } : notas?.fallas.length ? { fallasPendientes: fallasDeAjustes(notas.fallas) } : {})} : {}), motor,
      ...(corr && retomarCorr ? { retomar: retomarCorr.biblia!, animaticPrevio: retomarCorr.animatic!, soloCorreccion: { montajePrevio: retomarCorr.montaje!, saltarPrimerJuicio: corr.origen === "juez" } } : {}), ...(correcciones ? { correcciones } : {}), biblioteca: new BibliotecaProduccion(path.join(this.storageDir, "biblioteca-produccion")), carpeta,
      ...(topeDeTarjeta(num(s.maxLlamadas)) !== undefined ? { maxLlamadas: topeDeTarjeta(num(s.maxLlamadas)) } : {}), ...(num(s.umbral) ? { umbral: num(s.umbral) } : {}),
      producir, ...(audio ? { audio } : {}), ...(logoMarca && fs.existsSync(logoMarca) ? { marca: { logo: logoMarca, ...(this.nombreMarcaBot(bot) ? { nombre: this.nombreMarcaBot(bot) } : {}) } } : {}), ...({ animar, modeloAnimacion: asignar("animacion", this.escaleraDirector(bot, s, skillsDeDirector("video-arte"), ctx, true), skillsDeDirector("video-arte"), "lanzar", true) }),
      // escenas «remotion»: el animador escribe el TSX; se renderiza en el estudio al tamaño del montaje (ANCHO_MONTAJE, 30 fps); sus skills animacion-* entran por la técnica «remotion» del pedido (grupo del animador, presupuesto propio)
      ...(remFalta.length ? {} : { remotion: animadorRemotion({ cfg: remCfg, carpeta: path.join(carpeta, "remotion"), width: ANCHO_MONTAJE, fps: 30, sistema: SISTEMA_REMOTION,
        modelo: asignar("animacion", this.escaleraDirector(bot, s, skillsDeDirector("video-arte"), ctx, true), skillsDeDirector("video-arte"), "lanzar", true) }) }),
      // ojo del animador (contrato de la rama del animador): con el CLI de Claude el MISMO modelo de animación abre la hoja con Read; si no, recibe la descripción medida
      ojo: { carpeta: path.join(carpeta, "ojo"), cuadros: 5, ...(this.verImagen(bot, trip.tripulacion.animacion?.conexion || s.engine || bot.engine, trip.tripulacion.animacion?.modelo, "video-arte", ctx, true) ?? {}) },
      log: l => this.out.appendLine(l),
    }).finally(async () => { if (validadorProd) await validadorProd.then(v => v.cerrar(), () => undefined); });
    for (const a of r.avisos) this.out.appendLine(`  [produccion] ${a}`);
    const montaje = r.produccion;
    // lo montado en el último corte queda junto a la biblia: «Enviar ajustes del juez» retoma desde aquí sin rehacer lo que no cambió
    if (montaje?.montajePrevio) try { fs.mkdirSync(carpeta, { recursive: true }); escribirAtomico(path.join(carpeta, "montaje-previo.json"), JSON.stringify(montaje.montajePrevio)); } catch (err) { this.out.appendLine(`  [produccion] no pude guardar el montaje para retomar: ${(err as Error).message}`); }
    const escenas = montaje?.escenas.map(e => ({
      ...e, motor: e.respaldo ? "concepto" : e.tecnica ?? (montaje.guion.escenas[e.escena - 1]?.datos?.estilo === "3d" ? "canvas-3d" : "canvas-2d"),
      tecnicasPlanificadas: r.biblia.arte?.tecnicas.filter(t => t.escena === e.escena),
    }));
    const dictamen = montaje?.dictamenes?.at(-1);
    const faltasRevision = [
      ...(r.presupuestoAgotado ? [r.presupuestoAgotado] : []),
      ...(montaje?.ajustesPendientes ? [montaje.ajustesPendientes] : []),
      ...(!montaje?.archivo ? ["Falta el montaje final."] : []),
      ...(!montaje?.conVoz ? ["Falta la narración."] : []),
      ...(editorial && musica && !montaje?.audio.musica ? ["Falta la banda sonora de ElevenLabs Music."] : []),
      ...(!escenas?.length ? ["Hay escenas sin animar."] : []),
      ...(escenas?.some(e => e.respaldo) ? [`${escenas.filter(e => e.respaldo).map(e => `Escena ${e.escena} con respaldo${respaldoConDato(r.biblia as never, e.escena - 1)}`).join("; ")}: ningún intento del animador ejecutó y va una escena de concepto sin personajes.`] : []),
      ...(escenas?.some(e => !e.ok && !e.respaldo) ? [`Escena(s) ${escenas.filter(e => !e.ok && !e.respaldo).map(e => e.escena).join(", ")} sin animar.`] : []),
      ...(montaje?.metricas?.movimiento?.ok !== true ? ["El movimiento del contenido no pasó la medición."] : []),
      ...(editorial && dictamen?.estado !== "apto" && !montaje?.fallasAbiertas?.length ? [dictamen?.motivo || dictamen?.hallazgos.filter(h => h.aplica).map(h => `Escena ${h.escena}: ${h.evidencia} ${h.edicion}`).join(" ") || "Pendiente el dictamen del montaje final."] : []),
      ...(editorial && !montaje?.metricas?.reglas?.some(r => r.id === "composicion") ? ["Falta la medición de composición."] : []),
    ];
    // la atribución de la pista de biblioteca (si su licencia la exige) se guarda junto al video (`<video>.atribucion.txt`) y, al preparar la publicación, queda COPIADA en su registro (`atribucionMusica`):
    // el envío real (`enviarPiezaEnRed`) la suma al texto de cada canal —también al que se editó en la ficha— con la forma que quepa en el límite de esa red
    if (montaje?.archivo) { try { guardarAtribucionVideo(montaje.archivo, (montaje.audio as { atribucion?: string }).atribucion ?? ""); } catch (e) { this.out.appendLine(`  [produccion] no pude guardar la atribución de la música: ${(e as Error).message}`); } }
    const out = { correccionesVerificadas: montaje?.correccionesVerificadas, ...(montaje?.correcciones ? { correcciones: montaje.correcciones } : {}), dictamenes: montaje?.dictamenes, ok: editorial && producir ? r.ok && faltasRevision.length === 0 : r.ok, etapa: r.etapa, biblia: r.archivoBiblia, animatic: r.animatic?.archivo, hoja: r.animatic?.hoja ?? null, critica: r.critica ? { fuente: r.critica.fuente, puntajes: r.critica.puntajes, promedio: r.critica.promedio, pasa: r.critica.pasa, culpable: r.critica.culpable, nota: r.critica.nota } : null, ritmo: r.animatic?.ritmo ?? [], biblioteca: r.biblioteca ?? null, video: montaje?.archivo ?? null, hojaFinal: montaje?.hoja ?? null, audio: montaje?.audio ?? null, creditos: montaje?.audio.creditos.join(" ") ?? "", escenas, metricasFinales: montaje?.metricas, listoRevision: faltasRevision.length === 0, motivoRevision: [...new Set(faltasRevision)].join(" "), notas: r.biblia.notas, llamadas: r.llamadas, avisos: r.avisos };
    this.out.appendLine(`  [produccion] ${out.ok ? `listo hasta ${r.etapa}` : `pendiente en ${r.etapa}`} · ${r.llamadas} llamada(s) de dirección y crítica · biblia ${r.archivoBiblia ?? "(sin guardar)"}`);
    if (editorial && producir && !out.listoRevision) {
      delete ctx.montajeJuzgado;
      ctx.observarAjuste?.(out.motivoRevision);
    }
    if (out.listoRevision && dictamen?.estado === "apto") ctx.montajeJuzgado = {archivo:dictamen.archivo, sha256:dictamen.sha256, visual:dictamen.revision === "visual"};
    if (pieza && !ctx.dry) {
      // estado de la pieza: limpia (sigue el flujo) · necesita tu revisión (se agotaron las vueltas con observaciones) · corrigiendo (quedan vueltas)
      if (!out.listoRevision && (montaje?.correcciones?.agotadas || r.presupuestoAgotado)) await this.descartarDeCupos(pieza.botId, pieza.runId, "La pieza necesita tu revisión: no sale por su cupo.");
      await this.ciclos.cerrar(pieza.botId, pieza.runId, out.listoRevision ? "limpia" : montaje?.correcciones?.agotadas || r.presupuestoAgotado ? "necesita-revision" : "corrigiendo", out.listoRevision ? [] : montaje?.fallasAbiertas ?? []);
      if (corr) await this.ciclos.sumarGasto(pieza.botId, pieza.runId, ctx.llmAcc?.total.costUsd);
      // lo que dejó la producción queda junto a la biblia: «Aceptar y publicar igual» lo retoma aunque el punto de control no haya podido guardarlo (valor grande)
      if (!out.listoRevision) try { escribirAtomico(path.join(carpeta, "pieza-salida.json"), JSON.stringify(out)); } catch { /* el punto de control también lo guarda */ }
      // una relanzada que quedó limpia resuelve la vista previa observada de la pieza
      if (corr && out.listoRevision && dictamen?.estado === "apto") for (const x of this.publicaciones.lista().filter(x => x.botId === pieza.botId && x.runId === pieza.runId && x.estado === "ajustes")) await this.publicaciones.resolverAjuste(x.id, dictamen.sha256);
      // el punto de control para retomar la pieza queda EN esta tarjeta (solo en el flujo principal, fuera de ciclos)
      if (!out.listoRevision && !(ctx.lap?.length) && (ctx.stack?.length ?? 1) <= 1) ctx.puntoAjuste = { stepId: s.id, titulo: s.title };
    }
    if (s.saveAs) ctx.steps[s.saveAs] = out;
    if (editorial && !ctx.dry && ctx.publicacionRunId && montaje?.archivo && !out.listoRevision) {
      try {
        await this.publicacionesReady;
        await this.publicaciones.mostrarAjustes({
          botId: bot.id, bot: bot.name, runId: ctx.publicacionRunId,
          stepId: [...(ctx.stack ?? []), s.id, ...(ctx.lap ?? [])].join("/"), tarjeta: s.title, titulo: tema,
        }, montaje.archivo, out.motivoRevision);
      } catch (err) {
        this.out.appendLine(`  [publicaciones] No se pudo guardar la vista previa: ${(err as Error).message}`);
      }
    }
    if (!r.ok && r.etapa === "preproduccion") throw new Error(`La producción se detuvo en ${r.etapa}: ${r.avisos.at(-1) ?? "sin detalle"}`);
    return out;
  }

  /** Una llamada a la IA con su medición. Una conexión sin `runDetailed` (un doble de prueba) igual responde: sus tokens quedan «no informados». */
  /**
   * Peldaños del Director: el modelo de la tarjeta o del bot y, encima, los niveles mayores del catálogo de esa conexión (luna → terra → sol → astra).
   * «escalar: no» en la tarjeta lo deja en un solo peldaño. Un modelo fuera del catálogo GPT-6 no tiene escalera (no se adivina el tier).
   */
  private escaleraDirector(bot: Bot, s: DirectorStep, skillsIds: string[] | undefined, ctx: Ctx, animacion = false): NivelDirector[] {
    const id = s.engine || bot.engine, c = this.conns.get?.(id) as { model?: string; models?: Array<{ id: string; origin?: string; probado?: string; fallo?: string }> } | undefined;
    const base = (id === bot.engine ? bot.engineModel : undefined) || c?.model;
    const nivel = (model?: string): LlamarIA => async (system, prompt) => { const r = await this.llmCall(bot, s.engine, prompt, { system, skillsIds, animacion, timeoutMs: 180_000, ...(model ? { model } : {}) }); this.anotarLlm(ctx, this.singleTrace(r, prompt, system)); return r.text; };
    const out: NivelDirector[] = [{ nombre: base || "modelo del bot", ia: nivel(undefined) }];
    if (["no", "false", "0"].includes(String((s as { escalar?: unknown }).escalar ?? "").trim().toLowerCase())) return out;
    for (const x of escaleraAutomaticaGoal(id, base, c?.models ?? [])) out.push({ nombre: x.model!, ia: nivel(x.model) });
    return out;
  }
  private async llmCall(bot: Bot, engine: string | undefined, prompt: string, o: { encargoParaSkills?: string; imagenAdjunta?: string | readonly string[]; cwd?: string; system?: string; model?: string; timeoutMs?: number; cwdPedido?: boolean; skillsIds?: string[]; /** Animador: suma las skills animacion-* de la técnica del pedido, con presupuesto propio. */ animacion?: boolean; vivo?: { clave: string; reciclarCada?: number }; /** Herramientas propias del CLI para esta llamada (p. ej. Read para que el crítico vea una imagen). */ perfil?: PerfilEditable } = {}): Promise<LlmResult> {
    const todas = this.deps.skillsBuiltin ? await loadSkills(this.deps.skillsBuiltin, path.join(this.storageDir, "skills")) : [];
    const skills = this.deps.skillsBuiltin ? skillsParaPaso(todas, (o.encargoParaSkills ?? prompt).slice(0, 1500), o.system ?? "", 12_000, o.skillsIds) : [];
    const elegidas = o.animacion ? [...skills, ...skillsDeAnimacion(todas, prompt, { yaVan: skills.map(x => x.id) })] : skills;
    const contexto = textoSkills(elegidas);
    const system = [o.system, contexto].filter(Boolean).join("\n\n");
    const id = engine || bot.engine, opts = { lecturaEditorial: o.encargoParaSkills !== undefined, imagenAdjunta: o.imagenAdjunta, cwd: o.cwd, cwdPedido: o.cwdPedido, system: system || undefined, uso: "tarjeta" as const, ...(o.vivo ? { vivo: { ...o.vivo, independiente: true } } : {}), ...(o.perfil ? { perfil: o.perfil } : {}), model: o.model || (id === bot.engine ? bot.engineModel || undefined : undefined), timeoutMs: o.timeoutMs, onLog: (l: string) => this.out.append(l) };
    const c = this.conns as unknown as { runDetailed?: (id: string, p: string, o: typeof opts) => Promise<LlmResult> };
    const t0 = Date.now(), r: LlmResult = c.runDetailed ? await c.runDetailed(id, prompt, opts) : { text: await this.conns.run(id, prompt, opts), connection: id, ms: Date.now() - t0 };
    (this.llamadasIA.get(bot.id) ?? this.llamadasIA.set(bot.id, []).get(bot.id)!).push(filaDeLlamada(r, id, opts.model));      // libro de llamadas de la ejecución (llamadas/<id>.json)
    return { ...r, ...(elegidas.length ? { skills: elegidas.map(s => s.id) } : {}) };
  }
  /** Llamadas a la IA de la ejecución en curso, por bot (se vacía al empezar y se escribe al terminar). */
  private llamadasIA = new Map<string, LlamadaIA[]>();
  private async escribirLlamadas(botId: string, runId: string): Promise<void> {
    const lista = this.llamadasIA.get(botId) ?? []; this.llamadasIA.delete(botId);
    if (!lista.length) return;
    try { const dir = path.join(this.storageDir, "llamadas"); await fs.promises.mkdir(dir, { recursive: true }); await fs.promises.writeFile(path.join(dir, `${runId}.json`), JSON.stringify({ ejecucion: runId, ...resumirLlamadas(lista), detalle: lista }, null, 1)); }
    catch (e) { this.out.appendLine(`[llamadas] no pude escribir el libro de llamadas: ${(e as Error).message}`); }
  }
  /**
   * ÚNICO punto por donde una llamada a la IA queda medida en la tarjeta en curso: `lastLlm` (la última, para el inspector y las corridas viejas) y el
   * acumulado de todas (`llmAcc`). `parcial` = avance de un bucle de herramientas (ya cuenta en su traza final): solo refresca la última.
   */
  anotarLlm(ctx: Ctx | undefined, t: LlmTrace, parcial = false): void {
    if (!ctx) return;
    ctx.lastLlm = t;
    if (!parcial) ctx.llmAcc = acumularLlm(ctx.llmAcc, t);
  }
  /** La traza de UNA llamada a la IA (tarjetas «IA sin memoria» y «Preguntar al conocimiento»). */
  private singleTrace(r: LlmResult, prompt: string, system?: string): LlmTrace {
    return { connection: r.connection, ...(r.connectionName ? { connectionName: r.connectionName } : {}), ...(r.model ? { model: r.model } : {}), ...(r.modelos?.length ? { modelos: r.modelos } : {}), ...(r.skills?.length ? { skills: r.skills } : {}), ...(r.tools?.length ? { tools: r.tools } : {}), ...(system ? { system } : {}), prompt, response: r.text, ...(r.tokens ? { tokens: r.tokens } : {}), ...(typeof r.costUsd === "number" ? { costUsd: r.costUsd, ...(r.costoEstimado ? { costoEstimado: true } : {}) } : {}), ms: r.ms };
  }

  /** El estudio Remotion: ajustes pradera.remotion.estudio y pradera.remotion.timeoutSeconds (vacío = Remotion apagado). */
  private cfgRemotion(env: ModuleEnv): RemotionCfg {
    if (this.deps.remotionCfg) return this.deps.remotionCfg();
    const c = vscode.workspace.getConfiguration("pradera"), e = String(c.get("remotion.estudio", "") ?? "").trim(), seg = Number(c.get("remotion.timeoutSeconds", 360));
    return { estudio: e ? expandPath(e, env) : "", timeoutMs: (Number.isFinite(seg) && seg >= 30 ? Math.min(seg, 1800) : 360) * 1000 };
  }
  /** La configuración del video local: ajustes pradera.localImage.exe y pradera.localVideo.* (lo vacío se auto-detecta). */
  private cfgVideo(): LocalVideoCfg { return cfgVideoSettings(k => vscode.workspace.getConfiguration("pradera").get(k)); }
  private env(bot: Bot, ctx?: Ctx): ModuleEnv {
    const cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    return {
      storageDir: this.storageDir, workspaceDir: cwd,
      llm: async (engine, prompt) => { const r = await this.llmCall(bot, engine, prompt, { cwd, vivo: cicloVivo(bot, ctx) }); if (ctx) this.anotarLlm(ctx, this.singleTrace(r, prompt)); return r.text; },
      llmx: (engine, prompt, o) => this.llmCall(bot, engine, prompt, { cwd, vivo: cicloVivo(bot, ctx), ...o }),
      sink: (t, parcial) => this.anotarLlm(ctx, t, parcial),
      dbs: this.dbs, secrets: ctx?.secrets,
      toolExec: ctx ? (spec, args) => this.runTool(bot, ctx, spec, args) : undefined,
      log: s => this.out.appendLine(s),
    };
  }

  /** Lo que la tarjeta recibe (campos ya interpolados) para el historial. El texto de un «Código» nunca se interpola. */
  private traceInputs(step: Step, ctx: Ctx, secrets: string[]): Record<string, string> {
    if (step.kind === "trigger") return inputsOf(ctx.trigger, secrets);
    const raw = step as unknown as Record<string, unknown>;
    if (step.kind === "code" || step.kind === "program") { const { code, ...rest } = raw; return inputsOf({ ...(interpolateDeep(rest, ctx) as Record<string, unknown>), ...(code !== undefined ? { code } : {}) }, secrets); }
    return inputsOf(interpolateDeep(raw, ctx) as Record<string, unknown>, secrets);
  }

  private async exec(bot: Bot, step: Step, ctx: Ctx): Promise<unknown> {
    // «Código» y «Ejecutar programa»: se resuelven AQUÍ, antes de cualquier interpolación del paso entero ({{…}} nunca entra al texto del código)
    // su permiso es la aprobación por huella (execCode), no una pregunta en cada ejecución.
    this.guardarSitios(step, ctx);
    // Destino apagado en el bot: la tarjeta no prepara revisión, no exige cuenta ni datos y la rama sigue.
    { const red = redDeTarjeta(step); if (destinoApagado(this.destinosDe(bot), red)) { this.out.appendLine(`  [publicaciones] ${NOMBRES_REDES_VIDEO[red!]} apagado en ${bot.name}: «${step.title || step.id}» no se envía`); return { omitida: true, red: NOMBRES_REDES_VIDEO[red!], motivo: "Destino apagado en este bot." }; } }
    { const vac = entradasVaciasQueAlimentan(step, ctx.vars, ctx.vacios ?? {}); if (vac.length || ctx.vacios) { (ctx.vacios ??= {})[step.id] = vac; if ((step as { saveAs?: string }).saveAs) ctx.vacios[(step as { saveAs?: string }).saveAs!] = vac; } }   // 0.23.3: qué entradas VACÍAS alimentan a cada tarjeta (guardia de contenido vacío)
    if (!ctx.dry && !revisaDatos(step as { kind?: string; op?: string })) { const f = datosFaltantes(step, ctx.steps, refsOpcionales(step as unknown as Record<string, unknown>, cardOf(step)?.fields ?? []), ctx.enFlujo, ctx.bloqueadas); if (f.length) throw new Error(mensajeFaltantes(f, step.title || step.id)); }   // 2026-11-20: dato de otra tarjeta que no llegó = la tarjeta no corre
    if (step.kind === "code" || step.kind === "program") return this.execCode(bot, step, ctx);
    const implicitWrite = implicitWriteOf(step);
    if (step.kind !== "mcp" && (step.writes ?? implicitWrite) && ctx.dry) return SKIPPED; // MCP se clasifica con su catálogo vigente en execChecked.
    return this.execChecked(bot, step, ctx, implicitWrite);
  }
  // 0.25: ya no hay pregunta por tarjeta (pradera.confirmWrites se quitó): lo que debe revisarse lo frena la tarjeta «Esperar aprobación» del flujo.
  private async execChecked(bot: Bot, step: Step, ctx: Ctx, _implicitWrite: boolean): Promise<unknown> {
    switch (step.kind) {
      case "trigger": return null;                       // el trigger solo abre el flujo; su payload ya está en ctx.trigger
      case "mcp": {
        const s = step as McpStep;
        const escribe = await this.mcpToolWrites(s.server, s.tool);
        if ((escribe || s.writes || s.guardarImagen) && ctx.dry) return SKIPPED;
        const r = await this.mcp.call(s.server, s.tool, interpolateDeep(s.args, ctx) as Record<string, unknown>);
        const destino = s.guardarImagen ? interpolate(s.guardarImagen, ctx).trim() : "";
        let valor: string | { texto: string; imagen: string } = r.text;
        if (destino) {
          const adjunto = imagenDeRespuestaMcp(r.raw);
          if (!adjunto) throw new Error(`«${s.tool}» no devolvió una imagen PNG, JPEG o WebP válida.`);
          const ruta = expandPath(destino, this.env(bot));
          const parsed = path.parse(ruta);
          const imagen = path.join(parsed.dir, parsed.name + adjunto.extension);
          await escribirArchivo(imagen, adjunto.bytes);
          valor = { texto: r.text, imagen };
        }
        if (s.saveAs) ctx.steps[s.saveAs] = valor;
        return valor;
      }
      case "llm": {
        const s = step as LlmStep;
        const cwd = s.cwd ? interpolate(s.cwd, ctx) : vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        const prompt = interpolate(s.prompt, ctx), system = s.system ? interpolate(s.system, ctx).trim() || undefined : undefined, model = s.model ? interpolate(s.model, ctx).trim() || undefined : undefined;
        const r = await this.llmCall(bot, s.engine, prompt, { cwd, system, model, cwdPedido: !!s.cwd, vivo: cicloVivo(bot, ctx) });
        this.anotarLlm(ctx, this.singleTrace(r, prompt, system));
        if (s.saveAs) ctx.steps[s.saveAs] = r.text;
        return r.text;
      }
      case "logic": {
        const s = step as LogicStep;
        if (s.op === "wait") { await dormir(s.ms ?? 1000, ctx.rama?.corte); if (ctx.rama?.corte.aborted) throw Object.assign(new Error(String(ctx.rama.corte.reason ?? "Detenida")), { praderaCorte: true }); return null; }
        const keep = <T>(r: T): T => { if (s.saveAs) ctx.steps[s.saveAs] = r; return r; };
        // 2026-11-20: «Si / si no» compara de verdad («a != true» ya no es siempre verdadero)
        if (s.op === "if") { const to = evaluarCondicion(String(s.expr ?? ""), t => interpolate(t, ctx)) ? s.then : s.else; if (to === undefined || to === "") ctx.last = null; return new Jump(to === "" ? undefined : to); }
        if (s.op === "switch") {
          const value = typeof s.value === "string" ? interpolate(s.value, ctx) : s.value;
          const cases = interpolateDeep(s.cases ?? [], ctx) as SwitchCase[];
          const i = matchCase(value, cases), to = i >= 0 ? cases[i].to : s.default;
          const label = i >= 0 ? String(s.cases?.[i]?.label || `caso ${i + 1}`) : "si no";
          return new Jump(to === "" ? undefined : to, `salió por «${label}»`, keep({ salida: label, caso: i + 1, valor: value }));
        }
        if (s.op === "return") {
          const v = s.value === undefined || s.value === "" ? ctx.last : parseMaybe(interpolateDeep(s.value, ctx));
          ctx.returned = { value: v }; ctx.last = v;
          return new Jump(null, undefined, keep(v), v ?? "(sin valor)");
        }
        if (s.op === "approve") {
          const msg = interpolate(s.message ?? "", ctx).trim() || s.title;
          const dest = (yes: boolean) => { const to = yes ? s.then : s.else; return yes ? (to === "" ? undefined : to) : to === undefined || to === "" ? null : to; };   // rechazada sin destino = termina
          if (ctx.dry) return new Jump(dest(true), "en la prueba se considera aprobada", keep({ aprobado: true, motivo: "prueba" }));
          const pasos=ctx.tpl && flowsOf(ctx.tpl).find(f=>f.steps.some(x=>x.id===s.id))?.steps;
          if(pasos && revisionAntesDePublicar(pasos,s.id,ctx.tplId))return new Jump(dest(true),"La publicación se decide con su contenido final, según la configuración del bot.",keep({aprobado:false,motivo:"revision al publicar"}));
          const secs = Math.min(86_400, Math.max(0.01, Number(s.timeout) || 300));
          let timer: ReturnType<typeof setTimeout> | undefined;
          const pick = await this.waitingOn(bot.id, Promise.race([
            Promise.resolve(vscode.window.showInformationMessage(`${bot.name}${this.where(bot)} pide tu aprobación: ${msg}`, "Aprobar", "Rechazar")).then(p => p ?? "cerrada", () => "cerrada"),
            new Promise<string>(r => { timer = setTimeout(() => r("tiempo"), secs * 1000); }),
            ...(ctx.rama ? [cortada(ctx.rama.corte)] : []),          // 2026-11-21: en una rama, «Detener» o la falla de otra rama cierran la espera
          ]));
          clearTimeout(timer);
          if (pick === "cortada") throw Object.assign(new Error(String(ctx.rama?.corte.reason ?? "Detenida")), { praderaCorte: true });
          const yes = pick === "Aprobar";
          const motivo = yes ? "aprobada" : pick === "Rechazar" ? "rechazada" : pick === "tiempo" ? `nadie respondió en ${secs >= 120 ? Math.round(secs / 60) + " min" : secs + " s"}` : "se cerró el aviso sin responder";
          this.out.appendLine(`  [aprobación] ${s.title}: ${motivo}`);
          if (yes) ctx.humanOk = true;
          return new Jump(dest(yes), motivo, keep({ aprobado: yes, motivo }));
        }
        if (s.op === "laboratorio") return keep(await laboratorioEditorial(interpolateDeep(s.noticia, ctx), interpolateDeep(s.plan, ctx)));
        if (s.op === "sort") return keep(runSort(interpolateDeep(s, ctx) as LogicStep));
        if (s.op === "unique") return keep(runUnique(interpolateDeep(s, ctx) as LogicStep));
        if (s.op === "limit") return keep(runLimit(interpolateDeep(s, ctx) as LogicStep));
        if (s.op === "merge") return keep(runMerge(interpolateDeep(s, ctx) as LogicStep));
        if (s.op === "date") return keep(runDate(interpolateDeep(s, ctx) as LogicStep));
        if (s.op === "fields") return keep(runFields(interpolateDeep(s, ctx) as LogicStep, (tpl, row) => interpolate(tpl, { ...ctx, row })));
        if (s.op === "aggregate") { const r = runAggregate(interpolateDeep(s, ctx) as LogicStep); if (s.saveAs) ctx.steps[s.saveAs] = r; return r; }
        if (s.op === "set") { const v = parseMaybe(interpolateDeep(s.value, ctx)); if (s.saveAs) ctx.steps[s.saveAs] = v; return v; }
        if (s.op === "pick") { const r = runPick(interpolateDeep(s, ctx) as LogicStep); if (s.saveAs) ctx.steps[s.saveAs] = r; return r; }
        if (s.op === "split") { const r = runSplit(interpolateDeep(s, ctx) as LogicStep); if (s.saveAs) ctx.steps[s.saveAs] = r; return r; }
        if (s.op === "filter") { const r = runFilter(interpolateDeep(s, ctx) as LogicStep); if (s.saveAs) ctx.steps[s.saveAs] = r; return r; }
        if (s.op === "idea-dia") {
          const i = interpolateDeep(s, ctx) as LogicStep, semilla = ideasSemilla(bot.template?.id), r = elegirIdea({ lista: listaDeIdeas(parseMaybe(i.lista) ?? i.lista), usadas: ideasUsadas(parseMaybe(i.usados)), propuesta: String(i.propuesta ?? ""), semilla: String(i.fecha || new Date().toISOString().slice(0, 10)), semillaPorDefecto: semilla });
          this.out.appendLine(`  [idea del día] ${r.origen}: ${r.idea}${r.observaciones.length ? " · " + r.observaciones.join(" · ") : ""}`);
          return keep({ idea: r.idea, titulo: r.idea, origen: r.origen, observaciones: r.observaciones });
        }
        if (s.op === "plan-dia") {
          const i = interpolateDeep(s, ctx) as LogicStep;
          if (i.modo === "legible") {
            const plan = parseMaybe(i.plan) as PlanDia | undefined, dir = parseMaybe(i.guionDir) as Record<string, unknown> | undefined;
            if (!plan || typeof plan !== "object" || !(plan as { tipo?: string }).tipo) throw new Error("«Plan del día» en modo legible necesita el plan del día ({{steps.plan}}).");
            if (!dir || typeof dir !== "object" || !dir.guion) throw new Error("«Plan del día» en modo legible necesita el plan del Director ({{steps.dir}}).");
            return keep(planLegible(plan, dir as never, (parseMaybe(i.noticia) ?? {}) as never, { hoja: i.hoja ? String(i.hoja) : undefined, resumen: i.resumen ? String(i.resumen) : undefined, avisos: Array.isArray((dir as { avisos?: unknown }).avisos) ? ((dir as { avisos: unknown[] }).avisos).map(String) : [] }));
          }
          const r = planDelDia({ fecha: i.fecha, usados: parseMaybe(i.usados), enfoque: i.enfoque, voces: i.voces, conexionVoces: i.voicesConnection, presentador: i.presentador, duracion: i.duracion });
          this.out.appendLine(`  [plan del día] ${r.fecha} (${r.nombreDia}, semana ${r.semana}): ${r.tipoNombre} · casa ${r.casa} · paleta ${r.familiaNombre} · ritmo ${r.ritmo}`);
          return keep(r);
        }
        return null;
      }
      case "fs": case "excel": case "pdf": case "word": case "web": case "email": case "ai": case "table": case "http": {
        if (step.kind === "http") {
          const problema = problemaAuthHttp(step.auth, step.headers);
          if (problema) throw new Error(problema);
          const clave = referenciaClaveHttp(step.auth?.password);
          if (clave && !(clave[1] === "global" ? ctx.globalSecretNames : ctx.secretNames)?.includes(clave[2])) {
            throw new Error(`La variable «${clave[2]}» de la autenticación HTTP debe estar guardada como secreta.`);
          }
        }
        const s = interpolateDeep(step, ctx) as Step;   // rutas, prompts y filas ya resueltos
        const env = this.env(bot, ctx);
        if (step.kind === "ai" && esLecturaEditorial(step.id, this.tplOf(bot))) {
          const lectura = prepararLecturaEditorial(step, ref => {
            const clave = /^\{\{\s*(vars|global)\.([\w-]+)/.exec(ref);
            if (clave && (clave[1] === "vars" ? ctx.secretNames : ctx.globalSecretNames)?.includes(clave[2])) return "••••";
            return interpolate(ref, ctx);
          }, ctx.secrets ?? []);
          const card = this.conTripulacion(step);
          env.llmx = (engine, prompt, opts) => this.llmCall(bot, engine, prompt, {
            ...opts, encargoParaSkills: step.prompt, perfil: { mcp: [], herramientasPradera: [], permitidas: [], subagentes: false },
          });
          const resultado = await runAi(card, env, lectura);
          if (card.saveAs) ctx.steps[card.saveAs] = resultado;
          return resultado;
        }
        if (step.kind === "web" && (s as WebStep).op === "compose") {
          const w = s as WebStep, publish = String(w.publicar ?? "").trim().toLowerCase() === "si";
          if (publish && esDestinoSocialAPI(w.red, w.url)) throw new Error("Esta tarjeta usa publicación web. Elige la tarjeta API de la red y su cuenta para enviar desde el bot.");
          const carga={...w,archivo:w.archivo?expandPath(String(w.archivo),env):undefined,perfil:expandPath(String(w.perfil??""),env)};
          return this.publicarRevisado(bot,step,ctx,{red:String(w.red||"Red social"),destino:`${w.url} · perfil ${String(w.perfil||"habitual")}`,texto:String(w.texto||""),carga,medios:carga.archivo?[{campo:"archivo",archivo:carga.archivo,tipo:/\.(mp4|webm|mov|m4v)$/i.test(carga.archivo)?"video":"imagen"}]:[]},async c=>{
          const r = await (this.deps.compose??composeOnPage)({ url: w.url, profile: String(c.perfil), file: c.archivo?String(c.archivo):undefined, text: w.texto ? String(w.texto) : undefined,
            selText: w.selectorTexto, selFile: w.selectorArchivo, selPublish: w.selectorPublicar, red: String(w.red ?? "").trim().toLowerCase() || undefined, shotsDir: path.join(this.storageDir, "capturas", bot.id.replace(/[^\w-]/g, "_")), publish, visible: String(w.visible ?? "").trim().toLowerCase() !== "no", log: l => this.out.appendLine(`  [publicación] ${l}`),
            esperarPersonaMs: minutosEspera(w.esperarPersona) * 60_000, alPedirPersona: a => this.avisarPersona(bot, a, String(w.avisarA ?? "").trim()) });
          if (w.saveAs) ctx.steps[w.saveAs] = r;
          return r;
          },publish);
        }
        const r = step.kind === "fs" ? await runFs(s as FsStep, env)
          : step.kind === "excel" ? await runExcel(s as ExcelStep, env)
          : step.kind === "pdf" ? await runPdf(s as PdfStep, env)
          : step.kind === "word" ? await runWord(s as WordStep, env)
          : step.kind === "web" ? ((s as WebStep).op === "investigar" ? await this.investigarWeb(bot, s as WebStep, env) : await this.leerWeb(bot, s as WebStep))
          : step.kind === "email" ? await runEmail(s as EmailStep, env)
          : step.kind === "ai" ? await runAi(this.conTripulacion(s as AiStep), env)
          : step.kind === "table" ? await runTable(s as TableStep, env)
          : await runHttp(s as HttpStep);
        const saveAs = (s as { saveAs?: string }).saveAs;
        if (saveAs) ctx.steps[saveAs] = r;
        return r;
      }
      case "browser": {
        const title = step.title || step.id, raw = step as BrowserStep;
        const bad = validarBrowser(raw as unknown as Record<string, unknown>, title); if (bad) throw new Error(`«${title}»: ${bad}`);
        const s = interpolateDeep(step, ctx) as BrowserStep;
        if (typeof s.pasos === "string") { const j = parseMaybe(s.pasos); if (!Array.isArray(j)) throw new Error(`«${title}»: los pasos del navegador deben ser una lista.`); if (j.some(p => (p as { op?: unknown })?.op === "iniciar_sesion")) throw new Error(`«${title}»: «iniciar_sesion» no admite pasos que vengan de otra tarjeta: escríbelos en la tarjeta.`); s.pasos = j as BrowserStep["pasos"]; }
        if (!s.perfil) {
          const card = s as unknown as Record<string, unknown>;
          const url = destinoPersonal(card);
          const lectura = await this.pedirLectura(bot, url, title);
          const r = await leerPasosPersonales(lectura, card.pasos as Array<Record<string, unknown>>);
          if (s.saveAs) ctx.steps[s.saveAs] = r;
          return r;
        }
        const claves: Record<number, { secreta: boolean; sitio?: string; nombre: string }> = {}, sitiosLogin: string[] = [];
        for (const [i, p] of (Array.isArray(raw.pasos) ? raw.pasos : []).entries()) {
          if (p.op !== "iniciar_sesion") continue;
          const m = /^\{\{\s*(vars|global)\.([\w-]+)\s*\}\}$/.exec(String(p.clave ?? "").trim()); if (!m) throw new Error(`«${title}»: la clave de iniciar_sesion debe ser una variable secreta.`);
          const secreta = m[1] === "vars" ? (ctx.secretNames ?? []).includes(m[2]) : (ctx.globalSecretNames ?? []).includes(m[2]);
          const sitio = ctx.sitios?.[`${m[1]}.${m[2]}`] ?? (p.sitio ? normalizarSitio(interpolate(String(p.sitio), ctx)) : undefined);
          claves[i] = { secreta, sitio, nombre: m[2] }; if (secreta && sitio) sitiosLogin.push(sitio);
        }
        if (sitiosLogin.length) await this.confirmarIngresos(bot, ctx, title, sitiosLogin);
        const r = await runBrowser(s as unknown as Record<string, unknown>, { perfilesBase: this.storageDir, shotsDir: path.join(this.storageDir, "capturas", bot.id.replace(/[^\w-]/g, "_")), browser: this.deps.navegador?.browser, forzarOculto: this.deps.navegador?.forzarOculto, log: l => this.out.appendLine(`  [navegador] ${l}`), secrets: ctx.secrets, claves, alPedirPersona: p => this.personas.set(bot.id, p) });
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "db": {
        if (!this.dbs) throw new Error("Bases de datos no disponibles");
        const s = interpolateDeep(step, ctx) as DbStep;
        const r = await this.dbs.step(s);
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "kb": {
        if (!this.dbs) throw new Error("Bases de datos no disponibles");
        const s = interpolateDeep(step, ctx) as KbStep;
        const r = await runKb(s, { ...this.env(bot, ctx), dbs: this.dbs, embed: (texts, connection, model) => this.conns.embed(connection, texts, model) });
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "conn": {
        if (!this.accounts) throw new Error("Cuentas no disponibles");
        const s = interpolateDeep(step, ctx) as ConnStep, env = this.env(bot);
        if (/\.(responder|ocultar)_/.test(s.op)) this.exigirMarcaActiva(bot);   // responder u ocultar comentarios también es hablar con la marca: archivada no actúa
        const servicioGrupo = opService(s.op);
        if (bot.grupoCuentas && esRedMarca(servicioGrupo)) {
          const propia = cuentaDeMarca(this.store.gruposCuentas, bot.grupoCuentas, servicioGrupo), pedida = String(s.account ?? "").trim();
          // Aislamiento entre marcas: una publicación que nombra la cuenta de otra marca se rechaza aquí, antes del subidor.
          const grupo = this.store.gruposCuentas.find(g => g.id === bot.grupoCuentas);
          if (grupo && pedida && esPublicacion(s)) verificarCuentaDeMarca(grupo, s.op.split(".")[0], await this.idDeCuenta(pedida, servicioGrupo), s.title || s.id);
          s.account = propia;
        }
        if (bot.grupoCuentas && servicioGrupo === "s3") {
          // El almacenamiento S3/R2 también es ranura de la marca: una tarjeta s3.* no puede nombrar el de otra marca.
          const grupo = this.store.gruposCuentas.find(g => g.id === bot.grupoCuentas), pedida = String(s.account ?? "").trim();
          if (grupo?.cuentas.s3 && pedida && await this.idDeCuenta(pedida, "s3") !== grupo.cuentas.s3)
            throw new Error("«" + (s.title || s.id) + "» nombra un almacenamiento S3 que no es de la marca «" + grupo.nombre + "». Quita esa cuenta de la tarjeta o cambia la marca del bot.");
          if (grupo?.cuentas.s3) s.account = grupo.cuentas.s3;
        }
        const videoMeta = s.op === "instagram.publicar_directo" || s.op === "threads.publicar";
        if (videoMeta && bot.grupoCuentas) {
          const almacen = this.store.gruposCuentas.find(g => g.id === bot.grupoCuentas)?.cuentas.s3;
          if (almacen) s.s3 = almacen;
        }
        const ejecutar=(c:Record<string,unknown>,_red?:RedVideo,anterior?:unknown)=>runConn(cargaParaContinuar(c,anterior) as unknown as ConnStep,{accounts:this.accounts!,expand:p=>expandPath(p,env),log:l=>this.out.appendLine(l),cancelled:()=>this.cancelled.has(bot.id)});
        const carga={...s} as Record<string,unknown>, medios:MedioPublicacion[]=[];
        let cuentaRegistro: Pick<BorradorPublicacion,"cuentaId"|"cuentaNombre"> = {};
        if(esPublicacion(s)){
          for(const campo of ["imagen","video","archivo"]){const v=carga[campo];if(typeof v==="string"&&v.trim()){carga[campo]=expandPath(v,env);medios.push({campo,archivo:String(carga[campo]),tipo:campo==="video"||/\.(mp4|webm|mov|m4v)$/i.test(v)?"video":"imagen"});}}
          if(carga.archivos){const raw=carga.archivos,arch=(Array.isArray(raw)?raw.map(String):String(raw).split(/[\n,]+/)).map(x=>x.trim()).filter(Boolean);carga.archivos=arch.map(x=>expandPath(x,env));for(const [i,archivo] of (carga.archivos as string[]).entries())medios.push({campo:`archivos.${i}`,archivo,tipo:"imagen"});}
          const ref=String(s.account??""), disponibles=await this.accounts.list();
          const candidatas=disponibles.filter(a=>a.service===opService(s.op));
          const cuenta=this.accounts.get?.(ref)??candidatas.find(a=>a.name===ref)??(!ref&&candidatas.length===1?candidatas[0]:undefined);carga.cuentaRevision=cuenta?{id:cuenta.id,nombre:cuenta.name,pagina:cuenta.fields.pageId,userId:cuenta.fields.userId,username:cuenta.fields.username}:undefined;
          if(cuenta)cuentaRegistro={cuentaId:cuenta.id,cuentaNombre:cuenta.name};
          const servicio=opService(s.op);
          if ((ctx.rama || ctx.montajeJuzgado) && !ctx.dry && ["instagram","threads","tiktok","youtube","meta"].includes(servicio ?? "")) {
            const elegida = disponibles.find(a => a.id === cuenta?.id && a.service === servicio);
            const falta = step.account && !ref ? "Elige la cuenta de esta red en las variables del bot." : !elegida?.ready ? "Falta autorizar la cuenta seleccionada." :
              videoMeta && !s.videoUrl && !s.s3 && !s.publicacion ? "Para enviar el MP4 a Meta, selecciona almacenamiento S3/R2 en la marca o indica la URL HTTPS del video en la tarjeta." :
              s.op === "tiktok.publicar" && !s.privacidad ? "Falta elegir la privacidad de TikTok." : "";
            if (falta) {
              const red = s.op.startsWith("instagram") ? "Instagram" : s.op.startsWith("threads") ? "Threads" : s.op.startsWith("tiktok") ? "TikTok" : s.op.startsWith("youtube") ? "YouTube" : "Facebook";
              await this.publicaciones.mostrarBloqueo({botId:bot.id,bot:bot.name,runId:ctx.publicacionRunId ?? "manual",stepId:[...(ctx.stack ?? []),s.id,...(ctx.lap ?? [])].join("/"),tarjeta:s.title,titulo:String(s.titulo ?? ""),red,destino:elegida?.name || ref || red}, falta);
              throw new Error(falta);
            }
          }
          if(["instagram","threads","tiktok"].includes(servicio??"")&&!cuenta?.fields[servicio==="tiktok"?"username":"userId"])throw new Error("Pulsa Probar en la cuenta de esta red antes de revisar la publicación: falta identificar al destinatario.");
          const videoDirecto=["instagram.publicar_directo","threads.publicar"].includes(s.op)&&typeof carga.video==="string"&&!!carga.video;
          if(!videoDirecto&&!ctx.dry&&modoPublicacion((this.store.bot(bot.id)??bot).publicacion)!=="directo"&&[carga.urls,carga.videoUrl,carga.url].some(x=>Array.isArray(x)?x.length:typeof x==="string"&&x.trim()))throw new Error("Para revisar un medio remoto dentro de Pradera, descárgalo primero y usa su archivo local: imagen, video o archivos para un carrusel. Así ves y apruebas la misma copia que se enviará.");
        }
        const youtube = s.op.startsWith("youtube.") && esPublicacion(s);
        let destino = `Cuenta ${s.account||"predeterminada"} · página ${String(s.pagina||"")}`;
        const identidad=carga.cuentaRevision as {nombre?:string;username?:string;userId?:string}|undefined;
        if(["instagram","threads","tiktok"].includes(opService(s.op)??"")&&identidad)destino=`${identidad.nombre} · @${identidad.username||identidad.userId||"sin identificar"}`;
        if (youtube && !ctx.dry) {
          const cuenta=(await this.accounts.list()).find(x=>x.service==="youtube"&&x.ready&&x.id===s.account);
          if(!cuenta)throw new Error("Elige una cuenta de YouTube autorizada en esta tarjeta.");
          carga.cuentaRevision={id:cuenta.id,canal:cuenta.fields.channelId};
          cuentaRegistro={cuentaId:cuenta.id,cuentaNombre:cuenta.fields.channelName||cuenta.name};
          destino=`${cuenta.fields.channelName||cuenta.name} · ${["youtube.publicar","youtube.publicar_existente"].includes(s.op)?`Video · ${String(s.privacidad||"private")}`:`Comentario ${String(s.comentario||"")}`}`;
        }
        const r = esPublicacion(s)?await this.publicarRevisado(bot,youtube?{...step,revisionObligatoria:true}:step,ctx,{red:youtube?"YouTube":s.op.startsWith("instagram")?"Instagram":s.op.startsWith("threads")?"Threads":s.op.startsWith("tiktok")?"TikTok":"Facebook",destino,texto:String(s.texto||""),titulo:String(s.titulo||""),enlace:String(s.enlace||""),carga,medios,...cuentaRegistro,...this.marcaDe(bot)},ejecutar):await ejecutar(carga);
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "image": {
        const s = interpolateDeep(step, ctx) as ImageStep;
        const file = expandPath(s.path, this.env(bot));
        const bytes = await this.conns.image(s.connection || undefined, s.prompt, s.size, uso => this.anotarLlm(ctx, uso));
        await fs.promises.mkdir(path.dirname(file), { recursive: true });
        await fs.promises.writeFile(file, bytes);
        if (s.saveAs) ctx.steps[s.saveAs] = file;
        return file;
      }
      case "video": {
        const s = interpolateDeep(step, ctx) as VideoStep;
        { const v = veredictoVideo([...textosDe(parseMaybe(s.params)), ...textosDe(parseMaybe(s.guion))], ctx.vacios?.[step.id] ?? []); if (v.falla) throw new Error(v.motivo); }   // 0.23.3: nunca dibujar un rechazo o un vacío de la IA
        const env = this.env(bot);
        const file = expandPath(s.path, env);
        const own = s.scene === "archivo" ? (s.file ?? "").trim() : (s.scene ?? "").trim();
        if (s.scene === "archivo" && !own) throw new Error("Falta la ruta de la escena (.html)");
        const scene = own.includes("<") || /^[\w-]+$/.test(own) ? own : expandPath(own, env);   // HTML en línea o plantilla de fábrica tal cual; lo demás es una ruta
        const num = (v: unknown) => (v === undefined || v === null || v === "" ? undefined : Number(v));
        let lastPct = -1;
        // ---- audio: voz (con su línea de tiempo), música y efectos
        let params = parseMaybe(s.params), seconds = num(s.seconds);
        const audio: VideoAudio = {};
        const isGuion = scene === "guion";
        let clips = await voiceClips(parseMaybe(s.voice), p => expandPath(p, env));
        let guionSrt: { g: Guion; voz: number[] } | undefined, sfxUsados: SfxUsado[] | undefined, clipsTmp = "", clipsAnimados: Record<string, { fps: number; frames: string[] }> | undefined;
        if (isGuion) {
          // Escena «guion»: el estilo, el aspecto y los tiempos salen del propio guion (no de los colores del tema ni de la voz por líneas).
          const rawG = jsonLeaves(parseMaybe(s.guion)), imgsG = parseMaybe(s.imagenes);
          const g = guionParaRender({ guion: rawG, imagenes: imgsG, params: jsonLeaves(params), estilo: s.estilo, formato: s.formato, aspecto: s.aspecto, musica: s.musica ? String(s.musica) : undefined });
          // «imagen-fondo» se anima en capas (sujeto recortado + fondo desenfocado): se deja el recorte listo ANTES de renderizar; sin rembg/BiRefNet la escena sigue por capas y avisa
          { const sj = await prepararSujetos(g, { onLog: l => this.out.appendLine(`  [video] ${l}`) }); for (const a of sj.avisos) this.out.appendLine(`  [video] aviso: ${a}`); }
          // Clips animados (video local), DENTRO del armado: es lo más simple (no cambia la forma de los flujos: solo se pasa «animar» = las imágenes del Director). Cada imagen
          // pedida con animarImagen se anima ahora (de a una, máx. 2, GPU compartida); la escena usa el clip de fondo y, si falla, sigue con la imagen fija + aviso.
          const filasAnimar = parseMaybe(s.animar);
          if (Array.isArray(filasAnimar) && filasAnimar.some(f => f && typeof f === "object" && (f as { animarImagen?: unknown }).animarImagen)) {
            const ca = await animarEscenas(this.deps.localVideoCfg?.() ?? this.cfgVideo(), g.escenas as never, filasAnimar, { salida: file, resolver: p => expandPath(p, env), validar: validarMovimiento, onLog: l => this.out.appendLine(`  [video local] ${l}`) });
            for (const a of ca.avisos) this.out.appendLine(`  [video] aviso: ${a}`);
            for (const a of ca.archivos) this.out.appendLine(`  [video] escena ${a.escena}: clip animado ${path.basename(a.archivo)} (${Math.round(a.ms / 1000)} s)`);
            if (Object.keys(ca.clips).length) { clipsTmp = ca.tmp; clipsAnimados = ca.clips; }
            else if (ca.tmp) await fs.promises.rm(ca.tmp, { recursive: true, force: true }).catch(() => undefined);
            if (ca.avisos.length) ctx.steps[(s.saveAs || step.id) + "Clips"] = { avisos: ca.avisos, clips: ca.archivos };
          }
          // Música de un archivo (p. ej. la que compuso ElevenLabs) y un efecto de sonido de archivo en cada cambio de escena: van dentro del guion.
          const mf = String(s.music ?? "") === "archivo" ? String(s.musicFile ?? "").trim() : "";
          // «musicGain» vacío o «auto» = la ganancia MEDIDA (más abajo, con la voz ya sintetizada); un número es una ganancia fija a propósito
          const gananciaAuto = ["", "auto"].includes(String(s.musicGain ?? "").trim().toLowerCase());
          if (mf) g.audio = { ...(g.audio ?? {}), musica: { archivo: expandPath(mf, env), ...(!gananciaAuto && num(s.musicGain) !== undefined ? { ganancia: num(s.musicGain) } : {}) } };
          const lines = lineasDeVoz(g);
          if (!clips.length && lines.length && ["si", "sí", "true", "1"].includes(String(s.narrar ?? "").trim().toLowerCase())) {
            // Narra solo: voz del equipo, un audio por escena que trae `voz`.
            const dir = path.join(path.dirname(file), path.basename(file, path.extname(file)) + "-voz");
            const nc = String(s.narrarCon ?? "").trim(), nv = String(s.narrarVoz ?? "").trim() || undefined;
            if (!g.historia) {
              const r = await synthesizeVoice({ lines, out: dir, log: l => this.out.appendLine(`  [voz] ${l}`), ...(nc ? { provider: "cloud" as const, providerName: this.conns.get(nc)?.name ?? nc, speak: async (t: string) => this.conns.speech(nc, t, { voice: nv, anotar: uso => this.anotarLlm(ctx, uso) }) } : {}) });
              clips = r.archivos.map((f, i) => ({ file: f, seconds: r.duraciones[i], text: lines[i] }));
              this.out.appendLine(`  [voz] ${r.archivos.length} audio(s), ${r.total} s · ${r.proveedor}${r.voz ? " · " + r.voz : ""}`);
            } else {
              // Historia: cada personaje con SU voz (conexión + voz + velocidad); se sintetiza por grupos de la misma voz y se junta en el orden del guion.
              const vz = vocesDeGuion(g), grupos = new Map<string, { cfg: { conexion?: string; voz?: string; velocidad?: number }; idx: number[] }>();
              vz.forEach((v, i) => { const cfg = { conexion: v.voz?.conexion || nc || undefined, voz: v.voz?.voz || nv, velocidad: v.voz?.velocidad }, key = JSON.stringify(cfg); (grupos.get(key) ?? grupos.set(key, { cfg, idx: [] }).get(key)!).idx.push(i); });
              const out: Array<{ file: string; seconds: number; text: string }> = new Array(vz.length);
              let n = 0, total = 0;
              for (const gr of grupos.values()) {
                const cn = gr.cfg.conexion;
                const r = await synthesizeVoice({ lines: gr.idx.map(i => vz[i].texto), out: path.join(dir, `v${++n}`), voice: gr.cfg.voz, rate: gr.cfg.velocidad, log: l => this.out.appendLine(`  [voz] ${l}`), ...(cn ? { provider: "cloud" as const, providerName: this.conns.get(cn)?.name ?? cn, speak: async (t: string) => this.conns.speech(cn, t, { voice: gr.cfg.voz, anotar: uso => this.anotarLlm(ctx, uso) }) } : {}) });
                gr.idx.forEach((i, k) => { out[i] = { file: r.archivos[k], seconds: r.duraciones[k], text: vz[i].texto }; }); total += r.total;
              }
              clips = out;
              this.out.appendLine(`  [voz] ${out.length} audio(s), ${Math.round(total * 100) / 100} s · ${grupos.size} voz(ces) distinta(s)`);
            }
          }
          if (clips.length && clips.length !== lines.length) throw new Error(`El guion tiene ${lines.length} escena(s) con «voz» pero llegaron ${clips.length} audio(s): deben coincidir, en orden.`);
          // la MISMA mezcla medida de la producción (produccion/audio.ts): la música queda 10 dB bajo la voz medida (la regla `duck` pide 8)
          if (mf && gananciaAuto && clips.length && g.audio?.musica && typeof g.audio.musica === "object") {
            const gm = await gananciaMusicaMedida(this.medidorAudio(), clips.map(c => c.file), expandPath(mf, env));
            if (gm !== undefined) { g.audio = { ...g.audio, musica: { ...g.audio.musica, ganancia: gm } }; this.out.appendLine(`  [video] música a ${gm} de ganancia (medida: ${DUCK_OBJETIVO_DB} dB bajo la voz)`); }
          }
          const sf = String(s.sfxFile ?? "").trim();
          if (sf) { const comp = compilarGuion(g, clips.length ? { vozSeg: clips.map(c => c.seconds) } : {}); g.audio = { ...(g.audio ?? {}), efectos: comp.escenas.slice(1).map(e => ({ archivo: expandPath(sf, env), at: Math.max(0, Math.round((e.ini - 0.1) * 100) / 100), ganancia: 0.8 })).slice(0, 12) }; }
          if (clips.length) audio.voice = clips.map(c => ({ file: c.file, at: 0 }));
          // Plan de sonido del Director (audio.sonido): cada efecto se genera con ElevenLabs SFX v3 (caché por contenido y tope por video) y se mezcla en su escena.
          // Nunca frena el video: sin conexión, con «Efectos de sonido» en «no» o si un efecto falla, avisa y sigue sin ellos.
          const sfxOn = ["si", "sí", "true", "1", "on"].includes(String(s.sfx ?? "").trim().toLowerCase());
          if (g.audio?.sonido?.length || (sfxOn && isGuion)) {
            // 2026-11-21 (el equipo): opt-in. Generar efectos gasta créditos de ElevenLabs: solo con «Efectos de sonido: sí». Vacío = «no», como lo muestra el panel.
            const apagado = !sfxOn, cn = this.conns.all.find(c => c.kind === "elevenlabs"), tope = num(s.maxSfx);
            const comp0 = compilarGuion(g, clips.length ? { vozSeg: clips.map(c => c.seconds) } : {});
            // un golpe suave en cada corte (la regla `sync` mide qué parte de los cortes cae sobre un golpe) + el plan del Director, y el golpe de cada efecto en su momento y a su nivel medido
            const sonidoPlan = [...(g.audio?.sonido ?? []), ...(apagado ? [] : transicionesDeSonido(comp0.escenas))];
            const r0 = apagado ? { efectos: [], usados: [], avisos: [`Efectos de sonido sin activar: no generé los ${g.audio?.sonido?.length ?? 0} efecto(s) que planificó el Director (gastan créditos de ElevenLabs). Para generarlos pon «Efectos de sonido: sí» en la tarjeta.`] }
              : await generarSfxDelPlan({ sonido: sonidoPlan, escenas: comp0.escenas, ...(tope !== undefined && Number.isFinite(tope) ? { max: tope } : {}), conexion: cn?.id, base: cn?.baseUrl, dir: path.join(this.storageDir, "sfx-cache"), io: ioDisco,
                  generar: p => this.conns.elevenSfx(cn?.id, p.text, p.seconds, { model: p.model, loop: p.loop }) });
            const r = apagado ? r0 : { ...r0, efectos: await efectosMedidos(this.medidorAudio(), r0.efectos, r0.usados.map(u => u.nivel_voz_db), clips.map(c => c.file)) };
            for (const a of r.avisos) this.out.appendLine(`  [video] aviso: ${a}`);
            if (r.efectos.length) { g.audio = { ...(g.audio ?? {}), efectos: [...(g.audio?.efectos ?? []), ...r.efectos].slice(0, EFECTOS_MAX) }; this.out.appendLine(`  [video] ${r.usados.length} efecto(s) del plan de sonido (${r.usados.filter(u => u.reutilizado).length} de la caché, sin pagar de nuevo)`); }
            sfxUsados = r.usados;
          }
          params = { guion: g, vozSeg: clips.map(c => c.seconds), ...(clipsAnimados ? { clips: clipsAnimados } : {}) };
          guionSrt = { g, voz: clips.map(c => c.seconds) };
          if (String(s.sfx ?? "").trim().toLowerCase() === "no") g.audio = { ...(g.audio ?? {}), sfx: "off" };
          seconds = undefined; clips = [];
        }
        if (clips.length) {
          // Cada línea entra cuando empieza su voz y dura lo que dura su voz más un respiro; la duración total sale de ahí.
          const tl = voiceTimeline(clips.map(c => c.seconds));
          audio.voice = clips.map((c, i) => ({ file: c.file, at: tl.marks[i].at }));
          const base = params && typeof params === "object" && !Array.isArray(params) ? params as Record<string, unknown> : {};
          const spoken = clips.every(c => c.text) ? clips.map(c => c.text as string) : undefined;      // el guion que de verdad se narró manda sobre el de los parámetros
          params = { ...base, ...(spoken ? { lineas: spoken } : {}), tiempos: tl.marks };
          if (seconds === undefined || seconds < tl.seconds) seconds = tl.seconds;
          this.out.appendLine(`  [video] narración de ${clips.length} línea(s): el video durará ${seconds} s`);
        }
        if (isGuion) { /* la música y los efectos los decide el guion (audio.musica, audio.sfx) */ }
        else if (s.music === "generada") audio.music = { synth: { mood: (s.mood || "tranquilo") as "tranquilo", ...(s.musicSeed !== undefined && s.musicSeed !== "" ? { seed: s.musicSeed } : {}) }, gain: num(s.musicGain) };
        else if (s.music === "archivo") {
          if (!(s.musicFile ?? "").trim()) throw new Error("Falta el archivo de música");
          audio.music = { file: expandPath(String(s.musicFile).trim(), env), gain: num(s.musicGain) };
        }
        if (!isGuion && (s.sfx === true || ["si", "sí", "true", "1"].includes(String(s.sfx ?? "").trim().toLowerCase()))) audio.scene = true;
        const withAudio = isGuion || !!(audio.voice || audio.music || audio.scene);
        const out = await renderVideo({
          scene, out: file, params: isGuion ? params : withThemePalette(withThemeColors(params, this.deps.videoColors?.()), scene, this.deps.videoPaleta?.()), seconds, fps: num(s.fps), width: num(s.width), height: num(s.height), ...(withAudio ? { audio } : {}),
          onProgress: (i, n) => { const pct = Math.floor((i / n) * 10) * 10; if (pct !== lastPct) { lastPct = pct; this.out.appendLine(`  [video] cuadro ${i} de ${n}`); } },
        }).finally(() => (clipsTmp ? fs.promises.rm(clipsTmp, { recursive: true, force: true }).catch(() => undefined) : undefined));      // los cuadros de los clips son temporales; el MP4 de cada clip queda junto al video
        if (sfxUsados) ctx.steps[(s.saveAs || step.id) + "Sfx"] = sfxUsados;       // {prompt, archivo, reutilizado, licencia: "ElevenLabs-pago", …} de cada efecto que entró en la mezcla
        if (guionSrt) { const srt = escribirSrt(guionSrt.g, guionSrt.voz, String(out)); if (srt) this.out.appendLine(`  [video] subtítulos: ${srt}`); }
        if (guionSrt && ["si", "sí", "true", "1"].includes(String(s.hoja ?? "").trim().toLowerCase())) {
          // Autocrítica: hoja de contacto (un JPG junto al MP4) y métricas medidas sobre los cuadros reales; quedan en {{steps.<saveAs>Hoja}}.
          try {
            const bytes = (await fs.promises.stat(String(out))).size, archivo = String(out).replace(/\.mp4$/i, "") + "-hoja.jpg";
            // el audio solo se mide en el render final (hay pista); si no se puede medir, la hoja sigue sin reglas de audio
            const medida = await medirAudio(String(out)).catch((err: Error) => { this.out.appendLine(`  [video] no pude medir el audio del video: ${err.message}`); return undefined; });
            // duck: nivel de la voz y de la música por separado (los archivos que entraron a la mezcla)
            const mus = guionSrt.g.audio?.musica, medirLufs = (f: string) => medirAudio(f);
            const voz = medida ? await nivelDePistas((audio.voice ?? []).map(v => ({ file: v.file, gain: v.gain })), medirLufs) : undefined;
            const musica = medida && mus && typeof mus === "object" && mus.archivo ? await nivelDePistas([{ file: expandPath(mus.archivo, env), gain: mus.ganancia }], medirLufs) : undefined;
            const hj = await hojaDeContacto(guionSrt.g, { archivo, bytes, ...(guionSrt.voz.length ? { vozSeg: guionSrt.voz } : {}), ...(medida ? { audio: { medida, ...(voz ? { voz } : {}), ...(musica ? { musica } : {}) } } : {}) });
            for (const l of hj.metricas.resumen.split("\n")) this.out.appendLine(`  [video] ${l}`);
            this.out.appendLine(`  [video] hoja de contacto: ${hj.hoja ?? "(no se pudo escribir)"}`);
            ctx.steps[(s.saveAs || step.id) + "Hoja"] = { hoja: hj.hoja, ...hj.metricas, /* enteros: «44.178» se leería como 44 178 al comparar (el punto es separador de miles) */ segundos: Math.round(hj.metricas.duracion), quietoPct: Math.round(hj.metricas.quieto.pct) };
            // 2026-11-20: lo que falla en el video FINAL también lo aprende el Director (la medición del borrador no ve todo: voz real, imágenes reales)
            const fallasFinal = fallasDe(hj.metricas).map(x => ({ id: x.id, detalle: x.detalle }));
            const avisosFinal = hj.metricas.reglas.filter(x => !x.ok && x.aviso).map(x => ({ id: x.id, detalle: x.detalle }));      // reglas sin calibrar (audio): se sugieren, no cuentan como error
            if (fallasFinal.length || avisosFinal.length) { const ahora = new Date().toISOString(); let l = await leerLecciones(this.storageDir, "video"); if (fallasFinal.length) l = anotarFallas(l, fallasFinal, "render", ahora); if (avisosFinal.length) l = anotarAvisos(l, avisosFinal, "render", ahora); await guardarLecciones(this.storageDir, "video", l).catch(() => {}); }
          } catch (err) { this.out.appendLine(`  [video] no pude hacer la hoja de contacto: ${(err as Error).message}`); }
        }
        // 0.37.17: los videos dinámicos NO guardan ni reutilizan escenas/plantillas de la biblioteca de video (cada video se dirige de nuevo); la biblioteca queda para continuidad de series.
        if (s.saveAs) ctx.steps[s.saveAs] = out;
        return out;
      }
      case "director": {
        const s = interpolateDeep(step, ctx) as DirectorStep;
        const skillsIds = skillsDeDirector(s.op);
        const ia: LlamarIA = async (system, prompt) => { const r = await this.llmCall(bot, s.engine, prompt, { system, skillsIds, timeoutMs: 180_000 }); this.anotarLlm(ctx, this.singleTrace(r, prompt, system)); return r.text; };
        const dur = Number(s.duracion) || undefined, maxImagenes = s.maxImagenes === undefined || s.maxImagenes === "" ? undefined : Number(s.maxImagenes);
        // ¿hay generación local de imágenes configurada? Se averigua sin generar nada: solo mira que el programa y los modelos existan.
        const imgCfg = this.deps.localImageCfg?.() ?? cfgFromSettings(k => vscode.workspace.getConfiguration("pradera").get(k)), pideImg = String(s.imagenesLocales ?? "auto").trim().toLowerCase();
        const imagenesLocales = pideImg === "si" || pideImg === "sí" ? true : pideImg === "no" ? false : missingLocalImage(imgCfg).length === 0;
        if (s.op === "produccion") return this.produccionEpisodio(bot, s, ctx, imagenesLocales);
        // clips animados (video local): 0 = apagado (por defecto); solo se pide si el video local está listo (programa, modelos y ffmpeg), sin generar nada
        const clipsPedidos = clipsPermitidos(s.maxClips), vidCfg = clipsPedidos > 0 ? (this.deps.localVideoCfg?.() ?? this.cfgVideo()) : undefined, vidFalta = vidCfg ? missingLocalVideo(vidCfg) : [];
        if (clipsPedidos > 0 && vidFalta.length) this.out.appendLine(`  [director] clips animados apagados: el video local no está listo (${vidFalta.join("; ")})`);
        const maxClips = clipsPedidos > 0 && !vidFalta.length ? clipsPedidos : 0;
        if (s.op === "revisar") {
          const plan = parseMaybe(s.plan) as Record<string, unknown> | undefined, met = parseMaybe(s.metricas) as { reglas?: Array<{ id: string; ok: boolean; detalle: string }>; resumen?: string; ok?: boolean } | undefined;
          if (!plan || typeof plan !== "object" || !plan.guion) throw new Error("El Director en modo «revisar» necesita el plan que entregó el Director ({{steps.dir}}) y las métricas de la hoja de contacto ({{steps.videoHoja}}).");
          if (!met || !Array.isArray(met.reglas)) throw new Error("Faltan las métricas de la hoja de contacto: activa «Hoja de contacto» en la tarjeta de video y pásalas en «metricas».");
          if (met.ok) { this.out.appendLine("  [director] la hoja de contacto no encontró nada que corregir"); if (s.saveAs) ctx.steps[s.saveAs] = { ...plan, revisiones: 0 }; return plan; }
          const iaR: LlamarIA = async (system, prompt) => { const rr = await this.llmCall(bot, s.engine, prompt, { system, skillsIds, timeoutMs: 180_000 }); this.anotarLlm(ctx, this.singleTrace(rr, prompt, system)); return rr.text; };
          const base = { titulo: String(plan.titulo ?? ""), guion: plan.guion as never, imagenes: (plan.imagenes ?? []) as never, musica: (plan.musica ?? { genero: "corporativo", energia: "media", descripcion: "" }) as never, avisos: [] as string[], segura: false, intentos: 1, errores: [] as string[] };
          const rv = await corregirPorMetricas({ tema: s.tema, datos: s.datos, objetivo: s.objetivo, duracion: dur, aspecto: s.aspecto, tono: s.tono, imagenesLocales }, base, met as never, iaR, { maxImagenes });
          for (const a of rv.avisos) this.out.appendLine(`  [director] ${a}`);
          if (s.saveAs) ctx.steps[s.saveAs] = rv;
          return rv;
        }
        // Plan del día (rotación diaria): lo que el motor fijó por código para hoy; el Director lo recibe como restricciones y el motor lo impone al final.
        const pd = parseMaybe(s.plan) as PlanDia | undefined, planDia = pd && typeof pd === "object" && (pd as { tipo?: string }).tipo && (pd as { restricciones?: string }).restricciones ? pd : undefined;
        // Con «revisar», el Director dibuja su plan (sin imágenes), lo mide y corrige UNA vez si algo falla.
        const medir = ["si", "sí", "true", "1"].includes(String(s.revisar ?? "").trim().toLowerCase()) ? async (g: Guion) => (await hojaDeContacto(g, { muestras: 24 })).metricas : undefined;
        // 2026-11-20: el Director de video aprende (lecciones medidas por el motor) y sube de modelo si el suyo no da la talla (escalera del catálogo de la conexión)
        const esc = s.op === "historia" ? undefined : this.escaleraDirector(bot, s, skillsIds, ctx);
        const lec = esc ? await leerLecciones(this.storageDir, "video") : undefined;
        const entradaVideo = { tema: s.tema, datos: s.datos, objetivo: s.objetivo, duracion: dur, aspecto: s.aspecto, tono: s.tono, presentador: s.presentador ? expandPath(String(s.presentador), this.env(bot)) : undefined, semilla: s.semilla, maxImagenes, maxClips, imagenesLocales, ...(planDia ? { plan: planDia } : {}), ...(lec && seccionLecciones(lec) ? { lecciones: seccionLecciones(lec) } : {}) };
        const porNivel: Array<{ i: number; r: DirectorResultado }> = [];
        const inicio = esc && lec && medir ? nivelInicial(lec, esc.length) : 0;
        // 2026-11-21: tres roles (Guionista, Director de arte, Director de cámara y montaje) con control anti-repetición; «roles: no» deja el Director de un solo llamado
        const usaRoles = s.op === "video" && !["no", "false", "0"].includes(String(s.roles ?? "").trim().toLowerCase());
        const huellas = s.op === "historia" ? undefined : await leerHuellas(this.storageDir);
        const unSolo = async () => esc && esc.length > 1 && medir
          ? await dirigirConEscalera(entradaVideo, esc, { medir, inicio, onNivel: (n, i) => this.out.appendLine(`  [director] dirige con ${n.nombre}${i > inicio ? " (subí de modelo)" : ""}`), onResultado: (i, x) => porNivel.push({ i, r: x }) })
          : await dirigir(entradaVideo, ia, { medir });
        const baseRoles = usaRoles ? { guionista: this.escaleraDirector(bot, s, skillsDeDirector("video-guionista"), ctx), arte: this.escaleraDirector(bot, s, skillsDeDirector("video-arte"), ctx), camara: this.escaleraDirector(bot, s, skillsDeDirector("video-camara"), ctx) } : undefined;
        // 2026-11-21 tripulación: preset (luna-primero = como siempre) + lo que la tarjeta fije por función; un modelo fijo reintenta consigo y luego cae a la escalera del bot; sin cupo baja a ella
        const { asignar } = this.tripulacionDirector(bot, s, ctx);
        const rolesEsc = baseRoles ? { guionista: asignar("guionista", baseRoles.guionista, skillsDeDirector("video-guionista"), "delegar"), arte: asignar("arte", baseRoles.arte, skillsDeDirector("video-arte"), "delegar"), camara: asignar("camara", baseRoles.camara, skillsDeDirector("video-camara"), "delegar") } : undefined;
        // animación = quien escribe el código de las escenas «simulacion»; sin asignación usa los peldaños fuertes de la escalera de siempre (la del arte SIN su modelo fijo)
        const escAnimacion = baseRoles ? asignar("animacion", this.escaleraDirector(bot, s, skillsDeDirector("video-arte"), ctx, true), skillsDeDirector("video-arte"), "lanzar", true) : undefined;
        // nivelInicial POR ROL (cada rol tiene su propio historial de corridas: si uno necesitó subir de modelo, parte arriba sin arrastrar a los otros dos)
        const leccionesRol: Partial<Record<RolVideo, LeccionesDirector>> = {}, inicioRoles: Partial<Record<RolVideo, number>> = {};
        if (rolesEsc) for (const rol of ROLES_VIDEO) { leccionesRol[rol] = await leerLecciones(this.storageDir, `video-${rol}`); inicioRoles[rol] = rolesEsc[rol][0]?.fijo ? 0 : nivelInicial(leccionesRol[rol]!, rolesEsc[rol].length); }
        // 2026-11-21: escena «simulacion» → el código lo escribe el peldaño fuerte (sol/astra) de la escalera del Director de arte y se prueba en la caja aislada (un navegador por corrida)
        let validadorSim: Promise<Validador> | undefined;
        const simulacion = rolesEsc ? { escribir: async (p: import("./simulacion").PedidoSimulacion) => {
          this.out.appendLine(`  [director] simulación: escribo el código de «${p.idea.slice(0, 80)}»`);
          try { return await escribirSimulacion(p, escAnimacion ?? rolesEsc.arte, async spec => (await (validadorSim ??= abrirValidador())).validar(spec)); }
          catch (err) { return { ok: false, errores: [`no pude probar la simulación: ${(err as Error).message}`], llamadas: 0, rechazos: [] }; }
        } } : undefined;
        // 2026-11-21 animador por escena: el Director de arte entrega el storyboard de acción y cada escena con acción se anima en paralelo (tope 4); «animar: no» = como antes
        const animar = simulacion && !["no", "false", "0"].includes(String(s.animar ?? "").trim().toLowerCase()) ? { escribir: async (p: import("./simulacion").PedidoSimulacion) => {
          this.out.appendLine(`  [director] animador: escena ${p.escena ?? "?"} · ${String(p.accion?.sujeto ?? p.idea).slice(0, 80)}`);
          // con OJO: tras pasar la caja, el mismo modelo revisa 5 cuadros de su escena y corrige (máx. 2 vueltas). En el motor el ojo va por descripción medida
          // (la llamada de tarjeta no lleva herramientas para leer una imagen); `animarEscena` acepta `ojo.ver` para mirar la imagen cuando la conexión lo permita.
          try { return await animarEscena(p, { modelo: escAnimacion ?? rolesEsc!.arte, validador: await (validadorSim ??= abrirValidador()), ojo: { carpeta: path.join(this.storageDir, "director", "ojo") }, aviso: l => this.out.appendLine(l) }); }
          catch (err) { return { ok: false, errores: [`no pude animar la escena: ${(err as Error).message}`], llamadas: 0, rechazos: [] }; }
        } } : undefined;
        const r = s.op === "historia"
          ? await escribirHistoria({ premisa: String(s.premisa ?? s.tema ?? ""), tono: s.tono, duracion: dur, aspecto: s.aspecto, elenco: s.elenco, semilla: s.semilla, maxImagenes, ...(planDia ? { plan: planDia } : {}) }, ia)
          : rolesEsc
            ? await dirigirPorRoles(entradaVideo, rolesEsc, { medir, historial: huellas?.huellas, inicio: inicioRoles, ...(simulacion ? { simulacion } : {}), ...(animar ? { animar } : {}), respaldo: async motivo => { this.out.appendLine(`  [director] los tres roles no entregaron un plan (${motivo.slice(0, 160)}): uso el Director de un solo llamado`); return unSolo(); }, onRol: (rol, n) => this.out.appendLine(`  [director] ${rol === "guionista" ? "Guionista" : rol === "arte" ? "Director de arte" : "Director de cámara y montaje"}: ${n.nombre} (${n.razon ?? "escalera"})`) })
            : await unSolo();
        if (validadorSim) await validadorSim.then(v => v.cerrar(), () => undefined);
        const rr = (r as Partial<DirectorRolesResultado>).roles;
        if (rr) this.out.appendLine(`  [director] roles: ${ROLES_VIDEO.map(x => `${x} ${rr.nivel[x]} (${rr.llamadas[x]} llamada(s))`).join(" · ")} · similitud con los últimos videos ${Math.round(rr.similitud * 100)} %${rr.repitio ? " (REPITE: no se pudo diferenciar)" : ""}`);
        if (s.op === "video" && huellas) {
          const hoy = new Date().toISOString(), h = huellaDe(r.guion, hoy, r.titulo);
          if (!rr) { const rep = compararConHistorial(h, huellas.huellas); if (rep.repite) r.avisos.push(`Control anti-repetición (modo de un solo llamado, solo avisa): ${rep.motivo}`); }
          await guardarHuellas(this.storageDir, agregarHuella(huellas, h)).catch(err => this.out.appendLine(`  [director] no pude guardar la huella visual: ${(err as Error).message}`));
        }
        if (rolesEsc && lec && rr && rr.nivel.guionista !== "-") {
          const hoy = new Date().toISOString(), aprobada = r.aprobado === true && !r.segura, final = Math.max(0, ...ROLES_VIDEO.map(x => rr.indice[x]));
          for (const rol of ROLES_VIDEO) await guardarLecciones(this.storageDir, `video-${rol}`, anotarCorrida(leccionesRol[rol]!, { fecha: hoy, inicio: inicioRoles[rol] ?? 0, final: rr.indice[rol], aprobada, fallas: [] })).catch(() => {});
          let l = lec; if (r.fallas?.length) l = anotarFallas(l, r.fallas, "borrador", hoy);
          l = anotarCorrida(l, { fecha: hoy, inicio: 0, final, aprobada, fallas: (r.fallas ?? []).map(f => f.id) });
          await guardarLecciones(this.storageDir, "video", l).catch(err => this.out.appendLine(`  [director] no pude guardar lo aprendido: ${(err as Error).message}`));
        } else if (esc && lec && medir && s.op !== "historia") {
          const hoy = new Date().toISOString(), final = porNivel.at(-1)?.i ?? 0, aprobada = r.aprobado === true && !r.segura;
          let l = lec;
          for (const x of porNivel.length ? porNivel : [{ i: 0, r }]) if (x.r.fallas?.length) l = anotarFallas(l, x.r.fallas, "borrador", hoy, aprobada && x.i < final ? esc[final].nombre : undefined);
          l = anotarCorrida(l, { fecha: hoy, inicio, final, aprobada, fallas: [...new Set(porNivel.flatMap(x => (x.r.fallas ?? []).map(f => f.id)))] });
          await guardarLecciones(this.storageDir, "video", l).catch(e => this.out.appendLine(`  [director] no pude guardar lo aprendido: ${(e as Error).message}`));
        }
        this.out.appendLine(`  [director] ${s.op === "historia" ? "historia" : "video"}: ${r.guion.escenas.length} escena(s), ${r.imagenes.length} imagen(es) por generar${r.segura ? " · DIRECCIÓN SEGURA (la IA no entregó un plan válido)" : ""} · ${r.intentos} intento(s)`);
        for (const rz of r.rechazos ?? []) this.out.appendLine(`  [director] rechazado · ${rz}`);
        if (s.op !== "historia") this.out.appendLine(`  [director] ${imagenesLocales ? "hay generación local de imágenes: el plan las pide" : "sin generación local de imágenes: el plan se compensa con piezas hechas por código"}${r.corregida ? " · plan corregido por código tras los reintentos" : ""}${r.revisiones ? " · 1 corrección tras medir el video dibujado" : ""}`);
        for (const a of r.avisos) this.out.appendLine(`  [director] ${a}`);
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "eleven": {
        const s = interpolateDeep(step, ctx) as ElevenStep;
        const env = this.env(bot), conn = (s.connection ?? "").trim() || undefined;
        if (s.op === "transcribir") {
          const f = expandPath(String(s.file ?? "").trim(), env);
          if (!String(s.file ?? "").trim()) throw new Error("Falta el archivo de audio que hay que transcribir.");
          let bytes: Buffer; try { bytes = await fs.promises.readFile(f); } catch { throw new Error(`No existe el archivo a transcribir: ${f}`); }
          const t = await this.conns.elevenTranscribe(conn, bytes, path.basename(f), { language: (s.language ?? "").trim() || undefined, model: (s.model ?? "").trim() || undefined });
          this.out.appendLine(`  [elevenlabs] transcripción: ${t.palabras.length} palabras${t.idioma ? " · " + t.idioma : ""}`);
          if (s.saveAs) ctx.steps[s.saveAs] = t;
          return t;
        }
        if (!String(s.path ?? "").trim()) throw new Error("Falta dónde guardar el audio.");
        let file = expandPath(s.path as string, env); if (!/\.mp3$/i.test(file)) file += ".mp3";
        const secs = s.seconds === undefined || s.seconds === "" ? undefined : Number(s.seconds);
        if (s.op === "musica") {
          const seleccion = conn ? this.conns.get(conn) : this.conns.all.find(c => c.kind === "elevenlabs");
          const pedido = { prompt: String(s.text ?? ""), seconds: secs ?? NaN, instrumental: String(s.instrumental ?? "") !== "no", model: s.model };
          const r = await musicaConCache({ file, pedido, conexion: seleccion?.id ?? conn ?? "", base: seleccion?.baseUrl,
            io: { leer: async f => { try { return await fs.promises.readFile(f); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined; throw e; } },
              escribir: async (f, bytes) => { await fs.promises.mkdir(path.dirname(f), { recursive: true }); await fs.promises.writeFile(f, bytes); } },
            generar: () => this.conns.elevenMusic(conn, pedido.prompt, pedido.seconds, pedido.instrumental, pedido.model),
          });
          const resultado = { ...r, duracion: await audioDuration(r.archivo) };
          this.out.appendLine(`  [elevenlabs] música ${r.modelo}: ${path.basename(r.archivo)} · ${resultado.duracion} s${r.reutilizada ? " · reutilizada, sin una nueva generación" : ""}`);
          if (s.saveAs) ctx.steps[s.saveAs] = resultado;
          return resultado;
        }
        const bytes = s.op === "partitura" ? await this.conns.componerPorEscenas(conn, leerPartitura(s.plan))
          : s.op === "sfx" ? await this.conns.elevenSfx(conn, String(s.text ?? ""), secs) : (() => { throw new Error(`Operación de ElevenLabs desconocida: "${String(s.op)}" (sfx, musica, partitura o transcribir).`); })();
        await fs.promises.mkdir(path.dirname(file), { recursive: true }); await fs.promises.writeFile(file, bytes);
        const r = { archivo: file, duracion: await audioDuration(file) };
        this.out.appendLine(`  [elevenlabs] ${s.op === "sfx" ? "efecto" : "música"}: ${path.basename(file)} · ${r.duracion} s`);
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "higgsfield": {
        // Motor de video Higgsfield (de pago). Nunca corta la corrida: sin llave, sin saldo, con tope o con error devuelve {generado:false, aviso} y la plantilla sigue con su motor. Ver higgsfieldPaso.ts
        const s = interpolateDeep(step, ctx) as HiggsfieldStep, env = this.env(bot), cfg = vscode.workspace.getConfiguration("pradera");
        if (s.op === "imagen-ia" || s.op === "clip-ia" || s.op === "voz-ia") {   // por la herramienta de terminal (sin llave en el flujo, con topes de créditos); si no está lista se dice por qué y se sigue sin material generado
          const voz = s.op === "voz-ia" ? { vozId: s.vozId || cfg.get<string>("higgsfield.vozId"), vozTipo: s.vozTipo ?? cfg.get<"preset" | "element">("higgsfield.vozTipo"), vozMotor: s.vozMotor ?? cfg.get<HiggsfieldStep["vozMotor"]>("higgsfield.vozMotor") } : {};
          const r = await pasoHiggsCli({ ...s, ...voz }, { cli: this.higgsCli(ctx), resolverRuta: p => expandPath(p, env), existeArchivo: f => fs.existsSync(f), seco: !!ctx.dry, gastoCorrida: () => ctx.higgs?.cli?.creditos ?? 0, log: l => this.out.appendLine(`  [higgsfield] ${l}`) });
          if (s.saveAs) ctx.steps[s.saveAs] = r;
          return r;
        }
        const cuenta = (v: unknown, def: number) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : def; };
        const gasto = (ctx.higgs ??= { clips: 0, usd: 0 }), dia = (this.higgsDia ??= new GastoDiario(path.join(this.storageDir, "higgsfield"))), maxDia = cuenta(cfg.get("higgsfield.maxUsdDia"), HIGGS_MAX_USD_DIA);
        const r = await pasoHiggsfield(s, {
          llave: async ref => { if (!this.accounts) throw new Error("Cuentas no disponibles."); const a = await this.accounts.resolve(ref, "higgsfield"); return { keyId: a.secrets.keyId, secret: a.secrets.keySecret, cuenta: a.account.id }; },
          http: { fetch: this.deps.higgsfieldFetch ?? (globalThis.fetch as unknown as HiggsFetch), ...(this.deps.higgsfieldBase ? { base: this.deps.higgsfieldBase } : {}) },
          topes: { maxClips: cuenta(cfg.get("higgsfield.maxClips"), HIGGS_MAX_CLIPS), maxUsd: cuenta(cfg.get("higgsfield.maxUsd"), HIGGS_MAX_USD) },
          usdPorClip: cuenta(cfg.get("higgsfield.usdPorClip"), HIGGS_USD_POR_CLIP) || HIGGS_USD_POR_CLIP, gasto, seco: !!ctx.dry,   // en seco jamás se llama a la API, aunque la tarjeta no esté marcada como «escribe»
          dia: { reservar: (c, usd) => dia.reservar(c, usd, maxDia), devolver: (c, usd) => dia.devolver(c, usd) },
          leerArchivo: f => fs.promises.readFile(f), resolverRuta: p => expandPath(p, env),
          escribirArchivo: async (f, b) => { await fs.promises.mkdir(path.dirname(f), { recursive: true }); await fs.promises.writeFile(f, b); },
          anotar: a => this.anotarLlm(ctx, { connection: "higgsfield", connectionName: "Higgsfield", model: a.model, prompt: a.prompt, costUsd: a.costUsd, costoEstimado: true, ms: a.ms }),   // el costo estimado entra al gasto de la tarjeta, la corrida y la marca (llmTotal)
          log: l => this.out.appendLine(`  [higgsfield] ${l}`) });
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "sound": {
        const s = interpolateDeep(step, ctx) as SoundStep, env = this.env(bot), op = String(s.op);
        const ref = String(s.account ?? "").trim(), cfg: OvCfg = { base: this.deps.openverseBase };
        if (ref) { if (!this.accounts) throw new Error("Cuentas no disponibles"); const r = await this.accounts.resolve(ref, "openverse"); cfg.clientId = r.secrets.clientId; cfg.clientSecret = r.secrets.clientSecret; }
        let r: unknown;
        if (op === "buscar") {
          const filas = await buscarSonidos(cfg, { q: String(s.q ?? ""), tipo: String(s.tipo ?? "") as never, licencia: String(s.licencia ?? "") as never, duracionMax: s.duracionMax === undefined || String(s.duracionMax) === "" ? undefined : Number(s.duracionMax), limit: s.limit === undefined || String(s.limit) === "" ? undefined : Number(s.limit) });
          this.out.appendLine(`  [sonido] ${filas.length} resultado(s) para «${String(s.q ?? "").trim()}»`);
          r = filas;
        } else if (op === "descargar") {
          const d = await descargarSonido(cfg, { id: String(s.sonido ?? "").trim() || undefined, url: String(s.url ?? "").trim() || undefined, path: String(s.path ?? ""), expand: p => expandPath(p, env) });
          this.out.appendLine(`  [sonido] descargado: ${path.basename(d.archivo)} · ${d.credito.licencia_nombre ?? "sin datos de licencia"} · crédito guardado al lado`);
          r = { archivo: d.archivo, credito: d.credito };
        } else if (op === "creditos") {
          const raw = parseMaybe(s.archivos), lista = Array.isArray(raw) ? raw.map(String) : typeof raw === "string" ? raw.split(/\r?\n/) : [];
          const c = await juntarCreditos({ carpeta: String(s.carpeta ?? "").trim() || undefined, archivos: lista.map(x => x.trim()).filter(Boolean), expand: p => expandPath(p, env) });
          this.out.appendLine(`  [sonido] créditos: ${c.obligatorios} con obligación${c.aviso ? " · hay avisos" : ""}`);
          r = c;
        } else throw new Error(`Operación de sonido desconocida: "${op}" (buscar, descargar o creditos).`);
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "listen": {
        const s = interpolateDeep(step, ctx) as ListenStep, env = this.env(bot), op = String(s.op), title = step.title || step.id;
        const need = (v: unknown, que: string) => { const t = String(v ?? "").trim(); if (!t) throw new Error(`«${title}»: falta ${que}.`); return t; };
        const file = String(s.file ?? "").trim() ? expandPath(String(s.file).trim(), env) : "";
        const num = (v: unknown) => (v === undefined || v === null || String(v).trim() === "" ? undefined : Number(v));
        const medidaDe = async (): Promise<Medida> => {
          const dada = parseMaybe(s.medida) as Partial<Medida> | string | undefined;
          if (dada && typeof dada === "object" && Array.isArray(dada.golpes) && Array.isArray(dada.secciones) && typeof dada.duracion === "number") return dada as Medida;
          if (!file) throw new Error(`«${title}»: falta el archivo de audio o video.`);
          return medirAudio(file);
        };
        let r: unknown;
        if (op === "medir") { need(file, "el archivo de audio o video"); const m = await medirAudio(file); this.out.appendLine(`  [escuchar] ${m.duracion} s · ${m.tempo.bpm ?? "sin tempo"} bpm (confianza ${m.tempo.confianza}) · ${m.golpes.length} golpes · ${m.secciones.length} sección(es)`); r = m; }
        else if (op === "imagen") { need(file, "el archivo de audio o video"); const dest = need(s.path, "dónde guardar la imagen"); r = await imagenAudio(file, expandPath(dest, env)); this.out.appendLine(`  [escuchar] imagen: ${path.basename((r as { archivo: string }).archivo)}`); }
        else if (op === "transcribir" || op === "resumen") {
          need(file, "el archivo de audio o video");
          const conn = String(s.connection ?? "").trim() || undefined;
          const transcribir = async (): Promise<TranscripcionLite> => {
            let bytes: Buffer; try { bytes = await fs.promises.readFile(file); } catch { throw new Error(`No existe el archivo a transcribir: ${file}`); }
            this.out.appendLine("  [escuchar] ATENCIÓN: el audio se envía a ElevenLabs para transcribirlo");
            const t = await this.conns.elevenTranscribe(conn, bytes, path.basename(file), { language: String(s.language ?? "").trim() || undefined, eventos: true });
            this.out.appendLine(`  [escuchar] transcripción: ${t.palabras.length} palabras${t.eventos?.length ? ` · ${t.eventos.length} evento(s) sonoro(s)` : ""}`);
            return t;
          };
          if (op === "transcribir") r = await transcribir();
          else {
            const m = await medidaDe(), avisos: string[] = [];
            let t: TranscripcionLite | undefined;
            if (conn) { try { t = await transcribir(); } catch (e) { avisos.push(`no pude transcribir (${e instanceof Error ? e.message : String(e)}): el resumen no trae lo que se dice`); } }
            else avisos.push("sin conexión ElevenLabs: el resumen no incluye lo que se dice (el audio no salió del equipo)");
            r = resumenTexto(m, t, { avisos });
          }
        }
        else if (op === "cortes") r = cortesSugeridos(await medidaDe(), { cada: String(s.cada ?? "") as never, min: num(s.min), max: num(s.max) });
        else if (op === "sincronia") {
          const raw = parseMaybe(s.cortes), lista = Array.isArray(raw) ? raw : [];
          const ts = lista.map((x, i) => (x && typeof x === "object" ? (i === 0 ? NaN : Number((x as Plano).de)) : Number(x))).filter(x => Number.isFinite(x));
          r = sincronia(await medidaDe(), ts);
        }
        else if (op === "planos") { need(file, "el archivo de video"); r = await planosVideo(file, num(s.sensibilidad)); this.out.appendLine(`  [escuchar] ${(r as { planos: unknown[] }).planos.length} plano(s)`); }
        else if (op === "colocar") {
          const ef = parseMaybe(s.efectos);
          r = await colocarEfectos({ efectos: Array.isArray(ef) ? ef : [], palabras: parseMaybe(s.palabras), path: need(s.path, "dónde guardar la pista (.wav)"), expand: p => expandPath(p, env) });
          this.out.appendLine(`  [escuchar] pista de efectos: ${path.basename((r as { pista: string }).pista)} · ${(r as { entradas: unknown[] }).entradas.length} efecto(s)`);
        }
        else throw new Error(`Operación de escuchar desconocida: "${op}" (medir, imagen, transcribir, resumen, cortes, sincronia, planos o colocar).`);
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "localimage": {
        const s = interpolateDeep(step, ctx) as LocalImageStep;
        if (!String(s.path ?? "").trim()) throw new Error("Falta dónde guardar la imagen.");
        const env = this.env(bot), rutaLogo = String(s.marcaLogo??"").trim();
        if (s.fichaNoticia) {
          const marca = { ...(rutaLogo ? { logoPng: expandPath(rutaLogo, env) } : {}), nombre: this.nombreMarcaBot(bot) };
          let ilustracion: Buffer | undefined;
          const temaVisual = String(s.prompt ?? "").trim();
          if (temaVisual && !ctx.dry) {
            let temporal: string | undefined;
            try {
              temporal = await fs.promises.mkdtemp(path.join(os.tmpdir(), "pradera-noticia-"));
              const salida = path.join(temporal, "ilustracion.png");
              const cfg = this.deps.localImageCfg?.() ?? resolverCfgImagen(s.connection, k => vscode.workspace.getConfiguration("pradera").get(k), id => this.conns.get?.(id) as never);
              const prompt = `Create one editorial illustration about this visual idea: ${temaVisual}. Do not depict any typography, letters, numbers, labels, logos, interface text or watermarks. Use objects, shapes, people and visual relationships only.`;
              const gen = await generateLocalImage(cfg, { ...normalizeLocalImage({ ...s, prompt }), out: salida });
              const conexion = this.conns.get?.(s.connection ?? "") ?? { id: "imagen-local", name: "Imagen local" };
              this.anotarLlm(ctx, this.conns.usoMedio(conexion, path.basename(cfg.model) || "stable-diffusion.cpp", "imagen", 1, Date.now() - gen.ms));
              ilustracion = await fs.promises.readFile(gen.archivo);
            } catch {
              this.out.appendLine("  [noticia] No se pudo incorporar la ilustración local. Se conserva la portada tipográfica.");
            } finally {
              if (temporal) {
                await fs.promises.unlink(path.join(temporal, "ilustracion.png")).catch(() => {});
                await fs.promises.rmdir(temporal).catch(() => {});
              }
            }
          }
          const destino = expandPath(s.path, env);
          let resultado;
          try { resultado = await renderizarNoticia(s.fichaNoticia, destino, marca, ilustracion); }
          catch (e) {
            if (!ilustracion) throw e;
            resultado = await renderizarNoticia(s.fichaNoticia, destino, marca);
          }
          if (s.saveAs) ctx.steps[s.saveAs] = resultado;
          return resultado;
        }
        const firma = rutaLogo && !step.fichaDidactica ? await cargarFirma(expandPath(rutaLogo,env)) : undefined;
        if (step.fichaDidactica) {
          // la marca va DENTRO de la lámina (grilla de 72 px y colores de la lámina): ya no se pega el pie negro de firmarArchivo
          const logo = rutaLogo ? expandPath(rutaLogo, env) : undefined, nombre = String((s as { marcaNombre?: unknown }).marcaNombre ?? "").trim() || this.nombreMarcaBot(bot) || (logo ? nombreDeMarca(logo) : "");       // el nombre de la marca del bot («TuCanal») antes que el del archivo («Homuratech»)
          // 0.37.11: lo que la comprobación de la lámina observa NO frena: vuelve al paso que la arma (hasta 4 vueltas) y, si persiste, la lámina sale igual con la observación visible en el resultado
          const armador = ctx.tpl && buscarRedactorLamina(flowsOf(ctx.tpl), ctx.stack?.at(-1), step.fichaDidactica);
          const hecho = await conVueltasDeLamina({
            esObservacion: e => e instanceof ObservacionLamina,
            aviso: l => this.out.appendLine(`  [lámina] ${l}`),
            intentar: sin => renderizarFicha((interpolateDeep(step, ctx) as LocalImageStep).fichaDidactica, expandPath(s.path, env), logo ? { logoPng: logo, nombre } : undefined, { sinComprobar: sin }),
            rehacer: async (obs, vuelta) => {
              if (!armador) throw new Error(`${obs} (no encuentro el paso que arma la lámina para devolvérsela)`);
              const corregido = await this.execChecked(bot, { ...armador, saveAs: undefined, prompt: armador.prompt + indicacionLamina(obs, vuelta) }, ctx, false);
              const datos = parseMaybe(corregido);
              if (datos && typeof datos === "object" && (datos as Record<string, unknown>).ok !== false) {
                ctx.steps[armador.id] = corregido;
                if (armador.saveAs) ctx.steps[armador.saveAs] = corregido;
              }
            },
          });
          const imagen = hecho.resultado;
          const archivos = await renderizarLaminas((interpolateDeep(step, ctx) as LocalImageStep).fichaDidactica, imagen.archivo, { nombre });
          const resultado = { archivos, ...(logo ? { original: imagen.archivo, ...imagen } : imagen), ...(hecho.observacion ? { observacion: `La lámina no pasó la comprobación tras ${hecho.vueltas} vueltas: ${hecho.observacion}` } : {}) }; // mismo contrato que la rama firmada: { original, archivo, ancho, alto }
          if (s.saveAs) ctx.steps[s.saveAs] = resultado;
          return resultado;
        }
        const conRecorte = String(s.recorte ?? "").trim() === "clave";
        const o = normalizeLocalImage(conRecorte ? { ...s, prompt: promptRecortable(String(s.prompt ?? "")) } : s), cfg = this.deps.localImageCfg?.() ?? resolverCfgImagen(s.connection, k => vscode.workspace.getConfiguration("pradera").get(k), id => this.conns.get?.(id) as never);
        const gen = await generateLocalImage(cfg, { ...o, out: expandPath(s.path, env) }, { onLog: l => this.out.appendLine(`  [imagen local] ${l}`), onQueued: () => this.out.appendLine("  [imagen local] hay otra generación en curso: espera su turno") });
        const conexion = this.conns.get?.(s.connection ?? "") ?? { id: "imagen-local", name: "Imagen local" };
        this.anotarLlm(ctx, this.conns.usoMedio(conexion, path.basename(cfg.model) || "stable-diffusion.cpp", "imagen", 1, Date.now() - gen.ms));
        this.out.appendLine(`  [imagen local] ${path.basename(gen.archivo)} · ${gen.ancho}x${gen.alto} · semilla ${gen.semilla} · ${Math.round(gen.ms / 1000)} s`);
        // collage: el sujeto vino sobre fondo plano → PNG con alfa al lado (<nombre>-recorte.png)
        const recorte = conRecorte ? recortarArchivo(gen.archivo) : undefined;
        const r = {...gen,...(recorte?{recorte}:{}),...(firma?{original:gen.archivo,...await firmarArchivo(gen.archivo,firma)}:{})};
        if (recorte) this.out.appendLine(`  [imagen local] recorte para collage: ${path.basename(recorte.archivo)}`);
        if (firma) this.out.appendLine(`  [imagen local] imagen firmada: ${path.basename(r.archivo)}`);
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "webtoon": {   // tira vertical: op «fichas» = personajes disponibles (biblioteca o JSON); op «tira» = guion → viñetas (imagen local) → tramos de 800 px de ancho → hoja de contacto (produccion/webtoonTira.ts)
        const s = interpolateDeep(step, ctx) as WebtoonStep, env = this.env(bot), bib = new BibliotecaProduccion(path.join(this.storageDir, "biblioteca-produccion"));
        if (s.op === "fichas") {
          const fichas = resolverFichas(s.fichas, bib), r = { fichas, ids: fichas.map(f => f.id).join(", "), texto: fichas.map(f => `${f.id} (${f.nombre}): ${[f.descripcion, ...f.rasgos].filter(Boolean).join(", ")}`).join("\n") };
          this.out.appendLine(`  [tira] ${fichas.length} ficha(s): ${r.ids}`);
          if (s.saveAs) ctx.steps[s.saveAs] = r;
          return r;
        }
        if (s.op !== "tira") throw new Error(`Operación de tira desconocida: "${String(s.op)}" (fichas o tira).`);
        const cfgT = this.deps.localImageCfg?.() ?? resolverCfgImagen(s.connection, k => vscode.workspace.getConfiguration("pradera").get(k), id => this.conns.get?.(id) as never);
        let ras: Rasterizador | undefined;   // el navegador se abre al dibujar el primer tramo: un guion o una ficha mala se detienen antes
        try {
          const tira = await producirTira({ guion: s.guion, fichas: s.fichas, estilo: s.estilo, altoMaxTramo: s.altoMaxTramo, maxTramos: s.maxTramos, canaleta: s.canaleta, prefijo: s.prefijo, carpeta: expandPath(String(s.carpeta ?? ""), env), biblioteca: bib }, {
            log: l => this.out.appendLine(`  [tira] ${l}`),
            rasterizar: async (html, ancho, alto, archivo) => { ras ??= await abrirRasterizador("dibujar la tira", "La tira necesita Chrome o Edge para dibujar globos y texto."); await rasterizarAArchivo(ras)(html, ancho, alto, archivo); },
            generar: (p, archivo) => generateLocalImage(cfgT, { ...normalizeLocalImage({ prompt: p.prompt, preset: "custom", width: p.ancho, height: p.alto, seed: p.semilla }), out: archivo }, { onLog: l => this.out.appendLine(`  [imagen local] ${l}`), onQueued: () => this.out.appendLine("  [imagen local] hay otra generación en curso: espera su turno") }) });
          this.out.appendLine(`  [tira] ${tira.vinetas} viñeta(s) · ${tira.tramos.length} tramo(s) de 800 px de ancho · hoja: ${path.basename(tira.hoja)}${tira.aviso ? " · " + tira.aviso : ""}`);
          if (s.saveAs) ctx.steps[s.saveAs] = tira;
          return tira;
        } finally { await ras?.cerrar(); }
      }
      case "localvideo": {
        const s = interpolateDeep(step, ctx) as LocalVideoStep;
        if (!String(s.path ?? "").trim()) throw new Error("Falta dónde guardar el clip.");
        const env = this.env(bot), o = normalizeLocalVideo({ ...s, image: s.image ? expandPath(String(s.image), env) : "" }), cfg = this.deps.localVideoCfg?.() ?? this.cfgVideo();
        const r = await generateLocalVideo(cfg, { ...o, out: expandPath(s.path, env) }, { onLog: l => this.out.appendLine(`  [video local] ${l}`), onQueued: () => this.out.appendLine("  [video local] hay otra generación en la GPU: espera su turno") });
        this.out.appendLine(`  [video local] ${path.basename(r.archivo)} · ${r.ancho}x${r.alto} · ${r.cuadros} cuadros (${r.segundos} s) · semilla ${r.semilla} · generar ${Math.round(r.msGeneracion / 1000)} s + convertir ${Math.round(r.msConversion / 1000)} s = ${Math.round(r.ms / 1000)} s · bitácora ${path.basename(r.bitacora)}`);
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "cutout": {
        const s = interpolateDeep(step, ctx) as Extract<Step, { kind: "cutout" }>;
        if (ctx.dry) return SKIPPED;
        if (!s.file?.trim() || !s.path?.trim()) throw new Error("Indica la imagen de entrada y el PNG de salida.");
        const env = this.env(bot);
        const r = await recortarConComfy(expandPath(s.file, env), expandPath(s.path, env));
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "vars": {
        const s = interpolateDeep(step, ctx) as VarsStep;
        const r = runVars(s, ctx.steps, ctx.stepIds ?? new Set([step.id]));
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "var": {
        const s = interpolateDeep(step, ctx) as VarStep;
        const r = await runVar(this.storageDir, bot.id, { op: String(s.op), key: String(s.key ?? ""), value: s.value, amount: s.amount, max: s.max, unique: s.unique, default: s.default });
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "convert": {
        const s = interpolateDeep(step, ctx) as ConvertStep, env = this.env(bot);
        const flag = (v: unknown, def: boolean) => (v === undefined || v === "" ? def : truthyFlag(v));
        let input: unknown = s.data;
        if (input === undefined || input === null || input === "") {
          const f = String(s.file ?? "").trim();
          if (!f) throw new Error(`«${step.title || step.id}»: falta lo que hay que convertir (llena «Datos» o «Archivo»).`);
          const abs = expandPath(f, env);
          let size = 0; try { size = (await fs.promises.stat(abs)).size; } catch { throw new Error(`No existe el archivo a convertir: ${abs}`); }
          if (size > CONVERT_MAX_CHARS) throw new Error(`El archivo pesa ${Math.round(size / 1e6)} MB: el máximo para convertir es ${CONVERT_MAX_CHARS / 1e6} MB.`);
          const buf = await fs.promises.readFile(abs);
          input = s.encoding === "latin1" ? buf.toString("latin1") : buf[0] === 0xff && buf[1] === 0xfe ? buf.toString("utf16le") : buf.toString("utf8");
        }
        const r = convertir(String(s.op), input, { delimiter: s.delimiter || "auto", header: flag(s.header, true), numbers: flag(s.numbers, false), protect: flag(s.protect, true) });
        const out = String(s.path ?? "").trim();
        if (out) { const abs = expandPath(out, env); await fs.promises.mkdir(path.dirname(abs), { recursive: true }); await fs.promises.writeFile(abs, typeof r === "string" ? r : JSON.stringify(r, null, 2)); this.out.appendLine(`  [convertir] guardado en ${abs}`); }
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "zip": {
        const s = interpolateDeep(step, ctx) as ZipStep, env = this.env(bot);
        const lim = { maxEntries: s.maxEntries === undefined || s.maxEntries === "" ? undefined : Number(s.maxEntries), maxMb: s.maxMb === undefined || s.maxMb === "" ? undefined : Number(s.maxMb) };
        let r: unknown;
        if (s.op === "unzip") {
          if (!String(s.file ?? "").trim() || !String(s.dest ?? "").trim()) throw new Error("Para descomprimir hace falta el zip y la carpeta destino.");
          r = await unzip(expandPath(s.file as string, env), expandPath(s.dest as string, env), { ...lim, overwrite: truthyFlag(s.overwrite) });
        } else if (s.op === "zip") {
          if (!String(s.path ?? "").trim()) throw new Error("Falta dónde guardar el zip.");
          const parsed = parseMaybe(s.sources ?? "");
          const list = Array.isArray(parsed) ? parsed.map(String) : String(s.sources ?? "").split(/\r?\n/);
          r = await zipFiles(list.map(x => x.trim()).filter(Boolean).map(x => expandPath(x, env)), expandPath(s.path as string, env), lim);
        } else throw new Error(`Operación de zip desconocida: "${String(s.op)}" (zip o unzip).`);
        this.out.appendLine(`  [zip] ${s.op === "zip" ? "creado" : "abierto"}: ${(r as { entradas: number }).entradas} entrada(s)`);
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "crypto": {
        const s = interpolateDeep(step, ctx) as CryptoStep, env = this.env(bot), op = String(s.op), title = step.title || step.id;
        const file = String(s.file ?? "").trim() ? expandPath(String(s.file).trim(), env) : "";
        const hasText = s.text !== undefined && s.text !== null && s.text !== "";
        if (!hasText && !file) throw new Error(`«${title}»: falta el texto o el archivo.`);
        const outPath = String(s.path ?? "").trim() ? expandPath(String(s.path).trim(), env) : "";
        const readBytes = async (): Promise<Buffer> => {
          if (!file) return Buffer.from(String(s.text), "utf8");
          let size = 0; try { size = (await fs.promises.stat(file)).size; } catch { throw new Error(`No existe el archivo: ${file}`); }
          if (size > CRYPTO_MAX_BYTES) throw new Error(`El archivo pesa ${Math.round(size / 1048576)} MB: el máximo es ${CRYPTO_MAX_BYTES / 1048576} MB.`);
          return fs.promises.readFile(file);
        };
        const writeOut = async (b: Buffer) => { await fs.promises.mkdir(path.dirname(outPath), { recursive: true }); await fs.promises.writeFile(outPath, b); return { archivo: outPath, bytes: b.length }; };
        const secret = async () => { if (!this.accounts) throw new Error("Cuentas no disponibles"); return (await this.accounts.resolve(String(s.account ?? "").trim(), "cifrado")).secrets.clave; };
        const out = s.output === "base64" ? "base64" : "hex";
        let r: unknown;
        if (op === "hash") {
          const alg = String(s.algorithm || "sha256");
          if (!(HASH_ALGS as readonly string[]).includes(alg)) throw new Error(`Algoritmo de hash desconocido «${alg}».`);
          if (file) {
            const h = createHash(alg); let n = 0;
            await new Promise<void>((res, rej) => { createReadStream(file).on("data", c => { h.update(c); n += (c as Buffer).length; }).on("end", () => res()).on("error", e => rej(new Error(`No pude leer ${file}: ${e.message}`))); });
            r = { hash: h.digest(out), algoritmo: alg, bytes: n };
          } else r = { hash: hashOf(String(s.text), alg, out), algoritmo: alg, bytes: Buffer.byteLength(String(s.text)) };
        } else if (op === "hmac") {
          const alg = String(s.algorithm || "sha256");
          if (!(HMAC_ALGS as readonly string[]).includes(alg)) throw new Error(`Algoritmo de firma desconocido «${alg}» (sha256, sha512 o sha1).`);
          const sig = hmacOf(await readBytes(), await secret(), alg, out, String(s.keyFormat || "texto"));
          const exp = String(s.expected ?? "").trim();
          r = { firma: sig, algoritmo: alg, ...(exp ? { valida: sameSignature(exp, sig, out) } : {}) };
        } else if (op === "b64enc") r = b64enc(await readBytes(), truthyFlag(s.urlSafe));
        else if (op === "b64dec") { const b = b64dec(file ? (await readBytes()).toString("utf8") : String(s.text)); r = outPath ? await writeOut(b) : b.toString("utf8"); }
        else if (op === "encrypt" || op === "decrypt") {
          if (file && !outPath) throw new Error(`«${title}»: con un archivo hace falta decir dónde guardar el resultado («Guardar en»).`);
          const pass = await secret(), data = await readBytes();
          if (op === "encrypt") { const blob = encryptBytes(data, pass); r = outPath ? await writeOut(blob) : b64enc(blob); }
          else { const plain = decryptBytes(file ? data : b64dec(data.toString("utf8")), pass); r = outPath ? await writeOut(plain) : plain.toString("utf8"); }
        } else throw new Error(`Operación desconocida «${op}» (hash, hmac, b64enc, b64dec, encrypt o decrypt).`);
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "voice": {
        const s = interpolateDeep(step, ctx) as VoiceStep;
        const env = this.env(bot);
        const hasLines = s.lines !== undefined && s.lines !== "" && !(Array.isArray(s.lines) && !s.lines.length);
        const byLines = s.mode ? s.mode === "lineas" : hasLines;
        const conn = (s.connection ?? "").trim();
        const r = await synthesizeVoice({
          ...(byLines ? { lines: toLines(hasLines ? s.lines : s.text) } : { text: String(s.text ?? "") }),
          out: expandPath(s.path, env), voice: (s.voice ?? "").trim() || undefined, rate: s.rate === undefined || s.rate === "" ? undefined : Number(s.rate),
          ...(conn ? { provider: "cloud" as const, providerName: this.conns.get(conn)?.name ?? conn, speak: async (t: string) => this.conns.speech(conn, t, { voice: (s.voice ?? "").trim() || undefined, format: s.format || undefined, anotar: uso => this.anotarLlm(ctx, uso) }) } : {}),
          log: l => this.out.appendLine(`  [voz] ${l}`),
        });
        this.out.appendLine(`  [voz] ${r.archivos.length} audio(s), ${r.total} s en total · ${r.proveedor}${r.voz ? " · " + r.voz : ""}${r.idioma ? " (" + r.idioma + ")" : ""}`);
        if (s.saveAs) ctx.steps[s.saveAs] = r;
        return r;
      }
      case "notify": {
        const s = step as NotifyStep;
        const msg = interpolate(s.message, ctx);
        if (s.channel === "linkedin") {
          if (!this.notifier) throw new Error("Canales de aviso no disponibles");
          if (bot.grupoCuentas && !s.redesVideo) {
            const grupo = this.store.gruposCuentas.find(g => g.id === bot.grupoCuentas), pedida = interpolate(s.account ?? "", ctx).trim();
            if (grupo && pedida) verificarCuentaDeMarca(grupo, "linkedin", await this.idDeCuenta(pedida, "linkedin"), s.title || s.id);
          }
          const cuentaLinkedIn = bot.grupoCuentas ? (s.redesVideo ? this.store.gruposCuentas.find(g => g.id === bot.grupoCuentas)?.cuentas.linkedin : cuentaDeMarca(this.store.gruposCuentas, bot.grupoCuentas, "linkedin")) : interpolate(s.account ?? "", ctx).trim();
          if (!s.redesVideo && s.account && !cuentaLinkedIn) throw new Error("Falta resolver la cuenta de LinkedIn de esta tarjeta.");
          const n = cuentaLinkedIn ? this.accounts?.linkedin(cuentaLinkedIn) : this.notifier;
          if (!n) throw new Error("Falta la conexión LinkedIn seleccionada.");
          if (!s.redesVideo && !ctx.dry && n.config.linkedin?.mode === "webhook") throw new Error("Selecciona una conexión de LinkedIn por API para publicar desde el bot.");
          const img = interpolate(s.image ?? "", ctx).trim();
          const vid = interpolate(s.video ?? "", ctx).trim();
          const rawImages = Array.isArray(s.images) ? s.images.map(f => interpolate(f, ctx)) : parseMaybe(interpolate(s.images ?? "", ctx));
          if (s.images && !Array.isArray(rawImages)) throw new Error("LinkedIn requiere una lista de archivos para «images».");
          const images = Array.isArray(rawImages) ? rawImages.map(f => String(f).trim()).filter(Boolean).map(f => expandPath(f, this.env(bot))) : [];
          if (images.length && (img || vid || s.redesVideo) || images.length > 20) throw new Error("LinkedIn admite hasta 20 imágenes en una tarjeta de LinkedIn cuando se usa solo «images».");
          const carga={message:msg,images:images.length ? images : undefined,image:img?expandPath(img,this.env(bot)):undefined,video:vid?expandPath(vid,this.env(bot)):undefined,videoTitle:interpolate(s.videoTitle??"",ctx).trim()||undefined,...(cuentaLinkedIn ? {cuentaLinkedIn} : {}),autor:n.config.linkedin?.author,webhookHuella:huellaWebhook(n.config.linkedin?.url),subtitulos:undefined as string|undefined};
          const medios:MedioPublicacion[]=[];if(carga.video)medios.push({campo:"video",archivo:carga.video,tipo:"video"});else if(carga.image)medios.push({campo:"image",archivo:carga.image,tipo:"imagen"});
          for (const [i, archivo] of images.entries()) medios.push({ campo: `images.${i}`, archivo, tipo: "imagen" });
          if(carga.video&&/\.mp4$/i.test(carga.video)){const sub=carga.video.replace(/\.mp4$/i,".srt");if(fs.existsSync(sub)&&fs.statSync(sub).isFile()&&fs.statSync(sub).size>0){carga.subtitulos=sub;medios.push({campo:"subtitulos",archivo:sub,tipo:"subtitulos",texto:await fs.promises.readFile(sub,"utf8")});}}
          if(s.redesVideo){
            const r=await this.publicarVideoElegido(bot,s,ctx,carga,medios);
            if(s.saveAs)ctx.steps[s.saveAs]=r;
            return r;
          }
          // Cadencia (src/cadencia.ts): LinkedIn con cupos, o con revisión humana en un bot que publicaría sin revisión, espera su cupo y tu aprobación.
          if(!ctx.envioManual&&!ctx.dry){const cola=await this.linkedinACupos(bot,s,ctx,msg,carga,medios,cuentaLinkedIn);if(cola){if(s.saveAs)ctx.steps[s.saveAs]=cola;return cola;}}
          const r = await this.publicarRevisado(bot,step,ctx,{red:"LinkedIn",destino:n.config.linkedin?.nombre||n.config.linkedin?.author||"Canal LinkedIn",texto:msg,titulo:carga.videoTitle,carga,medios,...(cuentaLinkedIn?{cuentaId:cuentaLinkedIn,cuentaNombre:n.config.linkedin?.nombre||cuentaLinkedIn}:{}),...this.marcaDe(bot)},c=>this.notificadorRevisado(c).linkedinPublish(String(c.message),{image:c.image?String(c.image):undefined,images:Array.isArray(c.images)?c.images.map(String):undefined,video:c.video?String(c.video):undefined,videoTitle:c.videoTitle?String(c.videoTitle):undefined,log:l=>this.out.appendLine(`  [linkedin] ${l}`)}));
          this.out.appendLine(`  [linkedin] ${r.mensaje}`);
          const out = { id: r.id, url: r.url ?? "", mensaje: r.mensaje };
          if (s.saveAs) ctx.steps[s.saveAs] = out;
          return out;
        }
        if (s.channel === "whatsapp" || s.channel === "email") {
          if (!this.notifier) throw new Error("Canales de aviso no disponibles");
          const to = interpolate(s.to ?? "", ctx).trim();
          if (!to) throw new Error(`"${s.title}": falta a quién avisar (revisa las entradas del bot)`);
          const done = s.channel === "whatsapp" ? await this.notifier.whatsapp(to, `${bot.name}: ${msg}`) : await this.notifier.email(to, interpolate(s.subject ?? `Aviso de ${bot.name}`, ctx), msg);
          this.out.appendLine(`  [aviso] ${done}`);
          return done;
        }
        ({ info: vscode.window.showInformationMessage, warn: vscode.window.showWarningMessage, error: vscode.window.showErrorMessage })[s.level ?? "info"](`${bot.name}: ${msg}`);
        return msg;
      }
    }
  }

  // ---------------------------------------------------------------- 2026-11-28: ciclo de correcciones del juez por pieza
  /** «Devolver al juez» / «Enviar ajustes del juez» desde la ficha: un clic = una vuelta (cicloJuez.ts); lanzada, en cola, duplicada, rechazada o respaldo. */
  async pedirCorreccion(p: Omit<PedidoCorreccion, "n">): Promise<RespuestaCorreccion> {
    await this.publicacionesReady; await this.ciclosReady;
    const r = this.ciclos.resumen(p.botId, p.runId);
    if (!r.siguiente) return { estado: "rechazada", motivo: r.bloqueo ?? "No quedan correcciones." };
    return this.corrector.pedir({ ...p, n: r.siguiente });
  }
  /** Marca archivada o pieza de otra marca: corta antes de contar o gastar. */
  private bloqueoCorreccion(botId: string, runId: string): string | undefined {
    const bot = this.store.bot(botId); if (!bot) return "No encuentro el bot de esta pieza.";
    const archivada = this.marcaArchivada(bot); if (archivada) return `La marca «${archivada}» está archivada: no se corrige la pieza (gastaría IA sin poder publicar).`;
    const registro = this.publicaciones.lista().find(x => x.botId === botId && x.runId === runId && (x.marcaId || x.marcaNombre));
    return registro ? this.conflictoDeMarcaPieza(bot, registro) : undefined;
  }
  /** Punto de control desde el que se retoma la pieza: el último que dejó (cada relanzada deja uno nuevo) o el de la corrida original. */
  private puntoDePieza(botId: string, runId: string): Promise<PuntoControl | undefined> { return leerPunto(this.storageDir, botId, this.ciclos.ver(botId, runId)?.puntoId ?? runId); }
  /** undefined = se puede retomar; si no, por qué (el respaldo deja la nota pendiente por bot). */
  private async motivoNoRetomable(botId: string, runId: string): Promise<string | undefined> {
    const punto = await this.puntoDePieza(botId, runId);
    if (!punto) return "No quedó el punto de control de esa corrida (caducó o se borró).";
    const r = await this.planRetomar(botId, punto.id);
    if (!r.plan || r.plan.tipo !== "ok") return r.error ?? r.plan?.mensaje ?? "La plantilla cambió desde esa corrida.";
    const carpeta = this.ciclos.ver(botId, runId)?.carpeta;
    const esEditorial = !!carpeta && fs.existsSync(path.join(carpeta, "plan.json")) && fs.existsSync(path.join(carpeta, "salida-editorial.json"));   // la línea editorial retoma desde su plan
    const faltan = esEditorial ? [] : carpeta ? ["biblia.json", "animatic-guion.json", "montaje-previo.json"].filter(f => !fs.existsSync(path.join(carpeta, f))) : ["la carpeta de la corrida"];
    return faltan.length ? `Se borraron artefactos de la corrida (${faltan.join(", ")}).` : undefined;
  }
  /** Retoma la corrida de la pieza desde su tarjeta de producción con la vuelta pedida; resuelve cuando la corrida termina. */
  private async lanzarCorreccion(p: PedidoCorreccion & { aceptar?: boolean }): Promise<void> {
    if (this.running.has(p.botId)) throw new Error("El bot empezó otra corrida antes de la corrección: queda interrumpida y se puede volver a pedir.");
    if (!p.aceptar) await this.descartarDeCupos(p.botId, p.runId, "El juez corrige esta pieza: sale la versión corregida, no la observada.");
    const punto = await this.puntoDePieza(p.botId, p.runId);
    const r = punto && await this.planRetomar(p.botId, punto.id);
    if (!punto || !r?.punto || !r.plan || r.plan.tipo !== "ok") throw new Error(r?.error ?? r?.plan?.mensaje ?? "No quedó el punto de control de esa corrida.");
    const rs = restaurar(r.punto, r.plan), kind = (typeof r.punto.trigger.type === "string" ? r.punto.trigger.type : "manual") as TriggerKind;
    await this.run(p.botId, { type: kind, resume: { desde: r.plan.desde, steps: rs.steps, last: rs.last, frames: rs.frames, paralelo: rs.paralelo, trigger: rs.trigger, puntoId: punto.id,
      correccion: { n: p.n, origen: p.origen, texto: p.texto, runIdPieza: p.runId, ...(p.aceptar ? { aceptar: true } : {}) } } }, r.punto.flowId);
  }
  /** «Aceptar y publicar igual»: la persona decide publicar la pieza con las observaciones abiertas. El flujo sigue y cada canal queda pendiente de aprobación por canal, sea cual sea el modo del bot (nada sale solo). */
  async aceptarYPublicar(botId: string, runId: string): Promise<string> {
    await this.publicacionesReady; await this.ciclosReady;
    const bl = this.bloqueoCorreccion(botId, runId); if (bl) throw new Error(bl);
    if (this.running.has(botId)) throw new Error("El bot está corriendo: espera a que termine para continuar esta pieza.");
    const no = await this.motivoNoRetomable(botId, runId); if (no) throw new Error(`No puedo continuar esta pieza: ${no} Usa «Correr el bot ahora».`);
    await this.lanzarCorreccion({ botId, runId, n: 0, origen: "persona", texto: "", aceptar: true });
    return "Pieza aceptada con las observaciones del juez: el flujo siguió y cada canal queda pendiente de tu aprobación, sea cual sea el modo del bot.";
  }
  /** «Rechazar» una pieza que agotó sus correcciones: no se publica nada y el contador queda cerrado. */
  async rechazarPiezaJuez(botId: string, runId: string): Promise<void> {
    await this.publicacionesReady; await this.ciclosReady;
    await this.publicaciones.descartarAjustes(botId, runId);
    await this.ciclos.cerrar(botId, runId, "rechazada", this.ciclos.ver(botId, runId)?.fallas ?? []);
    await this.descartarDeCupos(botId, runId, "Rechazada por ti con las observaciones del juez: no se publica.");
  }
  /** H1 (Homura): la pieza rechazada, devuelta al juez o que quedó «necesita tu revisión» sale de la cola de cupos; la versión corregida entra como pieza nueva. */
  async descartarDeCupos(botId: string, runId: string, motivo: string): Promise<number> {
    if (!this.cupos) return 0;
    await this.cuposReady;
    const n = await this.cupos.descartarPieza(botId, runId, motivo);
    if (n) this.out.appendLine(`[cadencia] ${this.store.bot(botId)?.name ?? botId}: ${n} pieza(s) salen de la cola de cupos: ${motivo}`);
    return n;
  }
  /** La tarjeta de producción en modo «aceptar»: devuelve lo que dejó la corrida, marcado listo por decisión de la persona; el juez NO aprobó (sin `montajeJuzgado`). */
  private async aceptarPieza(bot: Bot, s: DirectorStep, ctx: Ctx): Promise<unknown> {
    const carpeta = this.ciclos.ver(bot.id, ctx.publicacionRunId ?? "manual")?.carpeta;
    const deDisco = (): Record<string, unknown> | undefined => { try { return carpeta ? JSON.parse(fs.readFileSync(path.join(carpeta, "pieza-salida.json"), "utf8")) : undefined; } catch { return undefined; } };
    const guardado = s.saveAs ? ctx.steps[s.saveAs] as Record<string, unknown> | undefined : undefined;
    const previo = guardado && typeof guardado.video === "string" ? guardado : deDisco();
    if (!previo || typeof previo.video !== "string") throw new Error("No encontré lo que dejó la producción de esta pieza: córrela de nuevo.");
    const runId = ctx.publicacionRunId ?? "manual";
    await this.ciclos.cerrar(bot.id, runId, "aceptada", this.ciclos.ver(bot.id, runId)?.fallas ?? []);
    const out = { ...previo, ok: true, listoRevision: true, aceptadaPorPersona: true, motivoRevision: "", observacionesAceptadas: previo.motivoRevision ?? "" };
    delete ctx.montajeJuzgado; ctx.revisionPorCanal = true;
    if (s.saveAs) ctx.steps[s.saveAs] = out;
    this.out.appendLine(`  [produccion] ${bot.name}: la persona aceptó la pieza con las observaciones del juez; cada red queda en revisión.`);
    return out;
  }

  /** Recupera un montaje del buzón de ajustes y vuelve a juzgar la edición visual elegida. */
  async revisarEdicionVisual(archivo: string, texto: string) {
    await this.publicacionesReady; await this.ciclosReady;
    const dir = path.dirname(archivo);
    const datos = JSON.parse(await fs.promises.readFile(path.join(dir, "produccion.json"), "utf8"));
    const nombre = typeof datos.video === "string" ? path.basename(datos.video) : "";
    const original = path.join(dir, /^video(?:-v\d+)?\.mp4$/i.test(nombre) ? nombre : "video.mp4");
    const previo = await huellaMontaje(original);
    const observada = this.publicaciones.lista().find(p => p.estado === "ajustes" && p.medios.some(m => m.tipo === "video" && m.hash === previo));
    if (!observada) throw Error("Este episodio no tiene un montaje observado en Publicaciones.");
    const bot = this.store.bot(observada.botId), tpl = bot && this.tplOf(bot);
    const principal = tpl && flowsOf(tpl).find(f => f.id === "principal");
    const director = principal?.steps.find(s => s.kind === "director" && s.serie === "homura-noticias") as DirectorStep | undefined;
    const destino = principal?.steps.find(s => s.kind === "notify" && s.redesVideo) as NotifyStep | undefined;
    const reparto = principal?.steps.find(s => s.kind === "logic" && s.op === "paralelo" && s.title === "Publicar en redes");
    const tarjetasPlantilla = reparto ? ramasDe(reparto).map(r => principal!.steps.find(s => s.id === r.desde)).filter((s): s is NotifyStep | ConnStep => s?.kind === "notify" || s?.kind === "conn") : [];
    const tarjetas = tarjetasPlantilla.filter(s => !destinoApagado(bot && this.destinosDe(bot), redDeTarjeta(s)));
    if (!bot || !tpl || !director || (!destino?.redesVideo && !tarjetasPlantilla.length) || !this.notifier) throw Error("Falta la plantilla de producción o el destino de Homura.");
    // la pieza observada se preparó para UNA marca: si el bot cambió de marca (o la marca se archivó) el corte no sale con las cuentas de la marca de hoy, ni se gasta juez
    const archivada = this.marcaArchivada(bot); if (archivada) throw Error(`La marca «${archivada}» está archivada: no se evalúa ni se publica la edición (gastaría IA sin poder publicar).`);
    const conflicto = this.conflictoDeMarcaPieza(bot, observada); if (conflicto) throw Error(conflicto);
    if (bot.publicacion !== "juez") throw Error("Activa «Publicar videos aprobados por el juez» en el bot antes de enviar la edición.");
    const tiempos = datos.metricasFinales?.movimiento?.escenas?.map((e: {dur:number}) => e.dur);
    if (!Array.isArray(tiempos) || !tiempos.length || !datos.audio?.musica || !datos.audio?.voces?.length || datos.escenas?.some((e:{ok:boolean; respaldo:boolean}) => !e.ok || e.respaldo)) throw Error("Faltan pistas o escenas de producción. Retoma el episodio desde el director.");
    await verificarAudioEdicion(original, archivo);
    await comprobarMovimientoEdicion(archivo, tiempos);
    const ctx: Ctx = { higgs: { clips: 0, usd: 0 }, vars: await this.store.resolveVars(bot,tpl), steps:{}, trigger:{}, dry:false, attended:true, stack:["principal"], publicacionRunId:observada.runId, tplId:tpl.id};
    const {trip} = this.tripulacionDirector(bot, director, ctx);
    const crit = trip.tripulacion.critico, id = crit?.conexion || director.engine || bot.engine;
    const vision = this.visionJuezFinal(bot,id,crit?.modelo,ctx);
    const pendientes = this.publicaciones.lista().filter(p => p.botId === bot.id && p.runId === observada.runId && p.stepId === observada.stepId && p.estado === "ajustes");
    const anteriores = (Array.isArray(datos.dictamenes) ? datos.dictamenes : []) as import("./produccion/juezMontaje").Dictamen[];
    const ultimoConEdiciones = anteriores.filter(d => d.estado === "editar").at(-1);
    const notasEdicion = this.publicaciones.notasPendientes(bot.id);
    const observaciones = [...new Set([
      ...(ultimoConEdiciones?.hallazgos ?? []).filter(h => h.aplica).map(h => `Escena ${h.escena}: ${h.edicion}`),
      ...pendientes.flatMap(p => p.motivo ? [p.motivo] : []),
      ...notasEdicion.notas.map(t => `Pedido de la persona: ${t}`),
    ])];
    if (notasEdicion.idsNotas.length) await this.publicaciones.marcarNotasLeidas(notasEdicion.idsNotas, observada.runId);
    const acta = await juzgarMontaje(archivo, tiempos, observaciones, vision, anteriores.filter(d => d.estado === "editar").map(d => d.sha256));
    // el corte de la persona también cierra o actualiza el contador de la pieza (cicloJuez.ts): una vuelta interrumpida ya no se reintenta gratis
    await this.ciclosReady;
    const quedan = acta.estado === "apto" ? [] : acta.hallazgos.filter(h => h.aplica).map(h => fallaDeHallazgo(h)), ciclo = this.ciclos.ver(bot.id, observada.runId);
    await this.ciclos.cerrarPorEdicion(bot.id, observada.runId, acta.estado === "apto" ? "limpia" : ciclo && ciclo.usadas >= ciclo.max ? "necesita-revision" : "corrigiendo", quedan);
    if (acta.estado !== "apto") {
      const motivo = acta.motivo || acta.hallazgos.filter(h=>h.aplica).map(h=>`Escena ${h.escena}: ${h.edicion}`).join(" ");
      await this.publicaciones.mostrarAjustes({botId:bot.id,bot:bot.name,runId:observada.runId,stepId:observada.stepId,tarjeta:observada.tarjeta,titulo:observada.titulo},archivo,motivo);
      return "Pendiente de edición o evidencia. " + motivo;
    }
    ctx.montajeJuzgado = {archivo, sha256:acta.sha256, visual:acta.revision === "visual"};
    if (tarjetasPlantilla.length && !tarjetas.length) {
      for (const p of pendientes) await this.publicaciones.resolverAjuste(p.id, acta.sha256);
      return "Corte aprobado. Este bot tiene todos sus destinos apagados: no se envió a ninguna red.";
    }
    if (tarjetas.length) {
      const resultados = await Promise.allSettled(tarjetas.map(s => {
        const tarjeta = s.kind === "conn" ? {...s, video:archivo, titulo:observada.titulo, texto} : {...s, video:archivo, videoTitle:observada.titulo, message:texto};
        return this.exec(bot, tarjeta, {...ctx, steps:{}});
      }));
      for (const p of pendientes) await this.publicaciones.resolverAjuste(p.id, acta.sha256);
      const bandeja = this.publicaciones.lista().filter(p => p.botId === bot.id && p.runId === observada.runId);
      const destinos = tarjetas.map(s => {
        const registro = bandeja.filter(p => p.stepId === ["principal", s.id].join("/")).at(-1);
        return { nombre:registro?.red ?? s.title, publicada:registro?.estado === "publicada" && registro.medios.some(m => m.hash === acta.sha256) };
      });
      const pendientesEnvio = destinos.filter(d => !d.publicada).map(d => d.nombre);
      const resumen = `Corte aprobado. Publicadas ${destinos.length - pendientesEnvio.length} de ${destinos.length}.` +
        (pendientesEnvio.length ? ` Revisa en Publicaciones: ${pendientesEnvio.join(", ")}.` : "");
      return resumen + " " + JSON.stringify(resultados.map((r,i) => ({tarjeta:tarjetas[i].title, ...(r.status==="fulfilled"?{resultado:r.value}:{motivo:String(r.reason?.message ?? r.reason)})})));
    }
    if (!destino?.redesVideo) throw Error("Falta el destino editorial.");
    const redes = {...destino.redesVideo, instagram:texto, tiktok:texto, ...(destino.redesVideo.threads !== undefined ? {threads:texto} : {}), ...(destino.redesVideo.youtube !== undefined ? {youtube:texto} : {})};
    const cuentaLI = this.store.gruposCuentas.find(g => g.id === bot.grupoCuentas)?.cuentas.linkedin;
    const canalLI = cuentaLI ? this.accounts?.linkedin(cuentaLI).config.linkedin : undefined;
    const resultado = await this.publicarVideoElegido(bot,{...destino,redesVideo:redes},ctx,{video:archivo,message:texto,videoTitle:observada.titulo,...(cuentaLI ? {cuentaLinkedIn:cuentaLI,autor:canalLI?.author,webhookHuella:huellaWebhook(canalLI?.url)} : {})},[{campo:"video",archivo,tipo:"video"}]);
    for (const p of pendientes) await this.publicaciones.resolverAjuste(p.id, acta.sha256);
    return "Corte aprobado. " + JSON.stringify(resultado);
  }

  private manuales?: Set<string>;
  /**
   * Publica UNA pieza en UNA red a mano, aunque la corrida ya terminó. La persona ya confirmó en el cuadro del IDE; aquí se vuelven a
   * comprobar la red apagada y el doble envío, y se reutiliza la tarjeta de destino de la plantilla del bot (cuenta, página, privacidad).
   */
  async publicarEnRed(pubId: string, red: RedVideo, o: { /** 0.37.13 «Publicar de nuevo»: la persona pidió un segundo envío (ya confirmado en el IDE). */ duplicar?: boolean } = {}): Promise<string> {
    await this.publicacionesReady;
    return this.enviarPiezaEnRed(this.publicaciones.lista().find(p => p.id === pubId), red, o.duplicar ? { duplicar: true } : {});
  }
  /**
   * El MISMO envío de «Publicar en una red» para una pieza de la bandeja o una pieza que esperaba su cupo (src/runner/cadencia.ts): todas las
   * guardias (conflicto de marca, marca archivada, red apagada, doble envío, envío incierto) se aplican igual.
   */
  async enviarPiezaEnRed(pieza: Pick<import("../publicaciones").Publicacion, "botId" | "runId" | "medios" | "estado" | "texto" | "titulo" | "marcaId" | "marcaNombre"> & Partial<Pick<import("../publicaciones").Publicacion, "textos" | "destinos" | "atribucionMusica">> | undefined, red: RedVideo, o: { sinEnlace?: boolean; /** Quién la hace salir (una pieza de la cola: persona, modo automático o el bot). Sin dato: la persona (envío a mano). */ origen?: OrigenEnvio; /** 0.37.13 «Publicar de nuevo»: salta SOLO la guardia de doble envío (lo publicado no cuenta); todas las demás guardias siguen. */ duplicar?: boolean } = {}): Promise<string> {
    await this.publicacionesReady;
    const nombre = NOMBRES_REDES_VIDEO[red];
    if (!nombre) throw new Error("Esa red no existe.");
    // medio principal: el video; una lámina (imagen) solo sale por una tarjeta de LinkedIn suelta de la plantilla (abajo)
    const medio = pieza?.medios.find(m => m.tipo === "video" && m.hash) ?? pieza?.medios.find(m => m.tipo === "imagen" && m.hash);
    // B1: un post de LinkedIn de solo texto que esperaba su cupo trae la huella de su texto (src/runner/cadencia.ts); sale por la tarjeta de LinkedIn suelta
    const huellaTexto = !medio && red === "linkedin" && !pieza?.medios.length ? (pieza as { hash?: string } | undefined)?.hash : undefined;
    const video = medio ?? (huellaTexto ? { campo: "", archivo: "", tipo: "texto" as const, hash: huellaTexto } : undefined);
    // 0.37.7: una pieza en «ajustes» (el juez dejó observaciones) también sale tal como está por esta vía: el juez aconseja y la persona decide (confirmó en el cuadro del IDE).
    if (!pieza || !video || pieza.estado === "sin-conexion") throw new Error("No encontré un video para publicar en esa pieza.");
    const esImagen = video.tipo === "imagen", esTexto = video.tipo === "texto";
    const huellaPieza = huellaImagenes(pieza.medios) ?? video.hash!;
    const bot = this.store.bot(pieza.botId), tpl = bot && this.tplOf(bot);
    if (!bot || !tpl) throw new Error("No encuentro el bot ni la plantilla de esta publicación.");
    // Una pieza preparada para la marca A no sale con las cuentas de la marca B a la que se movió el bot: se corta antes de cualquier envío.
    const conflicto = this.conflictoDeMarcaPieza(bot, pieza);
    if (conflicto) throw new Error(conflicto);
    this.exigirMarcaActiva(bot);
    if (destinoApagado(this.destinosDe(bot), red)) throw new Error(`${nombre} está apagada para este bot o para todos. Enciéndela antes de publicar.`);
    // Doble envío = bot + red + huella + cuenta: con marca, solo cuentan los registros de sus cuentas en esa red (y los viejos sin cuenta).
    const cuentas = this.cuentasDelBotEnRed(bot, red);
    if (!o.duplicar && this.publicaciones.yaPublicada(bot.id, red, huellaPieza, cuentas)) throw new Error(`Esta pieza ya se publicó en ${nombre}. No se envía dos veces.`);
    const mismas = esTexto ? [] : this.publicaciones.lista().filter(p => p.botId === bot.id && coincideMedio(p.medios, huellaPieza) && mismaCuenta(p, cuentas));
    // con «Publicar de nuevo», lo ya publicado (o su marca de eliminado) no frena; un envío en curso o de resultado incierto SÍ (estadoDeRed sobre el resto)
    const estado = estadoDeRed(o.duplicar ? mismas.filter(p => p.estado !== "publicada") : mismas, red);
    if (!estado.puedePublicar) throw new Error(estado.motivo ?? `No se puede publicar ahora en ${nombre}.`);
    const clave = [bot.id, huellaPieza, red, cuentas.join("|") || "*"].join(":");
    const enCurso = this.manuales ??= new Set<string>();
    if (enCurso.has(clave)) throw new Error("Ya se está enviando esta pieza a esa red.");
    // El texto editado en la ficha para este canal manda; si no, el de la revisión o la plantilla.
    const texto0 = o.sinEnlace ? textoDeCanal(pieza, red, mismas) : this.textoConDestino(bot, red, textoDeCanal(pieza, red, mismas));
    // atribución de la música (CC BY): del registro de la pieza o, si no, del archivo junto al video; idempotente. Sin espacio en el canal NO se recorta: no se envía sin ella y se dice por qué
    const atr = conAtribucion(texto0, pieza.atribucionMusica || (video.archivo ? lineaDeAtribucionDeVideo(video.archivo) : ""), LIMITE_TEXTO_RED[red], nombre);
    if (atr.aviso) throw new Error(atr.aviso);
    const texto = atr.texto;
    const titulo = pieza.titulo ?? "";
    let objetivo: { flow: string; paso: Step } | undefined, destino: { flow: string; paso: NotifyStep } | undefined;
    for (const fl of flowsOf(tpl)) for (const s of fl.steps) {
      if (!objetivo && redDeTarjeta(s) === red) objetivo = { flow: fl.id, paso: s };
      if (!destino && s.kind === "notify" && s.redesVideo) destino = { flow: fl.id, paso: s };
    }
    const origen = esImagen || esTexto ? (objetivo?.paso.kind === "notify" ? objetivo : undefined) : objetivo ?? destino;
    if (!origen) throw new Error(esImagen ? `La plantilla de este bot no tiene una tarjeta de ${nombre} para publicar imágenes.` : `La plantilla de este bot no tiene un destino de ${nombre}. Agrégalo a la plantilla para publicar desde aquí.`);
    enCurso.add(clave);
    try {
      const ctx: Ctx = { higgs: { clips: 0, usd: 0 }, vars: await this.store.resolveVars(bot, tpl), steps: {}, trigger: {}, dry: false, attended: true, stack: [origen.flow, "manual"], publicacionRunId: pieza.runId, tplId: tpl.id, envioManual: { red }, ...(o.origen ? { origenEnvio: o.origen } : {}), ...(o.duplicar ? { duplicar: true } : {}) };
      const s = origen.paso;
      const imagenes = esImagen ? pieza.medios.filter(m => m.tipo === "imagen") : [];
      for (const m of imagenes) if (!m.hash || await hashArchivoPublicacion(m.archivo) !== m.hash) throw new Error("Una imagen cambió desde que se preparó la publicación.");
      const rutasImagen = imagenes.map(m => m.archivo);
      const tarjeta = esImagen || esTexto ? { ...s, image: rutasImagen.length === 1 ? rutasImagen[0] : "", images: rutasImagen.length > 1 ? rutasImagen : undefined, video: "", videoTitle: "", message: texto }
        : objetivo
        ? (s.kind === "conn" ? { ...s, video: video.archivo, titulo, texto } : { ...s, video: video.archivo, videoTitle: titulo, message: texto })
        : { ...s, video: video.archivo, videoTitle: titulo, message: texto, redesVideo: { ...(s as NotifyStep).redesVideo!, ...(red === "linkedin" || (["instagram", "tiktok"].includes(red) && !pieza.textos?.[red]) ? {} : { [red]: texto }) } };
      const r = await this.exec(bot, tarjeta as Step, ctx) as { omitida?: boolean; motivo?: string; resultados?: { red: string; estado: string; motivo?: string }[] } | undefined;
      if (r?.omitida) throw new Error(r.motivo ?? `${nombre} está apagada.`);
      const fallo = r?.resultados?.find(x => x.estado !== "publicada");
      if (fallo) throw new Error(fallo.estado === "falta-conexion" ? `Falta la conexión de ${nombre}. ${fallo.motivo ?? ""}`.trim() : fallo.motivo ?? `No se pudo publicar en ${nombre}.`);
      for (const m of mismas) if (m.estado === "pendiente" && !m.retomable && (m.red === nombre || m.redElegida === red)) await this.publicaciones.cerrarSinPunto(m.id, `Se publicó igual en ${nombre} por «Publicar en una red»: esta revisión no tenía punto de control.`).catch(() => undefined);
      return `Publicada en ${nombre}.`;
    } finally { enCurso.delete(clave); }
  }

  /** Nombre de la marca (grupo de cuentas) del bot, tal como se escribe: lo usan la lámina y la tarjeta de cierre del video. */
  nombreMarcaBot(bot: Bot): string | undefined {
    const g = (this.store.bot(bot.id) ?? bot).grupoCuentas;
    return g ? this.store.gruposCuentas?.find(x => x.id === g)?.nombre?.trim() || undefined : undefined;
  }
  /** Motivo si la pieza se preparó para otra marca que la actual del bot (undefined = sin conflicto). */
  conflictoDeMarcaPieza(bot: Bot, pieza: Pick<import("../publicaciones").Publicacion, "marcaId" | "marcaNombre">): string | undefined {
    const actual = (this.store.bot(bot.id) ?? bot).grupoCuentas;
    return conflictoDeMarca(pieza, actual ? this.store.gruposCuentas?.find(g => g.id === actual) : undefined);
  }
  /** Lo que el cuadro de confirmación de «Publicar en una red» debe mostrar: el MISMO texto y la MISMA cuenta que usará el envío (`publicarEnRed`). */
  datosEnvioManual(pieza: import("../publicaciones").Publicacion, red: RedVideo, canal?: CanalListo): { texto: string; cuenta?: string; /** La atribución de la música no cabe en este canal: se muestra en la revisión y el envío se detiene. */ aviso?: string } {
    const bot = this.store.bot(pieza.botId), hash = huellaImagenes(pieza.medios) ?? pieza.medios.find(m => m.tipo === "video" && m.hash)?.hash ?? pieza.medios.find(m => m.tipo === "imagen" && m.hash)?.hash;
    const cuentas = bot ? this.cuentasDelBotEnRed(bot, red) : [];
    const mismas = bot && hash ? this.publicaciones.lista().filter(p => p.botId === bot.id && coincideMedio(p.medios, hash) && mismaCuenta(p, cuentas)) : [];
    const base = bot ? this.textoConDestino(bot, red, textoDeCanal(pieza, red, mismas)) : textoDeCanal(pieza, red, mismas);
    const vid = pieza.medios.find(m => m.tipo === "video")?.archivo, atr = conAtribucion(base, pieza.atribucionMusica || (vid ? lineaDeAtribucionDeVideo(vid) : ""), LIMITE_TEXTO_RED[red], NOMBRES_REDES_VIDEO[red]);
    return { texto: atr.texto, cuenta: canal?.cuenta, ...(atr.aviso ? { aviso: atr.aviso } : {}) };
  }

  // ---------------------------------------------------------------- cadencia por canal (src/cadencia.ts · src/runner/cadencia.ts)
  /** Texto con el enlace de destino medible del bot (UTM), solo donde el canal admite enlaces en el texto y si aún no lo trae. */
  private textoConDestino(bot: Bot, red: RedVideo, texto: string): string {
    const actual = this.store.bot(bot.id) ?? bot;
    return conEnlaceDestino(texto, red, actual.cadencia?.destino, actual.name);
  }
  /** Saca de `destinos` las redes que esperan cupo o aprobación y las deja en la cola de cupos. Devuelve lo que quedó en cola. */
  private async desviarACupos(bot: Bot, s: NotifyStep, ctx: Ctx, destinos: DestinoVideo[], carga: { video?: string; videoTitle?: string }, medios: MedioPublicacion[], sinRevision: boolean) {
    const actual = this.store.bot(bot.id) ?? bot;
    const enCola: Array<{ red: string; estado: "en-cola" | "omitida"; motivo?: string; requierePersona?: boolean }> = [];
    const aparta = (red: RedVideo) => sinRevision ? canalEnCola(actual, red) : horasDe(actual.cadencia, red).length > 0;
    if (!destinos.some(d => aparta(d.id))) return enCola;
    if (!this.cupos) throw new Error("La cola de cupos no está disponible: no se publica sin ella.");
    await this.cuposReady;
    const porJuez = !!ctx.montajeJuzgado && ctx.montajeJuzgado.archivo === carga.video && modoPublicacion(actual.publicacion) === "juez";
    const stepId = [...(ctx.stack ?? []), s.id, ...(ctx.lap ?? [])].join("/");
    for (let i = destinos.length - 1; i >= 0; i--) {
      const d = destinos[i]; if (!aparta(d.id)) continue;
      destinos.splice(i, 1);
      // H2: «Aceptar y publicar igual» = cada canal espera tu aprobación. La puerta del modo automático (puertaAuto) es lo único que levanta esa aprobación.
      const auto = (!!ctx.revisionPorCanal || requierePersona(actual, d.id, porJuez)) && await this.puertaAuto(actual, d.id, ctx, carga.video);
      const persona = !auto && (!!ctx.revisionPorCanal || requierePersona(actual, d.id, porJuez));
      const r = await this.cupos.guardarEnEspera({ botId: bot.id, bot: bot.name, runId: ctx.publicacionRunId ?? "manual", stepId, tarjeta: s.title || s.id, red: d.id, titulo: carga.videoTitle, texto: d.texto, ...(carga.video && lineaDeAtribucionDeVideo(carga.video) ? { atribucionMusica: lineaDeAtribucionDeVideo(carga.video) } : {}),
        medios: medios.filter(m => m.tipo !== "imagen").map(m => m.tipo === "video" && ctx.montajeJuzgado?.archivo === m.archivo ? { ...m, hash: ctx.montajeJuzgado!.sha256 } : m),
        requierePersona: persona, ...(persona ? {} : { aprobadaPor: auto ? "auto" as const : porJuez ? "juez" as const : "directo" as const }), ...this.marcaDe(actual), ...(d.cuentaId ? { cuentaId: d.cuentaId } : {}), tope: topeEnEspera(actual.cadencia) });
      enCola.unshift({ red: NOMBRES_REDES_VIDEO[d.id], estado: r.pieza ? "en-cola" : "omitida", ...(r.motivo ? { motivo: r.motivo } : {}), requierePersona: persona });
      if (r.nueva && persona) this.avisarAprobacion(actual, d.id);
      this.out.appendLine(`  [cadencia] ${bot.name} · ${NOMBRES_REDES_VIDEO[d.id]}: ${r.pieza ? persona ? "espera tu aprobación y su cupo" : auto ? "modo automático: espera su cupo sin tu aprobación" : "espera su cupo" : r.motivo}`);
    }
    return enCola;
  }
  /** Tarjeta de LinkedIn suelta (post con imagen o video, p. ej. las láminas de lunita): si el canal va a la cola de cupos, la pieza espera ahí. */
  private async linkedinACupos(bot: Bot, s: NotifyStep, ctx: Ctx, msg: string, carga: { image?: string; video?: string; videoTitle?: string }, medios: MedioPublicacion[], cuentaLinkedIn?: string) {
    const actual = this.store.bot(bot.id) ?? bot;
    const sinRevision = modoPublicacion(actual.publicacion) !== "revision" && s.revisionObligatoria !== true;
    if (!(sinRevision ? canalEnCola(actual, "linkedin") : horasDe(actual.cadencia, "linkedin").length > 0)) return undefined;
    if (!this.cupos) throw new Error("La cola de cupos no está disponible: no se publica sin ella.");
    await this.cuposReady;
    this.exigirMarcaActiva(actual);
    // una tarjeta con «revisión obligatoria» (la de lunita) exige tu aprobación aunque el canal tenga otro modo en la cadencia
    const pide = !!ctx.revisionPorCanal || s.revisionObligatoria === true || requierePersona(actual, "linkedin", false);
    const auto = pide && await this.puertaAuto(actual, "linkedin", ctx, carga.video);
    const persona = pide && !auto;
    const titulo = carga.videoTitle || msg.split(String.fromCharCode(10)).map(x => x.trim()).find(Boolean)?.slice(0, 90);
    const r = await this.cupos.guardarEnEspera({ botId: bot.id, bot: bot.name, runId: ctx.publicacionRunId ?? "manual", stepId: [...(ctx.stack ?? []), s.id, ...(ctx.lap ?? [])].join("/"), tarjeta: s.title || s.id, red: "linkedin", titulo,
      texto: this.textoConDestino(actual, "linkedin", msg), medios, requierePersona: persona, ...(persona ? {} : { aprobadaPor: auto ? "auto" as const : "directo" as const }), ...this.marcaDe(actual), ...(cuentaLinkedIn ? { cuentaId: cuentaLinkedIn } : {}), tope: topeEnEspera(actual.cadencia) });
    this.out.appendLine(`  [cadencia] ${bot.name} · LinkedIn: ${r.pieza ? persona ? "espera tu aprobación y su cupo" : "espera su cupo" : r.motivo}`);
    if (r.nueva && persona) this.avisarAprobacion(actual, "linkedin");
    return { enCola: [{ red: "LinkedIn", estado: r.pieza ? "en-cola" : "omitida", ...(r.motivo ? { motivo: r.motivo } : {}), requierePersona: persona }] };
  }
  /** H3 (Homura): UN aviso del IDE cuando entra una pieza que necesita tu aprobación, con el cupo al que apunta. */
  private avisarAprobacion(bot: Bot, red: RedVideo) {
    const c = proximoCupo(this.botsCadencia(), bot.id, red, Date.now(), this.cupos.estado.cupos);
    const msg = `${bot.name} dejó una pieza para ${NOMBRES_REDES_VIDEO[red]}: ${c ? `apruébala antes de las ${c.hasta}${c.manana ? " de mañana" : ""} (cupo de las ${c.hora}).` : "apruébala en Publicaciones → Por autorizar."}`;
    if (this.deps.avisoCupo) this.deps.avisoCupo(msg); else void vscode.window.showInformationMessage?.(msg);
  }
  private avisadosAuto?: Set<string>;
  /**
   * LA PUERTA DEL MODO AUTOMÁTICO (2026-11-28, decisión explícita del autor, por bot y canal): la ÚNICA que levanta la revisión humana de un canal
   * (`revisionHumana`, el modo revisión de la cadencia, `requierePersona`, la revisión obligatoria de la tarjeta). Solo dice «sí» si el canal está en automático
   * (src/confianza.ts, `decisionAuto`) y el juez aprobó ESTE video sin observaciones y con revisión visual, sin agotar vueltas ni «aceptar con observaciones».
   * Si el canal está en automático pero la pieza no cumple, la pieza espera al autor y se le avisa UNA vez por pieza y canal. El envío real sigue aplicando marca
   * activa, destinos apagados, destinos del bot, cupos y cuentas de la marca: esta puerta no salta ninguna de esas guardias.
   */
  private async puertaAuto(bot: Bot, red: RedVideo, ctx: Ctx, video?: string): Promise<boolean> {
    if (ctx.envioManual || ctx.dry || !this.confianza) return false;
    await this.confianzaReady;
    const runId = ctx.publicacionRunId ?? "manual", mj = ctx.montajeJuzgado;
    const aprobo = !!mj && !!video && mj.archivo === video;
    const r = await this.confianza.decision(bot.id, red, { aprobo, visual: aprobo && mj!.visual === true, observaciones: 0, agotada: this.ciclos?.ver(bot.id, runId)?.estado === "necesita-revision", aceptadaPorPersona: !!ctx.revisionPorCanal });
    if (!r.auto) return false;
    const clave = [bot.id, runId, red, r.publicaSolo ? "ok" : "no"].join("|"), nombre = NOMBRES_REDES_VIDEO[red];
    const vistos = this.avisadosAuto ??= new Set<string>();
    if (vistos.has(clave)) return r.publicaSolo;
    vistos.add(clave);
    if (r.publicaSolo) {
      this.out.appendLine(`  [confianza] ${bot.name} · ${nombre}: modo automático (activado con racha ${r.auto.racha}); el juez aprobó con revisión visual y sin observaciones: sale sin tu revisión.`);
      void this.confianza.auditar({ botId: bot.id, red, accion: "auto-publicada", por: "modo automático", racha: r.auto.racha, pieza: runId }).catch(() => undefined);
      return true;
    }
    const msg = `${bot.name} · ${nombre} está en automático, pero esta pieza espera tu aprobación: ${r.motivo}. Revísala en Publicaciones → Por autorizar.`;
    this.out.appendLine(`  [confianza] ${msg}`);
    void this.confianza.auditar({ botId: bot.id, red, accion: "auto-retenida", por: "modo automático", motivo: r.motivo, pieza: runId }).catch(() => undefined);
    if (this.deps.avisoCupo) this.deps.avisoCupo(msg); else void vscode.window.showWarningMessage?.(msg);
    return false;
  }
  /** Canal con revisión humana propia y sin cadencia (LinkedIn de un bot por juez): su pieza queda pendiente en la bandeja, nunca sale sola ni va a la cola de cupos. */
  private revisionHumana(bot: Bot, nombreRed: string): boolean {
    const red = (Object.keys(NOMBRES_REDES_VIDEO) as RedVideo[]).find(k => NOMBRES_REDES_VIDEO[k] === nombreRed);
    return !!red && !canalEnCola(bot, red) && revisionHumanaDeCanal(bot, red);
  }
  /** Cuenta de destino del bot en una red (para repartir cupos entre bots que publican en la MISMA cuenta). */
  private cuentaDestino(bot: Bot, red: RedVideo): string | undefined {
    const grupo = bot.grupoCuentas ? this.store.gruposCuentas?.find(g => g.id === bot.grupoCuentas) : undefined;
    if (red === "linkedin") return this.identidadLinkedin(bot);
    return grupo ? cuentasDeMarcaEnRed(grupo, red)[0] : undefined;
  }
  /**
   * La identidad REAL del LinkedIn del bot. Mismo autor/URN = mismo perfil aunque sean cuentas distintas en Conexiones;
   * si no se conoce el autor, el id de la cuenta de la marca; sin nada, undefined (rige la etiqueta «compartida» como respaldo).
   */
  identidadLinkedin(bot: Bot): string | undefined {
    // SOLO con marca. Un bot sin marca resolvía el autor global del notificador (el perfil de lunita y Homura) y pasaba por «misma cuenta»:
    // así Lia, Nieve, bruno y «muestra de audio» quedaron con la cadencia de LinkedIn. Sin marca no comparte cuenta a efectos de cadencia.
    const grupo = this.grupoDe(bot); if (!grupo) return undefined;
    const id = grupo.cuentas.linkedin;
    let autor: string | undefined;
    try { autor = (id ? this.accounts?.linkedin(id).config.linkedin?.author : undefined) || undefined; } catch { autor = undefined; }
    return autor ? `autor:${autor}` : id ? `cuenta:${id}` : undefined;
  }
  /** La marca (grupo de cuentas) del bot, si existe. */
  private grupoDe(bot: Bot) { return bot.grupoCuentas ? this.store.gruposCuentas?.find(g => g.id === bot.grupoCuentas) : undefined; }
  private botsCadencia() {
    return (this.store.bots ?? []).filter(b => b.cadencia).map(b => ({ id: b.id, name: b.name, cadencia: b.cadencia, publicacion: b.publicacion, archivada: this.marcaArchivada(b), ...(this.grupoDe(b) ? {} : { sinMarca: true }),
      cuentas: Object.fromEntries((["linkedin", "instagram", "tiktok", "threads", "youtube", "facebook"] as RedVideo[]).map(r => [r, this.cuentaDestino(b, r)]).filter(([, c]) => c)) as Partial<Record<RedVideo, string>> }));
  }
  /** Freno de la producción por horario: solo si TODO lo que el bot produciría va a la cola de cupos y el tope en espera está lleno. */
  private frenoCadencia(bot: Bot): string | undefined {
    if (!bot.cadencia) return undefined;
    const tpl = this.tplOf(bot); if (!tpl) return undefined;
    const apagados = this.destinosDe(bot);
    const redes = redesDePlantilla(flowsOf(tpl).flatMap(f => f.steps)).filter(r => !destinoApagado(apagados, r));
    if (!redes.length || redes.some(r => !canalEnCola(bot, r))) return undefined;
    return this.cupos.frenaProduccion(bot);
  }
  /**
   * «Pradera: archivar publicaciones y partir de cero»: respalda en `destino` (carpeta nueva o vacía) el registro de la bandeja, el contador del juez y
   * las carpetas de cada pieza; deja lápidas para que ninguna otra ventana lo resucite. No toca bots, marcas, cuentas, plantillas, cola de cupos ni memoria de temas.
   */
  async archivarPublicaciones(destino: string): Promise<{ destino: string; piezas: number; contadores: number; carpetas: number; archivos: number }> {
    if (!path.isAbsolute(destino)) throw new Error("Elige una carpeta con ruta completa.");
    const dir = path.join(this.storageDir, "publicaciones"), dest = path.resolve(destino);
    const rel = path.relative(dir, dest);
    if (rel === "" || !rel.startsWith("..") && !path.isAbsolute(rel)) throw new Error("El respaldo no puede quedar dentro de la carpeta de publicaciones.");
    const previos = await fs.promises.readdir(dest).catch(() => [] as string[]);
    if (previos.length) throw new Error(`La carpeta ${dest} ya tiene archivos: elige una nueva o vacía.`);
    await Promise.all([this.publicacionesReady, this.ciclosReady]);
    await fs.promises.mkdir(dest, { recursive: true });
    const guardar = (nombre: string) => async (items: unknown[]) => { await fs.promises.writeFile(path.join(dest, nombre), JSON.stringify(items, null, 1)); };
    const piezas = await this.publicaciones.archivarTodo(guardar("publicaciones.json"));
    const contadores = await this.ciclos.archivarTodo(guardar("ciclos-juez.json"));
    const entradas = (await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [])).map(e => ({ nombre: e.name, carpeta: e.isDirectory() }));
    const plan = planArchivarPublicaciones(entradas, dest);
    for (const c of plan.carpetas) await moverArchivo(path.join(dir, c), path.join(dest, "bandeja", c));
    for (const f of plan.archivos) await moverArchivo(path.join(dir, f), path.join(dest, f));
    this.out.appendLine(`[publicaciones] Archivadas ${piezas.length} piezas, ${contadores.length} contadores del juez y ${plan.carpetas.length} carpetas en ${dest}. La bandeja queda vacía.`);
    this._onPublicaciones.fire();
    return { destino: dest, piezas: piezas.length, contadores: contadores.length, carpetas: plan.carpetas.length, archivos: plan.archivos.length };
  }
  /**
   * una orden externa corre EXACTAMENTE como «Ejecutar bot ahora» (`pradera.runBot`: `run(id, {type:"manual"})`, mismas guardas y modo de publicación).
   * Devuelve lo que dejó: la ejecución (por su id), la pieza de la bandeja o de la cola de cupos y la carpeta de la corrida.
   */
  async correrOrden(botId: string, flujo: string | undefined, runId: string): Promise<CorridaOrden> {
    const bot = this.store.bot(botId);
    if (!bot) return { corrio: false, motivoNoCorrio: "El bot ya no existe." };
    const archivada = this.marcaArchivada(bot);
    if (archivada) return { corrio: false, motivoNoCorrio: `La marca «${archivada}» está archivada: el bot no corre.` };
    { const ocupado = await this.motivoOcupado(botId); if (ocupado) return { corrio: false, motivoNoCorrio: `El bot ya estaba corriendo ${ocupado}.` }; }
    this.esperaOrden.set(runId, {});
    let espera: { rec?: RunRecord; noCorrio?: string };
    try { await this.run(botId, { type: "manual", runId }, flujo); }
    finally { espera = this.esperaOrden.get(runId) ?? {}; this.esperaOrden.delete(runId); }
    const rec = espera.rec;
    if (!rec) return { corrio: false, motivoNoCorrio: espera.noCorrio ?? "No corrió y el motor no dejó motivo: revisa la salida «Pradera»." };
    const pub = rec.publicacionPendiente ?? this.publicaciones.lista().filter(p => p.botId === botId && p.runId === runId).at(-1)?.id;
    const enCola = this.cupos.estado.espera.filter(p => p.botId === botId && p.runId === runId).at(-1)?.id;
    const carpeta = this.ciclos.ver(botId, runId)?.carpeta;
    const sinPieza = rec.ok && !(pub ?? enCola) ? motivoSinPieza(rec) : undefined;
    return { corrio: true, runId, ok: rec.ok, ...(rec.error ? { error: rec.error } : {}), ...(rec.ajusteEditorial ? { ajusteEditorial: rec.ajusteEditorial } : {}), ...(rec.publicacionPendiente ? { publicacionPendiente: rec.publicacionPendiente } : {}),
      ...(pub ?? enCola ? { pieza: pub ?? enCola } : {}), ...(carpeta ? { carpeta } : {}), ...(sinPieza ? { sinPieza } : {}) };
  }
  /** Una vuelta del publicador de cupos (cada minuto). `ahora` lo pasan los unitarios. */
  async tickCadencia(ahora = new Date()): Promise<void> {
    await Promise.all([this.publicacionesReady, this.cuposReady]);
    const bots = this.botsCadencia().map(x => { const b = this.store.bot(x.id)!, tpl = this.tplOf(b), grupo = this.grupoDe(b);
      // cuentas de la marca activa por red; sin marca (o archivada) la cola nunca lanza su producción (motivoNoProducir)
      const cuentasMarca = grupo && !x.archivada ? Object.fromEntries((Object.keys(NOMBRES_REDES_VIDEO) as RedVideo[]).map(r => [r, cuentasDeMarcaEnRed(grupo, r)[0]]).filter(([, c]) => c)) as Partial<Record<RedVideo, string>> : undefined;
      return { ...x, ...(cuentasMarca ? { cuentasMarca } : {}), tarjetaPara: tpl ? redesDePlantilla(flowsOf(tpl).flatMap(f => f.steps)) : [], conHorario: !!b.schedule || !!this.tplOf(b) && flowsOf(this.tplOf(b)!).some(f => (f.steps[0] as TriggerStep | undefined)?.trigger === "cron" && !!(f.steps[0] as TriggerStep).cron) }; });
    if (!bots.length) return;
    await this.cupos.tick({ ahora, bots,
      canalListo: async (botId, red) => { const b = this.store.bot(botId); if (!b) return { listo: false, motivo: "El bot ya no existe." }; const c = (await this.canalesDeBot(b))[red]; return { listo: c.listo, motivo: c.motivo }; },
      enviar: (p: PiezaEnEspera, red) => this.enviarEsperada(p, red),
      producir: botId => this.run(botId, { type: "cron" }),
      aviso: m => this.out.appendLine(m) });
  }
  /** El envío real de una pieza que esperaba (cupo o publicación inmediata aprobada por ti): mismas guardias que «Publicar en una red»; devuelve el enlace si lo hay. */
  private async enviarEsperada(p: PiezaEnEspera, red: RedVideo): Promise<string> {
        const msg = await this.enviarPiezaEnRed({ ...p, estado: "pendiente", textos: { [red]: p.texto } }, red, { sinEnlace: !!p.textoEditado, origen: p.aprobadaPor === "auto" ? "auto" : p.aprobadaPor === "persona" ? "persona" : "bot" });
        const hecha = this.publicaciones.lista().filter(x => x.botId === p.botId && x.estado === "publicada" && (x.redElegida === red || x.red === NOMBRES_REDES_VIDEO[red]) && coincideMedio(x.medios, p.hash)).at(-1);
        const enlace = hecha ? enlacePublicacion(hecha) : undefined;
        return enlace ? `${msg} ${enlace}` : msg;
  }
  /** ¿Esta pieza en espera ya no tiene cupo (su bot no tiene cadencia en ese canal; quedó en la cola en 0.36.24)? */
  piezaSinCupo(id: string): PiezaEnEspera | undefined {
    const p = this.cupos.estado.espera.find(x => x.id === id), b = p && this.store.bot(p.botId);
    return p && !(b && canalEnCola(b, p.red)) ? p : undefined;
  }
  /** Publica YA una pieza sin cupo que la persona aprobó (el panel ya mostró la confirmación del IDE). Una sola vez. */
  async publicarEsperaAhora(id: string, texto?: string): Promise<string> {
    await Promise.all([this.publicacionesReady, this.cuposReady]);
    if (!this.piezaSinCupo(id)) throw new Error("Esta pieza tiene cupo: al aprobarla sale en su próximo cupo.");
    return this.cupos.enviarAhora(id, texto, p => this.enviarEsperada(p, p.red));
  }
  /** La pieza de esta corrida que espera su cupo en esa red (la ficha la publica a mano por aquí: consume su lugar en la cola). */
  piezaEnColaDe(botId: string, runId: string, red: RedVideo): PiezaEnEspera | undefined {
    return this.cupos?.estado.espera.find(x => x.botId === botId && x.runId === runId && x.red === red && x.estado === "espera");
  }
  /** H4: «Publicar en …» desde la ficha de una pieza que esperaba su cupo: sale ahora (tú confirmaste en el IDE) y deja de esperar; el cupo queda para otra. */
  async publicarDesdeFicha(botId: string, runId: string, red: RedVideo): Promise<string | undefined> {
    await Promise.all([this.publicacionesReady, this.cuposReady]);
    const p = this.piezaEnColaDe(botId, runId, red); if (!p) return undefined;
    return this.cupos.enviarAhora(p.id, undefined, q => this.enviarEsperada(q, red));
  }
  /** Pantalla única: el próximo cupo de cada pieza en espera (por id de la cola): «Espera tu aprobación · cupo 08:30» (src/publicacionesUnificada.ts). */
  cuposParaFicha(ahora = Date.now()): Record<string, CuandoCupo> {
    const out: Record<string, CuandoCupo> = {};
    if (!this.cupos) return out;
    const e = this.cupos.estado, bots = this.botsCadencia();
    for (const p of e.espera) { if (p.estado !== "espera") continue; const c = proximoCupo(bots, p.botId, p.red, ahora, e.cupos); if (c) out[p.id] = c; }
    return out;
  }
  /** Cupos de hoy y piezas en espera para Publicaciones: el panel une las piezas a la bandeja (src/publicacionesUnificada.ts) y les pone la URI de su medio. */
  async agendaCadencia(ahora = new Date()): Promise<AgendaVista & { piezas: PiezaEnEspera[] }> {
    await this.cuposReady;
    const e = this.cupos.estado;
    const bots = this.botsCadencia();
    // las piezas que quedaron en la cola sin cupo (0.36.24) se ven como «esperando tu aprobación»; al aprobarlas se publican con confirmación
    const espera = e.espera.map(p => { const b = this.store.bot(p.botId); return b && canalEnCola(b, p.red) ? p : { ...p, sinCupo: true }; });
    return { ...agendaDeHoy({ ahora, bots, cupos: e.cupos, espera }), piezas: espera.filter(p => p.estado === "espera" || p.estado === "fallida") };
  }
  /**
   * Los seis canales de un bot con la MISMA regla que aplica el envío (`canalesListos`): sus cuentas (las de su marca), la tarjeta de destino de su plantilla
   * ya interpolada y el estado de LinkedIn del notificador. La ficha y el cuadro de confirmación leen esto; nada se calcula aparte.
   */
  async canalesDeBot(bot: Bot): Promise<Record<RedVideo, CanalListo<CuentaCanal>>> {
    const actual = this.store.bot(bot.id) ?? bot, tpl = this.tplOf(actual);
    const grupo = actual.grupoCuentas ? this.store.gruposCuentas?.find(g => g.id === actual.grupoCuentas) : undefined;
    const cuentas = (await this.accounts?.list()) ?? [];
    let tarjeta: import("../canalListo").TarjetaCanal | undefined;
    const destino = tpl ? flowsOf(tpl).flatMap(f => f.steps).find((x): x is NotifyStep => x.kind === "notify" && !!x.redesVideo) : undefined;
    if (destino?.redesVideo && tpl) {
      const ctx = { vars: await this.store.resolveVars(actual, tpl), steps: {}, trigger: {} } as Ctx, r = destino.redesVideo, i = (v?: string) => interpolate(v ?? "", ctx).trim();
      tarjeta = { cuentaInstagram: i(r.cuentaInstagram), paginaInstagram: i(r.paginaInstagram), cuentaThreads: i(r.cuentaThreads), cuentaTiktok: i(r.cuentaTiktok), cuentaYoutube: i(r.cuentaYoutube), cuentaFacebook: i(r.cuentaFacebook), paginaFacebook: i(r.paginaFacebook), videoUrl: i(r.videoUrl), privacidadTiktok: i(r.privacidadTiktok) };
    }
    return canalesListos({ marca: grupo, cuentas, tarjeta, linkedin: this.linkedinDeCanal(grupo) });
  }
  /** LinkedIn del bot para `canalListo`: el de la cuenta de su marca; sin marca, el del notificador. `null` = sin conexión. La ficha (`canalesDeBot`) y el envío (`publicarVideoElegido`) usan ESTA función. */
  private linkedinDeCanal(grupo?: import("../gruposCuentas").GrupoCuentas): import("../canalListo").LinkedinCanal | null {
    try {
      const id = grupo?.cuentas.linkedin;
      return grupo ? (id ? this.accounts?.linkedin(id).config.linkedin ?? null : null) : this.notifier?.config.linkedin ?? null;
    } catch { return null; }
  }
  /** Las cuentas de la marca del bot en esa red (vacío = bot sin marca o marca sin cuenta en esa red: rige la red entera). */
  cuentasDelBotEnRed(bot: Bot, red: RedVideo): string[] {
    const grupo = bot.grupoCuentas ? this.store.gruposCuentas?.find(g => g.id === bot.grupoCuentas) : undefined;
    return grupo ? cuentasDeMarcaEnRed(grupo, red) : [];
  }
  /** Marca (grupo de cuentas) del bot para el registro: solo id y nombre. */
  /** Una marca archivada no publica: se corta antes de preparar o enviar nada. */
  private exigirMarcaActiva(bot: Bot): void {
    const grupo = bot.grupoCuentas ? this.store.gruposCuentas?.find(g => g.id === bot.grupoCuentas) : undefined;
    if (grupo && !puedePublicar(grupo)) throw new Error("La marca «" + grupo.nombre + "» está archivada y no publica. Restáurala en Marcas o cambia la marca del bot.");
  }
  private marcaDe(bot: Bot): Pick<BorradorPublicacion, "marcaId" | "marcaNombre"> {
    const grupo = bot.grupoCuentas ? this.store.gruposCuentas?.find(g => g.id === bot.grupoCuentas) : undefined;
    return grupo ? { marcaId: grupo.id, marcaNombre: grupo.nombre } : {};
  }
  /** La cuenta que nombra una tarjeta, por id o por nombre visible; si no la encuentro, el texto tal cual (y no calzará con la marca). */
  private async idDeCuenta(ref: string, servicio: string): Promise<string> {
    return this.accounts?.get?.(ref)?.id ?? (await this.accounts?.list())?.find(a => a.name === ref && a.service === servicio)?.id ?? ref;
  }

  /** Redes apagadas para este bot: sus casillas de «Destinos activos» más el ajuste global, leídos en el momento del envío. */
  private destinosDe(bot: Bot) {
    return destinosEfectivos((this.store.bot(bot.id) ?? bot).destinos, vscode.workspace.getConfiguration("pradera").get("publicaciones.destinosApagados", []));
  }

  private visionJuezFinal(bot:Bot, id:string, modelo:string|undefined, ctx:Ctx): VisionCritico {
    return this.motorConVision(bot, id, modelo, "produccion-critico", ctx, "juez del montaje");
  }
  /**
   * el motor que MIRA para el juez y el crítico. La conexión pedida si recibe imágenes; si no, la primera de Conexiones que sí (el modelo pedido solo
   * vale para la conexión pedida). Sin ninguna: `ve:false` con «Sin revisión visual: …» (la pieza queda marcada así, nunca «sin observaciones»).
   * Cada llamada deja en la salida «Pradera» su costo (USD o tokens si el motor los informa, imágenes, peso y tiempo) y cuenta en el gasto de la tarjeta.
   */
  private motorConVision(bot: Bot, preferida: string, modelo: string | undefined, skill: string, ctx: Ctx, funcion: string): VisionCritico {
    const todas = (this.conns as unknown as { all?: Connection[] }).all ?? [preferida].map(id => this.conns.get?.(id)).filter((c): c is Connection => !!c);
    const e = elegirMotorVision(todas, preferida);
    if ("ninguna" in e) { this.out.appendLine(`  [vision] ${funcion}: ${e.ninguna}`); return { ve: false, motivo: e.ninguna }; }
    const c = e.conexion, mod = c.id === preferida ? modelo : undefined, nombre = mod || c.name || c.id;
    if (e.reemplazo) this.out.appendLine(`  [vision] ${funcion}: ${e.reemplazo}.`);
    return { ve: true, nombre, llamar: async (system, prompt, imagen) => {
      const imgs = imagenesDe(imagen), bytes = imgs.reduce((n, f) => n + (fs.existsSync(f) ? fs.statSync(f).size : 0), 0), t0 = Date.now();
      let rr: Awaited<ReturnType<FlowRunner["llmCall"]>>;
      if (e.modo === "leer") {
        const dir = path.dirname(imgs[0]), nombres = imgs.map(f => path.relative(dir, f).replaceAll(path.sep, "/"));
        rr = await this.llmCall(bot, c.id, `${prompt}\n\n${nombres.length > 1 ? `Las imágenes son los archivos ${nombres.map(n => `«${n}»`).join(", ")}` : `La imagen es el archivo «${nombres[0]}»`} de tu carpeta de trabajo: ábrelos con la herramienta Read y míralos antes de responder.`,
          { system, skillsIds: skillsDeDirector(skill), cwd: dir, cwdPedido: true, perfil: { permitidas: ["Read"] }, timeoutMs: 240_000, ...(mod ? { model: mod } : {}) });
      } else rr = await this.llmCall(bot, c.id, prompt, { system, imagenAdjunta: imgs, timeoutMs: 240_000, ...(mod ? { model: mod } : {}) });
      this.anotarLlm(ctx, this.singleTrace(rr, prompt, system));
      this.out.appendLine(`  [vision] ${funcion} · ${nombre} (${e.modo}): ${costoDeLlamada(rr as never, Date.now() - t0, imgs.length, bytes)}`);
      return rr.text;
    } };
  }

  private notificadorRevisado(c: Record<string, unknown>) {
    const n = c.cuentaLinkedIn ? this.accounts?.linkedin(String(c.cuentaLinkedIn)) : this.notifier;
    // La carga guardada lleva la huella de la URL del webhook (nunca la URL: puede traer un token); los registros viejos con `webhook` se siguen leyendo.
    if (!n || c.autor && n.config.linkedin?.author !== c.autor || c.webhook && n.config.linkedin?.url !== c.webhook || c.webhookHuella && huellaWebhook(n.config.linkedin?.url) !== c.webhookHuella) throw new Error("La cuenta de LinkedIn cambió. Revisa el destino antes de publicar.");
    return n;
  }

  private async publicarVideoElegido(bot:Bot,s:NotifyStep,ctx:Ctx,carga:{message:string;video?:string;videoTitle?:string;autor?:string;cuentaLinkedIn?:string},medios:MedioPublicacion[]){
    if(!carga.video||!s.redesVideo)throw new Error("La revisión para redes requiere un video local.");
    if(ctx.dry)return {simulado:true};
    const grupo = bot.grupoCuentas ? this.store.gruposCuentas.find(g => g.id === bot.grupoCuentas) : undefined;
    if (bot.grupoCuentas && !grupo) throw new Error("Selecciona una marca disponible en la configuración del bot.");
    if (grupo) {
      const id = grupo.cuentas.linkedin;
      if (carga.cuentaLinkedIn && carga.cuentaLinkedIn !== id) throw new Error("La marca cambió de cuenta de LinkedIn durante esta ejecución.");
      carga.cuentaLinkedIn = id;
      // Aislamiento entre marcas: la tarjeta no puede nombrar la cuenta de otra marca en ninguna de sus redes (Facebook incluido).
      const pedidas: [string, string | undefined][] = [["instagram", s.redesVideo.cuentaInstagram], ["threads", s.redesVideo.cuentaThreads], ["tiktok", s.redesVideo.cuentaTiktok], ["youtube", s.redesVideo.cuentaYoutube], ["facebook", s.redesVideo.cuentaFacebook]];
      for (const [red, ref] of pedidas) { const pedida = interpolate(ref ?? "", ctx).trim(); if (pedida) verificarCuentaDeMarca(grupo, red, await this.idDeCuenta(pedida, red === "facebook" ? "meta" : red), s.title || s.id); }
    }
    const r = grupo ? {...s.redesVideo, cuentaInstagram:grupo.cuentas.instagram ?? grupo.cuentas.meta ?? "", cuentaThreads:grupo.cuentas.threads ?? "", cuentaTiktok:grupo.cuentas.tiktok ?? "", cuentaYoutube:grupo.cuentas.youtube ?? ""} : s.redesVideo;
    const account=interpolate(r.cuentaInstagram??"",ctx).trim(), pagina=interpolate(r.paginaInstagram??"",ctx).trim();
    const cuenta=account?this.accounts?.get(account):undefined;
    const meta=cuenta?.service==="meta"?cuenta:undefined;
    const canal=this.linkedinDeCanal(grupo);       // la misma lectura que la ficha (canalesDeBot); la guarda de «la cuenta cambió» corre al ENVIAR (notificadorRevisado)
    const youtubeId=interpolate(r.cuentaYoutube??"",ctx).trim();
    const cuentas=await this.accounts?.list()??[];
    const videoUrl=interpolate(r.videoUrl??"",ctx).trim();
    const cuentaFb=interpolate(r.cuentaFacebook??"",ctx).trim()||(grupo?.cuentas.meta??""), paginaFacebook=interpolate(r.paginaFacebook??"",ctx).trim()||pagina;
    const privacidadTiktok=interpolate(r.privacidadTiktok??"",ctx).trim();
    // UNA regla de canal listo (src/canalListo.ts), la misma de la ficha: el envío no acepta nada que la ficha no marque «Listo».
    const canales=canalesListos({marca:grupo,cuentas,linkedin:canal??null,tarjeta:{cuentaInstagram:account,paginaInstagram:pagina,cuentaThreads:interpolate(r.cuentaThreads??"",ctx).trim(),cuentaTiktok:interpolate(r.cuentaTiktok??"",ctx).trim(),cuentaYoutube:youtubeId,cuentaFacebook:interpolate(s.redesVideo.cuentaFacebook??"",ctx).trim(),paginaFacebook,videoUrl,privacidadTiktok}});
    const listaDe=(red:RedVideo)=>canales[red].listo?canales[red].cuentaRef:undefined;
    const instagram=canales.instagram.via==="instagram"?listaDe("instagram"):undefined;
    const threads=listaDe("threads"), tiktok=listaDe("tiktok"), youtube=listaDe("youtube"), facebook=listaDe("facebook");
    const privacidadYoutube=r.privacidadYoutube??"public";
    const linkedinListo = canales.linkedin.listo;
    const cta=(a?:{id:string;name:string;fields?:Record<string,string|undefined>})=>a?{cuentaId:a.id,cuentaNombre:a.fields?.channelName||a.name}:{};
    const destinos:DestinoVideo[]=[
      {id:"linkedin",destino:linkedinListo?canal?.nombre||canal?.author||canales.linkedin.cuenta||"LinkedIn":"LinkedIn · falta conexión API",texto:carga.message,manual:false,...(carga.cuentaLinkedIn?{cuentaId:carga.cuentaLinkedIn,cuentaNombre:canal?.nombre||carga.cuentaLinkedIn}:{})},
      {id:"instagram",destino:instagram?`${instagram.name} · @${instagram.fields.username||instagram.fields.userId} · Instagram`:meta&&pagina?`${meta.name} · página ${pagina}`:"Instagram · revisar conexión API y entrega del MP4",texto:interpolate(r.instagram,ctx),manual:false,...cta(instagram??(pagina?meta:undefined))},
      {id:"tiktok",destino:tiktok?`${tiktok.name} · @${tiktok.fields.username} · ${privacidadTiktok} · comentarios ${r.comentariosTiktok?"sí":"no"}, duetos ${r.duetosTiktok?"sí":"no"}, Stitch ${r.stitchTiktok?"sí":"no"}`:"TikTok · revisar conexión API y privacidad",texto:interpolate(r.tiktok,ctx),manual:false,...cta(tiktok)},
    ];
    if(r.threads!==undefined)destinos.push({id:"threads",destino:threads?`${threads.name} · @${threads.fields.username||threads.fields.userId} · Threads`:"Threads · revisar conexión API y entrega del MP4",texto:interpolate(r.threads,ctx),manual:false,...cta(threads)});
    if(r.facebook!==undefined)destinos.push({id:"facebook",destino:facebook?`${facebook.name} · página ${paginaFacebook||"predeterminada"} · Reel de Facebook`:"Facebook · revisar la cuenta Meta y su página",texto:interpolate(r.facebook,ctx),manual:false,...cta(facebook)});
    if(r.youtube!==undefined)destinos.push({id:"youtube",destino:`${youtube?youtube.fields.channelName||youtube.name:"YouTube · falta autorizar el canal"} · ${privacidadYoutube==="public"?"Público":privacidadYoutube==="private"?"Privado":"No listado"}`,texto:interpolate(r.youtube,ctx),manual:false,...cta(youtube)});
    { const apagados = this.destinosDe(bot);
      for (let i = destinos.length - 1; i >= 0; i--) if (destinoApagado(apagados, destinos[i].id) || ctx.envioManual && destinos[i].id !== ctx.envioManual.red) destinos.splice(i, 1);
      if (!destinos.length) { this.out.appendLine(`  [publicaciones] ${bot.name} tiene todos sus destinos apagados: «${s.title || s.id}» no se envía`); return { omitida: true, motivo: "Todos los destinos de este bot están apagados." }; } }
    // atribución de la música (licencias que la exigen): se suma al texto de CADA canal desde el archivo junto al video; sin duplicar y sin efecto si no hay
    const videoPub = String(carga.video ?? ""), atribucionMusica = videoPub ? lineaDeAtribucionDeVideo(videoPub) : "";
    for (const d of destinos) { const r = conAtribucion(this.textoConDestino(bot, d.id, d.texto), atribucionMusica, LIMITE_TEXTO_RED[d.id], NOMBRES_REDES_VIDEO[d.id]); d.texto = r.texto; if (r.aviso) this.out.appendLine(`  [musica] ${r.aviso}`); }
    const borrador = {
      ...this.marcaDe(bot),
      red:"Elegir red",destino:destinos.map(d=>NOMBRES_REDES_VIDEO[d.id]).join(" · "),texto:conAtribucion(String(carga.message ?? ""),atribucionMusica).texto,...(atribucionMusica?{atribucionMusica}:{}),titulo:carga.videoTitle,destinos,medios,
      carga:{video:carga.video,videoTitle:carga.videoTitle,subtitulos:medios.find(m=>m.tipo==="subtitulos")?.archivo,autor:carga.autor,...(carga.cuentaLinkedIn?{cuentaLinkedIn:carga.cuentaLinkedIn}:{}),cuentaInstagram:instagram?.id??(pagina?meta?.id:undefined),paginaInstagram:meta?pagina:undefined,instagramDirecto:!!instagram,cuentaFacebook:facebook?.id,paginaFacebook:facebook?paginaFacebook:undefined,cuentaYoutube:youtube?.id,canalYoutube:youtube?.fields.channelId,cuentaThreads:threads?.id,cuentaTiktok:tiktok?.id,videoUrl,...(grupo?.cuentas.s3 ? {s3:grupo.cuentas.s3} : {}),cuentasRevisadas:Object.fromEntries([instagram,threads,tiktok].flatMap(a=>a?[[a.service,{userId:a.fields.userId,username:a.fields.username}]]:[])),privacidadYoutube,paraNinos:r.paraNinos??false,privacidadTiktok,comentariosTiktok:r.comentariosTiktok??false,duetosTiktok:r.duetosTiktok??false,stitchTiktok:r.stitchTiktok??false},
    };
    const enviar = async (c: Record<string, unknown>, red?: RedVideo, anterior?: unknown) => {
      const d=destinos.find(x=>x.id===red);
      if(!d)throw new Error("Falta la red aprobada.");
      if(d.id==="linkedin" && !linkedinListo) throw new Error("Autoriza la cuenta LinkedIn del bot para publicar por API.");
      if(d.id==="linkedin")return this.notificadorRevisado(c).linkedinPublish(d.texto,{video:String(c.video),videoTitle:c.videoTitle?String(c.videoTitle):undefined,log:l=>this.out.appendLine(`  [linkedin] ${l}`)});
      const cuentaRed=c[{youtube:"cuentaYoutube",instagram:"cuentaInstagram",threads:"cuentaThreads",tiktok:"cuentaTiktok",facebook:"cuentaFacebook"}[d.id]];
      if(!cuentaRed) throw new Error("Revisa la conexión API de " + NOMBRES_REDES_VIDEO[d.id] + " y sus datos de publicación.");
      const op=d.id==="youtube"?"youtube.publicar":d.id==="facebook"?"facebook.reel":d.id==="instagram"?(c.instagramDirecto?"instagram.publicar_directo":"instagram.publicar"):`${d.id}.publicar`;
      const pedido={id:s.id,kind:"conn",title:s.title,op,account:String(cuentaRed),cuentaRevision:(c.cuentasRevisadas as Record<string,unknown>|undefined)?.[d.id],canalRevisado:c.canalYoutube,titulo:String(c.videoTitle??""),texto:d.texto,video:String(c.video),videoUrl:c.videoUrl,s3:c.s3,pagina:d.id==="facebook"?c.paginaFacebook:c.paginaInstagram,tipo:"reel",privacidad:d.id==="youtube"?c.privacidadYoutube:c.privacidadTiktok,paraNinos:c.paraNinos,comments_enabled:c.comentariosTiktok,duet_enabled:c.duetosTiktok,stitch_enabled:c.stitchTiktok,generadoIA:true};
      return runConn(cargaParaContinuar(pedido,anterior) as unknown as ConnStep,{accounts:this.accounts!,expand:p=>p,log:l=>this.out.appendLine(l),cancelled:()=>this.cancelled.has(bot.id)});
    };
    const aprobado = ctx.montajeJuzgado?.archivo === carga.video ? ctx.montajeJuzgado : undefined;
    if (aprobado) { const video = medios.find(m => m.tipo === "video"); if (video) video.hash = aprobado.sha256; }
    const modo = modoPublicacion((this.store.bot(bot.id) ?? bot).publicacion);
    const envioJuzgado = modo === "juez" && !!aprobado && (ctx.stack?.[0] === "principal" || r.envioDirecto === true);
    // «Aceptar y publicar igual» (ctx.revisionPorCanal): cada canal queda pendiente de aprobación SIEMPRE, también en modo «directo»; solo el clic de la persona en una red (envioManual) envía sin cola
    const envioDirecto = !!ctx.envioManual || !ctx.revisionPorCanal && (envioJuzgado || r.envioDirecto === true && (ctx.attended === true || !!aprobado)
      && s.revisionObligatoria === false && modo === "directo");
    this.exigirMarcaActiva(bot);
    // Cadencia (src/cadencia.ts): un canal con cupos no sale ahora (espera su cupo); uno con revisión humana propia (LinkedIn por defecto) tampoco sale en un envío
    // sin revisión (juez/directo): espera tu aprobación. Sin envío directo, la revisión de la pieza ya es humana y solo se apartan los canales con cupos.
    const enCola = ctx.envioManual ? [] : await this.desviarACupos(bot, s, ctx, destinos, carga, medios, envioDirecto);
    if (enCola.length) { if (!destinos.length) return { enCola }; borrador.destino = destinos.map(d => NOMBRES_REDES_VIDEO[d.id]).join(" · "); }
    // Modo automático por canal (puertaAuto): en un bot que publica con tu revisión, los canales en automático cuya pieza aprobó el juez (sin observaciones,
    // con revisión visual) salen ya, uno por uno, por el mismo envío de abajo; los demás quedan en tu revisión como siempre.
    let porCanal = destinos;
    if (!envioDirecto) {
      const auto: DestinoVideo[] = [];
      for (const d of destinos) if (await this.puertaAuto(this.store.bot(bot.id) ?? bot, d.id, ctx, carga.video)) auto.push(d);
      if (!auto.length) return this.publicarRevisado(bot, s, ctx, borrador, enviar);
      const resto = destinos.filter(d => !auto.includes(d));
      if (resto.length) {
        const r = await this.enviarPorCanal(bot, s, ctx, borrador, auto, canales, aprobado, enviar);
        this.out.appendLine(`  [publicaciones] modo automático: ${r.resultados.map(x => `${x.red} ${x.estado}`).join(" · ")}; ${resto.map(d => NOMBRES_REDES_VIDEO[d.id]).join(", ")} queda${resto.length === 1 ? "" : "n"} en tu revisión`);
        return this.publicarRevisado(bot, s, ctx, { ...borrador, destinos: resto, destino: resto.map(d => NOMBRES_REDES_VIDEO[d.id]).join(" · ") }, enviar);
      }
      porCanal = auto;
    }
    const { resultados, pendienteHumana } = await this.enviarPorCanal(bot, s, ctx, borrador, porCanal, canales, aprobado, enviar);
    this.out.appendLine(`  [publicaciones] ${resultados.map(r => `${r.red} ${r.estado}`).join(" · ")}`);
    if (pendienteHumana) throw pendienteHumana;
    return { resultados };
  }

  /** Envía una pieza canal por canal (envío directo del bot o modo automático): cada canal es su registro; uno con revisión humana queda pendiente y pausa la corrida. */
  private async enviarPorCanal(bot: Bot, s: NotifyStep, ctx: Ctx, borrador: Omit<BorradorPublicacion, "botId" | "bot" | "runId" | "stepId" | "tarjeta">, destinos: readonly DestinoVideo[],
    canales: Record<RedVideo, { listo: boolean; motivo?: string }>, aprobado: { sha256: string } | undefined, enviar: (c: Record<string, unknown>, red?: RedVideo, anterior?: unknown) => Promise<unknown>) {
    const resultados: Array<{ red: string; estado: string; motivo?: string; resultado?: unknown }> = [];
    let pendienteHumana: RevisionPendiente | undefined;
    for (const d of destinos) {
      if (this.cancelled.has(bot.id)) break;
      const red = NOMBRES_REDES_VIDEO[d.id];
      const { destinos: _seleccion, ...base } = borrador;
      const pieza = { ...base, red, destino: d.destino, texto: d.texto, ...(d.cuentaId ? { cuentaId: d.cuentaId, cuentaNombre: d.cuentaNombre } : {}) };
      const tarjeta = { ...s, id: `${s.id}-${d.id}` };
      if (!canales[d.id].listo) {
        const motivo = canales[d.id].motivo ?? "Falta una cuenta de publicación confirmada o los datos de entrega del video.";
        await this.publicaciones.mostrarBloqueo({
          botId: bot.id, bot: bot.name, runId: ctx.publicacionRunId ?? "manual",
          stepId: tarjeta.id, tarjeta: tarjeta.title, titulo: pieza.titulo, red, destino: d.destino,
        }, motivo);
        resultados.push({ red, estado: "falta-conexion", motivo });
        continue;
      }
      // al retomar tras tu aprobación de un canal, lo que ya salió en esta corrida no se reintenta
      if (aprobado && !ctx.duplicar && this.publicaciones.yaPublicada(bot.id, d.id, aprobado.sha256, this.cuentasDelBotEnRed(bot, d.id))) { resultados.push({ red, estado: "publicada", resultado: "ya publicada en esta corrida" }); continue; }
      try {
        const resultado = await this.publicarRevisado(bot, tarjeta, ctx, pieza, (c, _, previo) => enviar(c, d.id, previo));
        resultados.push({ red, estado: "publicada", resultado });
      } catch (err) {
        // un canal con revisión humana (LinkedIn de un bot por juez, sin cadencia) queda pendiente en la bandeja: la corrida se pausa por él como cualquier revisión
        if (err instanceof RevisionPendiente && this.publicaciones.lista().find(p => p.id === err.id)?.estado === "pendiente") { pendienteHumana ??= err; resultados.push({ red, estado: "pendiente", motivo: "Espera tu aprobación en Publicaciones." }); continue; }
        resultados.push({ red, estado: err instanceof RevisionPendiente ? "incompleta" : "error", motivo: redact((err as Error).message, ctx.secrets ?? []) });
      }
    }
    return { resultados, pendienteHumana };
  }

  private async publicarRevisado<T>(bot:Bot,step:Step,ctx:Ctx,b:Omit<BorradorPublicacion,"botId"|"bot"|"runId"|"stepId"|"tarjeta">,enviar:(c:Record<string,unknown>,red?:RedVideo,anterior?:unknown)=>Promise<T>,publicar=true):Promise<T>{
    this.exigirMarcaActiva(bot);
    if(!publicar||ctx.dry)return enviar(b.carga);
    for (const m of b.medios) {
      if (m.tipo === "video" && m.archivo === ctx.montajeJuzgado?.archivo) m.hash = ctx.montajeJuzgado.sha256;
    }
    const actual=this.store.bot(bot.id)??bot;
    await this.publicacionesReady;
    const stepId=[...(ctx.stack??[]),step.id,...(ctx.lap??[])].join("/");
    const anterior=this.publicaciones.lista().some(p=>p.botId===bot.id&&p.runId===ctx.publicacionRunId&&p.stepId===stepId&&p.estado!=="sin-conexion");
    const delBot=!b.destinos&&(!!ctx.envioManual||!anterior)&&(!!ctx.envioManual||!ctx.revisionPorCanal&&!this.revisionHumana(actual,b.red)&&((modoPublicacion(actual.publicacion)==="directo"&&step.revisionObligatoria!==true)||(modoPublicacion(actual.publicacion)==="juez"&&!!ctx.montajeJuzgado&&b.medios.some(m=>m.tipo==="video"&&m.hash===ctx.montajeJuzgado!.sha256&&m.archivo===ctx.montajeJuzgado!.archivo))));
    // lo que iba a quedar en tu revisión sale solo SOLO por la puerta del modo automático de ese canal (puertaAuto)
    const red=(Object.keys(NOMBRES_REDES_VIDEO) as RedVideo[]).find(k=>NOMBRES_REDES_VIDEO[k]===b.red);
    const porAuto=!delBot&&!b.destinos&&!ctx.envioManual&&!anterior&&!!red&&await this.puertaAuto(actual,red,ctx,b.medios.find(m=>m.tipo==="video")?.archivo);
    const ticket=await this.publicaciones.preparar({...b,botId:bot.id,bot:bot.name,runId:ctx.publicacionRunId??"manual",stepId,tarjeta:step.title},delBot||porAuto,ctx.origenEnvio??(ctx.envioManual?"persona":porAuto?"auto":"bot"),ctx.duplicar&&ctx.envioManual?{duplicar:true}:undefined);
    ctx.publicacionTicket=ticket.id;
    try{
      if(this.cancelled.has(bot.id))throw new Error("Publicación detenida antes del envío.");
      const r=await enviar(ticket.carga,ticket.redElegida,ticket.resultadoAnterior);
      const incompleta=publicacionIncompleta(r);
      if(incompleta){await this.publicaciones.incompleta(ticket.id,r,incompleta.motivo);throw new RevisionPendiente(ticket.id);}
      const manual=b.destinos?.find(d=>d.id===ticket.redElegida)?.manual;
      await this.publicaciones.terminar(ticket.id,undefined,typeof r==="string"?r:JSON.stringify(r),manual);
      void this.respaldarPublicadas(ticket.id).catch(e=>this.out.appendLine(`[respaldo] ${e.message}`));
      return r;
    }
    catch(e){if(e instanceof RevisionPendiente)throw e;await this.publicaciones.terminar(ticket.id,redact(e instanceof Error?e.message:String(e),ctx.secrets??[]));throw e;}
  }

  /**
   * «Código» y «Ejecutar programa». LA COMPUERTA: si la huella del paso no fue aprobada por la persona, no corre.
   *  - Ejecución desatendida (horario, carpeta, webhook, RSS, correo, Telegram, error): falla con un aviso claro y NO abre ningún cuadro (nadie lo vería).
   *  - A mano o en «Probar»: el cuadro del IDE muestra el código completo; al aprobar queda recordada la huella.
   * En «Probar», js/ts aprobado corre de verdad; los demás lenguajes y los programas se saltan salvo `testable`.
   */
  private async execCode(bot: Bot, step: CodeStep | ProgramStep, ctx: Ctx): Promise<unknown> {
    const title = step.title || step.id;
    const problem = codeProblem(step as unknown as Record<string, unknown>);
    if (problem) throw new Error(`«${title}»: ${problem}`);
    const isCode = step.kind === "code";
    if (ctx.dry && !(isCode && isNodeLang((step as CodeStep).lang)) && !truthyFlag(step.testable)) return SKIPPED;
    const hash = codeHash(step);
    if (!this.store.codeApproved?.(hash)) {
      if (!ctx.attended) throw new Error(`Código sin aprobar en «${title}»: no se ejecutó. Una persona debe revisarlo y aprobarlo (abre la plantilla en el editor y pulsa «Aprobar», o ejecuta el bot a mano). Las ejecuciones por horario, carpeta, webhook, correo o Telegram nunca aprueban solas.`);
      const ask = this.deps.approveCode ?? ((s: Step, info: { bot: string; template?: string }) => askCodeApproval(this.store as never, s, { bot: info.bot, template: info.template }));
      if (!(await this.waitingOn(bot.id, ask(step, { bot: bot.name + this.where(bot), template: ctx.tplId })))) throw new Error(`«${title}»: no se ejecutó porque el código no fue aprobado`);
    }
    // --- todo lo que sigue sale de campos ya validados; el texto del código NO se toca
    const vars = ctx.vars, only = { vars, steps: {}, trigger: {} } as Ctx, secretNames = new Set(ctx.secretNames ?? []);
    const declared: Record<string, string> = {}, fromVars: string[] = [];
    for (const [k, v] of Object.entries(step.env ?? {})) { const raw = String(v), val = interpolate(raw, { ...only, globals: ctx.globals } as Ctx); declared[k] = val; if (val && [...raw.matchAll(/\{\{\s*(vars|global)\.([\w-]+)/g)].some(m => m[1] === "global" ? (ctx.globalSecretNames ?? []).includes(m[2]) : secretNames.has(m[2]))) fromVars.push(val); }      // las variables de entorno solo ven {{vars.X}} (sus secretos), nunca datos del flujo
    const secrets = [...(ctx.secrets ?? []), ...fromVars];
    const wsDir = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const cwdRaw = String(step.cwd ?? "temp").trim() || "temp";
    let cwd: string | undefined;
    if (cwdRaw === "workspace") { if (!wsDir) throw new Error(`«${title}»: no hay una carpeta abierta en el IDE para usarla como carpeta de trabajo`); cwd = wsDir; }
    else if (cwdRaw !== "temp") cwd = expandPath(interpolate(cwdRaw, ctx), this.env(bot));
    const tmo = Number(interpolate(String(step.timeout ?? ""), ctx));
    const timeoutMs = Math.min(MAX_TIMEOUT_S, Math.max(1, Number.isFinite(tmo) && tmo > 0 ? tmo : DEFAULT_TIMEOUT_S)) * 1000;
    const onLog = (l: string) => this.out.appendLine(`  [código] ${title}: ${l}`);
    try {
      if (!isCode) {
        const s = step as ProgramStep, args = Array.isArray(s.args) ? s.args.map(a => interpolate(String(a), ctx)) : asArgs(interpolateDeep(s.args ?? "", ctx));
        const r = await runProgram({ program: interpolate(s.program, ctx), args, cwd, env: declared, timeoutMs, secrets, storageDir: this.storageDir, onLog });
        ctx.lastLog = r.log;
        if (s.saveAs) ctx.steps[s.saveAs] = r.result;
        return r.result;
      }
      const s = step as CodeStep;
      const rows = s.rows ? asRows(parseMaybe(interpolateDeep(s.rows, ctx))) : undefined;
      const each = s.mode === "each", cap = ctx.dry ? 2 : 500;
      const input = maskDeep({ trigger: ctx.trigger, steps: ctx.steps, vars: Object.fromEntries(Object.entries(vars).filter(([k]) => !secretNames.has(k))) }, secrets) as Record<string, unknown>;
      const withRows = rows ? (each ? rows.slice(0, cap) : rows) : undefined;
      const r = await runCode({ lang: s.lang, code: s.code, input, mode: each ? "each" : "once", rows: maskDeep(withRows, secrets) as unknown[] | undefined, env: declared, cwd, timeoutMs, storageDir: this.storageDir, secrets, onLog });
      ctx.lastLog = r.log;
      if (s.saveAs) ctx.steps[s.saveAs] = r.result;
      return r.result;
    } catch (e) {
      if (e instanceof CodeError) ctx.lastLog = e.log;
      throw e instanceof Error ? new Error(`«${title}»: ${maskSecrets(e.message, secrets)}`) : e;
    }
  }

  dispose() {
    for (const ac of this.portales.values()) ac.abort();
    this.lecturas.clear(); this.pedidosPestana.clear();
    for (const j of this.jobs.values()) j.stop();
    for (const w of this.watchers.values()) w.close();
    this.clearTimers();
    if (this.timerCadencia) clearInterval(this.timerCadencia);
    if (this.timerSincro) clearInterval(this.timerSincro);
    this.vigiaOrdenes?.close();
    for (const d of this.subs) d.dispose();
    this.hooksWanted = false;
    this.hooksReady = this.hooksReady.then(() => this.hooks.stop());
    this.mcp.dispose();
  }
}

/** Dentro de un ciclo («Por cada fila»), las llamadas a la IA reutilizan un proceso vivo durante la ejecución (cada una es un encargo independiente: se recicla cada 8). Fuera de un ciclo, un proceso por llamada. */
function cicloVivo(bot: Bot, ctx?: { enCiclo?: string }): { clave: string; reciclarCada: number } | undefined { return ctx?.enCiclo ? { clave: `ciclo:${bot.id}:${ctx.enCiclo}`, reciclarCada: 8 } : undefined; }
/** ¿La tarjeta escribe o envía por su propia naturaleza? (sin mirar su casilla «writes»). Lo usan la confirmación de escrituras, la prueba del editor y las herramientas de la IA. */
export function implicitWriteOf(step: Step): boolean {
  const op = (step as { op?: string }).op ?? "";
  return !!((step.kind === "fs" && ["write", "move", "delete", "copy"].includes(op)) || (step.kind === "excel" && op !== "read") || (step.kind === "pdf" && op !== "extract")
      || (step.kind === "word" && op === "create") || (step.kind === "email" && (op === "send" || op === "draft"))
      || (step.kind === "http" && !!(step as HttpStep).method && (step as HttpStep).method !== "GET")
      || (step.kind === "notify" && !!(step as NotifyStep).channel && (step as NotifyStep).channel !== "ide")
      || (step.kind === "db" && (op === "insert" || op === "exec")) || step.kind === "localimage" || step.kind === "localvideo" || step.kind === "higgsfield" || step.kind === "webtoon" || step.kind === "cutout" || step.kind === "zip" || (step.kind === "var" && op !== "get") || ((step.kind === "convert" || step.kind === "crypto") && !!String((step as { path?: unknown }).path ?? "").trim()) || step.kind === "image" || step.kind === "video" || step.kind === "voice" || (step.kind === "eleven" && op !== "transcribir") || (step.kind === "sound" && op === "descargar") || (step.kind === "listen" && (op === "imagen" || op === "colocar")) || (step.kind === "web" && op === "compose") || (step.kind === "web" && op === "investigar" && String((step as { pdf?: unknown }).pdf ?? "si").trim().toLowerCase() !== "no") || (step.kind === "browser" && pasosEscriben((step as { pasos?: unknown }).pasos)) || (step.kind === "kb" && op === "ingest") || (step.kind === "conn" && CONN_WRITES.has(op))
    || (step.kind === "ai" && memoryIsRemote(step as AiStep)));         // memoria «por red»: escribe en una base de datos
}

const stepInfo = (s: Step) => ({ id: s.id, title: s.title, kind: s.kind, op: (s as { op?: string; trigger?: string }).op ?? (s as { trigger?: string }).trigger, saveAs: (s as { saveAs?: string }).saveAs });
/** Quita de un texto los valores de las entradas secretas (nunca quedan en el historial). */
export function redact(text: string, secrets: string[]): string { let t = text; for (const s of secrets) if (s && s.length >= 4) t = t.split(s).join("••••"); return t; }
const MAX_OUT = 6000;
/** Lo que dejó una tarjeta, como texto legible y acotado. */
export function preview(v: unknown, secrets: string[], max = MAX_OUT): { output?: string; truncated?: boolean } {
  if (v == null || v === "") return {};
  let t: string;
  try { t = typeof v === "string" ? v : JSON.stringify(v, null, 1); } catch { t = String(v); }
  t = redact(t, secrets);
  return t.length > max ? { output: t.slice(0, max), truncated: true } : { output: t };
}

/** Nombres de las entradas secretas del bot (sus valores nunca se le pasan al código en `input.vars`). */
function secretNamesOf(bot: Bot, tpl: FlowTemplate, vars: Record<string, string>): string[] { return Object.keys(vars).filter(k => bot.vars[k] === null || !!tpl.vars?.[k]?.secret); }
/** Cola de lo que escribió un código o programa (ya sin secretos), para el historial. */
const LOG_TAIL = 4000;
const logOf = (log: string | undefined, secrets: string[]): { log?: string } => { if (!log?.trim()) return {}; const t = redact(log.trim(), secrets); return { log: t.length > LOG_TAIL ? "…" + t.slice(t.length - LOG_TAIL) : t }; };
/** Argumentos de un programa que llegaron como un solo valor ({{steps.x}}): una lista JSON de textos, o un texto por línea. */
function asArgs(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v !== "string" || !v.trim()) return [];
  const p = parseMaybe(v); return Array.isArray(p) ? p.map(String) : v.split(/\r?\n/).filter(Boolean);
}
export type Ctx = { vars: Record<string, string>; /** 2026-11-21: ids y saveAs de todas las tarjetas de la plantilla (guardia de datos faltantes). */ enFlujo?: Set<string>; /** 0.23.3: por tarjeta, las entradas VACÍAS que la alimentaron (guardia de contenido vacío). */ vacios?: Record<string, string[]>; steps: Record<string, unknown>; trigger: Record<string, unknown>; dry?: boolean; last?: unknown;
  /** El juez aprobó este archivo (dictamen «apto»); `visual` = lo vio de verdad (src/runner/produccion/juezMontaje.ts). */
  montajeJuzgado?: {archivo:string; sha256:string; visual?:boolean};
  /** Quién hace salir lo que se envía en esta corrida (envío de una pieza de la cola de cupos): queda en el registro publicado. */
  origenEnvio?: OrigenEnvio;
  /** La persona aceptó una pieza agotada («Aceptar y publicar igual»): cada canal queda pendiente de su aprobación, sea cual sea el modo de publicación del bot. */
  revisionPorCanal?: boolean;
  /** Publicación a mano de una pieza en una sola red (la persona ya confirmó en el cuadro del IDE): envía directo, solo a esa red. */
  envioManual?: {red:RedVideo};
  /** 0.37.13 «Publicar de nuevo» (con envioManual): la persona pidió un segundo envío a una red donde la pieza ya salió; lo publicado no frena el envío. */
  duplicar?: boolean;
  publicacionRunId?: string;
  publicacionTicket?: string;
  observarAjuste?: (motivo: string) => void;
  /** 2026-11-28: esta corrida retoma la corrección de UNA pieza desde la ficha (o la acepta tal cual). */
  correccion?: CorreccionRelanzada;
  /** La producción terminó con ajustes del juez: aquí queda el punto de control para retomar la pieza. */
  puntoAjuste?: { stepId: string; titulo: string };
  globals?: Record<string, string>;    // 0.22.0: variables globales {{global.X}} (las secretas con su valor real: solo viven aquí, en el host)
  globalSecretNames?: string[]; sitios?: Record<string, string>;   // nombres de las globales secretas · sitio de las atadas ("vars.X" / "global.X" → dominio)
  humanOk?: boolean;                   // una persona aprobó en esta ejecución (la exige «Publicar» en la tarjeta de publicación web)
  attended?: boolean;                  // hay una persona delante (ejecución a mano o archivo arrastrado, o «Probar»): solo ahí se pueden pedir aprobaciones
  secrets?: string[]; secretNames?: string[];   // valores que no deben quedar en ninguna salida · nombres de las entradas secretas
  lastLog?: string;                    // lo que escribió el código de la tarjeta en curso (stdout/stderr)
  enCiclo?: string;                    // 0.23.0: dentro de un «Por cada fila»: identifica el ciclo para reutilizar un proceso vivo de la IA
  higgs?: GastoHiggs;                  // 2026-11-28: clips y USD estimados de Higgsfield en ESTA corrida (un solo objeto compartido por todas las ramas; sostiene los topes)
  creditosHiggs?: number;             // cotización del proveedor de trabajos Higgsfield completados en esta tarjeta
  llmAcc?: LlmAcc;                     // 2026-11-27: TODAS las llamadas a la IA de la tarjeta en curso (lastLlm es solo la última)
  lastLlm?: LlmTrace;                  // medición de la IA de la tarjeta en curso (tokens, prompts, herramientas)
  stepIds?: ReadonlySet<string>;       // ids de las tarjetas del flujo en curso («Crear/Renombrar variables» no pueden pisarlos)
  tpl?: FlowTemplate; walkOpts?: WalkOpts; cur?: Step;   // plantilla, opciones de la caminata y tarjeta en curso (herramientas de la IA que ejecutan otro flujo)
  lap?: number[]; quiet?: boolean;     // vuelta de cada ciclo abierto y si sus vueltas no se están guardando
  tplId?: string;
  stack?: string[];                    // flujos en curso (el actual al final): detecta llamadas en círculo
  returned?: { value: unknown };       // lo que entregó «Devolver un resultado»
  row?: Record<string, unknown>;      // fila actual al calcular columnas: {{fila.columna}}
  /** 2026-11-21: dentro de una rama de «En paralelo»: su nombre y la señal que la corta (Detener o falla de otra rama con «detener»). */
  rama?: { label: string; corte: AbortSignal };
  /** 2026-11-21: nombres de steps que esta tarjeta no puede leer y por qué (los produce otra rama a la vez, o su rama falló). Ver vacio.ts → datosFaltantes. */
  bloqueadas?: Map<string, string> };
/** 0.23.3: retomar una ejecución caída: desde qué tarjeta, lo que dejaron las anteriores (ya sin secretos), el disparador de entonces y, si falló dentro de un ciclo, las vueltas. */
export interface ReanudarSpec { desde: string; steps: Record<string, unknown>; last?: unknown; frames?: FrameSnap[]; paralelo?: ParaleloSnap; trigger: Record<string, unknown>; puntoId: string; /** 2026-11-28: retoma la corrección de una pieza (ficha de Publicaciones). */ correccion?: CorreccionRelanzada }
/** Vuelta `n` de la pieza (bot + `runIdPieza`), pedida desde la ficha: «persona» = nota para el juez, «juez» = sus ajustes; `aceptar` = la persona publica igual. */
export interface CorreccionRelanzada { n: number; origen: "persona" | "juez"; texto: string; runIdPieza: string; aceptar?: boolean }
export type RunInput = Partial<TriggerPayload> & { runId?: string; resume?: ReanudarSpec };
const newRunId = (t = Date.now()) => `${t.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** Resultado de una tarjeta que decide por dónde sigue el flujo. `to`: undefined = la siguiente, null = termina. */
class Jump { constructor(readonly to: string | null | undefined, readonly note?: string, readonly value?: unknown, readonly show?: unknown) {} }
interface WalkOpts { tpl: FlowTemplate; metricas?: Map<string, import("../types").MetricasTarjeta>; prefix?: string; secrets: string[]; record: RunStepRecord[]; retry: boolean; upTo?: string; maxOut?: number; loopLimit?: number; onStart?(step: Step, index: number, rama?: string): void; onDone?(step: Step, index: number, ms: number, err?: string, rama?: string): void;
  /** Traza de una ejecución real (0.20.0): sin ella (la prueba del editor) el registro es el de siempre. */
  trace?: { level: Exclude<TraceLevel, "apagado"> };
  /** Dentro de un flujo llamado desde un ciclo: la vuelta de cada ciclo de afuera y si esas vueltas no se están guardando. */
  lapBase?: number[]; quietBase?: boolean;
  /** 0.23.3: empezar en esta tarjeta (y con estos ciclos abiertos) en vez de la primera. */
  resume?: { desde: string; frames?: FrameSnap[]; paralelo?: ParaleloSnap };
  /** 2026-11-21 «En paralelo»: empezar en esta tarjeta (el comienzo de una rama). */
  desde?: string;
  /** Caminata de UNA rama: termina al llegar a `hasta` («luego») o al comienzo de otra rama (`cortes`); no puede salir de `permitido`. */
  rama?: { label: string; hasta: string; cortes: ReadonlySet<string>; permitido: ReadonlySet<string>; corte: AbortSignal };
  /** Orden de inicio de cada registro (compartido por las ramas): el registro de un paralelo queda por hora de inicio. */
  orden?: { n: number; de: WeakMap<RunStepRecord, number> } }
interface Frame { eachId: string; endId: string; rows: unknown[]; total: number; i: number; acc: unknown[]; failed: boolean; errors: number }
/** Índice de la tarjeta «Fin del ciclo» que cierra el «Por cada fila» de `from` (respeta ciclos anidados). */
export function matchEnd(steps: Step[], from: number): number {
  let depth = 0;
  for (let i = from + 1; i < steps.length; i++) {
    const op = steps[i].kind === "logic" ? (steps[i] as LogicStep).op : "";
    if (op === "each") depth++;
    if (op === "endEach") { if (depth === 0) return i; depth--; }
  }
  return -1;
}
/** Texto que parece JSON → dato; cualquier otra cosa queda igual. */
/** Dentro de un guion, un dato que llegó como «{{steps.x.lista}}» queda en texto JSON: aquí vuelve a ser lista u objeto (p. ej. la «cinta» de un titular). */
function jsonLeaves(v: unknown): unknown {
  if (typeof v === "string") return parseMaybe(v);
  if (Array.isArray(v)) return v.map(jsonLeaves);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, jsonLeaves(x)]));
  return v;
}
function parseMaybe(v: unknown): unknown { if (typeof v !== "string") return v; const t = v.trim(); if (!/^[\[{]/.test(t)) return v; try { return JSON.parse(t); } catch { return v; } }
const SKIPPED = Symbol("no ejecutada en la prueba");
/** Espera `ms` o hasta que la señal se dispare (lo que pase primero). */
function dormir(ms: number, senal?: AbortSignal): Promise<void> {
  return new Promise(r => { if (senal?.aborted) return r(); const t = setTimeout(fin, ms); function fin() { clearTimeout(t); senal?.removeEventListener("abort", fin); r(); } senal?.addEventListener("abort", fin, { once: true }); });
}
/** Promesa que se cumple con "cortada" cuando la señal se dispara (nunca, si no se dispara). */
function cortada(senal: AbortSignal): Promise<string> { return new Promise(r => { if (senal.aborted) r("cortada"); else senal.addEventListener("abort", () => r("cortada"), { once: true }); }); }

export const expandHome = (p: string) => (p.startsWith("~") ? path.join(os.homedir(), p.slice(1)) : p);

/** Payload de la primera entrada del flujo. */
export function buildPayload(type: TriggerKind, file?: string): TriggerPayload {
  const p: TriggerPayload = { type, at: new Date().toISOString() };
  if (file) {
    const ext = path.extname(file);
    Object.assign(p, { file, name: path.basename(file), stem: path.basename(file, ext), ext: ext.slice(1).toLowerCase(), dir: path.dirname(file) });
    try { p.size = fs.statSync(file).size; } catch { /* sin tamaño */ }
  }
  return p;
}

/** "*.pdf", "factura-*.{xlsx,xls}", "*" → RegExp sobre el nombre del archivo (sin distinguir mayúsculas). */
export function globToRegex(glob: string): RegExp {
  const g = (glob || "*").replace(/^\*\*\//, "");
  const re = g.replace(/[.+^$()|[\]\\]/g, "\\$&").replace(/\{([^}]+)\}/g, (_, alts: string) => `(${alts.split(",").join("|")})`).replace(/\*+/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${re}$`, "i");
}

/** Espera a que el archivo termine de copiarse: mismo tamaño en dos lecturas seguidas. */
async function waitStable(file: string, tries = 40): Promise<boolean> {
  let last = -1;
  for (let i = 0; i < tries; i++) {
    await new Promise(r => setTimeout(r, 400));
    let size: number;
    try { const st = await fs.promises.stat(file); if (!st.isFile()) return false; size = st.size; } catch { return false; }
    if (size === last && size > 0) return true;
    last = size;
  }
  return last >= 0;
}

export function truthy(v: string) { const t = v.trim(); return !!t && t !== "false" && t !== "0" && t !== "null" && t !== "undefined" && t !== "[]" && t !== "{}"; }

/** {{vars.X}}, {{steps.Y}}, {{steps.Y.items}}, {{trigger.file}}, {{now}}, {{date}}, {{date_yyyymm}}, {{home}} */
export function interpolate(s: string, ctx: Ctx): string {
  return s.replace(/\{\{\s*([\p{L}\p{N}_.-]+?)\??\s*\}\}/gu, (_, key: string) => {      // letras con tilde incluidas: {{steps.fila.Código}}; «?» final = dato opcional (la guardia de dato faltante no lo exige)
    const d = new Date();
    if (key === "now") return d.toISOString();
    if (key === "date") return localDay(d);                           // día LOCAL (en Chile de noche, UTC ya es "mañana")
    if (key === "date_yyyymm") return localDay(d).slice(0, 7).replace("-", "");
    if (key === "home") return os.homedir();
    const [root, ...rest] = key.split(".");
    if (root === "fila" && !ctx.row) return _;          // se resuelve después, fila por fila («Elegir columnas»)
    let v: unknown = root === "vars" ? ctx.vars : root === "global" ? ctx.globals : root === "steps" ? ctx.steps : root === "trigger" ? ctx.trigger : root === "fila" ? ctx.row : undefined;
    // Una tarjeta «llm» deja TEXTO: si es JSON (aunque venga entre ```), {{steps.x.campo}} entra al objeto igual que con una tarjeta «ai».
    for (const k of rest) { if (typeof v === "string") v = parseMaybe(v.trim().replace(/^```\w*\s*\n?/, "").replace(/\n?```\s*$/, "")); v = (v as Record<string, unknown> | undefined)?.[k]; }
    return v == null ? "" : typeof v === "string" ? v : JSON.stringify(v);
  });
}
export function interpolateDeep(v: unknown, ctx: Ctx): unknown {
  if (typeof v === "string") return interpolate(v, ctx);
  if (Array.isArray(v)) return v.map(x => interpolateDeep(x, ctx));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, interpolateDeep(x, ctx)]));
  return v;
}

/** Fecha local como AAAA-MM-DD. */
export function localDay(d: Date): string { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
