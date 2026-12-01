/**
 * Banco de Publicaciones con el ESTADO REAL (2026-12-01, 0.37.7): monta la webview REAL (webview/publicaciones.ts + media/webview.css) con la vista que dejó
 * test/estado-real-prep.ts (publicaciones.json + cadencia.json del respaldo) y el tema nativo de VS Code. Lo usa scripts/capturar-estado-real.mjs.
 * ?tema=claro|oscuro & datos=/ruta/vista.json & pieza=<título o parte> (abre esa pieza de la lista «Todas»)
 */
import { montarPublicaciones } from "../webview/publicaciones";
import { resolveTheme } from "../src/theme";
import { applyUi } from "../webview/theme-ui";
import type { PublicacionVista, RedVideo } from "../src/publicaciones";

declare global { interface Window { __listo?: boolean; __llamadas: unknown[]; __piezas?: () => string[] } }
const q = new URLSearchParams(location.search), oscuro = q.get("tema") === "oscuro", pieza = q.get("pieza") ?? "", datos = q.get("datos") ?? "/test/.out/estado-real-vista.json";
const OSCURO = { "--vscode-editor-background": "#1f1f1f", "--vscode-editor-foreground": "#cccccc", "--vscode-foreground": "#cccccc", "--vscode-descriptionForeground": "#9d9d9d", "--vscode-sideBar-background": "#181818", "--vscode-editorWidget-background": "#202020", "--vscode-button-background": "#0078d4", "--vscode-button-foreground": "#ffffff", "--vscode-focusBorder": "#0078d4", "--vscode-panel-border": "#2b2b2b", "--vscode-input-background": "#313131", "--vscode-input-foreground": "#cccccc", "--vscode-textLink-foreground": "#4daafc", "--vscode-editorError-foreground": "#f85149" };
const CLARO = { "--vscode-editor-background": "#ffffff", "--vscode-editor-foreground": "#3b3b3b", "--vscode-foreground": "#3b3b3b", "--vscode-descriptionForeground": "#616161", "--vscode-sideBar-background": "#f8f8f8", "--vscode-editorWidget-background": "#f8f8f8", "--vscode-button-background": "#005fb8", "--vscode-button-foreground": "#ffffff", "--vscode-focusBorder": "#005fb8", "--vscode-panel-border": "#e5e5e5", "--vscode-input-background": "#ffffff", "--vscode-input-foreground": "#3b3b3b", "--vscode-textLink-foreground": "#005fb8", "--vscode-editorError-foreground": "#e51400" };
document.body.classList.add(oscuro ? "vscode-dark" : "vscode-light");
for (const [k, v] of Object.entries(oscuro ? OSCURO : CLARO)) document.documentElement.style.setProperty(k, v);
applyUi(resolveTheme([], [], { modo: "nativo" }, { vscodeDark: oscuro, vscode: oscuro ? OSCURO : CLARO }));

window.__llamadas = [];
const anota = (tipo: string) => (...a: unknown[]) => { window.__llamadas.push([tipo, ...a.filter(x => !(x instanceof HTMLElement))]); };
const el = document.querySelector<HTMLElement>("#publicaciones")!;
const espera = (ms: number) => new Promise(r => setTimeout(r, ms));
async function correr() {
  const v = await (await fetch(datos)).json() as { items: PublicacionVista[]; redes: Record<string, RedVideo[]>; conexiones: Record<string, Record<string, unknown>> };
  const ui = montarPublicaciones(el, anota("decidir"), anota("actualizar"), anota("noPublicado"), anota("audio"), anota("copiar"), anota("cuentas"), {
    eliminar: anota("eliminar"), publicarEn: anota("publicarEn"), sePublico: anota("sePublico"), publicarTodos: anota("publicarTodos"), rechazarPieza: anota("rechazarPieza"),
    devolverJuez: anota("devolverJuez"), guardarTexto: anota("guardarTexto"), cadencia: anota("cadencia"), confianza: anota("confianza"), lote: anota("lote"), pedirCambio: anota("pedirCambio"),
    redesDe: b => v.redes[b], apagadasDe: () => undefined, conexionesDe: b => v.conexiones[b] as never, privacidadTiktok: anota("privacidadTiktok"),
  });
  ui.abrir(); await espera(50);
  ui.actualizar(v.items, [], { filas: [], archivadas: [] }, undefined);
  await espera(120);
  // «Todas»: el estado real completo, no solo lo que pide tu autorización
  el.querySelector<HTMLElement>("#pubTab-todas")?.click(); await espera(80);
  const filas = () => [...el.querySelectorAll<HTMLElement>("#pubLista [data-pub-select]")];
  window.__piezas = () => filas().map(f => (f.querySelector(".pub-row-tit")?.textContent ?? f.textContent ?? "").trim());
  if (pieza) { const f = filas().find(x => (x.textContent ?? "").toLowerCase().includes(pieza.toLowerCase())); if (!f) throw new Error(`no encuentro la pieza «${pieza}»: ${window.__piezas().join(" | ")}`); f.click(); await espera(120); }
  const canal = q.get("canal"); if (canal) { el.querySelector<HTMLElement>(`[data-pub-canal="${canal}"]`)?.click(); await espera(60); }
  if (q.get("abrir")) { el.querySelector<HTMLElement>(q.get("abrir")!)?.click(); await espera(60); }
}
correr().then(() => { window.__listo = true; }, e => { document.title = `error: ${e}`; window.__listo = true; console.error(String(e)); });
