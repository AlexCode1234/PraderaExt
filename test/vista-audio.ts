/** Banco de la pista de escucha (0.37.11): una pieza con video (de la bandeja, de la cola de cupos o con dos videos) abierta en la webview REAL. ?caso=bandeja|cupo|dos */
import { montarPublicaciones } from "../webview/publicaciones";
import type { PublicacionVista } from "../src/publicaciones";
declare global { interface Window { __listo?: boolean; __llamadas: unknown[]; __ui: ReturnType<typeof montarPublicaciones> } }
const caso = new URLSearchParams(location.search).get("caso") ?? "bandeja";
window.__llamadas = [];
const anota = (tipo: string) => (...a: unknown[]) => { window.__llamadas.push([tipo, ...a.filter(x => !(x instanceof HTMLElement))]); };
const el = document.querySelector<HTMLElement>("#publicaciones")!;
const vid = (n: number) => ({ campo: "video", archivo: `C:/x/${n}.mp4`, nombre: `${n}.mp4`, tipo: "video" as const, hash: String(n).padStart(64, "c"), src: `/__no-existe-${n}.mp4` });
const pieza: PublicacionVista = { id: caso === "cupo" ? "cupo:c1" : "p1", botId: "b1", bot: "lunita", runId: "r1", stepId: "principal/1", tarjeta: "Publicar", red: "LinkedIn", redElegida: "linkedin", destino: "Cuenta", texto: "Texto\n\nmás", titulo: "Pieza con video", at: new Date().toISOString(), estado: "pendiente",
  medios: caso === "dos" ? [vid(1), vid(2)] : [vid(1)], ...(caso === "cupo" ? { cupo: { id: "c1", red: "linkedin", estado: "por-aprobar", hora: "08:30", hasta: "09:30", manana: false } } : {}) } as PublicacionVista;
const ui = montarPublicaciones(el, anota("decidir"), anota("actualizar"), anota("noPublicado"), anota("audio"), anota("copiar"), anota("cuentas"), { redesDe: () => ["linkedin"], praderaDe: () => ({ id: "p", nombre: "P" }) });
window.__ui = ui;
(async () => { ui.abrir(); await new Promise(r => setTimeout(r, 50)); ui.actualizar([pieza], [], { filas: [], archivadas: [] }, undefined); await new Promise(r => setTimeout(r, 200)); })().then(() => { window.__listo = true; }, e => { document.title = "error: " + e; window.__listo = true; });
