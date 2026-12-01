import { validateViews, type TemplateView, type ViewWidget, type WidgetKind } from "../src/resultViews";
import type { Flow } from "../src/types";

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const option = (id: string, title: string, value: string) => `<option value="${esc(id)}"${value === id ? " selected" : ""}>${esc(title)}</option>`;
const kinds: Array<[WidgetKind, string]> = [["metric", "Métrica"], ["trend", "Tendencia"], ["alerts", "Alertas"], ["table", "Tabla"], ["kv", "Ficha de datos"], ["text", "Texto"]];
const starter = (): ViewWidget => ({ kind: "metric", title: "Valor" });

export function configureViews(dialog: HTMLDialogElement, current: TemplateView[], flows: Flow[], apply: (views: TemplateView[]) => void) {
  const views = structuredClone(current);
  const sources = flows.filter(f => f.steps.some(s => s.kind !== "trigger"));
  let showing = Math.max(0, views.length - 1);
  const render = () => {
    const view = views[showing];
    const steps = sources.find(f => f.id === view?.flow)?.steps.filter(s => s.kind !== "trigger") ?? [];
    dialog.innerHTML = `
      <header><h2 id="viewEditorTitle">Vistas de resultados</h2><button type="button" data-view-action="cancel" class="btn">Cerrar</button></header>
      <div class="rv-controls">
        ${views.length ? `<select data-view-field="picker" aria-label="Vista a editar">${views.map((v, i) => option(String(i), v.title || "Sin título", String(showing))).join("")}</select>` : ""}
        <button type="button" data-view-action="add-view" class="btn" ${!sources.length || views.length >= 8 ? "disabled" : ""}>Nueva vista</button>
      </div>
      ${view ? `<div class="rv-definition">
        <label>Título<input maxlength="80" data-view-field="title" value="${esc(view.title)}"></label>
        <label>Flujo<select data-view-field="flow">${!sources.some(f => f.id === view.flow) ? option("", "Elige un flujo", "") : ""}${sources.map(f => option(f.id, f.name, view.flow)).join("")}</select></label>
        <label>Tarjeta con los datos<select data-view-field="step">${!steps.some(s => s.id === view.step) ? option("", "Elige una tarjeta", "") : ""}${steps.map(s => option(s.id, s.title, view.step)).join("")}</select></label>
        <label class="rv-checkbox"><input type="checkbox" data-view-field="refresh" ${view.refresh ? "checked" : ""}>Permitir ejecutar este flujo desde Actualizar</label>
      </div>
      <p class="help">La ruta señala un campo de la salida de la tarjeta, por ejemplo <code>servicio.latencia</code>. Déjala vacía para usar la salida completa.</p>
      ${view.widgets.map((w, i) => `<fieldset data-widget="${i}">
        <legend>Indicador ${i + 1}</legend>
        <label>Tipo<select data-view-field="kind">${kinds.map(([id, t]) => option(id, t, w.kind)).join("")}</select></label>
        <label>Título<input maxlength="80" data-view-field="label" value="${esc(w.title)}"></label>
        <label>Ruta del dato<input maxlength="160" data-view-field="path" value="${esc(w.path ?? "")}" placeholder="ej. latencia"></label>
        <label>Unidad<input maxlength="20" data-view-field="unit" value="${esc(w.unit ?? "")}" placeholder="ej. ms"></label>
        <button type="button" data-view-action="remove-widget" class="btn sm" ${view.widgets.length < 2 ? "disabled" : ""}>Quitar indicador</button>
      </fieldset>`).join("")}
      ${(view.actions ?? []).map((a, i) => `<fieldset data-action-row="${i}">
        <legend>Acción ${i + 1}</legend>
        <label>Nombre del botón<input maxlength="48" data-view-field="action-title" value="${esc(a.title)}"></label>
        <label>Flujo al pulsar<select data-view-field="action-flow">${!flows.some(f => f.id === a.flow) ? option("", "Elige un flujo", "") : ""}${flows.map(f => option(f.id, f.name, a.flow)).join("")}</select></label>
        <button type="button" data-view-action="remove-action" class="btn sm">Quitar acción</button>
      </fieldset>`).join("")}
      <div class="rv-controls"><button type="button" data-view-action="add-action" class="btn" ${(view.actions?.length ?? 0) >= 4 ? "disabled" : ""}>Agregar acción</button><button type="button" data-view-action="add-widget" class="btn" ${view.widgets.length >= 8 ? "disabled" : ""}>Agregar indicador</button><button type="button" data-view-action="remove-view" class="btn danger">Quitar vista</button></div>`
      : `<p class="help">${sources.length ? "Agrega una vista para mostrar resultados desde el bot." : "Agrega primero una tarjeta que devuelva datos."}</p>`}
      <p class="errbox" role="alert" data-view-error hidden></p>
      <button type="button" data-view-action="apply" class="btn pri">Aplicar a la plantilla</button>`;
  };
  const focus = (name: string) => dialog.querySelector<HTMLElement>(`[data-view-field="${name}"]`)?.focus();
  dialog.oninput = e => {
    const input = e.target as HTMLInputElement;
    const field = input.dataset.viewField, view = views[showing];
    if (!view) return;
    const w = view.widgets[Number(input.closest<HTMLElement>("[data-widget]")?.dataset.widget)];
    const a = view.actions?.[Number(input.closest<HTMLElement>("[data-action-row]")?.dataset.actionRow)];
    if (a && field === "action-title") a.title = input.value;
    if (a && field === "action-flow") a.flow = input.value;
    if (field === "picker") { showing = Number(input.value); render(); focus("picker"); }
    if (field === "title") {
      view.title = input.value;
      const o = dialog.querySelector<HTMLSelectElement>('[data-view-field="picker"]')?.selectedOptions[0];
      if (o) o.textContent = view.title || "Sin título";
    }
    if (field === "flow") {
      view.flow = input.value;
      view.step = sources.find(f => f.id === view.flow)?.steps.find(s => s.kind !== "trigger")?.id ?? "";
      render(); focus("flow");
    }
    if (field === "step") view.step = input.value;
    if (field === "refresh") view.refresh = input.checked;
    if (!w) return;
    if (field === "label") w.title = input.value;
    if (field === "kind") w.kind = input.value as WidgetKind;
    if (field === "path") w.path = input.value || undefined;
    if (field === "unit") w.unit = input.value || undefined;
  };
  dialog.onclick = e => {
    const button = (e.target as HTMLElement).closest<HTMLElement>("[data-view-action]");
    if (!button) return;
    const view = views[showing];
    switch (button.dataset.viewAction) {
      case "cancel": dialog.close(); return;
      case "add-view": {
        const flow = sources[0], step = flow?.steps.find(s => s.kind !== "trigger");
        if (!flow || !step || views.length >= 8) return;
        let n = 1; while (views.some(v => v.id === `vista-${n}`)) n++;
        views.push({ id: `vista-${n}`, title: "Nueva vista", flow: flow.id, step: step.id, widgets: [starter()] });
        showing = views.length - 1; render(); focus("title"); return;
      }
      case "remove-view": views.splice(showing, 1); showing = Math.max(0, showing - 1); render(); return;
      case "add-action":
        (view.actions ??= []).push({ title: "Ejecutar flujo", flow: view.flow });
        render(); dialog.querySelector<HTMLElement>('[data-action-row]:last-of-type input')?.focus(); return;
      case "remove-action":
        view.actions?.splice(Number(button.closest<HTMLElement>("[data-action-row]")?.dataset.actionRow), 1);
        render(); return;
      case "add-widget": view.widgets.push(starter()); render(); dialog.querySelector<HTMLElement>('fieldset:last-of-type input')?.focus(); return;
      case "remove-widget": view.widgets.splice(Number(button.closest<HTMLElement>("[data-widget]")?.dataset.widget), 1); render(); return;
      case "apply": {
        const error = validateViews(views, flows);
        if (error) {
          const p = dialog.querySelector<HTMLElement>("[data-view-error]")!;
          p.hidden = false; p.textContent = error; return;
        }
        dialog.close(); apply(views); return;
      }
    }
  };
  render();
  dialog.showModal();
}
