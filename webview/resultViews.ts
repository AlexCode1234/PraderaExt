import type { AutoKind, AutoWidget, TemplateView, ViewState, ViewStates, ViewTable, ViewValue } from "../src/resultViews";
import { autoResultView, sourceOf, vistasEfectivas } from "../src/resultViews";
import type { Bot, FlowTemplate, FromWebview, LlmTotal, RunRecord } from "../src/types";
import { fmtCost, fmtDate, fmtGastoIA, fmtMs, fmtTokens, perfDashboard, type PerfDashboard } from "./inspector";

const number = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat("es-CL", { dateStyle: "short", timeStyle: "short" });
const stamp = (at: string) => date.format(new Date(at));
const val = (value: number | string, unit?: string) => (typeof value === "number" ? number.format(value) : value) + (unit ? " " + unit : "");

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, cls?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function trend(points: ViewState["series"][number], unit?: string): HTMLElement {
  const container = node("div", undefined, "rv-trend");
  if (points.length < 2) {
    container.append(node("p", "Se necesitan dos lecturas para ver la tendencia.", "help"));
    return container;
  }
  const canvas = node("canvas");
  canvas.width = 720; canvas.height = 164;
  canvas.setAttribute("aria-hidden", "true");
  container.append(canvas);
  const ctx = canvas.getContext("2d");
  const values = points.map(p => p.value), low = Math.min(...values), high = Math.max(...values);
  const times = points.map(p => Date.parse(p.at)), span = times.at(-1)! - times[0];
  const [width, height] = [canvas.width, canvas.height];
  const x = (i: number) => 12 + (span ? (times[i] - times[0]) / span : i / (points.length - 1)) * (width - 24);
  const y = (value: number) => height - 12 - (high === low ? 0.5 : (value - low) / (high - low)) * (height - 24);
  if (ctx) {
    // Los colores se leen después de montar el gráfico en el tema activo.
    requestAnimationFrame(() => {
      if (!canvas.isConnected) return;
      const css = getComputedStyle(canvas);
      ctx.strokeStyle = css.color;
      ctx.lineWidth = 3;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      values.forEach((v, i) => i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)));
      ctx.stroke();
      ctx.fillStyle = css.color;
      ctx.beginPath(); ctx.arc(x(values.length - 1), y(values.at(-1)!), 5, 0, Math.PI * 2); ctx.fill();
    });
  }
  const range = node("div", undefined, "rv-range");
  range.append(node("span", stamp(points[0].at)), node("span", stamp(points.at(-1)!.at)));
  container.append(range, node("p", `Mín. ${val(low, unit)} · Máx. ${val(high, unit)}`, "help"));
  const history = node("details"), rows = node("tbody"), table = node("table");
  const labels = node("tr");
  for (const name of ["Fecha", "Valor"]) { const th = node("th", name); th.scope = "col"; labels.append(th); }
  const header = node("thead"); header.append(labels); table.append(header, rows);
  for (const point of [...points].reverse()) {
    const row = node("tr"); row.append(node("td", stamp(point.at)), node("td", val(point.value, unit))); rows.append(row);
  }
  history.append(node("summary", "Ver lecturas"), table);
  container.append(history);
  return container;
}

type Series = ViewState["series"][number];
interface Ctx { /** Filas de tabla desplegadas («Ver más»), por clave de widget. */ more: Set<string>; repaint: () => void; openFile: (path: string) => void }
const PREVIEW_ROWS = 10;

