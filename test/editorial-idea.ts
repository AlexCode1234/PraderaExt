import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as zlib from "node:zlib";
import { IDEAS_ARCADE_SEMILLA, TEMAS_CONSTRUCCION_SEMILLA, elegirIdea, ideasUsadas, listaDeIdeas, mismaIdea, modoDeIdea } from "../src/runner/produccion/editorialIdeas";
import { IDEAS_ARCADE, TEMAS_CONSTRUCCION, aIdea } from "../scripts/plantilla-editorial-idea.mjs";
import { bloqueDeCodigo, campoDe, fragmentosDe } from "../src/runner/produccion/editorialSandbox";
import { JUEGO, correrJuego, htmlJuego, laboratorioJuego, revisarJuego } from "../src/runner/produccion/editorialJuego";
import { frasesDeMedicion, laboratorioConstruccion, revisarMedicion } from "../src/runner/produccion/editorialConstruccion";
import { descripcionMaterial, resolverMaterial, type MaterialLab } from "../src/runner/produccion/editorialMaterial";
import { VISUALES, golpesNecesarios, textosDePantalla, validarPlan, CANALES, promptDirector, type PlanEditorial, type PlanEscena } from "../src/runner/produccion/editorialGuion";
import { anguloDeJuego, guionConDirector, sinEnlaceFalso } from "../src/runner/produccion/editorial";
import { leerFuente } from "../src/runner/produccion/editorialFuente";
import { armarTimeline } from "../src/runner/produccion/editorialTimeline";
import { armarHtml, renderizar } from "../src/runner/produccion/editorialRender";
import { tokensDe } from "../src/runner/produccion/editorialVoz";
import { textosPorRed } from "../src/runner/produccion/editorialTextos";
import { findBrowser } from "../src/runner/video";
import { validateFlow } from "../src/agent/contract";
import { plantillaDeIdea, reaplicarEditorialTuCanal, esPlantillaDeIdea } from "../src/editorialTuCanal";
import type { FlowTemplate } from "../src/types";

const hayNavegador = !!findBrowser(), media = path.resolve("media/video");
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "pradera-idea-"));
const leePlantilla = (id: string): FlowTemplate => JSON.parse(fs.readFileSync(path.resolve("templates", `${id}.flow.json`), "utf8"));

/* ------------------------------ idea del día ------------------------------ */
test("idea: mismaIdea reconoce la misma idea con otras palabras y no confunde distintas", () => {
  assert.ok(mismaIdea("Pong donde la pelota rebota y acelera", "pong: la pelota acelera al rebotar"));
  assert.ok(mismaIdea("Serpiente que crece al comer", "serpiente que crece al comer y muere"));
  assert.ok(!mismaIdea("Pong donde la pelota rebota y acelera", "Serpiente que crece al comer"));
  assert.ok(!mismaIdea("", "algo"));
});
test("idea: la lista editable llega como texto (líneas, ; o |) y el historial aporta los temas", () => {
  assert.deepEqual(listaDeIdeas("1. Pong con rebote\n- Serpiente que crece; Salto con gravedad | corto\n\n"), ["Pong con rebote", "Serpiente que crece", "Salto con gravedad"]);
  assert.deepEqual(ideasUsadas([{ tema: "Pong con rebote", estado: "en curso" }, { url: "x" }, "Serpiente"]), ["Pong con rebote", "Serpiente"]);
  assert.deepEqual(ideasUsadas(JSON.stringify([{ tema: "A idea larga" }])), ["A idea larga"]);
  assert.deepEqual(ideasUsadas("no es json"), []);
});
test("idea: elige SIN repetir lo ya hecho, estable por semilla", () => {
  const lista = ["Pong con rebote que acelera", "Serpiente que crece al comer", "Salto con gravedad en plataformas"];
  const a = elegirIdea({ lista, usadas: ["Pong con rebote que acelera", "Serpiente que crece al comer"], semilla: "2026-11-30" });
  assert.equal(a.idea, "Salto con gravedad en plataformas"); assert.equal(a.origen, "lista");
  const b = elegirIdea({ lista, usadas: [], semilla: "2026-11-30" }), c = elegirIdea({ lista, usadas: [], semilla: "2026-11-30" });
  assert.equal(b.idea, c.idea, "misma semilla, misma idea"); assert.ok(lista.includes(b.idea));
  const d = elegirIdea({ lista, usadas: ["Pong con rebote que acelera"], semilla: "x" }); assert.notEqual(d.idea, "Pong con rebote que acelera");
});
test("idea: la propuesta del modelo se acepta si es nueva y se rechaza (con observación) si ya se hizo", () => {
  const lista = ["Pong con rebote que acelera", "Serpiente que crece al comer"];
  const nueva = elegirIdea({ lista, usadas: ["Pong con rebote que acelera"], propuesta: "Péndulo que oscila y se amortigua", semilla: "s" });
  assert.deepEqual([nueva.idea, nueva.origen], ["Péndulo que oscila y se amortigua", "propuesta"]);
  const repetida = elegirIdea({ lista, usadas: ["Pong con rebote que acelera"], propuesta: "pong: rebote que acelera cada golpe", semilla: "s" });
  assert.equal(repetida.idea, "Serpiente que crece al comer"); assert.ok(repetida.observaciones.some(o => /ya se hizo/.test(o)));
  assert.ok(elegirIdea({ lista, usadas: [], propuesta: "x", semilla: "s" }).observaciones.some(o => /no sirve/.test(o)));
});
test("idea: con todo hecho se repite la más antigua con aviso; lista vacía usa la semilla; nunca devuelve vacío", () => {
  const lista = ["Pong con rebote que acelera", "Serpiente que crece al comer"];
  const r = elegirIdea({ lista, usadas: ["Serpiente que crece al comer", "Pong con rebote que acelera"], semilla: "s" });
  assert.equal(r.origen, "repetida"); assert.equal(r.idea, "Serpiente que crece al comer"); assert.ok(r.observaciones.some(o => /agrega ideas nuevas/.test(o)));
  const v = elegirIdea({ lista: [], usadas: [], semilla: "s", semillaPorDefecto: IDEAS_ARCADE_SEMILLA }); assert.ok(IDEAS_ARCADE_SEMILLA.includes(v.idea)); assert.ok(v.observaciones.some(o => /vacía/.test(o)));
  assert.ok(elegirIdea({ lista: [], usadas: [], semilla: "s" }).idea.length > 0);
});
test("idea: la lista semilla de la plantilla y la del host son la misma (≈20 ideas de juego; temas genéricos)", () => {
  assert.deepEqual([...IDEAS_ARCADE], [...IDEAS_ARCADE_SEMILLA]); assert.deepEqual([...TEMAS_CONSTRUCCION], [...TEMAS_CONSTRUCCION_SEMILLA]);
  assert.ok(IDEAS_ARCADE_SEMILLA.length >= 20 && TEMAS_CONSTRUCCION_SEMILLA.length >= 6);
  assert.ok(IDEAS_ARCADE_SEMILLA.every((x, i, a) => a.findIndex(y => mismaIdea(x, y)) === i), "ninguna idea semilla repite a otra");
  assert.equal(modoDeIdea("codigo-arcade-un-minuto"), "juego"); assert.equal(modoDeIdea("software-construccion"), "construccion"); assert.equal(modoDeIdea("canelo-arquitectura"), undefined);
});

