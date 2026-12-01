/**
 * Aviso al compartir plantillas y bots (src/seguridadCompartir.ts): si el contenido trae algo con forma de llave, se avisa y la persona confirma o cancela.
 * Entrada → salida, sin red ni VS Code. Las «llaves» de prueba se arman con repeat()/concatenación para no dejar nada con forma de llave en el repo.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PATRONES_LLAVE, hallazgosEnJson, tipoDeLlave, textoAviso, confirmarSinLlaves } from "../src/seguridadCompartir";

const A = (n: number, c = "a") => c.repeat(n);
const SK = "sk" + "_" + A(30), GH = "ghp" + "_" + A(36), AWS = "AKIA" + A(16, "A"), AIZA = "AIza" + A(35, "b"), EAA = "EAA" + A(30, "c");
const JWT = ["eyJ" + A(20), "eyJ" + A(20), A(20)].join(".");
const PRIV = "-----BEGIN " + "RSA PRIVATE KEY-----";
const URLC = "https://usuario:" + A(10) + "@servidor.example.com/ruta";

test("detecta cada forma de llave y devuelve el tipo, nunca el valor", () => {
  const casos: Array<[string, string]> = [[SK, "sk_"], [GH, "GitHub"], [AWS, "AWS"], [AIZA, "Google"], [EAA, "Meta"], [JWT, "JWT"], [PRIV, "privada"], [URLC, "URL con usuario"]];
  for (const [valor, fragmento] of casos) {
    const tipo = tipoDeLlave(valor);
    assert.ok(tipo && tipo.includes(fragmento), `${fragmento}: ${tipo}`);
    const h = hallazgosEnJson({ pasos: [{ mensaje: valor }] });
    assert.equal(h.length, 1);
    assert.equal(h[0].ruta, "pasos[0].mensaje");
    assert.ok(!JSON.stringify(h).includes(valor), "el valor no sale en el hallazgo");
  }
});

test("par clave/valor con forma de contraseña o token", () => {
  const h = hallazgosEnJson({ vars: { token: A(24, "z"), password: "corta" }, otro: { api_key: A(20, "q") } });
  assert.deepEqual(h.map(x => x.ruta).sort(), ["otro.api_key", "vars.token"]);
});

test("una plantilla normal no avisa: variables {{vars.X}}, textos y números", () => {
  const plantilla = { schema: "pradera.flow/1", id: "x", name: "Video diario", vars: { CLAVE: { secreto: true, default: "" } },
    steps: [{ kind: "eleven", key: "{{vars.CLAVE}}", prompt: "Habla de tokens y de contraseñas sin dar ninguna", n: 3 }, { kind: "http", url: "https://example.com/api", headers: { Authorization: "Bearer {{vars.TOKEN}}" } }] };
  assert.deepEqual(hallazgosEnJson(plantilla), []);
});

test("textoAviso: lista ruta y tipo, no el valor; cambia según exportar o importar", () => {
  const h = hallazgosEnJson({ a: { b: SK } });
  const x = textoAviso(h, "exportar"), i = textoAviso(h, "importar");
  assert.match(x.mensaje, /una llave/); assert.match(x.detalle, /a\.b/); assert.ok(!x.detalle.includes(SK));
  assert.match(i.mensaje, /importar/); assert.notEqual(x.mensaje, i.mensaje);
});

test("confirmarSinLlaves: sin hallazgos no pregunta; con hallazgos pregunta y respeta el sí y el no", async () => {
  let preguntas = 0;
  const si = async () => { preguntas++; return true; }, no = async () => { preguntas++; return false; };
  assert.equal(await confirmarSinLlaves({ ok: "nada raro" }, "exportar", no), true); assert.equal(preguntas, 0);
  assert.equal(await confirmarSinLlaves({ k: SK }, "exportar", no), false); assert.equal(preguntas, 1);
  assert.equal(await confirmarSinLlaves({ k: SK }, "importar", si), true); assert.equal(preguntas, 2);
});

test("los patrones del aviso incluyen todos los del barrido de archivos (no se desalinean)", async () => {
  // @ts-ignore el barrido es un módulo .mjs sin tipos
  const { PATTERNS } = await import("../scripts/barrido-secretos.mjs") as { PATTERNS: Array<[string, RegExp]> };
  const mios = new Map(PATRONES_LLAVE.map(([t, r]) => [t, r.source]));
  for (const [tipo, re] of PATTERNS) assert.equal(mios.get(tipo), re.source, `patrón desalineado: ${tipo}`);
});

test("estructuras raras no revientan: ciclos, null, números", () => {
  const c: Record<string, unknown> = { n: 1, z: null }; c.yo = c;
  assert.deepEqual(hallazgosEnJson(c), []);
  assert.deepEqual(hallazgosEnJson(null), []); assert.deepEqual(hallazgosEnJson(42), []);
});