function tableEl(t: ViewTable, key: string, ctx: Ctx): HTMLElement {
  const box = node("div", undefined, "rv-tablewrap");
  const open = ctx.more.has(key), rows = open ? t.rows : t.rows.slice(0, PREVIEW_ROWS);
  const table = node("table", undefined, "insp-tbl data"), head = node("tr"), body = node("tbody");
  for (const c of t.columns) { const th = node("th", c); th.scope = "col"; head.append(th); }
  if (t.bars) { const th = node("th", "Proporción"); th.scope = "col"; head.append(th); }
  const top = t.bars ? Math.max(1, ...t.rows.map(r => Number(r[1]) || 0)) : 0;
  for (const r of rows) {
    const tr = node("tr");
    r.forEach((c, i) => { const td = node("td", c); if (t.bars && i === 1) td.className = "rv-num"; tr.append(td); });
    if (t.bars) {
      const td = node("td"), bar = node("span", undefined, "insp-bar"), fill = node("i");
      fill.style.width = Math.max(2, Math.round(((Number(r[1]) || 0) / top) * 100)) + "%";
      bar.append(fill); td.append(bar); tr.append(td);
    }
    body.append(tr);
  }
  const thead = node("thead"); thead.append(head); table.append(thead, body);
  const wrap = node("div", undefined, "insp-tblwrap"); wrap.tabIndex = 0; wrap.setAttribute("role", "region"); wrap.setAttribute("aria-label", "Tabla desplazable"); wrap.append(table);
  box.append(wrap);
  const foot = node("div", undefined, "rv-tablefoot");
  foot.append(node("span", t.bars ? `${t.total} filas contadas` : `${rows.length} de ${t.total} filas`, "help"));
  if (t.rows.length > PREVIEW_ROWS) {
    const more = node("button", open ? "Ver menos" : `Ver más (${t.rows.length - PREVIEW_ROWS})`, "btn sm");
    more.type = "button"; more.setAttribute("aria-expanded", String(open));
    more.onclick = () => { if (open) ctx.more.delete(key); else ctx.more.add(key); ctx.repaint(); };
    foot.append(more);
  }
  box.append(foot);
  return box;
}

/** Un indicador ya resuelto (declarado en la spec o armado por la vista automática). Todo texto entra con textContent. */
function widgetEl(kind: AutoKind, title: string, value: ViewValue, series: Series, unit: string | undefined, key: string, ctx: Ctx, file?: AutoWidget["file"]): HTMLElement {
  const el = node("article", undefined, `rv-widget rv-${kind}`);
  el.append(node("h3", title));
  if (kind === "file" && file) {
    const open = node("button", `${file.media === "video" ? "Abrir video" : "Abrir imagen"} · ${file.path.split(/[\\/]/).at(-1)}`, "btn");
    open.type = "button"; open.onclick = () => ctx.openFile(file.path);
    el.append(open, node("p", file.path, "help rv-path"));
  } else if (kind === "alerts" && Array.isArray(value)) {
    if (!value.length) el.append(node("p", "Sin alertas activas", "rv-clear"));
    else {
      const list = node("ul");
      for (const alert of value) {
        const row = node("li");
        row.append(node("span", { info: "Información", warning: "Aviso", critical: "Crítica" }[alert.severity], `rv-badge rv-${alert.severity}`), node("span", alert.title));
        list.append(row);
      }
      el.append(list);
    }
  } else if (kind === "table" && value && typeof value === "object" && !Array.isArray(value) && "rows" in value) el.append(tableEl(value, key, ctx));
  else if (kind === "kv" && value && typeof value === "object" && !Array.isArray(value) && "pairs" in value) {
    const dl = node("dl", undefined, "rv-kv");
    for (const [k, v] of value.pairs) { const row = node("div"); row.append(node("dt", k), node("dd", v || "—")); dl.append(row); }
    el.append(dl);
  } else if (kind === "text" && typeof value === "string") el.append(node("pre", value, "rv-text"));
  else {
    el.append(node("p", typeof value === "string" || typeof value === "number" ? val(value, unit) : "Sin datos", "rv-number"));
    if (kind === "trend") el.append(trend(series, unit));
  }
  return el;
}

function widget(view: TemplateView, index: number, data: ViewState | undefined, ctx: Ctx) {
  const def = view.widgets[index];
  return widgetEl(def.kind, def.title, data?.latest?.values[index] ?? null, data?.series[index] ?? [], def.unit, `${view.id}:${index}`, ctx);
}

