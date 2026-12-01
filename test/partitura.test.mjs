import { test } from "node:test";
import assert from "node:assert/strict";
import { leerPartitura } from "../src/runner/partitura.ts";

const intro = { text: "[Intro]", duration_ms: 4000, positive_styles: ["soft piano"], negative_styles: ["vocals"] };
const coro = { text: "[Chorus]\nAbre el umbral", duration_ms: 8000, positive_styles: ["alto voice"] };
test("conserva el orden, la letra y las duraciones de un plan en JSON", () => {
  const plan = { chunks: [intro, coro] };
  assert.deepEqual(leerPartitura(JSON.stringify(plan)), plan);
});
test("señala la sección inválida antes de enviar el pedido", () => {
  assert.throws(() => leerPartitura({ chunks: [intro, { ...coro, duration_ms: 2500 }] }), /Sección musical 2/);
  assert.throws(() => leerPartitura({ chunks: [{ ...intro, positive_styles: [""] }] }), /estilos/);
});
test("rechaza la duración acumulada excesiva aun con secciones válidas", () => {
  assert.throws(() => leerPartitura({ chunks: Array(6).fill({ ...intro, duration_ms: 120000 }) }), /diez minutos/);
});
