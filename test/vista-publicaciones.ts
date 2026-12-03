/**
 * Banco de la pantalla Publicaciones en un navegador real (2026-11-29): monta la webview REAL (webview/publicaciones.ts + media/webview.css) con el fixture de
 * 200 bots y el tema nativo de VS Code (claro u oscuro). Lo usa scripts/capturar-publicaciones.mjs para las capturas y las mediciones.
 * ?tema=claro|oscuro & tid=<id de un tema de media/themes: anime, neon-nocturno, pixel-art, plastilina> (0.37.18: con tid se usa el motor de temas REAL en vez del tema nativo) & escena=bandeja|detalle|juez|lote|publicadas|agenda|vacio|cargando|error|angosta
 */
import { montarPublicaciones } from "../webview/publicaciones";
import { resolveTheme } from "../src/theme";
import { applyUi } from "../webview/theme-ui";
import neon from "../media/themes/neon-nocturno.json";
import pixel from "../media/themes/pixel-art.json";
import plastilina from "../media/themes/plastilina.json";
import { fixture200 } from "./fixtures/publicaciones-200-bots";

declare global { interface Window { __listo?: boolean; __llamadas: unknown[]; __medir?: () => unknown } }
const q = new URLSearchParams(location.search), oscuro = q.get("tema") === "oscuro", escena = q.get("escena") ?? "bandeja";
// colores de los temas por defecto de VS Code (Dark Modern / Light Modern): lo que el IDE le pasa a la webview
const OSCURO = { "--vscode-editor-background": "#1f1f1f", "--vscode-editor-foreground": "#cccccc", "--vscode-foreground": "#cccccc", "--vscode-descriptionForeground": "#9d9d9d", "--vscode-sideBar-background": "#181818", "--vscode-editorWidget-background": "#202020", "--vscode-input-background": "#313131", "--vscode-button-background": "#0078d4", "--vscode-focusBorder": "#0078d4", "--vscode-testing-iconPassed": "#73c991", "--vscode-errorForeground": "#f85149", "--vscode-editorWarning-foreground": "#cca700" };
const CLARO = { "--vscode-editor-background": "#ffffff", "--vscode-editor-foreground": "#3b3b3b", "--vscode-foreground": "#3b3b3b", "--vscode-descriptionForeground": "#616161", "--vscode-sideBar-background": "#f8f8f8", "--vscode-editorWidget-background": "#f8f8f8", "--vscode-input-background": "#ffffff", "--vscode-button-background": "#005fb8", "--vscode-focusBorder": "#005fb8", "--vscode-testing-iconPassed": "#388a34", "--vscode-errorForeground": "#f85149", "--vscode-editorWarning-foreground": "#bf8803" };
document.body.classList.add(oscuro ? "vscode-dark" : "vscode-light");
for (const [k, v] of Object.entries(oscuro ? OSCURO : CLARO)) document.documentElement.style.setProperty(k, v);
const tid = q.get("tid");
applyUi(tid ? resolveTheme([neon, pixel, plastilina] as never, [], { tema: tid, modo: oscuro ? "oscuro" : "claro" }) : resolveTheme([], [], { modo: "nativo" }, { vscodeDark: oscuro, vscode: oscuro ? OSCURO : CLARO }));

