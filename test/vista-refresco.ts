/** Banco del refresco y de las casillas de Publicaciones (0.37.12): la webview REAL con una pieza de 4 redes + cola, video de verdad y 30 piezas de relleno (la lista tiene scroll). ?caso=uno|lote|bloqueada */
import { montarPublicaciones } from "../webview/publicaciones";
import type { PublicacionVista } from "../src/publicaciones";
declare global { interface Window { __listo?: boolean; __llamadas: unknown[]; __ui: ReturnType<typeof montarPublicaciones>; __empujar: (n: number) => void } }
const caso = new URLSearchParams(location.search).get("caso") ?? "uno";
window.__llamadas = [];
const anota = (tipo: string) => (...a: unknown[]) => { window.__llamadas.push([tipo, ...a.filter(x => !(x instanceof HTMLElement))]); };
const el = document.querySelector<HTMLElement>("#publicaciones")!;
const hash = (n: string) => n.padEnd(64, "c").slice(0, 64);
const reg = (run: string, bot: string, id: string, red: string, hace: number, extra: Partial<PublicacionVista> = {}): PublicacionVista => ({
  id: `${run}-${id}`, botId: bot, bot: `Bot ${bot}`, runId: run, stepId: id, tarjeta: id, red, redElegida: red.toLowerCase() as never, destino: `Cuenta ${red}`, texto: `Texto ${red}`, titulo: `Pieza ${run}`,
  at: new Date(Date.now() - hace).toISOString(), estado: "pendiente", retomable: true, medios: [{ campo: "video", archivo: "C:/x/1.mp4", nombre: "1.mp4", tipo: "video", hash: hash("v" + run), src: "/tmp/clip.mp4" }], ...extra } as PublicacionVista);
const REDES = ["Instagram", "TikTok", "YouTube", "Threads"] as const;
/** Pieza principal: 4 redes por aprobar + LinkedIn en la cola de cupos (su texto se edita). `paso` va cambiando el estado de cada red, como llegan los estados del host. */
const principal = (paso: number): PublicacionVista[] => {
  const est = (red: string): PublicacionVista["estado"] => (paso >= 1 && red === "Instagram" ? (paso >= 4 ? "publicada" : paso >= 2 ? "publicando" : "aprobada") : paso >= 3 && red === "TikTok" ? (paso >= 6 ? "publicada" : "aprobada") : "pendiente");
  const rs = REDES.map(r => reg("main", "b1", r.toLowerCase(), r, 600_000, { estado: est(r), ...(est(r) === "publicada" ? { resultado: JSON.stringify({ url: `https://x.test/${r}` }) } : {}) }));
  const cupo = reg("main", "b1", "cupo", "LinkedIn", 600_000, { id: "cupo:c1", estado: "pendiente", retomable: false, cupo: { id: "c1", red: "linkedin", estado: "por-aprobar", hora: "08:30", manana: false, sinCupo: false } as never });
  return [...rs, cupo];
};
const relleno = (n: number) => Array.from({ length: n }, (_, i) => reg(`f${i}`, `r${i}`, "ig", "Instagram", 1000 + i));
const lote = () => ["a", "b", "c"].flatMap((k, i) => ["Instagram", "YouTube"].map(r => reg(`l${k}`, `bl${k}`, r.toLowerCase(), r, 500_000 - i * 1000)));
const bloqueada = () => [reg("bq", "bb", "ig", "Instagram", 500_000, { estado: "publicando", retomable: false })];
const piezas = (paso: number) => caso === "lote" ? lote() : caso === "bloqueada" ? bloqueada() : [...principal(paso), ...relleno(30)];
const ui = montarPublicaciones(el, anota("decidir"), anota("actualizar"), anota("noPublicado"), anota("audio"), anota("copiar"), anota("cuentas"), {
  publicarTodos: anota("publicarTodos"), lote: anota("lote"), rastro: anota("rastro"), eliminar: anota("eliminar"),
  redesDe: () => ["instagram", "tiktok", "youtube", "threads", "linkedin"], praderaDe: () => ({ id: "p", nombre: "P" }), privacidadGuardada: () => "SELF_ONLY",
  conexionesDe: () => ({ instagram: { estado: "lista" }, tiktok: { estado: "lista" }, youtube: { estado: "lista" }, threads: { estado: "lista" }, linkedin: { estado: "lista" } } as never),
});
window.__ui = ui;
window.__empujar = (n: number) => { ui.actualizar(piezas(n), [], { filas: [], archivadas: [] }, undefined); };
(async () => { ui.abrir(); await new Promise(r => setTimeout(r, 50)); window.__empujar(0); await new Promise(r => setTimeout(r, 250)); })().then(() => { window.__listo = true; }, e => { document.title = "error: " + e; window.__listo = true; });
