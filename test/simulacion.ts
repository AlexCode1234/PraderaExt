/**
 * Formato «simulacion» (2026-11-21): la recreación por código del mecanismo de la noticia.
 *  1. Sin navegador: pre-chequeo de tokens, PRNG con semilla, «Idea de recreación», registro en catálogo/reglas/huella, Director de arte, paso de código
 *     (reintentos, peldaño fuerte) y respaldo (bloque o imagen).
 *  2. Con el Chrome del motor: la caja (iframe sandbox + Worker) acepta los dos ejemplos del contrato y rechaza el código que lanza, tarda, dibuja vacío
 *     o queda quieto; mismo t + semilla = mismos píxeles; una escena simulacion dentro de un guion se dibuja, se mueve y, si su código falla, cae al respaldo.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as path from "node:path";
import * as SIM from "../media/video/pradera-simulacion.js";
import { EJEMPLO_PONG, EJEMPLO_PARTICULAS, EJEMPLOS_SIMULACION, prechequeoSimulacion, azarSimulacion, ideaDeRecreacion, extraerCodigo, nivelesFuertes, escribirSimulacion, completarSimulaciones, respaldoSimulacion, abrirValidador, promptSistemaSimulacion, type ValidacionSimulacion, type SpecSimulacion } from "../src/runner/simulacion";
import { catalogo, validarGuion, docGuionVideo } from "../src/runner/guion";
import { FORMATOS_VISUALES, FORMATOS_FONDO_PROPIO, FORMATOS_CAMARA_PROPIA, FORMATOS_GANCHO } from "../src/runner/reglas";
import { recursoDeFormato, RECURSOS, huellaDe } from "../src/runner/huellaVisual";
import { validarArte, tablaRecursos, type PlanGuionista } from "../src/runner/directorRoles";
import { VIDEO_LIBS, probeGuiones } from "../src/runner/video";
import { VIDEO_FORMATOS } from "../src/catalog";
import type { PlanDireccion } from "../src/runner/director";

const cat = catalogo();
const vacia = { ms: [], varianza: [], cambio: [], firmas: [], total: 0 };

test("pre-chequeo: rechaza cada token peligroso y deja pasar los ejemplos (y un comentario que los nombra)", () => {
  const malos = ["fetch('x')", "new XMLHttpRequest()", "new WebSocket('ws://a')", "import('x')", "require('fs')", "process.exit()", "eval('1')", "Function('return 1')()", "document.title", "window.parent.x", "top.location", "localStorage.x = 1", "indexedDB.open('a')", "Math.random()", "Date.now()", "self.postMessage(1)", "parent.document", "globalThis.x", "importScripts('a')", "setTimeout(f, 1)", "[].map.constructor('x')"];
  for (const m of malos) assert.ok(prechequeoSimulacion(m).length > 0, `debió rechazar: ${m}`);
  assert.deepEqual(prechequeoSimulacion(EJEMPLO_PONG), []); assert.deepEqual(prechequeoSimulacion(EJEMPLO_PARTICULAS), []);
  assert.deepEqual(prechequeoSimulacion("// sin fetch ni eval\nctx.fillRect(0, 0, t * 10, 10); /* document. */"), []);
  assert.match(prechequeoSimulacion("").join(), /Falta «codigo»/);
  assert.match(prechequeoSimulacion("x".repeat(SIM.LIMITES.maxCaracteres + 1)).join(), /máximo es 8000/);
});

test("azar: misma semilla = misma secuencia (en Node, igual que en la caja); otra semilla = otra", () => {
  const a = azarSimulacion(7), b = azarSimulacion(7), c = azarSimulacion(8);
  const sa = [a(), a(), a()], sb = [b(), b(), b()], sc = [c(), c(), c()];
  assert.deepEqual(sa, sb); assert.notDeepEqual(sa, sc); assert.ok(sa.every(x => x >= 0 && x < 1));
  assert.equal(azarSimulacion("pong")(), azarSimulacion("pong")());
});