const AHORA = Date.now(), fx = fixture200(AHORA);
window.__llamadas = [];
const anota = (tipo: string) => (...a: unknown[]) => { window.__llamadas.push([tipo, ...a.filter(x => !(x instanceof HTMLElement))]); };
const el = document.querySelector<HTMLElement>("#publicaciones")!;
const ui = montarPublicaciones(el, anota("decidir"), anota("actualizar"), anota("noPublicado"), anota("audio"), anota("copiar"), anota("cuentas"), {
  eliminar: anota("eliminar"), publicarEn: anota("publicarEn"), sePublico: anota("sePublico"), publicarTodos: anota("publicarTodos"), rechazarPieza: anota("rechazarPieza"),
  devolverJuez: anota("devolverJuez"), guardarTexto: anota("guardarTexto"), cadencia: anota("cadencia"), confianza: anota("confianza"), lote: anota("lote"),
  redesDe: b => fx.redesDe[b], praderaDe: b => fx.praderaDe[b], apagadasDe: () => undefined, conexionesDe: () => undefined,
});
const espera = (ms: number) => new Promise(r => setTimeout(r, ms));
const clic = (s: string) => { const b = el.querySelector<HTMLElement>(s); if (!b) throw new Error(`no encuentro ${s}`); b.click(); };
async function correr() {
  ui.abrir();
  if (escena === "cargando") { await espera(300); return; }
  if (escena === "error") { await espera(10_400); return; }
  await espera(50);
  ui.actualizar(escena === "vacio" ? [] : fx.items, [], { filas: escena === "vacio" ? [] : fx.agenda, archivadas: [] }, fx.confianza);
  await espera(80);
  if (escena === "detalle") {
    // una lámina de Homura: confianza 3 de 3, varias suyas en la bandeja
    clic('[data-chip-bot="bot001"]'); await espera(60);
    const fila = [...el.querySelectorAll<HTMLElement>("#pubLista [data-pub-select]")].find(b => b.querySelector(".pb-mini img"));
    fila?.click();
  }
  if (escena === "juez") { clic('[data-chip-estado="ajustes"]'); await espera(60); el.querySelectorAll<HTMLElement>("#pubLista [data-pub-select]")[1]?.click(); }
  if (escena === "lote") { clic('[data-chip-bot="bot001"]'); await espera(60); el.querySelectorAll<HTMLElement>("#pubLista [data-pub-select]")[0]?.click(); await espera(40); clic("[data-pub-sel-bot]"); }
  if (escena === "publicadas") { clic("#pubTab-publicadas"); await espera(60); el.querySelectorAll<HTMLElement>("#pubLista [data-pub-select]")[2]?.click(); }
  if (escena === "agenda") clic("#pubTab-agenda");
  if (escena === "praderas") { clic("#pubPraderaBtn"); await espera(30); const i = el.querySelector<HTMLInputElement>("#pubPraderaBusca")!; i.value = "co"; i.dispatchEvent(new Event("input")); }
  if (escena === "bots") { clic("[data-chips-mas]"); await espera(30); const i = el.querySelector<HTMLInputElement>("#pubBotsBusca")!; i.value = "Ho"; i.dispatchEvent(new Event("input")); }
  if (escena === "buscar") { const i = el.querySelector<HTMLInputElement>("#pubBuscar")!; i.value = "Homura carretera"; i.dispatchEvent(new Event("input")); await espera(250); }
  if (escena === "devolver") { clic('[data-chip-estado="ajustes"]'); await espera(60); el.querySelectorAll<HTMLElement>("#pubLista [data-pub-select]")[1]?.click(); await espera(60); clic("[data-pub-juez-abrir]"); const t = el.querySelector<HTMLTextAreaElement>(".pub-juez:not([hidden]) textarea"); if (t) t.value = "En la escena 3 el subtítulo tapa la cara; revisa también el ritmo del final."; }
  // 2026-12-01: estado de envío por red. «envio» = enviando (anillo y «Enviando…»); «resultado» = una red publicada con «ver» y otra que no salió, con motivo.
  if (escena === "envio" || escena === "resultado" || escena === "cuenta") {
    clic('[data-chip-bot="bot001"]'); await espera(60);
    const fila = [...el.querySelectorAll<HTMLElement>("#pubLista [data-pub-select]")].find(b => b.querySelector(".pb-mini img")); fila?.click(); await espera(80);
    const id = el.querySelector<HTMLElement>("#pubLista .pub-row.selected")?.dataset.pubSelect ?? fila?.dataset.pubSelect, it = fx.items.find(p => p.id === id) ?? fx.items.find(p => p.estado === "pendiente")!;
    clic('[data-pub-todos]'); await espera(60); if (escena === "cuenta") return; clic("[data-envio-ya]"); await espera(60);
    if (escena === "resultado") {
      ui.resultado({ botId: it.botId, runId: it.runId, titulo: it.titulo ?? "", nivel: "warn", mensaje: "Publicado en YouTube. Falló: Threads (Falta elegir la privacidad de TikTok).", resultados: [{ red: "youtube", estado: "publicado" }, { red: "threads", estado: "fallido", motivo: "Falta autorizar la cuenta seleccionada." }] });
    }
    await espera(80); el.querySelector<HTMLElement>('[data-pub-canal="threads"]')?.click();
  }
  await espera(150);
}
/** Mediciones para la puerta de salida: sin scroll de página, barra de acciones dentro de la ventana, filas pintadas y contraste del texto. */
window.__medir = () => {
  const hex = (c: string) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = "1"] = m[1].split(/[,/\s]+/).filter(Boolean); return { r: +r, g: +g, b: +b, a: +a }; };
  const lum = (c: { r: number; g: number; b: number }) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const fondo = (e: Element | null): { r: number; g: number; b: number } => { for (let x = e; x; x = x.parentElement) { const c = hex(getComputedStyle(x).backgroundColor); if (c && c.a > 0.5) return c; } return hex(getComputedStyle(document.body).backgroundColor) ?? { r: 255, g: 255, b: 255 }; };
  const contraste = (e: Element) => { const fg = hex(getComputedStyle(e).color)!, bg = fondo(e), a = lum(fg), b = lum(bg); return +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2); };
  const SEL = [".pub-row-tit", ".pub-row-top b", ".pub-row-top small", ".pub-row-estado", ".pb-juez-ok", ".pb-juez-warn", ".pb-juez-bad", ".pb-chip", ".pb-chip.on", ".pub-tabs button.on", ".pub-tabs button:not(.on)", ".pb-cuenta", ".pb-meta", ".pb-ficha-cab h3", ".pub-barra .btn.pri", ".pub-barra .btn.danger", ".pub-barra .btn:not(.pri):not(.danger)", ".pub-barra-nota", ".pb-conf-txt", ".pub-conf-ofrece", ".pb-dia", ".pb-quien-auto", ".pb-quien-tu", ".pb-ag-estado", ".pb-ag-txt", ".pb-cab-txt", ".pub-empty p", ".pub-canal-marca", ".pb-hora"];
  const medidas: Record<string, number> = {};
  for (const s of SEL) { const e = [...el.querySelectorAll(s)].find(x => (x as HTMLElement).offsetParent && !(x as HTMLButtonElement).disabled); if (e) medidas[s] = contraste(e); }
  const barra = el.querySelector(".pb-detalle .pub-barra")?.getBoundingClientRect();
  return {
    scrollPagina: document.documentElement.scrollHeight - innerHeight, ventana: [innerWidth, innerHeight],
    barraDentro: barra ? barra.bottom <= innerHeight && barra.top > 0 : null, filasPintadas: el.querySelectorAll("#pubLista .pb-v").length,
    contraste: medidas, menorContraste: Math.min(...Object.values(medidas)),
  };
};
correr().then(() => { window.__listo = true; }, e => { document.title = `error: ${e}`; window.__listo = true; });