/* ------------------------------ fragmentos reales y respuesta del modelo ------------------------------ */
const JUEGO_OK = `const GUION_TECLAS = [{desde: 0.5, hasta: 2, tecla: "der"}];
let x = 100, vx = 80, y = 180;
function iniciar() { y = 180; }
function actualizar(dt) {
  // >>> PASO 1 | Mover la bola | 0.5-3.0 | la bola avanza según dt
  x += vx * dt;
  // <<<
  // >>> PASO 2 | Rebote que acelera | 3.0-8.0 | cada rebote suma velocidad
  if (x > W - 10 || x < 10) vx = -vx * 1.02;
  x = Math.max(10, Math.min(W - 10, x));
  // <<<
  // >>> PASO 3 | Mover con teclas | 8-12 | la tecla empuja
  if (teclas.der) y += 50 * dt;
  // <<<
}
function dibujar() { ctx.fillStyle = "#120915"; ctx.fillRect(0, 0, W, H); ctx.fillStyle = "#d86bff"; ctx.beginPath(); ctx.arc(x, y + 10 * Math.sin(x / 20), 12, 0, 7); ctx.fill(); ctx.fillStyle = "#cff25f"; ctx.fillRect(0, H - 20, W, 20); }`;
test("sandbox: los fragmentos son las líneas REALES entre marcas, con ventana y explicación", () => {
  const { fragmentos, avisos } = fragmentosDe(JUEGO_OK);
  assert.equal(fragmentos.length, 3); assert.deepEqual(fragmentos[0].ventana, [0.5, 3]); assert.equal(fragmentos[0].titulo, "Mover la bola");
  assert.deepEqual(fragmentos[0].lineas, ["x += vx * dt;"], "sin la sangría común, tal cual el código");
  assert.deepEqual(fragmentos[1].lineas, ["if (x > W - 10 || x < 10) vx = -vx * 1.02;", "x = Math.max(10, Math.min(W - 10, x));"]);
  assert.equal(fragmentos[1].explicacion, "cada rebote suma velocidad");
  for (const f of fragmentos) for (const l of f.lineas) assert.ok(JUEGO_OK.includes(l), `«${l}» no está en el código`);
  assert.deepEqual(avisos, []);
});
test("sandbox: avisos concretos para el modelo (línea larga, paso sin cerrar, pocos pasos)", () => {
  const largo = "// >>> PASO 1 | uno | 0-2 | x\n" + "const una_linea_larguisima = calcular(algo, otraCosa, masCosas, yMasCosas) + 1;\n" + "// >>> PASO 2 | dos | 2-4 | y\nlet a = 1;\n// <<<";
  const { avisos } = fragmentosDe(largo);
  assert.ok(avisos.some(a => /línea\(s\) de más de 44/.test(a)), avisos.join("|")); assert.ok(avisos.some(a => /paso 1 no se cerró/.test(a))); assert.ok(avisos.some(a => /hay 2 paso/.test(a)));
});
test("sandbox: bloque de código y campos de la respuesta del modelo", () => {
  const txt = "TITULO: Pong acelerado\nRESUMEN: una bola rebota y cada golpe la acelera\nRETO: cámbiale 1.1 por 1.3\n```javascript\nlet a = 1;\n```\nlisto";
  assert.equal(bloqueDeCodigo(txt), "let a = 1;"); assert.equal(campoDe(txt, "TITULO"), "Pong acelerado"); assert.equal(campoDe(txt, "RETO"), "cámbiale 1.1 por 1.3"); assert.equal(campoDe(txt, "NADA"), "");
  assert.equal(bloqueDeCodigo("```js\nsin cierre\nmás"), "sin cierre\nmás");
});
test("juego: revisión de forma (nada de reloj real ni de red) y página determinista", () => {
  assert.deepEqual(revisarJuego(JUEGO_OK).errores, []);
  assert.ok(revisarJuego("function actualizar(){ requestAnimationFrame(actualizar) }").errores.some(e => /requestAnimationFrame/.test(e)));
  assert.ok(revisarJuego("fetch('http://x')").errores.some(e => /recursos externos/.test(e)));
  const html = htmlJuego(JUEGO_OK); assert.ok(html.includes("Math.random=m") && html.includes("performance.now=function") && html.includes(`width="${JUEGO.w}"`));
  assert.ok(!htmlJuego(JUEGO_OK).includes("requestAnimationFrame(bucle)") && htmlJuego(JUEGO_OK, true).includes("requestAnimationFrame(bucle)"), "solo la versión para abrir corre en tiempo real");
});
test("juego: corre sin cabeza, determinista, y se ve (cuadros que cambian)", { skip: !hayNavegador }, async () => {
  const d = tmp(), a = await correrJuego(d, JUEGO_OK), b = await correrJuego(d, JUEGO_OK);
  assert.ok(a.ok, a.errores.join("; ")); assert.equal(a.clip!.cuadros.length, JUEGO.fps * JUEGO.segundos); assert.ok(a.movimiento! >= 0.6, String(a.movimiento));
  assert.ok(a.clip!.cuadros[0].startsWith("data:image/jpeg"));
  assert.deepEqual(a.clip!.cuadros.filter((_, i) => i % 20 === 0), b.clip!.cuadros.filter((_, i) => i % 20 === 0), "dos corridas del mismo código dan los mismos cuadros");
  assert.notEqual(a.clip!.cuadros[10], a.clip!.cuadros[100]);
});
test("juego: un código que falla, un lienzo vacío o un juego quieto devuelven el error al modelo", { skip: !hayNavegador }, async () => {
  const d = tmp();
  const roto = await correrJuego(d, "function actualizar(dt){ noExiste.x = 1 }\nfunction dibujar(){ ctx.fillRect(0,0,9,9) }");
  assert.equal(roto.ok, false); assert.ok(roto.errores.some(e => /actualizar/.test(e) && /noExiste/.test(e)), roto.errores.join("|"));
  const sinFn = await correrJuego(d, "const a = 1;"); assert.ok(sinFn.errores.some(e => /actualizar/.test(e)), sinFn.errores.join("|"));
  const quieto = await correrJuego(d, "function actualizar(dt){}\nfunction dibujar(){ ctx.fillStyle='#d86bff'; ctx.fillRect(0,0,W,H); ctx.fillStyle='#cff25f'; ctx.fillRect(10,10,50,50); ctx.fillStyle='#000'; ctx.fillRect(100,100,50,50); }");
  assert.equal(quieto.ok, false); assert.ok(quieto.errores.some(e => /casi no se mueve/.test(e)), quieto.errores.join("|"));
  const vacio = await correrJuego(d, "function actualizar(dt){}\nfunction dibujar(){}"); assert.ok(vacio.errores.some(e => /vacío/.test(e)), vacio.errores.join("|"));
  const red = await correrJuego(d, "function actualizar(dt){ const i = new Image(); i.src='http://ejemplo.invalid/x.png' }\nfunction dibujar(){ ctx.fillStyle='#d86bff'; ctx.fillRect(Math.random()*W,0,50,50); ctx.fillStyle='#cff25f'; ctx.fillRect(0,100,50,50) }");
  assert.ok(red.errores.some(e => /externo/.test(e)), "una petición de red del código se corta y se informa: " + red.errores.join("|"));
});
test("juego: el laboratorio le devuelve el error al modelo y corrige (≤ 3 intentos); si no corre, sigue con observación clara", { skip: !hayNavegador }, async () => {
  const d = tmp(), prompts: string[] = [];
  const modelo = async (_s: string, p: string) => { prompts.push(p); return prompts.length === 1 ? "TITULO: roto\nRESUMEN: x\nRETO: y\n```javascript\n" + "function actualizar(dt){ x.y = 1 }\nfunction dibujar(){ ctx.fillRect(0,0,9,9) }\n// relleno para pasar el largo mínimo del código del modelo ........................................................................................\n```" : `TITULO: Bola\nRESUMEN: una bola rebota y acelera\nRETO: cámbiale 1.1 por 1.3\n\`\`\`javascript\n${JUEGO_OK}\n\`\`\``; };
  const r = await laboratorioJuego({ idea: "Bola que rebota", dir: path.join(d, "lab"), ia: modelo });
  assert.ok(r.ok, r.observaciones.join("|")); assert.equal(r.intentos, 2); assert.ok(/actualizar/.test(prompts[1]) && /TU INTENTO ANTERIOR NO PASÓ/.test(prompts[1]), "el segundo pedido trae el error");
  const m = r.material!; assert.equal(m.titulo, "Bola"); assert.equal(m.fragmentos.length, 3); assert.equal(m.clips.juego.cuadros.length, 180); assert.ok(m.texto.includes("x += vx * dt;") && m.texto.includes("Reto"));
  for (const f of ["juego.js", "juego.html", "medicion.json", "como-se-midio.md", "lab-juego.json", "clip-juego.json"]) assert.ok(fs.existsSync(path.join(d, "lab", f)), f);
  const otra = await laboratorioJuego({ idea: "Bola que rebota", dir: path.join(d, "lab"), ia: async () => { throw new Error("no debería llamarse"); } });
  assert.ok(otra.ok && otra.intentos === 0, "la misma idea en la misma carpeta se reutiliza sin gastar al modelo");
  const malo = await laboratorioJuego({ idea: "Otra", dir: path.join(d, "lab2"), ia: async () => "```javascript\nfunction actualizar(dt){ q.w = 1 }\nfunction dibujar(){ ctx.fillRect(0,0,9,9) }\n// relleno relleno relleno relleno relleno relleno relleno relleno relleno relleno relleno relleno relleno relleno relleno relleno relleno relleno\n```" });
  assert.equal(malo.ok, false); assert.equal(malo.intentos, JUEGO.intentos); assert.ok(malo.observaciones.some(o => /no corrió tras 3 intentos/.test(o)) && malo.observaciones.some(o => /«q»|q is not defined/.test(o) || /actualizar/.test(o)), malo.observaciones.join("|"));
});
test("construcción: la medición se revisa (números finitos, frases) y se escribe como frases medidas", () => {
  assert.ok(revisarMedicion(null).length); assert.ok(revisarMedicion({ filas: [], pregunta: "", conclusion: "", cuando_no: "", hoy: "" }).length >= 2);
  assert.deepEqual(revisarMedicion({ pregunta: "¿Se cruzan los datos entre empresas?", filas: [{ etiqueta: "filas ajenas", sin: 412, con: 0, unidad: "filas" }], conclusion: "Sin filtro se cruzaron 412 filas; con filtro, ninguna.", cuando_no: "Cuando hay una sola empresa por base.", hoy: "Pon el filtro en la capa de acceso." }), []);
  assert.deepEqual(frasesDeMedicion([{ etiqueta: "filas ajenas", sin: 412, con: 0, unidad: "filas" }]), ["Prueba local propia: filas ajenas: sin el patrón 412 filas; con el patrón 0 filas."]);
});
const MEDIR = `// >>> PASO 1 | Sin el patrón | | consulta sin filtrar por empresa
const verFilas = (filas, e) => filas;
// <<<
// >>> PASO 2 | Con el patrón | | el filtro por empresa va en un solo lugar
const verFilas2 = (filas, e) => filas.filter(f => f.emp === e);
// <<<
async function medir() {
  const filas = Array.from({ length: 1000 }, (_, i) => ({ emp: i % 5, v: rng() }));
  const sin = verFilas(filas, 1).filter(f => f.emp !== 1).length, con = verFilas2(filas, 1).filter(f => f.emp !== 1).length;
  return { pregunta: "¿Qué pasa si una consulta olvida filtrar por empresa?", filas: [{ etiqueta: "filas de otras empresas", sin, con, unidad: "filas" }], conclusion: "Sin el filtro se cruzaron " + sin + " filas de otras empresas; con el filtro, " + con + ".", cuando_no: "Cuando solo hay una empresa por base de datos.", hoy: "Mueve el filtro a la capa de acceso a datos." };
}`;
test("construcción: el laboratorio corre la medición real (sin red) y la entrega como material con código real", { skip: !hayNavegador }, async () => {
  const d = tmp(), r = await laboratorioConstruccion({ tema: "Aislar datos por empresa", dir: path.join(d, "lab"), ia: async () => `TITULO: Filtro por empresa\n\`\`\`javascript\n${MEDIR}\n\`\`\`` });
  assert.ok(r.ok, r.observaciones.join("|")); const m = r.material!;
  assert.equal(m.tipo, "construccion"); assert.equal(m.fragmentos.length, 2); assert.equal(m.fragmentos[1].lineas[0], "const verFilas2 = (filas, e) => filas.filter(f => f.emp === e);");
  assert.match(m.medicion.extractos[0], /sin el patrón 800 filas; con el patrón 0 filas/); assert.equal(m.medicion.laboratorio, "construccion-patron"); assert.ok(/ficticio/.test(m.medicion.declaracion));
  assert.match(m.texto, /Cuándo no usarlo: Cuando solo hay una empresa/); assert.deepEqual(m.clips, {});
  const falla = await laboratorioConstruccion({ tema: "x", dir: path.join(d, "lab2"), ia: async () => "```javascript\nasync function medir(){ return fetch('http://x.invalid') }\n// relleno relleno relleno relleno relleno relleno relleno relleno relleno relleno relleno relleno relleno relleno relleno relleno relleno\n```" });
  assert.equal(falla.ok, false); assert.ok(falla.observaciones.some(o => /fetch/.test(o)));
});

