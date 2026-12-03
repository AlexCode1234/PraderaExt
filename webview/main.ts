/**
 * Webview de la Pradera: interfaz (barra, panel del bot, plantillas, Tools y MCP, arrastre de archivos)
 * + sincronización con el host. El 3D vive en world.ts.
 */
import { ENTORNOS } from "../src/entornos";
import { PERSONAJES, PERSONA_IDS } from "../src/personajes";
import { World, type Actor, type BloomInfo } from "./world";
import { mountResultViews } from "./resultViews";
import { montarPublicaciones } from "./publicaciones";
import { cadenciaHtml, montarCadencia } from "./cadencia";
import { montarTablero } from "./tableroMarcas";
import { NOMBRES_REDES_VIDEO, redesDePlantilla, destinosEfectivos, type PublicacionVista, type RedVideo } from "../src/publicaciones";
import { readEnv, envKey, applyUi, watchEnv } from "./theme-ui";
import { resolveTheme, BUILTIN_THEME, defaultConfig, normalizeConfig } from "../src/theme";
import { openEditor, type EditorHandle } from "./editor";
import type { ThemeBundle, ThemeConfig, ThemeMode, ResolvedTheme, Bot, FlowTemplate, ToWebview, FromWebview, RuntimeLocalVista, RunEvent, LastRun, Connection, ConnectionInfo, McpServerInfo, SkillInfo, McpPreset, TriggerStep, Step, Flow, ChannelsInfo, ChannelsConfig, RunRecord, DbConnectionInfo, VideoCatalog, RegistroCumplido } from "../src/types";
import { renderStudio, studio } from "./videoStudio";
import { objetivoHtml, bindObjetivo, writingGoal, goalClipBot, goalBadge } from "./objetivo";
import { goalHeaderHtml } from "../src/agent/goalControls";
import { esBorradorObjetivo } from "../src/agent/objetivoRutas";
import { openInspector, type InspectorHandle } from "./inspector";
import { resultadoPublicacionRun } from "./resultadoPublicacionRun";
import { corridaRetomableDeFicha } from "../src/runner/repararFlujo";
import { accionesRecuperacion } from "./recuperarFlujo";
import { montarBarra } from "./praderas";
import { crearCargador } from "./cargando";
import { crearLatido, mostrarMuerto, ocultarMuerto } from "./latido";
import { aplicarAcordeon, conservar, storeVscode, slug, type SeccionInfo } from "./acordeon";
import { montarAncho, leerAnchos, montarAnchoFicha, leerAnchoFicha } from "./cajonAncho";
import { armarItems, filtrar, agrupar, filaHtml, filtrosTxt, ordenGuardado, modoDe, MODO_TXT, MODO_LINEA, SUGERENCIA_VARIEDAD, FILTROS, type Filtro, type Orden } from "./plantillas";
import { conexionesHtml, bindConexiones, conexionCreada, conexionFallo, conexionIngreso, ingresoDe, newWiz, tomarClaveEnEspera, type Wiz } from "./conexiones";
import { praderaDe, botsDelAlcance, idsDelAlcance, filtrarPorBots, esAlcance, type Pradera, type Actividad, type Alcance } from "../src/praderas";
import { entradasHtml, conexionesMalas, type CtxEntradas } from "./entradas";
import { esFaltante } from "../src/runner/entradas";
import { flowsOf } from "../src/types";
import { plantillaLecturaHtml } from "./verPlantilla";
import { pedidoCambioPlantilla, pedidoCambioPieza, origenDeCopia } from "../src/plantillaBot";
import { copiarMarcaHtml, copiarMarcaWire, avisoCopiado } from "./copiarMarca";
import { esAtajoLimpio, indicadorHtml, limpioGuardado } from "./modoLimpio";
import { esRedMarca, type GrupoCuentas } from "../src/gruposCuentas";
import { renderMarcas, marcasUI } from "./marcas";
import { modeloBotHtml, kiroNecesitaLista } from "./modeloBot";
import { LINKEDIN_CANAL, SERVICES, SERVICE_IDS, type AccountInfo, type AccountService } from "../src/services";
import { GUIAS_REDES, REDES_CON_CUENTA } from "../src/redesSociales";

declare function acquireVsCodeApi(): { postMessage(m: FromWebview): void; getState?(): unknown; setState?(s: unknown): void };
const vscode = acquireVsCodeApi();
const post = (m: FromWebview) => vscode.postMessage(m);
// ---- 0.22.2: estado de carga común, latido contra un anfitrión caído y versión visible
const VER = String((window as unknown as { __PRADERA_V?: string }).__PRADERA_V ?? "?");
const carga = crearCargador({ linea: () => document.getElementById("opline") as never });
const latido = crearLatido({
  version: VER, ping: () => post({ type: "ping" }),
  onMuerto: (motivo, hv) => mostrarMuerto(document, VER, motivo, hv, () => { post({ type: "reabrir" }); setTimeout(() => latido.verificar(), 50); }),
  onVivo: () => ocultarMuerto(document),
});
/** Una acción que espera respuesta del IDE: botón en carga (sin doble clic), ping de latido y, al terminar, `op:fin` (con el error si falló). */
const run = (op: string, desc: string, btn: HTMLElement | null, msg: Record<string, unknown>, aviso?: string): boolean => {
  latido.verificar();
  if (!carga.iniciar(op, desc, (btn ?? undefined) as never, aviso)) return false;
  vscode.postMessage({ ...msg, op } as unknown as FromWebview); return true;
};
/** Conexiones Kiro cuya lista ya se pidió sola en esta sesión de la ficha (evita repetir el pedido en cada repintado). */
const kiroPedido = new Set<string>();
const $ = <T extends HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
// La barra crece al envolver opciones en un panel estrecho; las praderas van debajo de su altura real.
if(typeof ResizeObserver!=="undefined")new ResizeObserver(([e])=>document.documentElement.style.setProperty("--top-h",`${e.target.getBoundingClientRect().height}px`)).observe($("#top"));
const resultViews = mountResultViews($<HTMLDialogElement>("#resultViews"),
  id => post({ type: "views:get", id }),
  (id, t, view, btn, action) => run(`views:refresh:${id}`, btn.textContent?.trim() || "actualizar resultados", btn, { type: "views:refresh", id, template: t.id, version: t.version, view, action }),
  { runs: id => runsOf[id] ?? [], post: m => post(m) });
let publicaciones:PublicacionVista[]=[];
let redesPorBot:Record<string,RedVideo[]>={};   // redes con destino en la plantilla de cada bot (lo calcula el host)
let conexionesPorBot:Record<string,Partial<Record<RedVideo,import("../src/publicaciones").ConexionRed>>>={};   // conexión de HOY de cada red por bot (cuentas de su marca; lo calcula el host)
let destinosGlobales:string[]=[];   // redes apagadas para todos los bots (ajuste pradera.publicaciones.destinosApagados)
const pubUI=montarPublicaciones($("#publicaciones"),(id,aprobar,btn,red,privacidad)=>{run(`publicacion:${id}`,aprobar?"procesar la publicación revisada":"rechazar la publicación",btn,{type:"publicaciones:decidir",id,aprobar,red,...(privacidad?{privacidad}:{})});},()=>post({type:"publicaciones:listar"}),(id,btn)=>{run(`publicacion:${id}`,"preparar una nueva revisión",btn,{type:"publicaciones:noPublicado",id});},(id,index)=>post({type:"publicacion:audio",id,index}),(id,campo)=>post({type:"publicaciones:copiar",id,campo}),irAConexionDeRed,{
  eliminar:(ids,btn)=>{run(`publicacion:${ids[0]}`,"eliminar la publicación",btn,{type:"publicaciones:eliminar",ids});},
  publicarEn:(id,red,btn,privacidad,duplicar)=>{run(`publicacion:${id}:${red}`,duplicar?`publicar de nuevo en ${NOMBRES_REDES_VIDEO[red]}`:`publicar en ${NOMBRES_REDES_VIDEO[red]}`,btn,{type:"publicaciones:publicarEn",id,red,...(privacidad?{privacidad}:{}),...(duplicar?{duplicar:true}:{})});},
  // 0.37.13: apagar/encender una red del bot desde la ficha de la pieza: el MISMO `destinos` del bot que «Destinos activos» (bot:update; el host lo normaliza)
  destino:(botId,red,encendido,btn)=>{const b=bots.find(x=>x.id===botId);if(!b)return;const d={...(b.destinos??{})} as Record<string,boolean>;if(encendido)delete d[red];else d[red]=false;
    run(`bot:destino:${botId}:${red}`,`${encendido?"encender":"apagar"} ${NOMBRES_REDES_VIDEO[red]} para ${b.name}`,btn,{type:"bot:update",bot:{id:botId,destinos:d}});},
  apagadasGlobales:()=>destinosGlobales.filter((r):r is RedVideo=>Object.prototype.hasOwnProperty.call(NOMBRES_REDES_VIDEO,r)),
  privacidadGuardada:botId=>{const v=bots.find(x=>x.id===botId)?.vars?.TIKTOK_PRIVACIDAD;return typeof v==="string"&&v?v:undefined;},
  apagadasDe:botId=>destinosEfectivos(bots.find(b=>b.id===botId)?.destinos,destinosGlobales),
  sePublico:(id,btn)=>{run(`publicacion:${id}`,"marcar la pieza como publicada",btn,{type:"publicaciones:sePublico",id});},
  redesDe:botId=>redesPorBot[botId],
  conexionesDe:botId=>conexionesPorBot[botId],
  praderaDe:botId=>{const b=bots.find(x=>x.id===botId);if(!b||!praderas.length)return undefined;const p=praderaDe(praderas,b);return {id:p.id,nombre:p.name};},
  alcance:{ids:()=>alcanceIds(),modo:()=>alcance,pradera:()=>nombrePraderaActiva(),hayVarias:()=>praderas.length>1,cambiar:m=>cambiarAlcance(m)},
  publicarTodos:(pasos,btn,fuera,confirmado,privacidad)=>{run(`publicacion:${pasos[0].id}:todos`,"publicar en todos los canales",btn,{type:"publicaciones:publicarTodos",pasos,fuera,...(confirmado?{confirmado:true}:{}),...(privacidad?{privacidad}:{})});},
  rastro:(accion,detalle)=>post({type:"publicaciones:rastro",accion,detalle}),
  // «Pedir un cambio» de una pieza que no pasó por el juez: el chat con el agente, enfocado en esa pieza y la plantilla de su bot
  pedirCambio:(p,btn)=>{const b=bots.find(x=>x.id===p.botId),t=b&&tplOf(b),pedido=b&&t?pedidoCambioPieza({bot:b,plantilla:t,deFabrica:fabrica[t.id]!==undefined,pieza:p.titulo,runId:p.runId}):undefined;
    run("agent:open","abrir el chat con el agente",btn,{type:"agent:open",prompt:pedido?.prompt??`Quiero un cambio en la pieza «${p.titulo}» del bot «${p.bot}» (corrida ${p.runId}). Lo que quiero cambiar de esta pieza: `,...(pedido?{foco:pedido.foco}:{})});},
  rechazarPieza:(ids,btn)=>{run(`publicacion:${ids[0]}`,"rechazar la pieza",btn,{type:"publicaciones:rechazarPieza",ids});},
  devolverJuez:(ids,texto,origen,btn)=>{run(`publicacion:${ids[0]}:juez`,({juez:"enviar los ajustes del juez",aceptar:"aceptar la pieza",editar:"abrir la edición del video",correr:"correr el bot"} as Record<string,string>)[origen]??"devolver la pieza al juez",btn,{type:"publicaciones:devolverJuez",ids,texto,origen});},
  pedirOpcionesTiktok:botId=>post({type:"publicaciones:opcionesTiktok",botId}),
  privacidadTiktok:(botId,privacidad,btn)=>{run(`publicacion:${botId}:tiktok:privacidad`,"guardar la privacidad de TikTok",btn,{type:"publicaciones:privacidadTiktok",botId,privacidad});},
  guardarTexto:(id,red,texto,btn)=>{run(`publicacion:${id}:${red}:texto`,`guardar el texto de ${NOMBRES_REDES_VIDEO[red]}`,btn,{type:"publicaciones:texto",id,red,texto});},
  // piezas de la cola de cupos y modo automático: el mismo camino del host, con el botón en carga hasta que responde
  cadencia:(m,btn)=>{run(`publicacion:cupo:${m.id}`,m.type==="cadencia:aprobar"?"aprobar la pieza para su cupo":m.type==="cadencia:descartar"?"sacar la pieza de la cola":"volver a poner la pieza en la cola",btn,m);},
  confianza:(m,btn)=>{run(`publicacion:confianza:${m.botId}`,m.type==="confianza:activar"?"dejar que el bot publique solo":"volver a publicar con tu aprobación",btn,m);},
  // selección múltiple: un solo cuadro del IDE para todo el lote (src/panel.ts publicarLote)
  lote:(m,btn)=>{run("publicacion:lote",m.accion==="publicar"?"aprobar y publicar las piezas elegidas":"rechazar las piezas elegidas",btn,m);},
});
const tablero = montarTablero({
  pedir: () => post({ type: "marcas:tablero", ...(alcance === "pradera" && praderaActiva ? { pradera: praderaActiva } : {}) }),
  rotulo: () => (alcance === "pradera" && praderaActiva ? `Pradera «${nombrePraderaActiva()}»` : "Todas las praderas"),
  abrirBot: id => { const b = bots.find(x => x.id === id); if (!b) return; post({ type: "runs:get", id }); resultViews.open(b, tplOf(b), running.includes(id)); },
});
$("#bPublicaciones").onclick=()=>{pubUI.abrir();post({type:"publicaciones:listar"});};
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

const world = new World($("#c") as unknown as HTMLCanvasElement);
(window as unknown as { __world: World }).__world = world;      // para depurar desde la consola del webview
let wiz: Wiz | null = null;                 // el asistente «Crear conexión» (Tools y MCP)
let cumplidos: RegistroCumplido[] = [];
let bots: Bot[] = [], templates: FlowTemplate[] = [], running: string[] = [], lastRuns: Record<string, LastRun> = {}, connections: Connection[] = [];
let tools: { mcp: McpServerInfo[]; connections: ConnectionInfo[]; skills: SkillInfo[]; presets: McpPreset[]; probing?: boolean; channels?: ChannelsInfo; databases?: DbConnectionInfo[]; accounts?: AccountInfo[]; gruposCuentas?: GrupoCuentas[]; globals?: Array<{ nombre: string; secreto: boolean; sitio?: string; etiqueta?: string; valor?: string; usadaPor: string[] }>; perfiles?: string[]; locales?: RuntimeLocalVista[]; buscandoLocales?: boolean } = { mcp: [], connections: [], skills: [], presets: [] };
let secrets: Record<string, string[]> = {};
// praderas (cajas de bots): `bots` son TODOS los bots; el mundo, la lista y las etiquetas muestran solo los de la pradera activa
let praderas: Pradera[] = [], praderaActiva = "", actividadPraderas: Record<string, Actividad> = {}, marcaNombres: Record<string, string> = {};
// alcance de Publicaciones, Marcas y Gasto: «Esta pradera» o «Todas». Solo de vista; se recuerda en el estado del panel.
let alcance: Alcance = (() => { try { const a = (vscode.getState?.() as { alcance?: unknown } | undefined)?.alcance; return esAlcance(a) ? a : "pradera"; } catch { return "pradera"; } })();
const nombrePraderaActiva = () => praderas.find(p => p.id === praderaActiva)?.name ?? "";
const alcanceIds = () => idsDelAlcance(praderas, bots, praderaActiva, alcance);
const vistaAlcance = () => ({ modo: alcance, pradera: nombrePraderaActiva(), hayVarias: praderas.length > 1 });
function cambiarAlcance(m: Alcance) {
  if (m === alcance) return;
  alcance = m;
  try { const st = vscode.getState?.(); vscode.setState?.({ ...(st && typeof st === "object" && !Array.isArray(st) ? st : {}), alcance }); } catch { /* el estado es una comodidad */ }
  pubUI.repintar();
  if (drawer === "marcas") { if (marcasUI.pestana === "gasto") tablero.abrir(); renderDrawer(); }
}
const vis = (): Bot[] => (praderas.length ? bots.filter(b => praderaDe(praderas, b).id === praderaActiva) : bots);
let webhooks: import("../src/types").WebhookInfo | undefined;
let selected: string | null = null, drawer: "" | "tpl" | "tools" | "vid" | "marcas" = "", night = false, videoCat: VideoCatalog | null = null;
const progress = new Map<string, { index: number; total: number; title: string }>();

