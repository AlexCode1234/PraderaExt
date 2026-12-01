/**
 * Aviso de ayuda del Modo Objetivo (2026-11-21): al quedar «esperando» a la persona, el objetivo avisa por WhatsApp o correo (`politicas.avisarA`).
 * Notifier FALSO (nada sale a internet) + el bucle real de cumplirObjetivo con una IA guionada.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { cumplirObjetivo, metaNueva, type ObjetivoDeps } from "../src/agent/objetivo";
import { avisadorDeEspera, enviarAviso, destinoValido, mensajeAviso, msHastaRecordatorio, pendienteDeAviso, anotarAviso } from "../src/agent/avisoAyuda";
import { normPoliticas } from "../src/agent/objetivoRutas";
import { enviarPorCanal } from "../src/runner/avisoCanal";
import type { Goal } from "../src/types";

const SECRETO = ["tok", "AVISO", "13579"].join("-");
const H = 3_600_000, T0 = Date.parse("2026-11-21T10:00:00Z");
interface Llamada { via: "email" | "whatsapp"; to: string; subject?: string; msg: string }
const falso = (falla?: string) => {
  const calls: Llamada[] = [];
  return {
    calls,
    email: async (to: string, subject: string, msg: string) => { calls.push({ via: "email", to, subject, msg }); if (falla) throw new Error(falla); return "ok"; },
    whatsapp: async (to: string, msg: string) => { calls.push({ via: "whatsapp", to, msg }); if (falla) throw new Error(falla); return "ok"; },
  };
};
const pregunta = (q: string) => "```objetivo\n" + JSON.stringify({ estado: "pregunta", pregunta: q }) + "\n```";
/** Corre el bucle real hasta que quede esperando. `extra` permite sobreescribir deps (p. ej. un avisarEspera que lanza). */
async function correr(politicas: Record<string, unknown> | undefined, q: string, canal: ReturnType<typeof falso> | undefined, extra: Partial<ObjetivoDeps> = {}) {
  const saved: Goal[] = [];
  const goal = metaNueva({ text: "Subir las fotos del evento a la nube", modo: "autonomo", politicas: politicas as never });
  const deps = {
    contrato: async () => "CONTRATO", preguntar: async () => pregunta(q), guardarPlantilla: async () => {}, codigoSinAprobar: () => [], pedirAprobacion: async () => true,
    ejecutar: async () => undefined, cancelarEjecucion: () => {}, guardar: (g: Goal) => { saved.push(JSON.parse(JSON.stringify(g))); }, secretos: () => [SECRETO],
    plantillaActual: () => undefined, siguienteVersion: () => 1, ahora: () => 0, dormir: async () => {},
    avisarEspera: avisadorDeEspera(() => ({ canal, botNombre: "Gol" })), ...extra,
  } as unknown as ObjetivoDeps;
  const fin = await cumplirObjetivo({ botId: "b-aviso", goal }, deps);
  return { fin, saved };
}

test("pregunta con avisarA (WhatsApp): avisa UNA vez, con bot, objetivo, qué pide y cómo responder; el aviso queda en la traza", async () => {
  const n = falso();
  const { fin } = await correr({ avisarA: "+56 9 1234 5678" }, `¿En qué carpeta de la nube las dejo? ${SECRETO}`, n);
  assert.deepEqual([fin.estado, fin.esperaTipo], ["esperando", "pregunta"]);
  assert.equal(n.calls.length, 1);
  const c = n.calls[0];
  assert.deepEqual([c.via, c.to], ["whatsapp", "+56 9 1234 5678"]);
  assert.match(c.msg, /Gol necesita tu ayuda/);
  assert.match(c.msg, /Subir las fotos del evento/);
  assert.match(c.msg, /¿En qué carpeta de la nube las dejo\?/);
  assert.match(c.msg, /abre Pradera/);
  assert.ok(!c.msg.includes(SECRETO), "el aviso no lleva el secreto");
  assert.deepEqual(fin.avisos?.map(a => [a.tipo, a.ok, a.canal, a.espera]), [["aviso", true, "whatsapp", "pregunta"]]);
});