/* ------------------------------ material real en el plan ------------------------------ */
const frs = fragmentosDe(JUEGO_OK).fragmentos;
const clip = { fps: 15, w: 480, h: 360, segundos: 12, cuadros: ["data:image/jpeg;base64,AA==", "data:image/jpeg;base64,AA=="] };
const material: MaterialLab = { tipo: "juego", titulo: "Bola", resumen: "una bola rebota", reto: "cámbiale 1.1 por 1.3", texto: "t", medicion: { laboratorio: "juego-arcade", titulo: "t", declaracion: "JUEGO REAL · HTML + canvas", entorno: { so: "x", cpus: 1, fecha: "2026-11-30T00:00:00Z" }, pruebas: 1, resultados: {}, comoSeMidio: [], extractos: [] }, clips: { juego: clip }, fragmentos: frs, codigo: JUEGO_OK, observaciones: [] };
const esc = (id: string, tipo: PlanEscena["visual"]["tipo"], p: Record<string, unknown>, voz: string): PlanEscena => ({ id, antetitulo: "Paso", titular: ["Una línea", "Otra"], enfasis: "línea", voz, visual: { tipo, p } });
const planJuego = (): PlanEditorial => ({ titulo: "t", aporte: "a", escenas: [
  esc("g", "captura", { clip: "juego", desde: 0, hasta: 4 }, "Mira cómo rebota la bola y acelera cada vez# que choca"),
  esc("p1", "codigo", { fragmento: 1 }, "Primero la bola avanza con su velocidad por dt# y rebota"),
  esc("p2", "codigo", { titulo: "inventado", lineas: ["const mia = 1;", "fingir(mia);"] }, "Después cada rebote suma velocidad# y todo se acelera"),
  esc("p3", "captura", { clip: "no-existe", desde: -3, hasta: 99, fragmento: 3, marco: "otro" }, "Por último la tecla empuja la bola# hacia abajo del todo"),
  esc("f", "captura", { clip: "juego", desde: 30, hasta: 40 }, "Y así queda el juego completo corriendo# entero"),
  esc("r", "palabras", { frase: "Cámbiale uno por tres", cambios: [{ de: "uno", a: "tres" }] }, "Cámbiale uno por tres# y mira qué pasa"),
] });
test("material: el código de pantalla es el REAL (un fragmento pedido, o el que corresponde si el modelo inventó líneas)", () => {
  const r = resolverMaterial(planJuego(), material), e = r.plan.escenas;
  assert.deepEqual((e[1].visual.p as { lineas: string[] }).lineas, frs[0].lineas); assert.deepEqual((e[2].visual.p as { lineas: string[] }).lineas, frs[1].lineas, "las líneas inventadas se sustituyen por el paso real");
  assert.ok(r.observaciones.some(o => /no era de ningún paso real/.test(o)));
  assert.ok(e[1].lab && e[2].lab, "el código real queda marcado como prueba propia");
  assert.equal((e[1].visual.p as { inicio?: number }).inicio, 0.5, "el código real se empieza a tipear al entrar la escena (no espera un golpe tardío de la voz)");
  assert.equal(planJuego().escenas[2].visual.p.titulo, "inventado", "no muta el plan original");
});
test("material: la captura usa un clip real, ventana dentro de su duración, y puede traer el código del paso", () => {
  const e = resolverMaterial(planJuego(), material).plan.escenas;
  assert.deepEqual([e[0].visual.p.clip, e[0].visual.p.desde, e[0].visual.p.hasta, e[0].visual.p.marco], ["juego", 0, 4, "pantalla"]); assert.ok(e[0].lab);
  const p3 = e[3].visual.p as { clip: string; desde: number; hasta: number; codigo: { lineas: string[] }; marco: string };
  assert.equal(p3.clip, "juego"); assert.ok(p3.desde === 0 && p3.hasta <= 12); assert.deepEqual(p3.codigo.lineas, frs[2].lineas); assert.equal(p3.marco, "pantalla");
  const p4 = e[4].visual.p as { desde: number; hasta: number }; assert.ok(p4.desde < 12 && p4.hasta <= 12 && p4.hasta > p4.desde, JSON.stringify(p4));
  const sin = resolverMaterial(planJuego(), undefined); assert.ok(sin.errores.some(x => /necesita una captura real/.test(x)));
});
test("material: el director recibe las capturas, la ventana de cada paso y el código real; «captura» solo se ofrece con material", () => {
  const txt = descripcionMaterial({ ...material, fragmentos: frs }); assert.match(txt, /clip «juego»: 12 s/); assert.match(txt, /paso 1 \(«Mover la bola»\) se ve entre 0\.5 y 3 s/); assert.match(txt, /\| x \+= vx \* dt;/); assert.match(txt, /RETO FINAL: cámbiale 1\.1 por 1\.3/);
  const c = CANALES["codigo-arcade-un-minuto"], fuente = leerFuente("Bola\n\nMucho texto de ejemplo para la fuente.", { titulo: "Bola" });
  const ang = anguloDeJuego(material), con = promptDirector({ tema: "Bola", fuente, extras: [], angulo: ang, canal: c, material: txt, conCaptura: true }), sin = promptDirector({ tema: "Bola", fuente, extras: [], angulo: ang, canal: c });
  assert.ok(con.system.includes("captura     {") && con.prompt.includes("MATERIAL REAL DEL LABORATORIO")); assert.ok(!sin.system.includes("captura     {"));
  assert.ok(con.system.includes("el juego ya corriendo") || /GANCHO: el juego ya corriendo/.test(con.system), "la estructura del canal reemplaza la de noticias");
  assert.ok(!/ESTRUCTURA: gancho en 2 s/.test(con.system));
  assert.ok(/aporte/i.test(ang.aporte) === false && /sabrás/.test(ang.aporte) && ang.puntos.length === frs.length + 1);
});
test("material: el visual «captura» existe en el catálogo, pide 1 golpe y sus rutas no cuentan como texto de pantalla", () => {
  assert.ok(VISUALES.includes("captura")); assert.equal(golpesNecesarios("captura", {}), 1);
  const e = esc("c", "captura", { clip: "juego", desde: 1, hasta: 3, fragmento: 2, marco: "pantalla", codigo: { titulo: "x", lineas: ["const a = 1e9;"] }, leyenda: "Juego real" }, "Mira#");
  const t = textosDePantalla(e).join(" "); assert.ok(!/juego\b.*pantalla|const a|1e9/.test(t.replace("Juego real", "")), t); assert.ok(t.includes("Juego real"));
  const v = validarPlan({ titulo: "t", aporte: "a", escenas: [esc("c", "captura", { desde: 1 }, "Mira#"), ...planJuego().escenas.slice(1)] }, leerFuente("Bola. Mucho texto.", {}), [], undefined);
  assert.ok(v.errores.some(x => /necesita \{"clip"/.test(x)));
});
test("guion: el director de un canal con laboratorio recibe el material y lo que sale en pantalla es lo real", async () => {
  const f = leerFuente(material.texto + "\nBola que rebota", { titulo: "Bola" }), vistos: string[] = [];
  const respuesta = JSON.stringify({ titulo: "Bola", aporte: "a", post: "p", escenas: planJuego().escenas.map(e => ({ ...e, voz: e.voz })) });
  const r = await guionConDirector({ tema: "Bola", fuente: f, extras: [], angulo: anguloDeJuego(material), canal: CANALES["codigo-arcade-un-minuto"], ia: async (_s, p) => { vistos.push(p); return respuesta; }, obs: [], material });
  assert.ok(vistos[0].includes("MATERIAL REAL DEL LABORATORIO")); const e = r.plan!.escenas;
  assert.deepEqual((e[2].visual.p as { lineas: string[] }).lineas, frs[1].lineas); assert.equal(e[3].visual.p.clip, "juego");
});

/* ------------------------------ visual «captura» dibujado de verdad ------------------------------ */
const png = (r: number, g: number, b: number): string => {
  const w = 8, h = 6, raw = Buffer.concat(Array.from({ length: h }, () => Buffer.concat([Buffer.from([0]), Buffer.concat(Array.from({ length: w }, () => Buffer.from([r, g, b])))])));
  const chunk = (t: string, d: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return "data:image/png;base64," + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]).toString("base64");
};
test("captura: el motor dibuja los cuadros del clip a tiempo y el HTML trae las capturas", { skip: !hayNavegador }, async () => {
  const cuadros = Array.from({ length: 30 }, (_, i) => png(i < 15 ? 255 : 0, i < 15 ? 0 : 255, 0));
  const p = planJuego(), { tokens } = tokensDe(p.escenas.map(e => e.voz)), pal = tokens.map((k, i) => ({ texto: k.texto, habla: k.habla, escena: k.escena, golpe: k.golpe, t: 1 + i * .5, fin: 1.4 + i * .5 }));
  const mat = { ...material, clips: { juego: { fps: 15, w: 480, h: 360, segundos: 2, cuadros } } };
  const datos = armarTimeline(resolverMaterial(p, mat).plan, CANALES["codigo-arcade-un-minuto"], pal, 20, { semilla: "s", pie: "JUEGO REAL", fecha: "" }).datos;
  const html = armarHtml({ ...datos, capturas: mat.clips }, media); assert.ok(html.includes("capturas") && html.includes("data:image/png"));
  const d = tmp(), f = path.join(d, "v.html"); fs.writeFileSync(f, html); const e0 = datos.escenas[0];
  const r = await renderizar({ html: f, cuadros: { dir: path.join(d, "c"), tiempos: [e0.start + 1.0, e0.start + 1.6] } });
  assert.ok(r.ok, r.errores.join("|")); const a = fs.readFileSync(path.join(d, "c", "f000.jpg")), b = fs.readFileSync(path.join(d, "c", "f001.jpg"));
  assert.ok(a.length > 5000 && b.length > 5000); assert.notDeepEqual(a, b, "al avanzar el tiempo se ve otro cuadro del clip");
});

