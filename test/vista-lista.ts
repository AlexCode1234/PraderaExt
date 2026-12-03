/** Banco de la lista de Publicaciones (0.37.11): la webview REAL con piezas armadas por la prueba (window.__ui, window.__mk). */
import { montarPublicaciones } from "../webview/publicaciones";
import type { PublicacionVista } from "../src/publicaciones";
declare global { interface Window { __ui: ReturnType<typeof montarPublicaciones>; __mk: (id: string, cupo: "por-aprobar" | "aprobada", minAtras: number, bot?: string, extra?: Partial<PublicacionVista>) => PublicacionVista; __llamadas: unknown[]; __listo?: boolean } }
window.__llamadas = [];
const anota = (t: string) => (...a: unknown[]) => { window.__llamadas.push([t, ...a.filter(x => !(x instanceof HTMLElement))]); };
window.__mk = (id, cupo, min, bot = "lunita", extra = {}) => ({ id: "cupo:" + id, botId: bot, bot, runId: "r" + id, stepId: "principal/1", tarjeta: "Publicar", red: "LinkedIn", redElegida: "linkedin", destino: "Cuenta", texto: "Texto " + id, titulo: "Pieza " + id,
  at: new Date(Date.now() - min * 60_000).toISOString(), estado: "pendiente", medios: [], cupo: { id, red: "linkedin", estado: cupo, hora: "08:30", hasta: "09:30", manana: false }, ...extra } as PublicacionVista);
const el = document.querySelector<HTMLElement>("#publicaciones")!;
window.__ui = montarPublicaciones(el, anota("decidir"), anota("actualizar"), anota("noPublicado"), anota("audio"), anota("copiar"), anota("cuentas"), { redesDe: () => ["linkedin"], praderaDe: () => ({ id: "p", nombre: "P" }), rechazarPieza: anota("rechazarPieza") });
window.__ui.abrir(); setTimeout(() => { window.__listo = true; }, 100);
