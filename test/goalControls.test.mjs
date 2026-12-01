import { test } from "node:test";
import assert from "node:assert/strict";
import { detenerGoal, goalCanResume, goalDraftSeed, goalHeaderHtml, goalHeaderActions, goalShouldAutoResume, goalTieneCheckpoint, goalTimerCanStart } from "../src/agent/goalControls.ts";

const base = (estado, vuelta) => ({ estado, vueltas: vuelta ? [vuelta] : [], esperaTipo: "codigo", text: "Terminar el informe" });
const pendiente = { n: 3, at: "2026-11-19T10:00:00.000Z", plan: "Guardar el informe", ejecutada: false, veredicto: "pendiente" };

test("DETENER conserva una vuelta pendiente no ejecutada como checkpoint recuperable", () => {
  const stopped = detenerGoal(base("esperando", pendiente), "La persona detuvo el objetivo.", "2026-11-19T10:01:00.000Z");
  assert.equal(stopped.estado, "detenido");
  assert.equal(stopped.vueltas[0].veredicto, "pendiente");
  assert.equal(goalTieneCheckpoint(stopped), true);
  assert.equal(goalCanResume(stopped), true);
  assert.equal(stopped.endedAt, "2026-11-19T10:01:00.000Z");
});

test("DETENER cierra una vuelta con acción en vuelo y no la hace reanudable", () => {
  const inFlight = { ...pendiente, ejecutada: true };
  const stopped = detenerGoal(base("trabajando", inFlight));
  assert.equal(stopped.vueltas[0].veredicto, "detenido");
  assert.equal(goalTieneCheckpoint(stopped), false);
  assert.equal(goalCanResume(stopped), false);
});

test("DETENER conserva la lectura del navegador con punto de lectura y la espera de persona", () => {
  const g = { ...base("esperando", { ...pendiente, ejecutada: true }), puntoLectura: "run-7", persona: { tipo: "pestana", perfil: "edge", host: "ejemplo.cl" } };
  const stopped = detenerGoal(g);
  assert.equal(stopped.vueltas[0].veredicto, "pendiente");
  assert.equal(stopped.puntoLectura, "run-7");
  assert.deepEqual(stopped.persona, g.persona);
  assert.equal(goalCanResume(stopped), true);
});

test("el renderer real de cabecera expone pausa/stop, y Retomar/Empezar al detener", () => {
  const working = goalHeaderHtml(base("trabajando", pendiente));
  assert.match(working, /id="pGoalPause"/);
  assert.match(working, /id="pGoalStop"/);
  assert.doesNotMatch(working, /pGoalResume|pGoalRestart/);
  const paused = goalHeaderHtml(base("pausado", pendiente));
  assert.doesNotMatch(paused, /pGoalPause/);
  assert.match(paused, /id="pGoalStop"/);
  const stopped = detenerGoal(base("esperando", pendiente));
  const html = goalHeaderHtml(stopped);
  assert.match(html, /id="pGoalResume"/);
  assert.match(html, /id="pGoalRestart"/);
  assert.deepEqual(goalHeaderActions(stopped), { pausa: false, detener: false, retomar: true, empezarDeCero: true });
});

test("un objetivo detenido nunca se autoarranca al abrir el IDE", () => {
  assert.equal(goalShouldAutoResume(base("detenido", pendiente)), false);
  assert.equal(goalShouldAutoResume({ ...base("trabajando", pendiente), seguirAlAbrir: true }), true);
});

test("empezar de cero precarga la misma meta y criterio para editar o repetir", () => {
  assert.deepEqual(goalDraftSeed({ text: "Terminar el informe", criterio: "Archivo exportado", estado: "detenido" }), {
    text: "Terminar el informe", crit: "Archivo exportado",
  });
});

test("el timer de arranque respeta Pausar/Detener y no toma otra meta", () => {
  const working = { ...base("trabajando", pendiente), seguirAlAbrir: true };
  const signature = JSON.stringify(working);
  assert.equal(goalTimerCanStart(working, signature, false), true);
  assert.equal(goalTimerCanStart({ ...working, estado: "pausado" }, signature, false), false);
  assert.equal(goalTimerCanStart({ ...working, text: "Otra meta" }, signature, false), false);
  assert.equal(goalTimerCanStart(working, undefined, false), false);
  assert.equal(goalTimerCanStart(working, signature, true), false);
});
