import test from "node:test";
import assert from "node:assert/strict";
import { copiaPropiaDeBot, idCopiaPropia, pedidoCambioPlantilla, SUGERENCIAS_CAMBIO } from "../src/plantillaBot";
import { explicaTarjeta, plantillaLecturaHtml } from "../webview/verPlantilla";
import type { FlowTemplate } from "../src/types";

const tpl = (): FlowTemplate => ({
  id: "bruno-taller", name: "Taller de Bruno", version: 6, description: "Video corto con voz.",
  steps: [
    { id: "t", kind: "trigger", trigger: "manual", title: "A mano" },
    { id: "pr", kind: "notify", channel: "linkedin", title: "Publicar en LinkedIn", message: "x" },
    { id: "raro", kind: "code", lang: "js", title: "Paso propio", code: "1" },
  ],
} as unknown as FlowTemplate);

test("ver plantilla: una línea por tarjeta, sin el disparador, con el tipo si el catálogo no la describe", () => {
  const html = plantillaLecturaHtml(tpl(), { deFabrica: true, bot: "Bruno", trigText: () => "A mano", kindTxt: { notify: "Aviso", code: "Código" } });
  assert.match(html, /Taller de Bruno/); assert.match(html, /De fábrica/); assert.match(html, /solo lectura/);
  assert.match(html, /Publicar en LinkedIn/); assert.match(html, /Paso propio/);
  assert.equal((html.match(/<li>/g) ?? []).length, 2);                       // el disparador no es una tarjeta explicada
  assert.match(html, /data-ver-editar/); assert.match(html, /data-ver-pedir/);
  assert.match(html, /copia propia de Bruno; la de fábrica no se toca/);
  const propia = plantillaLecturaHtml(tpl(), { deFabrica: false, bot: "Bruno", trigText: () => "A mano" });
  assert.match(propia, /Propia de Bruno/); assert.doesNotMatch(propia, /la de fábrica no se toca/);
  assert.ok(explicaTarjeta({ id: "x", kind: "code", lang: "js", code: "1" } as never, { code: "Código" }).length > 3);
});
test("ver plantilla: lo que escribe la plantilla se escapa y un flujo sin tarjetas lo dice", () => {
  const t = tpl(); t.name = '<img src=x onerror=alert(1)>'; (t as unknown as { steps: unknown[] }).steps = [{ id: "t", kind: "trigger", trigger: "manual", title: "A mano" }];
  const html = plantillaLecturaHtml(t, { deFabrica: false, trigText: () => "A mano" });
  assert.doesNotMatch(html, /<img/); assert.match(html, /no tiene tarjetas todavía/);
});
test("pedir un cambio: el chat recibe la plantilla y el bot exactos, avisa si es de fábrica y trae sugerencias de ejemplo", () => {
  const p = pedidoCambioPlantilla({ bot: { id: "bruno", name: "Bruno" }, plantilla: { id: "bruno-taller", name: "Taller de Bruno" }, deFabrica: true });
  assert.match(p.prompt, /«Taller de Bruno» \(id bruno-taller\)/); assert.match(p.prompt, /«Bruno» \(id bruno\)/); assert.match(p.prompt, /copia propia/);
  assert.deepEqual(p.foco.sugerencias, [...SUGERENCIAS_CAMBIO]);
  for (const ej of ["Cambia la voz", "Publica también en TikTok", "Usa material generado"]) assert.ok(p.foco.sugerencias.includes(ej), ej);
  assert.doesNotMatch(pedidoCambioPlantilla({ bot: { id: "b", name: "B" }, plantilla: { id: "p", name: "P" }, deFabrica: false }).prompt, /fábrica/);
});
test("editar una de fábrica: la copia es del bot, estable y la original no se toca", () => {
  const original = tpl(), antes = JSON.stringify(original);
  const copia = copiaPropiaDeBot(original, { id: "bruno", name: "Bruno" });
  assert.equal(copia.id, idCopiaPropia("bruno-taller", "bruno")); assert.equal(copia.id, "bruno-taller-de-bruno");
  assert.equal(copia.name, "Taller de Bruno · Bruno"); assert.equal(copia.version, 1);
  copia.steps[1].title = "Cambiado"; assert.equal(JSON.stringify(original), antes);   // copia profunda
  assert.equal(copiaPropiaDeBot(original, { id: "bruno", name: "Bruno" }).id, copia.id);
});
