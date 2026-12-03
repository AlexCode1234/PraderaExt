/**
 * Banco de las PREGUNTAS DEL FLUJO de Publicaciones (0.37.13): la webview REAL con dobles del host (nada sale a una red). ?caso=
 *  preg     pieza del bot b1 con Instagram, TikTok y YouTube por aprobar (TikTok SIN privacidad guardada) + LinkedIn ya publicada; cuentas y marca de prueba
 *  lote     dos piezas (bots l1 y l2) con Instagram y TikTok por aprobar, ninguna con privacidad de TikTok
 *  apagada  la pieza de «preg» con YouTube apagada para el bot
 *  nunca    0.37.15: LinkedIn y YouTube por aprobar + Facebook SIN cuenta conectada nunca (parte desmarcada) y Threads sin destino
 *  dos      0.37.15: LinkedIn y YouTube por aprobar y nada más (todo publicado = sin canales por elegir)
 *  ig       0.37.15: la pieza de «preg» con Instagram apagado para el bot (de fábrica): no aparece como pendiente, pregunta ni error; más una pieza de SOLO Instagram que no se ve
 * Las llamadas al host quedan en window.__llamadas: [tipo, ...argumentos sin los botones].
 */
import { montarPublicaciones } from "../webview/publicaciones";
import type { DestinosBot, PublicacionVista } from "../src/publicaciones";
declare global { interface Window { __listo?: boolean; __llamadas: unknown[][]; __ui: ReturnType<typeof montarPublicaciones>; __empujar: () => void } }
const caso = new URLSearchParams(location.search).get("caso") ?? "preg";
window.__llamadas = [];
const anota = (tipo: string) => (...a: unknown[]) => { window.__llamadas.push([tipo, ...a.filter(x => !(x instanceof HTMLElement))]); };
const el = document.querySelector<HTMLElement>("#publicaciones")!;
const hash = (n: string) => n.padEnd(64, "c").slice(0, 64);
const CUENTA: Record<string, string> = { Instagram: "TuCanal · @tucanal", TikTok: "tucanal", YouTube: "Canal de prueba", LinkedIn: "Perfil de prueba" };
const reg = (run: string, bot: string, red: string, extra: Partial<PublicacionVista> = {}): PublicacionVista => ({
  id: `${run}-${red.toLowerCase()}`, botId: bot, bot: `Bot ${bot}`, runId: run, stepId: red, tarjeta: red, red, redElegida: red.toLowerCase() as never, destino: `Cuenta ${red}`, texto: `Texto ${red}`, titulo: `Pieza ${run}`,
  at: new Date(Date.now() - 600_000).toISOString(), estado: "pendiente", retomable: true, cuentaId: `${red.toLowerCase()}-prueba`, cuentaNombre: CUENTA[red], marcaId: "m1", marcaNombre: "Marca de prueba",
  medios: [{ campo: "video", archivo: "C:/x/1.mp4", nombre: "1.mp4", tipo: "video", hash: hash("v" + run) }], ...extra } as PublicacionVista);
const preg = () => [reg("p1", "b1", "Instagram"), reg("p1", "b1", "TikTok"), reg("p1", "b1", "YouTube"),
  reg("p1", "b1", "LinkedIn", { estado: "publicada", retomable: false, resultado: JSON.stringify({ url: "https://x.test/li" }), publicadaEn: new Date().toISOString() })];
const lote = () => ["l1", "l2"].flatMap((b, i) => [reg(`r${b}`, b, "Instagram", { at: new Date(Date.now() - 600_000 - i * 1000).toISOString() }), reg(`r${b}`, b, "TikTok", { at: new Date(Date.now() - 600_000 - i * 1000).toISOString() })]);
const nunca = () => [reg("n1", "b1", "LinkedIn"), reg("n1", "b1", "YouTube")];
const ig = () => [...preg(), reg("solo", "b1", "Instagram", { titulo: "Pieza solo Instagram", at: new Date(Date.now() - 900_000).toISOString() })];
const piezas = () => caso === "lote" ? lote() : caso === "nunca" || caso === "dos" ? nunca() : caso === "ig" ? ig() : preg();
const privacidad: Record<string, string> = {};
let ui: ReturnType<typeof montarPublicaciones>;
ui = montarPublicaciones(el, anota("decidir"), anota("actualizar"), anota("noPublicado"), anota("audio"), anota("copiar"), anota("cuentas"), {
  publicarTodos: anota("publicarTodos"), publicarEn: anota("publicarEn"), lote: anota("lote"), rastro: anota("rastro"), destino: anota("destino"),
  redesDe: () => caso === "lote" ? ["instagram", "tiktok"] : caso === "nunca" ? ["linkedin", "youtube", "facebook"] : caso === "dos" ? ["linkedin", "youtube"] : ["linkedin", "instagram", "tiktok", "youtube"], praderaDe: () => ({ id: "p", nombre: "P" }),
  privacidadGuardada: b => privacidad[b],
  apagadasDe: (): DestinosBot | undefined => caso === "apagada" ? { youtube: false } : caso === "ig" ? { instagram: false } : undefined,
  // TikTok contesta sus opciones al toque (creator_info de mentira)
  pedirOpcionesTiktok: b => { setTimeout(() => ui.opcionesTiktok({ botId: b, opciones: ["PUBLIC_TO_EVERYONE", "SELF_ONLY"] }), 0); },
  conexionesDe: () => caso === "nunca" ? ({ linkedin: { estado: "lista", cuenta: CUENTA.LinkedIn }, youtube: { estado: "lista", cuenta: CUENTA.YouTube }, facebook: { estado: "falta", motivo: "Falta conectar la cuenta Meta de esta marca." } } as never) : ({ instagram: { estado: "lista", cuenta: CUENTA.Instagram }, tiktok: { estado: "lista", cuenta: CUENTA.TikTok }, youtube: { estado: "lista", cuenta: CUENTA.YouTube }, linkedin: { estado: "lista", cuenta: CUENTA.LinkedIn } } as never),
});
window.__ui = ui;
window.__empujar = () => { ui.actualizar(piezas(), [], { filas: [], archivadas: [] }, undefined); };
(async () => { ui.abrir(); await new Promise(r => setTimeout(r, 50)); window.__empujar(); await new Promise(r => setTimeout(r, 250)); })().then(() => { window.__listo = true; }, e => { document.title = "error: " + e; window.__listo = true; });