/* ------------------------------ textos: sin «Fuentes:» sin fuentes externas, dónde ver el código ------------------------------ */
test("textos: el director no puede dejar un enlace inventado del laboratorio en el texto de publicación", () => {
  assert.equal(sinEnlaceFalso("Pong Turbo en 4 pasos. Juego propio, escrito y ejecutado en nuestro laboratorio local (laboratorio://juego-arcade)."), "Pong Turbo en 4 pasos. Juego propio, escrito y ejecutado en nuestro laboratorio local.");
  assert.equal(sinEnlaceFalso("Mira https://ejemplo.test/x y listo"), "Mira https://ejemplo.test/x y listo");
});
test("textos: sin fuentes externas no hay bloque «Fuentes:»; el «dónde ver el código» solo sale si existe", () => {
  const plan = planJuego(); plan.redes = { instagram: { gancho: "Pong acelerado en un minuto", lineas: ["Cuatro pasos de código"], pregunta: "¿Qué le cambiarías?" } };
  const base = { plan, tema: "Bola", plantillaId: "codigo-arcade-un-minuto", aporte: "Después de este video sabrás programarlo", fuente: { medio: undefined, url: undefined }, extras: [] };
  const sin = textosPorRed(base); for (const k of ["instagram", "tiktok", "threads", "youtube", "linkedin"] as const) assert.ok(!/Fuentes/i.test(sin[k]) && !/https?:/.test(sin[k]), k + ": " + sin[k]);
  const con = textosPorRed({ ...base, dondeCodigo: "Código completo en github.com/ejemplo/arcade" }); assert.ok(con.instagram.includes("github.com/ejemplo/arcade") && con.youtube.includes("github.com/ejemplo/arcade") && !con.threads.includes("github.com"));
});