test("un aviso por espera: más ticks de la misma espera no reenvían; otra espera distinta sí avisa", async () => {
  const n = falso();
  const { fin } = await correr({ avisarA: "yo@correo.cl" }, "¿Qué nombre le pongo?", n);
  assert.deepEqual([n.calls.length, n.calls[0].via, n.calls[0].to, n.calls[0].subject], [1, "email", "yo@correo.cl", "Gol necesita tu ayuda"]);
  const hook = avisadorDeEspera(() => ({ canal: n, botNombre: "Gol" }));
  assert.equal(await hook(fin), undefined);
  assert.equal(await hook({ ...fin }), undefined);
  assert.equal(n.calls.length, 1);
  const otra = await hook({ ...fin, esperaDesde: "2026-11-21T11:00:00.000Z" });
  assert.equal(otra?.tipo, "aviso");
  assert.equal(n.calls.length, 2);
});

test("sin avisarA no avisa (solo panel) y no deja rastro", async () => {
  const n = falso();
  const { fin } = await correr(undefined, "¿Qué hago?", n);
  const v = await correr({ avisarA: "   " }, "¿Qué hago?", n);
  assert.deepEqual([fin.estado, fin.avisos, v.fin.estado, v.fin.avisos, n.calls.length], ["esperando", undefined, "esperando", undefined, 0]);
});

test("falla de envío: el objetivo sigue esperando normal y la traza dice que falló y por qué", async () => {
  const n = falso("WhatsApp no está configurado: Tools y MCP → Canales de aviso");
  const { fin, saved } = await correr({ avisarA: "+56912345678" }, "¿Cuál es el usuario?", n);
  assert.deepEqual([fin.estado, fin.esperaTipo, fin.pregunta], ["esperando", "pregunta", "¿Cuál es el usuario?"]);
  assert.deepEqual([fin.avisos?.[0].ok, fin.avisos?.[0].canal], [false, "whatsapp"]);
  assert.match(fin.avisos![0].error!, /no está configurado/);
  assert.equal(saved.at(-1)!.estado, "esperando");
  const sin = await correr({ avisarA: "+56912345678" }, "¿Y ahora?", undefined);
  assert.deepEqual([sin.fin.estado, sin.fin.avisos?.[0].ok, sin.fin.avisos?.[0].error], ["esperando", false, "no hay canal de aviso configurado"]);
});

test("incluso si el gancho entero lanza, el objetivo queda esperando", async () => {
  const { fin } = await correr({ avisarA: "+56912345678" }, "¿Dónde?", falso(), { avisarEspera: async () => { throw new Error("boom"); } });
  assert.deepEqual([fin.estado, fin.esperaTipo], ["esperando", "pregunta"]);
});

test("destino inválido y envío que no responde: registran el motivo sin llamar o sin colgarse", async () => {
  const n = falso();
  const g = { ...metaNueva({ text: "x", politicas: { avisarA: "cualquier cosa" } as never }), estado: "esperando", esperaTipo: "pregunta", esperaDesde: new Date(T0).toISOString(), pregunta: "¿?" } as Goal;
  const a = await enviarAviso(g, "aviso", { canal: n, botNombre: "Gol" });
  assert.deepEqual([a.ok, a.canal, n.calls.length], [false, "whatsapp", 0]);
  assert.match(a.error!, /no parece un número/);
  const colgado = { email: () => new Promise<string>(() => {}), whatsapp: () => new Promise<string>(() => {}) };
  const g2 = { ...g, politicas: { avisarA: "+56912345678" } } as Goal;
  const b = await enviarAviso(g2, "aviso", { canal: colgado, botNombre: "Gol", timeoutMs: 30 });
  assert.deepEqual([b.ok, b.error], [false, "el envío no respondió a tiempo"]);
  assert.deepEqual(["+56 9 1234 5678", "56912345678", "123", "a@b", "yo@correo.cl", "a b@c.cl"].map(destinoValido), [true, true, false, false, true, false]);
});

