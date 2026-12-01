import assert from "node:assert/strict";
import { matchingViews, updateView, validateViews, type TemplateView } from "../src/resultViews";
import type { FlowTemplate } from "../src/types";

const template: FlowTemplate = {
  schema: "pradera.flow/1", id: "monitor", name: "Monitor de servicios", version: 1,
  steps: [{ id: "cron", kind: "trigger", title: "Cada cinco minutos", trigger: "cron", cron: "*/5 * * * *" },
    { id: "resumen", kind: "logic", op: "set", title: "Mediciones", value: {} }],
};
const view: TemplateView = { id: "estado", title: "Monitoreo", flow: "principal", step: "resumen", refresh: true, widgets: [
  { kind: "metric", title: "Servicios", path: "total" },
  { kind: "trend", title: "Latencia p95", path: "servicio.p95", unit: "ms" },
  { kind: "alerts", title: "Alertas", path: "alertas" },
] };
template.views = [view];
assert.deepEqual(matchingViews(template, "principal"), [view]);
assert.deepEqual(matchingViews(template, "otro"), []);
assert.deepEqual(matchingViews({ ...template, views: [{ ...view, actions: [{ title: "Acción", flow: "inexistente" }] }] }, "principal"), []);
assert.deepEqual(matchingViews({ ...template, views: [{ ...view, step: "cron" }] }, "principal"), []);
assert.match(validateViews([{ ...view, widgets: [{ kind: "metric", title: "Dato", path: "headers.Authorization" }] }],
  [{ id: "principal", steps: template.steps }])!, /ruta/);

const at = (n: number) => new Date(Date.UTC(2026, 10, 23, 12, n)).toISOString();
const data = { total: 0, servicio: { p95: 85 }, alertas: [{ title: "Latencia alta matriz-key-A", severity: "critical" }] };
const first = updateView(view, undefined, at(0), true, JSON.stringify(data), ["matriz-key-A"]);
assert.deepEqual(first.latest?.values, [0, 85, [{ title: "Latencia alta ••••", severity: "critical" }]]);
assert.deepEqual(first.series[1], [{ at: at(0), value: 85 }]);
const next = updateView(view, first, at(5), true, { ...data, servicio: { p95: 92 }, alertas: [] }, []);
assert.deepEqual(next.latest?.values, [0, 92, []]);
assert.deepEqual(next.series[1].map(p => p.value), [85, 92]);
const fail = updateView(view, next, at(10), false, {}, []);
assert.equal(fail.attempt.status, "error");
assert.deepEqual(fail.latest, next.latest);
const skipped = updateView(view, fail, at(15), true, Object.create(data), []);
assert.equal(skipped.attempt.status, "missing");
assert.deepEqual(skipped.latest, next.latest);
assert.equal(updateView(view, skipped, at(0), true, data, []), skipped);

const changed = updateView({ ...view, step: "otro" }, next, at(15), false, data, []);
assert.equal(changed.latest, undefined);
const latest = Array.from({ length: 65 }, (_, i) => i).reduce((prev, i) =>
  updateView(view, prev, at(i), true, { servicio: { p95: i } }, []), first);
assert.equal(latest.series[1].length, 60);
assert.equal(latest.series[1][0].value, 5);
console.log("Vistas: validación, historial acotado, errores, cambios de fuente y ocultamiento de secretos.");
