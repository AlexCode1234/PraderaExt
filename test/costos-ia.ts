import assert from "node:assert/strict";
import { costoImagenOpenAI, costoMedio, costoTarifado } from "../src/tarifasIA";
import { fmtGastoIA, perfDashboard, runTotals } from "../webview/inspector";
import type { RunRecord } from "../src/types";

const base: RunRecord = {
  id: "corrida", botId: "lunita", template: "lunita-ia-explicada", templateName: "Lunita",
  version: 20, trigger: "manual", at: "2026-12-03T15:50:40.172Z", ms: 31_187, ok: true, steps: [],
};
const corrida = {
  ...base,
  metricasTarjetas: [37_677, 25_626, 27_738].map((tokensIn, i) => ({
    ruta: i ? "lección" : "noticias", id: i < 2 ? "elegir" : "redactar", title: "IA",
    kind: "llm" as const, veces: 1, ms: 100, maxMs: 100, errores: 0, herramientas: 0,
    llmTotal: { llamadas: 1, sinCosto: 1, tokensIn, tokensOut: [5, 26, 9][i], cacheRead: 0, ms: 100 },
    llmPorModelo: [{ connection: "codex", model: "gpt-6-luna", llamadas: 1, sinCosto: 1 }],
  })),
};

const total = runTotals(corrida);
assert.equal(total.tokens.input, 91_041);
assert.equal(total.tokens.output, 40);
assert.equal(total.costCalls.notInformed, 0);
assert.ok(Math.abs(total.costUsd! - 0.0091241) < 1e-12);
assert.equal(perfDashboard([corrida]).perRun[0].estimadoUsd, total.costUsd);
assert.equal(fmtGastoIA(undefined, 0), "N/A");
assert.equal(fmtGastoIA(undefined, 1, 1), "Pendiente de cobro o tarifa");
assert.match(fmtGastoIA(total.costUsd, 3, 0, total.estimadoUsd), /estimado/);
assert.equal(runTotals({ ...base, steps: [{ id: "foto", title: "Imagen sin importe histórico", kind: "image", status: "ok", ms: 120 }] }).costCalls.notInformed, 1);
assert.equal(costoTarifado([], "codex", "gpt-6-luna", { input: 1000, output: 1000, cacheRead: 1000 }, "2026-12-03"), 0.00061);
assert.equal(costoMedio([{ conexion: "img", modelo: "m", unidad: "imagen", usdPorUnidad: 0.02 }], "img", "m", "imagen", 3), 0.06);
assert.equal(costoImagenOpenAI("gpt-image-2.5-sunburst", { input_tokens: 120, input_tokens_details: { text_tokens: 100, image_tokens: 20 }, output_tokens: 1000 }), 0.03066);
assert.equal(costoImagenOpenAI("gpt-image-2.5-sunburst", { input_tokens: 100, output_tokens: 1000 }), undefined);
console.log("13 comprobaciones de costos IA correctas");