// ---------------------------------------------------------------- rendimiento (los números salen de perfDashboard: sin modelo)
const NI = "no informado";
function kpi(label: string, value: string, ni = false): HTMLElement {
  const el = node("div", undefined, "insp-kv"); el.append(node("span", label), node("b", value, ni ? "ni" : ""));
  return el;
}
function perfTable(headers: string[], rows: Array<Array<string | HTMLElement>>, caption: string, top?: number): HTMLElement {
  const table = node("table", undefined, "insp-tbl data"), head = node("tr");
  table.append(node("caption", caption, "sr-only"));
  for (const h of headers) { const th = node("th", h); th.scope = "col"; head.append(th); }
  const thead = node("thead"); thead.append(head);
  const body = node("tbody");
  rows.forEach((r, i) => { const tr = node("tr", undefined, i === top ? "rv-top" : ""); for (const c of r) { const td = node("td"); if (typeof c === "string") td.textContent = c; else td.append(c); tr.append(td); } body.append(tr); });
  table.append(thead, body);
  const wrap = node("div", undefined, "insp-tblwrap"); wrap.tabIndex = 0; wrap.setAttribute("role", "region"); wrap.setAttribute("aria-label", caption); wrap.append(table);
  return wrap;
}
const costCell = (cost: number | undefined, noCost: number, hadCalls: boolean, estimado?: number): string =>
  fmtGastoIA(cost, Number(hadCalls), noCost, estimado);