/* ------------------------------ plantillas de fábrica y migración por id ------------------------------ */
test("plantillas: Código Arcade y TuCanalDev son de IDEA (sin RSS), válidas, con lista editable y sin cuentas activas", () => {
  for (const [id, clave] of [["codigo-arcade-un-minuto", "IDEAS"], ["software-construccion", "TEMAS"]] as const) {
    const t = leePlantilla(id); assert.equal(validateFlow(t), null, String(validateFlow(t))); assert.ok(t.version >= 2); assert.ok(esPlantillaDeIdea(t));
    const json = JSON.stringify(t); assert.ok(!/"op":\s*"articles"/.test(json) && !/rss/i.test(json.replace(/Sin RSS|sin RSS/g, "")), "sin RSS ni lectura de artículos");
    assert.ok(!("FUENTES" in t.vars!) && !("FUENTES_PRIMARIAS" in t.vars!)); assert.ok(t.vars![clave].default!.split("\n").length >= 6);
    for (const k of ["IG_CUENTA", "IG_PAGINA", "YT_CUENTA", "THREADS_CUENTA", "TIKTOK_CUENTA", "LI_CUENTA", "VIDEO_URL_PUBLICA"]) assert.equal(t.vars![k]?.default ?? "", "", k + " debe nacer vacía");
    for (const f of t.flows!) { if (f.id === "si-falla") continue; const ids = f.steps.map(s => s.id); assert.ok(ids.includes("i2") && ids.includes("producir") && !ids.includes("n4") && !ids.includes("x3")); const p = f.steps.find(s => s.id === "producir") as unknown as Record<string, string>; assert.equal(p.tema, "{{steps.elegida.idea}}"); const i2 = f.steps.find(s => s.id === "i2") as unknown as Record<string, string>; assert.equal(i2.lista, `{{vars.${clave}}}`); }
    assert.ok(!t.flows!.some(f => f.id === "laboratorio-claude-mcp"));
  }
  assert.match(leePlantilla("software-construccion").vars!.TEMAS.description!, /EDÍTAME/); assert.match(leePlantilla("software-construccion").vars!.TEMAS.etiqueta!, /edítame/i);
  assert.ok(leePlantilla("codigo-arcade-un-minuto").vars!.DONDE_VER_CODIGO && leePlantilla("codigo-arcade-un-minuto").vars!.DONDE_VER_CODIGO.default === "");
});
test("plantillas: el generador es idempotente (volver a convertir no cambia nada) y quita lo de noticias", () => {
  const t = leePlantilla("software-construccion"), otra = aIdea(structuredClone(t), "tucanaldev"); assert.deepEqual(otra, t);
  assert.throws(() => aIdea(structuredClone(t), "nada"), /marca desconocida/);
});
const almacen = (tpls: FlowTemplate[], bots: Array<{ id: string; name: string; template?: { id: string; version: number } }>) => {
  const st = { templates: tpls, bots, template: (id: string, v?: number) => st.templates.filter(t => t.id === id && (v === undefined || t.version === v)).sort((a, b) => b.version - a.version)[0], upsertTemplate: async (t: FlowTemplate) => { st.templates = [...st.templates.filter(x => !(x.id === t.id && x.version === t.version)), t]; st.bots = st.bots.map(b => (b.template?.id === t.id ? { ...b, template: { id: t.id, version: st.template(t.id)!.version } } : b)); }, saveBots: async (b: typeof bots) => { st.bots = b; } };
  return st;
};
test("migración: la plantilla instalada del molde de noticias pasa por id a la de idea, con versión mayor, respetando cuentas y voz; los bots la siguen", async () => {
  const fab = leePlantilla("codigo-arcade-un-minuto"), vieja = structuredClone(fab) as FlowTemplate; vieja.version = 1; vieja.flows = [{ id: "principal", name: "x", steps: [{ id: "e1", kind: "ai", prompt: "elige una noticia" } as never, { id: "producir", kind: "director", op: "produccion", serie: "homura-noticias", tema: "{{steps.elegida.titulo}}" } as never] }]; vieja.steps = vieja.flows[0].steps;
  vieja.vars = { ...vieja.vars, FUENTES: { default: "https://x.test/rss" } as never, IG_CUENTA: { default: "mi-cuenta" } as never, VOZ_HOMURA: { default: "VOZ-DE-LA-PERSONA" } as never }; delete vieja.vars!.IDEAS;
  assert.ok(!esPlantillaDeIdea(vieja)); const nueva = plantillaDeIdea(vieja, fab)!; assert.ok(nueva && esPlantillaDeIdea(nueva)); assert.equal(nueva.version, 2);
  assert.equal(nueva.vars!.IG_CUENTA.default, "mi-cuenta"); assert.equal(nueva.vars!.VOZ_HOMURA.default, "VOZ-DE-LA-PERSONA"); assert.ok(!("FUENTES" in nueva.vars!)); assert.ok(nueva.vars!.IDEAS.default!.includes("Pong"));
  assert.equal(plantillaDeIdea(nueva, fab), undefined, "ya migrada: nada que hacer"); assert.equal(plantillaDeIdea({ ...vieja, id: "canelo-arquitectura" }, fab), undefined, "solo por id");
  const st = almacen([vieja], [{ id: "b1", name: "Código Arcade", template: { id: vieja.id, version: 1 } }, { id: "b2", name: "otro", template: { id: "canelo-arquitectura", version: 3 } }]);
  const hecho = await reaplicarEditorialTuCanal(st as never, [fab]);
  assert.ok(hecho.some(h => /codigo-arcade-un-minuto: v1 → v2/.test(h)), hecho.join("|")); assert.equal(st.bots[0].template!.version, st.template("codigo-arcade-un-minuto")!.version, "el bot sigue a la plantilla más nueva"); assert.ok(st.bots[0].template!.version >= 2); assert.equal(st.bots[1].template!.version, 3);
  assert.deepEqual(await reaplicarEditorialTuCanal(st as never, [fab]), [], "idempotente");
});