// ---------------------------------------------------------------- textos
const KIND_LABEL: Record<string, string> = Object.fromEntries(PERSONA_IDS.map(k => [k, PERSONAJES[k].especie]));
const PRESETS: Array<[string, string]> = [["", "Sin horario"], ["*/5 * * * *", "Cada 5 minutos"], ["*/15 * * * *", "Cada 15 minutos"], ["*/30 * * * *", "Cada 30 minutos"], ["0 * * * *", "Cada hora"], ["0 */2 * * *", "Cada 2 horas"], ["0 9 * * *", "Todos los días a las 09:00"], ["0 9 * * 1-5", "Lunes a viernes a las 09:00"], ["0 9 * * 1", "Los lunes a las 09:00"], ["0 18 * * 5", "Los viernes a las 18:00"]];
const DAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
export function cronHuman(c?: string): string {
  if (!c) return "";
  const p = PRESETS.find(x => x[0] === c); if (p) return p[1].toLowerCase();
  const f = c.trim().split(/\s+/); if (f.length !== 5) return c;
  const [m, h, dom, mon, dow] = f; let r: RegExpMatchArray | null;
  if ((r = m.match(/^\*\/(\d+)$/)) && h === "*" && dom === "*" && mon === "*" && dow === "*") return `cada ${r[1]} min`;
  if (m === "0" && (r = h.match(/^\*\/(\d+)$/)) && dom === "*" && mon === "*" && dow === "*") return `cada ${r[1]} h`;
  if (/^\d+$/.test(m) && /^\d+$/.test(h) && mon === "*") {
    const at = `${h.padStart(2, "0")}:${m.padStart(2, "0")}`;
    if (dom === "*" && dow === "*") return `todos los días ${at}`;
    if (dom === "*" && /^\d$/.test(dow)) return `${DAYS[+dow]} ${at}`;
    if (dom === "*" && (r = dow.match(/^(\d)-(\d)$/))) return `${DAYS[+r[1]]} a ${DAYS[+r[2]]} ${at}`;
    if (/^\d+$/.test(dom) && dow === "*") return `día ${dom} de cada mes ${at}`;
  }
  return c;
}
const tplOf = (b: Bot) => templates.find(t => t.id === b.template?.id);
const trigOf = (t?: FlowTemplate | Flow) => t?.steps[0] as TriggerStep | undefined;
function whenText(b: Bot): string {
  const t = tplOf(b); if (!t) return "";
  const parts = new Set<string>();
  if (b.schedule) parts.add(cronHuman(b.schedule));
  for (const f of flowsOf(t)) {
    const tr = trigOf(f);
    if (tr?.trigger === "cron" && tr.cron && !b.schedule) parts.add(cronHuman(tr.cron));
    if (tr?.trigger === "folder") parts.add("cuando llega un archivo");
    if (tr?.trigger === "drop") parts.add("al soltarle un archivo");
    if (tr?.trigger === "onSave") parts.add("al guardar");
    if (tr?.trigger === "webhook") parts.add("por webhook");
    if (tr?.trigger === "rss") parts.add("cuando hay una entrada nueva");
    if (tr?.trigger === "email") parts.add("cuando llega un correo");
    if (tr?.trigger === "telegram") parts.add("cuando llega un mensaje de Telegram");
  }
  return [...parts].join(" · ") || "a mano";
}
/** Entradas de la plantilla que este bot aún no tiene (sin valor propio, sin valor por defecto, o secreto sin guardar). */
function valorBot(b: Bot, k: string, d: NonNullable<FlowTemplate["vars"]>[string]) {
  if (b.grupoCuentas && d.tipo === "cuenta" && esRedMarca(d.servicio)) return tools.gruposCuentas?.find(g=>g.id===b.grupoCuentas)?.cuentas[d.servicio] ?? "";
  return b.vars[k] ?? d.default;
}
function missingInputs(b: Bot): string[] {
  const t = tplOf(b); if (!t) return [];
  // 0.24.1: solo las OBLIGATORIAS faltan. Antes cualquier entrada sin valor y sin valor de fábrica salía en rojo («Falta: ELEVEN»), aunque la plantilla dijera qué hacer estando vacía.
  return Object.entries(t.vars ?? {}).filter(([k, d]) => esFaltante(d, valorBot(b,k,d), (secrets[b.id] ?? []).includes(k))).map(([k]) => k);
}
/** Lo que los controles de las entradas necesitan saber del IDE: conexiones, cuentas, perfiles de navegador y bases. */
function ctxEntradas(b: Bot, t: FlowTemplate): CtxEntradas {
  return { grupo: b.grupoCuentas ? tools.gruposCuentas?.find(g=>g.id===b.grupoCuentas) : undefined, conexiones: connections, cuentas: tools.accounts ?? [], perfiles: tools.perfiles ?? [], bases: (tools.databases ?? []).map(d => ({ id: d.id, name: d.name })), valores: b.vars, secretos: secrets[b.id] ?? [], motor: b.engine, vars: t.vars ?? {} };
}
const gruposAbiertos: Record<string, boolean> = {};          // qué grupos de entradas dejó abiertos o cerrados la persona (por plantilla y grupo)
/** 0.23.3: las entradas OBLIGATORIAS (no secretas) que siguen vacías: con una así el flujo no parte (el motor lo vuelve a comprobar). */
function obligatoriasVacias(b: Bot): string[] {
  const t = tplOf(b); if (!t) return [];
  return Object.entries(t.vars ?? {}).filter(([k, d]) => d.required === true && !d.secret && !String(valorBot(b,k,d) ?? "").trim()).map(([k]) => k);
}
/** 0.24.1: las entradas de conexión con algo que no es una conexión (p. ej. el id de una voz): frenan la ejecución con la explicación. */
function conexionesInvalidas(b: Bot) { const t = tplOf(b); return t ? conexionesMalas(t.vars ?? {}, { valores: b.vars, conexiones: connections }) : []; }
/** Lleva al campo de una entrada en el panel del bot (lo abre si hace falta) y lo deja marcado y con el foco. */
function irAEntrada(botId: string, nombre: string) {
  if (selected !== botId) select(botId);
  setTimeout(() => { const el = panel.querySelector<HTMLElement>(`[data-var="${CSS.escape(nombre)}"], [data-secret="${CSS.escape(nombre)}"]`); if (!el) return; el.scrollIntoView({ block: "center" }); el.classList.add("miss"); el.closest(".irow")?.classList.add("miss"); el.focus(); }, 60);
}
/** Avisa que falta una entrada obligatoria y lleva a ella. Devuelve true si se frenó la ejecución. */
function frenarPorEntrada(b: Bot): boolean {
  const mal = conexionesInvalidas(b);
  if (mal.length) { toast(`La entrada «${mal[0].nombre}» no tiene una conexión válida: ${mal[0].mensaje}`, "warn"); irAEntrada(b.id, mal[0].nombre); return true; }
  const f = obligatoriasVacias(b); if (!f.length) return false;
  toast(`Falta la entrada «${f[0]}»${f.length > 1 ? ` y ${f.length - 1} más` : ""}: escríbela en el panel de ${b.name} y vuelve a ejecutar.`, "warn");
  irAEntrada(b.id, f[0]); return true;
}
// ---------------------------------------------------------------- 0.24.1: oír una voz (solo la vista previa pública que entrega ElevenLabs; Pradera no sintetiza nada)
let audioVoz: HTMLAudioElement | null = null;
function actualizarOir(sel: HTMLSelectElement) {
  const btn = sel.closest(".irow")?.querySelector<HTMLButtonElement>("[data-oir]"); if (!btn) return;
  const url = sel.selectedOptions[0]?.dataset.preview ?? "";
  if (url) { btn.dataset.url = url; btn.hidden = false; } else { delete btn.dataset.url; btn.hidden = true; }
}
function oirVoz(btn: HTMLButtonElement) {
  const url = btn.dataset.url; if (!url || !/^https:\/\//.test(url)) return;
  try { audioVoz?.pause(); audioVoz = new Audio(url); void audioVoz.play().catch(() => toast("No pude reproducir la vista previa de esa voz.", "warn")); } catch { toast("No pude reproducir la vista previa de esa voz.", "warn"); }
}
/** Lo que se lee de un disparador: las variables de la plantilla ({{vars.ENTRADA}}) se muestran como «ENTRADA», nunca con llaves. */
function trigText(t: FlowTemplate | Flow): string { return trigTextCrudo(t).replace(/\{\{\s*vars\.([A-Za-z0-9_]+)\??\s*\}\}/g, "«$1»"); }
function trigTextCrudo(t: FlowTemplate | Flow): string {
  const tr = trigOf(t);
  switch (tr?.trigger) {
    case "cron": return `Por horario${tr.cron ? " (" + cronHuman(tr.cron) + ")" : ""}`;
    case "folder": return `Cuando llega un archivo a ${tr.path ?? "una carpeta"}${tr.pattern ? " · " + tr.pattern : ""}`;
    case "drop": return "Cuando le sueltas un archivo al bot";
    case "onSave": return `Al guardar ${tr.glob ?? "un archivo"} en el IDE`;
    case "webhook": return "Cuando otro programa le envía datos (webhook)";
    case "rss": return `Cuando aparece una entrada nueva en ${tr.url ?? "un RSS"} · revisa cada ${tr.every ?? 15} min`;
    case "email": return `Cuando llega un correo a ${tr.user ?? "la casilla"} · revisa cada ${tr.every ?? 15} min`;
    case "telegram": return `Cuando le escriben al bot de Telegram${tr.chat ? " · chat " + tr.chat : ""}${tr.prefix ? " · empieza con «" + tr.prefix + "»" : ""}`;
    case "error": return "Cuando falla otro flujo de la plantilla";
    default: return "A mano";
  }
}
function statusOf(b: Bot): { text: string; cls: string } {
  const pr = progress.get(b.id);
  if (b.goal?.estado === "trabajando") return { text: `${goalBadge(b.goal)!.text}${pr ? ` · ${pr.index + 1}/${pr.total} ${pr.title}` : ""}`, cls: "run" };     // mientras cumple un objetivo eso es lo que se ve, también durante cada ejecución
  if (running.includes(b.id) || pr) return { text: pr ? `Trabajando ${pr.index + 1}/${pr.total} · ${pr.title}` : "Trabajando", cls: "run" };
  const ultima = lastRuns[b.id];
  if (publicaciones.some(p => p.botId === b.id && p.estado === "ajustes") ||
      (ultima?.ajusteEditorial && !publicaciones.some(p => p.botId === b.id && p.runId === ultima.runId && p.estado === "corregida"))) return { text: "Montaje pendiente de ajustes", cls: "wait" };
  if (publicaciones.some(p => p.botId === b.id && p.estado === "pendiente")) return { text: "Publicación por revisar", cls: "wait" };
  const gb = goalBadge(b.goal); if (gb) return gb;                      // 0.21.0: la insignia del objetivo (trabajando, esperando, en pausa, agotado)
  if (b.asleep) return { text: "Durmiendo", cls: "sleep" };
  if (missingInputs(b).length) return { text: "Falta configurar", cls: "err" };
  if (conexionesInvalidas(b).length) return { text: "Revisa las entradas", cls: "err" };
  if (ultima && !ultima.ok && !ultima.ajusteEditorial) return { text: "Falló la última vez", cls: "err" };
  return { text: b.template ? "Libre" : "Sin tarea", cls: "" };
}
const ago = (iso: string) => { const s = (Date.now() - Date.parse(iso)) / 1000; return s < 90 ? "hace un momento" : s < 3600 ? `hace ${Math.round(s / 60)} min` : s < 86400 ? `hace ${Math.round(s / 3600)} h` : `hace ${Math.round(s / 86400)} d`; };

// ---------------------------------------------------------------- etiqueta sobre el bot
const MAX_CHIPS = 5;                 // con más bots que esto solo se etiquetan los que importan ahora
const RECENT_MS = 90_000;
let hoverId: string | null = null;
/** ¿Se muestra la etiqueta de este bot? Pocos bots: todas. Muchos: trabajando, recién terminados, anclados, el elegido y el que se señala en la lista. */
function chipVisible(b: Bot): boolean {
  if (vis().length <= MAX_CHIPS) return true;            // el tope de etiquetas es por pradera
  if (b.id === selected || b.id === hoverId || b.id === world.pointedBot || b.pinned) return true;
  if (running.includes(b.id) || progress.has(b.id)) return true;
  const lr = lastRuns[b.id];
  return !!lr && Date.now() - Date.parse(lr.at) < RECENT_MS;
}
world.onChip = (a: Actor) => {
  const b = a.bot, st = statusOf(b), t = tplOf(b);
  a.chip.className = `chip ${st.cls}${selected === b.id ? " sel" : ""}${b.pinned ? " pin" : ""}${chipVisible(b) ? "" : " off"}${a.mini ? " mini" : ""}${a.lift ? " lifted" : ""}`;
  const key = `${b.name}|${t?.name}|${whenText(b)}|${st.text}`;
  if (a.chip.dataset.k === key) return; a.chip.dataset.k = key;
  a.chip.innerHTML = `<b><i></i>${esc(b.name)}</b><span>${t ? esc(t.name) + " · " + esc(whenText(b)) : "sin plantilla"}</span><em>${esc(st.text)}</em>`;
};
const chips = () => world.actors.forEach(a => world.onChip(a));

// ---------------------------------------------------------------- registro
const logEl = $("#log");
const now = () => new Date().toLocaleTimeString("es-CL", { hour12: false, hour: "2-digit", minute: "2-digit" });
/** Los avisos caducan: informativos ~4 s, advertencias y errores ~8 s. El mismo texto repetido renueva el existente (no se apila). */
const AVISO_MS = { info: 4_000, largo: 8_000 };
const avisoTimers = new WeakMap<Element, ReturnType<typeof setTimeout>>();
function log(html: string, cls = "") {
  const ms = cls === "" || cls === "ok" ? AVISO_MS.info : AVISO_MS.largo;
  for (const old of Array.from(logEl.children)) if ((old as HTMLElement).dataset.msg === html && old.className === cls) { clearTimeout(avisoTimers.get(old)); old.remove(); }
  const d = document.createElement("div"); d.className = cls; d.dataset.msg = html; d.innerHTML = `<span class="t">${now()}</span> ${html}`; logEl.prepend(d);
  while (logEl.children.length > 4) logEl.lastChild!.remove();
  avisoTimers.set(d, setTimeout(() => d.remove(), ms));
}
/** Escape / cambio de pantalla: quita los avisos a la vista (el error de la línea de operaciones y los de la bandeja de avisos). Devuelve si había alguno. */
function cerrarAvisos(): boolean { const hubo = carga.cerrarError() || logEl.querySelector(".e,.w") !== null; logEl.querySelectorAll(".e,.w").forEach(d => d.remove()); return hubo; }

function onEvent(e: RunEvent) {
  if (e.type === "run:input") { irAEntrada(e.botId, e.entrada); return; }
  if (e.type === "run:ir") { if (e.destino === "conexiones") { if (drawer !== "tools") openDrawer("tools"); } else { const tp = tplOf(bots.find(x => x.id === e.botId) as Bot); if (tp) editTemplate(tp.id); } return; }          // el aviso de error lleva al lugar donde se corrige          // «Completar la entrada» del aviso del motor
  const b = bots.find(x => x.id === e.botId); const name = `<b>${esc(b?.name ?? "bot")}</b>`;
  if (e.type === "run:start") { if (!running.includes(e.botId)) running.push(e.botId); log(`${name} empezó${e.file ? " con " + esc(e.file) : ""}`); }
  if (e.type === "run:step" && e.status === "start") { progress.set(e.botId, { index: e.index, total: e.total, title: e.step.title }); if (e.index > 0) log(`${name} · ${e.index + 1}/${e.total} ${esc(e.step.title)}`); }
  if (e.type === "run:step" && e.status === "error") log(`${name} · ${esc(e.detail ?? "error")}`, "e");
  if (e.type === "run:end") { running = running.filter(x => x !== e.botId); progress.delete(e.botId); log(`${name} ${e.ajusteEditorial ? "dejó el montaje pendiente de ajustes" : e.ok ? "terminó" : "no pudo terminar"}`, e.ok ? "ok" : "e"); }
  world.event(e);
  editor?.runEvent(e);
  if (selected === e.botId) renderPanel(true);
  renderRoster();
  if (e.type === "run:end") setTimeout(chips, RECENT_MS + 500);      // su etiqueta se retira cuando deja de ser "reciente"
}

// ---------------------------------------------------------------- agregar bot
const ICON: Record<string, string> = {
  samoyedo: `<svg viewBox="0 0 48 48"><path d="M12 14l4 8M36 14l-4 8" /><path d="M11 13c-2 5-1 9 3 11M37 13c2 5 1 9-3 11"/><ellipse cx="24" cy="27" rx="13" ry="12"/><circle cx="19" cy="25" r="1.6" class="f"/><circle cx="29" cy="25" r="1.6" class="f"/><ellipse cx="24" cy="30" rx="2.4" ry="1.8" class="f"/><path d="M24 32v2.5M20.5 35c2 2 5 2 7 0"/></svg>`,
  gata: `<svg viewBox="0 0 48 48"><path d="M12 22V9l8 7M36 22V9l-8 7"/><ellipse cx="24" cy="27" rx="13" ry="11.5"/><ellipse cx="19" cy="26" rx="1.5" ry="2.3" class="f"/><ellipse cx="29" cy="26" rx="1.5" ry="2.3" class="f"/><path d="M22.8 31h2.4L24 32.4zM24 32.4c-1 2-3 2-4 1M24 32.4c1 2 3 2 4 1M8 28h6M8 32l6-1M40 28h-6M40 32l-6-1"/></svg>`,
  robot: `<svg viewBox="0 0 48 48"><path d="M24 9V5"/><circle cx="24" cy="4" r="1.8" class="a"/><path d="M13 21a11 11 0 0 1 22 0z"/><rect x="16" y="14.5" width="16" height="5" rx="2.5" class="f"/><circle cx="20.5" cy="17" r="1.3" class="a"/><circle cx="27.5" cy="17" r="1.3" class="a"/><rect x="14" y="22.5" width="20" height="15" rx="4"/><path d="M19 27h4v4h6" class="a"/><path d="M14 26c-4 1-5 5-4 8M34 26c4 1 5 5 4 8"/><rect x="16" y="39" width="6" height="4" rx="1"/><rect x="26" y="39" width="6" height="4" rx="1"/></svg>`,
};
ICON.zorro = `<svg viewBox="0 0 48 48"><path d="M11 24 10 8l11 11h6L38 8l-1 16 4 5-17 11-17-11z"/><path class="a" d="M12 26l12 11 12-11"/><circle class="f" cx="18" cy="26" r="1.8"/><circle class="f" cx="30" cy="26" r="1.8"/><circle class="f" cx="24" cy="35" r="1.9"/></svg>`;
ICON.mapache = `<svg viewBox="0 0 48 48"><path d="M12 21c-7-6 1-12 7-6a19 19 0 0 1 11 0c6-6 13 0 7 6l3 8c1 7-9 10-16 10S7 36 8 29z"/><path class="f" d="M11 25q8-7 13 3-6 7-12 2zm26 0q-8-7-13 3 6 7 12 2z"/><path class="a" d="M16 27h2m12 0h2"/><circle class="f" cx="24" cy="33" r="2.1"/></svg>`;
const addPop = $("#addPop"), bAdd = $("#bAdd");
$("#bGoalBot").onclick = () => run("goal:newBot", "crear el bot con objetivo", $("#bGoalBot"), { type: "goal:newBot" });
addPop.innerHTML = PERSONA_IDS.map(k => `<button role="menuitem" data-kind="${k}">${ICON[k]}<b>${PERSONAJES[k].nombre}</b><span>${PERSONAJES[k].especie}</span></button>`).join("");
function togglePop(open?: boolean) { const o = open ?? addPop.hidden; addPop.hidden = !o; bAdd.setAttribute("aria-expanded", String(o)); if (o) $<HTMLButtonElement>("button", addPop).focus(); }
bAdd.onclick = e => { e.stopPropagation(); togglePop(); };
addPop.querySelectorAll<HTMLButtonElement>("[data-kind]").forEach(b => (b.onclick = () => { run("bot:add", "agregar el bot", $("#bAdd"), { type: "bot:add", kind: b.dataset.kind!, position: [(Math.random() - .5) * 5, (Math.random() - .5) * 4 + 1] }); togglePop(false); }));
document.addEventListener("click", e => { if (!addPop.hidden && !addPop.contains(e.target as Node)) togglePop(false); });

// ---------------------------------------------------------------- panel del bot
const panel = $("#panel");
const SWATCHES = ["#ff8a3d", "#ff5d8f", "#7a5cff", "#3aa7ff", "#2fbf8f", "#ffc83d", "#ef4444", "#2b2440"];
const ANIM_LABEL: Record<string, string> = { auto: "Pasear", idle: "Quieto", walk: "Caminar", work: "Trabajar", sleep: "Dormir", celebrate: "Celebrar", wave: "Saludar", water: "Regar", upright: "En dos patas", carry: "Cargar", scan: "Mirar alrededor", lift: "Recoger", place: "Dejar objeto", pet: "Acariciar", hide: "Agazaparse" };
let panelKey = "", confirmDel = false, openRun = "";
const runsOf: Record<string, RunRecord[]> = {};
let inspector: InspectorHandle | undefined;      // inspector de ejecuciones abierto (0.20)
const TRIG_TXT: Record<string, string> = { manual: "a mano", cron: "por horario", folder: "llegó un archivo", drop: "archivo soltado", onSave: "al guardar", webhook: "webhook", rss: "entrada nueva del RSS", email: "llegó un correo", telegram: "mensaje de Telegram", error: "por una falla" };
const dur = (ms: number) => (ms < 1000 ? `${ms} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`);
const when = (iso: string) => { const d = new Date(iso), today = new Date().toDateString() === d.toDateString(); return (today ? "hoy " : d.toLocaleDateString("es-CL", { day: "numeric", month: "short" }) + " ") + d.toLocaleTimeString("es-CL", { hour12: false, hour: "2-digit", minute: "2-digit" }); };
function select(id: string | null) { cerrarAvisos(); if (id && !bots.some(b => b.id === id)) id = null; selected = id; confirmDel = false; openRun = ""; world.select(id); renderPanel(true); if (id && drawer) openDrawer(""); renderRoster(); if (id) post({ type: "runs:get", id }); }
world.onSelect = select;

// ---------------------------------------------------------------- lista de bots (derecha)
const roster = $("#roster");
const PIN_SVG = `<svg viewBox="0 0 16 16"><path d="M9.5 2.5l4 4-2.2.6-2.3 2.3.3 3.1-1.1 1.1-2.6-2.6L2.5 14l-.5-.5 3-3.1L2.4 7.8l1.1-1.1 3.1.3 2.3-2.3z"/></svg>`;
let rosterKey = "", rosterOpen = true;
const rank = (b: Bot) => (running.includes(b.id) || progress.has(b.id) ? 0 : b.pinned ? 1 : lastRuns[b.id] && !lastRuns[b.id].ok ? 2 : b.asleep ? 4 : 3);
/** Modo limpio: el mismo estado que la lista «Bots» (statusOf), en versión compacta. Solo pinta con el modo activo. */
let limpioKey = "";
function renderLimpio() {
  const ul = $<HTMLUListElement>("#limpioBots");
  if (!document.body.classList.contains("limpio")) { ul.hidden = true; limpioKey = ""; return; }
  const html = indicadorHtml(vis().map(b => ({ id: b.id, name: b.name, st: statusOf(b), ultimaOk: lastRuns[b.id]?.ok })), esc);
  ul.hidden = !html;
  if (html !== limpioKey) { limpioKey = html; ul.innerHTML = html; }
}
function ponerLimpio(on: boolean, guardar = true) {
  document.body.classList.toggle("limpio", on);
  const b = $<HTMLButtonElement>("#bLimpio");
  b.setAttribute("aria-pressed", String(on));
  b.setAttribute("aria-label", on ? "Modo limpio activo: mostrar los menús" : "Modo limpio: ocultar los menús");
  if (on && drawer) openDrawer("");
  if (guardar) { try { const st = vscode.getState?.(); vscode.setState?.({ ...(st && typeof st === "object" && !Array.isArray(st) ? st : {}), limpio: on }); } catch { /* el estado es una comodidad */ } }
  renderLimpio();
}
function renderRoster() { renderRosterLista(); renderLimpio(); }
function renderRosterLista() {
  if (selected || drawer || (!vis().length && !cumplidos.length)) { roster.hidden = true; rosterKey = ""; return; }
  const list = [...vis()].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const rows = list.map(b => ({ b, st: statusOf(b), t: tplOf(b) }));
  const key = JSON.stringify([rosterOpen, [...world.sinFigura], praderas.length > 1 ? bots.length : 0, cumplidos.map(c => [c.botId, c.fecha]), rows.map(r => [r.b.id, r.b.name, r.b.pinned, r.st, r.t?.name, whenText(r.b)])]);
  roster.hidden = false;
  if (key === rosterKey) return; rosterKey = key;
  const working = rows.filter(r => r.st.cls === "run").length;
  const sinFig = rows.filter(r => world.sinFigura.has(r.b.id)).length;
  const keep = roster.querySelector<HTMLElement>(".rlist")?.scrollTop ?? 0;
  roster.innerHTML = `<button class="rhead" id="rToggle" aria-expanded="${rosterOpen}" title="${praderas.length > 1 ? `Bots de «${esc(nombrePraderaActiva())}» (hay ${bots.length} en total, en ${praderas.length} praderas)` : "Bots de esta pradera"}"><b>Bots</b><span>${vis().length}${working ? ` · ${working} trabajando` : ""}${sinFig ? ` · ${sinFig} sin figura` : ""}</span><i class="chev ${rosterOpen ? "up" : ""}"></i></button>
    ${rosterOpen ? `<div class="rlist">${rows.map(({ b, st, t }) => `<div class="rrow ${st.cls}" data-id="${esc(b.id)}">
      <button class="rmain" data-open="${esc(b.id)}" title="Ver detalle de ${esc(b.name)}"><i class="dot"></i><span class="rtxt"><b>${esc(b.name)}</b><span>${t ? esc(t.name) : "sin plantilla"}</span></span><em>${esc(st.cls === "run" ? st.text.replace(/^Trabajando ?/, "") || "trabajando" : st.text)}</em></button>
      <button class="rpin ${b.pinned ? "on" : ""}" data-pin="${esc(b.id)}" aria-pressed="${!!b.pinned}" title="${b.pinned ? "Quitar ancla" : "Anclar: priorizar su etiqueta"}" aria-label="${b.pinned ? "Quitar ancla de" : "Anclar a"} ${esc(b.name)}">${PIN_SVG}</button>
    </div>`).join("")}</div>${vis().length > MAX_CHIPS ? `<p class="rnote">En la pradera se etiquetan solo los que trabajan, los recién terminados y los anclados.</p>` : ""}${cumplidos.length ? `<details class="rdone"><summary>Bots que ya cumplieron <span>${cumplidos.length}</span></summary><ul>${cumplidos.map(c => `<li><b>${esc(c.nombre)}</b> <time>${esc(new Date(c.fecha).toLocaleDateString("es-CL"))}</time><p>${esc(c.meta)}</p><p><b>Resultado:</b> ${esc(c.resultado)}</p><small>${c.vueltas} vuelta${c.vueltas === 1 ? "" : "s"}${c.usd !== undefined ? ` · US$ ${c.usd.toFixed(2)}` : ""}${c.plantilla ? ` · dejó la plantilla ${esc(c.plantilla.nombre ?? c.plantilla.id)}` : ""}</small></li>`).join("")}</ul></details>` : ""}` : ""}`;
  $("#rToggle").onclick = () => { rosterOpen = !rosterOpen; renderRoster(); $("#rToggle").focus(); };
  roster.querySelectorAll<HTMLElement>(".rrow").forEach(row => {
    const id = row.dataset.id!;
    row.onmouseenter = () => { hoverId = id; world.setHover(id); chips(); };
    row.onmouseleave = () => { if (hoverId === id) { hoverId = null; world.setHover(null); chips(); } };
    $("[data-open]", row).onclick = () => { hoverId = null; world.setHover(null); select(id); };
    $("[data-pin]", row).onclick = () => { const b = bots.find(x => x.id === id); if (b) post({ type: "bot:update", bot: { id, pinned: !b.pinned } }); };
  });
  const rl = roster.querySelector<HTMLElement>(".rlist"); if (rl) rl.scrollTop = keep;
}

function fichaCuenta(a: AccountInfo): string { const def = SERVICES[a.service], secs = def.fields.filter(f => f.secret && !f.auto); return `<details class="line mcp"><summary><i class="dot ${a.ready ? "ok" : "off"}"></i><div><b>${esc(a.name)}</b><span>${esc(def.label)}${a.fields.channelName ? " · " + esc(a.fields.channelName) : ""}${a.fields.email ? " · " + esc(a.fields.email) : ""}${a.fields.bucket ? " · " + esc(a.fields.bucket) : ""}${a.service==="linkedin" && a.fields.username ? " · " + esc(a.fields.username) : ""}${a.service==="tiktok" && a.fields.username ? " · @" + esc(a.fields.username) + (a.fields.displayName ? " · " + esc(a.fields.displayName) : "") : ""} · ${a.ready ? "lista" : a.service==="linkedin"||a.service==="youtube"||a.service==="tiktok" ? "falta conectar" : "falta una clave"}</span></div>
        <button class="btn sm" data-actest="${esc(a.id)}">Probar</button>${a.id === LINKEDIN_CANAL ? "" : `<button class="btn sm danger" data-acdel="${esc(a.id)}">Quitar</button>`}</summary>
        ${a.service === "linkedin" ? `<button class="btn sm pri" data-linkedin-connect="${esc(a.id)}">Conectar LinkedIn</button>` : ""}
        ${a.service==="tiktok"?`<div class="row"><label>Client key de TikTok<input data-tiktok-key="${esc(a.id)}" value="${esc(a.fields.clientKey??"")}" maxlength="256" autocomplete="off"></label><button class="btn sm" data-tiktok-key-save="${esc(a.id)}">Guardar client key</button></div>`:""}
        <div class="row">${secs.map(f => `<button class="btn sm" data-acsec="${esc(a.id)}|${esc(f.key)}">${a.secretsSet[f.key] ? "Cambiar" : "Definir"} ${esc(f.label.toLowerCase())}</button>`).join("")}${a.service==="youtube"?`<button class="btn sm pri" data-youtube-connect="${esc(a.id)}" ${a.secretsSet.client?"":"disabled"}>Conectar YouTube</button>`:""}${a.service==="tiktok"?`<button class="btn sm pri" data-tiktok-connect="${esc(a.id)}" ${a.fields.clientKey&&a.secretsSet.clientSecret?"":"disabled"}>Conectar TikTok</button>`:""}</div>
        <p class="help">${esc(def.help)}</p></details>`; }

function renderPanel(force = false) {
  const b = bots.find(x => x.id === selected);
  if (!b) { resultViews.sync(undefined, undefined, false); panel.hidden = true; panelKey = ""; return; }
  const st = statusOf(b), t = tplOf(b), lr = lastRuns[b.id], busy = st.cls === "run", esperaRev = publicaciones.filter(p => p.botId === b.id && p.estado === "pendiente").length;   // 0.37.11: con una publicación esperando tu revisión no se dice «falló»
  resultViews.sync(b, t, busy);
  const fl = t ? flowsOf(t) : [], vars = Object.entries(t?.vars ?? {}), missing = missingInputs(b);
  // Destinos del bot: una casilla por red con tarjeta de destino en la plantilla. Desmarcar apaga esa red solo en este bot.
  const redesBot = redesDePlantilla(fl.flatMap(f => f.steps));
  const apagadaEn = (r: string) => destinosGlobales.includes(r) ? "global" : b.destinos?.[r as keyof typeof NOMBRES_REDES_VIDEO] === false ? "bot" : "";
  const destinosHtml = redesBot.length ? `<fieldset class="pub-destinos"><legend>Destinos activos</legend>${redesBot.map(r => `<label class="tchk" ${apagadaEn(r) === "global" ? 'title="Apagado para todos los bots en los ajustes de Pradera"' : ""}><input type="checkbox" data-destino="${r}" ${apagadaEn(r) ? "" : "checked"} ${apagadaEn(r) === "global" ? "disabled" : ""}>${NOMBRES_REDES_VIDEO[r]}</label>`).join("")}<p class="help">${[redesBot.some(r => apagadaEn(r) === "global") ? `Apagados para todos los bots (ajuste «pradera.publicaciones.destinosApagados»): ${redesBot.filter(r => apagadaEn(r) === "global").map(r => NOMBRES_REDES_VIDEO[r]).join(", ")}.` : "", redesBot.some(r => apagadaEn(r) === "bot") ? `Apagados en este bot: ${redesBot.filter(r => apagadaEn(r) === "bot").map(r => NOMBRES_REDES_VIDEO[r]).join(", ")}.` : "", redesBot.some(r => apagadaEn(r)) ? "Sus tarjetas se omiten y el resto del flujo sigue." : "Este bot publica en todas las redes de su plantilla."].filter(Boolean).join(" ")}</p></fieldset>` : "";
  const tplCron = fl.map(f => trigOf(f)).find(tr => tr?.trigger === "cron")?.cron;
  // "Darle un archivo" solo tiene sentido si algún flujo espera uno (disparador de archivo o usa {{trigger.…}})
  const wantsFile = fl.some(f => ["folder", "drop", "onSave"].includes(trigOf(f)?.trigger ?? "") || JSON.stringify(f.steps).includes("{{trigger."));
  const myRuns = runsOf[b.id] ?? [];
  const retoma = t ? corridaRetomableDeFicha(myRuns, lr) : undefined;
  const revisionDeRetoma = retoma && publicaciones.some(p => p.botId === b.id && p.estado === "pendiente" && (p.runId === retoma || p.puntoId === retoma));
  const key = JSON.stringify([myRuns.map(r => r.id), b, st, lr, esperaRev, retoma, revisionDeRetoma, templates.map(x => [x.id, x.version, x.name]), connections.map(c => c.id), confirmDel, world.clips(b.id), secrets[b.id], t?.vars, fl.map(f => f.name), webhooks?.hooks[b.id], webhooks?.listening, webhooks?.error, connections.map(c => [c.id, c.name, c.kind, c.voice, c.voices, c.savedVoices, c.models?.length, c.modelsError?.at]), tools.accounts, tools.gruposCuentas, tools.perfiles, tools.databases?.map(d => d.id)]);
  if (!force && key === panelKey) return;
  // no pisar lo que se está escribiendo: solo se pospone si hay un campo de texto con cambios sin confirmar
  const ae = document.activeElement as HTMLInputElement | null;
  if (!force && ae && panel.contains(ae) && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA") && ae.type !== "color" && ae.value !== ae.defaultValue) return;
  if (!force && writingGoal(ae)) return;
  const refocus = ae && panel.contains(ae) ? (ae.id ? `#${ae.id}` : ae.dataset?.var ? `[data-var="${ae.dataset.var}"]` : "") : "";
  const scroll = panel.scrollTop;
  panelKey = key;
  const custom = !!b.schedule && !PRESETS.some(p => p[0] === b.schedule);
  const clips = ["auto", ...world.clips(b.id).filter(c => c !== "walk" && c !== "run")];
  panel.hidden = false;
  panel.innerHTML = `
    <div class="phead"><button class="back" id="pBack" aria-label="Volver a la lista de bots">‹ Bots</button><span class="pill ${st.cls}">${esc(st.text)}</span>
      ${goalHeaderHtml(b.goal)}
      <button class="rpin ${b.pinned ? "on" : ""}" id="pPin" aria-pressed="${!!b.pinned}" title="${b.pinned ? "Quitar ancla" : "Anclar: priorizar su etiqueta"}" aria-label="Anclar">${PIN_SVG}</button><button class="x" id="pClose" aria-label="Cerrar panel">×</button></div>
    <input id="pName" class="name" value="${esc(b.name)}" maxlength="24" aria-label="Nombre del bot" spellcheck="false">
    <div class="sub">${esc(KIND_LABEL[b.kind] ?? b.kind)}${lr ? ` · última vez ${ago(lr.at)}${lr.ajusteEditorial ? " (montaje observado)" : lr.ok ? "" : esperaRev ? " (espera tu revisión)" : " (falló)"}` : (b.goal?.estado === "trabajando" ? " · trabajando en su objetivo" : " · aún no ha trabajado")}</div>
    ${b.goal?.text ? `<div class="sub goal-line" title="Objetivo del bot">Objetivo: ${esc(b.goal.text.length > 160 ? b.goal.text.slice(0, 159) + "…" : b.goal.text)}</div>` : ""}
    ${lr && !lr.ok && esperaRev ? `<div class="espera-linea" role="status" title="${esc(lr.error ?? "")}">Espera tu revisión: ${esperaRev} ${esperaRev === 1 ? "publicación pendiente" : "publicaciones pendientes"} en Publicaciones.</div>` : lr && !lr.ok && lr.error ? `<div class="errbox">${esc(lr.error)}</div>` : ""}
    ${accionesRecuperacion(b.id, retoma, busy, !!revisionDeRetoma)}
    <div class="acts" style="${wantsFile ? "" : "grid-template-columns:1fr"}">
      <button class="btn pri" id="pRun" data-op="bot:run:${esc(b.id)}" ${busy || !t ? "disabled" : ""}>${busy ? "Trabajando…" : "Ejecutar ahora"}</button>
      <button class="btn rv-open" id="pResults">Dashboard</button>
      ${wantsFile ? `<button class="btn" id="pFile" ${busy ? "disabled" : ""} title="Ejecuta la plantilla con un archivo como entrada">Darle un archivo</button>` : ""}
    </div>
    ${praderas.length > 1 ? `<label>Pradera<select id="pPra" aria-label="Pradera donde vive ${esc(b.name)}">${praderas.map(p => `<option value="${esc(p.id)}" ${p.id === praderaDe(praderas, b).id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>` : ""}
    <label>Plantilla · lo que repite<select id="pTpl"><option value="">Sin plantilla</option>${templates.filter(x => !esBorradorObjetivo(x.id) || x.id === t?.id).map(x => `<option value="${esc(x.id)}" ${x.id === t?.id ? "selected" : ""}>${esc(x.name)}${modoDe(x) ? " · " + MODO_TXT[modoDe(x)!] : ""}</option>`).join("")}</select></label>
    <div class="tplbar" role="group" aria-label="Plantilla de ${esc(b.name)}"><button class="btn sm" id="pTplVer" ${t ? "" : "disabled"} title="Mira sus tarjetas, explicadas una por una, sin poder cambiar nada">Ver plantilla</button><button class="btn sm" id="pTplEdit" ${t ? "" : "disabled"} title="${t && fabrica[t.id] !== undefined ? "Es de fábrica: edita una copia propia de este bot" : "Abre el editor de flujos sobre esta plantilla"}">Editar</button><button class="btn sm pri" id="pTplAsk" ${t ? "" : "disabled"} title="Abre el chat con el agente ya enfocado en esta plantilla">Pedir un cambio</button>${t && volverAOriginal(b, t) ? `<button class="btn sm" id="pTplOrig" title="Deja de usar la copia propia y vuelve a «${esc(volverAOriginal(b, t)!.name)}», que recibe las actualizaciones. La copia se conserva en Plantillas.">Volver a la plantilla original</button>` : ""}</div>
    ${t && fabrica[t.id] !== undefined ? `<p class="ihelp tplnota">Plantilla de fábrica: al editarla o pedir un cambio se crea una copia propia de ${esc(b.name)}; la de fábrica no se toca.</p>` : ""}
    <label>Marca<select id="pGrupo"><option value="">Usar las cuentas de la plantilla</option>${(tools.gruposCuentas ?? []).map(g => `<option value="${esc(g.id)}" ${b.grupoCuentas===g.id?"selected":""}>${esc(g.nombre)}</option>`).join("")}</select></label>
    ${copiarMarcaHtml(b, tools.gruposCuentas ?? [], redesBot)}
    <div class="pub-config"><label>Publicaciones<select id="pPublication" aria-label="Modo de publicación"><option value="revision" ${b.publicacion!=="directo" && b.publicacion!=="juez"?"selected":""}>Publicar con revisión</option><option value="juez" ${b.publicacion==="juez"?"selected":""}>Publicar videos aprobados por el juez</option><option value="directo" ${b.publicacion==="directo"?"selected":""}>Publicar directamente</option></select></label><p class="help">${b.publicacion==="juez"?"El juez evalúa el montaje de Homura. Si aprueba el archivo, se envía a las redes configuradas de la corrida principal.":b.publicacion==="directo"?"Este bot envía sus publicaciones sin esperar tu revisión de cada pieza.":"Revisa el texto completo, las imágenes y el video en Pradera antes del envío."}</p>${destinosHtml}${cadenciaHtml(b, redesBot.filter(r => !apagadaEn(r)), (tools.accounts ?? []).map(a => ({ id: a.id, name: a.name, service: a.service })))}<button class="btn sm" id="pPublicaciones">Ver publicaciones${publicaciones.some(p=>p.botId===b.id&&p.estado==="pendiente")?" pendientes":""}</button></div>
    ${!t ? `<div class="trig">Elige una plantilla o pídele una al agente.</div>` : fl.length === 1 ? `<div class="trig">${esc(trigText(fl[0]))}</div>`
      : `<div class="flows">${fl.map(f => `<div class="frow"><span><b>${esc(f.name)}</b><small>${esc(trigText(f))}</small></span><button class="btn sm" data-flow="${esc(f.id)}" ${busy ? "disabled" : ""}>Ejecutar</button></div>`).join("")}</div>`}
    ${t && vars.length ? `<div class="inputs"><div class="ihead">Entradas<small>lo que ${esc(b.name)} necesita para esta plantilla</small></div>${entradasHtml(t.vars ?? {}, ctxEntradas(b, t), t.id, gruposAbiertos)}${t.vars?.VOZ && t.vars?.ELEVEN ? `<p class="ihelp">Crea una plantilla propia para este bot con la voz, personajes, música ElevenLabs y enfoque técnico elegidos.</p><button type="button" class="btn sm" id="pPerfilMultimedia">Guardar perfil técnico de este bot</button>` : ""}${missing.length ? `<p class="iwarn">Falta: ${missing.map(esc).join(", ")}</p>` : ""}${(() => { const mal = conexionesInvalidas(b); return mal.length ? `<p class="iwarn">Revisa: ${mal.map(x => esc(x.nombre)).join(", ")}</p>` : ""; })()}</div>` : ""}
    ${(() => { const hk = webhooks?.hooks[b.id]; if (!t || !hk?.length) return "";
      const state = b.asleep ? `<p class="iwarn">${esc(b.name)} está durmiendo: no recibe webhooks hasta que lo despiertes.</p>`
        : webhooks!.error ? `<p class="iwarn">No se pudo abrir el puerto ${webhooks!.port}: ${esc(webhooks!.error)}. Cámbialo en Ajustes → pradera.webhook.port.</p>`
        : webhooks!.listening ? "" : `<p class="iwarn">El servidor de webhooks se está iniciando…</p>`;
      return `<div class="inputs hooks"><div class="ihead">Webhook<small>otro programa le envía datos a ${esc(b.name)} con un POST a esta dirección (solo desde este equipo)</small></div>${hk.map(h => `<div class="irow col"><span class="ilabel">${hk.length > 1 ? esc(h.name) : "Dirección"}</span><input class="hookurl" readonly value="${esc(h.url)}" aria-label="Dirección del webhook ${esc(h.name)}" spellcheck="false">
        <span class="hookbtns"><button class="btn sm" data-hook="${esc(h.flow)}" data-what="url">Copiar dirección</button><button class="btn sm" data-hook="${esc(h.flow)}" data-what="curl" title="Un comando listo para probar desde la terminal; incluye el token">Copiar curl de ejemplo</button></span></div>`).join("")}
        <div class="irow"><span class="ilabel">Token<small>va en la cabecera x-pradera-token · se guarda cifrado</small></span><button class="btn sm" id="pHookToken" title="El token actual deja de servir">Regenerar</button></div>${state}</div>`; })()}
    <label>Horario<select id="pSched">${PRESETS.map(p => `<option value="${p[0]}" ${p[0] === (b.schedule ?? "") ? "selected" : ""}>${p[0] === "" && tplCron ? `El de la plantilla (${esc(cronHuman(tplCron))})` : p[1]}</option>`).join("")}<option value="__c" ${custom ? "selected" : ""}>Personalizado (cron)…</option></select></label>
    <input id="pCron" placeholder="min hora día mes día-semana" value="${esc(b.schedule ?? "")}" ${custom ? "" : "hidden"} aria-label="Expresión cron" spellcheck="false">
    <label ${world.hasTint(b.id) ? "" : "hidden"}>Color<div class="sw" id="pColors">
      <button class="s none ${!b.color ? "on" : ""}" data-c="" title="Color original" aria-label="Color original"></button>
      ${SWATCHES.map(c => `<button class="s ${b.color === c ? "on" : ""}" style="--c:${c}" data-c="${c}" aria-label="Color ${c}"></button>`).join("")}
      <input type="color" id="pColor" value="${esc(b.color ?? "#ff8a3d")}" title="Otro color" aria-label="Otro color">
    </div></label>
    <label>Animación<div class="seg" id="pAnims">${clips.map(c => `<button class="${(b.idleAnim ?? "auto") === c ? "on" : ""}" data-a="${c}">${ANIM_LABEL[c] ?? c}</button>`).join("")}</div></label>
    ${objetivoHtml(b, connections.filter(c => (c as { kind?: string }).kind !== "image" && (c as { kind?: string }).kind !== "voice" && (c as { kind?: string }).kind !== "elevenlabs" && (c as { kind?: string }).kind !== "imagelocal"))}
    <div class="runs"><div class="ihead">Ejecuciones<small>${myRuns.length ? `últimas ${myRuns.length}` : ""}</small>${myRuns.length ? `<button id="pRunsInspect" title="Línea de tiempo, entradas, tokens y tiempos de cada ejecución">inspector</button><button id="pRunsClear">borrar historial</button>` : ""}</div>
      ${myRuns.length ? myRuns.slice(0, 10).map(r => {
        const editorial = resultadoPublicacionRun(r);
        return `<details class="run ${r.ok || publicaciones.some(p => p.botId === b.id && p.runId === r.id && p.estado === "pendiente") ? "" : "bad"}" data-run="${esc(r.id)}" ${openRun === r.id ? "open" : ""}>
        <summary><i class="dot ${editorial ? "warn" : r.ok ? "ok" : "bad"}"></i><b>${r.ajusteEditorial || publicaciones.some(p => p.botId === b.id && p.runId === r.id && p.estado === "ajustes") ? "Montaje pendiente de ajustes" : editorial?.etiqueta ?? (r.ok ? "Bien" : publicaciones.some(p => p.botId === b.id && p.runId === r.id && p.estado === "pendiente") ? "Espera tu revisión" : "Falló")}</b><span>${esc(when(r.at))} · ${esc(TRIG_TXT[r.trigger] ?? r.trigger)}${r.file ? " · " + esc(r.file) : ""}${r.flow ? " · " + esc(r.flow) : ""}</span><em>${dur(r.ms)}</em></summary>
        <div class="rsteps">${r.ajusteEditorial ? `<div class="iwarn">${esc(r.ajusteEditorial)}</div>` : ""}${r.error && !r.steps.some(s => s.error) ? `<div class="errbox">${esc(r.error)}</div>` : ""}
          ${r.steps.map((s, i) => `<div class="rstep ${s.status}"><div><i></i><b>${i + 1}. ${esc(s.title)}</b>${s.saveAs ? `<code>${esc(s.saveAs)}</code>` : ""}<small>${dur(s.ms)}</small></div>${s.error ? `<pre>${esc(s.error)}</pre>` : s.output ? `<pre>${esc(s.output.length > 700 ? s.output.slice(0, 700) + "\n…" : s.output)}</pre>` : ""}</div>`).join("")}
          <div class="rfoot">${r.retomable && !r.ok ? `<button class="btn sm pri" data-retomar="${esc(r.id)}" title="Vuelve a ejecutar la tarjeta que falló y sigue; lo ya hecho se conserva">Retomar desde donde falló</button><button class="btn sm" data-retomar-desde="${esc(r.id)}">Retomar desde…</button>` : ""}<button class="btn sm" data-runopen="${esc(r.id)}">Ver completo</button></div></div></details>`;
      }).join("")
        : `<p class="rnone">Aún no hay ejecuciones. Aquí verás qué trajo cada tarjeta y cómo le fue.</p>`}</div>
    <label>Conexión de IA<select id="pEngine">${connections.filter(c => c.kind !== "image" && c.kind !== "voice" && c.kind !== "elevenlabs" && c.kind !== "imagelocal").map(c => `<option value="${esc(c.id)}" ${c.id === b.engine ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
    ${modeloBotHtml(connections.find(c => c.id === b.engine), b.engineModel)}
    <div class="foot">
      <button class="btn" id="pSleep">${b.asleep ? "Despertar" : "Dormir"}</button>
      <button class="btn" id="pEdit" ${t ? "" : "disabled"}>Editar flujo</button>
      <button class="btn danger" id="pDel">${confirmDel ? "¿Seguro? Quitar" : "Quitar"}</button>
    </div>`;
  // Las secciones del bot se pliegan por separado y guardan su preferencia por bot.
  const bs = accStore.leer().s;
  const sectionKey = (id: string) => `bot:${b.id}:${id}`;
  const wrapSection = (id: string, title: string, nodes: Element[], defaultOpen: boolean) => {
    if (!nodes.length) return;
    const key = sectionKey(id), box = document.createElement("details"); box.className = "bot-acc"; box.dataset.bsec = id;
    box.innerHTML = `<summary><b>${esc(title)}</b><span class="acc-arrow" aria-hidden="true"></span></summary><div class="bot-acc-body"></div>`;
    const first = nodes[0]; panel.insertBefore(box, first);
    const body = box.querySelector<HTMLElement>(".bot-acc-body")!; nodes.forEach(n => body.appendChild(n));
    box.open = bs[key] ?? defaultOpen;
    box.addEventListener("toggle", () => { const state = accStore.leer(); state.s[key] = box.open; accStore.guardar(state); });
  };
  const top = Array.from(panel.children);
  const actsAt = top.findIndex(x => x.classList.contains("acts")), goalAt = top.findIndex(x => x.classList.contains("goal"));
  if (actsAt >= 0 && goalAt > actsAt) wrapSection("config", "Configuración", top.slice(actsAt + 1, goalAt), true);
  const goal = panel.querySelector<HTMLElement>(".goal");
  const goalTitle = b.goal ? goalBadge(b.goal)?.text ?? `Objetivo · ${{ inactivo: "sin iniciar", cumplido: "cumplido", imposible: "imposible", detenido: "detenido", agotado: "agotado", pausado: "en pausa", trabajando: "trabajando", esperando: "te necesita" }[b.goal.estado]}` : "Objetivo";
  if (goal) wrapSection("goal", goalTitle, [goal], !b.goal || ["trabajando", "esperando"].includes(b.goal.estado));
  const runs = panel.querySelector<HTMLElement>(".runs");
  if (runs) wrapSection("runs", `Ejecuciones${myRuns.length ? ` · ${myRuns.length}` : ""}`, [runs], false);
  const engineLabel = panel.querySelector<HTMLElement>("#pEngine")?.closest("label");
  const modelLabel = panel.querySelector<HTMLElement>("#pModel")?.closest("label");
  wrapSection("engine", "Conexión y modelo", [engineLabel, modelLabel, ...Array.from(panel.querySelectorAll<HTMLElement>("#pModelExtra, #pModelEstado"))].filter((x): x is HTMLElement => x instanceof HTMLElement), false);
  const up = (patch: Partial<Bot>) => post({ type: "bot:update", bot: { id: b.id, ...patch } });
  $<HTMLSelectElement>("#pPublication").onchange=e=>up({publicacion:(e.target as HTMLSelectElement).value as Bot["publicacion"]});
  { const casillas = Array.from(document.querySelectorAll<HTMLInputElement>("[data-destino]")); for (const c of casillas) c.onchange = () => up({ destinos: Object.fromEntries(casillas.filter(x => x.disabled ? b.destinos?.[x.dataset.destino as keyof typeof NOMBRES_REDES_VIDEO] === false : !x.checked).map(x => [x.dataset.destino!, false])) }); }
  $("#pPublicaciones").onclick=()=>{pubUI.abrir(b.id);post({type:"publicaciones:listar"});};
  montarCadencia(panel, b.id, m => post(m));
  $("#pClose").onclick = () => select(null);
  const openResults = panel.querySelector<HTMLButtonElement>("#pResults");
  if (openResults) openResults.onclick = () => resultViews.open(b, t, busy);
  const pauseGoal = panel.querySelector<HTMLButtonElement>("#pGoalPause");
  if (pauseGoal) pauseGoal.onclick = () => post({ type: "goal:pause", id: b.id });
  const stopGoal = panel.querySelector<HTMLButtonElement>("#pGoalStop");
  if (stopGoal) stopGoal.onclick = () => post({ type: "goal:stop", id: b.id });
  const resumeGoal = panel.querySelector<HTMLButtonElement>("#pGoalResume");
  if (resumeGoal) resumeGoal.onclick = () => post({ type: "goal:continue", id: b.id });
  const restartGoal = panel.querySelector<HTMLButtonElement>("#pGoalRestart");
  if (restartGoal && b.goal) restartGoal.onclick = () => post({ type: "goal:start", id: b.id, text: b.goal!.text, criterio: b.goal!.criterio, modo: b.goal!.modo,
    maxVueltas: b.goal!.maxVueltas, tiempoMin: b.goal!.tiempoMin, maxUsd: b.goal!.maxUsd, maxLlamadas: b.goal!.maxLlamadas,
    seguirAlAbrir: b.goal!.seguirAlAbrir, revisionCodigo: b.goal!.revisionCodigo, juez: b.goal!.juez, politicas: b.goal!.politicas, plantillaModo: b.goal!.plantillaModo });
  $("#pBack").onclick = () => { rosterOpen = true; select(null); };
  $("#pPin").onclick = () => up({ pinned: !b.pinned });
  const name = $<HTMLInputElement>("#pName");
  name.onchange = () => { const v = name.value.trim(); if (v && v !== b.name) up({ name: v }); else name.value = b.name; };
  name.onkeydown = e => { if (e.key === "Enter") name.blur(); };
  $("#pRun").onclick = () => { if (frenarPorEntrada(b)) return; run("bot:run:" + b.id, "ejecutar el bot", $("#pRun"), { type: "bot:run", id: b.id }); };
  const pRetomar = $<HTMLButtonElement>("#pRetomar");
  if (pRetomar && retoma) pRetomar.onclick = () => run("run:resume:" + b.id, "retomar desde el fallo", pRetomar, { type: "run:resume", id: b.id, run: retoma });
  const pReparar = $<HTMLButtonElement>("#pReparar");
  if (pReparar && retoma) pReparar.onclick = () => run("run:repair:" + b.id, "reparar el flujo con IA", pReparar, { type: "run:repair", id: b.id, run: retoma });
  panel.querySelectorAll<HTMLButtonElement>("[data-flow]").forEach(x => (x.onclick = () => { if (frenarPorEntrada(b)) return; post({ type: "bot:run", id: b.id, flow: x.dataset.flow }); }));
  panel.querySelectorAll<HTMLButtonElement>("[data-secret]").forEach(x => (x.onclick = () => post({ type: "bot:secret", id: b.id, name: x.dataset.secret! })));
  panel.querySelectorAll<HTMLButtonElement>("[data-hook]").forEach(x => (x.onclick = () => post({ type: "webhook:copy", id: b.id, flow: x.dataset.hook!, what: x.dataset.what === "url" ? "url" : "curl" })));
  { const hb = panel.querySelector<HTMLButtonElement>("#pHookToken"); if (hb) hb.onclick = () => post({ type: "webhook:token", id: b.id }); }
  panel.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("[data-var]").forEach(inp => {
    inp.onchange = () => { const v = { ...b.vars }; const val = inp instanceof HTMLSelectElement && inp.multiple ? Array.from(inp.selectedOptions).map(o => o.value).join(",") : inp.value.trim(); if (val) v[inp.dataset.var!] = val; else delete v[inp.dataset.var!]; up({ vars: v }); };
    if (inp.tagName === "INPUT") inp.onkeydown = e => { if (e.key === "Enter") (inp as HTMLInputElement).blur(); };
    if (inp.tagName === "SELECT") inp.addEventListener("change", () => actualizarOir(inp as HTMLSelectElement));
  });
  panel.querySelectorAll<HTMLDetailsElement>("details.igrp").forEach(d => (d.ontoggle = () => { if (d.dataset.gid) gruposAbiertos[d.dataset.gid] = d.open; }));
  panel.querySelectorAll<HTMLButtonElement>("[data-elegir]").forEach(x => (x.onclick = () => post({ type: "entrada:elegir", id: b.id, nombre: x.dataset.elegir!, modo: x.dataset.modo === "archivo" ? "archivo" : "carpeta" })));
  panel.querySelectorAll<HTMLButtonElement>("[data-usar-misma]").forEach(x => (x.onclick = () => up({ vars: { ...b.vars, [x.dataset.usarMisma!]: x.dataset.valor! } })));
  panel.querySelectorAll<HTMLButtonElement>("[data-reparar-conexion]").forEach(x => (x.onclick = () => {
    const conexion = x.dataset.repararConexion, voz = x.dataset.voz, idConexion = x.dataset.conexion, idVoz = x.dataset.idVoz;
    if (conexion && voz && idConexion && idVoz) up({ vars: { ...b.vars, [conexion]: idConexion, [voz]: idVoz } });
  }));
  panel.querySelectorAll<HTMLButtonElement>("[data-crear-conexion], [data-crear-cuenta]").forEach(x => (x.onclick = () => { openDrawer("tools"); }));
  const perfilMultimedia = panel.querySelector<HTMLButtonElement>("#pPerfilMultimedia");
  if (perfilMultimedia) perfilMultimedia.onclick = () => run("bot:perfilMultimedia:" + b.id, "guardar el perfil técnico en la plantilla", perfilMultimedia, { type: "bot:perfilMultimedia", id: b.id });
  panel.querySelectorAll<HTMLButtonElement>('[data-act="voices"]').forEach(x => (x.onclick = () => { if (x.dataset.conn) run("conn:voices:" + x.dataset.conn, "traer las voces de la cuenta", x, { type: "conn:voices", id: x.dataset.conn }); }));
  panel.querySelectorAll<HTMLButtonElement>("[data-oir]").forEach(x => (x.onclick = () => oirVoz(x)));
  bindObjetivo(panel, b, post, () => openDrawer("tools"));
  const pFile = panel.querySelector<HTMLButtonElement>("#pFile"); if (pFile) pFile.onclick = () => post({ type: "bot:runFile", id: b.id });
  panel.querySelectorAll<HTMLDetailsElement>("details.run").forEach(d => (d.ontoggle = () => { if (d.open) openRun = d.dataset.run!; else if (openRun === d.dataset.run) openRun = ""; }));
  panel.querySelectorAll<HTMLButtonElement>("[data-retomar]").forEach(x => (x.onclick = () => post({ type: "run:resume", id: b.id, run: x.dataset.retomar! })));
  panel.querySelectorAll<HTMLButtonElement>("[data-retomar-desde]").forEach(x => (x.onclick = () => post({ type: "run:resume", id: b.id, run: x.dataset.retomarDesde!, elegir: true })));
  panel.querySelectorAll<HTMLButtonElement>("[data-runopen]").forEach(x => (x.onclick = () => post({ type: "runs:open", id: b.id, run: x.dataset.runopen! })));
  const rc = panel.querySelector<HTMLButtonElement>("#pRunsClear"); if (rc) rc.onclick = () => post({ type: "runs:clear", id: b.id });
  const ri = panel.querySelector<HTMLButtonElement>("#pRunsInspect"); if (ri) ri.onclick = () => { inspector?.close(); inspector = openInspector({ botId: b.id, botName: b.name, runs: () => runsOf[b.id] ?? [], post: m => post(m as never), onClose: () => { inspector = undefined; } }); };
  if (refocus) panel.querySelector<HTMLElement>(refocus)?.focus();
  panel.scrollTop = scroll;
  carga.aplicar(panel as never);
  { const ps = panel.querySelector<HTMLSelectElement>("#pPra"); if (ps) ps.onchange = () => post({ type: "bot:pradera", id: b.id, pradera: ps.value }); }
  copiarMarcaWire(panel, b, m => post(m as never), () => renderPanel(true), () => { if (drawer !== "marcas") openDrawer("marcas"); });
  $<HTMLSelectElement>("#pGrupo").onchange = e => up({grupoCuentas:(e.target as HTMLSelectElement).value});
  $<HTMLSelectElement>("#pTpl").onchange = e => { const x = templates.find(y => y.id === (e.target as HTMLSelectElement).value); up({ template: x ? { id: x.id, version: x.version } : undefined }); };      // el horario de la plantilla rige solo; el del bot es para cambiarlo
  $<HTMLSelectElement>("#pSched").onchange = e => { const v = (e.target as HTMLSelectElement).value; if (v === "__c") { const c = $<HTMLInputElement>("#pCron"); c.hidden = false; c.focus(); } else up({ schedule: v }); };
  $<HTMLInputElement>("#pCron").onchange = e => up({ schedule: (e.target as HTMLInputElement).value.trim() });
  panel.querySelectorAll<HTMLButtonElement>("#pColors .s").forEach(s => (s.onclick = () => up({ color: s.dataset.c || undefined })));
  $<HTMLInputElement>("#pColor").onchange = e => up({ color: (e.target as HTMLInputElement).value });
  panel.querySelectorAll<HTMLButtonElement>("#pAnims button").forEach(a => (a.onclick = () => { const v = a.dataset.a!; if (v !== "auto") world.preview(b.id, v); up({ idleAnim: v as Bot["idleAnim"] }); }));
  $<HTMLSelectElement>("#pEngine").onchange = e => {      // otra conexión = otros modelos: vuelve al de la conexión Y el bloque del modelo se repinta YA con la lista de la conexión elegida (sin esperar la vuelta del anfitrión)
    const engine = (e.target as HTMLSelectElement).value, patch: Partial<Bot> = { engine, engineModel: "" };
    bots = bots.map(x => (x.id === b.id ? { ...x, ...patch } : x));
    kiroPedido.delete(engine);                              // si la nueva es Kiro y aún no tiene lista, se pide de nuevo
    up(patch); renderPanel(true);
  };
  const pModel = document.getElementById("pModel") as HTMLSelectElement | null; if (pModel) pModel.onchange = () => up({ engineModel: pModel.value });
  { // Kiro: «Actualizar lista» y escribir el id a mano; la lista se pide sola una vez al abrir la ficha (el servicio guarda una caché corta)
    const kc = connections.find(c => c.id === b.engine);
    $("#pModelRefresh")?.addEventListener("click", () => { const st = document.getElementById("pModelEstado"); if (st) st.textContent = "Pidiéndole los modelos a Kiro CLI…"; post({ type: "conn:models", id: b.engine }); });
    const manual = document.getElementById("pModelManual") as HTMLInputElement | null, usar = () => { const v = manual?.value.trim(); if (v && /^[\w.:/@+-]{1,100}$/.test(v)) up({ engineModel: v }); else if (manual) manual.setCustomValidity("Letras, números y . : / @ + - _"), manual.reportValidity(); };
    $("#pModelManualOk")?.addEventListener("click", usar); manual?.addEventListener("keydown", e => { if (e.key === "Enter") usar(); }); manual?.addEventListener("input", () => manual.setCustomValidity(""));
    if (kiroNecesitaLista(kc) && !kiroPedido.has(b.engine)) { kiroPedido.add(b.engine); post({ type: "conn:models", id: b.engine, auto: true }); }
  }
  $("#pSleep").onclick = () => up({ asleep: !b.asleep });
  $("#pEdit").onclick = () => t && editarPlantillaDeBot(b, t);
  $("#pTplEdit").onclick = () => t && editarPlantillaDeBot(b, t);
  $("#pTplVer").onclick = () => t && verPlantillaDeBot(b, t);
  $("#pTplAsk").onclick = () => t && pedirCambioDeBot(b, t);
  const po = document.getElementById("pTplOrig"); if (po) po.onclick = () => run("bot:plantillaOriginal:" + b.id, "volver a la plantilla original", po as HTMLButtonElement, { type: "bot:plantillaOriginal", botId: b.id });
  $("#pDel").onclick = () => { if (confirmDel) { post({ type: "bot:remove", id: b.id }); select(null); } else { confirmDel = true; renderPanel(true); $("#pDel").focus(); } };
}

// ---------------------------------------------------------------- plantilla de un bot: ver, editar, pedir un cambio (2026-12-01)
/** 0.37.11: la plantilla original de la que salió la copia propia de este bot (si el bot usa una copia y la original sigue instalada). */
function volverAOriginal(b: Bot, t: FlowTemplate): FlowTemplate | undefined { const o = origenDeCopia(t, b.id); return o ? templates.filter(x => x.id === o.id).sort((x, y) => y.version - x.version)[0] : undefined; }
/** Editar: el editor de siempre sobre ESA plantilla. Si es de fábrica se edita una copia propia del bot (se crea una vez); la de fábrica no se toca. */
function editarPlantillaDeBot(b: Bot, t: FlowTemplate) {
  if (editor) return;
  if (fabrica[t.id] === undefined) return editTemplate(t.id);
  toast(`«${t.name}» es de fábrica: edito una copia de trabajo de ${b.name}; la de fábrica no se toca y el bot no cambia hasta que guardes.`);
  post({ type: "bot:plantillaPropia", botId: b.id });       // el host responde con la copia (plantilla:propia) y ahí se abre el editor
}
/** Pedir un cambio: el chat con el agente, enfocado en esta plantilla de este bot y con ideas de ejemplo. */
function pedirCambioDeBot(b: Bot, t: FlowTemplate) {
  const p = pedidoCambioPlantilla({ bot: b, plantilla: t, deFabrica: fabrica[t.id] !== undefined });
  run("agent:open", "abrir el chat con el agente", $("#pTplAsk"), { type: "agent:open", prompt: p.prompt, foco: p.foco });
}
/** Ver: el flujo en lectura con cada tarjeta explicada en una línea (un cuadro modal: Esc lo cierra y el foco vuelve al botón). */
function verPlantillaDeBot(b: Bot, t: FlowTemplate) {
  let dlg = document.getElementById("tplVer") as HTMLDialogElement | null;
  if (!dlg) { dlg = document.createElement("dialog"); dlg.id = "tplVer"; dlg.className = "tpl-ver card"; dlg.setAttribute("aria-labelledby", "tplVerTit"); document.body.appendChild(dlg); }
  const d = dlg;
  d.innerHTML = plantillaLecturaHtml(t, { deFabrica: fabrica[t.id] !== undefined, bot: b.name, trigText, kindTxt: KIND_TXT });
  d.querySelectorAll<HTMLElement>("[data-ver-cerrar]").forEach(x => (x.onclick = () => d.close()));
  d.querySelector<HTMLElement>("[data-ver-editar]")!.onclick = () => { d.close(); editarPlantillaDeBot(b, t); };
  d.querySelector<HTMLElement>("[data-ver-pedir]")!.onclick = () => { d.close(); pedirCambioDeBot(b, t); };
  d.onclick = e => { if (e.target === d) d.close(); };
  d.addEventListener("close", () => document.getElementById("pTplVer")?.focus(), { once: true });
  if (!d.open) d.showModal();
  d.querySelector<HTMLElement>(".ver-pie .btn.pri")?.focus();
}

// ---------------------------------------------------------------- editor visual de plantillas
let editor: EditorHandle | null = null;
let codeApproved: string[] | undefined, codeInterpreters: Record<string, { found: boolean; version?: string; hint?: string }> | undefined;      // lo que el host sabe de aprobaciones e intérpretes
/** 0.37.11: la copia propia que se está editando todavía no existe en el host: al guardar viaja con el bot para crearse solo si hubo un cambio real. */
let copiaBorrador: { id: string; botId: string } | null = null;
function editTemplate(id: string | null, propia?: FlowTemplate) {
  if (editor) return;
  const t = propia ?? (id ? templates.find(x => x.id === id) ?? null : null);
  if (drawer) openDrawer("");
  document.body.classList.add("editing");
  editor = openEditor($("#editor"), t ? structuredClone(t) : null, { connections, mcp: tools.mcp, templates, bots, databases: tools.databases, accounts: tools.accounts, codeApproved, interpreters: codeInterpreters, runs: runsOf, running }, {
    save: tpl => post({ type: "template:save", template: tpl, ...(copiaBorrador && copiaBorrador.id === tpl.id ? { botId: copiaBorrador.botId } : {}) }),
    loadRuns: id => post({ type: "runs:get", id }),                       // 0.20: las ejecuciones recientes pintan las señales de problema sobre las tarjetas
    view: { get: k => ((vscode.getState?.() as { lienzo?: Record<string, unknown> } | undefined)?.lienzo ?? {})[k], set: (k, v) => { try { const st = (vscode.getState?.() as { lienzo?: Record<string, unknown> } | undefined) ?? {}; vscode.setState?.({ ...st, lienzo: { ...(st.lienzo ?? {}), [k]: v } }); } catch { /* sin estado guardado */ } } },
    voces: id => { run("conn:voices:" + id, "traer las voces de la cuenta", null, { type: "conn:voices", id }); },
    abrirConexiones: () => { if (editor && !editor.dirty) { editor.close(); openDrawer("tools"); } else toast("Guarda los cambios del editor, ciérralo y abre Tools y MCP → Conexiones de IA.", "warn"); },
    codeEdit: p => post({ type: "code:edit", ...p }),
    codeApprove: step => post({ type: "code:approve", step }),
    test: (tpl, flow, upTo, botId) => post({ type: "template:test", template: tpl, flow, upTo, botId }),
    close: () => { editor = null; copiaBorrador = null; document.body.classList.remove("editing"); },
  });
  post({ type: "tools:refresh" });            // para que el editor tenga los servidores MCP al día
}

// ---------------------------------------------------------------- cajones: plantillas / tools
const drawerEl = $("#drawer");
const KIND_TXT: Record<string, string> = { director: "Director", trigger: "Inicio", mcp: "MCP", llm: "IA", ai: "IA+memoria", logic: "Lógica", notify: "Aviso", fs: "Archivos", excel: "Excel", pdf: "PDF", word: "Word", web: "Web", email: "Correo", table: "Tabla", http: "API", db: "Base de datos", image: "Imagen", video: "Video", voice: "Voz", eleven: "ElevenLabs", higgsfield: "Clip Higgsfield", webtoon: "Tira webtoon", kb: "Conocimiento", conn: "Conector", code: "Código", program: "Programa", localimage: "Imagen local", localvideo: "Video local", cutout: "Quitar fondo", var: "Variable", convert: "Convertir", zip: "Zip", crypto: "Cifrado", vars: "Variables", sound: "Sonido", listen: "Escuchar", browser: "Navegador" };
const MODULES: Array<[string, string]> = [
  ["Archivos y carpetas", "Buscar, leer, escribir, copiar, mover y borrar. Disparo cuando llega un archivo a una carpeta."], ["Excel", "Leer hojas como filas, escribir y agregar filas."],
  ["PDF", "Extraer texto, crear informes, unir y estampar."], ["Word", "Leer .docx y crear documentos."], ["Web y scraping", "Texto, tablas, enlaces y elementos por selector de cualquier página."],
  ["Correo", "Leer la bandeja, dejar borradores, enviar y marcar leídos (IMAP/SMTP)."], ["IA con memoria", "Un paso de IA que recuerda entre ejecuciones."], ["Tablas locales", "Guardar y consultar datos entre ejecuciones."],
  ["Conectores", "Telegram, Slack, Discord, Google Sheets y Drive, Notion, GitHub y almacenamiento S3/R2, con cuentas guardadas (sección Cuentas)."], ["API (HTTP)", "Llamar servicios REST."], ["Lógica", "Condiciones, esperas, sumas y conteos por grupo."], ["Avisos", "Notificaciones dentro del IDE."], ["Código y programas", "Scripts en JavaScript, Python, PowerShell, bash o cmd, y programas del equipo con argumentos sin shell. Cada código se aprueba una vez, a mano."],
];
/**
 * «Configurar conexión» de una red desde la ficha de Publicaciones: la cuenta de cada red se asigna en la pantalla de Marcas (la marca del bot), no en Tools.
 * Abre esa marca y deja el foco en la fila de la red; si el bot no tiene marca (usa las cuentas de su plantilla), cae a Tools → Cuentas.
 */
function irAConexionDeRed(botId?: string, red?: RedVideo) {
  const marca = botId ? bots.find(b => b.id === botId)?.grupoCuentas : undefined;
  if (!marca || !(tools.gruposCuentas ?? []).some(g => g.id === marca)) { if (drawer !== "tools") openDrawer("tools"); return; }
  Object.assign(marcasUI, { pestana: "marcas", sel: marca, confirmar: "", renombrando: false, agregar: "", moviendo: "", error: "" });
  if (drawer === "marcas") renderDrawer(); else openDrawer("marcas");
  const ranura = red === "facebook" ? "meta" : red;      // Facebook vive bajo la cuenta «meta» de la marca
  if (ranura) drawerEl.querySelector<HTMLElement>(`[data-red="${ranura}"], [data-conectar="${ranura}"]`)?.focus();
}
function openDrawer(which: typeof drawer) { cerrarAvisos();
  drawer = drawer === which ? "" : which;
  if (drawer === "tpl") { tplUI.q = ""; tplUI.filtros.clear(); }          // los filtros no se recuerdan entre aperturas
  $("#bTpl").classList.toggle("on", drawer === "tpl"); $("#bTools").classList.toggle("on", drawer === "tools"); document.getElementById("bVid")?.classList.toggle("on", drawer === "vid"); document.getElementById("bMarcas")?.classList.toggle("on", drawer === "marcas");
  document.body.classList.toggle("drawer", !!drawer);
  if (drawer) { if (selected) { selected = null; world.select(null); renderPanel(true); } if (drawer === "tools") post({ type: "tools:refresh" }); if (drawer === "vid" && !videoCat) post({ type: "video:catalog" }); }
  renderDrawer(); renderRoster();
  if (drawer === "tpl") document.getElementById("tQ")?.focus(); else if (drawer) $<HTMLButtonElement>(".x", drawerEl)?.focus();
}
const stepNode = (s: Step) => `<span class="node k-${esc(s.kind)}" title="${esc(s.title)}">${esc(KIND_TXT[s.kind] ?? s.kind)}</span>`;

/** El estado de plegado (secciones y tarjetas) de los cajones: vive en `vscode.setState`, por id de sección y de tarjeta. */
const accStore = storeVscode(vscode);
/** Contador, resumen de una línea y «requiere atención» de cada sección de «Tools y MCP» (abren por defecto las que tienen algo pendiente y la primera). */
function resumenTools(): Record<string, SeccionInfo> {
  const cs = tools.connections, plural = (n: number, a: string, b: string) => `${n} ${n === 1 ? a : b}`;
  const conectadas = cs.filter(c => c.prueba?.estado === "conectada" || (!c.prueba && c.found)).length, sinClave = cs.filter(c => c.type === "cloud" && !c.hasKey && !c.found).length, malas = cs.filter(c => c.prueba && c.prueba.estado !== "conectada").length;
  const dbs = tools.databases ?? [], dbMal = dbs.filter(d => !d.ok).length, ac = tools.accounts ?? [], acSin = ac.filter(a => !a.ready).length, ch = tools.channels, canales = [ch?.whatsappReady, ch?.emailReady, ch?.linkedinReady].filter(Boolean).length;
  const mcpMal = tools.mcp.filter(m => m.state === "error").length, perf = tools.perfiles ?? [], vars = tools.globals ?? [];
  const r: Record<string, SeccionInfo> = {
    [slug("Conexiones de IA")]: { n: cs.length, atencion: sinClave + malas > 0, resumen: [plural(cs.length, "conexión", "conexiones"), `${conectadas} conectada${conectadas === 1 ? "" : "s"}`, sinClave ? `${sinClave} sin clave` : "", malas ? `${malas} con error o sesión vencida` : ""].filter(Boolean).join(" · ") },
    [slug("Bases de datos")]: { n: dbs.length, atencion: dbMal > 0, resumen: [plural(dbs.length, "base", "bases"), dbMal ? `${dbMal} con error` : ""].filter(Boolean).join(" · ") },
    [slug("Canales de aviso")]: { n: 3, resumen: `${canales} de 3 listos` },
    [slug("Cuentas")]: { n: ac.length, atencion: acSin > 0, resumen: [plural(ac.length, "cuenta", "cuentas"), acSin ? `${acSin} sin completar` : ""].filter(Boolean).join(" · ") },
    [slug("Variables")]: { n: vars.length, resumen: plural(vars.length, "variable", "variables") },
    [slug("Navegador")]: { n: perf.length, resumen: plural(perf.length, "perfil con sesión", "perfiles con sesión") },
    [slug("Servidores MCP")]: { n: tools.mcp.length, atencion: mcpMal > 0, resumen: [plural(tools.mcp.length, "servidor", "servidores"), mcpMal ? `${mcpMal} no conecta` : ""].filter(Boolean).join(" · ") },
    [slug("Herramientas incluidas")]: { n: MODULES.length, resumen: "sin instalar nada" },
    [slug("Skills del agente")]: { n: tools.skills.length, resumen: plural(tools.skills.length, "receta", "recetas") },
  };
  return r;
}
let fabrica: Record<string, number> = {};
/** Cajón «Plantillas»: la búsqueda y los filtros parten apagados en cada apertura (nunca se recuerdan: un filtro olvidado dejaba la lista aparentemente vacía); el orden y el plegado de categorías sí. */
const tplUI: { q: string; filtros: Set<Filtro>; orden: Orden } = { q: "", filtros: new Set(), orden: (() => { try { return ordenGuardado(vscode.getState?.()); } catch { return "nombre" as Orden; } })() };
const guardarOrden = () => { try { const st = (vscode.getState?.() as Record<string, unknown> | undefined); vscode.setState?.({ ...(st && typeof st === "object" && !Array.isArray(st) ? st : {}), plantillas: { orden: tplUI.orden } }); } catch { /* el estado es una comodidad */ } };
const CUERPO_TPL = (t: FlowTemplate, users: Bot[], cats: string[]) => `
  ${t.description ? `<p>${esc(t.description)}</p>` : ""}
  ${flowsOf(t).map((f, i, all) => `${all.length > 1 ? `<div class="fname">${esc(f.name)}</div>` : ""}<div class="trig">${esc(trigText(f))}</div><div class="flow">${f.steps.map(stepNode).join('<i class="arr"></i>')}</div>`).join("")}
  ${Object.keys(t.vars ?? {}).length ? `<div class="meta">Entradas: ${Object.keys(t.vars!).map(esc).join(", ")}</div>` : ""}
  ${modoDe(t) === "fija" ? `<div class="meta sugiere">${esc(SUGERENCIA_VARIEDAD)}</div>` : ""}
  <div class="meta">${users.length ? "La usa " + users.map(b => esc(b.name)).join(", ") : "Nadie la usa todavía"}</div>
  <div class="row"><button type="button" class="btn sm" data-act="open" title="Abrir el JSON de la plantilla">JSON</button><button type="button" class="btn sm" data-act="dup">Duplicar</button><button type="button" class="btn sm" data-act="exp">Exportar</button><button type="button" class="btn sm danger" data-act="del">Eliminar</button></div>
  <div class="row mover"><label>Mover a<input data-mv-cat list="tCats" value="${esc(categoriaDeT(t).categoria)}" placeholder="Categoría (escribe una nueva si quieres)" maxlength="40" spellcheck="false"></label><label>Subcategoría<input data-mv-sub value="${esc(categoriaDeT(t).subcategoria)}" placeholder="Subcategoría" maxlength="40" spellcheck="false"></label><button type="button" class="btn sm" data-act="mover">Mover</button><button type="button" class="btn sm" data-act="mover-auto" title="Quita la que elegiste: vuelve a la que se deduce de las tarjetas">Automática</button></div>`;
const categoriaDeT = (t: FlowTemplate) => ({ categoria: t.categoria?.trim() || "", subcategoria: t.subcategoria?.trim() || "" }).categoria ? { categoria: t.categoria!.trim(), subcategoria: t.subcategoria?.trim() || "" } : (() => { const it = armarItems([t], {}, {}, trigText)[0]; return { categoria: it.clase.categoria, subcategoria: it.clase.subcategoria }; })();
function renderPlantillas() {
  const q = tplUI.q;
  drawerEl.innerHTML = `<div class="dhead"><h2>Plantillas</h2><button class="x" aria-label="Cerrar">×</button></div>
    <div class="dtools"><button class="btn pri" id="tBlank">Nueva plantilla</button><button class="btn" id="tNew">Crear con el agente</button><button class="btn" id="tImp" data-op="tpl:import">Importar</button><button class="btn" id="tExp" data-op="tpl:export">Exportar todo</button></div>
    <div class="dsearch" role="search"><input id="tQ" type="search" value="${esc(q)}" placeholder="Buscar plantillas…  ( / )" title="Busca por nombre, tarjeta (video, telegram…), disparador o entrada" aria-label="Buscar plantillas por nombre, tarjeta, disparador o entrada" autocomplete="off" spellcheck="false">
      <div class="tchips" role="group" aria-label="Filtros rápidos">${FILTROS.map(([k, l]) => `<button type="button" class="chipf${tplUI.filtros.has(k) ? " on" : ""}" data-filtro="${k}" aria-pressed="${tplUI.filtros.has(k)}">${tplUI.filtros.has(k) ? "✓ " : ""}${l}</button>`).join("")}
        <button type="button" class="btn sm" id="tLimpiar" ${tplUI.q.trim() || tplUI.filtros.size ? "" : "hidden"}>Limpiar</button>
        <label class="tsort">Orden <select id="tOrden" aria-label="Orden">${([["nombre", "Por nombre"], ["recientes", "Recientes"], ["usadas", "Más usadas"]] as const).map(([v, l]) => `<option value="${v}" ${tplUI.orden === v ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
      <div id="tCount" class="help" role="status" aria-live="polite"></div><p class="help tmodo">${esc(MODO_LINEA)}</p></div>
    <div class="dbody"><div id="tLista"></div></div>`;
  $("#tBlank").onclick = () => editTemplate(null);
  $("#tNew").onclick = () => post({ type: "agent:open" });
  $("#tImp").onclick = () => run("tpl:import", "importar", $("#tImp"), { type: "import" });
  $("#tExp").onclick = () => run("tpl:export", "exportar", $("#tExp"), { type: "export" });
  $<HTMLInputElement>("#tQ").oninput = e => { tplUI.q = (e.target as HTMLInputElement).value; pintarPlantillas(); };
  $<HTMLSelectElement>("#tOrden").onchange = e => { tplUI.orden = (e.target as HTMLSelectElement).value as Orden; guardarOrden(); pintarPlantillas(); };
  drawerEl.querySelectorAll<HTMLElement>("[data-filtro]").forEach(b => (b.onclick = () => {
    const k = b.dataset.filtro as Filtro; if (tplUI.filtros.has(k)) tplUI.filtros.delete(k); else { tplUI.filtros.add(k); if (k === "en-uso") tplUI.filtros.delete("sin-usar"); if (k === "sin-usar") tplUI.filtros.delete("en-uso"); if (k === "dirigida") tplUI.filtros.delete("fija"); if (k === "fija") tplUI.filtros.delete("dirigida"); }
    sincronizarChips(); pintarPlantillas();
  }));
  $("#tLimpiar").onclick = () => { tplUI.q = ""; tplUI.filtros.clear(); $<HTMLInputElement>("#tQ").value = ""; sincronizarChips(); pintarPlantillas(); $<HTMLInputElement>("#tQ").focus(); };
  const lista = $("#tLista");
  const cardDe = (el: Element) => el.closest<HTMLElement>(".tcard")!;
  lista.addEventListener("change", e => {
    const sel = e.target as HTMLSelectElement; if (sel.dataset.act !== "assign") return;
    const id = cardDe(sel).dataset.id!, bid = sel.value, t = templates.find(x => x.id === id);
    if (bid && t) post({ type: "bot:update", bot: { id: bid, template: { id: t.id, version: t.version } } }); sel.value = "";
  });
  lista.addEventListener("click", e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-act]"); if (!b || b.tagName === "SELECT") return;
    const card = cardDe(b), id = card.dataset.id!;
    switch (b.dataset.act) {
      case "edit": return editTemplate(id);
      case "open": return post({ type: "template:open", id });
      case "dup": return post({ type: "template:duplicate", id });
      case "exp": return post({ type: "template:export", id });
      case "del": return post({ type: "template:delete", id });
      case "mover": case "mover-auto": {
        const cat = b.dataset.act === "mover" ? card.querySelector<HTMLInputElement>("[data-mv-cat]")!.value.trim() : "", sub = b.dataset.act === "mover" ? card.querySelector<HTMLInputElement>("[data-mv-sub]")!.value.trim() : "";
        if (b.dataset.act === "mover" && !cat) return toast("Escribe la categoría a la que la mueves (o pulsa «Automática»).", "warn");
        return post({ type: "template:categoria", id, categoria: cat, subcategoria: sub });
      }
    }
  });
  lista.addEventListener("keydown", e => { if ((e as KeyboardEvent).key === "Enter" && (e.target as HTMLElement).matches("[data-mv-cat],[data-mv-sub]")) { e.preventDefault(); cardDe(e.target as HTMLElement).querySelector<HTMLElement>('[data-act="mover"]')?.click(); } });
  lista.addEventListener("toggle", e => { const d = e.target as HTMLDetailsElement; if (d.classList?.contains("tcard") && d.open) llenarTarjeta(d); }, true);
  pintarPlantillas();
}
/** El cuerpo de una tarjeta de plantilla se arma solo al desplegarla (con 200 plantillas no se dibujan 200 cuerpos). */
function llenarTarjeta(d: HTMLElement) {
  const body = d.querySelector<HTMLElement>(".tbody"); if (!body || body.dataset.listo) return;
  const t = templates.find(x => x.id === d.dataset.id); if (!t) return;
  body.innerHTML = CUERPO_TPL(t, bots.filter(b => b.template?.id === t.id), []); body.dataset.listo = "1";
}
/** Los chips de filtro y el botón «Limpiar» reflejan el estado (activos con ✓ y aria-pressed; «Limpiar» solo visible si hay búsqueda o filtros). */
function sincronizarChips() {
  drawerEl.querySelectorAll<HTMLElement>("[data-filtro]").forEach(x => { const k = x.dataset.filtro as Filtro, on = tplUI.filtros.has(k), l = FILTROS.find(f => f[0] === k)?.[1] ?? k; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); x.textContent = (on ? "✓ " : "") + l; });
  const lim = document.getElementById("tLimpiar"); if (lim) lim.hidden = !(tplUI.q.trim() || tplUI.filtros.size);
}
/** La lista de plantillas NUNCA queda en blanco: con filtros que no dejan nada, un mensaje con «Quitar filtros»; si dibujar falla, el error en una línea y la lista sin agrupar. */
function pintarPlantillas() {
  const lista = document.getElementById("tLista"); if (!lista) return;
  sincronizarChips();
  try { pintarAgrupadas(lista); }
  catch (e) {
    console.error(e);
    try { pintarSinAgrupar(lista, e); }
    catch (e2) { lista.innerHTML = `<div class="errbox" role="alert">No pude dibujar las plantillas: ${esc((e2 as Error)?.message ?? e2)}. Cierra y abre el cajón; si sigue, recarga la ventana.</div>`; }
  }
}
/** Respaldo: una fila simple por plantilla (sin categorías ni acordeón), con el error del dibujado en una línea arriba. Cada plantilla que falle se muestra por su id. */
function pintarSinAgrupar(lista: HTMLElement, e: unknown) {
  const botsV = bots.map(b => ({ id: b.id, name: b.name })), usos: Record<string, number> = {}; for (const b of bots) if (b.template?.id) usos[b.template.id] = (usos[b.template.id] ?? 0) + 1;
  const filas = (Array.isArray(templates) ? templates : []).filter(t => t && typeof t === "object").map(t => {
    try { const it = armarItems([t], usos, fabrica, trigText)[0]; return `<details class="tcard" data-id="${esc(t.id)}">${filaHtml(it, { q: "", bots: botsV })}<div class="tbody"></div></details>`; }
    catch { return `<details class="tcard" data-id="${esc(t?.id)}"><summary><span class="tr-nombre"><b>${esc(t?.name ?? t?.id ?? "(sin nombre)")}</b></span></summary><div class="tbody"></div></details>`; }
  });
  const cont = document.getElementById("tCount"); if (cont) cont.textContent = `${filas.length} plantillas (sin agrupar)`;
  lista.innerHTML = `<div class="errbox" role="alert">No pude agrupar las plantillas (${esc(((e as Error)?.message ?? String(e)).slice(0, 140))}); se muestran sin agrupar.</div>${filas.join("")}`;
}
function pintarAgrupadas(lista: HTMLElement) {
  const q = tplUI.q.trim(), usos: Record<string, number> = {}; for (const b of bots) if (b.template?.id) usos[b.template.id] = (usos[b.template.id] ?? 0) + 1;
  const items = armarItems(templates.filter(t => !esBorradorObjetivo(t.id)), usos, fabrica, trigText), res = filtrar(items, { q, filtros: [...tplUI.filtros], kindTxt: KIND_TXT }), grupos = agrupar(res, tplUI.orden);
  const activos = [q ? `«${q}»` : "", tplUI.filtros.size ? filtrosTxt(tplUI.filtros) : ""].filter(Boolean).join(" · ");
  const cont = document.getElementById("tCount"); if (cont) cont.textContent = q || tplUI.filtros.size ? `${res.length} de ${items.length}${tplUI.filtros.size ? " · filtros: " + filtrosTxt(tplUI.filtros) : ""}` : `${items.length} plantillas`;
  const botsV = bots.map(b => ({ id: b.id, name: b.name })), cats = [...new Set(items.map(i => i.clase.categoria))];
  if (!res.length) {
    lista.innerHTML = items.length
      ? `<div class="empty">Ninguna plantilla calza con: ${esc(activos || "lo que pediste")}.<br>Prueba con otra palabra (un tipo de tarjeta como «video» o «excel», un disparador como «webhook») o pídele una al agente.<div class="row" style="justify-content:center;margin-top:8px"><button class="btn pri" id="tVacioLimpiar" data-quitar-filtros>Quitar filtros</button><button class="btn" id="tVacioAgente">Crear con el agente</button></div></div>`
      : `<div class="empty">Aún no hay plantillas.<br>Pídele una al agente: cuéntale qué tarea repetitiva quieres automatizar.<div class="row" style="justify-content:center;margin-top:8px"><button class="btn pri" id="tVacioAgente">Crear con el agente</button></div></div>`;
    const ag = document.getElementById("tVacioAgente"); if (ag) ag.onclick = () => post({ type: "agent:open", prompt: q ? `Quiero una plantilla para: ${q}` : undefined });
    const lim = document.getElementById("tVacioLimpiar"); if (lim) lim.onclick = () => { tplUI.q = ""; tplUI.filtros.clear(); const i = document.getElementById("tQ") as HTMLInputElement | null; if (i) i.value = ""; pintarPlantillas(); };
    return;
  }
  lista.innerHTML = `<datalist id="tCats">${cats.map(c => `<option value="${esc(c)}"></option>`).join("")}</datalist>` + grupos.map(g => `<h4>${esc(g.nombre)}</h4>${g.subs.map(sb => `<details class="subcat" data-sub="${esc(slug(g.nombre) + "/" + slug(sb.nombre))}"><summary><b>${esc(sb.nombre)}</b><span class="acc-n">${sb.items.length}</span></summary>${sb.items.map(it => `<details class="tcard" data-id="${esc(it.t.id)}">${filaHtml(it, { q, bots: botsV })}<div class="tbody"></div></details>`).join("")}</details>`).join("")}`).join("");
  const info: Record<string, SeccionInfo> = {};
  for (const g of grupos) { const enUso = g.subs.reduce((a, sb) => a + sb.items.filter(i => i.usos > 0).length, 0); info[slug(g.nombre)] = { n: g.n, resumen: `${g.subs.length} ${g.subs.length === 1 ? "subcategoría" : "subcategorías"} · ${enUso} en uso` }; }
  aplicarAcordeon(lista, info, accStore, { forzar: !!q || tplUI.filtros.size > 0 });
  lista.querySelectorAll<HTMLElement>("details.tcard[open]").forEach(llenarTarjeta);
}
document.addEventListener("keydown", e => {            // «/» enfoca el buscador del cajón de plantillas
  if (e.key !== "/" || drawer !== "tpl" || e.ctrlKey || e.metaKey || e.altKey) return;
  const el = document.activeElement as HTMLElement | null; if (el && /INPUT|TEXTAREA|SELECT/.test(el.tagName)) return;
  e.preventDefault(); document.getElementById("tQ")?.focus();
});

let drawerVisto = "";
function renderDrawer() {                              // conserva foco, selección y lo escrito en los campos al volver a pintar el cajón
  const restaurar = drawerVisto === drawer ? conservar(drawerEl) : null;
  renderDrawerRaw(); drawerVisto = drawer;
  if (drawer) { try { montarAncho({ drawer: drawerEl, cajon: drawer, leer: () => leerAnchos(vscode.getState?.()), guardar: a => { try { const st = vscode.getState?.(); vscode.setState?.({ ...(st && typeof st === "object" && !Array.isArray(st) ? st : {}), anchoCajon: a }); } catch { /* el estado es una comodidad */ } } }); } catch (e) { console.error(e); } }   // 0.23.3: ancho por defecto relativo, redimensionable y recordado por cajón
  restaurar?.();
}
function renderDrawerRaw() {
  if (!drawer) { drawerEl.hidden = true; return; }
  drawerEl.hidden = false;
  const keep = drawerEl.querySelector<HTMLElement>(".dbody")?.scrollTop ?? 0;
  if (drawer === "marcas") { renderMarcas(drawerEl, { grupos: tools.gruposCuentas ?? [], bots: botsDelAlcance(praderas, bots, praderaActiva, alcance), publicaciones: filtrarPorBots(publicaciones, alcanceIds()), cuentas: tools.accounts, alcance: { ...vistaAlcance(), cambiar: cambiarAlcance } }, post, esc, () => openDrawer(""), renderDrawer, () => { openDrawer("tools"); }, tablero); return; }
  if (drawer === "vid") { renderStudio(drawerEl, videoCat, post, esc, () => openDrawer("")); return; }
  if (drawer === "tpl") {
    renderPlantillas();
  } else {
    const ch = tools.channels;
    const stateTxt = (m: McpServerInfo) => m.state === "ok" ? `${m.tools?.length ?? 0} herramientas` : m.state === "error" ? "no conecta" : "sin probar";
    drawerEl.innerHTML = `<div class="dhead"><h2>Tools y MCP</h2><button class="x" aria-label="Cerrar">×</button></div>
      <div class="dtools"><button class="btn" id="xProbe" data-op="tools:probe" ${tools.probing ? "disabled" : ""}>${tools.probing ? "Probando…" : "Probar todo"}</button><button class="btn" id="xSettings">Abrir ajustes</button></div>
      <div class="dbody">
      ${conexionesHtml(tools.connections, wiz, tools.locales, tools.buscandoLocales)}

      <h4>Bases de datos</h4><p class="help">Donde los bots leen y guardan filas. La «Base de Pradera» viene lista; puedes crear otra SQLite o conectarte a un servidor.</p>
      ${(tools.databases ?? []).map(d => `<details class="line mcp"><summary><i class="dot ${d.ok ? "ok" : "bad"}"></i><div><b>${esc(d.name)}</b><span>${d.type === "sqlite" ? "SQLite · " + esc((d.file ?? "").split(/[\\/]/).slice(-2).join("/")) : esc(d.type) + " · " + esc(d.host ?? "") + "/" + esc(d.database ?? "")} · ${d.ok ? d.tables.length + " tablas" : "sin conexión"}</span></div>
        ${d.type !== "sqlite" ? `<button class="btn sm" data-dbpass="${esc(d.id)}">Contraseña</button>` : ""}${d.builtin ? "" : `<button class="btn sm danger" data-dbdel="${esc(d.id)}">Quitar</button>`}</summary>
        ${d.error ? `<div class="errbox">${esc(d.error)}</div>` : ""}${d.tables.length ? `<ul>${d.tables.map(t => `<li><code>${esc(t)}</code></li>`).join("")}</ul>` : `<p class="help">${d.ok ? "Aún sin tablas: se crean solas la primera vez que una tarjeta guarda filas." : ""}</p>`}</details>`).join("")}
      <details class="form"><summary>Agregar base de datos</summary>
        <label>Tipo<select id="dbType"><option value="sqlite">SQLite (un archivo; se crea si no existe)</option><option value="postgres">PostgreSQL</option><option value="mysql">MySQL / MariaDB</option></select></label>
        <div id="dbFileL"><button class="btn" id="dbPick">Elegir o crear archivo…</button><p class="help">Elige una base existente o escribe el nombre de una nueva.</p></div>
        <div id="dbSrvL" hidden>
          <label>Nombre<input id="dbName" placeholder="Mi base"></label>
          <label>Servidor<input id="dbHost" placeholder="localhost"></label>
          <label>Puerto<input id="dbPort" placeholder="5432"></label>
          <label>Base<input id="dbDb" placeholder="nombre de la base"></label>
          <label>Usuario<input id="dbUser" placeholder="usuario"></label>
          <label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="dbSsl" style="width:auto;height:auto"> Conexión cifrada (SSL)</label>
          <p class="help">La contraseña se pide después en un cuadro seguro del IDE.</p>
          <button class="btn pri" id="dbAdd">Agregar</button>
        </div></details>

      <h4>Canales de aviso</h4><p class="help">Por dónde avisan los bots fuera del IDE. Se configura una vez; cada tarjeta "Avisar" solo indica a quién.</p>
      <details class="form" ${ch?.whatsappReady ? "" : "open"}><summary><i class="dot ${ch?.whatsappReady ? "ok" : "off"}"></i> WhatsApp <span class="sstate">${ch?.whatsappReady ? "listo" : "sin configurar"}</span></summary>
        <label>Cómo se envía<select id="waMode"><option value="cloud" ${ch?.whatsapp?.mode !== "webhook" ? "selected" : ""}>WhatsApp Cloud API (Meta)</option><option value="webhook" ${ch?.whatsapp?.mode === "webhook" ? "selected" : ""}>Mi propio webhook (n8n, gateway…)</option></select></label>
        <label id="waIdL">Id del número emisor<input id="waId" value="${esc(ch?.whatsapp?.phoneId ?? "")}" placeholder="p. ej. 123456789012345"></label>
        <label id="waUrlL">URL del webhook<input id="waUrl" value="${esc(ch?.whatsapp?.url ?? "")}" placeholder="https://…/webhook/whatsapp"></label>
        <p class="help" id="waHelp"></p>
        <div class="row"><button class="btn sm pri" id="waSave">Guardar</button><button class="btn sm" id="waKey">Token</button><input id="waTo" placeholder="56912345678" style="flex:1;min-width:110px;height:28px"><button class="btn sm" id="waTest">Probar</button></div></details>
      <details class="form" ${ch?.emailReady ? "" : ""}><summary><i class="dot ${ch?.emailReady ? "ok" : "off"}"></i> Correo <span class="sstate">${ch?.emailReady ? "listo" : "sin configurar"}</span></summary>
        <label>Servidor SMTP<input id="emHost" value="${esc(ch?.email?.host ?? "")}" placeholder="smtp.gmail.com"></label>
        <label>Cuenta que envía<input id="emUser" value="${esc(ch?.email?.user ?? "")}" placeholder="tucorreo@example.com"></label>
        <p class="help">Gmail y Outlook piden una contraseña de aplicación, no la normal.</p>
        <div class="row"><button class="btn sm pri" id="emSave">Guardar</button><button class="btn sm" id="emKey">Contraseña</button><input id="emTo" placeholder="destino@correo.cl" style="flex:1;min-width:110px;height:28px"><button class="btn sm" id="emTest">Probar</button></div></details>

      <details class="form"><summary><i class="dot ${ch?.linkedinReady ? "ok" : "off"}"></i> LinkedIn <span class="sstate">${ch?.linkedinReady ? "listo" : "sin configurar"}</span></summary>
        <p class="help">${ch?.linkedin?.nombre ? `Cuenta: <b>${esc(ch.linkedin.nombre)}</b>. ` : ""}${ch?.linkedin?.expiresAt ? `Autorización hasta ${esc(new Date(ch.linkedin.expiresAt).toLocaleDateString())}. ` : ""}Conecta tu perfil para publicar texto, imágenes y videos. La autorización se hace en tu navegador habitual.</p>
        <details ${ch?.linkedinReady ? "" : "open"}><summary>App y autorización</summary>
        <p class="help">Crea una app llamada Pradera y habilita «Share on LinkedIn» y «Sign In with LinkedIn using OpenID Connect». Registra la dirección de retorno que aparece abajo.</p>
        <label>Client ID de la app<input id="liClientId" value="${esc(ch?.linkedin?.clientId ?? "")}" placeholder="LinkedIn Developers → tu app → Auth"></label>
        <label>Dirección de retorno<input id="liRedirect" value="${esc(ch?.linkedin?.redirectUri ?? "http://127.0.0.1:8766/pradera/linkedin/callback")}"></label>
        <div class="row"><button class="btn sm" id="liApps">Abrir LinkedIn Developers</button><button class="btn sm" id="liAppKey">${ch?.linkedinAppSecret ? "Cambiar" : "Guardar"} clave de la app</button></div>
        <div class="row"><button class="btn sm pri" id="liConnect" ${ch?.linkedinConectando ? "disabled" : ""}>${ch?.linkedinConectando ? "Esperando autorización…" : "Conectar LinkedIn"}</button><button class="btn sm" id="liCancel" ${ch?.linkedinConectando ? "" : "hidden"}>Cancelar conexión</button></div>
        ${ch?.linkedinError ? `<p class="help" role="alert">${esc(ch.linkedinError)}</p>` : ""}</details>
        <details><summary>Token manual, página o webhook</summary>
        <label>Cómo se publica<select id="liMode"><option value="api" ${ch?.linkedin?.mode !== "webhook" ? "selected" : ""}>API de LinkedIn (token propio)</option><option value="webhook" ${ch?.linkedin?.mode === "webhook" ? "selected" : ""}>Mi propio webhook (n8n, Make…)</option></select></label>
        <label id="liAuthorL">Quién publica (URN)<input id="liAuthor" value="${esc(ch?.linkedin?.author ?? "")}" placeholder="urn:li:person:XXXX  ·  urn:li:organization:1234"></label>
        <label id="liUrlL">URL del webhook<input id="liUrl" value="${esc(ch?.linkedin?.url ?? "")}" placeholder="https://…/webhook/linkedin"></label>
        <label id="liVerL">Versión de la API (AAAAMM, opcional)<input id="liVer" value="${esc(ch?.linkedin?.version ?? "")}" placeholder="vacío = la del mes anterior"></label>
        <p class="help" id="liHelp"></p>
        <p class="help" id="liHelp2">La conexión guiada reconoce tu perfil y guarda el token. Para publicar como página, configura aquí su URN y un token con w_organization_social concedido por un administrador. Sin app, usa «Preparar publicación (web)» con red linkedin.</p>
        <div class="row"><button class="btn sm pri" id="liSave">Guardar</button><button class="btn sm" id="liKey">Token manual</button></div></details>
        <div class="row"><button class="btn sm" id="liTest" title="Comprueba el token y el autor sin publicar nada">Probar sin publicar</button><button class="btn sm danger" id="liDisconnect">Desconectar y borrar credenciales</button></div></details>

      <h4>Cuentas</h4><p class="help">Conexiones reutilizables para tus bots. Las claves se definen en el IDE y se guardan cifradas.</p>
      <details class="form"><summary>Publicar en Instagram, Threads, TikTok y YouTube</summary>
      <p class="help">Prepara las cuentas aquí y autoriza cada red una vez. Homura podrá comprobar la conexión y publicar mediante las tarjetas de Conectores y su MCP nativo.</p>
      <button class="btn pri" id="acPrepareNetworks">Preparar cuentas de Homura</button>
      ${REDES_CON_CUENTA.map(red=>`<details><summary>${esc(GUIAS_REDES[red].nombre)}</summary><ol>${GUIAS_REDES[red].pasos.map(p=>`<li>${esc(p)}</li>`).join("")}</ol><a href="${esc(GUIAS_REDES[red].url)}">Abrir configuración oficial</a></details>`).join("")}</details>
      <p class="help">Las cuentas de cada cliente se asignan a su marca. <button class="btn sm" id="acAdminMarcas" type="button">Administrar en Marcas</button></p>
      ${(tools.accounts ?? []).map(fichaCuenta).join("")}
      <details class="form" id="acForm"><summary>Agregar cuenta</summary>
        <label>Servicio<select id="acSvc">${SERVICE_IDS.map(k => `<option value="${k}">${esc(SERVICES[k].label)}</option>`).join("")}</select></label>
        <label>Nombre<input id="acName" placeholder="Bot de avisos" maxlength="60"></label>
        <div id="acFields"></div>
        <p class="help" id="acHelp"></p>
        <button class="btn pri" id="acAdd">Agregar</button></details>

      <h4>Variables</h4><p class="help">Datos que comparten TODOS tus bots y plantillas como <code>{{global.NOMBRE}}</code> (una dirección, un usuario, una clave). Las secretas se guardan cifradas: aquí solo ves que existen y a qué sitio están atadas; nunca pasan por la IA, la conversación ni el historial. Con un «sitio» puesto, la clave solo se entrega a tarjetas que van a ese dominio. Los datos de un solo bot viven en las entradas de ese bot.</p>
      ${(tools.globals ?? []).map(v => `<details class="line mcp"><summary><i class="dot ${v.secreto ? "ok" : "off"}"></i><div><b>${esc(v.nombre)}</b><span>${v.secreto ? "secreta · guardada" : esc((v.valor ?? "").slice(0, 60))}${v.sitio ? " · atada a " + esc(v.sitio) : ""} · ${v.usadaPor.length ? "la usan: " + esc(v.usadaPor.join(", ")) : "ninguna plantilla la usa"}</span></div><button class="btn sm danger" data-vdel="${esc(v.nombre)}">Borrar</button></summary>
        ${v.secreto ? "" : `<label>Valor<input data-vval="${esc(v.nombre)}" value="${esc(v.valor ?? "")}" spellcheck="false"></label>`}
        <label>Sitio donde vale<input data-vsit="${esc(v.nombre)}" value="${esc(v.sitio ?? "")}" placeholder="example.com" spellcheck="false"></label>
        <div class="row"><button class="btn sm pri" data-vsave="${esc(v.nombre)}" data-secreto="${v.secreto ? 1 : 0}">Guardar cambios</button>${v.secreto ? `<button class="btn sm" data-vnew="${esc(v.nombre)}">Cambiar el valor</button>` : ""}</div></details>`).join("") || `<div class="empty sm">Aún no hay variables globales. El agente las crea con un formulario cuando le falta un dato, o agrégalas aquí.</div>`}
      <details class="form" id="vForm"><summary>Agregar variable</summary>
        <label>Nombre<input id="vName" placeholder="MI_APP_URL" maxlength="41" spellcheck="false"></label>
        <label>Valor<input id="vVal" placeholder="https://…" spellcheck="false" autocomplete="off"></label>
        <label class="chk"><input type="checkbox" id="vSec"> Es secreta (una clave o token: el valor se pide en un cuadro enmascarado del IDE)</label>
        <label>Sitio donde vale (recomendado para claves)<input id="vSit" placeholder="example.com" spellcheck="false"></label>
        <button class="btn pri" id="vAdd">Agregar</button></details>

      <h4>Navegador</h4><p class="help">Para leer una página con tu sesión habitual, comparte la pestaña desde el objetivo. En Chrome o Edge puedes cargar el complemento de Pradera como extensión descomprimida.</p><button class="btn sm" id="pLectorCarpeta">Ver carpeta del complemento</button><p class="help">Para automatizar acciones en un perfil separado, dale un nombre aquí y usa «Abrir para iniciar sesión».</p>
      ${(tools.perfiles ?? []).map(p => `<div class="line"><i class="dot ok"></i><div><b>${esc(p)}</b><span>sesión guardada en este perfil</span></div><button class="btn sm" data-pabrir="${esc(p)}">Abrir para iniciar sesión</button><button class="btn sm danger" data-pdel="${esc(p)}">Borrar</button></div>`).join("") || `<div class="empty sm">Aún no hay perfiles. Crea uno abajo: se crea al abrir la ventana por primera vez.</div>`}
      <details class="form" id="pForm"><summary>Abrir para iniciar sesión</summary>
        <label>Perfil<input id="pName" placeholder="miapp" maxlength="40" spellcheck="false" list="pList"><datalist id="pList">${(tools.perfiles ?? []).map(p => `<option value="${esc(p)}"></option>`).join("")}</datalist></label>
        <label>Dirección de ingreso<input id="pUrl" placeholder="https://…" spellcheck="false"></label>
        <button class="btn pri" id="pOpen">Abrir para iniciar sesión</button></details>

      <h4>Servidores MCP</h4><p class="help">Herramientas externas que los flujos pueden llamar: navegador, archivos, APIs, lo que publique un servidor MCP.</p>
      ${tools.mcp.map(m => `<details class="line mcp"><summary><i class="dot ${m.state === "ok" ? "ok" : m.state === "error" ? "bad" : "off"}"></i><div><b>${esc(m.name)}</b><span>${esc(stateTxt(m))} · ${esc(m.target.slice(0, 60))}</span></div><button class="btn sm danger" data-mdel="${esc(m.name)}">Quitar</button></summary>
        ${m.error ? `<div class="errbox">${esc(m.error)}</div>` : ""}${m.tools?.length ? `<ul>${m.tools.map(t => `<li><code>${esc(t.name)}</code> ${esc((t.description ?? "").slice(0, 110))}</li>`).join("")}</ul>` : `<p class="help">Pulsa "Probar todo" para conectar y ver sus herramientas.</p>`}</details>`).join("") || `<div class="empty sm">Ningún servidor todavía. Agrega uno de la lista o pega su configuración.</div>`}
      <div class="presets">${tools.presets.filter(p => !tools.mcp.some(m => m.name === p.name)).map(p => `<button class="preset" data-preset="${esc(p.name)}"><b>+ ${esc(p.label)}</b><span>${esc(p.description)}</span></button>`).join("")}</div>
      <details class="form" id="mForm"><summary>Agregar servidor a mano</summary>
        <label>Nombre<input id="mName" placeholder="mi-servidor"></label>
        <label>Configuración (JSON, igual que en Claude Desktop o Kiro)<textarea id="mCfg" rows="4" spellcheck="false" placeholder='{"command":"npx","args":["-y","paquete-mcp"]}'></textarea></label>
        <button class="btn pri" id="mAdd">Agregar</button></details>

      <h4>Herramientas incluidas</h4><p class="help">Funcionan sin instalar nada. El agente las combina al armar un flujo.</p>
      <div class="mods">${MODULES.map(m => `<div><b>${m[0]}</b><span>${m[1]}</span></div>`).join("")}</div>

      <h4>Skills del agente</h4><p class="help">Recetas que el agente carga según lo que le pidas. Puedes escribir las tuyas.</p>
      ${tools.skills.map(s => `<div class="line"><i class="dot ${s.source === "usuario" ? "ok" : "off"}"></i><div><b>${esc(s.name)}</b><span>${esc(s.description)}</span></div></div>`).join("")}
      <button class="btn" id="sOpen">Abrir mi carpeta de skills</button>
      </div>`;
    const val = (id: string) => $<HTMLInputElement>(id).value.trim();
    const channelsNow = (): ChannelsConfig => ({
      whatsapp: { mode: val("#waMode") === "webhook" ? "webhook" : "cloud", phoneId: val("#waId"), url: val("#waUrl") },
      email: { host: val("#emHost"), user: val("#emUser") },
      linkedin: { ...ch?.linkedin, mode: val("#liMode") === "webhook" ? "webhook" : "api", author: val("#liAuthor"), url: val("#liUrl"), version: val("#liVer"),clientId:val("#liClientId"),redirectUri:val("#liRedirect") },
    });
    const waSync = () => {
      const hook = val("#waMode") === "webhook";
      $("#waIdL").hidden = hook; $("#waUrlL").hidden = !hook;
      $("#waHelp").textContent = hook ? "Pradera hace POST con {to, message} a esa URL. El token es opcional y viaja como Bearer." : "Necesitas el id del número y un token de acceso de tu app de WhatsApp Business en Meta.";
    };
    $<HTMLSelectElement>("#waMode").onchange = waSync; waSync();
    const liSync = () => {
      const hook = val("#liMode") === "webhook";
      $("#liAuthorL").hidden = hook; $("#liUrlL").hidden = !hook; $("#liVerL").hidden = hook; $("#liHelp2").hidden = hook;
      $("#liHelp").textContent = hook ? "Pradera hace POST con {text, imageBase64, imageName} a esa URL; tu flujo publica. El token es opcional." : "La API requiere permiso w_member_social para tu perfil. Las publicaciones se revisan con «Esperar aprobación» cuando el flujo lo incluye.";
    };
    $<HTMLSelectElement>("#liMode").onchange = liSync; liSync();
    $("#liKey").onclick = () => post({ type: "channels:secret", channel: "linkedin" });
    $("#liTest").onclick = () => post({ type: "channels:test", channel: "linkedin", to: "" });
    $("#liApps").onclick = () => post({type:"channels:linkedin",accion:"apps"});
    $("#liAppKey").onclick = () => post({type:"channels:linkedin",accion:"clave"});
    $("#liConnect").onclick = () => post({type:"channels:linkedin",accion:"conectar",clientId:val("#liClientId"),redirectUri:val("#liRedirect")});
    $("#liCancel").onclick = () => post({type:"channels:linkedin",accion:"cancelar"});
    $("#liDisconnect").onclick = () => post({type:"channels:linkedin",accion:"desconectar"});
    const acSync = () => {
      const def = SERVICES[val("#acSvc") as AccountService];
      $("#acFields").innerHTML = def.fields.filter(f => !f.secret&&!f.auto).map(f => `<label>${esc(f.label)}<input data-acf="${esc(f.key)}" placeholder="${esc(f.placeholder ?? "")}"></label>`).join("");
      $("#acHelp").textContent = def.help + (def.fields.some(f => f.secret) ? " Al agregar, el IDE te pedirá la clave en un cuadro seguro." : "");
    };
    $<HTMLSelectElement>("#acSvc").onchange = acSync; acSync();
    $("#acAdd").onclick = () => {
      if (!val("#acName")) return toast("Ponle un nombre a la cuenta", "warn");
      const fields: Record<string, string> = {}; drawerEl.querySelectorAll<HTMLInputElement>("[data-acf]").forEach(i => { fields[i.dataset.acf!] = i.value.trim(); });
      post({ type: "account:add", name: val("#acName"), service: val("#acSvc") as AccountService, fields });
    };
    drawerEl.querySelectorAll<HTMLElement>("[data-actest]").forEach(b => (b.onclick = e => { e.preventDefault(); post({ type: "account:test", id: b.dataset.actest! }); }));
    drawerEl.querySelectorAll<HTMLButtonElement>("[data-youtube-connect]").forEach(b => b.onclick=()=>post({type:"account:connectYoutube",id:b.dataset.youtubeConnect!}));
    drawerEl.querySelectorAll<HTMLButtonElement>("[data-linkedin-connect]").forEach(b => b.onclick=()=>post({type:"account:connectLinkedIn",id:b.dataset.linkedinConnect!}));
    drawerEl.querySelectorAll<HTMLButtonElement>("[data-tiktok-connect]").forEach(b => b.onclick=()=>post({type:"account:connectTikTok",id:b.dataset.tiktokConnect!}));
    drawerEl.querySelectorAll<HTMLButtonElement>("[data-tiktok-key-save]").forEach(b => b.onclick=()=>{const id=b.dataset.tiktokKeySave!,input=b.parentElement?.querySelector<HTMLInputElement>(`[data-tiktok-key="${CSS.escape(id)}"]`);post({type:"account:tiktokClientKey",id,clientKey:input?.value??""});});
    $("#acAdminMarcas").onclick = () => openDrawer("marcas");
    const prepararRedes=drawerEl.querySelector<HTMLButtonElement>("#acPrepareNetworks");if(prepararRedes)prepararRedes.onclick=()=>post({type:"account:prepareNetworks"});
    drawerEl.querySelectorAll<HTMLElement>("[data-acdel]").forEach(b => (b.onclick = e => { e.preventDefault(); post({ type: "account:remove", id: b.dataset.acdel! }); }));
    drawerEl.querySelectorAll<HTMLElement>("[data-acsec]").forEach(b => (b.onclick = e => { e.preventDefault(); const [id, key] = b.dataset.acsec!.split("|"); post({ type: "account:secret", id, key }); }));
    const dbSync = () => { const lite = val("#dbType") === "sqlite"; $("#dbFileL").hidden = !lite; $("#dbSrvL").hidden = lite; $<HTMLInputElement>("#dbPort").placeholder = val("#dbType") === "mysql" ? "3306" : "5432"; };
    $<HTMLSelectElement>("#dbType").onchange = dbSync; dbSync();
    $("#dbPick").onclick = () => post({ type: "db:pick" });
    $("#dbAdd").onclick = () => {
      if (!val("#dbHost") || !val("#dbDb")) return toast("Faltan el servidor o el nombre de la base", "warn");
      post({ type: "db:add", db: { name: val("#dbName") || val("#dbDb"), type: val("#dbType") as "postgres" | "mysql", host: val("#dbHost"), port: Number(val("#dbPort")) || undefined, database: val("#dbDb"), user: val("#dbUser"), ssl: $<HTMLInputElement>("#dbSsl").checked } });
    };
    drawerEl.querySelectorAll<HTMLElement>("[data-dbpass]").forEach(b => (b.onclick = e => { e.preventDefault(); post({ type: "db:password", id: b.dataset.dbpass! }); }));
    drawerEl.querySelectorAll<HTMLElement>("[data-dbdel]").forEach(b => (b.onclick = e => { e.preventDefault(); post({ type: "db:remove", id: b.dataset.dbdel! }); }));
    $("#waSave").onclick = $("#emSave").onclick = $("#liSave").onclick = () => post({ type: "channels:save", channels: channelsNow() });
    $("#waKey").onclick = () => post({ type: "channels:secret", channel: "whatsapp" });
    $("#emKey").onclick = () => post({ type: "channels:secret", channel: "email" });
    $("#waTest").onclick = () => val("#waTo") ? post({ type: "channels:test", channel: "whatsapp", to: val("#waTo") }) : toast("Escribe un número para la prueba", "warn");
    $("#emTest").onclick = () => val("#emTo") ? post({ type: "channels:test", channel: "email", to: val("#emTo") }) : toast("Escribe un correo para la prueba", "warn");
    $("#xProbe").onclick = () => run("tools:probe", "probar todas las conexiones y servidores", $("#xProbe"), { type: "tools:refresh", probe: true });
    $("#xSettings").onclick = () => post({ type: "mcp:settings" });
    $("#sOpen").onclick = () => post({ type: "skills:open" });
    drawerEl.querySelectorAll<HTMLElement>("[data-cdel]").forEach(b => (b.onclick = () => post({ type: "conn:remove", id: b.dataset.cdel! })));
    drawerEl.querySelectorAll<HTMLElement>("[data-mdel]").forEach(b => (b.onclick = e => { e.preventDefault(); post({ type: "mcp:remove", name: b.dataset.mdel! }); }));
    drawerEl.querySelectorAll<HTMLElement>("[data-preset]").forEach(b => (b.onclick = () => {
      const p = tools.presets.find(x => x.name === b.dataset.preset)!; const f = $<HTMLDetailsElement>("#mForm"); f.open = true;
      $<HTMLInputElement>("#mName").value = p.name; $<HTMLTextAreaElement>("#mCfg").value = JSON.stringify(p.config, null, 1); f.scrollIntoView({ block: "center" }); $("#mAdd").focus();
    }));
    $("#vAdd").onclick = () => { const nombre = val("#vName").toUpperCase(), secreto = $<HTMLInputElement>("#vSec").checked; if (!/^[A-Z][A-Z0-9_]{1,40}$/.test(nombre)) return toast("El nombre usa MAYÚSCULAS, números y guion bajo (por ejemplo MI_APP_URL).", "warn"); post({ type: "var:save", nombre, secreto, ...(secreto ? {} : { valor: val("#vVal") }), sitio: val("#vSit") || undefined }); };
    drawerEl.querySelectorAll<HTMLElement>("[data-vdel]").forEach(b => (b.onclick = e => { e.preventDefault(); post({ type: "var:remove", nombre: b.dataset.vdel! }); }));
    drawerEl.querySelectorAll<HTMLElement>("[data-vsave]").forEach(b => (b.onclick = () => { const n = b.dataset.vsave!, sec = b.dataset.secreto === "1", sit = drawerEl.querySelector<HTMLInputElement>(`[data-vsit="${n}"]`)?.value.trim(); post({ type: "var:save", nombre: n, secreto: sec, ...(sec ? {} : { valor: drawerEl.querySelector<HTMLInputElement>(`[data-vval="${n}"]`)?.value ?? "" }), sitio: sit || undefined }); }));
    drawerEl.querySelectorAll<HTMLElement>("[data-vnew]").forEach(b => (b.onclick = () => { const n = b.dataset.vnew!; post({ type: "var:save", nombre: n, secreto: true, sitio: drawerEl.querySelector<HTMLInputElement>(`[data-vsit="${n}"]`)?.value.trim() || undefined, valor: "" }); }));
    $("#pLectorCarpeta").onclick = () => post({ type: "perfil:lector" });
    $("#pOpen").onclick = () => { if (!val("#pName") || !val("#pUrl")) return toast("Escribe el nombre del perfil y la dirección de ingreso.", "warn"); post({ type: "perfil:abrir", nombre: val("#pName"), url: val("#pUrl") }); };
    drawerEl.querySelectorAll<HTMLElement>("[data-pabrir]").forEach(b => (b.onclick = () => { const url = val("#pUrl"); $<HTMLInputElement>("#pName").value = b.dataset.pabrir!; $<HTMLDetailsElement>("#pForm").open = true; if (!url) { toast("Escribe la dirección de ingreso y pulsa «Abrir para iniciar sesión».", "info"); $("#pUrl").focus(); return; } post({ type: "perfil:abrir", nombre: b.dataset.pabrir!, url }); }));
    drawerEl.querySelectorAll<HTMLElement>("[data-pdel]").forEach(b => (b.onclick = () => post({ type: "perfil:borrar", nombre: b.dataset.pdel! })));
    $("#mAdd").onclick = () => post({ type: "mcp:add", name: $<HTMLInputElement>("#mName").value, config: $<HTMLTextAreaElement>("#mCfg").value });
    bindConexiones(drawerEl, { post, run, toast, wiz: () => wiz, setWiz: w => { wiz = w; }, rerender: () => renderDrawer(), conns: () => tools.connections });
    aplicarAcordeon(drawerEl.querySelector<HTMLElement>(".dbody")!, resumenTools(), accStore);
  }
  $<HTMLButtonElement>(".x", drawerEl).onclick = () => openDrawer("");
  const body = drawerEl.querySelector<HTMLElement>(".dbody"); if (body) body.scrollTop = keep;
  carga.aplicar(drawerEl as never);
}
$("#bTpl").onclick = () => openDrawer("tpl");
$("#bTools").onclick = () => openDrawer("tools");
document.getElementById("bVid")?.addEventListener("click", () => openDrawer("vid"));
document.getElementById("bMarcas")?.addEventListener("click", () => openDrawer("marcas"));
$("#bAgent").onclick = () => run("agent:open", "abrir el chat con el agente", $("#bAgent"), { type: "agent:open" });
$("#bReload").onclick = () => run("recargar", "recargar la ventana", $("#bReload"), { type: "recargar" });
window.addEventListener("focus", () => { latido.verificar(); post({ type: "version" }); });
function setNightUi(on: boolean) { night = on; world.setNight(on); document.body.classList.toggle("night", on); $("#bNight").classList.toggle("on", on); }
$("#bNight").onclick = () => setNightUi(!night);
const camPan = $("#camPan");
camPan.onclick = () => {
  const on = camPan.getAttribute("aria-pressed") !== "true";
  world.setCameraPan(on);
  camPan.setAttribute("aria-pressed", String(on));
  camPan.classList.toggle("on", on);
};
$("#camIn").onclick = () => world.zoomCamera(0.8);
$("#camOut").onclick = () => world.zoomCamera(1.25);
$("#camFrame").onclick = () => {
  world.frameBots();
  rosterOpen = false;
  if (selected) select(null);
  else renderRoster();
};

// ---------------------------------------------------------------- tema: el mundo, la interfaz y el editor leen los tokens del tema activo
const SEASONS_UI: Array<[string, string]> = [["ninguna", "Sin estación"], ["primavera", "Primavera"], ["verano", "Verano"], ["otono", "Otoño"], ["invierno", "Invierno"]];
const MODES_UI: Array<[ThemeMode, string]> = [["claro", "Claro"], ["oscuro", "Oscuro"], ["nativo", "Como VS Code"]];
let themeData: ThemeBundle = { themes: [BUILTIN_THEME], mods: [], config: defaultConfig(), warnings: [] };
let themeCfg: ThemeConfig = themeData.config, themeNow: ResolvedTheme | null = null, lastEnv = "", lastThemeId = "", lastLocal = 0;
const seenWarn = new Set<string>();
let bloom: BloomInfo = { available: false, on: false, reason: "" };
const bTheme = document.createElement("button");
bTheme.className = "btn icon"; bTheme.id = "bTheme"; bTheme.title = "Tema, modo y estación"; bTheme.setAttribute("aria-label", "Tema, modo y estación"); bTheme.setAttribute("aria-haspopup", "dialog"); bTheme.setAttribute("aria-expanded", "false");
bTheme.innerHTML = '<svg viewBox="0 0 16 16"><path d="M8 2.5a5.5 5.5 0 1 0 0 11c.9 0 1.2-.6.9-1.2-.4-.8.1-1.6 1-1.6h1.2a2.4 2.4 0 0 0 2.4-2.4C13.5 4.9 11.1 2.5 8 2.5z"/><circle cx="5.2" cy="7.2" r=".6"/><circle cx="8" cy="5.2" r=".6"/><circle cx="10.8" cy="7.2" r=".6"/></svg>';
$("#bNight").before(bTheme);
const themePop = document.createElement("div");
themePop.id = "themePop"; themePop.className = "ui pop tpop"; themePop.hidden = true; themePop.setAttribute("role", "dialog"); themePop.setAttribute("aria-label", "Tema de la pradera");
document.body.append(themePop);

function applyTheme(force = false) {
  const env = readEnv(), key = envKey(env);
  if (!force && key === lastEnv && themeNow) return;
  lastEnv = key;
  const r = themeNow = resolveTheme(themeData.themes, themeData.mods, themeCfg, env);
  applyUi(r); world.setTheme(r.world);
  if (r.id !== lastThemeId) { lastThemeId = r.id; setNightUi(r.world.start === "night"); }          // cada tema arranca en su hora; el botón día/noche sigue mandando
  for (const w of [...themeData.warnings, ...r.warnings]) if (!seenWarn.has(w)) { seenWarn.add(w); toast(w, "warn"); }
  if (!themePop.hidden) renderThemePop();
}
function setCfg(patch: Partial<ThemeConfig>) {
  themeCfg = normalizeConfig({ ...themeCfg, ...patch }); lastLocal = Date.now();
  applyTheme(true); post({ type: "theme:set", patch });                                       // cambia en vivo; el host lo guarda en los ajustes pradera.*
}
function renderThemePop() {
  const c = themeCfg, group = (g: string, title: string, items: Array<[string, string]>, cur: string) =>
    `<div class="tg"><b>${title}</b><div class="seg" data-g="${g}" role="group" aria-label="${title}">${items.map(([v, l]) => `<button type="button" data-v="${esc(v)}" class="${v === cur ? "on" : ""}" aria-pressed="${v === cur}">${esc(l)}</button>`).join("")}</div></div>`;
  const bl = bloom.available ? `<label class="tchk"><input type="checkbox" id="tBloom" ${bloom.reason === "usuario" || bloom.reason === "auto" ? "" : "checked"} ${bloom.reason === "movimiento" ? "disabled" : ""}>Brillo (bloom)</label>
    <p class="tnote">${bloom.reason === "movimiento" ? "Desactivado: tu sistema pide menos movimiento." : bloom.reason === "auto" ? "Se apagó solo porque el equipo no alcanzaba los cuadros. Marca la casilla para probar de nuevo." : "Se apaga solo si los cuadros caen."}</p>` : "";
  const warn = [...(themeNow?.warnings ?? []), ...themeData.warnings].map(w => `<p class="twarn">${esc(w)}</p>`).join("");
  const mode = themeNow ? (c.modo === "nativo" ? `Ahora sigue al IDE: ${themeNow.variant}.` : "") : "";
  themePop.innerHTML = `<h3>Tema</h3>${group("tema", "Estilo", themeData.themes.map(t => [t.id, t.nombre]), c.tema)}${group("modo", "Modo", MODES_UI, c.modo)}${group("estacion", "Estación", SEASONS_UI, c.estacion)}${bl}${warn}${mode ? `<p class="tnote">${esc(mode)}</p>` : ""}`;
}
function toggleThemePop(open?: boolean) {
  const o = open ?? themePop.hidden; if (o) renderThemePop();
  themePop.hidden = !o; bTheme.setAttribute("aria-expanded", String(o)); if (o) togglePop(false);
}
bTheme.onclick = e => { e.stopPropagation(); toggleThemePop(); };
themePop.onclick = e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-v]");
  if (b) setCfg({ [b.parentElement!.dataset.g as keyof ThemeConfig]: b.dataset.v } as Partial<ThemeConfig>);
};
themePop.onchange = e => {
  const el = e.target as HTMLInputElement;
  if (el.id === "tBloom") { world.setBloomEnabled(el.checked); try { vscode.setState?.({ ...(vscode.getState?.() as object | undefined), bloomOff: !el.checked }); } catch { /* sin estado guardado */ } }
};
document.addEventListener("click", e => { if (!themePop.hidden && !themePop.contains(e.target as Node)) toggleThemePop(false); });
world.onBloom = i => { bloom = i; if (!themePop.hidden) renderThemePop(); };
world.onLog = html => log(esc(html), "w");
if ((vscode.getState?.() as { bloomOff?: boolean } | undefined)?.bloomOff) world.setBloomEnabled(false);
watchEnv(() => applyTheme());                                    // el IDE cambió de tema (modo «nativo»)
applyTheme(true);
$("#bLimpio").onclick = () => ponerLimpio(!document.body.classList.contains("limpio"));
document.addEventListener("keydown", e => { if (!editor && !$<HTMLDialogElement>("#resultViews").open && esAtajoLimpio(e)) { e.preventDefault(); ponerLimpio(!document.body.classList.contains("limpio")); } });
window.addEventListener("keydown", e => { if (e.key === "Escape" && cerrarAvisos()) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);      // el primer Escape cierra el aviso, no la ficha
document.addEventListener("keydown", e => {
  if (e.key !== "Escape" || editor || $<HTMLDialogElement>("#resultViews").open) return;      // el editor maneja su propio Escape
  if (!themePop.hidden) { toggleThemePop(false); bTheme.focus(); } else if (!addPop.hidden) { togglePop(false); bAdd.focus(); } else if (drawer) openDrawer(""); else if (selected) select(null);
});

function toast(message: string, level: "info" | "warn" | "error" = "info") { log(esc(message), level === "error" ? "e" : level === "warn" ? "w" : ""); }

// ---------------------------------------------------------------- arrastrar un archivo a un bot
const dropEl = $("#drop"); let dragDepth = 0;
const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].some(t => t === "Files" || t === "text/uri-list" || t === "resourceurls" || t === "codefiles");
addEventListener("dragenter", e => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; dropEl.hidden = false; });
addEventListener("dragover", e => {
  if (!hasFiles(e)) return; e.preventDefault();
  const id = world.pick(e.clientX, e.clientY); world.setHover(id);
  e.dataTransfer!.dropEffect = id ? "copy" : "none";
  dropEl.textContent = id ? `Suéltalo: ${bots.find(b => b.id === id)?.name ?? "el bot"} se encarga` : "Suelta el archivo sobre un bot";
  dropEl.classList.toggle("go", !!id);
});
const endDrag = () => { dragDepth = 0; dropEl.hidden = true; world.setHover(null); };
addEventListener("dragleave", () => { if (--dragDepth <= 0) endDrag(); });
addEventListener("drop", async e => {
  if (!hasFiles(e)) return; e.preventDefault();
  const id = world.pick(e.clientX, e.clientY); const dt = e.dataTransfer!; endDrag();
  if (!id) return toast("Suelta el archivo encima de un bot para que lo procese.", "warn");
  const file = dt.files?.[0];
  const uri = (dt.getData("text/uri-list") || "").split(/\r?\n/).find(l => l && !l.startsWith("#"));
  if (uri && /^file:/.test(uri)) return post({ type: "bot:drop", id, name: decodeURIComponent(uri.split("/").pop() ?? "archivo"), uri });
  if (!file) return toast("No pude leer ese archivo. Usa el botón «Darle un archivo» del panel del bot.", "warn");
  if (file.size > 40 * 1024 * 1024) return toast("El archivo pesa más de 40 MB: usa «Darle un archivo» en el panel del bot.", "warn");
  const buf = new Uint8Array(await file.arrayBuffer()); let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  post({ type: "bot:drop", id, name: file.name, dataB64: btoa(bin) });
});

// ---------------------------------------------------------------- barra de praderas
const applyEntorno = () => {
  const active = praderas.find(p => p.id === praderaActiva);
  const kind = active?.entorno ?? "pradera", badge = $("#placeLabel");
  world.setEntorno(kind, active?.mareaHoras, active?.floracionMin);
  badge.hidden = kind === "pradera"; badge.textContent = ENTORNOS[kind];
};
/** Cambió la pradera que se mira: Publicaciones, Marcas y Gasto (si miran «Esta pradera») se recalculan con la nueva. */
function alcanceCambioPradera() {
  pubUI.repintar();
  if (drawer === "marcas") { if (alcance === "pradera" && marcasUI.pestana === "gasto") tablero.abrir(); renderDrawer(); }
}
// 0.37.11: la ficha del bot es más ancha (420 px por defecto), con su borde izquierdo arrastrable (320 a 720 px) y el ancho recordado
montarAnchoFicha($("#panel"), { leer: () => leerAnchoFicha(vscode.getState?.()), guardar: w => { try { const st = vscode.getState?.(); const base = st && typeof st === "object" && !Array.isArray(st) ? { ...(st as Record<string, unknown>) } : {}; if (w) base.anchoFicha = w; else delete base.anchoFicha; vscode.setState?.(base); } catch { /* el estado es una comodidad */ } } });
const barra = montarBarra($("#pbar"), post, id => {
  praderaActiva = id; selected = null; world.select(null);
  syncing = syncing.then(async () => { applyEntorno(); try { await world.sync(vis(), running); } catch (e) { console.error("escena", e); } chips(); renderPanel(true); renderRoster(); });
  alcanceCambioPradera();
});
/** UNA sola cuenta de bots para la barra y la lista (los de la pradera que se mira; la barra cuenta los de cada pradera). Se pinta apenas llega el estado, sin esperar a la escena 3D: si la escena se atasca, los números siguen diciendo la verdad. */
const pintarConteos = () => barra.update({ praderas, activa: praderaActiva, conteo: Object.fromEntries(praderas.map(p => [p.id, bots.filter(b => praderaDe(praderas, b).id === p.id).length])), actividad: actividadPraderas, marcas: marcaNombres });
// ---------------------------------------------------------------- host
let booted = false, framedOnLoad = false, syncing = Promise.resolve();
window.addEventListener("message", (ev: MessageEvent<ToWebview>) => {
  const m = ev.data;
  if(m.type==="publicacion:audio")pubUI.audio(m.id,m.index,{src:m.src,error:m.error});
  if(m.type==="publicaciones:resultado")pubUI.resultado(m);
  if(m.type==="publicaciones:opcionesTiktok")pubUI.opcionesTiktok(m);
  if (m.type === "marcas:tablero") { if ((m.pradera ?? "") !== (alcance === "pradera" ? praderaActiva : "")) return; tablero.recibir(m.tablero); if (drawer === "marcas") renderDrawer(); }   // una respuesta de otro alcance (se cambió de pradera) no se pinta
  if(m.type==="publicaciones"){
    publicaciones=m.items;redesPorBot=m.redes??{};conexionesPorBot=m.conexiones??{};const n=pubUI.actualizar(m.items,m.marcas,m.agenda,m.confianza);   // pantalla única: la cola de cupos ya viene en items y se cuenta una vez por pieza
    $("#pubCount").textContent=String(n);$("#pubCount").hidden=!n;$("#limpioPub").textContent=`${n} por revisar`;$("#limpioPub").hidden=!n;if(drawer==="marcas")renderDrawer();renderPanel(true);renderRoster();chips();
  }
  if(m.type==="op:fin"&&!m.ok&&m.op.startsWith("publicacion:"))pubUI.fallo();
  if (m.type === "state") {
    for (const nb of m.bots) { const clip = goalClipBot(bots.find(x => x.id === nb.id), nb); if (clip) setTimeout(() => world.preview(nb.id, clip), 400); }
    { const hechos = new Set((m.cumplidos ?? []).map(c => c.botId)); for (const ob of bots) if (hechos.has(ob.id) && !m.bots.some(x => x.id === ob.id) && !cumplidos.some(c => c.botId === ob.id)) world.vanish(ob.id); cumplidos = m.cumplidos ?? []; }     // un bot que cumplió su objetivo y desaparece se desvanece hacia arriba
    const praderaAntes = praderaActiva;
    praderas = m.praderas ?? []; praderaActiva = m.praderaActiva ?? ""; actividadPraderas = m.actividad ?? {}; marcaNombres = m.marcaNombres ?? {};
    destinosGlobales = m.destinosApagados ?? []; fabrica = m.fabrica ?? fabrica; bots = m.bots; templates = m.templates; lastRuns = m.lastRuns; connections = m.connections; secrets = m.secrets ?? {}; webhooks = m.webhooks;
    editor?.update({ templates, bots, connections, running: m.running });
    running = [...new Set([...m.running, ...progress.keys()])].filter(id => m.running.includes(id) || progress.has(id));
    pintarConteos(); renderRoster();
    syncing = syncing.then(async () => {
      if (!booted) { booted = true; await world.boot(m.modelBase); $("#load").classList.add("gone"); setTimeout(() => $("#load").remove(), 600); }
      applyEntorno();
      try { await world.sync(vis(), running); } catch (e) { console.error("escena", e); }      // si la escena falla, la barra, la lista y la ficha igual se actualizan
      if (!framedOnLoad && world.actors.size) {
        framedOnLoad = true;
        if (innerWidth <= innerHeight && (!praderas.find(p => p.id === praderaActiva)?.entorno || praderas.find(p => p.id === praderaActiva)?.entorno === "pradera")) world.frameBots();
      }
      if (selected && !vis().some(b => b.id === selected)) { selected = null; world.select(null); }
      pintarConteos();
      if (praderaAntes !== praderaActiva) alcanceCambioPradera(); else pubUI.repintar();
      chips(); renderPanel(); renderRoster(); if (drawer === "tpl" || drawer === "marcas") renderDrawer();
    }).catch(e => { $("#loadmsg").textContent = "No se pudo cargar la escena: " + (e?.message ?? e); console.error(e); });
  }
  if (m.type === "conn:ingreso") {                // avance de «Iniciar sesión» (sin terminal); si la persona escribe el código pegado y la fase no cambió, no se redibuja
    const antes = ingresoDe(m.v.id)?.fase, escribe = drawerEl.contains(document.activeElement) && !!(document.activeElement as HTMLElement | null)?.hasAttribute("data-ing-codigo");
    wiz = conexionIngreso(m.v, wiz);
    if (drawer === "tools" && !(escribe && antes === m.v.fase)) renderDrawer();
  }
  if (m.type === "conn:created") {
    wiz = conexionCreada(wiz, m.id);
    const pendiente = tomarClaveEnEspera();                  // una clave escrita antes de que existiera la conexión: se guarda ahora (directo al host, nunca queda en el estado)
    if (pendiente && wiz?.id === m.id) vscode.postMessage({ type: "conn:keySave", id: m.id, key: pendiente });
    if (drawer === "tools") renderDrawer();
  }
  if (m.type === "conn:createFailed") { wiz = conexionFallo(wiz, m.error); if (drawer === "tools") renderDrawer(); }
  if (m.type === "conn:keyDone") {                  // solo «tiene clave: sí/no»; la clave no vuelve nunca
    if (wiz && wiz.id === m.id) { wiz = { ...wiz, cambiarClave: m.ok ? false : wiz.cambiarClave, claveMsg: m.ok ? undefined : m.error }; }
    toast(m.ok ? "Clave guardada (cifrada en el IDE)." : (m.error ?? "No se pudo guardar la clave."), m.ok ? "info" : "warn");
    if (drawer === "tools") renderDrawer();
  }
  if (m.type === "runs") { runsOf[m.id] = m.runs; editor?.update({ runs: { ...runsOf } }); if (selected === m.id) renderPanel(); inspector?.update(); }
  if (m.type === "template:tested") editor?.tested(m);
  if (m.type === "code:status") { codeApproved = m.approved; codeInterpreters = m.interpreters; editor?.update({ codeApproved, interpreters: codeInterpreters }); }
  if (m.type === "code:changed") editor?.codeChanged(m.flow, m.stepId, m.code);
  if (m.type === "plantilla:propia") { copiaBorrador = m.nueva ? { id: m.template.id, botId: m.botId } : null; editTemplate(m.template.id, m.template); if (m.nueva) toast(`Edito una copia de trabajo de «${m.template.name}»: se guarda como copia propia solo si cambias algo.`); }
  if (m.type === "template:saved") { editor?.saved(m.ok, m.error); if (m.ok) toast("Plantilla guardada"); }
  if (m.type === "tools") { tools = m; editor?.update({ mcp: m.mcp, databases: m.databases, accounts: m.accounts }); if (selected) renderPanel(); if (drawer === "marcas") renderDrawer(); if (drawer === "tools" && !(drawerEl.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement!.tagName))) renderDrawer(); }
  if (m.type === "views:data") resultViews.receive(m.id, m.template, m.views, m.chat);
  if (m.type === "viewchat:state") resultViews.chat(m.id, m.state, m.text, m.canUndo);
  if (m.type === "event") {
    onEvent(m.event);
    if (m.event.type === "run:start" || m.event.type === "run:end") resultViews.event(m.event.botId, m.event.type === "run:start");
  }
  if (m.type === "toast") toast(m.message, m.level);
  if (m.type === "bot:copiado") toast(avisoCopiado(m.bot.name, m.apagadas, m.porConfigurar), m.apagadas.length || m.porConfigurar.length ? "warn" : "info");
  if (m.type === "video:catalog") { videoCat = m; if (drawer === "vid") renderDrawer(); }
  if (m.type === "video:preview") { studio.preview = { state: m.state, text: m.text, imagen: m.imagen, ajustes: m.ajustes }; if (drawer === "vid") renderDrawer(); }
  if (m.type === "video:status") { studio.status = { state: m.state, text: m.text, path: m.path }; if (drawer === "vid" && !(m.state === "working" && drawerEl.contains(document.activeElement) && /TEXTAREA|INPUT|SELECT/.test(document.activeElement?.tagName ?? ""))) renderDrawer(); }
  if (m.type === "pong") latido.pong(m.v);
  if (m.type === "version") { const v = document.getElementById("ver"), n = document.getElementById("vnew"); if (v) v.textContent = "v" + m.actual; if (n) { n.hidden = !m.nueva; const t = document.getElementById("vnewTxt"); if (t) t.textContent = m.nueva ? `Hay una versión más nueva instalada (${m.nueva}). Recarga la ventana para usarla.` : ""; } }
  if (m.type === "op:fin") { carga.fin(m.op, m.ok, m.error); if (!m.ok && m.error) toast(m.error, "warn"); }
  if (m.type === "theme") { themeData = { themes: m.themes, mods: m.mods, config: m.config, warnings: m.warnings }; if (Date.now() - lastLocal > 800) themeCfg = normalizeConfig(m.config); applyTheme(true); }
});
setInterval(() => { if (selected) renderPanel(); }, 30_000);     // refresca "hace X min"
post({ type: "ready" });
latido.verificar();

try { if (limpioGuardado(vscode.getState?.())) ponerLimpio(true, false); } catch { /* sin estado guardado */ }