test("«Idea de recreación»: se lee del dossier (texto o JSON) y sin la sección no hay idea", () => {
  const dossier = "## Resumen\nNeuronas cultivadas en un chip.\n\n## Idea de recreación\nElementos: paleta, pelota, chip. Momento atrapante: el error viaja al chip y la paleta acierta.\n";
  assert.match(ideaDeRecreacion(dossier), /^Elementos: paleta, pelota, chip\. Momento atrapante/);
  assert.match(ideaDeRecreacion({ dossier }), /Momento atrapante/);
  assert.equal(ideaDeRecreacion("## Resumen\nnada"), "");
  assert.equal(ideaDeRecreacion(undefined), "");
});

test("registro: formatos.json (ejemplo = el pong del contrato), tarjeta, VIDEO_LIBS, reglas, huella y contrato del Director", () => {
  const f = cat.formatos.simulacion; assert.ok(f, "falta el formato");
  assert.equal(f.ejemplo.codigo, EJEMPLO_PONG, "el ejemplo del catálogo es el mismo pong que el contrato del paso de código");
  assert.deepEqual(f.campos.map(c => c.clave), ["idea", "codigo", "rotulo", "estilo", "semilla", "capa", "valor"], "capa/valor: el texto de una escena animada va encima (animador por escena)");
  assert.ok(VIDEO_FORMATOS.some(x => x[0] === "simulacion")); assert.ok((VIDEO_LIBS as readonly string[]).includes("pradera-simulacion.js"));
  for (const l of [FORMATOS_VISUALES, FORMATOS_FONDO_PROPIO, FORMATOS_CAMARA_PROPIA, FORMATOS_GANCHO]) assert.ok(l.includes("simulacion"));
  assert.equal(recursoDeFormato("simulacion"), "simulacion"); assert.ok((RECURSOS as readonly string[]).includes("simulacion"));
  assert.deepEqual(huellaDe({ escenas: [{ formato: "simulacion" }, { formato: "lamina" }, { formato: "cta" }] }, "2026-11-21").recursos, ["simulacion", "pieza", "tipografia"], "la huella anti-repetición la cuenta como su propio tipo");
  assert.match(tablaRecursos(cat), /simulacion: simulacion/);
  assert.match(docGuionVideo(cat), /SIMULACIÓN \(formato "simulacion"/); assert.match(docGuionVideo(cat), /- simulacion \(/);
  const sk = fs.readFileSync(path.join(process.cwd(), "skills", "direccion-de-arte.md"), "utf8"); assert.match(sk, /Idea de recreación/);
});

test("guion: una simulación válida; dos SIN código (las del arte), más de 8, o código con tokens prohibidos, se rechazan; con código van varias (animador); sin código es válida (cae al respaldo)", () => {
  const esc = (datos: Record<string, unknown>) => ({ formato: "simulacion", dur: 5, datos });
  const base = (escenas: unknown[]) => ({ version: 1, aspecto: "9:16", estilo: "neon", escenas: [...escenas, { formato: "cta", dur: 3, datos: { texto: "Mira", accion: "Ir" } }] });
  const ok = validarGuion(base([esc({ idea: "Un pong que aprende de sus errores", codigo: EJEMPLO_PONG, rotulo: "Aprende" })]), cat);
  assert.equal(ok.ok, true, ok.errores.join("|")); assert.equal(ok.guion!.escenas[0].datos.codigo, EJEMPLO_PONG, "el código no se toca (campo crudo)");
  assert.match(validarGuion(base([esc({ idea: "x" }), esc({ idea: "y" })]), cat).errores.join(" "), /a lo más UNA por video/);
  assert.equal(validarGuion(base([esc({ idea: "x", codigo: EJEMPLO_PONG }), esc({ idea: "y" }), esc({ idea: "z", codigo: EJEMPLO_PARTICULAS })]), cat).ok, true, "una sin código + varias con código (animador por escena)");
  assert.match(validarGuion(base(Array.from({ length: 9 }, (_, i) => esc({ idea: `idea ${i}`, codigo: EJEMPLO_PONG }))), cat).errores.join(" "), /máximo es 8/);
  assert.match(validarGuion(base([esc({ idea: "x", codigo: "fetch('https://a.b'); ctx.fillRect(0,0,9,9);" })]), cat).errores.join(" "), /fetch/);
  assert.equal(validarGuion(base([esc({ idea: "Un pong que aprende de sus errores" })]), cat).ok, true);
});

const gSim: PlanGuionista = { titulo: "Chip", musica: { genero: "lofi", energia: "media", descripcion: "" }, datosDuros: [], beats: [
  { n: 1, rol: "gancho", voz: "Un chip con neuronas aprende pong", intencion: "vemos el juego fallar y aprender" },
  { n: 2, rol: "desarrollo", voz: "Cada error es una señal que lo corrige", intencion: "texto claro con la idea central" },
  { n: 3, rol: "cierre", voz: "Sigue la noticia completa en el enlace", intencion: "llamado a la acción grande y claro" }] };
const arteSim = (simDatos: Record<string, unknown>) => JSON.stringify({ estilo: "neon", direccion: { paleta: { fondo: "#120a24", texto: "#fff7e6", acento: "#ffb703" } }, escenas: [
  { beat: 1, recurso: "simulacion", formato: "simulacion", datos: simDatos },
  { beat: 2, recurso: "pieza", formato: "lamina", datos: { zonas: [{ texto: "Error" }, { texto: "Corrige" }] } },
  { beat: 3, recurso: "tipografia", formato: "cta", datos: { texto: "Lee más", accion: "Ver" } }] });

test("Director de arte: pide UNA simulación solo si hay «Idea de recreación»; el código del arte se descarta", () => {
  const datos = { idea: "Neuronas en un chip juegan pong: fallan, llega el error y aciertan", rotulo: "Cada *error* enseña", codigo: "ctx.fillRect(0,0,1,1)" };
  const sin = validarArte(arteSim(datos), { cat, guionista: gSim, imagenesLocales: false });
  assert.equal(sin.ok, false); assert.match(sin.errores.join(" "), /solo va cuando los datos traen una «Idea de recreación»/);
  const con = validarArte(arteSim(datos), { cat, guionista: gSim, imagenesLocales: false, ideaRecreacion: "el error viaja al chip" });
  assert.equal(con.ok, true, con.errores.join("|")); assert.equal(con.valor!.escenas[0].recurso, "simulacion"); assert.equal(con.valor!.escenas[0].datos.codigo, undefined);
  assert.ok(con.avisos.some(a => /lo escribe el paso de simulación/.test(a)));
  assert.match(validarArte(arteSim({ idea: "pong" }), { cat, guionista: gSim, ideaRecreacion: "x", imagenesLocales: false }).errores.join(" "), /necesita «idea»/);
});

test("paso de código: usa los peldaños fuertes (sol/astra), reintenta 2 veces con el motivo y entrega el primer código que valida", async () => {
  const llamados: Array<{ nivel: string; prompt: string }> = [];
  const nivel = (nombre: string, respuestas: string[]) => ({ nombre, ia: async (_s: string, p: string) => { llamados.push({ nivel: nombre, prompt: p }); return respuestas.shift() ?? "{}"; } });
  const niveles = [nivel("gpt-2-luna", []), nivel("gpt-2-sol", [JSON.stringify({ codigo: "fetch('x')" })]), nivel("gpt-2-astra", ["```js\nctx.fillRect(0,0,t,t);\n```", JSON.stringify({ codigo: EJEMPLO_PONG, respaldo: "wide shot" })])];
  assert.deepEqual(nivelesFuertes(niveles).map(n => n.nombre), ["gpt-2-sol", "gpt-2-astra"]);
  assert.deepEqual(nivelesFuertes([nivel("modelo del bot", []), nivel("gpt-2-terra", [])]).map(n => n.nombre), ["gpt-2-terra"], "sin sol/astra, el peldaño más alto");
  const validar = async (s: SpecSimulacion): Promise<ValidacionSimulacion> => s.codigo === EJEMPLO_PONG ? { ok: true, errores: [], medidas: { ...vacia, ms: [3] } } : { ok: false, errores: ["La simulación está quieta"], medidas: vacia };
  const r = await escribirSimulacion({ idea: "pong que aprende", dur: 5 }, niveles, validar);
  assert.equal(r.ok, true); assert.equal(r.codigo, EJEMPLO_PONG); assert.equal(r.llamadas, 3); assert.equal(r.nivel, "gpt-2-astra");
  assert.deepEqual(llamados.map(l => l.nivel), ["gpt-2-sol", "gpt-2-astra", "gpt-2-astra"], "sube al peldaño fuerte siguiente en el reintento");
  assert.match(llamados[1].prompt, /NO pasó la validación[\s\S]*fetch/, "el reintento lleva el motivo del pre-chequeo");
  assert.match(llamados[2].prompt, /quieta/, "y el de la caja");
  assert.equal(extraerCodigo("```javascript\nctx.x=1;\n```").codigo, "ctx.x=1;");
  const nunca = await escribirSimulacion({ idea: "x" }, [nivel("gpt-2-sol", ["{\"codigo\":\"ctx.fillRect(0,0,9,9);\",\"respaldo\":\"wide cinematic shot of a glowing microchip, 35mm lens, soft rim light, blue hour, teal palette, film grain\"}"])], validar);
  assert.equal(nunca.ok, false); assert.equal(nunca.llamadas, 3, "primer intento + 2 reintentos y para"); assert.match(nunca.respaldo ?? "", /microchip/);
  assert.match(promptSistemaSimulacion(), /EJEMPLO 1[\s\S]*EJEMPLO 2/);
});

test("respaldo: sin código válido la escena cae a un bloque con el rótulo, o a una imagen local si hay generador, cupo y prompt en inglés", async () => {
  const plan = (): PlanDireccion => ({ titulo: "x", imagenes: [], musica: { genero: "lofi", energia: "media", descripcion: "" }, guion: validarGuion({ version: 1, aspecto: "9:16", estilo: "neon", escenas: [{ formato: "simulacion", dur: 5, voz: "Un chip aprende pong", camara: "acercar", datos: { idea: "Un pong que aprende", rotulo: "Cada *error* enseña" } }, { formato: "cta", dur: 3, datos: { texto: "Mira", accion: "Ir" } }] }, cat).guion! });
  const falla = async () => ({ ok: false, errores: ["La simulación está quieta"], llamadas: 3, rechazos: [], respaldo: "wide cinematic shot of a glowing microchip, 35mm lens, soft rim light, blue hour, teal palette, film grain" });
  const p1 = plan(), av1 = await completarSimulaciones(p1, falla, { imagenesLocales: false, cat });
  assert.equal(p1.guion.escenas[0].formato, "bloque"); assert.equal(p1.guion.escenas[0].datos.texto, "Cada error enseña"); assert.equal(p1.guion.escenas[0].voz, "Un chip aprende pong");
  assert.match(av1.join(" "), /cayó a un bloque/); assert.equal(validarGuion(p1.guion, cat).ok, true);
  const p2 = plan(); await completarSimulaciones(p2, falla, { imagenesLocales: true, cat });
  assert.equal(p2.guion.escenas[0].formato, "imagen-fondo"); assert.deepEqual(p2.imagenes.map(i => i.escena), [1]);
  const p3 = plan(); await completarSimulaciones(p3, falla, { imagenesLocales: true, maxImagenes: 0, cat }); assert.equal(p3.guion.escenas[0].formato, "bloque", "sin cupo de imágenes, bloque");
  assert.equal(respaldoSimulacion({ formato: "simulacion", datos: { idea: "x" } }, 1, { imagenesLocales: true, respaldo: "una imagen del chip con luz suave y mucho detalle" }).tipo, "bloque", "un prompt en español no va al generador");
  const p4 = plan(); let n = 0; await completarSimulaciones(p4, async () => { n++; return { ok: true, codigo: EJEMPLO_PONG, errores: [], llamadas: 1, rechazos: [], nivel: "gpt-2-sol" }; }, { cat });
  assert.equal(p4.guion.escenas[0].datos.codigo, EJEMPLO_PONG); assert.equal(n, 1);
});

// ---------------------------------------------------------------- con el navegador del motor
test("caja: los dos ejemplos pasan; lanzar, tardar (bucle sin fin), ir lento, dibujar vacío o quedarse quieto fallan; mismo t + semilla = mismos píxeles; 3D también", async () => {
  const v = await abrirValidador();
  try {
    for (const e of EJEMPLOS_SIMULACION) { const r = await v.validar({ codigo: e.codigo, semilla: 7, len: 6 }); assert.equal(r.ok, true, `${e.idea}: ${r.errores.join("|")}`); assert.ok(Math.max(...r.medidas.ms) < SIM.LIMITES.msCuadro); }
    const casos: Array<[string, string, RegExp]> = [
      ["lanza", "throw new Error('se rompió');", /lanzó una excepción: se rompió/],
      ["tarda", "var x = 0; while (true) { x++; }", /no respondió en/],
      ["lento", "var s = 0; for (var i = 0; i < 4e7; i++) { s += Math.sqrt(i + t); } ctx.fillStyle = paleta.acento; ctx.fillRect(t * 100 + (s % 2), 100, 600, 600);", /tardó \d+ ms y el tope es 50 ms/],
      ["vacío", "var nada = t;", /cuadro vacío/],
      ["estático", "ctx.fillStyle = paleta.acento; ctx.fillRect(100, 100, 600, 600);", /está quieta/],
      ["sintaxis", "ctx.fillRect((", /no arranca/],
    ];
    for (const [n, codigo, re] of casos) { const r = await v.validar({ codigo, semilla: 7, len: 5 }); assert.equal(r.ok, false, `${n}: ${JSON.stringify(r.medidas)}`); assert.match(r.errores.join(" "), re, n); }
    const a = await v.cuadros({ codigo: EJEMPLO_PONG, semilla: 7 }, [0.5, 1.7, 1.7]), b = await v.cuadros({ codigo: EJEMPLO_PONG, semilla: 7 }, [0.5, 1.7]), c = await v.cuadros({ codigo: EJEMPLO_PONG, semilla: 99 }, [0.5]);
    assert.equal(a[1], a[2], "mismo t dos veces = mismo cuadro"); assert.deepEqual(a.slice(0, 2), b, "otra caja, mismos cuadros"); assert.notEqual(a[0], a[1]); assert.notEqual(c[0], a[0], "otra semilla, otro cuadro");
    const cubo = "var m = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 3), new THREE.MeshStandardMaterial({ color: paleta.acento })); m.rotation.set(t, t * 1.3, 0); escena.add(m); var l = new THREE.DirectionalLight(0xffffff, 3); l.position.set(3, 4, 5); escena.add(l); escena.add(new THREE.AmbientLight(0xffffff, 0.4));";
    const r3 = await v.validar({ codigo: cubo, estilo: "3d", semilla: 7, len: 4 }); assert.equal(r3.ok, true, r3.errores.join("|"));
    const d3 = await v.cuadros({ codigo: cubo, estilo: "3d", semilla: 7 }, [1, 1]); assert.equal(d3[0], d3[1], "3D determinista");
  } finally { await v.cerrar(); }
});

test("guion con simulación: se dibuja entre escenas 2D, se mueve, es determinista y un código que falla cae al respaldo sin romper el video", async () => {
  const guion = (codigo: string) => ({ version: 1, aspecto: "9:16", estilo: "neon", subtitulos: { modo: "off" }, escenas: [
    { formato: "simulacion", dur: 5, datos: { idea: "Un pong que aprende", rotulo: "Cada *error* le enseña al chip", codigo } },
    { formato: "cta", dur: 3, datos: { texto: "Mira la noticia", accion: "Ver" } }] });
  const ts = [0.6, 1.0, 2.9, 2.9];
  const [a, b] = (await probeGuiones([{ guion: guion(EJEMPLO_PONG), times: ts, info: true, width: 540 }, { guion: guion(EJEMPLO_PONG), times: ts, width: 540 }])).results;
  assert.equal(a.ok, true, a.error); assert.equal(b.ok, true, b.error);
  assert.equal(a.frames[0].info?.simulacion, true); assert.equal(a.frames[0].info?.fallo, null, String(a.frames[0].info?.fallo));
  assert.notEqual(a.frames[0].hash, a.frames[1].hash, "se mueve"); assert.equal(a.frames[2].hash, a.frames[3].hash);
  assert.deepEqual(a.frames.map(f => f.hash), b.frames.map(f => f.hash), "determinista entre páginas");
  assert.ok(a.frames[1].rects.some(r => /error/i.test(r.t)), "el rótulo se dibuja como texto medible (zona segura)");
  const [m] = (await probeGuiones([{ guion: guion("throw new Error('roto');"), times: [1], info: true, width: 540 }])).results;
  assert.equal(m.ok, true, m.error); assert.match(String(m.frames[0].info?.fallo), /roto/); assert.ok(m.frames[0].rects.some(r => /enseña|chip/i.test(r.t)), "el respaldo dibuja el rótulo en grande");
});