export function renderPerf(perf: PerfDashboard, bot?: Pick<Bot, "goal" | "goalHistory">): HTMLElement {
  const root = node("div", undefined, "rv-perf");
  const metas = [...(bot?.goal && bot.goal.estado !== "inactivo" ? [bot.goal] : []), ...(bot?.goalHistory ?? []).slice().reverse()];
  const mostrarMetas = () => {
    if (!metas.length) return;
    const area = node("section", undefined, "rv-section");
    area.append(node("h3", "Objetivos"), perfTable(["Objetivo", "Estado", "Tiempo activo", "Modelo y juez", "Tarjetas"],
      metas.map(g => [g.text, g.estado, fmtMs(g.msUsados), g.llamadas ? fmtCost(g.usd) : "—",
        g.gastoPlantillas?.llamadas ? costCell(g.gastoPlantillas.costUsd, g.gastoPlantillas.sinCosto, true, g.gastoPlantillas.estimadoUsd) : "—"]), "Rendimiento de objetivos"));
    root.append(area);
  };
  const chatKpi = (): HTMLElement | undefined => perf.chat?.llamadas ? kpi("Chat visual", `${perf.chat.llamadas} ${perf.chat.llamadas === 1 ? "llamada" : "llamadas"} · ${perf.chat.costUsd === undefined ? "costo " + NI : fmtCost(perf.chat.costUsd)}${perf.chat.costUsd !== undefined && perf.chat.sinCosto ? ` (+${perf.chat.sinCosto} sin costo informado)` : ""}`, perf.chat.costUsd === undefined) : undefined;
  if (!perf.runs) {
    root.append(node("p", "Aún no hay ejecuciones guardadas. Ejecuta el bot una vez y aquí verás su rendimiento y su gasto.", "rv-empty"));
    const c = chatKpi(); if (c) { const k = node("div", undefined, "rv-kpis"); k.append(c); root.append(k); }
    mostrarMetas();
    return root;
  }
  const kpis = node("div", undefined, "rv-kpis");
  const calls = perf.cost.callsWithCost + perf.cost.callsNoCost;
  const usaCreditos = perf.cost.creditosHiggs !== undefined;
  const colCreditos = usaCreditos ? ["Créditos Higgsfield"] : [];
  const creditos = (n?: number): string[] => usaCreditos ? [n === undefined ? "—" : String(Number(n.toFixed(6)))] : [];
  kpis.append(
    kpi("Ejecuciones", String(perf.runs)), kpi("Éxito", `${perf.okPct}% (${perf.ok} de ${perf.runs})`), kpi("Duración media", fmtMs(perf.avgMs)),
    kpi("Última ejecución", perf.last ? `${fmtDate(perf.last.at)} · ${perf.last.ok ? "bien" : "falló"} · ${fmtMs(perf.last.ms)}` : "—"),
    kpi("Gasto de corridas", costCell(perf.cost.totalUsd, perf.cost.callsNoCost, calls > 0, perf.cost.estimadoUsd), calls > 0 && perf.cost.totalUsd === undefined),
  );
  if (usaCreditos) kpis.append(kpi("Higgsfield · créditos cotizados", creditos(perf.cost.creditosHiggs)[0]));
  const chatEl = chatKpi(); if (chatEl) kpis.append(chatEl);
  root.append(kpis);
  mostrarMetas();
  const costPoints = perf.perRun.flatMap(r => (r.costUsd === undefined ? [] : [{ at: r.at, value: r.costUsd }]));
  const charts = node("div", undefined, "rv-grid");
  const c1 = node("article", undefined, "rv-widget rv-trend"); c1.append(node("h3", "Gasto por ejecución (US$)"), costPoints.length ? trend(costPoints, "US$") : node("p", calls ? "El proveedor no informó el costo de estas ejecuciones." : "Estas ejecuciones no usaron IA.", "help"));
  const c2 = node("article", undefined, "rv-widget rv-trend"); c2.append(node("h3", "Duración por ejecución"), trend(perf.perRun.map(r => ({ at: r.at, value: r.ms / 1000 })), "s"));
  if (calls) charts.append(c1); charts.append(c2); root.append(charts);
  const sec = (title: string, body: HTMLElement) => { const s = node("section", undefined, "rv-section"); s.append(node("h3", title), body); root.append(s); };
  sec("Por plantilla y versión", perfTable(["Plantilla", "Corridas", "Tiempo medio", "Máximo", "Costo", ...colCreditos],
    perf.plantillas.map(p => [p.nombre, String(p.corridas), fmtMs(p.ms / p.corridas), fmtMs(p.maxMs), costCell(p.costUsd, p.callsNoCost, p.costUsd !== undefined || p.callsNoCost > 0, p.estimadoUsd), ...creditos(p.creditosHiggs)]), "Rendimiento por plantilla"));
  const masCostosa = [...perf.steps].filter(s => s.costUsd !== undefined && s.costUsd > 0).sort((a,b) => (b.costUsd ?? 0) - (a.costUsd ?? 0))[0];
  if (masCostosa) root.append(node("p", "Mayor gasto registrado · " + masCostosa.title + " · " + masCostosa.plantilla + " · " + fmtCost(masCostosa.costUsd), "help"));
  if (perf.steps.length) sec("Por tarjeta", perfTable(["Tarjeta", "Plantilla · flujo", "Veces", "Tiempo medio", "Máximo", "Fallos", ...(calls ? ["Tokens entrada / salida", "Costo"] : []), ...colCreditos],
    perf.steps.map(s => [s.title, [s.plantilla, s.ruta].filter(Boolean).join(" · "), String(s.count), fmtMs(s.avgMs), fmtMs(s.maxMs), String(s.failures),
      ...(calls ? [s.tokensIn === undefined && s.tokensOut === undefined ? "—" : fmtTokens(s.tokensIn) + " / " + fmtTokens(s.tokensOut),
        costCell(s.costUsd, s.callsNoCost, s.costUsd !== undefined || s.callsNoCost > 0, s.estimadoUsd)] : []), ...creditos(s.creditosHiggs)]), "Tarjetas ordenadas por tiempo medio"));
  const corridas = [...perf.perRun].sort((a,b) => b.ms - a.ms);
  sec("Corridas ordenadas por duración", perfTable(["Corrida", "Origen", "Plantilla", "Duración", "Estado", "Costo", ...colCreditos],
    corridas.map(r => [fmtDate(r.at), r.objetivoDesde ? (metas.find(g => g.startedAt === r.objetivoDesde)?.text ?? r.origen) : r.origen, r.plantilla, fmtMs(r.ms), r.ok ? "Correcta" : "Con observaciones",
      costCell(r.costUsd, r.callsNoCost, r.costUsd !== undefined || r.callsNoCost > 0, r.estimadoUsd), ...creditos(r.creditosHiggs)]), "Corridas y costo", 0));
  if (perf.models.length) {
    const rows = perf.models.map(m => {
      const pct = node("span", undefined, "rv-pct");
      if (m.costPct !== undefined) { const bar = node("span", undefined, "insp-bar"), fill = node("i"); fill.style.width = Math.max(2, m.costPct) + "%"; bar.append(fill); pct.append(bar, node("span", `${String(m.costPct).replace(".", ",")}%`)); }
      else pct.append(node("span", NI, "ni"));
      const name = node("span"); name.append(node("span", `${m.connection} · ${m.model ?? "modelo de la conexión"}`));
      if (m.top) name.append(node("span", "Gasta más", "rv-badge rv-badge-top"));
      return [name, String(m.calls), fmtTokens(m.input), fmtTokens(m.output), costCell(m.costUsd, m.callsNoCost, true, m.estimadoUsd), pct];
    });
    sec("Por modelo", perfTable(["Conexión · modelo", "Llamadas", "Tokens de entrada", "Tokens de salida", "Costo", "% del gasto"], rows, "Gasto por modelo", perf.models.findIndex(m => m.top)));
    if (!perf.topModel) root.append(node("p", "Ningún modelo informó costo: no se puede decir cuál gasta más.", "help"));
  }
  root.append(node("p", `Basado en las últimas ${perf.runs} ejecuciones guardadas (Pradera conserva hasta 30 por bot). Un costo que el proveedor no informa se muestra como «${NI}»: no se cuenta como gratis.`, "help"));
  return root;
}