test("recordatorio opcional: único, solo a las N horas, y solo si sigue esperando; recordarHoras 0 = nunca", async () => {
  const base = { ...metaNueva({ text: "Subir fotos", politicas: { avisarA: "+56912345678", recordarHoras: 2 } as never }), estado: "esperando", esperaTipo: "pregunta", esperaDesde: new Date(T0).toISOString(), pregunta: "¿Carpeta?" } as Goal;
  assert.equal(pendienteDeAviso(base, T0), "aviso");
  const n = falso();
  const av = await enviarAviso(base, "aviso", { canal: n, botNombre: "Gol", ahora: () => T0 });
  const g1 = anotarAviso(base, av);
  assert.deepEqual([pendienteDeAviso(g1, T0 + 2 * H - 1), msHastaRecordatorio(g1, T0 + H)], [undefined, H]);
  assert.equal(pendienteDeAviso(g1, T0 + 2 * H), "recordatorio");
  const rec = await enviarAviso(g1, "recordatorio", { canal: n, botNombre: "Gol", ahora: () => T0 + 2 * H });
  assert.match(n.calls[1].msg, /Gol sigue esperándote/);
  const g2 = anotarAviso(g1, rec);
  assert.deepEqual([pendienteDeAviso(g2, T0 + 99 * H), msHastaRecordatorio(g2, T0 + 99 * H), g2.avisos?.map(a => a.tipo)], [undefined, undefined, ["aviso", "recordatorio"]]);
  assert.equal(pendienteDeAviso({ ...g1, estado: "trabajando" }, T0 + 5 * H), undefined);
  const sin = anotarAviso({ ...base, politicas: { avisarA: "+56912345678" } } as Goal, av);
  assert.deepEqual([pendienteDeAviso(sin, T0 + 999 * H), msHastaRecordatorio(sin, T0)], [undefined, undefined]);
});

test("el mensaje: una línea por dato, sin direcciones con parámetros ni llaves largas", () => {
  const g = { ...metaNueva({ text: "Leer https://api.ejemplo.cl/v1?key=ABC123SECRETA&x=1 y resumir" }), esperaTipo: "pregunta", pregunta: "Pásame la clave sk-abcdefghijklmnopqrstu1234 o Bearer abcdefghijkl123456\nsaltos   raros" } as Goal;
  const m = mensajeAviso("Gol", g, "aviso");
  assert.ok(!/key=|ABC123SECRETA|sk-abcdef|abcdefghijkl123456/.test(m), m);
  assert.equal(m.split("\n").length, 4);
  const cod = mensajeAviso("Gol", { ...g, esperaTipo: "codigo" } as Goal, "aviso");
  assert.match(cod, /aprobar o rechazar código/);
});

test("políticas: avisarA y recordarHoras se sanean; sin configurar quedan ausentes (compatibilidad)", () => {
  assert.deepEqual([normPoliticas(undefined).avisarA, "recordarHoras" in normPoliticas({}), "avisarA" in normPoliticas({ avisarA: "  " })], [undefined, false, false]);
  const p = normPoliticas({ avisarA: "  +56912345678 ", recordarHoras: "3" });
  assert.deepEqual([p.avisarA, p.recordarHoras, normPoliticas({ recordarHoras: -4 }).recordarHoras, normPoliticas({ recordarHoras: 9999 }).recordarHoras, normPoliticas({ recordarHoras: "x" }).recordarHoras], ["+56912345678", 3, undefined, 168, undefined]);
});

test("pieza común: «@» = correo, sin «@» = WhatsApp (misma regla que avisarPersona del engine)", async () => {
  const n = falso();
  assert.deepEqual([await enviarPorCanal(n, "a@b.cl", "asu", "msg"), await enviarPorCanal(n, "+56911112222", "asu", "msg")], ["correo", "whatsapp"]);
  assert.deepEqual(n.calls.map(c => [c.via, c.to]), [["email", "a@b.cl"], ["whatsapp", "+56911112222"]]);
});