// ---------------------------------------------------------------- diálogo
interface Opts {
  runs: (botId: string) => RunRecord[];
  post: (m: FromWebview) => void;
}
type Tab = "perf" | "result";

export function mountResultViews(
  dialog: HTMLDialogElement,
  fetch: (id: string) => void,
  refresh: (bot: string, tpl: FlowTemplate, view: string, button: HTMLButtonElement, action?: number) => void,
  opts: Opts,
) {
  const botName = node("p", undefined, "rv-eyebrow");
  const title = node("h2", "Dashboard"); title.id = "rvTitle";
  const chatToggle = node("button", "Bot visual", "btn rv-chatbtn"); chatToggle.type = "button"; chatToggle.setAttribute("aria-expanded", "false"); chatToggle.setAttribute("aria-controls", "rvChat");
  chatToggle.title = "Pídele cambios a la vista por chat, sin salir de aquí";
  const close = node("button", "Cerrar", "btn");
  const header = node("header"); const headBtns = node("div", undefined, "rv-headbtns"); headBtns.append(chatToggle, close); header.append(botName, title, headBtns);

  const tabs = node("div", undefined, "rv-tabs"); tabs.setAttribute("role", "tablist"); tabs.setAttribute("aria-label", "Secciones del dashboard");
  const tabBtn = (id: Tab, label: string) => { const b = node("button", label, "rv-tab"); b.type = "button"; b.id = `rvTab-${id}`; b.setAttribute("role", "tab"); b.setAttribute("aria-controls", `rvPanel-${id}`); return b; };
  const tabPerf = tabBtn("perf", "Rendimiento"), tabResult = tabBtn("result", "Resultado");
  tabs.append(tabPerf, tabResult);
  const panelOf = (id: Tab) => { const p = node("section", undefined, "rv-panel"); p.id = `rvPanel-${id}`; p.setAttribute("role", "tabpanel"); p.setAttribute("aria-labelledby", `rvTab-${id}`); return p; };
  const perfPanel = panelOf("perf"), resultPanel = panelOf("result");

  const controls = node("div", undefined, "rv-controls");
  const picker = node("select"); picker.setAttribute("aria-label", "Vista de resultados");
  const refreshButton = node("button", "Actualizar", "btn pri");
  const actions = node("div", undefined, "rv-actions"); actions.hidden = true;
  controls.append(picker, refreshButton, actions);
  const status = node("p", undefined, "rv-status"); status.setAttribute("aria-live", "polite");
  const content = node("div", undefined, "rv-grid");
  resultPanel.append(controls, status, content);

  // ---- chat visual
  const chat = node("aside", undefined, "rv-chat"); chat.id = "rvChat"; chat.hidden = true; chat.setAttribute("aria-label", "Bot visual");
  const chatTitle = node("h3", "Bot visual");
  const chatHelp = node("p", "Cuéntame cómo quieres ver el resultado y lo cambio aquí mismo. Ej.: «muéstrame los tickets por estado en barras» o «pon primero los vencidos».", "help");
  const log = node("div", undefined, "rv-log"); log.setAttribute("role", "log"); log.setAttribute("aria-live", "polite"); log.setAttribute("aria-label", "Conversación con el bot visual");
  const chatState = node("p", undefined, "rv-chatstate"); chatState.setAttribute("role", "status");
  const form = node("form", undefined, "rv-chatform");
  const input = node("textarea"); input.rows = 3; input.maxLength = 1000; input.id = "rvChatInput"; input.setAttribute("aria-label", "Qué quieres cambiar de la vista"); input.placeholder = "Escribe tu pedido…";
  const send = node("button", "Enviar", "btn pri"); send.type = "submit";
  const undo = node("button", "Deshacer", "btn"); undo.type = "button"; undo.disabled = true; undo.title = "Vuelve a la vista anterior";
  const chatBtns = node("div", undefined, "rv-chatbtns"); chatBtns.append(send, undo);
  form.append(input, chatBtns);
  // la vista que arma el chat es PROPIA de este bot; estas dos acciones la suben a la plantilla (todos los bots) o la descartan
  const scope = node("p", undefined, "help rv-scope");
  const promote = node("button", "Usar esta vista en la plantilla (todos los bots que la usan)", "btn"); promote.type = "button"; promote.title = "Cambia el dashboard de todos los bots de esta plantilla; el host te pide confirmar y dice cuántos son";
  const reset = node("button", "Volver a la vista de la plantilla", "btn"); reset.type = "button"; reset.title = "Descarta la vista propia de este bot";
  const scopeBtns = node("div", undefined, "rv-chatbtns"); scopeBtns.append(promote, reset);
  const paintScope = () => {
    const own = !!bot?.views?.length;
    scope.textContent = own ? "Este bot tiene una vista propia: lo que pidas aquí solo cambia a este bot." : "Este bot usa la vista de su plantilla. Lo que pidas aquí crea una vista propia de este bot; los demás bots no cambian.";
    scopeBtns.hidden = !own; promote.hidden = !template; reset.hidden = !own;
  };
  chat.append(chatTitle, chatHelp, scope, scopeBtns, log, chatState, form);

  const layout = node("div", undefined, "rv-layout");
  const main = node("div", undefined, "rv-main"); main.append(tabs, perfPanel, resultPanel);
  layout.append(main, chat);
  dialog.append(header, layout);

  let botId = "", bot: Bot | undefined, template: FlowTemplate | undefined, states: ViewStates | undefined, busy = false, tab: Tab = "result", chatSpend: LlmTotal | undefined;
  let displayed = "", displayedActions: string | undefined, currentId = "", thinking = false, canUndo = false;
  const more = new Set<string>();
  const ctx: Ctx = { more, repaint: () => { displayed = ""; paint(); }, openFile: path => opts.post({ type: "views:openFile", id: botId, path }) };
  const declared = (): TemplateView[] => vistasEfectivas(bot, template);      // la vista propia del bot manda sobre la de la plantilla
  const viewOf = () => declared().find(v => v.id === currentId);
  const setTab = (next: Tab, focus = false) => {
    tab = next;
    for (const [id, b, p] of [["perf", tabPerf, perfPanel], ["result", tabResult, resultPanel]] as const) {
      const on = id === tab; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; p.hidden = !on;
    }
    if (focus) (tab === "perf" ? tabPerf : tabResult).focus();
    displayed = ""; paint();
  };
  tabPerf.onclick = () => setTab("perf"); tabResult.onclick = () => setTab("result");
  tabs.onkeydown = e => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft" || e.key === "Home" || e.key === "End") { e.preventDefault(); setTab(e.key === "Home" || (e.key === "ArrowLeft" && tab === "result") ? "perf" : e.key === "End" || tab === "perf" ? "result" : "perf", true); }
  };

  const paintResult = () => {
    const views = declared(), runs = opts.runs(botId), view = viewOf();
    const key = JSON.stringify([tab, views, view && states?.[view.id], busy, [...more], runs[0]?.id, runs.length]);
    if (view) {
      title.textContent = "Dashboard · " + view.title;
      const stored = states?.[view.id], data = stored?.source === sourceOf(view) ? stored : undefined;
      refreshButton.hidden = !view.refresh; refreshButton.disabled = busy;
      const actionKey = JSON.stringify(view.actions);
      if (displayedActions !== actionKey) {
        displayedActions = actionKey;
        actions.replaceChildren(...(view.actions ?? []).map((a, i) => {
          const button = node("button", a.title, "btn");
          button.onclick = () => { if (template) refresh(botId, template, currentId, button, i); };
          return button;
        }));
        actions.hidden = !actions.childElementCount;
      }
      actions.querySelectorAll("button").forEach(button => { button.disabled = busy; });
      const messages = [data?.latest ? "Última lectura " + stamp(data.latest.at) : states ? "Aún no hay una lectura." : "Cargando lecturas…"];
      if (data?.attempt.status === "error") messages.push("La última actualización falló.");
      if (data?.attempt.status === "missing") messages.push("La última ejecución no entregó valores para esta vista.");
      if (busy) messages.push("Actualizando…");
      const line = messages.join(" · ");
      if (status.textContent !== line) status.textContent = line;
      if (displayed === key) return;
      displayed = key;
      const expanded = Array.from(content.children, item => !!item.querySelector("details[open]"));
      content.replaceChildren(...view.widgets.map((_, i) => {
        const card = widget(view, i, data, ctx), history = card.querySelector("details");
        if (history && expanded[i]) history.open = true;
        return card;
      }));
      return;
    }
    // sin vista declarada: automática, desde la salida de la última tarjeta con datos de la última corrida buena
    title.textContent = "Dashboard";
    refreshButton.hidden = true; actions.hidden = true; displayedActions = undefined;
    const auto = autoResultView(runs);
    const line = auto ? `Vista automática: salida de «${auto.stepTitle}» (corrida del ${stamp(auto.at)}) · usa «Bot visual» para mejorarla.` : runs.length ? "Ninguna corrida exitosa dejó datos que mostrar." : "Aún no hay ejecuciones: ejecuta el bot una vez para ver su resultado.";
    if (status.textContent !== line) status.textContent = line;
    if (displayed === key) return;
    displayed = key;
    content.replaceChildren(...(auto?.widgets ?? []).map((w, i) => widgetEl(w.kind, w.title, w.value, w.series ?? [], undefined, `auto:${i}`, ctx, w.file)));
  };
  const paint = () => {
    if (!botId) return;
    const views = declared();
    if (views.length && !views.some(v => v.id === currentId)) currentId = views[0].id;
    if (!views.length) currentId = "";
    const ids = views.map(v => v.id + "\u0000" + v.title).join("\u0001");
    if (picker.dataset.ids !== ids) { picker.dataset.ids = ids; picker.replaceChildren(...views.map(v => { const o = node("option", v.title); o.value = v.id; return o; })); }
    picker.value = currentId; picker.hidden = views.length < 2;
    if (tab === "result") paintResult();
    else {
      title.textContent = "Dashboard";
      const runs = opts.runs(botId), key = JSON.stringify(["perf", runs.length, runs[0]?.id, runs[0]?.at, chatSpend, bot?.goal?.estado, bot?.goal?.llamadas, bot?.goal?.gastoPlantillas, bot?.goalHistory?.length]);
      if (displayed !== key) { displayed = key; perfPanel.replaceChildren(renderPerf(perfDashboard(runs, chatSpend), bot)); }
    }
  };

  // ---- chat
  const addMsg = (who: "me" | "bot" | "err", text: string) => {
    const m = node("p", text, `rv-msg rv-msg-${who}`);
    m.prepend(node("span", who === "me" ? "Tú: " : who === "err" ? "No se aplicó: " : "Bot visual: ", "rv-who"));
    log.append(m); log.scrollTop = log.scrollHeight;
  };
  const chatBusy = () => { paintScope(); promote.disabled = reset.disabled = thinking; send.disabled = thinking; input.readOnly = thinking; undo.disabled = thinking || !canUndo; chatState.textContent = thinking ? "Pensando…" : ""; chatState.classList.toggle("on", thinking); };
  chatToggle.onclick = () => {
    const open = chat.hidden; chat.hidden = !open; chatToggle.setAttribute("aria-expanded", String(open)); dialog.classList.toggle("rv-withchat", open);
    if (open) input.focus(); else chatToggle.focus();
  };
  form.onsubmit = e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || thinking || !botId) return;
    addMsg("me", text); input.value = ""; thinking = true; chatBusy();
    opts.post({ type: "viewchat:send", id: botId, text });
  };
  input.onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } };
  promote.onclick = () => { if (!thinking && botId) { thinking = true; chatBusy(); opts.post({ type: "viewchat:promote", id: botId }); } };
  reset.onclick = () => { if (!thinking && botId) { thinking = true; chatBusy(); opts.post({ type: "viewchat:reset", id: botId }); } };
  undo.onclick = () => { if (!thinking && botId) { thinking = true; chatBusy(); opts.post({ type: "viewchat:undo", id: botId }); } };

  picker.onchange = () => { currentId = picker.value; displayed = ""; paint(); };
  refreshButton.onclick = () => { if (template && currentId) refresh(botId, template, currentId, refreshButton); };
  close.onclick = () => dialog.close();
  dialog.addEventListener("close", () => {
    botId = ""; bot = undefined; template = undefined; states = undefined; chatSpend = undefined; displayed = ""; currentId = ""; thinking = false; canUndo = false; more.clear();
    log.replaceChildren(); chat.hidden = true; chatToggle.setAttribute("aria-expanded", "false"); dialog.classList.remove("rv-withchat"); chatBusy();
  });
  return {
    open(b: Bot, t: FlowTemplate | undefined, running: boolean) {
      botId = b.id; bot = b; template = t; busy = running; states = undefined; chatSpend = undefined; currentId = ""; displayed = "";
      botName.textContent = b.name; setTab("result");
      dialog.showModal(); close.focus(); fetch(b.id); chatBusy();
    },
    sync(b: Bot | undefined, tpl: FlowTemplate | undefined, running: boolean) {
      if (!dialog.open) return;
      if (!b || b.id !== botId) { dialog.close(); return; }
      const before = JSON.stringify(declared());
      bot = b; template = tpl; botName.textContent = b.name; busy = running;
      if (JSON.stringify(declared()) !== before) { states = undefined; displayed = ""; fetch(botId); }
      paintScope(); paint();
    },
    event(id: string, active: boolean) {
      if (!dialog.open || id !== botId) return;
      busy = active; paint();
      if (!active) fetch(id);
    },
    receive(id: string, tpl: string, data: ViewStates, chat?: LlmTotal) {
      if (!dialog.open || id !== botId || tpl !== (template?.id ?? "")) return;
      states = data; chatSpend = chat; displayed = ""; paint();
    },
    /** Respuesta del host al chat: pensando → aplicado o error. */
    chat(id: string, state: "thinking" | "applied" | "error", text: string | undefined, undoable: boolean) {
      if (!dialog.open || id !== botId) return;
      canUndo = undoable;
      if (state === "thinking") thinking = true;
      else { thinking = false; addMsg(state === "error" ? "err" : "bot", text ?? (state === "applied" ? "Listo." : "No pude aplicar el cambio.")); if (state === "applied" && tab !== "result") setTab("result"); }
      chatBusy();
    },
  };
}
